const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kbrowser', {
  appReady:()=>ipcRenderer.send('app:ready'),
  minimize: () => ipcRenderer.send('window:minimize'),
  maximizeToggle: () => ipcRenderer.send('window:maximize-toggle'),
  close: () => ipcRenderer.send('window:close'),
  onWindowState: (cb) => { ipcRenderer.on('window:state', (_e, state) => cb(state)); },
  onAdblockCount: (cb) => { ipcRenderer.on('adblock:count', (_e, count) => cb(count)); },
  onDownloadUpdate: (cb) => { ipcRenderer.on('downloads:update', (_e, rec) => cb(rec)); },
  onSettingsChanged: (cb) => { ipcRenderer.on('settings:changed', (_e, settings) => cb(settings)); },
  onTabCommand: (cb) => { ipcRenderer.on('tabs:command', (_e,cmd)=>cb(cmd)); },
  fullscreen: () => ipcRenderer.send('window:fullscreen'),
  getSiteBlockState: (url) => ipcRenderer.invoke('adblock:site-state',url),
  toggleSiteBlock: (url) => ipcRenderer.invoke('adblock:toggle-site',url),
  onOpenNewTab: (cb) => { ipcRenderer.on('tabs:open-new', (_e, url) => cb(url)); },
  onBookmarksChanged: (cb) => { ipcRenderer.on('bookmarks:changed', (_e, list) => cb(list)); },
  onProfilesChanged: (cb) => { ipcRenderer.on('profiles:changed', (_e, payload) => cb(payload)); },

  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  getActivePartition: () => ipcRenderer.invoke('profiles:get-active-partition'),
  createProfile: (name) => ipcRenderer.invoke('profiles:create', name),
  renameProfile: (id, name) => ipcRenderer.invoke('profiles:rename', { id, name }),
  setProfileAvatar: (id, avatar) => ipcRenderer.invoke('profiles:set-avatar', { id, avatar }),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),
  switchProfile: (id) => ipcRenderer.invoke('profiles:switch', id),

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

  getStartupUrls: (homeUrl) => ipcRenderer.invoke('session:get-startup-urls', homeUrl),
  saveSessionTabs: (payload) => ipcRenderer.send('session:save-tabs', payload)
});
