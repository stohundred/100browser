'use strict';
/** Executed synchronously by contextBridge at document-start in the main world.
 * No Electron/Node objects, remote executable code or network transfer here.
 * Remove only the ad-only fields identified by maintained player-JSON filters.
 * Never cancel /player, /videoplayback, change video URLs or seek/skip playback.
 * The returned controller is held solely by the isolated preload.
 */
function installYouTubePruner() {
  const hosts = new Set(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com']);
  if (location.protocol !== 'https:' || !hosts.has(location.hostname.toLowerCase())) return null;
  const parse = JSON.parse, stringify = JSON.stringify;
  const own = Function.call.bind(Object.prototype.hasOwnProperty);
  const keys = ['playerAds','adPlacements','adSlots'];
  let active = true;

  function player(o, explicit = false) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    // Unknown JSON must not be rewritten just because it happens to use "adSlots".
    if (!explicit && !(own(o,'videoDetails') || own(o,'playabilityStatus') || own(o,'streamingData') || own(o,'playerConfig'))) return false;
    let changed = false;
    for (const key of keys) {
      if (own(o,key)) {
        const d=Object.getOwnPropertyDescriptor(o,key);
        if(d && d.configurable && Reflect.deleteProperty(o,key)) changed=true;
      }
    }
    return changed;
  }
  function envelope(value,explicit=false) {
    if (!active || !value || typeof value !== 'object') return false;
    let changed = false;
    // Known player-response and prefetch shapes; no unbounded recursion or
    // generalized deletion of ad-like fields from unrelated objects.
    const visit = (o, direct) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return;
      changed = player(o,direct) || changed;
      if (own(o,'playerResponse')) changed = player(o.playerResponse,true) || changed;
      const pref=o.endpoint?.watchEndpoint?.unserializedPrefetchData?.playerResponse;
      if(pref) changed=player(pref,true)||changed;
    };
    if (Array.isArray(value)) {
      for (let i=0; i<Math.min(128,value.length); i++) visit(value[i],false);
    } else visit(value,explicit);
    return changed;
  }
  function playerURL(raw) {
    if (!active || !raw) return false;
    try {
      const u = new URL(raw,location.href);
      return u.origin === location.origin && (
        /^\/youtubei\/v1\/(player|get_watch|next)$/.test(u.pathname) ||
        u.pathname === '/watch' || u.pathname === '/playlist'
      );
    } catch { return false; }
  }
  function textPayload(text) {
    if (!active || typeof text !== 'string' || text.length > 8388608 ||
      !keys.some(k=>text.includes('"' + k + '"'))) return text;
    try {
      const json=Reflect.apply(parse,JSON,[text]);
      return envelope(json,false) ? Reflect.apply(stringify,JSON,[json]) : text;
    } catch { return text; }
  }

  // Initial inline player assignment (before its consumer starts). Preserve
  // existing descriptors; do not trap unrelated globals or force constants.
  try {
    const prev=Object.getOwnPropertyDescriptor(window,'ytInitialPlayerResponse');
    if (!prev || (prev.configurable && 'value' in prev && prev.writable)) {
      let current=prev?.value;
      if(active)try{envelope(current,true);}catch{}
      Object.defineProperty(window,'ytInitialPlayerResponse',{
        configurable:true,enumerable:prev?.enumerable ?? true,
        get(){return current;},
        set(value){ if(active)try{envelope(value,true);}catch{}current=value; }
      });
    }
  } catch {}

  // Initial / SPA payloads can be parsed explicitly by the page. The proxy
  // keeps the native call semantics, reviver and errors intact.
  try {
    JSON.parse=new Proxy(parse,{apply(target,self,args){
      const value=Reflect.apply(target,self,args);
      if(active && args.length===1)try{envelope(value,false);}catch{}
      return value;
    }});
  } catch {}

  if(typeof Response==='function') {
    for (const mode of ['json','text']) try {
      const native=Response.prototype[mode];
      Response.prototype[mode]=new Proxy(native,{apply(target,self,args){
        const result=Reflect.apply(target,self,args);
        if(!playerURL(self.url))return result;
        return result.then(value=>{
          if(!active)return value;
          if(mode==='text')return textPayload(value);
          try{envelope(value,false);}catch{}return value;
        });
      }});
    } catch {}
  }

  if(typeof XMLHttpRequest==='function') {
    // XHR responses are transformed lazily only for exact same-origin
    // player/prefetch responses, preserving native descriptor/errors.
    const cache=new WeakMap();
    for(const prop of ['response','responseText'])try {
      const d=Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype,prop);
      if(!d?.configurable || typeof d.get!=='function')continue;
      Object.defineProperty(XMLHttpRequest.prototype,prop,{...d,get(){
        const value=Reflect.apply(d.get,this,[]);
        if(this.readyState!==4||!playerURL(this.responseURL))return value;
        if(typeof value==='string'){
          const memo=cache.get(this);
          if(memo?.raw===value && memo.url===this.responseURL)return memo.cleaned;
          const cleaned=textPayload(value);
          cache.set(this,{raw:value,cleaned,url:this.responseURL});
          return cleaned;
        }
        if(this.responseType==='json')try{envelope(value,false);}catch{}
        return value;
      }});
    }catch{}
  }
  return enabled => { active=enabled===true; };
}

// Unit tests import the self-contained function without Electron.
if(typeof window === 'undefined') {
  module.exports={installYouTubePruner};
} else {
const { contextBridge, ipcRenderer } = require('electron');
let youtubeController=null;
if(process.isMainFrame && location.protocol==='https:' &&
  ['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(location.hostname.toLowerCase())) {
  try {
    // A document-start synchronous decision based on the actual sender frame,
    // not page-provided URLs. No late injected filter code.
    if(ipcRenderer.sendSync('adblock:youtube-document') === true) {
      const result=contextBridge.executeInMainWorld({func:installYouTubePruner});
      if(typeof result==='function')youtubeController=result;
    }
  } catch { /* network/cosmetic blocking remains independently enabled */ }
}

// Main sets the exact file URLs as a sandboxed-preload argument. A same-named
// page on an arbitrary website (or iframe) is never privileged.
let trusted=false;
try {
  const flag=process.argv.find(x=>x.startsWith('--100browser-internal='));
  const allowed=JSON.parse(flag.slice('--100browser-internal='.length));
  const current=new URL(location.href);current.hash='';current.search='';
  trusted=process.isMainFrame&&Array.isArray(allowed)&&allowed.includes(current.href);
}catch{}
if(trusted) contextBridge.exposeInMainWorld('kbrowser', {
  onTabVisibility:cb=>{ipcRenderer.on('tabs:visibility',(_e,visible)=>cb(visible===true));},
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  clearBrowsingData: () => ipcRenderer.invoke('privacy:clear-browsing-data'),
  getAdblockCount: () => ipcRenderer.invoke('adblock:get-count'),
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  getElectronVersion: () => ipcRenderer.invoke('app:get-electron-version'),
  getChromiumVersion: () => ipcRenderer.invoke('app:get-chromium-version'),

  getHistory: () => ipcRenderer.invoke('history:get'),
  clearPageZooms:()=>ipcRenderer.invoke('zoom:clear'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  getDownloads: () => ipcRenderer.invoke('downloads:get'),
  clearDownloads: confirmed => ipcRenderer.invoke('downloads:clear',confirmed),
  removeDownload:(id,confirmed)=>ipcRenderer.invoke('downloads:remove',{id,confirmed}),
  controlDownload:(id,action,confirmed)=>ipcRenderer.invoke('downloads:control',{id,action,confirmed}),
  onDownloadList:cb=>{ipcRenderer.on('downloads:list',(_e,list)=>cb(list));},
  getFilterStatus:()=>ipcRenderer.invoke('adblock:get-filter-status'),
  refreshFilters:()=>ipcRenderer.invoke('adblock:refresh-filters'),
  onFilterStatus:cb=>{ipcRenderer.on('adblock:filter-status',(_e,status)=>cb(status));},
  openDownloadFolder: (path) => ipcRenderer.send('downloads:open-folder', path),
  openDownloadFile: (path) => ipcRenderer.send('downloads:open-file', path),

  getBookmarks: () => ipcRenderer.invoke('bookmarks:get'),
  hasBookmark: (url) => ipcRenderer.invoke('bookmarks:has', url),
  toggleBookmark: (url, title) => ipcRenderer.invoke('bookmarks:toggle', { url, title }),
  removeBookmark: (id) => ipcRenderer.invoke('bookmarks:remove', id),
  clearBookmarks: () => ipcRenderer.invoke('bookmarks:clear'),

  onDownloadUpdate: (cb) => { ipcRenderer.on('downloads:update', (_e, rec) => cb(rec)); },
  onSettingsChanged: (cb) => { ipcRenderer.on('settings:changed', (_e, settings) => cb(settings)); },
  onBookmarksChanged: (cb) => { ipcRenderer.on('bookmarks:changed', (_e, list) => cb(list)); },

  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  createProfile: (name) => ipcRenderer.invoke('profiles:create', name),
  renameProfile: (id, name) => ipcRenderer.invoke('profiles:rename', { id, name }),
  setProfileAvatar: (id, avatar) => ipcRenderer.invoke('profiles:set-avatar', { id, avatar }),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),
  switchProfile: (id) => ipcRenderer.invoke('profiles:switch', id),
  onProfilesChanged: (cb) => { ipcRenderer.on('profiles:changed', (_e,payload)=>cb(payload)); }
});


// Only in the isolated world. No exposed adblock IPC or host data to sites.
if(process.isMainFrame && /^https?:$/.test(location.protocol)) {
  const known={ids:new Set(),classes:new Set(),hrefs:new Set()};
  let pending=false, cosmeticActive=true;
  const roots=new Set();
  function scan() {
    pending=false;
    if(!cosmeticActive){roots.clear();return;}
    const tokens={ids:[],classes:[],hrefs:[]};
    function add(kind,value) {
      if(value&&value.length<=256&&!known[kind].has(value)&&tokens[kind].length<1500&&known[kind].size<30000) {
        known[kind].add(value);tokens[kind].push(value);
      }
    }
    function inspect(el){
      add('ids',el.id);
      for(const c of el.classList || [])add('classes',c);
      if(el.matches('a[href]'))add('hrefs',el.getAttribute('href'));
    }
    let budget=6000;
    for(const root of roots){
      if(budget<=0)break;
      if(root.nodeType===1){inspect(root);budget--;}
      for(const el of root.querySelectorAll('[id],[class],a[href]')){inspect(el);if(--budget<=0)break;}
    }
    roots.clear();
    if(Object.values(tokens).some(v=>v.length))ipcRenderer.send('adblock:cosmetics',tokens);
  }
  function schedule(node){
    if(!cosmeticActive)return;
    if(node && (node.nodeType===1||node.nodeType===9)&&roots.size<256) roots.add(node);
    if(!pending){pending=true;setTimeout(scan,450);}
  }
  ipcRenderer.on('adblock:refresh',(_event,enabled)=>{
    cosmeticActive=enabled===true;
    try{if(youtubeController)youtubeController(cosmeticActive);}catch{}
    if(cosmeticActive){
      for(const set of Object.values(known))set.clear();
      ipcRenderer.send('adblock:cosmetics');
      schedule(document);
    }else roots.clear();
  });
  window.addEventListener('DOMContentLoaded',()=>{
    if(cosmeticActive)ipcRenderer.send('adblock:cosmetics');
    schedule(document);
    const observer=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes')schedule(record.target);
        else for(const node of record.addedNodes)schedule(node);
      }
    });
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','id','href']});
    window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
  },{once:true});
}

}
