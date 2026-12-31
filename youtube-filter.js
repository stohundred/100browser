'use strict';

// Only exact YouTube document hosts. Avoid suffix lookalikes, third-party
// embeds on unrelated sites, broader Google domains and CDN/media URLs.
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
function youtubeDocument(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && HOSTS.has(u.hostname.toLowerCase()) && !u.username && !u.password; }
  catch { return false; }
}

// Native, narrow Chromium selectors for actual ad containers and dedicated
// wrappers. Never hide the video player, normal recommendation shelf, skip
// button or creator-provided content. In particular, #player-ads is excluded.
const YOUTUBE_COSMETIC = [
  'ytd-ad-slot-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-companion-slot-renderer',
  'ytd-action-companion-ad-renderer',
  'ytd-display-ad-renderer',
  'ytd-promoted-video-renderer',
  'ytd-promoted-sparkles-web-renderer',
  'ytd-promoted-sparkles-text-search-renderer',
  'ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer)',
  'ytd-rich-item-renderer:has(> ytd-ad-slot-renderer)',
  'ytm-companion-ad-renderer',
  'ytm-companion-slot:has(> ytm-companion-ad-renderer)',
  'ytm-rich-item-renderer:has(> ad-slot-renderer)',
  'ad-slot-renderer'
].map(s => s + ' { display: none !important; }').join('\n');
module.exports={ youtubeDocument, YOUTUBE_COSMETIC };
