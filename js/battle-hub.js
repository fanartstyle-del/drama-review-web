import {
  clearBattleUnlock,
  isBattleUnlocked,
  markBattleUnlocked,
  verifyBattlePass
} from "./battle-auth.js";
import { sfx } from "./battle-sfx.js";
import { createBattleNet } from "./battle-net.js";
import { createBattleSocial } from "./battle-social.js";
import { SOLO_GAMES } from "./games-solo.js";
import { MP_GAMES } from "./games-mp.js";
import { GAMES_3D } from "./games-3d.js";
import { GAMES_PIXEL } from "./games-pixel.js";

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
  { id: "suika", name: "合成大西瓜", icon: "🍉", cats: ["solo"], mp: false, maxPlayers: 1, desc: "Q弹水晶果冻质感，支持点击单投或鼠标长按连续投放合成大西瓜，极度解压！" },
  { id: "g2048", name: "2048 经典滑动", icon: "🔢", cats: ["solo", "puzzle"], mp: false, maxPlayers: 1, desc: "滑动方块加倍合成 2048，支持手势触屏与单步撤销。" },
  { id: "minesweeper", name: "经典扫雷 Pro", icon: "💣", cats: ["solo", "puzzle"], mp: false, maxPlayers: 1, desc: "初/中/高级棋盘切换，首击安全区+插旗模式+快捷扫周围。" },
  { id: "flappy", name: "像素飞鸟冲刺", icon: "🐦", cats: ["solo", "mp"], mp: true, maxPlayers: 2, desc: "极简霓虹飞鸟穿管挑战，支持虚拟局域网玩家同场计分 PK！" },
  { id: "tetris", name: "俄罗斯方块对战", icon: "🧱", cats: ["solo", "mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7-Bag + 暂存(Hold) + 阴影落点，联机消2行以上给对手送垃圾行！" },
  { id: "snake", name: "贪吃蛇大作战", icon: "🐍", cats: ["mp"], mp: true, maxPlayers: 2, desc: "吃黄金果加速冲刺，可离线对抗 AI 蛇，或联机双蛇抢食对决！" },
  { id: "gomoku", name: "五子棋对决", icon: "⚫", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "15×15 经典木纹棋盘，内置攻防评分 AI，也可跨网 1v1 联机对弈。" },
  { id: "pong", name: "霓虹光速弹球", icon: "🏓", cats: ["mp"], mp: true, maxPlayers: 2, desc: "三档 AI 守门 + 实时双拍光速对轰，7 分定胜负！" },
  { id: "connect4", name: "超级四子棋", icon: "🔴", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7×6 立体重力四连棋，搭载 Alpha-Beta 策略 AI 与双人联机。" },
  { id: "reflex", name: "极速反应抢点", icon: "🎯", cats: ["mp"], mp: true, maxPlayers: 2, desc: "10 轮毫秒反应靶心抢点，避开红色陷阱，联机同屏比谁手更快！" },
  // 5 真 3D 立体游戏
  { id: "doom3d", name: "3D 迷宫射击", icon: "🔫", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "真光线投射 3D 第一人称迷宫 FPS，Z-Buffer 立体怪潮 + 雷达，支持联机击杀 PK！" },
  { id: "tunnel3d", name: "3D 赛博极速隧道", icon: "🚀", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "3D 透视旋转光环隧道极速穿行，收集蓝色晶体并刷新跨网极速记录！" },
  { id: "stack3d", name: "3D 立体叠叠乐", icon: "🏗️", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "等轴测 3D 三面受光彩虹高塔，精准落块触发完美扩宽连击与高度 PK！" },
  { id: "racer3d", name: "3D 复古霓虹赛车", icon: "🏎️", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "经典 OutRun 伪 3D 弯道竞速，Shift 氮气飙到 320km/h，闪避霓虹车流！" },
  { id: "voxel3d", name: "3D 霓虹斜坡滚球", icon: "🧊", engine: "3d", cats: ["3d", "solo", "mp"], mp: true, maxPlayers: 2, desc: "透视网格 3D 斜坡极速滚球跑酷，腾空跳跃跨过红柱与绿加速板！" },
  // 5 复古像素热门游戏
  { id: "dino_px", name: "像素恐龙狂奔 Pro", icon: "🦖", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, desc: "8-bit 像素恐龙支持二段跳与下蹲躲翼龙，昼夜交替极速狂奔 PK！" },
  { id: "invaders_px", name: "像素太空侵略者", icon: "👾", engine: "pixel", cats: ["pixel", "solo"], mp: false, maxPlayers: 1, desc: "经典点阵外星舰队 + 可打穿掩体 + 三向散弹道具与红色飞碟 UFO！" },
  { id: "breakout_px", name: "像素炫彩打砖块", icon: "🧱", engine: "pixel", cats: ["pixel", "solo"], mp: false, maxPlayers: 1, desc: "像素砖墙闯关，随机掉落宽板(W)、多球分裂(M)、穿甲火球(F)！" },
  { id: "tank_px", name: "像素坦克大战 1990", icon: "🚜", engine: "pixel", cats: ["pixel", "mp"], mp: true, maxPlayers: 2, desc: "致敬经典红砖钢板守老鹰基地战场，支持跨网/P2P 双人协同开炮！" },
  { id: "survivor_px", name: "像素肉鸽割草", icon: "⚔️", engine: "pixel", cats: ["pixel", "solo", "mp"], mp: true, maxPlayers: 2, desc: "爆爽像素幸存者！自动放飞刀+环绕光刃+落雷，升级三选一割草无双！" }
];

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

async function quickJumpToRoom(code, gameId) {
  try {
    if (gameId && currentGameId !== gameId) {
      await openGame(gameId);
    }
    await net.joinRoom(code, gameId, false);
    sfx.play("score");
    showToast(`⚡ 已加入房间 ${code}`);
  } catch (err) {
    showToast("❌ " + err.message);
  }
}

function renderLobby() {
  gameGridEl.innerHTML = "";
  const kw = (document.getElementById("lobby-game-search")?.value || "").trim().toLowerCase();
  const list = GAMES_CATALOG.filter((g) => {
    if (activeCat !== "all" && !g.cats.includes(activeCat)) return false;
    if (kw && !g.name.toLowerCase().includes(kw) && !g.desc.toLowerCase().includes(kw) && !g.id.toLowerCase().includes(kw)) return false;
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
    card.innerHTML = `
      <div class="gc-top">
        <span class="gc-icon">${g.icon}</span>
        <div class="gc-tags">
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
  const users = pres?.users || [];
  const rooms = pres?.rooms || [];
  const roomsMap = new Map(rooms.map((r) => [r.code, r]));
  const count = pres?.onlineCount || users.length || 1;
  onlineCountEl.textContent = `虚拟局域网在线 ${count} 人`;
  mpUsersCountEl.textContent = String(count);

  const me = net?.getMe();

  // Lobby live status strip (shows username, game & room + 1-click join)
  if (lobbyOnlineListEl) {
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

  // Lobby open rooms bar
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

  if (!socialModalEl.hidden) renderSocialModal();
}

function renderRoomState(room) {
  const me = net?.getMe();
  if (!room) {
    mpRoomControlsEl.hidden = false;
    mpRoomBoxEl.hidden = true;
    return;
  }
  mpRoomControlsEl.hidden = true;
  mpRoomBoxEl.hidden = false;
  mpRoomCodeEl.textContent = room.code;
  mpRoomStatusEl.textContent = room.status === "playing" ? "对战中" : `等待中 (${room.players.length}/${room.maxPlayers})`;
  mpRoomPlayersEl.innerHTML = "";
  room.players.forEach((p, idx) => {
    const row = document.createElement("div");
    row.className = "mp-player-item";
    row.innerHTML = `<span>${escHtml(p.avatar)} ${escHtml(p.nick)}${me && p.id === me.id ? " (我)" : ""}</span><span>${idx === 0 ? "👑 房主" : "玩家 2"}</span>`;
    mpRoomPlayersEl.appendChild(row);
  });
  const amHost = me && room.hostId === me.id;
  btnMpStartEl.style.display = amHost ? "" : "none";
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
  destroyActiveGame();
  currentGameId = gameId;
  lobbyViewEl.hidden = true;
  stageViewEl.hidden = false;
  btnLobbyBackEl.hidden = false;
  stageTitleEl.textContent = `${meta.icon} ${meta.name}`;
  stageBestEl.textContent = `最高分 ${getBestScore(gameId)}`;

  net?.updateProfile({ gameId });

  const mountFn = GAMES_3D[gameId] || GAMES_PIXEL[gameId] || MP_GAMES[gameId] || SOLO_GAMES[gameId];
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
      const me = net?.getMe();
      if (!r || !me) return 0;
      const idx = r.players.findIndex((p) => p.id === me.id);
      return idx >= 0 ? idx : 0;
    },
    onScore: (score, key = gameId) => {
      const best = setBestScore(key, score);
      stageBestEl.textContent = `最高分 ${best}`;
    },
    setStatus: (txt) => { stageStatusEl.textContent = txt; },
    setHint: (txt) => { stageHintEl.textContent = txt; }
  };

  activeInstance = mountFn(gameMountEl, ctx);
  sfx.play("click");
}

function backToLobby() {
  destroyActiveGame();
  currentGameId = "";
  stageViewEl.hidden = true;
  lobbyViewEl.hidden = false;
  btnLobbyBackEl.hidden = true;
  net?.updateProfile({ gameId: "" });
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
        mpModeTagEl.textContent = st.mode === "vlan" ? "虚拟局域网" : (st.mode === "site-server" ? "本机服务器" : "离线/P2P");
      }
    },
    onPresence: renderPresence,
    onRoom: renderRoomState,
    onStart: (info) => {
      if (info?.gameId && currentGameId !== info.gameId) {
        openGame(info.gameId).then(() => activeInstance?.onNetStart?.(info.seed, info.room?.players || [], 0));
      } else {
        activeInstance?.onNetStart?.(info.seed, info.room?.players || [], 0);
      }
      sfx.play("score");
    },
    onAction: (msg) => activeInstance?.onNetAction?.(msg),
    onChat: appendChatLine
  });

  social.bindNet(net);
  await net.connect();
}

function showAuthScreen() {
  lockScreenEl.hidden = true;
  battleAppEl.hidden = true;
  authErrEl.hidden = true;
  authScreenEl.hidden = false;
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
  try {
    authErrEl.hidden = true;
    await social.login({
      username: document.getElementById("login-username").value,
      password: document.getElementById("login-password").value
    });
    sfx.play("score");
    enterArcadeWorkspace();
  } catch (err) {
    authErrEl.textContent = err.message;
    authErrEl.hidden = false;
    sfx.play("alarm");
  }
}

async function handleMemberRegister() {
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
  }
}

document.getElementById("btn-member-login").onclick = handleMemberLogin;
document.getElementById("login-password").onkeydown = (e) => { if (e.key === "Enter") handleMemberLogin(); };
document.getElementById("btn-member-register").onclick = handleMemberRegister;
document.getElementById("reg-password2").onkeydown = (e) => { if (e.key === "Enter") handleMemberRegister(); };

// ===== Lobby, Game & MP Events =====
document.querySelectorAll("#lobby-cats .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeCat = btn.dataset.cat || "all";
    document.querySelectorAll("#lobby-cats .cat-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderLobby();
  };
});
document.getElementById("lobby-game-search")?.addEventListener("input", renderLobby);

btnLobbyBackEl.onclick = backToLobby;
document.getElementById("btn-stage-lobby").onclick = backToLobby;
document.getElementById("btn-stage-restart").onclick = () => {
  activeInstance?.reset?.();
  sfx.play("click");
};

document.getElementById("btn-mp-create").onclick = async () => {
  if (!currentGameId) return;
  try {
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

btnMpStartEl.onclick = async () => {
  try {
    await net.startRoom();
  } catch (err) {
    showToast("❌ " + err.message);
  }
};

document.getElementById("btn-mp-leave").onclick = async () => {
  await net.leaveRoom();
};

document.getElementById("btn-mp-invite-friend").onclick = () => {
  activeSocialTab = "friends";
  socialModalEl.hidden = false;
  renderSocialModal();
};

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
document.getElementById("btn-open-social").onclick = () => {
  socialModalEl.hidden = false;
  renderSocialModal();
};
document.getElementById("btn-close-social").onclick = () => { socialModalEl.hidden = true; };
socialModalEl.onclick = (e) => { if (e.target === socialModalEl) socialModalEl.hidden = true; };

document.querySelectorAll("#social-tabs .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeSocialTab = btn.dataset.stab || "friends";
    renderSocialModal();
  };
});

friendSearchInputEl.oninput = () => renderSocialModal();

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
