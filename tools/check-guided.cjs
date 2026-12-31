// Test the first-run flows separately from full-control editor regressions.
const assert=require('node:assert/strict');
module.exports=async function guided(browser,url){
  for(const phone of [true,false]){
    const p=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1280,height:800},hasTouch:phone});
    p.setDefaultTimeout(7000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    try{
      await p.addInitScript(phone=>{
        localStorage.setItem('drift.reduced','true');
        let receive;
        const send=m=>{
          if(!m.id)return;
          const reply={id:m.id,value:m.op==='list'?[]:null};
          queueMicrotask(()=>phone?window.deliver(reply):receive({data:reply}));
        };
        if(phone)window.DriftHost={send:s=>send(JSON.parse(s))};
        else{
          window.chrome??={};
          window.chrome.webview={postMessage:send,addEventListener:(event,fn)=>{if(event==='message')receive=fn}};
        }
      },phone);
      const ready=()=>p.waitForFunction(()=>deck.buf&&!restoringList&&!$('splash')&&$('cards').children.length);
      const click=s=>phone?p.tap(s):p.click(s);
      const close=async()=>{await click('#dismiss');await p.waitForSelector('dialog',{state:'hidden'})};
      const visible=async(s,on=true)=>assert.equal(await p.isVisible(s),on,s);
      const fit=async name=>{
        const extra=await p.evaluate(()=>{
          const el=dialog.open?inner:document.documentElement;
          return Math.max(el.scrollWidth-el.clientWidth,dialog.open?dialog.scrollWidth-dialog.clientWidth:0);
        });
        assert.ok(extra<=1,name+' overflow '+extra);
      };
      await p.goto(url);await ready();
      const sizes=phone?[[320,690],[360,760],[412,915],[844,390],[390,844]]:
        [[821,630],[920,650],[1040,720],[1101,730],[1161,745],[1200,800],[1251,810],
          [1291,800],[1366,768],[1380,855],[1431,860],[1280,800]];
      for(const [width,height] of sizes){
        await p.setViewportSize({width,height});
        await p.waitForFunction(()=>!!$('open').closest('.overlay')===(innerWidth<=820));
        await fit('studio '+width);
        assert.ok(await p.evaluate(()=>[...document.querySelectorAll('header button,#studioTools button')].every(el=>{
          const r=el.getBoundingClientRect();
          return !el.offsetWidth||(r.left>=-1&&r.right<=innerWidth+1);
        })),'header or tools outside '+width);
      }
      assert.equal(await p.locator('#open').count(),1);
      await visible('#compareSound');await visible('#speed',!phone);
      const sound=await p.evaluate(()=>JSON.stringify(params));
      await click('#compareSound');assert.equal(await p.evaluate(()=>enabled),false);
      await click('#compareSound');assert.equal(await p.evaluate(()=>enabled),true);
      assert.equal(await p.evaluate(()=>JSON.stringify(params)),sound);
      if(phone)await click('#adjustSound');
      await visible('#speed');await visible('#echo',false);
      await click('#extraSound');await visible('#echo');
      await p.focus('#echo');await p.keyboard.press('ArrowRight');
      assert.equal(await p.evaluate(()=>params.echo),JSON.parse(sound).echo+1);
      await click(phone?'#soundUndo':'#undo');
      assert.equal(await p.evaluate(()=>params.echo),JSON.parse(sound).echo);
      if(phone)await click('#findTool');else await p.keyboard.press('Control+k');
      await p.fill('#toolQuery','fade');await click('[data-tool=trim]');
      await click('#clip15');assert.equal(await p.inputValue('#clipEnd'),'15');
      await click('#softEdges');assert.equal(await p.inputValue('#fadeOut'),'1');
      await click('#clipUndo');assert.equal(await p.inputValue('#fadeIn'),'0');
      await click('#clip30');await click('#panelMode');
      await visible('#clipStart');assert.equal(await p.inputValue('#clipEnd'),'30');
      await click('#panelMode');await click('#applyClip');
      await p.waitForFunction(()=>!dialog.open&&deck.length===30&&editSource.duration>30);
      await click('#editAudio');await click('#equalizerTab');
      await click('.eqQuick button:first-child');
      assert.equal(await p.evaluate(()=>params.eq[0]),-3);
      await click('#panelMode');await visible('#band0');
      assert.equal(await p.inputValue('#band7'),'2');
      await click('#eqDone');
      await click('#mixer29');
      await visible('#scroll26');await visible('#chain28',false);
      for(const [group,field] of [['panel25','c_level'],['chain28','edit28'],['mixer26','vol26'],['scroll26','import25']]){
        await click('[data-go="'+group+'"]');await visible('#'+field);await fit(group);
      }
      await close();
      await click('#findTool');await p.fill('#toolQuery','lyrics');await p.press('#toolQuery','Enter');
      await visible('#line25');await visible('#type25',false);
      await p.fill('#line25','Timing test');await click('#stamp25');
      assert.match(await p.inputValue('#subtitles25'),/Timing test/);
      await click('.panelTabs button:nth-child(3)');await visible('#scene25');
      await click('.panelTabs button:nth-child(4)');await visible('#layout28');
      await click('.panelTabs button:first-child');await click('#type25');
      await p.fill('#word25','Studio test');await fit('video');
      await click('#finishCreator');
      await click('#projectsTab');await click('#firstSave');await visible('#name26');await close();
      await click('#shelfTab');await click('#guestFile');await visible('#quickFormat');
      await click('[data-quick=mp4]');await visible('#template');await visible('#fps',false);
      await p.selectOption('#template','short');
      await click('#allFormats');await visible('#fps');assert.equal(await p.inputValue('#orientation'),'portrait');
      await click('#panelMode');await click('[data-quick=mp3]');await fit('export');
      assert.ok(await p.evaluate(()=>format==='mp3'&&!account));await close();
      await click('#studioTab');await click('#findTool');await p.fill('#toolQuery','sleep timer');
      await click('[data-tool=playback]');await visible('#sleep');await close();
      await click('#prefs');await click('#fullControls');await close();await p.reload();await ready();
      await visible('#compareSound',false);await visible('#echo');await visible('#adjustSound',false);
      await click('#editAudio');await visible('#layers');await close();
      await click('#prefs');await click('#fullControls');await close();
      await visible('#compareSound');await fit('mode switch');
      assert.deepEqual(errors,[]);
      console.log((phone?'Android':'Windows')+' guided Studio, finder, editor, projects, guest export and full controls passed');
    }finally{await p.close()}
  }
};
