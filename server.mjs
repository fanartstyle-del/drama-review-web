#!/usr/bin/env node
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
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
  ".srt": "text/plain; charset=utf-8"
};

function parsePort() {
  const idx = process.argv.indexOf("--port");
  if (idx >= 0 && process.argv[idx + 1]) {
    const n = parseInt(process.argv[idx + 1], 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return parseInt(process.env.PORT || "8788", 10);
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

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && urlObj.pathname === "/api/health") {
    sendJson(res, 200, { ok: true, service: "drama-review-web", translate_proxy: true });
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
    "Cache-Control": "no-cache",
    "Cross-Origin-Opener-Policy": "same-origin"
  });
  fs.createReadStream(resolved).pipe(res);
});

const port = parsePort();
server.listen(port, "127.0.0.1", () => {
  console.log(`[DRAMA-WEB] url=http://127.0.0.1:${port}/`);
});
