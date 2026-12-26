// Crispy Doom 7.2 WASM Host (Freelook 360°+Vertical Pitch, Tactical Crosshair, Aim Assist & True Co-op / Deathmatch Netplay)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

function mountCrispyDoom(container, ctx, mode, hintText) {
  let doomDm = false;
  let activeSeed = "";
  let hostPeerId = "";
  let guestIds = [];
  let mySlot = 0;

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.width = "100%";
  wrap.style.gap = "8px";

  // Multiplayer Co-op / Deathmatch switcher bar
  const mpBar = document.createElement("div");
  mpBar.style.display = "flex";
  mpBar.style.alignItems = "center";
  mpBar.style.justifyContent = "center";
  mpBar.style.flexWrap = "wrap";
  mpBar.style.gap = "8px";
  mpBar.style.fontSize = "12px";

  const mpLabel = document.createElement("span");
  mpLabel.style.color = "#94a3b8";
  mpLabel.textContent = "联机玩法:";

  const btnCoop = document.createElement("button");
  btnCoop.type = "button";
  btnCoop.textContent = "🤝 合作闯关";

  const btnDm = document.createElement("button");
  btnDm.type = "button";
  btnDm.textContent = "💀 死斗对战";

  const mpNote = document.createElement("span");
  mpNote.style.color = "#64748b";
  mpNote.style.fontSize = "11.5px";
  mpNote.textContent = "建房开局后，双方将进入同一张地图并肩打怪或互相 PK";

  function renderModeButtons() {
    const activeStyle = "background:rgba(14,165,233,0.22);border:1px solid rgba(56,189,248,0.65);color:#bae6fd;border-radius:7px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;";
    const dmActiveStyle = "background:rgba(244,63,94,0.22);border:1px solid rgba(251,113,133,0.65);color:#fecdd3;border-radius:7px;padding:4px 10px;font-size:12px;font-weight:700;cursor:pointer;";
    const idleStyle = "background:#1e293b;border:1px solid rgba(148,163,184,0.32);color:#cbd5e1;border-radius:7px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;";
    btnCoop.style.cssText = !doomDm ? activeStyle : idleStyle;
    btnDm.style.cssText = doomDm ? dmActiveStyle : idleStyle;
  }

  function setDoomDm(nextDm, broadcast = false) {
    doomDm = !!nextDm;
    renderModeButtons();
    if (broadcast && ctx.isMultiplayer()) {
      ctx.net?.sendAction({ type: "doom_mode", dm: doomDm ? 1 : 0 }, { reliable: true });
    }
  }

  btnCoop.addEventListener("click", () => {
    if (ctx.isMultiplayer() && ctx.getMyIndex() !== 0) return;
    setDoomDm(false, true);
  });
  btnDm.addEventListener("click", () => {
    if (ctx.isMultiplayer() && ctx.getMyIndex() !== 0) return;
    setDoomDm(true, true);
  });

  renderModeButtons();
  mpBar.append(mpLabel, btnCoop, btnDm, mpNote);

  const iframe = document.createElement("iframe");
  iframe.allow = "fullscreen; pointer-lock; autoplay";
  iframe.style.width = "min(820px, 100%)";
  iframe.style.height = "560px";
  iframe.style.border = "1px solid rgba(148, 163, 184, 0.25)";
  iframe.style.borderRadius = "10px";
  iframe.style.background = "#05070c";
  iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=11.1`;
  iframe.addEventListener("load", () => {
    try {
      iframe.focus();
      iframe.contentWindow?.focus();
    } catch (_e) {}
  });

  wrap.append(mpBar, iframe);
  container.innerHTML = "";
  container.appendChild(wrap);

  ctx.setHint(hintText);
  ctx.setStatus(mode === "doom2" ? "毁灭战士 2 中文版 · 全视角+跳跃+磁吸+联机" : "毁灭战士 1 中文版 · 全视角+跳跃+磁吸+联机");

  function onWinMessage(ev) {
    if (ev.source !== iframe.contentWindow) return;
    const d = ev?.data;
    if (!d) return;

    if (d.__doomNet === "tx") {
      if (!activeSeed || String(d.seed) !== activeSeed) return;
      ctx.net?.sendAction(
        {
          type: "doom_pkt",
          seed: activeSeed,
          to: String(d.to || "host"),
          b64: String(d.b64 || "")
        },
        { reliable: false }
      );
      return;
    }

    if (d.__doomStats) {
      const kills = Number(d.kills) || 0;
      if (kills > 0) ctx.onScore?.(kills, mode === "doom2" ? "doom2_px" : "doom1_px");
      return;
    }

    if (d.__doomNet === "stats") {
      if (!activeSeed || String(d.seed) !== activeSeed) return;
      const kills = Number(d.kills) || 0;
      const hp = Number(d.hp) || 0;
      const over = !!(d.inLevel && doomDm && hp <= 0);
      if (kills > 0) ctx.onScore?.(kills, mode === "doom2" ? "doom2_px" : "doom1_px");
      ctx.reportPkState?.({
        score: kills,
        over,
        statusText: d.inLevel ? `生命 ${hp}% · ${doomDm ? "击杀玩家" : "杀怪"} ${kills}` : "同图连接中..."
      });
    }
  }

  window.addEventListener("message", onWinMessage);

  return {
    reset() {
      activeSeed = "";
      iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&v=11.1&r=${Date.now()}`;
    },
    onNetStart(seed, players = [], myIdx = 0) {
      activeSeed = String(seed || Date.now());
      mySlot = Number(myIdx) || 0;
      hostPeerId = players?.[0]?.id || "";
      guestIds = (players || []).slice(1).map((p) => p?.id || "");
      const count = Math.min(4, Math.max(2, (players || []).length || 2));

      if (mySlot === 0) {
        iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&net=host&players=${count}&dm=${doomDm ? 1 : 0}&seed=${encodeURIComponent(activeSeed)}&v=11.1&r=${Date.now()}`;
        ctx.setStatus(doomDm ? "💀 同图死斗主机 · 房主开服" : "🤝 同图合作主机 · 房主开服");
      } else {
        iframe.src = `./doom-runner.html?mode=${encodeURIComponent(mode)}&net=guest&players=${count}&dm=${doomDm ? 1 : 0}&seed=${encodeURIComponent(activeSeed)}&v=11.1&r=${Date.now()}`;
        ctx.setStatus(doomDm ? "💀 同图死斗接入中..." : "🤝 同图合作接入中...");
      }
      ctx.setHint(
        doomDm
          ? "死斗 PK 已联机！点击画面锁定鼠标 360°+上下瞄准 + 磁吸锁定对手，谁击杀多获胜！"
          : "合作闯关已联机！双方出生在同一张地图里并肩打怪，按 E/右键开门，F/左键开火！"
      );
    },
    onNetAction(msg) {
      const p = msg?.payload || {};
      if (p.type === "doom_mode") {
        setDoomDm(Number(p.dm) === 1, false);
        return;
      }
      if (p.type === "doom_pkt") {
        if (!activeSeed || String(p.seed) !== activeSeed) return;
        let fromSlot = 0;
        if (mySlot === 0) {
          const gIdx = guestIds.indexOf(msg.fromId || "");
          fromSlot = gIdx >= 0 ? gIdx + 1 : 1;
        } else {
          if (hostPeerId && msg.fromId && msg.fromId !== hostPeerId) return;
          fromSlot = 0;
        }
        try {
          iframe.contentWindow?.postMessage(
            { __doomNet: "rx", seed: activeSeed, fromSlot, b64: p.b64 || "" },
            "*"
          );
        } catch (_e) {}
      }
    },
    destroy() {
      window.removeEventListener("message", onWinMessage);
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
      "点击画面锁定鼠标：360°+上下自由环视 · 空格跳跃（类雷神之锤）· E/右键开门 · 磁吸锁敌 · 支持 2 人真同图合作/死斗！"
    ),
  doom2_px: (container, ctx) =>
    mountCrispyDoom(
      container,
      ctx,
      "doom2",
      "点击画面锁定鼠标：360°+上下自由环视 · 空格跳跃（类雷神之锤）· E/右键开门 · 磁吸锁敌 · 支持 2 人同图联合闯关/死斗"
    )
};
