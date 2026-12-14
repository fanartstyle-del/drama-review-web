import { extractMono16kAudio } from "./audio-extractor.js?v=8.6";
import { detectClientLang, isSuspiciousTranslation, translateOne, translateTexts } from "./translator.js?v=8.6";
import { createUxStudio } from "./ux-studio.js?v=8.3";
import { isBattleUnlocked, markBattleUnlocked, verifyBattlePass } from "./battle-auth.js?v=8.3";
import {
  JY_BRIDGE_START_CMD,
  buildOfflineBatchExportBundle,
  buildOfflineExportBundle,
  captureSubtitleCalibrationSnapshot,
  checkJianyingBridge,
  clearLocalJianyingDraftDir,
  controlBatchExportJob,
  ensureLocalDirWritePermission,
  exportBatchLocalDirect,
  exportBatchViaJianyingBridge,
  exportEpisodeLocalDirect,
  exportViaJianyingBridge,
  getBatchExportStatus,
  getBatchExportTimelines,
  getClientOs,
  getDefaultBridgeStartCmd,
  getExportProgress,
  getSavedLocalDirHandle,
  isWindowsClient,
  listJianyingBackups,
  listLocalJianyingBackups,
  loadBatchRenderSettings,
  loadCustomBridgeUrl,
  loadCustomDraftRoot,
  loadJianyingSettings,
  measureFileDurationSec,
  measureVideoMetadata,
  pickDirectoryViaBridge,
  pickLocalJianyingDraftDir,
  probeBatchExportUi,
  reopenJianyingViaBridge,
  requestBatchExportPermissions,
  restoreJianyingBackup,
  restoreLocalJianyingBackup,
  restoreLocalJianyingDraftDir,
  saveBatchRenderSettings,
  saveCustomBridgeUrl,
  saveCustomDraftRoot,
  saveJianyingSettings,
  saveSubtitleCalibration,
  scanLocalJianyingDraftDir,
  shouldAutoProbeLocalBridge,
  startBatchExportJob,
  supportsLocalDirPicker,
  testSubtitleCalibration,
  transcribePcmViaLocalBridge,
  transcribeViaLocalBridge,
  wasBridgeSeenBefore
} from "./jianying-bridge.js?v=8.3";
import {
  checkFileExistsInDirHandle,
  extractLocalDraftEpisodeClips,
  getSavedExternalMediaDirHandle,
  indexDirectoryMediaFiles,
  pickPreferredVideoMime,
  preflightLocalDraftTimelines,
  renderEpisodeToVideoBlob,
  saveExternalMediaDirHandle,
  supportsBrowserDirExport,
  triggerBrowserBlobDownload,
  writeBlobToDirHandle
} from "./browser-batch-exporter.js?v=8.3";
import {
  parseFileEntries,
  readEntriesFromDataTransfer,
  readEntriesFromDirectoryHandle,
  readEntriesFromFileList,
  readHandlesFromDataTransfer,
  resolveDroppedDramas,
  snapshotDataTransfer
} from "./folder-parser.js?v=8.3";
import {
  checkDramaPermission,
  getActiveDramaId,
  libDeleteDrama,
  libListDramas,
  libRenameDrama,
  libSaveDrama,
  libTouchDrama,
  requestDramaEntries,
  setActiveDramaId
} from "./library.js?v=8.3";
import { createShortcutController, formatBinding } from "./shortcuts.js?v=8.3";
import {
  DEFAULT_PREFS,
  buildCollabJson,
  buildHtmlApprovalReport,
  buildTranscriptCacheKey,
  clearProjectNotes,
  exportFullSiteBackup,
  formatGlossaryText,
  idbClearTranscripts,
  idbGetTranscript,
  idbPutTranscript,
  importFullSiteBackup,
  loadAsrEngineConfig,
  loadCustomWorkspacePreset,
  loadLlmTranslateConfig,
  loadPrefs,
  loadProjectApprovals,
  loadProjectFlags,
  loadProjectGlossary,
  loadProjectPosition,
  loadProjectReviews,
  loadProjectScriptEdits,
  loadProjectTrims,
  parseCollabJson,
  parseGlossaryText,
  saveAsrEngineConfig,
  saveCustomWorkspacePreset,
  saveLlmTranslateConfig,
  savePrefs,
  saveProjectApprovals,
  saveProjectFlags,
  saveProjectGlossary,
  saveProjectPosition,
  saveProjectReviews,
  saveProjectScriptEdits,
  saveProjectTrims
} from "./storage.js?v=8.6";

const KEYS = {
  subSource: "drama_web_sub_source_v1",
  subMode: "drama_web_sub_mode_v1",
  targetLang: "drama_web_target_lang_v1",
  asrLang: "drama_web_asr_lang_v1",
  model: "drama_web_whisper_model_v1",
  mirror: "drama_web_use_mirror_v1",
  noteMode: "drama_web_note_mode_v1"
};

let DATA = [];
let currentDramaName = "__default__";
let currentDramaId = "";
let libraryItems = [];
let curEpIdx = 0;
let curSegIdx = 0;
let selectedVersions = {};
let activeObjectUrls = [];
let activeVttUrl = "";
let liveCache = {};
let liveTaskSeq = 1;
const liveTaskTokens = {};
let lastActiveCueKey = "";
let lastRenderedDlgSegKey = "";
let manualScrollPauseUntil = 0;
let flags = loadProjectFlags(currentDramaName);
let approvals = loadProjectApprovals(currentDramaName);
let trims = loadProjectTrims(currentDramaName);
let reviews = loadProjectReviews(currentDramaName);
let scriptEdits = loadProjectScriptEdits(currentDramaName);
let glossaryEntries = loadProjectGlossary(currentDramaName);
let llmTranslateCfg = loadLlmTranslateConfig();
let asrEngineCfg = loadAsrEngineConfig();
let jyHealthData = null;
let jyLocalDirData = null;
let uxStudio = null;
let pendingAnnotatedThumb = "";
const undoStack = [];
const redoStack = [];
const MAX_UNDO_STEPS = 30;
const localPrefetchInFlight = new Set();
const dramaUsePcmDirect = new Set();
const AUTO_FULL_DRAMA_TRANS_KEY = "drama_web_auto_full_trans_v1";
let epPretransJob = null;
let fullDramaTransJob = null;
let fullDramaSessionSeq = 0;
let fullDramaStartTimer = null;
let fullDramaUiRefreshTimer = null;
let lastJyBatchRefreshMs = 0;
let epFilterMode = "all";
let editingCueKey = null;
let abCompareActive = false;
let abAudioTrack = "A";
let prefs = loadPrefs();
let noteMode = "regen";
try {
  const nm = localStorage.getItem(KEYS.noteMode);
  if (nm === "regen" || nm === "approval") noteMode = nm;
} catch (_e) {}

const player = document.getElementById("player");
const videoWrapEl = document.querySelector(".video-wrap");
const osdToastEl = document.getElementById("osd-toast");
const epListEl = document.getElementById("ep-list");
const segListEl = document.getElementById("seg-list");
const emptyState = document.getElementById("empty-state");
const subOverlay = document.getElementById("subtitle-overlay");
const subCard = document.getElementById("sub-card");
const versionBar = document.getElementById("version-bar");
const subSourceSel = document.getElementById("sub-source");
const subModeSel = document.getElementById("sub-mode");
const targetLangSel = document.getElementById("target-lang");
const asrLangSel = document.getElementById("asr-lang");
const btnPretranslateEpEl = document.getElementById("btn-pretranslate-ep");
const fullDramaTransPillEl = document.getElementById("full-drama-trans-pill");
const chkAutoFullDramaTransEl = document.getElementById("chk-auto-full-drama-trans");

function isAutoFullDramaTransEnabled() {
  try {
    return localStorage.getItem(AUTO_FULL_DRAMA_TRANS_KEY) !== "0";
  } catch (_e) {
    return true;
  }
}

function setAutoFullDramaTransEnabled(enabled) {
  try {
    localStorage.setItem(AUTO_FULL_DRAMA_TRANS_KEY, enabled ? "1" : "0");
  } catch (_e) {}
  if (chkAutoFullDramaTransEl) chkAutoFullDramaTransEl.checked = Boolean(enabled);
}
const modelSel = document.getElementById("whisper-model");
const mirrorEl = document.getElementById("use-mirror");
const speedSel = document.getElementById("speed-sel");
const whisperStatusEl = document.getElementById("whisper-status");
const transStatusEl = document.getElementById("trans-status-text");
const dlgBoxEl = document.getElementById("cur-dialogues");
const chkAutoScrollSubEl = document.getElementById("chk-auto-scroll-sub");
const btnJumpActiveCueEl = document.getElementById("btn-jump-active-cue");
const btnAlignScriptAsrEl = document.getElementById("btn-align-script-asr");
const asrEngineSel = document.getElementById("asr-engine-sel");
const asrFastModeEl = document.getElementById("asr-fast-mode");
const asrLocalHintEl = document.getElementById("asr-local-hint");
const glossaryTextareaEl = document.getElementById("glossary-textarea");
const llmEnableChkEl = document.getElementById("llm-enable-chk");
const llmBaseUrlEl = document.getElementById("llm-base-url");
const llmModelEl = document.getElementById("llm-model");
const llmApiKeyEl = document.getElementById("llm-api-key");
const progressWrap = document.getElementById("model-progress-wrap");
const progressBar = document.getElementById("model-progress-bar");
const progressText = document.getElementById("model-progress-text");
const btnFlag = document.getElementById("btn-flag");
const flagNoteEl = document.getElementById("flag-note");

try {
  const sSrc = localStorage.getItem(KEYS.subSource);
  if (sSrc && Array.from(subSourceSel.options).some((o) => o.value === sSrc)) subSourceSel.value = sSrc;
  const sMode = localStorage.getItem(KEYS.subMode);
  if (sMode && Array.from(subModeSel.options).some((o) => o.value === sMode)) subModeSel.value = sMode;
  const sTl = localStorage.getItem(KEYS.targetLang);
  if (sTl && Array.from(targetLangSel.options).some((o) => o.value === sTl)) targetLangSel.value = sTl;
  const sAsr = localStorage.getItem(KEYS.asrLang);
  if (sAsr && Array.from(asrLangSel.options).some((o) => o.value === sAsr)) asrLangSel.value = sAsr;
  const sMod = localStorage.getItem(KEYS.model);
  if (sMod && Array.from(modelSel.options).some((o) => o.value === sMod)) modelSel.value = sMod;
  const sMir = localStorage.getItem(KEYS.mirror);
  if (sMir === "1" || sMir === "0") mirrorEl.checked = sMir === "1";
} catch (_e) {}

// ===== Whisper Worker Pool =====
let worker = null;
let workerSeq = 1;
let workerReadyInfo = null;
const workerPending = new Map();
const workerTaskQueue = [];
let workerQueueBusy = false;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./whisper-worker.js?v=8.6", import.meta.url), { type: "module" });
  worker.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === "progress") {
      progressWrap.hidden = false;
      const pct = typeof msg.progress === "number" ? Math.min(100, Math.max(0, Math.round(msg.progress))) : null;
      if (pct !== null) progressBar.style.width = `${pct}%`;
      const fname = msg.file ? msg.file.split("/").pop() : "模型文件";
      progressText.textContent = pct !== null
        ? `首次加载浏览器 Whisper 缓存（${fname}）：${pct}%`
        : `加载中：${fname}`;
      whisperStatusEl.textContent = pct !== null ? `⏳ 加载模型 ${pct}%` : "⏳ 加载模型中...";
      whisperStatusEl.className = "pill warn";
      return;
    }
    if (msg.type === "ready") {
      progressWrap.hidden = true;
      workerReadyInfo = { modelId: msg.modelId, device: msg.device };
      const devLabel = msg.device === "webgpu" ? "WebGPU 加速" : "WASM";
      whisperStatusEl.textContent = `🟢 Whisper 就绪 (${devLabel})`;
      whisperStatusEl.className = "pill ok";
      const initCb = workerPending.get("__init__");
      if (initCb) {
        workerPending.delete("__init__");
        initCb.resolve(workerReadyInfo);
      }
      return;
    }
    if (msg.type === "result" || msg.type === "error") {
      const cb = workerPending.get(msg.reqId || "__init__");
      if (cb) {
        workerPending.delete(msg.reqId || "__init__");
        if (msg.type === "error") cb.reject(new Error(msg.error || "Whisper error"));
        else cb.resolve(msg);
      }
    }
  });
  worker.addEventListener("error", (err) => {
    whisperStatusEl.textContent = "🔴 Whisper Worker 异常（下次重试将自动重建）";
    whisperStatusEl.className = "pill warn";
    for (const cb of workerPending.values()) {
      cb.reject(new Error(err.message || "Worker error"));
    }
    workerPending.clear();
    try { worker.terminate(); } catch (_e) {}
    worker = null;
    workerReadyInfo = null;
  });
  return worker;
}

function initWhisperModel() {
  const w = getWorker();
  const modelId = modelSel.value;
  const useMirror = mirrorEl.checked;
  progressWrap.hidden = false;
  progressBar.style.width = "5%";
  progressText.textContent = `正在初始化 ${modelId.split("/").pop()}...`;
  whisperStatusEl.textContent = "⏳ 初始化 Whisper...";
  whisperStatusEl.className = "pill warn";
  return new Promise((resolve, reject) => {
    workerPending.set("__init__", { resolve, reject });
    w.postMessage({ type: "init", reqId: "__init__", modelId, useMirror, preferDevice: "auto" });
  });
}

async function drainWorkerTaskQueue() {
  if (workerQueueBusy) return;
  workerQueueBusy = true;
  try {
    while (workerTaskQueue.length) {
      const job = workerTaskQueue.shift();
      if (job.isStaleFn && job.isStaleFn()) {
        job.resolve({ skippedStale: true, items: [], elapsed: 0, device: "" });
        continue;
      }
      try {
        const w = getWorker();
        const reqId = `w_${workerSeq++}_${Date.now()}`;
        const res = await new Promise((resolve, reject) => {
          workerPending.set(reqId, { resolve, reject });
          w.postMessage(
            {
              type: "transcribe",
              reqId,
              audio: job.audio,
              duration: job.duration,
              language: job.language,
              hintLang: job.hintLang,
              fastHint: Boolean(job.fastHint),
              modelId: modelSel.value,
              useMirror: typeof job.overrideMirror === "boolean" ? job.overrideMirror : mirrorEl.checked
            },
            [job.audio.buffer]
          );
        });
        job.resolve(res);
      } catch (err) {
        job.reject(err);
      }
    }
  } finally {
    workerQueueBusy = false;
  }
}

function enqueueTranscribe(
  audio,
  duration,
  language,
  isStaleFn = null,
  overrideMirror = null,
  hintLang = "",
  { priority = false, fastHint = false } = {}
) {
  if (isStaleFn && isStaleFn()) {
    return Promise.resolve({ skippedStale: true, items: [], elapsed: 0, device: "" });
  }
  return new Promise((resolve, reject) => {
    const item = { audio, duration, language, isStaleFn, overrideMirror, hintLang, fastHint, resolve, reject };
    if (priority) workerTaskQueue.unshift(item);
    else workerTaskQueue.push(item);
    drainWorkerTaskQueue();
  });
}

const audioPrefetchMap = new Map();

function getAudioPrefetchKey(v) {
  const f = v && v.file;
  if (!f) return "";
  return `${v.src || f.name}|${f.size || 0}|${f.lastModified || 0}`;
}

async function getOrExtractMonoAudio(file, cacheKey = "") {
  if (cacheKey && audioPrefetchMap.has(cacheKey)) {
    const hit = audioPrefetchMap.get(cacheKey);
    audioPrefetchMap.delete(cacheKey);
    try {
      const res = await hit;
      if (res && (!res.audio || res.audio.buffer.byteLength > 0)) {
        return res;
      }
    } catch (_e) {}
  }
  return await extractMono16kAudio(file);
}

function preExtractAudioForSeg(seg) {
  if (!seg || !seg.available) return;
  const v = getActiveVersion(seg);
  if (!v || !v.file) return;
  const liveK = getLiveKey(seg);
  const existing = liveK ? liveCache[liveK] : null;
  if (existing && (existing.status === "done" || existing.status === "loading")) return;
  const pk = getAudioPrefetchKey(v);
  if (!pk || audioPrefetchMap.has(pk)) return;
  while (audioPrefetchMap.size >= 2) {
    const oldestKey = audioPrefetchMap.keys().next().value;
    audioPrefetchMap.delete(oldestKey);
  }
  const p = extractMono16kAudio(v.file).catch((err) => {
    audioPrefetchMap.delete(pk);
    throw err;
  });
  audioPrefetchMap.set(pk, p);
}

const ASR_HALLUCINATION_RE = /^(?:[\s\-–—•·*]*(?:\[[^\]]{1,90}\]|\([^)]{1,90}\)|（[^）]{1,90}）|\*[^*]{1,60}\*)[\s.!?,。！？]*|[\s\-–—•·*]*(?:speaking\s+in\s+(?:a\s+)?foreign\s+language|(?:foreign|unknown)\s+language|speaks?\s+(?:in\s+)?(?:a\s+)?(?:foreign\s+language|spanish|french|portuguese|german|italian|russian|japanese|korean|chinese|mandarin|arabic)|inaudible|unintelligible|indistinct\s+chatter|(?:用)?外语发言|说外语)[\s.!?,。！？]*)$/i;

function isHallucinatedAsrText(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  if (ASR_HALLUCINATION_RE.test(t)) return true;
  if (/speaking\s+in\s+(?:a\s+)?foreign\s+language|用外语发言/i.test(t)) return true;
  return false;
}

function hasPoisonedHallucinationItems(items) {
  if (!Array.isArray(items) || !items.length) return false;
  return items.every((it) => isHallucinatedAsrText(it && it.text));
}

function inferDramaHintLang(seg) {
  const scriptLines = [];
  if (seg && Array.isArray(seg.dialogues)) {
    for (const d of seg.dialogues) {
      if (d && d.es && String(d.es).trim().length >= 4) scriptLines.push(String(d.es).trim());
    }
  }
  if (scriptLines.length < 24 && Array.isArray(DATA)) {
    outer: for (const ep of DATA) {
      for (const s of (ep && ep.segments) || []) {
        for (const d of (s && s.dialogues) || []) {
          if (d && d.es && String(d.es).trim().length >= 4) {
            scriptLines.push(String(d.es).trim());
            if (scriptLines.length >= 24) break outer;
          }
        }
      }
    }
  }

  const votes = {};
  let foreignSamples = 0;
  for (const line of scriptLines) {
    const guess = detectClientLang(line);
    if (!guess || guess === "zh") continue;
    foreignSamples++;
    votes[guess] = (votes[guess] || 0) + 1;
  }
  const strongLangs = ["es", "fr", "pt", "ja", "ko", "ru", "th", "ar"];
  let bestStrong = "";
  let bestStrongCnt = 0;
  for (const code of strongLangs) {
    const cnt = votes[code] || 0;
    if (cnt > bestStrongCnt) {
      bestStrongCnt = cnt;
      bestStrong = code;
    }
  }
  if (bestStrong && bestStrongCnt >= 2 && bestStrongCnt / Math.max(1, foreignSamples) >= 0.2) {
    return { lang: bestStrong, confident: bestStrongCnt >= 3 };
  }
  if (!bestStrongCnt && (votes.en || 0) >= 3) {
    return { lang: "en", confident: (votes.en || 0) >= 5 };
  }

  const cacheVotes = {};
  for (const k of Object.keys(liveCache)) {
    const e = liveCache[k];
    if (!e || e.status !== "done" || !e.lang || !Array.isArray(e.items) || !e.items.length) continue;
    if (hasPoisonedHallucinationItems(e.items)) continue;
    cacheVotes[e.lang] = (cacheVotes[e.lang] || 0) + 1;
  }
  let topCacheLang = "";
  let topCacheCnt = 0;
  for (const [code, cnt] of Object.entries(cacheVotes)) {
    if (cnt > topCacheCnt) {
      topCacheCnt = cnt;
      topCacheLang = code;
    }
  }
  if (topCacheCnt >= 2) return { lang: topCacheLang, confident: true };
  if (topCacheCnt === 1) return { lang: topCacheLang, confident: false };
  return { lang: "", confident: false };
}

// ===== Helpers =====
function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtSrtTime(sec) {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const ms = totalMs % 1000;
  const s = Math.floor(totalMs / 1000) % 60;
  const m = Math.floor(totalMs / 60000) % 60;
  const h = Math.floor(totalMs / 3600000);
  const p2 = (n) => String(n).padStart(2, "0");
  const p3 = (n) => String(n).padStart(3, "0");
  return `${p2(h)}:${p2(m)}:${p2(s)},${p3(ms)}`;
}

function getActiveVersion(seg) {
  if (!seg || !seg.versions || !seg.versions.length) return null;
  let idx = selectedVersions[seg.segment_id];
  if (typeof idx !== "number" || idx < 0 || idx >= seg.versions.length) {
    idx = seg.default_version_idx || 0;
  }
  return seg.versions[idx] || seg.versions[0];
}

function getActiveSrc(seg) {
  const v = getActiveVersion(seg);
  return v ? v.src : (seg && seg.src) || "";
}

function getLiveKey(seg) {
  const src = getActiveSrc(seg);
  if (!src) return "";
  return `${src}::${asrLangSel.value || "auto"}::${modelSel.value}`;
}

function getLiveEntry(seg) {
  const k = getLiveKey(seg);
  return k ? (liveCache[k] || null) : null;
}

function getLiveItemTranslation(item, tl) {
  if (!item) return "";
  const t = tl || targetLangSel.value || "zh-CN";
  return (item.trMap && item.trMap[t]) || "";
}

function syncVideoVttTrack(items, subSource) {
  const trackEl = document.getElementById("live-vtt-track");
  if (!trackEl) return;
  if (activeVttUrl) {
    try { URL.revokeObjectURL(activeVttUrl); } catch (_e) {}
    activeVttUrl = "";
  }
  const list = Array.isArray(items) ? items : [];
  if (subSource !== "ext_raw" || !list.length) {
    trackEl.removeAttribute("src");
    try {
      if (player.textTracks) {
        for (let i = 0; i < player.textTracks.length; i++) {
          player.textTracks[i].mode = "disabled";
        }
      }
    } catch (_e) {}
    return;
  }
  const lines = ["WEBVTT", ""];
  list.forEach((it, idx) => {
    const t0 = fmtSrtTime(it.start || 0).replace(",", ".");
    const t1 = fmtSrtTime(Math.max((it.start || 0) + 0.25, it.end || 0.25)).replace(",", ".");
    const orig = it.text || "";
    lines.push(String(idx + 1), `${t0} --> ${t1}`, orig, "");
  });
  const blob = new Blob([lines.join("\n")], { type: "text/vtt;charset=utf-8" });
  activeVttUrl = URL.createObjectURL(blob);
  trackEl.src = activeVttUrl;
  try {
    if (player.textTracks && player.textTracks[0]) {
      player.textTracks[0].mode = "hidden";
    }
  } catch (_e) {}
}

// ===== Live Transcription + Translation Pipeline =====
function getTranslateOpts(extra = {}) {
  return {
    ...extra,
    glossary: glossaryEntries,
    llmConfig: llmTranslateCfg && llmTranslateCfg.enabled ? llmTranslateCfg : null
  };
}

function buildInitialPromptForSeg(seg) {
  const parts = [];
  (glossaryEntries || []).forEach((g) => {
    if (g && g.src && parts.join(", ").length < 120) parts.push(g.src);
  });
  if (seg && Array.isArray(seg.dialogues)) {
    for (const d of seg.dialogues) {
      if (d && d.es) {
        const clean = String(d.es).trim().slice(0, 80);
        if (clean && parts.join(", ").length < 200) parts.push(clean);
      }
    }
  }
  return parts.join(", ").slice(0, 220);
}

function canUseLocalAsr() {
  return asrEngineCfg.engine !== "browser" && Boolean(jyHealthData && jyHealthData.online && jyHealthData.fasterWhisperReady);
}

function mapModelIdToLocalSize(modelId) {
  const s = String(modelId || "").toLowerCase();
  if (s.includes("tiny")) return "tiny";
  if (s.includes("small")) return "small";
  return "base";
}

let bridgeHealthCheckPromise = null;
let bridgeLastProbeAt = 0;
let bridgeWasEverOnlineInSession = false;
let bridgeHeartbeatTimer = null;

async function ensureBridgeHealthChecked({ force = false, silent = true, background = true } = {}) {
  if (!force && jyHealthData !== null) return jyHealthData;
  if (bridgeHealthCheckPromise) return bridgeHealthCheckPromise;
  const prevOnline = Boolean(jyHealthData && jyHealthData.online);
  bridgeHealthCheckPromise = refreshJianyingHealth("", { timeoutMs: 4500, background, preserveSelection: true })
    .then((res) => {
      bridgeLastProbeAt = Date.now();
      const nowOnline = Boolean(res && res.online);
      if (nowOnline && !prevOnline) {
        if (!silent || bridgeWasEverOnlineInSession) {
          showOsd("🟢 已自动连接本机剪映 12.0 引擎（与高速 Whisper）");
        }
        bridgeWasEverOnlineInSession = true;
      } else if (nowOnline) {
        bridgeWasEverOnlineInSession = true;
      }
      return res;
    })
    .catch(() => null)
    .finally(() => { bridgeHealthCheckPromise = null; });
  return bridgeHealthCheckPromise;
}

function scheduleNextBridgeHeartbeat() {
  if (bridgeHeartbeatTimer) clearTimeout(bridgeHeartbeatTimer);
  if (!shouldAutoProbeLocalBridge()) return;
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  const online = Boolean(jyHealthData && jyHealthData.online);
  const intervalMs = online ? 20000 : 6000;
  bridgeHeartbeatTimer = setTimeout(async () => {
    bridgeHeartbeatTimer = null;
    if (!shouldAutoProbeLocalBridge()) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    await ensureBridgeHealthChecked({ force: true, silent: false, background: true });
    scheduleNextBridgeHeartbeat();
  }, intervalMs);
}

function startBridgeAutoMonitor() {
  if (!shouldAutoProbeLocalBridge()) {
    // Public HTTPS visitors run cleanly in zero-install browser mode without spamming 127.0.0.1
    jyHealthData = { online: false };
    if (typeof refreshJianyingHealth === "function") {
      refreshJianyingHealth("", { background: true, preserveSelection: true, skipProbe: true });
    }
    return;
  }
  ensureBridgeHealthChecked({ force: true, silent: true, background: true }).then((res) => {
    if (!res || !res.online) {
      setTimeout(() => {
        if (!(jyHealthData && jyHealthData.online)) {
          ensureBridgeHealthChecked({ force: true, silent: false, background: true }).finally(scheduleNextBridgeHeartbeat);
        }
      }, 2000);
    }
    scheduleNextBridgeHeartbeat();
  });
  window.addEventListener("focus", () => {
    if (!shouldAutoProbeLocalBridge()) return;
    if (Date.now() - bridgeLastProbeAt >= 1500) {
      ensureBridgeHealthChecked({ force: true, silent: false, background: true }).finally(scheduleNextBridgeHeartbeat);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!shouldAutoProbeLocalBridge()) return;
    if (document.visibilityState === "visible") {
      if (Date.now() - bridgeLastProbeAt >= 1500) {
        ensureBridgeHealthChecked({ force: true, silent: false, background: true }).finally(scheduleNextBridgeHeartbeat);
      } else {
        scheduleNextBridgeHeartbeat();
      }
    } else if (bridgeHeartbeatTimer) {
      clearTimeout(bridgeHeartbeatTimer);
      bridgeHeartbeatTimer = null;
    }
  });
}

function updateLocalAsrHint() {
  const localReady = Boolean(jyHealthData && jyHealthData.online && jyHealthData.fasterWhisperReady);
  const cachedList = (jyHealthData && Array.isArray(jyHealthData.cachedWhisperModels) && jyHealthData.cachedWhisperModels.length)
    ? jyHealthData.cachedWhisperModels.join(", ")
    : "base";
  if (asrLocalHintEl) {
    if (localReady) {
      asrLocalHintEl.textContent = `🟢 本机 CTranslate2 faster-whisper 已就绪（已缓存：${cachedList} · 速度约快 5~10 倍）`;
    } else if (jyHealthData && jyHealthData.online) {
      asrLocalHintEl.textContent = `🟡 已连本机桥接，但未安装 faster-whisper；将使用浏览器降噪识别。`;
    } else {
      asrLocalHintEl.textContent = `⚪ 未检测到本机桥接 (127.0.0.1:18765)：自动走浏览器 85Hz 高通降噪 + WebGPU/WASM 识别。`;
    }
  }
  if (whisperStatusEl && !whisperStatusEl.dataset.browserLoading) {
    if (canUseLocalAsr()) {
      whisperStatusEl.textContent = "🟢 本机 Whisper 就绪";
      whisperStatusEl.title = `本机 CTranslate2 faster-whisper (${cachedList}) 已连接，优先本机极速识别`;
    } else if (whisperStatusEl.textContent.includes("本机")) {
      whisperStatusEl.textContent = "⚪ Whisper 未载入";
    }
  }
}

function syncAdvancedAsrSettingsUi() {
  if (asrEngineSel) asrEngineSel.value = asrEngineCfg.engine || "auto";
  if (asrFastModeEl) asrFastModeEl.checked = asrEngineCfg.fastMode !== false;
  if (glossaryTextareaEl) glossaryTextareaEl.value = formatGlossaryText(glossaryEntries);
  if (llmEnableChkEl) llmEnableChkEl.checked = Boolean(llmTranslateCfg && llmTranslateCfg.enabled);
  if (llmBaseUrlEl) llmBaseUrlEl.value = (llmTranslateCfg && llmTranslateCfg.baseUrl) || "https://api.deepseek.com/v1";
  if (llmModelEl) llmModelEl.value = (llmTranslateCfg && llmTranslateCfg.model) || "deepseek-chat";
  if (llmApiKeyEl) llmApiKeyEl.value = (llmTranslateCfg && llmTranslateCfg.apiKey) || "";
  if (chkAutoFullDramaTransEl) chkAutoFullDramaTransEl.checked = isAutoFullDramaTransEnabled();
  updateLocalAsrHint();
}

async function translateLiveEntry(entry, tl, opts = {}) {
  if (!entry || !entry.items || !entry.items.length) {
    return { ok: true, translatedCount: 0, totalCount: 0, engine: "" };
  }
  const target = tl || targetLangSel.value || "zh-CN";
  const force = Boolean(opts.force);
  const subset = Array.isArray(opts.subsetItems) ? opts.subsetItems : entry.items;
  const missing = [];
  for (const it of subset) {
    if (!it || !it.text) continue;
    const curTr = it.trMap && it.trMap[target];
    const needRetrans = force || !curTr || isSuspiciousTranslation(it.text, curTr, target);
    if (needRetrans && !missing.includes(it.text)) {
      missing.push(it.text);
    }
  }
  if (!missing.length) {
    const doneCnt = entry.items.filter((it) => it.text && it.trMap && it.trMap[target]).length;
    return { ok: true, translatedCount: doneCnt, totalCount: entry.items.length, engine: entry.engine || "cache" };
  }
  const sl = asrLangSel.value === "auto" ? (entry.lang || opts.hintLang || "auto") : asrLangSel.value;
  const res = await translateTexts(missing, sl, target, getTranslateOpts({ force }));
  if (res && res.map) {
    entry.items.forEach((it) => {
      const hit = res.map[it.text];
      if (hit && hit.text && !isSuspiciousTranslation(it.text, hit.text, target)) {
        if (!it.trMap) it.trMap = {};
        it.trMap[target] = hit.text;
      }
    });
    if (res.detectedLang) entry.lang = res.detectedLang;
    entry.engine = res.engine || "google";
  }
  const translatedCount = entry.items.filter(
    (it) => it.text && it.trMap && it.trMap[target] && !isSuspiciousTranslation(it.text, it.trMap[target], target)
  ).length;
  return {
    ok: translatedCount > 0,
    translatedCount,
    totalCount: entry.items.length,
    engine: (res && res.engine) || entry.engine || "",
    error: (res && res.error) || ""
  };
}

async function runLiveTranscribe(seg, { force = false, prefetch = false, deferTranslation = false } = {}) {
  const v = getActiveVersion(seg);
  if (!seg || !seg.available || !v || !v.file) return;
  const key = getLiveKey(seg);
  const existing = liveCache[key];
  if (!force && existing && (existing.status === "loading" || existing.status === "done")) {
    if (existing.status === "done" && !prefetch) {
      if (subSourceSel.value !== "ext_raw") {
        await translateLiveEntry(existing, targetLangSel.value);
      }
      renderDialogues();
      updateActiveDialogue();
      syncVideoVttTrack(existing.items, subSourceSel.value);
      prefetchNextSegment();
    }
    return;
  }

  const taskToken = ++liveTaskSeq;
  liveTaskTokens[key] = taskToken;
  const entry = { status: "loading", items: [], elapsed: 0, device: "", lang: "", error: "", engine: "" };
  liveCache[key] = entry;

  const isStale = () => liveTaskTokens[key] !== taskToken;
  const isCur = () => {
    const ce = DATA[curEpIdx];
    const cs = ce && ce.segments ? ce.segments[curSegIdx] : null;
    return cs && getActiveSrc(cs) === v.src;
  };

  if (isCur()) {
    transStatusEl.textContent = `🎧 正在检查本地听译缓存...`;
    renderDialogues();
    updateActiveDialogue();
  }

  try {
    const idbKey = buildTranscriptCacheKey(v.file, asrLangSel.value || "auto", modelSel.value);
    if (!force && idbKey) {
      const cachedIdb = await idbGetTranscript(idbKey);
      if (isStale()) return;
      if (cachedIdb && Array.isArray(cachedIdb.items) && !hasPoisonedHallucinationItems(cachedIdb.items)) {
        entry.items = cachedIdb.items
          .filter((it) => it && !isHallucinatedAsrText(it.text))
          .map((it) => ({ ...it, trMap: it.trMap ? { ...it.trMap } : {} }));
        entry.elapsed = cachedIdb.elapsed || 0;
        entry.device = cachedIdb.device || "cache";
        entry.lang = cachedIdb.lang || "";
        entry.status = "done";
        let trStats = { translatedCount: entry.items.length, totalCount: entry.items.length };
        if (subSourceSel.value !== "ext_raw" && entry.items.length) {
          trStats = await translateLiveEntry(entry, targetLangSel.value, { force: false });
          if (isStale()) return;
          await idbPutTranscript(idbKey, entry);
        }
        if (isCur()) {
          if (subSourceSel.value !== "ext_raw" && entry.items.length && trStats.translatedCount < entry.items.length) {
            transStatusEl.textContent = `⚠️ 缓存已载入 ${entry.items.length} 句，翻译完成 ${trStats.translatedCount}/${entry.items.length} 句（点击重听或 🌐 重试）`;
          } else {
            transStatusEl.textContent = `⚡ 秒出永久缓存（${entry.items.length}句${entry.lang ? ` · 语种 ${entry.lang}` : ""} · 本地 IndexedDB）`;
          }
          renderDialogues();
          updateActiveDialogue();
          syncVideoVttTrack(entry.items, subSourceSel.value);
          prefetchNextSegment();
        }
        scheduleFullDramaProgressUiSync();
        return;
      }
    }

    if (asrEngineCfg.engine !== "browser") {
      await ensureBridgeHealthChecked();
      if (isStale()) return;
    }

    let usedLocal = false;
    let extractedCache = null;
    const localBridgeAvailable = Boolean(jyHealthData && jyHealthData.online && jyHealthData.fasterWhisperReady);
    const shouldTryLocal = asrEngineCfg.engine === "local" || (asrEngineCfg.engine !== "browser" && localBridgeAvailable);
    const curEp = DATA.find((e) => (e.segments || []).some((s) => s === seg)) || DATA[curEpIdx];
    const reqLang = asrLangSel.value || "auto";
    const reqModel = mapModelIdToLocalSize(modelSel.value);
    const reqFast = asrEngineCfg.fastMode !== false;
    const reqPrompt = buildInitialPromptForSeg(seg);

    if (shouldTryLocal) {
      localPrefetchInFlight.add(key);
      try {
        if (isCur()) {
          transStatusEl.textContent = `⚡ 本机 faster-whisper 高速识别中...`;
        }
        let localRes = null;
        const skipPathLookup = dramaUsePcmDirect.has(currentDramaName);
        if (!skipPathLookup) {
          try {
            localRes = await transcribeViaLocalBridge({
              dramaName: currentDramaName === "__default__" ? "" : currentDramaName,
              fileName: v.name || (v.file && v.file.name) || "",
              relPath: v.relPath || v.rel_path || "",
              epCode: (curEp && curEp.ep_code) || "",
              fileSize: (v.file && v.file.size) || 0,
              language: reqLang,
              model: reqModel,
              fastMode: reqFast,
              initialPrompt: reqPrompt
            });
          } catch (_pathErr) {
            // Remember this drama requires PCM direct upload to skip 0.5-3s per-clip 404 disk scans.
            if (!localBridgeAvailable) throw _pathErr;
            dramaUsePcmDirect.add(currentDramaName);
          }
        }
        if (!localRes) {
          if (!localBridgeAvailable) throw new Error("本机 bridge 未就绪");
          if (isCur()) {
            transStatusEl.textContent = `🎧 正在提取音轨并直传本机 faster-whisper...`;
          }
          extractedCache = await extractMono16kAudio(v.file);
          if (isStale()) return;
          if (extractedCache.noAudio || !extractedCache.audio) {
            entry.status = "done";
            entry.items = [];
            if (isCur()) {
              transStatusEl.textContent = extractedCache.silentSkipped
                ? "ℹ️ 静默或无有效对白，已跳过 Whisper 识别"
                : "ℹ️ 当前视频无音轨（静音镜头）";
              renderDialogues();
              updateActiveDialogue();
            }
            return;
          }
          localRes = await transcribePcmViaLocalBridge(extractedCache.audio, {
            language: reqLang,
            model: reqModel,
            fastMode: reqFast,
            initialPrompt: reqPrompt
          });
        }
        if (isStale()) return;
        usedLocal = true;
        if (localRes.skippedSilence) {
          entry.status = "done";
          entry.items = [];
          entry.elapsed = Number(((localRes.elapsedMs || 0) / 1000).toFixed(2));
          entry.device = "local-ct2";
          if (isCur()) {
            transStatusEl.textContent = `ℹ️ 静默或无对白镜头，已跳过 Whisper（${entry.elapsed}s）`;
            renderDialogues();
            updateActiveDialogue();
          }
          return;
        }
        entry.items = (localRes.cues || [])
          .filter((it) => it && !isHallucinatedAsrText(it.text))
          .map((it) => ({ ...it, trMap: {} }));
        entry.elapsed = Number(((localRes.elapsedMs || 0) / 1000).toFixed(2));
        entry.device = "local-ct2";
        if (localRes.language) entry.lang = localRes.language;
        entry.status = "done";
      } catch (localErr) {
        if (asrEngineCfg.engine === "local") {
          throw localErr;
        }
        console.warn("本机 Whisper 回退至浏览器引擎:", localErr);
      } finally {
        localPrefetchInFlight.delete(key);
      }
    }

    if (!usedLocal) {
      const audioPk = getAudioPrefetchKey(v);
      const extracted = extractedCache || await getOrExtractMonoAudio(v.file, audioPk);
      if (isStale()) return;
      if (extracted.noAudio || !extracted.audio) {
        entry.status = "done";
        entry.items = [];
        if (isCur()) {
          transStatusEl.textContent = extracted.silentSkipped
            ? "ℹ️ 静默或无有效对白，已跳过 Whisper 识别"
            : "ℹ️ 当前视频无音轨（静音镜头）";
          renderDialogues();
          updateActiveDialogue();
        }
        return;
      }

      if (isCur()) {
        transStatusEl.textContent = `🎧 语音增强提取完毕 (${extracted.duration.toFixed(1)}s)，浏览器 Whisper 识别中...`;
      }

      let res;
      const hintInfo = reqLang === "auto" ? inferDramaHintLang(seg) : { lang: "", confident: false };
      const hintLang = hintInfo.lang;
      const useFastHint = Boolean(hintInfo.confident && !force);
      const isPriority = !prefetch || isCur();
      const audioBackupForRetry = !mirrorEl.checked ? new Float32Array(extracted.audio) : null;
      try {
        res = await enqueueTranscribe(
          extracted.audio,
          extracted.duration,
          reqLang,
          isStale,
          null,
          hintLang,
          { priority: isPriority, fastHint: useFastHint }
        );
      } catch (workerErr) {
        if (!isStale() && audioBackupForRetry && !mirrorEl.checked) {
          if (isCur()) {
            transStatusEl.textContent = `🌐 主通道受阻，自动切换国内镜像重试 Whisper 识别...`;
          }
          res = await enqueueTranscribe(
            audioBackupForRetry,
            extracted.duration,
            reqLang,
            isStale,
            true,
            hintLang,
            { priority: isPriority, fastHint: useFastHint }
          );
        } else {
          throw workerErr;
        }
      }
      if (isStale() || (res && res.skippedStale)) return;

      entry.items = (res.items || [])
        .filter((it) => it && !isHallucinatedAsrText(it.text))
        .map((it) => ({ ...it, trMap: {} }));
      entry.elapsed = res.elapsed || 0;
      entry.device = res.device || "";
      if (res.language) entry.lang = res.language;
      entry.status = "done";
    }

    // ASR finished -> immediately kick off next-segment prefetch in parallel with translation!
    if (isCur() && !prefetch) {
      prefetchNextSegment();
    }

    if (deferTranslation) {
      return { deferred: true, entry, idbKey };
    }

    let trStats = { translatedCount: entry.items.length, totalCount: entry.items.length };
    if (subSourceSel.value !== "ext_raw" && entry.items.length) {
      const rushThreshold = 8;
      if (isCur() && !prefetch && entry.items.length > rushThreshold) {
        const playT = Number(player.currentTime || 0);
        const pivotIdx = Math.max(0, entry.items.findIndex((it) => (it.end || 0) >= playT));
        const endRush = Math.min(entry.items.length, pivotIdx + 3);
        const firstBatch = entry.items.slice(pivotIdx, endRush);
        const restItems = [
          ...entry.items.slice(0, pivotIdx),
          ...entry.items.slice(endRush)
        ];
        transStatusEl.textContent = `⚡ 已识别 ${entry.items.length} 句，优先译出当前首句...`;
        renderDialogues();
        updateActiveDialogue();
        await translateLiveEntry(entry, targetLangSel.value, { force, subsetItems: firstBatch });
        if (isStale()) return;
        if (isCur()) {
          renderDialogues();
          updateActiveDialogue();
          syncVideoVttTrack(entry.items, subSourceSel.value);
          transStatusEl.textContent = `🌐 首句已就绪，并行补齐其余 ${restItems.length} 句...`;
        }
        trStats = await translateLiveEntry(entry, targetLangSel.value, { force, subsetItems: restItems });
        if (isStale()) return;
      } else {
        if (isCur()) {
          transStatusEl.textContent = `🌐 已识别 ${entry.items.length} 句，正在极速批量翻译...`;
          renderDialogues();
          updateActiveDialogue();
        }
        trStats = await translateLiveEntry(entry, targetLangSel.value, { force });
        if (isStale()) return;
      }
    }

    if (idbKey) {
      await idbPutTranscript(idbKey, entry);
    }

    if (isCur()) {
      const devLbl = entry.device === "local-ct2"
        ? "本机 CTranslate2"
        : (entry.device === "webgpu" ? "WebGPU" : "WASM");
      if (subSourceSel.value !== "ext_raw" && entry.items.length && trStats.translatedCount < entry.items.length) {
        transStatusEl.textContent = `⚠️ 已识别 ${entry.items.length} 句，翻译仅成功 ${trStats.translatedCount}/${entry.items.length} 句（可点「🎧 重听」或 🌐 重试）`;
      } else {
        transStatusEl.textContent = `✅ 听译完成（${entry.items.length}句 · ${entry.elapsed}s · ${devLbl}${entry.lang ? ` · 语种 ${entry.lang}` : ""}）`;
      }
      renderDialogues();
      updateActiveDialogue();
      syncVideoVttTrack(entry.items, subSourceSel.value);
    }
    scheduleFullDramaProgressUiSync();
  } catch (err) {
    if (isStale()) return;
    entry.status = "error";
    entry.error = String(err && err.message ? err.message : err);
    if (isCur()) {
      transStatusEl.textContent = `⚠️ 听译失败：${entry.error}`;
      renderDialogues();
      updateActiveDialogue();
    }
    scheduleFullDramaProgressUiSync();
  }
}

function prefetchNextSegment() {
  if (fullDramaTransJob && fullDramaTransJob.running && !fullDramaTransJob.paused) return;
  const curEp = DATA[curEpIdx];
  const curSeg = curEp && curEp.segments ? curEp.segments[curSegIdx] : null;
  const curHasScript = Boolean(curSeg && curSeg.dialogues && curSeg.dialogues.length);
  if (!["live", "compare", "ext_raw"].includes(subSourceSel.value) && curHasScript) return;
  const crossEp = Boolean(document.getElementById("cross-ep") && document.getElementById("cross-ep").checked);
  const candidates = [];
  for (let ei = curEpIdx; ei < DATA.length && candidates.length < 3; ei++) {
    if (ei > curEpIdx && !crossEp) break;
    const ep = DATA[ei];
    const segs = (ep && ep.segments) || [];
    const startSi = ei === curEpIdx ? curSegIdx + 1 : 0;
    for (let si = startSi; si < segs.length && candidates.length < 3; si++) {
      const cand = segs[si];
      if (!cand || !cand.available) continue;
      if (subSourceSel.value === "script" && cand.dialogues && cand.dialogues.length) continue;
      candidates.push(cand);
    }
  }
  if (!candidates.length) return;
  const maxConcurrent = canUseLocalAsr() ? 2 : 1;
  let launched = 0;
  for (const seg of candidates) {
    const k = getLiveKey(seg);
    const ex = liveCache[k];
    if (ex && (ex.status === "loading" || ex.status === "done")) continue;
    if (launched >= maxConcurrent) break;
    launched++;
    runLiveTranscribe(seg, { force: false, prefetch: true });
  }
}

async function translateScriptDialoguesIfNeeded() {
  const ep = DATA[curEpIdx];
  if (!ep || !ep.segments) return;
  const tl = targetLangSel.value;
  const curSeg = ep.segments[curSegIdx];
  const curTexts = [];
  if (curSeg && Array.isArray(curSeg.dialogues)) {
    curSeg.dialogues.forEach((d) => {
      if (d.es && (!d.zh || tl !== "zh-CN") && !curTexts.includes(d.es)) curTexts.push(d.es);
    });
  }
  const applyMapToSegs = (segs, map) => {
    if (!map) return;
    segs.forEach((seg) => {
      (seg.dialogues || []).forEach((d) => {
        const hit = map[d.es];
        if (hit && hit.text) {
          if (!d.trMap) d.trMap = {};
          d.trMap[tl] = hit.text;
        }
      });
    });
  };
  if (curTexts.length) {
    const slHint = (curSeg && asrLangSel.value === "auto") ? (inferDramaHintLang(curSeg).lang || "auto") : (asrLangSel.value || "auto");
    const res1 = await translateTexts(curTexts, slHint, tl, getTranslateOpts());
    if (res1 && res1.ok && res1.map) {
      applyMapToSegs([curSeg], res1.map);
      renderDialogues();
      updateActiveDialogue();
    }
  }
  const restTexts = [];
  ep.segments.forEach((seg) => {
    if (seg === curSeg) return;
    (seg.dialogues || []).forEach((d) => {
      if (d.es && (!d.zh || tl !== "zh-CN") && !restTexts.includes(d.es) && !curTexts.includes(d.es)) {
        restTexts.push(d.es);
      }
    });
  });
  if (!restTexts.length) return;
  const slHint2 = (curSeg && asrLangSel.value === "auto") ? (inferDramaHintLang(curSeg).lang || "auto") : (asrLangSel.value || "auto");
  const res2 = await translateTexts(restTexts, slHint2, tl, getTranslateOpts());
  if (res2 && res2.ok && res2.map) {
    applyMapToSegs(ep.segments, res2.map);
    renderDialogues();
    updateActiveDialogue();
  }
}

function resolveScriptTranslation(d) {
  const tl = targetLangSel.value;
  if (d.trMap && d.trMap[tl]) return d.trMap[tl];
  if (tl === "zh-CN" && d.zh) return d.zh;
  return "";
}

// ===== Rendering =====
function updateStats() {
  let ready = 0;
  let total = 0;
  DATA.forEach((e) => {
    ready += e.ready_segments;
    total += e.total_segments;
  });
  document.getElementById("global-stats").textContent = DATA.length
    ? `已就位 ${ready}/${total} 场 · ${DATA.length} 集`
    : "未加载剧集";
  if (typeof updateNoteCounts === "function") updateNoteCounts();
}

function getEpisodeReviewState(ep) {
  if (!ep || !Array.isArray(ep.segments)) return "pending";
  const hasFlag = ep.segments.some((s) => flags[s.segment_id]);
  const openAp = approvals.some(
    (a) => !a.resolved && (a.epCode === ep.ep_code || ep.segments.some((s) => s.segment_id === a.segmentId))
  );
  if (hasFlag || openAp) return "issue";
  const avail = ep.segments.filter((s) => s.available);
  if (avail.length > 0 && avail.every((s) => reviews[s.segment_id] === "approved")) return "approved";
  return "pending";
}

function renderReviewProgressDash() {
  const barEl = document.getElementById("rpd-bar");
  const textEl = document.getElementById("rpd-text");
  if (!barEl || !textEl) return;
  const segs = [];
  DATA.forEach((ep) => (ep.segments || []).forEach((s) => { if (s && s.available) segs.push(s); }));
  const total = segs.length;
  if (!total) {
    barEl.innerHTML = "";
    textEl.textContent = "进度 0% · 0/0 场";
    return;
  }
  let okCnt = 0;
  let flagCnt = 0;
  let warnCnt = 0;
  const openApSegIds = new Set(approvals.filter((a) => !a.resolved).map((a) => a.segmentId));
  segs.forEach((s) => {
    if (flags[s.segment_id]) flagCnt++;
    else if (openApSegIds.has(s.segment_id)) warnCnt++;
    else if (reviews[s.segment_id] === "approved") okCnt++;
  });
  const pendCnt = Math.max(0, total - okCnt - flagCnt - warnCnt);
  const pctOk = (okCnt / total) * 100;
  const pctBad = (flagCnt / total) * 100;
  const pctWarn = (warnCnt / total) * 100;
  const pctPend = (pendCnt / total) * 100;
  barEl.innerHTML =
    (okCnt ? `<span class="rpd-seg-ok" style="width:${pctOk.toFixed(1)}%"></span>` : "") +
    (flagCnt ? `<span class="rpd-seg-bad" style="width:${pctBad.toFixed(1)}%"></span>` : "") +
    (warnCnt ? `<span class="rpd-seg-warn" style="width:${pctWarn.toFixed(1)}%"></span>` : "") +
    (pendCnt ? `<span class="rpd-seg-pending" style="width:${pctPend.toFixed(1)}%"></span>` : "");
  const issueTotal = flagCnt + warnCnt;
  textEl.innerHTML = `<span>通过 ${Math.round(pctOk)}% (${okCnt}/${total})</span><span>${issueTotal ? `待修 ${issueTotal}` : "全部正常"}</span>`;
}

function renderSidebar() {
  epListEl.innerHTML = "";
  let approvedEpCount = 0;
  DATA.forEach((ep) => {
    if (getEpisodeReviewState(ep) === "approved") approvedEpCount++;
  });
  const statEl = document.getElementById("ep-approved-stat");
  if (statEl) {
    statEl.textContent = DATA.length ? `通过 ${approvedEpCount}/${DATA.length} 集` : "通过 0/0";
  }
  renderReviewProgressDash();

  let shown = 0;
  DATA.forEach((ep, idx) => {
    const revState = getEpisodeReviewState(ep);
    if (epFilterMode !== "all" && revState !== epFilterMode) return;
    shown++;
    const div = document.createElement("div");
    div.className = "ep-item" + (idx === curEpIdx ? " active" : "");
    div.dataset.epIdx = String(idx);
    const hasFlag = ep.segments.some((s) => flags[s.segment_id]);
    const openApCount = approvals.filter((a) => !a.resolved && (a.epCode === ep.ep_code || ep.segments.some((s) => s.segment_id === a.segmentId))).length;
    const badgeCls = ep.ready_segments === ep.total_segments ? "full" : (ep.ready_segments > 0 ? "partial" : "");
    div.innerHTML =
      `<span><span class="ep-status-dot ${revState}" title="${revState === "approved" ? "已审通过" : (revState === "issue" ? "有待修问题" : "待审中")}"></span>${escHtml(ep.ep_code)}${hasFlag ? '<span class="ep-flag-dot"></span>' : ""}${openApCount ? `<span class="ep-ap-dot">💬${openApCount}</span>` : ""}</span>` +
      `<span class="ep-right-meta"><span class="ep-trans-badge" data-ep-trans="${idx}" hidden></span><span class="ep-badge ${badgeCls}">${ep.ready_segments}/${ep.total_segments}</span></span>`;
    div.onclick = () => selectEpisode(idx, 0);
    epListEl.appendChild(div);
  });
  if (DATA.length && shown === 0) {
    epListEl.innerHTML = '<div style="font-size:11.5px;color:var(--muted);padding:8px">当前筛选条件下暂无分集。</div>';
  }
  if (typeof updateSidebarTransBadges === "function") updateSidebarTransBadges();
}

document.querySelectorAll("#ep-filter-pills .ep-f-btn").forEach((btn) => {
  btn.onclick = () => {
    epFilterMode = btn.dataset.epFilter || "all";
    document.querySelectorAll("#ep-filter-pills .ep-f-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderSidebar();
  };
});

function renderSegList() {
  segListEl.innerHTML = "";
  const ep = DATA[curEpIdx];
  const filterChk = document.getElementById("filter-issues-only");
  const filterCntEl = document.getElementById("filter-issues-count");
  if (!ep || !ep.segments) {
    if (filterCntEl) filterCntEl.textContent = "";
    return;
  }
  const issuesOnly = Boolean(filterChk && filterChk.checked);
  let issueSegCount = 0;
  let rendered = 0;

  ep.segments.forEach((seg, idx) => {
    const segApCount = approvals.filter((a) => !a.resolved && a.segmentId === seg.segment_id).length;
    const hasIssue = Boolean(flags[seg.segment_id]) || segApCount > 0;
    const isApproved = !hasIssue && reviews[seg.segment_id] === "approved";
    if (hasIssue) issueSegCount++;
    if (issuesOnly && !hasIssue) return;

    rendered++;
    const div = document.createElement("div");
    div.className =
      "seg-item" +
      (idx === curSegIdx ? " active" : "") +
      (flags[seg.segment_id] ? " flagged" : "") +
      (isApproved ? " approved" : "");
    const verBadge = (seg.versions && seg.versions.length > 1) ? ` · ${seg.versions.length}版` : "";
    const durLbl = seg.duration ? `${seg.duration}s` : "";
    const apBadge = segApCount ? `<span class="seg-ap-badge">💬${segApCount}</span>` : "";
    const statusText = seg.available
      ? (flags[seg.segment_id] ? "⚑ 重跑" : (isApproved ? "✅" : "✓"))
      : "缺失";
    div.innerHTML =
      `<div class="seg-head"><span>${escHtml(seg.segment_id)}${durLbl ? ` (${durLbl}${verBadge})` : (verBadge ? ` (${verBadge.slice(3)})` : "")}${apBadge}</span>` +
      `<span>${statusText}</span></div>` +
      `<div style="color:var(--muted)">${escHtml(seg.title)}</div>`;
    div.onclick = () => selectSegment(idx);
    segListEl.appendChild(div);
  });

  if (filterCntEl) filterCntEl.textContent = issueSegCount ? `(${issueSegCount})` : "";
  if (issuesOnly && rendered === 0) {
    segListEl.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:8px">本集暂无重跑或未解决批注镜头。</div>';
  }
}

const abPaneEl = document.getElementById("ab-compare-pane");
const playerB = document.getElementById("player-b");
const abVerBSel = document.getElementById("ab-ver-b-sel");
const btnAbAudio = document.getElementById("btn-ab-audio");
const btnAbUseB = document.getElementById("btn-ab-use-b");
const btnAbClose = document.getElementById("btn-ab-close");

function applyAbAudioRouting() {
  if (!abCompareActive) {
    player.muted = false;
    if (playerB) playerB.muted = true;
    return;
  }
  const listenB = abAudioTrack === "B";
  player.muted = listenB;
  if (playerB) playerB.muted = !listenB;
  if (btnAbAudio) btnAbAudio.textContent = listenB ? "🎧 听 B 轨" : "🎧 听 A 轨";
}

function exitAbCompare() {
  abCompareActive = false;
  if (videoWrapEl) videoWrapEl.classList.remove("ab-active");
  if (abPaneEl) abPaneEl.hidden = true;
  if (playerB) {
    playerB.pause();
    playerB.removeAttribute("src");
  }
  applyAbAudioRouting();
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (seg) renderVersionBar(seg);
}

function loadAbVersionB(seg, bIdx) {
  if (!seg || !seg.versions || !seg.versions[bIdx] || !playerB) return;
  const vb = seg.versions[bIdx];
  playerB.src = vb.src;
  playerB.playbackRate = parseFloat(speedSel.value);
  playerB.addEventListener("loadedmetadata", () => {
    const targetT = Math.min(Math.max(0, player.currentTime || 0), Math.max(0, (playerB.duration || 1) - 0.05));
    playerB.currentTime = targetT;
    if (!player.paused) playerB.play().catch(() => {});
  }, { once: true });
}

function enterAbCompare(seg) {
  if (!seg || !seg.versions || seg.versions.length <= 1 || !abPaneEl || !playerB) return;
  let aIdx = selectedVersions[seg.segment_id];
  if (typeof aIdx !== "number" || aIdx < 0 || aIdx >= seg.versions.length) {
    aIdx = seg.default_version_idx || 0;
  }
  let bIdx = abVerBSel && abVerBSel.value !== "" ? parseInt(abVerBSel.value, 10) : -1;
  if (Number.isNaN(bIdx) || bIdx < 0 || bIdx >= seg.versions.length || bIdx === aIdx) {
    bIdx = seg.versions.findIndex((_, i) => i !== aIdx);
    if (bIdx < 0) bIdx = 0;
  }
  if (abVerBSel) {
    abVerBSel.innerHTML = seg.versions.map((v, i) => `<option value="${i}" ${i === bIdx ? "selected" : ""}>${escHtml(v.label)}</option>`).join("");
  }
  abCompareActive = true;
  if (videoWrapEl) videoWrapEl.classList.add("ab-active");
  abPaneEl.hidden = false;
  applyAbAudioRouting();
  loadAbVersionB(seg, bIdx);
  renderVersionBar(seg);
  showOsd("⚖️ 已开启 A/B 分屏对比（同步播放/暂停/进度）");
}

if (abVerBSel) {
  abVerBSel.onchange = () => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    if (seg && abCompareActive) loadAbVersionB(seg, parseInt(abVerBSel.value, 10));
  };
}
if (btnAbAudio) {
  btnAbAudio.onclick = () => {
    abAudioTrack = abAudioTrack === "A" ? "B" : "A";
    applyAbAudioRouting();
  };
}
if (btnAbClose) btnAbClose.onclick = exitAbCompare;
if (btnAbUseB) {
  btnAbUseB.onclick = () => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    if (!seg || !abVerBSel) return;
    const bIdx = parseInt(abVerBSel.value, 10);
    if (!Number.isNaN(bIdx) && seg.versions && seg.versions[bIdx]) {
      selectedVersions[seg.segment_id] = bIdx;
      exitAbCompare();
      loadCurrent();
      showOsd(`✅ 已切换主导出版本为 ${seg.versions[bIdx].label}`);
    }
  };
}

function renderVersionBar(seg) {
  versionBar.innerHTML = "";
  if (!seg || !seg.versions || seg.versions.length <= 1) return;
  let vIdx = selectedVersions[seg.segment_id];
  if (typeof vIdx !== "number" || vIdx < 0 || vIdx >= seg.versions.length) {
    vIdx = seg.default_version_idx || 0;
  }
  seg.versions.forEach((v, idx) => {
    const btn = document.createElement("button");
    btn.className = "ver-btn" + (idx === vIdx ? " active" : "");
    btn.textContent = v.label;
    btn.onclick = () => {
      selectedVersions[seg.segment_id] = idx;
      const keepTime = player.currentTime || 0;
      const wasPaused = player.paused;
      player.dataset.activeSrc = v.src;
      player.src = v.src;
      player.playbackRate = parseFloat(speedSel.value);
      player.addEventListener("loadedmetadata", () => {
        if (keepTime > 0 && keepTime < player.duration) player.currentTime = keepTime;
        if (!wasPaused) player.play().catch(() => {});
        updateActiveDialogue();
      }, { once: true });
      renderVersionBar(seg);
      if (["live", "compare", "ext_raw"].includes(subSourceSel.value)) {
        runLiveTranscribe(seg, { force: false, prefetch: false });
      }
    };
    versionBar.appendChild(btn);
  });
  const abBtn = document.createElement("button");
  abBtn.type = "button";
  abBtn.className = "ver-btn" + (abCompareActive ? " active" : "");
  abBtn.textContent = "⚖️ A/B 对比";
  abBtn.title = "同屏左右同步播放两个版本以对比生成效果";
  abBtn.onclick = () => {
    if (abCompareActive) exitAbCompare();
    else enterAbCompare(seg);
  };
  versionBar.appendChild(abBtn);
}

async function persistEditedLiveEntry(seg, liveEntry) {
  const v = getActiveVersion(seg);
  if (!v || !v.file || !liveEntry) return;
  const idbKey = buildTranscriptCacheKey(v.file, asrLangSel.value || "auto", modelSel.value);
  if (idbKey) await idbPutTranscript(idbKey, liveEntry);
}

function renderCueActionBtns(kind, idx) {
  return `<span class="dlg-actions">` +
    `<button type="button" class="dlg-act-btn dlg-edit-btn" data-kind="${kind}" data-idx="${idx}" title="修改此句台词或译文 (双击也可)">✏️</button>` +
    `<button type="button" class="dlg-act-btn dlg-retrans-btn" data-kind="${kind}" data-idx="${idx}" title="按当前外语重新翻译这一句">🌐</button>` +
    `<button type="button" class="dlg-act-btn dlg-del-btn" data-kind="${kind}" data-idx="${idx}" title="删除这一句">🗑</button>` +
    `</span>`;
}

function renderCueInlineForm(kind, idx, foreignVal, zhVal) {
  return `<div class="dlg-edit-form notranslate" translate="no" data-kind="${kind}" data-idx="${idx}">` +
    `<input type="text" class="dlg-edit-input dlg-edit-zh" value="${escHtml(zhVal)}" placeholder="中文/目标译文...">` +
    `<input type="text" class="dlg-edit-input dlg-edit-es" value="${escHtml(foreignVal)}" placeholder="外语原文...">` +
    `<div class="dlg-edit-btns"><button type="button" class="dlg-save-edit primary">💾 保存</button><button type="button" class="dlg-cancel-edit">取消</button></div>` +
    `</div>`;
}

function renderDialogues() {
  const dlgBox = dlgBoxEl || document.getElementById("cur-dialogues");
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) {
    dlgBox.innerHTML = "";
    lastRenderedDlgSegKey = "";
    lastActiveCueKey = "";
    manualScrollPauseUntil = 0;
    if (btnJumpActiveCueEl) btnJumpActiveCueEl.hidden = true;
    return;
  }
  const subSource = subSourceSel.value;
  const tl = targetLangSel.value || "zh-CN";
  const segKey = `${seg.segment_id}::${subSource}`;
  const sameSeg = segKey === lastRenderedDlgSegKey;
  const prevScrollTop = sameSeg ? dlgBox.scrollTop : 0;
  const liveEntry = getLiveEntry(seg);
  const hasScriptDialogues = Boolean(seg.dialogues && seg.dialogues.length);
  const showLive = ["live", "compare", "ext_raw"].includes(subSource) || !hasScriptDialogues;
  let html = "";

  if (showLive) {
    const items = (liveEntry && liveEntry.items) || [];
    const title = subSource === "ext_raw"
      ? "🔌 原声识别结果（已开放 translate=yes 给浏览器右键/扩展翻译）"
      : `🎧 浏览器 Whisper 实听实译（点击跳播 · 双击改字并同步剪映）`;
    html += `<div class="notranslate" translate="no" style="font-size:11px;color:#93c5fd;margin-bottom:4px;font-weight:600">${escHtml(title)}</div>`;
    if (items.length) {
      html += items.map((it, i) => {
        const t0 = Number(it.start || 0).toFixed(2);
        const t1 = Number(it.end || 0).toFixed(2);
        const tr = getLiveItemTranslation(it, tl);
        const isEditing = editingCueKey === `live:${i}`;
        const body = isEditing
          ? renderCueInlineForm("live", i, it.text || "", tr || "")
          : (subSource === "ext_raw"
            ? `<div class="dlg-zh" translate="yes">${i + 1}. ${escHtml(it.text)}</div>`
            : `${tr ? `<div class="dlg-zh notranslate" translate="no">${i + 1}. ${escHtml(tr)}</div>` : `<div class="dlg-zh notranslate" translate="no" style="color:var(--muted)">${i + 1}. [翻译中...]</div>`}<div class="dlg-es" translate="yes">${escHtml(it.text)}</div>`);
        return `<div class="dlg-line live-dlg-line" data-start="${it.start}" data-idx="${i}">` +
          `<div class="dlg-meta notranslate" translate="no"><span>🎧 句 ${i + 1}</span><span class="dlg-meta-right"><span>${t0}s - ${t1}s</span>${renderCueActionBtns("live", i)}</span></div>${body}</div>`;
      }).join("");
    } else if (liveEntry && liveEntry.status === "error") {
      html += `<div class="notranslate" translate="no" style="color:var(--danger);font-size:12px;margin-bottom:8px">听译失败：${escHtml(liveEntry.error)}</div>`;
    } else if (liveEntry && liveEntry.status === "done") {
      html += '<div class="notranslate" translate="no" style="color:var(--muted);font-size:12px;margin-bottom:8px">未识别到人声台词（纯动作或背景音镜头）。</div>';
    } else if (seg.available) {
      html += '<div class="notranslate" translate="no" style="color:#93c5fd;font-size:12px;margin-bottom:8px">🎧 正在浏览器本地提取音轨并用 Whisper 听译...</div>';
    }
  }

  if (subSource === "script" || subSource === "compare") {
    if (seg.dialogues && seg.dialogues.length) {
      const dur = seg.duration || player.duration || 10;
      const head = subSource === "compare" ? "📄 剧本 / 外挂台词对照：" : "📄 剧本 / 外挂台词（点击跳播 · 双击改字）：";
      html += `<div class="notranslate" translate="no" style="font-size:11px;color:var(--muted);margin:${showLive ? "10px" : "0"} 0 4px">${head}</div>`;
      html += seg.dialogues.map((d, i) => {
        const spk = d.speaker ? `${d.speaker}${d.note ? `（${d.note}）` : ""}` : `台词 ${i + 1}`;
        const t0 = (d.start_ratio * dur).toFixed(1);
        const t1 = (d.end_ratio * dur).toFixed(1);
        const tr = resolveScriptTranslation(d);
        const isEditing = editingCueKey === `script:${i}`;
        const body = isEditing
          ? renderCueInlineForm("script", i, d.es || "", tr || "")
          : (subSource === "ext_raw"
            ? `<div class="dlg-zh" translate="yes">${i + 1}. ${escHtml(d.es)}</div>`
            : `${tr ? `<div class="dlg-zh notranslate" translate="no">${i + 1}. ${escHtml(tr)}</div>` : `<div class="dlg-zh notranslate" translate="no" style="color:var(--warn)">${i + 1}. [点击右上角「🌐」或按 T 翻译]</div>`}<div class="dlg-es" translate="yes">${escHtml(d.es)}</div>`);
        return `<div class="dlg-line script-dlg-line" data-idx="${i}">` +
          `<div class="dlg-meta notranslate" translate="no"><span>${escHtml(spk)}</span><span class="dlg-meta-right"><span>${t0}s-${t1}s</span>${renderCueActionBtns("script", i)}</span></div>` +
          body +
          `</div>`;
      }).join("");
    } else if (!showLive) {
      html += '<div class="notranslate" translate="no" style="color:var(--muted);font-size:12px">本场无外挂/剧本文本，可切到「🎧 浏览器实时听译」直接听声出字幕。</div>';
    }
  }

  dlgBox.innerHTML = html;
  dlgBox.scrollTop = prevScrollTop;
  lastRenderedDlgSegKey = segKey;
  lastActiveCueKey = "";
  if (!sameSeg) {
    manualScrollPauseUntil = 0;
  }

  dlgBox.querySelectorAll(".live-dlg-line").forEach((el) => {
    el.onclick = () => {
      if (!seg.available || editingCueKey) return;
      player.currentTime = Math.max(0, parseFloat(el.dataset.start || "0"));
      if (player.paused) player.play().catch(() => {});
      manualScrollPauseUntil = 0;
      updateActiveDialogue({ forceScroll: true });
    };
    el.ondblclick = (e) => {
      e.stopPropagation();
      editingCueKey = `live:${el.dataset.idx}`;
      renderDialogues();
    };
  });
  dlgBox.querySelectorAll(".script-dlg-line").forEach((el) => {
    el.onclick = () => {
      if (editingCueKey) return;
      const idx = parseInt(el.dataset.idx, 10);
      const d = seg.dialogues[idx];
      if (!d || !seg.available) return;
      const dur = (Number.isFinite(player.duration) && player.duration > 0) ? player.duration : (seg.duration || 1);
      player.currentTime = Math.min(dur - 0.1, Math.max(0, d.start_ratio * dur));
      if (player.paused) player.play().catch(() => {});
      manualScrollPauseUntil = 0;
      updateActiveDialogue({ forceScroll: true });
    };
    el.ondblclick = (e) => {
      e.stopPropagation();
      editingCueKey = `script:${el.dataset.idx}`;
      renderDialogues();
    };
  });

  dlgBox.querySelectorAll(".dlg-edit-btn").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      editingCueKey = `${btn.dataset.kind}:${btn.dataset.idx}`;
      renderDialogues();
    };
  });
  dlgBox.querySelectorAll(".dlg-retrans-btn").forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const kind = btn.dataset.kind;
      const i = parseInt(btn.dataset.idx, 10);
      btn.disabled = true;
      try {
        const sl = asrLangSel.value === "auto" ? "auto" : asrLangSel.value;
        if (kind === "live" && liveEntry && liveEntry.items && liveEntry.items[i]) {
          const it = liveEntry.items[i];
          const trRes = await translateOne(it.text || "", sl, tl, getTranslateOpts({ force: true }));
          if (trRes && trRes.ok && trRes.text) {
            if (!it.trMap) it.trMap = {};
            it.trMap[tl] = trRes.text;
            await persistEditedLiveEntry(seg, liveEntry);
            syncVideoVttTrack(liveEntry.items, subSourceSel.value);
          }
        } else if (kind === "script" && seg.dialogues && seg.dialogues[i]) {
          const d = seg.dialogues[i];
          const trRes = await translateOne(d.es || "", sl, tl, getTranslateOpts({ force: true }));
          if (trRes && trRes.ok && trRes.text) {
            if (!d.trMap) d.trMap = {};
            d.trMap[tl] = trRes.text;
            if (tl === "zh-CN") d.zh = trRes.text;
            scriptEdits[seg.segment_id] = seg.dialogues;
            saveProjectScriptEdits(currentDramaName, scriptEdits);
          }
        }
        renderDialogues();
        updateActiveDialogue();
        showOsd("🌐 已重新翻译该句字幕");
      } catch (err) {
        showOsd(`⚠️ 单句重译失败：${err.message}`);
      } finally {
        btn.disabled = false;
      }
    };
  });
  dlgBox.querySelectorAll(".dlg-del-btn").forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const kind = btn.dataset.kind;
      const i = parseInt(btn.dataset.idx, 10);
      if (kind === "live" && liveEntry && liveEntry.items && liveEntry.items[i]) {
        liveEntry.items.splice(i, 1);
        await persistEditedLiveEntry(seg, liveEntry);
        syncVideoVttTrack(liveEntry.items, subSourceSel.value);
      } else if (kind === "script" && seg.dialogues && seg.dialogues[i]) {
        seg.dialogues.splice(i, 1);
        scriptEdits[seg.segment_id] = seg.dialogues;
        saveProjectScriptEdits(currentDramaName, scriptEdits);
      }
      editingCueKey = null;
      renderDialogues();
      updateActiveDialogue();
      showOsd("🗑 已删除该句台词");
    };
  });

  dlgBox.querySelectorAll(".dlg-edit-form").forEach((form) => {
    form.onclick = (e) => e.stopPropagation();
    const kind = form.dataset.kind;
    const i = parseInt(form.dataset.idx, 10);
    const zhIn = form.querySelector(".dlg-edit-zh");
    const esIn = form.querySelector(".dlg-edit-es");
    const saveBtn = form.querySelector(".dlg-save-edit");
    const cancelBtn = form.querySelector(".dlg-cancel-edit");
    if (zhIn) { zhIn.focus(); zhIn.select(); }
    if (cancelBtn) {
      cancelBtn.onclick = (e) => {
        e.stopPropagation();
        editingCueKey = null;
        renderDialogues();
      };
    }
    if (saveBtn) {
      saveBtn.onclick = async (e) => {
        e.stopPropagation();
        const newZh = (zhIn ? zhIn.value : "").trim();
        const newEs = (esIn ? esIn.value : "").trim();
        if (kind === "live" && liveEntry && liveEntry.items && liveEntry.items[i]) {
          liveEntry.items[i].text = newEs;
          if (!liveEntry.items[i].trMap) liveEntry.items[i].trMap = {};
          liveEntry.items[i].trMap[tl] = newZh;
          await persistEditedLiveEntry(seg, liveEntry);
          syncVideoVttTrack(liveEntry.items, subSourceSel.value);
        } else if (kind === "script" && seg.dialogues && seg.dialogues[i]) {
          seg.dialogues[i].es = newEs;
          if (!seg.dialogues[i].trMap) seg.dialogues[i].trMap = {};
          seg.dialogues[i].trMap[tl] = newZh;
          if (tl === "zh-CN") seg.dialogues[i].zh = newZh;
          scriptEdits[seg.segment_id] = seg.dialogues;
          saveProjectScriptEdits(currentDramaName, scriptEdits);
        }
        editingCueKey = null;
        renderDialogues();
        updateActiveDialogue();
        showOsd("💾 台词修改已保存并同步剪映导出");
      };
    }
  });
}

function getDialogueScrollContainer() {
  if (dlgBoxEl && dlgBoxEl.scrollHeight > dlgBoxEl.clientHeight + 2) {
    return dlgBoxEl;
  }
  const segInfo = dlgBoxEl ? dlgBoxEl.closest(".seg-info") : null;
  if (segInfo && segInfo.scrollHeight > segInfo.clientHeight + 2) {
    return segInfo;
  }
  return dlgBoxEl;
}

function scrollDialogueIntoView(node, { instant = false } = {}) {
  const container = getDialogueScrollContainer();
  if (!container || !node) return;
  const boxRect = container.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  const relTop = nodeRect.top - boxRect.top + container.scrollTop;
  const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const targetTop = Math.max(0, Math.min(maxTop, relTop - (container.clientHeight - nodeRect.height) / 2));
  if (Math.abs(container.scrollTop - targetTop) > 2) {
    container.scrollTo({ top: targetTop, behavior: instant ? "auto" : "smooth" });
  }
}

function isDialogueNodeOutOfView(node) {
  const container = getDialogueScrollContainer();
  if (!container || !node) return false;
  const boxRect = container.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  return nodeRect.top < boxRect.top + 4 || nodeRect.bottom > boxRect.bottom - 4;
}

function findActiveLiveIndex(items, t) {
  let hit = -1;
  for (let i = 0; i < items.length; i++) {
    if (t >= items[i].start && t <= items[i].end) hit = i;
  }
  if (hit >= 0) return hit;
  for (let i = 0; i < items.length; i++) {
    if (t >= items[i].start - 0.08 && t <= items[i].end + 0.18) return i;
  }
  return -1;
}

function findActiveScriptIndex(dialogues, ratio) {
  let hit = -1;
  for (let i = 0; i < dialogues.length; i++) {
    if (ratio >= dialogues[i].start_ratio && ratio <= dialogues[i].end_ratio) hit = i;
  }
  return hit;
}

function syncActiveDialogueScroll(activeNode, cueKey, { forceScroll = false, instantScroll = false } = {}) {
  if (!activeNode || !cueKey) {
    lastActiveCueKey = "";
    if (btnJumpActiveCueEl) btnJumpActiveCueEl.hidden = true;
    return;
  }
  if (forceScroll) {
    manualScrollPauseUntil = 0;
  }
  const autoEnabled = prefs.autoScrollSubtitles !== false;
  const pausedByUser = Date.now() < manualScrollPauseUntil;
  if (forceScroll || (autoEnabled && !pausedByUser && cueKey !== lastActiveCueKey)) {
    scrollDialogueIntoView(activeNode, { instant: instantScroll });
    lastActiveCueKey = cueKey;
    if (btnJumpActiveCueEl) btnJumpActiveCueEl.hidden = true;
  } else if (btnJumpActiveCueEl) {
    const shouldShowJump = pausedByUser || (!autoEnabled && isDialogueNodeOutOfView(activeNode));
    btnJumpActiveCueEl.hidden = !shouldShowJump;
  }
}

function updateActiveDialogue({ forceScroll = false, instantScroll = false, timeOverride = null } = {}) {
  const mode = subModeSel.value;
  const subSource = subSourceSel.value;
  const tl = targetLangSel.value || "zh-CN";
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  const liveNodes = document.querySelectorAll("#cur-dialogues .live-dlg-line");
  const scriptNodes = document.querySelectorAll("#cur-dialogues .script-dlg-line");

  if (!seg || !seg.available || player.style.display === "none") {
    subOverlay.style.display = "none";
    liveNodes.forEach((n) => n.classList.remove("active"));
    scriptNodes.forEach((n) => n.classList.remove("active"));
    syncActiveDialogueScroll(null, "");
    return;
  }

  const t = Number.isFinite(timeOverride) ? Math.max(0, timeOverride) : (player.currentTime || 0);
  const dur = (Number.isFinite(player.duration) && player.duration > 0) ? player.duration : (seg.duration || 1);
  const ratio = Math.min(1, Math.max(0, t / dur));
  const liveEntry = getLiveEntry(seg);
  const hasScriptDialogues = Boolean(seg.dialogues && seg.dialogues.length);
  const useLive = ["live", "compare", "ext_raw"].includes(subSource) || !hasScriptDialogues;
  const useScript = subSource === "script" || subSource === "compare" || !useLive;

  let activeIdx = -1;
  const items = (liveEntry && liveEntry.items) || [];
  if (useLive && items.length) {
    activeIdx = findActiveLiveIndex(items, t);
  }
  liveNodes.forEach((n, i) => n.classList.toggle("active", i === activeIdx));

  let sIdx = -1;
  const dialogues = (seg.dialogues && seg.dialogues.length) ? seg.dialogues : [];
  if (dialogues.length && (useScript || (!items.length && !(liveEntry && liveEntry.status === "done")))) {
    sIdx = findActiveScriptIndex(dialogues, ratio);
  }
  scriptNodes.forEach((n, i) => n.classList.toggle("active", i === sIdx));

  let activeNode = null;
  let cueKey = "";
  if (activeIdx >= 0 && liveNodes[activeIdx]) {
    activeNode = liveNodes[activeIdx];
    cueKey = `${seg.segment_id}::${subSource}::live::${activeIdx}`;
  } else if (sIdx >= 0 && scriptNodes[sIdx]) {
    activeNode = scriptNodes[sIdx];
    cueKey = `${seg.segment_id}::${subSource}::script::${sIdx}`;
  }
  syncActiveDialogueScroll(activeNode, cueKey, { forceScroll, instantScroll });

  if (mode === "off") {
    subOverlay.style.display = "none";
    return;
  }

  const buildSubCardHtml = (mainText, origText, spkHtml = "") => {
    const origTop = prefs && prefs.subOrder === "orig-top";
    if (mode !== "bilingual" || !origText || mainText === origText) {
      return `<div class="sub-zh notranslate" translate="no">${spkHtml}${escHtml(mainText)}</div>`;
    }
    const origEl = `<div class="sub-es${origTop ? " top-line" : ""}" translate="yes">${escHtml(origText)}</div>`;
    const mainEl = `<div class="sub-zh notranslate" translate="no">${spkHtml}${escHtml(mainText)}</div>`;
    return origTop ? `${origEl}${mainEl}` : `${mainEl}${origEl}`;
  };

  if (useLive) {
    if (activeIdx >= 0) {
      const it = items[activeIdx];
      const tr = getLiveItemTranslation(it, tl);
      if (subSource === "ext_raw") {
        subCard.innerHTML = `<div class="sub-zh" translate="yes">${escHtml(it.text)}</div>`;
      } else {
        const mainText = tr || it.text;
        subCard.innerHTML = buildSubCardHtml(mainText, it.text, `<span class="sub-spk">🎧</span>`);
      }
      subOverlay.style.display = "flex";
      return;
    }
    if (liveEntry && liveEntry.status === "loading" && !items.length) {
      subCard.innerHTML = `<div class="sub-zh notranslate" translate="no" style="font-size:13px;color:#93c5fd">🎧 浏览器本地 Whisper 正在实时听译...</div>`;
      subOverlay.style.display = "flex";
      return;
    }
    if (items.length || (liveEntry && liveEntry.status === "done")) {
      subOverlay.style.display = "none";
      return;
    }
  }

  if (!dialogues.length || sIdx < 0) {
    subOverlay.style.display = "none";
    return;
  }
  const d = dialogues[sIdx];
  const tr = resolveScriptTranslation(d);
  const spkHtml = d.speaker ? `<span class="sub-spk">${escHtml(d.speaker)}：</span>` : "";
  const main = tr || d.es;
  subCard.innerHTML = buildSubCardHtml(main, d.es, spkHtml);
  subOverlay.style.display = "flex";
}

function loadCurrent(keepVideo = false) {
  if (!DATA.length || !DATA[curEpIdx] || !DATA[curEpIdx].segments.length) {
    emptyState.style.display = "flex";
    player.style.display = "none";
    subOverlay.style.display = "none";
    versionBar.innerHTML = "";
    renderSidebar();
    renderSegList();
    renderDialogues();
    return;
  }
  const ep = DATA[curEpIdx];
  const seg = ep.segments[curSegIdx];
  document.getElementById("cur-seg-title").textContent = `${seg.segment_id} · ${seg.title}`;
  document.getElementById("cur-seg-meta").textContent = seg.duration ? `时长：${seg.duration} 秒` : "本地视频分场";
  const summaryBox = document.getElementById("cur-summary");
  if (seg.summary) {
    summaryBox.hidden = false;
    summaryBox.textContent = `剧情导读：${seg.summary}`;
  } else {
    summaryBox.hidden = true;
    summaryBox.textContent = "";
  }

  const flagged = flags[seg.segment_id];
  const flagKeyLabel = shortcutCtrl ? formatBinding(shortcutCtrl.getBindings().toggleFlag) : "R";
  btnFlag.className = flagged ? "flag-active" : "";
  btnFlag.textContent = flagged ? "⚑ 已标记重跑（点击取消）" : `⚑ 标记此场需重跑 (${flagKeyLabel})`;
  flagNoteEl.value = flagged ? (flagged.note || "") : "";

  const btnApprove = document.getElementById("btn-approve-seg");
  if (btnApprove) {
    const isAppr = reviews[seg.segment_id] === "approved";
    const apKeyLbl = shortcutCtrl ? formatBinding(shortcutCtrl.getBindings().toggleApprove) : "A";
    btnApprove.classList.toggle("approved", isAppr);
    btnApprove.textContent = isAppr ? "✅ 已通过" : `✅ 通过 (${apKeyLbl})`;
  }
  if (abCompareActive && !keepVideo) {
    if (!seg.versions || seg.versions.length <= 1) exitAbCompare();
    else enterAbCompare(seg);
  }

  renderVersionBar(seg);
  renderDialogues();

  if (!keepVideo) {
    if (uxStudio) {
      uxStudio.resetZoom(true);
      uxStudio.clearAbLoop(true);
    }
    const activeSrc = getActiveSrc(seg);
    if (seg.available && activeSrc) {
      emptyState.style.display = "none";
      player.style.display = "block";
      if (player.dataset.activeSrc !== activeSrc) {
        player.dataset.activeSrc = activeSrc;
        player.src = activeSrc;
      }
      player.playbackRate = parseFloat(speedSel.value);
      player.loop = document.getElementById("loop-one").checked;
      player.play().catch(() => {});
      const liveEntry = getLiveEntry(seg);
      syncVideoVttTrack(liveEntry ? liveEntry.items : [], subSourceSel.value);
      const actVer = getActiveVersion(seg);
      if (uxStudio && actVer && actVer.file) {
        uxStudio.loadWaveformForFile(actVer.file, activeSrc);
      }
    } else {
      if (uxStudio) uxStudio.clearWaveform();
      player.pause();
      player.removeAttribute("src");
      player.dataset.activeSrc = "";
      player.style.display = "none";
      subOverlay.style.display = "none";
      emptyState.style.display = "flex";
      document.getElementById("empty-title").textContent = `${seg.segment_id} 缺少视频文件`;
      document.getElementById("empty-sub").textContent = "该分场未匹配到视频文件";
    }
  }
  renderSidebar();
  renderSegList();
  updateActiveDialogue();
  if (typeof renderApprovalList === "function") renderApprovalList();
  if (typeof renderTimelinePins === "function") renderTimelinePins();
}

function selectEpisode(epIdx, segIdx = 0) {
  if (!DATA.length) {
    loadCurrent();
    return;
  }
  curEpIdx = Math.max(0, Math.min(DATA.length - 1, epIdx));
  const segs = (DATA[curEpIdx] && Array.isArray(DATA[curEpIdx].segments)) ? DATA[curEpIdx].segments : [];
  const len = segs.length;
  curSegIdx = len ? Math.max(0, Math.min(len - 1, segIdx)) : 0;
  saveProjectPosition(currentDramaName, curEpIdx, curSegIdx);
  loadCurrent();
  if (fullDramaTransJob && fullDramaTransJob.running && typeof updateFullDramaTransUi === "function") {
    updateFullDramaTransUi();
  }
  const seg = segs[curSegIdx];
  const needsLiveAsr = ["live", "compare", "ext_raw"].includes(subSourceSel.value) || !(seg && seg.dialogues && seg.dialogues.length);
  if (seg && seg.available && needsLiveAsr) {
    runLiveTranscribe(seg, { force: false, prefetch: false });
  }
  if (["script", "compare"].includes(subSourceSel.value)) {
    translateScriptDialoguesIfNeeded();
  }
}

function selectSegment(segIdx) {
  if (!DATA.length || !DATA[curEpIdx]) return;
  const len = DATA[curEpIdx].segments.length;
  curSegIdx = len ? Math.max(0, Math.min(len - 1, segIdx)) : 0;
  editingCueKey = null;
  saveProjectPosition(currentDramaName, curEpIdx, curSegIdx);
  const preSeg = DATA[curEpIdx].segments[curSegIdx];
  if (preSeg && preSeg.available && !reviews[preSeg.segment_id]) {
    reviews[preSeg.segment_id] = "seen";
    saveProjectReviews(currentDramaName, reviews);
  }
  loadCurrent();
  const seg = DATA[curEpIdx].segments[curSegIdx];
  const needsLiveAsr = ["live", "compare", "ext_raw"].includes(subSourceSel.value) || !(seg && seg.dialogues && seg.dialogues.length);
  if (seg && seg.available && needsLiveAsr) {
    runLiveTranscribe(seg, { force: false, prefetch: false });
  }
}

function stepSegment(delta) {
  const ep = DATA[curEpIdx];
  if (!ep) return;
  const next = curSegIdx + delta;
  if (next >= 0 && next < ep.segments.length) {
    selectSegment(next);
  } else if (delta > 0 && curEpIdx + 1 < DATA.length) {
    selectEpisode(curEpIdx + 1, 0);
  } else if (delta < 0 && curEpIdx > 0) {
    const prev = DATA[curEpIdx - 1];
    selectEpisode(curEpIdx - 1, prev.segments.length - 1);
  }
}

function deriveStandaloneDramaName(entries) {
  const vidEntries = (entries || []).filter((e) => e && e.file && /\.(mp4|mov|webm|m4v)$/i.test(e.file.name));
  if (!vidEntries.length) return "本地视频合集";
  const firstStem = vidEntries[0].file.name.replace(/\.[^.]+$/, "");
  if (vidEntries.length === 1) return firstStem;
  return `${firstStem} 等${vidEntries.length}个视频`;
}

function fmtBytesMB(bytes) {
  const b = Number(bytes || 0);
  if (!b) return "";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

const libSidebarListEl = document.getElementById("lib-sidebar-list");
const libCountEl = document.getElementById("lib-count");
const libTopCountEl = document.getElementById("lib-top-count");
const libModalEl = document.getElementById("library-modal");
const libModalListEl = document.getElementById("lib-modal-list");
const chkLibDelNotesEl = document.getElementById("chk-lib-del-notes");
const emptyResumeBoxEl = document.getElementById("empty-resume-box");

function renderEmptyResumeBox() {
  if (!emptyResumeBoxEl) return;
  if (!libraryItems.length || DATA.length) {
    emptyResumeBoxEl.hidden = true;
    emptyResumeBoxEl.innerHTML = "";
    return;
  }
  const activeId = getActiveDramaId();
  const topRec = libraryItems.find((d) => d.id === activeId) || libraryItems[0];
  const others = libraryItems.filter((d) => d.id !== topRec.id).slice(0, 4);
  const otherBtns = others
    .map((d) => `<button type="button" class="empty-resume-pick" data-id="${escHtml(d.id)}">📺 ${escHtml(d.name)}</button>`)
    .join("");
  emptyResumeBoxEl.innerHTML =
    `<div class="welcome-resume-row">` +
    `<span class="welcome-resume-title">📚 检测到已保存剧集（共 ${libraryItems.length} 部）</span>` +
    `<button type="button" id="btn-resume-top-drama" class="primary" data-id="${escHtml(topRec.id)}">▶ 恢复观看《${escHtml(topRec.name)}》</button>` +
    `</div>` +
    (otherBtns ? `<div class="welcome-resume-row" style="justify-content:flex-start">${otherBtns}</div>` : "");
  emptyResumeBoxEl.hidden = false;
  const topBtn = document.getElementById("btn-resume-top-drama");
  if (topBtn) topBtn.onclick = () => switchToDramaById(topBtn.dataset.id, { userGesture: true });
  emptyResumeBoxEl.querySelectorAll(".empty-resume-pick").forEach((b) => {
    b.onclick = () => switchToDramaById(b.dataset.id, { userGesture: true });
  });
}

function renderLibraryModalList() {
  if (!libModalListEl) return;
  if (!libraryItems.length) {
    libModalListEl.innerHTML = '<div class="lib-empty-hint" style="padding:14px;text-align:center">剧集库还是空的，打开本地文件夹或视频后会自动保存在这里。</div>';
    return;
  }
  libModalListEl.innerHTML = libraryItems.map((rec) => {
    const isCur = rec.id === currentDramaId;
    const tag = rec.kind === "dir_handle"
      ? "📁 文件夹直连"
      : (rec.kind === "file_handles" ? "🎬 句柄直连" : `💾 浏览器缓存 (${fmtBytesMB(rec.totalBytes) || "本地"})`);
    const when = rec.lastOpenedAt ? new Date(rec.lastOpenedAt).toLocaleString() : "";
    return `<div class="lib-row${isCur ? " active" : ""}" data-id="${escHtml(rec.id)}">` +
      `<input type="checkbox" class="lib-row-chk" data-id="${escHtml(rec.id)}">` +
      `<div class="lib-row-main">` +
      `<div class="lib-row-title">${escHtml(rec.name)}${isCur ? ' <span style="font-size:11px;color:var(--accent-text)">(当前)</span>' : ""}</div>` +
      `<div class="lib-row-meta"><span class="lib-storage-tag">${tag}</span><span>${rec.epCount || 1} 集 · ${rec.segCount || 0} 场</span>${when ? `<span>最近：${escHtml(when)}</span>` : ""}</div>` +
      `</div>` +
      `<div class="lib-row-actions">` +
      `<button type="button" class="lib-act-switch" data-id="${escHtml(rec.id)}" ${isCur ? "disabled" : ""}>${isCur ? "观看中" : "▶ 切换"}</button>` +
      `<button type="button" class="lib-act-rename" data-id="${escHtml(rec.id)}" title="重命名展示名称">✏️</button>` +
      `<button type="button" class="lib-act-del" data-id="${escHtml(rec.id)}" title="从剧集库删除">🗑</button>` +
      `</div></div>`;
  }).join("");

  libModalListEl.querySelectorAll(".lib-act-switch").forEach((b) => {
    b.onclick = async () => {
      const ok = await switchToDramaById(b.dataset.id, { userGesture: true });
      if (ok) libModalEl.hidden = true;
    };
  });
  libModalListEl.querySelectorAll(".lib-act-rename").forEach((b) => {
    b.onclick = async () => {
      const rec = libraryItems.find((x) => x.id === b.dataset.id);
      if (!rec) return;
      const next = prompt("请输入新的剧集名称：", rec.name);
      if (!next || !next.trim() || next.trim() === rec.name) return;
      const oldName = rec.name;
      const cleanNext = next.trim();
      await libRenameDrama(rec.id, cleanNext);
      const oldFlags = loadProjectFlags(oldName);
      const oldAp = loadProjectApprovals(oldName);
      const oldPos = loadProjectPosition(oldName);
      if (Object.keys(oldFlags).length) saveProjectFlags(cleanNext, oldFlags);
      if (oldAp.length) saveProjectApprovals(cleanNext, oldAp);
      if (oldPos) saveProjectPosition(cleanNext, oldPos.ep, oldPos.seg);
      if (currentDramaId === rec.id) {
        currentDramaName = cleanNext;
        document.getElementById("app-title").textContent = `《${cleanNext}》实时听译审片`;
        document.title = `《${cleanNext}》实时听译审片`;
      }
      await refreshLibraryUI();
      showOsd(`✏️ 已重命名为《${cleanNext}》`);
    };
  });
  libModalListEl.querySelectorAll(".lib-act-del").forEach((b) => {
    b.onclick = () => {
      const rec = libraryItems.find((x) => x.id === b.dataset.id);
      if (!rec) return;
      if (!confirm(`确定要从剧集库移除《${rec.name}》吗？（不会删除你电脑硬盘上的原视频文件）`)) return;
      deleteDramasByIds([rec.id], { alsoClearNotes: Boolean(chkLibDelNotesEl && chkLibDelNotesEl.checked) });
    };
  });
}

function renderLibraryUI() {
  if (libCountEl) libCountEl.textContent = String(libraryItems.length);
  if (libTopCountEl) libTopCountEl.textContent = String(libraryItems.length);
  if (libSidebarListEl) {
    if (!libraryItems.length) {
      libSidebarListEl.innerHTML = '<div class="lib-empty-hint">打开文件夹或视频后自动保存于此，刷新网页不丢失。</div>';
    } else {
      libSidebarListEl.innerHTML = libraryItems.map((rec) => {
        const isCur = rec.id === currentDramaId;
        const icon = rec.kind === "dir_handle" ? "📁" : (rec.kind === "file_handles" ? "🎬" : "💾");
        return `<div class="lib-card${isCur ? " active" : ""}" data-id="${escHtml(rec.id)}" title="${escHtml(rec.name)}">` +
          `<div class="lib-card-main">` +
          `<div class="lib-card-title">${icon} ${escHtml(rec.name)}</div>` +
          `<div class="lib-card-meta">${rec.epCount || 1}集 · ${rec.segCount || 0}场${rec.kind === "file_blobs" && rec.totalBytes ? ` · ${fmtBytesMB(rec.totalBytes)}` : ""}</div>` +
          `</div>` +
          `<button type="button" class="lib-del-btn" data-del-id="${escHtml(rec.id)}" title="删除此剧">✕</button>` +
          `</div>`;
      }).join("");

      libSidebarListEl.querySelectorAll(".lib-card").forEach((card) => {
        card.onclick = () => switchToDramaById(card.dataset.id, { userGesture: true });
      });
      libSidebarListEl.querySelectorAll(".lib-del-btn").forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const rec = libraryItems.find((x) => x.id === btn.dataset.delId);
          if (!rec) return;
          if (!confirm(`从剧集库移除《${rec.name}》？（不会删除硬盘原视频，备注/审批记录也保留）`)) return;
          deleteDramasByIds([rec.id], { alsoClearNotes: false });
        };
      });
    }
  }
  renderEmptyResumeBox();
  if (libModalEl && !libModalEl.hidden) {
    renderLibraryModalList();
  }
}

async function refreshLibraryUI() {
  libraryItems = await libListDramas();
  renderLibraryUI();
}

async function switchToDramaById(id, { userGesture = true } = {}) {
  const rec = libraryItems.find((x) => x.id === id);
  if (!rec) return false;
  if (rec.id === currentDramaId && DATA.length) return true;

  if (currentDramaName && currentDramaName !== "__default__" && DATA.length) {
    saveProjectPosition(currentDramaName, curEpIdx, curSegIdx);
  }
  transStatusEl.textContent = `📚 正在载入《${rec.name}》...`;
  const res = await requestDramaEntries(rec, {
    requestPermission: userGesture,
    readDirFn: readEntriesFromDirectoryHandle
  });
  if (!res.ok) {
    if (res.needsPermission && userGesture) {
      showOsd("⚠️ 未授予本地文件夹读取权限，无法打开该剧");
    } else if (res.error) {
      alert(res.error);
    }
    renderEmptyResumeBox();
    return false;
  }
  const loaded = await loadEntries(res.entries, res.rootLabel || rec.name, {
    skipSave: true,
    existingDramaId: rec.id
  });
  if (loaded) showOsd(`📺 已切换至《${rec.name}》`);
  return loaded;
}

function resetJianyingSessionStateForDramaChange(nextEpCount = 0) {
  if (typeof browserRenderJob !== "undefined" && browserRenderJob) {
    if (["running", "pausing", "paused"].includes(browserRenderJob.status)) {
      browserRenderJob.cancelRequested = true;
      browserRenderJob.status = "cancelled";
    }
    browserRenderJob = null;
  }
  if (typeof jyOrderedClips !== "undefined") jyOrderedClips = [];
  if (typeof jyBatchEpisodes !== "undefined") jyBatchEpisodes = [];
  if (typeof jyBatchTimelineDetailsKey !== "undefined") jyBatchTimelineDetailsKey = "";
  if (typeof jyRenderActiveJob !== "undefined") jyRenderActiveJob = null;
  if (typeof jyRenderTimelines !== "undefined") jyRenderTimelines = [];
  if (typeof jyRenderSelectedIds !== "undefined") jyRenderSelectedIds = new Set();
  if (typeof jyRenderSelectedProjectKey !== "undefined") jyRenderSelectedProjectKey = "";
  if (typeof jyRenderSelectionTouched !== "undefined") jyRenderSelectionTouched = false;
  if (typeof jyBatchEpCountEl !== "undefined" && jyBatchEpCountEl) {
    jyBatchEpCountEl.textContent = String(nextEpCount || 0);
  }
  if (typeof jyResultBoxEl !== "undefined" && jyResultBoxEl) {
    jyResultBoxEl.hidden = true;
    jyResultBoxEl.innerHTML = "";
  }
  if (typeof btnJyRunExport !== "undefined" && btnJyRunExport) {
    btnJyRunExport.disabled = false;
  }
}

async function deleteDramasByIds(ids, { alsoClearNotes = false } = {}) {
  const idSet = new Set(ids || []);
  if (!idSet.size) return;
  let removedActive = false;
  for (const id of idSet) {
    const rec = libraryItems.find((x) => x.id === id);
    await libDeleteDrama(id);
    if (alsoClearNotes && rec && rec.name) {
      clearProjectNotes(rec.name);
    }
    if (id === currentDramaId) removedActive = true;
  }
  await refreshLibraryUI();

  if (removedActive) {
    if (typeof cancelFullDramaTranslation === "function") cancelFullDramaTranslation();
    activeObjectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_e) {} });
    activeObjectUrls = [];
    liveCache = {};
    player.pause();
    player.removeAttribute("src");
    player.dataset.activeSrc = "";
    DATA = [];
    currentDramaId = "";
    currentDramaName = "__default__";
    flags = {};
    approvals = [];
    trims = {};
    reviews = {};
    scriptEdits = {};
    glossaryEntries = [];
    editingCueKey = null;
    resetJianyingSessionStateForDramaChange(0);
    updateNoteCounts();
    document.getElementById("app-title").textContent = "短剧实时听译审片台";
    document.title = "短剧实时听译审片台";
    document.getElementById("empty-title").textContent = "把短剧文件夹或 MP4 视频直接拖进来，立即实时听译";
    document.getElementById("empty-sub").innerHTML =
      "纯谷歌浏览器端运行 · 免装 Python / 免装扩展 · <b>视频 100% 本地解析绝不上传</b>。<br>首次听译自动下载 Whisper 模型并永久缓存在浏览器中，后续秒开！";
    updateStats();
    loadCurrent();
    if (libraryItems.length) {
      const next = libraryItems[0];
      const perm = await checkDramaPermission(next);
      if (perm === "granted") {
        await switchToDramaById(next.id, { userGesture: false });
      }
    }
  }
  showOsd(`🗑 已移除 ${idSet.size} 部剧集`);
}

async function loadEntries(entries, rootLabel = "", { persistSource = null, existingDramaId = "", skipSave = false } = {}) {
  if (typeof cancelFullDramaTranslation === "function") cancelFullDramaTranslation();
  else if (typeof cancelEpisodePretranslate === "function") cancelEpisodePretranslate();
  const parsed = await parseFileEntries(entries, rootLabel);
  if (!parsed.ok) {
    alert(parsed.error || "未能解析出视频文件");
    return false;
  }
  activeObjectUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_e) {} });
  activeObjectUrls = parsed.objectUrls || [];
  liveCache = {};
  DATA = parsed.episodes || [];
  resetJianyingSessionStateForDramaChange(DATA.length);
  currentDramaName = parsed.rootName || "本地短剧视频";
  flags = loadProjectFlags(currentDramaName);
  approvals = loadProjectApprovals(currentDramaName);
  trims = loadProjectTrims(currentDramaName);
  reviews = loadProjectReviews(currentDramaName);
  scriptEdits = loadProjectScriptEdits(currentDramaName);
  glossaryEntries = loadProjectGlossary(currentDramaName);
  syncAdvancedAsrSettingsUi();
  editingCueKey = null;
  if (typeof exitAbCompare === "function") exitAbCompare();
  DATA.forEach((ep) => {
    (ep.segments || []).forEach((seg) => {
      if (Array.isArray(scriptEdits[seg.segment_id])) {
        seg.dialogues = scriptEdits[seg.segment_id];
      }
    });
  });
  const hasAnyScript = DATA.some((ep) => (ep.segments || []).some((seg) => seg.dialogues && seg.dialogues.length));
  if (subSourceSel.value === "script" && !hasAnyScript) {
    subSourceSel.value = "live";
    try { localStorage.setItem(KEYS.subSource, "live"); } catch (_e) {}
    showOsd("🎧 本剧无外挂剧本，已自动开启实时听译");
  }
  updateNoteCounts();
  document.getElementById("app-title").textContent = `《${currentDramaName}》实时听译审片`;
  document.title = `《${currentDramaName}》实时听译审片`;
  updateStats();

  const epCount = DATA.length;
  const segCount = DATA.reduce((sum, e) => sum + (e.ready_segments || e.total_segments || 0), 0);
  const totalBytes = (entries || []).reduce((sum, e) => sum + Number((e && e.file && e.file.size) || 0), 0);

  if (!skipSave) {
    const savePayload = {
      existingId: existingDramaId || "",
      name: currentDramaName,
      epCount,
      segCount,
      totalBytes
    };
    if (persistSource && persistSource.kind === "dir_handle") {
      savePayload.kind = "dir_handle";
      savePayload.dirHandle = persistSource.dirHandle;
    } else if (persistSource && persistSource.kind === "file_handles") {
      savePayload.kind = "file_handles";
      savePayload.fileHandles = persistSource.fileHandles;
    } else {
      savePayload.kind = "file_blobs";
      savePayload.blobEntries = entries;
    }
    const saved = await libSaveDrama(savePayload);
    if (saved.ok && saved.record) {
      currentDramaId = saved.record.id;
      setActiveDramaId(currentDramaId);
    } else {
      currentDramaId = "";
      if (saved.skippedReason === "too_large" || saved.skippedReason === "quota") {
        showOsd("⚠️ 散片超过 300MB 缓存上限，当前会话可正常观看；改用「📂 打开文件夹」可不限体积永久保留");
      }
    }
    await refreshLibraryUI();
  } else {
    currentDramaId = existingDramaId || "";
    if (currentDramaId) {
      setActiveDramaId(currentDramaId);
      await libTouchDrama(currentDramaId);
    }
    await refreshLibraryUI();
  }

  const savedPos = loadProjectPosition(currentDramaName);
  let startEp = DATA.findIndex((e) => e.ready_segments > 0);
  let startSeg = 0;
  if (savedPos && savedPos.ep >= 0 && savedPos.ep < DATA.length) {
    startEp = savedPos.ep;
    const sLen = (DATA[startEp].segments || []).length;
    if (savedPos.seg >= 0 && savedPos.seg < sLen) startSeg = savedPos.seg;
  }
  selectEpisode(startEp >= 0 ? startEp : 0, startSeg);
  if (typeof scheduleAutoFullDramaTranslation === "function") {
    scheduleAutoFullDramaTranslation({ delayMs: 280 });
  }
  return true;
}

// ===== File Pickers & Drag-Drop =====
const folderPickerEl = document.getElementById("folder-picker");
const filesPickerEl = document.getElementById("files-picker");

async function openFolderDialog() {
  if (typeof window.showDirectoryPicker === "function") {
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: "read" });
      transStatusEl.textContent = "正在扫描文件夹与分镜字幕...";
      const entries = await readEntriesFromDirectoryHandle(dirHandle);
      await loadEntries(entries, dirHandle.name, { persistSource: { kind: "dir_handle", dirHandle } });
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  folderPickerEl.click();
}

document.getElementById("btn-open-folder").onclick = openFolderDialog;
document.getElementById("btn-empty-folder").onclick = openFolderDialog;
document.getElementById("btn-open-files").onclick = () => filesPickerEl.click();
document.getElementById("btn-empty-files").onclick = () => filesPickerEl.click();

document.getElementById("btn-open-library").onclick = () => {
  refreshLibraryUI();
  libModalEl.hidden = false;
};
document.getElementById("btn-library-top").onclick = () => {
  refreshLibraryUI();
  libModalEl.hidden = false;
};
document.getElementById("btn-close-library").onclick = () => { libModalEl.hidden = true; };
libModalEl.onclick = (e) => { if (e.target === libModalEl) libModalEl.hidden = true; };
document.getElementById("btn-lib-del-selected").onclick = () => {
  const ids = Array.from(libModalListEl.querySelectorAll(".lib-row-chk:checked")).map((c) => c.dataset.id).filter(Boolean);
  if (!ids.length) {
    alert("请先勾选至少一部要移除的剧集。");
    return;
  }
  if (!confirm(`确定从剧集库移除选中的 ${ids.length} 部剧集吗？（不会删除电脑硬盘上的原视频）`)) return;
  deleteDramasByIds(ids, { alsoClearNotes: Boolean(chkLibDelNotesEl && chkLibDelNotesEl.checked) });
};

folderPickerEl.onchange = async (e) => {
  const entries = readEntriesFromFileList(e.target.files);
  e.target.value = "";
  if (entries.length) await loadEntries(entries);
};

filesPickerEl.onchange = async (e) => {
  const entries = readEntriesFromFileList(e.target.files);
  e.target.value = "";
  if (entries.length) await loadEntries(entries, deriveStandaloneDramaName(entries));
};

const dropOverlay = document.getElementById("drop-overlay");
const dropOverlayTitleEl = document.getElementById("drop-overlay-title");
const dropOverlaySubEl = document.getElementById("drop-overlay-sub");
const libDropZoneEl = document.getElementById("lib-drop-zone");
let dragDepth = 0;

function isFileDragEvent(e) {
  const dt = e && e.dataTransfer;
  if (!dt) return false;
  const types = Array.from(dt.types || []);
  return types.includes("Files") || (dt.items && dt.items.length > 0 && Array.from(dt.items).some((it) => it.kind === "file"));
}

if (libDropZoneEl) {
  libDropZoneEl.onclick = openFolderDialog;
  libDropZoneEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openFolderDialog();
    }
  });
  libDropZoneEl.addEventListener("dragenter", () => libDropZoneEl.classList.add("dragover"));
  libDropZoneEl.addEventListener("dragleave", () => libDropZoneEl.classList.remove("dragover"));
  libDropZoneEl.addEventListener("drop", () => libDropZoneEl.classList.remove("dragover"));
}

document.addEventListener("dragenter", (e) => {
  if (!isFileDragEvent(e)) return;
  e.preventDefault();
  dragDepth++;
  if (dropOverlayTitleEl) dropOverlayTitleEl.textContent = "松开即可自动识别短剧文件夹并创建剧集";
  if (dropOverlaySubEl) dropOverlaySubEl.textContent = "支持单部短剧目录、多部短剧一起拖入、或散片 MP4（自动解析分集 / 多版本 / 字幕 / 剧本）";
  dropOverlay.hidden = false;
});
document.addEventListener("dragover", (e) => {
  if (!isFileDragEvent(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
});
document.addEventListener("dragleave", () => {
  if (dragDepth <= 0) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
document.addEventListener("drop", async (e) => {
  if (!isFileDragEvent(e)) return;
  e.preventDefault();
  dragDepth = 0;
  // CRITICAL: Snapshot DataTransfer items/handles synchronously BEFORE any await!
  const snapshot = snapshotDataTransfer(e.dataTransfer);
  if (libDropZoneEl) libDropZoneEl.classList.remove("dragover");
  if (dropOverlayTitleEl) dropOverlayTitleEl.textContent = "⏳ 正在扫描拖入的短剧目录并创建剧集...";
  if (dropOverlaySubEl) dropOverlaySubEl.textContent = "自动匹配分集、多版本 (_v2/_v3)、字幕与剧本中";
  dropOverlay.hidden = false;

  try {
    const dramas = await resolveDroppedDramas(snapshot);
    dropOverlay.hidden = true;
    if (!dramas.length) {
      showOsd("⚠️ 未在拖入内容中识别到支持的视频文件 (.mp4/.mov/.webm/.m4v)");
      return;
    }

    if (dramas.length === 1) {
      const d = dramas[0];
      const label = d.rootLabel || deriveStandaloneDramaName(d.entries);
      const ok = await loadEntries(d.entries, label, { persistSource: d.persistSource });
      if (ok) {
        const segTotal = DATA.reduce((sum, ep) => sum + (ep.ready_segments || ep.total_segments || 0), 0);
        showOsd(`📂 已自动识别并创建短剧《${currentDramaName}》（${DATA.length} 集 · ${segTotal} 场）`);
      }
      return;
    }

    // Multiple drama folders dropped at once: save each into the persistent library and open the first!
    let createdCount = 0;
    let firstRec = null;
    for (let i = 0; i < dramas.length; i++) {
      const d = dramas[i];
      const label = d.rootLabel || deriveStandaloneDramaName(d.entries);
      if (i === 0) {
        const ok = await loadEntries(d.entries, label, { persistSource: d.persistSource });
        if (ok) createdCount++;
      } else {
        const parsed = await parseFileEntries(d.entries, label);
        (parsed.objectUrls || []).forEach((u) => { try { URL.revokeObjectURL(u); } catch (_err) {} });
        if (!parsed.ok) continue;
        const epCnt = (parsed.episodes || []).length;
        const segCnt = (parsed.episodes || []).reduce((s, ep) => s + (ep.ready_segments || ep.total_segments || 0), 0);
        const totalBytes = (d.entries || []).reduce((s, it) => s + Number((it && it.file && it.file.size) || 0), 0);
        const savePayload = {
          name: parsed.rootName || label || "本地短剧视频",
          epCount: epCnt,
          segCount: segCnt,
          totalBytes
        };
        if (d.persistSource && d.persistSource.kind === "dir_handle") {
          savePayload.kind = "dir_handle";
          savePayload.dirHandle = d.persistSource.dirHandle;
        } else if (d.persistSource && d.persistSource.kind === "file_handles") {
          savePayload.kind = "file_handles";
          savePayload.fileHandles = d.persistSource.fileHandles;
        } else {
          savePayload.kind = "file_blobs";
          savePayload.blobEntries = d.entries;
        }
        const saved = await libSaveDrama(savePayload);
        if (saved.ok) {
          createdCount++;
          if (!firstRec) firstRec = saved.record;
        }
      }
    }
    await refreshLibraryUI();
    showOsd(`📂 已批量识别并创建 ${createdCount} 部短剧剧集！`);
  } catch (err) {
    dropOverlay.hidden = true;
    showOsd(`⚠️ 拖拽识别剧集失败：${err.message || err}`);
  }
});

// ===== Controls & Events =====
function syncAbPlayer(forceTime = false) {
  if (!abCompareActive || !playerB || !playerB.src) return;
  if (Math.abs(playerB.playbackRate - player.playbackRate) > 0.01) {
    playerB.playbackRate = player.playbackRate;
  }
  const t = Math.min(Math.max(0, player.currentTime || 0), Math.max(0, (playerB.duration || 9999) - 0.05));
  if (forceTime || Math.abs((playerB.currentTime || 0) - t) > 0.22) {
    try { playerB.currentTime = t; } catch (_e) {}
  }
}

player.addEventListener("timeupdate", () => {
  if (uxStudio) uxStudio.checkAbLoopTick();
  if (!isScrubbing) {
    updateActiveDialogue();
    if (typeof updateTimelinePlayhead === "function") updateTimelinePlayhead();
  }
  syncAbPlayer(false);
});
player.addEventListener("loadedmetadata", () => {
  if (typeof resetFpsDetection === "function") resetFpsDetection();
  updateActiveDialogue();
  if (typeof renderTimelinePins === "function") renderTimelinePins();
});
player.addEventListener("seeked", () => {
  if (typeof onPlayerSeekedScrub === "function") onPlayerSeekedScrub();
  const displayT = isScrubbing && scrubDisplayTime !== null ? scrubDisplayTime : null;
  updateActiveDialogue({ forceScroll: true, timeOverride: displayT });
  if (typeof updateTimelinePlayhead === "function") updateTimelinePlayhead(displayT);
  syncAbPlayer(true);
});
player.addEventListener("play", () => {
  if (typeof startPlayheadRaf === "function") startPlayheadRaf();
  if (typeof startFpsProbe === "function") startFpsProbe();
  if (abCompareActive && playerB && playerB.src) {
    syncAbPlayer(true);
    playerB.play().catch(() => {});
  }
});
player.addEventListener("pause", () => {
  if (typeof stopPlayheadRaf === "function") stopPlayheadRaf();
  if (abCompareActive && playerB) playerB.pause();
});
player.addEventListener("ratechange", () => {
  if (abCompareActive && playerB) playerB.playbackRate = player.playbackRate;
});

function pauseAutoScrollByUser() {
  manualScrollPauseUntil = Date.now() + 5000;
  if (btnJumpActiveCueEl && document.querySelector("#cur-dialogues .dlg-line.active")) {
    btnJumpActiveCueEl.hidden = false;
  }
}

[dlgBoxEl, dlgBoxEl ? dlgBoxEl.closest(".seg-info") : null].filter(Boolean).forEach((el) => {
  el.addEventListener("wheel", pauseAutoScrollByUser, { passive: true });
  el.addEventListener("touchmove", pauseAutoScrollByUser, { passive: true });
  el.addEventListener("pointerdown", (e) => {
    if (e.offsetX > el.clientWidth - 16) pauseAutoScrollByUser();
  });
});

if (btnJumpActiveCueEl) {
  btnJumpActiveCueEl.onclick = () => {
    manualScrollPauseUntil = 0;
    updateActiveDialogue({ forceScroll: true });
  };
}
player.addEventListener("ended", () => {
  if (typeof stopPlayheadRaf === "function") stopPlayheadRaf();
  subOverlay.style.display = "none";
  if (document.getElementById("loop-one").checked) return;
  if (!document.getElementById("auto-next").checked) return;
  const ep = DATA[curEpIdx];
  if (!ep) return;
  if (curSegIdx + 1 < ep.segments.length) {
    if (ep.segments[curSegIdx + 1].available) selectSegment(curSegIdx + 1);
  } else if (document.getElementById("cross-ep").checked && curEpIdx + 1 < DATA.length) {
    if (DATA[curEpIdx + 1].segments[0].available) selectEpisode(curEpIdx + 1, 0);
  }
});

subSourceSel.onchange = async () => {
  try { localStorage.setItem(KEYS.subSource, subSourceSel.value); } catch (_e) {}
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (seg && ["live", "compare", "ext_raw"].includes(subSourceSel.value)) {
    await runLiveTranscribe(seg, { force: false, prefetch: false });
  }
  if (["script", "compare"].includes(subSourceSel.value)) {
    await translateScriptDialoguesIfNeeded();
  }
  loadCurrent(true);
};

subModeSel.onchange = () => {
  try { localStorage.setItem(KEYS.subMode, subModeSel.value); } catch (_e) {}
  updateActiveDialogue();
};

targetLangSel.onchange = async () => {
  try { localStorage.setItem(KEYS.targetLang, targetLangSel.value); } catch (_e) {}
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  const entry = getLiveEntry(seg);
  if (entry && entry.items && entry.items.length && subSourceSel.value !== "ext_raw") {
    transStatusEl.textContent = `🌐 正在切换实时译文至 ${targetLangSel.value}...`;
    await translateLiveEntry(entry, targetLangSel.value);
    syncVideoVttTrack(entry.items, subSourceSel.value);
  }
  if (["script", "compare"].includes(subSourceSel.value)) {
    await translateScriptDialoguesIfNeeded();
  }
  loadCurrent(true);
  if (isAutoFullDramaTransEnabled() && DATA.length) {
    scheduleAutoFullDramaTranslation({ delayMs: 120 });
  }
};

asrLangSel.onchange = () => {
  try { localStorage.setItem(KEYS.asrLang, asrLangSel.value); } catch (_e) {}
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (seg && ["live", "compare", "ext_raw"].includes(subSourceSel.value)) {
    runLiveTranscribe(seg, { force: false, prefetch: false });
  }
  if (isAutoFullDramaTransEnabled() && DATA.length) {
    scheduleAutoFullDramaTranslation({ delayMs: 180 });
  }
};

modelSel.onchange = () => {
  try { localStorage.setItem(KEYS.model, modelSel.value); } catch (_e) {}
  initWhisperModel().then(() => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    if (seg && ["live", "compare", "ext_raw"].includes(subSourceSel.value)) {
      runLiveTranscribe(seg, { force: false, prefetch: false });
    }
  }).catch(() => {});
};

mirrorEl.onchange = () => {
  try { localStorage.setItem(KEYS.mirror, mirrorEl.checked ? "1" : "0"); } catch (_e) {}
};

document.getElementById("btn-preload-model").onclick = () => {
  initWhisperModel().catch((err) => alert(`模型加载失败：${err.message}\n若国内网络访问 Hugging Face 较慢，可勾选「国内镜像」重试。`));
};

document.getElementById("btn-retranscribe").onclick = () => {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) return;
  if (subSourceSel.value === "script") {
    subSourceSel.value = (seg.dialogues && seg.dialogues.length) ? "compare" : "live";
    try { localStorage.setItem(KEYS.subSource, subSourceSel.value); } catch (_e) {}
  }
  runLiveTranscribe(seg, { force: true, prefetch: false });
};

// ===== Unified Export Path Chooser Dialog (Single & Batch Exports) =====
const RECENT_EXPORT_DIRS_KEY = "drama_web_recent_export_dirs_v1";
const exportPathModalEl = document.getElementById("export-path-modal");
const expPathTitleEl = document.getElementById("exp-path-title");
const expPathDescEl = document.getElementById("exp-path-desc");
const expPathDirSecEl = document.getElementById("exp-path-dir-section");
const expPathDirInputEl = document.getElementById("exp-path-dir-input");
const btnExpPathBrowse = document.getElementById("btn-exp-path-browse");
const expPathChipsEl = document.getElementById("exp-path-chips");
const expPathFileSecEl = document.getElementById("exp-path-file-section");
const expPathFileInputEl = document.getElementById("exp-path-filename-input");
const expPathFileHintEl = document.getElementById("exp-path-file-hint");
const btnExpSavePicker = document.getElementById("btn-exp-save-picker");
const btnExpDirExtract = document.getElementById("btn-exp-dir-extract");
const btnExpDefaultDl = document.getElementById("btn-exp-default-dl");
const expPathDirFooterEl = document.getElementById("exp-path-dir-footer");
const btnExpDirConfirm = document.getElementById("btn-exp-dir-confirm");
const btnExpPathClose = document.getElementById("btn-exp-path-close");
const btnExpPathCancel = document.getElementById("btn-exp-path-cancel");

let activeExportPathResolve = null;

function loadRecentExportDirs() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_EXPORT_DIRS_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((x) => typeof x === "string" && x.trim()) : [];
  } catch (_e) {
    return [];
  }
}

function rememberExportDir(dirPath) {
  const clean = String(dirPath || "").trim();
  if (!clean) return;
  try {
    const next = [clean, ...loadRecentExportDirs().filter((x) => x !== clean)].slice(0, 6);
    localStorage.setItem(RECENT_EXPORT_DIRS_KEY, JSON.stringify(next));
  } catch (_e) {}
}

function sanitizeExportFilenameInput(rawName, fallbackName) {
  const clean = String(rawName || "").trim().replace(/[\\/:*?"<>|]+/g, "_");
  if (!clean) return fallbackName;
  const dotIdx = fallbackName.lastIndexOf(".");
  if (dotIdx > 0) {
    const ext = fallbackName.slice(dotIdx);
    if (!clean.toLowerCase().endsWith(ext.toLowerCase())) {
      return `${clean}${ext}`;
    }
  }
  return clean;
}

function closeExportPathPrompt(result = null) {
  if (exportPathModalEl) exportPathModalEl.hidden = true;
  const resolver = activeExportPathResolve;
  activeExportPathResolve = null;
  if (btnExpPathBrowse) btnExpPathBrowse.onclick = null;
  if (btnExpDirConfirm) btnExpDirConfirm.onclick = null;
  if (btnExpSavePicker) btnExpSavePicker.onclick = null;
  if (btnExpDirExtract) btnExpDirExtract.onclick = null;
  if (btnExpDefaultDl) btnExpDefaultDl.onclick = null;
  if (btnExpPathClose) btnExpPathClose.onclick = null;
  if (btnExpPathCancel) btnExpPathCancel.onclick = null;
  if (exportPathModalEl) exportPathModalEl.onclick = null;
  if (expPathDirInputEl) expPathDirInputEl.onkeydown = null;
  if (expPathFileInputEl) expPathFileInputEl.onkeydown = null;
  if (resolver) resolver(result);
}

async function writeBlobToFileHandle(fileHandle, blob) {
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    try { await writable.abort(); } catch (_e) {}
    throw err;
  }
}

async function writeEntriesToDirHandle(dirHandle, entries) {
  if (typeof dirHandle.queryPermission === "function") {
    let st = await dirHandle.queryPermission({ mode: "readwrite" });
    if (st !== "granted" && typeof dirHandle.requestPermission === "function") {
      st = await dirHandle.requestPermission({ mode: "readwrite" });
    }
    if (st !== "granted") {
      throw new Error(`未获得目录「${dirHandle.name || ""}」写入权限。`);
    }
  }
  const writtenNames = [];
  for (const entry of entries || []) {
    const safeName = String(entry.name || "export.txt").replace(/[\\/:*?"<>|]/g, "_");
    const fh = await dirHandle.getFileHandle(safeName, { create: true });
    const writable = await fh.createWritable();
    try {
      await writable.write(entry.content instanceof Uint8Array ? entry.content : String(entry.content || ""));
      await writable.close();
    } catch (err) {
      try { await writable.abort(); } catch (_e) {}
      throw err;
    }
    writtenNames.push(safeName);
  }
  return writtenNames;
}

function triggerClassicBlobDownload(blob, fileName) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 600);
}

function buildExportDirPresets(projName, currentDir = "") {
  const presets = [];
  const push = (label, dirPath) => {
    const clean = String(dirPath || "").trim();
    if (!clean || presets.some((p) => p.dirPath === clean)) return;
    presets.push({ label, dirPath: clean });
  };
  if (currentDir) push("当前填写", currentDir);
  if (typeof defaultDesktopOutputDir === "function") {
    push("默认桌面成片目录", defaultDesktopOutputDir(projName));
  }
  const desktopRoot = (jyHealthData && jyHealthData.online && jyHealthData.defaultDesktopDir)
    ? String(jyHealthData.defaultDesktopDir).replace(/[\\/]+$/, "")
    : (isWindowsClient() ? "C:\\Users\\Administrator\\Desktop" : "~/Desktop");
  push("桌面根目录", desktopRoot);
  loadRecentExportDirs().forEach((d, idx) => push(`最近 #${idx + 1}`, d));
  return presets.slice(0, 6);
}

function openExportDirPrompt({
  title = "📁 选择导出目标路径",
  summary = "请确认或浏览选择要导出到的目标文件夹路径：",
  defaultDir = "",
  presets = []
} = {}) {
  if (!exportPathModalEl) return Promise.resolve(defaultDir || null);
  if (activeExportPathResolve) closeExportPathPrompt(null);

  return new Promise((resolve) => {
    activeExportPathResolve = resolve;
    if (expPathTitleEl) expPathTitleEl.textContent = title;
    if (expPathDescEl) expPathDescEl.textContent = summary;
    if (expPathDirSecEl) expPathDirSecEl.hidden = false;
    if (expPathFileSecEl) expPathFileSecEl.hidden = true;
    if (expPathDirFooterEl) expPathDirFooterEl.hidden = false;
    if (expPathDirInputEl) expPathDirInputEl.value = defaultDir || "";

    if (expPathChipsEl) {
      expPathChipsEl.innerHTML = (presets || [])
        .map((p) => `<button type="button" class="exp-chip" data-dir="${escHtml(p.dirPath)}" title="${escHtml(p.dirPath)}">${escHtml(p.label)}：${escHtml(p.dirPath)}</button>`)
        .join("");
      expPathChipsEl.querySelectorAll(".exp-chip").forEach((chip) => {
        chip.onclick = () => {
          if (expPathDirInputEl) {
            expPathDirInputEl.value = chip.dataset.dir || "";
            expPathDirInputEl.focus();
          }
        };
      });
    }

    const doConfirm = () => {
      const val = (expPathDirInputEl ? expPathDirInputEl.value : "").trim();
      if (!val) {
        alert("请填写或浏览选择有效的目标导出路径。");
        if (expPathDirInputEl) expPathDirInputEl.focus();
        return;
      }
      rememberExportDir(val);
      closeExportPathPrompt(val);
    };

    if (btnExpDirConfirm) btnExpDirConfirm.onclick = doConfirm;
    if (btnExpPathClose) btnExpPathClose.onclick = () => closeExportPathPrompt(null);
    if (btnExpPathCancel) btnExpPathCancel.onclick = () => closeExportPathPrompt(null);
    exportPathModalEl.onclick = (e) => {
      if (e.target === exportPathModalEl) closeExportPathPrompt(null);
    };
    if (expPathDirInputEl) {
      expPathDirInputEl.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          doConfirm();
        }
      };
    }

    if (btnExpPathBrowse) {
      btnExpPathBrowse.onclick = async () => {
        const orig = btnExpPathBrowse.textContent;
        btnExpPathBrowse.disabled = true;
        btnExpPathBrowse.textContent = "⏳ 打开中...";
        try {
          const picked = await pickDirectoryViaBridge({
            title: "选择成片导出文件夹",
            initialDir: (expPathDirInputEl ? expPathDirInputEl.value : "").trim()
          });
          if (picked && !picked.cancelled && picked.path && expPathDirInputEl) {
            expPathDirInputEl.value = picked.path;
            rememberExportDir(picked.path);
          }
        } catch (err) {
          showOsd(`⚠️ ${err && err.message ? err.message : "未能打开系统选框，请直接粘贴文件夹路径"}`);
        } finally {
          btnExpPathBrowse.disabled = false;
          btnExpPathBrowse.textContent = orig;
        }
      };
    }

    exportPathModalEl.hidden = false;
    requestAnimationFrame(() => {
      if (expPathDirInputEl) expPathDirInputEl.focus();
    });
  });
}

function openExportFilePrompt({
  title = "📁 选择导出保存路径",
  summary = "请选择文件保存位置或导出文件夹：",
  defaultFileName = "export.txt",
  mimeType = "application/octet-stream",
  acceptExt = "",
  allowFolderExtract = false
} = {}) {
  if (!exportPathModalEl) {
    return Promise.resolve({ mode: "download", fileName: defaultFileName });
  }
  if (activeExportPathResolve) closeExportPathPrompt(null);

  return new Promise((resolve) => {
    activeExportPathResolve = resolve;
    const hasSavePicker = typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";
    const hasDirPicker = typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

    if (expPathTitleEl) expPathTitleEl.textContent = title;
    if (expPathDescEl) expPathDescEl.textContent = summary;
    if (expPathDirSecEl) expPathDirSecEl.hidden = true;
    if (expPathFileSecEl) expPathFileSecEl.hidden = false;
    if (expPathDirFooterEl) expPathDirFooterEl.hidden = true;
    if (expPathFileInputEl) expPathFileInputEl.value = defaultFileName;
    if (expPathFileHintEl) {
      expPathFileHintEl.textContent = hasSavePicker
        ? "点击下方按钮将弹出系统保存窗口（访达 / Windows 资源管理器），由你选择要保存到哪个路径。"
        : "当前浏览器不支持系统「另存为」路径选择框，将保存至浏览器默认下载目录（推荐使用 Chrome / Edge）。";
    }

    if (btnExpSavePicker) {
      btnExpSavePicker.hidden = !hasSavePicker;
    }
    if (btnExpDirExtract) {
      btnExpDirExtract.hidden = !(allowFolderExtract && hasDirPicker);
    }
    if (btnExpDefaultDl) {
      btnExpDefaultDl.className = hasSavePicker ? "" : "primary";
    }

    if (btnExpPathClose) btnExpPathClose.onclick = () => closeExportPathPrompt(null);
    exportPathModalEl.onclick = (e) => {
      if (e.target === exportPathModalEl) closeExportPathPrompt(null);
    };

    if (btnExpSavePicker) {
      btnExpSavePicker.onclick = async () => {
        const chosenName = sanitizeExportFilenameInput(
          expPathFileInputEl ? expPathFileInputEl.value : "",
          defaultFileName
        );
        const pickerOpts = { suggestedName: chosenName };
        if (acceptExt) {
          pickerOpts.types = [{
            description: title,
            accept: { [mimeType || "application/octet-stream"]: [acceptExt] }
          }];
        }
        try {
          const handle = await window.showSaveFilePicker(pickerOpts);
          closeExportPathPrompt({
            mode: "file_picker",
            fileName: (handle && handle.name) || chosenName,
            fileHandle: handle
          });
        } catch (err) {
          if (err && err.name === "AbortError") {
            if (expPathFileHintEl) {
              expPathFileHintEl.textContent = "ℹ️ 已取消系统保存窗口，可再次点击上方按钮选择路径或改用默认下载。";
            }
            return;
          }
          if (expPathFileHintEl) {
            expPathFileHintEl.textContent = `⚠️ 打开系统保存窗口失败（${err.message || err}），可点击下方保存至默认下载目录。`;
          }
        }
      };
    }

    if (btnExpDirExtract) {
      btnExpDirExtract.onclick = async () => {
        try {
          const dirHandle = await window.showDirectoryPicker({ id: "jy-offline-extract-dir", mode: "readwrite" });
          closeExportPathPrompt({
            mode: "dir_extract",
            fileName: dirHandle.name || "所选文件夹",
            dirHandle
          });
        } catch (err) {
          if (err && err.name === "AbortError") {
            if (expPathFileHintEl) {
              expPathFileHintEl.textContent = "ℹ️ 已取消文件夹选择，请重新选择或改用其他保存方式。";
            }
            return;
          }
          if (expPathFileHintEl) {
            expPathFileHintEl.textContent = `⚠️ 打开文件夹选择失败：${err.message || err}`;
          }
        }
      };
    }

    const doDefaultDownload = () => {
      const chosenName = sanitizeExportFilenameInput(
        expPathFileInputEl ? expPathFileInputEl.value : "",
        defaultFileName
      );
      closeExportPathPrompt({ mode: "download", fileName: chosenName });
    };
    if (btnExpDefaultDl) btnExpDefaultDl.onclick = doDefaultDownload;
    if (expPathFileInputEl) {
      expPathFileInputEl.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (hasSavePicker && btnExpSavePicker) btnExpSavePicker.click();
          else doDefaultDownload();
        }
      };
    }

    exportPathModalEl.hidden = false;
    requestAnimationFrame(() => {
      if (hasSavePicker && btnExpSavePicker) btnExpSavePicker.focus();
      else if (expPathFileInputEl) expPathFileInputEl.focus();
    });
  });
}

async function exportBlobWithPathDialog({
  blob,
  defaultFileName,
  title = "📁 选择导出保存路径",
  summary = "请选择文件保存路径：",
  mimeType = "application/octet-stream",
  acceptExt = ""
}) {
  const pick = await openExportFilePrompt({
    title,
    summary,
    defaultFileName,
    mimeType,
    acceptExt,
    allowFolderExtract: false
  });
  if (!pick) return { cancelled: true };
  if (pick.mode === "file_picker" && pick.fileHandle) {
    await writeBlobToFileHandle(pick.fileHandle, blob);
    showOsd(`✅ 已保存至所选路径：${pick.fileName}`);
    return { cancelled: false, mode: "file_picker", fileName: pick.fileName };
  }
  triggerClassicBlobDownload(blob, pick.fileName);
  showOsd(`⬇️ 已导出至浏览器默认下载：${pick.fileName}`);
  return { cancelled: false, mode: "download", fileName: pick.fileName };
}

document.getElementById("btn-export-srt").onclick = async () => {
  const ep = DATA[curEpIdx];
  if (!ep) return;
  let offset = 0;
  let seq = 1;
  const mode = subModeSel.value;
  const tl = targetLangSel.value || "zh-CN";
  const chunks = [];
  ep.segments.forEach((seg) => {
    const dur = seg.duration || 10;
    const entry = getLiveEntry(seg);
    if (entry && entry.items && entry.items.length) {
      entry.items.forEach((it) => {
        const t0 = offset + Number(it.start || 0);
        const t1 = Math.max(t0 + 0.3, offset + Number(it.end || 0.3));
        const tr = getLiveItemTranslation(it, tl);
        const main = tr || it.text;
        const body = (mode === "zh" || !it.text || main === it.text) ? main : `${main}\n${it.text}`;
        chunks.push(`${seq++}\n${fmtSrtTime(t0)} --> ${fmtSrtTime(t1)}\n${body}\n`);
      });
    } else if (seg.dialogues && seg.dialogues.length) {
      seg.dialogues.forEach((d) => {
        const t0 = offset + d.start_ratio * dur;
        const t1 = Math.max(t0 + 0.3, offset + d.end_ratio * dur);
        const tr = resolveScriptTranslation(d);
        const main = (d.speaker ? `${d.speaker}: ` : "") + (tr || d.es);
        const body = (mode === "zh" || !d.es || main === d.es) ? main : `${main}\n${d.es}`;
        chunks.push(`${seq++}\n${fmtSrtTime(t0)} --> ${fmtSrtTime(t1)}\n${body}\n`);
      });
    }
    offset += dur;
  });
  if (!chunks.length) {
    alert("当前分集尚无实时听译或外挂台词结果可导出 .srt");
    return;
  }
  const blob = new Blob([chunks.join("\n")], { type: "text/plain;charset=utf-8" });
  await exportBlobWithPathDialog({
    blob,
    defaultFileName: `${ep.ep_code}_双语字幕.srt`,
    title: `📄 导出 ${ep.ep_code} 字幕 (.srt)`,
    summary: `共 ${seq - 1} 条字幕，请选择导出路径：`,
    mimeType: "text/plain",
    acceptExt: ".srt"
  });
};

const tabNoteRegen = document.getElementById("tab-note-regen");
const tabNoteApproval = document.getElementById("tab-note-approval");
const paneNoteRegen = document.getElementById("pane-note-regen");
const paneNoteApproval = document.getElementById("pane-note-approval");
const noteModeDescEl = document.getElementById("note-mode-desc");
const approvalTimeInput = document.getElementById("approval-time-input");
const approvalCatSel = document.getElementById("approval-cat");
const approvalInput = document.getElementById("approval-input");
const approvalScopeSel = document.getElementById("approval-scope");
const approvalListEl = document.getElementById("approval-list");
const btnExportFlags = document.getElementById("btn-export-flags");

function fmtClockTime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const m = Math.floor(s / 60);
  const rem = (s - m * 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${rem}`;
}

function parseClockTime(raw) {
  const txt = String(raw || "").trim();
  if (!txt) return 0;
  if (txt.includes(":")) {
    const parts = txt.split(":").map((x) => parseFloat(x));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 2) return Math.max(0, Number((parts[0] * 60 + parts[1]).toFixed(1)));
    if (parts.length === 3) return Math.max(0, Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(1)));
  }
  const v = parseFloat(txt);
  return Number.isFinite(v) && v >= 0 ? Number(v.toFixed(1)) : 0;
}

function updateNoteCounts() {
  const regenCount = Object.keys(flags).length;
  const apCount = approvals.length;
  const rEl = document.getElementById("regen-tab-count");
  const aEl = document.getElementById("approval-tab-count");
  if (rEl) rEl.textContent = regenCount;
  if (aEl) aEl.textContent = apCount;
  if (btnExportFlags) {
    const label = noteMode === "approval" ? "复制审批单" : "复制重生清单";
    const cnt = noteMode === "approval" ? apCount : regenCount;
    btnExportFlags.innerHTML = `${label} (<span id="flag-count">${cnt}</span>)`;
  }
}

function saveFlags() {
  saveProjectFlags(currentDramaName, flags);
  updateNoteCounts();
}

function saveApprovals() {
  const res = saveProjectApprovals(currentDramaName, approvals);
  if (res && res.strippedThumbs > 0) {
    showOsd(`ℹ️ 存储接近上限，已自动精简 ${res.strippedThumbs} 张旧截图保留文字批注`);
  }
  updateNoteCounts();
}

function setNoteMode(mode) {
  noteMode = mode === "approval" ? "approval" : "regen";
  try { localStorage.setItem(KEYS.noteMode, noteMode); } catch (_e) {}
  tabNoteRegen.classList.toggle("active", noteMode === "regen");
  tabNoteApproval.classList.toggle("active", noteMode === "approval");
  paneNoteRegen.hidden = noteMode !== "regen";
  paneNoteApproval.hidden = noteMode !== "approval";
  noteModeDescEl.textContent = noteMode === "approval" ? "给审片人逐秒打点" : "给生成师改片";
  updateNoteCounts();
  if (noteMode === "approval") {
    renderApprovalList();
  }
}

function clonePlain(obj) {
  return JSON.parse(JSON.stringify(obj || {}));
}

function captureReviewSnapshot(label) {
  const scriptBySeg = {};
  DATA.forEach((ep) => {
    (ep.segments || []).forEach((seg) => {
      if (seg && Array.isArray(seg.dialogues)) {
        scriptBySeg[seg.segment_id] = clonePlain(seg.dialogues);
      }
    });
  });
  return {
    label: String(label || "审片操作"),
    dramaName: currentDramaName,
    flags: clonePlain(flags),
    approvals: clonePlain(approvals),
    trims: clonePlain(trims),
    reviews: clonePlain(reviews),
    scriptEdits: clonePlain(scriptEdits),
    scriptBySeg
  };
}

function applyReviewSnapshot(snap) {
  if (!snap || snap.dramaName !== currentDramaName) return false;
  flags = clonePlain(snap.flags);
  approvals = Array.isArray(snap.approvals) ? clonePlain(snap.approvals) : [];
  trims = clonePlain(snap.trims);
  reviews = clonePlain(snap.reviews);
  scriptEdits = clonePlain(snap.scriptEdits);
  DATA.forEach((ep) => {
    (ep.segments || []).forEach((seg) => {
      if (snap.scriptBySeg && Array.isArray(snap.scriptBySeg[seg.segment_id])) {
        seg.dialogues = clonePlain(snap.scriptBySeg[seg.segment_id]);
      }
    });
  });
  saveFlags();
  saveApprovals();
  saveProjectTrims(currentDramaName, trims);
  saveProjectReviews(currentDramaName, reviews);
  saveProjectScriptEdits(currentDramaName, scriptEdits);
  loadCurrent(true);
  if (typeof updateTrimUI === "function") updateTrimUI();
  return true;
}

function pushUndoSnapshot(label) {
  undoStack.push(captureReviewSnapshot(label));
  if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
  redoStack.length = 0;
}

function performUndo() {
  if (!undoStack.length) {
    showOsd("ℹ️ 没有可撤销的审片操作");
    return false;
  }
  const snap = undoStack.pop();
  redoStack.push(captureReviewSnapshot(snap.label));
  if (redoStack.length > MAX_UNDO_STEPS) redoStack.shift();
  applyReviewSnapshot(snap);
  showOsd(`↶ 已撤销：${snap.label}`);
  return true;
}

function performRedo() {
  if (!redoStack.length) {
    showOsd("ℹ️ 没有可重做的审片操作");
    return false;
  }
  const snap = redoStack.pop();
  undoStack.push(captureReviewSnapshot(snap.label));
  if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
  applyReviewSnapshot(snap);
  showOsd(`↷ 已重做：${snap.label}`);
  return true;
}

function toggleApproveCurrentSegment() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) return;
  pushUndoSnapshot(`审片通过状态 (${seg.segment_id})`);
  if (reviews[seg.segment_id] === "approved") {
    reviews[seg.segment_id] = "seen";
    showOsd("↩️ 已取消本场审片通过标记");
  } else {
    reviews[seg.segment_id] = "approved";
    showOsd(`✅ ${seg.segment_id} 已标记审片通过`);
  }
  saveProjectReviews(currentDramaName, reviews);
  loadCurrent(true);
}

const btnApproveSeg = document.getElementById("btn-approve-seg");
if (btnApproveSeg) btnApproveSeg.onclick = toggleApproveCurrentSegment;

function toggleFlag() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) return;
  pushUndoSnapshot(`重跑标记 (${seg.segment_id})`);
  if (flags[seg.segment_id]) delete flags[seg.segment_id];
  else flags[seg.segment_id] = { note: flagNoteEl.value.trim(), title: seg.title };
  saveFlags();
  loadCurrent(true);
}

btnFlag.onclick = toggleFlag;
flagNoteEl.oninput = () => {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) return;
  if (flagNoteEl.value.trim() || flags[seg.segment_id]) {
    flags[seg.segment_id] = { note: flagNoteEl.value.trim(), title: seg.title };
    saveFlags();
    renderSidebar();
    renderSegList();
    btnFlag.className = "flag-active";
    btnFlag.textContent = "⚑ 已标记重跑（点击取消）";
  }
};

function renderRegenChips() {
  const box = document.getElementById("regen-chips");
  if (!box) return;
  const chips = (prefs.customChips && prefs.customChips.length)
    ? prefs.customChips
    : DEFAULT_PREFS.customChips;
  box.innerHTML = chips
    .map((c) => `<button type="button" class="chip-btn" data-chip="${escHtml(c)}">+ ${escHtml(c)}</button>`)
    .join("");
  box.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.onclick = () => {
      const ep = DATA[curEpIdx];
      const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
      if (!seg) {
        alert("请先加载视频再添加重生备注。");
        return;
      }
      const chip = btn.dataset.chip || "";
      const curVal = flagNoteEl.value.trim();
      const curT = (player.style.display !== "none" && (player.currentTime || 0) > 0)
        ? `${fmtClockTime(player.currentTime)} ${chip}`
        : chip;
      flagNoteEl.value = curVal ? `${curVal}；${curT}` : curT;
      flagNoteEl.oninput();
      showOsd(`🔄 已添重生标签：${chip}`);
    };
  });
}

function buildRegenReportText() {
  const keys = Object.keys(flags).sort();
  if (!keys.length) return "";
  return keys.map((k) => `- ${k}: ${flags[k].note || "需重跑"}`).join("\n");
}

function buildApprovalReportText() {
  if (!approvals.length) return "";
  const title = document.getElementById("app-title").textContent || "短剧审片";
  const byEp = {};
  approvals.forEach((a) => {
    const epk = a.epCode || "未分集";
    if (!byEp[epk]) byEp[epk] = [];
    byEp[epk].push(a);
  });
  const lines = [`【审片审批批注报告】${title}`];
  Object.keys(byEp).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).forEach((epk) => {
    lines.push(`\n=== ${epk} ===`);
    byEp[epk].forEach((a) => {
      const st = a.resolved ? "已解决" : "待修改";
      const au = a.author ? ` (${a.author})` : "";
      lines.push(`- [${a.segmentId} · ${fmtClockTime(a.timeSec)}] [${a.category}] [${st}]${au} ${a.comment}`);
    });
  });
  return lines.join("\n");
}

async function copyRegenList() {
  const txt = buildRegenReportText();
  if (!txt) {
    alert("当前未标记任何需重跑分场。");
    return;
  }
  try {
    await navigator.clipboard.writeText(txt);
    alert("已复制重生清单到剪贴板：\n\n" + txt);
  } catch (_e) {
    prompt("请复制以下重生清单：", txt);
  }
}

async function copyApprovalList() {
  const txt = buildApprovalReportText();
  if (!txt) {
    alert("当前还没有任何审批批注。");
    return;
  }
  try {
    await navigator.clipboard.writeText(txt);
    alert("已复制审批批注单到剪贴板：\n\n" + txt);
  } catch (_e) {
    prompt("请复制以下审批批注单：", txt);
  }
}

function captureCurrentTime(pauseVideo = false) {
  const sec = player.style.display !== "none" ? (player.currentTime || 0) : 0;
  approvalTimeInput.value = fmtClockTime(sec);
  if (pauseVideo && !player.paused) {
    player.pause();
  }
  return sec;
}

function jumpToApproval(item) {
  if (!item) return;
  let targetEp = -1;
  let targetSeg = -1;
  for (let ei = 0; ei < DATA.length; ei++) {
    const si = (DATA[ei].segments || []).findIndex((s) => s.segment_id === item.segmentId);
    if (si >= 0) {
      targetEp = ei;
      targetSeg = si;
      break;
    }
  }
  if (targetEp < 0) {
    alert(`当前未加载对应分场：${item.segmentId}`);
    return;
  }
  const seekAndPlay = () => {
    const dur = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : Infinity;
    player.currentTime = Math.min(dur, Math.max(0, Number(item.timeSec || 0)));
    player.play().catch(() => {});
    updateActiveDialogue();
    showOsd(`📍 定位 ${item.segmentId} @ ${fmtClockTime(item.timeSec)}`);
  };

  if (targetEp === curEpIdx && targetSeg === curSegIdx) {
    seekAndPlay();
    return;
  }
  if (targetEp !== curEpIdx) selectEpisode(targetEp, targetSeg);
  else selectSegment(targetSeg);
  if (player.readyState >= 1) {
    seekAndPlay();
  } else {
    player.addEventListener("loadedmetadata", seekAndPlay, { once: true });
  }
}

function transferApprovalToRegen(item) {
  if (!item) return;
  const line = `[${fmtClockTime(item.timeSec)}][${item.category}] ${item.comment}`;
  const prev = flags[item.segmentId] && flags[item.segmentId].note ? flags[item.segmentId].note.trim() : "";
  const nextNote = prev ? (prev.includes(line) ? prev : `${prev}\n${line}`) : line;
  flags[item.segmentId] = { note: nextNote, title: item.segTitle || item.segmentId };
  saveFlags();
  const ep = DATA[curEpIdx];
  const curSeg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (curSeg && curSeg.segment_id === item.segmentId) {
    flagNoteEl.value = nextNote;
    btnFlag.className = "flag-active";
    btnFlag.textContent = "⚑ 已标记重跑（点击取消）";
  }
  renderSidebar();
  renderSegList();
  showOsd(`🔄 已将 ${item.segmentId} @ ${fmtClockTime(item.timeSec)} 转入重生备注`);
}

function captureVideoFrameThumb() {
  try {
    if (player.style.display === "none" || !player.videoWidth || !player.videoHeight) return "";
    const maxW = 420;
    const scale = Math.min(1, maxW / player.videoWidth);
    const w = Math.max(1, Math.round(player.videoWidth * scale));
    const h = Math.max(1, Math.round(player.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(player, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.72);
  } catch (_e) {
    return "";
  }
}

function getCurrentSegDuration(seg) {
  if (Number.isFinite(player.duration) && player.duration > 0) return player.duration;
  return (seg && seg.duration > 0) ? seg.duration : 10;
}

const FPS_CYCLE_OPTIONS = [0, 24, 25, 30, 60];
const STANDARD_FPS_LIST = [23.976, 24, 25, 29.97, 30, 50, 60];
let detectedFps = 25;
let manualFps = 0;
let fpsSamples = [];
let fpsProbeActive = false;
let fpsRvfcId = null;
let lastFrameMediaTime = null;
let playheadRafId = null;

let isScrubbing = false;
let wasPlayingBeforeScrub = false;
let scrubSeekInFlight = false;
let pendingScrubTime = null;
let scrubWatchdogTimer = null;
let scrubDisplayTime = null;
let scrubShiftHeld = false;
let scrubAnchorClientX = 0;
let scrubAnchorTime = 0;

function getEffectiveFps() {
  return manualFps > 0 ? manualFps : detectedFps;
}

function updateFpsLabel() {
  const btn = document.getElementById("btn-fps-cycle");
  if (!btn) return;
  if (manualFps > 0) {
    btn.textContent = `${manualFps}fps`;
    btn.title = `当前手动锁定 ${manualFps}fps，点击切换 (自动/24/25/30/60)`;
  } else {
    const lbl = Number.isInteger(detectedFps) ? detectedFps : Number(detectedFps.toFixed(2));
    btn.textContent = `${lbl}fps`;
    btn.title = `自动侦测帧率 ${lbl}fps，点击可手动切换 24/25/30/60fps`;
  }
}

function resetFpsDetection() {
  detectedFps = 25;
  fpsSamples = [];
  lastFrameMediaTime = null;
  if (fpsRvfcId && typeof player.cancelVideoFrameCallback === "function") {
    try { player.cancelVideoFrameCallback(fpsRvfcId); } catch (_e) {}
  }
  fpsRvfcId = null;
  fpsProbeActive = false;
  updateFpsLabel();
}

function snapStandardFps(rawFps) {
  let best = Math.round(rawFps);
  let bestDiff = Infinity;
  for (const std of STANDARD_FPS_LIST) {
    const diff = Math.abs(rawFps - std) / std;
    if (diff < 0.045 && diff < bestDiff) {
      best = std;
      bestDiff = diff;
    }
  }
  return Math.max(12, Math.min(120, best));
}

function startFpsProbe() {
  if (fpsProbeActive || typeof player.requestVideoFrameCallback !== "function") return;
  if (fpsSamples.length >= 16) return;
  fpsProbeActive = true;
  lastFrameMediaTime = null;
  const onFrame = (_now, meta) => {
    if (!fpsProbeActive || player.paused || player.ended) {
      fpsProbeActive = false;
      fpsRvfcId = null;
      return;
    }
    const mt = meta && Number(meta.mediaTime);
    if (Number.isFinite(mt) && lastFrameMediaTime !== null) {
      const diff = mt - lastFrameMediaTime;
      if (diff >= 0.008 && diff <= 0.15) {
        fpsSamples.push(diff);
        if (fpsSamples.length >= 4) {
          const sorted = [...fpsSamples].sort((a, b) => a - b);
          const med = sorted[Math.floor(sorted.length / 2)];
          if (med > 0) {
            detectedFps = snapStandardFps(1 / med);
            updateFpsLabel();
          }
        }
      }
    }
    lastFrameMediaTime = mt;
    if (fpsSamples.length < 16) {
      fpsRvfcId = player.requestVideoFrameCallback(onFrame);
    } else {
      fpsProbeActive = false;
      fpsRvfcId = null;
    }
  };
  fpsRvfcId = player.requestVideoFrameCallback(onFrame);
}

function snapToFrame(sec, dur, fps = getEffectiveFps()) {
  const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0;
  const maxSafe = safeDur > 0.002 ? safeDur - 0.001 : safeDur;
  const clamped = Math.max(0, Math.min(safeDur, Number(sec) || 0));
  const frame = Math.max(0, Math.round(clamped * fps));
  const snappedTime = safeDur > 0 ? Math.min(maxSafe, frame / fps) : 0;
  return { frame, time: snappedTime };
}

function fmtTimeWithCentis(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(2).padStart(5, "0");
  return `${String(m).padStart(2, "0")}:${rem}`;
}

function fmtFrameTimecode(sec, dur, fps = getEffectiveFps()) {
  const snap = snapToFrame(sec, dur, fps);
  return `${fmtTimeWithCentis(snap.time)} / ${fmtTimeWithCentis(dur)} · F${snap.frame}`;
}

function updateTimelinePlayhead(timeOverride = null) {
  const playhead = document.getElementById("timeline-playhead");
  const thumb = document.getElementById("timeline-thumb");
  const tcEl = document.getElementById("timeline-timecode");
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg || player.style.display === "none") {
    if (playhead) playhead.style.width = "0%";
    if (thumb) thumb.style.left = "0%";
    if (tcEl) tcEl.textContent = "00:00.00 / 00:00.00 · F0";
    return;
  }
  const dur = getCurrentSegDuration(seg);
  const curT = Number.isFinite(timeOverride) ? Math.max(0, timeOverride) : (player.currentTime || 0);
  const pct = dur > 0 ? Math.max(0, Math.min(100, (curT / dur) * 100)) : 0;
  const pctStr = `${pct.toFixed(3)}%`;
  if (playhead) playhead.style.width = pctStr;
  if (thumb) thumb.style.left = pctStr;
  if (tcEl) tcEl.textContent = fmtFrameTimecode(curT, dur, getEffectiveFps());
}

function stopPlayheadRaf() {
  if (playheadRafId) {
    cancelAnimationFrame(playheadRafId);
    playheadRafId = null;
  }
}

function startPlayheadRaf() {
  stopPlayheadRaf();
  const tick = () => {
    if (player.paused || player.ended) {
      playheadRafId = null;
      return;
    }
    if (!isScrubbing) {
      updateTimelinePlayhead();
    }
    playheadRafId = requestAnimationFrame(tick);
  };
  playheadRafId = requestAnimationFrame(tick);
}

function renderTimelinePins() {
  const pinsEl = document.getElementById("timeline-pins");
  const sumEl = document.getElementById("timeline-summary");
  if (!pinsEl) return;
  pinsEl.innerHTML = "";
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) {
    if (sumEl) sumEl.textContent = "打点 0";
    updateTimelinePlayhead();
    return;
  }
  const segApprovals = approvals.filter((a) => a.segmentId === seg.segment_id);
  if (sumEl) sumEl.textContent = `本场打点 ${segApprovals.length}`;
  const dur = getCurrentSegDuration(seg);
  segApprovals.forEach((a) => {
    const pct = Math.max(1, Math.min(99, (Number(a.timeSec || 0) / dur) * 100));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "timeline-pin" + (a.resolved ? " resolved" : "");
    btn.style.left = `${pct.toFixed(2)}%`;
    btn.title = `${fmtClockTime(a.timeSec)} [${a.category}] ${a.comment}`;
    btn.onpointerdown = (e) => e.stopPropagation();
    btn.onclick = (e) => {
      e.stopPropagation();
      jumpToApproval(a);
    };
    pinsEl.appendChild(btn);
  });
  updateTimelinePlayhead();
  updateFpsLabel();
  if (typeof updateTrimUI === "function") updateTrimUI();
}

const btnTrimIn = document.getElementById("btn-trim-in");
const btnTrimOut = document.getElementById("btn-trim-out");
const trimBadgeEl = document.getElementById("trim-badge");
const btnTrimClear = document.getElementById("btn-trim-clear");
const timelineTrimRangeEl = document.getElementById("timeline-trim-range");

function getSegTrim(segId) {
  const raw = trims && segId ? trims[segId] : null;
  if (!raw || typeof raw !== "object") return null;
  const inSec = Number(raw.inSec);
  const outSec = raw.outSec != null ? Number(raw.outSec) : null;
  if (!Number.isFinite(inSec) && !Number.isFinite(outSec)) return null;
  return {
    inSec: Number.isFinite(inSec) && inSec > 0 ? inSec : 0,
    outSec: outSec != null && Number.isFinite(outSec) && outSec > 0 ? outSec : null
  };
}

function updateTrimUI() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  const t = seg ? getSegTrim(seg.segment_id) : null;
  if (!seg || !t || (t.inSec <= 0 && t.outSec == null)) {
    if (trimBadgeEl) trimBadgeEl.hidden = true;
    if (btnTrimClear) btnTrimClear.hidden = true;
    if (timelineTrimRangeEl) timelineTrimRangeEl.hidden = true;
    return;
  }
  const dur = getCurrentSegDuration(seg);
  const inS = Math.max(0, Math.min(dur - 0.1, t.inSec || 0));
  const outS = t.outSec != null ? Math.max(inS + 0.1, Math.min(dur, t.outSec)) : dur;
  if (trimBadgeEl) {
    trimBadgeEl.hidden = false;
    trimBadgeEl.textContent = `✂️ ${inS.toFixed(1)}s–${outS.toFixed(1)}s`;
  }
  if (btnTrimClear) btnTrimClear.hidden = false;
  if (timelineTrimRangeEl) {
    timelineTrimRangeEl.hidden = false;
    const leftPct = Math.max(0, Math.min(100, (inS / Math.max(0.1, dur)) * 100));
    const widthPct = Math.max(1, Math.min(100 - leftPct, ((outS - inS) / Math.max(0.1, dur)) * 100));
    timelineTrimRangeEl.style.left = `${leftPct.toFixed(2)}%`;
    timelineTrimRangeEl.style.width = `${widthPct.toFixed(2)}%`;
  }
}

function setSegmentTrimIn() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg || player.style.display === "none") return;
  pushUndoSnapshot(`设入点 (${seg.segment_id})`);
  const dur = getCurrentSegDuration(seg);
  const cur = Math.max(0, Math.min(dur - 0.2, Number((player.currentTime || 0).toFixed(2))));
  const prev = getSegTrim(seg.segment_id) || { inSec: 0, outSec: null };
  let nextOut = prev.outSec;
  if (nextOut != null && nextOut <= cur + 0.15) nextOut = null;
  trims[seg.segment_id] = { inSec: cur, outSec: nextOut };
  saveProjectTrims(currentDramaName, trims);
  updateTrimUI();
  showOsd(`✂️ 已设入点 ${cur.toFixed(2)}s`);
}

function setSegmentTrimOut() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg || player.style.display === "none") return;
  pushUndoSnapshot(`设出点 (${seg.segment_id})`);
  const cur = Math.max(0.2, Number((player.currentTime || 0).toFixed(2)));
  const prev = getSegTrim(seg.segment_id) || { inSec: 0, outSec: null };
  let nextIn = prev.inSec || 0;
  if (cur <= nextIn + 0.15) {
    showOsd("⚠️ 出点必须大于入点 0.15s 以上");
    return;
  }
  trims[seg.segment_id] = { inSec: nextIn, outSec: cur };
  saveProjectTrims(currentDramaName, trims);
  updateTrimUI();
  showOsd(`✂️ 已设出点 ${cur.toFixed(2)}s`);
}

function clearSegmentTrim() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) return;
  pushUndoSnapshot(`清除裁剪 (${seg.segment_id})`);
  delete trims[seg.segment_id];
  saveProjectTrims(currentDramaName, trims);
  updateTrimUI();
  showOsd("✂️ 已清除本场入出点裁剪");
}

if (btnTrimIn) btnTrimIn.onclick = setSegmentTrimIn;
if (btnTrimOut) btnTrimOut.onclick = setSegmentTrimOut;
if (btnTrimClear) btnTrimClear.onclick = clearSegmentTrim;

function setPendingAnnotatedThumb(dataUrl) {
  pendingAnnotatedThumb = dataUrl || "";
  const badge = document.getElementById("annotated-thumb-badge");
  if (badge) badge.hidden = !pendingAnnotatedThumb;
}

const btnAnnotateFrameEl = document.getElementById("btn-annotate-frame");
if (btnAnnotateFrameEl) {
  btnAnnotateFrameEl.onclick = () => {
    setNoteMode("approval");
    captureCurrentTime(Boolean(prefs.autoPauseOnApproval));
    if (uxStudio) uxStudio.openAnnotateModal();
  };
}

function addApprovalItem() {
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg) {
    alert("请先打开或拖入视频后再打审批批注。");
    return;
  }
  const comment = approvalInput.value.trim();
  if (!comment) {
    approvalInput.focus();
    return;
  }
  pushUndoSnapshot(`添加审批批注 (${seg.segment_id})`);
  const timeSec = parseClockTime(approvalTimeInput.value);
  const snapChk = document.getElementById("approval-snap-chk");
  const thumb = pendingAnnotatedThumb || ((snapChk && snapChk.checked) ? captureVideoFrameThumb() : "");
  setPendingAnnotatedThumb("");
  const item = {
    id: `ap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    epCode: ep.ep_code,
    segmentId: seg.segment_id,
    segTitle: seg.title,
    timeSec,
    category: approvalCatSel.value || "画面穿帮",
    comment,
    author: (prefs.reviewerName || "").trim(),
    thumb,
    resolved: false,
    createdAt: Date.now()
  };
  approvals.push(item);
  approvals.sort((a, b) => {
    const c1 = String(a.epCode || "").localeCompare(String(b.epCode || ""), undefined, { numeric: true });
    if (c1 !== 0) return c1;
    const c2 = String(a.segmentId || "").localeCompare(String(b.segmentId || ""), undefined, { numeric: true });
    if (c2 !== 0) return c2;
    return Number(a.timeSec || 0) - Number(b.timeSec || 0);
  });
  approvalInput.value = "";
  saveApprovals();
  renderApprovalList();
  renderTimelinePins();
  renderSidebar();
  renderSegList();
  showOsd(`📍 已记录 ${seg.segment_id} @ ${fmtClockTime(timeSec)}`);
}

function renderApprovalList() {
  if (!approvalListEl) return;
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  const scope = approvalScopeSel.value || "all";

  let list = approvals;
  if (scope === "seg" && seg) {
    list = approvals.filter((a) => a.segmentId === seg.segment_id);
  } else if (scope === "ep" && ep) {
    list = approvals.filter((a) => a.epCode === ep.ep_code);
  }

  if (!list.length) {
    approvalListEl.innerHTML =
      '<div style="color:var(--muted);font-size:11.5px;padding:6px 2px">' +
      (scope === "seg" ? "本场暂无审批批注，暂停后点「⏱ 抓取」即可打点。" : "暂无审批批注，支持按集/按分场/按秒精确定位。") +
      "</div>";
    return;
  }

  approvalListEl.innerHTML = list.map((a) => {
    const loc = `${a.epCode || ""} · ${a.segmentId} · ${fmtClockTime(a.timeSec)}`;
    const thumbHtml = a.thumb
      ? `<img class="ap-thumb" src="${a.thumb}" data-ap-thumb="${escHtml(a.id)}" alt="批注截帧" title="点击放大查看">`
      : "";
    const authorBadge = a.author
      ? `<span style="font-size:10.5px;color:var(--muted)">@${escHtml(a.author)}</span>`
      : "";
    return (
      `<div class="ap-item${a.resolved ? " ap-resolved" : ""}" data-id="${escHtml(a.id)}">` +
      `<div class="ap-head">` +
      `<button type="button" class="ap-time-btn" data-ap-jump="${escHtml(a.id)}" title="点击跳集跳场并定位到该秒播放">📍 ${escHtml(loc)}</button>` +
      `${authorBadge}<span class="ap-cat">${escHtml(a.category)}</span>` +
      `</div>` +
      thumbHtml +
      `<div class="ap-body">${escHtml(a.comment)}</div>` +
      `<div class="ap-ops">` +
      `<button type="button" data-ap-toggle="${escHtml(a.id)}">${a.resolved ? "↩ 标待改" : "✓ 已解决"}</button>` +
      `<button type="button" data-ap-regen="${escHtml(a.id)}" title="同步转入生成师模式备注供重跑">→ 转重生</button>` +
      `<button type="button" data-ap-del="${escHtml(a.id)}">删除</button>` +
      `</div></div>`
    );
  }).join("");

  approvalListEl.querySelectorAll("[data-ap-thumb]").forEach((img) => {
    img.onclick = () => {
      const item = approvals.find((x) => x.id === img.dataset.apThumb);
      if (!item || !item.thumb) return;
      document.getElementById("thumb-modal-img").src = item.thumb;
      document.getElementById("thumb-modal-cap").textContent =
        `${item.epCode || ""} · ${item.segmentId} · ${fmtClockTime(item.timeSec)} [${item.category}] ${item.comment}`;
      document.getElementById("thumb-modal").hidden = false;
    };
  });
  approvalListEl.querySelectorAll("[data-ap-jump]").forEach((btn) => {
    btn.onclick = () => {
      const item = approvals.find((x) => x.id === btn.dataset.apJump);
      jumpToApproval(item);
    };
  });
  approvalListEl.querySelectorAll("[data-ap-toggle]").forEach((btn) => {
    btn.onclick = () => {
      const item = approvals.find((x) => x.id === btn.dataset.apToggle);
      if (!item) return;
      pushUndoSnapshot(`批注处理状态 (${item.segmentId})`);
      item.resolved = !item.resolved;
      saveApprovals();
      renderApprovalList();
      renderTimelinePins();
      renderSidebar();
      renderSegList();
    };
  });
  approvalListEl.querySelectorAll("[data-ap-regen]").forEach((btn) => {
    btn.onclick = () => {
      const item = approvals.find((x) => x.id === btn.dataset.apRegen);
      transferApprovalToRegen(item);
    };
  });
  approvalListEl.querySelectorAll("[data-ap-del]").forEach((btn) => {
    btn.onclick = () => {
      pushUndoSnapshot("删除审批批注");
      approvals = approvals.filter((x) => x.id !== btn.dataset.apDel);
      saveApprovals();
      renderApprovalList();
      renderTimelinePins();
      renderSidebar();
      renderSegList();
    };
  });
}

tabNoteRegen.onclick = () => setNoteMode("regen");
tabNoteApproval.onclick = () => {
  setNoteMode("approval");
  captureCurrentTime(false);
};
document.getElementById("btn-capture-time").onclick = () => {
  captureCurrentTime(Boolean(prefs.autoPauseOnApproval));
  showOsd(`⏱ 已抓取 ${approvalTimeInput.value}`);
};
document.getElementById("btn-add-approval").onclick = addApprovalItem;
approvalInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addApprovalItem();
  }
});
approvalScopeSel.onchange = renderApprovalList;
document.getElementById("btn-copy-regen").onclick = copyRegenList;
document.getElementById("btn-copy-approval").onclick = copyApprovalList;
document.getElementById("btn-download-approval").onclick = async () => {
  const txt = buildApprovalReportText();
  if (!txt) {
    alert("当前还没有任何审批批注可导出。");
    return;
  }
  const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
  await exportBlobWithPathDialog({
    blob,
    defaultFileName: `${currentDramaName}_审批批注单.txt`,
    title: "📝 导出审批批注单 (.txt)",
    summary: `《${currentDramaName}》审批批注汇总，请选择导出路径：`,
    mimeType: "text/plain",
    acceptExt: ".txt"
  });
};

document.getElementById("btn-download-approval-html").onclick = async () => {
  if (!approvals.length && !Object.keys(flags).length) {
    alert("当前还没有任何审批批注或重生备注可导出。");
    return;
  }
  const html = buildHtmlApprovalReport({ dramaName: currentDramaName, flags, approvals });
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  await exportBlobWithPathDialog({
    blob,
    defaultFileName: `${currentDramaName}_图文审片报告.html`,
    title: "🖼 导出图文审片报告 (.html)",
    summary: `《${currentDramaName}》含截图圈注与备注图文报告，请选择导出路径：`,
    mimeType: "text/html",
    acceptExt: ".html"
  });
};

const filterIssuesChk = document.getElementById("filter-issues-only");
if (filterIssuesChk) filterIssuesChk.onchange = renderSegList;

const timelineBarEl = document.getElementById("timeline-bar");
const timelineTrackEl = document.getElementById("timeline-track");
const timelineHoverLineEl = document.getElementById("timeline-hover-line");
const timelineTooltipEl = document.getElementById("timeline-tooltip");
const timelineTooltipTextEl = document.getElementById("timeline-tooltip-text");

function clearScrubWatchdog() {
  if (scrubWatchdogTimer) {
    clearTimeout(scrubWatchdogTimer);
    scrubWatchdogTimer = null;
  }
}

function issueHardwareSeek(targetTime) {
  clearScrubWatchdog();
  scrubSeekInFlight = true;
  try {
    player.currentTime = targetTime;
  } catch (_e) {
    scrubSeekInFlight = false;
    return;
  }
  scrubWatchdogTimer = setTimeout(() => {
    scrubWatchdogTimer = null;
    scrubSeekInFlight = false;
    if (pendingScrubTime !== null) {
      const next = pendingScrubTime;
      pendingScrubTime = null;
      if (Math.abs((player.currentTime || 0) - next) >= 0.0005) {
        issueHardwareSeek(next);
      }
    }
  }, 90);
}

function onPlayerSeekedScrub() {
  clearScrubWatchdog();
  scrubSeekInFlight = false;
  if (pendingScrubTime !== null) {
    const next = pendingScrubTime;
    pendingScrubTime = null;
    if (Math.abs((player.currentTime || 0) - next) >= 0.0005) {
      issueHardwareSeek(next);
    }
  }
}

function dispatchScrubSeek(targetTime) {
  scrubDisplayTime = targetTime;
  updateTimelinePlayhead(targetTime);
  updateActiveDialogue({ timeOverride: targetTime });
  if (Math.abs((player.currentTime || 0) - targetTime) < 0.0005) {
    return;
  }
  if (!scrubSeekInFlight) {
    pendingScrubTime = null;
    issueHardwareSeek(targetTime);
  } else {
    pendingScrubTime = targetTime;
  }
}

function updateTimelinePreviewOverlay(pct, timeSec, frame, isFineMode, showThumb = false) {
  const clampedPct = Math.max(4, Math.min(96, pct));
  if (timelineHoverLineEl) {
    timelineHoverLineEl.hidden = false;
    timelineHoverLineEl.style.left = `${pct.toFixed(3)}%`;
  }
  const msg = isFineMode
    ? `${fmtTimeWithCentis(timeSec)} · 第 ${frame} 帧 · Shift 10x精调中`
    : `${fmtTimeWithCentis(timeSec)} · 第 ${frame} 帧`;
  if (timelineTooltipEl) {
    timelineTooltipEl.hidden = false;
    timelineTooltipEl.style.left = `${clampedPct.toFixed(2)}%`;
    if (timelineTooltipTextEl) timelineTooltipTextEl.textContent = msg;
    else timelineTooltipEl.textContent = msg;
  }
  if (uxStudio) {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    const src = seg ? getActiveSrc(seg) : "";
    if (showThumb && !isScrubbing && src) uxStudio.requestHoverThumb(src, timeSec);
    else uxStudio.hideHoverThumb();
  }
}

function hideTimelinePreviewOverlay() {
  if (timelineHoverLineEl) timelineHoverLineEl.hidden = true;
  if (timelineTooltipEl) timelineTooltipEl.hidden = true;
  if (uxStudio) uxStudio.hideHoverThumb();
}

if (timelineTrackEl) {
  const getActiveDur = () => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    if (!seg || player.style.display === "none") return null;
    return getCurrentSegDuration(seg);
  };

  const computeTargetFromEvent = (e, dur, useAnchor) => {
    const rect = timelineTrackEl.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const fps = getEffectiveFps();
    let rawTime;
    if (useAnchor) {
      if (Boolean(e.shiftKey) !== scrubShiftHeld) {
        scrubShiftHeld = Boolean(e.shiftKey);
        scrubAnchorClientX = e.clientX;
        scrubAnchorTime = scrubDisplayTime !== null ? scrubDisplayTime : (player.currentTime || 0);
      }
      if (scrubShiftHeld) {
        const deltaRatio = (e.clientX - scrubAnchorClientX) / width;
        rawTime = Math.max(0, Math.min(dur, scrubAnchorTime + (deltaRatio * dur) / 10));
      } else {
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / width));
        rawTime = ratio * dur;
      }
    } else {
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / width));
      rawTime = ratio * dur;
    }
    const snap = snapToFrame(rawTime, dur, fps);
    const pct = dur > 0 ? Math.max(0, Math.min(100, (snap.time / dur) * 100)) : 0;
    return { ...snap, pct };
  };

  timelineTrackEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.target && e.target.closest && e.target.closest(".timeline-pin")) return;
    const dur = getActiveDur();
    if (!dur) return;
    e.preventDefault();
    try { timelineTrackEl.setPointerCapture(e.pointerId); } catch (_err) {}
    wasPlayingBeforeScrub = !player.paused && !player.ended;
    if (wasPlayingBeforeScrub) player.pause();
    isScrubbing = true;
    scrubShiftHeld = Boolean(e.shiftKey);
    const target = computeTargetFromEvent(e, dur, false);
    scrubAnchorClientX = e.clientX;
    scrubAnchorTime = target.time;
    if (timelineBarEl) timelineBarEl.classList.add("scrubbing");
    updateTimelinePreviewOverlay(target.pct, target.time, target.frame, scrubShiftHeld);
    dispatchScrubSeek(target.time);
  });

  timelineTrackEl.addEventListener("pointermove", (e) => {
    const dur = getActiveDur();
    if (!dur) return;
    if (isScrubbing) {
      const target = computeTargetFromEvent(e, dur, true);
      updateTimelinePreviewOverlay(target.pct, target.time, target.frame, scrubShiftHeld, false);
      dispatchScrubSeek(target.time);
    } else {
      const target = computeTargetFromEvent(e, dur, false);
      updateTimelinePreviewOverlay(target.pct, target.time, target.frame, Boolean(e.shiftKey), true);
    }
  });

  const finishScrub = (e) => {
    if (!isScrubbing) return;
    const dur = getActiveDur();
    if (e && timelineTrackEl.hasPointerCapture && timelineTrackEl.hasPointerCapture(e.pointerId)) {
      try { timelineTrackEl.releasePointerCapture(e.pointerId); } catch (_err) {}
    }
    let finalTime = scrubDisplayTime !== null ? scrubDisplayTime : (player.currentTime || 0);
    if (dur && e && Number.isFinite(e.clientX)) {
      const target = computeTargetFromEvent(e, dur, true);
      finalTime = target.time;
      dispatchScrubSeek(finalTime);
    }
    isScrubbing = false;
    scrubDisplayTime = null;
    scrubShiftHeld = false;
    if (timelineBarEl) timelineBarEl.classList.remove("scrubbing");
    hideTimelinePreviewOverlay();
    if (wasPlayingBeforeScrub && (!dur || finalTime < dur - 0.05)) {
      player.play().catch(() => {});
    }
    wasPlayingBeforeScrub = false;
  };

  timelineTrackEl.addEventListener("pointerup", finishScrub);
  timelineTrackEl.addEventListener("pointercancel", finishScrub);
  timelineTrackEl.addEventListener("pointerleave", () => {
    if (!isScrubbing) hideTimelinePreviewOverlay();
  });
  timelineTrackEl.addEventListener("wheel", (e) => {
    const dur = getActiveDur();
    if (!dur) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (delta === 0) return;
    stepFrame(delta > 0 ? 1 : -1);
  }, { passive: false });
}

const btnFramePrevEl = document.getElementById("btn-frame-prev");
const btnFrameNextEl = document.getElementById("btn-frame-next");
const btnFpsCycleEl = document.getElementById("btn-fps-cycle");
if (btnFramePrevEl) btnFramePrevEl.onclick = () => stepFrame(-1);
if (btnFrameNextEl) btnFrameNextEl.onclick = () => stepFrame(1);
if (btnFpsCycleEl) {
  btnFpsCycleEl.onclick = () => {
    const idx = FPS_CYCLE_OPTIONS.indexOf(manualFps);
    manualFps = FPS_CYCLE_OPTIONS[(idx + 1) % FPS_CYCLE_OPTIONS.length];
    updateFpsLabel();
    updateTimelinePlayhead();
    showOsd(manualFps > 0 ? `🎞 已切换手动帧率：${manualFps}fps` : `🎞 已切换自动侦测帧率（当前 ${detectedFps}fps）`);
  };
}

// ===== Settings Modal, Subtitle Appearance & Collab Package =====
const settingsModalEl = document.getElementById("settings-modal");
document.getElementById("btn-settings").onclick = () => {
  syncAdvancedAsrSettingsUi();
  settingsModalEl.hidden = false;
};
document.getElementById("btn-close-settings").onclick = () => { settingsModalEl.hidden = true; };
settingsModalEl.onclick = (e) => { if (e.target === settingsModalEl) settingsModalEl.hidden = true; };

const battlePassModalEl = document.getElementById("battle-pass-modal");
const battlePassInputEl = document.getElementById("battle-pass-input");
const battlePassErrorEl = document.getElementById("battle-pass-error");
const battlePassCardEl = battlePassModalEl?.querySelector(".battle-pass-card");

function openBattlePassModal() {
  if (isBattleUnlocked()) {
    window.location.href = "./battle.html";
    return;
  }
  if (!battlePassModalEl) return;
  settingsModalEl.hidden = true;
  if (battlePassInputEl) battlePassInputEl.value = "";
  if (battlePassErrorEl) battlePassErrorEl.hidden = true;
  battlePassModalEl.hidden = false;
  setTimeout(() => battlePassInputEl?.focus(), 40);
}

function submitBattlePass() {
  const val = battlePassInputEl ? battlePassInputEl.value : "";
  if (verifyBattlePass(val)) {
    markBattleUnlocked();
    if (battlePassModalEl) battlePassModalEl.hidden = true;
    window.location.href = "./battle.html";
    return;
  }
  if (battlePassErrorEl) battlePassErrorEl.hidden = false;
  if (battlePassCardEl) {
    battlePassCardEl.classList.remove("shake");
    void battlePassCardEl.offsetWidth;
    battlePassCardEl.classList.add("shake");
  }
  battlePassInputEl?.select();
}

document.getElementById("btn-battle-secret")?.addEventListener("click", openBattlePassModal);
document.getElementById("btn-battle-pass-cancel")?.addEventListener("click", () => {
  if (battlePassModalEl) battlePassModalEl.hidden = true;
});
battlePassModalEl?.addEventListener("click", (e) => {
  if (e.target === battlePassModalEl) battlePassModalEl.hidden = true;
});
document.getElementById("btn-battle-pass-ok")?.addEventListener("click", submitBattlePass);
battlePassInputEl?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    submitBattlePass();
  }
});

const appearanceModalEl = document.getElementById("appearance-modal");
document.getElementById("btn-appearance").onclick = () => { appearanceModalEl.hidden = false; };
document.getElementById("btn-close-appearance").onclick = () => { appearanceModalEl.hidden = true; };
appearanceModalEl.onclick = (e) => { if (e.target === appearanceModalEl) appearanceModalEl.hidden = true; };
document.getElementById("btn-open-appearance-from-settings").onclick = () => {
  settingsModalEl.hidden = true;
  appearanceModalEl.hidden = false;
};

const thumbModalEl = document.getElementById("thumb-modal");
document.getElementById("btn-close-thumb").onclick = () => { thumbModalEl.hidden = true; };
thumbModalEl.onclick = (e) => { if (e.target === thumbModalEl) thumbModalEl.hidden = true; };

const subFontSizeEl = document.getElementById("sub-font-size");
const subBottomEl = document.getElementById("sub-bottom-offset");
const subBgOpacityEl = document.getElementById("sub-bg-opacity");
const rightPaneWidthEl = document.getElementById("right-pane-width");
const accentPickerEl = document.getElementById("accent-picker");
const prefReviewerEl = document.getElementById("pref-reviewer");
const prefCustomChipsEl = document.getElementById("pref-custom-chips");
const prefAutoPauseEl = document.getElementById("pref-auto-pause");
const prefShowOsdEl = document.getElementById("pref-show-osd");
const prefAutoScrollSubEl = document.getElementById("pref-auto-scroll-sub");

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || "").trim());
  if (!m) return null;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function applyPrefs(nextPrefs) {
  prefs = nextPrefs;
  const rootStyle = document.documentElement.style;
  document.documentElement.dataset.theme = prefs.theme || "midnight";

  const rgb = prefs.accent ? hexToRgb(prefs.accent) : null;
  if (rgb) {
    rootStyle.setProperty("--accent", prefs.accent);
    rootStyle.setProperty("--accent-soft", `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.18)`);
    if (prefs.theme === "daylight") {
      rootStyle.removeProperty("--accent-text");
    } else {
      rootStyle.setProperty("--accent-text", prefs.accent);
    }
    accentPickerEl.value = prefs.accent;
  } else {
    rootStyle.removeProperty("--accent");
    rootStyle.removeProperty("--accent-soft");
    rootStyle.removeProperty("--accent-text");
  }

  const fs = Math.max(13, Math.min(28, Number(prefs.subFontSize || 18)));
  const bo = Math.max(20, Math.min(160, Number(prefs.subBottomOffset ?? 54)));
  const bgOp = Math.max(0, Math.min(0.95, Number(prefs.subBgOpacity ?? 0.84)));
  const rw = Math.max(320, Math.min(520, Number(prefs.rightPaneWidth || 390)));
  const subCol = prefs.subColor || "#ffffff";
  const fontMap = {
    system: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif',
    rounded: '"PingFang SC", "Hiragino Maru Gothic ProN", "Microsoft YaHei Rounded", sans-serif',
    serif: '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  };
  const strokeLevel = Math.max(0, Math.min(3, Number(prefs.subStroke ?? 1)));
  const strokeShadows = [
    "none",
    "0 1px 4px rgba(0, 0, 0, 0.88), 0 0 2px rgba(0, 0, 0, 0.9)",
    "0 0 3px #000, 0 0 6px #000, 0 2px 6px rgba(0, 0, 0, 0.95)",
    "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 3px 10px rgba(0, 0, 0, 0.98)"
  ];
  const offX = Number(prefs.subDragOffsetX || 0);
  const offY = Number(prefs.subDragOffsetY || 0);

  rootStyle.setProperty("--sub-size", `${fs}px`);
  rootStyle.setProperty("--sub-bottom", `${bo}px`);
  rootStyle.setProperty("--sub-color", subCol);
  rootStyle.setProperty("--sub-bg", `rgba(8, 10, 14, ${bgOp.toFixed(2)})`);
  rootStyle.setProperty("--sub-font", fontMap[prefs.subFontFamily] || fontMap.system);
  rootStyle.setProperty("--sub-stroke", strokeShadows[strokeLevel] || strokeShadows[1]);
  rootStyle.setProperty("--sub-offset-x", `${offX}px`);
  rootStyle.setProperty("--sub-offset-y", `${offY}px`);
  rootStyle.setProperty("--right-pane-w", `${rw}px`);

  subFontSizeEl.value = String(fs);
  subBottomEl.value = String(bo);
  subBgOpacityEl.value = String(Math.round(bgOp * 100));
  rightPaneWidthEl.value = String(rw);
  document.getElementById("sub-font-size-val").textContent = `${fs}px`;
  document.getElementById("sub-bottom-val").textContent = `${bo}px`;
  document.getElementById("sub-bg-opacity-val").textContent = `${Math.round(bgOp * 100)}%`;
  document.getElementById("right-pane-width-val").textContent = `${rw}px`;

  const subOrderSelEl = document.getElementById("sub-order-sel");
  const subFontFamilyEl = document.getElementById("sub-font-family-sel");
  const subStrokeEl = document.getElementById("sub-stroke-range");
  const subStrokeValEl = document.getElementById("sub-stroke-val");
  if (subOrderSelEl) subOrderSelEl.value = prefs.subOrder === "orig-top" ? "orig-top" : "zh-top";
  if (subFontFamilyEl) subFontFamilyEl.value = prefs.subFontFamily || "system";
  if (subStrokeEl) subStrokeEl.value = String(strokeLevel);
  if (subStrokeValEl) {
    const lvlNames = ["极简 (0)", "标准 (1)", "加粗 (2)", "硬核描边 (3)"];
    subStrokeValEl.textContent = lvlNames[strokeLevel] || "标准 (1)";
  }
  if (uxStudio) {
    uxStudio.setSafeArea(Boolean(prefs.safeAreaGuide));
    uxStudio.setVocalBoost(Boolean(prefs.vocalBoost));
  }
  document.querySelectorAll("#workspace-preset-row .preset-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.preset === (prefs.workspacePreset || ""));
  });

  document.querySelectorAll("#theme-grid .theme-card").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === prefs.theme);
  });
  document.querySelectorAll("#accent-swatches .color-swatch").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.accent.toLowerCase() === String(prefs.accent || "").toLowerCase());
  });
  document.querySelectorAll(".sub-color-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.subcolor.toLowerCase() === subCol.toLowerCase());
  });

  prefReviewerEl.value = prefs.reviewerName || "";
  prefCustomChipsEl.value = (prefs.customChips || []).join(", ");
  prefAutoPauseEl.checked = prefs.autoPauseOnApproval !== false;
  prefShowOsdEl.checked = prefs.showOsd !== false;
  const autoScrollOn = prefs.autoScrollSubtitles !== false;
  if (chkAutoScrollSubEl) chkAutoScrollSubEl.checked = autoScrollOn;
  if (prefAutoScrollSubEl) prefAutoScrollSubEl.checked = autoScrollOn;
  renderRegenChips();
}

function updatePrefs(patch) {
  const next = { ...prefs, ...patch };
  applyPrefs(next);
  savePrefs(next);
}

applyPrefs(prefs);

document.querySelectorAll("#theme-grid .theme-card").forEach((btn) => {
  btn.onclick = () => {
    updatePrefs({ theme: btn.dataset.theme || "midnight" });
    showOsd(`🎨 已切换主题：${btn.querySelector(".theme-name").textContent}`);
  };
});
document.querySelectorAll("#accent-swatches .color-swatch").forEach((btn) => {
  btn.onclick = () => updatePrefs({ accent: btn.dataset.accent || "" });
});
accentPickerEl.oninput = () => updatePrefs({ accent: accentPickerEl.value });
document.getElementById("btn-accent-auto").onclick = () => updatePrefs({ accent: "" });
document.querySelectorAll(".sub-color-btn").forEach((btn) => {
  btn.onclick = () => updatePrefs({ subColor: btn.dataset.subcolor || "#ffffff" });
});

subFontSizeEl.oninput = () => updatePrefs({ subFontSize: parseInt(subFontSizeEl.value, 10) });
subBottomEl.oninput = () => updatePrefs({ subBottomOffset: parseInt(subBottomEl.value, 10) });
subBgOpacityEl.oninput = () => updatePrefs({ subBgOpacity: parseInt(subBgOpacityEl.value, 10) / 100 });
rightPaneWidthEl.oninput = () => updatePrefs({ rightPaneWidth: parseInt(rightPaneWidthEl.value, 10) });
prefReviewerEl.oninput = () => updatePrefs({ reviewerName: prefReviewerEl.value });
prefCustomChipsEl.onchange = () => {
  const arr = prefCustomChipsEl.value
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  updatePrefs({ customChips: arr.length ? arr : [...DEFAULT_PREFS.customChips] });
};
prefAutoPauseEl.onchange = () => updatePrefs({ autoPauseOnApproval: prefAutoPauseEl.checked });
prefShowOsdEl.onchange = () => updatePrefs({ showOsd: prefShowOsdEl.checked });
function setAutoScrollSubtitles(enabled) {
  updatePrefs({ autoScrollSubtitles: Boolean(enabled) });
  if (enabled) {
    manualScrollPauseUntil = 0;
    updateActiveDialogue({ forceScroll: true });
  }
}
if (chkAutoScrollSubEl) chkAutoScrollSubEl.onchange = () => setAutoScrollSubtitles(chkAutoScrollSubEl.checked);
if (prefAutoScrollSubEl) prefAutoScrollSubEl.onchange = () => setAutoScrollSubtitles(prefAutoScrollSubEl.checked);

document.getElementById("btn-reset-appearance").onclick = () => {
  updatePrefs({ ...DEFAULT_PREFS, customChips: [...DEFAULT_PREFS.customChips] });
  updateActiveDialogue();
  showOsd("↺ 已恢复默认外观与偏好");
};

const subOrderSelEl = document.getElementById("sub-order-sel");
const subFontFamilySelEl = document.getElementById("sub-font-family-sel");
const subStrokeRangeEl = document.getElementById("sub-stroke-range");
const btnSubResetPosEl = document.getElementById("btn-sub-reset-pos");
if (subOrderSelEl) {
  subOrderSelEl.onchange = () => {
    updatePrefs({ subOrder: subOrderSelEl.value === "orig-top" ? "orig-top" : "zh-top" });
    updateActiveDialogue();
    showOsd(subOrderSelEl.value === "orig-top" ? "💬 字幕顺序：外语在上 / 译文在下" : "💬 字幕顺序：译文在上 / 外语在下");
  };
}
if (subFontFamilySelEl) {
  subFontFamilySelEl.onchange = () => updatePrefs({ subFontFamily: subFontFamilySelEl.value || "system" });
}
if (subStrokeRangeEl) {
  subStrokeRangeEl.oninput = () => updatePrefs({ subStroke: parseInt(subStrokeRangeEl.value, 10) });
}
if (btnSubResetPosEl) {
  btnSubResetPosEl.onclick = () => {
    updatePrefs({ subDragOffsetX: 0, subDragOffsetY: 0 });
    showOsd("⌖ 字幕位置已重置归中");
  };
}

function applyWorkspacePreset(presetName) {
  const chkIssues = document.getElementById("filter-issues-only");
  if (presetName === "director") {
    setNoteMode("approval");
    if (chkIssues) { chkIssues.checked = false; renderSegList(); }
    updatePrefs({
      workspacePreset: "director",
      autoPauseOnApproval: true,
      safeAreaGuide: true,
      rightPaneWidth: 400
    });
    showOsd("🎬 已切换「导演审片版」工作台");
  } else if (presetName === "regen") {
    setNoteMode("regen");
    if (chkIssues) { chkIssues.checked = true; renderSegList(); }
    updatePrefs({
      workspacePreset: "regen",
      safeAreaGuide: false,
      rightPaneWidth: 410
    });
    showOsd("🔄 已切换「生成师改片版」工作台（已筛选待修镜头）");
  } else if (presetName === "sub") {
    subSourceSel.value = "compare";
    subModeSel.value = "bilingual";
    if (chkIssues) { chkIssues.checked = false; renderSegList(); }
    updatePrefs({
      workspacePreset: "sub",
      subFontSize: 20,
      subColor: "#fde047",
      rightPaneWidth: 460,
      autoScrollSubtitles: true
    });
    updateActiveDialogue();
    renderDialogues();
    showOsd("💬 已切换「字幕校对版」工作台");
  }
}

document.querySelectorAll("#workspace-preset-row .preset-btn").forEach((btn) => {
  btn.onclick = () => applyWorkspacePreset(btn.dataset.preset || "");
});
const btnSaveCustomPresetEl = document.getElementById("btn-save-custom-preset");
const btnLoadCustomPresetEl = document.getElementById("btn-load-custom-preset");
if (btnSaveCustomPresetEl) {
  btnSaveCustomPresetEl.onclick = () => {
    saveCustomWorkspacePreset({
      prefs: { ...prefs, workspacePreset: "user-custom" },
      noteMode,
      subSource: subSourceSel.value,
      subMode: subModeSel.value,
      issuesOnly: Boolean(document.getElementById("filter-issues-only")?.checked)
    });
    updatePrefs({ workspacePreset: "user-custom" });
    showOsd("💾 已保存当前工作台布局与习惯为「我的方案」");
  };
}
if (btnLoadCustomPresetEl) {
  btnLoadCustomPresetEl.onclick = () => {
    const saved = loadCustomWorkspacePreset();
    if (!saved || !saved.prefs) {
      showOsd("ℹ️ 尚未保存过自定义方案，先点击「存为我的方案」");
      return;
    }
    if (saved.noteMode) setNoteMode(saved.noteMode);
    if (saved.subSource) subSourceSel.value = saved.subSource;
    if (saved.subMode) subModeSel.value = saved.subMode;
    const chkIssues = document.getElementById("filter-issues-only");
    if (chkIssues) {
      chkIssues.checked = Boolean(saved.issuesOnly);
      renderSegList();
    }
    updatePrefs(saved.prefs);
    updateActiveDialogue();
    showOsd("⭐ 已恢复你的自定义工作台方案");
  };
}

document.getElementById("btn-clear-asr-cache").onclick = async () => {
  liveCache = {};
  const ok = await idbClearTranscripts();
  showOsd(ok ? "🧹 已清空本地永久听译缓存" : "🧹 已清空内存听译缓存");
};

syncAdvancedAsrSettingsUi();

if (asrEngineSel) {
  asrEngineSel.onchange = () => {
    asrEngineCfg = { ...asrEngineCfg, engine: asrEngineSel.value || "auto" };
    saveAsrEngineConfig(asrEngineCfg);
    updateLocalAsrHint();
    showOsd(`🎙 语音识别引擎已切换：${asrEngineSel.options[asrEngineSel.selectedIndex]?.text || asrEngineCfg.engine}`);
  };
}
if (asrFastModeEl) {
  asrFastModeEl.onchange = () => {
    asrEngineCfg = { ...asrEngineCfg, fastMode: Boolean(asrFastModeEl.checked) };
    saveAsrEngineConfig(asrEngineCfg);
    showOsd(asrEngineCfg.fastMode ? "⚡ 已开启极速模式 (beam=1)" : "🎯 已开启高精模式 (beam=3)");
  };
}

const btnSaveGlossaryEl = document.getElementById("btn-save-glossary");
if (btnSaveGlossaryEl && glossaryTextareaEl) {
  btnSaveGlossaryEl.onclick = () => {
    glossaryEntries = parseGlossaryText(glossaryTextareaEl.value);
    saveProjectGlossary(currentDramaName, glossaryEntries);
    glossaryTextareaEl.value = formatGlossaryText(glossaryEntries);
    showOsd(`📖 已保存 ${glossaryEntries.length} 条剧集术语锁`);
  };
}

const btnRetranslateEpEl = document.getElementById("btn-retranslate-ep");
if (btnRetranslateEpEl) {
  btnRetranslateEpEl.onclick = async () => {
    if (glossaryTextareaEl) {
      glossaryEntries = parseGlossaryText(glossaryTextareaEl.value);
      saveProjectGlossary(currentDramaName, glossaryEntries);
    }
    const ep = DATA[curEpIdx];
    if (!ep || !ep.segments) {
      showOsd("ℹ️ 请先加载剧集视频");
      return;
    }
    const tl = targetLangSel.value || "zh-CN";
    btnRetranslateEpEl.disabled = true;
    let updatedSegs = 0;
    try {
      for (const seg of ep.segments) {
        if (!seg || !seg.available) continue;
        const v = getActiveVersion(seg);
        const key = v && v.src ? v.src : "";
        const entry = key ? liveCache[key] : null;
        if (entry && entry.status === "done" && entry.items && entry.items.length) {
          await translateLiveEntry(entry, tl, { force: true });
          const idbKey = buildTranscriptCacheKey(v.file, asrLangSel.value || "auto", modelSel.value);
          if (idbKey) await idbPutTranscript(idbKey, entry);
          updatedSegs++;
        }
      }
      await translateScriptDialoguesIfNeeded();
      renderDialogues();
      updateActiveDialogue();
      const curSeg = ep.segments[curSegIdx];
      const curV = curSeg && getActiveVersion(curSeg);
      const curEntry = curV && curV.src ? liveCache[curV.src] : null;
      if (curEntry && curEntry.status === "done") {
        syncVideoVttTrack(curEntry.items, subSourceSel.value);
      }
      showOsd(`🌐 已按最新术语/翻译通道重译本集（${updatedSegs} 段实听缓存已更新）`);
    } finally {
      btnRetranslateEpEl.disabled = false;
    }
  };
}

const btnDramaReplaceEl = document.getElementById("btn-drama-replace");
if (btnDramaReplaceEl) {
  btnDramaReplaceEl.onclick = async () => {
    const findStr = (document.getElementById("replace-find-input")?.value || "").trim();
    const withStr = document.getElementById("replace-with-input")?.value ?? "";
    if (!findStr) {
      showOsd("⚠️ 请输入要查找的词");
      return;
    }
    pushUndoSnapshot(`全剧替换 (${findStr}→${withStr})`);
    let count = 0;
    for (const segKey of Object.keys(liveCache)) {
      const entry = liveCache[segKey];
      if (!entry || !Array.isArray(entry.items)) continue;
      let dirty = false;
      for (const it of entry.items) {
        if (typeof it.text === "string" && it.text.includes(findStr)) {
          it.text = it.text.split(findStr).join(withStr);
          dirty = true;
          count++;
        }
        if (it.trMap && typeof it.trMap === "object") {
          for (const langKey of Object.keys(it.trMap)) {
            if (typeof it.trMap[langKey] === "string" && it.trMap[langKey].includes(findStr)) {
              it.trMap[langKey] = it.trMap[langKey].split(findStr).join(withStr);
              dirty = true;
              count++;
            }
          }
        }
      }
      if (dirty) {
        for (const ep of DATA) {
          const hitSeg = (ep.segments || []).find((s) => getActiveSrc(s) === segKey);
          if (hitSeg) {
            await persistEditedLiveEntry(hitSeg, entry);
            break;
          }
        }
      }
    }
    DATA.forEach((ep) => {
      (ep.segments || []).forEach((seg) => {
        if (!Array.isArray(seg.dialogues)) return;
        let dirty = false;
        seg.dialogues.forEach((d) => {
          ["es", "zh"].forEach((fld) => {
            if (typeof d[fld] === "string" && d[fld].includes(findStr)) {
              d[fld] = d[fld].split(findStr).join(withStr);
              dirty = true;
              count++;
            }
          });
          if (d.trMap && typeof d.trMap === "object") {
            Object.keys(d.trMap).forEach((lk) => {
              if (typeof d.trMap[lk] === "string" && d.trMap[lk].includes(findStr)) {
                d.trMap[lk] = d.trMap[lk].split(findStr).join(withStr);
                dirty = true;
                count++;
              }
            });
          }
        });
        if (dirty) scriptEdits[seg.segment_id] = seg.dialogues;
      });
    });
    saveProjectScriptEdits(currentDramaName, scriptEdits);
    renderDialogues();
    updateActiveDialogue();
    showOsd(count > 0 ? `🔁 全剧已替换 ${count} 处「${findStr}」→「${withStr}」` : `ℹ️ 全剧未找到「${findStr}」`);
  };
}

function readLlmInputs() {
  return {
    enabled: Boolean(llmEnableChkEl && llmEnableChkEl.checked),
    baseUrl: (llmBaseUrlEl && llmBaseUrlEl.value.trim()) || "https://api.deepseek.com/v1",
    model: (llmModelEl && llmModelEl.value.trim()) || "deepseek-chat",
    apiKey: (llmApiKeyEl && llmApiKeyEl.value.trim()) || ""
  };
}

const btnSaveLlmEl = document.getElementById("btn-save-llm");
if (btnSaveLlmEl) {
  btnSaveLlmEl.onclick = () => {
    llmTranslateCfg = readLlmInputs();
    saveLlmTranslateConfig(llmTranslateCfg);
    showOsd(llmTranslateCfg.enabled ? `🤖 已启用 AI 短剧翻译 (${llmTranslateCfg.model})` : "💾 已保存 AI 配置（当前未开启，使用免费通道）");
  };
}

const btnTestLlmEl = document.getElementById("btn-test-llm");
if (btnTestLlmEl) {
  btnTestLlmEl.onclick = async () => {
    const cfg = readLlmInputs();
    if (!cfg.apiKey) {
      showOsd("⚠️ 请先填写 API Key 再测试");
      return;
    }
    btnTestLlmEl.disabled = true;
    const t0 = performance.now();
    try {
      const res = await translateOne("Wait, Diego! Tell me the truth!", "en", targetLangSel.value || "zh-CN", {
        force: true,
        glossary: glossaryEntries,
        llmConfig: { ...cfg, enabled: true }
      });
      const ms = Math.round(performance.now() - t0);
      if (res && res.ok && String(res.engine || "").startsWith("llm:")) {
        showOsd(`✅ AI 连通成功 (${ms}ms · ${res.engine})：${res.text}`);
      } else {
        showOsd(`⚠️ AI 接口未响应，已自动回退到 ${res?.engine || "免费通道"}（检查 Base URL / Key）`);
      }
    } catch (err) {
      showOsd(`⚠️ 测试失败：${err.message}`);
    } finally {
      btnTestLlmEl.disabled = false;
    }
  };
}

if (btnAlignScriptAsrEl) {
  btnAlignScriptAsrEl.onclick = async () => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    if (!seg || !Array.isArray(seg.dialogues) || !seg.dialogues.length) {
      showOsd("⚠️ 当前分镜没有剧本文案可对齐");
      return;
    }
    btnAlignScriptAsrEl.disabled = true;
    try {
      const key = getLiveKey(seg);
      if (!liveCache[key] || liveCache[key].status !== "done") {
        await runLiveTranscribe(seg, { force: false });
      }
      const entry = liveCache[key];
      const asrItems = (entry && Array.isArray(entry.items)) ? entry.items : [];
      if (!asrItems.length) {
        showOsd("⚠️ 未识别到真实人声时间轴，无法自动对齐");
        return;
      }
      const tl = targetLangSel.value || "zh-CN";
      const dlgs = seg.dialogues.filter((d) => d && (d.es || d.zh));
      if (!dlgs.length) return;

      const winStart = Number(asrItems[0].start || 0);
      const winEnd = Math.max(winStart + 0.5, Number(asrItems[asrItems.length - 1].end || winStart + 2));
      const aligned = dlgs.map((d, idx) => {
        let s = winStart;
        let e = winEnd;
        if (dlgs.length === asrItems.length) {
          s = Number(asrItems[idx].start || winStart);
          e = Number(asrItems[idx].end || s + 0.5);
        } else {
          const span = winEnd - winStart;
          s = Number((winStart + (span * idx) / dlgs.length).toFixed(2));
          e = Number((winStart + (span * (idx + 1)) / dlgs.length).toFixed(2));
        }
        const trMap = d.trMap ? { ...d.trMap } : {};
        const trVal = resolveScriptTranslation(d);
        if (trVal) trMap[tl] = trVal;
        return {
          start: s,
          end: Math.max(Number((s + 0.2).toFixed(2)), e),
          text: String(d.es || d.zh || "").trim(),
          trMap
        };
      });

      const nextEntry = {
        ...(entry || {}),
        status: "done",
        items: aligned,
        device: (entry && entry.device) || "script-align",
        engine: "script-align"
      };
      liveCache[key] = nextEntry;
      await persistEditedLiveEntry(seg, nextEntry);
      if (subSourceSel.value !== "live" && subSourceSel.value !== "compare") {
        subSourceSel.value = "live";
        localStorage.setItem(KEYS.subSource, "live");
      }
      syncVideoVttTrack(nextEntry.items, subSourceSel.value);
      renderDialogues();
      updateActiveDialogue({ forceScroll: true });
      showOsd(`🎯 已将 ${aligned.length} 句剧本文案精准对齐到实听时间轴`);
    } finally {
      btnAlignScriptAsrEl.disabled = false;
    }
  };
}

document.getElementById("btn-export-collab").onclick = async () => {
  if (!approvals.length && !Object.keys(flags).length) {
    alert("当前剧集还没有重生备注或审批批注。");
    return;
  }
  const jsonText = buildCollabJson({ dramaName: currentDramaName, flags, approvals });
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  await exportBlobWithPathDialog({
    blob,
    defaultFileName: `${currentDramaName}_审片协作包.json`,
    title: "📦 导出审片协作包 (.json)",
    summary: `《${currentDramaName}》协作数据交换包，请选择导出路径：`,
    mimeType: "application/json",
    acceptExt: ".json"
  });
};

const collabInputEl = document.getElementById("collab-file-input");
document.getElementById("btn-import-collab").onclick = () => collabInputEl.click();
collabInputEl.onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const raw = await file.text();
    const pkg = parseCollabJson(raw);
    let addedFlags = 0;
    Object.keys(pkg.flags).forEach((sid) => {
      if (!flags[sid]) addedFlags++;
      flags[sid] = pkg.flags[sid];
    });
    const existIds = new Set(approvals.map((a) => a.id));
    let addedAp = 0;
    pkg.approvals.forEach((ap) => {
      if (ap && ap.id && !existIds.has(ap.id)) {
        approvals.push(ap);
        existIds.add(ap.id);
        addedAp++;
      }
    });
    approvals.sort((a, b) => {
      const c1 = String(a.epCode || "").localeCompare(String(b.epCode || ""), undefined, { numeric: true });
      if (c1 !== 0) return c1;
      const c2 = String(a.segmentId || "").localeCompare(String(b.segmentId || ""), undefined, { numeric: true });
      if (c2 !== 0) return c2;
      return Number(a.timeSec || 0) - Number(b.timeSec || 0);
    });
    saveFlags();
    saveApprovals();
    loadCurrent(true);
    settingsModalEl.hidden = true;
    showOsd(`📥 已导入 ${addedAp} 条批注 + ${addedFlags} 场重生备注`);
  } catch (err) {
    alert(`导入协作包失败：${err.message}`);
  }
};

document.getElementById("btn-clear-project-notes").onclick = () => {
  if (!confirm(`确定要清空《${currentDramaName}》的所有重生备注与审批批注吗？此操作不可撤销。`)) return;
  flags = {};
  approvals = [];
  clearProjectNotes(currentDramaName);
  updateNoteCounts();
  loadCurrent(true);
  settingsModalEl.hidden = true;
  showOsd("🗑 已清空当前剧集备注");
};

const siteBackupInputEl = document.getElementById("site-backup-file-input");
const btnExportSiteBackup = document.getElementById("btn-export-site-backup");
const btnImportSiteBackup = document.getElementById("btn-import-site-backup");
if (btnExportSiteBackup) {
  btnExportSiteBackup.onclick = async () => {
    const pkg = exportFullSiteBackup();
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json;charset=utf-8" });
    const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const out = await exportBlobWithPathDialog({
      blob,
      defaultFileName: `drama-review-site-backup-${ts}.json`,
      title: "📤 导出全站数据备份 (.json)",
      summary: `共包含 ${pkg.keyCount} 项全站配置与审片数据，请选择导出路径：`,
      mimeType: "application/json",
      acceptExt: ".json"
    });
    if (!out.cancelled) {
      showOsd(`📤 已导出全站数据备份（${pkg.keyCount} 项 · ${out.fileName}）`);
    }
  };
}
if (btnImportSiteBackup && siteBackupInputEl) {
  btnImportSiteBackup.onclick = () => siteBackupInputEl.click();
  siteBackupInputEl.onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const res = importFullSiteBackup(raw);
      flags = loadProjectFlags(currentDramaName);
      approvals = loadProjectApprovals(currentDramaName);
      trims = loadProjectTrims(currentDramaName);
      reviews = loadProjectReviews(currentDramaName);
      scriptEdits = loadProjectScriptEdits(currentDramaName);
      glossaryEntries = loadProjectGlossary(currentDramaName);
      llmTranslateCfg = loadLlmTranslateConfig();
      asrEngineCfg = loadAsrEngineConfig();
      syncAdvancedAsrSettingsUi();
      prefs = loadPrefs();
      applyAppearance(prefs);
      renderRegenChips();
      loadCurrent(true);
      settingsModalEl.hidden = true;
      showOsd(`📥 全站数据搬家完成：已恢复 ${res.restoredKeysCount} 项配置与批注`);
    } catch (err) {
      alert(`导入全站数据失败：${err.message}`);
    }
  };
}

btnExportFlags.onclick = () => {
  if (noteMode === "approval") copyApprovalList();
  else copyRegenList();
};

speedSel.onchange = () => { player.playbackRate = parseFloat(speedSel.value); };
document.getElementById("loop-one").onchange = () => { player.loop = document.getElementById("loop-one").checked; };
document.getElementById("btn-prev").onclick = () => stepSegment(-1);
document.getElementById("btn-next").onclick = () => stepSegment(1);
const helpModalEl = document.getElementById("help-modal");
const btnGuideEl = document.getElementById("btn-guide");
const guideGridEl = document.getElementById("guide-grid");

function setGuideSection(section = "all") {
  const target = section || "all";
  document.querySelectorAll("#guide-tabs .guide-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.guideTab === target);
  });
  document.querySelectorAll("#guide-grid .guide-card").forEach((card) => {
    card.hidden = target !== "all" && card.dataset.guideSec !== target;
  });
  if (guideGridEl) guideGridEl.classList.toggle("single-col", target !== "all");
}

function openGuideModal(section = "all") {
  if (settingsModalEl) settingsModalEl.hidden = true;
  setGuideSection(section);
  if (helpModalEl) helpModalEl.hidden = false;
}

function closeGuideModal() {
  if (helpModalEl) helpModalEl.hidden = true;
}

document.getElementById("btn-help")?.addEventListener("click", () => openGuideModal("all"));
if (btnGuideEl) btnGuideEl.onclick = () => openGuideModal("all");
document.getElementById("btn-close-help")?.addEventListener("click", closeGuideModal);
if (helpModalEl) {
  helpModalEl.onclick = (e) => {
    if (e.target === helpModalEl) closeGuideModal();
  };
}
document.querySelectorAll("#guide-tabs .guide-tab").forEach((tab) => {
  tab.onclick = () => setGuideSection(tab.dataset.guideTab || "all");
});
document.getElementById("btn-guide-open-shortcuts")?.addEventListener("click", () => {
  closeGuideModal();
  document.getElementById("btn-shortcuts")?.click();
});

let osdTimer = null;
function showOsd(text) {
  if (!osdToastEl || !prefs.showOsd) return;
  osdToastEl.textContent = text;
  osdToastEl.classList.add("show");
  if (osdTimer) clearTimeout(osdTimer);
  osdTimer = setTimeout(() => osdToastEl.classList.remove("show"), 900);
}

function toggleCinemaMode() {
  const active = document.body.classList.toggle("cinema-mode");
  const btn = document.getElementById("btn-cinema");
  if (btn) {
    btn.classList.toggle("active-toggle", active);
    btn.textContent = active ? "🖥 退出专注" : "🖥 专注";
  }
  showOsd(active ? "🖥 进入影院专注模式" : "🖥 恢复分栏工作台");
}
document.getElementById("btn-cinema").onclick = toggleCinemaMode;

function seekBy(deltaSec) {
  if (player.style.display === "none") return;
  const dur = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : Infinity;
  const next = Math.max(0, Math.min(dur, (player.currentTime || 0) + deltaSec));
  player.currentTime = next;
  showOsd(`${deltaSec > 0 ? "⏩ 快进" : "⏪ 快退"} ${Math.abs(deltaSec)} 秒 (${next.toFixed(1)}s)`);
}

function adjustVolume(delta) {
  player.muted = false;
  player.volume = Math.max(0, Math.min(1, Number((player.volume + delta).toFixed(2))));
  showOsd(`🔊 音量 ${Math.round(player.volume * 100)}%`);
}

function toggleMute() {
  player.muted = !player.muted;
  showOsd(player.muted ? "🔇 已静音" : `🔊 恢复音量 (${Math.round(player.volume * 100)}%)`);
}

function toggleFullscreen() {
  const target = videoWrapEl || player;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    if (exitFn) exitFn.call(document).catch(() => {});
    showOsd("⛶ 退出全屏");
  } else {
    const reqFn = target.requestFullscreen || target.webkitRequestFullscreen;
    if (reqFn) reqFn.call(target).catch(() => {});
    showOsd("⛶ 进入全屏（保留双语字幕）");
  }
}

function stepFrame(dir) {
  if (player.style.display === "none") return;
  if (!player.paused) player.pause();
  const dur = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : Infinity;
  const fps = getEffectiveFps();
  const cur = isScrubbing && scrubDisplayTime !== null ? scrubDisplayTime : (player.currentTime || 0);
  const nextFrame = Math.max(0, Math.round(cur * fps) + dir);
  const maxSafe = Number.isFinite(dur) && dur > 0.002 ? dur - 0.001 : dur;
  const next = Math.max(0, Math.min(maxSafe, nextFrame / fps));
  player.currentTime = next;
  updateTimelinePlayhead(next);
  updateActiveDialogue({ forceScroll: true, timeOverride: next });
  showOsd(`🎞 第 ${nextFrame} 帧 (${dir > 0 ? "+1" : "-1"} · ${fmtTimeWithCentis(next)})`);
}

function adjustSpeed(deltaOrReset) {
  const next = deltaOrReset === 0
    ? 1
    : Math.max(0.5, Math.min(2.5, Number(((player.playbackRate || 1) + deltaOrReset).toFixed(2))));
  player.playbackRate = next;
  const strVal = String(next);
  if (!Array.from(speedSel.options).some((o) => Number(o.value) === next)) {
    const opt = document.createElement("option");
    opt.value = strVal;
    opt.textContent = `${next}x`;
    speedSel.appendChild(opt);
  }
  speedSel.value = strVal;
  showOsd(`⚡ 倍速 ${next}x`);
}

function refreshShortcutHints(bindings) {
  const b = bindings || {};
  const k = (id) => formatBinding(b[id]);
  const hintEl = document.getElementById("shortcuts-hint");
  if (hintEl) {
    hintEl.textContent =
      `快捷键：${k("playPause")} 播放/暂停 · ${k("seekBack5")}/${k("seekForward5")} 快退快进5s · ` +
      `${k("volUp")}/${k("volDown")} 音量 · ${k("toggleFullscreen")} 全屏 · ${k("cycleSub")} 字幕 · ` +
      `${k("toggleFlag")} 标重跑 · ${k("addApprovalNote")} 打点 · ${k("toggleHelp")} 更多`;
  }
  const ep = DATA[curEpIdx];
  const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
  if (!seg || !flags[seg.segment_id]) {
    btnFlag.textContent = `⚑ 标记此场需重跑 (${k("toggleFlag")})`;
  }
}

function runShortcutAction(actionId) {
  switch (actionId) {
    case "playPause":
      if (player.style.display === "none") return;
      if (player.paused) {
        player.play().catch(() => {});
        showOsd("▶ 播放");
      } else {
        player.pause();
        showOsd("⏸ 暂停");
      }
      break;
    case "seekBack5": seekBy(-5); break;
    case "seekForward5": seekBy(5); break;
    case "seekBack10": seekBy(-10); break;
    case "seekForward10": seekBy(10); break;
    case "volUp": adjustVolume(0.1); break;
    case "volDown": adjustVolume(-0.1); break;
    case "toggleMute": toggleMute(); break;
    case "toggleFullscreen": toggleFullscreen(); break;
    case "speedDown": adjustSpeed(-0.25); break;
    case "speedUp": adjustSpeed(0.25); break;
    case "speedReset": adjustSpeed(0); break;
    case "frameBack": stepFrame(-1); break;
    case "frameForward": stepFrame(1); break;
    case "toggleCinema": toggleCinemaMode(); break;
    case "prevSeg": stepSegment(-1); showOsd("⏮ 上一分场"); break;
    case "nextSeg": stepSegment(1); showOsd("⏭ 下一分场"); break;
    case "prevEp":
      if (DATA.length && curEpIdx > 0) {
        selectEpisode(curEpIdx - 1, 0);
        showOsd(`📺 ${DATA[curEpIdx].ep_code}`);
      }
      break;
    case "nextEp":
      if (DATA.length && curEpIdx + 1 < DATA.length) {
        selectEpisode(curEpIdx + 1, 0);
        showOsd(`📺 ${DATA[curEpIdx].ep_code}`);
      }
      break;
    case "cycleSub": {
      const order = ["bilingual", "zh", "off"];
      const labels = { bilingual: "双语字幕", zh: "仅译文", off: "关闭字幕" };
      subModeSel.value = order[(order.indexOf(subModeSel.value) + 1) % order.length];
      try { localStorage.setItem(KEYS.subMode, subModeSel.value); } catch (_e) {}
      updateActiveDialogue();
      showOsd(`💬 ${labels[subModeSel.value]}`);
      break;
    }
    case "retranscribe": {
      const ep = DATA[curEpIdx];
      const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
      if (seg) {
        if (subSourceSel.value === "script") {
          subSourceSel.value = (seg.dialogues && seg.dialogues.length) ? "compare" : "live";
          try { localStorage.setItem(KEYS.subSource, subSourceSel.value); } catch (_e) {}
        }
        runLiveTranscribe(seg, { force: true, prefetch: false });
        showOsd("🎧 重新听译当前场");
      }
      break;
    }
    case "toggleFlag":
      toggleFlag();
      break;
    case "toggleApprove":
      toggleApproveCurrentSegment();
      break;
    case "addApprovalNote":
      setNoteMode("approval");
      captureCurrentTime(Boolean(prefs.autoPauseOnApproval));
      approvalInput.focus();
      showOsd(`📍 已抓取 ${approvalTimeInput.value}，请输入审批批注`);
      break;
    case "setTrimIn":
      setSegmentTrimIn();
      break;
    case "setTrimOut":
      setSegmentTrimOut();
      break;
    case "clearTrim":
      clearSegmentTrim();
      break;
    case "toggleZoom":
      if (uxStudio) uxStudio.cycleZoom();
      break;
    case "toggleSafeArea":
      if (uxStudio) {
        const nextSafe = !uxStudio.isSafeAreaVisible();
        updatePrefs({ safeAreaGuide: nextSafe });
        showOsd(nextSafe ? "📐 已开启 9:16 平台安全区参考框" : "📐 已隐藏安全区参考框");
      }
      break;
    case "setLoopA":
      if (uxStudio) uxStudio.setLoopPointA();
      break;
    case "setLoopB":
      if (uxStudio) uxStudio.setLoopPointB();
      break;
    case "togglePiP":
      if (uxStudio) uxStudio.togglePiP();
      break;
    case "undoAction":
      performUndo();
      break;
    case "redoAction":
      performRedo();
      break;
    case "openSearch":
      if (typeof openGlobalSearch === "function") openGlobalSearch();
      break;
  }
}

function isSegmentLiveReadyForTarget(seg, tl) {
  if (!seg || !seg.available) return true;
  const ex = liveCache[getLiveKey(seg)];
  if (!ex || ex.status !== "done") return false;
  if (subSourceSel.value === "ext_raw") return true;
  const target = tl || targetLangSel.value || "zh-CN";
  for (const it of ex.items || []) {
    if (!it || !it.text) continue;
    const tr = it.trMap && it.trMap[target];
    if (!tr || isSuspiciousTranslation(it.text, tr, target)) return false;
  }
  return true;
}

function getFullDramaTransStats(tl) {
  const target = tl || targetLangSel.value || "zh-CN";
  let total = 0;
  let done = 0;
  let loading = 0;
  for (const ep of DATA) {
    for (const seg of (ep && ep.segments) || []) {
      if (!seg || !seg.available) continue;
      total++;
      const ex = liveCache[getLiveKey(seg)];
      if (ex && ex.status === "loading") loading++;
      else if (isSegmentLiveReadyForTarget(seg, target)) done++;
    }
  }
  return { total, done, loading };
}

function updateSidebarTransBadges() {
  if (!epListEl) return;
  const tl = targetLangSel.value || "zh-CN";
  epListEl.querySelectorAll(".ep-trans-badge[data-ep-trans]").forEach((badge) => {
    const idx = parseInt(badge.dataset.epTrans, 10);
    const ep = DATA[idx];
    if (!ep || !Array.isArray(ep.segments)) {
      badge.hidden = true;
      return;
    }
    let ready = 0;
    let done = 0;
    for (const seg of ep.segments) {
      if (!seg || !seg.available) continue;
      ready++;
      if (isSegmentLiveReadyForTarget(seg, tl)) done++;
    }
    if (!ready || done === 0) {
      badge.hidden = true;
      return;
    }
    badge.hidden = false;
    if (done >= ready) {
      badge.className = "ep-trans-badge done";
      badge.textContent = "🎧✓";
      badge.title = `${ep.ep_code || ""} 全场实时翻译已完成 (${done}/${ready})`;
    } else {
      badge.className = "ep-trans-badge partial";
      badge.textContent = `🎧${done}/${ready}`;
      badge.title = `${ep.ep_code || ""} 已完成实时翻译 ${done}/${ready} 场`;
    }
  });
}

function updateFullDramaTransUi() {
  const tl = targetLangSel.value || "zh-CN";
  const stats = getFullDramaTransStats(tl);
  const job = fullDramaTransJob;
  const pct = stats.total > 0 ? Math.min(100, Math.round((stats.done * 100) / stats.total)) : 0;

  if (fullDramaTransPillEl) {
    if (!DATA.length || !stats.total) {
      fullDramaTransPillEl.hidden = true;
      fullDramaTransPillEl.className = "pill full-trans-pill";
    } else if (job && job.running && !job.paused) {
      fullDramaTransPillEl.hidden = false;
      fullDramaTransPillEl.className = "pill full-trans-pill running";
      fullDramaTransPillEl.style.setProperty("--pct", `${Math.max(4, pct)}%`);
      const epTag = job.currentEpCode ? `${job.currentEpCode} · ` : "";
      fullDramaTransPillEl.textContent = `⚡ 全剧翻译中 ${epTag}${stats.done}/${stats.total} (${pct}%)`;
      fullDramaTransPillEl.title = "后台正在实时听译并翻译全剧所有集数，点击可暂停";
    } else if (job && job.paused) {
      fullDramaTransPillEl.hidden = false;
      fullDramaTransPillEl.className = "pill full-trans-pill paused";
      fullDramaTransPillEl.style.removeProperty("--pct");
      fullDramaTransPillEl.textContent = `⏸ 全剧翻译已暂停 ${stats.done}/${stats.total}`;
      fullDramaTransPillEl.title = "点击继续后台实时翻译剩余集数";
    } else if (stats.done >= stats.total) {
      fullDramaTransPillEl.hidden = false;
      fullDramaTransPillEl.className = "pill full-trans-pill done";
      fullDramaTransPillEl.style.removeProperty("--pct");
      fullDramaTransPillEl.textContent = `✅ 全剧已译 ${stats.done}/${stats.total} 场`;
      fullDramaTransPillEl.title = "全剧所有集数与分场均已完成实时翻译缓存";
    } else if (stats.done > 0) {
      fullDramaTransPillEl.hidden = false;
      fullDramaTransPillEl.className = "pill full-trans-pill paused";
      fullDramaTransPillEl.style.removeProperty("--pct");
      fullDramaTransPillEl.textContent = `⚡ 全剧已译 ${stats.done}/${stats.total}（点此继续）`;
      fullDramaTransPillEl.title = "点击在后台补全其余集数的实时翻译";
    } else {
      fullDramaTransPillEl.hidden = true;
    }
  }

  if (btnPretranslateEpEl) {
    if (job && job.running && !job.paused) {
      btnPretranslateEpEl.textContent = `⏹ 全剧翻译 ${stats.done}/${stats.total}`;
      btnPretranslateEpEl.classList.add("active");
    } else if (job && job.paused) {
      btnPretranslateEpEl.textContent = `▶ 继续全剧 (${stats.done}/${stats.total})`;
      btnPretranslateEpEl.classList.remove("active");
    } else if (stats.total > 0 && stats.done >= stats.total) {
      btnPretranslateEpEl.textContent = "✅ 全剧已译";
      btnPretranslateEpEl.classList.remove("active");
    } else {
      btnPretranslateEpEl.textContent = "⚡ 全剧翻译";
      btnPretranslateEpEl.classList.remove("active");
    }
  }
}

function scheduleFullDramaProgressUiSync() {
  if (fullDramaUiRefreshTimer) return;
  fullDramaUiRefreshTimer = setTimeout(() => {
    fullDramaUiRefreshTimer = null;
    updateSidebarTransBadges();
    updateFullDramaTransUi();
    if (jyModalEl && !jyModalEl.hidden && jyExportMode === "batch") {
      const now = Date.now();
      if (now - lastJyBatchRefreshMs > 450) {
        lastJyBatchRefreshMs = now;
        if (typeof renderJyBatchEpList === "function") renderJyBatchEpList({ inPlacePreferred: true });
      }
    }
  }, 120);
}

function cancelFullDramaTranslation() {
  if (fullDramaStartTimer) {
    clearTimeout(fullDramaStartTimer);
    fullDramaStartTimer = null;
  }
  fullDramaSessionSeq++;
  if (fullDramaTransJob) {
    fullDramaTransJob.cancelled = true;
    fullDramaTransJob.running = false;
    fullDramaTransJob = null;
  }
  epPretransJob = null;
  updateSidebarTransBadges();
  updateFullDramaTransUi();
}

function pauseFullDramaTranslation() {
  if (!fullDramaTransJob || !fullDramaTransJob.running) return;
  fullDramaSessionSeq++;
  fullDramaTransJob.cancelled = true;
  fullDramaTransJob.running = false;
  fullDramaTransJob.paused = true;
  epPretransJob = null;
  updateFullDramaTransUi();
  showOsd("⏸ 已暂停后台全剧实时翻译（再次点击即可续传）");
}

function pickNextFullDramaTarget(attemptedKeys, tl) {
  if (!Array.isArray(DATA) || !DATA.length) return null;
  const order = [];
  const startEp = Math.max(0, Math.min(DATA.length - 1, curEpIdx));
  const curSegs = (DATA[startEp] && DATA[startEp].segments) || [];
  const startSeg = Math.max(0, Math.min(Math.max(0, curSegs.length - 1), curSegIdx));

  // Dynamic priority: active segment onward -> later episodes -> earlier episodes -> earlier segments in active ep
  for (let si = startSeg; si < curSegs.length; si++) {
    order.push({ epIdx: startEp, ep: DATA[startEp], seg: curSegs[si] });
  }
  for (let ei = startEp + 1; ei < DATA.length; ei++) {
    for (const seg of (DATA[ei] && DATA[ei].segments) || []) {
      order.push({ epIdx: ei, ep: DATA[ei], seg });
    }
  }
  for (let ei = 0; ei < startEp; ei++) {
    for (const seg of (DATA[ei] && DATA[ei].segments) || []) {
      order.push({ epIdx: ei, ep: DATA[ei], seg });
    }
  }
  for (let si = 0; si < startSeg; si++) {
    order.push({ epIdx: startEp, ep: DATA[startEp], seg: curSegs[si] });
  }

  let sawLoading = false;
  for (const item of order) {
    const seg = item.seg;
    if (!seg || !seg.available) continue;
    const key = getLiveKey(seg);
    if (attemptedKeys.has(key)) continue;
    if (isSegmentLiveReadyForTarget(seg, tl)) continue;
    const ex = liveCache[key];
    if (ex && ex.status === "loading") {
      sawLoading = true;
      continue;
    }
    return { ...item, key };
  }
  return sawLoading ? { deferredLoading: true } : null;
}

async function translateAllDramaScriptDialogues(job, tl) {
  const texts = [];
  const seen = new Set();
  for (const ep of DATA) {
    for (const seg of (ep && ep.segments) || []) {
      for (const d of (seg && seg.dialogues) || []) {
        if (!d || !d.es) continue;
        const cached = d.trMap && d.trMap[tl];
        const hasZh = tl === "zh-CN" && d.zh && !isSuspiciousTranslation(d.es, d.zh, "zh-CN");
        if ((!cached || isSuspiciousTranslation(d.es, cached, tl)) && !hasZh && !seen.has(d.es)) {
          seen.add(d.es);
          texts.push(d.es);
        }
      }
    }
  }
  if (!texts.length) return;
  const BATCH = 40;
  for (let i = 0; i < texts.length; i += BATCH) {
    if (job.cancelled || fullDramaSessionSeq !== job.session) return;
    const chunk = texts.slice(i, i + BATCH);
    try {
      const res = await translateTexts(chunk, "auto", tl, getTranslateOpts());
      if (job.cancelled || fullDramaSessionSeq !== job.session) return;
      if (res && res.ok && res.map) {
        let curTouched = false;
        const curEp = DATA[curEpIdx];
        const curSeg = curEp && curEp.segments ? curEp.segments[curSegIdx] : null;
        for (const ep of DATA) {
          for (const seg of (ep && ep.segments) || []) {
            for (const d of (seg && seg.dialogues) || []) {
              const hit = res.map[d.es];
              if (hit && hit.text) {
                if (!d.trMap) d.trMap = {};
                d.trMap[tl] = hit.text;
                if (seg === curSeg) curTouched = true;
              }
            }
          }
        }
        if (curTouched) {
          renderDialogues();
          updateActiveDialogue();
        }
      }
    } catch (_e) {}
  }
}

async function startFullDramaTranslation({ auto = false } = {}) {
  if (!DATA.length) {
    if (!auto) showOsd("ℹ️ 请先拖入或打开剧集后再开始全剧翻译");
    return;
  }
  if (fullDramaStartTimer) {
    clearTimeout(fullDramaStartTimer);
    fullDramaStartTimer = null;
  }
  if (fullDramaTransJob && fullDramaTransJob.running) {
    return;
  }
  if (asrEngineCfg.engine !== "browser") {
    await ensureBridgeHealthChecked();
  }
  const tl = targetLangSel.value || "zh-CN";
  const initialStats = getFullDramaTransStats(tl);
  if (!initialStats.total) return;

  const session = ++fullDramaSessionSeq;
  const job = {
    session,
    running: true,
    paused: false,
    cancelled: false,
    currentEpCode: (DATA[curEpIdx] && DATA[curEpIdx].ep_code) || "",
    done: initialStats.done,
    total: initialStats.total
  };
  fullDramaTransJob = job;
  epPretransJob = job;
  updateFullDramaTransUi();

  if (auto && initialStats.done < initialStats.total) {
    showOsd(`⚡ 已自动开启后台全剧实时翻译（${DATA.length} 集 · 共 ${initialStats.total} 场）`);
  }

  // Stage 1: Batch-translate all external script / SRT lines across the entire drama immediately
  if (subSourceSel.value !== "ext_raw") {
    await translateAllDramaScriptDialogues(job, tl);
  }
  if (job.cancelled || fullDramaSessionSeq !== session) return;

  // Stage 2: Decoupled dynamic-priority ASR -> pre-extract lookahead -> 3-way concurrent background translation pool
  const attemptedKeys = new Set();
  const asrWorkersCount = canUseLocalAsr() ? 2 : 1;
  const bgTransQueue = [];
  let asrStageDone = false;
  let bgWakeResolve = null;

  const wakeBgTrans = () => {
    if (bgWakeResolve) {
      const fn = bgWakeResolve;
      bgWakeResolve = null;
      fn();
    }
  };

  async function finishEntryTranslationAndUi(seg, key, entry, idbKey) {
    if (!entry || entry.status !== "done") return;
    const activeTl = targetLangSel.value || "zh-CN";
    if (subSourceSel.value !== "ext_raw" && entry.items && entry.items.length) {
      const hintInfo = asrLangSel.value === "auto" ? inferDramaHintLang(seg) : { lang: "" };
      await translateLiveEntry(entry, activeTl, { force: false, hintLang: hintInfo.lang });
      const resolvedIdbKey = idbKey || (() => {
        const v = getActiveVersion(seg);
        return v && v.file ? buildTranscriptCacheKey(v.file, asrLangSel.value || "auto", modelSel.value) : "";
      })();
      if (resolvedIdbKey) await idbPutTranscript(resolvedIdbKey, entry);
    } else if (idbKey && entry.items && entry.items.length) {
      await idbPutTranscript(idbKey, entry);
    }
    const ce = DATA[curEpIdx];
    const cs = ce && ce.segments ? ce.segments[curSegIdx] : null;
    if (cs && getLiveKey(cs) === key) {
      renderDialogues();
      updateActiveDialogue();
      syncVideoVttTrack(entry.items, subSourceSel.value);
    }
    const latest = getFullDramaTransStats(targetLangSel.value || "zh-CN");
    job.done = latest.done;
    job.total = latest.total;
    scheduleFullDramaProgressUiSync();
  }

  async function bgTransWorker() {
    while (!job.cancelled && fullDramaSessionSeq === session && fullDramaTransJob === job) {
      const task = bgTransQueue.shift();
      if (!task) {
        if (asrStageDone) break;
        await new Promise((resolve) => {
          bgWakeResolve = resolve;
          setTimeout(resolve, 180);
        });
        continue;
      }
      try {
        await finishEntryTranslationAndUi(task.seg, task.key, task.entry, task.idbKey);
      } catch (_e) {}
    }
  }

  async function asrWorker() {
    while (!job.cancelled && fullDramaSessionSeq === session && fullDramaTransJob === job) {
      const activeTl = targetLangSel.value || "zh-CN";
      const pick = pickNextFullDramaTarget(attemptedKeys, activeTl);
      if (!pick) break;
      if (pick.deferredLoading) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }

      const { ep, seg, key } = pick;
      attemptedKeys.add(key);
      job.currentEpCode = (ep && ep.ep_code) || "";
      updateFullDramaTransUi();

      // Overlap next segment's Web Audio 16kHz extraction while Whisper processes this segment
      const nextLookahead = pickNextFullDramaTarget(attemptedKeys, activeTl);
      if (nextLookahead && nextLookahead.seg) {
        preExtractAudioForSeg(nextLookahead.seg);
      }

      try {
        const existing = liveCache[key];
        if (existing && existing.status === "done") {
          bgTransQueue.push({ seg, key, entry: existing, idbKey: "" });
          wakeBgTrans();
        } else {
          const runRes = await runLiveTranscribe(seg, { force: false, prefetch: true, deferTranslation: true });
          if (runRes && runRes.deferred && runRes.entry) {
            bgTransQueue.push({ seg, key, entry: runRes.entry, idbKey: runRes.idbKey });
            wakeBgTrans();
          }
        }
      } catch (_err) {}

      if (job.cancelled || fullDramaSessionSeq !== session) return;
      scheduleFullDramaProgressUiSync();
      // Yield briefly to keep UI scrolling & video frame scrubbing silky smooth
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  const transWorkersPromise = Promise.all(Array.from({ length: 3 }, () => bgTransWorker()));
  await Promise.all(Array.from({ length: asrWorkersCount }, () => asrWorker()));
  asrStageDone = true;
  wakeBgTrans();
  await transWorkersPromise;

  if (job.cancelled || fullDramaSessionSeq !== session || fullDramaTransJob !== job) return;
  job.running = false;
  job.paused = false;
  epPretransJob = null;
  updateSidebarTransBadges();
  updateFullDramaTransUi();
  if (jyModalEl && !jyModalEl.hidden && jyExportMode === "batch" && typeof renderJyBatchEpList === "function") {
    renderJyBatchEpList({ inPlacePreferred: true });
  }
  const finalStats = getFullDramaTransStats(targetLangSel.value || "zh-CN");
  if (!auto && finalStats.total > 0) {
    showOsd(`✅ 全剧实时听译完成（${DATA.length} 集 · ${finalStats.done}/${finalStats.total} 场）`);
  } else if (auto && finalStats.total > 0 && finalStats.done >= finalStats.total && initialStats.done < initialStats.total) {
    showOsd(`✅ 全剧已自动完成实时翻译（${DATA.length} 集 · ${finalStats.done} 场）`);
  }
}

function scheduleAutoFullDramaTranslation({ delayMs = 280 } = {}) {
  if (!isAutoFullDramaTransEnabled() || !DATA.length) return;
  if (fullDramaStartTimer) clearTimeout(fullDramaStartTimer);
  const snapSeq = ++fullDramaSessionSeq;
  if (fullDramaTransJob) {
    fullDramaTransJob.cancelled = true;
    fullDramaTransJob.running = false;
    fullDramaTransJob = null;
  }
  fullDramaStartTimer = setTimeout(() => {
    fullDramaStartTimer = null;
    if (fullDramaSessionSeq !== snapSeq || !DATA.length || !isAutoFullDramaTransEnabled()) return;
    startFullDramaTranslation({ auto: true });
  }, delayMs);
}

function toggleFullDramaTranslation() {
  if (fullDramaTransJob && fullDramaTransJob.running && !fullDramaTransJob.paused) {
    pauseFullDramaTranslation();
  } else {
    startFullDramaTranslation({ auto: false });
  }
}

function cancelEpisodePretranslate() {
  cancelFullDramaTranslation();
}

function toggleEpisodePretranslate() {
  toggleFullDramaTranslation();
}

if (btnPretranslateEpEl) btnPretranslateEpEl.onclick = toggleFullDramaTranslation;
if (fullDramaTransPillEl) fullDramaTransPillEl.onclick = toggleFullDramaTranslation;
if (chkAutoFullDramaTransEl) {
  chkAutoFullDramaTransEl.checked = isAutoFullDramaTransEnabled();
  chkAutoFullDramaTransEl.onchange = () => {
    const on = chkAutoFullDramaTransEl.checked;
    setAutoFullDramaTransEnabled(on);
    if (on && DATA.length && !(fullDramaTransJob && fullDramaTransJob.running)) {
      startFullDramaTranslation({ auto: true });
      showOsd("⚡ 已开启导入剧集后自动实时翻译全剧");
    } else if (!on) {
      showOsd("已关闭自动实时翻译全剧（仍可随时点「⚡ 全剧翻译」手动启动）");
    }
  };
}

const QUICK_COMMANDS = [
  { key: "cmd_guide", title: "📖 打开全板块操作说明", desc: "分 6 大板块速查导入、逐帧、听译、审批与剪映联动功能", run: () => openGuideModal("all") },
  { key: "cmd_pretrans", title: "⚡ 启动/暂停全剧后台实时翻译", desc: "自动后台连续识别并翻译全剧所有集数与分场（随观看动态优先）", run: () => toggleFullDramaTranslation() },
  { key: "cmd_safe", title: "📐 切换 TikTok/Reels 9:16 安全区框", desc: "预览平台右侧按钮与底部字幕遮挡区", run: () => runShortcutAction("toggleSafeArea") },
  { key: "cmd_zoom", title: "🔍 切换画面局部放大镜 (1x/2x/3x)", desc: "放大检视手部、脸部、道具细节", run: () => runShortcutAction("toggleZoom") },
  { key: "cmd_vocal", title: "🎙 切换 Web Audio 人声清晰增强", desc: "压低 BGM 低频并提亮外语人声频段", run: () => document.getElementById("btn-vocal-boost")?.click() },
  { key: "cmd_pip", title: "🗗 开启/退出画中画小窗 (PiP)", desc: "悬浮视频窗口边看边对台词表", run: () => runShortcutAction("togglePiP") },
  { key: "cmd_annotate", title: "✏️ 打开帧画笔圈注（红框/箭头批注）", desc: "在当前帧画红框圈出穿帮部位再写入批注", run: () => document.getElementById("btn-annotate-frame")?.click() },
  { key: "cmd_preset_dir", title: "🧑‍💻 切至「导演审片版」工作台", desc: "审批模式 + 打点暂停 + 开启安全框", run: () => applyWorkspacePreset("director") },
  { key: "cmd_preset_regen", title: "🧑‍💻 切至「生成师改片版」工作台", desc: "重生模式 + 仅显示待修镜头", run: () => applyWorkspacePreset("regen") },
  { key: "cmd_preset_sub", title: "🧑‍💻 切至「字幕校对版」工作台", desc: "双语对照 + 宽台词栏 + 影视黄字幕", run: () => applyWorkspacePreset("sub") },
  { key: "cmd_appearance", title: "🎨 打开主题皮肤与个性化工作台", desc: "切换 5 套皮肤、字幕字体/顺序与描边", run: () => document.getElementById("btn-appearance")?.click() },
  { key: "cmd_settings", title: "⚙️ 打开设置、术语表与 AI 翻译配置", desc: "配置 faster-whisper、剧集术语锁、AI 润色", run: () => document.getElementById("btn-settings")?.click() },
  { key: "cmd_srt", title: "📄 导出当前集 .srt 字幕文件", desc: "下载当前激活分集的整合字幕", run: () => document.getElementById("btn-export-srt")?.click() },
  { key: "cmd_undo", title: "↶ 撤销最近一次审片操作 (Ctrl/Cmd+Z)", desc: "恢复批注/标红/通过/裁剪/全剧替换", run: () => performUndo() }
];
let searchKbdIdx = 0;

const searchModalEl = document.getElementById("search-modal");
const searchInputEl = document.getElementById("global-search-input");
const searchCountEl = document.getElementById("global-search-count");
const searchResultsEl = document.getElementById("global-search-results");
const btnGlobalSearch = document.getElementById("btn-global-search");
const btnCloseSearch = document.getElementById("btn-close-search");
let searchScope = "all";

function highlightSearchText(text, query) {
  const safe = escHtml(String(text || ""));
  if (!query) return safe;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return safe.replace(new RegExp(`(${escaped})`, "ig"), '<mark class="search-mark">$1</mark>');
  } catch (_e) {
    return safe;
  }
}

function collectGlobalSearchHits(query, scope) {
  const q = String(query || "").trim().toLowerCase();
  if (!q || !DATA.length) return [];
  const tl = targetLangSel.value || "zh-CN";
  const hits = [];
  const epIdxByCode = new Map(DATA.map((e, i) => [e.ep_code, i]));

  DATA.forEach((ep, epIdx) => {
    const epCode = ep.ep_code || `EP${epIdx + 1}`;
    (ep.segments || []).forEach((seg, segIdx) => {
      if (scope === "all" || scope === "title") {
        const titleBlob = `${epCode} ${seg.segment_id} ${seg.title || ""} ${seg.summary || ""}`;
        if (titleBlob.toLowerCase().includes(q)) {
          hits.push({
            epIdx, segIdx, timeSec: null,
            tag: "🎬 镜号/摘要",
            loc: `${epCode} · ${seg.segment_id}`,
            body: `${seg.title || ""}${seg.summary ? " — " + seg.summary : ""}`
          });
        }
      }
      if (scope === "all" || scope === "sub") {
        const le = getLiveEntry(seg);
        if (le && Array.isArray(le.items)) {
          le.items.forEach((it) => {
            const tr = getLiveItemTranslation(it, tl) || "";
            const txt = `${tr} ${it.text || ""}`;
            if (txt.toLowerCase().includes(q)) {
              const t0 = Number(it.start || 0);
              hits.push({
                epIdx, segIdx, timeSec: t0,
                tag: `🎧 实听 ${fmtClockTime(t0)}`,
                loc: `${epCode} · ${seg.segment_id}`,
                body: tr ? `${tr} / ${it.text || ""}` : (it.text || "")
              });
            }
          });
        }
        (seg.dialogues || []).forEach((d) => {
          const tr = resolveScriptTranslation(d) || d.zh || "";
          const txt = `${tr} ${d.es || ""} ${d.speaker || ""}`;
          if (txt.toLowerCase().includes(q)) {
            const dur = seg.duration || 5;
            const t0 = Math.max(0, Number(d.start_ratio || 0) * dur);
            hits.push({
              epIdx, segIdx, timeSec: t0,
              tag: `📄 剧本 ${fmtClockTime(t0)}`,
              loc: `${epCode} · ${seg.segment_id}`,
              body: tr ? `${tr} / ${d.es || ""}` : (d.es || "")
            });
          }
        });
      }
      if (scope === "all" || scope === "flag") {
        const fl = flags[seg.segment_id];
        if (fl && `${seg.segment_id} ${fl.note || ""}`.toLowerCase().includes(q)) {
          hits.push({
            epIdx, segIdx, timeSec: null,
            tag: "⚑ 重生备注",
            loc: `${epCode} · ${seg.segment_id}`,
            body: fl.note || "（仅标红未填具体文字）"
          });
        }
      }
    });
  });

  if (scope === "all" || scope === "approval") {
    approvals.forEach((ap) => {
      const blob = `${ap.epCode || ""} ${ap.segmentId || ""} ${ap.category || ""} ${ap.comment || ""} ${ap.author || ""}`;
      if (!blob.toLowerCase().includes(q)) return;
      const epIdx = epIdxByCode.has(ap.epCode) ? epIdxByCode.get(ap.epCode) : 0;
      const ep = DATA[epIdx];
      const segIdx = ep && ep.segments ? Math.max(0, ep.segments.findIndex((s) => s.segment_id === ap.segmentId)) : 0;
      hits.push({
        epIdx, segIdx, timeSec: Number(ap.timeSec || 0),
        tag: `📋 审批 ${fmtClockTime(ap.timeSec || 0)}`,
        loc: `${ap.epCode || ""} · ${ap.segmentId || ""}`,
        body: `[${ap.category || "批注"}] ${ap.comment || ""}`
      });
    });
  }
  return hits.slice(0, 80);
}

function renderGlobalSearchResults() {
  if (!searchResultsEl || !searchCountEl || !searchInputEl) return;
  const q = searchInputEl.value.trim();
  const qLower = q.toLowerCase();
  const matchedCmds = (searchScope === "cmd" || searchScope === "all")
    ? QUICK_COMMANDS
        .filter((c) => !qLower || `${c.title} ${c.desc}`.toLowerCase().includes(qLower))
        .map((c) => ({
          isCmd: true,
          cmd: c,
          tag: "⚡ 快捷指令",
          loc: "工作台命令",
          body: `${c.title} — ${c.desc}`
        }))
    : [];

  let hits = [];
  if (searchScope === "cmd") {
    hits = matchedCmds;
  } else if (!q) {
    hits = matchedCmds;
  } else {
    const contentHits = collectGlobalSearchHits(q, searchScope);
    hits = [...matchedCmds.slice(0, 5), ...contentHits];
  }

  if (!hits.length) {
    searchCountEl.textContent = q ? "未命中匹配结果" : "请先加载剧集后再搜索";
    searchResultsEl.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:12px">未找到匹配内容或指令，可尝试更短关键词或切换筛选范围。</div>';
    return;
  }
  searchKbdIdx = Math.max(0, Math.min(searchKbdIdx, hits.length - 1));
  if (!q && searchScope !== "cmd") {
    searchCountEl.textContent = `展示 ${hits.length} 条快捷指令（输入关键词可同步搜全剧台词/批注）`;
  } else {
    searchCountEl.textContent = hits.length >= 80 ? "找到 80+ 条（仅展示前 80 条）" : `共 ${hits.length} 条结果（↑/↓ 选择 · Enter 直达）`;
  }
  searchResultsEl.innerHTML = hits.map((h, i) =>
    `<div class="search-hit${i === searchKbdIdx ? " kbd-focus" : ""}" data-idx="${i}">` +
    `<div class="search-hit-head"><span>${escHtml(h.loc)}</span><span>${escHtml(h.tag)}</span></div>` +
    `<div class="search-hit-body">${highlightSearchText(h.body, q)}</div></div>`
  ).join("");

  const executeHit = (h) => {
    if (!h) return;
    closeGlobalSearch();
    if (h.isCmd && h.cmd && typeof h.cmd.run === "function") {
      h.cmd.run();
      return;
    }
    const targetTime = h.timeSec;
    const sameEp = curEpIdx === h.epIdx;
    const sameSeg = sameEp && curSegIdx === h.segIdx;
    if (sameSeg && targetTime != null) {
      player.currentTime = Math.max(0, targetTime);
      player.play().catch(() => {});
    } else {
      selectEpisode(h.epIdx, h.segIdx);
      if (targetTime != null) {
        player.addEventListener("loadedmetadata", () => {
          player.currentTime = Math.min(Math.max(0, targetTime), Math.max(0, (player.duration || 1) - 0.1));
          player.play().catch(() => {});
        }, { once: true });
      }
    }
  };

  searchResultsEl._execHitByIdx = (idx) => executeHit(hits[idx]);
  searchResultsEl._hitsCount = hits.length;
  searchResultsEl.querySelectorAll(".search-hit").forEach((el) => {
    el.onclick = () => executeHit(hits[parseInt(el.dataset.idx, 10)]);
  });
}

function openGlobalSearch(defaultScope = null) {
  if (!searchModalEl) return;
  searchKbdIdx = 0;
  if (defaultScope) {
    searchScope = defaultScope;
    document.querySelectorAll("#search-scope-pills .search-scope-btn").forEach((b) => b.classList.toggle("active", b.dataset.scope === searchScope));
  }
  searchModalEl.hidden = false;
  if (searchInputEl) {
    searchInputEl.focus();
    searchInputEl.select();
  }
  renderGlobalSearchResults();
}

function closeGlobalSearch() {
  if (searchModalEl) searchModalEl.hidden = true;
}

if (btnGlobalSearch) btnGlobalSearch.onclick = () => openGlobalSearch();
if (btnCloseSearch) btnCloseSearch.onclick = closeGlobalSearch;
if (searchModalEl) searchModalEl.onclick = (e) => { if (e.target === searchModalEl) closeGlobalSearch(); };
if (searchInputEl) {
  searchInputEl.oninput = () => {
    searchKbdIdx = 0;
    renderGlobalSearchResults();
  };
  searchInputEl.addEventListener("keydown", (e) => {
    const cnt = (searchResultsEl && searchResultsEl._hitsCount) || 0;
    if (!cnt) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      searchKbdIdx = (searchKbdIdx + 1) % cnt;
      renderGlobalSearchResults();
      const act = searchResultsEl.querySelector(".search-hit.kbd-focus");
      if (act) act.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      searchKbdIdx = (searchKbdIdx - 1 + cnt) % cnt;
      renderGlobalSearchResults();
      const act = searchResultsEl.querySelector(".search-hit.kbd-focus");
      if (act) act.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (typeof searchResultsEl._execHitByIdx === "function") {
        searchResultsEl._execHitByIdx(searchKbdIdx);
      }
    }
  });
}
document.querySelectorAll("#search-scope-pills .search-scope-btn").forEach((btn) => {
  btn.onclick = () => {
    searchScope = btn.dataset.scope || "all";
    searchKbdIdx = 0;
    document.querySelectorAll("#search-scope-pills .search-scope-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderGlobalSearchResults();
  };
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && exportPathModalEl && !exportPathModalEl.hidden) {
    e.preventDefault();
    e.stopPropagation();
    closeExportPathPrompt(null);
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") {
    e.preventDefault();
    if (searchModalEl && searchModalEl.hidden) openGlobalSearch();
    else closeGlobalSearch();
  } else if (e.key === "Escape" && searchModalEl && !searchModalEl.hidden) {
    closeGlobalSearch();
  } else if (e.key === "Escape" && helpModalEl && !helpModalEl.hidden) {
    closeGuideModal();
  } else if (e.key === "Escape" && battlePassModalEl && !battlePassModalEl.hidden) {
    battlePassModalEl.hidden = true;
  } else if (e.key === "Escape" && jySubCalibModalEl && !jySubCalibModalEl.hidden) {
    jySubCalibModalEl.hidden = true;
  }
});

uxStudio = createUxStudio({
  player,
  videoWrapEl,
  subCardEl: subCard,
  speedSel,
  showOsd,
  onPrefsPatch: (patch, silent = false) => {
    if (silent) {
      prefs = { ...prefs, ...patch };
      savePrefs(prefs);
    } else {
      updatePrefs(patch);
    }
  },
  onAnnotatedThumb: (dataUrl) => {
    setPendingAnnotatedThumb(dataUrl);
    showOsd("✏️ 已保存红框圈注图，填写批注后点击添加即可附带");
    if (approvalInput) approvalInput.focus();
  },
  getSegDuration: () => {
    const ep = DATA[curEpIdx];
    const seg = ep && ep.segments ? ep.segments[curSegIdx] : null;
    return getCurrentSegDuration(seg);
  }
});
uxStudio.initAudioMemory(prefs);
uxStudio.setSafeArea(Boolean(prefs.safeAreaGuide));
uxStudio.setVocalBoost(Boolean(prefs.vocalBoost));
uxStudio.initSubtitleDrag(() => ({ x: prefs.subDragOffsetX || 0, y: prefs.subDragOffsetY || 0 }));

const btnLoopAbEl = document.getElementById("btn-loop-ab");
const btnZoomToggleEl = document.getElementById("btn-zoom-toggle");
const btnSafeAreaEl = document.getElementById("btn-safe-area");
const btnVocalBoostEl = document.getElementById("btn-vocal-boost");
const btnPipEl = document.getElementById("btn-pip");
if (btnLoopAbEl) btnLoopAbEl.onclick = () => uxStudio.handleAbLoopClick();
if (btnZoomToggleEl) btnZoomToggleEl.onclick = () => uxStudio.cycleZoom();
if (btnSafeAreaEl) btnSafeAreaEl.onclick = () => runShortcutAction("toggleSafeArea");
if (btnVocalBoostEl) {
  btnVocalBoostEl.onclick = () => {
    const nextBoost = !uxStudio.isVocalBoostEnabled();
    updatePrefs({ vocalBoost: nextBoost });
    showOsd(nextBoost ? "🎙 已开启人声清晰增强模式（压低 BGM 低频）" : "🎙 已关闭人声增强");
  };
}
if (btnPipEl) btnPipEl.onclick = () => uxStudio.togglePiP();

var shortcutCtrl = createShortcutController({
  modalEl: document.getElementById("shortcuts-modal"),
  listEl: document.getElementById("shortcuts-list"),
  noticeEl: document.getElementById("shortcuts-notice"),
  resetAllBtn: document.getElementById("btn-reset-all-shortcuts"),
  closeBtn: document.getElementById("btn-close-shortcuts"),
  openBtn: document.getElementById("btn-shortcuts"),
  onAction: runShortcutAction,
  onHoldSpeedStart: () => uxStudio.startHold2x(),
  onHoldSpeedEnd: () => uxStudio.endHold2x(),
  onBindingsChange: refreshShortcutHints
});
refreshShortcutHints(shortcutCtrl.getBindings());
setNoteMode(noteMode);

// ===== Jianying Pro 12.0 Bridge & Offline ZIP Export =====
const jyModalEl = document.getElementById("jianying-modal");
const jyDotEl = document.getElementById("jy-dot");
const jyConnBannerEl = document.getElementById("jy-conn-banner");
const jyConnTextEl = document.getElementById("jy-conn-text");
const jyConnSubEl = document.getElementById("jy-conn-sub");
const btnJyPickLocalDir = document.getElementById("btn-jy-pick-local-dir");
const jyDraftRootInputEl = document.getElementById("jy-draft-root-input");
const btnJyApplyDraftRoot = document.getElementById("btn-jy-apply-draft-root");
const btnJyResetDraftRoot = document.getElementById("btn-jy-reset-draft-root");
const jyConnAdvEl = document.getElementById("jy-conn-adv");
const jyBridgeUrlInputEl = document.getElementById("jy-bridge-url-input");
const btnJyApplyBridgeUrl = document.getElementById("btn-jy-apply-bridge-url");
const jyProjectSelectEl = document.getElementById("jy-project-select");
const btnJyImportReload = document.getElementById("btn-jy-import-reload");
const jyProjectNameWrapEl = document.getElementById("jy-project-name-wrap");
const jyProjectNameEl = document.getElementById("jy-project-name");
const jyProjectHintEl = document.getElementById("jy-project-hint");
const jyReplaceExistingWrapEl = document.getElementById("jy-replace-existing-wrap");
const jyReplaceExistingEl = document.getElementById("jy-replace-existing");
const jyTimelineSelectWrapEl = document.getElementById("jy-timeline-select-wrap");
const jyTimelineSelectEl = document.getElementById("jy-timeline-select");
const jyNewTlWrapEl = document.getElementById("jy-new-tl-wrap");
const jyDupPolicyWrapEl = document.getElementById("jy-dup-policy-wrap");
const jyTimelineNameEl = document.getElementById("jy-timeline-name");
const jyDupHintEl = document.getElementById("jy-dup-hint");
const jySubModeEl = document.getElementById("jy-sub-mode");
const jyDupPolicyEl = document.getElementById("jy-dup-policy");
const jyAspectEl = document.getElementById("jy-aspect-ratio");
const jyStripPeriodEl = document.getElementById("jy-strip-period");
const jyExcludeFlaggedEl = document.getElementById("jy-exclude-flagged");
const jyExcludeUnresolvedEl = document.getElementById("jy-exclude-unresolved");
const jyAutoRefreshEl = document.getElementById("jy-auto-refresh");
const jyAutoAudioEl = document.getElementById("jy-auto-audio");
const jyAudioLibBadgeEl = document.getElementById("jy-audio-lib-badge");
const jyMediaRootEl = document.getElementById("jy-media-root");
const jyClipSummaryEl = document.getElementById("jy-clip-summary");
const jyClipListEl = document.getElementById("jy-clip-list");
const jyResultBoxEl = document.getElementById("jy-result-box");
const btnJyRunExport = document.getElementById("btn-jy-run-export");
const btnJyOfflineZip = document.getElementById("btn-jy-offline-zip");
const tabJySingleEl = document.getElementById("tab-jy-single");
const tabJyBatchEl = document.getElementById("tab-jy-batch");
const tabJyRenderEl = document.getElementById("tab-jy-render");
const jyImportGridEl = document.getElementById("jy-import-grid");
const jyRenderPaneEl = document.getElementById("jy-render-pane");
const jyBatchEpCountEl = document.getElementById("jy-batch-ep-count");
const jySingleTlSectionEl = document.getElementById("jy-single-tl-section");
const jyBatchTlSectionEl = document.getElementById("jy-batch-tl-section");
const jyBatchMapModeEl = document.getElementById("jy-batch-map-mode");
const jyAutoRefreshBoxEl = document.getElementById("jy-auto-refresh-box");
const jyAutoRefreshStatusEl = document.getElementById("jy-auto-refresh-status");
const btnJyQuickConnect = document.getElementById("btn-jy-quick-connect");
const btnJyQuickReopen = document.getElementById("btn-jy-quick-reopen");
const jySingleClipsPaneEl = document.getElementById("jy-single-clips-pane");
const jyBatchEpsPaneEl = document.getElementById("jy-batch-eps-pane");
const jyBatchSummaryEl = document.getElementById("jy-batch-summary");
const jyBatchEpListEl = document.getElementById("jy-batch-ep-list");
const btnJyBackups = document.getElementById("btn-jy-backups");
const jyBackupsPanelEl = document.getElementById("jy-backups-panel");
const btnJyBatchEmpty = document.getElementById("btn-jy-batch-empty");
const btnJyBatchApproved = document.getElementById("btn-jy-batch-approved");
const btnJyBatchTranscribe = document.getElementById("btn-jy-batch-transcribe");
const jyProgressWrapEl = document.getElementById("jy-progress-wrap");
const jyProgressFillEl = document.getElementById("jy-progress-fill");
const jyProgressTextEl = document.getElementById("jy-progress-text");

const jyPermHelperEl = document.getElementById("jy-perm-helper");
const jyPermAxEl = document.getElementById("jy-perm-ax");
const jyPermSrEl = document.getElementById("jy-perm-sr");
const jyRenderProjectEl = document.getElementById("jy-render-project");
const jyRenderOutputDirEl = document.getElementById("jy-render-output-dir");
const jyRenderMediaDirWrapEl = document.getElementById("jy-render-media-dir-wrap");
const jyRenderMediaDirEl = document.getElementById("jy-render-media-dir");
const btnJyRenderPickMediaDir = document.getElementById("btn-jy-render-pick-media-dir");
const jyRenderNamingEl = document.getElementById("jy-render-naming");
const jyRenderSubModeEl = document.getElementById("jy-render-sub-mode");
const jyRenderFmtEl = document.getElementById("jy-render-fmt");
const jyRenderResEl = document.getElementById("jy-render-res");
const jyRenderFpsEl = document.getElementById("jy-render-fps");
const jyRenderCodecEl = document.getElementById("jy-render-codec");
const jyRenderBitrateEl = document.getElementById("jy-render-bitrate");
const jyRenderSubSuffixEl = document.getElementById("jy-render-sub-suffix");
const jyRenderSubRestoreEl = document.getElementById("jy-render-sub-restore");
const jyRenderFlattenEl = document.getElementById("jy-render-flatten");
const jyRenderQcEl = document.getElementById("jy-render-qc");
const jyRenderSkipEl = document.getElementById("jy-render-skip");
const jyRenderAwakeEl = document.getElementById("jy-render-awake");
const jyRenderDryRunEl = document.getElementById("jy-render-dryrun");
const jyRenderRangeEl = document.getElementById("jy-render-range");
const jyRenderSummaryEl = document.getElementById("jy-render-summary");
const jyRenderListEl = document.getElementById("jy-render-list");
const btnJyRenderPause = document.getElementById("btn-jy-render-pause");
const btnJyRenderResume = document.getElementById("btn-jy-render-resume");
const btnJyRenderCancel = document.getElementById("btn-jy-render-cancel");
const btnJyRenderRetry = document.getElementById("btn-jy-render-retry");
const jySubCalibBarEl = document.getElementById("jy-sub-calib-bar");
const jySubStrategyBadgeEl = document.getElementById("jy-sub-strategy-badge");
const btnJyCalibSubEye = document.getElementById("btn-jy-calib-sub-eye");
const btnJyTestSubEye = document.getElementById("btn-jy-test-sub-eye");
const btnJyClearSubEye = document.getElementById("btn-jy-clear-sub-eye");
const jySubCalibModalEl = document.getElementById("jy-sub-calib-modal");
const jyCalibStageEl = document.getElementById("jy-calib-stage");
const jyCalibImgEl = document.getElementById("jy-calib-img");
const jyCalibPinsEl = document.getElementById("jy-calib-pins");
const jyCalibPointsInfoEl = document.getElementById("jy-calib-points-info");
const btnJyCalibViewCrop = document.getElementById("btn-jy-calib-view-crop");
const btnJyCalibViewFull = document.getElementById("btn-jy-calib-view-full");
const btnJyCalibRecapture = document.getElementById("btn-jy-calib-recapture");
const btnJyCalibClose = document.getElementById("btn-jy-calib-close");
const btnJyCalibUndo = document.getElementById("btn-jy-calib-undo");
const btnJyCalibClear = document.getElementById("btn-jy-calib-clear");
const btnJyCalibSave = document.getElementById("btn-jy-calib-save");
const btnJyCalibSaveTest = document.getElementById("btn-jy-calib-save-test");
const jyRenderParamsBarEl = document.getElementById("jy-render-params-bar");
const jyRenderParamsStatusEl = document.getElementById("jy-render-params-status");
const btnJyRenderResetKeep = document.getElementById("btn-jy-render-reset-keep");

const JY_RENDER_SEL_STORAGE_KEY = "drama_web_jy_render_sel_v1";
const JY_BATCH_SEL_STORAGE_KEY = "drama_web_jy_batch_sel_v1";

let jyOrderedClips = [];
let jyExportMode = "single";
let jyBatchEpisodes = []; // [{ epIdx, selected, targetTimelineId, manualTarget }]
let jyProgressTimer = null;
let jyBatchTranscribeJob = null;
let jyRenderTimelines = [];
let jyRenderSelectedIds = new Set();
let jyRenderSelectedProjectKey = "";
let jyRenderSelectionTouched = false;
let jyRenderTimelinesSeq = 0;
let jyRenderActiveJob = null;
let jyRenderPollTimer = null;
let browserRenderJob = null;
let browserRenderOutputDirHandle = null;
let browserRenderMediaDirHandle = null;
let browserRenderMediaIndex = null;
let jyBatchTimelineDetailsKey = "";
let jySubtitleCalibration = { points: [], count: 0 };
let jyRenderDraftSummary = { plaintextCount: 0, encryptedCount: 0 };
let jyCalibState = {
  viewMode: "crop",
  cropRelBox: { x0: 0.0, y0: 0.42, x1: 0.3, y1: 0.99 },
  cropImageDataUrl: "",
  fullImageDataUrl: "",
  draftPoints: []
};

function renderSubtitleCalibrationBar() {
  if (!jySubCalibBarEl || !jySubStrategyBadgeEl) return;
  const online = Boolean(jyHealthData && jyHealthData.online);
  const proj = jyRenderProjectEl ? jyRenderProjectEl.value : "";
  if (!online || !proj || proj === "__browser_drama__") {
    jySubCalibBarEl.hidden = true;
    return;
  }
  jySubCalibBarEl.hidden = false;
  const subMode = jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep";
  const plain = Number((jyRenderDraftSummary && jyRenderDraftSummary.plaintextCount) || 0);
  const enc = Number((jyRenderDraftSummary && jyRenderDraftSummary.encryptedCount) || 0);
  const calCnt = Number((jySubtitleCalibration && jySubtitleCalibration.count) || 0);

  if (subMode === "keep") {
    jySubStrategyBadgeEl.className = "jy-sub-strategy-badge info";
    jySubStrategyBadgeEl.textContent = "保持草稿原字幕设置；若需无字幕净版，请在上方切换为「关闭字幕（无字幕净版）」";
  } else if (enc === 0 && plain > 0) {
    jySubStrategyBadgeEl.className = "jy-sub-strategy-badge ok";
    jySubStrategyBadgeEl.textContent = subMode === "off"
      ? `✅ 当前为明文工程（${plain} 条），将自动在草稿层直隐全部字幕轨（100% 生效并自动恢复）`
      : `✅ 当前为明文工程（${plain} 条），将自动在草稿层强制开启字幕轨`;
  } else if (enc > 0 && calCnt > 0) {
    jySubStrategyBadgeEl.className = "jy-sub-strategy-badge ok";
    jySubStrategyBadgeEl.textContent = plain > 0
      ? `🎯 混合工程：${plain} 条明文将草稿层直改 · ${enc} 条加密优先点击已校准的 ${calCnt} 个眼睛坐标`
      : `🎯 当前为加密草稿（${enc} 条）· 已校准 ${calCnt} 个眼睛图标坐标，关闭字幕时优先精准点击`;
  } else if (enc > 0) {
    jySubStrategyBadgeEl.className = "jy-sub-strategy-badge warn";
    jySubStrategyBadgeEl.textContent = plain > 0
      ? `⚠️ 含 ${enc} 条加密时间线：请点「🎯 一键校准眼睛图标」兜底（${plain} 条明文自动草稿层直改）`
      : `⚠️ 当前为加密草稿（${enc} 条）：剪映眼睛图标建议点下方「🎯 一键校准」标注一次，关闭字幕 100% 命中`;
  } else {
    jySubStrategyBadgeEl.className = "jy-sub-strategy-badge info";
    jySubStrategyBadgeEl.textContent = "若工程为加密草稿且导出无字幕版，可点下方「🎯 一键校准眼睛图标」标注一次";
  }

  if (btnJyTestSubEye) btnJyTestSubEye.hidden = calCnt === 0;
  if (btnJyClearSubEye) btnJyClearSubEye.hidden = calCnt === 0;
}

function syncRenderMediaDirRowVisibility() {
  if (!jyRenderMediaDirWrapEl) return;
  const online = Boolean(jyHealthData && jyHealthData.online);
  const proj = jyRenderProjectEl ? jyRenderProjectEl.value : "";
  const isDraftMode = !online && Boolean(proj) && proj !== "__browser_drama__";
  jyRenderMediaDirWrapEl.hidden = !isDraftMode;
  if (jyRenderMediaDirEl) {
    if (browserRenderMediaDirHandle && browserRenderMediaDirHandle.name) {
      const cntTxt = browserRenderMediaIndex ? ` · 已索引 ${browserRenderMediaIndex.fileCount} 个视频` : "";
      jyRenderMediaDirEl.value = `📁 已授权：${browserRenderMediaDirHandle.name}${cntTxt}`;
    } else {
      jyRenderMediaDirEl.value = "";
    }
  }
  renderSubtitleCalibrationBar();
}

const jyRenderSavedSelections = new Map();
const jyBatchSavedSelections = new Map();

(function hydrateExportSelectionMaps() {
  try {
    const rRaw = JSON.parse(localStorage.getItem(JY_RENDER_SEL_STORAGE_KEY) || "{}");
    if (rRaw && typeof rRaw === "object") {
      Object.entries(rRaw).forEach(([k, arr]) => {
        if (Array.isArray(arr)) jyRenderSavedSelections.set(k, arr.map(String));
      });
    }
  } catch (_e) {}
  try {
    const bRaw = JSON.parse(localStorage.getItem(JY_BATCH_SEL_STORAGE_KEY) || "{}");
    if (bRaw && typeof bRaw === "object") {
      Object.entries(bRaw).forEach(([k, arr]) => {
        if (Array.isArray(arr)) jyBatchSavedSelections.set(k, arr.map(String));
      });
    }
  } catch (_e) {}
})();

function saveRenderSelectionForProject(projKey) {
  if (!projKey) return;
  const arr = Array.from(jyRenderSelectedIds);
  jyRenderSavedSelections.set(projKey, arr);
  try {
    const obj = {};
    let cnt = 0;
    for (const [k, v] of jyRenderSavedSelections.entries()) {
      obj[k] = v;
      if (++cnt >= 40) break;
    }
    localStorage.setItem(JY_RENDER_SEL_STORAGE_KEY, JSON.stringify(obj));
  } catch (_e) {}
}

function loadRenderSelectionForProject(projKey) {
  if (!projKey || !jyRenderSavedSelections.has(projKey)) return null;
  return new Set(jyRenderSavedSelections.get(projKey) || []);
}

function getBatchSelectionDramaKey() {
  const name = String(currentDramaName || "__default__").trim() || "__default__";
  return `${name}::${DATA.length}`;
}

function saveBatchSelectionForDrama() {
  if (!DATA.length) return;
  const dramaKey = getBatchSelectionDramaKey();
  const pickedCodes = jyBatchEpisodes
    .filter((item) => item.selected)
    .map((item) => {
      const ep = DATA[item.epIdx];
      return String((ep && ep.ep_code) || `EP${String(item.epIdx + 1).padStart(2, "0")}`);
    });
  jyBatchSavedSelections.set(dramaKey, pickedCodes);
  try {
    const obj = {};
    let cnt = 0;
    for (const [k, v] of jyBatchSavedSelections.entries()) {
      obj[k] = v;
      if (++cnt >= 40) break;
    }
    localStorage.setItem(JY_BATCH_SEL_STORAGE_KEY, JSON.stringify(obj));
  } catch (_e) {}
}

function loadBatchSelectionForDrama() {
  const dramaKey = getBatchSelectionDramaKey();
  if (!jyBatchSavedSelections.has(dramaKey)) return null;
  return new Set(jyBatchSavedSelections.get(dramaKey) || []);
}

function applyOsShortcutBadges() {
  if (getClientOs() === "macos") return;
  document.querySelectorAll("kbd, .mini-kbd").forEach((el) => {
    const txt = el.textContent || "";
    if (!txt.includes("⌘")) return;
    el.textContent = txt
      .replace(/⌘\s*\/\s*Ctrl\+/gi, "Ctrl+")
      .replace(/⌘\s*K/gi, "Ctrl+K")
      .replace(/⌘\s*Z/gi, "Ctrl+Z")
      .replace(/⌘/g, "Ctrl+");
  });
}

function getUnresolvedApprovalCount(epCode, segId) {
  return approvals.filter((a) => !a.resolved && a.epCode === epCode && a.segmentId === segId).length;
}

function predictNextTimelineVersion(requestedName, existingNames) {
  const clean = String(requestedName || "EP01").trim() || "EP01";
  const set = new Set(existingNames || []);
  if (!set.has(clean)) return clean;
  const base = clean.replace(/_v\d+$/i, "") || clean;
  let ver = 2;
  while (set.has(`${base}_v${ver}`)) ver++;
  return `${base}_v${ver}`;
}

function getAvailableJyProjects() {
  if (jyHealthData && jyHealthData.online && Array.isArray(jyHealthData.existingProjects)) {
    return jyHealthData.existingProjects;
  }
  if (jyLocalDirData && jyLocalDirData.ok && Array.isArray(jyLocalDirData.existingProjects)) {
    return jyLocalDirData.existingProjects;
  }
  return [];
}

function getMatchedJyProject() {
  const projects = getAvailableJyProjects();
  if (!jyProjectSelectEl) {
    const name = (jyProjectNameEl.value || "").trim() || currentDramaName || "短剧工程";
    return projects.find((p) => p.name === name) || null;
  }
  if (jyProjectSelectEl.value === "__new__") {
    const typed = (jyProjectNameEl.value || "").trim();
    return typed ? (projects.find((p) => p.name === typed) || null) : null;
  }
  return projects.find((p) => p.name === jyProjectSelectEl.value) || null;
}

function getEffectiveJyProjectName() {
  if (jyProjectSelectEl && jyProjectSelectEl.value && jyProjectSelectEl.value !== "__new__") {
    return jyProjectSelectEl.value;
  }
  return (jyProjectNameEl.value || "").trim() || currentDramaName || "短剧工程";
}

function isJyReplaceExistingEnabled() {
  return Boolean(jyReplaceExistingEl && jyReplaceExistingEl.checked);
}

function syncJyReplaceToggleUi() {
  const matched = getMatchedJyProject();
  const isExistingSelected = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
  if (jyReplaceExistingWrapEl) {
    jyReplaceExistingWrapEl.hidden = !isExistingSelected;
    jyReplaceExistingWrapEl.classList.toggle("active", isExistingSelected && isJyReplaceExistingEnabled());
  }
}

function findMatchingExistingTimeline(details, epCode, epNum, allowNonEmpty = false, usedIds = null) {
  const list = Array.isArray(details) ? details : [];
  const codeLow = String(epCode || "").trim().toLowerCase();
  const candidates = list.filter((d) => {
    if (!d || (usedIds && usedIds.has(d.id))) return false;
    return allowNonEmpty || Boolean(d.likelyEmpty);
  });
  if (codeLow) {
    const exact = candidates.find((d) => String(d.name || "").trim().toLowerCase() === codeLow);
    if (exact) return exact;
  }
  if (epNum > 0) {
    const byNum = candidates.find((d) => extractOrderNumber(d.name) === epNum);
    if (byNum) return byNum;
  }
  return null;
}

function populateJyTimelineSelect(preserveValue = "", { autoMatchReplace = false } = {}) {
  if (!jyTimelineSelectEl || !jyTimelineSelectWrapEl) return;
  syncJyReplaceToggleUi();
  const matched = getMatchedJyProject();
  const isExistingSelected = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
  if (!isExistingSelected) {
    jyTimelineSelectEl.innerHTML = '<option value="__append__">➕ 新建时间线页签（追加到末尾）</option>';
    jyTimelineSelectEl.value = "__append__";
    jyTimelineSelectWrapEl.hidden = true;
    if (jyNewTlWrapEl) jyNewTlWrapEl.hidden = false;
    if (jyDupPolicyWrapEl) jyDupPolicyWrapEl.hidden = false;
    return;
  }

  jyTimelineSelectWrapEl.hidden = false;
  const replaceOn = isJyReplaceExistingEnabled();
  const details = Array.isArray(matched.timelineDetails) && matched.timelineDetails.length
    ? matched.timelineDetails
    : (matched.timelines || []).map((name, i) => ({ id: name, name, sizeBytes: 0, likelyEmpty: false, isMain: i === 0 }));
  const prev = preserveValue || jyTimelineSelectEl.value || "__append__";
  jyTimelineSelectEl.innerHTML =
    '<option value="__append__">➕ 新建时间线页签（追加到末尾）</option>' +
    details.map((d) => {
      const sz = d.sizeBytes > 1024 ? `${Math.round(d.sizeBytes / 1024)} KB` : `${d.sizeBytes || 0} B`;
      const mainTag = d.isMain ? " [主线]" : "";
      if (!replaceOn && !d.likelyEmpty) {
        return `<option value="${escHtml(d.id)}" disabled>🔒 已有内容（勾选上方“替换”解锁）· ${escHtml(d.name)}${mainTag} · ${sz}</option>`;
      }
      const stateTag = d.likelyEmpty ? "⬜ 空白" : `🔁 替换 · ${sz}`;
      return `<option value="${escHtml(d.id)}">${stateTag} · ${escHtml(d.name)}${mainTag}</option>`;
    }).join("");

  let nextVal = "__append__";
  const prevItem = prev !== "__append__" ? details.find((d) => d.id === prev) : null;
  if (prevItem && (replaceOn || prevItem.likelyEmpty)) {
    nextVal = prevItem.id;
  } else if (autoMatchReplace && replaceOn) {
    const ep = DATA[curEpIdx];
    const epCode = (ep && ep.ep_code) || `EP${String((ep && ep.ep) || curEpIdx + 1).padStart(2, "0")}`;
    const epNum = Number((ep && ep.ep) || extractOrderNumber(epCode) || curEpIdx + 1);
    const hit = findMatchingExistingTimeline(details, epCode, epNum, true);
    if (hit) nextVal = hit.id;
  }
  jyTimelineSelectEl.value = nextVal;

  const appendMode = jyTimelineSelectEl.value === "__append__";
  if (jyNewTlWrapEl) jyNewTlWrapEl.hidden = !appendMode;
  if (jyDupPolicyWrapEl) jyDupPolicyWrapEl.hidden = !appendMode;
}

function populateJyProjectSelect(preferredName = "", { preserveUserChoice = false } = {}) {
  if (!jyProjectSelectEl) return;
  const projects = getAvailableJyProjects();
  const prevChoice = jyProjectSelectEl.value || "";
  if (preserveUserChoice && prevChoice && (prevChoice === "__new__" || projects.some((p) => p.name === prevChoice))) {
    // Keep exact user selection on background refresh
  }
  const desired = (preserveUserChoice && prevChoice)
    ? prevChoice
    : (preferredName || (prevChoice && prevChoice !== "__new__" ? prevChoice : jyProjectNameEl.value.trim()));

  jyProjectSelectEl.innerHTML =
    '<option value="__new__">✨ 新建剪映草稿工程</option>' +
    projects.map((p) => {
      const cnt = (p.timelineDetails && p.timelineDetails.length) || (p.timelines && p.timelines.length) || 0;
      const lockTag = p.locked ? " · 🔒 编辑中" : "";
      return `<option value="${escHtml(p.name)}">📁 ${escHtml(p.name)}（已有 ${cnt} 条时间线${lockTag}）</option>`;
    }).join("");

  if (desired && desired !== "__new__" && projects.some((p) => p.name === desired)) {
    jyProjectSelectEl.value = desired;
    if (jyProjectNameWrapEl) jyProjectNameWrapEl.hidden = true;
  } else {
    jyProjectSelectEl.value = "__new__";
    if (jyProjectNameWrapEl) jyProjectNameWrapEl.hidden = false;
  }
  populateJyTimelineSelect("", { autoMatchReplace: isJyReplaceExistingEnabled() });
}

function updateJyProjectAndDupHints() {
  const projName = getEffectiveJyProjectName();
  const tlName = (jyTimelineNameEl.value || "").trim() || "EP01";
  const matched = getMatchedJyProject();
  const appendMode = !jyTimelineSelectEl || jyTimelineSelectEl.value === "__append__" || !matched || jyProjectSelectEl.value === "__new__";

  if (jyProjectNameWrapEl && jyProjectSelectEl) {
    jyProjectNameWrapEl.hidden = jyProjectSelectEl.value !== "__new__";
  }
  if (jyNewTlWrapEl) jyNewTlWrapEl.hidden = !appendMode;
  if (jyDupPolicyWrapEl) jyDupPolicyWrapEl.hidden = jyExportMode !== "batch" && !appendMode;

  if (matched) {
    const details = matched.timelineDetails || [];
    const tls = matched.timelines || [];
    const preview = tls.length ? `（已有 ${tls.length} 条：${tls.slice(-4).join(", ")}）` : "";
    if (matched.locked) {
      if (jyAutoRefreshEl && jyAutoRefreshEl.checked) {
        jyProjectHintEl.textContent = `⚡ 工程《${matched.name}》正在剪映里打开${preview}：已开启自动托管，导出时将自动关闭剪映 → 写入 → 自动重开。`;
      } else {
        jyProjectHintEl.textContent = `🔒 工程《${matched.name}》正在剪映里打开${preview}：请先在剪映点一下「返回首页」再导，或开启下方自动托管。`;
      }
      jyProjectHintEl.classList.add("warn");
    } else {
      jyProjectHintEl.textContent = `🔗 已命中现有剪映工程《${matched.name}》${preview}`;
      jyProjectHintEl.classList.remove("warn");
    }

    if (!appendMode && jyTimelineSelectEl) {
      const hitTl = details.find((d) => d.id === jyTimelineSelectEl.value);
      jyDupHintEl.hidden = false;
      if (hitTl && hitTl.likelyEmpty) {
        jyDupHintEl.textContent = `✅ 将直接写入空白时间线「${hitTl.name}」（保留原页签顺序，不新增多余时间线）。`;
        jyDupHintEl.classList.remove("warn");
      } else {
        const hitName = (hitTl && hitTl.name) || jyTimelineSelectEl.value;
        const szTxt = hitTl && hitTl.sizeBytes ? `（${Math.round(hitTl.sizeBytes / 1024)} KB）` : "";
        jyDupHintEl.textContent = `🔁 将原地替换已有时间线「${hitName}」${szTxt}（保留原页签顺序，旧版自动备份至 jyedit_meta/backups，可随时点右上角「恢复备份」还原）。`;
        jyDupHintEl.classList.add("warn");
      }
      return;
    }

    if (tls.includes(tlName)) {
      jyDupHintEl.hidden = false;
      if (jyDupPolicyEl.value === "overwrite") {
        jyDupHintEl.textContent = `⚠️ 时间线「${tlName}」已存在：当前策略将覆盖同名时间线（自动备份旧工程索引）。`;
      } else {
        const nextName = predictNextTimelineVersion(tlName, tls);
        jyDupHintEl.textContent = `🛡️ 防覆盖保护生效：时间线「${tlName}」已存在，将自动存为「${nextName}」。`;
      }
      jyDupHintEl.classList.add("warn");
    } else {
      jyDupHintEl.hidden = true;
    }
  } else {
    const hasLocal = getAvailableJyProjects().length > 0;
    jyProjectHintEl.textContent = (jyHealthData && jyHealthData.online) || hasLocal
      ? `✨ 剪映目录下尚无《${projName}》，将新建多时间线工程并创建首条时间线「${tlName}」。`
      : "首次导出将新建剪映草稿工程；同剧后续集自动追加时间线。";
    jyProjectHintEl.classList.remove("warn");
    jyDupHintEl.hidden = true;
  }
}

async function refreshJianyingHealth(preferredProj = "", { timeoutMs = 4500, background = false, preserveSelection = false, skipProbe = false } = {}) {
  const customDraftRoot = loadCustomDraftRoot();
  if (jyDraftRootInputEl && document.activeElement !== jyDraftRootInputEl) {
    jyDraftRootInputEl.value = customDraftRoot;
  }
  if (jyBridgeUrlInputEl && document.activeElement !== jyBridgeUrlInputEl) {
    jyBridgeUrlInputEl.value = loadCustomBridgeUrl();
  }

  const prevHadBridgeProjects = Boolean(jyHealthData && jyHealthData.online && Array.isArray(jyHealthData.existingProjects) && jyHealthData.existingProjects.length);
  const res = skipProbe
    ? { online: false, skippedProbe: true }
    : await checkJianyingBridge({ timeoutMs, draftRoot: customDraftRoot });

  // Prevent transient background timeout while modal is open from wiping active bridge project lists & checkbox selection
  if (background && jyModalEl && !jyModalEl.hidden && prevHadBridgeProjects && !res.online) {
    return jyHealthData;
  }
  jyHealthData = res;
  const online = Boolean(res && res.online);
  if (!online) {
    if (jyLocalDirData && jyLocalDirData.ok && jyLocalDirData.dirHandle) {
      try {
        const refreshedLocal = await scanLocalJianyingDraftDir(jyLocalDirData.dirHandle);
        if (refreshedLocal) jyLocalDirData = refreshedLocal;
      } catch (_e) {}
    } else if (!jyLocalDirData) {
      try {
        const restoredLocal = await restoreLocalJianyingDraftDir({ requestPermission: false });
        if (restoredLocal) jyLocalDirData = restoredLocal;
      } catch (_e) {}
    }
  }
  const localProjects = (jyLocalDirData && jyLocalDirData.ok && Array.isArray(jyLocalDirData.existingProjects))
    ? jyLocalDirData.existingProjects
    : [];
  const localDirectReady = !online && localProjects.length > 0;

  if (jyDotEl) {
    jyDotEl.className = `jy-dot ${online ? "online" : (localDirectReady ? "local" : "online")}`;
  }
  if (jyConnBannerEl) {
    jyConnBannerEl.className = `jy-banner ${online ? "online" : (localDirectReady ? "local-direct" : "local-direct")}`;
  }

  if (online) {
    const autoOn = !jyAutoRefreshEl || jyAutoRefreshEl.checked;
    const jyState = res.jianying && res.jianying.running
      ? (autoOn ? "剪映运行中（托管模式将按需自动关闭并重开）" : "剪映运行中（写入后退回首页再进即可刷新）")
      : "剪映未运行（自动注册首页列表）";
    const ffpState = res.ffprobe ? "ffprobe 就绪" : "未检测到 ffprobe";
    const endpointLabel = res.viaProxy
      ? "本机同源代理 /api/jy-bridge"
      : String(res.bridgeBase || "http://127.0.0.1:18765").replace(/^https?:\/\//, "");
    const projCnt = Array.isArray(res.existingProjects) ? res.existingProjects.length : 0;
    const rawVer = String(res.bridgeVersion || res.version || "").trim();
    const verNum = parseFloat(rawVer);
    const verBadge = rawVer ? ` · v${rawVer}` : "";
    const upgradeTip = (!rawVer || (!Number.isNaN(verNum) && verNum < 8.3))
      ? " · ⚠️ 建议重新下载右侧新版助手并运行启动脚本（自动覆盖升级）"
      : "";
    jyConnTextEl.textContent = `🟢 已连接本机剪映 12.0 引擎（${endpointLabel}${verBadge} · 已识别 ${projCnt} 个草稿工程）`;
    jyConnSubEl.textContent = `${ffpState} · ${jyState} · 草稿目录：${res.defaultDraftRoot || customDraftRoot || ""}${upgradeTip}`;
    if (jyDraftRootInputEl && !customDraftRoot && res.defaultDraftRoot) {
      jyDraftRootInputEl.placeholder = `自动检测：${res.defaultDraftRoot}`;
    }
    if (jyAudioLibBadgeEl) {
      if (res.audioLibReady) {
        jyAudioLibBadgeEl.hidden = false;
        jyAudioLibBadgeEl.textContent = "音频库就绪";
      } else {
        jyAudioLibBadgeEl.hidden = true;
      }
    }
  } else if (localDirectReady) {
    jyConnTextEl.textContent = `🔵 浏览器本地直连就绪 · 已挂载草稿目录「${jyLocalDirData.dirName || "草稿目录"}」（${localProjects.length} 个工程）`;
    jyConnSubEl.textContent = "全功能免桥接可用：支持网页批量合成导出成片、直写/替换剪映草稿时间线并自动备份、以及离线交接包导出。";
    if (jyAudioLibBadgeEl) jyAudioLibBadgeEl.hidden = true;
  } else {
    jyConnTextEl.textContent = "⚡ 浏览器本地全功能引擎就绪（免安装插件 · Windows / macOS / 移动端通用）";
    if (jyLocalDirData && jyLocalDirData.needsPermission) {
      jyConnSubEl.textContent = `支持直接「📤 批量导出成片」与「📦 导出剪映离线包」；也已记住本地草稿目录「${jyLocalDirData.dirName || "草稿目录"}」，点击「📂 选本地草稿目录」即可恢复直写剪映。`;
    } else if (supportsLocalDirPicker()) {
      jyConnSubEl.textContent = "所有用户开箱即用：可直接在「批量导出成片」合成落盘，也可点「📂 选本地草稿目录」直写本机剪映工程或导出离线交接包。";
    } else {
      jyConnSubEl.textContent = "所有用户开箱即用：支持纯浏览器「批量导出成片」逐集合成下载，以及一键导出剪映离线交接包 (.zip)。";
    }
    if (jyConnAdvEl && res && (res.reasonCode === "pna_blocked" || res.reasonCode === "custom_url_unreachable") && !skipProbe) {
      jyConnAdvEl.open = true;
    }
    if (jyAudioLibBadgeEl) jyAudioLibBadgeEl.hidden = true;
  }

  const modalOpen = Boolean(jyModalEl && !jyModalEl.hidden);
  const keepProjectSelection = Boolean(background && modalOpen && jyProjectSelectEl && jyProjectSelectEl.options.length > 1);
  if (!keepProjectSelection) {
    populateJyProjectSelect(preferredProj, { preserveUserChoice: background });
    updateJyProjectAndDupHints();
  }
  if (typeof populateBatchRenderProjectSelect === "function") {
    populateBatchRenderProjectSelect(preferredProj, { preserveForm: background || preserveSelection });
  }
  if (typeof renderBatchExportPermissions === "function" && !online) {
    renderBatchExportPermissions(null);
  }
  const browserRunning = Boolean(browserRenderJob && ["running", "pausing", "paused"].includes(browserRenderJob.status));
  if (jyExportMode === "render" && !browserRunning) {
    if (online && typeof refreshBatchRenderStatus === "function") {
      await refreshBatchRenderStatus();
    }
    if (typeof refreshBatchRenderTimelines === "function") {
      const keepSel = Boolean(preserveSelection || background || jyRenderSelectionTouched);
      if (!background || !jyRenderTimelines.length) {
        await refreshBatchRenderTimelines(keepSel);
      } else {
        renderBatchExportList({ inPlacePreferred: true });
      }
    }
  }
  if (typeof computeBatchTimelineAssignments === "function") {
    computeBatchTimelineAssignments();
    if (jyModalEl && !jyModalEl.hidden && jyExportMode === "batch") {
      renderJyBatchEpList({ inPlacePreferred: Boolean(background) });
    } else {
      renderJyBatchEpList({ inPlacePreferred: true });
    }
  }
  updateJyRunExportButtonText();
  syncJyBatchRestartUi();
  updateLocalAsrHint();
  return res;
}

function syncJyBatchRestartUi() {
  const checked = Boolean(jyAutoRefreshEl && jyAutoRefreshEl.checked);
  const online = Boolean(jyHealthData && jyHealthData.online);
  if (jyAutoRefreshBoxEl) {
    jyAutoRefreshBoxEl.classList.toggle("active", checked && online);
  }
  if (btnJyQuickReopen) {
    btnJyQuickReopen.hidden = !online;
  }
  if (btnJyQuickConnect) {
    btnJyQuickConnect.hidden = online;
  }
  if (jyAutoRefreshStatusEl) {
    if (online && checked) {
      jyAutoRefreshStatusEl.textContent = "🟢 桥接在线：单集/批量写入前将自动安全关闭剪映，写完自动重开刷新";
    } else if (online && !checked) {
      jyAutoRefreshStatusEl.textContent = "⏸ 已关闭自动托管：将静默写入（若剪映开着此工程需手动退回首页刷新）";
    } else if (!online && checked) {
      jyAutoRefreshStatusEl.textContent = "🟡 未连本机助手：纯浏览器直写无法开关剪映窗口，点右侧「🔌 连接本机助手」启用自动托管";
    } else {
      jyAutoRefreshStatusEl.textContent = "⚪ 当前为纯浏览器模式：写完后请在剪映首页重进工程刷新";
    }
  }
}

function updateJyRunExportButtonText() {
  if (!btnJyRunExport) return;
  const isRender = jyExportMode === "render";
  const isBatch = jyExportMode === "batch";
  const online = Boolean(jyHealthData && jyHealthData.online);
  const localReady = !online && Boolean(jyLocalDirData && jyLocalDirData.ok && jyLocalDirData.dirHandle);
  const renderProj = jyRenderProjectEl ? jyRenderProjectEl.value : "";
  if (isRender) {
    if (online && renderProj && renderProj !== "__browser_drama__") {
      btnJyRunExport.textContent = "🎬 驱动剪映 12.0 原生批量导出（含 BGM/音效/特效）";
    } else if (renderProj === "__browser_drama__") {
      btnJyRunExport.textContent = "⚡ 浏览器本地批量导出原片";
    } else {
      btnJyRunExport.textContent = "📤 导出选中剪映工程（建议连助手保特效/原参数）";
    }
  } else if (isBatch) {
    btnJyRunExport.textContent = localReady ? "🎬 一键批量直写剪映 12.0（免桥接）" : "🎬 一键批量写入剪映 12.0";
  } else {
    btnJyRunExport.textContent = localReady ? "🎬 一键直写剪映 12.0（免桥接）" : "🎬 一键写入剪映 12.0";
  }
}

function extractOrderNumber(str) {
  const m = String(str || "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

function setJyExportMode(mode, { skipAutoFetch = false } = {}) {
  jyExportMode = mode === "batch" ? "batch" : (mode === "render" ? "render" : "single");
  const isBatch = jyExportMode === "batch";
  const isRender = jyExportMode === "render";
  if (tabJySingleEl) tabJySingleEl.classList.toggle("active", jyExportMode === "single");
  if (tabJyBatchEl) tabJyBatchEl.classList.toggle("active", isBatch);
  if (tabJyRenderEl) tabJyRenderEl.classList.toggle("active", isRender);
  const modalTitleEl = document.getElementById("jy-modal-title");
  if (modalTitleEl) {
    modalTitleEl.textContent = isRender
      ? "📤 批量导出成片（全系统浏览器直出 / 本机剪映协同）"
      : "🎬 导入剪映专业版 12.0（多时间线工程）";
  }
  const modeDescEl = document.getElementById("jy-mode-desc");
  if (modeDescEl) {
    modeDescEl.textContent = isRender
      ? "所有用户免安装即可纯浏览器批量合成导出成片；连接本机桥接可启用剪映自动化导出"
      : "一次导入多集可按集号自动填入对应空白时间线";
  }
  if (jyImportGridEl) jyImportGridEl.hidden = isRender;
  if (jyRenderPaneEl) jyRenderPaneEl.hidden = !isRender;
  if (jySingleTlSectionEl) jySingleTlSectionEl.hidden = isBatch || isRender;
  if (jyBatchTlSectionEl) jyBatchTlSectionEl.hidden = !isBatch || isRender;
  if (jySingleClipsPaneEl) jySingleClipsPaneEl.hidden = isBatch || isRender;
  if (jyBatchEpsPaneEl) jyBatchEpsPaneEl.hidden = !isBatch || isRender;
  if (btnJyOfflineZip) btnJyOfflineZip.hidden = isRender;
  updateJyRunExportButtonText();
  syncJyBatchRestartUi();
  if (jyExportMode !== "render") updateJyProjectAndDupHints();

  if (isRender) {
    if (!skipAutoFetch) {
      if (typeof populateBatchRenderProjectSelect === "function") {
        populateBatchRenderProjectSelect("", { preserveForm: true });
      }
      if (jyHealthData && jyHealthData.online && typeof refreshBatchRenderStatus === "function") {
        refreshBatchRenderStatus();
      } else if (typeof renderBatchExportPermissions === "function") {
        renderBatchExportPermissions(null);
      }
      if (typeof refreshBatchRenderTimelines === "function") {
        refreshBatchRenderTimelines(true);
      }
    }
  } else if (isBatch) {
    if (DATA.length && jyBatchEpisodes.length !== DATA.length) {
      rebuildJyBatchEpisodes();
    }
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
  } else {
    if (DATA.length && !jyOrderedClips.length) {
      rebuildJyClipOrder();
      renderJyClipList();
    }
    updateJyProjectAndDupHints();
  }
}

function rebuildJyBatchEpisodes() {
  const savedCodes = loadBatchSelectionForDrama();
  jyBatchEpisodes = DATA.map((ep, idx) => {
    const epCode = String((ep && ep.ep_code) || `EP${String((ep && ep.ep) || idx + 1).padStart(2, "0")}`);
    const hasAvail = Boolean(ep.segments && ep.segments.some((s) => s.available));
    const selected = savedCodes !== null ? (hasAvail && savedCodes.has(epCode)) : hasAvail;
    return {
      epIdx: idx,
      selected,
      targetTimelineId: "__append__",
      manualTarget: false
    };
  });
  if (jyBatchEpCountEl) jyBatchEpCountEl.textContent = String(jyBatchEpisodes.length);
}

function computeBatchTimelineAssignments() {
  const matched = getMatchedJyProject();
  const isExisting = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
  const mapMode = jyBatchMapModeEl ? jyBatchMapModeEl.value : "smart_empty";
  if (mapMode === "smart_replace" && jyReplaceExistingEl && !jyReplaceExistingEl.checked) {
    jyReplaceExistingEl.checked = true;
    syncJyReplaceToggleUi();
  }
  const replaceOn = isJyReplaceExistingEnabled() || mapMode === "smart_replace";
  const details = isExisting && Array.isArray(matched.timelineDetails) ? matched.timelineDetails : [];
  const emptySlots = details.filter((d) => d.likelyEmpty);
  const usedIds = new Set();

  jyBatchEpisodes.forEach((item) => {
    if (item.manualTarget && isExisting && item.targetTimelineId !== "__append__") {
      const hit = details.find((d) => d.id === item.targetTimelineId);
      if (hit && (replaceOn || hit.likelyEmpty)) {
        usedIds.add(hit.id);
      } else {
        item.manualTarget = false;
        item.targetTimelineId = "__append__";
      }
    }
  });

  let seqCursor = 0;
  jyBatchEpisodes.forEach((item) => {
    if (item.manualTarget) return;
    if (!isExisting || mapMode === "append_ep") {
      item.targetTimelineId = "__append__";
      return;
    }
    const ep = DATA[item.epIdx];
    const epCode = (ep && ep.ep_code) || `EP${String(item.epIdx + 1).padStart(2, "0")}`;
    const epNum = Number((ep && ep.ep) || extractOrderNumber(epCode) || item.epIdx + 1);

    if (mapMode === "smart_replace") {
      const hitAny = findMatchingExistingTimeline(details, epCode, epNum, replaceOn, usedIds);
      if (hitAny) {
        item.targetTimelineId = hitAny.id;
        usedIds.add(hitAny.id);
      } else {
        item.targetTimelineId = "__append__";
      }
      return;
    }

    if (mapMode === "smart_empty") {
      const hitEmpty = findMatchingExistingTimeline(details, epCode, epNum, false, usedIds);
      if (hitEmpty) {
        item.targetTimelineId = hitEmpty.id;
        usedIds.add(hitEmpty.id);
      } else {
        item.targetTimelineId = "__append__";
      }
      return;
    }

    if (mapMode === "sequential_empty") {
      while (seqCursor < emptySlots.length && usedIds.has(emptySlots[seqCursor].id)) seqCursor++;
      if (seqCursor < emptySlots.length && item.selected) {
        item.targetTimelineId = emptySlots[seqCursor].id;
        usedIds.add(emptySlots[seqCursor].id);
        seqCursor++;
      } else {
        item.targetTimelineId = "__append__";
      }
    }
  });
}

function buildPayloadClip(seg, v, epCode) {
  const clip = {
    segmentId: seg.segment_id,
    title: seg.title || seg.segment_id,
    epCode,
    fileName: v.file.name,
    relPath: v.relPath || v.file.webkitRelativePath || v.file.name,
    fileSize: v.file.size || 0,
    cues: collectSegmentCues(seg)
  };
  const t = getSegTrim(seg.segment_id);
  if (t) {
    if (t.inSec > 0) clip.inSec = Number(t.inSec.toFixed(3));
    if (t.outSec != null && t.outSec > (t.inSec || 0) + 0.1) clip.outSec = Number(t.outSec.toFixed(3));
  }
  return clip;
}

function getFilteredEpisodeClips(ep) {
  if (!ep || !Array.isArray(ep.segments)) return [];
  const epCode = ep.ep_code || `EP${String(ep.ep || 1).padStart(2, "0")}`;
  const exclFlag = jyExcludeFlaggedEl.checked;
  const exclUnres = jyExcludeUnresolvedEl.checked;
  const clips = [];
  ep.segments.forEach((seg) => {
    if (!seg.available) return;
    const isFlagged = Boolean(flags[seg.segment_id]);
    const unresCnt = getUnresolvedApprovalCount(epCode, seg.segment_id);
    if (exclFlag && isFlagged) return;
    if (exclUnres && unresCnt > 0) return;
    const v = getActiveVersion(seg);
    if (!v || !v.file) return;
    clips.push({
      seg,
      v,
      payloadClip: buildPayloadClip(seg, v, epCode)
    });
  });
  return clips;
}

function getEpisodeSubStats(ep) {
  const segs = (ep && ep.segments ? ep.segments : []).filter((s) => s.available);
  let liveDoneCnt = 0;
  let scriptCnt = 0;
  segs.forEach((seg) => {
    const le = getLiveEntry(seg);
    if (le && le.status === "done") liveDoneCnt++;
    else if (Array.isArray(seg.dialogues) && seg.dialogues.length) scriptCnt++;
  });
  return {
    totalReady: segs.length,
    liveDoneCnt,
    subReadyCnt: liveDoneCnt + scriptCnt,
    missingLiveCnt: Math.max(0, segs.length - liveDoneCnt)
  };
}

function updateJyBatchSummaryText() {
  if (!jyBatchSummaryEl) return;
  const matched = getMatchedJyProject();
  const isExisting = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
  const details = isExisting && Array.isArray(matched.timelineDetails) ? matched.timelineDetails : [];
  let selEps = 0;
  let totalKeptClips = 0;
  let totalMissingLive = 0;
  let replaceTargetCnt = 0;
  jyBatchEpisodes.forEach((item) => {
    const ep = DATA[item.epIdx];
    if (!ep) return;
    const filteredClips = getFilteredEpisodeClips(ep);
    const subStats = getEpisodeSubStats(ep);
    if (item.selected && filteredClips.length) {
      selEps++;
      totalKeptClips += filteredClips.length;
      totalMissingLive += subStats.missingLiveCnt;
      const targetDetail = details.find((d) => d.id === item.targetTimelineId);
      if (targetDetail && !targetDetail.likelyEmpty) replaceTargetCnt++;
    }
  });
  const replaceNote = replaceTargetCnt > 0 ? ` · 🔁 其中 ${replaceTargetCnt} 集将原地替换已有时间线` : "";
  const missingNote = totalMissingLive > 0 ? ` · ⚠️ 所选含 ${totalMissingLive} 镜未实听（可用上方「🎧 补齐缺失听译」）` : " · 🎧 所选分集实听齐全";
  jyBatchSummaryEl.textContent = `已选 ${selEps}/${jyBatchEpisodes.length} 集 · 共 ${totalKeptClips} 镜将被依次写入同工程对应时间线${replaceNote}${selEps ? missingNote : ""}`;
}

function renderJyBatchEpList({ inPlacePreferred = false } = {}) {
  if (!jyBatchEpListEl || !jyBatchSummaryEl) return;
  const matched = getMatchedJyProject();
  const isExisting = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
  const details = isExisting && Array.isArray(matched.timelineDetails) ? matched.timelineDetails : [];
  const replaceOn = isJyReplaceExistingEnabled();
  const detailsKey = `${isExisting ? matched.name : "__new__"}:${replaceOn ? 1 : 0}:${details.map((d) => `${d.id}:${d.likelyEmpty ? 1 : 0}`).join(",")}`;

  const existingRows = jyBatchEpListEl.querySelectorAll(".jy-ep-row[data-idx]");
  const canInPlace = Boolean(
    inPlacePreferred &&
    detailsKey === jyBatchTimelineDetailsKey &&
    existingRows.length === jyBatchEpisodes.length &&
    jyBatchEpisodes.length > 0
  );

  if (canInPlace) {
    jyBatchEpisodes.forEach((item, idx) => {
      const row = existingRows[idx];
      const ep = DATA[item.epIdx];
      if (!row || !ep) return;
      const readyCnt = ep.segments ? ep.segments.filter((s) => s.available).length : 0;
      const filteredClips = getFilteredEpisodeClips(ep);
      const exclCnt = Math.max(0, readyCnt - filteredClips.length);
      const subStats = getEpisodeSubStats(ep);
      row.classList.toggle("excluded", !item.selected);
      const chk = row.querySelector(".jy-ep-chk");
      if (chk && document.activeElement !== chk) {
        chk.checked = Boolean(item.selected);
        chk.disabled = !readyCnt;
      }
      const badgeEl = row.querySelector(".jy-ep-subbadge");
      if (badgeEl) {
        if (readyCnt > 0) {
          if (subStats.liveDoneCnt === readyCnt) {
            badgeEl.className = "jy-ep-subbadge jy-badge ok";
            badgeEl.textContent = "🎧 实听齐全";
          } else if (subStats.subReadyCnt === readyCnt) {
            badgeEl.className = "jy-ep-subbadge jy-badge info";
            badgeEl.textContent = "📄 剧本字幕";
          } else {
            badgeEl.className = "jy-ep-subbadge jy-badge ap";
            badgeEl.textContent = `⚠️ 缺实听 ${subStats.missingLiveCnt}/${readyCnt}`;
          }
          badgeEl.hidden = false;
        } else {
          badgeEl.hidden = true;
        }
      }
      const subEl = row.querySelector(".jy-clip-sub");
      if (subEl) {
        subEl.textContent = `保留 ${filteredClips.length}/${readyCnt} 镜${exclCnt ? `（已剔除 ${exclCnt} 废片）` : ""}`;
      }
      const selEl = row.querySelector(".jy-ep-tl-sel");
      if (selEl && document.activeElement !== selEl && selEl.value !== item.targetTimelineId) {
        selEl.value = item.targetTimelineId || "__append__";
      }
    });
    updateJyBatchSummaryText();
    return;
  }

  const prevScroll = jyBatchEpListEl.scrollTop;
  jyBatchTimelineDetailsKey = detailsKey;

  jyBatchEpListEl.innerHTML = jyBatchEpisodes.map((item, idx) => {
    const ep = DATA[item.epIdx];
    if (!ep) return "";
    const epCode = ep.ep_code || `EP${String(ep.ep || idx + 1).padStart(2, "0")}`;
    const readyCnt = ep.segments ? ep.segments.filter((s) => s.available).length : 0;
    const filteredClips = getFilteredEpisodeClips(ep);
    const exclCnt = Math.max(0, readyCnt - filteredClips.length);
    const subStats = getEpisodeSubStats(ep);

    let subBadge = `<span class="jy-ep-subbadge jy-badge" hidden></span>`;
    if (readyCnt > 0) {
      if (subStats.liveDoneCnt === readyCnt) {
        subBadge = `<span class="jy-ep-subbadge jy-badge ok">🎧 实听齐全</span>`;
      } else if (subStats.subReadyCnt === readyCnt) {
        subBadge = `<span class="jy-ep-subbadge jy-badge info">📄 剧本字幕</span>`;
      } else {
        subBadge = `<span class="jy-ep-subbadge jy-badge ap">⚠️ 缺实听 ${subStats.missingLiveCnt}/${readyCnt}</span>`;
      }
    }

    const tlOpts =
      `<option value="__append__">➕ 新建「${escHtml(epCode)}」</option>` +
      details.map((d) => {
        const sel = item.targetTimelineId === d.id ? "selected" : "";
        if (!replaceOn && !d.likelyEmpty) {
          return `<option value="${escHtml(d.id)}" disabled>🔒 已有 · ${escHtml(d.name)}</option>`;
        }
        const tag = d.likelyEmpty ? "⬜ 空白" : "🔁 替换";
        return `<option value="${escHtml(d.id)}" ${sel}>${tag} · ${escHtml(d.name)}</option>`;
      }).join("");

    return `<div class="jy-ep-row${item.selected ? "" : " excluded"}" data-idx="${idx}">` +
      `<div class="jy-ep-head">` +
      `<input type="checkbox" class="jy-ep-chk" data-idx="${idx}" ${item.selected ? "checked" : ""} ${readyCnt ? "" : "disabled"}>` +
      `<div class="jy-clip-info"><div class="jy-clip-title">${escHtml(epCode)}${subBadge}</div>` +
      `<div class="jy-clip-sub">保留 ${filteredClips.length}/${readyCnt} 镜${exclCnt ? `（已剔除 ${exclCnt} 废片）` : ""}</div></div>` +
      `${isExisting ? `<select class="jy-ep-tl-sel" data-idx="${idx}">${tlOpts}</select>` : `<span class="jy-storage-tag">→ ${escHtml(epCode)}</span>`}` +
      `</div></div>`;
  }).join("") || '<div style="font-size:12px;color:var(--muted);padding:8px">当前剧集暂无可批量导出的分集。</div>';

  jyBatchEpListEl.scrollTop = prevScroll;
  updateJyBatchSummaryText();

  jyBatchEpListEl.querySelectorAll(".jy-ep-chk").forEach((chk) => {
    chk.onchange = () => {
      const i = parseInt(chk.dataset.idx, 10);
      if (!jyBatchEpisodes[i]) return;
      jyBatchEpisodes[i].selected = chk.checked;
      saveBatchSelectionForDrama();
      const mapMode = jyBatchMapModeEl ? jyBatchMapModeEl.value : "smart_empty";
      if (mapMode === "sequential_empty") {
        computeBatchTimelineAssignments();
        renderJyBatchEpList({ inPlacePreferred: true });
      } else {
        const row = jyBatchEpListEl.querySelector(`.jy-ep-row[data-idx="${i}"]`);
        if (row) row.classList.toggle("excluded", !chk.checked);
        updateJyBatchSummaryText();
      }
    };
  });
  jyBatchEpListEl.querySelectorAll(".jy-ep-tl-sel").forEach((sel) => {
    sel.onchange = () => {
      const i = parseInt(sel.dataset.idx, 10);
      if (jyBatchEpisodes[i]) {
        jyBatchEpisodes[i].targetTimelineId = sel.value;
        jyBatchEpisodes[i].manualTarget = sel.value !== "__append__";
        updateJyBatchSummaryText();
      }
    };
  });
}

function persistJyModalSettings() {
  saveJianyingSettings(currentDramaName, {
    selectedProject: jyProjectSelectEl ? jyProjectSelectEl.value : "__new__",
    projectName: jyProjectNameEl.value.trim(),
    subtitleMode: jySubModeEl.value,
    duplicatePolicy: jyDupPolicyEl.value,
    aspectRatio: jyAspectEl.value,
    stripTrailingPeriod: jyStripPeriodEl.checked,
    excludeFlagged: jyExcludeFlaggedEl.checked,
    excludeUnresolved: jyExcludeUnresolvedEl.checked,
    autoRefreshJianying: jyAutoRefreshEl ? jyAutoRefreshEl.checked : true,
    batchAutoRestart: jyAutoRefreshEl ? jyAutoRefreshEl.checked : true,
    autoAudio: jyAutoAudioEl ? jyAutoAudioEl.checked : false,
    replaceExistingTimeline: isJyReplaceExistingEnabled(),
    mediaRoot: jyMediaRootEl.value.trim()
  });
}

function rebuildJyClipOrder() {
  const ep = DATA[curEpIdx];
  const segs = (ep && ep.segments) ? ep.segments.filter((s) => s.available) : [];
  const epCode = (ep && ep.ep_code) || "EP01";
  const exclFlag = jyExcludeFlaggedEl.checked;
  const exclUnres = jyExcludeUnresolvedEl.checked;
  jyOrderedClips = segs.map((seg) => {
    const isFlagged = Boolean(flags[seg.segment_id]);
    const unresCnt = getUnresolvedApprovalCount(epCode, seg.segment_id);
    const shouldInclude = !(exclFlag && isFlagged) && !(exclUnres && unresCnt > 0);
    return {
      segId: seg.segment_id,
      selected: shouldInclude,
      manualOverride: false
    };
  });
}

function reapplyJyFilterRules() {
  const ep = DATA[curEpIdx];
  const epCode = (ep && ep.ep_code) || "EP01";
  const exclFlag = jyExcludeFlaggedEl.checked;
  const exclUnres = jyExcludeUnresolvedEl.checked;
  jyOrderedClips.forEach((item) => {
    if (item.manualOverride) return;
    const isFlagged = Boolean(flags[item.segId]);
    const unresCnt = getUnresolvedApprovalCount(epCode, item.segId);
    item.selected = !(exclFlag && isFlagged) && !(exclUnres && unresCnt > 0);
  });
}

function collectSegmentCues(seg) {
  const tl = targetLangSel.value || "zh-CN";
  const liveEntry = getLiveEntry(seg);
  if (liveEntry && Array.isArray(liveEntry.items) && liveEntry.items.length) {
    return liveEntry.items.map((it) => ({
      startSec: Number(it.start || 0),
      endSec: Number(it.end || 0),
      foreignText: String(it.text || "").trim(),
      zhText: String(getLiveItemTranslation(it, tl) || "").trim(),
      speaker: ""
    }));
  }
  if (Array.isArray(seg.dialogues) && seg.dialogues.length) {
    return seg.dialogues.map((d) => ({
      startRatio: Number(d.start_ratio || 0),
      endRatio: Number(d.end_ratio || 0),
      foreignText: String(d.es || "").trim(),
      zhText: String(resolveScriptTranslation(d) || d.zh || "").trim(),
      speaker: String(d.speaker || "").trim()
    }));
  }
  return [];
}

function renderJyClipList() {
  const ep = DATA[curEpIdx];
  const segs = (ep && ep.segments) ? ep.segments : [];
  const epCode = (ep && ep.ep_code) || "EP01";
  const segById = new Map(segs.map((s) => [s.segment_id, s]));

  let selectedCount = 0;
  let flaggedTotal = 0;
  let unresTotal = 0;

  jyClipListEl.innerHTML = jyOrderedClips.map((item, idx) => {
    const seg = segById.get(item.segId);
    if (!seg) return "";
    const v = getActiveVersion(seg);
    const isFlagged = Boolean(flags[seg.segment_id]);
    const unresCnt = getUnresolvedApprovalCount(epCode, seg.segment_id);
    if (item.selected) selectedCount++;
    if (isFlagged) flaggedTotal++;
    if (unresCnt > 0) unresTotal++;

    const liveEntry = getLiveEntry(seg);
    const liveCnt = (liveEntry && liveEntry.items && liveEntry.items.length) || 0;
    const scriptCnt = (seg.dialogues && seg.dialogues.length) || 0;
    const subTag = liveCnt ? `🎧 实听 ${liveCnt} 句` : (scriptCnt ? `📄 剧本 ${scriptCnt} 句` : "无台词");
    const verLabel = v ? v.label : "原版";
    const fileLabel = (v && v.file && v.file.name) || seg.segment_id;
    const t = getSegTrim(seg.segment_id);
    const trimTag = t && (t.inSec > 0 || t.outSec != null)
      ? `<span class="jy-badge trim">✂️ ${(t.inSec || 0).toFixed(1)}s–${t.outSec != null ? t.outSec.toFixed(1) + "s" : "尾"}</span>`
      : "";

    return `<div class="jy-clip-row${item.selected ? "" : " excluded"}" data-idx="${idx}">` +
      `<input type="checkbox" class="jy-clip-chk" data-idx="${idx}" ${item.selected ? "checked" : ""}>` +
      `<div class="jy-clip-info">` +
      `<div class="jy-clip-title">${idx + 1}. ${escHtml(seg.segment_id)} <span style="color:var(--muted);font-weight:400">(${escHtml(verLabel)})</span>` +
      `${isFlagged ? `<span class="jy-badge flag">⚑ 需重跑</span>` : ""}` +
      `${unresCnt ? `<span class="jy-badge ap">📋 ${unresCnt}待修</span>` : ""}${trimTag}</div>` +
      `<div class="jy-clip-sub">${escHtml(fileLabel)} · ${subTag}</div>` +
      `</div>` +
      `<div class="jy-clip-actions">` +
      `<button type="button" class="jy-move-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="上移">↑</button>` +
      `<button type="button" class="jy-move-dn" data-idx="${idx}" ${idx === jyOrderedClips.length - 1 ? "disabled" : ""} title="下移">↓</button>` +
      `</div></div>`;
  }).join("") || '<div style="font-size:12px;color:var(--muted);padding:8px">当前集暂无可用视频片段。</div>';

  const excludedCount = jyOrderedClips.length - selectedCount;
  jyClipSummaryEl.textContent =
    `可用 ${jyOrderedClips.length} 镜 · 本次纳入 ${selectedCount} 镜 · 已剔除 ${excludedCount} 镜（标红 ${flaggedTotal} · 含未修批注 ${unresTotal}）`;

  jyClipListEl.querySelectorAll(".jy-clip-chk").forEach((chk) => {
    chk.onchange = () => {
      const i = parseInt(chk.dataset.idx, 10);
      if (jyOrderedClips[i]) {
        jyOrderedClips[i].selected = chk.checked;
        jyOrderedClips[i].manualOverride = true;
        renderJyClipList();
      }
    };
  });
  jyClipListEl.querySelectorAll(".jy-move-up").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (i > 0) {
        const tmp = jyOrderedClips[i - 1];
        jyOrderedClips[i - 1] = jyOrderedClips[i];
        jyOrderedClips[i] = tmp;
        renderJyClipList();
      }
    };
  });
  jyClipListEl.querySelectorAll(".jy-move-dn").forEach((btn) => {
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (i >= 0 && i < jyOrderedClips.length - 1) {
        const tmp = jyOrderedClips[i + 1];
        jyOrderedClips[i + 1] = jyOrderedClips[i];
        jyOrderedClips[i] = tmp;
        renderJyClipList();
      }
    };
  });
}

function openJianyingModal() {
  const ep = DATA[curEpIdx];
  if (!ep || !ep.segments || !ep.segments.some((s) => s.available)) {
    alert("请先打开包含视频文件的短剧文件夹或视频文件，再导出到剪映。");
    return;
  }
  const saved = loadJianyingSettings(currentDramaName);
  const defaultProj = currentDramaName && !currentDramaName.startsWith("本地") ? currentDramaName : "短剧剪映工程";
  jyProjectNameEl.value = saved.projectName || defaultProj;
  jyTimelineNameEl.value = ep.ep_code || `EP${String(ep.ep || 1).padStart(2, "0")}`;
  if (saved.subtitleMode) jySubModeEl.value = saved.subtitleMode;
  if (saved.duplicatePolicy) jyDupPolicyEl.value = saved.duplicatePolicy;
  if (saved.aspectRatio) jyAspectEl.value = saved.aspectRatio;
  jyStripPeriodEl.checked = saved.stripTrailingPeriod !== false;
  jyExcludeFlaggedEl.checked = saved.excludeFlagged !== false;
  jyExcludeUnresolvedEl.checked = Boolean(saved.excludeUnresolved);
  if (jyAutoRefreshEl) {
    const defAutoRefresh = saved.autoRefreshJianying !== undefined
      ? Boolean(saved.autoRefreshJianying)
      : (saved.batchAutoRestart !== undefined ? Boolean(saved.batchAutoRestart) : true);
    jyAutoRefreshEl.checked = defAutoRefresh;
  }
  if (jyAutoAudioEl) jyAutoAudioEl.checked = Boolean(saved.autoAudio);
  if (jyReplaceExistingEl) jyReplaceExistingEl.checked = Boolean(saved.replaceExistingTimeline);
  if (jyBatchMapModeEl) {
    jyBatchMapModeEl.value = saved.replaceExistingTimeline ? "smart_replace" : "smart_empty";
  }
  syncJyReplaceToggleUi();
  syncJyBatchRestartUi();
  jyMediaRootEl.value = saved.mediaRoot || "";
  jyResultBoxEl.hidden = true;
  jyResultBoxEl.innerHTML = "";
  if (jyBackupsPanelEl) {
    jyBackupsPanelEl.hidden = true;
    jyBackupsPanelEl.innerHTML = "";
  }
  stopJyProgressPolling(true);

  rebuildJyClipOrder();
  renderJyClipList();
  rebuildJyBatchEpisodes();
  setJyExportMode("single", { skipAutoFetch: true });
  jyModalEl.hidden = false;
  const preferredProj = (saved.selectedProject && saved.selectedProject !== "__new__")
    ? saved.selectedProject
    : jyProjectNameEl.value.trim();
  const autoWanted = Boolean(jyAutoRefreshEl && jyAutoRefreshEl.checked);
  const skipProbe = !autoWanted && !shouldAutoProbeLocalBridge() && !(jyHealthData && jyHealthData.online);
  refreshJianyingHealth(preferredProj, { preserveSelection: true, skipProbe, timeoutMs: 1800 });
}

function parseRangeSelection(expr, maxIdx) {
  const picked = new Set();
  String(expr || "").split(/[,，\s]+/).forEach((tok) => {
    const part = tok.trim();
    if (!part) return;
    const m = part.match(/^(\d+)\s*[-~至到]\s*(\d+)$/);
    if (m) {
      const a = Math.max(1, parseInt(m[1], 10));
      const b = Math.min(maxIdx, parseInt(m[2], 10));
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) picked.add(i);
    } else if (/^\d+$/.test(part)) {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= maxIdx) picked.add(n);
    }
  });
  return picked;
}

function renderBatchExportPermissions(statusData) {
  const plat = (statusData && statusData.platform)
    || (jyHealthData && jyHealthData.platform)
    || (isWindowsClient() ? "windows" : "macos");
  const isWin = plat === "windows";
  const bridgeOnline = Boolean(statusData) || Boolean(jyHealthData && jyHealthData.online);
  const btnPerm = document.getElementById("btn-jy-render-perm");
  const btnSr = document.getElementById("btn-jy-render-open-sr");
  const btnProbe = document.getElementById("btn-jy-render-probe");

  if (!bridgeOnline || !statusData) {
    if (jyPermHelperEl) {
      jyPermHelperEl.className = "jy-perm-pill ok";
      jyPermHelperEl.textContent = "⚡ 浏览器本地导出引擎就绪（免安装 · 所有用户可用）";
    }
    if (jyPermAxEl) jyPermAxEl.hidden = true;
    if (jyPermSrEl) jyPermSrEl.hidden = true;
    if (btnPerm) btnPerm.hidden = true;
    if (btnSr) btnSr.hidden = true;
    if (btnProbe) btnProbe.hidden = true;
    renderSubtitleCalibrationBar();
    return;
  }
  if (btnProbe) btnProbe.hidden = false;
  if (statusData && statusData.subtitleCalibration) {
    jySubtitleCalibration = statusData.subtitleCalibration;
  }
  renderSubtitleCalibrationBar();

  const installed = Boolean(statusData && statusData.helperInstalled);
  const perms = (statusData && statusData.permissions) || {};
  const ax = Boolean(perms.accessibility);
  const sr = Boolean(perms.screenRecording);

  if (isWin) {
    if (jyPermHelperEl) {
      jyPermHelperEl.className = "jy-perm-pill ok";
      jyPermHelperEl.textContent = "🪟 Windows 原生引擎就绪（UIA + WinRT OCR · 无需系统授权）";
    }
    if (jyPermAxEl) jyPermAxEl.hidden = true;
    if (jyPermSrEl) jyPermSrEl.hidden = true;
    if (btnPerm) btnPerm.hidden = true;
    if (btnSr) btnSr.hidden = true;
    return;
  }

  if (jyPermAxEl) jyPermAxEl.hidden = false;
  if (jyPermSrEl) jyPermSrEl.hidden = false;
  if (btnPerm) btnPerm.hidden = false;
  if (btnSr) btnSr.hidden = false;

  if (jyPermHelperEl) {
    jyPermHelperEl.className = `jy-perm-pill ${installed ? "ok" : "warn"}`;
    jyPermHelperEl.textContent = installed ? "Helper: 已就绪" : "Helper: 未编译";
  }
  if (jyPermAxEl) {
    jyPermAxEl.className = `jy-perm-pill ${ax ? "ok" : "warn"}`;
    jyPermAxEl.textContent = ax ? "辅助功能: 已授权" : "辅助功能: 待授权";
  }
  if (jyPermSrEl) {
    jyPermSrEl.className = `jy-perm-pill ${sr ? "ok" : "warn"}`;
    jyPermSrEl.textContent = sr ? "屏幕录制: 已授权" : "屏幕录制: 待授权";
  }
}

function defaultDesktopOutputDir(proj) {
  if (!(jyHealthData && jyHealthData.online)) {
    if (browserRenderOutputDirHandle && browserRenderOutputDirHandle.name) {
      return `📁 已选文件夹：${browserRenderOutputDirHandle.name}`;
    }
    return supportsBrowserDirExport()
      ? "导出时弹出选择本机输出文件夹（支持一键批量落盘）"
      : "自动逐集保存至浏览器默认下载目录";
  }
  const desktopBase = (jyHealthData && jyHealthData.online && jyHealthData.defaultDesktopDir)
    ? String(jyHealthData.defaultDesktopDir).replace(/[\\/]+$/, "")
    : (isWindowsClient() ? "C:\\Users\\Administrator\\Desktop" : "~/Desktop");
  const sep = (jyHealthData && jyHealthData.online && jyHealthData.pathSep)
    ? String(jyHealthData.pathSep)
    : (desktopBase.includes("\\") ? "\\" : "/");
  return proj ? `${desktopBase}${sep}${proj}${sep}06成片` : `${desktopBase}${sep}06成片`;
}

function populateBatchRenderProjectSelect(preferredProj = "", { preserveForm = false } = {}) {
  if (!jyRenderProjectEl) return;
  const projects = getAvailableJyProjects();
  const hasWebDrama = Array.isArray(DATA) && DATA.length > 0;
  const prev = jyRenderProjectEl.value || "";
  const validValues = new Set(projects.map((p) => p.name));
  if (hasWebDrama) validValues.add("__browser_drama__");

  if (!validValues.size) {
    jyRenderProjectEl.innerHTML = `<option value="">（请先在网页打开短剧文件夹，或连接本机剪映工程）</option>`;
    return;
  }

  let html = "";
  if (projects.length) {
    html += projects
      .map((p) => `<option value="${escHtml(p.name)}">${p.localDirect ? "🔵 " : "🎬 "}${escHtml(p.name)}（${(p.timelines || []).length} 条时间线）</option>`)
      .join("");
  }
  if (hasWebDrama) {
    const labelName = currentDramaName && !currentDramaName.startsWith("本地") ? currentDramaName : "当前已打开短剧";
    html += `<option value="__browser_drama__">⚡ ${escHtml(labelName)}（${DATA.length} 集 · 浏览器本地直接导出成片）</option>`;
  }
  jyRenderProjectEl.innerHTML = html;

  let nextVal = "";
  if (preserveForm && prev && validValues.has(prev)) {
    nextVal = prev;
  } else if (preferredProj && validValues.has(preferredProj)) {
    nextVal = preferredProj;
  } else if (prev && validValues.has(prev)) {
    nextVal = prev;
  } else if (projects.length && (jyHealthData && jyHealthData.online)) {
    nextVal = projects[0].name;
  } else if (hasWebDrama) {
    nextVal = "__browser_drama__";
  } else if (projects.length) {
    nextVal = projects[0].name;
  }
  jyRenderProjectEl.value = nextVal;
  if (!preserveForm || prev !== nextVal) {
    applyBatchRenderSavedSettings();
  }
  syncRenderMediaDirRowVisibility();
}

function applyBatchRenderSavedSettings() {
  if (!jyRenderProjectEl) return;
  const proj = jyRenderProjectEl.value || "";
  const saved = loadBatchRenderSettings(proj);
  const defaultOut = defaultDesktopOutputDir(proj);
  if (jyRenderOutputDirEl) jyRenderOutputDirEl.value = saved.outputDir || defaultOut;
  if (jyRenderNamingEl) jyRenderNamingEl.value = saved.namingTemplate || "{name}";
  if (jyRenderSubModeEl) jyRenderSubModeEl.value = saved.subtitleMode || "keep";
  if (jyRenderFmtEl) jyRenderFmtEl.value = saved.format || "keep";
  if (jyRenderResEl) jyRenderResEl.value = saved.resolution || "keep";
  if (jyRenderFpsEl) jyRenderFpsEl.value = saved.fps || "keep";
  if (jyRenderCodecEl) jyRenderCodecEl.value = saved.codec || "keep";
  if (jyRenderBitrateEl) jyRenderBitrateEl.value = saved.bitrate || "keep";
  if (jyRenderSubSuffixEl) jyRenderSubSuffixEl.checked = saved.appendSubtitleOffSuffix !== false;
  if (jyRenderSubRestoreEl) jyRenderSubRestoreEl.checked = saved.restoreSubtitlesAfterExport !== false;
  if (jyRenderFlattenEl) jyRenderFlattenEl.checked = saved.flattenCleanup !== false;
  if (jyRenderQcEl) jyRenderQcEl.checked = saved.qcEnabled !== false;
  if (jyRenderSkipEl) jyRenderSkipEl.checked = saved.skipExisting !== false;
  if (jyRenderAwakeEl) jyRenderAwakeEl.checked = saved.keepAwake !== false;
  if (jyRenderDryRunEl) jyRenderDryRunEl.checked = Boolean(saved.dryRun);
  if (typeof renderExportParamsGuardBar === "function") renderExportParamsGuardBar();
}

function persistBatchRenderSettings() {
  if (!jyRenderProjectEl) return;
  const proj = jyRenderProjectEl.value || "";
  if (!proj) return;
  saveBatchRenderSettings(proj, {
    outputDir: jyRenderOutputDirEl ? jyRenderOutputDirEl.value.trim() : "",
    namingTemplate: jyRenderNamingEl ? jyRenderNamingEl.value.trim() : "{name}",
    subtitleMode: jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep",
    format: jyRenderFmtEl ? jyRenderFmtEl.value : "keep",
    resolution: jyRenderResEl ? jyRenderResEl.value : "keep",
    fps: jyRenderFpsEl ? jyRenderFpsEl.value : "keep",
    codec: jyRenderCodecEl ? jyRenderCodecEl.value : "keep",
    bitrate: jyRenderBitrateEl ? jyRenderBitrateEl.value : "keep",
    appendSubtitleOffSuffix: jyRenderSubSuffixEl ? jyRenderSubSuffixEl.checked : true,
    restoreSubtitlesAfterExport: jyRenderSubRestoreEl ? jyRenderSubRestoreEl.checked : true,
    flattenCleanup: jyRenderFlattenEl ? jyRenderFlattenEl.checked : true,
    qcEnabled: jyRenderQcEl ? jyRenderQcEl.checked : true,
    skipExisting: jyRenderSkipEl ? jyRenderSkipEl.checked : true,
    keepAwake: jyRenderAwakeEl ? jyRenderAwakeEl.checked : true,
    dryRun: jyRenderDryRunEl ? jyRenderDryRunEl.checked : false
  });
}

function syncBatchRenderControlsFromJob(job) {
  const st = (job && job.status) || "";
  const items = (job && job.items) || [];
  const hasPending = items.some((it) => it.status === "pending");
  const hasFailed = items.some((it) => it.status === "failed");
  if (btnJyRenderPause) btnJyRenderPause.disabled = st !== "running";
  if (btnJyRenderResume) btnJyRenderResume.disabled = !hasPending || !["paused", "cancelled", "failed", "completed_with_errors"].includes(st);
  if (btnJyRenderCancel) btnJyRenderCancel.disabled = !["running", "pausing"].includes(st);
  if (btnJyRenderRetry) btnJyRenderRetry.disabled = !hasFailed || ["running", "pausing"].includes(st);

  if (job && job.jobId && jyProgressWrapEl) {
    const summary = job.summary || {};
    jyProgressWrapEl.hidden = false;
    if (jyProgressFillEl) jyProgressFillEl.style.width = `${Number(summary.percent || 0)}%`;
    if (jyProgressTextEl) {
      jyProgressTextEl.textContent = `${job.message || ""}（完成 ${summary.done || 0} · 跳过 ${summary.skipped || 0} · 失败 ${summary.failed || 0} / 共 ${summary.total || 0}）`;
    }
  }
}

function updateRenderSummaryText() {
  if (!jyRenderSummaryEl) return;
  const selectedCount = jyRenderTimelines.filter((t) => jyRenderSelectedIds.has(t.id || t.name)).length;
  const exportedCount = jyRenderTimelines.filter((t) => t.alreadyExported).length;
  const proj = jyRenderProjectEl ? jyRenderProjectEl.value : "";
  const online = Boolean(jyHealthData && jyHealthData.online);
  if (proj === "__browser_drama__") {
    jyRenderSummaryEl.textContent =
      `⚡ 浏览器本地直出：共 ${jyRenderTimelines.length} 集 · 已勾选 ${selectedCount} 集（无需插件，支持所有系统与浏览器）`;
  } else if (!online && jyRenderTimelines.length) {
    jyRenderSummaryEl.textContent =
      `⚡ 本地草稿直出：共 ${jyRenderTimelines.length} 条时间线 · 已勾选 ${selectedCount} 条（可直接浏览器合成导出成片）`;
  } else {
    jyRenderSummaryEl.textContent =
      `共 ${jyRenderTimelines.length} 条时间线 · 已勾选 ${selectedCount} 条 · 目标目录已有 ${exportedCount} 个成片`;
  }
}

function getRenderJobItemDisplay(tl, jobItem) {
  const statusLabelMap = {
    pending: "排队中",
    running: "导出中",
    done: "已完成",
    skipped_existing: "已跳过",
    failed: "失败"
  };
  let badgeClass = "";
  let badgeText = tl.alreadyExported ? "已有成片" : (tl.isEmpty ? "暂无片段" : "待导出");
  const fmtBadge = tl.draftFormat === "plaintext"
    ? " · 明文"
    : (tl.draftFormat === "encrypted" ? " · 加密" : "");
  let subText = tl.clipCount != null
    ? `输出：${tl.targetFilename} · ${tl.clipCount} 镜`
    : `输出：${tl.targetFilename}${fmtBadge}`;
  if (jobItem) {
    badgeClass = jobItem.status || "";
    badgeText = statusLabelMap[jobItem.status] || jobItem.status;
    if (jobItem.status === "running" && jobItem.progress) {
      badgeText = `导出 ${jobItem.progress}%`;
    }
    if (jobItem.error) {
      subText = `⚠️ ${jobItem.error}`;
    } else if (jobItem.qc && jobItem.qc.durationSec) {
      const mb = (Number(jobItem.qc.sizeBytes || 0) / (1024 * 1024)).toFixed(1);
      const fpsPart = jobItem.qc.fps ? ` · ${jobItem.qc.fps}fps` : "";
      const mixPart = jobItem.qc.audioTracksMixed > 0 ? ` · 🎵 混入 ${jobItem.qc.audioTracksMixed} 段音频` : "";
      subText = `${jobItem.actualFilename || tl.targetFilename} · ${jobItem.qc.durationSec}s · ${jobItem.qc.width}×${jobItem.qc.height}${fpsPart} · ${mb}MB${mixPart}`;
    } else if (jobItem.message) {
      subText = `${jobItem.actualFilename || tl.targetFilename} · ${jobItem.message}`;
    }
  }
  return { badgeClass, badgeText, subText };
}

function renderBatchExportList({ inPlacePreferred = false } = {}) {
  if (!jyRenderListEl || !jyRenderSummaryEl) return;
  const jobItemsById = new Map();
  if (jyRenderActiveJob && Array.isArray(jyRenderActiveJob.items)) {
    jyRenderActiveJob.items.forEach((it) => {
      jobItemsById.set(it.id || it.name, it);
    });
  }

  const existingRows = jyRenderListEl.querySelectorAll(".jy-render-row[data-key]");
  const keysMatch = Boolean(
    inPlacePreferred &&
    existingRows.length === jyRenderTimelines.length &&
    jyRenderTimelines.length > 0 &&
    jyRenderTimelines.every((tl, idx) => (existingRows[idx].dataset.key || "") === String(tl.id || tl.name))
  );

  if (keysMatch) {
    jyRenderTimelines.forEach((tl, idx) => {
      const row = existingRows[idx];
      const key = tl.id || tl.name;
      const chk = row.querySelector(".jy-render-chk");
      if (chk && document.activeElement !== chk) {
        chk.checked = jyRenderSelectedIds.has(key);
      }
      const jobItem = jobItemsById.get(key) || jobItemsById.get(tl.name);
      const { badgeClass, badgeText, subText } = getRenderJobItemDisplay(tl, jobItem);
      const subEl = row.querySelector(".jy-render-row-sub");
      if (subEl) subEl.textContent = subText;
      const stEl = row.querySelector(".jy-render-status");
      if (stEl) {
        stEl.className = `jy-render-status ${badgeClass}`.trim();
        stEl.textContent = badgeText;
      }
    });
    updateRenderSummaryText();
    return;
  }

  const prevScroll = jyRenderListEl.scrollTop;
  updateRenderSummaryText();

  jyRenderListEl.innerHTML = jyRenderTimelines.map((tl) => {
    const key = tl.id || tl.name;
    const checked = jyRenderSelectedIds.has(key) ? "checked" : "";
    const jobItem = jobItemsById.get(key) || jobItemsById.get(tl.name);
    const { badgeClass, badgeText, subText } = getRenderJobItemDisplay(tl, jobItem);
    return `<div class="jy-render-row" data-key="${escHtml(key)}">` +
      `<div class="jy-render-row-main">` +
        `<input type="checkbox" class="jy-render-chk" data-key="${escHtml(key)}" ${checked}>` +
        `<div class="jy-render-row-info">` +
          `<div class="jy-render-row-title"><span>#${tl.index}</span><span>${escHtml(tl.name)}</span></div>` +
          `<div class="jy-render-row-sub">${escHtml(subText)}</div>` +
        `</div>` +
      `</div>` +
      `<span class="jy-render-status ${escHtml(badgeClass)}">${escHtml(badgeText)}</span>` +
    `</div>`;
  }).join("") || '<div style="font-size:12px;color:var(--muted);padding:8px">当前暂无可导出集数，请先在网页导入剧集视频或选择剪映工程。</div>';

  jyRenderListEl.scrollTop = prevScroll;

  jyRenderListEl.querySelectorAll(".jy-render-chk").forEach((chk) => {
    chk.onchange = () => {
      const k = chk.dataset.key;
      if (!k) return;
      if (chk.checked) jyRenderSelectedIds.add(k);
      else jyRenderSelectedIds.delete(k);
      jyRenderSelectionTouched = true;
      saveRenderSelectionForProject(jyRenderSelectedProjectKey);
      updateRenderSummaryText();
    };
  });
}

async function refreshBatchRenderTimelines(preserveSelection = false) {
  if (!jyRenderProjectEl) return;
  const reqSeq = ++jyRenderTimelinesSeq;
  const proj = jyRenderProjectEl.value;
  if (!proj) {
    jyRenderTimelines = [];
    jyRenderSelectedProjectKey = "";
    jyRenderDraftSummary = { plaintextCount: 0, encryptedCount: 0 };
    if (jyRenderSummaryEl) {
      jyRenderSummaryEl.textContent = "请先在左上角打开短剧文件夹，或选择本地剪映草稿工程。";
    }
    if (jyRenderListEl) jyRenderListEl.innerHTML = "";
    renderSubtitleCalibrationBar();
    return;
  }

  const online = Boolean(jyHealthData && jyHealthData.online);
  let nextTimelines = [];
  let sourceMode = "bridge";

  if (proj === "__browser_drama__") {
    sourceMode = `browser_drama::${currentDramaName || "default"}`;
    jyRenderDraftSummary = { plaintextCount: 0, encryptedCount: 0 };
    nextTimelines = DATA.map((ep, idx) => {
      const epCode = (ep && ep.ep_code) || `EP${String((ep && ep.ep) || idx + 1).padStart(2, "0")}`;
      const kept = getFilteredEpisodeClips(ep);
      return {
        id: `ep_${epCode}`,
        name: epCode,
        index: idx + 1,
        epIdx: idx,
        clipCount: kept.length,
        isMain: idx === 0,
        draftInfoSize: kept.length,
        isEmpty: kept.length === 0,
        alreadyExported: false,
        sourceMode: "browser_drama",
        targetFilename: previewRenderFilename({ name: epCode, index: idx + 1 }, currentDramaName || "短剧")
      };
    });
  } else if (!online) {
    sourceMode = "browser_local_draft";
    jyRenderDraftSummary = { plaintextCount: 0, encryptedCount: 0 };
    const localProj = getAvailableJyProjects().find((p) => p.name === proj);
    if (localProj && Array.isArray(localProj.timelineDetails)) {
      nextTimelines = localProj.timelineDetails.map((d, i) => ({
        id: d.id,
        name: d.name,
        index: i + 1,
        isMain: Boolean(d.isMain),
        draftInfoSize: d.sizeBytes || 0,
        isEmpty: Boolean(d.likelyEmpty),
        alreadyExported: false,
        sourceMode: "browser_local_draft",
        targetFilename: previewRenderFilename({ name: d.name, index: i + 1 }, proj)
      }));
    }
  } else {
    try {
      const res = await getBatchExportTimelines({
        projectName: proj,
        outputDir: jyRenderOutputDirEl ? jyRenderOutputDirEl.value.trim() : "",
        namingTemplate: jyRenderNamingEl ? jyRenderNamingEl.value.trim() : "{name}",
        subtitleMode: jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep",
        appendSubtitleOffSuffix: jyRenderSubSuffixEl && !jyRenderSubSuffixEl.checked ? "0" : "1",
        format: jyRenderFmtEl ? jyRenderFmtEl.value : "keep"
      });
      if (reqSeq !== jyRenderTimelinesSeq) return;
      nextTimelines = Array.isArray(res.timelines) ? res.timelines : [];
      jyRenderDraftSummary = {
        plaintextCount: Number(res.plaintextCount || 0),
        encryptedCount: Number(res.encryptedCount || 0)
      };
      if (res.subtitleCalibration) jySubtitleCalibration = res.subtitleCalibration;
    } catch (err) {
      if (reqSeq !== jyRenderTimelinesSeq) return;
      if (jyRenderSummaryEl) jyRenderSummaryEl.textContent = `加载时间线失败：${err.message}`;
      return;
    }
  }

  if (reqSeq !== jyRenderTimelinesSeq) return;
  jyRenderTimelines = nextTimelines;

  const projKey = `${sourceMode}:${proj}`;
  const validKeys = new Set(jyRenderTimelines.map((t) => t.id || t.name));
  const nameToKey = new Map(jyRenderTimelines.map((t) => [t.name, t.id || t.name]));

  if (projKey === jyRenderSelectedProjectKey && (preserveSelection || jyRenderSelectionTouched)) {
    const kept = new Set();
    jyRenderSelectedIds.forEach((oldKey) => {
      if (validKeys.has(oldKey)) {
        kept.add(oldKey);
      } else {
        const prevTl = Array.from(nameToKey.entries()).find(([nm]) => nm === oldKey);
        if (prevTl) kept.add(prevTl[1]);
      }
    });
    jyRenderSelectedIds = kept;
  } else {
    const savedSet = loadRenderSelectionForProject(projKey);
    if (savedSet !== null) {
      const matched = new Set();
      savedSet.forEach((k) => {
        if (validKeys.has(k)) matched.add(k);
        else if (nameToKey.has(k)) matched.add(nameToKey.get(k));
      });
      jyRenderSelectedIds = matched;
      jyRenderSelectionTouched = true;
    } else {
      jyRenderSelectedIds = new Set(
        jyRenderTimelines.filter((t) => !t.isEmpty).map((t) => t.id || t.name)
      );
      jyRenderSelectionTouched = false;
    }
  }

  jyRenderSelectedProjectKey = projKey;
  saveRenderSelectionForProject(projKey);
  renderBatchExportList({ inPlacePreferred: preserveSelection });
  renderSubtitleCalibrationBar();
}

function stopBatchRenderPolling() {
  if (jyRenderPollTimer) {
    clearInterval(jyRenderPollTimer);
    jyRenderPollTimer = null;
  }
}

async function refreshBatchRenderStatus() {
  if (!(jyHealthData && jyHealthData.online)) {
    renderBatchExportPermissions(null);
    syncBatchRenderControlsFromJob(null);
    return null;
  }
  try {
    const st = await getBatchExportStatus();
    renderBatchExportPermissions(st);
    const job = st && st.job && st.job.jobId ? st.job : null;
    if (job) {
      jyRenderActiveJob = job;
      syncBatchRenderControlsFromJob(job);
      renderBatchExportList();
      if (["running", "pausing"].includes(job.status)) {
        startBatchRenderPolling();
      } else {
        stopBatchRenderPolling();
        if (btnJyRunExport && jyExportMode === "render") btnJyRunExport.disabled = false;
      }
    } else {
      syncBatchRenderControlsFromJob(null);
    }
    return st;
  } catch (_e) {
    renderBatchExportPermissions(null);
    return null;
  }
}

function startBatchRenderPolling() {
  if (jyRenderPollTimer) return;
  jyRenderPollTimer = setInterval(async () => {
    if (jyModalEl.hidden) {
      stopBatchRenderPolling();
      return;
    }
    const st = await refreshBatchRenderStatus();
    const job = st && st.job;
    if (!job || !["running", "pausing"].includes(job.status)) {
      stopBatchRenderPolling();
      if (btnJyRunExport && jyExportMode === "render") btnJyRunExport.disabled = false;
      refreshBatchRenderTimelines(true);
    }
  }, 1200);
}

async function openBatchRenderModal() {
  jyResultBoxEl.hidden = true;
  jyResultBoxEl.innerHTML = "";
  if (jyBackupsPanelEl) {
    jyBackupsPanelEl.hidden = true;
    jyBackupsPanelEl.innerHTML = "";
  }
  stopJyProgressPolling(true);
  if (DATA.length) {
    rebuildJyClipOrder();
    renderJyClipList();
    rebuildJyBatchEpisodes();
  }
  setJyExportMode("render", { skipAutoFetch: true });
  jyModalEl.hidden = false;
  const preferred = currentDramaName && !currentDramaName.startsWith("本地") ? currentDramaName : "";
  const skipProbe = !shouldAutoProbeLocalBridge() && !(jyHealthData && jyHealthData.online);
  await refreshJianyingHealth(preferred, { preserveSelection: true, skipProbe });
}

function collectSelectedPayloadClips() {
  const ep = DATA[curEpIdx];
  const segById = new Map((ep && ep.segments ? ep.segments : []).map((s) => [s.segment_id, s]));
  const epCode = (ep && ep.ep_code) || "EP01";
  const selected = [];
  jyOrderedClips.forEach((item) => {
    if (!item.selected) return;
    const seg = segById.get(item.segId);
    const v = getActiveVersion(seg);
    if (!seg || !v || !v.file) return;
    selected.push({
      seg,
      v,
      payloadClip: buildPayloadClip(seg, v, epCode)
    });
  });
  return selected;
}

function closeJianyingModal() {
  jyModalEl.hidden = true;
  stopJyProgressPolling(false);
  stopBatchRenderPolling();
}

document.getElementById("btn-export-jianying").onclick = openJianyingModal;
const btnBatchRenderJianying = document.getElementById("btn-batch-render-jianying");
if (btnBatchRenderJianying) btnBatchRenderJianying.onclick = openBatchRenderModal;
const btnEmptyBatchRender = document.getElementById("btn-empty-batch-render");
if (btnEmptyBatchRender) btnEmptyBatchRender.onclick = openBatchRenderModal;
document.getElementById("btn-close-jianying").onclick = closeJianyingModal;
jyModalEl.onclick = (e) => { if (e.target === jyModalEl) closeJianyingModal(); };
document.getElementById("btn-jy-refresh").onclick = () => refreshJianyingHealth(
  jyRenderProjectEl && jyExportMode === "render" ? jyRenderProjectEl.value : "",
  { preserveSelection: true, skipProbe: false }
);
const btnJyDownloadHelper = document.getElementById("btn-jy-download-helper");
if (btnJyDownloadHelper) {
  btnJyDownloadHelper.onclick = () => {
    showOsd(isWindowsClient()
      ? "⬇️ 已开始下载剪映导出助手：解压后双击「Windows一键安装并启动.bat」，启动后点「🔄 检测桥接」"
      : "⬇️ 已开始下载剪映导出助手：解压后双击「macOS一键安装并启动.command」，启动后点「🔄 检测桥接」");
  };
}
document.getElementById("btn-jy-copy-cmd").onclick = async () => {
  const cmd = getDefaultBridgeStartCmd(jyHealthData);
  try {
    await navigator.clipboard.writeText(cmd);
    showOsd("📋 已复制剪映桥接启动命令，请在终端粘贴运行");
  } catch (_e) {
    prompt("请复制以下命令并在终端运行：", cmd);
  }
};

if (tabJySingleEl) tabJySingleEl.onclick = () => setJyExportMode("single");
if (tabJyBatchEl) tabJyBatchEl.onclick = () => setJyExportMode("batch");
if (tabJyRenderEl) tabJyRenderEl.onclick = () => setJyExportMode("render");

const btnJyRenderPerm = document.getElementById("btn-jy-render-perm");
if (btnJyRenderPerm) {
  btnJyRenderPerm.onclick = async () => {
    try {
      const res = await requestBatchExportPermissions("prompt");
      renderBatchExportPermissions({ helperInstalled: true, permissions: res.permissions });
      const ax = res.permissions && res.permissions.accessibility;
      const sr = res.permissions && res.permissions.screenRecording;
      if (!ax || !sr) {
        await requestBatchExportPermissions(sr ? "open_accessibility" : "open_screen");
        showOsd("已打开 macOS 系统隐私设置，请勾选 /Applications/JYBatchHelper.app");
      } else {
        showOsd("✅ 辅助功能与屏幕录制权限均已就绪");
      }
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    }
  };
}
const btnJyRenderOpenSr = document.getElementById("btn-jy-render-open-sr");
if (btnJyRenderOpenSr) {
  btnJyRenderOpenSr.onclick = async () => {
    try {
      await requestBatchExportPermissions("open_screen");
      showOsd("已打开屏幕录制设置并在访达定位 JYBatchHelper.app");
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    }
  };
}
const btnJyRenderProbe = document.getElementById("btn-jy-render-probe");
if (btnJyRenderProbe) {
  btnJyRenderProbe.onclick = async () => {
    btnJyRenderProbe.disabled = true;
    try {
      const res = await probeBatchExportUi();
      jyResultBoxEl.hidden = false;
      jyResultBoxEl.className = "jy-result-box ok";
      jyResultBoxEl.innerHTML =
        `<div>🔍 <b>剪映界面探测成功</b>：当前页面 <code>${escHtml(res.screenState)}</code> · 识别文本 <b>${res.ocrCount}</b> 条 · AX 控件 <b>${res.axCount}</b> 个</div>` +
        `<div>• 标注截图：<code>${escHtml(res.annotatedPath || res.screenshotPath || "")}</code></div>`;
      showOsd(`🔍 探测完成：${res.screenState} (${res.ocrCount} 项)`);
    } catch (err) {
      jyResultBoxEl.hidden = false;
      jyResultBoxEl.className = "jy-result-box err";
      jyResultBoxEl.textContent = `⚠️ 界面探测失败：${err.message}`;
    } finally {
      btnJyRenderProbe.disabled = false;
    }
  };
}

if (jyRenderProjectEl) {
  jyRenderProjectEl.onchange = () => {
    jyRenderSelectionTouched = false;
    applyBatchRenderSavedSettings();
    syncRenderMediaDirRowVisibility();
    updateJyRunExportButtonText();
    refreshBatchRenderTimelines(false);
    if (jyBackupsPanelEl && !jyBackupsPanelEl.hidden) {
      loadAndRenderJyBackups();
    }
  };
}
const btnJyRenderReload = document.getElementById("btn-jy-render-reload");
if (btnJyRenderReload) {
  btnJyRenderReload.onclick = async () => {
    btnJyRenderReload.disabled = true;
    const orig = btnJyRenderReload.textContent;
    btnJyRenderReload.textContent = "⏳ 检测中";
    try {
      const preferred = jyRenderProjectEl ? jyRenderProjectEl.value : "";
      await refreshJianyingHealth(preferred, { preserveSelection: true, skipProbe: false });
    } finally {
      btnJyRenderReload.disabled = false;
      btnJyRenderReload.textContent = orig;
    }
  };
}

const btnJyRenderPickDir = document.getElementById("btn-jy-render-pick-dir");
if (btnJyRenderPickDir) {
  btnJyRenderPickDir.onclick = async () => {
    const orig = btnJyRenderPickDir.textContent;
    btnJyRenderPickDir.disabled = true;
    btnJyRenderPickDir.textContent = "⏳ 打开中...";
    try {
      const online = Boolean(jyHealthData && jyHealthData.online);
      if (online) {
        const picked = await pickDirectoryViaBridge({
          title: "选择剪映批量导出成片目标文件夹",
          initialDir: jyRenderOutputDirEl ? jyRenderOutputDirEl.value.trim() : ""
        });
        if (picked && !picked.cancelled && picked.path && jyRenderOutputDirEl) {
          jyRenderOutputDirEl.value = picked.path;
          rememberExportDir(picked.path);
          persistBatchRenderSettings();
          showOsd(`📁 已选定导出目录：${picked.path}`);
        }
      } else if (supportsBrowserDirExport()) {
        const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        if (dirHandle) {
          browserRenderOutputDirHandle = dirHandle;
          if (jyRenderOutputDirEl) {
            jyRenderOutputDirEl.value = `📁 已选文件夹：${dirHandle.name}`;
            persistBatchRenderSettings();
          }
          showOsd(`📁 已绑定本地导出文件夹：${dirHandle.name}`);
        }
      } else {
        showOsd("ℹ️ 当前浏览器不支持文件夹直选，批量导出时将自动为您逐集保存至默认下载目录");
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
      showOsd(`⚠️ ${err && err.message ? err.message : "未能打开系统文件夹选框，可直接点导出"}`);
    } finally {
      btnJyRenderPickDir.disabled = false;
      btnJyRenderPickDir.textContent = orig;
    }
  };
}

if (btnJyRenderPickMediaDir) {
  btnJyRenderPickMediaDir.onclick = async () => {
    if (!supportsBrowserDirExport()) {
      showOsd("ℹ️ 当前浏览器不支持文件夹直接授权，请在网页直接打开剧集文件夹后选择「⚡ 当前剧集直接导出成片」");
      return;
    }
    const orig = btnJyRenderPickMediaDir.textContent;
    btnJyRenderPickMediaDir.disabled = true;
    btnJyRenderPickMediaDir.textContent = "⏳ 索引中...";
    try {
      const mediaHandle = await window.showDirectoryPicker({ mode: "read" });
      if (!mediaHandle) return;
      browserRenderMediaDirHandle = mediaHandle;
      await saveExternalMediaDirHandle(mediaHandle);
      browserRenderMediaIndex = await indexDirectoryMediaFiles(mediaHandle, { maxDepth: 6, maxFiles: 8000 });
      syncRenderMediaDirRowVisibility();
      if (browserRenderMediaIndex.fileCount > 0) {
        showOsd(`📁 已授权「${mediaHandle.name}」并索引到 ${browserRenderMediaIndex.fileCount} 个视频，可直接点导出`);
      } else {
        showOsd(`⚠️ 「${mediaHandle.name}」内未扫描到常见视频文件，请确认选中的是视频素材目录`);
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
      showOsd(`⚠️ 授权素材目录失败：${(err && err.message) || err}`);
    } finally {
      btnJyRenderPickMediaDir.disabled = false;
      btnJyRenderPickMediaDir.textContent = orig;
    }
  };
}

if (btnJyPickLocalDir) {
  if (!supportsLocalDirPicker()) {
    btnJyPickLocalDir.title = "当前浏览器不支持文件夹授权直连，可使用浏览器批量导出成片或导出离线交接包 (.zip)";
  }
  btnJyPickLocalDir.onclick = async () => {
    try {
      if (!supportsLocalDirPicker()) {
        showOsd("ℹ️ Safari / Firefox 可直接使用「📤 批量导出成片」或「📦 导出离线交接包 (.zip)」");
        return;
      }
      const scan = await pickLocalJianyingDraftDir();
      jyLocalDirData = scan;
      const cnt = (scan && scan.existingProjects && scan.existingProjects.length) || 0;
      if (!cnt) {
        showOsd(`⚠️ 所选目录「${scan.dirName || ""}」内未发现剪映草稿工程（需含 Timelines/project.json 或 draft_info.json）`);
      } else {
        showOsd(`🔵 浏览器已直连本地剪映目录「${scan.dirName}」：识别到 ${cnt} 个工程`);
      }
      await refreshJianyingHealth(cnt ? scan.existingProjects[0].name : "", { preserveSelection: true, skipProbe: true });
    } catch (err) {
      if (err && err.name === "AbortError") return;
      showOsd(`⚠️ 读取本地草稿目录失败：${err.message || err}`);
    }
  };
}

if (btnJyApplyDraftRoot && jyDraftRootInputEl) {
  const applyDraftRootFn = async () => {
    saveCustomDraftRoot(jyDraftRootInputEl.value.trim());
    const res = await refreshJianyingHealth(jyRenderProjectEl ? jyRenderProjectEl.value : "");
    const cnt = (res && res.existingProjects && res.existingProjects.length) || 0;
    if (res && res.online) {
      showOsd(`📁 已应用草稿目录：检测到 ${cnt} 个剪映工程`);
    } else {
      showOsd("⚠️ 已保存自定义草稿目录，但当前尚未连上本机桥接");
    }
  };
  btnJyApplyDraftRoot.onclick = applyDraftRootFn;
  jyDraftRootInputEl.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyDraftRootFn();
    }
  };
}

if (btnJyResetDraftRoot && jyDraftRootInputEl) {
  btnJyResetDraftRoot.onclick = async () => {
    jyDraftRootInputEl.value = "";
    saveCustomDraftRoot("");
    jyLocalDirData = null;
    await clearLocalJianyingDraftDir();
    await refreshJianyingHealth("");
    showOsd("🔄 已恢复自动识别系统默认剪映草稿目录");
  };
}

if (btnJyApplyBridgeUrl && jyBridgeUrlInputEl) {
  const applyBridgeUrlFn = async () => {
    saveCustomBridgeUrl(jyBridgeUrlInputEl.value.trim());
    const res = await refreshJianyingHealth(jyRenderProjectEl ? jyRenderProjectEl.value : "");
    if (res && res.online) {
      showOsd(`🟢 已连接桥接：${res.bridgeBase || "127.0.0.1:18765"}`);
    } else {
      showOsd(`⚠️ 未能连接：${(res && res.error) || "请确认桥接服务已启动"}`);
    }
  };
  btnJyApplyBridgeUrl.onclick = applyBridgeUrlFn;
  jyBridgeUrlInputEl.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyBridgeUrlFn();
    }
  };
}

function previewRenderFilename(tl, projName) {
  const idx = Number(tl.index || 1);
  const safeTl = String(tl.name || `EP${String(idx).padStart(2, "0")}`).replace(/[\\/:*?"<>|]+/g, "_");
  const safeProj = String(projName || "Drama").replace(/[\\/:*?"<>|]+/g, "_");
  const subMode = jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep";
  const appendSuffix = !jyRenderSubSuffixEl || jyRenderSubSuffixEl.checked;
  const subTag = subMode === "off" ? "_无字幕" : "";
  let tpl = ((jyRenderNamingEl && jyRenderNamingEl.value.trim()) || "{name}").replace(/\.(mp4|mov)$/i, "");
  let stem = tpl
    .replace(/\{name\}/g, safeTl)
    .replace(/\{project\}/g, safeProj)
    .replace(/\{subtitle_tag\}/g, subTag)
    .replace(/\{index:0(\d+)d\}/g, (_m, w) => String(idx).padStart(parseInt(w, 10), "0"))
    .replace(/\{index\}/g, String(idx));
  if (subMode === "off" && appendSuffix && !/\{subtitle_tag\}/.test(tpl) && !stem.endsWith("_无字幕")) {
    stem += "_无字幕";
  }
  const fmt = (jyRenderFmtEl && jyRenderFmtEl.value === "mov") ? "mov" : "mp4";
  return `${stem}.${fmt}`;
}

function updateBatchRenderPreviewNow() {
  const proj = jyRenderProjectEl ? jyRenderProjectEl.value : "";
  jyRenderTimelines.forEach((tl) => {
    tl.targetFilename = previewRenderFilename(tl, proj);
  });
  renderBatchExportList();
}

function renderExportParamsGuardBar() {
  if (!jyRenderParamsStatusEl) return;
  const overrides = [];
  const resV = jyRenderResEl ? jyRenderResEl.value : "keep";
  const fpsV = jyRenderFpsEl ? jyRenderFpsEl.value : "keep";
  const codV = jyRenderCodecEl ? jyRenderCodecEl.value : "keep";
  const brV = jyRenderBitrateEl ? jyRenderBitrateEl.value : "keep";
  const fmtV = jyRenderFmtEl ? jyRenderFmtEl.value : "keep";
  if (resV && resV !== "keep") overrides.push(`分辨率:${resV.toUpperCase()}`);
  if (fpsV && fpsV !== "keep") overrides.push(`帧率:${fpsV}fps`);
  if (codV && codV !== "keep") overrides.push(`编码:${codV.toUpperCase()}`);
  if (brV && brV !== "keep") overrides.push(`码率:${brV}`);
  if (fmtV && fmtV !== "keep") overrides.push(`封装:${fmtV.toUpperCase()}`);

  if (!overrides.length) {
    jyRenderParamsStatusEl.className = "jy-render-params-status ok";
    jyRenderParamsStatusEl.textContent = "✅ 参数状态：完全沿用剪映原始分辨率 / 帧率 / 编码 / 码率 / 封装格式";
    if (btnJyRenderResetKeep) btnJyRenderResetKeep.hidden = true;
  } else {
    jyRenderParamsStatusEl.className = "jy-render-params-status warn";
    jyRenderParamsStatusEl.textContent = `⚙️ 已自定义覆盖：${overrides.join(" · ")}（非剪映原参数）`;
    if (btnJyRenderResetKeep) btnJyRenderResetKeep.hidden = false;
  }
}

[jyRenderOutputDirEl, jyRenderNamingEl, jyRenderSubModeEl, jyRenderFmtEl, jyRenderSubSuffixEl].forEach((el) => {
  if (!el) return;
  el.onchange = () => {
    persistBatchRenderSettings();
    updateBatchRenderPreviewNow();
    renderSubtitleCalibrationBar();
    renderExportParamsGuardBar();
    refreshBatchRenderTimelines(true);
  };
  if (el.tagName === "INPUT" && el.type === "text") {
    el.oninput = updateBatchRenderPreviewNow;
  }
});

function renderCalibPins() {
  if (!jyCalibPinsEl || !jyCalibPointsInfoEl) return;
  const pts = jyCalibState.draftPoints || [];
  const view = jyCalibState.viewMode;
  const box = jyCalibState.cropRelBox || { x0: 0.0, y0: 0.42, x1: 0.3, y1: 0.99 };
  const spanX = Math.max(0.01, box.x1 - box.x0);
  const spanY = Math.max(0.01, box.y1 - box.y0);
  let hiddenInCrop = 0;

  jyCalibPinsEl.innerHTML = pts.map(([rx, ry], idx) => {
    let leftPct;
    let topPct;
    if (view === "crop") {
      if (rx < box.x0 || rx > box.x1 || ry < box.y0 || ry > box.y1) {
        hiddenInCrop += 1;
        return "";
      }
      leftPct = ((rx - box.x0) / spanX) * 100;
      topPct = ((ry - box.y0) / spanY) * 100;
    } else {
      leftPct = rx * 100;
      topPct = ry * 100;
    }
    return `<button type="button" class="jy-calib-pin" data-idx="${idx}" title="点击删除点位 #${idx + 1}" style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%">${idx + 1}</button>`;
  }).join("");

  jyCalibPinsEl.querySelectorAll(".jy-calib-pin").forEach((pinEl) => {
    pinEl.onclick = (ev) => {
      ev.stopPropagation();
      const idx = Number(pinEl.dataset.idx);
      if (!Number.isNaN(idx) && idx >= 0 && idx < jyCalibState.draftPoints.length) {
        jyCalibState.draftPoints.splice(idx, 1);
        renderCalibPins();
      }
    };
  });

  if (!pts.length) {
    jyCalibPointsInfoEl.textContent = "尚未标注点位（请在上方截图中点击字幕轨的👁 眼睛图标）";
  } else {
    const coordsText = pts
      .map(([x, y], i) => `#${i + 1}(${(x * 100).toFixed(1)}%,${(y * 100).toFixed(1)}%)`)
      .join(" ");
    const outHint = hiddenInCrop > 0 ? ` · ${hiddenInCrop} 个点位在放大区域外（可切「完整窗口」查看）` : "";
    jyCalibPointsInfoEl.textContent = `已标注 ${pts.length} 个点位：${coordsText}${outHint}`;
  }
}

function applyCalibView(mode) {
  jyCalibState.viewMode = mode === "full" ? "full" : "crop";
  if (btnJyCalibViewCrop) btnJyCalibViewCrop.classList.toggle("active", jyCalibState.viewMode === "crop");
  if (btnJyCalibViewFull) btnJyCalibViewFull.classList.toggle("active", jyCalibState.viewMode === "full");
  if (jyCalibImgEl) {
    jyCalibImgEl.onload = () => renderCalibPins();
    jyCalibImgEl.src = jyCalibState.viewMode === "full"
      ? (jyCalibState.fullImageDataUrl || jyCalibState.cropImageDataUrl || "")
      : (jyCalibState.cropImageDataUrl || jyCalibState.fullImageDataUrl || "");
  }
  renderCalibPins();
}

async function openSubtitleCalibrationModal() {
  if (!(jyHealthData && jyHealthData.online)) {
    showOsd("⚠️ 请先连接本机剪映助手再使用眼睛图标校准");
    return;
  }
  if (btnJyCalibSubEye) btnJyCalibSubEye.disabled = true;
  if (btnJyCalibRecapture) btnJyCalibRecapture.disabled = true;
  try {
    const snap = await captureSubtitleCalibrationSnapshot();
    jyCalibState.cropRelBox = snap.cropRelBox || { x0: 0.0, y0: 0.42, x1: 0.3, y1: 0.99 };
    jyCalibState.cropImageDataUrl = snap.cropImageDataUrl || "";
    jyCalibState.fullImageDataUrl = snap.fullImageDataUrl || "";
    if (snap.calibration) {
      jySubtitleCalibration = snap.calibration;
    }
    const existingPts = (jySubtitleCalibration && Array.isArray(jySubtitleCalibration.points))
      ? jySubtitleCalibration.points
      : [];
    jyCalibState.draftPoints = existingPts.map(([x, y]) => [Number(x), Number(y)]);
    if (jySubCalibModalEl) jySubCalibModalEl.hidden = false;
    applyCalibView(jyCalibState.viewMode || "crop");
    renderSubtitleCalibrationBar();
  } catch (err) {
    showOsd(`⚠️ ${err.message}`);
  } finally {
    if (btnJyCalibSubEye) btnJyCalibSubEye.disabled = false;
    if (btnJyCalibRecapture) btnJyCalibRecapture.disabled = false;
  }
}

if (btnJyCalibSubEye) {
  btnJyCalibSubEye.onclick = () => {
    jyCalibState.viewMode = "crop";
    openSubtitleCalibrationModal();
  };
}
if (btnJyCalibRecapture) {
  btnJyCalibRecapture.onclick = () => openSubtitleCalibrationModal();
}
if (btnJyCalibViewCrop) {
  btnJyCalibViewCrop.onclick = () => applyCalibView("crop");
}
if (btnJyCalibViewFull) {
  btnJyCalibViewFull.onclick = () => applyCalibView("full");
}
if (btnJyCalibClose) {
  btnJyCalibClose.onclick = () => {
    if (jySubCalibModalEl) jySubCalibModalEl.hidden = true;
  };
}
if (jySubCalibModalEl) {
  jySubCalibModalEl.onclick = (e) => {
    if (e.target === jySubCalibModalEl) jySubCalibModalEl.hidden = true;
  };
}
if (jyCalibStageEl) {
  jyCalibStageEl.onclick = (e) => {
    if (!jyCalibImgEl || (e.target && e.target.classList && e.target.classList.contains("jy-calib-pin"))) return;
    const rect = jyCalibImgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    let rx = u;
    let ry = v;
    if (jyCalibState.viewMode === "crop") {
      const box = jyCalibState.cropRelBox || { x0: 0.0, y0: 0.42, x1: 0.3, y1: 0.99 };
      rx = box.x0 + u * (box.x1 - box.x0);
      ry = box.y0 + v * (box.y1 - box.y0);
    }
    if ((jyCalibState.draftPoints || []).length >= 12) {
      showOsd("⚠️ 最多标注 12 个点位，可点击多余红点删除");
      return;
    }
    jyCalibState.draftPoints.push([Number(rx.toFixed(5)), Number(ry.toFixed(5))]);
    renderCalibPins();
  };
}
if (btnJyCalibUndo) {
  btnJyCalibUndo.onclick = () => {
    if (jyCalibState.draftPoints && jyCalibState.draftPoints.length) {
      jyCalibState.draftPoints.pop();
      renderCalibPins();
    }
  };
}
if (btnJyCalibClear) {
  btnJyCalibClear.onclick = () => {
    jyCalibState.draftPoints = [];
    renderCalibPins();
  };
}
if (btnJyCalibSave) {
  btnJyCalibSave.onclick = async () => {
    btnJyCalibSave.disabled = true;
    try {
      const res = await saveSubtitleCalibration(jyCalibState.draftPoints || []);
      if (res && res.calibration) jySubtitleCalibration = res.calibration;
      renderSubtitleCalibrationBar();
      if (jySubCalibModalEl) jySubCalibModalEl.hidden = true;
      showOsd(`✅ 已保存 ${jySubtitleCalibration.count || 0} 个字幕眼睛校准点位`);
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    } finally {
      btnJyCalibSave.disabled = false;
    }
  };
}
if (btnJyCalibSaveTest) {
  btnJyCalibSaveTest.onclick = async () => {
    const pts = jyCalibState.draftPoints || [];
    if (!pts.length) {
      showOsd("⚠️ 请先在截图上点击字幕轨的眼睛图标位置");
      return;
    }
    btnJyCalibSaveTest.disabled = true;
    try {
      const saved = await saveSubtitleCalibration(pts);
      if (saved && saved.calibration) jySubtitleCalibration = saved.calibration;
      renderSubtitleCalibrationBar();
      const testRes = await testSubtitleCalibration(pts);
      showOsd(`🧪 已保存并向剪映试切 ${testRes.count || pts.length} 个点位，请看剪映画面字幕是否切换！`);
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    } finally {
      btnJyCalibSaveTest.disabled = false;
    }
  };
}
if (btnJyTestSubEye) {
  btnJyTestSubEye.onclick = async () => {
    btnJyTestSubEye.disabled = true;
    try {
      const res = await testSubtitleCalibration(null);
      showOsd(`🧪 已向剪映发送 ${res.count || 0} 次眼睛图标点击，可再点一次恢复`);
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    } finally {
      btnJyTestSubEye.disabled = false;
    }
  };
}
if (btnJyClearSubEye) {
  btnJyClearSubEye.onclick = async () => {
    btnJyClearSubEye.disabled = true;
    try {
      const res = await saveSubtitleCalibration([]);
      if (res && res.calibration) jySubtitleCalibration = res.calibration;
      jyCalibState.draftPoints = [];
      renderSubtitleCalibrationBar();
      showOsd("🗑️ 已清空字幕眼睛校准点位");
    } catch (err) {
      showOsd(`⚠️ ${err.message}`);
    } finally {
      btnJyClearSubEye.disabled = false;
    }
  };
}
[
  jyRenderResEl, jyRenderFpsEl, jyRenderCodecEl, jyRenderBitrateEl,
  jyRenderSubRestoreEl, jyRenderFlattenEl, jyRenderQcEl, jyRenderSkipEl, jyRenderAwakeEl, jyRenderDryRunEl
].forEach((el) => {
  if (!el) return;
  el.onchange = () => {
    persistBatchRenderSettings();
    renderExportParamsGuardBar();
  };
});
if (btnJyRenderResetKeep) {
  btnJyRenderResetKeep.onclick = () => {
    [jyRenderResEl, jyRenderFpsEl, jyRenderCodecEl, jyRenderBitrateEl, jyRenderFmtEl].forEach((el) => {
      if (el) el.value = "keep";
    });
    persistBatchRenderSettings();
    updateBatchRenderPreviewNow();
    renderExportParamsGuardBar();
    refreshBatchRenderTimelines(true);
    showOsd("✅ 已全部恢复为保持剪映原始导出参数");
  };
}
renderExportParamsGuardBar();

const btnRenderAll = document.getElementById("btn-jy-render-all");
if (btnRenderAll) {
  btnRenderAll.onclick = () => {
    jyRenderSelectedIds = new Set(jyRenderTimelines.map((t) => t.id || t.name));
    jyRenderSelectionTouched = true;
    saveRenderSelectionForProject(jyRenderSelectedProjectKey);
    renderBatchExportList({ inPlacePreferred: true });
  };
}
const btnRenderUnexported = document.getElementById("btn-jy-render-unexported");
if (btnRenderUnexported) {
  btnRenderUnexported.onclick = () => {
    jyRenderSelectedIds = new Set(jyRenderTimelines.filter((t) => !t.alreadyExported && !t.isEmpty).map((t) => t.id || t.name));
    jyRenderSelectionTouched = true;
    saveRenderSelectionForProject(jyRenderSelectedProjectKey);
    renderBatchExportList({ inPlacePreferred: true });
  };
}
const btnRenderNone = document.getElementById("btn-jy-render-none");
if (btnRenderNone) {
  btnRenderNone.onclick = () => {
    jyRenderSelectedIds.clear();
    jyRenderSelectionTouched = true;
    saveRenderSelectionForProject(jyRenderSelectedProjectKey);
    renderBatchExportList({ inPlacePreferred: true });
  };
}
const btnRenderRange = document.getElementById("btn-jy-render-range");
if (btnRenderRange) {
  btnRenderRange.onclick = () => {
    const picked = parseRangeSelection(jyRenderRangeEl ? jyRenderRangeEl.value : "", jyRenderTimelines.length);
    if (!picked.size) {
      alert("请输入有效的序号范围，例如 1-20 或 1,3,5-10。");
      return;
    }
    jyRenderSelectedIds = new Set(
      jyRenderTimelines.filter((t) => picked.has(t.index)).map((t) => t.id || t.name)
    );
    jyRenderSelectionTouched = true;
    saveRenderSelectionForProject(jyRenderSelectedProjectKey);
    renderBatchExportList({ inPlacePreferred: true });
  };
}

function controlBrowserBatchRender(action) {
  if (!browserRenderJob) return false;
  if (action === "pause" && browserRenderJob.status === "running") {
    browserRenderJob.pauseRequested = true;
    browserRenderJob.status = "pausing";
    browserRenderJob.message = "等待当前集合成完毕后暂停...";
    syncBatchRenderControlsFromJob(browserRenderJob);
    renderBatchExportList({ inPlacePreferred: true });
    showOsd("⏸ 已请求在当前集完成后暂停");
    return true;
  }
  if (action === "cancel" && ["running", "pausing", "paused"].includes(browserRenderJob.status)) {
    browserRenderJob.cancelRequested = true;
    if (browserRenderJob.status === "paused") {
      browserRenderJob.status = "cancelled";
      browserRenderJob.message = "已取消批量导出";
      if (btnJyRunExport && jyExportMode === "render") btnJyRunExport.disabled = false;
    } else {
      browserRenderJob.status = "pausing";
      browserRenderJob.message = "正在终止当前集导出...";
    }
    syncBatchRenderControlsFromJob(browserRenderJob);
    renderBatchExportList({ inPlacePreferred: true });
    showOsd("⏹ 已取消浏览器批量导出");
    return true;
  }
  if (action === "resume" && browserRenderJob.status === "paused") {
    startBrowserBatchRenderJob({ resumeJob: browserRenderJob });
    showOsd("▶️ 已恢复浏览器批量导出队列");
    return true;
  }
  if (action === "retry_failed") {
    browserRenderJob.items.forEach((it) => {
      if (it.status === "failed") {
        it.status = "pending";
        it.error = "";
        it.message = "等待重试";
      }
    });
    startBrowserBatchRenderJob({ resumeJob: browserRenderJob });
    showOsd("🔁 正在重试失败集数");
    return true;
  }
  return false;
}

async function runBatchRenderControl(action, label) {
  if (controlBrowserBatchRender(action)) return;
  try {
    const res = await controlBatchExportJob(action);
    if (res && res.job) {
      jyRenderActiveJob = res.job;
      syncBatchRenderControlsFromJob(res.job);
      renderBatchExportList({ inPlacePreferred: true });
      if (["running", "pausing"].includes(res.job.status)) startBatchRenderPolling();
    }
    showOsd(label);
  } catch (err) {
    showOsd(`⚠️ ${err.message}`);
  }
}
if (btnJyRenderPause) btnJyRenderPause.onclick = () => runBatchRenderControl("pause", "已请求在当前集完成后暂停");
if (btnJyRenderResume) btnJyRenderResume.onclick = () => runBatchRenderControl("resume", "已恢复批量导出队列");
if (btnJyRenderCancel) btnJyRenderCancel.onclick = () => runBatchRenderControl("cancel", "已请求取消批量导出");
if (btnJyRenderRetry) btnJyRenderRetry.onclick = () => runBatchRenderControl("retry_failed", "正在仅重试失败集数");
if (jyBatchMapModeEl) {
  jyBatchMapModeEl.onchange = () => {
    if (jyBatchMapModeEl.value === "smart_replace" && jyReplaceExistingEl && !jyReplaceExistingEl.checked) {
      jyReplaceExistingEl.checked = true;
      syncJyReplaceToggleUi();
      populateJyTimelineSelect("", { autoMatchReplace: true });
      updateJyProjectAndDupHints();
    }
    jyBatchEpisodes.forEach((x) => { x.manualTarget = false; });
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
    persistJyModalSettings();
  };
}
const btnBatchAll = document.getElementById("btn-jy-batch-all");
if (btnBatchAll) {
  btnBatchAll.onclick = () => {
    jyBatchEpisodes.forEach((x) => { x.selected = true; x.manualTarget = false; });
    saveBatchSelectionForDrama();
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
  };
}
const btnBatchFromCur = document.getElementById("btn-jy-batch-from-cur");
if (btnBatchFromCur) {
  btnBatchFromCur.onclick = () => {
    jyBatchEpisodes.forEach((x) => { x.selected = x.epIdx >= curEpIdx; x.manualTarget = false; });
    saveBatchSelectionForDrama();
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
  };
}
const btnBatchNone = document.getElementById("btn-jy-batch-none");
if (btnBatchNone) {
  btnBatchNone.onclick = () => {
    jyBatchEpisodes.forEach((x) => { x.selected = false; });
    saveBatchSelectionForDrama();
    renderJyBatchEpList({ inPlacePreferred: true });
  };
}
if (btnJyBatchEmpty) {
  btnJyBatchEmpty.onclick = () => {
    const matched = getMatchedJyProject();
    const isExisting = Boolean(matched && jyProjectSelectEl && jyProjectSelectEl.value === matched.name);
    if (!isExisting) {
      showOsd("ℹ️ 当前尚未选择既有剪映草稿工程");
      return;
    }
    if (jyBatchMapModeEl) jyBatchMapModeEl.value = "smart_empty";
    jyBatchEpisodes.forEach((x) => {
      x.selected = true;
      x.manualTarget = false;
    });
    computeBatchTimelineAssignments();
    const emptyIds = new Set((matched.timelineDetails || []).filter((d) => d.likelyEmpty).map((d) => d.id));
    let picked = 0;
    jyBatchEpisodes.forEach((x) => {
      const hitEmpty = x.targetTimelineId !== "__append__" && emptyIds.has(x.targetTimelineId);
      x.selected = hitEmpty;
      if (hitEmpty) picked++;
    });
    saveBatchSelectionForDrama();
    renderJyBatchEpList();
    if (!picked) {
      showOsd("⚠️ 未匹配到对应的空白时间线，请先检查目标工程空白槽数量");
    } else {
      showOsd(`✨ 已自动仅勾选 ${picked} 个空白槽对应分集（跳过已有时间线）`);
    }
  };
}

if (btnJyBatchApproved) {
  btnJyBatchApproved.onclick = () => {
    let picked = 0;
    jyBatchEpisodes.forEach((x) => {
      const ep = DATA[x.epIdx];
      const ok = ep && getEpisodeReviewState(ep) === "approved";
      x.selected = Boolean(ok);
      x.manualTarget = false;
      if (x.selected) picked++;
    });
    saveBatchSelectionForDrama();
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
    showOsd(picked ? `✅ 已仅选 ${picked} 集「已审过通过」分集` : "ℹ️ 目前还没有整集标为✅通过的分集");
  };
}
if (jyAutoAudioEl) jyAutoAudioEl.onchange = persistJyModalSettings;

if (btnJyBatchTranscribe) {
  btnJyBatchTranscribe.onclick = async () => {
    if (jyBatchTranscribeJob && jyBatchTranscribeJob.running) {
      jyBatchTranscribeJob.aborted = true;
      btnJyBatchTranscribe.disabled = true;
      btnJyBatchTranscribe.textContent = "⏹ 正在停止...";
      return;
    }
    const chosenEps = jyBatchEpisodes.some((x) => x.selected)
      ? jyBatchEpisodes.filter((x) => x.selected)
      : jyBatchEpisodes;
    const queue = [];
    chosenEps.forEach((item) => {
      const ep = DATA[item.epIdx];
      if (!ep || !Array.isArray(ep.segments)) return;
      ep.segments.forEach((seg) => {
        if (!seg.available) return;
        const le = getLiveEntry(seg);
        if (!le || le.status !== "done") queue.push({ epIdx: item.epIdx, seg });
      });
    });
    if (!queue.length) {
      showOsd("✅ 所选分集的全部镜头已完成实听识别");
      renderJyBatchEpList();
      return;
    }

    const job = { running: true, aborted: false };
    jyBatchTranscribeJob = job;
    let done = 0;
    try {
      for (const task of queue) {
        if (job.aborted) break;
        btnJyBatchTranscribe.textContent = `⏹ 停止补听译 (${done}/${queue.length})`;
        await runLiveTranscribe(task.seg, { force: false, prefetch: true });
        done++;
        renderJyBatchEpList();
      }
      showOsd(job.aborted ? `⏹ 已停止补听译（完成 ${done}/${queue.length} 镜）` : `🎧 已补齐 ${done} 个镜头实听字幕`);
    } finally {
      job.running = false;
      jyBatchTranscribeJob = null;
      btnJyBatchTranscribe.disabled = false;
      btnJyBatchTranscribe.textContent = "🎧 补齐缺失听译";
      renderJyBatchEpList();
    }
  };
}

function stopJyProgressPolling(hideWrap = false) {
  if (jyProgressTimer) {
    clearInterval(jyProgressTimer);
    jyProgressTimer = null;
  }
  if (hideWrap && jyProgressWrapEl) {
    jyProgressWrapEl.hidden = true;
    if (jyProgressFillEl) {
      jyProgressFillEl.classList.remove("err");
      jyProgressFillEl.style.width = "0%";
    }
  }
}

function setJyDirectProgress(percent, message) {
  if (jyProgressWrapEl) jyProgressWrapEl.hidden = false;
  if (jyProgressFillEl) {
    jyProgressFillEl.classList.remove("err");
    jyProgressFillEl.style.width = `${Math.max(4, Math.min(100, Number(percent || 0)))}%`;
  }
  if (jyProgressTextEl && message) jyProgressTextEl.textContent = message;
}

function setJyProgressError(message) {
  stopJyProgressPolling(false);
  if (jyProgressWrapEl) jyProgressWrapEl.hidden = false;
  if (jyProgressFillEl) {
    jyProgressFillEl.classList.add("err");
    jyProgressFillEl.style.width = "100%";
  }
  if (jyProgressTextEl) jyProgressTextEl.textContent = message;
}

function startJyProgressPolling(jobId, initialText) {
  stopJyProgressPolling(false);
  if (jyProgressWrapEl) jyProgressWrapEl.hidden = false;
  if (jyProgressFillEl) {
    jyProgressFillEl.classList.remove("err");
    jyProgressFillEl.style.width = "4%";
  }
  if (jyProgressTextEl) jyProgressTextEl.textContent = initialText || "⏳ 正在准备导出任务...";
  jyProgressTimer = setInterval(async () => {
    const p = await getExportProgress(jobId);
    if (!p || !p.found) return;
    if (jyProgressFillEl) jyProgressFillEl.style.width = `${Math.max(4, Math.min(100, Number(p.percent || 0)))}%`;
    if (jyProgressTextEl && p.message) jyProgressTextEl.textContent = p.message;
    if (p.phase === "done" || p.phase === "error") {
      stopJyProgressPolling(false);
    }
  }, 350);
}

async function loadAndRenderJyBackups() {
  if (!jyBackupsPanelEl) return;
  const projName = (jyExportMode === "render" && jyRenderProjectEl && jyRenderProjectEl.value)
    ? jyRenderProjectEl.value.trim()
    : getEffectiveJyProjectName();
  if (!projName) {
    jyBackupsPanelEl.innerHTML = `<div style="font-size:11.5px;color:var(--muted)">请先在下方选择目标剪映草稿工程后再查看历史备份快照。</div>`;
    return;
  }
  const bridgeOnline = Boolean(jyHealthData && jyHealthData.online);
  const localHandle = !bridgeOnline ? (jyLocalDirData && jyLocalDirData.dirHandle) : null;
  jyBackupsPanelEl.innerHTML = `<div style="font-size:11.5px;color:var(--muted)">⏳ 正在读取《${escHtml(projName)}》的历史备份快照...</div>`;
  try {
    if (!bridgeOnline && !localHandle) {
      jyBackupsPanelEl.innerHTML = `<div style="font-size:11.5px;color:var(--muted)">当前未连接本机桥接且尚未选择本地草稿目录；请点击下方「📂 选本地草稿目录」后再点「⏪ 恢复备份」。</div>`;
      return;
    }
    const data = bridgeOnline
      ? await listJianyingBackups(projName)
      : await listLocalJianyingBackups(localHandle, projName);
    const list = Array.isArray(data.backups) ? data.backups : [];
    if (!list.length) {
      jyBackupsPanelEl.innerHTML = `<div style="font-size:11.5px;color:var(--muted)">暂无《${escHtml(data.projectName || projName)}》的历史备份快照（通过本工具修改或覆盖既有时间线时会自动生成）。</div>`;
      return;
    }
    jyBackupsPanelEl.innerHTML =
      `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;font-size:11.5px;font-weight:600">` +
      `<span>⏪ 《${escHtml(data.projectName)}》备份快照（${list.length} 个）</span>` +
      `<button type="button" id="btn-jy-close-backups" style="padding:1px 7px;font-size:11px">收起</button></div>` +
      list.map((b) => {
        const tlLabel = (b.timelines && b.timelines.length)
          ? b.timelines.map((t) => t.name).join("、")
          : "工程索引";
        const kb = Math.max(1, Math.round((b.totalSizeBytes || 0) / 1024));
        return `<div class="jy-backup-row">` +
          `<div><b>${escHtml(b.displayTime)}</b> · <span style="color:var(--accent-text)">${escHtml(tlLabel)}</span> <span style="color:var(--muted)">(${b.filesCount} 文件 · ${kb} KB)</span></div>` +
          `<button type="button" class="btn-jy-restore-snap" data-ts="${escHtml(b.tsTag)}" data-label="${escHtml(tlLabel)}">⏪ 还原此快照</button>` +
          `</div>`;
      }).join("");

    const closeBtn = document.getElementById("btn-jy-close-backups");
    if (closeBtn) closeBtn.onclick = () => { jyBackupsPanelEl.hidden = true; };
    jyBackupsPanelEl.querySelectorAll(".btn-jy-restore-snap").forEach((btn) => {
      btn.onclick = async () => {
        const tsTag = btn.dataset.ts;
        const label = btn.dataset.label || "";
        if (!confirm(`确认将工程《${data.projectName}》的时间线「${label}」还原到 ${tsTag} 备份吗？\n还原前会自动再备份一次当前状态。`)) {
          return;
        }
        btn.disabled = true;
        btn.textContent = "⏳ 还原中...";
        try {
          const r = bridgeOnline
            ? await restoreJianyingBackup({
                projectName: data.projectName,
                tsTag,
                autoRefreshJianying: jyAutoRefreshEl ? jyAutoRefreshEl.checked : true
              })
            : await restoreLocalJianyingBackup(localHandle, data.projectName, tsTag);
          showOsd(`✅ ${r.autoRefresh && r.autoRefresh.message ? r.autoRefresh.message : "已还原备份快照"}`);
          jyResultBoxEl.hidden = false;
          jyResultBoxEl.className = "jy-result-box ok";
          jyResultBoxEl.innerHTML =
            `<div>✅ <b>已还原备份快照 ${escHtml(tsTag)}</b></div>` +
            renderJyAutoRefreshHtml(r);
          bindJyReopenButton();
          await refreshJianyingHealth(data.projectName);
          loadAndRenderJyBackups();
        } catch (err) {
          showOsd(`⚠️ 还原失败：${err.message}`);
          btn.disabled = false;
          btn.textContent = "⏪ 还原此快照";
        }
      };
    });
  } catch (err) {
    jyBackupsPanelEl.innerHTML = `<div style="font-size:11.5px;color:var(--danger)">⚠️ 读取备份失败：${escHtml(err.message)}</div>`;
  }
}

if (btnJyBackups && jyBackupsPanelEl) {
  btnJyBackups.onclick = () => {
    jyBackupsPanelEl.hidden = !jyBackupsPanelEl.hidden;
    if (!jyBackupsPanelEl.hidden) loadAndRenderJyBackups();
  };
}

[jyProjectNameEl, jyTimelineNameEl, jyDupPolicyEl].forEach((el) => {
  el.oninput = () => { persistJyModalSettings(); updateJyProjectAndDupHints(); };
  el.onchange = () => { persistJyModalSettings(); updateJyProjectAndDupHints(); };
});
if (jyProjectSelectEl) {
  jyProjectSelectEl.onchange = () => {
    populateJyTimelineSelect("", { autoMatchReplace: isJyReplaceExistingEnabled() });
    persistJyModalSettings();
    updateJyProjectAndDupHints();
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
    if (jyBackupsPanelEl && !jyBackupsPanelEl.hidden) {
      loadAndRenderJyBackups();
    }
  };
}
if (btnJyImportReload) {
  btnJyImportReload.onclick = async () => {
    btnJyImportReload.disabled = true;
    const orig = btnJyImportReload.textContent;
    btnJyImportReload.textContent = "⏳ 刷新中";
    try {
      const preferred = jyProjectSelectEl && jyProjectSelectEl.value !== "__new__" ? jyProjectSelectEl.value : "";
      const res = await refreshJianyingHealth(preferred, { preserveSelection: true, skipProbe: false });
      const cnt = getAvailableJyProjects().length;
      if (res && res.online) {
        showOsd(`🔄 已连接剪映桥接：共识别 ${cnt} 个工程`);
      } else if (cnt > 0) {
        showOsd(`🔄 已刷新本地直连草稿：共 ${cnt} 个工程`);
      } else {
        showOsd("ℹ️ 当前使用纯浏览器全功能模式（支持直接批量导出成片与离线包；点「📂 选本地草稿目录」可挂载剪映草稿）");
      }
    } finally {
      btnJyImportReload.disabled = false;
      btnJyImportReload.textContent = orig;
    }
  };
}
if (jyReplaceExistingEl) {
  jyReplaceExistingEl.onchange = () => {
    const replaceOn = isJyReplaceExistingEnabled();
    syncJyReplaceToggleUi();
    if (replaceOn) {
      populateJyTimelineSelect("", { autoMatchReplace: true });
      if (jyBatchMapModeEl && (jyBatchMapModeEl.value === "smart_empty" || jyBatchMapModeEl.value === "sequential_empty")) {
        jyBatchMapModeEl.value = "smart_replace";
      }
    } else {
      populateJyTimelineSelect("__append__", { autoMatchReplace: false });
      if (jyBatchMapModeEl && jyBatchMapModeEl.value === "smart_replace") {
        jyBatchMapModeEl.value = "smart_empty";
      }
      jyBatchEpisodes.forEach((x) => { x.manualTarget = false; });
    }
    computeBatchTimelineAssignments();
    renderJyBatchEpList();
    updateJyProjectAndDupHints();
    persistJyModalSettings();
  };
}
if (jyTimelineSelectEl) {
  jyTimelineSelectEl.onchange = () => {
    persistJyModalSettings();
    updateJyProjectAndDupHints();
  };
}
[jySubModeEl, jyAspectEl, jyStripPeriodEl, jyMediaRootEl].forEach((el) => {
  el.onchange = persistJyModalSettings;
});
if (jyAutoRefreshEl) {
  jyAutoRefreshEl.onchange = async () => {
    syncJyBatchRestartUi();
    persistJyModalSettings();
    updateJyProjectAndDupHints();
    if (jyAutoRefreshEl.checked && !(jyHealthData && jyHealthData.online)) {
      const res = await refreshJianyingHealth("", { timeoutMs: 1800, skipProbe: false, preserveSelection: true });
      if (res && res.online) {
        showOsd("🟢 已连上本机剪映助手，自动托管剪映已生效！");
      }
    }
  };
}
if (btnJyQuickConnect) {
  btnJyQuickConnect.onclick = async () => {
    btnJyQuickConnect.disabled = true;
    const orig = btnJyQuickConnect.textContent;
    btnJyQuickConnect.textContent = "⏳ 连接中...";
    try {
      const res = await refreshJianyingHealth("", { timeoutMs: 2800, skipProbe: false, preserveSelection: true });
      if (res && res.online) {
        showOsd("🟢 已连接本机剪映助手，自动托管剪映已就绪！");
      } else {
        if (jyConnAdvEl) jyConnAdvEl.open = true;
        showOsd("⚠️ 未检测到本机助手，请先启动 `uv run jyedit bridge`");
      }
    } finally {
      btnJyQuickConnect.disabled = false;
      btnJyQuickConnect.textContent = orig;
    }
  };
}
if (btnJyQuickReopen) {
  btnJyQuickReopen.onclick = async () => {
    btnJyQuickReopen.disabled = true;
    const orig = btnJyQuickReopen.textContent;
    btnJyQuickReopen.textContent = "⏳ 重启中...";
    try {
      await reopenJianyingViaBridge({ restart: true });
      showOsd("🎬 已重启并唤起剪映专业版");
      setTimeout(() => refreshJianyingHealth("", { skipProbe: false, preserveSelection: true }), 800);
    } catch (e) {
      showOsd(`⚠️ ${(e && e.message) || e}`);
    } finally {
      btnJyQuickReopen.disabled = false;
      btnJyQuickReopen.textContent = orig;
    }
  };
}
[jyExcludeFlaggedEl, jyExcludeUnresolvedEl].forEach((el) => {
  el.onchange = () => {
    persistJyModalSettings();
    reapplyJyFilterRules();
    renderJyClipList();
    renderJyBatchEpList();
  };
});

function formatJyExportErrorHint(errMsg, isBatch) {
  const msg = String(errMsg || "");
  if (msg.includes("关闭剪映") || msg.includes("exit cleanly") || msg.includes("lock") || msg.includes(".locked")) {
    return "提示：请检查剪映是否有未关闭弹窗，或先在剪映点一下「返回首页」/关闭剪映后再点一次写入；若已连接本机桥接也可开启「自动托管剪映」。";
  }
  if (/failed to fetch|networkerror|load failed|fetch|econnrefused/i.test(msg)) {
    return isBatch
      ? "未能连上本机桥接（127.0.0.1:18765）：请点上方「📂 选本地草稿目录」免桥接直写，或先点下方「📦 导出离线交接包 (.zip)」。"
      : "未能连上本机桥接（127.0.0.1:18765）：请点上方「📂 选本地草稿目录」免桥接直写，或「📋 复制启动命令」启动本机桥接。";
  }
  return isBatch
    ? "如暂未连接本机桥接，也可确认「📂 选本地草稿目录」读写授权，或点击「📦 导出离线交接包 (.zip)」。"
    : "如暂未连接本机桥接，可先点击「📂 选本地草稿目录」免桥接直写，或「📦 导出离线交接包 (.zip)」。";
}

function renderJyMediaModeLine(res) {
  if (!res || !res.localDirectWrite) return "";
  if (res.mediaPathMode === "media_root") {
    return `<div>• 🔗 素材引用：已按所填根目录零拷贝直连（<code>${escHtml(res.mediaRootUsed || "")}</code>）</div>`;
  }
  if (res.mediaPathMode === "inferred_root") {
    return `<div>• 🔗 素材引用：已沿用该工程既有物理素材路径零拷贝直连</div>`;
  }
  return `<div>• 💾 素材安全归档：已自动写入草稿内置 <code>jyedit_media/</code> 并使用相对占位符（免填路径 · 0 素材丢失）</div>`;
}

function renderJyAutoRefreshHtml(res) {
  const ar = (res && res.autoRefresh) || {};
  const autoChecked = Boolean(jyAutoRefreshEl && jyAutoRefreshEl.checked);
  const arNote = ar.message
    ? `<div style="color:${ar.reopened ? "var(--ok, #4ade80)" : "var(--muted)"};margin-top:3px">⚡ ${escHtml(ar.message)}</div>`
    : (res && res.localDirectWrite && autoChecked
      ? `<div style="color:#fbbf24;margin-top:3px">ℹ️ 已通过浏览器直写草稿；因未连接本机剪映助手，本次未自动重启剪映（请退回剪映首页刷新或点击上方「🔌 连接本机助手」开启自动托管）。</div>`
      : "");
  const regLine = res && res.registrationNote && res.registrationNote !== ar.message
    ? `<div style="color:var(--muted);margin-top:3px">${escHtml(res.registrationNote)}</div>`
    : "";
  if (res && res.localDirectWrite) {
    return `${arNote}${regLine}`;
  }
  return `${arNote}${regLine}<div style="margin-top:8px"><button type="button" id="btn-jy-reopen-app">🔄 重启/唤起剪映</button></div>`;
}

function bindJyReopenButton() {
  const btn = document.getElementById("btn-jy-reopen-app");
  if (!btn) return;
  btn.onclick = async () => {
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = "⏳ 正在重启/唤起剪映...";
    try {
      await reopenJianyingViaBridge({ restart: true });
      showOsd("🎬 已重启并唤起剪映专业版");
      btn.textContent = "✅ 已唤起剪映（可再次点击刷新）";
      setTimeout(() => refreshJianyingHealth(), 800);
    } catch (e) {
      showOsd(`⚠️ ${e.message}`);
      btn.textContent = orig;
    } finally {
      btn.disabled = false;
    }
  };
}

function revealJyResultBox() {
  if (!jyResultBoxEl) return;
  jyResultBoxEl.hidden = false;
  requestAnimationFrame(() => {
    try {
      jyResultBoxEl.scrollIntoView({ block: "nearest", behavior: "auto" });
    } catch (_e) {}
  });
}

function renderJyLocalOfflineGuide(isBatch) {
  stopJyProgressPolling(true);
  jyResultBoxEl.hidden = false;
  jyResultBoxEl.className = "jy-result-box err";
  const actionTxt = isBatch ? "免桥接批量直写 / 替换时间线" : "免桥接直写 / 替换时间线";
  jyResultBoxEl.innerHTML =
    `<div>💡 <b>当前未连接本机桥接，且尚未授权本地剪映草稿目录</b></div>` +
    `<div style="color:var(--muted);margin-top:4px">无需安装 Python 或启动后台服务！点击下方按钮选择剪映草稿目录（Windows 常为 <code>JianyingPro Drafts</code> / Mac 为 <code>com.lveditor.draft</code>）并允许写入，即可${actionTxt}；或导出离线交接包。</div>` +
    `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">` +
    `<button type="button" id="btn-jy-guide-pick-dir" class="primary">📂 选择本地剪映目录并授写权限</button>` +
    `<button type="button" id="btn-jy-guide-zip">📦 导出离线交接包 (.zip)</button>` +
    `</div>`;
  revealJyResultBox();
  const pickBtn = document.getElementById("btn-jy-guide-pick-dir");
  if (pickBtn) {
    pickBtn.onclick = () => {
      if (btnJyPickLocalDir) btnJyPickLocalDir.click();
    };
  }
  const zipBtn = document.getElementById("btn-jy-guide-zip");
  if (zipBtn) {
    zipBtn.onclick = () => {
      if (btnJyOfflineZip) btnJyOfflineZip.click();
    };
  }
}

async function resolveReadyLocalDirHandle() {
  if (jyLocalDirData && jyLocalDirData.dirHandle) {
    await ensureLocalDirWritePermission(jyLocalDirData.dirHandle);
    if (!jyLocalDirData.ok) {
      jyLocalDirData = await scanLocalJianyingDraftDir(jyLocalDirData.dirHandle);
    }
    return jyLocalDirData.dirHandle;
  }
  const saved = await getSavedLocalDirHandle();
  if (saved) {
    await ensureLocalDirWritePermission(saved);
    jyLocalDirData = await scanLocalJianyingDraftDir(saved);
    return saved;
  }
  return null;
}

async function ensureSavedExternalMediaDirReady({ requestPermission = false } = {}) {
  if (!browserRenderMediaDirHandle) {
    const saved = await getSavedExternalMediaDirHandle();
    if (saved) browserRenderMediaDirHandle = saved;
  }
  if (!browserRenderMediaDirHandle) return null;
  try {
    let st = await browserRenderMediaDirHandle.queryPermission({ mode: "read" });
    if (st !== "granted" && requestPermission) {
      st = await browserRenderMediaDirHandle.requestPermission({ mode: "read" });
    }
    if (st === "granted") {
      if (!browserRenderMediaIndex) {
        browserRenderMediaIndex = await indexDirectoryMediaFiles(browserRenderMediaDirHandle, { maxDepth: 6, maxFiles: 8000 });
      }
      syncRenderMediaDirRowVisibility();
      return browserRenderMediaDirHandle;
    }
  } catch (_e) {}
  return null;
}

async function buildBrowserEpisodeClipsForRender(
  tl,
  projName,
  { cachedExtIndex = null, cachedProjectIndex = null, allowRawFallback = false } = {}
) {
  if (projName === "__browser_drama__") {
    const ep = (tl && tl.epIdx != null && DATA[tl.epIdx])
      ? DATA[tl.epIdx]
      : DATA.find((e) => String((e && e.ep_code) || "") === String((tl && tl.name) || ""));
    if (!ep) return { clips: [], audioCues: [], draftMeta: null, errorHint: "未找到当前剧集对应的分集数据" };
    const filtered = getFilteredEpisodeClips(ep);
    const clips = filtered.map((x) => ({
      file: x.v && x.v.file,
      inSec: x.payloadClip && x.payloadClip.inSec,
      outSec: x.payloadClip && x.payloadClip.outSec,
      durationSec: (x.seg && x.seg.duration) || 5,
      cues: (x.payloadClip && x.payloadClip.cues) || []
    })).filter((c) => c.file);
    return {
      clips,
      audioCues: [],
      draftMeta: null,
      errorHint: clips.length ? "" : "本集全部镜头均已被过滤或缺少本地视频文件"
    };
  }
  const rootHandle = jyLocalDirData && jyLocalDirData.dirHandle ? jyLocalDirData.dirHandle : null;
  const readyExtHandle = await ensureSavedExternalMediaDirReady({ requestPermission: false });
  return await extractLocalDraftEpisodeClips(
    rootHandle,
    projName,
    tl.id,
    tl.name,
    DATA,
    getFilteredEpisodeClips,
    {
      externalMediaDirHandle: readyExtHandle,
      cachedExtIndex: cachedExtIndex || browserRenderMediaIndex,
      cachedProjectIndex,
      allowRawFallback
    }
  );
}

async function startBrowserBatchRenderJob({
  resumeJob = null,
  dirHandle = null,
  chosenTls = null,
  projName = "",
  cachedExtIndex = null,
  cachedProjectIndex = null,
  allowRawFallback = false
} = {}) {
  let job = resumeJob;
  if (!job) {
    const reqFmt = jyRenderFmtEl ? jyRenderFmtEl.value : "keep";
    const mimeInfo = pickPreferredVideoMime(reqFmt === "keep" ? "mp4" : reqFmt);
    const items = (chosenTls || []).map((tl) => {
      const baseStem = String(tl.targetFilename || `${tl.name}.mp4`).replace(/\.(mp4|mov|webm)$/i, "");
      const actualFilename = `${baseStem}.${mimeInfo.ext}`;
      return {
        id: tl.id || tl.name,
        name: tl.name,
        index: tl.index,
        epIdx: tl.epIdx,
        targetFilename: tl.targetFilename || actualFilename,
        actualFilename,
        status: "pending",
        progress: 0,
        message: "排队中",
        error: "",
        qc: null
      };
    });
    job = {
      jobId: `browser-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: "running",
      pauseRequested: false,
      cancelRequested: false,
      projectName: projName,
      outputDirHandle: supportsBrowserDirExport() ? (dirHandle || browserRenderOutputDirHandle || null) : null,
      cachedExtIndex: cachedExtIndex || browserRenderMediaIndex || null,
      cachedProjectIndex: cachedProjectIndex || null,
      allowRawFallback: Boolean(allowRawFallback),
      mimeInfo,
      message: "正在初始化浏览器视频合成引擎...",
      items,
      summary: { done: 0, skipped: 0, failed: 0, total: items.length, percent: 0 }
    };
  } else {
    job.status = "running";
    job.pauseRequested = false;
    job.cancelRequested = false;
    if (dirHandle) job.outputDirHandle = dirHandle;
    if (cachedExtIndex) job.cachedExtIndex = cachedExtIndex;
    if (cachedProjectIndex) job.cachedProjectIndex = cachedProjectIndex;
  }

  // Ensure project-level media index is built once per draft project batch
  if (!job.cachedProjectIndex && job.projectName && job.projectName !== "__browser_drama__") {
    try {
      const rootHandle = jyLocalDirData && jyLocalDirData.dirHandle ? jyLocalDirData.dirHandle : null;
      if (rootHandle) {
        let projH = rootHandle.name === job.projectName ? rootHandle : null;
        if (!projH) projH = await rootHandle.getDirectoryHandle(job.projectName, { create: false }).catch(() => null);
        if (projH) job.cachedProjectIndex = await indexDirectoryMediaFiles(projH, { maxDepth: 4, maxFiles: 3000 });
      }
    } catch (_e) {}
  }
  if (!job.cachedExtIndex && browserRenderMediaDirHandle) {
    await ensureSavedExternalMediaDirReady({ requestPermission: false });
    job.cachedExtIndex = browserRenderMediaIndex;
  }

  browserRenderJob = job;
  jyRenderActiveJob = job;
  if (btnJyRunExport && jyExportMode === "render") btnJyRunExport.disabled = true;

  const recalcSummary = () => {
    const done = job.items.filter((x) => x.status === "done").length;
    const skipped = job.items.filter((x) => x.status === "skipped_existing").length;
    const failed = job.items.filter((x) => x.status === "failed").length;
    const finished = done + skipped + failed;
    const runningItem = job.items.find((x) => x.status === "running");
    const runningFrac = runningItem ? (Number(runningItem.progress || 0) / 100) : 0;
    const percent = job.items.length
      ? Math.min(100, Math.round(((finished + runningFrac) / job.items.length) * 100))
      : 100;
    job.summary = { done, skipped, failed, total: job.items.length, percent };
  };

  let wakeLock = null;
  if ((!jyRenderAwakeEl || jyRenderAwakeEl.checked) && typeof navigator !== "undefined" && navigator.wakeLock) {
    wakeLock = await navigator.wakeLock.request("screen").catch(() => null);
  }

  const subMode = jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep";
  const subStyle = (jySubModeEl && jySubModeEl.value) ? jySubModeEl.value : "bilingual";
  const resolution = jyRenderResEl ? jyRenderResEl.value : "keep";
  const fps = jyRenderFpsEl ? jyRenderFpsEl.value : "keep";
  const bitrate = jyRenderBitrateEl ? jyRenderBitrateEl.value : "keep";
  const reqFmt = jyRenderFmtEl ? jyRenderFmtEl.value : "keep";
  const skipExisting = !jyRenderSkipEl || jyRenderSkipEl.checked;
  const dryRun = Boolean(jyRenderDryRunEl && jyRenderDryRunEl.checked);

  try {
    recalcSummary();
    syncBatchRenderControlsFromJob(job);
    renderBatchExportList({ inPlacePreferred: true });

    for (const item of job.items) {
      if (item.status !== "pending") continue;
      if (job.cancelRequested) {
        job.status = "cancelled";
        job.message = "已取消浏览器批量导出";
        break;
      }
      if (job.pauseRequested) {
        job.status = "paused";
        job.message = "已暂停浏览器批量导出（点击「▶️ 继续」恢复）";
        break;
      }

      if (skipExisting && job.outputDirHandle) {
        const exists = await checkFileExistsInDirHandle(job.outputDirHandle, item.actualFilename);
        if (exists) {
          item.status = "skipped_existing";
          item.progress = 100;
          item.message = "目录已有同名成片，断点跳过";
          recalcSummary();
          syncBatchRenderControlsFromJob(job);
          renderBatchExportList({ inPlacePreferred: true });
          continue;
        }
      }

      item.status = "running";
      item.progress = 2;
      item.message = "准备视频片段...";
      job.message = `正在合成第 #${item.index} 集「${item.name}」`;
      recalcSummary();
      syncBatchRenderControlsFromJob(job);
      renderBatchExportList({ inPlacePreferred: true });

      try {
        const clipRes = await buildBrowserEpisodeClipsForRender(item, job.projectName, {
          cachedExtIndex: job.cachedExtIndex,
          cachedProjectIndex: job.cachedProjectIndex,
          allowRawFallback: Boolean(job.allowRawFallback)
        });
        const clips = (clipRes && Array.isArray(clipRes.clips)) ? clipRes.clips : [];
        const audioCues = (clipRes && Array.isArray(clipRes.audioCues)) ? clipRes.audioCues : [];
        const draftMeta = (clipRes && clipRes.draftMeta) || null;
        if (!clips.length) {
          throw new Error((clipRes && clipRes.errorHint) || "未找到本集可用本地视频文件（请授权外部素材文件夹或先打开剧集文件夹）");
        }

        if (dryRun) {
          await new Promise((r) => setTimeout(r, 120));
          item.status = "done";
          item.progress = 100;
          item.message = `演练通过 (${clips.length} 镜 · ${audioCues.length} 音轨)`;
          item.qc = {
            durationSec: Number(clips.reduce((s, c) => s + Number(c.durationSec || 5), 0).toFixed(1)),
            width: (draftMeta && draftMeta.canvasWidth) || 1080,
            height: (draftMeta && draftMeta.canvasHeight) || 1920,
            fps: (draftMeta && draftMeta.fps) || 30,
            audioTracksMixed: audioCues.length,
            sizeBytes: 0
          };
        } else {
          const rendered = await renderEpisodeToVideoBlob({
            clips,
            audioCues,
            draftMeta,
            subtitleMode: subMode,
            subtitleStyle: subStyle,
            resolution,
            fps,
            bitrate,
            format: reqFmt === "keep" ? "mp4" : reqFmt,
            shouldAbort: () => Boolean(job.cancelRequested),
            onProgress: ({ percent, currentClip, totalClips }) => {
              item.progress = percent;
              item.message = `合成片段 ${currentClip}/${totalClips} (${percent}%)`;
              recalcSummary();
              syncBatchRenderControlsFromJob(job);
              renderBatchExportList({ inPlacePreferred: true });
            }
          });
          const stem = String(item.targetFilename || item.name).replace(/\.(mp4|mov|webm)$/i, "");
          item.actualFilename = `${stem}.${rendered.ext}`;
          if (job.outputDirHandle) {
            item.message = "写入本地文件夹...";
            await writeBlobToDirHandle(job.outputDirHandle, item.actualFilename, rendered.blob);
          } else {
            triggerBrowserBlobDownload(rendered.blob, item.actualFilename);
          }
          item.status = "done";
          item.progress = 100;
          item.message = rendered.audioTracksMixed > 0 ? `已导出（含 ${rendered.audioTracksMixed} 段 BGM/音效）` : "已导出成片";
          item.qc = {
            durationSec: rendered.durationSec,
            width: rendered.width,
            height: rendered.height,
            fps: rendered.fps,
            audioTracksMixed: rendered.audioTracksMixed || 0,
            usedDraftCanvas: Boolean(rendered.usedDraftCanvas),
            hasEffectsOrTransitions: Boolean(draftMeta && draftMeta.hasEffectsOrTransitions),
            missingAudioCount: Array.isArray(clipRes.missingAudioPaths) ? clipRes.missingAudioPaths.length : 0,
            sizeBytes: rendered.sizeBytes
          };
        }
      } catch (err) {
        if (job.cancelRequested) {
          item.status = "pending";
          item.progress = 0;
          item.message = "已中止";
          job.status = "cancelled";
          job.message = "已取消浏览器批量导出";
          break;
        }
        item.status = "failed";
        item.progress = 0;
        item.error = (err && err.message) || String(err || "合成失败");
        item.message = "导出失败";
      }

      recalcSummary();
      syncBatchRenderControlsFromJob(job);
      renderBatchExportList({ inPlacePreferred: true });
      await new Promise((r) => setTimeout(r, 30));
    }

    if (job.status === "running" || job.status === "pausing") {
      if (job.cancelRequested) {
        job.status = "cancelled";
        job.message = "已取消浏览器批量导出";
      } else if (job.pauseRequested) {
        job.status = "paused";
        job.message = "已暂停浏览器批量导出";
      } else {
        const hasFail = job.items.some((x) => x.status === "failed");
        job.status = hasFail ? "completed_with_errors" : "done";
        job.message = hasFail
          ? `批量完成（成功 ${job.summary.done} · 跳过 ${job.summary.skipped} · 失败 ${job.summary.failed}）`
          : `✅ 全部成片已导出（${job.summary.done} 集完成 · ${job.summary.skipped} 集跳过）`;
      }
    }

    recalcSummary();
    syncBatchRenderControlsFromJob(job);
    renderBatchExportList({ inPlacePreferred: true });

    if (jyResultBoxEl) {
      jyResultBoxEl.hidden = false;
      const isOk = job.status === "done";
      jyResultBoxEl.className = `jy-result-box ${isOk ? "ok" : (job.summary.failed ? "err" : "")}`;
      const dirLabel = job.outputDirHandle
        ? `已写入所选文件夹 <code>${escHtml(job.outputDirHandle.name || "目标目录")}</code>`
        : "已通过浏览器逐集下载保存至默认下载目录";
      const noticeLine = (job.mimeInfo && job.mimeInfo.fallbackNotice && !dryRun)
        ? `<div style="color:var(--muted);margin-top:3px">ℹ️ ${escHtml(job.mimeInfo.fallbackNotice)}</div>`
        : "";
      const hasRawOrFxLimitation = job.allowRawFallback || job.items.some((it) => it.qc && (it.qc.hasEffectsOrTransitions || it.qc.missingAudioCount > 0));
      const fxWarnLine = hasRawOrFxLimitation
        ? `<div style="color:#fbbf24;margin-top:3px">⚠️ 说明：${job.allowRawFallback ? "本次为加密草稿「仅合并原视频」回退模式，未含剪映 BGM/音效/特效" : "草稿中的部分剪映内置特效/转场或缺失的外部 BGM 需连接本机剪映导出助手才可 100% 还原"}。</div>`
        : "";
      const listHtml = job.items
        .map((it) => {
          const tag = it.status === "done" ? "✅" : (it.status === "skipped_existing" ? "⏭️" : (it.status === "failed" ? "⚠️" : "⏸"));
          const info = it.error
            ? escHtml(it.error)
            : (it.qc
              ? `${it.qc.durationSec}s · ${it.qc.width}×${it.qc.height}${it.qc.fps ? ` @ ${it.qc.fps}fps` : ""} · ${(it.qc.sizeBytes / (1024 * 1024)).toFixed(2)} MB${it.qc.audioTracksMixed > 0 ? ` · 🎵 混入 ${it.qc.audioTracksMixed} 段 BGM/音效` : ""}`
              : escHtml(it.message));
          return `<li>${tag} <code>${escHtml(it.actualFilename)}</code> — ${info}</li>`;
        })
        .join("");
      jyResultBoxEl.innerHTML =
        `<div><b>${escHtml(job.message)}</b></div>` +
        `<div>• 保存方式：${dirLabel}</div>` +
        noticeLine +
        fxWarnLine +
        `<ul style="margin:5px 0 2px 18px;padding:0">${listHtml}</ul>`;
      revealJyResultBox();
    }
    if (job.status === "done") {
      showOsd(`✅ 批量导出完成：${job.summary.done} 集成片已落盘`);
    }
  } finally {
    if (wakeLock) {
      try { await wakeLock.release(); } catch (_e) {}
    }
    if (btnJyRunExport && jyExportMode === "render" && job.status !== "running" && job.status !== "pausing") {
      btnJyRunExport.disabled = false;
    }
  }
}

btnJyRunExport.onclick = async () => {
  if (jyExportMode === "render") {
    const projName = jyRenderProjectEl ? jyRenderProjectEl.value : "";
    if (!projName) {
      alert("请先在左上角打开短剧文件夹，或选择本地剪映草稿工程。");
      return;
    }
    const chosenTls = jyRenderTimelines
      .filter((t) => jyRenderSelectedIds.has(t.id || t.name))
      .map((t) => ({ id: t.id || "", name: t.name, index: t.index, epIdx: t.epIdx, targetFilename: t.targetFilename }));
    if (!chosenTls.length) {
      alert("请至少勾选 1 集或 1 条时间线后再开始批量导出。");
      return;
    }

    const bridgeOnlineNow = Boolean(jyHealthData && jyHealthData.online);
    if (!bridgeOnlineNow || projName === "__browser_drama__") {
      const dryRun = Boolean(jyRenderDryRunEl && jyRenderDryRunEl.checked);
      let preflight = null;

      const hasGrantedOutputDirHandle = async () => {
        if (!browserRenderOutputDirHandle) return false;
        try {
          if (typeof browserRenderOutputDirHandle.queryPermission !== "function") return true;
          return (await browserRenderOutputDirHandle.queryPermission({ mode: "readwrite" })) === "granted";
        } catch (_e) {
          return false;
        }
      };

      const showPickOutputAndExportCard = (extIdx = null, projIdx = null, readySummaryText = "视频素材已就绪", { allowRawFallback = false } = {}) => {
        if (!jyResultBoxEl) return;
        jyResultBoxEl.hidden = false;
        jyResultBoxEl.className = "jy-result-box ok";
        jyResultBoxEl.innerHTML =
          `<div>✅ <b>${escHtml(readySummaryText)}</b> · 下一步请选择成片保存文件夹后立即开始导出</div>` +
          `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">` +
          `<button type="button" id="btn-jy-pick-out-and-go" class="primary">📁 选择保存文件夹并立即开始导出</button>` +
          `</div>`;
        revealJyResultBox();
        const goBtn = document.getElementById("btn-jy-pick-out-and-go");
        if (goBtn) {
          goBtn.onclick = async () => {
            let dirH = null;
            if (!dryRun && supportsBrowserDirExport()) {
              try {
                dirH = await window.showDirectoryPicker({ mode: "readwrite" });
                if (!dirH) return;
                browserRenderOutputDirHandle = dirH;
                if (jyRenderOutputDirEl) {
                  jyRenderOutputDirEl.value = `📁 已选文件夹：${dirH.name}`;
                  persistBatchRenderSettings();
                }
              } catch (pickErr) {
                if (pickErr && pickErr.name === "AbortError") return;
                dirH = null;
              }
            }
            await startBrowserBatchRenderJob({
              dirHandle: dirH,
              chosenTls,
              projName,
              cachedExtIndex: extIdx,
              cachedProjectIndex: projIdx,
              allowRawFallback
            });
          };
        }
      };

      const launchRenderWithOutputPicker = async (extIdx = null, projIdx = null, { allowReuse = true, fromSingleClick = true, readyLabel = "", allowRawFallback = false } = {}) => {
        if (dryRun || !supportsBrowserDirExport()) {
          await startBrowserBatchRenderJob({
            dirHandle: null,
            chosenTls,
            projName,
            cachedExtIndex: extIdx,
            cachedProjectIndex: projIdx,
            allowRawFallback
          });
          return;
        }
        if (allowReuse && await hasGrantedOutputDirHandle()) {
          await startBrowserBatchRenderJob({
            dirHandle: browserRenderOutputDirHandle,
            chosenTls,
            projName,
            cachedExtIndex: extIdx,
            cachedProjectIndex: projIdx,
            allowRawFallback
          });
          return;
        }
        if (!fromSingleClick) {
          showPickOutputAndExportCard(extIdx, projIdx, readyLabel || "视频素材已就绪", { allowRawFallback });
          return;
        }
        try {
          const pickedDirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
          if (!pickedDirHandle) return;
          browserRenderOutputDirHandle = pickedDirHandle;
          if (jyRenderOutputDirEl) {
            jyRenderOutputDirEl.value = `📁 已选文件夹：${pickedDirHandle.name}`;
            persistBatchRenderSettings();
          }
          await startBrowserBatchRenderJob({
            dirHandle: pickedDirHandle,
            chosenTls,
            projName,
            cachedExtIndex: extIdx,
            cachedProjectIndex: projIdx,
            allowRawFallback
          });
        } catch (pickErr) {
          if (pickErr && pickErr.name === "AbortError") return;
          if (pickErr && pickErr.name === "SecurityError") {
            showPickOutputAndExportCard(extIdx, projIdx, readyLabel || "草稿素材检查通过", { allowRawFallback });
            return;
          }
          await startBrowserBatchRenderJob({
            dirHandle: null,
            chosenTls,
            projName,
            cachedExtIndex: extIdx,
            cachedProjectIndex: projIdx,
            allowRawFallback
          });
        }
      };

      const mergeMediaIndexes = (idxA, idxB) => {
        if (!idxA) return idxB;
        if (!idxB) return idxA;
        const byRelPath = new Map([...idxA.byRelPath.entries(), ...idxB.byRelPath.entries()]);
        const byName = new Map();
        for (const srcMap of [idxA.byName, idxB.byName]) {
          for (const [k, arr] of srcMap.entries()) {
            const cur = byName.get(k) || [];
            byName.set(k, cur.concat(arr));
          }
        }
        return {
          byRelPath,
          byName,
          fileCount: Number(idxA.fileCount || 0) + Number(idxB.fileCount || 0),
          videoCount: Number(idxA.videoCount || 0) + Number(idxB.videoCount || 0),
          audioCount: Number(idxA.audioCount || 0) + Number(idxB.audioCount || 0)
        };
      };

      if (projName === "__browser_drama__") {
        // Trigger directory picker synchronously at the very start of click before any long awaits
        await launchRenderWithOutputPicker(null, null, { allowReuse: true, fromSingleClick: true });
        return;
      }

      const rootHandle = jyLocalDirData && jyLocalDirData.dirHandle ? jyLocalDirData.dirHandle : null;
      const readyExtHandle = await ensureSavedExternalMediaDirReady({ requestPermission: false });
      if (jyResultBoxEl) {
        jyResultBoxEl.hidden = false;
        jyResultBoxEl.className = "jy-result-box";
        jyResultBoxEl.textContent = "⏳ 正在检查草稿视频与 BGM/音效素材路径...";
      }
      preflight = await preflightLocalDraftTimelines({
        rootDirHandle: rootHandle,
        projectName: projName,
        timelines: chosenTls,
        fallbackDataEpisodes: DATA,
        getFilteredEpisodeClipsFn: getFilteredEpisodeClips,
        externalMediaDirHandle: readyExtHandle,
        cachedExtIndex: browserRenderMediaIndex,
        allowRawFallback: false
      });

      if (!preflight.ready) {
        if (preflight.needsMediaDirAuth) {
          const sampleList = (preflight.missingSamplePaths || [])
            .map((p) => `<li><code>${escHtml(p)}</code></li>`)
            .join("");
          const hintDir = preflight.suggestedRootHint
            ? `<div>• 建议优先授权此素材目录：<code>${escHtml(preflight.suggestedRootHint)}</code></div>`
            : "";
          if (jyResultBoxEl) {
            jyResultBoxEl.hidden = false;
            jyResultBoxEl.className = "jy-result-box err";
            jyResultBoxEl.innerHTML =
              `<div>📂 <b>草稿引用的视频/音频文件在草稿目录之外，需授权浏览器读取素材文件夹</b></div>` +
              hintDir +
              (sampleList ? `<div style="margin-top:4px;color:var(--muted)">草稿引用的路径示例：</div><ul style="margin:3px 0 6px 18px;padding:0;font-size:11.5px">${sampleList}</ul>` : "") +
              `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">` +
              (supportsBrowserDirExport()
                ? `<button type="button" id="btn-jy-auth-ext-media-now" class="primary">📂 授权该素材文件夹并立即导出</button>`
                : "") +
              `<button type="button" id="btn-jy-open-drama-fallback">📁 直接打开短剧视频文件夹导出</button>` +
              `</div>`;
            revealJyResultBox();
            const btnAuthNow = document.getElementById("btn-jy-auth-ext-media-now");
            if (btnAuthNow) {
              btnAuthNow.onclick = async () => {
                try {
                  const mediaHandle = await window.showDirectoryPicker({ mode: "read" });
                  if (!mediaHandle) return;
                  browserRenderMediaDirHandle = mediaHandle;
                  await saveExternalMediaDirHandle(mediaHandle);
                  jyResultBoxEl.className = "jy-result-box";
                  jyResultBoxEl.textContent = `⏳ 正在索引「${mediaHandle.name}」内的视频与音频素材...`;
                  browserRenderMediaIndex = await indexDirectoryMediaFiles(mediaHandle, { maxDepth: 6, maxFiles: 8000 });
                  syncRenderMediaDirRowVisibility();
                  const label = `已索引「${mediaHandle.name}」共 ${browserRenderMediaIndex.fileCount} 个媒体文件`;
                  showOsd(`📁 ${label}`);
                  await launchRenderWithOutputPicker(browserRenderMediaIndex, preflight.projIndex, {
                    allowReuse: true,
                    fromSingleClick: false,
                    readyLabel: label
                  });
                } catch (e) {
                  if (e && e.name === "AbortError") return;
                  showOsd(`⚠️ ${(e && e.message) || e}`);
                }
              };
            }
            const btnOpenFallback = document.getElementById("btn-jy-open-drama-fallback");
            if (btnOpenFallback) {
              btnOpenFallback.onclick = () => {
                closeJianyingModal();
                openFolderDialog();
              };
            }
          }
          return;
        }

        if (preflight.encryptedDraft) {
          const isWin = isWindowsClient();
          const helperStepTip = isWin
            ? "Windows 解压后双击 <code>Windows一键安装并启动.bat</code>，启动后点下方「🔄 检测连接」即可由剪映原生批量导出（100% 保留剪辑、BGM、音效、特效与原始导出参数）"
            : "macOS 解压后双击 <code>macOS一键安装并启动.command</code>，启动后点下方「🔄 检测连接」即可由剪映原生批量导出（100% 保留 BGM、音效、特效与原始导出参数）";
          if (jyResultBoxEl) {
            jyResultBoxEl.hidden = false;
            jyResultBoxEl.className = "jy-result-box err";
            jyResultBoxEl.innerHTML =
              `<div>🔒 <b>该工程是剪映 12.0 加密草稿，纯网页无法读取剪映里的剪辑、BGM、音效、特效和原始导出参数</b></div>` +
              `<div style="margin-top:4px;color:var(--muted)">• <b>强烈推荐（100% 还原剪映成片）</b>：${helperStepTip}。</div>` +
              `<div style="margin-top:2px;color:var(--muted)">• <b>纯网页备选（不含 BGM/音效/特效）</b>：若你只想要未剪辑原视频按集号拼成成片，才点最右侧纯原片兜底按钮。</div>` +
              `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">` +
              `<a id="btn-jy-enc-dl-helper" class="jy-helper-dl-btn primary" href="./downloads/jyedit-bridge-helper.zip" download="jyedit-bridge-helper.zip">⬇️ 下载剪映导出助手（含音效/特效/原参数）</a>` +
              `<button type="button" id="btn-jy-enc-recheck-bridge">🔄 已启动助手，立即检测连接</button>` +
              (supportsBrowserDirExport()
                ? `<button type="button" id="btn-jy-enc-auth-ext">📂 仅合并未剪辑原视频（不含 BGM/音效/特效）</button>`
                : `<button type="button" id="btn-jy-open-drama-enc">📂 仅按集号导出原视频（不含音效/特效）</button>`) +
              `</div>`;
            revealJyResultBox();
            const dlEnc = document.getElementById("btn-jy-enc-dl-helper");
            if (dlEnc) {
              dlEnc.onclick = () => {
                showOsd(isWin
                  ? "⬇️ 已开始下载助手包：解压后双击「Windows一键安装并启动.bat」，再点「🔄 已启动助手，立即检测连接」"
                  : "⬇️ 已开始下载助手包：解压后双击「macOS一键安装并启动.command」，再点「🔄 已启动助手，立即检测连接」");
              };
            }
            const btnRecheck = document.getElementById("btn-jy-enc-recheck-bridge");
            if (btnRecheck) {
              btnRecheck.onclick = async () => {
                btnRecheck.disabled = true;
                const origTxt = btnRecheck.textContent;
                btnRecheck.textContent = "⏳ 检测中...";
                try {
                  const st = await refreshJianyingHealth(projName, { preserveSelection: true, skipProbe: false });
                  if (st && st.online) {
                    jyResultBoxEl.className = "jy-result-box ok";
                    jyResultBoxEl.innerHTML = `<div>🟢 <b>已连接本机剪映 12.0 引擎！</b>现在点击下方蓝色「🎬 驱动剪映 12.0 原生批量导出」即可完整导出你的剪辑、BGM、音效与特效。</div>`;
                    showOsd("🟢 已连接剪映助手！可直接点击蓝色主按钮原生导出");
                  } else {
                    showOsd("⚠️ 暂未检测到本地助手（请确认黑框已出现 listening on 127.0.0.1:18765）");
                  }
                } finally {
                  btnRecheck.disabled = false;
                  btnRecheck.textContent = origTxt;
                }
              };
            }
            const btnEncAuthExt = document.getElementById("btn-jy-enc-auth-ext");
            if (btnEncAuthExt) {
              btnEncAuthExt.onclick = async () => {
                try {
                  const mediaHandle = await window.showDirectoryPicker({ mode: "read" });
                  if (!mediaHandle) return;
                  browserRenderMediaDirHandle = mediaHandle;
                  await saveExternalMediaDirHandle(mediaHandle);
                  jyResultBoxEl.className = "jy-result-box";
                  jyResultBoxEl.textContent = `⏳ 正在索引「${mediaHandle.name}」内的原视频素材...`;
                  browserRenderMediaIndex = await indexDirectoryMediaFiles(mediaHandle, { maxDepth: 6, maxFiles: 8000 });
                  syncRenderMediaDirRowVisibility();
                  const recheck = await preflightLocalDraftTimelines({
                    rootDirHandle: rootHandle,
                    projectName: projName,
                    timelines: chosenTls,
                    fallbackDataEpisodes: DATA,
                    getFilteredEpisodeClipsFn: getFilteredEpisodeClips,
                    externalMediaDirHandle: mediaHandle,
                    cachedExtIndex: browserRenderMediaIndex,
                    allowRawFallback: true
                  });
                  if (!recheck.ready) {
                    jyResultBoxEl.className = "jy-result-box err";
                    jyResultBoxEl.textContent = `⚠️ 在「${mediaHandle.name}」中未匹配到与所选时间线同集号（如 EP35/第35集）的视频，请确认选中的是该剧原视频目录，或下载剪映导出助手驱动本机剪映导出。`;
                    return;
                  }
                  const label = `已按集号匹配「${mediaHandle.name}」原视频（不含剪映 BGM/音效/特效）`;
                  showOsd(`⚠️ ${label}`);
                  await launchRenderWithOutputPicker(browserRenderMediaIndex, recheck.projIndex, {
                    allowReuse: true,
                    fromSingleClick: false,
                    readyLabel: label,
                    allowRawFallback: true
                  });
                } catch (e) {
                  if (e && e.name === "AbortError") return;
                  showOsd(`⚠️ ${(e && e.message) || e}`);
                }
              };
            }
            const btnEnc = document.getElementById("btn-jy-open-drama-enc");
            if (btnEnc) {
              btnEnc.onclick = () => {
                closeJianyingModal();
                openFolderDialog();
              };
            }
          }
          return;
        }
      } else if (Array.isArray(preflight.missingAudioPaths) && preflight.missingAudioPaths.length > 0 && jyResultBoxEl) {
        const audioList = preflight.missingAudioPaths
          .map((p) => `<li><code>${escHtml(p)}</code></li>`)
          .join("");
        const audioHintDir = preflight.suggestedAudioRootHint
          ? `<div>• 建议优先授权此音频目录：<code>${escHtml(preflight.suggestedAudioRootHint)}</code></div>`
          : "";
        jyResultBoxEl.hidden = false;
        jyResultBoxEl.className = "jy-result-box warn";
        jyResultBoxEl.innerHTML =
          `<div>🎵 <b>检测到草稿引用了 ${preflight.missingAudioPaths.length} 个外部 BGM/音效文件，当前浏览器尚未授权读取这些音频目录</b></div>` +
          audioHintDir +
          `<ul style="margin:3px 0 6px 18px;padding:0;font-size:11.5px">${audioList}</ul>` +
          `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">` +
          (supportsBrowserDirExport()
            ? `<button type="button" id="btn-jy-auth-audio-dir" class="primary">📂 授权 BGM/音效目录并完整混音导出</button>`
            : "") +
          `<a class="jy-helper-dl-btn" href="./downloads/jyedit-bridge-helper.zip" download="jyedit-bridge-helper.zip">⬇️ 下载剪映助手（原汁原味导出）</a>` +
          `<button type="button" id="btn-jy-continue-skip-audio">▶️ 忽略缺失音效继续导出</button>` +
          `</div>`;
        revealJyResultBox();
        const btnAuthAudio = document.getElementById("btn-jy-auth-audio-dir");
        if (btnAuthAudio) {
          btnAuthAudio.onclick = async () => {
            try {
              const audioHandle = await window.showDirectoryPicker({ mode: "read" });
              if (!audioHandle) return;
              const audioIdx = await indexDirectoryMediaFiles(audioHandle, { maxDepth: 6, maxFiles: 8000 });
              const mergedExt = mergeMediaIndexes(preflight.extIndex || browserRenderMediaIndex, audioIdx);
              browserRenderMediaIndex = mergedExt;
              if (!browserRenderMediaDirHandle) {
                browserRenderMediaDirHandle = audioHandle;
                await saveExternalMediaDirHandle(audioHandle);
                syncRenderMediaDirRowVisibility();
              }
              const label = `已补充索引「${audioHandle.name}」内 ${audioIdx.audioCount || audioIdx.fileCount} 个音频素材`;
              showOsd(`🎵 ${label}`);
              await launchRenderWithOutputPicker(mergedExt, preflight.projIndex, {
                allowReuse: true,
                fromSingleClick: false,
                readyLabel: label
              });
            } catch (e) {
              if (e && e.name === "AbortError") return;
              showOsd(`⚠️ ${(e && e.message) || e}`);
            }
          };
        }
        const btnSkipAudio = document.getElementById("btn-jy-continue-skip-audio");
        if (btnSkipAudio) {
          btnSkipAudio.onclick = async () => {
            jyResultBoxEl.hidden = true;
            await launchRenderWithOutputPicker(preflight.extIndex, preflight.projIndex, {
              allowReuse: true,
              fromSingleClick: true,
              readyLabel: "已确认跳过缺失外部音频，准备导出"
            });
          };
        }
        return;
      } else if (jyResultBoxEl) {
        jyResultBoxEl.hidden = true;
      }

      await launchRenderWithOutputPicker(preflight && preflight.extIndex, preflight && preflight.projIndex, {
        allowReuse: true,
        fromSingleClick: true,
        readyLabel: "草稿素材检查通过"
      });
      return;
    }

    const curOutDir = jyRenderOutputDirEl ? jyRenderOutputDirEl.value.trim() : "";
    const chosenOutDir = await openExportDirPrompt({
      title: "📤 选择批量导出成片路径",
      summary: `即将把《${projName}》的 ${chosenTls.length} 条时间线扁平直出到以下目录：`,
      defaultDir: curOutDir || defaultDesktopOutputDir(projName),
      presets: buildExportDirPresets(projName, curOutDir)
    });
    if (!chosenOutDir) return;
    if (jyRenderOutputDirEl) jyRenderOutputDirEl.value = chosenOutDir;
    persistBatchRenderSettings();
    const outDir = chosenOutDir;
    btnJyRunExport.disabled = true;
    jyResultBoxEl.hidden = false;
    jyResultBoxEl.className = "jy-result-box";
    jyResultBoxEl.textContent = `⏳ 正在提交 ${chosenTls.length} 条时间线的批量导出队列...`;
    try {
      const res = await startBatchExportJob({
        projectName: projName,
        outputDir: outDir,
        timelines: chosenTls.map((t) => ({ id: t.id, name: t.name, index: t.index })),
        namingTemplate: (jyRenderNamingEl && jyRenderNamingEl.value.trim()) || "{name}",
        subtitleMode: jyRenderSubModeEl ? jyRenderSubModeEl.value : "keep",
        appendSubtitleOffSuffix: jyRenderSubSuffixEl ? jyRenderSubSuffixEl.checked : true,
        restoreSubtitlesAfterExport: jyRenderSubRestoreEl ? jyRenderSubRestoreEl.checked : true,
        flattenCleanup: jyRenderFlattenEl ? jyRenderFlattenEl.checked : true,
        qcEnabled: jyRenderQcEl ? jyRenderQcEl.checked : true,
        skipExisting: jyRenderSkipEl ? jyRenderSkipEl.checked : true,
        keepAwake: jyRenderAwakeEl ? jyRenderAwakeEl.checked : true,
        dryRun: jyRenderDryRunEl ? jyRenderDryRunEl.checked : false,
        exportParams: {
          resolution: jyRenderResEl ? jyRenderResEl.value : "keep",
          fps: jyRenderFpsEl ? jyRenderFpsEl.value : "keep",
          codec: jyRenderCodecEl ? jyRenderCodecEl.value : "keep",
          bitrate: jyRenderBitrateEl ? jyRenderBitrateEl.value : "keep",
          format: jyRenderFmtEl ? jyRenderFmtEl.value : "keep"
        }
      });
      if (res && res.job) {
        jyRenderActiveJob = res.job;
        syncBatchRenderControlsFromJob(res.job);
        renderBatchExportList();
        startBatchRenderPolling();
      }
      jyResultBoxEl.className = "jy-result-box ok";
      jyResultBoxEl.innerHTML =
        `<div>📤 <b>已启动批量导出任务</b>：<code>${escHtml(res.jobId || "")}</code>（共 ${chosenTls.length} 条时间线）</div>` +
        `<div>• 目标目录：<code>${escHtml(outDir)}</code>（过程中请勿最小化剪映窗口或移动鼠标）</div>`;
    } catch (err) {
      const msg = String((err && err.message) || err || "");
      jyResultBoxEl.className = "jy-result-box err";
      if (msg.includes("屏幕录制") || msg.includes("辅助功能")) {
        const permAction = msg.includes("屏幕录制") ? "open_screen" : "open_accessibility";
        const permLabel = msg.includes("屏幕录制") ? "📺 一键打开系统「屏幕录制」设置" : "🔑 一键打开系统「辅助功能」设置";
        jyResultBoxEl.innerHTML =
          `<div>⚠️ <b>启动批量导出失败</b>：${escHtml(msg)}</div>` +
          `<div style="margin-top:6px"><button type="button" id="btn-jy-err-open-perm">${permLabel}</button></div>`;
        const permBtn = document.getElementById("btn-jy-err-open-perm");
        if (permBtn) {
          permBtn.onclick = async () => {
            try {
              await requestBatchExportPermissions(permAction);
              showOsd("已打开系统隐私设置，请勾选 /Applications/JYBatchHelper.app");
            } catch (e2) {
              showOsd(`⚠️ ${e2.message}`);
            }
          };
        }
      } else {
        jyResultBoxEl.textContent = `⚠️ 启动批量导出失败：${msg}`;
      }
      btnJyRunExport.disabled = false;
    }
    return;
  }

  persistJyModalSettings();
  const autoRefreshFlag = jyAutoRefreshEl ? jyAutoRefreshEl.checked : true;
  let bridgeOnline = Boolean(jyHealthData && jyHealthData.online);
  let hasLocalHandle = Boolean((jyLocalDirData && jyLocalDirData.ok && jyLocalDirData.dirHandle) || (jyLocalDirData && jyLocalDirData.needsPermission && jyLocalDirData.dirHandle));

  if (!bridgeOnline && (!hasLocalHandle || autoRefreshFlag)) {
    btnJyRunExport.disabled = true;
    jyResultBoxEl.hidden = false;
    jyResultBoxEl.className = "jy-result-box";
    jyResultBoxEl.textContent = autoRefreshFlag
      ? "⏳ 正在自动连接本机剪映助手（准备自动托管剪映）..."
      : "⏳ 正在自动检测本机剪映桥接与本地目录状态...";
    const quickHealth = await refreshJianyingHealth("", { timeoutMs: 1200, skipProbe: false, preserveSelection: true });
    bridgeOnline = Boolean(quickHealth && quickHealth.online);
    hasLocalHandle = Boolean(jyLocalDirData && jyLocalDirData.ok && jyLocalDirData.dirHandle);
    btnJyRunExport.disabled = false;
  }

  const effectiveProjName = getEffectiveJyProjectName();

  if (jyExportMode === "batch") {
    const collectBatchChoices = () => {
      const out = [];
      jyBatchEpisodes.forEach((item) => {
        if (!item.selected) return;
        const ep = DATA[item.epIdx];
        const filtered = getFilteredEpisodeClips(ep);
        if (!filtered.length) return;
        const epCode = (ep && ep.ep_code) || `EP${String(item.epIdx + 1).padStart(2, "0")}`;
        const tlId = item.targetTimelineId && item.targetTimelineId !== "__append__" ? item.targetTimelineId : "";
        out.push({ ep, epCode, tlId, filtered });
      });
      return out;
    };

    if (!collectBatchChoices().length) {
      alert("请至少勾选 1 个含有效视频片段的分集再批量导出。");
      return;
    }

    if (!bridgeOnline && !hasLocalHandle) {
      const savedHandle = await getSavedLocalDirHandle().catch(() => null);
      if (!savedHandle) {
        renderJyLocalOfflineGuide(true);
        return;
      }
    }

    btnJyRunExport.disabled = true;
    jyResultBoxEl.hidden = false;
    jyResultBoxEl.className = "jy-result-box";

    try {
      let res;
      if (bridgeOnline) {
        const chosen = collectBatchChoices();
        const effAutoRefresh = Boolean(autoRefreshFlag);
        const batchJobId = `jy-batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        startJyProgressPolling(batchJobId, `⏳ 正在并行校验 ${chosen.length} 集素材时长...`);
        jyResultBoxEl.textContent = effAutoRefresh
          ? `⏳ 正在批量写入 ${chosen.length} 集到《${effectiveProjName}》（将自动安全关闭剪映 → 批量写入 → 自动重启剪映）...`
          : `⏳ 正在批量写入 ${chosen.length} 集到剪映工程《${effectiveProjName}》（并行 ffprobe 对齐时间轴）...`;

        res = await exportBatchViaJianyingBridge({
          jobId: batchJobId,
          dramaName: currentDramaName,
          projectName: effectiveProjName,
          subtitleMode: jySubModeEl.value,
          duplicatePolicy: jyDupPolicyEl.value,
          aspectRatio: jyAspectEl.value,
          stripTrailingPeriod: jyStripPeriodEl.checked,
          autoRefreshJianying: effAutoRefresh,
          forceRestartJianying: effAutoRefresh,
          autoAudio: Boolean(jyAutoAudioEl && jyAutoAudioEl.checked),
          mediaRoot: jyMediaRootEl.value.trim(),
          asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value,
          targetLang: targetLangSel.value || "zh-CN",
          episodes: chosen.map((c) => ({
            epCode: c.epCode,
            timelineName: c.epCode,
            targetTimelineId: c.tlId,
            clips: c.filtered.map((x) => x.payloadClip)
          }))
        });
      } else {
        const dirHandle = await resolveReadyLocalDirHandle();
        if (!dirHandle) {
          renderJyLocalOfflineGuide(true);
          return;
        }
        computeBatchTimelineAssignments();
        const chosen = collectBatchChoices();
        setJyDirectProgress(6, `⏳ 正在本地读取 ${chosen.length} 集视频时长并准备免桥接直写...`);
        jyResultBoxEl.textContent = `⏳ 正在通过浏览器直写 ${chosen.length} 集到《${effectiveProjName}》（请勿关闭页面）...`;

        const episodeEntries = [];
        for (let i = 0; i < chosen.length; i++) {
          const c = chosen[i];
          setJyDirectProgress(
            6 + Math.round((14 * (i + 1)) / Math.max(1, chosen.length)),
            `⏳ 测量 ${c.epCode} 视频物理时长 (${i + 1}/${chosen.length})...`
          );
          const clipEntries = [];
          for (const item of c.filtered) {
            const meta = await measureVideoMetadata(item.v.file, item.seg.duration || 5);
            clipEntries.push({
              file: item.v.file,
              payloadClip: item.payloadClip,
              durationSec: meta.durationSec,
              width: meta.width,
              height: meta.height
            });
          }
          episodeEntries.push({
            epCode: c.epCode,
            timelineName: c.epCode,
            targetTimelineId: c.tlId,
            clipEntries
          });
        }

        res = await exportBatchLocalDirect({
          rootHandle: dirHandle,
          payload: {
            dramaName: currentDramaName,
            projectName: effectiveProjName,
            subtitleMode: jySubModeEl.value,
            duplicatePolicy: jyDupPolicyEl.value,
            aspectRatio: jyAspectEl.value,
            stripTrailingPeriod: jyStripPeriodEl.checked,
            mediaRoot: jyMediaRootEl.value.trim(),
            asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value
          },
          episodeEntries,
          onProgress: ({ percent, message }) => {
            setJyDirectProgress(20 + Math.round((percent || 0) * 0.8), message);
          }
        });
      }

      stopJyProgressPolling(false);
      setJyDirectProgress(100, `✅ 批量写入完成：${res.succeededCount}/${res.totalEpisodes} 集`);
      jyResultBoxEl.className = "jy-result-box ok";
      const rowsHtml = (res.results || [])
        .map((r) => `<li><b>${escHtml(r.epCode)}</b>${r.mode === "updated_timeline" ? " [🔁替换]" : ""} → 页签 <code>${escHtml(r.actualTimelineName)}</code>（${r.clipCount} 镜 · ${r.durationSec}s · 外语 ${r.foreignSubCount} / 中文 ${r.zhSubCount}${(r.bgmCount || r.sfxCount) ? ` · 🎵 BGM ${r.bgmCount || 0} / SFX ${r.sfxCount || 0}` : ""}）</li>`)
        .join("");
      const audioSummaryHtml = (res.totalBgmCues || res.totalSfxCues)
        ? `<div>• 🎵 自动配乐：全批共铺设 BGM <b>${res.totalBgmCues || 0}</b> 段 · 关键音效 <b>${res.totalSfxCues || 0}</b> 个</div>`
        : "";
      const errHtml = (res.errors || []).length
        ? `<div style="color:var(--danger);margin-top:4px">失败 ${res.failedCount} 集：${res.errors.map((e) => `${escHtml(e.epCode)}(${escHtml(e.error)})`).join("；")}</div>`
        : "";
      jyResultBoxEl.innerHTML =
        `<div>✅ <b>${res.localDirectWrite ? "免桥接批量直写完成" : "批量导入完成"}：成功 ${res.succeededCount}/${res.totalEpisodes} 集</b>（共 ${res.totalClips} 镜 · ${res.totalDurationSec}s · 工程内现共 ${res.timelineCount} 条时间线）</div>` +
        `<div>• 工程目录：<code>${escHtml(res.projectDir)}</code></div>` +
        renderJyMediaModeLine(res) +
        audioSummaryHtml +
        `<ul style="margin:4px 0 4px 18px;padding:0">${rowsHtml}</ul>` +
        errHtml +
        renderJyAutoRefreshHtml(res);
      revealJyResultBox();
      bindJyReopenButton();
      showOsd(`🎬 已批量写入 ${res.succeededCount} 集到《${res.projectName}》`);
      refreshJianyingHealth(res.projectName);
    } catch (err) {
      const msg = (err && err.message) || String(err || "未知错误");
      setJyProgressError(`⚠️ 批量写入中断：${msg}`);
      jyResultBoxEl.className = "jy-result-box err";
      jyResultBoxEl.innerHTML =
        `<div>⚠️ <b>批量写入失败</b>：${escHtml(msg)}</div>` +
        `<div style="color:var(--muted);margin-top:4px">${escHtml(formatJyExportErrorHint(msg, true))}</div>`;
      revealJyResultBox();
      refreshJianyingHealth();
    } finally {
      stopJyProgressPolling(false);
      btnJyRunExport.disabled = false;
    }
    return;
  }

  const selected = collectSelectedPayloadClips();
  if (!selected.length) {
    alert("请至少保留 1 个视频片段后再导出。");
    return;
  }

  if (!bridgeOnline && !hasLocalHandle) {
    const savedHandle = await getSavedLocalDirHandle().catch(() => null);
    if (!savedHandle) {
      renderJyLocalOfflineGuide(false);
      return;
    }
  }

  btnJyRunExport.disabled = true;
  jyResultBoxEl.hidden = false;
  jyResultBoxEl.className = "jy-result-box";

  const useExistingTl = jyProjectSelectEl && jyProjectSelectEl.value !== "__new__" && jyTimelineSelectEl && jyTimelineSelectEl.value !== "__append__";
  const targetTlId = useExistingTl ? jyTimelineSelectEl.value : "";

  try {
    let res;
    if (bridgeOnline) {
      const singleJobId = `jy-one-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      startJyProgressPolling(singleJobId, `⏳ 正在并行校验 ${selected.length} 镜素材时长...`);
      jyResultBoxEl.textContent = autoRefreshFlag
        ? "⏳ 正在连接本机剪映引擎（将自动安全关闭剪映 → 写入 → 自动重开刷新）..."
        : "⏳ 正在连接本机剪映引擎并用 ffprobe 重算各分镜时间轴...";

      const payload = {
        jobId: singleJobId,
        dramaName: currentDramaName,
        projectName: effectiveProjName,
        timelineName: jyTimelineNameEl.value.trim() || "EP01",
        targetTimelineId: targetTlId,
        subtitleMode: jySubModeEl.value,
        duplicatePolicy: jyDupPolicyEl.value,
        aspectRatio: jyAspectEl.value,
        stripTrailingPeriod: jyStripPeriodEl.checked,
        autoRefreshJianying: autoRefreshFlag,
        forceRestartJianying: autoRefreshFlag,
        autoAudio: Boolean(jyAutoAudioEl && jyAutoAudioEl.checked),
        mediaRoot: jyMediaRootEl.value.trim(),
        asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value,
        targetLang: targetLangSel.value || "zh-CN",
        clips: selected.map((x) => x.payloadClip)
      };
      res = await exportViaJianyingBridge(payload);
    } else {
      const dirHandle = await resolveReadyLocalDirHandle();
      if (!dirHandle) {
        renderJyLocalOfflineGuide(false);
        return;
      }
      setJyDirectProgress(8, `⏳ 正在本地读取 ${selected.length} 镜视频物理时长...`);
      jyResultBoxEl.textContent = `⏳ 正在免桥接直写《${effectiveProjName}》（请勿关闭页面）...`;

      const clipEntries = [];
      for (let i = 0; i < selected.length; i++) {
        const item = selected[i];
        setJyDirectProgress(8 + Math.round((12 * (i + 1)) / Math.max(1, selected.length)), `⏳ 读取物理时长 (${i + 1}/${selected.length})...`);
        const meta = await measureVideoMetadata(item.v.file, item.seg.duration || 5);
        clipEntries.push({
          file: item.v.file,
          payloadClip: item.payloadClip,
          durationSec: meta.durationSec,
          width: meta.width,
          height: meta.height
        });
      }

      res = await exportEpisodeLocalDirect({
        rootHandle: dirHandle,
        payload: {
          dramaName: currentDramaName,
          projectName: effectiveProjName,
          timelineName: jyTimelineNameEl.value.trim() || "EP01",
          targetTimelineId: targetTlId,
          subtitleMode: jySubModeEl.value,
          duplicatePolicy: jyDupPolicyEl.value,
          aspectRatio: jyAspectEl.value,
          stripTrailingPeriod: jyStripPeriodEl.checked,
          mediaRoot: jyMediaRootEl.value.trim(),
          asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value
        },
        clipEntries,
        onProgress: ({ percent, message }) => {
          setJyDirectProgress(20 + Math.round((percent || 0) * 0.8), message);
        }
      });
    }

    stopJyProgressPolling(false);
    setJyDirectProgress(100, `✅ 已写入《${res.projectName} / ${res.actualTimelineName}》`);
    jyResultBoxEl.className = "jy-result-box ok";
    const dupText = res.renamedForDuplicate
      ? `（原名「${escHtml(res.requestedTimelineName)}」已存在，已自动保留为 <b>${escHtml(res.actualTimelineName)}</b>）`
      : "";
    const modeTitle = res.mode === "created"
      ? (res.localDirectWrite ? "已免桥接新建剪映 12.0 多时间线工程" : "已新建剪映 12.0 多时间线工程")
      : (res.mode === "updated_timeline" ? `已写入选定时间线「${escHtml(res.actualTimelineName)}」` : "已成功追加新时间线");
    const singleAudioLine = (res.bgmCount || res.sfxCount)
      ? `<div>• 🎵 音频轨道：情绪 BGM <b>${res.bgmCount || 0}</b> 段 · 关键音效 <b>${res.sfxCount || 0}</b> 个</div>`
      : "";
    jyResultBoxEl.innerHTML =
      `<div>✅ <b>${modeTitle}</b></div>` +
      `<div>• 工程目录：<code>${escHtml(res.projectDir)}</code></div>` +
      renderJyMediaModeLine(res) +
      `<div>• 时间线页签：<b>${escHtml(res.actualTimelineName)}</b>${dupText}（共 ${res.timelineCount} 条时间线 · ${res.clipCount} 镜 · ${res.durationSec}s）</div>` +
      `<div>• 字幕轨道：外语主轨 <b>${res.foreignSubCount}</b> 条 · 中文参考副轨 <b>${res.zhSubCount}</b> 条</div>` +
      singleAudioLine +
      renderJyAutoRefreshHtml(res);
    revealJyResultBox();
    bindJyReopenButton();
    showOsd(`🎬 已写入剪映：${res.projectName} · ${res.actualTimelineName}`);
    refreshJianyingHealth(res.projectName);
  } catch (err) {
    const msg = (err && err.message) || String(err || "未知错误");
    setJyProgressError(`⚠️ 写入中断：${msg}`);
    jyResultBoxEl.className = "jy-result-box err";
    jyResultBoxEl.innerHTML =
      `<div>⚠️ <b>写入剪映失败</b>：${escHtml(msg)}</div>` +
      `<div style="color:var(--muted);margin-top:4px">${escHtml(formatJyExportErrorHint(msg, false))}</div>`;
    revealJyResultBox();
    refreshJianyingHealth();
  } finally {
    stopJyProgressPolling(false);
    btnJyRunExport.disabled = false;
  }
};

btnJyOfflineZip.onclick = async () => {
  const safeProjName = String(getEffectiveJyProjectName() || currentDramaName || "短剧").replace(/[\\/:*?"<>|]/g, "_");
  if (jyExportMode === "batch") {
    const chosenEps = jyBatchEpisodes
      .filter((item) => item.selected)
      .map((item) => ({ item, ep: DATA[item.epIdx], filtered: getFilteredEpisodeClips(DATA[item.epIdx]) }))
      .filter((x) => x.filtered.length > 0);
    if (!chosenEps.length) {
      alert("请至少勾选 1 个含有效视频片段的分集。");
      return;
    }
    const pick = await openExportFilePrompt({
      title: `📦 选择批量导出路径（${chosenEps.length} 集离线交接包）`,
      summary: "请选择保存 .zip 压缩包的位置，或直接选定一个文件夹展开写入全部 .srt 字幕与工程单：",
      defaultFileName: `${safeProjName}_批量${chosenEps.length}集_剪映离线交接包.zip`,
      mimeType: "application/zip",
      acceptExt: ".zip",
      allowFolderExtract: true
    });
    if (!pick) return;

    btnJyOfflineZip.disabled = true;
    jyResultBoxEl.hidden = false;
    jyResultBoxEl.className = "jy-result-box";
    jyResultBoxEl.textContent = `⏳ 正在测量 ${chosenEps.length} 集视频时长并生成导出内容...`;
    revealJyResultBox();
    try {
      const matchedProj = getMatchedJyProject();
      const details = matchedProj && Array.isArray(matchedProj.timelineDetails) ? matchedProj.timelineDetails : [];
      const episodesWithDurations = [];
      for (const { item, ep, filtered } of chosenEps) {
        const epCode = (ep && ep.ep_code) || `EP${String(item.epIdx + 1).padStart(2, "0")}`;
        const tlHit = details.find((d) => d.id === item.targetTimelineId);
        const clipsWithDuration = [];
        for (const { seg, v, payloadClip } of filtered) {
          const dur = await measureFileDurationSec(v.file, seg.duration || 5);
          clipsWithDuration.push({ ...payloadClip, durationSec: dur });
        }
        episodesWithDurations.push({
          epCode,
          timelineName: (tlHit && tlHit.name) || epCode,
          clipsWithDuration
        });
      }
      const bundle = buildOfflineBatchExportBundle({
        dramaName: currentDramaName,
        projectName: getEffectiveJyProjectName(),
        episodesWithDurations,
        subtitleMode: jySubModeEl.value,
        stripTrailingPeriod: jyStripPeriodEl.checked,
        asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value,
        targetLang: targetLangSel.value || "zh-CN"
      });
      if (pick.mode === "file_picker" && pick.fileHandle) {
        await writeBlobToFileHandle(pick.fileHandle, bundle.zipBlob);
        jyResultBoxEl.className = "jy-result-box ok";
        jyResultBoxEl.innerHTML =
          `<div>📦 <b>批量离线交接包已保存至所选路径</b>：<code>${escHtml(pick.fileName || bundle.fileName)}</code></div>` +
          `<div>• 共导出 <b>${bundle.episodeCount}</b> 集 · 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
        showOsd(`📦 已保存 ${bundle.episodeCount} 集至：${pick.fileName || bundle.fileName}`);
      } else if (pick.mode === "dir_extract" && pick.dirHandle) {
        const written = await writeEntriesToDirHandle(pick.dirHandle, bundle.files);
        jyResultBoxEl.className = "jy-result-box ok";
        jyResultBoxEl.innerHTML =
          `<div>📁 <b>已批量展开写入所选文件夹</b>：<code>${escHtml(pick.fileName || "所选目录")}</code>（共 <b>${written.length}</b> 个文件，免解压）</div>` +
          `<div>• 包含 ${bundle.episodeCount} 集 · 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
        showOsd(`📁 已写入 ${written.length} 个文件至「${pick.fileName}」`);
      } else {
        const dlName = pick.fileName || bundle.fileName;
        triggerClassicBlobDownload(bundle.zipBlob, dlName);
        jyResultBoxEl.className = "jy-result-box ok";
        jyResultBoxEl.innerHTML =
          `<div>📦 <b>批量离线交接包已下载至默认下载目录</b>：<code>${escHtml(dlName)}</code></div>` +
          `<div>• 共打包 <b>${bundle.episodeCount}</b> 集 · 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
        showOsd(`📦 已导出 ${bundle.episodeCount} 集离线交接包`);
      }
      revealJyResultBox();
    } catch (err) {
      jyResultBoxEl.className = "jy-result-box err";
      jyResultBoxEl.textContent = `⚠️ 生成批量离线包失败：${err.message}`;
      revealJyResultBox();
    } finally {
      btnJyOfflineZip.disabled = false;
    }
    return;
  }

  const selected = collectSelectedPayloadClips();
  if (!selected.length) {
    alert("请至少保留 1 个视频片段后再导出。");
    return;
  }
  const matchedProj = getMatchedJyProject();
  const selTlId = jyTimelineSelectEl ? jyTimelineSelectEl.value : "__append__";
  const selTl = matchedProj && selTlId !== "__append__"
    ? (matchedProj.timelineDetails || []).find((d) => d.id === selTlId)
    : null;
  const tlName = (selTl && selTl.name) || jyTimelineNameEl.value.trim() || "EP01";
  const safeTlPrefix = String(tlName).replace(/[\\/:*?"<>|]/g, "_");
  const pick = await openExportFilePrompt({
    title: `📦 选择单集导出路径（${tlName} 离线交接包）`,
    summary: "请选择保存 .zip 压缩包的位置，或直接选定文件夹写入 .srt 与时间线工程单：",
    defaultFileName: `${safeProjName}_${safeTlPrefix}_剪映离线交接包.zip`,
    mimeType: "application/zip",
    acceptExt: ".zip",
    allowFolderExtract: true
  });
  if (!pick) return;

  btnJyOfflineZip.disabled = true;
  jyResultBoxEl.hidden = false;
  jyResultBoxEl.className = "jy-result-box";
  jyResultBoxEl.textContent = "⏳ 正在本地读取各镜头精确时长并重算双语时间轴偏移...";
  revealJyResultBox();

  try {
    const clipsWithDuration = [];
    for (const { seg, v, payloadClip } of selected) {
      const dur = await measureFileDurationSec(v.file, seg.duration || 5);
      clipsWithDuration.push({ ...payloadClip, durationSec: dur });
    }
    const bundle = buildOfflineExportBundle({
      dramaName: currentDramaName,
      projectName: getEffectiveJyProjectName(),
      timelineName: tlName,
      clipsWithDuration,
      subtitleMode: jySubModeEl.value,
      stripTrailingPeriod: jyStripPeriodEl.checked,
      asrLang: asrLangSel.value === "auto" ? "es" : asrLangSel.value,
      targetLang: targetLangSel.value || "zh-CN"
    });

    if (pick.mode === "file_picker" && pick.fileHandle) {
      await writeBlobToFileHandle(pick.fileHandle, bundle.zipBlob);
      jyResultBoxEl.className = "jy-result-box ok";
      jyResultBoxEl.innerHTML =
        `<div>📦 <b>离线交接包已保存至所选路径</b>：<code>${escHtml(pick.fileName || bundle.fileName)}</code></div>` +
        `<div>• 内含文件：${bundle.fileNames.map((n) => `<code>${escHtml(n)}</code>`).join(" · ")}</div>` +
        `<div>• 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
      showOsd(`📦 已保存至：${pick.fileName || bundle.fileName}`);
    } else if (pick.mode === "dir_extract" && pick.dirHandle) {
      const written = await writeEntriesToDirHandle(pick.dirHandle, bundle.files);
      jyResultBoxEl.className = "jy-result-box ok";
      jyResultBoxEl.innerHTML =
        `<div>📁 <b>已直接写入所选文件夹</b>：<code>${escHtml(pick.fileName || "所选目录")}</code>（免解压）</div>` +
        `<div>• 已写出文件：${written.map((n) => `<code>${escHtml(n)}</code>`).join(" · ")}</div>` +
        `<div>• 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
      showOsd(`📁 已写入 ${written.length} 个文件至「${pick.fileName}」`);
    } else {
      const dlName = pick.fileName || bundle.fileName;
      triggerClassicBlobDownload(bundle.zipBlob, dlName);
      jyResultBoxEl.className = "jy-result-box ok";
      jyResultBoxEl.innerHTML =
        `<div>📦 <b>离线交接包已下载至默认下载目录</b>：<code>${escHtml(dlName)}</code></div>` +
        `<div>• 内含文件：${bundle.fileNames.map((n) => `<code>${escHtml(n)}</code>`).join(" · ")}</div>` +
        `<div>• 总时长 <b>${bundle.durationSec}s</b>（外语字幕 ${bundle.foreignCount} 条 · 中文字幕 ${bundle.zhCount} 条）</div>`;
      showOsd(`📦 已导出离线交接包 (${bundle.durationSec}s)`);
    }
    revealJyResultBox();
  } catch (err) {
    jyResultBoxEl.className = "jy-result-box err";
    jyResultBoxEl.textContent = `⚠️ 生成离线包失败：${err.message}`;
    revealJyResultBox();
  } finally {
    btnJyOfflineZip.disabled = false;
  }
};

restoreLocalJianyingDraftDir({ requestPermission: false }).then((localRes) => {
  if (localRes) {
    jyLocalDirData = localRes;
    if (localRes.ok && !(jyHealthData && jyHealthData.online)) {
      refreshJianyingHealth("", {
        background: true,
        preserveSelection: true,
        skipProbe: !shouldAutoProbeLocalBridge()
      });
    }
  }
}).catch(() => {});

getSavedExternalMediaDirHandle().then((h) => {
  if (h) {
    browserRenderMediaDirHandle = h;
    syncRenderMediaDirRowVisibility();
  }
}).catch(() => {});

applyOsShortcutBadges();
startBridgeAutoMonitor();

updateStats();
loadCurrent();

async function bootLibraryRestore() {
  await refreshLibraryUI();
  if (!libraryItems.length) return;
  const activeId = getActiveDramaId();
  const target = libraryItems.find((d) => d.id === activeId) || libraryItems[0];
  if (!target) return;
  const perm = await checkDramaPermission(target);
  if (perm === "granted") {
    const ok = await switchToDramaById(target.id, { userGesture: false });
    if (ok) showOsd(`📚 已自动恢复上次剧集：《${target.name}》`);
  } else {
    renderEmptyResumeBox();
  }
}

bootLibraryRestore();
