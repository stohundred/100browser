'use strict';
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const nav = require('./navigation');
const MAX_TABS = 150;
const MAX_RECENT = 30;
function restoredUrl(u) {
  if(nav.internalPage(u))return nav.guestUrl(u);
  // Retain built-in pages restored from earlier installations, not arbitrary files.
  try {const v=new URL(u);const name=path.basename(v.pathname);if(v.protocol==='file:'&&!v.host&&nav.INTERNAL_NAMES.includes(name))return nav.INTERNAL_URLS[nav.INTERNAL_NAMES.indexOf(name)];}catch{}
  return nav.webUrl(u);
}
function meta(value={}) {
  return {pinned:value?.pinned===true,muted:value?.muted===true,title:typeof value?.title==='string'?value.title.slice(0,512):''};
}
function ordinal(v,max) {
  return Number.isFinite(v)?Math.min(max,Math.max(0,Math.floor(v))):0;
}
function normalizedSession(urls,metadata,index) {
  const input=Array.isArray(urls)?urls.slice(0,MAX_TABS):[];
  const originalIndex=ordinal(index,input.length-1);
  const rows=[];let selected;
  for(const [i,raw] of input.entries()){
    const url=restoredUrl(raw);if(!url)continue;
    const row={url,...meta(metadata?.[i]),originalIndex:i};
    rows.push(row);
    if(i<=originalIndex)selected=row;
  }
  // Stable partition preserves the order of pinned and unpinned tabs separately.
  rows.sort((a,b)=>Number(b.pinned)-Number(a.pinned));
  const activeIndex=selected?rows.indexOf(selected):0;
  return {tabs:rows.map(x=>x.url),meta:rows.map(meta),activeIndex};
}
function startup(session,settings,forceRestore=false) {
  const saved=normalizedSession(session?.tabs,session?.meta,session?.activeIndex);
  if((forceRestore||settings.startupMode==='restore')&&saved.tabs.length){
    return {urls:saved.tabs,meta:saved.meta,activeIndex:saved.activeIndex};
  }
  const rows=saved.tabs.flatMap((url,i)=>saved.meta[i].pinned?[{url,...saved.meta[i]}]:[]);
  const start=settings.startupMode==='custom'?nav.resolveStart(settings.customUrl)||nav.INTERNAL_URLS[0]:nav.INTERNAL_URLS[0];
  let activeIndex=rows.findIndex(r=>r.url===start);
  if(activeIndex===-1){
    if(rows.length>=MAX_TABS)activeIndex=rows.length-1;
    else {activeIndex=rows.length;rows.push({url:start,...meta()});}
  }
  return {urls:rows.map(x=>x.url),meta:rows.map(meta),activeIndex};
}
function recentRecord(raw,{newId=false}={}) {
  if(!raw||typeof raw!=='object')return null;
  const url=restoredUrl(raw.url);if(!url)return null;
  const id=newId?randomUUID():(typeof raw.id==='string'&&raw.id.length<=80?raw.id:null);
  if(!id)return null;
  return {id,url,...meta(raw),index:ordinal(raw.index,MAX_TABS-1),ts:newId?Date.now():(Number.isFinite(raw.ts)?raw.ts:0)};
}
function recentList(raw) {
  const seen=new Set();
  return (Array.isArray(raw)?raw.slice(0,MAX_RECENT):[]).map(v=>recentRecord(v)).filter(r=>{
    if(!r||seen.has(r.id))return false;seen.add(r.id);return true;
  });
}
module.exports={MAX_TABS,MAX_RECENT,restoredUrl,meta,normalizedSession,startup,recentRecord,recentList};
