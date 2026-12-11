// Pure-browser multi-episode video batch renderer & exporter.
// Works on Windows / macOS / Linux / Mobile without any local bridge or plugins.

export function supportsBrowserDirExport() {
  try {
    return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
  } catch (_e) {
    return false;
  }
}

export function pickPreferredVideoMime(requestedFmt = "mp4") {
  const req = String(requestedFmt || "mp4").toLowerCase();
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return {
      mimeType: "",
      ext: req === "mov" ? "mp4" : (req === "webm" ? "webm" : "mp4"),
      requestedFmt: req,
      fallbackNotice: "当前浏览器未提供 MediaRecorder 支持，无法在本地合成视频。"
    };
  }

  const mp4Candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1.4D401F,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4;codecs=h264,aac",
    "video/mp4"
  ];
  const webmCandidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=h264,opus",
    "video/webm"
  ];

  const pickFrom = (list) => list.find((m) => {
    try { return MediaRecorder.isTypeSupported(m); } catch (_e) { return false; }
  }) || "";

  if (req === "webm") {
    const webm = pickFrom(webmCandidates);
    if (webm) return { mimeType: webm, ext: "webm", requestedFmt: req, fallbackNotice: "" };
  }

  const mp4 = pickFrom(mp4Candidates);
  if (mp4) {
    return {
      mimeType: mp4,
      ext: "mp4",
      requestedFmt: req,
      fallbackNotice: req === "mov" ? "浏览器原生仅支持封装为 MP4，已自动使用 .mp4 保证全播放器兼容" : ""
    };
  }

  const webmFallback = pickFrom(webmCandidates);
  if (webmFallback) {
    return {
      mimeType: webmFallback,
      ext: "webm",
      requestedFmt: req,
      fallbackNotice: req === "mp4" || req === "mov"
        ? "当前浏览器原生编码器不支持直接录制 MP4，已自动切换为 .webm 标准封装以保证文件可正常播放"
        : ""
    };
  }

  return {
    mimeType: "",
    ext: "webm",
    requestedFmt: req,
    fallbackNotice: "未检测到可用视频编码器，使用浏览器默认封装"
  };
}

export function resolveTargetCanvasSize(srcW, srcH, resPreset = "keep") {
  let w = Number(srcW) || 0;
  let h = Number(srcH) || 0;
  if (w <= 0 || h <= 0) {
    w = 1080;
    h = 1920;
  }
  const portrait = h >= w;
  const preset = String(resPreset || "keep").toLowerCase();
  const shortSideMap = {
    "720p": 720,
    "1080p": 1080,
    "2k": 1440,
    "4k": 2160
  };
  let outW = w;
  let outH = h;
  if (shortSideMap[preset]) {
    const targetShort = shortSideMap[preset];
    const ratio = portrait ? (h / w) : (w / h);
    if (portrait) {
      outW = targetShort;
      outH = Math.round(targetShort * ratio);
    } else {
      outH = targetShort;
      outW = Math.round(targetShort * ratio);
    }
  }
  // Cap canvas dimensions slightly so browser Memory / Encoder stay smooth on all devices
  const maxLong = 2560;
  if (Math.max(outW, outH) > maxLong) {
    const scale = maxLong / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }
  outW = Math.max(2, outW - (outW % 2));
  outH = Math.max(2, outH - (outH % 2));
  return { width: outW, height: outH };
}

export function resolveTargetBitrate(bitratePreset = "keep", width = 1080, height = 1920) {
  const pixels = Math.max(1, Number(width) * Number(height));
  const base1080 = 1080 * 1920;
  const scale = Math.max(0.45, Math.min(2.2, pixels / base1080));
  const preset = String(bitratePreset || "keep").toLowerCase();
  let mbps = 5.0;
  if (preset === "lower") mbps = 2.6;
  else if (preset === "recommended") mbps = 5.0;
  else if (preset === "higher") mbps = 9.0;
  return Math.round(mbps * scale * 1_000_000);
}

function wrapCanvasTextLines(ctx, text, maxWidth) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  const words = /\s/.test(raw) ? raw.split(/\s+/) : Array.from(raw);
  const joiner = /\s/.test(raw) ? " " : "";
  const lines = [];
  let current = "";
  for (const token of words) {
    const candidate = current ? `${current}${joiner}${token}` : token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(token).width > maxWidth && token.length > 4) {
        let sub = "";
        for (const ch of Array.from(token)) {
          if (ctx.measureText(sub + ch).width <= maxWidth) sub += ch;
          else {
            if (sub) lines.push(sub);
            sub = ch;
          }
        }
        current = sub;
      } else {
        current = token;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function drawSubtitleOverlay(ctx, width, height, cue, subtitleStyle = "bilingual") {
  if (!cue) return;
  const foreign = String(cue.foreign || cue.es || "").trim();
  const zh = String(cue.zh || "").trim();
  const blocks = [];
  if (subtitleStyle === "zh_only") {
    if (zh) blocks.push({ text: zh, isPrimary: true });
    else if (foreign) blocks.push({ text: foreign, isPrimary: true });
  } else if (subtitleStyle === "foreign_only") {
    if (foreign) blocks.push({ text: foreign, isPrimary: true });
  } else {
    if (foreign) blocks.push({ text: foreign, isPrimary: true });
    if (zh) blocks.push({ text: zh, isPrimary: false });
  }
  if (!blocks.length) return;

  const baseFont = Math.max(18, Math.round(Math.min(width, height) * 0.036));
  const subFont = Math.max(14, Math.round(baseFont * 0.78));
  const maxTextW = Math.round(width * 0.86);
  const rendered = [];

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const b of blocks) {
    const fs = b.isPrimary ? baseFont : subFont;
    ctx.font = `700 ${fs}px "PingFang SC","Microsoft YaHei UI","Noto Sans CJK SC",system-ui,sans-serif`;
    const lines = wrapCanvasTextLines(ctx, b.text, maxTextW);
    for (const line of lines) {
      rendered.push({
        line,
        fs,
        color: b.isPrimary ? "#FFFFFF" : "#FFE58F"
      });
    }
  }
  if (!rendered.length) {
    ctx.restore();
    return;
  }

  const lineGap = Math.max(5, Math.round(baseFont * 0.25));
  const padX = Math.round(baseFont * 0.7);
  const padY = Math.round(baseFont * 0.45);
  let totalH = padY * 2;
  let maxLineW = 0;
  for (const item of rendered) {
    ctx.font = `700 ${item.fs}px "PingFang SC","Microsoft YaHei UI","Noto Sans CJK SC",system-ui,sans-serif`;
    maxLineW = Math.max(maxLineW, ctx.measureText(item.line).width);
    totalH += item.fs + lineGap;
  }
  totalH -= lineGap;

  const boxW = Math.min(width - 24, Math.round(maxLineW + padX * 2));
  const boxX = Math.round((width - boxW) / 2);
  const bottomMargin = Math.round(height * 0.08);
  const boxY = Math.max(16, height - bottomMargin - totalH);

  ctx.fillStyle = "rgba(8, 12, 20, 0.62)";
  const radius = 10;
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(boxX, boxY, boxW, totalH, radius);
  } else {
    ctx.rect(boxX, boxY, boxW, totalH);
  }
  ctx.fill();

  let cursorY = boxY + padY;
  for (const item of rendered) {
    const centerY = cursorY + item.fs / 2;
    ctx.font = `700 ${item.fs}px "PingFang SC","Microsoft YaHei UI","Noto Sans CJK SC",system-ui,sans-serif`;
    ctx.lineWidth = Math.max(3, Math.round(item.fs * 0.14));
    ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
    ctx.lineJoin = "round";
    ctx.strokeText(item.line, width / 2, centerY);
    ctx.fillStyle = item.color;
    ctx.fillText(item.line, width / 2, centerY);
    cursorY += item.fs + lineGap;
  }
  ctx.restore();
}

function findCueAtTime(cues, tSec) {
  if (!Array.isArray(cues) || !cues.length) return null;
  for (const c of cues) {
    const s = Number(c.start || 0);
    const e = Number(c.end || 0);
    if (tSec >= s - 0.04 && tSec <= e + 0.04) return c;
  }
  return null;
}

function waitVideoFrameReady(video, timeoutMs = 1500) {
  if (!video || video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener("loadeddata", finish);
      video.removeEventListener("canplay", finish);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener("loadeddata", finish);
    video.addEventListener("canplay", finish);
  });
}

export async function renderEpisodeToVideoBlob({
  clips = [],
  subtitleMode = "keep",
  subtitleStyle = "bilingual",
  resolution = "keep",
  fps = "keep",
  bitrate = "keep",
  format = "mp4",
  onProgress = null,
  shouldAbort = null
} = {}) {
  if (!Array.isArray(clips) || !clips.length) {
    throw new Error("本集没有可用视频片段。");
  }
  if (typeof MediaRecorder === "undefined") {
    throw new Error("当前浏览器不支持 MediaRecorder 本地视频合成，请升级浏览器或使用 Chrome / Edge。");
  }

  const targetFps = /^\d+$/.test(String(fps)) ? Math.max(15, Math.min(60, parseInt(fps, 10))) : 30;
  const mimeInfo = pickPreferredVideoMime(format);

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("无法创建浏览器画布上下文。");

  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = false;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.style.cssText = "position:fixed;left:-99999px;top:-99999px;width:2px;height:2px;opacity:0;pointer-events:none;";
  document.body.appendChild(video);

  let audioCtx = null;
  let audioDest = null;
  let stream = null;
  let recorder = null;
  let activeUrl = "";
  let rafId = 0;

  const cleanup = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    try { video.pause(); } catch (_e) {}
    try {
      video.removeAttribute("src");
      video.load();
    } catch (_e) {}
    if (activeUrl) {
      try { URL.revokeObjectURL(activeUrl); } catch (_e) {}
      activeUrl = "";
    }
    if (stream) {
      try {
        stream.getTracks().forEach((tr) => tr.stop());
      } catch (_e) {}
      stream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch (_e) {}
      audioCtx = null;
    }
    if (video.parentNode) {
      try { video.parentNode.removeChild(video); } catch (_e) {}
    }
  };

  try {
    // Prepare first clip to determine real video dimensions before starting MediaRecorder
    const firstClip = clips[0];
    if (!firstClip || !firstClip.file) throw new Error("首镜视频文件不可用。");
    activeUrl = URL.createObjectURL(firstClip.file);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`加载首镜超时：${firstClip.file.name || "clip"}`)), 15000);
      const onLoaded = () => {
        clearTimeout(timer);
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onErr);
        resolve();
      };
      const onErr = () => {
        clearTimeout(timer);
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onErr);
        reject(new Error(`无法解码视频：${firstClip.file.name || "clip"}`));
      };
      video.addEventListener("loadedmetadata", onLoaded);
      video.addEventListener("error", onErr);
      video.src = activeUrl;
    });

    const targetSize = resolveTargetCanvasSize(video.videoWidth, video.videoHeight, resolution);
    canvas.width = targetSize.width;
    canvas.height = targetSize.height;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Connect audio element silently to MediaStreamAudioDestinationNode
    const videoStream = canvas.captureStream(targetFps);
    const tracks = [...videoStream.getVideoTracks()];
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => {});
        }
        const sourceNode = audioCtx.createMediaElementSource(video);
        audioDest = audioCtx.createMediaStreamDestination();
        sourceNode.connect(audioDest);
        // Intentionally do not connect to audioCtx.destination so batch rendering runs quietly
        for (const atr of audioDest.stream.getAudioTracks()) {
          tracks.push(atr);
        }
      }
    } catch (_audioErr) {
      // Fallback cleanly to video-only stream when audio routing is unavailable (e.g. headless / restricted autoplay)
      video.muted = true;
    }

    stream = new MediaStream(tracks);
    const recorderOpts = {
      videoBitsPerSecond: resolveTargetBitrate(bitrate, canvas.width, canvas.height),
      audioBitsPerSecond: 128000
    };
    if (mimeInfo.mimeType) recorderOpts.mimeType = mimeInfo.mimeType;

    try {
      recorder = new MediaRecorder(stream, recorderOpts);
    } catch (_e) {
      recorder = mimeInfo.mimeType ? new MediaRecorder(stream, { mimeType: mimeInfo.mimeType }) : new MediaRecorder(stream);
    }

    const chunks = [];
    let stopResolve = null;
    const stopPromise = new Promise((resolve) => { stopResolve = resolve; });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      if (stopResolve) stopResolve();
    };
    recorder.onerror = () => {
      if (stopResolve) stopResolve();
    };

    recorder.start(250);

    const estTotalSec = clips.reduce((acc, c) => {
      const inS = Number(c.inSec || 0);
      const outS = c.outSec != null ? Number(c.outSec) : Number(c.durationSec || 5);
      return acc + Math.max(0.3, outS - inS);
    }, 0) || 1;
    let accumulatedSec = 0;

    for (let i = 0; i < clips.length; i++) {
      if (typeof shouldAbort === "function" && shouldAbort()) {
        throw new Error("导出已取消");
      }
      const clip = clips[i];
      if (!clip || !clip.file) continue;

      if (i > 0) {
        if (activeUrl) {
          try { URL.revokeObjectURL(activeUrl); } catch (_e) {}
          activeUrl = "";
        }
        activeUrl = URL.createObjectURL(clip.file);
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`加载分镜超时：${clip.file.name || "clip"}`)), 15000);
          const onLoaded = () => {
            clearTimeout(timer);
            video.removeEventListener("loadedmetadata", onLoaded);
            video.removeEventListener("error", onErr);
            resolve();
          };
          const onErr = () => {
            clearTimeout(timer);
            video.removeEventListener("loadedmetadata", onLoaded);
            video.removeEventListener("error", onErr);
            reject(new Error(`无法解码分镜：${clip.file.name || "clip"}`));
          };
          video.addEventListener("loadedmetadata", onLoaded);
          video.addEventListener("error", onErr);
          video.src = activeUrl;
        });
      }

      const rawDur = (Number.isFinite(video.duration) && video.duration > 0) ? video.duration : (Number(clip.durationSec) || 5);
      const inSec = Math.max(0, Math.min(rawDur - 0.05, Number(clip.inSec || 0)));
      const outSec = clip.outSec != null && Number(clip.outSec) > inSec + 0.08
        ? Math.min(rawDur, Number(clip.outSec))
        : rawDur;
      const clipSpan = Math.max(0.15, outSec - inSec);

      if (inSec > 0.02) {
        await new Promise((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            video.removeEventListener("seeked", finish);
            resolve();
          };
          video.addEventListener("seeked", finish);
          video.currentTime = inSec;
          setTimeout(finish, 400);
        });
      } else {
        try { video.currentTime = 0; } catch (_e) {}
      }

      await waitVideoFrameReady(video, 1500);

      const drawCurrentFrame = () => {
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const vw = video.videoWidth || canvas.width;
        const vh = video.videoHeight || canvas.height;
        const scale = Math.min(canvas.width / vw, canvas.height / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        const dx = Math.round((canvas.width - dw) / 2);
        const dy = Math.round((canvas.height - dh) / 2);
        try {
          ctx.drawImage(video, dx, dy, dw, dh);
        } catch (_e) {}

        if (subtitleMode !== "off") {
          const cue = findCueAtTime(clip.cues, video.currentTime || 0);
          if (cue) drawSubtitleOverlay(ctx, canvas.width, canvas.height, cue, subtitleStyle);
        }
      };

      // Draw initial frame synchronously before playback starts
      drawCurrentFrame();

      await new Promise((resolve, reject) => {
        let finished = false;
        const hardTimeoutMs = Math.max(12000, Math.round(clipSpan * 2500) + 8000);
        const timeoutTimer = setTimeout(() => finishClip(null), hardTimeoutMs);

        const finishClip = (err) => {
          if (finished) return;
          finished = true;
          clearTimeout(timeoutTimer);
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          video.removeEventListener("ended", onEnded);
          video.removeEventListener("error", onClipErr);
          try { video.pause(); } catch (_e) {}
          if (err) reject(err);
          else resolve();
        };

        const onEnded = () => finishClip(null);
        const onClipErr = () => finishClip(new Error(`播放分镜失败：${clip.file.name || "clip"}`));
        video.addEventListener("ended", onEnded);
        video.addEventListener("error", onClipErr);

        const tick = () => {
          if (finished) return;
          if (typeof shouldAbort === "function" && shouldAbort()) {
            finishClip(new Error("导出已取消"));
            return;
          }
          const curT = Number(video.currentTime || 0);
          drawCurrentFrame();
          if (typeof onProgress === "function") {
            const elapsedInClip = Math.max(0, Math.min(clipSpan, curT - inSec));
            const pct = Math.min(99, Math.max(1, Math.round(((accumulatedSec + elapsedInClip) / estTotalSec) * 100)));
            onProgress({ percent: pct, currentClip: i + 1, totalClips: clips.length });
          }
          if (curT >= outSec - 0.03 || video.ended) {
            finishClip(null);
            return;
          }
          rafId = requestAnimationFrame(tick);
        };

        const playPromise = video.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise.then(() => {
            if (!finished) rafId = requestAnimationFrame(tick);
          }).catch(() => {
            // Autoplay with audio blocked -> retry muted so video track renders reliably
            video.muted = true;
            video.play().then(() => {
              if (!finished) rafId = requestAnimationFrame(tick);
            }).catch((err2) => finishClip(err2 || new Error("浏览器禁止后台播放视频")));
          });
        } else {
          rafId = requestAnimationFrame(tick);
        }
      });

      accumulatedSec += clipSpan;
    }

    if (recorder && recorder.state !== "inactive") {
      try { recorder.requestData(); } catch (_e) {}
      recorder.stop();
    }
    await Promise.race([stopPromise, new Promise((r) => setTimeout(r, 3000))]);

    const finalMime = (recorder && recorder.mimeType) || mimeInfo.mimeType || "video/mp4";
    const finalExt = finalMime.toLowerCase().includes("webm") ? "webm" : "mp4";
    const blob = new Blob(chunks, { type: finalMime });
    if (!blob || blob.size < 128) {
      throw new Error("浏览器未输出有效视频帧数据（可能被系统休眠或标签页冻结）。");
    }

    if (typeof onProgress === "function") {
      onProgress({ percent: 100, currentClip: clips.length, totalClips: clips.length });
    }

    return {
      blob,
      ext: finalExt,
      mimeType: finalMime,
      fallbackNotice: mimeInfo.fallbackNotice || "",
      durationSec: Number(accumulatedSec.toFixed(2)),
      width: canvas.width,
      height: canvas.height,
      sizeBytes: blob.size
    };
  } finally {
    cleanup();
  }
}

export async function checkFileExistsInDirHandle(dirHandle, filename) {
  if (!dirHandle || !filename) return false;
  try {
    const fh = await dirHandle.getFileHandle(filename, { create: false });
    const f = await fh.getFile();
    return Boolean(f && f.size > 1024);
  } catch (_e) {
    return false;
  }
}

export async function writeBlobToDirHandle(dirHandle, filename, blob) {
  if (!dirHandle || !filename || !blob) throw new Error("缺少写入目录或视频数据");
  const fh = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  try {
    await writable.write(blob);
  } finally {
    await writable.close();
  }
  return filename;
}

export function triggerBrowserBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try { a.remove(); } catch (_e) {}
    try { URL.revokeObjectURL(url); } catch (_e) {}
  }, 1800);
}

function normalizeEpisodeNum(str) {
  const m = String(str || "").match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

export async function extractLocalDraftEpisodeClips(
  rootDirHandle,
  projectName,
  timelineId,
  timelineName,
  fallbackDataEpisodes = [],
  getFilteredEpisodeClipsFn = null
) {
  // 1. Try matching directly from imported web episodes first if file handles are richer & identical ep
  const tlLow = String(timelineName || "").trim().toLowerCase();
  const tlNum = normalizeEpisodeNum(timelineName);
  const findWebEpisodeClips = () => {
    if (!Array.isArray(fallbackDataEpisodes) || !fallbackDataEpisodes.length || typeof getFilteredEpisodeClipsFn !== "function") {
      return [];
    }
    const matchedEp = fallbackDataEpisodes.find((ep, idx) => {
      const code = String((ep && ep.ep_code) || `EP${String(idx + 1).padStart(2, "0")}`).trim();
      if (tlLow && code.toLowerCase() === tlLow) return true;
      const epNum = Number((ep && ep.ep) || normalizeEpisodeNum(code) || idx + 1);
      return tlNum > 0 && epNum === tlNum;
    });
    if (!matchedEp) return [];
    const items = getFilteredEpisodeClipsFn(matchedEp) || [];
    return items.map((x) => ({
      file: x.v && x.v.file,
      inSec: x.payloadClip && x.payloadClip.inSec,
      outSec: x.payloadClip && x.payloadClip.outSec,
      durationSec: (x.seg && x.seg.duration) || 5,
      cues: (x.payloadClip && x.payloadClip.cues) || []
    })).filter((c) => c.file);
  };

  // 2. Try reading files embedded inside Jianying draft project's media folder
  if (rootDirHandle && projectName) {
    try {
      let projHandle = rootDirHandle.name === projectName ? rootDirHandle : null;
      if (!projHandle) {
        projHandle = await rootDirHandle.getDirectoryHandle(projectName).catch(() => null);
      }
      if (projHandle) {
        let draftHandle = null;
        if (timelineId && timelineId !== "root") {
          const tlRoot = await projHandle.getDirectoryHandle("Timelines").catch(() => null);
          const tlSub = tlRoot ? await tlRoot.getDirectoryHandle(timelineId).catch(() => null) : null;
          if (tlSub) draftHandle = await tlSub.getFileHandle("draft_info.json").catch(() => null);
        }
        if (!draftHandle) {
          draftHandle = await projHandle.getFileHandle("draft_info.json").catch(() => null);
        }
        if (draftHandle) {
          const parsed = JSON.parse(await (await draftHandle.getFile()).text());
          const videos = (parsed && parsed.materials && Array.isArray(parsed.materials.videos))
            ? parsed.materials.videos
            : [];
          const texts = (parsed && parsed.materials && Array.isArray(parsed.materials.texts))
            ? parsed.materials.texts
            : [];
          const tracks = Array.isArray(parsed && parsed.tracks) ? parsed.tracks : [];
          const videoTrack = tracks.find((t) => t && t.type === "video" && Array.isArray(t.segments));
          const textTracks = tracks.filter((t) => t && t.type === "text" && Array.isArray(t.segments));
          const mediaDir = await projHandle.getDirectoryHandle("media").catch(() => null);
          const fileMap = new Map();
          if (mediaDir) {
            for await (const [fname, entry] of mediaDir.entries()) {
              if (entry && entry.kind === "file") {
                fileMap.set(fname.toLowerCase(), entry);
              }
            }
          }

          if (videoTrack && videoTrack.segments.length && fileMap.size > 0) {
            const vidById = new Map(videos.map((v) => [v.id, v]));
            const textById = new Map(texts.map((t) => [t.id, t]));
            const allCues = [];
            textTracks.forEach((tr) => {
              const isZhTrack = String(tr.name || "").includes("中") || textTracks.indexOf(tr) > 0;
              (tr.segments || []).forEach((s) => {
                const mat = textById.get(s.material_id);
                let txt = "";
                if (mat && mat.content) {
                  try { txt = JSON.parse(mat.content).text || ""; } catch (_e) { txt = String(mat.content || ""); }
                }
                const trRange = s.target_timerange || {};
                const startSec = Number(trRange.start || 0) / 1e6;
                const endSec = startSec + Number(trRange.duration || 0) / 1e6;
                if (txt.trim()) {
                  allCues.push({ startSec, endSec, text: txt.trim(), isZh: isZhTrack });
                }
              });
            });

            const draftClips = [];
            for (const seg of videoTrack.segments) {
              const mat = vidById.get(seg.material_id);
              if (!mat) continue;
              const rawName = String(mat.material_name || mat.path || "").split(/[\\/]/).pop() || "";
              const fHandle = fileMap.get(rawName.toLowerCase());
              if (!fHandle) continue;
              const file = await fHandle.getFile();
              const trRange = seg.target_timerange || {};
              const srRange = seg.source_timerange || {};
              const tlStart = Number(trRange.start || 0) / 1e6;
              const tlEnd = tlStart + Number(trRange.duration || 0) / 1e6;
              const srcIn = Number(srRange.start || 0) / 1e6;
              const srcOut = srcIn + Number(srRange.duration || 0) / 1e6;
              const clipCues = allCues
                .filter((c) => c.endSec > tlStart && c.startSec < tlEnd)
                .map((c) => ({
                  start: Math.max(0, c.startSec - tlStart + srcIn),
                  end: Math.max(0, c.endSec - tlStart + srcIn),
                  foreign: c.isZh ? "" : c.text,
                  zh: c.isZh ? c.text : ""
                }));
              draftClips.push({
                file,
                inSec: srcIn,
                outSec: srcOut > srcIn + 0.05 ? srcOut : undefined,
                durationSec: Math.max(0.5, srcOut - srcIn),
                cues: clipCues
              });
            }
            if (draftClips.length) return draftClips;
          }
        }
      }
    } catch (_e) {}
  }

  return findWebEpisodeClips();
}
