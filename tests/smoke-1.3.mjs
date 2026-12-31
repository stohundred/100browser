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
const port=19398;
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
const payload=Buffer.alloc(5*1024*1024);
for(let i=0;i<payload.length;i++)payload[i]=i%251;
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;seen[p]=(seen[p]||0)+1;
 res.setHeader('Cache-Control','no-store');
 if(p==='/normal.js'||p==='/foo-ads/assets/test.js'){res.setHeader('Content-Type','text/javascript');res.end(p==='/normal.js'?'window.normalLoaded=true':'window.adLoaded=true');return;}
 if(p==='/quick'){res.setHeader('Content-Disposition','attachment; filename="quick.txt"');res.end('completed fixture');return;}
 if(p==='/slow'){
   const start=Number(req.headers.range?.match(/^bytes=(\d+)-/)?.[1]||0);
   res.setHeader('Accept-Ranges','bytes');res.setHeader('ETag','"fixture-v1"');res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition','attachment; filename="slow.bin"');
   if(start){res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${payload.length-1}/${payload.length}`);}
   res.setHeader('Content-Length',payload.length-start);
   let offset=start;
   const timer=setInterval(()=>{
     if(offset>=payload.length){clearInterval(timer);res.end();return;}
     const end=Math.min(payload.length,offset+32768);res.write(payload.subarray(offset,end));offset=end;
   },35);
   res.on('close',()=>clearInterval(timer));return;
 }
 res.setHeader('Content-Type','text/html');
 res.end(`<!doctype html><title>fixture ${p}</title><body style="background:#ffffff;color:#222"><h1>Opaque fixture</h1><a id="quick" href="/quick">quick</a><a id="slow" href="/slow">slow</a><p id="query"></p><div id="google_ads_iframe_fixture">ad fixture</div><script src="/normal.js"></script><script src="/foo-ads/assets/test.js"></script><script>document.getElementById('query').textContent=new URL(location.href).searchParams.get('q');</script></body>`);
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
const record=async(c,id)=>(await c.ev('window.kbrowser.getDownloads()')).find(d=>d.id===id);
const rows=c=>c.ev('window.kbrowser.getDownloads()');
const act=(c,id,action)=>activeEval(c,`document.querySelector('[data-id="${id}"] [data-act="${action}"]').click();true`);
const approve=c=>activeEval(c,'document.querySelector("#approveBtn").click();true');
const internal=async(c,btn,page)=>{await click(c,btn);await waitActive(c,page);await until(()=>activeEval(c,'typeof window.kbrowser==="object"'),'trusted page');};
try{
 launch('launch-packaged');
 let c=await chrome();await ready(c);
 await internal(c,'settingsBtn','settings.html');
 await until(()=>activeEval(c,'document.querySelector("#filterSource").textContent!=="—"'),'filter UI');
 const status=await activeEval(c,'window.kbrowser.getFilterStatus()');
 assert.equal(status.source,'bundled');assert.equal(status.versions.length,2);
 assert.equal((await activeEval(c,'window.kbrowser.getSettings()')).adblockAutoUpdate,false);
 await activeEval(c,'document.querySelector("[data-group=privacy]").click();document.querySelector("#refreshFiltersBtn").click();true');
 await until(async()=>{const f=await activeEval(c,'window.kbrowser.getFilterStatus()');return f.source==='cache'&&f.state==='ready'&&f.checkedAt>0;},'real official list refresh',45000);
 const refreshed=await activeEval(c,'window.kbrowser.getFilterStatus()');
 console.log('official filter versions',JSON.stringify(refreshed.versions));
 assert.equal(fs.existsSync(path.join(profile,'filter-pair.json')),true);
 await screenshot(c,'filter-refresh');
 await internal(c,'newTabBtn','newtab.html');await nav(c,base+'/filter-fixture');
 await until(()=>activeEval(c,'window.normalLoaded===true'),'ordinary script with refreshed filters');
 assert.equal(await activeEval(c,'!!window.adLoaded'),false);
 await until(()=>activeEval(c,'getComputedStyle(document.querySelector("#google_ads_iframe_fixture")).display==="none"'),'refreshed cosmetic');
 await click(c,'shield');await until(()=>activeEval(c,'window.adLoaded===true'),'refreshed per-site exception');
 await click(c,'shield');await until(()=>activeEval(c,'window.normalLoaded===true&&!window.adLoaded'),'refreshed shield restored');
 pass('actual official HTTPS pair refresh, worker compile, atomic persisted cache, live status, network and cosmetic exceptions');
 // Search selection through settings, query on newtab and omnibox.
 await internal(c,'settingsBtn','settings.html');
 await activeEval(c,'document.querySelector("[data-group=navigation]").click();document.querySelector("input[value=brave]").click();true');
 await until(async()=> (await activeEval(c,'window.kbrowser.getSettings()')).searchEngine==='brave','brave selected');
 await internal(c,'newTabBtn','newtab.html');
 await until(()=>activeEval(c,'document.getElementById("engineLabel").textContent.toLowerCase().includes("brave")'),'brave newtab label');
 await internal(c,'settingsBtn','settings.html');
 await activeEval(c,'document.querySelector("[data-group=navigation]").click();document.querySelector("input[name=searchEngine][value=custom]").click();true');
 await until(()=>activeEval(c,'document.getElementById("searchError").textContent.length>0'),'missing template rejected');
 const template=base+'/s?q=%s';
 await activeEval(c,`(()=>{const el=document.getElementById('customSearchUrl');el.value=${JSON.stringify(template)};el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
 await until(async()=> (await activeEval(c,'window.kbrowser.getSettings()')).searchEngine==='custom','custom saved');
 await screenshot(c,'search-settings');
 await internal(c,'newTabBtn','newtab.html');
 const query='foo & мир';
 await activeEval(c,`(()=>{document.querySelector('#q').value=${JSON.stringify(query)};document.querySelector('#f').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true;})()`);
 await waitActive(c,'/s?q='+encodeURIComponent(query));
 await until(()=>activeEval(c,'document.getElementById("query").textContent==="foo & мир"'),'newtab query');
 assert.equal(await activeEval(c,'typeof window.kbrowser'),'undefined');
 const query2='other & +';
 await c.ev(`(()=>{const el=document.querySelector('#urlbar');el.value=${JSON.stringify(query2)};el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true;})()`);
 await waitActive(c,'/s?q='+encodeURIComponent(query2));
 await until(()=>activeEval(c,'document.getElementById("query").textContent==="other & +"'),'omnibox query');
 pass('real search settings, validation, newtab and omnibox use same encoded custom engine');
 // Download manager, slow HTTP range transfer.
 await activeEval(c,'document.getElementById("quick").click();true');
 await until(async()=> (await rows(c)).some(r=>r.state==='completed'),'first complete');
 const quick=(await rows(c)).find(r=>r.state==='completed');
 await activeEval(c,'document.getElementById("slow").click();true');
 const slow=await until(async()=> (await rows(c)).find(r=>r.active&&r.filename==='slow.bin'&&r.receivedBytes>0),'live download');
 await internal(c,'downloadsBtn','downloads.html');
 await until(()=>activeEval(c,`!!document.querySelector('[data-id="${slow.id}"]')`),'download card');
 await act(c,slow.id,'pause');
 const paused=await until(async()=>{const r=await record(c,slow.id);return r.state==='paused'&&r.active&&r.canResume?r:null;},'paused live download');
 await delay(850);assert.equal((await record(c,slow.id)).receivedBytes,paused.receivedBytes);
 await screenshot(c,'downloads-paused');
 assert.equal(await c.ev('window.kbrowser.clearDownloads(false)'),false);
 await activeEval(c,'document.getElementById("clearBtn").click();true');await until(()=>activeEval(c,'document.getElementById("confirmBox").open'),'clear confirmation');
 await approve(c);
 await until(async()=>!(await record(c,quick.id)),'completed cleared');
 assert.ok(fs.existsSync(quick.path));assert.equal((await record(c,slow.id)).state,'paused');
 await act(c,slow.id,'resume');
 await until(async()=> (await record(c,slow.id)).state==='progressing','resumed download');
 await until(async()=> (await record(c,slow.id)).state==='completed','slow full completed',30000);
 assert.equal(fs.readFileSync(slow.path).compare(payload),0);
 await screenshot(c,'downloads-completed');
 pass('real pause freezes bytes, confirmation clears only finished history and retains file, resume binary exact');
 // Start another transfer and cancel explicitly.
 await nav(c,base+'/next');await activeEval(c,'document.getElementById("slow").click();true');
 const another=await until(async()=> (await rows(c)).find(r=>r.active&&r.id!==slow.id),'second live');
 await internal(c,'downloadsBtn','downloads.html');
 await until(()=>activeEval(c,`!!document.querySelector('[data-id="${another.id}"]')`),'cancel card');
 assert.equal(await c.ev(`window.kbrowser.controlDownload(${JSON.stringify(another.id)},'cancel',false)`),false);
 await act(c,another.id,'cancel');await until(()=>activeEval(c,'document.getElementById("confirmBox").open'),'cancel confirmation');await approve(c);
 await until(async()=> (await record(c,another.id)).state==='cancelled','download cancelled');
 assert.equal(await c.ev(`window.kbrowser.removeDownload(${JSON.stringify(another.id)},false)`),false);
 await act(c,another.id,'remove');await until(()=>activeEval(c,'document.getElementById("confirmBox").open'),'remove confirmation');await approve(c);
 await until(async()=>!(await record(c,another.id)),'cancelled record removed');
 pass('cancel requires explicit confirmation; remove only record; no file deletion by manager');
 // Switch profile while a third download is active. Ensure ownership gates.
 await nav(c,base+'/next');await activeEval(c,'document.getElementById("slow").click();true');
 const third=await until(async()=> (await rows(c)).find(r=>r.active&&r.id!==slow.id),'third live');
 const owner=(await c.ev('window.kbrowser.listProfiles()')).activeProfileId;
 await c.ev('window.kbrowser.setSettings({startupMode:"restore"})');
 const other=await c.ev('window.kbrowser.createProfile("Private QA").then(p=>p.profiles.at(-1).id)');
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(other)+')').catch(()=>{});c.close();await delay(650);
 c=await chrome();await ready(c);
 assert.equal((await c.ev('window.kbrowser.getSettings()')).searchEngine,'google');
 assert.equal((await rows(c)).length,0);
 assert.equal(await c.ev(`window.kbrowser.controlDownload(${JSON.stringify(third.id)},'cancel',true)`),false);
 await c.ev('window.kbrowser.switchProfile('+JSON.stringify(owner)+')').catch(()=>{});c.close();await delay(650);
 c=await chrome();await until(async()=> (await c.ev('window.kbrowser.getSettings()')).searchEngine==='custom','owner restored');
 await until(async()=> (await record(c,third.id)).state==='completed','owner transfer completes',30000);
 assert.equal(fs.readFileSync(third.path).compare(payload),0);
 pass('download and search profile isolation; switch keeps owner transfer alive');
 await stop(c);launch('relaunch-packaged');c=await chrome();
 await until(async()=> (await c.ev('window.kbrowser.getSettings()')).searchEngine==='custom','search restart');
 assert.equal((await c.ev('window.kbrowser.getFilterStatus()')).source,'cache');
 assert.equal((await rows(c)).filter(r=>r.state==='completed').length,2);
 pass('restart restores filter cache, custom search, completed records');
 await stop(c);console.log('ALL 1.3 CORE SMOKE PASSED');
}catch(err){console.error(err.stack||err);if(proc){proc.kill('SIGTERM');await Promise.race([once(proc,'exit'),delay(3000)]);}process.exitCode=1;}
finally{server.closeAllConnections();server.close();}
