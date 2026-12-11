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

export function resolveTargetCanvasSize(srcW, srcH, resPreset = "keep", draftMeta = null) {
  let w = 0;
  let h = 0;
  const preset = String(resPreset || "keep").toLowerCase();
  if (preset === "keep" && draftMeta && Number(draftMeta.canvasWidth) > 0 && Number(draftMeta.canvasHeight) > 0) {
    w = Number(draftMeta.canvasWidth);
    h = Number(draftMeta.canvasHeight);
  } else {
    w = Number(srcW) || Number((draftMeta && draftMeta.canvasWidth) || 0);
    h = Number(srcH) || Number((draftMeta && draftMeta.canvasHeight) || 0);
  }
  if (w <= 0 || h <= 0) {
    w = 1080;
    h = 1920;
  }
  const portrait = h >= w;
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
  outW = Math.max(2, Math.round(outW) - (Math.round(outW) % 2));
  outH = Math.max(2, Math.round(outH) - (Math.round(outH) % 2));
  return { width: outW, height: outH };
}

export function resolveTargetFps(fpsPreset = "keep", draftMeta = null) {
  if (/^\d+$/.test(String(fpsPreset || ""))) {
    return Math.max(15, Math.min(60, parseInt(String(fpsPreset), 10)));
  }
  if (draftMeta && Number(draftMeta.fps) >= 15 && Number(draftMeta.fps) <= 60) {
    return Math.round(Number(draftMeta.fps));
  }
  return 30;
}

export function resolveTargetBitrate(bitratePreset = "keep", width = 1080, height = 1920, sourceBitrateBps = 0) {
  const preset = String(bitratePreset || "keep").toLowerCase();
  if (preset === "keep" && Number(sourceBitrateBps) > 0) {
    return Math.round(Math.max(4_000_000, Math.min(35_000_000, Number(sourceBitrateBps) * 1.15)));
  }
  const pixels = Math.max(1, Number(width) * Number(height));
  const base1080 = 1080 * 1920;
  const scale = Math.max(0.45, Math.min(2.5, pixels / base1080));
  let mbps = 6.0;
  if (preset === "lower") mbps = 2.6;
  else if (preset === "recommended") mbps = 5.5;
  else if (preset === "higher") mbps = 10.0;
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
  audioCues = [],
  draftMeta = null,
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

  const targetFps = resolveTargetFps(fps, draftMeta);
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
  let videoGainNode = null;
  let keepAliveOsc = null;
  let keepAliveGain = null;
  let stream = null;
  let recorder = null;
  let activeUrl = "";
  let rafId = 0;
  let activeCueNodes = [];
  let audioTracksMixed = 0;

  const cleanupActiveCues = () => {
    for (const item of activeCueNodes) {
      try { item.src.stop(); } catch (_e) {}
      try { item.src.disconnect(); } catch (_e) {}
      try { item.gain.disconnect(); } catch (_e) {}
    }
    activeCueNodes = [];
  };

  const cleanup = () => {
    cleanupActiveCues();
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
    if (keepAliveOsc) {
      try { keepAliveOsc.stop(); } catch (_e) {}
      try { keepAliveOsc.disconnect(); } catch (_e) {}
      keepAliveOsc = null;
    }
    if (keepAliveGain) {
      try { keepAliveGain.disconnect(); } catch (_e) {}
      keepAliveGain = null;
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

    const targetSize = resolveTargetCanvasSize(video.videoWidth, video.videoHeight, resolution, draftMeta);
    canvas.width = targetSize.width;
    canvas.height = targetSize.height;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Connect audio element & extra BGM/SFX tracks silently to MediaStreamAudioDestinationNode
    const videoStream = canvas.captureStream(targetFps);
    const tracks = [...videoStream.getVideoTracks()];
    const decodedAudioMap = new Map();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === "suspended") {
          await Promise.race([
            audioCtx.resume().catch(() => {}),
            new Promise((r) => setTimeout(r, 1200))
          ]);
        }
        const sourceNode = audioCtx.createMediaElementSource(video);
        videoGainNode = audioCtx.createGain();
        audioDest = audioCtx.createMediaStreamDestination();
        sourceNode.connect(videoGainNode);
        videoGainNode.connect(audioDest);
        // Ultra-quiet oscillator keeps MediaRecorder audio clock continuous even when clip 0 is muted
        try {
          keepAliveOsc = audioCtx.createOscillator();
          keepAliveGain = audioCtx.createGain();
          keepAliveGain.gain.value = 0.00001;
          keepAliveOsc.connect(keepAliveGain);
          keepAliveGain.connect(audioDest);
          keepAliveOsc.start();
        } catch (_oscErr) {}
        for (const atr of audioDest.stream.getAudioTracks()) {
          tracks.push(atr);
        }
        if (Array.isArray(audioCues) && audioCues.length) {
          for (const cue of audioCues) {
            if (!cue || !cue.file || decodedAudioMap.has(cue.file)) continue;
            try {
              const ab = await cue.file.arrayBuffer();
              const decoded = await Promise.race([
                audioCtx.decodeAudioData(ab),
                new Promise((_, rej) => setTimeout(() => rej(new Error("audio decode timeout")), 10000))
              ]);
              decodedAudioMap.set(cue.file, decoded);
            } catch (_decErr) {
              decodedAudioMap.set(cue.file, null);
            }
          }
        }
      }
    } catch (_audioErr) {
      // Fallback cleanly to video-only stream when audio routing is unavailable (e.g. headless / restricted autoplay)
      video.muted = true;
    }

    const totalBytes = clips.reduce((acc, c) => acc + Number((c && c.file && c.file.size) || 0), 0);
    const rawEstDur = clips.reduce((acc, c) => {
      const inS = Number((c && c.inSec) || 0);
      const outS = (c && c.outSec != null) ? Number(c.outSec) : Number((c && c.durationSec) || 5);
      return acc + Math.max(0.5, outS - inS);
    }, 0) || 1;
    const sourceBitrateBps = totalBytes > 0 && rawEstDur > 0 ? Math.round((totalBytes * 8) / rawEstDur) : 0;

    stream = new MediaStream(tracks);
    const recorderOpts = {
      videoBitsPerSecond: resolveTargetBitrate(bitrate, canvas.width, canvas.height, sourceBitrateBps),
      audioBitsPerSecond: 192000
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
      const spd = (c.speed && c.speed >= 0.25 && c.speed <= 4.0) ? Number(c.speed) : 1.0;
      const inS = Number(c.inSec || 0);
      const outS = c.outSec != null ? Number(c.outSec) : Number(c.durationSec || 5);
      return acc + Math.max(0.3, (outS - inS) / spd);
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
      const clipSpeed = (clip.speed && clip.speed >= 0.25 && clip.speed <= 4.0) ? Number(clip.speed) : 1.0;
      const tlSpan = (clip.tlDurSec && Number(clip.tlDurSec) > 0) ? Number(clip.tlDurSec) : (clipSpan / clipSpeed);
      const clipTlStart = (clip.tlStartSec != null && Number.isFinite(clip.tlStartSec)) ? Number(clip.tlStartSec) : accumulatedSec;
      const clipTlEnd = clipTlStart + tlSpan;

      try { video.playbackRate = clipSpeed; } catch (_e) {}
      if (videoGainNode && audioCtx) {
        const clipVol = clip.volume != null ? Math.max(0, Math.min(2, Number(clip.volume))) : 1.0;
        videoGainNode.gain.setValueAtTime(clipVol, audioCtx.currentTime);
      }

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

      // Schedule BGM & SFX cues overlapping this clip's timeline range
      cleanupActiveCues();
      if (audioCtx && audioDest && Array.isArray(audioCues) && audioCues.length) {
        const baseCtxTime = audioCtx.currentTime + 0.01;
        for (const cue of audioCues) {
          const abuf = cue && cue.file ? decodedAudioMap.get(cue.file) : null;
          if (!abuf) continue;
          const cueStart = Number(cue.tlStartSec || 0);
          const cueDur = Math.max(0.05, Number(cue.tlDurSec || 0));
          const cueEnd = cueStart + cueDur;
          const ovStart = Math.max(cueStart, clipTlStart);
          const ovEnd = Math.min(cueEnd, clipTlEnd);
          if (ovEnd <= ovStart + 0.02) continue;

          const cueSpeed = (cue.speed && cue.speed >= 0.25 && cue.speed <= 4.0) ? Number(cue.speed) : 1.0;
          const delaySec = Math.max(0, ovStart - clipTlStart);
          const srcOffset = Math.max(0, Number(cue.srcStartSec || 0) + (ovStart - cueStart) * cueSpeed);
          if (srcOffset >= abuf.duration - 0.02) continue;
          const maxAvailTlDur = Math.max(0.02, (abuf.duration - srcOffset) / cueSpeed);
          const playTlDur = Math.min(ovEnd - ovStart, maxAvailTlDur);
          if (playTlDur <= 0.02) continue;

          try {
            const src = audioCtx.createBufferSource();
            src.buffer = abuf;
            src.playbackRate.value = cueSpeed;
            const gain = audioCtx.createGain();
            const vol = Math.max(0, Math.min(2, Number(cue.volume != null ? cue.volume : 1.0)));
            const t0 = baseCtxTime + delaySec;
            const tEnd = t0 + playTlDur;
            const fadeIn = Number(cue.fadeInSec || 0);
            const fadeOut = Number(cue.fadeOutSec || 0);

            if (fadeIn > 0.02 && (ovStart - cueStart) < fadeIn) {
              const startGain = vol * Math.max(0, (ovStart - cueStart) / fadeIn);
              gain.gain.setValueAtTime(startGain, t0);
              const fiEnd = Math.min(tEnd, t0 + (fadeIn - (ovStart - cueStart)));
              gain.gain.linearRampToValueAtTime(vol, fiEnd);
            } else {
              gain.gain.setValueAtTime(vol, t0);
            }

            if (fadeOut > 0.02 && (cueEnd - ovEnd) < fadeOut) {
              const foStart = Math.max(t0, tEnd - Math.max(0.02, fadeOut - Math.max(0, cueEnd - ovEnd)));
              gain.gain.setValueAtTime(vol, foStart);
              gain.gain.linearRampToValueAtTime(0.0001, tEnd);
            }

            src.connect(gain);
            gain.connect(audioDest);
            src.start(t0, srcOffset, playTlDur * cueSpeed + 0.02);
            activeCueNodes.push({ src, gain });
            audioTracksMixed += 1;
          } catch (_cueErr) {}
        }
      }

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
        const hardTimeoutMs = Math.max(12000, Math.round(tlSpan * 2500) + 8000);
        const timeoutTimer = setTimeout(() => finishClip(null), hardTimeoutMs);

        const finishClip = (err) => {
          if (finished) return;
          finished = true;
          clearTimeout(timeoutTimer);
          cleanupActiveCues();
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
            const elapsedInClip = Math.max(0, Math.min(tlSpan, (curT - inSec) / clipSpeed));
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

      accumulatedSec += tlSpan;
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
      fps: targetFps,
      audioTracksMixed,
      usedDraftCanvas: Boolean(draftMeta && Number(draftMeta.canvasWidth) > 0),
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

const EXT_MEDIA_DB = "drama_review_ext_media_handle_v1";
const EXT_MEDIA_STORE = "handles";
const EXT_MEDIA_KEY = "externalMediaRoot";

function openExtMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(EXT_MEDIA_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(EXT_MEDIA_STORE)) {
        db.createObjectStore(EXT_MEDIA_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open error"));
  });
}

export async function saveExternalMediaDirHandle(dirHandle) {
  if (!dirHandle) return;
  try {
    const db = await openExtMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(EXT_MEDIA_STORE, "readwrite");
      tx.objectStore(EXT_MEDIA_STORE).put(dirHandle, EXT_MEDIA_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (_e) {}
}

export async function getSavedExternalMediaDirHandle() {
  try {
    const db = await openExtMediaDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(EXT_MEDIA_STORE, "readonly");
      const req = tx.objectStore(EXT_MEDIA_STORE).get(EXT_MEDIA_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle || null;
  } catch (_e) {
    return null;
  }
}

export async function clearExternalMediaDirHandle() {
  try {
    const db = await openExtMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(EXT_MEDIA_STORE, "readwrite");
      tx.objectStore(EXT_MEDIA_STORE).delete(EXT_MEDIA_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (_e) {}
}

const SKIP_INDEX_DIRS = new Set([".git", "node_modules", "backups", "jyedit_meta", "__pycache__", ".trash"]);
const VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm|m4v|avi|ts|mpg|mpeg|flv)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|flac|wma|opus|aiff)$/i;

export async function indexDirectoryMediaFiles(dirHandle, { maxDepth = 5, maxFiles = 6000, rootRel = "" } = {}) {
  const byRelPath = new Map();
  const byName = new Map();
  let fileCount = 0;
  let videoCount = 0;
  let audioCount = 0;
  if (!dirHandle) return { byRelPath, byName, fileCount, videoCount, audioCount };

  async function walk(handle, relPrefix, depth) {
    if (depth > maxDepth || fileCount >= maxFiles) return;
    try {
      for await (const [name, entry] of handle.entries()) {
        if (fileCount >= maxFiles) break;
        if (!entry) continue;
        const lowName = String(name || "").toLowerCase();
        if (entry.kind === "directory") {
          if (SKIP_INDEX_DIRS.has(lowName) || lowName.startsWith(".")) continue;
          const nextPrefix = relPrefix ? `${relPrefix}/${lowName}` : lowName;
          await walk(entry, nextPrefix, depth + 1);
        } else if (entry.kind === "file") {
          const isVideo = VIDEO_EXT_RE.test(lowName);
          const isAudio = !isVideo && AUDIO_EXT_RE.test(lowName);
          if (!isVideo && !isAudio) continue;
          fileCount++;
          if (isVideo) videoCount++;
          else audioCount++;
          const relPath = relPrefix ? `${relPrefix}/${lowName}` : lowName;
          byRelPath.set(relPath, entry);
          if (!byName.has(lowName)) byName.set(lowName, []);
          byName.get(lowName).push({ relPath, handle: entry, isAudio });
        }
      }
    } catch (_e) {}
  }

  await walk(dirHandle, String(rootRel || "").toLowerCase(), 0);
  return { byRelPath, byName, fileCount, videoCount, audioCount };
}

function normalizeMediaPathString(rawPath) {
  let s = String(rawPath || "").trim();
  if (!s) return "";
  s = s.replace(/^##_draftpath_placeholder_[^#]+_##[\\/]?/i, "");
  try {
    if (/%[0-9a-fA-F]{2}/.test(s)) s = decodeURIComponent(s);
  } catch (_e) {}
  return s.replace(/\\/g, "/");
}

function lookupFileInMediaIndex(indexObj, normPath, fallbackName = "") {
  if (!indexObj) return null;
  const { byRelPath, byName } = indexObj;
  const cleanNorm = normalizeMediaPathString(normPath).toLowerCase();
  const parts = cleanNorm.split("/").filter(Boolean);
  // 1. Try matching trailing multi-segment paths (e.g. ep35/01.mp4 or jyedit_media/ep35/01.mp4)
  if (parts.length > 1 && byRelPath && byRelPath.size) {
    for (let start = 0; start < parts.length; start++) {
      const suffix = parts.slice(start).join("/");
      if (byRelPath.has(suffix)) return byRelPath.get(suffix);
    }
    for (const [relKey, fh] of byRelPath.entries()) {
      for (let start = Math.max(0, parts.length - 3); start < parts.length; start++) {
        const suffix = parts.slice(start).join("/");
        if (relKey === suffix || relKey.endsWith("/" + suffix)) return fh;
      }
    }
  }
  // 2. Match exact file name
  const leaf = (parts.length ? parts[parts.length - 1] : "") || String(fallbackName || "").trim().toLowerCase();
  if (leaf && byName && byName.has(leaf)) {
    const arr = byName.get(leaf);
    if (arr && arr.length === 1) return arr[0].handle;
    if (arr && arr.length > 1 && parts.length >= 2) {
      const parentSeg = parts[parts.length - 2];
      const hit = arr.find((x) => x.relPath.includes(`/${parentSeg}/`) || x.relPath.startsWith(`${parentSeg}/`));
      if (hit) return hit.handle;
    }
    if (arr && arr.length) return arr[0].handle;
  }
  return null;
}

function cleanDraftSubtitleText(rawContent) {
  let txt = "";
  const str = String(rawContent || "").trim();
  if (!str) return "";
  if (str.startsWith("{")) {
    try {
      const parsed = JSON.parse(str);
      txt = String(parsed.text || "");
    } catch (_e) {
      txt = str;
    }
  } else {
    txt = str;
  }
  // Strip XML/Rich-text formatting tags occasionally saved by Windows Jianying desktop
  txt = txt.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return txt;
}

function inferCommonParentDirHint(paths = []) {
  const valid = paths.map((p) => String(p || "").trim()).filter((p) => p && !p.includes("##_draftpath_placeholder_"));
  if (!valid.length) return "";
  const isWin = valid.some((p) => /^[A-Za-z]:\\/.test(p) || p.includes("\\"));
  const splitParts = valid.map((p) => {
    const dir = p.replace(/[\\/][^\\/]+$/, "");
    return dir.split(/[\\/]+/).filter(Boolean);
  });
  let common = splitParts[0] || [];
  for (let i = 1; i < splitParts.length; i++) {
    const cur = splitParts[i] || [];
    let k = 0;
    while (k < common.length && k < cur.length && common[k].toLowerCase() === cur[k].toLowerCase()) k++;
    common = common.slice(0, k);
  }
  if (!common.length) {
    return valid[0].replace(/[\\/][^\\/]+$/, "");
  }
  // If path shares up to EP folder, recommend its parent show directory when common >= 3 parts
  if (common.length >= 3 && /^(ep\d+|第\d+集)$/i.test(common[common.length - 1])) {
    common = common.slice(0, -1);
  }
  const sep = isWin ? "\\" : "/";
  if (isWin && /^[A-Za-z]:$/.test(common[0])) {
    return common.length === 1 ? `${common[0]}\\` : common.join(sep);
  }
  return (isWin ? "" : "/") + common.join(sep);
}

async function readDraftJsonCandidate(projHandle, timelineId) {
  const tryNames = ["draft_info.json", "draft_content.json"];
  const dirs = [];
  if (timelineId && timelineId !== "root") {
    const tlRoot = await projHandle.getDirectoryHandle("Timelines").catch(() => null);
    const tlSub = tlRoot ? await tlRoot.getDirectoryHandle(timelineId).catch(() => null) : null;
    if (tlSub) dirs.push(tlSub);
  }
  dirs.push(projHandle);

  let sawEncrypted = false;
  for (const d of dirs) {
    for (const fn of tryNames) {
      const fh = await d.getFileHandle(fn, { create: false }).catch(() => null);
      if (!fh) continue;
      try {
        const f = await fh.getFile();
        const text = await f.text();
        const trimmed = text.trimStart();
        if (trimmed.startsWith("{")) {
          return { parsed: JSON.parse(text), encrypted: false };
        }
        if (f.size > 0) sawEncrypted = true;
      } catch (_e) {}
    }
  }
  return { parsed: null, encrypted: sawEncrypted };
}

async function findExternalMediaClipsByEpisodeNumber(extIndex, timelineName) {
  if (!extIndex || !extIndex.byRelPath || !extIndex.byRelPath.size) return [];
  const epNum = normalizeEpisodeNum(timelineName);
  if (!epNum) return [];
  const dirRe = new RegExp(`^(?:ep|e|episode|第)?0*${epNum}(?:集)?$`, "i");
  const fileRe = new RegExp(`(?:^|[^0-9])(?:ep|e|第)0*${epNum}(?:集|[^0-9]|$)`, "i");
  const matched = [];
  for (const [relPath, fh] of extIndex.byRelPath.entries()) {
    const segs = relPath.split("/").filter(Boolean);
    const fname = segs.pop() || "";
    if (!VIDEO_EXT_RE.test(fname)) continue;
    const parentHit = segs.some((seg) => dirRe.test(seg));
    const fileHit = fileRe.test(fname);
    if (parentHit || fileHit) {
      matched.push({ relPath, fh });
    }
  }
  matched.sort((a, b) => a.relPath.localeCompare(b.relPath, undefined, { numeric: true }));
  const clips = [];
  for (const m of matched) {
    try {
      const f = await m.fh.getFile();
      if (f) clips.push({ file: f, inSec: 0, outSec: undefined, durationSec: 5, cues: [] });
    } catch (_e) {}
  }
  return clips;
}

function resolveSegSpeed(seg, speedById) {
  const refs = Array.isArray(seg && seg.extra_material_refs) ? seg.extra_material_refs : [];
  for (const rid of refs) {
    const spObj = speedById && speedById.get(rid);
    if (spObj && Number(spObj.speed) > 0) {
      return Math.max(0.25, Math.min(4.0, Number(spObj.speed)));
    }
  }
  const direct = Number((seg && seg.speed) || 1.0);
  return (direct > 0 && Number.isFinite(direct)) ? Math.max(0.25, Math.min(4.0, direct)) : 1.0;
}

function resolveSegFades(seg, fadeById) {
  const refs = Array.isArray(seg && seg.extra_material_refs) ? seg.extra_material_refs : [];
  for (const rid of refs) {
    const fd = fadeById && fadeById.get(rid);
    if (fd) {
      return {
        fadeInSec: Math.max(0, Number(fd.fade_in_duration || 0) / 1e6),
        fadeOutSec: Math.max(0, Number(fd.fade_out_duration || 0) / 1e6)
      };
    }
  }
  return { fadeInSec: 0, fadeOutSec: 0 };
}

export async function extractLocalDraftEpisodeClips(
  rootDirHandle,
  projectName,
  timelineId,
  timelineName,
  fallbackDataEpisodes = [],
  getFilteredEpisodeClipsFn = null,
  { externalMediaDirHandle = null, cachedExtIndex = null, cachedProjectIndex = null, allowRawFallback = false } = {}
) {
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

  // Build flat web file name map so even if timeline doesn't match EP code, individual filenames match
  const webFilesByName = new Map();
  if (Array.isArray(fallbackDataEpisodes)) {
    for (const ep of fallbackDataEpisodes) {
      for (const seg of (ep && ep.segments) || []) {
        const vers = Array.isArray(seg && seg.versions) ? seg.versions : [];
        for (const ver of vers) {
          const f = ver && ver.file;
          if (f && f.name) webFilesByName.set(String(f.name).toLowerCase(), f);
        }
      }
    }
  }

  let encryptedDraft = false;
  const missingPaths = [];
  const missingAudioPaths = [];
  let resolvedExtIndex = cachedExtIndex || null;
  if (!resolvedExtIndex && externalMediaDirHandle) {
    resolvedExtIndex = await indexDirectoryMediaFiles(externalMediaDirHandle, { maxDepth: 6, maxFiles: 8000 });
  }

  if (rootDirHandle && projectName) {
    try {
      let projHandle = rootDirHandle.name === projectName ? rootDirHandle : null;
      if (!projHandle) {
        projHandle = await rootDirHandle.getDirectoryHandle(projectName, { create: false }).catch(() => null);
      }
      if (projHandle) {
        const { parsed, encrypted } = await readDraftJsonCandidate(projHandle, timelineId);
        encryptedDraft = encrypted;
        if (parsed) {
          const mats = parsed.materials || {};
          const videos = Array.isArray(mats.videos) ? mats.videos : [];
          const audios = Array.isArray(mats.audios) ? mats.audios : [];
          const speeds = Array.isArray(mats.speeds) ? mats.speeds : [];
          const audioFades = Array.isArray(mats.audio_fades) ? mats.audio_fades : [];
          const texts = Array.isArray(mats.texts) ? mats.texts : [];
          const tracks = Array.isArray(parsed.tracks) ? parsed.tracks : [];

          const canvasCfg = parsed.canvas_config || {};
          const rawFps = Number(parsed.fps || 0);
          const hasEffectsOrTransitions = Boolean(
            (Array.isArray(mats.video_effects) && mats.video_effects.length) ||
            (Array.isArray(mats.transitions) && mats.transitions.length) ||
            (Array.isArray(mats.filters) && mats.filters.length) ||
            tracks.some((t) => t && (t.type === "effect" || t.type === "filter") && Array.isArray(t.segments) && t.segments.length)
          );
          const draftMeta = {
            canvasWidth: Number(canvasCfg.width || 0),
            canvasHeight: Number(canvasCfg.height || 0),
            fps: (rawFps >= 15 && rawFps <= 120) ? rawFps : 0,
            hasEffectsOrTransitions,
            audioCueCount: 0
          };

          const vidById = new Map(videos.map((v) => [v.id, v]));
          const audioById = new Map(audios.map((a) => [a.id, a]));
          const speedById = new Map(speeds.map((s) => [s.id, s]));
          const fadeById = new Map(audioFades.map((f) => [f.id, f]));

          const videoTracks = tracks.filter(
            (t) => t && t.type === "video" && (Number(t.attribute || 0) & 1) === 0 && Array.isArray(t.segments) && t.segments.length
          );
          const audioTracks = tracks.filter(
            (t) => t && t.type === "audio" && (Number(t.attribute || 0) & 1) === 0 && Array.isArray(t.segments) && t.segments.length
          );
          const textTracks = tracks.filter((t) => t && t.type === "text" && Array.isArray(t.segments));

          const orderedVidSegs = videoTracks
            .flatMap((tr) => tr.segments.filter((s) => s && s.visible !== false && vidById.has(s.material_id)))
            .sort((a, b) => Number((a.target_timerange && a.target_timerange.start) || 0) - Number((b.target_timerange && b.target_timerange.start) || 0));

          if (orderedVidSegs.length) {
            const projIndex = cachedProjectIndex || await indexDirectoryMediaFiles(projHandle, { maxDepth: 4, maxFiles: 3000 });
            const extIndex = resolvedExtIndex;

            const resolveHandleFile = async (rawPath, rawName) => {
              const normPath = normalizeMediaPathString(rawPath);
              const leafLower = (normPath.split("/").pop() || rawName).toLowerCase();
              const projHit = lookupFileInMediaIndex(projIndex, normPath, rawName);
              if (projHit) return await projHit.getFile();
              if (extIndex) {
                const extHit = lookupFileInMediaIndex(extIndex, normPath, rawName);
                if (extHit) return await extHit.getFile();
              }
              if (leafLower && webFilesByName.has(leafLower)) {
                return webFilesByName.get(leafLower);
              }
              return null;
            };

            const textById = new Map(texts.map((t) => [t.id, t]));
            const allCues = [];
            textTracks.forEach((tr) => {
              const isZhTrack = String(tr.name || "").includes("中") || textTracks.indexOf(tr) > 0;
              (tr.segments || []).forEach((s) => {
                const mat = textById.get(s.material_id);
                const txt = mat ? cleanDraftSubtitleText(mat.content) : "";
                const trRange = s.target_timerange || {};
                const startSec = Number(trRange.start || 0) / 1e6;
                const endSec = startSec + Number(trRange.duration || 0) / 1e6;
                if (txt) allCues.push({ startSec, endSec, text: txt, isZh: isZhTrack });
              });
            });

            const draftClips = [];
            for (const seg of orderedVidSegs) {
              const mat = vidById.get(seg.material_id);
              if (!mat) continue;
              const rawPath = String(mat.path || mat.local_material_id || "").trim();
              const rawName = String(mat.material_name || "").trim() || rawPath.split(/[\\/]/).pop() || "";
              const fileObj = await resolveHandleFile(rawPath, rawName);
              if (!fileObj) {
                if (rawPath || rawName) missingPaths.push(rawPath || rawName);
                continue;
              }

              const trRange = seg.target_timerange || {};
              const srRange = seg.source_timerange || {};
              const tlStart = Number(trRange.start || 0) / 1e6;
              const tlDur = Number(trRange.duration || 0) / 1e6;
              const tlEnd = tlStart + tlDur;
              const srcIn = Number(srRange.start || 0) / 1e6;
              const srcOut = srRange.duration ? (srcIn + Number(srRange.duration) / 1e6) : 0;
              const speed = resolveSegSpeed(seg, speedById);
              const volume = seg.volume != null ? Math.max(0, Math.min(2, Number(seg.volume))) : 1.0;

              const clipCues = allCues
                .filter((c) => c.endSec > tlStart && c.startSec < tlEnd)
                .map((c) => ({
                  start: Math.max(0, c.startSec - tlStart + srcIn),
                  end: Math.max(0, c.endSec - tlStart + srcIn),
                  foreign: c.isZh ? "" : c.text,
                  zh: c.isZh ? c.text : ""
                }));
              draftClips.push({
                file: fileObj,
                inSec: srcIn,
                outSec: srcOut > srcIn + 0.05 ? srcOut : undefined,
                durationSec: Math.max(0.5, (srcOut > srcIn ? (srcOut - srcIn) : tlDur) || 5),
                tlStartSec: tlStart,
                tlDurSec: tlDur > 0 ? tlDur : undefined,
                volume,
                speed,
                cues: clipCues
              });
            }

            // Parse BGM & SFX audio tracks referenced by this timeline
            const audioCues = [];
            for (const atr of audioTracks) {
              for (const seg of atr.segments) {
                if (!seg || seg.visible === false) continue;
                const vol = seg.volume != null ? Math.max(0, Math.min(2, Number(seg.volume))) : 1.0;
                if (vol <= 0.0001) continue;
                const amat = audioById.get(seg.material_id);
                if (!amat) continue;
                const aPath = String(amat.path || amat.local_material_id || "").trim();
                const aName = String(amat.name || amat.material_name || "").trim() || aPath.split(/[\\/]/).pop() || "";
                const aFile = await resolveHandleFile(aPath, aName);
                if (!aFile) {
                  if (aPath || aName) missingAudioPaths.push(aPath || aName);
                  continue;
                }
                const trRange = seg.target_timerange || {};
                const srRange = seg.source_timerange || {};
                const tlStartSec = Number(trRange.start || 0) / 1e6;
                const tlDurSec = Number(trRange.duration || 0) / 1e6;
                if (tlDurSec <= 0.02) continue;
                const srcStartSec = Number(srRange.start || 0) / 1e6;
                const srcDurSec = Number(srRange.duration || 0) / 1e6;
                const { fadeInSec, fadeOutSec } = resolveSegFades(seg, fadeById);
                audioCues.push({
                  file: aFile,
                  name: aName || aFile.name,
                  tlStartSec,
                  tlDurSec,
                  srcStartSec,
                  srcDurSec,
                  volume: vol,
                  fadeInSec,
                  fadeOutSec,
                  speed: resolveSegSpeed(seg, speedById)
                });
              }
            }
            draftMeta.audioCueCount = audioCues.length;

            if (draftClips.length) {
              return {
                clips: draftClips,
                audioCues,
                missingAudioPaths,
                draftMeta,
                source: "draft_resolved",
                encryptedDraft: false,
                missingPaths,
                suggestedRootHint: inferCommonParentDirHint(missingPaths),
                errorHint: ""
              };
            }
          }
        }
      }
    } catch (_e) {}
  }

  // Strictly block silent fallback to raw unedited source clips on encrypted drafts unless user explicitly opts in
  if (encryptedDraft && !allowRawFallback) {
    return {
      clips: [],
      audioCues: [],
      missingAudioPaths: [],
      draftMeta: null,
      source: "encrypted_blocked",
      encryptedDraft: true,
      missingPaths,
      suggestedRootHint: "",
      errorHint: "该剪映草稿已加密，纯网页无法读取剪映里的 BGM、音效、特效和原始导出参数。请下载并启动本机剪映导出助手（完整保留音效与特效）；或明确选择仅合并原视频。"
    };
  }

  const webFallback = findWebEpisodeClips();
  if (webFallback.length) {
    return {
      clips: webFallback,
      audioCues: [],
      missingAudioPaths: [],
      draftMeta: null,
      source: "web_episode_fallback",
      encryptedDraft,
      missingPaths,
      suggestedRootHint: "",
      errorHint: ""
    };
  }

  if (resolvedExtIndex) {
    const extEpClips = await findExternalMediaClipsByEpisodeNumber(resolvedExtIndex, timelineName);
    if (extEpClips.length) {
      return {
        clips: extEpClips,
        audioCues: [],
        missingAudioPaths: [],
        draftMeta: null,
        source: "external_episode_number_match",
        encryptedDraft,
        missingPaths,
        suggestedRootHint: "",
        errorHint: ""
      };
    }
  }

  const suggestedRootHint = inferCommonParentDirHint(missingPaths);
  let errorHint = "未找到本集可用本地视频文件（请先在网页打开该剧文件夹，或授权剪映草稿所引用的外部素材文件夹）";
  if (encryptedDraft) {
    errorHint = "该剪映草稿采用了新版加密格式，纯网页无法解开草稿轨道与 BGM/音效/特效；请使用本机剪映导出助手驱动剪映导出，或确认在授权目录中包含同集号视频。";
  } else if (missingPaths.length) {
    const sample = missingPaths[0];
    errorHint = suggestedRootHint
      ? `草稿引用的视频位于外部文件夹（例如 ${sample}），浏览器需先授权读取素材目录（建议选：${suggestedRootHint}）`
      : `草稿引用的视频不在草稿包内（${sample}），请先点「📂 选素材目录」授权外部素材文件夹，或在网页直接打开剧集文件夹。`;
  }

  return {
    clips: [],
    audioCues: [],
    missingAudioPaths,
    draftMeta: null,
    source: "none",
    encryptedDraft,
    missingPaths,
    suggestedRootHint,
    errorHint
  };
}

export async function preflightLocalDraftTimelines({
  rootDirHandle,
  projectName,
  timelines = [],
  fallbackDataEpisodes = [],
  getFilteredEpisodeClipsFn = null,
  externalMediaDirHandle = null,
  cachedExtIndex = null,
  cachedProjectIndex = null,
  allowRawFallback = false
} = {}) {
  const sample = (timelines || []).slice(0, 3);
  if (!sample.length) {
    return {
      ready: true,
      needsMediaDirAuth: false,
      encryptedDraft: false,
      suggestedRootHint: "",
      missingSamplePaths: [],
      missingAudioPaths: [],
      hasEffectsOrTransitions: false,
      audioCueCount: 0,
      draftMeta: null
    };
  }

  let projIndex = cachedProjectIndex;
  if (!projIndex && rootDirHandle && projectName) {
    try {
      let projHandle = rootDirHandle.name === projectName ? rootDirHandle : null;
      if (!projHandle) projHandle = await rootDirHandle.getDirectoryHandle(projectName, { create: false }).catch(() => null);
      if (projHandle) projIndex = await indexDirectoryMediaFiles(projHandle, { maxDepth: 4, maxFiles: 3000 });
    } catch (_e) {}
  }

  let extIndex = cachedExtIndex;
  if (!extIndex && externalMediaDirHandle) {
    extIndex = await indexDirectoryMediaFiles(externalMediaDirHandle, { maxDepth: 6, maxFiles: 8000 });
  }

  let anyReady = false;
  let sawEncrypted = false;
  const allMissing = [];
  const allMissingAudio = [];
  let hasEffectsOrTransitions = false;
  let totalAudioCues = 0;
  let firstDraftMeta = null;

  for (const tl of sample) {
    const res = await extractLocalDraftEpisodeClips(
      rootDirHandle,
      projectName,
      tl.id,
      tl.name,
      fallbackDataEpisodes,
      getFilteredEpisodeClipsFn,
      { externalMediaDirHandle, cachedExtIndex: extIndex, cachedProjectIndex: projIndex, allowRawFallback }
    );
    if (res.clips && res.clips.length) {
      anyReady = true;
      if (!firstDraftMeta && res.draftMeta) firstDraftMeta = res.draftMeta;
      if (res.draftMeta && res.draftMeta.hasEffectsOrTransitions) hasEffectsOrTransitions = true;
      if (Array.isArray(res.audioCues)) totalAudioCues += res.audioCues.length;
      if (Array.isArray(res.missingAudioPaths)) allMissingAudio.push(...res.missingAudioPaths);
    } else {
      if (res.encryptedDraft) sawEncrypted = true;
      if (Array.isArray(res.missingPaths)) allMissing.push(...res.missingPaths);
    }
  }

  const dedupMissingAudio = Array.from(new Set(allMissingAudio)).slice(0, 5);

  if (anyReady) {
    return {
      ready: true,
      needsMediaDirAuth: false,
      encryptedDraft: false,
      suggestedRootHint: "",
      missingSamplePaths: [],
      missingAudioPaths: dedupMissingAudio,
      suggestedAudioRootHint: inferCommonParentDirHint(dedupMissingAudio),
      hasEffectsOrTransitions,
      audioCueCount: totalAudioCues,
      draftMeta: firstDraftMeta,
      projIndex,
      extIndex
    };
  }

  return {
    ready: false,
    needsMediaDirAuth: allMissing.length > 0,
    encryptedDraft: sawEncrypted && allMissing.length === 0,
    suggestedRootHint: inferCommonParentDirHint(allMissing),
    missingSamplePaths: allMissing.slice(0, 3),
    missingAudioPaths: dedupMissingAudio,
    suggestedAudioRootHint: "",
    hasEffectsOrTransitions: false,
    audioCueCount: 0,
    draftMeta: null,
    projIndex,
    extIndex
  };
}
