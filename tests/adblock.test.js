const test=require('node:test');
const assert=require('node:assert/strict');
const{FiltersEngine}=require('@ghostery/adblocker');
const{loadEngine,decision,cosmetics,enabled}=require('../adblock');
const {webUrl,guestUrl,internalPage,INTERNAL_URLS,resolveStart}=require('../navigation');
const {validatedPatch,avatar}=require('../ipc-policy');
const engine=loadEngine();
const source='https://example.org/';
const req=(url,type='script',origin=source)=>({url,resourceType:type,initiatorOrigin:origin});
test('bundled lists block real ad requests and trackers; preserve main navigation',()=>{
 assert.equal(decision(engine,req('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'),source,{}),true);
 assert.equal(decision(engine,req('https://www.google-analytics.com/analytics.js'),source,{}),true);
 assert.equal(decision(engine,req('https://example.org/app.js'),source,{}),false);
 assert.equal(decision(engine,req('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js','mainFrame'),source,{}),false);
});
test('ABP semantics: domain boundaries, request types, exceptions, third party',()=>{
 const f=FiltersEngine.parse('||ads.example.com^$script,third-party\n@@||ads.example.com/ok.js$script,domain=allowed.test');
 assert.equal(decision(f,req('https://ads.example.com/bad.js'),'https://example.org',{}),true);
 assert.equal(decision(f,req('https://notads.example.com/bad.js'),'https://example.org',{}),false);
 assert.equal(decision(f,req('https://ads.example.com/bad.js','image'),'https://example.org',{}),false);
 assert.equal(decision(f,req('https://ads.example.com/bad.js','script','https://shop.example.com'),'https://shop.example.com',{}),false);
 assert.equal(decision(f,req('https://ads.example.com/ok.js','script','https://allowed.test'),'https://allowed.test',{}),false);
});
test('per-site and global disables cover network and cosmetic rules',()=>{
 const f=FiltersEngine.parse('||ads.example.com^\n##.test-ad\nexample.org##.site-ad\nexample.org#@#.test-ad');
 const opts={adblockAllowlist:['example.org']};
 assert.equal(enabled(opts,'https://sub.example.org'),false);
 assert.equal(enabled(opts,'https://notexample.org'),true);
 assert.equal(decision(f,req('https://ads.example.com/ads'),source,opts),false);
 assert.equal(cosmetics(f,source,opts,{classes:['test-ad']}),'');
 assert.equal(enabled({adblockEnabled:false},source),false);
 assert.equal(enabled({},'file:///tmp/settings.html'),false);
 const specific=cosmetics(f,source,{});
 assert.match(specific,/\.site-ad/);
 const generic=cosmetics(f,'https://other.test',{},{classes:['test-ad']});
 assert.match(generic,/\.test-ad/);
 assert.doesNotMatch(cosmetics(f,source,{},{classes:['test-ad']}),/\.test-ad/);
});
test('browser IPC navigation and settings are constrained to exact paths and known values',()=>{
 assert.equal(internalPage(INTERNAL_URLS[0]),true);
 for(const u of ['https://example.org/newtab.html','file:///tmp/settings.html','file://evilhost/settings.html','javascript:alert(1)','data:text/html,foo','https://user:pass@example.org']) {
   assert.equal(internalPage(u),false);
   if(!u.startsWith('https://example.org'))assert.equal(guestUrl(u),null);
 }
 assert.equal(webUrl('http://127.0.0.1:9000'), 'http://127.0.0.1:9000/');
 assert.equal(resolveStart('example.org'),'https://example.org/');
 assert.equal(resolveStart('javascript:alert(1)'),null);
 assert.deepEqual(validatedPatch(JSON.parse('{"theme":"mono","uiScale":99,"adblockEnabled":false,"__proto__":{"x":1},"unknown":true}')),{theme:'mono',adblockEnabled:false});
 assert.equal(avatar('data:image/svg+xml;base64,aaaa'),'');
});
