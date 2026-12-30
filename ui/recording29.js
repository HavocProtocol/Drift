'use strict';
// Fixed, overlapping source windows. Use a 1 s guard so a short last piece
// is never mistaken for an invalid section by either native decoder.
const recording29=(()=>{
  const width=30,maximum=7200;
  async function read(track,second){
    const guard=second?1:0;
    const buf=await decodeTrack(media27.section(track,(second-guard)*1000,(width+guard)*1000,true));
    return {buf,skip:guard*SR,count:Math.max(0,buf.length-guard*SR)};
  }
  async function scan(track,check,update,get=read){
    const peaks=[],lengths=[];
    let frames=0;
    for(let t=0;t<=maximum;t+=width){
      check();
      const {buf,skip,count}=await get(track,t);check();
      if(!count)break;
      if(t===maximum)throw Error('Choose a recording up to two hours long.');
      const l=buf.getChannelData(0),r=buf.getChannelData(1);
      const step=SR/50;
      for(let i=0;i<count;i+=step){
        let x=0;
        for(let k=skip+i,end=Math.min(k+step,skip+count);k<end;k++)x=Math.max(x,Math.abs(l[k]),Math.abs(r[k]));
        peaks.push(Math.round(255*Math.min(x,1)));
      }
      frames+=count;lengths.push(count);update(frames/SR);
      if(count<width*SR)break;
    }
    if(frames<SR*.05)throw Error('No audio found.');
    return {frames,peaks:Uint8Array.from(peaks),lengths};
  }
  function trim(parts,a,b,remove){
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||a>=b)throw Error('Choose a range on the waveform.');
    const next=[];
    for(const [x,y] of parts){
      if(remove){
        if(x<a)next.push([x,Math.min(y,a)]);
        if(y>b)next.push([Math.max(x,b),y]);
      }else if(x<b&&y>a)next.push([Math.max(x,a),Math.min(y,b)]);
    }
    if(size(next)<SR*.05)throw Error('Keep at least 50 ms of audio.');
    if(next.length>128)throw Error('Save a copy before adding more cuts.');
    return next;
  }
  const size=parts=>parts.reduce((n,[a,b])=>n+b-a,0);
  async function process(track,info,parts,fade,check,write,get=read){
    const stride=width*SR,total=size(parts);
    let done=0;
    for(let base=0;base<info.frames;base+=stride){
      check();
      const ranges=parts.filter(([a,b])=>b>base&&a<base+stride);
      if(!ranges.length)continue;
      const {buf,skip,count}=await get(track,base/SR);check();
      if(count!==info.lengths[base/stride])throw Error('Recording length changed. Please reopen it.');
      for(const [a,b] of ranges){
        const start=skip+Math.max(a-base,0),length=Math.min(b,base+count)-Math.max(a,base);
        const channels=[0,1].map(ch=>buf.getChannelData(ch).subarray(start,start+length));
        if(fade)for(let i=0;i<length;i++){
          const value=Math.min(1,(done+i)/fade,(total-done-i-1)/fade);
          if(value<1){channels[0][i]*=value;channels[1][i]*=value}
        }
        await write({length,getChannelData:ch=>channels[ch]},done,total);
        done+=length;
      }
    }
    if(done!==total)throw Error('Source audio is incomplete.');
  }
  function waveform(canvas,frames,peaks,parts,selection,z,offset){
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    const p=x=>w*(x/frames-offset)*z;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='#362a4d';
    for(const [a,b] of parts)ctx.fillRect(p(a),0,p(b)-p(a),h);
    const [a,b]=selection;
    ctx.fillStyle='#ddbaff35';ctx.fillRect(p(a),0,p(b)-p(a),h);
    for(let x=0;x<w;x+=3){
      const n=offset+x/w/z;
      const from=Math.floor(n*peaks.length),to=Math.ceil((n+3/w/z)*peaks.length);
      let peak=0;for(let i=from;i<to;i++)peak=Math.max(peak,peaks[i]||0);
      const half=1+peak*h/550;
      ctx.fillStyle=parts.some(([a,b])=>n*frames>=a&&n*frames<b)?'#dbcaff':'#724151';
      ctx.fillRect(x,h/2-half,2,half*2);
    }
    ctx.fillStyle='#ffb3cf';
    for(const edge of selection)ctx.fillRect(p(edge)-2,0,4,h);
  }
  async function open(){
    if(locked||loading||arrangementBusy)return;
    const files=await request('open');
    if(!files?.length)return;
    if(files.length!==1)return toast('Choose one recording at a time.');
    const track=files[0];
    deck.pause();transport();cancelNext();
    popup('Full recording','<p>'+h(track.name)+'</p><p id="scan29" role="status">Reading the waveform in 30 second sections…</p><button class="secondary full" id="stopScan29">Cancel</button>');
    const status=$('scan29');
    if(mobile)dialog.addEventListener('close',()=>post('releaseRecording'),{once:true});
    $('stopScan29').onclick=()=>dialog.close();
    const check=()=>{if(!dialog.open||!status.isConnected)throw Error('Scan stopped')};
    try{
      const info=await scan(track,check,n=>status.textContent='Read '+time(n)+' · original file unchanged');
      check();editor(track,info);
    }catch(err){if(dialog.open&&status.isConnected)fail(err)}
  }
  function editor(track,info){
    const n=info.frames;
    popup('Full recording','<p>'+h(track.name)+' · '+time(n/SR)+'</p>'+
      '<p class="hint">Drag to select source time. Dimmed audio is cut. Preview plays up to 15 seconds of the selected material.</p>'+
      '<canvas id="long29" width="1300" height="192" aria-label="Recording waveform. Use From and To for precise times."></canvas>'+
      '<div class="clipTools"><button class="subbtn" id="out29">−</button><input id="scroll29" type="range" min="0" max="0" step=".0001" value="0" aria-label="Waveform position"><button class="subbtn" id="in29">+</button></div>'+
      '<div class="editPair">'+field25('from29','From · seconds',0,0,n/SR,.001)+field25('to29','To · seconds',n/SR,0,n/SR,.001)+'</div>'+
      '<div class="editPair"><button id="keep29" class="secondary">Keep selection</button><button id="cut29" class="secondary">Cut selection</button>'+
      '<button id="undo29" class="subbtn">Undo</button><button id="all29" class="subbtn">Select all</button></div>'+
      '<p id="length29" role="status"></p><button class="secondary full" id="listen29">Preview selection</button>'+
      '<div class="editPair">'+field25('fade29','Fade both ends · s',0,0,30,.01)+select25('audioType29','Format',{wav:'WAV',flac:'FLAC',mp3:'MP3',m4a:'AAC'},'flac')+'</div>'+
      '<p class="hint">Exports the edited recording without the Studio effects. Keep Drift open. Closing discards these cuts.</p>'+
      '<p id="longStatus29" role="alert"></p><button id="save29" class="primary full">Export a copy</button><button id="cancel29" class="secondary full" hidden>Cancel export</button>');
    const c=$('long29'),scroll=$('scroll29'),msg=$('longStatus29'),button=$('listen29');
    const fields=[$('from29'),$('to29')],undo=[];
    let parts=[[0,n]],selection=[0,n],zoom=1,anchor=null,preview,generation=0;
    function stop(){
      generation++;
      if(preview){preview.onended=null;preview.stop();preview.disconnect();preview=null}
      button.textContent='Preview selection';
    }
    dialog.addEventListener('close',stop,{once:true});
    function paint(){
      waveform(c,n,info.peaks,parts,selection,zoom,+scroll.value);
      $('undo29').disabled=!undo.length;
      $('length29').textContent=time(size(parts)/SR)+' kept · '+parts.length+' section'+(parts.length===1?'':'s')+' · '+zoom+'× zoom';
    }
    function select(a,b){
      stop();selection=[a,b];msg.textContent='';
      fields.forEach((x,i)=>x.value=(selection[i]/SR).toFixed(3));paint();
    }
    const point=e=>{const rect=c.getBoundingClientRect();return clamp(Math.round(n*(+scroll.value+clamp((e.clientX-rect.left)/rect.width,0,1)/zoom)),0,n)};
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);anchor=point(e)};
    c.onpointermove=e=>{if(anchor!=null){const b=point(e);select(Math.min(anchor,b),Math.max(anchor,b))}};
    c.onlostpointercapture=()=>anchor=null;
    for(const f of fields)f.onchange=()=>select(...fields.map(x=>clamp(Math.round(+x.value*SR),0,n)));
    function scale(f){
      const center=+scroll.value+.5/zoom;zoom=clamp(zoom*f,1,512);
      scroll.max=1-1/zoom;scroll.value=center-.5/zoom;paint();
    }
    $('in29').onclick=()=>scale(2);$('out29').onclick=()=>scale(.5);scroll.oninput=paint;
    for(const id of ['cut29','keep29'])$(id).onclick=()=>{
      try{
        const next=trim(parts,...selection,id==='cut29');
        undo.push(parts);if(undo.length>100)undo.shift();
        parts=next;select(0,n);
      }catch(e){msg.textContent=e.message}
    };
    $('all29').onclick=()=>select(0,n);
    $('undo29').onclick=()=>{if(undo.length){parts=undo.pop();select(0,n)}};
    const fade=()=>Math.round(SR*clamp(+$('fade29').value,0,30));
    button.onclick=async()=>{
      if(preview||button.textContent==='Loading…')return stop();
      const token=++generation;
      try{
        let left=SR*15;
        const items=trim(parts,...selection,false).flatMap(([a,b])=>{
          const len=Math.min(left,b-a);left-=len;return len?[[a,a+len]]:[];
        });
        const out=new AudioBuffer({sampleRate:SR,numberOfChannels:2,length:size(items)});
        const check=()=>{if(token!==generation||!button.isConnected)throw Error('Interrupted')};
        button.textContent='Loading…';await deck.ctx.resume();
        await process(track,info,items,fade(),check,(b,k)=>{for(let ch=0;ch<2;ch++)out.copyToChannel(b.getChannelData(ch),ch,k)});
        check();preview=new AudioBufferSourceNode(deck.ctx,{buffer:out});preview.connect(deck.monitor);
        preview.onended=stop;preview.start();button.textContent='Stop preview';
      }catch(e){if(token===generation){stop();msg.textContent=e.message}}
    };
    $('save29').onclick=async()=>{
      if(locked)return;
      stop();locked=true;
      const kind=$('audioType29').value,seconds=size(parts)/SR,opt={audioKbps:320,videoKbps:0},cancel=$('cancel29');
      let chosen=false,cancelled=false;
      const check=()=>{if(cancelled)throw Error('Canceled')};
      const frozen=[...inner.querySelectorAll('input,button,select,canvas')].filter(x=>x!==cancel);
      frozen.forEach(x=>x.inert=true);
      try{
        msg.textContent='Checking available space…';
        await capacity(kind,opt,seconds);
        chosen=await request('target',{name:track.name+' · edit',format:kind,inside:false,visual,...opt});
        if(!chosen){msg.textContent='';return}
        cancel.hidden=false;cancel.onclick=()=>{cancelled=true;cancel.disabled=true;msg.textContent='Stopping…'};
        await process(track,info,parts,fade(),check,(buf,start,total)=>sendPCM(buf,data=>{
          check();return sendMedia('pcm',data);
        },x=>msg.textContent='Writing audio · '+Math.round(100*(start+x*buf.length)/total)+'%'));
        check();cancel.hidden=true;msg.textContent='Encoding '+kind.toUpperCase()+'…';
        await request('finish',{format:kind,seconds,visual,...opt});chosen=false;
        dialog.close();toast('Edited recording saved');
      }catch(e){if(chosen)post('abort');msg.textContent=cancelled?'Export canceled. Your cuts are still here.':e.message}
      finally{cancel.hidden=true;cancel.disabled=false;locked=false;frozen.forEach(x=>x.inert=false)}
    };
    select(0,n);
  }
  return {scan,trim,size,process,open,editor};
})();
