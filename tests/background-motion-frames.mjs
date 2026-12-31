import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const [binary,source,output]=process.argv.slice(2);
if(!binary||!source||!output)throw Error('node tests/background-motion-frames.mjs ELECTRON_EXECUTABLE APP_SOURCE FRESH_OUTPUT');
fs.mkdirSync(output,{recursive:true});
const profile=path.join(output,'profile'),runtime=path.join(output,'runtime');
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(runtime,{recursive:true,mode:0o700});
const port=19444,ids=['aurora','mesh','grid','particles','waves','solid','winter','starfield','liquid','dawn','dots','ribbons'];
const requested=process.env.MOTION_STYLES?.split(',');const styles=requested?ids.filter(id=>requested.includes(id)):ids;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,name,timeout=15000)=>{let last;const end=Date.now()+timeout;while(Date.now()<end){try{let v=await fn();if(v)return v;}catch(e){last=e;}await delay(80);}throw Error('timed out '+name+' '+(last?.message||''));};
async function connect(url){const ws=new WebSocket(url);await once(ws,'open');let id=0;const pending=new Map();ws.addEventListener('message',({data})=>{const j=JSON.parse(data);if(j.id){const m=pending.get(j.id);if(m){pending.delete(j.id);j.error?m[1](Error(JSON.stringify(j.error))):m[0](j.result);}}});const send=(method,params={})=>new Promise((resolve,reject)=>{let n=++id;pending.set(n,[resolve,reject]);ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('CDP timeout '+method));},9000).unref();});
return {send,ev:async expression=>{let a=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(a.exceptionDetails)throw Error(JSON.stringify(a.exceptionDetails));return a.result.value;},close:()=>ws.close()};}
const targets=async()=>(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
const env={...process.env,XDG_RUNTIME_DIR:runtime,WLR_BACKENDS:'headless',WLR_RENDERER:'pixman',WLR_HEADLESS_OUTPUTS:'1',WLR_LIBINPUT_NO_DEVICES:'1',WLR_NO_HARDWARE_CURSORS:'1',LIBGL_ALWAYS_SOFTWARE:'1',__GLX_VENDOR_LIBRARY_NAME:'mesa',BROWSER_TEST_PROFILE:profile};
delete env.DISPLAY;delete env.WAYLAND_DISPLAY;
const fd=fs.openSync(path.join(output,'browser.log'),'w');
const proc=spawn('cage',['--',binary,source,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server'],{env,stdio:['ignore',fd,fd]});
let c;
const active=expr=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
const waitUrl=suffix=>until(async()=>String(await c.ev('document.querySelector("webview.active")?.getURL()')).endsWith(suffix),'active '+suffix);
const set=s=>c.ev('window.kbrowser.setSettings('+JSON.stringify(s)+')');
const view=()=>c.ev('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,dpr:devicePixelRatio};})()');
const scene=sel=>active('(()=>{const el=document.querySelector('+JSON.stringify(sel)+');return el&&{id:el.dataset.scene,rect:el.getBoundingClientRect().toJSON(),animations:el.getAnimations({subtree:true}).map(a=>({time:a.currentTime,name:a.animationName,playState:a.playState})),transforms:[...el.querySelectorAll(".bg-motion")].map(e=>getComputedStyle(e).transform)}})()');
const shot=async(name,sel)=>{const s=await scene(sel),start=Date.now();const {data}=await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(data,'base64'));return {at:start,view:await view(),scene:s};};
const checks={};
async function captureFrames(id,sel,prefix){
  await delay(160);
  const a=await shot(prefix+'-'+id+'-a',sel);await delay(800);
  const b=await shot(prefix+'-'+id+'-b',sel);await delay(800);
  const z=await shot(prefix+'-'+id+'-c',sel);
  checks[prefix+'-'+id]={a,b,c:z};
  assert.equal(a.scene.id,id);if(id!=='solid'&&prefix!=='static')assert.ok(z.scene.animations.some((v,i)=>v.time>a.scene.animations[i]?.time),id+' timeline');
  console.log('CAPTURE',prefix,id,'frame span',z.at-a.at,'ms','animation count',a.scene.animations.length);
}
try{
  const target=await until(async()=>(await targets()).find(x=>x.type==='page'&&x.url.endsWith('/index.html')),'host');
  c=await connect(target.webSocketDebuggerUrl);await waitUrl('/newtab.html');
  await set({theme:'mono',showGreeting:false,showClock:false,animatedBg:true,reduceMotion:false,uiScale:1,snowfall:false,garland:false});
  await until(()=>active('document.documentElement.dataset.theme==="mono"'),'theme');
  for(const id of styles){
    await set({bgStyle:id,animatedBg:true,reduceMotion:false});
    await until(async()=>{const s=await scene('.bg-page');return s?.id===id&&(id==='solid'||s.animations.length>0)},'newtab active '+id);
    await captureFrames(id,'.bg-page','newtab');
  }
  await c.ev('document.getElementById("settingsBtn").click();true');await waitUrl('/settings.html');
  await until(()=>active('document.querySelectorAll("#bgGrid .bg-preview").length===12'),'settings previews');
  for(const id of styles){
    if(id==='solid')continue;
    const selector='[data-background-choice='+id+']';
    await active('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"});true');await delay(100);
    const r=await active('document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect().toJSON()'),v=await view();
    await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+85,y:v.y+125});
    await delay(70);
    await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+r.x+r.width/2,y:v.y+r.y+r.height*.42});
    const sel=selector+' .bg-prev';
    await until(async()=>(await scene(sel))?.animations.length>0,'hover '+id);
    await captureFrames(id,sel,'preview');
    await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+85,y:v.y+125});
    await until(async()=>(await scene(sel))?.animations.length===0,'hover teardown '+id);
  }
  // Actual OS media emulation and explicit settings both must stop CSS motion.
  await c.ev('switchTab(tabs.find(t=>getTabUrl(t)===HOME).id);true');await waitUrl('/newtab.html');
  await set({bgStyle:'waves',animatedBg:true,reduceMotion:false});
  await until(async()=>(await scene('.bg-page'))?.animations.length>0,'wave active');
  const guest=await connect((await until(async()=>(await targets()).find(x=>x.type==='webview'&&x.url.endsWith('/newtab.html')),'newtab guest')).webSocketDebuggerUrl);
  await guest.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await until(async()=>(await scene('.bg-page'))?.animations.length===0,'OS reduce motion');
  await guest.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});guest.close();
  await until(async()=>(await scene('.bg-page'))?.animations.length>0,'OS reduce cleared');
  await set({animatedBg:false});
  await until(async()=>(await scene('.bg-page'))?.animations.length===0,'explicit off');
  await captureFrames('waves','.bg-page','static');
  await set({animatedBg:true,reduceMotion:true});
  await until(async()=>(await scene('.bg-page'))?.animations.length===0,'explicit reduce');
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(checks,null,2));
  console.log('BACKGROUND_MOTION_CAPTURE_PASS');
}finally{
  try{if(c){await c.ev('window.kbrowser.close();true').catch(()=>{});c.close();}}catch{}
  if(proc.exitCode==null){await Promise.race([once(proc,'exit'),delay(3500)]);if(proc.exitCode==null)proc.kill('SIGTERM');}fs.closeSync(fd);
}
