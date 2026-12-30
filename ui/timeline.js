'use strict';
function zoom26(scroll,track,zoom,range,full){
  let start=0,factor=1;
  function resize(n,anchor=scroll.clientWidth/2){
    const at=(scroll.scrollLeft+anchor)/track.offsetWidth;
    zoom.value=clamp(n,1,32);rail(zoom);track.style.width=100*zoom.value+'%';
    scroll.scrollLeft=at*track.offsetWidth-anchor;
  }
  zoom.oninput=()=>resize(+zoom.value);
  const gap=e=>Math.hypot(e.touches[1].clientX-e.touches[0].clientX,e.touches[1].clientY-e.touches[0].clientY);
  scroll.addEventListener('touchstart',e=>{if(e.touches.length===2){start=gap(e);factor=+zoom.value}},{passive:true});
  scroll.addEventListener('touchmove',e=>{
    if(e.touches.length!==2||!start)return;
    e.preventDefault();resize(factor*gap(e)/start,(e.touches[1].clientX+e.touches[0].clientX)/2-scroll.getBoundingClientRect().left);
  },{passive:false});
  scroll.onwheel=e=>{
    if(!e.ctrlKey)return;e.preventDefault();resize(+zoom.value*(e.deltaY>0?.8:1.25),e.clientX-scroll.getBoundingClientRect().left);
  };
  full.onclick=()=>{full.textContent=dialog.classList.toggle('wide26')?'Exit full screen':'Full screen'};
  onPanelClose(scroll,()=>dialog.classList.remove('wide26'));
  track.onclick=e=>{
    if(!e.target.closest('button')){
      const rect=track.getBoundingClientRect();
      range.value=+range.max*clamp((e.clientX-rect.x)/rect.width,0,1);range.dispatchEvent(new Event('input'));
    }
  };
}
function pointEditor26(el,object,fields,position,read,commit,changeTrack){
  el.innerHTML='<div class="creatorGrid">'+select25('keyProp26','Automate',Object.fromEntries(Object.entries(fields).map(([k,s])=>[k,s[0]])),Object.keys(fields)[0])+
    select25('curve26','Curve to next point',curves26,'linear')+
    field25('keyValue26','Value',0,-100,100)+'</div><canvas id="curvePlot26" width="1024" height="180" aria-label="Drag automation points"></canvas>'+
    buttons25({place26:'Set at playhead',clear26:'Delete point',resetKeys26:'Reset curve'});
  const plot=$('curvePlot26'),ctx=plot.getContext('2d'),input=$('keyValue26');
  let key,lo,hi,selected=-1;
  const points=()=>object.keys?.[key]||[];
  const update=()=>{
    const p=points()[selected];
    input.min=lo;input.max=hi;input.value=num25(p?.v??read(key,position()));
    $('curve26').value=p?.curve||'linear';$('clear26').disabled=!p;
  };
  function paint(){
    ctx.clearRect(0,0,1024,180);ctx.lineWidth=3;ctx.strokeStyle='#dabaff';ctx.beginPath();
    const y=x=>166-(x-lo)/(hi-lo)*152;
    for(let i=0;i<=512;i++)ctx.lineTo(i*2,y(read(key,i/512)));
    ctx.stroke();ctx.fillStyle='#ffc8ea';ctx.fillRect(1024*position(),0,2,180);
    points().forEach((p,i)=>{ctx.fillStyle=i===selected?'#ffaed2':'#f0eaff';ctx.beginPath();ctx.arc(p.t*1000+12,y(p.v),11,0,7);ctx.fill()});
  }
  function choose(){key=$('keyProp26').value;[,lo,hi]=fields[key];selected=-1;update();paint()}
  function putPoint(t,v){
    const pts=points();
    let p=pts.find(p=>Math.abs(p.t-t)<.002);
    if(!p&&pts.length>=64)return;
    if(!p){p={t};pts.push(p)}
    p.v=clamp(v,lo,hi);p.curve=$('curve26').value;
    pts.sort((a,b)=>a.t-b.t);selected=pts.indexOf(p);
    (object.keys??={})[key]=pts;update();paint();
  }
  plot.onpointerdown=e=>{
    const rect=plot.getBoundingClientRect();
    const xy=e=>[clamp((e.clientX-rect.x-rect.width*12/1024)/(rect.width*1000/1024),0,1),
      clamp(lo+(hi-lo)*(166-(e.clientY-rect.y)*180/rect.height)/152,lo,hi)];
    const [x,y]=xy(e);
    selected=points().findIndex(p=>Math.abs(p.t-x)<.034&&Math.abs(p.v-y)<(hi-lo)*.16);
    if(selected<0){putPoint(x,y);if(selected<0)return}
    plot.setPointerCapture(e.pointerId);update();paint();
    plot.onpointermove=v=>{
      if(!plot.hasPointerCapture(v.pointerId))return;
      const [t,value]=xy(v),pts=points();
      Object.assign(pts[selected],{t:clamp(t,(pts[selected-1]?.t??-.001)+.001,(pts[selected+1]?.t??1.001)-.001),v:value});
      update();paint();
    };
    plot.onpointerup=plot.onpointercancel=()=>{plot.onpointermove=null;commit()};
  };
  if(changeTrack){
    const first=Object.keys(fields).find(k=>object.keys?.[k]?.length);
    if(first)$('keyProp26').value=first;
  }
  $('keyProp26').onchange=()=>{choose();changeTrack?.()};
  $('curve26').onchange=()=>{if(selected>=0){points()[selected].curve=$('curve26').value;paint();commit()}};
  $('place26').onclick=()=>{putPoint(position(),+input.value);commit()};
  function clear(all){
    if(all||points().length===1)delete object.keys?.[key];
    else if(selected>=0)points().splice(selected,1);
    choose();commit();
  }
  $('resetKeys26').onclick=()=>clear(true);$('clear26').onclick=()=>clear(false);
  paint.select=i=>{selected=i;update();paint()};
  choose();return paint;
}
// The same points appear on the value graph and the selected layer's lane.
// Keep t fractional and sorted, including on touch cancel and keyboard nudges.
function keyframes29(row,l,key,length,editor,snap,preview,seek,commit,playhead){
  const pts=l.keys?.[key],duration=l.end-l.start;
  if(!pts?.length||duration<=0)return;
  row.classList.add('keys29');
  const at=p=>l.start+p.t*duration;
  pts.forEach((p,i)=>{
    if(at(p)>length)return;
    const btn=document.createElement('button');
    btn.className='point29';btn.disabled=!!l.lock;btn.dataset.key=key;row.append(btn);
    function locate(){
      const t=at(p);
      btn.style.left='clamp(12px,'+100*t/length+'%,100% - 12px)';
      btn.title=movieKeys26[key][0]+' · '+num25(p.v)+' at '+num25(t)+' s';
      btn.setAttribute('aria-label',btn.title);
    }
    function select(){
      for(const el of row.children)el.classList.toggle('active',el===btn);
      editor?.select(i);
    }
    function move(time){
      const lo=i?pts[i-1].t+.0001:0,hi=i+1<pts.length?pts[i+1].t-.0001:1;
      p.t=clamp((clamp(time,0,length)-l.start)/duration,Math.min(lo,p.t),Math.max(hi,p.t));
      locate();preview(at(p));
    }
    locate();
    btn.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||l.lock)return;
      const t=p.t,start=at(p),anchor=playhead(),x=e.clientX,width=row.getBoundingClientRect().width;
      btn.setPointerCapture(e.pointerId);select();
      btn.onpointermove=ev=>{
        if(!btn.hasPointerCapture(ev.pointerId))return;
        move(snap(start+(ev.clientX-x)*length/width,l,anchor));
      };
      btn.onpointercancel=()=>{btn.onpointermove=null;p.t=t;locate();seek(start)};
      btn.onpointerup=()=>{btn.onpointermove=null;seek(at(p));if(p.t!==t)commit()};
    };
    btn.onclick=e=>{if(!e.detail){select();seek(at(p))}};
    btn.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();select();
      move(at(p)+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?.1:1/30));
      seek(at(p));commit();
      document.querySelectorAll('#film26 .point29')[i]?.focus({preventScroll:true});
    };
  });
}
