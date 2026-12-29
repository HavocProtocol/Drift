const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    await p.goto(url,{timeout:90000});await p.waitForFunction(()=>!!document.getElementById('play')&&deck.buf&&!restoringList);
    await p.evaluate(async()=>{
      const buf=deck.buf,map=analyze(buf),parallel=await backgroundMap(buf);
      if(!renderStats.worker||JSON.stringify(map.hits)!==JSON.stringify(parallel.hits)||map.sample(.4).bass!==parallel.sample(.4).bass)throw Error('Background analysis diverged');
      const bytes=new Uint8Array(44+44100*4),v=new DataView(bytes.buffer),s=(n,t)=>[...t].forEach((x,i)=>bytes[n+i]=x.charCodeAt(0));
      s(0,'RIFF');v.setUint32(4,bytes.length-8,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);
      v.setUint32(24,44100,true);v.setUint32(28,176400,true);v.setUint16(32,4,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,bytes.length-44,true);
      v.setInt16(44,-32768,true);v.setInt16(46,16384,true);
      const res=new Response(new ReadableStream({start(ctrl){for(let i=0;i<bytes.length;i+=32771)ctrl.enqueue(bytes.slice(i,i+32771));ctrl.close()}}));
      const a=await readWaveStream(res);
      if(a.duration!==1||a.getChannelData(0)[0]!==-1||a.getChannelData(1)[0]!==.5)throw Error('Streaming PCM mismatch');
      const send=sendMedia,oldMode=hardwareMode;
      let frameCount=0;
      try{
        hardwareMode='software';
        sendMedia=async(op,bytes,codec)=>{
          if(op!=='frame'||codec!=='mjpeg')throw Error('Unexpected fallback codec');
          const frame=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
          if(frame.width!==3840||frame.height!==2160)throw Error('Wrong 4K dimensions');
          frame.close();frameCount++;
        };
        await renderVideo(parallel,.05,2160,()=>{},()=>{},false,[3840,2160],queue[index],{fps:30});
        if(frameCount!==2)throw Error('Missing 4K frames');
      }finally{sendMedia=send;hardwareMode=oldMode}
      const calls=[],stored=new Set();let failed=false;
      request=async(op,m)=>{
        calls.push(op);
        if(op==='finish'){
          if(stored.size===1&&!failed){failed=true;throw Error('Interrupted')}
          stored.add(m.file);
        }
        if(op==='resumeExport')return stored.has(m.file);
        if(op==='freeSpace')return 1e9;
        return true;
      };
      put('renderQueue',[1,2].map(id=>({id,kind:'wav',sources:[{name:queue[index].name,index}],options:{start:0,end:.3,size:null,videoKbps:0,audioKbps:0},fields:{}})));
      renderQueue();await $('runAll').onclick();
      if(!failed||jobs().length!==2||!jobs()[0].done?.[0])throw Error('Missing checkpoint');
      renderQueue();await $('runAll').onclick();
      if(jobs().length||calls.filter(k=>k==='finish').length!==3||stored.size!==2)throw Error('Queue replayed completed output');
    });
    console.log('Streaming WAV, worker analysis, 4K software frames, sequential queue and restart passed');
    assert.deepEqual(errors,[]);
  }finally{await p.close()}
};
