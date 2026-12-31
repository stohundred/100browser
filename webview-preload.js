const { contextBridge, ipcRenderer } = require('electron');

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
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  clearBrowsingData: () => ipcRenderer.invoke('privacy:clear-browsing-data'),
  getAdblockCount: () => ipcRenderer.invoke('adblock:get-count'),
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  getElectronVersion: () => ipcRenderer.invoke('app:get-electron-version'),
  getChromiumVersion: () => ipcRenderer.invoke('app:get-chromium-version'),

  getHistory: () => ipcRenderer.invoke('history:get'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  getDownloads: () => ipcRenderer.invoke('downloads:get'),
  clearDownloads: () => ipcRenderer.invoke('downloads:clear'),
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
  let pending=false;
  const roots=new Set();
  function scan() {
    pending=false;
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
    if(node && (node.nodeType===1||node.nodeType===9)&&roots.size<256) roots.add(node);
    if(!pending){pending=true;setTimeout(scan,450);}
  }
  window.addEventListener('DOMContentLoaded',()=>{
    ipcRenderer.send('adblock:cosmetics');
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
