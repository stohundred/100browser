import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const binary=process.argv[2];
const output=process.argv[3];
if(!binary||!output)throw Error('usage: node tests/smoke.mjs APP_EXECUTABLE OUTPUT_DIRECTORY');
fs.mkdirSync(output,{recursive:true});
const profile=path.join(output,'profile'),runtime=path.join(output,'runtime');
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(runtime,{recursive:true,mode:0o700});
const port=19397;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,name,timeout=15000){
 const end=Date.now()+timeout;let last;
 while(Date.now()<end){try{const v=await fn();if(v)return v;}catch(e){last=e;}await delay(120);}
 throw Error('Timed out: '+name+(last?' '+last.message:''));
}
async function connect(url) {
 const ws=new WebSocket(url);
 await once(ws,'open');
 let id=0;const pending=new Map(),events=[];
 ws.addEventListener('message',({data})=>{const j=JSON.parse(data);if(j.id){const m=pending.get(j.id);if(!m)return;pending.delete(j.id);j.error?m[1](Error(JSON.stringify(j.error))):m[0](j.result);}else events.push(j);});
 let send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,[resolve,reject]);ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('CDP timeout: '+method));},6000).unref();});
 const ev=async expression=>{let a=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(a.exceptionDetails)throw Error(JSON.stringify(a.exceptionDetails));return a.result.value;};
 return {send,ev,events,close:()=>ws.close()};
}
async function targets(){return (await fetch('http://127.0.0.1:'+port+'/json/list')).json();}
async function getTarget(type,match){
 let target=await until(async()=>(await targets()).find(x=>x.type===type&&match(x.url)),'target '+type);
 return connect(target.webSocketDebuggerUrl);
}
const chrome=()=>getTarget('page',u=>u.endsWith('/index.html'));
let proc,logHandle;
function launch(label,...args){
 const env={...process.env,XDG_RUNTIME_DIR:runtime,WLR_BACKENDS:'headless',WLR_RENDERER:'pixman',WLR_HEADLESS_OUTPUTS:'1',WLR_LIBINPUT_NO_DEVICES:'1',WLR_NO_HARDWARE_CURSORS:'1',LIBGL_ALWAYS_SOFTWARE:'1',BROWSER_TEST_PROFILE:profile};
 delete env.DISPLAY;delete env.WAYLAND_DISPLAY;
 logHandle=fs.openSync(path.join(output,label+'.log'),'w');
 proc=spawn('cage',['--',binary,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server','--host-resolver-rules=MAP qa.test 127.0.0.1',...args],{env,stdio:['ignore',logHandle,logHandle]});
}
async function stop(c){
 let exited=once(proc,'exit');
 await c.ev('window.kbrowser.close();true').catch(()=>{});
 c.close();if(await Promise.race([exited.then(()=>true),delay(8000).then(()=>false)])!==true){proc.kill('SIGTERM');await exited;}
 fs.closeSync(logHandle);proc=null;
}
const seen={};
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;seen[p]=(seen[p]||0)+1;
 res.setHeader('Cache-Control','no-store');
 if(p==='/normal.js'||p==='/foo-ads/assets/test.js'){res.setHeader('Content-Type','text/javascript');res.end(p==='/normal.js'?'window.normalLoaded=true':'window.adLoaded=true');return;}
 if(p==='/download'){res.setHeader('Content-Disposition','attachment; filename="fixture.txt"');res.end('test download');return;}
 res.setHeader('Content-Type','text/html');
 res.end(`<!doctype html><title>Fixture ${p}</title><p id="normal">normal site</p><div data-ad-id="test" id="google_ads_iframe_fixture">static ad</div><div class="ad-slot" id="dynamic-slot">dynamic ad</div><a id="popup" href="/next" target="_blank">popup</a><a id="download" href="/download">download</a><script src="/normal.js"></script><script src="/foo-ads/assets/test.js"></script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://qa.test:'+server.address().port;
const click=(c,id)=>c.ev(`document.getElementById(${JSON.stringify(id)}).click();true`);
const activeUrl=c=>c.ev('document.querySelector("webview.active")?.getURL()');
const activeEval=(c,expr)=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
async function waitActive(c,suffix){await until(async()=>String(await activeUrl(c)).endsWith(suffix),'active '+suffix);}
async function nav(c,url){await c.ev(`const inp=document.querySelector('#urlbar');inp.value=${JSON.stringify(url)};inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));true`);await waitActive(c,new URL(url).pathname);}
async function screenshot(c,name){await delay(400);const {data}=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));}
async function ready(c){await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'newtab');await until(()=>activeEval(c,'typeof window.kbrowser==="object"'),'trusted internal bridge');}
const pass=name=>console.log('PASS',name);
try{
 launch('launch-packaged');
 let c=await chrome();await ready(c);
 await c.send('Runtime.enable');
 pass('standalone launch + trusted sandboxed internal page');
 assert.equal(await activeEval(c,'typeof require'), 'undefined');
 await click(c,'settingsBtn');await waitActive(c,'settings.html');
 await until(()=>activeEval(c,'document.querySelectorAll(".settings-nav button").length===6'),'settings navigation');
 await screenshot(c,'settings-appearance');
 assert.equal(await activeEval(c,'window.kbrowser.getChromiumVersion()'),'156.0.8078.159');
 await activeEval(c,'document.querySelector("[data-group=privacy]").click();true');
 await screenshot(c,'settings-privacy');
 assert.equal(await activeEval(c,'document.querySelector("#swAdblock").getAttribute("aria-checked")'),'true');
 await activeEval(c,'window.kbrowser.setSettings({startupMode:"restore",animatedBg:false})');
 pass('settings layout and saved controls');
 await click(c,'newTabBtn');await waitActive(c,'newtab.html');
 await nav(c,base+'/settings.html');
 await until(()=>activeEval(c,'window.normalLoaded===true'),'normal script');
 assert.equal(await activeEval(c,'typeof window.kbrowser'),'undefined');
 assert.equal(await activeEval(c,'typeof require'),'undefined');
 assert.equal(await activeEval(c,'!!window.adLoaded'),false);
 assert.equal(seen['/foo-ads/assets/test.js']||0,0);
 await until(()=>activeEval(c,'getComputedStyle(document.querySelector("#google_ads_iframe_fixture")).display==="none"'),'base cosmetic rule');
 await until(()=>activeEval(c,'getComputedStyle(document.querySelector("#dynamic-slot")).display==="none"'),'generic DOM cosmetic rule');
 assert.ok(await c.ev('window.kbrowser.getAdblockCount()')>0);
 pass('real network cancellation, ordinary content, cosmetics, external same-name page has no preload API');
 await click(c,'shield');
 await until(()=>activeEval(c,'window.adLoaded===true'),'site exception ad delivered');
 assert.ok(seen['/foo-ads/assets/test.js']>0);
 assert.equal(await activeEval(c,'getComputedStyle(document.querySelector("#google_ads_iframe_fixture")).display'),'block');
 assert.equal(await c.ev('document.querySelector("#shield").getAttribute("aria-pressed")'),'false');
 await click(c,'shield');
 await until(()=>activeEval(c,'window.normalLoaded===true&&!window.adLoaded'),'adblock restored');
 await until(()=>activeEval(c,'getComputedStyle(document.querySelector("#google_ads_iframe_fixture")).display==="none"'),'cosmetics restored');
 pass('per-site pause/resume includes filter and cosmetic reload');
 await click(c,'starBtn');await until(()=>c.ev('window.kbrowser.hasBookmark('+JSON.stringify(base+'/settings.html')+')'),'bookmark added');
 await activeEval(c,'document.querySelector("#popup").click();true');
 await waitActive(c,'/next');
 pass('popup routed to new tab and bookmark toggles');
 await activeEval(c,'document.querySelector("#download").click();true');
 await until(async()=> (await c.ev('window.kbrowser.getDownloads()')).some(d=>d.state==='completed'),'download 1');
 await activeEval(c,'document.querySelector("#download").click();true');
 await until(async()=> (await c.ev('window.kbrowser.getDownloads()')).filter(d=>d.state==='completed').length===2,'download 2');
 const downloads=await c.ev('window.kbrowser.getDownloads()');
 assert.equal(new Set(downloads.map(d=>d.path)).size,2);
 for(const d of downloads)assert.equal(fs.readFileSync(d.path,'utf8'),'test download');
 await click(c,'downloadsBtn');await waitActive(c,'downloads.html');
 assert.equal(await activeEval(c,'typeof window.kbrowser'),'object');
 await until(()=>activeEval(c,'document.querySelectorAll(".card").length===2'),'downloads rendered');
 pass('download completed + unique filenames + internal download page');
 await click(c,'historyBtn');await waitActive(c,'history.html');
 await until(async()=> (await c.ev('window.kbrowser.getHistory()')).some(d=>d.url===base+'/next'),'history recorded');
 await click(c,'bookmarksBtn');await waitActive(c,'bookmarks.html');await until(()=>activeEval(c,'document.body.innerText.includes("Fixture")'),'bookmark page');
 pass('history and bookmarks real views');
 // Revisit settings and create another profile. Preserve active-tab state in default.
 await click(c,'settingsBtn');await waitActive(c,'settings.html');
 const beforeCount=await c.ev('document.querySelectorAll("webview").length');
 const defaultState=await c.ev('window.kbrowser.listProfiles()');
 const other=await c.ev('window.kbrowser.createProfile("QA second").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(other)+')').catch(()=>{});
 c.close();await delay(600);
 c=await chrome();await ready(c);
 assert.equal((await c.ev('window.kbrowser.listProfiles()')).activeProfileId,other);
 assert.equal((await c.ev('window.kbrowser.getHistory()')).length,0);
 assert.equal((await c.ev('window.kbrowser.getBookmarks()')).length,0);
 assert.equal((await c.ev('window.kbrowser.getDownloads()')).length,0);
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(defaultState.activeProfileId)+')').catch(()=>{});
 c.close();await delay(600);
 c=await chrome();await waitActive(c,'settings.html');
 await until(()=>c.ev('document.querySelectorAll("webview").length==='+beforeCount),'restored profile tabs');
 assert.equal((await c.ev('window.kbrowser.getBookmarks()')).length,1);
 assert.equal((await c.ev('window.kbrowser.getDownloads()')).length,2);
 pass('profile isolation and selected-tab restoration after switching');
 await stop(c);
 launch('relaunch-packaged');
 c=await chrome();await waitActive(c,'settings.html');
 assert.equal(await c.ev('document.querySelectorAll("webview").length'),beforeCount);
 assert.equal((await c.ev('window.kbrowser.getBookmarks()')).length,1);
 pass('full exit/restart session restore');
 await stop(c);
 console.log('ALL SMOKE PASSED');
}catch(err){
 console.error(err.stack||err);
 if(proc){proc.kill('SIGTERM');await Promise.race([once(proc,'exit'),delay(3000)]);}
 process.exitCode=1;
}finally{server.closeAllConnections();server.close();}
