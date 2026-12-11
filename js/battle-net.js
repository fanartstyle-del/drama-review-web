import { createMqttVlanClient } from "./battle-mqtt.js";

export const BATTLE_SITE_SIG = "drama-battle-v1";
export const VLAN_ROOT = "drama_battle_vlan_v5/1eihtlr0mv7";
const BC_CHANNEL_NAME = "drama_battle_site_only_v2";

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

  // Virtual LAN maps
  let mqtt = null;
  let vlanHbTimer = null;
  const vlanPeers = new Map(); // id -> { id, username, nick, avatar, gameId, roomId, ts }
  const vlanRooms = new Map(); // code -> room
  const rawListeners = new Set();

  // Fallback local SSE + BroadcastChannel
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
  };
  const emitStart = (info) => opts.onStart?.(info);
  const emitAction = (msg) => opts.onAction?.(msg);
  const emitChat = (msg) => opts.onChat?.(msg);

  function myPlayerBrief() {
    return { id: myUser.id, username, nick, avatar };
  }

  function rebuildVlanPresence() {
    const now = Date.now();
    for (const [id, p] of vlanPeers.entries()) {
      if (id !== myUser.id && now - (p.ts || 0) > 50000) {
        vlanPeers.delete(id);
      }
    }
    for (const [code, r] of vlanRooms.entries()) {
      const age = now - (r.updatedAt || 0);
      if (age > 55000) {
        vlanRooms.delete(code);
        continue;
      }
      if (age > 25000) {
        r.players = (r.players || []).filter((pl) => pl.id === myUser.id || vlanPeers.has(pl.id));
        if (r.players.length === 0) {
          vlanRooms.delete(code);
        }
      }
    }

    const usersMap = new Map();
    usersMap.set(myUser.id, {
      id: myUser.id,
      username,
      nick,
      avatar,
      gameId,
      roomId: currentRoom?.code || ""
    });
    for (const p of vlanPeers.values()) {
      if (p.id !== myUser.id) {
        usersMap.set(p.id, {
          id: p.id,
          username: p.username || "",
          nick: p.nick || "玩家",
          avatar: p.avatar || "🎮",
          gameId: p.gameId || "",
          roomId: p.roomId || ""
        });
      }
    }
    const users = Array.from(usersMap.values());
    const rooms = Array.from(vlanRooms.values()).map((r) => ({
      code: r.code,
      gameId: r.gameId,
      hostId: r.hostId,
      status: r.status,
      maxPlayers: r.maxPlayers,
      players: r.players || []
    }));

    presence = { users, rooms, onlineCount: users.length };
    emitPresence();

    if (mqtt?.isConnected()) {
      emitStatus({
        mode: "vlan",
        connected: true,
        label: "跨网虚拟局域网已连通",
        onlineCount: users.length
      });
    }
  }

  function publishMyVlanPresence() {
    if (!mqtt?.isConnected()) return;
    mqtt.publish(`${VLAN_ROOT}/presence/${myUser.id}`, {
      sig: BATTLE_SITE_SIG,
      id: myUser.id,
      username,
      nick,
      avatar,
      gameId,
      roomId: currentRoom?.code || "",
      ts: Date.now()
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
        `${VLAN_ROOT}/room/${subscribedRoomCode}/msg`
      ]);
      subscribedRoomCode = "";
    }
    if (code && subscribedRoomCode !== code) {
      mqtt.subscribe([
        `${VLAN_ROOT}/room/${code}/ctrl`,
        `${VLAN_ROOT}/room/${code}/msg`
      ]);
      subscribedRoomCode = code;
    }
  }

  function handleVlanMessage(topic, payloadText, retained) {
    let data = null;
    if (payloadText) {
      try { data = JSON.parse(payloadText); } catch (_e) { return; }
    }

    // Forward to social or custom raw listeners first
    for (const fn of rawListeners) {
      try { fn(topic, data, payloadText, retained); } catch (_e) {}
    }

    if (topic.startsWith(`${VLAN_ROOT}/presence/`)) {
      const id = topic.slice(`${VLAN_ROOT}/presence/`.length);
      if (!data || !payloadText) {
        vlanPeers.delete(id);
      } else if (data.sig === BATTLE_SITE_SIG) {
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
          syncRoomSubscriptions("");
          emitRoom(null);
        }
      } else if (data.sig === BATTLE_SITE_SIG) {
        if (Date.now() - (data.updatedAt || 0) > 55000) return;
        vlanRooms.set(code, data);
        if (currentRoom?.code === code) {
          const updated = {
            code: data.code,
            gameId: data.gameId,
            hostId: data.hostId,
            status: data.status,
            maxPlayers: data.maxPlayers,
            players: data.players || []
          };
          emitRoom(updated);
        }
      }
      rebuildVlanPresence();
      return;
    }

    if (topic === `${VLAN_ROOT}/lobby_chat` && data && !retained) {
      if (data.sig === BATTLE_SITE_SIG && data.fromId !== myUser.id) {
        if (!data.roomId || currentRoom?.code === data.roomId) {
          emitChat(data);
        }
      }
      return;
    }

    if (currentRoom && topic === `${VLAN_ROOT}/room/${currentRoom.code}/ctrl` && data) {
      if (data.sig !== BATTLE_SITE_SIG) return;
      if (data.type === "join_req" && currentRoom.hostId === myUser.id && data.user) {
        const list = currentRoom.players || [];
        if (!list.some((p) => p.id === data.user.id) && list.length < currentRoom.maxPlayers) {
          currentRoom.players = [...list, data.user];
          publishVlanRoom(currentRoom);
          emitRoom({ ...currentRoom });
          rebuildVlanPresence();
        }
      } else if (data.type === "room_start") {
        if (data.seed && data.seed === lastStartSeed) return;
        lastStartSeed = data.seed || Date.now();
        currentRoom.status = "playing";
        if (data.room?.players) currentRoom.players = data.room.players;
        emitRoom({ ...currentRoom });
        emitStart(data);
      }
      return;
    }

    if (currentRoom && topic === `${VLAN_ROOT}/room/${currentRoom.code}/msg` && data) {
      if (data.sig === BATTLE_SITE_SIG && data.fromId !== myUser.id) {
        emitAction(data);
      }
    }
  }

  async function tryConnectVlan(timeoutMs = 4500) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, timeoutMs);

      mqtt = createMqttVlanClient({
        clientId: `db_${myUser.id}_${Math.random().toString(36).slice(2, 6)}`,
        willTopic: `${VLAN_ROOT}/presence/${myUser.id}`,
        willPayload: "",
        willRetain: true,
        onConnect: () => {
          mode = "vlan";
          mqtt.subscribe([
            `${VLAN_ROOT}/presence/+`,
            `${VLAN_ROOT}/rooms/+`,
            `${VLAN_ROOT}/lobby_chat`
          ]);
          if (subscribedRoomCode) {
            mqtt.subscribe([
              `${VLAN_ROOT}/room/${subscribedRoomCode}/ctrl`,
              `${VLAN_ROOT}/room/${subscribedRoomCode}/msg`
            ]);
          }
          publishMyVlanPresence();
          if (currentRoom && currentRoom.hostId === myUser.id) {
            publishVlanRoom(currentRoom);
          }
          rebuildVlanPresence();
          clearInterval(vlanHbTimer);
          vlanHbTimer = setInterval(() => {
            publishMyVlanPresence();
            if (currentRoom && currentRoom.hostId === myUser.id) {
              publishVlanRoom(currentRoom);
            }
            rebuildVlanPresence();
          }, 15000);

          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(true);
          }
        },
        onDisconnect: () => {
          emitStatus({
            mode: "vlan",
            connected: false,
            label: "虚拟局域网重连中...",
            onlineCount: presence.onlineCount || 0
          });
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
    sse.addEventListener("open", () => {
      emitStatus({ mode: "site-server", connected: true, label: "本机联机服务器在线", onlineCount: presence.onlineCount || 1 });
    });
    sse.addEventListener("presence", (e) => {
      try {
        presence = JSON.parse(e.data);
        emitPresence();
        emitStatus({ mode: "site-server", connected: true, label: "本机联机服务器在线", onlineCount: presence.onlineCount || 1 });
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
    emitStatus({ mode, connected: true, label: "离线同源 / P2P 模式", onlineCount: 1 });
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(BC_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sig !== BATTLE_SITE_SIG || msg.fromId === myUser.id) return;
        bcPeers.set(msg.fromId, {
          id: msg.fromId,
          username: msg.username || "",
          nick: msg.fromNick || "玩家",
          avatar: msg.fromAvatar || "🎮",
          gameId: msg.payload?.gameId || bcPeers.get(msg.fromId)?.gameId || "",
          roomId: msg.payload?.roomId ?? (bcPeers.get(msg.fromId)?.roomId || ""),
          ts: Date.now()
        });
        if (msg.type === "hello") {
          bcPost("pong", { gameId, roomId: currentRoom?.code || "", room: currentRoom });
          rebuildLocalPresence();
        } else if (msg.type === "pong") {
          if (msg.payload?.room) bcRooms.set(msg.payload.room.code, msg.payload.room);
          rebuildLocalPresence();
        } else if (msg.type === "bye") {
          bcPeers.delete(msg.fromId);
          rebuildLocalPresence();
        } else if (msg.type === "room_upsert" && msg.payload?.room) {
          bcRooms.set(msg.payload.room.code, msg.payload.room);
          if (currentRoom?.code === msg.payload.room.code) emitRoom(msg.payload.room);
          rebuildLocalPresence();
        } else if (msg.type === "room_delete" && msg.payload?.code) {
          bcRooms.delete(msg.payload.code);
          if (currentRoom?.code === msg.payload.code) emitRoom(null);
          rebuildLocalPresence();
        } else if (msg.type === "room_start" && currentRoom && msg.payload?.code === currentRoom.code) {
          currentRoom.status = "playing";
          emitRoom(currentRoom);
          emitStart(msg.payload);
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
      emitStatus({ mode: "p2p", connected: true, label: "跨端 P2P 已直连", onlineCount: 2 });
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
            code,
            gameId: gid,
            hostId: currentRoom?.hostId || myUser.id,
            status: "waiting",
            maxPlayers: 2,
            players: currentRoom?.hostId === myUser.id ? [myPlayerBrief(), peer] : [peer, myPlayerBrief()],
            isP2P: true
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

  return {
    async connect() {
      emitStatus({ mode: "detecting", connected: false, label: "正在接入跨网虚拟局域网...", onlineCount: 1 });
      const vlanOk = await tryConnectVlan(4600);
      if (vlanOk) return "vlan";

      // Clean failed MQTT if offline, fallback to local server or BroadcastChannel
      if (mqtt) { try { mqtt.disconnect(); } catch (_e) {} mqtt = null; }
      try {
        const health = await fetchJson("/api/health", {}, 1500);
        if (health && health.battle_mp) {
          await startSiteServerMode();
          return mode;
        }
      } catch (_e) {}
      startBrowserLocalMode();
      return mode;
    },
    getMode() { return mode; },
    getMe() { return { ...myUser, username, nick, avatar }; },
    getRoom() { return currentRoom; },
    getPresence() { return presence; },
    isP2PConnected() { return p2pConnected; },

    // Raw topic hooks for Battle Social (members, friend requests, 1v1 DMs)
    onRawTopic(fn) { rawListeners.add(fn); return () => rawListeners.delete(fn); },
    subscribeTopics(topics) { if (mqtt) mqtt.subscribe(topics); },
    unsubscribeTopics(topics) { if (mqtt) mqtt.unsubscribe(topics); },
    publishTopic(topic, payload, retain = false) {
      return mqtt ? mqtt.publish(topic, payload, retain) : false;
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
        const room = {
          code,
          gameId: gid,
          hostId: myUser.id,
          status: "waiting",
          maxPlayers,
          players: [myPlayerBrief()]
        };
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
              target = r;
              break;
            }
          }
          if (!target) throw new Error("当前虚拟局域网暂无等待中的该游戏房间，请点击「创建联机房」等待伙伴加入");
        } else {
          target = vlanRooms.get(cleanCode);
          if (!target) throw new Error(`未找到房间 ${cleanCode}（请确认对方仍在房间中）`);
        }
        const alreadyIn = (target.players || []).some((p) => p.id === myUser.id);
        if (!alreadyIn && (target.players?.length || 0) >= target.maxPlayers) {
          throw new Error("该房间人数已满");
        }
        if (currentRoom && currentRoom.code !== target.code) {
          await this.leaveRoom();
        }
        gameId = target.gameId;
        const mergedPlayers = alreadyIn ? target.players : [...(target.players || []), myPlayerBrief()];
        const room = {
          code: target.code,
          gameId: target.gameId,
          hostId: target.hostId,
          status: target.status,
          maxPlayers: target.maxPlayers,
          players: mergedPlayers
        };
        emitRoom(room);
        syncRoomSubscriptions(room.code);
        mqtt.publish(`${VLAN_ROOT}/room/${room.code}/ctrl`, { sig: BATTLE_SITE_SIG, type: "join_req", user: myPlayerBrief() }, false);
        // Optimistic retained sync in case host is briefly busy, ensuring room roster immediately updates
        publishVlanRoom(room);
        publishMyVlanPresence();
        rebuildVlanPresence();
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
      if (mode === "vlan") {
        if (!currentRoom) return;
        const old = currentRoom;
        const remain = (old.players || []).filter((p) => p.id !== myUser.id);
        syncRoomSubscriptions("");
        emitRoom(null);
        if (remain.length === 0) {
          vlanRooms.delete(old.code);
          mqtt?.publish(`${VLAN_ROOT}/rooms/${old.code}`, "", true);
        } else {
          const updated = {
            ...old,
            hostId: old.hostId === myUser.id ? remain[0].id : old.hostId,
            status: remain.length < 2 ? "waiting" : old.status,
            players: remain
          };
          publishVlanRoom(updated);
        }
        publishMyVlanPresence();
        rebuildVlanPresence();
        return;
      }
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

      if (mode === "vlan") {
        lastStartSeed = seed;
        currentRoom.status = "playing";
        publishVlanRoom(currentRoom);
        const startPayload = { sig: BATTLE_SITE_SIG, type: "room_start", code: currentRoom.code, gameId: currentRoom.gameId, seed, room: currentRoom };
        mqtt.publish(`${VLAN_ROOT}/room/${currentRoom.code}/ctrl`, startPayload, false);
        emitRoom({ ...currentRoom });
        emitStart(startPayload);
        return startPayload;
      }
      if (mode === "site-server" && token) {
        return fetchJson("/api/battle/room/start", { method: "POST", body: JSON.stringify({ token }) });
      }
      currentRoom.status = "playing";
      const startPayload = { code: currentRoom.code, gameId: currentRoom.gameId, seed, room: currentRoom };
      if (p2pConnected && dc?.readyState === "open") dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "room_start", payload: startPayload }));
      else { bcRooms.set(currentRoom.code, currentRoom); bcPost("room_start", startPayload); }
      emitRoom(currentRoom);
      emitStart(startPayload);
      return startPayload;
    },

    sendAction(payload) {
      if (!currentRoom) return;
      if (mode === "vlan") {
        mqtt?.publish(`${VLAN_ROOT}/room/${currentRoom.code}/msg`, {
          sig: BATTLE_SITE_SIG,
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
        sig: BATTLE_SITE_SIG,
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        fromId: myUser.id,
        fromNick: nick,
        username,
        avatar,
        roomId: currentRoom?.code || "",
        text: clean,
        ts: Date.now()
      };
      if (mode === "vlan") {
        emitChat(msg);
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
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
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
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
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
      clearInterval(vlanHbTimer);
      clearInterval(hbTimer);
      clearInterval(bcInterval);
      if (currentRoom && mode === "vlan") {
        const remain = (currentRoom.players || []).filter((p) => p.id !== myUser.id);
        if (remain.length === 0) mqtt?.publish(`${VLAN_ROOT}/rooms/${currentRoom.code}`, "", true);
      }
      if (mqtt) try { mqtt.disconnect(); } catch (_e) {}
      if (sse) try { sse.close(); } catch (_e) {}
      if (bc) { bcPost("bye"); try { bc.close(); } catch (_e) {} }
      if (pc) try { pc.close(); } catch (_e) {}
    }
  };
}
