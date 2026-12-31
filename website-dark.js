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

function siteState(settings, url) {
  const h = nav.webUrl(url) && nav.hostKey(url);
  return {
    available: !!h,
    enabled: !!h && settings?.websiteDarkMode === true && !exceptions(settings).includes(h)
  };
}

// The moon button is always available on ordinary websites. When global
// dark is off, clicking it turns it on and enables the selected site.
// Otherwise toggle an exact-host exclusion; other hosts/profiles are untouched.
function toggleSite(settings, url) {
  const h = nav.webUrl(url) && nav.hostKey(url);
  if (!h) return false;
  const list = exceptions(settings);
  if (settings.websiteDarkMode !== true) {
    settings.websiteDarkMode = true;
    settings.websiteDarkExceptions = list.filter(x => x !== h);
  } else if (list.includes(h)) {
    settings.websiteDarkExceptions = list.filter(x => x !== h);
  } else if (list.length < 1000) {
    settings.websiteDarkExceptions = [...list, h];
  }
  return siteState(settings, url).enabled;
}

function attach(wc, getSettings) {
  const db = wc.debugger;
  let dead = false;
  let targetUrl = '';
  let ownsDebugger = false;
  let applied = false;
  let desired = false;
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
    desired = siteState(getSettings(), useUrl).enabled;
    force ||= reapply && desired;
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
        const enabled = desired;
        const repeat = force;
        force = false;
        if (!enabled && !applied && !ownsDebugger) continue;
        if (enabled && applied && !repeat) continue;
        try {
          if (enabled && !db.isAttached()) {
            db.attach('1.3');
            ownsDebugger = true;
          }
          if (db.isAttached()) {
            await db.sendCommand('Emulation.setAutoDarkModeOverride', {enabled});
            if (dead || wc.isDestroyed()) break;
            applied = enabled;
            if (!enabled && !desired && ownsDebugger) {
              // Only release the attachment made by this controller.
              ownsDebugger = false;
              db.detach();
            }
          } else {
            applied = false;
            ownsDebugger = false;
          }
          warned = false;
        } catch (err) {
          if (dead || wc.isDestroyed()) break;
          // A page may close/crash/change render process during a command.
          // Leave recovery to the next lifecycle/settings event (no busy loop).
          applied = false;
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
      refresh(event?.url || url || currentUrl());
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
    applied = false;
  });
  wc.once('destroyed', () => {
    dead = true;
    pending = false;
  });
  refresh();
  return {refresh};
}

module.exports = {validHost, exceptions, siteState, toggleSite, attach};
