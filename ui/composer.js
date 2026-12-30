'use strict';
// Composition timestamps are output seconds. The same compositor serves studio,
// thumbnail and every exported video frame. Original media stays device-local.
const v25={cuts:[],atmosphere:'none',layers:[],lyrics:[],style:'none',scenes:[],period:6,fade:1,transition:'fade',weight:800,italic:false,lyricY:80,lyricSize:5,lyricColor:'#f5b5ef',lyricFont:'Manrope',karaoke:true,wordHighlight:false};
const sceneImages=new Map();
const layerKinds={text:'Text',image:'Image',vinyl:'Vinyl',tape:'Cassette',spectrum:'Visualizer',cat:'Dancing cat'};
const style25={none:'Off',rings:'Frequency rings',mirror:'Mirror',neon:'Neon wave',scope:'Oscilloscope',pulse:'Radial sparks',water:'Liquid',grid:'Pulse grid',stars:'Starfield',ribbon:'Silk waves',helix:'Double helix',halo:'Prism halo',skyline:'Skyline',bloom:'Polar bloom',radar:'Radar'};
const typefaces={Inter:'Inter',Manrope:'Manrope',serif:'Serif',monospace:'Monospace',cursive:'Cursive'};
let subtitleSource25='';
// Enhanced LRC uses inline timestamps for the following word or syllable.
// Keep offsets into the displayed text so punctuation and spacing survive.
function timedLine25(cue,seconds){
  const parts=cue.text.split(/<(\d{1,3}:\d{2}(?:[.,]\d{1,3})?)>/g);
  if(parts.length===1)return cue;
  let text=parts[0],end=cue.end,ordered=true;
  const words=text.trim()?[{start:cue.start,at:0}]:[];
  for(let i=1;i<parts.length;i+=2){
    const start=seconds(parts[i]),fragment=parts[i+1];
    if(start<cue.start||start<=(words[words.length-1]?.start??-1))ordered=false;
    if(fragment.trim())words.push({start,at:text.length});
    else if(i===parts.length-2&&start>cue.start)end=start;
    text+=fragment;
  }
  cue.text=text.trimEnd().slice(0,400);
  if(ordered&&words.length){
    if(end!==undefined)cue.end=end;
    cue.words=words.filter(w=>w.at<cue.text.length);
  }
  return cue;
}
function lyrics25(text){
  if(text.length>256000)throw Error('Choose a subtitle file under 256 KB.');
  const cues=[];
  const secs=s=>s.replace(',','.').split(':').reduce((n,x)=>n*60+Number(x),0);
  const source=text.replace(/^\uFEFF/,'').replace(/\r/g,'').trim();
  if(source.includes('-->')){
    for(const block of source.split(/\n[ \t]*\n/)){
      const lines=block.split('\n'),i=lines.findIndex(s=>s.includes('-->'));
      const pair=lines[i]?.match(/(\d+:\d{2}:\d{2}[.,]\d+)\s*-->\s*(\d+:\d{2}:\d{2}[.,]\d+)/);
      if(pair)cues.push({start:secs(pair[1]),end:secs(pair[2]),text:lines.slice(i+1).join(' ').replace(/<[^>]+>/g,'').trim()});
    }
  }else{
    for(const line of source.split('\n')){
      const label=line.replace(/\[\d+:\d+(?:\.\d+)?\]/g,'').trim();
      for(const match of line.matchAll(/\[(\d+:\d+(?:\.\d+)?)\]/g))cues.push({start:secs(match[1]),text:label});
    }
  }
  const list=cues.filter(c=>Number.isFinite(c.start)&&c.start>=0&&c.start<86400&&(!('end'in c)||c.end>c.start)).sort((a,b)=>a.start-b.start);
  if(!list.length||list.length>3000)throw Error('Use LRC [00:12.50] text or SRT time ranges, up to 3,000 cues.');
  return list.map((v,i)=>{
    if(!('end' in v)&&v.text.includes('<'))timedLine25(v,secs);
    const end=v.end??list[i+1]?.start??v.start+6;
    return {...v,end,text:v.text.slice(0,400)};
  });
}
function draft25(){
  if(!shouldRemember())return;
  // Store the original source once instead of expanding every timestamp into
  // a JSON cue. Keep previously saved cue arrays readable.
  const clean={...v25,layers:v25.layers.filter(l=>!l.image),subtitleSource:subtitleSource25};
  if(subtitleSource25)clean.lyrics=[];
  try{put('composition',clean)}
  catch{toast('Not enough local storage to save the video draft.')}
}
function restore25(){
  const d=get('composition',null);
  if(shouldRemember()&&d&&Array.isArray(d.layers)&&Array.isArray(d.lyrics)&&Array.isArray(d.scenes)){
    for(const k of Object.keys(v25))if(Object.hasOwn(d,k))v25[k]=d[k];
    v25.layers=v25.layers.filter(l=>l&&l.kind!=='image'&&Object.hasOwn(layerKinds,l.kind)&&!l.image).slice(0,8);
    v25.scenes=v25.scenes.filter(n=>Number.isInteger(n)&&n>=0&&n<7).slice(0,12);
    v25.lyrics=v25.lyrics.slice(0,3000);
    subtitleSource25='';
    if(typeof d.subtitleSource==='string'&&d.subtitleSource){
      try{v25.lyrics=lyrics25(d.subtitleSource);subtitleSource25=d.subtitleSource}
      catch{toast('Could not reopen the subtitles. Import the file again.')}
    }
  }
}
function overlayScene25(c,w,h,t){
  video29.scene(c,w,h,t,v25,n=>{
    if(!art[n])return;
    if(!sceneImages.has(n)){const img=new Image();img.src=art[n];sceneImages.set(n,img)}
    const img=sceneImages.get(n);
    if(!img.naturalWidth)return;
    const z=Math.max(w/img.width,h/img.height)*(1.035+.03*Math.sin(t*.7));
    c.drawImage(img,(w-img.width*z)/2,(h-img.height*z)/2,img.width*z,img.height*z);
  });
}
function spectral25(c,w,h,t,b,layer){
  const style=layer?.style||v25.style;
  if(style==='none')return;
  const gain=(layer?.gain??100)/100,stroke=(layer?.stroke??100)/100,alpha=c.globalAlpha;
  const unit=Math.min(w,h),amp=i=>Math.min(1,(b.bands?.[b.offset+Math.floor(i%64/4)]??.08)*gain);
  const color=layer?.color||look.accent,ink=layer?.ink||look.particle;
  c.save();c.lineCap='round';c.lineWidth=unit*.004*stroke;
  c.translate(w/2,h/2);
  if(style!=='scope')t*=(layer?.tempo??100)/100;
  if(layer||['skyline','bloom','radar'].includes(style)){
    const gradient=c.createLinearGradient(-w*.32,-h*.2,w*.32,h*.2);
    gradient.addColorStop(0,color);gradient.addColorStop(1,ink);
    c.strokeStyle=c.fillStyle=gradient;
  }else c.strokeStyle=c.fillStyle=color;
  if(['skyline','bloom','radar'].includes(style)){
    video29.spectrum(c,w,h,t,b,style,amp,alpha);
  }else if(['ribbon','helix','halo'].includes(style)){
    cinema28.spectrum(c,w,h,t,b,style,amp,color,ink,alpha,stroke);
  }else if(style==='stars'||style==='pulse'){
    for(let i=0;i<115;i++){
      const radius=(.06+frac(t*.18+seed(i))**2*.9)*unit*(1+b.kick*.15*gain);
      const x=Math.sin(i*31.1),y=Math.cos(i*31.1);
      c.globalAlpha=alpha*(.26+seed(i*24)*.68);
      if(style==='stars')c.fillRect(x*radius*w/unit,y*radius*h/unit,unit*.004*stroke,unit*.004*stroke);
      else {c.beginPath();c.moveTo(x*radius,y*radius);c.lineTo(x*(radius+amp(i)*unit*.09),y*(radius+amp(i)*unit*.09));c.stroke()}
    }
  }else if(style==='scope'){
    const samples=b.trace||deck.buf?.getChannelData(0);
    const start=b.trace?b.traceAt:Math.floor(t*active().speed*SR);
    const stride=b.trace?1:SR/(60*128),scale=b.trace?1/127:1;
    c.beginPath();
    for(let i=0;i<128;i++){
      const sample=samples?.[start+Math.floor(i*stride)]||0;
      c.lineTo(w*(i/127-.5)*.9,clamp(sample*scale*gain,-1,1)*unit*.35);
    }
    c.stroke();
  }else if(style==='rings'){
    for(let j=1;j<=4;j++){
      c.beginPath();for(let i=0;i<128;i++){
        const a=i*Math.PI/64,r=unit*(.06*j+.06*amp(i)+.022*Math.sin(5*a+t*j));
        c.lineTo(Math.cos(a)*r,Math.sin(a)*r);
      }c.closePath();c.globalAlpha=alpha*(1-j*.13);c.stroke();
    }
  }else if(style==='grid'){
    for(let i=0;i<25;i++)for(let j=0;j<13;j++){
      c.globalAlpha=alpha*(.1+.8*amp(2*i)*Math.abs(Math.sin(i+j+t)));
      const r=unit*(.002+.007*b.kick)*stroke;c.fillRect((i-12)*w/26,(j-6)*h/14,r,r);
    }
  }else{
    if(style==='neon'){c.shadowColor=color;c.shadowBlur=unit*.03;if(!layer)c.strokeStyle='#fff'}
    for(let j=0;j<(style==='water'?4:1);j++){
      c.beginPath();c.globalAlpha=alpha*(1-j*.19);
      for(let i=0;i<128;i++){
        const x=w*(i/127-.5)*.9,s=amp(i/2)*unit*.24;
        if(style==='mirror'){c.moveTo(x,-s);c.lineTo(x,s)}
        else c.lineTo(x,s*Math.sin(i*.12+t*3+j*.75));
      }
      c.stroke();
    }
  }
  c.restore();
}
function position25(l,t){
  const f=l.end>l.start?clamp((t-l.start)/(l.end-l.start),0,1):0;
  return Object.fromEntries(Object.keys(movieKeys26).map(k=>[k,movieValue26(l,k,f)]));
}
function drawLayers25(c,w,h,t,b){
  spectral25(c,w,h,t,b);
  const u=Math.min(w,h);
  for(const l of v25.layers){
    if(l.hide||t<l.start||t>l.end)continue;
    if(l.opacity===0&&!l.keys?.opacity?.length)continue;
    const p=position25(l,t),size=p.size*u/100;
    const entrance=l.enter==='none'?1:clamp((t-l.start)/.55,0,1);
    c.save();c.globalAlpha=entrance*p.opacity/100;
    if(l.blend)c.globalCompositeOperation=l.blend;
    if(p.blur||p.hue)c.filter='blur('+p.blur*u/540+'px) hue-rotate('+p.hue+'deg)';
    if(p.shine){c.shadowBlur=p.shine*u/1600;c.shadowColor=l.color}
    c.translate(w*p.x/100,h*p.y/100+(l.enter==='rise'?u*.08*(1-entrance):0));
    c.rotate(p.turn*Math.PI/180+(l.spin?t*.7:0));
    const zoom=(l.enter==='pop'?.6+.4*entrance:1)*(l.pulse?1+b.kick*.12:1);
    c.scale(zoom,zoom);c.fillStyle=l.color;c.strokeStyle='#130e21';
    if(l.shadow){c.shadowColor='rgba(8,4,20,.83)';c.shadowBlur=u*.009;c.shadowOffsetY=u*.008}
    if(l.glow){c.shadowColor=l.color;c.shadowBlur=u*.02}
    if(l.kind==='spectrum'){
      c.translate(-size/2,-size/2);spectral25(c,size,size,t,b,l);
    }else if(l.kind==='cat'){
      c.translate(0,size*.42);c.scale(size/96,size/96);
      catPose29(c,t*(l.tempo??100)/100,b,{...look,dance29:l.dance,hood28:l.color,phones28:l.ink});
    }else if(l.kind==='text'){
      c.font=video29.type(l,size,l.font,'Inter');
      c.textAlign='center';c.textBaseline='middle';c.lineWidth=size*.105;
      if(l.outline)c.strokeText(l.text,0,0,w*.94);
      c.fillText(l.text,0,0,w*.94);
    }else if(l.kind==='image'&&l.image){
      c.drawImage(l.image,-size/2,-size*l.image.height/l.image.width/2,size,size*l.image.height/l.image.width);
    }else if(l.kind==='vinyl'){
      c.fillStyle='#12111c';c.beginPath();c.arc(0,0,size*.5,0,Math.PI*2);c.fill();
      c.lineWidth=size*.005;c.strokeStyle='#413a51';
      for(let i=22;i<50;i+=2){c.beginPath();c.arc(0,0,size*i/100,0,Math.PI*2);c.stroke()}
      c.fillStyle=l.color;c.beginPath();c.arc(0,0,size*.2,0,Math.PI*2);c.fill();
      c.fillStyle='#141120';c.fillRect(-.015*size,-.015*size,.03*size,.03*size);c.fillRect(0,-.15*size,.04*size,.08*size);
    }else if(l.kind==='tape'){
      c.scale(size,size);c.beginPath();c.roundRect(-.5,-.32,1,.64,.045);c.fill();
      c.fillStyle='#201831';c.fillRect(-.45,-.26,.9,.47);
      c.fillStyle=l.color;c.fillRect(-.34,-.2,.68,.07);c.lineWidth=.016;
      for(const x of [-.21,.21]){
        c.save();c.translate(x,.025);c.rotate(t*2);
        c.beginPath();c.arc(0,0,.105,0,7);c.fill();
        for(let i=0;i<6;i++){c.rotate(Math.PI/3);c.fillStyle='#251d34';c.fillRect(-.015,.035,.03,.06)}
        c.restore();
      }
    }
    c.restore();
  }
  let lo=0,hi=v25.lyrics.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(v25.lyrics[mid].start<=t)lo=mid+1;else hi=mid}
  const cue=v25.lyrics[lo-1];
  if(cue?.text&&cue.end>t){
    const size=u*v25.lyricSize/100,progress=clamp((t-cue.start)/(cue.end-cue.start),0,1);
    c.save();c.translate(w/2,h*v25.lyricY/100);c.font=video29.type(v25,size,v25.lyricFont,'Manrope');c.textAlign='center';c.textBaseline='middle';
    const intro=clamp((t-cue.start)*4,0,1);
    if(cue.animation==='slide')c.translate(-w*.25*(1-ease26(intro,'out')),0);
    if(cue.animation==='pulse'){const scale=1+.09*b.kick;c.scale(scale,scale)}
    if(cue.animation==='float')c.translate(0,size*.24*Math.sin(progress*Math.PI*2));
    if(cue.animation==='rise')c.translate(0,size*(1-intro));
    if(cue.animation==='pop'){const scale=.7+.3*ease26(intro,'spring');c.scale(scale,scale)}
    if(cue.animation==='glow'){c.shadowColor=cue.color||v25.lyricColor;c.shadowBlur=.35*size}
    if(cue.translation){
      c.save();c.scale(.68,.68);c.fillStyle='#f2e8ff';c.strokeStyle='#211c2c';c.lineWidth=size*.1;
      c.strokeText(cue.translation,0,1.65*size,w*1.3);c.fillText(cue.translation,0,1.65*size,w*1.3);c.restore();
    }
    const measured=c.measureText(cue.text).width,wide=Math.min(w*.9,measured);
    video29.line(c,cue.animation,size,wide,cue,progress,intro);
    if(cue.animation==='type'){
      c.beginPath();c.rect(-wide/2-size*.1,-size,(wide+size*.2)*Math.min(1,progress*1.65),size*2);c.clip();
    }
    c.fillStyle='#fff';c.lineWidth=size*.1;c.strokeStyle='#140e26';
    c.globalAlpha=Math.min(1,(t-cue.start)*8,(cue.end-t)*8);c.strokeText(cue.text,0,0,wide);c.fillText(cue.text,0,0,wide);
    if(v25.karaoke){
      let left=-wide*.5,width=wide*progress;
      if(v25.wordHighlight&&measured){
        const word=highlight25(cue,t,progress),ratio=wide/measured;
        left+=c.measureText(word.before).width*ratio;
        width=c.measureText(word.text).width*ratio;
        c.globalAlpha*=.55+.45*Math.sin(Math.PI*word.progress);
        c.shadowColor=cue.color||v25.lyricColor;c.shadowBlur=.25*size;
      }
      c.beginPath();c.rect(left,-size,width,size*2);c.clip();c.fillStyle=cue.color||v25.lyricColor;c.fillText(cue.text,0,0,wide);
    }
    c.restore();
  }
}
function highlight25(cue,t,progress){
  if(cue.words?.length){
    let i=cue.words.length-1;
    while(i>=0&&cue.words[i].start>t)i--;
    if(i<0)return {before:'',text:'',progress:0};
    const word=cue.words[i],next=cue.words[i+1];
    return {before:cue.text.slice(0,word.at),text:cue.text.slice(word.at,next?.at),
      progress:(t-word.start)/(Math.min(cue.end,next?.start??cue.end)-word.start)};
  }
  const words=cue.text.match(/\S+\s*/gu)||[],step=progress*words.length,i=Math.floor(step);
  return {before:words.slice(0,i).join(''),text:words[i]||'',progress:step-i};
}
function videoCreator25(){
  if(!deck.buf||loading||locked)return;
  deck.pause();transport();
  const length=deck.length/active().speed;
  let now=Math.min(length,deck.time/active().speed),selection=0,raf=0;
  popup('Video creator','<div id="composer">'+
    '<div id="preview29"><canvas id="creatorCanvas" width="960" height="540" aria-label="Video preview. Drag the selected layer to move it."></canvas>'+
    '<input type="range" aria-label="Video position" step=".01" min="0" max="'+length+'" value="'+now+'" id="movieHead"></div>'+
    '<label class="pin29"><input type="checkbox" id="pin29"> Keep preview in view</label>'+
    '<div class="creatorGrid"><button id="playCreator" class="secondary">Play</button>'+select25('aspect','Preview',{wide:'16:9',portrait:'9:16',square:'1:1'},'wide')+
    select25('spectrum25','Extra visualizer',style25,v25.style)+'<button id="poster25" class="secondary">Save thumbnail</button></div>'+
    cinema28.fields()+
    '<p class="hint">Drag a layer on the preview to move it. On the timeline, drag sideways to retime or vertically to reorder. The bottom layer draws last.</p>'+
    buttons25({type25:'Add text',logo25:'Add image',...(coverArt?{cover25:'Album art'}:{}),spectrumLayer29:'Add visualizer',catLayer29:'Add cat',vinyl25:'Vinyl',tape25:'Cassette',font25:'Load font'})+
    '<p id="issue25" role="status"></p>'+movieTools26()+'<div id="layerControls"></div>'+
    '<details><summary>Background playlist</summary><div class="creatorGrid">'+select25('scene25','Scene',scenes,visual)+field25('period25','Seconds per scene',v25.period,1,120)+select25('transition29','Transition',video29.transitions,v25.transition)+field25('fade25','Transition seconds',v25.fade,0,5)+
    '<button class="secondary" id="sceneAdd">Add scene</button></div><div id="sceneList" class="tools"></div>'+buttons25({cutScene26:'Place at playhead',dropScene26:'Remove selected scene'})+
    '<div class="creatorGrid">'+select25('cutTransition29','Selected clip entrance',video29.transitions,'cut')+'</div></details>'+
    '<details><summary>Lyrics &amp; subtitles</summary><p>Import your LRC or SRT file, or type a line and time it at the playhead.</p>'+
    '<div class="tools"><button class="secondary" id="readText25">Import LRC or SRT</button><button id="stamp25" class="secondary">Add timed line</button></div>'+
    '<label class="field">Line<input id="line25" type="text" maxlength="250"></label><label class="field">Timed text<textarea id="subtitles25" placeholder="[00:04.50] Your line"></textarea></label>'+
    '<div class="creatorGrid">'+field25('lyricY','Position %',v25.lyricY,0,100)+field25('lyricSize','Size %',v25.lyricSize,1,15)+
    '<label class="field">Highlight<input type="color" id="lyricColor" value="'+h(v25.lyricColor)+'"></label></div>'+
    '<div class="editPair">'+select25('lyricFont','Subtitle font',typefaces,v25.lyricFont)+video29.typeFields(v25,'lyric')+
    select25('karaoke25','Karaoke',{off:'Off',sweep:'Line sweep',words:'Word glow'},v25.karaoke?(v25.wordHighlight?'words':'sweep'):'off')+'</div>'+
    '<p class="hint">Word glow follows enhanced LRC timestamps. Other lines give each word equal time.</p>'+
    '<button id="useText25" class="secondary full">Apply subtitles</button></details>'+
    '<p class="hint">Saved locally for this studio. Save a full project to keep images and fonts. Clear the design before using a different track.</p>'+
    '<div class="editPair"><button id="clearDesign" class="secondary">Clear design</button><button class="primary" id="finishCreator">Done</button></div></div>');
  dialog.classList.add('creatorWide');
  const cv=$('creatorCanvas'),c=cv.getContext('2d'),source=$('back').lastElementChild;
  function paint(){
    if(!cv.isConnected||!dialog.open||!source)return;
    const point=beatMap?.sample(Math.min(deck.length,now*active().speed))||still;
    scenery(c,cv.width,cv.height,now,point,visual,source,motionOptions(),true);
    if($('cover28')?.open&&!deck.playing)cinema28.poster(cv);
    if($('safe26').checked){
      c.save();c.lineWidth=1.5;c.strokeStyle='#ffffffa6';c.setLineDash([6,6]);c.strokeRect(cv.width*.08,cv.height*.08,cv.width*.84,cv.height*.84);
      c.beginPath();c.moveTo(0,cv.height/2);c.lineTo(cv.width,cv.height/2);c.moveTo(cv.width/2,0);c.lineTo(cv.width/2,cv.height);c.stroke();c.restore();
    }
    if($('movieNeedle26'))$('movieNeedle26').style.left=now/length*100+'%';
    if(!deck.playing)refreshPoints?.();
    $('movieHead').value=now;rail($('movieHead'));
    if($('frameTime29'))$('frameTime29').textContent=now.toFixed(2)+' s';
    $('playCreator').textContent=(deck.playing?'Pause · ':'Play · ')+time(now);
  }
  let lastPreview=0;
  function tick(stamp=0){
    if(!cv.isConnected||!dialog.open)return;
    now=deck.time/active().speed;
    if(!deck.playing||!stamp||stamp-lastPreview>=(powerSave||compactMemory?32:13)){lastPreview=stamp;paint()}
    if(deck.playing)raf=requestAnimationFrame(tick);
  }
  function stop(){cancelAnimationFrame(raf);deck.pause();transport()}
  function save(){changed();draft25();last=0;paint()}
  function issue(msg){if(cv.isConnected)$('issue25').textContent=msg}
  onPanelClose(cv,()=>{stop();draft25();last=0;cv.width=1;cv.closest('#composer')?.remove()});
  $('pin29').onchange=e=>$('preview29').classList.toggle('pinned29',e.target.checked);
  $('playCreator').onclick=()=>{if(deck.playing){stop();paint()}else{deck.seek(now*active().speed);deck.play();tick()}};
  $('movieHead').oninput=async e=>{
    stop();now=+e.target.value;deck.seek(now*active().speed);
    if(source instanceof HTMLVideoElement)await seekFrame(source,now%source.duration);
    paint();
  };
  $('aspect').onchange=e=>{
    const mode=e.target.value;cv.width=mode==='portrait'?540:960;cv.height=mode==='wide'?540:960;paint();
  };
  $('spectrum25').onchange=e=>{v25.style=e.target.value;save()};
  async function read25(op,accept){
    if(native)return request(op);
    const file=document.createElement('input');file.type='file';file.accept=accept;
    return new Promise((resolve,reject)=>{
      file.oncancel=()=>resolve(null);
      file.onchange=async()=>{
        try{
          const f=file.files[0];if(!f)return resolve(null);
          if(op==='readLyrics')return resolve(await f.text());
          if(op==='readFont'&&f.size>2097152)throw Error('Choose a font up to 2 MiB.');
          if(op==='readFont')return resolve(binary64(new Uint8Array(await f.arrayBuffer())));
          resolve({url:URL.createObjectURL(f)});
        }catch(e){reject(e)}
      };
      file.click();
    });
  }
  function add(kind,image){
    if(v25.layers.length>=8)return issue('Use up to eight layers.');
    const size=kind==='text'?8:kind==='spectrum'?88:33;
    selection=v25.layers.push({kind,image,text:'Your title',font:'Manrope',color:'#ffffff',outline:true,glow:false,spin:kind==='vinyl',
      pulse:kind==='vinyl',x:50,y:50,x2:50,y2:50,size,size2:size,opacity:100,start:0,end:num25(length),enter:'none',...video29.initial(kind)})-1;
    panel();save();
  }
  $('spectrumLayer29').onclick=()=>add('spectrum');
  $('catLayer29').onclick=()=>add('cat');
  $('type25').onclick=()=>add('text');
  if($('cover25'))$('cover25').onclick=()=>{
    if(!coverArt)return issue('This track has no cover image.');
    if(v25.layers.length>=8)return issue('Use up to eight layers.');
    add('image',coverArt);v25.layers[selection].pulse=true;panel();save();
  };
  $('vinyl25').onclick=()=>add('vinyl');$('tape25').onclick=()=>add('tape');
  $('logo25').onclick=async()=>{
    try{
      const info=await read25('picture','image/png,image/jpeg,image/webp');if(!info)return;
      const image=new Image();image.src=info.url;await image.decode();
      if(image.width*image.height>12000000)throw Error('Choose an image below 12 megapixels.');
      add('image',image);
    }catch(e){issue(e.message)}
  };
  $('font25').onclick=async()=>{
    try{
      const bytes=await read25('readFont','.ttf,.otf,.woff2');if(!bytes)return;
      if(typeof bytes!=='string'||bytes.length>2796204)throw Error('Choose a font up to 2 MiB.');
      const font=await video29.font(new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))]));
      if(!cv.isConnected||!dialog.open)return;
      for(const f of [...document.fonts])if(f.family==='DriftCustom')document.fonts.delete(f);
      document.fonts.add(font);projects26.font(bytes);typefaces.DriftCustom='Custom';
      const options=$('lyricFont');
      if(!options.querySelector('[value="DriftCustom"]'))options.add(new Option('Custom','DriftCustom'));
      const layer=v25.layers[selection];
      if(layer?.kind==='text'&&!layer.lock)layer.font='DriftCustom';
      else options.value=v25.lyricFont='DriftCustom';
      panel();save();issue('Custom font loaded. Save the project to keep it. Loading another replaces this font.');
    }catch(e){issue(e.message)}
  };
  function reorder(layer,to){
    if(layer.lock)return;
    v25.layers.splice(v25.layers.indexOf(layer),1);
    v25.layers.splice(to,0,layer);selection=to;panel();save();
  }
  function panel(){
    const keepOpen=$('motion26')?.open;
    const l=v25.layers[selection],out=$('layerControls');
    refreshPoints=null;
    if(!l){out.replaceChildren();return}
    const toggles={pulse:'Beat pulse',spin:'Rotate',...(l.kind==='text'?{outline:'Outline'}:{}),shadow:'Shadow',glow:'Glow'};
    out.innerHTML='<div class="creatorGrid">'+select25('layer25','Layer',v25.layers.map((v,i)=>(i+1)+' · '+layerKinds[v.kind]),selection)+
      (l.kind==='text'?'<label class="field">Text<input type="text" maxlength="160" id="word25"></label>'+select25('fontStyle','Font',typefaces,l.font):'')+
      select25('enter25','Entrance',{none:'None',fade:'Fade',rise:'Rise',pop:'Pop'},l.enter)+
      video29.fields(l)+'<label class="field">'+(l.kind==='cat'?'Hoodie':'Color')+'<input id="color25" type="color" value="'+h(l.color)+'"></label></div>'+
      '<div class="creatorGrid">'+[['x','X %'],['y','Y %'],['size','Size %'],['opacity','Opacity %'],['start','Start'],['end','End']].map(([k,label])=>field25('v_'+k,label,l[k],k==='size'?1:0,['start','end'].includes(k)?86400:100)).join('')+'</div>'+
      '<details><summary>End keyframe</summary><div class="creatorGrid">'+['x','y','size'].map(k=>field25('v_'+k+'2','End '+k+' %',l[k+'2'],k==='size'?1:0,100)).join('')+'</div></details>'+
      '<div class="tools">'+Object.entries(toggles).map(([key,label])=>'<label><input type="checkbox" id="v_'+key+'" '+(l[key]?'checked':'')+'> '+label+'</label>').join('')+'</div>'+
      buttons25({backward29:'Move back',forward29:'Move forward',front25:'Bring to front',removeLayer:'Remove layer'});
    video29.bind(l,save);
    layerTools(l);
    $('motion26').open=!!keepOpen;
    $('layer25').onchange=e=>{selection=+e.target.value;panel();timeline()};
    $('backward29').disabled=l.lock||!selection;
    $('forward29').disabled=l.lock||selection===v25.layers.length-1;
    $('backward29').onclick=()=>reorder(l,selection-1);
    $('forward29').onclick=()=>reorder(l,selection+1);
    $('front25').disabled=$('forward29').disabled;
    $('front25').onclick=()=>reorder(l,v25.layers.length-1);
    $('removeLayer').onclick=()=>{v25.layers.splice(selection,1);selection=0;panel();save()};
    if($('word25')){$('word25').value=l.text;$('word25').oninput=e=>{l.text=e.target.value;save()};$('fontStyle').onchange=e=>{l.font=e.target.value;save()}}
    $('enter25').onchange=e=>{l.enter=e.target.value;save()};
    $('color25').oninput=e=>{l.color=e.target.value;save()};
    for(const input of out.querySelectorAll('[id^="v_"]')){
      const k=input.id.slice(2);
      input.onchange=()=>{
        if(input.type==='checkbox')l[k]=input.checked;
        else{
          const n=clamp(+input.value,+input.min,+input.max);
          if(k==='start'&&n>=l.end||k==='end'&&n<=l.start){
            input.value=l[k];return issue('The layer must end after it starts.');
          }
          if(l[k+'2']===l[k]){l[k+'2']=n;$('v_'+k+'2').value=n}
          input.value=l[k]=n;
        }
        save();
      };
    }
  }
  cv.onpointerdown=e=>{
    const l=v25.layers[selection];if(!l||l.lock)return;
    cv.setPointerCapture(e.pointerId);
    const rect=cv.getBoundingClientRect(),start=position25(l,now),original={...l,keys:structuredClone(l.keys)};
    cv.onpointermove=v=>{
      if(!cv.hasPointerCapture(v.pointerId))return;
      for(const [k,n] of [['x',(v.clientX-rect.left)*100/rect.width],['y',(v.clientY-rect.top)*100/rect.height]]){
        const delta=($('grid26').checked&&Math.abs(n-50)<2?50:n)-start[k];
        for(const field of [k,k+'2'])$('v_'+field).value=l[field]=num25(clamp(original[field]+delta,0,100));
        if(l.keys?.[k])l.keys[k]=original.keys[k].map(p=>({...p,v:clamp(p.v+delta,0,100)}));
      }
      paint();
    };
    cv.onpointerup=cv.onpointercancel=()=>{cv.onpointermove=null;save()};
  };
  function playlist(){
    $('sceneList').innerHTML=v25.scenes.map((n,i)=>'<button class="secondary" data-cut="'+i+'">'+h(scenes[n])+' ×</button>').join('');
    $('sceneList').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{v25.scenes.splice(i,1);playlist();save()});
    for(const n of v25.scenes)if(!sceneImages.has(n)){
      const img=new Image();img.onload=()=>{img.onload=null;paint()};img.src=art[n];sceneImages.set(n,img);
    }
  }
  $('sceneAdd').onclick=()=>{if(v25.scenes.length<12){v25.scenes.push(+$('scene25').value);playlist();save()}};
  for(const [k,id] of [['period','period25'],['fade','fade25'],['lyricY','lyricY'],['lyricSize','lyricSize']]){
    const el=$(id);el.onchange=()=>{el.value=v25[k]=clamp(+el.value,+el.min,+el.max);save()};
  }
  video29.bindType(v25,'lyric',save);
  $('transition29').onchange=e=>{v25.transition=e.target.value;save()};
  $('cutTransition29').onchange=e=>{
    if(v25.cuts[selectedCut]){v25.cuts[selectedCut].transition=e.target.value;save()}
  };
  $('lyricColor').oninput=e=>{v25.lyricColor=e.target.value;save()};
  $('lyricFont').onchange=e=>{v25.lyricFont=e.target.value;save()};
  $('karaoke25').onchange=e=>{v25.karaoke=e.target.value!=='off';v25.wordHighlight=e.target.value==='words';save()};
  const stamp=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+(x%60).toFixed(3).padStart(6,'0');
  const box=$('subtitles25');
  const asSrt=x=>String(Math.floor(x/3600)).padStart(2,'0')+':'+stamp(x%3600).replace('.',',');
  box.value=subtitleSource25||v25.lyrics.map((l,i)=>(i+1)+'\n'+asSrt(l.start)+' --> '+asSrt(l.end)+'\n'+l.text).join('\n\n');
  function applyText(){
    try{v25.lyrics=box.value.trim()?lyrics25(box.value):[];lyricIndex=word=0;subtitleSource25=v25.lyrics.length?box.value:'';save();issue(v25.lyrics.length+' subtitle cues applied.')}
    catch(e){issue(e.message)}
  }
  $('readText25').onclick=async()=>{
    try{const s=await read25('readLyrics','.srt,.lrc,text/plain');if(s){box.value=s;applyText()}}catch(e){issue(e.message)}
  };
  $('stamp25').onclick=()=>{
    const line=$('line25').value.trim();if(!line)return issue('Type a line first.');
    box.value+=(box.value.includes('-->')?'\n\n'+asSrt(now)+' --> '+asSrt(now+3)+'\n':'\n['+stamp(now)+'] ')+line;
    $('line25').value='';applyText();
  };
  $('useText25').onclick=applyText;
  $('poster25').onclick=async()=>{
    try{
      stop();
      scenery(c,cv.width,cv.height,now,beatMap?.sample(now*active().speed)||still,visual,source,motionOptions(),true);
      const url=cinema28.poster(cv).toDataURL('image/jpeg',.94);
      paint();
      if(native){if(await request('thumbnail',{data:url.split(',')[1]}))issue('Thumbnail saved.')}
      else{const a=document.createElement('a');a.href=url;a.download='Drift.jpg';a.click()}
    }catch(e){issue(e.message)}
  };
  // Native WebViews do not all provide JavaScript confirm dialogs.
  const clear=$('clearDesign');
  let armed=0;
  clear.onclick=()=>{
    if(!armed){
      clear.textContent='Confirm clear';issue('Clear all layers, scenes and subtitles?');
      armed=setTimeout(()=>{clear.textContent='Clear design';armed=0;if(clear.isConnected)issue('')},5000);
      return;
    }
    clearTimeout(armed);armed=0;clear.textContent='Clear design';issue('');
    subtitleSource25='';v25.lyrics=[];v25.layers=[];v25.scenes=[];v25.cuts=[];$('style26').value=v25.atmosphere='none';v25.style='none';box.value='';$('spectrum25').value='none';panel();playlist();save();
  };
  $('finishCreator').onclick=()=>dialog.close();
  // Keep media by reference. History stores edit decisions and timing only.
  const film=$('film26'),undo=[],redo=[];
  let line=0,word=0,lyricIndex=0,refreshPoints=null,history=null;
  let lyricsRow,lyricsRef,lyricsIndex=-1,lyricSnapshot,snapshotSource;
  function copyDesign(){
    const layers=v25.layers.map(({image,...l})=>({...structuredClone(l),image}));
    if(snapshotSource!==v25.lyrics){
      lyricSnapshot=structuredClone(v25.lyrics);snapshotSource=v25.lyrics;
    }
    return {state:{...v25,layers,scenes:[...v25.scenes],cuts:structuredClone(v25.cuts),lyrics:lyricSnapshot},selection,source:subtitleSource25};
  }
  function changed(){
    if(history){undo.push(history);if(undo.length>(v25.lyrics.length>500?6:30))undo.shift();redo.length=0}
    history=copyDesign();timeline();
  }
  function back(from,to){
    if(!from.length)return;
    stop();to.push(copyDesign());const x=from.pop();
    Object.assign(v25,x.state,{lyrics:structuredClone(x.state.lyrics)});selection=x.selection;subtitleSource25=x.source;
    history=copyDesign();box.value=subtitleSource25||captions26('srt');
    for(const k of ['lyricY','lyricSize','lyricFont','lyricColor'])$(k).value=v25[k];
    $('transition29').value=v25.transition;video29.bindType(v25,'lyric',save);
    $('period25').value=v25.period;$('fade25').value=v25.fade;
    $('style26').value=v25.atmosphere;$('spectrum25').value=v25.style;
    $('karaoke25').value=v25.karaoke?(v25.wordHighlight?'words':'sweep'):'off';
    panel();playlist();timeline();paint();draft25();
  }
  $('undoMovie26').onclick=()=>back(undo,redo);$('redoMovie26').onclick=()=>back(redo,undo);
  $('style26').onchange=e=>{v25.atmosphere=e.target.value;save()};
  $('safe26').onchange=()=>paint();
  $('kit26').onchange=e=>{
    const key=e.target.value;if(key==='none')return;
    const vertical=['short','story','loop'].includes(key);
    const [style,mode]=({youtube:['rings','none'],short:['pulse','leak'],story:['mirror','hearts'],loop:['scope','tunnel'],
      slow:['stars','rain'],night:['neon','glitch'],lofi:['water','vhs'],minimal:['none','grain'],karaoke:['grid','none']})[key];
    $('spectrum25').value=v25.style=style;$('style26').value=v25.atmosphere=mode;
    $('aspect').value=vertical?'portrait':'wide';$('aspect').dispatchEvent(new Event('change'));
    if(key==='karaoke'){v25.karaoke=v25.wordHighlight=true;$('karaoke25').value='words';$('lyricY').value=v25.lyricY=68}
    projects26.template(vertical,key==='loop');save();e.target.value='none';
  };
  function layerTools(l){
    const out=$('layerControls');
    out.insertAdjacentHTML('beforeend',buttons25({copyLayer26:'Duplicate',lockLayer26:l.lock?'Unlock':'Lock',hide26:l.hide?'Show':'Hide',center26:'Center'})+
      '<details id="motion26"><summary>Motion, color &amp; keyframes</summary><div id="points26"></div></details>');
    for(const field of out.querySelectorAll('input,select,button'))if(!['layer25','lockLayer26','hide26'].includes(field.id))field.disabled=!!l.lock;
    $('motion26').inert=!!l.lock;
    $('copyLayer26').onclick=()=>{
      if(v25.layers.length>=8)return issue('Use up to eight layers.');
      const {image,...values}=l;selection=v25.layers.push({...structuredClone(values),image})-1;panel();save();
    };
    $('lockLayer26').onclick=()=>{l.lock=!l.lock;panel();save()};
    $('hide26').onclick=()=>{l.hide=!l.hide;panel();save()};
    $('center26').onclick=()=>{l.x=l.x2=l.y=l.y2=50;delete l.keys?.x;delete l.keys?.y;panel();save()};
    refreshPoints=pointEditor26($('points26'),l,movieKeys26,()=>clamp((now-l.start)/Math.max(.001,l.end-l.start),0,1),
      (k,t)=>movieValue26(l,k,t),save,timeline);
  }
  function waveform(){
    const wave=document.createElement('canvas');wave.width=1800;wave.height=54;
    const c=wave.getContext('2d'),samples=deck.buf.getChannelData(0);c.fillStyle='#ac97de';
    for(let i=0;i<1800;i++){
      let peak=0;
      for(let j=0;j<32;j++)peak=Math.max(peak,Math.abs(samples[Math.floor((i+j/32)*samples.length/1800)]||0));
      c.fillRect(i,27-peak*26,1,Math.max(1,peak*52));
    }
    return wave;
  }
  const wave=waveform();
  function seek26(t){
    const input=$('movieHead');input.value=t;input.dispatchEvent(new Event('input'));
  }
  function snap26(time,obj,playhead=now){
    if(!$('grid26').checked)return time;
    let result=time,gap=Math.min(.2,length*9/film.offsetWidth);
    const test=t=>{if(Math.abs(time-t)<gap){gap=Math.abs(time-t);result=t}};
    test(playhead);
    for(const list of [v25.cuts,v25.layers,v25.lyrics])for(const l of list)if(l!==obj){test(l.start);test(l.end)}
    for(const n of beatMap?.hits||[])test(n/60/active().speed);
    return result;
  }
  function scrubKey(t){if(deck.playing)stop();now=t;paint()}
  function timeline(){
    $('editMotion29').disabled=!v25.layers.length||!!v25.layers[selection]?.lock;
    $('undoMovie26').disabled=!undo.length;$('redoMovie26').disabled=!redo.length;
    film.replaceChildren(wave);
    function row(name){
      const el=document.createElement('div');el.className='strip26';el.dataset.name=name;film.append(el);return el;
    }
    function region(row,l,name,select,selected=false,lyric=false){
      if(l.start>=length)return;
      const btn=document.createElement('button');
      btn.className='shot26'+(selected?' selected':'')+(l.hide?' dim':'');
      btn.innerHTML='<i></i><span>'+h((l.lock?'🔒 ':'')+name)+'</span><i></i>';
      btn.title=name;row.append(btn);
      function locate(){
        btn.style.left=l.start*100/length+'%';
        btn.style.width=Math.min(length-l.start,l.end-l.start)*100/length+'%';
      }
      locate();
      btn.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        btn.setPointerCapture(e.pointerId);
        const {start,end}=l,x=e.clientX,atStart=e.target===btn.firstChild,atEnd=e.target===btn.lastChild;
        const words=l.words?.map(w=>({...w})),y=e.clientY;
        const lanes=row.hasAttribute('data-layer')&&!atStart&&!atEnd?[...film.querySelectorAll('[data-layer]')]:[];
        let moved=false,vertical=false,target=null;
        btn.onpointermove=v=>{
          if(l.lock||!btn.hasPointerCapture(v.pointerId))return;
          const dx=v.clientX-x,dy=v.clientY-y;
          if(!moved){
            if(Math.max(Math.abs(dx),lanes.length?Math.abs(dy):0)<5)return;
            vertical=lanes.length&&Math.abs(dy)>Math.abs(dx);
            moved=true;
          }
          if(vertical){
            target?.classList.remove('drop29');
            target=lanes.find(lane=>{const r=lane.getBoundingClientRect();return v.clientY>=r.top&&v.clientY<=r.bottom});
            target?.classList.add('drop29');return;
          }
          const dt=(v.clientX-x)*length/film.offsetWidth;
          if(atStart)l.start=clamp(snap26(start+dt,l),0,end-.04);
          else if(atEnd)l.end=clamp(snap26(end+dt,l),start+.04,length);
          else{
            const duration=Math.min(length,end-start);
            l.start=clamp(snap26(start+dt,l),0,length-duration);l.end=l.start+duration;
          }
          if(words)l.words=words.map(w=>({...w,start:l.start+(w.start-start)*(l.end-l.start)/(end-start)}));
          locate();paint();
        };
        btn.onpointercancel=()=>{
          btn.onpointermove=null;target?.classList.remove('drop29');
          if(moved&&!vertical){l.start=start;l.end=end;if(words)l.words=words;locate();paint()}
        };
        btn.onpointerup=()=>{
          btn.onpointermove=null;
          if(vertical){
            target?.classList.remove('drop29');
            if(target&&target!==row)reorder(l,+target.dataset.layer);
            return;
          }
          select();
          if(moved){
            if(lyric)syncLines(l);else{panel();save()}
          }else{seek26(l.start);timeline()}
        };
      };
      btn.onclick=e=>{if(e.detail===0){select();seek26(l.start);timeline()}};
    }
    $('cutTransition29').disabled=!v25.cuts[selectedCut];
    $('cutTransition29').value=v25.cuts[selectedCut]?.transition||'cut';
    $('dropScene26').disabled=!v25.cuts[selectedCut];
    const bg=row('Background');
    v25.cuts.forEach((cut,i)=>region(bg,cut,scenes[cut.n],()=>{
      $('scene25').value=cut.n;selectedCut=i;
    },i===selectedCut));
    v25.layers.forEach((l,i)=>{
      const lane=row(layerKinds[l.kind]);lane.dataset.layer=i;
      const name=l.kind==='text'?l.text:l.kind==='spectrum'?style25[l.style]:layerKinds[l.kind];
      region(lane,l,(i+1)+' · '+name,()=>{selection=i;panel()},selection===i);
      if(selection===i&&$('keyProp26')){
        const key=$('keyProp26').value;
        if(l.keys?.[key]?.length)keyframes29(row('Keyframes'),l,key,length,refreshPoints,snap26,scrubKey,seek26,save,()=>now);
      }
    });
    // Layer edits and typing must not recreate up to 3,000 lyric buttons.
    if(lyricsRef===v25.lyrics&&lyricsIndex===lyricIndex)film.append(lyricsRow);
    else{
      lyricsRow=row('Lyrics');lyricsRef=v25.lyrics;lyricsIndex=lyricIndex;
      v25.lyrics.forEach((cue,i)=>region(lyricsRow,cue,cue.text,()=>{lyricIndex=i;word=0},i===lyricIndex,true));
      updateLine();
    }
    const needle=document.createElement('i');needle.id='movieNeedle26';needle.style.left=now/length*100+'%';film.append(needle);
  }
  let selectedCut=-1;
  $('cutScene26').onclick=()=>{
    if(v25.cuts.length>=48)return issue('Up to 48 background clips.');
    const n=+$('scene25').value;
    if(!sceneImages.has(n)){const img=new Image();img.onload=paint;img.src=art[n];sceneImages.set(n,img)}
    if(now>=length-.04)return issue('Move the playhead earlier.');
    selectedCut=v25.cuts.push({n,transition:v25.transition,start:now,end:Math.min(now+v25.period,length)})-1;save();
  };
  $('editMotion29').onclick=()=>{
    if(!$('motion26'))return issue('Add a layer first.');
    $('motion26').open=true;$('motion26').scrollIntoView({block:'nearest'});
  };
  $('dropScene26').onclick=()=>{if(selectedCut>=0){v25.cuts.splice(selectedCut,1);selectedCut=-1;save()}};
  function updateLine(){
    const menu=$('cue26'),cue=v25.lyrics[lyricIndex];menu.replaceChildren();
    // A window keeps very long subtitle files usable on mobile.
    for(let i=Math.max(0,lyricIndex-60);i<Math.min(lyricIndex+61,v25.lyrics.length);i++)
      menu.add(new Option((i+1)+' · '+v25.lyrics[i].text.slice(0,42),i));
    menu.value=lyricIndex;
    $('translation26').value=cue?.translation||'';$('ink26').value=cue?.color||v25.lyricColor;
    $('action26').value=cue?.animation||'fade';$('in26').value=num25(cue?.start||0);$('out26').value=num25(cue?.end||0);
    $('tap26').textContent='Tap line '+(line+1);$('word26').textContent='Tap word '+(word+1);
  }
  function syncLines(cue){
    lyricsRef=snapshotSource=null;
    v25.lyrics.sort((a,b)=>a.start-b.start);lyricIndex=Math.max(0,v25.lyrics.indexOf(cue));
    subtitleSource25='';box.value=captions26('srt');save();
  }
  $('cue26').onchange=e=>{lyricIndex=+e.target.value;word=0;seek26(v25.lyrics[lyricIndex].start);timeline()};
  for(const [id,prop] of [['translation','translation'],['ink','color'],['action','animation'],['in','start'],['out','end']]){
    $(id+'26').onchange=e=>{
      const cue=v25.lyrics[lyricIndex];if(!cue)return;
      if(prop==='start'||prop==='end'){
        const x=+e.target.value;
        if(x<0||x>86400||(prop==='start'?x>=cue.end:x<=cue.start)){updateLine();return issue('Check the line times.')}
        cue[prop]=x;delete cue.words;
      }else cue[prop]=e.target.value;
      syncLines(cue);
    };
  }
  $('deleteCue26').onclick=()=>{v25.lyrics.splice(lyricIndex,1);syncLines(v25.lyrics[lyricIndex])};
  $('restart26').onclick=()=>{word=line=0;updateLine()};
  $('tap26').onclick=()=>{
    const text=$('plain26').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)[line];
    if(!text||v25.lyrics.length>=3000||now>=length-.04)return issue('Add a line and tap before the end of the track.');
    const prev=v25.lyrics[lyricIndex];
    if(line&&prev&&prev.start<now)prev.end=now;
    const cue={text:text.slice(0,400),start:now,end:Math.min(now+4,length)};
    v25.lyrics.push(cue);word=0;line++;syncLines(cue);
  };
  $('word26').onclick=()=>{
    const cue=v25.lyrics[lyricIndex];if(!cue)return issue('Choose a line first.');
    const words=[...cue.text.matchAll(/\S+/gu)];
    if(!words[word]||now<cue.start||now>=cue.end||word&&cue.words?.[word-1]?.start>=now)return issue('Tap each word in order within the selected line.');
    if(!word)cue.words=[];
    cue.words.push({at:words[word++].index,start:now});v25.karaoke=v25.wordHighlight=true;$('karaoke25').value='words';syncLines(cue);
  };
  for(const kind of ['srt','lrc'])$(kind+'26').onclick=async()=>{
    if(!v25.lyrics.length)return issue('Add lyrics first.');
    try{await projects26.send(new Blob([captions26(kind)],{type:'text/plain'}),kind)}catch(err){issue(err.message)}
  };
  zoom26($('scroll26'),film,$('zoom26'),$('movieHead'),$('wide26'));
  cinema28.bind(save,paint,stop,issue);
  history=copyDesign();panel();timeline();
  playlist();paint();
}
document.addEventListener('DOMContentLoaded',restore25,{once:true});
