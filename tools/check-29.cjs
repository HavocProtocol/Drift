const assert=require('node:assert/strict'),path=require('node:path');
module.exports=async(browser,url)=>{
  if(process.argv.includes('--projects29'))return require('./check-projects29.cjs').browser(browser,url);
  const before=process.argv.includes('--before');
  for(const [width,height] of [[390,844],[1280,800],[320,690],[360,760],[1024,640],[920,650]]){
    const mobile=width<700;
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(phone=>{
      localStorage.setItem('drift.reduced','true');
      if(phone)window.DriftHost={send:raw=>{
        const m=JSON.parse(raw),value=m.op==='list'?[]:null;
        if(m.id)queueMicrotask(()=>window.deliver({id:m.id,value}));
      }};
    },mobile);
    await page.goto(url);
    await page.waitForFunction(()=>deck.buf&&!restoringList&&!$('splash'));
    if(!mobile&&!before)await page.evaluate(()=>document.body.classList.add('desktop'));
    const shot=async name=>page.screenshot({path:path.join(__dirname,'../bin/'+(before?'before':'after')+'29-'+width+'-'+name+'.png')});
    await shot('01-player');
    const fit=async label=>{
      const overflow=await page.evaluate(()=>{
        const el=dialog.open?dialog:document.documentElement;
        return el.scrollWidth-el.clientWidth;
      });
      assert.ok(overflow<=1,width+' '+label+' overflow '+overflow);
    };
    if(!before)await fit('studio');
    const close=()=>page.evaluate(()=>new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(),{once:true});dialog.close()}));
    if(mobile){
      for(const [target,name] of [['prefs','02-settings'],['editAudio','03-editor'],['export','04-export']]){
        await page.click('#'+target);await page.waitForSelector('dialog[open]');await shot(name);
        if(!before){
          await fit(target);
          if(target==='prefs'){
            await page.locator('#jump29 button').last().click();
            await page.waitForFunction(()=>dialog.scrollTop>100);
            assert.ok(await page.evaluate(()=>$('dismiss').getBoundingClientRect().top>=0));
          }
          if(target==='editAudio'){
            await page.focus('#clipWave');await page.keyboard.press('ArrowRight');
            assert.equal(await page.inputValue('#clipStart'),'0.001');
            await page.click('#clipUndo');
            assert.equal(Number(await page.inputValue('#clipStart')),0);
            await page.click('#zoomIn');
            assert.equal(await page.inputValue('#clipZoom'),'2');
          }
        }
        await close();
      }
    }
    if(!before){
      for(const id of ['mixer29','movie29']){
        await page.click('#'+id);await page.waitForSelector('dialog[open]');
        if(width===390||width===1280)await shot('06-'+id);
        await fit(id);
        if(id==='mixer29'&&width===390){
          await page.click('[data-go="chain28"]');await page.click('#dynamics29 summary');
          await page.click('#autoDuck29');assert.equal(await page.inputValue('#depth29'),'9');
          await fit('effects');await shot('07-sidechain');
        }
        await close();
      }
      if(mobile){
        await page.click('#adjustSound');
        await page.click('#extraSound');
        await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
        await page.waitForSelector('#compact29:visible',{timeout:3500});
        await page.click('#toggle29');await page.waitForFunction(()=>deck.playing);
        await page.click('#toggle29');await page.waitForFunction(()=>!deck.playing);
        await page.click('#return29');await page.waitForFunction(()=>scrollY<5);
      }
      if(width===390){
        await page.evaluate(async()=>{
          const check=(truth,msg)=>{if(!truth)throw Error(msg)};
          const buf=n=>new AudioBuffer({sampleRate:SR,length:n,numberOfChannels:2});
          const test=buf(4096),back=buf(4096);
          for(let ch=0;ch<2;ch++){
            const v=test.getChannelData(ch);
            for(let i=0;i<v.length;i++)v[i]=.4*Math.sin(i*2*Math.PI*445/SR);
            back.copyToChannel(v,ch);
          }
          const ref=test.getChannelData(0).slice(),hz=audio29.detect(ref,ref,2048);
          check(Math.abs(hz-445)<1&&audio29.correction(hz,0,0,100)<-.1,'pitch detection');
          check(!audio29.detect([],[],1024),'silent pitch gate');
          const env=audio29.dynamics({depth29:12},[0,1,1,1,1,0,0]);
          check(env[0]===1&&env[4]<.4&&env[6]>env[4],'duck attack/release');
          await audio29.separate(test,false);await audio29.separate(back,true);
          const voice=test.getChannelData(0),rest=back.getChannelData(0);
          check(ref.every((x,i)=>Math.abs(x-voice[i]-rest[i])<1e-6)&&voice.some(v=>v>.2),'complementary stems');
          const tone=buf(SR),key=buf(SR);
          const signal=Float32Array.from({length:SR},(_,i)=>.4*Math.sin(i*2*Math.PI*445/SR));
          tone.copyToChannel(signal,0);tone.copyToChannel(signal,1);key.copyToChannel(signal,1);
          const clip=clip25(0,tone,0),trigger=clip25(1,key,1);
          const render=async opts=>(await bounce25([{...clip,...opts},trigger],[tone,key],mixer26(),0)).getChannelData(0);
          const peak=v=>v.slice(10000,20000).reduce((m,x)=>Math.max(m,Math.abs(x)),0);
          const base=peak(await render({}));
          check(base>.3&&peak(await render({depth29:12}))<base*.5,'right-channel sidechain');
          check(Math.abs(peak(await render({depth29:12,key29:3}))-base)<.01,'silent key');
          const tuned=await render({tune29:100});
          check(Math.abs(audio29.detect(tuned,tuned,24000)-440)<2,'pitch render');
          const fx=await render({trem29:54,bits29:6,isolate28:3});
          check(peak(fx)>.1&&fx.every(Number.isFinite)&&signal.every((x,i)=>x===tone.getChannelData(0)[i]),'effects and source integrity');
          const r=recording29,noop=()=>{};
          const get=async(t,s)=>{
            const count=SR*Math.min(30,60.25-s),skip=s?SR:0;
            const b=buf(count+skip);
            for(let ch=0;ch<2;ch++)b.getChannelData(ch).fill(.5,skip);
            return {buf:b,count,skip};
          };
          const info=await r.scan({},noop,noop,get);
          const parts=r.trim([[0,info.frames]],29*SR,31*SR,true);
          check(info.frames===60.25*SR&&r.size(parts)===58.25*SR,'window duration');
          let written=0;
          await r.process({},info,parts,SR,noop,(b,start,total)=>{
            const v=b.getChannelData(0);check(start===written,'window gaps');
            const expected=i=>Math.fround(.5*Math.min(1,i/SR,(total-1-i)/SR));
            check(v[0]===expected(start)&&v.at(-1)===expected(start+b.length-1),'window fades');
            written+=b.length;
          },get);
          check(written===r.size(parts),'cut count');
          r.editor({name:'Test recording'},info);
          $('from29').value=29;$('to29').value=31;$('to29').onchange();$('cut29').click();
          check(!$('undo29').disabled,'cut UI');$('undo29').click();check($('undo29').disabled,'undo UI');
        });
        await fit('recording');await shot('05-recording');await close();
      }
    }
    if(!before&&width===1280){
      await page.setViewportSize({width:396,height:132});
      await page.evaluate(()=>setMini(true));
      await page.waitForFunction(()=>mini&&dust?.w===396&&$('restore').offsetWidth);
      const result=await page.evaluate(()=>{
        const el=document.createElement('canvas');el.width=396;el.height=132;
        const c=el.getContext('2d'),left=$('fwd').getBoundingClientRect().right,right=$('meter').getBoundingClientRect().left;
        const check=style=>{
          c.clearRect(0,0,396,132);
          dance(c,396,132,0,still,false,style,motionOptions().mini);
          const pixels=c.getImageData(0,0,396,132).data;
          let min=396,max=0;
          for(let i=3;i<pixels.length;i+=4)if(pixels[i]){const x=(i>>2)%396;min=Math.min(x,min);max=Math.max(max,x)}
          return {min,max};
        };
        return {left,right,cat:check({}),custom:check({placed:true,dx:20,dy:90})};
      });
      const {left,right,cat,custom}=result;
      assert.ok(left<cat.min&&cat.min<cat.max&&cat.max<right,JSON.stringify(result));
      assert.ok(custom.max<left&&custom.max>custom.min);
      await shot('08-mini');
    }
    assert.deepEqual(errors,[]);
    console.log('Captured studio',width);await page.close();
  }
  if(!before){
    await require('./check-guided.cjs')(browser,url);
    await require('./check-video29.cjs')(browser,url);
    await require('./check-projects29.cjs').browser(browser,url);
  }
};
