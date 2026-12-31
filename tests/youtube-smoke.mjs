/** Deterministic isolated real-Electron YouTube-like HTTPS fixture.
 * Usage: node tests/youtube-smoke.mjs APP_EXECUTABLE QA_DIR
 * QA_DIR must contain generated key.pem, cert.pem, spki, and silent main.webm.
 * Only the disposable synthetic profile and a loopback server are used.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const [binary,output]=process.argv.slice(2);
if(!binary||!output)throw Error('usage: node tests/youtube-smoke.mjs APP_EXECUTABLE QA_DIR');
const profile=path.join(output,'profile'),runtime=path.join(output,'runtime');
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(runtime,{recursive:true,mode:0o700});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,name,timeout=15000){
 let error;for(const end=Date.now()+timeout;Date.now()<end;){
  try{const value=await fn();if(value)return value;}catch(e){error=e;}
  await delay(120);
 }throw Error('Timed out: '+name+(error?' '+error.message:''));
}
async function connect(url) {
 const ws=new WebSocket(url);await once(ws,'open');let id=0;
 const pending=new Map();
 ws.addEventListener('message',({data})=>{const j=JSON.parse(data);if(j.id){const m=pending.get(j.id);if(!m)return;pending.delete(j.id);j.error?m[1](Error(JSON.stringify(j.error))):m[0](j.result);}});
 const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pending.set(i,[res,rej]);ws.send(JSON.stringify({id:i,method,params}));setTimeout(()=>{if(pending.delete(i))rej(Error('CDP timeout '+method));},6500).unref();});
 const ev=async expression=>{const x=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(x.exceptionDetails)throw Error(JSON.stringify(x.exceptionDetails));return x.result.value;};
 return {send,ev,close:()=>ws.close()};
}
const pickPort=net.createServer();await new Promise(r=>pickPort.listen(0,'127.0.0.1',r));const port=pickPort.address().port;await new Promise(r=>pickPort.close(r));
const seen={};let documents=0;
const payload={videoDetails:{videoId:'local-fixture'},playabilityStatus:{status:'OK'},streamingData:{formats:[{url:'/main.webm'}]},playerAds:[{id:'pre-roll'}],adPlacements:[{id:'slot'}],adSlots:[{id:'in-stream'}]};
const media=fs.readFileSync(path.join(output,'main.webm'));
const server=https.createServer({key:fs.readFileSync(path.join(output,'key.pem')),cert:fs.readFileSync(path.join(output,'cert.pem'))},(req,res)=>{
 const p=new URL(req.url,'https://www.youtube.com').pathname;seen[p]=(seen[p]||0)+1;
 res.setHeader('Cache-Control','no-store');
 if(p==='/youtubei/v1/player'||p==='/youtubei/v1/get_watch'||p==='/youtubei/v1/next'){
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(payload));return;
 }
 if(p==='/pagead/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end('window.networkAdLoaded=true');return;}
 if(p==='/normal.js'){res.setHeader('Content-Type','text/javascript');res.end('window.normalLoaded=true');return;}
 if(p==='/main.webm'){
  res.setHeader('Content-Type','video/webm');res.setHeader('Accept-Ranges','bytes');
  const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
  if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),media.length-1):media.length-1;
   if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+media.length});res.end();return;}
   res.writeHead(206,{'Content-Range':`bytes ${start}-${end}/${media.length}`,'Content-Length':end-start+1});res.end(media.subarray(start,end+1));return;
  }
  res.setHeader('Content-Length',media.length);res.end(media);return;
 }
 const n=++documents;
 // Strong CSP: document-start bridge must work without injecting a script tag,
 // unsafe-eval or allowing any external script source.
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'nonce-fixture'; style-src 'self'; media-src 'self'; object-src 'none'; connect-src 'self'");
 res.setHeader('Content-Type','text/html');
 res.end(`<!doctype html><title>YouTube fixture ${n}</title>
 <script nonce="fixture">
 window.fixtureId=${n};
 window.ytInitialPlayerResponse=${JSON.stringify(payload)};
 const hasAds=x=>['playerAds','adSlots','adPlacements'].some(k=>Object.hasOwn(x,k));
 window.initialAds=hasAds(ytInitialPlayerResponse);
 window.initialSource=ytInitialPlayerResponse.streamingData.formats[0].url;
 window.unrelatedJsonOK=JSON.parse('{"adSlots":[1],"label":"ordinary"}').adSlots.length===1;
 window.playerFetch=async()=>{const value=await (await fetch('/youtubei/v1/player?v='+Math.random())).json();return {ads:hasAds(value),video:value.videoDetails.videoId,url:value.streamingData.formats[0].url};};
 window.playerFetchText=async()=>{const s=await(await fetch('/youtubei/v1/get_watch?v='+Math.random())).text();return /"adPlacements"|"adSlots"|"playerAds"/.test(s);};
 window.playerXhr=()=>new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('GET','/youtubei/v1/player?xhr=1&n='+Math.random());x.onload=()=>resolve(/"adPlacements"|"adSlots"|"playerAds"/.test(x.responseText));x.onerror=reject;x.send();});
 window.playerXhrJson=()=>new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('GET','/youtubei/v1/player?xhr=2&n='+Math.random());x.responseType='json';x.onload=()=>resolve(hasAds(x.response));x.onerror=reject;x.send();});
 </script>
 <body><video muted controls id="video" width="320" height="180"></video>
 <p id="normal">ordinary recommendation</p>
 <ytd-ad-slot-renderer id="ad-slot">sponsored slot</ytd-ad-slot-renderer>
 <ytd-companion-slot-renderer id="companion">companion sponsored card</ytd-companion-slot-renderer>
 <ytd-rich-item-renderer id="ad-rich"><div id="content"><ytd-ad-slot-renderer>promoted result</ytd-ad-slot-renderer></div></ytd-rich-item-renderer>
 <ytd-rich-item-renderer id="normal-rich">normal video</ytd-rich-item-renderer>
 <div id="player-ads"><button id="skip">skip control is not hidden</button></div>
 <script nonce="fixture">
 const v=document.getElementById('video');v.src=window.initialSource;v.play().catch(()=>{});
 window.fixtureReady=true;
 </script>
 <script src="/normal.js"></script><script src="/pagead/fixture.js"></script>
 </body>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='https://www.youtube.com';
const env={...process.env,XDG_RUNTIME_DIR:runtime,WLR_BACKENDS:'headless',WLR_RENDERER:'pixman',WLR_HEADLESS_OUTPUTS:'1',WLR_LIBINPUT_NO_DEVICES:'1',WLR_NO_HARDWARE_CURSORS:'1',LIBGL_ALWAYS_SOFTWARE:'1',BROWSER_TEST_PROFILE:profile};
delete env.DISPLAY;delete env.WAYLAND_DISPLAY;delete env.XAUTHORITY;
const log=fs.openSync(path.join(output,'electron.log'),'w');
const proc=spawn('cage',['--',binary,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server','--host-resolver-rules=MAP www.youtube.com 127.0.0.1:'+server.address().port,'--ignore-certificate-errors-spki-list='+fs.readFileSync(path.join(output,'spki'),'utf8').trim()],{env,stdio:['ignore',log,log]});
let c;
try {
 const target=await until(async()=> (await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page'&&t.url.endsWith('/index.html')),'chrome');
 c=await connect(target.webSocketDebuggerUrl);
 const activeEval=expr=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
 await until(async()=>String(await c.ev('document.querySelector("webview.active")?.getURL()')).includes('newtab.html'),'new tab');
 await c.ev(`const i=document.querySelector('#urlbar');i.value=${JSON.stringify(base+'/watch?v=fixture')};i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));true`);
 await until(()=>activeEval('window.fixtureReady===true&&window.normalLoaded===true'),'fixture loaded');
 const probe=await activeEval('[window.initialAds,window.initialSource,window.unrelatedJsonOK,typeof window.kbrowser,typeof require]');
 assert.deepEqual(probe,[false,'/main.webm',true,'undefined','undefined']);
 for(const id of ['ad-slot','companion','ad-rich'])await until(()=>activeEval(`getComputedStyle(document.getElementById("${id}")).display==="none"`),'cosmetic '+id);
 for(const id of ['normal','normal-rich','skip'])assert.notEqual(await activeEval(`getComputedStyle(document.getElementById("${id}")).display`),'none');
 assert.equal(seen['/pagead/fixture.js']||0,0);
 assert.deepEqual(await activeEval('playerFetch()'),{ads:false,video:'local-fixture',url:'/main.webm'});
 assert.equal(await activeEval('playerFetchText()'),false);
 assert.equal(await activeEval('playerXhr()'),false);
 assert.equal(await activeEval('playerXhrJson()'),false);
 await until(()=>activeEval('document.getElementById("video").currentTime>.15&&!document.getElementById("video").error'),'ordinary silent playback');
 console.log('PASS synchronous inline player + native JSON/fetch/XHR + CSS + pagead network + normal video');
 const shot=await c.send('Page.captureScreenshot',{format:'png'});
 fs.writeFileSync(path.join(output,'youtube-blocked.png'),Buffer.from(shot.data,'base64'));
 await activeEval(`history.pushState({},'','/watch?v=second');const e=document.createElement('ytd-companion-slot-renderer');e.id='spawned-ad';e.textContent='SPA sponsored';document.body.append(e);true`);
 await until(()=>activeEval('getComputedStyle(document.getElementById("spawned-ad")).display==="none"'),'SPA sponsored');
 assert.equal((await activeEval('playerFetch()')).ads,false);
 console.log('PASS same-document SPA navigation and newly inserted sponsored card');
 // Global control from actual browser chrome, not a privileged site bridge.
 await c.ev('window.kbrowser.setSettings({adblockEnabled:false})');
 await until(async()=>await activeEval('playerFetch().then(x=>x.ads)'), 'global disable player hook');
 await until(()=>activeEval('getComputedStyle(document.getElementById("companion")).display!=="none"'),'global disable CSS');
 assert.equal(await activeEval('playerFetchText()'),true);
 assert.equal(await activeEval('playerXhr()'),true);
 await c.ev('window.kbrowser.setSettings({adblockEnabled:true})');
 await until(async()=>!(await activeEval('playerFetch()')).ads,'global re-enable player hook');
 await until(()=>activeEval('getComputedStyle(document.getElementById("companion")).display==="none"'),'global CSS enabled');
 console.log('PASS global live pause/resume network cosmetic and installed hook');
 // Existing chrome shield reloads the actual tab, proving document-start
 // gate is off on the paused profile, then on again.
 let prior=await activeEval('fixtureId');
 await c.ev('document.getElementById("shield").click();true');
 await until(async()=>await activeEval('window.fixtureReady===true&&window.fixtureId!=='+prior),'site pause reload');
 assert.equal(await activeEval('initialAds'),true);
 assert.equal((await activeEval('playerFetch()')).ads,true);
 assert.notEqual(await activeEval('getComputedStyle(document.getElementById("companion")).display'),'none');
 assert.equal(await activeEval('!!window.networkAdLoaded'),true);
 const shot2=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,'youtube-paused.png'),Buffer.from(shot2.data,'base64'));
 prior=await activeEval('fixtureId');
 await c.ev('document.getElementById("shield").click();true');
 await until(()=>activeEval('window.fixtureReady===true&&window.fixtureId!=='+prior),'site enable reload');
 assert.equal(await activeEval('initialAds'),false);
 await until(()=>activeEval('getComputedStyle(document.getElementById("companion")).display==="none"'),'site cosmetic restored');
 assert.equal(await activeEval('!!window.networkAdLoaded'),false);
 console.log('PASS per-site exception and restore including document-start gate');
 console.log('ALL YOUTUBE FIXTURE SMOKE PASSED');
}catch(e){console.error(e.stack||e);process.exitCode=1;}
finally{
 const exited=once(proc,'exit');
 if(c){await c.ev('window.kbrowser.close();true').catch(()=>{});c.close();}
 if(!await Promise.race([exited.then(()=>true),delay(3000).then(()=>false)])){proc.kill('SIGTERM');await Promise.race([exited,delay(2000)]);}
 fs.closeSync(log);server.closeAllConnections();server.close();
}
