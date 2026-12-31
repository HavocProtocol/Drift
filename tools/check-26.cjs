const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
  const p=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    // Exercise the complete editor, including the advanced controls.
    await p.addInitScript(()=>localStorage.setItem('drift.fullControls','true'));
    const ready=()=>p.waitForFunction(()=>window.document.getElementById('play')&&!restoringList&&deck.buf&&!$('visuals').disabled);
    await p.goto(url,{timeout:90000});await ready();
    const id=await p.evaluate(async()=>{
      const file=new File([await (await fetch('demo.mp3')).blob()],'Example.mp3',{type:'audio/mpeg'});
      queue.push(fileTrack(file));await loadTrack(queue.length-1);
      const c=clip25(0,deck.buf,0);c.to=1;c.pan=-20;
      await recoverMix25({ids:[index],names:[queue[index].name],clips:[c],markers:[.7],edit:null},queue);
      v25.lyrics=lyrics25('[00:00.00] Test line');format='wav';
      const a=await projects26.save('First','Studio');
      const lean=await projects26.pack(a,false),full=await projects26.pack(a,true);
      if(full.size-lean.size<file.size)throw Error('Missing portable audio');
      const copy=await projects26.unpack(full);
      if(copy.assets.length!==1||copy.assets[0].size!==file.size)throw Error('Wrong media');
      if((await projects26.unpack(lean)).assets.some(Boolean))throw Error('Unexpected original');
      for(const bad of [full.slice(1),full.slice(0,-1),new Blob([full,'junk'])]){
        let ok=false;try{await projects26.unpack(bad)}catch{ok=true}if(!ok)throw Error('Accepted damaged project');
      }
      v25.lyrics=[];await projects26.save('First','Studio',a.id);
      return a.id;
    });
    await p.reload();await ready();
    assert.deepEqual(await p.evaluate(async id=>{
      const doc=await projects26.get(id);
      await projects26.open(doc,doc.versions[0]);
      return [format,v25.lyrics[0]?.text,arrangements.get(queue[index]).clips[0].pan,deck.buf.duration];
    },id),['wav','Test line',-20,1]);
    await p.evaluate(()=>{if(dialog.open)throw Error(inner.innerText.slice(0,260))});
    await p.click('#projectsTab');await p.waitForSelector('[data-project]');
    await p.click('#studioTab');
    console.log('Project bundle, recovery, revisions and session restore passed');
    if(process.argv.includes('projects'))return;
    await p.evaluate(()=>layers25());
    await p.waitForSelector('#c_level');
    await p.fill('#c_pitch','3');await p.locator('#c_pitch').blur();
    await p.click('#copy26');await p.click('#paste26');
    assert.equal(await p.locator('#arrange .region').count(),2);
    await p.click('#undo25');
    await p.waitForFunction(()=>document.querySelectorAll('#arrange .region').length===1);
    const meter=await p.evaluate(async()=>{
      const b=deck.buf,c=clip25(0,b,0);
      c.pitch=3;c.keys={level:[{t:0,v:0},{t:.5,v:100},{t:1,v:0}]};
      const out=await bounce25([c],[b]);
      return [out.duration,Number.isFinite(lufs26(out)),level25(out).peak>0];
    });
    assert.deepEqual(meter,[1,true,true]);
    const sound=await p.evaluate(async()=>{
      const c=clip25(0,deck.buf,0);
      c.speed=1.25;
      const stretched=await bounce25([c],[deck.buf]);
      Object.assign(c,{deess:50,gate:10,side:2,duck:22,bass:2,cutoff:8200,repeat:23,stop:6,balance:7,reverseVerb:13,echo:27});
      c.keys={speed:[{t:0,v:1,curve:'smooth'},{t:1,v:1.5}],pitch:[{t:0,v:0},{t:.5,v:-2},{t:1,v:0}]};
      const other=clip25(0,deck.buf,1),out=await bounce25([c,other],[deck.buf]);
      return [stretched.duration,level25(stretched).peak>0,Number.isFinite(lufs26(out)),level25(out).peak>0];
    });
    assert.deepEqual(sound,[.8,true,true,true]);
    await p.click('#dismiss');console.log('Timeline, pitch, loudness and history passed');
    if(process.argv.includes('audio'))return;
    await p.evaluate(()=>videoCreator25());
    await p.click('#type25');await p.click('#copyLayer26');await p.click('#undoMovie26');
    assert.equal(await p.evaluate(()=>v25.layers.length),1);
    assert.equal(await p.evaluate(()=>lyrics25(captions26('srt'))[0].text),'Test line');
    await p.evaluate(()=>{
      const l=v25.layers[0];
      l.keys={x:[{t:0,v:10,curve:'smooth'},{t:1,v:90}],camera:[{t:0,v:100},{t:1,v:115}]};
      if(position25(l,l.end/2).x!==50)throw Error('Incorrect visual interpolation');
      $('word26').click();$('movieHead').value=.35;$('movieHead').dispatchEvent(new Event('input'));$('word26').click();
      const cue=lyrics25(captions26('lrc'))[0];
      if(cue.words?.[1]?.start!==.35)throw Error('Lost word timing');
      $('cutScene26').click();
      for(const name of Object.keys(atmospheres26)){
        $('style26').value=name;$('style26').dispatchEvent(new Event('change'));
      }
      if(!v25.cuts.length)throw Error('Lost background clip');
    });
    await p.setViewportSize({width:360,height:780});
    await p.evaluate(()=>{
      const parent=$('composer'),right=parent.getBoundingClientRect().right;
      const overflow=[...parent.querySelectorAll('*')].filter(el=>el.getBoundingClientRect().right>right+2).map(el=>el.id||el.className||el.nodeName);
      if(parent.scrollWidth>parent.clientWidth+2)throw Error('Mobile overflow '+parent.scrollWidth+' vs '+parent.clientWidth+' '+overflow.slice(0,16).join(','));
    });
    assert.deepEqual(errors,[]);
    console.log('Video timeline, subtitle export and mobile layout passed');
    await checkSync26(browser,url,p);
    assert.deepEqual(errors,[]);
  }finally{await p.close()}
};

// Two independent Chromium profiles and the actual loopback service. Only
// Discord authorization and the native HTTPS bridge are test doubles.
async function checkSync26(browser,url,desktop){
  const {createService}=await import('../server/server.mjs');
  const fs=require('node:fs'),{once}=require('node:events');
  const directory=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'drift26-'));
  const applicationId='100000000000000001';
  const service=createService({directory,adminKey:require('node:crypto').randomBytes(32).toString('hex'),
    applicationId,origin:'https://drift.test',enableClientApi:true,authorize:async()=>({
      application:{id:applicationId},user:{username:'Synthetic',id:'100000000000000002'},
      scopes:['identify'],expires:new Date(Date.now()+3600000).toISOString()
    })});
  const api=service.clientApi;
  const phone=await browser.newPage({viewport:{width:360,height:780}});
  try{
    for(const s of [service,api]){s.listen(0,'127.0.0.1');await once(s,'listening')}
    const base='http://127.0.0.1:'+api.address().port+'/v1/';
    await phone.goto(url,{timeout:90000});
    await phone.waitForFunction(()=>!!document.getElementById('play')&&deck.buf&&!restoringList);
    for(const page of [desktop,phone]){
      const login=await fetch(base+'session',{method:'POST',headers:{Authorization:'Bearer '+'9'.repeat(18)}});
      assert.equal(login.status,200);
      const {session}=await login.json();
      let interrupted=false,firstRequests=0;
      await page.exposeFunction('studioTest26',async body=>{
        const command=JSON.parse(body);
        if(page===phone&&command.op==='get'){
          if(command.part===0&&++firstRequests>1)throw Error('Restarted an interrupted download');
          if(command.part===1&&!interrupted){interrupted=true;throw Error('Test disconnect')}
        }
        const reply=await fetch(base+'workspace',{method:'POST',headers:{Authorization:'Bearer '+session,'X-Drift-Project':'1'},body});
        if(!reply.ok)throw Error('Unexpected workspace response '+reply.status);
        return reply.json();
      });
      await page.evaluate(()=>{
        if(dialog.open)dialog.close();
        account={space:'synthetic',home:true,busy:true,studioVersion:1};
        request=(op,args)=>{
          if(op!=='workspace'||args.data[0]!=='#')throw Error('Unexpected bridge operation');
          return studioTest26(args.data.slice(1));
        };
      });
    }
    const id=await desktop.evaluate(async()=>{
      const doc=await projects26.save('From desktop','QA',undefined,false,{cloud:true,include:true});
      account.queued=false;await projects26.sync(account);
      if(account.projectError||!(await projects26.get(doc.id)).rev)throw Error('Project upload failed');
      return doc.id;
    });
    await phone.evaluate(async id=>{
      await projects26.sync(account);
      if(!account.projectError||await projects26.get(id))throw Error('Expected an unpublished, interrupted download');
      await projects26.sync(account);
      const d=await projects26.get(id);
      if(account.projectError||!d||d.name!=='From desktop'||d.rev!==1)throw Error('Download failed');
      await projects26.open(d);
      if(!arrangements.has(queue[index])||!v25.layers.length||!v25.lyrics.length)throw Error('Missing project edits');
      await projects26.save('From phone','QA',id,false,{include:true});
      account.queued=false;await projects26.sync(account);
    },id);
    const result=await desktop.evaluate(async id=>{
      await projects26.sync(account);
      const d=await projects26.get(id);
      navigate('projects');await projects26.list();
      return [d.name,d.rev,document.querySelectorAll('[data-project]').length];
    },id);
    assert.deepEqual(result,['From phone',2,2]);
    console.log('Isolated Drift Home round trip and active-copy protection passed');
  }finally{
    await phone.close();
    for(const s of [api,service])if(s.listening){s.close();s.closeAllConnections();await once(s,'close')}
    fs.rmSync(directory,{recursive:true,force:true});
  }
}
