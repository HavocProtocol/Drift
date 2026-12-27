// Android bridge integration test. Never connects to a real device, account or server.
const assert=require('node:assert/strict');
module.exports=async function checkMobile(browser,url){
  const page=await browser.newPage({viewport:{width:393,height:852},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.addInitScript(()=>{
      localStorage.setItem('drift.reduced','true');
      const track=n=>({name:'Test track '+n,format:'MP3',key:n});
      let discord;
      window.actions=[];
      window.DriftHost={send(s){
        const m=JSON.parse(s);
        actions.push(m);
        function reply(value,error,id=m.id){queueMicrotask(()=>deliver({id,value,error}))}
        if(!m.id)return;
        switch(m.op){
          case 'lastTrack':{
            const k=localStorage.getItem('test.recent');
            return reply(k===null?null:track(Number(k)));
          }
          case 'rememberTrack':
            if(m.key<0)localStorage.removeItem('test.recent');else localStorage.setItem('test.recent',m.key);
            return reply(m.key>=0);
          case 'open':return reply([track(1),track(2)]);
          case 'decode':return m.key===3?reply(null,'File not available'):reply('demo.mp3');
          case 'discord':discord=m.id;return;
          case 'cancelDiscord':reply(true);return reply(null,'Discord sign-in canceled.',discord);
          default:return reply(null);
        }
      }};
    });
    const ready=async title=>page.waitForFunction(t=>!loading&&deck.buf&&document.querySelector('#title').textContent===t,title,{timeout:20000});
    const dispatch=(op,pos=0)=>page.evaluate(([op,pos])=>driftTransport(op,pos),[op,pos]);
    const last=()=>page.evaluate(()=>actions.filter(m=>m.op==='mediaState').at(-1));
    const close=()=>page.click('#dismiss');
    await page.goto(url);await ready('Midnight Drive');
    assert.equal(await page.evaluate(()=>actions.some(m=>m.op==='rememberTrack')),false);
    await page.click('#prefs');
    assert.equal(await page.locator('#inner kbd').count(),0);
    assert.ok(await page.getByText('Phone controls',{exact:true}).isVisible());
    assert.equal(await page.locator('#inner').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
    await page.screenshot({path:'phone-settings.png'});
    await page.locator('#about').scrollIntoViewIfNeeded();
    await page.screenshot({path:'phone-controls.png'});
    await close();
    await page.click('#open');await ready('Test track 1');
    await page.click('#play');
    assert.equal((await last()).playing,true);
    assert.equal((await last()).next,true);
    await dispatch('pause');assert.equal((await last()).playing,false);
    await page.evaluate(()=>setParams({...neutral,speed:0.8}));
    await dispatch('seek',12000);
    assert.equal((await last()).position,12000);
    assert.ok(Math.abs(await page.evaluate(()=>deck.time)-9.6)<0.002);
    await dispatch('forward');assert.equal((await last()).position,22000);
    await dispatch('rewind');assert.equal((await last()).position,12000);
    await dispatch('play');assert.equal((await last()).playing,true);
    await dispatch('next');await ready('Test track 2');
    assert.equal((await last()).playing,true);
    assert.equal((await last()).next,false);
    await dispatch('previous');await ready('Test track 1');
    await dispatch('next');await ready('Test track 2');
    await dispatch('stop');assert.equal((await last()).position,0);
    await page.reload();await ready('Test track 2');
    assert.equal(await page.evaluate(()=>deck.playing),false);
    await page.click('#prefs');await page.click('#reopen');
    await page.waitForFunction(()=>localStorage.getItem('test.recent')===null);
    await page.reload();await ready('Midnight Drive');
    assert.equal(await page.evaluate(()=>actions.some(m=>m.op==='lastTrack')),false);
    await page.evaluate(()=>{localStorage.setItem('drift.reopen','true');localStorage.setItem('test.recent','3')});
    await page.reload();await ready('Midnight Drive');
    assert.ok(await page.evaluate(()=>!dialog.open&&!deck.playing&&localStorage.getItem('test.recent')===null));
    await page.click('#user');await page.check('#agreeLogin');await page.click('#discord');await page.click('#cancelDiscord');
    await page.waitForFunction(()=>!discordPending&&!document.querySelector('#discord').disabled);
    assert.match(await page.locator('#authError').innerText(),/canceled/);
    await close();
    await page.evaluate(()=>{
      popup('Preview','<audio id="record" controls src="demo.mp3"></audio>');
      watchLibraryPlayer(document.querySelector('#record'),{name:'Saved mix',seconds:12});
    });
    await dispatch('play');
    await page.waitForFunction(()=>actions.some(m=>m.op==='mediaState'&&m.title==='Saved mix'&&m.playing));
    await dispatch('pause');
    await page.waitForFunction(()=>actions.filter(m=>m.op==='mediaState').at(-1).playing===false);
    await close();
    await page.waitForFunction(()=>actions.some(m=>m.op==='mediaStateClear'));
    assert.equal(errors.length,0);
    console.log('Android simulated bridge passed: phone settings, queue, playback controls, timed seek, saved mix, reopen, opt-out, missing file and cancel.');
  }finally{await page.close()}
  const desktop=await browser.newPage({viewport:{width:1250,height:800}});
  try{
    await desktop.goto(url);
    await desktop.evaluate(()=>document.querySelector('#splash')?.click());
    await desktop.click('#prefs');
    assert.ok(await desktop.getByText('Keyboard shortcuts',{exact:true}).isVisible());
    assert.equal(await desktop.locator('#reopen').count(),0);
    console.log('Desktop shortcut settings preserved.');
  }finally{await desktop.close()}
};
