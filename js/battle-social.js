import { hashBattlePass } from "./battle-auth.js?v=8.3";
import { BATTLE_SITE_SIG, VLAN_ROOT } from "./battle-net.js?v=8.3";

function isStaticHostingOrigin() {
  try {
    return typeof location !== "undefined" && (
      location.protocol === "file:" || String(location.hostname || "").endsWith(".github.io")
    );
  } catch (_e) {
    return false;
  }
}

const MEMBERS_KEY = "drama_battle_members_v5";
const SESSION_USER_KEY = "drama_battle_member_session_v5";
const SOCIAL_DATA_PREFIX = "drama_battle_social_v5_";

function normUser(u) {
  return String(u || "").trim().toLowerCase();
}

function topicSeg(u) {
  return encodeURIComponent(normUser(u));
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_e) {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (_e) {}
}

export function createBattleSocial(opts = {}) {
  let net = null;
  let unsubRaw = null;
  const membersMap = new Map();
  let currentMember = null;
  let subscribedUserSeg = "";
  let socialState = {
    friends: {},
    incomingReq: {},
    sentReq: {},
    dms: {},
    unreadByPeer: {}
  };

  const emitChange = () => opts.onChange?.();
  const emitIncomingReq = (req) => opts.onIncomingRequest?.(req);
  const emitFriendAccepted = (friend) => opts.onFriendAccepted?.(friend);
  const emitFriendRejected = (info) => opts.onFriendRejected?.(info);
  const emitIncomingDm = (peerLower, msg) => opts.onIncomingDm?.(peerLower, msg);

  function loadLocalMembers() {
    const obj = loadJson(MEMBERS_KEY, {});
    for (const [k, v] of Object.entries(obj)) {
      if (v && v.username && v.passHash) membersMap.set(normUser(k), v);
    }
  }

  function persistLocalMembers() {
    const obj = {};
    for (const [k, v] of membersMap.entries()) obj[k] = v;
    saveJson(MEMBERS_KEY, obj);
  }

  async function syncServerMembers() {
    if (isStaticHostingOrigin()) return;
    try {
      const res = await fetch("/api/battle/members");
      if (!res.ok) return;
      const data = await res.json();
      if (data?.members && typeof data.members === "object") {
        for (const [k, v] of Object.entries(data.members)) {
          if (v && v.username && v.passHash) {
            const lk = normUser(k);
            const prev = membersMap.get(lk);
            if (!prev || (v.updatedAt || 0) >= (prev.updatedAt || 0)) membersMap.set(lk, v);
          }
        }
        persistLocalMembers();
      }
    } catch (_e) {}
  }

  async function saveMemberToServer(member, isRegister) {
    if (isStaticHostingOrigin()) return;
    try {
      await fetch("/api/battle/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteSig: BATTLE_SITE_SIG, isRegister, member })
      });
    } catch (_e) {}
  }

  function socialStorageKey(userLower) {
    return SOCIAL_DATA_PREFIX + userLower;
  }

  function loadSocialState(userLower) {
    const loaded = loadJson(socialStorageKey(userLower), null);
    socialState = {
      friends: loaded?.friends || {},
      incomingReq: loaded?.incomingReq || {},
      sentReq: loaded?.sentReq || {},
      dms: loaded?.dms || {},
      unreadByPeer: loaded?.unreadByPeer || {}
    };
  }

  function saveSocialState() {
    if (!currentMember) return;
    saveJson(socialStorageKey(normUser(currentMember.username)), socialState);
  }

  function subscribeMemberChannels() {
    if (!net || !currentMember) return;
    const ulSeg = topicSeg(currentMember.username);
    if (subscribedUserSeg && subscribedUserSeg !== ulSeg) {
      net.unsubscribeTopics([
        `${VLAN_ROOT}/friend_req/${subscribedUserSeg}/+`,
        `${VLAN_ROOT}/friend_req_live/${subscribedUserSeg}`,
        `${VLAN_ROOT}/friend_acc/${subscribedUserSeg}/+`,
        `${VLAN_ROOT}/dm_inbox/${subscribedUserSeg}/+`,
        `${VLAN_ROOT}/dm_live/${subscribedUserSeg}`
      ]);
    }
    subscribedUserSeg = ulSeg;
    net.subscribeTopics([
      `${VLAN_ROOT}/members/+`,
      `${VLAN_ROOT}/friend_req/${ulSeg}/+`,
      `${VLAN_ROOT}/friend_req_live/${ulSeg}`,
      `${VLAN_ROOT}/friend_acc/${ulSeg}/+`,
      `${VLAN_ROOT}/dm_inbox/${ulSeg}/+`,
      `${VLAN_ROOT}/dm_live/${ulSeg}`
    ]);
    net.publishTopic(`${VLAN_ROOT}/members/${ulSeg}`, {
      sig: BATTLE_SITE_SIG,
      ...currentMember
    }, true);

    // Ensure any locally recorded pending requests are pushed to VLAN retained mailbox
    const mySeg = topicSeg(currentMember.username);
    for (const [tLower, sr] of Object.entries(socialState.sentReq)) {
      if (socialState.friends[tLower]) {
        delete socialState.sentReq[tLower];
        continue;
      }
      const tSeg = topicSeg(sr.targetUsername || tLower);
      net.publishTopic(`${VLAN_ROOT}/friend_req/${tSeg}/${mySeg}`, {
        sig: BATTLE_SITE_SIG,
        fromUsername: currentMember.username,
        fromNick: currentMember.nick,
        fromAvatar: currentMember.avatar,
        note: sr.note || "想加你为好友，一起联机开黑！",
        ts: sr.ts || Date.now()
      }, true);
    }
  }

  function mergeDmMessages(peerLower, incomingList) {
    const list = socialState.dms[peerLower] || [];
    const seen = new Set(list.map((m) => m.id));
    let newlyAdded = null;
    for (const m of incomingList) {
      if (!m || !m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      list.push(m);
      if (normUser(m.from) === peerLower) newlyAdded = m;
    }
    list.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    socialState.dms[peerLower] = list.slice(-120);
    if (newlyAdded) {
      socialState.unreadByPeer[peerLower] = (socialState.unreadByPeer[peerLower] || 0) + 1;
      saveSocialState();
      emitChange();
      emitIncomingDm(peerLower, newlyAdded);
    }
  }

  function acceptFriendPayload(data) {
    const myLower = normUser(currentMember?.username);
    const peerLower = normUser(data.username);
    if (!peerLower || peerLower === myLower) return;
    const wasNew = !socialState.friends[peerLower];
    socialState.friends[peerLower] = {
      username: data.username,
      nick: data.nick || data.username,
      avatar: data.avatar || "🎮",
      addedAt: data.ts || Date.now()
    };
    delete socialState.sentReq[peerLower];
    delete socialState.incomingReq[peerLower];
    saveSocialState();
    emitChange();
    if (wasNew) emitFriendAccepted(socialState.friends[peerLower]);
  }

  function recordIncomingRequest(fromLower, data) {
    const myLower = normUser(currentMember?.username);
    if (!fromLower || fromLower === myLower) return;
    if (socialState.friends[fromLower]) {
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${topicSeg(myLower)}/${topicSeg(fromLower)}`, "", true);
      return;
    }
    const prev = socialState.incomingReq[fromLower];
    const incomingTs = data.ts || Date.now();
    const isFresh = !prev || incomingTs > (prev.ts || 0);
    socialState.incomingReq[fromLower] = {
      fromUsername: data.fromUsername,
      fromNick: data.fromNick || data.fromUsername,
      fromAvatar: data.fromAvatar || "🎮",
      note: data.note || "想加你为好友，一起联机开黑！",
      ts: incomingTs
    };
    saveSocialState();
    emitChange();
    if (isFresh) emitIncomingReq(socialState.incomingReq[fromLower]);
  }

  function handleRejectPayload(data, topicToClear = "") {
    const peerLower = normUser(data?.username || "");
    if (topicToClear) net?.publishTopic(topicToClear, "", true);
    if (!peerLower) return;
    if (socialState.sentReq[peerLower]) {
      delete socialState.sentReq[peerLower];
      saveSocialState();
      emitChange();
      emitFriendRejected({ username: data.username, nick: data.nick || data.username });
    }
  }

  function handleVlanTopic(topic, data) {
    if (topic.startsWith(`${VLAN_ROOT}/members/`)) {
      if (!data || data.sig !== BATTLE_SITE_SIG || !data.username || !data.passHash) return;
      const k = normUser(data.username);
      const prev = membersMap.get(k);
      if (!prev || (data.updatedAt || 0) >= (prev.updatedAt || 0)) {
        membersMap.set(k, {
          username: data.username,
          nick: data.nick || data.username,
          avatar: data.avatar || "⚡",
          passHash: data.passHash,
          createdAt: data.createdAt || Date.now(),
          updatedAt: data.updatedAt || Date.now()
        });
        persistLocalMembers();
        emitChange();
      }
      return;
    }

    if (!currentMember) return;
    const myLower = normUser(currentMember.username);
    const mySeg = topicSeg(myLower);

    // Real-time instant push channel for friend requests, cancel, reject & acceptances
    if (topic === `${VLAN_ROOT}/friend_req_live/${mySeg}`) {
      if (!data || data.sig !== BATTLE_SITE_SIG) return;
      if (data.type === "friend_acc") {
        acceptFriendPayload(data);
        net?.publishTopic(`${VLAN_ROOT}/friend_acc/${mySeg}/${topicSeg(data.username)}`, "", true);
      } else if (data.type === "friend_rej") {
        handleRejectPayload(data, `${VLAN_ROOT}/friend_acc/${mySeg}/${topicSeg(data.username)}`);
      } else if (data.type === "friend_cancel") {
        const fl = normUser(data.fromUsername);
        if (fl && socialState.incomingReq[fl]) {
          delete socialState.incomingReq[fl];
          saveSocialState();
          emitChange();
        }
      } else if (data.fromUsername) {
        recordIncomingRequest(normUser(data.fromUsername), data);
      }
      return;
    }

    // Real-time instant push channel for 1v1 DMs
    if (topic === `${VLAN_ROOT}/dm_live/${mySeg}`) {
      if (!data || data.sig !== BATTLE_SITE_SIG || !data.msg) return;
      const peerLower = normUser(data.fromLower || data.msg.from);
      if (peerLower && peerLower !== myLower) mergeDmMessages(peerLower, [data.msg]);
      return;
    }

    // Retained offline friend request
    if (topic.startsWith(`${VLAN_ROOT}/friend_req/${mySeg}/`)) {
      const fromLower = normUser(decodeURIComponent(topic.slice(`${VLAN_ROOT}/friend_req/${mySeg}/`.length)));
      if (!data) {
        if (socialState.incomingReq[fromLower]) {
          delete socialState.incomingReq[fromLower];
          saveSocialState();
          emitChange();
        }
        return;
      }
      if (data.sig !== BATTLE_SITE_SIG) return;
      recordIncomingRequest(fromLower, data);
      return;
    }

    // Retained offline friend accepted / rejected notification
    if (topic.startsWith(`${VLAN_ROOT}/friend_acc/${mySeg}/`)) {
      if (!data || data.sig !== BATTLE_SITE_SIG) return;
      if (data.type === "friend_rej") {
        handleRejectPayload(data, topic);
      } else {
        acceptFriendPayload(data);
        net?.publishTopic(topic, "", true);
      }
      return;
    }

    // Retained offline DM inbox catch-up
    if (topic.startsWith(`${VLAN_ROOT}/dm_inbox/${mySeg}/`)) {
      if (!data || data.sig !== BATTLE_SITE_SIG) return;
      const peerLower = normUser(decodeURIComponent(topic.slice(`${VLAN_ROOT}/dm_inbox/${mySeg}/`.length)));
      const msgs = Array.isArray(data.messages) ? data.messages : (data.msg ? [data.msg] : []);
      if (peerLower && msgs.length) mergeDmMessages(peerLower, msgs);
    }
  }

  loadLocalMembers();
  syncServerMembers();

  const savedSess = loadJson(SESSION_USER_KEY, null);
  if (savedSess && savedSess.username && savedSess.passHash) {
    currentMember = savedSess;
    membersMap.set(normUser(savedSess.username), savedSess);
    loadSocialState(normUser(savedSess.username));
  }

  return {
    bindNet(battleNet) {
      if (unsubRaw) unsubRaw();
      net = battleNet;
      unsubRaw = net.onRawTopic(handleVlanTopic);
      net.subscribeTopics([`${VLAN_ROOT}/members/+`]);
      if (currentMember) subscribeMemberChannels();
    },

    getCurrentMember() {
      return currentMember ? { ...currentMember } : null;
    },

    async register({ username, nick, password, avatar = "⚡" }) {
      const cleanUser = String(username || "").trim();
      if (!/^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/.test(cleanUser)) {
        throw new Error("账号名需为 2~16 位中英文、数字或下划线");
      }
      const pass = String(password || "").trim();
      if (pass.length < 4) throw new Error("账号密码至少需要 4 位");
      const key = normUser(cleanUser);
      await syncServerMembers();
      if (membersMap.has(key)) {
        throw new Error(`会员账号「${cleanUser}」已被注册，请直接登录或更换用户名`);
      }

      const member = {
        username: cleanUser,
        nick: String(nick || cleanUser).trim().slice(0, 16) || cleanUser,
        avatar: String(avatar || "⚡").slice(0, 6),
        passHash: hashBattlePass(`${key}::${pass}`),
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      membersMap.set(key, member);
      persistLocalMembers();
      await saveMemberToServer(member, true);

      currentMember = member;
      saveJson(SESSION_USER_KEY, member);
      loadSocialState(key);
      subscribeMemberChannels();
      emitChange();
      return { ...member };
    },

    async login({ username, password }) {
      const cleanUser = String(username || "").trim();
      const pass = String(password || "").trim();
      if (!cleanUser || !pass) throw new Error("请输入账号与密码");
      const key = normUser(cleanUser);
      await syncServerMembers();
      const found = membersMap.get(key);
      if (!found) throw new Error(`未找到会员账号「${cleanUser}」，请先注册`);
      const expected = hashBattlePass(`${key}::${pass}`);
      if (found.passHash !== expected) throw new Error("账号密码不正确");

      currentMember = found;
      saveJson(SESSION_USER_KEY, found);
      loadSocialState(key);
      subscribeMemberChannels();
      emitChange();
      return { ...found };
    },

    async updateCurrentProfile({ nick, avatar }) {
      if (!currentMember) return null;
      currentMember.nick = String(nick || currentMember.nick).trim().slice(0, 16) || currentMember.username;
      currentMember.avatar = String(avatar || currentMember.avatar).slice(0, 6);
      currentMember.updatedAt = Date.now();
      const key = normUser(currentMember.username);
      membersMap.set(key, { ...currentMember });
      persistLocalMembers();
      saveJson(SESSION_USER_KEY, currentMember);
      await saveMemberToServer(currentMember, false);
      net?.publishTopic(`${VLAN_ROOT}/members/${topicSeg(key)}`, { sig: BATTLE_SITE_SIG, ...currentMember }, true);
      emitChange();
      return { ...currentMember };
    },

    logout() {
      currentMember = null;
      saveJson(SESSION_USER_KEY, null);
      if (net && subscribedUserSeg) {
        net.unsubscribeTopics([
          `${VLAN_ROOT}/friend_req/${subscribedUserSeg}/+`,
          `${VLAN_ROOT}/friend_req_live/${subscribedUserSeg}`,
          `${VLAN_ROOT}/friend_acc/${subscribedUserSeg}/+`,
          `${VLAN_ROOT}/dm_inbox/${subscribedUserSeg}/+`,
          `${VLAN_ROOT}/dm_live/${subscribedUserSeg}`
        ]);
      }
      subscribedUserSeg = "";
      emitChange();
    },

    searchMembers(query = "") {
      const q = normUser(query);
      const myLower = normUser(currentMember?.username);
      const onlineList = net?.getPresence()?.users || [];
      const onlineByUser = new Map();
      for (const u of onlineList) {
        if (u.username) onlineByUser.set(normUser(u.username), u);
      }

      const pool = new Map();
      for (const [k, m] of membersMap.entries()) {
        if (k === myLower) continue;
        pool.set(k, {
          username: m.username,
          nick: m.nick || m.username,
          avatar: m.avatar || "⚡",
          online: onlineByUser.get(k) || null
        });
      }
      for (const u of onlineList) {
        const uk = normUser(u.username);
        if (!uk || uk === myLower) continue;
        if (!pool.has(uk)) pool.set(uk, { username: u.username, nick: u.nick, avatar: u.avatar || "🎮", online: u });
      }

      const out = [];
      for (const [k, item] of pool.entries()) {
        if (q && !normUser(item.username).includes(q) && !normUser(item.nick).includes(q)) continue;
        out.push({
          ...item,
          isFriend: !!socialState.friends[k],
          isSent: !!socialState.sentReq[k],
          isIncoming: !!socialState.incomingReq[k]
        });
      }
      out.sort((a, b) => Number(!!b.online) - Number(!!a.online));
      return out;
    },

    sendFriendRequest(targetUsername, note = "") {
      if (!currentMember) throw new Error("请先登录会员账号");
      const targetLower = normUser(targetUsername);
      const myLower = normUser(currentMember.username);
      if (!targetLower || targetLower === myLower) throw new Error("无法添加自己为好友");
      if (socialState.friends[targetLower]) throw new Error("对方已经是你的好友");

      const tSeg = topicSeg(targetLower);
      const mySeg = topicSeg(myLower);
      const payload = {
        sig: BATTLE_SITE_SIG,
        fromUsername: currentMember.username,
        fromNick: currentMember.nick,
        fromAvatar: currentMember.avatar,
        note: String(note || "想加你为好友，一起联机开黑！").slice(0, 60),
        ts: Date.now()
      };
      // Dual-track: retained offline queue + non-retained instant live push
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${tSeg}/${mySeg}`, payload, true);
      net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${tSeg}`, payload, false);

      socialState.sentReq[targetLower] = { targetUsername, note: payload.note, ts: payload.ts };
      saveSocialState();
      emitChange();
    },

    respondFriendRequest(fromUsername, accept) {
      if (!currentMember) return;
      const fromLower = normUser(fromUsername);
      const myLower = normUser(currentMember.username);
      const fSeg = topicSeg(fromLower);
      const mySeg = topicSeg(myLower);

      const req = socialState.incomingReq[fromLower];
      delete socialState.incomingReq[fromLower];
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${mySeg}/${fSeg}`, "", true);

      if (accept) {
        const mem = membersMap.get(fromLower);
        socialState.friends[fromLower] = {
          username: req?.fromUsername || mem?.username || fromUsername,
          nick: req?.fromNick || mem?.nick || fromUsername,
          avatar: req?.fromAvatar || mem?.avatar || "🎮",
          addedAt: Date.now()
        };
        const accPayload = {
          sig: BATTLE_SITE_SIG,
          type: "friend_acc",
          username: currentMember.username,
          nick: currentMember.nick,
          avatar: currentMember.avatar,
          ts: Date.now()
        };
        net?.publishTopic(`${VLAN_ROOT}/friend_acc/${fSeg}/${mySeg}`, accPayload, true);
        net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${fSeg}`, accPayload, false);
      } else {
        const rejPayload = {
          sig: BATTLE_SITE_SIG,
          type: "friend_rej",
          username: currentMember.username,
          nick: currentMember.nick,
          ts: Date.now()
        };
        net?.publishTopic(`${VLAN_ROOT}/friend_acc/${fSeg}/${mySeg}`, rejPayload, true);
        net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${fSeg}`, rejPayload, false);
      }
      saveSocialState();
      emitChange();
    },

    cancelFriendRequest(targetUsername) {
      if (!currentMember) return;
      const targetLower = normUser(targetUsername);
      const tSeg = topicSeg(targetLower);
      const mySeg = topicSeg(currentMember.username);
      delete socialState.sentReq[targetLower];
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${tSeg}/${mySeg}`, "", true);
      net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${tSeg}`, {
        sig: BATTLE_SITE_SIG,
        type: "friend_cancel",
        fromUsername: currentMember.username
      }, false);
      saveSocialState();
      emitChange();
    },

    clearAllMessages() {
      socialState.dms = {};
      socialState.unreadByPeer = {};
      saveSocialState();
      emitChange();
    },

    removeFriend(friendUsername) {
      const fl = normUser(friendUsername);
      delete socialState.friends[fl];
      delete socialState.unreadByPeer[fl];
      saveSocialState();
      emitChange();
    },

    getFriends() {
      const onlineList = net?.getPresence()?.users || [];
      const onlineMap = new Map();
      for (const u of onlineList) if (u.username) onlineMap.set(normUser(u.username), u);
      return Object.entries(socialState.friends)
        .map(([fl, f]) => ({
          ...f,
          userLower: fl,
          online: onlineMap.get(fl) || null,
          unread: socialState.unreadByPeer[fl] || 0
        }))
        .sort((a, b) => Number(!!b.online) - Number(!!a.online));
    },

    getIncomingRequests() {
      return Object.values(socialState.incomingReq).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    },

    getSentRequests() {
      return Object.values(socialState.sentReq);
    },

    getMessages(peerUsername) {
      return socialState.dms[normUser(peerUsername)] || [];
    },

    markChatRead(peerUsername) {
      const pl = normUser(peerUsername);
      if (socialState.unreadByPeer[pl]) {
        socialState.unreadByPeer[pl] = 0;
        saveSocialState();
        emitChange();
      }
    },

    getTotalBadges() {
      const reqCount = Object.keys(socialState.incomingReq).length;
      const unreadDm = Object.values(socialState.unreadByPeer).reduce((a, b) => a + (b || 0), 0);
      return { reqCount, unreadDm, total: reqCount + unreadDm };
    },

    sendDirectMessage(peerUsername, text, inviteRoom = null) {
      if (!currentMember) throw new Error("请先登录会员");
      const pl = normUser(peerUsername);
      const myLower = normUser(currentMember.username);
      const pSeg = topicSeg(pl);
      const mySeg = topicSeg(myLower);
      const cleanText = String(text || "").trim().slice(0, 240);
      if (!cleanText && !inviteRoom) return null;

      const msg = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        from: currentMember.username,
        fromNick: currentMember.nick,
        text: cleanText || `邀请你加入「${inviteRoom.gameName}」房号 ${inviteRoom.code}`,
        inviteRoom: inviteRoom || null,
        ts: Date.now()
      };
      const list = socialState.dms[pl] || [];
      list.push(msg);
      socialState.dms[pl] = list.slice(-120);
      saveSocialState();

      // Instant single-packet live push + offline catch-up retained tail
      net?.publishTopic(`${VLAN_ROOT}/dm_live/${pSeg}`, { sig: BATTLE_SITE_SIG, fromLower: myLower, msg }, false);
      const outgoingTail = socialState.dms[pl].filter((m) => normUser(m.from) === myLower).slice(-15);
      net?.publishTopic(`${VLAN_ROOT}/dm_inbox/${pSeg}/${mySeg}`, { sig: BATTLE_SITE_SIG, messages: outgoingTail }, true);

      emitChange();
      return msg;
    }
  };
}
