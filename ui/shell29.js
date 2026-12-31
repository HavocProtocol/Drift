'use strict';
// Move the existing controls so keyboard, native and touch routes always use the same handlers.
window.shell29=(()=>{
  const small=matchMedia('(max-width:820px)'),bar=$('compact29');
  const transportBar=document.querySelector('.transport'),tools=$('studioTools');
  const quick=$('toggle29'),title=bar.querySelector('strong'),cover=bar.querySelector('span');
  let past=false;
  function refresh(){
    const visible=small.matches&&past&&page.hidden&&!mini&&!!deck.buf;
    bar.hidden=!visible;
    document.body.classList.toggle('hasCompact29',visible);
    if(!visible)return;
    title.textContent=$('title').textContent;
    const src=$('back').lastElementChild;
    const url=src?.tagName==='IMG'?src.getAttribute('src'):'';
    cover.style.backgroundImage=/^(?:scene[1-6]\.png$|blob:[^"\\]+$)/.test(url)?'url("'+url+'")':'url(coast.png)';
    quick.innerHTML=icon(deck.playing?'pause':'play');
    quick.setAttribute('aria-label',deck.playing?'Pause':'Play');
  }
  function layout(){
    if(small.matches){
      document.querySelector('.player').after(tools);
      (get('fullControls',false)?tools:$('saveActions')).append($('store'));
      $('open').lastChild.textContent='Open';
    }else{
      $('sliders').before(tools);
      $('export').before($('store'));
      $('open').lastChild.textContent='Open track';
    }
    window.guided?.layout();
    refresh();
  }
  $('studioTab').setAttribute('aria-current','page');
  $('open').setAttribute('aria-label','Open track');
  $('export').setAttribute('aria-label','Export');
  $('mixer29').onclick=()=>layers25();
  $('movie29').onclick=()=>videoCreator25();
  quick.onclick=()=>$('play').click();
  $('list29').onclick=()=>$('queue').click();
  $('return29').onclick=()=>{
    window.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
    $('play').focus({preventScroll:true});
  };
  small.addEventListener('change',layout);
  layout();
  new IntersectionObserver(([e])=>{
    past=!e.isIntersecting&&e.boundingClientRect.top<60;
    refresh();
  },{rootMargin:'-60px 0px 0px'}).observe(transportBar);
  function settings(){
    const nav=$('jump29'),heads=[...$('preferences29').querySelectorAll(':scope>h3')];
    const buttons=[...nav.children];
    function select(i){
      buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
    }
    buttons.forEach((b,i)=>b.onclick=()=>{
      const top=heads[i].getBoundingClientRect().top-nav.getBoundingClientRect().bottom-6;
      dialog.scrollBy({top,behavior:reduced?'instant':'smooth'});
      select(i);
    });
    for(const row of $('preferences29').querySelectorAll('.row')){
      const toggle=row.querySelector('button.switch');
      if(toggle)row.onclick=e=>{if(!toggle.contains(e.target))toggle.click()};
    }
    select(0);
    const onScroll=()=>{
      if(!nav.isConnected){dialog.removeEventListener('scroll',onScroll);return}
      const end=dialog.scrollTop+dialog.clientHeight>=dialog.scrollHeight-2;
      select(end?3:Math.max(0,heads.filter(h=>h.getBoundingClientRect().top<=nav.getBoundingClientRect().bottom+16).length-1));
    };
    dialog.addEventListener('scroll',onScroll,{passive:true});
    dialog.addEventListener('close',()=>dialog.removeEventListener('scroll',onScroll),{once:true});
  }
  return {refresh,settings};
})();
