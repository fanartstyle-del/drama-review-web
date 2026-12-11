// Authentic 1993/1994 Chocolate Doom WASM Host (Isolated Iframe per Episode)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

function mountChocolateDoom(container, ctx, mode, hintText) {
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
  iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.4`;

  wrap.appendChild(iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint(hintText);
  ctx.setStatus(mode === "doom2" ? "Chocolate Doom 1994 · DOOM 2" : "Chocolate Doom 1993 · DOOM 1");

  return {
    reset() {
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.4&r=${Date.now()}`;
    },
    onNetStart() {
      this.reset();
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
    mountChocolateDoom(
      container,
      ctx,
      "doom1",
      "1993 原版 Chocolate Doom WASM + 官方共享版 doom1.wad · 点画面开始，方向键/WASD 移动，Ctrl/左键开火，空格开门"
    ),
  doom2_px: (container, ctx) =>
    mountChocolateDoom(
      container,
      ctx,
      "doom2",
      "1994 原版引擎 + 32 关 Freedoom2（顶部可拖入/导入自备正版 DOOM2.WAD 永久生效）· Ctrl/左键开火，空格开门"
    )
};
