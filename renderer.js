const tabstrip = document.getElementById('tabstrip');
const tabItems=document.getElementById('tabItems');
tabItems.addEventListener('wheel',e=>{if(tabItems.scrollWidth>tabItems.clientWidth){e.preventDefault();tabItems.scrollLeft+=e.deltaY||e.deltaX;}},{passive:false});
const newTabBtn = document.getElementById('newTabBtn');
const viewport = document.getElementById('viewport');
const urlbar = document.getElementById('urlbar');
const urlicon = document.getElementById('urlicon');
const backBtn = document.getElementById('backBtn');
const fwdBtn = document.getElementById('fwdBtn');
const reloadBtn = document.getElementById('reloadBtn');
const homeBtn = document.getElementById('homeBtn');
const historyBtn = document.getElementById('historyBtn');
const downloadsBtn = document.getElementById('downloadsBtn');
const settingsBtn = document.getElementById('settingsBtn');
const bookmarksBtn = document.getElementById('bookmarksBtn');
const starBtn = document.getElementById('starBtn');
const bookmarksBar = document.getElementById('bookmarksBar');

let tabs = [];
let activeId = null;
let tabCounter = 0, restoring=true, activeProfileId='default';
const closedTabs=[];
let starRevision=0, shieldRevision=0;
let currentSettings = { searchEngine: 'google', customSearchUrl: '', uiScale: 1 };
let tabPartition = 'persist:100browser-default'; // перезаписывается активным профилем при старте

const HOME = new URL('newtab.html', window.location.href).href;
const SETTINGS_URL = new URL('settings.html', window.location.href).href;
const HISTORY_URL = new URL('history.html', window.location.href).href;
const DOWNLOADS_URL = new URL('downloads.html', window.location.href).href;
const BOOKMARKS_URL = new URL('bookmarks.html', window.location.href).href;


const INTERNAL_URLS = new Set([SETTINGS_URL, HISTORY_URL, DOWNLOADS_URL, BOOKMARKS_URL]);

function isInternal(url) {
  try {const u=new URL(url);u.hash='';u.search='';return u.href===HOME||INTERNAL_URLS.has(u.href);}catch{return false;}
}

const SEARCH_TEMPLATES = {
  google: 'https://www.google.com/search?q=%s',
  duckduckgo: 'https://duckduckgo.com/?q=%s',
  bing: 'https://www.bing.com/search?q=%s'
};

function buildSearchUrl(query) {
  const engine = currentSettings.searchEngine || 'google';
  let template;
  if (engine === 'custom' && currentSettings.customSearchUrl) {
    template = currentSettings.customSearchUrl;
  } else {
    template = SEARCH_TEMPLATES[engine] || SEARCH_TEMPLATES.google;
  }
  return template.includes('%s') ? template.replace('%s', encodeURIComponent(query)) : template + encodeURIComponent(query);
}

function safeUrl(raw){try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password?u.href:(isInternal(u.href)?u.href:null);}catch{return null;}}
function getTabUrl(tab){try{return tab.webview.getURL()||tab.url||HOME;}catch{return tab.url||HOME;}}
function navigate(tab,url){const target=safeUrl(url);if(!tab||!target)return;tab.url=target;try{tab.webview.loadURL(target).catch(()=>{});}catch{}scheduleSessionSave();}
function resolveInput(raw) {
  const v = raw.trim();
  if (!v) return HOME;
  if (v === HOME) return HOME;
  const direct=safeUrl(v);
  if(direct)return direct;
  if(!/\s/.test(v)&&(/^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[\da-f:]+\])(?::\d+)?(?:[/?#]|$)/i.test(v))) {
    const local=safeUrl('http://'+v);if(local)return local;
  }
  if(!/\s/.test(v)&&/^[^/:?#]+\.[^/:?#]+(?::\d+)?(?:[/?#]|$)/.test(v)){
    const site=safeUrl('https://'+v);if(site)return site;
  }
  return safeUrl(buildSearchUrl(v)) || 'https://www.google.com/search?q='+encodeURIComponent(v);
}

function createTab(url = HOME,select=true) {
  url=safeUrl(url)||HOME;
  if(tabs.length>=150)return activeTab();
  const id = 'tab-' + (++tabCounter);

  const tabEl = document.createElement('div');
  tabEl.className = 'tab entering';
  tabEl.dataset.id = id;
  const newTabLabel = window.I18N.t('chrome.newtab');
  tabEl.innerHTML = `<span class="tab-favicon"></span><span class="tab-title">${newTabLabel}</span><span class="tab-close" data-icon="close"></span>`;
  window.ICONS.hydrate(tabEl);
  tabEl.setAttribute('role','tab');
  tabEl.addEventListener('auxclick',e=>{if(e.button===1){e.preventDefault();closeTab(id);}});
  tabEl.addEventListener('click', (e) => {
    if (e.target.classList.contains('tab-close')) return;
    switchTab(id);
  });
  tabEl.querySelector('.tab-close').addEventListener('click', (e) => {
    e.stopPropagation();
    closeTab(id);
  });
  tabItems.appendChild(tabEl);
  requestAnimationFrame(() => tabEl.classList.remove('entering'));

  const webview = document.createElement('webview');
  webview.setAttribute('partition', tabPartition);
  webview.setAttribute('allowpopups', '');
  webview.setAttribute('src', url);
  viewport.appendChild(webview);

  const tab = { id, tabEl, webview, url, title: window.I18N.t('chrome.newtab') };
  tabs.push(tab);

  webview.addEventListener('page-title-updated', (e) => {
    tab.title = e.title;
    tabEl.querySelector('.tab-title').textContent = e.title;
    tabEl.title=e.title;
  });

  // Масштаб UI применяем к содержимому вкладки, как только webview готов.
  webview.addEventListener('dom-ready', () => {
    try { webview.setZoomFactor(isInternal(getTabUrl(tab)) ? currentSettings.uiScale || 1 : 1); } catch {}
    tab.url=getTabUrl(tab);updateChromeIfActive(tab,tab.url);scheduleSessionSave();
  });

  webview.addEventListener('did-navigate', (e) => { tab.url=safeUrl(e.url)||getTabUrl(tab); updateChromeIfActive(tab,tab.url); scheduleSessionSave(); });
  webview.addEventListener('did-navigate-in-page', (e) => { if(e.isMainFrame){tab.url=safeUrl(e.url)||getTabUrl(tab);updateChromeIfActive(tab,tab.url);scheduleSessionSave();} });
  webview.addEventListener('did-fail-load', e=>{
    if(!e.isMainFrame||e.errorCode===-3)return;
    tab.title=window.I18N.t('chrome.newtab')+' · '+e.errorDescription;
    tabEl.querySelector('.tab-title').textContent=tab.title;
    if(tab.id===activeId){reloadBtn.classList.remove('spinning');updateNavButtons(tab);}
  });
  webview.addEventListener('did-start-loading', () => { if (tab.id === activeId) reloadBtn.classList.add('spinning'); });
  webview.addEventListener('did-stop-loading', () => {
    if(tab.id===activeId){reloadBtn.classList.remove('spinning');tab.url=getTabUrl(tab);updateChromeIfActive(tab,tab.url);scheduleSessionSave();}
  });

  if(select)switchTab(id);
  scheduleSessionSave();
  return tab;
}

function updateChromeIfActive(tab, url) {
  if (tab.id !== activeId) return;
  if(document.activeElement!==urlbar||!urlbar.dataset.editing)urlbar.value = isInternal(url) ? '' : url;
  urlicon.innerHTML = window.ICONS.get(isInternal(url)?'home':url.startsWith('https://')?'lock':'unlock');
  updateNavButtons(tab);
  refreshStar(url);refreshShield(url);
}

function updateNavButtons(tab) {
  // Сразу после appendChild webview ещё не прикреплён к guest-view — canGoBack()/
  // canGoForward() в этот момент бросают "must be attached to the DOM".
  try {
    backBtn.disabled = !tab.webview.canGoBack();
    fwdBtn.disabled = !tab.webview.canGoForward();
  } catch {
    backBtn.disabled = true;
    fwdBtn.disabled = true;
  }
}

function switchTab(id) {
  activeId = id;
  for (const t of tabs) {
    const isActive = t.id === id;
    t.tabEl.classList.toggle('active', isActive);
    t.tabEl.setAttribute('aria-selected',String(isActive));
    t.webview.classList.toggle('active', isActive);
  }
  const tab = tabs.find(t => t.id === id);
  if (tab) {
    tab.tabEl.scrollIntoView({block:'nearest',inline:'nearest'});
    const url=getTabUrl(tab);
    delete urlbar.dataset.editing;
    urlbar.value=isInternal(url)?'':url;
    urlicon.innerHTML=window.ICONS.get(isInternal(url)?'home':url.startsWith('https://')?'lock':'unlock');
    updateNavButtons(tab);refreshStar(url);refreshShield(url);
    try{reloadBtn.classList.toggle('spinning',tab.webview.isLoading());}catch{reloadBtn.classList.remove('spinning');}
    scheduleSessionSave();
  }
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  const [tab] = tabs.splice(idx, 1);
  closedTabs.push(getTabUrl(tab));if(closedTabs.length>30)closedTabs.shift();

  tab.tabEl.classList.add('leaving');
  setTimeout(() => tab.tabEl.remove(), 160);
  tab.webview.remove();

  if (tabs.length === 0) {
    createTab();
    return;
  }
  if (activeId === id) {
    const next = tabs[idx] || tabs[idx - 1] || tabs[0];
    switchTab(next.id);
  }
  scheduleSessionSave();
}

function activeTab() {
  return tabs.find(t => t.id === activeId);
}

function openOrFocus(url) {
  const existing = tabs.find(t => getTabUrl(t) === url);
  if (existing) { switchTab(existing.id); return; }
  createTab(url);
}

// --- Сохранение сессии (для восстановления вкладок при следующем запуске) ---
function scheduleSessionSave() {
  if(restoring||!activeId)return;
  window.kbrowser.saveSessionTabs({profileId:activeProfileId,urls:tabs.map(getTabUrl),activeIndex:tabs.findIndex(t=>t.id===activeId)});
}
window.addEventListener('pagehide',scheduleSessionSave);

// --- Навигация ---
urlbar.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const dest = resolveInput(urlbar.value);
    delete urlbar.dataset.editing;
    navigate(activeTab(),dest);
    activeTab()?.webview.focus();
  }
});
urlbar.addEventListener('focus', () => urlbar.select());
urlbar.addEventListener('input',()=>urlbar.dataset.editing='1');
urlbar.addEventListener('blur',()=>{delete urlbar.dataset.editing;});

backBtn.addEventListener('click', () => activeTab().webview.goBack());
fwdBtn.addEventListener('click', () => activeTab().webview.goForward());
reloadBtn.addEventListener('click', () => {
  const wv = activeTab().webview;
  wv.isLoading() ? wv.stop() : wv.reload();
});
homeBtn.addEventListener('click', () => navigate(activeTab(),HOME));

historyBtn.addEventListener('click', () => openOrFocus(HISTORY_URL));
downloadsBtn.addEventListener('click', () => openOrFocus(DOWNLOADS_URL));
settingsBtn.addEventListener('click', () => openOrFocus(SETTINGS_URL));
bookmarksBtn.addEventListener('click', () => openOrFocus(BOOKMARKS_URL));

// --- Закладки ---
// Текущий url активной вкладки; internal-страницы (newtab/settings/...) в закладки не кладём.
function activeUrl() {
  const tab = activeTab();
  if (!tab) return '';
  try { return tab.webview.getURL() || ''; } catch { return ''; }
}

async function refreshStar(url) {
  const u = url != null ? url : activeUrl();
  const revision=++starRevision;
  if (!u || isInternal(u)) {
    starBtn.classList.remove('marked');
    starBtn.innerHTML = window.ICONS.get('star');
    starBtn.disabled = true;
    return;
  }
  starBtn.disabled = false;
  let has = false;
  try { has = await window.kbrowser.hasBookmark(u); } catch {}
  if(revision!==starRevision||activeUrl()!==u)return;
  starBtn.classList.toggle('marked', has);
  starBtn.innerHTML = window.ICONS.get(has ? 'starFill' : 'star');
}

starBtn.addEventListener('click', async () => {
  const tab = activeTab();
  if (!tab) return;
  const url = activeUrl();
  if (!url || isInternal(url)) return;
  try {
    const { bookmarked } = await window.kbrowser.toggleBookmark(url, tab.title);
    if(tab!==activeTab()||url!==activeUrl())return;
    starBtn.classList.toggle('marked', bookmarked);
    starBtn.innerHTML = window.ICONS.get(bookmarked ? 'starFill' : 'star');
  } catch {}
});

function renderBookmarksBar(list) {
  bookmarksBar.innerHTML = '';
  const items = Array.isArray(list) ? list : [];
  document.body.classList.toggle('has-bookmarks-bar', items.length > 0);
  // list приходит уже в обратном порядке (свежие сверху); в баре показываем
  // слева направо от старых к новым, чтобы порядок не прыгал при добавлении.
  for (const bm of items.slice().reverse()) {
    const el = document.createElement('div');
    el.className = 'bm-item';
    el.title = bm.title || bm.url;
    el.innerHTML = `<span class="bm-dot"></span><span class="bm-title"></span>`;
    el.querySelector('.bm-title').textContent = bm.title || bm.url;
    el.addEventListener('click', () => {
      const t = activeTab();
      if (t) navigate(t,bm.url);
    });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) createTab(bm.url); });
    el.addEventListener('contextmenu', async (e) => {
      e.preventDefault();
      try { await window.kbrowser.removeBookmark(bm.id); } catch {}
    });
    bookmarksBar.appendChild(el);
  }
}

async function loadBookmarksBar() {
  try { renderBookmarksBar(await window.kbrowser.getBookmarks()); } catch {}
}

if (window.kbrowser.onBookmarksChanged) {
  window.kbrowser.onBookmarksChanged((list) => {
    renderBookmarksBar(list);
    refreshStar();
  });
}

newTabBtn.addEventListener('click', () => createTab());

// --- Управление окном ---
document.getElementById('winMin').addEventListener('click', () => window.kbrowser.minimize());
document.getElementById('winMax').addEventListener('click', () => window.kbrowser.maximizeToggle());
document.getElementById('winClose').addEventListener('click', () => window.kbrowser.close());

// --- Счётчик заблокированной рекламы ---
const shieldCount = document.getElementById('shieldCount');
const shield = document.getElementById('shield');
async function refreshShield(url=activeUrl()) {
  const revision=++shieldRevision;
  const disabled=!url||isInternal(url);
  shield.disabled=disabled;
  if(disabled){shield.classList.remove('off');shield.title=window.I18N.t('chrome.shield');return;}
  try {
    const state=await window.kbrowser.getSiteBlockState(url);
    if(revision!==shieldRevision)return;
    shield.classList.toggle('off',!state.enabled);
    shield.setAttribute('aria-pressed',String(state.enabled));
    shield.title=window.I18N.t(state.enabled?'chrome.shieldOn':'chrome.shieldOff');
  } catch {}
}
shield.addEventListener('click',async()=>{
  const tab=activeTab(),url=activeUrl();
  if(!tab||!url||isInternal(url))return;
  await window.kbrowser.toggleSiteBlock(url);
  await refreshShield(url);
  if(tab===activeTab())tab.webview.reload();
});
window.kbrowser.onAdblockCount((count) => {
  shieldCount.textContent = count;
  shield.classList.add('blocking');
});

// --- Индикатор активных загрузок ---
async function refreshDownloads(){
  try{const list=await window.kbrowser.getDownloads();downloadsBtn.classList.toggle('has-activity',list.some(d=>d.state==='progressing'));}catch{}
}
window.kbrowser.onDownloadUpdate(refreshDownloads);
refreshDownloads();

// Shortcuts are handled by the main process in both host and guest, so they
// remain active while a site is focused. No duplicate renderer key-down handler.
window.kbrowser.onTabCommand(({action,param})=>{
  const tab=activeTab(),idx=tabs.indexOf(tab);
  switch(action){
    case 'new':createTab();urlbar.focus();break;
    case 'reopen':if(closedTabs.length)createTab(closedTabs.pop());break;
    case 'close':if(tab)closeTab(tab.id);break;
    case 'address':urlbar.focus();urlbar.select();break;
    case 'reload':reloadBtn.click();break;
    case 'next':if(tabs.length)switchTab(tabs[(idx+1)%tabs.length].id);break;
    case 'prev':if(tabs.length)switchTab(tabs[(idx+tabs.length-1)%tabs.length].id);break;
    case 'select':if(tabs.length)switchTab((param===9?tabs.at(-1):tabs[param-1]||tab).id);break;
    case 'history':historyBtn.click();break;
    case 'downloads':downloadsBtn.click();break;
    case 'bookmark':starBtn.click();break;
    case 'back':if(!backBtn.disabled)backBtn.click();break;
    case 'forward':if(!fwdBtn.disabled)fwdBtn.click();break;
    case 'fullscreen':window.kbrowser.fullscreen();break;
  }
});
window.addEventListener('keydown',e=>{if(e.key==='Escape'){closeProfileMenu();if(document.activeElement===urlbar){delete urlbar.dataset.editing;urlbar.value=isInternal(activeUrl())?'':activeUrl();urlbar.blur();}}});

// --- window.open()/target=_blank/редиректы: главный процесс просит открыть новую вкладку ---
if (window.kbrowser.onOpenNewTab) {
  window.kbrowser.onOpenNewTab((url) => { if (url) createTab(url); });
}

// --- Профили ---
const profileBtn = document.getElementById('profileBtn');
const profileMenu = document.getElementById('profileMenu');
const profileAvatar = document.getElementById('profileAvatar');
const profileList = document.getElementById('profileList');
const profileAddBtn = document.getElementById('profileAddBtn');
const profileManageBtn = document.getElementById('profileManageBtn');

function initials(name) {
  return (name || '?').trim().charAt(0).toUpperCase() || '?';
}

// Отрисовать аватар профиля в кружок: фото если задано, иначе градиент+инициал.
function paintAvatar(el, p) {
  if (p.avatar) {
    el.textContent = '';
    el.style.background = `center/cover no-repeat url("${p.avatar}")`;
  } else {
    el.textContent = initials(p.name);
    el.style.background = `linear-gradient(135deg, ${p.color}, color-mix(in srgb, ${p.color} 55%, #fff))`;
  }
}

function renderProfiles(payload) {
  const { activeProfileId, profiles } = payload || {};
  if (!Array.isArray(profiles)) return;
  const active = profiles.find(p => p.id === activeProfileId) || profiles[0];
  if (active) {
    paintAvatar(profileAvatar, active);
    profileBtn.title = window.I18N.t('profile.tooltip', { name: active.name });
  }
  profileList.innerHTML = '';
  for (const p of profiles) {
    const row = document.createElement('div');
    row.className = 'profile-row' + (p.id === activeProfileId ? ' active' : '');
    row.innerHTML =
      `<span class="pr-avatar"></span>` +
      `<span class="pr-name"></span>` +
      `<span class="pr-check">${window.ICONS.get('check')}</span>`;
    paintAvatar(row.querySelector('.pr-avatar'), p);
    row.querySelector('.pr-name').textContent = p.name;
    row.addEventListener('click', async () => {
      closeProfileMenu();
      if (p.id !== activeProfileId) {scheduleSessionSave();await window.kbrowser.switchProfile(p.id);} // main перезагрузит окно
    });
    profileList.appendChild(row);
  }
}

function openProfileMenu() { profileMenu.classList.add('open'); }
function closeProfileMenu() { profileMenu.classList.remove('open'); }

profileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  profileMenu.classList.toggle('open');
});
profileMenu.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => closeProfileMenu());

profileAddBtn.addEventListener('click', async () => {
  closeProfileMenu();
  // Имя по умолчанию; переименовать можно в Настройках → Профили.
  const payload = await window.kbrowser.createProfile('Новый профиль');
  const created = payload.profiles[payload.profiles.length - 1];
  if (created) await window.kbrowser.switchProfile(created.id); // сразу переключаемся в новый профиль
});
profileManageBtn.addEventListener('click', () => {
  closeProfileMenu();
  openOrFocus(SETTINGS_URL);
});

if (window.kbrowser.onProfilesChanged) {
  window.kbrowser.onProfilesChanged((payload) => renderProfiles(payload));
}

// --- Тема и жирность шрифта: применяем при старте и вживую по broadcast'у ---
function applySettingsToUI(settings) {
  currentSettings = { ...currentSettings, ...settings };
  if (window.I18N) { window.I18N.setLang(settings.language || 'ru'); window.I18N.apply(); }
  if (window.applyTheme) window.applyTheme(settings.theme || 'mono');
  if (window.applyFontWeight) window.applyFontWeight(settings.fontWeight || 'bold');
  if (window.applyVisuals) window.applyVisuals(settings);
  // Масштаб содержимого вкладок (хром масштабирует главный процесс через setZoomFactor).
  const scale = settings.uiScale || 1;
  for (const t of tabs) {
    try { t.webview.setZoomFactor(isInternal(getTabUrl(t))?scale:1); } catch {}
  }
}

if (window.kbrowser.onSettingsChanged) {
  window.kbrowser.onSettingsChanged(settings=>{applySettingsToUI(settings);refreshShield();});
}

// --- Старт: открываем вкладки согласно настройке (домашняя / прошлая сессия / заданный урл) ---
(async () => {
  // Сначала язык/тема — чтобы весь хром и тултипы сразу были на нужном языке.
  try {
    const settings = await window.kbrowser.getSettings();
    applySettingsToUI(settings);
  } catch {}

  // Партиция активного профиля — до создания любых webview, чтобы вкладки
  // сразу жили в правильной (изолированной) сессии.
  try {
    const profiles = await window.kbrowser.listProfiles();
    if(profiles&&profiles.partition){tabPartition=profiles.partition;activeProfileId=profiles.activeProfileId;}
    renderProfiles(profiles);
  } catch {}

  let startup;
  try{startup=await window.kbrowser.getStartupUrls(HOME);}catch{}
  const urls=Array.isArray(startup?.urls)&&startup.urls.length?startup.urls:[HOME];
  urls.slice(0,150).forEach(u=>createTab(u,false));
  restoring=false;
  switchTab((tabs[Math.max(0,Math.min(tabs.length-1,startup?.activeIndex||0))]||tabs[0]).id);
  try{shieldCount.textContent=await window.kbrowser.getAdblockCount();}catch{}
  window.kbrowser.appReady();

})();
