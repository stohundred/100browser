const SEARCH_TEMPLATES = {
      google: 'https://www.google.com/search?q=%s',
      duckduckgo: 'https://duckduckgo.com/?q=%s',
      bing: 'https://www.bing.com/search?q=%s'
    };

    const DEFAULT_LINKS = [
      { name: 'YouTube', url: 'https://youtube.com' },
      { name: 'GitHub', url: 'https://github.com' },
      { name: 'Wikipedia', url: 'https://wikipedia.org' },
      { name: 'ChatGPT', url: 'https://chatgpt.com' },
      { name: 'Reddit', url: 'https://reddit.com' }
    ];

    let settings = {
      theme: 'mono', fontWeight: 'bold', searchEngine: 'google', customSearchUrl: '', language: 'ru',
      quickLinks: DEFAULT_LINKS.slice(), userName: '',
      showClock: true, clock24h: true, showGreeting: true, showQuickLinks: true,
      bgStyle: 'aurora', animatedBg: true, appearanceStyle:'glass',newtabLayout:'centered',quickLinkStyle:'pills',garland:false,snowfall:false,reduceMotion:false
    };
    let editing = false;

    const clockEl = document.getElementById('clock');
    const quickEl = document.getElementById('quick');
    const quickActions = document.getElementById('quickActions');

    function greeting(h) {
      if (h < 6) return window.I18N.t('newtab.greet.night');
      if (h < 12) return window.I18N.t('newtab.greet.morning');
      if (h < 18) return window.I18N.t('newtab.greet.day');
      return window.I18N.t('newtab.greet.evening');
    }
    function greetingFull() {
      let g = greeting(new Date().getHours());
      if (settings.userName) g += ', ' + settings.userName;
      return g;
    }
    function timeStr() {
      const d = new Date();
      let h = d.getHours();
      const mm = d.getMinutes().toString().padStart(2, '0');
      if (settings.clock24h) return `${h.toString().padStart(2,'0')}:${mm}`;
      const ampm = h < 12 ? 'AM' : 'PM';
      const h12 = (h % 12) || 12;
      return `${h12}:${mm} ${ampm}`;
    }

    // Структура строки: [время] · [приветствие-печатается|]
    let typeTimer = null;
    function stopTypewriter() { clearTimeout(typeTimer); typeTimer = null; }

    function renderClockShell() {
      stopTypewriter();
      if (!settings.showClock && !settings.showGreeting) { clockEl.style.display = 'none'; clockEl.innerHTML = ''; return; }
      clockEl.style.display = '';
      const parts = [];
      if (settings.showClock) parts.push(`<b id="timePart">${timeStr()}</b>`);
      if (settings.showGreeting) parts.push(`<span id="greetPart"></span><span class="type-cursor">▌</span>`);
      else if (parts.length) {} // только время
      clockEl.innerHTML = parts.join(' · ');
      if (settings.showGreeting) startTypewriter();
    }

    // Печать → пауза → стирание → пауза → повтор.
    function startTypewriter() {
      const el = document.getElementById('greetPart');
      const cursor = clockEl.querySelector('.type-cursor');
      if (!el) return;
      const text = greetingFull();
      let i = 0, mode = 'typing';
      if(settings.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden||document.documentElement.classList.contains('tab-hidden')){el.textContent=text;if(cursor)cursor.style.display='none';return;}
      if (cursor) cursor.style.display = '';
      function step() {
        if (mode === 'typing') {
          el.textContent = text.slice(0, i++);
          if (i > text.length) { mode = 'pause'; typeTimer = setTimeout(step, 2600); return; }
          typeTimer = setTimeout(step, 70 + Math.random() * 55);
        } else if (mode === 'pause') {
          mode = 'erasing'; i = text.length;
          typeTimer = setTimeout(step, 400);
        } else if (mode === 'erasing') {
          el.textContent = text.slice(0, i--);
          if (i < 0) { mode = 'wait'; typeTimer = setTimeout(step, 500); return; }
          typeTimer = setTimeout(step, 34);
        } else { // wait → снова печатаем (текст мог смениться: время суток/имя/язык)
          i = 0; mode = 'typing';
          step();
        }
      }
      step();
    }

    // Обновление только времени (без пересброса печати), раз в 10 c.
    function tickTime() {
      const t = document.getElementById('timePart');
      if (t && settings.showClock) t.textContent = timeStr();
    }
    setInterval(tickTime, 10000);

    function normUrl(u) {
      u = (u || '').trim();
      if (!u) return '';
      return /^https?:\/\//i.test(u) ? u : 'https://' + u;
    }

    // --- Рендер быстрых ссылок ---
    function renderLinks() {
      quickEl.innerHTML = '';
      quickActions.style.display = settings.showQuickLinks ? '' : 'none';
      if (!settings.showQuickLinks) { quickEl.style.display = 'none'; return; }
      quickEl.style.display = '';
      const links = Array.isArray(settings.quickLinks) ? settings.quickLinks : [];
      links.forEach((lk, i) => {
        const a = document.createElement('a');
        a.className = 'chip';
        a.href = normUrl(lk.url);
        a.innerHTML = `<span class="cdot"></span><span class="chip-name"></span><span class="chip-del">&times;</span>`;
        const title=lk.name||lk.url;
        a.querySelector('.chip-name').textContent=title;
        a.querySelector('.cdot').textContent=Array.from(title.trim())[0]?.toUpperCase()||'?';
        a.title=title;

        a.addEventListener('click', (e) => {
          if (editing) {
            e.preventDefault();
            if (e.target.closest('.chip-del')) removeLink(i);
            else openLinkModal(i);
          }
        });
        quickEl.appendChild(a);
      });
      if (editing) {
        const add = document.createElement('button');
        add.className = 'chip add';
        add.innerHTML = `${window.ICONS.get('plus')}<span data-i18n="newtab.add">Добавить</span>`;
        add.addEventListener('click', () => openLinkModal(-1));
        window.I18N.apply(add);
        quickEl.appendChild(add);
      }
    }

    async function saveLinks() {
      if (window.kbrowser && window.kbrowser.setSettings) {
        await window.kbrowser.setSettings({ quickLinks: settings.quickLinks });
      }
    }
    async function removeLink(i) {
      settings.quickLinks.splice(i, 1);
      renderLinks();
      await saveLinks();
    }

    // --- Модал ссылки ---
    const linkModal = document.getElementById('linkModal');
    const linkName = document.getElementById('linkName');
    const linkUrl = document.getElementById('linkUrl');
    let editIndex = -1;

    function openLinkModal(i) {
      editIndex = i;
      const lk = i >= 0 ? settings.quickLinks[i] : { name: '', url: '' };
      document.getElementById('linkModalTitle').textContent =
        window.I18N.t(i >= 0 ? 'newtab.editLink' : 'newtab.addLink');
      linkName.value = lk.name || '';
      linkUrl.value = lk.url || '';
      linkModal.classList.add('open');
      setTimeout(() => linkName.focus(), 30);
    }
    function closeLinkModal() { linkModal.classList.remove('open'); }
    async function commitLink() {
      const name = linkName.value.trim();
      const url = normUrl(linkUrl.value);
      if (!name || !url) { closeLinkModal(); return; }
      if (editIndex >= 0) settings.quickLinks[editIndex] = { name, url };
      else settings.quickLinks.push({ name, url });
      closeLinkModal();
      renderLinks();
      await saveLinks();
    }
    document.getElementById('linkOk').addEventListener('click', commitLink);
    document.getElementById('linkCancel').addEventListener('click', closeLinkModal);
    linkModal.addEventListener('click', (e) => { if (e.target === linkModal) closeLinkModal(); });
    linkUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitLink(); if (e.key === 'Escape') closeLinkModal(); });
    linkName.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLinkModal(); });

    document.getElementById('editBtn').addEventListener('click', () => {
      editing = !editing;
      document.body.classList.toggle('editing', editing);
      document.getElementById('editLabel').textContent =
        window.I18N.t(editing ? 'newtab.done' : 'newtab.edit');
      renderLinks();
    });

    function buildSearchUrl(query) {
      const engine = settings.searchEngine || 'google';
      let template = (engine === 'custom' && settings.customSearchUrl) ? settings.customSearchUrl : (SEARCH_TEMPLATES[engine] || SEARCH_TEMPLATES.google);
      return template.includes('%s') ? template.replace('%s', encodeURIComponent(query)) : template + encodeURIComponent(query);
    }

    // --- Canvas-частицы (звёзды с соединениями). Активны только при bgStyle==='particles'. ---
    const pcanvas = document.getElementById('particles');
    const pctx = pcanvas.getContext('2d');
    let particles = [], praf = null, pw = 0, ph = 0;

    function resizeParticles() {
      pw = pcanvas.width = window.innerWidth;
      ph = pcanvas.height = window.innerHeight;
    }
    function initParticles() {
      resizeParticles();
      const count = Math.min(90, Math.round(pw * ph / 18000));
      particles = [];
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * pw, y: Math.random() * ph,
          vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35,
          r: Math.random() * 1.6 + 0.6
        });
      }
    }
    function accentColor() {
      return (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#fff').trim() || '#fff';
    }
    let lastParticleFrame=0;
    function drawParticles(now=performance.now()) {
      if(now-lastParticleFrame<32){praf=requestAnimationFrame(drawParticles);return;}
      const step=Math.min(2,Math.max(.5,(now-lastParticleFrame)/16.67 || 1));lastParticleFrame=now;
      const col = accentColor();
      pctx.clearRect(0, 0, pw, ph);
      for (const p of particles) {
        p.x += p.vx*step; p.y += p.vy*step;
        if (p.x < 0 || p.x > pw) p.vx *= -1;
        if (p.y < 0 || p.y > ph) p.vy *= -1;
      }
      // линии между близкими частицами
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i], b = particles[j];
          const dx = a.x - b.x, dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 130) {
            pctx.strokeStyle = col;
            pctx.globalAlpha = (1 - dist / 130) * 0.18;
            pctx.lineWidth = 1;
            pctx.beginPath(); pctx.moveTo(a.x, a.y); pctx.lineTo(b.x, b.y); pctx.stroke();
          }
        }
      }
      // сами точки
      pctx.globalAlpha = 0.85;
      pctx.fillStyle = col;
      for (const p of particles) {
        pctx.beginPath(); pctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); pctx.fill();
      }
      pctx.globalAlpha = 1;
      praf = requestAnimationFrame(drawParticles);
    }
    function updateParticles() {
      const active=settings.bgStyle==='particles'&&settings.animatedBg!==false&&!settings.reduceMotion&&!document.hidden&&!document.documentElement.classList.contains('tab-hidden')&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (active && !praf) { initParticles(); drawParticles(); }
      else if (!active && praf) { cancelAnimationFrame(praf); praf = null; pctx && pctx.clearRect(0, 0, pw, ph); }
    }
    window.addEventListener('resize', () => { if (praf) initParticles(); });

    const panel=document.getElementById('customizePanel'),customizeBtn=document.getElementById('customizeBtn');
    const setupSelect=(el,values,keyPrefix,value)=>{
      const selected=value;
      el.replaceChildren();
      for(const id of values){const opt=document.createElement('option');opt.value=id;opt.textContent=window.I18N.t(keyPrefix+id);el.append(opt);}
      el.value=selected;
    };
    function renderCustomize(){
      setupSelect(document.getElementById('quickStyle'),window.APPEARANCE_STYLES,'style.',settings.appearanceStyle);
      setupSelect(document.getElementById('quickBackground'),window.BACKGROUNDS,'settings.bg.',settings.bgStyle);
      setupSelect(document.getElementById('quickLayout'),['centered','compact','left'],'layout.',settings.newtabLayout);
      setupSelect(document.getElementById('quickLinkStyle'),['pills','tiles'],'linkStyle.',settings.quickLinkStyle);
      document.getElementById('quickSnow').checked=!!settings.snowfall;
      document.getElementById('quickGarland').checked=!!settings.garland;
      document.getElementById('quickMotion').checked=settings.animatedBg!==false;
    }
    const connections={quickStyle:'appearanceStyle',quickBackground:'bgStyle',quickLayout:'newtabLayout',quickLinkStyle:'quickLinkStyle',quickSnow:'snowfall',quickGarland:'garland',quickMotion:'animatedBg'};
    for(const [id,key] of Object.entries(connections)){
      document.getElementById(id).addEventListener('change',e=>{
        const value=e.target.type==='checkbox'?e.target.checked:e.target.value;
        applySettings({[key]:value});
        window.kbrowser?.setSettings({[key]:value}).catch(()=>{});
      });
    }
    function closeCustomize(){panel.hidden=true;customizeBtn.setAttribute('aria-expanded','false');}
    customizeBtn.addEventListener('click',e=>{e.stopPropagation();panel.hidden=!panel.hidden;customizeBtn.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)renderCustomize();});
    document.getElementById('closeCustomize').addEventListener('click',closeCustomize);
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!customizeBtn.contains(e.target))closeCustomize();});
    window.addEventListener('keydown',e=>{if(e.key==='Escape')closeCustomize();});
    function handleVisibility(visible) {
      document.documentElement.classList.toggle('tab-hidden',!visible);
      if(!visible){stopTypewriter();}else renderClockShell();
      updateParticles();
    }
    window.kbrowser?.onTabVisibility(handleVisibility);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTypewriter();else if(!document.documentElement.classList.contains('tab-hidden'))renderClockShell();updateParticles();});
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',updateParticles);
    function applySettings(s) {
      const previous=settings;

      settings = { ...settings, ...s };
      if (!Array.isArray(settings.quickLinks)) settings.quickLinks = DEFAULT_LINKS.slice();
      window.I18N.setLang(settings.language || 'ru');
      window.I18N.apply();
      if (window.applyTheme) window.applyTheme(settings.theme || 'mono');
      if (window.applyFontWeight) window.applyFontWeight(settings.fontWeight || 'bold');
      if (window.applyVisuals) window.applyVisuals(settings);
      const engineKey = 'newtab.engine.' + (settings.searchEngine || 'google');
      document.getElementById('engineLabel').textContent = window.I18N.t(engineKey);
      const clockChanged=['showClock','clock24h','showGreeting','userName','language','reduceMotion'].some(key=>previous[key]!==settings[key]);
      if(clockChanged||!clockEl.querySelector('#timePart')&&settings.showClock)renderClockShell();
      if(previous.quickLinks!==settings.quickLinks||previous.showQuickLinks!==settings.showQuickLinks||previous.language!==settings.language||!quickEl.children.length)renderLinks();
      if(!panel.hidden)renderCustomize();
      updateParticles();
    }

    document.getElementById('f').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = document.getElementById('q').value.trim();
      if (!v) return;
      function safeHttp(raw){try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}}
      let dest=safeHttp(v);
      if(!dest&&!/\s/.test(v)&&/^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[\da-f:]+\])(?::\d+)?(?:[/?#]|$)/i.test(v))dest=safeHttp('http://'+v);
      if(!dest&&!/\s/.test(v)&&/^[^/:?#]+\.[^/:?#]+(?::\d+)?(?:[/?#]|$)/.test(v))dest=safeHttp('https://'+v);
      if(!dest)dest=safeHttp(buildSearchUrl(v))||'https://www.google.com/search?q='+encodeURIComponent(v);
      window.location.href = dest;
    });

    // На этой странице доступен window.kbrowser (грузится как internal-страница через webview-preload).
    if (window.kbrowser && window.kbrowser.getSettings) {
      window.kbrowser.getSettings().then(applySettings).catch(() => {});
      if (window.kbrowser.onSettingsChanged) window.kbrowser.onSettingsChanged(applySettings);
    } else {
      // Автономный превью-режим (обычный браузер): дефолты.
      if (window.applyTheme) window.applyTheme('mono');
      if (window.applyVisuals) window.applyVisuals(settings);
      window.I18N.apply();
      renderClockShell();
      renderLinks();
      updateParticles();
    }
