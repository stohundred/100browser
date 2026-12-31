'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {EventEmitter}=require('node:events');
const theme=require('../website-dark');
const privacy=require('../ipc-policy');
const wait=()=>new Promise(r=>setImmediate(r));
test('1.2 migration, distinct modes, exact-host pinned overrides and validation',()=>{
 const settings=theme.migrate({websiteThemeMode:'default',websiteThemeOverrides:[]},{websiteDarkMode:true,websiteDarkExceptions:['example.com']});
 assert.equal(settings.websiteThemeMode,'dark');
 assert.deepEqual(settings.websiteThemeOverrides,[{host:'example.com',mode:'default'}]);
 assert.deepEqual(theme.themeState(settings,'https://EXAMPLE.COM./a'),{available:true,mode:'default',globalMode:'dark',override:true});
 assert.equal(theme.themeState(settings,'https://www.example.com/a').mode,'dark');
 assert.equal(theme.setSiteMode(settings,'http://example.com:8080','dark').override,true);
 settings.websiteThemeMode='light';theme.applyPatch(settings,{websiteThemeMode:'light'});
 assert.equal(theme.themeState(settings,'https://example.com').mode,'dark');
 assert.equal(theme.themeState(settings,'https://other.test').mode,'light');
 theme.setSiteMode(settings,'https://example.com','inherit');
 assert.equal(theme.themeState(settings,'https://example.com').mode,'light');
 assert.deepEqual(settings.websiteThemeOverrides,[]);
 const copy=structuredClone(settings);
 assert.equal(theme.setSiteMode(settings,'file:///tmp/a','dark').available,false);
 assert.equal(theme.setSiteMode(settings,'https://example.com','invalid').mode,'light');
 assert.deepEqual(settings,copy);
 assert.deepEqual(privacy.validatedPatch({websiteDarkMode:'yes',websiteDarkExceptions:['*.example.com'],websiteThemeMode:'bogus',websiteThemeOverrides:[{host:'*.example.com',mode:'light'}]}),{});
 const valid={websiteThemeMode:'light',websiteThemeOverrides:[{host:'example.com',mode:'default'},{host:'[::1]',mode:'dark'}]};
 assert.deepEqual(privacy.validatedPatch(valid),valid);
 assert.equal(theme.themeState(settings,'https://user:pw@example.com').available,false);
});
test('legacy 1.2 dark setting hooks interoperate without losing explicit modes',()=>{
 const settings={websiteDarkMode:false,websiteDarkExceptions:['example.com']};
 assert.equal(theme.toggleSite(settings,'https://example.com'),true);
 assert.equal(settings.websiteThemeMode,'dark');assert.equal(settings.websiteDarkMode,true);assert.deepEqual(settings.websiteDarkExceptions,[]);
 assert.equal(theme.toggleSite(settings,'https://example.com'),false);
 assert.deepEqual(settings.websiteDarkExceptions,['example.com']);
 assert.equal(theme.themeState(settings,'https://www.example.com').mode,'dark');
 theme.setSiteMode(settings,'https://light.test','light');
 const patch={websiteDarkExceptions:[]};Object.assign(settings,patch);theme.applyPatch(settings,patch);
 assert.deepEqual(settings.websiteThemeOverrides,[{host:'light.test',mode:'light'}]);
});
function harness(settings){
 const wc=new EventEmitter(),db=wc.debugger=new EventEmitter();
 let url='https://fixture.test/a',attached=false,dead=false;
 const commands=[];
 wc.getURL=()=>url;wc.isDestroyed=()=>dead;
 wc.executeJavaScriptInIsolatedWorld=async(world,scripts)=>{
  assert.equal(world,10117);assert.equal(scripts.length,1);
  const mode=scripts[0].code.match(/\("(default|dark|light)"\)$/)?.[1];assert.ok(mode);
  commands.push('css:'+mode);return {fallback:true};
 };
 db.isAttached=()=>attached;db.attach=()=>{attached=true;commands.push('attach');};
 db.detach=()=>{attached=false;commands.push('detach');db.emit('detach');};
 db.sendCommand=async(name,data)=>{
  if(name==='Emulation.setEmulatedMedia')commands.push('media:'+(data.features[0]?.value||'default'));
  else if(name==='Emulation.setAutoDarkModeOverride')commands.push('native:'+data.enabled);
  else assert.fail(name);
 };
 return {wc,db,commands,ctrl:theme.attach(wc,()=>settings),navigate(u){url=u;wc.emit('did-navigate',{},u);},destroy(){dead=true;wc.emit('destroyed');}};
}
test('native preference + force-dark, bounded fallback for both modes, default cleanup',async()=>{
 const settings={websiteThemeMode:'default',websiteThemeOverrides:[]},h=harness(settings);await wait();
 assert.deepEqual(h.commands,[]);
 settings.websiteThemeMode='dark';h.ctrl.refresh();await wait();
 assert.deepEqual(h.commands,['attach','media:dark','native:true','css:dark']);
 settings.websiteThemeMode='light';h.ctrl.refresh();await wait();
 assert.deepEqual(h.commands.slice(-3),['media:light','native:false','css:light']);
 h.navigate('file:///tmp/internal.html');await wait();
 assert.deepEqual(h.commands.slice(-3),['media:default','native:false','detach']);
 h.navigate('https://fixture.test/b');await wait();
 assert.deepEqual(h.commands.slice(-4),['attach','media:light','native:false','css:light']);
 settings.websiteThemeMode='default';h.ctrl.refresh();await wait();
 assert.deepEqual(h.commands.slice(-4),['media:default','native:false','css:default','detach']);
 h.destroy();const n=h.commands.length;h.ctrl.refresh();await wait();assert.equal(h.commands.length,n);
});
test('rapid theme changes converge without duplicate current-page overrides',async()=>{
 const settings={websiteThemeMode:'dark',websiteThemeOverrides:[]},h=harness(settings);
 settings.websiteThemeMode='light';h.ctrl.refresh();settings.websiteThemeMode='default';h.ctrl.refresh();await wait();await wait();
 assert.equal(h.commands.at(-1),'detach');
 assert.ok(!h.db.isAttached());
});
