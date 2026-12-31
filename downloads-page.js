(() => {
  'use strict';
  const api=window.kbrowser,T=k=>window.I18N.t(k);
  const listEl=document.getElementById('list'),emptyEl=document.getElementById('empty');
  const clearBtn=document.getElementById('clearBtn'),notice=document.getElementById('notice');
  const searchBox=document.getElementById('searchBox'),confirmBox=document.getElementById('confirmBox');
  let items=[],filter='all',initializing=true,queued=new Map(),newList=null;
  const cards=new Map();
  const fmtBytes=n=>{
    if(!Number.isFinite(n)||n<0)return '—';
    let i=0;while(n>=1024&&i<4){n/=1024;i++;}
    return new Intl.NumberFormat(window.I18N.lang,{maximumFractionDigits:i===0?0:1}).format(n)+' '+['B','KB','MB','GB','TB'][i];
  };
  const stateLabel=s=>T('downloads.state.'+s);
  const allowedStates=new Set(['progressing','paused','completed','cancelled','interrupted']);
  const knownState=s=>allowedStates.has(s)?s:'interrupted';
  const buttons=Array.from(document.querySelectorAll('[data-filter]'));
  function ask(action,detail){
    if(confirmBox.open)return Promise.resolve(false);
    document.getElementById('confirmText').textContent=T('downloads.confirm.'+action);
    document.getElementById('confirmDetail').textContent=detail;
    document.getElementById('approveBtn').textContent=T('downloads.'+action);
    confirmBox.returnValue='cancel';
    return new Promise(resolve=>{
      confirmBox.addEventListener('close',()=>resolve(confirmBox.returnValue==='approve'),{once:true});
      confirmBox.showModal();
    });
  }
  async function operate(id,action){
    const item=items.find(x=>x.id===id);if(!item)return;
    let ok=false;
    try{
      if(action==='open'){api.openDownloadFile(id);return;}
      if(action==='folder'){api.openDownloadFolder(id);return;}
      if(action==='remove'){
        if(!await ask('remove',T('downloads.keepFiles')+' '+item.filename))return;
        ok=await api.removeDownload(id,true);
      }else if(action==='cancel'){
        if(!await ask('cancel',T('downloads.cancelPartial')+' '+item.filename))return;
        ok=await api.controlDownload(id,action,true);
      }else ok=await api.controlDownload(id,action,false);
    }catch{}
    notice.textContent=ok?'':T('downloads.failed');
  }
  const actionDefs=[['pause','pause','pause'],['resume','play','resume'],['cancel','stop','cancel'],['open','file','openFile'],['folder','folder','showFolder'],['remove','trash','remove']];
  function createCard(id){
    const card=document.createElement('article');card.className='card';card.dataset.id=id;
    card.innerHTML='<span class="file-icon"></span><div class="content"><div class="row"><div class="name"></div><span class="state-tag"></span></div><div class="meta"><span class="bytes"></span><span class="speed"></span></div><div class="bar" role="progressbar"><div class="bar-fill"></div></div><div class="actions"></div></div>';
    card.querySelector('.file-icon').innerHTML=window.ICONS.get('file');
    for(const [action,icon,label] of actionDefs){
      const btn=document.createElement('button');btn.className='btn small'+(action==='cancel'||action==='remove'?' danger':'');
      btn.type='button';btn.dataset.act=action;btn.innerHTML=window.ICONS.get(icon)+'<span></span>';
      btn.lastElementChild.textContent=T('downloads.'+label);btn.addEventListener('click',()=>operate(id,action));card.querySelector('.actions').appendChild(btn);
    }
    cards.set(id,card);return card;
  }
  function paint(card,it){
    const state=knownState(it.state),active=it.active===true;
    const received=Math.max(0,Number(it.receivedBytes)||0),total=Math.max(0,Number(it.totalBytes)||0);
    const pct=state==='completed'?100:total?Math.min(100,Math.round(received/total*100)):0;
    card.dataset.state=state;card.dataset.active=String(active);
    card.querySelector('.name').textContent=it.filename||'download';
    card.querySelector('.state-tag').textContent=stateLabel(state);
    card.querySelector('.bytes').textContent=total?fmtBytes(received)+' / '+fmtBytes(total)+' · '+pct+'%':fmtBytes(received);
    card.querySelector('.speed').textContent=active&&state==='progressing'&&it.speed>0?fmtBytes(it.speed)+'/s':'';
    const bar=card.querySelector('.bar');
    bar.hidden=!active&&state!=='completed';
    const unknown=active&&!total&&state==='progressing';
    bar.dataset.indeterminate=String(unknown);
    bar.setAttribute('aria-label',T('downloads.progress'));
    bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
    if(unknown)bar.removeAttribute('aria-valuenow');else bar.setAttribute('aria-valuenow',pct);
    card.querySelector('.bar-fill').style.width=(unknown?100:pct)+'%';
    const visible={pause:active&&state==='progressing',resume:active&&it.canResume===true&&['paused','interrupted'].includes(state),cancel:active,open:state==='completed',folder:state==='completed',remove:!active};
    for(const [action,_icon,label] of actionDefs){
      const btn=card.querySelector('[data-act="'+action+'"]');
      btn.hidden=!visible[action];btn.lastElementChild.textContent=T('downloads.'+label);
    }
  }
  function render(){
    const ids=new Set(items.map(it=>it.id));
    for(const [id,el] of cards){if(!ids.has(id)){el.remove();cards.delete(id);}}
    const q=searchBox.value.trim().toLowerCase();
    let shown=0,active=0;
    items.forEach((it,i)=>{
      if(it.active)active++;
      const card=cards.get(it.id)||createCard(it.id);paint(card,it);
      card.hidden=!(filter==='all'||it.active)||!!q&&!String(it.filename).toLowerCase().includes(q);
      if(!card.hidden)shown++;
      if(listEl.children[i]!==card)listEl.insertBefore(card,listEl.children[i]||null);
    });
    emptyEl.hidden=shown>0;
    emptyEl.querySelector('p').textContent=T(items.length?'downloads.noMatches':'downloads.empty');
    document.getElementById('summary').textContent=T('downloads.items')+': '+items.length+' · '+T('downloads.activeCount')+': '+active;
    clearBtn.disabled=!items.some(it=>!it.active);
  }
  clearBtn.addEventListener('click',async()=>{
    if(!await ask('clear',T('downloads.keepFiles')))return;
    try{await api.clearDownloads(true);}catch{notice.textContent=T('downloads.failed');}
  });
  searchBox.addEventListener('input',render);
  for(const btn of buttons)btn.addEventListener('click',()=>{filter=btn.dataset.filter;buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));render();});
  function update(rec){
    if(initializing){queued.set(rec.id,rec);return;}
    const at=items.findIndex(x=>x.id===rec.id);
    if(at===-1)items.unshift(rec);else items[at]=rec;
    render();
  }
  api.onDownloadUpdate(update);
  api.onDownloadList(rows=>{
    if(initializing){newList=rows;queued.clear();return;}
    items=rows;render();
  });
  function apply(s){
    window.I18N.setLang(s.language||'ru');window.I18N.apply();
    window.applyTheme(s.theme||'mono');window.applyFontWeight(s.fontWeight||'bold');
    if(window.applyVisuals)window.applyVisuals(s);render();
  }
  api.onSettingsChanged(apply);
  (async()=>{
    try{apply(await api.getSettings());items=await api.getDownloads();}
    catch{notice.textContent=T('downloads.failed');}
    finally{initializing=false;if(newList)items=newList;for(const rec of queued.values())update(rec);queued.clear();render();}
  })();
})();
