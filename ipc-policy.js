'use strict';
const { webUrl, host } = require('./navigation');
const THEMES = require('node:fs').readFileSync(require('node:path').join(__dirname,'themes.js'),'utf8').matchAll(/id:\s*'([^']+)'/g);
const themes = new Set(Array.from(THEMES, x => x[1]));
const oneOf = (set) => v => typeof v === 'string' && set.includes(v);
const text = max => v => typeof v === 'string' && v.length <= max;
const number = (min,max) => v => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const boolean = v => typeof v === 'boolean';
const url = v => typeof v === 'string' && (v === '' || !!webUrl(v) || !!webUrl('https://' + v)) && v.length <= 8192;
const rules = {
  startupMode:oneOf(['home','restore','custom']), customUrl:url, theme:v=>themes.has(v), fontWeight:oneOf(['bold','normal']),
  searchEngine:oneOf(['google','duckduckgo','bing','custom']), customSearchUrl:url, uiScale:number(.7,1.5),
  language:oneOf(['ru','en','es']), userName:text(24), showClock:boolean,clock24h:boolean,showGreeting:boolean,
  showQuickLinks:boolean, animatedBg:boolean,bgStyle:oneOf(['aurora','mesh','grid','particles','waves','solid']),cornerRadius:number(4,20),
  adblockEnabled:boolean,
  adblockAllowlist:v=>Array.isArray(v) && v.length<=1000 && v.every(h=>typeof h==='string' && h===host('https://'+h) && h.length<=253 && !h.includes('*')),
  quickLinks:v=>Array.isArray(v) && v.length<=100 && v.every(x=>x && text(24)(x.name) && !!webUrl(x.url))
};
function validatedPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {};
  return Object.fromEntries(Object.entries(patch).filter(([key,value])=>Object.hasOwn(rules,key) && rules[key](value)));
}
function avatar(value) {
  return typeof value==='string' && value.length<=500000 && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '';
}
module.exports={validatedPatch,avatar};
