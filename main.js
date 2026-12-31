'use strict';
const { app, BrowserWindow, ipcMain, session, shell, Menu, clipboard, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const nav = require('./navigation');
const privacy = require('./ipc-policy');
const tabState = require('./tab-state');
const favicons = require('./favicon');
// Tests use an independent absolute directory before store is imported; never alter a live profile.
if (process.env.BROWSER_TEST_PROFILE && path.isAbsolute(process.env.BROWSER_TEST_PROFILE)) {
  app.setPath('userData', process.env.BROWSER_TEST_PROFILE);
  app.setPath('downloads', path.join(process.env.BROWSER_TEST_PROFILE,'Downloads'));
  fs.mkdirSync(app.getPath('downloads'), {recursive:true});
}
const store = require('./store');
const blocker = require('./adblock');
const {FilterUpdates}=require('./filter-updates');
const browserSearch=require('./search');
const browserTools=require('./browsing-tools');
const websiteDark=require('./website-dark');
const darkGuests=new Map();
let engine,filterUpdates,filterCheckTimer,filterInitialTimer;
let mainWindow, switched = false, rendererReady=false, restoreOnProfileSwitch=false, findGuestId=null;
const pendingLaunchUrls=process.argv.slice(1).map(nav.webUrl).filter(Boolean);
app.setDesktopName('100browser.desktop');
const guests = new Map();             // webContents -> immutable owner profile
const sessions = new Map();
const countByProfile = new Map();
const permissionCache = new Map();
let countTimer;
const partitionFor = id => 'persist:100browser-' + id;
const activePartition = () => partitionFor(store.activeProfileId);
const activeCount = () => countByProfile.get(store.activeProfileId) || 0;
const count = id => {
  countByProfile.set(id,(countByProfile.get(id)||0)+1);
  if (id===store.activeProfileId && !countTimer) countTimer=setTimeout(()=>{
    countTimer=null; send('adblock:count',activeCount());
  },120);
};
const scale=v=>Math.min(1.5,Math.max(.7,Number(v)||1));
const validWindow=()=>mainWindow && !mainWindow.isDestroyed();
function send(channel,payload) { if(validWindow()) mainWindow.webContents.send(channel,payload); }
function trustedGuest(wc) {
  return guests.get(wc)===store.activeProfileId && !wc.isDestroyed() && nav.internalPage(wc.getURL());
}
function broadcastAll(channel,payload) {
  send(channel,payload);
  for(const wc of guests.keys()) if(trustedGuest(wc)) wc.send(channel,payload);
}
function trusted(event, chromeOnly=false) {
  if(!validWindow()||!event.senderFrame) return false;
  // Validate the real sender frame, not any URL from the request payload.
  try {
    if(event.sender.mainFrame!==event.senderFrame) return false;
    if(event.sender===mainWindow.webContents) return nav.chromePage(event.senderFrame.url);
    return !chromeOnly && trustedGuest(event.sender) && nav.internalPage(event.senderFrame.url);
  } catch { return false; }
}
function handle(channel,fn,chromeOnly=false) {
  ipcMain.handle(channel,(event,...args)=>{
    if(!trusted(event,chromeOnly)) throw new Error('Untrusted browser IPC');
    return fn(event,...args);
  });
}
function on(channel,fn,chromeOnly=false) {
  ipcMain.on(channel,(event,...args)=>{
    if(trusted(event,chromeOnly)) fn(event,...args);
  });
}
function guestTop(wc) { try { return wc && wc.getURL() || ''; } catch{return '';} }
function permissionKey(wc, origin, permission) { return [guests.get(wc), origin, permission].join('|'); }
function topPermission(wc,origin) {
  if(!wc || wc.isDestroyed() || guests.get(wc)!==store.activeProfileId || !nav.webUrl(origin)) return false;
  try{return new URL(wc.getURL()).origin===new URL(origin).origin;}catch{return false;}
}
const promptPermissions = new Set(['media','geolocation','notifications','clipboard-read']);
function configurePermissions(ses) {
  ses.setPermissionCheckHandler((wc,permission,requestingOrigin,details)=>{
    if(!topPermission(wc,requestingOrigin)) return false;
    if(permission==='fullscreen' || permission==='pointerLock') return true;
    return permissionCache.get(permissionKey(wc,requestingOrigin,permission))===true;
  });
  ses.setPermissionRequestHandler((wc,permission,callback,details)=>{
    const origin=details.requestingUrl || details.securityOrigin || guestTop(wc);
    if(!topPermission(wc,origin) || details.isMainFrame===false) return callback(false);
    if(permission==='fullscreen' || permission==='pointerLock') return callback(true);
    if(!promptPermissions.has(permission)) return callback(false);
    const normalized=new URL(origin).origin;
    const key=permissionKey(wc,normalized,permission);
    if(permissionCache.has(key)) return callback(permissionCache.get(key));
    const labels={media:'camera / microphone',geolocation:'location',notifications:'notifications','clipboard-read':'clipboard'};
    dialog.showMessageBox(mainWindow,{type:'question',message:normalized,
      detail:'Allow this site to access '+labels[permission]+'?',buttons:['Deny','Allow'],defaultId:0,cancelId:0,noLink:true})
      .then(({response})=>{
        const allowed=response===1 && topPermission(wc,normalized);
        permissionCache.set(key,allowed);callback(allowed);
      }).catch(()=>callback(false));
  });
  ses.setDisplayMediaRequestHandler((_request,callback)=>callback({}));
}
function setupAdBlocker(ses,id) {
  ses.webRequest.onBeforeRequest((details,callback)=>{
    const d=store.dataFor(id);
    let top=guestTop(details.webContents);
    if(!top && details.frame) { try {top=details.frame.top.url;} catch {} }
    if(!top && details.initiatorOrigin) top=details.initiatorOrigin;
    let cancel=false;
    if(d && engine) {
      try {
        const frameUrl=details.frame && details.frame.url;
        cancel=blocker.decision(engine,{...details,frameUrl},top,d.settings);
      }catch(err){ console.warn('Adblock request skipped:',err.message); }
    }
    if(cancel) count(id);
    callback({cancel});
  });
}
const reserved=new Set();
function uniqueDownloadPath(filename) {
  const dir=app.getPath('downloads');
  const safe=path.basename(filename.replace(/[\\/]/g,'_')).replace(/[\x00-\x1f\x7f]/g,'').slice(0,200) || 'download';
  const ext=path.extname(safe),base=path.basename(safe,ext);
  let dest=path.join(dir,safe),i=1;
  while(fs.existsSync(dest)||reserved.has(dest)) dest=path.join(dir,base+' ('+(i++)+')'+ext);
  reserved.add(dest);return dest;
}
const liveDownloads=new Map();
function downloadSnapshot(rec,owner){
  const live=liveDownloads.get(rec.id);
  const active=!!live&&live.owner===owner;
  return {...rec,active,canResume:active&&live.canResume===true,speed:active?(live.speed||0):0};
}
function downloadList(owner=store.activeProfileId){
  return (store.dataFor(owner)?.downloads||[]).slice().reverse().map(rec=>downloadSnapshot(rec,owner));
}
function announceDownloadList(owner){
  if(owner===store.activeProfileId)broadcastAll('downloads:list',downloadList(owner));
}
function setupDownloads(ses,id) {
  ses.on('will-download',(_event,item)=>{
    const d=store.dataFor(id); if(!d) { item.cancel();return; }
    const savePath=uniqueDownloadPath(item.getFilename());
    item.setSavePath(savePath);
    const rec={id:randomUUID(),filename:path.basename(savePath),path:savePath,url:item.getURL(),receivedBytes:item.getReceivedBytes(),totalBytes:item.getTotalBytes(),state:'progressing',ts:Date.now()};
    const live={owner:id,item,rec,lastBytes:rec.receivedBytes,lastSample:Date.now(),speed:0,canResume:false};
    liveDownloads.set(rec.id,live);
    d.downloads.push(rec);store.saveDebounced();
    const announce=()=>{if(id===store.activeProfileId)broadcastAll('downloads:update',downloadSnapshot(rec,id));};
    const sync=(state,force=false)=>{
      if(!liveDownloads.has(rec.id))return;
      try{
        const now=Date.now(),previousState=rec.state;
        rec.receivedBytes=item.getReceivedBytes();rec.totalBytes=item.getTotalBytes();
        const paused=item.isPaused();
        rec.state=paused?'paused':state;
        live.canResume=item.canResume();
        if(rec.state!=='progressing')live.speed=0;
        if(now-live.lastSample>=250){
          if(rec.state==='progressing')live.speed=Math.max(0,Math.round((rec.receivedBytes-live.lastBytes)*1000/(now-live.lastSample)));
          live.lastSample=now;live.lastBytes=rec.receivedBytes;
        }
        if(force||previousState!==rec.state||now-(live.lastAnnounce||0)>=150){
          live.lastAnnounce=now;store.saveDebounced();announce();
        }
      }catch{}
    };
    live.sync=sync;announce();
    item.on('updated',(_e,state)=>sync(state));
    item.once('done',(_e,state)=>{
      rec.state=state;
      try{rec.receivedBytes=item.getReceivedBytes();rec.totalBytes=item.getTotalBytes();}catch{}
      liveDownloads.delete(rec.id);reserved.delete(savePath);
      store.save();announce();
    });
  });
}
function ensureSessionConfigured(id) {
  if(sessions.has(id)) return sessions.get(id);
  const ses=session.fromPartition(partitionFor(id)); sessions.set(id,ses);
  configurePermissions(ses);setupAdBlocker(ses,id);setupDownloads(ses,id);return ses;
}
function openTab(url) {const safe=nav.webUrl(url);if(safe){if(rendererReady)send('tabs:open-new',safe);else pendingLaunchUrls.push(safe);}}
function guestById(id){
  if(!Number.isSafeInteger(id))return null;
  for(const [wc,owner] of guests)if(wc.id===id&&owner===store.activeProfileId&&!wc.isDestroyed())return wc;
  return null;
}
function guestZoomState(wc,owner){
  const data=store.dataFor(owner),url=guestTop(wc);
  const host=browserTools.zoomHost(url);
  return {contentsId:wc.id,available:!!host,host,percent:host?browserTools.zoomPercent(data?.siteZooms,url):100};
}
function applyGuestZoom(wc,owner,notify=true){
  if(wc.isDestroyed())return;
  try{
    const url=guestTop(wc),state=guestZoomState(wc,owner),data=store.dataFor(owner);
    const factor=nav.internalPage(url)?scale(data?.settings.uiScale):state.percent/100;
    if(nav.internalPage(url)||state.available){if(Math.abs(wc.getZoomFactor()-factor)>.001)wc.setZoomFactor(factor);}
    if(notify&&owner===store.activeProfileId)send('zoom:changed',state);
  }catch{}
}
function keyboard(contents) {
  contents.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown'||input.isAutoRepeat) return;
    if(contents!==mainWindow?.webContents&&guests.get(contents)!==store.activeProfileId)return;
    const mod=input.control||input.meta, key=input.key.toLowerCase();
    let action=browserTools.newShortcut(key,input.code,mod,input.alt),param;
    if(key==='escape'&&contents.id===findGuestId){event.preventDefault();send('tabs:command',{action:'find-close'});return;}
    if(!action&&mod){
      if(key==='t'&&input.shift)action='reopen';
      else if(key==='t')action='new';
      else if(key==='w')action='close';
      else if(key==='l')action='address';
      else if(key==='r')action='reload';
      else if(key==='tab')action=input.shift?'prev':'next';
      else if(/^[1-9]$/.test(key)){action='select';param=Number(key);}
      else if(key==='h')action='history';
      else if(key==='j')action='downloads';
      else if(key==='d')action='bookmark';
    }else if(!action&&input.alt&&key==='arrowleft')action='back';
    else if(!action&&input.alt&&key==='arrowright')action='forward';
    else if(!action&&key==='f5')action='reload';
    else if(!action&&key==='f11')action='fullscreen';
    if(action){event.preventDefault();send('tabs:command',{action,param});}
  });
}
function attachGuest(wc,id) {
  guests.set(wc,id);
  darkGuests.set(wc,websiteDark.attach(wc,()=>store.dataFor(id)?.settings));
  let iconAbort;
  function cancelIcon(){iconAbort?.abort();iconAbort=null;}
  wc.once('destroyed',()=>{cancelIcon();if(findGuestId===wc.id)findGuestId=null;guests.delete(wc);darkGuests.delete(wc);});
  wc.on('did-start-navigation',(details,_url,_inPlace,_main)=>{
    if((details.isMainFrame??_main)&&!(details.isSameDocument??_inPlace))cancelIcon();
  });
  wc.on('page-favicon-updated',async(_event,urls)=>{
    if(wc.isDestroyed()||id!==store.activeProfileId)return;
    const page=wc.getURL();if(!nav.webUrl(page))return;
    cancelIcon();const request=new AbortController();iconAbort=request;
    const timer=setTimeout(()=>request.abort(),4500);
    try{
      const data=await favicons.fetchIcon(wc.session,id,page,urls,request.signal);
      if(data&&!request.signal.aborted&&!wc.isDestroyed()&&wc.getURL()===page&&id===store.activeProfileId)
        send('tabs:favicon',{contentsId:wc.id,page,data});
    }finally{clearTimeout(timer);if(iconAbort===request)iconAbort=null;}
  });
  wc.on('audio-state-changed',event=>{
    if(!wc.isDestroyed()&&id===store.activeProfileId)
      send('tabs:audio',{contentsId:wc.id,audible:event.audible===true});
  });
  keyboard(wc);
  wc.on('will-frame-navigate',details=>{
    if(details.isMainFrame){
      if(!nav.webUrl(details.url) && !(nav.internalPage(details.url)&&nav.internalPage(wc.getURL())) && details.url!=='about:blank') details.preventDefault();
    }else {
      try{const u=new URL(details.url);if(['file:','javascript:'].includes(u.protocol))details.preventDefault();}catch{details.preventDefault();}
    }
  });
  wc.on('will-redirect',details=>{
    if(details.isMainFrame && !nav.webUrl(details.url))details.preventDefault();
  });
  wc.setWindowOpenHandler(({url})=>{if(guests.get(wc)===store.activeProfileId)openTab(url);return {action:'deny'};});
  wc.on('did-navigate',(_e,url)=>{store.addHistory(url,wc.getTitle(),id);applyGuestZoom(wc,id);});
  wc.on('dom-ready',()=>applyGuestZoom(wc,id));
  wc.on('did-start-navigation',details=>{
    if(details.isMainFrame && !details.isSameDocument) resetCosmetics(wc,true);
  });
  wc.on('did-navigate-in-page',(_e,url,isMainFrame)=>{
    if(!isMainFrame)return;
    store.addHistory(url,wc.getTitle(),id);applyGuestZoom(wc,id);
    const d=store.dataFor(id);
    // New SPA route: re-evaluate cosmetic exceptions. The document-start
    // player hooks survive the route and never need reinjection.
    resetCosmetics(wc,true);
    if(d&&engine)wc.send('adblock:refresh',blocker.enabled(d.settings,url));
  });
  wc.on('page-title-updated',(_e,title)=>{
    const d=store.dataFor(id);if(!d)return;
    for(let i=d.history.length-1;i>=0&&i>=d.history.length-10;i--)if(d.history[i].url===wc.getURL()){
      d.history[i].title=title;store.saveDebounced();break;
    }
  });
  wc.on('context-menu',(_e,p)=>{
    const template=[];
    if(nav.webUrl(p.linkURL))template.push({label:'Open link in new tab',click:()=>openTab(p.linkURL)},{label:'Copy link',click:()=>clipboard.writeText(p.linkURL)},{type:'separator'});
    if(p.hasImageContents&&nav.webUrl(p.srcURL))template.push({label:'Save image',click:()=>wc.downloadURL(p.srcURL)},{type:'separator'});
    if(p.isEditable)template.push({label:'Cut',role:'cut',enabled:p.editFlags.canCut},{label:'Copy',role:'copy',enabled:p.editFlags.canCopy},{label:'Paste',role:'paste',enabled:p.editFlags.canPaste},{type:'separator'});
    else if(p.selectionText){const opts=store.dataFor(id)?.settings;template.push({label:'Copy',role:'copy'},{label:'Search '+browserSearch.name(opts),click:()=>openTab(browserSearch.search(p.selectionText,opts))},{type:'separator'});}
    const history=wc.navigationHistory;
    template.push({label:'Back',enabled:history.canGoBack(),click:()=>history.goBack()},
      {label:'Forward',enabled:history.canGoForward(),click:()=>history.goForward()},
      {label:'Reload',click:()=>wc.reload()},{type:'separator'},{label:'Inspect element',click:()=>wc.inspectElement(p.x,p.y)});
    if(validWindow())Menu.buildFromTemplate(template).popup({window:mainWindow});
  });
}
// Synchronous only for the trusted guest's actual YouTube document-start.
// Never send filter code, account information, or arbitrary page-provided URLs.
ipcMain.on('adblock:youtube-document',event=>{
  let allowed=false;
  try {
    const wc=event.sender,frame=event.senderFrame,id=guests.get(wc),d=store.dataFor(id);
    allowed=!!(d && engine && frame && frame===wc.mainFrame && !wc.isDestroyed() &&
      blocker.youtubeDocument(frame.url) && blocker.enabled(d.settings,frame.url));
  }catch{}
  // Electron's setter sends the synchronous reply immediately, exactly once.
  event.returnValue=allowed;
});

const cosmeticDocuments=new WeakMap();
function resetCosmetics(wc,remove=false){
  const state=cosmeticDocuments.get(wc);
  cosmeticDocuments.delete(wc);
  cosmeticTimes.delete(wc);
  if(remove && state && !wc.isDestroyed())
    for(const key of state.keys)wc.removeInsertedCSS(key).catch(()=>{});
}
function insertCosmetics(wc,frame,url,css,id){
  if(!css || wc.isDestroyed() || frame!==wc.mainFrame || frame.url!==url)return;
  let state=cosmeticDocuments.get(wc);
  if(!state){
    state={keys:new Set(),seen:new Set()};
    cosmeticDocuments.set(wc,state);
  }
  if(state.seen.has(css) || state.seen.size>=512)return;
  state.seen.add(css);
  wc.insertCSS(css,{cssOrigin:'user'}).then(key=>{
    const d=store.dataFor(id);
    if(wc.isDestroyed())return;
    if(cosmeticDocuments.get(wc)!==state || frame!==wc.mainFrame ||
      frame.url!==url || !d || !blocker.enabled(d.settings,url))
      wc.removeInsertedCSS(key).catch(()=>{});
    else state.keys.add(key);
  }).catch(()=>state.seen.delete(css));
}
function refreshAdblockProfile(id,before){
  const d=store.dataFor(id);
  if(!d || !engine)return;
  for(const [wc,owner] of guests){
    if(owner!==id || wc.isDestroyed())continue;
    const url=guestTop(wc);
    const enabled=blocker.enabled(d.settings,url);
    if(blocker.enabled(before,url)===enabled)continue;
    resetCosmetics(wc,true);
    wc.send('adblock:refresh',enabled);
  }
}

// Cosmetic queries come from isolated preload, not a main-world bridge.
// Treat all inputs as hostile, allow only the sender's real page, bound its work.
const cosmeticTimes=new WeakMap();
ipcMain.on('adblock:cosmetics',(event,tokens)=>{
  const wc=event.sender,frame=event.senderFrame,id=guests.get(wc),d=store.dataFor(id);
  if(!d||!frame||frame!==wc.mainFrame||!engine)return;
  const url=frame.url;
  if(!blocker.enabled(d.settings,url))return;
  const now=Date.now(), previous=cosmeticTimes.get(wc);
  if(tokens && previous && previous.url===url && now-previous.at<250)return;
  cosmeticTimes.set(wc,{url,at:now});
  try{
    let safe;
    if(tokens){
      safe={};
      for(const k of ['ids','classes','hrefs'])safe[k]=Array.isArray(tokens[k])?tokens[k].filter(x=>typeof x==='string'&&x.length<=256).slice(0,1500):[];
    }
    const css=blocker.cosmetics(engine,url,d.settings,safe);
    insertCosmetics(wc,frame,url,css,id);
  }catch(err){console.warn('Cosmetics skipped:',err.message);}
});
function createWindow(){
  switched=false;rendererReady=false;findGuestId=null;
  mainWindow=new BrowserWindow({width:1400,height:900,minWidth:720,minHeight:480,frame:false,backgroundColor:'#111113',icon:path.join(__dirname,'assets/100browser.png'),
    webPreferences:{preload:path.join(__dirname,'preload.js'),webviewTag:true,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  const w=mainWindow.webContents;
  w.setWindowOpenHandler(()=>({action:'deny'}));
  w.on('will-navigate',details=>details.preventDefault());
  w.on('will-frame-navigate',details=>details.preventDefault());
  w.on('will-attach-webview',(event,prefs,params)=>{
    const id=store.activeProfileId;
    if(params.partition!==partitionFor(id) || !nav.guestUrl(params.src) || !nav.chromePage(w.getURL())) {event.preventDefault();return;}
    // Ignore renderer supplied preload, node and security settings.
    delete prefs.preload;delete prefs.preloadURL;delete prefs.session;
    Object.assign(prefs,{preload:path.join(__dirname,'webview-preload.js'),sandbox:true,contextIsolation:true,
      nodeIntegration:false,nodeIntegrationInSubFrames:false,nodeIntegrationInWorker:false,webSecurity:true,
      allowRunningInsecureContent:false,webviewTag:false,devTools:true,
      additionalArguments:['--100browser-internal='+JSON.stringify(nav.INTERNAL_URLS)]});
    ensureSessionConfigured(id);
  });
  w.on('did-attach-webview',(_e,wc)=>attachGuest(wc,store.activeProfileId));
  w.on('did-finish-load',()=>{w.setZoomFactor(scale(store.data.settings.uiScale));switched=false;send('adblock:count',activeCount());});
  keyboard(w);
  mainWindow.on('maximize',()=>send('window:state','maximized'));
  mainWindow.on('unmaximize',()=>send('window:state','normal'));
  mainWindow.on('closed',()=>{mainWindow=null;});
  mainWindow.loadFile(path.join(__dirname,'index.html'));
}
if(!app.requestSingleInstanceLock())app.quit();
else {
  app.on('second-instance',(_event,argv)=>{if(validWindow()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.focus();}for(const arg of argv.slice(1))openTab(arg);});
  app.whenReady().then(()=>{
    filterUpdates=new FilterUpdates(path.join(app.getPath('userData'),'filter-pair.json'),{
      onEngine:next=>{
        engine=next;
        for(const [wc,owner] of guests){
          try{
            const d=store.dataFor(owner),url=guestTop(wc);
            if(!d||wc.isDestroyed()||!blocker.enabled(d.settings,url))continue;
            resetCosmetics(wc,true);wc.send('adblock:refresh',true);
          }catch{}
        }
      },
      onChange:status=>broadcastAll('adblock:filter-status',status)
    });
    try{filterUpdates.load();console.info('EasyList / EasyPrivacy ready');}catch(err){filterUpdates.status={...filterUpdates.status,state:'error'};console.error('Adblock unavailable:',err);}
    filterInitialTimer=setTimeout(checkAutomaticFilters,30000);
    filterCheckTimer=setInterval(checkAutomaticFilters,60*60*1000);
    session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    session.defaultSession.setPermissionCheckHandler(()=>false);
    ensureSessionConfigured(store.activeProfileId);createWindow();
    app.on('activate',()=>{if(!validWindow())createWindow();});
  });
}
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
app.on('before-quit',()=>{clearTimeout(filterInitialTimer);clearInterval(filterCheckTimer);store.save();});
function checkAutomaticFilters(){if(store.data.settings.adblockAutoUpdate===true&&filterUpdates?.due())filterUpdates.refresh();}
on('app:ready',()=>{rendererReady=true;for(const u of pendingLaunchUrls.splice(0))send('tabs:open-new',u);},true);
on('window:minimize',()=>mainWindow.minimize(),true);
on('window:maximize-toggle',()=>mainWindow.isMaximized()?mainWindow.unmaximize():mainWindow.maximize(),true);
on('window:close',()=>mainWindow.close(),true);
on('window:fullscreen',()=>mainWindow.setFullScreen(!mainWindow.isFullScreen()),true);
function refreshWebsiteDark(id=store.activeProfileId){for(const [wc,controller] of darkGuests)if(guests.get(wc)===id)controller.refresh();}
handle('settings:get',()=>store.data.settings);
handle('settings:set',(_e,patch)=>{
  const safe=privacy.validatedPatch(patch),adblockBefore={...store.data.settings};
  Object.assign(store.data.settings,safe);websiteDark.applyPatch(store.data.settings,safe);Object.assign(store.data.settings,browserSearch.normalize(store.data.settings));store.save();
  if(safe.adblockAutoUpdate===true)checkAutomaticFilters();
  if(Object.hasOwn(safe,'adblockEnabled')||Object.hasOwn(safe,'adblockAllowlist'))refreshAdblockProfile(store.activeProfileId,adblockBefore);
  if(['websiteDarkMode','websiteDarkExceptions','websiteThemeMode','websiteThemeOverrides'].some(k=>Object.hasOwn(safe,k)))refreshWebsiteDark();
  if(safe.uiScale!=null&&validWindow()){mainWindow.webContents.setZoomFactor(scale(safe.uiScale));for(const [wc,owner] of guests)if(owner===store.activeProfileId)applyGuestZoom(wc,owner);}
  broadcastAll('settings:changed',store.data.settings);return store.data.settings;
});
const profilesPayload=()=>({...store.listProfiles(),partition:activePartition()});
function reloadForProfile(){switched=true;rendererReady=false;findGuestId=null;restoreOnProfileSwitch=true;ensureSessionConfigured(store.activeProfileId);store.save();if(validWindow())mainWindow.webContents.reload();checkAutomaticFilters();}
handle('profiles:list',profilesPayload);
handle('profiles:get-active-partition',activePartition,true);
handle('profiles:create',(_e,name)=>{store.createProfile(name);broadcastAll('profiles:changed',profilesPayload());return profilesPayload();});
handle('profiles:rename',(_e,{id,name}={})=>{store.renameProfile(id,name);broadcastAll('profiles:changed',profilesPayload());return profilesPayload();});
handle('profiles:set-avatar',(_e,{id,avatar}={})=>{store.setProfileAvatar(id,privacy.avatar(avatar));broadcastAll('profiles:changed',profilesPayload());return profilesPayload();});
handle('profiles:delete',(_e,id)=>{const wasActive=store.activeProfileId===id;if(store.deleteProfile(id)&&wasActive)reloadForProfile();else broadcastAll('profiles:changed',profilesPayload());return profilesPayload();});
handle('profiles:switch',(_e,id)=>{if(id!==store.activeProfileId&&store.setActiveProfile(id))reloadForProfile();return profilesPayload();});
handle('history:get',()=>store.data.history.slice().reverse());
handle('history:clear',()=>{store.data.history=[];store.data.recentlyClosed=[];store.save();notifyRecent();send('history:cleared');return true;});
handle('address:suggest',(_e,query)=>{
  if(store.data.settings.addressSuggestions===false||typeof query!=='string')return [];
  return browserTools.localSuggestions(query,store.data.history,store.data.bookmarks);
},true);
on('find:state',(_e,id,open)=>{
  if(open===true&&guestById(id))findGuestId=id;
  else if(open===false&&id===findGuestId)findGuestId=null;
},true);
handle('zoom:get',(_e,id)=>{
  const wc=guestById(id);if(!wc)return null;
  applyGuestZoom(wc,store.activeProfileId,false);return guestZoomState(wc,store.activeProfileId);
},true);
handle('zoom:change',(_e,id,action)=>{
  const wc=guestById(id);if(!wc)return null;
  const change=browserTools.zoomChange(store.data.siteZooms,guestTop(wc),action);
  if(!change)return guestZoomState(wc,store.activeProfileId);
  store.data.siteZooms=change.rows;store.saveDebounced();
  for(const [guest,owner] of guests)if(owner===store.activeProfileId&&browserTools.zoomHost(guestTop(guest))===change.host)applyGuestZoom(guest,owner);
  return guestZoomState(wc,store.activeProfileId);
},true);
handle('zoom:clear',()=>{
  store.data.siteZooms=[];store.save();
  for(const [wc,owner] of guests)if(owner===store.activeProfileId&&browserTools.zoomHost(guestTop(wc)))applyGuestZoom(wc,owner);
  return true;
});
handle('downloads:get',()=>downloadList());
handle('downloads:clear',(_e,confirmed)=>{
  if(confirmed!==true)return false;
  store.data.downloads=store.data.downloads.filter(d=>liveDownloads.get(d.id)?.owner===store.activeProfileId);
  store.save();announceDownloadList(store.activeProfileId);return true;
});
function downloadRecord(id){return typeof id==='string'?store.data.downloads.find(d=>d.id===id):null;}
handle('downloads:remove',(_e,{id,confirmed}={})=>{
  const rec=downloadRecord(id);
  if(confirmed!==true||!rec||liveDownloads.has(id))return false;
  store.data.downloads=store.data.downloads.filter(d=>d!==rec);
  store.save();announceDownloadList(store.activeProfileId);return true;
});
handle('downloads:control',(_e,{id,action,confirmed}={})=>{
  const rec=downloadRecord(id),live=liveDownloads.get(id);
  if(!rec||!live||live.owner!==store.activeProfileId)return false;
  try{
    const item=live.item;
    if(action==='pause'&&rec.state==='progressing'){item.pause();live.sync(item.getState(),true);}
    else if(action==='resume'&&live.canResume&&['paused','interrupted'].includes(rec.state)){item.resume();live.sync(item.getState(),true);}
    else if(action==='cancel'&&confirmed===true){item.cancel();}
    else return false;
    return true;
  }catch{return false;}
});
on('downloads:open-folder',(_e,id)=>{const rec=downloadRecord(id);if(rec&&typeof rec.path==='string'&&fs.existsSync(rec.path))shell.showItemInFolder(rec.path);});
on('downloads:open-file',(_e,id)=>{const rec=downloadRecord(id);if(rec&&rec.state==='completed'&&typeof rec.path==='string'&&fs.existsSync(rec.path))shell.openPath(rec.path);});
function urlKey(v){const safe=nav.webUrl(v);return safe?safe.replace(/\/$/,''):null;}
handle('bookmarks:get',()=>store.data.bookmarks.slice().reverse());
handle('bookmarks:has',(_e,url)=>{const key=urlKey(url);return !!key&&store.data.bookmarks.some(b=>urlKey(b.url)===key);});
handle('bookmarks:toggle',(_e,{url,title}={})=>{
  const safe=nav.webUrl(url),key=urlKey(url);if(!safe)return {bookmarked:false};
  const rows=store.data.bookmarks,idx=rows.findIndex(b=>urlKey(b.url)===key);
  const bookmarked=idx===-1;
  if(bookmarked)rows.push({id:randomUUID(),url:safe,title:typeof title==='string'?title.slice(0,512):safe,ts:Date.now()});else rows.splice(idx,1);
  store.save();broadcastAll('bookmarks:changed',rows.slice().reverse());return {bookmarked};
});
handle('bookmarks:remove',(_e,id)=>{store.data.bookmarks=store.data.bookmarks.filter(b=>b.id!==id);store.save();broadcastAll('bookmarks:changed',store.data.bookmarks.slice().reverse());return true;});
handle('bookmarks:clear',()=>{store.data.bookmarks=[];store.save();broadcastAll('bookmarks:changed',[]);return true;});
handle('session:get-startup-urls',()=>{
  const result=tabState.startup(store.data.lastSession,store.data.settings,restoreOnProfileSwitch);
  restoreOnProfileSwitch=false;
  return result;
},true);
on('session:save-tabs',(_e,payload)=>{
  if(switched||!payload||payload.profileId!==store.activeProfileId||!Array.isArray(payload.urls))return;
  const saved=tabState.normalizedSession(payload.urls,payload.meta,payload.activeIndex);
  if(saved.tabs.length){store.data.lastSession=saved;store.saveDebounced();}
},true);
function notifyRecent(){send('tabs:recent-changed',store.data.recentlyClosed);}
on('tabs:remember-closed',(_e,payload)=>{
  if(switched||payload?.profileId!==store.activeProfileId)return;
  const item=tabState.recentRecord(payload.tab,{newId:true});if(!item)return;
  store.data.recentlyClosed.unshift(item);
  store.data.recentlyClosed=store.data.recentlyClosed.slice(0,tabState.MAX_RECENT);
  store.saveDebounced();notifyRecent();
},true);
handle('tabs:recent-get',(_e,profileId)=>profileId===store.activeProfileId?store.data.recentlyClosed:[],true);
handle('tabs:recent-take',(_e,{id,profileId}={})=>{
  if(switched||profileId!==store.activeProfileId)return null;
  const list=store.data.recentlyClosed;
  const index=id==null?0:list.findIndex(r=>r.id===id);
  if(index<0||index>=list.length)return null;
  const [item]=list.splice(index,1);store.saveDebounced();notifyRecent();return item;
},true);
handle('tabs:recent-clear',(_e,profileId)=>{
  if(profileId!==store.activeProfileId)return false;
  store.data.recentlyClosed=[];store.saveDebounced();notifyRecent();return true;
},true);
handle('privacy:clear-browsing-data',async()=>{const ses=ensureSessionConfigured(store.activeProfileId);await ses.clearCache();await ses.clearStorageData();return true;});
handle('adblock:get-count',activeCount);
handle('adblock:get-filter-status',()=>filterUpdates?.snapshot()||{source:'bundled',versions:[],checkedAt:0,state:'error'});
handle('adblock:refresh-filters',()=>filterUpdates?.refresh()||{source:'bundled',versions:[],checkedAt:0,state:'error'});
handle('adblock:site-state',(_e,url)=>({enabled:!!engine&&blocker.enabled(store.data.settings,url),available:!!engine}),true);
handle('adblock:toggle-site',(_e,url)=>{
  const host=nav.hostKey(url);if(!nav.webUrl(url)||!host)return false;
  const s=store.data.settings,adblockBefore={...s};
  if(s.adblockEnabled===false)s.adblockEnabled=true;
  else {
    const matched=(s.adblockAllowlist||[]).filter(h=>host===h||host.endsWith('.'+h));
    if(matched.length)s.adblockAllowlist=s.adblockAllowlist.filter(h=>!matched.includes(h));
    else s.adblockAllowlist=[...(s.adblockAllowlist||[]),host];
  }
  store.save();refreshAdblockProfile(store.activeProfileId,adblockBefore);broadcastAll('settings:changed',s);
  return blocker.enabled(s,url);
},true);
handle('dark:site-state',(_e,url)=>websiteDark.siteState(store.data.settings,url),true);
handle('dark:toggle-site',(_e,url)=>{
  if(!websiteDark.siteState(store.data.settings,url).available)return false;
  const s=store.data.settings,enabled=websiteDark.toggleSite(s,url);
  store.save();refreshWebsiteDark();broadcastAll('settings:changed',s);
  return enabled;
},true);
handle('theme:site-state',(_e,url)=>websiteDark.themeState(store.data.settings,url),true);
handle('theme:set-site-mode',(_e,url,mode)=>{
  const s=store.data.settings;
  if(!websiteDark.themeState(s,url).available||!(websiteDark.validMode(mode)||mode==='inherit'))return websiteDark.themeState(s,url);
  const result=websiteDark.setSiteMode(s,url,mode);
  store.save();refreshWebsiteDark();broadcastAll('settings:changed',s);return result;
},true);
handle('app:get-version',()=>app.getVersion());
handle('app:get-electron-version',()=>process.versions.electron);
handle('app:get-chromium-version',()=>process.versions.chrome);
