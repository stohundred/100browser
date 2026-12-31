'use strict';

// Bundled, isolated-world document styling only. No network, cookies, user
// content, privileged bridge, remote code, or whole-page/image inversion.
// Native prefers-color-scheme is set first; this is a best-effort fallback
// for authored styles that stay hard-coded to the opposite appearance.
function websiteColorMode(mode) {
  const key='__100BrowserWebsiteColors_v1';
  if (globalThis[key]) {
    if(globalThis[key].mode===mode) {globalThis[key].rescan();return {fallback:globalThis[key]?.fallback===true};}
    globalThis[key].dispose();
  }
  if(mode!=='dark'&&mode!=='light') return {fallback:false};
  const dark=mode==='dark';
  const attr='data-100browser-site-'+Math.random().toString(36).slice(2,11);
  const docs=new Map(), tracked=new Map(), queued=new Map(), queue=[];
  let stopped=false,scheduled=null;
  const skip=new Set(['IMG','PICTURE','VIDEO','AUDIO','CANVAS','SVG','MATH','OBJECT','EMBED','IFRAME','SCRIPT','STYLE','LINK','META','HEAD','NOSCRIPT','TEMPLATE','SOURCE','TRACK']);
  const darkBase=[24,25,27,1],lightBase=[245,246,248,1];
  const base=dark?darkBase:lightBase;
  const effective=new WeakMap(), signatures=new WeakMap();
  const maxTracked=30000,maxRules=8000;
  const alpha=c=>c?.[3]||0;
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  function parse(s) {
    if(!s||s==='transparent')return [0,0,0,0];
    const m=s.match(/^rgba?\(\s*([\d.]+)%?[,\s]+([\d.]+)%?[,\s]+([\d.]+)%?(?:\s*[,/]\s*([\d.]+)%?)?\s*\)$/i);
    if(m) {
      const pct=s.slice(0,s.lastIndexOf(')')).split(/[\s,\/]+/).slice(0,3).some(v=>v.endsWith('%'));
      const a=m[4]==null?1:Number(m[4])*(s.match(/[/,]\s*[\d.]+%\s*\)$/)?0.01:1);
      return [clamp(+m[1]*(pct?2.55:1),0,255),clamp(+m[2]*(pct?2.55:1),0,255),clamp(+m[3]*(pct?2.55:1),0,255),clamp(a)];
    }
    const wide=s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/i);
    return wide?[clamp(+wide[1])*255,clamp(+wide[2])*255,clamp(+wide[3])*255,clamp(wide[4]==null?1:+wide[4])]:null;
  }
  const stringify=c=>`rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${Math.round(c[3]*1000)/1000})`;
  const luminance=c=>c.slice(0,3).map(v=>{v=v/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const mix=(a,b,t)=>[a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t,a[2]*(1-t)+b[2]*t,a[3]];
  const blend=(fg,bg)=>[fg[0]*fg[3]+bg[0]*(1-fg[3]),fg[1]*fg[3]+bg[1]*(1-fg[3]),fg[2]*fg[3]+bg[2]*(1-fg[3]),1];
  const different=(a,b)=>!!a&&!!b&&Math.max(...a.slice(0,3).map((v,i)=>Math.abs(v-b[i])))>=2;
  function background(c,accent=false) {
    if(!c||!alpha(c))return c;
    const hi=Math.max(...c.slice(0,3)),lo=Math.min(...c.slice(0,3)),brightness=(hi+lo)/510,sat=(hi-lo)/255;
    if(accent&&sat>.35&&hi-lo>75)return c; // colored action buttons/status badges
    if(dark) {
      if(brightness<=.44)return c;
      const level=24+51*Math.sqrt(1-brightness);
      return [clamp(level+(c[0]-hi)*.15,12,84),clamp(level+(c[1]-hi)*.15,12,84),clamp(level+(c[2]-hi)*.15,12,84),c[3]];
    }
    if(brightness>=.60)return c;
    const level=250-59*Math.sqrt(brightness);
    return [clamp(level-(hi-c[0])*.17,165,255),clamp(level-(hi-c[1])*.17,165,255),clamp(level-(hi-c[2])*.17,165,255),c[3]];
  }
  function foreground(c,bg) {
    if(!c||!alpha(c))return c;
    if(contrast(blend(c,bg),bg)>=4.3)return c;
    const white=[241,242,245,c[3]],black=[24,25,28,c[3]];
    const endpoint=contrast(white,bg)>=contrast(black,bg)?white:black;
    for(let i=1;i<=10;i++){const v=mix(c,endpoint,i/10);if(contrast(blend(v,bg),bg) >=6.4)return v;}
    return endpoint;
  }
  function border(c,bg) {
    if(!c||alpha(c)<.05)return c;
    const lum=luminance(bg),v=luminance(c);
    if(dark&&lum<.22&&v>.42)return mix(c,[55,57,61,c[3]],.72);
    if(!dark&&lum>.35&&v<.24)return mix(c,[165,168,172,c[3]],.72);
    return c;
  }
  const colorPattern=/(?:rgba?\([^)]+\)|color\(srgb\s+[^)]+\))/gi;
  function gradient(s,accent) {
    if(!s||!s.includes('gradient('))return s;
    // Never rewrite URL-backed pixels, even with a CSS gradient overlay.
    if(/url\(/i.test(s))return s;
    return s.replace(colorPattern,v=>{const c=parse(v),n=background(c,accent);return different(c,n)?stringify(n):v;});
  }
  // Do not re-paint sites which already implement the requested native
  // theme. Confirm actual backgrounds, not just their declared scheme.
  // On SPA/native theme toggles do a cheap viewport sample before deciding
  // whether the fallback is needed.
  function nativeMatches(){
    const html=document.documentElement;
    if(!html||!document.body)return false;
    const declared=getComputedStyle(html).colorScheme.split(/\s+/);
    if(!declared.includes(mode))return false;
    function bgAt(element) {
      for(let e=element;e;e=e.parentElement) {
        if(e.namespaceURI!=='http://www.w3.org/1999/xhtml'||skip.has(e.tagName))continue;
        const c=parse(getComputedStyle(e).backgroundColor);
        if(c&&alpha(c)>.7)return c;
      }
      return base;
    }
    const matches=c=>dark?luminance(c)<.28:luminance(c)>.28;
    if(!matches(bgAt(document.body)))return false;
    let wrong=0,total=0;
    for(const x of [.17,.50,.83])for(const y of [.16,.42,.68,.87]){
      const el=document.elementFromPoint(Math.floor(innerWidth*x),Math.floor(innerHeight*y));
      if(!el)continue;
      total++;if(!matches(bgAt(el)))wrong++;
    }
    if(total&&wrong/total>.20)return false;
    // A site can declare a native theme but leave a substantial card,
    // gradient/sidebar hard-coded. Sample visible structural surfaces too;
    // ignore small badges and URL-backed images rather than recoloring logos.
    let examined=0;
    const nodes=document.querySelectorAll('main,aside,header,footer,nav,section,article,div,dialog,form,table');
    for(const el of nodes){
      if(examined++>=120)break;
      const r=el.getBoundingClientRect();
      if(r.width*r.height<2400||r.bottom<=0||r.right<=0||r.top>=innerHeight||r.left>=innerWidth)continue;
      const cs=getComputedStyle(el);
      if(cs.visibility==='hidden'||cs.display==='none')continue;
      const bg=parse(cs.backgroundColor);
      if(bg&&alpha(bg)>.75&&!matches(bg)&&Math.max(...bg.slice(0,3))-Math.min(...bg.slice(0,3))<85)return false;
      if(cs.backgroundImage?.includes('gradient(')&&!/url\(/i.test(cs.backgroundImage)){
        const colors=(cs.backgroundImage.match(colorPattern)||[]).map(parse).filter(c=>c&&alpha(c)>.75);
        if(colors.length&&colors.filter(c=>!matches(c)).length/colors.length>=.75)return false;
      }
    }
    return true;
  }
  if(nativeMatches()){
    let check=null,last=0,closed=false;
    const lightCheck=()=>{
      if(closed||check!==null)return;
      // Coalesce frequent native page mutations; sample at most 3x/sec.
      check=setTimeout(()=>{
        check=null;if(closed)return;last=Date.now();
        if(!nativeMatches()){globalThis[key]?.dispose();websiteColorMode(mode);}
      },Math.max(0,350-(Date.now()-last)));
    };
    const observer=new MutationObserver(lightCheck);
    observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','data-theme','data-color-mode','data-color-scheme']});
    const media=matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change',lightCheck);
    globalThis[key]={mode,fallback:false,rescan:lightCheck,dispose(){
      closed=true;observer.disconnect();if(check!==null)clearTimeout(check);
      media.removeEventListener('change',lightCheck);delete globalThis[key];
    }};
    return {fallback:false};
  }

  function scopeFor(root) {
    if(docs.has(root))return docs.get(root);
    if(docs.size>=40)return null;
    const doc=root.nodeType===9?root:root.ownerDocument;
    try{
      const sheet=new doc.defaultView.CSSStyleSheet();
      root.adoptedStyleSheets=[...root.adoptedStyleSheets,sheet];
      const observer=new MutationObserver(records=>changed(records,root));
      observer.observe(root,{subtree:true,childList:true,attributes:true});
      const state={root,sheet,observer,rules:new Map(),load:null};
      if(root.nodeType===9){
        state.load=e=>{
          if(e.target?.tagName==='IFRAME')followFrame(e.target);
          else if(e.target?.tagName==='LINK')enqueue(root);
        };
        root.addEventListener('load',state.load,true);
      }
      docs.set(root,state);return state;
    }catch{return null;}
  }
  function relevantStyle(el) {
    if(!el.style)return '';
    let out='';
    for(let i=0;i<Math.min(el.style.length,120);i++){
      const p=el.style[i];if(/^(?:--|background|color$|color-scheme$|border|outline|fill$|stroke$)/.test(p))out+=p+'='+el.style.getPropertyValue(p)+';';
    }
    return out;
  }
  function changed(records,root) {
    if(stopped)return;
    for(const r of records){
      if(r.type==='attributes') {
        if(r.attributeName===attr||r.target.tagName==='SVG')continue;
        if(r.attributeName==='style'){
          const sig=relevantStyle(r.target);if(signatures.get(r.target)===sig)continue;signatures.set(r.target,sig);
        }
        if(r.attributeName==='src'&&r.target.tagName==='IFRAME'){followFrame(r.target);continue;}
        if(r.attributeName==='class'||r.attributeName==='style'||r.attributeName?.startsWith('data-')||r.attributeName==='hidden')enqueue(r.target);
      } else {
        for(const n of r.addedNodes) {
          if(n.nodeType!==1)continue;
          if(n.tagName==='STYLE'||n.tagName==='LINK')enqueue(root);
          else enqueue(n);
        }
        if(r.target?.tagName==='STYLE') enqueue(root);
      }
    }
    if(tracked.size>maxTracked*.85)for(const el of tracked.keys())if(!el.isConnected)tracked.delete(el);
  }
  function followFrame(el) {
    // Same-origin child documents only; cross-origin/opaque frames remain
    // handled by Chromium's native renderer when it supports the emulation.
    try{const doc=el.contentDocument;if(doc?.documentElement)enqueue(doc);}catch{}
  }
  function enqueue(root) {
    if(stopped||!root||queued.has(root)||queue.length>800)return;
    if(root.nodeType===1&&!root.isConnected)return;
    // Existing ancestor scan already contains this subtree.
    for(let p=root.parentNode;p;p=p.parentNode)if(queued.has(p))return;
    const doc=root.nodeType===9?root:root.ownerDocument;
    const walker=doc.createTreeWalker(root,NodeFilter.SHOW_ELEMENT,{acceptNode(el){
      return el.namespaceURI!=='http://www.w3.org/1999/xhtml'||(skip.has(el.tagName)&&el.tagName!=='IFRAME')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
    }});
    const item={root,walker,first:root.nodeType===1?root:null,seen:0};
    queued.set(root,item);queue.push(item);schedule();
  }
  function schedule(){
    if(stopped||scheduled!==null)return;
    scheduled=requestIdleCallback(run,{timeout:65});
  }
  function run(deadline) {
    scheduled=null;
    if(stopped)return;
    const start=performance.now();let count=0;
    while(queue.length&&count<180&&(count<12||(performance.now()-start<7&&deadline.timeRemaining()>0))) {
      const q=queue[0],el=q.first||q.walker.nextNode();q.first=null;
      if(!el||q.seen++>=maxTracked||q.root.nodeType===1&&!q.root.isConnected){queue.shift();queued.delete(q.root);continue;}
      count++;styleElement(el);
    }
    if(queue.length)schedule();
  }
  function setRules(el,sc,normal,pseudoBefore,pseudoAfter) {
    const fingerprint=[normal,pseudoBefore,pseudoAfter].join('|');
    if(!normal&&!pseudoBefore&&!pseudoAfter) {el.removeAttribute(attr);tracked.delete(el);return;}
    let id=sc.rules.get(fingerprint);
    if(id===undefined){
      if(sc.rules.size>=maxRules)return;
      id='c'+sc.rules.size;
      // Attribute selector alone is low-specificity; :is() specificity makes
      // authored stylesheet !important rules overridable, but preserves inline
      // !important (avoid silently mutating the site's actual style state).
      const sel=`:is(#not-a-100browser-site-id,[${attr}="${id}"]):is(#not-a-100browser-site-id,[${attr}="${id}"]):is(#not-a-100browser-site-id,[${attr}="${id}"])`;
      try{
        if(normal)sc.sheet.insertRule(sel+'{'+normal+'}',sc.sheet.cssRules.length);
        if(pseudoBefore)sc.sheet.insertRule(sel+'::before{'+pseudoBefore+'}',sc.sheet.cssRules.length);
        if(pseudoAfter)sc.sheet.insertRule(sel+'::after{'+pseudoAfter+'}',sc.sheet.cssRules.length);
      }catch{return;}
      sc.rules.set(fingerprint,id);
    }
    if(tracked.size>=maxTracked&&!tracked.has(el))return;
    el.setAttribute(attr,id);tracked.set(el,true);
  }
  function styleRules(cs,parent,accent,root=false,skipText=false) {
    const props=[];
    const put=(name,value)=>props.push(name+':'+value+'!important;');
    let c=parse(cs.backgroundColor),b=background(c,accent);
    const effectiveBg=alpha(b)>0?blend(b,parent):parent;
    if(different(c,b))put('background-color',stringify(b));
    if(root&&alpha(c)===0)put('background-color',stringify(base));
    const image=gradient(cs.backgroundImage,accent);
    if(image!==cs.backgroundImage)put('background-image',image);
    if(!skipText) {
      const text=parse(cs.color),fg=foreground(text,effectiveBg);
      if(different(text,fg))put('color',stringify(fg));
    }
    for(const side of ['top','right','bottom','left']) {
      if(cs.getPropertyValue('border-'+side+'-style')==='none')continue;
      const old=parse(cs.getPropertyValue('border-'+side+'-color')),next=border(old,effectiveBg);
      if(different(old,next))put('border-'+side+'-color',stringify(next));
    }
    if(root||cs.colorScheme.includes('only'))put('color-scheme',mode);
    return [props.join(''),effectiveBg];
  }
  function styleElement(el) {
    if(stopped||!el.isConnected||el.namespaceURI!=='http://www.w3.org/1999/xhtml')return;
    if(el.tagName==='IFRAME'){followFrame(el);return;}
    if(el.shadowRoot){scopeFor(el.shadowRoot);enqueue(el.shadowRoot);}
    if(skip.has(el.tagName))return;
    const scope=scopeFor(el.getRootNode());if(!scope)return;
    const wnd=el.ownerDocument.defaultView;if(!wnd)return;
    // Remove only our own selector before reading the author's computed color.
    // Parent colors stay transformed so transparent descendants can be assessed
    // in the actual resulting context.
    if(el.hasAttribute(attr))el.removeAttribute(attr);
    const root=el===el.ownerDocument.documentElement;
    let cs;
    try{cs=wnd.getComputedStyle(el);}catch{return;}
    if(cs.display==='none'||cs.visibility==='hidden')return;
    const parent=el.parentElement||el.getRootNode().host;
    const p=effective.get(parent)||base;
    const accent=el.matches('button,a,[role="button"],[role="status"],input[type="button"],input[type="submit"]');
    const [normal,bg]=styleRules(cs,p,accent,root);
    effective.set(el,bg);
    signatures.set(el,relevantStyle(el));
    const pseudo=which=>{
      try{const pc=wnd.getComputedStyle(el,which);return pc.content==='none'||pc.content==='normal'?'':styleRules(pc,bg,false,false)[0];}catch{return '';}
    };
    setRules(el,scope,normal,pseudo('::before'),pseudo('::after'));
  }
  // Synchronous visible-root hint, then bounded idle traversal of the page.
  // No interval or hot continuous whole-DOM scan.
  function rescan() {
    if(stopped)return;
    scopeFor(document);
    if(document.documentElement) {
      styleElement(document.documentElement);
      if(document.body)styleElement(document.body);
    }
    enqueue(document);
  }
  const rescanVisible=()=>{if(document.visibilityState==='visible')rescan();};
  function onThemeMedia(){rescan();}
  const media=matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change',onThemeMedia);
  document.addEventListener('visibilitychange',rescanVisible);
  globalThis[key]={mode,fallback:true,rescan,dispose(){
    stopped=true;if(scheduled!==null)cancelIdleCallback(scheduled);
    queue.length=0;queued.clear();
    media.removeEventListener('change',onThemeMedia);
    document.removeEventListener('visibilitychange',rescanVisible);
    for(const {root,sheet,observer,load} of docs.values()){
      observer.disconnect();
      if(load)root.removeEventListener('load',load,true);
      try{root.adoptedStyleSheets=root.adoptedStyleSheets.filter(s=>s!==sheet);}catch{}
    }
    for(const el of tracked.keys())try{el.removeAttribute(attr);}catch{}
    docs.clear();tracked.clear();delete globalThis[key];
  }};
  rescan();return {fallback:true};
}
module.exports=websiteColorMode;
