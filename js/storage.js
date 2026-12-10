// Namespaced per-drama storage, IndexedDB Whisper cache, JSON collaboration package & HTML visual report.

const FLAGS_PREFIX = "drama_web_flags_v2::";
const APPROVALS_PREFIX = "drama_web_approvals_v2::";
const POS_PREFIX = "drama_web_pos_v2::";
const SUB_STYLE_KEY = "drama_web_sub_style_v1";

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

export function loadSubStyle() {
  try {
    const raw = JSON.parse(localStorage.getItem(SUB_STYLE_KEY) || "null");
    return {
      fontSize: (raw && Number(raw.fontSize)) || 18,
      bottomOffset: (raw && Number(raw.bottomOffset)) || 54
    };
  } catch (_e) {
    return { fontSize: 18, bottomOffset: 54 };
  }
}

export function saveSubStyle(style) {
  try {
    localStorage.setItem(SUB_STYLE_KEY, JSON.stringify(style));
  } catch (_e) {}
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
  return `${file.name}|${file.size}|${file.lastModified}|${asrLang || "auto"}|${modelId || "default"}`;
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
        return (
          `<div class="card${a.resolved ? " resolved" : ""}">` +
          `<div class="meta"><b>${escHtml(a.segmentId)}</b> · <span>${fmtClock(a.timeSec)}</span>` +
          ` <span class="tag">${escHtml(a.category)}</span>` +
          ` <span class="st">${a.resolved ? "✓ 已解决" : "待修改"}</span></div>` +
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
