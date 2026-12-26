// Namespaced per-drama storage, IndexedDB Whisper cache, JSON collaboration package & HTML visual report.

const FLAGS_PREFIX = "drama_web_flags_v2::";
const APPROVALS_PREFIX = "drama_web_approvals_v2::";
const TRIMS_PREFIX = "drama_web_trims_v1::";
const REVIEWS_PREFIX = "drama_web_reviews_v1::";
const SCRIPT_EDITS_PREFIX = "drama_web_script_edits_v1::";
const GLOSSARY_PREFIX = "drama_web_glossary_v1::";
const POS_PREFIX = "drama_web_pos_v2::";
const SUB_STYLE_KEY = "drama_web_sub_style_v1";
const PREFS_KEY = "drama_web_prefs_v1";
const LLM_CFG_KEY = "drama_web_llm_translate_v1";
const ASR_CFG_KEY = "drama_web_asr_cfg_v1";
const CUSTOM_PRESET_KEY = "drama_web_custom_preset_v1";

export const DEFAULT_PREFS = {
  theme: "midnight",
  accent: "",
  subFontSize: 18,
  subBottomOffset: 26,
  subColor: "#ffffff",
  subBgOpacity: 0.84,
  subFontFamily: "system",
  subStroke: 1,
  subOrder: "zh-top",
  subDragOffsetX: 0,
  subDragOffsetY: 0,
  rightPaneWidth: 390,
  reviewerName: "",
  customChips: ["人物穿帮", "嘴型不对", "配音异常", "眼神看镜头", "画面畸变"],
  autoPauseOnApproval: true,
  showOsd: true,
  autoScrollSubtitles: true,
  workspacePreset: "custom",
  safeAreaGuide: false,
  vocalBoost: false,
  volume: 1,
  muted: false
};

const DB_NAME = "drama_review_asr_db";
const DB_VERSION = 1;
const STORE_NAME = "transcripts";

export function dramaKey(prefix, dramaName) {
  return `${prefix}${encodeURIComponent(String(dramaName || "__default__").trim() || "__default__")}`;
}

export function loadProjectFlags(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(FLAGS_PREFIX, dramaName)) || "{}");
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  } catch (_e) {
    return {};
  }
}

export function saveProjectFlags(dramaName, flags) {
  try {
    localStorage.setItem(dramaKey(FLAGS_PREFIX, dramaName), JSON.stringify(flags || {}));
  } catch (_e) {}
}

export function loadProjectApprovals(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(APPROVALS_PREFIX, dramaName)) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch (_e) {
    return [];
  }
}

export function saveProjectApprovals(dramaName, list) {
  const key = dramaKey(APPROVALS_PREFIX, dramaName);
  const arr = Array.isArray(list) ? list : [];
  try {
    localStorage.setItem(key, JSON.stringify(arr));
    return { ok: true, strippedThumbs: 0 };
  } catch (_err) {
    // QuotaExceededError fallback: strip oldest thumbnails while preserving all text annotations.
    const cloned = arr.map((x) => ({ ...x }));
    let stripped = 0;
    for (let i = 0; i < cloned.length; i++) {
      if (cloned[i].thumb) {
        delete cloned[i].thumb;
        stripped++;
        try {
          localStorage.setItem(key, JSON.stringify(cloned));
          return { ok: true, strippedThumbs: stripped };
        } catch (_e2) {}
      }
    }
    return { ok: false, strippedThumbs: stripped };
  }
}

export function loadProjectPosition(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(POS_PREFIX, dramaName)) || "null");
    if (raw && typeof raw.ep === "number" && typeof raw.seg === "number") {
      return raw;
    }
  } catch (_e) {}
  return null;
}

export function loadProjectTrims(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(TRIMS_PREFIX, dramaName)) || "{}");
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  } catch (_e) {
    return {};
  }
}

export function saveProjectTrims(dramaName, trims) {
  try {
    localStorage.setItem(dramaKey(TRIMS_PREFIX, dramaName), JSON.stringify(trims || {}));
  } catch (_e) {}
}

export function loadProjectReviews(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(REVIEWS_PREFIX, dramaName)) || "{}");
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  } catch (_e) {
    return {};
  }
}

export function saveProjectReviews(dramaName, reviews) {
  try {
    localStorage.setItem(dramaKey(REVIEWS_PREFIX, dramaName), JSON.stringify(reviews || {}));
  } catch (_e) {}
}

export function loadProjectScriptEdits(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(SCRIPT_EDITS_PREFIX, dramaName)) || "{}");
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  } catch (_e) {
    return {};
  }
}

export function saveProjectScriptEdits(dramaName, edits) {
  try {
    localStorage.setItem(dramaKey(SCRIPT_EDITS_PREFIX, dramaName), JSON.stringify(edits || {}));
  } catch (_e) {}
}

export function loadProjectGlossary(dramaName) {
  try {
    const raw = JSON.parse(localStorage.getItem(dramaKey(GLOSSARY_PREFIX, dramaName)) || "[]");
    return Array.isArray(raw)
      ? raw.filter((r) => r && String(r.src || "").trim() && String(r.dst || "").trim())
      : [];
  } catch (_e) {
    return [];
  }
}

export function saveProjectGlossary(dramaName, entries) {
  try {
    const clean = Array.isArray(entries)
      ? entries
          .filter((r) => r && String(r.src || "").trim() && String(r.dst || "").trim())
          .map((r) => ({ src: String(r.src).trim(), dst: String(r.dst).trim() }))
      : [];
    localStorage.setItem(dramaKey(GLOSSARY_PREFIX, dramaName), JSON.stringify(clean));
  } catch (_e) {}
}

export function parseGlossaryText(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith("#")) continue;
    const m = clean.match(/^(.+?)\s*(?:->|=>|=|：|:|\t)\s*(.+)$/);
    if (m && m[1].trim() && m[2].trim()) {
      out.push({ src: m[1].trim(), dst: m[2].trim() });
    }
  }
  return out;
}

export function formatGlossaryText(entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((r) => r && r.src && r.dst)
    .map((r) => `${r.src}=${r.dst}`)
    .join("\n");
}

export function loadLlmTranslateConfig() {
  const def = { enabled: false, baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", apiKey: "" };
  try {
    const raw = JSON.parse(localStorage.getItem(LLM_CFG_KEY) || "null");
    if (raw && typeof raw === "object") {
      return { ...def, ...raw, enabled: Boolean(raw.enabled) };
    }
  } catch (_e) {}
  return def;
}

export function saveLlmTranslateConfig(cfg) {
  try {
    const prev = loadLlmTranslateConfig();
    localStorage.setItem(LLM_CFG_KEY, JSON.stringify({ ...prev, ...(cfg || {}) }));
  } catch (_e) {}
}

export function loadAsrEngineConfig() {
  const def = { engine: "auto", fastMode: true };
  try {
    const raw = JSON.parse(localStorage.getItem(ASR_CFG_KEY) || "null");
    if (raw && typeof raw === "object") {
      const engine = ["auto", "local", "browser"].includes(raw.engine) ? raw.engine : "auto";
      return { engine, fastMode: raw.fastMode !== false };
    }
  } catch (_e) {}
  return def;
}

export function saveAsrEngineConfig(cfg) {
  try {
    const prev = loadAsrEngineConfig();
    localStorage.setItem(ASR_CFG_KEY, JSON.stringify({ ...prev, ...(cfg || {}) }));
  } catch (_e) {}
}

export function exportFullSiteBackup() {
  const keys = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith("drama_web_")) continue;
      let val = localStorage.getItem(k);
      if (k === LLM_CFG_KEY && typeof val === "string") {
        try {
          const parsed = JSON.parse(val);
          if (parsed && typeof parsed === "object") {
            parsed.apiKey = "";
            val = JSON.stringify(parsed);
          }
        } catch (_e) {}
      }
      keys[k] = val;
    }
  } catch (_e) {}
  return {
    schema: "drama-review-site-backup-v1",
    exportedAt: new Date().toISOString(),
    origin: typeof location !== "undefined" ? location.origin : "",
    keyCount: Object.keys(keys).length,
    keys
  };
}

export function importFullSiteBackup(rawObj) {
  if (!rawObj || typeof rawObj !== "object" || rawObj.schema !== "drama-review-site-backup-v1") {
    throw new Error("无效的全站搬家备份文件（缺少 drama-review-site-backup-v1 标识）");
  }
  const srcKeys = rawObj.keys;
  if (!srcKeys || typeof srcKeys !== "object" || Array.isArray(srcKeys)) {
    throw new Error("备份文件缺少有效 keys 数据");
  }
  let restoredKeysCount = 0;
  Object.keys(srcKeys).forEach((k) => {
    if (!k.startsWith("drama_web_")) return;
    const val = srcKeys[k];
    if (typeof val !== "string") return;
    localStorage.setItem(k, val);
    restoredKeysCount++;
  });
  return { ok: true, restoredKeysCount };
}

export function saveProjectPosition(dramaName, ep, seg) {
  try {
    localStorage.setItem(dramaKey(POS_PREFIX, dramaName), JSON.stringify({ ep, seg }));
  } catch (_e) {}
}

export function clearProjectNotes(dramaName) {
  try {
    localStorage.removeItem(dramaKey(FLAGS_PREFIX, dramaName));
    localStorage.removeItem(dramaKey(APPROVALS_PREFIX, dramaName));
  } catch (_e) {}
}

export function loadPrefs() {
  const out = { ...DEFAULT_PREFS, customChips: [...DEFAULT_PREFS.customChips] };
  try {
    const legacy = JSON.parse(localStorage.getItem(SUB_STYLE_KEY) || "null");
    if (legacy && typeof legacy === "object") {
      if (Number(legacy.fontSize)) out.subFontSize = Number(legacy.fontSize);
      if (Number(legacy.bottomOffset)) out.subBottomOffset = Number(legacy.bottomOffset);
    }
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (raw && typeof raw === "object") {
      if (typeof raw.theme === "string") out.theme = raw.theme;
      if (typeof raw.accent === "string") out.accent = raw.accent;
      if (Number(raw.subFontSize)) out.subFontSize = Number(raw.subFontSize);
      if (Number.isFinite(Number(raw.subBottomOffset))) out.subBottomOffset = Number(raw.subBottomOffset);
      if (typeof raw.subColor === "string" && raw.subColor) out.subColor = raw.subColor;
      if (Number.isFinite(Number(raw.subBgOpacity))) out.subBgOpacity = Number(raw.subBgOpacity);
      if (Number(raw.rightPaneWidth)) out.rightPaneWidth = Number(raw.rightPaneWidth);
      if (typeof raw.reviewerName === "string") out.reviewerName = raw.reviewerName;
      if (Array.isArray(raw.customChips) && raw.customChips.length) {
        out.customChips = raw.customChips.map((x) => String(x).trim()).filter(Boolean);
      }
      if (typeof raw.autoPauseOnApproval === "boolean") out.autoPauseOnApproval = raw.autoPauseOnApproval;
      if (typeof raw.showOsd === "boolean") out.showOsd = raw.showOsd;
      if (typeof raw.autoScrollSubtitles === "boolean") out.autoScrollSubtitles = raw.autoScrollSubtitles;
    }
  } catch (_e) {}
  return out;
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (_e) {}
}

export function loadSubStyle() {
  const p = loadPrefs();
  return { fontSize: p.subFontSize, bottomOffset: p.subBottomOffset };
}

export function saveSubStyle(style) {
  const p = loadPrefs();
  if (Number(style && style.fontSize)) p.subFontSize = Number(style.fontSize);
  if (Number.isFinite(Number(style && style.bottomOffset))) p.subBottomOffset = Number(style.bottomOffset);
  savePrefs(p);
}

// ===== IndexedDB Persistent Whisper Cache =====
function openAsrDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open error"));
  });
}

export function buildTranscriptCacheKey(file, asrLang, modelId) {
  if (!file) return "";
  const langTag = (!asrLang || asrLang === "auto") ? "auto_v2" : asrLang;
  return `${file.name}|${file.size}|${file.lastModified}|${langTag}|${modelId || "default"}`;
}

export async function idbGetTranscript(key) {
  if (!key) return null;
  try {
    const db = await openAsrDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_e) {
    return null;
  }
}

export async function idbPutTranscript(key, record) {
  if (!key || !record) return;
  try {
    const db = await openAsrDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        key,
        items: record.items || [],
        elapsed: record.elapsed || 0,
        device: record.device || "",
        lang: record.lang || "",
        updatedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (_e) {}
}

export async function idbClearTranscripts() {
  try {
    const db = await openAsrDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    return true;
  } catch (_e) {
    return false;
  }
}

// ===== Collaboration JSON & Visual HTML Report =====
export function buildCollabJson({ dramaName, flags, approvals }) {
  return JSON.stringify(
    {
      schema: "drama-review-collab-v1",
      dramaName: dramaName || "短剧项目",
      exportedAt: new Date().toISOString(),
      flags: flags || {},
      approvals: Array.isArray(approvals) ? approvals : []
    },
    null,
    2
  );
}

export function parseCollabJson(rawText) {
  const parsed = JSON.parse(String(rawText || "{}"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error("无效的协作包 JSON 格式");
  }
  const flagsObj = (parsed.flags && typeof parsed.flags === "object" && !Array.isArray(parsed.flags))
    ? parsed.flags
    : {};
  const approvalsArr = Array.isArray(parsed.approvals) ? parsed.approvals : [];
  if (!Object.keys(flagsObj).length && !approvalsArr.length && parsed.schema !== "drama-review-collab-v1") {
    throw new Error("未检测到有效的重生备注或审批批注字段");
  }
  return {
    dramaName: String(parsed.dramaName || ""),
    flags: flagsObj,
    approvals: approvalsArr
  };
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtClock(sec) {
  const s = Math.max(0, Number(sec || 0));
  const m = Math.floor(s / 60);
  const rem = (s - m * 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${rem}`;
}

export function buildHtmlApprovalReport({ dramaName, flags, approvals }) {
  const list = Array.isArray(approvals) ? approvals : [];
  const flagKeys = Object.keys(flags || {}).sort();
  const byEp = {};
  list.forEach((a) => {
    const k = a.epCode || "未分集";
    if (!byEp[k]) byEp[k] = [];
    byEp[k].push(a);
  });
  const epBlocks = Object.keys(byEp)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((epk) => {
      const cards = byEp[epk].map((a) => {
        const imgHtml = a.thumb
          ? `<img class="thumb" src="${a.thumb}" alt="帧截图">`
          : "";
        const authorHtml = a.author
          ? ` <span class="author">审片人：${escHtml(a.author)}</span>`
          : "";
        return (
          `<div class="card${a.resolved ? " resolved" : ""}">` +
          `<div class="meta"><b>${escHtml(a.segmentId)}</b> · <span>${fmtClock(a.timeSec)}</span>` +
          ` <span class="tag">${escHtml(a.category)}</span>` +
          ` <span class="st">${a.resolved ? "✓ 已解决" : "待修改"}</span>${authorHtml}</div>` +
          `<div class="txt">${escHtml(a.comment)}</div>${imgHtml}</div>`
        );
      }).join("");
      return `<h2>${escHtml(epk)} (${byEp[epk].length} 条)</h2><div class="grid">${cards}</div>`;
    }).join("");

  const regenHtml = flagKeys.length
    ? `<h2>🔄 重生清单 (${flagKeys.length} 场)</h2><ul>` +
      flagKeys.map((k) => `<li><b>${escHtml(k)}</b>: ${escHtml(flags[k].note || "需重跑")}</li>`).join("") +
      `</ul>`
    : "";

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">
<title>${escHtml(dramaName || "短剧")} · 图文审片报告</title>
<style>
body{margin:0;padding:24px;background:#0f1117;color:#eef1f7;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;line-height:1.55}
h1{font-size:20px;margin:0 0 6px} .sub{color:#8b95a7;font-size:13px;margin-bottom:20px}
h2{font-size:16px;color:#93c5fd;margin:22px 0 10px;border-bottom:1px solid #2a3040;padding-bottom:5px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.card{background:#171a23;border:1px solid #2a3040;border-radius:8px;padding:12px}
.card.resolved{opacity:.65}
.meta{font-size:12px;color:#cbd5e1;margin-bottom:6px}
.tag{background:rgba(245,158,11,.15);color:#fbbf24;padding:1px 7px;border-radius:999px;font-size:11px}
.st{color:#2ecc71;font-size:11px;margin-left:4px}
.txt{font-size:13.5px;margin-bottom:8px}
.thumb{width:100%;border-radius:6px;border:1px solid #2a3040;display:block}
ul{padding-left:20px} li{margin-bottom:5px;font-size:13px}
</style></head><body>
<h1>📋 ${escHtml(dramaName || "短剧项目")} · 图文审片报告</h1>
<div class="sub">生成时间：${new Date().toLocaleString()} · 审批批注 ${list.length} 条 · 重生标记 ${flagKeys.length} 场</div>
${epBlocks || "<p>暂无逐秒审批批注。</p>"}
${regenHtml}
</body></html>`;
}

export function loadCustomWorkspacePreset() {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_PRESET_KEY) || "null");
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : null;
  } catch (_e) {
    return null;
  }
}

export function saveCustomWorkspacePreset(cfg) {
  try {
    localStorage.setItem(CUSTOM_PRESET_KEY, JSON.stringify(cfg || {}));
  } catch (_e) {}
}
