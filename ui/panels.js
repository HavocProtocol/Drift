
'use strict';
window.guidedPanels=(()=>{
  // The host opens one shared dialog. Decorate each new panel after its own controls are bound.
  function note(text,after=$('popupTitle')){
    const p=document.createElement('p');
    p.className='easyOnly instruction';
    p.textContent=text;
    after.after(p);
    return p;
  }
  function panel(key,apply=()=>{}){
    inner.dataset.panel=key;
    const b=document.createElement('button');
    b.id='panelMode';
    $('dismiss').before(b);
    const toggle=simple=>{
      inner.classList.toggle('simplePanel',simple);
      b.textContent=simple?'All tools':'Simple';
      b.setAttribute('aria-label',simple?'Show all tools':'Show simple controls');
      apply(simple);
    };
    b.onclick=()=>{
      toggle(!inner.classList.contains('simplePanel'));
      dialog.scrollTop=0;
    };
    toggle(!get('fullControls',false));
  }
  function tabs(root,labels,change){
    const nav=document.createElement('nav');
    nav.className='easyOnly panelTabs';
    nav.setAttribute('aria-label','Choose a task');
    root.before(nav);
    const buttons=labels.map((label,i)=>{
      const b=document.createElement('button');
      b.textContent=label;
      b.onclick=()=>{select(i);dialog.scrollTop=0};
      nav.append(b);
      return b;
    });
    function select(i){
      buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
      change(i);
    }
    select(0);
    return {nav,select};
  }
  function edit(){
    note('Drag across the wave to keep part of the song. To remove that part, choose Cut selection. Your original file stays safe.',$('trimTab').parentElement);
    $('clipStart').parentElement.firstChild.textContent='Start (seconds)';
    $('clipEnd').parentElement.firstChild.textContent='End (seconds)';
    $('fadeIn').parentElement.firstChild.textContent='Fade in (seconds)';
    $('fadeOut').parentElement.firstChild.textContent='Fade out (seconds)';
    $('normalizeClip').nextSibling.textContent=' Boost to full volume';
    $('clipDuration').nextElementSibling.textContent='Before effects';
    const times=document.createElement('details');
    times.id='clipTimes';
    times.innerHTML='<summary>Exact times and fades</summary>';
    $('cuts').after(times);
    times.append($('clipStart').closest('.editPair'),$('fadeIn').closest('.editPair'));
    $('zero29').nextSibling.textContent=' Avoid clicks at cuts';
    $('snapBeat').nextSibling.textContent=' Snap to beats';
    panel('edit',simple=>{
      times.open=!simple;
      $('applyClip').textContent=simple?'Keep selection & apply':'Apply edits';
      $('editIssue').setAttribute('aria-live','polite');
    });
  }
  function eq(){
    const box=$('eqBank');
    const quick=document.createElement('div');
    quick.className='easyOnly eqQuick';
    quick.setAttribute('aria-label','Quick tone settings');
    const options=[
      ['Clear voice',[-3,-2,-1,-1,0,1,2,2,1,0]],
      ['Warm bass',[3,4,3,1,0,0,0,-1,-1,0]],
      ['Soft highs',[0,0,0,0,0,0,-1,-2,-3,-4]],
      ['Flat',Array(10).fill(0)]
    ];
    for(const [title,curve] of options){
      const b=document.createElement('button');
      b.className='secondary';b.textContent=title;
      b.onclick=()=>{
        curve.forEach((value,i)=>{$('band'+i).value=value});
        $('band0').dispatchEvent(new Event('input',{bubbles:true}));
        $('band0').dispatchEvent(new Event('change',{bubbles:true}));
        curve.forEach((_,i)=>{rail($('band'+i));$('band'+i).nextElementSibling.textContent=curve[i]+' dB'});
        quick.querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));
      };
      quick.append(b);
    }
    box.before(quick);
    note('Choose a tone for your track. Flat resets the frequency bands. Use All tools to adjust them individually.',$('trimTab').parentElement);
    $('muffle').previousElementSibling.textContent='Soften highs';
    box.addEventListener('input',()=>quick.querySelectorAll('button').forEach(btn=>btn.removeAttribute('aria-pressed')));
    panel('equalizer');
  }
  function mixer(){
    const root=$('layers25'),nav=$('mixerJump29');
    const help=note('',nav);
    const guidance={
      scroll26:'Add a recording, then drag it left or right to line it up. Preview the mix before you apply it.',
      panel25:'Select a clip on the timeline. Start sets when it plays. Trim and fade times are in seconds.',
      chain28:'Choose an effect and use Preview mix to hear it. Layer effects change every clip in that row.',
      mixer26:'Set the selected layer’s volume, then adjust the whole mix. 100% keeps the original level.'
    };
    const groups={
      scroll26:['.zoomBar26','#scroll26','.clipTools:has(#undo25)','#head25','.creatorGrid:has(#source25)','.tools:has(#split25)','#cues25','#layerSpace27'],
      panel25:['#panel25'],chain28:['#chain28'],mixer26:['details:has(#mixer26)','#stems28','#stems28 + p']
    };
    for(const child of [...root.children]){
      if(child===nav||child===help||child.id==='issue25'||child.contains($('apply25')))continue;
      child.dataset.pane=Object.keys(groups).find(k=>groups[k].some(s=>child.matches(s)))||'advanced';
    }
    function choose(which){
      for(const el of root.querySelectorAll(':scope > [data-pane]')){
        el.classList.toggle('notCurrent',el.dataset.pane!==which);
      }
      if(which==='mixer26')$('mixer26').closest('details').open=true;
      if(which==='chain28'&&$('chain28').children.length){
        for(const [id,text] of [['bus28','Shape the tone and control loud peaks across a layer.'],
            ['edit28','Repeat beats, move sound between ears or bring out a voice.'],
            ['dynamics29','Tune a voice or lower this clip while another plays.']]){
          const summary=$(id).querySelector('summary');
          if(!summary.querySelector('small'))summary.insertAdjacentHTML('beforeend','<small class="easyOnly optionHelp">'+text+'</small>');
        }
      }
      for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.go===which));
      help.textContent=guidance[which];
      dialog.scrollTop=0;
    }
    for(const b of nav.children){
      const jump=b.onclick;
      b.onclick=()=>inner.classList.contains('simplePanel')?choose(b.dataset.go):jump();
    }
    $('import25').textContent='Add audio file';
    $('add25').textContent='Add at cursor';
    if($('stems28'))$('stems28').textContent='Export each layer as a separate WAV';
    panel('mixer',simple=>{
      nav.lastElementChild.textContent=simple?'Levels':'Master';
      $('mixer26').closest('details').querySelector('summary').textContent=simple?'Adjust volume':'Layers, tempo, loops & mastering';
      if(simple)choose('scroll26');
      else for(const b of nav.children)b.removeAttribute('aria-pressed');
    });
  }
  function video(){
    const root=$('composer'), scene=$('scene25').closest('details'), lyrics=$('line25').closest('details');
    const layout=$('playCreator').parentElement;
    const instructions=[
      'Add an item, then drag it on the preview. Use Done to keep the design and Export to create an MP4.',
      'Slide to the start of a line, type the words, then choose Add timed line. Repeat for each line.',
      'Choose backgrounds and set how long each stays on screen. Add more scenes to make a slideshow.',
      'Pick a ready-made look or choose a size for your video. You can also design its cover here.'
    ];
    const help=note('',layout);
    $('line25').placeholder='Type a line of lyrics';
    $('stamp25').parentElement.before($('line25').parentElement);
    $('line25').onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('stamp25').click()}
    };
    const tools=$('type25').parentElement;
    const templates=$('layout28').closest('#studio28');
    const switcher=tabs($('preview29'),['Design','Lyrics','Scenes','Looks'],i=>{
      help.textContent=instructions[i];
      for(const [index,items] of [[0,[tools,$('layerControls')]],[1,[lyrics]],[2,[scene]],[3,[templates]]]){
        for(const item of items)item?.classList.toggle('notCurrent',index!==i);
      }
      if(i===1)lyrics.open=true;
      if(i===2)scene.open=true;
      if(i===3&&templates?.querySelector('details'))templates.querySelector('details').open=true;
      root.dataset.step=String(i);
    });
    $('type25').addEventListener('click',()=>{
      if(inner.classList.contains('simplePanel')&&$('word25')){
        $('word25').focus();$('word25').select();
      }
    });
    panel('video',simple=>{
      if(simple)switcher.select(0);
      $('aspect').parentElement.firstChild.textContent=simple?'Preview shape':'Preview';
    });
  }
  function formatChanged(kind){
    if(!$('quickFormat'))return;
    for(const b of $('quickFormat').children){
      b.setAttribute('aria-pressed',String(kind===b.dataset.quick));
    }
    if(!['mp3','mp4'].includes(kind)){
      $('otherFormat').hidden=false;
      $('otherFormat').textContent='Selected format · '+(kind==='m4a'?'AAC':kind.toUpperCase());
    }else $('otherFormat').hidden=true;
    const quality=$('quality'),from=$('fromSec'),to=$('toSec');
    const labels={
      mp3:'A small music file that plays on most devices.',
      mp4:'Your music and the Studio visual in one shareable video.',
      wav:'Uncompressed audio for editing. Expect a larger file.',
      flac:'Full-quality audio in a smaller file than WAV.',
      m4a:'Compact audio for phones and tablets.',
      webm:'Video for browsers that support WebM.'
    };
    $('formatHint').textContent=labels[kind]||'';
    const range=from&&to&&(Number(from.value)>0||Math.abs(Number(to.value)-deck.length)>.001);
    if(range)from.closest('details').open=true;
    if(quality)$('template').parentElement.firstElementChild.textContent='Video shape';
  }
  function output(){
    const formatRow=inner.querySelector('[data-kind]').parentElement;
    formatRow.insertAdjacentHTML('beforebegin',
      '<div class="easyOnly" id="quickFormat"><button data-quick="mp3">'+icon('headphones',22)+'<span>Audio<small>MP3 · Music only</small></span></button>'+
      '<button data-quick="mp4">'+icon('film',22)+'<span>Video<small>MP4 · With visuals</small></span></button></div>'+
      '<strong id="otherFormat" class="easyOnly" hidden></strong><p id="formatHint" class="easyOnly instruction"></p>');
    for(const b of $('quickFormat').children)b.onclick=()=>{
      if(b.dataset.quick!==format)formatRow.querySelector('[data-kind="'+b.dataset.quick+'"]').click();
    };
    if($('queueJob'))$('queueJob').textContent='Add to export queue';
    $('render').insertAdjacentHTML('afterend','<button class="easyOnly subbtn full" id="allFormats">More formats & quality settings</button>');
    $('allFormats').onclick=()=>$('panelMode').click();
    panel('export');
    formatChanged(format);
  }

  function mount(title){
    if($('clipWave'))edit();
    else if($('eqBank'))eq();
    else if($('layers25'))mixer();
    else if($('composer'))video();
    else if($('render')&&$('details')&&inner.querySelector('[data-kind]')&&!inner.querySelector('[data-batch]'))output();
    else if($('finishLook')){
      note('Choose colors, a dancer and a caption. Use All tools for custom positions and saved looks.');
      panel('visual');
    }else if($('preferences29')){
      const first=$('fullControls').parentElement;
      first.querySelector('strong').insertAdjacentHTML('beforeend','<small class="optionHelp">Turn on for detailed editing, mixing and export settings.</small>');
    }else if($('name26')&&$('create26')){
      note('Save your work to edit again later. For a finished audio or video file, use Export.');
      panel('project');
    }else if($('playOptions')&&$('more')){
      note('Tap a track to play it. Use the arrows to change the order or Playback settings for a sleep timer.');
      inner.classList.toggle('simplePanel',!get('fullControls',false));
    }else if($('loopAB')){
      $('loopFrom').parentElement.firstChild.textContent='Start (seconds)';
      $('loopTo').parentElement.firstChild.textContent='End (seconds)';
      $('loopFrom').closest('.editPair').previousElementSibling.textContent='Repeat part of a song';
      $('transition').parentElement.firstElementChild.textContent='Between songs';
      $('transition').querySelector('[value="0"]').textContent='No pause';
      inner.classList.toggle('simplePanel',!get('fullControls',false));
    }else if($('long29')&&$('keep29')){
      $('long29').previousElementSibling.textContent='Drag to select part of the recording. Keep selects only that section. Cut removes it. Preview plays up to 15 seconds.';
      $('fade29').parentElement.firstChild.textContent='Fade both ends (seconds)';
    }else if($('agreeLogin')&&$('discord')){
      $('discord').insertAdjacentHTML('afterend','<button class="subbtn full easyOnly" id="stayGuest">Keep editing as a guest</button>');
      $('stayGuest').onclick=()=>{if(!discordPending){afterLogin=null;dialog.close()}};
      inner.classList.toggle('simplePanel',!get('fullControls',false));
    }else if($('discover28')&&$('results26')&&title==='Community'){
      $('discover28').classList.add('discoveryBar');
      $('results26').before($('discover28'));
      $('find26').placeholder='Search posts and creators';
    }else if($('profileExtras')&&$('public26')){
      $('public26').insertAdjacentHTML('afterend','<p class="optionHelp">Explore other creators, share mixes and find challenges.</p>');
    }
  }
  return {mount,formatChanged};
})();
