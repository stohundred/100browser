#!/usr/bin/env node
// Конвертер EasyList (формат Adblock Plus) в adblock-list.js для 100browser.
//
// Берём из EasyList только то, что можно применить безопасно и без полноценного
// движка фильтров (который тянет опции $domain=, $csp=, регэкспы и т.п.):
//
//   domains     — правила вида `||hostname^` без модификаторов (или только
//                 с $third-party) — блокируются по хосту (суффиксное сравнение).
//   exceptions  — правила `@@||hostname^` — хосты, которые НЕ блокируем,
//                 даже если совпали с domains/patterns (проверяются первыми).
//   patterns    — простые путевые правила без домена (например `-ad-banner-`),
//                 заворачиваются в `*...*` и проверяются как glob по всему URL.
//   cosmeticGeneric — общие (без привязки к домену) правила `##selector` —
//                     CSS для скрытия опустевших рекламных блоков.
//
// Осознанно ПРОПУСКАЕМ:
//   - правила с $domain=, $csp=, $redirect= и прочими опциями (риск неверной
//     блокировки без полноценного движка правил выше нашего понимания контекста)
//   - истинные regex-правила `/.../`
//   - домен-специфичные косметические правила (`example.com##selector`) —
//     их в EasyList десятки тысяч, раздувают файл и требуют пер-доменной
//     логики в main-процессе; общих правил достаточно для базового эффекта.
//
// Запуск: node scripts/build-adblock-list.js /tmp/easylist.txt > adblock-list.js

const fs = require('fs');

const srcPath = process.argv[2] || '/tmp/easylist.txt';
const text = fs.readFileSync(srcPath, 'utf8');
const lines = text.split(/\r?\n/);

const domains = new Set();
const exceptions = new Set();
const patterns = new Set();
const cosmeticGeneric = new Set();

const HOSTNAME_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
// Опции, которые допускаем без изменения смысла правила (не сужают/не меняют контекст).
const SAFE_OPTIONS = new Set(['third-party', 'document', 'popup']);

let stats = { domainRules: 0, exceptionRules: 0, pathPatterns: 0, cosmeticGenericRules: 0,
  skippedComplex: 0, skippedRegex: 0, skippedDomainCosmetic: 0, skippedOther: 0 };

function parseOptions(optStr) {
  if (!optStr) return { ok: true, opts: [] };
  const parts = optStr.split(',');
  for (const p of parts) {
    const bare = p.replace(/^~/, '');
    if (!SAFE_OPTIONS.has(bare)) return { ok: false };
  }
  return { ok: true, opts: parts };
}

function addPattern(raw) {
  // Храним СЫРОЙ glob (только '*' как wildcard) — экранирование в regex
  // делает main.js один раз при старте (см. compiledPatternChunks).
  patterns.add(raw);
}

for (let line of lines) {
  line = line.trim();
  if (!line || line.startsWith('!') || line.startsWith('[Adblock')) continue;

  // Косметические правила: domains##selector / ##selector / domains#@#selector
  const cosmeticIdx = line.indexOf('##');
  const cosmeticExceptionIdx = line.indexOf('#@#');
  const extendedIdx = line.indexOf('#?#');
  if (cosmeticExceptionIdx !== -1 || extendedIdx !== -1) {
    stats.skippedOther++;
    continue;
  }
  if (cosmeticIdx !== -1) {
    const domainPart = line.slice(0, cosmeticIdx);
    const selector = line.slice(cosmeticIdx + 2).trim();
    if (!selector) { stats.skippedOther++; continue; }
    if (domainPart) {
      // Домен-специфичное правило — сознательно пропускаем (см. заголовок файла).
      stats.skippedDomainCosmetic++;
      continue;
    }
    // Простая защита от мусора / слишком общих селекторов.
    if (selector.length < 3 || selector === '*' || selector.includes('##')) {
      stats.skippedOther++;
      continue;
    }
    cosmeticGeneric.add(selector);
    stats.cosmeticGenericRules++;
    continue;
  }

  // Сетевые правила
  let isException = false;
  let rule = line;
  if (rule.startsWith('@@')) {
    isException = true;
    rule = rule.slice(2);
  }

  const dollarIdx = rule.lastIndexOf('$');
  let body = rule;
  let optStr = '';
  if (dollarIdx !== -1) {
    body = rule.slice(0, dollarIdx);
    optStr = rule.slice(dollarIdx + 1);
  }

  // Истинные regex-правила /.../
  if (body.startsWith('/') && body.endsWith('/') && body.length > 1) {
    stats.skippedRegex++;
    continue;
  }

  const { ok: optionsSafe } = parseOptions(optStr);
  if (!optionsSafe) {
    stats.skippedComplex++;
    continue;
  }

  // ||hostname^  (чистое доменное правило)
  const domainAnchorMatch = body.match(/^\|\|([^/^*|]+)\^?$/);
  if (domainAnchorMatch) {
    const host = domainAnchorMatch[1].toLowerCase();
    if (HOSTNAME_RE.test(host)) {
      if (isException) { exceptions.add(host); stats.exceptionRules++; }
      else { domains.add(host); stats.domainRules++; }
      continue;
    }
  }

  // ||hostname/путь^ — оставляем как glob-паттерн по полному URL.
  const domainPathMatch = body.match(/^\|\|([a-z0-9.-]+)(\/.*)$/i);
  if (domainPathMatch) {
    const host = domainPathMatch[1].toLowerCase();
    if (HOSTNAME_RE.test(host) && !isException) {
      const rest = domainPathMatch[2].replace(/\^/g, '*');
      addPattern('*' + host + rest);
      stats.pathPatterns++;
      continue;
    }
    stats.skippedComplex++;
    continue;
  }

  // Простые путевые/подстрочные правила без анкоров и доменов, без regex-спецсимволов
  // кроме '*' и '^' (последний трактуем как границу — заменяем на '*').
  if (!isException && !body.includes('||') && !/[|]/.test(body)) {
    const cleaned = body.replace(/\^/g, '*');
    if (cleaned.length >= 6 && /^[a-z0-9.\-_/*%]+$/i.test(cleaned)) {
      addPattern('*' + cleaned + '*');
      stats.pathPatterns++;
      continue;
    }
  }

  stats.skippedComplex++;
}

const out = `// Автоматически сгенерировано из EasyList: scripts/build-adblock-list.js
// Не редактировать руками — правьте генератор и пересоберите файл.
//
// domains         — блокируется, если хост запроса РАВЕН значению или является
//                    его поддоменом (суффиксное сравнение по меткам).
// exceptions      — хосты, которые НЕ блокируются, даже если совпали с domains/patterns
//                    (например легитимные CDN, ошибочно захваченные широким правилом).
// patterns        — glob-паттерны (только \`*\`), проверяются против полного URL.
// cosmeticGeneric — CSS-селекторы для скрытия опустевших рекламных блоков
//                    (общие правила, без привязки к конкретным доменам).

module.exports = {
  domains: ${JSON.stringify([...domains].sort(), null, 2)},

  exceptions: ${JSON.stringify([...exceptions].sort(), null, 2)},

  patterns: ${JSON.stringify([...patterns].sort(), null, 2)},

  cosmeticGeneric: ${JSON.stringify([...cosmeticGeneric].sort(), null, 2)}
};
`;

fs.writeFileSync(process.argv[3] || 'adblock-list.js', out);
console.error('Готово:', JSON.stringify(stats, null, 2));
console.error('domains:', domains.size, 'exceptions:', exceptions.size,
  'patterns:', patterns.size, 'cosmeticGeneric:', cosmeticGeneric.size);
