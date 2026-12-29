'use strict';
const wavePeaks=new WeakMap();
const renderStats={scale:1,frames:0,since:0,fps:0,worker:false,budget:256,encoder:'Waiting for video',cache:0,space:0,available:0};
async function resourceSample(){
  if(!native)return;
  const s=await request('resources').catch(()=>null);
  if(!s?.available)return;
  const r=renderStats;
  Object.assign(r,s);r.budget=clamp(Math.floor(r.available*.28),80,mobile?320:768);
  if(previewMode==='auto'){
    const low=(navigator.deviceMemory||4)<=4||s.available<(compactMemory?1200:850);
    if(low!==compactMemory){compactMemory=low;resize()}
  }
  if($('stats26'))showStats();
}
function frameStats(t){
  const s=renderStats;
  if(!s.since)s.since=t;
  s.frames++;
  const ms=t-s.since;
  if(ms<1800)return;
  s.fps=Math.round(s.frames*1000/ms);s.frames=0;s.since=t;
  if(ms<2700&&previewMode==='auto'&&!reduced&&!document.hidden&&deck.playing){
    const target=powerSave?30:55;
    const scale=clamp(s.scale+(s.fps<target*.72?-.15:s.fps>=target?.05:0),.55,1);
    if(scale!==s.scale){s.scale=scale;resize()}
  }
}
function previewCap(){
  if(previewMode==='low')return 1;
  if(previewMode==='high')return 2;
  return (compactMemory?1.35:2)*renderStats.scale;
}
function showStats(){
  const s=renderStats,mb=n=>Math.round(n)+' MiB';
  $('stats26').textContent=s.fps+' fps · '+Math.round(100*Math.min(devicePixelRatio,previewCap())/devicePixelRatio)+'% preview · '+s.encoder+
    '\nAudio budget '+mb(s.budget)+' · available memory '+mb(s.available)+'\nTemporary audio '+mb(s.cache)+' · export checkpoints '+mb(s.saved||0)+' · disk free '+mb(s.space);
}
function bindStats(){
  showStats();resourceSample();
  $('clearCache26').onclick=async()=>{
    if(locked||loading||arrangementBusy)return;
    if(native)await request('cleanCache');
    await resourceSample();toast('Decoded audio cache cleared');
  };
  $('deleteChecks').onclick=async()=>{
    if(locked)return;
    if($('deleteChecks').dataset.armed!=='yes'){
      $('deleteChecks').dataset.armed='yes';$('deleteChecks').textContent='Confirm discard checkpoints';return;
    }
    if(native)await request('clearExports');
    put('renderQueue',jobs().map(j=>({...j,done:[]})));await resourceSample();toast('Checkpoints cleared');
  };
  $('notify26').onchange=e=>put('notifyExports',e.target.checked);
}
function exportNotice(){
  if(get('notifyExports',true)){toast('Export complete');post('exportNotice')}
}
// FFmpeg emits little-endian 44.1 kHz stereo s16le WAV in both hosts.
// Stream blocks directly into the final AudioBuffer, including odd chunk splits.
async function readWaveStream(res){
  const reader=res.body.getReader();
  let header=new Uint8Array(0),tail=new Uint8Array(0),buf,left,right,offset=0;
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      let bytes=value;
      if(!buf){
        const joined=new Uint8Array(header.length+bytes.length);
        joined.set(header);joined.set(bytes,header.length);header=joined;
        if(header.length<44)continue;
        const dv=new DataView(header.buffer),id=n=>dv.getUint32(n,false);
        if(id(0)!==0x52494646||id(8)!==0x57415645||id(12)!==0x666d7420||dv.getUint16(20,true)!==1||
          dv.getUint16(22,true)!==2||dv.getUint32(24,true)!==SR||dv.getUint16(34,true)!==16)throw Error('Unsupported PCM format.');
        let i=12;
        while(i+8<=header.length&&id(i)!==0x64617461){const n=dv.getUint32(i+4,true);i+=8+n+(n&1)}
        if(i>65536)throw Error('Invalid WAV header.');
        if(i+8>header.length)continue;
        const count=dv.getUint32(i+4,true)/4;
        if(!Number.isInteger(count)||count<SR*.05||count>SR*limit)throw Error('Check the audio duration.');
        buf=new AudioBuffer({numberOfChannels:2,length:count,sampleRate:SR});
        left=buf.getChannelData(0);right=buf.getChannelData(1);
        bytes=header.subarray(i+8);header=null;
      }
      if(tail.length){
        const combined=new Uint8Array(tail.length+bytes.length);
        combined.set(tail);combined.set(bytes,tail.length);bytes=combined;
      }
      const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      let i=0;
      for(;i+4<=bytes.length&&offset<buf.length;i+=4,offset++){
        left[offset]=dv.getInt16(i,true)/32768;right[offset]=dv.getInt16(i+2,true)/32768;
      }
      if(offset===buf.length)return buf;
      tail=bytes.slice(i);
    }
    throw Error('Incomplete audio stream.');
  }finally{await reader.cancel().catch(()=>{})}
}
// Send four seconds at a time on exact 60 Hz frame boundaries. The worker holds
// filter state across blocks and never allocates a second song-length buffer.
function waveformWorker(){
  let detector,length,peaks,at=0;
  onmessage=({data})=>{
    if(data.n){
      length=data.n;detector=beatDetector(data.rate,length/data.rate,false);
      peaks=new Float32Array(2048);return;
    }
    if(data.part){
      const {l,r}=data.part;
      detector.feed(l,r,at);
      for(let i=0;i<l.length;i++,at++)peaks[Math.floor(at*2048/length)]+=l[i]*l[i]+r[i]*r[i];
      postMessage(null);return;
    }
    const output={...detector.finish(),peaks};
    postMessage(output,Object.values(output).filter(ArrayBuffer.isView).map(a=>a.buffer));
  };
}
async function backgroundMap(buf){
  if(!window.Worker||buf.duration<2)return analyze(buf);
  let worker,url;
  try{
    const script=beatDetector.toString()+';('+waveformWorker.toString()+')()';
    url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));worker=new Worker(url);
    const msg=(data,transfers=[])=>new Promise((resolve,reject)=>{
      worker.onmessage=e=>resolve(e.data);worker.onerror=e=>{e.preventDefault();reject(Error('Worker unavailable'))};
      worker.postMessage(data,transfers);
    });
    const a=buf.getChannelData(0),b=buf.getChannelData(buf.numberOfChannels-1);
    const block=buf.sampleRate*4;
    worker.postMessage({n:a.length,rate:buf.sampleRate});
    for(let start=0;start<a.length;start+=block){
      const l=a.slice(start,start+block),r=b.slice(start,start+block);
      await msg({part:{l,r}},[l.buffer,r.buffer]);
    }
    const bands=await msg({});wavePeaks.set(buf,bands.peaks);renderStats.worker=true;return analysisMap(bands);
  }catch{renderStats.worker=false;return analyze(buf)}
  finally{worker?.terminate();if(url)URL.revokeObjectURL(url)}
}
document.addEventListener('DOMContentLoaded',()=>{
  resourceSample();
  setInterval(()=>{if(!document.hidden&&!locked)resourceSample()},15000);
},{once:true});

// Each completed output has a random, host-validated cache name. A restart
// never writes to a previous save destination. The final ZIP is chosen once.
async function runQueue(){
  if(locked||loading||arrangementBusy)return;
  const items=jobs(),count=items.reduce((n,j)=>n+j.sources.length,0);
  if(!count||count>50)return toast('Queue between 1 and 50 outputs.');
  const current=queue[index],p={...active()},oldFormat=format;
  let cancelled=false,parked=false,finished=0;
  const check=()=>{if(cancelled)throw Error('Export canceled')};
  const persist=()=>put('renderQueue',items);
  locked=true;deck.pause();transport();
  popup('Export queue','<div class="row"><strong id="status">Preparing</strong><small id="percent">0%</small></div><div class="bar"><div id="bar"></div></div><p id="remaining"></p><div class="editPair"><button class="secondary" id="pauseJob">Pause</button><button class="secondary" id="cancel">Cancel</button></div>');
  $('dismiss').hidden=true;runningJob=jobControl(items.reduce((sum,j)=>sum+j.sources.length*(j.options.end-j.options.start)/p.speed,0));
  $('cancel').onclick=()=>{cancelled=true;runningJob.resume();post('abort')};
  try{
    if(!await request('batchBegin'))throw Error('Could not start queue.');
    parked=await deck.parkStretch();
    for(const job of items)for(const [i,s] of job.sources.entries()){
      await runningJob.step(check);
      job.done??=[];format=job.kind;
      const meta={name:s.name,format,file:job.done[i]};
      if(meta.file&&await request('resumeExport',meta)){finished++;continue}
      const track=queue[s.index];if(!track||track.name!==s.name)throw Error('Reopen missing source '+s.name+'.');
      const opt={...job.options};
      let b=track===current?deck.buf:await decodeTrack(track);
      if(job.sources.length===1&&(opt.start>0||opt.end<b.duration))b=editedBuffer(b,{start:opt.start,end:opt.end,cuts:[],fadeIn:0,fadeOut:0});
      await capacity(format,opt,renderLength(b,p),true);check();
      if(!await request('target',{name:s.name,format,inside:false,visual,...opt}))throw Error('Cannot start output.');
      const progress=(label,n)=>report((finished+1)+' / '+count+' · '+label,(100*finished+n)/count);
      const seconds=await renderTrack(b,p,format,720,false,check,progress,opt.size,track,opt);
      check();const file=randomId();
      await request('finish',{format,visual,seconds,...opt,file});job.done[i]=file;finished++;persist();
    }
    check();$('pauseJob').disabled=true;$('cancel').hidden=true;
    if(await request('batchEnd')){
      put('renderQueue',[]);
      for(const job of items)for(const file of job.done)await request('forgetExport',{file}).catch(()=>{});
      dialog.close();exportNotice();
    }else{renderQueue();toast('Finished files kept until you save the ZIP')}
  }catch(e){post('abort');renderQueue();toast(e.message)}
  finally{format=oldFormat;runningJob=null;locked=false;if(parked)await deck.restoreStretch();transport()}
}
