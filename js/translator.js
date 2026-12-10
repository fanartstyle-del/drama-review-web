// Multi-channel real-time translator with localStorage cache:
// 1. Optional same-origin /api/translate (Cloudflare Pages / Vercel / local server.mjs)
// 2. Direct Google Translate API (CORS supported)
// 3. MyMemory API automatic fallback (CORS supported)

const TRANS_CACHE_KEY = "drama_web_trans_cache_v1";
const CONCURRENCY = 4;

let transCache = {};
try {
  transCache = JSON.parse(localStorage.getItem(TRANS_CACHE_KEY) || "{}");
} catch (_e) {}

function isSuspiciousTranslation(orig, tr, tl) {
  const o = String(orig || "").trim();
  const t = String(tr || "").trim();
  if (!t) return true;
  if (/\uFFFD|<html|<body/i.test(t)) return true;
  if (String(tl || "").startsWith("zh")) {
    const isLatinMultiWord = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9\s.,!?'"¿¡:;()-]+$/.test(o) && o.length >= 12 && o.includes(" ");
    if (isLatinMultiWord && t.toLowerCase() === o.toLowerCase()) return true;
  }
  return false;
}

export function clearBadCacheEntries() {
  let changed = false;
  for (const key of Object.keys(transCache)) {
    const idx = key.indexOf("::");
    if (idx < 0) continue;
    const tl = key.slice(0, idx);
    const orig = key.slice(idx + 2);
    const val = transCache[key];
    if (!val || isSuspiciousTranslation(orig, val.text, tl)) {
      delete transCache[key];
      changed = true;
    }
  }
  if (changed) saveCache();
}
clearBadCacheEntries();

let proxyState = null; // null = untested, true = works, false = unavailable

function saveCache() {
  try {
    localStorage.setItem(TRANS_CACHE_KEY, JSON.stringify(transCache));
  } catch (_e) {}
}

export function detectClientLang(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  if (/[\u3040-\u30ff]/.test(s)) return "ja";
  if (/[\uac00-\ud7af]/.test(s)) return "ko";
  if (/[\u4e00-\u9fff]/.test(s)) return "zh";
  if (/[\u0400-\u04ff]/.test(s)) return "ru";
  if (/[\u0e00-\u0e7f]/.test(s)) return "th";
  if (/[\u0600-\u06ff]/.test(s)) return "ar";
  if (/[¿¡ñÑáéíóúüÁÉÍÓÚÜ]/.test(s)) return "es";
  if (/[çÇàâêîôûéèùëïü]/.test(s)) return "fr";
  if (/[ãõÃÕêôáéíóú]/.test(s)) return "pt";
  return "en";
}

export function isSameLanguage(srcLang, targetLang) {
  if (!srcLang || !targetLang || srcLang === "auto") return false;
  const s = String(srcLang).toLowerCase().split("-")[0];
  const t = String(targetLang).toLowerCase().split("-")[0];
  return s === t;
}

async function fetchJson(url, options = {}, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: ctrl.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function translateBatchViaProxy(texts, sl, tl) {
  if (proxyState === false || !location.protocol.startsWith("http") || location.hostname.endsWith(".github.io")) {
    proxyState = false;
    return null;
  }
  try {
    const data = await fetchJson(
      "/api/translate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts, sl: sl || "auto", tl: tl || "zh-CN" })
      },
      10000
    );
    if (data && data.ok && Array.isArray(data.translations)) {
      proxyState = true;
      return {
        detectedLang: data.detectedLang || "",
        translations: data.translations,
        engine: "proxy"
      };
    }
    proxyState = false;
    return null;
  } catch (_err) {
    if (proxyState === null) proxyState = false;
    return null;
  }
}

async function translateOneGoogle(text, sl, tl) {
  const url1 =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(text)}`;
  try {
    const data = await fetchJson(url1);
    let out = "";
    if (Array.isArray(data) && Array.isArray(data[0])) {
      out = data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("");
    }
    const detectedLang = (Array.isArray(data) && typeof data[2] === "string") ? data[2] : "";
    return { text: out.trim() || text, lang: detectedLang, engine: "google" };
  } catch (_e) {
    const url2 =
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
      `&sl=${encodeURIComponent(sl || "auto")}` +
      `&tl=${encodeURIComponent(tl || "zh-CN")}` +
      `&q=${encodeURIComponent(text)}`;
    const data2 = await fetchJson(url2);
    if (Array.isArray(data2) && Array.isArray(data2[0])) {
      const out2 = String(data2[0][0] || "").trim();
      const det2 = typeof data2[0][1] === "string" ? data2[0][1] : "";
      if (out2) return { text: out2, lang: det2, engine: "google-c5" };
    } else if (Array.isArray(data2) && typeof data2[0] === "string") {
      return { text: data2[0].trim() || text, lang: sl || "", engine: "google-c5" };
    }
    throw _e;
  }
}

async function translateOneMyMemory(text, sl, tl) {
  let src = String(sl || "").trim();
  if (!src || src === "auto") {
    src = "Autodetect";
  } else {
    src = src.split("-")[0];
  }
  if (src !== "Autodetect" && isSameLanguage(src, tl) && tl !== "zh-TW") {
    return { text, lang: src, engine: "mymemory" };
  }
  const pair = `${src}|${tl || "zh-CN"}`;
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}` +
    `&langpair=${encodeURIComponent(pair)}`;
  const data = await fetchJson(url);
  const rd = data && data.responseData;
  const tr = String((rd && rd.translatedText) || "").trim();
  if (!tr) throw new Error("MyMemory empty translation");
  const det = (rd && rd.detectedLanguage) || (src === "Autodetect" ? "" : src);
  return { text: tr, lang: det, engine: "mymemory" };
}

async function translateOneDirect(text, sl, tl) {
  try {
    return await translateOneGoogle(text, sl, tl);
  } catch (_e1) {
    try {
      return await translateOneGoogle(text, sl, tl);
    } catch (_e2) {
      return await translateOneMyMemory(text, sl, tl);
    }
  }
}

export async function translateTexts(texts, sl = "auto", tl = "zh-CN", opts = {}) {
  const force = Boolean(opts.force);
  const list = Array.isArray(texts) ? texts : [];
  const map = {};
  const missing = [];

  for (const rawItem of list) {
    const t = String(rawItem || "").trim();
    if (!t) continue;
    const cLang = detectClientLang(t);
    if (isSameLanguage(sl === "auto" ? cLang : sl, tl) && tl !== "zh-TW") {
      map[t] = { text: t, lang: cLang || sl };
      continue;
    }
    const key = `${tl}::${t}`;
    if (!force && transCache[key] && transCache[key].text) {
      map[t] = transCache[key];
    } else if (!missing.includes(t)) {
      missing.push(t);
    }
  }

  if (!missing.length) {
    return { ok: true, detectedLang: detectClientLang(list[0] || "") || "cached", map, engine: "cache" };
  }

  let detectedLang = "";
  let engine = "google";

  const proxyRes = await translateBatchViaProxy(missing, sl, tl);
  if (proxyRes) {
    detectedLang = proxyRes.detectedLang || "";
    engine = proxyRes.engine;
    missing.forEach((orig, idx) => {
      const tr = (proxyRes.translations && proxyRes.translations[idx]) || orig;
      map[orig] = { text: tr, lang: detectedLang };
      if (!isSuspiciousTranslation(orig, tr, tl)) {
        transCache[`${tl}::${orig}`] = map[orig];
      }
    });
    saveCache();
    return { ok: true, detectedLang, map, engine };
  }

  let nextIdx = 0;
  let lastError = "";
  async function worker() {
    while (nextIdx < missing.length) {
      const idx = nextIdx++;
      const orig = missing[idx];
      try {
        const res = await translateOneDirect(orig, sl, tl);
        if (!detectedLang && res.lang) detectedLang = res.lang;
        if (res.engine) engine = res.engine;
        map[orig] = { text: res.text, lang: res.lang || detectedLang };
        if (!isSuspiciousTranslation(orig, res.text, tl)) {
          transCache[`${tl}::${orig}`] = map[orig];
        }
      } catch (err) {
        lastError = String(err && err.message ? err.message : err);
      }
    }
  }

  const workers = [];
  const poolSize = Math.min(CONCURRENCY, missing.length);
  for (let i = 0; i < poolSize; i++) workers.push(worker());
  await Promise.all(workers);

  saveCache();
  if (!Object.keys(map).length && lastError) {
    return { ok: false, error: lastError, map, engine };
  }
  return { ok: true, detectedLang: detectedLang || detectClientLang(missing[0]) || "", map, engine };
}

export async function translateOne(text, sl = "auto", tl = "zh-CN", opts = {}) {
  const clean = String(text || "").trim();
  if (!clean) return { ok: true, text: "", lang: "", engine: "" };
  const res = await translateTexts([clean], sl, tl, opts);
  const hit = res.map && res.map[clean];
  return {
    ok: res.ok,
    text: (hit && hit.text) || "",
    lang: (hit && hit.lang) || res.detectedLang || "",
    engine: res.engine || "",
    error: res.error || ""
  };
}
