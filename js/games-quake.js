// LibreQuake (Quake 1 Full Open-Source 3D FPS) powered by FTEQW WebAssembly + WebGL
// Interface: mount(container, ctx) -> { reset(), destroy() }

function mountLibreQuake(container, ctx) {
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.width = "100%";
  wrap.style.gap = "8px";

  const tipBar = document.createElement("div");
  tipBar.style.display = "flex";
  tipBar.style.alignItems = "center";
  tipBar.style.justifyContent = "center";
  tipBar.style.flexWrap = "wrap";
  tipBar.style.gap = "8px";
  tipBar.style.fontSize = "12px";
  tipBar.style.color = "#9ca3af";
  tipBar.innerHTML = `
    <span><b style="color:#f59e0b">🪓 雷神之锤 1 · LibreQuake 完整开源 3D 版</b>：</span>
    <span style="color:#4ade80">全套 3D 贴图/武器/怪物/音效</span> ·
    <span style="color:#38bdf8">10 张完整 3D 战役关卡</span> ·
    <span style="color:#fbbf24">WebGL 动态光影 & 60FPS 键鼠瞄准</span>
  `;

  const iframe = document.createElement("iframe");
  iframe.id = "quake-runner-frame";
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "min(1040px, 100%)";
  iframe.style.height = "650px";
  iframe.style.border = "1px solid rgba(217, 119, 6, 0.4)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#09080c";
  iframe.src = "./quake-runner.html?v=8.12";
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  wrap.append(tipBar, iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint("点击画面锁定鼠标 360° 瞄准 · WASD 移动 · 空格跳跃 · 鼠标左键开火 · 1~8 切换武器 · ~ 打开控制台 · ESC 释放鼠标");
  ctx.setStatus("雷神之锤 1 · LibreQuake 完整 3D 版");

  return {
    reset() {
      iframe.src = `./quake-runner.html?v=8.12&t=${Date.now()}`;
    },
    destroy() {
      iframe.src = "about:blank";
      wrap.remove();
    }
  };
}

export const QUAKE_GAMES = {
  librequake: (container, ctx) => mountLibreQuake(container, ctx)
};
