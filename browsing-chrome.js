/* Host-chrome controls for actual guest find, exact-site zoom and local suggestions. */
(() => {
  'use strict';
  window.createBrowsingChrome=function(ctx){
    const $=id=>document.getElementById(id),api=window.kbrowser,T=k=>window.I18N.t(k);
    const address=$('urlbar'),wrap=$('urlwrap'),addressPanel=$('addressPanel'),addressResults=$('addressResults');
    const findPanel=$('findPanel'),findInput=$('findInput'),findCount=$('findCount'),findPrev=$('findPrev'),findNext=$('findNext');
    const zoomBtn=$('pageZoomBtn'),zoomPanel=$('zoomPanel'),zoomValue=$('zoomValue'),zoomIn=$('zoomIn'),zoomOut=$('zoomOut'),zoomReset=$('zoomReset');
    let addressTimer=null,addressRevision=0,suggestionRows=[],selected=-1;
    let findTab=null,findId=null,findRequest=null,findTimer=null,findQuery='',matches=0,ordinal=0;
    let zoomRevision=0,zoomState=null;
    const contentsId=t=>{try{return t.webview.getWebContentsId();}catch{return null;}};
    const currentTab=()=>ctx.active();
    const focusPage=()=>{try{currentTab()?.webview.focus();}catch{}};
    function clearAddress(){
      clearTimeout(addressTimer);addressTimer=null;addressRevision++;suggestionRows=[];selected=-1;
      addressPanel.hidden=true;addressResults.replaceChildren();
      address.setAttribute('aria-expanded','false');address.removeAttribute('aria-activedescendant');
    }
    function placeAddress(){
      if(addressPanel.hidden)return;
      const r=wrap.getBoundingClientRect(),width=Math.max(260,Math.min(r.width,innerWidth-16)),left=Math.max(8,Math.min(r.left,innerWidth-width-8));
      addressPanel.style.width=width+'px';addressPanel.style.left=left+'px';addressPanel.style.top=r.bottom+5+'px';
      addressPanel.style.maxHeight=Math.max(100,innerHeight-r.bottom-13)+'px';
    }
    function choose(index){
      const row=suggestionRows[index];if(!row)return;
      const url=ctx.safe(row.url);if(!url)return;
      clearAddress();delete address.dataset.editing;ctx.navigate(currentTab(),url);focusPage();
    }
    function select(index){
      if(!suggestionRows.length)return;
      selected=(index+suggestionRows.length)%suggestionRows.length;
      for(const [i,el] of [...addressResults.children].entries()){
        el.classList.toggle('selected',i===selected);el.setAttribute('aria-selected',String(i===selected));
        if(i===selected){address.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'});}
      }
    }
    function renderAddress(query,local){
      const destination=ctx.resolve(query);if(!destination)return clearAddress();
      const isSearch=destination===window.BrowserSearch.search(query.trim(),ctx.settings());
      const first={url:destination,title:isSearch?query.trim():destination,subtitle:isSearch?T('address.search')+' · '+window.BrowserSearch.name(ctx.settings()):T('address.navigate'),source:isSearch?'search':'navigate'};
      const rows=[first];const seen=new Set([destination]);
      for(const item of Array.isArray(local)?local:[]){
        const url=window.BrowserSearch.web(item?.url);
        if(!url||seen.has(url))continue;seen.add(url);rows.push({url,title:item.title||url,subtitle:url,source:item.source==='bookmark'?'bookmark':'history'});
      }
      suggestionRows=rows;selected=-1;addressResults.replaceChildren();
      for(const [i,item] of rows.entries()){
        const row=document.createElement('button');row.className='address-row';row.type='button';row.id='address-option-'+i;row.tabIndex=-1;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
        row.dataset.source=item.source;row.dataset.url=item.url;
        const icon=document.createElement('span');icon.className='menu-icon';icon.innerHTML=window.ICONS.get({search:'search',navigate:'globe',bookmark:'star',history:'history'}[item.source]);
        const details=document.createElement('span');details.className='address-details';
        const title=document.createElement('span');title.className='address-title';title.textContent=item.title;
        const subtitle=document.createElement('span');subtitle.className='address-url';subtitle.textContent=item.subtitle;
        details.append(title,subtitle);
        const kind=document.createElement('span');kind.className='address-kind';kind.textContent=T('address.'+item.source);
        row.append(icon,details,kind);
        row.addEventListener('pointerdown',e=>e.preventDefault()); // keep the input focused until choice
        row.addEventListener('pointermove',()=>{if(selected!==i)select(i);});
        row.addEventListener('click',()=>choose(i));addressResults.append(row);
      }
      addressPanel.hidden=false;address.setAttribute('aria-expanded','true');placeAddress();select(0);
    }
    function requestAddress(){
      clearTimeout(addressTimer);const revision=++addressRevision;
      const query=address.value.trim();const owner=currentTab();
      if(!query||ctx.settings().addressSuggestions===false||document.activeElement!==address){clearAddress();return;}
      closeFind(false);closeZoom();ctx.closeMenus();
      // Draw the typed action immediately; saved matches are local IPC only.
      renderAddress(query,[]);
      addressTimer=setTimeout(async()=>{
        try{
          const rows=await api.addressSuggestions(query);
          if(revision===addressRevision&&owner===currentTab()&&document.activeElement===address&&address.value.trim()===query&&ctx.settings().addressSuggestions!==false)renderAddress(query,rows);
        }catch{}
      },80);
    }
    address.addEventListener('focus',()=>address.select());
    address.addEventListener('input',()=>{address.dataset.editing='1';requestAddress();});
    address.addEventListener('blur',()=>{delete address.dataset.editing;clearAddress();});
    address.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!addressPanel.hidden){e.preventDefault();select(selected+(e.key==='ArrowDown'?1:-1));return;}
      if(e.key==='Escape'&&!addressPanel.hidden){e.preventDefault();e.stopPropagation();clearAddress();return;}
      if(e.key==='Enter'){
        e.preventDefault();
        if(selected>=0&&!addressPanel.hidden){choose(selected);return;}
        const dest=ctx.resolve(address.value);clearAddress();delete address.dataset.editing;
        ctx.navigate(currentTab(),dest);focusPage();
      }else if(e.key==='Tab')clearAddress();
    });
    api.onHistoryCleared(()=>{if(!addressPanel.hidden)requestAddress();});
    api.onBookmarksChanged(()=>{if(!addressPanel.hidden)requestAddress();});

    function placeFind(){if(!findPanel.hidden){const r=$('viewport').getBoundingClientRect();findPanel.style.top=Math.max(7,r.top+7)+'px';findPanel.style.right='8px';}}
    function paintFind(){
      findCount.textContent=ordinal+'/'+matches;
      findCount.classList.toggle('no-matches',!!findQuery&&matches===0);
      findPrev.disabled=findNext.disabled=matches<=0;
    }
    function stopFindSession(){
      clearTimeout(findTimer);findTimer=null;findRequest=null;
      if(findTab)try{findTab.webview.stopFindInPage('clearSelection');}catch{}
      findQuery='';matches=ordinal=0;paintFind();
    }
    function closeFind(restoreFocus=false){
      if(!findTab)return;
      stopFindSession();findTab=null;findPanel.hidden=true;findInput.value='';
      if(findId!=null)api.findState(findId,false);
      findId=null;
      if(restoreFocus)focusPage();
    }
    function showFind(){
      const tab=currentTab();if(!tab)return;
      clearAddress();closeZoom();ctx.closeMenus();
      if(findTab!==tab){closeFind(false);findTab=tab;findId=contentsId(tab);findInput.value='';}
      if(findId!=null)api.findState(findId,true);
      findPanel.hidden=false;placeFind();paintFind();findInput.focus();findInput.select();
    }
    function runFind(next=false,forward=true){
      clearTimeout(findTimer);findTimer=null;
      if(!findTab||findTab!==currentTab())return;
      const query=findInput.value;
      if(!query.trim()){stopFindSession();return;}
      const initial=query!==findQuery||findRequest==null||!next;
      if(initial){
        stopFindSession();findQuery=query;
      }
      try{
        // Electron's API uses true to begin a session and false to advance it.
        findRequest=findTab.webview.findInPage(query,{forward,findNext:initial,matchCase:false});
      }catch{findRequest=null;}
    }
    function attachTab(tab){
      tab.webview.addEventListener('found-in-page',event=>{
        const r=event.result;
        if(tab!==findTab||!r||r.requestId!==findRequest||r.finalUpdate!==true)return;
        if(Number.isInteger(r.matches)&&r.matches>=0)matches=r.matches;
        if(Number.isInteger(r.activeMatchOrdinal)&&r.activeMatchOrdinal>=0)ordinal=r.activeMatchOrdinal;
        if(matches===0)ordinal=0;
        paintFind();
      });
    }
    findInput.addEventListener('input',()=>{clearTimeout(findTimer);findTimer=setTimeout(()=>runFind(false,true),85);});
    findInput.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();runFind(true,!e.shiftKey);}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFind(true);}
    });
    findPrev.addEventListener('click',()=>{runFind(true,false);findInput.focus();});
    findNext.addEventListener('click',()=>{runFind(true,true);findInput.focus();});
    $('findClose').addEventListener('click',()=>closeFind(true));

    function closeZoom(){zoomPanel.hidden=true;zoomBtn.setAttribute('aria-expanded','false');}
    function updateZoom(state){
      if(!state||!state.available){zoomState=null;zoomBtn.hidden=true;closeZoom();return;}
      zoomState=state;
      const percent=state.percent||100,label=percent+'%';
      zoomBtn.hidden=false;zoomBtn.textContent=label;zoomBtn.title=T('zoom.title')+' · '+label;
      zoomBtn.classList.toggle('changed',percent!==100);zoomValue.textContent=label;
      $('zoomHost').textContent=state.host;
      zoomOut.disabled=percent<=50;zoomIn.disabled=percent>=200;zoomReset.disabled=percent===100;
    }
    async function refreshZoom(){
      const tab=currentTab(),id=contentsId(tab),revision=++zoomRevision;
      if(id==null||!ctx.isWeb(ctx.url(tab))){updateZoom(null);return;}
      try{const state=await api.getPageZoom(id);if(revision===zoomRevision&&tab===currentTab())updateZoom(state);}catch{if(revision===zoomRevision)updateZoom(null);}
    }
    api.onPageZoom(state=>{
      if(state?.contentsId===contentsId(currentTab())){zoomRevision++;updateZoom(state);}
    });
    async function changeZoom(action){
      const tab=currentTab(),id=contentsId(tab);
      if(id==null||!ctx.isWeb(ctx.url(tab)))return;
      try{const state=await api.changePageZoom(id,action);if(tab===currentTab())updateZoom(state);}catch{}
    }
    function placeZoom(){
      if(zoomPanel.hidden)return;
      const r=zoomBtn.getBoundingClientRect();
      zoomPanel.style.left=Math.max(8,Math.min(r.right-zoomPanel.offsetWidth,innerWidth-zoomPanel.offsetWidth-8))+'px';
      zoomPanel.style.top=r.bottom+6+'px';
    }
    zoomBtn.addEventListener('click',e=>{
      e.stopPropagation();
      if(!zoomPanel.hidden){closeZoom();return;}
      if(!zoomState)return;
      clearAddress();closeFind(false);ctx.closeMenus();zoomPanel.hidden=false;
      zoomBtn.setAttribute('aria-expanded','true');placeZoom();zoomReset.focus({preventScroll:true});
    });
    zoomIn.addEventListener('click',()=>changeZoom('in'));
    zoomOut.addEventListener('click',()=>changeZoom('out'));
    zoomReset.addEventListener('click',()=>changeZoom('reset'));
    document.addEventListener('pointerdown',e=>{
      if(!wrap.contains(e.target)&&!addressPanel.contains(e.target))clearAddress();
      if(!zoomBtn.contains(e.target)&&!zoomPanel.contains(e.target))closeZoom();
    });
    window.addEventListener('resize',()=>{placeAddress();placeFind();placeZoom();});
    function shortcut(action){
      if(action==='find'){showFind();return true;}
      if(action==='find-close'){closeFind(true);return true;}
      if(action.startsWith('zoom-')){changeZoom(action.slice(5));return true;}
      return false;
    }
    return {
      attachTab,shortcut,
      dismiss(){clearAddress();closeZoom();closeFind(false);},
      onSwitch(){clearAddress();closeZoom();closeFind(false);refreshZoom();},
      onNavigate(tab){if(tab===findTab)closeFind(false);if(tab===currentTab())closeZoom();},
      onClose(tab){if(tab===findTab)closeFind(false);},
      refreshZoom,
      escape(){if(!addressPanel.hidden){clearAddress();return true;}if(!zoomPanel.hidden){closeZoom();return true;}if(findTab){closeFind(true);return true;}return false;},
      settingsChanged(){if(ctx.settings().addressSuggestions===false)clearAddress();else if(!addressPanel.hidden)requestAddress();refreshZoom();}
    };
  };
})();
