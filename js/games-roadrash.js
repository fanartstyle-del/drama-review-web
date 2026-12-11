// Road Rash (暴力摩托 · 狂飙格斗版) — Pseudo-3D Highway Combat Racer (v8.6)
// Features:
//  - Pseudo-3D curved & undulating highway projection (60fps, 860x520 Canvas)
//  - 5 iconic tracks + 4 unlockable bikes + Engine/NOS/Armor upgrades (localStorage persisted)
//  - Close-quarters motorcycle combat: Punch (J/Z), Kick (K/X), weapon steal (Chain/Club/Crowbar/Baton)
//  - Highway Patrol Cop pursuit with sirens, flashing red/blue lights & big KO bounties
//  - Top center rearview mirror + authentic Road Rash dashboard HUD (Speed, RPM, NOS, Rank, Stamina, Target HP)
//  - Dynamic WebAudio motorcycle engine + retro synth rock + combat/siren SFX
//  - 2P Virtual LAN synchronized highway race & knockdown score duel

const W = 860;
const H = 520;
const DASH_H = 104;
const VIEW_H = H - DASH_H;
const SEG_LEN = 200;
const ROAD_W = 2050;
const DRAW_DIST = 190;
const CAM_DEPTH = 0.84;
const CAM_H = 1050;
const META_KEY = "drama_roadrash_meta_v1";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escHtml(s) {
  return String(s || "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch]));
}

const WEAPONS = {
  fist: { id: "fist", name: "重拳飞脚", icon: "👊", dmg: 16, range: 0.29, knock: 0.42, color: "#f8fafc" },
  chain: { id: "chain", name: "精钢铁链", icon: "⛓️", dmg: 30, range: 0.42, knock: 0.85, color: "#cbd5e1" },
  club: { id: "club", name: "橡木球棍", icon: "🏏", dmg: 26, range: 0.38, knock: 0.78, color: "#d97706" },
  crowbar: { id: "crowbar", name: "合金撬棍", icon: "🔧", dmg: 34, range: 0.40, knock: 0.92, color: "#ef4444" },
  baton: { id: "baton", name: "交警警棍", icon: "🚨", dmg: 32, range: 0.40, knock: 0.90, color: "#38bdf8" }
};

const BIKES = [
  { id: "flame250", name: "烈焰街车 250", price: 0, maxSpd: 260, accel: 1.0, handle: 1.05, armor: 100, startWeapon: "fist", color: "#ef4444", accent: "#facc15", desc: "轻量灵活 · 新手神车" },
  { id: "viper600", name: "狂飙超跑 600", price: 1800, maxSpd: 300, accel: 1.16, handle: 1.0, armor: 115, startWeapon: "fist", color: "#38bdf8", accent: "#e0f2fe", desc: "极速跃升 · 弯道稳定" },
  { id: "phantom1000", name: "幽灵重机 1000", price: 4200, maxSpd: 335, accel: 1.28, handle: 0.96, armor: 135, startWeapon: "club", color: "#a855f7", accent: "#f0abfc", desc: "狂暴扭矩 · 自带球棍" },
  { id: "diablo1200", name: "地狱魔鬼 1200R", price: 8000, maxSpd: 370, accel: 1.42, handle: 1.06, armor: 160, startWeapon: "chain", color: "#f97316", accent: "#fef08a", desc: "传奇终极座驾 · 开局自带铁链" }
];

const TRACKS = [
  {
    id: "pacific", name: "黄金海岸公路", icon: "🌴", lengthSegs: 920, reward: 1400,
    skyTop: "#1d4ed8", skyBot: "#fb923c", sunColor: "#fde047",
    mountainColor: "#312e81", grassA: "#166534", grassB: "#14532d",
    roadA: "#334155", roadB: "#3f4e63", rumbleA: "#ef4444", rumbleB: "#f8fafc",
    propSet: "palm", desc: "加州海湾落日狂飙 · 适合新手赚第一桶金"
  },
  {
    id: "desert", name: "死亡荒漠峡谷", icon: "🏜️", lengthSegs: 1040, reward: 1900,
    skyTop: "#7c2d12", skyBot: "#f59e0b", sunColor: "#fef08a",
    mountainColor: "#78350f", grassA: "#b45309", grassB: "#92400e",
    roadA: "#44403c", roadB: "#57534e", rumbleA: "#f59e0b", rumbleB: "#1c1917",
    propSet: "cactus", desc: "连环大驼峰坡道 · 全速飞跃警车封锁"
  },
  {
    id: "redwood", name: "红杉林道", icon: "🌲", lengthSegs: 1120, reward: 2400,
    skyTop: "#0f172a", skyBot: "#0d9488", sunColor: "#99f6e4",
    mountainColor: "#134e4a", grassA: "#064e3b", grassB: "#022c22",
    roadA: "#1e293b", roadB: "#293548", rumbleA: "#22c55e", rumbleB: "#e2e8f0",
    propSet: "pine", desc: "急弯连续发卡坡 · 飞脚踹车贴身肉搏高发"
  },
  {
    id: "sunset_city", name: "落日都市高架", icon: "🏙️", lengthSegs: 1200, reward: 3000,
    skyTop: "#3b0764", skyBot: "#ec4899", sunColor: "#fda4af",
    mountainColor: "#1e1b4b", grassA: "#312e81", grassB: "#1e1b4b",
    roadA: "#1f2937", roadB: "#2d3748", rumbleA: "#38bdf8", rumbleB: "#f8fafc",
    propSet: "city", desc: "高架车流滚滚 · 强敌手持撬棍近身围剿"
  },
  {
    id: "midnight_neon", name: "午夜霓虹高速", icon: "🌃", lengthSegs: 1320, reward: 4000,
    skyTop: "#020617", skyBot: "#1e1b4b", sunColor: "#c084fc",
    mountainColor: "#0f172a", grassA: "#0f172a", grassB: "#090d16",
    roadA: "#111827", roadB: "#1f2937", rumbleA: "#ec4899", rumbleB: "#22d3ee",
    propSet: "neon", desc: "夜色极速决战 · 交警重兵追缉狂飙王者"
  }
];

const RIVAL_NAMES = [
  "毒蛇麦克", "铁链巴特", "疯狗杰克", "红发莉娜", "扳手瑞德", "闪电卡洛斯",
  "斧头鲍勃", "风暴凯特", "夜鹰维克", "铁拳布鲁诺", "狂飙桑尼"
];
const RIVAL_COLORS = [
  "#22c55e", "#f59e0b", "#ec4899", "#06b6d4", "#eab308", "#8b5cf6",
  "#14b8a6", "#f43f5e", "#84cc16", "#6366f1", "#fb7185"
];

function loadMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) || "{}");
    return {
      cash: Number.isFinite(raw.cash) ? Math.max(0, raw.cash) : 600,
      ownedBikes: Array.isArray(raw.ownedBikes) && raw.ownedBikes.length ? raw.ownedBikes : ["flame250"],
      selectedBike: raw.selectedBike || "flame250",
      selectedTrack: raw.selectedTrack || "pacific",
      upg: {
        engine: Math.min(5, Math.max(0, Number(raw.upg?.engine) || 0)),
        nos: Math.min(5, Math.max(0, Number(raw.upg?.nos) || 0)),
        armor: Math.min(5, Math.max(0, Number(raw.upg?.armor) || 0))
      },
      koTotal: Number(raw.koTotal) || 0,
      wins: Number(raw.wins) || 0,
      soundOn: raw.soundOn !== false
    };
  } catch {
    return {
      cash: 600,
      ownedBikes: ["flame250"],
      selectedBike: "flame250",
      selectedTrack: "pacific",
      upg: { engine: 0, nos: 0, armor: 0 },
      koTotal: 0,
      wins: 0,
      soundOn: true
    };
  }
}

function saveMeta(m) {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch {}
}

// ===== Web Audio Retro Engine + Combat Synthesizer =====
function createRoadAudio() {
  let ac = null;
  let engOsc = null;
  let engGain = null;
  let bassTimer = null;
  let sirenPhase = 0;
  let enabled = true;

  function ensure() {
    if (!enabled) return null;
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }

  function startEngine() {
    const ctx = ensure();
    if (!ctx || engOsc) return;
    engOsc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    engGain = ctx.createGain();
    engOsc.type = "sawtooth";
    engOsc.frequency.value = 55;
    filt.type = "lowpass";
    filt.frequency.value = 340;
    engGain.gain.value = 0.028;
    engOsc.connect(filt).connect(engGain).connect(ctx.destination);
    engOsc.start();
  }

  function updateEngine(speedRatio, isNos, crashed) {
    if (!enabled || !engOsc || !ac) return;
    const targetVol = crashed ? 0.005 : (0.018 + speedRatio * 0.032 + (isNos ? 0.015 : 0));
    const gear = Math.floor(speedRatio * 5.2);
    const gearSaw = (speedRatio * 5.2 - gear);
    const freq = crashed ? 36 : (48 + speedRatio * 95 + gearSaw * 45 + (isNos ? 35 : 0));
    engOsc.frequency.setTargetAtTime(freq, ac.currentTime, 0.05);
    engGain.gain.setTargetAtTime(targetVol, ac.currentTime, 0.06);
  }

  function tone(freq, dur, type = "square", vol = 0.07, slide = 0) {
    const ctx = ensure();
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(25, freq + slide), ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  function playHit(heavy = false) {
    tone(heavy ? 130 : 190, 0.14, "sawtooth", heavy ? 0.12 : 0.08, -95);
    if (heavy) setTimeout(() => tone(92, 0.18, "triangle", 0.10, -45), 35);
  }

  function playCrash() {
    tone(160, 0.35, "sawtooth", 0.13, -120);
    setTimeout(() => tone(85, 0.30, "square", 0.09, -50), 60);
  }

  function playPickup() {
    tone(520, 0.10, "triangle", 0.08, 220);
    setTimeout(() => tone(780, 0.12, "triangle", 0.08, 160), 70);
  }

  function playSirenTick() {
    if (!enabled) return;
    sirenPhase = 1 - sirenPhase;
    tone(sirenPhase ? 760 : 580, 0.18, "sine", 0.025, 0);
  }

  function startBassline() {
    if (bassTimer || !enabled) return;
    const notes = [82.4, 82.4, 98.0, 110.0, 82.4, 123.5, 110.0, 98.0];
    let step = 0;
    bassTimer = setInterval(() => {
      if (!enabled) return;
      tone(notes[step % notes.length], 0.15, "triangle", 0.026, 0);
      step++;
    }, 185);
  }

  function setEnabled(v) {
    enabled = !!v;
    if (!enabled) stopAll();
  }

  function stopAll() {
    if (bassTimer) { clearInterval(bassTimer); bassTimer = null; }
    if (engOsc) {
      try { engOsc.stop(); engOsc.disconnect(); } catch {}
      engOsc = null;
      engGain = null;
    }
  }

  function destroy() {
    stopAll();
    if (ac) {
      try { ac.close(); } catch {}
      ac = null;
    }
  }

  return { ensure, startEngine, updateEngine, playHit, playCrash, playPickup, playSirenTick, startBassline, setEnabled, stopAll, destroy };
}

function mountRoadRash(container, ctx) {
  let meta = loadMeta();
  const audio = createRoadAudio();
  audio.setEnabled(meta.soundOn);

  let rafId = 0;
  let lastTs = 0;
  let destroyed = false;
  let raceState = "garage"; // "garage" | "countdown" | "racing" | "finished"
  let activeSeed = Date.now() & 0xfffffff;
  let netOpp = null;
  let lastNetSendAt = 0;

  const keys = {};
  let touchInput = { left: false, right: false, accel: false, brake: false, nos: false };

  const root = document.createElement("div");
  root.style.cssText = "width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;position:relative;";

  // Top Control Strip
  const ctrlBar = document.createElement("div");
  ctrlBar.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;font-size:12px;color:#cbd5e1;";
  ctrlBar.innerHTML = `
    <span style="color:#fbbf24;font-weight:700">🏍️ 暴力摩托</span>
    <span><kbd style="background:#1e293b;padding:1px 5px;border-radius:4px">W/↑</kbd> 油门</span>
    <span><kbd style="background:#1e293b;padding:1px 5px;border-radius:4px">A/D</kbd> 压弯</span>
    <span><kbd style="background:#1e293b;padding:1px 5px;border-radius:4px">J/Z</kbd> 挥拳夺武器</span>
    <span><kbd style="background:#1e293b;padding:1px 5px;border-radius:4px">K/X</kbd> 飞脚踹飞</span>
    <span><kbd style="background:#1e293b;padding:1px 5px;border-radius:4px">Shift/空格</kbd> 氮气喷射</span>
  `;

  const btnGarage = document.createElement("button");
  btnGarage.type = "button";
  btnGarage.textContent = "🏠 选图/车库";
  btnGarage.style.cssText = "background:#1e293b;border:1px solid rgba(148,163,184,0.35);color:#e2e8f0;border-radius:6px;padding:3px 9px;font-size:11.5px;cursor:pointer;";

  const btnSound = document.createElement("button");
  btnSound.type = "button";
  btnSound.style.cssText = "background:#1e293b;border:1px solid rgba(148,163,184,0.35);color:#e2e8f0;border-radius:6px;padding:3px 9px;font-size:11.5px;cursor:pointer;";
  const syncSoundBtn = () => { btnSound.textContent = meta.soundOn ? "🔊 音效开" : "🔇 音效关"; };
  syncSoundBtn();
  btnSound.onclick = () => {
    meta.soundOn = !meta.soundOn;
    saveMeta(meta);
    audio.setEnabled(meta.soundOn);
    if (meta.soundOn && raceState === "racing") {
      audio.startEngine();
      audio.startBassline();
    }
    syncSoundBtn();
  };
  ctrlBar.append(btnGarage, btnSound);

  const stageWrap = document.createElement("div");
  stageWrap.style.cssText = "position:relative;width:min(860px,100%);aspect-ratio:860/520;background:#05070e;border-radius:12px;overflow:hidden;border:1px solid rgba(148,163,184,0.28);box-shadow:0 14px 36px rgba(0,0,0,0.45);";

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.tabIndex = 0;
  canvas.style.cssText = "width:100%;height:100%;display:block;outline:none;";
  const g = canvas.getContext("2d");

  const overlayEl = document.createElement("div");
  overlayEl.style.cssText = "position:absolute;inset:0;background:rgba(7,10,20,0.92);backdrop-filter:blur(5px);padding:16px 18px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;z-index:3;";

  // Mobile/Touch controls strip (shown cleanly for quick clicks or mobile)
  const padBar = document.createElement("div");
  padBar.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;justify-content:center;";
  function makePadBtn(label, onDown, onUp, cls = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = `background:${cls === "atk" ? "rgba(239,68,68,0.22)" : cls === "nos" ? "rgba(56,189,248,0.22)" : "#1e293b"};border:1px solid rgba(148,163,184,0.32);color:#f8fafc;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;touch-action:none;`;
    b.onpointerdown = (e) => { e.preventDefault(); onDown(); };
    b.onpointerup = () => onUp?.();
    b.onpointercancel = () => onUp?.();
    b.onpointerleave = () => onUp?.();
    return b;
  }

  stageWrap.append(canvas, overlayEl);
  root.append(ctrlBar, stageWrap, padBar);
  container.innerHTML = "";
  container.appendChild(root);

  // ===== World / Race State =====
  let trackObj = TRACKS[0];
  let segments = [];
  let trackLenPx = 0;
  let player = null;
  let rivals = [];
  let traffic = [];
  let cop = null;
  let popups = [];
  let sparks = [];
  let countdownSec = 0;
  let finishInfo = null;
  let lastSirenAt = 0;

  function buildTrack(trk, seed) {
    const rnd = mulberry32(seed + trk.id.length * 997);
    const segs = [];
    const n = trk.lengthSegs;
    let curCurve = 0;
    let curSlope = 0;
    let yAcc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 14 && i < n - 30 && i % 42 === 0) {
        curCurve = (rnd() - 0.5) * 6.4;
      } else if (i <= 14 || i >= n - 30) {
        curCurve *= 0.85;
      }
      if (i > 20 && i < n - 35 && i % 58 === 0) {
        curSlope = (rnd() - 0.48) * 52;
      } else if (i <= 20 || i >= n - 35) {
        curSlope *= 0.82;
      }
      const yPrev = yAcc;
      yAcc += curSlope;
      // Add roadside props
      const props = [];
      if (i % 5 === 0) {
        props.push({ side: -1.38 - rnd() * 0.9, kind: trk.propSet, scale: 0.9 + rnd() * 0.4 });
        props.push({ side: 1.38 + rnd() * 0.9, kind: trk.propSet, scale: 0.9 + rnd() * 0.4 });
      }
      if (i === 5 || i === n - 12) {
        props.push({ side: 0, kind: "arch", label: i === 5 ? "START" : "FINISH" });
      } else if (i % 75 === 30) {
        props.push({ side: rnd() < 0.5 ? -1.45 : 1.45, kind: "sign" });
      }
      segs.push({
        idx: i,
        p1: { z: i * SEG_LEN, y: yPrev },
        p2: { z: (i + 1) * SEG_LEN, y: yAcc },
        curve: curCurve,
        dark: Math.floor(i / 3) % 2 === 1,
        props
      });
    }
    segments = segs;
    trackLenPx = n * SEG_LEN;
  }

  function getBikeMeta() {
    return BIKES.find((b) => b.id === meta.selectedBike) || BIKES[0];
  }

  function startRace(seedOverride) {
    activeSeed = seedOverride || (Date.now() & 0xfffffff);
    trackObj = TRACKS.find((t) => t.id === meta.selectedTrack) || TRACKS[0];
    buildTrack(trackObj, activeSeed);

    const bike = getBikeMeta();
    const rnd = mulberry32(activeSeed ^ 0x55aa1234);
    const trackDiff = TRACKS.findIndex((t) => t.id === trackObj.id);

    const maxSpdKmh = bike.maxSpd + meta.upg.engine * 14;
    const maxHp = bike.armor + meta.upg.armor * 22;

    player = {
      z: 600,
      x: 0,
      yAir: 0,
      vyAir: 0,
      speed: 0, // world units / s (14000 ~ 280 kmh)
      maxSpeed: maxSpdKmh * 52,
      accelFactor: bike.accel * (1 + meta.upg.engine * 0.08),
      handle: bike.handle,
      hp: maxHp,
      maxHp,
      nos: 100,
      maxNos: 100 + meta.upg.nos * 20,
      weapon: bike.startWeapon,
      atkTimer: 0,
      atkSide: 0, // -1 left, 1 right
      atkKind: "punch", // "punch" | "kick"
      hurtTimer: 0,
      crashTimer: 0,
      lean: 0,
      kos: 0,
      bounty: 0,
      lastTarget: null,
      color: bike.color,
      accent: bike.accent
    };
    player.nos = player.maxNos;

    rivals = [];
    const weapPool = ["fist", "fist", "club", "chain", "crowbar"];
    for (let i = 0; i < 11; i++) {
      const rankBias = (11 - i) / 11;
      rivals.push({
        id: i,
        name: RIVAL_NAMES[i % RIVAL_NAMES.length],
        color: RIVAL_COLORS[i % RIVAL_COLORS.length],
        z: 900 + i * 720,
        x: (rnd() - 0.5) * 1.15,
        speed: (185 + rankBias * 78 + trackDiff * 12) * 52,
        baseSpeed: (190 + rankBias * 80 + trackDiff * 14) * 52,
        hp: 70 + trackDiff * 12 + (i % 3) * 14,
        maxHp: 70 + trackDiff * 12 + (i % 3) * 14,
        weapon: weapPool[Math.floor(rnd() * (trackDiff >= 2 ? weapPool.length : 3))],
        atkWindup: 0,
        atkCooldown: 1.0 + rnd() * 1.5,
        hurtTimer: 0,
        downTimer: 0,
        vx: 0,
        lean: 0
      });
    }

    traffic = [];
    const tColors = ["#f8fafc", "#38bdf8", "#facc15", "#f87171", "#94a3b8", "#34d399"];
    for (let i = 0; i < 38; i++) {
      const laneChoices = [-0.62, -0.2, 0.2, 0.62];
      traffic.push({
        z: 4500 + i * ((trackLenPx - 6000) / 38) + rnd() * 900,
        x: laneChoices[Math.floor(rnd() * laneChoices.length)],
        speed: (rnd() < 0.35 ? -1 : 1) * (55 + rnd() * 45) * 52,
        kind: rnd() < 0.28 ? "truck" : "car",
        color: tColors[Math.floor(rnd() * tColors.length)]
      });
    }

    cop = {
      active: false,
      z: 0,
      x: -0.5,
      speed: 0,
      hp: 100,
      maxHp: 100,
      downTimer: 0,
      cooldown: 10,
      atkTimer: 0
    };

    popups = [];
    sparks = [];
    finishInfo = null;
    netOpp = null;
    overlayEl.hidden = true;
    raceState = ctx.isMultiplayer() ? "racing" : "countdown";
    countdownSec = raceState === "countdown" ? 2.4 : 0;

    audio.ensure();
    audio.startEngine();
    audio.startBassline();
    ctx.setStatus(`${trackObj.icon} ${trackObj.name} · 狂飙中`);
    try { canvas.focus(); } catch {}
  }

  function addPopup(text, color = "#fde047", sub = "") {
    popups.push({ text, sub, color, ttl: 1.55 });
    if (popups.length > 5) popups.shift();
  }

  function addSparks(sx, sy, color = "#fde047", count = 10) {
    for (let i = 0; i < count; i++) {
      sparks.push({
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 280,
        vy: -80 - Math.random() * 190,
        color,
        ttl: 0.45
      });
    }
  }

  function triggerAttack(kind) {
    if (raceState !== "racing" || !player || player.crashTimer > 0 || player.atkTimer > 0) return;
    player.atkKind = kind;
    player.atkTimer = 0.28;
    // Choose direction automatically toward nearest rider or steering direction
    let nearest = null;
    let bestDist = 9999;
    const targets = [...rivals];
    if (cop.active && cop.downTimer <= 0) targets.push({ ...cop, isCop: true, name: "巡逻交警", weapon: "baton" });

    for (const r of targets) {
      if (r.downTimer > 0) continue;
      const dz = Math.abs(r.z - player.z);
      const dx = Math.abs(r.x - player.x);
      if (dz < 240 && dx < 0.55 && dz + dx * 300 < bestDist) {
        bestDist = dz + dx * 300;
        nearest = r;
      }
    }
    if (nearest) {
      player.atkSide = nearest.x >= player.x ? 1 : -1;
    } else {
      player.atkSide = (keys.ArrowLeft || keys.KeyA || touchInput.left) ? -1 : 1;
    }

    const wMeta = WEAPONS[player.weapon] || WEAPONS.fist;
    const hitRange = kind === "kick" ? 0.37 : wMeta.range;
    const dmg = kind === "kick" ? 20 : wMeta.dmg;
    const knock = kind === "kick" ? 0.78 : wMeta.knock;

    audio.playHit(false);

    if (nearest && Math.abs(nearest.z - player.z) < 235 && Math.abs(nearest.x - player.x) <= hitRange) {
      if (nearest.isCop) {
        cop.hp -= dmg;
        cop.x += player.atkSide * knock * 0.5;
        audio.playHit(true);
        addSparks(W * 0.5 + player.atkSide * 55, VIEW_H - 95, "#38bdf8", 14);
        if (cop.hp <= 0) {
          cop.downTimer = 7.0;
          cop.active = false;
          cop.cooldown = 16;
          player.kos++;
          player.bounty += 600;
          meta.koTotal++;
          if (player.weapon === "fist") {
            player.weapon = "baton";
            addPopup("🚨 击倒交警！夺得警棍！", "#38bdf8", "+$600 赏金");
          } else {
            addPopup("💥 踹翻巡逻交警！", "#38bdf8", "+$600 赏金");
          }
          audio.playPickup();
          saveMeta(meta);
        } else {
          addPopup("💥 重击交警！", "#7dd3fc", `HP ${Math.max(0, Math.round(cop.hp))}`);
        }
        return;
      }

      const r = nearest;
      r.hp -= dmg;
      r.hurtTimer = 0.25;
      r.vx = player.atkSide * knock * 1.9;
      player.lastTarget = r;
      audio.playHit(true);
      addSparks(W * 0.5 + player.atkSide * 48, VIEW_H - 95, wMeta.color, 14);

      // Weapon steal check if hitting with bare hands or strong punch!
      if (kind === "punch" && r.weapon && r.weapon !== "fist" && player.weapon === "fist") {
        player.weapon = r.weapon;
        const stolen = WEAPONS[r.weapon];
        r.weapon = "fist";
        audio.playPickup();
        addPopup(`🔥 抢夺成功！获得 ${stolen.icon} ${stolen.name}`, "#fde047", "攻击力暴增");
      } else {
        addPopup(kind === "kick" ? `🦵 飞脚重踹 ${r.name}` : `${wMeta.icon} 暴击 ${r.name}`, "#fb923c", `剩余体力 ${Math.max(0, Math.round(r.hp))}`);
      }

      if (r.hp <= 0 || Math.abs(r.x + player.atkSide * 0.45) > 1.08) {
        r.downTimer = 3.2;
        r.speed = 0;
        player.kos++;
        player.bounty += 220;
        meta.koTotal++;
        audio.playCrash();
        addPopup(`💀 KO ${r.name}！`, "#f43f5e", "+$220 击倒赏金");
        saveMeta(meta);
      }
    }
  }

  function renderGarage(endStats = null) {
    audio.stopAll();
    const bike = getBikeMeta();
    const trk = TRACKS.find((t) => t.id === meta.selectedTrack) || TRACKS[0];

    let bannerHtml = "";
    if (endStats) {
      bannerHtml = `
        <div style="background:linear-gradient(135deg,rgba(250,204,21,0.18),rgba(239,68,68,0.18));border:1px solid rgba(250,204,21,0.5);border-radius:10px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <b style="font-size:15px;color:#fde047">${endStats.rank <= 3 ? "🏆 冲线登台！" : "🏁 完赛结算！"} 第 ${endStats.rank} / 12 名</b>
            <div style="font-size:12px;color:#e2e8f0">本局耗时 ${endStats.timeStr} · 击倒对手 ${endStats.kos} 人 · 总赏金 <b style="color:#4ade80">+$${endStats.earned}</b></div>
          </div>
          <span style="font-size:13px;font-weight:700;color:#4ade80">当前奖金：$${meta.cash}</span>
        </div>
      `;
    }

    overlayEl.innerHTML = `
      ${bannerHtml}
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <h3 style="margin:0;font-size:18px;color:#f8fafc">🏍️ 暴力摩托 · 狂飙战备车库</h3>
          <div style="font-size:12px;color:#94a3b8">选择赛道与重机，用赛道奖金购买神车或升级引擎/氮气/护甲！</div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <span style="background:rgba(34,197,94,0.15);border:1px solid rgba(34,197,94,0.45);color:#4ade80;padding:4px 10px;border-radius:999px;font-weight:700;font-size:12.5px">💰 奖金：$${meta.cash}</span>
          <span style="background:rgba(249,115,22,0.15);border:1px solid rgba(249,115,22,0.45);color:#fdba74;padding:4px 10px;border-radius:999px;font-weight:700;font-size:12px">💀 累计KO：${meta.koTotal} · 🏆 冠军：${meta.wins}</span>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:12px;">
        <div style="background:#0f172a;border:1px solid rgba(148,163,184,0.22);border-radius:10px;padding:10px;">
          <div style="font-size:12.5px;font-weight:700;color:#7dd3fc;margin-bottom:8px">🛣️ 选择公路赛道（奖金随难度递增）</div>
          <div style="display:flex;flex-direction:column;gap:6px;" id="rr-track-list"></div>
        </div>
        <div style="background:#0f172a;border:1px solid rgba(148,163,184,0.22);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="font-size:12.5px;font-weight:700;color:#fca5a5">🔧 重机车库与性能改装</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;" id="rr-bike-list"></div>
          <div style="border-top:1px solid rgba(148,163,184,0.18);padding-top:8px;display:flex;flex-direction:column;gap:5px;" id="rr-upg-list"></div>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding-top:4px;">
        <div style="font-size:12px;color:#cbd5e1">当前座驾：<b style="color:#fbbf24">${escHtml(bike.name)}</b>（最高 ${bike.maxSpd + meta.upg.engine * 14} km/h）· 赛道：<b>${trk.icon} ${escHtml(trk.name)}</b></div>
        <button type="button" id="btn-rr-start" style="background:linear-gradient(135deg,#ef4444,#f97316);color:#fff;border:none;border-radius:10px;padding:10px 26px;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 6px 20px rgba(239,68,68,0.45);">🔥 发动引擎 · 开始狂飙！</button>
      </div>
    `;

    const trkList = overlayEl.querySelector("#rr-track-list");
    for (const t of TRACKS) {
      const sel = t.id === meta.selectedTrack;
      const b = document.createElement("button");
      b.type = "button";
      b.style.cssText = `text-align:left;padding:7px 9px;border-radius:8px;cursor:pointer;border:1px solid ${sel ? "#38bdf8" : "rgba(148,163,184,0.2)"};background:${sel ? "rgba(56,189,248,0.16)" : "#1e293b"};color:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:8px;`;
      b.innerHTML = `
        <div>
          <div style="font-size:12.5px;font-weight:700">${t.icon} ${escHtml(t.name)}</div>
          <div style="font-size:11px;color:#94a3b8">${escHtml(t.desc)}</div>
        </div>
        <span style="font-size:11px;color:#4ade80;font-weight:700;white-space:nowrap">冠军 $${t.reward}</span>
      `;
      b.onclick = () => {
        meta.selectedTrack = t.id;
        saveMeta(meta);
        renderGarage(endStats);
      };
      trkList.appendChild(b);
    }

    const bikeList = overlayEl.querySelector("#rr-bike-list");
    for (const bk of BIKES) {
      const owned = meta.ownedBikes.includes(bk.id);
      const sel = bk.id === meta.selectedBike;
      const b = document.createElement("button");
      b.type = "button";
      b.style.cssText = `text-align:left;padding:7px 8px;border-radius:8px;cursor:pointer;border:1px solid ${sel ? "#f97316" : "rgba(148,163,184,0.2)"};background:${sel ? "rgba(249,115,22,0.18)" : "#1e293b"};color:#f8fafc;`;
      b.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
          <b style="font-size:12px;color:${bk.color}">${escHtml(bk.name)}</b>
          <span style="font-size:10.5px;color:${owned ? "#4ade80" : "#fbbf24"}">${sel ? "已出战" : owned ? "已拥有" : `$${bk.price}`}</span>
        </div>
        <div style="font-size:10.5px;color:#94a3b8;margin-top:2px">${bk.maxSpd}km/h · ${escHtml(bk.desc)}</div>
      `;
      b.onclick = () => {
        if (owned) {
          meta.selectedBike = bk.id;
          saveMeta(meta);
          renderGarage(endStats);
        } else if (meta.cash >= bk.price) {
          meta.cash -= bk.price;
          meta.ownedBikes.push(bk.id);
          meta.selectedBike = bk.id;
          audio.playPickup();
          saveMeta(meta);
          renderGarage(endStats);
        }
      };
      bikeList.appendChild(b);
    }

    const upgList = overlayEl.querySelector("#rr-upg-list");
    const upgs = [
      { key: "engine", label: "⚡ 涡轮引擎", sub: "极速与加速提升" },
      { key: "nos", label: "🔥 氮气扩容", sub: "喷射容量 +20" },
      { key: "armor", label: "🛡️ 车身护甲", sub: "体力耐撞 +22" }
    ];
    for (const u of upgs) {
      const lv = meta.upg[u.key] || 0;
      const cost = 450 + lv * 500;
      const row = document.createElement("div");
      row.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-size:11.5px;";
      row.innerHTML = `<span><b>${u.label}</b> Lv.${lv}/5 <span style="color:#64748b">(${u.sub})</span></span>`;
      const ub = document.createElement("button");
      ub.type = "button";
      ub.disabled = lv >= 5 || meta.cash < cost;
      ub.textContent = lv >= 5 ? "已满级" : `强化 $${cost}`;
      ub.style.cssText = "background:#1e293b;border:1px solid rgba(56,189,248,0.45);color:#7dd3fc;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;";
      if (ub.disabled) ub.style.opacity = "0.45";
      ub.onclick = () => {
        if (lv >= 5 || meta.cash < cost) return;
        meta.cash -= cost;
        meta.upg[u.key] = lv + 1;
        audio.playPickup();
        saveMeta(meta);
        renderGarage(endStats);
      };
      row.appendChild(ub);
      upgList.appendChild(row);
    }

    overlayEl.querySelector("#btn-rr-start").onclick = () => {
      if (ctx.isMultiplayer() && ctx.getMyIndex() !== 0) return;
      startRace();
    };
    overlayEl.hidden = false;
  }

  // ===== Physics Update =====
  let raceElapsed = 0;

  function step(dt) {
    if (raceState === "countdown") {
      countdownSec -= dt;
      if (countdownSec <= 0) {
        raceState = "racing";
        addPopup("🚦 GO! 狂飙突围！", "#4ade80", "靠近对手按 J 夺武器 / K 踹翻！");
      }
      return;
    }
    if (raceState !== "racing" || !player) return;
    if (ctx.isPaused?.()) return;

    raceElapsed += dt;
    const pSegIdx = Math.floor(player.z / SEG_LEN) % segments.length;
    const pSeg = segments[pSegIdx] || segments[0];

    const wantAccel = !!(keys.ArrowUp || keys.KeyW || touchInput.accel);
    const wantBrake = !!(keys.ArrowDown || keys.KeyS || touchInput.brake);
    const wantLeft = !!(keys.ArrowLeft || keys.KeyA || touchInput.left);
    const wantRight = !!(keys.ArrowRight || keys.KeyD || touchInput.right);
    const wantNos = !!(keys.ShiftLeft || keys.ShiftRight || keys.Space || touchInput.nos);

    let usingNos = false;
    if (player.crashTimer > 0) {
      player.crashTimer -= dt;
      player.speed = Math.max(0, player.speed - 9500 * dt);
      if (player.crashTimer <= 0) {
        player.x = clamp(player.x, -0.7, 0.7);
        player.hp = Math.max(28, player.hp);
      }
    } else {
      const top = player.maxSpeed * (wantNos && player.nos > 2 ? 1.24 : 1.0);
      if (wantNos && player.nos > 2 && (wantAccel || player.speed > 2000)) {
        usingNos = true;
        player.nos = Math.max(0, player.nos - 24 * dt);
      } else {
        player.nos = Math.min(player.maxNos, player.nos + 4.5 * dt);
      }

      if (wantAccel || usingNos) {
        player.speed += (usingNos ? 8200 : 5100) * player.accelFactor * dt;
      } else if (wantBrake) {
        player.speed -= 9200 * dt;
      } else {
        player.speed -= 2400 * dt;
      }

      // Off-road shoulder slow down
      if (Math.abs(player.x) > 1.02 && player.yAir <= 0) {
        player.speed -= 5600 * dt;
      }
      player.speed = clamp(player.speed, 0, top);

      // Steering & curve centrifugal drift
      const steerFactor = (0.35 + 0.65 * (player.speed / player.maxSpeed)) * player.handle;
      let targetLean = 0;
      if (wantLeft) { player.x -= 1.48 * steerFactor * dt; targetLean = -1; }
      if (wantRight) { player.x += 1.48 * steerFactor * dt; targetLean = 1; }
      player.lean += (targetLean - player.lean) * Math.min(1, dt * 11);

      const speedPct = player.speed / player.maxSpeed;
      player.x -= (pSeg.curve * 0.175 * speedPct * speedPct) * dt;

      // Hill crest jump physics
      const nextSeg = segments[Math.min(segments.length - 1, pSegIdx + 1)];
      const slopeCur = (pSeg.p2.y - pSeg.p1.y);
      const slopeNext = (nextSeg.p2.y - nextSeg.p1.y);
      if (player.yAir === 0 && slopeCur > 22 && slopeNext < slopeCur - 20 && speedPct > 0.72) {
        player.vyAir = 420 * speedPct;
        player.yAir = 1;
        addPopup("🚀 飞坡腾空！", "#38bdf8");
      }
      if (player.yAir > 0 || player.vyAir !== 0) {
        player.yAir += player.vyAir * dt;
        player.vyAir -= 1300 * dt;
        if (player.yAir <= 0) {
          player.yAir = 0;
          player.vyAir = 0;
          addSparks(W / 2, VIEW_H - 55, "#fde047", 8);
        }
      }

      // Road shoulder obstacles
      if (Math.abs(player.x) > 1.38) {
        player.crashTimer = 1.4;
        player.speed *= 0.25;
        player.hp -= 14;
        audio.playCrash();
        addPopup("💥 冲出路肩撞毁！", "#ef4444", "扶起战车中...");
      }
    }

    player.x = clamp(player.x, -1.65, 1.65);
    player.z += player.speed * dt;
    if (player.atkTimer > 0) player.atkTimer = Math.max(0, player.atkTimer - dt);
    if (player.hurtTimer > 0) player.hurtTimer = Math.max(0, player.hurtTimer - dt);

    audio.updateEngine(player.speed / player.maxSpeed, usingNos, player.crashTimer > 0);

    // Update Rivals
    let myRank = 1;
    for (const r of rivals) {
      if (r.hurtTimer > 0) r.hurtTimer = Math.max(0, r.hurtTimer - dt);
      if (r.downTimer > 0) {
        r.downTimer -= dt;
        r.x += r.vx * dt;
        r.vx *= 0.92;
        if (r.downTimer <= 0) {
          r.hp = r.maxHp * 0.75;
          r.x = clamp(r.x, -0.75, 0.75);
          r.speed = r.baseSpeed * 0.75;
        }
      } else {
        // Rubber-banding AI keeps races exciting!
        const gap = player.z - r.z;
        const targetSpd = r.baseSpeed + clamp(gap * 0.65, -2400, 3200);
        r.speed += (targetSpd - r.speed) * Math.min(1, dt * 1.8);
        r.z += r.speed * dt;

        // Lateral weaving + attacking player when side-by-side
        const dz = Math.abs(r.z - player.z);
        const dx = player.x - r.x;
        if (dz < 360 && player.crashTimer <= 0 && Math.abs(dx) > 0.24) {
          r.x += Math.sign(dx) * 0.38 * dt;
        }
        r.x += r.vx * dt;
        r.vx *= 0.90;
        r.x = clamp(r.x, -0.95, 0.95);

        if (dz < 175 && Math.abs(dx) < 0.34 && player.crashTimer <= 0 && player.yAir < 40) {
          r.atkCooldown -= dt;
          if (r.atkCooldown <= 0.35 && r.atkCooldown > 0) {
            r.atkWindup = 1;
          } else if (r.atkCooldown <= 0) {
            r.atkWindup = 0;
            r.atkCooldown = 1.5 + Math.random() * 1.2;
            const rw = WEAPONS[r.weapon] || WEAPONS.fist;
            player.hp -= rw.dmg * 0.55;
            player.hurtTimer = 0.28;
            player.x += Math.sign(dx || 1) * 0.22;
            audio.playHit(true);
            addSparks(W / 2, VIEW_H - 95, "#ef4444", 10);
            addPopup(`⚠️ 遭 ${r.name} ${rw.icon} 偷袭！`, "#f87171", "按 J 反击抢他武器！");
            if (player.hp <= 0) {
              player.crashTimer = 1.6;
              player.speed *= 0.2;
              player.hp = player.maxHp * 0.55;
              audio.playCrash();
            }
          }
        } else {
          r.atkWindup = 0;
        }

        // Bump physics into rival
        if (dz < 95 && Math.abs(player.x - r.x) < 0.16 && player.yAir < 35) {
          const push = Math.sign(r.x - player.x || 1);
          r.vx += push * 1.1;
          player.x -= push * 0.12;
        }
      }
      if (r.z > player.z) myRank++;
    }

    // Traffic Cars
    for (const c of traffic) {
      c.z += c.speed * dt;
      if (c.z < player.z - 800 && c.z < trackLenPx - 4000) {
        c.z = player.z + 18000 + Math.random() * 6000;
      }
      if (Math.abs(c.z - player.z) < 120 && Math.abs(c.x - player.x) < 0.26 && player.yAir < 45 && player.crashTimer <= 0) {
        player.crashTimer = 1.55;
        player.speed *= 0.18;
        player.hp -= 20;
        audio.playCrash();
        addSparks(W / 2, VIEW_H - 75, "#f97316", 18);
        addPopup("💥 追尾/撞车翻飞！", "#ef4444", "注意避让公路车流");
        if (player.hp <= 0) player.hp = player.maxHp * 0.5;
      }
    }

    // Highway Patrol Cop System
    if (!cop.active) {
      cop.cooldown -= dt;
      if (cop.cooldown <= 0 && player.z > 6000 && player.z < trackLenPx - 8000) {
        cop.active = true;
        cop.z = Math.max(0, player.z - 2200);
        cop.x = player.x > 0 ? -0.45 : 0.45;
        cop.hp = 100;
        cop.speed = player.maxSpeed * 1.05;
        addPopup("🚓 交警拉响警笛追来了！", "#38bdf8", "贴身按 K 一脚踹翻领 $600 赏金！");
      }
    } else {
      const targetSpd = player.z > cop.z ? player.maxSpeed * 1.14 : player.maxSpeed * 0.94;
      cop.speed += (targetSpd - cop.speed) * Math.min(1, dt * 2.2);
      cop.z += cop.speed * dt;
      cop.x += Math.sign(player.x - cop.x) * 0.55 * dt;
      cop.x = clamp(cop.x, -0.9, 0.9);
      if (performance.now() - lastSirenAt > 420 && Math.abs(cop.z - player.z) < 3500) {
        lastSirenAt = performance.now();
        audio.playSirenTick();
      }
      if (Math.abs(cop.z - player.z) < 170 && Math.abs(cop.x - player.x) < 0.30 && player.yAir < 40) {
        if (player.crashTimer > 0) {
          cop.active = false;
          cop.cooldown = 18;
          player.bounty = Math.max(0, player.bounty - 150);
          addPopup("🚨 被交警开出罚单 -$150", "#ef4444");
        } else {
          cop.atkTimer += dt;
          if (cop.atkTimer > 1.1) {
            cop.atkTimer = 0;
            player.hp -= 16;
            player.hurtTimer = 0.25;
            audio.playHit(true);
            addPopup("🚨 遭交警警棍重击！", "#f87171");
          }
        }
      }
      if (cop.z < player.z - 4200 || cop.z > player.z + 3200) {
        cop.active = false;
        cop.cooldown = 14;
      }
    }

    // Popups & sparks decay
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].ttl -= dt;
      if (popups[i].ttl <= 0) popups.splice(i, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 650 * dt;
      s.ttl -= dt;
      if (s.ttl <= 0) sparks.splice(i, 1);
    }

    // Report score & net state
    const progPct = clamp(Math.round((player.z / trackLenPx) * 100), 0, 100);
    const liveScore = Math.round(progPct * 15 + player.kos * 180 + Math.max(0, (13 - myRank) * 60));
    ctx.onScore?.(liveScore);
    ctx.reportPkState?.({
      score: liveScore,
      statusText: `第${myRank}名 · 进度 ${progPct}% · KO ${player.kos}`
    });

    if (ctx.isMultiplayer() && performance.now() - lastNetSendAt > 80) {
      lastNetSendAt = performance.now();
      ctx.net?.sendAction({
        type: "rr_sync",
        z: Math.round(player.z),
        x: Number(player.x.toFixed(3)),
        speed: Math.round(player.speed),
        kos: player.kos
      }, { reliable: false });
    }

    // Check Finish
    if (player.z >= trackLenPx - SEG_LEN * 2) {
      raceState = "finished";
      const prizeByRank = myRank === 1 ? trackObj.reward : myRank === 2 ? Math.round(trackObj.reward * 0.65) : myRank === 3 ? Math.round(trackObj.reward * 0.45) : Math.round(trackObj.reward * 0.22);
      const earned = prizeByRank + player.bounty;
      meta.cash += earned;
      if (myRank === 1) meta.wins++;
      saveMeta(meta);
      audio.playPickup();

      const mm = Math.floor(raceElapsed / 60);
      const ss = (raceElapsed % 60).toFixed(1).padStart(4, "0");
      finishInfo = { rank: myRank, kos: player.kos, earned, timeStr: `${mm}:${ss}` };
      ctx.reportPkState?.({ score: liveScore + (myRank === 1 ? 600 : 200), over: true, statusText: `🏁 第 ${myRank} 名完赛` });
      renderGarage(finishInfo);
    }
  }

  // ===== Pseudo-3D Projection & Drawing =====
  function projectPoint(worldZ, worldX, worldY, camZ, camX, camY) {
    const dz = Math.max(1, worldZ - camZ);
    const scale = CAM_DEPTH / dz;
    const x = Math.round((W / 2) + scale * (worldX - camX) * (W / 2));
    const y = Math.round((VIEW_H / 2) - scale * (worldY - camY) * (VIEW_H / 2));
    const w = Math.round(scale * ROAD_W * (W / 2));
    return { x, y, w, scale };
  }

  function drawBikeSprite(cx, by, scalePx, color, accent, lean = 0, label = "", opts = {}) {
    if (scalePx < 4 || by < 20 || by > VIEW_H + 60) return;
    g.save();
    g.translate(cx, by);
    g.rotate(lean * 0.22);
    const sc = scalePx / 54;
    g.scale(sc, sc);

    // Shadow
    g.fillStyle = "rgba(0,0,0,0.42)";
    g.beginPath();
    g.ellipse(0, 4, 22, 6, 0, 0, Math.PI * 2);
    g.fill();

    // Rear tire
    g.fillStyle = "#0f172a";
    g.fillRect(-7, -22, 14, 22);
    g.fillStyle = "#475569";
    g.fillRect(-3, -18, 6, 14);

    // Fairing & Chassis
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-15, -18);
    g.lineTo(-10, -42);
    g.lineTo(10, -42);
    g.lineTo(15, -18);
    g.closePath();
    g.fill();

    // Accent stripes + twin exhausts
    g.fillStyle = accent;
    g.fillRect(-8, -36, 16, 6);
    g.fillStyle = "#94a3b8";
    g.fillRect(-16, -16, 5, 11);
    g.fillRect(11, -16, 5, 11);

    // Taillight or Cop Flashers
    if (opts.isCop) {
      const flash = Math.floor(performance.now() / 110) % 2 === 0;
      g.fillStyle = flash ? "#ef4444" : "#3b82f6";
      g.fillRect(-11, -30, 8, 5);
      g.fillStyle = flash ? "#3b82f6" : "#ef4444";
      g.fillRect(3, -30, 8, 5);
    } else {
      g.fillStyle = "#ef4444";
      g.fillRect(-5, -26, 10, 4);
    }

    // Rider torso & helmet
    g.fillStyle = opts.isCop ? "#1e3a8a" : "#1e293b";
    g.fillRect(-10, -64, 20, 26);
    g.fillStyle = opts.isCop ? "#f8fafc" : accent;
    g.beginPath();
    g.arc(0, -73, 10, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#0f172a";
    g.fillRect(-7, -75, 14, 5);

    // Attack swing animation
    if (opts.atkTimer > 0) {
      const side = opts.atkSide || 1;
      g.strokeStyle = opts.weaponColor || "#fde047";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(side * 8, opts.atkKind === "kick" ? -28 : -54);
      g.lineTo(side * 40, opts.atkKind === "kick" ? -20 : -52);
      g.stroke();
    } else if (opts.windup) {
      g.fillStyle = "#ef4444";
      g.font = "bold 16px sans-serif";
      g.textAlign = "center";
      g.fillText("⚠️", 0, -90);
    }

    g.restore();

    if (label && scalePx > 14) {
      g.save();
      g.font = "bold 11px sans-serif";
      g.textAlign = "center";
      g.fillStyle = opts.isCop ? "#7dd3fc" : opts.isNet ? "#f0abfc" : "#fef08a";
      g.fillText(label, cx, by - scalePx * 1.65);
      g.restore();
    }
  }

  function drawProp(kind, sx, sy, wScale, label = "") {
    if (wScale < 3) return;
    if (kind === "arch") {
      g.fillStyle = "#0f172a";
      const bw = Math.max(40, wScale * 2.1);
      const bh = Math.max(18, wScale * 0.72);
      g.fillRect(sx - bw / 2, sy - bh, 8, bh);
      g.fillRect(sx + bw / 2 - 8, sy - bh, 8, bh);
      g.fillStyle = label === "FINISH" ? "#ef4444" : "#f59e0b";
      g.fillRect(sx - bw / 2, sy - bh, bw, Math.max(12, bh * 0.28));
      g.fillStyle = "#ffffff";
      g.font = `bold ${Math.max(10, Math.round(bh * 0.22))}px sans-serif`;
      g.textAlign = "center";
      g.fillText(label, sx, sy - bh * 0.78);
      return;
    }
    const h = Math.max(8, wScale * 1.1);
    const w = Math.max(4, h * 0.34);
    if (kind === "palm") {
      g.fillStyle = "#78350f";
      g.fillRect(sx - w * 0.16, sy - h, w * 0.32, h);
      g.fillStyle = "#16a34a";
      g.beginPath();
      g.ellipse(sx, sy - h, w * 1.2, h * 0.22, 0, 0, Math.PI * 2);
      g.fill();
    } else if (kind === "cactus") {
      g.fillStyle = "#15803d";
      g.fillRect(sx - w * 0.22, sy - h * 0.78, w * 0.44, h * 0.78);
      g.fillRect(sx - w * 0.65, sy - h * 0.55, w * 0.45, w * 0.28);
    } else if (kind === "pine") {
      g.fillStyle = "#451a03";
      g.fillRect(sx - w * 0.16, sy - h * 0.28, w * 0.32, h * 0.28);
      g.fillStyle = "#14532d";
      g.beginPath();
      g.moveTo(sx, sy - h);
      g.lineTo(sx - w * 0.75, sy - h * 0.2);
      g.lineTo(sx + w * 0.75, sy - h * 0.2);
      g.closePath();
      g.fill();
    } else if (kind === "city" || kind === "neon") {
      g.fillStyle = "#1e293b";
      g.fillRect(sx - w * 0.5, sy - h * 1.2, w, h * 1.2);
      g.fillStyle = kind === "neon" ? "#ec4899" : "#fde047";
      g.fillRect(sx - w * 0.3, sy - h * 1.0, w * 0.22, w * 0.22);
      g.fillRect(sx + w * 0.08, sy - h * 0.75, w * 0.22, w * 0.22);
    } else {
      g.fillStyle = "#f59e0b";
      g.fillRect(sx - w * 0.5, sy - h * 0.6, w, h * 0.36);
      g.fillStyle = "#64748b";
      g.fillRect(sx - 2, sy - h * 0.24, 4, h * 0.24);
    }
  }

  function render() {
    if (!player || !segments.length) return;
    const baseIdx = Math.floor(player.z / SEG_LEN) % segments.length;
    const baseSeg = segments[baseIdx] || segments[0];
    const basePct = (player.z % SEG_LEN) / SEG_LEN;
    const camY = baseSeg.p1.y + (baseSeg.p2.y - baseSeg.p1.y) * basePct + CAM_H + player.yAir;

    // 1. Sky + Sun + Parallax Mountains
    const skyGrad = g.createLinearGradient(0, 0, 0, VIEW_H * 0.58);
    skyGrad.addColorStop(0, trackObj.skyTop);
    skyGrad.addColorStop(1, trackObj.skyBot);
    g.fillStyle = skyGrad;
    g.fillRect(0, 0, W, VIEW_H);

    // Sun
    const sunX = W * 0.5 - baseSeg.curve * 22;
    g.fillStyle = trackObj.sunColor;
    g.beginPath();
    g.arc(sunX, VIEW_H * 0.30, 36, 0, Math.PI * 2);
    g.fill();

    // Mountains silhouette
    g.fillStyle = trackObj.mountainColor;
    g.beginPath();
    g.moveTo(0, VIEW_H);
    for (let px = 0; px <= W + 60; px += 70) {
      const mh = Math.sin(px * 0.011 + baseIdx * 0.02) * 26 + 44;
      g.lineTo(px, VIEW_H * 0.52 - mh);
    }
    g.lineTo(W, VIEW_H);
    g.closePath();
    g.fill();

    // 2. Project road segments back-to-front
    let dxCurve = -(baseSeg.curve * basePct);
    let xOffset = 0;
    let maxY = VIEW_H;
    const projected = [];

    for (let n = 0; n < DRAW_DIST; n++) {
      const idx = baseIdx + n;
      if (idx >= segments.length) break;
      const seg = segments[idx];
      const p1 = projectPoint(seg.p1.z, player.x * ROAD_W - xOffset, seg.p1.y, player.z, 0, camY);
      xOffset += dxCurve;
      dxCurve += seg.curve;
      const p2 = projectPoint(seg.p2.z, player.x * ROAD_W - xOffset, seg.p2.y, player.z, 0, camY);

      if (p2.y >= maxY || p2.y < 0 || seg.p2.z <= player.z) continue;
      projected.push({ seg, p1, p2, n });

      // Grass
      g.fillStyle = seg.dark ? trackObj.grassA : trackObj.grassB;
      g.fillRect(0, p2.y, W, p1.y - p2.y + 1);

      // Rumble strips
      const rw1 = p1.w * 1.15;
      const rw2 = p2.w * 1.15;
      g.fillStyle = seg.dark ? trackObj.rumbleA : trackObj.rumbleB;
      g.beginPath();
      g.moveTo(p1.x - rw1, p1.y);
      g.lineTo(p2.x - rw2, p2.y);
      g.lineTo(p2.x + rw2, p2.y);
      g.lineTo(p1.x + rw1, p1.y);
      g.closePath();
      g.fill();

      // Road asphalt
      g.fillStyle = seg.dark ? trackObj.roadA : trackObj.roadB;
      g.beginPath();
      g.moveTo(p1.x - p1.w, p1.y);
      g.lineTo(p2.x - p2.w, p2.y);
      g.lineTo(p2.x + p2.w, p2.y);
      g.lineTo(p1.x + p1.w, p1.y);
      g.closePath();
      g.fill();

      // Center lane dashes
      if (!seg.dark) {
        g.fillStyle = "#fde047";
        const lw1 = Math.max(2, p1.w * 0.025);
        const lw2 = Math.max(1, p2.w * 0.025);
        g.beginPath();
        g.moveTo(p1.x - lw1, p1.y);
        g.lineTo(p2.x - lw2, p2.y);
        g.lineTo(p2.x + lw2, p2.y);
        g.lineTo(p1.x + lw1, p1.y);
        g.closePath();
        g.fill();
      }
      maxY = p2.y;
    }

    // Helper to interpolate entity screen coords on road
    function findEntityScreen(ez, ex) {
      const rel = Math.floor((ez - player.z) / SEG_LEN);
      if (rel < 0 || rel >= DRAW_DIST) return null;
      const hit = projected.find((p) => p.seg.idx === baseIdx + rel);
      if (!hit) return null;
      const sx = hit.p1.x + ex * hit.p1.w;
      return { sx, sy: hit.p1.y, scalePx: Math.max(8, hit.p1.w * 0.14), rel };
    }

    // Collect drawables back-to-front
    const drawables = [];
    for (const item of projected) {
      for (const prop of item.seg.props) {
        drawables.push({
          depth: item.n,
          fn: () => drawProp(prop.kind, item.p1.x + prop.side * item.p1.w, item.p1.y, item.p1.w * 0.16 * (prop.scale || 1), prop.label || "")
        });
      }
    }

    for (const r of rivals) {
      const scr = findEntityScreen(r.z, r.x);
      if (!scr) continue;
      drawables.push({
        depth: scr.rel,
        fn: () => {
          if (r.downTimer > 0) {
            g.fillStyle = r.color;
            g.fillRect(scr.sx - scr.scalePx * 0.5, scr.sy - scr.scalePx * 0.35, scr.scalePx, scr.scalePx * 0.3);
          } else {
            drawBikeSprite(scr.sx, scr.sy, scr.scalePx, r.hurtTimer > 0 ? "#ffffff" : r.color, "#f8fafc", r.vx * 0.3, r.name, { windup: r.atkWindup });
          }
        }
      });
    }

    if (cop.active) {
      const scr = findEntityScreen(cop.z, cop.x);
      if (scr) {
        drawables.push({
          depth: scr.rel,
          fn: () => drawBikeSprite(scr.sx, scr.sy, scr.scalePx * 1.04, "#0f172a", "#38bdf8", 0, "🚨 巡逻交警", { isCop: true })
        });
      }
    }

    if (netOpp) {
      const scr = findEntityScreen(netOpp.z, netOpp.x);
      if (scr) {
        drawables.push({
          depth: scr.rel,
          fn: () => drawBikeSprite(scr.sx, scr.sy, scr.scalePx * 1.05, "#e879f9", "#fae8ff", 0, `⚔️ ${netOpp.nick || "好友"}`, { isNet: true })
        });
      }
    }

    for (const c of traffic) {
      const scr = findEntityScreen(c.z, c.x);
      if (!scr) continue;
      drawables.push({
        depth: scr.rel,
        fn: () => {
          const cw = scr.scalePx * (c.kind === "truck" ? 1.45 : 1.18);
          const ch = scr.scalePx * (c.kind === "truck" ? 1.35 : 0.86);
          g.fillStyle = "rgba(0,0,0,0.4)";
          g.fillRect(scr.sx - cw / 2, scr.sy - 4, cw, 6);
          g.fillStyle = c.color;
          g.fillRect(scr.sx - cw / 2, scr.sy - ch, cw, ch);
          g.fillStyle = "#0f172a";
          g.fillRect(scr.sx - cw * 0.36, scr.sy - ch * 0.86, cw * 0.72, ch * 0.32);
          g.fillStyle = "#ef4444";
          g.fillRect(scr.sx - cw * 0.42, scr.sy - ch * 0.25, cw * 0.22, ch * 0.14);
          g.fillRect(scr.sx + cw * 0.20, scr.sy - ch * 0.25, cw * 0.22, ch * 0.14);
        }
      });
    }

    drawables.sort((a, b) => b.depth - a.depth);
    for (const d of drawables) d.fn();

    // 3. Player Bike (bottom center)
    const pY = VIEW_H - 18 - Math.min(95, player.yAir * 0.22);
    const wObj = WEAPONS[player.weapon] || WEAPONS.fist;
    if (player.crashTimer > 0) {
      g.fillStyle = "#ef4444";
      g.font = "bold 20px sans-serif";
      g.textAlign = "center";
      g.fillText("💥 摔车翻滚中！快爬回战车！", W / 2, VIEW_H - 85);
    } else {
      drawBikeSprite(W / 2, pY, 72, player.hurtTimer > 0 ? "#ffffff" : player.color, player.accent, player.lean, "", {
        atkTimer: player.atkTimer,
        atkSide: player.atkSide,
        atkKind: player.atkKind,
        weaponColor: wObj.color
      });
    }

    // Sparks
    for (const s of sparks) {
      g.fillStyle = s.color;
      g.fillRect(s.x, s.y, 4, 4);
    }

    // Popups
    popups.forEach((p, i) => {
      g.save();
      g.globalAlpha = Math.min(1, p.ttl * 1.4);
      g.textAlign = "center";
      g.font = "bold 19px sans-serif";
      g.fillStyle = p.color;
      g.fillText(p.text, W / 2, 112 + i * 36);
      if (p.sub) {
        g.font = "bold 12px sans-serif";
        g.fillStyle = "#e2e8f0";
        g.fillText(p.sub, W / 2, 128 + i * 36);
      }
      g.restore();
    });

    // Countdown banner
    if (raceState === "countdown") {
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillRect(0, 0, W, VIEW_H);
      const secNum = Math.max(1, Math.ceil(countdownSec));
      g.fillStyle = secNum === 1 ? "#facc15" : "#ef4444";
      g.font = "900 72px sans-serif";
      g.textAlign = "center";
      g.fillText(String(secNum), W / 2, VIEW_H / 2 + 20);
      g.fillStyle = "#f8fafc";
      g.font = "bold 16px sans-serif";
      g.fillText("紧握油门 · 准备发车！", W / 2, VIEW_H / 2 + 56);
    }

    // 4. Classic Top Rearview Mirror
    const mirW = 190, mirH = 40;
    const mirX = (W - mirW) / 2, mirY = 10;
    g.fillStyle = "#090d16";
    g.strokeStyle = "#94a3b8";
    g.lineWidth = 3;
    g.fillRect(mirX, mirY, mirW, mirH);
    g.strokeRect(mirX, mirY, mirW, mirH);
    g.fillStyle = "#334155";
    g.fillRect(mirX + 24, mirY + 14, mirW - 48, mirH - 16);
    // Show rear chasing rivals/cop inside mirror
    for (const r of rivals) {
      const behind = player.z - r.z;
      if (behind > 0 && behind < 1900 && r.downTimer <= 0) {
        const bx = mirX + mirW / 2 + clamp((r.x - player.x) * 45, -70, 70);
        g.fillStyle = r.color;
        g.fillRect(bx - 4, mirY + 20 + (1 - behind / 1900) * 10, 8, 8);
      }
    }
    if (cop.active && player.z - cop.z > 0 && player.z - cop.z < 2400) {
      const flash = Math.floor(performance.now() / 110) % 2 === 0;
      g.fillStyle = flash ? "#ef4444" : "#38bdf8";
      g.beginPath();
      g.arc(mirX + mirW / 2, mirY + 24, 5, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#64748b";
    g.font = "bold 9px sans-serif";
    g.textAlign = "left";
    g.fillText("后视镜", mirX + 6, mirY + 11);

    // 5. Authentic Road Rash Dashboard HUD (bottom 104px)
    g.fillStyle = "#0b1120";
    g.fillRect(0, VIEW_H, W, DASH_H);
    g.strokeStyle = "#334155";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, VIEW_H);
    g.lineTo(W, VIEW_H);
    g.stroke();

    const kmh = Math.round(player.speed / 52);
    const rankNow = 1 + rivals.filter((r) => r.z > player.z).length;
    const progPct = clamp((player.z / trackLenPx) * 100, 0, 100);

    // Left: Speedometer + Gear + NOS
    g.fillStyle = "#f8fafc";
    g.font = "900 32px monospace";
    g.textAlign = "left";
    g.fillText(`${kmh}`, 18, VIEW_H + 42);
    g.font = "bold 12px sans-serif";
    g.fillStyle = "#94a3b8";
    g.fillText("KM/H", 86, VIEW_H + 42);
    g.fillStyle = "#fbbf24";
    g.fillText(`挡位 ${Math.min(6, Math.max(1, Math.ceil(kmh / 55)))}`, 18, VIEW_H + 64);
    // NOS bar
    g.fillStyle = "#1e293b";
    g.fillRect(18, VIEW_H + 74, 150, 14);
    g.fillStyle = "#38bdf8";
    g.fillRect(18, VIEW_H + 74, Math.round(150 * (player.nos / player.maxNos)), 14);
    g.fillStyle = "#f8fafc";
    g.font = "bold 10px sans-serif";
    g.fillText("氮气 NOS", 22, VIEW_H + 85);

    // Center-Left: Player Stamina & Target Enemy HP
    g.fillStyle = "#cbd5e1";
    g.font = "bold 12px sans-serif";
    g.fillText("我方体力/耐撞", 200, VIEW_H + 26);
    g.fillStyle = "#1e293b";
    g.fillRect(200, VIEW_H + 32, 185, 16);
    g.fillStyle = player.hp > 35 ? "#22c55e" : "#ef4444";
    g.fillRect(200, VIEW_H + 32, Math.round(185 * clamp(player.hp / player.maxHp, 0, 1)), 16);

    const tName = player.lastTarget ? `${player.lastTarget.name}` : "等待近身对手";
    const tPct = player.lastTarget ? clamp(player.lastTarget.hp / player.lastTarget.maxHp, 0, 1) : 0;
    g.fillStyle = "#cbd5e1";
    g.fillText(`目标: ${tName}`, 200, VIEW_H + 66);
    g.fillStyle = "#1e293b";
    g.fillRect(200, VIEW_H + 72, 185, 16);
    g.fillStyle = "#f97316";
    g.fillRect(200, VIEW_H + 72, Math.round(185 * tPct), 16);

    // Center-Right: Current Weapon + Rank + KO + Bounty
    g.fillStyle = "#1e293b";
    g.fillRect(415, VIEW_H + 16, 155, 74);
    g.strokeStyle = "rgba(148,163,184,0.3)";
    g.strokeRect(415, VIEW_H + 16, 155, 74);
    g.fillStyle = "#94a3b8";
    g.font = "bold 11px sans-serif";
    g.fillText("当前手持武器", 425, VIEW_H + 34);
    g.fillStyle = "#fde047";
    g.font = "bold 18px sans-serif";
    g.fillText(`${wObj.icon} ${wObj.name}`, 425, VIEW_H + 64);

    // Right: Rank, Track Progress Bar, Bounty
    g.fillStyle = "#fbbf24";
    g.font = "900 28px sans-serif";
    g.fillText(`第 ${rankNow} 名`, 595, VIEW_H + 38);
    g.fillStyle = "#94a3b8";
    g.font = "bold 12px sans-serif";
    g.fillText(`/ 12 · 击倒 ${player.kos} · 赏金 +$${player.bounty}`, 675, VIEW_H + 36);

    g.fillStyle = "#1e293b";
    g.fillRect(595, VIEW_H + 56, 245, 16);
    g.fillStyle = "#a855f7";
    g.fillRect(595, VIEW_H + 56, Math.round(245 * (progPct / 100)), 16);
    g.fillStyle = "#f8fafc";
    g.font = "bold 11px sans-serif";
    g.fillText(`${trackObj.icon} ${trackObj.name} · 赛程 ${progPct.toFixed(0)}%`, 602, VIEW_H + 68);
  }

  function loop(ts) {
    if (destroyed) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    step(dt);
    if (raceState !== "garage") render();
    rafId = requestAnimationFrame(loop);
  }

  // ===== Input & Lifecycle =====
  function onKeyDown(e) {
    if (raceState !== "racing" && raceState !== "countdown") return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    keys[e.code] = true;
    keys[e.key] = true;
    if (e.code === "KeyJ" || e.code === "KeyZ") triggerAttack("punch");
    if (e.code === "KeyK" || e.code === "KeyX") triggerAttack("kick");
  }

  function onKeyUp(e) {
    keys[e.code] = false;
    keys[e.key] = false;
  }

  padBar.append(
    makePadBtn("⬅️ 左压", () => { touchInput.left = true; }, () => { touchInput.left = false; }),
    makePadBtn("➡️ 右压", () => { touchInput.right = true; }, () => { touchInput.right = false; }),
    makePadBtn("⛽ 油门", () => { touchInput.accel = true; }, () => { touchInput.accel = false; }),
    makePadBtn("🔥 氮气", () => { touchInput.nos = true; }, () => { touchInput.nos = false; }, "nos"),
    makePadBtn("👊 挥拳/夺武器 (J)", () => triggerAttack("punch"), null, "atk"),
    makePadBtn("🦵 飞脚踹飞 (K)", () => triggerAttack("kick"), null, "atk")
  );

  btnGarage.onclick = () => {
    raceState = "garage";
    renderGarage();
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);

  ctx.setHint("W/↑加速 · A/D压弯 · J挥拳夺武器 · K飞脚踹翻对手与交警 · Shift/空格氮气喷射 · 赚奖金可买神车");
  ctx.setStatus("暴力摩托 · 战备车库");
  renderGarage();
  rafId = requestAnimationFrame(loop);

  return {
    reset() {
      startRace();
    },
    onNetStart(info) {
      if (ctx.isMultiplayer() && info?.seed) startRace(info.seed);
    },
    onNetAction(msg) {
      const p = msg?.payload;
      if (!p || p.type !== "rr_sync") return;
      netOpp = { z: p.z, x: p.x, speed: p.speed, kos: p.kos, nick: msg.fromNick || "好友" };
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      audio.destroy();
      root.remove();
    }
  };
}

export const ROAD_RASH_GAMES = {
  road_rash: (container, ctx) => mountRoadRash(container, ctx)
};
