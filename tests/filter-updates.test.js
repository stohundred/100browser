'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const F=require('../filter-updates');
const blocker=require('../adblock');
const bundled=blocker.readLists();
const baseline=F.checkPair(bundled);
function fixture(extra='||fixture-updater-ad.test^$script'){
  return bundled.map((text,i)=>text.replace(/^! Version: \d+$/m,'! Version: 20990101010'+i)+'\n'+(i===0?extra:'')+'\n');
}
test('filter input strictly checks sources, headers, sizes, pair and downgrade',async()=>{
  assert.deepEqual(baseline.map(v=>v.title),['EasyList','EasyPrivacy']);
  for(const bad of [null,'<html>error</html>',bundled[0].replace('! Title: EasyList','! Title: not ours'),bundled[0]+'\0','x'.repeat(F.MAX_BYTES+1)])
    assert.throws(()=>F.checkPair([bad,bundled[1]]));
  assert.throws(()=>F.checkPair([bundled[1],bundled[0]]));
  assert.throws(()=>F.checkPair(bundled,F.checkPair(fixture())));
  await assert.rejects(F.fetchList({url:'https://example.org/redirect'}));
  // No remote CSS body or scriptlets compiled/applied.
  const engine=blocker.loadEngine(['example.org##.ad\nexample.org##.foo:style(background:url(https://evil.test))\nexample.org##+js(evil)']);
  const css=blocker.cosmetics(engine,'https://example.org',{});
  assert.match(css,/\.ad/);assert.doesNotMatch(css,/evil|background|url\(/);
});
test('refresh commits exactly one validated pair off-thread; failures retain working engine and full cache',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'100browser-filter-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cache=path.join(dir,'pair.json'),fresh=fixture(),events=[];
  let active,calls=0,fail=false;
  const updater=new F.FilterUpdates(cache,{now:()=>123456789,onChange:s=>events.push(s.state),onEngine:e=>active=e,
    fetcher:async source=>{calls++;return fail&&source.title==='EasyPrivacy'?'malformed':fresh[F.SOURCES.indexOf(source)];}});
  updater.load();assert.equal(updater.snapshot().source,'bundled');
  const request={url:'https://fixture-updater-ad.test/check.js',resourceType:'script'};
  const blocked=()=>blocker.decision(active,request,'https://example.org',{});
  assert.equal(blocked(),false);assert.equal(updater.due(),true);
  const a=updater.refresh(),b=updater.refresh();assert.equal(a,b);
  const s=await a;assert.equal(s.state,'ready');assert.equal(s.source,'cache');assert.equal(calls,2);
  assert.equal(blocked(),true);assert.deepEqual(events,['updating','ready']);
  assert.equal(updater.due(),false);
  const prior=fs.readFileSync(cache,'utf8');
  fail=true;assert.equal((await updater.refresh()).state,'error');assert.equal(blocked(),true);
  assert.equal(fs.readFileSync(cache,'utf8'),prior);
  const restart=new F.FilterUpdates(cache);restart.load();assert.equal(restart.snapshot().source,'cache');
  fs.writeFileSync(cache,'broken');
  const fallback=new F.FilterUpdates(cache);fallback.load();assert.equal(fallback.snapshot().source,'bundled');
});
