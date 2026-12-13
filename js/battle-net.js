import { createMqttVlanClient } from "./battle-mqtt.js?v=12.0";

function isStaticHostingOrigin() {
  try {
    return typeof location !== "undefined" && (
      location.protocol === "file:" || String(location.hostname || "").endsWith(".github.io")
    );
  } catch (_e) {
    return false;
  }
}

export const BATTLE_SITE_SIG = "drama-battle-v1";
export const VLAN_ROOT = "drama_battle_vlan_v5/1eihtlr0mv7";
const BC_CHANNEL_NAME = "drama_battle_site_only_v2";
const RELIABLE_ACTION_TYPES = new Set([
  "gomoku_move",
  "c4_drop",
  "reflex_target",
  "reflex_hit",
  "reflex_end",
  "tetris_garbage",
  "tetris_lose",
  "snake_dir",
  "hub_emote",
  "hub_nudge",
  "hub_rematch",
  "hub_pk_score",
  "hub_pk_over"
]);
const STUN_SERVERS = [
  { urls: "stun:stun.miwifi.com:3478" },
  { urls: "stun:stun.qq.com:3478" },
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" }
];

function randId(prefix = "P") {
  return prefix + Math.random().toString(36).slice(2, 8).toUpperCase();
}

function gen4Code() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

async function fetchJson(url, opts = {}, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        ...(opts.headers || {})
      },
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function encodeSig(obj) {
  const json = JSON.stringify({ sig: BATTLE_SITE_SIG, ...obj });
  return btoa(unescape(encodeURIComponent(json)));
}

function decodeSig(str) {
  const clean = String(str || "").trim();
  if (!clean) throw new Error("空邀请码");
  const json = decodeURIComponent(escape(atob(clean)));
  const obj = JSON.parse(json);
  if (!obj || obj.sig !== BATTLE_SITE_SIG) throw new Error("非本网站联机验证码，已拒绝连接");
  return obj;
}

export function createBattleNet(opts = {}) {
  let username = String(opts.username || "").trim();
  let nick = String(opts.nick || "战士").trim().slice(0, 18) || "战士";
  let avatar = String(opts.avatar || "⚡").trim().slice(0, 6) || "⚡";
  let gameId = "";
  let mode = "detecting"; // "vlan" | "site-server" | "browser-local"
  let myUser = { id: opts.clientId || randId("V"), username, nick, avatar };
  let currentRoom = null;
  let subscribedRoomCode = "";
  let lastStartSeed = 0;
  let startAckReceived = false;
  let startRetryTimers = [];
  const recentMsgIds = [];
  const recentMsgSet = new Set();
  let msgSeq = 0;

  // Virtual LAN maps + persistent queued subscriptions/retained payloads
  let mqtt = null;
  let vlanHbTimer = null;
  let vlanPingTimer = null;
  let vlanLatencyMs = null;
  const vlanPeers = new Map();
  const vlanRooms = new Map();
  const rawListeners = new Set();
  const extraTopics = new Set();
  const extraRetained = new Map(); // topic -> payload
  const recentLeftPeers = new Map(); // peerId -> expireTs
  const peerLeaveGraceTimers = new Map(); // peerId -> timerId

  // Auto-upgraded room WebRTC P2P DataChannel ("autoRtc")
  let autoPc = null;
  let autoDc = null;
  let autoPeerId = "";
  let autoRoomCode = "";
  let autoP2POpen = false;
  let autoLatencyMs = null;
  let autoLastPongAt = 0;
  let autoPingTimer = null;
  let autoDiscGraceTimer = null;
  let autoRtcWatchTimer = null;
  let autoRtcRetryCount = 0;
  let pendingIce = [];

  // Fallback local SSE + BroadcastChannel + manual P2P
  let token = "";
  let sse = null;
  let hbTimer = null;
  let bc = null;
  const bcPeers = new Map();
  const bcRooms = new Map();
  let bcInterval = null;
  let pc = null;
  let dc = null;
  let p2pConnected = false;
  let p2pGameId = "";

  let presence = { users: [], rooms: [], onlineCount: 1 };

  const emitStatus = (s) => opts.onStatus?.(s);
  const emitPresence = () => opts.onPresence?.(presence);
  const emitRoom = (room) => {
    currentRoom = room || null;
    opts.onRoom?.(currentRoom);
    evaluateAutoRtc();
  };
  const emitStart = (info) => opts.onStart?.(info);
  const emitAction = (msg) => opts.onAction?.(msg);
  const emitChat = (msg) => opts.onChat?.(msg);

  function myPlayerBrief() {
    return { id: myUser.id, username, nick, avatar };
  }

  function markMidSeen(mid) {
    if (!mid) return true;
    if (recentMsgSet.has(mid)) return false;
    recentMsgSet.add(mid);
    recentMsgIds.push(mid);
    if (recentMsgIds.length > 180) {
      const removed = recentMsgIds.splice(0, 60);
      for (const old of removed) recentMsgSet.delete(old);
    }
    return true;
  }

  function isAutoP2PHealthy() {
    if (!autoP2POpen || !autoDc || autoDc.readyState !== "open") return false;
    if (autoLastPongAt && Date.now() - autoLastPongAt > 7000) return false;
    return true;
  }

  function markPeerLeft(id, ttlMs = 8000) {
    if (!id) return;
    recentLeftPeers.set(id, Date.now() + ttlMs);
  }

  function isPeerRecentlyLeft(id) {
    const exp = recentLeftPeers.get(id);
    if (!exp) return false;
    if (Date.now() > exp) {
      recentLeftPeers.delete(id);
      return false;
    }
    return true;
  }

  function clearPeerLeft(id) {
    if (id) recentLeftPeers.delete(id);
  }

  function clearPeerGraceTimer(id) {
    const t = peerLeaveGraceTimers.get(id);
    if (t) {
      clearTimeout(t);
      peerLeaveGraceTimers.delete(id);
    }
  }

  function mergeRoomPlayers(baseList = [], incList = [], maxPlayers = 2) {
    const out = [];
    const seen = new Set();
    for (const src of [baseList, incList]) {
      for (const p of (src || [])) {
        if (!p || !p.id || seen.has(p.id) || isPeerRecentlyLeft(p.id)) continue;
        seen.add(p.id);
        out.push(p);
        if (out.length >= (maxPlayers || 2)) return out;
      }
    }
    return out;
  }

  function removePlayerFromCurrentRoom(targetUserId, reasonText = "") {
    if (!targetUserId || !currentRoom) return;
    markPeerLeft(targetUserId);
    clearPeerGraceTimer(targetUserId);
    const remain = (currentRoom.players || []).filter((p) => p.id !== targetUserId);
    if (remain.length === (currentRoom.players || []).length) return;

    if (autoPeerId === targetUserId) {
      autoRtcRetryCount = 0;
      teardownAutoRtc();
    }

    const nextHostId = remain.some((p) => p.id === currentRoom.hostId)
      ? currentRoom.hostId
      : (remain[0]?.id || myUser.id);
    const resetToWait = remain.length < 2;
    if (resetToWait) {
      lastStartSeed = 0;
      startAckReceived = false;
      clearStartRetryTimers();
    }
    const nextRoom = {
      ...currentRoom,
      hostId: nextHostId,
      status: resetToWait ? "waiting" : currentRoom.status,
      startSeed: resetToWait ? 0 : currentRoom.startSeed,
      startedAt: resetToWait ? 0 : currentRoom.startedAt,
      players: remain
    };
    emitRoom(nextRoom);
    if (nextRoom.hostId === myUser.id) publishVlanRoom(nextRoom);
    else vlanRooms.set(nextRoom.code, { ...nextRoom, updatedAt: Date.now() });
    rebuildVlanPresence();
    if (reasonText) {
      emitChat({ fromId: "SYS", fromNick: "系统", avatar: "👋", text: reasonText, ts: Date.now() });
    }
  }

  function clearStartRetryTimers() {
    for (const t of startRetryTimers) clearTimeout(t);
    startRetryTimers = [];
  }

  function sendStartAck(code, seed) {
    if (!mqtt?.isConnected() || !code || !seed) return;
    mqtt.publish(`${VLAN_ROOT}/room/${code}/ctrl`, {
      sig: BATTLE_SITE_SIG,
      type: "start_ack",
      seed,
      fromId: myUser.id
    }, false);
  }

  function currentStatusSnapshot(connected = !!mqtt?.isConnected()) {
    const cnt = presence.onlineCount || 1;
    if (mode !== "vlan") {
      return {
        mode,
        connected: true,
        p2pDirect: p2pConnected,
        latencyMs: null,
        label: p2pConnected ? "跨端 P2P 已直连" : (mode === "site-server" ? "本机联机服务器在线" : "离线同源 / P2P 模式"),
        onlineCount: cnt
      };
    }
    if (!connected) {
      return { mode: "vlan", connected: false, p2pDirect: false, latencyMs: null, label: "虚拟局域网重连中...", onlineCount: cnt };
    }
    if (isAutoP2PHealthy()) {
      const msStr = autoLatencyMs !== null ? ` ${autoLatencyMs}ms` : "";
      return { mode: "vlan", connected: true, p2pDirect: true, latencyMs: autoLatencyMs, label: `P2P 极速直连${msStr}`, onlineCount: cnt };
    }
    const vlanMsStr = vlanLatencyMs !== null ? ` ${vlanLatencyMs}ms` : "";
    return { mode: "vlan", connected: true, p2pDirect: false, latencyMs: vlanLatencyMs, label: `跨网虚拟局域网已连通${vlanMsStr}`, onlineCount: cnt };
  }

  function teardownAutoRtc() {
    clearInterval(autoPingTimer);
    clearTimeout(autoDiscGraceTimer);
    clearTimeout(autoRtcWatchTimer);
    autoPingTimer = null;
    autoDiscGraceTimer = null;
    autoRtcWatchTimer = null;
    autoP2POpen = false;
    autoLatencyMs = null;
    autoLastPongAt = 0;
    autoPeerId = "";
    autoRoomCode = "";
    pendingIce = [];
    if (autoDc) {
      try { autoDc.onopen = autoDc.onclose = autoDc.onmessage = null; autoDc.close(); } catch (_e) {}
      autoDc = null;
    }
    if (autoPc) {
      try { autoPc.onicecandidate = autoPc.ondatachannel = autoPc.onconnectionstatechange = null; autoPc.close(); } catch (_e) {}
      autoPc = null;
    }
    if (mode === "vlan" && mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
  }

  function sendRtcSignal(targetId, payload) {
    if (!mqtt?.isConnected() || !currentRoom) return;
    mqtt.publish(`${VLAN_ROOT}/room/${currentRoom.code}/rtc`, {
      sig: BATTLE_SITE_SIG,
      fromId: myUser.id,
      toId: targetId,
      code: currentRoom.code,
      ...payload
    }, false);
  }

  function bindAutoDataChannel(channel, peerId) {
    autoDc = channel;
    channel.onopen = () => {
      clearTimeout(autoDiscGraceTimer);
      clearTimeout(autoRtcWatchTimer);
      autoRtcRetryCount = 0;
      autoP2POpen = true;
      autoLatencyMs = null;
      autoLastPongAt = Date.now();
      emitStatus(currentStatusSnapshot(true));
      clearInterval(autoPingTimer);
      const sendPing = () => {
        if (autoLastPongAt && Date.now() - autoLastPongAt > 6800) {
          autoP2POpen = false;
          autoLatencyMs = null;
          clearInterval(autoPingTimer);
          autoPingTimer = null;
          if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
          return;
        }
        if (channel.readyState === "open") {
          try { channel.send(JSON.stringify({ sig: BATTLE_SITE_SIG, _rtc: "ping", t: Date.now() })); } catch (_e) {}
        }
      };
      sendPing();
      autoPingTimer = setInterval(sendPing, 2800);
    };
    channel.onclose = () => {
      if (autoDc === channel) {
        clearInterval(autoPingTimer);
        autoPingTimer = null;
        autoP2POpen = false;
        autoLatencyMs = null;
        if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
      }
    };
    channel.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (!msg || msg.sig !== BATTLE_SITE_SIG) return;
        autoLastPongAt = Date.now();
        if (msg._rtc === "ping") {
          if (channel.readyState === "open") channel.send(JSON.stringify({ sig: BATTLE_SITE_SIG, _rtc: "pong", t: msg.t }));
          return;
        }
        if (msg._rtc === "pong") {
          autoLatencyMs = Math.max(1, Math.round(Date.now() - (msg.t || Date.now())));
          if (!autoP2POpen && channel.readyState === "open") autoP2POpen = true;
          emitStatus(currentStatusSnapshot(true));
          return;
        }
        if (msg._rtc === "action") {
          if (msg.mid && !markMidSeen(msg.mid)) return;
          emitAction({ code: currentRoom?.code || "", fromId: msg.fromId || peerId, fromNick: msg.fromNick || "对手", payload: msg.payload || {} });
        } else if (msg._rtc === "room_start") {
          if (msg.seed && msg.seed === lastStartSeed) return;
          lastStartSeed = msg.seed || Date.now();
          if (currentRoom) {
            currentRoom.status = "playing";
            currentRoom.startSeed = lastStartSeed;
            currentRoom.startedAt = msg.startedAt || Date.now();
            currentRoom.countdownMs = msg.countdownMs || 3000;
            if (msg.room?.players) currentRoom.players = mergeRoomPlayers(msg.room.players, currentRoom.players, currentRoom.maxPlayers);
            opts.onRoom?.({ ...currentRoom });
          }
          sendStartAck(currentRoom?.code || msg.code, lastStartSeed);
          emitStart(msg);
        } else if (msg._rtc === "chat") {
          emitChat(msg.msg);
        } else if (msg._rtc === "leave_req" && msg.userId && currentRoom && (!msg.code || msg.code === currentRoom.code)) {
          removePlayerFromCurrentRoom(msg.userId, `👋 ${msg.nick || "对手"} 已离开房间`);
        }
      } catch (_e) {}
    };
  }

  async function initAutoRtcConnection(peerId, roomCode, isInitiator) {
    if (typeof RTCPeerConnection === "undefined") return;
    teardownAutoRtc();
    autoPeerId = peerId;
    autoRoomCode = roomCode;
    if (isInitiator) {
      autoRtcWatchTimer = setTimeout(() => {
        if (!isAutoP2PHealthy() && autoRoomCode === roomCode && autoPeerId === peerId && autoRtcRetryCount < 2) {
          autoRtcRetryCount++;
          initAutoRtcConnection(peerId, roomCode, true);
        }
      }, 3500);
    }
    try {
      const conn = new RTCPeerConnection({ iceServers: STUN_SERVERS });
      autoPc = conn;
      conn.onicecandidate = (ev) => {
        if (ev.candidate && autoPc === conn) {
          sendRtcSignal(peerId, { type: "rtc_ice", candidate: ev.candidate });
        }
      };
      conn.onconnectionstatechange = () => {
        if (autoPc !== conn) return;
        const st = conn.connectionState;
        if (st === "connected") {
          clearTimeout(autoDiscGraceTimer);
        } else if (st === "disconnected") {
          clearTimeout(autoDiscGraceTimer);
          autoDiscGraceTimer = setTimeout(() => {
            if (autoPc === conn && conn.connectionState !== "connected") {
              autoP2POpen = false;
              autoLatencyMs = null;
              if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
            }
          }, 2000);
        } else if (st === "failed" || st === "closed") {
          clearTimeout(autoDiscGraceTimer);
          clearInterval(autoPingTimer);
          autoP2POpen = false;
          autoLatencyMs = null;
          if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
        }
      };
      if (isInitiator) {
        const ch = conn.createDataChannel("fast", { ordered: true });
        bindAutoDataChannel(ch, peerId);
        const offer = await conn.createOffer();
        if (autoPc !== conn) return;
        await conn.setLocalDescription(offer);
        sendRtcSignal(peerId, { type: "rtc_offer", sdp: conn.localDescription });
      } else {
        conn.ondatachannel = (ev) => {
          if (autoPc === conn) bindAutoDataChannel(ev.channel, peerId);
        };
      }
    } catch (_e) {
      teardownAutoRtc();
    }
  }

  function evaluateAutoRtc() {
    if (mode !== "vlan" || typeof RTCPeerConnection === "undefined") return;
    if (!currentRoom || (currentRoom.players?.length || 0) < 2) {
      if (autoPc) teardownAutoRtc();
      return;
    }
    const other = currentRoom.players.find((p) => p.id !== myUser.id);
    if (!other) return;
    if (autoRoomCode === currentRoom.code && autoPeerId === other.id && autoPc) return;
    if (currentRoom.hostId === myUser.id) {
      initAutoRtcConnection(other.id, currentRoom.code, true);
    }
  }

  async function handleAutoRtcSignal(data) {
    if (!currentRoom || !data || data.code !== currentRoom.code) return;
    if (data.type === "rtc_ready" && currentRoom.hostId === myUser.id && data.fromId && data.fromId !== myUser.id) {
      if (!isAutoP2PHealthy() && (!autoPc || autoPeerId !== data.fromId || autoPc.connectionState === "failed" || autoPc.connectionState === "closed")) {
        autoRtcRetryCount = 0;
        initAutoRtcConnection(data.fromId, currentRoom.code, true);
      }
      return;
    }
    if (data.toId !== myUser.id) return;
    if (typeof RTCPeerConnection === "undefined") return;
    if (data.type === "rtc_offer" && data.sdp) {
      await initAutoRtcConnection(data.fromId, currentRoom.code, false);
      if (!autoPc) return;
      await autoPc.setRemoteDescription(data.sdp);
      for (const c of pendingIce) {
        try { await autoPc.addIceCandidate(c); } catch (_e) {}
      }
      pendingIce = [];
      const ans = await autoPc.createAnswer();
      await autoPc.setLocalDescription(ans);
      sendRtcSignal(data.fromId, { type: "rtc_answer", sdp: autoPc.localDescription });
    } else if (data.type === "rtc_answer" && data.sdp && autoPc && autoPeerId === data.fromId) {
      if (autoPc.signalingState !== "have-local-offer") return;
      await autoPc.setRemoteDescription(data.sdp);
      for (const c of pendingIce) {
        try { await autoPc.addIceCandidate(c); } catch (_e) {}
      }
      pendingIce = [];
    } else if (data.type === "rtc_ice" && data.candidate) {
      if (autoPc && autoPc.remoteDescription) {
        try { await autoPc.addIceCandidate(data.candidate); } catch (_e) {}
      } else {
        pendingIce.push(data.candidate);
      }
    }
  }

  function rebuildVlanPresence() {
    const now = Date.now();
    for (const [id, p] of vlanPeers.entries()) {
      if (id !== myUser.id && now - (p.ts || 0) > 50000) vlanPeers.delete(id);
    }
    for (const [code, r] of vlanRooms.entries()) {
      const age = now - (r.updatedAt || 0);
      if (age > 55000 && currentRoom?.code !== code) {
        vlanRooms.delete(code);
        continue;
      }
      if (age > 25000 && currentRoom?.code !== code) {
        r.players = (r.players || []).filter((pl) => pl.id === myUser.id || vlanPeers.has(pl.id));
        if (r.players.length === 0) vlanRooms.delete(code);
      }
    }

    const usersMap = new Map();
    usersMap.set(myUser.id, { id: myUser.id, username, nick, avatar, gameId, roomId: currentRoom?.code || "" });
    for (const p of vlanPeers.values()) {
      if (p.id !== myUser.id) {
        usersMap.set(p.id, { id: p.id, username: p.username || "", nick: p.nick || "玩家", avatar: p.avatar || "🎮", gameId: p.gameId || "", roomId: p.roomId || "" });
      }
    }
    const users = Array.from(usersMap.values());
    const rooms = Array.from(vlanRooms.values()).map((r) => ({
      code: r.code, gameId: r.gameId, hostId: r.hostId, status: r.status, maxPlayers: r.maxPlayers, players: r.players || []
    }));

    presence = { users, rooms, onlineCount: users.length };
    emitPresence();
    if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
  }

  function publishMyVlanPresence() {
    if (!mqtt?.isConnected()) return;
    mqtt.publish(`${VLAN_ROOT}/presence/${myUser.id}`, {
      sig: BATTLE_SITE_SIG, id: myUser.id, username, nick, avatar, gameId, roomId: currentRoom?.code || "", ts: Date.now()
    }, true);
  }

  function publishVlanRoom(room) {
    if (!mqtt?.isConnected() || !room) return;
    const snap = {
      sig: BATTLE_SITE_SIG,
      code: room.code,
      gameId: room.gameId,
      hostId: room.hostId,
      status: room.status,
      maxPlayers: room.maxPlayers,
      players: room.players,
      startSeed: room.startSeed || 0,
      startedAt: room.startedAt || 0,
      countdownMs: room.countdownMs || 3000,
      updatedAt: Date.now()
    };
    vlanRooms.set(room.code, snap);
    mqtt.publish(`${VLAN_ROOT}/rooms/${room.code}`, snap, true);
  }

  function syncRoomSubscriptions(code) {
    if (!mqtt) return;
    if (subscribedRoomCode && subscribedRoomCode !== code) {
      mqtt.unsubscribe([
        `${VLAN_ROOT}/room/${subscribedRoomCode}/ctrl`,
        `${VLAN_ROOT}/room/${subscribedRoomCode}/msg`,
        `${VLAN_ROOT}/room/${subscribedRoomCode}/rtc`
      ]);
      subscribedRoomCode = "";
    }
    if (code && subscribedRoomCode !== code) {
      mqtt.subscribe([
        `${VLAN_ROOT}/room/${code}/ctrl`,
        `${VLAN_ROOT}/room/${code}/msg`,
        `${VLAN_ROOT}/room/${code}/rtc`
      ]);
      subscribedRoomCode = code;
    }
  }

  function handleVlanMessage(topic, payloadText, retained) {
    let data = null;
    if (payloadText) {
      try { data = JSON.parse(payloadText); } catch (_e) { return; }
    }

    for (const fn of rawListeners) {
      try { fn(topic, data, payloadText, retained); } catch (_e) {}
    }

    if (topic === `${VLAN_ROOT}/ping/${myUser.id}`) {
      if (data && typeof data.ts === "number") {
        vlanLatencyMs = Math.max(1, Math.round(Date.now() - data.ts));
        if (mqtt?.isConnected()) emitStatus(currentStatusSnapshot(true));
      }
      return;
    }

    if (topic.startsWith(`${VLAN_ROOT}/presence/`)) {
      const id = topic.slice(`${VLAN_ROOT}/presence/`.length);
      if (!data || !payloadText) {
        vlanPeers.delete(id);
        if (id !== myUser.id && currentRoom && (currentRoom.players || []).some((p) => p.id === id) && !peerLeaveGraceTimers.has(id)) {
          const leftInfo = currentRoom.players.find((p) => p.id === id);
          peerLeaveGraceTimers.set(id, setTimeout(() => {
            peerLeaveGraceTimers.delete(id);
            if (!vlanPeers.has(id) && !(autoPeerId === id && isAutoP2PHealthy())) {
              removePlayerFromCurrentRoom(id, `⚠️ ${leftInfo?.nick || "玩家"} 已断开连接`);
            }
          }, 2500));
        }
      } else if (data.sig === BATTLE_SITE_SIG) {
        clearPeerGraceTimer(id);
        vlanPeers.set(id, { ...data, id });
      }
      rebuildVlanPresence();
      return;
    }

    if (topic.startsWith(`${VLAN_ROOT}/rooms/`)) {
      const code = topic.slice(`${VLAN_ROOT}/rooms/`.length);
      if (!data || !payloadText) {
        vlanRooms.delete(code);
        if (currentRoom?.code === code) {
          clearStartRetryTimers();
          teardownAutoRtc();
          syncRoomSubscriptions("");
          emitRoom(null);
        }
      } else if (data.sig === BATTLE_SITE_SIG) {
        if (Date.now() - (data.updatedAt || 0) > 55000) return;
        const cleanDataPlayers = (data.players || []).filter((p) => p && p.id && !isPeerRecentlyLeft(p.id));
        const cleanData = { ...data, players: cleanDataPlayers };
        vlanRooms.set(code, cleanData);
        if (currentRoom?.code === code) {
          let nextPlayers = cleanDataPlayers;
          let shouldRepublish = false;
          if (cleanData.hostId === myUser.id) {
            // Host merges only confirmed online peers not marked as recently left
            const aliveExtras = (currentRoom.players || []).filter(
              (p) => p && p.id && !isPeerRecentlyLeft(p.id) && (p.id === myUser.id || vlanPeers.has(p.id))
            );
            const merged = mergeRoomPlayers(nextPlayers, aliveExtras, cleanData.maxPlayers);
            if (merged.length !== nextPlayers.length) {
              nextPlayers = merged;
              shouldRepublish = true;
            }
          } else if (!nextPlayers.some((p) => p.id === myUser.id)) {
            if (nextPlayers.length < (cleanData.maxPlayers || 2)) {
              nextPlayers = mergeRoomPlayers(nextPlayers, [myPlayerBrief()], cleanData.maxPlayers);
              mqtt?.publish(`${VLAN_ROOT}/room/${code}/ctrl`, { sig: BATTLE_SITE_SIG, type: "join_req", user: myPlayerBrief() }, false);
            }
          }

          const nextHostId = nextPlayers.some((p) => p.id === cleanData.hostId)
            ? cleanData.hostId
            : (nextPlayers[0]?.id || cleanData.hostId);
          const nextRoom = {
            code: cleanData.code,
            gameId: cleanData.gameId,
            hostId: nextHostId,
            status: nextPlayers.length < 2 ? "waiting" : cleanData.status,
            maxPlayers: cleanData.maxPlayers,
            players: nextPlayers,
            startSeed: nextPlayers.length < 2 ? 0 : (cleanData.startSeed || currentRoom.startSeed || 0),
            startedAt: nextPlayers.length < 2 ? 0 : (cleanData.startedAt || currentRoom.startedAt || 0),
            countdownMs: cleanData.countdownMs || currentRoom.countdownMs || 3000
          };
          emitRoom(nextRoom);
          if (shouldRepublish && nextRoom.hostId === myUser.id) publishVlanRoom(nextRoom);

          // Retained fallback: if room snapshot carries active startSeed not yet handled locally, trigger start immediately!
          if (
            cleanData.status === "playing" &&
            nextPlayers.length >= 2 &&
            cleanData.startSeed &&
            cleanData.startSeed !== lastStartSeed &&
            Date.now() - (cleanData.startedAt || 0) < 25000
          ) {
            lastStartSeed = cleanData.startSeed;
            sendStartAck(code, cleanData.startSeed);
            emitStart({
              sig: BATTLE_SITE_SIG,
              type: "room_start",
              code: cleanData.code,
              gameId: cleanData.gameId,
              seed: cleanData.startSeed,
              startedAt: cleanData.startedAt || Date.now(),
              countdownMs: cleanData.countdownMs || 3000,
              room: nextRoom
            });
          }
        }
      }
      rebuildVlanPresence();
      return;
    }

    if (topic === `${VLAN_ROOT}/lobby_chat` && data && !retained) {
      if (data.sig === BATTLE_SITE_SIG && data.fromId !== myUser.id) {
        if (!data.roomId || currentRoom?.code === data.roomId) emitChat(data);
      }
      return;
    }

    if (currentRoom && topic === `${VLAN_ROOT}/room/${currentRoom.code}/rtc` && data) {
      if (data.sig === BATTLE_SITE_SIG) handleAutoRtcSignal(data);
      return;
    }

    if (currentRoom && topic === `${VLAN_ROOT}/room/${currentRoom.code}/ctrl` && data) {
      if (data.sig !== BATTLE_SITE_SIG) return;
      if (data.type === "join_req" && currentRoom.hostId === myUser.id && data.user) {
        clearPeerLeft(data.user.id);
        clearPeerGraceTimer(data.user.id);
        const list = currentRoom.players || [];
        if (!list.some((p) => p.id === data.user.id) && list.length < currentRoom.maxPlayers) {
          currentRoom.players = [...list, data.user];
          publishVlanRoom(currentRoom);
          emitRoom({ ...currentRoom });
          rebuildVlanPresence();
        }
        if (currentRoom.status === "playing" && currentRoom.startSeed && Date.now() - (currentRoom.startedAt || 0) < 20000) {
          mqtt.publish(`${VLAN_ROOT}/room/${currentRoom.code}/ctrl`, {
            sig: BATTLE_SITE_SIG,
            type: "room_start",
            code: currentRoom.code,
            gameId: currentRoom.gameId,
            seed: currentRoom.startSeed,
            startedAt: currentRoom.startedAt,
            countdownMs: currentRoom.countdownMs || 3000,
            room: currentRoom
          }, false);
        }
      } else if (data.type === "leave_req" && data.userId && data.userId !== myUser.id && (!data.code || data.code === currentRoom.code)) {
        removePlayerFromCurrentRoom(data.userId, `👋 ${data.nick || "对手"} 已离开房间`);
      } else if (data.type === "rtc_ready") {
        handleAutoRtcSignal(data);
      } else if (data.type === "start_ack" && currentRoom.hostId === myUser.id) {
        if (data.seed && data.seed === lastStartSeed) {
          startAckReceived = true;
          clearStartRetryTimers();
        }
      } else if (data.type === "room_start") {
        if (data.seed && data.seed === lastStartSeed) return;
        lastStartSeed = data.seed || Date.now();
        currentRoom.status = "playing";
        currentRoom.startSeed = lastStartSeed;
        currentRoom.startedAt = data.startedAt || Date.now();
        currentRoom.countdownMs = data.countdownMs || 3000;
        if (data.room?.players) {
          currentRoom.players = mergeRoomPlayers(data.room.players, currentRoom.players, currentRoom.maxPlayers);
        }
        sendStartAck(currentRoom.code, lastStartSeed);
        emitRoom({ ...currentRoom });
        emitStart(data);
      }
      return;
    }

    if (currentRoom && topic === `${VLAN_ROOT}/room/${currentRoom.code}/msg` && data) {
      if (data.sig === BATTLE_SITE_SIG && data.fromId !== myUser.id) {
        if (data.mid && !markMidSeen(data.mid)) return;
        emitAction(data);
      }
    }
  }

  async function tryConnectVlan(timeoutMs = 6500) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; resolve(false); } }, timeoutMs);

      mqtt = createMqttVlanClient({
        clientId: `db_${myUser.id}_${Math.random().toString(36).slice(2, 6)}`,
        willTopic: `${VLAN_ROOT}/presence/${myUser.id}`,
        willPayload: "",
        willRetain: true,
        onConnect: () => {
          mode = "vlan";
          const allSubs = [
            `${VLAN_ROOT}/presence/+`,
            `${VLAN_ROOT}/rooms/+`,
            `${VLAN_ROOT}/lobby_chat`,
            `${VLAN_ROOT}/ping/${myUser.id}`,
            ...Array.from(extraTopics)
          ];
          if (subscribedRoomCode) {
            allSubs.push(
              `${VLAN_ROOT}/room/${subscribedRoomCode}/ctrl`,
              `${VLAN_ROOT}/room/${subscribedRoomCode}/msg`,
              `${VLAN_ROOT}/room/${subscribedRoomCode}/rtc`
            );
          }
          mqtt.subscribe(allSubs);
          publishMyVlanPresence();
          mqtt.publish(`${VLAN_ROOT}/ping/${myUser.id}`, { ts: Date.now() }, false);
          for (const [t, p] of extraRetained.entries()) {
            mqtt.publish(t, p, true);
          }
          if (currentRoom && currentRoom.hostId === myUser.id) {
            publishVlanRoom(currentRoom);
          }
          rebuildVlanPresence();
          clearInterval(vlanHbTimer);
          vlanHbTimer = setInterval(() => {
            publishMyVlanPresence();
            if (currentRoom && currentRoom.hostId === myUser.id) publishVlanRoom(currentRoom);
            rebuildVlanPresence();
          }, 15000);
          clearInterval(vlanPingTimer);
          vlanPingTimer = setInterval(() => {
            if (mqtt?.isConnected()) {
              mqtt.publish(`${VLAN_ROOT}/ping/${myUser.id}`, { ts: Date.now() }, false);
            }
          }, 8000);

          if (!settled) { settled = true; clearTimeout(timer); resolve(true); }
        },
        onDisconnect: () => {
          emitStatus(currentStatusSnapshot(false));
        },
        onMessage: handleVlanMessage
      });

      mqtt.connect();
    });
  }

  // ===== Fallback: Same-Site SSE or Browser-Local BroadcastChannel =====
  async function startSiteServerMode() {
    mode = "site-server";
    const authRes = await fetchJson("/api/battle/auth", {
      method: "POST",
      body: JSON.stringify({ nick, avatar, gameId, siteSig: BATTLE_SITE_SIG })
    });
    token = authRes.token;
    myUser = { ...authRes.user, username };
    presence = authRes.presence || presence;
    emitPresence();

    sse = new EventSource(`/api/battle/events?token=${encodeURIComponent(token)}`);
    sse.addEventListener("open", () => emitStatus(currentStatusSnapshot(true)));
    sse.addEventListener("presence", (e) => {
      try {
        presence = JSON.parse(e.data);
        emitPresence();
        emitStatus(currentStatusSnapshot(true));
      } catch (_err) {}
    });
    sse.addEventListener("room_state", (e) => { try { emitRoom(JSON.parse(e.data)); } catch (_err) {} });
    sse.addEventListener("room_start", (e) => { try { emitStart(JSON.parse(e.data)); } catch (_err) {} });
    sse.addEventListener("room_action", (e) => { try { emitAction(JSON.parse(e.data)); } catch (_err) {} });
    sse.addEventListener("chat", (e) => { try { emitChat(JSON.parse(e.data)); } catch (_err) {} });
    hbTimer = setInterval(() => {
      if (!token) return;
      fetchJson("/api/battle/heartbeat", { method: "POST", body: JSON.stringify({ token, nick, avatar, gameId }) }).catch(() => {});
    }, 15000);
  }

  function rebuildLocalPresence() {
    const now = Date.now();
    for (const [k, v] of bcPeers.entries()) if (now - v.ts > 16000) bcPeers.delete(k);
    for (const [code, r] of bcRooms.entries()) {
      r.players = r.players.filter((p) => p.id === myUser.id || bcPeers.has(p.id) || p.isP2P);
      if (r.players.length === 0) bcRooms.delete(code);
    }
    const users = [{ id: myUser.id, username, nick, avatar, gameId, roomId: currentRoom?.code || "" }];
    for (const p of bcPeers.values()) if (p.id !== myUser.id) users.push(p);
    presence = { users, rooms: Array.from(bcRooms.values()), onlineCount: users.length };
    emitPresence();
  }

  function bcPost(type, payload = {}) {
    if (!bc) return;
    try { bc.postMessage({ sig: BATTLE_SITE_SIG, fromId: myUser.id, fromNick: nick, fromAvatar: avatar, username, type, payload }); } catch (_e) {}
  }

  function startBrowserLocalMode() {
    mode = "browser-local";
    emitStatus(currentStatusSnapshot(true));
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(BC_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sig !== BATTLE_SITE_SIG || msg.fromId === myUser.id) return;
        bcPeers.set(msg.fromId, {
          id: msg.fromId, username: msg.username || "", nick: msg.fromNick || "玩家", avatar: msg.fromAvatar || "🎮",
          gameId: msg.payload?.gameId || bcPeers.get(msg.fromId)?.gameId || "", roomId: msg.payload?.roomId ?? (bcPeers.get(msg.fromId)?.roomId || ""), ts: Date.now()
        });
        if (msg.type === "hello") { bcPost("pong", { gameId, roomId: currentRoom?.code || "", room: currentRoom }); rebuildLocalPresence(); }
        else if (msg.type === "pong") { if (msg.payload?.room) bcRooms.set(msg.payload.room.code, msg.payload.room); rebuildLocalPresence(); }
        else if (msg.type === "bye") { bcPeers.delete(msg.fromId); rebuildLocalPresence(); }
        else if (msg.type === "room_upsert" && msg.payload?.room) {
          bcRooms.set(msg.payload.room.code, msg.payload.room);
          if (currentRoom?.code === msg.payload.room.code) emitRoom(msg.payload.room);
          rebuildLocalPresence();
        } else if (msg.type === "room_delete" && msg.payload?.code) {
          bcRooms.delete(msg.payload.code);
          if (currentRoom?.code === msg.payload.code) emitRoom(null);
          rebuildLocalPresence();
        } else if (msg.type === "room_start" && currentRoom && msg.payload?.code === currentRoom.code) {
          currentRoom.status = "playing"; emitRoom(currentRoom); emitStart(msg.payload);
        } else if (msg.type === "room_action" && currentRoom && msg.payload?.code === currentRoom.code) {
          emitAction({ code: currentRoom.code, fromId: msg.fromId, fromNick: msg.fromNick, payload: msg.payload.payload || {} });
        } else if (msg.type === "chat") {
          if (!msg.payload?.roomId || currentRoom?.code === msg.payload.roomId) emitChat(msg.payload);
        }
      };
      bcPost("hello", { gameId, roomId: "" });
      bcInterval = setInterval(() => {
        bcPost("pong", { gameId, roomId: currentRoom?.code || "", room: currentRoom });
        rebuildLocalPresence();
      }, 4000);
    }
    rebuildLocalPresence();
  }

  function setupP2PChannel(channel, hostRoomCode) {
    dc = channel;
    channel.onopen = () => {
      p2pConnected = true;
      channel.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "p2p_hello", user: myPlayerBrief(), gameId: p2pGameId, code: hostRoomCode }));
      emitStatus(currentStatusSnapshot(true));
    };
    channel.onclose = () => {
      p2pConnected = false;
      emitChat({ fromId: "SYS", fromNick: "系统", avatar: "🔗", text: "P2P 直连已断开", ts: Date.now() });
    };
    channel.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (!msg || msg.sig !== BATTLE_SITE_SIG) return;
        if (msg.type === "p2p_hello") {
          const peer = { ...msg.user, isP2P: true };
          const code = currentRoom?.code || msg.code || hostRoomCode || gen4Code();
          const gid = p2pGameId || msg.gameId || gameId;
          emitRoom({
            code, gameId: gid, hostId: currentRoom?.hostId || myUser.id, status: "waiting", maxPlayers: 2,
            players: currentRoom?.hostId === myUser.id ? [myPlayerBrief(), peer] : [peer, myPlayerBrief()], isP2P: true
          });
        } else if (msg.type === "room_start") {
          if (currentRoom) { currentRoom.status = "playing"; emitRoom({ ...currentRoom }); }
          emitStart(msg.payload);
        } else if (msg.type === "room_action") {
          emitAction(msg.payload);
        } else if (msg.type === "chat") {
          emitChat(msg.payload);
        }
      } catch (_e) {}
    };
  }

  function waitIceGathering(peerConn) {
    return new Promise((resolve) => {
      if (peerConn.iceGatheringState === "complete") return resolve();
      const timer = setTimeout(resolve, 2500);
      peerConn.onicegatheringstatechange = () => {
        if (peerConn.iceGatheringState === "complete") { clearTimeout(timer); resolve(); }
      };
    });
  }

  const onWindowUnload = () => {
    if (mode !== "vlan" || !mqtt?.isConnected()) return;
    if (currentRoom) {
      const old = currentRoom;
      const remain = (old.players || []).filter((p) => p.id !== myUser.id);
      const nextHostId = remain.length ? (old.hostId === myUser.id ? remain[0].id : old.hostId) : "";
      const leavePayload = { sig: BATTLE_SITE_SIG, type: "leave_req", code: old.code, userId: myUser.id, nick, newHostId: nextHostId };
      if (isAutoP2PHealthy() && autoDc) {
        try { autoDc.send(JSON.stringify({ ...leavePayload, _rtc: "leave_req" })); } catch (_e) {}
      }
      mqtt.publish(`${VLAN_ROOT}/room/${old.code}/ctrl`, leavePayload, false);
      if (remain.length === 0) mqtt.publish(`${VLAN_ROOT}/rooms/${old.code}`, "", true);
      else publishVlanRoom({ ...old, hostId: nextHostId, status: remain.length < 2 ? "waiting" : old.status, startSeed: remain.length < 2 ? 0 : old.startSeed, startedAt: remain.length < 2 ? 0 : old.startedAt, players: remain });
    }
    mqtt.publish(`${VLAN_ROOT}/presence/${myUser.id}`, "", true);
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", onWindowUnload);
    window.addEventListener("beforeunload", onWindowUnload);
  }

  return {
    async connect() {
      emitStatus({ mode: "detecting", connected: false, p2pDirect: false, latencyMs: null, label: "正在接入跨网虚拟局域网...", onlineCount: 1 });
      const vlanOk = await tryConnectVlan(6500);
      if (vlanOk) return "vlan";

      if (mqtt) { try { mqtt.disconnect(); } catch (_e) {} mqtt = null; }
      if (!isStaticHostingOrigin()) {
        try {
          const health = await fetchJson("/api/health", {}, 1500);
          if (health && health.battle_mp) {
            await startSiteServerMode();
            return mode;
          }
        } catch (_e) {}
      }
      startBrowserLocalMode();
      return mode;
    },
    async reconnectVlan() {
      if (mode === "vlan" && mqtt) {
        emitStatus({ mode: "vlan", connected: false, p2pDirect: false, latencyMs: null, label: "正在重连跨网虚拟局域网...", onlineCount: presence.onlineCount || 1 });
        mqtt.reconnectNow?.();
        return true;
      }
      clearInterval(bcInterval);
      if (bc) { bcPost("bye"); try { bc.close(); } catch (_e) {} bc = null; }
      if (mqtt) { try { mqtt.disconnect(); } catch (_e) {} mqtt = null; }
      emitStatus({ mode: "detecting", connected: false, p2pDirect: false, latencyMs: null, label: "正在接入跨网虚拟局域网...", onlineCount: 1 });
      const vlanOk = await tryConnectVlan(6500);
      if (!vlanOk) {
        if (mqtt) { try { mqtt.disconnect(); } catch (_e) {} mqtt = null; }
        startBrowserLocalMode();
        return false;
      }
      return true;
    },
    getMode() { return mode; },
    getMe() { return { ...myUser, username, nick, avatar }; },
    getRoom() { return currentRoom; },
    getPresence() { return presence; },
    isP2PConnected() { return p2pConnected || isAutoP2PHealthy(); },
    isReliableP2P() { return p2pConnected || isAutoP2PHealthy(); },

    onRawTopic(fn) { rawListeners.add(fn); return () => rawListeners.delete(fn); },
    subscribeTopics(topics) {
      const list = Array.isArray(topics) ? topics : [topics];
      const fresh = [];
      for (const t of list) {
        if (t && !extraTopics.has(t)) {
          extraTopics.add(t);
          fresh.push(t);
        }
      }
      if (mqtt?.isConnected() && fresh.length) mqtt.subscribe(fresh);
    },
    unsubscribeTopics(topics) {
      const list = Array.isArray(topics) ? topics : [topics];
      for (const t of list) extraTopics.delete(t);
      if (mqtt?.isConnected() && list.length) mqtt.unsubscribe(list);
    },
    publishTopic(topic, payload, retain = false) {
      if (retain) {
        if (payload === "" || payload === null) extraRetained.delete(topic);
        else extraRetained.set(topic, payload);
      }
      return mqtt?.isConnected() ? mqtt.publish(topic, payload, retain) : false;
    },

    async updateProfile({ username: nextUser, nick: nextNick, avatar: nextAvatar, gameId: nextGame }) {
      if (nextUser !== undefined) username = String(nextUser).trim();
      if (nextNick !== undefined) nick = String(nextNick).trim().slice(0, 18) || nick;
      if (nextAvatar !== undefined) avatar = String(nextAvatar).trim().slice(0, 6) || avatar;
      if (nextGame !== undefined) gameId = String(nextGame || "");
      myUser.username = username;
      myUser.nick = nick;
      myUser.avatar = avatar;

      if (mode === "vlan") {
        publishMyVlanPresence();
        if (currentRoom) {
          const m = currentRoom.players.find((p) => p.id === myUser.id);
          if (m) { m.nick = nick; m.avatar = avatar; m.username = username; }
          if (currentRoom.hostId === myUser.id) publishVlanRoom(currentRoom);
        }
        rebuildVlanPresence();
      } else if (mode === "site-server" && token) {
        await fetchJson("/api/battle/heartbeat", { method: "POST", body: JSON.stringify({ token, nick, avatar, gameId }) }).catch(() => {});
      } else {
        bcPost("pong", { gameId, roomId: currentRoom?.code || "", room: currentRoom });
        rebuildLocalPresence();
      }
    },

    async createRoom(gid, maxPlayers = 2) {
      gameId = gid;
      if (mode === "vlan") {
        if (currentRoom) await this.leaveRoom();
        let code = gen4Code();
        for (let i = 0; i < 20 && vlanRooms.has(code); i++) code = gen4Code();
        const room = { code, gameId: gid, hostId: myUser.id, status: "waiting", maxPlayers, players: [myPlayerBrief()] };
        emitRoom(room);
        syncRoomSubscriptions(code);
        publishVlanRoom(room);
        publishMyVlanPresence();
        rebuildVlanPresence();
        return room;
      }
      if (mode === "site-server" && token) {
        const res = await fetchJson("/api/battle/room/create", { method: "POST", body: JSON.stringify({ token, gameId: gid, maxPlayers }) });
        emitRoom(res.room);
        return res.room;
      }
      const code = gen4Code();
      const room = { code, gameId: gid, hostId: myUser.id, status: "waiting", maxPlayers, players: [myPlayerBrief()] };
      bcRooms.set(code, room);
      emitRoom(room);
      bcPost("room_upsert", { gameId: gid, roomId: code, room });
      rebuildLocalPresence();
      return room;
    },

    async joinRoom(code, gid = "", quickMatch = false) {
      const cleanCode = String(code || "").trim().toUpperCase();
      if (mode === "vlan") {
        let target = null;
        if (quickMatch) {
          for (const r of vlanRooms.values()) {
            if ((!gid || r.gameId === gid) && r.status === "waiting" && (r.players?.length || 0) < r.maxPlayers) {
              target = r; break;
            }
          }
          if (!target) throw new Error("当前虚拟局域网暂无等待中的该游戏房间，请点击「创建联机房」等待伙伴加入");
        } else {
          target = vlanRooms.get(cleanCode);
          for (let w = 0; w < 8 && !target; w++) {
            await new Promise((r) => setTimeout(r, 150));
            target = vlanRooms.get(cleanCode);
          }
          if (!target) throw new Error(`未找到房间 ${cleanCode}（请确认对方仍在房间中）`);
        }
        const alreadyIn = (target.players || []).some((p) => p.id === myUser.id);
        if (!alreadyIn && (target.players?.length || 0) >= target.maxPlayers) throw new Error("该房间人数已满");
        if (currentRoom && currentRoom.code !== target.code) await this.leaveRoom();
        clearPeerLeft(myUser.id);
        for (const p of (target.players || [])) clearPeerLeft(p.id);

        gameId = target.gameId;
        const mergedPlayers = alreadyIn ? target.players : mergeRoomPlayers(target.players || [], [myPlayerBrief()], target.maxPlayers);
        const room = {
          code: target.code,
          gameId: target.gameId,
          hostId: target.hostId,
          status: target.status,
          maxPlayers: target.maxPlayers,
          players: mergedPlayers,
          startSeed: target.startSeed || 0,
          startedAt: target.startedAt || 0,
          countdownMs: target.countdownMs || 3000
        };
        syncRoomSubscriptions(room.code);
        emitRoom(room);
        mqtt.publish(`${VLAN_ROOT}/room/${room.code}/ctrl`, { sig: BATTLE_SITE_SIG, type: "join_req", user: myPlayerBrief() }, false);
        publishVlanRoom(room);
        publishMyVlanPresence();
        rebuildVlanPresence();
        setTimeout(() => {
          if (mode === "vlan" && currentRoom?.code === room.code && mqtt?.isConnected() && !isAutoP2PHealthy()) {
            const readyMsg = { sig: BATTLE_SITE_SIG, type: "rtc_ready", fromId: myUser.id, code: room.code };
            mqtt.publish(`${VLAN_ROOT}/room/${room.code}/ctrl`, readyMsg, false);
            mqtt.publish(`${VLAN_ROOT}/room/${room.code}/rtc`, readyMsg, false);
          }
        }, 180);

        if (
          room.status === "playing" &&
          room.startSeed &&
          room.startSeed !== lastStartSeed &&
          Date.now() - (room.startedAt || 0) < 20000
        ) {
          lastStartSeed = room.startSeed;
          sendStartAck(room.code, room.startSeed);
          emitStart({
            sig: BATTLE_SITE_SIG,
            type: "room_start",
            code: room.code,
            gameId: room.gameId,
            seed: room.startSeed,
            startedAt: room.startedAt,
            countdownMs: room.countdownMs || 3000,
            room
          });
        }
        return room;
      }

      if (mode === "site-server" && token) {
        const res = await fetchJson("/api/battle/room/join", { method: "POST", body: JSON.stringify({ token, code: cleanCode, gameId: gid || gameId, quickMatch }) });
        emitRoom(res.room);
        return res.room;
      }
      let target = null;
      if (quickMatch) {
        for (const r of bcRooms.values()) {
          if (r.gameId === (gid || gameId) && r.status === "waiting" && r.players.length < r.maxPlayers) { target = r; break; }
        }
        if (!target) throw new Error("当前暂无待加入房间");
      } else {
        target = bcRooms.get(cleanCode);
        if (!target) throw new Error(`未找到房间 ${cleanCode}`);
      }
      if (!target.players.some((p) => p.id === myUser.id)) {
        if (target.players.length >= target.maxPlayers) throw new Error("房间已满");
        target.players.push(myPlayerBrief());
      }
      bcRooms.set(target.code, target);
      emitRoom(target);
      bcPost("room_upsert", { gameId: target.gameId, roomId: target.code, room: target });
      rebuildLocalPresence();
      return target;
    },

    async leaveRoom() {
      clearStartRetryTimers();
      lastStartSeed = 0;
      startAckReceived = false;
      const wasP2POpen = isAutoP2PHealthy();
      const oldDc = autoDc;
      if (mode === "vlan") {
        if (!currentRoom) {
          teardownAutoRtc();
          return;
        }
        const old = currentRoom;
        const remain = (old.players || []).filter((p) => p.id !== myUser.id);
        const nextHostId = remain.length ? (old.hostId === myUser.id ? remain[0].id : old.hostId) : "";
        const leavePayload = {
          sig: BATTLE_SITE_SIG,
          type: "leave_req",
          code: old.code,
          userId: myUser.id,
          nick,
          newHostId: nextHostId
        };
        if (wasP2POpen && oldDc) {
          try { oldDc.send(JSON.stringify({ ...leavePayload, _rtc: "leave_req" })); } catch (_e) {}
        }
        mqtt?.publish(`${VLAN_ROOT}/room/${old.code}/ctrl`, leavePayload, false);

        if (remain.length === 0) {
          vlanRooms.delete(old.code);
          mqtt?.publish(`${VLAN_ROOT}/rooms/${old.code}`, "", true);
        } else {
          publishVlanRoom({
            ...old,
            hostId: nextHostId,
            status: remain.length < 2 ? "waiting" : old.status,
            startSeed: remain.length < 2 ? 0 : old.startSeed,
            startedAt: remain.length < 2 ? 0 : old.startedAt,
            players: remain
          });
        }
        teardownAutoRtc();
        syncRoomSubscriptions("");
        emitRoom(null);
        publishMyVlanPresence();
        rebuildVlanPresence();
        return;
      }
      teardownAutoRtc();
      if (mode === "site-server" && token) {
        await fetchJson("/api/battle/room/leave", { method: "POST", body: JSON.stringify({ token }) }).catch(() => {});
        emitRoom(null);
        return;
      }
      if (currentRoom) {
        const old = currentRoom;
        old.players = old.players.filter((p) => p.id !== myUser.id);
        if (old.players.length === 0) { bcRooms.delete(old.code); bcPost("room_delete", { code: old.code }); }
        else { if (old.hostId === myUser.id) old.hostId = old.players[0].id; bcRooms.set(old.code, old); bcPost("room_upsert", { gameId: old.gameId, roomId: old.code, room: old }); }
      }
      emitRoom(null);
      rebuildLocalPresence();
    },

    async startRoom() {
      if (!currentRoom) throw new Error("未在房间中");
      if (currentRoom.hostId !== myUser.id) throw new Error("仅房主可开始对局");
      const seed = Math.floor(Math.random() * 1000000000) + 1;
      const startedAt = Date.now();
      const countdownMs = 3000;

      if (mode === "vlan") {
        lastStartSeed = seed;
        startAckReceived = false;
        clearStartRetryTimers();
        currentRoom.status = "playing";
        currentRoom.startSeed = seed;
        currentRoom.startedAt = startedAt;
        currentRoom.countdownMs = countdownMs;
        publishVlanRoom(currentRoom);

        const startPayload = {
          sig: BATTLE_SITE_SIG,
          type: "room_start",
          code: currentRoom.code,
          gameId: currentRoom.gameId,
          seed,
          startedAt,
          countdownMs,
          room: currentRoom
        };
        if (isAutoP2PHealthy()) {
          try { autoDc.send(JSON.stringify({ ...startPayload, _rtc: "room_start" })); } catch (_e) {}
        }
        mqtt.publish(`${VLAN_ROOT}/room/${currentRoom.code}/ctrl`, startPayload, false);

        if ((currentRoom.players?.length || 0) >= 2) {
          const targetCode = currentRoom.code;
          startRetryTimers.push(setTimeout(() => {
            if (!startAckReceived && currentRoom?.code === targetCode && lastStartSeed === seed && mqtt?.isConnected()) {
              mqtt.publish(`${VLAN_ROOT}/room/${targetCode}/ctrl`, startPayload, false);
            }
          }, 360));
          startRetryTimers.push(setTimeout(() => {
            if (!startAckReceived && currentRoom?.code === targetCode && lastStartSeed === seed && mqtt?.isConnected()) {
              publishVlanRoom(currentRoom);
              mqtt.publish(`${VLAN_ROOT}/room/${targetCode}/ctrl`, startPayload, false);
            }
          }, 950));
        }

        emitRoom({ ...currentRoom });
        emitStart(startPayload);
        return startPayload;
      }
      if (mode === "site-server" && token) {
        return fetchJson("/api/battle/room/start", { method: "POST", body: JSON.stringify({ token }) });
      }
      currentRoom.status = "playing";
      currentRoom.startSeed = seed;
      currentRoom.startedAt = startedAt;
      currentRoom.countdownMs = countdownMs;
      const startPayload = { code: currentRoom.code, gameId: currentRoom.gameId, seed, startedAt, countdownMs, room: currentRoom };
      if (p2pConnected && dc?.readyState === "open") dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "room_start", payload: startPayload }));
      else { bcRooms.set(currentRoom.code, currentRoom); bcPost("room_start", startPayload); }
      emitRoom(currentRoom);
      emitStart(startPayload);
      return startPayload;
    },

    sendAction(payload, actionOpts = {}) {
      if (!currentRoom) return;
      const reliable = actionOpts.reliable ?? RELIABLE_ACTION_TYPES.has(payload?.type);
      const mid = `${myUser.id.slice(-3)}_${++msgSeq}`;
      if (mode === "vlan") {
        const p2pHealthy = isAutoP2PHealthy();
        if (p2pHealthy) {
          try {
            autoDc.send(JSON.stringify({
              sig: BATTLE_SITE_SIG,
              _rtc: "action",
              mid,
              fromId: myUser.id,
              fromNick: nick,
              payload: payload || {}
            }));
            if (!reliable) return;
          } catch (_e) {}
        }
        mqtt?.publish(`${VLAN_ROOT}/room/${currentRoom.code}/msg`, {
          sig: BATTLE_SITE_SIG,
          mid,
          code: currentRoom.code,
          fromId: myUser.id,
          fromNick: nick,
          payload: payload || {}
        }, false);
      } else if (mode === "site-server" && token) {
        fetchJson("/api/battle/room/action", { method: "POST", body: JSON.stringify({ token, payload }) }).catch(() => {});
      } else if (p2pConnected && dc?.readyState === "open") {
        dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "room_action", payload: { code: currentRoom.code, fromId: myUser.id, fromNick: nick, payload } }));
      } else {
        bcPost("room_action", { code: currentRoom.code, payload });
      }
    },

    async sendChat(text) {
      const clean = String(text || "").trim().slice(0, 120);
      if (!clean) return;
      const msg = {
        sig: BATTLE_SITE_SIG, id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        fromId: myUser.id, fromNick: nick, username, avatar, roomId: currentRoom?.code || "", text: clean, ts: Date.now()
      };
      if (mode === "vlan") {
        emitChat(msg);
        if (currentRoom && autoP2POpen && autoDc?.readyState === "open") {
          try { autoDc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, _rtc: "chat", msg })); return; } catch (_e) {}
        }
        mqtt?.publish(`${VLAN_ROOT}/lobby_chat`, msg, false);
        return;
      }
      if (mode === "site-server" && token) {
        await fetchJson("/api/battle/chat", { method: "POST", body: JSON.stringify({ token, text: clean }) });
        return;
      }
      emitChat(msg);
      if (p2pConnected && dc?.readyState === "open") dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "chat", payload: msg }));
      else bcPost("chat", msg);
    },

    async createP2POffer(gid) {
      p2pGameId = gid || gameId;
      if (pc) try { pc.close(); } catch (_e) {}
      pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
      const code = gen4Code();
      setupP2PChannel(pc.createDataChannel("battle"), code);
      emitRoom({ code, gameId: p2pGameId, hostId: myUser.id, status: "waiting", maxPlayers: 2, players: [myPlayerBrief()], isP2P: true });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIceGathering(pc);
      return encodeSig({ kind: "offer", gid: p2pGameId, code, sdp: pc.localDescription });
    },
    async acceptP2POffer(offerToken) {
      const parsed = decodeSig(offerToken);
      if (parsed.kind !== "offer" || !parsed.sdp) throw new Error("无效的 P2P 邀请码");
      p2pGameId = parsed.gid || gameId;
      if (pc) try { pc.close(); } catch (_e) {}
      pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
      pc.ondatachannel = (ev) => setupP2PChannel(ev.channel, parsed.code);
      await pc.setRemoteDescription(parsed.sdp);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await waitIceGathering(pc);
      return { gameId: p2pGameId, answerToken: encodeSig({ kind: "answer", gid: p2pGameId, code: parsed.code, sdp: pc.localDescription }) };
    },
    async completeP2PAnswer(answerToken) {
      if (!pc) throw new Error("请先生成 P2P 邀请码");
      const parsed = decodeSig(answerToken);
      if (parsed.kind !== "answer" || !parsed.sdp) throw new Error("无效的 P2P 应答码");
      await pc.setRemoteDescription(parsed.sdp);
      return true;
    },

    destroy() {
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", onWindowUnload);
        window.removeEventListener("beforeunload", onWindowUnload);
      }
      clearStartRetryTimers();
      for (const t of peerLeaveGraceTimers.values()) clearTimeout(t);
      peerLeaveGraceTimers.clear();
      teardownAutoRtc();
      clearInterval(vlanHbTimer);
      clearInterval(vlanPingTimer);
      clearInterval(hbTimer);
      clearInterval(bcInterval);
      if (currentRoom && mode === "vlan") {
        onWindowUnload();
      }
      if (mqtt) try { mqtt.disconnect(); } catch (_e) {}
      if (sse) try { sse.close(); } catch (_e) {}
      if (bc) { bcPost("bye"); try { bc.close(); } catch (_e) {} }
      if (pc) try { pc.close(); } catch (_e) {}
    }
  };
}
