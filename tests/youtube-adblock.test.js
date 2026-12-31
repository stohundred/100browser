'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const blocker=require('../adblock');
const {YOUTUBE_COSMETIC,youtubeDocument}=require('../youtube-filter');
const {installYouTubePruner}=require('../webview-preload');

test('YouTube document policy has exact origin boundaries and follows both switches',()=>{
  for(const url of ['https://www.youtube.com/watch?v=abc','https://m.youtube.com/','https://youtube.com/','https://www.youtube-nocookie.com/embed/abc'])assert.equal(youtubeDocument(url),true);
  for(const url of ['https://youtube.com.example.com/','https://notyoutube.com/','https://accounts.google.com/','https://googlevideo.com/videoplayback','http://www.youtube.com/','https://name@youtube.com/'])assert.equal(youtubeDocument(url),false);
  const e=blocker.loadEngine(),url='https://www.youtube.com/watch?v=abc';
  assert.match(blocker.cosmetics(e,url,{}),/ytd-companion-slot-renderer/);
  assert.equal(blocker.cosmetics(e,url,{adblockEnabled:false}),'');
  assert.equal(blocker.cosmetics(e,url,{adblockAllowlist:['youtube.com']}),'');
  assert.doesNotMatch(blocker.cosmetics(e,'https://youtube.com.example.com/',{}),/ytd-companion-slot-renderer/);
  assert.doesNotMatch(YOUTUBE_COSMETIC,/#player-ads|\.ytp-ad-skip-button|#movie_player|video\s*\{/);
  for(const media of [
    {url:'https://www.youtube.com/youtubei/v1/player?test=1',resourceType:'xhr'},
    {url:'https://rr1---sn-test.googlevideo.com/videoplayback?id=fixture',resourceType:'media'}
  ])assert.equal(blocker.decision(e,{...media,initiatorOrigin:'https://www.youtube.com'},url,{}),false);
});
test('document-start pruner removes only recognized player ad metadata, preserves normal data and restores on disable',async()=>{
  // Real JavaScript semantics in a fresh VM world, no network or user state.
  const loc=new URL('https://www.youtube.com/watch?v=fixture');
  const sandbox=vm.createContext({URL,location:loc});
  vm.runInContext('globalThis.window=globalThis;',sandbox);
  const control=vm.runInContext('('+installYouTubePruner.toString()+')()',sandbox);
  assert.equal(typeof control,'function');
  const probe=vm.runInContext(`(()=>{
    var first={videoDetails:{videoId:'fixture'},streamingData:{formats:[{url:'/main.webm'}]},adPlacements:[1],adSlots:[2],playerAds:[3]};
    window.ytInitialPlayerResponse=first;
    const nested=JSON.parse('{"playerResponse":{"adSlots":[1],"videoDetails":{"videoId":"second"}}}');
    const unrelated=JSON.parse('{"adSlots":[1],"value":"ordinary"}');
    const parsed=JSON.parse('{"videoDetails":{"videoId":"third"},"streamingData":{"formats":[{"url":"/stream"}]},"adPlacements":[1]}');
    return [first,nested,unrelated,parsed];
  })()`,sandbox);
  assert.equal(probe[0].adPlacements,undefined);
  assert.equal(probe[0].adSlots,undefined);
  assert.equal(probe[0].playerAds,undefined);
  assert.equal(probe[0].streamingData.formats[0].url,'/main.webm');
  assert.equal(probe[1].playerResponse.adSlots,undefined);
  assert.equal(probe[2].adSlots.length,1);
  assert.equal(probe[3].streamingData.formats[0].url,'/stream');
  assert.equal(probe[3].adPlacements,undefined);
  control(false);
  assert.equal(vm.runInContext('JSON.parse(\'{"videoDetails":{"videoId":"third"},"adSlots":[1]}\').adSlots.length',sandbox),1);
  control(true);
  assert.equal(vm.runInContext('JSON.parse(\'{"videoDetails":{"videoId":"third"},"adSlots":[1]}\').adSlots',sandbox),undefined);
});
