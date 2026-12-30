'use strict';
const movieKeys26={x:['Position X %',0,100],y:['Position Y %',0,100],size:['Scale %',1,100],opacity:['Opacity',0,100],
  turn:['Rotation °',-360,360],blur:['Blur',0,30],shine:['Glow',0,100],hue:['Hue °',-180,180],camera:['Camera zoom %',100,220]};
const atmospheres26={none:'Original',vhs:'VHS',crt:'CRT',grain:'Film grain',glitch:'Chromatic glitch',rain:'Rain',snow:'Snow',lightning:'Storm',hearts:'Hearts',tunnel:'Neon tunnel',shake:'Camera shake',leak:'Light leak',sleeve:'Floating vinyl'};
function movieValue26(l,k,t){
  const [,lo,hi]=movieKeys26[k],x=l[k]??(k==='camera'?100:0);
  return clamp(value26(l,k,t,x,l[k+'2']??x),lo,hi);
}
function cinema26(c,w,h,t,b,photo){
  const mode=v25.atmosphere;if(!mode||mode==='none')return;
  const u=Math.min(w,h),frame=Math.floor(t*20);
  c.save();c.fillStyle=look.accent;c.strokeStyle='#ffffff';c.globalAlpha=.6;
  if(mode==='rain'||mode==='snow'||mode==='hearts'){
    c.font=u*.032+'px serif';c.lineWidth=u*.002;
    for(let i=0;i<90;i++){
      const depth=.4+.6*seed(i+300);
      const x=frac(seed(i*11)+.055*Math.sin(t+7*i))*w,y=h*frac(seed(i*27)+t*depth*(mode==='rain'?.78:.11));
      c.globalAlpha=.62*depth;
      if(mode==='hearts')c.fillText('♥',x,h-y);
      else if(mode==='rain'){c.beginPath();c.moveTo(x,y);c.lineTo(x-u*.012,y+u*.06*depth);c.stroke()}
      else{c.fillStyle='#fff';c.beginPath();c.arc(x,y,depth*u*.004,0,7);c.fill()}
    }
  }else if(mode==='tunnel'){
    c.translate(w/2,h/2);c.lineWidth=u*.004;c.shadowColor=look.accent;c.shadowBlur=u*.016;
    for(let i=0;i<12;i++){
      const f=frac(i/12+t*.18),r=u*f*f*(1+.06*b.kick);
      c.rotate(.09+t*.002);c.globalAlpha=Math.sin(f*Math.PI);c.strokeRect(-r,-r,2*r,2*r);
    }
  }else if(mode==='lightning'){
    const kick=clamp(b.kick,0,1);
    c.globalAlpha=.16*kick;c.fillStyle='#c6a7ff';c.fillRect(0,0,w,h);
    c.beginPath();c.lineWidth=u*.005;c.globalAlpha=.8*kick;
    for(let i=0;i<12;i++)c.lineTo(w*(.4+.1*seed(i+Math.floor(t))),h*i/16);
    c.stroke();
  }else if(mode==='leak'){
    c.globalCompositeOperation='screen';
    light(c,w*(.5+.6*Math.sin(t*.6)),h*.35,w*.64,'255,90,45',.54);
    light(c,w*(.5+.6*Math.cos(t*.5)),h*.7,w*.36,'255,180,88',.36);
  }else if(mode==='sleeve'&&photo){
    c.globalAlpha=1;c.filter='blur('+(u*.025)+'px)';c.drawImage(photo,-w*.06,-h*.06,w*1.12,h*1.12);c.filter='none';
    c.translate(w/2,h*(.48+.03*Math.cos(t)));c.rotate(t*.5);c.fillStyle='#15141c';
    c.beginPath();c.arc(0,0,u*.3,0,7);c.fill();c.globalAlpha=.27;
    for(let i=17;i<30;i++){c.beginPath();c.arc(0,0,i*u*.01,0,7);c.stroke()}
    c.beginPath();c.arc(0,0,u*.15,0,7);c.clip();c.globalAlpha=1;c.drawImage(photo,-u*.15,-u*.15,u*.3,u*.3);
  }else if(mode!=='shake'){
    if(mode==='crt'||mode==='vhs'){
      c.fillStyle='#080222';c.globalAlpha=.25;
      for(let i=0;i<180;i++)c.fillRect(0,(i+t%1)*h/180,w,h/450);
    }
    if(mode==='glitch'||mode==='vhs'){
      c.globalCompositeOperation='screen';c.globalAlpha=.26;
      for(let i=0;i<9;i++){
        c.fillStyle=i%2?'#49eeff':'#ff4292';
        const y=seed(i+frame)*h;
        c.fillRect(seed(i*4+frame)*w*.5,y,w*.5,h*.009);
        if(photo)c.drawImage(photo,0,y/h*(photo.videoHeight||photo.height||h)*.9,photo.videoWidth||photo.width||w,4,w*(i%2?.03:-.03),y,w,h*.009);
      }
    }
    if(mode==='grain'||mode==='vhs'){
      c.fillStyle='#fff';c.globalAlpha=.19;
      for(let i=0;i<900;i++)c.fillRect(w*seed(i+frame*900),h*seed(i*5+frame),u*.003,u*.003);
    }
  }
  c.restore();
}
function captions26(kind){
  const pad=(n,k=2)=>String(n).padStart(k,'0');
  const stamp=t=>{
    const ms=Math.round(Math.max(0,t)*1000),min=Math.floor(ms/60000),s=pad(Math.floor(ms/1000)%60);
    if(kind==='srt')return pad(Math.floor(min/60))+':'+pad(min%60)+':'+s+','+pad(ms%1000,3);
    return pad(min)+':'+s+'.'+pad(ms%1000,3);
  };
  return v25.lyrics.map((l,i)=>{
    if(kind==='srt')return (i+1)+'\n'+stamp(l.start)+' --> '+stamp(l.end)+'\n'+l.text+(l.translation?'\n'+l.translation:'');
    let text=l.text;
    for(const word of [...(l.words||[])].reverse())text=text.slice(0,word.at)+'<'+stamp(word.start)+'>'+text.slice(word.at);
    return '['+stamp(l.start)+']'+text+(l.words?.length?'<'+stamp(l.end)+'>':'');
  }).join(kind==='srt'?'\n\n':'\n');
}
function movieTools26(){
  return '<div id="movie26"><div class="zoomBar26"><button class="subbtn" id="wide26">Full screen</button><label>Zoom<input type="range" min="1" max="32" step=".1" value="1" id="zoom26"></label></div>'+
    '<div class="keyBar29"><button class="subbtn" id="editMotion29">Edit keyframes</button><output id="frameTime29"></output></div>'+
    '<div class="scroll26" id="scroll26"><div id="film26"></div></div>'+
    '<p class="hint">Set points in Edit keyframes, then drag a diamond to change its time. Use the arrow keys to nudge it.</p>'+
    '<div class="tools"><label><input type="checkbox" id="grid26" checked> Snap</label><label><input type="checkbox" id="safe26"> Safe area</label>'+
    '<button class="subbtn" id="undoMovie26">Undo</button><button class="subbtn" id="redoMovie26">Redo</button></div>'+
    '<div class="editPair">'+select25('style26','Atmosphere',atmospheres26,v25.atmosphere)+
    select25('kit26','Apply template',{none:'Choose a template',youtube:'YouTube',short:'Reels / Shorts / TikTok',story:'Story',loop:'Canvas · 8 s',slow:'Slowed',night:'Nightcore',lofi:'Lo-fi',minimal:'Minimal',karaoke:'Karaoke'},'none')+'</div>'+
    '<details><summary>Time lyrics to the waveform</summary>'+
    '<label class="field">Untimed lyrics · one line per row<textarea id="plain26" maxlength="64000"></textarea></label>'+
    buttons25({tap26:'Tap next line',word26:'Tap next word',restart26:'Restart taps'})+
    '<div class="creatorGrid"><label class="field">Selected line<select id="cue26"></select></label>'+
    '<label class="field">Translation<input id="translation26" maxlength="400"></label><label class="field">Line color<input type="color" id="ink26"></label>'+
    select25('action26','Line motion',video29.lyrics,'fade')+
    field25('in26','Start',0,0,86400)+field25('out26','End',1,0,86400)+'</div>'+
    buttons25({srt26:'Save SRT',lrc26:'Save LRC',deleteCue26:'Remove line'})+'</details></div>';
}
