// Studio Motion & Progressive Disclosure Controller (v13.0)
// Pure non-destructive UI layer: keeps all original app.js DOM IDs intact while adding
// Apple-style hover/click popovers, mask-reveal drawers, horizontal filmstrip rail,
// subtle scroll/entrance motion, and prefers-reduced-motion compliance.

(function initStudioMotion() {
  const prefersReduced = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ===== 1. Hover/Click Mega-Popovers (Header & Controls Tools) =====
  const popWraps = Array.from(document.querySelectorAll(".studio-pop-wrap"));
  let pinnedWrap = null;
  const openTimers = new WeakMap();
  const closeTimers = new WeakMap();

  function clearWrapTimers(wrap) {
    clearTimeout(openTimers.get(wrap));
    clearTimeout(closeTimers.get(wrap));
  }

  function closeAllPopovers(exceptWrap = null) {
    for (const w of popWraps) {
      if (w === exceptWrap) continue;
      clearWrapTimers(w);
      w.classList.remove("is-open", "is-pinned");
      const btn = w.querySelector("[data-pop-trigger]");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
    if (!exceptWrap) pinnedWrap = null;
  }

  function openPopover(wrap, pin = false) {
    if (!wrap) return;
    closeAllPopovers(wrap);
    clearWrapTimers(wrap);
    wrap.classList.add("is-open");
    if (pin) {
      wrap.classList.add("is-pinned");
      pinnedWrap = wrap;
    }
    const btn = wrap.querySelector("[data-pop-trigger]");
    if (btn) btn.setAttribute("aria-expanded", "true");
  }

  for (const wrap of popWraps) {
    const trigger = wrap.querySelector("[data-pop-trigger]");
    const panel = wrap.querySelector(".studio-popover");
    if (!trigger || !panel) continue;

    wrap.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "touch") return;
      if (pinnedWrap && pinnedWrap !== wrap) return;
      clearWrapTimers(wrap);
      openTimers.set(
        wrap,
        setTimeout(() => openPopover(wrap, false), 115)
      );
    });

    wrap.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch") return;
      if (wrap.classList.contains("is-pinned")) return;
      clearWrapTimers(wrap);
      closeTimers.set(
        wrap,
        setTimeout(() => {
          wrap.classList.remove("is-open");
          trigger.setAttribute("aria-expanded", "false");
        }, 210)
      );
    });

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpenPinned = wrap.classList.contains("is-open") && wrap.classList.contains("is-pinned");
      if (isOpenPinned) {
        closeAllPopovers();
      } else {
        openPopover(wrap, true);
      }
    });

    panel.addEventListener("click", (e) => {
      e.stopPropagation();
      // Keep selects and checkboxes interactive without closing the popover
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "SELECT" || tag === "OPTION" || tag === "INPUT" || tag === "LABEL") return;
      // Close popover automatically after clicking an action button (e.g. Open Folder / Batch Export)
      if (e.target?.closest("button") && wrap.dataset.closeOnAction !== "false") {
        setTimeout(() => closeAllPopovers(), 60);
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target?.closest?.(".studio-pop-wrap")) {
      closeAllPopovers();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllPopovers();
  });

  // ===== 2. Live Summary Sync for Header Sub Capsule & Tools Active Dot =====
  const subModeSel = document.getElementById("sub-mode");
  const speedSel = document.getElementById("speed-sel");
  const subSummaryEl = document.getElementById("hd-sub-summary");
  const subTriggerBtn = document.querySelector('[data-pop="sub"] [data-pop-trigger]');

  function syncSubSummary() {
    if (!subSummaryEl) return;
    const modeLabelMap = { bilingual: "双语", zh: "仅译文", off: "关字幕" };
    const modeTxt = modeLabelMap[subModeSel?.value] || "双语";
    const spdTxt = speedSel?.value ? `${speedSel.value}x` : "1.0x";
    subSummaryEl.textContent = `${modeTxt} · ${spdTxt}`;
    if (subTriggerBtn) {
      subTriggerBtn.classList.toggle("has-active-state", subModeSel?.value === "off" || Number(speedSel?.value || 1) !== 1);
    }
  }
  subModeSel?.addEventListener("change", syncSubSummary);
  speedSel?.addEventListener("change", syncSubSummary);
  syncSubSummary();

  const toolsDotEl = document.getElementById("studio-tools-active-dot");
  const toolsTriggerBtn = document.getElementById("btn-studio-tools-pop");
  const loopOneChk = document.getElementById("loop-one");
  const crossEpChk = document.getElementById("cross-ep");
  const btnAbEl = document.getElementById("btn-loop-ab");
  const btnZoomEl = document.getElementById("btn-zoom-toggle");
  const btnSafeEl = document.getElementById("btn-safe-area");
  const btnVocalEl = document.getElementById("btn-vocal-boost");

  function syncToolsIndicator() {
    const active = Boolean(
      loopOneChk?.checked ||
      crossEpChk?.checked ||
      btnAbEl?.classList.contains("active") ||
      btnZoomEl?.classList.contains("active") ||
      btnSafeEl?.classList.contains("active") ||
      btnVocalEl?.classList.contains("active")
    );
    if (toolsDotEl) toolsDotEl.hidden = !active;
    if (toolsTriggerBtn) toolsTriggerBtn.classList.toggle("has-active-state", active);
  }

  for (const el of [loopOneChk, crossEpChk]) {
    el?.addEventListener("change", syncToolsIndicator);
  }
  const toolClassObs = new MutationObserver(syncToolsIndicator);
  for (const el of [btnAbEl, btnZoomEl, btnSafeEl, btnVocalEl]) {
    if (el) toolClassObs.observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  syncToolsIndicator();

  // ===== 3. Left Sidebar Subtraction: Collapsible Library Drawer + Sidebar Toggle =====
  const emptyStateEl = document.getElementById("empty-state");
  const libDrawerBody = document.getElementById("lib-drawer-body");
  const btnToggleLibDrawer = document.getElementById("btn-toggle-lib-drawer");
  const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
  let libDrawerManual = null; // null = auto (open when empty, collapsed when drama loaded)

  function applyDramaState() {
    const hasDrama = emptyStateEl ? emptyStateEl.style.display === "none" : false;
    document.body.classList.toggle("has-drama", hasDrama);
    const shouldOpen = libDrawerManual !== null ? libDrawerManual : !hasDrama;
    if (libDrawerBody) libDrawerBody.classList.toggle("is-collapsed", !shouldOpen);
    if (btnToggleLibDrawer) {
      btnToggleLibDrawer.textContent = shouldOpen ? "收起 ▴" : "展开 ▾";
      btnToggleLibDrawer.setAttribute("aria-expanded", String(shouldOpen));
    }
  }

  btnToggleLibDrawer?.addEventListener("click", () => {
    const isCollapsed = libDrawerBody?.classList.contains("is-collapsed");
    libDrawerManual = Boolean(isCollapsed);
    applyDramaState();
  });

  btnToggleSidebar?.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("sidebar-collapsed");
    btnToggleSidebar.classList.toggle("active-toggle", collapsed);
    btnToggleSidebar.title = collapsed ? "展开左侧分集目录" : "收起左侧分集目录以放大视频区";
  });

  if (emptyStateEl) {
    new MutationObserver(() => {
      // Reset manual pin when transitioning from empty -> loaded so episode list gets full space
      const hasDrama = emptyStateEl.style.display === "none";
      if (hasDrama && libDrawerManual === null) {
        applyDramaState();
      } else {
        applyDramaState();
      }
    }).observe(emptyStateEl, { attributes: true, attributeFilter: ["style"] });
  }
  applyDramaState();

  // Also temporarily expand library drawer on dragenter over sidebar
  const sidebarEl = document.querySelector(".sidebar");
  sidebarEl?.addEventListener("dragenter", () => {
    if (libDrawerBody?.classList.contains("is-collapsed")) {
      libDrawerManual = true;
      applyDramaState();
    }
  });

  // ===== 4. Horizontal Scroll Rail (#seg-list) Wheel Mapping & Auto-Center =====
  const segListEl = document.getElementById("seg-list");
  if (segListEl) {
    segListEl.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && segListEl.scrollWidth > segListEl.clientWidth) {
          e.preventDefault();
          segListEl.scrollLeft += e.deltaY * 1.15;
        }
      },
      { passive: false }
    );

    const centerActiveSeg = () => {
      const act = segListEl.querySelector(".seg-item.active");
      if (!act) return;
      const targetLeft = act.offsetLeft - segListEl.clientWidth / 2 + act.clientWidth / 2;
      segListEl.scrollTo({ left: Math.max(0, targetLeft), behavior: prefersReduced() ? "auto" : "smooth" });
    };

    new MutationObserver(() => {
      requestAnimationFrame(centerActiveSeg);
    }).observe(segListEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  // ===== 5. Shortcuts Footer & Regen Quick-Chips Toggles =====
  const btnToggleShortcutsBar = document.getElementById("btn-toggle-shortcuts-bar");
  const shortcutsHintEl = document.getElementById("shortcuts-hint");
  btnToggleShortcutsBar?.addEventListener("click", () => {
    if (!shortcutsHintEl) return;
    const nextHidden = !shortcutsHintEl.hidden;
    shortcutsHintEl.hidden = nextHidden;
    btnToggleShortcutsBar.textContent = nextHidden ? "⌨️ 快捷键提示 (/) ▾" : "⌨️ 快捷键提示 ▴";
  });

  const btnToggleRegenChips = document.getElementById("btn-toggle-regen-chips");
  const regenChipsEl = document.getElementById("regen-chips");
  btnToggleRegenChips?.addEventListener("click", () => {
    if (!regenChipsEl) return;
    const nextHidden = !regenChipsEl.hidden;
    regenChipsEl.hidden = nextHidden;
    btnToggleRegenChips.textContent = nextHidden ? "+ 快捷标签 ▾" : "+ 快捷标签 ▴";
    btnToggleRegenChips.classList.toggle("is-active", !nextHidden);
  });

  // ===== 6. Subtle Ambient Welcome Glow (Empty State Only, Zero Play Interference) =====
  if (emptyStateEl && !prefersReduced()) {
    emptyStateEl.addEventListener("pointermove", (e) => {
      if (emptyStateEl.style.display === "none") return;
      const rect = emptyStateEl.getBoundingClientRect();
      const px = (((e.clientX - rect.left) / Math.max(1, rect.width)) * 100).toFixed(1);
      const py = (((e.clientY - rect.top) / Math.max(1, rect.height)) * 100).toFixed(1);
      emptyStateEl.style.setProperty("--mx", `${px}%`);
      emptyStateEl.style.setProperty("--my", `${py}%`);
    });
  }

  // ===== 7. Lightweight Stagger Reveal Observer for Ep / Dlg / Guide Cards =====
  if ("IntersectionObserver" in window && !prefersReduced()) {
    const revealObs = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            en.target.classList.add("is-revealed");
            revealObs.unobserve(en.target);
          }
        }
      },
      { threshold: 0.05 }
    );

    const watchContainer = (rootEl, selector) => {
      if (!rootEl) return;
      new MutationObserver(() => {
        rootEl.querySelectorAll(selector).forEach((el) => {
          if (!el.dataset.revealBound) {
            el.dataset.revealBound = "1";
            el.classList.add("reveal-item");
            revealObs.observe(el);
            setTimeout(() => el.classList.add("is-revealed"), 180);
          }
        });
      }).observe(rootEl, { childList: true });
    };

    watchContainer(document.getElementById("ep-list"), ".ep-item");
    watchContainer(document.getElementById("cur-dialogues"), ".dlg-line");
    watchContainer(document.getElementById("guide-grid"), ".guide-card");
  }

  // ===== 8. Pro Studio Playback Stage & Custom Transport (v13.2) =====
  const videoWrapEl = document.querySelector(".video-wrap");
  const playerEl = document.getElementById("player");
  const ambilightCanvas = document.getElementById("stage-ambilight-canvas");
  const stageVideoFrame = document.getElementById("stage-video-frame");
  const btnStageWings = document.getElementById("btn-stage-wings");
  const btnStageAmbient = document.getElementById("btn-stage-ambient");
  const btnStagePlay = document.getElementById("btn-stage-play");
  const stagePlayRipple = document.getElementById("stage-play-ripple");
  const stageFloatHud = document.getElementById("stage-float-hud");
  const btnStageMute = document.getElementById("btn-stage-mute");
  const stageVolSlider = document.getElementById("stage-vol-slider");
  const stageVolPct = document.getElementById("stage-vol-pct");
  const btnStageFs = document.getElementById("btn-stage-fullscreen");

  if (videoWrapEl && playerEl) {
    let hudTimer = null;
    let hudHover = false;
    let clickTimer = null;
    let downPt = null;
    const AMBIENT_KEY = "drama_web_stage_ambient_v1";
    const WINGS_KEY = "drama_web_stage_wings_v1";
    let ambientEnabled = (() => {
      try {
        return localStorage.getItem(AMBIENT_KEY) !== "0";
      } catch {
        return true;
      }
    })();
    let wingsEnabled = (() => {
      try {
        return localStorage.getItem(WINGS_KEY) !== "0";
      } catch {
        return true;
      }
    })();
    let ambCtx = ambilightCanvas ? ambilightCanvas.getContext("2d", { alpha: false }) : null;
    let ambRafId = 0;
    let lastAmbDraw = 0;

    const hasPlayableMedia = () => {
      const emptyVisible =
        emptyStateEl &&
        getComputedStyle(emptyStateEl).display !== "none" &&
        !emptyStateEl.hidden;
      const src = playerEl.currentSrc || playerEl.getAttribute("src") || "";
      return Boolean(src) && playerEl.style.display !== "none" && !emptyVisible;
    };

    const isFullscreenNow = () =>
      Boolean(document.fullscreenElement || document.webkitFullscreenElement);

    const drawAmbilightFrame = () => {
      if (!ambCtx || !ambilightCanvas || !ambientEnabled || !hasPlayableMedia()) return;
      if (videoWrapEl.classList.contains("ab-active") || isFullscreenNow()) return;
      if (playerEl.readyState < 2 || !playerEl.videoWidth || !playerEl.videoHeight) return;
      try {
        ambCtx.drawImage(playerEl, 0, 0, ambilightCanvas.width, ambilightCanvas.height);
        ambilightCanvas.classList.add("is-ready");
      } catch {}
    };

    const stopAmbilightLoop = () => {
      if (ambRafId) {
        cancelAnimationFrame(ambRafId);
        ambRafId = 0;
      }
    };

    const tickAmbilight = (now) => {
      ambRafId = 0;
      if (!ambientEnabled || !hasPlayableMedia() || playerEl.paused || playerEl.ended) return;
      if (videoWrapEl.classList.contains("ab-active") || isFullscreenNow()) return;
      if (now - lastAmbDraw >= 78) {
        lastAmbDraw = now;
        drawAmbilightFrame();
      }
      ambRafId = requestAnimationFrame(tickAmbilight);
    };

    const syncAmbilightState = () => {
      videoWrapEl.classList.toggle("ambient-on", ambientEnabled);
      if (btnStageAmbient) {
        btnStageAmbient.classList.toggle("is-active", ambientEnabled);
        btnStageAmbient.setAttribute("aria-pressed", ambientEnabled ? "true" : "false");
        btnStageAmbient.title = ambientEnabled
          ? "流光环境背景：已开启（点击切换纯净暗房背景）"
          : "流光环境背景：已关闭（点击开启柔和流光去黑边）";
      }
      if (!ambientEnabled || !hasPlayableMedia()) {
        stopAmbilightLoop();
        ambilightCanvas?.classList.remove("is-ready");
        return;
      }
      drawAmbilightFrame();
      if (!playerEl.paused && !playerEl.ended && !prefersReduced()) {
        if (!ambRafId) ambRafId = requestAnimationFrame(tickAmbilight);
      } else {
        stopAmbilightLoop();
      }
    };

    const syncVideoFrameBox = () => {
      if (!stageVideoFrame) return;
      const showFrame =
        hasPlayableMedia() &&
        playerEl.videoWidth > 0 &&
        playerEl.videoHeight > 0 &&
        !videoWrapEl.classList.contains("zoomed") &&
        !videoWrapEl.classList.contains("ab-active") &&
        !isFullscreenNow();
      if (!showFrame) {
        stageVideoFrame.hidden = true;
        videoWrapEl.classList.remove("wings-visible");
        return;
      }
      const cw = videoWrapEl.clientWidth;
      const ch = videoWrapEl.clientHeight;
      if (cw <= 0 || ch <= 0) {
        stageVideoFrame.hidden = true;
        videoWrapEl.classList.remove("wings-visible");
        return;
      }
      const vr = playerEl.videoWidth / playerEl.videoHeight;
      const cr = cw / ch;
      let rw, rh;
      if (vr > cr) {
        rw = cw;
        rh = cw / vr;
      } else {
        rh = ch;
        rw = ch * vr;
      }
      const left = Math.round((cw - rw) / 2);
      const top = Math.round((ch - rh) / 2);
      stageVideoFrame.hidden = false;
      stageVideoFrame.style.left = `${left}px`;
      stageVideoFrame.style.top = `${top}px`;
      stageVideoFrame.style.width = `${Math.round(rw)}px`;
      stageVideoFrame.style.height = `${Math.round(rh)}px`;

      const sideGap = Math.floor((cw - rw) / 2);
      const showWings = wingsEnabled && sideGap >= 150;
      videoWrapEl.classList.toggle("wings-visible", showWings);
      if (showWings) {
        const wingW = Math.min(226, Math.max(130, sideGap - 22));
        videoWrapEl.style.setProperty("--wing-w", `${wingW}px`);
      }
      if (btnStageWings) {
        btnStageWings.classList.toggle("is-active", wingsEnabled);
        btnStageWings.setAttribute("aria-pressed", wingsEnabled ? "true" : "false");
        btnStageWings.title = wingsEnabled
          ? "两侧审片信息卡：已开启（点击隐藏，仅留流光背景）"
          : "两侧审片信息卡：已隐藏（点击显示快捷信息卡）";
      }
    };

    const wakeHud = (keepMs = 1900) => {
      videoWrapEl.classList.add("is-hud-active");
      clearTimeout(hudTimer);
      if (hudHover || playerEl.paused || playerEl.ended || !hasPlayableMedia()) return;
      hudTimer = setTimeout(() => {
        if (!hudHover && !playerEl.paused && !playerEl.ended) {
          videoWrapEl.classList.remove("is-hud-active");
        }
      }, keepMs);
    };

    const SVG_ICONS = {
      play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"></polygon></svg>',
      pause: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>',
      volHigh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
      volLow: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>',
      volMute: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>',
      fsEnter: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
      fsExit: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
      ripplePlay: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"></polygon></svg>',
      ripplePause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>',
      rippleFs: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>',
    };

    const syncStageMediaState = () => {
      const mediaReady = hasPlayableMedia();
      videoWrapEl.classList.toggle("has-media", mediaReady);
      const playing = mediaReady && !playerEl.paused && !playerEl.ended;
      videoWrapEl.classList.toggle("is-playing", playing);
      if (btnStagePlay) {
        const stateKey = playing ? "pause" : "play";
        if (btnStagePlay.dataset.state !== stateKey) {
          btnStagePlay.dataset.state = stateKey;
          btnStagePlay.innerHTML = SVG_ICONS[stateKey];
        }
        btnStagePlay.classList.toggle("is-playing", playing);
        btnStagePlay.setAttribute("aria-label", playing ? "暂停播放" : "开始播放");
      }
      if (!playing && mediaReady) {
        wakeHud();
      } else if (playing) {
        wakeHud(1600);
      }
      syncAmbilightState();
      syncVideoFrameBox();
    };

    const syncVolumeUi = () => {
      const vol = Number.isFinite(playerEl.volume) ? playerEl.volume : 1;
      const muted = Boolean(playerEl.muted || vol <= 0.001);
      const pct = muted ? 0 : Math.round(vol * 100);
      if (btnStageMute) {
        const volKey = muted ? "volMute" : pct < 45 ? "volLow" : "volHigh";
        if (btnStageMute.dataset.state !== volKey) {
          btnStageMute.dataset.state = volKey;
          btnStageMute.innerHTML = SVG_ICONS[volKey];
        }
        btnStageMute.classList.toggle("is-muted", muted);
      }
      if (stageVolSlider) {
        stageVolSlider.value = muted ? "0" : String(Number(vol.toFixed(2)));
        stageVolSlider.style.setProperty("--vol-pct", `${pct}%`);
      }
      if (stageVolPct) stageVolPct.textContent = `${pct}%`;
    };

    const syncFsUi = () => {
      const fs = isFullscreenNow();
      videoWrapEl.classList.toggle("is-fullscreen", fs);
      if (btnStageFs) {
        const fsKey = fs ? "fsExit" : "fsEnter";
        if (btnStageFs.dataset.state !== fsKey) {
          btnStageFs.dataset.state = fsKey;
          btnStageFs.innerHTML = SVG_ICONS[fsKey];
        }
        btnStageFs.classList.toggle("is-active", fs);
        btnStageFs.title = fs ? "退出全屏 (F / 双击画面)" : "全屏审片 (F / 双击画面)";
      }
    };

    const triggerStageRipple = (iconHtml) => {
      if (!stagePlayRipple || prefersReduced()) return;
      stagePlayRipple.innerHTML = iconHtml;
      stagePlayRipple.classList.remove("is-bursting");
      void stagePlayRipple.offsetWidth;
      stagePlayRipple.classList.add("is-bursting");
    };

    const toggleStagePlay = (withRipple = false) => {
      if (!hasPlayableMedia()) return;
      if (playerEl.paused || playerEl.ended) {
        playerEl.play().catch(() => {});
        if (withRipple) triggerStageRipple(SVG_ICONS.ripplePlay);
      } else {
        playerEl.pause();
        if (withRipple) triggerStageRipple(SVG_ICONS.ripplePause);
      }
    };

    const toggleStageFullscreen = () => {
      if (isFullscreenNow()) {
        const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
        if (exitFn) exitFn.call(document).catch(() => {});
      } else {
        const reqFn = videoWrapEl.requestFullscreen || videoWrapEl.webkitRequestFullscreen;
        if (reqFn) reqFn.call(videoWrapEl).catch(() => {});
      }
    };

    btnStagePlay?.addEventListener("click", () => toggleStagePlay(false));

    btnStageWings?.addEventListener("click", () => {
      wingsEnabled = !wingsEnabled;
      try {
        localStorage.setItem(WINGS_KEY, wingsEnabled ? "1" : "0");
      } catch {}
      syncVideoFrameBox();
    });

    btnStageAmbient?.addEventListener("click", () => {
      ambientEnabled = !ambientEnabled;
      try {
        localStorage.setItem(AMBIENT_KEY, ambientEnabled ? "1" : "0");
      } catch {}
      syncAmbilightState();
    });

    btnStageMute?.addEventListener("click", () => {
      if (!playerEl.muted && playerEl.volume <= 0.001) {
        playerEl.volume = 0.8;
        playerEl.muted = false;
      } else {
        playerEl.muted = !playerEl.muted;
      }
      syncVolumeUi();
    });

    stageVolSlider?.addEventListener("input", () => {
      const next = Math.max(0, Math.min(1, parseFloat(stageVolSlider.value) || 0));
      playerEl.volume = next;
      playerEl.muted = next <= 0.001;
      syncVolumeUi();
    });

    btnStageFs?.addEventListener("click", toggleStageFullscreen);

    if (stageFloatHud) {
      stageFloatHud.addEventListener("pointerenter", () => {
        hudHover = true;
        wakeHud();
      });
      stageFloatHud.addEventListener("pointerleave", () => {
        hudHover = false;
        wakeHud(1400);
      });
    }

    videoWrapEl.addEventListener("pointermove", () => {
      if (hasPlayableMedia()) wakeHud(1900);
    });
    videoWrapEl.addEventListener("pointerleave", () => {
      hudHover = false;
      clearTimeout(hudTimer);
      if (!playerEl.paused && !playerEl.ended) {
        hudTimer = setTimeout(() => {
          if (!hudHover && !playerEl.paused && !playerEl.ended) {
            videoWrapEl.classList.remove("is-hud-active");
          }
        }, 260);
      }
    });

    playerEl.addEventListener("pointerdown", (e) => {
      downPt = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    });

    playerEl.addEventListener("click", (e) => {
      if (!hasPlayableMedia() || videoWrapEl.classList.contains("zoomed")) return;
      if (e.target !== playerEl) return;
      if (downPt && Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 5) {
        downPt = null;
        return;
      }
      downPt = null;
      if (e.detail >= 2) return;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => {
        clickTimer = null;
        toggleStagePlay(true);
      }, 175);
    });

    playerEl.addEventListener("dblclick", (e) => {
      if (!hasPlayableMedia() || videoWrapEl.classList.contains("zoomed")) return;
      if (e.target !== playerEl) return;
      clearTimeout(clickTimer);
      clickTimer = null;
      toggleStageFullscreen();
      triggerStageRipple(SVG_ICONS.rippleFs);
    });

    for (const ev of ["play", "pause", "ended", "loadedmetadata", "loadeddata", "canplay", "seeked", "emptied", "loadstart"]) {
      playerEl.addEventListener(ev, syncStageMediaState);
    }
    playerEl.addEventListener("volumechange", syncVolumeUi);
    document.addEventListener("fullscreenchange", () => {
      syncFsUi();
      syncAmbilightState();
      syncVideoFrameBox();
    });
    document.addEventListener("webkitfullscreenchange", () => {
      syncFsUi();
      syncAmbilightState();
      syncVideoFrameBox();
    });

    if ("ResizeObserver" in window) {
      new ResizeObserver(() => syncVideoFrameBox()).observe(videoWrapEl);
    }
    let prevModeKey = "";
    new MutationObserver(() => {
      const nextKey = `${videoWrapEl.classList.contains("ab-active")}|${videoWrapEl.classList.contains("zoomed")}|${videoWrapEl.classList.contains("is-fullscreen")}`;
      if (nextKey === prevModeKey) return;
      prevModeKey = nextKey;
      syncAmbilightState();
      syncVideoFrameBox();
    }).observe(videoWrapEl, { attributes: true, attributeFilter: ["class"] });

    if (emptyStateEl) {
      new MutationObserver(syncStageMediaState).observe(emptyStateEl, {
        attributes: true,
        attributeFilter: ["style", "hidden"],
      });
    }
    new MutationObserver(syncStageMediaState).observe(playerEl, {
      attributes: true,
      attributeFilter: ["style", "src"],
    });

    syncStageMediaState();
    syncVolumeUi();
    syncFsUi();
    syncAmbilightState();
    syncVideoFrameBox();

    // ===== 9. Pro Studio Side Wings Live Sync (v13.4) =====
    const wingTitleEl = document.getElementById("wing-seg-title");
    const wingStatusEl = document.getElementById("wing-seg-status");
    const wingResEl = document.getElementById("wing-spec-res");
    const wingResLblEl = document.getElementById("wing-spec-res-lbl");
    const wingFpsEl = document.getElementById("wing-spec-fps");
    const wingFrameEl = document.getElementById("wing-spec-frame");
    const wingTrimEl = document.getElementById("wing-spec-trim");
    const wingRateBadge = document.getElementById("wing-rate-badge");
    const wingRateBtns = Array.from(document.querySelectorAll("[data-wing-rate]"));
    const wingAutoNextBtn = document.getElementById("wing-btn-autonext");
    const wingLoopOneBtn = document.getElementById("wing-btn-loopone");
    const wingQuickChips = document.getElementById("wing-quick-chips");
    const wingZoomSubEl = document.getElementById("wing-zoom-sub");
    const mirrorToolBtns = Array.from(document.querySelectorAll(".video-wrap [data-mirror-btn]"));

    const curSegTitleEl = document.getElementById("cur-seg-title");
    const btnFpsCycleEl = document.getElementById("btn-fps-cycle");
    const trimBadgeEl = document.getElementById("trim-badge");
    const btnApproveSegEl = document.getElementById("btn-approve-seg");
    const btnFlagEl = document.getElementById("btn-flag");
    const speedSelEl = document.getElementById("speed-sel");
    const autoNextChk = document.getElementById("auto-next");
    const loopOneChk = document.getElementById("loop-one");
    const regenChipsSrc = document.getElementById("regen-chips");

    const parseEffectiveFps = () => {
      const raw = btnFpsCycleEl?.textContent || "25fps";
      const n = parseFloat(raw);
      return Number.isFinite(n) && n > 0 ? n : 25;
    };

    const syncWingFrame = () => {
      if (wingResEl) {
        if (playerEl.videoWidth > 0 && playerEl.videoHeight > 0) {
          const ratio = playerEl.videoWidth / playerEl.videoHeight;
          const tag =
            Math.abs(ratio - 9 / 16) < 0.04
              ? "9:16"
              : Math.abs(ratio - 16 / 9) < 0.04
                ? "16:9"
                : Math.abs(ratio - 3 / 4) < 0.04
                  ? "3:4"
                  : `${ratio.toFixed(2)}:1`;
          if (wingResLblEl) wingResLblEl.textContent = `画幅 (${tag})`;
          wingResEl.textContent = `${playerEl.videoWidth}×${playerEl.videoHeight}`;
        } else {
          if (wingResLblEl) wingResLblEl.textContent = "画幅规格";
          wingResEl.textContent = "--";
        }
      }
      if (wingFrameEl) {
        const fps = parseEffectiveFps();
        const cur = Number.isFinite(playerEl.currentTime) ? playerEl.currentTime : 0;
        const dur = Number.isFinite(playerEl.duration) ? playerEl.duration : 0;
        const fCur = Math.max(0, Math.round(cur * fps));
        const fTot = Math.max(0, Math.round(dur * fps));
        wingFrameEl.textContent = `F${fCur} / F${fTot}`;
      }
    };

    const syncWingMetadata = () => {
      if (wingTitleEl && curSegTitleEl) {
        const txt = (curSegTitleEl.textContent || "").trim();
        wingTitleEl.textContent = txt && txt !== "-" ? txt : "当前分场";
        wingTitleEl.title = wingTitleEl.textContent;
      }
      if (wingFpsEl && btnFpsCycleEl) {
        wingFpsEl.textContent = (btnFpsCycleEl.textContent || "25fps").replace(/fps/i, " fps");
      }
      if (wingTrimEl && trimBadgeEl) {
        const hasTrim = !trimBadgeEl.hidden && (trimBadgeEl.textContent || "").trim().length > 0;
        wingTrimEl.textContent = hasTrim ? trimBadgeEl.textContent.trim() : "未裁切";
        wingTrimEl.classList.toggle("is-accent", hasTrim);
      }
      if (wingStatusEl) {
        const isOk = Boolean(btnApproveSegEl?.classList.contains("active"));
        const isFlag = Boolean(btnFlagEl?.classList.contains("active"));
        wingStatusEl.classList.toggle("is-ok", isOk);
        wingStatusEl.classList.toggle("is-flag", isFlag);
        wingStatusEl.textContent = isOk ? "✓ 已通过" : isFlag ? "⚑ 待重跑" : "待审";
      }
    };

    const syncWingRates = () => {
      const rate = Number((playerEl.playbackRate || 1).toFixed(2));
      if (wingRateBadge) wingRateBadge.textContent = `${rate}×`;
      for (const btn of wingRateBtns) {
        const target = parseFloat(btn.dataset.wingRate || "1");
        btn.classList.toggle("is-active", Math.abs(target - rate) < 0.03);
      }
    };

    const syncWingCheckboxes = () => {
      if (wingAutoNextBtn && autoNextChk) {
        const on = Boolean(autoNextChk.checked);
        wingAutoNextBtn.classList.toggle("is-active", on);
        wingAutoNextBtn.setAttribute("aria-pressed", on ? "true" : "false");
      }
      if (wingLoopOneBtn && loopOneChk) {
        const on = Boolean(loopOneChk.checked);
        wingLoopOneBtn.classList.toggle("is-active", on);
        wingLoopOneBtn.setAttribute("aria-pressed", on ? "true" : "false");
      }
    };

    const syncWingMirrors = () => {
      for (const btn of mirrorToolBtns) {
        const srcId = btn.dataset.mirrorBtn;
        const srcEl = srcId ? document.getElementById(srcId) : null;
        if (!srcEl) continue;
        btn.classList.toggle("is-active", srcEl.classList.contains("active"));
        if (srcId === "btn-zoom-toggle" && wingZoomSubEl) {
          const m = (srcEl.textContent || "").match(/(\d+(?:\.\d+)?)\s*x/i);
          wingZoomSubEl.textContent = m ? `${m[1]}×` : "1×";
        }
      }
    };

    const rebuildWingChips = () => {
      if (!wingQuickChips || !regenChipsSrc) return;
      const srcChips = Array.from(regenChipsSrc.querySelectorAll(".chip-btn"));
      wingQuickChips.innerHTML = "";
      for (const srcBtn of srcChips.slice(0, 6)) {
        const val = (srcBtn.dataset.chip || srcBtn.textContent.replace(/^\+\s*/, "")).trim();
        const cloneBtn = document.createElement("button");
        cloneBtn.type = "button";
        cloneBtn.className = "wing-chip-btn";
        cloneBtn.textContent = val;
        cloneBtn.title = `一键在当前时间打点记录「${val}」`;
        cloneBtn.addEventListener("click", () => {
          const target = Array.from(regenChipsSrc.querySelectorAll(".chip-btn")).find(
            (b) => (b.dataset.chip || "") === val || b.textContent.replace(/^\+\s*/, "").trim() === val
          );
          target?.click();
          cloneBtn.classList.add("is-flash");
          setTimeout(() => cloneBtn.classList.remove("is-flash"), 280);
        });
        wingQuickChips.appendChild(cloneBtn);
      }
    };

    for (const btn of mirrorToolBtns) {
      btn.addEventListener("click", () => {
        const srcId = btn.dataset.mirrorBtn;
        const srcEl = srcId ? document.getElementById(srcId) : null;
        srcEl?.click();
        requestAnimationFrame(syncWingMirrors);
      });
    }

    for (const btn of wingRateBtns) {
      btn.addEventListener("click", () => {
        const next = parseFloat(btn.dataset.wingRate || "1");
        if (!Number.isFinite(next)) return;
        playerEl.playbackRate = next;
        if (speedSelEl) {
          const opt = Array.from(speedSelEl.options).find((o) => Math.abs(parseFloat(o.value) - next) < 0.03);
          if (opt) {
            speedSelEl.value = opt.value;
            speedSelEl.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        syncWingRates();
      });
    }

    wingAutoNextBtn?.addEventListener("click", () => {
      if (!autoNextChk) return;
      autoNextChk.checked = !autoNextChk.checked;
      autoNextChk.dispatchEvent(new Event("change", { bubbles: true }));
      syncWingCheckboxes();
    });

    wingLoopOneBtn?.addEventListener("click", () => {
      if (!loopOneChk) return;
      loopOneChk.checked = !loopOneChk.checked;
      loopOneChk.dispatchEvent(new Event("change", { bubbles: true }));
      syncWingCheckboxes();
    });

    autoNextChk?.addEventListener("change", syncWingCheckboxes);
    loopOneChk?.addEventListener("change", syncWingCheckboxes);
    playerEl.addEventListener("ratechange", syncWingRates);
    for (const ev of ["timeupdate", "seeked", "loadedmetadata", "durationchange", "emptied"]) {
      playerEl.addEventListener(ev, syncWingFrame);
    }

    const observeTextOrClass = (el, cb, opts = { childList: true, characterData: true, subtree: true, attributes: true }) => {
      if (el) new MutationObserver(cb).observe(el, opts);
    };
    observeTextOrClass(curSegTitleEl, syncWingMetadata);
    observeTextOrClass(btnFpsCycleEl, () => { syncWingMetadata(); syncWingFrame(); });
    observeTextOrClass(trimBadgeEl, syncWingMetadata, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    observeTextOrClass(btnApproveSegEl, syncWingMetadata, { attributes: true, attributeFilter: ["class"] });
    observeTextOrClass(btnFlagEl, syncWingMetadata, { attributes: true, attributeFilter: ["class"] });
    observeTextOrClass(regenChipsSrc, rebuildWingChips, { childList: true, subtree: true });

    for (const btn of mirrorToolBtns) {
      const srcEl = btn.dataset.mirrorBtn ? document.getElementById(btn.dataset.mirrorBtn) : null;
      observeTextOrClass(srcEl, syncWingMirrors, { attributes: true, childList: true, characterData: true, subtree: true });
    }

    syncWingMetadata();
    syncWingFrame();
    syncWingRates();
    syncWingCheckboxes();
    syncWingMirrors();
    rebuildWingChips();
  }
})();
