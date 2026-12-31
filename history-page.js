let all = [];

  function fmtTime(ts) {
    const d = new Date(ts);
    return d.getHours().toString().padStart(2,'0') + ':' + d.getMinutes().toString().padStart(2,'0');
  }
  function dayLabel(ts) {
    const d = new Date(ts);
    const today = new Date();
    const yest = new Date(Date.now() - 86400000);
    const sameDay = (a,b) => a.toDateString() === b.toDateString();
    if (sameDay(d, today)) return window.I18N.t('history.today');
    if (sameDay(d, yest)) return window.I18N.t('history.yesterday');
    const locales = { ru: 'ru-RU', en: 'en-US', es: 'es-ES' };
    return d.toLocaleDateString(locales[window.I18N.lang] || 'ru-RU', { day: 'numeric', month: 'long' });
  }

  function render(items) {
    const list = document.getElementById('list');
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<div class="empty">' + window.I18N.t('history.empty') + '</div>';
      return;
    }
    let lastLabel = null;
    for (const it of items) {
      const label = dayLabel(it.ts);
      if (label !== lastLabel) {
        const lbl = document.createElement('div');
        lbl.className = 'day-label';
        lbl.textContent = label;
        list.appendChild(lbl);
        lastLabel = label;
      }
      const row = document.createElement('div');
      row.className = 'item';
      row.innerHTML = `<span class="dot"></span><span class="title"></span><span class="url"></span><span class="time"></span>`;
      row.querySelector('.title').textContent = it.title || it.url;
      row.querySelector('.url').textContent = it.url;
      row.querySelector('.time').textContent = fmtTime(it.ts);
      row.addEventListener('click', () => { location.href = it.url; });
      list.appendChild(row);
    }
  }

  document.getElementById('search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) return render(all);
    render(all.filter(it => (it.title||'').toLowerCase().includes(q) || it.url.toLowerCase().includes(q)));
  });

  document.getElementById('clearBtn').addEventListener('click', async () => {
    await window.kbrowser.clearHistory();
    all = [];
    render(all);
  });

  (async () => {
    try {
      const settings = await window.kbrowser.getSettings();
      window.I18N.setLang(settings.language || 'ru');
      window.I18N.apply();
      window.applyTheme(settings.theme || 'mono');
      window.applyFontWeight(settings.fontWeight || 'bold');
      if (window.applyVisuals) window.applyVisuals(settings);
      if (window.kbrowser.onSettingsChanged) {
        window.kbrowser.onSettingsChanged((s) => {
          window.I18N.setLang(s.language || 'ru');
          window.I18N.apply();
          window.applyTheme(s.theme || 'mono');
          window.applyFontWeight(s.fontWeight || 'bold');
          if (window.applyVisuals) window.applyVisuals(s);
          render(all); // перерисовать даты/пустое состояние на новом языке
        });
      }
    } catch {}
    all = await window.kbrowser.getHistory();
    render(all);
  })();
