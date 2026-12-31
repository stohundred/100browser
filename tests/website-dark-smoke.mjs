import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
const binary=process.argv[2],output=process.argv[3],appRoot=process.argv[4]||path.resolve('.');
if(!binary||!output)throw Error('usage: node tests/website-dark-smoke.mjs ELECTRON_OR_PACKAGED_EXECUTABLE OUTPUT_DIRECTORY [APP_ROOT]');
fs.mkdirSync(output,{recursive:true});
const runtime=path.join(output,'runtime'),profile=path.join(output,'profile');
fs.mkdirSync(profile,{recursive:true});fs.mkdirSync(runtime,{recursive:true,mode:0o700});
const port=Number(process.env.DARK_QA_CDP_PORT||19417), delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,name,timeout=18000) {
 const start=Date.now();let last;
 while(Date.now()-start<timeout){try{const x=await fn();if(x)return x;}catch(e){last=e;}await delay(120);}
 throw Error('Timed out '+name+(last?' '+last.message:''));
}
async function connect(url) {
 const ws=new WebSocket(url);await once(ws,'open');
 let id=0;const pending=new Map();
 ws.addEventListener('message',({data})=>{const j=JSON.parse(data);if(j.id&&pending.has(j.id)){const [resolve,reject]=pending.get(j.id);pending.delete(j.id);j.error?reject(Error(JSON.stringify(j.error))):resolve(j.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,[resolve,reject]);ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('CDP timeout '+method));},6000).unref();});
 const ev=async expression=>{const a=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(a.exceptionDetails)throw Error(JSON.stringify(a.exceptionDetails));return a.result.value;};
 return {send,ev,close:()=>ws.close()};
}
async function targets(){return (await fetch('http://127.0.0.1:'+port+'/json/list')).json();}
async function getTarget(match){const t=await until(async()=>(await targets()).find(x=>match(x.url)), 'target');return connect(t.webSocketDebuggerUrl);}
const chrome=()=>getTarget(u=>u.endsWith('/index.html'));
const active=(c,expr)=>c.ev('document.querySelector("webview.active").executeJavaScript('+JSON.stringify(expr)+')');
const activeUrl=c=>c.ev('document.querySelector("webview.active")?.getURL()');
async function navigate(c,url){
 await c.ev(`(()=>{const inp=document.querySelector('#urlbar');inp.value=${JSON.stringify(url)};inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true})()`);
 await until(async()=>(await activeUrl(c))===url,'navigation '+url);await until(()=>active(c,'document.readyState==="complete"'),'load');
}
const set=(c,patch)=>c.ev('window.kbrowser.setSettings('+JSON.stringify(patch)+')');
const state=(c,url)=>c.ev('window.kbrowser.getSiteDarkState('+JSON.stringify(url)+')');
const toggle=(c,url)=>c.ev('window.kbrowser.toggleSiteDark('+JSON.stringify(url)+')');
const pass=name=>console.log('PASS',name);
const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64');
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Cache-Control','no-store');
 if(p==='/bitmap.png'){res.setHeader('Content-Type','image/png');return res.end(fixturePng);}
 const dark=p==='/already-dark', bg=dark?'#202124':'#ffffff',fg=dark?'#ffffff':'#000000';
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.end(`<!doctype html><title>Dark QA ${p}</title><style>html,body{margin:0;background:${bg};color:${fg};height:100%;}h1{position:absolute;left:10px;top:100px;font:32px sans-serif}#bitmap,#video{position:absolute;left:20px;top:20px;width:100px;height:60px;image-rendering:pixelated}#video{left:160px}#swatch{position:absolute;left:310px;top:20px;width:100px;height:60px;background:${dark?'#eeeeee':'#f0f0f0'}} #frame{position:absolute;left:460px;top:20px;width:170px;height:60px;border:0}#dynamic{position:absolute;left:20px;top:200px;width:120px;height:40px;background:#ffffff;color:#000000}</style>
 <img id="bitmap" src="/bitmap.png" alt=""><video id="video" muted autoplay playsinline></video><div id="swatch"></div>
 ${p==='/light'?'<iframe id="frame" src="/frame"></iframe>':''}<h1>Readable page text</h1>
 <script>if('captureStream' in HTMLCanvasElement.prototype){const c=document.createElement('canvas');c.width=100;c.height=60;const x=c.getContext('2d');x.fillStyle='#20d050';x.fillRect(0,0,c.width,c.height);const v=document.querySelector('video');v.srcObject=c.captureStream(8);v.play().catch(()=>{});setInterval(()=>{x.fillRect(0,0,100,60)},125);}</script>`);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://dark-qa.test:'+server.address().port,other='http://other-dark-qa.test:'+server.address().port;
let proc,fd,c;
function launch(name){
 const env={...process.env,XDG_RUNTIME_DIR:runtime,WLR_BACKENDS:'headless',WLR_RENDERER:'pixman',WLR_HEADLESS_OUTPUTS:'1',WLR_LIBINPUT_NO_DEVICES:'1',WLR_NO_HARDWARE_CURSORS:'1',LIBGL_ALWAYS_SOFTWARE:'1',BROWSER_TEST_PROFILE:profile};
 delete env.DISPLAY;delete env.WAYLAND_DISPLAY;delete env.XAUTHORITY;
 fd=fs.openSync(path.join(output,name+'.log'),'w');
 const args=['--',binary,'--ozone-platform=wayland','--disable-gpu','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--no-proxy-server','--host-resolver-rules=MAP dark-qa.test 127.0.0.1,MAP other-dark-qa.test 127.0.0.1'];
 // For a packaged executable specify APP_ROOT=- (runtime resolves its app).
 if(appRoot!=='-')args.push(appRoot);
 proc=spawn('cage',args,{env,stdio:['ignore',fd,fd]});
}
async function stop(){
 if(!proc)return;
 const q=once(proc,'exit');
 if(c){await c.ev('window.kbrowser.close();true').catch(()=>{});c.close();c=null;}
 if(await Promise.race([q.then(()=>true),delay(6000).then(()=>false)])!==true){proc.kill('SIGTERM');await q;}
 fs.closeSync(fd);proc=null;
}
async function screenshot(url,name){
 const guest=await getTarget(u=>u===url);
 try {
  const {data}=await guest.send('Page.captureScreenshot',{format:'png',fromSurface:true});
  const file=path.join(output,name+'.png');fs.writeFileSync(file,Buffer.from(data,'base64'));
  const py=spawnSync('python',['-c','from PIL import Image;import sys,json\nim=Image.open(sys.argv[1]).convert("RGB")\nprint(json.dumps([im.getpixel(p) for p in [(350,300),(40,40),(180,40),(330,40),(465,30),(50,220)]]))',file],{encoding:'utf8'});
  if(py.status)throw Error(py.stderr);
  return JSON.parse(py.stdout);
 } finally {guest.close();}
}
const avg=p=>p.reduce((s,v)=>s+v,0)/3;
const dist=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
async function pixelWait(url,name,condition){
 return until(async()=>{const pixels=await screenshot(url,name);return condition(pixels)&&pixels;},name);
}
try{
 launch('first');c=await chrome();await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'start');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteDarkMode,false);
 const light=base+'/light',same=base+'/already-dark';
 await navigate(c,light);await until(()=>active(c,'document.querySelector("#bitmap").complete && document.querySelector("#bitmap").naturalWidth===1 && document.querySelector("#video").readyState>=2'),'media');
 const before=await pixelWait(light,'01-light',p=>avg(p[0])>240&&p[1][0]>200&&p[2][1]>150);
 assert.deepEqual(await state(c,light),{available:true,enabled:false});
 await until(()=>c.ev('!document.getElementById("siteDarkBtn").disabled'),'site moon ready');
 await c.ev('document.getElementById("siteDarkBtn").click();true');
 await until(async()=> (await state(c,light)).enabled,'site moon enables mode');
 const after=await pixelWait(light,'02-dark',p=>avg(p[0])<60);
 assert.ok(dist(before[1],after[1])<=3,'image non-inverted '+JSON.stringify([before[1],after[1]]));
 assert.ok(dist(before[2],after[2])<=3,'video non-inverted '+JSON.stringify([before[2],after[2]]));
 assert.ok(avg(after[3])<100,'light element darkened');
 assert.ok(avg(before[4])>240 && avg(after[4])<100,'iframe background darkened');
 assert.equal(await active(c,'typeof window.kbrowser'),'undefined');
 assert.equal(await active(c,'typeof require'),'undefined');
 pass('native light conversion, image/video preserve original colors, frame darkens, no external bridge');
 await c.ev('document.querySelector("webview.active").openDevTools();true');
 await until(()=>c.ev('document.querySelector("webview.active").isDevToolsOpened()'),'guest DevTools');
 // Cage can suspend an occluded target while its detached DevTools occupies the output.
 // Verify the native mode after explicitly returning to the guest, not an occluded screenshot.
 await delay(250);
 await c.ev('document.querySelector("webview.active").closeDevTools();true');
 await until(()=>c.ev('!document.querySelector("webview.active").isDevToolsOpened()'),'close DevTools');
 await pixelWait(light,'02a-after-devtools',p=>avg(p[0])<60);
 pass('guest DevTools opens/closes without losing native dark mode');
 await active(c,'history.pushState({},"","/light#spa");const e=document.createElement("div");e.id="dynamic";e.textContent="dynamic text";document.body.append(e);true');
 const spa=light+'#spa';await until(async()=>(await activeUrl(c))===spa,'SPA');
 const spaPixels=await pixelWait(spa,'03-spa',p=>avg(p[0])<60);
 assert.ok(avg(spaPixels[5])<60,'SPA inserted element also darkens');
 assert.equal(await toggle(c,spa),false);
 const excluded=await pixelWait(spa,'04-excluded',p=>avg(p[0])>240);
 assert.equal(await state(c,spa).then(x=>x.enabled),false);
 assert.ok(dist(excluded[1],before[1])<=3);
 assert.equal(await active(c,'document.getElementById("dynamic").textContent'),'dynamic text');
 pass('SPA and live exact-site exclusion, no reload/loss of DOM');
 const otherLight=other+'/light';
 await navigate(c,otherLight);await pixelWait(otherLight,'05-other',p=>avg(p[0])<60);
 await navigate(c,light);await pixelWait(light,'06-return-excluded',p=>avg(p[0])>240);
 await toggle(c,light);await pixelWait(light,'07-reenabled',p=>avg(p[0])<60);
 await navigate(c,same);
 await set(c,{websiteDarkMode:false});
 const nativeDark=await pixelWait(same,'08-native-dark-before',p=>avg(p[0])<55);
 await set(c,{websiteDarkMode:true});
 await delay(300);const nativeForced=await screenshot(same,'09-native-dark-after');
 assert.ok(avg(nativeForced[0])<60,'native dark remains dark');
 assert.ok(dist(nativeDark[0],nativeForced[0])<=12,'native dark background largely preserved');
 assert.ok(dist(nativeDark[1],nativeForced[1])<=3);
 pass('navigation between excluded/nonexcluded hosts and already-dark site');
 // Open settings and profile B; cannot darken internal pages, defaults separate.
 await c.ev('document.getElementById("settingsBtn").click();true');
 await until(async()=>String(await activeUrl(c)).includes('settings.html'),'settings');
 assert.deepEqual(await state(c,await activeUrl(c)),{available:false,enabled:false});
 const original=(await c.ev('window.kbrowser.listProfiles()')).activeProfileId;
 const second=await c.ev('window.kbrowser.createProfile("Dark QA second").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(second)+')').catch(()=>{});c.close();await delay(700);c=await chrome();
 await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'second profile');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteDarkMode,false);
 await navigate(c,light);await pixelWait(light,'10-second-profile',p=>avg(p[0])>240);
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(original)+')').catch(()=>{});c.close();await delay(700);c=await chrome();
 await until(async()=>(await c.ev('window.kbrowser.listProfiles()')).activeProfileId===original,'original');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteDarkMode,true);
 await navigate(c,light);await pixelWait(light,'11-original-profile',p=>avg(p[0])<60);await toggle(c,light);await pixelWait(light,'12-exclusion-stored',p=>avg(p[0])>240);
 pass('profile isolation, internal settings ignored');
 await stop();launch('second');c=await chrome();await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'restart');
 const saved=await c.ev('window.kbrowser.getSettings()');
 assert.equal(saved.websiteDarkMode,true);assert.ok(saved.websiteDarkExceptions.includes('dark-qa.test'));
 await navigate(c,light);await pixelWait(light,'13-restart',p=>avg(p[0])>240);
 await navigate(c,otherLight);await pixelWait(otherLight,'14-restart-other',p=>avg(p[0])<60);
 pass('profile-scoped settings and site exception survive full restart');
 await stop();console.log('ALL WEBSITE DARK SMOKE PASSED');
}catch(e){console.error(e.stack);await stop().catch(()=>{});process.exitCode=1;}
finally{server.closeAllConnections();server.close();}
