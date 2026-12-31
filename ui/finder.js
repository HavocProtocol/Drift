'use strict';
// Each result opens the existing editor. Searching never saves, exports or signs in.
(()=>{
  const click=id=>()=>$(id).click();
  const section=name=>()=>{dialog.close();navigate(name)};
  const adjust=()=>{
    section('studio')();
    if($('adjustSound').offsetWidth&&!$('soundPanel').classList.contains('adjusting'))$('adjustSound').click();
    else{
      $('speed').focus({preventScroll:true});
      $('speed').scrollIntoView({block:'center'});
    }
  };
  function video(step){
    return ()=>{
      $('movie29').click();
      queueMicrotask(()=>{
        if(!$('composer'))return;
        if(!inner.classList.contains('simplePanel'))$('panelMode').click();
        inner.querySelectorAll('.panelTabs button')[step].click();
      });
    };
  }
  function tasks(){
    return [
      ['open','folder-open','Open music','Choose songs or audio from a video.','import file add tracks',()=>{dialog.close();$('open').click()}],
      ['presets','sparkles','Try a sound','Hear a new style on your track.','presets nightcore slowed reverb bass chill favorites',section('sounds')],
      ['trim','audio-waveform','Trim or fade audio','Keep a short clip, cut a section or fade the ends.','silence shorten reverse ringtone remove seconds trim audio',click('editAudio')],
      ['sound','sliders-horizontal','Change the sound','Adjust speed, pitch, bass and reverb.','faster slower slow down tempo deeper echo treble effects stereo width',adjust],
      ['export','download','Export a file','Save music or a video to share. No account needed.','download mp3 mp4 file format quality wav flac aac render convert',click('export')],
      ['save','bookmark','Save a project','Keep editing this track later on this device.','backup copy autosave version undo',click('saveSession')],
      ['mix','audio-lines','Mix tracks','Layer vocals over music and balance their volume.','multitrack mixer fade automation ducking split stems sidechain tuning',click('mixer29')],
      ['tone','activity','Adjust the tone','Bring out voices or soften harsh sounds.','equalizer eq warmth clarity vocal low pass frequencies',equalizer],
      ['video','film','Make a video','Add text, images or a moving visualizer.','design title dancing cat logo movie animation',click('movie29')],
      ['lyrics','music-2','Add lyrics','Time each line to the music or import subtitles.','karaoke captions srt lrc words',video(1)],
      ['scenes','image','Make a slideshow','Change backgrounds during the song.','playlist video scenes transitions',video(2)],
      ['looks','panels-top-left','Choose a video layout','Start with a ready-made design.','vertical square video cover template shorts',video(3)],
      ['background','image-plus','Change the background','Use a scene, a photo, a GIF or an MP4.','visuals art image wallpaper album',click('visuals')],
      ['visual','cat','Customize the scene','Change colors, the dancer or the caption.','cat owl particles spectrum background',designScene],
      ['preset','bookmark-plus','Save a sound preset','Reuse your effects on another song.','my settings style favorite',click('save')],
      ['queue','list-music','Manage the queue','Play songs in order or open a long recording.','playlist shuffle batch import edit full track',click('queue')],
      ['playback','repeat','Playback settings','Repeat a section, blend songs or set a sleep timer.','loop transition gapless crossfade stop',playOptions],
      ['projects','bookmark','Open a project','Resume work, import a project or find templates.','history autosave collaborate share folder .drift',section('projects')],
      ['library','library-big','Library','Play saved mixes and manage your collection.','cloud account songs sync',section('shelf')],
      ['account','circle-user-round','Account and community',account?'Manage your profile and find other creators.':'Sign in with Discord to access shared mixes.','login sync sign in profile community sharing challenges',click('user')],
      ['settings','settings-2','Settings','Show all controls or change playback and display options.','advanced keyboard shortcuts performance battery motion about updates',click('prefs')]
    ];
  }
  controlHint($('findTool'),'Find a tool',' (Ctrl+K)');
  $('findTool').onclick=()=>{
    if(locked||arrangementBusy||loading||mini)return;
    popup('Find a tool','<label id="toolSearch">'+icon('search')+
      '<input id="toolQuery" type="search" aria-label="Search tools" placeholder="Try fade, lyrics or sleep timer"></label>'+
      '<div id="toolMatches" role="status"></div><div id="toolList"></div>');
    const input=$('toolQuery'), list=$('toolList'), options=tasks();
    function render(){
      const words=input.value.trim().toLowerCase().split(/\s+/);
      const results=options.filter(([, ,name,detail,extra])=>{
        const text=(name+' '+detail+' '+extra).toLowerCase();
        return words.every(w=>text.includes(w));
      });
      $('toolMatches').textContent=!input.value?'':results.length?results.length+(results.length===1?' tool':' tools'):'No tools found. Try a word like “cut” or “bass”.';
      list.replaceChildren();
      for(const [id,symbol,name,detail,,run] of results){
        const btn=document.createElement('button');
        btn.dataset.tool=id;
        btn.innerHTML=icon(symbol,20)+'<span>'+h(name)+'<small>'+h(detail)+'</small></span>'+icon('chevron-right',16);
        btn.onclick=()=>{
          if(locked||loading||arrangementBusy||!deck.buf)return toast('Wait for the track to finish loading.');
          run();
        };
        list.append(btn);
      }
      dialog.scrollTop=0;
    }
    input.oninput=render;
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==='Enter'){e.preventDefault();list.firstElementChild?.click()}
      if(e.key==='ArrowDown'){e.preventDefault();list.firstElementChild?.focus()}
    };
    render();
    if(!mobile)input.focus();
  };
})();
