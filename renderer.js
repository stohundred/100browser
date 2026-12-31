const tabstrip = document.getElementById('tabstrip');
const tabItems=document.getElementById('tabItems');
tabItems.addEventListener('wheel',e=>{if(tabItems.scrollWidth>tabItems.clientWidth){e.preventDefault();tabItems.scrollLeft+=e.deltaY||e.deltaX;}},{passive:false});
const newTabBtn = document.getElementById('newTabBtn');
const recentTabsBtn=document.getElementById('recentTabsBtn');
const tabPopup=document.getElementById('tabPopup');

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
const starBtn=document.getElementById('starBtn');
const siteDarkBtn=document.getElementById('siteDarkBtn');
const bookmarksBar = document.getElementById('bookmarksBar');

let tabs = [];
let activeId = null;
let tabCounter = 0, restoring=true, activeProfileId='default';
let popupMode='',recentRecords=[],recentRequest=0,reopening=false;
let starRevision=0, shieldRevision=0,darkRevision=0;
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

function safeUrl(raw){try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password?u.href:(isInternal(u.href)?u.href:null);}catch{return null;}}
function getTabUrl(tab){try{return safeUrl(tab.webview.getURL())||tab.url||HOME;}catch{return tab.url||HOME;}}
function navigate(tab,url){const target=safeUrl(url);if(!tab||!target)return;tab.pendingUrl=target;tab.url=target;try{tab.webview.loadURL(target).catch(()=>{});}catch{}scheduleSessionSave();}
function resolveInput(raw) {
  const v=raw.trim();
  if(!v)return HOME;
  return safeUrl(v)||window.BrowserSearch.resolve(v,currentSettings)||HOME;
}

const browsing=window.createBrowsingChrome({
  active:()=>activeTab(),url:getTabUrl,isWeb:u=>!!window.BrowserSearch.web(u),
  settings:()=>currentSettings,resolve:resolveInput,safe:safeUrl,navigate,
  closeMenus:()=>{closePopup();closeProfileMenu();closeClassicMenu();}
});

// Classic overflow opens the same authorized built-in actions as the toolbar.
const classicMenuBtn=document.getElementById('classicMenuBtn'),classicMenu=document.getElementById('classicMenu');
function closeClassicMenu(restoreFocus=false){
  if(!classicMenu||classicMenu.hidden)return;
  classicMenu.hidden=true;classicMenuBtn.setAttribute('aria-expanded','false');
  if(restoreFocus)classicMenuBtn.focus({preventScroll:true});
}
function showClassicMenu(){
  if(document.documentElement.dataset.appearance!=='chrome-classic')return;
  closePopup();closeProfileMenu();browsing.dismiss();
  classicMenu.hidden=false;classicMenuBtn.setAttribute('aria-expanded','true');
  const r=classicMenuBtn.getBoundingClientRect();
  classicMenu.style.top=Math.max(5,r.bottom+5)+'px';
  classicMenu.style.right=Math.max(5,innerWidth-r.right)+'px';
  classicMenu.querySelector('button').focus({preventScroll:true});
}
classicMenuBtn?.addEventListener('click',e=>{e.stopPropagation();if(classicMenu.hidden)showClassicMenu();else closeClassicMenu(true);});
classicMenu?.addEventListener('click',e=>{
  const item=e.target.closest('button');if(!item)return;
  closeClassicMenu();
  if(item.dataset.target)document.getElementById(item.dataset.target)?.click();
  else if(item.dataset.action==='find')browsing.shortcut('find');
});
classicMenu?.addEventListener('keydown',e=>{
  const items=[...classicMenu.querySelectorAll('button')],i=items.indexOf(document.activeElement);
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeClassicMenu(true);return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
    e.preventDefault();items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus({preventScroll:true});
  }
});
document.addEventListener('pointerdown',e=>{if(!classicMenu?.hidden&&!classicMenu.contains(e.target)&&!classicMenuBtn.contains(e.target))closeClassicMenu();});
window.addEventListener('resize',()=>closeClassicMenu());
function paintAddressIcon(url){
  const classic=document.documentElement.dataset.appearance==='chrome-classic';
  const internal=isInternal(url),home=url===HOME;
  urlicon.innerHTML=window.ICONS.get(classic&&home?'search':internal?'home':url.startsWith('https://')?'lock':'unlock');
  urlicon.classList.toggle('classic-internal',classic&&internal&&!home);
  if(classic&&internal&&!home){const mark=document.createElement('span');mark.textContent='100browser';urlicon.append(mark);}
}

function tabMeta(tab){return {pinned:tab.pinned,muted:tab.muted,title:tab.title};}
function renderTabAudio(tab) {
  const btn=tab.tabEl.querySelector('.tab-audio');
  btn.hidden=!(tab.muted||tab.audible);
  btn.innerHTML=window.ICONS.get(tab.muted?'mute':'volume');
  btn.title=window.I18N.t(tab.muted?'tabs.unmute':'tabs.mute');
  btn.setAttribute('aria-label',btn.title);
  btn.setAttribute('aria-pressed',String(tab.muted));
  tab.tabEl.classList.toggle('muted',tab.muted);
  tab.tabEl.classList.toggle('audible',tab.audible);
}
function renderTabIcon(tab) {
  const el=tab.tabEl.querySelector('.tab-favicon');el.replaceChildren();
  const url=tab.faviconPage||tab.url||HOME;
  if(tab.favicon) {
    const img=document.createElement('img');img.alt='';img.src=tab.favicon;
    img.addEventListener('error',()=>{ if(tab.favicon===img.src){tab.favicon=null;renderTabIcon(tab);} },{once:true});
    el.appendChild(img);return;
  }
  const icon=url===HOME?'home':url===SETTINGS_URL?'settings':url===BOOKMARKS_URL?'bookmarks':
      url===HISTORY_URL?'history':url===DOWNLOADS_URL?'download':'globe';
  el.innerHTML=window.ICONS.get(icon);
}
function updateTabLabel(tab,title) {
  if(typeof title==='string'&&title.trim())tab.title=title.slice(0,512);
  const classic=document.documentElement.dataset.appearance==='chrome-classic';
  const label=classic&&isInternal(getTabUrl(tab)) ? tab.title.replace(/ [—–-] 100 Browser$/i,'') : tab.title;
  tab.tabEl.querySelector('.tab-title').textContent=label;
  tab.tabEl.title=tab.title+(tab.pinned?' · '+window.I18N.t('tabs.pinned'):'');
  tab.tabEl.setAttribute('aria-label',tab.title);
}
function tellTabVisibility(tab){
  try{if(isInternal(getTabUrl(tab)))tab.webview.send('tabs:visibility',tab.id===activeId&&!document.hidden);}catch{}
}
function updateAudioMuted(tab) {
  try{tab.webview.setAudioMuted(tab.muted);}catch{}
  renderTabAudio(tab);
}
function toggleMute(tab) {
  if(!tab)return;
  tab.muted=!tab.muted;updateAudioMuted(tab);scheduleSessionSave();
}
function slotFor(pinned,index) {
  const n=tabs.filter(t=>t.pinned).length;
  return pinned?Math.max(0,Math.min(n,Number.isInteger(index)?index:n)):
      Math.max(n,Math.min(tabs.length,Number.isInteger(index)?index:tabs.length));
}
function insertTab(tab,index) {
  const at=slotFor(tab.pinned,index);
  tabs.splice(at,0,tab);
  tabItems.insertBefore(tab.tabEl,tabs[at+1]?.tabEl||null);
  tab.tabEl.classList.toggle('pinned',tab.pinned);
}
function togglePin(tab) {
  if(!tab)return;
  tabs.splice(tabs.indexOf(tab),1);tab.pinned=!tab.pinned;
  // Unpinned tabs return immediately after the pinned group.
  insertTab(tab,tabs.filter(t=>t.pinned).length);
  updateTabLabel(tab,tab.title);
  tab.tabEl.scrollIntoView({block:'nearest',inline:'nearest'});scheduleSessionSave();
}
function createTab(url = HOME,select=true,metadata={},index) {
  url=safeUrl(url)||HOME;
  if(tabs.length>=150)return null;
  const id='tab-'+(++tabCounter);
  const tabEl=document.createElement('div');
  tabEl.className='tab entering';
  tabEl.dataset.id=id;tabEl.tabIndex=0;tabEl.setAttribute('role','tab');
  tabEl.innerHTML='<span class="tab-favicon"></span><span class="tab-title"></span><button class="tab-audio" type="button" hidden></button><button class="tab-close" type="button" data-icon="close"></button>';
  window.ICONS.hydrate(tabEl);
  const webview=document.createElement('webview');
  webview.setAttribute('partition',tabPartition);
  webview.setAttribute('allowpopups','');
  webview.setAttribute('src',url);
  const tab={id,tabEl,webview,url,title:typeof metadata?.title==='string'&&metadata.title?metadata.title:window.I18N.t('chrome.newtab'),pinned:metadata?.pinned===true,muted:metadata?.muted===true,audible:false,favicon:null,faviconPage:url};
  browsing.attachTab(tab);
  insertTab(tab,index);updateTabLabel(tab,tab.title);renderTabIcon(tab);renderTabAudio(tab);
  tabEl.querySelector('.tab-close').title=window.I18N.t('tabs.close');
  tabEl.addEventListener('auxclick',e=>{if(e.button===1){e.preventDefault();closeTab(id);}});
  tabEl.addEventListener('click',e=>{if(!e.target.closest('.tab-close,.tab-audio'))switchTab(id);});
  tabEl.addEventListener('keydown',e=>{if(e.target!==tabEl)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();switchTab(id);}if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();const r=tabEl.getBoundingClientRect();openTabMenu(tab,r.left,r.bottom+2);}});
  tabEl.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();openTabMenu(tab,e.clientX,e.clientY);});
  tabEl.querySelector('.tab-close').addEventListener('click',e=>{e.stopPropagation();closeTab(id);});
  tabEl.querySelector('.tab-audio').addEventListener('click',e=>{e.stopPropagation();toggleMute(tab);});
  requestAnimationFrame(()=>tabEl.classList.remove('entering'));
  function syncPage(resetPending=true) {
    tab.url=getTabUrl(tab);if(resetPending)delete tab.pendingUrl;
    if(tab.faviconPage!==tab.url){tab.faviconPage=tab.url;tab.favicon=null;renderTabIcon(tab);}
    updateChromeIfActive(tab,tab.url);scheduleSessionSave();
  }
  webview.addEventListener('did-attach',()=>updateAudioMuted(tab));
  webview.addEventListener('page-title-updated',e=>{updateTabLabel(tab,e.title);scheduleSessionSave();});
  webview.addEventListener('did-start-navigation',e=>{
    if(e.isMainFrame&&!e.isInPlace){browsing.onNavigate(tab);tab.favicon=null;tab.faviconPage=safeUrl(e.url)||tab.url;renderTabIcon(tab);}
  });
  webview.addEventListener('dom-ready',()=>{
    updateAudioMuted(tab);syncPage();tellTabVisibility(tab);
  });
  webview.addEventListener('did-navigate',()=>syncPage());
  webview.addEventListener('did-navigate-in-page',e=>{if(e.isMainFrame){if(getTabUrl(tab)!==tab.url)browsing.onNavigate(tab);tab.url=getTabUrl(tab);tab.faviconPage=tab.url;updateChromeIfActive(tab,tab.url);scheduleSessionSave();}});
  webview.addEventListener('did-fail-load',e=>{
    if(!e.isMainFrame||e.errorCode===-3)return;
    delete tab.pendingUrl;
    updateTabLabel(tab,window.I18N.t('chrome.newtab')+' · '+e.errorDescription);
    if(tab.id===activeId){reloadBtn.classList.remove('spinning');updateNavButtons(tab);}
  });
  webview.addEventListener('did-start-loading',()=>{if(tab.id===activeId)reloadBtn.classList.add('spinning');});
  webview.addEventListener('did-stop-loading',()=>{
    if(tab.id===activeId)reloadBtn.classList.remove('spinning');
    syncPage();
  });
  viewport.appendChild(webview);
  if(select)switchTab(id);
  scheduleSessionSave();
  return tab;
}
function findContentsTab(contentsId){return tabs.find(tab=>{try{return tab.webview.getWebContentsId()===contentsId;}catch{return false;}});}
window.kbrowser.onTabFavicon(({contentsId,page,data})=>{
  const tab=findContentsTab(contentsId);
  if(!tab||getTabUrl(tab)!==page||!/^data:image\/(png|jpeg|gif|webp|x-icon);base64,/.test(data||''))return;
  tab.favicon=data;tab.faviconPage=page;renderTabIcon(tab);
});
window.kbrowser.onTabAudio(({contentsId,audible})=>{
  const tab=findContentsTab(contentsId);if(!tab)return;tab.audible=audible===true;renderTabAudio(tab);
});

function closePopup() {
  popupMode='';recentRequest++;tabPopup.hidden=true;tabPopup.replaceChildren();
  recentTabsBtn.setAttribute('aria-expanded','false');
  siteDarkBtn.setAttribute('aria-expanded','false');
}
function placePopup(x,y) {
  tabPopup.hidden=false;
  const w=tabPopup.offsetWidth,h=tabPopup.offsetHeight;
  tabPopup.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';
  tabPopup.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
}
function menuAction(icon,label,task,shortcut) {
  const button=document.createElement('button');button.className='tab-menu-item';button.type='button';
  const glyph=document.createElement('span');glyph.className='menu-icon';glyph.innerHTML=window.ICONS.get(icon);
  const text=document.createElement('span');text.className='menu-label';text.textContent=label;
  button.append(glyph,text);
  if(shortcut){const k=document.createElement('kbd');k.textContent=shortcut;button.append(k);}
  button.addEventListener('click',e=>{e.stopPropagation();closePopup();task();});
  return button;
}
function openTabMenu(tab,x,y) {
  browsing.dismiss();closePopup();popupMode='tab';
  tabPopup.className='tab-popup';
  tabPopup.append(menuAction(tab.pinned?'unpin':'pin',window.I18N.t(tab.pinned?'tabs.unpin':'tabs.pin'),()=>togglePin(tab)));
  tabPopup.append(menuAction(tab.muted?'volume':'mute',window.I18N.t(tab.muted?'tabs.unmute':'tabs.mute'),()=>toggleMute(tab)));
  tabPopup.append(menuAction('restore',window.I18N.t('tabs.reopen'),()=>reopenTab(),'Ctrl+Shift+T'));
  tabPopup.append(document.createElement('hr'));
  tabPopup.append(menuAction('close',window.I18N.t('tabs.close'),()=>closeTab(tab.id),'Ctrl+W'));
  placePopup(x,y);tabPopup.querySelector('button')?.focus({preventScroll:true});
}
async function reopenTab(id) {
  if(reopening||tabs.length>=150||restoring)return;
  reopening=true;
  try{
    const item=await window.kbrowser.takeClosed(id,activeProfileId);
    if(item)createTab(item.url,true,item,item.index);
  }catch{}finally{reopening=false;}
}
function drawRecent() {
  if(popupMode!=='recent')return;
  tabPopup.replaceChildren();
  const head=document.createElement('div');head.className='recent-heading';
  const title=document.createElement('strong');title.textContent=window.I18N.t('tabs.recent');
  const clear=document.createElement('button');clear.className='recent-clear';clear.type='button';
  clear.textContent=window.I18N.t('tabs.clearRecent');clear.disabled=!recentRecords.length;
  clear.addEventListener('click',async e=>{e.stopPropagation();await window.kbrowser.clearClosed(activeProfileId);});
  head.append(title,clear);tabPopup.append(head);
  if(!recentRecords.length){const msg=document.createElement('p');msg.className='recent-empty';msg.textContent=window.I18N.t('tabs.recentEmpty');tabPopup.append(msg);}
  else for(const item of recentRecords){
    const row=document.createElement('button');row.type='button';row.className='recent-row';
    const glyph=document.createElement('span');glyph.className='menu-icon';glyph.innerHTML=window.ICONS.get(item.pinned?'pin':item.muted?'mute':'globe');
    const details=document.createElement('span');details.className='recent-text';
    const name=document.createElement('span');name.className='recent-title';name.textContent=item.title||item.url;
    const host=document.createElement('span');host.className='recent-url';try{const u=new URL(item.url);host.textContent=isInternal(item.url)?window.I18N.t('tabs.internal'):u.hostname+u.pathname;}catch{host.textContent='';}
    details.append(name,host);row.append(glyph,details);
    row.addEventListener('click',e=>{e.stopPropagation();closePopup();reopenTab(item.id);});tabPopup.append(row);
  }
  const r=recentTabsBtn.getBoundingClientRect();placePopup(r.left,r.bottom+4);
}
recentTabsBtn.addEventListener('click',async e=>{
  e.stopPropagation();browsing.dismiss();
  if(popupMode==='recent'){closePopup();return;}
  closePopup();popupMode='recent';tabPopup.className='tab-popup tab-recent-popup';recentRecords=[];drawRecent();
  recentTabsBtn.setAttribute('aria-expanded','true');
  const request=++recentRequest;
  try{const list=await window.kbrowser.recentTabs(activeProfileId);if(popupMode==='recent'&&request===recentRequest){recentRecords=Array.isArray(list)?list:[];drawRecent();tabPopup.querySelector('button:not(:disabled)')?.focus({preventScroll:true});}}catch{}
});
window.kbrowser.onRecentChanged(list=>{recentRecords=Array.isArray(list)?list:[];drawRecent();});
document.addEventListener('pointerdown',e=>{if(!tabPopup.contains(e.target)&&!recentTabsBtn.contains(e.target)&&!siteDarkBtn.contains(e.target))closePopup();});
window.addEventListener('resize',closePopup);
tabPopup.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();closePopup();return;}
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  const buttons=[...tabPopup.querySelectorAll('button:not(:disabled)')];if(!buttons.length)return;
  const i=buttons.indexOf(document.activeElement);
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
  e.preventDefault();buttons[next].focus();
});
function updateChromeIfActive(tab, url) {
  if (tab.id !== activeId) return;
  if(document.activeElement!==urlbar||!urlbar.dataset.editing)urlbar.value = isInternal(url) ? '' : url;
  paintAddressIcon(url);
  updateNavButtons(tab);
  refreshStar(url);refreshShield(url);refreshSiteDark(url);browsing.refreshZoom();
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
  closeClassicMenu();
  const changed=activeId!==id;
  activeId = id;
  for (const t of tabs) {
    const isActive = t.id === id;
    t.tabEl.classList.toggle('active', isActive);
    t.tabEl.setAttribute('aria-selected',String(isActive));
    t.webview.classList.toggle('active', isActive);
    tellTabVisibility(t);
  }
  const tab = tabs.find(t => t.id === id);
  if (tab) {
    tab.tabEl.scrollIntoView({block:'nearest',inline:'nearest'});
    const url=getTabUrl(tab);
    delete urlbar.dataset.editing;
    urlbar.value=isInternal(url)?'':url;
    paintAddressIcon(url);
    updateNavButtons(tab);refreshStar(url);refreshShield(url);refreshSiteDark(url);
    if(changed)browsing.onSwitch();else browsing.refreshZoom();
    try{reloadBtn.classList.toggle('spinning',tab.webview.isLoading());}catch{reloadBtn.classList.remove('spinning');}
    scheduleSessionSave();
  }
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx === -1) return;
  const [tab] = tabs.splice(idx, 1);
  browsing.onClose(tab);
  window.kbrowser.rememberClosed({profileId:activeProfileId,tab:{url:tab.pendingUrl||getTabUrl(tab),index:idx,...tabMeta(tab)}});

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
  window.kbrowser.saveSessionTabs({profileId:activeProfileId,urls:tabs.map(t=>t.pendingUrl||getTabUrl(t)),meta:tabs.map(tabMeta),activeIndex:tabs.findIndex(t=>t.id===activeId)});
}
window.addEventListener('pagehide',scheduleSessionSave);
document.addEventListener('visibilitychange',()=>tabs.forEach(tellTabVisibility));

// --- Навигация ---

backBtn.addEventListener('click',()=>{try{activeTab()?.webview.goBack();}catch{}});
fwdBtn.addEventListener('click',()=>{try{activeTab()?.webview.goForward();}catch{}});
reloadBtn.addEventListener('click', () => {
  try{const wv=activeTab()?.webview;if(wv)wv.isLoading()?wv.stop():wv.reload();}catch{}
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

newTabBtn.addEventListener('click', () => {createTab();if(document.documentElement.dataset.appearance==='chrome-classic')urlbar.focus();});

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
async function refreshSiteDark(url=activeUrl()){
  const revision=++darkRevision;
  const usable=!!url&&!isInternal(url);
  siteDarkBtn.disabled=!usable;siteDarkBtn.classList.remove('enabled');siteDarkBtn.innerHTML=window.ICONS.get('globe');
  siteDarkBtn.setAttribute('aria-pressed','false');
  siteDarkBtn.title=window.I18N.t('dark.title');
  if(popupMode==='website-theme')closePopup();
  if(!usable)return;
  try{
    const state=await window.kbrowser.getSiteThemeState(url);
    if(revision!==darkRevision)return;
    siteDarkBtn.disabled=!state.available;
    siteDarkBtn.classList.toggle('enabled',state.mode!=='default');
    siteDarkBtn.innerHTML=window.ICONS.get({default:'globe',dark:'moon',light:'sun'}[state.mode]||'globe');
    siteDarkBtn.setAttribute('aria-pressed',String(state.mode!=='default'));
    siteDarkBtn.title=window.I18N.t('dark.title')+' · '+window.I18N.t('dark.'+state.mode);
  }catch{siteDarkBtn.disabled=true;}
}
siteDarkBtn.addEventListener('click',async(e)=>{
  e.stopPropagation();browsing.dismiss();
  if(popupMode==='website-theme'){closePopup();return;}
  const url=activeUrl();if(!url||isInternal(url)||siteDarkBtn.disabled)return;
  const revision=darkRevision;
  try{
    const state=await window.kbrowser.getSiteThemeState(url);
    if(revision!==darkRevision||activeUrl()!==url||!state.available)return;
    closePopup();popupMode='website-theme';tabPopup.className='tab-popup';
    for(const [mode,icon] of [['inherit','globe'],['default','globe'],['dark','moon'],['light','sun']]){
      const selected=mode==='inherit'?!state.override:state.override&&state.mode===mode;
      const label=window.I18N.t('dark.'+mode)+(mode==='inherit'?' · '+window.I18N.t('dark.'+state.globalMode):'');
      const btn=menuAction(icon,label,async()=>{
        if(activeUrl()!==url)return;
        await window.kbrowser.setSiteThemeMode(url,mode);await refreshSiteDark(url);
      },selected?'✓':null);
      btn.dataset.siteTheme=mode;btn.setAttribute('aria-pressed',String(selected));
      tabPopup.append(btn);
    }
    siteDarkBtn.setAttribute('aria-expanded','true');
    const rect=siteDarkBtn.getBoundingClientRect();placePopup(rect.right-230,rect.bottom+4);tabPopup.querySelector('button[aria-pressed="true"]')?.focus({preventScroll:true});
  }catch{}
});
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
  try{const list=await window.kbrowser.getDownloads();downloadsBtn.classList.toggle('has-activity',list.some(d=>d.active===true));}catch{}
}
window.kbrowser.onDownloadUpdate(refreshDownloads);
window.kbrowser.onDownloadList(refreshDownloads);
refreshDownloads();

// Shortcuts are handled by the main process in both host and guest, so they
// remain active while a site is focused. No duplicate renderer key-down handler.
function runTabCommand({action,param}){
  if(typeof action==='string'&&browsing.shortcut(action))return;
  const tab=activeTab(),idx=tabs.indexOf(tab);
  switch(action){
    case 'new':createTab();urlbar.focus();break;
    case 'reopen':reopenTab();break;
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
}
window.kbrowser.onTabCommand(runTabCommand);
window.addEventListener('keydown',e=>{
  if(e.repeat || e.defaultPrevented)return;
  const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  let action,param;
  if(mod) {
    if(!e.altKey&&(key==='f'||e.code==='KeyF'))action='find';
    else if(!e.altKey&&(['+','=','add'].includes(key)||['Equal','NumpadAdd'].includes(e.code)))action='zoom-in';
    else if(!e.altKey&&(['-','_','subtract'].includes(key)||['Minus','NumpadSubtract'].includes(e.code)))action='zoom-out';
    else if(!e.altKey&&(key==='0'||['Digit0','Numpad0'].includes(e.code)))action='zoom-reset';
    else if(key==='t')action=e.shiftKey?'reopen':'new';
    else if(key==='w')action='close';else if(key==='l')action='address';
    else if(key==='r')action='reload';else if(key==='tab')action=e.shiftKey?'prev':'next';
    else if(/^[1-9]$/.test(key)){action='select';param=+key;}
    else if(key==='h')action='history';else if(key==='j')action='downloads';else if(key==='d')action='bookmark';
  }else if(e.altKey&&key==='arrowleft')action='back';
  else if(e.altKey&&key==='arrowright')action='forward';
  else if(key==='f5')action='reload';else if(key==='f11')action='fullscreen';
  if(action){e.preventDefault();runTabCommand({action,param});}
});

window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented){if(browsing.escape()){e.preventDefault();return;}closePopup();closeProfileMenu();closeClassicMenu();if(document.activeElement===urlbar){delete urlbar.dataset.editing;urlbar.value=isInternal(activeUrl())?'':activeUrl();urlbar.blur();}}});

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
  e.stopPropagation();browsing.dismiss();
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
  if(document.documentElement.dataset.appearance!=='chrome-classic')closeClassicMenu();
  for(const tab of tabs)updateTabLabel(tab,tab.title);
  if(activeTab())paintAddressIcon(activeUrl());
  // Guest page zoom and browser UI zoom are applied independently in main.
  browsing.settingsChanged();
}

if (window.kbrowser.onSettingsChanged) {
  window.kbrowser.onSettingsChanged(settings=>{applySettingsToUI(settings);refreshShield();refreshSiteDark();});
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
  urls.slice(0,150).forEach((u,i)=>createTab(u,false,startup?.meta?.[i]||{}));
  restoring=false;
  switchTab((tabs[Math.max(0,Math.min(tabs.length-1,startup?.activeIndex||0))]||tabs[0]).id);
  try{shieldCount.textContent=await window.kbrowser.getAdblockCount();}catch{}
  window.kbrowser.appReady();

})();
