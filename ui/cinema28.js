'use strict';
const cinema28=(()=>{
  function spectrum(c,w,h,t,b,style,amp,color,second,alpha,stroke){
    const u=Math.min(w,h),pi=Math.PI;
    const ink=c.createLinearGradient(-w*.36,0,w*.36,0);
    ink.addColorStop(0,color);ink.addColorStop(.52,'#ffcfed');ink.addColorStop(1,second);
    c.strokeStyle=ink;c.fillStyle=ink;
    if(style==='halo'){
      const radius=u*(.204+.035*b.kick);
      c.rotate(t*.21);
      for(let j=0;j<3;j++){
        c.beginPath();c.lineWidth=stroke*u*(.002+j*.0015);c.globalAlpha=alpha*(.42+j*.23);
        for(let i=0;i<=144;i++){
          const x=i*pi/72;
          const r=radius+j*u*.024+u*(.036*Math.sin(5*x+j*.65+t*1.7)+.052*amp(Math.abs(63-i*126/144)));
          c.lineTo(Math.cos(x)*r,Math.sin(x)*r);
        }
        c.closePath();c.stroke();
      }
      return;
    }
    if(style==='helix'){
      for(let i=0;i<82;i++){
        const f=i/81,a=Math.sin(f*4*pi+t*2),r=u*(.084+amp(63*f)*.15+b.kick*.055),x=(f-.5)*w*.78;
        c.globalAlpha=.24*alpha;c.lineWidth=stroke*u*.002;c.beginPath();c.moveTo(x,a*r);c.lineTo(x,-a*r);c.stroke();
        for(const dir of [-1,1]){
          const z=Math.cos(f*4*pi+t*2)*dir;
          c.globalAlpha=alpha*(.73+.26*z);c.beginPath();c.arc(x,dir*r*a,u*(.006+.003*z),0,pi*2);c.fill();
        }
      }
      return;
    }
    for(let j=0;j<15;j++){
      c.globalAlpha=alpha*(.12+.75*(1-Math.abs(j-7)/8)**2);
      c.beginPath();c.lineWidth=stroke*u*.0024;
      for(let i=0;i<=120;i++){
        const f=i/120,x=(f-.5)*w*.94;
        const y=Math.sin(pi*f)*(.13*Math.sin(t*2.1+f*9+j*.17)+.09*Math.cos(t*1.4+f*13)+.045*b.kick);
        c.lineTo(x,u*((j-7)*.009+y*(.42+amp(f*63))));
      }
      c.stroke();
    }
  }
  function fields(){
    return '<div id="studio28"><details class="panel28"><summary>Visualizer templates &amp; export sizes</summary>'+
      '<div class="creatorGrid">'+select25('layout28','MP4 layout',{none:'Choose a layout',vertical:'Vertical · 1080 × 1920',wide:'Wide · 1920 × 1080',square:'Square · 1080 × 1080',light:'Wide · 1280 × 720'},'none')+
      field25('camera28','Beat shake %',look.shake28,0,100,1)+
      '<label class="field">Template name<input id="saveName28" maxlength="42" placeholder="My visualizer"></label>'+
      '<button id="save28" class="secondary">Save template</button>'+
      '<label class="field">Saved on this device<select id="load28"></select></label><button id="remove28" class="subbtn">Remove selected</button></div>'+
      '<p class="hint">Templates keep the visualizer, colors, dancer, atmosphere and layout. Your lyrics, captions and media stay in the project.</p></details>'+
      '<details id="cover28" class="panel28"><summary>Thumbnail designer</summary><canvas id="artboard28" aria-label="JPEG thumbnail preview"></canvas>'+
      '<div class="creatorGrid"><label class="field">Title<input id="title28" maxlength="72" placeholder="Optional title"></label>'+
      '<label class="field">Subtitle<input id="subtitle28" maxlength="90" placeholder="Artist or version"></label>'+
      select25('placement28','Position',{low:'Lower left',center:'Center',top:'Upper left'},'low')+
      field25('shade28','Darken %',0,0,85,1)+
      '<label class="row">Title color<input type="color" id="paint28" value="#ffffff"></label>'+
      '<button id="download28" class="secondary">Save JPEG</button></div>'+
      '<p class="hint">Pause on a frame to preview. The title and shading appear only on the JPEG. Safe guides stay out of the image.</p></details></div>';
  }
  function poster(source){
    const board=$('artboard28');
    board.width=source.width;board.height=source.height;
    const c=board.getContext('2d'),w=board.width,h=board.height;
    c.drawImage(source,0,0);c.fillStyle='rgba(10,6,20,'+clamp(+$('shade28').value/100,0,.85)+')';c.fillRect(0,0,w,h);
    const location=$('placement28').value,center=location==='center',u=Math.min(w,h),y=location==='low'?h-u*.19:location==='top'?u*.15:h/2;
    c.textAlign=center?'center':'left';c.textBaseline='middle';
    c.shadowColor='#10091c';c.shadowBlur=u*.015;
    c.fillStyle=$('paint28').value;c.font='800 '+u*.093+'px Manrope, sans-serif';
    c.fillText($('title28').value.trim(),w*(center?.5:.07),y,w*.86);
    c.fillStyle='#f1edff';c.font='600 '+u*.042+'px Inter, sans-serif';
    c.fillText($('subtitle28').value.trim(),w*(center?.5:.07),y+u*.094,w*.86);
    return board;
  }
  function bind(save,paint,stop,issue){
    const storeKey='visualizers28',list=get(storeKey,[]),menu=$('load28');
    const render=()=>{
      menu.replaceChildren(new Option('Choose a template',''));
      list.forEach((p,i)=>menu.add(new Option(p.name,String(i))));
      $('remove28').disabled=true;
    };
    render();
    $('camera28').onchange=e=>{
      e.target.value=clamp(Math.round(+e.target.value),0,100);
      if(+e.target.value){reactive=true;put('react',true)}
      applyLook({...look,shake28:+e.target.value});paint();
    };
    function layout(mode){
      if(mode==='none')return;
      projects26.layout28(mode);
      $('aspect').value=mode==='vertical'?'portrait':mode==='square'?'square':'wide';
      $('aspect').dispatchEvent(new Event('change'));
    }
    $('layout28').onchange=e=>{layout(e.target.value);issue('MP4 layout applied. Review size and frame rate in Export.')};
    $('save28').onclick=()=>{
      const name=$('saveName28').value.trim();
      if(!name)return issue('Give your visualizer a name first.');
      if(list.length>=32)return issue('Remove a template first. You can keep 32.');
      const {caption,metadata,...palette}=look;
      list.unshift({name,palette,dancer,reactive,spectrum,particles,style:v25.style,atmosphere:v25.atmosphere,
        layout:$('aspect').value==='portrait'?'vertical':$('layout28').value==='light'&&$('aspect').value==='wide'?'light':$('aspect').value});
      put(storeKey,list);render();$('saveName28').value='';issue('Visualizer saved on this device.');
    };
    menu.onchange=()=>{
      const p=list[menu.value];$('remove28').disabled=!p;
      if(!p||!Object.hasOwn(style25,p.style)||!Object.hasOwn(atmospheres26,p.atmosphere))return;
      stop();
      applyLook({...p.palette,caption:look.caption,metadata:look.metadata});
      dancer=!!p.dancer;reactive=!!p.reactive;spectrum=!!p.spectrum;particles=!!p.particles;
      for(const [k,v] of Object.entries({cat:dancer,react:reactive,spectrum,particles}))put(k,v);
      $('camera28').value=look.shake28;
      $('spectrum25').value=v25.style=p.style;$('style26').value=v25.atmosphere=p.atmosphere;
      $('layout28').value=p.layout;layout(p.layout);motion();save();issue('Template applied.');
    };
    $('remove28').onclick=()=>{
      if(menu.value==='')return;
      list.splice(+menu.value,1);put(storeKey,list);render();issue('Template removed from this device.');
    };
    $('cover28').ontoggle=()=>{if($('cover28')?.open){stop();paint()}};
    $('cover28').oninput=paint;$('download28').onclick=()=>$('poster25').click();
  }
  return {fields,bind,spectrum,poster};
})();
