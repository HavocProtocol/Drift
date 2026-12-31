"use strict";
const $ = (id) => document.getElementById(id);
const icon = (name, size = 18) =>
  '<svg class="' +
  name +
  'icon" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  ICONS[name] +
  "</svg>";
function icons(parent = document) {
  for (const it of parent.querySelectorAll("[data-icon]")) {
    it.insertAdjacentHTML("afterbegin", icon(it.dataset.icon));
    if (it.title) it.setAttribute("aria-label", it.title);
  }
}
icons();
const h = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const time = (t) => {
  const s = Math.floor(t + 0.001);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const mobile=!!window.DriftHost;
function controlHint(el,label,shortcut=""){
  el.title=label+(mobile?"":shortcut);
  el.setAttribute("aria-label",el.title);
}
if(mobile){
  for(const el of document.querySelectorAll("button[title]")){
    if(/\s\([^()]+\)$/.test(el.title))controlHint(el,el.title.replace(/\s\([^()]+\)$/,""));
  }
  controlHint($("prefs"),"Settings and phone controls");
}
const native = mobile?{postMessage:m=>window.DriftHost.send(JSON.stringify(m)),addEventListener:(name,cb)=>window.deliver=m=>cb({data:m})}:window.chrome?.webview,
  calls = new Map();
let serial = 0;
function request(op, fields = {}, extras) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    calls.set(id, { resolve, reject });
    if (extras) native.postMessageWithAdditionalObjects({ id, op, ...fields }, extras);
    else native.postMessage({ id, op, ...fields });
  });
}
function post(op) {
  native?.postMessage({ op, id: 0 });
}
// Sequential writes let the host reuse the same shared memory without racing the encoder.
let mediaBytes = null;
if (native && !mobile && typeof native.releaseBuffer === "function") {
  native.addEventListener("sharedbufferreceived", event => {
    if (event.additionalData?.purpose !== "drift-export") return;
    if (mediaBytes) native.releaseBuffer(mediaBytes.buffer);
    mediaBytes = new Uint8Array(event.getBuffer());
  });
}
function sendMedia(op, bytes, codec) {
  if (mediaBytes && bytes.byteLength <= mediaBytes.byteLength) {
    mediaBytes.set(bytes);
    return request(op, { byteCount:bytes.byteLength, codec });
  }
  return request(op, { data:binary64(bytes), codec });
}
if (native) {
  document.body.classList.add(mobile?"android":"desktop");
  native.addEventListener("message", ({ data: m }) => {
    if(m.command){
      if(m.command==='transfer')window.driftProgress?.(m.upload,m.done,m.length);
      if(m.command==='background'&&account&&!account.busy)queueHome();
      if(m.command==='mini')setMini(m.enabled);if(m.command==='toggle'&&!locked)$("play").click();if(m.command==='refresh'){if(m.received)queueHome();if(m.paired&&hub&&hub.pin){hub.pin=null;if($('hubInfo'))pair()}if(viewName==='shelf'&&account)showShelf(true);}return}
    if (m.progress !== undefined) {
      report("Encoding video", 93 + 6 * m.progress);
      return;
    }
    if (m.maximized !== undefined) {
      $("max").innerHTML = icon(m.maximized ? "copy" : "square");
      $("max").title = m.maximized ? "Restore" : "Maximize";
      return;
    }
    let cb = calls.get(m.id);
    if (!cb) return;
    calls.delete(m.id);
    if (m.error) cb.reject(new Error(m.error));
    else cb.resolve(m.value);
  });
  for (const k of ["min", "max", "close"]) $(k).onclick = () => post(k);
}
function get(k, fallback) {
  try {
    return JSON.parse(localStorage.getItem("drift." + k)) ?? fallback;
  } catch {
    return fallback;
  }
}
function put(k, v) {
  localStorage.setItem("drift." + k, JSON.stringify(v));
  window.driftPreferenceChanged?.(k);
}
let toastTimer;
function toast(msg, ms = 2600) {
  clearTimeout(toastTimer);
  $("toast").textContent = msg;
  $("toast").classList.add("show");
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), ms);
}
const dialog = $("dialog"),
  inner = $("inner");
// The shared dialog dispatches close asynchronously. An old close must not
// tear down the editor which has just taken its place.
function onPanelClose(panel,cleanup){
  function close(){
    if(dialog.open&&panel.isConnected)return;
    dialog.removeEventListener('close',close);
    cleanup();
  }
  dialog.addEventListener('close',close);
}
let locked = false;
function popup(title, code) {
  dialog.classList.remove("creatorWide");
  inner.classList.remove("simplePanel");
  delete inner.dataset.panel;
  inner.innerHTML =
    '<h2 id="popupTitle">' +
    h(title) +
    '<button id="dismiss" class="iconbtn" aria-label="Close">' +
    icon("x") +
    "</button></h2>" +
    code;
  $("dismiss").onclick = () => dialog.close();
  dialog.setAttribute('aria-labelledby','popupTitle');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  const heading=$("popupTitle");
  queueMicrotask(()=>{if(dialog.open&&heading.isConnected)window.guidedPanels?.mount(title)});
}
dialog.oncancel = (e) => {
  if (locked||arrangementBusy) e.preventDefault();
};
dialog.onclick = (e) => {
  if (e.target === dialog && !locked && !arrangementBusy) dialog.close();
};
function fail(err) {
  const msg = err?.message || String(err);
  console.error(msg);
  locked = false;
  popup(
    "Something went wrong",
    "<p>" + h(msg) + '</p><button class="secondary full" id="ok">Close</button>',
  );
  $("ok").onclick = () => dialog.close();
}
window.addEventListener("unhandledrejection", (e) => fail(e.reason));
const deck = new Deck();
const presets = [
  ["Slowed + Reverb", 0.84, -3, 38, 10, 2, -1, 120],
  ["Nightcore", 1.24, 4, 12, 0, 1, 3, 115],
  ["Vaporwave", 0.78, -4.5, 50, 28, 3, -4, 135],
  ["Lo-fi", 0.91, -1, 19, 9, 3, -9, 80],
  ["Bass Boost", 1, 0, 4, 0, 9, 1, 100],
  ["Dreamscape", 0.95, 1.5, 68, 35, 0, 2, 155],
  ["Tape Dust",.96,-.7,10,8,2,-8,65],
  ["Daycore",.72,-5,20,0,3,-2,110],
  ["Jetstream",1.45,6.2,8,4,3,4,128],
  ["Cathedral",.94,0,83,23,-2,1,145],
  ["Night Bus",.88,-2,26,16,4,-5,76],
  ["Sugar Rush",1.16,7,17,9,-1,5,130],
  ["Submarine",.62,-7,45,21,6,-10,104],
  ["Crystal Air",1,0,22,0,-3,6,146],
  ["Bounce House",1.09,0,8,6,6,2,108],
  ["Moonwalk",.82,3,35,23,1,4,128],
  ["Broken Radio",1.01,1,7,25,-11,-8,12],
  ["Ultra Slowed",.54,-8,48,18,3,-3,140],
  ["Double Vision",1,-.2,26,65,1,1,183],
  ["City Pop",1.08,1.2,16,4,2,3,115],
  ["Soft Focus",.93,0,15,5,1,-4,110],
  ["High Gravity",.97,-3,6,0,11,-3,75],
  ["Sunrise",1.13,2,32,16,-1,2,158],
  ["Zero Gravity",.65,5,77,38,-2,1,190],
  ["Velvet Drive",.92,-1,14,5,2,1,116,28,0],
  ["Afterglow",1.03,2,42,17,0,3,149,16,12],
  ["Window Seat",.83,-2,20,8,1,-1,79,18,61],
  ["Copper Tape",1,0,4,2,1,2,91,45,26],
].map(([name, speed, pitch, reverb, echo, bass, treble, width, warmth, muffle]) => ({
  name,
  p: { speed, pitch, reverb, echo, bass, treble, width, ...(warmth?{warmth,muffle}:{}) },
}));
const defs = [
  ["speed", "Speed", "gauge", 0.5, 2, 0.01, "×"],
  ["pitch", "Pitch", "music-2", -12, 12, 0.1, " st"],
  ["reverb", "Reverb", "waves", 0, 100, 1, "%"],
  ["echo", "Echo", "radio", 0, 100, 1, "%"],
  ["bass", "Bass", "audio-lines", -12, 12, 0.5, " dB"],
  ["treble", "Treble", "activity", -12, 12, 0.5, " dB"],
  ["width", "Stereo width", "move-horizontal", 0, 200, 1, "%"],
];
let params = { ...presets[0].p },
  enabled = true,
  saved = get("presets", []),
  undos = [],
  redos = [];
const active = () => (enabled ? params : neutral);
function matchesPreset(p){
  return enabled&&defs.every(([k])=>p[k]===params[k])&&(params.warmth||0)===(p.warmth||0)&&
    (params.muffle||0)===(p.muffle||0)&&!params.eq?.some(n=>n)&&['compressor','limiter','distortion','chorus'].every(k=>(p[k]||0)===(params[k]||0));
}
function state() {
  return { p: { ...params }, enabled };
}
function stash() {
  undos.push(state());
  if (undos.length > 80) undos.shift();
  redos = [];
  historyButtons();
}
function historyButtons() {
  $("undo").disabled = !undos.length;
  $("redo").disabled = !redos.length;
  window.guided?.history();
}
function restore(from, to) {
  if (!from.length) return;
  to.push(state());
  let v = from.pop();
  params = v.p;
  enabled = v.enabled;
  update();
  historyButtons();
}
$("undo").onclick = () => restore(undos, redos);
$("redo").onclick = () => restore(redos, undos);
let moving = 0;
function setParams(p) {
  stash();
  enabled = true;
  const start = { ...params };
  params = { ...p };
  update();
  cancelAnimationFrame(moving);
  if (reduced) return;
  const initial = performance.now();
  function tick(now) {
    const r = 1 - Math.pow(Math.max(0, 1 - (now - initial) / 310), 3.5);
    for (const [k] of defs) {
      const el = $(k);
      el.value = start[k] + r * (params[k] - start[k]);
      rail(el);
    }
    if (r < 1) moving = requestAnimationFrame(tick);
  }
  moving = requestAnimationFrame(tick);
}
function fmt(k, v, unit) {
  return (
    (["pitch", "bass", "treble"].includes(k) && v > 0 ? "+" : "") +
    (k === "speed" ? v.toFixed(2) : v) +
    unit
  );
}
function rail(el) {
  const a = +el.min,
    b = +el.max,
    t = ((+el.value - a) * 100) / (b - a),
    zero = a < 0 ? (-a * 100) / (b - a) : 0;
  el.style.setProperty("--from", Math.min(zero, t) + "%");
  el.style.setProperty("--to", Math.max(zero, t) + "%");
}
function update(smooth=false) {
  for (let [k, label, ico, min, max, step, unit] of defs) {
    const el = $(k);
    el.value = params[k];
    rail(el);
    const f = fmt(k, params[k], unit);
    el.setAttribute("aria-valuetext", f);
    if (document.activeElement !== $(k + "N")) $(k + "N").textContent = f;
  }
  for (let [i, b] of [...$("cards").children].entries()) {
    const on = matchesPreset(presets[i].p);
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  }
  $("enable").classList.toggle("on", enabled);
  $("enable").setAttribute("aria-checked", enabled);
  controlHint($("enable"),enabled?"Bypass all effects":"Enable effects"," (B)");
  $("sliders").classList.toggle("off", !enabled);
  window.guided?.refresh();
  deck.set(active(),smooth===true);
  position();
  if(mobile && deck.buf && !loading)publishMedia();
}
$("sliders").innerHTML = defs
  .map(
    ([k, label, ico, min, max, step]) =>
      '<div class="control"><div class="label">' +
      icon(ico) +
      '<label for="' +
      k +
      '">' +
      label +
      '</label><span class="grow"></span><span title="Click to type a value" role="textbox" aria-label="' +
      label +
      ' value" spellcheck="false" contenteditable="plaintext-only" class="amount" id="' +
      k +
      'N"></span></div><input type="range" id="' +
      k +
      '" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" title="Double-click to reset ' +
      label.toLowerCase() +
      '"></div>',
  )
  .join("");
for (const [k, label, ico, min, max, step, unit] of defs) {
  const el = $(k),
    num = $(k + "N");
  let sliding = false;
  el.onpointerdown = () => {
    cancelAnimationFrame(moving);
    update();
  };
  el.oninput = () => {
    cancelAnimationFrame(moving);
    if (!sliding) {
      stash();
      sliding = true;
    }
    enabled = true;
    params[k] = +el.value;
    update(k==='speed'||k==='pitch');
  };
  el.onchange = el.onpointerup = el.onblur = () => (sliding = false);
  el.ondblclick = () => setParams({ ...params, [k]: neutral[k] });
  num.onfocus = () => {
    num.textContent = params[k];
    document.execCommand("selectAll", false, null);
  };
  num.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      if (e.key === "Escape") num.textContent = params[k];
      num.blur();
    }
  };
  num.onblur = () => {
    let n = parseFloat(num.textContent.replace(",", "."));
    if (Number.isFinite(n) && n !== params[k]) {
      el.value = clamp(n, min, max);
      cancelAnimationFrame(moving);
      stash();
      enabled = true;
      params[k] = +el.value;
      update();
    }
    num.textContent = fmt(k, params[k], unit);
  };
}
$("enable").onclick = () => {
  stash();
  enabled = !enabled;
  update();
  toast(enabled ? "Effects on" : "Playing original sound");
};
$("reset").onclick = () => {
  setParams(neutral);
  toast("Effects reset");
};
$("save").onclick = () => {
  popup(
    "Save preset",
    '<p>'+(connected()?'New presets sync to your account.':'Keep your current settings on this device.')+'</p><h3>Preset name</h3><input type="text" id="newName" maxlength="42" placeholder="My mix"><button id="add" class="primary full">Save preset</button>',
  );
  $("newName").focus();
  $("add").onclick = () => {
    const name = $("newName").value.trim();
    if (!name) {
      $("newName").focus();
      return;
    }
    if(connected())saveDocument('preset',randomId(),{name,p:{...params}});
    else{
      saved.unshift({ name, p: { ...params } });
      put("presets", saved);
    }
    dialog.close();
    toast("Saved “" + name + "”");
  };
  $("newName").onkeydown = (e) => {
    if (e.key === "Enter") $("add").click();
  };
};
function showMine() {
  const cloud=documents('preset'),rows=[...saved,...cloud.map(x=>x.value)];
  popup(
    "My presets",
    rows.length
      ? rows
          .map(
            ({ name, p }, i) =>
              '<div class="row">' +
              icon("bookmark") +
              '<button class="name" data-pick="' +
              i +
              '">' +
              h(name) +
              "</button><small>" +
              (connected()?(i<saved.length?'Local · ':'Account · '):'') +
              p.speed.toFixed(2) +
              '×</small><button title="Delete preset" class="iconbtn" data-del="' +
              i +
              '">' +
              icon("trash-2", 16) +
              "</button></div>",
          )
          .join("")
      : '<p>You haven’t saved a preset yet. Save your current mix to use it on another track.</p><button class="primary full" id="first">Save current preset</button>',
  );
  if(native)presetActions();
  if (!rows.length) $("first").onclick = () => $("save").click();
  inner.querySelectorAll("[data-pick]").forEach(
    (b) =>
      (b.onclick = () => {
        setParams(rows[+b.dataset.pick].p);
        dialog.close();
      }),
  );
  inner.querySelectorAll("[data-del]").forEach(
    (b) =>
      (b.onclick = () => {
        const idx = +b.dataset.del;
        const row=cloud[idx-saved.length];
        if(row)return confirmRemoval("Delete preset?",row.value.name+" will be removed from your account.",{op:"remove",kind:"preset",id:row.id,rev:row.rev});
        popup(
          "Delete preset?",
          "<p>" +
            h(saved[idx].name) +
            '</p><button class="secondary full" id="remove">Delete preset</button><button class="subbtn full" id="keep">Cancel</button>',
        );
        $("remove").onclick = () => {
          saved.splice(idx, 1);
          put("presets", saved);
          showMine();
        };
        $("keep").onclick = showMine;
      }),
  );
}
$("mine").onclick = ()=>navigate("sounds");
const scenes = [
  "Sunset Drive",
  "Moonrise",
  "Neon Rush",
  "Pink Palms",
  "Golden Hour",
  "Eclipse",
  "Aurora",
];
const art = ["coast.png"];
let visual = clamp(get("art", 0), 0, 6),
  custom = null;
const tile = (name, i, src, selected = false) =>
  '<button class="tile ' +
  (selected ? "active" : "") +
  '" style="--n:' +
  i +
  '"><span class="pic" style="background-image:url(' +
  src +
  ')"></span><span>' +
  h(name) +
  "</span><i>" +
  icon("check") +
  "</i></button>";
function changeArt(n) {
  visual = n;
  put("art", n < 7 ? n : 0);
  const movie = n===7 && custom.video;
  const img = movie || new Image();
  if (!movie) {
    img.alt = "";
    img.src = n===7 ? custom.url : art[n];
  }
  const olds = [...$("back").children].filter(x=>x!==img);
  olds.forEach(x=>x.pause?.());
  $("back").append(img);
  if(movie)syncMovie();
  setTimeout(() => olds.forEach(x=>{if(x!==$("back").lastElementChild)x.remove()}), 700);
}
async function loadArt() {
  $("visuals").disabled = true;
  if (!visual) changeArt(0);
  if (location.origin === 'https://drift.local') {
    for(let n=1;n<=6;n++)art.push('scene'+n+'.png');
    return showCards29();
  }
  const atlas = new Image();
  atlas.src = "scenes.png";
  await atlas.decode();
  const c = document.createElement("canvas");
  c.width = 762;
  c.height = 334;
  const ctx = c.getContext("2d");
  for (let i = 0; i < 6; i++) {
    ctx.clearRect(0,0,c.width,c.height);
    ctx.drawImage(
      atlas,
      3 + 768 * (i % 2),
      4 + 341 * Math.floor(i / 2),
      762,
      334,
      0,
      0,
      762,
      334,
    );
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    art.push(URL.createObjectURL(blob));
  }
  c.width=1;
  atlas.removeAttribute("src");
  showCards29();
}
function showCards29(){
  $("cards").innerHTML = presets.slice(0,6).map(({ name }, i) => tile(name, i, art[i + 1])).join("");
  [...$("cards").children].forEach((b, i) => (b.onclick = () => setParams(presets[i].p)));
  update();
  if (visual) changeArt(visual);
  $("visuals").disabled = false;
}
function showVisuals() {
  const names = custom ? [...scenes, "Custom visual"] : scenes;
  popup(
    "Visuals",
    '<div class="grid">' +
      names.map((name, i) => tile(name, i, i === 7 ? custom.poster || custom.url : art[i], visual === i)).join("") +
      '<button id="custom" class="secondary" style="height:92px">' +
      icon("image-plus") +
      'Image or GIF</button><button class="secondary" id="movie" style="height:92px">'+icon("film")+'MP4 video</button></div><button class="primary full" id="creator25">Video creator &amp; lyrics</button><button class="secondary full" id="customizeScene">Design your visual</button><button class="secondary full" id="albumScene">Use album cover</button><p class="hint" style="margin-top:16px">The selected scene will also appear in video exports.</p>',
  );
  $('creator25').onclick=videoCreator25;
  $('customizeScene').onclick=designScene;
  $('albumScene').disabled=!coverArt;
  $('albumScene').onclick=async()=>{if(coverArt)await useCustom(URL.createObjectURL(await (await fetch(coverArt.src)).blob()))};
  inner.querySelectorAll(".tile").forEach(
    (el, i) =>
      (el.onclick = () => {
        changeArt(i);
        dialog.close();
      }),
  );
  $("movie").onclick = async () => {
    if (!native) return $("movieFile").click();
    const info = await request("picture",{format:"mp4"});
    if (info) await useCustom(info.url,true);
  };
  $("custom").onclick = async () => {
    if (!native) {
      $("imageFile").click();
      return;
    }
    const info = await request("picture");
    if (info) await useCustom(info.url);
  };
}
async function useCustom(url,movie=false) {
  let next={url};
  try {
    if(movie)next=await loadMovie(url);
    else {
      const candidate = new Image();
      candidate.src = url;
      await candidate.decode();
    }
  }catch(e){URL.revokeObjectURL(url);throw e}
  if (custom) {
    custom.video?.pause();
    URL.revokeObjectURL(custom.url);
  }
  custom=next;
  changeArt(7);
  dialog.close();
}
for(const id of ["imageFile","movieFile"])$(id).onchange = async e => {
  const f=e.target.files[0];e.target.value="";
  if(f)await useCustom(URL.createObjectURL(f),id==="movieFile");
};
$("visuals").onclick = showVisuals;
$("expand").onclick = () => {
  const toggle = () => {
    let f = document.body.classList.toggle("focus");
    $("expand").innerHTML = icon(f ? "minimize" : "maximize");
    controlHint($("expand"),f?"Exit focus mode":"Focus mode"," (F)");
  };
  if (document.startViewTransition && !reduced) document.startViewTransition(toggle);
  else toggle();
};
let dancer = get("cat",true), reactive = get("react",true),
  reduced = get("reduced", matchMedia("(prefers-reduced-motion: reduce)").matches),
  particles = get("particles", true),
  spectrum = get("spectrum", true);
function motion() {
  document.body.classList.toggle("reduce", reduced);
  $("meter").hidden = !spectrum||document.documentElement.classList.contains('designSpectrum');
  $("dust").hidden = false;
}
motion();
function discordInviteUrl() {
  const url = document.querySelector('meta[name="discord-invite"]')?.content || "";
  return /^https:\/\/discord\.gg\/[a-zA-Z0-9-]{2,64}$/.test(url) ? url : "";
}
$("prefs").onclick = () => {
  const invite = native && discordInviteUrl();
  const opts = [
    ["fullControls", "Show all controls", get("fullControls",false)],
    ["reduced", "Reduce motion", reduced],
    ["particles", "Scene particles", particles],
    ["react","Beat-reactive backgrounds",reactive],
    ["cat",look.character==="owl"?"Dancing night owl":"Dancing headphone cat",dancer],
    ["chime","Startup sound",get("chime",true)],
    ...(mobile?[["reopen","Reopen last track",get("reopen",true)]]:[["sessionResume","Restore queue and playback",get("sessionResume",true)],["tray","Minimize to system tray",get("tray",false)]]),
    ["spectrum", "Audio spectrum", spectrum],
  ];
  popup(
    "Settings",
    '<div id="preferences29"><nav aria-label="Settings sections" id="jump29">'+
      ['General','Performance','Controls','About'].map((s,i)=>'<button data-go="'+i+'">'+s+'</button>').join('')+
      '</nav><h3>General</h3>'+opts
      .map(
        ([k, title, on]) =>
          '<div class="row"><strong>' +
          title +
          '</strong><button aria-label="' +
          title +
          '" id="' +
          k +
          '" class="switch ' +
          (on ? "on" : "") +
          '" role="switch" aria-checked="' +
          on +
          '"></button></div>',
      )
      .join("") + performancePanel()+
      '<p id="connection27" class="hint" role="status"></p><p class="hint" id="advice27"></p>'+
      (mobile ?
        '<h3>Phone controls</h3><div class="phoneTips">'+
        '<p><strong>Playback</strong>Swipe down while playing to pause, skip or seek. Tap the player to return to Drift.</p>'+
        '<p><strong>Fine adjustments</strong>Drag the waveform to seek. Tap an effect value to type a number.</p>'+
        '<p><strong>Last track</strong>Reopens paused if the file is still available. Turn this off to forget the file.</p></div>' :
      "<h3>Keyboard shortcuts</h3>" +
      [
        ["Play / pause", "Space"],
        ["Skip 10 seconds", "←  →"],
        ["Repeat · Mute · Bypass", "L  M  B"],
        ["Focus mode · Queue", "F  Q"],
        ["Open track · Export", "Ctrl+O  Ctrl+E"],
        ["Find a tool", "Ctrl+K"],
        ["Undo · Redo", "Ctrl+Z  Ctrl+Y"],
      ]
        .map(([l, r]) => '<div class="row"><strong>' + l + "</strong><kbd>" + r + "</kbd></div>")
        .join("") +
      '<p style="margin-top:13px">Double-click a slider to reset it, or click a value to type. Preview volume doesn’t change the exported mix.</p>')+
      '<h3>About</h3>'+(native ? '<button class="subbtn full" id="checkUpdate">Check for updates</button>' : '')+
      (invite ? '<button class="subbtn full" id="joinDriftDiscord">Join the official Drift Discord</button>' : '')+
      '<button class="subbtn full" id="terms">Terms of Service</button><button class="subbtn full" id="about">About Drift</button></div>',
  );
  shell29.settings();
  bindPerformance();
  connection27.paint();media27.advice();
  for (const [k] of opts)
    $(k).onclick = () => {
      const on = $(k).classList.toggle("on");
      if(k==="fullControls")window.guided?.layout(on);
      if(k==="cat")dancer=on;
      if(k==="react")reactive=on;
      put(k, on);if(k==="tray"&&native)request("tray",{enabled:on});
      if(k==="reopen"||k==="sessionResume")on?saveListening():forgetListening();
      if(k==="reopen")rememberTrack(on?queue[index]:null);
      $(k).setAttribute("aria-checked", on);
      reduced = $("reduced").classList.contains("on");
      particles = $("particles").classList.contains("on");
      spectrum = $("spectrum").classList.contains("on");
      motion();last=0;
    };
  if(native){
    refreshUpdateButton();
    $("checkUpdate").onclick=()=>updateOffer?showUpdate():checkForUpdate(true);
  }
  if(invite) $("joinDriftDiscord").onclick = () =>
    request("discordInvite", {data:invite}).catch(()=>toast("Couldn’t open the Discord invite."));
  $("terms").onclick = () => showTerms(()=>$("prefs").click());
  $("about").onclick = () =>
    popup(
      "Drift 2.9.1",
      '<p>A remix studio for Windows and Android. Original illustrations and demo instrumental created for Drift with Imagegen and Sound.</p><h3>Credits</h3><p>Signalsmith Stretch by Geraint Luff / Signalsmith Audio Ltd. Icons by Lucide. Inter and Manrope typefaces. FFmpeg on Windows and Android. WebView2 by Microsoft on Windows. FFmpegKit on Android.</p><p style="margin-top:16px">Licenses are included with the program files.</p>',
    );
};

let queue = [{ name: "Midnight Drive", demo: true, url: "demo.mp3", format: "MP3" }],
  index = -1,
  loading = false;
let libraryPlayer=null,playAfterLoad=false;
function rememberTrack(track){
  const key=Number.isInteger(track?.key)?track.key:-1;
  request("rememberTrack",{key}).then(ok=>{
    if(key>=0&&!ok)toast("This file provider doesn’t allow reopening. Choose the track again next time.");
  }).catch(()=>toast("Couldn’t remember this file."));
}
async function restoreTrack(){
  busy(true);
  let saved=null,missing=false;
  try{
    if(get("reopen",true))saved=await request("lastTrack");
  }catch{missing=true}
  busy(false);
  if(saved&&Number.isInteger(saved.key)){
    queue.push(saved);
    if(await loadTrack(queue.length-1,false,true))return;
    queue.pop();
    missing=true;
  }
  // Failed restores never replace a usable selection with an invalid queue item.
  if(missing)rememberTrack(null);
  await loadTrack(0,false,true);
  if(missing)toast("Last track unavailable. Open it again to restore access.",4600);
}
// MediaSession uses the same speed-adjusted timeline as the studio clock.
function publishMedia(){
  const record=libraryPlayer?.el,track=queue[index];
  if(!record&&!track)return;
  const speed=record?1:active().speed;
  const duration=record?(Number.isFinite(record.duration)?record.duration:libraryPlayer.seconds):deck.length;
  const position=record?record.currentTime:deck.time;
  native.postMessage({id:0,op:"mediaState",playing:record?!record.paused&&!record.ended:deck.playing,
    title:record?libraryPlayer.name:track.name,position:Math.round(position*1000/speed),
    duration:Math.round(duration*1000/speed),previous:!record&&nextIndex(-1)>=0,next:!record&&nextIndex(1)>=0});
}
function watchLibraryPlayer(el,item){
  libraryPlayer={el,name:item.name,seconds:item.seconds};
  const sync=()=>{if(libraryPlayer?.el===el)publishMedia()};
  for(const event of ["play","pause","loadedmetadata","seeked","ended"])el.addEventListener(event,sync);
  onPanelClose(el,()=>{
    if(libraryPlayer?.el===el){libraryPlayer=null;post("mediaStateClear")}
    el.pause();el.removeAttribute("src");el.load();
  });
}
if(mobile){
  window.driftTransport=(op,ms=0)=>{
    if(op==="unavailable"){toast("Media controls are unavailable.");return}
    const record=libraryPlayer?.el;
    if(record){
      if(op==="play")record.play().catch(()=>toast("Tap play in Drift to resume."));
      if(op==="pause"||op==="stop")record.pause();
      if(op==="seek")record.currentTime=ms/1000;
      if(op==="forward"||op==="rewind")record.currentTime=Math.max(0,record.currentTime+(op==="forward"?10:-10));
      return;
    }
    if(op==="pause"||op==="stop"){
      playAfterLoad=false;wasPlaying=false;deck.pause();
      if(op==="stop")deck.seek(0);
      transport();return;
    }
    if(loading||locked||scrubbing||!deck.buf)return;
    if(dialog.open&&$('layers25'))return;
    if(op==="play")deck.play();
    else if(op==="seek")deck.seek(ms*active().speed/1000);
    else if(op==="forward"||op==="rewind"){skip(op==="forward"?10:-10);return}
    else if(op==="previous"||op==="next"){
      jumpTrack(op==="next"?1:-1);
      return;
    }
    transport();
  };
  setInterval(()=>{
    if(deck.playing||(libraryPlayer&&!libraryPlayer.el.paused))publishMedia();
  },5000);
}
let hovered = false,
  scrubbing = false,
  wasPlaying = false;
let lastElapsed, lastDuration, lastPercent, lastAria;
function position() {
  const t = deck.time,
    len = deck.length,
    pct = len ? (100 * t) / len : 0,
    rate = active().speed;
  const elapsed = Math.floor(t / rate + .001), duration = Math.floor(len / rate + .001);
  if(elapsed !== lastElapsed) $("elapsed").textContent = time(lastElapsed = elapsed);
  if(duration !== lastDuration) $("duration").textContent = time(lastDuration = duration);
  if(pct !== lastPercent) $("wave").style.setProperty("--pos", (lastPercent = pct) + "%");
  if(Math.round(pct) !== lastAria) $("wave").setAttribute("aria-valuenow", lastAria = Math.round(pct));
}
function transport() {
  if(visual===7)syncMovie();
  document.body.classList.toggle("playing", deck.playing);
  window.shell29?.refresh();
  $("play").innerHTML = icon(deck.playing ? "pause" : "play");
  controlHint($("play"),deck.playing?"Pause":"Play"," (Space)");
  updateQueueUI();saveListening();
  if (document.body.classList.contains("browsing")) refreshPlay();
  position();
  if(mobile&&!scrubbing)publishMedia();
}
function size(canvas, cap = 2) {
  const d = Math.min(cap, devicePixelRatio),
    w = canvas.clientWidth,
    height = canvas.clientHeight;
  if(canvas.width !== Math.round(w*d))canvas.width = Math.round(w*d);
  if(canvas.height !== Math.round(height*d))canvas.height = Math.round(height*d);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,height);
  return { ctx, w, h: height };
}
function drawWave() {
  if (!deck.buf) return;
  let { ctx, w, h } = size($("peaks")),
    over = size($("progress")).ctx;
  if (!w) return;
  const data = deck.buf.getChannelData(0),
    right = deck.buf.getChannelData(deck.buf.numberOfChannels - 1);
  const peaks=wavePeaks.get(deck.buf);
  const n = Math.floor(w / 3.7),
    step = data.length / n,
    rms = [];
  let max = 0;
  for (let i = 0; i < n; i++) {
    let v = 0,
      count = 0,
      s = Math.max(1, Math.floor(step / 350));
    if(peaks){
      for(let j=Math.floor(i*peaks.length/n);j<Math.floor((i+1)*peaks.length/n);j++){v+=peaks[j];count++}
    }else for (let j = Math.floor(i * step); j < (i + 1) * step && j < data.length; j += s) {
      v += data[j] * data[j] + right[j] * right[j];
      count++;
    }
    rms[i] = Math.sqrt(v / Math.max(1, count));
    max = Math.max(max, rms[i]);
  }
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "#9e90be");
  grad.addColorStop(1, "#66647d");
  ctx.fillStyle = grad;
  const ink = over.createLinearGradient(0, 0, w, 0);
  ink.addColorStop(0, "#f0a9de");
  ink.addColorStop(0.55, "#c199ff");
  ink.addColorStop(1, "#a79aff");
  over.fillStyle = ink;
  for (let i = 0; i < n; i++) {
    let a = Math.max(3, h * 0.95 * Math.pow(rms[i] / (max || 1), 0.87));
    for (let c of [ctx, over]) {
      c.beginPath();
      c.roundRect((i * w) / n, (h - a) / 2, 2.45, a, 1.3);
      c.fill();
    }
  }
}
const wave = $("wave");
function locate(e) {
  const rect = wave.getBoundingClientRect(),
    f = clamp((e.clientX - rect.x) / rect.width, 0, 1);
  $("hoverTime").style.left = f * 100 + "%";
  $("hoverTime").textContent = time((f * deck.length) / active().speed);
  if (scrubbing) {
    deck.seek(f * deck.length);
    position();
  }
}
wave.onpointerdown = (e) => {
  if (!deck.length || loading) return;
  wave.setPointerCapture(e.pointerId);
  wasPlaying = deck.playing;
  deck.pause();
  scrubbing = true;
  locate(e);
};
wave.onpointermove = locate;
wave.onlostpointercapture = () => {
  if (!scrubbing) return;
  scrubbing = false;
  if (wasPlaying) deck.play();
  transport();
};
function skip(seconds) {
  if (loading) return;
  deck.seek(deck.time + seconds * active().speed);
  position();
  if(mobile)publishMedia();
}
$("rew").onclick = () => skip(-10);
$("fwd").onclick = () => skip(10);
$("play").onclick = () => {
  if(dialog.open&&$('layers25'))return;
  if (deck.playing) deck.pause();
  else deck.play();
  transport();
};
let lastVolume = get("volume", 75);
function volume(n) {
  $("vol").value = n;
  rail($("vol"));
  deck.volume(n / 100);
  $("mute").innerHTML = icon(n > 48 ? "volume-2" : n > 0 ? "volume-1" : "volume-x");
  if (n > 0) {
    lastVolume = n;
    put("volume", n);
  }
  $("vol").title = "Preview volume · " + n + "%";
  controlHint($("mute"),n?"Mute preview":"Unmute preview"," (M)");
}
$("vol").oninput = (e) => volume(+e.target.value);
$("mute").onclick = () => volume(+$("vol").value ? 0 : lastVolume);
volume(lastVolume);
const limit = mobile?600:1200;
let beatMap=null;
let editSource=null,audioEdit=null;
function busy(on) {
  loading = on;
  updateQueueUI();if(!on)saveListening();
  for (let k of ["play", "export", "store", "open", "queue"])
    $(k).disabled = on || (!deck.buf && ["play", "export"].includes(k));
}
async function decodeTrack(track,confirmLarge=false) {
  let bytes;
  const before=confirmLarge?media27.before:null;
  if(track.file){
    if(await media27.wave(track.file))return readWaveStream(new Response(track.file),before);
    bytes=await track.file.arrayBuffer();
  }
  else {
    const url = track.url || (await media27.nativeSource(track));
    const res = await fetch(url);
    if (!res.ok) throw Error("Could not read this audio file.");
    if(!track.url&&res.body&&/\.wav(?:[?#]|$)/i.test(url))return readWaveStream(res,before);
    bytes = await res.arrayBuffer();
  }
  const buf = await deck.ctx.decodeAudioData(bytes);
  if (buf.duration > limit + 0.03)
    throw Error("Choose a track up to "+limit/60+" minutes long.");
  if (buf.duration <= 0.05) throw Error("This file is too short.");
  return buf;
}
async function loadTrack(idx, autoplay = false, restoring = false) {
  if (loading || locked || arrangementBusy) return;
  cancelNext();playAfterLoad=autoplay;
  busy(true);
  deck.pause();
  transport();
  let track = queue[idx];
  let notice = setTimeout(() => toast("Opening " + track.name + "…", 45000), 350);
  try {
    if(typeof projects26!=='undefined')await projects26.beforeTrackChange?.();
    const buf = await decodeTrack(track,!restoring&&!autoplay);
    if(typeof projects26!=='undefined')projects26.detach?.();
    arrangements.delete(queue[index]);
    await deck.load(buf);beatMap=await backgroundMap(buf);
    editSource=audioEdit=null;$('editAudio').classList.remove('edited');
    index = idx;
    $("title").textContent = track.name;
    $("title").title = track.name;
    $("artist").textContent = track.demo ? "Demo track" : "Local track";
    $("format").textContent = track.format;
    $("hz").textContent = "44.1 kHz";
    $("hz").title = "Mix sample rate";
    $("title").animate([{ transform: "translateY(6px)", opacity: 0 }, {}], {
      duration: reduced ? 0 : 350,
    });
    drawWave();
    trackChanged(track);
    if (playAfterLoad) deck.play();
    transport();
    return true;
  } catch (err) {
    if(!restoring&&err.name!=='AbortError')fail(err);
    return false;
  } finally {
    clearTimeout(notice);
    $("toast").classList.remove("show");
    busy(false);
  }
}
function fileTrack(f) {
  return {
    name: f.name.replace(/\.[^.]*$/, ""),
    format: f.name.split(".").pop().toUpperCase(),
    file: f,
  };
}
async function addTracks(items) {
  if (!items?.length || loading || locked) return;
  const start = queue.length;
  queue.push(...items);
  if (dialog.open) dialog.close();
  await loadTrack(start, deck.playing);
  if (items.length > 1) toast(items.length + " tracks added to your queue");
}
$("open").onclick = async () => {
  if (native) await addTracks(await request("open"));
  else $("files").click();
};
$("files").onchange = (e) => {
  addTracks([...e.target.files].map(fileTrack));
  e.target.value = "";
};
function showQueue() {
  popup(
    "Track queue",
    queue
      .map(
        (t, i) =>
          '<div class="row ' +
          (i === index ? "active" : "") +
          '">' +
          icon(i === index ? "audio-lines" : "music-2") +
          '<button class="name" data-track="' +
          i +
          '" title="' +
          h(t.name) +
          '">' +
          h(t.name) +
          "</button><small>" +
          h(t.format) +
          "</small>" +
          (i === index || t.demo
            ? ""
            : '<button data-remove="' +
              i +
              '" title="Remove from queue" class="iconbtn">' +
              icon("x", 15) +
              "</button>") +
          "</div>",
      )
      .join("") +
      '<button class="secondary full" id="more">' +
      icon("folder-open") +
      'Open tracks</button><p style="margin-top:12px">'+(mobile?"Select several files in the file picker to build a queue.":"Drop files anywhere in the player to queue them.")+'</p>',
  );
  $("more").onclick = () => $("open").click();
  batchButton();queueTools();
  inner.querySelectorAll("[data-track]").forEach(
    (b) =>
      (b.onclick = () => {
        dialog.close();
        loadTrack(+b.dataset.track, deck.playing);
      }),
  );
  inner.querySelectorAll("[data-remove]").forEach(
    (b) =>
      (b.onclick = () => {
        const j = +b.dataset.remove;
        const before=queue.slice();
        cancelNext();queue.splice(j, 1);remapSources(before);
        if (index > j) index--;
        transport();
        showQueue();
      }),
  );
}
$("queue").onclick = showQueue;
window.addEventListener("dragover", (e) => {
  e.preventDefault();
  if (!loading && !dialog.open) $("drop").classList.add("show");
});
window.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) $("drop").classList.remove("show");
});
window.addEventListener("drop", async (e) => {
  e.preventDefault();
  $("drop").classList.remove("show");
  if (loading || dialog.open) return;
  const files = Array.from(e.dataTransfer.files);
  if (!files.length) return;
  if (native?.postMessageWithAdditionalObjects) await addTracks(await request("drop", {}, files));
  else await addTracks(files.map(fileTrack));
});
window.addEventListener("keydown", (e) => {
  if (dialog.open || e.target.isContentEditable || e.target.type==="search" || e.altKey) return;
  if (e.target.matches("input[type=range]") && e.key.startsWith("Arrow")) return;
  if (e.repeat && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  let id = e.ctrlKey
    ? { o: "open", e: "export", k: mini ? null : "findTool", z: e.shiftKey ? "redo" : "undo", y: "redo" }[e.key.toLowerCase()]
    : {
        " ": "play",
        arrowleft: "rew",
        arrowright: "fwd",
        l: "loop",
        m: "mute",
        b: "enable",
        f: "expand",
        q: "queue",
        escape: document.body.classList.contains("focus") ? "expand" : null,
      }[e.key.toLowerCase()];
  if (id) {
    e.preventDefault();
    $(id).click();
  }
});
const bins = new Uint8Array(deck.meter.frequencyBinCount);
let compactMemory = (navigator.deviceMemory || 8) <= 4;
let dust,
  meter,
  last = 0;
function resize() {
  // Limit only the transparent live effects surface on small-memory high-DPI devices.
  dust = size($("dust"), previewCap());
  meter = size($("meter"),Math.max(1,previewCap()));
  const g = meter.ctx.createLinearGradient(0, meter.h, 0, 0);
  g.addColorStop(0, "#ddbdff");
  g.addColorStop(0.65, "#ffe8e9");
  g.addColorStop(1, "white");
  meter.ctx.fillStyle = g;
  meter.levels = Array.from({length:Math.floor(meter.w/4.8)}, (_,i) =>
    Math.floor(2*Math.pow(240,i/Math.floor(meter.w/4.8))));
  drawWave();
  last = 0;
}
new ResizeObserver(resize).observe($("scene"));
new ResizeObserver(drawWave).observe(wave);
function trail(c, w, h, t) {
  const period = 8500,
    d = (t + 500) % period;
  if (d >= 1200) return;
  const rate = d / 1200,
    shift = Math.floor((t + 500) / period) % 3;
  const x = w * (0.78 - shift * 0.18 - 0.22 * rate),
    y = h * (0.02 + rate * 0.39);
  const len = Math.min(w * 0.11, 110),
    end = y - len * 0.44;
  const gr = c.createLinearGradient(x, y, x + len, end);
  gr.addColorStop(0, "rgba(255,249,236," + 0.89 * Math.sin(Math.PI * rate) + ")");
  gr.addColorStop(1, "rgba(255,240,236,0)");
  c.strokeStyle = gr;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + len, end);
  c.lineWidth = 1.2;
  c.stroke();
}
function paint(t) {
  if (!meter || t - last < (reduced ? 80 : powerSave ? 32 : 13)) return;
  last = t;frameStats(t);
  if(dust&&dust.w>0&&dust.h>0){
    const playing=deck.playing;
    const point=playing&&beatMap?beatMap.sample(deck.time):still;
    scenery(dust.ctx,dust.w,dust.h,playing?deck.time/active().speed:t/1000,point,visual,$("back").lastElementChild,motionOptions(),false);
  }
  if (spectrum&&look.style==="classic") {
    let { ctx: c, w, h } = meter;
    c.clearRect(0, 0, w, h);
    if(deck.playing) deck.meter.getByteFrequencyData(bins);
    const n = meter.levels.length;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      let z = deck.playing
        ? Math.pow(bins[meter.levels[i]] / 255, 2)
        : 0.08 +
          0.06 * Math.sin(i * 1.46 + t * (reduced ? 0 : 0.0011)) +
          0.09 * (1 + Math.cos(i * 0.47));
      let a = Math.min(h - 1, Math.max(3, z * h * 0.87));
      c.roundRect((i * w) / n, h - a, 2.9, a, 2);
    }
    c.fill();
  }
}
function advance() {
  if (deck.playing) {
    // Creator timing belongs to this track. Never start a queued track or a
    // crossfade behind the editor, even during background playback on Android.
    const creating=dialog.open&&$('composer');
    if(!creating)automaticAdvance();
    if(visual===7)syncMovie();
    if(deck.time>=deck.length&&priming?.window28&&!creating)return;
    if (deck.time >= deck.length && !deck.loop) {
      deck.pause();
      if(creating){transport();return}
      deck.seek(0);
      transport();
      const n=nextIndex(1);if(n>=0)loadTrack(n,true);
    } else position();
  }
}
setInterval(() => {
  if (document.hidden && deck.playing) advance();
}, 240);
function frame(t) {
  requestAnimationFrame(frame);
  advance();
  if (locked || document.body.classList.contains("browsing") || (dialog.open&&$('composer'))) return;
  if (!reduced || deck.playing || !last) paint(t);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) last = 0;
});
let format = get("format", "mp3");
function exportDialog(saveInside=false,batch=null,jobId=null) {
  if(locked||loading||arrangementBusy)return;
  const t = queue[index],
    secs = renderLength(deck.buf, active());
  const names = saveInside?["mp3","mp4"]:["mp3","wav","flac","mp4","m4a",...(!mobile?["webm"]:[])];if(!names.includes(format))format="mp3";
  popup(
    batch?"Batch export":saveInside?"Save to library":"Export mix",
    (batch?batchSelection(batch):"<p>" + h(t.name) + " · " + time(secs) + " · Stereo</p>") +
      '<h3>Format</h3><div class="grid opt">' +
      names
        .map(
          (k) =>
            '<button class="secondary ' +
            (k === format ? "active" : "") +
            '" data-kind="' +
            k +
            '">' +
            (k==="m4a"?"AAC":k.toUpperCase()) +
            "</button>",
        )
        .join("") +
      '</div><div id="details"></div><p>Exports '+(batch?'the selected tracks':audioEdit?'the edited audio':'the full track')+' with ' +
      (enabled ? "your current effects" : "effects bypassed") +
      ". " +
      (active().reverb || active().echo ? "Includes 3 seconds for the effect tail." : "") +
      '</p><button id="render" class="primary full">' +
      icon("download") +
      (batch?"Export selected tracks":saveInside?"Save to library":"Choose where to save")+"</button>",
  );
  if(!saveInside&&!batch)batchButton();
  if(batch)exports27.batchTools();
  exports27.profiles(names);
  if(mobile)exports27.mobileOptions();
  if(!batch&&!saveInside)exports27.recovery(t,names);
  if(!saveInside&&native){
    inner.insertAdjacentHTML('beforeend','<div class="editPair"><button class="secondary" id="queueJob">Queue settings</button><button id="showJobs" class="secondary">Export queue · '+jobs().length+'</button></div>');
    $('queueJob').onclick=()=>{try{addJob(batch)}catch(err){toast(err.message)}};
    $('showJobs').onclick=renderQueue;
  }
  function details() {
    const labels = {
      mp3: "MP3 audio",
      wav: "WAV audio · 16-bit PCM",
      flac: "FLAC audio · lossless 16-bit",
      mp4: "MP4 video · H.264 + AAC",
      m4a: "AAC audio · M4A",webm: "WebM video · VP9 + Opus",
    };
    $("details").innerHTML =
      '<div class="row">' +
      icon(format === "mp4" ? "film" : "headphones") +
      "<strong>" +
      labels[format] +
      "</strong></div>" +
      (["mp4","webm"].includes(format)
        ? videoSettings()
        : "");
    $('details').insertAdjacentHTML('beforeend',encodingControls(format,batch));
    if($("quality"))orientationOptions();
    projects26.exportFields();
    $('details').oninput=$('details').onchange=()=>{projects26.exportFields(true);updateEstimate()};updateEstimate();
    window.guidedPanels?.formatChanged(format);
  }
  details();
  inner.querySelectorAll("[data-kind]").forEach(
    (b) =>
      (b.onclick = () => {
        format = b.dataset.kind;
        inner.querySelectorAll("[data-kind]").forEach((x) => x.classList.toggle("active", x === b));
        details();
      }),
  );
  $("render").onclick = async () => {
    if(locked||loading||arrangementBusy)return;
    if (!native) {
      fail(Error("Open the Drift desktop app to save mixes."));
      return;
    }
    const height = +($("quality")?.value || 720),vertical=$("orientation")?.value==="portrait";
    let outputSize;
    if($('quality')){
      try{outputSize=exportSize()}catch(err){$('qualityHint').textContent=err.message;return}
    }
    const tracks=batch?Array.from(inner.querySelectorAll("[data-batch]:checked"),el=>batch[+el.dataset.batch]):[t];
    if(tracks.length< (batch?2:1)||tracks.length>50){
      $("batchIssue").textContent="Choose between 2 and 50 tracks.";
      return;
    }
    let opt;
    try{opt=outputOptions()}catch(err){$('estimate').textContent=err.message;return}
    if(batch){
      const job=queueSettings(tracks,opt);
      const remember=shouldRemember()&&canRememberExports(tracks)&&(jobId||jobs().length<10);
      if(remember){
        if(jobId)dropJob(jobId);
        saveJobs([...jobs(),job]);
      }
      put('format',format);
      return runQueue([job],!!remember);
    }
    $("render").disabled = true;
    const p = { ...active() };
    let cancelled = false;
    locked=true;inner.inert=true;
    try {
      const secondsExpected=renderLength({duration:opt.end-opt.start},p);
      let selected;
      try{
        await capacity(format,opt,secondsExpected);
        selected=await request("target", { name: t.name, format,inside:saveInside,visual,...opt });
      }finally{inner.inert=false}
      if(!selected){
        locked=false;
        $("render").disabled = false;
        return;
      }
      put("format", format);
      deck.pause();
      transport();
      const recoveryKey=!saveInside&&opt.size&&secondsExpected>10?exports27.saveRecovery(t,format):null;
      runningJob=exports27.begin(t.name,format.toUpperCase(),1,secondsExpected,()=>cancelled=true,recoveryKey);
      const check = () => {
        if (cancelled) throw Error("Export canceled");
        runningJob.check();
      };
      const parked = await deck.parkStretch();
      let file;
      try {
        check();
        let buf=deck.buf;
        if(opt.start>0||opt.end<buf.duration)buf=editedBuffer(buf,{start:opt.start,end:opt.end,fadeIn:0,fadeOut:0,cuts:[]});
        await runningJob.step(check);
        const seconds=await renderTrack(buf,p,format,height,vertical,check,report,outputSize,t,opt);
        await runningJob.step(check);
        $('pauseJob').disabled=true;
        report("Encoding " + format.toUpperCase(),92);
        file=await request("finish",{format,visual,height,spectrum,seconds,...opt});
        check();
      } finally {
        if(parked)await deck.restoreStretch();
      }
      check();
      const background=runningJob.stop('Saved');
      locked = false;
      if(jobId)dropJob(jobId);
      exportNotice();
      if(background&&!saveInside)return;
      if(saveInside){dialog.close();librarySaved();navigate("shelf");toast("Saved to your library");return}
      if(mobile){dialog.close();toast("Export saved");return}
      popup(
        "Export complete",
        '<p>Your mix was saved to</p><p style="margin-top:8px;color:white;user-select:text">' +
          h(file) +
          '</p><button class="primary full" id="reveal">' +
          icon("folder-open") +
          'Show in folder</button><button class="subbtn full" id="done">Done</button>',
      );
      $("reveal").onclick = () => {
        post("reveal");
        dialog.close();
      };
      $("done").onclick = () => dialog.close();
    } catch (err) {
      if(!cancelled)post("abort");
      inner.inert=false;
      const interrupted=runningJob?.interrupted;
      runningJob?.stop(cancelled?'Canceled':'Failed');
      locked = false;
      if (cancelled) {
        dialog.close();
        toast(interrupted||"Export canceled",interrupted?7500:2600);
      } else fail(err);
    }
  };
}
function report(label, n) {
  if(runningJob){
    if(label==='Encoding video')n=runningJob.encoded(n);
    runningJob.progress(n,label);
  }
  if (!$("status")) return;
  if($("status").textContent!==label)$("status").textContent = label;
  if($("percent").textContent===Math.floor(n)+"%")return;
  $("bar").style.width = n + "%";
  $("percent").textContent = Math.floor(n) + "%";
}
$("export").onclick=()=>exportDialog(false);
// A slow device can paint between deferred scripts, before visual.js has loaded.
window.addEventListener('DOMContentLoaded',()=>{
  update();
  requestAnimationFrame(frame);
  loadArt();
},{once:true});
// player.js restores native bookmarks once all shared scripts are ready.

let updateOffer=null, checkingUpdate=false;
function refreshUpdateButton(){
  const button=$("checkUpdate");
  if(!button)return;
  button.disabled=checkingUpdate;
  button.textContent=checkingUpdate?"Checking GitHub…":updateOffer?"Update to "+updateOffer.version:"Check for updates";
}
async function checkForUpdate(manual){
  if(checkingUpdate||!native)return;
  checkingUpdate=true;
  refreshUpdateButton();
  let status;
  try{
    const result=await request("checkUpdate");
    if(result?.disabled)status="Updates are available in release builds.";
    else if(!result?.version)status="Drift is up to date.";
    else{
      updateOffer=result;
      $("prefs").classList.add("updateAvailable");
      if((manual&&$("checkUpdate")&&dialog.open)||
         (!manual&&!dialog.open&&!loading&&!mini&&!document.hidden&&!deck.playing&&!libraryPlayer))
        showUpdate();
    }
  }catch(error){status=error.message;}
  finally{
    checkingUpdate=false;
    refreshUpdateButton();
    if(manual&&status&&dialog.open&&$("checkUpdate"))$("checkUpdate").textContent=status;
  }
}
function showUpdate(){
  if(locked||syncing||loading)return toast("Finish the current task before updating.");
  const {version,size}=updateOffer;
  const action=mobile?"Update on Android":"Update and restart";
  popup("Drift "+version+" is available",
    "<p>Download "+Math.ceil(size/1048576)+" MB from GitHub. Save your work before updating.</p>"+
    "<p>"+(mobile?"Android will ask you to confirm installation. You may need to allow installs from Drift.":
    "Drift will close and reopen. Your library and settings stay on this device.")+"</p>"+
    '<button id="installUpdate" class="primary full">'+action+'</button>'+
    '<button id="laterUpdate" class="subbtn full">Later</button>');
  $("laterUpdate").onclick=()=>dialog.close();
  $("installUpdate").onclick=async()=>{
    if(locked||syncing||loading)return;
    locked=true;
    popup("Updating Drift",'<p role="status">Downloading and verifying Drift '+h(version)+'…</p>');
    $("dismiss").hidden=true;
    try{
      await request("installUpdate",{name:version});
      dialog.close();
    }catch(error){
      popup("Update paused","<p>"+h(error.message)+'</p><button id="retryUpdate" class="secondary full">Try again</button>');
      $("retryUpdate").onclick=showUpdate;
    }finally{locked=false;}
  };
}
if(native)setTimeout(()=>checkForUpdate(false),2300);
