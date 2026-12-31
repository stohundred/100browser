'use strict';
const nav=require('./navigation');
const ZOOM_STEPS=Object.freeze([50,67,75,80,90,100,110,125,150,175,200]);
const MAX_ZOOM_SITES=500;
function zoomHost(url){return nav.webUrl(url)?nav.hostKey(url):'';}
function validHost(host){return typeof host==='string'&&host.length<=253&&!!host&&!host.includes('*')&&zoomHost('https://'+host)===host;}
function normalizeZooms(raw){
  if(!Array.isArray(raw))return [];
  const unique=new Map();
  for(const row of raw.slice(-MAX_ZOOM_SITES*2)){
    if(!row||!validHost(row.host)||!ZOOM_STEPS.includes(row.percent)||row.percent===100)continue;
    unique.delete(row.host);unique.set(row.host,{host:row.host,percent:row.percent});
  }
  return [...unique.values()].slice(-MAX_ZOOM_SITES);
}
function zoomPercent(rows,url){const host=zoomHost(url);if(!host)return 100;return normalizeZooms(rows).find(r=>r.host===host)?.percent||100;}
function zoomChange(rows,url,action){
  const host=zoomHost(url);if(!host||!['in','out','reset'].includes(action))return null;
  const normalized=normalizeZooms(rows),prev=normalized.find(x=>x.host===host)?.percent||100;
  const i=ZOOM_STEPS.indexOf(prev);
  const percent=action==='reset'?100:ZOOM_STEPS[Math.max(0,Math.min(ZOOM_STEPS.length-1,i+(action==='in'?1:-1)))];
  const next=normalized.filter(r=>r.host!==host);
  if(percent!==100)next.push({host,percent});
  return {host,percent,rows:next.slice(-MAX_ZOOM_SITES)};
}

const cleanText=(v,max=512)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,max).trim():'';
const simplify=s=>s.toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'');
function localSuggestions(query,history,bookmarks,limit=6){
  const raw=cleanText(query,256).toLowerCase();
  if(!raw)return [];
  const q=simplify(raw);
  if(!q)return [];
  const terms=q.split(/\s+/).filter(Boolean).slice(0,12);
  const scores=new Map();
  // Only saved browser records of this profile; never request suggestion servers,
  // favicons or search-provider endpoints during typing.
  const add=(row,source,position)=>{
    const url=nav.webUrl(row?.url);
    if(!url||url.length>4096)return;
    const title=cleanText(row.title)||new URL(url).hostname;
    const address=simplify(url),site=simplify(new URL(url).hostname),name=title.toLowerCase();
    const hay=name+' '+address;
    if(!terms.every(t=>hay.includes(t)))return;
    let score=address===q?1000:site===q?800:site.startsWith(q)?600:address.startsWith(q)?500:name.startsWith(q)?380:address.includes(q)?260:name.includes(q)?220:110;
    if(source==='bookmark')score+=125;
    score+=Math.max(0,35-position/30);
    const existing=scores.get(url);
    if(!existing||score>existing.score)scores.set(url,{url,title,source,score});
  };
  for(const [i,row] of (Array.isArray(bookmarks)?bookmarks.slice(-1000).reverse():[]).entries())add(row,'bookmark',i);
  for(const [i,row] of (Array.isArray(history)?history.slice(-5000).reverse():[]).entries())add(row,'history',i);
  return [...scores.values()].sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url)).slice(0,Math.max(0,Math.min(8,+limit||0))).map(({url,title,source})=>({url,title,source}));
}
function newShortcut(key,code,modified,alt){
  if(!modified||alt)return null;
  const k=String(key||'').toLowerCase();
  if(k==='f'||code==='KeyF')return 'find';
  if(['+','=','add'].includes(k)||['Equal','NumpadAdd'].includes(code))return 'zoom-in';
  if(['-','_','subtract'].includes(k)||['Minus','NumpadSubtract'].includes(code))return 'zoom-out';
  if(k==='0'||['Digit0','Numpad0'].includes(code))return 'zoom-reset';
  return null;
}
module.exports={ZOOM_STEPS,MAX_ZOOM_SITES,zoomHost,validHost,normalizeZooms,zoomPercent,zoomChange,localSuggestions,newShortcut};
