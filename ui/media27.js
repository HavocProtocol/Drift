'use strict';
// Timeline layers keep a small peak index. Reopen only the active interval
// for the offline graph. PCM never goes through a lossy encoder.
const media27=(()=>{
  const MiB=1048576, step=256, frames=44100*4;
  let used=0;
  function estimate(seconds){
    const bytes=Math.ceil(seconds*SR)*8;
    return {bytes,mb:Math.ceil(bytes/MiB),large:bytes>renderStats.budget*MiB*.45};
  }
  function recommend(s,audio,small=compactMemory){
    const low=small||s.available>0&&s.available<850||audio.large;
    const tips=[];
    if(s.space>0&&s.space<Math.max(1024,audio.mb*3))tips.push('Free some storage before exporting.');
    if(s.scale<.85&&s.fps>0&&s.fps<24)tips.push('The preview is dropping frames. Try Low memory and Battery saver.');
    else if(low)tips.push('Use Automatic or Low memory preview.');
    if(audio.large)tips.push('Open a shorter section to leave more room for edits.');
    tips.push(low||s.scale<.85?'Try Efficient at 720p and 30 fps for longer exports.':'Start with Automatic at 1080p for longer exports.');
    return tips.join(' ');
  }
  function advice(){
    const out=$('advice27');
    if(!out)return;
    const s=renderStats, audio=estimate(deck.buf?.duration||0);
    out.textContent='Current audio ≈ '+audio.mb+' MiB · '+Math.ceil(used/MiB)+' MiB of disk-backed layers. '+
      recommend(s,audio);
  }
  // The browser owns the origin-private cache. Only session-scoped random file
  // names are used. No source names, system paths or account details are stored.
  const root=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('drift-layers-27',{create:true});
  async function clean(){
    try{
      const dir=await root();
      for await(const [name,h] of dir.entries()){
        if(!/^layer-[a-f0-9-]+$/.test(name)||h.kind!=='file')continue;
        if((await h.getFile()).lastModified<Date.now()-86400000)await dir.removeEntry(name).catch(()=>{});
      }
    }catch{}
  }
  async function wave(file){
    if(!file?.size||file.size<44)return;
    const head=new DataView(await file.slice(0,65536).arrayBuffer());
    if(head.getUint32(0)!==0x52494646||head.getUint32(8)!==0x57415645||head.getUint32(12)!==0x666d7420||
      head.getUint16(20,true)!==1||head.getUint16(22,true)!==2||head.getUint32(24,true)!==SR||head.getUint16(34,true)!==16)return;
    for(let i=12;i+8<=head.byteLength;){
      const n=head.getUint32(i+4,true);
      if(head.getUint32(i)===0x64617461){
        if(n%4||n<SR*.05*4||n/4>SR*limit||i+8+n>file.size)throw Error('Check WAV duration and contents.');
        return {length:n/4,offset:i+8};
      }
      i+=8+n+(n&1);
    }
  }
  // Only integer time bounds and the native queue index cross the host bridge.
  // The original file can be longer than the editor's working limit.
  function section(track,fromMs,spanMs,continuous=false){
    if(!Number.isInteger(track?.key)||!Number.isInteger(fromMs)||!Number.isInteger(spanMs)||
      fromMs<0||fromMs>86400000||spanMs<100||spanMs>limit*1000)return null;
    if(continuous&&(spanMs<15000||spanMs>120000))return null;
    return {...track,fromMs,spanMs,continue28:continuous,base28:track.name,name:track.name+' ('+(fromMs/1000)+'–'+((fromMs+spanMs)/1000)+'s)'};
  }
  function ranges(items){return items.map(t=>t?.spanMs?[t.fromMs,t.spanMs,...(t.continue28?[true]:[])]:null)}
  function restore(items,saved){
    if(!Array.isArray(saved))return items;
    return items.map((t,i)=>saved[i]?section(t,saved[i][0],saved[i][1],saved[i][2]===true):t);
  }
  function nativeSource(t){
    return request('decode',t.spanMs?{key:t.key,fromMs:t.fromMs,spanMs:t.spanMs,window28:t.continue28===true}:{key:t.key});
  }
  function openSection(){
    popup('Open a section','<p>For a long recording, choose the part you want to edit. Only that section is decoded and included in saved projects. The original stays intact.</p>'+
      '<div class="editPair"><label class="field">Start in seconds<input type="number" id="start27" min="0" max="86400" step=".001" value="0"></label>'+
      '<label class="field">Length in seconds<input type="number" id="length27" min=".1" max="'+limit+'" step=".001" value="60"></label></div>'+
      '<label class="row">Continue through the recording<input type="checkbox" id="stream28"></label>'+
      '<p class="hint">Stream in 15–120 second sections. Playback loads the next automatically. Edits, projects and exports use the current section only.</p>'+
      '<p class="hint" id="sectionSize27" role="status"></p><button class="primary full" id="select27">Choose a recording</button>');
    const start=$('start27'),duration=$('length27'),select=$('select27');
    const valid=()=>{
      const stream=$('stream28').checked;
      duration.min=stream?'15':'.1';duration.max=stream?'120':String(limit);
      const allowed=start.value!==''&&duration.value!==''&&start.validity.valid&&duration.validity.valid;
      select.disabled=!allowed;
      const plan=estimate(+duration.value);
      $('sectionSize27').textContent=allowed?'Up to '+plan.mb+' MiB decoded · '+renderStats.budget+' MiB audio budget'+
        (plan.large?' · A shorter section will leave more room for mixing.':''):'Enter a valid start and a length of '+duration.min+' to '+duration.max+' seconds.';
      return allowed;
    };
    $('stream28').onchange=start.oninput=duration.oninput=valid;valid();
    select.onclick=async()=>{
      if(!valid()||locked||loading)return;
      const from=Math.round(+start.value*1000),span=Math.round(+duration.value*1000);
      select.disabled=true;
      try{
        const tracks=await request('open');
        if(!tracks?.length||!select.isConnected||!dialog.open)return;
        if(tracks.length!==1){$('sectionSize27').textContent='Choose a single recording.';return}
        const t=section(tracks[0],from,span,$('stream28').checked);if(!t)throw Error('Check the time range.');
        await addTracks([t]);
      }catch(e){fail(e)}
      finally{select.disabled=false}
    };
  }
  function pool(){
    const owned=new Set(),byTrack=new WeakMap();
    let closed=false;
    async function create(write){
      const dir=await root(),name='layer-'+crypto.randomUUID();
      const h=await dir.getFileHandle(name,{create:true});
      const remove=()=>dir.removeEntry(name).catch(()=>{});
      let writer;
      try{
        writer=await h.createWritable();
        await write(writer);
        const file=await h.getFile();
        if(closed)throw Error('Editor closed.');
        used+=file.size;
        const free=async()=>{if(owned.delete(free)){used-=file.size;await remove()}};
        owned.add(free);return file;
      }catch(e){await writer?.abort().catch(()=>{});await remove();throw e}
    }
    async function index(file,channels,n,offset){
      const raw=offset!==undefined,peaks=new Float32Array(Math.ceil(n/step));
      const b={disk:true,duration:n/SR,length:n,numberOfChannels:channels,bytes:file.size,peaks};
      async function read(start=0,end=n){
        if(closed)throw Error('Reopen this project.');
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>n)throw Error('Invalid layer range.');
        const out=new AudioBuffer({numberOfChannels:channels,length:end-start,sampleRate:SR});
        for(let i=start;i<end;i+=frames){
          const j=Math.min(end,i+frames);
          if(raw){
            const dv=new DataView(await file.slice(offset+4*i,offset+4*j).arrayBuffer());
            const l=out.getChannelData(0),r=out.getChannelData(1);
            for(let k=0;k<j-i;k++){l[k+i-start]=dv.getInt16(4*k,true)/32768;r[k+i-start]=dv.getInt16(4*k+2,true)/32768}
          }else for(let ch=0;ch<channels;ch++){
            const data=await file.slice((ch*n+i)*4,(ch*n+j)*4).arrayBuffer();
            if(data.byteLength!==(j-i)*4)throw Error('Reopen this layer.');
            out.copyToChannel(new Float32Array(data),ch,i-start);
          }
        }
        return out;
      }
      let sum=0,peak=0;
      for(let i=0;i<n;i+=frames){
        const buf=await read(i,Math.min(i+frames,n));
        for(let ch=0;ch<channels;ch++){
          const data=buf.getChannelData(ch);
          for(let j=0;j<data.length;j++){
            const v=Math.abs(data[j]),pos=(i+j)>>8;
            if(!ch&&v>peaks[pos])peaks[pos]=v;
            if(v>peak)peak=v;
            sum+=v*v;
          }
        }
      }
      b.read=read;b.level={rms:Math.sqrt(sum/(channels*n)),peak};return b;
    }
    async function hold(buf,force=false){
      if(!force&&(!navigator.storage?.getDirectory||!useDisk(buf.duration)||buf.sampleRate!==SR))return buf;
      try{
        const file=await create(async writer=>{
          for(let ch=0;ch<buf.numberOfChannels;ch++){
            const x=buf.getChannelData(ch);
            for(let i=0;i<x.length;i+=frames)await writer.write(x.subarray(i,i+frames));
          }
          await writer.close();
        });
        return await index(file,buf.numberOfChannels,buf.length);
      }catch(e){if(force||closed)throw e;return buf}
    }
    const useDisk=sec=>sec>=(compactMemory?20:90)||estimate(sec).large;
    async function load(t){
      const cached=byTrack.get(t);
      if(cached)return cached;
      let result;
      // Already-saved WAV project media can be indexed directly from its Blob.
      if(t.file){
        const info=await wave(t.file);
        if(info&&useDisk(info.length/SR))result=await index(t.file,2,info.length,info.offset);
      }else if(!t.url&&native&&navigator.storage?.getDirectory){
        const url=await nativeSource(t);
        const res=await fetch(url);
        if(!res.ok)throw Error('Could not read this audio file.');
        if(res.body&&/\.wav(?:[?#]|$)/i.test(url)){
          const length=Number(res.headers.get('Content-Length'));
          if(!length||useDisk(length/176400)){
            try{
              const file=await create(writer=>res.body.pipeTo(writer));
              const info=await wave(file);
              if(info)result=await index(file,2,info.length,info.offset);
            }catch(e){if(closed)throw e}
          }else result=await readWaveStream(res);
        }else result=await deck.ctx.decodeAudioData(await res.arrayBuffer());
      }
      if(!result)result=await hold(await decodeTrack(t));
      if(result.disk)byTrack.set(t,result);
      return result;
    }
    async function close(){closed=true;await Promise.all([...owned].map(f=>f()))}
    return {hold,load,close};
  }
  const offsets=new WeakMap();
  const offset=buf=>offsets.get(buf)||0;
  async function windows(clips,buffers){
    const audio=[...buffers],cut=clips;
    for(let i=0;i<audio.length;i++){
      const b=audio[i];if(!b?.disk)continue;
      const parts=cut.filter(a=>a.source===i);
      if(!parts.length)continue;
      // Keep a guard around boundaries for interpolation and sidechain envelopes.
      const first=Math.max(0,Math.floor(Math.min(...parts.map(a=>a.from))*SR)-512);
      const end=Math.min(b.length,Math.ceil(Math.max(...parts.map(a=>a.to))*SR)+512);
      audio[i]=await b.read(first,end);
      // Keep absolute time through all envelope and stretch calculations. Rounding
      // seconds again after subtracting the offset can shift an envelope by a sample.
      offsets.set(audio[i],first);
    }
    return [cut,audio];
  }
  async function before(count){
    const plan=estimate(count/SR);
    if(!plan.large){if(plan.mb>=12)toast('Opening audio · about '+plan.mb+' MiB decoded');return}
    const accepted=await new Promise(resolve=>{
      popup('Open long track?','<p>The decoded track needs about '+plan.mb+' MiB. Your current audio budget is '+renderStats.budget+
        ' MiB. Editing and exporting use additional memory.</p><p>Close other projects first if memory is low.</p>'+
        '<div class="editPair"><button id="cancelAudio27" class="secondary">Cancel</button><button class="primary" id="loadAudio27">Open track</button></div>');
      onPanelClose($('loadAudio27'),()=>resolve(false));
      $('loadAudio27').onclick=()=>{resolve(true);dialog.close()};
      $('cancelAudio27').onclick=()=>dialog.close();
    });
    if(!accepted)throw new DOMException('Import cancelled','AbortError');
  }
  addEventListener('DOMContentLoaded',()=>{if(navigator.storage?.getDirectory)clean()},{once:true});
  return {pool,estimate,windows,wave,advice,recommend,before,offset,section,ranges,restore,nativeSource,openSection};
})();
