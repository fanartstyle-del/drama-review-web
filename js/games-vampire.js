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
    isFinalStage: true,
    tag: "最终关 · 金币 +30%", bonusDesc: "高密精英尸潮 · 最终死神将觉醒无敌与纯进度条三阶段",
    xpBonus: 0.05, goldBonus: 0.30, eliteMult: 1.25, boundedY: false,
    bg: "#14080c", tileA: "#1b0d14", tileB: "#23111b", tileC: "#2a1420"
  }
];

// ===== 6 Characters (Signature Passive + Unique Dash Skill) =====
const CHARACTERS = {
  antonio: {
    id: "antonio", name: "安东尼奥", title: "血鞭猎手", roleTag: "近战吸血", icon: "🩸",
    weapon: "whip", color: "#dc2626", cape: "#7f1d1d",
    desc: "初始【血鞭】· 生命 +20 · 伤害 +10%",
    sig: { id: "blood_vow", name: "血誓战意", desc: "每8杀叠1层战意(+5%伤害·最高5层)，斩杀首领/精英回8%血", trigger: "onKill", maxStacks: 5 },
    dashDesc: "猩红突袭：挥出暗红血爆斩，命中≥2怪回血",
    bonus: { maxHp: 20, might: 0.10 }
  },
  imelda: {
    id: "imelda", name: "伊梅尔达", title: "秘法学徒", roleTag: "奥术连射", icon: "🪄",
    weapon: "wand", color: "#38bdf8", cape: "#1e3a8a",
    desc: "初始【魔杖】· 经验 +20% · 冷却 -6%",
    sig: { id: "arcane_res", name: "奥术共鸣", desc: "每拾15颗经验石触发3.5秒狂潮(全冷却-12% · 弹幕+1)", trigger: "onGem", maxStacks: 15 },
    dashDesc: "闪现奥爆：落地追射2枚高追踪奥术光球",
    bonus: { xpMult: 0.20, cdBonus: 0.06 }
  },
  gennaro: {
    id: "gennaro", name: "杰纳罗", title: "影刃刺客", roleTag: "高敏暴击", icon: "🗡️",
    weapon: "knife", color: "#10b981", cape: "#064e3b",
    desc: "初始【飞刀】· 全投射物 +1 · 移速 +8%",
    sig: { id: "shadow_step", name: "追影连刃", desc: "每累计移动240px自动向面前齐射3把追影飞刀", trigger: "onMoveDist", maxStacks: 240 },
    dashDesc: "影步背刺：CD仅2.1秒，穿刺敌人必出暴击",
    bonus: { amount: 1, speedMult: 0.08 }
  },
  pasqualina: {
    id: "pasqualina", name: "帕斯夸利娜", title: "圣典修士", roleTag: "阵地控场", icon: "📖",
    weapon: "bible", color: "#a855f7", cape: "#581c87",
    desc: "初始【国王圣经】· 范围 +14% · 移速 +10%",
    sig: { id: "star_pulse", name: "星穹共鸣", desc: "持有圣经/光环时减伤12%，每12次武器命中释放星爆震波", trigger: "onHit", maxStacks: 12 },
    dashDesc: "圣光扩环：护环短暂加速扩张38%并震退怪群",
    bonus: { areaMult: 0.14, speedMult: 0.10 }
  },
  lama: {
    id: "lama", name: "拉玛", title: "狂斧蛮将", roleTag: "狂战爆发", icon: "🪓",
    weapon: "axe", color: "#f97316", cape: "#7c2d12",
    desc: "初始【狂战斧】· 伤害 +9% · 移速 +8%",
    sig: { id: "fury_surge", name: "逆境嗜血", desc: "周围怪越多伤害越高(至多+36%)；血量<45%额外+16%暴击", trigger: "onCrowd", maxStacks: 6 },
    dashDesc: "重斧震地：落点掀起烈焰震荡波强力击退",
    bonus: { might: 0.09, speedMult: 0.08 }
  },
  clerici: {
    id: "clerici", name: "克莱里奇", title: "圣水修女", roleTag: "圣泉续航", icon: "💧",
    weapon: "water", color: "#60a5fa", cape: "#1e40af",
    desc: "初始【圣水瓶】· 范围 +18% · 生命回复 +0.7/s",
    sig: { id: "holy_ripple", name: "圣佑涌泉", desc: "每6秒扩散圣佑光环推开贴脸怪并回复+3点生命", trigger: "onTick", maxStacks: 6 },
    dashDesc: "圣泉留痕：冲刺路径洒下2滩临时圣水持续灼烧",
    bonus: { areaMult: 0.18, regen: 0.7 }
  }
};

// ===== 10 Classic Weapons & Evolutions =====
const WEAPONS = {
  whip: {
    id: "whip", name: "血鞭", evoId: "bloody_tear", evoName: "血泪长鞭",
    icon: "🩸", evoIcon: "🌹", passiveReq: "hollow_heart",
    desc: "挥出暗红血鞭抽打并击退近身尸潮",
    evoDesc: "超武觉醒！血爆伤害增强 + 命中概率吸血",
    maxLv: 5
  },
  wand: {
    id: "wand", name: "魔杖", evoId: "holy_wand", evoName: "圣魔杖",
    icon: "🪄", evoIcon: "✨", passiveReq: "empty_tome",
    desc: "自动锁定最近敌人发射追踪奥术法球",
    evoDesc: "超武觉醒！高频连射穿透圣光弹幕",
    maxLv: 5
  },
  knife: {
    id: "knife", name: "飞刀", evoId: "thousand_edge", evoName: "千刃风暴",
    icon: "🗡️", evoIcon: "⚔️", passiveReq: "bracer",
    desc: "自动锁敌高速连射锋利穿透飞刀",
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
    desc: "自动锁定高威胁目标降下天雷轰击",
    evoDesc: "超武觉醒！多段连锁高压雷暴清场",
    maxLv: 5
  },
  axe: {
    id: "axe", name: "狂战斧", evoId: "death_spiral", evoName: "死亡旋风",
    icon: "🪓", evoIcon: "🌀", passiveReq: "candelabrador",
    desc: "高抛穿透重斧，沿抛物线劈碎怪群",
    evoDesc: "超武觉醒！朝四面八方齐射穿透死神镰刀",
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
    evoDesc: "超武觉醒！大范围漩涡圣域随玩家移动灼烧",
    maxLv: 5
  },
  firewand: {
    id: "firewand", name: "火焰魔杖", evoId: "hellfire", evoName: "地狱烈焰",
    icon: "🔥", evoIcon: "☄️", passiveReq: "spinach",
    desc: "自动锁敌扇形齐射高爆穿透火球",
    evoDesc: "超武觉醒！召唤穿透一切阻挡的巨型陨石",
    maxLv: 5
  }
};

// ===== 10 Passives =====
const PASSIVES = {
  hollow_heart: { id: "hollow_heart", name: "空心之心", icon: "🫀", desc: "最大生命每级 +20 并即时回血", forWeapon: "whip", maxLv: 5 },
  empty_tome: { id: "empty_tome", name: "空白之书", icon: "📘", desc: "全武器冷却每级缩短 6%", forWeapon: "wand", maxLv: 5 },
  bracer: { id: "bracer", name: "秘银护腕", icon: "🥊", desc: "弹道速度 +12%、伤害 +5%/级", forWeapon: "knife", maxLv: 5 },
  pummarola: { id: "pummarola", name: "圣愈番茄", icon: "🍅", desc: "每秒持续恢复 +0.6 生命/级", forWeapon: "garlic", maxLv: 5 },
  spellbinder: { id: "spellbinder", name: "咒语束缚", icon: "🔮", desc: "范围 +8%、持续时间 +10%/级", forWeapon: "bible", maxLv: 5 },
  duplicator: { id: "duplicator", name: "复制指环", icon: "💍", desc: "全武器投射物数量 +1/级", forWeapon: "lightning", maxLv: 2 },
  candelabrador: { id: "candelabrador", name: "圣烛台", icon: "🕯️", desc: "全武器攻击与光环范围 +10%/级", forWeapon: "axe", maxLv: 5 },
  clover: { id: "clover", name: "幸运四叶草", icon: "🍀", desc: "暴击 +5%、宝箱与幸运 +10%/级", forWeapon: "cross", maxLv: 5 },
  attractorb: { id: "attractorb", name: "吸星宝石", icon: "🧲", desc: "全图经验宝石拾取范围 +32px/级", forWeapon: "water", maxLv: 5 },
  spinach: { id: "spinach", name: "力量菠菜", icon: "🥬", desc: "全武器最终伤害提升 +9%/级", forWeapon: "firewand", maxLv: 5 }
};

const META_DEFS = [
  { id: "might", name: "战神之力", icon: "⚔️", desc: "全伤害 +5%/级", costBase: 25, maxLv: 5 },
  { id: "maxHp", name: "不朽血脉", icon: "❤️", desc: "生命上限 +14/级", costBase: 20, maxLv: 5 },
  { id: "speed", name: "幽影疾步", icon: "🥾", desc: "移速 +4%/级", costBase: 20, maxLv: 5 },
  { id: "magnet", name: "灵魂磁力", icon: "🧲", desc: "拾取 +20/级", costBase: 18, maxLv: 5 },
  { id: "greed", name: "黄金贪婪", icon: "🪙", desc: "金币 +12%/级", costBase: 22, maxLv: 5 }
];

const ENEMY_TYPES = [
  // Normal Horde Mobs (0-5)
  { id: "bat", name: "暗夜血蝠", r: 9, hp: 10, spd: 88, dmg: 8, xp: 2, score: 10, col: "#7c3aed", motion: "fly" },
  { id: "skeleton", name: "枯骨剑士", r: 10, hp: 22, spd: 64, dmg: 11, xp: 3, score: 18, col: "#e2e8f0", motion: "walk" },
  { id: "zombie", name: "腐化僵尸", r: 12, hp: 40, spd: 54, dmg: 14, xp: 5, score: 26, col: "#4ade80", motion: "walk" },
  { id: "ghost", name: "苍白幽灵", r: 10, hp: 36, spd: 98, dmg: 13, xp: 6, score: 32, col: "#67e8f9", motion: "fly" },
  { id: "mage", name: "骸骨巫师", r: 11, hp: 62, spd: 60, dmg: 16, xp: 8, score: 45, col: "#c084fc", motion: "caster" },
  { id: "knight", name: "深渊重甲", r: 14, hp: 140, spd: 56, dmg: 22, xp: 14, score: 80, col: "#64748b", motion: "heavy" },
  // 18 Progressive Tiered Bosses (6-23)
  // Tier 1 (Initial Awakening)
  { id: "boss_bat", name: "巨翼蝙蝠王", title: "初夜蝠王", r: 22, hp: 1100, spd: 78, dmg: 20, xp: 45, score: 300, col: "#be123c", boss: true, bossTier: 1, motion: "fly", skill: "dash", skillLabel: "血翼俯冲", skillCd: 4.0 },
  // Tier 2 Mid-boss (legacy index 7 preserved for multiplayer compatibility)
  { id: "boss_lord", name: "血月领主", title: "猩红伯爵", r: 25, hp: 4200, spd: 74, dmg: 28, xp: 95, score: 650, col: "#991b1b", boss: true, bossTier: 2, motion: "caster", skill: "snipe", skillLabel: "猩红血矛", skillCd: 3.5 },
  // Tier 4 Final Boss (legacy index 8 preserved)
  { id: "reaper", name: "猩红死神", title: "终焉收割者", r: 30, hp: 44000, spd: 92, dmg: 58, xp: 420, score: 3000, col: "#ef4444", boss: true, bossTier: 4, motion: "fly", skill: "hybrid", skill1: "snipe", skillLabel: "终焉死镰", skillCd: 2.5, finalBoss: true },
  // T1 Bosses (9-12)
  { id: "boss_wolf", name: "幽狼德鲁伊", title: "荒原狼王", r: 22, hp: 1500, spd: 86, dmg: 22, xp: 56, score: 380, col: "#94a3b8", boss: true, bossTier: 1, motion: "walk", skill: "dash", skillLabel: "狂狼突袭", skillCd: 3.9 },
  { id: "boss_exec", name: "骸骨屠夫", title: "行刑暴君", r: 23, hp: 1950, spd: 70, dmg: 24, xp: 66, score: 440, col: "#dc2626", boss: true, bossTier: 1, motion: "walk", skill: "cone", skillLabel: "血斧重劈", skillCd: 3.8 },
  { id: "boss_green", name: "剧毒死神", title: "瘟疫毒镰", r: 23, hp: 2450, spd: 68, dmg: 25, xp: 76, score: 500, col: "#22c55e", boss: true, bossTier: 1, motion: "caster", skill: "nova", skillLabel: "瘟疫毒爆", skillCd: 3.9 },
  { id: "boss_mino", name: "深渊牛头酋长", title: "角斗狂牛", r: 24, hp: 3000, spd: 76, dmg: 27, xp: 88, score: 580, col: "#b45309", boss: true, bossTier: 1, motion: "heavy", skill: "dash", skillLabel: "蛮牛冲撞", skillCd: 3.7 },
  // T2 Bosses (13-16)
  { id: "boss_frost", name: "寒霜巨人", title: "极寒泰坦", r: 26, hp: 5200, spd: 66, dmg: 30, xp: 112, score: 780, col: "#38bdf8", boss: true, bossTier: 2, motion: "heavy", skill: "nova", novaIce: true, skillLabel: "极寒新星", skillCd: 3.6 },
  { id: "boss_balrug", name: "烈焰巴洛格", title: "炼狱魔角", r: 26, hp: 6400, spd: 74, dmg: 32, xp: 128, score: 860, col: "#f97316", boss: true, bossTier: 2, motion: "heavy", skill: "cone", skillLabel: "炼狱炎息", skillCd: 3.4 },
  { id: "boss_hydra", name: "九头魔蛇", title: "剧毒九头", r: 27, hp: 7600, spd: 72, dmg: 33, xp: 145, score: 940, col: "#16a34a", boss: true, bossTier: 2, motion: "walk", skill: "ring", skillLabel: "毒牙齐射", skillCd: 3.4 },
  { id: "boss_bonedrag", name: "苍穹骨龙", title: "骸骨古龙", r: 27, hp: 9000, spd: 84, dmg: 35, xp: 162, score: 1050, col: "#cbd5e1", boss: true, bossTier: 2, motion: "fly", skill: "cone", skillLabel: "冥火吐息", skillCd: 3.3 },
  // T3 Bosses (17-21)
  { id: "boss_lichking", name: "不朽巫妖王", title: "永夜法王", r: 26, hp: 11500, spd: 72, dmg: 37, xp: 185, score: 1250, col: "#818cf8", boss: true, bossTier: 3, motion: "caster", skill: "summon", skillLabel: "亡灵召唤", skillCd: 3.2 },
  { id: "boss_golem", name: "黑曜石魔像", title: "坚壁巨像", r: 28, hp: 14000, spd: 64, dmg: 40, xp: 205, score: 1400, col: "#64748b", boss: true, bossTier: 3, motion: "heavy", skill: "nova", skillLabel: "震地冲击", skillCd: 3.2 },
  { id: "boss_vampknight", name: "猩红吸血鬼骑士", title: "血铠统领", r: 27, hp: 16800, spd: 86, dmg: 42, xp: 225, score: 1600, col: "#e11d48", boss: true, bossTier: 3, motion: "walk", skill: "snipe", skillLabel: "贯心血枪", skillCd: 3.0 },
  { id: "boss_brimstone", name: "暗影狱魔领主", title: "深渊狱火", r: 28, hp: 19800, spd: 82, dmg: 44, xp: 250, score: 1800, col: "#ea580c", boss: true, bossTier: 3, motion: "fly", skill: "hybrid", skill1: "cone", skillLabel: "深渊喷吐", skillCd: 2.9 },
  { id: "boss_firegiant", name: "混沌炎魔巨人", title: "熔火巨神", r: 29, hp: 23000, spd: 74, dmg: 46, xp: 280, score: 2000, col: "#dc2626", boss: true, bossTier: 3, motion: "heavy", skill: "hybrid", skill1: "nova", skillLabel: "熔岩大爆发", skillCd: 3.0 },
  // T4 Mythic Overlords (22-23 + 8)
  { id: "boss_helllord", name: "万魔殿魔尊", title: "魔界至尊", r: 29, hp: 28000, spd: 84, dmg: 50, xp: 320, score: 2400, col: "#a855f7", boss: true, bossTier: 4, motion: "heavy", skill: "hybrid", skill1: "snipe", skillLabel: "魔尊灭杀", skillCd: 2.7 },
  { id: "boss_shadowdrag", name: "远古暗影邪龙", title: "灭世邪龙", r: 30, hp: 34000, spd: 88, dmg: 54, xp: 360, score: 2700, col: "#c026d3", boss: true, bossTier: 4, motion: "fly", skill: "hybrid", skill1: "cone", skillLabel: "灭世龙息", skillCd: 2.6 }
];

// Progressive 18-Boss Gauntlet Order (T1 -> T2 -> T3 -> T4)
const BOSS_GAUNTLET = [6, 9, 10, 11, 12, 7, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 8];

const CHEST_TIERS = {
  1: { name: "黄金宝箱", badge: "🎁 黄金宝箱开启！", tag: "T1 精良", col: "#facc15" },
  2: { name: "紫晶秘宝箱", badge: "💜 紫晶秘宝箱降临！", tag: "T2 史诗", col: "#c084fc" },
  3: { name: "猩红血月宝箱", badge: "🩸 猩红血月宝箱 · 传说圣物！", tag: "T3 传说", col: "#f43f5e" },
  4: { name: "神话创世圣匣", badge: "🌟 神话创世圣匣 · 终极觉醒！", tag: "T4 神话", col: "#fbbf24" }
};

const RELICS = {
  blood_chalice: { id: "blood_chalice", tier: 1, name: "嗜血圣杯", icon: "🍷", atlasKey: "relic_chalice", desc: "全伤害 +12% · 击杀回血 +1" },
  swift_boots: { id: "swift_boots", tier: 1, name: "疾风之靴", icon: "🥾", atlasKey: "relic_boots", desc: "移速 +10% · 冲刺冷却 -18%" },
  iron_aegis: { id: "iron_aegis", tier: 1, name: "圣盾壁垒", icon: "🛡️", atlasKey: "relic_aegis", desc: "生命上限 +35 并回满 · 受伤 -10%" },
  storm_crown: { id: "storm_crown", tier: 2, name: "风暴王冠", icon: "👑", atlasKey: "relic_crown", desc: "暴击 +10% · 暴击 22% 降下天雷" },
  void_hourglass: { id: "void_hourglass", tier: 2, name: "虚空沙漏", icon: "⏳", atlasKey: "relic_hourglass", desc: "全武器冷却 -10% · 小幅突破上限" },
  titan_gauntlet: { id: "titan_gauntlet", tier: 2, name: "泰坦护手", icon: "⚡", atlasKey: "relic_gauntlet", desc: "全武器范围 +18% · 击退强度 +25%" },
  dragon_heart: { id: "dragon_heart", tier: 3, name: "炽焰龙心", icon: "🐉", atlasKey: "relic_dragon", desc: "伤害 +20% · 每 3.5s 自动喷发炽焰波" },
  astral_codex: { id: "astral_codex", tier: 3, name: "星界法典", icon: "📕", atlasKey: "relic_codex", desc: "全弹幕数量 +1 · 弹道速度 +18%" },
  frost_core: { id: "frost_core", tier: 3, name: "永恒冰核", icon: "❄️", atlasKey: "relic_frost", desc: "每 4.2s 释放寒冰脉冲 · 对 Boss 伤 +14%" },
  reaper_sigil: { id: "reaper_sigil", tier: 4, name: "死神印记", icon: "💀", atlasKey: "relic_sigil", desc: "伤害 +28% · 斩杀 16% 血小怪 · 对 Boss 暴伤 1.85×" },
  immortal_ankh: { id: "immortal_ankh", tier: 4, name: "永生十字章", icon: "☥", atlasKey: "relic_ankh", desc: "生命 +75 · +1 次致命伤金身复活护盾" },
  chaos_orb: { id: "chaos_orb", tier: 4, name: "混沌魔珠", icon: "🔮", atlasKey: "relic_chaos", desc: "伤害 +24% · 冷却 -10% · 范围 +16% · 弹幕 +1" }
};

const PICKUP_KINDS = ["gem_b", "gem_g", "gem_r", "coin", "chicken", "magnet", "rosary", "freeze", "chest", "seal_node"];

// ===== 4 Fair Tactical Elite Boss Traits (Spawned every 2 normal Boss kills) =====
const ELITE_BOSS_TRAITS = [
  {
    id: "blood_aegis", name: "血盾暴君", tag: "吸能血盾", icon: "🩸", col: "#f43f5e",
    skillPool: ["dash_chain", "multi_nova", "cone"],
    desc: "展开 22% 血量猩红吸能血盾，破盾可眩晕增伤，超时则反爆回血"
  },
  {
    id: "time_surge", name: "疾风猎手", tag: "极速时间域", icon: "⏱️", col: "#fbbf24",
    skillPool: ["dash_chain", "snipe_fan", "cone"],
    desc: "周期开启极速时间域并高速侧向包抄，连发双段变向冲锋并迟缓近身者"
  },
  {
    id: "mirror_clone", name: "血镜幻魔", tag: "幻影分身", icon: "🪞", col: "#a855f7",
    skillPool: ["spiral_ring", "snipe_fan", "multi_nova"],
    desc: "低血量瞬移分裂 2 具真实技能幻影分身，击破分身反噬本体血量"
  },
  {
    id: "gravity_well", name: "深渊引力", tag: "裂地重力场", icon: "🌌", col: "#a855f7",
    skillPool: ["multi_nova", "spiral_ring", "dash_chain"],
    desc: "周期在玩家周围展开 1.6s 重力漩涡轻微牵引并引发震爆，本体无无敌、全程正常吃伤害"
  }
];

// ===== Balanced Stat Caps, Two-Way Player Buffs (Affect Spawning) & Special Cards =====
const STAT_CAP_BASE = {
  might: 2.25,
  cdMin: 0.52,
  area: 1.75,
  amount: 2,
  speedMult: 1.55,
  critChance: 0.45,
  armorMin: 0.55,
  bossDmg: 1.35
};

const PLAYER_BUFFS = {
  blood_frenzy: {
    id: "blood_frenzy", name: "血怒狂潮", icon: "🩸", baseCap: 3,
    desc: "每层：全伤害 +11%、暴击率 +4%",
    spawnImpact: "刷怪速率 +14%、高速突袭怪权重 +25%、怪速 +5%"
  },
  haste_tempo: {
    id: "haste_tempo", name: "疾影节拍", icon: "⚡", baseCap: 3,
    desc: "每层：全技能冷却 -6%、移速 +5%",
    spawnImpact: "围袭事件节奏加快 12%、Boss 技能冷却 -7%"
  },
  colossus_domain: {
    id: "colossus_domain", name: "巨域扩张", icon: "🌀", baseCap: 3,
    desc: "每层：攻击范围 +11%、击退强度 +14%",
    spawnImpact: "精英怪刷出率 +22%、重甲/僵尸权重 +30%"
  },
  gilded_greed: {
    id: "gilded_greed", name: "贪婪圣杯", icon: "👑", baseCap: 3,
    desc: "每层：经验获取 +14%、金币收益 +18%",
    spawnImpact: "全怪与 Boss 血量 +13%、高阶宝石/金币掉落 +20%"
  },
  iron_bastion: {
    id: "iron_bastion", name: "铁壁契约", icon: "🛡️", baseCap: 3,
    desc: "每层：最大生命 +22、减伤 +6%、回血 +0.35/s",
    spawnImpact: "怪物伤害 +12%、骸骨巫师远程威胁提升"
  },
  barrage_matrix: {
    id: "barrage_matrix", name: "弹幕矩阵", icon: "✨", baseCap: 2,
    desc: "每层：弹道速度 +12%，每 2 层弹幕 +1",
    spawnImpact: "同屏怪上限 +18、怪潮刷新密度 +12%"
  }
};

const SPECIAL_CARDS = {
  unlimit_seal: {
    id: "unlimit_seal", category: "unlimit", badge: "🔓 破限密诏", rarity: "unlimit",
    name: "解除上限 · 破界密诏", icon: "📜", maxPicks: 2,
    desc: "所有角色增益叠层上限 +2，大幅放宽伤害/暴击/冷却/范围硬上限！",
    spawnImpact: "代价：后续 Boss 与精英血量 +22%、精英率 +25%、宝箱品质提升"
  },
  unlimit_single: {
    id: "unlimit_single", category: "unlimit", badge: "🔥 单项突破", rarity: "unlimit",
    name: "禁忌专注 · 极境突破", icon: "💠", maxPicks: 3,
    desc: "令当前最高层或已触顶的增益上限 +3 并立刻强化 1 层，放宽属性上限！",
    spawnImpact: "代价：该增益对应的刷怪异变强度额外放大 35%"
  },
  blood_pact: {
    id: "blood_pact", category: "sacrifice", badge: "🩸 血契献祭", rarity: "rare",
    name: "血月献祭 · 极速武装", icon: "🫀", maxPicks: 2,
    desc: "献祭当前 35% 生命（至少保留 15 HP），随机未满武器立刻连升 2 级！",
    spawnImpact: "代价：即刻召唤 2 只携带宝箱的血月精英降临包围"
  },
  glass_cannon: {
    id: "glass_cannon", category: "sacrifice", badge: "🗡️ 赌徒狂刃", rarity: "rare",
    name: "碎甲换刃 · 破限狂攻", icon: "⚔️", maxPicks: 1,
    desc: "最大生命上限 -20%，获得无视基础上限的额外 +22% 伤害与 +12% 暴击！",
    spawnImpact: "代价：后续怪物移速 +10%，高风险同时附带 +35% 金币掉落"
  },
  blood_harvest: {
    id: "blood_harvest", category: "event", badge: "🌕 异变事件", rarity: "epic",
    name: "血月狂欢 · 丰收夜潮", icon: "🌒", maxPicks: 3,
    desc: "全图寒冰时停 4.5s + 全图吸星，并开启 25 秒双倍经验获取！",
    spawnImpact: "代价：狂欢期间刷怪速度 ×1.65，且立刻刷新 1 只精英怪"
  },
  arcane_overload: {
    id: "arcane_overload", category: "augment", badge: "⚡ 规则异化", rarity: "epic",
    name: "奥术过载 · 震荡共鸣", icon: "💥", maxPicks: 1,
    desc: "每命中 12 次攻击自动以目标为中心引爆 85px 奥术冲击波！",
    spawnImpact: "代价：精英与 Boss 额外获得 +15% 韧性，骸骨巫师占比 +20%"
  },
  chrono_reversal: {
    id: "chrono_reversal", category: "miracle", badge: "⏳ 保命奇物", rarity: "epic",
    name: "时空回溯 · 绝境逆转", icon: "⌛", maxPicks: 2,
    desc: "获得 +1 次濒死时光倒流免死，清空附近敌弹并回血 30%！",
    spawnImpact: "代价：时空扰动令 Boss 狂暴阈值由 50% 提前至 62% 血量"
  },
  oracle_deck: {
    id: "oracle_deck", category: "fate", badge: "🃏 命运牌组", rarity: "rare",
    name: "先知牌组 · 命运改写", icon: "🃏", maxPicks: 2,
    desc: "立即 +3 次重抽机会、下 2 次升级保底出特殊卡，并重置所有技能冷却！",
    spawnImpact: "代价：后续围袭事件额外夹带 1 只强化宝箱精英"
  }
};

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
  hero2: [
    "...OOOO...", "..OHHHHO..", "..OHSSHO..", "..OSSESO..",
    "...OOOO...", "..OCCCCC..", ".OCBBBBCO.", ".OCBBBBCO.",
    "..OBBBBO..", "...OOOO...", "...OOOO...", "..BB.BB..."
  ],
  hero3: [
    "...OOOO...", "..OHHHHO..", "..OHSSHO..", "..OSSESO..",
    "...OOOO...", "..OCCCCC..", ".OCBBBBCO.", "O.CBBBBC.O",
    "..OBBBBO..", "...OOOO...", "..O....OO.", "..B....BB."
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
    bank[`hero_${ch.id}_2`] = makeSpriteCanvas(PATTERNS.hero2, 2, pal);
    bank[`hero_${ch.id}_3`] = makeSpriteCanvas(PATTERNS.hero3, 2, pal);
    const tc = document.createElement("canvas");
    tc.width = bank[`hero_${ch.id}_0`].width;
    tc.height = bank[`hero_${ch.id}_0`].height;
    const tg = tc.getContext("2d");
    tg.drawImage(bank[`hero_${ch.id}_0`], 0, 0);
    tg.globalCompositeOperation = "source-in";
    tg.fillStyle = ch.color || "#38bdf8";
    tg.fillRect(0, 0, tc.width, tc.height);
    bank[`tint_${ch.id}`] = tc;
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
  tint: Object.create(null),
  heroAnim: Object.create(null),
  fxSheets: Object.create(null),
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

function drawHeroWeaponAccent(cg, ch, pose) {
  const raised = pose === "cast" ? -5 : pose === "dash" ? 2 : 0;
  const fwd = pose === "cast" ? 4 : pose === "dash" ? -2 : 0;
  const wx = 29 + fwd;
  const wy = 20 + raised;
  if (ch.weapon === "whip") {
    cg.fillStyle = "#7f1d1d";
    cg.fillRect(wx - 2, wy, 3, 7);
    cg.fillStyle = "#dc2626";
    cg.fillRect(wx, wy + 2, 5, 2);
    cg.fillStyle = "#fda4af";
    cg.fillRect(wx + 3, wy + (pose === "cast" ? -4 : 4), 2, 4);
  } else if (ch.weapon === "wand") {
    cg.fillStyle = "#78350f";
    cg.fillRect(wx - 1, wy - 2, 2, 10);
    cg.fillStyle = "#38bdf8";
    cg.fillRect(wx - 2, wy - 4, 4, 4);
    cg.fillStyle = "#e0f2fe";
    cg.fillRect(wx - 1, wy - 3, 2, 2);
  } else if (ch.weapon === "knife") {
    cg.fillStyle = "#34d399";
    cg.fillRect(wx - 1, wy + 1, 7, 2);
    cg.fillStyle = "#f8fafc";
    cg.fillRect(wx + 4, wy + 1, 3, 2);
    cg.fillStyle = "#f59e0b";
    cg.fillRect(wx - 2, wy, 2, 4);
  } else if (ch.weapon === "bible") {
    cg.fillStyle = "#581c87";
    cg.fillRect(wx - 3, wy - 1, 6, 8);
    cg.fillStyle = "#fde047";
    cg.fillRect(wx - 1, wy + 1, 2, 4);
  } else if (ch.weapon === "axe") {
    cg.fillStyle = "#78350f";
    cg.fillRect(wx - 1, wy - 3, 2, 12);
    cg.fillStyle = "#f97316";
    cg.fillRect(wx + 1, wy - 4, 5, 6);
    cg.fillStyle = "#fed7aa";
    cg.fillRect(wx + 4, wy - 3, 2, 4);
  } else {
    cg.fillStyle = "#38bdf8";
    cg.fillRect(wx - 2, wy, 5, 6);
    cg.fillStyle = "#e0f2fe";
    cg.fillRect(wx - 1, wy - 2, 3, 2);
  }
}

function bakeHeroPoseFrame(base32, ch, pose, stepIdx = 0) {
  const S = 40;
  const c = makeOffscreenCanvas(S, S);
  const cg = c.getContext("2d");
  cg.imageSmoothingEnabled = false;
  const capeSway = pose === "dash" ? -5 : pose === "walk" ? (stepIdx % 2 === 0 ? -3 : -1) : (stepIdx === 1 ? -2 : -1);
  const bobY = pose === "walk" ? ((stepIdx === 1 || stepIdx === 3) ? -2 : 0) : pose === "idle" ? (stepIdx === 1 ? -1 : 0) : pose === "cast" ? -1 : 1;

  // Dynamic cape pixels behind torso
  cg.fillStyle = ch.cape || "#1e293b";
  cg.fillRect(8 + capeSway, 16 + bobY, 10, 14);
  cg.fillStyle = ch.color || "#38bdf8";
  cg.fillRect(8 + capeSway, 27 + bobY, 8, 3);
  if (pose === "dash") {
    cg.fillStyle = "rgba(255,255,255,0.6)";
    cg.fillRect(2, 14, 7, 2);
    cg.fillRect(4, 22, 6, 2);
  }

  // Base CC0 32x32 sprite centered cleanly in 40x40
  const ox = pose === "cast" ? 5 : pose === "dash" ? 6 : 4;
  const oy = 4 + bobY;
  cg.drawImage(base32, ox, oy, 32, 32);

  // Stride footstep pixels (4-frame walk cycle)
  if (pose === "walk") {
    const lOff = stepIdx === 0 ? -2 : stepIdx === 2 ? 2 : 0;
    const rOff = stepIdx === 0 ? 2 : stepIdx === 2 ? -2 : 0;
    cg.fillStyle = "#09090b";
    cg.fillRect(13 + lOff, 34, 4, 3);
    cg.fillRect(22 + rOff, 34, 4, 3);
    cg.fillStyle = ch.color || "#cbd5e1";
    cg.fillRect(14 + lOff, 34, 2, 2);
    cg.fillRect(23 + rOff, 34, 2, 2);
  }

  drawHeroWeaponAccent(cg, ch, pose);

  if (pose === "hurt") {
    cg.globalCompositeOperation = "source-atop";
    cg.fillStyle = "rgba(239, 68, 68, 0.58)";
    cg.fillRect(0, 0, S, S);
  }
  return c;
}

function ensureFxSheets() {
  if (VS_ATLAS.fxSheets.whip_boom) return VS_ATLAS.fxSheets;
  const buildSheet = (key, sz, drawFn) => {
    const frames = [];
    for (let fi = 0; fi < 6; fi++) {
      const c = makeOffscreenCanvas(sz, sz);
      const cg = c.getContext("2d");
      cg.imageSmoothingEnabled = false;
      drawFn(cg, fi, sz / 2, sz);
      frames.push(c);
    }
    VS_ATLAS.fxSheets[key] = frames;
  };

  // 1. Antonio Whip Crimson Explosion (6 frames)
  buildSheet("whip_boom", 56, (cg, fi, mid) => {
    const r = 7 + fi * 4;
    cg.globalAlpha = clamp(1 - fi * 0.14, 0.18, 1);
    cg.strokeStyle = fi <= 1 ? "#fecdd3" : "#991b1b";
    cg.lineWidth = Math.max(1.5, 4.5 - fi * 0.6);
    cg.beginPath(); cg.arc(mid, mid, r, 0, Math.PI * 2); cg.stroke();
    cg.strokeStyle = "#dc2626";
    cg.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI * 2 * k) / 8 + fi * 0.18;
      cg.beginPath();
      cg.moveTo(mid + Math.cos(a) * (r * 0.4), mid + Math.sin(a) * (r * 0.4));
      cg.lineTo(mid + Math.cos(a) * (r * 1.15), mid + Math.sin(a) * (r * 1.15));
      cg.stroke();
    }
    if (fi < 4) {
      cg.fillStyle = fi <= 1 ? "#ffe4e6" : "#be123c";
      cg.fillRect(mid - (5 - fi), mid - (5 - fi), (5 - fi) * 2, (5 - fi) * 2);
    }
  });

  // 2. Imelda Arcane Hexagram Nova (6 frames)
  buildSheet("arcane_nova", 56, (cg, fi, mid) => {
    const r = 6 + fi * 3.8;
    cg.globalAlpha = clamp(1 - fi * 0.13, 0.2, 1);
    cg.save();
    cg.translate(mid, mid);
    cg.rotate(fi * 0.35);
    cg.strokeStyle = fi <= 1 ? "#e0f2fe" : "#38bdf8";
    cg.lineWidth = 2.2;
    for (let tri = 0; tri < 2; tri++) {
      cg.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = (Math.PI * 2 * k) / 3 + tri * (Math.PI / 3);
        if (k === 0) cg.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else cg.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      cg.closePath();
      cg.stroke();
    }
    cg.fillStyle = "#bae6fd";
    for (let k = 0; k < 4; k++) {
      const a = (Math.PI * 0.5) * k + fi * 0.4;
      cg.fillRect(Math.cos(a) * (r + 3) - 2, Math.sin(a) * (r + 3) - 2, 4, 4);
    }
    cg.restore();
  });

  // 3. Gennaro Emerald Cross Slash (6 frames)
  buildSheet("shadow_slash", 56, (cg, fi, mid) => {
    const len = 10 + fi * 3.4;
    const lw = Math.max(1.5, 5 - fi * 0.65);
    cg.globalAlpha = clamp(1 - fi * 0.14, 0.18, 1);
    cg.save();
    cg.translate(mid, mid);
    for (const ang of [-0.72, 0.72]) {
      cg.save();
      cg.rotate(ang);
      cg.strokeStyle = fi <= 1 ? "#ecfdf5" : "#10b981";
      cg.lineWidth = lw;
      cg.beginPath(); cg.moveTo(-len, 0); cg.lineTo(len, 0); cg.stroke();
      cg.restore();
    }
    cg.fillStyle = "#34d399";
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + fi * 0.3;
      cg.fillRect(Math.cos(a) * (6 + fi * 3.5) - 1.5, Math.sin(a) * (6 + fi * 3.5) - 1.5, 3, 3);
    }
    cg.restore();
  });

  // 4. Pasqualina Holy Ward Burst (6 frames)
  buildSheet("holy_ward", 56, (cg, fi, mid) => {
    const r = 7 + fi * 3.8;
    cg.globalAlpha = clamp(1 - fi * 0.13, 0.2, 1);
    cg.strokeStyle = fi % 2 === 0 ? "#fde047" : "#c084fc";
    cg.lineWidth = 2.4;
    cg.beginPath(); cg.arc(mid, mid, r, 0, Math.PI * 2); cg.stroke();
    cg.strokeStyle = "#f5d0fe";
    cg.lineWidth = 1.8;
    cg.beginPath();
    cg.moveTo(mid - r * 1.1, mid); cg.lineTo(mid + r * 1.1, mid);
    cg.moveTo(mid, mid - r * 1.1); cg.lineTo(mid, mid + r * 1.1);
    cg.stroke();
  });

  // 5. Lama Fiery Axe Cleave (6 frames)
  buildSheet("flame_cleave", 56, (cg, fi, mid) => {
    const r = 8 + fi * 3.8;
    cg.globalAlpha = clamp(1 - fi * 0.14, 0.2, 1);
    cg.fillStyle = fi <= 2 ? "rgba(251, 146, 60, 0.45)" : "rgba(239, 68, 68, 0.25)";
    cg.beginPath(); cg.arc(mid, mid, r * 0.85, 0, Math.PI * 2); cg.fill();
    cg.strokeStyle = fi <= 1 ? "#fef08a" : "#f97316";
    cg.lineWidth = Math.max(1.5, 4 - fi * 0.45);
    cg.beginPath(); cg.arc(mid, mid, r, -1.1 + fi * 0.35, 1.3 + fi * 0.35); cg.stroke();
    cg.beginPath(); cg.arc(mid, mid, r, 2.0 + fi * 0.35, 4.4 + fi * 0.35); cg.stroke();
  });

  // 6. Clerici Aqua Geyser Splash (6 frames)
  buildSheet("aqua_geyser", 56, (cg, fi, mid) => {
    const r = 6 + fi * 4;
    cg.globalAlpha = clamp(1 - fi * 0.13, 0.2, 1);
    cg.strokeStyle = "#60a5fa";
    cg.lineWidth = 2.2;
    cg.beginPath(); cg.ellipse(mid, mid + 6, r, r * 0.52, 0, 0, Math.PI * 2); cg.stroke();
    const colH = Math.max(4, 24 - fi * 3);
    cg.fillStyle = fi <= 2 ? "#e0f2fe" : "#38bdf8";
    cg.fillRect(mid - Math.max(2, 6 - fi), mid + 6 - colH, Math.max(4, 12 - fi * 2), colH);
    for (let d = 0; d < 6; d++) {
      const da = (Math.PI * 2 * d) / 6 + fi * 0.2;
      cg.fillStyle = "#bae6fd";
      cg.fillRect(mid + Math.cos(da) * (r * 0.75) - 1.5, mid + Math.sin(da) * (r * 0.38) - fi * 2, 3, 3);
    }
  });

  // 7. Elite Boss Abyssal Portal Entrance (6 frames)
  buildSheet("elite_portal", 64, (cg, fi, mid, sz) => {
    const p = fi / 5;
    cg.globalAlpha = 0.88;
    const beamW = Math.max(6, 26 - fi * 2);
    const grad = cg.createLinearGradient(mid, 0, mid, sz);
    grad.addColorStop(0, "rgba(244, 63, 94, 0)");
    grad.addColorStop(0.5, "rgba(244, 63, 94, 0.65)");
    grad.addColorStop(1, "rgba(251, 191, 36, 0.85)");
    cg.fillStyle = grad;
    cg.fillRect(mid - beamW / 2, 0, beamW, sz - 6);
    cg.strokeStyle = fi % 2 === 0 ? "#fde047" : "#f43f5e";
    cg.lineWidth = 2.4;
    cg.beginPath(); cg.ellipse(mid, sz - 12, 14 + p * 14, 7 + p * 7, 0, 0, Math.PI * 2); cg.stroke();
    cg.strokeStyle = "#fda4af";
    cg.lineWidth = 1.6;
    cg.beginPath();
    cg.moveTo(mid - (12 + p * 10), sz - 12); cg.lineTo(mid + (12 + p * 10), sz - 12);
    cg.stroke();
  });

  return VS_ATLAS.fxSheets;
}

function drawFxSheetFrame(ctx2d, sheetKey, prog, sx, sy, drawSize, ang = 0) {
  const frames = VS_ATLAS.fxSheets[sheetKey];
  if (!frames || frames.length === 0) return false;
  const idx = clamp(Math.floor(prog * frames.length), 0, frames.length - 1);
  const img = frames[idx];
  ctx2d.save();
  ctx2d.translate(sx, sy);
  if (ang) ctx2d.rotate(ang);
  ctx2d.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
  ctx2d.restore();
  return true;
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
    if (key.startsWith("hero_")) {
      const chId = key.slice(5);
      const tCol = CHARACTERS[chId]?.color || "#38bdf8";
      const tc = makeOffscreenCanvas(f.w, f.h);
      const tg = tc.getContext("2d");
      tg.imageSmoothingEnabled = false;
      tg.drawImage(c, 0, 0);
      tg.globalCompositeOperation = "source-in";
      tg.fillStyle = tCol;
      tg.fillRect(0, 0, f.w, f.h);
      VS_ATLAS.tint[key] = tc;
      const ch = CHARACTERS[chId];
      if (ch) {
        VS_ATLAS.heroAnim[chId] = {
          idle: [bakeHeroPoseFrame(c, ch, "idle", 0), bakeHeroPoseFrame(c, ch, "idle", 1)],
          walk: [0, 1, 2, 3].map((wi) => bakeHeroPoseFrame(c, ch, "walk", wi)),
          cast: bakeHeroPoseFrame(c, ch, "cast", 0),
          dash: bakeHeroPoseFrame(c, ch, "dash", 0),
          hurt: bakeHeroPoseFrame(c, ch, "hurt", 0)
        };
      }
    }
  }
  ensureFxSheets();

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

  const metaP = fetch("./assets/vampire/atlas.json?v=11.3").then((r) => {
    if (!r.ok) throw new Error(`atlas.json ${r.status}`);
    return r.json();
  });
  const imgP = new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("atlas.png load failed"));
    im.src = "./assets/vampire/atlas.png?v=11.3";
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
    const rows = Math.max(2, VS_ATLAS.meta.rows || 11);
    const col = f.x / (VS_ATLAS.meta.tileSize || 32);
    const row = f.y / (VS_ATLAS.meta.tileSize || 32);
    const px = ((col / (cols - 1)) * 100).toFixed(4);
    const py = ((row / (rows - 1)) * 100).toFixed(4);
    return `<span class="vs-px-ico" style="width:${sizePx}px;height:${sizePx}px;background-size:${cols * 100}% ${rows * 100}%;background-position:${px}% ${py}%" aria-hidden="true"></span>`;
  }
  return fallback;
}

// ===== Feedback Preferences & WebAudio Compressor / Priority Mixer =====
const VS_FEEDBACK_PREFS_KEY = "drama_battle_vs_feedback_v1";
function loadFeedbackPrefs() {
  const def = { version: 1, dmgMode: "full", shakeMode: "full", vfxDensity: "full", audioDensity: "full" };
  try {
    const raw = JSON.parse(localStorage.getItem(VS_FEEDBACK_PREFS_KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        version: 1,
        dmgMode: ["full", "crit", "off"].includes(raw.dmgMode) ? raw.dmgMode : "full",
        shakeMode: ["full", "soft", "off"].includes(raw.shakeMode) ? raw.shakeMode : "full",
        vfxDensity: ["full", "clean"].includes(raw.vfxDensity) ? raw.vfxDensity : "full",
        audioDensity: ["full", "clean", "mute"].includes(raw.audioDensity) ? raw.audioDensity : "full"
      };
    }
  } catch (_e) {}
  return def;
}
function saveFeedbackPrefs(p) {
  try { localStorage.setItem(VS_FEEDBACK_PREFS_KEY, JSON.stringify(p)); } catch (_e) {}
}
let vsFeedbackPrefs = loadFeedbackPrefs();

let vsAudioCtx = null;
let vsAudioBus = null; // { comp, master, sfx, bgm }
let vsActiveVoices = 0;
let vsBgmDuckUntil = 0;
function ensureAudio(sfxCtrl) {
  if (vsFeedbackPrefs.audioDensity === "mute") return null;
  if (sfxCtrl && !sfxCtrl.isEnabled()) return null;
  if (!vsAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      vsAudioCtx = new Ctor();
      const comp = vsAudioCtx.createDynamicsCompressor();
      comp.threshold.value = -6;
      comp.knee.value = 12;
      comp.ratio.value = 12;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      const master = vsAudioCtx.createGain();
      const sfx = vsAudioCtx.createGain();
      const bgm = vsAudioCtx.createGain();
      sfx.connect(comp);
      bgm.connect(comp);
      comp.connect(master);
      master.connect(vsAudioCtx.destination);
      vsAudioBus = { comp, master, sfx, bgm };
    } catch (_e) {
      return null;
    }
  }
  if (vsAudioCtx.state === "suspended") vsAudioCtx.resume().catch(() => {});
  return vsAudioCtx;
}

function canPlayVoice(priority = "p3") {
  if (vsFeedbackPrefs.audioDensity === "mute") return false;
  if (priority === "p0") return true;
  const clean = vsFeedbackPrefs.audioDensity === "clean";
  if (priority === "p1") return vsActiveVoices < (clean ? 10 : 13);
  if (priority === "p2") return vsActiveVoices < (clean ? 8 : 11);
  return vsActiveVoices < (clean ? 5 : 9);
}

function playVsTone(freq, dur = 0.06, type = "triangle", gainVal = 0.055, freqEnd = null, sfxCtrl = null, delay = 0, priority = "p3", busKind = "sfx") {
  if (busKind === "sfx" && !canPlayVoice(priority)) return;
  const ctxA = ensureAudio(sfxCtrl);
  if (!ctxA || !vsAudioBus) return;
  const nowPerf = performance.now();
  if (priority === "p0" && busKind === "sfx") vsBgmDuckUntil = Math.max(vsBgmDuckUntil, nowPerf + 350);
  const cleanScale = (busKind === "sfx" && priority === "p3" && vsFeedbackPrefs.audioDensity === "clean") ? 0.45 : 1;
  const t = ctxA.currentTime + delay;
  const osc = ctxA.createOscillator();
  const gain = ctxA.createGain();
  osc.type = type;
  const jitter = (busKind === "sfx" && (priority === "p2" || priority === "p3")) ? (0.94 + Math.random() * 0.12) : 1;
  osc.frequency.setValueAtTime(Math.max(30, freq * jitter), t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(35, freqEnd * jitter), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal * cleanScale), t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(busKind === "bgm" ? vsAudioBus.bgm : vsAudioBus.sfx);
  if (busKind === "sfx") {
    vsActiveVoices++;
    osc.onended = () => { vsActiveVoices = Math.max(0, vsActiveVoices - 1); };
  }
  osc.start(t);
  osc.stop(t + dur + 0.015);
}

let vsNoiseBuf = null;
const vsSfxLastAt = Object.create(null);
function sfxGate(key, minMs = 55) {
  const now = performance.now();
  const mult = vsFeedbackPrefs.audioDensity === "clean" ? 1.7 : 1;
  if (vsSfxLastAt[key] && now - vsSfxLastAt[key] < minMs * mult) return false;
  vsSfxLastAt[key] = now;
  return true;
}

function getNoiseBuffer(ctxA) {
  if (vsNoiseBuf && vsNoiseBuf.sampleRate === ctxA.sampleRate) return vsNoiseBuf;
  const len = Math.floor(ctxA.sampleRate * 0.4);
  const buf = ctxA.createBuffer(1, len, ctxA.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  vsNoiseBuf = buf;
  return buf;
}

function playVsNoise(dur, filterType, fStart, fEnd, gainVal, sfxCtrl, delay = 0, qVal = 1.5, priority = "p3") {
  if (!canPlayVoice(priority)) return;
  const ctxA = ensureAudio(sfxCtrl);
  if (!ctxA || !vsAudioBus) return;
  const cleanScale = (priority === "p3" && vsFeedbackPrefs.audioDensity === "clean") ? 0.45 : 1;
  const t = ctxA.currentTime + delay;
  const src = ctxA.createBufferSource();
  src.buffer = getNoiseBuffer(ctxA);
  const flt = ctxA.createBiquadFilter();
  flt.type = filterType;
  flt.Q.setValueAtTime(qVal, t);
  flt.frequency.setValueAtTime(fStart, t);
  if (fEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur);
  const gain = ctxA.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal * cleanScale), t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt);
  flt.connect(gain);
  gain.connect(vsAudioBus.sfx);
  vsActiveVoices++;
  src.onended = () => { vsActiveVoices = Math.max(0, vsActiveVoices - 1); };
  src.start(t);
  src.stop(t + dur + 0.02);
}

// Antonio Whip: 3-stage supersonic whip crack + small explosion boom
function playWhipSonicSfx(evo, sfxCtrl) {
  if (!sfxGate("whip", 70)) return;
  playVsNoise(0.055, "bandpass", 620, 2450, 0.065, sfxCtrl, 0, 2.2);
  playVsNoise(0.045, "highpass", 3400, 1200, evo ? 0.11 : 0.09, sfxCtrl, 0.042, 1.0);
  playVsTone(1850, 0.048, "sawtooth", evo ? 0.07 : 0.055, 130, sfxCtrl, 0.042);
  playVsTone(evo ? 175 : 150, 0.12, "triangle", evo ? 0.095 : 0.075, 42, sfxCtrl, 0.048);
  playVsNoise(0.11, "lowpass", 420, 95, evo ? 0.085 : 0.065, sfxCtrl, 0.048, 0.9);
}

function playArcaneSfx(evo, sfxCtrl) {
  if (!sfxGate("wand", 65)) return;
  playVsTone(evo ? 980 : 740, 0.055, "sine", 0.036, 1320, sfxCtrl, 0);
  playVsTone(evo ? 1480 : 1120, 0.06, "triangle", 0.025, 1760, sfxCtrl, 0.02);
}

function playBladeSfx(evo, sfxCtrl) {
  if (!sfxGate("knife", 55)) return;
  playVsNoise(0.045, "highpass", 2800, 1400, 0.042, sfxCtrl, 0, 1.4);
  playVsTone(evo ? 1280 : 960, 0.04, "triangle", 0.032, 460, sfxCtrl, 0);
}

function playHolyChimeSfx(sfxCtrl) {
  if (!sfxGate("bible", 260)) return;
  playVsTone(880, 0.09, "sine", 0.022, 1318, sfxCtrl, 0);
}

function playAxeWhooshSfx(evo, sfxCtrl) {
  if (!sfxGate("axe", 90)) return;
  playVsNoise(0.09, "bandpass", 360, 920, 0.055, sfxCtrl, 0, 1.8);
  playVsTone(evo ? 310 : 225, 0.10, "sawtooth", 0.042, 115, sfxCtrl, 0.01);
}

function playFlaskShatterSfx(evo, sfxCtrl) {
  if (!sfxGate("water", 110)) return;
  playVsNoise(0.065, "highpass", 3100, 950, 0.065, sfxCtrl, 0, 1.2);
  playVsTone(evo ? 1180 : 880, 0.06, "sine", 0.038, 420, sfxCtrl, 0.015);
}

function playFireBlastSfx(evo, sfxCtrl) {
  if (!sfxGate("fire", 85)) return;
  playVsNoise(0.13, "lowpass", 780, 140, evo ? 0.09 : 0.07, sfxCtrl, 0, 0.9);
  playVsTone(evo ? 155 : 210, 0.11, "sawtooth", 0.05, 62, sfxCtrl, 0);
}

function playThunderCrackSfx(evo, sfxCtrl) {
  if (!sfxGate("bolt", 85)) return;
  playVsNoise(0.14, "bandpass", 2200, 260, evo ? 0.095 : 0.075, sfxCtrl, 0, 1.1);
  playVsTone(165, 0.13, "square", 0.05, 48, sfxCtrl, 0.01);
}

function playBossWarnSfx(category, sfxCtrl) {
  if (!sfxGate(`bw_${category}`, 180)) return;
  if (category === "single") {
    playVsTone(540, 0.08, "triangle", 0.065, 760, sfxCtrl, 0);
    playVsTone(680, 0.09, "triangle", 0.065, 960, sfxCtrl, 0.11);
  } else {
    playVsTone(145, 0.28, "sawtooth", 0.05, 390, sfxCtrl, 0);
    playVsNoise(0.24, "bandpass", 280, 880, 0.045, sfxCtrl, 0.02, 2.0);
  }
}

function playBossCastSfx(skillType, sfxCtrl) {
  if (!sfxGate(`bc_${skillType}`, 140)) return;
  if (skillType === "dash") {
    playVsNoise(0.15, "bandpass", 520, 1900, 0.075, sfxCtrl, 0, 1.4);
    playVsTone(195, 0.14, "sawtooth", 0.06, 75, sfxCtrl, 0);
  } else if (skillType === "snipe") {
    playVsTone(1320, 0.09, "sawtooth", 0.06, 260, sfxCtrl, 0);
    playVsNoise(0.08, "highpass", 2400, 700, 0.065, sfxCtrl, 0, 1.2);
  } else if (skillType === "cone") {
    playVsNoise(0.22, "bandpass", 920, 240, 0.09, sfxCtrl, 0, 1.0);
    playVsTone(170, 0.20, "sawtooth", 0.06, 58, sfxCtrl, 0);
  } else if (skillType === "nova") {
    playVsNoise(0.20, "lowpass", 650, 95, 0.10, sfxCtrl, 0, 0.8);
    playVsTone(125, 0.18, "square", 0.065, 42, sfxCtrl, 0);
  } else if (skillType === "summon") {
    playVsTone(250, 0.18, "sine", 0.055, 540, sfxCtrl, 0);
    playVsTone(375, 0.18, "triangle", 0.04, 720, sfxCtrl, 0.06);
  } else {
    playVsTone(330, 0.11, "triangle", 0.05, 165, sfxCtrl, 0);
  }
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
function mountVampireVsClassic(container, ctx) {
  const sprites = buildSpriteBank();
  ensureFxSheets();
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
        <div class="vs-relic-strip" id="vs-relic-slots"></div>
        <div class="vs-buff-strip" id="vs-buff-strip"></div>
      </div>
      <div class="vs-timer-box">
        <div class="vs-timer" id="vs-timer">00:00</div>
        <div class="vs-lv-badge" id="vs-lv-badge">1级</div>
      </div>
      <div class="vs-stat-col">
        <span class="vs-sig-pill" id="vs-sig-chip" hidden>⚔️ 0/5</span>
        <span class="vs-eco-pill" id="vs-eco-pill" hidden>🌋 异变</span>
        <span class="vs-combo-pill" id="vs-combo-pill" hidden>🔥 0 连斩</span>
        <span class="vs-stat-pill boss" id="vs-boss-pill">👑 0/18</span>
        <span class="vs-stat-pill" id="vs-kill-pill">💀 0</span>
        <span class="vs-stat-pill gold" id="vs-gold-pill">🪙 0</span>
        <button type="button" class="vs-mini-btn" id="vs-btn-bgm" title="开关哥特背景音乐">${bgmEnabled ? "🎵" : "🔇"}</button>
        <button type="button" class="vs-mini-btn" id="vs-btn-pause" title="暂停与伤害统计 (P / Esc)">⏸</button>
      </div>
    </div>
    <div class="vs-boss-bar" id="vs-boss-bar" hidden>
      <div class="vs-boss-meta">
        <span id="vs-boss-ico"></span>
        <b id="vs-boss-name">Boss</b>
        <small id="vs-boss-tier"></small>
        <span class="vs-boss-hp-txt" id="vs-boss-hp-txt"></span>
      </div>
      <div class="vs-boss-hp-track"><div class="vs-boss-hp-fill" id="vs-boss-hp-fill"></div></div>
    </div>
  `;

  const waveBannerEl = document.createElement("div");
  waveBannerEl.className = "vs-wave-banner";
  waveBannerEl.hidden = true;

  const coopBanner = document.createElement("div");
  coopBanner.className = "vs-coop-banner";
  coopBanner.hidden = true;

  const eliteIntroEl = document.createElement("div");
  eliteIntroEl.className = "vs-elite-intro";
  eliteIntroEl.hidden = true;

  const modalLayer = document.createElement("div");
  modalLayer.className = "vs-modal-layer";

  const stickHint = document.createElement("div");
  stickHint.className = "vs-stick-ring";
  stickHint.hidden = true;

  wrap.append(canvas, hudTop, waveBannerEl, coopBanner, eliteIntroEl, stickHint, modalLayer);
  container.appendChild(wrap);

  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  const xpFillEl = hudTop.querySelector("#vs-xp-fill");
  const wSlotsEl = hudTop.querySelector("#vs-weapon-slots");
  const pSlotsEl = hudTop.querySelector("#vs-passive-slots");
  const rSlotsEl = hudTop.querySelector("#vs-relic-slots");
  const buffSlotsEl = hudTop.querySelector("#vs-buff-strip");
  const ecoPillEl = hudTop.querySelector("#vs-eco-pill");
  const bossPillEl = hudTop.querySelector("#vs-boss-pill");
  const bossBarEl = hudTop.querySelector("#vs-boss-bar");
  const bossIcoEl = hudTop.querySelector("#vs-boss-ico");
  const bossNameEl = hudTop.querySelector("#vs-boss-name");
  const bossTierEl = hudTop.querySelector("#vs-boss-tier");
  const bossHpTxtEl = hudTop.querySelector("#vs-boss-hp-txt");
  const bossHpFillEl = hudTop.querySelector("#vs-boss-hp-fill");
  const timerEl = hudTop.querySelector("#vs-timer");
  const lvBadgeEl = hudTop.querySelector("#vs-lv-badge");
  const sigChipEl = hudTop.querySelector("#vs-sig-chip");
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
  let bossKills = 0;
  let normalBossKills = 0;
  let eliteBossKills = 0;
  let eliteBossCycle = 0;
  let pendingEliteBossTimer = 0;
  let endlessMode = false;
  let nextBossAt = 30;
  let runGold = 0;
  let level = 1;
  let xp = 0;
  let nextXp = 10;
  let rerollsLeft = 2;
  let freezeTimer = 0;
  let bloodHarvestTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let playerHurtFlash = 0;
  let xpFlashTimer = 0;
  let hitSlowTimer = 0;
  let lastComboStage = 0;
  let dashSkillCount = 0;
  let eliteIntroTimer = 0;
  const GRID_CELL = 84;
  const enemyGrid = new Map();
  const gridBucketPool = [];
  let gridBucketUsed = 0;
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
  let enemyProjectiles = [];
  let bossTelegraphs = [];
  let holyZones = []; // { owner, x, y, r, dmg, evo, life, tickCd }
  let pickups = [];
  let braziers = [];
  let slashedFx = [];
  let lightningFx = [];
  let waterFlasks = [];
  let skillFlashes = [];
  let deathPops = [];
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
  let chestSessionId = 0;
  let chestAnimating = false;
  let skipChestSpinFn = null;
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
    if (!bgmEnabled || !ctx.sfx.isEnabled() || vsFeedbackPrefs.audioDensity === "mute") return;
    bgmTimer = setInterval(() => {
      if (state !== "play" || ctx.isPaused?.() || !bgmEnabled || !ctx.sfx.isEnabled() || vsFeedbackPrefs.audioDensity === "mute") return;
      const nowPerf = performance.now();
      const meP = players[myIdx] || players[0];
      const hpRatio = meP && meP.alive ? meP.hp / Math.max(1, meP.maxHp) : 1;
      const duck = nowPerf < vsBgmDuckUntil ? 0.62 : (hpRatio <= 0.30 ? 0.68 : 1);
      const idx = bgmStep % BGM_LEAD.length;
      const leadNote = BGM_LEAD[idx];
      const bassNote = BGM_BASS[idx];
      playVsTone(midiHz(leadNote), 0.11, "square", 0.022 * duck, null, ctx.sfx, 0, "p3", "bgm");
      if (bassNote > 0) {
        playVsTone(midiHz(bassNote), 0.13, "triangle", 0.032 * duck, null, ctx.sfx, 0, "p3", "bgm");
      }
      bgmStep++;
    }, 125); // 16th-note grid ~ 120 BPM
  }

  function applyShake(dur, mag) {
    const mode = vsFeedbackPrefs.shakeMode;
    if (mode === "off") return;
    const scale = mode === "soft" ? 0.30 : 1.0;
    const nextMag = mag * scale;
    if (shakeTime <= 0 || nextMag >= shakeMag) {
      shakeMag = nextMag;
      shakeTime = Math.max(shakeTime, dur);
    }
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
    const baseMaxHp = 115 + (ch.bonus.maxHp || 0) + (meta.upgrades.maxHp || 0) * 14;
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
      dashMaxCd: 2.8,
      dashReadyFlash: 0,
      dashOrbitBoost: 0,
      dashLeft: 0,
      dashVx: 0,
      dashVy: 0,
      weapons: w,
      passives: {},
      evos: {},
      relics: {},
      limitBreak: {},
      buffs: {},
      buffCapBonus: 0,
      singleBuffCapBonus: {},
      specials: {},
      unlimitCount: 0,
      overloadHits: 0,
      guaranteedSpecials: 0,
      revives: 0,
      pulse: 0,
      trail: [],
      dustCd: 0,
      slowTimer: 0,
      relicNovaCd: 2.0,
      relicFrostCd: 2.8,
      lockTargetId: null,
      sigKills: 0,
      sigStacks: 0,
      sigTimer: 0,
      sigGems: 0,
      sigHits: 0,
      sigHitCd: 0,
      sigTickCd: 6.0,
      stepDist: 0,
      lamaStacks: 0,
      overhealCd: 0,
      mainAwakened: false,
      castAnim: 0,
      animTick: 0,
      damageDone: d,
      cooldowns: { whip: 0.35, wand: 0.45, knife: 0.3, garlic: 0.2, lightning: 0.9, axe: 0.6, cross: 0.7, water: 0.5, firewand: 0.8 },
      whipStep: 0
    };
  }

  function applyRelicToPlayer(p, relicId) {
    if (!p || !RELICS[relicId]) return;
    if (!p.relics) p.relics = {};
    const cur = p.relics[relicId] || 0;
    if (cur >= 2) {
      runGold += 45;
      return;
    }
    p.relics[relicId] = cur + 1;
    p.pulse = 0.28;
    if (relicId === "iron_aegis") {
      p.maxHp += 35;
      p.hp = p.maxHp;
    } else if (relicId === "immortal_ankh") {
      p.maxHp += 75;
      p.hp = Math.min(p.maxHp, p.hp + 75);
      p.revives = (p.revives || 0) + 1;
    }
  }

  function getWeaponLimitBonus(p, wId) {
    const lb = p?.limitBreak?.[wId] || 0;
    return {
      lv: lb,
      dmgMult: 1 + lb * 0.10,
      areaMult: 1 + lb * 0.04,
      extraAmt: Math.min(2, Math.floor(lb / 3))
    };
  }

  function getBuffCap(p, buffId) {
    const def = PLAYER_BUFFS[buffId];
    if (!def) return 3;
    return def.baseCap + (p?.buffCapBonus || 0) + (p?.singleBuffCapBonus?.[buffId] || 0);
  }

  function getStatCaps(p) {
    const seal = p?.specials?.unlimit_seal || 0;
    const single = p?.specials?.unlimit_single || 0;
    const hg = Math.min(2, p?.relics?.void_hourglass || 0);
    return {
      might: STAT_CAP_BASE.might + seal * 0.75 + single * 0.32,
      cdMin: Math.max(0.28, STAT_CAP_BASE.cdMin - seal * 0.08 - single * 0.03 - hg * 0.04),
      area: STAT_CAP_BASE.area + seal * 0.38 + single * 0.16,
      amount: STAT_CAP_BASE.amount + seal + Math.floor(single / 2),
      speedMult: STAT_CAP_BASE.speedMult + seal * 0.20 + single * 0.08,
      critChance: Math.min(0.85, STAT_CAP_BASE.critChance + seal * 0.14 + single * 0.06),
      armorMin: Math.max(0.35, STAT_CAP_BASE.armorMin - seal * 0.08),
      bossDmg: STAT_CAP_BASE.bossDmg + seal * 0.25 + single * 0.10
    };
  }

  function getPlayerStats(p) {
    const ch = CHARACTERS[p.charId] || CHARACTERS.antonio;
    const ps = p.passives || {};
    const rl = p.relics || {};
    const bf = p.buffs || {};
    const sp = p.specials || {};
    const mDef = currentMapDef();
    const caps = getStatCaps(p);
    const slowMult = p.slowTimer > 0 ? 0.72 : 1;

    const chBonusMight = p.charId === "antonio"
      ? (p.sigStacks || 0) * 0.05
      : p.charId === "lama"
        ? (p.lamaStacks || 0) * 0.06
        : 0;
    const chBonusCd = p.charId === "imelda" && p.sigTimer > 0 ? 0.12 : 0;
    const chBonusAmt = p.charId === "imelda" && p.sigTimer > 0 ? 1 : 0;
    const chBonusCrit = p.charId === "lama" && (p.hp / Math.max(1, p.maxHp)) < 0.45 ? 0.16 : 0;
    const hasOrbital = (p.weapons?.bible || 0) > 0 || (p.weapons?.garlic || 0) > 0 || (p.weapons?.water || 0) > 0;
    const chArmorRed = p.charId === "pasqualina" && hasOrbital ? 0.12 : 0;

    const rawMight = 1 + (ch.bonus.might || 0) + chBonusMight + (meta.upgrades.might || 0) * 0.05 + (ps.bracer || 0) * 0.05 + (ps.spinach || 0) * 0.09
      + (rl.blood_chalice || 0) * 0.12 + (rl.dragon_heart || 0) * 0.20 + (rl.reaper_sigil || 0) * 0.28 + (rl.chaos_orb || 0) * 0.24
      + (bf.blood_frenzy || 0) * 0.11;
    const relicCdFactor = Math.max(0.60, 1 - (rl.void_hourglass || 0) * 0.10 - (rl.chaos_orb || 0) * 0.10);
    const rawCd = (1 - (ch.bonus.cdBonus || 0) - chBonusCd - (ps.empty_tome || 0) * 0.06 - (bf.haste_tempo || 0) * 0.06) * relicCdFactor;
    const rawSpeedMult = 1 + (ch.bonus.speedMult || 0) + (meta.upgrades.speed || 0) * 0.04 + (rl.swift_boots || 0) * 0.10 + (bf.haste_tempo || 0) * 0.05;
    const rawArea = 1 + (ch.bonus.areaMult || 0) + (ps.spellbinder || 0) * 0.08 + (ps.candelabrador || 0) * 0.10
      + (rl.titan_gauntlet || 0) * 0.18 + (rl.chaos_orb || 0) * 0.16 + (bf.colossus_domain || 0) * 0.11;
    const rawAmt = (ch.bonus.amount || 0) + chBonusAmt + (ps.duplicator || 0) + (rl.astral_codex || 0) + (rl.chaos_orb || 0) + Math.floor((bf.barrage_matrix || 0) / 2);
    const rawCrit = 0.06 + chBonusCrit + (ps.clover || 0) * 0.05 + (rl.storm_crown || 0) * 0.10 + (bf.blood_frenzy || 0) * 0.04;
    const rawArmor = 1 - chArmorRed - (rl.iron_aegis || 0) * 0.10 - (bf.iron_bastion || 0) * 0.06;
    const rawBossDmg = (1 + (rl.frost_core || 0) * 0.14) * ((rl.reaper_sigil || 0) > 0 ? 1.12 : 1);

    const glassMight = (sp.glass_cannon || 0) * 0.22;
    const glassCrit = (sp.glass_cannon || 0) * 0.12;
    const speedMult = Math.min(caps.speedMult, rawSpeedMult);
    const harvestMult = bloodHarvestTimer > 0 ? 2.0 : 1.0;

    return {
      might: Math.min(caps.might, rawMight) + glassMight,
      cooldownMult: Math.max(caps.cdMin, rawCd),
      speed: 152 * speedMult * slowMult,
      area: Math.min(caps.area, rawArea),
      projSpeed: 1 + (ps.bracer || 0) * 0.12 + (rl.astral_codex || 0) * 0.18 + (bf.barrage_matrix || 0) * 0.12,
      amount: Math.min(caps.amount, rawAmt),
      magnet: 70 + (meta.upgrades.magnet || 0) * 20 + (ps.attractorb || 0) * 32,
      regen: (ch.bonus.regen || 0) + (ps.pummarola || 0) * 0.6 + (bf.iron_bastion || 0) * 0.35,
      critChance: Math.min(0.90, Math.min(caps.critChance, rawCrit) + glassCrit),
      luck: (ps.clover || 0) * 0.10,
      xpMult: (1 + (ch.bonus.xpMult || 0) + (mDef.xpBonus || 0) + (bf.gilded_greed || 0) * 0.14) * harvestMult,
      greed: 1 + (meta.upgrades.greed || 0) * 0.12 + (mDef.goldBonus || 0) + (bf.gilded_greed || 0) * 0.18,
      kbMult: 1 + (rl.titan_gauntlet || 0) * 0.25 + (bf.colossus_domain || 0) * 0.14,
      armorMult: Math.max(caps.armorMin, rawArmor),
      dashCdMult: Math.pow(0.82, rl.swift_boots || 0),
      bossDmgMult: Math.min(caps.bossDmg, rawBossDmg),
      caps,
      raw: { might: rawMight + glassMight, cdMin: rawCd, area: rawArea, amount: rawAmt, critChance: rawCrit + glassCrit },
      capped: {
        might: rawMight >= caps.might - 0.001,
        cd: rawCd <= caps.cdMin + 0.001,
        area: rawArea >= caps.area - 0.001,
        amount: rawAmt >= caps.amount,
        crit: rawCrit >= caps.critChance - 0.001
      }
    };
  }

  function getSpawnEcoModifiers() {
    let bf = 0, ht = 0, cd = 0, gg = 0, ib = 0, bm = 0;
    let seals = 0, singleEx = 0, glass = 0, overload = 0, chrono = 0, oracle = 0;
    for (const p of players) {
      const b = p.buffs || {};
      const s = p.specials || {};
      bf += b.blood_frenzy || 0;
      ht += b.haste_tempo || 0;
      cd += b.colossus_domain || 0;
      gg += b.gilded_greed || 0;
      ib += b.iron_bastion || 0;
      bm += b.barrage_matrix || 0;
      seals += s.unlimit_seal || 0;
      singleEx += s.unlimit_single || 0;
      glass += s.glass_cannon || 0;
      overload += s.arcane_overload || 0;
      chrono += s.chrono_reversal || 0;
      oracle += s.oracle_deck || 0;
    }
    const singleScale = 1 + singleEx * 0.35;
    const harvestActive = bloodHarvestTimer > 0;
    const spawnRateMult = (1 + bf * 0.14 * singleScale + bm * 0.12) * (harvestActive ? 1.65 : 1);
    const enemyCapBonus = Math.round(bm * 18 * singleScale + (harvestActive ? 25 : 0));
    const hpMult = (1 + gg * 0.13 * singleScale + seals * 0.22) * (1 + overload * 0.15);
    const spdMult = 1 + bf * 0.05 * singleScale + glass * 0.10;
    const dmgMult = 1 + ib * 0.12 * singleScale;
    const eliteChanceBonus = cd * 0.028 * singleScale + seals * 0.032;
    const bossCdMult = Math.max(0.62, 1 - ht * 0.07 * singleScale);
    const bossRageThreshold = chrono > 0 ? 0.62 : 0.50;
    const swarmAccel = Math.max(0.60, 1 - ht * 0.12 * singleScale);
    const lootBonus = gg * 0.20 + glass * 0.35 + seals * 0.15;
    const tags = [];
    if (bf > 0) tags.push(`🩸血怒:刷怪+${Math.round(bf * 14 * singleScale)}%`);
    if (ht > 0) tags.push(`⚡疾影:Boss冷却-${Math.round(ht * 7 * singleScale)}%`);
    if (cd > 0) tags.push(`🌀巨域:精英+${Math.round(cd * 22 * singleScale)}%`);
    if (gg > 0) tags.push(`👑贪婪:怪血+${Math.round(gg * 13 * singleScale)}%`);
    if (ib > 0) tags.push(`🛡️铁壁:怪伤+${Math.round(ib * 12 * singleScale)}%`);
    if (bm > 0) tags.push(`✨矩阵:怪上限+${Math.round(bm * 18)}`);
    if (seals > 0) tags.push(`🔓破界×${seals}:Boss血+${seals * 22}%`);
    if (glass > 0) tags.push(`🗡️狂刃:怪速+10%`);
    if (overload > 0) tags.push(`⚡过载:韧性+15%`);
    if (chrono > 0) tags.push(`⏳回溯:62%狂暴`);
    if (harvestActive) tags.push(`🌕狂欢(${Math.ceil(bloodHarvestTimer)}s)`);
    return {
      bf, ht, cd, gg, ib, bm, seals, overload, chrono, oracle, harvestActive,
      spawnRateMult, enemyCapBonus, hpMult, spdMult, dmgMult,
      eliteChanceBonus, bossCdMult, bossRageThreshold, swarmAccel, lootBonus,
      weightFast: 1 + bf * 0.25,
      weightHeavy: 1 + cd * 0.30,
      weightCaster: 1 + ib * 0.25 + overload * 0.20,
      summaryTags: tags
    };
  }

  function clearChestTimers() {
    chestSessionId++;
    chestAnimating = false;
    skipChestSpinFn = null;
    if (activeChestTimer) { clearTimeout(activeChestTimer); activeChestTimer = null; }
    while (chestRevealTimers.length) {
      const h = chestRevealTimers.pop();
      clearTimeout(h);
      clearInterval(h);
    }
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
    bossKills = 0;
    normalBossKills = 0;
    eliteBossKills = 0;
    eliteBossCycle = 0;
    pendingEliteBossTimer = 0;
    endlessMode = false;
    nextBossAt = 30;
    runGold = 0;
    level = 1;
    xp = 0;
    nextXp = 10;
    rerollsLeft = 2;
    freezeTimer = 0;
    bloodHarvestTimer = 0;
    shakeTime = 0;
    shakeMag = 0;
    playerHurtFlash = 0;
    xpFlashTimer = 0;
    hitSlowTimer = 0;
    lastComboStage = 0;
    dashSkillCount = 0;
    enemyGrid.clear();
    nextEnemyId = 1;
    spawnAccum = 0;
    nextBossIdx = 0;
    nextSwarmIdx = 0;
    eliteFirstSpawned = false;
    comboKills = 0;
    comboTimer = 0;
    bannerTimer = 0;
    waveBannerEl.hidden = true;
    eliteIntroTimer = 0;
    eliteIntroEl.hidden = true;
    bossBarEl.hidden = true;
    activeLevelState = null;
    clearChestTimers();

    enemies = [];
    projectiles = [];
    enemyProjectiles = [];
    bossTelegraphs = [];
    holyZones = [];
    pickups = [];
    braziers = [];
    slashedFx = [];
    lightningFx = [];
    waterFlasks = [];
    skillFlashes = [];
    deathPops = [];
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
        slot.className = "vs-slot" + (entry.evo ? " evo" : "") + (entry.lb ? " lb" : "");
        slot.title = entry.title;
        const badge = entry.lb ? `+${entry.lb}` : entry.evo ? "满" : entry.lv;
        slot.innerHTML = `<span>${atlasIconHtml(entry.atlasKey, entry.icon, 17)}</span><small>${badge}</small>`;
      } else {
        slot.className = "vs-slot empty" + (isWeapon ? "" : " passive");
      }
      el.appendChild(slot);
    }
  }

  function renderRelicStrip(el, relicsMap) {
    el.innerHTML = "";
    for (const [id, cnt] of Object.entries(relicsMap || {})) {
      const def = RELICS[id];
      if (!def || cnt <= 0) continue;
      const chip = document.createElement("div");
      chip.className = `vs-relic-slot t${def.tier}`;
      chip.title = `[T${def.tier}] ${def.name}：${def.desc}${cnt > 1 ? ` (×${cnt})` : ""}`;
      chip.innerHTML = `<span>${atlasIconHtml(def.atlasKey, def.icon, 15)}</span>${cnt > 1 ? `<small>×${cnt}</small>` : ""}`;
      el.appendChild(chip);
    }
  }

  function renderBuffStrip(el, p) {
    if (!el) return;
    el.innerHTML = "";
    if (!p) return;
    for (const [id, lv] of Object.entries(p.buffs || {})) {
      const def = PLAYER_BUFFS[id];
      if (!def || lv <= 0) continue;
      const cap = getBuffCap(p, id);
      const isMax = lv >= cap;
      const isUnlim = cap > def.baseCap;
      const chip = document.createElement("div");
      chip.className = "vs-buff-chip" + (isMax ? " maxed" : "") + (isUnlim ? " unlim" : "");
      chip.title = `${def.name} (${lv}/${cap}层)：${def.desc} | 刷怪影响：${def.spawnImpact}`;
      chip.innerHTML = `<span>${def.icon}</span><span>${lv}/${cap}${isUnlim ? "🔓" : isMax ? " MAX" : ""}</span>`;
      el.appendChild(chip);
    }
    for (const [sid, cnt] of Object.entries(p.specials || {})) {
      const sdef = SPECIAL_CARDS[sid];
      if (!sdef || cnt <= 0) continue;
      const chip = document.createElement("div");
      chip.className = "vs-buff-chip" + (sdef.category === "unlimit" ? " unlim" : "");
      chip.title = `${sdef.name}${cnt > 1 ? ` ×${cnt}` : ""}：${sdef.desc} | ${sdef.spawnImpact}`;
      chip.innerHTML = `<span>${sdef.icon}</span><span>${cnt > 1 ? `×${cnt}` : sdef.category === "unlimit" ? "破" : "特"}</span>`;
      el.appendChild(chip);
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
    bossPillEl.textContent = endlessMode ? `👑 无尽${bossKills}` : `👑 ${Math.min(BOSS_GAUNTLET.length, bossKills)}/${BOSS_GAUNTLET.length}`;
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
        const lb = me.limitBreak?.[id] || 0;
        return {
          icon: evo ? def.evoIcon : def.icon,
          atlasKey: `${evo ? "evo" : "wpn"}_${id}`,
          lv, evo, lb,
          title: lb > 0 ? `${def.evoName}（极限突破 +${lb}）` : evo ? `${def.evoName}（已进化）` : `${def.name} ${lv}/${def.maxLv}级`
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
      renderRelicStrip(rSlotsEl, me.relics);
      renderBuffStrip(buffSlotsEl, me);

      // Character Signature Passive Status Capsule
      const mCh = CHARACTERS[me.charId];
      if (mCh?.sig && state !== "start") {
        sigChipEl.hidden = false;
        let activeNow = false;
        let label = "";
        if (me.charId === "antonio") {
          activeNow = (me.sigStacks || 0) > 0;
          label = `${mCh.icon} 战意 ${me.sigStacks || 0}/5`;
        } else if (me.charId === "imelda") {
          activeNow = (me.sigTimer || 0) > 0;
          label = activeNow ? `${mCh.icon} 共鸣 ${me.sigTimer.toFixed(1)}s` : `${mCh.icon} 魔石 ${me.sigGems || 0}/15`;
        } else if (me.charId === "gennaro") {
          const pctStep = Math.min(100, Math.round(((me.stepDist || 0) / 240) * 100));
          activeNow = pctStep >= 75;
          label = `${mCh.icon} 影刃 ${pctStep}%`;
        } else if (me.charId === "pasqualina") {
          activeNow = (me.sigHits || 0) >= 8;
          label = `${mCh.icon} 星爆 ${me.sigHits || 0}/12`;
        } else if (me.charId === "lama") {
          const lowHp = me.hp / Math.max(1, me.maxHp) < 0.45;
          activeNow = (me.lamaStacks || 0) > 0 || lowHp;
          label = `${mCh.icon} 嗜血 +${(me.lamaStacks || 0) * 6}%${lowHp ? "·狂暴" : ""}`;
        } else {
          const cd = Math.max(0, me.sigTickCd || 0);
          activeNow = cd <= 0.6;
          label = cd <= 0.6 ? `${mCh.icon} 圣佑就绪` : `${mCh.icon} 圣佑 ${cd.toFixed(1)}s`;
        }
        sigChipEl.textContent = label;
        sigChipEl.title = `${mCh.sig.name}：${mCh.sig.desc}`;
        sigChipEl.classList.toggle("is-active", activeNow);
      } else {
        sigChipEl.hidden = true;
      }
    }

    const eco = getSpawnEcoModifiers();
    if (eco.summaryTags.length > 0 && state !== "start") {
      ecoPillEl.hidden = false;
      ecoPillEl.textContent = `🌋 怪潮:${eco.summaryTags.length}异变 (血×${eco.hpMult.toFixed(2)} 速×${eco.spawnRateMult.toFixed(2)})`;
      ecoPillEl.title = eco.summaryTags.join(" | ");
    } else {
      ecoPillEl.hidden = true;
    }

    // Active Boss Bar (Prioritizes Final Awakened & Elite Bosses, handles Phase Invuln & No-HP Progress Bar)
    const bosses = enemies.filter((e) => e.boss);
    if (bosses.length > 0 && state !== "start") {
      const bossPriority = (x) => (x.isFinalAwakened && !x.isBossClone ? 2 : x.isEliteBoss && !x.isBossClone ? 1 : 0);
      bosses.sort((a, b) =>
        (bossPriority(b) - bossPriority(a))
        || ((a.isBossClone ? 1 : 0) - (b.isBossClone ? 1 : 0))
        || ((ENEMY_TYPES[b.t]?.bossTier || 1) - (ENEMY_TYPES[a.t]?.bossTier || 1))
        || (a.hp - b.hp)
      );
      const b = bosses[0];
      const def = ENEMY_TYPES[b.t] || ENEMY_TYPES[6];
      const tier = def.bossTier || 1;
      const tierMeta = CHEST_TIERS[tier] || CHEST_TIERS[1];
      const traitDef = b.eliteTrait ? ELITE_BOSS_TRAITS.find((x) => x.id === b.eliteTrait) : null;
      bossBarEl.hidden = false;
      bossBarEl.className = `vs-boss-bar t${tier}${b.isFinalAwakened ? " is-final-boss" : ""}${b.isEliteBoss ? " is-elite-boss" : ""}${b.invulnTimer > 0 ? " is-invuln" : ""}${b.isProgressBoss ? " is-progress" : ""}${b.aegisHp > 0 ? " is-aegis" : ""}${b.enraged ? " raged" : ""}`;
      bossIcoEl.innerHTML = atlasIconHtml(`enemy_${b.t}`, "👑", 18);
      if (b.isFinalAwakened) {
        const ph = b.finalPhase || 1;
        const pName = ph >= 3 ? "终焉沙漏" : ph === 2 ? "虚空相位" : "终焉收割者";
        const stateTag = b.invulnTimer > 0 ? " [无敌]" : ph >= 3 ? " [纯进度]" : ph === 2 ? " [二阶段]" : "";
        bossNameEl.textContent = `【最终Boss·${pName}】${def.name}${stateTag}`;
        bossTierEl.textContent = ph >= 3 ? "📊 纯进度条" : ph === 2 ? "🛡️ 短暂无敌" : "👑 一阶段";
      } else if (b.isEliteBoss) {
        const stateTag = b.stunTimer > 0 ? " [破防眩晕]" : b.surgeTimer > 0 ? " [极速域]" : b.enraged ? " [狂暴]" : "";
        bossNameEl.textContent = `【精英Boss】${def.name} · ${traitDef?.name || "异变"}${stateTag}`;
        bossTierEl.textContent = `${traitDef?.icon || "💠"} ${traitDef?.tag || "精英"}`;
      } else {
        bossNameEl.textContent = `${def.name}${def.title ? ` · ${def.title}` : ""}${b.enraged ? " [狂暴]" : ""}`;
        bossTierEl.textContent = tierMeta.tag;
      }
      if (b.isProgressBoss) {
        const progPct = clamp(b.sealProgress || 0, 0, 100);
        bossHpTxtEl.textContent = `📊 破印 ${progPct.toFixed(1)}% / 100%（击打/⚡晶核）`;
        bossHpFillEl.style.width = `${progPct.toFixed(1)}%`;
      } else if (b.invulnTimer > 0) {
        const pctHp = clamp((b.hp / Math.max(1, b.mhp)) * 100, 0, 100);
        bossHpTxtEl.textContent = `🛡️ 相位无敌中 (${b.invulnTimer.toFixed(1)}s) · ${Math.max(0, Math.ceil(b.hp))} / ${Math.ceil(b.mhp)}`;
        bossHpFillEl.style.width = `${pctHp.toFixed(1)}%`;
      } else if (b.aegisHp > 0) {
        const pctHp = clamp((b.hp / Math.max(1, b.mhp)) * 100, 0, 100);
        bossHpTxtEl.textContent = `🩸 血盾 ${Math.ceil(b.aegisHp)} · ${Math.max(0, Math.ceil(b.hp))} / ${Math.ceil(b.mhp)}`;
        bossHpFillEl.style.width = `${pctHp.toFixed(1)}%`;
      } else {
        const pctHp = clamp((b.hp / Math.max(1, b.mhp)) * 100, 0, 100);
        bossHpTxtEl.textContent = `${Math.max(0, Math.ceil(b.hp))} / ${Math.ceil(b.mhp)}`;
        bossHpFillEl.style.width = `${pctHp.toFixed(1)}%`;
      }
    } else {
      bossBarEl.hidden = true;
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
  function buildPrefsBarHtml() {
    const btn = (key, val, txt) => `<button type="button" class="vs-pref-btn${vsFeedbackPrefs[key] === val ? " active" : ""}" data-pref="${key}:${val}">${txt}</button>`;
    return `
      <div class="vs-prefs-bar">
        <div class="vs-pref-group"><span>🔢 飘字:</span>${btn("dmgMode", "full", "全部")}${btn("dmgMode", "crit", "仅暴击")}${btn("dmgMode", "off", "关")}</div>
        <div class="vs-pref-group"><span>📳 震屏:</span>${btn("shakeMode", "full", "强")}${btn("shakeMode", "soft", "柔")}${btn("shakeMode", "off", "关")}</div>
        <div class="vs-pref-group"><span>✨ 特效:</span>${btn("vfxDensity", "full", "全开")}${btn("vfxDensity", "clean", "精简")}</div>
        <div class="vs-pref-group"><span>🔊 音效:</span>${btn("audioDensity", "full", "完整")}${btn("audioDensity", "clean", "降噪")}${btn("audioDensity", "mute", "静音")}</div>
      </div>
    `;
  }

  function bindPrefsBar(rootEl) {
    rootEl.querySelectorAll("[data-pref]").forEach((el) => {
      el.onclick = () => {
        const [k, v] = String(el.dataset.pref || "").split(":");
        if (!k || !v) return;
        vsFeedbackPrefs[k] = v;
        saveFeedbackPrefs(vsFeedbackPrefs);
        if (k === "audioDensity") {
          if (v === "mute") stopBgm();
          else if (state === "play" && bgmEnabled) startBgm();
        }
        el.closest(".vs-prefs-bar").outerHTML = buildPrefsBarHtml();
        bindPrefsBar(rootEl);
      };
    });
  }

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
        <button type="button" class="vs-char-card compact${active}" data-char="${c.id}" style="--vs-hero-col:${c.color}">
          <div class="vs-char-head">
            <span class="vs-char-icon">${atlasIconHtml(`hero_${c.id}`, c.icon, 26)}</span>
            <div><strong>${c.name}</strong><small>${c.title}</small></div>
            <span class="vs-char-tag">${c.roleTag}</span>
          </div>
          <div class="vs-char-w">${atlasIconHtml(`wpn_${wDef.id}`, wDef.icon, 14)} ${wDef.name} → ${atlasIconHtml(`evo_${wDef.id}`, wDef.evoIcon, 14)} ${wDef.evoName}</div>
          <div class="vs-char-desc">${c.desc}</div>
          <div class="vs-char-badges">
            <div class="vs-char-b"><b>被动·${c.sig.name}:</b> ${c.sig.desc}</div>
            <div class="vs-char-b dash"><b>空格:</b> ${c.dashDesc}</div>
          </div>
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
        ${buildPrefsBarHtml()}
      </div>
    `;
    bindPrefsBar(modalLayer);

    modalLayer.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => {
        startTab = b.dataset.tab;
        renderStartModal();
      };
    });
    modalLayer.querySelectorAll("[data-map]").forEach((b) => {
      b.onclick = () => {
        chosenMapId = b.dataset.map;
        playVsTone(540, 0.05, "triangle", 0.06, 720, ctx.sfx, 0, "p1");
        renderStartModal();
      };
    });
    modalLayer.querySelectorAll("[data-char]").forEach((btn) => {
      btn.onclick = () => {
        chosenCharId = btn.dataset.char;
        if (chosenCharId === "antonio") playWhipSonicSfx(false, ctx.sfx);
        else if (chosenCharId === "imelda") playArcaneSfx(false, ctx.sfx);
        else if (chosenCharId === "gennaro") playBladeSfx(false, ctx.sfx);
        else if (chosenCharId === "pasqualina") playHolyChimeSfx(ctx.sfx);
        else if (chosenCharId === "lama") playAxeWhooshSfx(false, ctx.sfx);
        else playFlaskShatterSfx(false, ctx.sfx);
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

  // ===== Upgrade Choices, Two-Way Buffs, Special Cards & Reroll =====
  function pickWeightedEntry(list) {
    if (!list || list.length === 0) return null;
    const totalW = list.reduce((s, x) => s + (x.weight || 1), 0);
    let r = Math.random() * totalW;
    let idx = 0;
    for (let i = 0; i < list.length; i++) {
      r -= (list[i].weight || 1);
      if (r <= 0) { idx = i; break; }
    }
    return list.splice(idx, 1)[0];
  }

  function buildUpgradeChoicesForPlayer(p, mode = "auto") {
    const equipPool = [];
    const buffPool = [];
    const specialPool = [];
    const wKeys = Object.keys(p.weapons);
    const pKeys = Object.keys(p.passives);

    for (const def of Object.values(WEAPONS)) {
      const curLv = p.weapons[def.id] || 0;
      if ((curLv > 0 || wKeys.length < 6) && curLv < def.maxLv) {
        const nextLv = curLv + 1;
        const hasPair = !!p.passives[def.passiveReq];
        const pairPass = PASSIVES[def.passiveReq];
        equipPool.push({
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
        equipPool.push({
          kind: "passive", id: def.id, icon: def.icon, atlasKey: PASSIVE_ATLAS_KEYS[def.id] || "", name: def.name, lv: nextLv,
          isNew: curLv === 0,
          evoHint: `可进化 ${pairW.icon}${pairW.name}${hasW ? " ✓可凑对" : ""}`,
          desc: def.desc,
          weight: hasW ? 4 : 2
        });
      }
    }

    let cappedBuffCount = 0;
    for (const b of Object.values(PLAYER_BUFFS)) {
      const curLv = p.buffs?.[b.id] || 0;
      const cap = getBuffCap(p, b.id);
      if (curLv >= cap) {
        cappedBuffCount++;
        continue;
      }
      const nextLv = curLv + 1;
      buffPool.push({
        kind: "buff", id: b.id, icon: b.icon, atlasKey: "", name: b.name,
        lv: nextLv, curLv, cap, isNew: curLv === 0, unleashed: cap > b.baseCap,
        desc: b.desc,
        impact: `刷怪影响：${b.spawnImpact}`,
        evoHint: `叠层 ${nextLv}/${cap}（${cap > b.baseCap ? "🔓已破限" : "基础有上限"}）`,
        weight: curLv > 0 ? 3.5 : 2.5
      });
    }

    for (const s of Object.values(SPECIAL_CARDS)) {
      const picks = p.specials?.[s.id] || 0;
      if (picks >= s.maxPicks) continue;
      let w = s.category === "unlimit" ? (cappedBuffCount > 0 ? 6 : 2.2) : 2.4;
      if (mode === "unlimit" && s.category === "unlimit") w = 24;
      specialPool.push({
        kind: "special", id: s.id, category: s.category, badge: s.badge,
        icon: s.icon, atlasKey: "", name: s.name,
        lv: picks + 1, maxPicks: s.maxPicks, isNew: picks === 0,
        desc: s.desc,
        impact: s.spawnImpact,
        evoHint: `特殊卡 · 本局可拿 ${picks + 1}/${s.maxPicks} 次`,
        weight: w
      });
    }

    const picked = [];
    const usedKeys = new Set();
    const pushUnique = (item) => {
      if (!item) return false;
      const key = `${item.kind}:${item.id}`;
      if (usedKeys.has(key)) return false;
      usedKeys.add(key);
      picked.push(item);
      return true;
    };

    if (mode === "unlimit") {
      const unlimOnly = specialPool.filter((x) => x.category === "unlimit");
      if (unlimOnly.length > 0) pushUnique(pickWeightedEntry(unlimOnly));
      if (specialPool.length > 0) pushUnique(pickWeightedEntry(specialPool));
    }

    // Slot 1: Equipment card
    if (picked.length < 3) pushUnique(pickWeightedEntry(equipPool));

    // Slot 2: Two-way Player Buff (or Unlimit Special Card if all buffs reached cap!)
    if (picked.length < 3) {
      if (buffPool.length > 0) {
        pushUnique(pickWeightedEntry(buffPool));
      } else {
        const unlimList = specialPool.filter((x) => x.category === "unlimit" && !usedKeys.has(`special:${x.id}`));
        pushUnique(pickWeightedEntry(unlimList) || pickWeightedEntry(specialPool));
      }
    }

    // Slot 3: Special Card on guaranteed / odd levels >=3 / capped prompt / chance, else remaining equip/buff
    const wantSpecial = mode === "special"
      || mode === "unlimit"
      || (p.guaranteedSpecials || 0) > 0
      || (cappedBuffCount > 0 && Math.random() < 0.72)
      || (level >= 3 && level % 2 === 1)
      || Math.random() < 0.36;
    if (picked.length < 3 && wantSpecial && specialPool.length > 0) {
      const spPick = pickWeightedEntry(specialPool.filter((x) => !usedKeys.has(`special:${x.id}`)));
      if (pushUnique(spPick) && mode === "auto" && (p.guaranteedSpecials || 0) > 0) {
        p.guaranteedSpecials--;
      }
    }

    const fallbackPool = [...equipPool, ...buffPool, ...specialPool];
    while (picked.length < 3 && fallbackPool.length > 0) {
      const item = pickWeightedEntry(fallbackPool);
      if (!item) break;
      pushUnique(item);
    }

    if (picked.length === 0) {
      return [
        { kind: "bonus_chicken", id: "bonus_chicken", icon: "🍗", atlasKey: "chicken", name: "香烤整鸡", lv: 1, isNew: false, evoHint: "满槽补给", desc: "立即回复 45 点生命值", weight: 1 },
        { kind: "bonus_gold", id: "bonus_gold", icon: "🪙", atlasKey: "coin", name: "血月钱袋", lv: 1, isNew: false, evoHint: "满槽赏金", desc: "立刻获得 +35 金币收入金库", weight: 1 }
      ];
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
        p.maxHp += 20;
        p.hp = Math.min(p.maxHp, p.hp + 20);
      }
    } else if (choice.kind === "buff") {
      if (!p.buffs) p.buffs = {};
      const cap = getBuffCap(p, choice.id);
      p.buffs[choice.id] = Math.min(cap, (p.buffs[choice.id] || 0) + 1);
      if (choice.id === "iron_bastion") {
        p.maxHp += 22;
        p.hp = Math.min(p.maxHp, p.hp + 22);
      }
      const bDef = PLAYER_BUFFS[choice.id];
      if (bDef) {
        floats.push({ x: p.x, y: p.y - 24, txt: `${bDef.icon} ${bDef.name} ${p.buffs[choice.id]}/${cap}`, col: "#34d399", life: 1.15, vy: -22 });
      }
    } else if (choice.kind === "special") {
      if (!p.specials) p.specials = {};
      p.specials[choice.id] = (p.specials[choice.id] || 0) + 1;
      const sId = choice.id;
      if (sId === "unlimit_seal") {
        p.buffCapBonus = (p.buffCapBonus || 0) + 2;
        p.unlimitCount = (p.unlimitCount || 0) + 1;
        showWaveBanner("🔓 破界密诏生效！所有增益上限 +2，属性硬上限全面解放！");
        playVsTone(587, 0.22, "triangle", 0.09, 1174, ctx.sfx);
      } else if (sId === "unlimit_single") {
        if (!p.singleBuffCapBonus) p.singleBuffCapBonus = {};
        if (!p.buffs) p.buffs = {};
        let targetId = "blood_frenzy";
        let bestScore = -1;
        for (const bid of Object.keys(PLAYER_BUFFS)) {
          const lv = p.buffs[bid] || 0;
          const cap = getBuffCap(p, bid);
          const sc = lv + (lv >= cap ? 10 : 0);
          if (sc > bestScore) { bestScore = sc; targetId = bid; }
        }
        p.singleBuffCapBonus[targetId] = (p.singleBuffCapBonus[targetId] || 0) + 3;
        p.buffs[targetId] = Math.min(getBuffCap(p, targetId), (p.buffs[targetId] || 0) + 1);
        if (targetId === "iron_bastion") {
          p.maxHp += 22;
          p.hp = Math.min(p.maxHp, p.hp + 22);
        }
        p.unlimitCount = (p.unlimitCount || 0) + 1;
        const bDef = PLAYER_BUFFS[targetId];
        showWaveBanner(`🔥 极境突破：「${bDef.name}」上限 +3 并升至 ${p.buffs[targetId]}/${getBuffCap(p, targetId)} 层！`);
        playVsTone(659, 0.20, "triangle", 0.09, 1318, ctx.sfx);
      } else if (sId === "blood_pact") {
        const keepHp = Math.max(15, Math.round(p.hp * 0.65));
        p.hp = Math.min(p.hp, keepHp);
        let boosts = 2;
        for (let step = 0; step < 2; step++) {
          const candW = Object.keys(p.weapons || {}).filter((wid) => p.weapons[wid] < WEAPONS[wid].maxLv);
          if (candW.length > 0) {
            const pickW = candW[Math.floor(Math.random() * candW.length)];
            p.weapons[pickW]++;
            boosts--;
          }
        }
        if (boosts > 0) applyRelicToPlayer(p, pickRelicByTier(p, 2)?.id || "blood_chalice");
        spawnEnemyNear(5, 0.55, 240, true, 1.1);
        spawnEnemyNear(5, 3.65, 240, true, 1.1);
        showWaveBanner("🩸 血月献祭完成！武器连升 + 2 只宝箱精英降临！");
        playVsTone(220, 0.22, "sawtooth", 0.08, 440, ctx.sfx);
      } else if (sId === "glass_cannon") {
        p.maxHp = Math.max(40, Math.round(p.maxHp * 0.80));
        p.hp = Math.min(p.hp, p.maxHp);
        showWaveBanner("🗡️ 碎甲换刃！基础上限外额外 +22% 伤害与 +12% 暴击，怪速 +10%！");
      } else if (sId === "blood_harvest") {
        freezeTimer = Math.max(freezeTimer, 4.5);
        bloodHarvestTimer = Math.max(bloodHarvestTimer, 25);
        for (const pk of pickups) if (pk.kind.startsWith("gem") || pk.kind === "coin") pk.mag = true;
        spawnEnemyNear(4, rng() * Math.PI * 2, 260, true, 1.0);
        showWaveBanner("🌕 血月狂欢开启！25s 双倍经验 · 刷怪速率 ×1.65！");
      } else if (sId === "arcane_overload") {
        showWaveBanner("⚡ 奥术过载觉醒！每 12 次命中引爆震荡冲击波！");
      } else if (sId === "chrono_reversal") {
        p.revives = (p.revives || 0) + 1;
        showWaveBanner("⏳ 时空回溯契约已立 · +1 次绝境重生（Boss 62% 血提前狂暴）！");
      } else if (sId === "oracle_deck") {
        rerollsLeft += 3;
        p.guaranteedSpecials = (p.guaranteedSpecials || 0) + 2;
        for (const k of Object.keys(p.cooldowns || {})) p.cooldowns[k] = 0;
        showWaveBanner("🃏 先知牌组展开！重抽 +3 · 下 2 次升级保底特殊卡！");
      }
      p.pulse = 0.30;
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

  function triggerLevelUpHost(mode = "auto") {
    level++;
    const choices0 = buildUpgradeChoicesForPlayer(players[0], mode);
    const choices1 = isMp && players[1] ? buildUpgradeChoicesForPlayer(players[1], mode) : [];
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
    const me = players[myIdx] || players[0];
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

    let cappedCnt = 0;
    let totalBuffLvs = 0;
    for (const b of Object.values(PLAYER_BUFFS)) {
      const lv = me?.buffs?.[b.id] || 0;
      totalBuffLvs += lv;
      if (lv >= getBuffCap(me, b.id)) cappedCnt++;
    }
    const isUnlim = (me?.unlimitCount || 0) > 0;
    const capBannerText = isUnlim
      ? `🔓 已激活破界效果（破界 ×${me.unlimitCount}）· 当前增益总层 ${totalBuffLvs} · 属性上限已大幅解放`
      : `📏 基础属性与增益受上限约束 · 当前增益 ${totalBuffLvs} 层（${cappedCnt} 项已满上限，可在特殊卡抽「破界」解除）`;

    const cardsHtml = myChoices.map((c, idx) => {
      const cls = c.kind === "buff"
        ? " buff-card"
        : c.kind === "special"
          ? (c.category === "unlimit" ? " special-unlimit" : " special-card")
          : "";
      const tagCls = c.kind === "buff"
        ? "buff"
        : c.kind === "special"
          ? (c.category === "unlimit" ? "unlimit" : "special")
          : (c.isNew ? "new" : "");
      const tagTxt = c.kind === "buff"
        ? `角色增益 ${c.curLv}→${c.lv}/${c.cap}层`
        : c.kind === "special"
          ? (c.badge || "✨ 特殊卡")
          : (c.isNew ? "新获得" : `${c.lv} 级`);
      const impactHtml = c.impact ? `<div class="vs-upg-impact">⚠️ ${escHtml(c.impact)}</div>` : "";
      return `
        <button type="button" class="vs-upg-card${cls}" data-upg-idx="${idx}">
          <div class="vs-upg-key">${idx + 1}</div>
          <div class="vs-upg-top">
            <span class="vs-upg-icon">${atlasIconHtml(c.atlasKey, c.icon, 26)}</span>
            <div>
              <strong>${escHtml(c.name)}</strong>
              <span class="vs-upg-tag ${tagCls}">${escHtml(tagTxt)}</span>
            </div>
          </div>
          <div class="vs-upg-desc">${escHtml(c.desc)}</div>
          ${impactHtml}
          <div class="vs-upg-evo">${escHtml(c.evoHint)}</div>
        </button>
      `;
    }).join("");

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
        <h3>选择一项强化装备 / 双向增益${isMp ? `（${Math.ceil(activeLevelState.timer)}秒 后自动选）` : "（按 1 / 2 / 3 快捷键或点击）"}</h3>
        <div class="vs-lvl-cap-banner${isUnlim ? " unlim" : ""}">${capBannerText}</div>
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
    for (const p of players) {
      if (!p || !p.alive) continue;
      p.invuln = Math.max(p.invuln || 0, 0.48);
      p.pulse = Math.max(p.pulse || 0, 0.25);
      bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: 120, col: "#fde047", life: 0.30, maxLife: 0.30 });
      for (const e of enemies) {
        if (e.hp <= 0 || e.boss) continue;
        const dx = e.x - p.x, dy = e.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d <= 125) {
          const push = (1 - d / 135) * 260 + 90;
          e.kbx += (dx / d) * push;
          e.kby += (dy / d) * push;
        }
      }
    }
    playVsTone(660, 0.11, "triangle", 0.06, 990, ctx.sfx);
    if (isMp) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
  }

  // ===== 1 / 3 / 5 Tiered Treasure Chest + Relics + Limit Break =====
  function pickRelicByTier(p, targetTier) {
    const all = Object.values(RELICS);
    const pool = all.filter((r) => r.tier === targetTier);
    const candidates = pool.length > 0 ? pool : all;
    const unowned = candidates.filter((r) => !(p.relics?.[r.id] > 0));
    const list = unowned.length > 0 ? unowned : candidates;
    return list[Math.floor(Math.random() * list.length)];
  }

  function resolveChestForPlayer(p, forcedCount = null, chestTier = 1) {
    const st = getPlayerStats(p);
    const tier = clamp(Number(chestTier) || 1, 1, 4);
    let itemCount = forcedCount;
    if (!itemCount) {
      if (tier >= 3) itemCount = 5;
      else if (tier === 2) itemCount = 3;
      else {
        const roll = Math.random() + st.luck * 0.45;
        itemCount = roll > 1.02 ? 5 : roll > 0.72 ? 3 : 1;
      }
    }
    if (tier >= 3) itemCount = Math.max(5, itemCount);
    else if (tier === 2) itemCount = Math.max(3, itemCount);

    let relicDrawsLeft = tier === 4 ? 2 : tier >= 2 ? 1 : (Math.random() < 0.55 ? 1 : 0);
    const rewards = [];

    for (let draw = 0; draw < itemCount; draw++) {
      let granted = false;

      if (relicDrawsLeft > 0) {
        const relTier = tier === 1 && Math.random() < 0.12 ? 2 : tier;
        const rel = pickRelicByTier(p, relTier);
        if (rel) {
          applyRelicToPlayer(p, rel.id);
          const tInfo = CHEST_TIERS[rel.tier] || CHEST_TIERS[1];
          rewards.push({
            evo: rel.tier >= 3,
            relicTier: rel.tier,
            icon: rel.icon,
            atlasKey: rel.atlasKey,
            title: `[${tInfo.tag}] 圣物：${rel.name}`,
            desc: rel.desc
          });
          relicDrawsLeft--;
          granted = true;
        }
      }

      // Check Weapon Evolution
      if (!granted) {
        for (const [wId, wLv] of Object.entries(p.weapons)) {
          const def = WEAPONS[wId];
          if (!p.evos[wId] && wLv >= def.maxLv && (p.passives[def.passiveReq] || 0) >= 1) {
            p.evos[wId] = true;
            rewards.push({ evo: true, icon: def.evoIcon, atlasKey: `evo_${wId}`, title: `✨ 超武进化：${def.evoName}`, desc: def.evoDesc });
            granted = true;
            break;
          }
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

      // Weapon Limit Break (instead of weak gold-only reward once slotted)
      if (!granted) {
        const wIds = Object.keys(p.weapons || {});
        if (wIds.length > 0) {
          const pickW = wIds[Math.floor(Math.random() * wIds.length)];
          const def = WEAPONS[pickW];
          if (!p.limitBreak) p.limitBreak = {};
          const stepAmt = tier >= 4 ? 2 : 1;
          p.limitBreak[pickW] = (p.limitBreak[pickW] || 0) + stepAmt;
          const isEvo = !!p.evos?.[pickW];
          rewards.push({
            evo: true,
            relicTier: tier >= 3 ? tier : 2,
            icon: isEvo ? def.evoIcon : def.icon,
            atlasKey: `${isEvo ? "evo" : "wpn"}_${pickW}`,
            title: `🔥 极限突破：${isEvo ? def.evoName : def.name} +${p.limitBreak[pickW]}`,
            desc: `武器伤害 +${stepAmt * 10}%、范围 +${stepAmt * 4}%（每 3 级弹幕 +1，上限+2）`
          });
          granted = true;
        }
      }

      if (!granted) {
        const gExtra = Math.round((18 + tier * 15) * st.greed);
        runGold += gExtra;
        rewards.push({ evo: false, icon: "💰", atlasKey: "coin", title: `圣殿满级赏金 +${gExtra} 金币`, desc: "全装备已满级的额外回馈" });
      }
    }

    const bonusGold = Math.round((15 + itemCount * 10 + tier * 24) * st.greed);
    runGold += bonusGold;
    const healAmt = tier >= 4 ? p.maxHp : tier === 3 ? Math.round(p.maxHp * 0.65) : tier === 2 ? Math.round(p.maxHp * 0.40) : 25;
    p.hp = Math.min(p.maxHp, p.hp + healAmt);
    p.pulse = 0.25;
    return { tier: itemCount, chestTier: tier, bonusGold, rewards };
  }

  function triggerChestHost(pickerSlot = 0, forcedCount = null, chestTier = 1) {
    const c0 = resolveChestForPlayer(players[0], forcedCount, chestTier);
    const c1 = isMp && players[1] ? resolveChestForPlayer(players[1], forcedCount, chestTier) : null;
    const myChest = pickerSlot === 1 && c1 ? c1 : c0;
    showChestModal(myChest, isMp ? 4.2 : null);
    if (isMp) ctx.net.sendAction({ type: "vs_chest", c0, c1 }, { reliable: true });
  }

  function showChestModal(chestData, autoCloseSec = null) {
    clearChestTimers();
    const mySess = ++chestSessionId;
    state = "chest";
    const { tier, chestTier = 1, bonusGold, rewards } = chestData;
    const hasEvo = rewards.some((r) => r.evo);
    const tMeta = CHEST_TIERS[chestTier] || CHEST_TIERS[1];
    const cleanVfx = vsFeedbackPrefs.vfxDensity === "clean";
    const speedDiv = cleanVfx ? 3 : 1;

    // Classic ascending fanfare based on chest tier (P0 priority)
    const notes = tier >= 5 || chestTier >= 3
      ? [523, 587, 659, 784, 880, 987, 1046, 1318]
      : tier >= 3 || chestTier === 2
        ? [523, 659, 784, 1046]
        : [587, 880];
    notes.forEach((f, idx) => {
      chestRevealTimers.push(setTimeout(() => {
        if (chestSessionId !== mySess) return;
        playVsTone(f, 0.14, "triangle", 0.09, null, ctx.sfx, 0, "p0");
      }, Math.round((idx * 80) / speedDiv)));
    });

    const tierLabel = chestTier >= 2
      ? tMeta.badge
      : tier >= 5
        ? "🌟 五连超级黄金宝箱 · 光柱降临！"
        : tier >= 3
          ? "💜 三连耀光宝箱！"
          : (hasEvo ? "✨ 超武觉醒宝箱！" : "🎁 黄金宝箱开启！");

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-chest-panel tier-${tier} chest-t${chestTier}${hasEvo ? " is-evo" : ""}">
        ${(!cleanVfx && (tier >= 3 || chestTier >= 2)) ? `<div class="vs-chest-rays"></div>` : ""}
        <div class="vamp-badge">${tierLabel}</div>
        <h3>${hasEvo ? "圣物与武器突破觉醒！" : `连续获得 ${rewards.length} 项战利品（含 +${bonusGold} 金币）`}</h3>
        <div class="vs-chest-list" id="vs-chest-items"></div>
        <button type="button" class="vs-play-btn" id="vs-btn-chest-ok">⏩ 跳过动画 (空格)</button>
      </div>
    `;

    const panelEl = modalLayer.querySelector(".vs-chest-panel");
    const listEl = modalLayer.querySelector("#vs-chest-items");
    const okBtn = modalLayer.querySelector("#vs-btn-chest-ok");
    const spinIcons = ["🩸", "🪄", "🗡️", "📖", "🪓", "⚡", "✝️", "🔥", "🪙", "💎"];
    const nodes = [];
    chestAnimating = true;

    const finalizeItem = (r, idx) => {
      const node = nodes[idx];
      if (!node || node.classList.contains("revealed")) return;
      node.classList.remove("pending", "spinning");
      node.classList.add("revealed");
      if (r.evo || (r.relicTier && r.relicTier >= 3)) {
        node.classList.add("evo-pop");
        if (!cleanVfx) {
          panelEl.classList.remove("evo-burst");
          void panelEl.offsetWidth;
          panelEl.classList.add("evo-burst");
        }
      }
      node.querySelector(".vs-chest-ic").innerHTML = atlasIconHtml(r.atlasKey, r.icon, 24);
      node.querySelector("strong").textContent = r.title;
      node.querySelector("small").textContent = r.desc;
    };

    const finishAllSpinning = () => {
      if (chestSessionId !== mySess) return;
      while (chestRevealTimers.length) {
        const h = chestRevealTimers.pop();
        clearTimeout(h);
        clearInterval(h);
      }
      rewards.forEach((r, idx) => finalizeItem(r, idx));
      chestAnimating = false;
      okBtn.textContent = "收下战利品 (空格 / 回车)";
    };
    skipChestSpinFn = finishAllSpinning;

    let accMs = Math.round(280 / speedDiv);
    rewards.forEach((r, idx) => {
      const node = document.createElement("div");
      node.className = "vs-chest-item" + (r.evo ? " evo" : "") + (r.relicTier ? ` t${r.relicTier}` : "") + " pending spinning";
      node.innerHTML = `
        <span class="vs-chest-ic">${spinIcons[idx % spinIcons.length]}</span>
        <div><strong>命运轮盘转动中...</strong><small>正在鉴定战利品</small></div>
      `;
      listEl.appendChild(node);
      nodes.push(node);

      let spinStep = 0;
      const iv = setInterval(() => {
        if (chestSessionId !== mySess || node.classList.contains("revealed")) {
          clearInterval(iv);
          return;
        }
        spinStep++;
        const icEl = node.querySelector(".vs-chest-ic");
        if (icEl) icEl.textContent = spinIcons[(idx + spinStep) % spinIcons.length];
        if (!cleanVfx) playVsTone(340 + (spinStep % 6) * 55, 0.028, "triangle", 0.032, null, ctx.sfx, 0, "p2");
      }, cleanVfx ? 40 : 65);
      chestRevealTimers.push(iv);

      const suspenseExtra = (r.evo || (r.relicTier && r.relicTier >= 3)) ? 220 : 0;
      accMs += Math.round((240 + suspenseExtra) / speedDiv);
      const tLock = setTimeout(() => {
        if (chestSessionId !== mySess) return;
        clearInterval(iv);
        finalizeItem(r, idx);
        playVsTone(r.evo ? 1046 : 680 + idx * 90, r.evo ? 0.16 : 0.07, "triangle", 0.09, r.evo ? 1318 : null, ctx.sfx, 0, "p0");
        if (idx === rewards.length - 1) {
          chestAnimating = false;
          okBtn.textContent = "收下战利品 (空格 / 回车)";
        }
      }, accMs);
      chestRevealTimers.push(tLock);
    });

    const closeChest = () => {
      clearChestTimers();
      if (state === "chest") {
        state = "play";
        modalLayer.innerHTML = "";
        modalLayer.hidden = true;
        canvas.focus({ preventScroll: true });
        updateHud();
        if (isMp && myIdx === 0) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
      }
    };
    okBtn.onclick = () => {
      okBtn.blur();
      if (chestAnimating) finishAllSpinning();
      else closeChest();
    };
    if (autoCloseSec) activeChestTimer = setTimeout(closeChest, autoCloseSec * 1000);
  }

  // ===== Pause & Game Over =====
  function togglePause() {
    if (isMp) return;
    if (state === "play") {
      state = "pause";
      const me = players[0];
      const st = getPlayerStats(me);
      const eco = getSpawnEcoModifiers();
      const dpsRows = Object.entries(me.damageDone || {}).map(([id, dmg]) => {
        const def = WEAPONS[id];
        const evo = me.evos?.[id];
        return `<div class="vs-dps-row"><span>${evo ? def.evoIcon : def.icon} ${evo ? def.evoName : def.name}</span><b>${Math.round(dmg)} 伤害</b></div>`;
      }).join("");
      const capTag = (flag) => (flag ? ((me.unlimitCount || 0) > 0 ? " 🔓" : " [上限]") : "");
      const statsHtml = `
        <div>全伤害：<b>×${st.might.toFixed(2)}</b> / 上限 ${st.caps.might.toFixed(2)}${capTag(st.capped.might)}</div>
        <div>冷却倍率：<b>×${st.cooldownMult.toFixed(2)}</b> / 下限 ${st.caps.cdMin.toFixed(2)}${capTag(st.capped.cd)}</div>
        <div>攻击范围：<b>×${st.area.toFixed(2)}</b> / 上限 ${st.caps.area.toFixed(2)}${capTag(st.capped.area)}</div>
        <div>弹幕/暴击：<b>+${st.amount}</b>(限${st.caps.amount}) · <b>${Math.round(st.critChance * 100)}%</b>(限${Math.round(st.caps.critChance * 100)}%)</div>
      `;
      const ecoHtml = eco.summaryTags.length > 0
        ? `<div>血量×${eco.hpMult.toFixed(2)} · 刷怪×${eco.spawnRateMult.toFixed(2)} · 怪伤×${eco.dmgMult.toFixed(2)}</div><div>${eco.summaryTags.map(escHtml).join(" · ")}</div>`
        : "<div>标准夜潮（尚未选择影响刷怪的增益或特殊卡）</div>";
      modalLayer.hidden = false;
      modalLayer.innerHTML = `
        <div class="vs-panel vs-pause-panel">
          <div class="vamp-badge">⏸ 游戏已暂停 · ${currentMapDef().name}</div>
          <h3>⚔️ 战况与属性上限 / 怪潮异变</h3>
          <div class="vs-dps-list">${dpsRows}</div>
          <div class="vs-pause-eco-grid">
            <div class="vs-pause-box"><h4>📊 核心属性与当前上限</h4>${statsHtml}</div>
            <div class="vs-pause-box"><h4>🌋 当前怪潮异变词条</h4>${ecoHtml}</div>
          </div>
          ${buildPrefsBarHtml()}
          <div class="vs-start-actions">
            <button type="button" class="vs-play-btn" id="vs-btn-resume">▶ 继续割草 (Esc / P)</button>
            <button type="button" class="vs-refund-btn" id="vs-btn-quit">🏠 返回战备台</button>
          </div>
        </div>
      `;
      bindPrefsBar(modalLayer);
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
      const lb = me.limitBreak?.[id] || 0;
      return `<div class="vs-dps-row"><span>${atlasIconHtml(`${evo ? "evo" : "wpn"}_${id}`, evo ? def.evoIcon : def.icon, 15)} ${evo ? def.evoName : def.name}${lb ? ` (+${lb})` : ""}</span><b>${Math.round(dmg)}</b></div>`;
    }).join("");

    const sec = Math.floor(simTime);
    const timeStr = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    const canEndless = victory && !endlessMode && (!isMp || myIdx === 0);

    modalLayer.hidden = false;
    modalLayer.innerHTML = `
      <div class="vs-panel vs-over-panel">
        <div class="vamp-badge">${victory ? "🌅 黎明降临 · 18 位首领全破" : "💀 暗夜陨落 · 挑战结束"}</div>
        <h3>${victory ? "恭喜击退终焉猩红死神！" : "黑潮吞噬了最后的光芒"}</h3>
        <div class="vs-over-stats">
          <div><small>存活时间</small><b>${timeStr}</b></div>
          <div><small>总击杀 / 首领</small><b>💀 ${kills} · 👑 ${bossKills}</b></div>
          <div><small>达到等级</small><b>${level} 级</b></div>
          <div><small>入库金币</small><b>🪙 +${runGold}</b></div>
        </div>
        <div class="vs-dps-list">${dpsRows}</div>
        <div class="vs-start-actions">
          ${canEndless ? `<button type="button" class="vs-play-btn" id="vs-btn-endless">🔥 继续无尽血月（神话圣匣）</button>` : ""}
          <button type="button" class="${canEndless ? "vs-refund-btn" : "vs-play-btn"}" id="vs-btn-retry">🔄 再战一局 / 圣殿强化</button>
        </div>
      </div>
    `;
    if (canEndless) {
      modalLayer.querySelector("#vs-btn-endless").onclick = () => {
        runGold = 0; // Already banked into meta.gold above
        endlessMode = true;
        state = "play";
        modalLayer.innerHTML = "";
        modalLayer.hidden = true;
        for (const pl of players) {
          if (pl.alive) {
            pl.hp = pl.maxHp;
            pl.invuln = 2.6;
            pl.pulse = 0.3;
          }
        }
        nextBossAt = simTime + 10;
        showWaveBanner("🩸 无尽血月模式开启！深渊魔神无限降临 · 爆落 T4 神话圣匣！");
        updateHud();
        startBgm();
        canvas.focus({ preventScroll: true });
        if (isMp && myIdx === 0) ctx.net.sendAction({ type: "vs_resume" }, { reliable: true });
      };
    }
    modalLayer.querySelector("#vs-btn-retry").onclick = () => renderStartModal();
  }

  // ===== Simulation Helpers =====
  function pickWeightedMobType(pairs) {
    const sum = pairs.reduce((s, x) => s + x[1], 0);
    let r = rng() * sum;
    for (const [tIdx, w] of pairs) {
      r -= w;
      if (r <= 0) return tIdx;
    }
    return pairs[0][0];
  }

  function spawnEnemyNear(forcedTypeIdx = null, forcedAngle = null, forcedDist = null, elite = false, hpMult = 1) {
    const alivePlayers = players.filter((p) => p.alive);
    const anchor = alivePlayers[Math.floor(rng() * Math.max(1, alivePlayers.length))] || players[0] || { x: 0, y: 0 };
    const mDef = currentMapDef();
    const eco = getSpawnEcoModifiers();
    const ang = forcedAngle !== null ? forcedAngle : rng() * Math.PI * 2;
    const dist = forcedDist !== null ? forcedDist : 415 + rng() * 95;
    let ex = anchor.x + Math.cos(ang) * dist;
    let ey = anchor.y + Math.sin(ang) * dist;
    if (mDef.boundedY) {
      if (Math.abs(Math.cos(ang)) < 0.35) {
        ex = anchor.x + (Math.random() < 0.5 ? -1 : 1) * (410 + rng() * 60);
      }
      ey = clamp(ey, -LIB_HALF_H + 16, LIB_HALF_H - 16);
    }

    let typeIdx = forcedTypeIdx;
    if (typeIdx === null) {
      if (simTime < 20) typeIdx = 0;
      else if (simTime < 55) typeIdx = pickWeightedMobType([[0, 1.1 * eco.weightFast], [1, 1.0]]);
      else if (simTime < 100) typeIdx = pickWeightedMobType([[0, 0.7 * eco.weightFast], [1, 1.1], [2, 1.0 * eco.weightHeavy]]);
      else if (simTime < 150) typeIdx = pickWeightedMobType([[1, 0.7], [2, 1.0 * eco.weightHeavy], [3, 1.1 * eco.weightFast], [4, 0.8 * eco.weightCaster]]);
      else typeIdx = pickWeightedMobType([[2, 0.7 * eco.weightHeavy], [3, 1.0 * eco.weightFast], [4, 1.1 * eco.weightCaster], [5, 0.85 * eco.weightHeavy]]);
    }

    const def = ENEMY_TYPES[typeIdx] || ENEMY_TYPES[0];
    const waveScale = def.boss
      ? (1 + simTime / 120 + Math.max(0, level - 3) * 0.06) * hpMult * eco.hpMult
      : (1 + simTime / 78) * hpMult * eco.hpMult;
    const coOpScale = isMp ? 1.35 : 1;
    const isElite = !!elite || !!def.boss || (!def.boss && rng() < (0.032 * mDef.eliteMult + eco.eliteChanceBonus));
    const hp = Math.round(def.hp * waveScale * coOpScale * (isElite && !def.boss ? 2.8 : 1));
    const isFinalAwakened = !!(def.finalBoss && mDef.isFinalStage);
    enemies.push({
      id: nextEnemyId++, t: typeIdx, x: ex, y: ey,
      r: (isElite && !def.boss ? Math.round(def.r * 1.4) : def.r) + (isFinalAwakened ? 4 : 0),
      hp, mhp: hp,
      spd: def.spd * (1 + Math.min(0.55, simTime / 380)) * eco.spdMult * (isFinalAwakened ? 1.24 : 1),
      dmg: Math.round(def.dmg * (1 + Math.min(0.65, simTime / 520)) * eco.dmgMult * (isFinalAwakened ? 1.2 : 1)),
      xp: def.xp * (isElite ? 3 : 1), score: def.score,
      elite: isElite, boss: !!def.boss, bossTier: def.bossTier || 0,
      isFinalAwakened, finalPhase: isFinalAwakened ? 1 : 0,
      isProgressBoss: false, sealProgress: 0, sealMax: 100, sealHitCd: 0, sealNodeCd: 0.25,
      invulnTimer: 0, invulnFloatCd: 0,
      traitCd: isFinalAwakened ? 2.0 : 0, blinkCd: isFinalAwakened ? 4.4 : 0,
      strafeSign: rng() < 0.5 ? 1 : -1,
      dashChainLeft: 0, pendingSecondRing: 0, pendingRingCol: "#ef4444", skillCycle: 0,
      flash: 0, hitSquash: 0, kbx: 0, kby: 0,
      spawnAnim: def.boss ? 1.35 : 0,
      burstDmg: 0, burstShield: 0,
      skillCd: def.boss ? (def.skillCd || 3.6) * 0.65 : 0,
      windup: 0, windupType: "", windupTarget: null,
      dashTimer: 0, dashVx: 0, dashVy: 0,
      enraged: false, rageEmberCd: 0
    });
  }

  function spawnEliteBoss(forcedTrait = null, forcedDist = 285) {
    const alivePlayers = players.filter((p) => p.alive);
    const anchor = alivePlayers[Math.floor(rng() * Math.max(1, alivePlayers.length))] || players[0] || { x: 0, y: 0 };
    const mDef = currentMapDef();
    const eco = getSpawnEcoModifiers();
    const trait = typeof forcedTrait === "string"
      ? (ELITE_BOSS_TRAITS.find((t) => t.id === forcedTrait) || ELITE_BOSS_TRAITS[0])
      : ELITE_BOSS_TRAITS[eliteBossCycle % ELITE_BOSS_TRAITS.length];
    eliteBossCycle++;

    const tplPool = eliteBossKills >= 3 ? [22, 23, 21] : eliteBossKills >= 1 ? [13, 14, 17, 19] : [12, 7, 11, 10];
    const typeIdx = tplPool[(eliteBossCycle - 1) % tplPool.length];
    const def = ENEMY_TYPES[typeIdx] || ENEMY_TYPES[12];
    const ang = rng() * Math.PI * 2;
    let ex = anchor.x + Math.cos(ang) * forcedDist;
    let ey = anchor.y + Math.sin(ang) * forcedDist;
    if (mDef.boundedY) {
      if (Math.abs(Math.cos(ang)) < 0.35) ex = anchor.x + (Math.random() < 0.5 ? -1 : 1) * 320;
      ey = clamp(ey, -LIB_HALF_H + 24, LIB_HALF_H - 24);
    }

    const scaleMult = 2.05 * (1 + Math.min(1.6, (eliteBossCycle - 1) * 0.16)) * (1 + simTime / 145 + Math.max(0, level - 3) * 0.05) * eco.hpMult * (isMp ? 1.35 : 1);
    const hp = Math.round(def.hp * scaleMult);
    enemies.push({
      id: nextEnemyId++, t: typeIdx, x: ex, y: ey,
      r: def.r + 4,
      hp, mhp: hp,
      spd: def.spd * 1.32 * (1 + Math.min(0.45, simTime / 420)) * eco.spdMult,
      dmg: Math.round(def.dmg * 1.32 * (1 + Math.min(0.55, simTime / 520)) * eco.dmgMult),
      xp: Math.round(def.xp * 2.2), score: def.score * 3,
      elite: true, boss: true, bossTier: Math.max(2, def.bossTier || 2),
      isEliteBoss: true, eliteTrait: trait.id,
      isProgressBoss: false, sealProgress: 0, sealMax: 100, sealHitCd: 0, sealNodeCd: 0,
      invulnTimer: 0, invulnFloatCd: 0,
      aegisHp: 0, aegisMax: 0, aegisTimer: 0, stunTimer: 0,
      surgeTimer: 0, surgeEmberCd: 0,
      gravTimer: 0, gravX: ex, gravY: ey,
      cloneStage: 0, isBossClone: false, parentId: 0,
      traitCd: trait.id === "blood_aegis" ? 2.6 : trait.id === "gravity_well" ? 2.8 : 3.2,
      blinkCd: 4.8, strafeSign: rng() < 0.5 ? 1 : -1,
      dashChainLeft: 0, pendingSecondRing: 0, pendingRingCol: trait.col,
      flash: 0, hitSquash: 0, kbx: 0, kby: 0,
      spawnAnim: 1.65, entranceBurstDone: false, burstDmg: 0, burstShield: 0,
      skillCd: 2.1, usedSkill1: false, skillCycle: 0,
      windup: 0, windupType: "", windupTarget: null,
      dashTimer: 0, dashVx: 0, dashVy: 0,
      enraged: false, rageEmberCd: 0
    });
    bossTelegraphs.push({ kind: "elite_portal", x: ex, y: ey, r: def.r + 54, col: trait.col, life: 1.65, maxLife: 1.65 });
    eliteIntroEl.innerHTML = `
      <span class="vs-elite-intro-ico">${atlasIconHtml(`enemy_${typeIdx}`, "💀", 26)}</span>
      <div class="vs-elite-intro-meta">
        <span class="vs-elite-intro-tag">💀 深渊破界 · 精英首领降临</span>
        <span class="vs-elite-intro-name">${escHtml(def.name)}${def.title ? ` · ${escHtml(def.title)}` : ""}</span>
        <span class="vs-elite-intro-trait">${trait.icon} ${escHtml(trait.name)}（${escHtml(trait.tag)}）</span>
      </div>
    `;
    eliteIntroEl.hidden = false;
    eliteIntroTimer = 2.6;
    showWaveBanner(`💀⚠️【精英Boss降临】${def.name} · ${trait.icon}${trait.name}（${trait.tag}）！`);
    playVsTone(110, 0.25, "sawtooth", 0.085, 65, ctx.sfx, 0, "p0");
    playVsTone(165, 0.22, "triangle", 0.075, 85, ctx.sfx, 0.16, "p0");
    updateHud();
  }

  function gridKey(gx, gy) {
    return ((gx + 4096) * 8192) + (gy + 4096);
  }

  function rebuildEnemyGrid() {
    enemyGrid.clear();
    gridBucketUsed = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.hp <= 0) continue;
      const key = gridKey(Math.floor(e.x / GRID_CELL), Math.floor(e.y / GRID_CELL));
      let bucket = enemyGrid.get(key);
      if (!bucket) {
        bucket = gridBucketPool[gridBucketUsed] || (gridBucketPool[gridBucketUsed] = []);
        bucket.length = 0;
        gridBucketUsed++;
        enemyGrid.set(key, bucket);
      }
      bucket.push(i);
    }
  }

  function pushFloat(item) {
    const tier = item.tier ?? 0;
    if (vsFeedbackPrefs.dmgMode === "off" && tier <= 1) return;
    if (vsFeedbackPrefs.dmgMode === "crit" && tier === 0) return;
    if (tier === 0) {
      let normalCount = 0;
      for (let i = 0; i < floats.length; i++) {
        if ((floats[i].tier ?? 0) === 0) normalCount++;
      }
      if (normalCount >= 36) {
        const dropIdx = floats.findIndex((f) => (f.tier ?? 0) === 0);
        if (dropIdx >= 0) floats.splice(dropIdx, 1);
      }
    }
    if (floats.length >= 90) {
      const dropIdx = floats.findIndex((f) => (f.tier ?? 0) === 0);
      floats.splice(dropIdx >= 0 ? dropIdx : 0, 1);
    }
    const maxLife = item.maxLife || item.life || 0.55;
    floats.push({
      x: item.x,
      y: item.y,
      txt: item.txt,
      col: item.col || "#f8fafc",
      life: item.life ?? maxLife,
      maxLife,
      vx: item.vx || 0,
      vy: item.vy ?? -28,
      tier,
      scale0: item.scale0 || (tier === 1 ? 1.45 : tier === 2 ? 1.24 : 1.08)
    });
  }

  function spawnBurstParticles(x, y, col, count = 6, highPrio = false) {
    const clean = vsFeedbackPrefs.vfxDensity === "clean";
    const cap = clean ? (highPrio ? 95 : 70) : 180;
    if (particles.length >= cap) return;
    const actualCount = clean ? Math.max(1, Math.ceil(count * 0.5)) : count;
    for (let i = 0; i < actualCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 105;
      particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, col, life: (clean ? 0.22 : 0.28) + Math.random() * 0.20 });
    }
  }

  function activateBossPhaseInvuln(e, target, mDef, dur, nextCd, bannerText = "") {
    e.invulnTimer = dur;
    e.traitCd = nextCd;
    const ba = rng() * Math.PI * 2;
    e.x = target.x + Math.cos(ba) * 180;
    e.y = target.y + Math.sin(ba) * 180;
    if (mDef.boundedY) e.y = clamp(e.y, -LIB_HALF_H + 22, LIB_HALF_H - 22);
    bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: e.r + 36, col: "#38bdf8", life: 0.35, maxLife: 0.35 });
    floats.push({ x: e.x, y: e.y - e.r - 18, txt: "🛡️ 虚空相位·短暂无敌!", col: "#7dd3fc", life: 1.4, vy: -20 });
    if (bannerText) showWaveBanner(bannerText);
    playVsTone(980, 0.14, "sine", 0.06, 1480, ctx.sfx);
    if (e.windup <= 0 && e.dashTimer <= 0) startBossSkillTelegraph(e, "snipe_fan", target);
  }

  function triggerFinalBossPhase3(e) {
    e.hp = 1;
    e.finalPhase = 3;
    e.isProgressBoss = true;
    e.sealProgress = 0;
    e.sealNodeCd = 0.25;
    e.invulnTimer = 1.2;
    e.traitCd = 9.5;
    e.burstShield = 0;
    e.stunTimer = 0;
    applyShake(0.3, 7);
    bossTelegraphs.push({ kind: "ring", x: e.x, y: e.y, r: 140, col: "#c084fc", life: 0.55, maxLife: 0.55 });
    floats.push({ x: e.x, y: e.y - e.r - 22, txt: "💀 血条粉碎·三阶段纯进度条!", col: "#e879f9", life: 1.7, vy: -20 });
    showWaveBanner("💀⚠️【最终Boss三阶段·终焉沙漏】血条粉碎！攻击或拾取⚡晶核将破印推进至 100% 终结死神！");
    playThunderCrackSfx(true, ctx.sfx);
  }

  function damageEnemy(e, amount, ownerPlayer, weaponId, kbForce = 0, srcX = 0, srcY = 0, forceCrit = false) {
    if (!e || e.hp <= 0) return false;

    if (e.invulnTimer > 0) {
      if ((e.invulnFloatCd || 0) <= 0 && floats.length < 75) {
        e.invulnFloatCd = 0.28;
        floats.push({ x: e.x + (Math.random() - 0.5) * 14, y: e.y - e.r - 10, txt: "⛔ 无敌免疫", col: "#7dd3fc", life: 0.45, vy: -24 });
        playVsTone(1240, 0.04, "sine", 0.025, 920, ctx.sfx);
      }
      return false;
    }

    const st = ownerPlayer ? getPlayerStats(ownerPlayer) : { critChance: 0.06, kbMult: 1, bossDmgMult: 1, might: 1, caps: STAT_CAP_BASE };
    const hasSigil = (ownerPlayer?.relics?.reaper_sigil || 0) > 0;
    const evoCrit = ownerPlayer?.evos?.[weaponId] ? 0.08 : 0;
    const critCap = (st.caps?.critChance || 0.45) + (ownerPlayer?.specials?.glass_cannon || 0) * 0.12;
    const isCrit = !(e.boss && e.spawnAnim > 0) && (forceCrit || Math.random() < Math.min(critCap, st.critChance + evoCrit));
    const critMult = isCrit ? (e.boss && hasSigil ? 1.85 : 1.55) : 1;
    const bossScale = e.boss ? (st.bossDmgMult || 1) : 1;
    let dmg = Math.max(1, Math.round(amount * critMult * bossScale));

    if (e.isProgressBoss) {
      if ((e.sealHitCd || 0) <= 0) {
        const stepProg = e.spawnAnim > 0 ? 0.6 : (e.isFinalAwakened ? 2.6 : 2.4);
        e.sealProgress = Math.min(100, (e.sealProgress || 0) + stepProg);
        e.sealHitCd = 0.15;
        e.flash = 0.09;
        e.hitSquash = 0.10;
        if (ownerPlayer && weaponId && weaponId !== "arcane_overload") {
          ownerPlayer.damageDone[weaponId] = (ownerPlayer.damageDone[weaponId] || 0) + dmg;
        }
        if (floats.length < 75) {
          floats.push({ x: e.x + (Math.random() - 0.5) * 14, y: e.y - e.r - 8, txt: `📊 +${stepProg.toFixed(1)}%`, col: "#d8b4fe", life: 0.48, vy: -28 });
        }
        if (e.sealProgress >= 100) {
          e.hp = 0;
          killEnemy(e, ownerPlayer, weaponId);
          return true;
        }
      }
      return false;
    }

    let warded = false;
    if (e.boss) {
      if (e.spawnAnim > 0) {
        dmg = Math.max(1, Math.round(dmg * 0.10));
        warded = true;
      } else if (e.burstShield > 0) {
        dmg = Math.max(1, Math.round(dmg * 0.50));
        warded = true;
      }
      const capFrac = e.isEliteBoss ? 0.028 : (e.bossTier >= 3 ? 0.035 : 0.045);
      const maxHit = Math.max(18, Math.round(e.mhp * capFrac));
      if (dmg > maxHit) dmg = maxHit;
      if ((e.burstDmg || 0) > e.mhp * 0.16) dmg = Math.max(1, Math.round(dmg * 0.45));
      e.burstDmg = (e.burstDmg || 0) + dmg;
      if (e.stunTimer > 0) dmg = Math.round(dmg * 1.6);

      if (e.aegisHp > 0) {
        if (dmg >= e.aegisHp) {
          dmg -= e.aegisHp;
          e.aegisHp = 0;
          e.aegisTimer = 0;
          e.stunTimer = 2.4;
          e.burstShield = 0;
          bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: 96, col: "#fb7185", life: 0.34, maxLife: 0.34 });
          pushFloat({ x: e.x, y: e.y - e.r - 18, txt: "💥 血盾击碎·破防眩晕!", col: "#fde047", life: 1.25, vy: -24, tier: 2 });
          if (!isMp) hitSlowTimer = Math.max(hitSlowTimer, 0.042);
          playThunderCrackSfx(true, ctx.sfx);
        } else {
          e.aegisHp -= dmg;
          e.flash = 0.10;
          if (floats.length < 75) {
            floats.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y - e.r - 8, txt: `🩸盾-${dmg}`, col: "#fb7185", life: 0.45, vy: -28 });
          }
          return false;
        }
      }
    }

    e.hp -= dmg;
    e.flash = 0.11;
    e.hitSquash = 0.15;

    // Reaper Sigil instant execute on non-boss enemies <= 16% HP
    if (!e.boss && hasSigil && e.hp > 0 && e.hp <= e.mhp * 0.16) {
      e.hp = 0;
    }

    if (kbForce > 0 && !(e.boss && e.spawnAnim > 0) && !e.isEliteBoss && !e.isFinalAwakened) {
      const ang = Math.atan2(e.y - srcY, e.x - srcX);
      const resist = e.boss ? 0.10 : e.elite ? 0.35 : 1;
      const kScale = st.kbMult || 1;
      e.kbx += Math.cos(ang) * kbForce * resist * kScale;
      e.kby += Math.sin(ang) * kbForce * resist * kScale;
    }
    if (ownerPlayer && weaponId && weaponId !== "arcane_overload") {
      ownerPlayer.damageDone[weaponId] = (ownerPlayer.damageDone[weaponId] || 0) + dmg;
      // Pasqualina Signature: every 12 weapon hits triggers localized Star Pulse shockwave
      if (ownerPlayer.charId === "pasqualina" && (ownerPlayer.sigHitCd || 0) <= 0) {
        ownerPlayer.sigHits = (ownerPlayer.sigHits || 0) + 1;
        if (ownerPlayer.sigHits >= 12) {
          ownerPlayer.sigHits = 0;
          ownerPlayer.sigHitCd = 0.45;
          bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: 72, col: "#a855f7", life: 0.26, maxLife: 0.26 });
          const starDmg = Math.round((16 + level * 2.5) * (st.might || 1));
          for (let si = 0; si < enemies.length; si++) {
            const sE = enemies[si];
            if (sE && sE.hp > 0 && !(sE.invulnTimer > 0) && Math.hypot(sE.x - e.x, sE.y - e.y) <= 72 + sE.r) {
              sE.hp -= sE.boss ? Math.min(starDmg, Math.round(sE.mhp * 0.02)) : starDmg;
              sE.flash = 0.09;
            }
          }
          playHolyChimeSfx(ctx.sfx);
        }
      }
    }
    const isRapidDot = !isCrit && e.stunTimer <= 0 && !warded && (weaponId === "garlic" || weaponId === "water" || weaponId === "bible");
    if (isRapidDot) {
      const nowDot = performance.now();
      e._dotAcc = (e._dotAcc || 0) + dmg;
      if ((e._dotPopAt || 0) <= nowDot) {
        const shownDot = e._dotAcc;
        e._dotAcc = 0;
        e._dotPopAt = nowDot + 150;
        pushFloat({
          x: e.x + (Math.random() - 0.5) * 14,
          y: e.y - e.r - 4,
          txt: String(shownDot),
          col: "#cbd5e1",
          life: 0.44,
          vx: (Math.random() - 0.5) * 12,
          vy: -26,
          tier: 0
        });
      }
    } else {
      pushFloat({
        x: e.x + (Math.random() - 0.5) * 10,
        y: e.y - e.r - 4,
        txt: warded ? `🛡️${dmg}` : e.stunTimer > 0 ? `💥${dmg}!` : isCrit ? `${dmg}!` : String(dmg),
        col: warded ? "#94a3b8" : e.stunTimer > 0 ? "#fb7185" : isCrit ? "#facc15" : "#f8fafc",
        life: isCrit ? 0.68 : 0.48,
        vx: isCrit ? (Math.random() - 0.5) * 28 : (Math.random() - 0.5) * 10,
        vy: isCrit ? -40 : -28,
        tier: (warded || e.stunTimer > 0) ? 2 : isCrit ? 1 : 0
      });
    }
    if (isCrit) {
      spawnBurstParticles(e.x, e.y, "#fde047", 4);
      if (sfxGate("crit", 95)) playVsTone(1560, 0.055, "triangle", 0.04, 2093, ctx.sfx, 0, "p2");
    }

    // Storm Crown free sky lightning on crit
    if (isCrit && ownerPlayer && weaponId !== "storm_crown" && (ownerPlayer.relics?.storm_crown || 0) > 0 && Math.random() < 0.22 && e.hp > 0) {
      const boltDmg = Math.round((18 + level * 2.5) * (st.might || 1));
      lightningFx.push({ x: e.x, y: e.y, r: 44, evo: true, life: 0.24, maxLife: 0.24 });
      e.hp -= boltDmg;
      ownerPlayer.damageDone[weaponId || "whip"] = (ownerPlayer.damageDone[weaponId || "whip"] || 0) + boltDmg;
    }

    // Arcane Overload special card: every 12 hits detonates an 85px shockwave
    if (ownerPlayer && (ownerPlayer.specials?.arcane_overload || 0) > 0 && weaponId !== "arcane_overload") {
      ownerPlayer.overloadHits = (ownerPlayer.overloadHits || 0) + 1;
      if (ownerPlayer.overloadHits >= 12) {
        ownerPlayer.overloadHits = 0;
        const ovDmg = Math.round((34 + level * 4) * (st.might || 1));
        bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: 85, col: "#c084fc", life: 0.28, maxLife: 0.28 });
        playArcaneSfx(true, ctx.sfx);
        for (let oi = 0; oi < enemies.length; oi++) {
          const oE = enemies[oi];
          if (oE.hp > 0 && !(oE.invulnTimer > 0) && Math.hypot(oE.x - e.x, oE.y - e.y) <= 85 + oE.r) {
            if (oE.isProgressBoss) {
              oE.sealProgress = Math.min(100, (oE.sealProgress || 0) + 0.8);
            } else {
              const applied = oE.boss ? Math.min(ovDmg, Math.round(oE.mhp * 0.025)) : ovDmg;
              oE.hp -= applied;
              oE.flash = 0.10;
            }
          }
        }
      }
    }

    if (e.isFinalAwakened && e.finalPhase < 3 && e.hp <= 0) {
      triggerFinalBossPhase3(e);
      return false;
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
    if (comboKills < 25) lastComboStage = 0;
    else {
      const stages = [25, 50, 100, 250, 500];
      for (const ms of stages) {
        if (comboKills >= ms && lastComboStage < ms) {
          lastComboStage = ms;
          if (killerPlayer) {
            pushFloat({ x: killerPlayer.x, y: killerPlayer.y - 28, txt: `🔥 ${ms} 连斩破阵!`, col: ms >= 100 ? "#fde047" : "#fb923c", life: 1.15, vy: -22, tier: 2 });
          }
          if (sfxGate("combo_ms", 120)) {
            playVsTone(587, 0.09, "triangle", 0.065, 880, ctx.sfx);
            playVsTone(880, 0.11, "sine", 0.055, 1318, ctx.sfx, 0.05);
          }
        }
      }
    }
    const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[0];
    const eco = getSpawnEcoModifiers();
    const sz = e.boss ? clamp(Math.round(e.r * 2.15), 48, 56) : e.elite ? 38 : clamp(Math.round(e.r * 2.7), 30, 34);
    if (deathPops.length < 24) {
      const flip = killerPlayer ? killerPlayer.x < e.x : false;
      deathPops.push({ t: e.t, x: e.x, y: e.y, sz, flip, life: 0.18, maxLife: 0.18 });
    }
    spawnBurstParticles(e.x, e.y, def.col, e.boss ? 20 : 6);

    if (killerPlayer && killerPlayer.alive) {
      if (killerPlayer.charId === "antonio") {
        killerPlayer.sigKills = (killerPlayer.sigKills || 0) + 1;
        killerPlayer.sigTimer = 4.2;
        if (killerPlayer.sigKills >= 8) {
          killerPlayer.sigKills = 0;
          killerPlayer.sigStacks = Math.min(5, (killerPlayer.sigStacks || 0) + 1);
        }
        if (e.elite || e.boss) {
          killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + Math.round(killerPlayer.maxHp * 0.08));
        }
      } else if (killerPlayer.charId === "lama" && (killerPlayer.hp / Math.max(1, killerPlayer.maxHp)) < 0.45 && Math.random() < 0.08) {
        killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + 2);
      }
      if (weaponId === "garlic" && killerPlayer.evos?.garlic && Math.random() < 0.20) {
        killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + 1);
      }
      const chalice = Math.min(2, killerPlayer.relics?.blood_chalice || 0);
      if (chalice > 0 && (e.boss || Math.random() < 0.28)) {
        killerPlayer.hp = Math.min(killerPlayer.maxHp, killerPlayer.hp + chalice * (e.boss ? 10 : 1));
      }
    }

    if (e.isBossClone) {
      const parent = enemies.find((pE) => pE.id === e.parentId && pE.hp > 0);
      if (parent) {
        if (parent.isProgressBoss) {
          parent.sealProgress = Math.min(100, (parent.sealProgress || 0) + 12);
        } else {
          parent.hp = Math.max(1, parent.hp - Math.round(parent.mhp * 0.08));
        }
        parent.flash = 0.18;
      }
      pickups.push({ kind: "chicken", x: e.x, y: e.y, val: 30, mag: false });
      floats.push({ x: e.x, y: e.y - 20, txt: "🪞 幻影破灭·反噬本体!", col: "#e879f9", life: 1.2, vy: -22 });
      return;
    }

    if (e.boss) {
      bossKills++;
      const tier = e.bossTier || def.bossTier || 1;
      const chestVal = e.isEliteBoss ? Math.min(4, Math.max(2, tier + 1)) : (eco.seals > 0 ? Math.min(4, tier + 1) : tier);
      pickups.push({ kind: "chest", x: e.x, y: e.y, val: chestVal, mag: false });
      for (let gIdx = 0; gIdx < tier + 1; gIdx++) {
        const a = (Math.PI * 2 * gIdx) / (tier + 1);
        pickups.push({ kind: "gem_r", x: e.x + Math.cos(a) * 18, y: e.y + Math.sin(a) * 18, val: 16 + tier * 8, mag: false });
      }
      if (tier >= 3 || e.isEliteBoss) {
        pickups.push({ kind: tier === 4 ? "rosary" : "magnet", x: e.x + 20, y: e.y - 12, val: 1, mag: false });
      }
      applyShake(0.24, 6);
      if (!isMp) hitSlowTimer = Math.max(hitSlowTimer, 0.044);
      playVsTone(660, 0.22, "triangle", 0.09, 1180, ctx.sfx);

      if (!enemies.some((other) => other !== e && other.isProgressBoss)) {
        for (let pi = pickups.length - 1; pi >= 0; pi--) {
          if (pickups[pi].kind === "seal_node") pickups.splice(pi, 1);
        }
      }
      if (e.isEliteBoss) {
        eliteBossKills++;
        for (const pl of players) if (pl.alive) pl.guaranteedSpecials = (pl.guaranteedSpecials || 0) + 1;
        floats.push({ x: e.x, y: e.y - 26, txt: `🏆 精英Boss【${def.name}】击破! +特殊卡保底`, col: "#f43f5e", life: 1.7, vy: -20 });
      } else {
        normalBossKills++;
        floats.push({ x: e.x, y: e.y - 24, txt: `👑 [${CHEST_TIERS[tier]?.tag || "T1"}] ${def.name} 击破!`, col: "#fde047", life: 1.5, vy: -20 });
        if (def.finalBoss && !endlessMode) {
          triggerGameOver(true);
          return;
        }
        if (normalBossKills % 2 === 0) {
          pendingEliteBossTimer = 1.4;
          showWaveBanner(`⚠️ 已击破 ${normalBossKills} 位普通首领！高阶【精英 Boss】即将破界降临！`);
        }
      }
    } else if (e.elite) {
      const eTier = eco.seals > 0 || simTime > 240 ? 2 : 1;
      pickups.push({ kind: "chest", x: e.x, y: e.y, val: eTier, mag: false });
      applyShake(0.16, 4.5);
      if (!isMp) hitSlowTimer = Math.max(hitSlowTimer, 0.036);
    } else if (pickups.length < 220) {
      const upgraded = eco.lootBonus > 0 && Math.random() < eco.lootBonus * 0.22;
      const gKind = e.xp >= 12 ? "gem_r" : (e.xp >= 5 || upgraded) ? "gem_g" : "gem_b";
      pickups.push({ kind: gKind, x: e.x, y: e.y, val: e.xp + (upgraded ? 2 : 0), mag: false });
      if (Math.random() < 0.05 + eco.lootBonus * 0.06) {
        pickups.push({ kind: "coin", x: e.x + 8, y: e.y + 4, val: Math.round((4 + Math.floor(simTime / 60)) * (1 + eco.lootBonus)), mag: false });
      }
    }
  }

  function pushSkillFlash(item) {
    if (skillFlashes.length >= 36) skillFlashes.shift();
    skillFlashes.push(item);
  }

  function findAutoTargets(p, maxDist = 460, count = 1, preferBoss = false) {
    if (!p || enemies.length === 0) return [];
    const cand = [];
    if (enemyGrid.size > 0 && maxDist <= 520) {
      const gx0 = Math.floor((p.x - maxDist) / GRID_CELL);
      const gx1 = Math.floor((p.x + maxDist) / GRID_CELL);
      const gy0 = Math.floor((p.y - maxDist) / GRID_CELL);
      const gy1 = Math.floor((p.y + maxDist) / GRID_CELL);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const bucket = enemyGrid.get(gridKey(gx, gy));
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const e = enemies[bucket[bi]];
            if (!e || e.hp <= 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d <= maxDist) {
              const score = preferBoss
                ? (e.boss && d < 320 ? d * 0.55 : e.elite && d < 280 ? d * 0.72 : d)
                : d;
              cand.push({ e, d, score });
            }
          }
        }
      }
    } else {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d <= maxDist) {
          const score = preferBoss
            ? (e.boss && d < 320 ? d * 0.55 : e.elite && d < 280 ? d * 0.72 : d)
            : d;
          cand.push({ e, d, score });
        }
      }
    }
    if (cand.length === 0) return [];
    cand.sort((a, b) => a.score - b.score);
    return cand.slice(0, count).map((x) => x.e);
  }

  // ===== All 10 Auto-Locking & VFX-Enhanced Weapons + Relic Auras =====
  function stepWeaponsForPlayer(p, dt) {
    if (!p.alive) { p.lockTargetId = null; return; }
    const st = getPlayerStats(p);
    if (st.regen > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + st.regen * dt);

    const primaryLock = findAutoTargets(p, 460, 1, true)[0];
    p.lockTargetId = primaryLock ? primaryLock.id : null;

    // Relic T3 Passive Pulses: Dragon Heart (Fiery Wave) & Frost Core (Frost Nova)
    if ((p.relics?.dragon_heart || 0) > 0) {
      p.relicNovaCd = (p.relicNovaCd ?? 3.5) - dt;
      if (p.relicNovaCd <= 0) {
        p.relicNovaCd = 3.5;
        const rad = 128 * st.area;
        const dmg = (34 + level * 4) * st.might * Math.min(2, p.relics.dragon_heart);
        bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: rad, col: "#f97316", life: 0.28, maxLife: 0.28 });
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= rad + e.r) {
            if (damageEnemy(e, dmg, p, Object.keys(p.weapons)[0] || "whip", 95, p.x, p.y)) enemies.splice(i, 1);
          }
        }
        spawnBurstParticles(p.x, p.y, "#f97316", 8);
      }
    }
    if ((p.relics?.frost_core || 0) > 0) {
      p.relicFrostCd = (p.relicFrostCd ?? 4.2) - dt;
      if (p.relicFrostCd <= 0) {
        p.relicFrostCd = 4.2;
        const rad = 140 * st.area;
        const dmg = (24 + level * 3) * st.might * Math.min(2, p.relics.frost_core);
        bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: rad, col: "#38bdf8", life: 0.30, maxLife: 0.30 });
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= rad + e.r) {
            if (damageEnemy(e, dmg, p, Object.keys(p.weapons)[0] || "whip", 140, p.x, p.y)) enemies.splice(i, 1);
          }
        }
        spawnBurstParticles(p.x, p.y, "#67e8f9", 8);
      }
    }

    // 1. Whip / Bloody Tear (360° Auto-Lock Dark-Red Sonic Lash)
    if (p.weapons.whip) {
      const lv = p.weapons.whip;
      const evo = !!p.evos.whip;
      const lb = getWeaponLimitBonus(p, "whip");
      p.cooldowns.whip -= dt;
      if (p.cooldowns.whip <= 0) {
        p.cooldowns.whip = (evo ? 0.95 : Math.max(0.86, 1.32 - lv * 0.08)) * st.cooldownMult;
        p.pulse = Math.max(p.pulse || 0, 0.14);
        p.castAnim = Math.max(p.castAnim || 0, 0.22);
        const strikes = evo ? (2 + Math.min(2, lb.extraAmt)) : (lv >= 3 ? 2 : 1);
        const reach = (118 + lv * 10) * st.area * lb.areaMult * (evo ? 1.18 : 1);
        const thick = (34 + lv * 3) * st.area * lb.areaMult * (evo ? 1.18 : 1);
        const dmg = (18 + lv * 5) * st.might * lb.dmgMult * (evo ? 1.35 : 1);
        const tgts = findAutoTargets(p, Math.max(200, reach + 75), strikes, true);
        const fallbackAng = Math.atan2(p.fy, p.fx);
        for (let sIdx = 0; sIdx < strikes; sIdx++) {
          const tgt = tgts[sIdx] || tgts[0];
          const ang = tgt
            ? Math.atan2(tgt.y - p.y, tgt.x - p.x) + (tgts.length === 1 && sIdx % 2 === 1 ? Math.PI : 0)
            : fallbackAng + (sIdx % 2 === 1 ? Math.PI : 0);
          const cosA = Math.cos(ang), sinA = Math.sin(ang);
          const cx = p.x + cosA * (reach * 0.52);
          const cy = p.y + sinA * (reach * 0.52);
          const sign = cosA >= 0 ? 1 : -1;
          slashedFx.push({ x: cx, y: cy, ox: p.x, oy: p.y, w: reach, h: thick, ang, evo, seed: Math.random() * 6.28, life: 0.30, maxLife: 0.30, sign });
          if (isMp && netVfxQueue.length < 14) netVfxQueue.push([0, Math.round(cx), Math.round(cy), Math.round(reach), Math.round(thick), evo ? 1 : 0, sign, Number(ang.toFixed(2)), Math.round(p.x), Math.round(p.y)]);
          pushSkillFlash({ kind: "whip_pop", x: p.x + cosA * (reach * 0.96), y: p.y + sinA * (reach * 0.96), r: evo ? 28 : 21, col: evo ? "#f43f5e" : "#dc2626", ang, life: 0.24, maxLife: 0.24 });
          let hitPops = 0;
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            const dx = e.x - cx, dy = e.y - cy;
            const along = dx * cosA + dy * sinA;
            const perp = -dx * sinA + dy * cosA;
            if (Math.abs(along) <= reach * 0.56 + e.r && Math.abs(perp) <= thick * 0.68 + e.r) {
              const died = damageEnemy(e, dmg, p, "whip", evo ? 140 : 110, p.x, p.y, evo);
              if (hitPops < 3) {
                hitPops++;
                pushSkillFlash({ kind: "whip_pop", x: e.x, y: e.y, r: evo ? 22 : 16, col: evo ? "#be123c" : "#991b1b", ang, life: 0.20, maxLife: 0.20 });
              }
              if (evo && Math.random() < 0.24) p.hp = Math.min(p.maxHp, p.hp + 1);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(cx, cy, reach * 0.45);
        }
        playWhipSonicSfx(evo, ctx.sfx);
      }
    }

    // 2. Magic Wand / Holy Wand (Auto-Lock + Smooth Homing)
    if (p.weapons.wand) {
      const lv = p.weapons.wand;
      const evo = !!p.evos.wand;
      const lb = getWeaponLimitBonus(p, "wand");
      p.cooldowns.wand -= dt;
      if (p.cooldowns.wand <= 0 && enemies.length > 0) {
        p.cooldowns.wand = (evo ? 0.24 : Math.max(0.45, 1.05 - lv * 0.10)) * st.cooldownMult;
        const count = (evo ? 1 : (1 + Math.floor(lv / 4) + st.amount)) + lb.extraAmt;
        const sorted = findAutoTargets(p, 360, count, false);
        for (let k = 0; k < sorted.length; k++) {
          const tgt = sorted[k];
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          const spd = 345 * st.projSpeed * (evo ? 1.25 : 1);
          projectiles.push({
            kind: evo ? 1 : 0, owner: p.slot, wId: "wand",
            x: p.x, y: p.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            r: (evo ? 8 : 6) * lb.areaMult, dmg: (14 + lv * 4) * st.might * lb.dmgMult * (evo ? 1.28 : 1),
            pierce: evo ? 2 : 1, homing: evo ? 7.6 : 6.0, trail: [{ x: p.x, y: p.y }],
            hitIds: new Set(), life: 1.35
          });
          if (k === 0) pushSkillFlash({ kind: "cast_arcane", x: p.x + Math.cos(ang) * 14, y: p.y + Math.sin(ang) * 14, r: evo ? 17 : 13, col: evo ? "#facc15" : "#38bdf8", ang, life: 0.20, maxLife: 0.20 });
        }
        if (sorted.length > 0) playArcaneSfx(evo, ctx.sfx);
      }
    }

    // 3. Knife / Thousand Edge (Auto-Lock Even When Kiting Away!)
    if (p.weapons.knife) {
      const lv = p.weapons.knife;
      const evo = !!p.evos.knife;
      const lb = getWeaponLimitBonus(p, "knife");
      p.cooldowns.knife -= dt;
      if (p.cooldowns.knife <= 0) {
        p.cooldowns.knife = (evo ? 0.18 : Math.max(0.35, 0.85 - lv * 0.09)) * st.cooldownMult;
        const count = (evo ? 2 : (1 + Math.floor(lv / 3) + st.amount)) + lb.extraAmt;
        const tgts = findAutoTargets(p, 355, Math.max(1, count), true);
        const baseAng = tgts[0] ? Math.atan2(tgts[0].y - p.y, tgts[0].x - p.x) : Math.atan2(p.fy, p.fx);
        for (let i = 0; i < count; i++) {
          const tgt = tgts[i % Math.max(1, tgts.length)];
          const tgtAng = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : baseAng;
          const spread = count > 1 ? ((i - (count - 1) / 2) * (evo ? 0.05 : 0.08)) : 0;
          const ang = (tgts.length > 1 ? tgtAng : baseAng) + spread + (evo ? (Math.random() - 0.5) * 0.05 : 0);
          const spd = 460 * st.projSpeed * (evo ? 1.22 : 1);
          projectiles.push({
            kind: evo ? 3 : 2, owner: p.slot, wId: "knife",
            x: p.x + Math.cos(ang) * 10, y: p.y + Math.sin(ang) * 10,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            r: 5 * lb.areaMult, dmg: (13 + lv * 4) * st.might * lb.dmgMult * (evo ? 1.28 : 1),
            pierce: evo ? 2 : (lv >= 4 ? 2 : 1), homing: evo ? 3.8 : 3.0, trail: [{ x: p.x, y: p.y }],
            hitIds: new Set(), life: 1.0
          });
        }
        pushSkillFlash({ kind: "cast_blade", x: p.x + Math.cos(baseAng) * 15, y: p.y + Math.sin(baseAng) * 15, r: evo ? 18 : 13, col: evo ? "#34d399" : "#e2e8f0", ang: baseAng, life: 0.16, maxLife: 0.16 });
        playBladeSfx(evo, ctx.sfx);
      }
    }

    // 4. Garlic / Soul Eater (Rotating Rune Aura + Impact Ripples)
    if (p.weapons.garlic) {
      const lv = p.weapons.garlic;
      const evo = !!p.evos.garlic;
      const lb = getWeaponLimitBonus(p, "garlic");
      p.cooldowns.garlic -= dt;
      if (p.cooldowns.garlic <= 0) {
        p.cooldowns.garlic = evo ? 0.30 : 0.38;
        const radius = (62 + lv * 9) * st.area * lb.areaMult * (evo ? 1.28 : 1);
        const dmg = (8 + lv * 3) * st.might * lb.dmgMult * (evo ? 1.45 : 1);
        let hitAny = false;
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          if (Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.r) {
            hitAny = true;
            const died = damageEnemy(e, dmg, p, "garlic", evo ? 65 : 48, p.x, p.y);
            if (died) enemies.splice(i, 1);
          }
        }
        if (hitAny) pushSkillFlash({ kind: "garlic_wave", x: p.x, y: p.y, r: radius, col: evo ? "#c084fc" : "#fde047", life: 0.24, maxLife: 0.24 });
        breakBraziersInCircle(p.x, p.y, radius);
      }
    }

    // 5. King Bible / Unholy Vespers
    if (p.weapons.bible) {
      const lv = p.weapons.bible;
      const evo = !!p.evos.bible;
      const lb = getWeaponLimitBonus(p, "bible");
      const count = Math.min(8, (evo ? 4 : 1 + Math.ceil(lv * 0.8)) + st.amount + lb.extraAmt);
      const orbitBoost = p.dashOrbitBoost > 0 ? 1.38 : 1;
      const orbitR = (76 + lv * 4) * st.area * lb.areaMult * (evo ? 1.12 : 1) * orbitBoost;
      const spinSpd = (evo ? 4.3 : 2.9 + lv * 0.22) * orbitBoost;
      const dmg = (13 + lv * 4) * st.might * lb.dmgMult * (evo ? 1.32 : 1);
      if (frame % 9 === 0) {
        let bibleHit = false;
        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = p.x + Math.cos(ang) * orbitR;
          const by = p.y + Math.sin(ang) * orbitR;
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - bx, e.y - by) <= 19 + e.r) {
              if (!bibleHit) {
                bibleHit = true;
                pushSkillFlash({ kind: "hit_holy", x: bx, y: by, r: evo ? 19 : 14, col: evo ? "#fb7185" : "#fbbf24", ang, life: 0.18, maxLife: 0.18 });
              }
              const died = damageEnemy(e, dmg, p, "bible", 82, p.x, p.y);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(bx, by, 20);
        }
        if (bibleHit) playHolyChimeSfx(ctx.sfx);
      }
    }

    // 6. Lightning Ring / Thunder Loop (Auto-Lock High-Threat Targets)
    if (p.weapons.lightning) {
      const lv = p.weapons.lightning;
      const evo = !!p.evos.lightning;
      const lb = getWeaponLimitBonus(p, "lightning");
      p.cooldowns.lightning -= dt;
      if (p.cooldowns.lightning <= 0 && enemies.length > 0) {
        p.cooldowns.lightning = (evo ? 1.55 : Math.max(1.65, 2.9 - lv * 0.20)) * st.cooldownMult;
        const strikes = (evo ? 3 : 1 + Math.ceil(lv * 0.5)) + st.amount + lb.extraAmt;
        const candidates = findAutoTargets(p, 350, strikes * 2, true);
        const pool = candidates.length > 0 ? candidates : enemies;
        const blastR = (48 + lv * 5) * st.area * lb.areaMult * (evo ? 1.28 : 1);
        const dmg = (24 + lv * 7) * st.might * lb.dmgMult * (evo ? 1.38 : 1);
        for (let k = 0; k < Math.min(strikes, pool.length); k++) {
          const tgt = pool[k % pool.length];
          const tx = tgt.x, ty = tgt.y;
          lightningFx.push({ x: tx, y: ty, px: p.x, py: p.y, r: blastR, evo, seed: Math.random() * 100, life: 0.30, maxLife: 0.30 });
          if (isMp && netVfxQueue.length < 14) netVfxQueue.push([1, Math.round(tx), Math.round(ty), Math.round(blastR), evo ? 1 : 0]);
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (Math.hypot(e.x - tx, e.y - ty) <= blastR + e.r) {
              const died = damageEnemy(e, dmg, p, "lightning", 50, tx, ty);
              if (died) enemies.splice(i, 1);
            }
          }
          breakBraziersInCircle(tx, ty, blastR);
        }
        applyShake(0.08, 2.5);
        playThunderCrackSfx(evo, ctx.sfx);
      }
    }

    // 7. Axe / Death Spiral (Auto-Targeted Parabolic Throw)
    if (p.weapons.axe) {
      const lv = p.weapons.axe;
      const evo = !!p.evos.axe;
      const lb = getWeaponLimitBonus(p, "axe");
      p.cooldowns.axe -= dt;
      if (p.cooldowns.axe <= 0) {
        p.cooldowns.axe = (evo ? 1.75 : Math.max(1.35, 2.25 - lv * 0.14)) * st.cooldownMult;
        if (evo) {
          const cnt = 6 + st.amount + lb.extraAmt;
          for (let i = 0; i < cnt; i++) {
            const a = (Math.PI * 2 * i) / cnt + simTime * 0.4;
            const spd = 270 * st.projSpeed;
            projectiles.push({
              kind: 5, owner: p.slot, wId: "axe",
              x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              r: 13 * st.area * lb.areaMult, dmg: 36 * st.might * lb.dmgMult, pierce: 99, trail: [], hitIds: new Set(), life: 1.65
            });
          }
        } else {
          const cnt = 1 + Math.floor(lv / 2) + st.amount + lb.extraAmt;
          const tgts = findAutoTargets(p, 330, cnt, true);
          for (let i = 0; i < cnt; i++) {
            const tgt = tgts[i % Math.max(1, tgts.length)];
            const vx = tgt
              ? clamp((tgt.x - p.x) / 0.56 + (i - (cnt - 1) / 2) * 28, -240, 240) * st.projSpeed
              : (i % 2 === 0 ? 1 : -1) * (65 + Math.random() * 85) * st.projSpeed;
            const vy = tgt
              ? clamp((tgt.y - p.y - 145) / 0.44, -360, -230) * st.projSpeed
              : -(290 + Math.random() * 60) * st.projSpeed;
            projectiles.push({
              kind: 4, owner: p.slot, wId: "axe", grav: 520,
              x: p.x, y: p.y - 8, vx, vy,
              r: 11 * st.area * lb.areaMult, dmg: (20 + lv * 6) * st.might * lb.dmgMult, pierce: 3 + lv, trail: [], hitIds: new Set(), life: 1.50
            });
          }
        }
        pushSkillFlash({ kind: "cast_cleave", x: p.x, y: p.y, r: evo ? 26 : 18, col: evo ? "#f43f5e" : "#fb923c", ang: simTime * 2.5, life: 0.22, maxLife: 0.22 });
        playAxeWhooshSfx(evo, ctx.sfx);
      }
    }

    // 8. Cross / Heaven Sword (Auto-Lock High-Threat Target)
    if (p.weapons.cross) {
      const lv = p.weapons.cross;
      const evo = !!p.evos.cross;
      const lb = getWeaponLimitBonus(p, "cross");
      p.cooldowns.cross -= dt;
      if (p.cooldowns.cross <= 0 && enemies.length > 0) {
        p.cooldowns.cross = (evo ? 1.15 : Math.max(1.15, 1.9 - lv * 0.12)) * st.cooldownMult;
        const cnt = (evo ? 2 : 1 + Math.floor(lv / 3)) + st.amount + lb.extraAmt;
        const tgts = findAutoTargets(p, 360, Math.max(1, cnt), true);
        const baseA = tgts[0] ? Math.atan2(tgts[0].y - p.y, tgts[0].x - p.x) : Math.atan2(p.fy, p.fx);
        for (let i = 0; i < cnt; i++) {
          const tgt = tgts[i % Math.max(1, tgts.length)];
          const a = (tgts.length > 1 && tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : baseA) + (i - (cnt - 1) / 2) * 0.24;
          const spd = 290 * st.projSpeed * (evo ? 1.2 : 1);
          projectiles.push({
            kind: evo ? 7 : 6, owner: p.slot, wId: "cross", boomerang: true,
            bx: Math.cos(a) * -460, by: Math.sin(a) * -460,
            x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: (evo ? 14 : 10) * st.area * lb.areaMult, dmg: (18 + lv * 6) * st.might * lb.dmgMult * (evo ? 1.42 : 1),
            crit: evo, pierce: 99, trail: [], hitIds: new Set(), life: 1.95
          });
        }
        pushSkillFlash({ kind: "cast_arcane", x: p.x + Math.cos(baseA) * 14, y: p.y + Math.sin(baseA) * 14, r: evo ? 18 : 14, col: evo ? "#fef08a" : "#38bdf8", ang: baseA, life: 0.18, maxLife: 0.18 });
        playHolyChimeSfx(ctx.sfx);
      }
    }

    // 9. Santa Water / La Borra (Auto-Targeted Thrown Flasks -> Holy Pools)
    if (p.weapons.water) {
      const lv = p.weapons.water;
      const evo = !!p.evos.water;
      const lb = getWeaponLimitBonus(p, "water");
      p.cooldowns.water -= dt;
      if (p.cooldowns.water <= 0) {
        p.cooldowns.water = (evo ? 1.65 : Math.max(1.75, 2.8 - lv * 0.16)) * st.cooldownMult;
        const cnt = (evo ? 2 : 1 + Math.floor(lv / 2)) + st.amount + lb.extraAmt;
        const tgts = findAutoTargets(p, 290, cnt, true);
        for (let i = 0; i < cnt; i++) {
          const tgt = tgts[i % Math.max(1, tgts.length)];
          const tx = tgt ? tgt.x + (Math.random() - 0.5) * 18 : p.x + Math.cos(rng() * Math.PI * 2) * (70 + rng() * 90);
          const ty = tgt ? tgt.y + (Math.random() - 0.5) * 18 : p.y + Math.sin(rng() * Math.PI * 2) * (70 + rng() * 90);
          if (waterFlasks.length < 18) {
            waterFlasks.push({
              owner: p.slot,
              sx: p.x, sy: p.y, tx, ty,
              r: (40 + lv * 5) * st.area * lb.areaMult * (evo ? 1.28 : 1),
              dmg: (8 + lv * 3) * st.might * lb.dmgMult * (evo ? 1.35 : 1),
              evo,
              t: 0,
              dur: 0.30
            });
          }
        }
        playVsTone(evo ? 480 : 390, 0.06, "sine", 0.03, 290, ctx.sfx);
      }
    }

    // 10. Fire Wand / Hellfire (Auto-Lock + Mild Homing + Comet Trails)
    if (p.weapons.firewand) {
      const lv = p.weapons.firewand;
      const evo = !!p.evos.firewand;
      const lb = getWeaponLimitBonus(p, "firewand");
      p.cooldowns.firewand -= dt;
      if (p.cooldowns.firewand <= 0 && enemies.length > 0) {
        p.cooldowns.firewand = (evo ? 1.45 : Math.max(1.45, 2.25 - lv * 0.13)) * st.cooldownMult;
        const cnt = (evo ? 3 : 1 + Math.ceil(lv / 2)) + st.amount + lb.extraAmt;
        const tgts = findAutoTargets(p, 365, Math.max(1, cnt), true);
        const baseA = tgts[0] ? Math.atan2(tgts[0].y - p.y, tgts[0].x - p.x) : Math.atan2(p.fy, p.fx);
        for (let i = 0; i < cnt; i++) {
          const a = baseA + (i - (cnt - 1) / 2) * 0.16;
          const spd = 260 * st.projSpeed * (evo ? 1.15 : 1);
          projectiles.push({
            kind: evo ? 9 : 8, owner: p.slot, wId: "firewand",
            x: p.x, y: p.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            r: (evo ? 13 : 9) * st.area * lb.areaMult, dmg: (22 + lv * 7) * st.might * lb.dmgMult * (evo ? 1.42 : 1),
            pierce: evo ? 99 : 2, homing: evo ? 3.2 : 2.6, trail: [{ x: p.x, y: p.y }],
            hitIds: new Set(), life: 1.75
          });
        }
        pushSkillFlash({ kind: "cast_arcane", x: p.x + Math.cos(baseA) * 16, y: p.y + Math.sin(baseA) * 16, r: evo ? 18 : 13, col: evo ? "#ef4444" : "#f97316", ang: baseA, life: 0.16, maxLife: 0.16 });
        playFireBlastSfx(evo, ctx.sfx);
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

  function damagePlayer(p, rawDmg) {
    if (!p || !p.alive || p.invuln > 0) return false;
    const st = getPlayerStats(p);
    const dmg = Math.max(1, Math.round(rawDmg * (st.armorMult || 1)));
    p.hp = Math.max(0, p.hp - dmg);
    p.invuln = 0.24;
    p.hurtFlash = 0.18;
    playerHurtFlash = Math.max(playerHurtFlash, 0.22);
    p.pulse = Math.max(p.pulse || 0, 0.14);
    applyShake(0.09, 3);
    playVsTone(140, 0.08, "sawtooth", 0.06, 75, ctx.sfx, 0, "p1");

    if (p.hp <= 0) {
      if ((p.revives || 0) > 0) {
        p.revives--;
        const hasChrono = (p.specials?.chrono_reversal || 0) > 0;
        p.hp = Math.max(1, Math.round(p.maxHp * (hasChrono ? 0.45 : 0.65)));
        p.invuln = 2.4;
        p.pulse = 0.35;
        applyShake(0.25, 5.5);
        spawnBurstParticles(p.x, p.y, hasChrono ? "#38bdf8" : "#fde047", 18);
        bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: 160, col: hasChrono ? "#38bdf8" : "#fde047", life: 0.36, maxLife: 0.36 });
        if (hasChrono) {
          for (let ei = enemyProjectiles.length - 1; ei >= 0; ei--) {
            if (Math.hypot(enemyProjectiles[ei].x - p.x, enemyProjectiles[ei].y - p.y) < 250) enemyProjectiles.splice(ei, 1);
          }
        }
        for (const e of enemies) {
          const dist = Math.hypot(e.x - p.x, e.y - p.y) || 1;
          if (dist < 170) {
            const ang = Math.atan2(e.y - p.y, e.x - p.x);
            const resist = e.boss ? 0.35 : 1;
            e.kbx += Math.cos(ang) * 260 * resist;
            e.kby += Math.sin(ang) * 260 * resist;
          }
        }
        floats.push({ x: p.x, y: p.y - 24, txt: hasChrono ? "⏳ 时空回溯触发！" : "✨ 永生十字章触发！", col: hasChrono ? "#7dd3fc" : "#fde047", life: 1.5, vy: -22 });
        playVsTone(523, 0.18, "triangle", 0.09, 1046, ctx.sfx);
        return false;
      }
      p.alive = false;
      p.reviveProg = 0;
      floats.push({ x: p.x, y: p.y - 18, txt: "🪦 倒下!", col: "#ef4444", life: 1.4, vy: -20 });
      if (players.every((pl) => !pl.alive)) {
        triggerGameOver(false);
        return true;
      }
    }
    return false;
  }

  function startBossSkillTelegraph(e, sk, target) {
    if (!e || !target) return false;
    const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[6];
    const tier = e.bossTier || 1;
    const chosen = sk || def.skill1 || def.skill || "dash";
    const wMult = e.isEliteBoss ? 0.85 : 1;
    e.windupType = chosen;
    const skTagMap = {
      dash_chain: "⚡二段连环突袭",
      snipe_fan: "🩸三线死光狙击",
      multi_nova: "☄️三点连环震爆",
      spiral_ring: "🌀双波螺旋弹幕"
    };
    const labelTxt = e.isEliteBoss ? (skTagMap[chosen] || def.skillLabel) : def.skillLabel;
    if (labelTxt) {
      const isSingle = chosen === "dash" || chosen === "dash_chain" || chosen === "snipe" || chosen === "snipe_fan";
      floats.push({ x: e.x, y: e.y - e.r - 16, txt: labelTxt, col: isSingle ? "#fca5a5" : "#fdba74", life: 1.05, vy: -18 });
    }
    if (chosen === "dash" || chosen === "dash_chain") {
      e.windup = (chosen === "dash_chain" ? 0.50 : 0.68) * wMult;
      e.windupTarget = { x: target.x, y: target.y };
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "line", x: e.x, y: e.y, tx: target.x, ty: target.y, col: chosen === "dash_chain" ? "#f43f5e" : "#ef4444", life: e.windup, maxLife: e.windup });
      playBossWarnSfx("single", ctx.sfx);
    } else if (chosen === "snipe") {
      e.windup = 0.72 * wMult;
      const sAng = Math.atan2(target.y - e.y, target.x - e.x);
      e.windupTarget = { x: target.x, y: target.y, ang: sAng };
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "snipe", x: e.x, y: e.y, tx: target.x, ty: target.y, ang: sAng, r: 440, col: "#dc2626", life: e.windup, maxLife: e.windup });
      playBossWarnSfx("single", ctx.sfx);
    } else if (chosen === "snipe_fan") {
      e.windup = 0.60 * wMult;
      const baseA = Math.atan2(target.y - e.y, target.x - e.x);
      const fan = [-0.26, 0, 0.26];
      e.windupTarget = { ang: baseA, fan };
      for (const off of fan) {
        const fa = baseA + off;
        if (bossTelegraphs.length < 18) {
          bossTelegraphs.push({ kind: "snipe", x: e.x, y: e.y, tx: e.x + Math.cos(fa) * 240, ty: e.y + Math.sin(fa) * 240, ang: fa, r: 460, col: "#f43f5e", life: e.windup, maxLife: e.windup });
        }
      }
      playBossWarnSfx("single", ctx.sfx);
    } else if (chosen === "cone") {
      e.windup = 0.78 * wMult;
      const cAng = Math.atan2(target.y - e.y, target.x - e.x);
      const cr = 155 + tier * 18;
      const spread = 1.22;
      e.windupTarget = { ang: cAng, r: cr, spread };
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "cone", x: e.x, y: e.y, r: cr, ang: cAng, spread, col: def.novaIce ? "#38bdf8" : "#f97316", life: e.windup, maxLife: e.windup });
      playBossWarnSfx("aoe", ctx.sfx);
    } else if (chosen === "ring" || chosen === "spiral_ring") {
      e.windup = (chosen === "spiral_ring" ? 0.50 : 0.58) * wMult;
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "ring", x: e.x, y: e.y, r: e.r + 38, col: chosen === "spiral_ring" ? "#c084fc" : (def.col || "#ef4444"), life: e.windup, maxLife: e.windup });
      playBossWarnSfx("aoe", ctx.sfx);
    } else if (chosen === "nova") {
      e.windup = 0.82 * wMult;
      const nr = 96 + tier * 15;
      e.windupTarget = { x: e.x, y: e.y, r: nr };
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "nova", x: e.x, y: e.y, r: nr, col: def.novaIce ? "#38bdf8" : "#ef4444", life: e.windup, maxLife: e.windup });
      playBossWarnSfx("aoe", ctx.sfx);
    } else if (chosen === "multi_nova") {
      e.windup = 0.74 * wMult;
      const nr = 86 + tier * 10;
      const pts = [
        { x: e.x, y: e.y, r: nr },
        { x: target.x, y: target.y, r: nr * 0.92 },
        { x: target.x + (target.fx || 1) * 72, y: target.y + (target.fy || 0) * 72, r: nr * 0.88 }
      ];
      e.windupTarget = { pts };
      for (const pt of pts) {
        if (bossTelegraphs.length < 18) bossTelegraphs.push({ kind: "nova", x: pt.x, y: pt.y, r: pt.r, col: "#f43f5e", life: e.windup, maxLife: e.windup });
      }
      playBossWarnSfx("aoe", ctx.sfx);
    } else {
      e.windupType = "summon";
      e.windup = 0.62 * wMult;
      if (bossTelegraphs.length < 16) bossTelegraphs.push({ kind: "summon", x: e.x, y: e.y, r: e.r + 38, col: "#a855f7", life: e.windup, maxLife: e.windup });
      playBossWarnSfx("aoe", ctx.sfx);
    }
    return true;
  }

  // ===== Step Host Simulation =====
  function triggerHeroDashSkill(p, dx, dy, st) {
    const ch = CHARACTERS[p.charId] || CHARACTERS.antonio;
    const dl = Math.hypot(dx, dy) || 1;
    const ux = dx / dl, uy = dy / dl;
    const ang = Math.atan2(uy, ux);
    const dmgBase = (22 + level * 4.5) * (st.might || 1);
    p.castAnim = Math.max(p.castAnim || 0, 0.24);
    dashSkillCount++;
    spawnBurstParticles(p.x, p.y, ch.color || "#38bdf8", 8);

    if (ch.id === "antonio") {
      // 猩红突袭：落点方向挥出暗红血爆斩，命中 >= 2 怪小幅回血
      const reach = 108 * (st.area || 1);
      const cx = p.x + ux * (reach * 0.56), cy = p.y + uy * (reach * 0.56);
      slashedFx.push({ x: cx, y: cy, ox: p.x, oy: p.y, w: reach, h: 36, ang, evo: true, seed: Math.random() * 6.28, life: 0.30, maxLife: 0.30, sign: ux >= 0 ? 1 : -1 });
      if (isMp && netVfxQueue.length < 14) netVfxQueue.push([0, Math.round(cx), Math.round(cy), Math.round(reach), 36, 1, ux >= 0 ? 1 : -1, Number(ang.toFixed(2)), Math.round(p.x), Math.round(p.y)]);
      let hits = 0;
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (Math.hypot(e.x - cx, e.y - cy) <= reach * 0.62 + e.r) {
          hits++;
          if (damageEnemy(e, dmgBase * 1.15, p, ch.weapon, 130, p.x, p.y, false)) enemies.splice(i, 1);
        }
      }
      if (hits >= 2) p.hp = Math.min(p.maxHp, p.hp + 2);
      playWhipSonicSfx(true, ctx.sfx);
    } else if (ch.id === "imelda") {
      // 闪现奥爆：原地释放 2 枚追踪奥术球
      const tgts = findAutoTargets(p, 380, 2, true);
      for (let i = 0; i < 2; i++) {
        const tgt = tgts[i % Math.max(1, tgts.length)];
        const ba = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : ang + (i === 0 ? -0.35 : 0.35);
        projectiles.push({
          kind: 1, owner: p.slot, wId: ch.weapon,
          x: p.x, y: p.y, vx: Math.cos(ba) * 350, vy: Math.sin(ba) * 350,
          r: 8 * (st.area || 1), dmg: dmgBase, pierce: 2, homing: 4.8,
          trail: [{ x: p.x, y: p.y }], hitIds: new Set(), life: 1.4
        });
      }
      pushSkillFlash({ kind: "cast_arcane", x: p.x, y: p.y, r: 22, col: "#38bdf8", ang, life: 0.22, maxLife: 0.22 });
      playArcaneSfx(true, ctx.sfx);
    } else if (ch.id === "gennaro") {
      // 影步背刺：突袭路径暴击背刺斩
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        const px = p.x + ux * 44, py = p.y + uy * 44;
        if (Math.hypot(e.x - px, e.y - py) <= 68 + e.r) {
          pushSkillFlash({ kind: "hit_slash", x: e.x, y: e.y, ang, col: "#34d399", life: 0.18, maxLife: 0.18 });
          if (damageEnemy(e, dmgBase * 1.1, p, ch.weapon, 55, p.x, p.y, true)) enemies.splice(i, 1);
        }
      }
      playBladeSfx(true, ctx.sfx);
    } else if (ch.id === "pasqualina") {
      // 圣光扩环：0.85s 护环加速扩张 + 推开近身怪
      p.dashOrbitBoost = 0.85;
      const rad = 112 * (st.area || 1);
      bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: rad, col: "#a855f7", life: 0.28, maxLife: 0.28 });
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (Math.hypot(e.x - p.x, e.y - p.y) <= rad + e.r) {
          if (damageEnemy(e, dmgBase * 0.9, p, ch.weapon, 150, p.x, p.y)) enemies.splice(i, 1);
        }
      }
      playHolyChimeSfx(ctx.sfx);
    } else if (ch.id === "lama") {
      // 重斧震地：落点冲击重击波 + 强击退
      const sx = p.x + ux * 54, sy = p.y + uy * 54;
      const rad = 110 * (st.area || 1);
      bossTelegraphs.push({ kind: "pulse", x: sx, y: sy, r: rad, col: "#f97316", life: 0.30, maxLife: 0.30 });
      pushSkillFlash({ kind: "hit_cleave", x: sx, y: sy, r: 28, ang, col: "#fb923c", life: 0.24, maxLife: 0.24 });
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (Math.hypot(e.x - sx, e.y - sy) <= rad + e.r) {
          if (damageEnemy(e, dmgBase * 1.28, p, ch.weapon, 195, sx, sy)) enemies.splice(i, 1);
        }
      }
      applyShake(0.12, 4);
      playFireBlastSfx(true, ctx.sfx);
    } else {
      // 克莱里奇 圣泉留痕：沿途撒出 2 滩临时圣水区
      for (let k = 0; k < 2 && holyZones.length < 22; k++) {
        holyZones.push({
          owner: p.slot,
          x: p.x + ux * (k * 42),
          y: p.y + uy * (k * 42),
          r: 48 * (st.area || 1),
          dmg: dmgBase * 0.42,
          evo: false,
          life: 2.2,
          tickCd: 0
        });
      }
      pushSkillFlash({ kind: "splash_burst", x: p.x, y: p.y, r: 42, col: "#60a5fa", life: 0.28, maxLife: 0.28 });
      playFlaskShatterSfx(false, ctx.sfx);
    }
  }

  function stepHost(dt) {
    if (!isMp && hitSlowTimer > 0) {
      hitSlowTimer = Math.max(0, hitSlowTimer - dt);
      dt *= 0.28;
    }
    simTime += dt;
    frame++;
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);
    if (bloodHarvestTimer > 0) bloodHarvestTimer = Math.max(0, bloodHarvestTimer - dt);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (playerHurtFlash > 0) playerHurtFlash = Math.max(0, playerHurtFlash - dt);
    if (xpFlashTimer > 0) {
      xpFlashTimer = Math.max(0, xpFlashTimer - dt);
      xpFillEl.classList.toggle("is-glow", xpFlashTimer > 0);
    }
    if (pendingEliteBossTimer > 0) {
      pendingEliteBossTimer -= dt;
      if (pendingEliteBossTimer <= 0) {
        pendingEliteBossTimer = 0;
        spawnEliteBoss();
      }
    }
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboKills = 0;
    }
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) waveBannerEl.hidden = true;
    }
    if (eliteIntroTimer > 0) {
      eliteIntroTimer -= dt;
      if (eliteIntroTimer <= 0) eliteIntroEl.hidden = true;
    }

    const mDef = currentMapDef();
    const localInp = getLocalInputVec();
    const moveSingle = (p, inp) => {
      if (!p || !p.alive) return;
      const st = getPlayerStats(p);
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.dashCd > 0) {
        p.dashCd = Math.max(0, p.dashCd - dt);
        if (p.dashCd === 0) p.dashReadyFlash = 0.26;
      }
      if (p.dashReadyFlash > 0) p.dashReadyFlash = Math.max(0, p.dashReadyFlash - dt);
      if (p.dashOrbitBoost > 0) p.dashOrbitBoost = Math.max(0, p.dashOrbitBoost - dt);
      if (p.pulse > 0) p.pulse = Math.max(0, p.pulse - dt);
      if (p.slowTimer > 0) p.slowTimer = Math.max(0, p.slowTimer - dt);
      if (Array.isArray(p.trail)) {
        for (let ti = p.trail.length - 1; ti >= 0; ti--) {
          p.trail[ti].life -= dt;
          if (p.trail[ti].life <= 0) p.trail.splice(ti, 1);
        }
      }

      if (inp.dash && p.dashCd <= 0) {
        const dx = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.mx : p.fx;
        const dy = Math.abs(inp.mx) > 0.05 || Math.abs(inp.my) > 0.05 ? inp.my : p.fy;
        const dl = Math.hypot(dx, dy) || 1;
        const baseCd = p.charId === "gennaro" ? 2.1 : 2.8;
        p.dashLeft = 0.16;
        p.dashMaxCd = baseCd * (st.dashCdMult || 1);
        p.dashCd = p.dashMaxCd;
        p.dashReadyFlash = 0;
        p.invuln = Math.max(p.invuln, 0.28);
        p.pulse = 0.22;
        p.dashVx = (dx / dl) * 530; p.dashVy = (dy / dl) * 530;
        triggerHeroDashSkill(p, dx, dy, st);
      }

      if (p.dashLeft > 0) p.dashLeft = p.dashLeft;
      if (p.castAnim > 0) p.castAnim = Math.max(0, p.castAnim - dt);
      const isStepping = p.dashLeft <= 0 && Math.hypot(inp.mx, inp.my) > 0.05;
      p.animTick = (p.animTick || 0) + dt * (isStepping ? 10 : 3.4);
      if (p.dashLeft > 0) {
        if (Array.isArray(p.trail) && (frame % 2 === 0 || p.trail.length < 2)) {
          p.trail.push({ x: p.x, y: p.y, fx: p.fx, life: 0.18, maxLife: 0.18 });
          if (p.trail.length > 5) p.trail.shift();
        }
        p.dashLeft = Math.max(0, p.dashLeft - dt);
        p.x += p.dashVx * dt; p.y += p.dashVy * dt;
      } else if (Math.hypot(inp.mx, inp.my) > 0.05) {
        const moveDist = st.speed * dt;
        p.x += inp.mx * moveDist; p.y += inp.my * moveDist;
        const l = Math.hypot(inp.mx, inp.my) || 1;
        p.fx = inp.mx / l; p.fy = inp.my / l;
        if (p.charId === "gennaro") {
          p.stepDist = (p.stepDist || 0) + moveDist;
          if (p.stepDist >= 240) {
            p.stepDist = 0;
            const baseA = Math.atan2(p.fy, p.fx);
            const evoK = !!p.evos?.knife;
            for (let ki = -1; ki <= 1; ki++) {
              const ka = baseA + ki * 0.18;
              projectiles.push({
                kind: evoK ? 3 : 2, owner: p.slot, wId: "knife",
                x: p.x, y: p.y, vx: Math.cos(ka) * 420, vy: Math.sin(ka) * 420,
                r: 6, dmg: (14 + level * 3) * (st.might || 1), pierce: evoK ? 3 : 1,
                trail: [{ x: p.x, y: p.y }], hitIds: new Set(), life: 1.0
              });
            }
            playBladeSfx(evoK, ctx.sfx);
          }
        }
        p.dustCd = (p.dustCd || 0) - dt;
        if (p.dustCd <= 0 && particles.length < 180) {
          p.dustCd = 0.13;
          particles.push({ x: p.x - p.fx * 6 + (Math.random() - 0.5) * 6, y: p.y + 12, vx: -p.fx * 18, vy: -8 - Math.random() * 10, col: "rgba(226,232,240,0.45)", life: 0.24 });
        }
      }
      // Hero Signature Per-Frame State & Main Weapon Awakening Check
      if (p.sigHitCd > 0) p.sigHitCd = Math.max(0, p.sigHitCd - dt);
      if (p.overhealCd > 0) p.overhealCd = Math.max(0, p.overhealCd - dt);
      if (p.sigTimer > 0) {
        p.sigTimer = Math.max(0, p.sigTimer - dt);
        if (p.sigTimer === 0 && p.charId === "antonio" && p.sigStacks > 0) {
          p.sigStacks = Math.max(0, p.sigStacks - 1);
          if (p.sigStacks > 0) p.sigTimer = 1.6;
        }
      }
      if (p.charId === "lama" && frame % 10 === 0) {
        let nearCnt = 0;
        const gx0 = Math.floor((p.x - 160) / GRID_CELL), gx1 = Math.floor((p.x + 160) / GRID_CELL);
        const gy0 = Math.floor((p.y - 160) / GRID_CELL), gy1 = Math.floor((p.y + 160) / GRID_CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gy = gy0; gy <= gy1; gy++) {
            const bkt = enemyGrid.get(gridKey(gx, gy));
            if (bkt) nearCnt += bkt.length;
          }
        }
        p.lamaStacks = Math.min(6, Math.floor(nearCnt / 6));
      }
      if (p.charId === "clerici") {
        p.sigTickCd = (p.sigTickCd ?? 6.0) - dt;
        if (p.sigTickCd <= 0) {
          p.sigTickCd = 6.0;
          p.hp = Math.min(p.maxHp, p.hp + 3);
          bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: 95, col: "#60a5fa", life: 0.30, maxLife: 0.30 });
          for (const e of enemies) {
            if (!e || e.hp <= 0 || e.boss) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
            if (d <= 95 + e.r) {
              e.kbx += ((e.x - p.x) / d) * 140;
              e.kby += ((e.y - p.y) / d) * 140;
            }
          }
          playHolyChimeSfx(ctx.sfx);
        }
      }
      const chHero = CHARACTERS[p.charId];
      if (!p.mainAwakened && chHero && p.evos?.[chHero.weapon]) {
        p.mainAwakened = true;
        const wD = WEAPONS[chHero.weapon];
        showWaveBanner(`${wD.evoIcon}【本命觉醒】${chHero.name} 进化【${wD.evoName}】，完全体姿态开启！`);
        bossTelegraphs.push({ kind: "pulse", x: p.x, y: p.y, r: 140, col: chHero.color, life: 0.38, maxLife: 0.38 });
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

    // Wave Spawning + Horde Events + 18-Boss Progressive Gauntlet (Two-Way Buff & Card Eco)
    const eco = getSpawnEcoModifiers();
    const spawnPerSec = (2.1 + simTime * 0.058) * (mDef.eliteMult > 1 ? 1.15 : 1) * eco.spawnRateMult;
    const mobCap = 160 + eco.enemyCapBonus;
    spawnAccum += spawnPerSec * dt;
    while (spawnAccum >= 1 && enemies.length < mobCap) {
      spawnAccum -= 1;
      spawnEnemyNear();
    }

    // Signature Horde Events (Bats Sweep / 360° Skeleton Ring)
    const swarmTimes = [25, 65, 115, 175, 250, 340, 440, 520];
    if (nextSwarmIdx < swarmTimes.length && simTime >= swarmTimes[nextSwarmIdx] * eco.swarmAccel) {
      const modeBat = nextSwarmIdx % 2 === 0;
      if (modeBat) {
        showWaveBanner("🦇 警告：暗夜血蝠群从两侧合围突袭！");
        for (let k = 0; k < 16 && enemies.length < mobCap + 20; k++) {
          spawnEnemyNear(nextSwarmIdx >= 4 ? 3 : 0, (k < 8 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.45, 420 + (k % 8) * 18);
        }
      } else {
        showWaveBanner("💀 警告：亡灵大军 360° 包围阵型降临！");
        for (let k = 0; k < 20 && enemies.length < mobCap + 20; k++) {
          spawnEnemyNear(nextSwarmIdx >= 4 ? 5 : 1, (Math.PI * 2 * k) / 20, 390);
        }
      }
      if (eco.oracle > 0 && enemies.length < mobCap + 24) {
        spawnEnemyNear(5, rng() * Math.PI * 2, 340, true, 1.1);
      }
      nextSwarmIdx++;
    }

    // Accelerated cadence if no active Boss on field
    const anyBossAlive = enemies.some((e) => e.boss);
    if (!anyBossAlive && nextBossAt - simTime > 12) {
      nextBossAt = simTime + 12;
    }
    if (!eliteFirstSpawned && nextBossIdx === 0 && kills >= 28) {
      eliteFirstSpawned = true;
      nextBossAt = Math.min(nextBossAt, simTime);
    }

    if (simTime >= nextBossAt) {
      if (nextBossIdx < BOSS_GAUNTLET.length) {
        const bossType = BOSS_GAUNTLET[nextBossIdx];
        const def = ENEMY_TYPES[bossType];
        const tierMeta = CHEST_TIERS[def.bossTier] || CHEST_TIERS[1];
        spawnEnemyNear(bossType, null, 345, true, 1);
        if (def.finalBoss && mDef.isFinalStage) {
          showWaveBanner(`💀🔥【最终关终焉首领降临】${def.name} · 三阶段觉醒体已入场！`);
        } else {
          showWaveBanner(`👑 [${tierMeta.tag}] 第 ${nextBossIdx + 1}/18 位首领「${def.name} · ${def.title}」降临！`);
        }
        nextBossIdx++;
        nextBossAt = simTime + 32;
        eliteFirstSpawned = true;
      } else if (endlessMode) {
        const loopIdx = nextBossIdx - BOSS_GAUNTLET.length;
        const bossType = BOSS_GAUNTLET[10 + (loopIdx % 8)];
        const hpMult = 1.45 * Math.pow(1.22, loopIdx);
        const def = ENEMY_TYPES[bossType];
        spawnEnemyNear(bossType, null, 355, true, hpMult);
        showWaveBanner(`🩸 无尽血月 · ${def.name}（×${hpMult.toFixed(1)} 强化）降临！`);
        nextBossIdx++;
        nextBossAt = simTime + 28;
      }
    }

    for (const p of players) stepWeaponsForPlayer(p, dt);

    // Step Holy Water / La Borra Ground Zones
    for (let zi = holyZones.length - 1; zi >= 0; zi--) {
      const z = holyZones[zi];
      z.life -= dt;
      if (z.life <= 0) { holyZones.splice(zi, 1); continue; }
      const owner = players[z.owner] || players[0];
      if (z.evo && owner && owner.alive) {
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

    // Step Thrown Santa Water Flasks -> Land into Holy Zones & Splash VFX
    for (let wi = waterFlasks.length - 1; wi >= 0; wi--) {
      const fl = waterFlasks[wi];
      fl.t += dt;
      if (fl.t >= fl.dur) {
        waterFlasks.splice(wi, 1);
        if (holyZones.length < 18) {
          holyZones.push({
            owner: fl.owner, x: fl.tx, y: fl.ty, r: fl.r, dmg: fl.dmg,
            evo: fl.evo, life: fl.evo ? 3.8 : 2.6, tickCd: 0
          });
        }
        pushSkillFlash({ kind: "splash_burst", x: fl.tx, y: fl.ty, r: fl.r * 0.78, col: fl.evo ? "#38bdf8" : "#60a5fa", life: 0.30, maxLife: 0.30 });
        spawnBurstParticles(fl.tx, fl.ty, fl.evo ? "#bae6fd" : "#60a5fa", 7);
        playFlaskShatterSfx(fl.evo, ctx.sfx);
      }
    }

    // Move Projectiles (including smooth Homing, Gravity Axe, Boomerang Cross, Ribbon Trails & Hit Flashes)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.life -= dt;
      if (!pr.trail) pr.trail = [];
      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 5) pr.trail.shift();

      if (pr.homing > 0 && enemies.length > 0) {
        let bestE = null, bestD = 360;
        for (let ei = 0; ei < enemies.length; ei++) {
          const e = enemies[ei];
          if (e.hp <= 0 || pr.hitIds.has(e.id)) continue;
          const d = Math.hypot(e.x - pr.x, e.y - pr.y);
          if (d < bestD) { bestD = d; bestE = e; }
        }
        if (bestE) {
          const curA = Math.atan2(pr.vy, pr.vx);
          const spd = Math.hypot(pr.vx, pr.vy) || 1;
          const tgtA = Math.atan2(bestE.y - pr.y, bestE.x - pr.x);
          const diff = Math.atan2(Math.sin(tgtA - curA), Math.cos(tgtA - curA));
          const stepA = clamp(diff, -pr.homing * dt, pr.homing * dt);
          const nextA = curA + stepA;
          pr.vx = Math.cos(nextA) * spd;
          pr.vy = Math.sin(nextA) * spd;
        }
      }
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
          if (pr.wId === "knife") {
            pushSkillFlash({ kind: "hit_slash", x: pr.x, y: pr.y, ang: Math.atan2(pr.vy, pr.vx), col: pr.kind === 3 ? "#34d399" : "#f8fafc", life: 0.16, maxLife: 0.16 });
          } else if (pr.wId === "firewand") {
            pushSkillFlash({ kind: "hit_fire", x: pr.x, y: pr.y, r: pr.r * 1.9, col: pr.kind === 9 ? "#ef4444" : "#f97316", life: 0.22, maxLife: 0.22 });
          } else if (pr.wId === "wand") {
            pushSkillFlash({ kind: "hit_arcane", x: pr.x, y: pr.y, r: Math.max(13, pr.r * 1.8), col: pr.kind === 1 ? "#facc15" : "#38bdf8", life: 0.20, maxLife: 0.20 });
          } else if (pr.wId === "axe") {
            pushSkillFlash({ kind: "hit_cleave", x: pr.x, y: pr.y, r: Math.max(15, pr.r * 1.7), ang: simTime * 6, col: pr.kind === 5 ? "#f43f5e" : "#fb923c", life: 0.20, maxLife: 0.20 });
          } else if (pr.wId === "cross") {
            pushSkillFlash({ kind: "hit_holy", x: pr.x, y: pr.y, r: Math.max(14, pr.r * 1.6), col: "#fde047", life: 0.18, maxLife: 0.18 });
          } else {
            pushSkillFlash({ kind: "hit_ring", x: pr.x, y: pr.y, r: Math.max(12, pr.r * 1.6), col: "#38bdf8", life: 0.18, maxLife: 0.18 });
          }
          const died = damageEnemy(e, pr.dmg, owner, pr.wId, 70, pr.x, pr.y, !!pr.crit);
          if (died) enemies.splice(ei, 1);
          pr.pierce--;
          if (pr.pierce <= 0) { projectiles.splice(i, 1); removed = true; break; }
        }
      }
      if (!removed) breakBraziersInCircle(pr.x, pr.y, pr.r + 6);
    }

    // Move Enemy Projectiles (from Bosses)
    const alivePs = players.filter((p) => p.alive);
    for (let i = enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = enemyProjectiles[i];
      ep.life -= dt;
      if (!ep.trail) ep.trail = [];
      ep.trail.push({ x: ep.x, y: ep.y });
      if (ep.trail.length > (ep.isSnipe ? 7 : 4)) ep.trail.shift();
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      if (ep.life <= 0) { enemyProjectiles.splice(i, 1); continue; }
      for (const p of alivePs) {
        if (Math.hypot(p.x - ep.x, p.y - ep.y) <= ep.r + 10) {
          enemyProjectiles.splice(i, 1);
          if (damagePlayer(p, ep.dmg)) return;
          break;
        }
      }
    }

    // Move Enemies + Boss Skill AI + Soft Separation + Player Contact
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        if (e.isFinalAwakened && e.finalPhase < 3) {
          triggerFinalBossPhase3(e);
        } else {
          killEnemy(e, players[0], "arcane_overload");
          enemies.splice(i, 1);
          continue;
        }
      }
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.hitSquash > 0) e.hitSquash = Math.max(0, e.hitSquash - dt);
      if (e.spawnAnim > 0) {
        e.spawnAnim = Math.max(0, e.spawnAnim - dt);
        if (e.spawnAnim === 0 && e.isEliteBoss && !e.entranceBurstDone) {
          e.entranceBurstDone = true;
          const tCol = ELITE_BOSS_TRAITS.find((x) => x.id === e.eliteTrait)?.col || "#f43f5e";
          bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: 145, col: tCol, life: 0.42, maxLife: 0.42 });
          spawnBurstParticles(e.x, e.y, tCol, 22, true);
          applyShake(0.24, 6.5);
          for (const mob of enemies) {
            if (!mob || mob.hp <= 0 || mob.boss) continue;
            const d = Math.hypot(mob.x - e.x, mob.y - e.y) || 1;
            if (d <= 115) {
              mob.kbx += ((mob.x - e.x) / d) * 210;
              mob.kby += ((mob.y - e.y) / d) * 210;
            }
          }
          playBossCastSfx("nova", ctx.sfx);
        }
      }
      if (e.boss) {
        if (e.burstShield > 0) e.burstShield = Math.max(0, e.burstShield - dt);
        if (e.burstDmg > 0) e.burstDmg = Math.max(0, e.burstDmg - e.mhp * 0.14 * dt);
        if (e.invulnFloatCd > 0) e.invulnFloatCd = Math.max(0, e.invulnFloatCd - dt);
        if (e.sealHitCd > 0) e.sealHitCd = Math.max(0, e.sealHitCd - dt);
        if (e.invulnTimer > 0) e.invulnTimer = Math.max(0, e.invulnTimer - dt);
        if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
        if (e.surgeTimer > 0) e.surgeTimer = Math.max(0, e.surgeTimer - dt);
        if (e.pendingSecondRing > 0) {
          e.pendingSecondRing -= dt;
          if (e.pendingSecondRing <= 0) {
            e.pendingSecondRing = 0;
            const pSpd = 175 + (e.bossTier || 2) * 20;
            for (let k = 0; k < 10 && enemyProjectiles.length < 62; k++) {
              const a = (Math.PI * 2 * k) / 10 + simTime * 0.4 + Math.PI / 10;
              enemyProjectiles.push({ x: e.x, y: e.y, vx: Math.cos(a) * pSpd, vy: Math.sin(a) * pSpd, r: 7 + (e.bossTier || 2), dmg: Math.round(e.dmg * 0.72), col: e.pendingRingCol || "#c084fc", trail: [], life: 2.8 });
            }
            playBossCastSfx("ring", ctx.sfx);
          }
        }
        if (e.aegisTimer > 0) {
          e.aegisTimer -= dt;
          if (e.aegisTimer <= 0 && e.aegisHp > 0) {
            e.aegisHp = 0;
            e.hp = Math.min(e.mhp, e.hp + Math.round(e.mhp * 0.10));
            bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: 120, col: "#f43f5e", life: 0.36, maxLife: 0.36 });
            floats.push({ x: e.x, y: e.y - e.r - 16, txt: "🩸 血盾吸收回血 +10%!", col: "#f43f5e", life: 1.2, vy: -22 });
            for (const p of alivePs) if (Math.hypot(p.x - e.x, p.y - e.y) <= 125) damagePlayer(p, Math.round(e.dmg * 0.8));
          }
        }
      }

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
        const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[0];

        if (e.boss) {
          if (e.stunTimer > 0) {
            if (frame % 12 === 0 && particles.length < 180) particles.push({ x: e.x + (Math.random() - 0.5) * e.r, y: e.y - e.r, vx: 0, vy: -18, col: "#fde047", life: 0.35 });
          } else {
            // Rage phase below threshold (skip for pure-progress boss)
            if (!e.enraged && !e.isProgressBoss && (e.bossTier || 1) >= 2 && e.hp <= e.mhp * eco.bossRageThreshold) {
              e.enraged = true;
              e.burstShield = Math.max(e.burstShield || 0, 1.0);
              e.spd *= 1.20;
              applyShake(0.18, 4.5);
              floats.push({ x: e.x, y: e.y - e.r - 12, txt: "🔥 首领狂暴护盾!", col: "#ef4444", life: 1.2, vy: -22 });
            }
            if (e.enraged) {
              e.rageEmberCd -= dt;
              if (e.rageEmberCd <= 0 && particles.length < 180) {
                e.rageEmberCd = 0.09;
                particles.push({ x: e.x + (Math.random() - 0.5) * e.r * 1.4, y: e.y + 4, vx: (Math.random() - 0.5) * 20, vy: -36 - Math.random() * 25, col: "#ef4444", life: 0.34 });
              }
            }

            // 4 Fair Elite Boss Trait State Machines
            if (e.isEliteBoss && !e.isBossClone && e.spawnAnim <= 0) {
              const tr = e.eliteTrait;
              if (tr === "blood_aegis") {
                if (e.aegisHp <= 0) {
                  e.traitCd -= dt;
                  if (e.traitCd <= 0) {
                    e.aegisMax = Math.round(e.mhp * 0.22);
                    e.aegisHp = e.aegisMax;
                    e.aegisTimer = 4.8;
                    e.traitCd = 9.5;
                    bossTelegraphs.push({ kind: "ring", x: e.x, y: e.y, r: e.r + 36, col: "#fb7185", life: 0.45, maxLife: 0.45 });
                    floats.push({ x: e.x, y: e.y - e.r - 18, txt: "🩸 吸能血盾展开!", col: "#fb7185", life: 1.25, vy: -20 });
                  }
                }
              } else if (tr === "time_surge") {
                if (e.surgeTimer > 0) {
                  for (const pl of alivePs) {
                    if (Math.hypot(pl.x - e.x, pl.y - e.y) <= 165) pl.slowTimer = Math.max(pl.slowTimer || 0, 0.28);
                  }
                  if (frame % 3 === 0 && particles.length < 180) {
                    particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, col: "#fbbf24", life: 0.25 });
                  }
                } else {
                  e.traitCd -= dt;
                  if (e.traitCd <= 0) {
                    e.surgeTimer = 3.2;
                    e.traitCd = 8.4;
                    floats.push({ x: e.x, y: e.y - e.r - 18, txt: "⏱️ 极速时间域开启!", col: "#fde047", life: 1.25, vy: -20 });
                    if (e.windup <= 0 && e.dashTimer <= 0) startBossSkillTelegraph(e, "dash_chain", target);
                  }
                }
              } else if (tr === "mirror_clone") {
                if ((e.cloneStage === 0 && e.hp <= e.mhp * 0.68) || (e.cloneStage === 1 && e.hp <= e.mhp * 0.34)) {
                  e.cloneStage++;
                  floats.push({ x: e.x, y: e.y - e.r - 18, txt: "🪞 血镜幻影分裂!", col: "#e879f9", life: 1.4, vy: -20 });
                  for (let ci = 0; ci < 2 && enemies.length < 195; ci++) {
                    const ca = (ci === 0 ? 1 : -1) * 1.4 + rng() * 0.5;
                    let cy = target.y + Math.sin(ca) * 170;
                    if (mDef.boundedY) cy = clamp(cy, -LIB_HALF_H + 22, LIB_HALF_H - 22);
                    enemies.push({
                      id: nextEnemyId++, t: e.t, x: target.x + Math.cos(ca) * 170, y: cy,
                      r: Math.max(18, e.r - 2), hp: Math.round(e.mhp * 0.16), mhp: Math.round(e.mhp * 0.16),
                      spd: e.spd * 1.12, dmg: Math.round(e.dmg * 0.65), xp: 15, score: 250,
                      elite: true, boss: true, bossTier: e.bossTier, isEliteBoss: false, isBossClone: true, parentId: e.id,
                      flash: 0, hitSquash: 0, kbx: 0, kby: 0, spawnAnim: 0.4, burstDmg: 0, burstShield: 0,
                      skillCd: 2.2 + ci * 0.6, windup: 0, windupType: "", windupTarget: null, dashTimer: 0, dashVx: 0, dashVy: 0, enraged: false, rageEmberCd: 0
                    });
                  }
                }
              } else if (tr === "gravity_well") {
                if (e.gravTimer > 0) {
                  e.gravTimer -= dt;
                  for (const pl of alivePs) {
                    const gdx = e.gravX - pl.x, gdy = e.gravY - pl.y, gd = Math.hypot(gdx, gdy);
                    if (gd > 10 && gd <= 145) {
                      pl.x += (gdx / gd) * 52 * dt;
                      pl.y += (gdy / gd) * 52 * dt;
                      if (mDef.boundedY) pl.y = clamp(pl.y, -LIB_HALF_H + 14, LIB_HALF_H - 14);
                    }
                  }
                  if (e.gravTimer <= 0) {
                    e.gravTimer = 0;
                    bossTelegraphs.push({ kind: "pulse", x: e.gravX, y: e.gravY, r: 105, col: "#a855f7", life: 0.36, maxLife: 0.36 });
                    spawnBurstParticles(e.gravX, e.gravY, "#c084fc", 12);
                    playBossCastSfx("nova", ctx.sfx);
                    for (const pl of alivePs) {
                      if (Math.hypot(pl.x - e.gravX, pl.y - e.gravY) <= 105) {
                        if (damagePlayer(pl, Math.round(e.dmg * 0.85))) return;
                      }
                    }
                  }
                } else {
                  e.traitCd -= dt;
                  if (e.traitCd <= 0) {
                    e.traitCd = 7.2;
                    e.gravX = target.x + (rng() - 0.5) * 40;
                    e.gravY = target.y + (rng() - 0.5) * 40;
                    if (mDef.boundedY) e.gravY = clamp(e.gravY, -LIB_HALF_H + 26, LIB_HALF_H - 26);
                    e.gravTimer = 1.6;
                    bossTelegraphs.push({ kind: "ring", x: e.gravX, y: e.gravY, r: 105, col: "#a855f7", life: 1.6, maxLife: 1.6 });
                    floats.push({ x: e.gravX, y: e.gravY - 22, txt: "🌌 深渊重力场!", col: "#d8b4fe", life: 1.2, vy: -20 });
                  }
                }
              }
            }

            // Final Stage Awakened Boss 3-Phase State Machine (Exclusive Invuln & Pure Progress Bar)
            if (e.isFinalAwakened && !e.isBossClone && e.spawnAnim <= 0) {
              if (e.finalPhase === 1 && e.hp <= e.mhp * 0.5) {
                e.finalPhase = 2;
                activateBossPhaseInvuln(e, target, mDef, 2.3, 8.5, "🛡️⚠️【最终Boss二阶段觉醒】猩红死神开启虚空相位（周期短暂无敌）！");
              } else if (e.finalPhase === 2 && e.invulnTimer <= 0) {
                e.traitCd -= dt;
                if (e.traitCd <= 0) activateBossPhaseInvuln(e, target, mDef, 2.3, 8.5);
              } else if (e.finalPhase === 3) {
                e.sealNodeCd -= dt;
                if (e.sealNodeCd <= 0) {
                  e.sealNodeCd = 3.2;
                  const existingNodes = pickups.filter((pk) => pk.kind === "seal_node").length;
                  if (existingNodes < 3 && pickups.length < 235) {
                    const na = rng() * Math.PI * 2;
                    const nd = 140 + rng() * 85;
                    let nx = target.x + Math.cos(na) * nd;
                    let ny = target.y + Math.sin(na) * nd;
                    if (mDef.boundedY) ny = clamp(ny, -LIB_HALF_H + 26, LIB_HALF_H - 26);
                    pickups.push({ kind: "seal_node", x: nx, y: ny, val: 16, mag: false });
                    bossTelegraphs.push({ kind: "pulse", x: nx, y: ny, r: 28, col: "#c084fc", life: 0.3, maxLife: 0.3 });
                  }
                }
                if (e.invulnTimer <= 0) {
                  e.traitCd -= dt;
                  if (e.traitCd <= 0) activateBossPhaseInvuln(e, target, mDef, 1.8, 9.5);
                }
              }
            }

            if (e.dashTrail && e.dashTrail.length) {
              for (let ti = e.dashTrail.length - 1; ti >= 0; ti--) {
                e.dashTrail[ti].life -= dt;
                if (e.dashTrail[ti].life <= 0) e.dashTrail.splice(ti, 1);
              }
            }

            if (e.dashTimer > 0) {
              e.dashTimer -= dt;
              e.x += e.dashVx * dt;
              e.y += e.dashVy * dt;
              if (frame % 2 === 0) {
                if (!e.dashTrail) e.dashTrail = [];
                e.dashTrail.push({ x: e.x, y: e.y, life: 0.24 });
                if (e.dashTrail.length > 6) e.dashTrail.shift();
                if (particles.length < 180) particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, col: def.col || "#ef4444", life: 0.22 });
              }
              if (e.dashTimer <= 0 && e.dashChainLeft > 0) {
                e.dashChainLeft--;
                const ang2 = Math.atan2(target.y - e.y, target.x - e.x);
                const dSpd2 = 340 + (e.bossTier || 2) * 34 + (e.surgeTimer > 0 ? 70 : 0);
                e.dashVx = Math.cos(ang2) * dSpd2;
                e.dashVy = Math.sin(ang2) * dSpd2;
                e.dashTimer = 0.36;
                bossTelegraphs.push({ kind: "line", x: e.x, y: e.y, tx: target.x, ty: target.y, col: "#fbbf24", life: 0.22, maxLife: 0.22 });
                playBossCastSfx("dash", ctx.sfx);
              }
            } else if (e.windup > 0) {
              e.windup -= dt;
              if (e.windup <= 0) {
                const tier = e.bossTier || 1;
                if (e.windupType === "dash" || e.windupType === "dash_chain") {
                  const wt = e.windupTarget || target;
                  const ang = Math.atan2(wt.y - e.y, wt.x - e.x);
                  const dSpd = (e.windupType === "dash_chain" ? 325 : 285) + tier * 36 + (e.enraged ? 45 : 0) + (e.surgeTimer > 0 ? 60 : 0);
                  e.dashVx = Math.cos(ang) * dSpd;
                  e.dashVy = Math.sin(ang) * dSpd;
                  e.dashTimer = e.windupType === "dash_chain" ? 0.34 : 0.42;
                  if (e.windupType === "dash_chain") e.dashChainLeft = 1;
                  playBossCastSfx("dash", ctx.sfx);
                } else if (e.windupType === "snipe" || e.windupType === "snipe_fan") {
                  const wt = e.windupTarget || target;
                  const baseAng = wt.ang !== undefined ? wt.ang : Math.atan2(wt.y - e.y, wt.x - e.x);
                  const offsets = e.windupType === "snipe_fan" ? (wt.fan || [-0.26, 0, 0.26]) : [0];
                  const sSpd = (e.isEliteBoss ? 465 : 420) + tier * 24 + (e.enraged ? 40 : 0);
                  for (const off of offsets) {
                    const ang = baseAng + off;
                    if (enemyProjectiles.length < 64) {
                      enemyProjectiles.push({
                        x: e.x + Math.cos(ang) * (e.r * 0.6), y: e.y + Math.sin(ang) * (e.r * 0.6),
                        vx: Math.cos(ang) * sSpd, vy: Math.sin(ang) * sSpd,
                        r: 8 + Math.min(4, tier), dmg: Math.round(e.dmg * 1.15), col: e.isEliteBoss ? "#f43f5e" : "#dc2626",
                        isSnipe: true, trail: [], life: 2.0
                      });
                    }
                  }
                  pushSkillFlash({ kind: "cast_blade", x: e.x + Math.cos(baseAng) * e.r, y: e.y + Math.sin(baseAng) * e.r, r: 22, col: "#dc2626", ang: baseAng, life: 0.20, maxLife: 0.20 });
                  playBossCastSfx("snipe", ctx.sfx);
                } else if (e.windupType === "cone") {
                  const wt = e.windupTarget || { ang: Math.atan2(target.y - e.y, target.x - e.x), r: 155 + tier * 18, spread: 1.22 };
                  const waveCol = def.novaIce ? "#38bdf8" : "#f97316";
                  bossTelegraphs.push({ kind: "cone_wave", x: e.x, y: e.y, r: wt.r, ang: wt.ang, spread: wt.spread, col: waveCol, life: 0.34, maxLife: 0.34 });
                  for (let k = -2; k <= 2 && enemyProjectiles.length < 60; k++) {
                    const ea = wt.ang + k * (wt.spread * 0.21);
                    const eSpd = 145 + tier * 14;
                    enemyProjectiles.push({
                      x: e.x + Math.cos(ea) * (e.r * 0.7), y: e.y + Math.sin(ea) * (e.r * 0.7),
                      vx: Math.cos(ea) * eSpd, vy: Math.sin(ea) * eSpd,
                      r: 5 + Math.min(3, tier), dmg: Math.round(e.dmg * 0.58), col: waveCol, trail: [], life: 1.05
                    });
                  }
                  for (const p of alivePs) {
                    const pd = Math.hypot(p.x - e.x, p.y - e.y);
                    if (pd <= wt.r + 10) {
                      const pa = Math.atan2(p.y - e.y, p.x - e.x);
                      const diff = Math.abs(Math.atan2(Math.sin(pa - wt.ang), Math.cos(pa - wt.ang)));
                      if (diff <= wt.spread * 0.52) {
                        if (def.novaIce) p.slowTimer = Math.max(p.slowTimer || 0, 1.4);
                        if (damagePlayer(p, Math.round(e.dmg * 0.88))) return;
                      }
                    }
                  }
                  playBossCastSfx("cone", ctx.sfx);
                } else if (e.windupType === "ring" || e.windupType === "spiral_ring") {
                  const isSp = e.windupType === "spiral_ring";
                  const count = isSp ? 10 : (6 + tier * 2 + (e.enraged ? 2 : 0));
                  const pSpd = (isSp ? 175 : 150) + tier * 22;
                  for (let k = 0; k < count && enemyProjectiles.length < 62; k++) {
                    const a = (Math.PI * 2 * k) / count + simTime * 0.4;
                    enemyProjectiles.push({
                      x: e.x, y: e.y, vx: Math.cos(a) * pSpd, vy: Math.sin(a) * pSpd,
                      r: 6 + tier, dmg: Math.round(e.dmg * 0.72), col: isSp ? "#c084fc" : (def.col || "#ef4444"), trail: [], life: 2.8
                    });
                  }
                  if (isSp) { e.pendingSecondRing = 0.28; e.pendingRingCol = "#c084fc"; }
                  playBossCastSfx("ring", ctx.sfx);
                } else if (e.windupType === "nova" || e.windupType === "multi_nova") {
                  const pts = e.windupType === "multi_nova"
                    ? (e.windupTarget?.pts || [{ x: e.x, y: e.y, r: 90 }])
                    : [e.windupTarget || { x: e.x, y: e.y, r: 96 + tier * 14 }];
                  for (const wt of pts) {
                    bossTelegraphs.push({ kind: "pulse", x: wt.x, y: wt.y, r: wt.r, col: e.windupType === "multi_nova" ? "#f43f5e" : (def.novaIce ? "#38bdf8" : "#ef4444"), life: 0.34, maxLife: 0.34 });
                    spawnBurstParticles(wt.x, wt.y, def.novaIce ? "#67e8f9" : "#f97316", 10);
                    for (const p of alivePs) {
                      if (Math.hypot(p.x - wt.x, p.y - wt.y) <= wt.r + 8) {
                        if (def.novaIce) p.slowTimer = Math.max(p.slowTimer || 0, 1.5);
                        if (damagePlayer(p, Math.round(e.dmg * 0.85))) return;
                      }
                    }
                  }
                  playBossCastSfx("nova", ctx.sfx);
                } else if (e.windupType === "summon") {
                  const gType = clamp(tier + 1, 0, 5);
                  const cnt = 3 + tier;
                  for (let k = 0; k < cnt && enemies.length < 185; k++) {
                    const a = (Math.PI * 2 * k) / cnt;
                    spawnEnemyNear(gType, a, 125 + Math.random() * 35, tier >= 3 && k === 0);
                  }
                  bossTelegraphs.push({ kind: "summon_pillar", x: e.x, y: e.y, r: e.r + 36, col: "#a855f7", life: 0.48, maxLife: 0.48 });
                  floats.push({ x: e.x, y: e.y - e.r - 10, txt: "📯 召唤护卫!", col: "#c084fc", life: 1.0, vy: -20 });
                  playBossCastSfx("summon", ctx.sfx);
                }
                e.windupType = "";
                e.windupTarget = null;
              }
            } else {
              const spdBoost = e.surgeTimer > 0 ? 1.75 : 1;
              if ((e.isEliteBoss || e.isFinalAwakened) && !e.isBossClone) {
                const angToP = Math.atan2(target.y - e.y, target.x - e.x);
                const strafeAngle = angToP + Math.PI * 0.5 * (e.strafeSign || 1);
                const strafeMix = 0.55 + 0.3 * Math.sin(simTime * 2.4 + e.id);
                e.x += (Math.cos(angToP) + Math.cos(strafeAngle) * strafeMix) * e.spd * spdBoost * dt * 0.82;
                e.y += (Math.sin(angToP) + Math.sin(strafeAngle) * strafeMix) * e.spd * spdBoost * dt * 0.82;
                e.blinkCd -= dt;
                if (e.blinkCd <= 0 && d > 185 && e.spawnAnim <= 0) {
                  e.blinkCd = e.isFinalAwakened ? 4.4 : 4.8;
                  const flkA = angToP + Math.PI + (rng() - 0.5) * 1.4;
                  spawnBurstParticles(e.x, e.y, "#f43f5e", 10);
                  e.x = target.x + Math.cos(flkA) * 155;
                  e.y = target.y + Math.sin(flkA) * 155;
                  if (mDef.boundedY) e.y = clamp(e.y, -LIB_HALF_H + 22, LIB_HALF_H - 22);
                  bossTelegraphs.push({ kind: "pulse", x: e.x, y: e.y, r: e.r + 22, col: "#f43f5e", life: 0.24, maxLife: 0.24 });
                }
              } else {
                e.x += ((target.x - e.x) / d) * e.spd * spdBoost * dt;
                e.y += ((target.y - e.y) / d) * e.spd * spdBoost * dt;
              }
              e.skillCd -= dt * (e.enraged ? 1.38 : 1) * ((e.isEliteBoss || e.isFinalAwakened) ? 1.25 : 1);
              if (e.skillCd <= 0 && d < 430 && e.spawnAnim <= 0) {
                e.skillCd = (def.skillCd || 3.6) * (e.enraged ? 0.72 : 1) * ((e.isEliteBoss || e.isFinalAwakened) ? 0.76 : 1) * eco.bossCdMult;
                let sk = def.skill || "dash";
                if (e.isFinalAwakened) {
                  const fPool = ["snipe_fan", "dash_chain", "multi_nova", "spiral_ring"];
                  sk = fPool[(e.skillCycle || 0) % fPool.length];
                  e.skillCycle = (e.skillCycle || 0) + 1;
                } else if (e.isEliteBoss) {
                  const tDef = ELITE_BOSS_TRAITS.find((x) => x.id === e.eliteTrait);
                  const ePool = tDef?.skillPool || ["dash_chain", "snipe_fan", "multi_nova", "spiral_ring"];
                  sk = ePool[(e.skillCycle || 0) % ePool.length];
                  e.skillCycle = (e.skillCycle || 0) + 1;
                } else if (!e.usedSkill1 && def.skill1) {
                  e.usedSkill1 = true;
                  sk = def.skill1;
                } else if (def.skill === "hybrid") {
                  const pool = ["dash", "snipe", "cone", "nova", "ring", "summon"];
                  sk = pool[(e.skillCycle || 0) % pool.length];
                  e.skillCycle = (e.skillCycle || 0) + 1;
                }
                startBossSkillTelegraph(e, sk, target);
              }
            }
          }
        } else {
          e.x += ((target.x - e.x) / d) * e.spd * dt;
          e.y += ((target.y - e.y) / d) * e.spd * dt;
        }
        if (mDef.boundedY) e.y = clamp(e.y, -LIB_HALF_H + 14, LIB_HALF_H - 14);
        if (!e.boss && d > 900) { enemies.splice(i, 1); continue; }
      }
      for (const p of alivePs) {
        if (p.invuln <= 0 && Math.hypot(p.x - e.x, p.y - e.y) <= e.r + 10) {
          if (damagePlayer(p, e.dmg)) return;
        }
      }
    }

    rebuildEnemyGrid();
    const len = enemies.length;
    const sepStride = len >= 300 ? 3 : len >= 180 ? 2 : 1;
    const sepPhase = frame % sepStride;
    for (let i = sepPhase; i < len; i += sepStride) {
      const a = enemies[i];
      if (!a || a.hp <= 0) continue;
      const agx = Math.floor(a.x / GRID_CELL);
      const agy = Math.floor(a.y / GRID_CELL);
      for (let gx = agx - 1; gx <= agx + 1; gx++) {
        for (let gy = agy - 1; gy <= agy + 1; gy++) {
          const bucket = enemyGrid.get(gridKey(gx, gy));
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const j = bucket[bi];
            if (j <= i) continue;
            const b = enemies[j];
            if (!b || b.hp <= 0) continue;
            const dx = a.x - b.x, dy = a.y - b.y, dist = Math.hypot(dx, dy), minD = a.r + b.r;
            if (dist > 0.1 && dist < minD) {
              const push = (minD - dist) * 0.34;
              a.x += (dx / dist) * push; a.y += (dy / dist) * push;
              b.x -= (dx / dist) * push; b.y -= (dy / dist) * push;
            }
          }
        }
      }
    }

    // Two-Stage Elastic Magnet Vacuum & Pentatonic Gem Chimes
    const MAG_SCALE = [523, 587, 659, 784, 880, 1046, 1175, 1318];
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
        if (!pk.mag) {
          pk.mag = true;
          pk.magPhase = 1;
          pk.magTimer = 0;
          pk.trail = [];
        } else if (!pk.magPhase) {
          pk.magPhase = 1;
          pk.magTimer = pk.magTimer || 0;
          if (!pk.trail) pk.trail = [];
        }
        pk.magTimer += dt;
        const dx = nearest.x - pk.x, dy = nearest.y - pk.y, d = Math.hypot(dx, dy) || 1;
        const ux = dx / d, uy = dy / d;
        if (pk.magTimer < 0.13) {
          // Stage 1: brief outward tension pop
          const outSpd = 135 * (1 - pk.magTimer / 0.13);
          pk.x -= ux * outSpd * dt;
          pk.y -= uy * outSpd * dt;
        } else {
          // Stage 2: accelerating pull + glowing ribbon trail
          pk.magPhase = 2;
          pk.trail.push({ x: pk.x, y: pk.y });
          if (pk.trail.length > 4) pk.trail.shift();
          const pullT = pk.magTimer - 0.13;
          const spd = Math.min(1180, 270 + pullT * pullT * 3200);
          pk.x += ux * spd * dt;
          pk.y += uy * spd * dt;
        }
      }

      if (Math.hypot(nearest.x - pk.x, nearest.y - pk.y) <= 18) {
        pickups.splice(i, 1);
        if (pk.kind.startsWith("gem")) {
          xp += Math.max(1, Math.round(pk.val * st.xpMult));
          xpFlashTimer = 0.18;
          xpFillEl.classList.add("is-glow");
          if (nearest.charId === "imelda") {
            nearest.sigGems = (nearest.sigGems || 0) + 1;
            if (nearest.sigGems >= 15) {
              nearest.sigGems = 0;
              nearest.sigTimer = 3.5;
              bossTelegraphs.push({ kind: "pulse", x: nearest.x, y: nearest.y, r: 76, col: "#38bdf8", life: 0.28, maxLife: 0.28 });
              pushFloat({ x: nearest.x, y: nearest.y - 24, txt: "🪄 奥术共鸣开启!", col: "#7dd3fc", life: 1.0, vy: -24, tier: 2 });
              playArcaneSfx(true, ctx.sfx);
            }
          }
          const now = performance.now();
          if (now - lastXpChimeAt > 44) {
            gemCombo = now - lastXpChimeAt < 280 ? (gemCombo + 1) % MAG_SCALE.length : 0;
            lastXpChimeAt = now;
            playVsTone(MAG_SCALE[gemCombo], 0.055, "sine", 0.042, null, ctx.sfx, 0, "p2");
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
          pushFloat({ x: pk.x, y: pk.y - 12, txt: `+${gGain}🪙`, col: "#facc15", life: 0.7, vy: -24, tier: 3 });
          playVsTone(980, 0.05, "triangle", 0.05, 1320, ctx.sfx);
        } else if (pk.kind === "chicken") {
          nearest.hp = Math.min(nearest.maxHp, nearest.hp + 30);
          nearest.pulse = 0.2;
          pushFloat({ x: nearest.x, y: nearest.y - 16, txt: "+30❤️", col: "#4ade80", life: 0.9, vy: -26, tier: 3 });
          playVsTone(660, 0.09, "sine", 0.07, 880, ctx.sfx);
        } else if (pk.kind === "magnet") {
          for (const other of pickups) {
            if (other.kind.startsWith("gem") || other.kind === "coin") {
              other.mag = true;
              other.magPhase = 1;
              other.magTimer = 0;
              other.trail = [];
            }
          }
          nearest.pulse = 0.26;
          bossTelegraphs.push({ kind: "pulse", x: nearest.x, y: nearest.y, r: 220, col: "#38bdf8", life: 0.42, maxLife: 0.42 });
          pushFloat({ x: nearest.x, y: nearest.y - 20, txt: "🧲 全图吸星!", col: "#38bdf8", life: 1.15, vy: -22, tier: 2 });
          playVsTone(440, 0.08, "triangle", 0.07, 220, ctx.sfx, 0);
          playVsTone(520, 0.16, "triangle", 0.075, 1480, ctx.sfx, 0.06);
        } else if (pk.kind === "freeze") {
          freezeTimer = 6.0;
          nearest.pulse = 0.2;
          floats.push({ x: nearest.x, y: nearest.y - 20, txt: "⏱️ 寒冰时停 6s!", col: "#67e8f9", life: 1.1, vy: -22 });
          playVsTone(880, 0.14, "sine", 0.06, 440, ctx.sfx);
        } else if (pk.kind === "rosary") {
          let cleared = 0;
          for (let ei = enemies.length - 1; ei >= 0; ei--) {
            if (!enemies[ei].boss) { killEnemy(enemies.splice(ei, 1)[0], nearest, null); cleared++; }
          }
          nearest.pulse = 0.26;
          applyShake(0.25, 6);
          floats.push({ x: nearest.x, y: nearest.y - 22, txt: `📿 圣光清屏 (${cleared})`, col: "#fef08a", life: 1.2, vy: -20 });
          playVsTone(1046, 0.22, "triangle", 0.09, 523, ctx.sfx);
        } else if (pk.kind === "seal_node") {
          let hitSeal = false;
          for (let bi = enemies.length - 1; bi >= 0; bi--) {
            const b = enemies[bi];
            if (!b.isProgressBoss) continue;
            hitSeal = true;
            const addP = Number(pk.val) || 16;
            b.sealProgress = Math.min(100, (b.sealProgress || 0) + addP);
            b.flash = 0.16;
            bossTelegraphs.push({ kind: "pulse", x: b.x, y: b.y, r: b.r + 34, col: "#c084fc", life: 0.34, maxLife: 0.34 });
            if (b.sealProgress >= 100) {
              b.hp = 0;
              killEnemy(b, nearest, null);
              enemies.splice(bi, 1);
            }
          }
          nearest.hp = Math.min(nearest.maxHp, nearest.hp + 12);
          nearest.pulse = 0.24;
          bossTelegraphs.push({ kind: "pulse", x: pk.x, y: pk.y, r: 78, col: "#fde047", life: 0.32, maxLife: 0.32 });
          floats.push({ x: pk.x, y: pk.y - 18, txt: hitSeal ? "⚡ 破印晶核 +16%!" : "⚡ 能量充盈 +12❤️", col: "#e879f9", life: 1.1, vy: -22 });
          playVsTone(880, 0.14, "triangle", 0.08, 1320, ctx.sfx);
        } else if (pk.kind === "chest") {
          triggerChestHost(nearest.slot, null, pk.val || 1);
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
    for (let i = skillFlashes.length - 1; i >= 0; i--) { skillFlashes[i].life -= dt; if (skillFlashes[i].life <= 0) skillFlashes.splice(i, 1); }
    for (let i = bossTelegraphs.length - 1; i >= 0; i--) { bossTelegraphs[i].life -= dt; if (bossTelegraphs[i].life <= 0) bossTelegraphs.splice(i, 1); }
    for (let i = deathPops.length - 1; i >= 0; i--) { deathPops[i].life -= dt; if (deathPops[i].life <= 0) deathPops.splice(i, 1); }
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
      if (pt.life <= 0) {
        particles[i] = particles[particles.length - 1];
        particles.pop();
      }
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt;
      if (floats[i].vx) floats[i].x += floats[i].vx * dt;
      floats[i].y += floats[i].vy * dt;
      if (floats[i].life <= 0) {
        floats[i] = floats[floats.length - 1];
        floats.pop();
      }
    }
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
      .map((e) => [
        e.id, e.t, Math.round(e.x), Math.round(e.y), Math.round(e.hp), Math.round(e.mhp),
        e.elite ? 1 : 0, e.flash > 0 ? 1 : 0, e.enraged ? 1 : 0, e.windup > 0 ? 1 : 0,
        e.isEliteBoss ? 1 : 0, e.invulnTimer > 0 ? Number(e.invulnTimer.toFixed(1)) : 0,
        e.isProgressBoss ? 1 : 0, Math.round(e.sealProgress || 0), Math.round(e.aegisHp || 0),
        e.isBossClone ? 1 : 0, e.eliteTrait || "", e.surgeTimer > 0 ? 1 : 0,
        e.finalPhase || 0, e.isFinalAwakened ? 1 : 0
      ]);
    const nearPickups = pickups.slice(0, 52).map((pk) => [PICKUP_KINDS.indexOf(pk.kind), Math.round(pk.x), Math.round(pk.y), pk.val]);
    const nearProj = projectiles.slice(0, 42).map((pr) => [pr.kind, Math.round(pr.x), Math.round(pr.y), Math.round(pr.vx), Math.round(pr.vy), Math.round(pr.r)]);
    const nearZones = holyZones.slice(0, 12).map((z) => [Math.round(z.x), Math.round(z.y), Math.round(z.r), z.evo ? 1 : 0]);
    const nearBraz = braziers.slice(0, 14).map((b) => [Math.round(b.x), Math.round(b.y)]);
    const nearEp = enemyProjectiles.slice(0, 28).map((ep) => [Math.round(ep.x), Math.round(ep.y), Math.round(ep.vx), Math.round(ep.vy), Math.round(ep.r), ep.col, ep.isSnipe ? 1 : 0]);
    const nearTg = bossTelegraphs.slice(0, 10).map((tg) => [tg.kind, Math.round(tg.x), Math.round(tg.y), Math.round(tg.r || 0), Math.round(tg.tx || 0), Math.round(tg.ty || 0), tg.col, Number(tg.life.toFixed(2)), Number(tg.maxLife.toFixed(2)), Number((tg.ang || 0).toFixed(2)), Number((tg.spread || 0).toFixed(2))]);
    const fxOut = netVfxQueue.length ? netVfxQueue : undefined;
    netVfxQueue = [];

    ctx.net.sendAction({
      type: "vs_snap",
      m: currentMapDef().idx,
      t: Number(simTime.toFixed(1)),
      lv: level, xp, nxp: nextXp, k: kills, bk: bossKills, g: runGold, ck: comboKills,
      frz: freezeTimer > 0 ? Number(freezeTimer.toFixed(1)) : 0,
      ps: players.map((p) => [
        p.charId, Math.round(p.x), Math.round(p.y), Number(p.fx.toFixed(2)), Number(p.fy.toFixed(2)),
        Math.round(p.hp), Math.round(p.maxHp), p.alive ? 1 : 0, Number(p.reviveProg.toFixed(1)),
        encodeInvMap(p.weapons), encodeInvMap(p.passives), encodeInvMap(p.evos),
        encodeInvMap(p.relics), encodeInvMap(p.limitBreak),
        encodeInvMap(p.buffs), encodeInvMap(p.specials), p.buffCapBonus || 0,
        encodeInvMap(p.singleBuffCapBonus), p.unlimitCount || 0
      ]),
      en: nearEnemies, pk: nearPickups, pr: nearProj, hz: nearZones, bz: nearBraz,
      ep: nearEp, tg: nearTg,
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
    for (const pr of projectiles) {
      if (!pr.trail) pr.trail = [];
      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 5) pr.trail.shift();
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
    }
    for (const ep of enemyProjectiles) { ep.x += ep.vx * dt; ep.y += ep.vy * dt; }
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

    // 2. Garlic Rotating Rune Aura & Santa Water / La Borra Swirling Pools
    for (const z of holyZones) {
      const sx = toSX(z.x), sy = toSY(z.y);
      if (sx < -z.r - 20 || sx > W + z.r + 20) continue;
      const pulse = 0.92 + Math.sin(frame * 0.16 + z.x) * 0.08;
      g.save();
      g.beginPath();
      g.arc(sx, sy, z.r * pulse, 0, Math.PI * 2);
      g.fillStyle = z.evo ? "rgba(56, 189, 248, 0.25)" : "rgba(59, 130, 246, 0.20)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = z.evo ? "rgba(125, 211, 252, 0.78)" : "rgba(96, 165, 250, 0.60)";
      g.stroke();

      // Inner swirling ring & rising blue-flame bubbles
      g.strokeStyle = z.evo ? "rgba(186, 230, 253, 0.50)" : "rgba(147, 197, 253, 0.42)";
      g.lineWidth = 1.4;
      const rot = simTime * (z.evo ? 3.2 : 2.1) + z.x * 0.05;
      g.beginPath(); g.arc(sx, sy, z.r * 0.62, rot, rot + Math.PI * 1.15); g.stroke();
      g.beginPath(); g.arc(sx, sy, z.r * 0.62, rot + Math.PI, rot + Math.PI * 2.15); g.stroke();

      g.fillStyle = z.evo ? "rgba(224, 242, 254, 0.85)" : "rgba(186, 230, 253, 0.75)";
      for (let bi = 0; bi < 4; bi++) {
        const bProg = ((simTime * 1.4 + bi * 0.25 + Math.abs(z.x) * 0.01) % 1);
        const bx = sx + Math.cos(bi * 1.7 + z.y) * (z.r * 0.48);
        const by = sy + 8 - bProg * 20;
        g.globalAlpha = (1 - bProg) * 0.75;
        g.beginPath(); g.arc(bx, by, 2 + (1 - bProg) * 2, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;

      const wSp = useAtlas ? VS_ATLAS.sprites[z.evo ? "evo_water" : "wpn_water"] : null;
      if (wSp) {
        g.globalAlpha = 0.72;
        const ox = Math.sin(frame * 0.14 + z.y) * (z.r * 0.36);
        const oy = Math.cos(frame * 0.14 + z.x) * (z.r * 0.28);
        g.drawImage(wSp, sx + ox - 7, sy + oy - 7, 14, 14);
        g.drawImage(wSp, sx - ox - 7, sy - oy - 7, 14, 14);
      }
      g.restore();
    }

    for (const p of players) {
      if (!p.alive || !p.weapons.garlic) continue;
      const st = getPlayerStats(p), lv = p.weapons.garlic, evo = !!p.evos.garlic;
      const lb = getWeaponLimitBonus(p, "garlic");
      const radius = (62 + lv * 9) * st.area * lb.areaMult * (evo ? 1.28 : 1);
      const px = toSX(p.x), py = toSY(p.y);
      const breathe = 0.96 + Math.sin(simTime * 4.2 + p.slot) * 0.04;
      g.save();
      g.beginPath();
      g.arc(px, py, radius * breathe, 0, Math.PI * 2);
      g.fillStyle = evo ? "rgba(147, 51, 234, 0.18)" : "rgba(253, 224, 71, 0.09)";
      g.fill();
      g.lineWidth = evo ? 2.4 : 1.6;
      g.strokeStyle = evo ? "rgba(192, 132, 252, 0.65)" : "rgba(250, 204, 21, 0.42)";
      g.stroke();

      // Rotating 8 sacred rune ticks
      g.strokeStyle = evo ? "rgba(216, 180, 254, 0.58)" : "rgba(254, 240, 138, 0.48)";
      g.lineWidth = 1.6;
      for (let ri = 0; ri < 8; ri++) {
        const ra = simTime * (evo ? -1.8 : 1.2) + (Math.PI * 2 * ri) / 8;
        g.beginPath();
        g.moveTo(px + Math.cos(ra) * (radius * 0.84), py + Math.sin(ra) * (radius * 0.84));
        g.lineTo(px + Math.cos(ra) * (radius * 0.98), py + Math.sin(ra) * (radius * 0.98));
        g.stroke();
      }
      if (evo) {
        g.fillStyle = "rgba(192, 132, 252, 0.65)";
        for (let si = 0; si < 4; si++) {
          const prog = (simTime * 1.1 + si * 0.25) % 1;
          const sa = simTime * 2 + (Math.PI * 2 * si) / 4;
          const sd = radius * (1 - prog * 0.85);
          g.fillRect(px + Math.cos(sa) * sd - 1.5, py + Math.sin(sa) * sd - 1.5, 3, 3);
        }
      }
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

    // 4. Pickups (Tiered Chest Halo, Seal Nodes & Two-Stage Magnet Ribbon Trails)
    for (const pk of pickups) {
      const sx = toSX(pk.x), sy = toSY(pk.y);
      if (pk.mag && Array.isArray(pk.trail) && pk.trail.length > 0) {
        const tCol = pk.kind === "gem_r" ? "#f43f5e" : pk.kind === "gem_g" ? "#4ade80" : pk.kind === "coin" ? "#facc15" : "#38bdf8";
        g.save();
        g.strokeStyle = tCol;
        g.lineCap = "round";
        for (let ti = 0; ti < pk.trail.length; ti++) {
          const n0 = pk.trail[ti];
          const n1 = ti + 1 < pk.trail.length ? pk.trail[ti + 1] : pk;
          const frac = (ti + 1) / (pk.trail.length + 1);
          g.globalAlpha = frac * 0.72;
          g.lineWidth = Math.max(1.5, 3.2 * frac);
          g.beginPath(); g.moveTo(toSX(n0.x), toSY(n0.y)); g.lineTo(toSX(n1.x), toSY(n1.y)); g.stroke();
        }
        g.restore();
      }
      if (sx < -26 || sx > W + 26 || sy < -26 || sy > H + 26) continue;
      if (pk.kind === "seal_node") {
        const pulse = 12 + Math.sin(frame * 0.25 + pk.x) * 3;
        g.save();
        g.fillStyle = "rgba(192, 132, 252, 0.28)";
        g.beginPath(); g.arc(sx, sy, pulse + 4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#fde047";
        g.lineWidth = 2;
        g.beginPath(); g.arc(sx, sy, pulse, 0, Math.PI * 2); g.stroke();
        g.translate(sx, sy);
        g.rotate(simTime * 3);
        g.fillStyle = "#d8b4fe";
        g.fillRect(-6, -6, 12, 12);
        g.fillStyle = "#fef08a";
        g.fillRect(-3, -3, 6, 6);
        g.restore();
        continue;
      }
      const pkSp = useAtlas ? VS_ATLAS.sprites[pk.kind] : null;
      if (pkSp) {
        if (pk.kind === "chest") {
          const cTier = clamp(pk.val || 1, 1, 4);
          const haloCol = cTier >= 4 ? "rgba(251, 191, 36, 0.45)" : cTier === 3 ? "rgba(244, 63, 94, 0.40)" : cTier === 2 ? "rgba(192, 132, 252, 0.38)" : "rgba(250, 204, 21, 0.32)";
          const bob = Math.round(Math.sin(frame * 0.16) * 2.5);
          g.fillStyle = haloCol;
          g.beginPath(); g.arc(sx, sy + 2, 19 + cTier * 1.5, 0, Math.PI * 2); g.fill();
          if (cTier >= 2) {
            g.strokeStyle = cTier >= 4 ? "#fde047" : cTier === 3 ? "#fb7185" : "#d8b4fe";
            g.lineWidth = 1.6;
            g.beginPath(); g.arc(sx, sy + 2, 20 + Math.sin(frame * 0.2) * 2, 0, Math.PI * 2); g.stroke();
          }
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

    // 4.5 Boss Skill Telegraphs & Relic Shockwaves
    for (const tg of bossTelegraphs) {
      const prog = clamp(1 - tg.life / Math.max(0.01, tg.maxLife), 0, 1);
      const sx = toSX(tg.x), sy = toSY(tg.y);
      const isIce = tg.col === "#38bdf8";
      g.save();
      if (tg.kind === "line") {
        const tx = toSX(tg.tx), ty = toSY(tg.ty);
        const a = Math.atan2(ty - sy, tx - sx);
        const len = Math.max(110, Math.hypot(tx - sx, ty - sy) + 34);
        g.save();
        g.translate(sx, sy);
        g.rotate(a);
        g.fillStyle = `rgba(239, 68, 68, ${0.14 + prog * 0.16})`;
        g.fillRect(0, -17, len, 34);
        g.strokeStyle = `rgba(248, 113, 113, ${0.65 + Math.sin(frame * 0.45) * 0.25})`;
        g.lineWidth = 1.8;
        g.strokeRect(0, -17, len, 34);
        g.strokeStyle = "rgba(254, 240, 138, 0.85)";
        g.lineWidth = 2;
        g.setLineDash([8, 6]);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke();
        g.setLineDash([]);
        // Scrolling chevron arrows along charge lane
        const off = (frame * 3.5) % 28;
        g.strokeStyle = `rgba(254, 202, 202, ${0.45 + prog * 0.45})`;
        g.lineWidth = 2.2;
        for (let d = 16 + off; d < len - 12; d += 28) {
          g.beginPath(); g.moveTo(d - 6, -8); g.lineTo(d + 2, 0); g.lineTo(d - 6, 8); g.stroke();
        }
        g.restore();
        g.strokeStyle = "#fde047";
        g.lineWidth = 2;
        g.beginPath(); g.arc(tx, ty, 10 + (1 - prog) * 10, 0, Math.PI * 2); g.stroke();
      } else if (tg.kind === "snipe") {
        const a = tg.ang !== undefined ? tg.ang : Math.atan2((tg.ty || tg.y) - tg.y, (tg.tx || tg.x) - tg.x);
        const len = tg.r || 420;
        const ex = sx + Math.cos(a) * len, ey = sy + Math.sin(a) * len;
        g.strokeStyle = `rgba(220, 38, 38, ${0.28 + prog * 0.36})`;
        g.lineWidth = Math.max(2, 9 * (1 - prog * 0.55));
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
        g.strokeStyle = prog > 0.72 ? "#ffffff" : "#fca5a5";
        g.lineWidth = 1.6 + prog * 1.1;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
        if (tg.tx !== undefined && tg.ty !== undefined) {
          const lx = toSX(tg.tx), ly = toSY(tg.ty);
          const lr = 7 + (1 - prog) * 18;
          g.translate(lx, ly);
          g.rotate(simTime * 3.5);
          g.strokeStyle = prog > 0.7 ? "#fef08a" : "#ef4444";
          g.lineWidth = 2;
          g.beginPath();
          for (let ci = 0; ci < 3; ci++) {
            const ca = (Math.PI * 2 * ci) / 3;
            if (ci === 0) g.moveTo(Math.cos(ca) * lr, Math.sin(ca) * lr);
            else g.lineTo(Math.cos(ca) * lr, Math.sin(ca) * lr);
          }
          g.closePath();
          g.stroke();
        }
      } else if (tg.kind === "cone") {
        const r = tg.r || 160;
        const ang = tg.ang || 0;
        const halfSp = (tg.spread || 1.22) * 0.5;
        g.fillStyle = isIce ? "rgba(56, 189, 248, 0.16)" : "rgba(249, 115, 22, 0.17)";
        g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, r, ang - halfSp, ang + halfSp); g.closePath(); g.fill();
        g.fillStyle = isIce ? "rgba(103, 232, 249, 0.34)" : "rgba(239, 68, 68, 0.34)";
        g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, Math.max(8, r * prog), ang - halfSp, ang + halfSp); g.closePath(); g.fill();
        g.strokeStyle = tg.col || "#f97316";
        g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, r, ang - halfSp, ang + halfSp); g.closePath(); g.stroke();
      } else if (tg.kind === "cone_wave") {
        const r = tg.r || 160;
        const ang = tg.ang || 0;
        const halfSp = (tg.spread || 1.22) * 0.5;
        g.globalAlpha = clamp(1 - prog, 0, 1);
        g.fillStyle = isIce ? "rgba(186, 230, 253, 0.38)" : "rgba(251, 146, 60, 0.42)";
        g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, r * (0.3 + prog * 0.8), ang - halfSp, ang + halfSp); g.closePath(); g.fill();
        g.strokeStyle = isIce ? "#e0f2fe" : "#fef08a";
        g.lineWidth = 4;
        g.beginPath(); g.arc(sx, sy, r * (0.3 + prog * 0.8), ang - halfSp, ang + halfSp); g.stroke();
      } else if (tg.kind === "nova") {
        g.fillStyle = isIce ? "rgba(56, 189, 248, 0.16)" : "rgba(239, 68, 68, 0.16)";
        g.beginPath(); g.arc(sx, sy, tg.r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = tg.col || "#ef4444";
        g.lineWidth = 2.2;
        g.setLineDash([7, 5]);
        g.beginPath(); g.arc(sx, sy, tg.r, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.fillStyle = isIce ? "rgba(103, 232, 249, 0.34)" : "rgba(248, 113, 113, 0.34)";
        g.beginPath(); g.arc(sx, sy, Math.max(4, tg.r * prog), 0, Math.PI * 2); g.fill();
      } else if (tg.kind === "pulse") {
        const fade = clamp(1 - prog, 0, 1);
        g.globalAlpha = fade;
        g.strokeStyle = tg.col || "#f97316";
        g.lineWidth = 4.5;
        g.beginPath(); g.arc(sx, sy, tg.r * (0.4 + prog * 0.62), 0, Math.PI * 2); g.stroke();
        g.strokeStyle = "#fef08a";
        g.lineWidth = 2.2;
        g.beginPath(); g.arc(sx, sy, tg.r * (0.2 + prog * 0.82), 0, Math.PI * 2); g.stroke();
        if (prog < 0.45) {
          g.globalAlpha = (1 - prog / 0.45) * 0.35;
          g.fillStyle = isIce ? "#bae6fd" : "#fed7aa";
          g.beginPath(); g.arc(sx, sy, tg.r * (0.55 + prog * 0.45), 0, Math.PI * 2); g.fill();
        }
      } else if (tg.kind === "ring") {
        const rr = tg.r * (0.82 + prog * 0.28);
        g.strokeStyle = tg.col || "#ef4444";
        g.lineWidth = 2.2;
        g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.stroke();
        g.translate(sx, sy);
        g.rotate(simTime * 2.2);
        // Hexagram + 8 radial trajectory preview rays
        g.strokeStyle = "rgba(254, 240, 138, 0.72)";
        g.lineWidth = 1.4;
        for (let k = 0; k < 8; k++) {
          const ra = (Math.PI * 2 * k) / 8;
          g.beginPath();
          g.moveTo(Math.cos(ra) * (rr * 0.65), Math.sin(ra) * (rr * 0.65));
          g.lineTo(Math.cos(ra) * (rr * 1.45), Math.sin(ra) * (rr * 1.45));
          g.stroke();
        }
      } else if (tg.kind === "summon") {
        const rr = tg.r * (0.85 + Math.sin(frame * 0.35) * 0.08);
        g.strokeStyle = "#a855f7";
        g.lineWidth = 2.4;
        g.setLineDash([6, 4]);
        g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.strokeStyle = "rgba(216, 180, 254, 0.75)";
        g.lineWidth = 1.6;
        g.beginPath(); g.arc(sx, sy, rr * (1 - prog * 0.45), 0, Math.PI * 2); g.stroke();
      } else if (tg.kind === "elite_portal") {
        const fade = clamp(1 - Math.max(0, prog - 0.72) / 0.28, 0, 1);
        g.globalAlpha = fade;
        const r = (tg.r || 68) * (0.45 + Math.sin(prog * Math.PI) * 0.65);
        drawFxSheetFrame(g, "elite_portal", (prog * 2.2) % 1, sx, sy - 16, r * 2.15, 0);
        g.translate(sx, sy);
        g.rotate(-simTime * 3.2);
        g.strokeStyle = tg.col || "#f43f5e";
        g.lineWidth = 2.4;
        g.setLineDash([8, 5]);
        g.beginPath(); g.arc(0, 0, r * 0.72, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.rotate(simTime * 6.4);
        g.strokeStyle = "#fde047";
        g.lineWidth = 1.6;
        g.strokeRect(-r * 0.38, -r * 0.38, r * 0.76, r * 0.76);
      } else if (tg.kind === "summon_pillar") {
        const fade = clamp(1 - prog, 0, 1);
        g.globalAlpha = fade;
        const grad = g.createLinearGradient(sx, sy - 135, sx, sy + 10);
        grad.addColorStop(0, "rgba(192, 132, 252, 0)");
        grad.addColorStop(1, "rgba(168, 85, 247, 0.58)");
        g.fillStyle = grad;
        g.fillRect(sx - tg.r * 0.42, sy - 135, tg.r * 0.84, 145);
        g.strokeStyle = "#e9d5ff";
        g.lineWidth = 2.6;
        g.beginPath(); g.arc(sx, sy, tg.r * (0.4 + prog * 0.75), 0, Math.PI * 2); g.stroke();
      }
      g.restore();
    }

    // 5. Death Burst Particles & Ghost Pop Dissolves
    for (const dp of deathPops) {
      const pSp = useAtlas ? VS_ATLAS.sprites[`enemy_${dp.t}`] : null;
      if (!pSp) continue;
      const sx = toSX(dp.x), sy = toSY(dp.y);
      const frac = clamp(dp.life / dp.maxLife, 0, 1);
      const sc = 1 + (1 - frac) * 0.45;
      g.save();
      g.globalAlpha = frac * 0.72;
      g.translate(sx, sy);
      g.scale((dp.flip ? -1 : 1) * sc, sc);
      g.drawImage(VS_ATLAS.white[`enemy_${dp.t}`] || pSp, -dp.sz / 2, -dp.sz / 2, dp.sz, dp.sz);
      g.restore();
    }

    for (const pt of particles) {
      const sx = toSX(pt.x), sy = toSY(pt.y);
      g.globalAlpha = clamp(pt.life * 2.5, 0, 1);
      g.fillStyle = pt.col;
      g.fillRect(sx - 2, sy - 2, 4, 4);
    }
    g.globalAlpha = 1;

    // 6. Enemies (Squash-Stretch Motion, Hit Deformation, Boss Spawn Circles & Windup)
    const targetP = players[myIdx] || players[0];
    for (const e of enemies) {
      const sx = toSX(e.x), sy = toSY(e.y);
      if (sx < -64 || sx > W + 64 || sy < -64 || sy > H + 64) continue;
      const def = ENEMY_TYPES[e.t] || ENEMY_TYPES[0];
      const motion = def.motion || "walk";
      const eSp = useAtlas ? VS_ATLAS.sprites[`enemy_${e.t}`] : null;
      if (eSp) {
        const sz = e.boss ? clamp(Math.round(e.r * 2.15), 48, 56) : e.elite ? 38 : clamp(Math.round(e.r * 2.7), 30, 34);
        const half = Math.floor(sz / 2);
        const flip = targetP && targetP.x < e.x;
        if (e.boss && Array.isArray(e.dashTrail) && e.dashTrail.length > 0) {
          for (let ti = 0; ti < e.dashTrail.length; ti++) {
            const dtPt = e.dashTrail[ti];
            const dAlpha = clamp(dtPt.life / 0.24, 0, 1) * 0.42;
            g.save();
            g.globalAlpha = dAlpha;
            g.translate(toSX(dtPt.x), toSY(dtPt.y));
            if (flip) g.scale(-1, 1);
            g.drawImage(VS_ATLAS.white[`enemy_${e.t}`] || eSp, -half, -half, sz, sz);
            g.restore();
          }
        }
        const speedRate = motion === "fly" ? 9.5 : motion === "heavy" ? 5.2 : 7.4;
        const phase = simTime * speedRate + e.id * 1.37;

        let hop = 0, sxMod = 1, syMod = 1, tilt = 0;
        if (motion === "fly") {
          hop = 4 + Math.sin(phase) * 3.5;
          sxMod = 1 + Math.sin(phase * 1.3) * 0.12;
          syMod = 1 - Math.sin(phase * 1.3) * 0.10;
          tilt = Math.sin(phase * 0.7) * 0.09;
        } else if (motion === "caster") {
          hop = 3 + Math.sin(phase * 0.85) * 2.5;
          sxMod = 1 + Math.sin(phase * 0.85) * 0.05;
          syMod = 1 - Math.sin(phase * 0.85) * 0.05;
        } else if (motion === "heavy") {
          hop = Math.abs(Math.sin(phase * 0.75)) * 2.2;
          sxMod = 1 + Math.cos(phase * 1.5) * 0.07;
          syMod = 1 - Math.cos(phase * 1.5) * 0.06;
          tilt = Math.sin(phase * 0.75) * 0.07;
        } else {
          hop = Math.abs(Math.sin(phase)) * 3.0;
          sxMod = 1 + Math.cos(phase * 2) * 0.07;
          syMod = 1 - Math.cos(phase * 2) * 0.06;
          tilt = Math.sin(phase) * 0.10;
        }

        if (e.hitSquash > 0) {
          const hF = clamp(e.hitSquash / 0.15, 0, 1);
          sxMod += 0.28 * hF;
          syMod -= 0.22 * hF;
        }
        let jx = 0, jy = 0;
        if (e.windup > 0) {
          jx = (Math.random() - 0.5) * 4;
          jy = (Math.random() - 0.5) * 3;
          sxMod += 0.08;
          syMod += 0.08;
        }

        let spScale = 1, spDropY = 0;
        if (e.spawnAnim > 0) {
          const spDur = e.isEliteBoss ? 1.65 : 1.35;
          const spP = clamp(1 - e.spawnAnim / spDur, 0, 1);
          spScale = e.isEliteBoss ? (0.28 + spP * 0.72) : (0.45 + spP * 0.55);
          if (e.isEliteBoss) spDropY = (1 - spP) * 34;
          g.save();
          g.translate(sx, sy + 4);
          g.rotate(simTime * (e.isEliteBoss ? 5.5 : 4));
          g.strokeStyle = e.isEliteBoss ? `rgba(244, 63, 94, ${(1 - spP * 0.3) * 0.92})` : `rgba(250, 204, 21, ${(1 - spP * 0.4) * 0.85})`;
          g.lineWidth = e.isEliteBoss ? 2.8 : 2.2;
          g.beginPath(); g.arc(0, 0, half + (e.isEliteBoss ? 14 : 10), 0, Math.PI * 2); g.stroke();
          g.strokeRect(-(half + 4), -(half + 4), (half + 4) * 2, (half + 4) * 2);
          g.restore();
        }

        if (e.boss || e.elite) {
          const pulse = 1 + Math.sin(simTime * (e.enraged ? 9 : 5) + e.id) * 0.08;
          const traitCol = e.eliteTrait ? (ELITE_BOSS_TRAITS.find((x) => x.id === e.eliteTrait)?.col || "#f43f5e") : "";
          const tCol = e.isFinalAwakened ? (e.isProgressBoss ? "#c084fc" : "#ef4444") : e.isEliteBoss ? (traitCol || "rgba(244, 63, 94, 0.92)") : e.enraged ? "rgba(239, 68, 68, 0.88)" : e.bossTier >= 4 ? "rgba(251, 191, 36, 0.84)" : e.bossTier === 3 ? "rgba(244, 63, 94, 0.78)" : e.bossTier === 2 ? "rgba(192, 132, 252, 0.74)" : "rgba(245, 158, 11, 0.65)";
          g.save();
          g.beginPath();
          g.arc(sx, sy, (half + 4) * pulse, 0, Math.PI * 2);
          g.strokeStyle = tCol;
          g.lineWidth = (e.isEliteBoss || e.isFinalAwakened) ? 3.2 : e.enraged ? 3 : e.boss ? 2.4 : 1.7;
          g.stroke();
          if (e.isEliteBoss || e.isFinalAwakened) {
            g.setLineDash([6, 4]);
            g.beginPath();
            g.arc(sx, sy, half + 10, simTime * 2, simTime * 2 + Math.PI * 2);
            g.strokeStyle = e.isFinalAwakened ? "#f43f5e" : "#fde047";
            g.lineWidth = 1.6;
            g.stroke();
            g.setLineDash([]);
          }
          if (e.gravTimer > 0) {
            const gx = toSX(e.gravX), gy = toSY(e.gravY);
            const gProg = clamp(1 - e.gravTimer / 1.6, 0, 1);
            g.strokeStyle = "rgba(192, 132, 252, 0.82)";
            g.lineWidth = 2;
            g.beginPath(); g.arc(gx, gy, 145 * (1 - gProg * 0.45), 0, Math.PI * 2); g.stroke();
            g.fillStyle = "rgba(168, 85, 247, 0.16)";
            g.beginPath(); g.arc(gx, gy, 105, 0, Math.PI * 2); g.fill();
          }
          if (e.surgeTimer > 0) {
            g.beginPath();
            g.arc(sx, sy, half + 15 + Math.sin(frame * 0.4) * 2, 0, Math.PI * 2);
            g.strokeStyle = "rgba(251, 191, 36, 0.78)";
            g.lineWidth = 2;
            g.stroke();
          }
          g.restore();
        }

        const shadScale = motion === "fly" ? clamp(1 - hop * 0.03, 0.65, 1) : 1;
        g.fillStyle = "rgba(0,0,0,0.45)";
        g.fillRect(sx - Math.floor(sz * 0.34 * shadScale), sy + Math.floor(sz * 0.36), Math.floor(sz * 0.68 * shadScale), 4);

        const drawImg = e.flash > 0 ? (VS_ATLAS.white[`enemy_${e.t}`] || eSp) : eSp;
        g.save();
        if (e.isBossClone) g.globalAlpha = 0.60;
        else if (e.spawnAnim > 0 && e.isEliteBoss) g.globalAlpha = clamp(1 - e.spawnAnim / 1.65, 0.25, 1);
        g.translate(sx + jx, sy - hop - spDropY + jy);
        if (tilt) g.rotate(tilt);
        g.scale((flip ? -1 : 1) * sxMod * spScale, syMod * spScale);
        g.drawImage(drawImg, -half, -half, sz, sz);
        g.restore();

        if (e.invulnTimer > 0) {
          const hr = half + 9;
          g.save();
          g.translate(sx, sy - hop);
          g.rotate(simTime * 2.2);
          g.fillStyle = "rgba(56, 189, 248, 0.24)";
          g.strokeStyle = "#e0f2fe";
          g.lineWidth = 2.2;
          g.beginPath();
          for (let hi = 0; hi < 6; hi++) {
            const ha = (Math.PI * 2 * hi) / 6;
            if (hi === 0) g.moveTo(Math.cos(ha) * hr, Math.sin(ha) * hr);
            else g.lineTo(Math.cos(ha) * hr, Math.sin(ha) * hr);
          }
          g.closePath();
          g.fill();
          g.stroke();
          g.restore();
        } else if (e.aegisHp > 0) {
          g.save();
          g.beginPath();
          g.arc(sx, sy - hop, half + 7, 0, Math.PI * 2);
          g.fillStyle = "rgba(244, 63, 94, 0.20)";
          g.fill();
          g.strokeStyle = "#fb7185";
          g.lineWidth = 2.2;
          g.stroke();
          g.restore();
        }

        if (motion === "caster" && e.flash <= 0) {
          g.fillStyle = def.col || "#c084fc";
          for (let oi = 0; oi < 2; oi++) {
            const oa = simTime * 3.8 + oi * Math.PI + e.id;
            g.fillRect(sx + Math.cos(oa) * (half + 3) - 2, sy - hop + Math.sin(oa) * (half * 0.6) - 2, 3, 3);
          }
        }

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

        if (e.elite || e.hp < e.mhp || e.isProgressBoss) {
          const bw = e.isEliteBoss ? 54 : e.boss ? 46 : 24;
          if (e.isProgressBoss) {
            g.fillStyle = "#1e1b4b"; g.fillRect(sx - bw / 2, sy - half - 9, bw, 5);
            g.fillStyle = "#c084fc";
            g.fillRect(sx - bw / 2, sy - half - 9, clamp((e.sealProgress || 0) / 100, 0, 1) * bw, 5);
            g.strokeStyle = "#fde047"; g.lineWidth = 1; g.strokeRect(sx - bw / 2, sy - half - 9, bw, 5);
          } else {
            g.fillStyle = "#09090b"; g.fillRect(sx - bw / 2, sy - half - 7, bw, 4);
            g.fillStyle = e.invulnTimer > 0 ? "#38bdf8" : e.enraged ? "#ef4444" : e.isEliteBoss ? "#f43f5e" : e.boss ? "#fde047" : "#ef4444";
            g.fillRect(sx - bw / 2, sy - half - 7, Math.max(1, (e.hp / e.mhp) * bw), 4);
            if (e.aegisHp > 0 && e.aegisMax > 0) {
              g.fillStyle = "#fb7185";
              g.fillRect(sx - bw / 2, sy - half - 11, clamp(e.aegisHp / e.aegisMax, 0, 1) * bw, 3);
            }
          }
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
        if (e.elite || e.hp < e.mhp || e.isProgressBoss) {
          const bw = e.boss ? 44 : 22;
          if (e.isProgressBoss) {
            g.fillStyle = "#1e1b4b"; g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 7, bw, 5);
            g.fillStyle = "#c084fc";
            g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 7, clamp((e.sealProgress || 0) / 100, 0, 1) * bw, 5);
          } else {
            g.fillStyle = "#09090b"; g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, bw, 4);
            g.fillStyle = e.invulnTimer > 0 ? "#38bdf8" : e.boss ? "#fde047" : "#ef4444";
            g.fillRect(sx - bw / 2, sy - Math.floor(dh / 2) - 6, Math.max(1, (e.hp / e.mhp) * bw), 4);
          }
        }
      }
    }

    // 6.5 Dynamic Auto-Lock Target Reticle
    if (targetP && targetP.alive && targetP.lockTargetId) {
      const lockE = enemies.find((x) => x.id === targetP.lockTargetId);
      if (lockE) {
        const lx = toSX(lockE.x), ly = toSY(lockE.y);
        if (lx > -30 && lx < W + 30 && ly > -30 && ly < H + 30) {
          const rRet = lockE.r + 8 + Math.sin(simTime * 7) * 1.5;
          g.save();
          g.translate(lx, ly);
          g.rotate(simTime * 1.6);
          g.strokeStyle = "rgba(250, 204, 21, 0.72)";
          g.lineWidth = 1.6;
          for (let ci = 0; ci < 4; ci++) {
            const ca = (Math.PI * 0.5) * ci;
            const cx = Math.cos(ca), cy = Math.sin(ca);
            g.beginPath();
            g.moveTo((cx * rRet) - cy * 5, (cy * rRet) + cx * 5);
            g.lineTo(cx * rRet, cy * rRet);
            g.lineTo((cx * rRet) + cy * 5, (cy * rRet) - cx * 5);
            g.stroke();
          }
          g.restore();
        }
      }
    }

    // 7. Players + Dash Trails + Squash-Stretch + Orbiting King Bibles w/ 3-Ghost Trails & Arc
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

      const hSp = useAtlas ? VS_ATLAS.sprites[`hero_${p.charId}`] : null;
      const hTintSp = useAtlas ? VS_ATLAS.tint[`hero_${p.charId}`] : sprites[`tint_${p.charId}`];
      if (Array.isArray(p.trail) && p.trail.length > 0) {
        for (const tr of p.trail) {
          const tx = toSX(tr.x), ty = toSY(tr.y);
          const alpha = clamp(tr.life / tr.maxLife, 0, 1) * 0.52;
          g.save();
          g.translate(tx, ty);
          if (tr.fx < 0) g.scale(-1, 1);
          if (hTintSp) {
            g.globalAlpha = alpha;
            g.drawImage(hTintSp, -17, -17, 34, 34);
          }
          if (hSp) {
            g.globalAlpha = alpha * 0.45;
            g.drawImage(hSp, -17, -17, 34, 34);
          }
          g.restore();
        }
      }

      if (p.weapons.bible) {
        const lv = p.weapons.bible, evo = !!p.evos.bible, st = getPlayerStats(p);
        const lb = getWeaponLimitBonus(p, "bible");
        const count = Math.min(10, (evo ? 4 : 1 + lv) + st.amount + lb.extraAmt);
        const orbitBoost = p.dashOrbitBoost > 0 ? 1.38 : 1;
        const orbitR = (78 + lv * 4) * st.area * lb.areaMult * (evo ? 1.15 : 1) * orbitBoost;
        const spinSpd = (evo ? 4.5 : 3.0 + lv * 0.22) * orbitBoost;
        const bSp = useAtlas ? VS_ATLAS.sprites[evo ? "evo_bible" : "wpn_bible"] : null;

        // Luminous circular mana track
        g.save();
        g.strokeStyle = evo ? "rgba(244, 63, 94, 0.25)" : "rgba(96, 165, 250, 0.22)";
        g.lineWidth = evo ? 3.5 : 2.2;
        g.beginPath(); g.arc(sx, sy, orbitR, 0, Math.PI * 2); g.stroke();
        g.restore();

        for (let bi = 0; bi < count; bi++) {
          const ang = simTime * spinSpd + (Math.PI * 2 * bi) / count;
          const bx = toSX(p.x + Math.cos(ang) * orbitR), by = toSY(p.y + Math.sin(ang) * orbitR);
          if (bSp) {
            g.save();
            for (let gIdx = 3; gIdx >= 1; gIdx--) {
              const ga = ang - gIdx * 0.14;
              const gx = toSX(p.x + Math.cos(ga) * orbitR), gy = toSY(p.y + Math.sin(ga) * orbitR);
              g.globalAlpha = 0.28 / gIdx;
              g.drawImage(bSp, gx - 10, gy - 10, 20, 20);
            }
            g.globalAlpha = 1;
            g.translate(bx, by);
            g.rotate(Math.sin(simTime * 8 + bi) * 0.14);
            g.drawImage(bSp, -11, -11, 22, 22);
            g.restore();
          } else {
            const tx = toSX(p.x + Math.cos(ang - 0.16) * orbitR), ty = toSY(p.y + Math.sin(ang - 0.16) * orbitR);
            g.fillStyle = evo ? "rgba(220, 38, 38, 0.3)" : "rgba(59, 130, 246, 0.28)";
            g.fillRect(tx - 5, ty - 7, 10, 14);
            g.fillStyle = evo ? "#dc2626" : "#3b82f6"; g.fillRect(bx - 7, by - 9, 14, 18);
            g.fillStyle = "#fef08a"; g.fillRect(bx - 4, by - 5, 8, 10);
          }
        }
      }

      const moved = p._lx !== undefined && (Math.abs(p.x - p._lx) > 0.05 || Math.abs(p.y - p._ly) > 0.05);
      p._lx = p.x; p._ly = p.y;
      g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(sx - 11, sy + 11, 22, 5);
      const hAnim = useAtlas ? VS_ATLAS.heroAnim[p.charId] : null;
      let poseImg = hSp;
      if (hAnim) {
        if (p.hurtFlash > 0) poseImg = hAnim.hurt;
        else if (p.dashLeft > 0) poseImg = hAnim.dash;
        else if (p.castAnim > 0) poseImg = hAnim.cast;
        else if (moved) poseImg = hAnim.walk[Math.floor(p.animTick || 0) % hAnim.walk.length];
        else poseImg = hAnim.idle[Math.floor((p.animTick || 0) * 0.5) % hAnim.idle.length];
      }
      g.save();
      if (p.invuln > 0 && Math.floor(frame / 3) % 2 === 0) g.globalAlpha = 0.65;
      if (poseImg) {
        const pulseMod = p.pulse > 0 ? clamp(p.pulse / 0.25, 0, 1) * 0.20 : 0;
        const tWalk = simTime * 13 + p.slot;
        const walkHop = moved ? Math.abs(Math.sin(tWalk)) * 2.4 : Math.sin(simTime * 4 + p.slot) * 0.5;
        const sxS = (moved ? 1 + Math.cos(tWalk * 2) * 0.06 : 1 + Math.sin(simTime * 4 + p.slot) * 0.03) + pulseMod;
        const syS = (moved ? 1 - Math.cos(tWalk * 2) * 0.06 : 1 - Math.sin(simTime * 4 + p.slot) * 0.03) + pulseMod;
        const walkTilt = moved ? Math.sin(tWalk) * 0.06 + p.fx * 0.05 : 0;
        const dSize = hAnim ? 40 : 34;
        g.translate(sx, sy - walkHop);
        if (walkTilt) g.rotate(walkTilt);
        g.scale((p.fx < 0 ? -1 : 1) * sxS, syS);
        g.drawImage(poseImg, -dSize / 2, -dSize / 2, dSize, dSize);
      } else {
        const animIdx4 = moved ? (Math.floor(p.animTick || 0) & 3) : (animIdx & 1);
        const sp = sprites[`hero_${p.charId}_${animIdx4}`] || sprites.hero_antonio_0;
        if (p.fx < 0) { g.translate(sx, sy); g.scale(-1, 1); g.drawImage(sp, -Math.floor(sp.width / 2), -Math.floor(sp.height / 2)); }
        else g.drawImage(sp, sx - Math.floor(sp.width / 2), sy - Math.floor(sp.height / 2));
      }
      g.restore();

      if (p.slowTimer > 0) {
        g.strokeStyle = "rgba(103, 232, 249, 0.75)";
        g.lineWidth = 2;
        g.beginPath(); g.arc(sx, sy, 17, 0, Math.PI * 2); g.stroke();
      }
      if (p.hurtFlash > 0) {
        g.fillStyle = "rgba(239, 68, 68, 0.36)";
        g.beginPath(); g.arc(sx, sy, 15, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#09090b"; g.fillRect(sx - 16, sy + 16, 32, 4);
      g.fillStyle = p.slot === myIdx ? "#22c55e" : "#38bdf8";
      g.fillRect(sx - 16, sy + 16, clamp((p.hp / Math.max(1, p.maxHp)) * 32, 0, 32), 4);
      // Hero Dash Cooldown Arc & Ready Flash
      const heroCol = CHARACTERS[p.charId]?.color || "#38bdf8";
      if (p.mainAwakened || level >= 15) {
        g.save();
        g.translate(sx, sy + 10);
        g.rotate(simTime * 0.9);
        g.globalAlpha = 0.24 + Math.sin(simTime * 3) * 0.06;
        g.strokeStyle = heroCol;
        g.lineWidth = 1.4;
        g.setLineDash([5, 4]);
        g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke();
        g.restore();
      }
      if (p.dashCd > 0) {
        const readyFrac = clamp(1 - p.dashCd / Math.max(0.5, p.dashMaxCd || 2.8), 0, 1);
        g.save();
        g.strokeStyle = "rgba(148, 163, 184, 0.32)";
        g.lineWidth = 2;
        g.beginPath(); g.arc(sx, sy + 10, 18, 0.22 * Math.PI, 0.78 * Math.PI); g.stroke();
        g.strokeStyle = heroCol;
        g.beginPath(); g.arc(sx, sy + 10, 18, 0.22 * Math.PI, 0.22 * Math.PI + 0.56 * Math.PI * readyFrac); g.stroke();
        g.restore();
      } else {
        g.save();
        g.globalAlpha = p.dashReadyFlash > 0 ? 0.95 : 0.42;
        g.strokeStyle = p.dashReadyFlash > 0 ? "#ffffff" : heroCol;
        g.lineWidth = p.dashReadyFlash > 0 ? 2.6 : 1.5;
        g.beginPath(); g.arc(sx, sy + 10, 18 - (p.dashReadyFlash > 0 ? (1 - p.dashReadyFlash / 0.26) * 4 : 0), 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
        g.restore();
      }
      if (isMp) {
        g.font = "bold 10px monospace"; g.textAlign = "center";
        g.fillStyle = p.slot === 0 ? "#fde047" : "#38bdf8";
        g.fillText(p.slot === 0 ? "P1" : "P2", sx, sy - 20);
        g.textAlign = "left";
      }
    }

    // 8. Projectiles + Dynamic Ribbon Trails
    for (const pr of projectiles) {
      const sx = toSX(pr.x), sy = toSY(pr.y);
      if (sx < -42 || sx > W + 42 || sy < -42 || sy > H + 42) continue;

      if (Array.isArray(pr.trail) && pr.trail.length > 0) {
        const trailCol = pr.kind === 1 ? "rgba(250, 204, 21, 0.55)"
          : pr.kind === 0 ? "rgba(56, 189, 248, 0.55)"
          : pr.kind === 3 ? "rgba(52, 211, 153, 0.55)"
          : pr.kind === 2 ? "rgba(226, 232, 240, 0.45)"
          : pr.kind === 5 ? "rgba(192, 132, 252, 0.50)"
          : pr.kind === 4 ? "rgba(226, 232, 240, 0.38)"
          : pr.kind === 7 ? "rgba(253, 224, 71, 0.62)"
          : pr.kind === 6 ? "rgba(56, 189, 248, 0.45)"
          : pr.kind === 9 ? "rgba(239, 68, 68, 0.65)"
          : "rgba(249, 115, 22, 0.58)";
        g.save();
        g.strokeStyle = trailCol;
        g.lineCap = "round";
        for (let ti = 0; ti < pr.trail.length; ti++) {
          const n0 = pr.trail[ti];
          const n1 = ti + 1 < pr.trail.length ? pr.trail[ti + 1] : pr;
          const frac = (ti + 1) / (pr.trail.length + 1);
          g.globalAlpha = frac * 0.75;
          g.lineWidth = Math.max(2, (pr.r * 0.9) * frac);
          g.beginPath(); g.moveTo(toSX(n0.x), toSY(n0.y)); g.lineTo(toSX(n1.x), toSY(n1.y)); g.stroke();
        }
        g.restore();
      }

      if (pr.kind === 0 || pr.kind === 1) {
        const wSp = useAtlas ? VS_ATLAS.sprites[pr.kind === 1 ? "evo_wand" : "fx_orb"] : null;
        const hCol = pr.kind === 1 ? "#fef08a" : "#7dd3fc";
        const hOrb = Math.sin(frame * 0.38 + pr.x * 0.06) * 5;
        g.fillStyle = hCol;
        g.fillRect(sx - 1.5, sy + hOrb - 1.5, 3, 3);
        g.fillRect(sx - 1.5, sy - hOrb - 1.5, 3, 3);
        if (wSp) {
          const sz = pr.kind === 1 ? 24 : 20;
          g.fillStyle = pr.kind === 1 ? "rgba(250, 204, 21, 0.32)" : "rgba(56, 189, 248, 0.32)";
          g.beginPath(); g.arc(sx, sy, sz * 0.58, 0, Math.PI * 2); g.fill();
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.24 + pr.x * 0.04);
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
        g.save();
        g.translate(sx, sy);
        g.rotate(ang);
        g.strokeStyle = pr.kind === 3 ? "rgba(52, 211, 153, 0.65)" : "rgba(226, 232, 240, 0.55)";
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(-14, 0); g.lineTo(6, 0); g.stroke();
        g.restore();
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
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.34 + pr.x * 0.05);
          g.strokeStyle = pr.kind === 5 ? "rgba(244, 63, 94, 0.68)" : "rgba(251, 146, 60, 0.58)";
          g.lineWidth = 2.8;
          g.beginPath(); g.arc(0, 0, sz * 0.50, -0.9, 1.3); g.stroke();
          g.beginPath(); g.arc(0, 0, sz * 0.50, 2.2, 4.4); g.stroke();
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
          g.fillStyle = pr.kind === 7 ? "rgba(250, 204, 21, 0.26)" : "rgba(56, 189, 248, 0.22)";
          g.beginPath(); g.arc(sx, sy, sz * 0.58, 0, Math.PI * 2); g.fill();
          g.save(); g.translate(sx, sy); g.rotate(frame * 0.36);
          g.strokeStyle = pr.kind === 7 ? "rgba(254, 240, 138, 0.72)" : "rgba(125, 211, 252, 0.55)";
          g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(-sz * 0.45, 0); g.lineTo(sz * 0.45, 0); g.moveTo(0, -sz * 0.45); g.lineTo(0, sz * 0.45); g.stroke();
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
          g.fillStyle = pr.kind === 9 ? "rgba(239, 68, 68, 0.35)" : "rgba(249, 115, 22, 0.30)";
          g.beginPath(); g.arc(sx, sy, sz * 0.62, 0, Math.PI * 2); g.fill();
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

    // 8.5 Boss Enemy Projectiles & Thrown Santa Water Flasks
    for (const ep of enemyProjectiles) {
      const sx = toSX(ep.x), sy = toSY(ep.y);
      if (sx < -32 || sx > W + 32 || sy < -32 || sy > H + 32) continue;
      if (Array.isArray(ep.trail) && ep.trail.length > 0) {
        g.save();
        g.strokeStyle = ep.col || "#ef4444";
        g.lineCap = "round";
        for (let ti = 0; ti < ep.trail.length; ti++) {
          const n0 = ep.trail[ti];
          const n1 = ti + 1 < ep.trail.length ? ep.trail[ti + 1] : ep;
          const frac = (ti + 1) / (ep.trail.length + 1);
          g.globalAlpha = frac * (ep.isSnipe ? 0.72 : 0.45);
          g.lineWidth = Math.max(2, ep.r * (ep.isSnipe ? 1.05 : 0.75) * frac);
          g.beginPath(); g.moveTo(toSX(n0.x), toSY(n0.y)); g.lineTo(toSX(n1.x), toSY(n1.y)); g.stroke();
        }
        g.restore();
      }
      if (ep.isSnipe) {
        const ang = Math.atan2(ep.vy, ep.vx);
        g.save();
        g.translate(sx, sy);
        g.rotate(ang);
        g.fillStyle = "rgba(127, 29, 29, 0.75)";
        g.beginPath(); g.ellipse(0, 0, ep.r * 2.1, ep.r * 0.9, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#dc2626";
        g.beginPath(); g.moveTo(ep.r * 2.2, 0); g.lineTo(-ep.r * 1.4, -ep.r * 0.75); g.lineTo(-ep.r * 0.8, 0); g.lineTo(-ep.r * 1.4, ep.r * 0.75); g.closePath(); g.fill();
        g.fillStyle = "#fecaca";
        g.beginPath(); g.moveTo(ep.r * 1.6, 0); g.lineTo(-ep.r * 0.5, -ep.r * 0.3); g.lineTo(-ep.r * 0.5, ep.r * 0.3); g.closePath(); g.fill();
        g.restore();
      } else {
        g.fillStyle = "rgba(15, 23, 42, 0.72)";
        g.beginPath(); g.arc(sx, sy, ep.r + 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = ep.col || "#ef4444";
        g.beginPath(); g.arc(sx, sy, ep.r, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#fef08a";
        g.beginPath(); g.arc(sx, sy, Math.max(2, ep.r * 0.42), 0, Math.PI * 2); g.fill();
      }
    }

    for (const fl of waterFlasks) {
      const prg = clamp(fl.t / Math.max(0.01, fl.dur), 0, 1);
      const wx = fl.sx + (fl.tx - fl.sx) * prg;
      const wy = fl.sy + (fl.ty - fl.sy) * prg - Math.sin(prg * Math.PI) * 58;
      const sx = toSX(wx), sy = toSY(wy);
      g.save();
      g.strokeStyle = fl.evo ? "rgba(56, 189, 248, 0.55)" : "rgba(96, 165, 250, 0.45)";
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(toSX(fl.sx), toSY(fl.sy)); g.lineTo(sx, sy); g.stroke();
      for (let si = 1; si <= 2; si++) {
        const spP = Math.max(0, prg - si * 0.12);
        const px0 = toSX(fl.sx + (fl.tx - fl.sx) * spP);
        const py0 = toSY(fl.sy + (fl.ty - fl.sy) * spP - Math.sin(spP * Math.PI) * 58);
        g.fillStyle = fl.evo ? "#bae6fd" : "#93c5fd";
        g.fillRect(px0 - 1.5, py0 - 1.5, 3, 3);
      }
      const wSp = useAtlas ? VS_ATLAS.sprites[fl.evo ? "evo_water" : "wpn_water"] : null;
      if (wSp) {
        g.translate(sx, sy);
        g.rotate(prg * Math.PI * 3);
        g.drawImage(wSp, -11, -11, 22, 22);
      } else {
        g.fillStyle = "#38bdf8"; g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }

    // 9. Dark-Red Waving Whip & Sonic Boom Mini-Explosion, Sky Lightning & Hero Skill Flashes
    for (const sl of slashedFx) {
      const prog = clamp(1 - sl.life / Math.max(0.01, sl.maxLife), 0, 1);
      const ang = sl.ang !== undefined ? sl.ang : (sl.sign >= 0 ? 0 : Math.PI);
      const ox = sl.ox !== undefined ? sl.ox : (sl.x - Math.cos(ang) * sl.w * 0.5);
      const oy = sl.oy !== undefined ? sl.oy : (sl.y - Math.sin(ang) * sl.w * 0.5);
      const osx = toSX(ox), osy = toSY(oy);
      const reach = Math.max(60, sl.w);
      const thick = Math.max(22, sl.h);
      const ext = clamp(prog / 0.40, 0.12, 1.0);
      const lashAlpha = clamp(1 - Math.max(0, prog - 0.34) * 1.55, 0, 1);
      const waveSign = sl.sign || 1;
      const seed = sl.seed || 0;
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        const px = u * reach * ext;
        const env = Math.sin(u * Math.PI * 0.92);
        const py = Math.sin(u * Math.PI * 2.3 - prog * 12 + seed) * (thick * 0.44) * env * waveSign;
        pts.push({ x: px, y: py });
      }
      const tip = pts[pts.length - 1];

      g.save();
      g.translate(osx, osy);
      g.rotate(ang);
      g.lineCap = "round";
      g.lineJoin = "round";

      if (lashAlpha > 0.02) {
        const strokeWave = (col, lw, a) => {
          g.globalAlpha = a;
          g.strokeStyle = col;
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
          g.stroke();
        };
        strokeWave(sl.evo ? "#4c0519" : "#450a0a", Math.max(8, thick * 0.34) * (1 - prog * 0.45), lashAlpha * 0.85);
        strokeWave(sl.evo ? "#be123c" : "#991b1b", Math.max(5, thick * 0.20) * (1 - prog * 0.35), lashAlpha);
        strokeWave(sl.evo ? "#f43f5e" : "#dc2626", 2.8, lashAlpha);
        if (prog < 0.58) strokeWave("#fecdd3", 1.15, lashAlpha * 0.9);
      }

      // Tip supersonic crack & crimson mini-explosion
      if (prog >= 0.14) {
        const bp = clamp((prog - 0.14) / 0.86, 0, 1);
        const boomFade = clamp(1 - bp, 0, 1);
        const boomR = thick * (0.42 + bp * 1.15);
        g.save();
        g.translate(tip.x, tip.y);
        // Multi-frame whip explosion sprite-sheet overlay
        drawFxSheetFrame(g, "whip_boom", bp, 0, 0, Math.max(46, thick * 1.9), seed);
        // Dark-red outer shockwave ring + sharp white-rose sonic crack ring
        g.globalAlpha = boomFade * 0.72;
        g.strokeStyle = sl.evo ? "#be123c" : "#991b1b";
        g.lineWidth = 4.2 * (1 - bp * 0.5);
        g.beginPath(); g.arc(0, 0, boomR, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = boomFade * 0.92;
        g.strokeStyle = sl.evo ? "#fda4af" : "#fecaca";
        g.lineWidth = 1.8;
        g.beginPath(); g.arc(0, 0, boomR * 0.76, 0, Math.PI * 2); g.stroke();
        // Fiery crimson core micro-blast in first 55% of explosion
        if (bp < 0.58) {
          const coreF = 1 - bp / 0.58;
          g.globalAlpha = coreF * 0.88;
          g.fillStyle = sl.evo ? "#f43f5e" : "#dc2626";
          g.beginPath();
          for (let sp = 0; sp < 10; sp++) {
            const sa = (Math.PI * 2 * sp) / 10 + seed;
            const sr = (sp % 2 === 0 ? 0.62 : 0.28) * boomR * (0.7 + bp * 0.5);
            if (sp === 0) g.moveTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
            else g.lineTo(Math.cos(sa) * sr, Math.sin(sa) * sr);
          }
          g.closePath();
          g.fill();
          g.fillStyle = "#ffe4e6";
          g.beginPath(); g.arc(0, 0, Math.max(3, boomR * 0.24 * coreF), 0, Math.PI * 2); g.fill();
        }
        // Flying dark-red & glowing sparks
        g.globalAlpha = boomFade;
        for (let k = 0; k < 6; k++) {
          const ka = (Math.PI * 2 * k) / 6 + seed * 1.7;
          const kd = boomR * (0.35 + bp * 0.92);
          g.fillStyle = k % 2 === 0 ? "#dc2626" : "#fda4af";
          g.fillRect(Math.cos(ka) * kd - 2, Math.sin(ka) * kd - 2, 4, 4);
        }
        g.restore();
      }
      g.restore();
    }

    for (const lb of lightningFx) {
      const alpha = clamp(lb.life / lb.maxLife, 0, 1);
      const sx = toSX(lb.x), sy = toSY(lb.y);
      const jitter = Math.sin((lb.seed || 0) + frame * 1.3) * 10;
      g.save();
      // Outer glow bolt
      g.strokeStyle = lb.evo ? `rgba(192, 132, 252, ${alpha * 0.6})` : `rgba(250, 204, 21, ${alpha * 0.55})`;
      g.lineWidth = lb.evo ? 8 : 6;
      g.beginPath();
      g.moveTo(sx + jitter, 0); g.lineTo(sx - 14 + jitter * 0.5, sy * 0.34); g.lineTo(sx + 10 - jitter * 0.4, sy * 0.67); g.lineTo(sx, sy);
      g.stroke();
      // White hot core bolt + 2 forks
      g.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      g.lineWidth = 2.2;
      g.stroke();
      g.strokeStyle = lb.evo ? `rgba(216, 180, 254, ${alpha * 0.85})` : `rgba(254, 240, 138, ${alpha * 0.85})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(sx - 14 + jitter * 0.5, sy * 0.34); g.lineTo(sx - 34, sy * 0.56);
      g.moveTo(sx + 10 - jitter * 0.4, sy * 0.67); g.lineTo(sx + 26, sy * 0.82);
      g.stroke();
      // Dual EM ground rings
      g.fillStyle = lb.evo ? `rgba(192, 132, 252, ${0.28 * alpha})` : `rgba(250, 204, 21, ${0.24 * alpha})`;
      g.beginPath(); g.arc(sx, sy, lb.r * (0.75 + (1 - alpha) * 0.25), 0, Math.PI * 2); g.fill();
      g.strokeStyle = lb.evo ? `rgba(233, 213, 255, ${0.85 * alpha})` : `rgba(254, 240, 138, ${0.82 * alpha})`;
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }

    for (const sf of skillFlashes) {
      const prog = clamp(1 - sf.life / Math.max(0.01, sf.maxLife), 0, 1);
      const sx = toSX(sf.x), sy = toSY(sf.y);
      const rr = (sf.r || 15) * (0.45 + prog * 0.72);
      const sheetMap = {
        whip_pop: "whip_boom",
        cast_arcane: "arcane_nova",
        hit_arcane: "arcane_nova",
        hit_slash: "shadow_slash",
        cast_blade: "shadow_slash",
        hit_holy: "holy_ward",
        garlic_wave: "holy_ward",
        cast_cleave: "flame_cleave",
        hit_cleave: "flame_cleave",
        hit_fire: "flame_cleave",
        splash_burst: "aqua_geyser"
      };
      if (sheetMap[sf.kind]) {
        drawFxSheetFrame(g, sheetMap[sf.kind], prog, sx, sy, Math.max(40, (sf.r || 18) * 2.5), sf.ang || 0);
      }
      g.save();
      g.globalAlpha = clamp(1 - prog, 0, 1);
      if (sf.kind === "whip_pop") {
        g.fillStyle = "rgba(153, 27, 27, 0.35)";
        g.beginPath(); g.arc(sx, sy, rr * 0.72, 0, Math.PI * 2); g.fill();
        g.strokeStyle = sf.col || "#dc2626";
        g.lineWidth = 2.6;
        g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = "#fecaca";
        g.lineWidth = 1.4;
        g.beginPath(); g.arc(sx, sy, rr * 0.58, 0, Math.PI * 2); g.stroke();
      } else if (sf.kind === "cast_arcane" || sf.kind === "hit_arcane") {
        g.translate(sx, sy);
        g.rotate((sf.ang || 0) + prog * 2.2);
        const cr = (sf.r || 14) * (sf.kind === "cast_arcane" ? (0.7 + prog * 0.35) : (0.5 + prog * 0.65));
        g.strokeStyle = sf.col || "#38bdf8";
        g.lineWidth = 1.8;
        for (let tri = 0; tri < 2; tri++) {
          g.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (Math.PI * 2 * k) / 3 + tri * (Math.PI / 3);
            if (k === 0) g.moveTo(Math.cos(a) * cr, Math.sin(a) * cr);
            else g.lineTo(Math.cos(a) * cr, Math.sin(a) * cr);
          }
          g.closePath();
          g.stroke();
        }
        g.fillStyle = "#ffffff";
        g.beginPath(); g.arc(0, 0, Math.max(2, cr * 0.22 * (1 - prog)), 0, Math.PI * 2); g.fill();
      } else if (sf.kind === "cast_blade") {
        g.translate(sx, sy);
        g.rotate(sf.ang || 0);
        const cone = (sf.r || 14) * (0.7 + prog * 0.55);
        g.strokeStyle = sf.col || "#e2e8f0";
        g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(-cone * 0.5, -cone * 0.55); g.lineTo(cone * 0.65, 0); g.lineTo(-cone * 0.5, cone * 0.55); g.stroke();
      } else if (sf.kind === "hit_holy") {
        g.translate(sx, sy);
        g.rotate(prog * 1.4);
        const hr = (sf.r || 14) * (0.55 + prog * 0.55);
        g.strokeStyle = sf.col || "#fbbf24";
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(-hr, 0); g.lineTo(hr, 0); g.moveTo(0, -hr); g.lineTo(0, hr); g.stroke();
        g.beginPath(); g.arc(0, 0, hr * 0.65, 0, Math.PI * 2); g.stroke();
      } else if (sf.kind === "cast_cleave" || sf.kind === "hit_cleave") {
        g.translate(sx, sy);
        g.rotate((sf.ang || 0) + prog * 4.5);
        const ar = (sf.r || 18) * (0.55 + prog * 0.65);
        g.strokeStyle = sf.col || "#fb923c";
        g.lineWidth = 3;
        g.beginPath(); g.arc(0, 0, ar, -0.9, 1.3); g.stroke();
        g.beginPath(); g.arc(0, 0, ar, 2.2, 4.4); g.stroke();
      } else if (sf.kind === "splash_burst") {
        g.strokeStyle = sf.col || "#60a5fa";
        g.lineWidth = 2.4;
        g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = "#e0f2fe";
        g.lineWidth = 1.6;
        g.beginPath(); g.arc(sx, sy, rr * 0.62, 0, Math.PI * 2); g.stroke();
        g.fillStyle = "#bae6fd";
        for (let di = 0; di < 4; di++) {
          const da = (Math.PI * 0.5) * di + 0.4;
          const dd = rr * 0.85;
          g.fillRect(sx + Math.cos(da) * dd - 1.5, sy + Math.sin(da) * dd - 1.5 - prog * 8, 3, 3);
        }
      } else if (sf.kind === "hit_slash") {
        g.translate(sx, sy);
        g.rotate(sf.ang || 0);
        g.strokeStyle = sf.col || "#f8fafc";
        g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(-11, -7); g.lineTo(11, 7); g.moveTo(-11, 7); g.lineTo(11, -7); g.stroke();
      } else if (sf.kind === "hit_fire") {
        g.fillStyle = sf.col || "#f97316";
        g.beginPath(); g.arc(sx, sy, (sf.r || 20) * (0.45 + prog * 0.65), 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#fef08a";
        g.lineWidth = 2;
        g.stroke();
      } else {
        g.strokeStyle = sf.col || "#38bdf8";
        g.lineWidth = sf.kind === "garlic_wave" ? 2.6 : 2.2;
        g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.stroke();
      }
      g.restore();
    }

    // 10. Tiered Floating Damage Numbers (Overshoot Pop on Crits & Mechanics)
    g.textAlign = "center";
    for (const fl of floats) {
      const sx = toSX(fl.x), sy = toSY(fl.y);
      const tier = fl.tier ?? 0;
      const maxL = fl.maxLife || 0.55;
      const p = clamp(1 - fl.life / maxL, 0, 1);
      const alpha = clamp(fl.life * 2.2, 0, 1);
      let sc = 1;
      if (tier >= 1) {
        sc = p < 0.16 ? 0.8 + (p / 0.16) * ((fl.scale0 || 1.35) - 0.8) : Math.max(1, (fl.scale0 || 1.35) - (p - 0.16) * 0.65);
      }
      g.save();
      g.globalAlpha = alpha;
      g.translate(sx, sy);
      if (sc !== 1) g.scale(sc, sc);
      g.font = tier === 1 ? "bold 15px monospace" : tier === 2 ? "bold 13.5px sans-serif" : "bold 11.5px monospace";
      g.lineWidth = tier >= 1 ? 3 : 2;
      g.strokeStyle = "rgba(0, 0, 0, 0.9)";
      g.strokeText(fl.txt, 0, 0);
      g.fillStyle = fl.col;
      g.fillText(fl.txt, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1; g.textAlign = "left";

    // 11. Off-screen Edge Indicators
    const markers = [];
    for (const pk of pickups) {
      if (pk.kind === "chest") markers.push({ x: pk.x, y: pk.y, icon: "🎁", col: "#facc15" });
      else if (pk.kind === "seal_node") markers.push({ x: pk.x, y: pk.y, icon: "⚡", col: "#c084fc" });
    }
    for (const e of enemies) {
      if (e.isFinalAwakened) markers.push({ x: e.x, y: e.y, icon: "💀", col: "#dc2626" });
      else if (e.isEliteBoss) markers.push({ x: e.x, y: e.y, icon: "💀", col: "#f43f5e" });
      else if (e.boss && !e.isBossClone) markers.push({ x: e.x, y: e.y, icon: "👑", col: "#ef4444" });
    }
    if (isMp) {
      const ally = players[myIdx === 0 ? 1 : 0];
      if (ally && !ally.alive) markers.push({ x: ally.x, y: ally.y, icon: "🪦", col: "#4ade80" });
    }
    for (const mk of markers) {
      const sx = toSX(mk.x), sy = toSY(mk.y);
      if (sx < 14 || sx > W - 14 || sy < 50 || sy > H - 14) {
        const ix = clamp(sx, 22, W - 22), iy = clamp(sy, 58, H - 22);
        const ang = Math.atan2(sy - H / 2, sx - W / 2);
        const pulseR = (mk.icon === "🎁" || mk.icon === "⚡") ? 12 + Math.sin(simTime * 6) * 1.5 : 12;
        g.save();
        g.fillStyle = mk.col;
        g.beginPath(); g.arc(ix, iy, pulseR, 0, Math.PI * 2); g.fill();
        // Outward directional triangle chevron
        const tx = ix + Math.cos(ang) * (pulseR + 6);
        const ty = iy + Math.sin(ang) * (pulseR + 6);
        g.beginPath();
        g.moveTo(tx, ty);
        g.lineTo(ix + Math.cos(ang + 0.42) * (pulseR + 0.5), iy + Math.sin(ang + 0.42) * (pulseR + 0.5));
        g.lineTo(ix + Math.cos(ang - 0.42) * (pulseR + 0.5), iy + Math.sin(ang - 0.42) * (pulseR + 0.5));
        g.closePath();
        g.fill();
        g.font = "13px sans-serif"; g.textAlign = "center"; g.fillText(mk.icon, ix, iy + 5);
        g.restore();
      }
    }

    // 12. Cached Map Atmosphere Vignette + Low-HP Heartbeat & Hurt Edge Flash
    g.drawImage(getVsVignette(mDef.id, freezeTimer > 0), 0, 0);
    const viewP = players[myIdx] || players[0];
    if (viewP && viewP.alive && state === "play" && vsFeedbackPrefs.shakeMode !== "off") {
      const hpRatio = viewP.hp / Math.max(1, viewP.maxHp);
      const vScale = vsFeedbackPrefs.vfxDensity === "clean" ? 0.55 : 1;
      let redAlpha = 0;
      if (hpRatio <= 0.30) {
        const beatFreq = hpRatio <= 0.15 ? 11.5 : 6.5;
        const beat = 0.5 + 0.5 * Math.sin(simTime * beatFreq);
        redAlpha = 0.10 + (0.30 - hpRatio) * 0.45 + beat * 0.12;
      }
      if (playerHurtFlash > 0) {
        redAlpha = Math.max(redAlpha, (playerHurtFlash / 0.22) * 0.38);
      }
      if (redAlpha * vScale > 0.01) {
        const rGrad = g.createRadialGradient(W / 2, H / 2, H * 0.30, W / 2, H / 2, W * 0.68);
        rGrad.addColorStop(0, "rgba(220, 38, 38, 0)");
        rGrad.addColorStop(1, `rgba(220, 38, 38, ${Math.min(0.52, redAlpha * vScale).toFixed(3)})`);
        g.fillStyle = rGrad;
        g.fillRect(0, 0, W, H);
      }
    }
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
      e.preventDefault();
      if (chestAnimating && typeof skipChestSpinFn === "function") skipChestSpinFn();
      else modalLayer.querySelector("#vs-btn-chest-ok")?.click();
      return;
    }
    if ((e.key === "Escape" || e.key === "p" || e.key === "P") && (state === "play" || state === "pause")) {
      togglePause();
    }
  };
  const onKeyUp = (e) => { keys[e.code] = false; keys[e.key] = false; };
  const onBlur = () => { for (const k of Object.keys(keys)) delete keys[k]; stickActive = false; stickHint.hidden = true; };
  const onVisChangeAudio = () => {
    if (!vsAudioCtx || !vsAudioBus) return;
    const t = vsAudioCtx.currentTime;
    try {
      vsAudioBus.master.gain.cancelScheduledValues(t);
      vsAudioBus.master.gain.linearRampToValueAtTime(document.hidden ? 0.0001 : 1, t + 0.25);
    } catch (_e) {}
  };
  document.addEventListener("visibilitychange", onVisChangeAudio);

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
      simTime: Number(simTime.toFixed(2)), frame, level, xp, nextXp, kills, bossKills, endlessMode, runGold,
      enemyCount: enemies.length, bossCount: enemies.filter((e) => e.boss).length,
      epCount: enemyProjectiles.length, tgCount: bossTelegraphs.length,
      flaskCount: waterFlasks.length, flashCount: skillFlashes.length,
      pickupCount: pickups.length, zoneCount: holyZones.length, playerCount: players.length,
      projectiles: projectiles.slice(0, 12).map((pr) => ({ wId: pr.wId, vx: Math.round(pr.vx), vy: Math.round(pr.vy) })),
      me: players[myIdx] ? {
        x: Math.round(players[myIdx].x), y: Math.round(players[myIdx].y), fx: Number(players[myIdx].fx.toFixed(2)), hp: Math.round(players[myIdx].hp), maxHp: Math.round(players[myIdx].maxHp),
        lockTargetId: players[myIdx].lockTargetId ?? null,
        weapons: { ...players[myIdx].weapons }, passives: { ...players[myIdx].passives }, evos: { ...players[myIdx].evos },
        relics: { ...players[myIdx].relics }, limitBreak: { ...players[myIdx].limitBreak },
        buffs: { ...players[myIdx].buffs }, specials: { ...players[myIdx].specials },
        buffCapBonus: players[myIdx].buffCapBonus || 0, unlimitCount: players[myIdx].unlimitCount || 0
      } : null,
      ally: isMp && players[myIdx === 0 ? 1 : 0] ? {
        x: Math.round(players[myIdx === 0 ? 1 : 0].x), y: Math.round(players[myIdx === 0 ? 1 : 0].y), alive: players[myIdx === 0 ? 1 : 0].alive
      } : null
    }),
    getFeedbackStats: () => {
      const byTier = { 0: 0, 1: 0, 2: 0, 3: 0 };
      for (const fl of floats) {
        const t = fl.tier ?? 0;
        byTier[t] = (byTier[t] || 0) + 1;
      }
      const viewP = players[myIdx] || players[0];
      return {
        enemyGridCells: enemyGrid.size,
        floatsTotal: floats.length,
        floatsByTier: byTier,
        activeMagTrails: pickups.filter((pk) => pk.mag && pk.magPhase === 2).length,
        dashSkillCount,
        dashCd: viewP ? Number((viewP.dashCd || 0).toFixed(2)) : 0,
        playerHurtFlash: Number(playerHurtFlash.toFixed(2)),
        xpFlashTimer: Number(xpFlashTimer.toFixed(2)),
        hitSlowTimer: Number(hitSlowTimer.toFixed(3)),
        hasHeroTintAtlas: Object.keys(VS_ATLAS.tint).length,
        chestAnimating,
        activeVoices: vsActiveVoices,
        prefs: { ...vsFeedbackPrefs },
        sigChipText: sigChipEl.textContent
      };
    },
    getAnimStats: () => ({
      heroAnimCount: Object.keys(VS_ATLAS.heroAnim).length,
      antonioWalkFrames: VS_ATLAS.heroAnim.antonio?.walk?.length || 0,
      fxSheetKeys: Object.keys(VS_ATLAS.fxSheets),
      fxSheetFramesEach: VS_ATLAS.fxSheets.whip_boom?.length || 0,
      activeAnimatedFlashes: skillFlashes.length + slashedFx.length,
      eliteIntroVisible: !eliteIntroEl.hidden,
      eliteIntroText: eliteIntroEl.textContent.trim(),
      eliteSpawningCount: enemies.filter((e) => e.isEliteBoss && e.spawnAnim > 0).length
    }),
    getBalanceReport: () => {
      const me = players[myIdx] || players[0];
      const st = me ? getPlayerStats(me) : null;
      const eco = getSpawnEcoModifiers();
      const boss = enemies.find((e) => e.boss);
      return {
        level,
        stats: st ? {
          might: Number(st.might.toFixed(3)),
          cooldownMult: Number(st.cooldownMult.toFixed(3)),
          area: Number(st.area.toFixed(3)),
          amount: st.amount,
          critChance: Number(st.critChance.toFixed(3)),
          caps: st.caps,
          capped: st.capped
        } : null,
        spawnEco: {
          spawnRateMult: Number(eco.spawnRateMult.toFixed(2)),
          hpMult: Number(eco.hpMult.toFixed(2)),
          spdMult: Number(eco.spdMult.toFixed(2)),
          dmgMult: Number(eco.dmgMult.toFixed(2)),
          bossCdMult: Number(eco.bossCdMult.toFixed(2)),
          bossRageThreshold: eco.bossRageThreshold,
          enemyCapBonus: eco.enemyCapBonus,
          summaryTags: eco.summaryTags
        },
        buffCaps: me ? Object.fromEntries(Object.keys(PLAYER_BUFFS).map((id) => [id, { lv: me.buffs?.[id] || 0, cap: getBuffCap(me, id) }])) : null,
        bossStatus: boss ? {
          id: boss.t, hp: Math.round(boss.hp), mhp: Math.round(boss.mhp),
          spawnAnim: Number(boss.spawnAnim.toFixed(2)), burstDmg: Math.round(boss.burstDmg || 0),
          isEliteBoss: !!boss.isEliteBoss, eliteTrait: boss.eliteTrait || null,
          isFinalAwakened: !!boss.isFinalAwakened, finalPhase: boss.finalPhase || 0,
          invulnTimer: Number((boss.invulnTimer || 0).toFixed(2)),
          isProgressBoss: !!boss.isProgressBoss, sealProgress: Number((boss.sealProgress || 0).toFixed(1)),
          aegisHp: Math.round(boss.aegisHp || 0), stunTimer: Number((boss.stunTimer || 0).toFixed(2)),
          surgeTimer: Number((boss.surgeTimer || 0).toFixed(2)),
          gravTimer: Number((boss.gravTimer || 0).toFixed(2)),
          bossBarName: bossNameEl.textContent, bossBarVal: bossHpTxtEl.textContent
        } : null,
        mapId: chosenMapId,
        eliteTraitPool: ELITE_BOSS_TRAITS.map((t) => t.id),
        normalBossKills, eliteBossKills, pendingEliteBossTimer: Number(pendingEliteBossTimer.toFixed(2)),
        sealNodeCount: pickups.filter((pk) => pk.kind === "seal_node").length,
        levelChoices: activeLevelState?.choicesBySlot?.[myIdx] || []
      };
    },
    spawnFinalBoss: (dist = 220) => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        spawnEnemyNear(8, 0, dist, true, 1);
        updateHud();
        return true;
      }
      return false;
    },
    setFinalBossPhase: (phase = 2) => {
      if (state !== "play" || (isMp && myIdx !== 0)) return false;
      const fb = enemies.find((e) => e.isFinalAwakened);
      if (!fb) return false;
      fb.spawnAnim = 0;
      const target = players[myIdx] || players[0];
      const mDef = currentMapDef();
      if (phase === 2) {
        fb.hp = Math.min(fb.hp, Math.round(fb.mhp * 0.45));
        fb.finalPhase = 2;
        activateBossPhaseInvuln(fb, target, mDef, 2.3, 8.5, "🛡️⚠️【最终Boss二阶段觉醒】猩红死神开启虚空相位（周期短暂无敌）！");
      } else if (phase >= 3) {
        triggerFinalBossPhase3(fb);
      }
      updateHud();
      return true;
    },
    forceLevelUp: (mode = "auto") => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        xp = 0; nextXp = Math.round(nextXp * 1.38 + 8);
        triggerLevelUpHost(mode);
      }
    },
    spawnTestChest: (count = 5, chestTier = 1) => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        const me = players[0];
        me.weapons.whip = 5; me.passives.hollow_heart = 1;
        triggerChestHost(0, count, chestTier);
      }
    },
    spawnBoss: (typeIdx = 12, hpMult = 1, angle = 0, dist = 210) => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        const def = ENEMY_TYPES[typeIdx] || ENEMY_TYPES[6];
        spawnEnemyNear(typeIdx, angle, dist, true, hpMult);
        showWaveBanner(`👑 [${CHEST_TIERS[def.bossTier || 1]?.tag}] 首领「${def.name}」降临战场！`);
        updateHud();
      }
    },
    spawnEliteBoss: (traitId = null, dist = 230) => {
      if (state === "play" && (!isMp || myIdx === 0)) {
        spawnEliteBoss(traitId, dist);
        return true;
      }
      return false;
    },
    simulateNormalBossKills: (count = 2) => {
      if (state !== "play" || (isMp && myIdx !== 0)) return false;
      const p = players[myIdx] || players[0];
      for (let i = 0; i < count; i++) {
        spawnEnemyNear(6, 0, 260, true, 1);
        const b = enemies.pop();
        if (b) killEnemy(b, p, "whip");
      }
      updateHud();
      return { normalBossKills, pendingEliteBossTimer };
    },
    triggerBossSkill: (skillType = "snipe") => {
      if (state !== "play" || (isMp && myIdx !== 0)) return false;
      let boss = enemies.find((e) => e.boss);
      if (!boss) {
        spawnEnemyNear(12, 0, 210, true, 1);
        boss = enemies.find((e) => e.boss);
      }
      if (!boss) return false;
      boss.spawnAnim = 0;
      boss.dashTimer = 0;
      const p = players[myIdx] || players[0];
      return startBossSkillTelegraph(boss, skillType, p);
    },
    giveTestKit: (wList = ["whip", "wand", "knife", "garlic", "bible", "lightning", "axe", "cross", "water", "firewand"], evo = false) => {
      const me = players[myIdx] || players[0];
      if (!me) return;
      for (const w of wList) {
        if (!WEAPONS[w]) continue;
        me.weapons[w] = 5;
        if (me.damageDone[w] === undefined) me.damageDone[w] = 0;
        if (evo) me.evos[w] = true;
      }
      updateHud();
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
        kills = p.k || 0; bossKills = p.bk ?? bossKills; runGold = p.g || 0; comboKills = p.ck || 0;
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
            pl.relics = decodeInvMap(arr[12]); pl.limitBreak = decodeInvMap(arr[13]);
            if (arr[14] !== undefined) pl.buffs = decodeInvMap(arr[14]);
            if (arr[15] !== undefined) pl.specials = decodeInvMap(arr[15]);
            if (arr[16] !== undefined) pl.buffCapBonus = Number(arr[16]) || 0;
            if (arr[17] !== undefined) pl.singleBuffCapBonus = decodeInvMap(arr[17]);
            if (arr[18] !== undefined) pl.unlimitCount = Number(arr[18]) || 0;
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
              r: (ENEMY_TYPES[arr[1]]?.r || 10) * (arr[6] && !ENEMY_TYPES[arr[1]]?.boss ? 1.4 : 1) + (arr[10] ? 3 : 0),
              hp, mhp: arr[5], elite: !!arr[6], boss: !!ENEMY_TYPES[arr[1]]?.boss,
              bossTier: ENEMY_TYPES[arr[1]]?.bossTier || 0,
              flash: arr[7] ? 0.08 : 0, hitSquash: arr[7] ? 0.12 : 0,
              enraged: !!arr[8], windup: arr[9] ? 0.1 : 0,
              isEliteBoss: !!arr[10],
              invulnTimer: Number(arr[11]) || 0,
              isProgressBoss: !!arr[12],
              sealProgress: Number(arr[13]) || 0,
              aegisHp: Number(arr[14]) || 0,
              aegisMax: Number(arr[14]) ? Math.round(arr[5] * 0.22) : 0,
              isBossClone: !!arr[15],
              eliteTrait: arr[16] || "",
              surgeTimer: arr[17] ? 0.2 : 0,
              finalPhase: Number(arr[18]) || 0,
              isFinalAwakened: !!arr[19]
            };
          });
          prevEnemyHpMap = nextMap;
        }
        if (Array.isArray(p.pk)) pickups = p.pk.map((a) => ({ kind: PICKUP_KINDS[a[0]] || "gem_b", x: a[1], y: a[2], val: a[3] }));
        if (Array.isArray(p.pr)) projectiles = p.pr.map((a) => ({ kind: a[0], x: a[1], y: a[2], vx: a[3], vy: a[4], r: a[5] }));
        if (Array.isArray(p.ep)) enemyProjectiles = p.ep.map((a) => ({ x: a[0], y: a[1], vx: a[2], vy: a[3], r: a[4], col: a[5] || "#ef4444", isSnipe: !!a[6] }));
        if (Array.isArray(p.tg)) bossTelegraphs = p.tg.map((a) => ({ kind: a[0], x: a[1], y: a[2], r: a[3], tx: a[4], ty: a[5], col: a[6], life: a[7], maxLife: a[8], ang: a[9] || 0, spread: a[10] || 0 }));
        if (Array.isArray(p.hz)) holyZones = p.hz.map((a) => ({ x: a[0], y: a[1], r: a[2], evo: !!a[3] }));
        if (Array.isArray(p.bz)) braziers = p.bz.map((a, idx) => ({ id: `rb_${idx}`, x: a[0], y: a[1] }));
        if (Array.isArray(p.fx)) {
          for (const fxItem of p.fx) {
            if (fxItem[0] === 0) slashedFx.push({ x: fxItem[1], y: fxItem[2], w: fxItem[3], h: fxItem[4], evo: !!fxItem[5], sign: fxItem[6] || 1, ang: fxItem[7], ox: fxItem[8], oy: fxItem[9], seed: (fxItem[1] + fxItem[2]) * 0.05, life: 0.30, maxLife: 0.30 });
            else if (fxItem[0] === 1) lightningFx.push({ x: fxItem[1], y: fxItem[2], r: fxItem[3], evo: !!fxItem[4], seed: fxItem[1], life: 0.30, maxLife: 0.30 });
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
      document.removeEventListener("visibilitychange", onVisChangeAudio);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      delete window.__vampireDebug;
    }
  };
}

function mountVampireVs(container, ctx) {
  if (ctx?.isMultiplayer?.()) {
    return mountVampireVsClassic(container, ctx);
  }
  let activeSub = null;
  let destroyed = false;

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.width = "100%";
  wrap.style.gap = "8px";

  const tipBar = document.createElement("div");
  tipBar.style.display = "flex";
  tipBar.style.alignItems = "center";
  tipBar.style.justifyContent = "space-between";
  tipBar.style.flexWrap = "wrap";
  tipBar.style.gap = "8px";
  tipBar.style.fontSize = "12px";
  tipBar.style.color = "#d1d5db";
  tipBar.innerHTML = `
    <div>
      <b style="color:#fb7185">🦀 暗夜幸存者 · Rust + Bevy 0.15.3 WebAssembly 新版</b>
      <span style="color:#9ca3af;margin-left:6px">9 帧角色姿态 · 6 帧技能特效 · 18 首领 + 精英传送门 · 独立 WebAudio 混音</span>
    </div>
    <div style="display:flex;gap:6px;align-items:center">
      <button type="button" id="vs-bevy-reset" style="background:#1f162a;color:#f3f4f6;border:1px solid rgba(244,63,94,.45);border-radius:6px;padding:3px 9px;cursor:pointer;font-size:11.5px">🔄 重启引擎</button>
      <button type="button" id="vs-switch-classic" style="background:#182032;color:#93c5fd;border:1px solid rgba(59,130,246,.4);border-radius:6px;padding:3px 9px;cursor:pointer;font-size:11.5px">👥 切回 2P 联机经典版</button>
    </div>
  `;

  const iframe = document.createElement("iframe");
  iframe.id = "vampire-runner-frame";
  iframe.allow = "fullscreen; autoplay";
  iframe.style.width = "min(1120px, 100%)";
  iframe.style.height = "680px";
  iframe.style.border = "1px solid rgba(244, 63, 94, 0.45)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#07050c";
  iframe.src = "./vampire-runner.html?v=1.0";
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  const onMsg = (ev) => {
    if (destroyed) return;
    let score = null;
    if (typeof ev.data === "string" && ev.data.startsWith("VS_BEVY_SCORE:")) {
      score = Number(ev.data.split(":")[1]) || 0;
    } else if (ev.data && typeof ev.data === "object" && ev.data.type === "vs_bevy_score") {
      score = Number(ev.data.score) || 0;
    }
    if (score !== null && score > 0) {
      ctx?.onScore?.(score, "vampire_vs");
    }
  };
  window.addEventListener("message", onMsg);

  wrap.append(tipBar, iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx?.setHint?.("WASD/方向键移动 · Space 专属冲刺 · 1/2/3 升级选卡 · R 重抽 · Esc 暂停 · 点击画面解锁 WebAudio 音效");
  ctx?.setStatus?.("Rust + Bevy 0.15.3 WebAssembly 新版重制");

  tipBar.querySelector("#vs-bevy-reset")?.addEventListener("click", () => {
    iframe.src = `./vampire-runner.html?v=1.0&t=${Date.now()}`;
  });
  tipBar.querySelector("#vs-switch-classic")?.addEventListener("click", () => {
    window.removeEventListener("message", onMsg);
    iframe.src = "about:blank";
    activeSub = mountVampireVsClassic(container, ctx);
  });

  return {
    onNetMessage(pkt, fromId) {
      if (activeSub?.onNetMessage) activeSub.onNetMessage(pkt, fromId);
    },
    reset() {
      if (activeSub?.reset) activeSub.reset();
      else iframe.src = `./vampire-runner.html?v=1.0&t=${Date.now()}`;
    },
    destroy() {
      destroyed = true;
      window.removeEventListener("message", onMsg);
      if (activeSub?.destroy) {
        activeSub.destroy();
      } else {
        iframe.src = "about:blank";
        wrap.remove();
      }
    }
  };
}

export const VAMPIRE_GAMES = {
  vampire_vs: mountVampireVs
};
