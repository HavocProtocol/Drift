'use strict';
// All design data is plain project state. Keep decoded media and fonts outside
// it so undo, project versions and export checkpoints never copy frame buffers.
const video29=(()=>{
  const transitions={fade:'Crossfade',wipe:'Wipe right',slide:'Slide up',iris:'Iris open',zoom:'Zoom in',cut:'Hard cut'};
  const dances={classic:'Classic',shuffle:'Side shuffle',hop:'Bunny hop',wave:'Paw wave',rock:'Headbang'};
  const blends={'source-over':'Normal',screen:'Screen',multiply:'Multiply',lighter:'Add light','soft-light':'Soft light'};
  const lyrics={fade:'Fade',rise:'Rise',pop:'Pop',glow:'Glow',type:'Type on',slide:'Slide across',pulse:'Beat pulse',float:'Float',
    echo:'Color echo',underline:'Draw underline',focus:'Focus in',bounce:'Bounce in',plate:'Caption box'};
  const ranges={gain:['Response %',0,250],tempo:['Motion %',10,250],stroke:['Line width %',25,300]};
  const weights={400:'Regular',600:'Semibold',800:'Bold'};
  const valid=(obj,key)=>typeof key==='string'&&Object.hasOwn(obj,key);
  function validate(v,assert){
    if(v.weight===undefined)v.weight=800;
    if(v.italic===undefined)v.italic=false;
    if(v.transition===undefined)v.transition='fade';
    assert(valid(transitions,v.transition));
    for(const cut of v.cuts)assert(cut.transition===undefined||valid(transitions,cut.transition));
    for(const layer of v.layers){
      if(layer.kind==='spectrum'){
        assert(valid(style25,layer.style)&&layer.style!=='none');
        assert(typeof layer.color==='string'&&/^#[0-9a-f]{6}$/i.test(layer.color));
      }
      if(layer.kind==='cat')assert(valid(dances,layer.dance));
      if(layer.blend!==undefined)assert(valid(blends,layer.blend));
      if(layer.ink!==undefined)assert(typeof layer.ink==='string'&&/^#[0-9a-f]{6}$/i.test(layer.ink));
      for(const [key,[,lo,hi]] of Object.entries(ranges)){
        const x=layer[key];
        assert(x===undefined||Number.isFinite(x)&&x>=lo&&x<=hi);
      }
    }
    for(const cue of v.lyrics)assert(cue.animation===undefined||valid(lyrics,cue.animation));
    for(const item of [v,...v.layers]){
      if(item.weight!==undefined)assert(Number.isInteger(item.weight)&&Object.hasOwn(weights,item.weight));
      if(item.italic!==undefined)assert(typeof item.italic==='boolean');
    }
  }
  // Both native choosers cap input at 2 MiB. Check projects and browser files
  // too, before allocating the buffer. Hand the WebView raw bytes, never CSS.
  async function font(data){
    if(!(data instanceof Blob)||data.size<12||data.size>2097152)throw Error('Choose a TTF, OTF or WOFF2 font up to 2 MiB.');
    const buffer=await data.arrayBuffer(),header=new DataView(buffer),type=header.getUint32(0);
    const woff2=type===0x774f4632;
    if(woff2?(data.size<48||header.getUint32(8)!==data.size||header.getUint32(16)>16777216):
       (type!==0x00010000&&type!==0x4f54544f&&type!==0x74727565))
      throw Error('Choose a valid TTF, OTF or WOFF2 font.');
    try{return await new FontFace('DriftCustom',buffer).load()}
    catch{throw Error('This font could not be opened. Choose another TTF, OTF or WOFF2 file.')}
  }
  function type(item,size,family,fallback){
    const face=valid(typefaces,family)?family:fallback;
    return (item.italic?'italic ':'')+(item.weight||800)+' '+size+'px '+face+', sans-serif';
  }
  function typeFields(item,prefix){
    return select25(prefix+'Weight29','Weight',weights,item.weight??800)+
      select25(prefix+'Slant29','Slant',{no:'Upright',yes:'Italic'},item.italic?'yes':'no');
  }
  function bindType(item,prefix,save){
    const weight=$(prefix+'Weight29'),italic=$(prefix+'Slant29');
    weight.value=item.weight??800;italic.value=item.italic?'yes':'no';
    weight.onchange=()=>{item.weight=+weight.value;save()};
    italic.onchange=()=>{item.italic=italic.value==='yes';save()};
  }
  function initial(kind){
    if(kind==='spectrum')return {style:v25.style==='none'?'bloom':v25.style,color:look.accent,ink:look.particle,gain:100,tempo:100,stroke:100};
    if(kind==='cat')return {dance:look.dance29==='classic'?'shuffle':look.dance29,color:look.hood28,ink:look.phones28,tempo:100};
    return {};
  }
  function fields(l){
    const spectrum=l.kind==='spectrum',cat=l.kind==='cat';
    let html=select25('blend29','Blend',blends,l.blend||'source-over');
    if(l.kind==='text')html+=typeFields(l,'text');
    if(!spectrum&&!cat)return html;
    const {none,...styles}=style25;
    html+=spectrum?select25('style29','Visualizer',styles,l.style):select25('dance29','Cat dance',dances,l.dance);
    html+='<label class="field">'+(cat?'Headphones':'Second color')+'<input id="ink29" type="color" value="'+h(l.ink||look.particle)+'"></label>';
    for(const [k,[name,min,max]] of Object.entries(ranges))
      if(spectrum||k==='tempo')html+=field25(k+'29',name,l[k]??100,min,max,1);
    return html;
  }
  function bind(l,save){
    if(l.kind==='text')bindType(l,'text',save);
    const syncMotion=()=>{
      if(l.kind==='spectrum')$('tempo29').closest('label').hidden=['scope','mirror'].includes(l.style);
    };
    syncMotion();
    for(const k of ['style','dance','blend','ink']){
      const el=$(k+'29');
      if(el)el.onchange=()=>{l[k]=el.value;syncMotion();save()};
    }
    for(const [k,[,lo,hi]] of Object.entries(ranges)){
      const el=$(k+'29');
      if(el)el.onchange=()=>{el.value=l[k]=clamp(Math.round(+el.value),lo,hi);save()};
    }
  }
  // Paint only the art currently visible, directly into the target canvas.
  // A cut entering from bare footage reveals the photo already underneath.
  function scene(c,w,h,t,v,paint){
    function reveal(n,kind,progress){
      const f=kind==='cut'?1:clamp(progress,0,1);
      if(f===1){paint(n);return}
      if(!f)return;
      c.save();
      const a=f*f*(3-2*f);
      if(kind==='slide')c.translate(0,(1-a)*h);
      else if(kind==='wipe'||kind==='iris'){
        c.beginPath();
        if(kind==='iris')c.arc(w/2,h/2,Math.hypot(w,h)*.5*a,0,Math.PI*2);
        else c.rect(0,0,w*a,h);
        c.clip();
      }else{
        c.globalAlpha=f;
        if(kind==='zoom'){
          const z=1+.3*(1-a);c.translate(w/2,h/2);c.scale(z,z);c.translate(-w/2,-h/2);
        }
      }
      paint(n);c.restore();
    }
    function playlist(){
      const list=v.scenes;
      if(!list.length)return;
      const i=Math.floor(t/v.period);
      const p=i&&v.fade&&list.length>1&&v.transition!=='cut'?Math.min(1,(t-i*v.period)/Math.min(v.fade,v.period)):1;
      if(p<1)paint(list[(i-1)%list.length]);
      reveal(list[i%list.length],v.transition,p);
    }
    const clip=v.cuts.findLast(x=>t>=x.start&&t<x.end);
    if(!clip)return playlist();
    // Older placed scenes have no transition field and remain hard cuts.
    const kind=clip.transition||'cut';
    const p=kind!=='cut'&&v.fade?(t-clip.start)/Math.min(clip.end-clip.start,v.fade):1;
    if(p<1){
      const prior=v.cuts.findLast(x=>x!==clip&&x.start<clip.start&&x.end>=clip.start);
      if(prior)paint(prior.n);else playlist();
    }
    reveal(clip.n,kind,p);
  }
  function spectrum(c,w,h,t,b,style,amp,alpha){
    const u=Math.min(w,h),tau=Math.PI*2;
    if(style==='skyline'){
      const col=w*.82/48,width=col*Math.min(.96,.72*c.lineWidth/(u*.004));
      for(let i=0;i<48;i++){
        const a=amp(i*63/47),height=u*(.035+.29*a+.015*Math.cos(i*.75+t*2)+.028*b.kick);
        c.globalAlpha=alpha*.96;c.fillRect((i-24)*col,-height,width,height);
        c.globalAlpha=alpha*.26;c.fillRect((i-24)*col,u*.01,width,height*.4);
      }
    }else if(style==='bloom'){
      c.rotate(t*.14);
      for(let i=0;i<32;i++){
        const r=u*(.07+.16*amp(2*i)+.03*Math.sin(i*.7854+t*2)+.05*b.kick);
        c.rotate(tau/32);c.beginPath();c.moveTo(.08*u,0);
        c.bezierCurveTo(.17*u,-r*.24,r+.08*u,-r*.1,r+.08*u,0);
        c.bezierCurveTo(r+.08*u,r*.1,.17*u,r*.24,.08*u,0);c.stroke();
      }
    }else{
      for(let i=0;i<64;i++){
        const a=t*1.75-tau*i/64,r=u*(.13+.17*amp(i)+.03*b.kick);
        c.globalAlpha=alpha*(.12+.88*(1-i/64)**2);
        c.beginPath();c.arc(0,0,r,a,a+tau/70);c.stroke();
        c.beginPath();c.moveTo(0,0);c.lineTo(r*Math.cos(a),r*Math.sin(a));c.stroke();
      }
    }
  }
  function line(c,animation,size,width,cue,progress,intro){
    const color=cue.color||v25.lyricColor;
    if(animation==='focus')c.filter='blur('+((1-intro)*size*.22)+'px)';
    if(animation==='bounce')c.translate(0,-size*(1-ease26(intro,'bounce')));
    if(animation==='underline'){
      c.fillStyle=color;c.fillRect(-width/2,size*.65,width*progress,size*.07);
    }
    if(animation==='plate'){
      c.fillStyle='#10091cd9';c.beginPath();
      c.roundRect(-width/2-size*.2,-.68*size,width+.4*size,1.36*size,.24*size);c.fill();
    }
    if(animation==='echo'){
      c.save();c.fillStyle=color;c.globalAlpha=.58;
      const spread=size*(.06+.4*(1-intro));
      c.fillText(cue.text,spread,spread,width);
      c.globalAlpha=.3;c.fillText(cue.text,2*spread,2*spread,width);c.restore();
    }
  }
  return {transitions,dances,lyrics,validate,font,type,typeFields,bindType,initial,fields,bind,scene,spectrum,line};
})();
