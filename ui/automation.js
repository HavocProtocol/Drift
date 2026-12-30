'use strict';
// Curves store fractional timeline positions. Trimming or moving a clip keeps
// its automation with it. The offline renderer and both editors share easing.
const curves26={linear:'Linear',in:'Ease in',out:'Ease out',smooth:'Smooth',bounce:'Bounce',spring:'Spring',sine:'Sine',expo:'Exponential',step:'Hold'};
function ease26(x,curve){
  if(curve==='sine')return (1-Math.cos(x*Math.PI))/2;
  if(curve==='expo')return x===0?0:2**(10*(x-1));
  if(curve==='step')return x<1?0:1;
  if(curve==='in')return x*x;
  if(curve==='out')return 1-(1-x)**2;
  if(curve==='smooth')return x*x*(3-2*x);
  if(curve==='bounce')return 1-Math.abs(Math.cos(x*Math.PI*2.5))*(1-x)**2;
  if(curve==='spring')return 1-Math.cos(x*Math.PI*4)*(1-x)**3;
  return x;
}
const audioKeys26={level:['Volume %',0,200],speed:['Stretch speed',.5,2],pitch:['Pitch · st',-12,12],
  pan:['Pan',-100,100],reverb:['Reverb %',0,100],echo:['Echo %',0,100],bass:['Bass · dB',-15,15],
  db:['EQ · dB',-15,15],cutoff:['Low pass · Hz',40,20000]};
const endKeys26={level:'endLevel',pan:'endPan',reverb:'verbEnd',rate:'endRate'};
function validateCurves26(keys){
  if(!keys||typeof keys!=='object')throw Error('Invalid automation.');
  for(const [k,points] of Object.entries(keys)){
    const spec=Object.hasOwn(audioKeys26,k)?audioKeys26[k]:Object.hasOwn(movieKeys26,k)?movieKeys26[k]:null;
    if(!spec||!Array.isArray(points)||points.length>64||points.some((p,i)=>!Number.isFinite(p.t)||p.t<0||p.t>1||
      i&&points[i-1].t>=p.t||!Number.isFinite(p.v)||p.v<spec[1]||p.v>spec[2]||p.curve&&!Object.hasOwn(curves26,p.curve)))
      throw Error('Invalid automation points.');
  }
}
function value26(a,k,t,x=a[k]??0,y=a[endKeys26[k]]??x){
  const pts=a.keys?.[k];if(!pts?.length)return x+(y-x)*t;
  let prev={t:0,v:x};
  for(const p of pts){
    if(t===p.t)return p.v;
    if(t<p.t)return prev.v+(p.v-prev.v)*ease26((t-prev.t)/(p.t-prev.t),prev.curve);
    prev=p;
  }
  return prev.t===1?prev.v:prev.v+(y-prev.v)*ease26((t-prev.t)/(1-prev.t),prev.curve);
}
function soundValue26(a,k,t){
  const [,lo,hi]=audioKeys26[k],x=a[k]??(k==='speed'?1:k==='cutoff'?20000:0);
  return clamp(value26(a,k,t,x),lo,hi);
}
function travel26(a,t=1){
  if(!a.keys?.speed?.length)return t*(a.rate+(a.endRate-a.rate)*t/2)*(a.speed||1);
  const n=256;let sum=0;
  for(let i=0;i<n;i++){
    const f=t*(i+.5)/n;
    sum+=(a.rate+(a.endRate-a.rate)*f)*soundValue26(a,'speed',f);
  }
  return t*sum/n;
}
function splitKeys26(a,b,f){
  if(!a.keys)return;
  b.keys={};
  for(const [k,pts] of Object.entries(a.keys)){
    const v=soundValue26(a,k,f);
    b.keys[k]=[{t:0,v},...pts.filter(p=>p.t>f).map(p=>({...p,t:(p.t-f)/(1-f)}))];
    a.keys[k]=[...pts.filter(p=>p.t<f).map(p=>({...p,t:p.t/f})),{t:1,v}];
  }
}
function automate26(param,a,k,scale=1){
  const d=span25(a),n=a.keys?.[k]?.length?clamp(Math.ceil(d*48),128,8192):1;
  param.setValueAtTime(soundValue26(a,k,0)*scale,a.start);
  for(let i=1;i<=n;i++)param.linearRampToValueAtTime(soundValue26(a,k,i/n)*scale,a.start+d*i/n);
}
function mixer26(input={}){
  const num=(x,min,max,d)=>Number.isFinite(x)?clamp(x,min,max):d;
  return {master:num(input.master,0,200,100),bpm:num(input.bpm,0,250,0),loop:input.loop===true,
    from:num(input.from,0,1200,0),to:num(input.to,0,1200,0),target:num(input.target,-30,-8,-14),
    lanes:Array.from({length:8},(_,i)=>{
      const l=input.lanes?.[i];
      return {name:String(l?.name||'Layer '+(i+1)).slice(0,32),lock:!!l?.lock,chain:audio28.clean(l?.chain),volume:num(l?.volume,0,200,100),
        height:num(l?.height,34,110,46),color:/^#[0-9a-f]{6}$/i.test(l?.color)?l.color:['#7557ac','#367186','#a84e88','#805d4b'][i%4]};
    })};
}
async function stretch26(a,buf){
  if(!(a.tune29||a.pitch||a.speed&&a.speed!==1||a.keys?.pitch?.length||a.keys?.speed?.length))return {clip:a,buf};
  const duration=span25(a),ctx=new OfflineAudioContext(2,Math.ceil(SR*duration),SR);
  const start=Math.floor(a.from*SR)-media27.offset(buf),frames=Math.min(buf.length-start,Math.ceil((a.to-a.from)*SR));
  const node=await makeStretch(ctx,null);
  try{
    const data=Array.from({length:2},(_,i)=>buf.getChannelData(Math.min(i,buf.numberOfChannels-1)).slice(start,start+frames));
    const n=a.tune29||a.keys?.speed||a.keys?.pitch||a.rate!==a.endRate?clamp(Math.ceil(duration*48),128,16384):1;
    const map=[];let input=0,offset=0;
    for(let i=0;i<n;i++){
      const t=(i+.5)/n,tape=a.rate+(a.endRate-a.rate)*t,rate=tape*soundValue26(a,'speed',t);
      if(a.tune29){
        const hz=audio29.detect(data[0],data[1],SR*(input+rate*duration/n/2));
        offset=hz ? .32*offset+.68*audio29.correction(hz,a.scale29,a.root29,a.tune29) : 0;
        if(i%256===255)await new Promise(resolve=>setTimeout(resolve,0));
      }
      map.push({output:i*duration/n,input,rate,semitones:soundValue26(a,'pitch',t)+12*Math.log2(tape)+offset});
      input+=rate*duration/n;
    }
    await node.addBuffers(data,data.map(x=>x.buffer));
    await node.driftMap(map);node.connect(ctx.destination);
    const result=await ctx.startRendering();
    return {buf:result,clip:{...a,from:0,to:duration,rate:1,endRate:1,speed:1,keys:{...a.keys,speed:undefined}}};
  }finally{node.disconnect();node.port.close()}
}
// K weighting at Drift's fixed 44.1 kHz, 400 ms windows with 75% overlap,
// absolute -70 LUFS gate then a relative gate ten LU below the first pass.
function lufs26(buf){
  const step=4410,energy=new Float64Array(Math.ceil(buf.length/step));
  for(let ch=0;ch<buf.numberOfChannels;ch++){
    const x=buf.getChannelData(ch);
    let p=0,q=0,r=0,s=0;
    for(let i=0;i<x.length;i++){
      const y=x[i]*1.53084123005+p;
      p=-2.65097999515*x[i]+1.66365511326*y+q;q=1.16907907992*x[i]-.71259542807*y;
      const z=y+r;r=-2*y+1.98916967363*z+s;s=y-.98919903579*z;
      energy[Math.floor(i/step)]+=z*z;
    }
  }
  const log=e=>-.691+10*Math.log10(Math.max(1e-15,e));
  const blocks=[];
  for(let i=3;i*step+step<=buf.length;i++){
    const e=(energy[i]+energy[i-1]+energy[i-2]+energy[i-3])/(step*4);
    if(log(e)>=-70)blocks.push(e);
  }
  if(!blocks.length)return -Infinity;
  const mean=arr=>arr.reduce((sum,n)=>sum+n,0)/arr.length;
  const gate=mean(blocks)/10;
  return log(mean(blocks.filter(x=>x>=gate)));
}
function key26(buf){
  const x=buf.getChannelData(0),bins=new Float64Array(12),len=4096;
  for(let note=36;note<=83;note++){
    const coef=2*Math.cos(2*Math.PI*440*2**((note-69)/12)/SR);
    for(let j=1;j<=20;j++){
      const start=Math.floor(Math.max(0,x.length-len)*j/21);
      let p=0,q=0;
      for(let i=start;i<start+len;i++){const n=(x[i]||0)+coef*p-q;q=p;p=n}
      bins[note%12]+=Math.sqrt(Math.max(0,p*p+q*q-coef*p*q));
    }
  }
  let best=0,name='Unclear';
  const profiles=[[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17]];
  for(const [mode,p] of profiles.entries())for(let n=0;n<12;n++){
    const avg=p.reduce((a,b)=>a+b)/12;
    const v=p.reduce((sum,val,i)=>sum+(val-avg)*bins[(i+n)%12],0);
    if(v>best){best=v;name='C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ')[n]+(mode?' minor':' major')}
  }
  return name;
}
function dynamics26(ctx,a,src,buf,active,buffers){
  let node=src;
  const d=span25(a),n=Math.max(2,Math.ceil(d*100));
  const envelope=(clip,source,high=false,stereo=false)=>{
    const samples=source.getChannelData(0),env=new Float32Array(n),duration=span25(clip);
    const other=stereo&&source.numberOfChannels>1?source.getChannelData(1):null;
    let peak=0;
    for(let i=0;i<n;i++){
      const pos=a.start+d*i/n-clip.start;
      if(pos>=0&&pos<duration){
        const start=Math.floor((clip.from+pos*(clip.to-clip.from)/duration)*SR)-media27.offset(source);
        let sum=0;
        for(let j=start;j<start+441;j+=3){
          const v=(samples[j]||0)-(high?samples[j-1]||0:0);
          sum+=other?Math.max(v*v,(other[j]||0)**2):v*v;
        }
        peak=Math.max(peak*.88,Math.sqrt(sum/147));
      }else peak*=.88;
      env[i]=peak;
    }
    return env;
  };
  function shape(env,f){
    const g=gain(ctx);g.gain.setValueCurveAtTime(env.map(f),a.start,d);node=node.connect(g);
  }
  if(a.gate)shape(envelope(a,buf),x=>clamp(x/10**((-70+a.gate*.5)/20),0,1));
  if(a.deess){
    const high=new BiquadFilterNode(ctx,{type:'peaking',frequency:7200,Q:.9});
    high.gain.setValueCurveAtTime(envelope(a,buf,true).map(x=>-a.deess*.12*clamp(x*12,0,1)),a.start,d);
    node=node.connect(high);
  }
  if(a.depth29>0){
    const env=new Float32Array(n);
    for(const b of active){
      if(b.lane===a.lane||a.key29&&b.lane!==a.key29-1)continue;
      const values=envelope(b,buffers[b.source],false,true);
      for(let i=0;i<n;i++)env[i]=Math.max(env[i],values[i]*Math.max(b.level,b.endLevel)/100);
    }
    const compressor=gain(ctx);
    compressor.gain.setValueCurveAtTime(audio29.dynamics(a,env),a.start,d);
    node=node.connect(compressor);
  }
  if(a.duck&&a.side){
    const env=new Float32Array(n);
    for(const b of active.filter(b=>b.lane===a.side-1)){
      const values=envelope(b,buffers[b.source]);
      for(let i=0;i<n;i++)env[i]=Math.max(env[i],values[i]);
    }
    shape(env,x=>1-a.duck*.009*clamp(x*6,0,1));
  }
  return node;
}
