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
const port=Number(process.env.CLASSIC_QA_PORT||19453);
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
 res.end(`<!doctype html><html><head><title>${title}</title></head><body style="background:#fafafa;color:#222"><div id="patch" style="height:70px;background:#167c8a;margin:-8px -8px 0"></div><h1>${title}</h1><p>needle one</p><div style="height:650px"></div><p>needle two</p><div style="height:650px"></div><p>NEEDLE three</p><div style="height:650px"></div><p id="mark">ordinary content</p></body></html>`);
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
const select=async(c,id)=>{await activeEval(c,'document.querySelector("[data-appearance-choice='+id+']").click();true');await until(()=>c.ev('document.documentElement.dataset.appearance==='+JSON.stringify(id)),'host '+id);await until(()=>activeEval(c,'document.documentElement.dataset.appearance==='+JSON.stringify(id)),'settings '+id);};
const palette=async(c,id)=>{await activeEval(c,'document.querySelector("[data-choice=classicPalette] [data-value='+id+']").click();true');await until(()=>c.ev('document.documentElement.dataset.classicPalette==='+JSON.stringify(id)),'palette '+id);};
const settings=()=>c.ev('window.kbrowser.getSettings()');
let c=null;
const savedKeys=['theme','bgStyle','animatedBg','newtabLayout','quickLinkStyle','quickLinks','showClock','showGreeting','snowfall','garland'];
const subset=s=>Object.fromEntries(savedKeys.map(k=>[k,s[k]]));
const menu=async()=>{await click(c,'classicMenuBtn');await until(()=>c.ev('!document.getElementById("classicMenu").hidden'),'classic menu');};
const menuAction=async(sel)=>{await menu();await c.ev('document.querySelector("#classicMenu '+sel+'").click();true');};
const measure=()=>c.ev(`(()=>{const q=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),cs=getComputedStyle(e);return [r.x,r.y,r.width,r.height,cs.backgroundColor]};return {strip:q(".tabstrip"),active:q(".tab.active"),navbar:q(".navbar"),url:q(".urlwrap"),guest:q("webview.active"),dpr:devicePixelRatio}})()`);
try {
 launch('launch-classic'); c=await chrome();await ready(c);
 await c.ev('window.kbrowser.setSettings({theme:"ocean",bgStyle:"grid",animatedBg:true,newtabLayout:"left",quickLinkStyle:"pills",showClock:true,showGreeting:true,snowfall:true,garland:true})');
 const saved=subset(await settings()); console.log('PRESERVED',JSON.stringify(saved));
 await internal(c,'settingsBtn','settings.html');await until(()=>activeEval(c,'document.querySelectorAll("[data-appearance-choice]").length===5'),'5 styles');
 await select(c,'chrome-classic');await palette(c,'light');
 assert.equal(await activeEval(c,'document.getElementById("classicOptions").hidden'),false);
 assert.deepEqual(subset(await settings()),saved);
 await screenshot(c,'classic-settings-light');
 await internal(c,'newTabBtn','newtab.html');
 await until(()=>activeEval(c,'document.documentElement.dataset.classicNtp==="true"'),'classic home default');
 assert.equal(await activeEval(c,'document.querySelector(".bg-page").dataset.scene'), 'solid');
 assert.equal(await activeEval(c,'document.querySelector(".bg-page").getAnimations({subtree:true}).length'),0);
 assert.equal(await activeEval(c,'getComputedStyle(document.querySelector(".clock")).display').catch(()=>activeEval(c,'document.getElementById("clock").style.display')),'none');
 assert.equal(await activeEval(c,'document.querySelectorAll(".quick .chip").length'),saved.quickLinks.length+1);
 await delay(450);const m=await measure();console.log('LIGHT',JSON.stringify(m));
 assert.ok(Math.abs(m.strip[3]-40)<=1&&Math.abs(m.navbar[3]-47)<=1&&Math.abs(m.url[3]-34)<=1);
 assert.ok(m.guest[1]>=86&&m.guest[1]<=88);
 assert.ok(Math.abs(m.active[3]-34)<1&&m.active[2]>225);
 await screenshot(c,'classic-newtab-light');
 await activeEval(c,'document.querySelector(".chip.add").click();true');
 assert.equal(await activeEval(c,'getComputedStyle(document.getElementById("linkModal")).display==="none"'),false);
 await activeEval(c,'document.getElementById("linkCancel").click();true');
 pass('classic true chrome geometry, real NTP and shortcut links unchanged');
 await menu();await screenshot(c,'classic-menu-light');await key(c,'ArrowDown','ArrowDown',40);await key(c,'Escape','Escape',27);assert.equal(await c.ev('document.getElementById("classicMenu").hidden'),true);
 await menuAction('[data-target=historyBtn]');await waitActive(c,'history.html');
 await screenshot(c,'classic-history-light');await menuAction('[data-target=settingsBtn]');await waitActive(c,'settings.html');await until(()=>activeEval(c,'document.querySelector("[data-choice=classicPalette]")'),'settings ready');
 await palette(c,'dark');await screenshot(c,'classic-settings-dark');
 await internal(c,'newTabBtn','newtab.html');await until(()=>activeEval(c,'document.documentElement.dataset.classicPalette==="dark"'),'dark NTP');await screenshot(c,'classic-newtab-dark');
 await nav(c,base+'/article');await until(()=>activeEval(c,'document.title==="Alpha Documentation"'),'site ready');assert.equal(await activeEval(c,'typeof window.kbrowser'),'undefined');
 const leak=[];
 // Same unchanged visible external guest at two UI scales, three saved styles.
 for(const scale of [1,1.25]){
   await c.ev('window.kbrowser.setSettings({uiScale:'+scale+'})');
   await until(async()=>Math.abs(await c.ev('devicePixelRatio')-scale)<.015,'pixel scale '+scale);
   for(const [style,mode,tag] of [['chrome-classic','dark','dark'],['chrome-classic','light','light'],['glass','light','glass']]){
     await c.ev('window.kbrowser.setSettings('+JSON.stringify({appearanceStyle:style,classicPalette:mode})+')');
     await until(()=>c.ev('document.documentElement.dataset.appearance==='+JSON.stringify(style)+'&&document.documentElement.dataset.classicPalette==='+JSON.stringify(mode)),'pixel state '+tag);
     await delay(500);
     const name='site-isolation-'+scale+'-'+tag; await screenshot(c,name);
     leak.push({name,scale,tag,...await measure()});
   }
 }
 fs.writeFileSync(path.join(output,'isolation.json'),JSON.stringify(leak,null,2));
 await c.ev('window.kbrowser.setSettings({uiScale:1,appearanceStyle:"chrome-classic",classicPalette:"dark"})');
 await until(()=>c.ev('document.documentElement.dataset.appearance==="chrome-classic"&&document.documentElement.dataset.classicPalette==="dark"&&devicePixelRatio===1'),'return dark');
 await screenshot(c,'classic-site-dark');await menuAction('[data-action=find]');await until(()=>c.ev('!document.getElementById("findPanel").hidden'),'find panel');await findValue(c,'needle');await until(async()=>String(await findCount(c)).endsWith('/3'),'actual 3 matches');await screenshot(c,'classic-find-dark');await key(c,'Escape','Escape',27);
 await click(c,'siteDarkBtn');await until(()=>c.ev('!document.getElementById("tabPopup").hidden'),'site theme menu');await screenshot(c,'classic-site-theme-dark');await c.ev('closePopup();true');
 const active=await c.ev('activeId');await c.ev('document.querySelector(".tab.active").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:220,clientY:25}));true');
 await until(()=>c.ev('!document.getElementById("tabPopup").hidden'),'tab contextual menu');await screenshot(c,'classic-tab-menu-dark');
 await c.ev('document.querySelector("#tabPopup .tab-menu-item").click();true');assert.equal(await c.ev('document.querySelector(".tab.active").classList.contains("pinned")'),true);
 await guestFocus(c);await guestKey(c,'=');await until(async()=>Math.abs(await zoom(c)-1.1)<.01,'page zoom');await guestKey(c,'0');
 await menuAction('[data-target=settingsBtn]');await waitActive(c,'settings.html');await palette(c,'light');
 const geometry=[];
 for(const scale of [1.25,.8,1]){
   await c.ev('window.kbrowser.setSettings({uiScale:'+scale+'})'); await until(async()=>Math.abs(await c.ev('devicePixelRatio')-scale)<.015,'scale '+scale);await delay(450);
   const g=await measure();geometry.push({scale,...g});await screenshot(c,'classic-scale-'+scale);
   assert.ok(g.guest[1]>80&&g.guest[1]<100&&g.guest[3]>100);
 }
 console.log('DPI',JSON.stringify(geometry));
 pass('overflow actions, keyboard, external site isolation, find, site theme, tab menu/pin and independent page zoom; UI 125%/80%/100%');
 await activeEval(c,'document.getElementById("swClassicNewtab").click();true');await until(async()=>(await settings()).classicNewtab===false,'override off');
 await internal(c,'newTabBtn','newtab.html');await until(()=>activeEval(c,'document.documentElement.dataset.classicNtp==="false"'),'saved NTP restored');assert.equal(await activeEval(c,'document.querySelector(".bg-page").dataset.scene'),'grid');assert.deepEqual(subset(await settings()),saved);await screenshot(c,'classic-custom-home');
 await menuAction('[data-target=settingsBtn]');await waitActive(c,'settings.html');await until(()=>activeEval(c,'document.querySelector("[data-appearance-choice]")'),'style picker');
 for(const k of ['glass','minimal','retro','winter']){await select(c,k);assert.equal(await c.ev('getComputedStyle(document.getElementById("classicMenuBtn")).display'),'none');assert.equal(await activeEval(c,'document.getElementById("classicOptions").hidden'),true);await screenshot(c,'restore-'+k);}
 await select(c,'chrome-classic');
 await palette(c,'theme');assert.equal(await activeEval(c,'document.documentElement.dataset.theme'),saved.theme);
 await activeEval(c,'document.querySelector("[data-choice=classicPalette] [data-value=auto]").click();true');
 await until(()=>c.ev('document.documentElement.dataset.classicPaletteMode==="auto"&&document.documentElement.dataset.classicPalette===(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light")'),'auto system palette');
 await palette(c,'dark');await activeEval(c,'document.getElementById("swClassicNewtab").click();true');await until(async()=>(await settings()).classicNewtab,'override on');
 await c.ev('window.kbrowser.setSettings({startupMode:"home"})');assert.deepEqual(subset(await settings()),saved);
 await stop(c);c=null;launch('restart');c=await chrome();await ready(c);
 await until(()=>c.ev('document.documentElement.dataset.appearance==="chrome-classic"&&document.documentElement.dataset.classicPalette==="dark"'),'restart persisted');assert.deepEqual(subset(await settings()),saved);assert.equal((await settings()).classicNewtab,true);
 await screenshot(c,'classic-restart-dark');pass('all four original styles selectable, exact saved theme and shortcuts preserved, restart persists independently');
 await stop(c);c=null;
 console.log('CHROME CLASSIC PACKAGED SMOKE PASS');
}catch(e){console.error(e.stack);if(c){try{await screenshot(c,'failure');}catch(_){}}process.exitCode=1;}
finally{if(proc){proc.kill('SIGTERM');await once(proc,'exit').catch(()=>{});}server.closeAllConnections();server.close();}
