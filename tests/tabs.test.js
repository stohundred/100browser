'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const tabs=require('../tab-state');
const {INTERNAL_URLS}=require('../navigation');
const fav=require('../favicon');
const {validatedPatch}=require('../ipc-policy');
test('1.1 string-only session migrates without URL/order/selected-tab loss',()=>{
  const old=['https://example.org/','file:///home/qa/100browser/settings.html','https://qa.test/path'];
  const s=tabs.normalizedSession(old,undefined,1);
  assert.deepEqual(s.tabs,[old[0],INTERNAL_URLS[1],old[2]]);
  assert.equal(s.activeIndex,1);
  assert.deepEqual(s.meta,[tabs.meta(),tabs.meta(),tabs.meta()]);
});
test('pinned order, active identity, mute, and pinned startup independent of home/restore',()=>{
 const s=tabs.normalizedSession(['https://a.test/','javascript:alert(1)','https://b.test/','https://c.test/'],[{muted:true},{},{pinned:true,title:'B'},{pinned:true}],0);
 assert.deepEqual(s.tabs,['https://b.test/','https://c.test/','https://a.test/']);
 assert.equal(s.activeIndex,2);assert.equal(s.meta[2].muted,true);
 const home=tabs.startup(s,{startupMode:'home'});
 assert.deepEqual(home.urls,['https://b.test/','https://c.test/',INTERNAL_URLS[0]]);
 assert.equal(home.meta[0].pinned,true);assert.equal(home.activeIndex,2);
 assert.deepEqual(tabs.startup(s,{startupMode:'restore'}).urls,s.tabs);
 assert.deepEqual(tabs.startup(s,{startupMode:'home'},true).urls,s.tabs);
});
test('recent rows retained with sanitized state and current internal path',()=>{
 const r=tabs.recentRecord({url:'file:///old/downloads.html',title:'Downloads',pinned:true,muted:true,index:12},{newId:true});
 assert.equal(r.url,INTERNAL_URLS[3]);assert.ok(r.id);assert.equal(r.pinned,true);
 assert.deepEqual(tabs.recentList([r,r,{id:'x',url:'file:///etc/passwd'}]),[r]);
 assert.equal(tabs.recentRecord({url:'javascript:alert(1)'},{newId:true}),null);
});
test('favicon accepts only bounded raster and same-origin network',()=>{
 const data='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,1,2]).toString('base64');
 assert.equal(fav.rasterData(data),data);
 assert.equal(fav.rasterData('data:image/svg+xml;base64,PHN2Zz4='),null);
 assert.equal(fav.candidate('https://x.test/page','https://x.test/favicon.png'),'https://x.test/favicon.png');
 assert.equal(fav.candidate('https://x.test/page','http://x.test/favicon.png'),null);
 assert.equal(fav.candidate('https://x.test/page','http://127.0.0.1/private'),null);
});
test('appearance and newtab options persist only recognized enum/colors',()=>{
 const valid={theme:'arctic',appearanceStyle:'retro',newtabLayout:'left',quickLinkStyle:'tiles',bgStyle:'winter',garland:true,snowfall:true,reduceMotion:true,customTheme:{bg0:'#112233',bg1:'#223344',text:'#ffffff',muted:'#dddddd',accent:'#aabbcc',accent2:'#eeffee'}};
 assert.deepEqual(validatedPatch(valid),valid);
 assert.deepEqual(validatedPatch({appearanceStyle:'external',bgStyle:'none',customTheme:{bg0:'url(evil)'}}),{});
 assert.deepEqual(validatedPatch({appearanceStyle:'chrome-classic',classicPalette:'dark',classicNewtab:false}),{appearanceStyle:'chrome-classic',classicPalette:'dark',classicNewtab:false});
 assert.deepEqual(validatedPatch({classicPalette:'url(evil)',classicNewtab:'yes'}),{});
});
