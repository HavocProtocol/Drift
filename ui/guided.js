'use strict';
// The simple studio uses the same controls and history as the full workspace.
window.guided=(()=>{
  const narrow=matchMedia('(max-width:820px)');
  const sounds={
    speed:'Slow the song down or speed it up.',
    pitch:'Move the notes lower or higher.',
    reverb:'Make the sound feel like it’s in a bigger room.',
    echo:'Repeat the sound as it fades away.',
    bass:'Soften or boost the low notes and kick.',
    treble:'Soften or brighten the high notes.',
    width:'Bring the left and right sides closer or spread them out.'
  };
  const tools={
    adjustSound:['Adjust sound','Speed, pitch & bass'],
    editAudio:['Trim audio','Cut, fade or reverse'],
    mixer29:['Mix tracks','Layer recordings'],
    movie29:['Make a video','Add text & lyrics']
  };
  const actions=$('studioTools'), aside=$('soundPanel'), list=$('sliders');
  const phone=()=>narrow.matches&&document.body.classList.contains('guided');
  for(const [key,help] of Object.entries(sounds)){
    const range=$(key), group=range.closest('.control');
    group.dataset.sound=key;
    group.insertAdjacentHTML('beforeend','<small id="help-'+key+'">'+help+'</small>');
    range.setAttribute('aria-describedby','help-'+key);
  }
  for(const [id,[label,help]] of Object.entries(tools)){
    const btn=$(id);
    btn.insertAdjacentHTML('beforeend','<span class="toolCopy"><strong>'+h(label)+'</strong><small>'+h(help)+'</small></span>');
    btn.querySelector('strong').dataset.compact={adjustSound:'Sound',editAudio:'Trim',mixer29:'Mix',movie29:'Video'}[id];
    if(id==='mixer29')btn.firstElementChild.outerHTML=icon('audio-lines');
  }
  const home=document.querySelector('.workspace'),presetsBlock=home.querySelector('.presets');
  function positionOpen(){
    const open=$('open'),over=phone()&&viewName==='studio';
    open.classList.toggle('glass',over);
    open.classList.toggle('secondary',!over);
    if(over)document.querySelector('.overlay').prepend(open);
    else ($('store').parentElement===document.querySelector('header')?$('store'):$('export')).before(open);
    open.lastChild.textContent=over?'Open music':narrow.matches?'Open':'Open track';
  }
  $('saveSession').onclick=()=>{
    if(!deck.buf||locked||loading||arrangementBusy)return toast('Wait for the track to finish loading.');
    projects26.saveAs();
  };
  function history(){
    $('soundUndo').disabled=$('undo').disabled;
    $('soundRedo').disabled=$('redo').disabled;
  }
  $('soundUndo').onclick=()=>$('undo').click();
  $('soundRedo').onclick=()=>$('redo').click();
  $('compareSound').onclick=()=>$('enable').click();
  const short=['Slow, with a soft echo','Faster, with higher notes','Dreamy and lower in pitch','Soft, warm and mellow','Deeper, stronger bass','Wide and airy'];
  function refresh(){
    const selected=presets.findIndex(p=>matchesPreset(p.p));
    const label=!enabled?'Hearing the original track':selected<0?'Your sound settings':short[selected]||presets[selected].name;
    if($('soundSummary').textContent!==label)$('soundSummary').textContent=label;
    const btn=$('compareSound');
    btn.setAttribute('aria-pressed',String(!enabled));
    btn.textContent=enabled?'Hear original':'Hear mix';
    controlHint($('enable'),enabled?'Turn sound effects off':'Turn sound effects on',' (B)');
    $('reset').setAttribute('aria-label','Reset all sound controls');
    history();
  }
  function adjust(expand,move=true){
    $('adjustSound').setAttribute('aria-expanded',String(expand));
    aside.classList.toggle('adjusting',expand);
    if(!move)return;
    const dest=expand?aside:$('adjustSound');
    dest.scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'});
    if(expand)$('speed').focus({preventScroll:true});
    else dest.focus({preventScroll:true});
  }
  $('adjustSound').onclick=()=>adjust(!aside.classList.contains('adjusting'));
  $('extraSound').onclick=()=>{
    const expanded=list.classList.toggle('allSounds');
    $('extraSound').setAttribute('aria-expanded',String(expanded));
    $('extraSound').textContent=expanded?'Fewer sound controls':'More sound controls';
    list.scrollTop=0;
    if(expanded){
      const echo=$('echo').closest('.control');
      if(phone())echo.scrollIntoView({block:'center',behavior:reduced?'instant':'smooth'});
      else list.scrollTop=echo.getBoundingClientRect().top-list.getBoundingClientRect().top;
    }
  };
  function layout(full=get('fullControls',false)){
    document.body.classList.toggle('guided',!full);
    $('styleTitle').textContent=full?'Presets':'Try a sound';
    $('save').lastChild.textContent=full?'Save preset':'Save as preset';
    $('store').lastChild.textContent=full?'Save':phone()?'Save to library':'Save mix';
    $('store').setAttribute('aria-label',full?'Save to library':'Save a finished mix to your library');
    $('mine').lastChild.textContent='All presets';
    if(narrow.matches){
      if(full){home.querySelector('.player').after(actions);actions.append($('store'))}
      else{presetsBlock.after(actions);$('saveActions').append($('store'))}
    }
    for(const [id,[label]] of Object.entries(tools)){
      const b=$(id);
      b.setAttribute('aria-label',full?b.title||label:label);
    }
    if(!phone())adjust(false,false);
    refresh();
    positionOpen();
    requestAnimationFrame(()=>resize());
  }
  layout();
  return {layout,refresh,history,positionOpen};
})();
