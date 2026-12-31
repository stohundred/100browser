'use strict';
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const INTERNAL_NAMES = ['newtab.html','settings.html','history.html','downloads.html','bookmarks.html'];
const INTERNAL_BASE = pathToFileURL(path.join(__dirname, path.sep)).href;
const INTERNAL_URLS = INTERNAL_NAMES.map(name => new URL(name, INTERNAL_BASE).href);
const CHROME_URL = new URL('index.html', INTERNAL_BASE).href;
function canonicalFile(value) {
  try { const u = new URL(value); if (u.protocol !== 'file:' || u.username || u.password || u.host) return ''; u.search = ''; u.hash = ''; return u.href; } catch { return ''; }
}
function internalPage(value) { return INTERNAL_URLS.includes(canonicalFile(value)); }
function chromePage(value) { return canonicalFile(value) === CHROME_URL; }
function webUrl(value) {
  if (typeof value !== 'string' || value.length > 16384) return null;
  try { const u = new URL(value); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function guestUrl(value) { return internalPage(value) ? canonicalFile(value) : webUrl(value); }
function host(value) { try { return new URL(value).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } }
function hostKey(value) { const h = host(value); return h && !h.includes('*') && h.length <= 253 ? h : ''; }
function resolveStart(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const v = value.trim();
  return webUrl(v) || (!/^[a-z][a-z0-9+.-]*:/i.test(v) ? webUrl('https://' + v) : null);
}
module.exports = { INTERNAL_NAMES, INTERNAL_URLS, CHROME_URL, internalPage, chromePage, webUrl, guestUrl, host, hostKey, resolveStart };
