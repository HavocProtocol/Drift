"use strict";
const controls={
  brightness:['Brightness',25,175,100],blur:['Blur',0,18,0],saturation:['Saturation',0,200,100],
  sensitivity:['Beat sensitivity',0,200,100],density:['Particle density',0,200,100],
  scale:['Spectrum size',30,200,100],x:['Spectrum X',0,100,50],y:['Spectrum Y',0,100,67],
  shake28:['Camera shake',0,100,0],
  size:['Dancer size',40,200,100],dx:['Dancer X',0,100,50],dy:['Dancer Y',10,100,90],
  tx:['Text X',0,100,50],ty:['Text Y',0,100,20],font:['Text size',50,200,100]
};
function cleanLook(raw={}){
  const color=(v,d)=>/^#[0-9a-f]{6}$/i.test(v)?v:d;
  const o={dance29:['shuffle','hop','wave','rock'].includes(raw.dance29)?raw.dance29:'classic',
    fur28:color(raw.fur28,'#fff3ed'),hood28:color(raw.hood28,'#c8adff'),phones28:color(raw.phones28,'#a181ff'),
    accent:color(raw.accent,'#bea6ff'),particle:color(raw.particle,'#ffe8d5'),
    style:['classic','bars','wave','circle'].includes(raw.style)?raw.style:'classic',
    character:raw.character==='owl'?'owl':'cat',placed:raw.placed===true,
    caption:typeof raw.caption==='string'?raw.caption.replace(/[\x00-\x1f]/g,' ').slice(0,100):'',
    metadata:raw.metadata===true};
  for(const [k,[,min,max,init]] of Object.entries(controls))o[k]=Number.isFinite(raw[k])?clamp(raw[k],min,max):init;
  return o;
}
let look=cleanLook(get('sceneLook',{})||{});
function applyLook(value){
  look=cleanLook(value);
  document.documentElement.style.setProperty('--accent',look.accent);
  document.documentElement.classList.toggle('designSpectrum',look.style!=='classic');
  $('meter').hidden=!spectrum||look.style!=='classic';
  put('sceneLook',look);
}
applyLook(look);
function designScene(){
  const looks=get('looks',[]);
  const sliders=keys=>keys.split(' ').map(k=>{
    const [label,min,max]=controls[k];
    return '<label class="eqRow"><span>'+label+'</span><input type="range" id="look_'+k+'" min="'+min+'" max="'+max+'" value="'+look[k]+'"><output>'+look[k]+'</output></label>';
  }).join('');
  const toggle=(id,title,v)=>'<label class="row">'+title+'<input type="checkbox" id="'+id+'" '+(v?'checked':'')+'></label>';
  popup('Design your visual','<div class="editPair"><label class="row">Accent<input type="color" id="accent" value="'+look.accent+'"></label><label class="row">Particles<input type="color" id="particle" value="'+look.particle+'"></label></div>'+
    '<div class="lookPanel">'+sliders('brightness blur saturation sensitivity density')+
    '<label class="row">Spectrum<select id="spectrumStyle"><option value="classic">Classic</option><option value="circle">Orbit</option><option value="bars">Bars</option><option value="wave">Wave</option></select></label>'+
    '<div id="customBars">'+sliders('scale x y')+'</div>'+
    '<label class="row">Dancer<select id="character"><option value="cat">Headphone cat</option><option value="owl">Night owl</option></select></label>'+
    select25('pose29','Cat dance',video29.dances,look.dance29)+
    '<details><summary>Headphone cat colors</summary><div class="creatorGrid">'+
      [['fur28','Fur'],['hood28','Hoodie'],['phones28','Headphones']].map(([key,name])=>'<label class="row">'+name+'<input id="'+key+'" type="color" value="'+look[key]+'"></label>').join('')+'</div></details>'+
    sliders('shake28')+toggle('placeDancer','Custom dancer position',look.placed)+sliders('size dx dy')+
    '<label class="field">Caption<input id="overlayText" maxlength="100" value="'+h(look.caption)+'" placeholder="Optional text"></label>'+
    toggle('useTags','Include title and artist',look.metadata)+sliders('font tx ty')+'</div>'+
    '<h3>Visual presets</h3><label class="field">Name<input id="lookName" maxlength="42" placeholder="My scene"></label>'+
    '<div class="editPair"><button class="secondary" id="storeLook">Save preset</button><button class="secondary" id="resetLook">Reset look</button></div>'+
    looks.map((p,i)=>'<div class="row"><button data-look="'+i+'">'+h(p.name)+'</button><button data-drop-look="'+i+'" aria-label="Delete preset">×</button></div>').join('')+
    '<p class="hint">Shared presets include your caption, colors and layout. Personal images and audio stay on this device.</p>'+
    '<div class="editPair"><button class="secondary" id="importLook">Import</button><button class="secondary" id="shareLook">Share file</button></div>'+
    '<button class="primary full" id="finishLook">Done</button>');
  $('character').value=look.character;$('spectrumStyle').value=look.style;
  $('customBars').hidden=look.style==='classic';
  function change(k,v){
    if(k==='dx'||k==='dy')$('placeDancer').checked=true;
    if(k==='style'){
      spectrum=true;put('spectrum',true);$('customBars').hidden=v==='classic';
    }
    if(['dance29','fur28','hood28','phones28'].includes(k)){$('character').value='cat';look.character='cat';dancer=true;put('cat',true)}
    if(k==='character'||k==='size'||k==='dx'||k==='dy'){dancer=true;put('cat',true)}
    if(k==='density'||k==='particle'){particles=true;put('particles',true)}
    applyLook({...look,[k]:v,placed:$('placeDancer').checked});
  }
  for(const k of Object.keys(controls)){
    const el=$('look_'+k);rail(el);
    el.oninput=()=>{rail(el);el.nextElementSibling.textContent=el.value;change(k,+el.value)};
  }
  for(const [id,k] of Object.entries({pose29:'dance29',fur28:'fur28',hood28:'hood28',phones28:'phones28',accent:'accent',particle:'particle',character:'character',spectrumStyle:'style',overlayText:'caption',useTags:'metadata',placeDancer:'placed'})){
    $(id).oninput=e=>change(k,e.target.type==='checkbox'?e.target.checked:e.target.value);
  }
  const file=()=>({type:'DriftVisual',version:1,name:$('lookName').value.trim()||'My scene',look,scene:visual<7?visual:null,dancer,spectrum,particles,reactive});
  function use(p){
    if(p?.type!=='DriftVisual'||p.version!==1||!p.look||typeof p.look!=='object')throw Error('Choose a Drift visual preset.');
    if(Number.isInteger(p.scene)&&p.scene>=0&&p.scene<7)changeArt(p.scene);
    dancer=!!p.dancer;spectrum=!!p.spectrum;particles=!!p.particles;reactive=!!p.reactive;
    for(const [k,v] of Object.entries({cat:dancer,spectrum,particles,react:reactive}))put(k,v);
    applyLook(p.look);dialog.close();
  }
  $('storeLook').onclick=()=>{put('looks',[file(),...looks].slice(0,60));designScene();toast('Visual preset saved')};
  $('resetLook').onclick=()=>{applyLook({});designScene()};
  inner.querySelectorAll('[data-look]').forEach(b=>b.onclick=()=>use(looks[+b.dataset.look]));
  inner.querySelectorAll('[data-drop-look]').forEach(b=>b.onclick=()=>{looks.splice(+b.dataset.dropLook,1);put('looks',looks);designScene()});
  $('shareLook').onclick=async()=>{if(await request('writePreset',{data:JSON.stringify(file())}))toast('Visual preset saved')};
  $('importLook').onclick=async()=>{
    const data=await request('readPreset');if(!data)return;
    try{use(JSON.parse(data))}catch{toast('Choose a valid Drift visual preset')}
  };
  $('finishLook').onclick=()=>dialog.close();
}
function drawDesign(c,w,h,t,B,o,track){
  const unit=Math.min(w,h);
  if(o.style!=='classic'){
    const span=unit*o.scale*.003;
    c.save();c.translate(w*o.x/100,h*o.y/100);
    c.strokeStyle=o.accent;c.lineWidth=Math.max(1,span/68);c.lineCap='round';c.beginPath();
    for(let i=0;i<64;i++){
      const energy=B.bands?.[B.offset+Math.floor(i/4)]||0;
      const a=span*(.03+.43*energy+.1*B.kick),x=span*(i/31.5-1);
      if(o.style==='circle'){
        const theta=i*Math.PI/32,dx=Math.sin(theta),dy=Math.cos(theta);
        c.moveTo(.55*span*dx,.55*span*dy);c.lineTo((.55*span+a)*dx,(.55*span+a)*dy);
      }else if(o.style==='bars'){c.moveTo(x,a/2);c.lineTo(x,-a/2)}
      else c.lineTo(x,Math.sin(t*5+i*.43)*a);
    }
    c.stroke();c.restore();
  }
  const lines=[o.caption,...(o.metadata?[track?.title||track?.name,track?.artist]:[])].filter(Boolean);
  if(!lines.length)return;
  c.save();c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.shadowColor='#161224';c.shadowBlur=unit*.02;
  const size=unit*.00056*o.font;
  lines.forEach((line,i)=>{
    c.font=(i?'500 ':'700 ')+size*(i?.7:1)+'px Inter, sans-serif';
    c.fillText(line,w*o.tx/100,h*o.ty/100+i*size*1.1,w*.92);
  });c.restore();
}
// Original jointed owl. Wings and feet alternate on detected beats.
function nightOwl(c,t,B){
  const lift=B.kick,dir=B.step%2?1:-1;
  function ellipse(x,y,w,h,col,r=0){
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,w,h,r,0,Math.PI*2);c.fill();
  }
  ellipse(0,0,30-5*lift,5,'#16122670');
  for(const d of [-1,1])ellipse(d*13,-5-(dir===d?10*lift:0),9,4,'#ffc372');
  c.save();c.translate(0,-42-7*lift);c.rotate(.1*Math.sin(3*t)+dir*lift*.16);
  for(const d of [-1,1])ellipse(28*d,10,12,25,'#7153af',d*(.32+lift*1.27));
  ellipse(0,4,30,35,'#aa84ed');ellipse(0,12,18,21,'#ffe6c6');
  ellipse(0,-17,35,29,'#7652ac');
  for(const d of [-1,1]){
    ellipse(15*d,-18,15,17,'#fff6e5');ellipse(14*d,-18,9,Math.max(1,10-9*lift),'#25203e');
    ellipse(14*d+3,-21,2,2,'white');ellipse(34*d,-17,6,14,'#ed91bb');
  }
  c.fillStyle='#ffc372';c.beginPath();c.moveTo(-6,-8);c.lineTo(6,-8);c.lineTo(0,0);c.fill();c.restore();
}
