// Half-Life 1 / GoldSrc Mod Development Workbench Host (Xash3D FWGS + HL1 SDK WebAssembly)
// Interface: mount(container, ctx) -> { reset(), destroy() }

function mountHalfLifeMod(container, ctx) {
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
    <span><b style="color:#fb923c">λ 半条命 1 · GoldSrc Mod 开发引擎</b>：</span>
    <span style="color:#4ade80">黑山风 CC0 贴图库 (12材质) & 双 3D 演示图</span> ·
    <span style="color:#38bdf8">纯本地挂载 Steam valve/Mod</span> ·
    <span style="color:#fbbf24">热注入 .bsp/.wad/.mdl & 实时控制台</span>
  `;

  const iframe = document.createElement("iframe");
  iframe.id = "halflife-runner-frame";
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "min(1040px, 100%)";
  iframe.style.height = "660px";
  iframe.style.border = "1px solid rgba(249, 115, 22, 0.35)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#06080c";
  iframe.src = "./halflife-runner.html?v=8.10";
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  const disclaimerBox = document.createElement("div");
  disclaimerBox.id = "hl-noncommercial-disclaimer";
  disclaimerBox.style.width = "min(1040px, 100%)";
  disclaimerBox.style.padding = "10px 14px";
  disclaimerBox.style.borderRadius = "8px";
  disclaimerBox.style.background = "rgba(24, 18, 13, 0.92)";
  disclaimerBox.style.border = "1px solid rgba(249, 115, 22, 0.38)";
  disclaimerBox.style.fontSize = "11.5px";
  disclaimerBox.style.lineHeight = "1.6";
  disclaimerBox.style.color = "#d6d3d1";
  disclaimerBox.innerHTML = `
    <div style="color:#fb923c;font-weight:700;margin-bottom:3px;">⚖️ 非商业 Mod 开发与版权声明（Non-Commercial Mod Dev Notice）</div>
    <div>
      1. <strong>非商业用途</strong>：本引擎工作台仅用于个人非商业性质的 <em>Half-Life® / GoldSrc®</em> Mod 开发、关卡测试与 WebAssembly 技术研究，严禁用于任何商业用途。<br>
      2. <strong>版权与零专有资产说明</strong>：<em>Half-Life®</em> 商标及原版商业游戏内容版权归 <strong>Valve Corporation</strong> 所有；本网站仓库<strong>不包含任何 Valve 商业原版资产</strong>（无原版 <code>pak0.pak</code> / <code>halflife.wad</code>），默认仅内置 100% 原创零版权测试沙盒。<br>
      3. <strong>本地资产与开源致谢</strong>：通过顶部工具栏挂载的您本人合法持有的 Steam <code>valve/</code> 或自研 Mod 文件均仅在您自己的浏览器内存中运行（不上传服务器）；引擎基于开源 <strong>Xash3D FWGS</strong>（GPL-3.0/MIT）与 Valve 开源 <strong>Half-Life 1 SDK</strong>。
    </div>
  `;

  wrap.append(tipBar, iframe, disclaimerBox);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint("支持挂载本地 Steam valve/Mod 目录或 .zip 包、热注入 .bsp 地图与实时控制台调试（仅限个人非商业 Mod 开发，WASD 移动 / 点击锁定视角）");
  ctx.setStatus("半条命 1 · Xash3D Mod 开发引擎（非商业用途）");

  return {
    reset() {
      iframe.src = `./halflife-runner.html?v=8.10&t=${Date.now()}`;
    },
    destroy() {
      iframe.src = "about:blank";
      wrap.remove();
    }
  };
}

export const HALFLIFE_GAMES = {
  halflife_mod: (container, ctx) => mountHalfLifeMod(container, ctx)
};
