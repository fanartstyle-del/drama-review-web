const BATTLE_SITE_SIG = "drama-battle-v1";
const BC_CHANNEL_NAME = "drama_battle_site_only_v1";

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
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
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
  if (!obj || obj.sig !== BATTLE_SITE_SIG) {
    throw new Error("非本网站联机验证码，已拒绝连接");
  }
  return obj;
}

export function createBattleNet(opts = {}) {
  let nick = String(opts.nick || "战士").trim().slice(0, 18) || "战士";
  let avatar = String(opts.avatar || "⚡").trim().slice(0, 6) || "⚡";
  let gameId = "";
  let mode = "detecting"; // "site-server" | "browser-local"
  let myUser = { id: randId("L"), nick, avatar };
  let token = "";
  let sse = null;
  let hbTimer = null;
  let currentRoom = null;
  let presence = { users: [], rooms: [], onlineCount: 1 };

  // Browser-local fallback state (same-origin BroadcastChannel + optional WebRTC P2P)
  let bc = null;
  const bcPeers = new Map(); // id -> { id, nick, avatar, gameId, roomId, ts }
  const bcRooms = new Map(); // code -> room
  let bcInterval = null;

  // WebRTC P2P direct channel (zero-server cross-device fallback)
  let pc = null;
  let dc = null;
  let p2pConnected = false;
  let p2pGameId = "";

  const emitStatus = (s) => opts.onStatus?.(s);
  const emitPresence = () => {
    opts.onPresence?.(presence);
  };
  const emitRoom = (room) => {
    currentRoom = room || null;
    opts.onRoom?.(currentRoom);
  };
  const emitStart = (info) => opts.onStart?.(info);
  const emitAction = (msg) => opts.onAction?.(msg);
  const emitChat = (msg) => opts.onChat?.(msg);

  function rebuildLocalPresence() {
    const now = Date.now();
    for (const [k, v] of bcPeers.entries()) {
      if (now - v.ts > 16000) bcPeers.delete(k);
    }
    for (const [code, r] of bcRooms.entries()) {
      r.players = r.players.filter((p) => p.id === myUser.id || bcPeers.has(p.id) || p.isP2P);
      if (r.players.length === 0) bcRooms.delete(code);
    }
    const users = [{ id: myUser.id, nick, avatar, gameId, roomId: currentRoom?.code || "" }];
    for (const p of bcPeers.values()) {
      if (p.id !== myUser.id) users.push(p);
    }
    presence = {
      users,
      rooms: Array.from(bcRooms.values()),
      onlineCount: users.length
    };
    emitPresence();
  }

  function bcPost(type, payload = {}) {
    if (!bc) return;
    try {
      bc.postMessage({
        sig: BATTLE_SITE_SIG,
        fromId: myUser.id,
        fromNick: nick,
        fromAvatar: avatar,
        type,
        payload
      });
    } catch (_e) {}
  }

  function startBrowserLocalMode() {
    mode = "browser-local";
    emitStatus({
      mode,
      connected: true,
      label: "同源浏览器直连 + P2P 房码",
      onlineCount: 1
    });

    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(BC_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sig !== BATTLE_SITE_SIG || msg.fromId === myUser.id) return;
        const fromId = msg.fromId;
        bcPeers.set(fromId, {
          id: fromId,
          nick: msg.fromNick || "在线玩家",
          avatar: msg.fromAvatar || "🎮",
          gameId: msg.payload?.gameId || bcPeers.get(fromId)?.gameId || "",
          roomId: msg.payload?.roomId ?? (bcPeers.get(fromId)?.roomId || ""),
          ts: Date.now()
        });

        switch (msg.type) {
          case "hello":
            if (msg.payload?.rooms) {
              for (const r of msg.payload.rooms) {
                bcRooms.set(r.code, r);
              }
            }
            bcPost("pong", { gameId, roomId: currentRoom?.code || "", room: currentRoom });
            rebuildLocalPresence();
            break;
          case "pong":
            if (msg.payload?.room) bcRooms.set(msg.payload.room.code, msg.payload.room);
            rebuildLocalPresence();
            break;
          case "bye":
            bcPeers.delete(fromId);
            rebuildLocalPresence();
            break;
          case "room_upsert": {
            const r = msg.payload?.room;
            if (r) {
              bcRooms.set(r.code, r);
              if (currentRoom && currentRoom.code === r.code) {
                emitRoom(r);
              }
            }
            rebuildLocalPresence();
            break;
          }
          case "room_delete":
            if (msg.payload?.code) {
              bcRooms.delete(msg.payload.code);
              if (currentRoom?.code === msg.payload.code) emitRoom(null);
            }
            rebuildLocalPresence();
            break;
          case "room_start":
            if (currentRoom && msg.payload?.code === currentRoom.code) {
              currentRoom.status = "playing";
              bcRooms.set(currentRoom.code, currentRoom);
              emitRoom(currentRoom);
              emitStart(msg.payload);
            }
            break;
          case "room_action":
            if (currentRoom && msg.payload?.code === currentRoom.code) {
              emitAction({
                code: currentRoom.code,
                fromId,
                fromNick: msg.fromNick || "对手",
                payload: msg.payload.payload || {}
              });
            }
            break;
          case "chat":
            if (!msg.payload?.roomId || (currentRoom && currentRoom.code === msg.payload.roomId)) {
              emitChat(msg.payload);
            }
            break;
        }
      };

      bcPost("hello", { gameId, roomId: "", rooms: [] });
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
      channel.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "p2p_hello", user: { id: myUser.id, nick, avatar }, gameId: p2pGameId, code: hostRoomCode }));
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
          const peer = { id: msg.user.id, nick: msg.user.nick, avatar: msg.user.avatar, isP2P: true };
          const code = currentRoom?.code || msg.code || hostRoomCode || gen4Code();
          const gid = p2pGameId || msg.gameId || gameId;
          const room = {
            code,
            gameId: gid,
            hostId: currentRoom?.hostId || myUser.id,
            status: "waiting",
            maxPlayers: 2,
            players: currentRoom?.hostId === myUser.id
              ? [{ id: myUser.id, nick, avatar }, peer]
              : [peer, { id: myUser.id, nick, avatar }],
            isP2P: true
          };
          emitRoom(room);
          emitChat({ fromId: "SYS", fromNick: "系统", avatar: "⚡", text: `已与本站玩家 ${peer.nick} 建立 P2P 直连！`, ts: Date.now() });
        } else if (msg.type === "room_start") {
          if (currentRoom) {
            currentRoom.status = "playing";
            emitRoom(currentRoom);
          }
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
        if (peerConn.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  }

  async function startSiteServerMode() {
    mode = "site-server";
    const authRes = await fetchJson("/api/battle/auth", {
      method: "POST",
      body: JSON.stringify({ nick, avatar, gameId, siteSig: BATTLE_SITE_SIG })
    });
    token = authRes.token;
    myUser = authRes.user;
    presence = authRes.presence || presence;
    emitPresence();

    const connectSse = () => {
      if (!token) return;
      if (sse) try { sse.close(); } catch (_e) {}
      sse = new EventSource(`/api/battle/events?token=${encodeURIComponent(token)}`);
      sse.addEventListener("open", () => {
        emitStatus({
          mode: "site-server",
          connected: true,
          label: "本网站联机服务器在线",
          onlineCount: presence.onlineCount || 1
        });
      });
      sse.addEventListener("presence", (e) => {
        try {
          presence = JSON.parse(e.data);
          emitPresence();
          emitStatus({
            mode: "site-server",
            connected: true,
            label: "本网站联机服务器在线",
            onlineCount: presence.onlineCount || 1
          });
        } catch (_err) {}
      });
      sse.addEventListener("room_state", (e) => {
        try {
          emitRoom(JSON.parse(e.data));
        } catch (_err) {}
      });
      sse.addEventListener("room_start", (e) => {
        try {
          emitStart(JSON.parse(e.data));
        } catch (_err) {}
      });
      sse.addEventListener("room_action", (e) => {
        try {
          emitAction(JSON.parse(e.data));
        } catch (_err) {}
      });
      sse.addEventListener("chat", (e) => {
        try {
          emitChat(JSON.parse(e.data));
        } catch (_err) {}
      });
      sse.onerror = () => {
        emitStatus({
          mode: "site-server",
          connected: false,
          label: "正在重连本网站服务器...",
          onlineCount: presence.onlineCount || 0
        });
      };
    };

    connectSse();
    hbTimer = setInterval(() => {
      if (!token) return;
      fetchJson("/api/battle/heartbeat", {
        method: "POST",
        body: JSON.stringify({ token, nick, avatar, gameId })
      }).catch(() => {});
    }, 15000);
  }

  return {
    async connect() {
      try {
        const health = await fetchJson("/api/health", {}, 1600);
        if (health && health.battle_mp) {
          await startSiteServerMode();
          return mode;
        }
      } catch (_e) {}
      startBrowserLocalMode();
      return mode;
    },
    getMode() {
      return mode;
    },
    getMe() {
      return { ...myUser, nick, avatar };
    },
    getRoom() {
      return currentRoom;
    },
    getPresence() {
      return presence;
    },
    isP2PConnected() {
      return p2pConnected;
    },
    async updateProfile({ nick: nextNick, avatar: nextAvatar, gameId: nextGame }) {
      if (nextNick !== undefined) nick = String(nextNick).trim().slice(0, 18) || nick;
      if (nextAvatar !== undefined) avatar = String(nextAvatar).trim().slice(0, 6) || avatar;
      if (nextGame !== undefined) gameId = String(nextGame || "");
      myUser.nick = nick;
      myUser.avatar = avatar;
      if (mode === "site-server" && token) {
        await fetchJson("/api/battle/heartbeat", {
          method: "POST",
          body: JSON.stringify({ token, nick, avatar, gameId })
        }).catch(() => {});
      } else {
        if (currentRoom) {
          const m = currentRoom.players.find((p) => p.id === myUser.id);
          if (m) {
            m.nick = nick;
            m.avatar = avatar;
          }
          bcRooms.set(currentRoom.code, currentRoom);
          bcPost("room_upsert", { gameId, roomId: currentRoom.code, room: currentRoom });
        } else {
          bcPost("pong", { gameId, roomId: "" });
        }
        rebuildLocalPresence();
      }
    },
    async createRoom(gid, maxPlayers = 2) {
      gameId = gid;
      if (mode === "site-server" && token) {
        const res = await fetchJson("/api/battle/room/create", {
          method: "POST",
          body: JSON.stringify({ token, gameId: gid, maxPlayers })
        });
        emitRoom(res.room);
        return res.room;
      }
      const code = gen4Code();
      const room = {
        code,
        gameId: gid,
        hostId: myUser.id,
        status: "waiting",
        maxPlayers,
        players: [{ id: myUser.id, nick, avatar }]
      };
      bcRooms.set(code, room);
      emitRoom(room);
      bcPost("room_upsert", { gameId: gid, roomId: code, room });
      rebuildLocalPresence();
      return room;
    },
    async joinRoom(code, gid = "", quickMatch = false) {
      if (mode === "site-server" && token) {
        const res = await fetchJson("/api/battle/room/join", {
          method: "POST",
          body: JSON.stringify({ token, code, gameId: gid || gameId, quickMatch })
        });
        emitRoom(res.room);
        return res.room;
      }
      let target = null;
      if (quickMatch) {
        for (const r of bcRooms.values()) {
          if (r.gameId === (gid || gameId) && r.status === "waiting" && r.players.length < r.maxPlayers) {
            target = r;
            break;
          }
        }
        if (!target) throw new Error("同源标签页暂无待加入房间，请先新建房间或用下方跨端 P2P 房码邀请好友");
      } else {
        target = bcRooms.get(String(code || "").trim().toUpperCase());
        if (!target) throw new Error(`未找到房间 ${code}`);
      }
      if (!target.players.some((p) => p.id === myUser.id)) {
        if (target.players.length >= target.maxPlayers) throw new Error("房间已满");
        target.players.push({ id: myUser.id, nick, avatar });
      }
      bcRooms.set(target.code, target);
      emitRoom(target);
      bcPost("room_upsert", { gameId: target.gameId, roomId: target.code, room: target });
      rebuildLocalPresence();
      return target;
    },
    async leaveRoom() {
      if (mode === "site-server" && token) {
        await fetchJson("/api/battle/room/leave", {
          method: "POST",
          body: JSON.stringify({ token })
        }).catch(() => {});
        emitRoom(null);
        return;
      }
      if (currentRoom) {
        const old = currentRoom;
        old.players = old.players.filter((p) => p.id !== myUser.id);
        if (old.players.length === 0) {
          bcRooms.delete(old.code);
          bcPost("room_delete", { code: old.code });
        } else {
          if (old.hostId === myUser.id) old.hostId = old.players[0].id;
          bcRooms.set(old.code, old);
          bcPost("room_upsert", { gameId: old.gameId, roomId: old.code, room: old });
        }
      }
      emitRoom(null);
      rebuildLocalPresence();
    },
    async startRoom() {
      if (!currentRoom) throw new Error("未在房间中");
      if (currentRoom.hostId !== myUser.id) throw new Error("仅房主可开始对局");
      const seed = Math.floor(Math.random() * 1000000000);
      if (mode === "site-server" && token) {
        const res = await fetchJson("/api/battle/room/start", {
          method: "POST",
          body: JSON.stringify({ token })
        });
        return res;
      }
      currentRoom.status = "playing";
      const startPayload = { code: currentRoom.code, gameId: currentRoom.gameId, seed, room: currentRoom };
      if (p2pConnected && dc?.readyState === "open") {
        dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "room_start", payload: startPayload }));
      } else {
        bcRooms.set(currentRoom.code, currentRoom);
        bcPost("room_start", startPayload);
      }
      emitRoom(currentRoom);
      emitStart(startPayload);
      return startPayload;
    },
    sendAction(payload) {
      if (!currentRoom) return;
      if (mode === "site-server" && token) {
        fetchJson("/api/battle/room/action", {
          method: "POST",
          body: JSON.stringify({ token, payload })
        }).catch(() => {});
      } else if (p2pConnected && dc?.readyState === "open") {
        dc.send(JSON.stringify({
          sig: BATTLE_SITE_SIG,
          type: "room_action",
          payload: { code: currentRoom.code, fromId: myUser.id, fromNick: nick, payload }
        }));
      } else {
        bcPost("room_action", { code: currentRoom.code, payload });
      }
    },
    async sendChat(text) {
      const clean = String(text || "").trim().slice(0, 120);
      if (!clean) return;
      if (mode === "site-server" && token) {
        await fetchJson("/api/battle/chat", {
          method: "POST",
          body: JSON.stringify({ token, text: clean })
        });
        return;
      }
      const msg = {
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        fromId: myUser.id,
        fromNick: nick,
        avatar,
        roomId: currentRoom?.code || "",
        text: clean,
        ts: Date.now()
      };
      emitChat(msg);
      if (p2pConnected && dc?.readyState === "open") {
        dc.send(JSON.stringify({ sig: BATTLE_SITE_SIG, type: "chat", payload: msg }));
      } else {
        bcPost("chat", msg);
      }
    },
    async createP2POffer(gid) {
      p2pGameId = gid || gameId;
      if (pc) try { pc.close(); } catch (_e) {}
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      const code = gen4Code();
      const ch = pc.createDataChannel("battle");
      setupP2PChannel(ch, code);
      const room = {
        code,
        gameId: p2pGameId,
        hostId: myUser.id,
        status: "waiting",
        maxPlayers: 2,
        players: [{ id: myUser.id, nick, avatar }],
        isP2P: true
      };
      emitRoom(room);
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
      return {
        gameId: p2pGameId,
        answerToken: encodeSig({ kind: "answer", gid: p2pGameId, code: parsed.code, sdp: pc.localDescription })
      };
    },
    async completeP2PAnswer(answerToken) {
      if (!pc) throw new Error("请先生成 P2P 邀请码");
      const parsed = decodeSig(answerToken);
      if (parsed.kind !== "answer" || !parsed.sdp) throw new Error("无效的 P2P 应答码");
      await pc.setRemoteDescription(parsed.sdp);
      return true;
    },
    destroy() {
      if (hbTimer) clearInterval(hbTimer);
      if (bcInterval) clearInterval(bcInterval);
      if (sse) try { sse.close(); } catch (_e) {}
      if (bc) {
        bcPost("bye");
        try { bc.close(); } catch (_e) {}
      }
      if (pc) try { pc.close(); } catch (_e) {}
    }
  };
}
