const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    await page.goto(url);
    await page.waitForFunction(()=>window.document.getElementById('play')&&deck.buf&&!restoringList);
    const r=await page.evaluate(async()=>{
      if(typeof media27==='undefined')throw Error('Missing layer storage');
      const excerpt=media27.section({key:7,name:'Original'},13250,70000);
      if(excerpt.fromMs!==13250||excerpt.spanMs!==70000||excerpt.key!==7||
         media27.section(excerpt,-1,10)!==null||media27.section(excerpt,0,999999999)!==null)
        throw Error('Bad source interval');
      const names=[{name:'Intro',key:1},excerpt];
      const restored=media27.restore(names.map(t=>({key:t.key,name:'Original'})),media27.ranges(names));
      if(restored[0].spanMs||restored[1].spanMs!==70000||restored[1].name!==excerpt.name)
        throw Error('Restored the wrong interval');
      const rate=44100,n=rate*4;
      const source=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:rate});
      for(let ch=0;ch<2;ch++){
        const samples=source.getChannelData(ch);
        for(let i=0;i<n;i++)samples[i]=Math.sin(i*(ch+1)*.012)*.2;
      }
      const pool=media27.pool();
      try{
        const saved=await pool.hold(source,true);
        if(!saved.disk||saved.length!==n||saved.getChannelData)throw Error('Layer still retained in memory');
        const portion=await saved.read(2101,52101);
        for(let ch=0;ch<2;ch++)for(let i=0;i<50000;i++)
          if(source.getChannelData(ch)[2101+i]!==portion.getChannelData(ch)[i])throw Error('Inexact disk sample');
        const start=clip25(0,source,0), add=clip25(1,source,1);
        start.to=.8;start.duck=40;start.side=2;
        add.from=1.23;add.to=1.82;add.start=.11;add.gate=18;
        const ref=await bounce25([start,add],[source,source]);
        const out=await bounce25([start,add],[source,saved]);
        let diff=0;
        for(let ch=0;ch<2;ch++){
          const a=ref.getChannelData(ch),b=out.getChannelData(ch);
          for(let i=0;i<a.length;i++)diff=Math.max(diff,Math.abs(a[i]-b[i]));
        }
        if(add.from!==1.23||ref.length!==out.length||diff>.00001)throw Error('Mix changed '+diff);
        const estimate=media27.estimate(600);
        if(estimate.bytes!==211680000)throw Error('Unexpected audio budget');
        return {diff,peak:saved.level.peak,bytes:saved.bytes};
      }finally{await pool.close()}
    });
    assert.equal(r.bytes,4*44100*8);assert.ok(Math.abs(.2-r.peak)<1e-6);
    await page.click('#prefs');
    await page.waitForSelector('#advice27');
    await page.evaluate(()=>{
      window.driftConnectionHealth(false);
      if(!$('connection27').textContent.includes('Unavailable'))throw Error('No outage indication');
      window.driftConnectionHealth(true);
      if(!$('connection27').textContent.includes('Online'))throw Error('No recovery indication');
    });
    await page.setViewportSize({width:360,height:780});
    if(await page.evaluate(()=>$('inner').scrollWidth>$('inner').clientWidth+2))throw Error('Narrow settings overflow');
    assert.deepEqual(errors,[]);
    console.log('Disk-backed sources, exact reads, sidechain bounce, service indicator and phone layout passed',r);
  }finally{await page.close()}
  await require('./check-collab27.cjs').browser(browser,url);
};
