import { hashBattlePass } from "./battle-auth.js?v=8.4";
import { BATTLE_SITE_SIG, VLAN_ROOT } from "./battle-net.js?v=8.4";

const DEFAULT_CLOUD_API_BASE = "https://drama-battle-cloud.guangzhizhitianguangzhi.workers.dev";
const CLOUD_API_OVERRIDE_KEY = "drama_battle_cloud_api_v119";
const MEMBERS_KEY = "drama_battle_members_v5";
const SESSION_USER_KEY = "drama_battle_member_session_v5";
const SESSION_TOKEN_KEY = "drama_battle_cloud_token_v84";
const SOCIAL_DATA_PREFIX = "drama_battle_social_v5_";

function getCloudApiBase() {
  try {
    const custom = String(localStorage.getItem(CLOUD_API_OVERRIDE_KEY) || "").trim().replace(/\/+$/, "");
    if (/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(custom)) return custom;
  } catch (_e) {}
  return DEFAULT_CLOUD_API_BASE;
}

function setCloudApiBase(url = "") {
  const clean = String(url || "").trim().replace(/\/+$/, "");
  try {
    if (!clean) {
      localStorage.removeItem(CLOUD_API_OVERRIDE_KEY);
      return DEFAULT_CLOUD_API_BASE;
    }
    if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(clean)) {
      throw new Error("请输入以 https:// 或 http:// 开头的合法加速域名");
    }
    localStorage.setItem(CLOUD_API_OVERRIDE_KEY, clean);
    return clean;
  } catch (err) {
    if (err?.message?.includes("合法")) throw err;
    return DEFAULT_CLOUD_API_BASE;
  }
}

function isStaticHostingOrigin() {
  try {
    return typeof location !== "undefined" && (
      location.protocol === "file:" || String(location.hostname || "").endsWith(".github.io")
    );
  } catch (_e) {
    return false;
  }
}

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

function loadSavedToken() {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || "";
  } catch (_e) {
    return "";
  }
}

function saveToken(tok) {
  try {
    if (tok) localStorage.setItem(SESSION_TOKEN_KEY, tok);
    else localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch (_e) {}
}

export function createBattleSocial(opts = {}) {
  let net = null;
  let unsubRaw = null;
  const membersMap = new Map();
  let currentMember = null;
  let cloudToken = loadSavedToken();
  let subscribedUserSeg = "";
  let pullInFlight = null;
  let cloudPollTimer = null;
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

  async function cloudFetch(path, { method = "GET", body = null, auth = false, timeoutMs = 10000 } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers = {};
      if (body !== null) headers["Content-Type"] = "application/json";
      if (auth && cloudToken) headers["Authorization"] = `Bearer ${cloudToken}`;
      const res = await fetch(`${getCloudApiBase()}${path}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
        signal: ctrl.signal
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      const wrapped = new Error(err?.message || "云端服务连接失败");
      wrapped.isNetworkError = true;
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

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

  function pushCloudSocial(extra = {}) {
    if (!currentMember || !cloudToken) return Promise.resolve();
    return cloudFetch("/api/social/push", {
      method: "POST",
      auth: true,
      body: {
        siteSig: BATTLE_SITE_SIG,
        friends: socialState.friends,
        sentReq: socialState.sentReq,
        incomingReq: socialState.incomingReq,
        dms: socialState.dms,
        unreadByPeer: socialState.unreadByPeer,
        ...extra
      }
    }).catch(() => null);
  }

  function postCloudEvent(targetUsername, kind, payload) {
    if (!currentMember || !cloudToken || !targetUsername) return Promise.resolve();
    return cloudFetch("/api/social/event", {
      method: "POST",
      auth: true,
      body: {
        siteSig: BATTLE_SITE_SIG,
        targetUsername,
        kind,
        payload
      }
    }).catch(() => null);
  }

  function mergeSnapshotIntoLocal(snap) {
    if (!snap || typeof snap !== "object") return;
    if (snap.friends && typeof snap.friends === "object") {
      socialState.friends = { ...snap.friends, ...socialState.friends };
    }
    if (snap.sentReq && typeof snap.sentReq === "object") {
      socialState.sentReq = { ...snap.sentReq, ...socialState.sentReq };
    }
    if (snap.incomingReq && typeof snap.incomingReq === "object") {
      socialState.incomingReq = { ...snap.incomingReq, ...socialState.incomingReq };
    }
    if (snap.dms && typeof snap.dms === "object") {
      for (const [peer, list] of Object.entries(snap.dms)) {
        if (!Array.isArray(list) || !list.length) continue;
        const cur = socialState.dms[peer] || [];
        const seen = new Set(cur.map((m) => m.id));
        const merged = [...cur];
        for (const m of list) {
          if (!m || !m.id || seen.has(m.id)) continue;
          seen.add(m.id);
          merged.push(m);
        }
        merged.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        socialState.dms[peer] = merged.slice(-120);
      }
    }
    if (snap.unreadByPeer && typeof snap.unreadByPeer === "object") {
      for (const [peer, cnt] of Object.entries(snap.unreadByPeer)) {
        const val = Math.max(Number(socialState.unreadByPeer[peer]) || 0, Number(cnt) || 0);
        if (val > 0) socialState.unreadByPeer[peer] = val;
      }
    }
    for (const fl of Object.keys(socialState.friends)) {
      delete socialState.sentReq[fl];
      delete socialState.incomingReq[fl];
    }
    saveSocialState();
  }

  function applyCloudEvents(events = []) {
    if (!Array.isArray(events) || !events.length) return 0;
    let maxId = 0;
    for (const ev of events) {
      if (!ev) continue;
      if (ev.id && ev.id > maxId) maxId = ev.id;
      const p = ev.payload || {};
      const fromLower = normUser(ev.fromLower || p.fromUsername || p.username);
      if (ev.kind === "friend_req" && p.fromUsername) {
        recordIncomingRequest(fromLower, p);
      } else if (ev.kind === "friend_acc" && p.username) {
        acceptFriendPayload(p);
      } else if (ev.kind === "friend_rej" && p.username) {
        handleRejectPayload(p, "", true);
      } else if (ev.kind === "friend_cancel" && fromLower) {
        if (socialState.incomingReq[fromLower]) {
          delete socialState.incomingReq[fromLower];
          saveSocialState();
          emitChange();
        }
      } else if (ev.kind === "dm" && p.msg) {
        const peerLower = normUser(ev.fromLower || p.msg.from);
        if (peerLower && peerLower !== normUser(currentMember?.username)) {
          mergeDmMessages(peerLower, [p.msg]);
        }
      }
    }
    return maxId;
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
      username: currentMember.username,
      nick: currentMember.nick,
      avatar: currentMember.avatar,
      createdAt: currentMember.createdAt,
      updatedAt: currentMember.updatedAt
    }, true);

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
    if (wasNew) {
      emitFriendAccepted(socialState.friends[peerLower]);
      pushCloudSocial();
    }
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

  function handleRejectPayload(data, topicToClear = "", skipPush = false) {
    const peerLower = normUser(data?.username || "");
    if (topicToClear) net?.publishTopic(topicToClear, "", true);
    if (!peerLower) return;
    if (socialState.sentReq[peerLower]) {
      delete socialState.sentReq[peerLower];
      saveSocialState();
      emitChange();
      emitFriendRejected({ username: data.username, nick: data.nick || data.username });
      if (!skipPush) pushCloudSocial();
    }
  }

  function handleVlanTopic(topic, data) {
    if (topic.startsWith(`${VLAN_ROOT}/members/`)) {
      if (!data || data.sig !== BATTLE_SITE_SIG || !data.username) return;
      const k = normUser(data.username);
      const prev = membersMap.get(k);
      if (!prev || (data.updatedAt || 0) >= (prev.updatedAt || 0)) {
        membersMap.set(k, {
          username: data.username,
          nick: data.nick || data.username,
          avatar: data.avatar || "⚡",
          passHash: data.passHash || prev?.passHash || "",
          createdAt: data.createdAt || prev?.createdAt || Date.now(),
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

    if (topic === `${VLAN_ROOT}/dm_live/${mySeg}`) {
      if (!data || data.sig !== BATTLE_SITE_SIG || !data.msg) return;
      const peerLower = normUser(data.fromLower || data.msg.from);
      if (peerLower && peerLower !== myLower) mergeDmMessages(peerLower, [data.msg]);
      return;
    }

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

    if (topic.startsWith(`${VLAN_ROOT}/dm_inbox/${mySeg}/`)) {
      if (!data || data.sig !== BATTLE_SITE_SIG) return;
      const peerLower = normUser(decodeURIComponent(topic.slice(`${VLAN_ROOT}/dm_inbox/${mySeg}/`.length)));
      const msgs = Array.isArray(data.messages) ? data.messages : (data.msg ? [data.msg] : []);
      if (peerLower && msgs.length) mergeDmMessages(peerLower, msgs);
    }
  }

  async function pullCloudSocial() {
    if (!currentMember || !cloudToken) return;
    if (pullInFlight) return pullInFlight;
    pullInFlight = (async () => {
      try {
        const res = await cloudFetch("/api/social/pull", { auth: true });
        if (res.status === 401) {
          cloudToken = "";
          saveToken("");
          return;
        }
        if (!res.ok || !res.data?.ok) return;
        mergeSnapshotIntoLocal(res.data.social);
        const maxId = applyCloudEvents(res.data.events);
        if (maxId > 0) {
          await cloudFetch(`/api/social/pull?ackUpTo=${maxId}`, { auth: true }).catch(() => null);
          await pushCloudSocial();
        }
        emitChange();
      } catch (_e) {}
    })().finally(() => {
      pullInFlight = null;
    });
    return pullInFlight;
  }

  async function refreshCloudMembers(query = "") {
    if (!currentMember || !cloudToken) return;
    try {
      const qEnc = encodeURIComponent(String(query || "").trim());
      const res = await cloudFetch(`/api/members/search?q=${qEnc}`, { auth: true });
      if (!res.ok || !Array.isArray(res.data?.members)) return;
      let changed = false;
      for (const m of res.data.members) {
        if (!m || !m.username) continue;
        const k = normUser(m.username);
        const prev = membersMap.get(k);
        if (
          !prev ||
          prev.nick !== m.nick ||
          prev.avatar !== m.avatar ||
          (m.updatedAt || 0) > (prev.updatedAt || 0)
        ) {
          membersMap.set(k, {
            username: m.username,
            nick: m.nick || m.username,
            avatar: m.avatar || "⚡",
            passHash: prev?.passHash || "",
            createdAt: prev?.createdAt || m.updatedAt || Date.now(),
            updatedAt: m.updatedAt || Date.now()
          });
          changed = true;
        }
      }
      if (changed) {
        persistLocalMembers();
        emitChange();
      }
    } catch (_e) {}
  }

  let upgradeInFlight = null;
  async function tryUpgradeOfflineCloudSession() {
    if (!currentMember || cloudToken || !currentMember.passHash) return false;
    if (upgradeInFlight) return upgradeInFlight;
    upgradeInFlight = (async () => {
      try {
        const res = await cloudFetch("/api/auth/login", {
          method: "POST",
          body: {
            siteSig: BATTLE_SITE_SIG,
            username: currentMember.username,
            passHash: currentMember.passHash
          }
        });
        let authData = null;
        if (res.ok && res.data?.ok) {
          authData = res.data;
        } else if (res.status === 404 && currentMember.offlinePendingCloudSync) {
          const regRes = await cloudFetch("/api/auth/register", {
            method: "POST",
            body: {
              siteSig: BATTLE_SITE_SIG,
              username: currentMember.username,
              nick: currentMember.nick || currentMember.username,
              avatar: currentMember.avatar || "⚡",
              passHash: currentMember.passHash
            }
          });
          if (regRes.ok && regRes.data?.ok) authData = regRes.data;
        }
        if (!authData) return false;
        cloudToken = authData.token || "";
        saveToken(cloudToken);
        const key = normUser(currentMember.username);
        const upgraded = {
          ...(authData.member || {}),
          username: authData.member?.username || currentMember.username,
          nick: authData.member?.nick || currentMember.nick,
          avatar: authData.member?.avatar || currentMember.avatar,
          passHash: currentMember.passHash
        };
        delete upgraded.offlinePendingCloudSync;
        delete upgraded.offlineTemp;
        currentMember = upgraded;
        membersMap.set(key, upgraded);
        persistLocalMembers();
        saveJson(SESSION_USER_KEY, upgraded);
        if (authData.social) mergeSnapshotIntoLocal(authData.social);
        const maxId = applyCloudEvents(authData.events);
        if (maxId > 0) {
          cloudFetch(`/api/social/pull?ackUpTo=${maxId}`, { auth: true }).catch(() => null);
        }
        pushCloudSocial();
        refreshCloudMembers("");
        emitChange();
        return true;
      } catch (_e) {
        return false;
      }
    })().finally(() => {
      upgradeInFlight = null;
    });
    return upgradeInFlight;
  }

  function startCloudPoll() {
    if (cloudPollTimer) clearInterval(cloudPollTimer);
    cloudPollTimer = setInterval(() => {
      if (!currentMember || document.visibilityState !== "visible") return;
      if (cloudToken) pullCloudSocial();
      else if (currentMember.passHash) tryUpgradeOfflineCloudSession();
    }, 20000);
  }

  loadLocalMembers();
  syncServerMembers();

  const savedSess = loadJson(SESSION_USER_KEY, null);
  if (savedSess && savedSess.username) {
    currentMember = savedSess;
    if (savedSess.passHash) membersMap.set(normUser(savedSess.username), savedSess);
    loadSocialState(normUser(savedSess.username));
    startCloudPoll();
  }

  if (typeof window !== "undefined") {
    window.addEventListener("focus", () => {
      if (!currentMember) return;
      if (cloudToken) pullCloudSocial();
      else if (currentMember.passHash) tryUpgradeOfflineCloudSession();
    });
    window.addEventListener("online", () => {
      if (!currentMember) return;
      if (cloudToken) pullCloudSocial();
      else if (currentMember.passHash) tryUpgradeOfflineCloudSession();
    });
  }

  return {
    bindNet(battleNet) {
      if (unsubRaw) unsubRaw();
      net = battleNet;
      unsubRaw = net.onRawTopic(handleVlanTopic);
      net.subscribeTopics([`${VLAN_ROOT}/members/+`]);
      if (currentMember) subscribeMemberChannels();
    },

    getCloudApiBase,
    setCloudApiBase,

    async checkCloudHealth() {
      const apiBase = getCloudApiBase();
      const attempt = async () => {
        const t0 = Date.now();
        const res = await cloudFetch("/health", { timeoutMs: 7500 });
        return { ok: !!(res.ok && res.data?.ok), latencyMs: Date.now() - t0, apiBase };
      };
      try {
        const first = await attempt();
        if (first.ok) return first;
      } catch (_e) {}
      await new Promise((r) => setTimeout(r, 300));
      try {
        return await attempt();
      } catch (_e) {
        return { ok: false, latencyMs: null, apiBase };
      }
    },

    getCurrentMember() {
      return currentMember ? { ...currentMember } : null;
    },

    pullCloudSocial,
    refreshCloudMembers,

    async register({ username, nick, password, avatar = "⚡" }) {
      const cleanUser = String(username || "").trim();
      if (!/^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/.test(cleanUser)) {
        throw new Error("账号名需为 2~16 位中英文、数字或下划线");
      }
      const pass = String(password || "").trim();
      if (pass.length < 4) throw new Error("账号密码至少需要 4 位");
      const key = normUser(cleanUser);
      const cleanNick = String(nick || cleanUser).trim().slice(0, 16) || cleanUser;
      const cleanAvatar = String(avatar || "⚡").slice(0, 6);
      const passHash = hashBattlePass(`${key}::${pass}`);

      let cloudMember = null;
      let usedFallback = false;
      try {
        const res = await cloudFetch("/api/auth/register", {
          method: "POST",
          body: {
            siteSig: BATTLE_SITE_SIG,
            username: cleanUser,
            nick: cleanNick,
            avatar: cleanAvatar,
            passHash
          }
        });
        if (!res.ok) {
          throw new Error(res.data?.error || "云端注册失败，请重试");
        }
        cloudMember = res.data.member;
        cloudToken = res.data.token || "";
        saveToken(cloudToken);
      } catch (err) {
        if (!err.isNetworkError) throw err;
        usedFallback = true;
      }

      if (usedFallback) {
        await syncServerMembers();
        if (membersMap.has(key)) {
          throw new Error(`会员账号「${cleanUser}」已被注册，请直接登录或更换用户名`);
        }
      }

      const member = {
        username: cloudMember?.username || cleanUser,
        nick: cloudMember?.nick || cleanNick,
        avatar: cloudMember?.avatar || cleanAvatar,
        passHash,
        createdAt: cloudMember?.createdAt || Date.now(),
        updatedAt: cloudMember?.updatedAt || Date.now()
      };
      membersMap.set(key, member);
      persistLocalMembers();
      await saveMemberToServer(member, true);

      currentMember = member;
      saveJson(SESSION_USER_KEY, member);
      loadSocialState(key);
      subscribeMemberChannels();
      startCloudPoll();
      emitChange();
      return { ...member };
    },

    async login({ username, password }) {
      const cleanUser = String(username || "").trim();
      const pass = String(password || "").trim();
      if (!cleanUser || !pass) throw new Error("请输入账号与密码");
      const key = normUser(cleanUser);
      const expected = hashBattlePass(`${key}::${pass}`);

      let member = null;
      let loginResData = null;

      try {
        const res = await cloudFetch("/api/auth/login", {
          method: "POST",
          body: {
            siteSig: BATTLE_SITE_SIG,
            username: cleanUser,
            passHash: expected
          }
        });
        if (res.ok && res.data?.ok) {
          loginResData = res.data;
          cloudToken = res.data.token || "";
          saveToken(cloudToken);
          member = {
            ...res.data.member,
            passHash: expected
          };
        } else if (res.status === 401) {
          throw new Error(res.data?.error || "账号密码不正确");
        } else if (res.status === 404) {
          await syncServerMembers();
          const localFound = membersMap.get(key);
          if (localFound && localFound.passHash === expected) {
            // Auto-migrate legacy local account to Cloudflare D1 seamlessly
            const migRes = await cloudFetch("/api/auth/register", {
              method: "POST",
              body: {
                siteSig: BATTLE_SITE_SIG,
                username: localFound.username || cleanUser,
                nick: localFound.nick || cleanUser,
                avatar: localFound.avatar || "⚡",
                passHash: expected
              }
            });
            if (migRes.ok && migRes.data?.ok) {
              cloudToken = migRes.data.token || "";
              saveToken(cloudToken);
              member = { ...migRes.data.member, passHash: expected };
            } else {
              throw new Error(res.data?.error || `未找到会员账号「${cleanUser}」，请先注册`);
            }
          } else {
            throw new Error(res.data?.error || `未找到会员账号「${cleanUser}」，请先注册`);
          }
        } else {
          throw new Error(res.data?.error || "云端登录失败，请稍后重试");
        }
      } catch (err) {
        if (!err.isNetworkError) throw err;
        // Network unreachable fallback (offline solo / local LAN dev)
        await syncServerMembers();
        const found = membersMap.get(key);
        if (!found) {
          const offlineErr = new Error(
            `暂无法连接云端验证「${cleanUser}」（当前网络未能连通 *.workers.dev），且本机暂无缓存；请开启/切换代理后点「重试连接」，或点下方「离线/局域网快速进入」直接游玩。`
          );
          offlineErr.isCloudOffline = true;
          throw offlineErr;
        }
        if (found.passHash !== expected) throw new Error("账号密码不正确");
        member = found;
      }

      membersMap.set(key, member);
      persistLocalMembers();
      currentMember = member;
      saveJson(SESSION_USER_KEY, member);
      loadSocialState(key);

      if (loginResData) {
        mergeSnapshotIntoLocal(loginResData.social);
        const maxId = applyCloudEvents(loginResData.events);
        if (maxId > 0) {
          cloudFetch(`/api/social/pull?ackUpTo=${maxId}`, { auth: true }).catch(() => null);
          pushCloudSocial();
        }
      } else if (cloudToken) {
        pushCloudSocial();
      }

      subscribeMemberChannels();
      startCloudPoll();
      refreshCloudMembers("");
      emitChange();
      return { ...member };
    },

    async loginOfflineTemp({ username = "", password = "" } = {}) {
      let cleanUser = String(username || "").trim();
      if (!cleanUser) {
        cleanUser = `玩家${Math.floor(1000 + Math.random() * 9000)}`;
      } else if (!/^[\u4e00-\u9fa5A-Za-z0-9_]{2,16}$/.test(cleanUser)) {
        throw new Error("账号名需为 2~16 位中英文、数字或下划线");
      }
      const key = normUser(cleanUser);
      const pass = String(password || "").trim();
      const existing = membersMap.get(key);
      const now = Date.now();
      let member;
      if (existing) {
        member = { ...existing, updatedAt: now };
      } else if (pass.length >= 4) {
        member = {
          username: cleanUser,
          nick: cleanUser,
          avatar: "⚡",
          passHash: hashBattlePass(`${key}::${pass}`),
          createdAt: now,
          updatedAt: now,
          offlinePendingCloudSync: true
        };
        membersMap.set(key, member);
        persistLocalMembers();
      } else {
        member = {
          username: cleanUser,
          nick: cleanUser,
          avatar: "⚡",
          passHash: "",
          createdAt: now,
          updatedAt: now,
          offlineTemp: true
        };
      }
      currentMember = member;
      saveJson(SESSION_USER_KEY, member);
      loadSocialState(key);
      subscribeMemberChannels();
      startCloudPoll();
      emitChange();
      return { ...member, offlineMode: true };
    },

    async updateCurrentProfile({ nick, avatar }) {
      if (!currentMember) return null;
      const nextNick = String(nick || currentMember.nick).trim().slice(0, 16) || currentMember.username;
      const nextAvatar = String(avatar || currentMember.avatar).slice(0, 6);
      currentMember.nick = nextNick;
      currentMember.avatar = nextAvatar;
      currentMember.updatedAt = Date.now();

      if (cloudToken) {
        try {
          const res = await cloudFetch("/api/auth/profile", {
            method: "POST",
            auth: true,
            body: { siteSig: BATTLE_SITE_SIG, nick: nextNick, avatar: nextAvatar }
          });
          if (res.ok && res.data?.member) {
            currentMember = { ...currentMember, ...res.data.member };
          }
        } catch (_e) {}
      }

      const key = normUser(currentMember.username);
      membersMap.set(key, { ...currentMember });
      persistLocalMembers();
      saveJson(SESSION_USER_KEY, currentMember);
      await saveMemberToServer(currentMember, false);
      net?.publishTopic(`${VLAN_ROOT}/members/${topicSeg(key)}`, {
        sig: BATTLE_SITE_SIG,
        username: currentMember.username,
        nick: currentMember.nick,
        avatar: currentMember.avatar,
        createdAt: currentMember.createdAt,
        updatedAt: currentMember.updatedAt
      }, true);
      emitChange();
      return { ...currentMember };
    },

    logout() {
      currentMember = null;
      cloudToken = "";
      saveToken("");
      saveJson(SESSION_USER_KEY, null);
      if (cloudPollTimer) {
        clearInterval(cloudPollTimer);
        cloudPollTimer = null;
      }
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
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${tSeg}/${mySeg}`, payload, true);
      net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${tSeg}`, payload, false);

      socialState.sentReq[targetLower] = { targetUsername, note: payload.note, ts: payload.ts };
      saveSocialState();
      postCloudEvent(targetUsername, "friend_req", payload);
      pushCloudSocial();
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
        postCloudEvent(fromUsername, "friend_acc", accPayload);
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
        postCloudEvent(fromUsername, "friend_rej", rejPayload);
      }
      saveSocialState();
      pushCloudSocial();
      emitChange();
    },

    cancelFriendRequest(targetUsername) {
      if (!currentMember) return;
      const targetLower = normUser(targetUsername);
      const tSeg = topicSeg(targetLower);
      const mySeg = topicSeg(currentMember.username);
      delete socialState.sentReq[targetLower];
      net?.publishTopic(`${VLAN_ROOT}/friend_req/${tSeg}/${mySeg}`, "", true);
      const cancelPayload = {
        sig: BATTLE_SITE_SIG,
        type: "friend_cancel",
        fromUsername: currentMember.username
      };
      net?.publishTopic(`${VLAN_ROOT}/friend_req_live/${tSeg}`, cancelPayload, false);
      saveSocialState();
      postCloudEvent(targetUsername, "friend_cancel", cancelPayload);
      pushCloudSocial();
      emitChange();
    },

    clearAllMessages() {
      socialState.dms = {};
      socialState.unreadByPeer = {};
      saveSocialState();
      pushCloudSocial({ clearDms: true });
      emitChange();
    },

    removeFriend(friendUsername) {
      const fl = normUser(friendUsername);
      delete socialState.friends[fl];
      delete socialState.unreadByPeer[fl];
      saveSocialState();
      pushCloudSocial({ removedFriends: [fl] });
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
        pushCloudSocial();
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

      net?.publishTopic(`${VLAN_ROOT}/dm_live/${pSeg}`, { sig: BATTLE_SITE_SIG, fromLower: myLower, msg }, false);
      const outgoingTail = socialState.dms[pl].filter((m) => normUser(m.from) === myLower).slice(-15);
      net?.publishTopic(`${VLAN_ROOT}/dm_inbox/${pSeg}/${mySeg}`, { sig: BATTLE_SITE_SIG, messages: outgoingTail }, true);
      postCloudEvent(peerUsername, "dm", { msg });
      pushCloudSocial();

      emitChange();
      return msg;
    }
  };
}
