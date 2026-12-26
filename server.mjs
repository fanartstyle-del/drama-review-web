#!/usr/bin/env node
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".vtt": "text/vtt; charset=utf-8",
  ".srt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".gz": "application/octet-stream",
  ".wad": "application/octet-stream",
  ".data": "application/octet-stream"
};

function parsePort() {
  const idx = process.argv.indexOf("--port");
  if (idx >= 0 && process.argv[idx + 1]) {
    const n = parseInt(process.argv[idx + 1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return parseInt(process.env.PORT || "8788", 10);
}

function parseHost() {
  const idx = process.argv.indexOf("--host");
  if (idx >= 0 && process.argv[idx + 1]) {
    return String(process.argv[idx + 1]).trim() || "127.0.0.1";
  }
  return process.env.HOST || "127.0.0.1";
}

const UA_HEADER = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" };
const SERVER_CACHE_LIMIT = 4000;
const serverTransCache = new Map();

function serverCacheKey(sl, tl, text) {
  return `${sl || "auto"}::${tl || "zh-CN"}::${text}`;
}

function getServerCache(sl, tl, text) {
  const k = serverCacheKey(sl, tl, text);
  const hit = serverTransCache.get(k);
  if (hit) {
    serverTransCache.delete(k);
    serverTransCache.set(k, hit);
    return hit;
  }
  return null;
}

function setServerCache(sl, tl, text, val) {
  if (!val || !val.translated || isBadZhResult(text, val.translated, tl)) return;
  const k = serverCacheKey(sl, tl, text);
  if (serverTransCache.has(k)) serverTransCache.delete(k);
  else if (serverTransCache.size >= SERVER_CACHE_LIMIT) {
    const oldest = serverTransCache.keys().next().value;
    serverTransCache.delete(oldest);
  }
  serverTransCache.set(k, val);
}

async function fetchJsonTimed(url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: UA_HEADER, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function detectServerLang(text) {
  const s = String(text || "").trim();
  if (!s) return "en";
  if (/[\u3040-\u30ff]/.test(s)) return "ja";
  if (/[\uac00-\ud7af]/.test(s)) return "ko";
  if (/[\u0400-\u04ff]/.test(s)) return "ru";
  if (/[¿¡ñÑáéíóúüÁÉÍÓÚÜ]/.test(s)) return "es";
  if (/[çÇàâêîôûéèùëïü]/.test(s)) return "fr";
  if (/[ãõÃÕêô]/.test(s)) return "pt";
  return "en";
}

function isBadZhResult(orig, tr, tl) {
  if (!tr) return true;
  if (!String(tl || "").startsWith("zh")) return false;
  const o = String(orig || "").trim();
  const hasForeign = /[A-Za-zÀ-ÖØ-öø-ÿ\u0400-\u04ff\u3040-\u30ff\uac00-\ud7af]/.test(o);
  const isCode = /^[A-Z0-9_-]{1,8}$/.test(o);
  return hasForeign && !isCode && o.length >= 3 && !/[\u4e00-\u9fff\u3400-\u4dbf]/.test(tr);
}

async function fetchGtxOne(text, candSl, tl) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(candSl)}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(text)}`;
  const data = await fetchJsonTimed(url, 3500);
  const translated = Array.isArray(data && data[0])
    ? data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("").trim()
    : "";
  const detectedLang = (Array.isArray(data) && typeof data[2] === "string") ? data[2] : "";
  if (!translated || isBadZhResult(text, translated, tl)) {
    throw new Error("gtx returned empty or non-target translation");
  }
  return { translated, detectedLang };
}

async function fetchC5One(text, candSl, tl) {
  const url =
    "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
    `&sl=${encodeURIComponent(candSl)}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    `&q=${encodeURIComponent(text)}`;
  const data = await fetchJsonTimed(url, 3500);
  let tr = "";
  let det = "";
  if (Array.isArray(data) && Array.isArray(data[0])) {
    tr = String(data[0][0] || "").trim();
    det = typeof data[0][1] === "string" ? data[0][1] : "";
  } else if (Array.isArray(data) && typeof data[0] === "string") {
    tr = data[0].trim();
    det = candSl === "auto" ? "" : candSl;
  }
  if (!tr || isBadZhResult(text, tr, tl)) {
    throw new Error("clients5 returned empty or non-target translation");
  }
  return { translated: tr, detectedLang: det };
}

async function translateGoogle(text, sl, tl) {
  const langCandidates = sl && sl !== "auto" ? [sl] : ["auto", detectServerLang(text)];
  for (const candSl of langCandidates) {
    try {
      return await Promise.any([
        fetchGtxOne(text, candSl, tl),
        fetchC5One(text, candSl, tl)
      ]);
    } catch (_err) {}
  }
  throw new Error("Google failed to return target translation");
}

async function translateBatchGoogleServer(lines, sl, tl) {
  if (!lines.length) return { translations: [], detectedLang: "" };
  if (lines.length === 1) {
    const r = await translateGoogle(lines[0], sl, tl);
    return { translations: [r.translated], detectedLang: r.detectedLang || "" };
  }
  const joined = lines.map((line, idx) => `⟪L${idx}⟫\n${line}`).join("\n\n");
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(joined)}`;
  const data = await fetchJsonTimed(url, 4500);
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Batch parse error");
  }
  const fullOut = data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("");
  const detectedLang = typeof data[2] === "string" ? data[2] : "";
  const markerRe = /⟪\s*L\s*(\d+)\s*⟫/gi;
  const hits = [];
  let m;
  while ((m = markerRe.exec(fullOut)) !== null) {
    hits.push({ idx: Number(m[1]), pos: m.index, end: m.index + m[0].length });
  }
  if (hits.length !== lines.length) {
    throw new Error("Batch marker count mismatch");
  }
  const out = new Array(lines.length).fill(null);
  for (let k = 0; k < hits.length; k++) {
    const h = hits[k];
    if (h.idx !== k) throw new Error("Batch marker order mismatch");
    const sliceEnd = k + 1 < hits.length ? hits[k + 1].pos : fullOut.length;
    const tr = fullOut.slice(h.end, sliceEnd).replace(/^[\s\r\n]+|[\s\r\n]+$/g, "");
    if (tr && !isBadZhResult(lines[k], tr, tl)) {
      out[k] = tr;
    }
  }
  return { translations: out, detectedLang };
}

async function translateMyMemory(text, sl, tl) {
  const src = (!sl || sl === "auto") ? detectServerLang(text) : sl.split("-")[0];
  const pair = `${src}|${tl || "zh-CN"}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
  const data = await fetchJsonTimed(url, 4000);
  const rd = data && data.responseData;
  const tr = String((rd && rd.translatedText) || "").trim();
  if (!tr) throw new Error("MyMemory empty");
  return { translated: tr, detectedLang: (rd && rd.detectedLanguage) || src };
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf-8") || "{}");
}

function sendJson(res, code, payload) {
  const buf = Buffer.from(JSON.stringify(payload), "utf-8");
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": buf.length,
    "Cache-Control": "no-cache"
  });
  res.end(buf);
}

// ===== Battle Mode Strict Same-Site Online Multiplayer Engine =====
const BATTLE_SITE_SIG = "drama-battle-v1";
const battleUsers = new Map(); // token -> { token, id, nick, avatar, gameId, roomId, lastSeen, sseRes }
const battleRooms = new Map(); // code -> { code, gameId, hostId, status, maxPlayers, players: [{ id, nick, avatar, token }], createdAt }

function normalizeLoopbackHost(h) {
  return String(h || "").toLowerCase().replace(/^localhost(?=:|\/|$)/, "127.0.0.1");
}

function isSameSiteRequest(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin) {
    // Allow direct curl/SSE/same-host requests without Origin, or check Referer if present.
    const ref = req.headers.referer;
    if (!ref || !host) return true;
    try {
      const refUrl = new URL(ref);
      return normalizeLoopbackHost(refUrl.host) === normalizeLoopbackHost(host);
    } catch (_e) {
      return false;
    }
  }
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return normalizeLoopbackHost(originUrl.host) === normalizeLoopbackHost(host);
  } catch (_e) {
    return false;
  }
}

function sendSseEvent(sseRes, eventName, payload) {
  if (!sseRes || sseRes.writableEnded) return false;
  try {
    sseRes.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch (_e) {
    return false;
  }
}

function sanitizeNick(nick, fallback = "玩家") {
  const clean = String(nick || "").replace(/[\r\n\t<>]/g, "").trim().slice(0, 18);
  return clean || fallback;
}

function sanitizeAvatar(avatar) {
  const clean = String(avatar || "").trim().slice(0, 6);
  return clean || "⚡";
}

function buildPresencePayload() {
  const users = [];
  for (const u of battleUsers.values()) {
    users.push({
      id: u.id,
      nick: u.nick,
      avatar: u.avatar,
      gameId: u.gameId || "",
      roomId: u.roomId || ""
    });
  }
  const rooms = [];
  for (const r of battleRooms.values()) {
    rooms.push({
      code: r.code,
      gameId: r.gameId,
      hostId: r.hostId,
      status: r.status,
      maxPlayers: r.maxPlayers,
      players: r.players.map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar }))
    });
  }
  return { users, rooms, onlineCount: users.length };
}

function serializeRoom(room) {
  if (!room) return null;
  return {
    code: room.code,
    gameId: room.gameId,
    hostId: room.hostId,
    status: room.status,
    maxPlayers: room.maxPlayers,
    players: room.players.map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar }))
  };
}

function broadcastPresence() {
  const payload = buildPresencePayload();
  for (const u of battleUsers.values()) {
    if (u.sseRes) sendSseEvent(u.sseRes, "presence", payload);
  }
}

function broadcastRoomEvent(room, eventName, payload, excludeToken = "") {
  if (!room) return;
  for (const member of room.players) {
    if (excludeToken && member.token === excludeToken) continue;
    const u = battleUsers.get(member.token);
    if (u && u.sseRes) sendSseEvent(u.sseRes, eventName, payload);
  }
}

function detachUserFromRoom(user) {
  if (!user || !user.roomId) return null;
  const room = battleRooms.get(user.roomId);
  user.roomId = "";
  if (!room) return null;
  room.players = room.players.filter((p) => p.id !== user.id);
  if (room.players.length === 0) {
    battleRooms.delete(room.code);
    return null;
  }
  if (room.hostId === user.id) {
    room.hostId = room.players[0].id;
  }
  if (room.players.length < 2 && room.status === "playing") {
    room.status = "waiting";
  }
  broadcastRoomEvent(room, "room_state", serializeRoom(room));
  return room;
}

function genRoomCode() {
  for (let i = 0; i < 40; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!battleRooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString("hex").toUpperCase();
}

function getAuthedUser(token) {
  if (!token) return null;
  const u = battleUsers.get(String(token));
  if (!u) return null;
  u.lastSeen = Date.now();
  return u;
}

setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [token, u] of battleUsers.entries()) {
    if (u.sseRes && !u.sseRes.writableEnded) {
      try {
        u.sseRes.write(": ping\n\n");
        u.lastSeen = now;
      } catch (_e) {
        u.sseRes = null;
      }
    }
    if (!u.sseRes && now - u.lastSeen > 45000) {
      detachUserFromRoom(u);
      battleUsers.delete(token);
      changed = true;
    }
  }
  if (changed) broadcastPresence();
}, 15000).unref();

const BATTLE_MEMBERS_FILE = path.join(__dirname, "data", "battle-members.json");
const BATTLE_LEADERBOARD_FILE = path.join(__dirname, "data", "tetris-leaderboard.json");

function loadServerMembers() {
  try {
    if (!fs.existsSync(BATTLE_MEMBERS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(BATTLE_MEMBERS_FILE, "utf-8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function saveServerMembers(map) {
  try {
    fs.mkdirSync(path.dirname(BATTLE_MEMBERS_FILE), { recursive: true });
    fs.writeFileSync(BATTLE_MEMBERS_FILE, JSON.stringify(map, null, 2), "utf-8");
  } catch (_e) {}
}

function loadLeaderboardData() {
  try {
    if (!fs.existsSync(BATTLE_LEADERBOARD_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(BATTLE_LEADERBOARD_FILE, "utf-8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function saveLeaderboardData(map) {
  try {
    fs.mkdirSync(path.dirname(BATTLE_LEADERBOARD_FILE), { recursive: true });
    fs.writeFileSync(BATTLE_LEADERBOARD_FILE, JSON.stringify(map, null, 2), "utf-8");
  } catch (_e) {}
}

function buildLocalLeaderboardSnapshot(allMap, gameId, playerId = "", limit = 20) {
  const gameBucket = (allMap && allMap[gameId] && typeof allMap[gameId] === "object") ? allMap[gameId] : {};
  const sorted = Object.values(gameBucket)
    .filter((r) => r && typeof r.score === "number")
    .sort((a, b) => (b.score - a.score) || ((a.updatedAt || 0) - (b.updatedAt || 0)));
  const safeLimit = Math.max(1, Math.min(50, limit || 20));
  const entries = sorted.slice(0, safeLimit).map((r, idx) => ({
    rank: idx + 1,
    playerId: r.playerId,
    nick: r.nick,
    avatar: r.avatar,
    score: r.score,
    lines: r.lines || 0,
    gamesPlayed: r.gamesPlayed || 1,
    updatedAt: r.updatedAt || 0
  }));
  const myIdx = playerId ? sorted.findIndex((r) => r.playerId === playerId) : -1;
  const me = myIdx >= 0 ? {
    rank: myIdx + 1,
    playerId: sorted[myIdx].playerId,
    nick: sorted[myIdx].nick,
    avatar: sorted[myIdx].avatar,
    score: sorted[myIdx].score,
    lines: sorted[myIdx].lines || 0,
    gamesPlayed: sorted[myIdx].gamesPlayed || 1,
    updatedAt: sorted[myIdx].updatedAt || 0
  } : null;
  return { gameId, source: "site-server", totalPlayers: sorted.length, entries, me };
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && urlObj.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, service: "drama-review-web", translate_proxy: true, battle_mp: true, jy_bridge_proxy: true });
    return;
  }

  if (urlObj.pathname.startsWith("/api/jy-bridge/")) {
    const restPath = urlObj.pathname.slice("/api/jy-bridge".length) + (urlObj.search || "");
    const targetUrl = `http://127.0.0.1:18765${restPath || "/health"}`;
    const method = (req.method || "GET").toUpperCase();
    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Cache-Control": "no-store"
      });
      res.end();
      return;
    }
    try {
      const chunks = [];
      if (method !== "GET" && method !== "HEAD") {
        for await (const ch of req) chunks.push(ch);
      }
      const rawBody = chunks.length ? Buffer.concat(chunks) : undefined;
      const fwdHeaders = {};
      if (req.headers["content-type"]) fwdHeaders["Content-Type"] = req.headers["content-type"];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 95000);
      try {
        const upstream = await fetch(targetUrl, {
          method,
          headers: fwdHeaders,
          body: rawBody,
          signal: ctrl.signal
        });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        });
        res.end(buf);
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      sendJson(res, 502, {
        ok: false,
        proxyError: true,
        error: `本机剪映桥接服务未启动或无响应 (127.0.0.1:18765)：${err && err.message ? err.message : err}`
      });
    }
    return;
  }

  if (urlObj.pathname.startsWith("/api/battle/")) {
    if (!isSameSiteRequest(req)) {
      sendJson(res, 403, { ok: false, error: "仅允许本网站在线用户接入联机服务" });
      return;
    }
    try {
      if (req.method === "GET" && urlObj.pathname === "/api/battle/leaderboard") {
        const gameId = String(urlObj.searchParams.get("gameId") || "tetris").trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(gameId)) {
          sendJson(res, 400, { ok: false, error: "不支持的游戏排行榜" });
          return;
        }
        const playerId = String(urlObj.searchParams.get("playerId") || "").trim();
        const limit = parseInt(urlObj.searchParams.get("limit") || "20", 10) || 20;
        const snap = buildLocalLeaderboardSnapshot(loadLeaderboardData(), gameId, playerId, limit);
        sendJson(res, 200, { ok: true, ...snap });
        return;
      }

      if (req.method === "POST" && urlObj.pathname === "/api/battle/leaderboard") {
        const body = await readJsonBody(req);
        if (String(body.siteSig || "") !== BATTLE_SITE_SIG) {
          sendJson(res, 403, { ok: false, error: "无效的站点签名" });
          return;
        }
        const gameId = String(body.gameId || "tetris").trim().toLowerCase();
        const playerId = String(body.playerId || "").trim();
        if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(gameId) || !/^[A-Za-z0-9_-]{4,48}$/.test(playerId)) {
          sendJson(res, 400, { ok: false, error: "无效的玩家或游戏标识" });
          return;
        }
        const score = Math.floor(Number(body.score));
        const lines = Math.max(0, Math.min(100000, Math.floor(Number(body.lines) || 0)));
        if (!Number.isFinite(score) || score < 0 || score > 10000000) {
          sendJson(res, 400, { ok: false, error: "分数超出有效范围" });
          return;
        }
        const all = loadLeaderboardData();
        if (!all[gameId] || typeof all[gameId] !== "object") all[gameId] = {};
        const prev = all[gameId][playerId];
        const isNewRecord = !prev || score > Number(prev.score || 0);
        all[gameId][playerId] = {
          playerId,
          nick: sanitizeNick(body.nick, "战士"),
          avatar: sanitizeAvatar(body.avatar),
          score: isNewRecord ? score : prev.score,
          lines: isNewRecord ? lines : Math.max(prev.lines || 0, lines),
          gamesPlayed: (prev?.gamesPlayed || 0) + 1,
          updatedAt: isNewRecord ? Date.now() : (prev.updatedAt || Date.now())
        };
        saveLeaderboardData(all);
        const snap = buildLocalLeaderboardSnapshot(all, gameId, playerId, 20);
        sendJson(res, 200, { ok: true, isNewRecord, ...snap });
        return;
      }

      if (req.method === "GET" && urlObj.pathname === "/api/battle/members") {
        sendJson(res, 200, { ok: true, members: loadServerMembers() });
        return;
      }

      if (req.method === "POST" && urlObj.pathname === "/api/battle/members") {
        const body = await readJsonBody(req);
        if (String(body.siteSig || "") !== BATTLE_SITE_SIG) {
          sendJson(res, 403, { ok: false, error: "无效的站点签名" });
          return;
        }
        const member = body.member;
        if (!member || !member.username || !member.passHash) {
          sendJson(res, 400, { ok: false, error: "缺少会员信息" });
          return;
        }
        const key = String(member.username).trim().toLowerCase().slice(0, 24);
        const all = loadServerMembers();
        if (body.isRegister && all[key] && all[key].passHash !== member.passHash) {
          sendJson(res, 409, { ok: false, error: "该用户名已被注册" });
          return;
        }
        all[key] = {
          username: String(member.username).trim().slice(0, 18),
          nick: sanitizeNick(member.nick, member.username),
          avatar: sanitizeAvatar(member.avatar),
          passHash: String(member.passHash).slice(0, 64),
          createdAt: all[key]?.createdAt || member.createdAt || Date.now(),
          updatedAt: Date.now()
        };
        saveServerMembers(all);
        sendJson(res, 200, { ok: true, member: all[key] });
        return;
      }

      if (req.method === "POST" && urlObj.pathname === "/api/battle/auth") {
        const body = await readJsonBody(req);
        if (String(body.siteSig || "") !== BATTLE_SITE_SIG) {
          sendJson(res, 403, { ok: false, error: "无效的站点联机签名" });
          return;
        }
        const token = crypto.randomBytes(16).toString("hex");
        const id = "P" + crypto.randomBytes(3).toString("hex").toUpperCase();
        const user = {
          token,
          id,
          nick: sanitizeNick(body.nick, `玩家${id.slice(-3)}`),
          avatar: sanitizeAvatar(body.avatar),
          gameId: String(body.gameId || "").slice(0, 24),
          roomId: "",
          lastSeen: Date.now(),
          sseRes: null
        };
        battleUsers.set(token, user);
        broadcastPresence();
        sendJson(res, 200, {
          ok: true,
          token,
          user: { id: user.id, nick: user.nick, avatar: user.avatar },
          presence: buildPresencePayload()
        });
        return;
      }

      if (req.method === "GET" && urlObj.pathname === "/api/battle/events") {
        const token = urlObj.searchParams.get("token") || "";
        const user = getAuthedUser(token);
        if (!user) {
          sendJson(res, 401, { ok: false, error: "联机会话无效或已过期" });
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no"
        });
        if (user.sseRes && !user.sseRes.writableEnded) {
          try { user.sseRes.end(); } catch (_e) {}
        }
        user.sseRes = res;
        sendSseEvent(res, "presence", buildPresencePayload());
        if (user.roomId && battleRooms.has(user.roomId)) {
          sendSseEvent(res, "room_state", serializeRoom(battleRooms.get(user.roomId)));
        }
        req.on("close", () => {
          if (user.sseRes === res) user.sseRes = null;
          // Give brief grace on page unload; if room member stays disconnected > 2s, clean up immediately
          setTimeout(() => {
            const cur = battleUsers.get(token);
            if (cur && !cur.sseRes && Date.now() - cur.lastSeen > 2000) {
              detachUserFromRoom(cur);
              battleUsers.delete(token);
              broadcastPresence();
            }
          }, 2500).unref();
        });
        return;
      }

      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const user = getAuthedUser(body.token);
        if (!user) {
          sendJson(res, 401, { ok: false, error: "联机会话无效或已过期" });
          return;
        }

        if (urlObj.pathname === "/api/battle/heartbeat") {
          let dirty = false;
          if (body.nick !== undefined) {
            const nextNick = sanitizeNick(body.nick, user.nick);
            if (nextNick !== user.nick) { user.nick = nextNick; dirty = true; }
          }
          if (body.avatar !== undefined) {
            const nextAv = sanitizeAvatar(body.avatar);
            if (nextAv !== user.avatar) { user.avatar = nextAv; dirty = true; }
          }
          if (body.gameId !== undefined) {
            const nextGame = String(body.gameId || "").slice(0, 24);
            if (nextGame !== user.gameId) { user.gameId = nextGame; dirty = true; }
          }
          if (dirty) {
            if (user.roomId && battleRooms.has(user.roomId)) {
              const room = battleRooms.get(user.roomId);
              const member = room.players.find((p) => p.id === user.id);
              if (member) {
                member.nick = user.nick;
                member.avatar = user.avatar;
                broadcastRoomEvent(room, "room_state", serializeRoom(room));
              }
            }
            broadcastPresence();
          }
          sendJson(res, 200, { ok: true, presence: buildPresencePayload() });
          return;
        }

        if (urlObj.pathname === "/api/battle/room/create") {
          const gameId = String(body.gameId || "").trim().slice(0, 24);
          if (!gameId) {
            sendJson(res, 400, { ok: false, error: "缺少 gameId" });
            return;
          }
          detachUserFromRoom(user);
          const maxPlayers = Math.max(2, Math.min(4, parseInt(body.maxPlayers || "2", 10) || 2));
          const code = genRoomCode();
          const room = {
            code,
            gameId,
            hostId: user.id,
            status: "waiting",
            maxPlayers,
            players: [{ id: user.id, nick: user.nick, avatar: user.avatar, token: user.token }],
            createdAt: Date.now()
          };
          battleRooms.set(code, room);
          user.roomId = code;
          user.gameId = gameId;
          const snap = serializeRoom(room);
          broadcastRoomEvent(room, "room_state", snap);
          broadcastPresence();
          sendJson(res, 200, { ok: true, room: snap });
          return;
        }

        if (urlObj.pathname === "/api/battle/room/join") {
          const code = String(body.code || "").trim().toUpperCase();
          const gameId = String(body.gameId || "").trim().slice(0, 24);
          let target = null;
          if (body.quickMatch && gameId) {
            for (const r of battleRooms.values()) {
              if (r.gameId === gameId && r.status === "waiting" && r.players.length < r.maxPlayers) {
                target = r;
                break;
              }
            }
            if (!target) {
              sendJson(res, 404, { ok: false, error: "当前暂无等待中的房间，可点击新建房间" });
              return;
            }
          } else {
            target = battleRooms.get(code);
            if (!target) {
              sendJson(res, 404, { ok: false, error: `未找到房间 ${code}` });
              return;
            }
            if (target.players.length >= target.maxPlayers && !target.players.some((p) => p.id === user.id)) {
              sendJson(res, 409, { ok: false, error: "房间人数已满" });
              return;
            }
          }
          if (user.roomId !== target.code) {
            detachUserFromRoom(user);
            target.players.push({ id: user.id, nick: user.nick, avatar: user.avatar, token: user.token });
            user.roomId = target.code;
            user.gameId = target.gameId;
          }
          const snap = serializeRoom(target);
          broadcastRoomEvent(target, "room_state", snap);
          broadcastPresence();
          sendJson(res, 200, { ok: true, room: snap });
          return;
        }

        if (urlObj.pathname === "/api/battle/room/leave") {
          detachUserFromRoom(user);
          broadcastPresence();
          sendJson(res, 200, { ok: true });
          return;
        }

        if (urlObj.pathname === "/api/battle/room/start") {
          const room = user.roomId ? battleRooms.get(user.roomId) : null;
          if (!room) {
            sendJson(res, 404, { ok: false, error: "当前不在房间中" });
            return;
          }
          if (room.hostId !== user.id) {
            sendJson(res, 403, { ok: false, error: "仅房主可开始对局" });
            return;
          }
          room.status = "playing";
          const seed = Math.floor(Math.random() * 1000000000) + 1;
          const startedAt = Date.now();
          const countdownMs = 3000;
          room.startSeed = seed;
          room.startedAt = startedAt;
          room.countdownMs = countdownMs;
          const snap = serializeRoom(room);
          broadcastRoomEvent(room, "room_state", snap);
          broadcastRoomEvent(room, "room_start", { code: room.code, gameId: room.gameId, seed, startedAt, countdownMs, room: snap });
          broadcastPresence();
          sendJson(res, 200, { ok: true, seed, startedAt, countdownMs, room: snap });
          return;
        }

        if (urlObj.pathname === "/api/battle/room/action") {
          const room = user.roomId ? battleRooms.get(user.roomId) : null;
          if (!room) {
            sendJson(res, 404, { ok: false, error: "当前不在房间中" });
            return;
          }
          broadcastRoomEvent(
            room,
            "room_action",
            {
              code: room.code,
              fromId: user.id,
              fromNick: user.nick,
              payload: body.payload || {}
            },
            user.token
          );
          sendJson(res, 200, { ok: true });
          return;
        }

        if (urlObj.pathname === "/api/battle/chat") {
          const text = String(body.text || "").replace(/[\r\n]+/g, " ").trim().slice(0, 120);
          if (!text) {
            sendJson(res, 400, { ok: false, error: "消息为空" });
            return;
          }
          const msg = {
            id: Date.now() + "-" + crypto.randomBytes(2).toString("hex"),
            fromId: user.id,
            fromNick: user.nick,
            avatar: user.avatar,
            roomId: user.roomId || "",
            text,
            ts: Date.now()
          };
          if (user.roomId && battleRooms.has(user.roomId)) {
            broadcastRoomEvent(battleRooms.get(user.roomId), "chat", msg);
          } else {
            for (const u of battleUsers.values()) {
              if (u.sseRes) sendSseEvent(u.sseRes, "chat", msg);
            }
          }
          sendJson(res, 200, { ok: true, msg });
          return;
        }
      }

      sendJson(res, 404, { ok: false, error: "未知联机接口" });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err && err.message ? err.message : err) });
    }
    return;
  }
  if (req.method === "POST" && urlObj.pathname === "/api/translate") {
    try {
      const body = await readJsonBody(req);
      const texts = Array.isArray(body.texts) ? body.texts : [];
      const sl = String(body.sl || "auto");
      const tl = String(body.tl || "zh-CN");
      const uniqueMissing = [];
      const resolvedMap = new Map();
      let detectedLang = "";

      for (const raw of texts) {
        const text = String(raw || "").trim();
        if (!text || resolvedMap.has(text)) continue;
        const cached = getServerCache(sl, tl, text);
        if (cached) {
          resolvedMap.set(text, cached);
          if (!detectedLang && cached.detectedLang) detectedLang = cached.detectedLang;
        } else if (!uniqueMissing.includes(text)) {
          uniqueMissing.push(text);
        }
      }

      if (uniqueMissing.length) {
        const chunks = [];
        let curChunk = [];
        let curCost = 0;
        for (const text of uniqueMissing) {
          const cost = encodeURIComponent(text).length + 16;
          if (curChunk.length >= 18 || (curChunk.length > 0 && curCost + cost > 1350)) {
            chunks.push(curChunk);
            curChunk = [];
            curCost = 0;
          }
          curChunk.push(text);
          curCost += cost;
        }
        if (curChunk.length) chunks.push(curChunk);

        const singleFallback = [];
        await Promise.all(
          chunks.map(async (chunkLines) => {
            try {
              const bRes = await translateBatchGoogleServer(chunkLines, sl, tl);
              if (!detectedLang && bRes.detectedLang) detectedLang = bRes.detectedLang;
              chunkLines.forEach((orig, idx) => {
                const tr = bRes.translations && bRes.translations[idx];
                if (tr && !isBadZhResult(orig, tr, tl)) {
                  const row = { translated: tr, detectedLang: bRes.detectedLang || detectedLang || "" };
                  resolvedMap.set(orig, row);
                  setServerCache(sl, tl, orig, row);
                } else {
                  singleFallback.push(orig);
                }
              });
            } catch (_batchErr) {
              singleFallback.push(...chunkLines);
            }
          })
        );

        if (singleFallback.length) {
          await Promise.all(
            singleFallback.map(async (orig) => {
              let row = null;
              try {
                row = await translateGoogle(orig, sl, tl);
              } catch (_e) {
                try {
                  row = await translateMyMemory(orig, sl, tl);
                } catch (_e2) {
                  row = { translated: "", detectedLang: "" };
                }
              }
              if (row && row.translated && !isBadZhResult(orig, row.translated, tl)) {
                setServerCache(sl, tl, orig, row);
              }
              if (!detectedLang && row && row.detectedLang) detectedLang = row.detectedLang;
              resolvedMap.set(orig, row || { translated: "", detectedLang: "" });
            })
          );
        }
      }

      const translations = texts.map((raw) => {
        const text = String(raw || "").trim();
        if (!text) return "";
        const row = resolvedMap.get(text);
        return (row && row.translated) || "";
      });
      sendJson(res, 200, { ok: true, detectedLang, translations });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err && err.message ? err.message : err) });
    }
    return;
  }

  let relPath = decodeURIComponent(urlObj.pathname).replace(/^\/+/, "");
  if (!relPath) relPath = "index.html";
  const resolved = path.resolve(__dirname, relPath);
  if (!resolved.startsWith(__dirname) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const ctype = MIME[ext] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": ctype,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
    "Cross-Origin-Opener-Policy": "same-origin"
  });
  fs.createReadStream(resolved).pipe(res);
});

const port = parsePort();
const host = parseHost();
server.listen(port, host, () => {
  console.log(`[DRAMA-WEB] url=http://${host}:${port}/`);
});
