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
const port=19449;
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
 proc=spawn('cage',['--',binary,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server','--host-resolver-rules=MAP qa.test 127.0.0.1,MAP other.qa.test 127.0.0.1',...args],{env,stdio:['ignore',logHandle,logHandle]});
}
async function stop(c){
 let exited=once(proc,'exit');
 await c.ev('window.kbrowser.close();true').catch(()=>{});
 c.close();if(await Promise.race([exited.then(()=>true),delay(8000).then(()=>false)])!==true){proc.kill('SIGTERM');await exited;}
 fs.closeSync(logHandle);proc=null;
}
const seen={requests:0};
const server=http.createServer((req,res)=>{
 seen.requests++;const p=new URL(req.url,'http://localhost').pathname;
 const title=p==='/article'?'Alpha Documentation':p==='/other'?'Beta Research':'Gamma Site';
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/html');
 res.end(`<!doctype html><html><head><title>${title}</title></head><body style="background:#fafafa;color:#222"><h1>${title}</h1><p>needle one</p><div style="height:650px"></div><p>needle two</p><div style="height:650px"></div><p>NEEDLE three</p><div style="height:650px"></div><p id="mark">ordinary content</p></body></html>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://qa.test:'+server.address().port;
const click=(c,id)=>c.ev(`document.getElementById(${JSON.stringify(id)}).click();true`);
const activeUrl=c=>c.ev('document.querySelector("webview.active")?.getURL()');
const activeEval=(c,expr)=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
async function waitActive(c,suffix){await until(async()=>String(await activeUrl(c)).endsWith(suffix),'active '+suffix);}
async function nav(c,url){await c.ev(`{const inp=document.querySelector('#urlbar');inp.value=${JSON.stringify(url)};inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));true}`);await waitActive(c,new URL(url).pathname);}
async function screenshot(c,name){await delay(400);const {data}=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));}
async function ready(c){await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'newtab');await until(()=>activeEval(c,'typeof window.kbrowser==="object"'),'trusted internal bridge');}
const pass=name=>console.log('PASS',name);
const otherBase='http://other.qa.test:'+server.address().port;
const key=async(c,val,code,vk,modifiers=0)=>{await c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:val,code,windowsVirtualKeyCode:vk,modifiers});await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:val,code,windowsVirtualKeyCode:vk,modifiers});};
const guestKey=async(c,keyCode,modifiers=['control'])=>{for(const type of ['keyDown','keyUp'])await c.ev('document.querySelector("webview.active").sendInputEvent('+JSON.stringify({type,keyCode,modifiers})+').then(()=>true)');};
const guestFocus=c=>c.ev('document.querySelector("webview.active").focus();true');
const chromeFocus=c=>c.ev('document.querySelector("#urlbar").focus();true');
const findValue=(c,value)=>c.ev(`(()=>{const el=document.querySelector('#findInput');el.focus();el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
const findCount=c=>c.ev('document.querySelector("#findCount").textContent');
const zoom=c=>c.ev('document.querySelector("webview.active").getZoomFactor()');
const typeAddress=(c,v)=>c.ev(`(()=>{const el=document.querySelector('#urlbar');el.focus();el.value=${JSON.stringify(v)};el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
const suggestions=c=>c.ev('[...document.querySelectorAll("#addressResults .address-row")].map(e=>({source:e.dataset.source,url:e.dataset.url,selected:e.getAttribute("aria-selected")}))');
const internal=async(c,btn,page)=>{await click(c,btn);await waitActive(c,page);await until(()=>activeEval(c,'typeof window.kbrowser==="object"'),'trusted page');};
try{
 launch('launch-packaged');let c=await chrome();await ready(c);
 await nav(c,base+'/article');await until(()=>activeEval(c,'document.title==="Alpha Documentation"'),'article ready');
 assert.equal(await activeEval(c,'typeof window.kbrowser'),'undefined');
 await guestFocus(c);
 await guestKey(c,'F');
 await until(()=>c.ev('!document.querySelector("#findPanel").hidden'),'Ctrl+F while webview focused');
 await findValue(c,'needle');
 await until(async()=>(await findCount(c)).endsWith('/3'),'find 3 actual matches');
 const first=await findCount(c);console.log('first find',first);assert.equal(first,'1/3');
 await key(c,'Enter','Enter',13);
 await until(async()=>await findCount(c)==='2/3','Enter next');
 await key(c,'Enter','Enter',13,8);
 await until(async()=>await findCount(c)==='1/3','Shift+Enter previous');
 await screenshot(c,'find-matches');
 await findValue(c,'nonexistent phrase');
 await until(async()=>await findCount(c)==='0/0','no match');
 await findValue(c,'needle');await until(async()=>(await findCount(c)).endsWith('/3'),'new search');
 await key(c,'Escape','Escape',27);
 await until(()=>c.ev('document.querySelector("#findPanel").hidden'),'ESC close');
 await chromeFocus(c);await key(c,'f','KeyF',70,2);
 await until(()=>c.ev('!document.querySelector("#findPanel").hidden&&document.querySelector("#findInput").value===""'),'new search clears previous');
 await findValue(c,'needle');await until(async()=>(await findCount(c)).endsWith('/3'),'find before guest Escape');
 await guestFocus(c);await guestKey(c,'Escape',[]);await until(()=>c.ev('document.querySelector("#findPanel").hidden'),'ESC from focused guest closes find');
 await guestFocus(c);await guestKey(c,'F');await until(()=>c.ev('!document.querySelector("#findPanel").hidden'),'reopen find');
 await findValue(c,'needle');await until(async()=>(await findCount(c)).endsWith('/3'),'find before site menu');
 await click(c,'siteDarkBtn');await until(()=>c.ev('!document.querySelector("#tabPopup").hidden&&document.querySelector("#findPanel").hidden'),'site menu replaces find panel');
 await c.ev('closePopup();true');
 await guestFocus(c);await guestKey(c,'F');await until(()=>c.ev('!document.querySelector("#findPanel").hidden'),'reopen find before tab switch');
 await findValue(c,'needle');await until(async()=>(await findCount(c)).endsWith('/3'),'find before tab switch');
 await internal(c,'newTabBtn','newtab.html');
 assert.equal(await c.ev('document.querySelector("#findPanel").hidden'),true);
 await c.ev('switchTab(tabs.find(t=>getTabUrl(t).includes("/article")).id);true');await waitActive(c,'/article');
 assert.equal(await c.ev('document.querySelector("#findPanel").hidden'),true);
 pass('native Ctrl+F actual 3 matches, Enter/Shift+Enter, no-match, Escape, exclusive menus and per-tab cleanup');
 // Zoom on real focused guest and independent profile/host.
 await guestFocus(c);
 await guestKey(c,'=');
 await until(async()=>Math.abs(await zoom(c)-1.1)<.01,'Ctrl+plus actual guest zoom');
 await guestKey(c,'=');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'second zoom');
 await guestKey(c,'-');await until(async()=>Math.abs(await zoom(c)-1.1)<.01,'Ctrl minus');
 await guestKey(c,'=');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'restore second zoom');
 await c.ev('document.querySelector("#pageZoomBtn").click();true');
 await until(()=>c.ev('!document.querySelector("#zoomPanel").hidden&&document.querySelector("#zoomValue").textContent==="125%"'),'zoom badge popup');
 await screenshot(c,'zoom-popup');
 await c.ev('document.querySelector("#zoomOut").click();true');
 await until(async()=>Math.abs(await zoom(c)-1.1)<.01,'zoom UI decrease');
 await c.ev('document.querySelector("#zoomIn").click();true');
 await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'zoom UI increase');
 await nav(c,base+'/other');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'same site zoom retained');
 await nav(c,otherBase+'/other');await until(async()=>Math.abs(await zoom(c)-1)<.01,'different hostname default');
 await nav(c,base+'/article');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'return zoom persisted');
 // UI scale separate from page zoom. Internal pages ignore page-zoom shortcuts.
 await internal(c,'settingsBtn','settings.html');
 await guestFocus(c);await guestKey(c,'F');await until(()=>c.ev('!document.querySelector("#findPanel").hidden'),'internal find opens');
 await findValue(c,'100 Browser');await until(async()=>Number((await findCount(c)).split('/')[1])>0,'internal find actual text');
 await key(c,'Escape','Escape',27);await until(()=>c.ev('document.querySelector("#findPanel").hidden'),'internal find closes');
 await activeEval(c,'window.kbrowser.setSettings({uiScale:1.1,startupMode:"restore"})');
 await until(async()=>Math.abs(await zoom(c)-1.1)<.01,'internal UI zoom scale');
 assert.equal(await c.ev('document.querySelector("#pageZoomBtn").hidden'),true);
 await chromeFocus(c);await key(c,'0','Digit0',48,2);
 assert.ok(Math.abs((await activeEval(c,'window.kbrowser.getSettings()')).uiScale-1.1)<.01);
 await c.ev('switchTab(tabs.find(t=>getTabUrl(t).includes("/article")).id);true');await waitActive(c,'/article');
 await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'external zoom unaffected by ui scale');
 await guestFocus(c);await guestKey(c,'0');await until(async()=>Math.abs(await zoom(c)-1)<.01,'reset Ctrl+0');
 await guestFocus(c);await guestKey(c,'=');await guestKey(c,'=');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'set zoom for persistence');
 pass('Ctrl zoom, popup buttons, exact-host navigation, independent UI zoom, reset');
 // Local suggestions: history/title/bookmark, no network until navigation.
 await click(c,'starBtn');await until(()=>c.ev('window.kbrowser.hasBookmark('+JSON.stringify(base+'/article')+')'),'bookmark fixture');
 await internal(c,'newTabBtn','newtab.html');
 const requests=seen.requests;
 await typeAddress(c,'Alpha');
 await until(async()=> (await suggestions(c)).some(r=>r.source==='bookmark'&&r.url===base+'/article'),'local Alpha bookmark');
 assert.equal(seen.requests,requests);await screenshot(c,'address-suggestions');
 await key(c,'ArrowDown','ArrowDown',40);
 await until(async()=> (await suggestions(c)).some(r=>r.source==='bookmark'&&r.selected==='true'),'keyboard suggestion');
 await key(c,'Enter','Enter',13);await waitActive(c,'/article');
 await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'bookmark click preserves site zoom');
 await internal(c,'newTabBtn','newtab.html');
 await typeAddress(c,'Beta Research');
 await until(async()=>(await suggestions(c)).some(r=>r.source==='history'&&r.url===base+'/other'),'local history');
 await c.ev('document.querySelector("#addressResults [data-source=history]").click();true');
 await waitActive(c,'/other');
 pass('address suggestions from local history and bookmark, keyboard and mouse, no request while typing');
 // Disable suggestions using real settings control, then clear history preserving bookmark.
 await internal(c,'settingsBtn','settings.html');await activeEval(c,'document.querySelector("[data-group=navigation]").click();document.querySelector("[data-key=addressSuggestions]").click();true');
 await until(async()=> (await activeEval(c,'window.kbrowser.getSettings()')).addressSuggestions===false,'suggestions disabled');
 await internal(c,'newTabBtn','newtab.html');await typeAddress(c,'Alpha');await delay(300);
 assert.equal(await c.ev('document.querySelector("#addressPanel").hidden'),true);
 assert.deepEqual(await c.ev('window.kbrowser.addressSuggestions("Alpha")'),[]);
 await c.ev('window.kbrowser.setSettings({addressSuggestions:true})');
 await c.ev('window.kbrowser.clearHistory()');
 await typeAddress(c,'Beta Research');await delay(400);assert.equal((await suggestions(c)).some(r=>r.source==='history'),false);
 await typeAddress(c,'Alpha');await until(async()=>(await suggestions(c)).some(r=>r.source==='bookmark'),'bookmark retained after history clear');
 pass('explicit settings disable and clear-history semantics, bookmarks retained');
 // Real licensed glyph in four actual browser visuals.
 await internal(c,'settingsBtn','settings.html');await activeEval(c,'document.querySelector("[data-group=appearance]").click();true');
 for(const style of ['glass','minimal','retro','winter']){
   await c.ev('window.kbrowser.setSettings({appearanceStyle:'+JSON.stringify(style)+'})');
   await until(()=>activeEval(c,'document.documentElement.dataset.appearance==='+JSON.stringify(style)),'style '+style);
   const glyph=await activeEval(c,`(()=>{const e=document.querySelector(".fa-palette"),r=e.getBoundingClientRect();return {family:getComputedStyle(e).fontFamily,code:e.textContent.codePointAt(0),w:r.width,h:r.height,loaded:document.fonts.check('900 15px "100Browser Font Awesome"',e.textContent)}})()`);
   assert.equal(glyph.code,0xf53f);assert.ok(glyph.loaded&&glyph.family.includes('100Browser Font Awesome')&&glyph.w>=18&&glyph.h>=18);
   await screenshot(c,'appearance-'+style);
 }
 pass('actual licensed Font Awesome glyph loads and aligns in all four styles');
 // Fresh profile gets neither previous search history nor the previous exact-site zoom.
 const owner=(await c.ev('window.kbrowser.listProfiles()')).activeProfileId;
 const other=await c.ev('window.kbrowser.createProfile("QA profile").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(other)+')').catch(()=>{});c.close();await delay(650);
 c=await chrome();await ready(c);assert.deepEqual(await c.ev('window.kbrowser.addressSuggestions("Alpha")'),[]);
 await nav(c,base+'/article');await until(async()=>Math.abs(await zoom(c)-1)<.01,'new profile default zoom');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(owner)+')').catch(()=>{});c.close();await delay(650);
 c=await chrome();await until(async()=> (await c.ev('window.kbrowser.listProfiles()')).activeProfileId===owner,'owner restored');
 assert.ok((await c.ev('window.kbrowser.addressSuggestions("Alpha")')).some(r=>r.source==='bookmark'));
 await nav(c,base+'/article');await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'owner zoom restored');
 await stop(c);launch('relaunch-packaged');c=await chrome();await waitActive(c,'/article');
 await until(async()=>Math.abs(await zoom(c)-1.25)<.01,'restart zoom persistence');
 assert.ok((await c.ev('window.kbrowser.addressSuggestions("Alpha")')).some(r=>r.source==='bookmark'));
 pass('site zoom, bookmarks suggestions and profile isolation survive full exit/restart');
 await stop(c);console.log('ALL 1.4 BROWSING SMOKE PASSED');
}catch(err){console.error(err.stack||err);if(proc){proc.kill('SIGTERM');await Promise.race([once(proc,'exit'),delay(3000)]);}process.exitCode=1;}
finally{server.closeAllConnections();server.close();}
