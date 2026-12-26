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
})();
