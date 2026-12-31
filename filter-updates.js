'use strict';
const fs=require('node:fs');
const path=require('node:path');
const https=require('node:https');
const {randomUUID}=require('node:crypto');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {FiltersEngine}=require('@ghostery/adblocker');
const blocker=require('./adblock');
const SOURCES=Object.freeze([
  {title:'EasyList',url:'https://easylist.to/easylist/easylist.txt'},
  {title:'EasyPrivacy',url:'https://easylist.to/easylist/easyprivacy.txt'}
]);
const MAX_BYTES=8*1024*1024, MAX_CACHE_BYTES=MAX_BYTES*2+2*1024*1024;
const DAY=24*60*60*1000;

function metadata(text,index){
  // Reject binary, truncation/tiny bodies, HTML error pages, mismatched lists, invalid versions.
  if(typeof text!=='string'||text.length<100000||Buffer.byteLength(text)>MAX_BYTES||text.includes('\0')||text.includes('\ufffd'))throw Error('invalid-size');
  const head=text.slice(0,2000);
  if(!/^\uFEFF?\[Adblock Plus [\d.]+\]\r?\n/.test(head))throw Error('invalid-header');
  const title=head.match(/^! Title:\s*(.+?)\s*$/m)?.[1];
  const version=head.match(/^! Version:\s*(\d{12})\s*$/m)?.[1];
  if(title!==SOURCES[index].title||!version)throw Error('invalid-list');
  const rows=text.split(/\r?\n/);
  if(rows.length<4000||rows.some(row=>row.length>16384))throw Error('invalid-rules');
  return {title,version};
}
function checkPair(lists,minimum){
  if(!Array.isArray(lists)||lists.length!==SOURCES.length)throw Error('invalid-pair');
  const meta=lists.map(metadata);
  if(minimum&&meta.some((m,i)=>m.version<minimum[i].version))throw Error('older-lists');
  return meta;
}
function checkEngine(engine){
  // Parse silently ignores unknown syntax; demand a substantial compiled engine
  // and verify ordinary requests, known blocked ad/tracking URLs and bypasses.
  const {networkFilters,cosmeticFilters}=engine.getFilters();
  if(networkFilters.length<25000||cosmeticFilters.length<1000)throw Error('invalid-compiled-rules');
  const top='https://example.org/';
  const check=url=>blocker.decision(engine,{url,resourceType:'script'},top,{});
  if(!check('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js')||
     !check('https://www.google-analytics.com/analytics.js')||
     check('https://example.org/app.js'))throw Error('filter-self-check');
  return engine;
}
function compile(lists){return checkEngine(blocker.loadEngine(lists));}
function fetchList(source){
  // Fixed exact HTTPS origins: no redirects, cookies, auth, referrer, remote list includes,
  // compression expansion, proxy credential reuse or arbitrary caller-supplied endpoints.
  if(!SOURCES.some(s=>s.url===source.url))return Promise.reject(Error('invalid-source'));
  return new Promise((resolve,reject)=>{
    const timer=AbortSignal.timeout(18000);
    const req=https.get(source.url,{signal:timer,headers:{Accept:'text/plain','Accept-Encoding':'identity','User-Agent':'100Browser-FilterUpdater/1.3'}},res=>{
      if(res.statusCode!==200||!/^text\/plain(?:\s*;|$)/i.test(res.headers['content-type']||'')||
        (res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')||
        Number(res.headers['content-length']||0)>MAX_BYTES){res.destroy();reject(Error('invalid-response'));return;}
      let size=0;const chunks=[];
      res.on('data',chunk=>{size+=chunk.length;if(size>MAX_BYTES){res.destroy();reject(Error('invalid-size'));}else chunks.push(chunk);});
      res.on('aborted',()=>reject(Error('incomplete-response')));
      res.on('error',reject);
      res.on('end',()=>{try{if(!res.complete)throw Error('incomplete-response');resolve(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch(e){reject(e);}});
    });
    req.on('error',reject);
  });
}
function compileAsync(lists){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{filterCompile:true,lists}});
    let settled=false;
    const done=(err,data)=>{if(settled)return;settled=true;clearTimeout(timeout);worker.terminate().catch(()=>{});if(err)reject(err);else resolve(data);};
    const timeout=setTimeout(()=>done(Error('compile-timeout')),25000);
    worker.on('message',r=>{try{if(!r.ok)throw Error('invalid-compiled-rules');done(null,FiltersEngine.deserialize(r.bytes));}catch(e){done(e);}});
    worker.on('error',e=>done(e));
    worker.on('exit',()=>done(Error('compile-exited')));
  });
}
if(!isMainThread&&workerData?.filterCompile){
  try{const bytes=compile(workerData.lists).serialize();parentPort.postMessage({ok:true,bytes},[bytes.buffer]);}
  catch{parentPort.postMessage({ok:false});}
}
function readCache(file,min){
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>MAX_CACHE_BYTES)throw Error('invalid-cache');
  const raw=JSON.parse(fs.readFileSync(file,'utf8'));
  if(raw.schema!==1||!Number.isSafeInteger(raw.checkedAt)||raw.checkedAt<0)throw Error('invalid-cache');
  const versions=checkPair(raw.lists,min);
  return {engine:compile(raw.lists),versions,checkedAt:raw.checkedAt};
}
function persist(file,lists,checkedAt){
  const temp=file+'.'+randomUUID()+'.tmp';
  try{
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(temp,JSON.stringify({schema:1,checkedAt,lists}),{mode:0o600,flag:'wx'});
    fs.renameSync(temp,file); // one file, one atomic replacement, never half a pair
  }finally{try{fs.unlinkSync(temp);}catch{}}
}
class FilterUpdates {
  constructor(file,{onChange=()=>{},onEngine=()=>{},fetcher=fetchList,now=Date.now}={}){
    this.file=file;this.onChange=onChange;this.onEngine=onEngine;this.fetcher=fetcher;this.now=now;
    this.pending=null;this.lastAttempt=0;
    // Remember failed automatic checks across application restarts, while manual refresh is unrestricted.
    try{
      if(fs.statSync(file+'.attempt').size>64)throw Error('invalid-attempt');
      const v=Number(fs.readFileSync(file+'.attempt','utf8'));
      if(Number.isSafeInteger(v)&&v>0&&v<=now()+DAY)this.lastAttempt=v;
    }catch{}
    this.status={source:'bundled',versions:[],checkedAt:0,state:'ready'};
  }
  load(){
    const bundled=blocker.readLists();
    const minimum=checkPair(bundled);
    let engine;
    try{
      const cached=readCache(this.file,minimum);
      engine=cached.engine;
      this.status={source:'cache',versions:cached.versions,checkedAt:cached.checkedAt,state:'ready'};
    }catch{
      engine=compile(bundled);
      this.status={source:'bundled',versions:minimum,checkedAt:0,state:'ready'};
    }
    this.onEngine(engine);return engine;
  }
  snapshot(){return {...this.status,versions:this.status.versions.map(v=>({...v}))};}
  announce(){try{this.onChange(this.snapshot());}catch(err){console.warn('Filter status delivery failed:',err.message);}}
  due(){return !this.pending&&this.now()-Math.max(this.status.checkedAt||0,this.lastAttempt)>=DAY;}
  refresh(){
    if(this.pending)return this.pending;
    this.lastAttempt=this.now();
    try{fs.writeFileSync(this.file+'.attempt',String(this.lastAttempt),{mode:0o600});}catch{}
    this.status={...this.status,state:'updating'};this.announce();
    this.pending=(async()=>{
      try{
        const lists=await Promise.all(SOURCES.map(s=>this.fetcher(s)));
        const versions=checkPair(lists,this.status.versions.length?this.status.versions:undefined);
        const engine=await compileAsync(lists);
        const checkedAt=this.now();
        persist(this.file,lists,checkedAt);
        this.onEngine(engine);
        this.status={source:'cache',versions,checkedAt,state:'ready'};
      }catch(err){
        console.warn('Filter update failed:',err.message);
        // Previous validated engine and disk pair remain usable.
        this.status={...this.status,state:'error'};
      }finally{
        this.pending=null;this.announce();
      }
      return this.snapshot();
    })();
    return this.pending;
  }
}
module.exports={FilterUpdates,SOURCES,MAX_BYTES,metadata,checkPair,compile,fetchList,readCache,persist};
