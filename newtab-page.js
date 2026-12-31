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
      bgStyle: 'aurora', animatedBg: true, appearanceStyle:'glass',classicPalette:'auto',classicNewtab:true,newtabLayout:'centered',quickLinkStyle:'pills',garland:false,snowfall:false,reduceMotion:false
    };
    let editing = false;
    const classicNtp=()=>settings.appearanceStyle==='chrome-classic'&&settings.classicNewtab!==false;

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
      if (classicNtp() || !settings.showClock && !settings.showGreeting) { clockEl.style.display = 'none'; clockEl.innerHTML = ''; return; }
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
      if (editing || classicNtp()) {
        const add = document.createElement('button');
        add.className = 'chip add';
        add.innerHTML = classicNtp() ? `<span class="cdot">${window.ICONS.get('plus')}</span><span class="chip-name" data-i18n="classic.addShortcut">Добавить</span>` : `${window.ICONS.get('plus')}<span data-i18n="newtab.add">Добавить</span>`;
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

    const panel=document.getElementById('customizePanel'),customizeBtn=document.getElementById('customizeBtn');
    const setupSelect=(el,values,keyPrefix,value)=>{
      const selected=value;
      el.replaceChildren();
      for(const id of values){const opt=document.createElement('option');opt.value=id;opt.textContent=window.I18N.t(keyPrefix+id);el.append(opt);}
      el.value=selected;
    };
    function renderCustomize(){
      setupSelect(document.getElementById('quickStyle'),window.APPEARANCE_STYLES,'style.',settings.appearanceStyle);
      const classic=settings.appearanceStyle==='chrome-classic',override=classicNtp();
      document.getElementById('quickClassicPaletteRow').hidden=!classic;
      document.getElementById('quickClassicNewtabRow').hidden=!classic;
      setupSelect(document.getElementById('quickClassicPalette'),['auto','light','dark','theme'],'classic.',settings.classicPalette||'auto');
      document.getElementById('quickClassicNewtab').checked=settings.classicNewtab!==false;
      for(const id of ['quickBackground','quickLayout','quickLinkStyle','quickSnow','quickGarland','quickMotion'])document.getElementById(id).disabled=override;
      setupSelect(document.getElementById('quickBackground'),window.BACKGROUNDS,'settings.bg.',settings.bgStyle);
      setupSelect(document.getElementById('quickLayout'),['centered','compact','left'],'layout.',settings.newtabLayout);
      setupSelect(document.getElementById('quickLinkStyle'),['pills','tiles'],'linkStyle.',settings.quickLinkStyle);
      document.getElementById('quickSnow').checked=!!settings.snowfall;
      document.getElementById('quickGarland').checked=!!settings.garland;
      document.getElementById('quickMotion').checked=settings.animatedBg!==false;
    }
    const connections={quickStyle:'appearanceStyle',quickClassicPalette:'classicPalette',quickClassicNewtab:'classicNewtab',quickBackground:'bgStyle',quickLayout:'newtabLayout',quickLinkStyle:'quickLinkStyle',quickSnow:'snowfall',quickGarland:'garland',quickMotion:'animatedBg'};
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
    }
    window.kbrowser?.onTabVisibility(handleVisibility);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTypewriter();else if(!document.documentElement.classList.contains('tab-hidden'))renderClockShell();});
    function applySettings(s) {
      const previous=settings;

      settings = { ...settings, ...s };
      if (!Array.isArray(settings.quickLinks)) settings.quickLinks = DEFAULT_LINKS.slice();
      window.I18N.setLang(settings.language || 'ru');
      window.I18N.apply();
      if (window.applyTheme) window.applyTheme(settings.theme || 'mono');
      if (window.applyFontWeight) window.applyFontWeight(settings.fontWeight || 'bold');
      if (window.applyVisuals) window.applyVisuals(settings);
      const selected=window.BrowserSearch.normalize(settings).searchEngine;
      document.getElementById('engineLabel').textContent=selected==='custom'
        ? window.I18N.t('newtab.engine.custom')+' · '+window.BrowserSearch.name(settings)
        : window.I18N.t('newtab.engine.'+selected);
      const clockChanged=['showClock','clock24h','showGreeting','userName','language','reduceMotion','appearanceStyle','classicNewtab'].some(key=>previous[key]!==settings[key]);
      if(clockChanged||!clockEl.querySelector('#timePart')&&settings.showClock)renderClockShell();
      if(previous.quickLinks!==settings.quickLinks||previous.showQuickLinks!==settings.showQuickLinks||previous.language!==settings.language||previous.appearanceStyle!==settings.appearanceStyle||previous.classicNewtab!==settings.classicNewtab||!quickEl.children.length)renderLinks();
      if(!panel.hidden)renderCustomize();
    }

    document.getElementById('f').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = document.getElementById('q').value.trim();
      if (!v) return;
      const dest=window.BrowserSearch.resolve(v,settings);
      if(dest)window.location.href=dest;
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
    }
