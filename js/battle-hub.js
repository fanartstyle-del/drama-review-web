import {
  clearBattleUnlock,
  isBattleUnlocked,
  markBattleUnlocked,
  verifyBattlePass
} from "./battle-auth.js?v=8.9";
import { sfx } from "./battle-sfx.js?v=12.5";
import { createBattleNet } from "./battle-net.js?v=12.1";
import { SOLO_GAMES } from "./games-solo.js?v=12.5";
import { MP_GAMES } from "./games-mp.js?v=12.2";
import { GAMES_3D } from "./games-3d.js?v=8.9";
import { GAMES_PIXEL } from "./games-pixel.js?v=8.9";
import { GAMES_DOOM } from "./games-doom.js?v=11.1";
import { VAMPIRE_GAMES } from "./games-vampire.js?v=12.8";
import { OPENTTD_GAMES } from "./games-openttd.js?v=8.9";
import { QUAKE_GAMES } from "./games-quake.js?v=10.2";
import { GITHUB_TOP10_GAMES } from "./games-github.js?v=11.1";
import { createBattleLeaderboard } from "./battle-leaderboard.js?v=12.9";

const AUTO_SCORE_GAMES = new Set([
  "vampire_vs", "doom1_px", "doom2_px",
  "tunnel3d", "stack3d", "racer3d", "voxel3d",
  "snake", "gomoku", "pong", "connect4", "reflex",
  "dino_px", "invaders_px", "breakout_px", "tank_px", "survivor_px",
  "suika", "g2048", "minesweeper", "flappy"
]);

const BEST_KEY_PREFIX = "drama_battle_best_v1_";
const PROFILE_KEY = "drama_battle_player_profile_v12";

function loadPlayerProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (raw && raw.nick) {
      return {
        nick: String(raw.nick).trim().slice(0, 16) || "玩家",
        avatar: String(raw.avatar || "⚡").slice(0, 6) || "⚡"
      };
    }
  } catch (_e) {}
  const fallback = {
    nick: `玩家${Math.floor(1000 + Math.random() * 9000)}`,
    avatar: "⚡"
  };
  savePlayerProfile(fallback);
  return fallback;
}

function savePlayerProfile(profile) {
  const next = {
    nick: String(profile?.nick || "").trim().slice(0, 16) || `玩家${Math.floor(1000 + Math.random() * 9000)}`,
    avatar: String(profile?.avatar || "⚡").slice(0, 6) || "⚡"
  };
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch (_e) {}
  return next;
}

const GAMES_CATALOG = [
  // 像素经典 毁灭战士 1 & 2 与 吸血鬼幸存者（置顶展示）
  { id: "doom1_px", name: "毁灭战士 1 · 1993 中文版", icon: "🔫", engine: "pixel", cats: ["3d", "pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "doom crispy wad jump 跳跃", desc: "经典 1993 怀旧射击全中文战备台 + 底部状态栏汉化！支持雷神式空格跳跃、全视角、磁吸锁敌，以及 2 人真同图合作/死斗联机！" },
  { id: "doom2_px", name: "毁灭战士 2 · 32关中文版", icon: "🔥", engine: "pixel", cats: ["3d", "pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "doom2 freedoom wad jump 跳跃", desc: "全 32 关中文选关直通 + 状态栏中文覆盖！支持雷神式空格跳跃、2 人同图合作 / 死斗联机、全方位自由视角与磁吸准星！" },
  { id: "vampire_vs", name: "吸血鬼幸存者 · Bevy WASM 新版", icon: "🦇", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "vampire survivors bevy rust wasm", desc: "全新 Rust + Bevy 0.15.3 WebGL2/WASM 重制版！6英雄9帧姿态/6帧特效/10超武/18首领/精英传送门/独立PCM混音，同时保留2P联机模式切换！" },
  { id: "openttd_hd", name: "运输大亨豪华版 · 汉化高清版", icon: "🚂", engine: "pixel", cats: ["pixel", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "openttd transport tycoon deluxe 运输大亨 模拟经营 铁路 高清 汉化", desc: "经典开源模拟经营神作 OpenTTD 网页原生版！内置官方简体中文 + 文泉驿高清矢量中文字体 + OpenGFX2 重制高清图形 + 150% HiDPI 高清界面缩放与原版爵士配乐，支持本地永久存档！" },
  { id: "librequake", name: "雷神之锤 1 · LibreQuake 完整3D版", icon: "🪓", engine: "3d", cats: ["3d", "solo"], mp: false, maxPlayers: 1, keywords: "quake librequake fteqw fps 3d 雷神之锤 射击 半条命前身 开源", desc: "半条命 GoldSrc 引擎亲生前身！基于 FTEQW WebGL 引擎 + 100% 开源 LibreQuake 完整资产包，内置全套高清贴图、8 大武器、3D 怪物、动态光影与 10 张完整战役关卡，点开即玩！" },
  // GitHub 开源热度 Top 10 精选（已去重 & 简体中文汉化）
  { id: "gh_adarkroom", name: "小黑屋 · 文字生存冒险", icon: "🕯️", githubStars: "8.4k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "a dark room adarkroom 小黑屋 文字 生存 冒险 github", desc: "GitHub 8.4k Star 传奇神作！从点燃一根微弱火柴开始，收集木柴、建立村庄、探索荒野直到打造星际飞船，官方简体中文全剧情完整离线版！" },
  { id: "gh_flexboxfroggy", name: "青蛙过河 · CSS 布局解谜", icon: "🐸", githubStars: "7.4k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "flexbox froggy css 解谜 编程 青蛙过河 github", desc: "GitHub 7.4k Star 最火前端编程解谜！用一行行 Flexbox 代码帮小青蛙跳回各自颜色的荷叶，24 个趣味关卡，已默认启用简体中文！" },
  { id: "gh_serversurvival", name: "服务器生存战 · 云架构塔防", icon: "🖥️", githubStars: "6.5k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "server survival cloud 云架构 塔防 服务器生存战 github", desc: "GitHub 6.5k Star 硬核云架构塔防！搭建 WAF、负载均衡、Redis 缓存与集群节点，扛住真实流量洪峰与 DDoS 攻击，内置简体中文全战役！" },
  { id: "gh_trust", name: "信任的进化 · 博弈论互动", icon: "🤝", githubStars: "6.4k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "evolution of trust ncase 信任的进化 博弈论 囚徒困境 github", desc: "GitHub 6.4k Star 高分神作！通过「合作/欺骗」的互动实验揭示囚徒困境与重复博弈背后的心理学，内置官方简体中文全剧情与音效！" },
  { id: "gh_untrusted", name: "代码逃生 · 黑客地牢", icon: "💻", engine: "pixel", githubStars: "4.7k", cats: ["github", "pixel", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "untrusted 代码逃生 黑客 地牢 javascript roguelike github", desc: "GitHub 4.7k Star 烧脑黑客Roguelike！主角 @ 被困在迷宫中，必须直接改写关卡 JavaScript 源码修改地图/激光/规则才能逃生（UI已汉化）！" },
  { id: "gh_sandspiel", name: "落沙创世 · 物理化学沙盒", icon: "⏳", engine: "pixel", githubStars: "3.2k", cats: ["github", "pixel", "solo"], mp: false, maxPlayers: 1, keywords: "sandspiel 落沙 物理沙盒 化学 元素 wasm github", desc: "GitHub 3.2k Star Rust+WASM 粒子沙盒！20 种元素自由碰撞交互（沙/水/火/岩浆/炸药/强酸/植物/病毒/白蚁），已做离线与全元素汉化！" },
  { id: "gh_hextris", name: "六边形消除 · 极速街机", icon: "🛑", githubStars: "2.5k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "hextris 六边形消除 俄罗斯方块 街机 github", desc: "GitHub 2.5k Star 极速六边形消除！按方向键旋转中心六边形接住六面彩块，三连同色即消，连击倍率极高，已全部汉化去广告！" },
  { id: "gh_yulegeyu", name: "鱼了个鱼 · 开源羊了个羊", icon: "🐟", githubStars: "1.8k", cats: ["github", "solo", "puzzle"], mp: false, maxPlayers: 1, keywords: "yulegeyu 鱼了个鱼 羊了个羊 三消 消除 github", desc: "GitHub 1.8k Star 纯前端开源堆叠三消！支持 4 档难度、多种预设主题与辅助道具，原汁原味简体中文开箱即玩！" },
  { id: "gh_hexgl", name: "HexGL · 3D 反重力飞船", icon: "🛸", engine: "3d", githubStars: "1.8k", cats: ["github", "3d", "solo"], mp: false, maxPlayers: 1, keywords: "hexgl 3d webgl 赛车 反重力 飞船 竞速 github", desc: "GitHub 1.8k Star 经典 WebGL 3D 反重力极速飞船竞速！霓虹未来赛道 + 加速带 + 高画质光影，菜单与操控界面已全部汉化！" },
  { id: "gh_pacman", name: "经典吃豆人 · Pac-Man", icon: "🟡", engine: "pixel", githubStars: "1.6k", cats: ["github", "pixel", "solo"], mp: false, maxPlayers: 1, keywords: "pacman 吃豆人 街机 迷宫 像素 github", desc: "GitHub 1.6k Star 高分移植吃豆人！多关卡迷宫 + 4 只智能协同追击幽灵算法 + 吃大力丸反杀，纯粹简体中文离线畅玩！" },
  // 真 3D 立体游戏
  { id: "tunnel3d", name: "3D 赛博极速隧道", icon: "🚀", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "3D 透视旋转光环隧道极速穿行，收集蓝色晶体并刷新跨网极速记录！" },
  { id: "stack3d", name: "3D 立体叠叠乐", icon: "🏗️", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "等轴测 3D 三面受光彩虹高塔，精准落块触发完美扩宽连击与高度对决！" },
  { id: "racer3d", name: "3D 复古霓虹赛车", icon: "🏎️", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "outrun racing", desc: "经典街机伪 3D 弯道竞速，按 Shift 氮气冲刺飙到 320 公里/时，闪避霓虹车流！" },
  { id: "voxel3d", name: "3D 霓虹斜坡滚球", icon: "🧊", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "透视网格 3D 斜坡极速滚球跑酷，腾空跳跃跨过红柱与绿加速板！" },
  // 5 复古像素热门游戏
  { id: "dino_px", name: "像素恐龙狂奔 加强版", icon: "🦖", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "dino pro", desc: "经典 8 位像素恐龙支持二段跳与下蹲躲翼龙，昼夜交替极速狂奔对决！" },
  { id: "invaders_px", name: "像素太空侵略者", icon: "👾", engine: "pixel", cats: ["pixel", "solo"], mp: false, maxPlayers: 2, desc: "经典点阵外星舰队 + 可打穿掩体 + 三向散弹道具与红色飞碟！" },
  { id: "breakout_px", name: "像素炫彩打砖块", icon: "🧱", engine: "pixel", cats: ["pixel", "solo"], mp: false, maxPlayers: 2, desc: "像素砖墙闯关，随机掉落宽板、多球分裂、穿甲火球三大神装！" },
  { id: "tank_px", name: "像素坦克大战 1990", icon: "🚜", engine: "pixel", cats: ["pixel", "mp"], mp: true, maxPlayers: 2, desc: "致敬经典红砖钢板守老鹰基地战场，支持跨网与点对点双人协同开炮！" },
  { id: "survivor_px", name: "像素肉鸽割草", icon: "⚔️", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, desc: "爆爽像素幸存者！自动放飞刀+环绕光刃+落雷，升级三选一割草无双！" },
  // 10 款经典单人/联机游戏
  { id: "suika", name: "合成大西瓜", icon: "🍉", cats: ["solo"], mp: false, maxPlayers: 2, desc: "Q弹水晶果冻质感，支持点击单投或鼠标长按连续投放合成大西瓜，极度解压！" },
  { id: "g2048", name: "2048 经典滑动", icon: "🔢", cats: ["solo", "puzzle"], mp: false, maxPlayers: 2, desc: "滑动方块加倍合成 2048，支持手势触屏与单步撤销。" },
  { id: "minesweeper", name: "经典扫雷 加强版", icon: "💣", cats: ["solo", "puzzle"], mp: false, maxPlayers: 2, keywords: "pro minesweeper", desc: "初/中/高级棋盘切换，首击安全区+插旗模式+快捷扫周围。" },
  { id: "flappy", name: "像素飞鸟冲刺", icon: "🐦", cats: ["solo", "mp"], mp: true, maxPlayers: 2, desc: "极简霓虹飞鸟穿管挑战，支持虚拟局域网玩家同场计分对决！" },
  { id: "tetris", name: "俄罗斯方块对战", icon: "🧱", cats: ["solo", "mp", "puzzle"], mp: true, maxPlayers: 2, keywords: "tetris", desc: "原版方块 + 消除/连击/得分动效 + 双击空格速降 + 服务器排行榜，联机消 2 行以上直接送垃圾行！" },
  { id: "snake", name: "贪吃蛇大作战", icon: "🐍", cats: ["mp"], mp: true, maxPlayers: 2, desc: "吃黄金果加速冲刺，可离线对抗智能电脑蛇，或联机双蛇抢食对决！" },
  { id: "gomoku", name: "五子棋对决", icon: "⚫", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "15×15 经典木纹棋盘，内置攻防评分智能AI，也可跨网双人联机对弈。" },
  { id: "pong", name: "霓虹光速弹球", icon: "🏓", cats: ["mp"], mp: true, maxPlayers: 2, desc: "三档智能守门 + 实时双拍光速对轰，7 分定胜负！" },
  { id: "connect4", name: "超级四子棋", icon: "🔴", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7×6 立体重力四连棋，搭载高算力棋手策略算法与双人联机。" },
  { id: "reflex", name: "极速反应抢点", icon: "🎯", cats: ["mp"], mp: true, maxPlayers: 2, desc: "10s(50靶) / 30s(100靶) / 60s(200靶) 三档限时抢点，命中即 +100 分，同屏三靶瞬补手速对决！" }
];

const GAME_ROLE_TIPS = {
  doom1_px: "全神贯注清理火星恶魔潮 · 实时比拼击杀与通关积分！",
  doom2_px: "双管超级霰弹已上膛！全速推进地狱关卡挑战首领！",
  vampire_vs: "双人真同图合作割草！共享经验条升级，倒地后靠近队友墓碑可原地救援复活！",
  snake: "房主操控左侧🔵蓝蛇 · 好友操控右侧🔴红蛇，抢吃黄金果！",
  gomoku: "房主执⚫黑子先手 · 好友执⚪白子后手，五连即胜！",
  pong: "房主守左侧🔵蓝拍 · 好友守右侧🔴红拍，7分决胜！",
  connect4: "房主执🔴红棋先投 · 好友执🟡黄棋后投，四连取胜！",
  reflex: "三档限时抢点：10s(50靶) / 30s(100靶) / 60s(200靶)，每点中 1 靶 +100 分！",
  flappy: "同种子管道竞速 · 画面内可见对手粉色幽灵鸟实时位置！",
  tetris: "实时窥屏对手棋盘 · 一次消 2 行以上直接给对方送垃圾行！",
  tank_px: "双人协同守基地：房主💛黄坦 + 好友💙蓝坦，共同迎战敌军！"
};

function getBestScore(gameId) {
  try {
    return parseInt(localStorage.getItem(BEST_KEY_PREFIX + gameId) || "0", 10) || 0;
  } catch (_e) {
    return 0;
  }
}

function setBestScore(gameId, score) {
  const prev = getBestScore(gameId);
  if (score > prev) {
    try { localStorage.setItem(BEST_KEY_PREFIX + gameId, String(score)); } catch (_e) {}
    return score;
  }
  return prev;
}

function escHtml(s) {
  return String(s || "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch]));
}

function gameLabel(gid) {
  const g = GAMES_CATALOG.find((x) => x.id === gid);
  return g ? `${g.icon} ${g.name}` : gid;
}

let net = null;
let activeCat = "all";
let currentGameId = "";
let activeInstance = null;
let netStarted = false;
let isMatchCountdown = false;
let warmupBypassWait = false;
let countdownTimers = [];
let pkState = { meScore: 0, meOver: false, oppScore: 0, oppOver: false, oppStatus: "" };
let lastPkSentAt = 0;
let lastPkSentScore = -1;
let lastPkSentOver = false;

// Screen DOM
const lockScreenEl = document.getElementById("battle-lock-screen");
const lockInputEl = document.getElementById("lock-pass-input");
const lockErrEl = document.getElementById("lock-pass-error");

const battleAppEl = document.getElementById("battle-app");
const netPillEl = document.getElementById("battle-net-pill");
const onlineCountEl = document.getElementById("battle-online-count");

const lobbyViewEl = document.getElementById("battle-lobby-view");
const stageViewEl = document.getElementById("battle-stage-view");
const btnLobbyBackEl = document.getElementById("btn-lobby-back");
const gameGridEl = document.getElementById("battle-game-grid");
const lobbyRoomCodeInputEl = document.getElementById("lobby-room-code-input");

const stageTitleEl = document.getElementById("stage-game-title");
const stageStatusEl = document.getElementById("stage-status-pill");
const stageBestEl = document.getElementById("stage-best-pill");
const stageHintEl = document.getElementById("stage-hint-bar");
const gameMountEl = document.getElementById("battle-game-mount");

const stageVsBarEl = document.getElementById("stage-vs-bar");
const vsMeAvatarEl = document.getElementById("vs-me-avatar");
const vsMeNameEl = document.getElementById("vs-me-name");
const vsMeRoleEl = document.getElementById("vs-me-role");
const vsMeScoreEl = document.getElementById("vs-me-score");
const vsMeStateEl = document.getElementById("vs-me-state");
const vsOppAvatarEl = document.getElementById("vs-opp-avatar");
const vsOppNameEl = document.getElementById("vs-opp-name");
const vsOppRoleEl = document.getElementById("vs-opp-role");
const vsOppScoreEl = document.getElementById("vs-opp-score");
const vsOppStateEl = document.getElementById("vs-opp-state");
const vsBarMeEl = document.getElementById("vs-bar-me");
const vsBarOppEl = document.getElementById("vs-bar-opp");

const waitingOverlayEl = document.getElementById("stage-waiting-overlay");
const waitRoomCodeEl = document.getElementById("wait-room-code");
const waitTitleEl = document.getElementById("wait-title");
const waitSlotHostEl = document.getElementById("wait-slot-host");
const waitSlotGuestEl = document.getElementById("wait-slot-guest");
const waitRoleTipEl = document.getElementById("wait-role-tip");
const btnOverlayStartEl = document.getElementById("btn-overlay-start");
const btnOverlayCopyEl = document.getElementById("btn-overlay-copy");
const btnOverlayWarmupEl = document.getElementById("btn-overlay-warmup");

const countdownOverlayEl = document.getElementById("stage-countdown-overlay");
const cdMatchupEl = document.getElementById("cd-matchup");
const cdNumberEl = document.getElementById("cd-number");
const cdRoleTipEl = document.getElementById("cd-role-tip");

const mpModeTagEl = document.getElementById("mp-mode-tag");
const mpRoomControlsEl = document.getElementById("mp-room-controls");
const mpRoomBoxEl = document.getElementById("mp-room-box");
const mpRoomCodeEl = document.getElementById("mp-room-code");
const mpRoomStatusEl = document.getElementById("mp-room-status");
const mpRoomPlayersEl = document.getElementById("mp-room-players");
const btnMpStartEl = document.getElementById("btn-mp-start");

const settingsModalEl = document.getElementById("battle-settings-modal");
const setNickEl = document.getElementById("set-nick-input");
const setAvatarEl = document.getElementById("set-avatar-select");
const setSfxEl = document.getElementById("set-sfx-toggle");
const toastEl = document.getElementById("battle-toast");
const mpRoomCardEl = document.getElementById("mp-room-card");
const leaderboardCtrl = createBattleLeaderboard({
  cardEl: document.getElementById("battle-leaderboard-card"),
  titleEl: document.getElementById("battle-lb-title"),
  srcEl: document.getElementById("battle-lb-src"),
  meBestEl: document.getElementById("battle-lb-me-best"),
  mePosEl: document.getElementById("battle-lb-me-pos"),
  listEl: document.getElementById("battle-lb-list"),
  footEl: document.getElementById("battle-lb-foot"),
  refreshBtnEl: document.getElementById("btn-battle-lb-refresh"),
  manualRowEl: document.getElementById("battle-lb-manual-row"),
  manualInputEl: document.getElementById("battle-lb-manual-input"),
  manualBtnEl: document.getElementById("btn-battle-lb-submit"),
  getProfile: () => loadPlayerProfile(),
  getNet: () => net,
  onStatusToast: (msg) => showToast(msg)
});

let toastTimer = null;
function showToast(text) {
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

async function copyRoomCodeNow(rawCode) {
  const code = String(rawCode || mpRoomCodeEl?.textContent || "").trim();
  if (!code || code === "----") return;
  try {
    await navigator.clipboard?.writeText(code);
    showToast(`📋 已复制房间码 ${code}，发给好友即可加入联机`);
  } catch (_e) {
    showToast(`📌 当前房间码：${code}`);
  }
}

function getMyRoleIndex(room = net?.getRoom()) {
  const me = net?.getMe();
  if (!room || !me) return 0;
  if (room.hostId === me.id) return 0;
  const idx = (room.players || []).findIndex((p) => p.id === me.id);
  return idx > 0 ? idx : 1;
}

function isMatchPaused() {
  if (isMatchCountdown) return true;
  if (waitingOverlayEl && !waitingOverlayEl.hidden) return true;
  return false;
}

function resetPkCounters() {
  pkState = { meScore: 0, meOver: false, oppScore: 0, oppOver: false, oppStatus: "" };
  lastPkSentAt = 0;
  lastPkSentScore = -1;
  lastPkSentOver = false;
  renderVsBar();
}

function renderVsBar() {
  if (!stageVsBarEl) return;
  const room = net?.getRoom();
  const me = net?.getMe();
  if (!room || !currentGameId || room.gameId !== currentGameId) {
    stageVsBarEl.hidden = true;
    return;
  }
  stageVsBarEl.hidden = false;
  const myIdx = getMyRoleIndex(room);
  const myP = (room.players || []).find((p) => me && p.id === me.id) || me || { nick: "我方", avatar: "⚡" };
  const oppP = (room.players || []).find((p) => me && p.id !== me.id) || null;

  vsMeAvatarEl.textContent = myP.avatar || "⚡";
  vsMeNameEl.textContent = myP.nick || "我方";
  vsMeRoleEl.textContent = myIdx === 0 ? "P1 房主" : "P2 好友";
  vsMeRoleEl.className = "vs-role-tag" + (myIdx === 0 ? "" : " opp");
  vsMeScoreEl.textContent = String(pkState.meScore || 0);
  vsMeStateEl.textContent = isMatchCountdown
    ? "倒计时就绪"
    : (pkState.meOver ? "🏁 已完成" : (room.status === "playing" ? "🔥 对战中" : "等待开始"));

  if (oppP) {
    vsOppAvatarEl.textContent = oppP.avatar || "🎮";
    vsOppNameEl.textContent = oppP.nick || "对手";
    vsOppRoleEl.textContent = myIdx === 0 ? "P2 好友" : "P1 房主";
    vsOppRoleEl.className = "vs-role-tag" + (myIdx === 0 ? " opp" : "");
    vsOppScoreEl.textContent = String(pkState.oppScore || 0);
    vsOppStateEl.textContent = pkState.oppStatus || (pkState.oppOver ? "🏁 已结束" : (room.status === "playing" ? "🔥 对战中" : "✅ 已入房就绪"));
  } else {
    vsOppAvatarEl.textContent = "⏳";
    vsOppNameEl.textContent = "等待好友入房";
    vsOppRoleEl.textContent = "P2";
    vsOppScoreEl.textContent = "0";
    vsOppStateEl.textContent = "点击邀请好友";
  }

  const sMe = Math.max(0, Number(pkState.meScore) || 0);
  const sOpp = Math.max(0, Number(pkState.oppScore) || 0);
  const sum = sMe + sOpp;
  const mePct = sum <= 0 ? 50 : Math.max(12, Math.min(88, Math.round((sMe / sum) * 100)));
  vsBarMeEl.style.width = `${mePct}%`;
  vsBarOppEl.style.width = `${100 - mePct}%`;
}

function syncStageMpOverlays() {
  const room = net?.getRoom();
  const me = net?.getMe();
  renderVsBar();
  if (!waitingOverlayEl) return;

  const inSameGameRoom = !!(room && currentGameId && room.gameId === currentGameId);
  if (!inSameGameRoom || room.status === "playing" || isMatchCountdown || warmupBypassWait) {
    waitingOverlayEl.hidden = true;
    return;
  }

  waitingOverlayEl.hidden = false;
  const amHost = !!(me && room.hostId === me.id);
  const players = room.players || [];
  const hostP = players.find((p) => p.id === room.hostId) || players[0];
  const guestP = players.find((p) => p.id !== room.hostId);

  waitRoomCodeEl.textContent = room.code;
  waitSlotHostEl.textContent = hostP ? `👑 ${hostP.avatar || ""} ${hostP.nick}` : "👑 房主";
  waitSlotHostEl.classList.add("ready");
  if (guestP) {
    waitSlotGuestEl.textContent = `✅ ${guestP.avatar || ""} ${guestP.nick}`;
    waitSlotGuestEl.classList.add("ready");
  } else {
    waitSlotGuestEl.textContent = "⏳ 等待好友加入...";
    waitSlotGuestEl.classList.remove("ready");
  }

  waitRoleTipEl.textContent = GAME_ROLE_TIPS[currentGameId] || "双方同场实时计分 PK · 房主点开战后统一进入 3 秒倒计时！";
  if (amHost) {
    waitTitleEl.textContent = guestP ? "双方已就位，可以开始联机对局！" : "房间已创建，把 4 位房间码发给好友加入！";
    btnOverlayStartEl.hidden = false;
    btnOverlayStartEl.disabled = !guestP;
    btnOverlayStartEl.textContent = guestP ? "▶ 3 秒倒计时开战" : "⏳ 等待好友输入房间码进入...";
    if (btnOverlayCopyEl) btnOverlayCopyEl.hidden = !!guestP;
  } else {
    waitTitleEl.textContent = "已进入联机房间 · 等待房主开启 3 秒倒计时";
    btnOverlayStartEl.hidden = true;
    if (btnOverlayCopyEl) btnOverlayCopyEl.hidden = true;
  }
}

function clearCountdown() {
  for (const t of countdownTimers) clearTimeout(t);
  countdownTimers = [];
  isMatchCountdown = false;
  if (countdownOverlayEl) {
    countdownOverlayEl.classList.remove("fade-out");
    countdownOverlayEl.hidden = true;
  }
}

function reportPkState(patch = {}, force = false) {
  const nextScore = patch.score !== undefined ? Math.max(0, Math.round(Number(patch.score) || 0)) : pkState.meScore;
  const nextOver = patch.over !== undefined ? !!patch.over : pkState.meOver;
  pkState.meScore = nextScore;
  pkState.meOver = nextOver;
  renderVsBar();

  const room = net?.getRoom();
  if (!room || room.gameId !== currentGameId || (room.players?.length || 0) < 2) return;
  const now = Date.now();
  const overChanged = nextOver !== lastPkSentOver;
  const scoreChanged = nextScore !== lastPkSentScore;
  if (!force && !overChanged && (!scoreChanged || now - lastPkSentAt < 280)) return;
  lastPkSentAt = now;
  lastPkSentScore = nextScore;
  lastPkSentOver = nextOver;
  net.sendAction(
    {
      type: overChanged && nextOver ? "hub_pk_over" : "hub_pk_score",
      score: nextScore,
      over: nextOver,
      statusText: patch.statusText || ""
    },
    { reliable: overChanged }
  );
}

async function runSyncedMatchStart(info) {
  clearCountdown();
  warmupBypassWait = false;

  const targetGid = info?.gameId || currentGameId;
  if (targetGid && currentGameId !== targetGid) {
    await openGame(targetGid);
  }

  const room = info?.room || net?.getRoom();
  const myIdx = getMyRoleIndex(room);
  const p1 = room?.players?.[0];
  const p2 = room?.players?.[1];
  const matchupText = p1 && p2 ? `${p1.avatar || ""} ${p1.nick}  对战  ${p2.avatar || ""} ${p2.nick}` : "⚔️ 双人联机实时对决";

  isMatchCountdown = true;
  resetPkCounters();
  if (waitingOverlayEl) waitingOverlayEl.hidden = true;
  if (countdownOverlayEl) {
    countdownOverlayEl.classList.remove("fade-out");
    countdownOverlayEl.hidden = false;
  }
  if (cdMatchupEl) cdMatchupEl.textContent = matchupText;
  if (cdRoleTipEl) {
    const roleHint = GAME_ROLE_TIPS[targetGid] || "全神贯注，比拼更高分数与操作！";
    cdRoleTipEl.textContent = `你是 ${myIdx === 0 ? "P1 房主" : "P2 好友"} · ${roleHint}`;
  }

  const totalMs = Math.max(2400, Math.min(3000, Number(info?.countdownMs) || 3000));
  const stepMs = Math.round(totalMs / 3);
  const showDigit = (txt, isGo = false) => {
    if (!cdNumberEl) return;
    cdNumberEl.textContent = txt;
    cdNumberEl.classList.remove("is-go");
    if (isGo) cdNumberEl.classList.add("is-go");
    cdNumberEl.style.animation = "none";
    void cdNumberEl.offsetWidth;
    cdNumberEl.style.animation = "";
  };

  showDigit("3", false);
  sfx.play("countdown");

  countdownTimers.push(setTimeout(() => {
    showDigit("2", false);
    sfx.play("countdown");
  }, stepMs));

  countdownTimers.push(setTimeout(() => {
    showDigit("1", false);
    sfx.play("countdown");
  }, stepMs * 2));

  countdownTimers.push(setTimeout(() => {
    isMatchCountdown = false;
    showDigit("开战!", true);
    sfx.play("go");
    if (countdownOverlayEl) countdownOverlayEl.classList.add("fade-out");
    syncStageMpOverlays();
    if (activeInstance?.onNetStart) {
      activeInstance.onNetStart(info?.seed || Date.now(), room?.players || [], myIdx);
    } else {
      activeInstance?.reset?.();
    }
    reportPkState({ score: 0, over: false }, true);
  }, totalMs));

  countdownTimers.push(setTimeout(() => {
    if (countdownOverlayEl) {
      countdownOverlayEl.hidden = true;
      countdownOverlayEl.classList.remove("fade-out");
    }
  }, totalMs + 420));
}

async function quickJumpToRoom(code, gameId) {
  try {
    const joined = await net.joinRoom(code, gameId, false);
    const targetGid = joined?.gameId || gameId;
    if (targetGid && currentGameId !== targetGid && !isMatchCountdown) {
      await openGame(targetGid);
    }
    warmupBypassWait = false;
    syncStageMpOverlays();
    sfx.play("score");
    showToast(
      joined?.status === "playing"
        ? `⚡ 已加入进行中房间 ${joined?.code || code}`
        : `⚡ 已加入房间 ${joined?.code || code}，等待房主开局`
    );
  } catch (err) {
    showToast("❌ " + err.message);
  }
}

function renderLobby() {
  gameGridEl.innerHTML = "";
  const kw = (document.getElementById("lobby-game-search")?.value || "").trim().toLowerCase();
  const list = GAMES_CATALOG.filter((g) => {
    if (activeCat !== "all" && !g.cats.includes(activeCat)) return false;
    if (kw && !g.name.toLowerCase().includes(kw) && !g.desc.toLowerCase().includes(kw) && !g.id.toLowerCase().includes(kw) && !(g.keywords || "").toLowerCase().includes(kw)) return false;
    return true;
  });
  for (const g of list) {
    const best = getBestScore(g.id);
    const card = document.createElement("div");
    card.className = "game-card";
    card.dataset.gameId = g.id;
    const engineTag = g.engine === "3d"
      ? `<span class="gc-tag is-3d">🧊 3D引擎</span>`
      : g.engine === "pixel"
        ? `<span class="gc-tag is-px">👾 像素风</span>`
        : "";
    const ghTag = g.githubStars ? `<span class="gc-tag is-gh">⭐ ${escHtml(g.githubStars)}</span>` : "";
    card.innerHTML = `
      <div class="gc-top">
        <span class="gc-icon">${g.icon}</span>
        <div class="gc-tags">
          ${ghTag}
          ${engineTag}
          ${g.mp ? `<span class="gc-tag mp">⚔️ 联机/PK</span>` : `<span class="gc-tag">🔥 单人</span>`}
        </div>
      </div>
      <div class="gc-title">${escHtml(g.name)}</div>
      <div class="gc-desc">${escHtml(g.desc)}</div>
      <div class="gc-foot">
        <span>最高记录：<b>${best}</b></span>
        <span style="color:#7dd3fc;font-weight:600">立即开战 →</span>
      </div>
    `;
    card.onclick = () => openGame(g.id);
    gameGridEl.appendChild(card);
  }
}

function renderPresence(pres) {
  const count = pres?.onlineCount || pres?.users?.length || 1;
  if (onlineCountEl) onlineCountEl.textContent = `当前游玩 ${count} 人`;
}

function renderRoomState(room) {
  const me = net?.getMe();
  if (!room) {
    clearCountdown();
    warmupBypassWait = false;
    mpRoomControlsEl.hidden = false;
    mpRoomBoxEl.hidden = true;
    syncStageMpOverlays();
    return;
  }
  mpRoomControlsEl.hidden = true;
  mpRoomBoxEl.hidden = false;
  mpRoomCodeEl.textContent = room.code;
  mpRoomStatusEl.textContent = room.status === "playing" ? "对战中" : `等待中 (${room.players.length}/${room.maxPlayers})`;
  if ((room.players?.length || 0) < 2 && room.status === "waiting") {
    clearCountdown();
    pkState = { meScore: 0, oppScore: 0, meOver: false, oppOver: false, oppStatus: "" };
  }
  mpRoomPlayersEl.innerHTML = "";
  room.players.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "mp-player-item";
    const isHostPlayer = p.id === room.hostId || idx === 0;
    row.innerHTML = `<span>${escHtml(p.avatar)} ${escHtml(p.nick)}${me && p.id === me.id ? " (我)" : ""}</span><span>${isHostPlayer ? "👑 房主 P1" : "⚔️ 好友 P2"}</span>`;
    mpRoomPlayersEl.appendChild(row);
  });
  const amHost = !!(me && room.hostId === me.id);
  btnMpStartEl.style.display = amHost ? "" : "none";
  if (amHost) {
    btnMpStartEl.textContent = room.status === "playing" ? "🔁 再来一局 (3秒倒计时)" : "▶ 3 秒倒计时开战";
  }
  syncStageMpOverlays();
}

function destroyActiveGame() {
  leaderboardCtrl.flush();
  if (activeInstance) {
    try { activeInstance.destroy(); } catch (_e) {}
    activeInstance = null;
  }
  gameMountEl.innerHTML = "";
}

async function openGame(gameId) {
  const meta = GAMES_CATALOG.find((g) => g.id === gameId);
  if (!meta) return;
  clearCountdown();
  warmupBypassWait = false;
  destroyActiveGame();
  currentGameId = gameId;
  lobbyViewEl.hidden = true;
  stageViewEl.hidden = false;
  stageViewEl.classList.remove("is-solo-wide");
  if (mpRoomCardEl) mpRoomCardEl.hidden = !meta.mp;
  leaderboardCtrl.setGame(gameId, {
    name: meta.name,
    autoScore: AUTO_SCORE_GAMES.has(gameId)
  });
  btnLobbyBackEl.hidden = false;
  stageTitleEl.textContent = `${meta.icon} ${meta.name}`;
  stageBestEl.textContent = `最高分 ${getBestScore(gameId)}`;

  net?.updateProfile({ gameId });

  const mountFn = GITHUB_TOP10_GAMES[gameId] || QUAKE_GAMES[gameId] || OPENTTD_GAMES[gameId] || VAMPIRE_GAMES[gameId] || GAMES_DOOM[gameId] || GAMES_3D[gameId] || GAMES_PIXEL[gameId] || MP_GAMES[gameId] || SOLO_GAMES[gameId];
  const ctx = {
    sfx,
    net,
    getRoom: () => net?.getRoom() || null,
    isMultiplayer: () => {
      const r = net?.getRoom();
      return !!(r && r.gameId === gameId && (r.players?.length >= 2 || r.status === "playing"));
    },
    getMyIndex: () => {
      const r = net?.getRoom();
      return getMyRoleIndex(r);
    },
    getProfile: () => loadPlayerProfile(),
    isPaused: () => isMatchPaused(),
    reportPkState,
    onScore: (score, key = gameId) => {
      const best = setBestScore(key, score);
      stageBestEl.textContent = `最高分 ${best}`;
      if (key === currentGameId) {
        reportPkState({ score });
        if (key !== "tetris") leaderboardCtrl.reportScore(key, score);
      }
    },
    setStatus: (txt) => { stageStatusEl.textContent = txt; },
    setHint: (txt) => { stageHintEl.textContent = txt; }
  };

  resetPkCounters();
  activeInstance = mountFn(gameMountEl, ctx);
  syncStageMpOverlays();
  sfx.play("click");
}

function backToLobby() {
  clearCountdown();
  warmupBypassWait = false;
  destroyActiveGame();
  leaderboardCtrl.clear();
  if (mpRoomCardEl) mpRoomCardEl.hidden = false;
  currentGameId = "";
  stageViewEl.hidden = true;
  stageViewEl.classList.remove("is-solo-wide");
  lobbyViewEl.hidden = false;
  btnLobbyBackEl.hidden = true;
  if (stageVsBarEl) stageVsBarEl.hidden = true;
  if (waitingOverlayEl) waitingOverlayEl.hidden = true;
  net?.updateProfile({ gameId: "" });
  renderLobby();
}

// ===== Boot Flow (Passcode -> Lobby & Room-Code VLAN) =====
function syncProfileFields() {
  const prof = loadPlayerProfile();
  if (setNickEl) setNickEl.value = prof.nick;
  if (setAvatarEl) setAvatarEl.value = prof.avatar;
  return prof;
}

async function enterArcadeWorkspace() {
  lockScreenEl.hidden = true;
  battleAppEl.hidden = false;

  const prof = syncProfileFields();
  setSfxEl.checked = sfx.isEnabled();
  renderLobby();

  if (netStarted && net) {
    net.updateProfile({ username: "", nick: prof.nick, avatar: prof.avatar, gameId: currentGameId });
    return;
  }

  netStarted = true;
  net = createBattleNet({
    username: "",
    nick: prof.nick,
    avatar: prof.avatar,
    onStatus: (st) => {
      netPillEl.textContent = st.connected ? (st.p2pDirect ? `⚡ ${st.label}` : `🟢 ${st.label}`) : `🟡 ${st.label}`;
      netPillEl.classList.toggle("ok", !!st.connected);
      if (st.p2pDirect) {
        mpModeTagEl.textContent = st.latencyMs !== null ? `⚡ P2P ${st.latencyMs}ms` : "⚡ P2P直连";
      } else {
        mpModeTagEl.textContent = st.mode === "vlan"
          ? (st.latencyMs !== null ? `🌐 中转 ${st.latencyMs}ms` : "虚拟局域网")
          : (st.mode === "site-server" ? "本机服务器" : "离线/P2P");
      }
    },
    onPresence: renderPresence,
    onRoom: renderRoomState,
    onStart: (info) => {
      runSyncedMatchStart(info);
    },
    onAction: (msg) => {
      const p = msg?.payload || {};
      if (p.type === "hub_rematch") {
        sfx.play("score");
        showToast(`🔁 ${msg.fromNick || "对手"} 发起再来一局邀请！`);
        return;
      }
      if (p.type === "hub_pk_score" || p.type === "hub_pk_over") {
        pkState.oppScore = Math.max(0, Math.round(Number(p.score) || 0));
        if (p.type === "hub_pk_over" || p.over) pkState.oppOver = true;
        if (p.statusText) pkState.oppStatus = p.statusText;
        renderVsBar();
        if (p.type === "hub_pk_over" && pkState.meOver) {
          const resTxt = pkState.meScore > pkState.oppScore
            ? `🏆 最终结算：我方 ${pkState.meScore} vs ${pkState.oppScore} 对手（获胜！）`
            : pkState.meScore < pkState.oppScore
              ? `💀 最终结算：我方 ${pkState.meScore} vs ${pkState.oppScore} 对手`
              : `🤝 最终结算：${pkState.meScore} 平局！`;
          showToast(resTxt);
        }
        return;
      }
      activeInstance?.onNetAction?.(msg);
    },
    onSystemNotice: (txt) => {
      if (txt) showToast(txt);
    }
  });

  await net.connect();
}

// ===== Gate Event Bindings =====
function tryUnlockFromGate() {
  if (verifyBattlePass(lockInputEl.value)) {
    markBattleUnlocked();
    lockErrEl.hidden = true;
    sfx.play("score");
    enterArcadeWorkspace();
  } else {
    lockErrEl.hidden = false;
    lockInputEl.select();
    sfx.play("alarm");
  }
}

document.getElementById("btn-lock-unlock").onclick = tryUnlockFromGate;
lockInputEl.onkeydown = (e) => { if (e.key === "Enter") tryUnlockFromGate(); };
document.getElementById("btn-lock-back-main").onclick = () => { window.location.href = "./index.html"; };

// ===== Lobby, Game & MP Events =====
document.querySelectorAll("#lobby-cats .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeCat = btn.dataset.cat || "all";
    document.querySelectorAll("#lobby-cats .cat-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderLobby();
  };
});
document.getElementById("lobby-game-search")?.addEventListener("input", renderLobby);

async function joinLobbyByRoomCode() {
  const code = (lobbyRoomCodeInputEl?.value || "").trim().toUpperCase();
  if (!code) {
    showToast("请先输入好友发来的 4 位房间码");
    lobbyRoomCodeInputEl?.focus();
    return;
  }
  await quickJumpToRoom(code, "");
}
document.getElementById("btn-lobby-join-code")?.addEventListener("click", joinLobbyByRoomCode);
lobbyRoomCodeInputEl?.addEventListener("keydown", (e) => { if (e.key === "Enter") joinLobbyByRoomCode(); });

async function startOrRestartRoom() {
  const room = net?.getRoom();
  const me = net?.getMe();
  if (!room) {
    activeInstance?.reset?.();
    sfx.play("click");
    return;
  }
  if (me && room.hostId === me.id) {
    if ((room.players?.length || 0) < 2) {
      showToast("⏳ 当前房间仅 1 人，请先复制房间码发给好友加入！");
      btnOverlayCopyEl?.focus();
      sfx.play("alarm");
      return;
    }
    try {
      await net.startRoom();
    } catch (err) {
      showToast("❌ " + err.message);
    }
  } else {
    net.sendAction({ type: "hub_rematch", avatar: me?.avatar || "⚔️" }, { reliable: true });
    showToast("📨 已向房主发送「请求开始/再来一局」通知！");
    sfx.play("click");
  }
}

btnLobbyBackEl.onclick = backToLobby;
document.getElementById("btn-stage-lobby").onclick = backToLobby;
document.getElementById("btn-stage-wide")?.addEventListener("click", () => {
  stageViewEl.classList.toggle("is-solo-wide");
});
document.getElementById("btn-stage-restart").onclick = () => {
  const room = net?.getRoom();
  const me = net?.getMe();
  if (room && room.gameId === currentGameId && (room.players?.length || 0) >= 2 && me && room.hostId === me.id) {
    startOrRestartRoom();
    return;
  }
  activeInstance?.reset?.();
  sfx.play("click");
};

window.addEventListener("keydown", (e) => {
  if (!isMatchCountdown) return;
  const tag = (e.target?.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "w", "a", "s", "d", "W", "A", "S", "D", "c", "C", "j", "J"].includes(e.key)) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

btnOverlayStartEl && (btnOverlayStartEl.onclick = startOrRestartRoom);
btnOverlayCopyEl && (btnOverlayCopyEl.onclick = () => copyRoomCodeNow(waitRoomCodeEl?.textContent));
btnOverlayWarmupEl && (btnOverlayWarmupEl.onclick = () => {
  warmupBypassWait = true;
  syncStageMpOverlays();
  sfx.play("click");
});

document.getElementById("btn-mp-create").onclick = async () => {
  if (!currentGameId) return;
  try {
    warmupBypassWait = false;
    const meta = GAMES_CATALOG.find((g) => g.id === currentGameId);
    const room = await net.createRoom(currentGameId, meta?.maxPlayers || 2);
    showToast(`⚡ 已创建房号 ${room.code}，复制给好友即可加入！`);
    sfx.play("score");
  } catch (err) {
    showToast("❌ " + err.message);
  }
};

document.getElementById("btn-mp-join").onclick = async () => {
  const code = document.getElementById("mp-room-code-input").value.trim().toUpperCase();
  if (!code) return;
  await quickJumpToRoom(code, "");
};
document.getElementById("mp-room-code-input")?.addEventListener("keydown", async (e) => {
  if (e.key === "Enter") {
    const code = e.target.value.trim().toUpperCase();
    if (code) await quickJumpToRoom(code, "");
  }
});

btnMpStartEl.onclick = startOrRestartRoom;

document.getElementById("btn-mp-leave").onclick = async () => {
  await net.leaveRoom();
};

document.getElementById("btn-mp-copy-code")?.addEventListener("click", () => copyRoomCodeNow());
netPillEl?.addEventListener("click", async () => {
  if (!net) return;
  if (net.getMode() !== "vlan" || netPillEl.textContent.includes("重连")) {
    showToast("🔄 正在重新接入跨网虚拟局域网...");
    await net.reconnectVlan?.();
  } else {
    showToast(`✅ 当前状态：${netPillEl.textContent}`);
  }
});
window.addEventListener("pagehide", () => {
  net?.leaveRoom?.();
});

// P2P fallback
const p2pTokenBoxEl = document.getElementById("p2p-token-box");
const p2pStatusEl = document.getElementById("p2p-status");
document.getElementById("btn-p2p-offer").onclick = async () => {
  try {
    p2pStatusEl.textContent = "正在生成 P2P 邀请码...";
    p2pTokenBoxEl.value = await net.createP2POffer(currentGameId);
    p2pStatusEl.textContent = "已生成！复制全部编码发给好友";
  } catch (err) {
    p2pStatusEl.textContent = "失败: " + err.message;
  }
};
document.getElementById("btn-p2p-accept").onclick = async () => {
  try {
    const res = await net.acceptP2POffer(p2pTokenBoxEl.value);
    p2pTokenBoxEl.value = res.answerToken;
    p2pStatusEl.textContent = "应答码已生成，发回给房主填入第 3 步";
  } catch (err) {
    p2pStatusEl.textContent = "错误: " + err.message;
  }
};
document.getElementById("btn-p2p-complete").onclick = async () => {
  try {
    await net.completeP2PAnswer(p2pTokenBoxEl.value);
    p2pStatusEl.textContent = "✅ P2P 握手已完成！";
  } catch (err) {
    p2pStatusEl.textContent = "错误: " + err.message;
  }
};

// ===== Settings Modal & Return to Main =====
document.getElementById("btn-battle-settings").onclick = () => { settingsModalEl.hidden = false; };
document.getElementById("btn-close-battle-settings").onclick = () => { settingsModalEl.hidden = true; };
settingsModalEl.onclick = (e) => { if (e.target === settingsModalEl) settingsModalEl.hidden = true; };

document.getElementById("btn-back-main").onclick = () => {
  net?.destroy();
  window.location.href = "./index.html";
};

document.getElementById("btn-save-profile").onclick = () => {
  const saved = savePlayerProfile({
    nick: setNickEl.value,
    avatar: setAvatarEl.value
  });
  syncProfileFields();
  net?.updateProfile({ nick: saved.nick, avatar: saved.avatar });
  sfx.play("click");
  showToast("✅ 本机联机代号已保存");
};

setSfxEl.onchange = () => {
  sfx.setEnabled(setSfxEl.checked);
  if (setSfxEl.checked) sfx.play("click");
};

document.getElementById("btn-relock-battle").onclick = () => {
  clearBattleUnlock();
  settingsModalEl.hidden = true;
  battleAppEl.hidden = true;
  lockInputEl.value = "";
  lockScreenEl.hidden = false;
  lockInputEl.focus();
};

window.addEventListener("beforeunload", () => {
  net?.destroy();
});

// Boot gate
if (isBattleUnlocked()) {
  enterArcadeWorkspace();
} else {
  lockScreenEl.hidden = false;
  setTimeout(() => lockInputEl.focus(), 50);
}
