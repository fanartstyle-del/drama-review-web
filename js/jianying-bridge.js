// Client for local Jianying 12.0 bridge (http://127.0.0.1:18765) + pure-browser offline .zip fallback.

export const JY_BRIDGE_URL = "http://127.0.0.1:18765";
export const JY_BRIDGE_START_CMD =
  "cd ~/.gemini/antigravity/scratch/jianying-drama-editor && uv run jyedit bridge";
export const JY_BRIDGE_START_CMD_WIN =
  "uv run jyedit bridge";

export function isWindowsClient() {
  try {
    const ua = String((navigator && (navigator.userAgent || navigator.platform)) || "");
    return /win/i.test(ua);
  } catch (_e) {
    return false;
  }
}

export function getDefaultBridgeStartCmd(healthData = null) {
  if (healthData && healthData.bridgeStartCmd) return String(healthData.bridgeStartCmd);
  const plat = healthData && healthData.platform ? String(healthData.platform) : (isWindowsClient() ? "windows" : "macos");
  return plat === "windows" ? JY_BRIDGE_START_CMD_WIN : JY_BRIDGE_START_CMD;
}
const JY_SEEN_KEY = "drama_web_jy_bridge_seen";
const JY_SETTINGS_PREFIX = "drama_web_jy_cfg_v1::";
const JY_BATCH_RENDER_PREFIX = "drama_web_jy_batch_render_v1::";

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
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const qs = draftRoot ? `?draftRoot=${encodeURIComponent(draftRoot)}` : "";
    const resp = await fetch(`${JY_BRIDGE_URL}/health${qs}`, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      signal: ctrl.signal
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.ok) {
      return { online: false, error: (data && data.error) || `HTTP ${resp.status}` };
    }
    markBridgeSeen(true);
    return { online: true, ...data };
  } catch (err) {
    return {
      online: false,
      error: err && err.name === "AbortError" ? "连接超时" : String((err && err.message) || err || "未启动本地桥接服务")
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function exportViaJianyingBridge(payload) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/export-to-jianying`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `桥接服务返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function exportBatchViaJianyingBridge(payload) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/export-batch-to-jianying`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `批量导出返回 HTTP ${resp.status}`);
  }
  markBridgeSeen(true);
  return data;
}

export async function reopenJianyingViaBridge({ restart = false, target = "jianying" } = {}) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/jianying/reopen`, {
    method: "POST",
    mode: "cors",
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
    const resp = await fetch(`${JY_BRIDGE_URL}/api/export-progress?jobId=${encodeURIComponent(jobId)}`, {
      method: "GET",
      mode: "cors",
      cache: "no-store"
    });
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch (_e) {
    return null;
  }
}

export async function listJianyingBackups(projectName, draftRoot = "") {
  const qs = new URLSearchParams({ projectName: String(projectName || "") });
  if (draftRoot) qs.set("draftRoot", draftRoot);
  const resp = await fetch(`${JY_BRIDGE_URL}/api/backups?${qs.toString()}`, {
    method: "GET",
    mode: "cors",
    cache: "no-store"
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `读取备份列表返回 HTTP ${resp.status}`);
  }
  return data;
}

export async function restoreJianyingBackup(payload) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/restore-backup`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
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
    const resp = await fetch(`${JY_BRIDGE_URL}/api/transcribe`, {
      method: "POST",
      mode: "cors",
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
    const resp = await fetch(`${JY_BRIDGE_URL}/api/transcribe-pcm?${qs.toString()}`, {
      method: "POST",
      mode: "cors",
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
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/status`, {
    method: "GET",
    mode: "cors",
    cache: "no-store"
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
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== "") qs.set(k, String(v));
  });
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/timelines?${qs.toString()}`, {
    method: "GET",
    mode: "cors",
    cache: "no-store"
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `读取工程时间线失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function requestBatchExportPermissions(action = "check") {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/permissions`, {
    method: "POST",
    mode: "cors",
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
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/probe`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({})
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `探测剪映界面失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function startBatchExportJob(payload) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/start`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `启动批量导出失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function controlBatchExportJob(action) {
  const resp = await fetch(`${JY_BRIDGE_URL}/api/batch-export/control`, {
    method: "POST",
    mode: "cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action })
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.error) || `控制批量导出失败 HTTP ${resp.status}`);
  }
  return data;
}

export async function measureFileDurationSec(file, fallbackSec = 0) {
  if (!file) return Math.max(0.5, Number(fallbackSec || 0));
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? Number(val.toFixed(3)) : Math.max(0.5, Number(fallbackSec || 5)));
    };
    const timer = setTimeout(() => finish(fallbackSec), 2500);
    v.preload = "metadata";
    v.onloadedmetadata = () => finish(v.duration);
    v.onerror = () => finish(fallbackSec);
    v.src = url;
  });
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
    fileName: `${safeProj}_批量${episodeSheets.length}集_剪映离线交接包.zip`,
    episodeCount: episodeSheets.length,
    durationSec: Number(totalDurationSec.toFixed(2)),
    foreignCount: totalForeign,
    zhCount: totalZh,
    fileNames: files.map((f) => f.name)
  };
}
