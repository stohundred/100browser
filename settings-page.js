const radios = document.querySelectorAll('input[name="startup"]');
  const searchRadios = document.querySelectorAll('input[name="searchEngine"]');
  const customUrl = document.getElementById('customUrl');
  const customSearchUrl = document.getElementById('customSearchUrl');
  const savedHint = document.getElementById('savedHint');
  const themeGrid = document.getElementById('themeGrid');
  const styleGrid=document.getElementById('styleGrid');
  const customColors=document.getElementById('customColors');
  const weightToggle = document.getElementById('weightToggle');
  const langToggle = document.getElementById('langToggle');

  const T = (k, v) => window.I18N.t(k, v);
  const groupButtons=Array.from(document.querySelectorAll('.settings-nav [data-group]'));
  const panels=Array.from(document.querySelectorAll('[data-section]'));
  const lead=document.getElementById('sectionLead');
  let activeGroup='appearance';
  function selectGroup(group) {
    activeGroup=group;
    for(const btn of groupButtons){const active=btn.dataset.group===group;btn.classList.toggle('selected',active);btn.setAttribute('aria-current',active?'page':'false');
      if(active)lead.dataset.i18n=btn.querySelector('[data-i18n]').dataset.i18n;}
    panels.forEach(panel=>panel.hidden=panel.dataset.section!==group);
    lead.textContent=T(lead.dataset.i18n);
    document.querySelector('.page').scrollTop=0;
  }
  for(const btn of groupButtons)btn.addEventListener('click',()=>selectGroup(btn.dataset.group));
  selectGroup(activeGroup);
  function renderExceptions(settings){
    for(const [id,key] of [['adblockExceptions','adblockAllowlist']]){
      const el=document.getElementById(id);el.replaceChildren();
      const sites=Array.isArray(settings[key])?settings[key]:[];
      if(!sites.length){const msg=document.createElement('div');msg.className='desc';msg.textContent=T('settings.noExceptions');el.append(msg);continue;}
      for(const site of sites){const row=document.createElement('div');row.className='exception-row';
        const name=document.createElement('span');name.textContent=site;
        const btn=document.createElement('button');btn.className='icon-btn';btn.title=T('settings.removeException');btn.innerHTML=window.ICONS.get('close');
        btn.addEventListener('click',()=>window.kbrowser.setSettings({[key]:sites.filter(s=>s!==site)}));
        row.append(name,btn);el.append(row);}
    }
    const el=document.getElementById('darkExceptions');el.replaceChildren();
    const sites=Array.isArray(settings.websiteThemeOverrides)?settings.websiteThemeOverrides:[];
    if(!sites.length){const msg=document.createElement('div');msg.className='desc';msg.textContent=T('settings.noExceptions');el.append(msg);}
    for(const site of sites){
      const row=document.createElement('div');row.className='exception-row';
      const name=document.createElement('span');name.textContent=site.host+' · '+T('dark.'+site.mode);
      const btn=document.createElement('button');btn.className='icon-btn';btn.title=T('settings.removeException');btn.innerHTML=window.ICONS.get('close');
      btn.addEventListener('click',()=>window.kbrowser.setSettings({websiteThemeOverrides:sites.filter(s=>s.host!==site.host)}));
      row.append(name,btn);el.append(row);
    }
  }


  function flashSaved() {
    savedHint.classList.add('show');
    setTimeout(() => savedHint.classList.remove('show'), 1200);
  }

  const DEFAULT_CUSTOM={bg0:'#0b0d14',bg1:'#151925',text:'#f2f4ff',muted:'#9da4b9',accent:'#83a6ff',accent2:'#bda3ff'};
  function renderStyleGrid(active='glass') {
    styleGrid.replaceChildren();
    document.getElementById('classicOptions').hidden=active!=='chrome-classic';
    for(const id of window.APPEARANCE_STYLES){
      const card=document.createElement('button');card.className='style-card'+(id===active?' selected':'');card.type='button';
      card.dataset.appearanceChoice=id;card.setAttribute('aria-pressed',String(id===active));
      card.innerHTML='<span class="style-preview" data-preview="'+id+'"><span class="mini-strip"><i></i><i></i><i></i><b>+</b></span><span class="mini-nav"><i></i><i></i><b></b><i></i></span><span class="mini-content"><i></i><b></b><span><i></i><i></i><i></i></span></span></span><span class="style-name"></span><span class="style-note"></span>';
      card.querySelector('.style-name').textContent=T('style.'+id);
      card.querySelector('.style-note').textContent=T('style.'+id+'.desc');
      card.addEventListener('click',async()=>{curSettings.appearanceStyle=id;window.applyVisuals(curSettings);renderStyleGrid(id);await window.kbrowser.setSettings({appearanceStyle:id});flashSaved();});
      styleGrid.appendChild(card);
    }
  }
  function renderChoices(settings){
    for(const group of document.querySelectorAll('[data-choice]')){
      const selected=settings[group.dataset.choice]|| (group.dataset.choice==='websiteThemeMode'?'default':group.dataset.choice==='newtabLayout'?'centered':group.dataset.choice==='classicPalette'?'auto':'pills');
      group.querySelectorAll('[data-value]').forEach(btn=>{const active=btn.dataset.value===selected;btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));});
    }
  }
  for(const group of document.querySelectorAll('[data-choice]'))group.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-value]');if(!btn)return;
    const key=group.dataset.choice;curSettings[key]=btn.dataset.value;renderChoices(curSettings);
    await window.kbrowser.setSettings({[key]:btn.dataset.value});flashSaved();
  });
  function renderCustomColors(settings) {
    customColors.hidden=settings.theme!=='custom';if(customColors.hidden)return;
    const colors={...DEFAULT_CUSTOM,...settings.customTheme};
    for(const inp of customColors.querySelectorAll('[data-color]')){
      if(document.activeElement!==inp)inp.value=/^#[0-9a-fA-F]{6}$/.test(colors[inp.dataset.color])?colors[inp.dataset.color]:DEFAULT_CUSTOM[inp.dataset.color];
    }
  }
  function readCustomColors(){
    return Object.fromEntries([...customColors.querySelectorAll('[data-color]')].map(inp=>[inp.dataset.color,inp.value]));
  }
  customColors.addEventListener('input',e=>{
    if(e.target.matches('[data-color]')){curSettings.customTheme=readCustomColors();window.applyVisuals(curSettings);}
  });
  customColors.addEventListener('change',async e=>{
    if(!e.target.matches('[data-color]'))return;
    curSettings.customTheme=readCustomColors();await window.kbrowser.setSettings({customTheme:curSettings.customTheme});flashSaved();renderThemeGrid('custom');
  });
  document.getElementById('resetCustom').addEventListener('click',async()=>{
    curSettings.customTheme={...DEFAULT_CUSTOM};renderCustomColors(curSettings);window.applyVisuals(curSettings);
    await window.kbrowser.setSettings({customTheme:curSettings.customTheme});renderThemeGrid('custom');flashSaved();
  });

  function renderThemeGrid(activeId) {
    themeGrid.innerHTML = '';
    for (const theme of window.THEMES) {
      const el = document.createElement('button');el.type='button';
      el.className = 'swatch' + (theme.id === activeId ? ' selected' : '');
      el.dataset.id = theme.id;el.setAttribute('aria-pressed',String(theme.id===activeId));
      const custom=theme.id==='custom'?{...DEFAULT_CUSTOM,...curSettings.customTheme}:null;
      const colors=custom?{'--bg-0':custom.bg0,'--bg-1':custom.bg1,'--accent':custom.accent,'--accent-2':custom.accent2}:theme.vars;
      const accent2=colors['--accent-2']||colors['--accent'];
      el.innerHTML = `
        <span class="swatch-check">&#10003;</span>
        <div class="swatch-preview" style="background:linear-gradient(135deg, ${colors['--bg-1']}, ${colors['--bg-0']} 55%, ${accent2} 130%)"></div>
        <div class="swatch-name">${theme.name}</div>
      `;
      el.addEventListener('click', async () => {
        curSettings.theme=theme.id;window.applyTheme(theme.id);window.applyVisuals(curSettings);
        renderThemeGrid(theme.id);renderCustomColors(curSettings);
        await window.kbrowser.setSettings({ theme: theme.id });
        flashSaved();
      });
      themeGrid.appendChild(el);
    }
  }

  function renderWeightToggle(activeWeight) {
    for (const btn of weightToggle.querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.weight === (activeWeight || 'bold'));
    }
  }

  weightToggle.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const weight = btn.dataset.weight;
    window.applyFontWeight(weight);
    renderWeightToggle(weight);
    await window.kbrowser.setSettings({ fontWeight: weight });
    flashSaved();
  });

  // --- Язык интерфейса ---
  function renderLangToggle(active) {
    for (const btn of langToggle.querySelectorAll('button')) {
      btn.classList.toggle('active', btn.dataset.lang === (active || 'ru'));
    }
  }
  langToggle.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const lang = btn.dataset.lang;
    window.I18N.setLang(lang);
    window.I18N.apply();
    renderLangToggle(lang);
    renderBgGrid(curSettings.bgStyle || 'aurora'); // названия стилей фона на новом языке
    reflectScale(parseFloat(scaleSlider.value)); // проценты не меняются, но обновим на всякий
    // Перерисовать динамический контент (карточки профилей) на новом языке.
    try { renderProfiles(await window.kbrowser.listProfiles()); } catch {}
    await window.kbrowser.setSettings({ language: lang });
    flashSaved();
  });

  // --- Масштаб браузера ---
  const scaleSlider = document.getElementById('scaleSlider');
  const scaleValue = document.getElementById('scaleValue');
  const scaleReset = document.getElementById('scaleReset');
  let scaleSaveTimer = null;

  function reflectScale(v) {
    scaleValue.textContent = Math.round(v * 100) + '%';
  }
  scaleSlider.addEventListener('input', () => {
    const v = parseFloat(scaleSlider.value);
    reflectScale(v);
    // Debounce записи в store, чтобы не спамить IPC на каждый пиксель драга.
    clearTimeout(scaleSaveTimer);
    scaleSaveTimer = setTimeout(() => {
      window.kbrowser.setSettings({ uiScale: v });
      flashSaved();
    }, 120);
  });
  scaleReset.addEventListener('click', () => {
    scaleSlider.value = '1';
    reflectScale(1);
    window.kbrowser.setSettings({ uiScale: 1 });
    flashSaved();
  });

  // --- Тумблеры (аврора-фон + настройки новой вкладки) ---
  let curSettings = {};
  const switches = document.querySelectorAll('.switch[data-key]');
  function renderSwitches(s) {
    switches.forEach(sw=>{const val=!!s[sw.dataset.key];sw.classList.toggle('on',val);sw.setAttribute('aria-checked',String(val));});
  }
  switches.forEach(sw => {
    sw.addEventListener('click', async () => {
      const key = sw.dataset.key;
      const val = !sw.classList.contains('on');
      sw.classList.toggle('on', val);
      curSettings[key] = val;
      if(window.applyVisuals)window.applyVisuals(curSettings);
      await window.kbrowser.setSettings({ [key]: val });
      flashSaved();
    });
  });

  // --- Селектор стиля фона ---
  const bgGrid = document.getElementById('bgGrid');
  const BG_STYLES=window.BACKGROUNDS;
  function renderBgGrid(active) {
    if(bgGrid.children.length!==BG_STYLES.length){
      bgGrid.replaceChildren();
      for(const id of BG_STYLES){
        const el=document.createElement('button');el.type='button';el.dataset.backgroundChoice=id;
        el.className='bg-swatch';
        const prev=document.createElement('div');prev.className='bg-prev';
        const name=document.createElement('span');name.className='bg-name';
        const check=document.createElement('span');check.className='bg-choice-mark';check.setAttribute('aria-hidden','true');
        name.append(check,document.createElement('span'));
        el.append(prev,name);bgGrid.appendChild(el);
        window.BackgroundScenes?.preview(prev,id);
        el.addEventListener('click',async()=>{
          curSettings.bgStyle=id;
          renderBgGrid(id);
          if(window.applyVisuals)window.applyVisuals(curSettings);
          await window.kbrowser.setSettings({bgStyle:id});
          flashSaved();
        });
      }
    }
    for(const el of bgGrid.children){
      const selected=el.dataset.backgroundChoice===active;
      el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',String(selected));
      el.querySelector('.bg-name>span:last-child').textContent=T('settings.bg.'+el.dataset.backgroundChoice);
    }
  }

  // Filter cache is app-wide; automatic refresh is an opt-in for the active profile.
  let lastFilterStatus=null;
  function renderFilterStatus(status) {
    if(!status)return;
    lastFilterStatus=status;
    const versions=Array.isArray(status.versions)?status.versions:[];
    const fmt=v=>v.slice(6,8)+'.'+v.slice(4,6)+'.'+v.slice(0,4)+' '+v.slice(8,10)+':'+v.slice(10,12)+' UTC';
    document.getElementById('filterVersions').textContent=versions.map(v=>v.title+' · '+fmt(v.version)).join(' / ')||'—';
    const source=document.getElementById('filterSource');
    source.textContent=T(status.source==='cache'?'settings.filters.cached':'settings.filters.bundled');
    const message=document.getElementById('filterStatus');
    message.textContent=T('settings.filters.'+status.state);
    message.classList.toggle('filter-failed',status.state==='error');
    document.getElementById('filterChecked').textContent=status.checkedAt
      ? T('settings.filters.checked')+' '+new Date(status.checkedAt).toLocaleString(window.I18N.lang)
      : T('settings.filters.notChecked');
    document.getElementById('refreshFiltersBtn').disabled=status.state==='updating';
  }
  window.kbrowser.onFilterStatus(renderFilterStatus);
  document.getElementById('refreshFiltersBtn').addEventListener('click',async()=>{
    document.getElementById('refreshFiltersBtn').disabled=true;
    try{renderFilterStatus(await window.kbrowser.refreshFilters());}
    catch{renderFilterStatus({...lastFilterStatus,state:'error'});}
  });

  // --- Радиус скруглений ---
  const radiusSlider = document.getElementById('radiusSlider');
  const radiusValue = document.getElementById('radiusValue');
  let radiusSaveTimer = null;
  function reflectRadius(v) {
    radiusValue.textContent = v;
    curSettings.cornerRadius = v;
    if (window.applyVisuals) window.applyVisuals(curSettings);
  }
  radiusSlider.addEventListener('input', () => {
    const v = parseInt(radiusSlider.value, 10);
    reflectRadius(v);
    clearTimeout(radiusSaveTimer);
    radiusSaveTimer = setTimeout(() => { window.kbrowser.setSettings({ cornerRadius: v }); flashSaved(); }, 120);
  });

  // --- Имя для приветствия ---
  const userName = document.getElementById('userName');
  async function saveUserName() {
    await window.kbrowser.setSettings({ userName: userName.value.trim() });
    flashSaved();
  }
  userName.addEventListener('change', saveUserName);
  userName.addEventListener('blur', saveUserName);

  // --- Менеджер быстрых ссылок ---
  const qlList = document.getElementById('qlList');
  const DEFAULT_LINKS = [
    { name: 'YouTube', url: 'https://youtube.com' },
    { name: 'GitHub', url: 'https://github.com' },
    { name: 'Wikipedia', url: 'https://wikipedia.org' },
    { name: 'ChatGPT', url: 'https://chatgpt.com' },
    { name: 'Reddit', url: 'https://reddit.com' }
  ];
  let quickLinks = [];

  function normUrl(u) {
    u = (u || '').trim();
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : 'https://' + u;
  }
  async function saveQuickLinks() {
    await window.kbrowser.setSettings({ quickLinks });
    flashSaved();
  }
  function renderQuickLinks() {
    qlList.innerHTML = '';
    quickLinks.forEach((lk, i) => {
      const row = document.createElement('div');
      row.className = 'ql-item';
      row.innerHTML = `
        <span class="ql-dot"></span>
        <span class="ql-name"></span>
        <span class="ql-url"></span>
        <div class="ql-row-actions">
          <button class="icon-btn" data-act="up" title="↑"${i === 0 ? ' disabled' : ''}><span data-icon="back"></span></button>
          <button class="icon-btn" data-act="edit" title="${T('profcard.rename')}"><span data-icon="edit"></span></button>
          <button class="icon-btn danger" data-act="del" title="${T('profcard.delete')}"><span data-icon="trash"></span></button>
        </div>`;
      row.querySelector('.ql-name').textContent = lk.name;
      row.querySelector('.ql-url').textContent = lk.url;
      row.querySelector('[data-act="up"]').addEventListener('click', () => {
        if (i === 0) return;
        [quickLinks[i-1], quickLinks[i]] = [quickLinks[i], quickLinks[i-1]];
        renderQuickLinks(); saveQuickLinks();
      });
      row.querySelector('[data-act="edit"]').addEventListener('click', () => openQlModal(i));
      row.querySelector('[data-act="del"]').addEventListener('click', () => {
        quickLinks.splice(i, 1); renderQuickLinks(); saveQuickLinks();
      });
      window.ICONS.hydrate(row);
      qlList.appendChild(row);
    });
  }

  // Модал ссылки в настройках
  const qlModal = document.getElementById('qlModal');
  const qlName = document.getElementById('qlName');
  const qlUrl = document.getElementById('qlUrl');
  let qlEditIndex = -1;
  function openQlModal(i) {
    qlEditIndex = i;
    const lk = i >= 0 ? quickLinks[i] : { name: '', url: '' };
    document.getElementById('qlModalTitle').textContent = T(i >= 0 ? 'newtab.editLink' : 'newtab.addLink');
    qlName.value = lk.name || '';
    qlUrl.value = lk.url || '';
    qlModal.classList.add('open');
    setTimeout(() => qlName.focus(), 30);
  }
  function closeQlModal() { qlModal.classList.remove('open'); }
  function commitQl() {
    const name = qlName.value.trim();
    const url = normUrl(qlUrl.value);
    if (!name || !url) { closeQlModal(); return; }
    if (qlEditIndex >= 0) quickLinks[qlEditIndex] = { name, url };
    else quickLinks.push({ name, url });
    closeQlModal(); renderQuickLinks(); saveQuickLinks();
  }
  document.getElementById('qlOk').addEventListener('click', commitQl);
  document.getElementById('qlCancel').addEventListener('click', closeQlModal);
  qlModal.addEventListener('click', (e) => { if (e.target === qlModal) closeQlModal(); });
  qlUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitQl(); if (e.key === 'Escape') closeQlModal(); });
  qlName.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeQlModal(); });

  document.getElementById('qlAddBtn').addEventListener('click', () => openQlModal(-1));
  document.getElementById('qlResetBtn').addEventListener('click', () => {
    quickLinks = DEFAULT_LINKS.slice();
    renderQuickLinks(); saveQuickLinks();
  });

  // --- Профили ---
  const profilesList = document.getElementById('profilesList');
  const addProfileBtn = document.getElementById('addProfileBtn');

  function initials(name) { return (name || '?').trim().charAt(0).toUpperCase() || '?'; }

  // Загрузка картинки → квадратный кроп → downscale до 128px → dataURL (PNG/JPEG).
  function pickAvatar() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      inp.addEventListener('change', () => {
        const file = inp.files && inp.files[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const SIZE = 128;
            const canvas = document.createElement('canvas');
            canvas.width = SIZE; canvas.height = SIZE;
            const ctx = canvas.getContext('2d');
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
            ctx.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
            // JPEG экономит размер store.json; для картинок с прозрачностью это ок (фон чёрный).
            resolve(canvas.toDataURL('image/jpeg', 0.85));
          };
          img.onerror = () => resolve(null);
          img.src = reader.result;
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      inp.click();
    });
  }

  // Модал ввода имени (замена window.prompt, недоступного в Electron-рендерере)
  const nameModal = document.getElementById('nameModal');
  const nameModalTitle = document.getElementById('nameModalTitle');
  const nameModalInput = document.getElementById('nameModalInput');
  let nameResolve = null;

  function askName(title, initial) {
    nameModalTitle.textContent = title;
    nameModalInput.value = initial || '';
    nameModal.classList.add('open');
    setTimeout(() => { nameModalInput.focus(); nameModalInput.select(); }, 30);
    return new Promise((resolve) => { nameResolve = resolve; });
  }
  function closeNameModal(value) {
    nameModal.classList.remove('open');
    const r = nameResolve; nameResolve = null;
    if (r) r(value);
  }
  document.getElementById('nameModalOk').addEventListener('click', () => closeNameModal(nameModalInput.value.trim() || null));
  document.getElementById('nameModalCancel').addEventListener('click', () => closeNameModal(null));
  nameModal.addEventListener('click', (e) => { if (e.target === nameModal) closeNameModal(null); });
  nameModalInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') closeNameModal(nameModalInput.value.trim() || null);
    if (e.key === 'Escape') closeNameModal(null);
  });

  function renderProfiles(payload) {
    const { activeProfileId, profiles } = payload || {};
    if (!Array.isArray(profiles)) return;
    profilesList.innerHTML = '';
    for (const p of profiles) {
      const isActive = p.id === activeProfileId;
      const card = document.createElement('div');
      card.className = 'prof-card' + (isActive ? ' active' : '');
      const grad = `linear-gradient(135deg, ${p.color}, color-mix(in srgb, ${p.color} 55%, #fff))`;
      const avStyle = p.avatar
        ? `background-image:url('${p.avatar}')`
        : `background:${grad}`;
      card.innerHTML = `
        <span class="prof-av" title="${T('profcard.changePhoto')}">
          <span class="prof-initial"></span>
          <span class="cam" data-icon="camera"></span>
          ${p.avatar ? `<span class="av-reset" data-act="av-reset" title="${T('profcard.removePhoto')}" data-icon="close"></span>` : ''}
        </span>
        <div class="prof-meta">
          <div class="prof-name"></div>
          <div class="prof-tag">${isActive ? T('profcard.active') : T('profcard.switchHint')}</div>
        </div>
        <div class="prof-actions">
          ${isActive ? '' : `<button class="btn prof-use" data-act="use">${T('profcard.use')}</button>`}
          <button class="icon-btn" data-act="rename" title="${T('profcard.rename')}"><span data-icon="edit"></span></button>
          <button class="icon-btn danger" data-act="delete" title="${T('profcard.delete')}"${profiles.length <= 1 ? ' disabled' : ''}><span data-icon="trash"></span></button>
        </div>
      `;
      card.querySelector('.prof-name').textContent=p.name;
      const av=card.querySelector('.prof-av');
      av.style.background=p.avatar?'' : grad;
      if(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(p.avatar||''))av.style.backgroundImage='url("'+p.avatar+'")';
      else card.querySelector('.prof-initial').textContent=initials(p.name);

      const useBtn = card.querySelector('[data-act="use"]');
      if (useBtn) useBtn.addEventListener('click', () => window.kbrowser.switchProfile(p.id));

      // Клик по аватару — выбрать фото; клик по крестику на нём — сбросить.
      const avEl = card.querySelector('.prof-av');
      avEl.addEventListener('click', async (e) => {
        if (e.target.closest('[data-act="av-reset"]')) {
          e.stopPropagation();
          renderProfiles(await window.kbrowser.setProfileAvatar(p.id, ''));
          flashSaved();
          return;
        }
        const dataUrl = await pickAvatar();
        if (!dataUrl) return;
        renderProfiles(await window.kbrowser.setProfileAvatar(p.id, dataUrl));
        flashSaved();
      });

      card.querySelector('[data-act="rename"]').addEventListener('click', async () => {
        const name = await askName(T('modal.renameTitle'), p.name);
        if (name === null) return;
        renderProfiles(await window.kbrowser.renameProfile(p.id, name));
        flashSaved();
      });
      const delBtn = card.querySelector('[data-act="delete"]');
      delBtn.addEventListener('click', async () => {
        if (profiles.length <= 1) return;
        if (!confirm(T('profcard.deleteConfirm', { name: p.name }))) return;
        renderProfiles(await window.kbrowser.deleteProfile(p.id));
        flashSaved();
      });
      window.ICONS.hydrate(card);
      profilesList.appendChild(card);
    }
  }

  addProfileBtn.addEventListener('click', async () => {
    const name = await askName(T('modal.newTitle'), '');
    if (name === null) return;
    renderProfiles(await window.kbrowser.createProfile(name));
    flashSaved();
  });

  if (window.kbrowser.onProfilesChanged) {
    window.kbrowser.onProfilesChanged((payload) => renderProfiles(payload));
  }

  async function init() {
    const settings = await window.kbrowser.getSettings();

    window.I18N.setLang(settings.language || 'ru');
    window.I18N.apply();
    window.applyTheme(settings.theme||'mono');
    window.applyFontWeight(settings.fontWeight||'bold');
    renderLangToggle(settings.language || 'ru');
    if (window.applyVisuals) window.applyVisuals(settings);

    for (const r of radios) r.checked = (r.value === settings.startupMode);
    customUrl.value = settings.customUrl || '';

    showSearch(settings);

    renderThemeGrid(settings.theme || 'mono');
    renderWeightToggle(settings.fontWeight || 'bold');

    const scale = settings.uiScale || 1;
    scaleSlider.value = String(scale);
    reflectScale(scale);

    // Новые тумблеры/поля кастомизации
    curSettings=settings;
    renderStyleGrid(settings.appearanceStyle||'glass');renderThemeGrid(settings.theme||'mono');renderCustomColors(settings);renderChoices(settings);
    renderSwitches(settings);
    renderExceptions(settings);
    renderBgGrid(settings.bgStyle || 'aurora');
    const rad = settings.cornerRadius || 12;
    radiusSlider.value = String(rad);
    radiusValue.textContent = rad;
    userName.value = settings.userName || '';
    quickLinks = Array.isArray(settings.quickLinks) ? settings.quickLinks.slice() : DEFAULT_LINKS.slice();
    renderQuickLinks();

    try { renderProfiles(await window.kbrowser.listProfiles()); } catch {}

    try {
      document.getElementById('appVersion').textContent = await window.kbrowser.getAppVersion();
      document.getElementById('electronVersion').textContent = await window.kbrowser.getElectronVersion();
      document.getElementById('chromiumVersion').textContent=await window.kbrowser.getChromiumVersion();
      document.getElementById('sideVersion').textContent=await window.kbrowser.getAppVersion();
    } catch {}
    try {
      document.getElementById('adblockCount').textContent = await window.kbrowser.getAdblockCount();
      renderFilterStatus(await window.kbrowser.getFilterStatus());
    } catch {}
    try {
      const bms = await window.kbrowser.getBookmarks();
      document.getElementById('bookmarksCount').textContent = Array.isArray(bms) ? bms.length : 0;
    } catch {}
  }

  async function saveStartup() {
    const mode = document.querySelector('input[name="startup"]:checked')?.value || 'home';
    await window.kbrowser.setSettings({ startupMode: mode, customUrl: customUrl.value.trim() });
    flashSaved();
  }

  function showSearch(settings,updateInput=true) {
    const s=window.BrowserSearch.normalize(settings);
    for(const r of searchRadios)r.checked=r.value===s.searchEngine;
    if(updateInput)customSearchUrl.value=s.customSearchUrl;
    document.getElementById('searchError').textContent='';
    document.getElementById('searchPreview').textContent=s.customSearchUrl?window.BrowserSearch.search('example query',{searchEngine:'custom',customSearchUrl:s.customSearchUrl}):'';
  }
  async function saveSearch() {
    const engine=document.querySelector('input[name="searchEngine"]:checked')?.value||'google';
    const value=customSearchUrl.value.trim(),valid=window.BrowserSearch.template(value);
    const error=document.getElementById('searchError');
    if(engine==='custom'&&!valid){
      error.textContent=T('settings.search.invalid');
      if(engine==='custom')customSearchUrl.focus();
      return;
    }
    const returned=await window.kbrowser.setSettings({searchEngine:engine,customSearchUrl:valid||''});
    showSearch(returned);flashSaved();
  }

  radios.forEach(r => r.addEventListener('change', saveStartup));
  customUrl.addEventListener('change', saveStartup);
  customUrl.addEventListener('blur', saveStartup);

  searchRadios.forEach(r => r.addEventListener('change', saveSearch));
  customSearchUrl.addEventListener('change', saveSearch);
  customSearchUrl.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveSearch();}});

  document.getElementById('clearPageZoomsBtn').addEventListener('click',async()=>{if(!confirm(T('zoom.confirmClear')))return;await window.kbrowser.clearPageZooms();flashSaved();});

  document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
    if(!confirm(T('settings.confirmClear')))return;
    await window.kbrowser.clearHistory();
    flashSaved();
  });
  document.getElementById('clearBookmarksBtn').addEventListener('click', async () => {
    if(!confirm(T('settings.confirmClear')))return;
    await window.kbrowser.clearBookmarks();
    document.getElementById('bookmarksCount').textContent = 0;
    flashSaved();
  });
  document.getElementById('clearDownloadsBtn').addEventListener('click', async () => {
    if(!confirm(T('downloads.confirm.clear')+' '+T('downloads.keepFiles')))return;
    await window.kbrowser.clearDownloads(true);
    flashSaved();
  });
  document.getElementById('clearBrowsingBtn').addEventListener('click', async () => {
    if(!confirm(T('settings.confirmClear')))return;
    await window.kbrowser.clearBrowsingData();
    flashSaved();
  });

  // Тема применяется вживую даже если поменяли из другой вкладки настроек
  if (window.kbrowser.onSettingsChanged) {
    window.kbrowser.onSettingsChanged((settings) => {
      window.applyTheme(settings.theme || 'mono');
      window.applyFontWeight(settings.fontWeight || 'bold');
      if (window.applyVisuals) window.applyVisuals(settings);
      window.I18N.setLang(settings.language || 'ru');
      window.I18N.apply();
      renderLangToggle(settings.language || 'ru');
      curSettings={...curSettings,...settings};
      renderFilterStatus(lastFilterStatus);
      if(document.activeElement!==customSearchUrl)showSearch(settings);
      renderStyleGrid(settings.appearanceStyle||'glass');renderThemeGrid(settings.theme||'mono');renderCustomColors(settings);renderChoices(settings);
      renderWeightToggle(settings.fontWeight || 'bold');
      window.kbrowser.listProfiles().then(renderProfiles).catch(() => {});
      renderSwitches(settings);
    renderExceptions(settings);
      renderBgGrid(settings.bgStyle || 'aurora');
      if (document.activeElement !== radiusSlider) {
        const rad = settings.cornerRadius || 12;
        radiusSlider.value = String(rad);
        radiusValue.textContent = rad;
      }
      if (document.activeElement !== userName) userName.value = settings.userName || '';
      if (Array.isArray(settings.quickLinks)) { quickLinks = settings.quickLinks.slice(); renderQuickLinks(); }
      if (document.activeElement !== scaleSlider) {
        const s = settings.uiScale || 1;
        scaleSlider.value = String(s);
        reflectScale(s);
      }
    });
  }

  // Счётчик закладок держим актуальным, если их меняют из другой вкладки
  if (window.kbrowser.onBookmarksChanged) {
    window.kbrowser.onBookmarksChanged((list) => {
      document.getElementById('bookmarksCount').textContent = Array.isArray(list) ? list.length : 0;
    });
  }

  init();
