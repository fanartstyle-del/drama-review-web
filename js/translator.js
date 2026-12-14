// Multi-channel real-time translator with localStorage cache:
// 1. Optional same-origin /api/translate (Cloudflare Pages / Vercel / local server.mjs)
// 2. Direct Google Translate API (CORS supported)
// 3. MyMemory API automatic fallback (CORS supported)

const TRANS_CACHE_KEY = "drama_web_trans_cache_v1";
const TRANS_CACHE_MAX = 8000;
const CONCURRENCY = 8;
const inFlightOneMap = new Map();
let saveCacheTimer = null;

let transCache = {};
try {
  transCache = JSON.parse(localStorage.getItem(TRANS_CACHE_KEY) || "{}");
} catch (_e) {}

export function isSuspiciousTranslation(orig, tr, tl) {
  const o = String(orig || "").trim();
  const t = String(tr || "").trim();
  if (!t) return true;
  if (/\uFFFD|<html|<body/i.test(t)) return true;
  if (String(tl || "").startsWith("zh")) {
    const hasForeignLetters = /[A-Za-zÀ-ÖØ-öø-ÿ\u0400-\u04ff\u3040-\u30ff\uac00-\ud7af]/.test(o);
    const isShortCode = /^[A-Z0-9_-]{1,8}$/.test(o);
    const hasChinese = /[\u4e00-\u9fff\u3400-\u4dbf]/.test(t);
    if (hasForeignLetters && !isShortCode && o.length >= 3 && !hasChinese) {
      return true;
    }
    const isLatinMultiWord = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9\s.,!?'"¿¡:;()-]+$/.test(o) && o.length >= 8 && o.includes(" ");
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

let proxyState = (
  typeof location !== "undefined" &&
  (location.protocol === "file:" || String(location.hostname || "").endsWith(".github.io"))
) ? false : null; // null = untested, true = works, false = unavailable

function flushCacheNow() {
  try {
    const keys = Object.keys(transCache);
    if (keys.length > TRANS_CACHE_MAX) {
      const excess = keys.length - TRANS_CACHE_MAX;
      for (let i = 0; i < excess; i++) {
        delete transCache[keys[i]];
      }
    }
    localStorage.setItem(TRANS_CACHE_KEY, JSON.stringify(transCache));
  } catch (_e) {}
}

function saveCache(immediate = false) {
  if (immediate) {
    if (saveCacheTimer) {
      clearTimeout(saveCacheTimer);
      saveCacheTimer = null;
    }
    flushCacheNow();
    return;
  }
  if (saveCacheTimer) return;
  saveCacheTimer = setTimeout(() => {
    saveCacheTimer = null;
    flushCacheNow();
  }, 300);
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

async function fetchJson(url, options = {}, timeoutMs = 5000) {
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
      7500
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

async function fetchGoogleGtxOne(text, sl, tl) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(text)}`;
  const data = await fetchJson(url, {}, 3800);
  const out = (Array.isArray(data) && Array.isArray(data[0]))
    ? data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("").trim()
    : "";
  const detectedLang = (Array.isArray(data) && typeof data[2] === "string") ? data[2] : "";
  if (!out || isSuspiciousTranslation(text, out, tl)) {
    throw new Error("gtx suspicious or empty translation");
  }
  return { text: out, lang: detectedLang, engine: "google" };
}

async function fetchGoogleC5One(text, sl, tl) {
  const url =
    "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    `&q=${encodeURIComponent(text)}`;
  const data = await fetchJson(url, {}, 3800);
  let out = "";
  let det = "";
  if (Array.isArray(data) && Array.isArray(data[0])) {
    out = String(data[0][0] || "").trim();
    det = typeof data[0][1] === "string" ? data[0][1] : "";
  } else if (Array.isArray(data) && typeof data[0] === "string") {
    out = data[0].trim();
    det = sl === "auto" ? "" : (sl || "");
  }
  if (!out || isSuspiciousTranslation(text, out, tl)) {
    throw new Error("clients5 suspicious or empty translation");
  }
  return { text: out, lang: det, engine: "google-c5" };
}

async function translateOneGoogle(text, sl, tl) {
  return Promise.any([
    fetchGoogleGtxOne(text, sl, tl),
    fetchGoogleC5One(text, sl, tl)
  ]);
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
  const inKey = `${sl || "auto"}::${tl || "zh-CN"}::${text}`;
  if (inFlightOneMap.has(inKey)) {
    return inFlightOneMap.get(inKey);
  }
  const job = (async () => {
    const detectedGuess = detectClientLang(text);
    const candidates = [];
    if (sl && sl !== "auto") {
      candidates.push(sl);
    } else {
      candidates.push("auto");
      if (detectedGuess && detectedGuess !== "auto" && !isSameLanguage(detectedGuess, tl)) {
        candidates.push(detectedGuess);
      }
    }
    let lastErr = null;
    for (const candSl of candidates) {
      try {
        return await translateOneGoogle(text, candSl, tl);
      } catch (e1) {
        lastErr = e1;
      }
      try {
        const memSl = candSl === "auto" ? (detectedGuess || "es") : candSl;
        const resMem = await translateOneMyMemory(text, memSl, tl);
        if (resMem && resMem.text && !isSuspiciousTranslation(text, resMem.text, tl)) {
          return resMem;
        }
      } catch (e2) {
        lastErr = e2;
      }
    }
    throw lastErr || new Error("Translation returned empty or non-target language");
  })().finally(() => {
    inFlightOneMap.delete(inKey);
  });
  inFlightOneMap.set(inKey, job);
  return job;
}

function escapeRegExp(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function prepareGlossary(rawList) {
  if (!Array.isArray(rawList) || !rawList.length) return [];
  return rawList
    .filter((item) => item && String(item.src || "").trim() && String(item.dst || "").trim())
    .map((item) => ({ src: String(item.src).trim(), dst: String(item.dst).trim() }))
    .sort((a, b) => b.src.length - a.src.length);
}

function lockGlossaryTerms(text, glossary) {
  if (!glossary.length) return { masked: text, replacements: [] };
  let masked = text;
  const replacements = [];
  for (const item of glossary) {
    const escaped = escapeRegExp(item.src);
    const leftEdge = /^[A-Za-z0-9]/.test(item.src) ? "(?<![A-Za-z0-9])" : "";
    const rightEdge = /[A-Za-z0-9]$/.test(item.src) ? "(?![A-Za-z0-9])" : "";
    const re = new RegExp(`${leftEdge}${escaped}${rightEdge}`, "gi");
    if (re.test(masked)) {
      const idx = replacements.length;
      const token = `__GLOSS_${idx}__`;
      replacements.push({ token, dst: item.dst });
      masked = masked.replace(new RegExp(`${leftEdge}${escaped}${rightEdge}`, "gi"), token);
    }
  }
  return { masked, replacements };
}

function unlockGlossaryTerms(text, replacements) {
  let out = String(text || "");
  for (let i = 0; i < replacements.length; i++) {
    out = out.replace(new RegExp(`[_\\s＿\\-]*GLOSS[_\\s＿\\-]*${i}[_\\s＿\\-]*`, "gi"), replacements[i].dst);
  }
  return out;
}

function polishTranslatedSubtitle(orig, tr, tl) {
  let out = String(tr || "").replace(/\s+/g, " ").trim();
  if (!out) return "";
  if (String(tl || "").startsWith("zh")) {
    out = out
      .replace(/([\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af])\s+([\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af])/g, "$1$2")
      .replace(/([\u4e00-\u9fff])\s+([，。！？；：、）】》」])/g, "$1$2")
      .replace(/([（【《「])\s+([\u4e00-\u9fff])/g, "$1$2")
      .replace(/([\u4e00-\u9fff]),(?=[\u4e00-\u9fff\s]|$)/g, "$1，")
      .replace(/([\u4e00-\u9fff])\?/g, "$1？")
      .replace(/([\u4e00-\u9fff])!/g, "$1！")
      .replace(/([。，？！])\1+/g, "$1")
      .replace(/,{2,}/g, "，");
  }
  return out.trim();
}

function parseIndexedBatchText(fullOut, lineCount) {
  const markerRe = /[\[\【《⟪]{1,2}\s*L?\s*(\d+)\s*[\]\】》⟫]{1,2}/gi;
  const hits = [];
  let m;
  while ((m = markerRe.exec(fullOut)) !== null) {
    const idx = Number(m[1]);
    if (idx >= 0 && idx < lineCount) {
      hits.push({ idx, pos: m.index, end: m.index + m[0].length });
    }
  }
  const out = new Array(lineCount).fill("");
  let matchedCount = 0;
  let lastIdx = -1;
  for (let k = 0; k < hits.length; k++) {
    const h = hits[k];
    if (h.idx <= lastIdx) continue;
    lastIdx = h.idx;
    const sliceEnd = k + 1 < hits.length ? hits[k + 1].pos : fullOut.length;
    const chunkText = fullOut
      .slice(h.end, sliceEnd)
      .replace(/^[\s\r\n:：-]+|[\s\r\n]+$/g, "");
    if (chunkText) {
      out[h.idx] = chunkText;
      matchedCount++;
    }
  }
  return { translations: out, matchedCount };
}

async function fetchGoogleGtxBatch(joined, linesCount, sl, tl) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    "&dt=t" +
    `&q=${encodeURIComponent(joined)}`;
  const data = await fetchJson(url, {}, 4200);
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("gtx batch empty response");
  }
  const fullOut = data[0].map((p) => (Array.isArray(p) && p[0] ? String(p[0]) : "")).join("");
  const detectedLang = typeof data[2] === "string" ? data[2] : "";
  const parsed = parseIndexedBatchText(fullOut, linesCount);
  if (parsed.matchedCount === 0) {
    throw new Error("gtx batch marker alignment failed");
  }
  return {
    translations: parsed.translations,
    detectedLang,
    engine: "google-batch"
  };
}

async function fetchGoogleC5Batch(joined, linesCount, sl, tl) {
  const url =
    "https://clients5.google.com/translate_a/t?client=dict-chrome-ex" +
    `&sl=${encodeURIComponent(sl || "auto")}` +
    `&tl=${encodeURIComponent(tl || "zh-CN")}` +
    `&q=${encodeURIComponent(joined)}`;
  const data = await fetchJson(url, {}, 4200);
  let fullOut = "";
  let detectedLang = "";
  if (Array.isArray(data) && Array.isArray(data[0])) {
    fullOut = data.map((row) => (Array.isArray(row) && row[0] ? String(row[0]) : "")).join("\n");
    detectedLang = typeof data[0][1] === "string" ? data[0][1] : "";
  } else if (Array.isArray(data) && typeof data[0] === "string") {
    fullOut = data.map((s) => String(s || "")).join("\n");
    detectedLang = sl === "auto" ? "" : (sl || "");
  }
  if (!fullOut) {
    throw new Error("c5 batch empty response");
  }
  const parsed = parseIndexedBatchText(fullOut, linesCount);
  if (parsed.matchedCount === 0) {
    throw new Error("c5 batch marker alignment failed");
  }
  return {
    translations: parsed.translations,
    detectedLang,
    engine: "google-c5-batch"
  };
}

async function translateBatchGoogle(lines, sl, tl) {
  if (!lines.length) return null;
  if (lines.length === 1) {
    const single = await translateOneGoogle(lines[0], sl, tl);
    return { translations: [single.text], detectedLang: single.lang || "", engine: `${single.engine}-batch` };
  }
  const joined = lines.map((line, idx) => `[[${idx}]]\n${line}`).join("\n\n");
  return Promise.any([
    fetchGoogleGtxBatch(joined, lines.length, sl, tl),
    fetchGoogleC5Batch(joined, lines.length, sl, tl)
  ]);
}

async function translateBatchViaLlm(lines, sl, tl, llmConfig) {
  if (!llmConfig || !llmConfig.enabled || !llmConfig.apiKey || !llmConfig.baseUrl || !llmConfig.model) {
    return null;
  }
  const base = String(llmConfig.baseUrl).trim().replace(/\/+$/, "");
  const endpoint = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  const targetDesc = tl === "zh-CN" ? "简体中文" : (tl === "zh-TW" ? "繁體中文" : tl);
  const payloadLines = lines.map((t, i) => `${i}: ${t}`).join("\n");
  const body = {
    model: String(llmConfig.model).trim(),
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: `你是资深海外短剧口语本地化翻译专家。请将每行外语台词准确、自然、地道地译为${targetDesc}，保留任何形如 __GLOSS_0__ 的占位符原样不变。严格仅返回 JSON 数组字符串 ["译文0", "译文1", ...]，数组长度必须与输入行数完全一致，不要附加任何解释或 Markdown。`
      },
      {
        role: "user",
        content: `源语言(${sl || "auto"})台词共 ${lines.length} 句：\n${payloadLines}`
      }
    ]
  };
  const data = await fetchJson(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${String(llmConfig.apiKey).trim()}`
      },
      body: JSON.stringify(body)
    },
    20000
  );
  const raw = String(data?.choices?.[0]?.message?.content || "").trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .trim();
  const arrMatch = raw.match(/\[[\s\S]*\]/);
  const parsed = JSON.parse(arrMatch ? arrMatch[0] : raw);
  if (!Array.isArray(parsed) || parsed.length !== lines.length) {
    throw new Error("LLM translation array length mismatch");
  }
  return {
    translations: parsed.map((v, i) => String(v || "").trim() || lines[i]),
    detectedLang: sl === "auto" ? "" : sl,
    engine: `llm:${llmConfig.model}`
  };
}

export async function translateTexts(texts, sl = "auto", tl = "zh-CN", opts = {}) {
  const force = Boolean(opts.force);
  const glossary = prepareGlossary(opts.glossary);
  const llmConfig = opts.llmConfig && opts.llmConfig.enabled ? opts.llmConfig : null;
  const glossSig = glossary.length ? glossary.map((g) => `${g.src}=${g.dst}`).join("|") : "";
  const llmSig = llmConfig ? `llm:${llmConfig.model}` : "";
  const cachePrefix = [tl, glossSig, llmSig].filter(Boolean).join("::");

  const list = Array.isArray(texts) ? texts : [];
  const map = {};
  const missing = [];
  const lockedByOrig = {};

  for (const rawItem of list) {
    const t = String(rawItem || "").trim();
    if (!t) continue;
    const cLang = detectClientLang(t);
    if (isSameLanguage(sl === "auto" ? cLang : sl, tl) && tl !== "zh-TW") {
      map[t] = { text: t, lang: cLang || sl };
      continue;
    }
    const key = `${cachePrefix}::${t}`;
    if (!force && transCache[key] && transCache[key].text && !isSuspiciousTranslation(t, transCache[key].text, tl)) {
      map[t] = transCache[key];
    } else if (!missing.includes(t)) {
      missing.push(t);
      lockedByOrig[t] = lockGlossaryTerms(t, glossary);
    }
  }

  if (!missing.length) {
    return { ok: true, detectedLang: detectClientLang(list[0] || "") || "cached", map, engine: "cache" };
  }

  let detectedLang = "";
  let engine = "google";
  const saveRecord = (orig, rawTr, langVal) => {
    const unlocked = unlockGlossaryTerms(rawTr || orig, lockedByOrig[orig]?.replacements || []);
    const polished = polishTranslatedSubtitle(orig, unlocked, tl);
    if (!rawTr || isSuspiciousTranslation(orig, polished, tl)) {
      return false;
    }
    const row = { text: polished, lang: langVal || detectedLang };
    map[orig] = row;
    transCache[`${cachePrefix}::${orig}`] = row;
    return true;
  };

  if (llmConfig) {
    try {
      const llmInputs = missing.map((orig) => lockedByOrig[orig].masked);
      const llmRes = await translateBatchViaLlm(llmInputs, sl, tl, llmConfig);
      if (llmRes && Array.isArray(llmRes.translations)) {
        detectedLang = llmRes.detectedLang || "";
        engine = llmRes.engine;
        const llmMissing = [];
        missing.forEach((orig, idx) => {
          if (!saveRecord(orig, llmRes.translations[idx], detectedLang)) llmMissing.push(orig);
        });
        saveCache();
        if (!llmMissing.length) {
          return { ok: true, detectedLang: detectedLang || detectClientLang(missing[0]) || "", map, engine };
        }
      }
    } catch (_llmErr) {
      // Fall through cleanly to proxy / Google batch translation.
    }
  }

  const remaining = missing.filter((orig) => !map[orig]);
  const fallbackQueue = [];
  const proxyInputs = remaining.map((orig) => lockedByOrig[orig].masked);
  const proxyRes = await translateBatchViaProxy(proxyInputs, sl, tl);
  if (proxyRes) {
    detectedLang = proxyRes.detectedLang || "";
    engine = proxyRes.engine;
    remaining.forEach((orig, idx) => {
      const trVal = proxyRes.translations && proxyRes.translations[idx];
      if (!saveRecord(orig, trVal, detectedLang)) {
        fallbackQueue.push(orig);
      }
    });
    if (!fallbackQueue.length) {
      saveCache();
      return { ok: true, detectedLang, map, engine };
    }
  } else {
    const chunks = [];
    let curChunk = [];
    let curChars = 0;
    for (const orig of remaining) {
      const masked = lockedByOrig[orig].masked;
      const cost = encodeURIComponent(masked).length + 16;
      if (curChunk.length >= 24 || (curChunk.length > 0 && curChars + cost > 1800)) {
        chunks.push(curChunk);
        curChunk = [];
        curChars = 0;
      }
      curChunk.push(orig);
      curChars += cost;
    }
    if (curChunk.length) chunks.push(curChunk);

    await Promise.all(chunks.map(async (chunkOrigs) => {
      const maskedLines = chunkOrigs.map((o) => lockedByOrig[o].masked);
      try {
        const batchRes = await translateBatchGoogle(maskedLines, sl, tl);
        if (batchRes && Array.isArray(batchRes.translations) && batchRes.translations.length === chunkOrigs.length) {
          if (!detectedLang && batchRes.detectedLang) detectedLang = batchRes.detectedLang;
          engine = batchRes.engine || "google-batch";
          chunkOrigs.forEach((orig, idx) => {
            const trText = batchRes.translations[idx];
            if (!trText || !saveRecord(orig, trText, detectedLang)) {
              fallbackQueue.push(orig);
            }
          });
          return;
        }
      } catch (_batchErr) {}
      fallbackQueue.push(...chunkOrigs);
    }));
  }

  let nextIdx = 0;
  let lastError = "";
  async function worker() {
    while (nextIdx < fallbackQueue.length) {
      const idx = nextIdx++;
      const orig = fallbackQueue[idx];
      const masked = lockedByOrig[orig].masked;
      try {
        const res = await translateOneDirect(masked, sl, tl);
        if (!detectedLang && res.lang) detectedLang = res.lang;
        if (res.engine) engine = res.engine;
        saveRecord(orig, res.text, res.lang || detectedLang);
      } catch (err) {
        lastError = String(err && err.message ? err.message : err);
      }
    }
  }

  if (fallbackQueue.length) {
    const workers = [];
    const poolSize = Math.min(CONCURRENCY, fallbackQueue.length);
    for (let i = 0; i < poolSize; i++) workers.push(worker());
    await Promise.all(workers);
  }

  saveCache();
  const translatedCount = list.filter((x) => {
    const s = String(x || "").trim();
    return s && map[s] && map[s].text;
  }).length;
  if (!translatedCount && lastError) {
    return { ok: false, error: lastError, map, engine };
  }
  return { ok: translatedCount > 0, error: lastError, detectedLang: detectedLang || detectClientLang(missing[0]) || "", map, engine };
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
