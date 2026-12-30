"use strict";
const $ = id => document.getElementById(id);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const header = document.querySelector('header');
const discordInvite=document.querySelector('meta[name="discord-invite"]')?.content||'';
if(/^https:\/\/discord\.gg\/[A-Za-z0-9-]{2,64}$/.test(discordInvite)){
  const button=document.querySelector('.soon button');
  button.disabled=false;
  button.parentElement.title='Join the Drift community';
  button.setAttribute('aria-label','Join Discord');
  button.onclick=()=>window.open(discordInvite,'_blank','noopener,noreferrer');
}
function scrolling(){
  header.classList.toggle('dark',scrollY>35);
  if(!motion.matches && scrollY<innerHeight*1.2)
    $('sky').style.setProperty('--shift',scrollY*.16+'px');
}
scrolling();
addEventListener('scroll',scrolling,{passive:true});
$('home').addEventListener('pointermove',e=>{
  if(!motion.matches && e.pointerType==='mouse')
    $('sky').style.setProperty('--mx',((e.clientX/innerWidth-.5)*-14)+'px');
});
for(let i=0;i<40;i++){
  const dot=document.createElement('i');
  dot.style.cssText='left:'+Math.random()*100+'%;top:'+Math.random()*94+'%;animation-delay:-'+Math.random()*12+'s';
  $('stars').append(dot);
}
const reveal=new IntersectionObserver(entries=>{
  for(const item of entries)if(item.isIntersecting){
    item.target.classList.remove('wait');
    reveal.unobserve(item.target);
  }
},{threshold:.09});
document.querySelectorAll('.reveal').forEach(el=>{
  if(!motion.matches && el.getBoundingClientRect().top>innerHeight) el.classList.add('wait');
  reveal.observe(el);
});
function menu(show){
  $('menu').classList.toggle('open',show);
  $('toggle').setAttribute('aria-expanded',String(show));
  $('toggle').textContent=show?'×':'☰';
}
$('toggle').onclick=()=>menu(!$('menu').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('#toggle'))menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});

const audio=$('audio'), speed=$('speed'), bass=$('bass'), verb=$('verb');
const players=document.querySelectorAll('[data-play]');
let context,eq,wet,analyser,samples;
function connect(){
  context=new AudioContext();
  const track=context.createMediaElementSource(audio);
  eq=context.createBiquadFilter();
  eq.type='lowshelf';eq.frequency.value=160;
  const space=context.createConvolver();
  const decay=context.createBuffer(2,context.sampleRate*1.9,context.sampleRate);
  for(let c=0;c<2;c++){
    const x=decay.getChannelData(c);
    for(let i=0;i<x.length;i++)x[i]=(Math.random()*2-1)*(1-i/x.length)**3;
  }
  space.buffer=decay;
  wet=context.createGain();
  analyser=context.createAnalyser();
  analyser.fftSize=512;
  samples=new Uint8Array(analyser.frequencyBinCount);
  track.connect(eq).connect(analyser);
  eq.connect(space).connect(wet).connect(analyser);
  analyser.connect(context.createDynamicsCompressor()).connect(context.destination);
  settings();
}
function settings(){
  audio.playbackRate=speed.value/100;
  speed.nextElementSibling.value=audio.playbackRate.toFixed(2)+'×';
  bass.nextElementSibling.value=bass.value+' dB';
  verb.nextElementSibling.value=verb.value+'%';
  if(context){
    eq.gain.setTargetAtTime(+bass.value,context.currentTime,.035);
    wet.gain.setTargetAtTime(verb.value/100,context.currentTime,.035);
  }
}
const mixes=[[100,0,0],[78,3,56],[105,9,8]], sliders=[speed,bass,verb];
function select(i){
  [...$('mixes').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  if(i>=0)sliders.forEach((s,j)=>s.value=mixes[i][j]);
  settings();
}
[...$('mixes').children].forEach((b,i)=>b.onclick=()=>select(i));
sliders.forEach(el=>el.oninput=()=>select(-1));
select(0);
const stamp=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
audio.ontimeupdate=()=>{
  $('seek').value=audio.currentTime;
  $('time').value=stamp(audio.currentTime);
  $('track').textContent=audio.paused?'Drift original':stamp(audio.currentTime)+' / '+stamp(audio.duration||42);
};
audio.onloadedmetadata=()=>{$('seek').max=audio.duration;settings()};
$('seek').oninput=()=>{audio.currentTime=+$('seek').value};
players.forEach(b=>b.onclick=async()=>{
  try{
    $('audioError').textContent='';
    if(!audio.paused){audio.pause();return}
    if(!context)connect();
    await Promise.all([context.resume(),audio.play()]);
  }catch{
    $('audioError').textContent='The demo couldn’t play. Try again in a browser with Web Audio.';
    $('track').textContent='Audio unavailable';
  }
});
let frame;
function playback(){
  const playing=!audio.paused;
  document.body.classList.toggle('playing',playing);
  for(const b of players){
    const label=playing?'Pause demo':'Play demo';
    b.setAttribute('aria-label',label);
    b.querySelector('use').setAttribute('href',playing?'#pause':'#play');
    if(b.querySelector('span'))b.querySelector('span').textContent=label;
  }
  audio.ontimeupdate();
  cancelAnimationFrame(frame);draw();
}
audio.onplay=audio.onpause=playback;
const wave=$('wave').getContext('2d'),bars=$('bars').getContext('2d');
function draw(){
  const active=!audio.paused&&!motion.matches;
  if(active)analyser.getByteFrequencyData(samples);
  for(const [ctx,n] of [[wave,40],[bars,96]]){
    const {width:w,height:h}=ctx.canvas;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle=ctx===wave?'#e4d2ff':'#fff9';
    for(let j=0;j<n;j++){
      const f=active?samples[1+Math.floor(160*(j/n)**2)]/255:.2+.7*Math.sin(j*.75)**2*Math.cos(j*.22)**2;
      const len=h*(.08+f*.84);
      ctx.fillRect(j*w/n,(h-len)/2,w/n*.52,len);
    }
  }
  if(active)frame=requestAnimationFrame(draw);
}
motion.addEventListener('change',playback);draw();
const scenes=['Sunset Drive','Moonrise','Neon Rush','Pink Palms','Golden Hour','Eclipse','Aurora'];
const layers=document.querySelectorAll('.scene');
let scene=0,front=0;
function choose(n){
  scene=(n+scenes.length)%scenes.length;
  const btn=$('looks').children[scene];
  if(layers[front].dataset.scene!==String(scene)){
    layers[front].style.opacity=0;front=1-front;
    layers[front].style.backgroundImage=btn.style.backgroundImage;
    layers[front].style.opacity=1;layers[front].dataset.scene=scene;
  }
  $('count').textContent='0'+(scene+1)+' / 07';$('name').textContent=scenes[scene];
  [...$('looks').children].forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
}
scenes.forEach((name,i)=>{
  const btn=document.createElement('button');
  btn.setAttribute('aria-label',name);
  btn.title=name;
  btn.style.backgroundImage='url('+(i?'scene'+i:'coast')+'.webp)';
  btn.onclick=()=>choose(i);
  $('looks').append(btn);
});
layers[0].dataset.scene='0';choose(0);
$('prev').onclick=()=>choose(scene-1);
$('next').onclick=()=>choose(scene+1);
let touch;
document.querySelector('.theatre').addEventListener('touchstart',e=>touch=e.touches[0].clientX,{passive:true});
document.querySelector('.theatre').addEventListener('touchend',e=>{
  const delta=touch-e.changedTouches[0].clientX;
  if(Math.abs(delta)>55)choose(scene+Math.sign(delta));
});
const communityOrigin='https://drift-home.taild3d561.ts.net:10000';
$('browsePresets').onclick=async()=>{
  const open=$('browsePresets'),list=$('catalog'),search=$('presetSearch');
  open.disabled=true;list.textContent='Loading presets…';
  try{
    const r=await fetch(communityOrigin+'/v1/community',{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error();
    const rows=(await r.json()).posts.filter(p=>p.kind==='preset'&&/^[a-f0-9]{32}$/.test(p.id));
    search.hidden=false;
    search.oninput=()=>{
      list.replaceChildren();
      for(const p of rows){
        if(!(p.name+' '+p.author).toLowerCase().includes(search.value.trim().toLowerCase()))continue;
        const link=document.createElement('a'),title=document.createElement('b'),meta=document.createElement('small');
        link.href=communityOrigin+'/share/'+p.id;link.rel='noreferrer';link.target='_blank';
        title.textContent=p.name;meta.textContent=p.author+' · '+p.likes+' likes · View preset ↗';
        link.append(title,meta);list.append(link);
      }
      if(!list.children.length)list.textContent=rows.length?'No matches yet. Try a different name.':'The first presets are on their way.';
    };
    search.oninput();search.focus();open.textContent='Refresh presets';
  }catch{search.hidden=true;list.textContent='Community is unavailable. Try again later.'}
  finally{open.disabled=false}
};
