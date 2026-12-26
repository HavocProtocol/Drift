// Start while the audio engine and the rest of the studio load.
(()=>{
  const splash=document.getElementById('splash');
  let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches, sound=true;
  try{
    reduced=JSON.parse(localStorage.getItem('drift.reduced'))??reduced;
    sound=JSON.parse(localStorage.getItem('drift.chime'))??sound;
  }catch{}
  if(reduced){splash.remove();return}
  const chime=sound?new Audio('chime.mp3'):null;
  if(chime){chime.volume=.24;chime.play().catch(()=>{})}
  let skipped=false;
  splash.onclick=()=>{skipped=true;chime?.pause();splash.remove()};
  const ready=new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  Promise.all([ready,new Promise(resolve=>setTimeout(resolve,1560))]).then(()=>{
    if(skipped)return;
    splash.classList.add('fading');
    setTimeout(()=>splash.remove(),460)
  });
})();
