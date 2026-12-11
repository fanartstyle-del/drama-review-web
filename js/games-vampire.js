// Vampire Survivors (吸血鬼幸存者) — Gothic Pixel Roguelike for Battle Mode (v7.0)
// Supports Solo (character select + meta-upgrades + pause + 6 weapons + 6 evolutions)
// AND True Shared-Map 2-Player Co-op Multiplayer (Host authoritative sim + Guest synced rendering & ally revive)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

const W = 800;
const H = 520;
const TILE = 48;
const META_KEY = "drama_vs_meta_v1";

// ===== Deterministic RNG & Spatial Hash =====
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

function hash2d(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function escHtml(s) {
  return String(s || "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch]));
}

// ===== Characters, Weapons, Passives & Evolutions =====
const CHARACTERS = {
  antonio: {
    id: "antonio",
    name: "安东尼奥",
    title: "血鞭猎手",
    icon: "🩸",
    weapon: "whip",
    color: "#dc2626",
    cape: "#7f1d1d",
    desc: "初始【血鞭】· 最大生命 +20 · 伤害 +15%",
    bonus: { maxHp: 20, might: 0.15 }
  },
  imelda: {
    id: "imelda",
    name: "伊梅尔达",
    title: "秘法学徒",
    icon: "🪄",
    weapon: "wand",
    color: "#38bdf8",
    cape: "#1e3a8a",
    desc: "初始【魔杖】· 经验 +25% · 冷却 -8%",
    bonus: { xpMult: 0.25, cdBonus: 0.08 }
  },
  gennaro: {
    id: "gennaro",
    name: "杰纳罗",
    title: "影刃刺客",
    icon: "🗡️",
    weapon: "knife",
    color: "#10b981",
    cape: "#064e3b",
    desc: "初始【飞刀】· 全武器投射物 +1 · 移速 +10%",
    bonus: { amount: 1, speedMult: 0.1 }
  },
  pasqualina: {
    id: "pasqualina",
    name: "帕斯夸利娜",
    title: "圣典修士",
    icon: "📖",
    weapon: "bible",
    color: "#a855f7",
    cape: "#581c87",
    desc: "初始【国王圣经】· 攻击范围 +18% · 移速 +12%",
    bonus: { areaMult: 0.18, speedMult: 0.12 }
  }
};

const WEAPONS = {
  whip: {
    id: "whip", name: "血鞭", evoId: "bloody_tear", evoName: "血泪长鞭",
    icon: "🩸", evoIcon: "🌹", passiveReq: "hollow_heart",
    desc: "挥出横扫鞭影击退前方敌人",
    evoDesc: "超武进化！暴击翻倍 + 命中吸血回复生命",
    maxLv: 5
  },
  wand: {
    id: "wand", name: "魔杖", evoId: "holy_wand", evoName: "圣魔杖",
    icon: "🪄", evoIcon: "✨", passiveReq: "empty_tome",
    desc: "自动锁定最近敌人发射奥术法球",
    evoDesc: "超武进化！零间隔疾风穿透圣光弹幕",
    maxLv: 5
  },
  knife: {
    id: "knife", name: "飞刀", evoId: "thousand_edge", evoName: "千刃风暴",
    icon: "🗡️", evoIcon: "⚔️", passiveReq: "bracer",
    desc: "沿移动方向高速连射锋利飞刀",
    evoDesc: "超武进化！源源不断的穿透银刃狂潮",
    maxLv: 5
  },
  garlic: {
    id: "garlic", name: "大蒜圣环", evoId: "soul_eater", evoName: "噬魂者",
    icon: "🧄", evoIcon: "🖤", passiveReq: "pummarola",
    desc: "周身圣洁领域持续灼烧并击退近身怪",
    evoDesc: "超武进化！巨大暗紫黑洞吸取击杀生命",
    maxLv: 5
  },
  bible: {
    id: "bible", name: "国王圣经", evoId: "unholy_vespers", evoName: "邪恶晚祷",
    icon: "📖", evoIcon: "🌌", passiveReq: "spellbinder",
    desc: "召唤魔典环绕自身碾碎靠近的尸潮",
    evoDesc: "超武进化！永久不息的炽烈暗红飞书阵",
    maxLv: 5
  },
  lightning: {
    id: "lightning", name: "闪电戒指", evoId: "thunder_loop", evoName: "雷霆之环",
    icon: "⚡", evoIcon: "🌩️", passiveReq: "duplicator",
    desc: "随机召唤天雷轰击视野内敌人并造成范围伤",
    evoDesc: "超武进化！双段连锁高压雷暴毁灭屏幕",
    maxLv: 5
  }
};

const PASSIVES = {
  hollow_heart: { id: "hollow_heart", name: "空心之心", icon: "🫀", desc: "最大生命值每级 +25 并即时回血", forWeapon: "whip", maxLv: 5 },
  empty_tome: { id: "empty_tome", name: "空白之书", icon: "📘", desc: "全武器冷却时间每级缩短 8%", forWeapon: "wand", maxLv: 5 },
  bracer: { id: "bracer", name: "秘银护腕", icon: "🥊", desc: "弹道速度 +15%、伤害 +8%/级", forWeapon: "knife", maxLv: 5 },
  pummarola: { id: "pummarola", name: "圣愈番茄", icon: "🍅", desc: "每秒持续恢复 +0.8 生命值/级", forWeapon: "garlic", maxLv: 5 },
  spellbinder: { id: "spellbinder", name: "咒语束缚", icon: "🔮", desc: "范围 +12%、持续时间 +15%/级", forWeapon: "bible", maxLv: 5 },
  duplicator: { id: "duplicator", name: "复制指环", icon: "💍", desc: "全武器投射物数量与攻击大幅增强", forWeapon: "lightning", maxLv: 3 }
};

const META_DEFS = [
  { id: "might", name: "战神之力", icon: "⚔️", desc: "全伤害 +8%/级", costBase: 25, maxLv: 5 },
  { id: "maxHp", name: "不朽血脉", icon: "❤️", desc: "生命上限 +18/级", costBase: 20, maxLv: 5 },
  { id: "speed", name: "幽影疾步", icon: "🥾", desc: "移动速度 +6%/级", costBase: 20, maxLv: 5 },
  { id: "magnet", name: "灵魂磁力", icon: "🧲", desc: "拾取范围 +24/级", costBase: 18, maxLv: 5 },
  { id: "greed", name: "黄金贪婪", icon: "🪙", desc: "金币收益 +15%/级", costBase: 22, maxLv: 5 }
];

// Enemy type catalog (index used directly in compact network snapshots)
const ENEMY_TYPES = [
  { id: "bat", name: "暗夜血蝠", r: 9, hp: 10, spd: 86, dmg: 8, xp: 2, score: 10, col: "#7c3aed" },
  { id: "skeleton", name: "枯骨剑士", r: 10, hp: 22, spd: 62, dmg: 11, xp: 3, score: 18, col: "#e2e8f0" },
  { id: "zombie", name: "腐化僵尸", r: 12, hp: 42, spd: 52, dmg: 14, xp: 5, score: 26, col: "#4ade80" },
  { id: "ghost", name: "苍白幽灵", r: 10, hp: 36, spd: 96, dmg: 13, xp: 6, score: 32, col: "#67e8f9" },
  { id: "mage", name: "骸骨巫师", r: 11, hp: 64, spd: 58, dmg: 16, xp: 8, score: 45, col: "#c084fc" },
  { id: "knight", name: "深渊重甲", r: 14, hp: 145, spd: 54, dmg: 22, xp: 14, score: 80, col: "#64748b" },
  { id: "boss_bat", name: "巨翼蝙蝠王", r: 22, hp: 360, spd: 76, dmg: 22, xp: 35, score: 300, col: "#be123c", boss: true },
  { id: "boss_lord", name: "血月领主", r: 25, hp: 820, spd: 68, dmg: 28, xp: 65, score: 650, col: "#991b1b", boss: true },
  { id: "reaper", name: "猩红死神", r: 28, hp: 2200, spd: 88, dmg: 40, xp: 120, score: 1500, col: "#ef4444", boss: true }
];

const PICKUP_KINDS = ["gem_b", "gem_g", "gem_r", "coin", "chicken", "magnet", "rosary", "freeze", "chest"];

// ===== Meta Progression Storage =====
function loadMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) || "{}");
    return {
      gold: Math.max(0, Number(raw.gold) || 0),
      bestKills: Math.max(0, Number(raw.bestKills) || 0),
      bestTime: Math.max(0, Number(raw.bestTime) || 0),
      upgrades: {
        might: clamp(Number(raw.upgrades?.might) || 0, 0, 5),
        maxHp: clamp(Number(raw.upgrades?.maxHp) || 0, 0, 5),
        speed: clamp(Number(raw.upgrades?.speed) || 0, 0, 5),
        magnet: clamp(Number(raw.upgrades?.magnet) || 0, 0, 5),
        greed: clamp(Number(raw.upgrades?.greed) || 0, 0, 5)
      }
    };
  } catch (_e) {
    return { gold: 0, bestKills: 0, bestTime: 0, upgrades: { might: 0, maxHp: 0, speed: 0, magnet: 0, greed: 0 } };
  }
}

function saveMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (_e) {}
}

// ===== Pixel Sprite Cache Generator =====
function makeSpriteCanvas(pattern, px, colors) {
  const h = pattern.length;
  const w = pattern[0].length;
  const c = document.createElement("canvas");
  c.width = w * px;
  c.height = h * px;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  for (let r = 0; r < h; r++) {
    const row = pattern[r];
    for (let col = 0; col < w; col++) {
      const ch = row[col];
      if (ch === "." || ch === " ") continue;
      g.fillStyle = colors[ch] || "#fff";
      g.fillRect(col * px, r * px, px, px);
    }
  }
  return c;
}

const SPRITE_PATTERNS = {
  hero: [
    "...OOOO...",
    "..OHHHHO..",
    "..OHSSHO..",
    "..OSSESO..",
    "...OOOO...",
    "..OCCCCC..",
    ".OCBBBBCO.",
    ".OCBBBBCO.",
    "..OBBBBO..",
    "...OOOO...",
    "..OO..OO..",
    "..BB..BB.."
  ],
  bat: [
    ".W......W.",
    "WW..OO..WW",
    "WWWOEEOWWW",
    ".WWOOOOOW.",
    "...OOOO...",
    "...O..O..."
  ],
  skeleton: [
    "..OOOO..",
    ".OSSSSO.",
    ".OSEESO.",
    "..OSSO..",
    "..OOOO..",
    ".OSOOOS.",
    "O.OOOO.O",
    "..O..O..",
    ".OO..OO."
  ],
  zombie: [
    "..OOOO..",
    ".OGGGGO.",
    ".OGRRGO.",
    "..OOOO..",
    ".OCCCCO.",
    "OGCCCCGO",
    "..OOOO..",
    "..O..O..",
    ".OO..OO."
  ],
  ghost: [
    "...OOOO...",
    "..OWWWWO..",
    ".OWEEEWO..",
    ".OWWWWWWO.",
    ".OWWWWWWO.",
    ".OWWWWWWO.",
    ".OW.WW.WO."
  ],
  mage: [
    "...PPPP...",
    "..PPPPPP..",
    "..OSSSSO..",
    "..OERERO..",
    "..OPPPPO..",
    ".OPGGGGPO.",
    ".O.PPPP.O.",
    "...OOOO..."
  ],
  knight: [
    "..MMMMMM..",
    ".MMMMMMMM.",
    ".MMMEEMMM.",
    ".MMMMMMMM.",
    "OMMMMMMMMO",
    "OMMCCCCMMO",
    ".OMMMMMMO.",
    "..OM..MO..",
    ".OOO..OOO."
  ],
  chest: [
    ".OOOOOOOO.",
    "OGGGGGGGGO",
    "OGYYGGYYGO",
    "OOOOOOOOOO",
    "OGGYKKYGGO",
    "OGGGGGGGGO",
    ".OOOOOOOO."
  ]
};

function buildSpriteBank() {
  const bank = {};
  for (const ch of Object.values(CHARACTERS)) {
    bank[`hero_${ch.id}`] = makeSpriteCanvas(SPRITE_PATTERNS.hero, 2, {
      O: "#09090b", H: ch.color, S: "#fde68a", E: "#1e293b",
      C: ch.cape, B: ch.color
    });
  }
  bank.enemy_0 = makeSpriteCanvas(SPRITE_PATTERNS.bat, 2, { O: "#1e1b4b", W: "#6d28d9", E: "#f43f5e" });
  bank.enemy_1 = makeSpriteCanvas(SPRITE_PATTERNS.skeleton, 2, { O: "#0f172a", S: "#e2e8f0", E: "#ef4444" });
  bank.enemy_2 = makeSpriteCanvas(SPRITE_PATTERNS.zombie, 2, { O: "#052e16", G: "#4ade80", R: "#dc2626", C: "#475569" });
  bank.enemy_3 = makeSpriteCanvas(SPRITE_PATTERNS.ghost, 2, { O: "#164e63", W: "#cffafe", E: "#0284c7" });
  bank.enemy_4 = makeSpriteCanvas(SPRITE_PATTERNS.mage, 2, { O: "#1e1b4b", P: "#9333ea", S: "#cbd5e1", E: "#facc15", G: "#ec4899" });
  bank.enemy_5 = makeSpriteCanvas(SPRITE_PATTERNS.knight, 2, { O: "#09090b", M: "#94a3b8", E: "#ef4444", C: "#dc2626" });
  bank.enemy_6 = makeSpriteCanvas(SPRITE_PATTERNS.bat, 4, { O: "#450a0a", W: "#e11d48", E: "#fde047" });
  bank.enemy_7 = makeSpriteCanvas(SPRITE_PATTERNS.knight, 4, { O: "#450a0a", M: "#b91c1c", E: "#fde047", C: "#f59e0b" });
  bank.enemy_8 = makeSpriteCanvas(SPRITE_PATTERNS.mage, 4, { O: "#09090b", P: "#dc2626", S: "#fef2f2", E: "#fde047", G: "#facc15" });
  bank.chest = makeSpriteCanvas(SPRITE_PATTERNS.chest, 3, { O: "#291705", G: "#d97706", Y: "#fde047", K: "#1c1917" });
  return bank;
}

// ===== Lightweight Dedicated Chiptune Synth (Respects ctx.sfx.isEnabled()) =====
let vsAudioCtx = null;
function playVsTone(freq, dur = 0.06, type = "triangle", gainVal = 0.06, freqEnd = null, sfxCtrl = null) {
  if (sfxCtrl && !sfxCtrl.isEnabled()) return;
  if (!vsAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try { vsAudioCtx = new Ctor(); } catch (_e) { return; }
  }
  if (vsAudioCtx.state === "suspended") vsAudioCtx.resume().catch(() => {});
  const t = vsAudioCtx.currentTime;
  const osc = vsAudioCtx.createOscillator();
  const gain = vsAudioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(gainVal, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(vsAudioCtx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.01);
}

// ===== Main Game Mount =====
function mountVampireVs(container, ctx) {
  const sprites = buildSpriteBank();
  let meta = loadMeta();
  let chosenCharId = "antonio";

  // Build Root DOM
  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "vs-wrap";

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "vs-canvas";
  canvas.tabIndex = 0;

  // Top XP & Timer HUD overlay
  const hudTop = document.createElement("div");
  hudTop.className = "vs-hud-top";
  hudTop.innerHTML = `
    <div class="vs-xp-track"><div class="vs-xp-fill" id="vs-xp-fill"></div></div>
    <div class="vs-hud-row">
      <div class="vs-slots-col">
        <div class="vs-slot-strip" id="vs-weapon-slots"></div>
        <div class="vs-slot-strip" id="vs-passive-slots"></div>
      </div>
      <div class="vs-timer-box">
        <div class="vs-timer" id="vs-timer">00:00</div>
        <div class="vs-lv-badge" id="vs-lv-badge">LV 1</div>
      </div>
      <div class="vs-stat-col">
        <span class="vs-stat-pill" id="vs-kill-pill">💀 0</span>
        <span class="vs-stat-pill gold" id="vs-gold-pill">🪙 0</span>
        <button type="button" class="vs-mini-btn" id="vs-btn-pause" title="暂停/背包 (P / Esc)">⏸</button>
      </div>
    </div>
  `;

  // Co-op ally mini banner
  const coopBanner = document.createElement("div");
  coopBanner.className = "vs-coop-banner";
  coopBanner.hidden = true;

  // Interactive Modal Layer (Start / LevelUp / Chest / Pause / GameOver)
  const modalLayer = document.createElement("div");
  modalLayer.className = "vs-modal-layer";

  // Mobile / Mouse fallback virtual stick indicator
  const stickHint = document.createElement("div");
  stickHint.className = "vs-stick-ring";
  stickHint.hidden = true;

  wrap.append(canvas, hudTop, coopBanner, stickHint, modalLayer);
  container.appendChild(wrap);

  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  const xpFillEl = hudTop.querySelector("#vs-xp-fill");
  const wSlotsEl = hudTop.querySelector("#vs-weapon-slots");
  const pSlotsEl = hudTop.querySelector("#vs-passive-slots");
  const timerEl = hudTop.querySelector("#vs-timer");
  const lvBadgeEl = hudTop.querySelector("#vs-lv-badge");
  const killPillEl = hudTop.querySelector("#vs-kill-pill");
  const goldPillEl = hudTop.querySelector("#vs-gold-pill");
  const pauseBtnEl = hudTop.querySelector("#vs-btn-pause");

  // ===== Mutable Simulation State =====
  let worldSeed = Date.now() & 0xfffffff;
  let rng = mulberry32(worldSeed);
  let state = "start"; // "start" | "play" | "levelup" | "chest" | "pause" | "gameover"
  let isMp = false;
  let myIdx = 0;
  let simTime = 0;
  let frame = 0;
  let kills = 0;
  let runGold = 0;
  let level = 1;
  let xp = 0;
  let nextXp = 10;
  let freezeTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let nextEnemyId = 1;
  let spawnAccum = 0;
  let nextBossIdx = 0;
  let eliteFirstSpawned = false;
  let lastXpChimeAt = 0;
  let gemCombo = 0;
  let lastSnapSentAt = 0;
  let lastInpSentAt = 0;
  let lastStatusSentAt = 0;

  let players = [];
  let enemies = [];
  let projectiles = [];
  let pickups = [];
  let braziers = [];
  let slashedFx = [];
  let lightningFx = [];
  let floats = [];
  let netVfxQueue = [];
  let brokenTileKeys = new Set();
  let spawnedBrazierKeys = new Set();

  // Remote smoothing / guest state
  let prevEnemyHpMap = new Map();
  let remoteInp = { mx: 0, my: 0, fx: 1, fy: 0, dash: false, until: 0 };
  let activeLevelState = null; // { lv, timer, choicesBySlot, done: [bool, bool] }
  let activeChestTimer = null;
  let rafId = 0;
  let lastTs = performance.now();

  // Controls
  const keys = Object.create(null);
  let stickActive = false;
  let stickOrigin = { x: 0, y: 0 };
  let stickVec = { x: 0, y: 0 };
  let manualAim = null; // optional mouse aim angle if held

  // ===== Stat Computations =====
  function createPlayerObj(slot, charId, nick = "") {
    const ch = CHARACTERS[charId] || CHARACTERS.antonio;
    const baseMaxHp = 110 + (ch.bonus.maxHp || 0) + (meta.upgrades.maxHp || 0) * 18;
    const w = {};
    w[ch.weapon] = 1;
    const d = {};
    d[ch.weapon] = 0;
    return {
      slot,
      charId: ch.id,
      nick: nick || (slot === 0 ? "P1 房主" : "P2 好友"),
      x: slot === 0 ? (isMp ? -36 : 0) : 36,
      y: 0,
      fx: slot === 0 ? 1 : -1,
      fy: 0,
      hp: baseMaxHp,
      maxHp: baseMaxHp,
      alive: true,
      reviveProg: 0,
      invuln: 0,
      hurtFlash: 0,
      dashCd: 0,
      dashLeft: 0,
      dashVx: 0,
      dashVy: 0,
      weapons: w,
      passives: {},
      evos: {}, // e.g. { whip: true }
      damageDone: d,
      cooldowns: { whip: 0.4, wand: 0.5, knife: 0.35, garlic: 0.25, lightning: 1.0 },
      whipStep: 0
    };
  }

  function getPlayerStats(p) {
    const ch = CHARACTERS[p.charId] || CHARACTERS.antonio;
    const ps = p.passives || {};
    return {
      might: 1 + (ch.bonus.might || 0) + (meta.upgrades.might || 0) * 0.08 + (ps.bracer || 0) * 0.08 + (ps.duplicator ? (ps.duplicator - 1) * 0.1 : 0),
      cooldownMult: clamp(1 - (ch.bonus.cdBonus || 0) - (ps.empty_tome || 0) * 0.08, 0.35, 1),
      speed: 148 * (1 + (ch.bonus.speedMult || 0) + (meta.upgrades.speed || 0) * 0.06),
      area: 1 + (ch.bonus.areaMult || 0) + (ps.spellbinder || 0) * 0.12,
      projSpeed: 1 + (ps.bracer || 0) * 0.15,
      amount: (ch.bonus.amount || 0) + (ps.duplicator ? Math.ceil(ps.duplicator / 2) : 0),
      magnet: 68 + (meta.upgrades.magnet || 0) * 24,
      regen: (ps.pummarola || 0) * 0.85,
      xpMult: 1 + (ch.bonus.xpMult || 0),
      greed: 1 + (meta.upgrades.greed || 0) * 0.15
    };
  }

  // ===== Init / Reset Run =====
  function startNewRun(opts = {}) {
    isMp = !!opts.mp;
    myIdx = opts.myIdx ?? 0;
    worldSeed = (opts.seed >>> 0) || (Date.now() & 0xfffffff);
    rng = mulberry32(worldSeed);
    simTime = 0;
    frame = 0;
    kills = 0;
    runGold = 0;
    level = 1;
    xp = 0;
    nextXp = 10;
    freezeTimer = 0;
    shakeTime = 0;
    shakeMag = 0;
    nextEnemyId = 1;
    spawnAccum = 0;
    nextBossIdx = 0;
    eliteFirstSpawned = false;
    activeLevelState = null;
    if (activeChestTimer) { clearTimeout(activeChestTimer); activeChestTimer = null; }

    enemies = [];
    projectiles = [];
    pickups = [];
    braziers = [];
    slashedFx = [];
    lightningFx = [];
    floats = [];
    netVfxQueue = [];
    brokenTileKeys.clear();
    spawnedBrazierKeys.clear();
    prevEnemyHpMap.clear();

    const pList = opts.players || [];
    if (isMp) {
      const p0Char = chosenCharId || "antonio";
      const altChars = ["imelda", "gennaro", "pasqualina", "antonio"].filter((c) => c !== p0Char);
      const p1Char = altChars[0] || "imelda";
      players = [
        createPlayerObj(0, myIdx === 0 ? p0Char : altChars[0], pList[0]?.nick || "P1 房主"),
        createPlayerObj(1, myIdx === 1 ? p0Char : p1Char, pList[1]?.nick || "P2 好友")
      ];
      coopBanner.hidden = false;
    } else {
      players = [createPlayerObj(0, chosenCharId, "幸存者")];
      coopBanner.hidden = true;
    }

    // Seed an immediate small welcome pack of bats & nearby braziers so action begins within 1s
    if (!isMp || myIdx === 0) {
      for (let i = 0; i < 6; i++) {
        spawnEnemyNear(0, (i / 6) * Math.PI * 2, 230 + (i % 2) * 50);
      }
      spawnInitialBraziers();
    }

    state = "play";
    modalLayer.innerHTML = "";
    modalLayer.hidden = true;
    updateHud();
    canvas.focus({ preventScroll: true });
    ctx.setHint("WASD/方向键走位 · Space 幻影冲刺 · 全武器自动攻击 · P/Esc 暂停 · 凑齐满级武器+对应被动开启宝箱进化超武！");
    ctx.setStatus(isMp ? "双人合作 · LV 1 · 击杀 0" : "LV 1 · 击杀 0");
    ctx.onScore(0, "vampire_vs");
    if (isMp && myIdx === 0) sendHostSnapshot(true);
  }

  function spawnInitialBraziers() {
    const offsets = [[190, -130], [-210, 140], [260, 180], [-250, -170]];
    for (const [bx, by] of offsets) {
      braziers.push({ id: `init_${bx}_${by}`, x: bx, y: by, hp: 1 });
    }
  }

  // ===== HUD Rendering =====
  function renderSlotStrip(el, items, isWeapon) {
    el.innerHTML = "";
    for (let i = 0; i < 6; i++) {
      const slot = document.createElement("div");
      const entry = items[i];
      if (entry) {
        slot.className = "vs-slot" + (entry.evo ? " evo" : "");
        slot.title = entry.title;
        slot.innerHTML = `<span>${entry.icon}</span><small>${entry.evo ? "MAX" : entry.lv}</small>`;
      } else {
        slot.className = "vs-slot empty" + (isWeapon ? "" : " passive");
      }
      el.appendChild(slot);
    }
  }

  function updateHud() {
    const me = players[myIdx] || players[0];
    const pct = clamp((xp / Math.max(1, nextXp)) * 100, 0, 100);
    xpFillEl.style.width = `${pct.toFixed(1)}%`;

    const sec = Math.floor(simTime);
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    timerEl.textContent = `${mm}:${ss}`;
    lvBadgeEl.textContent = `LV ${level}`;
    killPillEl.textContent = `💀 ${kills}`;
    goldPillEl.textContent = `🪙 ${runGold}`;

    if (me) {
      const wItems = Object.entries(me.weapons || {}).map(([id, lv]) => {
        const def = WEAPONS[id];
        const evo = !!me.evos?.[id];
        return {
          icon: evo ? def.evoIcon : def.icon,
          lv,
          evo,
          title: evo ? `${def.evoName}（已进化）` : `${def.name} Lv.${lv}/${def.maxLv}`
        };
      });
      const pItems = Object.entries(me.passives || {}).map(([id, lv]) => {
        const def = PASSIVES[id];
        return { icon: def.icon, lv, evo: lv >= def.maxLv, title: `${def.name} Lv.${lv}/${def.maxLv}` };
      });
      renderSlotStrip(wSlotsEl, wItems, true);
      renderSlotStrip(pSlotsEl, pItems, false);
    }

    if (isMp && players.length >= 2) {
      const ally = players[myIdx === 0 ? 1 : 0];
      if (ally) {
        coopBanner.hidden = false;
        coopBanner.className = "vs-coop-banner" + (ally.alive ? "" : " downed");
        coopBanner.textContent = ally.alive
          ? `🤝 队友 ${ally.nick} · ❤ ${Math.ceil(ally.hp)}/${ally.maxHp}`
          : `🪦 队友 ${ally.nick} 倒地！靠近墓碑 ${Math.round((ally.reviveProg / 2.5) * 100)}% 救援`;
      }
    } else {
      coopBanner.hidden = true;
    }
  }

  // ===== Start / Character Select + Gold Meta Modal =====
  function renderStartModal() {
    state = "start";
    modalLayer.hidden = false;
    const totalKillsTxt = meta.bestKills ? ` · 历史最高击杀 ${meta.bestKills}` : "";
    const charCards = Object.values(CHARACTERS).map((c) => {
      const active = c.id === chosenCharId ? " active" : "";
      const wDef = WEAPONS[c.weapon];
      return `
        <button type="button" class="vs-char-card${active}" data-char="${c.id}">
          <div class="vs-char-head">
            <span class="vs-char-icon">${c.icon}</span>
            <div>
              <strong>${c.name}</strong>
              <small>${c.title}</small>
            </div>
          </div>
          <div class="vs-char-w">${wDef.icon} ${wDef.name} → ${wDef.evoIcon} ${wDef.evoName}</div>
          <div class="vs-char-desc">${c.desc}</div>
        </button>
      `;
    }).join("");

    const metaCards = META_DEFS.map((m) => {
      const lv = meta.upgrades[m.id] || 0;
      const maxed = lv >= m.maxLv;
      const cost = m.costBase * (lv + 1);
      const canBuy = !maxed && meta.gold >= cost;
      return `
        <button type="button" class="vs-meta-btn${maxed ? " maxed" : ""}" data-meta="${m.id}" ${!canBuy && !maxed ? "disabled" : ""}>
          <span>${m.icon} <b>${m.name}</b> (${lv}/${m.maxLv})</span>
          <small>${m.desc} · ${maxed ? "已满级" : `🪙 ${cost}`}</small>
        </button>
      `;
    }).join("");

    modalLayer.innerHTML = `
      <div class="vs-panel vs-start-panel">
        <div class="vs-panel-head">
          <div>
            <div class="vamp-badge">ROGUELIKE · PIXEL HORDE</div>
            <h3>🦇 吸血鬼幸存者 · Vampire Survivors</h3>
          </div>
          <div class="vs-vault-pill">🪙 金库：<b>${meta.gold}</b>${totalKillsTxt}</div>
        </div>
        <div class="vs-section-lbl">1️⃣ 选择幸存者角色（自动攻击 + 进化路线）</div>
        <div class="vs-char-grid">${charCards}</div>
        <div class="vs-section-head">
          <span class="vs-section-lbl">2️⃣ 圣殿永久强化（死亡不丢失）</span>
          <button type="button" class="vs-refund-btn" id="vs-meta-refund">↺ 全额退还金币</button>
        </div>
        <div class="vs-meta-grid">${metaCards}</div>
        <div class="vs-start-actions">
          <button type="button" class="vs-play-btn" id="vs-btn-begin">⚔️ 踏入诅咒林地（Enter / 点击开战）</button>
        </div>
      </div>
    `;

    modalLayer.querySelectorAll("[data-char]").forEach((btn) => {
      btn.onclick = () => {
        chosenCharId = btn.dataset.char;
        playVsTone(620, 0.05, "triangle", 0.07, 780, ctx.sfx);
        renderStartModal();
      };
    });

    modalLayer.querySelectorAll("[data-meta]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.meta;
        const def = META_DEFS.find((x) => x.id === id);
        if (!def) return;
        const lv = meta.upgrades[id] || 0;
        const cost = def.costBase * (lv + 1);
        if (lv < def.maxLv && meta.gold >= cost) {
          meta.gold -= cost;
          meta.upgrades[id] = lv + 1;
          saveMeta(meta);
          playVsTone(520, 0.09, "triangle", 0.09, 1040, ctx.sfx);
          renderStartModal();
        }
      };
    });

    modalLayer.querySelector("#vs-meta-refund").onclick = () => {
      let refunded = 0;
      for (const m of META_DEFS) {
        const lv = meta.upgrades[m.id] || 0;
        for (let i = 1; i <= lv; i++) refunded += m.costBase * i;
        meta.upgrades[m.id] = 0;
      }
      if (refunded > 0) {
        meta.gold += refunded;
        saveMeta(meta);
        playVsTone(720, 0.08, "sine", 0.07, 480, ctx.sfx);
        renderStartModal();
      }
    };

    const beginBtn = modalLayer.querySelector("#vs-btn-begin");
    beginBtn.onclick = () => {
      beginBtn.blur();
      playVsTone(523, 0.12, "triangle", 0.1, 1046, ctx.sfx);
      startNewRun({ mp: false, seed: Date.now() & 0xfffffff });
    };
  }

  // ===== Upgrade Pool & Level-Up Flow =====
  function buildUpgradeChoicesForPlayer(p) {
    const pool = [];
    const wKeys = Object.keys(p.weapons);
    const pKeys = Object.keys(p.passives);

    for (const def of Object.values(WEAPONS)) {
      const curLv = p.weapons[def.id] || 0;
      const canAdd = curLv > 0 || wKeys.length < 6;
      if (canAdd && curLv < def.maxLv) {
        const nextLv = curLv + 1;
        const hasPair = !!p.passives[def.passiveReq];
        const pairPass = PASSIVES[def.passiveReq];
        pool.push({
          kind: "weapon",
          id: def.id,
          icon: def.icon,
          name: def.name,
          lv: nextLv,
          isNew: curLv === 0,
          evoHint: `搭配 ${pairPass.icon}${pairPass.name}${hasPair ? " ✓已持有" : ""}`,
          desc: curLv === 0 ? def.desc : `升级 Lv.${nextLv}：伤害提升、冷却缩减/数量+1`,
          weight: curLv > 0 ? 3 : 2
        });
      }
    }

    for (const def of Object.values(PASSIVES)) {
      const curLv = p.passives[def.id] || 0;
      const canAdd = curLv > 0 || pKeys.length < 6;
      if (canAdd && curLv < def.maxLv) {
        const nextLv = curLv + 1;
        const pairW = WEAPONS[def.forWeapon];
        const hasW = !!p.weapons[def.forWeapon];
        pool.push({
          kind: "passive",
          id: def.id,
          icon: def.icon,
          name: def.name,
          lv: nextLv,
          isNew: curLv === 0,
          evoHint: `可进化 ${pairW.icon}${pairW.name}${hasW ? " ✓可凑对" : ""}`,
          desc: def.desc,
          weight: hasW ? 4 : 2
        });
      }
    }

    if (pool.length === 0) {
      return [
        { kind: "bonus_chicken", id: "bonus_chicken", icon: "🍗", name: "香烤整鸡", lv: 1, isNew: false, evoHint: "满槽补给", desc: "立即回复 45 点生命值", weight: 1 },
        { kind: "bonus_gold", id: "bonus_gold", icon: "🪙", name: "血月钱袋", lv: 1, isNew: false, evoHint: "满槽赏金", desc: "立刻获得 +30 金币收入金库", weight: 1 }
      ];
    }

    // Weighted deterministic/random pick of up to 3 unique options
    const picked = [];
    const avail = [...pool];
    while (picked.length < 3 && avail.length > 0) {
      const totalW = avail.reduce((s, x) => s + x.weight, 0);
      let r = Math.random() * totalW;
      let idx = 0;
      for (let i = 0; i < avail.length; i++) {
        r -= avail[i].weight;
        if (r <= 0) { idx = i; break; }
      }
      picked.push(avail.splice(idx, 1)[0]);
    }
    return picked;
  }

  function applyUpgradeChoice(p, choice) {
    if (!p || !choice) return;
    if (choice.kind === "weapon") {
      p.weapons[choice.id] = Math.min(WEAPONS[choice.id].maxLv, (p.weapons[choice.id] || 0) + 1);
      if (p.damageDone[choice.id] === undefined) p.damageDone[choice.id] = 0;
    } else if (choice.kind === "passive") {
      p.passives[choice.id] = Math.min(PASSIVES[choice.id].maxLv, (p.passives[choice.id] || 0) + 1);
      if (choice.id === "hollow_heart") {
        p.maxHp += 25;
        p.hp = Math.min(p.maxHp, p.hp + 25);
      }
    } else if (choice.kind === "bonus_chicken") {
      p.hp = Math.min(p.maxHp, p.hp + 45);
    } else if (choice.kind === "bonus_gold") {
      runGold += 30;
    }
    p.invuln = Math.max(p.invuln, 0.8);
    updateHud();
  }

  function triggerLevelUpHost() {
    level++;
    const choices0 = buildUpgradeChoicesForPlayer(players[0]);
    const choices1 = isMp && players[1] ? buildUpgradeChoicesForPlayer(players[1]) : [];
    activeLevelState = {
      lv: level,
      timer: isMp ? 12 : 999,
      choicesBySlot: [choices0, choices1],
      done: [false, !isMp]
    };
    state = "levelup";
    playVsTone(523, 0.08, "triangle", 0.09, 659, ctx.sfx);
    setTimeout(() => playVsTone(784, 0.14, "triangle", 0.09, 1046, ctx.sfx), 65);

    if (isMp) {
      ctx.net.sendAction({ type: "vs_lvl", lv: level, choices0, choices1 }, { reliable: true });
    }
    renderLevelUpModal();
  }

  function renderLevelUpModal() {
    if (!activeLevelState) return;
    const myChoices = activeLevelState.choicesBySlot[myIdx] || activeLevelState.choicesBySlot[0] || [];
    const alreadyPicked = !!activeLevelState.done[myIdx];

    if (alreadyPicked) {
      modalLayer.hidden = false;
      modalLayer.innerHTML = `
        <div class="vs-panel vs-lvl-panel">
          <div class="vamp-badge">LEVEL UP · LV ${activeLevelState.lv}</div>
          <h3>✅ 已选择强化，等待队友选卡 (${Math.ceil(activeLevelState.timer)}s)</h3>
        </div>
      `;
      return;
    }

    const cardsHtml = myChoices.map((c, idx) => `
      <button type="button" class="vs-upg-card" data-upg-idx="${idx}">
        <div class="vs-upg-key">${idx + 1}</div>
        <div class="vs-upg-top">
          <span class="vs-upg-icon">${c.icon}</span>
          <div>
            <strong>${escHtml(c.name)}</strong>
            <span class="vs-upg-tag ${c.isNew ? "new" : ""}">${c.isNew ? "NEW!" : `LV ${c.lv}`}</span>
          </div>
        </div>
        <div class="vs-upg-desc">${escHtml(c.desc)}</div>
        <div class="vs-upg-evo">${escHtml(c.evoHint)}</div>
      </button>
    `).join("");

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-lvl-panel">
        <div class="vamp-badge">🎉 LEVEL UP · 升级至 LV ${activeLevelState.lv}</div>
        <h3>选择一项强化装备${isMp ? `（${Math.ceil(activeLevelState.timer)}s 后自动选）` : "（按 1 / 2 / 3 快捷键或点击）"}</h3>
        <div class="vs-upg-list">${cardsHtml}</div>
      </div>
    `;

    modalLayer.querySelectorAll("[data-upg-idx]").forEach((btn) => {
      btn.onclick = () => {
        btn.blur();
        pickLevelCard(Number(btn.dataset.upgIdx));
      };
    });
  }

  function pickLevelCard(idx) {
    if (state !== "levelup" || !activeLevelState) return;
    const list = activeLevelState.choicesBySlot[myIdx] || activeLevelState.choicesBySlot[0] || [];
    const choice = list[idx] || list[0];
    if (!choice) return;

    if (isMp && myIdx === 1) {
      if (activeLevelState.done[1]) return;
      activeLevelState.done[1] = true;
      ctx.net.sendAction({ type: "vs_pick", idx }, { reliable: true });
      playVsTone(880, 0.1, "triangle", 0.08, 1180, ctx.sfx);
      renderLevelUpModal();
      return;
    }

    if (activeLevelState.done[0]) return;
    applyUpgradeChoice(players[0], choice);
    activeLevelState.done[0] = true;
    playVsTone(880, 0.1, "triangle", 0.08, 1180, ctx.sfx);

    if (activeLevelState.done[0] && activeLevelState.done[1]) {
      finishLevelUpHost();
    } else {
      renderLevelUpModal();
    }
  }

  function finishLevelUpHost() {
    activeLevelState = null;
    state = "play";
    modalLayer.innerHTML = "";
    modalLayer.hidden = true;
    canvas.focus({ preventScroll: true });
    if (isMp) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
  }

  // ===== Treasure Chest & Weapon Evolution =====
  function resolveChestForPlayer(p) {
    const rewards = [];
    // 1. Check Evolution eligibility: weapon Lv5 + owned passiveReq
    for (const [wId, wLv] of Object.entries(p.weapons)) {
      const def = WEAPONS[wId];
      if (!p.evos[wId] && wLv >= def.maxLv && (p.passives[def.passiveReq] || 0) >= 1) {
        p.evos[wId] = true;
        rewards.push({ evo: true, icon: def.evoIcon, title: `✨ 超武进化：${def.evoName}`, desc: def.evoDesc });
        break;
      }
    }
    // 2. Otherwise upgrade 1-2 owned items randomly
    if (rewards.length === 0) {
      const owned = [];
      for (const [id, lv] of Object.entries(p.weapons)) {
        if (lv < WEAPONS[id].maxLv) owned.push({ kind: "weapon", id });
      }
      for (const [id, lv] of Object.entries(p.passives)) {
        if (lv < PASSIVES[id].maxLv) owned.push({ kind: "passive", id });
      }
      if (owned.length > 0) {
        const pick = owned[Math.floor(Math.random() * owned.length)];
        if (pick.kind === "weapon") {
          p.weapons[pick.id]++;
          const def = WEAPONS[pick.id];
          rewards.push({ evo: false, icon: def.icon, title: `${def.name} → LV ${p.weapons[pick.id]}`, desc: "宝箱强化装备等级 +1" });
        } else {
          p.passives[pick.id]++;
          const def = PASSIVES[pick.id];
          rewards.push({ evo: false, icon: def.icon, title: `${def.name} → LV ${p.passives[pick.id]}`, desc: def.desc });
        }
      }
    }
    const bonusGold = Math.round(25 * getPlayerStats(p).greed);
    runGold += bonusGold;
    p.hp = Math.min(p.maxHp, p.hp + 25);
    rewards.push({ evo: false, icon: "🪙", title: `+${bonusGold} 金币 & +25 生命`, desc: "黄金圣殿藏宝" });
    return rewards;
  }

  function triggerChestHost(pickerSlot = 0) {
    const r0 = resolveChestForPlayer(players[0]);
    const r1 = isMp && players[1] ? resolveChestForPlayer(players[1]) : [];
    const myRewards = pickerSlot === 1 && r1.length ? r1 : r0;
    showChestModal(myRewards, isMp ? 3.8 : null);
    if (isMp) {
      ctx.net.sendAction({ type: "vs_chest", r0, r1 }, { reliable: true });
    }
  }

  function showChestModal(rewards, autoCloseSec = null) {
    state = "chest";
    const hasEvo = rewards.some((r) => r.evo);
    [523, 659, 784, 1046, 1318].forEach((f, idx) => {
      setTimeout(() => playVsTone(f, 0.14, "triangle", 0.09, null, ctx.sfx), idx * 75);
    });

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-chest-panel${hasEvo ? " is-evo" : ""}">
        <div class="vamp-badge">${hasEvo ? "🌟 传奇超武进化！" : "🎁 黄金宝箱开启！"}</div>
        <h3>${hasEvo ? "武器突破极限觉醒！" : "获得战利品强化"}</h3>
        <div class="vs-chest-list">
          ${rewards.map((r) => `
            <div class="vs-chest-item${r.evo ? " evo" : ""}">
              <span class="vs-chest-ic">${r.icon}</span>
              <div>
                <strong>${escHtml(r.title)}</strong>
                <small>${escHtml(r.desc)}</small>
              </div>
            </div>
          `).join("")}
        </div>
        <button type="button" class="vs-play-btn" id="vs-btn-chest-ok">继续征战 (Space / Enter)</button>
      </div>
    `;

    const closeChest = () => {
      if (activeChestTimer) { clearTimeout(activeChestTimer); activeChestTimer = null; }
      if (state === "chest") {
        state = "play";
        modalLayer.innerHTML = "";
        modalLayer.hidden = true;
        canvas.focus({ preventScroll: true });
        if (isMp && myIdx === 0) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
      }
    };
    const okBtn = modalLayer.querySelector("#vs-btn-chest-ok");
    okBtn.onclick = () => { okBtn.blur(); closeChest(); };
    if (autoCloseSec) {
      activeChestTimer = setTimeout(closeChest, autoCloseSec * 1000);
    }
  }

  // ===== Pause & Game Over Modals =====
  function togglePause() {
    if (isMp) return; // keep multiplayer real-time smooth
    if (state === "play") {
      state = "pause";
      const me = players[0];
      const dpsRows = Object.entries(me.damageDone || {}).map(([id, dmg]) => {
        const def = WEAPONS[id];
        const evo = me.evos?.[id];
        return `<div class="vs-dps-row"><span>${evo ? def.evoIcon : def.icon} ${evo ? def.evoName : def.name}</span><b>${Math.round(dmg)} 伤害</b></div>`;
      }).join("");
      modalLayer.hidden = false;
      modalLayer.innerHTML = `
        <div class="vs-panel vs-pause-panel">
          <div class="vamp-badge">PAUSED · 游戏已暂停</div>
          <h3>⚔️ 当前装备与伤害统计</h3>
          <div class="vs-dps-list">${dpsRows}</div>
          <div class="vs-start-actions">
            <button type="button" class="vs-play-btn" id="vs-btn-resume">▶ 继续割草 (Esc / P)</button>
            <button type="button" class="vs-refund-btn" id="vs-btn-quit">🏠 返回角色选择</button>
          </div>
        </div>
      `;
      modalLayer.querySelector("#vs-btn-resume").onclick = () => togglePause();
      modalLayer.querySelector("#vs-btn-quit").onclick = () => {
        meta.gold += runGold;
        saveMeta(meta);
        runGold = 0;
        renderStartModal();
      };
    } else if (state === "pause") {
      state = "play";
      modalLayer.innerHTML = "";
      modalLayer.hidden = true;
      canvas.focus({ preventScroll: true });
    }
  }

  pauseBtnEl.onclick = () => {
    pauseBtnEl.blur();
    togglePause();
  };

  function triggerGameOver(victory = false) {
    if (state === "gameover") return;
    state = "gameover";
    meta.gold += runGold;
    if (kills > meta.bestKills) meta.bestKills = kills;
    if (Math.floor(simTime) > meta.bestTime) meta.bestTime = Math.floor(simTime);
    saveMeta(meta);

    if (isMp && myIdx === 0) {
      ctx.net.sendAction({ type: "vs_over", victory, kills, runGold, level, simTime }, { reliable: true });
    }

    ctx.onScore(kills * 10 + Math.floor(simTime) * 5, "vampire_vs");
    ctx.reportPkState?.({ score: kills * 10 + Math.floor(simTime) * 5, over: true, statusText: victory ? "🏆 通关破晓" : "💀 力竭陨落" }, true);
    playVsTone(victory ? 880 : 280, 0.25, victory ? "triangle" : "sawtooth", 0.1, victory ? 1318 : 95, ctx.sfx);

    const me = players[myIdx] || players[0];
    const dpsRows = Object.entries(me.damageDone || {}).map(([id, dmg]) => {
      const def = WEAPONS[id];
      const evo = me.evos?.[id];
      return `<div class="vs-dps-row"><span>${evo ? def.evoIcon : def.icon} ${evo ? def.evoName : def.name}</span><b>${Math.round(dmg)}</b></div>`;
    }).join("");

    const sec = Math.floor(simTime);
    const timeStr = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-over-panel">
        <div class="vamp-badge">${victory ? "🌅 黎明降临 · VICTORY" : "💀 暗夜陨落 · GAME OVER"}</div>
        <h3>${victory ? "恭喜击退猩红死神，迎来黎明！" : "黑潮吞噬了最后的光芒"}</h3>
        <div class="vs-over-stats">
          <div><small>存活时间</small><b>${timeStr}</b></div>
          <div><small>总击杀</small><b>💀 ${kills}</b></div>
          <div><small>达到等级</small><b>LV ${level}</b></div>
          <div><small>入库金币</small><b>🪙 +${runGold}</b></div>
        </div>
        <div class="vs-dps-list">${dpsRows}</div>
        <div class="vs-start-actions">
          <button type="button" class="vs-play-btn" id="vs-btn-retry">🔄 再战一局 / 升级圣殿</button>
        </div>
      </div>
    `;
    modalLayer.querySelector("#vs-btn-retry").onclick = () => {
      renderStartModal();
    };
  }

  // ===== Simulation Helpers (Host Authoritative) =====
  function spawnEnemyNear(forcedTypeIdx = null, forcedAngle = null, forcedDist = null, elite = false) {
    const alivePlayers = players.filter((p) => p.alive);
    const anchor = alivePlayers[Math.floor(rng() * Math.max(1, alivePlayers.length))] || players[0] || { x: 0, y: 0 };
    const ang = forcedAngle !== null ? forcedAngle : rng() * Math.PI * 2;
    const dist = forcedDist !== null ? forcedDist : 410 + rng() * 90;

    let typeIdx = forcedTypeIdx;
    if (typeIdx === null) {
      const r = rng();
      if (simTime < 22) typeIdx = 0;
      else if (simTime < 55) typeIdx = r < 0.55 ? 0 : 1;
      else if (simTime < 95) typeIdx = r < 0.25 ? 0 : r < 0.65 ? 1 : 2;
      else if (simTime < 140) typeIdx = r < 0.2 ? 1 : r < 0.55 ? 2 : r < 0.85 ? 3 : 4;
      else typeIdx = r < 0.15 ? 2 : r < 0.45 ? 3 : r < 0.78 ? 4 : 5;
    }

    const def = ENEMY_TYPES[typeIdx] || ENEMY_TYPES[0];
    const waveScale = 1 + simTime / 90;
    const coOpScale = isMp ? 1.35 : 1;
    const hp = Math.round(def.hp * waveScale * coOpScale * (elite && !def.boss ? 3.2 : 1));
    enemies.push({
      id: nextEnemyId++,
      t: typeIdx,
      x: anchor.x + Math.cos(ang) * dist,
      y: anchor.y + Math.sin(ang) * dist,
      r: elite && !def.boss ? Math.round(def.r * 1.45) : def.r,
      hp,
      mhp: hp,
      spd: def.spd * (1 + Math.min(0.45, simTime / 400)),
      dmg: def.dmg,
      xp: def.xp * (elite ? 4 : 1),
      score: def.score,
      elite: !!elite || !!def.boss,
      boss: !!def.boss,
      flash: 0,
      kbx: 0,
      kby: 0
    });
  }

  function damageEnemy(e, amount, ownerPlayer, weaponId, kbForce = 0, srcX = 0, srcY = 0) {
    const isCrit = Math.random() < (ownerPlayer.evos?.[weaponId] ? 0.24 : 0.08);
    const dmg = Math.max(1, Math.round(amount * (isCrit ? 1.85 : 1)));
    e.hp -= dmg;
    e.flash = 0.11;
    if (kbForce > 0) {
      const ang = Math.atan2(e.y - srcY, e.x - srcX);
      const resist = e.boss ? 0.15 : e.elite ? 0.4 : 1;
      e.kbx += Math.cos(ang) * kbForce * resist;
      e.kby += Math.sin(ang) * kbForce * resist;
    }
    if (ownerPlayer && weaponId) {
      ownerPlayer.damageDone[weaponId] = (ownerPlayer.damageDone[weaponId] || 0) + dmg;
    }
    if (floats.length < 70) {
      floats.push({
        x: e.x + (Math.random() - 0.5) * 10,
        y: e.y - e.r - 4,
        txt: String(dmg),
        col: isCrit ? "#facc15" : "#f8fafc",
        life: 0.55,
        vy: -28
      });
    }
    if (e.hp <= 0) {
      killEnemy(e, ownerPlayer, weaponId);
      return true;
    }
    return false;
  }

  function killEnemy(e, killerPlayer, weaponId) {
    kills++;
    const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[0];
    // Lifesteal for evolved Garlic (Soul Eater)
    if (killerPlayer && killerPlayer.alive && weaponId === "garlic" && killerPlayer.evos?.garlic && Math.random() < 0.22) {
      killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + 2);
    }
    if (e.t === 8) {
      // Killed Final Death Boss -> instant victory!
      triggerGameOver(true);
      return;
    }
    if (e.elite) {
      pickups.push({ kind: "chest", x: e.x, y: e.y, val: 1, mag: false });
      shakeTime = 0.18;
      shakeMag = 5;
    } else if (pickups.length < 180) {
      const gKind = e.xp >= 12 ? "gem_r" : e.xp >= 5 ? "gem_g" : "gem_b";
      pickups.push({ kind: gKind, x: e.x, y: e.y, val: e.xp, mag: false });
      if (Math.random() < 0.04) {
        pickups.push({ kind: "coin", x: e.x + 8, y: e.y + 4, val: 3, mag: false });
      }
    }
    if (def.boss && e.elite) {
      floats.push({ x: e.x, y: e.y - 20, txt: "👑 BOSS 击破!", col: "#fde047", life: 1.2, vy: -20 });
    }
  }

  function stepWeaponsForPlayer(p, dt) {
    if (!p.alive) return;
    const st = getPlayerStats(p);
    if (st.regen > 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + st.regen * dt);
    }

    // 1. Whip / Bloody Tear
    if (p.weapons.whip) {
      const lv = p.weapons.whip;
      const evo = !!p.evos.whip;
      p.cooldowns.whip -= dt;
      if (p.cooldowns.whip <= 0) {
        p.cooldowns.whip = (evo ? 0.92 : Math.max(0.85, 1.35 - lv * 0.09)) * st.cooldownMult;
        p.whipStep++;
        const strikes = evo ? 2 : (lv >= 3 ? 2 : 1);
        const dirSign = p.fx >= 0 ? 1 : -1;
        const reach = (118 + lv * 10) * st.area * (evo ? 1.22 : 1);
        const thick = (34 + lv * 3) * st.area * (evo ? 1.25 : 1);
        const dmg = (20 + lv * 8) * st.might * (evo ? 1.75 : 1);

        for (let sIdx = 0; sIdx < strikes; sIdx++) {
          const sign = sIdx % 2 === 0 ? dirSign : -dirSign;
          const cx = p.x + sign * (reach * 0.52);
          const cy = p.y - sIdx * 10;
          slashedFx.push({ x: cx, y: cy, w: reach, h: thick, evo, life: 0.22, maxLife: 0.22, sign });
          if (isMp && netVfxQueue.length < 16) netVfxQueue.push([0, Math.round(cx), Math.round(cy), Math.round(reach), Math.round(thick), evo ? 1 : 0, sign]);
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.abs(e.x - cx) <= reach * 0.55 + e.r && Math.abs(e.y - cy) <= thick * 0.65 + e.r) {
              const died = damageEnemy(e, dmg, p, "whip", evo ? 150 : 120, p.x, p.y);
              if (evo && Math.random() < 0.35) p.hp = Math.min(p.maxHp, p.hp + 2);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInBox(cx, cy, reach * 0.55, thick * 0.65);
        }
        playVsTone(evo ? 240 : 185, 0.08, "sawtooth", 0.045, 95, ctx.sfx);
      }
    }

    // 2. Magic Wand / Holy Wand
    if (p.weapons.wand) {
      const lv = p.weapons.wand;
      const evo = !!p.evos.wand;
      p.cooldowns.wand -= dt;
      if (p.cooldowns.wand <= 0 && enemies.length > 0) {
        p.cooldowns.wand = (evo ? 0.14 : Math.max(0.42, 1.05 - lv * 0.11)) * st.cooldownMult;
        const count = evo ? 1 : (1 + Math.floor(lv / 3) + st.amount);
        const sorted = [...enemies]
          .filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < 460)
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
        for (let k = 0; k < Math.min(count, sorted.length); k++) {
          const tgt = sorted[k];
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          const spd = 340 * st.projSpeed * (evo ? 1.35 : 1);
          projectiles.push({
            kind: evo ? 1 : 0, // 0 wand, 1 holy_wand, 2 knife, 3 thousand_edge
            owner: p.slot,
            wId: "wand",
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            r: evo ? 8 : 6,
            dmg: (15 + lv * 6) * st.might * (evo ? 1.4 : 1),
            pierce: evo ? 3 : 1,
            hitIds: new Set(),
            life: 1.4
          });
        }
        if (sorted.length > 0) playVsTone(evo ? 960 : 720, 0.045, "sine", 0.035, 1180, ctx.sfx);
      }
    }

    // 3. Knife / Thousand Edge
    if (p.weapons.knife) {
      const lv = p.weapons.knife;
      const evo = !!p.evos.knife;
      p.cooldowns.knife -= dt;
      if (p.cooldowns.knife <= 0) {
        p.cooldowns.knife = (evo ? 0.095 : Math.max(0.32, 0.85 - lv * 0.09)) * st.cooldownMult;
        const count = evo ? 2 : (1 + Math.floor(lv / 2) + st.amount);
        const baseAng = manualAim !== null ? manualAim : Math.atan2(p.fy, p.fx);
        for (let i = 0; i < count; i++) {
          const spread = count > 1 ? ((i - (count - 1) / 2) * (evo ? 0.05 : 0.09)) : 0;
          const ang = baseAng + spread + (evo ? (Math.random() - 0.5) * 0.06 : 0);
          const spd = 460 * st.projSpeed * (evo ? 1.3 : 1);
          projectiles.push({
            kind: evo ? 3 : 2,
            owner: p.slot,
            wId: "knife",
            x: p.x + Math.cos(ang) * 10,
            y: p.y + Math.sin(ang) * 10,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            r: 5,
            dmg: (14 + lv * 5) * st.might * (evo ? 1.3 : 1),
            pierce: evo ? 3 : (lv >= 4 ? 2 : 1),
            hitIds: new Set(),
            life: 1.05
          });
        }
        playVsTone(evo ? 1120 : 860, 0.035, "triangle", 0.03, 420, ctx.sfx);
      }
    }

    // 4. Garlic / Soul Eater
    if (p.weapons.garlic) {
      const lv = p.weapons.garlic;
      const evo = !!p.evos.garlic;
      p.cooldowns.garlic -= dt;
      if (p.cooldowns.garlic <= 0) {
        p.cooldowns.garlic = evo ? 0.24 : 0.36;
        const radius = (62 + lv * 10) * st.area * (evo ? 1.35 : 1);
        const dmg = (8 + lv * 4) * st.might * (evo ? 2.1 : 1);
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.r) {
            const died = damageEnemy(e, dmg, p, "garlic", evo ? 70 : 52, p.x, p.y);
            if (died) enemies.splice(i, 1);
          }
        }
        breakBraziersInCircle(p.x, p.y, radius);
      }
    }

    // 5. King Bible / Unholy Vespers (continuous orbit collisions)
    if (p.weapons.bible) {
      const lv = p.weapons.bible;
      const evo = !!p.evos.bible;
      const count = Math.min(8, (evo ? 4 : 1 + lv) + st.amount);
      const orbitR = (76 + lv * 4) * st.area * (evo ? 1.15 : 1);
      const spinSpd = (evo ? 4.4 : 2.9 + lv * 0.22);
      const dmg = (15 + lv * 5) * st.might * (evo ? 1.65 : 1);
      // Throttle orbit tick per enemy using frame modulo for snappy feel without per-frame melt
      if (frame % 7 === 0) {
        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = p.x + Math.cos(ang) * orbitR;
          const by = p.y + Math.sin(ang) * orbitR;
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - bx, e.y - by) <= 18 + e.r) {
              const died = damageEnemy(e, dmg, p, "bible", 90, p.x, p.y);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(bx, by, 20);
        }
      }
    }

    // 6. Lightning Ring / Thunder Loop
    if (p.weapons.lightning) {
      const lv = p.weapons.lightning;
      const evo = !!p.evos.lightning;
      p.cooldowns.lightning -= dt;
      if (p.cooldowns.lightning <= 0 && enemies.length > 0) {
        p.cooldowns.lightning = (evo ? 1.35 : Math.max(1.6, 2.9 - lv * 0.22)) * st.cooldownMult;
        const strikes = (evo ? 4 : 1 + Math.ceil(lv * 0.6)) + st.amount;
        const inView = enemies.filter((e) => Math.abs(e.x - p.x) < W * 0.56 && Math.abs(e.y - p.y) < H * 0.58);
        const candidates = inView.length > 0 ? inView : enemies;
        const blastR = (48 + lv * 6) * st.area * (evo ? 1.35 : 1);
        const dmg = (30 + lv * 10) * st.might * (evo ? 1.6 : 1);

        for (let k = 0; k < Math.min(strikes, candidates.length); k++) {
          const tgt = candidates[Math.floor(Math.random() * candidates.length)];
          const tx = tgt.x;
          const ty = tgt.y;
          lightningFx.push({ x: tx, y: ty, r: blastR, evo, life: 0.26, maxLife: 0.26 });
          if (isMp && netVfxQueue.length < 16) netVfxQueue.push([1, Math.round(tx), Math.round(ty), Math.round(blastR), evo ? 1 : 0]);
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - tx, e.y - ty) <= blastR + e.r) {
              const died = damageEnemy(e, dmg, p, "lightning", 50, tx, ty);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(tx, ty, blastR);
        }
        shakeTime = 0.08;
        shakeMag = 2.5;
        playVsTone(160, 0.11, "square", 0.05, 55, ctx.sfx);
      }
    }
  }

  function breakBrazier(b) {
    const roll = Math.random();
    let kind = "coin";
    let val = 6;
    if (roll < 0.18) { kind = "chicken"; val = 30; }
    else if (roll < 0.27) { kind = "magnet"; val = 1; }
    else if (roll < 0.34) { kind = "freeze"; val = 6; }
    else if (roll < 0.40) { kind = "rosary"; val = 1; }
    pickups.push({ kind, x: b.x, y: b.y, val, mag: false });
    floats.push({ x: b.x, y: b.y - 10, txt: "🔥", col: "#fb923c", life: 0.45, vy: -20 });
  }

  function breakBraziersInCircle(cx, cy, r) {
    for (let i = braziers.length - 1; i >= 0; i--) {
      if (Math.hypot(braziers[i].x - cx, braziers[i].y - cy) <= r + 14) {
        const b = braziers.splice(i, 1)[0];
        brokenTileKeys.add(b.id);
        breakBrazier(b);
      }
    }
  }

  function breakBraziersInBox(cx, cy, hx, hy) {
    for (let i = braziers.length - 1; i >= 0; i--) {
      const b = braziers[i];
      if (Math.abs(b.x - cx) <= hx + 12 && Math.abs(b.y - cy) <= hy + 12) {
        braziers.splice(i, 1);
        brokenTileKeys.add(b.id);
        breakBrazier(b);
      }
    }
  }

  function getLocalInputVec() {
    let mx = 0, my = 0;
    if (keys.ArrowLeft || keys.KeyA || keys.a || keys.A) mx -= 1;
    if (keys.ArrowRight || keys.KeyD || keys.d || keys.D) mx += 1;
    if (keys.ArrowUp || keys.KeyW || keys.w || keys.W) my -= 1;
    if (keys.ArrowDown || keys.KeyS || keys.s || keys.S) my += 1;
    if (stickActive) {
      mx = stickVec.x;
      my = stickVec.y;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    return { mx, my };
  }

  // ===== Step Authoritative World (Solo or Host) =====
  function stepHost(dt) {
    simTime += dt;
    frame++;
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    // Move P0 (local) & P1 (remote in MP)
    const localInp = getLocalInputVec();
    const moveSinglePlayer = (p, inp) => {
      if (!p || !p.alive) return;
      const st = getPlayerStats(p);
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);

      if (inp.dash && p.dashCd <= 0) {
        const dx = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.mx : p.fx;
        const dy = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.my : p.fy;
        const dl = Math.hypot(dx, dy) || 1;
        p.dashLeft = 0.16;
        p.dashCd = 3.0;
        p.invuln = Math.max(p.invuln, 0.28);
        p.dashVx = (dx / dl) * 520;
        p.dashVy = (dy / dl) * 520;
        playVsTone(420, 0.09, "triangle", 0.06, 980, ctx.sfx);
      }

      if (p.dashLeft > 0) {
        p.dashLeft = Math.max(0, p.dashLeft - dt);
        p.x += p.dashVx * dt;
        p.y += p.dashVy * dt;
      } else if (Math.hypot(inp.mx, inp.my) > 0.05) {
        p.x += inp.mx * st.speed * dt;
        p.y += inp.my * st.speed * dt;
        const l = Math.hypot(inp.mx, inp.my) || 1;
        p.fx = inp.mx / l;
        p.fy = inp.my / l;
      }
    };

    const dashPressed = !!(keys.Space || keys[" "]);
    moveSinglePlayer(players[0], { ...localInp, dash: dashPressed });
    if (isMp && players[1]) {
      const inp1 = remoteInp.until > performance.now()
        ? remoteInp
        : { mx: 0, my: 0, dash: false };
      moveSinglePlayer(players[1], inp1);
      remoteInp.dash = false;
    }

    // Co-op Ally Revive Mechanic
    if (isMp && players[0] && players[1]) {
      for (const [aliveIdx, deadIdx] of [[0, 1], [1, 0]]) {
        const savior = players[aliveIdx];
        const fallen = players[deadIdx];
        if (savior.alive && !fallen.alive) {
          if (Math.hypot(savior.x - fallen.x, savior.y - fallen.y) < 76) {
            fallen.reviveProg += dt;
            if (fallen.reviveProg >= 2.5) {
              fallen.alive = true;
              fallen.reviveProg = 0;
              fallen.hp = Math.round(fallen.maxHp * 0.6);
              fallen.invuln = 2.2;
              floats.push({ x: fallen.x, y: fallen.y - 24, txt: "✨ 队友复活!", col: "#4ade80", life: 1.2, vy: -24 });
              playVsTone(780, 0.16, "triangle", 0.09, 1320, ctx.sfx);
            }
          } else {
            fallen.reviveProg = Math.max(0, fallen.reviveProg - dt * 0.6);
          }
        }
      }
    }

    // Spawn Braziers procedurally on surrounding chunks
    const camAnchor = players[0];
    if (camAnchor && braziers.length < 14 && frame % 30 === 0) {
      const ang = rng() * Math.PI * 2;
      const dist = 420 + rng() * 140;
      const bx = Math.round((camAnchor.x + Math.cos(ang) * dist) / 48) * 48;
      const by = Math.round((camAnchor.y + Math.sin(ang) * dist) / 48) * 48;
      const key = `${bx}_${by}`;
      if (!brokenTileKeys.has(key) && !spawnedBrazierKeys.has(key)) {
        spawnedBrazierKeys.add(key);
        braziers.push({ id: key, x: bx, y: by, hp: 1 });
      }
    }

    // Wave Spawner + Elites / Bosses
    const spawnPerSec = 1.6 + simTime * 0.042;
    spawnAccum += spawnPerSec * dt;
    while (spawnAccum >= 1 && enemies.length < 110) {
      spawnAccum -= 1;
      spawnEnemyNear();
    }

    // Early guaranteed first Elite Chest around 35s or 32 kills so progression feels rewarding quickly
    if (!eliteFirstSpawned && (simTime >= 35 || kills >= 32)) {
      eliteFirstSpawned = true;
      spawnEnemyNear(6, null, 340, true); // Giant Bat Boss
      floats.push({ x: players[0].x, y: players[0].y - 38, txt: "⚠️ 精英来袭！击杀掉宝箱", col: "#fde047", life: 1.8, vy: -14 });
    }
    const bossSchedule = [90, 150, 210, 270];
    if (nextBossIdx < bossSchedule.length && simTime >= bossSchedule[nextBossIdx]) {
      const bossType = nextBossIdx === 3 ? 8 : nextBossIdx === 2 ? 7 : nextBossIdx === 1 ? 7 : 6;
      spawnEnemyNear(bossType, null, 360, true);
      floats.push({
        x: players[0].x,
        y: players[0].y - 40,
        txt: `👑 ${ENEMY_TYPES[bossType].name} 现身！`,
        col: "#f87171",
        life: 2.0,
        vy: -12
      });
      nextBossIdx++;
    }

    // Weapons Fire
    for (const p of players) stepWeaponsForPlayer(p, dt);

    // Move Projectiles & Check Collisions
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.life <= 0) { projectiles.splice(i, 1); continue; }

      const owner = players[pr.owner] || players[0];
      let removed = false;
      for (let ei = enemies.length - 1; ei >= 0; ei--) {
        const e = enemies[ei];
        if (pr.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) <= e.r + pr.r) {
          pr.hitIds.add(e.id);
          const died = damageEnemy(e, pr.dmg, owner, pr.wId, 75, pr.x, pr.y);
          if (died) enemies.splice(ei, 1);
          pr.pierce--;
          if (pr.pierce <= 0) {
            projectiles.splice(i, 1);
            removed = true;
            break;
          }
        }
      }
      if (!removed) breakBraziersInCircle(pr.x, pr.y, pr.r + 6);
    }

    // Move Enemies & Soft Separation + Damage Players
    const alivePs = players.filter((p) => p.alive);
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);

      // Apply knockback decay
      if (Math.abs(e.kbx) > 1 || Math.abs(e.kby) > 1) {
        e.x += e.kbx * dt;
        e.y += e.kby * dt;
        e.kbx *= Math.pow(0.05, dt);
        e.kby *= Math.pow(0.05, dt);
      }

      if (freezeTimer <= 0 && alivePs.length > 0) {
        // Seek nearest alive player
        let target = alivePs[0];
        let bestD = Math.hypot(target.x - e.x, target.y - e.y);
        for (let pi = 1; pi < alivePs.length; pi++) {
          const d2 = Math.hypot(alivePs[pi].x - e.x, alivePs[pi].y - e.y);
          if (d2 < bestD) { bestD = d2; target = alivePs[pi]; }
        }
        const d = bestD || 1;
        e.x += ((target.x - e.x) / d) * e.spd * dt;
        e.y += ((target.y - e.y) / d) * e.spd * dt;

        // Despawn super-far normal mobs to keep density around active players
        if (!e.boss && d > 880) {
          enemies.splice(i, 1);
          continue;
        }
      }

      // Check player contact damage
      for (const p of alivePs) {
        if (p.invuln <= 0 && Math.hypot(p.x - e.x, p.y - e.y) <= e.r + 10) {
          p.hp = Math.max(0, p.hp - e.dmg);
          p.invuln = 0.24;
          p.hurtFlash = 0.18;
          shakeTime = 0.09;
          shakeMag = 3;
          playVsTone(140, 0.08, "sawtooth", 0.06, 75, ctx.sfx);
          if (p.hp <= 0) {
            p.alive = false;
            p.reviveProg = 0;
            floats.push({ x: p.x, y: p.y - 18, txt: "🪦 倒下!", col: "#ef4444", life: 1.4, vy: -20 });
            if (players.every((pl) => !pl.alive)) {
              triggerGameOver(false);
              return;
            }
          }
        }
      }
    }

    // Light neighbor separation on random subset for smooth non-stacking hordes without O(n^2) spikes
    const len = enemies.length;
    for (let i = 0; i < len; i++) {
      const a = enemies[i];
      for (let j = i + 1; j < Math.min(len, i + 10); j++) {
        const b = enemies[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        const minD = a.r + b.r;
        if (dist > 0.1 && dist < minD) {
          const push = (minD - dist) * 0.35;
          a.x += (dx / dist) * push;
          a.y += (dy / dist) * push;
          b.x -= (dx / dist) * push;
          b.y -= (dy / dist) * push;
        }
      }
    }

    // Pickups & Magnet Attraction
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      let nearest = null;
      let nearD = 99999;
      for (const p of alivePs) {
        const d = Math.hypot(p.x - pk.x, p.y - pk.y);
        if (d < nearD) { nearD = d; nearest = p; }
      }
      if (!nearest) continue;
      const st = getPlayerStats(nearest);
      const isGem = pk.kind.startsWith("gem") || pk.kind === "coin";
      if ((isGem && nearD < st.magnet) || pk.mag) {
        pk.mag = true;
        const pull = 390;
        const dx = nearest.x - pk.x;
        const dy = nearest.y - pk.y;
        const d = Math.hypot(dx, dy) || 1;
        pk.x += (dx / d) * pull * dt;
        pk.y += (dy / d) * pull * dt;
      }

      if (Math.hypot(nearest.x - pk.x, nearest.y - pk.y) <= 18) {
        pickups.splice(i, 1);
        if (pk.kind.startsWith("gem")) {
          xp += Math.max(1, Math.round(pk.val * st.xpMult));
          const now = performance.now();
          if (now - lastXpChimeAt > 48) {
            gemCombo = now - lastXpChimeAt < 260 ? Math.min(12, gemCombo + 1) : 0;
            lastXpChimeAt = now;
            playVsTone(580 + gemCombo * 42, 0.045, "sine", 0.04, null, ctx.sfx);
          }
          if (xp >= nextXp) {
            xp -= nextXp;
            nextXp = Math.round(nextXp * 1.38 + 8);
            triggerLevelUpHost();
            return;
          }
        } else if (pk.kind === "coin") {
          const gGain = Math.round(pk.val * st.greed);
          runGold += gGain;
          floats.push({ x: pk.x, y: pk.y - 12, txt: `+${gGain}🪙`, col: "#facc15", life: 0.7, vy: -24 });
          playVsTone(980, 0.05, "triangle", 0.05, 1320, ctx.sfx);
        } else if (pk.kind === "chicken") {
          nearest.hp = Math.min(nearest.maxHp, nearest.hp + 30);
          floats.push({ x: nearest.x, y: nearest.y - 16, txt: "+30❤️", col: "#4ade80", life: 0.9, vy: -26 });
          playVsTone(660, 0.09, "sine", 0.07, 880, ctx.sfx);
        } else if (pk.kind === "magnet") {
          for (const other of pickups) {
            if (other.kind.startsWith("gem") || other.kind === "coin") other.mag = true;
          }
          floats.push({ x: nearest.x, y: nearest.y - 20, txt: "🧲 全图吸星!", col: "#38bdf8", life: 1.1, vy: -22 });
          playVsTone(740, 0.14, "triangle", 0.07, 1480, ctx.sfx);
        } else if (pk.kind === "freeze") {
          freezeTimer = 6.0;
          floats.push({ x: nearest.x, y: nearest.y - 20, txt: "⏱️ 寒冰时停 6s!", col: "#67e8f9", life: 1.1, vy: -22 });
          playVsTone(880, 0.14, "sine", 0.06, 440, ctx.sfx);
        } else if (pk.kind === "rosary") {
          let cleared = 0;
          for (let ei = enemies.length - 1; ei >= 0; ei--) {
            if (!enemies[ei].boss) {
              const e = enemies.splice(ei, 1)[0];
              killEnemy(e, nearest, null);
              cleared++;
            }
          }
          shakeTime = 0.25;
          shakeMag = 6;
          floats.push({ x: nearest.x, y: nearest.y - 22, txt: `📿 圣光清屏 (${cleared})`, col: "#fef08a", life: 1.2, vy: -20 });
          playVsTone(1046, 0.22, "triangle", 0.09, 523, ctx.sfx);
        } else if (pk.kind === "chest") {
          triggerChestHost(nearest.slot);
          return;
        }
      }
    }

    // Decay transient VFX
    for (let i = slashedFx.length - 1; i >= 0; i--) {
      slashedFx[i].life -= dt;
      if (slashedFx[i].life <= 0) slashedFx.splice(i, 1);
    }
    for (let i = lightningFx.length - 1; i >= 0; i--) {
      lightningFx[i].life -= dt;
      if (lightningFx[i].life <= 0) lightningFx.splice(i, 1);
    }
    for (let i = slashedFx.length - 1; i >= 0; i--) {
      slashedFx[i].life -= dt;
      if (slashedFx[i].life <= 0) slashedFx.splice(i, 1);
    }
    for (let i = lightningFx.length - 1; i >= 0; i--) {
      lightningFx[i].life -= dt;
      if (lightningFx[i].life <= 0) lightningFx.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt;
      floats[i].y += floats[i].vy * dt;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }

    const totalScore = kills * 10 + Math.floor(simTime) * 5;
    const nowMs = performance.now();
    if (nowMs - lastStatusSentAt > 300) {
      lastStatusSentAt = nowMs;
      ctx.onScore(totalScore, "vampire_vs");
      ctx.setStatus(`${isMp ? "双人合作 · " : ""}LV ${level} · ❤${Math.ceil((players[myIdx] || players[0]).hp)} · 💀${kills}`);
      if (isMp) ctx.reportPkState?.({ score: totalScore, statusText: `LV${level} · ${kills}杀` });
    }
    updateHud();

    // Send compact 18Hz snapshot to Guest
    if (isMp && nowMs - lastSnapSentAt >= 54) {
      lastSnapSentAt = nowMs;
      sendHostSnapshot(false);
    }
  }

  // ===== Network Sync (Host <-> Guest) =====
  function encodeInvMap(map) {
    return Object.entries(map || {}).map(([k, v]) => `${k}:${v}`).join(",");
  }
  function decodeInvMap(str) {
    const out = {};
    if (!str) return out;
    for (const part of String(str).split(",")) {
      const [k, v] = part.split(":");
      if (k) out[k] = Number(v) || 1;
    }
    return out;
  }

  function sendHostSnapshot(force = false) {
    if (!isMp || myIdx !== 0) return;
    const focusP = players[1] || players[0];
    const nearEnemies = [...enemies]
      .sort((a, b) => Math.hypot(a.x - focusP.x, a.y - focusP.y) - Math.hypot(b.x - focusP.x, b.y - focusP.y))
      .slice(0, 68)
      .map((e) => [e.id, e.t, Math.round(e.x), Math.round(e.y), Math.round(e.hp), Math.round(e.mhp), e.elite ? 1 : 0, e.flash > 0 ? 1 : 0]);
    const nearPickups = pickups
      .slice(0, 56)
      .map((pk) => [PICKUP_KINDS.indexOf(pk.kind), Math.round(pk.x), Math.round(pk.y), pk.val]);
    const nearProj = projectiles
      .slice(0, 42)
      .map((pr) => [pr.kind, Math.round(pr.x), Math.round(pr.y), Math.round(pr.vx), Math.round(pr.vy), pr.r]);
    const nearBraz = braziers.slice(0, 14).map((b) => [Math.round(b.x), Math.round(b.y)]);
    const fxOut = netVfxQueue.length ? netVfxQueue : undefined;
    netVfxQueue = [];

    ctx.net.sendAction({
      type: "vs_snap",
      t: Number(simTime.toFixed(1)),
      lv: level,
      xp,
      nxp: nextXp,
      k: kills,
      g: runGold,
      frz: freezeTimer > 0 ? Number(freezeTimer.toFixed(1)) : 0,
      ps: players.map((p) => [
        p.charId, Math.round(p.x), Math.round(p.y), Number(p.fx.toFixed(2)), Number(p.fy.toFixed(2)),
        Math.round(p.hp), Math.round(p.maxHp), p.alive ? 1 : 0, Number(p.reviveProg.toFixed(1)),
        encodeInvMap(p.weapons), encodeInvMap(p.passives), encodeInvMap(p.evos)
      ]),
      en: nearEnemies,
      pk: nearPickups,
      pr: nearProj,
      bz: nearBraz,
      ...(fxOut ? { fx: fxOut } : {})
    }, { reliable: force });
  }

  function stepGuest(dt) {
    frame++;
    simTime += dt;
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    // Local Guest input transmission (~20Hz)
    const now = performance.now();
    const inp = getLocalInputVec();
    const dash = !!(keys.Space || keys[" "]);
    if (now - lastInpSentAt >= 45 || dash) {
      lastInpSentAt = now;
      ctx.net.sendAction({
        type: "vs_inp",
        mx: Number(inp.mx.toFixed(2)),
        my: Number(inp.my.toFixed(2)),
        dash
      }, { reliable: dash });
    }

    // Light client extrapolation for smooth 60fps between snapshots
    const me = players[myIdx];
    if (me && me.alive && state === "play" && Math.hypot(inp.mx, inp.my) > 0.05) {
      const spd = getPlayerStats(me).speed;
      me.x += inp.mx * spd * dt * 0.55;
      me.y += inp.my * spd * dt * 0.55;
      me.fx = inp.mx;
      me.fy = inp.my;
    }
    for (const pr of projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
    }
    for (let i = slashedFx.length - 1; i >= 0; i--) {
      slashedFx[i].life -= dt;
      if (slashedFx[i].life <= 0) slashedFx.splice(i, 1);
    }
    for (let i = lightningFx.length - 1; i >= 0; i--) {
      lightningFx[i].life -= dt;
      if (lightningFx[i].life <= 0) lightningFx.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt;
      floats[i].y += floats[i].vy * dt;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }

    if (activeLevelState && state === "levelup") {
      activeLevelState.timer = Math.max(0, activeLevelState.timer - dt);
    }
    updateHud();
  }

  // ===== Canvas Rendering =====
  function renderArena() {
    g.fillStyle = "#0b0914";
    g.fillRect(0, 0, W, H);

    const anchor = players[myIdx] || players[0] || { x: 0, y: 0 };
    const shakeX = shakeTime > 0 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
    const shakeY = shakeTime > 0 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
    const camX = anchor.x - W / 2 + shakeX;
    const camY = anchor.y - H / 2 + shakeY;

    const toSX = (wx) => Math.floor(wx - camX);
    const toSY = (wy) => Math.floor(wy - camY);

    // 1. Infinite Gothic Cobblestone Floor
    const startTX = Math.floor(camX / TILE) - 1;
    const endTX = Math.ceil((camX + W) / TILE) + 1;
    const startTY = Math.floor(camY / TILE) - 1;
    const endTY = Math.ceil((camY + H) / TILE) + 1;

    for (let ty = startTY; ty <= endTY; ty++) {
      for (let tx = startTX; tx <= endTX; tx++) {
        const sx = toSX(tx * TILE);
        const sy = toSY(ty * TILE);
        const hv = hash2d(tx, ty, worldSeed);
        g.fillStyle = hv < 0.25 ? "#131022" : hv < 0.72 ? "#161329" : "#1a1730";
        g.fillRect(sx, sy, TILE - 1, TILE - 1);
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.fillRect(sx, sy + TILE - 1, TILE, 1);
        g.fillRect(sx + TILE - 1, sy, 1, TILE);
        if (hv > 0.88) {
          g.fillStyle = "#262140";
          g.fillRect(sx + 10, sy + 14, 10, 4);
          g.fillRect(sx + 26, sy + 28, 6, 4);
        } else if (hv < 0.08) {
          g.fillStyle = "#14532d";
          g.fillRect(sx + 16, sy + 22, 4, 6);
          g.fillRect(sx + 21, sy + 20, 4, 8);
        }
      }
    }

    // 2. Garlic Aura (drawn below entities)
    for (const p of players) {
      if (!p.alive || !p.weapons.garlic) continue;
      const st = getPlayerStats(p);
      const lv = p.weapons.garlic;
      const evo = !!p.evos.garlic;
      const radius = (62 + lv * 10) * st.area * (evo ? 1.35 : 1);
      const px = toSX(p.x);
      const py = toSY(p.y);
      g.save();
      g.beginPath();
      g.arc(px, py, radius, 0, Math.PI * 2);
      g.fillStyle = evo ? "rgba(147, 51, 234, 0.16)" : "rgba(253, 224, 71, 0.08)";
      g.fill();
      g.lineWidth = evo ? 2.5 : 1.5;
      g.strokeStyle = evo ? "rgba(192, 132, 252, 0.55)" : "rgba(250, 204, 21, 0.35)";
      g.stroke();
      g.restore();
    }

    // 3. Braziers (Torches)
    for (const b of braziers) {
      const sx = toSX(b.x);
      const sy = toSY(b.y);
      if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
      g.fillStyle = "#44403c";
      g.fillRect(sx - 6, sy - 2, 12, 14);
      g.fillStyle = "#78716c";
      g.fillRect(sx - 8, sy - 6, 16, 5);
      const flicker = Math.sin(frame * 0.25 + b.x) * 2;
      g.fillStyle = "#f97316";
      g.fillRect(sx - 5, sy - 14 + flicker * 0.4, 10, 8);
      g.fillStyle = "#fde047";
      g.fillRect(sx - 2, sy - 12 + flicker * 0.5, 4, 6);
    }

    // 4. Pickups (Gems, Coins, Chicken, Magnet, Freeze, Rosary, Chests)
    for (const pk of pickups) {
      const sx = toSX(pk.x);
      const sy = toSY(pk.y);
      if (sx < -24 || sx > W + 24 || sy < -24 || sy > H + 24) continue;
      if (pk.kind === "chest") {
        const sp = sprites.chest;
        const bob = Math.round(Math.sin(frame * 0.14) * 2);
        g.fillStyle = "rgba(250, 204, 21, 0.26)";
        g.beginPath();
        g.arc(sx, sy + 2, 18, 0, Math.PI * 2);
        g.fill();
        g.drawImage(sp, sx - Math.floor(sp.width / 2), sy - Math.floor(sp.height / 2) + bob);
      } else if (pk.kind.startsWith("gem")) {
        g.fillStyle = pk.kind === "gem_r" ? "#f43f5e" : pk.kind === "gem_g" ? "#22c55e" : "#38bdf8";
        g.fillRect(sx - 4, sy - 5, 8, 10);
        g.fillStyle = "#f8fafc";
        g.fillRect(sx - 2, sy - 3, 2, 3);
      } else if (pk.kind === "coin") {
        g.fillStyle = "#facc15";
        g.fillRect(sx - 4, sy - 4, 8, 8);
        g.fillStyle = "#fef08a";
        g.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (pk.kind === "chicken") {
        g.fillStyle = "#d97706";
        g.fillRect(sx - 6, sy - 4, 10, 8);
        g.fillStyle = "#fef3c7";
        g.fillRect(sx + 3, sy - 2, 5, 4);
      } else if (pk.kind === "magnet") {
        g.fillStyle = "#ef4444";
        g.fillRect(sx - 6, sy - 5, 12, 10);
        g.fillStyle = "#94a3b8";
        g.fillRect(sx - 6, sy + 2, 4, 4);
        g.fillRect(sx + 2, sy + 2, 4, 4);
      } else if (pk.kind === "freeze") {
        g.fillStyle = "#67e8f9";
        g.fillRect(sx - 5, sy - 5, 10, 10);
        g.fillStyle = "#ffffff";
        g.fillRect(sx - 1, sy - 4, 2, 5);
      } else if (pk.kind === "rosary") {
        g.fillStyle = "#fde047";
        g.fillRect(sx - 2, sy - 7, 4, 14);
        g.fillRect(sx - 6, sy - 3, 12, 4);
      }
    }

    // 5. Enemies
    for (const e of enemies) {
      const sx = toSX(e.x);
      const sy = toSY(e.y);
      if (sx < -48 || sx > W + 48 || sy < -48 || sy > H + 48) continue;
      const sp = sprites[`enemy_${e.t}`] || sprites.enemy_0;
      const dw = sp.width;
      const dh = sp.height;

      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillRect(sx - Math.floor(e.r * 0.7), sy + Math.floor(dh * 0.35), Math.floor(e.r * 1.4), 4);

      if (e.flash > 0) {
        g.fillStyle = "#ffffff";
        g.fillRect(sx - Math.floor(dw / 2), sy - Math.floor(dh / 2), dw, dh);
      } else {
        g.drawImage(sp, sx - Math.floor(dw / 2), sy - Math.floor(dh / 2));
        if (freezeTimer > 0) {
          g.fillStyle = "rgba(103, 232, 249, 0.32)";
          g.fillRect(sx - Math.floor(dw / 2), sy - Math.floor(dh / 2), dw, dh);
        }
      }
      if (e.elite || e.hp < e.mhp) {
        const bw = e.boss ? 44 : 22;
        g.fillStyle = "#09090b";
        g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, bw, 4);
        g.fillStyle = e.boss ? "#fde047" : "#ef4444";
        g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, Math.max(1, (e.hp / e.mhp) * bw), 4);
      }
    }

    // 6. Players + Orbiting King Bibles + Ally Tombstone
    for (const p of players) {
      const sx = toSX(p.x);
      const sy = toSY(p.y);
      if (!p.alive) {
        g.fillStyle = "#64748b";
        g.fillRect(sx - 10, sy - 14, 20, 24);
        g.fillStyle = "#94a3b8";
        g.fillRect(sx - 2, sy - 10, 4, 14);
        g.fillRect(sx - 6, sy - 6, 12, 4);
        if (isMp) {
          g.fillStyle = "#4ade80";
          g.fillRect(sx - 14, sy + 13, (p.reviveProg / 2.5) * 28, 4);
        }
        continue;
      }

      // Orbiting Bibles
      if (p.weapons.bible) {
        const lv = p.weapons.bible;
        const evo = !!p.evos.bible;
        const st = getPlayerStats(p);
        const count = Math.min(8, (evo ? 4 : 1 + lv) + st.amount);
        const orbitR = (76 + lv * 4) * st.area * (evo ? 1.15 : 1);
        const spinSpd = (evo ? 4.4 : 2.9 + lv * 0.22);
        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = toSX(p.x + Math.cos(ang) * orbitR);
          const by = toSY(p.y + Math.sin(ang) * orbitR);
          g.fillStyle = evo ? "#dc2626" : "#3b82f6";
          g.fillRect(bx - 7, by - 9, 14, 18);
          g.fillStyle = "#fef08a";
          g.fillRect(bx - 4, by - 5, 8, 10);
        }
      }

      const sp = sprites[`hero_${p.charId}`] || sprites.hero_antonio;
      g.fillStyle = "rgba(0,0,0,0.5)";
      g.fillRect(sx - 10, sy + 10, 20, 5);

      g.save();
      if (p.invuln > 0 && Math.floor(frame / 3) % 2 === 0) g.globalAlpha = 0.65;
      if (p.fx < 0) {
        g.translate(sx, sy);
        g.scale(-1, 1);
        g.drawImage(sp, -Math.floor(sp.width / 2), -Math.floor(sp.height / 2));
      } else {
        g.drawImage(sp, sx - Math.floor(sp.width / 2), sy - Math.floor(sp.height / 2));
      }
      g.restore();

      if (p.hurtFlash > 0) {
        g.fillStyle = "rgba(239, 68, 68, 0.48)";
        g.fillRect(sx - 12, sy - 14, 24, 28);
      }

      // HP Bar under player
      g.fillStyle = "#09090b";
      g.fillRect(sx - 16, sy + 16, 32, 4);
      g.fillStyle = p.slot === myIdx ? "#22c55e" : "#38bdf8";
      g.fillRect(sx - 16, sy + 16, clamp((p.hp / Math.max(1, p.maxHp)) * 32, 0, 32), 4);

      if (isMp) {
        g.font = "bold 10px monospace";
        g.textAlign = "center";
        g.fillStyle = p.slot === 0 ? "#fde047" : "#38bdf8";
        g.fillText(p.slot === 0 ? "P1" : "P2", sx, sy - 18);
        g.textAlign = "left";
      }
    }

    // 7. Projectiles & Slash/Lightning VFX
    for (const pr of projectiles) {
      const sx = toSX(pr.x);
      const sy = toSY(pr.y);
      if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) continue;
      if (pr.kind === 0 || pr.kind === 1) {
        g.fillStyle = pr.kind === 1 ? "#facc15" : "#38bdf8";
        g.beginPath();
        g.arc(sx, sy, pr.r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffffff";
        g.fillRect(sx - 2, sy - 2, 4, 4);
      } else {
        const ang = Math.atan2(pr.vy, pr.vx);
        g.save();
        g.translate(sx, sy);
        g.rotate(ang);
        g.fillStyle = pr.kind === 3 ? "#34d399" : "#e2e8f0";
        g.fillRect(-8, -2, 14, 4);
        g.fillStyle = "#f59e0b";
        g.fillRect(-10, -3, 3, 6);
        g.restore();
      }
    }

    for (const sl of slashedFx) {
      const alpha = clamp(sl.life / sl.maxLife, 0, 1);
      const sx = toSX(sl.x);
      const sy = toSY(sl.y);
      g.fillStyle = sl.evo ? `rgba(225, 29, 72, ${0.58 * alpha})` : `rgba(248, 250, 252, ${0.52 * alpha})`;
      g.fillRect(Math.floor(sx - sl.w / 2), Math.floor(sy - sl.h / 2), Math.floor(sl.w), Math.floor(sl.h));
      g.fillStyle = sl.evo ? `rgba(250, 204, 21, ${0.85 * alpha})` : `rgba(254, 240, 138, ${0.75 * alpha})`;
      g.fillRect(Math.floor(sx - sl.w / 2), Math.floor(sy - 3), Math.floor(sl.w), 6);
    }

    for (const lb of lightningFx) {
      const alpha = clamp(lb.life / lb.maxLife, 0, 1);
      const sx = toSX(lb.x);
      const sy = toSY(lb.y);
      g.strokeStyle = lb.evo ? `rgba(192, 132, 252, ${alpha})` : `rgba(250, 204, 21, ${alpha})`;
      g.lineWidth = lb.evo ? 4 : 3;
      g.beginPath();
      g.moveTo(sx + (Math.random() - 0.5) * 16, 0);
      g.lineTo(sx - 6, sy * 0.5);
      g.lineTo(sx, sy);
      g.stroke();
      g.fillStyle = lb.evo ? `rgba(192, 132, 252, ${0.28 * alpha})` : `rgba(250, 204, 21, ${0.25 * alpha})`;
      g.beginPath();
      g.arc(sx, sy, lb.r, 0, Math.PI * 2);
      g.fill();
    }

    // 8. Floating Damage Numbers
    g.font = "bold 12px monospace";
    g.textAlign = "center";
    for (const fl of floats) {
      const sx = toSX(fl.x);
      const sy = toSY(fl.y);
      g.globalAlpha = clamp(fl.life * 2, 0, 1);
      g.fillStyle = "#000";
      g.fillText(fl.txt, sx + 1, sy + 1);
      g.fillStyle = fl.col;
      g.fillText(fl.txt, sx, sy);
    }
    g.globalAlpha = 1;
    g.textAlign = "left";

    // 9. Off-screen Edge Indicators (Boss / Chest / Downed Ally)
    const markers = [];
    for (const pk of pickups) {
      if (pk.kind === "chest") markers.push({ x: pk.x, y: pk.y, icon: "🎁", col: "#facc15" });
    }
    for (const e of enemies) {
      if (e.boss) markers.push({ x: e.x, y: e.y, icon: "👑", col: "#ef4444" });
    }
    if (isMp) {
      const ally = players[myIdx === 0 ? 1 : 0];
      if (ally && !ally.alive) markers.push({ x: ally.x, y: ally.y, icon: "🪦", col: "#4ade80" });
    }
    for (const mk of markers) {
      const sx = toSX(mk.x);
      const sy = toSY(mk.y);
      if (sx < 14 || sx > W - 14 || sy < 50 || sy > H - 14) {
        const ix = clamp(sx, 20, W - 20);
        const iy = clamp(sy, 56, H - 20);
        g.fillStyle = mk.col;
        g.beginPath();
        g.arc(ix, iy, 12, 0, Math.PI * 2);
        g.fill();
        g.font = "13px sans-serif";
        g.textAlign = "center";
        g.fillText(mk.icon, ix, iy + 5);
        g.textAlign = "left";
      }
    }

    // 10. Gothic Torchlight Vignette
    const vig = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, freezeTimer > 0 ? "rgba(8, 51, 68, 0.45)" : "rgba(5, 3, 12, 0.56)");
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (!ctx.isPaused?.() && state === "play") {
      if (!isMp || myIdx === 0) stepHost(dt);
      else stepGuest(dt);
    } else if (!ctx.isPaused?.() && state === "levelup" && isMp && activeLevelState) {
      activeLevelState.timer -= dt;
      if (myIdx === 0 && activeLevelState.timer <= 0) {
        if (!activeLevelState.done[0]) applyUpgradeChoice(players[0], activeLevelState.choicesBySlot[0]?.[0]);
        if (!activeLevelState.done[1]) applyUpgradeChoice(players[1], activeLevelState.choicesBySlot[1]?.[0]);
        finishLevelUpHost();
      }
    }

    renderArena();
    rafId = requestAnimationFrame(loop);
  }

  // ===== Keyboard & Pointer Input =====
  const onKeyDown = (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (ctx.isPaused?.()) return;

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    keys[e.code] = true;
    keys[e.key] = true;

    if (state === "start" && e.key === "Enter") {
      startNewRun({ mp: false, seed: Date.now() & 0xfffffff });
      return;
    }
    if (state === "levelup") {
      if (e.key === "1" || e.code === "Digit1") pickLevelCard(0);
      else if (e.key === "2" || e.code === "Digit2") pickLevelCard(1);
      else if (e.key === "3" || e.code === "Digit3") pickLevelCard(2);
      return;
    }
    if (state === "chest" && (e.key === " " || e.key === "Enter")) {
      modalLayer.querySelector("#vs-btn-chest-ok")?.click();
      return;
    }
    if ((e.key === "Escape" || e.key === "p" || e.key === "P") && (state === "play" || state === "pause")) {
      togglePause();
    }
  };

  const onKeyUp = (e) => {
    keys[e.code] = false;
    keys[e.key] = false;
  };

  const onBlur = () => {
    for (const k of Object.keys(keys)) delete keys[k];
    stickActive = false;
    stickHint.hidden = true;
  };

  // Virtual Joystick for mouse/touch drag on canvas
  const updateStickPos = (clientX, clientY) => {
    const dx = clientX - stickOrigin.x;
    const dy = clientY - stickOrigin.y;
    const maxR = 42;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      stickVec.x = 0;
      stickVec.y = 0;
    } else {
      const mag = Math.min(1, dist / maxR);
      stickVec.x = (dx / dist) * mag;
      stickVec.y = (dy / dist) * mag;
    }
  };

  const onPointerDown = (e) => {
    if (state !== "play" || ctx.isPaused?.()) return;
    canvas.focus({ preventScroll: true });
    stickActive = true;
    stickOrigin = { x: e.clientX, y: e.clientY };
    stickVec = { x: 0, y: 0 };
    const rect = wrap.getBoundingClientRect();
    stickHint.style.left = `${e.clientX - rect.left}px`;
    stickHint.style.top = `${e.clientY - rect.top}px`;
    stickHint.hidden = false;
  };

  const onPointerMove = (e) => {
    if (!stickActive) return;
    updateStickPos(e.clientX, e.clientY);
  };

  const onPointerUp = () => {
    stickActive = false;
    stickVec = { x: 0, y: 0 };
    stickHint.hidden = true;
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  // ===== Debug / E2E Test Hooks =====
  window.__vampireDebug = {
    getState: () => ({
      state,
      isMp,
      myIdx,
      simTime: Number(simTime.toFixed(2)),
      frame,
      level,
      xp,
      nextXp,
      kills,
      runGold,
      enemyCount: enemies.length,
      pickupCount: pickups.length,
      playerCount: players.length,
      me: players[myIdx] ? {
        x: Math.round(players[myIdx].x),
        y: Math.round(players[myIdx].y),
        hp: Math.round(players[myIdx].hp),
        weapons: { ...players[myIdx].weapons },
        passives: { ...players[myIdx].passives },
        evos: { ...players[myIdx].evos }
      } : null,
      ally: isMp && players[myIdx === 0 ? 1 : 0] ? {
        x: Math.round(players[myIdx === 0 ? 1 : 0].x),
        y: Math.round(players[myIdx === 0 ? 1 : 0].y),
        alive: players[myIdx === 0 ? 1 : 0].alive
      } : null
    }),
    forceLevelUp: () => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        xp = 0;
        nextXp = Math.round(nextXp * 1.38 + 8);
        triggerLevelUpHost();
      }
    },
    spawnTestChest: () => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        const me = players[0];
        me.weapons.whip = 5;
        me.passives.hollow_heart = 1;
        triggerChestHost(0);
      }
    }
  };

  // Boot UI
  renderStartModal();
  ctx.setHint("选择角色并可使用金库金币永久强化，准备就绪点击「踏入诅咒林地」！");
  ctx.setStatus("准备出战");
  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);

  // ===== Public Battle-Hub Lifecycle Interface =====
  return {
    reset() {
      if (isMp) startNewRun({ mp: true, seed: worldSeed, players: ctx.getRoom()?.players || [], myIdx });
      else renderStartModal();
    },
    onNetStart(seed, roomPlayers, roleIdx) {
      startNewRun({ mp: true, seed, players: roomPlayers, myIdx: roleIdx });
    },
    onNetAction(msg) {
      const p = msg?.payload;
      if (!p || !isMp) return;

      if (myIdx === 0) {
        if (p.type === "vs_inp") {
          remoteInp = {
            mx: clamp(Number(p.mx) || 0, -1, 1),
            my: clamp(Number(p.my) || 0, -1, 1),
            dash: !!p.dash,
            until: performance.now() + 260
          };
        } else if (p.type === "vs_pick" && state === "levelup" && activeLevelState && !activeLevelState.done[1]) {
          const list = activeLevelState.choicesBySlot[1] || [];
          const choice = list[Number(p.idx) || 0] || list[0];
          applyUpgradeChoice(players[1], choice);
          activeLevelState.done[1] = true;
          if (activeLevelState.done[0] && activeLevelState.done[1]) finishLevelUpHost();
          else renderLevelUpModal();
        }
        return;
      }

      // Guest receives authoritative Host snapshots & events
      if (p.type === "vs_snap") {
        simTime = Number(p.t) || simTime;
        level = p.lv || level;
        xp = Number(p.xp) || 0;
        nextXp = Number(p.nxp) || 10;
        kills = p.k || 0;
        runGold = p.g || 0;
        freezeTimer = Number(p.frz) || 0;

        if (Array.isArray(p.ps)) {
          p.ps.forEach((arr, idx) => {
            if (!players[idx]) players[idx] = createPlayerObj(idx, arr[0]);
            const pl = players[idx];
            pl.charId = arr[0];
            // Smooth snap on self so prediction never rubberbands harshly, crisp track on ally
            const lerp = idx === myIdx ? 0.55 : 0.72;
            pl.x += (arr[1] - pl.x) * lerp;
            pl.y += (arr[2] - pl.y) * lerp;
            if (idx !== myIdx) {
              pl.fx = arr[3];
              pl.fy = arr[4];
            }
            pl.hp = arr[5];
            pl.maxHp = arr[6];
            pl.alive = !!arr[7];
            pl.reviveProg = arr[8];
            pl.weapons = decodeInvMap(arr[9]);
            pl.passives = decodeInvMap(arr[10]);
            pl.evos = decodeInvMap(arr[11]);
          });
        }

        if (Array.isArray(p.en)) {
          const nextMap = new Map();
          enemies = p.en.map((arr) => {
            const id = arr[0];
            const hp = arr[4];
            const prevHp = prevEnemyHpMap.get(id);
            if (prevHp !== undefined && hp < prevHp && floats.length < 48) {
              floats.push({ x: arr[2], y: arr[3] - 12, txt: String(prevHp - hp), col: "#f8fafc", life: 0.45, vy: -26 });
            }
            nextMap.set(id, hp);
            return {
              id, t: arr[1], x: arr[2], y: arr[3],
              r: (ENEMY_TYPES[arr[1]]?.r || 10) * (arr[6] && !ENEMY_TYPES[arr[1]]?.boss ? 1.45 : 1),
              hp, mhp: arr[5], elite: !!arr[6], boss: !!ENEMY_TYPES[arr[1]]?.boss, flash: arr[7] ? 0.08 : 0
            };
          });
          prevEnemyHpMap = nextMap;
        }

        if (Array.isArray(p.pk)) {
          pickups = p.pk.map((arr) => ({
            kind: PICKUP_KINDS[arr[0]] || "gem_b",
            x: arr[1], y: arr[2], val: arr[3]
          }));
        }
        if (Array.isArray(p.pr)) {
          projectiles = p.pr.map((arr) => ({
            kind: arr[0], x: arr[1], y: arr[2], vx: arr[3], vy: arr[4], r: arr[5]
          }));
        }
        if (Array.isArray(p.bz)) {
          braziers = p.bz.map((arr, idx) => ({ id: `rb_${idx}`, x: arr[0], y: arr[1] }));
        }
        if (Array.isArray(p.fx)) {
          for (const fxItem of p.fx) {
            if (fxItem[0] === 0) {
              slashedFx.push({ x: fxItem[1], y: fxItem[2], w: fxItem[3], h: fxItem[4], evo: !!fxItem[5], sign: fxItem[6] || 1, life: 0.2, maxLife: 0.2 });
            } else if (fxItem[0] === 1) {
              lightningFx.push({ x: fxItem[1], y: fxItem[2], r: fxItem[3], evo: !!fxItem[4], life: 0.24, maxLife: 0.24 });
            }
          }
        }

        const totalScore = kills * 10 + Math.floor(simTime) * 5;
        ctx.onScore(totalScore, "vampire_vs");
        ctx.setStatus(`双人合作 · LV ${level} · ❤${Math.ceil((players[myIdx] || players[0]).hp)} · 💀${kills}`);
        ctx.reportPkState?.({ score: totalScore, statusText: `LV${level} · ${kills}杀` });
      } else if (p.type === "vs_over") {
        kills = p.kills ?? kills;
        runGold = p.runGold ?? runGold;
        level = p.level ?? level;
        simTime = p.simTime ?? simTime;
        triggerGameOver(!!p.victory);
      } else if (p.type === "vs_lvl") {
        level = p.lv;
        activeLevelState = {
          lv: p.lv,
          timer: 12,
          choicesBySlot: [p.choices0 || [], p.choices1 || []],
          done: [false, false]
        };
        state = "levelup";
        playVsTone(523, 0.08, "triangle", 0.09, 880, ctx.sfx);
        renderLevelUpModal();
      } else if (p.type === "vs_chest") {
        showChestModal(p.r1?.length ? p.r1 : p.r0, 3.8);
      } else if (p.type === "vs_resume") {
        activeLevelState = null;
        if (activeChestTimer) { clearTimeout(activeChestTimer); activeChestTimer = null; }
        state = "play";
        modalLayer.innerHTML = "";
        modalLayer.hidden = true;
        canvas.focus({ preventScroll: true });
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      if (activeChestTimer) clearTimeout(activeChestTimer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      delete window.__vampireDebug;
    }
  };
}

export const VAMPIRE_GAMES = {
  vampire_vs: mountVampireVs
};
