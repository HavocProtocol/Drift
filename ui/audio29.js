'use strict';
// Monophonic pitch tracking at 11.025 kHz. Reject quiet and aperiodic frames
// before converting cents to a correction for the existing stretch worklet.
const audio29=(()=>{
  function detect(left,right,at){
    const frame=new Float32Array(512);
    let energy=0;
    for(let i=0;i<512;i++){
      const j=Math.round(at)+(i-256)*4;
      let x=0;
      for(let k=0;k<4;k++)x+=((left[j+k]||0)+(right[j+k]||0))/8;
      frame[i]=x;energy+=x*x;
    }
    if(energy<.005)return 0;
    const diff=new Float32Array(160);
    let sum=0;
    for(let lag=1;lag<160;lag++){
      let d=0;
      for(let j=0;j<352;j++){const x=frame[j]-frame[j+lag];d+=x*x}
      sum+=d;diff[lag]=sum?lag*d/sum:1;
      if(lag>=13&&diff[lag-1]<.14&&diff[lag-1]<diff[lag]){
        const a=diff[lag-2],b=diff[lag-1],c=diff[lag];
        const p=lag-1+clamp((a-c)/(2*(a+c-2*b)||1),-.5,.5);
        return SR/(4*p);
      }
    }
    return 0;
  }
  function correction(hz,scale,root,strength){
    if(!hz||!strength)return 0;
    const note=69+12*Math.log2(hz/440);
    const allowed=scale===1?[0,2,4,5,7,9,11]:scale===2?[0,2,3,5,7,8,10]:null;
    let offset=2;
    for(let i=Math.floor(note)-1;i<=Math.ceil(note)+1;i++){
      if(allowed&&!allowed.includes((i-(root||0)+120)%12))continue;
      if(Math.abs(i-note)<Math.abs(offset))offset=i-note;
    }
    return clamp(offset,-1,1)*clamp(strength,0,100)/100;
  }
  function dynamics(a,env){
    const threshold=clamp(a.trigger29??-26,-60,0),ratio=clamp(a.ratio29??4,1,20);
    const attack=Math.exp(-10/clamp(a.attack29??15,1,250)),release=Math.exp(-10/clamp(a.release29??250,20,1500));
    let gain=1;
    return env.map(x=>{
      const over=Math.max(0,20*Math.log10(Math.max(1e-7,x))-threshold);
      const target=10**(-Math.min(clamp(a.depth29,0,30),over*(1-1/ratio))/20);
      gain=target+(gain-target)*(target<gain?attack:release);
      return gain;
    });
  }
  function controls(root,a,change){
    const fields={
      tune29:['Pitch correction %',0,100,0],depth29:['Max ducking · dB',0,30,0],
      trigger29:['Threshold · dB',-60,0,-26],ratio29:['Ratio',1,20,4],
      attack29:['Attack · ms',1,250,15],release29:['Release · ms',20,1500,250],
      trem29:['Tremolo %',0,100,0],pulse29:['Pulses per beat',1,8,2],bits29:['Bit depth · 16 off',4,16,16]
    };
    const input=k=>{const [title,lo,hi,d]=fields[k];return field25(k,title,a[k]??d,lo,hi,1)};
    root.insertAdjacentHTML('beforeend','<details id="dynamics29"><summary>Pitch correction &amp; sidechain</summary>'+
      '<p class="hint">For one voice or instrument at a time. Unvoiced sounds pass through.</p><div class="creatorGrid">'+input('tune29')+
      select25('scale29','Scale',{0:'Chromatic',1:'Major',2:'Natural minor'},a.scale29||0)+
      select25('root29','Key',Object.fromEntries('C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ').map((n,i)=>[i,n])),a.root29||0)+'</div>'+
      '<h3>Sidechain compressor</h3><p class="hint">Turn up Max ducking to lower this clip when the key layer plays. Automatic follows the loudest other clip at each moment.</p>'+
      '<div class="creatorGrid">'+select25('key29','Key layer',{0:'Automatic',...Object.fromEntries(Array.from({length:8},(_,i)=>[i+1,'Layer '+(i+1)]))},a.key29||0)+
      ['depth29','trigger29','ratio29','attack29','release29'].map(input).join('')+'</div>'+
      '<button class="secondary full" id="autoDuck29">Auto duck · 9 dB</button>'+
      '<h3>Rhythm &amp; texture</h3><div class="creatorGrid">'+['trem29','pulse29','bits29'].map(input).join('')+'</div></details>');
    for(const k of [...Object.keys(fields),'scale29','root29','key29']){
      $(k).onchange=()=>{
        const el=$(k),[,lo,hi,d]=fields[k]||['',0,11,0];
        a[k]=el.value===''?d:clamp(Math.round(+el.value),lo,hi);el.value=a[k];change();
      };
    }
    $('autoDuck29').onclick=()=>{
      for(const [k,v] of Object.entries({depth29:9,key29:0,ratio29:4,trigger29:-26,attack29:15,release29:260})){
        a[k]=v;$(k).value=v;
      }
      change();
    };
  }
  // A stereo mid/side mask in overlapping 23 ms frames. Sum the focus and
  // residual to recover the original. This is a location filter, not a voice model.
  async function separate(buf,backing){
    const n=1024,hop=n/2,win=Float64Array.from({length:n},(_,i)=>Math.sin(Math.PI*(i+.5)/n));
    const cos=Float64Array.from(win,(_,i)=>Math.cos(2*Math.PI*i/n));
    const sin=Float64Array.from(win,(_,i)=>Math.sin(2*Math.PI*i/n));
    const rev=Uint16Array.from(win,(_,i)=>{let r=0;for(let m=1;m<n;m*=2){r=r*2+(i&1);i>>=1}return r});
    function fft(x,y,inv){
      for(let i=0;i<n;i++){const j=rev[i];if(j>i){const a=x[i],b=y[i];x[i]=x[j];y[i]=y[j];x[j]=a;y[j]=b}}
      for(let m=2;m<=n;m*=2)for(let j=0;j<n;j+=m)for(let i=0;i<m/2;i++){
        const a=j+i,b=a+m/2,k=i*n/m,c=cos[k],s=inv?sin[k]:-sin[k];
        const r=c*x[b]-s*y[b],t=s*x[b]+c*y[b];
        x[b]=x[a]-r;y[b]=y[a]-t;x[a]+=r;y[a]+=t;
      }
    }
    const l=buf.getChannelData(0),r=buf.getChannelData(1);
    const [mid,mi,side,si,prev]=Array.from({length:5},()=>new Float64Array(n));
    for(let base=-hop;base<l.length;base+=hop){
      mi.fill(0);si.fill(0);
      for(let i=0;i<n;i++){
        const x=l[base+i]||0,y=r[base+i]||0;
        mid[i]=(x+y)*.5*win[i];side[i]=(x-y)*.5*win[i];
      }
      fft(mid,mi,false);fft(side,si,false);
      for(let k=0;k<n;k++){
        const hz=Math.min(k,n-k)*SR/n,a=mid[k]**2+mi[k]**2,b=side[k]**2+si[k]**2;
        const mask=a/(1e-12+a+3*b)/(1+(120/Math.max(1,hz))**4)/(1+(hz/8000)**4);
        mid[k]*=mask;mi[k]*=mask;
      }
      fft(mid,mi,true);
      for(let i=0;i<hop;i++){
        const j=base+i,voice=prev[i]+mid[i]*win[i]/n;
        prev[i]=mid[i+hop]*win[i+hop]/n;
        if(j<0||j>=l.length)continue;
        l[j]=backing?l[j]-voice:voice;r[j]=backing?r[j]-voice:voice;
      }
      if(base%(hop*128)===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return buf;
  }
  return {detect,correction,dynamics,controls,separate};
})();
