"use strict";
// Beat detector. Positive spectral flux over a low pass and two residual bands.
// Keep a local energy estimate so quiet passages can still trigger a step.
function analyze(buf,captureTrace=false){return analysisMap(analysisData(buf,captureTrace))}
function analysisData(buf,captureTrace=false){
  const a=buf.getChannelData(0),b=buf.getChannelData(buf.numberOfChannels-1),rate=buf.sampleRate;
  const detector=beatDetector(rate,buf.duration,captureTrace);
  detector.feed(a,b,0);return detector.finish();
}
function beatDetector(rate,duration,captureTrace){
  const fps=60,n=Math.ceil(duration*fps),pulses=new Float32Array(n),energies=new Float32Array(n),low=new Float32Array(n);
  const hits=[],bands=new Float32Array(n*16);
  // Only an oscilloscope export needs samples after the full mix is released.
  const trace=captureTrace?new Int8Array(n*128):null;
  let bass=0,mid=0,prev=0,ref=.02,prevScore=0,avg=.01,prevHigh=0,envelope=0;
  let frame=0;
  function feed(a,b,start){
    for(;frame<n&&Math.floor(frame*rate/fps)<start+a.length;frame++){
      const i=frame,j0=Math.floor(i*rate/fps)-start,end=Math.min(a.length,Math.floor((i+1)*rate/fps)-start);
      if(trace)for(let j=0;j<128;j++){
        const y=a[j0+Math.floor(j*rate/(fps*128))]||0;
        trace[128*i+j]=Math.round(127*Math.max(-1,Math.min(1,y)));
      }
      let x=0,y=0,z=0;
      for(let j=j0;j<end;j++){
        const v=.5*(a[j]+b[j]);bass+=.021*(v-bass);mid+=.18*(v-mid);
        x+=bass*bass;y+=(mid-bass)**2;z+=(v-mid)**2;
      }
      const m=Math.max(1,end-j0);x=Math.sqrt(x/m);y=Math.sqrt(y/m);z=Math.sqrt(z/m);
      const energy=x+.38*y+.25*z,high=y+z;
      ref=Math.max(.004,ref*.96+energy*.04);
      const score=(Math.max(0,energy-prev)+.22*Math.max(0,high-prevHigh))/ref;
      if(i>0&&prevScore>=score&&prevScore>Math.max(.095,avg*1.65)&&prev>.006&&(!hits.length||i-1-hits.at(-1)>12)){
        hits.push(i-1);pulses[i-1]=Math.min(1,.62+prevScore*.55)
      }
      low[i]=Math.min(1,x/(.03+ref));
      energies[i]=Math.min(1,energy/(ref*1.45+.022));
      for(let j=0;j<16;j++)bands[16*i+j]=Math.min(1,(x*Math.max(0,1-j/6)+y*Math.sin(j*.21)+z*j/10)/(ref+.055));
      prevScore=score;prevHigh=high;prev=energy;avg=avg*.93+.07*score;
    }
  }
  function finish(){
    const count=new Int32Array(n);let k=0;
    for(let i=0;i<n;i++){
      if(pulses[i])k++;envelope=Math.max(pulses[i],envelope*.875);pulses[i]=envelope;count[i]=k;
    }
    return {hits,n,pulses,count,low,energies,bands,trace,fps}
  }
  return {feed,finish};
}
function analysisMap({hits,n,pulses,count,low,energies,bands,trace,fps}){
  return {hits,sample(t){
    const q=Math.max(0,Math.min(n-1.0001,t*fps)),i=q|0,r=q-i;
    return {kick:pulses[i]*(1-r)+(pulses[i+1]||0)*r,step:count[i],bass:low[i],energy:energies[i],bands,offset:i*16,trace,traceAt:i*128};
  }}
}
const still={kick:0,bass:0,energy:0,step:0};
const palettes=[['255,141,128','241,154,255'],['181,156,255','255,196,250'],['49,222,255','117,146,255'],['255,105,193','255,170,120'],['255,176,83','255,227,162'],['255,83,60','255,179,120'],['78,255,212','151,154,255'],['198,168,255','255,167,208']];
function light(c,x,y,r,col,strength){
  const gr=c.createRadialGradient(x,y,0,x,y,r);
  gr.addColorStop(0,'rgba('+col+','+strength+')');gr.addColorStop(1,'rgba('+col+',0)');c.fillStyle=gr;c.fillRect(x-r,y-r,2*r,2*r);
}
const frac=x=>x-Math.floor(x),seed=x=>frac(Math.sin(x*142.113+18.3)*4563.11);
function scenery(c,w,h,t,beat,n,photo,opt,record=false){
  const style=opt.look;
  if(style&&style.sensitivity!==100)beat={...beat,kick:Math.min(1,beat.kick*style.sensitivity/100),bass:Math.min(1,beat.bass*style.sensitivity/100)};
  const [warm,cool]=palettes[n],k=opt.react?beat.kick:0,b=opt.react?beat.bass:0;
  const stillMode=opt.reduced&&!record;
  const cx=[.61,.56,.5,.5,.75,.5,.52,.5][n],cy=[.42,.23,.5,.41,.37,.25,.37,.45][n];
  const iw=photo?.videoWidth||photo?.naturalWidth||photo?.displayWidth||photo?.width,ih=photo?.videoHeight||photo?.naturalHeight||photo?.displayHeight||photo?.height;
  let X=cx*w,Y=cy*h;
  if(!record||!iw||!ih||n===7||v25.scenes.length||style?.blur||v25.layers.length||v25.atmosphere==='shake')c.clearRect(0,0,w,h);
  const timelineTime=record?t:deck.time/active().speed;
  const camera=v25.layers.find(l=>!l.hide&&l.keys?.camera&&l.start<=timelineTime&&timelineTime<l.end);
  const intensity=stillMode?0:(style?.shake28||0)*.00032*k;
  const zoom=(camera?position25(camera,timelineTime).camera/100:1)*(1+2.4*intensity);
  const shake=(v25.atmosphere==='shake'&&!stillMode?.016*Math.sin(t*48)*k:0)+intensity*Math.sin(t*46);
  const shakeY=intensity*.65*Math.sin(t*33+1);
  if(iw&&ih){
    const base=Math.max(w/iw,h/ih),z=stillMode?1:1.035+.015*Math.sin(t*.45)+.026*k+.009*b;
    const W=iw*base*z*zoom,H=ih*base*z*zoom;
    const left=(w-W)/2+shake*w+(stillMode?0:(Math.min(.009*w,(W-w)/2)*Math.sin(t*.26))),top=(h-H)/2+shakeY*h+(stillMode?0:.006*h*Math.cos(t*.43));
    const filter=style&&(style.brightness!==100||style.blur||style.saturation!==100)?
      'brightness('+style.brightness+'%) saturate('+style.saturation+'%) blur('+(style.blur*Math.min(w,h)/400)+'px)':'none';
    if(record){
      if(!v25.scenes.length){
        if(filter!=='none'){c.save();c.filter=filter;c.drawImage(photo,left,top,W,H);c.restore()}
        else c.drawImage(photo,left,top,W,H);
      }
    }else if(photo.style.filter!==filter)photo.style.filter=filter;
    if(!record){photo.style.transform='translate3d('+(left-(w-W)/2)+'px,'+(top-(h-H)/2)+'px,0) scale('+(z*zoom)+')';}
    X=left+W*cx;Y=top+H*cy;
  }
  if(v25.scenes.length||v25.cuts.length){
    c.save();c.translate(w*(.5+shake),h*(.5+shakeY));c.scale(zoom,zoom);c.translate(-w*.5,-h*.5);overlayScene25(c,w,h,timelineTime);c.restore();
  }
  if(!stillMode)cinema26(c,w,h,timelineTime,beat,photo);
  if(!stillMode){
    c.save();c.globalCompositeOperation='screen';
    light(c,X,Y,w*(.17+k*.055),warm,.13+.29*k+.05*Math.sin(1.7*t));
    light(c,w*(.27+.23*Math.sin(t*.5)),h*.35,w*.32,cool,.065+b*.11);
    if(k>.075){
      c.lineWidth=Math.max(1,w*.00125);c.strokeStyle='rgba('+warm+','+k*.37+')';
      c.beginPath();c.arc(X,Y,h*(.085+.25*(1-k)),0,7);c.stroke();
    }
    if(n===0||n===3||n===6){
      // Traveling reflections on the bay and lake.
      for(let i=0;i<67;i++){
        const xx=X+(seed(i)-.5)*w*.24+Math.sin(1.9*t+i)*h*.02;
        const yy=h*((n===6?.77:.54)+seed(i*71)*.24);
        const alpha=(.18+k*.55)*Math.max(0,Math.sin(i+3*t));
        c.fillStyle='rgba('+warm+','+alpha+')';c.fillRect(xx,yy,w*(.003+.015*seed(i*6)),h*.003);
      }
    }
    if(n===2||n===0){
      for(let i=0;i<24;i++){
        const r=frac(.15*t+seed(i)),sign=i%2?1:-1;
        const px=(n===2?.5:.91)*w,py=(n===2?.52:.55)*h;
        let dx=(n===2?sign*.56:sign*.21-.21)*w,dy=(.16+seed(i+19)*.46)*h;
        let q=r*r;c.beginPath();c.moveTo(px+dx*q,py+dy*q);c.lineTo(px+dx*q*1.14,py+dy*q*1.14);
        c.lineWidth=.75+q*w*.002;c.strokeStyle='rgba('+(sign>0?warm:cool)+','+(.27+.6*k)*Math.sin(Math.PI*r)+')';c.stroke();
      }
    }
    if(n===6){
      for(let i=0;i<78;i++){
        const q=i/78,y=h*(.2+.11*Math.sin(q*9+t)+.08*Math.sin(t*.41-q*8));
        const beam=c.createLinearGradient(0,y,0,y-h*.3);
        beam.addColorStop(0,'rgba('+warm+','+(.14+k*.32)+')');beam.addColorStop(1,'rgba('+warm+',0)');
        c.fillStyle=beam;c.fillRect(q*w,y-h*.3,w/78+1,h*.3);
      }
    }
    if(opt.particles&&style?.density!==0){
      const color=style?[1,3,5].map(i=>parseInt(style.particle.slice(i,i+2),16)).join(','):'255,232,213';
      for(let i=0;i<86*(style?.density??100)/100;i++){
        const d=seed(i+32),xx=w*frac(seed(i)+t*(.005+.012*d)),yy=h*frac(seed(i*3)-t*(.022+d*.045));
        const a=.5+.5*Math.sin(2*t+66*d),sz=(.55+1.2*d+k*d*1.3)*Math.max(.84,w/1220);
        c.fillStyle='rgba('+color+','+(.27+.49*a)+')';c.beginPath();c.arc(xx,yy,sz,0,7);c.fill();
        if(i%9===0)light(c,xx,yy,sz*5,cool,.45*a);
      }
      if([0,1,3,6].includes(n))trail(c,w,h,t*1000);
    }
    c.restore();
  }
  if(opt.dancer)dance(c,w,h,stillMode?0:t,stillMode?still:beat,record,style,opt.mini);
  if(record&&opt.spectrum&&(!style||style.style==='classic'))drawBars(c,w,h,t,beat);
  if(style&&(style.style!=='classic'||style.caption||style.metadata))
    drawDesign(c,w,h,t,beat,opt.spectrum?style:{...style,style:'classic'},opt.track);
  if(v25.layers.length||v25.lyrics.length||v25.style!=='none')drawLayers25(c,w,h,record?t:deck.time/active().speed,beat);
}
// Cache only invariant shapes. Joint paths still depend on each frame's beat and pose.
const catHeadband=new Path2D('M-23 -3 Q-25 -33 0 -32 Q25 -33 23 -3');
const catFace=new Path2D('M-22 -5 L-21 -23 Q-20 -26 -8 -16 Q0 -18 8 -16 Q20 -26 21 -23 L22 -5 C30 22 -30 22 -22 -5Z');
const catHood=new Path2D('M-5 -28 L-6 -21 M4 -28 L3 -21');
const catSmile=new Path2D('M-4 3 q2 4 4 0 q2 4 4 0');
const catNote=new Path2D('M0 0 v-9 l5 1');
// A little headphone cat, animated with independent paw, ear, tail, step and head joints.
function dance(c,w,h,t,B,record,style,miniPlayer=false){
  const compact=!record&&h<165&&w<510;
  const u=Math.min(h/(record?420:compact?217:365),w/(compact?620:780));
  // In the desktop mini player the transport occupies the left half.
  const x=record ? .50 : miniPlayer ? .60 : compact ? .50 : w<510 ? .702 : .575;
  c.save();c.translate(w*(style?.placed?style.dx/100:x),h*(style?.placed?style.dy/100:record ? .93 : .91));
  const scale=u*(style?.size??100)/100;
  c.scale(scale,scale);
  if(style?.character==='owl'){nightOwl(c,t,B);c.restore();return}
  catPose29(c,t,B,style);c.restore();
}
function catPose29(c,t,B,style){
  const ink='#241c40',fur=style?.fur28||'#fff3ed',pink='#fa9aba',violet=style?.hood28||'#c8adff';
  const k=B.kick,dir=B.step%2?1:-1,lift=dir*k,s=.6*Math.sin(t*4.6)+lift*.68;
  const mode=style?.dance29,shuffle=mode==='shuffle',hop=mode==='hop',wave=mode==='wave',rock=mode==='rock';
  const step=Math.sin(t*5.3),jump=hop?Math.abs(Math.sin(t*4))*11+k*9:0;
  c.save();c.lineCap=c.lineJoin='round';
  function fill(color,stroke=ink,sw=2.8){c.fillStyle=color;c.fill();if(stroke){c.lineWidth=sw;c.strokeStyle=stroke;c.stroke()}}
  function oval(x,y,rx,ry,col,border=ink,rot=0){c.beginPath();c.ellipse(x,y,rx,ry,rot,0,7);fill(col,border)}
  function shape(d,col,stroke=ink,width=2.8){const path=typeof d==="string"?new Path2D(d):d;if(col){c.fillStyle=col;c.fill(path)}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(path)}}
  oval(0,0,30-4*k,5,'#140c3055',null);
  c.translate(shuffle?11*step+lift*5:0,-6*k-jump);
  c.rotate(s*.067+(shuffle?step*.12:wave?-.14:0));
  const tail='M15 -12 Q44 '+(-6+6*s)+' 37 '+(-31+9*s);
  shape(tail,null,ink,11);shape(tail,null,fur,6);
  for(let d of [-1,1])oval(d*(10+jump*.25),-4-Math.max(0,d*(shuffle?step:lift))*7,8,5,fur,ink,-.15*d);
  oval(0,-24,17,19,violet);
  for(let d of [-1,1]){
    c.save();c.translate(13*d,-29);const angle=wave&&d===1?2.1+.38*Math.sin(t*9):hop?.8+.075*jump:shuffle?1.2+.5*d*step:.8+Math.max(0,d*s)*1.25;
    c.rotate(-d*angle);
    oval(0,8,5.8,11,fur);c.restore();
  }
  shape(catHood,null,'#7852ad',2.2);
  c.translate(s*3,-48-4*k+Math.sin(4*t)+(rock?4*Math.sin(t*10)+7*k:0));
  c.rotate(s*.13+(rock?.3*Math.cos(t*9)+.23*lift:0));
  shape(catHeadband,null,ink,8);shape(catHeadband,null,violet,4);
  shape(catFace,fur);
  for(let d of [-1,1]){
    oval(d*23,0,5.4,10,style?.phones28||'#a181ff');oval(d*24,-1,1.7,5,'#eedcff',null);
    oval(d*14,5,4,2,pink,null);
    if(k>.48||t%5>4.82)shape('M'+(d*9-3)+' 0 q3 -5 6 0',null,ink,2.6);
    else oval(d*9,-.5,2.45,3.6,ink,null);
    c.save();c.translate(d*32,-22-13*k);c.rotate(s*.18);shape(catNote,null,d>0?'#ffbfdc':'#d5c1ff',2.7);oval(-2,0,3.7,2.9,d>0?'#ffbfdc':'#d5c1ff',null);c.restore();
  }
  shape(catSmile,null,ink,1.7);c.restore();
}
function drawBars(c,w,h,t,B){
  c.fillStyle='#f1dfffed';c.beginPath();
  for(let i=0;i<56;i++){
    const x=i/55,a=B.bands[B.offset+Math.floor(x*15)]||0;
    const amps=Math.max(.05,a*(.57+.25*Math.sin(i*2+t*4)+.13*Math.sin(i+t*12))+.16*B.kick);
    let ht=amps*h*.135;
    c.roundRect(w*(.725+.004*i),h*.93-ht,w*.0026,ht,w*.0013);
  }
  c.fill();
}
function binary64(bytes){
  if(bytes.toBase64)return bytes.toBase64();
  let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s)
}
async function renderVideo(map,seconds,height,check,progress,vertical=false,outputSize,track,opt={}){
  try{return await encodeVisuals(map,seconds,height,check,progress,vertical,outputSize,track,opt)}
  catch(err){
    check();
    if(!native||!err.driftEncoder)throw err;
    await request('resetFrames');check();
    return encodeVisuals(map,seconds,height,check,progress,vertical,outputSize,track,{...opt,fallback:true});
  }
}
// Keep the selected profile as the upper bound. Several slow encoder or
// bridge waits shrink the number of frames held in flight. Increase it one
// step at a time after two seconds of frames without pressure. Never skip a
// timestamp, change a keyframe boundary or bypass the cancel/pause checks.
function encoderLimit29(max,fps){
  let depth=max,slow=0,clear=0;
  return elapsed=>{
    if(elapsed>=Math.max(80,2000/fps)){
      slow++;clear=0;
      if(slow>=3){depth=Math.max(1,depth-1);slow=0}
    }else{
      if(++clear>=fps/2)slow=0;
      if(clear>=2*fps){depth=Math.min(max,depth+1);clear=0}
    }
    return depth;
  };
}
async function encodeVisuals(map,seconds,height,check,progress,vertical,outputSize,track,opt){
  const canvas=document.createElement('canvas'),[W,H]=outputSize||[vertical?height:height*16/9,vertical?height*16/9:height];
  height=Math.max(Math.min(W,H),Math.max(W,H)*9/16);
  const pipeline=exports27.pipeline(W,H,opt.renderPolicy);
  const fps=opt.fps||30,total=Math.ceil(seconds*fps);
  const config={codec:W*H>2560*1440||height>1440?'avc1.420033':W*H>1920*1080||height>1080?'avc1.420032':'avc1.420028',width:W,height:H,bitrate:opt.videoKbps*1000||(height>=2160?35000000:height>=1440?18000000:height===1080?9500000:5500000),framerate:fps,avc:{format:'annexb'},latencyMode:'realtime'};
  if(fps===60)config.codec=height>1440?'avc1.420034':height>1080?'avc1.420033':'avc1.42002a';
  const selected=!opt.fallback&&format!=='webm'&&await exports27.encoder(config);
  // With a software encoder, keeping frames in RAM avoids a GPU readback per frame.
  const cpuCanvas=!selected||pipeline.depth===1||(compactMemory&&hardwareMode==='auto'&&opt.renderPolicy!=='fast');
  canvas.width=W;canvas.height=H;const c=canvas.getContext('2d',{alpha:false,willReadFrequently:cpuCanvas});
  const options=motionOptions(),source=$('back').lastElementChild;
  if(track)options.track=track;
  if(!source)throw Error('Select a visual before saving a video.');
  const movie=source instanceof HTMLVideoElement,wasAt=source.currentTime;
  if(movie)source.pause();else await source.decode();
  let gif=null,frame=null,until=0,gi=0,loopDuration=0;
  if(!v25.scenes.length&&!movie&&visual===7&&window.ImageDecoder){
    const res=await fetch(source.src);const blob=await res.blob();
    if(blob.type==='image/gif'){gif=new ImageDecoder({type:'image/gif',data:await blob.arrayBuffer()});await gif.tracks.ready}
  }
  if(v25.scenes.length||v25.cuts.length){
    for(const n of new Set([...v25.scenes,...v25.cuts.map(c=>c.n)])){
      const image=sceneImages.get(n)||new Image();
      if(!image.src)image.src=art[n];
      await image.decode();sceneImages.set(n,image);
    }
  }
  let enc=null,pending=Promise.resolve(),error=null,queueSize=0,packets=0;
  let staged=0;
  // Annex B packets can be concatenated without re-encoding. Limit outstanding
  // transfers and reuse acknowledged buffers instead of sending a string per frame.
  const blockSize=256*1024, free=[];
  let block=null, used=0;
  function flushBlock(){
    if(!used)return;
    const bytes=block, count=used;
    block=null;used=0;queueSize++;
    pending=pending.then(async()=>{
      if(error)return;
      check();
      await sendMedia('frame',bytes.subarray(0,count),'h264');
    }).catch(e=>{error=e}).finally(()=>{
      if(bytes.length===blockSize && free.length<2)free.push(bytes);
      queueSize--;
    });
  }
  function packet(chunk){
    if(error)return;
    // FFmpeg receives an elementary stream at a constant frame rate. Reject
    // dropped/reordered frames or a segment that starts on a dependent frame.
    if(Math.abs(chunk.timestamp-Math.round(packets*1e6/fps))>1000||
      (packets%(8*fps)===0&&chunk.type!=='key')){
      error=Object.assign(Error('Encoder returned an invalid frame sequence.'),{driftEncoder:true});return;
    }
    packets++;staged+=chunk.byteLength;
    if(block && used+chunk.byteLength>block.length)flushBlock();
    if(!block)block=chunk.byteLength>blockSize?new Uint8Array(chunk.byteLength):free.pop()||new Uint8Array(blockSize);
    chunk.copyTo(block.subarray(used,used+chunk.byteLength));
    used+=chunk.byteLength;
    if(used===block.length)flushBlock();
  }
  if(selected){
    try{
      enc=new VideoEncoder({error:e=>error=Object.assign(Error(e.message),{driftEncoder:true}),output:packet});enc.configure(selected);
    }catch{exports27.rejectEncoder(config);if(enc&&enc.state!=='closed')enc.close();enc=null}
  }
  renderStats.encoder=enc?(selected.hardwareAcceleration==='prefer-hardware'?'H.264 · hardware preferred':'H.264 · WebCodecs'):'FFmpeg · software';
  async function drain(end){
    if(!enc)return;
    let timer;
    try{
      await Promise.race([enc.flush(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Encoder did not finish.')),30000);
      })]);
    }catch(e){throw Object.assign(Error(e.message),{driftEncoder:true})}
    finally{clearTimeout(timer)}
    flushBlock();await pending;
    if(error)throw error;
    if(packets!==end)throw Object.assign(Error('Encoder skipped video frames.'),{driftEncoder:true});
  }
  try{
    const interval=fps*8;
    let start=0;
    if(opt.checkpoint){
      const file=await exports27.key([opt.checkpoint,enc?selected:'mjpeg',interval,total]);
      start=await request('resumeFrames',{file,totalFrames:total,fps,codec:enc?'h264':'mjpeg'});
      if(!Number.isSafeInteger(start)||start<0||start>total||(start!==total&&start%interval))throw Error('Invalid video checkpoint.');
      packets=start;
      if(start){progress(start/total);runningJob?.recovered?.(start/fps)}
    }
    // Everything uses absolute frame indices, including the beat map, lyrics,
    // GIF loop, movie seek and composited scene timestamps after a restart.
    const started=performance.now();
    const adapt=encoderLimit29(pipeline.depth,fps);
    let depth=pipeline.depth,lastStats=0;
    for(let i=start;i<total;i++){
      check();if(error)throw error;
      if(runningJob)await runningJob.step(check);
      let t=i/fps+(opt.start||0)/active().speed;
      if(movie&&!v25.scenes.length)await seekFrame(source,t%source.duration);
      if(gif){
        // Frame durations can differ. Measure one full loop in microseconds,
        // then jump over whole loops before a late clip without caching images.
        const target=Math.round(t*1e6);
        while(target>=until){
          check();frame?.close();
          frame=(await gif.decode({frameIndex:gi})).image;
          until+=Math.max(20000,frame.duration||100000);
          gi=(gi+1)%gif.tracks.selectedTrack.frameCount;
          if(gi===0&&!loopDuration){
            loopDuration=until;
            if(target>=until)until+=Math.floor((target-until)/loopDuration)*loopDuration;
          }
        }
      }
      scenery(c,W,H,t,map.sample(i/fps),visual,frame||source,options,true);
      if(enc){
        const item=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
        try{enc.encode(item,{keyFrame:i%(2*fps)===0})}
        catch(e){throw Object.assign(Error(e.message),{driftEncoder:true})}
        finally{item.close()}
        const waitStarted=performance.now();
        if(queueSize>=pipeline.writes)await pending;
        const queuedAt=performance.now();
        while(enc.encodeQueueSize>depth){
          check();if(error)throw error;
          if(performance.now()-queuedAt>30000)throw Object.assign(Error('Encoder stopped responding.'),{driftEncoder:true});
          if(!('ondequeue' in enc)){await new Promise(r=>setTimeout(r,4));continue}
          await new Promise(resolve=>{
            const wake=()=>{clearTimeout(timeout);enc.removeEventListener('dequeue',wake);resolve()};
            const timeout=setTimeout(wake,150);
            enc.addEventListener('dequeue',wake,{once:true});
          });
        }
        if(pipeline.depth>1)depth=adapt(performance.now()-waitStarted);
      }else{
        const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
        if(!jpeg)throw Error('Video frame too large for this device. Choose a lower resolution.');
        staged+=jpeg.size;
        await sendMedia('frame',new Uint8Array(await jpeg.arrayBuffer()),'mjpeg');
      }
      if(i%6===0)progress(i/total);
      if(runningJob&&i%6===0&&performance.now()-lastStats>=1000){
        lastStats=performance.now();
        runningJob.rendering?.(pipeline.label,i-start+1,lastStats-started,staged);
      }
      if(runningJob&&native&&(i+1-start)%(fps*4)===0){
        const free=await request('freeSpace');
        const reserve=estimateBytes(format,opt,seconds)+20*1048576;
        if(typeof free==='number'&&free>0&&free<reserve)
          throw Error('Temporary storage is low. Free space and retry this export.');
      }
      if(opt.checkpoint&&((i+1)%interval===0||i+1===total)){
        await drain(i+1);check();
        await request('saveFrames',{endFrame:i+1});
      }
    }
    if(!opt.checkpoint)await drain(total);
  }catch(err){
    await pending;
    if(err.driftEncoder||error?.driftEncoder||(enc&&enc.state==='closed'&&!error))exports27.rejectEncoder(config);
    if(error?.driftEncoder)throw error;
    if(enc&&enc.state==='closed'&&!error)throw Object.assign(Error('Encoder stopped'),{driftEncoder:true});
    throw err;
  }finally{
    if(enc&&enc.state!=='closed')enc.close();
    frame?.close();gif?.close();canvas.width=1;
    if(movie&&Number.isFinite(wasAt))source.currentTime=wasAt;
    await pending;
  }
}
