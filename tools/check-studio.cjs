// Run in a fresh browser context served by check-ui.cjs. No native accounts or library.
module.exports = async function checkStudio(page, url) {
  await page.addInitScript(() => {
    window.introCheck = {strokes: 0, chime: false};
    document.addEventListener("animationstart", e => {
      if (e.animationName === "trace" && e.target.matches("#sig path")) introCheck.strokes++;
    });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(...args) {
      if (this.src.endsWith("/chime.mp3")) {
        this.addEventListener("timeupdate", () => {
          if (this.currentTime > .1) introCheck.chime = true;
        });
      }
      return play.apply(this, args);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('#splash') && !loading && art.length === 7 && beatMap);
  await page.evaluate(()=>$('user').click());
  await page.waitForTimeout(320);
  await page.screenshot({path:'signin.png'});
  await page.setViewportSize({width:393,height:850});
  await page.waitForTimeout(350);
  await page.screenshot({path:'signin-phone.png'});
  await page.evaluate(()=>dialog.close());
  await page.setViewportSize({width:1360,height:820});
  const summary = await page.evaluate(async () => {
    const check = (v, msg) => { if (!v) throw Error(msg); };
    check(introCheck.strokes === 4 && introCheck.chime, "Intro animation or sound playback");
    check(beatMap.hits.length > 10, "Demo beat map");
    const hit = beatMap.hits[2];
    check(beatMap.sample(hit/60).kick > .5, "Kick at detected beat");
    const scene = document.createElement("canvas");
    scene.width = 480; scene.height = 270;
    const c = scene.getContext("2d");
    for (let n=0; n<7; n++) {
      const img = new Image();
      img.src = art[n];
      await img.decode();
      const sample = (t, changes={}) => {
        scenery(c,480,270,t,beatMap.sample(hit/60),n,img,{...motionOptions(),...changes},true);
        return scene.toDataURL();
      };
      const base = sample(0);
      check(base !== sample(1), "Scene animation "+n);
      check(base !== sample(0,{dancer:false}), "Dancer "+n);
      check(base !== sample(0,{react:false}), "Reactive light "+n);
      check(base !== sample(0,{spectrum:false}), "Spectrum "+n);
      check(base !== sample(0,{particles:false}), "Particles "+n);
    }
    volume(0);
    check(await deck.parkStretch(), "Long-track playback buffer release");
    await deck.restoreStretch();
    deck.play();
    await new Promise(resolve=>setTimeout(resolve,900));
    check(deck.time>.1 && Math.max(...bins)>0,"Playback after restoring stretched buffers");
    deck.pause();
    $("soundsTab").click();
    check(document.querySelectorAll("[data-i]").length===28, "Preset count");
    for (let i=0;i<presets.length;i++){
      document.querySelector('[data-i="'+i+'"]').click();
      check(defs.every(([key])=>params[key]===presets[i].p[key]), "Selection "+i);
    }
    deck.pause();
    document.querySelector('[data-love="1"]').click();
    document.querySelector('[data-tag="Favorites"]').click();
    check(document.querySelectorAll("[data-i]").length===1, "Favorites");
    document.querySelector('[data-tag="All"]').click();
    $("query").value="nightcore"; $("query").dispatchEvent(new Event("input"));
    check(document.querySelectorAll("[data-i]").length===1 && document.querySelector('[data-i="1"]'), "Search");
    $("query").value=""; $("query").dispatchEvent(new Event("input"));
    document.querySelector('[data-tag="Chill"]').click();
    check(document.querySelectorAll("[data-i]").length===tags.filter(x=>x==="Chill").length, "Category");
    $("studioTab").click();
    const changes = {speed:1.22,pitch:-4.5,bass:8,treble:6,width:0,echo:30,reverb:55};
    for (const [k,n] of Object.entries(changes)){
      $(k).value=n; $(k).dispatchEvent(new Event("input")); $(k).dispatchEvent(new Event("change"));
      check(params[k]===n && deck.p[k]===n, "Slider "+k);
    }
    $("save").click(); $("newName").value="QA mix"; $("add").click();
    $("reset").click(); showMine(); document.querySelector("[data-pick]").click();
    check(defs.every(([k])=>params[k]===changes[k]), "Custom preset recall");
    showMine(); document.querySelector("[data-del]").click(); $("remove").click();dialog.close();
    check(!get("presets",[]).length, "Custom preset deletion");
    $("store").click();
    check(!$("render") && !$("auth") && !$("password") && !$("email") && !!$("discord") &&
      !!inner.querySelector(".emailPaused:disabled"), "Guest save gating and paused email");
    check(!$("conf") && !$("client"), "No user configuration on sign-in");
    dialog.close();
    // Keep all authorization in this disposable browser context. No real browser login.
    const idTag = document.querySelector('meta[name="discord-application-id"]');
    const expected = idTag.content, bridge = request;
    check(/^[1-9]\d{14,20}$/.test(expected), "Bundled Discord ID format");
    const attempts = [];
    let accept, decline;
    try {
      put("client","999999999999999999");
      request=(op,m)=>{
        if(op==="logout")return Promise.resolve();
        if(op==="list")return Promise.resolve([]);
        attempts.push({op,...m});
        return new Promise((resolve,reject)=>{accept=resolve;decline=reject});
      };
      for(const invalid of ["", "invalid"]){
        idTag.content=invalid;
        $("user").click();$("discord").click();
        check($("discord").disabled && !attempts.length && !$("conf") && !$("client"), "Unconfigured build");
        dialog.close();
      }
      idTag.content=expected;
      $("user").click();$("agreeLogin").click();$("discord").click();$("discord").click();
      check(attempts.length===1 && $("discord").disabled, "Only one authorization request");
      dialog.close();$("user").click();$("discord").click();
      check(attempts.length===1 && $("discord").disabled, "Reopen pending authorization");
      decline(Error("Sign-in canceled"));
      await Promise.resolve();
      check(!$("discord").disabled && $("authError").textContent.includes("canceled"), "Retry after cancellation");
      $("discord").click();accept({name:"QA"});await Promise.resolve();
      check(account?.name==="QA" && !dialog.open, "Discord success");
      $("user").click();
      check($("signOut") && !$("conf") && !$("client"), "No user configuration in profile");
      $("signOut").click();await Promise.resolve();
      check(!account, "Discord logout");
      $("shelfTab").click();$("agreeShelf").click();$("libraryLogin").click();
      check(attempts.length===3 && attempts.every(a=>a.op==="discord" && a.client===expected),
        "Account, retry and Library use one packaged public ID without setup");
      decline(Error("Sign-in canceled"));await Promise.resolve();
      dialog.close();
    } finally {
      request=bridge;idTag.content=expected;localStorage.removeItem("drift.client");
    }
    $("shelfTab").click();
    check(!!$("libraryLogin") && !$("create"), "No email registration from Library");
    $("join").click();check(!!$("discord") && !$("auth"), "Discord sign-in from Library");
    dialog.close();$("studioTab").click();
    $("export").click();
    const available=[...inner.querySelectorAll("[data-kind]")].map(el=>el.dataset.kind).sort();
    check(available.join(',')==="flac,m4a,mp3,mp4,wav,webm","Guest export formats");
    dialog.close();
    const audio = new AudioBuffer({length:44100,numberOfChannels:2,sampleRate:44100});
    for(let side=0;side<2;side++) {
      const channel=audio.getChannelData(side);
      for(let i=0;i<35000;i++){
        channel[i]=.15*Math.sin(2*Math.PI*i*(side?690:440)/44100)+.05*Math.sin(2*Math.PI*i*90/44100)+.05*Math.sin(2*Math.PI*i*8000/44100);
      }
    }
    const render = p=>renderMix(audio,{...neutral,...p},()=>{});
    const ref=await render({});
    const edit={start:.1,end:.9,fadeIn:.04,fadeOut:.05,cuts:[[.25,.35],[.46,.56]]};
    const trimmed=editedBuffer(audio,edit);
    check(trimmed.length===26460 && trimmed.numberOfChannels===2,"Trimmed stereo duration");
    for(let ch=0;ch<2;ch++){
      const out=trimmed.getChannelData(ch),input=audio.getChannelData(ch);
      check(out[0]===0&&out[out.length-1]===0&&out[8820]===input[17640]&&out[15000]===input[28230],"Source offsets and fades");
    }
    for(const bad of [{fadeIn:.58},{end:1.2},{cuts:[[.2,.4],[.3,.5]]}]){
      let rejected=false;
      try{editedBuffer(audio,{...edit,...bad})}catch{rejected=true}
      check(rejected,"Invalid trim accepted");
    }
    const extended={eq:[0,0,0,0,-8,0,0,0,0,0],warmth:37,muffle:65};
    const file={type:'DriftPreset',version:1,name:'QA',p:{...neutral,...extended,ignored:'discard'}};
    const restored=presetFile(JSON.stringify(file));
    check(!('ignored' in restored.p)&&restored.p.eq[4]===-8&&restored.p.warmth===37,"Preset round trip");
    for(const bad of [{speed:10},{eq:[1]},{warmth:-5},{width:"0"}]){
      let rejected=false;
      try{presetFile(JSON.stringify({...file,p:{...file.p,...bad}}))}catch{rejected=true}
      check(rejected,"Unsafe preset accepted");
    }
    for (const [key,val] of Object.entries({...changes,...extended})) {
      const output = await render({[key]:val});
      check(Math.abs(output.duration-(key==="speed"?1/val:["echo","reverb"].includes(key)?4:1))<.001,"Render duration "+key);
      let d=0;
      for(let i=5000;i<24000;i++) d+=Math.abs(ref.getChannelData(0)[i]-output.getChannelData(0)[i]);
      check(d>1 && Number.isFinite(d), "Effect output "+key);
      if(key==="width")check(output.getChannelData(0).every((v,i)=>v===output.getChannelData(1)[i]), "Mono width");
    }
    const transport=request, originalEncoder=window.VideoEncoder;
    const chunkSizes=[], jpeg=[];
    try{
      request=async(op,m)=>{
        const raw=atob(m.data);
        if(op==="pcm")chunkSizes.push(raw.length);
        if(op==="frame" && m.codec==="mjpeg")jpeg.push(raw.startsWith("\xff\xd8"));
      };
      const silence=new AudioBuffer({length:65537,numberOfChannels:2,sampleRate:44100});
      await sendPCM(silence,data=>sendMedia("pcm",data),()=>{});
      check(chunkSizes.join(",")==="262144,4","PCM block boundaries on encoded fallback");
      window.VideoEncoder=undefined;
      await renderVideo(beatMap,.1,180,()=>{},()=>{});
      check(jpeg.length===3 && jpeg.every(Boolean),"JPEG fallback");
      let size;
      request=async(op,m)=>{
        const img=new Image();
        img.src='data:image/jpeg;base64,'+m.data;
        await img.decode();size=[img.width,img.height].join('x');
      };
      for(const [dim,portrait,expected] of [[720,true,"720x1280"],[1440,true,"1440x2560"],[2160,false,"3840x2160"]]){
        await renderVideo(beatMap,.025,dim,()=>{},()=>{},portrait);
        check(size===expected,"Rendered dimensions "+expected);
      }
    }finally{
      request=transport;
      window.VideoEncoder=originalEncoder;
    }
    return {intro:introCheck, beats:beatMap.hits.length, scenes:art.length, presets:presets.length, effects:defs.length+3, jpegFrames:jpeg.length, highResolution:true, edits:true};
  });
  console.log('Studio checks passed', summary);
  await page.reload();
  await page.waitForFunction(() => !loading && !!beatMap && !$('splash'));
  if (!await page.evaluate(()=>hearts.includes(1) && saved.length===0)) throw Error("Preset persistence");
};
