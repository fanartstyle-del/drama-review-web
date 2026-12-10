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

async function translateGoogle(text, sl, tl) {
  const ua = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" };
  const url1 =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(text)}`;
  try {
    const r = await fetch(url1, { headers: ua });
    if (!r.ok) throw new Error(`Google HTTP ${r.status}`);
    const data = await r.json();
    const translated = Array.isArray(data && data[0])
      ? data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("").trim()
      : "";
    const detectedLang = (Array.isArray(data) && typeof data[2] === "string") ? data[2] : "";
    return { translated: translated || text, detectedLang };
  } catch (_err) {
    const url2 =
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
      `&sl=${encodeURIComponent(sl || "auto")}` +
      `&tl=${encodeURIComponent(tl || "zh-CN")}` +
      `&q=${encodeURIComponent(text)}`;
    const r2 = await fetch(url2, { headers: ua });
    if (!r2.ok) throw new Error(`Google-c5 HTTP ${r2.status}`);
    const data2 = await r2.json();
    if (Array.isArray(data2) && Array.isArray(data2[0])) {
      const tr2 = String(data2[0][0] || "").trim();
      const det2 = typeof data2[0][1] === "string" ? data2[0][1] : "";
      if (tr2) return { translated: tr2, detectedLang: det2 };
    } else if (Array.isArray(data2) && typeof data2[0] === "string") {
      return { translated: data2[0].trim() || text, detectedLang: sl || "" };
    }
    throw _err;
  }
}

async function translateMyMemory(text, sl, tl) {
  const src = (!sl || sl === "auto") ? "Autodetect" : sl.split("-")[0];
  const pair = `${src}|${tl || "zh-CN"}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`MyMemory HTTP ${r.status}`);
  const data = await r.json();
  const rd = data && data.responseData;
  const tr = String((rd && rd.translatedText) || "").trim();
  if (!tr) throw new Error("MyMemory empty");
  return { translated: tr, detectedLang: (rd && rd.detectedLanguage) || (src === "Autodetect" ? "" : src) };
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
      const results = await Promise.all(
        texts.map(async (raw) => {
          const text = String(raw || "").trim();
          if (!text) return { translated: "", detectedLang: "" };
          try {
            return await translateGoogle(text, sl, tl);
          } catch (_e) {
            return await translateMyMemory(text, sl, tl);
          }
        })
      );
      const detectedLang = (results.find((x) => x.detectedLang) || {}).detectedLang || "";
      sendJson(res, 200, { ok: true, detectedLang, translations: results.map((x) => x.translated) });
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
