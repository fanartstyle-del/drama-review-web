// Vampire Survivors (吸血鬼幸存者) — High-Fidelity Gothic Pixel Roguelike (v7.2)
// Features:
//  - 3 Iconic Maps: 疯狂森林 (360° open), 镶嵌图书馆 (corridor +15% XP), 血月乳品厂 (+30% Gold & dense elites)
//  - 6 Characters + 10 Weapons + 10 Passives + 10 Super Evolutions
//  - 2-Frame Pixel Animations, Burst Particles, Kill Combo, Horde Events, Reroll/Skip Cards
//  - 1/3/5-Item Treasure Chest Slot-Machine + Light Pillar Celebration
//  - Built-in 8-bit Gothic Baroque WebAudio BGM Sequencer (with toggle)
//  - True Shared-Map 2-Player Co-op Multiplayer (synced map, zones, projectiles, chest, ally revive)

const W = 800;
const H = 520;
const TILE = 48;
const LIB_HALF_H = 216; // Library corridor vertical half-height (total playable corridor 432px)
const META_KEY = "drama_vs_meta_v1";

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

// ===== 3 Classic Maps =====
const MAPS = [
  {
    id: "forest", idx: 0, name: "疯狂森林", icon: "🌲",
    tag: "经典开阔", bonusDesc: "360° 无限走位 · 均衡尸潮",
    xpBonus: 0, goldBonus: 0, eliteMult: 1.0, boundedY: false,
    bg: "#0b140d", tileA: "#101e13", tileB: "#142417", tileC: "#182c1c"
  },
  {
    id: "library", idx: 1, name: "镶嵌图书馆", icon: "📚",
    tag: "经验 +15%", bonusDesc: "经典红毯长廊 · 聚怪刷级圣地",
    xpBonus: 0.15, goldBonus: 0, eliteMult: 1.0, boundedY: true,
    bg: "#160a10", tileA: "#1e1218", tileB: "#26161e", tileC: "#2e1a24"
  },
  {
    id: "bloodmoon", idx: 2, name: "血月乳品厂", icon: "🩸",
    tag: "金币 +30%", bonusDesc: "高密精英尸潮 · 刷金与超武狂欢",
    xpBonus: 0.05, goldBonus: 0.30, eliteMult: 1.25, boundedY: false,
    bg: "#14080c", tileA: "#1b0d14", tileB: "#23111b", tileC: "#2a1420"
  }
];

// ===== 6 Characters =====
const CHARACTERS = {
  antonio: {
    id: "antonio", name: "安东尼奥", title: "血鞭猎手", icon: "🩸",
    weapon: "whip", color: "#dc2626", cape: "#7f1d1d",
    desc: "初始【血鞭】· 生命 +20 · 伤害 +15%",
    bonus: { maxHp: 20, might: 0.15 }
  },
  imelda: {
    id: "imelda", name: "伊梅尔达", title: "秘法学徒", icon: "🪄",
    weapon: "wand", color: "#38bdf8", cape: "#1e3a8a",
    desc: "初始【魔杖】· 经验 +25% · 冷却 -8%",
    bonus: { xpMult: 0.25, cdBonus: 0.08 }
  },
  gennaro: {
    id: "gennaro", name: "杰纳罗", title: "影刃刺客", icon: "🗡️",
    weapon: "knife", color: "#10b981", cape: "#064e3b",
    desc: "初始【飞刀】· 全投射物 +1 · 移速 +10%",
    bonus: { amount: 1, speedMult: 0.1 }
  },
  pasqualina: {
    id: "pasqualina", name: "帕斯夸利娜", title: "圣典修士", icon: "📖",
    weapon: "bible", color: "#a855f7", cape: "#581c87",
    desc: "初始【国王圣经】· 范围 +18% · 移速 +12%",
    bonus: { areaMult: 0.18, speedMult: 0.12 }
  },
  lama: {
    id: "lama", name: "拉玛", title: "狂斧蛮将", icon: "🪓",
    weapon: "axe", color: "#f97316", cape: "#7c2d12",
    desc: "初始【狂战斧】· 伤害 +12% · 移速 +10%",
    bonus: { might: 0.12, speedMult: 0.1 }
  },
  clerici: {
    id: "clerici", name: "克莱里奇", title: "圣水修女", icon: "💧",
    weapon: "water", color: "#60a5fa", cape: "#1e40af",
    desc: "初始【圣水瓶】· 范围 +25% · 生命回复 +1/s",
    bonus: { areaMult: 0.25, regen: 1.0 }
  }
};

// ===== 10 Classic Weapons & Evolutions =====
const WEAPONS = {
  whip: {
    id: "whip", name: "血鞭", evoId: "bloody_tear", evoName: "血泪长鞭",
    icon: "🩸", evoIcon: "🌹", passiveReq: "hollow_heart",
    desc: "挥出月牙鞭影横扫并击退近身尸潮",
    evoDesc: "超武觉醒！暴击翻倍 + 命中吸血回复",
    maxLv: 5
  },
  wand: {
    id: "wand", name: "魔杖", evoId: "holy_wand", evoName: "圣魔杖",
    icon: "🪄", evoIcon: "✨", passiveReq: "empty_tome",
    desc: "自动锁定最近敌人发射追踪奥术法球",
    evoDesc: "超武觉醒！零间隔疾风穿透圣光弹幕",
    maxLv: 5
  },
  knife: {
    id: "knife", name: "飞刀", evoId: "thousand_edge", evoName: "千刃风暴",
    icon: "🗡️", evoIcon: "⚔️", passiveReq: "bracer",
    desc: "朝面向方向高速连射锋利穿透飞刀",
    evoDesc: "超武觉醒！源源不断的银刃风暴狂潮",
    maxLv: 5
  },
  garlic: {
    id: "garlic", name: "大蒜圣环", evoId: "soul_eater", evoName: "噬魂者",
    icon: "🧄", evoIcon: "🖤", passiveReq: "pummarola",
    desc: "周身圣洁光环持续灼烧并击退敌人",
    evoDesc: "超武觉醒！暗紫噬魂领域吸取击杀生命",
    maxLv: 5
  },
  bible: {
    id: "bible", name: "国王圣经", evoId: "unholy_vespers", evoName: "邪恶晚祷",
    icon: "📖", evoIcon: "🌌", passiveReq: "spellbinder",
    desc: "召唤魔典带光尾高速环绕碾碎怪物",
    evoDesc: "超武觉醒！常驻不息的炽烈暗红飞书阵",
    maxLv: 5
  },
  lightning: {
    id: "lightning", name: "闪电戒指", evoId: "thunder_loop", evoName: "雷霆之环",
    icon: "⚡", evoIcon: "🌩️", passiveReq: "duplicator",
    desc: "随机降下分叉天雷轰击并灼烧地面范围",
    evoDesc: "超武觉醒！双段连锁高压雷暴清场",
    maxLv: 5
  },
  axe: {
    id: "axe", name: "狂战斧", evoId: "death_spiral", evoName: "死亡旋风",
    icon: "🪓", evoIcon: "🌀", passiveReq: "candelabrador",
    desc: "向上高抛穿透重斧，沿抛物线劈碎怪群",
    evoDesc: "超武觉醒！朝四面八方齐射巨大穿透死神镰刀",
    maxLv: 5
  },
  cross: {
    id: "cross", name: "圣十字架", evoId: "heaven_sword", evoName: "天堂之剑",
    icon: "✝️", evoIcon: "🗡", passiveReq: "clover",
    desc: "飞出后折返的回旋圣十字，贯穿来回路径",
    evoDesc: "超武觉醒！必定暴击的炽光天堂巨剑回旋",
    maxLv: 5
  },
  water: {
    id: "water", name: "圣水瓶", evoId: "la_borra", evoName: "短命圣水",
    icon: "💧", evoIcon: "🌊", passiveReq: "attractorb",
    desc: "砸碎后留下蓝焰圣域，持续灼烧踏入之敌",
    evoDesc: "超武觉醒！超大漩涡圣域随玩家移动吞噬怪潮",
    maxLv: 5
  },
  firewand: {
    id: "firewand", name: "火焰魔杖", evoId: "hellfire", evoName: "地狱烈焰",
    icon: "🔥", evoIcon: "☄️", passiveReq: "spinach",
    desc: "朝随机目标扇形齐射高爆穿透火球",
    evoDesc: "超武觉醒！召唤穿透一切阻挡的巨型毁灭陨石",
    maxLv: 5
  }
};

// ===== 10 Passives =====
const PASSIVES = {
  hollow_heart: { id: "hollow_heart", name: "空心之心", icon: "🫀", desc: "最大生命每级 +25 并即时回血", forWeapon: "whip", maxLv: 5 },
  empty_tome: { id: "empty_tome", name: "空白之书", icon: "📘", desc: "全武器冷却每级缩短 8%", forWeapon: "wand", maxLv: 5 },
  bracer: { id: "bracer", name: "秘银护腕", icon: "🥊", desc: "弹道速度 +15%、伤害 +8%/级", forWeapon: "knife", maxLv: 5 },
  pummarola: { id: "pummarola", name: "圣愈番茄", icon: "🍅", desc: "每秒持续恢复 +0.9 生命/级", forWeapon: "garlic", maxLv: 5 },
  spellbinder: { id: "spellbinder", name: "咒语束缚", icon: "🔮", desc: "范围 +12%、持续时间 +15%/级", forWeapon: "bible", maxLv: 5 },
  duplicator: { id: "duplicator", name: "复制指环", icon: "💍", desc: "全武器投射物数量大幅增加", forWeapon: "lightning", maxLv: 2 },
  candelabrador: { id: "candelabrador", name: "圣烛台", icon: "🕯️", desc: "全武器攻击与光环范围 +15%/级", forWeapon: "axe", maxLv: 5 },
  clover: { id: "clover", name: "幸运四叶草", icon: "🍀", desc: "暴击率与宝箱高连抽概率 +12%/级", forWeapon: "cross", maxLv: 5 },
  attractorb: { id: "attractorb", name: "吸星宝石", icon: "🧲", desc: "全图经验宝石拾取范围 +36px/级", forWeapon: "water", maxLv: 5 },
  spinach: { id: "spinach", name: "力量菠菜", icon: "🥬", desc: "全武器最终伤害提升 +14%/级", forWeapon: "firewand", maxLv: 5 }
};

const META_DEFS = [
  { id: "might", name: "战神之力", icon: "⚔️", desc: "全伤害 +8%/级", costBase: 25, maxLv: 5 },
  { id: "maxHp", name: "不朽血脉", icon: "❤️", desc: "生命上限 +18/级", costBase: 20, maxLv: 5 },
  { id: "speed", name: "幽影疾步", icon: "🥾", desc: "移速 +6%/级", costBase: 20, maxLv: 5 },
  { id: "magnet", name: "灵魂磁力", icon: "🧲", desc: "拾取 +24/级", costBase: 18, maxLv: 5 },
  { id: "greed", name: "黄金贪婪", icon: "🪙", desc: "金币 +15%/级", costBase: 22, maxLv: 5 }
];

const ENEMY_TYPES = [
  { id: "bat", name: "暗夜血蝠", r: 9, hp: 10, spd: 88, dmg: 8, xp: 2, score: 10, col: "#7c3aed" },
  { id: "skeleton", name: "枯骨剑士", r: 10, hp: 22, spd: 64, dmg: 11, xp: 3, score: 18, col: "#e2e8f0" },
  { id: "zombie", name: "腐化僵尸", r: 12, hp: 40, spd: 54, dmg: 14, xp: 5, score: 26, col: "#4ade80" },
  { id: "ghost", name: "苍白幽灵", r: 10, hp: 36, spd: 98, dmg: 13, xp: 6, score: 32, col: "#67e8f9" },
  { id: "mage", name: "骸骨巫师", r: 11, hp: 62, spd: 60, dmg: 16, xp: 8, score: 45, col: "#c084fc" },
  { id: "knight", name: "深渊重甲", r: 14, hp: 140, spd: 56, dmg: 22, xp: 14, score: 80, col: "#64748b" },
  { id: "boss_bat", name: "巨翼蝙蝠王", r: 22, hp: 350, spd: 76, dmg: 22, xp: 35, score: 300, col: "#be123c", boss: true },
  { id: "boss_lord", name: "血月领主", r: 25, hp: 820, spd: 70, dmg: 28, xp: 65, score: 650, col: "#991b1b", boss: true },
  { id: "reaper", name: "猩红死神", r: 28, hp: 2300, spd: 90, dmg: 40, xp: 120, score: 1500, col: "#ef4444", boss: true }
];

const PICKUP_KINDS = ["gem_b", "gem_g", "gem_r", "coin", "chicken", "magnet", "rosary", "freeze", "chest"];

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

// ===== Two-Frame Animated Pixel Sprites =====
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

const PATTERNS = {
  hero0: [
    "...OOOO...", "..OHHHHO..", "..OHSSHO..", "..OSSESO..",
    "...OOOO...", "..OCCCCC..", ".OCBBBBCO.", ".OCBBBBCO.",
    "..OBBBBO..", "...OOOO...", "..OO..OO..", "..BB..BB.."
  ],
  hero1: [
    "...OOOO...", "..OHHHHO..", "..OHSSHO..", "..OSSESO..",
    "...OOOO...", "..OCCCCC..", ".OCBBBBCO.", "O.CBBBBC.O",
    "..OBBBBO..", "...OOOO...", ".OO....OO.", ".BB....BB."
  ],
  bat0: [
    ".W......W.", "WW..OO..WW", "WWWOEEOWWW", ".WWOOOOOW.", "...OOOO...", "...O..O..."
  ],
  bat1: [
    "..........", "..W....W..", ".WWOOOOOW.", "WWWOEEOWWW", ".W.OOOO.W.", "...O..O..."
  ],
  skel0: [
    "..OOOO..", ".OSSSSO.", ".OSEESO.", "..OSSO..", "..OOOO..", ".OSOOOS.", "O.OOOO.O", "..O..O..", ".OO..OO."
  ],
  skel1: [
    "..OOOO..", ".OSSSSO.", ".OSEESO.", "..OSSO..", "..OOOO..", ".OSOOOS.", ".OOOOOO.", "..O..O..", "..OO.OO."
  ],
  zom0: [
    "..OOOO..", ".OGGGGO.", ".OGRRGO.", "..OOOO..", ".OCCCCO.", "OGCCCCGO", "..OOOO..", "..O..O..", ".OO..OO."
  ],
  zom1: [
    "..OOOO..", ".OGGGGO.", ".OGRRGO.", "..OOOO..", "OOCCCCOO", ".GCCCCG.", "..OOOO..", "..O..O..", "..OO.OO."
  ],
  ghost0: [
    "...OOOO...", "..OWWWWO..", ".OWEEEWO..", ".OWWWWWWO.", ".OWWWWWWO.", ".OWWWWWWO.", ".OW.WW.WO."
  ],
  ghost1: [
    "...OOOO...", "..OWWWWO..", ".OWEEEWO..", ".OWWWWWWO.", ".OWWWWWWO.", ".OWWWWWWO.", "..OW..WO.."
  ],
  mage0: [
    "...PPPP...", "..PPPPPP..", "..OSSSSO..", "..OERERO..", "..OPPPPO..", ".OPGGGGPO.", ".O.PPPP.O.", "...OOOO..."
  ],
  mage1: [
    "...PPPP...", "..PPPPPP..", "..OSSSSO..", "..OERERO..", "..OPPPPO..", "OOPGGGGPOO", "..PPPPPP..", "...OOOO..."
  ],
  knight0: [
    "..MMMMMM..", ".MMMMMMMM.", ".MMMEEMMM.", ".MMMMMMMM.", "OMMMMMMMMO", "OMMCCCCMMO", ".OMMMMMMO.", "..OM..MO..", ".OOO..OOO."
  ],
  knight1: [
    "..MMMMMM..", ".MMMMMMMM.", ".MMMEEMMM.", ".MMMMMMMM.", "OMMMMMMMMO", "OMMCCCCMMO", ".OMMMMMMO.", "..MO..OM..", "..OO..OO.."
  ],
  chest: [
    ".OOOOOOOO.", "OGGGGGGGGO", "OGYYGGYYGO", "OOOOOOOOOO", "OGGYKKYGGO", "OGGGGGGGGO", ".OOOOOOOO."
  ]
};

function buildSpriteBank() {
  const bank = {};
  for (const ch of Object.values(CHARACTERS)) {
    const pal = { O: "#09090b", H: ch.color, S: "#fde68a", E: "#1e293b", C: ch.cape, B: ch.color };
    bank[`hero_${ch.id}_0`] = makeSpriteCanvas(PATTERNS.hero0, 2, pal);
    bank[`hero_${ch.id}_1`] = makeSpriteCanvas(PATTERNS.hero1, 2, pal);
  }
  const mobs = [
    [0, "bat", 2, { O: "#1e1b4b", W: "#7c3aed", E: "#f43f5e" }],
    [1, "skel", 2, { O: "#0f172a", S: "#e2e8f0", E: "#ef4444" }],
    [2, "zom", 2, { O: "#052e16", G: "#4ade80", R: "#dc2626", C: "#475569" }],
    [3, "ghost", 2, { O: "#164e63", W: "#cffafe", E: "#0284c7" }],
    [4, "mage", 2, { O: "#1e1b4b", P: "#9333ea", S: "#cbd5e1", E: "#facc15", G: "#ec4899" }],
    [5, "knight", 2, { O: "#09090b", M: "#94a3b8", E: "#ef4444", C: "#dc2626" }],
    [6, "bat", 4, { O: "#450a0a", W: "#e11d48", E: "#fde047" }],
    [7, "knight", 4, { O: "#450a0a", M: "#b91c1c", E: "#fde047", C: "#f59e0b" }],
    [8, "mage", 4, { O: "#09090b", P: "#dc2626", S: "#fef2f2", E: "#fde047", G: "#facc15" }]
  ];
  for (const [id, pat, px, pal] of mobs) {
    bank[`enemy_${id}_0`] = makeSpriteCanvas(PATTERNS[`${pat}0`], px, pal);
    bank[`enemy_${id}_1`] = makeSpriteCanvas(PATTERNS[`${pat}1`], px, pal);
  }
  bank.chest = makeSpriteCanvas(PATTERNS.chest, 3, { O: "#291705", G: "#d97706", Y: "#fde047", K: "#1c1917" });
  return bank;
}

// ===== CC0 DCSS Pixel-Art Sprite Atlas Loader & Offscreen Pre-Baker =====
const PASSIVE_ATLAS_KEYS = {
  hollow_heart: "pas_heart",
  empty_tome: "pas_tome",
  bracer: "pas_bracer",
  pummarola: "pas_tomato",
  spellbinder: "pas_spell",
  duplicator: "pas_dup",
  candelabrador: "pas_candle",
  clover: "pas_clover",
  attractorb: "magnet",
  spinach: "pas_spinach"
};

const VS_ATLAS = {
  state: "idle", // idle | loading | ready | error
  meta: null,
  img: null,
  sprites: Object.create(null),
  white: Object.create(null),
  tiles: Object.create(null),
  vignettes: Object.create(null),
  waiters: new Set()
};

function makeOffscreenCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function bakeAtlasAssets(meta, img) {
  const frames = meta?.frames || {};
  for (const [key, f] of Object.entries(frames)) {
    const c = makeOffscreenCanvas(f.w, f.h);
    const cg = c.getContext("2d");
    cg.imageSmoothingEnabled = false;
    cg.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    VS_ATLAS.sprites[key] = c;

    if (key.startsWith("hero_") || key.startsWith("enemy_")) {
      const wc = makeOffscreenCanvas(f.w, f.h);
      const wg = wc.getContext("2d");
      wg.imageSmoothingEnabled = false;
      wg.drawImage(c, 0, 0);
      wg.globalCompositeOperation = "source-in";
      wg.fillStyle = "#ffffff";
      wg.fillRect(0, 0, f.w, f.h);
      VS_ATLAS.white[key] = wc;
    }
  }

  const bakeTile = (key, tint) => {
    const src = VS_ATLAS.sprites[key];
    if (!src) return;
    const tc = makeOffscreenCanvas(TILE, TILE);
    const tg = tc.getContext("2d");
    tg.imageSmoothingEnabled = false;
    tg.drawImage(src, 0, 0, TILE, TILE);
    if (tint) {
      tg.fillStyle = tint;
      tg.fillRect(0, 0, TILE, TILE);
    }
    VS_ATLAS.tiles[key] = tc;
  };
  for (let i = 0; i < 4; i++) bakeTile(`tile_forest_${i}`, "rgba(6, 12, 8, 0.44)");
  for (let i = 0; i < 3; i++) bakeTile(`tile_lib_${i}`, "rgba(18, 8, 16, 0.36)");
  for (let i = 0; i < 3; i++) bakeTile(`tile_shelf_${i}`, "rgba(12, 6, 20, 0.22)");
  for (let i = 0; i < 4; i++) bakeTile(`tile_blood_${i}`, "rgba(20, 4, 10, 0.42)");
}

function getVsVignette(modeId, frozen) {
  const vKey = `${modeId}_${frozen ? 1 : 0}`;
  if (VS_ATLAS.vignettes[vKey]) return VS_ATLAS.vignettes[vKey];
  const c = makeOffscreenCanvas(W, H);
  const vg = c.getContext("2d");
  const grad = vg.createRadialGradient(W / 2, H / 2, H * 0.24, W / 2, H / 2, W * 0.72);
  grad.addColorStop(0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(
    1,
    frozen
      ? "rgba(8, 51, 68, 0.45)"
      : modeId === "bloodmoon"
        ? "rgba(69, 10, 10, 0.48)"
        : "rgba(5, 3, 12, 0.56)"
  );
  vg.fillStyle = grad;
  vg.fillRect(0, 0, W, H);
  VS_ATLAS.vignettes[vKey] = c;
  return c;
}

function ensureVsAtlas(onReady) {
  if (VS_ATLAS.state === "ready") {
    if (onReady) queueMicrotask(onReady);
    return;
  }
  if (onReady) VS_ATLAS.waiters.add(onReady);
  if (VS_ATLAS.state === "loading") return;
  VS_ATLAS.state = "loading";

  const metaP = fetch("./assets/vampire/atlas.json?v=11.2").then((r) => {
    if (!r.ok) throw new Error(`atlas.json ${r.status}`);
    return r.json();
  });
  const imgP = new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("atlas.png load failed"));
    im.src = "./assets/vampire/atlas.png?v=11.2";
  });

  Promise.all([metaP, imgP])
    .then(([meta, img]) => {
      VS_ATLAS.meta = meta;
      VS_ATLAS.img = img;
      bakeAtlasAssets(meta, img);
      VS_ATLAS.state = "ready";
      for (const cb of VS_ATLAS.waiters) {
        try { cb(); } catch (_e) {}
      }
      VS_ATLAS.waiters.clear();
    })
    .catch(() => {
      VS_ATLAS.state = "error";
      VS_ATLAS.waiters.clear();
    });
}

function atlasIconHtml(key, fallback, sizePx = 18) {
  const f = VS_ATLAS.meta?.frames?.[key];
  if (VS_ATLAS.state === "ready" && f) {
    const cols = Math.max(2, VS_ATLAS.meta.cols || 10);
    const rows = Math.max(2, VS_ATLAS.meta.rows || 8);
    const col = f.x / (VS_ATLAS.meta.tileSize || 32);
    const row = f.y / (VS_ATLAS.meta.tileSize || 32);
    const px = ((col / (cols - 1)) * 100).toFixed(4);
    const py = ((row / (rows - 1)) * 100).toFixed(4);
    return `<span class="vs-px-ico" style="width:${sizePx}px;height:${sizePx}px;background-position:${px}% ${py}%" aria-hidden="true"></span>`;
  }
  return fallback;
}

// ===== WebAudio SFX & 8-bit Gothic Baroque BGM Sequencer =====
let vsAudioCtx = null;
function ensureAudio(sfxCtrl) {
  if (sfxCtrl && !sfxCtrl.isEnabled()) return null;
  if (!vsAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try { vsAudioCtx = new Ctor(); } catch (_e) { return null; }
  }
  if (vsAudioCtx.state === "suspended") vsAudioCtx.resume().catch(() => {});
  return vsAudioCtx;
}

function playVsTone(freq, dur = 0.06, type = "triangle", gainVal = 0.055, freqEnd = null, sfxCtrl = null) {
  const ctxA = ensureAudio(sfxCtrl);
  if (!ctxA) return;
  const t = ctxA.currentTime;
  const osc = ctxA.createOscillator();
  const gain = ctxA.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(gainVal, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(ctxA.destination);
  osc.start(t);
  osc.stop(t + dur + 0.01);
}

// Gothic minor Baroque arpeggio sequence (MIDI notes, 16-step bar @ 132 BPM)
const BGM_LEAD = [
  69, 72, 76, 72, 68, 72, 76, 72, 67, 71, 74, 71, 66, 69, 74, 69,
  65, 69, 72, 69, 64, 68, 71, 68, 69, 72, 76, 81, 79, 76, 72, 76
];
const BGM_BASS = [
  45, 0, 45, 45, 44, 0, 44, 44, 43, 0, 43, 43, 42, 0, 42, 42,
  41, 0, 41, 41, 40, 0, 40, 40, 45, 0, 45, 48, 47, 0, 43, 40
];
function midiHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// ===== Main Game Mount =====
function mountVampireVs(container, ctx) {
  const sprites = buildSpriteBank();
  let destroyed = false;
  let meta = loadMeta();
  let chosenCharId = "antonio";
  let chosenMapId = "forest";
  let startTab = "hero"; // "hero" | "vault"
  let bgmEnabled = localStorage.getItem("drama_vs_bgm_v1") !== "0";

  container.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "vs-wrap";

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "vs-canvas";
  canvas.tabIndex = 0;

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
        <div class="vs-lv-badge" id="vs-lv-badge">1级</div>
      </div>
      <div class="vs-stat-col">
        <span class="vs-combo-pill" id="vs-combo-pill" hidden>🔥 0 连斩</span>
        <span class="vs-stat-pill" id="vs-kill-pill">💀 0</span>
        <span class="vs-stat-pill gold" id="vs-gold-pill">🪙 0</span>
        <button type="button" class="vs-mini-btn" id="vs-btn-bgm" title="开关哥特背景音乐">${bgmEnabled ? "🎵" : "🔇"}</button>
        <button type="button" class="vs-mini-btn" id="vs-btn-pause" title="暂停与伤害统计 (P / Esc)">⏸</button>
      </div>
    </div>
  `;

  const waveBannerEl = document.createElement("div");
  waveBannerEl.className = "vs-wave-banner";
  waveBannerEl.hidden = true;

  const coopBanner = document.createElement("div");
  coopBanner.className = "vs-coop-banner";
  coopBanner.hidden = true;

  const modalLayer = document.createElement("div");
  modalLayer.className = "vs-modal-layer";

  const stickHint = document.createElement("div");
  stickHint.className = "vs-stick-ring";
  stickHint.hidden = true;

  wrap.append(canvas, hudTop, waveBannerEl, coopBanner, stickHint, modalLayer);
  container.appendChild(wrap);

  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  const xpFillEl = hudTop.querySelector("#vs-xp-fill");
  const wSlotsEl = hudTop.querySelector("#vs-weapon-slots");
  const pSlotsEl = hudTop.querySelector("#vs-passive-slots");
  const timerEl = hudTop.querySelector("#vs-timer");
  const lvBadgeEl = hudTop.querySelector("#vs-lv-badge");
  const comboPillEl = hudTop.querySelector("#vs-combo-pill");
  const killPillEl = hudTop.querySelector("#vs-kill-pill");
  const goldPillEl = hudTop.querySelector("#vs-gold-pill");
  const bgmBtnEl = hudTop.querySelector("#vs-btn-bgm");
  const pauseBtnEl = hudTop.querySelector("#vs-btn-pause");

  // ===== Simulation State =====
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
  let rerollsLeft = 2;
  let freezeTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let nextEnemyId = 1;
  let spawnAccum = 0;
  let nextBossIdx = 0;
  let nextSwarmIdx = 0;
  let eliteFirstSpawned = false;
  let comboKills = 0;
  let comboTimer = 0;
  let bannerTimer = 0;
  let lastXpChimeAt = 0;
  let gemCombo = 0;
  let lastSnapSentAt = 0;
  let lastInpSentAt = 0;
  let lastStatusSentAt = 0;

  let players = [];
  let enemies = [];
  let projectiles = [];
  let holyZones = []; // { owner, x, y, r, dmg, evo, life, tickCd }
  let pickups = [];
  let braziers = [];
  let slashedFx = [];
  let lightningFx = [];
  let particles = [];
  let floats = [];
  let netVfxQueue = [];
  let brokenTileKeys = new Set();
  let spawnedBrazierKeys = new Set();

  let prevEnemyHpMap = new Map();
  let remoteInp = { mx: 0, my: 0, dash: false, until: 0 };
  let activeLevelState = null;
  let activeChestTimer = null;
  let chestRevealTimers = [];
  let bgmTimer = null;
  let bgmStep = 0;
  let rafId = 0;
  let lastTs = performance.now();

  const keys = Object.create(null);
  let stickActive = false;
  let stickOrigin = { x: 0, y: 0 };
  let stickVec = { x: 0, y: 0 };

  function currentMapDef() {
    return MAPS.find((m) => m.id === chosenMapId) || MAPS[0];
  }

  // ===== BGM Controller =====
  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }
  function startBgm() {
    stopBgm();
    if (!bgmEnabled || !ctx.sfx.isEnabled()) return;
    bgmTimer = setInterval(() => {
      if (state !== "play" || ctx.isPaused?.() || !bgmEnabled || !ctx.sfx.isEnabled()) return;
      const idx = bgmStep % BGM_LEAD.length;
      const leadNote = BGM_LEAD[idx];
      const bassNote = BGM_BASS[idx];
      playVsTone(midiHz(leadNote), 0.11, "square", 0.022, null, ctx.sfx);
      if (bassNote > 0) {
        playVsTone(midiHz(bassNote), 0.13, "triangle", 0.032, null, ctx.sfx);
      }
      bgmStep++;
    }, 125); // 16th-note grid ~ 120 BPM
  }

  bgmBtnEl.onclick = () => {
    bgmBtnEl.blur();
    bgmEnabled = !bgmEnabled;
    localStorage.setItem("drama_vs_bgm_v1", bgmEnabled ? "1" : "0");
    bgmBtnEl.textContent = bgmEnabled ? "🎵" : "🔇";
    if (bgmEnabled && state === "play") startBgm();
    else stopBgm();
  };

  function showWaveBanner(txt) {
    waveBannerEl.textContent = txt;
    waveBannerEl.hidden = false;
    bannerTimer = 3.2;
  }

  // ===== Stat & Player Builders =====
  function createPlayerObj(slot, charId, nick = "") {
    const ch = CHARACTERS[charId] || CHARACTERS.antonio;
    const baseMaxHp = 115 + (ch.bonus.maxHp || 0) + (meta.upgrades.maxHp || 0) * 18;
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
      evos: {},
      damageDone: d,
      cooldowns: { whip: 0.35, wand: 0.45, knife: 0.3, garlic: 0.2, lightning: 0.9, axe: 0.6, cross: 0.7, water: 0.5, firewand: 0.8 },
      whipStep: 0
    };
  }

  function getPlayerStats(p) {
    const ch = CHARACTERS[p.charId] || CHARACTERS.antonio;
    const ps = p.passives || {};
    const mDef = currentMapDef();
    return {
      might: 1 + (ch.bonus.might || 0) + (meta.upgrades.might || 0) * 0.08 + (ps.bracer || 0) * 0.08 + (ps.spinach || 0) * 0.14 + (ps.duplicator ? (ps.duplicator - 1) * 0.1 : 0),
      cooldownMult: clamp(1 - (ch.bonus.cdBonus || 0) - (ps.empty_tome || 0) * 0.08, 0.32, 1),
      speed: 152 * (1 + (ch.bonus.speedMult || 0) + (meta.upgrades.speed || 0) * 0.06),
      area: 1 + (ch.bonus.areaMult || 0) + (ps.spellbinder || 0) * 0.12 + (ps.candelabrador || 0) * 0.15,
      projSpeed: 1 + (ps.bracer || 0) * 0.15,
      amount: (ch.bonus.amount || 0) + (ps.duplicator || 0),
      magnet: 70 + (meta.upgrades.magnet || 0) * 24 + (ps.attractorb || 0) * 36,
      regen: (ch.bonus.regen || 0) + (ps.pummarola || 0) * 0.9,
      critChance: 0.08 + (ps.clover || 0) * 0.08,
      luck: (ps.clover || 0) * 0.16,
      xpMult: 1 + (ch.bonus.xpMult || 0) + (mDef.xpBonus || 0),
      greed: 1 + (meta.upgrades.greed || 0) * 0.15 + (mDef.goldBonus || 0)
    };
  }

  function clearChestTimers() {
    if (activeChestTimer) { clearTimeout(activeChestTimer); activeChestTimer = null; }
    while (chestRevealTimers.length) clearTimeout(chestRevealTimers.pop());
  }

  // ===== Init / Reset Run =====
  function startNewRun(opts = {}) {
    isMp = !!opts.mp;
    myIdx = opts.myIdx ?? 0;
    if (opts.mapId && MAPS.some((m) => m.id === opts.mapId)) chosenMapId = opts.mapId;
    worldSeed = (opts.seed >>> 0) || (Date.now() & 0xfffffff);
    rng = mulberry32(worldSeed);
    simTime = 0;
    frame = 0;
    kills = 0;
    runGold = 0;
    level = 1;
    xp = 0;
    nextXp = 10;
    rerollsLeft = 2;
    freezeTimer = 0;
    shakeTime = 0;
    shakeMag = 0;
    nextEnemyId = 1;
    spawnAccum = 0;
    nextBossIdx = 0;
    nextSwarmIdx = 0;
    eliteFirstSpawned = false;
    comboKills = 0;
    comboTimer = 0;
    bannerTimer = 0;
    waveBannerEl.hidden = true;
    activeLevelState = null;
    clearChestTimers();

    enemies = [];
    projectiles = [];
    holyZones = [];
    pickups = [];
    braziers = [];
    slashedFx = [];
    lightningFx = [];
    particles = [];
    floats = [];
    netVfxQueue = [];
    brokenTileKeys.clear();
    spawnedBrazierKeys.clear();
    prevEnemyHpMap.clear();

    const pList = opts.players || [];
    if (isMp) {
      const p0Char = chosenCharId || "antonio";
      const altChars = Object.keys(CHARACTERS).filter((c) => c !== p0Char);
      players = [
        createPlayerObj(0, myIdx === 0 ? p0Char : altChars[0], pList[0]?.nick || "P1 房主"),
        createPlayerObj(1, myIdx === 1 ? p0Char : altChars[1] || altChars[0], pList[1]?.nick || "P2 好友")
      ];
      coopBanner.hidden = false;
    } else {
      players = [createPlayerObj(0, chosenCharId, "幸存者")];
      coopBanner.hidden = true;
    }

    if (!isMp || myIdx === 0) {
      for (let i = 0; i < 8; i++) {
        spawnEnemyNear(0, (i / 8) * Math.PI * 2, 220 + (i % 2) * 55);
      }
      spawnInitialBraziers();
    }

    state = "play";
    modalLayer.innerHTML = "";
    modalLayer.hidden = true;
    updateHud();
    canvas.focus({ preventScroll: true });
    const mDef = currentMapDef();
    ctx.setHint(`${mDef.icon}${mDef.name} · WASD/方向键走位 · 空格幻影冲刺 · 凑齐满级武器+对应被动开宝箱进化十大超武！`);
    ctx.setStatus(isMp ? `双人合作 · ${mDef.name} · 1级 · 击杀 0` : `${mDef.name} · 1级 · 击杀 0`);
    ctx.onScore(0, "vampire_vs");
    startBgm();
    if (isMp && myIdx === 0) sendHostSnapshot(true);
  }

  function spawnInitialBraziers() {
    const offsets = [[190, -120], [-210, 125], [270, 130], [-250, -135]];
    for (const [bx, by] of offsets) braziers.push({ id: `init_${bx}_${by}`, x: bx, y: by, hp: 1 });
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
        slot.innerHTML = `<span>${atlasIconHtml(entry.atlasKey, entry.icon, 17)}</span><small>${entry.evo ? "满" : entry.lv}</small>`;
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
    lvBadgeEl.textContent = `${level}级`;
    killPillEl.textContent = `💀 ${kills}`;
    goldPillEl.textContent = `🪙 ${runGold}`;
    if (comboKills >= 5 && comboTimer > 0) {
      comboPillEl.hidden = false;
      comboPillEl.textContent = `🔥 ${comboKills} 连斩`;
    } else {
      comboPillEl.hidden = true;
    }

    if (me) {
      const wItems = Object.entries(me.weapons || {}).map(([id, lv]) => {
        const def = WEAPONS[id];
        const evo = !!me.evos?.[id];
        return {
          icon: evo ? def.evoIcon : def.icon,
          atlasKey: `${evo ? "evo" : "wpn"}_${id}`,
          lv, evo,
          title: evo ? `${def.evoName}（已进化）` : `${def.name} ${lv}/${def.maxLv}级`
        };
      });
      const pItems = Object.entries(me.passives || {}).map(([id, lv]) => {
        const def = PASSIVES[id];
        return {
          icon: def.icon,
          atlasKey: PASSIVE_ATLAS_KEYS[id] || "",
          lv, evo: lv >= def.maxLv, title: `${def.name} ${lv}/${def.maxLv}级`
        };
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

  // ===== Tabbed Start Screen (Fits 800x520 cleanly without scrolling!) =====
  function renderStartModal() {
    state = "start";
    stopBgm();
    modalLayer.hidden = false;
    const totalKillsTxt = meta.bestKills ? ` · 最高击杀 ${meta.bestKills}` : "";

    const mapAtlasMap = { forest: "prop_tree_0", library: "tile_shelf_0", bloodmoon: "prop_fountain" };
    const mapBtns = MAPS.map((m) => {
      const active = m.id === chosenMapId ? " active" : "";
      return `
        <button type="button" class="vs-map-btn${active}" data-map="${m.id}">
          <div class="vs-map-top"><span>${atlasIconHtml(mapAtlasMap[m.id] || "", m.icon, 16)} <b>${m.name}</b></span><small>${m.tag}</small></div>
          <div class="vs-map-sub">${m.bonusDesc}</div>
        </button>
      `;
    }).join("");

    const charCards = Object.values(CHARACTERS).map((c) => {
      const active = c.id === chosenCharId ? " active" : "";
      const wDef = WEAPONS[c.weapon];
      return `
        <button type="button" class="vs-char-card compact${active}" data-char="${c.id}">
          <div class="vs-char-head">
            <span class="vs-char-icon">${atlasIconHtml(`hero_${c.id}`, c.icon, 26)}</span>
            <div><strong>${c.name}</strong><small>${c.title}</small></div>
          </div>
          <div class="vs-char-w">${atlasIconHtml(`wpn_${wDef.id}`, wDef.icon, 14)} ${wDef.name} → ${atlasIconHtml(`evo_${wDef.id}`, wDef.evoIcon, 14)} ${wDef.evoName}</div>
          <div class="vs-char-desc">${c.desc}</div>
        </button>
      `;
    }).join("");

    const metaAtlasMap = { might: "pas_spinach", maxHp: "pas_heart", magnet: "magnet", greed: "coin" };
    const metaCards = META_DEFS.map((m) => {
      const lv = meta.upgrades[m.id] || 0;
      const maxed = lv >= m.maxLv;
      const cost = m.costBase * (lv + 1);
      const canBuy = !maxed && meta.gold >= cost;
      return `
        <button type="button" class="vs-meta-btn${maxed ? " maxed" : ""}" data-meta="${m.id}" ${!canBuy && !maxed ? "disabled" : ""}>
          <span>${atlasIconHtml(metaAtlasMap[m.id] || "", m.icon, 16)} <b>${m.name}</b> (${lv}/${m.maxLv})</span>
          <small>${m.desc} · ${maxed ? "已满级" : `🪙 ${cost}`}</small>
        </button>
      `;
    }).join("");

    modalLayer.innerHTML = `
      <div class="vs-panel vs-start-panel">
        <div class="vs-panel-head">
          <div>
            <div class="vamp-badge">十武器超武进化 · 三大战场 · 哥特割草</div>
            <h3>🦇 吸血鬼幸存者</h3>
          </div>
          <div class="vs-tab-switch">
            <button type="button" class="vs-tab-btn ${startTab === "hero" ? "active" : ""}" data-tab="hero">⚔️ 角色与战场</button>
            <button type="button" class="vs-tab-btn ${startTab === "vault" ? "active" : ""}" data-tab="vault">🏛️ 圣殿强化 (🪙${meta.gold})</button>
          </div>
        </div>

        <div id="vs-pane-hero" ${startTab === "hero" ? "" : "hidden"}>
          <div class="vs-section-lbl" style="margin-bottom:4px">🗺️ 选择冒险战场</div>
          <div class="vs-map-row">${mapBtns}</div>
          <div class="vs-section-lbl" style="margin:6px 0 4px">🧙 选择幸存者角色 (6 位角色 · 10 套超武路线)</div>
          <div class="vs-char-grid cols-3">${charCards}</div>
        </div>

        <div id="vs-pane-vault" ${startTab === "vault" ? "" : "hidden"}>
          <div class="vs-section-head" style="margin-bottom:6px">
            <span class="vs-section-lbl">🪙 金库：<b>${meta.gold}</b>${totalKillsTxt}（永久属性死亡保留）</span>
            <button type="button" class="vs-refund-btn" id="vs-meta-refund">↺ 全额退还金币</button>
          </div>
          <div class="vs-meta-grid">${metaCards}</div>
        </div>

        <div class="vs-start-actions">
          <button type="button" class="vs-play-btn" id="vs-btn-begin">⚔️ 踏入「${currentMapDef().name}」（回车 / 点击开战）</button>
        </div>
      </div>
    `;

    modalLayer.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => {
        startTab = b.dataset.tab;
        renderStartModal();
      };
    });
    modalLayer.querySelectorAll("[data-map]").forEach((b) => {
      b.onclick = () => {
        chosenMapId = b.dataset.map;
        playVsTone(540, 0.05, "triangle", 0.06, 720, ctx.sfx);
        renderStartModal();
      };
    });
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
      startNewRun({ mp: false, mapId: chosenMapId, seed: Date.now() & 0xfffffff });
    };
  }

  // ===== Upgrade Choices, Reroll & Skip =====
  function buildUpgradeChoicesForPlayer(p) {
    const pool = [];
    const wKeys = Object.keys(p.weapons);
    const pKeys = Object.keys(p.passives);

    for (const def of Object.values(WEAPONS)) {
      const curLv = p.weapons[def.id] || 0;
      if ((curLv > 0 || wKeys.length < 6) && curLv < def.maxLv) {
        const nextLv = curLv + 1;
        const hasPair = !!p.passives[def.passiveReq];
        const pairPass = PASSIVES[def.passiveReq];
        pool.push({
          kind: "weapon", id: def.id, icon: def.icon, atlasKey: `wpn_${def.id}`, name: def.name, lv: nextLv,
          isNew: curLv === 0,
          evoHint: `搭配 ${pairPass.icon}${pairPass.name}${hasPair ? " ✓已持有" : ""}`,
          desc: curLv === 0 ? def.desc : `升级至 ${nextLv} 级：伤害提高、冷却缩短/投射物增加`,
          weight: curLv > 0 ? 3 : 2
        });
      }
    }

    for (const def of Object.values(PASSIVES)) {
      const curLv = p.passives[def.id] || 0;
      if ((curLv > 0 || pKeys.length < 6) && curLv < def.maxLv) {
        const nextLv = curLv + 1;
        const pairW = WEAPONS[def.forWeapon];
        const hasW = !!p.weapons[def.forWeapon];
        pool.push({
          kind: "passive", id: def.id, icon: def.icon, atlasKey: PASSIVE_ATLAS_KEYS[def.id] || "", name: def.name, lv: nextLv,
          isNew: curLv === 0,
          evoHint: `可进化 ${pairW.icon}${pairW.name}${hasW ? " ✓可凑对" : ""}`,
          desc: def.desc,
          weight: hasW ? 4 : 2
        });
      }
    }

    if (pool.length === 0) {
      return [
        { kind: "bonus_chicken", id: "bonus_chicken", icon: "🍗", atlasKey: "chicken", name: "香烤整鸡", lv: 1, isNew: false, evoHint: "满槽补给", desc: "立即回复 45 点生命值", weight: 1 },
        { kind: "bonus_gold", id: "bonus_gold", icon: "🪙", atlasKey: "coin", name: "血月钱袋", lv: 1, isNew: false, evoHint: "满槽赏金", desc: "立刻获得 +35 金币收入金库", weight: 1 }
      ];
    }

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
      runGold += 35;
    } else if (choice.kind === "skip") {
      p.hp = Math.min(p.maxHp, p.hp + 20);
      runGold += 8;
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
    if (isMp) ctx.net.sendAction({ type: "vs_lvl", lv: level, choices0, choices1 }, { reliable: true });
    renderLevelUpModal();
  }

  function renderLevelUpModal() {
    if (!activeLevelState) return;
    const myChoices = activeLevelState.choicesBySlot[myIdx] || activeLevelState.choicesBySlot[0] || [];
    if (activeLevelState.done[myIdx]) {
      modalLayer.hidden = false;
      modalLayer.innerHTML = `
        <div class="vs-panel vs-lvl-panel">
          <div class="vamp-badge">升级啦 · ${activeLevelState.lv}级</div>
          <h3>✅ 已选择强化，等待队友选卡 (${Math.ceil(activeLevelState.timer)}秒)</h3>
        </div>
      `;
      return;
    }

    const cardsHtml = myChoices.map((c, idx) => `
      <button type="button" class="vs-upg-card" data-upg-idx="${idx}">
        <div class="vs-upg-key">${idx + 1}</div>
        <div class="vs-upg-top">
          <span class="vs-upg-icon">${atlasIconHtml(c.atlasKey, c.icon, 26)}</span>
          <div>
            <strong>${escHtml(c.name)}</strong>
            <span class="vs-upg-tag ${c.isNew ? "new" : ""}">${c.isNew ? "新获得" : `${c.lv} 级`}</span>
          </div>
        </div>
        <div class="vs-upg-desc">${escHtml(c.desc)}</div>
        <div class="vs-upg-evo">${escHtml(c.evoHint)}</div>
      </button>
    `).join("");

    const toolsHtml = !isMp ? `
      <div class="vs-lvl-tools">
        <button type="button" class="vs-refund-btn" id="vs-btn-reroll" ${rerollsLeft <= 0 ? "disabled" : ""}>🎲 重抽卡组 (${rerollsLeft}) · R键</button>
        <button type="button" class="vs-refund-btn" id="vs-btn-skip-heal">🍗 跳过（回血+20 金币+8）</button>
      </div>
    ` : "";

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-lvl-panel">
        <div class="vamp-badge">🎉 升级啦 · 升至 ${activeLevelState.lv} 级</div>
        <h3>选择一项强化装备${isMp ? `（${Math.ceil(activeLevelState.timer)}秒 后自动选）` : "（按 1 / 2 / 3 快捷键或点击）"}</h3>
        <div class="vs-upg-list">${cardsHtml}</div>
        ${toolsHtml}
      </div>
    `;

    modalLayer.querySelectorAll("[data-upg-idx]").forEach((btn) => {
      btn.onclick = () => {
        btn.blur();
        pickLevelCard(Number(btn.dataset.upgIdx));
      };
    });
    const rerollBtn = modalLayer.querySelector("#vs-btn-reroll");
    if (rerollBtn) {
      rerollBtn.onclick = () => {
        rerollBtn.blur();
        rerollLevelCards();
      };
    }
    const skipBtn = modalLayer.querySelector("#vs-btn-skip-heal");
    if (skipBtn) {
      skipBtn.onclick = () => {
        skipBtn.blur();
        applyUpgradeChoice(players[0], { kind: "skip" });
        activeLevelState.done[0] = true;
        finishLevelUpHost();
      };
    }
  }

  function rerollLevelCards() {
    if (isMp || state !== "levelup" || !activeLevelState || rerollsLeft <= 0) return;
    rerollsLeft--;
    activeLevelState.choicesBySlot[0] = buildUpgradeChoicesForPlayer(players[0]);
    playVsTone(660, 0.08, "triangle", 0.08, 990, ctx.sfx);
    renderLevelUpModal();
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
    if (activeLevelState.done[0] && activeLevelState.done[1]) finishLevelUpHost();
    else renderLevelUpModal();
  }

  function finishLevelUpHost() {
    activeLevelState = null;
    state = "play";
    modalLayer.innerHTML = "";
    modalLayer.hidden = true;
    canvas.focus({ preventScroll: true });
    if (isMp) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
  }

  // ===== 1 / 3 / 5 Treasure Chest Slot-Machine + Evolution =====
  function resolveChestForPlayer(p, forcedCount = null) {
    const st = getPlayerStats(p);
    let itemCount = forcedCount;
    if (!itemCount) {
      const roll = Math.random() + st.luck * 0.45;
      itemCount = roll > 1.02 ? 5 : roll > 0.72 ? 3 : 1;
    }
    const rewards = [];
    for (let draw = 0; draw < itemCount; draw++) {
      let granted = false;
      // Check Weapon Evolution first
      for (const [wId, wLv] of Object.entries(p.weapons)) {
        const def = WEAPONS[wId];
        if (!p.evos[wId] && wLv >= def.maxLv && (p.passives[def.passiveReq] || 0) >= 1) {
          p.evos[wId] = true;
          rewards.push({ evo: true, icon: def.evoIcon, atlasKey: `evo_${wId}`, title: `✨ 超武进化：${def.evoName}`, desc: def.evoDesc });
          granted = true;
          break;
        }
      }
      if (!granted) {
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
            rewards.push({ evo: false, icon: def.icon, atlasKey: `wpn_${pick.id}`, title: `${def.name} → ${p.weapons[pick.id]}级`, desc: "宝箱强化装备等级 +1" });
          } else {
            p.passives[pick.id]++;
            const def = PASSIVES[pick.id];
            rewards.push({ evo: false, icon: def.icon, atlasKey: PASSIVE_ATLAS_KEYS[pick.id] || "", title: `${def.name} → ${p.passives[pick.id]}级`, desc: def.desc });
          }
          granted = true;
        }
      }
      if (!granted) {
        const gExtra = Math.round(18 * st.greed);
        runGold += gExtra;
        rewards.push({ evo: false, icon: "💰", atlasKey: "coin", title: `圣殿满级赏金 +${gExtra} 金币`, desc: "全装备已满级的额外回馈" });
      }
    }

    const bonusGold = Math.round((15 + itemCount * 10) * st.greed);
    runGold += bonusGold;
    p.hp = Math.min(p.maxHp, p.hp + 25);
    return { tier: itemCount, bonusGold, rewards };
  }

  function triggerChestHost(pickerSlot = 0, forcedCount = null) {
    const c0 = resolveChestForPlayer(players[0], forcedCount);
    const c1 = isMp && players[1] ? resolveChestForPlayer(players[1], forcedCount) : null;
    const myChest = pickerSlot === 1 && c1 ? c1 : c0;
    showChestModal(myChest, isMp ? 4.2 : null);
    if (isMp) ctx.net.sendAction({ type: "vs_chest", c0, c1 }, { reliable: true });
  }

  function showChestModal(chestData, autoCloseSec = null) {
    clearChestTimers();
    state = "chest";
    const { tier, bonusGold, rewards } = chestData;
    const hasEvo = rewards.some((r) => r.evo);

    // Classic ascending fanfare based on chest tier (1 / 3 / 5)
    const notes = tier >= 5
      ? [523, 587, 659, 784, 880, 987, 1046, 1318]
      : tier >= 3
        ? [523, 659, 784, 1046]
        : [587, 880];
    notes.forEach((f, idx) => {
      chestRevealTimers.push(setTimeout(() => playVsTone(f, 0.14, "triangle", 0.09, null, ctx.sfx), idx * 80));
    });

    const tierLabel = tier >= 5
      ? "🌟 五连超级黄金宝箱 · 光柱降临！"
      : tier >= 3
        ? "💜 三连耀光宝箱！"
        : (hasEvo ? "✨ 超武觉醒宝箱！" : "🎁 黄金宝箱开启！");

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-chest-panel tier-${tier}${hasEvo ? " is-evo" : ""}">
        ${tier >= 3 ? `<div class="vs-chest-rays"></div>` : ""}
        <div class="vamp-badge">${tierLabel}</div>
        <h3>${hasEvo ? "武器突破极限觉醒！" : `连续获得 ${rewards.length} 项战利品（含 +${bonusGold} 金币）`}</h3>
        <div class="vs-chest-list" id="vs-chest-items"></div>
        <button type="button" class="vs-play-btn" id="vs-btn-chest-ok">收下战利品 (空格 / 回车)</button>
      </div>
    `;

    const listEl = modalLayer.querySelector("#vs-chest-items");
    rewards.forEach((r, idx) => {
      const node = document.createElement("div");
      node.className = "vs-chest-item" + (r.evo ? " evo" : "") + " pending";
      node.innerHTML = `
        <span class="vs-chest-ic">${atlasIconHtml(r.atlasKey, r.icon, 24)}</span>
        <div><strong>${escHtml(r.title)}</strong><small>${escHtml(r.desc)}</small></div>
      `;
      listEl.appendChild(node);
      chestRevealTimers.push(setTimeout(() => {
        node.classList.remove("pending");
        node.classList.add("revealed");
      }, idx * 140 + 40));
    });

    const closeChest = () => {
      clearChestTimers();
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
    if (autoCloseSec) activeChestTimer = setTimeout(closeChest, autoCloseSec * 1000);
  }

  // ===== Pause & Game Over =====
  function togglePause() {
    if (isMp) return;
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
          <div class="vamp-badge">⏸ 游戏已暂停 · ${currentMapDef().name}</div>
          <h3>⚔️ 当前装备与伤害占比统计</h3>
          <div class="vs-dps-list">${dpsRows}</div>
          <div class="vs-start-actions">
            <button type="button" class="vs-play-btn" id="vs-btn-resume">▶ 继续割草 (Esc / P)</button>
            <button type="button" class="vs-refund-btn" id="vs-btn-quit">🏠 返回战备台</button>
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
    stopBgm();
    clearChestTimers();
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
        <div class="vamp-badge">${victory ? "🌅 黎明降临 · 通关胜利" : "💀 暗夜陨落 · 挑战结束"}</div>
        <h3>${victory ? "恭喜击退猩红死神，迎来黎明！" : "黑潮吞噬了最后的光芒"}</h3>
        <div class="vs-over-stats">
          <div><small>存活时间</small><b>${timeStr}</b></div>
          <div><small>总击杀</small><b>💀 ${kills}</b></div>
          <div><small>达到等级</small><b>${level} 级</b></div>
          <div><small>入库金币</small><b>🪙 +${runGold}</b></div>
        </div>
        <div class="vs-dps-list">${dpsRows}</div>
        <div class="vs-start-actions">
          <button type="button" class="vs-play-btn" id="vs-btn-retry">🔄 再战一局 / 圣殿强化</button>
        </div>
      </div>
    `;
    modalLayer.querySelector("#vs-btn-retry").onclick = () => renderStartModal();
  }

  // ===== Simulation Helpers =====
  function spawnEnemyNear(forcedTypeIdx = null, forcedAngle = null, forcedDist = null, elite = false) {
    const alivePlayers = players.filter((p) => p.alive);
    const anchor = alivePlayers[Math.floor(rng() * Math.max(1, alivePlayers.length))] || players[0] || { x: 0, y: 0 };
    const mDef = currentMapDef();
    const ang = forcedAngle !== null ? forcedAngle : rng() * Math.PI * 2;
    const dist = forcedDist !== null ? forcedDist : 415 + rng() * 95;
    let ex = anchor.x + Math.cos(ang) * dist;
    let ey = anchor.y + Math.sin(ang) * dist;
    if (mDef.boundedY) {
      // Library horizontal corridor: push side spawns left/right and clamp Y inside bookshelves
      if (Math.abs(Math.cos(ang)) < 0.35) {
        ex = anchor.x + (Math.random() < 0.5 ? -1 : 1) * (410 + rng() * 60);
      }
      ey = clamp(ey, -LIB_HALF_H + 16, LIB_HALF_H - 16);
    }

    let typeIdx = forcedTypeIdx;
    if (typeIdx === null) {
      const r = rng();
      if (simTime < 20) typeIdx = 0;
      else if (simTime < 50) typeIdx = r < 0.52 ? 0 : 1;
      else if (simTime < 90) typeIdx = r < 0.24 ? 0 : r < 0.62 ? 1 : 2;
      else if (simTime < 135) typeIdx = r < 0.18 ? 1 : r < 0.52 ? 2 : r < 0.82 ? 3 : 4;
      else typeIdx = r < 0.15 ? 2 : r < 0.45 ? 3 : r < 0.78 ? 4 : 5;
    }

    const def = ENEMY_TYPES[typeIdx] || ENEMY_TYPES[0];
    const waveScale = 1 + simTime / 88;
    const coOpScale = isMp ? 1.35 : 1;
    const isElite = !!elite || !!def.boss || (mDef.eliteMult > 1 && !def.boss && rng() < 0.03 * mDef.eliteMult);
    const hp = Math.round(def.hp * waveScale * coOpScale * (isElite && !def.boss ? 2.8 : 1));
    enemies.push({
      id: nextEnemyId++, t: typeIdx, x: ex, y: ey,
      r: isElite && !def.boss ? Math.round(def.r * 1.4) : def.r,
      hp, mhp: hp,
      spd: def.spd * (1 + Math.min(0.48, simTime / 380)),
      dmg: def.dmg, xp: def.xp * (isElite ? 3 : 1), score: def.score,
      elite: isElite, boss: !!def.boss, flash: 0, kbx: 0, kby: 0
    });
  }

  function spawnBurstParticles(x, y, col, count = 6) {
    if (particles.length > 140) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 90;
      particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, col, life: 0.28 + Math.random() * 0.18 });
    }
  }

  function damageEnemy(e, amount, ownerPlayer, weaponId, kbForce = 0, srcX = 0, srcY = 0, forceCrit = false) {
    const st = ownerPlayer ? getPlayerStats(ownerPlayer) : { critChance: 0.08 };
    const isCrit = forceCrit || Math.random() < (st.critChance + (ownerPlayer?.evos?.[weaponId] ? 0.18 : 0));
    const dmg = Math.max(1, Math.round(amount * (isCrit ? 1.9 : 1)));
    e.hp -= dmg;
    e.flash = 0.11;
    if (kbForce > 0) {
      const ang = Math.atan2(e.y - srcY, e.x - srcX);
      const resist = e.boss ? 0.15 : e.elite ? 0.42 : 1;
      e.kbx += Math.cos(ang) * kbForce * resist;
      e.kby += Math.sin(ang) * kbForce * resist;
    }
    if (ownerPlayer && weaponId) {
      ownerPlayer.damageDone[weaponId] = (ownerPlayer.damageDone[weaponId] || 0) + dmg;
    }
    if (floats.length < 75) {
      floats.push({
        x: e.x + (Math.random() - 0.5) * 10,
        y: e.y - e.r - 4,
        txt: isCrit ? `${dmg}!` : String(dmg),
        col: isCrit ? "#facc15" : "#f8fafc",
        life: 0.52,
        vy: -30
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
    comboKills++;
    comboTimer = 2.4;
    const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[0];
    spawnBurstParticles(e.x, e.y, def.col, e.boss ? 16 : 6);
    if (killerPlayer && killerPlayer.alive && weaponId === "garlic" && killerPlayer.evos?.garlic && Math.random() < 0.25) {
      killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + 2);
    }
    if (e.t === 8) {
      triggerGameOver(true);
      return;
    }
    if (e.elite) {
      pickups.push({ kind: "chest", x: e.x, y: e.y, val: 1, mag: false });
      shakeTime = 0.18;
      shakeMag = 5;
    } else if (pickups.length < 200) {
      const gKind = e.xp >= 12 ? "gem_r" : e.xp >= 5 ? "gem_g" : "gem_b";
      pickups.push({ kind: gKind, x: e.x, y: e.y, val: e.xp, mag: false });
      if (Math.random() < 0.05) pickups.push({ kind: "coin", x: e.x + 8, y: e.y + 4, val: 4, mag: false });
    }
    if (def.boss && e.elite) {
      floats.push({ x: e.x, y: e.y - 20, txt: "👑 首领击破!", col: "#fde047", life: 1.2, vy: -20 });
    }
  }

  // ===== All 10 Auto-Attacking Weapons =====
  function stepWeaponsForPlayer(p, dt) {
    if (!p.alive) return;
    const st = getPlayerStats(p);
    if (st.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + st.regen * dt);

    // 1. Whip / Bloody Tear
    if (p.weapons.whip) {
      const lv = p.weapons.whip;
      const evo = !!p.evos.whip;
      p.cooldowns.whip -= dt;
      if (p.cooldowns.whip <= 0) {
        p.cooldowns.whip = (evo ? 0.88 : Math.max(0.82, 1.32 - lv * 0.09)) * st.cooldownMult;
        const strikes = evo ? 2 : (lv >= 3 ? 2 : 1);
        const dirSign = p.fx >= 0 ? 1 : -1;
        const reach = (122 + lv * 11) * st.area * (evo ? 1.24 : 1);
        const thick = (36 + lv * 3) * st.area * (evo ? 1.25 : 1);
        const dmg = (22 + lv * 8) * st.might * (evo ? 1.8 : 1);
        for (let sIdx = 0; sIdx < strikes; sIdx++) {
          const sign = sIdx % 2 === 0 ? dirSign : -dirSign;
          const cx = p.x + sign * (reach * 0.52);
          const cy = p.y - sIdx * 10;
          slashedFx.push({ x: cx, y: cy, w: reach, h: thick, evo, life: 0.24, maxLife: 0.24, sign });
          if (isMp && netVfxQueue.length < 14) netVfxQueue.push([0, Math.round(cx), Math.round(cy), Math.round(reach), Math.round(thick), evo ? 1 : 0, sign]);
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.abs(e.x - cx) <= reach * 0.56 + e.r && Math.abs(e.y - cy) <= thick * 0.65 + e.r) {
              const died = damageEnemy(e, dmg, p, "whip", evo ? 155 : 120, p.x, p.y, evo);
              if (evo && Math.random() < 0.36) p.hp = Math.min(p.maxHp, p.hp + 2);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInBox(cx, cy, reach * 0.55, thick * 0.65);
        }
        playVsTone(evo ? 240 : 185, 0.08, "sawtooth", 0.04, 95, ctx.sfx);
      }
    }

    // 2. Magic Wand / Holy Wand
    if (p.weapons.wand) {
      const lv = p.weapons.wand;
      const evo = !!p.evos.wand;
      p.cooldowns.wand -= dt;
      if (p.cooldowns.wand <= 0 && enemies.length > 0) {
        p.cooldowns.wand = (evo ? 0.13 : Math.max(0.4, 1.0 - lv * 0.11)) * st.cooldownMult;
        const count = evo ? 1 : (1 + Math.floor(lv / 3) + st.amount);
        const sorted = [...enemies].filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < 460)
          .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
        for (let k = 0; k < Math.min(count, sorted.length); k++) {
          const tgt = sorted[k];
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          const spd = 350 * st.projSpeed * (evo ? 1.35 : 1);
          projectiles.push({
            kind: evo ? 1 : 0, owner: p.slot, wId: "wand",
            x: p.x, y: p.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            r: evo ? 8 : 6, dmg: (16 + lv * 6) * st.might * (evo ? 1.4 : 1),
            pierce: evo ? 3 : 1, hitIds: new Set(), life: 1.4
          });
        }
        if (sorted.length > 0) playVsTone(evo ? 960 : 720, 0.04, "sine", 0.03, 1180, ctx.sfx);
      }
    }

    // 3. Knife / Thousand Edge
    if (p.weapons.knife) {
      const lv = p.weapons.knife;
      const evo = !!p.evos.knife;
      p.cooldowns.knife -= dt;
      if (p.cooldowns.knife <= 0) {
        p.cooldowns.knife = (evo ? 0.09 : Math.max(0.3, 0.82 - lv * 0.09)) * st.cooldownMult;
        const count = evo ? 2 : (1 + Math.floor(lv / 2) + st.amount);
        const baseAng = Math.atan2(p.fy, p.fx);
        for (let i = 0; i < count; i++) {
          const spread = count > 1 ? ((i - (count - 1) / 2) * (evo ? 0.05 : 0.09)) : 0;
          const ang = baseAng + spread + (evo ? (Math.random() - 0.5) * 0.06 : 0);
          const spd = 470 * st.projSpeed * (evo ? 1.3 : 1);
          projectiles.push({
            kind: evo ? 3 : 2, owner: p.slot, wId: "knife",
            x: p.x + Math.cos(ang) * 10, y: p.y + Math.sin(ang) * 10,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            r: 5, dmg: (15 + lv * 5) * st.might * (evo ? 1.32 : 1),
            pierce: evo ? 3 : (lv >= 4 ? 2 : 1), hitIds: new Set(), life: 1.05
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
        p.cooldowns.garlic = evo ? 0.24 : 0.35;
        const radius = (64 + lv * 10) * st.area * (evo ? 1.36 : 1);
        const dmg = (9 + lv * 4) * st.might * (evo ? 2.1 : 1);
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.r) {
            const died = damageEnemy(e, dmg, p, "garlic", evo ? 75 : 54, p.x, p.y);
            if (died) enemies.splice(i, 1);
          }
        }
        breakBraziersInCircle(p.x, p.y, radius);
      }
    }

    // 5. King Bible / Unholy Vespers
    if (p.weapons.bible) {
      const lv = p.weapons.bible;
      const evo = !!p.evos.bible;
      const count = Math.min(8, (evo ? 4 : 1 + lv) + st.amount);
      const orbitR = (78 + lv * 4) * st.area * (evo ? 1.15 : 1);
      const spinSpd = evo ? 4.5 : 3.0 + lv * 0.22;
      const dmg = (16 + lv * 5) * st.might * (evo ? 1.65 : 1);
      if (frame % 7 === 0) {
        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = p.x + Math.cos(ang) * orbitR;
          const by = p.y + Math.sin(ang) * orbitR;
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - bx, e.y - by) <= 19 + e.r) {
              const died = damageEnemy(e, dmg, p, "bible", 92, p.x, p.y);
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
        p.cooldowns.lightning = (evo ? 1.3 : Math.max(1.5, 2.8 - lv * 0.22)) * st.cooldownMult;
        const strikes = (evo ? 4 : 1 + Math.ceil(lv * 0.6)) + st.amount;
        const inView = enemies.filter((e) => Math.abs(e.x - p.x) < W * 0.55 && Math.abs(e.y - p.y) < H * 0.56);
        const candidates = inView.length > 0 ? inView : enemies;
        const blastR = (50 + lv * 6) * st.area * (evo ? 1.38 : 1);
        const dmg = (32 + lv * 10) * st.might * (evo ? 1.65 : 1);
        for (let k = 0; k < Math.min(strikes, candidates.length); k++) {
          const tgt = candidates[Math.floor(Math.random() * candidates.length)];
          const tx = tgt.x, ty = tgt.y;
          lightningFx.push({ x: tx, y: ty, r: blastR, evo, life: 0.28, maxLife: 0.28 });
          if (isMp && netVfxQueue.length < 14) netVfxQueue.push([1, Math.round(tx), Math.round(ty), Math.round(blastR), evo ? 1 : 0]);
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - tx, e.y - ty) <= blastR + e.r) {
              const died = damageEnemy(e, dmg, p, "lightning", 55, tx, ty);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(tx, ty, blastR);
        }
        shakeTime = 0.08;
        shakeMag = 2.5;
        playVsTone(165, 0.11, "square", 0.045, 55, ctx.sfx);
      }
    }

    // 7. Axe / Death Spiral (kinds: 4 axe, 5 spiral scythe)
    if (p.weapons.axe) {
      const lv = p.weapons.axe;
      const evo = !!p.evos.axe;
      p.cooldowns.axe -= dt;
      if (p.cooldowns.axe <= 0) {
        p.cooldowns.axe = (evo ? 1.55 : Math.max(1.25, 2.2 - lv * 0.15)) * st.cooldownMult;
        if (evo) {
          const cnt = 8 + st.amount;
          for (let i = 0; i < cnt; i++) {
            const a = (Math.PI * 2 * i) / cnt + simTime * 0.4;
            const spd = 275 * st.projSpeed;
            projectiles.push({
              kind: 5, owner: p.slot, wId: "axe",
              x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              r: 14 * st.area, dmg: 52 * st.might, pierce: 99, hitIds: new Set(), life: 1.75
            });
          }
        } else {
          const cnt = 1 + Math.floor(lv / 2) + st.amount;
          for (let i = 0; i < cnt; i++) {
            const vx = (i % 2 === 0 ? 1 : -1) * (65 + Math.random() * 85) * st.projSpeed;
            const vy = -(290 + Math.random() * 60) * st.projSpeed;
            projectiles.push({
              kind: 4, owner: p.slot, wId: "axe", grav: 520,
              x: p.x, y: p.y - 8, vx, vy,
              r: 11 * st.area, dmg: (26 + lv * 8) * st.might, pierce: 3 + lv, hitIds: new Set(), life: 1.55
            });
          }
        }
        playVsTone(evo ? 320 : 230, 0.09, "sawtooth", 0.04, 140, ctx.sfx);
      }
    }

    // 8. Cross / Heaven Sword (kinds: 6 cross, 7 heaven sword)
    if (p.weapons.cross) {
      const lv = p.weapons.cross;
      const evo = !!p.evos.cross;
      p.cooldowns.cross -= dt;
      if (p.cooldowns.cross <= 0 && enemies.length > 0) {
        p.cooldowns.cross = (evo ? 0.95 : Math.max(1.05, 1.85 - lv * 0.13)) * st.cooldownMult;
        const cnt = (evo ? 2 : 1 + Math.floor(lv / 3)) + st.amount;
        const nearest = [...enemies].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        const baseA = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : 0;
        for (let i = 0; i < cnt; i++) {
          const a = baseA + (i - (cnt - 1) / 2) * 0.28;
          const spd = 290 * st.projSpeed * (evo ? 1.25 : 1);
          projectiles.push({
            kind: evo ? 7 : 6, owner: p.slot, wId: "cross", boomerang: true,
            bx: Math.cos(a) * -460, by: Math.sin(a) * -460,
            x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: (evo ? 15 : 10) * st.area, dmg: (22 + lv * 8) * st.might * (evo ? 1.9 : 1),
            crit: evo, pierce: 99, hitIds: new Set(), life: 2.05
          });
        }
        playVsTone(evo ? 920 : 680, 0.07, "triangle", 0.04, 520, ctx.sfx);
      }
    }

    // 9. Santa Water / La Borra (creates holyZones)
    if (p.weapons.water) {
      const lv = p.weapons.water;
      const evo = !!p.evos.water;
      p.cooldowns.water -= dt;
      if (p.cooldowns.water <= 0) {
        p.cooldowns.water = (evo ? 1.35 : Math.max(1.6, 2.7 - lv * 0.18)) * st.cooldownMult;
        const cnt = (evo ? 3 : 1 + Math.floor(lv / 2)) + st.amount;
        for (let i = 0; i < cnt; i++) {
          const a = rng() * Math.PI * 2;
          const dist = 65 + rng() * 115;
          if (holyZones.length < 18) {
            holyZones.push({
              owner: p.slot,
              x: p.x + Math.cos(a) * dist,
              y: p.y + Math.sin(a) * dist,
              r: (42 + lv * 6) * st.area * (evo ? 1.45 : 1),
              dmg: (10 + lv * 4) * st.might * (evo ? 1.7 : 1),
              evo,
              life: evo ? 3.8 : 2.6,
              tickCd: 0
            });
          }
        }
        playVsTone(evo ? 480 : 390, 0.07, "sine", 0.035, 290, ctx.sfx);
      }
    }

    // 10. Fire Wand / Hellfire (kinds: 8 fireball, 9 meteor)
    if (p.weapons.firewand) {
      const lv = p.weapons.firewand;
      const evo = !!p.evos.firewand;
      p.cooldowns.firewand -= dt;
      if (p.cooldowns.firewand <= 0 && enemies.length > 0) {
        p.cooldowns.firewand = (evo ? 1.2 : Math.max(1.35, 2.2 - lv * 0.14)) * st.cooldownMult;
        const cnt = (evo ? 3 : 2 + Math.floor(lv / 2)) + st.amount;
        const tgt = enemies[Math.floor(Math.random() * enemies.length)];
        const baseA = Math.atan2(tgt.y - p.y, tgt.x - p.x);
        for (let i = 0; i < cnt; i++) {
          const a = baseA + (i - (cnt - 1) / 2) * 0.17;
          const spd = 255 * st.projSpeed * (evo ? 1.18 : 1);
          projectiles.push({
            kind: evo ? 9 : 8, owner: p.slot, wId: "firewand",
            x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: (evo ? 14 : 9) * st.area, dmg: (28 + lv * 10) * st.might * (evo ? 1.85 : 1),
            pierce: evo ? 99 : 2, hitIds: new Set(), life: 1.85
          });
        }
        playVsTone(evo ? 140 : 210, 0.11, "sawtooth", 0.045, 70, ctx.sfx);
      }
    }
  }

  function breakBrazier(b) {
    const roll = Math.random();
    let kind = "coin", val = 7;
    if (roll < 0.2) { kind = "chicken"; val = 30; }
    else if (roll < 0.29) { kind = "magnet"; val = 1; }
    else if (roll < 0.36) { kind = "freeze"; val = 6; }
    else if (roll < 0.42) { kind = "rosary"; val = 1; }
    pickups.push({ kind, x: b.x, y: b.y, val, mag: false });
    spawnBurstParticles(b.x, b.y, "#fb923c", 6);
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
    if (stickActive) { mx = stickVec.x; my = stickVec.y; }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    return { mx, my };
  }

  // ===== Step Host Simulation =====
  function stepHost(dt) {
    simTime += dt;
    frame++;
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboKills = 0;
    }
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) waveBannerEl.hidden = true;
    }

    const mDef = currentMapDef();
    const localInp = getLocalInputVec();
    const moveSingle = (p, inp) => {
      if (!p || !p.alive) return;
      const st = getPlayerStats(p);
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);

      if (inp.dash && p.dashCd <= 0) {
        const dx = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.mx : p.fx;
        const dy = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.my : p.fy;
        const dl = Math.hypot(dx, dy) || 1;
        p.dashLeft = 0.16; p.dashCd = 2.8;
        p.invuln = Math.max(p.invuln, 0.28);
        p.dashVx = (dx / dl) * 530; p.dashVy = (dy / dl) * 530;
        spawnBurstParticles(p.x, p.y, "#38bdf8", 5);
        playVsTone(420, 0.09, "triangle", 0.06, 980, ctx.sfx);
      }

      if (p.dashLeft > 0) {
        p.dashLeft = Math.max(0, p.dashLeft - dt);
        p.x += p.dashVx * dt; p.y += p.dashVy * dt;
      } else if (Math.hypot(inp.mx, inp.my) > 0.05) {
        p.x += inp.mx * st.speed * dt; p.y += inp.my * st.speed * dt;
        const l = Math.hypot(inp.mx, inp.my) || 1;
        p.fx = inp.mx / l; p.fy = inp.my / l;
      }
      if (mDef.boundedY) p.y = clamp(p.y, -LIB_HALF_H + 18, LIB_HALF_H - 18);
    };

    const dashPressed = !!(keys.Space || keys[" "]);
    moveSingle(players[0], { ...localInp, dash: dashPressed });
    if (isMp && players[1]) {
      const inp1 = remoteInp.until > performance.now() ? remoteInp : { mx: 0, my: 0, dash: false };
      moveSingle(players[1], inp1);
      remoteInp.dash = false;
    }

    // Co-op Ally Revive
    if (isMp && players[0] && players[1]) {
      for (const [aliveIdx, deadIdx] of [[0, 1], [1, 0]]) {
        const savior = players[aliveIdx], fallen = players[deadIdx];
        if (savior.alive && !fallen.alive) {
          if (Math.hypot(savior.x - fallen.x, savior.y - fallen.y) < 76) {
            fallen.reviveProg += dt;
            if (fallen.reviveProg >= 2.5) {
              fallen.alive = true; fallen.reviveProg = 0;
              fallen.hp = Math.round(fallen.maxHp * 0.6); fallen.invuln = 2.2;
              floats.push({ x: fallen.x, y: fallen.y - 24, txt: "✨ 队友复活!", col: "#4ade80", life: 1.2, vy: -24 });
              playVsTone(780, 0.16, "triangle", 0.09, 1320, ctx.sfx);
            }
          } else {
            fallen.reviveProg = Math.max(0, fallen.reviveProg - dt * 0.6);
          }
        }
      }
    }

    // Procedural Braziers
    const camAnchor = players[0];
    if (camAnchor && braziers.length < 14 && frame % 28 === 0) {
      const ang = rng() * Math.PI * 2;
      const dist = 420 + rng() * 140;
      const bx = Math.round((camAnchor.x + Math.cos(ang) * dist) / 48) * 48;
      let by = Math.round((camAnchor.y + Math.sin(ang) * dist) / 48) * 48;
      if (mDef.boundedY) by = clamp(by, -LIB_HALF_H + 24, LIB_HALF_H - 24);
      const key = `${bx}_${by}`;
      if (!brokenTileKeys.has(key) && !spawnedBrazierKeys.has(key)) {
        spawnedBrazierKeys.add(key);
        braziers.push({ id: key, x: bx, y: by, hp: 1 });
      }
    }

    // Wave Spawning + Horde Events + Bosses (higher density up to 160 mobs!)
    const spawnPerSec = (2.1 + simTime * 0.055) * (mDef.eliteMult > 1 ? 1.15 : 1);
    spawnAccum += spawnPerSec * dt;
    while (spawnAccum >= 1 && enemies.length < 160) {
      spawnAccum -= 1;
      spawnEnemyNear();
    }

    // Signature Horde Events (Bats Sweep / 360° Skeleton Ring)
    const swarmTimes = [25, 65, 115, 175];
    if (nextSwarmIdx < swarmTimes.length && simTime >= swarmTimes[nextSwarmIdx]) {
      const modeBat = nextSwarmIdx % 2 === 0;
      if (modeBat) {
        showWaveBanner("🦇 警告：暗夜血蝠群从两侧合围突袭！");
        for (let k = 0; k < 16 && enemies.length < 175; k++) {
          spawnEnemyNear(0, (k < 8 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.45, 420 + (k % 8) * 18);
        }
      } else {
        showWaveBanner("💀 警告：亡灵骷髅 360° 包围阵型降临！");
        for (let k = 0; k < 20 && enemies.length < 175; k++) {
          spawnEnemyNear(1, (Math.PI * 2 * k) / 20, 390);
        }
      }
      nextSwarmIdx++;
    }

    if (!eliteFirstSpawned && (simTime >= 35 || kills >= 32)) {
      eliteFirstSpawned = true;
      spawnEnemyNear(6, null, 340, true);
      showWaveBanner("👑 精英首领「巨翼蝙蝠王」来袭 · 击杀必掉黄金宝箱！");
    }
    const bossSchedule = [90, 150, 210, 270];
    if (nextBossIdx < bossSchedule.length && simTime >= bossSchedule[nextBossIdx]) {
      const bossType = nextBossIdx === 3 ? 8 : nextBossIdx >= 1 ? 7 : 6;
      spawnEnemyNear(bossType, null, 360, true);
      showWaveBanner(`👑 首领「${ENEMY_TYPES[bossType].name}」降临战场！`);
      nextBossIdx++;
    }

    for (const p of players) stepWeaponsForPlayer(p, dt);

    // Step Holy Water / La Borra Ground Zones
    for (let zi = holyZones.length - 1; zi >= 0; zi--) {
      const z = holyZones[zi];
      z.life -= dt;
      if (z.life <= 0) { holyZones.splice(zi, 1); continue; }
      const owner = players[z.owner] || players[0];
      if (z.evo && owner && owner.alive) {
        // La Borra slowly drifts back toward owner!
        const dx = owner.x - z.x, dy = owner.y - z.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 24) { z.x += (dx / d) * 62 * dt; z.y += (dy / d) * 62 * dt; }
      }
      z.tickCd -= dt;
      if (z.tickCd <= 0) {
        z.tickCd = 0.28;
        for (let ei = enemies.length - 1; ei >= 0; ei--) {
          const e = enemies[ei];
          if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + e.r) {
            const died = damageEnemy(e, z.dmg, owner, "water", 10, z.x, z.y);
            if (died) enemies.splice(ei, 1);
          }
        }
        breakBraziersInCircle(z.x, z.y, z.r);
      }
    }

    // Move Projectiles (including gravity Axe & boomerang Cross)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      if (pr.grav) pr.vy += pr.grav * dt;
      if (pr.boomerang) {
        pr.vx += pr.bx * dt;
        pr.vy += pr.by * dt;
      }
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
          const died = damageEnemy(e, pr.dmg, owner, pr.wId, 70, pr.x, pr.y, !!pr.crit);
          if (died) enemies.splice(ei, 1);
          pr.pierce--;
          if (pr.pierce <= 0) { projectiles.splice(i, 1); removed = true; break; }
        }
      }
      if (!removed) breakBraziersInCircle(pr.x, pr.y, pr.r + 6);
    }

    // Move Enemies + Soft Separation + Player Contact
    const alivePs = players.filter((p) => p.alive);
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (Math.abs(e.kbx) > 1 || Math.abs(e.kby) > 1) {
        e.x += e.kbx * dt; e.y += e.kby * dt;
        e.kbx *= Math.pow(0.05, dt); e.kby *= Math.pow(0.05, dt);
      }
      if (freezeTimer <= 0 && alivePs.length > 0) {
        let target = alivePs[0], bestD = Math.hypot(target.x - e.x, target.y - e.y);
        for (let pi = 1; pi < alivePs.length; pi++) {
          const d2 = Math.hypot(alivePs[pi].x - e.x, alivePs[pi].y - e.y);
          if (d2 < bestD) { bestD = d2; target = alivePs[pi]; }
        }
        const d = bestD || 1;
        e.x += ((target.x - e.x) / d) * e.spd * dt;
        e.y += ((target.y - e.y) / d) * e.spd * dt;
        if (mDef.boundedY) e.y = clamp(e.y, -LIB_HALF_H + 14, LIB_HALF_H - 14);
        if (!e.boss && d > 900) { enemies.splice(i, 1); continue; }
      }
      for (const p of alivePs) {
        if (p.invuln <= 0 && Math.hypot(p.x - e.x, p.y - e.y) <= e.r + 10) {
          p.hp = Math.max(0, p.hp - e.dmg);
          p.invuln = 0.24; p.hurtFlash = 0.18;
          shakeTime = 0.09; shakeMag = 3;
          playVsTone(140, 0.08, "sawtooth", 0.055, 75, ctx.sfx);
          if (p.hp <= 0) {
            p.alive = false; p.reviveProg = 0;
            floats.push({ x: p.x, y: p.y - 18, txt: "🪦 倒下!", col: "#ef4444", life: 1.4, vy: -20 });
            if (players.every((pl) => !pl.alive)) { triggerGameOver(false); return; }
          }
        }
      }
    }

    const len = enemies.length;
    for (let i = 0; i < len; i++) {
      const a = enemies[i];
      for (let j = i + 1; j < Math.min(len, i + 9); j++) {
        const b = enemies[j];
        const dx = a.x - b.x, dy = a.y - b.y, dist = Math.hypot(dx, dy), minD = a.r + b.r;
        if (dist > 0.1 && dist < minD) {
          const push = (minD - dist) * 0.34;
          a.x += (dx / dist) * push; a.y += (dy / dist) * push;
          b.x -= (dx / dist) * push; b.y -= (dy / dist) * push;
        }
      }
    }

    // Pickups & Magnet Vacuum
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      let nearest = null, nearD = 99999;
      for (const p of alivePs) {
        const d = Math.hypot(p.x - pk.x, p.y - pk.y);
        if (d < nearD) { nearD = d; nearest = p; }
      }
      if (!nearest) continue;
      const st = getPlayerStats(nearest);
      const isGem = pk.kind.startsWith("gem") || pk.kind === "coin";
      if ((isGem && nearD < st.magnet) || pk.mag) {
        pk.mag = true;
        const dx = nearest.x - pk.x, dy = nearest.y - pk.y, d = Math.hypot(dx, dy) || 1;
        pk.x += (dx / d) * 410 * dt; pk.y += (dy / d) * 410 * dt;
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
          for (const other of pickups) if (other.kind.startsWith("gem") || other.kind === "coin") other.mag = true;
          floats.push({ x: nearest.x, y: nearest.y - 20, txt: "🧲 全图吸星!", col: "#38bdf8", life: 1.1, vy: -22 });
          playVsTone(740, 0.14, "triangle", 0.07, 1480, ctx.sfx);
        } else if (pk.kind === "freeze") {
          freezeTimer = 6.0;
          floats.push({ x: nearest.x, y: nearest.y - 20, txt: "⏱️ 寒冰时停 6s!", col: "#67e8f9", life: 1.1, vy: -22 });
          playVsTone(880, 0.14, "sine", 0.06, 440, ctx.sfx);
        } else if (pk.kind === "rosary") {
          let cleared = 0;
          for (let ei = enemies.length - 1; ei >= 0; ei--) {
            if (!enemies[ei].boss) { killEnemy(enemies.splice(ei, 1)[0], nearest, null); cleared++; }
          }
          shakeTime = 0.25; shakeMag = 6;
          floats.push({ x: nearest.x, y: nearest.y - 22, txt: `📿 圣光清屏 (${cleared})`, col: "#fef08a", life: 1.2, vy: -20 });
          playVsTone(1046, 0.22, "triangle", 0.09, 523, ctx.sfx);
        } else if (pk.kind === "chest") {
          triggerChestHost(nearest.slot);
          return;
        }
      }
    }

    decayVfx(dt);

    const totalScore = kills * 10 + Math.floor(simTime) * 5;
    const nowMs = performance.now();
    if (nowMs - lastStatusSentAt > 300) {
      lastStatusSentAt = nowMs;
      ctx.onScore(totalScore, "vampire_vs");
      ctx.setStatus(`${isMp ? "双人合作 · " : ""}${mDef.name} · ${level}级 · ❤${Math.ceil((players[myIdx] || players[0]).hp)} · 💀${kills}`);
      if (isMp) ctx.reportPkState?.({ score: totalScore, statusText: `${level}级 · ${kills}杀` });
    }
    updateHud();

    if (isMp && nowMs - lastSnapSentAt >= 54) {
      lastSnapSentAt = nowMs;
      sendHostSnapshot(false);
    }
  }

  function decayVfx(dt) {
    for (let i = slashedFx.length - 1; i >= 0; i--) { slashedFx[i].life -= dt; if (slashedFx[i].life <= 0) slashedFx.splice(i, 1); }
    for (let i = lightningFx.length - 1; i >= 0; i--) { lightningFx[i].life -= dt; if (lightningFx[i].life <= 0) lightningFx.splice(i, 1); }
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; floats[i].y += floats[i].vy * dt; if (floats[i].life <= 0) floats.splice(i, 1); }
  }

  // ===== Network Sync =====
  function encodeInvMap(map) { return Object.entries(map || {}).map(([k, v]) => `${k}:${v}`).join(","); }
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
    const nearPickups = pickups.slice(0, 52).map((pk) => [PICKUP_KINDS.indexOf(pk.kind), Math.round(pk.x), Math.round(pk.y), pk.val]);
    const nearProj = projectiles.slice(0, 42).map((pr) => [pr.kind, Math.round(pr.x), Math.round(pr.y), Math.round(pr.vx), Math.round(pr.vy), Math.round(pr.r)]);
    const nearZones = holyZones.slice(0, 12).map((z) => [Math.round(z.x), Math.round(z.y), Math.round(z.r), z.evo ? 1 : 0]);
    const nearBraz = braziers.slice(0, 14).map((b) => [Math.round(b.x), Math.round(b.y)]);
    const fxOut = netVfxQueue.length ? netVfxQueue : undefined;
    netVfxQueue = [];

    ctx.net.sendAction({
      type: "vs_snap",
      m: currentMapDef().idx,
      t: Number(simTime.toFixed(1)),
      lv: level, xp, nxp: nextXp, k: kills, g: runGold, ck: comboKills,
      frz: freezeTimer > 0 ? Number(freezeTimer.toFixed(1)) : 0,
      ps: players.map((p) => [
        p.charId, Math.round(p.x), Math.round(p.y), Number(p.fx.toFixed(2)), Number(p.fy.toFixed(2)),
        Math.round(p.hp), Math.round(p.maxHp), p.alive ? 1 : 0, Number(p.reviveProg.toFixed(1)),
        encodeInvMap(p.weapons), encodeInvMap(p.passives), encodeInvMap(p.evos)
      ]),
      en: nearEnemies, pk: nearPickups, pr: nearProj, hz: nearZones, bz: nearBraz,
      ...(fxOut ? { fx: fxOut } : {})
    }, { reliable: force });
  }

  function stepGuest(dt) {
    frame++;
    simTime += dt;
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    comboTimer = Math.max(0, comboTimer - dt);

    const now = performance.now();
    const inp = getLocalInputVec();
    const dash = !!(keys.Space || keys[" "]);
    if (now - lastInpSentAt >= 45 || dash) {
      lastInpSentAt = now;
      ctx.net.sendAction({ type: "vs_inp", mx: Number(inp.mx.toFixed(2)), my: Number(inp.my.toFixed(2)), dash }, { reliable: dash });
    }

    const me = players[myIdx];
    const mDef = currentMapDef();
    if (me && me.alive && state === "play" && Math.hypot(inp.mx, inp.my) > 0.05) {
      const spd = getPlayerStats(me).speed;
      me.x += inp.mx * spd * dt * 0.55;
      me.y += inp.my * spd * dt * 0.55;
      if (mDef.boundedY) me.y = clamp(me.y, -LIB_HALF_H + 18, LIB_HALF_H - 18);
      me.fx = inp.mx; me.fy = inp.my;
    }
    for (const pr of projectiles) { pr.x += pr.vx * dt; pr.y += pr.vy * dt; }
    decayVfx(dt);
    if (activeLevelState && state === "levelup") activeLevelState.timer = Math.max(0, activeLevelState.timer - dt);
    updateHud();
  }

  // ===== Canvas Arena Renderer =====
  function renderArena() {
    g.imageSmoothingEnabled = false;
    const useAtlas = VS_ATLAS.state === "ready";
    const mDef = currentMapDef();
    g.fillStyle = mDef.bg;
    g.fillRect(0, 0, W, H);

    const anchor = players[myIdx] || players[0] || { x: 0, y: 0 };
    const shakeX = shakeTime > 0 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
    const shakeY = shakeTime > 0 ? (Math.random() - 0.5) * shakeMag * 2 : 0;
    const camX = Math.round(anchor.x - W / 2 + shakeX);
    const camY = Math.round(anchor.y - H / 2 + shakeY);
    const toSX = (wx) => Math.floor(wx - camX);
    const toSY = (wy) => Math.floor(wy - camY);
    const animIdx = Math.floor(frame / 10) % 2;

    // 1. Map-Specific Gothic Tiled Ground & Library Bookshelves
    const startTX = Math.floor(camX / TILE) - 1, endTX = Math.ceil((camX + W) / TILE) + 1;
    const startTY = Math.floor(camY / TILE) - 1, endTY = Math.ceil((camY + H) / TILE) + 1;

    for (let ty = startTY; ty <= endTY; ty++) {
      for (let tx = startTX; tx <= endTX; tx++) {
        const sx = toSX(tx * TILE), sy = toSY(ty * TILE);
        const hv = hash2d(tx, ty, worldSeed);
        if (mDef.id === "library" && Math.abs(ty * TILE) > LIB_HALF_H - 20) {
          if (useAtlas && VS_ATLAS.tiles.tile_shelf_0) {
            const sIdx = Math.abs(tx * 3 + ty) % 3;
            g.drawImage(VS_ATLAS.tiles[`tile_shelf_${sIdx}`] || VS_ATLAS.tiles.tile_shelf_0, sx, sy);
          } else {
            g.fillStyle = "#2b160d";
            g.fillRect(sx, sy, TILE, TILE);
            g.fillStyle = "#452315";
            g.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 6);
            const colors = ["#b91c1c", "#1d4ed8", "#15803d", "#d97706", "#7e22ce"];
            for (let b = 0; b < 4; b++) {
              g.fillStyle = colors[(tx * 3 + ty + b) & 3];
              g.fillRect(sx + 5 + b * 10, sy + 7, 7, 16);
              g.fillStyle = colors[(tx + ty * 2 + b + 1) % 5];
              g.fillRect(sx + 5 + b * 10, sy + 27, 7, 15);
            }
          }
          continue;
        }

        if (mDef.id === "library") {
          const isCarpet = Math.abs(ty * TILE) < 60;
          if (useAtlas && VS_ATLAS.tiles.tile_lib_0) {
            const lIdx = hv < 0.34 ? 0 : hv < 0.72 ? 1 : 2;
            g.drawImage(VS_ATLAS.tiles[`tile_lib_${lIdx}`], sx, sy);
            if (isCarpet) {
              g.fillStyle = (tx + ty) % 2 === 0 ? "rgba(127, 29, 29, 0.44)" : "rgba(153, 27, 27, 0.44)";
              g.fillRect(sx, sy, TILE, TILE);
              g.fillStyle = "rgba(250, 204, 21, 0.28)";
              g.fillRect(sx, sy + (ty * TILE < 0 ? 0 : TILE - 3), TILE, 3);
            } else if (hv > 0.94 && VS_ATLAS.sprites.prop_books) {
              g.drawImage(VS_ATLAS.sprites.prop_books, sx + 10, sy + 10, 28, 28);
            }
          } else if (isCarpet) {
            g.fillStyle = (tx + ty) % 2 === 0 ? "#4c1120" : "#5b1527";
            g.fillRect(sx, sy, TILE, TILE);
            g.fillStyle = "rgba(250, 204, 21, 0.25)";
            g.fillRect(sx, sy + (ty * TILE < 0 ? 0 : TILE - 3), TILE, 3);
          } else {
            g.fillStyle = hv < 0.25 ? mDef.tileA : hv < 0.72 ? mDef.tileB : mDef.tileC;
            g.fillRect(sx, sy, TILE - 1, TILE - 1);
            g.fillStyle = "rgba(0,0,0,0.26)";
            g.fillRect(sx, sy + TILE - 1, TILE, 1);
            g.fillRect(sx + TILE - 1, sy, 1, TILE);
          }
        } else if (mDef.id === "forest") {
          if (useAtlas && VS_ATLAS.tiles.tile_forest_0) {
            const fIdx = hv < 0.30 ? 0 : hv < 0.65 ? 1 : hv < 0.88 ? 2 : 3;
            g.drawImage(VS_ATLAS.tiles[`tile_forest_${fIdx}`], sx, sy);
            if (hv > 0.945 && VS_ATLAS.sprites.prop_tree_0) {
              g.drawImage(VS_ATLAS.sprites[hv > 0.972 ? "prop_tree_1" : "prop_tree_0"], sx + 6, sy + 6, 36, 36);
            } else if (hv < 0.03 && VS_ATLAS.sprites.prop_grave) {
              g.drawImage(VS_ATLAS.sprites.prop_grave, sx + 9, sy + 9, 30, 30);
            }
          } else {
            g.fillStyle = hv < 0.25 ? mDef.tileA : hv < 0.72 ? mDef.tileB : mDef.tileC;
            g.fillRect(sx, sy, TILE - 1, TILE - 1);
            g.fillStyle = "rgba(0,0,0,0.26)";
            g.fillRect(sx, sy + TILE - 1, TILE, 1);
            g.fillRect(sx + TILE - 1, sy, 1, TILE);
            if (hv > 0.89) {
              g.fillStyle = "#2d4a34";
              g.fillRect(sx + 10, sy + 14, 10, 5);
              g.fillRect(sx + 26, sy + 28, 8, 5);
            } else if (hv < 0.08) {
              g.fillStyle = "#166534";
              g.fillRect(sx + 16, sy + 22, 4, 7);
              g.fillRect(sx + 21, sy + 19, 4, 9);
            }
          }
        } else {
          if (useAtlas && VS_ATLAS.tiles.tile_blood_0) {
            const bIdx = hv < 0.30 ? 0 : hv < 0.65 ? 1 : hv < 0.88 ? 2 : 3;
            g.drawImage(VS_ATLAS.tiles[`tile_blood_${bIdx}`], sx, sy);
            if (hv > 0.965 && VS_ATLAS.sprites.prop_fountain) {
              g.drawImage(VS_ATLAS.sprites.prop_fountain, sx + 6, sy + 6, 36, 36);
            }
          } else {
            g.fillStyle = hv < 0.25 ? mDef.tileA : hv < 0.72 ? mDef.tileB : mDef.tileC;
            g.fillRect(sx, sy, TILE - 1, TILE - 1);
            g.fillStyle = "rgba(0,0,0,0.26)";
            g.fillRect(sx, sy + TILE - 1, TILE, 1);
            g.fillRect(sx + TILE - 1, sy, 1, TILE);
            if (hv > 0.88) {
              g.fillStyle = "#450a0a";
              g.fillRect(sx + 14, sy + 14, 16, 16);
              g.fillStyle = "#2a1420";
              g.fillRect(sx + 18, sy + 18, 8, 8);
            }
          }
        }
      }
    }

    // 2. Garlic Aura & Santa Water / La Borra Pools
    for (const z of holyZones) {
      const sx = toSX(z.x), sy = toSY(z.y);
      if (sx < -z.r - 20 || sx > W + z.r + 20) continue;
      const pulse = 0.92 + Math.sin(frame * 0.16 + z.x) * 0.08;
      g.save();
      g.beginPath();
      g.arc(sx, sy, z.r * pulse, 0, Math.PI * 2);
      g.fillStyle = z.evo ? "rgba(56, 189, 248, 0.24)" : "rgba(59, 130, 246, 0.20)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = z.evo ? "rgba(125, 211, 252, 0.72)" : "rgba(96, 165, 250, 0.55)";
      g.stroke();
      const wSp = useAtlas ? VS_ATLAS.sprites[z.evo ? "evo_water" : "wpn_water"] : null;
      if (wSp) {
        g.globalAlpha = 0.72;
        const ox = Math.sin(frame * 0.14 + z.y) * (z.r * 0.36);
        const oy = Math.cos(frame * 0.14 + z.x) * (z.r * 0.28);
        g.drawImage(wSp, sx + ox - 7, sy + oy - 7, 14, 14);
        g.drawImage(wSp, sx - ox - 7, sy - oy - 7, 14, 14);
      } else {
        g.fillStyle = z.evo ? "#bae6fd" : "#93c5fd";
        g.fillRect(sx - 6 + Math.sin(frame * 0.2 + z.y) * 8, sy - 4, 4, 4);
        g.fillRect(sx + 5, sy + 4 + Math.cos(frame * 0.2 + z.x) * 6, 4, 4);
      }
      g.restore();
    }

    for (const p of players) {
      if (!p.alive || !p.weapons.garlic) continue;
      const st = getPlayerStats(p), lv = p.weapons.garlic, evo = !!p.evos.garlic;
      const radius = (64 + lv * 10) * st.area * (evo ? 1.36 : 1);
      const px = toSX(p.x), py = toSY(p.y);
      g.save();
      g.beginPath();
      g.arc(px, py, radius, 0, Math.PI * 2);
      g.fillStyle = evo ? "rgba(147, 51, 234, 0.18)" : "rgba(253, 224, 71, 0.09)";
      g.fill();
      g.lineWidth = evo ? 2.5 : 1.5;
      g.strokeStyle = evo ? "rgba(192, 132, 252, 0.6)" : "rgba(250, 204, 21, 0.38)";
      g.stroke();
      g.restore();
    }

    // 3. Braziers
    for (const b of braziers) {
      const sx = toSX(b.x), sy = toSY(b.y);
      if (sx < -34 || sx > W + 34 || sy < -34 || sy > H + 34) continue;
      if (useAtlas && VS_ATLAS.sprites.brazier_0) {
        const bf = (Math.floor(frame / 8) + Math.abs(Math.floor(b.x))) & 1;
        g.fillStyle = "rgba(249, 115, 22, 0.16)";
        g.beginPath();
        g.arc(sx, sy - 3, 18, 0, Math.PI * 2);
        g.fill();
        g.drawImage(VS_ATLAS.sprites[`brazier_${bf}`], sx - 17, sy - 19, 34, 34);
      } else {
        g.fillStyle = "#44403c"; g.fillRect(sx - 6, sy - 2, 12, 14);
        g.fillStyle = "#78716c"; g.fillRect(sx - 8, sy - 6, 16, 5);
        const flick = Math.sin(frame * 0.25 + b.x) * 2;
        g.fillStyle = "#f97316"; g.fillRect(sx - 5, sy - 14 + flick * 0.4, 10, 8);
        g.fillStyle = "#fde047"; g.fillRect(sx - 2, sy - 12 + flick * 0.5, 4, 6);
      }
    }

    // 4. Pickups
    for (const pk of pickups) {
      const sx = toSX(pk.x), sy = toSY(pk.y);
      if (sx < -26 || sx > W + 26 || sy < -26 || sy > H + 26) continue;
      const pkSp = useAtlas ? VS_ATLAS.sprites[pk.kind] : null;
      if (pkSp) {
        if (pk.kind === "chest") {
          const bob = Math.round(Math.sin(frame * 0.14) * 2);
          g.fillStyle = "rgba(250, 204, 21, 0.32)";
          g.beginPath(); g.arc(sx, sy + 2, 20, 0, Math.PI * 2); g.fill();
          g.drawImage(pkSp, sx - 15, sy - 15 + bob, 30, 30);
        } else if (pk.kind.startsWith("gem")) {
          g.drawImage(pkSp, sx - 8, sy - 8, 16, 16);
        } else if (pk.kind === "coin") {
          g.drawImage(pkSp, sx - 10, sy - 10, 20, 20);
        } else if (pk.kind === "rosary") {
          g.drawImage(pkSp, sx - 12, sy - 12, 24, 24);
        } else {
          g.drawImage(pkSp, sx - 11, sy - 11, 22, 22);
        }
      } else if (pk.kind === "chest") {
        const sp = sprites.chest;
        const bob = Math.round(Math.sin(frame * 0.14) * 2);
        g.fillStyle = "rgba(250, 204, 21, 0.3)";
        g.beginPath(); g.arc(sx, sy + 2, 19, 0, Math.PI * 2); g.fill();
        g.drawImage(sp, sx - Math.floor(sp.width / 2), sy - Math.floor(sp.height / 2) + bob);
      } else if (pk.kind.startsWith("gem")) {
        g.fillStyle = pk.kind === "gem_r" ? "#f43f5e" : pk.kind === "gem_g" ? "#22c55e" : "#38bdf8";
        g.fillRect(sx - 4, sy - 5, 8, 10);
        g.fillStyle = "#f8fafc"; g.fillRect(sx - 2, sy - 3, 2, 3);
      } else if (pk.kind === "coin") {
        g.fillStyle = "#facc15"; g.fillRect(sx - 4, sy - 4, 8, 8);
        g.fillStyle = "#fef08a"; g.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (pk.kind === "chicken") {
        g.fillStyle = "#d97706"; g.fillRect(sx - 6, sy - 4, 10, 8);
        g.fillStyle = "#fef3c7"; g.fillRect(sx + 3, sy - 2, 5, 4);
      } else if (pk.kind === "magnet") {
        g.fillStyle = "#ef4444"; g.fillRect(sx - 6, sy - 5, 12, 10);
        g.fillStyle = "#94a3b8"; g.fillRect(sx - 6, sy + 2, 4, 4); g.fillRect(sx + 2, sy + 2, 4, 4);
      } else if (pk.kind === "freeze") {
        g.fillStyle = "#67e8f9"; g.fillRect(sx - 5, sy - 5, 10, 10);
        g.fillStyle = "#ffffff"; g.fillRect(sx - 1, sy - 4, 2, 5);
      } else if (pk.kind === "rosary") {
        g.fillStyle = "#fde047"; g.fillRect(sx - 2, sy - 7, 4, 14); g.fillRect(sx - 6, sy - 3, 12, 4);
      }
    }

    // 5. Death Burst Particles
    for (const pt of particles) {
      const sx = toSX(pt.x), sy = toSY(pt.y);
      g.globalAlpha = clamp(pt.life * 2.5, 0, 1);
      g.fillStyle = pt.col;
      g.fillRect(sx - 2, sy - 2, 4, 4);
    }
    g.globalAlpha = 1;

    // 6. Enemies (Atlas Gothic Sprites + Silhouette Hit Flash / Fallback)
    const targetP = players[myIdx] || players[0];
    for (const e of enemies) {
      const sx = toSX(e.x), sy = toSY(e.y);
      if (sx < -48 || sx > W + 48 || sy < -48 || sy > H + 48) continue;
      const eSp = useAtlas ? VS_ATLAS.sprites[`enemy_${e.t}`] : null;
      if (eSp) {
        const sz = e.boss ? clamp(Math.round(e.r * 2.1), 46, 52) : e.elite ? 38 : clamp(Math.round(e.r * 2.7), 30, 34);
        const half = Math.floor(sz / 2);
        const flip = targetP && targetP.x < e.x;
        const phase = simTime * (e.t === 0 || e.t === 6 ? 9.5 : 7) + e.id * 1.37;
        const hop = Math.abs(Math.sin(phase)) * (e.t === 0 || e.t === 6 ? 3.2 : 1.8);
        const tilt = Math.sin(phase) * 0.08;

        if (e.boss || e.elite) {
          const pulse = 1 + Math.sin(simTime * 5 + e.id) * 0.08;
          g.save();
          g.beginPath();
          g.arc(sx, sy, (half + 4) * pulse, 0, Math.PI * 2);
          g.strokeStyle = e.boss ? "rgba(239, 68, 68, 0.72)" : "rgba(245, 158, 11, 0.65)";
          g.lineWidth = e.boss ? 2.5 : 1.8;
          g.stroke();
          g.restore();
        }

        g.fillStyle = "rgba(0,0,0,0.45)";
        g.fillRect(sx - Math.floor(sz * 0.34), sy + Math.floor(sz * 0.36), Math.floor(sz * 0.68), 4);

        const drawImg = e.flash > 0 ? (VS_ATLAS.white[`enemy_${e.t}`] || eSp) : eSp;
        g.save();
        g.translate(sx, sy - hop);
        if (tilt) g.rotate(tilt);
        if (flip) g.scale(-1, 1);
        g.drawImage(drawImg, -half, -half, sz, sz);
        g.restore();

        if (freezeTimer > 0 && e.flash <= 0) {
          g.save();
          g.beginPath();
          g.arc(sx, sy - hop, half + 1, 0, Math.PI * 2);
          g.fillStyle = "rgba(103, 232, 249, 0.22)";
          g.fill();
          g.lineWidth = 1.6;
          g.strokeStyle = "rgba(103, 232, 249, 0.78)";
          g.stroke();
          g.restore();
        }

        if (e.elite || e.hp < e.mhp) {
          const bw = e.boss ? 44 : 24;
          g.fillStyle = "#09090b"; g.fillRect(sx - bw / 2, sy - half - 7, bw, 4);
          g.fillStyle = e.boss ? "#fde047" : "#ef4444";
          g.fillRect(sx - bw / 2, sy - half - 7, Math.max(1, (e.hp / e.mhp) * bw), 4);
        }
      } else {
        const eFrame = (animIdx + (e.id & 1)) & 1;
        const sp = sprites[`enemy_${e.t}_${eFrame}`] || sprites.enemy_0_0;
        const dw = sp.width, dh = sp.height;
        g.fillStyle = "rgba(0,0,0,0.45)";
        g.fillRect(sx - Math.floor(e.r * 0.7), sy + Math.floor(dh * 0.35), Math.floor(e.r * 1.4), 4);
        if (e.flash > 0) {
          g.fillStyle = "#ffffff";
          g.fillRect(sx - Math.floor(dw / 2), sy - Math.floor(dh / 2), dw, dh);
        } else {
          g.drawImage(sp, sx - Math.floor(dw / 2), sy - Math.floor(dh / 2));
          if (freezeTimer > 0) {
            g.fillStyle = "rgba(103, 232, 249, 0.34)";
            g.fillRect(sx - Math.floor(dw / 2), sy - Math.floor(dh / 2), dw, dh);
          }
        }
        if (e.elite || e.hp < e.mhp) {
          const bw = e.boss ? 44 : 22;
          g.fillStyle = "#09090b"; g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, bw, 4);
          g.fillStyle = e.boss ? "#fde047" : "#ef4444";
          g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, Math.max(1, (e.hp / e.mhp) * bw), 4);
        }
      }
    }

    // 7. Players + Orbiting King Bibles w/ Trails
    for (const p of players) {
      const sx = toSX(p.x), sy = toSY(p.y);
      if (!p.alive) {
        if (useAtlas && VS_ATLAS.sprites.tombstone) {
          g.drawImage(VS_ATLAS.sprites.tombstone, sx - 16, sy - 16, 32, 32);
        } else {
          g.fillStyle = "#64748b"; g.fillRect(sx - 10, sy - 14, 20, 24);
          g.fillStyle = "#94a3b8"; g.fillRect(sx - 2, sy - 10, 4, 14); g.fillRect(sx - 6, sy - 6, 12, 4);
        }
        if (isMp) { g.fillStyle = "#4ade80"; g.fillRect(sx - 14, sy + 16, (p.reviveProg / 2.5) * 28, 4); }
        continue;
      }

      if (p.weapons.bible) {
        const lv = p.weapons.bible, evo = !!p.evos.bible, st = getPlayerStats(p);
        const count = Math.min(8, (evo ? 4 : 1 + lv) + st.amount);
        const orbitR = (78 + lv * 4) * st.area * (evo ? 1.15 : 1);
        const spinSpd = evo ? 4.5 : 3.0 + lv * 0.22;
        const bSp = useAtlas ? VS_ATLAS.sprites[evo ? "evo_bible" : "wpn_bible"] : null;
        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = toSX(p.x + Math.cos(ang) * orbitR), by = toSY(p.y + Math.sin(ang) * orbitR);
          const tx = toSX(p.x + Math.cos(ang - 0.16) * orbitR), ty = toSY(p.y + Math.sin(ang - 0.16) * orbitR);
          if (bSp) {
            g.save();
            g.globalAlpha = 0.28;
            g.drawImage(bSp, tx - 11, ty - 11, 22, 22);
            g.globalAlpha = 1;
            g.drawImage(bSp, bx - 11, by - 11, 22, 22);
            g.restore();
          } else {
            g.fillStyle = evo ? "rgba(220, 38, 38, 0.3)" : "rgba(59, 130, 246, 0.28)";
            g.fillRect(tx - 5, ty - 7, 10, 14);
            g.fillStyle = evo ? "#dc2626" : "#3b82f6"; g.fillRect(bx - 7, by - 9, 14, 18);
            g.fillStyle = "#fef08a"; g.fillRect(bx - 4, by - 5, 8, 10);
          }
        }
      }

      const moved = p._lx !== undefined && (Math.abs(p.x - p._lx) > 0.05 || Math.abs(p.y - p._ly) > 0.05);
      p._lx = p.x; p._ly = p.y;
      const hSp = useAtlas ? VS_ATLAS.sprites[`hero_${p.charId}`] : null;
      g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(sx - 11, sy + 11, 22, 5);
      g.save();
      if (p.invuln > 0 && Math.floor(frame / 3) % 2 === 0) g.globalAlpha = 0.65;
      if (hSp) {
        const walkHop = moved ? Math.abs(Math.sin(simTime * 11 + p.slot)) * 2.5 : Math.sin(simTime * 3.5 + p.slot) * 0.6;
        const walkTilt = moved ? Math.sin(simTime * 11 + p.slot) * 0.07 : 0;
        g.translate(sx, sy - walkHop);
        if (walkTilt) g.rotate(walkTilt);
        if (p.fx < 0) g.scale(-1, 1);
        g.drawImage(hSp, -17, -17, 34, 34);
      } else {
        const sp = sprites[`hero_${p.charId}_${animIdx}`] || sprites.hero_antonio_0;
        if (p.fx < 0) { g.translate(sx, sy); g.scale(-1, 1); g.drawImage(sp, -Math.floor(sp.width / 2), -Math.floor(sp.height / 2)); }
        else g.drawImage(sp, sx - Math.floor(sp.width / 2), sy - Math.floor(sp.height / 2));
      }
      g.restore();

      if (p.hurtFlash > 0) {
        g.fillStyle = "rgba(239, 68, 68, 0.36)";
        g.beginPath(); g.arc(sx, sy, 15, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#09090b"; g.fillRect(sx - 16, sy + 16, 32, 4);
      g.fillStyle = p.slot === myIdx ? "#22c55e" : "#38bdf8";
      g.fillRect(sx - 16, sy + 16, clamp((p.hp / Math.max(1, p.maxHp)) * 32, 0, 32), 4);
      if (isMp) {
        g.font = "bold 10px monospace"; g.textAlign = "center";
        g.fillStyle = p.slot === 0 ? "#fde047" : "#38bdf8";
        g.fillText(p.slot === 0 ? "P1" : "P2", sx, sy - 20);
        g.textAlign = "left";
      }
    }

    // 8. Projectiles (10 distinct pixel silhouettes / fallback)
    for (const pr of projectiles) {
      const sx = toSX(pr.x), sy = toSY(pr.y);
      if (sx < -34 || sx > W + 34 || sy < -34 || sy > H + 34) continue;
      if (pr.kind === 0 || pr.kind === 1) {
        const wSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 1 ? "evo_wand" : "fx_orb"] : null;
        if (wSp) {
          const sz = pr.kind === 1 ? 24 : 20;
          g.fillStyle = pr.kind === 1 ? "rgba(250, 204, 21, 0.28)" : "rgba(56, 189, 248, 0.28)";
          g.beginPath(); g.arc(sx, sy, sz * 0.56, 0, Math.PI * 2); g.fill();
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.2 + pr.x * 0.04);
          g.drawImage(wSp, -sz / 2, -sz / 2, sz, sz);
          g.restore();
        } else {
          g.fillStyle = pr.kind === 1 ? "#facc15" : "#38bdf8";
          g.beginPath(); g.arc(sx, sy, pr.r, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#fff"; g.fillRect(sx - 2, sy - 2, 4, 4);
        }
      } else if (pr.kind === 2 || pr.kind === 3) {
        const kSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 3 ? "evo_knife" : "wpn_knife"] : null;
        const ang = Math.atan2(pr.vy, pr.vx);
        if (kSp) {
          g.save(); g.translate(sx, sy); g.rotate(ang + Math.PI * 0.25);
          g.drawImage(kSp, -11, -11, 22, 22);
          g.restore();
        } else {
          g.save(); g.translate(sx, sy); g.rotate(ang);
          g.fillStyle = pr.kind === 3 ? "#34d399" : "#e2e8f0"; g.fillRect(-8, -2, 14, 4);
          g.fillStyle = "#f59e0b"; g.fillRect(-10, -3, 3, 6);
          g.restore();
        }
      } else if (pr.kind === 4 || pr.kind === 5) {
        const aSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 5 ? "evo_axe" : "wpn_axe"] : null;
        if (aSp) {
          const sz = pr.kind === 5 ? 34 : 28;
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.28 + pr.x * 0.05);
          g.drawImage(aSp, -sz / 2, -sz / 2, sz, sz);
          g.restore();
        } else {
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.28 + pr.x * 0.05);
          g.fillStyle = "#78350f"; g.fillRect(-2, -10, 4, 20);
          g.fillStyle = pr.kind === 5 ? "#a855f7" : "#e2e8f0";
          g.beginPath(); g.arc(4, -4, pr.kind === 5 ? 11 : 7, -Math.PI * 0.6, Math.PI * 0.6); g.fill();
          g.restore();
        }
      } else if (pr.kind === 6 || pr.kind === 7) {
        const cSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 7 ? "evo_cross" : "wpn_cross"] : null;
        if (cSp) {
          const sz = pr.kind === 7 ? 32 : 26;
          g.fillStyle = pr.kind === 7 ? "rgba(250, 204, 21, 0.24)" : "rgba(56, 189, 248, 0.2)";
          g.beginPath(); g.arc(sx, sy, sz * 0.56, 0, Math.PI * 2); g.fill();
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.34);
          g.drawImage(cSp, -sz / 2, -sz / 2, sz, sz);
          g.restore();
        } else {
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.34);
          g.fillStyle = pr.kind === 7 ? "#fde047" : "#38bdf8";
          g.fillRect(-3, -pr.r, 6, pr.r * 2);
          g.fillRect(-pr.r * 0.75, -3, pr.r * 1.5, 6);
          g.fillStyle = "#ffffff"; g.fillRect(-2, -2, 4, 4);
          g.restore();
        }
      } else if (pr.kind === 8 || pr.kind === 9) {
        const fSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 9 ? "fx_flame" : "wpn_firewand"] : null;
        if (fSp) {
          const sz = pr.kind === 9 ? 32 : 26;
          g.fillStyle = pr.kind === 9 ? "rgba(239, 68, 68, 0.32)" : "rgba(249, 115, 22, 0.28)";
          g.beginPath(); g.arc(sx, sy, sz * 0.58, 0, Math.PI * 2); g.fill();
          g.save(); g.translate(sx, sy); g.rotate(Math.atan2(pr.vy, pr.vx) + Math.PI * 0.25);
          g.drawImage(fSp, -sz / 2, -sz / 2, sz, sz);
          g.restore();
        } else {
          g.fillStyle = pr.kind === 9 ? "rgba(239, 68, 68, 0.36)" : "rgba(249, 115, 22, 0.35)";
          g.beginPath(); g.arc(sx, sy, pr.r * 1.35, 0, Math.PI * 2); g.fill();
          g.fillStyle = pr.kind === 9 ? "#ef4444" : "#f97316";
          g.beginPath(); g.arc(sx, sy, pr.r, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#fef08a";
          g.beginPath(); g.arc(sx, sy, pr.r * 0.45, 0, Math.PI * 2); g.fill();
        }
      }
    }

    // 9. Whip Crescent Slash & Branching Sky Lightning VFX
    for (const sl of slashedFx) {
      const alpha = clamp(sl.life / sl.maxLife, 0, 1);
      const sx = toSX(sl.x), sy = toSY(sl.y);
      g.save();
      g.globalAlpha = alpha;
      g.strokeStyle = sl.evo ? "#f43f5e" : "#f8fafc";
      g.lineWidth = Math.max(6, sl.h * 0.32);
      g.beginPath();
      g.ellipse(sx, sy, sl.w * 0.52, sl.h * 0.48, 0, sl.sign > 0 ? -0.6 : Math.PI - 0.6, sl.sign > 0 ? 0.6 : Math.PI + 0.6);
      g.stroke();
      g.strokeStyle = "#fde047";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(sx - sl.w * 0.48, sy); g.lineTo(sx + sl.w * 0.48, sy);
      g.stroke();
      g.restore();
    }

    for (const lb of lightningFx) {
      const alpha = clamp(lb.life / lb.maxLife, 0, 1);
      const sx = toSX(lb.x), sy = toSY(lb.y);
      g.save();
      g.strokeStyle = lb.evo ? `rgba(192, 132, 252, ${alpha})` : `rgba(250, 204, 21, ${alpha})`;
      g.lineWidth = lb.evo ? 4 : 3;
      g.beginPath();
      g.moveTo(sx + 10, 0); g.lineTo(sx - 12, sy * 0.35); g.lineTo(sx + 8, sy * 0.68); g.lineTo(sx, sy);
      g.stroke();
      g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(sx - 12, sy * 0.35); g.lineTo(sx - 28, sy * 0.58); g.stroke();
      g.fillStyle = lb.evo ? `rgba(192, 132, 252, ${0.3 * alpha})` : `rgba(250, 204, 21, ${0.26 * alpha})`;
      g.beginPath(); g.arc(sx, sy, lb.r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = lb.evo ? `rgba(216, 180, 254, ${0.75 * alpha})` : `rgba(254, 240, 138, ${0.7 * alpha})`;
      g.stroke();
      g.restore();
    }

    // 10. Floating Damage Numbers
    g.font = "bold 12px monospace"; g.textAlign = "center";
    for (const fl of floats) {
      const sx = toSX(fl.x), sy = toSY(fl.y);
      g.globalAlpha = clamp(fl.life * 2, 0, 1);
      g.fillStyle = "#000"; g.fillText(fl.txt, sx + 1, sy + 1);
      g.fillStyle = fl.col; g.fillText(fl.txt, sx, sy);
    }
    g.globalAlpha = 1; g.textAlign = "left";

    // 11. Off-screen Edge Indicators
    const markers = [];
    for (const pk of pickups) if (pk.kind === "chest") markers.push({ x: pk.x, y: pk.y, icon: "🎁", col: "#facc15" });
    for (const e of enemies) if (e.boss) markers.push({ x: e.x, y: e.y, icon: "👑", col: "#ef4444" });
    if (isMp) {
      const ally = players[myIdx === 0 ? 1 : 0];
      if (ally && !ally.alive) markers.push({ x: ally.x, y: ally.y, icon: "🪦", col: "#4ade80" });
    }
    for (const mk of markers) {
      const sx = toSX(mk.x), sy = toSY(mk.y);
      if (sx < 14 || sx > W - 14 || sy < 50 || sy > H - 14) {
        const ix = clamp(sx, 20, W - 20), iy = clamp(sy, 56, H - 20);
        g.fillStyle = mk.col; g.beginPath(); g.arc(ix, iy, 12, 0, Math.PI * 2); g.fill();
        g.font = "13px sans-serif"; g.textAlign = "center"; g.fillText(mk.icon, ix, iy + 5); g.textAlign = "left";
      }
    }

    // 12. Cached Map Atmosphere Vignette
    g.drawImage(getVsVignette(mDef.id, freezeTimer > 0), 0, 0);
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
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    keys[e.code] = true; keys[e.key] = true;

    if (state === "start" && e.key === "Enter") {
      startNewRun({ mp: false, mapId: chosenMapId, seed: Date.now() & 0xfffffff });
      return;
    }
    if (state === "levelup") {
      if (e.key === "1" || e.code === "Digit1") pickLevelCard(0);
      else if (e.key === "2" || e.code === "Digit2") pickLevelCard(1);
      else if (e.key === "3" || e.code === "Digit3") pickLevelCard(2);
      else if (!isMp && (e.key === "r" || e.key === "R" || e.code === "KeyR")) rerollLevelCards();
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
  const onKeyUp = (e) => { keys[e.code] = false; keys[e.key] = false; };
  const onBlur = () => { for (const k of Object.keys(keys)) delete keys[k]; stickActive = false; stickHint.hidden = true; };

  const updateStickPos = (cx, cy) => {
    const dx = cx - stickOrigin.x, dy = cy - stickOrigin.y, dist = Math.hypot(dx, dy);
    if (dist < 4) { stickVec.x = 0; stickVec.y = 0; }
    else { const mag = Math.min(1, dist / 42); stickVec.x = (dx / dist) * mag; stickVec.y = (dy / dist) * mag; }
  };
  const onPointerDown = (e) => {
    if (state !== "play" || ctx.isPaused?.()) return;
    canvas.focus({ preventScroll: true });
    stickActive = true; stickOrigin = { x: e.clientX, y: e.clientY }; stickVec = { x: 0, y: 0 };
    const rect = wrap.getBoundingClientRect();
    stickHint.style.left = `${e.clientX - rect.left}px`; stickHint.style.top = `${e.clientY - rect.top}px`;
    stickHint.hidden = false;
  };
  const onPointerMove = (e) => { if (stickActive) updateStickPos(e.clientX, e.clientY); };
  const onPointerUp = () => { stickActive = false; stickVec = { x: 0, y: 0 }; stickHint.hidden = true; };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  // ===== Debug & E2E Hooks =====
  window.__vampireDebug = {
    getState: () => ({
      state, isMp, myIdx, mapId: chosenMapId, bgmEnabled, rerollsLeft, comboKills,
      simTime: Number(simTime.toFixed(2)), frame, level, xp, nextXp, kills, runGold,
      enemyCount: enemies.length, pickupCount: pickups.length, zoneCount: holyZones.length, playerCount: players.length,
      me: players[myIdx] ? {
        x: Math.round(players[myIdx].x), y: Math.round(players[myIdx].y), hp: Math.round(players[myIdx].hp),
        weapons: { ...players[myIdx].weapons }, passives: { ...players[myIdx].passives }, evos: { ...players[myIdx].evos }
      } : null,
      ally: isMp && players[myIdx === 0 ? 1 : 0] ? {
        x: Math.round(players[myIdx === 0 ? 1 : 0].x), y: Math.round(players[myIdx === 0 ? 1 : 0].y), alive: players[myIdx === 0 ? 1 : 0].alive
      } : null
    }),
    forceLevelUp: () => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        xp = 0; nextXp = Math.round(nextXp * 1.38 + 8);
        triggerLevelUpHost();
      }
    },
    spawnTestChest: (count = 5) => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        const me = players[0];
        me.weapons.whip = 5; me.passives.hollow_heart = 1;
        triggerChestHost(0, count);
      }
    }
  };

  renderStartModal();
  ensureVsAtlas(() => {
    if (destroyed) return;
    if (state === "start") renderStartModal();
    else if (state === "levelup") renderLevelUpModal();
    updateHud();
  });
  ctx.setHint("选择战场与幸存者角色，或切到圣殿页签使用金币升级永久属性，点击开战！");
  ctx.setStatus("准备出战");
  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);

  return {
    reset() {
      if (isMp) startNewRun({ mp: true, mapId: chosenMapId, seed: worldSeed, players: ctx.getRoom()?.players || [], myIdx });
      else renderStartModal();
    },
    onNetStart(seed, roomPlayers, roleIdx) {
      startNewRun({ mp: true, mapId: chosenMapId, seed, players: roomPlayers, myIdx: roleIdx });
    },
    onNetAction(msg) {
      const p = msg?.payload;
      if (!p || !isMp) return;
      if (myIdx === 0) {
        if (p.type === "vs_inp") {
          remoteInp = { mx: clamp(Number(p.mx) || 0, -1, 1), my: clamp(Number(p.my) || 0, -1, 1), dash: !!p.dash, until: performance.now() + 260 };
        } else if (p.type === "vs_pick" && state === "levelup" && activeLevelState && !activeLevelState.done[1]) {
          const list = activeLevelState.choicesBySlot[1] || [];
          applyUpgradeChoice(players[1], list[Number(p.idx) || 0] || list[0]);
          activeLevelState.done[1] = true;
          if (activeLevelState.done[0] && activeLevelState.done[1]) finishLevelUpHost();
          else renderLevelUpModal();
        }
        return;
      }

      if (p.type === "vs_snap") {
        if (p.m !== undefined && MAPS[p.m]) chosenMapId = MAPS[p.m].id;
        simTime = Number(p.t) || simTime;
        level = p.lv || level; xp = Number(p.xp) || 0; nextXp = Number(p.nxp) || 10;
        kills = p.k || 0; runGold = p.g || 0; comboKills = p.ck || 0;
        if (comboKills >= 5) comboTimer = 1.5;
        freezeTimer = Number(p.frz) || 0;

        if (Array.isArray(p.ps)) {
          p.ps.forEach((arr, idx) => {
            if (!players[idx]) players[idx] = createPlayerObj(idx, arr[0]);
            const pl = players[idx];
            pl.charId = arr[0];
            const lerp = idx === myIdx ? 0.55 : 0.72;
            pl.x += (arr[1] - pl.x) * lerp; pl.y += (arr[2] - pl.y) * lerp;
            if (idx !== myIdx) { pl.fx = arr[3]; pl.fy = arr[4]; }
            pl.hp = arr[5]; pl.maxHp = arr[6]; pl.alive = !!arr[7]; pl.reviveProg = arr[8];
            pl.weapons = decodeInvMap(arr[9]); pl.passives = decodeInvMap(arr[10]); pl.evos = decodeInvMap(arr[11]);
          });
        }
        if (Array.isArray(p.en)) {
          const nextMap = new Map();
          enemies = p.en.map((arr) => {
            const id = arr[0], hp = arr[4], prevHp = prevEnemyHpMap.get(id);
            if (prevHp !== undefined && hp < prevHp && floats.length < 48) {
              floats.push({ x: arr[2], y: arr[3] - 12, txt: String(prevHp - hp), col: "#f8fafc", life: 0.45, vy: -26 });
            }
            nextMap.set(id, hp);
            return {
              id, t: arr[1], x: arr[2], y: arr[3],
              r: (ENEMY_TYPES[arr[1]]?.r || 10) * (arr[6] && !ENEMY_TYPES[arr[1]]?.boss ? 1.4 : 1),
              hp, mhp: arr[5], elite: !!arr[6], boss: !!ENEMY_TYPES[arr[1]]?.boss, flash: arr[7] ? 0.08 : 0
            };
          });
          prevEnemyHpMap = nextMap;
        }
        if (Array.isArray(p.pk)) pickups = p.pk.map((a) => ({ kind: PICKUP_KINDS[a[0]] || "gem_b", x: a[1], y: a[2], val: a[3] }));
        if (Array.isArray(p.pr)) projectiles = p.pr.map((a) => ({ kind: a[0], x: a[1], y: a[2], vx: a[3], vy: a[4], r: a[5] }));
        if (Array.isArray(p.hz)) holyZones = p.hz.map((a) => ({ x: a[0], y: a[1], r: a[2], evo: !!a[3] }));
        if (Array.isArray(p.bz)) braziers = p.bz.map((a, idx) => ({ id: `rb_${idx}`, x: a[0], y: a[1] }));
        if (Array.isArray(p.fx)) {
          for (const fxItem of p.fx) {
            if (fxItem[0] === 0) slashedFx.push({ x: fxItem[1], y: fxItem[2], w: fxItem[3], h: fxItem[4], evo: !!fxItem[5], sign: fxItem[6] || 1, life: 0.2, maxLife: 0.2 });
            else if (fxItem[0] === 1) lightningFx.push({ x: fxItem[1], y: fxItem[2], r: fxItem[3], evo: !!fxItem[4], life: 0.24, maxLife: 0.24 });
          }
        }
        const totalScore = kills * 10 + Math.floor(simTime) * 5;
        ctx.onScore(totalScore, "vampire_vs");
        ctx.setStatus(`双人合作 · ${currentMapDef().name} · ${level}级 · ❤${Math.ceil((players[myIdx] || players[0]).hp)} · 💀${kills}`);
        ctx.reportPkState?.({ score: totalScore, statusText: `${level}级 · ${kills}杀` });
      } else if (p.type === "vs_over") {
        kills = p.kills ?? kills; runGold = p.runGold ?? runGold; level = p.level ?? level; simTime = p.simTime ?? simTime;
        triggerGameOver(!!p.victory);
      } else if (p.type === "vs_lvl") {
        level = p.lv;
        activeLevelState = { lv: p.lv, timer: 12, choicesBySlot: [p.choices0 || [], p.choices1 || []], done: [false, false] };
        state = "levelup";
        playVsTone(523, 0.08, "triangle", 0.09, 880, ctx.sfx);
        renderLevelUpModal();
      } else if (p.type === "vs_chest") {
        showChestModal(p.c1 || p.c0, 4.2);
      } else if (p.type === "vs_resume") {
        activeLevelState = null; clearChestTimers();
        state = "play"; modalLayer.innerHTML = ""; modalLayer.hidden = true;
        canvas.focus({ preventScroll: true });
      }
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      stopBgm();
      clearChestTimers();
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
