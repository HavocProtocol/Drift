"use strict";
// Time is in source seconds until it reaches the transport or export display.
const neutral = { speed: 1, pitch: 0, reverb: 0, echo: 0, bass: 0, treble: 0, width: 100 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const SR = 44100;
const gain = (ctx, value = 1) => new GainNode(ctx, { gain: value });
function glide(ctx, param, x, instant = false) {
  if (instant) {
    param.value = x;
    return;
  }
  param.setTargetAtTime(x, ctx.currentTime, 0.017);
}
let roomImpulse;
function impulse(ctx) {
  if (roomImpulse?.sampleRate === ctx.sampleRate) return roomImpulse;
  const n = Math.floor(ctx.sampleRate * 3.1),
    ir = ctx.createBuffer(2, n, ctx.sampleRate);
  let seed = 123;
  for (let c = 0; c < 2; c++) {
    let a = ir.getChannelData(c),
      z = 0;
    for (let i = 740; i < n; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      z = z * 0.52 + (seed / 2147483648 - 1) * 0.48;
      a[i] = z * Math.pow(1 - i / n, 4.5) * Math.min(1, (i - 740) / 220);
    }
  }
  roomImpulse = ir;
  return ir;
}
function rack(ctx, p) {
  const input = gain(ctx),
    out = gain(ctx);
  const low = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 155 });
  const high = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 4800 });
  const split = ctx.createChannelSplitter(2),
    merge = ctx.createChannelMerger(2);
  input.connect(low).connect(high);
  // Bypass flat bands entirely. Both live playback and offline export use this rack.
  const eq=[],tone=new BiquadFilterNode(ctx,{type:'lowpass',frequency:20000,Q:-3});
  const shaper=new WaveShaperNode(ctx);
  const compressor=new DynamicsCompressorNode(ctx,{ratio:4,knee:9,attack:.008,release:.16});
  const crush=new WaveShaperNode(ctx),limitPeak=new WaveShaperNode(ctx);
  const chorusDelay=new DelayNode(ctx,{delayTime:.018,maxDelayTime:.06}),mix=gain(ctx),blend=gain(ctx),depth=gain(ctx,.003);
  let mod=null;
  function stopMod(){if(mod){mod.stop();mod.disconnect();mod=null;depth.disconnect()}}
  function curve(node,amount,fn){
    if(!amount||node.amount===amount)return;
    node.amount=amount;node.curve=Float32Array.from({length:4097},(_,i)=>fn(i/2048-1));
  }
  let topology='';
  function extras(v,instant){
    const bands=v.eq||[];
    const activeBands=bands.map((n,i)=>n?i:-1).filter(i=>i>=0&&i<10);
    const shape=activeBands.join(',')+'|'+!!v.warmth+'|'+!!v.muffle+'|'+[v.compressor,v.distortion,v.chorus,v.limiter].map(Boolean).join();
    const rebuild=shape!==topology;
    if(rebuild){
      topology=shape;
      [high,...eq.filter(Boolean),tone,shaper,compressor,crush,limitPeak,chorusDelay,mix,blend,master].forEach(n=>n.disconnect());
      let node=high;
      for(const i of activeBands){
        eq[i]??=new BiquadFilterNode(ctx,{type:'peaking',frequency:[31,63,125,250,500,1000,2000,4000,8000,16000][i],Q:1.4});
        node=node.connect(eq[i]);
      }
      if(v.warmth)node=node.connect(shaper);
      if(v.muffle)node=node.connect(tone);
      if(v.compressor)node=node.connect(compressor);
      if(v.distortion)node=node.connect(crush);
      if(v.chorus){
        if(!mod){
          mod=new OscillatorNode(ctx,{frequency:.72});mod.connect(depth).connect(chorusDelay.delayTime);mod.start();
        }
        node.connect(chorusDelay).connect(mix).connect(blend);
        node.connect(blend);node=blend;
      }else stopMod();
      node.connect(split);
      if(v.limiter)master.connect(limitPeak).connect(out);
      else master.connect(out);
    }
    if(v.chorus){
      glide(ctx,mix.gain,v.chorus/160,instant||rebuild);
      glide(ctx,blend.gain,1/(1+v.chorus/160),instant||rebuild);
    }
    if(v.compressor)glide(ctx,compressor.threshold,-v.compressor*.45,instant||rebuild);
    const ceiling=10**(-v.limiter*.012);
    curve(limitPeak,v.limiter,x=>clamp(x,-ceiling,ceiling));
    const drive=1+v.distortion*.28;
    curve(crush,v.distortion,x=>Math.atan(x*drive)/Math.atan(drive));
    for(const i of activeBands)glide(ctx,eq[i].gain,bands[i],instant||rebuild);
    if(v.muffle)glide(ctx,tone.frequency,19000*Math.pow(0.04,v.muffle/100),instant||rebuild);
    if(v.warmth&&shaper.intensity!==v.warmth){
      const drive=0.25+v.warmth*0.04;
      shaper.curve=Float32Array.from({length:2049},(_,i)=>Math.tanh(drive*(i/1024-1))/Math.tanh(drive));
      shaper.intensity=v.warmth;
    }
  }
  const mid = [],
    side = [];
  for (let c = 0; c < 2; c++) {
    mid[c] = gain(ctx);
    side[c] = gain(ctx);
    split.connect(mid[c], c);
    mid[c].connect(merge, 0, c);
    split.connect(side[c], c);
    side[c].connect(merge, 0, 1 - c);
  }
  const room = new ConvolverNode(ctx, { buffer: impulse(ctx), normalize: true });
  const dry = gain(ctx),
    wet = gain(ctx),
    echo = gain(ctx),
    feedback = gain(ctx, 0.36);
  const delay = new DelayNode(ctx, { delayTime: 0.327, maxDelayTime: 1 });
  const damp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 5200 });
  const master=gain(ctx);
  merge.connect(dry).connect(master);
  merge.connect(room).connect(wet).connect(master);
  merge.connect(delay).connect(damp).connect(echo).connect(master);
  damp.connect(feedback).connect(delay);
  const update = (v, immediate = false) => {
    const set = (x, y) => glide(ctx, x, y, immediate);
    set(low.gain, v.bass);
    set(high.gain, v.treble);
    for (let i = 0; i < 2; i++) {
      set(mid[i].gain, (1 + v.width / 100) / 2);
      set(side[i].gain, (1 - v.width / 100) / 2);
    }
    set(dry.gain, 1 - 0.005 * v.reverb - 0.001 * v.echo);
    set(wet.gain, 0.013 * v.reverb);
    set(echo.gain, 0.007 * v.echo);
    extras(v,immediate);
    set(master.gain, Math.pow(10, (-Math.max(0, v.bass, v.treble,...(v.eq||[])) * 0.55) / 20));
  };
  update(p, true);
  return {
    input,
    out,
    update,
    dispose() {
      stopMod();
      [master,compressor,crush,limitPeak,chorusDelay,mix,blend,input, high, ...eq.filter(Boolean),tone,shaper,merge,room,feedback,delay,out].forEach((n) => n.disconnect());
    },
  };
}
async function makeStretch(ctx, buf) {
  let node = await SignalsmithStretch(ctx, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  if(buf)await feedStretch(node,buf);
  return node;
}
async function feedStretch(node,buf) {
  const channels = Array.from({ length: Math.min(buf.numberOfChannels, 2) }, (_, i) =>
    buf.getChannelData(i).slice(),
  );
  return node.addBuffers(
    channels,
    channels.map((c) => c.buffer),
  );
}
const plain = (p) => p.pitch === 0 && p.speed === 1;
class Deck {
  constructor(parent) {
    this.ctx = parent?.ctx || new AudioContext({ sampleRate: SR, latencyHint: "playback" });
    this.meter = parent?.meter || new AnalyserNode(this.ctx, { fftSize: 2048, smoothingTimeConstant: 0.79 });
    this.monitor = parent?.monitor || gain(this.ctx, 0.75);
    if(!parent)this.meter.connect(this.monitor).connect(this.ctx.destination);
    this.playing = false;
    this.loop = false;
    this.at = 0;
    this.p = neutral;
  }
  get length() {
    return this.buf?.duration || 0;
  }
  get time() {
    const raw = this.at + (this.playing ? (this.ctx.currentTime - this.start) * this.p.speed : 0);
    return this.loop && this.length ? raw % this.length : clamp(raw, 0, this.length);
  }
  async load(buf) {
    this.pause();
    this.at = 0;
    if (this.stretch) {
      if(this.hasStretchAudio)await this.stretch.dropBuffers();
      this.stretch.disconnect();
      this.stretch.port.close();
    }
    this.buf = buf;
    // Plain playback uses AudioBufferSourceNode directly. Avoid another full
    // stereo copy in the worklet until a speed or pitch change actually needs it.
    this.hasStretchAudio=!plain(this.p);
    this.stretch = await makeStretch(this.ctx, this.hasStretchAudio?buf:null);
    impulse(this.ctx);
  }
  // Long mixes otherwise retain a full second copy of both input channels in
  // the idle playback worklet while the offline worklet is also rendering.
  async parkStretch() {
    if (this.playing || !this.stretch || !this.hasStretchAudio || this.length < 30) return false;
    await this.stretch.dropBuffers();
    this.hasStretchAudio=false;
    return true;
  }
  async restoreStretch() {
    if(plain(this.p)||this.hasStretchAudio)return;
    await feedStretch(this.stretch, this.buf);
    this.hasStretchAudio=true;
  }
  patch() {
    const r = (this.rack = rack(this.ctx, this.p));
    this.fader = gain(this.ctx, 0);
    r.out.connect(this.fader).connect(this.meter);
    glide(this.ctx, this.fader.gain, 1);
  }
  startNode() {
    if (plain(this.p)) {
      this.raw = new AudioBufferSourceNode(this.ctx, { buffer: this.buf, loop: this.loop });
      this.raw.connect(this.rack.input);
      this.raw.start(this.start, this.at);
    } else {
      if(!this.hasStretchAudio){
        // addBuffers and schedule use the same FIFO MessagePort. Send the
        // samples first, even when a slider changes during a playing song.
        const node=this.stretch;
        this.hasStretchAudio=true;
        feedStretch(node,this.buf).catch(err=>{
          if(this.stretch!==node)return;
          this.hasStretchAudio=false;
          this.pause();transport();fail(err);
        });
      }
      this.stretch.connect(this.rack.input);
      this.move();
    }
  }
  move() {
    this.stretch.schedule({
      active: true, output: this.start,
      rate: this.p.speed,
      semitones: this.p.pitch,
      input: this.at,
      loopStart: 0,
      loopEnd: this.loop ? this.length : 0,
    });
  }
  stopNode() {
    if (this.raw) {
      this.raw.stop();
      this.raw.disconnect();
      this.raw = null;
    } else if (this.stretch) {
      this.stretch.stop();
      this.stretch.disconnect();
    }
  }
  play(when=this.ctx.currentTime) {
    if (this.playing || !this.buf || !this.stretch) return;
    this.ctx.resume();
    if (this.at >= this.length - 0.005) this.at = 0;
    this.start = when;
    this.playing = true;
    this.patch();
    this.startNode();
  }
  pause() {
    if (!this.playing) return;
    this.at = this.time;
    if(this===deck)cancelNext();
    this.playing = false;
    this.stopNode();
    let f = this.fader,
      r = this.rack;
    glide(this.ctx, f.gain, 0);
    setTimeout(() => {
      f.disconnect();
      r.dispose();
    }, 125);
  }
  seek(t) {
    if(this===deck)cancelNext();
    this.at = clamp(t, 0, this.length);
    this.start = this.ctx.currentTime;
    if (this.playing) {
      if (this.raw) {
        this.stopNode();
        this.startNode();
      } else this.move();
    }
  }
  set(p,smooth=false) {
    clearTimeout(this.ramp);
    if(this.playing&&smooth&&(p.pitch!==this.p.pitch||p.speed!==this.p.speed)){
      const from=this.p,to={...p},start=performance.now();
      const ramp=()=>{
        const t=this.playing?Math.min(1,(performance.now()-start)/110):1;
        if(t>=1)return this.set(to);
        this.set({...to,pitch:from.pitch+(to.pitch-from.pitch)*t,speed:from.speed+(to.speed-from.speed)*t});
        this.ramp=setTimeout(ramp,16);
      };
      return ramp();
    }
    if(this.playing&&this===deck)cancelNext();
    const change = p.pitch !== this.p.pitch || p.speed !== this.p.speed;
    this.at = this.time;
    this.start = this.ctx.currentTime;
    this.p = { ...p };
    if (!this.playing) return;
    this.rack.update(p);
    if (change) {
      if (plain(p) || this.raw) {
        this.stopNode();
        this.startNode();
      } else this.move();
    }
  }
  repeat(on) {
    this.at = this.time;
    this.start = this.ctx.currentTime;
    this.loop = on;
    if (this.raw) this.raw.loop = on;
    else if (this.playing) this.move();
  }
  volume(v) {
    glide(this.ctx, this.monitor.gain, v);
  }
}
function renderLength(buf, p) {
  return buf.duration / p.speed + (p.reverb || p.echo ? 3 : 0);
}
async function renderMix(buf, p, progress) {
  const total = renderLength(buf, p),
    ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  const r = rack(ctx, p);
  r.out.connect(ctx.destination);
  let src;
  if (plain(p)) {
    src = new AudioBufferSourceNode(ctx, { buffer: buf });
    src.connect(r.input);
    src.start();
  } else {
    src = await makeStretch(ctx, buf);
    src.connect(r.input);
    await src.schedule({ active: true, rate: p.speed, semitones: p.pitch, output: 0, input: 0 });
  }
  const poll = setInterval(() => progress(ctx.currentTime / total), 110);
  try {
    return await ctx.startRendering();
  } finally {
    clearInterval(poll);
    src.disconnect();
    r.dispose();
    if (src.port) src.port.close();
  }
}
// Headroom is applied only if the render would clip. Transfer short chunks with back-pressure.
async function sendPCM(buf, send, progress) {
  let l = buf.getChannelData(0),
    r = buf.getChannelData(1),
    peak = 1;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const s = 32767 / peak,
    frames = 65536,
    a = new Int16Array(frames * 2);
  for (let i = 0; i < l.length; i += frames) {
    const n = Math.min(frames, l.length - i);
    for (let j = 0; j < n; j++) {
      a[j * 2] = Math.round(l[i + j] * s);
      a[j * 2 + 1] = Math.round(r[i + j] * s);
    }
    await send(new Uint8Array(a.buffer,0,n*4));
    progress((i + n) / l.length);
  }
}
