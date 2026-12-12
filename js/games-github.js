// GitHub Top 10 Open-Source Browser Games (Offline-Bundled & Localized to zh-CN)
// Interface: mount(container, ctx) -> { reset(), destroy() }

const GH_META = {
  gh_adarkroom: {
    rank: 1,
    stars: "8.4k",
    title: "小黑屋 · A Dark Room",
    repo: "doublespeakgames/adarkroom",
    license: "MPL-2.0",
    slug: "adarkroom",
    hint: "先点「生火」，随木柴、村庄与人口增长解锁建造、荒野探索与星际飞船结局！"
  },
  gh_flexboxfroggy: {
    rank: 2,
    stars: "7.4k",
    title: "青蛙过河 · Flexbox Froggy",
    repo: "thomaspark/flexboxfroggy",
    license: "MIT",
    slug: "flexboxfroggy",
    hint: "输入 CSS Flexbox 属性（如 justify-content: flex-end;）引导青蛙跳上对应荷叶，共 24 关！"
  },
  gh_serversurvival: {
    rank: 3,
    stars: "6.5k",
    title: "服务器生存战 · 云架构塔防",
    repo: "pshenok/server-survival",
    license: "MIT",
    slug: "serversurvival",
    hint: "部署 WAF 防火墙、负载均衡、缓存与数据库节点抵御流量浪涌，保住系统声誉与预算！"
  },
  gh_trust: {
    rank: 4,
    stars: "6.4k",
    title: "信任的进化 · 博弈论互动",
    repo: "ncase/trust",
    license: "CC0-1.0",
    slug: "trust",
    hint: "通过「合作」或「欺骗」的博弈回合，交互体验囚徒困境与重复博弈如何塑造信任！"
  },
  gh_untrusted: {
    rank: 5,
    stars: "4.7k",
    title: "代码逃生 · 黑客地牢",
    repo: "AlexNisnevich/untrusted",
    license: "开源",
    slug: "untrusted",
    hint: "方向键/WASD 移动主角 @ ，直接修改右侧可编辑的 JS 关卡代码并用 Ctrl+5 运行破局！"
  },
  gh_sandspiel: {
    rank: 6,
    stars: "3.2k",
    title: "落沙创世 · 物理化学沙盒",
    repo: "MaxBittker/sandspiel",
    license: "MIT",
    slug: "sandspiel",
    hint: "Rust+WASM 驱动 20 种元素自由交互（沙子/水/火/岩浆/炸药/植物/病毒/白蚁等）随心创造！"
  },
  gh_hextris: {
    rank: 7,
    stars: "2.5k",
    title: "六边形消除 · Hextris",
    repo: "Hextris/hextris",
    license: "GPL-3.0",
    slug: "hextris",
    hint: "按回车开始，←/→（或 A/D）旋转中心六边形，↓ 加速下落，同色 3 个及以上相连消除！"
  },
  gh_yulegeyu: {
    rank: 8,
    stars: "1.8k",
    title: "鱼了个鱼 · 开源羊了个羊",
    repo: "liyupi/yulegeyu",
    license: "MIT",
    slug: "yulegeyu",
    hint: "点击上层方块放入下方卡槽，3 个相同图案自动消除，还支持自选 4 档难度与道具辅助！"
  },
  gh_hexgl: {
    rank: 9,
    stars: "1.8k",
    title: "HexGL · 3D 反重力飞船",
    repo: "BKcore/HexGL",
    license: "MIT",
    slug: "hexgl",
    hint: "点击进入赛道后使用 ←/→（或 A/D）操控反重力飞船过弯冲刺！建议在画质选择中调至高画质。"
  },
  gh_pacman: {
    rank: 10,
    stars: "1.6k",
    title: "经典吃豆人 · Pac-Man",
    repo: "mumuy/pacman",
    license: "MIT",
    slug: "pacman",
    hint: "使用方向键或 WASD 穿梭迷宫吃光金豆、躲避或吞下大力丸反杀 4 只智能幽灵，空格暂停！"
  }
};

function mountGithubGame(container, ctx, cfg) {
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.width = "100%";
  wrap.style.gap = "8px";

  const bar = document.createElement("div");
  bar.style.cssText = [
    "display:flex",
    "align-items:center",
    "justify-content:space-between",
    "flex-wrap:wrap",
    "gap:8px",
    "padding:6px 10px",
    "background:#0f172a",
    "border:1px solid rgba(148,163,184,0.22)",
    "border-radius:9px",
    "font-size:12px"
  ].join(";");

  const left = document.createElement("div");
  left.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";
  left.innerHTML = `
    <span style="padding:2px 8px;border-radius:999px;background:rgba(250,204,21,0.16);border:1px solid rgba(250,204,21,0.45);color:#fde047;font-weight:700;">🏆 GitHub #${cfg.rank} · ⭐ ${cfg.stars}</span>
    <span style="padding:2px 8px;border-radius:999px;background:rgba(34,197,94,0.14);border:1px solid rgba(34,197,94,0.4);color:#86efac;font-weight:600;">🈳 简体中文</span>
    <span style="color:#94a3b8;font-size:11.5px;">开源协议: ${cfg.license}</span>
  `;

  const right = document.createElement("div");
  right.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";

  const btnStyle = "background:#1e293b;color:#e2e8f0;border:1px solid rgba(148,163,184,0.32);border-radius:7px;padding:4px 9px;font-size:11.5px;font-weight:600;cursor:pointer;text-decoration:none;";

  const btnReload = document.createElement("button");
  btnReload.type = "button";
  btnReload.style.cssText = btnStyle;
  btnReload.textContent = "🔄 重载";

  const btnFull = document.createElement("button");
  btnFull.type = "button";
  btnFull.style.cssText = btnStyle;
  btnFull.textContent = "⛶ 全屏";

  const linkNewTab = document.createElement("a");
  linkNewTab.href = `./assets/gh-games/${cfg.slug}/index.html?v=11.1`;
  linkNewTab.target = "_blank";
  linkNewTab.rel = "noopener noreferrer";
  linkNewTab.style.cssText = btnStyle;
  linkNewTab.textContent = "↗ 独立窗口";

  const linkRepo = document.createElement("a");
  linkRepo.href = `https://github.com/${cfg.repo}`;
  linkRepo.target = "_blank";
  linkRepo.rel = "noopener noreferrer";
  linkRepo.style.cssText = btnStyle;
  linkRepo.textContent = "📦 GitHub 源码";

  right.append(btnReload, btnFull, linkNewTab, linkRepo);
  bar.append(left, right);

  const iframe = document.createElement("iframe");
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "100%";
  iframe.style.height = "min(680px, 74vh)";
  iframe.style.minHeight = "520px";
  iframe.style.border = "1px solid rgba(148, 163, 184, 0.25)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#05070c";
  const baseUrl = `./assets/gh-games/${cfg.slug}/index.html?v=11.1`;
  iframe.src = baseUrl;
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  btnReload.addEventListener("click", () => {
    iframe.src = `${baseUrl}&r=${Date.now()}`;
  });
  btnFull.addEventListener("click", () => {
    try {
      iframe.requestFullscreen?.();
      iframe.focus();
    } catch (_e) {}
  });

  wrap.append(bar, iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint(cfg.hint);
  ctx.setStatus(`GitHub 开源 Top #${cfg.rank} · ⭐ ${cfg.stars} · 已汉化`);

  return {
    reset() {
      iframe.src = `${baseUrl}&r=${Date.now()}`;
    },
    destroy() {
      try {
        iframe.src = "about:blank";
        iframe.remove();
      } catch (_e) {}
    }
  };
}

export const GITHUB_TOP10_GAMES = Object.fromEntries(
  Object.entries(GH_META).map(([id, cfg]) => [
    id,
    (container, ctx) => mountGithubGame(container, ctx, cfg)
  ])
);
