// Universal video player keyboard shortcuts + customizable keybinding manager.

const STORAGE_KEY = "drama_web_shortcuts_v1";

export const SHORTCUT_GROUPS = [
  {
    group: "播放与进度控制",
    items: [
      { id: "playPause", label: "播放 / 暂停", desc: "控制视频播放或暂停", defaultKey: "Space" },
      { id: "seekBack5", label: "快退 5 秒", desc: "视频进度回退 5 秒", defaultKey: "ArrowLeft" },
      { id: "seekForward5", label: "快进 5 秒", desc: "视频进度前进 5 秒", defaultKey: "ArrowRight" },
      { id: "seekBack10", label: "快退 10 秒", desc: "通用播放器大步快退 10 秒", defaultKey: "KeyJ" },
      { id: "seekForward10", label: "快进 10 秒", desc: "通用播放器大步快进 10 秒", defaultKey: "KeyL" },
      { id: "volUp", label: "音量 +10%", desc: "提高播放音量", defaultKey: "ArrowUp" },
      { id: "volDown", label: "音量 -10%", desc: "降低播放音量", defaultKey: "ArrowDown" },
      { id: "toggleMute", label: "静音 / 恢复", desc: "一键切换静音状态", defaultKey: "KeyM" },
      { id: "toggleFullscreen", label: "全屏 / 退出全屏", desc: "保留双语字幕的视频区域全屏", defaultKey: "KeyF" },
      { id: "speedDown", label: "播放减速 (-0.25x)", desc: "最低 0.5x 慢放检查口型", defaultKey: "Comma" },
      { id: "speedUp", label: "播放加速 (+0.25x)", desc: "最高 2.5x 倍速过片", defaultKey: "Period" },
      { id: "speedReset", label: "恢复 1.0x 原速", desc: "一键重置正常倍速", defaultKey: "Digit0" },
      { id: "frameBack", label: "逐帧后退 (-1 帧)", desc: "暂停并精细回退 1 帧抓穿帮", defaultKey: "Shift+Comma" },
      { id: "frameForward", label: "逐帧前进 (+1 帧)", desc: "暂停并精细前进 1 帧抓穿帮", defaultKey: "Shift+Period" },
      { id: "toggleZoom", label: "画面局部放大镜", desc: "在 1x → 2x → 3x 间循环切换以检视局部细节", defaultKey: "KeyZ" },
      { id: "toggleSafeArea", label: "竖屏安全区参考框", desc: "显示/隐藏 TikTok & Reels 平台交互遮挡安全线", defaultKey: "KeyG" },
      { id: "setLoopA", label: "设 A-B 循环起点 A", desc: "锁定区间循环的起始时间点", defaultKey: "Shift+BracketLeft" },
      { id: "setLoopB", label: "设 A-B 循环终点 B", desc: "锁定终点并开启区间反复循环复听", defaultKey: "Shift+BracketRight" },
      { id: "togglePiP", label: "画中画小窗 (PiP)", desc: "弹出独立视频小窗边看边记表", defaultKey: "KeyP" },
      { id: "toggleCinema", label: "影院专注模式", desc: "一键收起左右侧栏，让视频全宽显示", defaultKey: "KeyW" }
    ]
  },
  {
    group: "分场与选集导航",
    items: [
      { id: "prevSeg", label: "上一分场", desc: "切换到上一场视频", defaultKey: "BracketLeft" },
      { id: "nextSeg", label: "下一分场", desc: "切换到下一场视频", defaultKey: "BracketRight" },
      { id: "prevEp", label: "上一集", desc: "跳转到上一集第 1 场", defaultKey: "PageUp" },
      { id: "nextEp", label: "下一集", desc: "跳转到下一集第 1 场", defaultKey: "PageDown" }
    ]
  },
  {
    group: "字幕与审片操作",
    items: [
      { id: "cycleSub", label: "切换字幕模式", desc: "双语字幕 → 仅译文 → 关闭字幕", defaultKey: "KeyC" },
      { id: "retranscribe", label: "重新听译本场", desc: "强制从真实音轨重新识别并翻译", defaultKey: "KeyT" },
      { id: "toggleFlag", label: "标记 / 取消重跑", desc: "标记当前分场进入需重跑清单", defaultKey: "KeyR" },
      { id: "toggleApprove", label: "标记 / 取消审片通过", desc: "标记当前分场已审过通过", defaultKey: "KeyA" },
      { id: "addApprovalNote", label: "快速审批打点", desc: "切至审批模式、抓取当前秒数并聚焦批注框", defaultKey: "KeyB" },
      { id: "setTrimIn", label: "设为剪辑入点 (In)", desc: "将当前播放秒数设为导入剪映时的起始入点", defaultKey: "KeyI" },
      { id: "setTrimOut", label: "设为剪辑出点 (Out)", desc: "将当前播放秒数设为导入剪映时的结束出点", defaultKey: "KeyO" },
      { id: "clearTrim", label: "清除本场入出点", desc: "恢复当前分场使用完整原始时长导出", defaultKey: "Shift+KeyX" },
      { id: "undoAction", label: "撤销审片操作", desc: "撤销最近一次批注、标红、通过、裁剪或改词", defaultKey: "Ctrl+KeyZ" },
      { id: "redoAction", label: "重做审片操作", desc: "恢复最近一次被撤销的审片操作", defaultKey: "Ctrl+Shift+KeyZ" },
      { id: "openSearch", label: "快捷指令与全剧搜索", desc: "搜索全剧内容或直达快捷功能指令（兼容 Cmd/Ctrl+K）", defaultKey: "Ctrl+KeyK" },
      { id: "toggleHelp", label: "快捷键教程面板", desc: "打开或关闭快捷键说明与改键面板", defaultKey: "Slash" }
    ]
  }
];

const ACTION_META = {};
export const DEFAULT_BINDINGS = {};
for (const g of SHORTCUT_GROUPS) {
  for (const item of g.items) {
    ACTION_META[item.id] = item;
    DEFAULT_BINDINGS[item.id] = item.defaultKey;
  }
}

const MODIFIER_CODES = new Set([
  "ShiftLeft", "ShiftRight",
  "ControlLeft", "ControlRight",
  "AltLeft", "AltRight",
  "MetaLeft", "MetaRight"
]);

const CODE_DISPLAY = {
  Space: "空格",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  Enter: "Enter",
  Backspace: "Backspace",
  Tab: "Tab",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Home: "Home",
  End: "End"
};

export function formatBinding(combo) {
  if (!combo) return "未绑定";
  const parts = String(combo).split("+");
  const mapped = parts.map((p) => {
    if (p === "Ctrl" || p === "Alt" || p === "Shift" || p === "Meta") return p;
    if (CODE_DISPLAY[p]) return CODE_DISPLAY[p];
    if (p.startsWith("Key") && p.length === 4) return p.slice(3);
    if (p.startsWith("Digit") && p.length === 6) return p.slice(5);
    if (p.startsWith("Numpad")) return `Num${p.slice(6)}`;
    return p;
  });
  return mapped.join(" + ");
}

export function eventToCombo(e) {
  const code = e.code || "";
  if (!code || MODIFIER_CODES.has(code)) return "";
  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.metaKey) mods.push("Meta");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  return mods.length ? `${mods.join("+")}+${code}` : code;
}

export function loadBindings() {
  const out = { ...DEFAULT_BINDINGS };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (raw && typeof raw === "object") {
      for (const id of Object.keys(DEFAULT_BINDINGS)) {
        if (typeof raw[id] === "string") {
          out[id] = raw[id];
        }
      }
    }
  } catch (_e) {}
  return out;
}

export function saveBindings(bindings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch (_e) {}
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  return false;
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function createShortcutController({
  modalEl,
  listEl,
  noticeEl,
  resetAllBtn,
  closeBtn,
  openBtn,
  onAction,
  onHoldSpeedStart,
  onHoldSpeedEnd,
  onBindingsChange
}) {
  let bindings = loadBindings();
  let recordingActionId = "";
  let holdTimer = null;
  let holdActive = false;
  let holdKeyCode = "";

  function cancelHoldSpeed() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    holdKeyCode = "";
    if (holdActive) {
      holdActive = false;
      if (onHoldSpeedEnd) onHoldSpeedEnd();
    }
  }

  function setNotice(text, isWarn = false) {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    noticeEl.style.color = isWarn ? "#fbbf24" : "#93c5fd";
  }

  function render() {
    if (!listEl) return;
    let html = "";
    for (const grp of SHORTCUT_GROUPS) {
      html += `<div class="sc-group-title">${escHtml(grp.group)}</div>`;
      for (const item of grp.items) {
        const cur = bindings[item.id] || "";
        const isRec = recordingActionId === item.id;
        const isDefault = cur === item.defaultKey;
        html +=
          `<div class="sc-row${isRec ? " sc-recording" : ""}" data-id="${escHtml(item.id)}">` +
          `<div class="sc-meta"><div class="sc-name">${escHtml(item.label)}</div>` +
          `<div class="sc-desc">${escHtml(item.desc)}</div></div>` +
          `<div class="sc-actions">` +
          `<kbd class="sc-kbd">${isRec ? "请按键..." : escHtml(formatBinding(cur))}</kbd>` +
          `<button class="sc-bind-btn" data-bind="${escHtml(item.id)}">${isRec ? "按 Esc 取消" : "绑定按键"}</button>` +
          `<button class="sc-reset-btn" data-reset="${escHtml(item.id)}"${isDefault ? " disabled" : ""}>重置</button>` +
          `</div></div>`;
      }
    }
    listEl.innerHTML = html;

    listEl.querySelectorAll("[data-bind]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.bind;
        if (recordingActionId === id) {
          recordingActionId = "";
          setNotice("已取消按键录制。点击任意功能的「绑定按键」即可自定义。");
        } else {
          recordingActionId = id;
          const meta = ACTION_META[id];
          setNotice(`正在为「${meta ? meta.label : id}」设置新快捷键，请直接按下键盘按键（按 Esc 取消）...`, true);
        }
        render();
      };
    });

    listEl.querySelectorAll("[data-reset]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.reset;
        const defKey = DEFAULT_BINDINGS[id];
        let clearedName = "";
        for (const otherId of Object.keys(bindings)) {
          if (otherId !== id && bindings[otherId] === defKey) {
            bindings[otherId] = "";
            clearedName = ACTION_META[otherId] ? ACTION_META[otherId].label : otherId;
          }
        }
        bindings[id] = defKey;
        recordingActionId = "";
        saveBindings(bindings);
        setNotice(
          clearedName
            ? `已恢复「${ACTION_META[id].label}」为默认（同时解除了与「${clearedName}」的冲突绑定）`
            : `已恢复「${ACTION_META[id].label}」默认快捷键：${formatBinding(defKey)}`
        );
        render();
        if (onBindingsChange) onBindingsChange(bindings);
      };
    });
  }

  function openModal() {
    if (!modalEl) return;
    recordingActionId = "";
    setNotice("点击任意功能右侧的「绑定按键」，再按下想用的键盘键（支持组合键，如 Shift+←）即可自定义。");
    render();
    modalEl.hidden = false;
  }

  function closeModal() {
    if (!modalEl) return;
    recordingActionId = "";
    modalEl.hidden = true;
  }

  function isModalOpen() {
    return Boolean(modalEl && !modalEl.hidden);
  }

  if (openBtn) openBtn.onclick = openModal;
  if (closeBtn) closeBtn.onclick = closeModal;
  if (modalEl) {
    modalEl.onclick = (e) => {
      if (e.target === modalEl) closeModal();
    };
  }
  if (resetAllBtn) {
    resetAllBtn.onclick = () => {
      bindings = { ...DEFAULT_BINDINGS };
      recordingActionId = "";
      saveBindings(bindings);
      setNotice("已恢复全部通用视频快捷键为默认设置。");
      render();
      if (onBindingsChange) onBindingsChange(bindings);
    };
  }

  document.addEventListener(
    "keydown",
    (e) => {
      if (recordingActionId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === "Escape") {
          recordingActionId = "";
          setNotice("已取消按键录制。");
          render();
          return;
        }
        const combo = eventToCombo(e);
        if (!combo) return;
        const targetId = recordingActionId;
        let replacedLabel = "";
        for (const otherId of Object.keys(bindings)) {
          if (otherId !== targetId && bindings[otherId] === combo) {
            bindings[otherId] = "";
            replacedLabel = ACTION_META[otherId] ? ACTION_META[otherId].label : otherId;
          }
        }
        bindings[targetId] = combo;
        recordingActionId = "";
        saveBindings(bindings);
        const curLabel = ACTION_META[targetId] ? ACTION_META[targetId].label : targetId;
        setNotice(
          replacedLabel
            ? `已将「${curLabel}」绑定为 ${formatBinding(combo)}（已替换原「${replacedLabel}」绑定）`
            : `已将「${curLabel}」绑定为 ${formatBinding(combo)}`
        );
        render();
        if (onBindingsChange) onBindingsChange(bindings);
        return;
      }

      if (e.code === "Escape" && isModalOpen()) {
        e.preventDefault();
        closeModal();
        return;
      }

      if (isTypingTarget(document.activeElement)) return;

      const combo = eventToCombo(e);
      if (!combo) return;

      // Support '?' (Shift+Slash) and macOS Cmd (Meta) aliases for Ctrl shortcuts.
      let matchedId = Object.keys(bindings).find((id) => bindings[id] === combo) || "";
      if (!matchedId && combo === "Shift+Slash" && bindings.toggleHelp === "Slash") {
        matchedId = "toggleHelp";
      }
      if (!matchedId && combo.startsWith("Meta+")) {
        const ctrlAlias = "Ctrl+" + combo.slice(5);
        matchedId = Object.keys(bindings).find((id) => bindings[id] === ctrlAlias) || "";
      }
      if (!matchedId) return;

      if (isModalOpen() && matchedId !== "toggleHelp") return;

      e.preventDefault();
      e.stopPropagation();
      if (matchedId === "toggleHelp") {
        cancelHoldSpeed();
        if (isModalOpen()) closeModal();
        else openModal();
        return;
      }
      if (matchedId === "playPause" && onHoldSpeedStart) {
        if (e.repeat) return;
        if (!holdKeyCode) {
          holdKeyCode = e.code;
          holdTimer = setTimeout(() => {
            holdTimer = null;
            holdActive = true;
            onHoldSpeedStart();
          }, 260);
        }
        return;
      }
      if (onAction) onAction(matchedId);
    },
    true
  );

  document.addEventListener(
    "keyup",
    (e) => {
      if (!holdKeyCode || e.code !== holdKeyCode) return;
      e.preventDefault();
      e.stopPropagation();
      holdKeyCode = "";
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
        if (onAction) onAction("playPause");
      } else if (holdActive) {
        holdActive = false;
        if (onHoldSpeedEnd) onHoldSpeedEnd();
      }
    },
    true
  );

  window.addEventListener("blur", cancelHoldSpeed);

  return {
    getBindings: () => ({ ...bindings }),
    openModal,
    closeModal,
    render
  };
}
