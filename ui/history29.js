'use strict';
// Choose complete groups of related values. In particular, clips and their
// sources travel together and an animation keeps its artwork and typefaces.
const history29=(()=>{
  const groups=[
    ['Audio timeline',['tracks','arrangement','edit','postEdit']],
    ['Effects',['p','enabled']],
    ['Visuals',['visual','look','background','font','spectrum','particles','reactive','dancer','design']],
    ['Export',['format','exportOpts']]
  ];
  function select(state,other,chosen){
    const out=structuredClone(state);
    groups.forEach(([,keys],i)=>{
      if(!chosen.includes(i))return;
      for(const key of keys){
        if(Object.hasOwn(other,key))out[key]=structuredClone(other[key]);
        else delete out[key];
      }
    });
    return out;
  }
  function template(state){
    const result=select({},state,[1,2,3]);
    // A template is reusable with different recordings. Exclude source-specific
    // content, custom files, time selections, lyrics and track titles.
    delete result.background;delete result.font;
    if(result.visual===7)result.visual=0;
    if(result.look)result.look.caption='';
    const v=result.design;
    v.lyrics=[];
    v.layers=v.layers.filter(l=>l.kind!=='image'&&!l.asset);
    for(const l of v.layers){
      l.text=l.kind==='text'?'Your title':'';
      if(l.font==='DriftCustom')l.font='Manrope';
    }
    if(v.lyricFont==='DriftCustom')v.lyricFont='Manrope';
    if(result.exportOpts){delete result.exportOpts.fromSec;delete result.exportOpts.toSec}
    return result;
  }
  // Manual checkpoints have their own budget so an extended session of
  // autosaves cannot evict a named checkpoint. Keep two recent fallbacks.
  function history(doc,at,auto){
    const keep=doc.versions.slice();
    const recent=keep.find(v=>v.auto);
    if(!auto||!doc.latest.auto||!recent||at-recent.at>=60000)keep.unshift(doc.latest);
    let checkpoints=0,rolling=0;
    return keep.filter(v=>v.auto?++rolling<=2:++checkpoints<=10);
  }
  const names={tracks:'Sources',arrangement:'Timeline',edit:'Source edits',postEdit:'Mix edits',p:'Effects',
    design:'Video',look:'Look',exportOpts:'Export',eq:'EQ',lyricY:'Lyric height',level:'Level',ms:'Time'};
  const label=k=>names[k]||k.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,s=>s.toUpperCase());
  function changes(a,b){
    const rows=[];
    function walk(x,y,path,depth){
      if(x===y||rows.length>60)return;
      const object=o=>o!==null&&typeof o==='object';
      const pair=object(x)&&object(y)&&Array.isArray(x)===Array.isArray(y);
      if(pair&&depth<12){
        for(const k of new Set([...Object.keys(x),...Object.keys(y)])){
          if(rows.length>60)break;
          walk(x[k],y[k],path+(Array.isArray(x)?' '+(+k+1):(path?' · ':'')+label(k)),depth+1);
        }
        return;
      }
      const show=v=>{
        if(v==null)return '—';
        if(typeof v==='boolean')return v?'On':'Off';
        if(Array.isArray(v))return v.length+' items';
        if(object(v))return String(v.text||v.name||v.kind||'Present').slice(0,100);
        const s=String(v);
        if(/^[a-f0-9]{32}$/.test(s))return 'File '+s.slice(0,8);
        return s.length>100?s.slice(0,100)+'…':s||'Empty';
      };
      if(!pair||JSON.stringify(x)!==JSON.stringify(y))rows.push({path,from:show(x),to:show(y)});
    }
    walk(a,b,'',0);
    return rows;
  }
  function compare(a,b,from='From',to='To'){
    const rows=changes(a,b);
    if(!rows.length)return '<p>Same media references and edit settings.</p>';
    return '<div class="delta29"><div><strong>'+h(from)+'</strong><strong>'+h(to)+'</strong></div>'+
      rows.slice(0,60).map(r=>'<div><small>'+h(r.path)+'</small><span>'+h(r.from)+'</span><span>'+h(r.to)+'</span></div>').join('')+
      '</div>'+(rows.length>60?'<small>Showing the first 60 changes.</small>':'');
  }
  function join(user){
    popup('Join a project','<div class="home26"><label class="field">Private invitation code'+
      '<input id="code29" type="password" maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false"></label>'+
      '<p>Only accept an invitation from someone you trust. Your edits will sync to their project. You choose whether to include media.</p>'+
      '<button class="primary full" id="accept29">Join and download</button><small id="joinStatus29" role="status"></small></div>');
    const input=$('code29'),button=$('accept29'),status=$('joinStatus29');
    input.oninput=()=>{button.disabled=!/^[a-f0-9]{32}$/i.test(input.value.trim())};
    input.oninput();
    button.onclick=async()=>{
      if(!user||user!==account||user.leaving||button.disabled)return;
      if(!user.hubVersion){status.textContent='Waiting for Drift Home. Try again once connected.';return}
      if(user.busy||syncing){status.textContent='Wait for the current transfer to finish.';return}
      user.busy=true;button.disabled=true;
      const invite=input.value.trim().toLowerCase();
      input.value='';status.textContent='Checking invitation…';
      try{
        await community26.guarded(user,'#'+JSON.stringify({op:'hub',action:'join',invite}));
        if(user!==account||user.leaving)return;
        if(button.isConnected)dialog.close();
        toast('Joined project. It will appear after sync.');
      }catch(e){
        const message=/404|unavailable|invalid/i.test(e.message)?'Check the code or ask for a new invitation. Codes expire after one day or one use.':e.message;
        if(button.isConnected)status.textContent=message;else toast(message);
      }finally{user.busy=false;if(user===account)queueHome()}
    };
  }
  return {groups,select,template,history,changes,compare,join};
})();
