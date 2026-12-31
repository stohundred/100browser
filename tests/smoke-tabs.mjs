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
const favicon=fs.readFileSync(path.join(path.dirname(binary),'resources/app/assets/100browser.png'));
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;seen[p]=(seen[p]||0)+1;
 res.setHeader('Cache-Control','no-store');
 if(p==='/favicon.png'){res.setHeader('Content-Type','image/png');res.end(favicon);return;}
 if(p==='/normal.js'||p==='/foo-ads/assets/test.js'){res.setHeader('Content-Type','text/javascript');res.end(p==='/normal.js'?'window.normalLoaded=true':'window.adLoaded=true');return;}
 if(p==='/download'){res.setHeader('Content-Disposition','attachment; filename="fixture.txt"');res.end('test download');return;}
 res.setHeader('Content-Type','text/html');
 res.end(`<!doctype html><title>Fixture ${p}</title><link rel="icon" type="image/png" href="/favicon.png"><p id="normal">normal site</p><div data-ad-id="test" id="google_ads_iframe_fixture">static ad</div><div class="ad-slot" id="dynamic-slot">dynamic ad</div><a id="popup" href="/next" target="_blank">popup</a><a id="download" href="/download">download</a><script src="/normal.js"></script><script src="/foo-ads/assets/test.js"></script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://qa.test:'+server.address().port;
const click=(c,id)=>c.ev(`document.getElementById(${JSON.stringify(id)}).click();true`);
const activeUrl=c=>c.ev('document.querySelector("webview.active")?.getURL()');
const activeEval=(c,expr)=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
async function waitActive(c,suffix){await until(async()=>String(await activeUrl(c)).endsWith(suffix),'active '+suffix);}
async function nav(c,url){await c.ev(`(()=>{const inp=document.querySelector('#urlbar');inp.value=${JSON.stringify(url)};inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()`);await waitActive(c,new URL(url).pathname);}
async function screenshot(c,name){await delay(400);const {data}=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));}
async function ready(c){await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'newtab');await until(()=>activeEval(c,'typeof window.kbrowser==="object"'),'trusted internal bridge');}
const pass=name=>console.log('PASS',name);

// Test 1.2 using only genuine UI host/guest, no personal profile.
try{
 launch('launch-tabs');
 let c=await chrome();await ready(c);
 // Seed a non-pinned real page; prove favicon paint and guest webview mute via menu.
 await nav(c,base+'/first');
 await until(()=>c.ev('!!document.querySelector(".tab.active .tab-favicon img")'),'site favicon displayed');
 assert.ok(seen['/favicon.png']>=1);
 const firstContents=await c.ev('document.querySelector("webview.active").getWebContentsId()');
 await click(c,'newTabBtn');await waitActive(c,'newtab.html');
 await nav(c,base+'/second');
 await c.ev('document.querySelector(".tab.active").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:210,clientY:27}));true');
 await until(()=>c.ev('!document.querySelector("#tabPopup").hidden'),'tab menu');
 await c.ev('document.querySelector("#tabPopup .tab-menu-item").click();true');
 assert.equal(await c.ev('document.querySelector("#tabItems .tab:first-child").classList.contains("pinned")'),true);
 assert.ok((await activeUrl(c)).endsWith('/second'));
 await c.ev('document.querySelector(".tab.active").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:30,clientY:25}));true');
 await c.ev('document.querySelectorAll("#tabPopup .tab-menu-item")[1].click();true');
 assert.equal(await c.ev('document.querySelector("webview.active").isAudioMuted()'),true);
 assert.equal(await c.ev('document.querySelector(".tab.active .tab-audio").hidden'),false);
 await screenshot(c,'pinned-mute');
 pass('same-origin favicon, pinned order and true guest audio mute');
 // Close and reopen through the list, preserving pinned+mute state.
 await c.ev('document.querySelector(".tab.active").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:30,clientY:25}));true');
 await c.ev('document.querySelectorAll("#tabPopup .tab-menu-item")[3].click();true');
 await until(async()=> (await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length===1,'recent record');
 await click(c,'recentTabsBtn');
 await until(()=>c.ev('document.querySelectorAll(".recent-row").length===1'),'recent menu row');
 await screenshot(c,'recent-menu');
 assert.match(await c.ev('document.querySelector(".recent-row").innerText'),/Fixture \/second/);
 await c.ev('document.querySelector(".recent-row").click();true');await waitActive(c,'/second');
 await until(()=>c.ev('document.querySelector("webview.active").isAudioMuted()'),'mute retained after reopen');
 assert.equal(await c.ev('document.querySelector(".tab.active").classList.contains("pinned")'),true);
 assert.equal((await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length,0);
 // Leave another recently closed entry to verify persisted and scoped history later.
 await c.ev('document.querySelector(".tab:not(.pinned) .tab-close").click();true');
 await until(async()=> (await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length===1,'recent second record');
 pass('recently closed menu reopens exact pinned muted tab');
 await click(c,'settingsBtn');await waitActive(c,'settings.html');
 await until(()=>activeEval(c,'document.querySelectorAll("[data-appearance-choice]").length===4'),'style cards');
 const geometry=[];
 for(const id of ['glass','minimal','retro','winter']){
   await activeEval(c,'document.querySelector("[data-appearance-choice='+id+']").click();true');
   await until(()=>c.ev('document.documentElement.dataset.appearance==='+JSON.stringify(id)),'appearance '+id);
   await until(()=>activeEval(c,'document.documentElement.dataset.appearance==='+JSON.stringify(id)),'settings appearance '+id);
   await delay(220);
   geometry.push(await c.ev('({strip:getComputedStyle(tabstrip).height,bar:getComputedStyle(document.querySelector(".navbar")).height,address:getComputedStyle(document.querySelector(".urlwrap")).borderRadius,tab:getComputedStyle(document.querySelector(".tab.active")).borderRadius,view:getComputedStyle(document.querySelector(".viewport")).top})'));
   await screenshot(c,'style-'+id);
 }
 assert.equal(new Set(geometry.map(g=>g.strip+'|'+g.address+'|'+g.tab)).size,4);
 for(const g of geometry)assert.equal(parseFloat(g.view),parseFloat(g.strip)+parseFloat(g.bar));
 console.log('Style geometry',JSON.stringify(geometry));
 assert.ok(await activeEval(c,'document.fonts.ready.then(()=>[...document.fonts].some(f=>f.family==="Inter"&&f.status==="loaded"))'));
 assert.ok(await activeEval(c,'document.fonts.check("500 14px Inter","Привет Україна")'));
 pass('four actual visual presets and measured viewport alignment; bundled Cyrillic Inter loaded');
 await activeEval(c,'document.querySelector("[data-id=arctic]").click();true');
 await activeEval(c,'document.querySelector("[data-background-choice=winter]").click();true');
 await activeEval(c,'document.querySelector("[data-group=newtab]").click();true');
 await activeEval(c,'document.querySelector("[data-choice=newtabLayout] [data-value=left]").click();true');
 await activeEval(c,'document.querySelector("[data-choice=quickLinkStyle] [data-value=tiles]").click();true');
 await activeEval(c,'document.querySelector("#swSnowfall").click();true');
 await activeEval(c,'document.querySelector("#swGarland").click();true');
 await until(async()=> {
   const settings=await c.ev('window.kbrowser.getSettings()');return settings.bgStyle==='winter'&&settings.quickLinkStyle==='tiles'&&settings.snowfall&&settings.garland&&settings.newtabLayout==='left';
 },'newtab options persisted');
 await click(c,'newTabBtn');await waitActive(c,'newtab.html');
 await until(()=>activeEval(c,'document.documentElement.dataset.quickLinkStyle==="tiles"&&document.documentElement.dataset.snow==="true"'),'new tab options loaded');
 assert.equal(await activeEval(c,'getComputedStyle(document.querySelector("#snowLayer")).display'),'block');
 assert.equal(await activeEval(c,'getComputedStyle(document.querySelector("#garlandLayer")).display'),'block');
 assert.equal(await activeEval(c,'document.documentElement.dataset.newtabLayout'),'left');
 await screenshot(c,'winter-decor');
 // Choose from the live new-tab panel rather than settings.
 await activeEval(c,'document.querySelector("#customizeBtn").click();true');
 await activeEval(c,'const s=document.querySelector("#quickBackground");s.value="starfield";s.dispatchEvent(new Event("change",{bubbles:true}));true');
 await until(()=>activeEval(c,'document.documentElement.dataset.bg==="starfield"'),'newtab customize live');
 await activeEval(c,'document.querySelector("#closeCustomize").click();true');
 await activeEval(c,'window.kbrowser.setSettings({animatedBg:false,reduceMotion:true,startupMode:"home"})');
 await until(()=>activeEval(c,'document.documentElement.classList.contains("reduce-motion")'),'reduced motion');
 assert.equal(await activeEval(c,'getComputedStyle(document.querySelector("#snowLayer")).animationName'),'none');
 assert.equal(await activeEval(c,'document.querySelector(".bg-page").dataset.scene'),'starfield');
 assert.equal(await activeEval(c,'document.querySelector(".bg-page").getAnimations({subtree:true}).length'),0);
 await screenshot(c,'starfield-static');
 // A hidden internal tab should stop its particles/decor, without changing guest data.
 await click(c,'settingsBtn');await waitActive(c,'settings.html');
 await until(()=>c.ev('tabs.find(t=>getTabUrl(t)===HOME).webview.executeJavaScript("document.documentElement.classList.contains(\'tab-hidden\')")'),'hidden internal animation pause');
 await c.ev('switchTab(tabs.find(t=>getTabUrl(t)===HOME).id);true');
 await waitActive(c,'newtab.html');
 pass('winter decor, tiled links, layout, direct customization and static/motion behavior');
 // Profile isolation for pinned/recent state and visuals.
 const original=(await c.ev('window.kbrowser.listProfiles()')).activeProfileId;
 const other=await c.ev('window.kbrowser.createProfile("QA isolated").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(other)+')').catch(()=>{});c.close();await delay(600);
 c=await chrome();await ready(c);
 assert.equal(await c.ev('document.querySelectorAll(".tab.pinned").length'),0);
 assert.equal((await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length,0);
 assert.equal((await c.ev('window.kbrowser.getSettings()')).appearanceStyle,'glass');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(original)+')').catch(()=>{});c.close();await delay(600);
 c=await chrome();await waitActive(c,'newtab.html');
 assert.equal(await c.ev('document.querySelectorAll(".tab.pinned").length'),1);
 assert.equal((await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length,1);
 assert.equal((await c.ev('window.kbrowser.getSettings()')).appearanceStyle,'winter');
 pass('pin/recent/style scope follows the selected profile');
 await stop(c);
 launch('relaunch-tabs');
 c=await chrome();await waitActive(c,'newtab.html');
 await until(()=>c.ev('document.querySelectorAll(".tab.pinned").length===1'),'pinned restored on Home startup');
 assert.equal(await c.ev('document.querySelectorAll("webview").length'),2);
 await until(()=>c.ev('tabs.find(t=>t.pinned).webview.isAudioMuted()'),'pinned audio mute restored');
 assert.equal((await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length,1);
 assert.equal((await c.ev('window.kbrowser.getSettings()')).bgStyle,'starfield');
 // Trigger real keyboard chord on host CDP, through Electron before-input-event.
 await c.ev("document.getElementById('urlbar').focus();true");await delay(100);
 await c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'T',code:'KeyT',windowsVirtualKeyCode:84,modifiers:10});
 await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'T',code:'KeyT',windowsVirtualKeyCode:84,modifiers:10});
 await until(async()=> (await c.ev('window.kbrowser.recentTabs(activeProfileId)')).length===0,'Ctrl+Shift+T uses persisted recently closed');
 await waitActive(c,'/first');
 pass('restart restores pinned tabs even Home startup, mute, style, and Ctrl+Shift+T persisted history');
 await stop(c);console.log('ALL 1.2 SMOKE PASSED');
}catch(err){
 console.error(err.stack||err);
 if(proc){proc.kill('SIGTERM');await Promise.race([once(proc,'exit'),delay(3000)]);}
 process.exitCode=1;
}finally{server.closeAllConnections();server.close();}
