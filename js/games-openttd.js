// OpenTTD WebAssembly Host (Simplified Chinese + WenQuanYi MicroHei HD Vector Font + OpenGFX2 HD + 150% HiDPI UI)
// Interface: mount(container, ctx) -> { reset(), destroy() }

function mountOpenTtd(container, ctx) {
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
  tipBar.style.color = "#94a3b8";
  tipBar.innerHTML = `
    <span>🚂 <b style="color:#e2e8f0">运输大亨豪华版</b> 已预装：</span>
    <span style="color:#4ade80">官方简体中文</span> ·
    <span style="color:#38bdf8">文泉驿高清矢量字体</span> ·
    <span style="color:#c084fc">OpenGFX2 高清重制</span> ·
    <span style="color:#fbbf24">150% HiDPI UI缩放（可切换）</span>
  `;

  const iframe = document.createElement("iframe");
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "min(1040px, 100%)";
  iframe.style.height = "640px";
  iframe.style.border = "1px solid rgba(148, 163, 184, 0.25)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#05070c";
  iframe.src = "./openttd-runner.html?v=8.5";
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  wrap.append(tipBar, iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint("右键拖动地图 · 滚轮缩放视野 · 空格键暂停/继续 · 顶部可切 100%~200% 高清 UI 缩放与导入/导出永久存档");
  ctx.setStatus("运输大亨豪华版 · 简体中文高清版");

  return {
    reset() {
      iframe.src = `./openttd-runner.html?v=8.5&t=${Date.now()}`;
    },
    destroy() {
      iframe.src = "about:blank";
      wrap.remove();
    }
  };
}

export const OPENTTD_GAMES = {
  openttd_hd: (container, ctx) => mountOpenTtd(container, ctx)
};
