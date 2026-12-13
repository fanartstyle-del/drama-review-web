import {
  clearBattleUnlock,
  isBattleUnlocked,
  markBattleUnlocked,
  verifyBattlePass
} from "./battle-auth.js?v=8.9";
import { sfx } from "./battle-sfx.js?v=8.9";
import { createBattleNet } from "./battle-net.js?v=12.0";
import { createBattleSocial } from "./battle-social.js?v=11.9";
import { SOLO_GAMES } from "./games-solo.js?v=11.1";
import { MP_GAMES } from "./games-mp.js?v=8.9";
import { GAMES_3D } from "./games-3d.js?v=8.9";
import { GAMES_PIXEL } from "./games-pixel.js?v=8.9";
import { GAMES_DOOM } from "./games-doom.js?v=11.1";
import { VAMPIRE_GAMES } from "./games-vampire.js?v=11.8";
import { OPENTTD_GAMES } from "./games-openttd.js?v=8.9";
import { QUAKE_GAMES } from "./games-quake.js?v=10.2";
import { GITHUB_TOP10_GAMES } from "./games-github.js?v=11.1";

const BEST_KEY_PREFIX = "drama_battle_best_v1_";
const CHAT_PREFS_KEY = "drama_battle_chat_prefs_v1";

function loadChatPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_PREFS_KEY) || "{}");
    return {
      popupEnabled: raw.popupEnabled !== false,
      chatSound: raw.chatSound !== false,
      privacyPreview: !!raw.privacyPreview,
      dndInGame: !!raw.dndInGame,
      popupDurationSec: raw.popupDurationSec !== undefined ? Number(raw.popupDurationSec) : 6000,
      sendShortcut: raw.sendShortcut === "ctrl_enter" ? "ctrl_enter" : "enter"
    };
  } catch (_e) {
    return { popupEnabled: true, chatSound: true, privacyPreview: false, dndInGame: false, popupDurationSec: 6000, sendShortcut: "enter" };
  }
}

function saveChatPrefs(next) {
  try { localStorage.setItem(CHAT_PREFS_KEY, JSON.stringify(next)); } catch (_e) {}
}

let chatPrefs = loadChatPrefs();

const GAMES_CATALOG = [
  // 像素经典 毁灭战士 1 & 2 与 吸血鬼幸存者（置顶展示）
  { id: "doom1_px", name: "毁灭战士 1 · 1993 中文版", icon: "🔫", engine: "pixel", cats: ["3d", "pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "doom crispy wad jump 跳跃", desc: "经典 1993 怀旧射击全中文战备台 + 底部状态栏汉化！支持雷神式空格跳跃、全视角、磁吸锁敌，以及 2 人真同图合作/死斗联机！" },
  { id: "doom2_px", name: "毁灭战士 2 · 32关中文版", icon: "🔥", engine: "pixel", cats: ["3d", "pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "doom2 freedoom wad jump 跳跃", desc: "全 32 关中文选关直通 + 状态栏中文覆盖！支持雷神式空格跳跃、2 人同图合作 / 死斗联机、全方位自由视角与磁吸准星！" },
  { id: "vampire_vs", name: "吸血鬼幸存者", icon: "🦇", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, keywords: "vampire survivors", desc: "数值平衡与策略升级！每2个Boss降临强敌【精英Boss】（血盾/极速/分身/重力场），最终关终焉死神觉醒【短暂无敌+纯进度条三阶段】！" },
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
  { id: "tetris", name: "俄罗斯方块对战", icon: "🧱", cats: ["solo", "mp", "puzzle"], mp: true, maxPlayers: 2, keywords: "tetris", desc: "经典七块轮转 + 暂存(C) + 阴影落点，联机消 2 行以上直接给对手送垃圾行！" },
  { id: "snake", name: "贪吃蛇大作战", icon: "🐍", cats: ["mp"], mp: true, maxPlayers: 2, desc: "吃黄金果加速冲刺，可离线对抗智能电脑蛇，或联机双蛇抢食对决！" },
  { id: "gomoku", name: "五子棋对决", icon: "⚫", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "15×15 经典木纹棋盘，内置攻防评分智能AI，也可跨网双人联机对弈。" },
  { id: "pong", name: "霓虹光速弹球", icon: "🏓", cats: ["mp"], mp: true, maxPlayers: 2, desc: "三档智能守门 + 实时双拍光速对轰，7 分定胜负！" },
  { id: "connect4", name: "超级四子棋", icon: "🔴", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7×6 立体重力四连棋，搭载高算力棋手策略算法与双人联机。" },
  { id: "reflex", name: "极速反应抢点", icon: "🎯", cats: ["mp"], mp: true, maxPlayers: 2, desc: "10 轮毫秒反应靶心抢点，避开红色陷阱，联机同屏比谁手更快！" }
];

const GAME_ROLE_TIPS = {
  doom1_px: "全神贯注清理火星恶魔潮 · 实时比拼击杀与通关积分！",
  doom2_px: "双管超级霰弹已上膛！全速推进地狱关卡挑战首领！",
  vampire_vs: "双人真同图合作割草！共享经验条升级，倒地后靠近队友墓碑可原地救援复活！",
  snake: "房主操控左侧🔵蓝蛇 · 好友操控右侧🔴红蛇，抢吃黄金果！",
  gomoku: "房主执⚫黑子先手 · 好友执⚪白子后手，五连即胜！",
  pong: "房主守左侧🔵蓝拍 · 好友守右侧🔴红拍，7分决胜！",
  connect4: "房主执🔴红棋先投 · 好友执🟡黄棋后投，四连取胜！",
  reflex: "同靶抢点对决：谁先点中加分并触发下一靶，红靶扣分！",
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
let social = null;
let activeCat = "all";
let currentGameId = "";
let activeInstance = null;
let activeSocialTab = "friends";
let activeDmPeerLower = "";
let netStarted = false;
let isMatchCountdown = false;
let warmupBypassWait = false;
let countdownTimers = [];
let pkState = { meScore: 0, meOver: false, oppScore: 0, oppOver: false, oppStatus: "" };
let lastPkSentAt = 0;
let lastPkSentScore = -1;
let lastPkSentOver = false;
let lastPresenceSig = "";
let lastPresenceData = null;

// Screen DOM
const lockScreenEl = document.getElementById("battle-lock-screen");
const lockInputEl = document.getElementById("lock-pass-input");
const lockErrEl = document.getElementById("lock-pass-error");

const authScreenEl = document.getElementById("battle-auth-screen");
const authTabLoginEl = document.getElementById("auth-tab-login");
const authTabRegEl = document.getElementById("auth-tab-register");
const authLoginPaneEl = document.getElementById("auth-login-pane");
const authRegPaneEl = document.getElementById("auth-register-pane");
const authErrEl = document.getElementById("auth-error");
const authCloudStatusEl = document.getElementById("auth-cloud-status");

const battleAppEl = document.getElementById("battle-app");
const memberPillEl = document.getElementById("battle-member-pill");
const netPillEl = document.getElementById("battle-net-pill");
const onlineCountEl = document.getElementById("battle-online-count");
const socialBadgeEl = document.getElementById("social-unread-badge");

const lobbyViewEl = document.getElementById("battle-lobby-view");
const lobbyOnlineListEl = document.getElementById("lobby-online-list");
const stageViewEl = document.getElementById("battle-stage-view");
const btnLobbyBackEl = document.getElementById("btn-lobby-back");
const gameGridEl = document.getElementById("battle-game-grid");
const openRoomsBarEl = document.getElementById("battle-open-rooms");
const openRoomsListEl = document.getElementById("open-rooms-list");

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
const emoteLayerEl = document.getElementById("stage-emote-layer");

const waitingOverlayEl = document.getElementById("stage-waiting-overlay");
const waitRoomCodeEl = document.getElementById("wait-room-code");
const waitTitleEl = document.getElementById("wait-title");
const waitSlotHostEl = document.getElementById("wait-slot-host");
const waitSlotGuestEl = document.getElementById("wait-slot-guest");
const waitRoleTipEl = document.getElementById("wait-role-tip");
const btnOverlayStartEl = document.getElementById("btn-overlay-start");
const btnOverlayInviteEl = document.getElementById("btn-overlay-invite");
const btnOverlayNudgeEl = document.getElementById("btn-overlay-nudge");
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
const mpUsersCountEl = document.getElementById("mp-users-count");
const mpOnlineUsersEl = document.getElementById("mp-online-users");
const mpChatLogEl = document.getElementById("mp-chat-log");

const socialModalEl = document.getElementById("battle-social-modal");
const friendSearchInputEl = document.getElementById("friend-search-input");
const friendReqNoteEl = document.getElementById("friend-req-note");
const dmInputEl = document.getElementById("dm-input");
const btnDmSendEl = document.getElementById("btn-dm-send");
const btnDmInviteRoomEl = document.getElementById("btn-dm-invite-room");

const settingsModalEl = document.getElementById("battle-settings-modal");
const setMemberInfoEl = document.getElementById("set-member-info");
const setNickEl = document.getElementById("set-nick-input");
const setAvatarEl = document.getElementById("set-avatar-select");
const setSfxEl = document.getElementById("set-sfx-toggle");
const setPassMsgEl = document.getElementById("set-pass-msg");
const toastEl = document.getElementById("battle-toast");
const popupStackEl = document.getElementById("dm-popup-stack");

const chatPrefPopupEl = document.getElementById("chat-pref-popup");
const chatPrefSoundEl = document.getElementById("chat-pref-sound");
const chatPrefPrivacyEl = document.getElementById("chat-pref-privacy");
const chatPrefDndEl = document.getElementById("chat-pref-dnd");
const chatPrefDurationEl = document.getElementById("chat-pref-duration");
const chatPrefShortcutEl = document.getElementById("chat-pref-shortcut");

function syncChatPrefsUi() {
  if (chatPrefPopupEl) chatPrefPopupEl.checked = chatPrefs.popupEnabled;
  if (chatPrefSoundEl) chatPrefSoundEl.checked = chatPrefs.chatSound;
  if (chatPrefPrivacyEl) chatPrefPrivacyEl.checked = chatPrefs.privacyPreview;
  if (chatPrefDndEl) chatPrefDndEl.checked = chatPrefs.dndInGame;
  if (chatPrefDurationEl) chatPrefDurationEl.value = String(chatPrefs.popupDurationSec);
  if (chatPrefShortcutEl) chatPrefShortcutEl.value = chatPrefs.sendShortcut;
  if (dmInputEl) {
    dmInputEl.placeholder = chatPrefs.sendShortcut === "ctrl_enter"
      ? "输入私聊消息（Ctrl/Cmd + Enter 发送）..."
      : "输入给好友的私聊消息（Enter 发送）...";
  }
}

function spawnFloatingCard({ kind = "dm", tag = "好友消息", avatar = "💬", title = "", body = "", onBuildActions }) {
  if (!popupStackEl || !chatPrefs.popupEnabled) return;
  if (chatPrefs.dndInGame && !stageViewEl.hidden) return;
  while (popupStackEl.children.length >= 3) {
    popupStackEl.firstElementChild?.remove();
  }

  const card = document.createElement("div");
  card.className = "dm-popup-card" + (kind === "req" ? " req-card" : "");
  card.innerHTML = `
    <div class="dm-popup-head">
      <div class="dm-popup-sender"><span>${escHtml(avatar)}</span><span>${escHtml(title)}</span><span class="dm-popup-tag">${escHtml(tag)}</span></div>
      <button type="button" class="dm-popup-close" title="关闭">✕</button>
    </div>
    <div class="dm-popup-body">${escHtml(body)}</div>
    <div class="dm-popup-actions"></div>
  `;
  const closeBtn = card.querySelector(".dm-popup-close");
  const actionsEl = card.querySelector(".dm-popup-actions");
  const removeCard = () => { if (card.parentNode) card.remove(); };
  closeBtn.onclick = removeCard;

  let autoTimer = null;
  const startTimer = () => {
    clearTimeout(autoTimer);
    if (chatPrefs.popupDurationSec > 0) {
      autoTimer = setTimeout(removeCard, chatPrefs.popupDurationSec);
    }
  };
  card.onmouseenter = () => clearTimeout(autoTimer);
  card.onmouseleave = startTimer;

  onBuildActions?.(actionsEl, removeCard);
  popupStackEl.appendChild(card);
  startTimer();
}

function showDmFloatingPopup(peerLower, msg) {
  const peerFriend = social?.getFriends()?.find((f) => f.userLower === peerLower);
  const avatar = peerFriend?.avatar || "💬";
  const body = chatPrefs.privacyPreview
    ? "🔒 发来一条新消息（隐私模式已隐藏正文）"
    : (msg.text || "发送了一条消息");

  spawnFloatingCard({
    kind: "dm",
    tag: msg.inviteRoom ? "房间邀战" : "好友私聊",
    avatar,
    title: msg.fromNick || msg.from,
    body,
    onBuildActions: (actionsEl, removeCard) => {
      if (msg.inviteRoom?.code) {
        const joinB = document.createElement("button");
        joinB.type = "button";
        joinB.className = "mini-join-btn";
        joinB.textContent = `⚡ 一键进房 ${msg.inviteRoom.code}`;
        joinB.onclick = async () => {
          removeCard();
          socialModalEl.hidden = true;
          await quickJumpToRoom(msg.inviteRoom.code, msg.inviteRoom.gameId);
        };
        actionsEl.appendChild(joinB);
      }
      const replyB = document.createElement("button");
      replyB.type = "button";
      replyB.className = "primary";
      replyB.textContent = "💬 立即回复";
      replyB.onclick = () => {
        removeCard();
        activeDmPeerLower = peerLower;
        activeSocialTab = "chat";
        socialModalEl.hidden = false;
        social?.markChatRead(msg.from);
        renderSocialModal();
        setTimeout(() => dmInputEl?.focus(), 40);
      };
      actionsEl.appendChild(replyB);
    }
  });
}

function showReqFloatingPopup(req) {
  const body = chatPrefs.privacyPreview
    ? "📩 发来一条好友申请（点击查看）"
    : `验证消息：${req.note || "想加你为好友，一起联机开黑！"}`;

  spawnFloatingCard({
    kind: "req",
    tag: "好友申请",
    avatar: req.fromAvatar || "📩",
    title: `${req.fromNick} (@${req.fromUsername})`,
    body,
    onBuildActions: (actionsEl, removeCard) => {
      const noB = document.createElement("button");
      noB.type = "button";
      noB.className = "btn-danger-ghost";
      noB.textContent = "✖ 拒绝";
      noB.onclick = () => {
        social?.respondFriendRequest(req.fromUsername, false);
        removeCard();
        showToast(`已拒绝 ${req.fromNick} 的好友申请`);
      };
      const okB = document.createElement("button");
      okB.type = "button";
      okB.className = "primary";
      okB.textContent = "✅ 同意";
      okB.onclick = () => {
        social?.respondFriendRequest(req.fromUsername, true);
        removeCard();
        showToast(`🎉 已同意 ${req.fromNick} 的好友申请！`);
      };
      actionsEl.append(noB, okB);
    }
  });
}

let toastTimer = null;
function showToast(text) {
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

function appendChatLine(msg) {
  const row = document.createElement("div");
  row.innerHTML = `<span style="color:#7dd3fc">${escHtml(msg.avatar || "")} ${escHtml(msg.fromNick || "玩家")}</span>: ${escHtml(msg.text || "")}`;
  mpChatLogEl.appendChild(row);
  mpChatLogEl.scrollTop = mpChatLogEl.scrollHeight;
}

function describeUserLoc(u, roomsMap) {
  if (u.roomId && roomsMap.has(u.roomId)) {
    const r = roomsMap.get(u.roomId);
    return `${gameLabel(r.gameId)} · 房号 ${r.code} (${r.players?.length || 1}/${r.maxPlayers})`;
  }
  if (u.roomId) return `${gameLabel(u.gameId || "")} · 房号 ${u.roomId}`;
  if (u.gameId) return `正在玩 ${gameLabel(u.gameId)}`;
  return "大厅逛街中";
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
    waitTitleEl.textContent = guestP ? "双方已就位，可以开始联机对局！" : "房间已创建，等待好友加入...";
    btnOverlayStartEl.hidden = false;
    btnOverlayStartEl.disabled = !guestP;
    btnOverlayStartEl.textContent = guestP ? "▶ 3 秒倒计时开战" : "⏳ 等待好友进入房间...";
    btnOverlayInviteEl.hidden = !!guestP;
    btnOverlayNudgeEl.hidden = true;
  } else {
    waitTitleEl.textContent = "已进入联机房间 · 等待房主开启 3 秒倒计时";
    btnOverlayStartEl.hidden = true;
    btnOverlayInviteEl.hidden = true;
    btnOverlayNudgeEl.hidden = false;
  }
}

function spawnEmoteFloat(text, avatar = "💬", isOpp = false) {
  if (!emoteLayerEl) return;
  const node = document.createElement("div");
  node.className = "emote-float" + (isOpp ? " opp" : "");
  node.textContent = `${avatar} ${text}`;
  const shift = Math.round((Math.random() - 0.5) * 34);
  node.style.left = `calc(50% + ${shift}%)`;
  emoteLayerEl.appendChild(node);
  setTimeout(() => node.remove(), 2250);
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
  socialModalEl.hidden = true;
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
  lastPresenceData = pres;
  const users = pres?.users || [];
  const rooms = pres?.rooms || [];
  const count = pres?.onlineCount || users.length || 1;
  const inStage = !!(lobbyViewEl && lobbyViewEl.hidden);
  const sig = [
    count,
    inStage ? "S" : "L",
    socialModalEl?.hidden ? "0" : "1",
    users.map((u) => `${u.id}:${u.nick}:${u.gameId}:${u.roomId}`).join("|"),
    rooms.map((r) => `${r.code}:${r.status}:${(r.players || []).length}:${r.maxPlayers}`).join("|")
  ].join("::");
  if (sig === lastPresenceSig) return;
  lastPresenceSig = sig;

  const roomsMap = new Map(rooms.map((r) => [r.code, r]));
  onlineCountEl.textContent = `虚拟局域网在线 ${count} 人`;
  mpUsersCountEl.textContent = String(count);

  const me = net?.getMe();

  // Lobby live status strip (skip rebuilding hidden lobby DOM during gameplay)
  if (lobbyOnlineListEl && !inStage) {
    lobbyOnlineListEl.innerHTML = "";
    for (const u of users) {
      const chip = document.createElement("div");
      chip.className = "os-user-chip";
      const isMe = me && u.id === me.id;
      const roomObj = u.roomId ? roomsMap.get(u.roomId) : null;
      const canJoin = !isMe && roomObj && (roomObj.players?.length || 0) < roomObj.maxPlayers;
      chip.innerHTML = `
        <span>${escHtml(u.avatar)} <b>${escHtml(u.nick)}</b>${u.username ? ` <small style="color:var(--muted)">@${escHtml(u.username)}</small>` : ""}${isMe ? " (我)" : ""}</span>
        <span class="os-loc">${escHtml(describeUserLoc(u, roomsMap))}</span>
      `;
      if (canJoin) {
        const jBtn = document.createElement("button");
        jBtn.type = "button";
        jBtn.className = "mini-join-btn";
        jBtn.textContent = "加入";
        jBtn.onclick = () => quickJumpToRoom(roomObj.code, roomObj.gameId);
        chip.appendChild(jBtn);
      }
      lobbyOnlineListEl.appendChild(chip);
    }
  }

  // Stage right-hand online players list
  if (!inStage || !stageViewEl?.classList.contains("is-solo-wide")) {
    mpOnlineUsersEl.innerHTML = "";
    for (const u of users) {
      const isMe = me && u.id === me.id;
      const roomObj = u.roomId ? roomsMap.get(u.roomId) : null;
      const canJoin = !isMe && roomObj && (roomObj.players?.length || 0) < roomObj.maxPlayers;
      const row = document.createElement("div");
      row.className = "mp-user-row";
      row.innerHTML = `
        <div class="mp-user-meta">
          <span>${escHtml(u.avatar)} <b>${escHtml(u.nick)}</b>${isMe ? " (我)" : ""}</span>
          <span class="mp-user-sub">${escHtml(describeUserLoc(u, roomsMap))}</span>
        </div>
      `;
      if (canJoin) {
        const jb = document.createElement("button");
        jb.type = "button";
        jb.className = "mini-join-btn";
        jb.textContent = "加入";
        jb.onclick = () => quickJumpToRoom(roomObj.code, roomObj.gameId);
        row.appendChild(jb);
      }
      mpOnlineUsersEl.appendChild(row);
    }
  }

  // Lobby open rooms bar (skip rebuilding while hidden in gameplay stage)
  if (!inStage) {
    const openRooms = rooms.filter((r) => (r.players?.length || 0) < r.maxPlayers);
    if (openRooms.length > 0) {
      openRoomsBarEl.hidden = false;
      openRoomsListEl.innerHTML = "";
      for (const rm of openRooms) {
        const g = GAMES_CATALOG.find((x) => x.id === rm.gameId);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "or-chip";
        chip.textContent = `${g?.icon || "🎮"} ${g?.name || rm.gameId} · 房号 ${rm.code} (${rm.players.length}/${rm.maxPlayers}) 点击空降加入`;
        chip.onclick = () => quickJumpToRoom(rm.code, rm.gameId);
        openRoomsListEl.appendChild(chip);
      }
    } else {
      openRoomsBarEl.hidden = true;
    }
  }

  if (!socialModalEl.hidden) renderSocialModal();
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
  stageViewEl.classList.toggle("is-solo-wide", !meta.mp);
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
    isPaused: () => isMatchPaused(),
    reportPkState,
    onScore: (score, key = gameId) => {
      const best = setBestScore(key, score);
      stageBestEl.textContent = `最高分 ${best}`;
      if (key === currentGameId) reportPkState({ score });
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
  currentGameId = "";
  stageViewEl.hidden = true;
  stageViewEl.classList.remove("is-solo-wide");
  lobbyViewEl.hidden = false;
  btnLobbyBackEl.hidden = true;
  if (stageVsBarEl) stageVsBarEl.hidden = true;
  if (waitingOverlayEl) waitingOverlayEl.hidden = true;
  net?.updateProfile({ gameId: "" });
  lastPresenceSig = "";
  if (lastPresenceData) renderPresence(lastPresenceData);
  renderLobby();
}

// ===== Social Modal Rendering =====
function updateSocialBadges() {
  if (!social) return;
  const { reqCount, unreadDm, total } = social.getTotalBadges();
  const friends = social.getFriends();
  document.getElementById("stab-friends-cnt").textContent = String(friends.length);
  document.getElementById("stab-req-cnt").textContent = String(reqCount);
  document.getElementById("stab-dm-cnt").textContent = String(unreadDm);
  if (total > 0) {
    socialBadgeEl.textContent = String(total);
    socialBadgeEl.hidden = false;
  } else {
    socialBadgeEl.hidden = true;
  }
}

function renderSocialModal() {
  if (!social) return;
  updateSocialBadges();
  const friends = social.getFriends();
  const roomsMap = new Map((net?.getPresence()?.rooms || []).map((r) => [r.code, r]));

  // Tab switch visibility
  document.querySelectorAll("#social-tabs .cat-btn").forEach((b) => b.classList.toggle("active", b.dataset.stab === activeSocialTab));
  document.getElementById("social-pane-friends").hidden = activeSocialTab !== "friends";
  document.getElementById("social-pane-search").hidden = activeSocialTab !== "search";
  document.getElementById("social-pane-chat").hidden = activeSocialTab !== "chat";
  document.getElementById("social-pane-settings").hidden = activeSocialTab !== "settings";
  syncChatPrefsUi();

  // 1. Friends list
  const flEl = document.getElementById("friends-list-wrap");
  flEl.innerHTML = "";
  if (friends.length === 0) {
    flEl.innerHTML = `<div class="b-muted" style="padding:18px;text-align:center">暂无好友 · 切换到「➕ 搜索加好友 & 审批」搜用户名加好友吧！</div>`;
  } else {
    for (const f of friends) {
      const row = document.createElement("div");
      row.className = "social-item";
      const statusText = f.online
        ? `🟢 在线 · ${describeUserLoc(f.online, roomsMap)}`
        : "⚪ 当前离线（可发送离线留言）";
      row.innerHTML = `
        <div class="social-item-info">
          <span>${escHtml(f.avatar)} <b>${escHtml(f.nick)}</b> <small style="color:var(--muted)">@${escHtml(f.username)}</small>${f.unread > 0 ? ` <span class="badge-dot">${f.unread}</span>` : ""}</span>
          <span class="social-item-sub">${escHtml(statusText)}</span>
        </div>
      `;
      const acts = document.createElement("div");
      acts.className = "social-item-actions";

      const chatBtn = document.createElement("button");
      chatBtn.className = "primary";
      chatBtn.textContent = "💬 私聊";
      chatBtn.onclick = () => {
        activeDmPeerLower = f.userLower;
        activeSocialTab = "chat";
        social.markChatRead(f.username);
        renderSocialModal();
      };
      acts.appendChild(chatBtn);

      if (f.online?.roomId && roomsMap.has(f.online.roomId)) {
        const rm = roomsMap.get(f.online.roomId);
        const joinBtn = document.createElement("button");
        joinBtn.textContent = "🎮 进TA房";
        joinBtn.onclick = async () => {
          socialModalEl.hidden = true;
          await quickJumpToRoom(rm.code, rm.gameId);
        };
        acts.appendChild(joinBtn);
      }

      if (net?.getRoom()) {
        const invBtn = document.createElement("button");
        invBtn.textContent = "✉️ 邀战";
        invBtn.onclick = () => {
          const r = net.getRoom();
          social.sendDirectMessage(f.username, "", { code: r.code, gameId: r.gameId, gameName: gameLabel(r.gameId) });
          showToast(`✉️ 已向 ${f.nick} 发送房号 ${r.code} 邀请！`);
        };
        acts.appendChild(invBtn);
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn-danger-ghost";
      delBtn.textContent = "删除";
      delBtn.onclick = () => social.removeFriend(f.username);
      acts.appendChild(delBtn);

      row.appendChild(acts);
      flEl.appendChild(row);
    }
  }

  // 2. Search & Requests
  const q = friendSearchInputEl.value;
  const searchRes = social.searchMembers(q);
  const resEl = document.getElementById("friend-search-results");
  resEl.innerHTML = "";
  if (searchRes.length === 0) {
    resEl.innerHTML = `<div class="b-muted" style="padding:10px">未搜到匹配的会员</div>`;
  } else {
    for (const m of searchRes) {
      const row = document.createElement("div");
      row.className = "social-item";
      row.innerHTML = `
        <div class="social-item-info">
          <span>${escHtml(m.avatar)} <b>${escHtml(m.nick)}</b> <small>@${escHtml(m.username)}</small></span>
          <span class="social-item-sub">${m.online ? `🟢 在线 · ${describeUserLoc(m.online, roomsMap)}` : "⚪ 离线会员"}</span>
        </div>
      `;
      const acts = document.createElement("div");
      acts.className = "social-item-actions";
      if (m.isFriend) {
        const btn = document.createElement("button");
        btn.textContent = "✓ 已是好友";
        btn.disabled = true;
        acts.appendChild(btn);
      } else if (m.isIncoming) {
        const btn = document.createElement("button");
        btn.className = "primary";
        btn.textContent = "✓ 同意申请";
        btn.onclick = () => {
          social.respondFriendRequest(m.username, true);
          showToast(`🎉 已与 ${m.nick} 成为好友！`);
        };
        acts.appendChild(btn);
      } else if (m.isSent) {
        const resendB = document.createElement("button");
        resendB.className = "primary";
        resendB.textContent = "🔁 重发";
        resendB.title = "重新给对方弹窗推送好友申请";
        resendB.onclick = () => {
          try {
            social.sendFriendRequest(m.username, friendReqNoteEl.value);
            showToast(`🔁 已重新向 ${m.username} 推送好友申请`);
          } catch (err) {
            showToast("❌ " + err.message);
          }
        };
        const cancelB = document.createElement("button");
        cancelB.className = "btn-danger-ghost";
        cancelB.textContent = "✖ 撤回";
        cancelB.title = "撤回本次申请，恢复加好友按钮";
        cancelB.onclick = () => {
          social.cancelFriendRequest(m.username);
          showToast(`已撤回对 ${m.username} 的好友申请`);
        };
        acts.append(resendB, cancelB);
      } else {
        const btn = document.createElement("button");
        btn.className = "primary";
        btn.textContent = "+ 加好友";
        btn.onclick = () => {
          try {
            social.sendFriendRequest(m.username, friendReqNoteEl.value);
            showToast(`📩 已向 ${m.username} 发送好友申请，等待对方同意`);
          } catch (err) {
            showToast("❌ " + err.message);
          }
        };
        acts.appendChild(btn);
      }
      row.appendChild(acts);
      resEl.appendChild(row);
    }
  }

  const inReqs = social.getIncomingRequests();
  const inEl = document.getElementById("friend-incoming-list");
  inEl.innerHTML = "";
  if (inReqs.length === 0) {
    inEl.innerHTML = `<div class="b-muted">暂无待审批的好友申请</div>`;
  } else {
    for (const rq of inReqs) {
      const row = document.createElement("div");
      row.className = "social-item";
      row.innerHTML = `
        <div class="social-item-info">
          <span>${escHtml(rq.fromAvatar)} <b>${escHtml(rq.fromNick)}</b> <small>@${escHtml(rq.fromUsername)}</small></span>
          <span class="social-item-sub">${escHtml(rq.note)}</span>
        </div>
      `;
      const acts = document.createElement("div");
      acts.className = "social-item-actions";
      const okB = document.createElement("button");
      okB.className = "primary";
      okB.textContent = "✅ 同意";
      okB.onclick = () => {
        social.respondFriendRequest(rq.fromUsername, true);
        showToast(`🎉 已同意 ${rq.fromNick} 的好友申请！`);
      };
      const noB = document.createElement("button");
      noB.className = "btn-danger-ghost";
      noB.textContent = "✖ 拒绝";
      noB.onclick = () => social.respondFriendRequest(rq.fromUsername, false);
      acts.append(okB, noB);
      row.appendChild(acts);
      inEl.appendChild(row);
    }
  }

  const sentReqs = social.getSentRequests();
  const sentEl = document.getElementById("friend-sent-list");
  sentEl.innerHTML = "";
  if (sentReqs.length === 0) {
    sentEl.innerHTML = `<div class="b-muted">暂无等待对方确认的申请</div>`;
  } else {
    for (const sr of sentReqs) {
      const row = document.createElement("div");
      row.className = "social-item";
      row.innerHTML = `<div class="social-item-info"><span>⏳ 等待 <b>@${escHtml(sr.targetUsername)}</b> 同意</span><span class="social-item-sub">${escHtml(sr.note)}</span></div>`;
      const acts = document.createElement("div");
      acts.className = "social-item-actions";
      const rb = document.createElement("button");
      rb.textContent = "🔁 重发";
      rb.onclick = () => {
        social.sendFriendRequest(sr.targetUsername, sr.note);
        showToast(`🔁 已重新推送给 @${sr.targetUsername}`);
      };
      const cb = document.createElement("button");
      cb.className = "btn-danger-ghost";
      cb.textContent = "✖ 撤回";
      cb.onclick = () => social.cancelFriendRequest(sr.targetUsername);
      acts.append(rb, cb);
      row.appendChild(acts);
      sentEl.appendChild(row);
    }
  }

  // 3. 1v1 DM chat pane
  const peerListEl = document.getElementById("dm-peer-list");
  peerListEl.innerHTML = "";
  if (friends.length === 0) {
    peerListEl.innerHTML = `<div class="b-muted" style="padding:8px">先添加好友即可私聊</div>`;
    dmInputEl.disabled = true;
    btnDmSendEl.disabled = true;
    btnDmInviteRoomEl.hidden = true;
    document.getElementById("dm-messages").innerHTML = "";
    document.getElementById("dm-active-peer").textContent = "暂无可聊天好友";
  } else {
    if (!activeDmPeerLower || !friends.some((f) => f.userLower === activeDmPeerLower)) {
      activeDmPeerLower = friends[0].userLower;
    }
    const activeFriend = friends.find((f) => f.userLower === activeDmPeerLower);
    for (const f of friends) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dm-peer-btn" + (f.userLower === activeDmPeerLower ? " active" : "");
      btn.innerHTML = `<span>${escHtml(f.avatar)} ${escHtml(f.nick)}</span>${f.unread > 0 ? `<span class="badge-dot">${f.unread}</span>` : `<span style="font-size:10px">${f.online ? "🟢" : "⚪"}</span>`}`;
      btn.onclick = () => {
        activeDmPeerLower = f.userLower;
        social.markChatRead(f.username);
        renderSocialModal();
      };
      peerListEl.appendChild(btn);
    }

    if (activeFriend) {
      social.markChatRead(activeFriend.username);
      document.getElementById("dm-active-peer").textContent = `${activeFriend.avatar} 与 ${activeFriend.nick} (@${activeFriend.username}) 私聊中`;
      dmInputEl.disabled = false;
      btnDmSendEl.disabled = false;
      btnDmInviteRoomEl.hidden = !net?.getRoom();

      const msgs = social.getMessages(activeFriend.username);
      const dmBoxEl = document.getElementById("dm-messages");
      dmBoxEl.innerHTML = "";
      const myLower = social.getCurrentMember().username.toLowerCase();
      if (msgs.length === 0) {
        dmBoxEl.innerHTML = `<div class="b-muted" style="margin:auto">暂无聊天记录，打个招呼约局吧！</div>`;
      } else {
        for (const m of msgs) {
          const isMine = m.from.toLowerCase() === myLower;
          const b = document.createElement("div");
          b.className = "dm-msg" + (isMine ? " mine" : "");
          const tStr = new Date(m.ts || Date.now()).toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });
          b.innerHTML = `<div class="dm-msg-meta">${escHtml(m.fromNick)} · ${tStr}</div><div>${escHtml(m.text)}</div>`;
          if (m.inviteRoom && m.inviteRoom.code) {
            const joinInv = document.createElement("button");
            joinInv.type = "button";
            joinInv.className = "dm-invite-btn";
            joinInv.textContent = `⚡ 一键加入「${m.inviteRoom.gameName}」房号 ${m.inviteRoom.code}`;
            joinInv.onclick = async () => {
              socialModalEl.hidden = true;
              await quickJumpToRoom(m.inviteRoom.code, m.inviteRoom.gameId);
            };
            b.appendChild(joinInv);
          }
          dmBoxEl.appendChild(b);
        }
        dmBoxEl.scrollTop = dmBoxEl.scrollHeight;
      }
    }
  }
}

// ===== Boot Flow (Passcode -> Member Auth -> Arcade & VLAN) =====
function syncMemberHeader() {
  const mem = social.getCurrentMember();
  if (!mem) return;
  memberPillEl.textContent = `${mem.avatar} ${mem.nick} (@${mem.username})`;
  setMemberInfoEl.textContent = `会员：${mem.avatar} ${mem.nick}（账号 @${mem.username}）`;
  setNickEl.value = mem.nick;
  setAvatarEl.value = mem.avatar;
}

async function enterArcadeWorkspace() {
  const mem = social.getCurrentMember();
  if (!mem) {
    showAuthScreen();
    return;
  }
  lockScreenEl.hidden = true;
  authScreenEl.hidden = true;
  battleAppEl.hidden = false;

  syncMemberHeader();
  setSfxEl.checked = sfx.isEnabled();
  renderLobby();
  updateSocialBadges();

  if (netStarted && net) {
    net.updateProfile({ username: mem.username, nick: mem.nick, avatar: mem.avatar, gameId: currentGameId });
    social.bindNet(net);
    return;
  }

  netStarted = true;
  net = createBattleNet({
    username: mem.username,
    nick: mem.nick,
    avatar: mem.avatar,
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
      if (p.type === "hub_emote") {
        spawnEmoteFloat(p.text || "🔥", p.avatar || "💬", true);
        sfx.play("emote");
        appendChatLine({ avatar: p.avatar || "💬", fromNick: msg.fromNick || "对手", text: p.text || "🔥" });
        return;
      }
      if (p.type === "hub_nudge") {
        spawnEmoteFloat("👋 快开局呀！", p.avatar || "⚡", true);
        sfx.play("score");
        showToast(`👋 ${msg.fromNick || "好友"} 催你点击开始对局啦！`);
        appendChatLine({ avatar: p.avatar || "👋", fromNick: msg.fromNick || "好友", text: "催你点击「开始联机对局」啦！" });
        return;
      }
      if (p.type === "hub_rematch") {
        spawnEmoteFloat("🔁 求再来一局！", p.avatar || "⚔️", true);
        sfx.play("score");
        showToast(`🔁 ${msg.fromNick || "好友"} 发起再来一局邀请！`);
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
          appendChatLine({ avatar: "🏁", fromNick: "战报", text: resTxt });
        }
        return;
      }
      activeInstance?.onNetAction?.(msg);
    },
    onChat: appendChatLine
  });

  social.bindNet(net);
  await net.connect();
  social.pullCloudSocial();
  social.refreshCloudMembers("");
}

let cloudHealthCheckSeq = 0;
let lastCloudOk = null;
const authCloudStatusTxtEl = document.getElementById("auth-cloud-status-txt");
const btnCloudRetryEl = document.getElementById("btn-auth-cloud-retry");
const btnOfflineEnterEl = document.getElementById("btn-member-offline-enter");
const authCloudUrlInputEl = document.getElementById("auth-cloud-url-input");
const btnCloudSaveEl = document.getElementById("btn-auth-cloud-save");
const btnCloudResetEl = document.getElementById("btn-auth-cloud-reset");

function applyCloudStatusState(ok, label) {
  lastCloudOk = ok;
  if (authCloudStatusEl) {
    authCloudStatusEl.className = ok === true ? "auth-cloud-status ok" : ok === false ? "auth-cloud-status warn" : "auth-cloud-status";
  }
  if (authCloudStatusTxtEl) authCloudStatusTxtEl.textContent = label;
  else if (authCloudStatusEl) authCloudStatusEl.textContent = label;
  if (btnCloudRetryEl) btnCloudRetryEl.hidden = ok !== false;
  if (btnOfflineEnterEl) btnOfflineEnterEl.hidden = ok !== false;
}

async function refreshAuthCloudStatus() {
  if (!authCloudStatusEl || !social?.checkCloudHealth) return;
  const seq = ++cloudHealthCheckSeq;
  applyCloudStatusState(null, "⏳ 正在检测云端会员库连接...");
  if (authCloudUrlInputEl && social.getCloudApiBase) {
    const curBase = social.getCloudApiBase();
    if (curBase && !curBase.includes("workers.dev")) authCloudUrlInputEl.value = curBase;
  }
  const res = await social.checkCloudHealth();
  if (seq !== cloudHealthCheckSeq) return;
  if (res.ok) {
    applyCloudStatusState(true, `☁️ 云端会员库已连接（Cloudflare D1 · 跨设备永久保存${res.latencyMs != null ? ` · ${res.latencyMs}ms` : ""}）`);
  } else {
    applyCloudStatusState(false, "⚠️ 暂无法直连云端（国内网络访问 *.workers.dev 受限或超时）");
  }
}

window.addEventListener("online", () => {
  if (authScreenEl && !authScreenEl.hidden && lastCloudOk === false) refreshAuthCloudStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && authScreenEl && !authScreenEl.hidden && lastCloudOk === false) {
    refreshAuthCloudStatus();
  }
});

function showAuthScreen() {
  lockScreenEl.hidden = true;
  battleAppEl.hidden = true;
  authErrEl.hidden = true;
  authScreenEl.hidden = false;
  refreshAuthCloudStatus();
  setTimeout(() => document.getElementById("login-username")?.focus(), 40);
}

function initSocialEngine() {
  if (social) return;
  social = createBattleSocial({
    onChange: () => {
      updateSocialBadges();
      if (!socialModalEl.hidden) renderSocialModal();
    },
    onIncomingRequest: (req) => {
      if (chatPrefs.chatSound) sfx.play("score");
      showReqFloatingPopup(req);
      if (!chatPrefs.popupEnabled || (chatPrefs.dndInGame && !stageViewEl.hidden)) {
        showToast(`📩 收到 ${req.fromNick} (@${req.fromUsername}) 的好友申请`);
      }
    },
    onFriendAccepted: (fr) => {
      if (chatPrefs.chatSound) sfx.play("win");
      showToast(`🎉 ${fr.nick} (@${fr.username}) 同意了你的好友申请！`);
    },
    onFriendRejected: (info) => {
      showToast(`ℹ️ ${info.nick || info.username} 婉拒了你的好友申请，现可重新发送`);
    },
    onIncomingDm: (peerLower, msg) => {
      if (chatPrefs.chatSound) sfx.play("click");
      if (socialModalEl.hidden || activeSocialTab !== "chat" || activeDmPeerLower !== peerLower) {
        showDmFloatingPopup(peerLower, msg);
      }
    }
  });
}

// ===== Gate & Auth Event Bindings =====
function tryUnlockFromGate() {
  if (verifyBattlePass(lockInputEl.value)) {
    markBattleUnlocked();
    lockErrEl.hidden = true;
    sfx.play("score");
    initSocialEngine();
    if (social.getCurrentMember()) enterArcadeWorkspace();
    else showAuthScreen();
  } else {
    lockErrEl.hidden = false;
    lockInputEl.select();
    sfx.play("alarm");
  }
}

document.getElementById("btn-lock-unlock").onclick = tryUnlockFromGate;
lockInputEl.onkeydown = (e) => { if (e.key === "Enter") tryUnlockFromGate(); };
document.getElementById("btn-lock-back-main").onclick = () => { window.location.href = "./index.html"; };
document.getElementById("btn-auth-back-main").onclick = () => { window.location.href = "./index.html"; };

authTabLoginEl.onclick = () => {
  authTabLoginEl.classList.add("active");
  authTabRegEl.classList.remove("active");
  authLoginPaneEl.hidden = false;
  authRegPaneEl.hidden = true;
  authErrEl.hidden = true;
};
authTabRegEl.onclick = () => {
  authTabRegEl.classList.add("active");
  authTabLoginEl.classList.remove("active");
  authRegPaneEl.hidden = false;
  authLoginPaneEl.hidden = true;
  authErrEl.hidden = true;
};

async function handleMemberLogin() {
  const btn = document.getElementById("btn-member-login");
  const origLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "⏳ 正在验证云端账号...";
  try {
    authErrEl.hidden = true;
    await social.login({
      username: document.getElementById("login-username").value,
      password: document.getElementById("login-password").value
    });
    sfx.play("score");
    refreshAuthCloudStatus();
    enterArcadeWorkspace();
  } catch (err) {
    if (err?.isCloudOffline) {
      applyCloudStatusState(false, "⚠️ 暂无法直连云端（国内网络访问 *.workers.dev 受限或超时）");
    }
    authErrEl.textContent = err.message;
    authErrEl.hidden = false;
    sfx.play("alarm");
  } finally {
    btn.disabled = false;
    btn.textContent = origLabel;
  }
}

async function handleMemberRegister() {
  const btn = document.getElementById("btn-member-register");
  const origLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = "⏳ 正在注册并写入云端...";
  try {
    authErrEl.hidden = true;
    const p1 = document.getElementById("reg-password").value;
    const p2 = document.getElementById("reg-password2").value;
    if (p1 !== p2) throw new Error("两次输入的密码不一致");
    await social.register({
      username: document.getElementById("reg-username").value,
      nick: document.getElementById("reg-nick").value,
      avatar: document.getElementById("reg-avatar").value,
      password: p1
    });
    sfx.play("win");
    enterArcadeWorkspace();
  } catch (err) {
    authErrEl.textContent = err.message;
    authErrEl.hidden = false;
    sfx.play("alarm");
  } finally {
    btn.disabled = false;
    btn.textContent = origLabel;
  }
}

document.getElementById("btn-member-login").onclick = handleMemberLogin;
document.getElementById("login-password").onkeydown = (e) => { if (e.key === "Enter") handleMemberLogin(); };
document.getElementById("btn-member-register").onclick = handleMemberRegister;
document.getElementById("reg-password2").onkeydown = (e) => { if (e.key === "Enter") handleMemberRegister(); };

if (btnCloudRetryEl) {
  btnCloudRetryEl.onclick = async () => {
    btnCloudRetryEl.disabled = true;
    authErrEl.hidden = true;
    try { await refreshAuthCloudStatus(); } finally { btnCloudRetryEl.disabled = false; }
  };
}
if (btnOfflineEnterEl) {
  btnOfflineEnterEl.onclick = async () => {
    btnOfflineEnterEl.disabled = true;
    try {
      authErrEl.hidden = true;
      await social.loginOfflineTemp({
        username: document.getElementById("login-username").value,
        password: document.getElementById("login-password").value
      });
      sfx.play("score");
      enterArcadeWorkspace();
      showToast("🎮 已以离线/局域网模式进入，云端恢复后将自动同步");
    } catch (err) {
      authErrEl.textContent = err.message;
      authErrEl.hidden = false;
      sfx.play("alarm");
    } finally {
      btnOfflineEnterEl.disabled = false;
    }
  };
}
if (btnCloudSaveEl) {
  btnCloudSaveEl.onclick = async () => {
    try {
      authErrEl.hidden = true;
      social.setCloudApiBase?.(authCloudUrlInputEl?.value || "");
      await refreshAuthCloudStatus();
    } catch (err) {
      authErrEl.textContent = err.message;
      authErrEl.hidden = false;
    }
  };
}
if (btnCloudResetEl) {
  btnCloudResetEl.onclick = async () => {
    authErrEl.hidden = true;
    if (authCloudUrlInputEl) authCloudUrlInputEl.value = "";
    social.setCloudApiBase?.("");
    await refreshAuthCloudStatus();
  };
}

// ===== Lobby, Game & MP Events =====
document.querySelectorAll("#lobby-cats .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeCat = btn.dataset.cat || "all";
    document.querySelectorAll("#lobby-cats .cat-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderLobby();
  };
});
document.getElementById("lobby-game-search")?.addEventListener("input", renderLobby);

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
      showToast("⏳ 当前房间仅 1 人，先点击「✉️ 邀好友」等好友进房后再开局！");
      btnOverlayInviteEl?.focus();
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
  const isWide = stageViewEl.classList.toggle("is-solo-wide");
  if (!isWide) {
    lastPresenceSig = "";
    if (lastPresenceData) renderPresence(lastPresenceData);
  }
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
function openSocialModal(tab) {
  if (tab) activeSocialTab = tab;
  socialModalEl.hidden = false;
  renderSocialModal();
  social.pullCloudSocial();
  social.refreshCloudMembers(friendSearchInputEl.value);
}

btnOverlayInviteEl && (btnOverlayInviteEl.onclick = () => openSocialModal("friends"));
btnOverlayNudgeEl && (btnOverlayNudgeEl.onclick = () => {
  const me = net?.getMe();
  net?.sendAction({ type: "hub_nudge", avatar: me?.avatar || "⚡" }, { reliable: true });
  spawnEmoteFloat("👋 已催促房主开局！", me?.avatar || "⚡", false);
  showToast("👋 已提醒房主点击开始对局！");
  sfx.play("emote");
});
btnOverlayWarmupEl && (btnOverlayWarmupEl.onclick = () => {
  warmupBypassWait = true;
  syncStageMpOverlays();
  sfx.play("click");
});

document.querySelectorAll("#vs-emote-btns .emote-btn").forEach((btn) => {
  btn.onclick = () => {
    const txt = btn.dataset.emote || btn.textContent || "🔥";
    const me = net?.getMe();
    spawnEmoteFloat(txt, me?.avatar || "⚡", false);
    sfx.play("emote");
    net?.sendAction({ type: "hub_emote", text: txt, avatar: me?.avatar || "⚡" }, { reliable: true });
    appendChatLine({ avatar: me?.avatar || "⚡", fromNick: me?.nick || "我", text: txt });
  };
});

document.getElementById("btn-mp-create").onclick = async () => {
  if (!currentGameId) return;
  try {
    warmupBypassWait = false;
    const meta = GAMES_CATALOG.find((g) => g.id === currentGameId);
    const room = await net.createRoom(currentGameId, meta?.maxPlayers || 2);
    appendChatLine({ avatar: "⚡", fromNick: "系统", text: `已在虚拟局域网创建房号 ${room.code}，所有人均可看见并一键加入！` });
    sfx.play("score");
  } catch (err) {
    showToast("❌ " + err.message);
  }
};

document.getElementById("btn-mp-quick").onclick = async () => {
  if (!currentGameId) return;
  try {
    warmupBypassWait = false;
    const room = await net.joinRoom("", currentGameId, true);
    appendChatLine({ avatar: "🎯", fromNick: "系统", text: `成功匹配进入房间 ${room.code}` });
    sfx.play("score");
  } catch (err) {
    showToast("ℹ️ " + err.message);
  }
};

document.getElementById("btn-mp-join").onclick = async () => {
  const code = document.getElementById("mp-room-code-input").value.trim().toUpperCase();
  if (!code) return;
  await quickJumpToRoom(code, "");
};

btnMpStartEl.onclick = startOrRestartRoom;

document.getElementById("btn-mp-leave").onclick = async () => {
  await net.leaveRoom();
};

document.getElementById("btn-mp-invite-friend").onclick = () => openSocialModal("friends");
document.getElementById("btn-mp-copy-code")?.addEventListener("click", async () => {
  const code = mpRoomCodeEl?.textContent?.trim();
  if (!code || code === "----") return;
  try {
    await navigator.clipboard?.writeText(code);
    showToast(`📋 已复制房号 ${code}，发给好友即可进房`);
  } catch (_e) {
    showToast(`📌 当前房号：${code}`);
  }
});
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

async function sendChatNow() {
  const input = document.getElementById("mp-chat-input");
  const txt = input.value.trim();
  if (!txt) return;
  input.value = "";
  await net.sendChat(txt);
}
document.getElementById("btn-mp-chat-send").onclick = sendChatNow;
document.getElementById("mp-chat-input").onkeydown = (e) => { if (e.key === "Enter") sendChatNow(); };

// ===== Social Modal Events =====
document.getElementById("btn-open-social").onclick = () => openSocialModal();
document.getElementById("btn-close-social").onclick = () => { socialModalEl.hidden = true; };
socialModalEl.onclick = (e) => { if (e.target === socialModalEl) socialModalEl.hidden = true; };

document.querySelectorAll("#social-tabs .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeSocialTab = btn.dataset.stab || "friends";
    renderSocialModal();
  };
});

let cloudSearchTimer = null;
friendSearchInputEl.oninput = () => {
  renderSocialModal();
  clearTimeout(cloudSearchTimer);
  cloudSearchTimer = setTimeout(() => {
    social.refreshCloudMembers(friendSearchInputEl.value);
  }, 220);
};

function sendCurrentDm() {
  const friends = social.getFriends();
  const activeFriend = friends.find((f) => f.userLower === activeDmPeerLower);
  if (!activeFriend) return;
  const txt = dmInputEl.value.trim();
  if (!txt) return;
  dmInputEl.value = "";
  social.sendDirectMessage(activeFriend.username, txt);
  sfx.play("click");
}
btnDmSendEl.onclick = sendCurrentDm;
dmInputEl.onkeydown = (e) => {
  if (chatPrefs.sendShortcut === "ctrl_enter") {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      sendCurrentDm();
    }
  } else if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendCurrentDm();
  }
};
btnDmInviteRoomEl.onclick = () => {
  const r = net?.getRoom();
  const activeFriend = social.getFriends().find((f) => f.userLower === activeDmPeerLower);
  if (!r || !activeFriend) return;
  social.sendDirectMessage(activeFriend.username, "", { code: r.code, gameId: r.gameId, gameName: gameLabel(r.gameId) });
  sfx.play("score");
};
document.getElementById("btn-open-chat-settings")?.addEventListener("click", () => {
  activeSocialTab = "settings";
  renderSocialModal();
});

function updateChatPref(patch) {
  chatPrefs = { ...chatPrefs, ...patch };
  saveChatPrefs(chatPrefs);
  syncChatPrefsUi();
}
chatPrefPopupEl?.addEventListener("change", () => updateChatPref({ popupEnabled: chatPrefPopupEl.checked }));
chatPrefSoundEl?.addEventListener("change", () => updateChatPref({ chatSound: chatPrefSoundEl.checked }));
chatPrefPrivacyEl?.addEventListener("change", () => updateChatPref({ privacyPreview: chatPrefPrivacyEl.checked }));
chatPrefDndEl?.addEventListener("change", () => updateChatPref({ dndInGame: chatPrefDndEl.checked }));
chatPrefDurationEl?.addEventListener("change", () => updateChatPref({ popupDurationSec: Number(chatPrefDurationEl.value) }));
chatPrefShortcutEl?.addEventListener("change", () => updateChatPref({ sendShortcut: chatPrefShortcutEl.value }));
document.getElementById("btn-clear-all-dms")?.addEventListener("click", () => {
  if (!confirm("确定要清空本地保存的全部好友聊天记录吗？")) return;
  social.clearAllMessages();
  showToast("🗑 已清空本地好友聊天记录");
});
syncChatPrefsUi();

// ===== Settings Modal & Return to Main =====
document.getElementById("btn-battle-settings").onclick = () => { settingsModalEl.hidden = false; };
document.getElementById("btn-close-battle-settings").onclick = () => { settingsModalEl.hidden = true; };
settingsModalEl.onclick = (e) => { if (e.target === settingsModalEl) settingsModalEl.hidden = true; };

document.getElementById("btn-back-main").onclick = () => {
  net?.destroy();
  window.location.href = "./index.html";
};

document.getElementById("btn-save-profile").onclick = async () => {
  const mem = await social.updateCurrentProfile({
    nick: setNickEl.value,
    avatar: setAvatarEl.value
  });
  if (mem) {
    syncMemberHeader();
    net?.updateProfile({ username: mem.username, nick: mem.nick, avatar: mem.avatar });
    sfx.play("click");
    showToast("✅ 会员显示资料已更新");
  }
};

setSfxEl.onchange = () => {
  sfx.setEnabled(setSfxEl.checked);
  if (setSfxEl.checked) sfx.play("click");
};

document.getElementById("btn-member-logout").onclick = () => {
  settingsModalEl.hidden = true;
  social.logout();
  net?.destroy();
  net = null;
  netStarted = false;
  showAuthScreen();
};

document.getElementById("btn-relock-battle").onclick = () => {
  clearBattleUnlock();
  settingsModalEl.hidden = true;
  battleAppEl.hidden = true;
  authScreenEl.hidden = true;
  lockInputEl.value = "";
  lockScreenEl.hidden = false;
  lockInputEl.focus();
};

window.addEventListener("beforeunload", () => {
  net?.destroy();
});

// Boot gate
if (isBattleUnlocked()) {
  initSocialEngine();
  if (social.getCurrentMember()) enterArcadeWorkspace();
  else showAuthScreen();
} else {
  lockScreenEl.hidden = false;
  setTimeout(() => lockInputEl.focus(), 50);
}
