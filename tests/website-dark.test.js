'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {EventEmitter} = require('node:events');
const dark = require('../website-dark');
const privacy = require('../ipc-policy');
const wait = () => new Promise(r=>setImmediate(r));

test('scheme, normalized exact host, and global mode / site exceptions',()=>{
  const settings={websiteDarkMode:false,websiteDarkExceptions:['example.com']};
  assert.deepEqual(dark.siteState(settings,'https://example.com/a'), {available:true,enabled:false});
  assert.equal(dark.toggleSite(settings,'https://EXAMPLE.COM/a'),true);
  assert.deepEqual(settings,{websiteDarkMode:true,websiteDarkExceptions:[]});
  assert.equal(dark.toggleSite(settings,'http://example.com:8080/b'),false);
  assert.deepEqual(settings.websiteDarkExceptions,['example.com']);
  assert.equal(dark.siteState(settings,'https://example.com./a').enabled,false);
  assert.equal(dark.siteState(settings,'https://www.example.com/a').enabled,true);
  assert.equal(dark.siteState(settings,'https://evil-example.com/a').enabled,true);
  for(const url of ['file:///tmp/a','about:blank','https://user:pass@example.com','javascript:alert(1)','not a URL']) {
    assert.deepEqual(dark.siteState(settings,url), {available:false,enabled:false});
    const copy=structuredClone(settings);
    assert.equal(dark.toggleSite(settings,url),false);
    assert.deepEqual(settings,copy);
  }
  assert.deepEqual(privacy.validatedPatch({websiteDarkMode:'yes',websiteDarkExceptions:['*.example.com']}),{});
  assert.deepEqual(privacy.validatedPatch({websiteDarkMode:true,websiteDarkExceptions:['example.com','[::1]']}),{websiteDarkMode:true,websiteDarkExceptions:['example.com','[::1]']});
});

test('only native commands, serialized live update and per-document lifecycle',async()=>{
  const settings={websiteDarkMode:false, websiteDarkExceptions:[]};
  const wc=new EventEmitter();
  let url='https://example.com/a', attached=false, dead=false;
  wc.getURL=()=>url;wc.isDestroyed=()=>dead;
  const db=wc.debugger=new EventEmitter();
  const commands=[];
  db.isAttached=()=>attached;
  db.attach=()=>{attached=true;commands.push('attach');};
  db.detach=()=>{attached=false;commands.push('detach');db.emit('detach');};
  db.sendCommand=async(name,payload)=>{assert.equal(name,'Emulation.setAutoDarkModeOverride');commands.push(payload.enabled);};
  const ctrl=dark.attach(wc,()=>settings);
  await wait();
  assert.deepEqual(commands,[]);
  settings.websiteDarkMode=true;ctrl.refresh();await wait();
  assert.deepEqual(commands,['attach',true]);
  wc.emit('did-navigate-in-page',{isMainFrame:true,url:'https://example.com/a#part'});
  await wait();assert.deepEqual(commands,['attach',true]);
  // An unrelated frame does not change the top page.
  wc.emit('did-start-navigation',{isMainFrame:false,url:'about:blank'});
  await wait();assert.deepEqual(commands,['attach',true]);
  wc.emit('did-start-navigation',{isMainFrame:true,url:'https://other.test/a'});
  url='https://other.test/a';wc.emit('did-navigate',{},url);
  await wait();assert.deepEqual(commands,['attach',true,true]);
  settings.websiteDarkExceptions=['other.test'];ctrl.refresh();await wait();
  assert.deepEqual(commands,['attach',true,true,false,'detach']);
  url='https://example.com/b';wc.emit('did-navigate',{},url);await wait();
  assert.deepEqual(commands,['attach',true,true,false,'detach','attach',true]);
  url='file:///tmp/settings.html';wc.emit('did-navigate',{},url);await wait();
  assert.deepEqual(commands,['attach',true,true,false,'detach','attach',true,false,'detach']);
  dead=true;wc.emit('destroyed');ctrl.refresh();await wait();assert.equal(commands.at(-1),'detach');
});

test('rapid disable during an in-flight native command converges to disabled',async()=>{
  const settings={websiteDarkMode:true, websiteDarkExceptions:[]};
  const wc=new EventEmitter();wc.getURL=()=> 'https://fixture.test/';wc.isDestroyed=()=>false;
  const db=wc.debugger=new EventEmitter();let attached=false,resolve;
  const commands=[];
  db.isAttached=()=>attached;db.attach=()=>{attached=true;};db.detach=()=>{attached=false;db.emit('detach');};
  db.sendCommand=(_name,{enabled})=>{commands.push(enabled);return enabled?new Promise(r=>{resolve=r;}):Promise.resolve();};
  const ctrl=dark.attach(wc,()=>settings);
  settings.websiteDarkMode=false;ctrl.refresh();resolve();await wait();
  assert.deepEqual(commands,[true,false]);assert.equal(attached,false);
});
