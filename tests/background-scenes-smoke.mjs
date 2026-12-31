import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const [binary,source,output]=process.argv.slice(2);
if(!binary||!source||!output)throw Error('node tests/background-scenes-smoke.mjs ELECTRON_EXECUTABLE APP_SOURCE FRESH_OUTPUT');
fs.mkdirSync(output,{recursive:true});
const profile=path.join(output,'profile'),runtime=path.join(output,'runtime');
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(runtime,{recursive:true,mode:0o700});
const port=19438,ids=['aurora','mesh','grid','particles','waves','solid','winter','starfield','liquid','dawn','dots','ribbons'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,name,timeout=15000)=>{let last;const end=Date.now()+timeout;while(Date.now()<end){try{let v=await fn();if(v)return v;}catch(e){last=e;}await delay(100);}throw Error('timed out '+name+' '+(last?.message||''));};
async function connect(url){const ws=new WebSocket(url);await once(ws,'open');let id=0;const pending=new Map();ws.addEventListener('message',({data})=>{const j=JSON.parse(data);if(j.id){const m=pending.get(j.id);if(m){pending.delete(j.id);j.error?m[1](Error(JSON.stringify(j.error))):m[0](j.result);}}});const send=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,[resolve,reject]);ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('CDP timeout '+method));},9000).unref();});
return {send,ev:async expression=>{let a=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(a.exceptionDetails)throw Error(JSON.stringify(a.exceptionDetails));return a.result.value;},close:()=>ws.close()};}
const targets=async()=>(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
const getHost=async()=>connect((await until(async()=>(await targets()).find(x=>x.type==='page'&&x.url.endsWith('/index.html')),'host')).webSocketDebuggerUrl);
const env={...process.env,XDG_RUNTIME_DIR:runtime,WLR_BACKENDS:'headless',WLR_RENDERER:'pixman',WLR_HEADLESS_OUTPUTS:'1',WLR_LIBINPUT_NO_DEVICES:'1',WLR_NO_HARDWARE_CURSORS:'1',LIBGL_ALWAYS_SOFTWARE:'1',__GLX_VENDOR_LIBRARY_NAME:'mesa',BROWSER_TEST_PROFILE:profile};
delete env.DISPLAY;delete env.WAYLAND_DISPLAY;
const fd=fs.openSync(path.join(output,'browser.log'),'w');
const proc=spawn('cage',['--',binary,source,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server'],{env,stdio:['ignore',fd,fd]});
const server=http.createServer((req,res)=>{
  res.setHeader('content-type','text/html; charset=utf-8');res.end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Background isolation fixture</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#24ad6c}body{display:flex}.left{width:50%;background:#24ad6c}.right{width:50%;background:#cb397d}.mid{position:absolute;left:40%;top:40%;width:20%;height:20%;background:#167bd0}</style><div class=left></div><div class=right></div><div class=mid></div>');
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
let c;
const activeUrl=()=>c.ev('document.querySelector("webview.active")?.getURL()');
const active=expr=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
const waitUrl=suffix=>until(async()=>String(await activeUrl()).endsWith(suffix),'active '+suffix);
const set=async(s)=>{await c.ev('window.kbrowser.setSettings('+JSON.stringify(s)+')');};
const shot=async(name)=>{await delay(100);const {data}=await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));};
const clip=async()=>c.ev('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,dpr:devicePixelRatio};})()');
const goNew=async()=>{await c.ev('switchTab(tabs.find(t=>getTabUrl(t)===HOME).id);true');await waitUrl('/newtab.html');};
const scene=sel=>active('(()=>{const root=document.querySelector('+JSON.stringify(sel)+');return root&&({id:root.dataset.scene,markup:root.innerHTML.replace(/scene\\d+-/g,"scene-"),layers:root.querySelectorAll(".bg-layer").length,canvases:root.querySelectorAll("canvas").length,active:[...root.querySelectorAll(".bg-motion")].filter(e=>getComputedStyle(e).animationName!=="none").length,animations:root.getAnimations({subtree:true}).map(a=>({time:a.currentTime,name:a.animationName,state:a.playState})),rect:root.getBoundingClientRect().toJSON()})})()');
const get=(sel)=>until(()=>scene(sel),'scene '+sel);
const nav=async(url)=>{await c.ev(`(()=>{const inp=document.querySelector('#urlbar');inp.value=${JSON.stringify(url)};inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()`);await waitUrl('/fixture');};
const checks={};
try{
  c=await getHost();await waitUrl('/newtab.html');
  await set({theme:'violet-mint',showGreeting:false,showClock:false,animatedBg:true,reduceMotion:false,uiScale:1,snowfall:false,garland:false,websiteDark:false});
  await until(()=>active('document.documentElement.dataset.theme==="violet-mint"'),'theme');
  const artworks={};
  for(const id of ids){
    await set({bgStyle:id,animatedBg:true,reduceMotion:false});
    await until(async()=>{let v=await scene('.bg-page');return v?.id===id&&v.active===(id==='solid'?0:v.animations.length)&& (id==='solid'||v.active>0)},'animated '+id);
    const before=await get('.bg-page');await delay(400);const after=await get('.bg-page');
    assert.equal(after.canvases,0);assert.ok(after.layers<=3 && after.layers>0);
    if(id!=='solid')assert.ok(after.animations.some((a,i)=>a.time>before.animations[i]?.time),id+' active motion');
    await set({animatedBg:false});await until(async()=>(await scene('.bg-page'))?.active===0,'static '+id);
    const frozen=await get('.bg-page');assert.equal(frozen.id,id);assert.equal(frozen.markup,after.markup);
    artworks[id]=frozen.markup;checks[id]={layers:frozen.layers,motions:after.active};
    await shot('newtab-'+id);
    console.log('PASS real newtab',id,checks[id]);
  }
  assert.equal(new Set(Object.values(artworks)).size,12);
  // Real settings screen and same scene markup, not a flat approximated swatch.
  await c.ev('document.getElementById("settingsBtn").click();true');await waitUrl('/settings.html');
  await until(()=>active('document.querySelectorAll("#bgGrid .bg-swatch").length===12'),'12 preview cards');
  await active('document.querySelector("#bgGrid").scrollIntoView({block:"center"});true');
  await delay(250);
  let meta={};
  for(const id of ids){const p=await get('[data-background-choice="'+id+'"] .bg-prev');assert.equal(p.markup,artworks[id],id+' exact artwork');assert.ok(p.rect.width>70 && p.rect.height>35);assert.equal(p.active,0);meta[id]=p.rect;}
  assert.equal(await active('document.querySelectorAll(".bg-page").length'),0);
  await shot('settings-previews-100');
  // Select same card using actual setting widget; render keeps exact node, no rebuild.
  await active('document.querySelector("[data-background-choice=waves]").click();true');
  await until(()=>active('document.querySelector("[data-background-choice=waves]").getAttribute("aria-pressed")==="true"'),'selection');
  await set({animatedBg:true});await active('document.querySelector("[data-background-choice=waves]").scrollIntoView({block:"center"});true');await delay(200);
  const r=await active('document.querySelector("[data-background-choice=waves]").getBoundingClientRect().toJSON()'),v=await clip();
  await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+r.x+r.width/2,y:v.y+r.y+r.height*.45});
  await until(async()=>(await scene('[data-background-choice=waves] .bg-prev'))?.active>0,'hover animates real preview');
  assert.equal(await active('[...document.querySelectorAll(".bg-prev")].filter(e=>e.getAnimations({subtree:true}).length).length'),1);
  await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+85,y:v.y+125});
  await until(()=>active('[...document.querySelectorAll(".bg-prev")].every(e=>e.getAnimations({subtree:true}).length===0)'),'hover ends motion');
  await shot('settings-preview-hover-ended');
  for(const scale of [.8,1.25]){
    await set({uiScale:scale});await delay(250);await active('document.querySelector("#bgGrid").scrollIntoView({block:"start"});true');await delay(180);
    assert.equal(await active('document.querySelectorAll("#bgGrid .bg-preview").length'),12);
    assert.equal(await active('[...document.querySelectorAll(".bg-prev")].every(e=>{let r=e.getBoundingClientRect();return r.width>=68&&r.height>=35})'),true);
    await shot('settings-previews-'+String(scale).replace('.',''));
    console.log('PASS preview UI scale',scale);
  }
  // Return actual active home tab. Explicit reduce motion must keep same artwork.
  await set({uiScale:1,bgStyle:'particles',animatedBg:true,reduceMotion:true});await goNew();
  await until(async()=>{const a=await scene('.bg-page');return a?.id==='particles'&&a.active===0},'reduce-motion');
  await set({reduceMotion:false});await until(async()=>(await scene('.bg-page'))?.active>0,'motion resumes');
  // Move to local real web page in new tab. Original new tab is hidden.
  await c.ev('document.getElementById("newTabBtn").click();true');await waitUrl('/newtab.html');
  await nav('http://127.0.0.1:'+server.address().port+'/fixture');
  await until(()=>active('document.title==="Background isolation fixture"'),'fixture ready');
  assert.equal(await c.ev('document.querySelectorAll(".bg-page").length'),0);
  assert.equal(await active('document.querySelectorAll(".bg-scene").length'),0);
  assert.equal(await c.ev('getComputedStyle(document.querySelector(".viewport")).isolation'),'isolate');
  assert.equal(await c.ev('getComputedStyle(document.querySelector(".chrome"),"::before").position'),'absolute');
  await until(()=>c.ev('tabs.find(t=>getTabUrl(t)===HOME).webview.executeJavaScript("document.documentElement.classList.contains(\\\'tab-hidden\\\')")'),'hidden home');
  assert.equal(await c.ev('tabs.find(t=>getTabUrl(t)===HOME).webview.executeJavaScript("document.querySelector(\\\'.bg-page\\\').getAnimations({subtree:true}).length")'),0);
  for(const scale of [1,1.25]){
    await set({uiScale:scale,animatedBg:true,reduceMotion:false});
    for(const id of ids){
      await set({bgStyle:id});
      await until(()=>c.ev('document.documentElement.dataset.bg==='+JSON.stringify(id)),'host setting '+id);
      await shot('website-'+String(scale).replace('.','')+'-'+id);
      checks['site-'+scale+'-'+id]=await clip();
      assert.equal(await active('getComputedStyle(document.body).backgroundColor'),'rgb(36, 173, 108)');
    }
  }
  await goNew();await until(async()=>(await scene('.bg-page'))?.id==='ribbons','return newtab');
  assert.ok((await scene('.bg-page')).active>0);
  await shot('return-home-125');
  await set({theme:'mono',animatedBg:false});
  for(const id of ids){
    await set({bgStyle:id});
    await until(async()=>{const a=await scene('.bg-page');return a?.id===id&&a.active===0},'newtab scaled '+id);
    await shot('newtab-125-mono-'+id);
  }
  await set({theme:'porcelain',bgStyle:'ribbons',animatedBg:false});await until(()=>active('document.documentElement.dataset.theme==="porcelain"'),'light theme');
  await shot('newtab-125-light-ribbons');
  console.log('PASS all 12 site isolation states at 1.0/1.25 scale, original hidden home zero animations');
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(checks,null,2));
  console.log('BACKGROUND_SCENES_SMOKE_PASS');
}finally{
  try{if(c){await c.ev('window.kbrowser.close();true').catch(()=>{});c.close();}}catch{}
  server.close();if(proc.exitCode==null){await Promise.race([once(proc,'exit'),delay(3500)]);if(proc.exitCode==null)proc.kill('SIGTERM');}
  fs.closeSync(fd);
}
