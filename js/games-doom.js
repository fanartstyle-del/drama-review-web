// Crispy Doom 7.2 WASM Host (Freelook 360°+Vertical Pitch, Tactical Crosshair & Half-Life Aim Assist)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

function mountCrispyDoom(container, ctx, mode, hintText) {
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.width = "100%";

  const iframe = document.createElement("iframe");
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "min(820px, 100%)";
  iframe.style.height = "560px";
  iframe.style.border = "1px solid rgba(148, 163, 184, 0.25)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#05070c";
  iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.6`;
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  wrap.appendChild(iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint(hintText);
  ctx.setStatus(mode === "doom2" ? "Crispy DOOM 2 · 全视角+磁吸准星" : "Crispy DOOM 1 · 全视角+磁吸准星");

  return {
    reset() {
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.6&r=${Date.now()}`;
    },
    onNetStart() {
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&warp=1&v=6.6&r=${Date.now()}`;
    },
    onNetAction() {},
    destroy() {
      try {
        iframe.src = "about:blank";
        iframe.remove();
      } catch (_e) {}
    }
  };
}

export const GAMES_DOOM = {
  doom1_px: (container, ctx) =>
    mountCrispyDoom(
      container,
      ctx,
      "doom1",
      "点击画面锁定鼠标：360°+上下自由环视 · 准星靠近怪物自动磁吸锁敌 · 左键/F开火 · WASD移动 · 滚轮切枪 · E/空格开门 · Esc释放"
    ),
  doom2_px: (container, ctx) =>
    mountCrispyDoom(
      container,
      ctx,
      "doom2",
      "点击画面锁定鼠标：360°+上下自由环视 · 准星靠近怪物自动磁吸锁敌 · 左键/F开火 · WASD移动 · 支持拖入正版 DOOM2.WAD"
    )
};
