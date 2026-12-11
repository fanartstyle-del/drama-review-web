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
  iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.5`;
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
  ctx.setStatus(mode === "doom2" ? "Chocolate Doom 1994 · DOOM 2" : "Chocolate Doom 1993 · DOOM 1");

  return {
    reset() {
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=6.5&r=${Date.now()}`;
    },
    onNetStart() {
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&warp=1&v=6.5&r=${Date.now()}`;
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
      "点击画面聚焦后：WASD/方向键移动 · F / 左键 / Ctrl 开火 · 空格 / E 开门 · Enter 进游戏（或点顶部「▶ 直进第一关」）"
    ),
  doom2_px: (container, ctx) =>
    mountChocolateDoom(
      container,
      ctx,
      "doom2",
      "点击画面聚焦后：WASD/方向键移动 · F / 左键 / Ctrl 开火 · 空格 / E 开门（支持拖入或顶部导入正版 DOOM2.WAD）"
    )
};
