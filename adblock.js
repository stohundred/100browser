'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const { getDomain } = require('tldts-experimental');
const { webUrl, host } = require('./navigation');
const { youtubeDocument, YOUTUBE_COSMETIC } = require('./youtube-filter');

const LIST_FILES = ['easylist.txt', 'easyprivacy.txt'];
function readLists() {
  return LIST_FILES.map(name => fs.readFileSync(path.join(__dirname, 'filters', name), 'utf8'));
}
// Only ordinary selectors: no remote scriptlets, style bodies, HTML or injected resources.
function safeRules(lists) {
  return lists.join('\n').split(/\r?\n/).filter(line=>{
    if(/#(?:@)?(?:\$|%|\^)/.test(line))return false;
    if(/#(?:@)?#/.test(line)&&/(?:[{}]|:style\s*\(|:remove\s*\(|:inject\s*\(|#\+js\s*\()/i.test(line))return false;
    return true;
  }).join('\n');
}
function loadEngine(lists=readLists()) {
  // No startup network request, executable remote code, or arbitrary style bodies.
  return FiltersEngine.parse(safeRules(lists), { loadExtendedSelectors: false, enableCompression: true });
}
function enabled(settings, topUrl) {
  if (!settings || settings.adblockEnabled === false || !webUrl(topUrl)) return false;
  const h = host(topUrl);
  return !(settings.adblockAllowlist || []).some(x => typeof x === 'string' && (h === x || h.endsWith('.' + x)));
}
function decision(engine, details, topUrl, settings) {
  // Keep the user's explicit top-level navigation possible even if a site is listed.
  if (!enabled(settings, topUrl) || details.resourceType === 'mainFrame' || !webUrl(details.url)) return false;
  const sourceUrl = [details.initiatorOrigin, details.frameUrl, details.referrer, topUrl].find(webUrl) || topUrl;
  return engine.match(Request.fromRawDetails({
    url: details.url, sourceUrl, type: details.resourceType, requestId: String(details.id || 0)
  })).match;
}
function cosmetics(engine, url, settings, tokens = {}) {
  if (!enabled(settings, url)) return '';
  const hostname = host(url);
  const isTokens = !!(tokens.classes || tokens.ids || tokens.hrefs);
  const { styles } = engine.getCosmeticsFilters({
    url, hostname, domain: getDomain(hostname) || hostname,
    getBaseRules: !isTokens, getRulesFromHostname: !isTokens, getRulesFromDOM: isTokens,
    classes: tokens.classes, ids: tokens.ids, hrefs: tokens.hrefs,
    getExtendedRules: false, getInjectionRules: false
  });
  // Native CSS :has works without evaluating arbitrary extended selectors.
  return [styles || '', !isTokens && youtubeDocument(url) ? YOUTUBE_COSMETIC : ''].filter(Boolean).join('\n');
}
module.exports = { loadEngine, enabled, decision, cosmetics, youtubeDocument, LIST_FILES, readLists, safeRules };
