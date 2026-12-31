// Original vector artwork for 100 Browser. One scene renderer is used for the live
// backdrop and the settings cards; no canvas, network assets or animation timer.
(() => {
  'use strict';
  const W=1600,H=900;
  const A='var(--accent)', B='var(--accent-2)', BG='var(--bg-0)', BG1='var(--bg-1)', TEXT='var(--text)';
  const ids=['aurora','mesh','grid','particles','waves','solid','winter','starfield','liquid','dawn','dots','ribbons'];
  let serial=0, pageScene=null;
  const n=x=>Math.round(x*100)/100;
  const seeded=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  const stop=(at,color,alpha=1)=>`<stop offset="${at}%" stop-color="${color}" stop-opacity="${alpha}"/>`;
  const radial=(id,stops,cx=50,cy=50,rx=50)=>`<radialGradient id="@${id}" cx="${cx}%" cy="${cy}%" r="${rx}%">${stops}</radialGradient>`;
  const linear=(id,x1,y1,x2,y2,stops)=>`<linearGradient id="@${id}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">${stops}</linearGradient>`;
  const use=id=>`url(#@${id})`;
  const rect=(x,y,w,h,fill,opacity=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${opacity}"/>`;
  const ellipse=(cx,cy,rx,ry,fill,opacity=1)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"/>`;
  const path=(d,fill,opacity=1)=>`<path d="${d}" fill="${fill}" opacity="${opacity}"/>`;
  const line=(d,stroke,width=1,opacity=1)=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const haze=(id,color,alpha=.4)=>radial(id,stop(0,color,alpha)+stop(33,color,alpha*.46)+stop(76,color,alpha*.13)+stop(100,color,0));
  const full=(fill,opacity=1)=>rect(0,0,W,H,fill,opacity);
  const svgLayer=(defs,markup,motion='')=>{
    const prefix='scene'+(++serial)+'-';
    // Each SVG gets unique paint-server ids (including multiple previews).
    const el=document.createElement('div');
    el.className='bg-layer'+(motion?' bg-motion '+motion:'');
    el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs>${defs.replaceAll('@',prefix)}</defs>${markup.replaceAll('@',prefix)}</svg>`;
    return el;
  };
  function base(c1=A,c2=B){
    const d=haze('a',c1,.22)+haze('b',c2,.18)+linear('back',0,0,100,100,stop(0,BG1)+stop(56,BG)+stop(100,BG1,.65));
    return svgLayer(d,full(use('back'))+ellipse(50,80,860,690,use('a'))+ellipse(1510,840,900,600,use('b')));
  }
  const star=(x,y,r,color,op)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${color}" opacity="${n(op)}"/>`;
  function wave(x0,y,w,amp,phase,cycles=1.4){
    const pts=[];for(let i=0;i<=38;i++){const t=i/38;pts.push([n(x0+t*w),n(y+Math.sin(t*Math.PI*2*cycles+phase)*amp+Math.sin(t*Math.PI*4+phase*.4)*amp*.27)]);}
    let d='M'+pts[0].join(' ');
    for(let i=1;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];d+=' Q'+a.join(' ')+' '+n((a[0]+b[0])/2)+' '+n((a[1]+b[1])/2);}
    return d+' L'+pts.at(-1).join(' ');
  }
  const layers = {
    // Broad velvet curtains, with fine strands and luminous hems rather than blobs.
    aurora(){
      const d1=linear('veil',10,0,85,100,stop(0,A,0)+stop(24,A,.43)+stop(58,B,.13)+stop(100,B,0))
        +linear('hem',0,0,100,30,stop(0,B,.02)+stop(30,B,.68)+stop(62,A,.37)+stop(100,A,0))
        +haze('glow',B,.24);
      let curtain=ellipse(665,90,1320,490,use('glow'))+
        path('M-240 72 C105 -20 337 450 780 246 S1300 -15 1800 215 L1810 420 C1350 180 1100 437 775 420 S258 158 -240 320Z',use('veil'))+
        line('M-240 320 C260 158 450 440 775 420 S1350 180 1810 420',use('hem'),5,.8);
      for(let i=0;i<16;i++){
        const x=-30+i*108;
        curtain+=line(`M${x} ${32+55*Math.sin(i*.47)} Q${x+105} ${228+70*Math.sin(i*.53)} ${x+140} ${280+67*Math.sin(i*.53)}`,A,1,.045+(i%4)*.014);
      }
      const d2=linear('veil2',5,100,100,0,stop(0,A,.05)+stop(42,B,.24)+stop(76,A,.12)+stop(100,B,0))
        +linear('edge2',0,100,100,0,stop(0,B,.05)+stop(43,A,.43)+stop(100,B,.025))+haze('glow2',A,.22);
      const low=ellipse(1150,880,1180,330,use('glow2'))+
        path('M-220 780 C200 460 430 900 770 705 C1105 511 1350 525 1820 810 L1820 1040 L-220 1040Z',use('veil2'))+
        line('M-220 780 C200 460 430 900 770 705 C1105 511 1350 525 1820 810',use('edge2'),3,.8);
      return [base(),svgLayer(d1,curtain,'bg-drift-upper'),svgLayer(d2,low,'bg-drift-lower')];
    },
    // Smooth mesh with a quiet central area and broad edge gradients; no live blur.
    mesh(){
      const d=haze('left',A,.53)+haze('right',B,.50)+haze('low',A,.30)+haze('seam',B,.26);
      const moving=ellipse(130,190,930,700,use('left'))+ellipse(1455,715,880,760,use('right'));
      const d2=haze('lowerlight',B,.37)+haze('upperlight',A,.30);
      return [svgLayer(linear('base',0,0,100,100,stop(0,BG1)+stop(55,BG)+stop(100,BG1)),full(use('base'))),
        svgLayer(d,moving,'bg-mesh-float'),svgLayer(d2,ellipse(360,865,1000,420,use('lowerlight'))+ellipse(1380,40,700,510,use('upperlight')),'bg-mesh-counter')];
    },
    // True converging floor, not the old perspective-scaled flat wallpaper.
    grid(){
      const d=haze('halo',B,.31)+linear('floor',0,0,0,100,stop(0,BG,0)+stop(30,BG1,.5)+stop(100,BG1))
        +linear('grid',0,0,0,100,stop(0,A,0)+stop(23,A,.08)+stop(100,A,.48))
        +linear('edge',0,0,100,0,stop(0,B,0)+stop(50,B,.54)+stop(100,B,0));
      let g=ellipse(800,530,1000,260,use('halo'))+path('M-300 520 H1900 V1020 H-300Z',use('floor'))+
        line('M-160 521 H1760',use('edge'),2,.85);
      for(let i=-15;i<=15;i++){
        const end=800+i*146;g+=line(`M${800+i*11.8} 524 L${end} 980`,use('grid'),i===0?2.6:1.65);
      }
      for(let i=1;i<=14;i++){
        const y=525+430*Math.pow(i/14,2.67);g+=line(`M-240 ${n(y)} H1840`,use('grid'),1.4+1.1*i/14);
      }
      const scan=linear('scan',0,0,100,0,stop(0,A,0)+stop(50,B,.63)+stop(100,A,0))+haze('bloom',A,.12);
      return [base(A,B),svgLayer(d,g),svgLayer(scan,ellipse(800,620,950,100,use('bloom'))+line('M-200 620 H1800',use('scan'),3),'bg-grid-scan')];
    },
    // Constellations are computed once. Two independently drifting star layers
    // replace the per-frame canvas pair loop and scale correctly in previews.
    particles(){
      const rnd=seeded(129114),points=[];
      for(let i=0;i<52;i++){
        const x=rnd()*W,y=rnd()*H;points.push({x,y,r:1.6+rnd()*2.6});
      }
      let web='';
      for(let i=0;i<points.length;i++){
        const p=points[i];let best=[];
        for(let j=i+1;j<points.length;j++){const q=points[j],d=Math.hypot(p.x-q.x,p.y-q.y);if(d<245)best.push({q,d});}
        best.sort((a,b)=>a.d-b.d);
        for(const {q,d} of best.slice(0,2))web+=line(`M${n(p.x)} ${n(p.y)}L${n(q.x)} ${n(q.y)}`,i%3===0?B:A,1.35,.18*(1-d/275)+.04);
      }
      points.forEach((p,i)=>{web+=star(p.x,p.y,p.r,i%3===0?B:A,.42+(i%4)*.13);if(i%7===0)web+=star(p.x,p.y,p.r*3.2,A,.05);});
      let far='';for(let i=0;i<72;i++)far+=star(rnd()*W,rnd()*H,0.8+rnd()*1.4,i%2?A:B,.12+rnd()*.36);
      const d=haze('cloud',A,.17)+haze('halo',B,.23);
      return [svgLayer(d,full(BG)+ellipse(340,160,580,500,use('halo'))+ellipse(1150,700,900,420,use('cloud'))),
        svgLayer('',far,'bg-particles-far'),svgLayer('',web,'bg-particles-near')];
    },
    // Curved layered swells with separated light-tracing lines.
    waves(){
      let body='',front='';
      const d=linear('surface',0,0,100,100,stop(0,B,.30)+stop(55,A,.08)+stop(100,B,.36))
        +linear('rim',0,0,100,0,stop(0,B,0)+stop(31,B,.58)+stop(71,A,.45)+stop(100,A,0));
      for(let i=0;i<6;i++){
        const v=wave(-230,570+i*55,2060,70+i*4,i*.44,1.36);
        body+=path(v+' V1100 H-240Z',use('surface'),.28)+line(v,use('rim'),i%3===0?3:1.4,.6);
      }
      const d2=linear('front',0,0,100,100,stop(0,A,.025)+stop(38,B,.27)+stop(100,A,.045))+linear('frontline',0,0,100,0,stop(0,A,.06)+stop(64,B,.55)+stop(100,A,.04));
      for(let i=0;i<4;i++){
        const v=wave(-300,750+i*42,2200,88,i*.47+1.35,1.15);
        front+=path(v+' V1150 H-300Z',use('front'),.48)+line(v,use('frontline'),i===0?3.5:1.5,.8);
      }
      return [base(),svgLayer(d,body,'bg-wave-back'),svgLayer(d2,front,'bg-wave-front')];
    },
    solid(){return [svgLayer('',full(BG))];},
    winter(){
      const blue='color-mix(in srgb,var(--accent-2) 58%,#8ab6d5)', snow='color-mix(in srgb,var(--accent-2) 43%,#c2def4)';
      const d=linear('sky',0,0,0,100,stop(0,BG)+stop(60,BG1)+stop(100,blue,.45))+haze('moon',snow,.30)+radial('moonball',stop(0,'#f5fbff',.8)+stop(77,snow,.77)+stop(100,snow,.52));
      const skyline=full(use('sky'))+ellipse(1190,186,410,410,use('moon'))+ellipse(1190,186,102,102,use('moonball'))+
        path('M-80 610 L160 413 258 499 375 356 566 511 692 415 920 590 1120 385 1315 535 1464 429 1690 601 V950 H-80Z',blue,.28)+
        path('M-80 686 L240 524 449 632 655 422 851 605 1050 490 1210 660 1390 544 1700 690 V950 H-80Z',snow,.17)+
        path('M217 539 L240 524 294 553 267 549 246 560Z M598 481 L655 422 740 499 670 477 642 498Z M1007 519 L1050 490 1102 538 1061 523 1041 540Z',snow,.40);
      let trees='',r=seeded(921);
      for(let i=0;i<28;i++){
        const x=i*64+r()*30-44,y=770+Math.sin(i*.59)*32+r()*28,h=50+r()*93,w=h*.38;
        if(x>490&&x<1080&&i%2===0)continue;
        trees+=path(`M${n(x)} ${n(y-h)} l${n(w*.53)} ${n(h*.39)} h${n(-w*.23)} l${n(w*.37)} ${n(h*.36)} h${n(-w*.22)} l${n(w*.30)} ${n(h*.25)} H${n(x-w*.75)} l${n(w*.30)} ${n(-h*.25)} h${n(-w*.22)} l${n(w*.37)} ${n(-h*.36)} h${n(-w*.23)}Z`,BG1,.88);
      }
      const mist=haze('mist',snow,.35)+haze('mist2',blue,.40)
        +linear('wind',0,0,100,0,stop(0,snow,0)+stop(30,snow,.14)+stop(67,blue,.23)+stop(100,blue,0))
        +linear('bank',0,0,0,100,stop(0,snow,.08)+stop(60,BG1,.68)+stop(100,BG));
      const bank=path('M-100 788 C190 694 325 800 600 754 S1030 714 1260 770 S1550 749 1700 742 V950 H-100Z',use('bank'))+trees;
      // Mist crosses the actual mountain faces above the foreground bank.
      // No snowfall is added here; the user's independent snowfall toggle remains authoritative.
      const wind=ellipse(340,565,660,128,use('mist'))+ellipse(1215,630,790,113,use('mist2'))
        +path('M-180 570 C200 470 400 640 760 565 S1400 502 1780 610 C1400 549 1100 613 760 620 S200 523 -180 610Z',use('wind'));
      return [svgLayer(d,skyline),svgLayer(mist,wind,'bg-winter-mist'),svgLayer(mist,bank)];
    },
    starfield(){
      const d=haze('nebula',B,.19)+haze('nebula2',A,.18)+haze('heart','color-mix(in srgb,var(--accent) 45%,#a5c1ff)',.21);
      const r=seeded(99113);let fine='',near='',crosses='';
      for(let i=0;i<210;i++){
        let x=r()*W,y=r()*H,op=.12+r()*.42;
        if(i<102){x=r()*W;y=460+(x-800)*-.28+(r()+r()+r()-1.5)*255;op*=1.3;}
        const rad=.65+r()*1.6;
        fine+=star(x,y,rad,i%8===0?B:TEXT,op);
      }
      for(let i=0;i<21;i++){
        const x=r()*W,y=r()*H,rr=1.7+r()*2.0,c=i%3?TEXT:B;
        near+=star(x,y,rr,c,.72)+star(x,y,rr*4,c,.05);
        if(i%3===0)crosses+=line(`M${n(x-rr*4)} ${n(y)} H${n(x+rr*4)} M${n(x)} ${n(y-rr*4)} V${n(y+rr*4)}`,c,.8,.40);
      }
      // The faint galactic cloud follows the far star field; the nearer
      // brighter constellation moves independently. Visible parallax even in Mono.
      return [svgLayer('',full(BG)),svgLayer(d,ellipse(980,360,1000,230,use('nebula'))+ellipse(370,560,640,410,use('nebula2'))+ellipse(1310,220,470,440,use('heart'))+fine,'bg-stars-drift'),
        svgLayer('',near+crosses,'bg-stars-glimmer')];
    },
    liquid(){
      const d=linear('foil',0,0,100,100,stop(0,B,.12)+stop(28,B,.42)+stop(48,BG1,.81)+stop(72,A,.28)+stop(100,A,.04))
        +linear('sheen',0,0,100,20,stop(0,A,0)+stop(28,B,.57)+stop(49,TEXT,.12)+stop(78,A,.52)+stop(100,A,0));
      const upper=path('M-410 -130 C190 -240 222 310 594 320 C1048 335 807 -153 1490 5 L1850 300 C1320 170 1350 680 897 615 C440 550 280 195 -410 305Z',use('foil'))+
        line('M-410 305 C280 195 440 550 897 615 C1350 680 1320 170 1850 300',use('sheen'),4,.84)+
        line('M-390 281 C293 202 451 531 898 594 C1342 661 1325 155 1840 279',use('sheen'),26,.08);
      const e=linear('foil2',0,100,100,0,stop(0,BG1,.85)+stop(18,A,.29)+stop(43,B,.45)+stop(62,BG1,.8)+stop(84,A,.23)+stop(100,B,.05))
        +linear('shine2',0,0,100,0,stop(0,A,.03)+stop(38,B,.58)+stop(75,A,.35)+stop(100,B,0));
      const lower=path('M-300 685 C230 920 416 360 846 570 C1210 748 1280 492 1810 574 L1850 930 C1420 852 1140 1080 787 856 C390 610 230 1100 -300 1010Z',use('foil2'))+
        line('M-300 685 C230 920 416 360 846 570 C1210 748 1280 492 1810 574',use('shine2'),5,.85);
      return [base(),svgLayer(d,upper,'bg-liquid-upper'),svgLayer(e,lower,'bg-liquid-lower')];
    },
    dawn(){
      const c='color-mix(in srgb,var(--accent-2) 70%,#ffad8f)';
      const d=linear('sky',0,0,0,100,stop(0,BG)+stop(40,BG1)+stop(67,c,.32)+stop(100,BG))
        +haze('flare',A,.40)+haze('warm',c,.45)+radial('sun',stop(0,TEXT,.96)+stop(82,c,.82)+stop(100,A,.6));
      const sky=full(use('sky'))+ellipse(1120,515,820,315,use('warm'));
      let bands='';for(let i=0;i<7;i++)bands+=line(`M${700-i*35} ${n(557+i*19)} H${1580+i*35}`,c,.7,i===0?.22:.06);
      // The nearby luminous atmosphere follows the sun, while the distant sky
      // and mountains stay fixed. Not merely moving a tiny disk.
      const sun=ellipse(1150,523,470,275,use('flare'))+ellipse(1150,523,90,90,use('sun'))+bands;
      const m=linear('ridge',0,0,0,100,stop(0,BG1,.82)+stop(100,BG));
      const ridges=path('M-200 675 L110 568 284 639 430 584 595 688 747 635 905 680 1080 569 1260 644 1410 578 1800 712 V950 H-200Z',BG1,.87)+
        path('M-200 770 L120 688 300 755 510 650 690 732 880 690 1030 747 1260 681 1510 774 1800 690 V950 H-200Z',use('ridge'));
      return [svgLayer(d,sky),svgLayer(d,sun,'bg-dawn-rise'),svgLayer(m,ridges)];
    },
    dots(){
      const d='<pattern id="@matrix" width="42" height="42" patternUnits="userSpaceOnUse"><circle cx="13" cy="13" r="2.7" fill="var(--accent)" opacity=".5"/><circle cx="34" cy="34" r="1.1" fill="var(--accent-2)" opacity=".27"/></pattern>'
        +radial('fade',stop(0,'#fff',.16)+stop(44,'#fff',.48)+stop(100,'#fff',1))
        +'<mask id="@mask"><rect width="1600" height="900" fill="url(#@fade)"/></mask>';
      const h=haze('hoverhalo',B,.31)+haze('dotglow',A,.24);
      const moving=ellipse(420,255,680,300,use('hoverhalo'))+ellipse(1250,720,660,260,use('dotglow'));
      // Glow moves behind a single stationary repeated pattern, not hundreds of animated nodes.
      return [base(),svgLayer(h,moving,'bg-dots-flow'),svgLayer(d,'<rect width="1600" height="900" fill="url(#@matrix)" mask="url(#@mask)"/>','bg-dot-grid')];
    },
    ribbons(){
      const d=linear('ribbon',0,0,100,100,stop(0,B,.26)+stop(26,BG1,.74)+stop(49,A,.36)+stop(72,B,.18)+stop(100,BG,.45))
        +linear('edge',0,0,100,100,stop(0,A,0)+stop(24,A,.67)+stop(52,B,.26)+stop(80,A,.5)+stop(100,B,0));
      const right=path('M1250 -200 C930 70 1680 72 1360 360 C1250 468 1080 460 1180 600 C1340 808 1740 740 1620 1110 L1940 1150 C2040 720 1580 716 1470 542 C1390 416 1620 365 1730 214 C1900 -4 1670 -124 1600 -240Z',use('ribbon'))+
        line('M1250 -200 C930 70 1680 72 1360 360 C1250 468 1080 460 1180 600 C1340 808 1740 740 1620 1110',use('edge'),4,.9)+
        line('M1276 -190 C960 80 1700 75 1381 365 C1270 474 1105 460 1205 601 C1360 801 1760 740 1640 1100',use('edge'),16,.10);
      const e=linear('leftband',0,0,100,100,stop(0,A,.29)+stop(31,B,.14)+stop(53,BG1,.78)+stop(81,B,.34)+stop(100,A,.18))
        +linear('leftedge',0,100,100,0,stop(0,A,0)+stop(39,B,.52)+stop(74,A,.54)+stop(100,B,0));
      const left=path('M-350 5 C140 -190 700 68 545 280 C442 414 -60 415 160 660 C275 793 610 690 690 1060 L360 1140 C260 868 -80 933 -130 690 C-225 430 275 350 300 255 C342 90 20 96 -320 245Z',use('leftband'))+
        line('M-350 5 C140 -190 700 68 545 280 C442 414 -60 415 160 660 C275 793 610 690 690 1060',use('leftedge'),4,.82);
      return [base(),svgLayer(d,right,'bg-ribbon-right'),svgLayer(e,left,'bg-ribbon-left')];
    }
  };
  function render(container,style,preview=false){
    const id=ids.includes(style)?style:'aurora';
    container.classList.add('bg-scene');
    if(preview)container.classList.add('bg-preview');
    container.setAttribute('aria-hidden','true');
    if(container.dataset.scene===id)return;
    container.dataset.scene=id;
    container.replaceChildren(...layers[id]());
  }
  function apply(style){
    if(!document.body){
      document.addEventListener('DOMContentLoaded',()=>apply(style),{once:true});
      return;
    }
    // A wallpaper is a New Tab feature, not a document-wide filter or a
    // chrome/guest overlay. Settings uses this renderer only inside its cards.
    if(!document.getElementById('quickBackground') && !location.pathname.endsWith('/preview.html')) return;
    if(!pageScene){
      pageScene=document.createElement('div');
      pageScene.className='bg-page';
      document.body.prepend(pageScene);
    }
    render(pageScene,style);
  }
  // Only hovered or keyboard-focused visible previews can animate. The observer
  // is shared across all cards and disconnected when cards disappear.
  const observed=new Set();
  const io=new IntersectionObserver(entries=>{
    for(const e of entries)e.target.classList.toggle('bg-in-view',e.isIntersecting && e.intersectionRatio>.1);
  },{threshold:[0,.1]});
  function preview(el,id){
    render(el,id,true);
    if(!observed.has(el)){observed.add(el);io.observe(el);}
    for(const node of observed){if(!node.isConnected && node!==el){io.unobserve(node);observed.delete(node);}}
  }
  window.BackgroundScenes=Object.freeze({apply,preview,ids:Object.freeze(ids.slice())});
})();
