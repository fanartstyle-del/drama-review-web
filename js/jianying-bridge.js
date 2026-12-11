// Client for local Jianying 12.0 bridge (same-origin proxy + 127.0.0.1/localhost:18765 auto-probe)
// + browser direct draft-folder reader (File System Access API) + offline .zip fallback.

export const JY_BRIDGE_URL = "http://127.0.0.1:18765";
export const JY_BRIDGE_START_CMD = "uv run jyedit bridge";
export const JY_BRIDGE_START_CMD_WIN = "uv run jyedit bridge";

export function getClientOs() {
  try {
    const ua = String((navigator && (navigator.userAgent || navigator.platform)) || "").toLowerCase();
    if (/iphone|ipad|ipod|android|mobile/.test(ua)) return "mobile";
    if (/win/.test(ua)) return "windows";
    if (/mac/.test(ua)) return "macos";
    if (/linux|x11/.test(ua)) return "linux";
  } catch (_e) {}
  return "other";
}

export function isWindowsClient() {
  return getClientOs() === "windows";
}

export function getDefaultBridgeStartCmd(healthData = null) {
  if (healthData && healthData.bridgeStartCmd) return String(healthData.bridgeStartCmd);
  const plat = healthData && healthData.platform ? String(healthData.platform) : (isWindowsClient() ? "windows" : "macos");
  return plat === "windows" ? JY_BRIDGE_START_CMD_WIN : JY_BRIDGE_START_CMD;
}

export function shouldAutoProbeLocalBridge() {
  if (isLocalHttpOrigin()) return true;
  if (loadCustomBridgeUrl()) return true;
  return wasBridgeSeenBefore();
}
const JY_SEEN_KEY = "drama_web_jy_bridge_seen";
const JY_SETTINGS_PREFIX = "drama_web_jy_cfg_v1::";
const JY_BATCH_RENDER_PREFIX = "drama_web_jy_batch_render_v1::";
const JY_CUSTOM_BRIDGE_URL_KEY = "drama_web_jy_bridge_url_v1";
const JY_CUSTOM_DRAFT_ROOT_KEY = "drama_web_jy_draft_root_v1";

const JY_LOCAL_DIR_DB = "drama_review_jy_local_handle_v1";
const JY_LOCAL_DIR_STORE = "handles";
const JY_LOCAL_DIR_KEY = "draftRootDir";

let activeBridgeBase = "";

export function loadCustomBridgeUrl() {
  try {
    return String(localStorage.getItem(JY_CUSTOM_BRIDGE_URL_KEY) || "").trim().replace(/\/+$/, "");
  } catch (_e) {
    return "";
  }
}

export function saveCustomBridgeUrl(url) {
  try {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (clean) localStorage.setItem(JY_CUSTOM_BRIDGE_URL_KEY, clean);
    else localStorage.removeItem(JY_CUSTOM_BRIDGE_URL_KEY);
    activeBridgeBase = "";
  } catch (_e) {}
}

export function loadCustomDraftRoot() {
  try {
    return String(localStorage.getItem(JY_CUSTOM_DRAFT_ROOT_KEY) || "").trim();
  } catch (_e) {
    return "";
  }
}

export function saveCustomDraftRoot(pathStr) {
  try {
    const clean = String(pathStr || "").trim();
    if (clean) localStorage.setItem(JY_CUSTOM_DRAFT_ROOT_KEY, clean);
    else localStorage.removeItem(JY_CUSTOM_DRAFT_ROOT_KEY);
  } catch (_e) {}
}

export function getActiveBridgeBase() {
  return activeBridgeBase || loadCustomBridgeUrl() || JY_BRIDGE_URL;
}

function isLocalHttpOrigin() {
  try {
    const proto = String(location && location.protocol || "");
    const host = String(location && location.hostname || "").toLowerCase();
    return proto === "http:" && (host === "127.0.0.1" || host === "localhost");
  } catch (_e) {
    return false;
  }
}

function buildBridgeCandidates() {
  const out = [];
  const add = (val) => {
    const clean = String(val || "").replace(/\/+$/, "");
    if (val === "/api/jy-bridge") {
      if (!out.includes("/api/jy-bridge")) out.push("/api/jy-bridge");
      return;
    }
    if (clean && !out.includes(clean)) out.push(clean);
  };
  const custom = loadCustomBridgeUrl();
  if (custom) add(custom);
  if (isLocalHttpOrigin()) add("/api/jy-bridge");
  if (activeBridgeBase) add(activeBridgeBase);
  add("http://127.0.0.1:18765");
  add("http://localhost:18765");
  return out;
}

async function rawBridgeFetch(base, path, init = {}) {
  const url = `${base}${path}`;
  const isCrossOriginLocal = base.startsWith("http://127.0.0.1") || base.startsWith("http://localhost");
  const isHttpsPage = typeof location !== "undefined" && location.protocol === "https:";
  const baseInit = {
    mode: base.startsWith("/") ? "same-origin" : "cors",
    cache: "no-store",
    ...init
  };

  if (isHttpsPage && isCrossOriginLocal) {
    try {
      return await fetch(url, { ...baseInit, targetAddressSpace: "local" });
    } catch (err) {
      if (err && err.name === "AbortError") throw err;
      // Browser may not support targetAddressSpace yet, or failed to connect; fallback once to plain fetch.
      try {
        return await fetch(url, baseInit);
      } catch (err2) {
        throw err2 || err;
      }
    }
  }
  return await fetch(url, baseInit);
}

async function bridgeFetch(path, init = {}, { baseOverride = "" } = {}) {
  const base = baseOverride || getActiveBridgeBase();
  return await rawBridgeFetch(base, path, init);
}

async function diagnoseBridgeFailure(lastError = "") {
  const isHttpsPage = typeof location !== "undefined" && location.protocol === "https:";
  const customUrl = loadCustomBridgeUrl();
  if (customUrl) {
    return {
      reasonCode: "custom_url_unreachable",
      diagnosticHint: `自定义桥接地址（${customUrl}）无法连接：${lastError || "请确认端口正确且服务已启动，或清空恢复自动探测"}。`
    };
  }
  if (isHttpsPage) {
    let permState = "";
    try {
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        const res = await navigator.permissions.query({ name: "local-network-access" });
        permState = res && res.state ? String(res.state) : "";
      }
    } catch (_e) {}

    if (permState === "denied") {
      return {
        reasonCode: "pna_blocked",
        diagnosticHint:
          "当前 HTTPS 网页无法访问本机桥接：您可直接用「⚡ 浏览器本地批量导出成片」（免安装，全系统可用）；若需连本机剪映，请点击地址栏左侧「🔒 网站设置 → 允许访问本地网络」或点「📂 选本地草稿目录」。"
      };
    }
    return {
      reasonCode: "https_blocked_or_offline",
      diagnosticHint:
        "当前使用纯浏览器本地模式（全平台免安装可用，支持整剧实时听译、批量合成导出成片与草稿工程直连）；如需驱动本机剪映自动开关窗口，可启动本机桥接后点右上角「🔄 检测桥接」。"
    };
  }
  return {
    reasonCode: "offline",
    diagnosticHint:
      "当前使用纯浏览器本地模式（无需安装任何插件即可听译并批量合成导出成片）；如需在本机自动重开剪映 12.0，可点右侧「📂 选本地草稿目录」直连草稿，或启动本机桥接。"
  };
}

export function markBridgeSeen(seen) {
  try {
    if (seen) localStorage.setItem(JY_SEEN_KEY, "1");
    else localStorage.removeItem(JY_SEEN_KEY);
  } catch (_e) {}
}

export function wasBridgeSeenBefore() {
  try {
    return localStorage.getItem(JY_SEEN_KEY) === "1";
  } catch (_e) {
    return false;
  }
}

export function loadJianyingSettings(dramaName) {
  const key = `${JY_SETTINGS_PREFIX}${encodeURIComponent(String(dramaName || "__default__"))}`;
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    if (raw && typeof raw === "object") return raw;
  } catch (_e) {}
  return {};
}

export function saveJianyingSettings(dramaName, cfg) {
  const key = `${JY_SETTINGS_PREFIX}${encodeURIComponent(String(dramaName || "__default__"))}`;
  try {
    localStorage.setItem(key, JSON.stringify(cfg || {}));
  } catch (_e) {}
}

export async function checkJianyingBridge({ timeoutMs = 4500, draftRoot = "" } = {}) {
  const effDraftRoot = String(draftRoot || loadCustomDraftRoot() || "").trim();
  const qs = effDraftRoot ? `?draftRoot=${encodeURIComponent(effDraftRoot)}` : "";
  const candidates = buildBridgeCandidates();
  let lastError = "";

  // If user configured a custom URL, fail cleanly against only that URL so wrong URLs surface explicitly
  const customUrl = loadCustomBridgeUrl();
  const probeList = customUrl ? [customUrl] : candidates;

  for (let i = 0; i < probeList.length; i++) {
    const base = probeList[i];
    const perTimeout = i === 0 ? Math.min(timeoutMs, 2500) : Math.min(timeoutMs, 1800);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), perTimeout);
    try {
      const resp = await rawBridgeFetch(base, `/health${qs}`, {
        method: "GET",
        signal: ctrl.signal
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data && data.ok) {
        activeBridgeBase = base;
        markBridgeSeen(true);
        return {
          online: true,
          bridgeBase: base,
          viaProxy: base === "/api/jy-bridge",
          ...data
        };
      }
      lastError = (data && data.error) || `HTTP ${resp.status}`;
    } catch (err) {
      lastError = err && err.name === "AbortError"
        ? "连接超时"
        : String((err && err.message) || err || "未启动本地桥接服务");
    } finally {
      clearTimeout(timer);
    }
  }

  activeBridgeBase = "";
  const diag = await diagnoseBridgeFailure(lastError);
  return {
    online: false,
    error: lastError || "未启动本地桥接服务",
    reasonCode: diag.reasonCode,
    diagnosticHint: diag.diagnosticHint
  };
}

function attachDraftRootToPayload(payload) {
  const out = { ...(payload || {}) };
  if (!out.draftRoot) {
    const customRoot = loadCustomDraftRoot();
    if (customRoot) out.draftRoot = customRoot;
  }
  return out;
}

export async function exportViaJianyingBridge(payload) {
  const resp = await bridgeFetch(`/api/export-to-jianying`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(attachDraftRootToPayload(payload))
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `桥接服务返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function exportBatchViaJianyingBridge(payload) {
  const resp = await bridgeFetch(`/api/export-batch-to-jianying`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(attachDraftRootToPayload(payload))
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `批量导出返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function reopenJianyingViaBridge({ restart = false, target = "jianying" } = {}) {
  const resp = await bridgeFetch(`/api/jianying/reopen`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ restart: Boolean(restart), target })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `重开剪映返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function getExportProgress(jobId) {
  if (!jobId) return null;
  try {
    const resp = await bridgeFetch(`/api/export-progress?jobId=${encodeURIComponent(jobId)}`, {
      method: "GET"
    });
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch (_e) {
    return null;
  }
}

export async function listJianyingBackups(projectName, draftRoot = "") {
  const effRoot = String(draftRoot || loadCustomDraftRoot() || "").trim();
  const qs = new URLSearchParams({ projectName: String(projectName || "") });
  if (effRoot) qs.set("draftRoot", effRoot);
  const resp = await bridgeFetch(`/api/backups?${qs.toString()}`, {
    method: "GET"
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `读取备份列表返回 HTTP ${resp.status}`);
  }
  return data;
}

export async function restoreJianyingBackup(payload) {
  const resp = await bridgeFetch(`/api/restore-backup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(attachDraftRootToPayload(payload))
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `恢复备份返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function transcribeViaLocalBridge(payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const resp = await bridgeFetch(`/api/transcribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `本机 Whisper 转写返回 HTTP ${resp.status}`);
    }
    markBridgeSeen(true);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function transcribePcmViaLocalBridge(
  float32Audio,
  { language = "auto", model = "base", fastMode = true, initialPrompt = "" } = {}
) {
  if (!float32Audio || !float32Audio.byteLength) {
    return { ok: true, engine: `faster-whisper-${model}`, model, cues: [], skippedSilence: true, elapsedMs: 0 };
  }
  const qs = new URLSearchParams();
  if (language && language !== "auto") qs.set("language", String(language));
  qs.set("model", String(model || "base"));
  qs.set("fastMode", fastMode ? "1" : "0");
  if (initialPrompt) qs.set("initialPrompt", String(initialPrompt).slice(0, 220));

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const resp = await bridgeFetch(`/api/transcribe-pcm?${qs.toString()}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(float32Audio.buffer, float32Audio.byteOffset, float32Audio.byteLength),
      signal: ctrl.signal
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `本机 PCM 转写返回 HTTP ${resp.status}`);
    }
    markBridgeSeen(true);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function loadBatchRenderSettings(projectName) {
  const key = `${JY_BATCH_RENDER_PREFIX}${encodeURIComponent(String(projectName || "__default__"))}`;
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    if (raw && typeof raw === "object") return raw;
  } catch (_e) {}
  return {};
}

export function saveBatchRenderSettings(projectName, cfg) {
  const key = `${JY_BATCH_RENDER_PREFIX}${encodeURIComponent(String(projectName || "__default__"))}`;
  try {
    localStorage.setItem(key, JSON.stringify(cfg || {}));
  } catch (_e) {}
}

export async function getBatchExportStatus() {
  const resp = await bridgeFetch(`/api/batch-export/status`, {
    method: "GET"
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `读取批量导出状态返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function getBatchExportTimelines(params = {}) {
  const qs = new URLSearchParams();
  const merged = attachDraftRootToPayload(params);
  Object.entries(merged).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== "") qs.set(k, String(v));
  });
  const resp = await bridgeFetch(`/api/batch-export/timelines?${qs.toString()}`, {
    method: "GET"
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `读取工程时间线失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function requestBatchExportPermissions(action = "check") {
  const resp = await bridgeFetch(`/api/batch-export/permissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `权限操作失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function probeBatchExportUi() {
  const resp = await bridgeFetch(`/api/batch-export/probe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `探测剪映界面失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function captureSubtitleCalibrationSnapshot() {
  const resp = await bridgeFetch(`/api/batch-export/subtitle-calibration/capture`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `截取剪映界面失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function saveSubtitleCalibration(points) {
  const resp = await bridgeFetch(`/api/batch-export/subtitle-calibration`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ points: Array.isArray(points) ? points : [] })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `保存字幕眼睛校准点失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function testSubtitleCalibration(points = null) {
  const body = points !== null ? { points } : {};
  const resp = await bridgeFetch(`/api/batch-export/subtitle-calibration/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `试切字幕眼睛图标失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function pickDirectoryViaBridge({ title = "选择导出目录", initialDir = "" } = {}) {
  const resp = await bridgeFetch(`/api/pick-directory`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, initialDir })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `打开系统文件夹选择框失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function startBatchExportJob(payload) {
  const resp = await bridgeFetch(`/api/batch-export/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(attachDraftRootToPayload(payload))
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `启动批量导出失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function controlBatchExportJob(action) {
  const resp = await bridgeFetch(`/api/batch-export/control`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `控制批量导出失败 HTTP ${resp.status}`);
  }
  return data;
}

// ===== Pure-browser Local Draft Directory Reader (No Python bridge needed for detection) =====

export function supportsLocalDirPicker() {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

function openLocalHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(JY_LOCAL_DIR_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(JY_LOCAL_DIR_STORE)) {
        db.createObjectStore(JY_LOCAL_DIR_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveLocalDirHandle(handle) {
  try {
    const db = await openLocalHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(JY_LOCAL_DIR_STORE, "readwrite");
      tx.objectStore(JY_LOCAL_DIR_STORE).put(handle, JY_LOCAL_DIR_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (_e) {}
}

async function loadLocalDirHandle() {
  try {
    const db = await openLocalHandleDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(JY_LOCAL_DIR_STORE, "readonly");
      const req = tx.objectStore(JY_LOCAL_DIR_STORE).get(JY_LOCAL_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_e) {
    return null;
  }
}

export async function getSavedLocalDirHandle() {
  return await loadLocalDirHandle();
}

export async function clearLocalJianyingDraftDir() {
  try {
    const db = await openLocalHandleDb();
    await new Promise((resolve) => {
      const tx = db.transaction(JY_LOCAL_DIR_STORE, "readwrite");
      tx.objectStore(JY_LOCAL_DIR_STORE).delete(JY_LOCAL_DIR_KEY);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  } catch (_e) {}
}

async function readOptionalFileHandle(dirHandle, name) {
  try {
    return await dirHandle.getFileHandle(name);
  } catch (_e) {
    return null;
  }
}

async function readOptionalDirHandle(dirHandle, name) {
  try {
    return await dirHandle.getDirectoryHandle(name);
  } catch (_e) {
    return null;
  }
}

async function parseSingleLocalProjectDir(projectHandle) {
  const lockedHandle = await readOptionalFileHandle(projectHandle, ".locked");
  const timelinesDir = await readOptionalDirHandle(projectHandle, "Timelines");
  let timelineDetails = [];

  if (timelinesDir) {
    const projJsonHandle = await readOptionalFileHandle(timelinesDir, "project.json");
    if (projJsonHandle) {
      try {
        const text = await (await projJsonHandle.getFile()).text();
        const data = JSON.parse(text);
        const mainId = String(data.main_timeline_id || "");
        const list = Array.isArray(data.timelines) ? data.timelines : [];
        for (const t of list) {
          if (t && t.is_marked_delete) continue;
          const tid = String((t && t.id) || "");
          const tname = String((t && t.name) || "").trim();
          if (!tid || !tname) continue;
          let sizeBytes = 0;
          const tlSub = await readOptionalDirHandle(timelinesDir, tid);
          if (tlSub) {
            for (const fn of ["draft_info.json", "draft_content.json"]) {
              const tlDraft = await readOptionalFileHandle(tlSub, fn);
              if (tlDraft) {
                try {
                  const sz = (await tlDraft.getFile()).size || 0;
                  if (sz > sizeBytes) sizeBytes = sz;
                } catch (_e) {}
              }
            }
          }
          timelineDetails.push({
            id: tid,
            name: tname,
            sizeBytes,
            likelyEmpty: sizeBytes <= 8192,
            isMain: tid === mainId
          });
        }
      } catch (_e) {}
    }
  }

  if (!timelineDetails.length) {
    const rootDraft = (await readOptionalFileHandle(projectHandle, "draft_info.json"))
      || (await readOptionalFileHandle(projectHandle, "draft_content.json"));
    if (!rootDraft) return null;
    let sizeBytes = 0;
    let tid = "root";
    let name = "时间线01";
    try {
      const f = await rootDraft.getFile();
      sizeBytes = f.size || 0;
      const altDraft = await readOptionalFileHandle(projectHandle, "draft_content.json");
      if (altDraft && altDraft.name !== rootDraft.name) {
        const af = await altDraft.getFile().catch(() => null);
        if (af && af.size > sizeBytes) sizeBytes = af.size;
      }
      if (sizeBytes > 0 && sizeBytes < 8 * 1024 * 1024) {
        const head = await f.slice(0, 4096).text();
        if (head.trimStart().startsWith("{")) {
          const parsed = JSON.parse(await f.text());
          tid = String(parsed.id || "root");
          name = String(parsed.name || "").trim() || "时间线01";
        }
      }
    } catch (_e) {}
    timelineDetails = [{
      id: tid,
      name,
      sizeBytes,
      likelyEmpty: sizeBytes <= 8192,
      isMain: true
    }];
  }

  return {
    name: projectHandle.name,
    path: projectHandle.name,
    localDirect: true,
    locked: Boolean(lockedHandle),
    timelines: timelineDetails.map((d) => d.name),
    timelineDetails
  };
}

export async function scanLocalJianyingDraftDir(dirHandle) {
  if (!dirHandle) return { ok: false, existingProjects: [] };
  const projects = [];
  const asSingle = await parseSingleLocalProjectDir(dirHandle);
  if (asSingle) {
    projects.push(asSingle);
  } else {
    for await (const [name, entry] of dirHandle.entries()) {
      if (!entry || entry.kind !== "directory" || name.startsWith(".")) continue;
      const proj = await parseSingleLocalProjectDir(entry);
      if (proj) projects.push(proj);
    }
    projects.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }
  let writable = false;
  try {
    if (typeof dirHandle.queryPermission === "function") {
      writable = (await dirHandle.queryPermission({ mode: "readwrite" })) === "granted";
    }
  } catch (_e) {}
  return {
    ok: true,
    localDirect: true,
    writable,
    dirName: dirHandle.name,
    dirHandle,
    existingProjects: projects
  };
}

export async function pickLocalJianyingDraftDir({ mode = "readwrite" } = {}) {
  if (!supportsLocalDirPicker()) {
    throw new Error("当前浏览器不支持直接读取本地目录（请使用最新版 Chrome / Edge）");
  }
  let handle;
  try {
    handle = await window.showDirectoryPicker({ id: "jy-draft-root", mode });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    handle = await window.showDirectoryPicker({ id: "jy-draft-root", mode: "read" });
  }
  await saveLocalDirHandle(handle);
  return await scanLocalJianyingDraftDir(handle);
}

export async function restoreLocalJianyingDraftDir({ requestPermission = false } = {}) {
  const handle = await loadLocalDirHandle();
  if (!handle) return null;
  try {
    let state = typeof handle.queryPermission === "function"
      ? await handle.queryPermission({ mode: "read" })
      : "granted";
    if (state !== "granted" && requestPermission && typeof handle.requestPermission === "function") {
      state = await handle.requestPermission({ mode: "read" });
    }
    if (state !== "granted") {
      return { ok: false, needsPermission: true, dirName: handle.name, dirHandle: handle, existingProjects: [] };
    }
    return await scanLocalJianyingDraftDir(handle);
  } catch (_e) {
    return null;
  }
}

export async function measureVideoMetadata(file, fallbackSec = 0) {
  const fb = Math.max(0.5, Number(fallbackSec || 5));
  if (!file) return { durationSec: fb, width: 1080, height: 1920 };
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let done = false;
    const finish = (durVal, wVal, hVal) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve({
        durationSec: Number.isFinite(durVal) && durVal > 0 ? Number(durVal.toFixed(3)) : fb,
        width: Number.isFinite(wVal) && wVal > 0 ? wVal : 1080,
        height: Number.isFinite(hVal) && hVal > 0 ? hVal : 1920
      });
    };
    const timer = setTimeout(() => finish(fb, 0, 0), 2500);
    v.preload = "metadata";
    v.onloadedmetadata = () => finish(v.duration, v.videoWidth, v.videoHeight);
    v.onerror = () => finish(fb, 0, 0);
    v.src = url;
  });
}

export async function measureFileDurationSec(file, fallbackSec = 0) {
  const meta = await measureVideoMetadata(file, fallbackSec);
  return meta.durationSec;
}

export function stripTrailingPeriodForExport(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s || s.endsWith("...") || s.endsWith("..") || s.endsWith("…")) return s;
  if (s.endsWith(".") || s.endsWith("。")) return s.slice(0, -1).trimEnd();
  return s;
}

function fmtSrtTimeSec(sec) {
  const totalMs = Math.max(0, Math.round(sec * 1000));
  const ms = totalMs % 1000;
  const s = Math.floor(totalMs / 1000) % 60;
  const m = Math.floor(totalMs / 60000) % 60;
  const h = Math.floor(totalMs / 3600000);
  const p2 = (n) => String(n).padStart(2, "0");
  const p3 = (n) => String(n).padStart(3, "0");
  return `${p2(h)}:${p2(m)}:${p2(s)},${p3(ms)}`;
}

function clampTrackAndFormatSrt(rows) {
  const sorted = rows.slice().sort((a, b) => a.startSec - b.startSec);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i].endSec > sorted[i + 1].startSec) {
      sorted[i].endSec = Math.max(sorted[i].startSec + 0.15, sorted[i + 1].startSec - 0.02);
    }
  }
  return sorted
    .map((r, idx) => `${idx + 1}\n${fmtSrtTimeSec(r.startSec)} --> ${fmtSrtTimeSec(r.endSec)}\n${r.text}\n`)
    .join("\n");
}

// Pure-browser CRC32 + STORE-mode ZIP builder (zero dependencies).
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function createZipBlob(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  entries.forEach(({ name, content }) => {
    const nameBytes = enc.encode(name);
    const dataBytes = content instanceof Uint8Array ? content : enc.encode(String(content || ""));
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    ldv.setUint16(8, 0, true); // compression: STORE
    ldv.setUint32(14, crc, true);
    ldv.setUint32(18, dataBytes.length, true);
    ldv.setUint32(22, dataBytes.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    centralParts.push(cd);
    offset += lh.length + dataBytes.length;
  });

  const cdLen = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cdLen, true);
  edv.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: "application/zip" });
}

function computeEpisodeOfflineData({ clipsWithDuration, stripTrailingPeriod = true }) {
  let cursor = 0;
  const foreignRows = [];
  const zhRows = [];
  const cutSheetClips = [];

  (clipsWithDuration || []).forEach((clip, idx) => {
    const rawDur = Math.max(0.5, Number(clip.durationSec || 0));
    const inSec = Math.max(0, Math.min(rawDur - 0.1, Number(clip.inSec || 0)));
    const outSec = (clip.outSec != null && Number(clip.outSec) > inSec + 0.1)
      ? Math.min(rawDur, Number(clip.outSec))
      : rawDur;
    const dur = Math.max(0.1, outSec - inSec);
    const shiftedCues = [];

    (clip.cues || []).forEach((cue) => {
      let localStart = cue.startSec != null ? Number(cue.startSec) : Number(cue.startRatio || 0) * rawDur;
      let localEnd = cue.endSec != null ? Number(cue.endSec) : Number(cue.endRatio || 0) * rawDur;
      if (localEnd <= inSec + 0.05 || localStart >= outSec - 0.05) return;
      localStart = Math.max(0, localStart - inSec);
      localEnd = Math.min(dur, localEnd - inSec);
      if (localEnd <= localStart + 0.08) localEnd = Math.min(dur, localStart + 0.25);
      const tlStart = Number((cursor + localStart).toFixed(3));
      const tlEnd = Number((cursor + localEnd).toFixed(3));

      let fText = String(cue.foreignText || "").replace(/\s+/g, " ").trim();
      if (fText && stripTrailingPeriod) fText = stripTrailingPeriodForExport(fText);
      const zText = String(cue.zhText || "").replace(/\s+/g, " ").trim();

      if (fText) foreignRows.push({ startSec: tlStart, endSec: tlEnd, text: fText });
      if (zText) zhRows.push({ startSec: tlStart, endSec: tlEnd, text: zText });
      shiftedCues.push({ startSec: tlStart, endSec: tlEnd, foreignText: fText, zhText: zText });
    });

    cutSheetClips.push({
      order: idx + 1,
      segmentId: clip.segmentId,
      fileName: clip.fileName,
      relPath: clip.relPath,
      inSec: Number(inSec.toFixed(3)),
      outSec: Number(outSec.toFixed(3)),
      timelineStartSec: Number(cursor.toFixed(3)),
      durationSec: Number(dur.toFixed(3)),
      cueCount: shiftedCues.length,
      cues: shiftedCues
    });
    cursor += dur;
  });

  return {
    durationSec: Number(cursor.toFixed(3)),
    foreignSrt: clampTrackAndFormatSrt(foreignRows),
    zhSrt: clampTrackAndFormatSrt(zhRows),
    foreignCount: foreignRows.length,
    zhCount: zhRows.length,
    cutSheetClips
  };
}

export function buildOfflineExportBundle({
  dramaName,
  projectName,
  timelineName,
  clipsWithDuration,
  subtitleMode = "bilingual",
  stripTrailingPeriod = true,
  asrLang = "es",
  targetLang = "zh-CN"
}) {
  const data = computeEpisodeOfflineData({ clipsWithDuration, stripTrailingPeriod });
  const safePrefix = String(timelineName || "EP01").replace(/[\\/:*?"<>|]/g, "_");
  const files = [];
  if (subtitleMode !== "zh_only" && data.foreignSrt) {
    files.push({ name: `${safePrefix}_外语成片主轨.srt`, content: data.foreignSrt });
  }
  if (subtitleMode !== "foreign_only" && data.zhSrt) {
    files.push({ name: `${safePrefix}_中文参考副轨.srt`, content: data.zhSrt });
  }
  files.push({
    name: "cut_sheet.json",
    content: JSON.stringify(
      {
        schema: "drama-review-cut-sheet-v1",
        exportedAt: new Date().toISOString(),
        dramaName,
        projectName,
        timelineName,
        subtitleMode,
        stripTrailingPeriod,
        asrLang,
        targetLang,
        totalDurationSec: data.durationSec,
        clips: data.cutSheetClips
      },
      null,
      2
    )
  });

  return {
    zipBlob: createZipBlob(files),
    files,
    fileName: `${String(projectName || dramaName || "短剧").replace(/[\\/:*?"<>|]/g, "_")}_${safePrefix}_剪映离线交接包.zip`,
    durationSec: Number(data.durationSec.toFixed(2)),
    foreignCount: data.foreignCount,
    zhCount: data.zhCount,
    fileNames: files.map((f) => f.name)
  };
}

export function buildOfflineBatchExportBundle({
  dramaName,
  projectName,
  episodesWithDurations,
  subtitleMode = "bilingual",
  stripTrailingPeriod = true,
  asrLang = "es",
  targetLang = "zh-CN"
}) {
  const files = [];
  const episodeSheets = [];
  let totalDurationSec = 0;
  let totalForeign = 0;
  let totalZh = 0;

  (episodesWithDurations || []).forEach((ep) => {
    const tlLabel = ep.timelineName || ep.epCode || "EP01";
    const safePrefix = String(tlLabel).replace(/[\\/:*?"<>|]/g, "_");
    const data = computeEpisodeOfflineData({ clipsWithDuration: ep.clipsWithDuration, stripTrailingPeriod });
    if (subtitleMode !== "zh_only" && data.foreignSrt) {
      files.push({ name: `${safePrefix}_外语成片主轨.srt`, content: data.foreignSrt });
    }
    if (subtitleMode !== "foreign_only" && data.zhSrt) {
      files.push({ name: `${safePrefix}_中文参考副轨.srt`, content: data.zhSrt });
    }
    totalDurationSec += data.durationSec;
    totalForeign += data.foreignCount;
    totalZh += data.zhCount;
    episodeSheets.push({
      epCode: ep.epCode,
      timelineName: tlLabel,
      totalDurationSec: data.durationSec,
      foreignCount: data.foreignCount,
      zhCount: data.zhCount,
      clips: data.cutSheetClips
    });
  });

  files.push({
    name: "batch_cut_sheet.json",
    content: JSON.stringify(
      {
        schema: "drama-review-batch-cut-sheet-v1",
        exportedAt: new Date().toISOString(),
        dramaName,
        projectName,
        subtitleMode,
        stripTrailingPeriod,
        asrLang,
        targetLang,
        totalDurationSec: Number(totalDurationSec.toFixed(3)),
        episodes: episodeSheets
      },
      null,
      2
    )
  });

  const safeProj = String(projectName || dramaName || "短剧").replace(/[\\/:*?"<>|]/g, "_");
  return {
    zipBlob: createZipBlob(files),
    files,
    fileName: `${safeProj}_批量${episodeSheets.length}集_剪映离线交接包.zip`,
    episodeCount: episodeSheets.length,
    durationSec: Number(totalDurationSec.toFixed(2)),
    foreignCount: totalForeign,
    zhCount: totalZh,
    fileNames: files.map((f) => f.name)
  };
}

export {
  ensureLocalDirWritePermission,
  exportBatchLocalDirect,
  exportEpisodeLocalDirect,
  listLocalJianyingBackups,
  restoreLocalJianyingBackup
} from "./jianying-local-writer.js?v=8.1";
