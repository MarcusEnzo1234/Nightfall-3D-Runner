/* Nightfall 3D Runner (Horror Survival)
   - Pure WebGL (no external libs)
   - Procedural forest illusion + fog
   - Zombie chase, stamina sprint, flashlight battery + flicker
   - Pickups (coins, battery, flare)
   - Menus/options + mobile controls
   - HTML audio elements with WAV data URIs generated in code (no missing files)
*/

(() => {
  "use strict";

  // ---------------------------
  // Utilities
  // ---------------------------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const now = () => performance.now();

  // Seeded-ish random for stable feel
  let rngState = 1337;
  const rand = () => (rngState = (rngState * 1664525 + 1013904223) >>> 0) / 4294967296;
  const randRange = (a, b) => lerp(a, b, rand());

  // ---------------------------
  // DOM
  // ---------------------------
  const canvas = document.getElementById("gl");
  const hud = document.getElementById("hud");
  const menu = document.getElementById("menu");
  const options = document.getElementById("options");
  const credits = document.getElementById("credits");
  const gameover = document.getElementById("gameover");
  const jumpscare = document.getElementById("jumpscare");
  const darkness = document.getElementById("darkness");
  const shakeLayer = document.getElementById("shake");
  const mobileControls = document.getElementById("mobileControls");

  const scoreEl = document.getElementById("score");
  const coinsEl = document.getElementById("coins");
  const bestEl = document.getElementById("best");

  const staminaFill = document.getElementById("staminaFill");
  const batteryFill = document.getElementById("batteryFill");
  const zombieFill = document.getElementById("zombieFill");

  const hint = document.getElementById("hint");

  const startBtn = document.getElementById("startBtn");
  const optionsBtn = document.getElementById("optionsBtn");
  const creditsBtn = document.getElementById("creditsBtn");

  const optBack = document.getElementById("optBack");
  const credBack = document.getElementById("credBack");

  const restartBtn = document.getElementById("restartBtn");
  const menuBtn = document.getElementById("menuBtn");

  const vol = document.getElementById("vol");
  const volVal = document.getElementById("volVal");
  const sens = document.getElementById("sens");
  const sensVal = document.getElementById("sensVal");
  const laneModeSel = document.getElementById("laneMode");
  const dayNightSel = document.getElementById("dayNight");
  const fogSel = document.getElementById("fog");

  const goScore = document.getElementById("goScore");
  const goBest = document.getElementById("goBest");

  // Mobile buttons
  const btnLeft = document.getElementById("btnLeft");
  const btnRight = document.getElementById("btnRight");
  const btnSprint = document.getElementById("btnSprint");
  const btnFlash = document.getElementById("btnFlash");

  // Audio elements
  const aFoot = document.getElementById("sfxFoot");
  const aGrowl = document.getElementById("sfxGrowl");
  const aPickup = document.getElementById("sfxPickup");
  const aJump = document.getElementById("sfxJump");
  const aBreath = document.getElementById("sfxBreath");
  const aHeart = document.getElementById("sfxHeart");

  // ---------------------------
  // Settings (localStorage)
  // ---------------------------
  const LS_SETTINGS = "nightfall_settings_v1";
  const LS_BEST = "nightfall_best_v1";

  const defaultSettings = {
    volume: 0.85,
    sensitivity: 1.35,
    laneMode: "lanes",   // "lanes" or "free"
    dayNight: "night",   // "night" or "day"
    fog: "high"          // "high" or "low"
  };

  let settings = loadSettings();
  function loadSettings() {
    try {
      const raw = localStorage.getItem(LS_SETTINGS);
      if (!raw) return { ...defaultSettings };
      const obj = JSON.parse(raw);
      return { ...defaultSettings, ...obj };
    } catch {
      return { ...defaultSettings };
    }
  }
  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch {}
  }

  let bestScore = 0;
  try { bestScore = Number(localStorage.getItem(LS_BEST) || "0") || 0; } catch {}
  bestEl.textContent = String(bestScore);

  // Bind settings UI
  vol.value = String(settings.volume);
  sens.value = String(settings.sensitivity);
  laneModeSel.value = settings.laneMode;
  dayNightSel.value = settings.dayNight;
  fogSel.value = settings.fog;

  const syncOptLabels = () => {
    volVal.textContent = `${Math.round(settings.volume * 100)}%`;
    sensVal.textContent = `${settings.sensitivity.toFixed(2)}x`;
  };
  syncOptLabels();

  vol.addEventListener("input", () => {
    settings.volume = Number(vol.value);
    syncOptLabels();
    applyVolumes();
    saveSettings();
  });
  sens.addEventListener("input", () => {
    settings.sensitivity = Number(sens.value);
    syncOptLabels();
    saveSettings();
  });
  laneModeSel.addEventListener("change", () => {
    settings.laneMode = laneModeSel.value;
    saveSettings();
  });
  dayNightSel.addEventListener("change", () => {
    settings.dayNight = dayNightSel.value;
    saveSettings();
  });
  fogSel.addEventListener("change", () => {
    settings.fog = fogSel.value;
    saveSettings();
  });

  // ---------------------------
  // Audio (WAV data URIs)
  // ---------------------------
  function makeWavDataURI({ seconds = 0.25, sampleRate = 22050, gen }) {
    const n = Math.max(1, Math.floor(seconds * sampleRate));
    const samples = new Float32Array(n);
    for (let i = 0; i < n; i++) samples[i] = clamp(gen(i / sampleRate, i, n), -1, 1);

    // 16-bit PCM
    const bytesPerSample = 2;
    const dataSize = n * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true);  // PCM format
    view.setUint16(22, 1, true);  // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    let off = 44;
    for (let i = 0; i < n; i++) {
      const s = Math.round(samples[i] * 32767);
      view.setInt16(off, s, true);
      off += 2;
    }

    // Base64 encode
    const u8 = new Uint8Array(buffer);
    let bin = "";
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return "data:audio/wav;base64," + btoa(bin);
  }

  function buildAudio() {
    // Footstep: quick thump + subtle grit
    aFoot.src = makeWavDataURI({
      seconds: 0.12,
      gen: (t) => {
        const env = Math.exp(-t * 35);
        const thump = Math.sin(2 * Math.PI * 85 * t) * env;
        const grit = (rand() * 2 - 1) * env * 0.22;
        return (thump * 0.85 + grit) * 0.65;
      }
    });

    // Growl loop: low rumble + noise
    aGrowl.src = makeWavDataURI({
      seconds: 1.0,
      gen: (t) => {
        const rum = Math.sin(2 * Math.PI * 44 * t) * 0.5 + Math.sin(2 * Math.PI * 22 * t) * 0.35;
        const n = (rand() * 2 - 1) * 0.25;
        const wob = Math.sin(2 * Math.PI * 1.2 * t) * 0.25 + 0.75;
        return (rum + n) * 0.45 * wob;
      }
    });

    // Pickup: bright ping
    aPickup.src = makeWavDataURI({
      seconds: 0.18,
      gen: (t) => {
        const env = Math.exp(-t * 18);
        const f = 860 + 420 * Math.exp(-t * 14);
        return Math.sin(2 * Math.PI * f * t) * env * 0.75;
      }
    });

    // Jumpscare: loud burst + noise
    aJump.src = makeWavDataURI({
      seconds: 0.85,
      gen: (t) => {
        const env = Math.exp(-t * 2.5);
        const shr = Math.sin(2 * Math.PI * (220 + 220 * Math.sin(2 * Math.PI * 6 * t)) * t);
        const n = (rand() * 2 - 1);
        return (shr * 0.8 + n * 0.9) * env * 0.9;
      }
    });

    // Breathing (when stamina empty): whooshy
    aBreath.src = makeWavDataURI({
      seconds: 0.55,
      gen: (t) => {
        const env = smoothstep(0.0, 0.08, t) * (1 - smoothstep(0.45, 0.55, t));
        const n = (rand() * 2 - 1) * 0.9;
        const low = Math.sin(2 * Math.PI * 90 * t) * 0.15;
        return (n * 0.38 + low) * env;
      }
    });

    // Heartbeat loop: double thump
    aHeart.src = makeWavDataURI({
      seconds: 0.9,
      gen: (t) => {
        const beat = (p) => Math.exp(-Math.pow((t - p) * 18, 2));
        const env = beat(0.15) + beat(0.35) * 0.85;
        const th = Math.sin(2 * Math.PI * 70 * t) * env;
        return th * 0.65;
      }
    });

    applyVolumes();
  }

  function applyVolumes() {
    const v = settings.volume;
    const set = (a, m) => { a.volume = clamp(v * m, 0, 1); };
    set(aFoot, 0.75);
    set(aGrowl, 0.65);
    set(aPickup, 0.85);
    set(aJump, 1.0);
    set(aBreath, 0.75);
    set(aHeart, 0.55);
  }

  buildAudio();

  // Some browsers require user gesture before audio play; we "unlock" on first click/tap.
  let audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    // tiny play/pause to unlock
    const audios = [aFoot, aGrowl, aPickup, aJump, aBreath, aHeart];
    audios.forEach(a => {
      a.currentTime = 0;
      a.play().then(() => { a.pause(); a.currentTime = 0; }).catch(() => {});
    });
  }
  window.addEventListener("pointerdown", unlockAudio, { once: true });

  // ---------------------------
  // Input
  // ---------------------------
  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (["ArrowLeft","ArrowRight","Space"].includes(e.code)) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  const input = {
    left: false, right: false,
    sprint: false,
    flashToggle: false
  };

  function updateInput() {
    const left = keys.has("KeyA") || keys.has("ArrowLeft");
    const right = keys.has("KeyD") || keys.has("ArrowRight");
    const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
    input.left = left;
    input.right = right;
    input.sprint = sprint;
  }

  // Flashlight toggle on keypress (edge)
  let prevF = false;
  function handleFlashToggle() {
    const f = keys.has("KeyF");
    input.flashToggle = f && !prevF;
    prevF = f;
  }

  // Mobile controls
  const isMobileLike = () => matchMedia("(max-width: 900px)").matches || ("ontouchstart" in window);
  function showMobileControls(show) {
    mobileControls.classList.toggle("hidden", !show);
    hint.textContent = show
      ? "Tap ◀▶ • Hold SPRINT • Tap FLASH"
      : "A/D or ◀▶ = Move • Shift = Sprint • F = Flashlight";
  }

  const touchState = { left:false, right:false, sprint:false };
  const bindHold = (btn, onDown, onUp) => {
    btn.addEventListener("pointerdown", (e) => { e.preventDefault(); onDown(); });
    btn.addEventListener("pointerup", (e) => { e.preventDefault(); onUp(); });
    btn.addEventListener("pointercancel", (e) => { e.preventDefault(); onUp(); });
    btn.addEventListener("pointerleave", (e) => { e.preventDefault(); onUp(); });
  };
  bindHold(btnLeft, () => touchState.left = true, () => touchState.left = false);
  bindHold(btnRight, () => touchState.right = true, () => touchState.right = false);
  bindHold(btnSprint, () => touchState.sprint = true, () => touchState.sprint = false);
  btnFlash.addEventListener("click", () => { input.flashToggle = true; });

  // ---------------------------
  // WebGL minimal renderer
  // ---------------------------
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) {
    alert("WebGL not supported in this browser.");
    return;
  }

  // Resize
  function resize() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const w = Math.floor(canvas.clientWidth * dpr);
    const h = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  window.addEventListener("resize", resize);

  // Shaders with distance fog + simple lighting
  const vs = `
    attribute vec3 aPos;
    attribute vec3 aNor;

    uniform mat4 uProj;
    uniform mat4 uView;
    uniform mat4 uModel;

    varying vec3 vNor;
    varying vec3 vWorld;
    varying float vDist;

    void main(){
      vec4 wpos = uModel * vec4(aPos, 1.0);
      vWorld = wpos.xyz;
      vNor = mat3(uModel) * aNor;

      vec4 vpos = uView * wpos;
      vDist = length(vpos.xyz);
      gl_Position = uProj * vpos;
    }
  `;

  const fs = `
    precision mediump float;

    varying vec3 vNor;
    varying vec3 vWorld;
    varying float vDist;

    uniform vec3 uCam;
    uniform vec3 uBaseColor;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform float uAmbient;
    uniform float uFlashOn;
    uniform vec3 uFlashPos;
    uniform vec3 uFlashDir;

    void main(){
      vec3 n = normalize(vNor);
      vec3 lightDir = normalize(vec3(-0.35, 0.9, 0.2));
      float diff = max(dot(n, lightDir), 0.0);

      // Flashlight: cone-ish boost
      vec3 toP = vWorld - uFlashPos;
      float d = length(toP);
      vec3 tp = normalize(toP);
      float cone = max(dot(tp, normalize(uFlashDir)), 0.0);
      float spot = smoothstep(0.55, 0.95, cone) * (1.0 / (1.0 + d * 0.08));
      float flash = uFlashOn * spot * 1.35;

      float lit = uAmbient + diff * 0.65 + flash;
      vec3 col = uBaseColor * lit;

      // Fog
      float f = smoothstep(uFogNear, uFogFar, vDist);
      col = mix(col, uFogColor, f);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      throw new Error("Shader compile failed");
    }
    return s;
  }
  function program(vsSrc, fsSrc) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(p));
      throw new Error("Program link failed");
    }
    return p;
  }

  const prog = program(vs, fs);
  gl.useProgram(prog);

  const loc = {
    aPos: gl.getAttribLocation(prog, "aPos"),
    aNor: gl.getAttribLocation(prog, "aNor"),
    uProj: gl.getUniformLocation(prog, "uProj"),
    uView: gl.getUniformLocation(prog, "uView"),
    uModel: gl.getUniformLocation(prog, "uModel"),
    uCam: gl.getUniformLocation(prog, "uCam"),
    uBaseColor: gl.getUniformLocation(prog, "uBaseColor"),
    uFogColor: gl.getUniformLocation(prog, "uFogColor"),
    uFogNear: gl.getUniformLocation(prog, "uFogNear"),
    uFogFar: gl.getUniformLocation(prog, "uFogFar"),
    uAmbient: gl.getUniformLocation(prog, "uAmbient"),
    uFlashOn: gl.getUniformLocation(prog, "uFlashOn"),
    uFlashPos: gl.getUniformLocation(prog, "uFlashPos"),
    uFlashDir: gl.getUniformLocation(prog, "uFlashDir")
  };

  // ---------------------------
  // Minimal matrix math
  // ---------------------------
  function mat4() { return new Float32Array(16); }
  function mat4Identity(o) {
    o.set([1,0,0,0,  0,1,0,0,  0,0,1,0,  0,0,0,1]);
    return o;
  }
  function mat4Mul(o, a, b) {
    const out = o;
    const a00=a[0],a01=a[1],a02=a[2],a03=a[3];
    const a10=a[4],a11=a[5],a12=a[6],a13=a[7];
    const a20=a[8],a21=a[9],a22=a[10],a23=a[11];
    const a30=a[12],a31=a[13],a32=a[14],a33=a[15];

    const b00=b[0],b01=b[1],b02=b[2],b03=b[3];
    const b10=b[4],b11=b[5],b12=b[6],b13=b[7];
    const b20=b[8],b21=b[9],b22=b[10],b23=b[11];
    const b30=b[12],b31=b[13],b32=b[14],b33=b[15];

    out[0]=a00*b00+a10*b01+a20*b02+a30*b03;
    out[1]=a01*b00+a11*b01+a21*b02+a31*b03;
    out[2]=a02*b00+a12*b01+a22*b02+a32*b03;
    out[3]=a03*b00+a13*b01+a23*b02+a33*b03;

    out[4]=a00*b10+a10*b11+a20*b12+a30*b13;
    out[5]=a01*b10+a11*b11+a21*b12+a31*b13;
    out[6]=a02*b10+a12*b11+a22*b12+a32*b13;
    out[7]=a03*b10+a13*b11+a23*b12+a33*b13;

    out[8]=a00*b20+a10*b21+a20*b22+a30*b23;
    out[9]=a01*b20+a11*b21+a21*b22+a31*b23;
    out[10]=a02*b20+a12*b21+a22*b22+a32*b23;
    out[11]=a03*b20+a13*b21+a23*b22+a33*b23;

    out[12]=a00*b30+a10*b31+a20*b32+a30*b33;
    out[13]=a01*b30+a11*b31+a21*b32+a31*b33;
    out[14]=a02*b30+a12*b31+a22*b32+a32*b33;
    out[15]=a03*b30+a13*b31+a23*b32+a33*b33;
    return out;
  }
  function mat4Translate(o, x,y,z) {
    mat4Identity(o);
    o[12]=x; o[13]=y; o[14]=z;
    return o;
  }
  function mat4Scale(o, x,y,z) {
    mat4Identity(o);
    o[0]=x; o[5]=y; o[10]=z;
    return o;
  }
  function mat4RotateY(o, a) {
    mat4Identity(o);
    const c=Math.cos(a), s=Math.sin(a);
    o[0]=c; o[2]=s;
    o[8]=-s; o[10]=c;
    return o;
  }
  function mat4RotateX(o, a) {
    mat4Identity(o);
    const c=Math.cos(a), s=Math.sin(a);
    o[5]=c; o[6]=-s;
    o[9]=s; o[10]=c;
    return o;
  }
  function mat4Perspective(o, fovy, aspect, near, far){
    const f = 1 / Math.tan(fovy/2);
    o[0]=f/aspect; o[1]=0; o[2]=0; o[3]=0;
    o[4]=0; o[5]=f; o[6]=0; o[7]=0;
    o[8]=0; o[9]=0; o[10]=(far+near)/(near-far); o[11]=-1;
    o[12]=0; o[13]=0; o[14]=(2*far*near)/(near-far); o[15]=0;
    return o;
  }
  function vec3(x=0,y=0,z=0){ return new Float32Array([x,y,z]); }
  function vec3Sub(o,a,b){ o[0]=a[0]-b[0]; o[1]=a[1]-b[1]; o[2]=a[2]-b[2]; return o; }
  function vec3Cross(o,a,b){
    const ax=a[0],ay=a[1],az=a[2], bx=b[0],by=b[1],bz=b[2];
    o[0]=ay*bz-az*by; o[1]=az*bx-ax*bz; o[2]=ax*by-ay*bx;
    return o;
  }
  function vec3Norm(o,a){
    const x=a[0],y=a[1],z=a[2];
    const d=Math.hypot(x,y,z)||1;
    o[0]=x/d; o[1]=y/d; o[2]=z/d; return o;
  }
  function mat4LookAt(o, eye, target, up){
    const z = vec3(); vec3Sub(z, eye, target); vec3Norm(z, z);
    const x = vec3(); vec3Cross(x, up, z); vec3Norm(x, x);
    const y = vec3(); vec3Cross(y, z, x);

    o[0]=x[0]; o[1]=y[0]; o[2]=z[0]; o[3]=0;
    o[4]=x[1]; o[5]=y[1]; o[6]=z[1]; o[7]=0;
    o[8]=x[2]; o[9]=y[2]; o[10]=z[2]; o[11]=0;
    o[12]=-(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]);
    o[13]=-(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]);
    o[14]=-(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]);
    o[15]=1;
    return o;
  }

  // ---------------------------
  // Geometry (cube + low poly cylinder-ish)
  // ---------------------------
  function createCube() {
    // Positions and normals for a unit cube centered at origin
    const p = [];
    const n = [];
    const faces = [
      // +X
      { nor:[1,0,0],  v:[[.5,-.5,-.5],[.5,-.5,.5],[.5,.5,.5],[.5,.5,-.5]] },
      // -X
      { nor:[-1,0,0], v:[[-.5,-.5,.5],[-.5,-.5,-.5],[-.5,.5,-.5],[-.5,.5,.5]] },
      // +Y
      { nor:[0,1,0],  v:[[-.5,.5,-.5],[.5,.5,-.5],[.5,.5,.5],[-.5,.5,.5]] },
      // -Y
      { nor:[0,-1,0], v:[[-.5,-.5,.5],[.5,-.5,.5],[.5,-.5,-.5],[-.5,-.5,-.5]] },
      // +Z
      { nor:[0,0,1],  v:[[-.5,-.5,.5],[-.5,.5,.5],[.5,.5,.5],[.5,-.5,.5]] },
      // -Z
      { nor:[0,0,-1], v:[[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,-.5]] },
    ];
    for (const f of faces) {
      const v = f.v;
      // two triangles: 0-1-2 and 0-2-3
      const idx = [0,1,2, 0,2,3];
      for (let k=0;k<idx.length;k++){
        const vv = v[idx[k]];
        p.push(vv[0],vv[1],vv[2]);
        n.push(f.nor[0],f.nor[1],f.nor[2]);
      }
    }
    return { p: new Float32Array(p), n: new Float32Array(n), count: p.length/3 };
  }

  function createCylinder(segments=10) {
    // Very simple low-poly "cylinder" (open ends), radius 0.5, height 1 centered at origin
    const p = [];
    const n = [];
    const h0=-0.5, h1=0.5, r=0.5;
    for (let i=0;i<segments;i++){
      const a0 = (i/segments)*Math.PI*2;
      const a1 = ((i+1)/segments)*Math.PI*2;
      const x0 = Math.cos(a0)*r, z0 = Math.sin(a0)*r;
      const x1 = Math.cos(a1)*r, z1 = Math.sin(a1)*r;

      // two triangles for quad
      const quad = [
        [x0,h0,z0,  x0,0,z0],
        [x1,h0,z1,  x1,0,z1],
        [x1,h1,z1,  x1,0,z1],

        [x0,h0,z0,  x0,0,z0],
        [x1,h1,z1,  x1,0,z1],
        [x0,h1,z0,  x0,0,z0],
      ];
      for (const v of quad){
        p.push(v[0],v[1],v[2]);
        n.push(v[3],v[4],v[5]);
      }
    }
    return { p: new Float32Array(p), n: new Float32Array(n), count: p.length/3 };
  }

  const GEO = {
    cube: createCube(),
    cyl: createCylinder(12)
  };

  function makeMesh(geo){
    const vao = { vboPos: gl.createBuffer(), vboNor: gl.createBuffer(), count: geo.count };
    gl.bindBuffer(gl.ARRAY_BUFFER, vao.vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, geo.p, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, vao.vboNor);
    gl.bufferData(gl.ARRAY_BUFFER, geo.n, gl.STATIC_DRAW);
    return vao;
  }

  const MESH = {
    cube: makeMesh(GEO.cube),
    cyl: makeMesh(GEO.cyl)
  };

  function drawMesh(mesh, modelMat, color){
    gl.uniformMatrix4fv(loc.uModel, false, modelMat);
    gl.uniform3f(loc.uBaseColor, color[0], color[1], color[2]);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboPos);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vboNor);
    gl.enableVertexAttribArray(loc.aNor);
    gl.vertexAttribPointer(loc.aNor, 3, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  // ---------------------------
  // Game State
  // ---------------------------
  const STATE = { MENU:0, PLAY:1, OVER:2, OPTIONS:3, CREDITS:4, JUMPSCARE:5 };
  let state = STATE.MENU;

  const world = {
    speed: 6.0,
    baseSpeed: 6.0,
    sprintBonus: 3.25,
    difficulty: 0,
    timeAlive: 0
  };

  const player = {
    x: 0,
    xTarget: 0,
    lane: 1, // 0,1,2
    y: 0,
    stamina: 1,
    staminaRegen: 0.22,
    staminaDrain: 0.35,
    exhausted: 0, // seconds left
    footTimer: 0
  };

  const light = {
    on: true,
    battery: 1,
    drain: 0.10,
    recharge: 0.03,
    flicker: 0,
    flickerTimer: 0
  };

  const zombie = {
    gap: 22.0,          // distance behind player
    gapMin: 0.0,
    gapMax: 24.0,
    baseClose: 0.7,     // meters/sec closing baseline
    closeBoost: 0.85,   // extra when you're weak
    pushBack: 0.0,      // temporary repelled
    growlIntensity: 0.0
  };

  let score = 0;
  let coins = 0;
  let shield = 0; // optional medkit-like protection (0/1)
  let running = false;

  // Environment objects (move toward camera, recycle)
  const groundSegs = [];
  const trees = [];
  const pickups = [];

  const LANE_X = [-2.1, 0, 2.1];

  // Visual params
  const vis = {
    fogColor: [0.05, 0.06, 0.08],
    fogNear: 6.0,
    fogFar: 26.0,
    ambient: 0.20,
    skyTint: [0.07, 0.09, 0.13]
  };

  // ---------------------------
  // Procedural world setup
  // ---------------------------
  function resetWorld() {
    rngState = 1337;
    world.speed = 6.0;
    world.baseSpeed = 6.0;
    world.difficulty = 0;
    world.timeAlive = 0;

    player.x = 0;
    player.xTarget = 0;
    player.lane = 1;
    player.stamina = 1;
    player.exhausted = 0;
    player.footTimer = 0;

    light.on = true;
    light.battery = 1;
    light.flicker = 0;
    light.flickerTimer = 0;

    zombie.gap = 22.0;
    zombie.pushBack = 0;
    zombie.growlIntensity = 0;

    score = 0;
    coins = 0;
    shield = 0;

    groundSegs.length = 0;
    trees.length = 0;
    pickups.length = 0;

    // ground segments: 20 pieces
    const segLen = 3.0;
    for (let i=0;i<22;i++){
      groundSegs.push({ z: -i*segLen, len: segLen });
    }

    // trees: spawn a bunch ahead
    for (let i=0;i<88;i++){
      spawnTree(-randRange(6, 78));
    }

    // initial pickups
    for (let i=0;i<18;i++){
      spawnPickup(-randRange(10, 70));
    }

    applyModeVisuals(); // day/night & fog settings
    updateHUD(true);
  }

  function spawnTree(z) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * randRange(3.4, 6.4);
    const scale = randRange(0.9, 1.7);
    const tilt = randRange(-0.15, 0.15);
    const kind = rand() < 0.65 ? "pine" : "dead";
    trees.push({ x, z, scale, tilt, kind });
  }

  function spawnPickup(z) {
    // Weighted types
    const r = rand();
    let type = "coin";
    if (r > 0.78) type = "battery";
    if (r > 0.92) type = "flare"; // rare
    const lane = Math.floor(randRange(0,3));
    const x = settings.laneMode === "free" ? randRange(-2.4, 2.4) : LANE_X[lane];
    pickups.push({ x, z, type, alive: true, spin: randRange(0, Math.PI*2) });
  }

  function applyModeVisuals() {
    const isDay = settings.dayNight === "day";
    const fogHigh = settings.fog === "high";

    if (isDay) {
      vis.fogColor = [0.14, 0.16, 0.18];
      vis.ambient = 0.38;
      vis.fogNear = fogHigh ? 10.0 : 14.0;
      vis.fogFar = fogHigh ? 34.0 : 42.0;
      vis.skyTint = [0.20, 0.22, 0.24];
    } else {
      vis.fogColor = [0.05, 0.06, 0.08];
      vis.ambient = 0.18;
      vis.fogNear = fogHigh ? 6.0 : 9.0;
      vis.fogFar = fogHigh ? 26.0 : 32.0;
      vis.skyTint = [0.06, 0.08, 0.12];
    }
  }

  // ---------------------------
  // UI state helpers
  // ---------------------------
  function showScreen(scr) {
    menu.classList.add("hidden");
    options.classList.add("hidden");
    credits.classList.add("hidden");
    gameover.classList.add("hidden");
    jumpscare.classList.add("hidden");

    if (scr === "menu") menu.classList.remove("hidden");
    if (scr === "options") options.classList.remove("hidden");
    if (scr === "credits") credits.classList.remove("hidden");
    if (scr === "gameover") gameover.classList.remove("hidden");
    if (scr === "jumpscare") jumpscare.classList.remove("hidden");
  }

  function setPlayingUI(on) {
    hud.classList.toggle("hidden", !on);
    showMobileControls(on && isMobileLike());
  }

  // ---------------------------
  // Button events
  // ---------------------------
  startBtn.addEventListener("click", () => {
    unlockAudio();
    startGame();
  });
  optionsBtn.addEventListener("click", () => {
    unlockAudio();
    state = STATE.OPTIONS;
    showScreen("options");
  });
  creditsBtn.addEventListener("click", () => {
    unlockAudio();
    state = STATE.CREDITS;
    showScreen("credits");
  });
  optBack.addEventListener("click", () => {
    applyModeVisuals();
    state = STATE.MENU;
    showScreen("menu");
  });
  credBack.addEventListener("click", () => {
    state = STATE.MENU;
    showScreen("menu");
  });

  restartBtn.addEventListener("click", () => startGame());
  menuBtn.addEventListener("click", () => {
    stopSustainedAudio();
    state = STATE.MENU;
    setPlayingUI(false);
    showScreen("menu");
  });

  function startGame() {
    resetWorld();
    state = STATE.PLAY;
    setPlayingUI(true);
    showScreen(null);
    running = true;

    // Start growl (quiet at first) and heartbeat (only when close, but preload loop)
    try { aGrowl.currentTime = 0; aGrowl.play().catch(()=>{}); } catch {}
    try { aHeart.currentTime = 0; aHeart.pause(); } catch {}
  }

  function stopSustainedAudio() {
    try { aGrowl.pause(); aGrowl.currentTime = 0; } catch {}
    try { aHeart.pause(); aHeart.currentTime = 0; } catch {}
  }

  // ---------------------------
  // HUD update
  // ---------------------------
  function updateHUD(force=false) {
    scoreEl.textContent = String(score);
    coinsEl.textContent = String(coins);
    bestEl.textContent = String(bestScore);

    staminaFill.style.width = `${Math.round(clamp(player.stamina,0,1)*100)}%`;
    batteryFill.style.width = `${Math.round(clamp(light.battery,0,1)*100)}%`;

    // Zombie meter: 0 far -> 1 close
    const zClose = 1 - clamp(zombie.gap / zombie.gapMax, 0, 1);
    zombieFill.style.width = `${Math.round(zClose*100)}%`;

    // Darkness overlay based on flashlight + day/night + battery
    const isDay = settings.dayNight === "day";
    const baseDark = isDay ? 0.20 : 0.42;
    const offBoost = light.on ? 0.0 : 0.28;
    const lowBat = smoothstep(0.25, 0.0, light.battery) * (light.on ? 0.10 : 0.18);
    const nearFear = smoothstep(0.45, 0.90, zClose) * 0.10;
    const d = clamp(baseDark + offBoost + lowBat + nearFear, 0.10, 0.82);
    darkness.style.background = `rgba(0,0,0,${d.toFixed(3)})`;
  }

  // ---------------------------
  // Game mechanics update
  // ---------------------------
  function update(dt) {
    if (state !== STATE.PLAY) return;

    world.timeAlive += dt;
    world.difficulty += dt * 0.035; // ramps up slowly

    // Input
    updateInput();
    handleFlashToggle();

    // Merge mobile touches
    if (isMobileLike()) {
      input.left = input.left || touchState.left;
      input.right = input.right || touchState.right;
      input.sprint = input.sprint || touchState.sprint;
    }

    // Flashlight toggle
    if (input.flashToggle) {
      light.on = !light.on;
      input.flashToggle = false;
    }

    // Player movement: lanes or free
    const sensFactor = settings.sensitivity;
    const xSpeed = 8.5 * sensFactor;

    if (settings.laneMode === "lanes") {
      if (input.left) player.lane = clamp(player.lane - 1, 0, 2);
      if (input.right) player.lane = clamp(player.lane + 1, 0, 2);
      player.xTarget = LANE_X[player.lane];
      player.x = lerp(player.x, player.xTarget, 1 - Math.exp(-dt * xSpeed));
    } else {
      const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      player.x += dir * dt * xSpeed * 1.2;
      player.x = clamp(player.x, -2.6, 2.6);
      player.xTarget = player.x;
    }

    // Sprint + stamina
    const canSprint = player.exhausted <= 0 && player.stamina > 0.03;
    const sprinting = input.sprint && canSprint;

    if (sprinting) {
      player.stamina = clamp(player.stamina - player.staminaDrain * dt, 0, 1);
    } else {
      player.stamina = clamp(player.stamina + player.staminaRegen * dt, 0, 1);
    }

    if (player.stamina <= 0.001 && player.exhausted <= 0) {
      player.exhausted = 1.2; // forced slow period
      try { aBreath.currentTime = 0; aBreath.play().catch(()=>{}); } catch {}
    }
    if (player.exhausted > 0) player.exhausted -= dt;

    // Speed calc
    const isDay = settings.dayNight === "day";
    const modeSpeedBoost = isDay ? 0.65 : 0.0; // day: faster overall
    const diffBoost = Math.min(4.2, world.difficulty * 1.25);
    const exhaustedSlow = player.exhausted > 0 ? 0.65 : 1.0;
    const sprintMult = sprinting ? 1.0 : 0.0;

    world.baseSpeed = 6.0 + diffBoost + modeSpeedBoost;
    world.speed = (world.baseSpeed + world.sprintBonus * sprintMult) * exhaustedSlow;

    // Flashlight battery + flicker
    if (light.on) {
      light.battery = clamp(light.battery - light.drain * dt, 0, 1);
    } else {
      // slow recharge if off (helps a bit even without pickups)
      light.battery = clamp(light.battery + light.recharge * dt * (isDay ? 1.25 : 1.0), 0, 1);
    }

    // Flicker when low
    const low = light.battery < 0.22 && light.on;
    if (low) {
      light.flickerTimer -= dt;
      if (light.flickerTimer <= 0) {
        light.flickerTimer = randRange(0.03, 0.12);
        light.flicker = rand() < 0.55 ? 1 : 0;
      }
    } else {
      light.flicker = 0;
      light.flickerTimer = 0;
    }

    // Environment scrolling
    const dz = world.speed * dt;

    // ground recycle
    const segLen = 3.0;
    for (const g of groundSegs) g.z += dz;
    // find the furthest back and recycle those past camera (z>+6)
    let minZ = Infinity;
    for (const g of groundSegs) minZ = Math.min(minZ, g.z);
    for (const g of groundSegs) {
      if (g.z > 6) {
        g.z = minZ - segLen;
        minZ = Math.min(minZ, g.z);
      }
    }

    // trees recycle (illusion: they scale up as they approach)
    for (const t of trees) t.z += dz;
    for (let i=0;i<trees.length;i++){
      if (trees[i].z > 7) {
        trees.splice(i,1);
        spawnTree(-randRange(60, 85));
        i--;
      }
    }

    // pickups
    for (const p of pickups) {
      if (!p.alive) continue;
      p.z += dz;
      p.spin += dt * 2.3;
      // collected?
      const dx = p.x - player.x;
      const dzp = p.z - 0; // player at z=0
      if (Math.abs(dzp) < 0.9 && Math.abs(dx) < 1.0) {
        p.alive = false;
        onPickup(p.type);
      }
      // recycle
      if (p.z > 8) p.alive = false;
    }
    // spawn new pickups to keep density
    if (pickups.filter(p => p.alive).length < 10) {
      spawnPickup(-randRange(40, 85));
    }

    // Zombie pursuit logic
    const weak = (player.exhausted > 0 || player.stamina < 0.14) ? 1 : 0;
    const noLight = (!light.on || light.battery <= 0.02 || light.flicker === 1) ? 1 : 0;

    const closeRate = zombie.baseClose
      + world.difficulty * 0.12
      + weak * zombie.closeBoost
      + noLight * 0.55
      + (isDay ? 0.20 : 0);

    // If sprinting well: tiny push back
    const sprintHelp = sprinting ? 0.45 : 0.0;

    // flare push back decays
    if (zombie.pushBack > 0) {
      zombie.gap = clamp(zombie.gap + dt * 2.4, 0, zombie.gapMax);
      zombie.pushBack -= dt;
    } else {
      zombie.gap = clamp(zombie.gap - dt * (closeRate - sprintHelp), zombie.gapMin, zombie.gapMax);
    }

    // Distance meter intensity
    const zClose = 1 - clamp(zombie.gap / zombie.gapMax, 0, 1);

    // Growl + heartbeat intensity
    zombie.growlIntensity = lerp(zombie.growlIntensity, zClose, 1 - Math.exp(-dt*3.0));

    // growl volume scales with closeness
    aGrowl.volume = clamp(settings.volume * 0.20 + settings.volume * 0.55 * zombie.growlIntensity, 0, 1);

    // heartbeat engages when close
    const heartOn = zClose > 0.55;
    if (heartOn) {
      if (aHeart.paused) { try { aHeart.currentTime = 0; aHeart.play().catch(()=>{}); } catch {} }
      aHeart.volume = clamp(settings.volume * (0.15 + 0.55 * (zClose - 0.55) / 0.45), 0, 1);
    } else {
      if (!aHeart.paused) { try { aHeart.pause(); aHeart.currentTime = 0; } catch {} }
    }

    // Screen shake when very close
    const shake = smoothstep(0.68, 0.98, zClose);
    if (shake > 0.001) {
      const sx = (rand()*2-1) * 6 * shake;
      const sy = (rand()*2-1) * 4 * shake;
      shakeLayer.style.transform = `translate(${sx.toFixed(2)}px, ${sy.toFixed(2)}px)`;
    } else {
      shakeLayer.style.transform = "translate(0px,0px)";
    }

    // Score ramp
    score += Math.floor(dt * (12 + world.speed * 2.4));
    if (score > bestScore) {
      bestScore = score;
      try { localStorage.setItem(LS_BEST, String(bestScore)); } catch {}
    }

    // Footsteps sfx (faster when sprinting)
    player.footTimer -= dt;
    const footRate = sprinting ? 0.20 : 0.32;
    if (player.footTimer <= 0) {
      player.footTimer = footRate;
      try { aFoot.currentTime = 0; aFoot.play().catch(()=>{}); } catch {}
    }

    // Caught?
    if (zombie.gap <= 0.02) {
      if (shield > 0) {
        shield = 0;
        zombie.gap = 6.5; // second chance
        zombie.pushBack = 0.7;
      } else {
        triggerJumpscare();
        return;
      }
    }

    updateHUD();
  }

  function onPickup(type) {
    // small SFX
    try { aPickup.currentTime = 0; aPickup.play().catch(()=>{}); } catch {}

    if (type === "coin") {
      coins += 1;
      score += 120;
    } else if (type === "battery") {
      light.battery = clamp(light.battery + 0.48, 0, 1);
      score += 220;
    } else if (type === "flare") {
      zombie.pushBack = 1.2;
      zombie.gap = clamp(zombie.gap + 3.5, 0, zombie.gapMax);
      score += 360;
    }
  }

  function triggerJumpscare() {
    state = STATE.JUMPSCARE;
    running = false;

    // stop input influence and slam overlay
    showScreen("jumpscare");
    jumpscare.classList.remove("hidden");

    // loud sound
    try { aJump.currentTime = 0; aJump.play().catch(()=>{}); } catch {}

    // Freeze for 1.2s then game over
    setTimeout(() => {
      jumpscare.classList.add("hidden");
      endGame();
    }, 1200);
  }

  function endGame() {
    stopSustainedAudio();
    state = STATE.OVER;
    setPlayingUI(false);

    goScore.textContent = String(score);
    goBest.textContent = String(bestScore);
    showScreen("gameover");
  }

  // ---------------------------
  // Rendering
  // ---------------------------
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0.02, 0.03, 0.04, 1.0);

  const proj = mat4();
  const view = mat4();
  const modelA = mat4();
  const modelB = mat4();
  const modelC = mat4();
  const tmp1 = mat4();
  const tmp2 = mat4();

  function render() {
    resize();

    // Clear
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Camera setup
    const aspect = canvas.width / canvas.height;
    mat4Perspective(proj, Math.PI/3.2, aspect, 0.1, 120.0);

    // Camera slightly above/behind
    const cam = vec3(player.x * 0.55, 2.15, 6.3);
    const target = vec3(player.x * 0.35, 1.1, 0.0);
    mat4LookAt(view, cam, target, vec3(0,1,0));

    gl.uniformMatrix4fv(loc.uProj, false, proj);
    gl.uniformMatrix4fv(loc.uView, false, view);
    gl.uniform3f(loc.uCam, cam[0], cam[1], cam[2]);

    // Fog
    gl.uniform3f(loc.uFogColor, vis.fogColor[0], vis.fogColor[1], vis.fogColor[2]);
    gl.uniform1f(loc.uFogNear, vis.fogNear);
    gl.uniform1f(loc.uFogFar, vis.fogFar);
    gl.uniform1f(loc.uAmbient, vis.ambient);

    // Flashlight uniforms
    const flashOn = (light.on && light.battery > 0.02 && light.flicker === 0) ? 1.0 : 0.0;
    gl.uniform1f(loc.uFlashOn, flashOn);
    // flashlight near player's chest
    gl.uniform3f(loc.uFlashPos, player.x, 1.25, 0.6);
    // point forward into scene
    gl.uniform3f(loc.uFlashDir, 0.0, -0.05, -1.0);

    // Sky tint by clearing overlay feel (subtle)
    // (We keep gl.clearColor fixed; CSS darkness/vignette handle mood)

    // Draw ground segments
    for (const g of groundSegs) {
      // A wide flat box
      mat4Scale(modelA, 7.5, 0.16, g.len);
      mat4Translate(modelB, 0, -0.58, g.z);
      mat4Mul(tmp1, modelB, modelA);

      drawMesh(MESH.cube, tmp1, [0.09, 0.10, 0.11]);
    }

    // Draw path borders (subtle)
    for (let i=0;i<groundSegs.length;i++){
      const z = groundSegs[i].z;
      const len = groundSegs[i].len;

      // left
      mat4Scale(modelA, 0.12, 0.20, len);
      mat4Translate(modelB, -2.95, -0.50, z);
      mat4Mul(tmp1, modelB, modelA);
      drawMesh(MESH.cube, tmp1, [0.06, 0.065, 0.075]);

      // right
      mat4Translate(modelB, 2.95, -0.50, z);
      mat4Mul(tmp1, modelB, modelA);
      drawMesh(MESH.cube, tmp1, [0.06, 0.065, 0.075]);
    }

    // Draw trees (illusion: scale with proximity)
    for (const t of trees) {
      const depthScale = clamp(1.0 + (t.z + 70) / 120, 0.65, 1.75);
      const trunkH = 1.5 * t.scale * depthScale;
      const trunkR = 0.22 * t.scale * depthScale;

      // trunk (cyl)
      mat4Scale(modelA, trunkR, trunkH, trunkR);
      mat4Translate(modelB, t.x, -0.25 + trunkH*0.5, t.z);
      mat4Mul(tmp1, modelB, modelA);
      drawMesh(MESH.cyl, tmp1, t.kind === "dead" ? [0.13,0.10,0.08] : [0.10,0.08,0.06]);

      // canopy
      if (t.kind === "pine") {
        // stacked cones-ish: use cubes scaled
        for (let k=0;k<3;k++){
          const s = (1.1 - k*0.24) * t.scale * depthScale;
          const y = -0.05 + trunkH + k*0.45*s;
          mat4Scale(modelA, 1.15*s, 0.55*s, 1.15*s);
          mat4Translate(modelB, t.x + Math.sin(t.tilt)*0.08, y, t.z);
          mat4Mul(tmp1, modelB, modelA);
          drawMesh(MESH.cube, tmp1, [0.05,0.11,0.07]);
        }
      } else {
        // dead branches: thin arms
        for (let k=0;k<2;k++){
          const side = k===0 ? -1 : 1;
          const armLen = 1.1 * t.scale * depthScale;
          mat4Scale(modelA, armLen, 0.08, 0.08);
          mat4RotateY(modelC, side * 0.65);
          mat4Translate(modelB, t.x, -0.05 + trunkH*0.8, t.z);
          mat4Mul(tmp1, modelB, modelC);
          mat4Mul(tmp2, tmp1, modelA);
          drawMesh(MESH.cube, tmp2, [0.12,0.10,0.09]);
        }
      }
    }

    // Draw pickups
    for (const p of pickups) {
      if (!p.alive) continue;
      const y = 0.05;
      const pulse = 1.0 + Math.sin(p.spin*2.0) * 0.08;

      let col = [0.85,0.78,0.20]; // coin
      let sc = 0.28;
      if (p.type === "battery") { col = [0.35,0.90,0.85]; sc = 0.30; }
      if (p.type === "flare") { col = [0.95,0.35,0.55]; sc = 0.33; }

      // floating cube
      mat4Scale(modelA, sc*pulse, sc*pulse, sc*pulse);
      mat4RotateY(modelC, p.spin);
      mat4Translate(modelB, p.x, y + 0.20 + Math.sin(p.spin*2.3)*0.05, p.z);
      mat4Mul(tmp1, modelB, modelC);
      mat4Mul(tmp2, tmp1, modelA);
      drawMesh(MESH.cube, tmp2, col);
    }

    // Draw player (simple runner silhouette)
    // body
    mat4Scale(modelA, 0.55, 0.82, 0.35);
    mat4Translate(modelB, player.x, 0.35, 0.0);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.12,0.12,0.16]);

    // head
    mat4Scale(modelA, 0.32, 0.32, 0.32);
    mat4Translate(modelB, player.x, 1.05, 0.05);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.20,0.20,0.26]);

    // flashlight (small cube, brighter when on)
    mat4Scale(modelA, 0.14, 0.10, 0.22);
    mat4Translate(modelB, player.x + 0.20, 0.76, 0.25);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, flashOn ? [0.55,0.95,0.98] : [0.18,0.18,0.20]);

    // Draw zombie behind (detailed layered shapes)
    const zZ = zombie.gap * 0.35 + 1.6; // visible behind player
    const zX = lerp(player.x * 0.65, player.x, 0.7);
    const zClose = 1 - clamp(zombie.gap / zombie.gapMax, 0, 1);
    const bob = Math.sin(world.timeAlive * (3.2 + zClose*2.2)) * 0.06;
    const swing = Math.sin(world.timeAlive * (3.5 + zClose*2.8)) * 0.35;

    // torso
    mat4Scale(modelA, 0.75, 1.05, 0.45);
    mat4Translate(modelB, zX, 0.45 + bob, zZ);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.16,0.20,0.16]);

    // ribs overlay
    mat4Scale(modelA, 0.78, 0.35, 0.46);
    mat4Translate(modelB, zX, 0.70 + bob, zZ - 0.02);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.09,0.12,0.09]);

    // head
    mat4Scale(modelA, 0.45, 0.42, 0.42);
    mat4Translate(modelB, zX, 1.35 + bob*0.8, zZ - 0.10);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.18,0.24,0.18]);

    // jaw
    mat4Scale(modelA, 0.40, 0.16, 0.38);
    mat4Translate(modelB, zX, 1.13 + bob*0.8, zZ + 0.08);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.11,0.14,0.11]);

    // eyes glow (tiny)
    mat4Scale(modelA, 0.07, 0.07, 0.07);
    mat4Translate(modelB, zX - 0.12, 1.40 + bob*0.8, zZ + 0.12);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.85,0.28,0.34]);
    mat4Translate(modelB, zX + 0.12, 1.40 + bob*0.8, zZ + 0.12);
    mat4Mul(tmp1, modelB, modelA);
    drawMesh(MESH.cube, tmp1, [0.85,0.28,0.34]);

    // arms (swing)
    for (let s=-1; s<=1; s+=2){
      const ax = zX + s*0.72;
      const rot = s * swing;
      mat4Scale(modelA, 0.22, 0.75, 0.22);
      mat4RotateX(modelC, rot);
      mat4Translate(modelB, ax, 0.72 + bob, zZ + 0.10);
      mat4Mul(tmp1, modelB, modelC);
      mat4Mul(tmp2, tmp1, modelA);
      drawMesh(MESH.cube, tmp2, [0.14,0.18,0.14]);

      // hands
      mat4Scale(modelA, 0.26, 0.18, 0.30);
      mat4Translate(modelB, ax, 0.20 + bob, zZ + 0.20);
      mat4Mul(tmp1, modelB, modelA);
      drawMesh(MESH.cube, tmp1, [0.12,0.16,0.12]);
    }

    // Close pressure tint (subtle)
    // (we rely on overlays + sounds; no extra post)

    // Done.
  }

  // ---------------------------
  // Main loop
  // ---------------------------
  let last = now();
  function loop() {
    const t = now();
    const dt = clamp((t - last) / 1000, 0, 0.05);
    last = t;

    if (state === STATE.PLAY) update(dt);
    render();

    requestAnimationFrame(loop);
  }

  // ---------------------------
  // Start in menu
  // ---------------------------
  function init() {
    state = STATE.MENU;
    setPlayingUI(false);
    showScreen("menu");

    // ensure overlays reset
    shakeLayer.style.transform = "translate(0px,0px)";
    updateHUD(true);
    applyModeVisuals();

    // Start loop
    resize();
    loop();
  }

  init();
})();
