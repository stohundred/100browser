/* Shared address/search resolver for the privileged chrome, new-tab and main process.
   Never treat a search template as permission to use non-web schemes or credentials. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BrowserSearch=api;})(globalThis,()=>{
  'use strict';
  const ENGINES=Object.freeze({
    google:{name:'Google',template:'https://www.google.com/search?q=%s'},
    duckduckgo:{name:'DuckDuckGo',template:'https://duckduckgo.com/?q=%s'},
    bing:{name:'Bing',template:'https://www.bing.com/search?q=%s'},
    brave:{name:'Brave Search',template:'https://search.brave.com/search?q=%s'},
    startpage:{name:'Startpage',template:'https://www.startpage.com/sp/search?query=%s'},
    ecosia:{name:'Ecosia',template:'https://www.ecosia.org/search?q=%s'}
  });
  function web(raw){
    if(typeof raw!=='string'||raw.length>16384)return null;
    try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)&&u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}
  }
  function template(raw,{legacy=false}={}){
    if(typeof raw!=='string'||!raw.trim()||raw.length>8192)return '';
    let t=raw.trim();
    if(!t.includes('%s')&&legacy)t+='%s'; // old stored templates appended query
    if(!t.includes('%s')||!/^https?:\/\//i.test(t)||/[\u0000-\u0020\u007f\\]/.test(t))return '';
    // Placeholder is allowed only in path/query/fragment, never authority.
    const authority=t.match(/^https?:\/\/([^/?#]*)/i)?.[1];
    if(!authority||authority.includes('%s')||authority.includes('@'))return '';
    if(!web(t.replaceAll('%s','test_query')))return '';
    return t;
  }
  function normalize(settings){
    const s=settings||{};
    const custom=template(s.customSearchUrl,{legacy:true});
    return {searchEngine:Object.hasOwn(ENGINES,s.searchEngine)?s.searchEngine:s.searchEngine==='custom'&&custom?'custom':'google',customSearchUrl:custom};
  }
  function search(query,settings){
    const s=normalize(settings);
    const t=s.searchEngine==='custom'?s.customSearchUrl:ENGINES[s.searchEngine].template;
    const encoded=encodeURIComponent(String(query).toWellFormed());
    return web(t.replaceAll('%s',encoded))||web(ENGINES.google.template.replace('%s',encoded));
  }
  function resolve(raw,settings){
    const v=String(raw||'').trim();
    if(!v)return null;
    const direct=web(v);if(direct)return direct;
    if(!/\s/.test(v)&&/^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[\da-f:]+\])(?::\d+)?(?:[/?#]|$)/i.test(v)){
      const local=web('http://'+v);if(local)return local;
    }
    if(!/\s/.test(v)&&/^[^/:?#]+\.[^/:?#]+(?::\d+)?(?:[/?#]|$)/.test(v)){
      const site=web('https://'+v);if(site)return site;
    }
    return search(v,settings);
  }
  function name(settings){const s=normalize(settings);return s.searchEngine==='custom'?new URL(s.customSearchUrl.replaceAll('%s','query')).hostname:ENGINES[s.searchEngine].name;}
  return {ENGINES,web,template,normalize,search,resolve,name};
});
