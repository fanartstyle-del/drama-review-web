// Browser Extension Bridge for KISS Translator (简约翻译 / fishjar/kiss-translator)
// Enables the review workbench to use the user's installed KISS Translator extension
// as the default subtitle/dialogue translation engine with zero cloud setup and clean fallback.

export const KISS_STORE_URLS = {
  chrome: "https://chrome.google.com/webstore/detail/kiss-translator/bdiifdefkgmcblbcghdlonllpjhhjgof?hl=zh-CN",
  edge: "https://microsoftedge.microsoft.com/addons/detail/%E7%AE%80%E7%BA%A6%E7%BF%BB%E8%AF%91/jemckldkclkinpjighnoilpbldbdmmlh?hl=zh-CN",
  firefox: "https://addons.mozilla.org/zh-CN/firefox/addon/kiss-translator/",
  github: "https://github.com/fishjar/kiss-translator"
};

export const TRANS_ENGINE_KEY = "drama_web_trans_engine_v1";

const VALID_ENGINES = new Set(["kiss", "kiss_only", "builtin"]);
const PROBE_TEXT = "Good evening, welcome to the drama review studio.";
const EVENT_KISS_TRANSLATOR = "kiss_translator";

const statusListeners = new Set();

let currentStatus = {
  state: "idle", // "idle" | "probing" | "ready" | "unavailable" | "disabled"
  engine: "kiss",
  domDetected: false,
  activeConfirmed: false,
  lastProbeAt: 0,
  lastSuccessAt: 0,
  reason: ""
};

let activeProbePromise = null;
let initialized = false;
let batchQueue = Promise.resolve();

export function getPreferredTransEngine() {
  try {
    const saved = localStorage.getItem(TRANS_ENGINE_KEY);
    if (saved && VALID_ENGINES.has(saved)) return saved;
  } catch (_e) {}
  return "kiss";
}

function updateStatus(patch) {
  const engine = getPreferredTransEngine();
  const next = { ...currentStatus, engine, ...patch };
  const changed =
    next.state !== currentStatus.state ||
    next.engine !== currentStatus.engine ||
    next.domDetected !== currentStatus.domDetected ||
    next.activeConfirmed !== currentStatus.activeConfirmed ||
    next.reason !== currentStatus.reason;
  currentStatus = next;
  if (changed) {
    statusListeners.forEach((fn) => {
      try {
        fn(getKissBridgeStatus());
      } catch (_e) {}
    });
  }
}

export function setPreferredTransEngine(mode) {
  const next = VALID_ENGINES.has(mode) ? mode : "kiss";
  try {
    localStorage.setItem(TRANS_ENGINE_KEY, next);
  } catch (_e) {}
  if (next === "builtin") {
    updateStatus({
      engine: next,
      state: "disabled",
      reason: "已手动切换为网站内置免费翻译通道"
    });
  } else if (currentStatus.activeConfirmed) {
    updateStatus({
      engine: next,
      state: "ready",
      reason: "简约翻译扩展已就绪"
    });
  } else {
    updateStatus({
      engine: next,
      state: "idle",
      reason: ""
    });
  }
  return next;
}

export function getKissBridgeStatus() {
  return { ...currentStatus, engine: getPreferredTransEngine() };
}

export function onKissBridgeStatusChange(fn) {
  if (typeof fn !== "function") return () => {};
  statusListeners.add(fn);
  try {
    fn(getKissBridgeStatus());
  } catch (_e) {}
  return () => statusListeners.delete(fn);
}

export function hasKissExtensionDom() {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.getElementById("kiss-translator-fab") ||
    document.querySelector("[data-kiss-ui]") ||
    document.getElementById("kiss-translator-box") ||
    document.getElementById("kiss-translator-popup") ||
    document.querySelector("style[data-kiss-style]") ||
    document.querySelector(".kiss-translator-wrapper")
  );
}

export function dispatchKissEnable() {
  if (typeof window === "undefined") return false;
  try {
    window.dispatchEvent(
      new CustomEvent(EVENT_KISS_TRANSLATOR, {
        detail: {
          action: "toggle_translate",
          args: { enabled: true }
        }
      })
    );
    return true;
  } catch (_e) {
    return false;
  }
}

function ensureBridgeStage() {
  if (typeof document === "undefined" || !document.body) return null;
  let stage = document.getElementById("kt-bridge-stage");
  if (!stage) {
    stage = document.createElement("div");
    stage.id = "kt-bridge-stage";
    stage.setAttribute("aria-hidden", "true");
    stage.setAttribute("translate", "yes");
    document.body.appendChild(stage);
  }
  return stage;
}

function extractKissTranslation(pEl, sourceText = "") {
  if (!pEl) return { status: "pending", text: "" };
  const wrapper = pEl.querySelector(".kiss-translator-wrapper, .kiss-wrapper");
  if (!wrapper) return { status: "pending", text: "" };
  const inner = wrapper.querySelector(".kiss-translator-inner, .kiss-inner") || wrapper;
  if (inner.querySelector(".kiss-translator-retry, .kiss-retry")) {
    return { status: "error", text: "" };
  }
  if (inner.querySelector("svg")) {
    return { status: "loading", text: "" };
  }
  const clone = inner.cloneNode(true);
  clone.querySelectorAll("br, .kiss-translator-space, .kiss-space").forEach((n) => n.remove());
  const text = String(clone.textContent || "").replace(/\s+/g, " ").trim();
  if (!text) return { status: "pending", text: "" };
  if (sourceText && text === String(sourceText).trim()) {
    return { status: "pending", text: "" };
  }
  return { status: "done", text };
}

export async function probeKissTranslator({ force = false, timeoutMs = 3600 } = {}) {
  const mode = getPreferredTransEngine();
  if (mode === "builtin" && !force) {
    updateStatus({
      state: "disabled",
      domDetected: hasKissExtensionDom(),
      reason: "已切换为内置通道"
    });
    return false;
  }
  if (activeProbePromise && !force) {
    return activeProbePromise;
  }

  const run = (async () => {
    const stage = ensureBridgeStage();
    if (!stage) return false;

    const initialDom = hasKissExtensionDom();
    updateStatus({
      state: "probing",
      domDetected: initialDom,
      reason: "正在检测简约翻译扩展..."
    });

    stage.querySelectorAll('[data-kt-probe="1"]').forEach((n) => n.remove());

    const probeEl = document.createElement("p");
    probeEl.className = "kt-bridge-item";
    probeEl.setAttribute("data-kt-probe", "1");
    probeEl.setAttribute("translate", "yes");
    probeEl.textContent = PROBE_TEXT;
    stage.appendChild(probeEl);

    return await new Promise((resolve) => {
      let settled = false;
      let wakeSent = false;
      let observer = null;
      let pollTimer = null;
      let wakeTimer = null;
      let deadlineTimer = null;

      const finish = (ok, reason = "") => {
        if (settled) return;
        settled = true;
        if (observer) observer.disconnect();
        if (pollTimer) clearInterval(pollTimer);
        if (wakeTimer) clearTimeout(wakeTimer);
        if (deadlineTimer) clearTimeout(deadlineTimer);
        try {
          probeEl.remove();
        } catch (_e) {}

        const domNow = hasKissExtensionDom() || initialDom;
        const now = Date.now();
        if (ok) {
          updateStatus({
            state: "ready",
            domDetected: true,
            activeConfirmed: true,
            lastProbeAt: now,
            lastSuccessAt: now,
            reason: "简约翻译扩展已自动接管台词翻译"
          });
        } else {
          updateStatus({
            state: mode === "builtin" ? "disabled" : "unavailable",
            domDetected: domNow,
            activeConfirmed: false,
            lastProbeAt: now,
            reason:
              reason ||
              (domNow
                ? "检测到简约翻译扩展但当前页未开启或命中忽略规则，请在插件中开启翻译"
                : "未检测到「简约翻译」扩展，将自动使用内置通道兜底")
          });
        }
        resolve(ok);
      };

      const checkNow = () => {
        const res = extractKissTranslation(probeEl, PROBE_TEXT);
        if (res.status === "done" && res.text) {
          finish(true);
          return true;
        }
        if (res.status === "error") {
          finish(false, "简约翻译扩展返回错误，请检查插件内置翻译服务设置");
          return true;
        }
        return false;
      };

      observer = new MutationObserver(() => {
        checkNow();
      });
      observer.observe(probeEl, {
        childList: true,
        subtree: true,
        characterData: true
      });

      pollTimer = setInterval(checkNow, 120);

      // Wait briefly to see if KISS Translator auto-translates before dispatching an enable event
      wakeTimer = setTimeout(() => {
        if (settled) return;
        const cur = extractKissTranslation(probeEl, PROBE_TEXT);
        const hasWrapper = Boolean(probeEl.querySelector(".kiss-translator-wrapper, .kiss-wrapper"));
        if (!hasWrapper && cur.status === "pending" && !wakeSent) {
          wakeSent = true;
          dispatchKissEnable();
        }
      }, 350);

      deadlineTimer = setTimeout(() => {
        if (!checkNow()) finish(false);
      }, Math.max(900, Number(timeoutMs) || 3600));
    });
  })().finally(() => {
    if (activeProbePromise === run) activeProbePromise = null;
  });

  activeProbePromise = run;
  return run;
}

export function initKissTranslatorBridge() {
  if (initialized) return;
  initialized = true;

  const mode = getPreferredTransEngine();
  if (mode === "builtin") {
    updateStatus({
      state: "disabled",
      domDetected: hasKissExtensionDom(),
      reason: "已设为内置免费翻译通道"
    });
    return;
  }

  setTimeout(() => {
    probeKissTranslator({ timeoutMs: 2800 }).then((ok) => {
      if (!ok && getPreferredTransEngine() !== "builtin") {
        // Retry once after extension content script finishes document_idle initialization
        setTimeout(() => {
          if (!currentStatus.activeConfirmed && getPreferredTransEngine() !== "builtin") {
            probeKissTranslator({ timeoutMs: 3000 });
          }
        }, 2200);
      }
    });
  }, 450);
}

function runSingleBatchInDom(chunkLines, { onlyMode = false, timeoutMs } = {}) {
  const stage = ensureBridgeStage();
  if (!stage || !chunkLines.length) {
    return Promise.resolve({ translations: new Array(chunkLines.length).fill(""), completedCount: 0 });
  }

  return new Promise((resolve) => {
    const baseTimeout = Number(timeoutMs) || (onlyMode ? 12000 : 7000);
    const out = new Array(chunkLines.length).fill("");
    const entries = [];
    let completedCount = 0;
    let settledCount = 0;
    let finished = false;
    let observer = null;
    let sweepTimer = null;
    let wakeTimer = null;
    let hardTimer = null;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (observer) observer.disconnect();
      if (sweepTimer) clearInterval(sweepTimer);
      if (wakeTimer) clearTimeout(wakeTimer);
      if (hardTimer) clearTimeout(hardTimer);
      entries.forEach((item) => {
        try {
          item.el.remove();
        } catch (_e) {}
      });
      if (completedCount > 0) {
        updateStatus({
          state: "ready",
          domDetected: true,
          activeConfirmed: true,
          lastSuccessAt: Date.now(),
          reason: "简约翻译扩展已自动接管台词翻译"
        });
      }
      resolve({ translations: out, completedCount });
    };

    const settleEntry = (item, textVal = "") => {
      if (item.done) return;
      item.done = true;
      settledCount++;
      if (textVal) {
        out[item.idx] = textVal;
        completedCount++;
      }
      try {
        item.el.remove();
      } catch (_e) {}
      if (settledCount >= entries.length) {
        cleanup();
      }
    };

    const now = Date.now();
    chunkLines.forEach((rawLine, idx) => {
      const line = String(rawLine || "").trim();
      const el = document.createElement("p");
      el.className = "kt-bridge-item";
      el.setAttribute("translate", "yes");
      el.textContent = line;
      const isVeryShort = line.length < 5;
      const itemTimeout = isVeryShort ? Math.min(2200, baseTimeout) : baseTimeout;
      const item = {
        idx,
        line,
        el,
        done: !line,
        deadline: now + itemTimeout
      };
      entries.push(item);
      if (item.done) {
        settledCount++;
      } else {
        stage.appendChild(el);
      }
    });

    if (settledCount >= entries.length) {
      cleanup();
      return;
    }

    const inspectAll = () => {
      if (finished) return;
      const t = Date.now();
      for (const item of entries) {
        if (item.done) continue;
        const parsed = extractKissTranslation(item.el, item.line);
        if (parsed.status === "done" && parsed.text) {
          settleEntry(item, parsed.text);
        } else if (parsed.status === "error") {
          settleEntry(item, "");
        } else if (t >= item.deadline) {
          settleEntry(item, "");
        }
      }
    };

    observer = new MutationObserver(inspectAll);
    observer.observe(stage, {
      childList: true,
      subtree: true,
      characterData: true
    });

    sweepTimer = setInterval(inspectAll, 120);

    wakeTimer = setTimeout(() => {
      if (finished) return;
      const anyWrapper = entries.some(
        (it) => !it.done && Boolean(it.el.querySelector(".kiss-translator-wrapper, .kiss-wrapper"))
      );
      if (!anyWrapper) {
        dispatchKissEnable();
      }
    }, 900);

    hardTimer = setTimeout(() => {
      for (const item of entries) {
        if (!item.done) settleEntry(item, "");
      }
    }, baseTimeout + 250);
  });
}

export function translateBatchViaKiss(lines, opts = {}) {
  const inputList = Array.isArray(lines) ? lines : [];
  if (!inputList.length) {
    return Promise.resolve({ translations: [], engine: "kiss-translator", completedCount: 0 });
  }

  const mode = getPreferredTransEngine();
  if (mode === "builtin" && !opts.forceKiss) {
    return Promise.resolve(null);
  }

  const job = batchQueue.then(async () => {
    const st = getKissBridgeStatus();
    if (st.state === "idle" || st.state === "probing") {
      const ok = await probeKissTranslator({ force: Boolean(opts.force), timeoutMs: 3200 });
      if (!ok && !opts.onlyMode) return null;
    } else if (st.state === "unavailable") {
      const domNow = hasKissExtensionDom();
      const coolDownExpired = Date.now() - st.lastProbeAt >= 20000;
      const domNewlyAppeared = domNow && !st.domDetected;
      if (!opts.onlyMode && !opts.force && !coolDownExpired && !domNewlyAppeared) {
        return null;
      }
      const ok = await probeKissTranslator({ force: true, timeoutMs: 3200 });
      if (!ok && !opts.onlyMode) return null;
    }

    const CHUNK_SIZE = 16;
    const allTranslations = new Array(inputList.length).fill("");
    let totalCompleted = 0;

    for (let i = 0; i < inputList.length; i += CHUNK_SIZE) {
      const slice = inputList.slice(i, i + CHUNK_SIZE);
      const res = await runSingleBatchInDom(slice, {
        onlyMode: Boolean(opts.onlyMode),
        timeoutMs: opts.timeoutMs
      });
      res.translations.forEach((tr, offset) => {
        allTranslations[i + offset] = tr;
      });
      totalCompleted += res.completedCount;
    }

    if (totalCompleted === 0 && !opts.onlyMode) {
      updateStatus({
        state: "unavailable",
        domDetected: hasKissExtensionDom(),
        activeConfirmed: false,
        lastProbeAt: Date.now(),
        reason: hasKissExtensionDom()
          ? "检测到简约翻译扩展但本次未能译出，已自动回退内置通道"
          : "未检测到「简约翻译」扩展，已自动回退内置通道"
      });
      return null;
    }

    return {
      translations: allTranslations,
      engine: "kiss-translator",
      completedCount: totalCompleted
    };
  });

  // Ensure queue never gets poisoned by an error
  batchQueue = job.catch(() => {});
  return job;
}
