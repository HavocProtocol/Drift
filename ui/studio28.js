'use strict';
// Bounded primary playback. A playing window and its successor use the existing
// deck scheduler. Neither projects nor edits silently expand to the whole file.
const stream28=(()=>{
  const ended=new WeakSet();
  function next(track,duration){
    if(!track?.continue28||ended.has(track)||duration+.001<track.spanMs/1000)return null;
    return media27.section({...track,name:track.base28},track.fromMs+track.spanMs,track.spanMs,true);
  }
  function pending(){
    if(audioEdit||arrangements.has(queue[index]))return null;
    return next(queue[index],deck.length);
  }
  function prepare(){
    const current=queue[index],track=pending();
    if(!track)return false;
    if(!priming&&!prepared&&(deck.length-deck.time)/deck.p.speed<=12){
      const token=priming={window28:true};
      decodeTrack(track).then(buf=>{
        if(priming===token&&queue[index]===current)return scheduleNext(track,buf,0,token);
      }).catch(e=>{
        if(priming!==token)return;
        priming=null;
        if(/earlier start|beyond the recording|too short/i.test(e.message))ended.add(current);
        else{deck.pause();transport();toast('Could not open the next section. Press play to retry.')}
      });
    }
    return true;
  }
  function install(track){
    const old=queue[index];
    if(!track.continue28||!old?.continue28||old.key!==track.key||queue.includes(track))return false;
    queue[index]=track;
    recently=recently.filter(t=>t!==old);
    return true;
  }
  function show(t){
    if(t?.continue28&&queue[index]===t)$('artist').textContent='Streaming · from '+time(t.fromMs/1000)+' · edits use this section';
  }
  return {next,prepare,install,show};
})();
