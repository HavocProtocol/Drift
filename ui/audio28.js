'use strict';
// Each layer owns its bus. The master and each aligned WAV stem use the same path.
const audio28=(()=>{
  const names={eq:'Parametric EQ',comp:'Compressor',limit:'Limiter'};
  function clean(raw={}){
    if(!raw||typeof raw!=='object')raw={};
    const num=(n,min,max,d)=>Number.isFinite(n)?clamp(n,min,max):d;
    const order=Array.isArray(raw.order)?raw.order.slice(0,3).filter(k=>typeof k==='string'&&Object.hasOwn(names,k)):[];
    return {order:[...new Set([...order,...Object.keys(names)])],
      eq:raw.eq===true,comp:raw.comp===true,limit:raw.limit===true,
      bands:[70,260,1000,4200,12000].map((hz,i)=>{
        const b=raw.bands?.[i];
        return {hz:num(b?.hz,25,20000,hz),db:num(b?.db,-18,18,0),q:num(b?.q,.15,12,1)};
      }),threshold:num(raw.threshold,-60,0,-21),ratio:num(raw.ratio,1,20,3),knee:num(raw.knee,0,40,8),
      attack:num(raw.attack,0,250,8),release:num(raw.release,10,1000,160),makeup:num(raw.makeup,-12,12,0),
      ceiling:num(raw.ceiling,-18,0,-1)};
  }
  // RBJ peak filters at the studio mix rate. Use the same coefficients for the curve and bounce.
  function coeff(b){
    const w=2*Math.PI*b.hz/SR,A=10**(b.db/40),alpha=Math.sin(w)/(2*b.q),a0=1+alpha/A;
    return [(1+alpha*A)/a0,-2*Math.cos(w)/a0,(1-alpha*A)/a0,(1-alpha/A)/a0];
  }
  function response(bands,hz){
    let db=0;
    const w=2*Math.PI*hz/SR,x=Math.cos(w),y=Math.sin(w),z=Math.cos(2*w),q=Math.sin(2*w);
    for(const b of bands){
      const [v,t,u,a]=coeff(b);
      db+=20*Math.log10(Math.hypot(v+t*x+u*z,t*y+u*q)/Math.hypot(1+t*x+a*z,t*y+a*q));
    }
    return db;
  }
  function process(buf,s){
    const l=buf.getChannelData(0),r=buf.getChannelData(1);
    for(const k of s.order){
      if(!s[k])continue;
      if(k==='eq'){
        for(const b of s.bands)if(b.db){
          const [v,t,u,a]=coeff(b);
          for(const data of [l,r]){
            let x=0,y=0;
            for(let i=0;i<data.length;i++){
              const input=data[i],out=input*v+x;
              x=t*(input-out)+y;y=u*input-a*out;data[i]=out;
            }
          }
        }
        continue;
      }
      // Use one gain for both channels, with no delay relative to dry layers.
      const peak=k==='limit',top=10**(s.ceiling/20),makeup=peak?1:10**(s.makeup/20);
      const attack=s.attack?Math.exp(-1000/(SR*s.attack)):0,release=Math.exp(-1000/(SR*(peak?65:s.release)));
      let g=1;
      for(let i=0;i<l.length;i++){
        const x=Math.max(Math.abs(l[i]),Math.abs(r[i]),1e-9);
        let target;
        if(peak)target=Math.min(1,top/x);
        else{
          let d=20*Math.log10(x)-s.threshold;
          d=d< -s.knee/2?0:d>=s.knee/2?d:(d+s.knee/2)**2/(2*s.knee);
          target=10**(-d*(1-1/s.ratio)/20);
        }
        g=target+(g-target)*(target<g?(peak?0:attack):release);
        l[i]*=g*makeup;r[i]*=g*makeup;
      }
    }
    return buf;
  }
  function clip(a,buf,bpm){
    if(!a.reverse28&&!a.stutter28&&!a.isolate28)return {clip:a,buf};
    const from=Math.round(a.from*SR)-media27.offset(buf),to=Math.round(a.to*SR)-media27.offset(buf);
    const len=Math.min(to,buf.length)-from;
    if(from<0||len<1)throw Error('Clip outside source.');
    const result=new AudioBuffer({length:len,numberOfChannels:2,sampleRate:SR});
    const left=buf.getChannelData(0),right=buf.getChannelData(buf.numberOfChannels-1);
    const l=result.getChannelData(0),r=result.getChannelData(1);
    const beat=60*SR/(bpm>=30?bpm:120),steps=[2,4,8,16].includes(a.stutter28)?a.stutter28:0;
    for(let i=0;i<len;i++){
      let p=i;
      if(steps){
        const bar=Math.floor(i/beat),step=Math.floor((i-bar*beat)*steps/beat);
        p=Math.max(0,Math.min(len-1,i-Math.round(step*beat/steps)));
      }
      const j=from+(a.reverse28?len-p-1:p);
      const x=left[j],y=right[j],mid=(x+y)*.5;
      if(a.isolate28===1){l[i]=r[i]=mid}
      else if(a.isolate28===2){l[i]=x-mid;r[i]=y-mid}
      else{l[i]=x;r[i]=y}
    }
    return {clip:{...a,from:0,to:len/SR},buf:result};
  }
  function mount(root,clip,lane,modify){
    const s=lane.chain;
    root.innerHTML='<details id="bus28"><summary>Layer effects · '+h(lane.name)+'</summary>'+
      '<p class="hint">Drag the EQ points. Each effect processes the entire layer in the order shown.</p>'+
      '<div id="rack28"></div><button class="subbtn" id="flat28">Reset layer effects</button></details>'+
      '<details id="edit28"><summary>Reverse, stutter &amp; separation</summary><div class="creatorGrid">'+
      '<label class="row">Reverse clip<input id="reverse28" type="checkbox" '+(clip.reverse28?'checked':'')+'></label>'+
      select25('stutter28','Stutter per beat',{0:'Off',2:'Twice',4:'4 repeats',8:'8 repeats',16:'16 repeats'},clip.stutter28||0)+
      select25('isolate28','Stereo separation · experimental',{0:'Full stereo',1:'Center · vocal focus',2:'Sides · reduce center',3:'Spectral · voice focus',4:'Spectral · backing'},clip.isolate28||0)+
      select25('pan28','Pan automation',{off:'Choose movement',sweep:'Left to right',back:'Right to left',round:'Round trip',reset:'Center'},'off')+
      '</div><p class="hint">Center also includes centered drums and bass. Sides can silence mono audio. Stutter uses the mixer tempo or 120 BPM. Pan movements replace the existing pan points.</p></details>';
    root.inert=lane.lock;
    audio29.controls(root,clip,modify);
    for(const k of ['reverse28','stutter28','isolate28'])$(k).onchange=e=>{clip[k]=k==='reverse28'?e.target.checked:+e.target.value;modify()};
    $('pan28').onchange=e=>{
      const mode=e.target.value;if(mode==='off')return;
      const v=mode==='sweep'?[-100,100]:mode==='back'?[100,-100]:mode==='round'?[-100,100,-100]:[0,0];
      (clip.keys??={}).pan=v.map((x,i)=>({t:i/(v.length-1),v:x,curve:'sine'}));
      $('c_pan').value=clip.pan=v[0];$('c_endPan').value=clip.endPan=v.at(-1);modify();
      e.target.value='off';
    };
    const settings={threshold:['Threshold · dB',-60,0],ratio:['Ratio',1,20],knee:['Knee · dB',0,40],attack:['Attack · ms',0,250],release:['Release · ms',10,1000],makeup:['Makeup · dB',-12,12],ceiling:['Ceiling · dBFS',-18,0]};
    function rack(){
      const out=$('rack28');
      out.innerHTML=s.order.map((k,i)=>'<section><div class="tools"><label><input type="checkbox" id="'+k+'On28" '+(s[k]?'checked':'')+'> '+names[k]+'</label>'+
        (i?'<button class="subbtn" data-up="'+i+'" aria-label="Move '+names[k]+' earlier">↑</button>':'')+
        (i<2?'<button class="subbtn" data-down="'+i+'" aria-label="Move '+names[k]+' later">↓</button>':'')+'</div>'+
        (k==='eq'?'<canvas width="900" height="266" id="response28" aria-label="EQ response from 25 Hz to 20 kHz. Edit any band using the fields below."></canvas>'+
          '<div class="creatorGrid">'+select25('band28','Band',{0:'1 · Low',1:'2 · Warmth',2:'3 · Mid',3:'4 · Presence',4:'5 · Air'},2)+
          field25('hz28','Frequency · Hz',1000,25,20000,1)+field25('db28','Gain · dB',0,-18,18,.1)+field25('q28','Q',1,.15,12,.05)+'</div>':
          '<div class="creatorGrid">'+Object.keys(settings).filter(x=>(k==='limit')===(x==='ceiling')).map(x=>field25(x+'28',settings[x][0],s[x],...settings[x].slice(1),.1)).join('')+'</div>')+'</section>').join('')+
          '<p class="hint">For peak protection, put Limiter last. The master can still clip when layers sum.</p>';
      for(const k of s.order)$(k+'On28').onchange=e=>{s[k]=e.target.checked;modify();graph()};
      function enable(k){$(k+'On28').checked=s[k]=true;modify()}
      for(const x of Object.keys(settings))$(x+'28').onchange=({target:t})=>{
        t.value=s[x]=clamp(+t.value,+t.min,+t.max);enable(x==='ceiling'?'limit':'comp');
      };
      for(const btn of out.querySelectorAll('button'))btn.onclick=()=>{
        const i=+(btn.dataset.up||btn.dataset.down),j=i+(btn.dataset.up?-1:1);
        [s.order[i],s.order[j]]=[s.order[j],s.order[i]];modify();rack();
      };
      const cv=$('response28'),c=cv.getContext('2d'),band=$('band28');
      const X=b=>34+832*Math.log(b.hz/25)/Math.log(800),Y=db=>121-5.5*db;
      function graph(){
        c.clearRect(0,0,900,266);c.font='18px Inter';c.fillStyle='#c3bad6';c.strokeStyle='#504560';
        for(const n of [-18,-9,0,9,18]){c.fillText(n,0,Y(n)+6);c.beginPath();c.moveTo(34,Y(n));c.lineTo(866,Y(n));c.stroke()}
        for(const hz of [25,100,500,1000,5000,20000])c.fillText(hz>=1000?hz/1000+'k':hz,X({hz})-10,252);
        c.save();c.strokeStyle=s.eq?'#c4adff':'#948da4';c.lineWidth=4;c.beginPath();
        for(let i=0;i<=416;i++)c.lineTo(34+2*i,Y(clamp(response(s.bands,25*800**(i/416)),-21,21)));
        c.stroke();c.restore();
        s.bands.forEach((b,i)=>{c.fillStyle=i===+band.value?'#ffd2d9':'#c3abff';c.beginPath();c.arc(X(b),Y(b.db),i===+band.value?13:9,0,Math.PI*2);c.fill()});
      }
      function refresh(){for(const x of ['hz','db','q'])$(x+'28').value=s.bands[+band.value][x];graph()}
      band.onchange=refresh;
      for(const x of ['hz','db','q'])$(x+'28').onchange=({target:t})=>{
        s.bands[+band.value][x]=clamp(+t.value,+t.min,+t.max);enable('eq');refresh();
      };
      function move(e,first){
        const rect=cv.getBoundingClientRect(),x=(e.clientX-rect.left)*900/rect.width,y=(e.clientY-rect.top)*266/rect.height;
        if(first){
          const dist=s.bands.map(b=>Math.hypot(x-X(b),y-Y(b.db)));
          band.value=dist.indexOf(Math.min(...dist));cv.setPointerCapture(e.pointerId);
        }
        const b=s.bands[+band.value];
        b.hz=Math.round(25*800**clamp((x-34)/832,0,1));b.db=Math.round(clamp((121-y)/5.5,-18,18)*10)/10;
        s.eq=$('eqOn28').checked=true;refresh();
      }
      cv.onpointerdown=e=>move(e,true);
      cv.onpointermove=e=>{if(cv.hasPointerCapture(e.pointerId))move(e,false)};
      cv.onlostpointercapture=()=>modify();refresh();
    }
    $('flat28').onclick=()=>{Object.assign(s,clean());modify();rack()};rack();
  }
  async function stems(clips,buffers,mixer,update){
    const lanes=[...new Set(available25(clips).map(a=>a.lane))].sort((a,b)=>a-b);
    if(!lanes.length)throw Error('Unmute a layer before exporting.');
    const secs=Math.max(...clips.map(end25))+3;
    if(renderStats.space>0&&renderStats.space<secs*(lanes.length*2+1)*SR*4/1048576+32)
      throw Error('Free more disk space to export the stems.');
    if(!await request('batchBegin'))throw Error('Cannot start stem export.');
    try{
      for(const [i,id] of lanes.entries()){
        const name=mixer.lanes[id].name,format='wav';
        update('Rendering '+(i+1)+' of '+lanes.length+' · '+name);
        const audio=await bounce25(clips,buffers,mixer,id);
        if(!await request('target',{name,format,inside:false,visual}))throw Error('Could not start WAV output.');
        await sendPCM(audio,data=>sendMedia('pcm',data),p=>update(name+' · '+Math.round(p*100)+'%'));
        await request('finish',{format,visual,seconds:audio.duration});
      }
      return await request('batchEnd');
    }catch(e){post('abort');throw e}
  }
  return {clean,process,response,clip,mount,stems};
})();
