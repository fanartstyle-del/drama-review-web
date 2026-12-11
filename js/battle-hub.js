import {
  changeBattlePass,
  clearBattleUnlock,
  isBattleUnlocked,
  markBattleUnlocked,
  resetBattlePass,
  verifyBattlePass
} from "./battle-auth.js";
import { sfx } from "./battle-sfx.js";
import { createBattleNet } from "./battle-net.js";
import { SOLO_GAMES } from "./games-solo.js";
import { MP_GAMES } from "./games-mp.js";

const PROFILE_KEY = "drama_battle_profile_v1";
const BEST_KEY_PREFIX = "drama_battle_best_v1_";

const GAMES_CATALOG = [
  { id: "suika", name: "合成大西瓜", icon: "🍉", cats: ["solo"], mp: false, maxPlayers: 1, desc: "物理碰撞圆滚滚水果合成终极大西瓜，极度解压上头！" },
  { id: "g2048", name: "2048 经典滑动", icon: "🔢", cats: ["solo", "puzzle"], mp: false, maxPlayers: 1, desc: "滑动方块加倍合成 2048，支持手势触屏与单步撤销。" },
  { id: "minesweeper", name: "经典扫雷 Pro", icon: "💣", cats: ["solo", "puzzle"], mp: false, maxPlayers: 1, desc: "初/中/高级棋盘切换，首击安全区+插旗模式+快捷扫周围。" },
  { id: "flappy", name: "像素飞鸟冲刺", icon: "🐦", cats: ["solo", "mp"], mp: true, maxPlayers: 2, desc: "极简霓虹飞鸟穿管挑战，支持本站玩家同场计分 PK！" },
  { id: "tetris", name: "俄罗斯方块对战", icon: "🧱", cats: ["solo", "mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7-Bag + 暂存(Hold) + 阴影落点，联机消2行以上给对手送垃圾行！" },
  { id: "snake", name: "贪吃蛇大作战", icon: "🐍", cats: ["mp"], mp: true, maxPlayers: 2, desc: "吃黄金果加速冲刺，可离线对抗 AI 蛇，或联机双蛇抢食对决！" },
  { id: "gomoku", name: "五子棋对决", icon: "⚫", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "15×15 经典木纹棋盘，内置攻防评分 AI，也可本站 1v1 联机对弈。" },
  { id: "pong", name: "霓虹光速弹球", icon: "🏓", cats: ["mp"], mp: true, maxPlayers: 2, desc: "三档 AI 守门 + 本站玩家实时双拍光速对轰，7 分定胜负！" },
  { id: "connect4", name: "超级四子棋", icon: "🔴", cats: ["mp", "puzzle"], mp: true, maxPlayers: 2, desc: "7×6 立体重力四连棋，搭载 Alpha-Beta 策略 AI 与双人联机。" },
  { id: "reflex", name: "极速反应抢点", icon: "🎯", cats: ["mp"], mp: true, maxPlayers: 2, desc: "10 轮毫秒反应靶心抢点，避开红色陷阱，联机同屏比谁手更快！" }
];

function loadProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    return {
      nick: String(raw.nick || "").trim() || `战士${Math.floor(100 + Math.random() * 899)}`,
      avatar: raw.avatar || "⚡"
    };
  } catch (_e) {
    return { nick: `战士${Math.floor(100 + Math.random() * 899)}`, avatar: "⚡" };
  }
}

function saveProfile(p) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch (_e) {}
}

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
    try {
      localStorage.setItem(BEST_KEY_PREFIX + gameId, String(score));
    } catch (_e) {}
    return score;
  }
  return prev;
}

let profile = loadProfile();
let net = null;
let activeCat = "all";
let currentGameId = "";
let activeInstance = null;

// DOM elements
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

const settingsModalEl = document.getElementById("battle-settings-modal");
const setNickEl = document.getElementById("set-nick-input");
const setAvatarEl = document.getElementById("set-avatar-select");
const setSfxEl = document.getElementById("set-sfx-toggle");
const setOldPassEl = document.getElementById("set-old-pass");
const setNewPassEl = document.getElementById("set-new-pass");
const setPassMsgEl = document.getElementById("set-pass-msg");

function escHtml(s) {
  return String(s || "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch]));
}

function appendChatLine(msg) {
  const row = document.createElement("div");
  row.innerHTML = `<span style="color:#7dd3fc">${escHtml(msg.avatar || "")} ${escHtml(msg.fromNick || "玩家")}</span>: ${escHtml(msg.text || "")}`;
  mpChatLogEl.appendChild(row);
  mpChatLogEl.scrollTop = mpChatLogEl.scrollHeight;
}

function renderLobby() {
  gameGridEl.innerHTML = "";
  const list = GAMES_CATALOG.filter((g) => activeCat === "all" || g.cats.includes(activeCat));
  for (const g of list) {
    const best = getBestScore(g.id);
    const card = document.createElement("div");
    card.className = "game-card";
    card.dataset.gameId = g.id;
    card.innerHTML = `
      <div class="gc-top">
        <span class="gc-icon">${g.icon}</span>
        <div class="gc-tags">
          ${g.mp ? `<span class="gc-tag mp">⚔️ 支持本站联机</span>` : `<span class="gc-tag">🔥 离线单人</span>`}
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
  const count = pres?.onlineCount || 1;
  onlineCountEl.textContent = `本站在线 ${count} 人`;
  mpUsersCountEl.textContent = String(count);

  mpOnlineUsersEl.innerHTML = "";
  const me = net?.getMe();
  for (const u of pres?.users || []) {
    const r = document.createElement("div");
    r.className = "mp-user-row";
    const gameName = GAMES_CATALOG.find((x) => x.id === u.gameId)?.name || "大厅挑选中";
    r.innerHTML = `<span>${escHtml(u.avatar)} ${escHtml(u.nick)}${me && u.id === me.id ? " (我)" : ""}</span><span>${escHtml(gameName)}</span>`;
    mpOnlineUsersEl.appendChild(r);
  }

  const rooms = (pres?.rooms || []).filter((r) => r.players.length < r.maxPlayers);
  if (rooms.length > 0) {
    openRoomsBarEl.hidden = false;
    openRoomsListEl.innerHTML = "";
    for (const rm of rooms) {
      const g = GAMES_CATALOG.find((x) => x.id === rm.gameId);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "or-chip";
      chip.textContent = `${g?.icon || "🎮"} ${g?.name || rm.gameId} · 房号 ${rm.code} (${rm.players.length}/${rm.maxPlayers}) 点此加入`;
      chip.onclick = async () => {
        try {
          if (currentGameId !== rm.gameId) await openGame(rm.gameId);
          await net.joinRoom(rm.code);
          sfx.play("score");
        } catch (err) {
          alert(err.message);
        }
      };
      openRoomsListEl.appendChild(chip);
    }
  } else {
    openRoomsBarEl.hidden = true;
  }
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

  const mountFn = MP_GAMES[gameId] || SOLO_GAMES[gameId];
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

async function startBoot() {
  lockScreenEl.hidden = true;
  battleAppEl.hidden = false;

  setNickEl.value = profile.nick;
  setAvatarEl.value = profile.avatar;
  setSfxEl.checked = sfx.isEnabled();

  renderLobby();

  net = createBattleNet({
    nick: profile.nick,
    avatar: profile.avatar,
    onStatus: (st) => {
      netPillEl.textContent = st.connected ? `🟢 ${st.label}` : `🟡 ${st.label}`;
      netPillEl.classList.toggle("ok", !!st.connected);
      mpModeTagEl.textContent = st.mode === "site-server" ? "本站服务器" : (st.mode === "p2p" ? "P2P直连" : "同源直连");
    },
    onPresence: renderPresence,
    onRoom: (room) => {
      renderRoomState(room);
    },
    onStart: (info) => {
      if (info?.gameId && currentGameId !== info.gameId) {
        openGame(info.gameId).then(() => {
          activeInstance?.onNetStart?.(info.seed, info.room?.players || [], 0);
        });
      } else {
        activeInstance?.onNetStart?.(info.seed, info.room?.players || [], 0);
      }
      sfx.play("score");
    },
    onAction: (msg) => {
      activeInstance?.onNetAction?.(msg);
    },
    onChat: appendChatLine
  });

  await net.connect();
}

// ===== Event Bindings =====
function tryUnlockFromGate() {
  const val = lockInputEl.value;
  if (verifyBattlePass(val)) {
    markBattleUnlocked();
    lockErrEl.hidden = true;
    sfx.play("score");
    startBoot();
  } else {
    lockErrEl.hidden = false;
    lockInputEl.select();
    sfx.play("alarm");
  }
}

document.getElementById("btn-lock-unlock").onclick = tryUnlockFromGate;
lockInputEl.onkeydown = (e) => { if (e.key === "Enter") tryUnlockFromGate(); };
document.getElementById("btn-lock-back-main").onclick = () => { window.location.href = "./index.html"; };

document.querySelectorAll("#lobby-cats .cat-btn").forEach((btn) => {
  btn.onclick = () => {
    activeCat = btn.dataset.cat || "all";
    document.querySelectorAll("#lobby-cats .cat-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderLobby();
  };
});

btnLobbyBackEl.onclick = backToLobby;
document.getElementById("btn-stage-lobby").onclick = backToLobby;
document.getElementById("btn-stage-restart").onclick = () => {
  activeInstance?.reset?.();
  sfx.play("click");
};

// Multiplayer actions
document.getElementById("btn-mp-create").onclick = async () => {
  if (!currentGameId) return;
  try {
    const meta = GAMES_CATALOG.find((g) => g.id === currentGameId);
    const room = await net.createRoom(currentGameId, meta?.maxPlayers || 2);
    appendChatLine({ avatar: "⚡", fromNick: "系统", text: `已创建联机房 ${room.code}，等待同站伙伴加入...` });
    sfx.play("score");
  } catch (err) {
    alert(err.message);
  }
};

document.getElementById("btn-mp-quick").onclick = async () => {
  if (!currentGameId) return;
  try {
    const room = await net.joinRoom("", currentGameId, true);
    appendChatLine({ avatar: "🎯", fromNick: "系统", text: `成功匹配进入房间 ${room.code}` });
    sfx.play("score");
  } catch (err) {
    alert(err.message);
  }
};

document.getElementById("btn-mp-join").onclick = async () => {
  const code = document.getElementById("mp-room-code-input").value.trim().toUpperCase();
  if (!code) return;
  try {
    const room = await net.joinRoom(code, currentGameId, false);
    if (room.gameId && room.gameId !== currentGameId) await openGame(room.gameId);
    sfx.play("score");
  } catch (err) {
    alert(err.message);
  }
};

btnMpStartEl.onclick = async () => {
  try {
    await net.startRoom();
  } catch (err) {
    alert(err.message);
  }
};

document.getElementById("btn-mp-leave").onclick = async () => {
  await net.leaveRoom();
};

// P2P static fallback helpers
const p2pTokenBoxEl = document.getElementById("p2p-token-box");
const p2pStatusEl = document.getElementById("p2p-status");
document.getElementById("btn-p2p-offer").onclick = async () => {
  try {
    p2pStatusEl.textContent = "正在生成本网站 P2P 邀请码...";
    const tok = await net.createP2POffer(currentGameId);
    p2pTokenBoxEl.value = tok;
    p2pStatusEl.textContent = "已生成！复制全部编码发给同样打开本网站的好友";
  } catch (err) {
    p2pStatusEl.textContent = "失败: " + err.message;
  }
};
document.getElementById("btn-p2p-accept").onclick = async () => {
  try {
    p2pStatusEl.textContent = "正在生成应答码...";
    const res = await net.acceptP2POffer(p2pTokenBoxEl.value);
    p2pTokenBoxEl.value = res.answerToken;
    p2pStatusEl.textContent = "应答码已生成，发回给房主填入第 3 步即完成直连";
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

// Chat
async function sendChatNow() {
  const input = document.getElementById("mp-chat-input");
  const txt = input.value.trim();
  if (!txt) return;
  input.value = "";
  await net.sendChat(txt);
}
document.getElementById("btn-mp-chat-send").onclick = sendChatNow;
document.getElementById("mp-chat-input").onkeydown = (e) => { if (e.key === "Enter") sendChatNow(); };

// Settings modal & Return to Main Page
document.getElementById("btn-battle-settings").onclick = () => {
  settingsModalEl.hidden = false;
};
document.getElementById("btn-close-battle-settings").onclick = () => {
  settingsModalEl.hidden = true;
};
settingsModalEl.onclick = (e) => {
  if (e.target === settingsModalEl) settingsModalEl.hidden = true;
};

document.getElementById("btn-back-main").onclick = () => {
  net?.destroy();
  window.location.href = "./index.html";
};

document.getElementById("btn-save-profile").onclick = () => {
  profile.nick = setNickEl.value.trim().slice(0, 16) || profile.nick;
  profile.avatar = setAvatarEl.value || "⚡";
  saveProfile(profile);
  net?.updateProfile({ nick: profile.nick, avatar: profile.avatar });
  sfx.play("click");
  setPassMsgEl.textContent = "✅ 昵称与头像已保存";
};

setSfxEl.onchange = () => {
  sfx.setEnabled(setSfxEl.checked);
  if (setSfxEl.checked) sfx.play("click");
};

document.getElementById("btn-change-pass").onclick = () => {
  const res = changeBattlePass(setOldPassEl.value, setNewPassEl.value);
  if (res.ok) {
    setOldPassEl.value = "";
    setNewPassEl.value = "";
    setPassMsgEl.textContent = "✅ 新口令已生效并加密保存";
    sfx.play("score");
  } else {
    setPassMsgEl.textContent = "❌ " + res.error;
    sfx.play("alarm");
  }
};

document.getElementById("btn-reset-pass").onclick = () => {
  resetBattlePass();
  setPassMsgEl.textContent = "✅ 已恢复为默认通行口令";
  sfx.play("click");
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

// Gate check on entry
if (isBattleUnlocked()) {
  startBoot();
} else {
  lockScreenEl.hidden = false;
  setTimeout(() => lockInputEl.focus(), 50);
}
