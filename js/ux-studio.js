// Studio UX module: Hold-2x scrub, 2x/3x Zoom & Pan, 9:16 Safe Area, Frame Annotation Canvas,
// Timeline Waveform, Hover Thumbnail Preview, A-B Loop, Vocal Boost & Volume Memory, PiP & Subtitle Drag.

export function createUxStudio(ctx) {
  const {
    player,
    videoWrapEl,
    subCardEl,
    speedSel,
    showOsd,
    onPrefsPatch,
    onAnnotatedThumb,
    getSegDuration
  } = ctx;

  // 1. Temporary Hold-2x speed state
  const holdPillEl = document.getElementById("hold-speed-pill");
  let holdActive = false;
  let speedBeforeHold = 1;
  let pausedBeforeHold = false;

  function startHold2x() {
    if (holdActive || !player || player.style.display === "none") return;
    holdActive = true;
    speedBeforeHold = Number(player.playbackRate) || 1;
    pausedBeforeHold = Boolean(player.paused);
    player.playbackRate = 2;
    if (pausedBeforeHold) {
      player.play().catch(() => {});
    }
    if (holdPillEl) holdPillEl.hidden = false;
  }

  function endHold2x() {
    if (!holdActive) return;
    holdActive = false;
    if (player) {
      player.playbackRate = speedBeforeHold || 1;
      if (pausedBeforeHold && !player.paused) {
        player.pause();
      }
    }
    if (speedSel) {
      const val = String(speedBeforeHold || 1);
      if (Array.from(speedSel.options).some((o) => o.value === val)) {
        speedSel.value = val;
      }
    }
    if (holdPillEl) holdPillEl.hidden = true;
  }

  // 2. Video Zoom & Pan (1x -> 2x -> 3x -> 1x)
  const btnZoomEl = document.getElementById("btn-zoom-toggle");
  const ZOOM_LEVELS = [1, 2, 3];
  let zoomScale = 1;
  let panX = 0;
  let panY = 0;
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panOriginX = 0;
  let panOriginY = 0;

  function applyZoomTransform() {
    if (zoomScale <= 1) {
      panX = 0;
      panY = 0;
    } else if (videoWrapEl) {
      const maxX = Math.max(0, (videoWrapEl.clientWidth * (zoomScale - 1)) / 2);
      const maxY = Math.max(0, (videoWrapEl.clientHeight * (zoomScale - 1)) / 2);
      panX = Math.max(-maxX, Math.min(maxX, panX));
      panY = Math.max(-maxY, Math.min(maxY, panY));
    }
    if (player) {
      player.style.transform = zoomScale > 1
        ? `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoomScale})`
        : "";
    }
    if (videoWrapEl) {
      videoWrapEl.classList.toggle("zoomed", zoomScale > 1);
    }
    if (btnZoomEl) {
      btnZoomEl.textContent = `🔍 ${zoomScale}x`;
      btnZoomEl.classList.toggle("active", zoomScale > 1);
    }
  }

  function cycleZoom() {
    const idx = ZOOM_LEVELS.indexOf(zoomScale);
    zoomScale = ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length];
    if (zoomScale === 1) {
      panX = 0;
      panY = 0;
    }
    applyZoomTransform();
    showOsd(zoomScale > 1 ? `🔍 画面放大 ${zoomScale}x（可按住拖拽平移，双击复原）` : "🔍 已恢复 1x 原比例");
  }

  function resetZoom(silent = false) {
    if (zoomScale === 1 && panX === 0 && panY === 0) return;
    zoomScale = 1;
    panX = 0;
    panY = 0;
    applyZoomTransform();
    if (!silent) showOsd("🔍 已恢复 1x 原比例");
  }

  if (videoWrapEl) {
    videoWrapEl.addEventListener("pointerdown", (e) => {
      if (zoomScale <= 1 || e.button !== 0) return;
      if (e.target !== player && e.target !== videoWrapEl) return;
      panning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panOriginX = panX;
      panOriginY = panY;
      videoWrapEl.classList.add("panning");
    });
    window.addEventListener("pointermove", (e) => {
      if (!panning) return;
      panX = panOriginX + (e.clientX - panStartX);
      panY = panOriginY + (e.clientY - panStartY);
      applyZoomTransform();
    });
    window.addEventListener("pointerup", () => {
      if (!panning) return;
      panning = false;
      videoWrapEl.classList.remove("panning");
    });
    videoWrapEl.addEventListener("dblclick", (e) => {
      if (zoomScale > 1 && (e.target === player || e.target === videoWrapEl)) {
        resetZoom(false);
      }
    });
  }

  // 3. 9:16 Safe Area Overlay (TikTok / Reels / ReelShort)
  const safeOverlayEl = document.getElementById("safe-area-overlay");
  const btnSafeEl = document.getElementById("btn-safe-area");
  let safeAreaVisible = false;

  function setSafeArea(enabled) {
    safeAreaVisible = Boolean(enabled);
    if (safeOverlayEl) safeOverlayEl.hidden = !safeAreaVisible;
    if (btnSafeEl) btnSafeEl.classList.toggle("active", safeAreaVisible);
  }

  // 4. Frame Annotation Canvas Modal
  const annotateModalEl = document.getElementById("annotate-modal");
  const annotateCanvasEl = document.getElementById("annotate-canvas");
  const btnAnnSaveEl = document.getElementById("btn-annotate-save");
  const btnAnnUndoEl = document.getElementById("btn-annotate-undo");
  const btnAnnClearEl = document.getElementById("btn-annotate-clear");
  const btnAnnCloseEl = document.getElementById("btn-close-annotate");

  let annBaseImg = null;
  let annTool = "rect";
  let annColor = "#ef4444";
  let annStrokes = [];
  let annDrawing = false;
  let annCurStroke = null;

  function redrawAnnotation(previewStroke = null) {
    if (!annotateCanvasEl || !annBaseImg) return;
    const c2d = annotateCanvasEl.getContext("2d");
    if (!c2d) return;
    c2d.clearRect(0, 0, annotateCanvasEl.width, annotateCanvasEl.height);
    c2d.drawImage(annBaseImg, 0, 0, annotateCanvasEl.width, annotateCanvasEl.height);

    const all = previewStroke ? [...annStrokes, previewStroke] : annStrokes;
    for (const s of all) {
      c2d.save();
      c2d.strokeStyle = s.color || "#ef4444";
      c2d.fillStyle = s.color || "#ef4444";
      c2d.lineWidth = 3.5;
      c2d.lineCap = "round";
      c2d.lineJoin = "round";
      if (s.tool === "rect") {
        c2d.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      } else if (s.tool === "arrow") {
        c2d.beginPath();
        c2d.moveTo(s.x0, s.y0);
        c2d.lineTo(s.x1, s.y1);
        c2d.stroke();
        const angle = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
        const headLen = 14;
        c2d.beginPath();
        c2d.moveTo(s.x1, s.y1);
        c2d.lineTo(s.x1 - headLen * Math.cos(angle - Math.PI / 6), s.y1 - headLen * Math.sin(angle - Math.PI / 6));
        c2d.lineTo(s.x1 - headLen * Math.cos(angle + Math.PI / 6), s.y1 - headLen * Math.sin(angle + Math.PI / 6));
        c2d.closePath();
        c2d.fill();
      } else if (s.tool === "pen" && Array.isArray(s.pts) && s.pts.length > 1) {
        c2d.beginPath();
        c2d.moveTo(s.pts[0].x, s.pts[0].y);
        for (let i = 1; i < s.pts.length; i++) {
          c2d.lineTo(s.pts[i].x, s.pts[i].y);
        }
        c2d.stroke();
      }
      c2d.restore();
    }
  }

  function openAnnotateModal() {
    if (!annotateModalEl || !annotateCanvasEl) return false;
    if (!player || player.style.display === "none" || !player.videoWidth || !player.videoHeight) {
      showOsd("⚠️ 请先加载并显示视频再圈注画面");
      return false;
    }
    if (!player.paused) player.pause();
    const maxW = 720;
    const scale = Math.min(1, maxW / player.videoWidth);
    const w = Math.max(160, Math.round(player.videoWidth * scale));
    const h = Math.max(120, Math.round(player.videoHeight * scale));
    annotateCanvasEl.width = w;
    annotateCanvasEl.height = h;
    const snapCanvas = document.createElement("canvas");
    snapCanvas.width = w;
    snapCanvas.height = h;
    const snapCtx = snapCanvas.getContext("2d");
    if (!snapCtx) return false;
    snapCtx.drawImage(player, 0, 0, w, h);
    annBaseImg = snapCanvas;
    annStrokes = [];
    annCurStroke = null;
    redrawAnnotation();
    annotateModalEl.hidden = false;
    return true;
  }

  if (annotateCanvasEl) {
    const getPos = (e) => {
      const r = annotateCanvasEl.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / Math.max(1, r.width)) * annotateCanvasEl.width,
        y: ((e.clientY - r.top) / Math.max(1, r.height)) * annotateCanvasEl.height
      };
    };
    annotateCanvasEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      try { annotateCanvasEl.setPointerCapture(e.pointerId); } catch (_err) {}
      const pt = getPos(e);
      annDrawing = true;
      annCurStroke = annTool === "pen"
        ? { tool: "pen", color: annColor, pts: [pt] }
        : { tool: annTool, color: annColor, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
      redrawAnnotation(annCurStroke);
    });
    annotateCanvasEl.addEventListener("pointermove", (e) => {
      if (!annDrawing || !annCurStroke) return;
      const pt = getPos(e);
      if (annCurStroke.tool === "pen") {
        annCurStroke.pts.push(pt);
      } else {
        annCurStroke.x1 = pt.x;
        annCurStroke.y1 = pt.y;
      }
      redrawAnnotation(annCurStroke);
    });
    const finishStroke = () => {
      if (!annDrawing || !annCurStroke) return;
      annDrawing = false;
      annStrokes.push(annCurStroke);
      annCurStroke = null;
      redrawAnnotation();
    };
    annotateCanvasEl.addEventListener("pointerup", finishStroke);
    annotateCanvasEl.addEventListener("pointercancel", finishStroke);
  }

  document.querySelectorAll("[data-ann-tool]").forEach((btn) => {
    btn.onclick = () => {
      annTool = btn.dataset.annTool || "rect";
      document.querySelectorAll("[data-ann-tool]").forEach((b) => b.classList.toggle("active", b === btn));
    };
  });
  document.querySelectorAll("[data-ann-color]").forEach((btn) => {
    btn.onclick = () => {
      annColor = btn.dataset.annColor || "#ef4444";
      document.querySelectorAll("[data-ann-color]").forEach((b) => b.classList.toggle("active", b === btn));
    };
  });
  if (btnAnnUndoEl) {
    btnAnnUndoEl.onclick = () => {
      annStrokes.pop();
      redrawAnnotation();
    };
  }
  if (btnAnnClearEl) {
    btnAnnClearEl.onclick = () => {
      annStrokes = [];
      redrawAnnotation();
    };
  }
  if (btnAnnCloseEl) {
    btnAnnCloseEl.onclick = () => { if (annotateModalEl) annotateModalEl.hidden = true; };
  }
  if (annotateModalEl) {
    annotateModalEl.onclick = (e) => {
      if (e.target === annotateModalEl) annotateModalEl.hidden = true;
    };
  }
  if (btnAnnSaveEl) {
    btnAnnSaveEl.onclick = () => {
      if (!annotateCanvasEl) return;
      redrawAnnotation();
      let dataUrl = "";
      try {
        dataUrl = annotateCanvasEl.toDataURL("image/jpeg", 0.85);
      } catch (_err) {
        dataUrl = "";
      }
      if (annotateModalEl) annotateModalEl.hidden = true;
      if (dataUrl && onAnnotatedThumb) onAnnotatedThumb(dataUrl);
    };
  }

  // 5. Audio Waveform Overlay on #timeline-waveform-canvas
  const waveCanvasEl = document.getElementById("timeline-waveform-canvas");
  const waveCache = new Map();
  let waveTaskSeq = 0;

  function drawWaveformPeaks(peaks) {
    if (!waveCanvasEl) return;
    const w = Math.max(100, waveCanvasEl.clientWidth || 300);
    const h = Math.max(12, waveCanvasEl.clientHeight || 18);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    waveCanvasEl.width = Math.round(w * dpr);
    waveCanvasEl.height = Math.round(h * dpr);
    const c2d = waveCanvasEl.getContext("2d");
    if (!c2d) return;
    c2d.clearRect(0, 0, waveCanvasEl.width, waveCanvasEl.height);
    if (!peaks || !peaks.length) return;

    c2d.fillStyle = "rgba(148, 163, 184, 0.36)";
    const count = peaks.length;
    const step = waveCanvasEl.width / count;
    const barW = Math.max(1, step * 0.62);
    const midY = waveCanvasEl.height / 2;
    for (let i = 0; i < count; i++) {
      const barH = Math.max(1.5 * dpr, peaks[i] * (waveCanvasEl.height - 2 * dpr));
      const x = i * step + (step - barW) / 2;
      c2d.fillRect(x, midY - barH / 2, barW, barH);
    }
  }

  function clearWaveform() {
    waveTaskSeq++;
    drawWaveformPeaks(null);
  }

  async function loadWaveformForFile(file, cacheKey) {
    if (!waveCanvasEl || !file) {
      clearWaveform();
      return;
    }
    const token = ++waveTaskSeq;
    if (cacheKey && waveCache.has(cacheKey)) {
      drawWaveformPeaks(waveCache.get(cacheKey));
      return;
    }
    drawWaveformPeaks(null);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    let ctxAudio = null;
    try {
      const buf = await file.arrayBuffer();
      if (token !== waveTaskSeq) return;
      ctxAudio = new AudioCtx();
      const decoded = await ctxAudio.decodeAudioData(buf);
      if (token !== waveTaskSeq) return;
      const ch = decoded.numberOfChannels > 0 ? decoded.getChannelData(0) : null;
      if (!ch || !ch.length) return;
      const bins = 150;
      const peaks = new Float32Array(bins);
      const stride = Math.max(1, Math.floor(ch.length / bins));
      const sampleStep = Math.max(1, Math.floor(stride / 24));
      let globalMax = 0.001;
      for (let b = 0; b < bins; b++) {
        const start = b * stride;
        const end = Math.min(ch.length, start + stride);
        let peak = 0;
        for (let i = start; i < end; i += sampleStep) {
          const av = ch[i] < 0 ? -ch[i] : ch[i];
          if (av > peak) peak = av;
        }
        peaks[b] = peak;
        if (peak > globalMax) globalMax = peak;
      }
      for (let b = 0; b < bins; b++) {
        peaks[b] = Math.min(1, peaks[b] / globalMax);
      }
      if (cacheKey) {
        if (waveCache.size >= 24) {
          const firstKey = waveCache.keys().next().value;
          waveCache.delete(firstKey);
        }
        waveCache.set(cacheKey, peaks);
      }
      if (token === waveTaskSeq) drawWaveformPeaks(peaks);
    } catch (_err) {
      if (token === waveTaskSeq) drawWaveformPeaks(null);
    } finally {
      if (ctxAudio) {
        try { await ctxAudio.close(); } catch (_e) {}
      }
    }
  }

  // 6. Hover Thumbnail Preview on Timeline
  const thumbCanvasEl = document.getElementById("timeline-thumb-canvas");
  const thumbCache = new Map();
  let thumbProbeVideo = null;
  let thumbLastReqMs = 0;
  let thumbSeekTimer = null;
  let thumbBusy = false;
  let thumbPendingSrc = "";
  let thumbPendingTime = 0;

  function hideHoverThumb() {
    if (thumbSeekTimer) {
      clearTimeout(thumbSeekTimer);
      thumbSeekTimer = null;
    }
    if (thumbCanvasEl) thumbCanvasEl.hidden = true;
  }

  function renderThumbImage(imgEl) {
    if (!thumbCanvasEl || !imgEl) return;
    const ctx2 = thumbCanvasEl.getContext("2d");
    if (!ctx2) return;
    ctx2.drawImage(imgEl, 0, 0, thumbCanvasEl.width, thumbCanvasEl.height);
    thumbCanvasEl.hidden = false;
  }

  function pumpThumbSeek() {
    if (thumbBusy || !thumbPendingSrc || !thumbCanvasEl) return;
    const src = thumbPendingSrc;
    const t = thumbPendingTime;
    const bucket = Math.round(t * 2) / 2;
    const cacheKey = `${src}::${bucket}`;
    if (thumbCache.has(cacheKey)) {
      renderThumbImage(thumbCache.get(cacheKey));
      return;
    }
    if (!thumbProbeVideo) {
      thumbProbeVideo = document.createElement("video");
      thumbProbeVideo.muted = true;
      thumbProbeVideo.playsInline = true;
      thumbProbeVideo.preload = "metadata";
    }
    thumbBusy = true;
    const captureFromProbe = () => {
      try {
        const off = document.createElement("canvas");
        off.width = thumbCanvasEl.width || 128;
        off.height = thumbCanvasEl.height || 72;
        const c2 = off.getContext("2d");
        if (c2 && thumbProbeVideo.videoWidth && thumbProbeVideo.videoHeight) {
          c2.drawImage(thumbProbeVideo, 0, 0, off.width, off.height);
          if (thumbCache.size >= 40) {
            const first = thumbCache.keys().next().value;
            thumbCache.delete(first);
          }
          thumbCache.set(cacheKey, off);
          renderThumbImage(off);
        }
      } catch (_err) {}
      thumbBusy = false;
    };

    const doSeek = () => {
      const onSeeked = () => {
        thumbProbeVideo.removeEventListener("seeked", onSeeked);
        captureFromProbe();
      };
      thumbProbeVideo.addEventListener("seeked", onSeeked, { once: true });
      try {
        thumbProbeVideo.currentTime = Math.max(0, t);
      } catch (_err) {
        thumbBusy = false;
      }
    };

    if (thumbProbeVideo.src !== src) {
      thumbProbeVideo.src = src;
      thumbProbeVideo.addEventListener("loadeddata", doSeek, { once: true });
    } else if (thumbProbeVideo.readyState >= 1) {
      doSeek();
    } else {
      thumbProbeVideo.addEventListener("loadeddata", doSeek, { once: true });
    }
  }

  function requestHoverThumb(videoSrc, timeSec) {
    if (!thumbCanvasEl || !videoSrc) {
      hideHoverThumb();
      return;
    }
    const bucket = Math.round(timeSec * 2) / 2;
    const cacheKey = `${videoSrc}::${bucket}`;
    if (thumbCache.has(cacheKey)) {
      renderThumbImage(thumbCache.get(cacheKey));
      return;
    }
    thumbPendingSrc = videoSrc;
    thumbPendingTime = timeSec;
    const now = performance.now();
    if (now - thumbLastReqMs >= 120) {
      thumbLastReqMs = now;
      pumpThumbSeek();
    } else {
      if (thumbSeekTimer) clearTimeout(thumbSeekTimer);
      thumbSeekTimer = setTimeout(() => {
        thumbLastReqMs = performance.now();
        pumpThumbSeek();
      }, 120);
    }
  }

  // 7. A-B Loop
  const abRangeEl = document.getElementById("timeline-ab-range");
  const btnAbLoopEl = document.getElementById("btn-loop-ab");
  let loopA = null;
  let loopB = null;

  function renderAbRange() {
    const dur = getSegDuration ? getSegDuration() : (player && player.duration) || 10;
    if (abRangeEl) {
      if (loopA !== null && loopB !== null && dur > 0) {
        const leftPct = Math.max(0, Math.min(100, (loopA / dur) * 100));
        const rightPct = Math.max(leftPct + 0.5, Math.min(100, (loopB / dur) * 100));
        abRangeEl.hidden = false;
        abRangeEl.style.left = `${leftPct.toFixed(2)}%`;
        abRangeEl.style.width = `${(rightPct - leftPct).toFixed(2)}%`;
      } else if (loopA !== null && dur > 0) {
        const leftPct = Math.max(0, Math.min(99, (loopA / dur) * 100));
        abRangeEl.hidden = false;
        abRangeEl.style.left = `${leftPct.toFixed(2)}%`;
        abRangeEl.style.width = "1.2%";
      } else {
        abRangeEl.hidden = true;
      }
    }
    if (btnAbLoopEl) {
      if (loopA !== null && loopB !== null) {
        btnAbLoopEl.textContent = `🔁 ${loopA.toFixed(1)}-${loopB.toFixed(1)}s`;
        btnAbLoopEl.classList.add("active");
      } else if (loopA !== null) {
        btnAbLoopEl.textContent = `🔁 A:${loopA.toFixed(1)}s…`;
        btnAbLoopEl.classList.add("active");
      } else {
        btnAbLoopEl.textContent = "🔁 A-B";
        btnAbLoopEl.classList.remove("active");
      }
    }
  }

  function clearAbLoop(silent = false) {
    if (loopA === null && loopB === null) return;
    loopA = null;
    loopB = null;
    renderAbRange();
    if (!silent) showOsd("🔁 已取消 A-B 区间循环");
  }

  function setLoopPointA() {
    if (!player || player.style.display === "none") return;
    loopA = Number((player.currentTime || 0).toFixed(2));
    if (loopB !== null && loopB <= loopA + 0.25) loopB = null;
    renderAbRange();
    showOsd(`🔁 已设循环起点 A = ${loopA.toFixed(2)}s`);
  }

  function setLoopPointB() {
    if (!player || player.style.display === "none") return;
    const t = Number((player.currentTime || 0).toFixed(2));
    if (loopA === null) loopA = Math.max(0, Number((t - 1.5).toFixed(2)));
    if (t < loopA) {
      loopB = loopA;
      loopA = t;
    } else {
      loopB = Math.max(loopA + 0.3, t);
    }
    renderAbRange();
    showOsd(`🔁 已开启 A-B 区间循环：${loopA.toFixed(2)}s → ${loopB.toFixed(2)}s`);
  }

  function handleAbLoopClick() {
    if (loopA === null) setLoopPointA();
    else if (loopB === null) setLoopPointB();
    else clearAbLoop(false);
  }

  function checkAbLoopTick() {
    if (loopA === null || loopB === null || !player) return;
    if (!player.paused && (player.currentTime || 0) >= loopB) {
      player.currentTime = loopA;
    }
  }

  // 8. Volume persistence + Lazy Web Audio Vocal Boost
  const btnVocalBoostEl = document.getElementById("btn-vocal-boost");
  let vocalBoostEnabled = false;
  let audioCtx = null;
  let mediaSrcNode = null;
  let hpFilterNode = null;
  let vocalPeakNode = null;

  function ensureAudioEnhancerGraph() {
    if (audioCtx || !player) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      audioCtx = new AudioCtx();
      mediaSrcNode = audioCtx.createMediaElementSource(player);
      hpFilterNode = audioCtx.createBiquadFilter();
      hpFilterNode.type = "highpass";
      hpFilterNode.frequency.value = 10;
      vocalPeakNode = audioCtx.createBiquadFilter();
      vocalPeakNode.type = "peaking";
      vocalPeakNode.frequency.value = 3000;
      vocalPeakNode.Q.value = 1.2;
      vocalPeakNode.gain.value = 0;
      mediaSrcNode.connect(hpFilterNode);
      hpFilterNode.connect(vocalPeakNode);
      vocalPeakNode.connect(audioCtx.destination);
      return true;
    } catch (_err) {
      audioCtx = null;
      return false;
    }
  }

  function setVocalBoost(enabled) {
    vocalBoostEnabled = Boolean(enabled);
    if (btnVocalBoostEl) btnVocalBoostEl.classList.toggle("active", vocalBoostEnabled);
    if (vocalBoostEnabled) {
      const ok = ensureAudioEnhancerGraph();
      if (ok && audioCtx) {
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        if (hpFilterNode) hpFilterNode.frequency.value = 140;
        if (vocalPeakNode) vocalPeakNode.gain.value = 5.5;
      }
    } else if (audioCtx) {
      if (hpFilterNode) hpFilterNode.frequency.value = 10;
      if (vocalPeakNode) vocalPeakNode.gain.value = 0;
    }
  }

  function initAudioMemory(initialPrefs) {
    if (!player) return;
    const vol = Math.max(0, Math.min(1, Number(initialPrefs && initialPrefs.volume != null ? initialPrefs.volume : 1)));
    const muted = Boolean(initialPrefs && initialPrefs.muted);
    player.volume = vol;
    player.muted = muted;
    if (initialPrefs && initialPrefs.vocalBoost) {
      vocalBoostEnabled = true;
      if (btnVocalBoostEl) btnVocalBoostEl.classList.add("active");
    }
    player.addEventListener("volumechange", () => {
      if (onPrefsPatch) {
        onPrefsPatch({ volume: Number((player.volume ?? 1).toFixed(2)), muted: Boolean(player.muted) }, true);
      }
    });
  }

  // 9. Picture-in-Picture
  async function togglePiP() {
    if (!player || player.style.display === "none") return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        showOsd("🗗 已退出画中画");
      } else if (typeof player.requestPictureInPicture === "function") {
        await player.requestPictureInPicture();
        showOsd("🗗 已开启悬浮画中画小窗");
      } else {
        showOsd("⚠️ 当前浏览器暂不支持画中画");
      }
    } catch (err) {
      showOsd(`⚠️ 画中画开启失败：${err.message || err}`);
    }
  }

  // 10. Free-Drag Subtitle Repositioning
  function initSubtitleDrag(getCurOffsets) {
    if (!subCardEl) return;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseX = 0;
    let baseY = 0;

    subCardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();
      const cur = getCurOffsets ? getCurOffsets() : { x: 0, y: 0 };
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      baseX = Number(cur.x || 0);
      baseY = Number(cur.y || 0);
      subCardEl.classList.add("dragging");
      try { subCardEl.setPointerCapture(e.pointerId); } catch (_err) {}
    });
    subCardEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = Math.max(-360, Math.min(360, Math.round(baseX + (e.clientX - startX))));
      const dy = Math.max(-280, Math.min(200, Math.round(baseY + (e.clientY - startY))));
      document.documentElement.style.setProperty("--sub-offset-x", `${dx}px`);
      document.documentElement.style.setProperty("--sub-offset-y", `${dy}px`);
      subCardEl.dataset.dragX = String(dx);
      subCardEl.dataset.dragY = String(dy);
    });
    const finishSubDrag = () => {
      if (!dragging) return;
      dragging = false;
      subCardEl.classList.remove("dragging");
      const dx = Number(subCardEl.dataset.dragX ?? baseX);
      const dy = Number(subCardEl.dataset.dragY ?? baseY);
      if (onPrefsPatch) onPrefsPatch({ subDragOffsetX: dx, subDragOffsetY: dy });
    };
    subCardEl.addEventListener("pointerup", finishSubDrag);
    subCardEl.addEventListener("pointercancel", finishSubDrag);
  }

  return {
    startHold2x,
    endHold2x,
    cycleZoom,
    resetZoom,
    setSafeArea,
    isSafeAreaVisible: () => safeAreaVisible,
    openAnnotateModal,
    loadWaveformForFile,
    clearWaveform,
    requestHoverThumb,
    hideHoverThumb,
    handleAbLoopClick,
    setLoopPointA,
    setLoopPointB,
    clearAbLoop,
    renderAbRange,
    checkAbLoopTick,
    setVocalBoost,
    isVocalBoostEnabled: () => vocalBoostEnabled,
    initAudioMemory,
    togglePiP,
    initSubtitleDrag
  };
}
