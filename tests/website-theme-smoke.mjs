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
 if(p.endsWith('.css')){
   const dark=p.includes('dark'), responsive=p.includes('responsive');
   const bg=dark?'#181a1c':'#ffffff',card=dark?'#282b2f':'#eeeeee',text=dark?'#e7eaed':'#202124';
   res.setHeader('Content-Type','text/css');
   return res.end(`:root{--bg:${bg};--card:${card};--fg:${text};color-scheme:${responsive?'light dark':dark?'only dark':'only light'}} ${responsive?'@media(prefers-color-scheme: dark){:root{--bg:#17191a;--card:#252728;--fg:#eff0f1}}':''}
   *{box-sizing:border-box} html,body{margin:0;height:100%;background-color:var(--bg);color:var(--fg);font-family:sans-serif}
   #sidebar{position:fixed;left:0;top:0;width:135px;height:100%;background:var(--card);color:var(--fg);border-right:1px solid #b7b7b7}
   #nested{position:absolute;left:160px;top:105px;background:var(--card);width:340px;height:150px;color:var(--fg);border:1px solid #777}
   #panel{position:absolute;left:180px;top:150px;width:90px;height:70px;background:var(--bg);color:var(--fg)}
   #bitmap,#video{position:absolute;left:160px;top:20px;width:100px;height:60px;image-rendering:pixelated}#video{left:280px}
   #surface{position:absolute;left:420px;top:20px;width:100px;height:60px;background:var(--card)}
   #pseudo::before{position:absolute;left:540px;top:20px;width:100px;height:60px;content:"";background:var(--card)}
   #gradient{position:absolute;left:660px;top:20px;width:100px;height:60px;background:linear-gradient(90deg,${responsive?'var(--bg),var(--card)':bg+','+card})}
   #frame{position:absolute;left:540px;top:110px;width:135px;height:80px;border:0}
   #dynamic{position:absolute;left:160px;top:280px;width:140px;height:50px;background-color:var(--card);color:var(--fg)}
   #shadowHost{position:absolute;left:540px;top:220px;width:130px;height:60px}
   .changed{background:${dark?'#111111':'#fafafa'}!important}
   `);
 }
 if(p==='/fixture.js'){
   res.setHeader('Content-Type','text/javascript');return res.end(`const host=document.querySelector('#shadowHost');if(host){const root=host.attachShadow({mode:'open'});const style=new CSSStyleSheet();style.replaceSync(':host{display:block}.card{width:120px;height:55px;background:var(--card);color:var(--fg)}');root.adoptedStyleSheets=[style];const e=document.createElement('div');e.className='card';e.textContent='Shadow';root.append(e);}
   const v=document.querySelector('video');if(v&&'captureStream' in HTMLCanvasElement.prototype){const c=document.createElement('canvas');c.width=100;c.height=60;const x=c.getContext('2d');x.fillStyle='#20d050';x.fillRect(0,0,100,60);v.srcObject=c.captureStream(8);v.play().catch(()=>{});setInterval(()=>x.fillRect(0,0,100,60),125);}`);
 }
 const dark=p.includes('dark');const responsive=p.includes('responsive');const css=dark?'dark':responsive?'responsive':'light';
 res.setHeader('Content-Type','text/html; charset=utf-8');
 // Deliberately prohibit inline style/script. The browser-local adopted
 // stylesheet works under CSP without relaxing session/web security.
 res.setHeader('Content-Security-Policy',"default-src 'self';script-src 'self';style-src 'self';img-src 'self';frame-src 'self';media-src 'self' blob:");
 res.end(`<!doctype html><title>Website theme fixture ${p}</title><link rel="stylesheet" href="/${css}.css"><aside id="sidebar">Sidebar</aside><article id="nested">Nested</article><div id="panel">Panel</div><img id="bitmap" src="/bitmap.png" alt=""><video id="video" muted autoplay playsinline></video><div id="surface"></div><div id="pseudo"></div><div id="gradient"></div><div id="shadowHost"></div>${p.includes('frame')?'':'<iframe id="frame" src="/frame-'+css+'"></iframe>'}<script src="/fixture.js"></script>`);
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
  const py=spawnSync('python',['-c','from PIL import Image;import sys,json\nim=Image.open(sys.argv[1]).convert("RGB")\nprint(json.dumps([im.getpixel(p) for p in [(350,350),(170,40),(300,40),(440,40),(550,30),(680,40),(40,300),(190,175),(545,190),(550,250)]]))',file],{encoding:'utf8'});
  if(py.status)throw Error(py.stderr);
  return JSON.parse(py.stdout);
 } finally {guest.close();}
}
const avg=p=>p.reduce((s,v)=>s+v,0)/3;
const dist=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
async function pixelWait(url,name,condition){
 return until(async()=>{const pixels=await screenshot(url,name);return condition(pixels)&&pixels;},name);
}
const modeState=(c,url)=>c.ev('window.kbrowser.getSiteThemeState('+JSON.stringify(url)+')');
const theme=(c,url,mode)=>c.ev('window.kbrowser.setSiteThemeMode('+JSON.stringify(url)+','+JSON.stringify(mode)+')');
const props=(c)=>active(c,`(()=>{const ids=['sidebar','nested','panel','surface','gradient'];let o={};for(const id of ids){const x=getComputedStyle(document.getElementById(id));o[id]=[x.backgroundColor,x.color,x.backgroundImage];}o.body=[getComputedStyle(document.body).backgroundColor,getComputedStyle(document.body).color];o.shadow=getComputedStyle(document.querySelector('#shadowHost').shadowRoot.querySelector('.card')).backgroundColor;o.pseudo=getComputedStyle(document.querySelector('#pseudo'),'::before').backgroundColor;return o;})()`);
const parseColor=x=>x.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);
const isColor=(x,dark)=>dark?avg(parseColor(x))<110:avg(parseColor(x))>180;
async function themed(c,url,name,dark){
  let p=await until(async()=>{const p=await props(c);return [p.body[0],p.sidebar[0],p.nested[0],p.panel[0],p.surface[0],p.shadow,p.pseudo].every(x=>isColor(x,dark))&&p;},name+' computed surfaces');
  assert.ok(dark?avg(parseColor(p.body[1]))>145:avg(parseColor(p.body[1]))<110, 'contrasting text '+JSON.stringify(p));
  const image=await pixelWait(url,name,x=>[0,3,4,5,6,7,9].every(i=>dark?avg(x[i])<120:avg(x[i])>150));
  return {p,image};
}
try{
 launch('first');c=await chrome();await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'start');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteThemeMode,'default');
 const light=base+'/fixed-light',forcedDark=base+'/fixed-dark',responsive=other+'/responsive';
 await navigate(c,light);
 await until(()=>active(c,'document.querySelector("#bitmap").complete && document.querySelector("#bitmap").naturalWidth===1 && document.querySelector("#video").readyState>=2'),'media');
 const before=await pixelWait(light,'01-original-light',p=>avg(p[0])>240&&p[1][0]>200&&p[2][1]>150);
 // Use the real settings UI global dark choice, not just an IPC call.
 await c.ev('document.getElementById("settingsBtn").click();true');
 await until(async()=>String(await activeUrl(c)).includes('settings.html'),'settings');
 await until(()=>active(c,'!!document.querySelector("#websiteThemeChoice")'),'global control exists');
 await active(c,'document.querySelector("#websiteThemeChoice [data-value=dark]").click();true');
 await until(async()=>(await c.ev('window.kbrowser.getSettings()')).websiteThemeMode==='dark','dark global setting');
 await navigate(c,light);await until(()=>active(c,'matchMedia("(prefers-color-scheme:dark)").matches'),'native dark media');
 const dark=await themed(c,light,'02-forced-dark',true);
 assert.ok(dist(before[1],dark.image[1])<=3,'image preserved');assert.ok(dist(before[2],dark.image[2])<=3,'video preserved');
 assert.equal(await active(c,'typeof window.kbrowser'),'undefined');assert.equal(await active(c,'typeof require'),'undefined');
 pass('hard-coded only-light site darkened with nested CSS variables, fixed sidebar, shadow, pseudo, gradient; original image/ video preserved under CSP');
 // Real toolbar menu offers dark, light, original, inherit.
 await until(()=>c.ev('!document.getElementById("siteDarkBtn").disabled'),'toolbar theme');
 await c.ev('document.getElementById("siteDarkBtn").click();true');
 await until(()=>c.ev('!!document.querySelector("[data-site-theme=light]")'),'menu');
 await c.ev('document.querySelector("[data-site-theme=light]").click();true');
 await until(async()=>(await modeState(c,light)).mode==='light','site light');
 const restoredLight=await themed(c,light,'03-forced-light',false);
 assert.equal(await active(c,'matchMedia("(prefers-color-scheme:light)").matches'),true);
 await navigate(c,forcedDark);
 const bright=await themed(c,forcedDark,'04-hardcoded-dark-to-light',false);
 assert.ok(dist(before[1],bright.image[1])<=3);assert.ok(dist(before[2],bright.image[2])<=3);
 pass('hard-coded only-dark site explicitly lightened; light media and independent site override');
 await active(c,'history.pushState({}, "", "/fixed-dark#spa");const e=document.createElement("div");e.id="dynamic";e.textContent="late SPA";document.body.append(e);document.getElementById("nested").className="changed";true');
 const spa=forcedDark+'#spa';await until(async()=>String(await activeUrl(c))===spa,'SPA');
 await until(async()=>isColor(await active(c,'getComputedStyle(document.querySelector("#dynamic")).backgroundColor'),false),'new SPA surface bright');
 await until(async()=>isColor(await active(c,'getComputedStyle(document.querySelector("#nested")).backgroundColor'),false),'mutated !important class bright');
 await theme(c,spa,'default');await pixelWait(spa,'05-original-dark-restored',p=>avg(p[0])<55);
 await until(async()=>await active(c,'Array.from(document.querySelectorAll("*")).every(x=>Array.from(x.attributes).every(a=>!a.name.startsWith("data-100browser-site-")))'),'all fallback attrs removed');
 assert.equal(await active(c,'document.querySelector("#dynamic").textContent'),'late SPA');
 pass('SPA insertion/class changes converted, original authored styles restore live and DOM preserved');
 await navigate(c,responsive);
 await until(()=>active(c,'matchMedia("(prefers-color-scheme: dark)").matches'),'responsive dark preference');
 await themed(c,responsive,'06-responsive-dark',true);
 await until(()=>active(c,'Array.from(document.querySelectorAll("*")).every(x=>Array.from(x.attributes).every(a=>!a.name.startsWith("data-100browser-site-")))'),'native site no fallback overrides');
 await theme(c,responsive,'light');await until(()=>active(c,'matchMedia("(prefers-color-scheme: light)").matches'),'responsive light preference');
 await themed(c,responsive,'07-responsive-light',false);
 pass('native responsive prefers-color-scheme on both modes');
 const original=(await c.ev('window.kbrowser.listProfiles()')).activeProfileId;
 const otherProfile=await c.ev('window.kbrowser.createProfile("Theme QA second").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(otherProfile)+')').catch(()=>{});c.close();await delay(700);c=await chrome();
 await until(async()=>String(await activeUrl(c)).includes('newtab.html'),'second profile');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteThemeMode,'default');
 await navigate(c,forcedDark);await pixelWait(forcedDark,'08-independent-profile',p=>avg(p[0])<55);
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(original)+')').catch(()=>{});c.close();await delay(700);c=await chrome();
 await until(async()=>(await c.ev('window.kbrowser.listProfiles()')).activeProfileId===original,'original profile');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteThemeMode,'dark');
 assert.equal((await modeState(c,responsive)).mode,'light');
 await stop();launch('relaunch');c=await chrome();await until(async()=>!!(await activeUrl(c)),'restart');
 assert.equal((await c.ev('window.kbrowser.getSettings()')).websiteThemeMode,'dark');
 assert.equal((await modeState(c,responsive)).mode,'light');assert.equal((await modeState(c,forcedDark)).mode,'default');
 pass('profile-specific modes persist across profile switching and restart');
 await stop();console.log('ALL WEBSITE COLOR MODE SMOKE PASSED');
}catch(e){console.error(e.stack);await stop().catch(()=>{});process.exitCode=1;}
finally{server.closeAllConnections();server.close();}
