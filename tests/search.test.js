'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../search');
const {validatedPatch}=require('../ipc-policy');
test('all selected engines encode same query correctly and retain default Google',()=>{
  const q='hello & мир / +#';
  for(const [id,e] of Object.entries(S.ENGINES)){
    const url=new URL(S.search(q,{searchEngine:id}));
    assert.equal(url.hostname,new URL(e.template).hostname);
    assert.ok([...url.searchParams.values()].includes(q));
  }
  assert.equal(new URL(S.search('abc',{})).hostname,'www.google.com');
  assert.equal(S.search('bar baz',{searchEngine:'custom',customSearchUrl:'https://example.org/s/%s?a=%s'}),'https://example.org/s/bar%20baz?a=bar%20baz');
});
test('input resolution handles web/local/IPv6, IDN, queries and unsafe templates',()=>{
  const opts={searchEngine:'brave'};
  assert.equal(S.resolve('localhost:8080/foo',opts),'http://localhost:8080/foo');
  assert.equal(S.resolve('[::1]:8000',opts),'http://[::1]:8000/');
  assert.equal(S.resolve('example.com/page?q=1',opts),'https://example.com/page?q=1');
  assert.equal(S.resolve('пример.рф',opts),'https://xn--e1afmkfd.xn--p1ai/');
  assert.equal(new URL(S.resolve('two words',opts)).hostname,'search.brave.com');
  assert.equal(new URL(S.resolve('javascript:alert(1)',opts)).hostname,'search.brave.com');
  for(const v of ['file:///tmp/%s','javascript:%s','https://%s.example.com/','https://user:pass@example.com/?q=%s','https://example.org/path','https://example.org/\\@bad?q=%s','https://example.org/?q= %s']){
    assert.equal(S.template(v),'');assert.equal(Object.hasOwn(validatedPatch({customSearchUrl:v}),'customSearchUrl'),false);
  }
  // Existing append-query templates migrate, without losing custom provider.
  assert.deepEqual(S.normalize({searchEngine:'custom',customSearchUrl:'https://example.org/?q='}),{searchEngine:'custom',customSearchUrl:'https://example.org/?q=%s'});
  assert.equal(S.normalize({searchEngine:'custom',customSearchUrl:'javascript:abc'}).searchEngine,'google');
});
