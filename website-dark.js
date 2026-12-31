'use strict';

const nav = require('./navigation');

// Chromium's native auto-dark compositor changes light content colors rather
// than applying a page-wide CSS invert. No page script, remote resources,
// additional web permissions or renderer-exposed debugger are needed.
function validHost(h) {
  return typeof h === 'string' && !!h && h.length <= 253 && !h.includes('*') &&
    nav.hostKey('https://' + h) === h;
}

function exceptions(settings) {
  return Array.isArray(settings?.websiteDarkExceptions)
    ? [...new Set(settings.websiteDarkExceptions.filter(validHost))].slice(0, 1000)
    : [];
}

const websiteColorMode=require('./website-color-render');
const modes=new Set(['default','dark','light']);
const validMode=m=>modes.has(m);
function validOverrides(v) {
  return Array.isArray(v)&&v.length<=1000&&v.every(x=>x&&typeof x==='object'&&validHost(x.host)&&validMode(x.mode));
}
function overrides(settings) {
  const list=settings?.websiteThemeOverrides;
  if(validOverrides(list))return [...new Map(list.map(x=>[x.host,{host:x.host,mode:x.mode}])).values()];
  return exceptions(settings).map(host=>({host,mode:'default'}));
}
function globalMode(settings) {
  return validMode(settings?.websiteThemeMode)?settings.websiteThemeMode:(settings?.websiteDarkMode===true?'dark':'default');
}
function themeState(settings,url) {
  const h=nav.webUrl(url)&&nav.hostKey(url),global=globalMode(settings);
  const site=h&&overrides(settings).find(x=>x.host===h);
  return {available:!!h,mode:h?(site?.mode||global):'default',globalMode:global,override:!!site};
}
function syncLegacy(settings) {
  settings.websiteThemeMode=globalMode(settings);
  settings.websiteThemeOverrides=overrides(settings);
  settings.websiteDarkMode=settings.websiteThemeMode==='dark';
  settings.websiteDarkExceptions=settings.websiteThemeOverrides.filter(x=>x.mode==='default').map(x=>x.host);
  return settings;
}
function migrate(settings,raw=settings) {
  if(!validMode(raw?.websiteThemeMode))settings.websiteThemeMode=raw?.websiteDarkMode===true?'dark':'default';
  if(!validOverrides(raw?.websiteThemeOverrides))settings.websiteThemeOverrides=exceptions(raw).map(host=>({host,mode:'default'}));
  return syncLegacy(settings);
}
function applyPatch(settings,patch){
  if(Object.hasOwn(patch,'websiteDarkMode')&&!Object.hasOwn(patch,'websiteThemeMode'))settings.websiteThemeMode=patch.websiteDarkMode?'dark':'default';
  if(Object.hasOwn(patch,'websiteDarkExceptions')&&!Object.hasOwn(patch,'websiteThemeOverrides')){
    settings.websiteThemeOverrides=overrides(settings).filter(x=>x.mode!=='default'&&!patch.websiteDarkExceptions.includes(x.host))
      .concat(patch.websiteDarkExceptions.map(host=>({host,mode:'default'})));
  }
  if(Object.keys(patch).some(k=>k==='websiteDarkMode'||k==='websiteDarkExceptions'||k==='websiteThemeMode'||k==='websiteThemeOverrides'))syncLegacy(settings);
}
function setSiteMode(settings,url,mode){
  const h=nav.webUrl(url)&&nav.hostKey(url);
  if(!h||!(validMode(mode)||mode==='inherit'))return themeState(settings,url);
  const list=overrides(settings).filter(x=>x.host!==h);
  if(mode!=='inherit'&&list.length<1000)list.push({host:h,mode});
  settings.websiteThemeOverrides=list;syncLegacy(settings);
  return themeState(settings,url);
}
// 1.2 legacy hooks retained for existing installations/tests.
function siteState(settings,url) {
  const s=themeState(settings,url);return {available:s.available,enabled:s.mode==='dark'};
}
function toggleSite(settings,url){
  if(!themeState(settings,url).available)return false;
  if(globalMode(settings)!=='dark'){settings.websiteThemeMode='dark';setSiteMode(settings,url,'inherit');}
  else setSiteMode(settings,url,themeState(settings,url).mode==='dark'?'default':'inherit');
  return siteState(settings,url).enabled;
}

function attach(wc, getSettings) {
  const db = wc.debugger;
  let dead = false;
  let targetUrl = '';
  let ownsDebugger = false;
  let applied = 'default';
  let desired = 'default';
  let colorApplied = 'default';
  let force = false;
  let running = false;
  let pending = false;
  let warned = false;

  function currentUrl() {
    try { return !wc.isDestroyed() && wc.getURL() || ''; }
    catch { return ''; }
  }

  function refresh(useUrl = targetUrl || currentUrl(), reapply = false) {
    if (dead || wc.isDestroyed()) return;
    desired = themeState(getSettings(), useUrl).mode;
    force ||= reapply && desired!=='default';
    pending = true;
    if (!running) void drain();
  }

  // Serialize only state changes. Reapply on main-document commits to handle
  // cross-process navigation; normal history.pushState/hash does not rebuild
  // a renderer or attach a new debugger. There are no intervals/mutation scans.
  async function drain() {
    running = true;
    try {
      while (pending && !dead && !wc.isDestroyed()) {
        pending = false;
        const mode = desired;
        const enabled=mode!=='default';
        const repeat = force;
        force = false;
        if (!enabled && applied==='default' && colorApplied==='default' && !ownsDebugger) continue;
        if (enabled && mode===applied && colorApplied===mode && !repeat) continue;
        try {
          if (enabled && !db.isAttached()) {
            db.attach('1.3');
            ownsDebugger = true;
          }
          if (db.isAttached()) {
            // Native responsive sites receive the real media-query preference;
            // force-auto-dark remains an additional aid only for dark, never light.
            await db.sendCommand('Emulation.setEmulatedMedia',{features:enabled?[{name:'prefers-color-scheme',value:mode}]:[]});
            await db.sendCommand('Emulation.setAutoDarkModeOverride',{enabled:mode==='dark'});
            if (dead || wc.isDestroyed()) break;
            applied = mode;
          } else {
            applied = 'default';
            ownsDebugger = false;
          }
          const url=currentUrl();
          // Never install local styling onto internal pages, or onto the
          // previous document while a different host is still navigating.
          if(nav.webUrl(url)){
            const actual=themeState(getSettings(),url).mode;
            if(mode===actual&&(colorApplied!==mode||repeat)){
              const result=await wc.executeJavaScriptInIsolatedWorld(10117,[{code:'('+websiteColorMode.toString()+')('+JSON.stringify(mode)+')'}]);
              if(dead||wc.isDestroyed())break;
              colorApplied=mode;
              // If the author already provides the requested dark palette,
              // leave its actual colors completely alone. Native preference
              // remains set; local fallback observes later SPA theme changes.
              if(mode==='dark'&&result?.fallback===false&&db.isAttached())
                await db.sendCommand('Emulation.setAutoDarkModeOverride',{enabled:false});
            }
          } else colorApplied='default';
          if(!enabled&&desired==='default'&&ownsDebugger&&db.isAttached()){
            ownsDebugger=false;db.detach();
          }
          warned = false;
        } catch (err) {
          if (dead || wc.isDestroyed()) break;
          // A page may close/crash/change render process during a command.
          // Leave recovery to the next lifecycle/settings event (no busy loop).
          applied = 'default';
          if (!db.isAttached()) ownsDebugger = false;
          if (!warned) {
            warned = true;
            console.warn('Website dark mode unavailable for current renderer:', err.message);
          }
        }
      }
    } finally {
      running = false;
    }
  }

  // Set as early as Chromium allows for a new top-level navigation, then
  // reconcile at commit and on failed/aborted requests. Internal browser
  // pages and unsupported schemes are never force-darkened.
  function starting(details, url, inPlace, mainFrame) {
    const top = details?.isMainFrame ?? mainFrame;
    if (!top) return;
    targetUrl = details?.url || url || '';
    refresh(targetUrl);
  }
  function reconcile(_event, url) {
    targetUrl = '';
    refresh(typeof url === 'string' ? url : currentUrl(), true);
  }
  wc.on('did-start-navigation', starting);
  wc.on('did-redirect-navigation', starting);
  wc.on('did-navigate', reconcile);
  wc.on('did-navigate-in-page', (event, url, isMainFrame) => {
    if (event?.isMainFrame ?? isMainFrame) {
      targetUrl = '';
      refresh(event?.url || url || currentUrl(),true);
    }
  });
  wc.on('dom-ready', () => reconcile());
  wc.on('did-stop-loading', () => {
    targetUrl = '';
    refresh();
  });
  wc.on('devtools-closed', () => refresh(undefined, true));
  db.on('detach', () => {
    ownsDebugger = false;
    applied = 'default';
  });
  wc.once('destroyed', () => {
    dead = true;
    pending = false;
  });
  refresh();
  return {refresh};
}

module.exports = {validHost, exceptions, validMode, validOverrides, overrides, globalMode, themeState, setSiteMode, migrate, applyPatch, siteState, toggleSite, attach};
