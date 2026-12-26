// Universal Server/Cloud/LAN Leaderboard Manager for all non-Tetris Battle Arcade games.
// Shares player ID & backend schema with Tetris leaderboard (`tetris` keeps its own inline UI).

const SITE_SIG = "drama-battle-v1";
const CLOUD_API_BASE = "https://drama-battle-cloud.guangzhizhitianguangzhi.workers.dev";
const CLOUD_OVERRIDE_KEY = "drama_battle_cloud_api_v119";
const UID_KEY = "drama_battle_tetris_uid_v1";
const CACHE_PREFIX = "drama_battle_lb_cache_v1_";
const MQTT_TOPIC_PREFIX = "drama_battle_vlan_v5/1eihtlr0mv7/leaderboard/";

function getCloudBase() {
  try {
    const custom = String(localStorage.getItem(CLOUD_OVERRIDE_KEY) || "").trim().replace(/\/+$/, "");
    if (/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(custom)) return custom;
  } catch (_e) {}
  return CLOUD_API_BASE;
}

export function getStableLeaderboardPlayerId() {
  try {
    const saved = String(localStorage.getItem(UID_KEY) || "").trim();
    if (/^[A-Za-z0-9_-]{4,48}$/.test(saved)) return saved;
    const next = `TR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    localStorage.setItem(UID_KEY, next);
    return next;
  } catch (_e) {
    return `TR_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  }
}

function readCache(gameId) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + gameId);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_e) {
    return [];
  }
}

function writeCache(gameId, entries) {
  try {
    if (gameId && Array.isArray(entries)) {
      localStorage.setItem(CACHE_PREFIX + gameId, JSON.stringify(entries.slice(0, 20)));
    }
  } catch (_e) {}
}

function mergeEntry(list, item) {
  const map = new Map();
  for (const r of (Array.isArray(list) ? list : [])) {
    if (!r || !r.playerId) continue;
    map.set(r.playerId, {
      playerId: String(r.playerId),
      nick: String(r.nick || "战士").slice(0, 18),
      avatar: String(r.avatar || "⚡").slice(0, 6),
      score: Math.max(0, Math.floor(Number(r.score) || 0)),
      updatedAt: Number(r.updatedAt) || 0
    });
  }
  if (item && item.playerId) {
    const prev = map.get(item.playerId);
    const nextScore = Math.max(0, Math.floor(Number(item.score) || 0));
    const isNew = !prev || nextScore > prev.score;
    map.set(item.playerId, {
      playerId: String(item.playerId),
      nick: String(item.nick || prev?.nick || "战士").slice(0, 18),
      avatar: String(item.avatar || prev?.avatar || "⚡").slice(0, 6),
      score: isNew ? nextScore : prev.score,
      updatedAt: isNew ? Date.now() : (prev?.updatedAt || Date.now())
    });
  }
  return Array.from(map.values())
    .sort((a, b) => (b.score - a.score) || (a.updatedAt - b.updatedAt))
    .slice(0, 20)
    .map((r, idx) => ({ ...r, rank: idx + 1 }));
}

export function createBattleLeaderboard({
  cardEl,
  titleEl,
  srcEl,
  meBestEl,
  mePosEl,
  listEl,
  footEl,
  refreshBtnEl,
  manualRowEl,
  manualInputEl,
  manualBtnEl,
  getProfile,
  getNet,
  onStatusToast
}) {
  const myPlayerId = getStableLeaderboardPlayerId();
  let activeGameId = "";
  let activeGameName = "";
  let entries = [];
  let meEntry = null;
  let totalPlayers = 0;
  let source = "local";
  let prefersLocal = null;
  let sessionPeak = 0;
  let lastSubmittedPeak = 0;
  let lastSubmitAt = 0;
  let unsubMqtt = null;
  let throttleTimer = null;

  function identity() {
    const p = getProfile?.() || {};
    return {
      playerId: myPlayerId,
      nick: String(p.nick || "战士").trim().slice(0, 18) || "战士",
      avatar: String(p.avatar || "⚡").trim().slice(0, 6) || "⚡"
    };
  }

  function render() {
    if (!cardEl || !activeGameId || activeGameId === "tetris") return;
    const labels = {
      "cloud-d1": "☁️ 云端服",
      "site-server": "🖥️ 本机服",
      "vlan-mqtt": "🌐 局域网",
      "local": "💾 本地"
    };
    if (srcEl) srcEl.textContent = labels[source] || "☁️ 服务器";
    if (titleEl) titleEl.textContent = `🏆 ${activeGameName || activeGameId} 排行榜`;

    const mine = meEntry || entries.find((e) => e.playerId === myPlayerId) || null;
    const best = Math.max(sessionPeak, Number(mine?.score) || 0);
    if (meBestEl) meBestEl.textContent = `我的纪录：${best}`;
    if (mePosEl) {
      mePosEl.textContent = mine?.rank
        ? `第 ${mine.rank} 名 / ${Math.max(totalPlayers, entries.length)} 人`
        : `共 ${Math.max(totalPlayers, entries.length)} 位玩家`;
    }

    if (!listEl) return;
    listEl.innerHTML = "";
    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "tetris-rank-empty";
      empty.textContent = "暂无服务器成绩，游玩或登记得分即可抢占榜首！";
      listEl.appendChild(empty);
      return;
    }

    for (const item of entries) {
      const row = document.createElement("div");
      const rk = Number(item.rank) || 0;
      row.className = "tetris-rank-row"
        + (rk === 1 ? " top1" : rk === 2 ? " top2" : rk === 3 ? " top3" : "")
        + (item.playerId === myPlayerId ? " is-me" : "");

      const posEl = document.createElement("span");
      posEl.className = "tetris-rank-pos";
      posEl.textContent = rk === 1 ? "🥇" : rk === 2 ? "🥈" : rk === 3 ? "🥉" : `#${rk}`;

      const userEl = document.createElement("div");
      userEl.className = "tetris-rank-user";
      const avEl = document.createElement("span");
      avEl.textContent = item.avatar || "⚡";
      const nickEl = document.createElement("span");
      nickEl.className = "tetris-rank-nick";
      nickEl.textContent = item.nick || "战士";
      userEl.append(avEl, nickEl);
      if (item.playerId === myPlayerId) {
        const meTag = document.createElement("span");
        meTag.className = "tetris-rank-me-tag";
        meTag.textContent = "我";
        userEl.appendChild(meTag);
      }

      const numsEl = document.createElement("div");
      numsEl.className = "tetris-rank-nums";
      const scEl = document.createElement("span");
      scEl.className = "tetris-rank-score";
      scEl.textContent = String(item.score || 0);
      numsEl.appendChild(scEl);

      row.append(posEl, userEl, numsEl);
      listEl.appendChild(row);
    }
  }

  async function requestApi(gameId, method, payload = null) {
    const canTryLocal = typeof location !== "undefined"
      && (location.protocol === "http:" || location.protocol === "https:")
      && !String(location.hostname || "").endsWith(".github.io");

    const doFetch = async (url, timeoutMs = 4500) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method,
          headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
          body: method === "POST" ? JSON.stringify(payload) : undefined,
          signal: ctrl.signal
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        return data;
      } finally {
        clearTimeout(timer);
      }
    };

    if (canTryLocal && prefersLocal !== false) {
      try {
        const url = method === "GET"
          ? `/api/battle/leaderboard?gameId=${encodeURIComponent(gameId)}&playerId=${encodeURIComponent(myPlayerId)}&limit=20`
          : "/api/battle/leaderboard";
        const data = await doFetch(url, 2200);
        prefersLocal = true;
        return data;
      } catch (_e) {
        if (prefersLocal === null) prefersLocal = false;
      }
    }

    const cloud = getCloudBase();
    const url = method === "GET"
      ? `${cloud}/api/leaderboard?gameId=${encodeURIComponent(gameId)}&playerId=${encodeURIComponent(myPlayerId)}&limit=20`
      : `${cloud}/api/leaderboard`;
    return await doFetch(url, 5500);
  }

  async function fetchCurrent() {
    const gid = activeGameId;
    if (!gid || gid === "tetris") return;
    try {
      const data = await requestApi(gid, "GET");
      if (activeGameId !== gid) return;
      entries = Array.isArray(data.entries) ? data.entries : [];
      meEntry = data.me || null;
      totalPlayers = Number(data.totalPlayers) || entries.length;
      source = data.source || "cloud-d1";
      writeCache(gid, entries);
      render();
    } catch (_e) {
      if (activeGameId !== gid) return;
      if (source !== "cloud-d1" && source !== "site-server") {
        entries = readCache(gid);
        render();
      }
    }
  }

  async function submitScore(gid, score, { manual = false } = {}) {
    const cleanScore = Math.max(0, Math.min(10000000, Math.floor(Number(score) || 0)));
    if (!gid || gid === "tetris" || cleanScore <= 0) return;

    lastSubmitAt = Date.now();
    lastSubmittedPeak = Math.max(lastSubmittedPeak, cleanScore);
    const ident = identity();

    if (gid === activeGameId) {
      entries = mergeEntry(entries, { ...ident, score: cleanScore });
      totalPlayers = Math.max(totalPlayers, entries.length);
      writeCache(gid, entries);
      render();
    } else {
      writeCache(gid, mergeEntry(readCache(gid), { ...ident, score: cleanScore }));
    }

    try {
      const data = await requestApi(gid, "POST", {
        siteSig: SITE_SIG,
        gameId: gid,
        playerId: ident.playerId,
        nick: ident.nick,
        avatar: ident.avatar,
        score: cleanScore,
        lines: 0
      });
      if (activeGameId !== gid) return;
      entries = Array.isArray(data.entries) ? data.entries : entries;
      meEntry = data.me || null;
      totalPlayers = Number(data.totalPlayers) || entries.length;
      source = data.source || "cloud-d1";
      writeCache(gid, entries);
      render();
      if ((manual || data.isNewRecord) && data.me?.rank && footEl) {
        footEl.textContent = `🏆 新纪录已上传服务器榜：第 ${data.me.rank} 名！`;
        onStatusToast?.(`🏆 ${activeGameName || gid} 新纪录第 ${data.me.rank} 名`);
      }
    } catch (_e) {
      if (activeGameId !== gid) return;
      const net = getNet?.();
      if (net?.getMode?.() === "vlan" && net?.publishTopic) {
        net.publishTopic(MQTT_TOPIC_PREFIX + gid, { sig: SITE_SIG, entries }, true);
        source = "vlan-mqtt";
      } else if (source !== "cloud-d1" && source !== "site-server") {
        source = "local";
      }
      render();
      if (manual && footEl) {
        footEl.textContent = "💾 已保存到本机榜（服务器离线时将在恢复后自动同步）";
      }
    }
  }

  function scheduleScore(gameId, score) {
    const clean = Math.floor(Number(score) || 0);
    if (!gameId || gameId === "tetris" || clean <= 0) return;
    if (gameId === activeGameId) {
      if (clean > sessionPeak) sessionPeak = clean;
      if (clean <= lastSubmittedPeak) return;
    }
    const elapsed = Date.now() - lastSubmitAt;
    if (elapsed >= 5000) {
      submitScore(gameId, clean);
      return;
    }
    clearTimeout(throttleTimer);
    throttleTimer = setTimeout(() => {
      if (activeGameId === gameId && sessionPeak > lastSubmittedPeak) {
        submitScore(gameId, sessionPeak);
      }
    }, Math.max(400, 5000 - elapsed));
  }

  function flushPending() {
    clearTimeout(throttleTimer);
    if (activeGameId && activeGameId !== "tetris" && sessionPeak > lastSubmittedPeak) {
      submitScore(activeGameId, sessionPeak);
    }
  }

  function bindMqtt(gid) {
    if (unsubMqtt) { try { unsubMqtt(); } catch (_e) {} unsubMqtt = null; }
    const net = getNet?.();
    if (!net || !gid || gid === "tetris") return;
    const topic = MQTT_TOPIC_PREFIX + gid;
    unsubMqtt = net.onRawTopic?.((t, payload) => {
      if (activeGameId !== gid || t !== topic || !payload || !Array.isArray(payload.entries)) return;
      if (source === "cloud-d1" || source === "site-server") return;
      let merged = entries;
      for (const item of payload.entries) merged = mergeEntry(merged, item);
      entries = merged;
      totalPlayers = merged.length;
      source = "vlan-mqtt";
      writeCache(gid, merged);
      render();
    }) || null;
    net.subscribeTopics?.([topic]);
  }

  function setGame(gameId, meta = {}) {
    flushPending();
    activeGameId = gameId || "";
    activeGameName = meta.name || gameId || "";
    sessionPeak = 0;
    lastSubmittedPeak = 0;
    meEntry = null;
    if (!cardEl) return;

    if (!activeGameId || activeGameId === "tetris") {
      cardEl.hidden = true;
      return;
    }

    cardEl.hidden = false;
    entries = readCache(activeGameId);
    totalPlayers = entries.length;
    source = "local";
    if (manualRowEl) manualRowEl.hidden = !!meta.autoScore;
    if (manualInputEl) manualInputEl.value = "";
    if (footEl) {
      footEl.textContent = meta.autoScore
        ? "得分突破个人纪录时自动同步至服务器榜（含刷新防丢）"
        : "该游戏支持手动登记本局得分到全服排行榜";
    }
    render();
    bindMqtt(activeGameId);
    fetchCurrent();
  }

  function clear() {
    flushPending();
    activeGameId = "";
    if (unsubMqtt) { try { unsubMqtt(); } catch (_e) {} unsubMqtt = null; }
    if (cardEl) cardEl.hidden = true;
  }

  refreshBtnEl?.addEventListener("click", () => {
    if (footEl) footEl.textContent = "正在同步服务器排行榜...";
    fetchCurrent();
  });

  manualBtnEl?.addEventListener("click", () => {
    if (!activeGameId || activeGameId === "tetris") return;
    const val = Math.floor(Number(manualInputEl?.value || 0));
    if (!Number.isFinite(val) || val <= 0 || val > 10000000) {
      if (footEl) footEl.textContent = "请输入有效正整数得分（1 ~ 10,000,000）";
      return;
    }
    sessionPeak = Math.max(sessionPeak, val);
    submitScore(activeGameId, val, { manual: true });
    if (manualInputEl) manualInputEl.value = "";
  });

  return {
    setGame,
    reportScore: scheduleScore,
    flush: flushPending,
    refresh: fetchCurrent,
    clear
  };
}
