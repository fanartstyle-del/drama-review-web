// 5 Classic Solo + PK Open-Source Mini-Games
// Interface: mount(container, ctx) -> { destroy(), onNetAction(msg, from), onNetStart(seed, players, myIndex) }

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== 1. 合成大西瓜 (Q弹果冻版 Suika Merge) =====
function mountSuika(container, ctx) {
  const W = 400;
  const H = 560;
  const DANGER_Y = 92;
  const FRUITS = [
    { r: 15, inner: "#ffc2d1", body: "rgba(255, 77, 109, 0.84)", rim: "rgba(255, 165, 185, 0.92)", glow: "rgba(255, 77, 109, 0.35)", emoji: "🍒", name: "樱桃", pts: 2 },
    { r: 20, inner: "#ffd6e0", body: "rgba(255, 107, 139, 0.84)", rim: "rgba(255, 182, 198, 0.92)", glow: "rgba(255, 117, 143, 0.35)", emoji: "🍓", name: "草莓", pts: 4 },
    { r: 26, inner: "#e0aaff", body: "rgba(157, 78, 221, 0.82)", rim: "rgba(210, 160, 255, 0.9)", glow: "rgba(157, 78, 221, 0.38)", emoji: "🍇", name: "葡萄", pts: 8 },
    { r: 32, inner: "#ffe1a8", body: "rgba(251, 133, 0, 0.84)", rim: "rgba(255, 200, 120, 0.92)", glow: "rgba(251, 133, 0, 0.36)", emoji: "🍊", name: "橘子", pts: 14 },
    { r: 38, inner: "#fff3b0", body: "rgba(255, 195, 18, 0.83)", rim: "rgba(255, 236, 153, 0.92)", glow: "rgba(255, 183, 3, 0.36)", emoji: "🍋", name: "香柚", pts: 22 },
    { r: 45, inner: "#ffccd5", body: "rgba(230, 57, 70, 0.83)", rim: "rgba(255, 160, 170, 0.9)", glow: "rgba(230, 57, 70, 0.38)", emoji: "🍎", name: "苹果", pts: 34 },
    { r: 53, inner: "#f1faee", body: "rgba(167, 232, 128, 0.82)", rim: "rgba(217, 249, 157, 0.92)", glow: "rgba(167, 232, 128, 0.35)", emoji: "🍐", name: "香梨", pts: 48 },
    { r: 62, inner: "#ffe5ec", body: "rgba(255, 133, 192, 0.82)", rim: "rgba(255, 200, 226, 0.92)", glow: "rgba(255, 153, 200, 0.38)", emoji: "🍑", name: "蜜桃", pts: 68 },
    { r: 72, inner: "#fff8cc", body: "rgba(255, 209, 102, 0.83)", rim: "rgba(255, 238, 173, 0.92)", glow: "rgba(255, 209, 102, 0.38)", emoji: "🍍", name: "菠萝", pts: 92 },
    { r: 83, inner: "#ecf39e", body: "rgba(140, 212, 82, 0.82)", rim: "rgba(195, 240, 140, 0.92)", glow: "rgba(140, 212, 82, 0.36)", emoji: "🍈", name: "甜瓜", pts: 130 },
    { r: 96, inner: "#b8fff8", body: "rgba(46, 196, 182, 0.83)", rim: "rgba(150, 245, 235, 0.95)", glow: "rgba(46, 196, 182, 0.44)", emoji: "🍉", name: "大西瓜", pts: 220 }
  ];

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const nextBadge = document.createElement("span");
  const holdPill = document.createElement("span");
  holdPill.textContent = "🍮 Q弹果冻 · 支持长按连续投放";
  const watermelonsEl = document.createElement("span");
  topBar.append(nextBadge, holdPill, watermelonsEl);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  wrap.append(topBar, canvas);
  container.innerHTML = "";
  container.appendChild(wrap);

  const g = canvas.getContext("2d");
  let balls = [];
  let particles = [];
  let floatTexts = [];
  let curTier = 0;
  let nextTier = 1;
  let aimX = W / 2;
  let score = 0;
  let watermelons = 0;
  let dropCooldown = 0;
  let gameOver = false;
  let dangerTimer = 0;
  let idSeq = 1;
  let rafId = 0;

  // Long-press continuous drop & combo tracking
  let isHolding = false;
  let holdTicks = 0;
  let comboCount = 0;
  let lastMergeAt = 0;

  function pickTier() {
    return Math.floor(Math.random() * 5);
  }

  function updateHud() {
    nextBadge.innerHTML = `下一个：<b>${FRUITS[nextTier].emoji} ${FRUITS[nextTier].name}</b>`;
    watermelonsEl.textContent = `🍉 西瓜数：${watermelons}`;
    ctx.setStatus(gameOver ? `游戏结束 · 最终分 ${score}` : `分数：${score}${comboCount >= 2 ? ` · 🔥连击 x${comboCount}` : ""}`);
    ctx.onScore(score, "suika");
  }

  function spawnParticles(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const spd = 1.6 + Math.random() * 3.8;
      particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 2.5 + Math.random() * 3.2, life: 1, color });
    }
  }

  function spawnFloatText(x, y, text, color = "#fde047") {
    floatTexts.push({ x, y, text, color, life: 1 });
  }

  function resetGame() {
    balls = [];
    particles = [];
    floatTexts = [];
    curTier = pickTier();
    nextTier = pickTier();
    aimX = W / 2;
    score = 0;
    watermelons = 0;
    dropCooldown = 0;
    gameOver = false;
    dangerTimer = 0;
    isHolding = false;
    holdTicks = 0;
    comboCount = 0;
    lastMergeAt = 0;
    ctx.setHint("移动鼠标/手指瞄准，点击单投或长按鼠标连续投放合成 · Q弹水晶果冻物理！");
    updateHud();
  }

  function dropFruit(clientX, cooldownTicks = 16) {
    if (gameOver || dropCooldown > 0) return false;
    if (typeof clientX === "number") {
      const rect = canvas.getBoundingClientRect();
      aimX = ((clientX - rect.left) / rect.width) * W;
    }
    const f = FRUITS[curTier];
    const clampedX = Math.max(f.r + 6, Math.min(W - f.r - 6, aimX));
    balls.push({
      id: idSeq++,
      tier: curTier,
      x: clampedX,
      y: 44,
      vx: (Math.random() - 0.5) * 0.45,
      vy: 1.7,
      r: f.r,
      squash: -0.14,
      sv: 0.08,
      rot: (Math.random() - 0.5) * 0.16,
      bornAt: performance.now()
    });
    ctx.sfx.play("drop");
    curTier = nextTier;
    nextTier = pickTier();
    dropCooldown = cooldownTicks;
    updateHud();
    return true;
  }

  function drawJellyFruit(x, y, r, f, squash = 0, rot = 0) {
    const sx = Math.max(0.7, Math.min(1.36, 1 + squash));
    const sy = 1 / sx;
    g.save();
    g.translate(x, y);
    g.scale(sx, sy);

    // Lightweight translucent outer aura (avoids costly CPU Gaussian shadowBlur)
    g.beginPath();
    g.arc(0, 0, r + Math.min(4, r * 0.1), 0, Math.PI * 2);
    g.strokeStyle = f.glow;
    g.lineWidth = Math.min(4, r * 0.12);
    g.stroke();

    // Translucent radial jelly body
    const bodyGrad = g.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.12, 0, 0, r);
    bodyGrad.addColorStop(0, f.inner);
    bodyGrad.addColorStop(0.55, f.body);
    bodyGrad.addColorStop(1, f.rim);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = bodyGrad;
    g.fill();

    // Inner bright gelatin rim
    g.lineWidth = Math.max(1.5, Math.min(3, r * 0.07));
    g.strokeStyle = "rgba(255, 255, 255, 0.42)";
    g.stroke();

    // Bottom subsurface scattering bounce glow
    g.beginPath();
    g.arc(0, r * 0.08, r * 0.78, Math.PI * 0.16, Math.PI * 0.84);
    g.strokeStyle = "rgba(255, 255, 255, 0.28)";
    g.lineWidth = Math.max(1.8, r * 0.12);
    g.lineCap = "round";
    g.stroke();

    // Emoji inside translucent fruit
    g.save();
    g.rotate(rot);
    g.globalAlpha = 0.92;
    g.font = `${Math.max(13, Math.floor(r * 0.92))}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(f.emoji, 0, 1);
    g.restore();

    // Top-left glossy specular jelly arc + sparkle dot
    g.beginPath();
    g.ellipse(-r * 0.34, -r * 0.36, r * 0.28, r * 0.13, -0.62, 0, Math.PI * 2);
    g.fillStyle = "rgba(255, 255, 255, 0.62)";
    g.fill();

    g.beginPath();
    g.arc(-r * 0.1, -r * 0.56, Math.max(1.6, r * 0.08), 0, Math.PI * 2);
    g.fillStyle = "rgba(255, 255, 255, 0.75)";
    g.fill();

    g.restore();
  }

  function stepPhysics() {
    if (ctx.isPaused?.()) {
      isHolding = false;
      return;
    }
    if (dropCooldown > 0) dropCooldown--;
    if (gameOver) return;

    // Long-press continuous auto-drop every ~15 frames (~250ms)
    if (isHolding) {
      holdTicks++;
      if (holdTicks >= 15 && dropCooldown === 0) {
        holdTicks = 0;
        dropFruit(undefined, 14);
      }
    }

    for (const b of balls) {
      b.vy += 0.34;
      b.vx *= 0.992;
      b.x += b.vx;
      b.y += b.vy;
      b.rot = Math.max(-0.4, Math.min(0.4, b.rot + b.vx * 0.012));

      // Spring-damped jelly wobble physics
      b.sv += -b.squash * 0.24;
      b.sv *= 0.80;
      b.squash = Math.max(-0.32, Math.min(0.36, b.squash + b.sv));
    }

    const toMerge = [];
    const mergedIds = new Set();
    for (let iter = 0; iter < 5; iter++) {
      for (const b of balls) {
        if (b.x - b.r < 4) {
          b.x = b.r + 4;
          if (iter === 0 && Math.abs(b.vx) > 1.2) b.sv -= Math.min(0.14, Math.abs(b.vx) * 0.03);
          b.vx = Math.abs(b.vx) * 0.34;
        }
        if (b.x + b.r > W - 4) {
          b.x = W - 4 - b.r;
          if (iter === 0 && Math.abs(b.vx) > 1.2) b.sv -= Math.min(0.14, Math.abs(b.vx) * 0.03);
          b.vx = -Math.abs(b.vx) * 0.34;
        }
        if (b.y + b.r > H - 4) {
          b.y = H - 4 - b.r;
          if (iter === 0 && b.vy > 1.4) b.sv += Math.min(0.22, b.vy * 0.034);
          b.vy = -Math.abs(b.vy) * 0.24;
          b.vx *= 0.92;
        }
      }
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          const a = balls[i];
          const b = balls[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < minDist * minDist) {
            if (iter === 0 && a.tier === b.tier && !mergedIds.has(a.id) && !mergedIds.has(b.id)) {
              mergedIds.add(a.id);
              mergedIds.add(b.id);
              toMerge.push([a, b]);
              continue;
            }
            const dist = Math.sqrt(d2) || 0.001;
            const overlap = minDist - dist;
            const nx = dx / dist;
            const ny = dy / dist;
            const massA = a.r * a.r;
            const massB = b.r * b.r;
            const ratioA = massB / (massA + massB);
            const ratioB = massA / (massA + massB);
            a.x -= nx * overlap * ratioA;
            a.y -= ny * overlap * ratioA;
            b.x += nx * overlap * ratioB;
            b.y += ny * overlap * ratioB;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              if (iter === 0 && velAlongNormal < -1.8) {
                const impact = Math.min(0.14, Math.abs(velAlongNormal) * 0.024);
                a.sv += impact;
                b.sv += impact;
              }
              const jImp = -(1 + 0.22) * velAlongNormal;
              a.vx -= jImp * nx * ratioA;
              a.vy -= jImp * ny * ratioA;
              b.vx += jImp * nx * ratioB;
              b.vy += jImp * ny * ratioB;
            }
          }
        }
      }
    }

    if (toMerge.length > 0) {
      const now = performance.now();
      balls = balls.filter((b) => !mergedIds.has(b.id));
      for (const [a, b] of toMerge) {
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        if (now - lastMergeAt < 1600) comboCount++;
        else comboCount = 1;
        lastMergeAt = now;
        const comboBonus = comboCount > 1 ? comboCount * 5 : 0;

        if (a.tier + 1 < FRUITS.length) {
          const nt = a.tier + 1;
          const nf = FRUITS[nt];
          balls.push({
            id: idSeq++,
            tier: nt,
            x: mx,
            y: Math.min(H - nf.r - 6, my),
            vx: 0,
            vy: -1.6,
            r: nf.r,
            squash: 0.28,
            sv: -0.14,
            rot: 0,
            bornAt: now
          });
          const pts = nf.pts + comboBonus;
          score += pts;
          if (nt === FRUITS.length - 1) watermelons++;
          spawnParticles(mx, my, nf.inner, 18);
          spawnFloatText(mx, my - 10, comboCount > 1 ? `+${pts} 🔥x${comboCount}` : `+${pts}`, nf.inner);
          ctx.sfx.play(nt >= 8 ? "win" : "merge");
        } else {
          const pts = 500 + comboBonus;
          score += pts;
          watermelons++;
          spawnParticles(mx, my, "#b8fff8", 24);
          spawnFloatText(mx, my - 10, `+${pts} 🍉大爆炸`, "#b8fff8");
          ctx.sfx.play("win");
        }
      }
      updateHud();
    }

    const now = performance.now();
    const above = balls.some((b) => now - b.bornAt > 1200 && b.y - b.r < DANGER_Y && Math.abs(b.vy) < 1.3);
    if (above) {
      dangerTimer++;
      if (dangerTimer > 95) {
        gameOver = true;
        isHolding = false;
        ctx.sfx.play("lose");
        updateHud();
        ctx.reportPkState?.({ score, over: true }, true);
      }
    } else {
      dangerTimer = Math.max(0, dangerTimer - 3);
    }

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      p.life -= 0.03;
    }
    particles = particles.filter((p) => p.life > 0);

    for (const ft of floatTexts) {
      ft.y -= 1.1;
      ft.life -= 0.024;
    }
    floatTexts = floatTexts.filter((ft) => ft.life > 0);
  }

  function render() {
    g.clearRect(0, 0, W, H);
    const bgGrad = g.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#0f172a");
    bgGrad.addColorStop(1, "#070b14");
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, W, H);

    // Danger line
    g.save();
    g.strokeStyle = dangerTimer > 20 ? "#ef4444" : "rgba(248, 113, 113, 0.35)";
    g.lineWidth = dangerTimer > 20 ? 2.5 : 1.5;
    g.setLineDash([7, 6]);
    g.beginPath();
    g.moveTo(6, DANGER_Y);
    g.lineTo(W - 6, DANGER_Y);
    g.stroke();
    g.restore();

    // Aim guide & pending jelly fruit
    if (!gameOver) {
      const f = FRUITS[curTier];
      const cx = Math.max(f.r + 6, Math.min(W - f.r - 6, aimX));
      g.strokeStyle = isHolding ? "rgba(56, 189, 248, 0.45)" : "rgba(148, 163, 184, 0.24)";
      g.lineWidth = isHolding ? 1.5 : 1;
      g.beginPath();
      g.moveTo(cx, 44);
      g.lineTo(cx, H - 8);
      g.stroke();

      if (isHolding) {
        const prog = Math.min(1, holdTicks / 15);
        g.beginPath();
        g.arc(cx, 44, f.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        g.strokeStyle = "#38bdf8";
        g.lineWidth = 2.5;
        g.stroke();
      }
      drawJellyFruit(cx, 44, f.r, f, 0, 0);
    }

    for (const b of balls) {
      drawJellyFruit(b.x, b.y, b.r, FRUITS[b.tier], b.squash, b.rot);
    }

    for (const p of particles) {
      g.save();
      g.globalAlpha = Math.max(0, p.life) * 0.88;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.28, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    for (const ft of floatTexts) {
      g.save();
      g.globalAlpha = Math.max(0, ft.life);
      g.fillStyle = ft.color;
      g.font = "bold 14px sans-serif";
      g.textAlign = "center";
      g.fillText(ft.text, ft.x, ft.y);
      g.restore();
    }

    if (gameOver) {
      g.fillStyle = "rgba(5, 8, 15, 0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 28px sans-serif";
      g.textAlign = "center";
      g.fillText("果冻盒装满啦!", W / 2, H / 2 - 22);
      g.font = "16px sans-serif";
      g.fillStyle = "#38bdf8";
      g.fillText(`最终得分 ${score} · 点击画布重来`, W / 2, H / 2 + 18);
    }

    stepPhysics();
    rafId = requestAnimationFrame(render);
  }

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.touches ? e.touches[0].clientX : e.clientX;
    aimX = ((x - rect.left) / rect.width) * W;
  };
  const onDown = (e) => {
    if (ctx.isPaused?.()) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (gameOver) {
      resetGame();
      return;
    }
    const x = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
    isHolding = true;
    holdTicks = 0;
    dropFruit(x, 14);
  };
  const stopHold = () => {
    isHolding = false;
    holdTicks = 0;
  };
  const onKey = (e) => {
    if (ctx.isPaused?.()) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { aimX = Math.max(20, aimX - 18); }
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { aimX = Math.min(W - 20, aimX + 18); }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (gameOver) resetGame(); else dropFruit(); }
  };

  canvas.addEventListener("mousemove", onMove);
  canvas.addEventListener("touchmove", onMove, { passive: true });
  canvas.addEventListener("mousedown", onDown);
  canvas.addEventListener("mouseleave", stopHold);
  canvas.addEventListener("touchstart", onDown, { passive: true });
  canvas.addEventListener("touchend", stopHold);
  canvas.addEventListener("touchcancel", stopHold);
  window.addEventListener("mouseup", stopHold);
  window.addEventListener("blur", stopHold);
  window.addEventListener("keydown", onKey);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("touchmove", onMove);
      canvas.removeEventListener("mousedown", onDown);
      canvas.removeEventListener("mouseleave", stopHold);
      canvas.removeEventListener("touchstart", onDown);
      canvas.removeEventListener("touchend", stopHold);
      canvas.removeEventListener("touchcancel", stopHold);
      window.removeEventListener("mouseup", stopHold);
      window.removeEventListener("blur", stopHold);
      window.removeEventListener("keydown", onKey);
    }
  };
}

// ===== 2. 2048 经典滑动 =====
function mount2048(container, ctx) {
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const undoBtn = document.createElement("button");
  undoBtn.textContent = "↶ 撤销一步";
  const maxTileEl = document.createElement("span");
  topBar.append(undoBtn, maxTileEl);

  const boardEl = document.createElement("div");
  boardEl.className = "g2048-board";
  wrap.append(topBar, boardEl);
  container.innerHTML = "";
  container.appendChild(wrap);

  let grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  let score = 0;
  let prevState = null;
  let over = false;
  let wonNotified = false;

  const TILE_STYLES = {
    0: ["#161e2e", "#64748b"],
    2: ["#1e293b", "#e2e8f0"],
    4: ["#334155", "#f8fafc"],
    8: ["#f97316", "#fff"],
    16: ["#ea580c", "#fff"],
    32: ["#ef4444", "#fff"],
    64: ["#dc2626", "#fff"],
    128: ["#eab308", "#0f172a"],
    256: ["#facc15", "#0f172a"],
    512: ["#22c55e", "#fff"],
    1024: ["#06b6d4", "#fff"],
    2048: ["#a855f7", "#fff"]
  };

  function addRandomTile() {
    const empty = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (grid[r][c] === 0) empty.push([r, c]);
    if (!empty.length) return;
    const [r, c] = empty[Math.floor(Math.random() * empty.length)];
    grid[r][c] = Math.random() < 0.9 ? 2 : 4;
  }

  function canMove() {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (grid[r][c] === 0) return true;
        if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
        if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
      }
    }
    return false;
  }

  function renderBoard() {
    boardEl.innerHTML = "";
    let maxVal = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const v = grid[r][c];
        if (v > maxVal) maxVal = v;
        const cell = document.createElement("div");
        cell.className = "g2048-cell";
        const st = TILE_STYLES[v] || ["#ec4899", "#fff"];
        cell.style.background = st[0];
        cell.style.color = st[1];
        cell.style.fontSize = v >= 1024 ? "22px" : v >= 128 ? "26px" : "30px";
        cell.textContent = v ? String(v) : "";
        boardEl.appendChild(cell);
      }
    }
    maxTileEl.textContent = `最大块：${maxVal}`;
    ctx.setStatus(over ? `无路可走 · 最终分 ${score}` : `分数：${score}`);
    ctx.onScore(score, "g2048");
    if (maxVal >= 2048 && !wonNotified) {
      wonNotified = true;
      ctx.sfx.play("win");
      ctx.setHint("🎉 恭喜合成 2048！可以继续冲刺更高记录！");
    }
  }

  function slideLine(arr) {
    const filtered = arr.filter((x) => x !== 0);
    let gained = 0;
    let merged = false;
    for (let i = 0; i < filtered.length - 1; i++) {
      if (filtered[i] === filtered[i + 1]) {
        filtered[i] *= 2;
        gained += filtered[i];
        filtered.splice(i + 1, 1);
        merged = true;
      }
    }
    while (filtered.length < 4) filtered.push(0);
    return { out: filtered, gained, merged };
  }

  function move(dir) {
    if (ctx.isPaused?.() || over) return;
    const snap = grid.map((r) => [...r]);
    const oldScore = score;
    let moved = false;
    let anyMerge = false;

    for (let i = 0; i < 4; i++) {
      let line = [];
      for (let j = 0; j < 4; j++) {
        if (dir === "left") line.push(grid[i][j]);
        else if (dir === "right") line.push(grid[i][3 - j]);
        else if (dir === "up") line.push(grid[j][i]);
        else line.push(grid[3 - j][i]);
      }
      const res = slideLine(line);
      if (res.merged) anyMerge = true;
      score += res.gained;
      for (let j = 0; j < 4; j++) {
        const val = res.out[j];
        if (dir === "left") { if (grid[i][j] !== val) moved = true; grid[i][j] = val; }
        else if (dir === "right") { if (grid[i][3 - j] !== val) moved = true; grid[i][3 - j] = val; }
        else if (dir === "up") { if (grid[j][i] !== val) moved = true; grid[j][i] = val; }
        else { if (grid[3 - j][i] !== val) moved = true; grid[3 - j][i] = val; }
      }
    }

    if (moved) {
      prevState = { grid: snap, score: oldScore };
      addRandomTile();
      ctx.sfx.play(anyMerge ? "merge" : "click");
      if (!canMove()) {
        over = true;
        ctx.sfx.play("lose");
        ctx.reportPkState?.({ score, over: true }, true);
      }
      renderBoard();
    }
  }

  function resetGame() {
    grid = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    score = 0;
    prevState = null;
    over = false;
    wonNotified = false;
    addRandomTile();
    addRandomTile();
    ctx.setHint("使用方向键 ↑↓←→ 或 WASD 合并数字，支持滑动手势与单步撤销！");
    renderBoard();
  }

  undoBtn.onclick = () => {
    if (!prevState) return;
    grid = prevState.grid.map((r) => [...r]);
    score = prevState.score;
    over = false;
    prevState = null;
    ctx.sfx.play("click");
    renderBoard();
  };

  const onKey = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) e.preventDefault();
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") move("left");
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") move("right");
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") move("up");
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") move("down");
  };

  let touchStart = null;
  const onTouchStart = (e) => { touchStart = [e.touches[0].clientX, e.touches[0].clientY]; };
  const onTouchEnd = (e) => {
    if (!touchStart) return;
    const dx = e.changedTouches[0].clientX - touchStart[0];
    const dy = e.changedTouches[0].clientY - touchStart[1];
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? "right" : "left");
    else move(dy > 0 ? "down" : "up");
  };

  window.addEventListener("keydown", onKey);
  boardEl.addEventListener("touchstart", onTouchStart, { passive: true });
  boardEl.addEventListener("touchend", onTouchEnd);
  resetGame();

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    destroy() {
      window.removeEventListener("keydown", onKey);
      boardEl.removeEventListener("touchstart", onTouchStart);
      boardEl.removeEventListener("touchend", onTouchEnd);
    }
  };
}

// ===== 3. 经典扫雷 Pro =====
function mountMinesweeper(container, ctx) {
  const LEVELS = {
    easy: { rows: 9, cols: 9, mines: 10, label: "初级 9×9" },
    medium: { rows: 14, cols: 14, mines: 30, label: "中级 14×14" },
    hard: { rows: 14, cols: 18, mines: 50, label: "高级 18×14" }
  };

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";

  const lvlBtns = document.createElement("div");
  lvlBtns.className = "game-chip-row";
  let curLvlKey = "easy";
  let flagMode = false;

  const flagToggleBtn = document.createElement("button");
  flagToggleBtn.textContent = "🚩 插旗模式: 关";
  const mineCounterEl = document.createElement("span");
  topBar.append(lvlBtns, flagToggleBtn, mineCounterEl);

  const gridEl = document.createElement("div");
  gridEl.className = "ms-grid";
  wrap.append(topBar, gridEl);
  container.innerHTML = "";
  container.appendChild(wrap);

  let cells = [];
  let firstClick = true;
  let gameOver = false;
  let won = false;
  let elapsed = 0;
  let timerId = null;

  const NUM_COLORS = ["", "#38bdf8", "#4ade80", "#f87171", "#a78bfa", "#fbbf24", "#2dd4bf", "#f472b6", "#e2e8f0"];

  function updateLevelButtons() {
    lvlBtns.innerHTML = "";
    for (const [k, v] of Object.entries(LEVELS)) {
      const b = document.createElement("button");
      b.textContent = v.label;
      if (k === curLvlKey) b.classList.add("active");
      b.onclick = () => { curLvlKey = k; updateLevelButtons(); resetGame(); };
      lvlBtns.appendChild(b);
    }
  }

  function neighbors(r, c) {
    const { rows, cols } = LEVELS[curLvlKey];
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push([nr, nc]);
      }
    }
    return out;
  }

  function placeMines(safeR, safeC) {
    const { rows, cols, mines } = LEVELS[curLvlKey];
    let placed = 0;
    while (placed < mines) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
      if (!cells[r][c].mine) {
        cells[r][c].mine = true;
        placed++;
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cells[r][c].adj = neighbors(r, c).filter(([nr, nc]) => cells[nr][nc].mine).length;
      }
    }
  }

  function reveal(r, c) {
    if (ctx.isPaused?.()) return;
    const cell = cells[r][c];
    if (cell.open || cell.flag || gameOver) return;
    if (firstClick) {
      firstClick = false;
      placeMines(r, c);
      timerId = setInterval(() => { elapsed++; updateHud(); }, 1000);
    }
    cell.open = true;
    if (cell.mine) {
      gameOver = true;
      clearInterval(timerId);
      for (const row of cells) for (const it of row) if (it.mine) it.open = true;
      ctx.sfx.play("lose");
      renderGrid();
      updateHud();
      ctx.reportPkState?.({ score: 0, over: true }, true);
      return;
    }
    ctx.sfx.play("click");
    if (cell.adj === 0) {
      const q = [[r, c]];
      while (q.length) {
        const [cr, cc] = q.shift();
        for (const [nr, nc] of neighbors(cr, cc)) {
          const nb = cells[nr][nc];
          if (!nb.open && !nb.flag && !nb.mine) {
            nb.open = true;
            if (nb.adj === 0) q.push([nr, nc]);
          }
        }
      }
    }
    checkWin();
    renderGrid();
    updateHud();
  }

  function chordReveal(r, c) {
    const cell = cells[r][c];
    if (!cell.open || cell.adj === 0 || gameOver) return;
    const nbs = neighbors(r, c);
    const flagCount = nbs.filter(([nr, nc]) => cells[nr][nc].flag).length;
    if (flagCount === cell.adj) {
      for (const [nr, nc] of nbs) {
        if (!cells[nr][nc].flag && !cells[nr][nc].open) reveal(nr, nc);
      }
    }
  }

  function toggleFlag(r, c) {
    if (ctx.isPaused?.() || gameOver) return;
    const cell = cells[r][c];
    if (cell.open) {
      chordReveal(r, c);
      return;
    }
    cell.flag = !cell.flag;
    ctx.sfx.play("drop");
    renderGrid();
    updateHud();
  }

  function checkWin() {
    const { rows, cols, mines } = LEVELS[curLvlKey];
    let opened = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (cells[r][c].open && !cells[r][c].mine) opened++;
    if (opened === rows * cols - mines) {
      won = true;
      gameOver = true;
      clearInterval(timerId);
      const pts = Math.max(100, (mines * 40) - elapsed * 2);
      ctx.sfx.play("win");
      ctx.onScore(pts, "minesweeper");
      ctx.reportPkState?.({ score: pts, over: true }, true);
    }
  }

  function updateHud() {
    const { mines } = LEVELS[curLvlKey];
    const flagged = cells.flat().filter((c) => c.flag).length;
    mineCounterEl.textContent = `💣 剩余雷：${mines - flagged} · ⏱ ${elapsed}s`;
    if (won) ctx.setStatus(`🎉 扫雷通关！用时 ${elapsed} 秒`);
    else if (gameOver) ctx.setStatus("💥 踩雷了！点上方重新开始");
    else ctx.setStatus(`扫雷进行中 · ${elapsed}s`);
  }

  function renderGrid() {
    const { rows, cols } = LEVELS[curLvlKey];
    gridEl.style.gridTemplateColumns = `repeat(${cols}, ${cols > 14 ? 26 : 32}px)`;
    gridEl.innerHTML = "";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const item = cells[r][c];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ms-cell" + (item.open ? " open" : "") + (item.mine && item.open ? " mine" : "");
        if (cols > 14) btn.classList.add("compact");
        if (item.open) {
          if (item.mine) btn.textContent = "💣";
          else if (item.adj > 0) {
            btn.textContent = String(item.adj);
            btn.style.color = NUM_COLORS[item.adj];
          }
        } else if (item.flag) {
          btn.textContent = "🚩";
        }
        btn.onclick = () => {
          if (flagMode) toggleFlag(r, c);
          else if (item.open) chordReveal(r, c);
          else reveal(r, c);
        };
        btn.oncontextmenu = (e) => {
          e.preventDefault();
          toggleFlag(r, c);
        };
        gridEl.appendChild(btn);
      }
    }
  }

  function resetGame() {
    clearInterval(timerId);
    const { rows, cols } = LEVELS[curLvlKey];
    cells = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => ({ mine: false, open: false, flag: false, adj: 0 }))
    );
    firstClick = true;
    gameOver = false;
    won = false;
    elapsed = 0;
    ctx.setHint("左键排雷，右键或开启「插旗模式」标记地雷，点击已开数字可快速扫周围！");
    renderGrid();
    updateHud();
  }

  flagToggleBtn.onclick = () => {
    flagMode = !flagMode;
    flagToggleBtn.textContent = `🚩 插旗模式: ${flagMode ? "开" : "关"}`;
    flagToggleBtn.classList.toggle("active", flagMode);
  };

  updateLevelButtons();
  resetGame();

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    destroy() {
      clearInterval(timerId);
    }
  };
}

// ===== 4. 像素飞鸟冲刺 (Flappy PK) =====
function mountFlappy(container, ctx) {
  const W = 480;
  const H = 540;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let rand = mulberry32(Date.now());
  let bird = { x: 110, y: H / 2, vy: 0 };
  let oppBird = null;
  let pipes = [];
  let frame = 0;
  let score = 0;
  let oppScore = null;
  let oppOver = false;
  let started = false;
  let over = false;
  let rafId = 0;
  let lastPosSentAt = 0;

  function resetGame(seed) {
    rand = mulberry32(seed || Date.now());
    bird = { x: 110, y: H / 2, vy: 0 };
    oppBird = ctx.isMultiplayer() ? { y: H / 2, over: false } : null;
    pipes = [];
    frame = 0;
    score = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    oppOver = false;
    started = false;
    over = false;
    lastPosSentAt = 0;
    ctx.setHint("按空格键 / W / 点击屏幕起飞冲刺！联机可见对手粉色幽灵鸟同屏竞速！");
    ctx.setStatus("准备起飞 · 得分 0");
  }

  function flap() {
    if (ctx.isPaused?.()) return;
    if (over) {
      resetGame();
      return;
    }
    if (!started) started = true;
    bird.vy = -6.8;
    ctx.sfx.play("click");
  }

  function step() {
    if (ctx.isPaused?.() || !started || over) return;
    frame++;
    bird.vy += 0.36;
    bird.y += bird.vy;

    if (frame % 92 === 1) {
      const gap = 144;
      const topH = 70 + rand() * (H - 220);
      pipes.push({ x: W + 30, top: topH, bottom: topH + gap, passed: false });
    }

    for (const p of pipes) {
      p.x -= 2.85;
      if (!p.passed && p.x + 28 < bird.x) {
        p.passed = true;
        score++;
        ctx.sfx.play("score");
        ctx.onScore(score, "flappy");
        ctx.setStatus(oppScore !== null ? `我方 ${score} 分 vs 对手 ${oppScore} 分` : `当前得分：${score}`);
        if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "flappy_pos", y: Math.round(bird.y), score, over: false }, { reliable: true });
      }
      if (bird.x + 13 > p.x && bird.x - 13 < p.x + 56) {
        if (bird.y - 13 < p.top || bird.y + 13 > p.bottom) {
          over = true;
          ctx.sfx.play("lose");
          ctx.setStatus(`坠毁！最终得分 ${score}`);
          ctx.reportPkState?.({ score, over: true }, true);
          if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "flappy_pos", y: Math.round(bird.y), score, over: true }, { reliable: true });
        }
      }
    }
    pipes = pipes.filter((p) => p.x > -70);

    if (bird.y + 14 >= H - 36 || bird.y - 14 < 0) {
      over = true;
      ctx.sfx.play("lose");
      ctx.setStatus(`坠毁！最终得分 ${score}`);
      ctx.reportPkState?.({ score, over: true }, true);
      if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "flappy_pos", y: Math.round(bird.y), score, over: true }, { reliable: true });
    }

    const now = performance.now();
    if (ctx.isMultiplayer() && !over && now - lastPosSentAt >= 105) {
      lastPosSentAt = now;
      ctx.net.sendAction({ type: "flappy_pos", y: Math.round(bird.y), score, over: false });
    }
  }

  function render() {
    step();
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0f172a");
    sky.addColorStop(1, "#1e293b");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // Stars
    g.fillStyle = "rgba(148, 163, 184, 0.35)";
    for (let i = 0; i < 18; i++) {
      const sx = ((i * 73 - frame * 0.4) % W + W) % W;
      const sy = (i * 47) % (H - 80);
      g.fillRect(sx, sy, 2, 2);
    }

    // Pipes
    for (const p of pipes) {
      const pGrad = g.createLinearGradient(p.x, 0, p.x + 56, 0);
      pGrad.addColorStop(0, "#10b981");
      pGrad.addColorStop(1, "#047857");
      g.fillStyle = pGrad;
      g.fillRect(p.x, 0, 56, p.top);
      g.fillRect(p.x - 4, p.top - 18, 64, 18);
      g.fillRect(p.x, p.bottom, 56, H - 36 - p.bottom);
      g.fillRect(p.x - 4, p.bottom, 64, 18);
    }

    // Ground
    g.fillStyle = "#334155";
    g.fillRect(0, H - 36, W, 36);
    g.fillStyle = "#22d3ee";
    g.fillRect(0, H - 36, W, 3);

    // Ghost Opponent Bird
    if (oppBird) {
      g.save();
      g.globalAlpha = oppOver ? 0.28 : 0.62;
      g.fillStyle = "#f43f5e";
      g.beginPath();
      g.arc(bird.x + 14, oppBird.y, 13, 0, Math.PI * 2);
      g.fill();
      g.font = "bold 10px sans-serif";
      g.textAlign = "center";
      g.fillStyle = "#fda4af";
      g.fillText(oppOver ? "对手💀" : "对手", bird.x + 14, oppBird.y - 18);
      g.restore();
    }

    // Bird
    g.save();
    g.translate(bird.x, bird.y);
    g.rotate(Math.max(-0.45, Math.min(0.8, bird.vy * 0.08)));
    g.fillStyle = "#facc15";
    g.beginPath();
    g.arc(0, 0, 15, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(6, -4, 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#0f172a";
    g.beginPath();
    g.arc(7.5, -4, 2.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#f97316";
    g.fillRect(11, -1, 10, 6);
    g.restore();

    // Score overlay
    g.fillStyle = "#fff";
    g.font = "bold 34px monospace";
    g.textAlign = "center";
    g.fillText(String(score), W / 2, 56);
    if (oppScore !== null) {
      g.font = "bold 13px sans-serif";
      g.fillStyle = "#38bdf8";
      g.fillText(`对手实时分：${oppScore}`, W / 2, 82);
    }

    if (!started) {
      g.fillStyle = "rgba(15, 23, 42, 0.5)";
      g.fillRect(80, H / 2 + 34, W - 160, 44);
      g.fillStyle = "#38bdf8";
      g.font = "bold 15px sans-serif";
      g.fillText("点击画布 / 按空格起飞", W / 2, H / 2 + 61);
    } else if (over) {
      g.fillStyle = "rgba(5, 8, 15, 0.72)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 28px sans-serif";
      g.fillText("撞到管道啦!", W / 2, H / 2 - 14);
      g.fillStyle = "#fff";
      g.font = "15px sans-serif";
      g.fillText(`得分 ${score} · 点击或按空格重新起飞`, W / 2, H / 2 + 22);
    }
    rafId = requestAnimationFrame(render);
  }

  const onKey = (e) => {
    if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      e.preventDefault();
      flap();
    }
  };
  const onDown = () => flap();

  canvas.addEventListener("mousedown", onDown);
  canvas.addEventListener("touchstart", onDown, { passive: true });
  window.addEventListener("keydown", onKey);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: () => resetGame(),
    onNetStart(seed) {
      resetGame(seed);
    },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "flappy_pos" || p.type === "flappy_score") {
        if (p.score !== undefined) oppScore = p.score;
        if (p.y !== undefined) oppBird = { y: p.y, over: !!p.over };
        if (p.over) oppOver = true;
        ctx.setStatus(`我方 ${score} 分 vs 对手 ${oppScore ?? 0} 分`);
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousedown", onDown);
      canvas.removeEventListener("touchstart", onDown);
      window.removeEventListener("keydown", onKey);
    }
  };
}

// ===== 5. 俄罗斯方块对战 (Tetris Battle) =====
function mountTetris(container, ctx) {
  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 26;
  const SHAPES = [
    null,
    [[1, 1, 1, 1]],
    [[2, 2], [2, 2]],
    [[0, 3, 0], [3, 3, 3]],
    [[0, 4, 4], [4, 4, 0]],
    [[5, 5, 0], [0, 5, 5]],
    [[6, 0, 0], [6, 6, 6]],
    [[0, 0, 7], [7, 7, 7]]
  ];
  const COLORS = ["", "#22d3ee", "#facc15", "#c084fc", "#4ade80", "#f87171", "#60a5fa", "#fb923c", "#64748b"];

  const wrap = document.createElement("div");
  wrap.className = "tetris-layout";
  const mainCanvas = document.createElement("canvas");
  mainCanvas.width = COLS * BLOCK;
  mainCanvas.height = ROWS * BLOCK;
  mainCanvas.className = "battle-canvas";

  const sideCol = document.createElement("div");
  sideCol.className = "tetris-side";
  const pauseBtn = document.createElement("button");
  pauseBtn.type = "button";
  pauseBtn.className = "tetris-pause-btn";
  pauseBtn.textContent = "⏸ 暂停 (P)";

  const nextLabel = document.createElement("div");
  nextLabel.className = "tetris-box-title";
  nextLabel.textContent = "下一个方块";
  const nextCanvas = document.createElement("canvas");
  nextCanvas.width = 104;
  nextCanvas.height = 76;
  nextCanvas.className = "battle-canvas";

  const holdLabel = document.createElement("div");
  holdLabel.className = "tetris-box-title";
  holdLabel.textContent = "暂存 (C)";
  const holdCanvas = document.createElement("canvas");
  holdCanvas.width = 104;
  holdCanvas.height = 76;
  holdCanvas.className = "battle-canvas";

  const oppLabel = document.createElement("div");
  oppLabel.className = "tetris-box-title";
  oppLabel.textContent = "联机对手";
  const oppCanvas = document.createElement("canvas");
  oppCanvas.width = 100;
  oppCanvas.height = 200;
  oppCanvas.className = "battle-canvas";

  sideCol.append(pauseBtn, nextLabel, nextCanvas, holdLabel, holdCanvas, oppLabel, oppCanvas);
  wrap.append(mainCanvas, sideCol);
  container.innerHTML = "";
  container.appendChild(wrap);

  const g = mainCanvas.getContext("2d");
  const ng = nextCanvas.getContext("2d");
  const hg = holdCanvas.getContext("2d");
  const og = oppCanvas.getContext("2d");

  let rand = mulberry32(Date.now());
  let board = [];
  let bag = [];
  let cur = null;
  let nextType = 1;
  let holdType = 0;
  let holdUsed = false;
  let score = 0;
  let lines = 0;
  let over = false;
  let userPaused = false;
  let dropMs = 700;
  let dropAcc = 0;
  let lastTs = 0;
  let rafId = 0;
  let oppBoard = null;

  const isEffectivePaused = () => userPaused || !!ctx.isPaused?.();

  function setPaused(flag, silent = false) {
    const nextPaused = Boolean(flag) && !over;
    if (nextPaused === userPaused) return;
    userPaused = nextPaused;
    pauseBtn.textContent = userPaused ? "▶ 继续 (P)" : "⏸ 暂停 (P)";
    pauseBtn.classList.toggle("is-paused", userPaused);
    mainCanvas.classList.toggle("tetris-canvas-paused", userPaused);
    if (!userPaused) lastTs = 0;
    if (!silent) {
      ctx.sfx.play("click");
      if (!over) {
        ctx.setStatus(
          userPaused
            ? `⏸ 已暂停 · 分数：${score} · 消行：${lines}`
            : `分数：${score} · 消行：${lines}`
        );
      }
    }
  }

  function togglePause() {
    if (over || ctx.isPaused?.()) return;
    setPaused(!userPaused);
  }

  function refillBag() {
    const arr = [1, 2, 3, 4, 5, 6, 7];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    bag.push(...arr);
  }

  function pullType() {
    if (bag.length < 3) refillBag();
    return bag.shift();
  }

  let garbageAlertText = "";
  let garbageAlertUntil = 0;

  function spawnPiece(type = pullType()) {
    const m = SHAPES[type].map((r) => [...r]);
    cur = { m, type, x: Math.floor((COLS - m[0].length) / 2), y: 0 };
    holdUsed = false;
    if (collides(cur.m, cur.x, cur.y)) {
      over = true;
      setPaused(false, true);
      pauseBtn.disabled = true;
      ctx.sfx.play("lose");
      ctx.setStatus(`方块到顶 · 最终分 ${score}`);
      ctx.reportPkState?.({ score, over: true }, true);
      if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "tetris_lose", score }, { reliable: true });
    }
  }

  function collides(mat, px, py) {
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        const nx = px + c, ny = py + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }

  function mergePiece() {
    for (let r = 0; r < cur.m.length; r++) {
      for (let c = 0; c < cur.m[r].length; c++) {
        if (cur.m[r][c] && cur.y + r >= 0) {
          board[cur.y + r][cur.x + c] = cur.m[r][c];
        }
      }
    }
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r].every((v) => v > 0)) {
        board.splice(r, 1);
        board.unshift(new Array(COLS).fill(0));
        cleared++;
        r++;
      }
    }
    if (cleared > 0) {
      const pts = [0, 100, 300, 500, 800][cleared] || 800;
      score += pts;
      lines += cleared;
      dropMs = Math.max(150, 700 - lines * 14);
      ctx.sfx.play("clear");
      if (ctx.isMultiplayer() && cleared >= 2) {
        ctx.net.sendAction({ type: "tetris_garbage", lines: cleared === 4 ? 4 : cleared - 1 }, { reliable: true });
      }
    } else {
      ctx.sfx.play("drop");
    }
    ctx.onScore(score, "tetris");
    ctx.setStatus(`分数：${score} · 消行：${lines}`);
    if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "tetris_board", board });
    const t = nextType;
    nextType = pullType();
    spawnPiece(t);
  }

  function addGarbage(count) {
    if (over) return;
    const hole = Math.floor(Math.random() * COLS);
    for (let i = 0; i < count; i++) {
      board.shift();
      const row = new Array(COLS).fill(8);
      row[hole] = 0;
      board.push(row);
    }
    ctx.sfx.play("alarm");
    garbageAlertText = `⚠️ 对手给你送来 ${count} 行垃圾行！`;
    garbageAlertUntil = performance.now() + 1400;
  }

  function rotatePiece() {
    const rot = cur.m[0].map((_, idx) => cur.m.map((row) => row[idx]).reverse());
    for (const kick of [0, -1, 1, -2, 2]) {
      if (!collides(rot, cur.x + kick, cur.y)) {
        cur.m = rot;
        cur.x += kick;
        ctx.sfx.play("click");
        return;
      }
    }
  }

  function holdPiece() {
    if (holdUsed || over) return;
    const oldHold = holdType;
    holdType = cur.type;
    if (oldHold) {
      spawnPiece(oldHold);
    } else {
      const t = nextType;
      nextType = pullType();
      spawnPiece(t);
    }
    holdUsed = true;
    ctx.sfx.play("click");
  }

  function hardDrop() {
    if (over) return;
    while (!collides(cur.m, cur.x, cur.y + 1)) {
      cur.y++;
      score += 2;
    }
    mergePiece();
  }

  function drawMini(cg, type) {
    cg.fillStyle = "#0b1120";
    cg.fillRect(0, 0, 104, 76);
    if (!type) return;
    const m = SHAPES[type];
    const sz = 18;
    const ox = (104 - m[0].length * sz) / 2;
    const oy = (76 - m.length * sz) / 2;
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (m[r][c]) {
          cg.fillStyle = COLORS[m[r][c]];
          cg.fillRect(ox + c * sz + 1, oy + r * sz + 1, sz - 2, sz - 2);
        }
      }
    }
  }

  function drawOpp() {
    og.fillStyle = "#0b1120";
    og.fillRect(0, 0, 100, 200);
    if (!oppBoard) {
      og.fillStyle = "#64748b";
      og.font = "11px sans-serif";
      og.textAlign = "center";
      og.fillText(ctx.isMultiplayer() ? "等待对手同步" : "单人模式", 50, 96);
      return;
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = oppBoard[r]?.[c] || 0;
        if (v) {
          og.fillStyle = COLORS[v] || "#94a3b8";
          og.fillRect(c * 10 + 1, r * 10 + 1, 8, 8);
        }
      }
    }
  }

  function render(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(ts - lastTs, 100);
    lastTs = ts;
    if (!over && !isEffectivePaused()) {
      dropAcc += dt;
      if (dropAcc >= dropMs) {
        dropAcc = 0;
        if (!collides(cur.m, cur.x, cur.y + 1)) cur.y++;
        else mergePiece();
      }
    }

    g.fillStyle = "#090d16";
    g.fillRect(0, 0, mainCanvas.width, mainCanvas.height);
    g.strokeStyle = "rgba(148,163,184,0.08)";
    for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(c * BLOCK, 0); g.lineTo(c * BLOCK, ROWS * BLOCK); g.stroke(); }
    for (let r = 1; r < ROWS; r++) { g.beginPath(); g.moveTo(0, r * BLOCK); g.lineTo(COLS * BLOCK, r * BLOCK); g.stroke(); }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = board[r][c];
        if (v) {
          g.fillStyle = COLORS[v];
          g.fillRect(c * BLOCK + 1, r * BLOCK + 1, BLOCK - 2, BLOCK - 2);
        }
      }
    }

    if (cur && !over) {
      let gy = cur.y;
      while (!collides(cur.m, cur.x, gy + 1)) gy++;
      g.fillStyle = "rgba(255,255,255,0.14)";
      for (let r = 0; r < cur.m.length; r++) {
        for (let c = 0; c < cur.m[r].length; c++) {
          if (cur.m[r][c]) g.fillRect((cur.x + c) * BLOCK + 2, (gy + r) * BLOCK + 2, BLOCK - 4, BLOCK - 4);
        }
      }
      for (let r = 0; r < cur.m.length; r++) {
        for (let c = 0; c < cur.m[r].length; c++) {
          if (cur.m[r][c]) {
            g.fillStyle = COLORS[cur.m[r][c]];
            g.fillRect((cur.x + c) * BLOCK + 1, (cur.y + r) * BLOCK + 1, BLOCK - 2, BLOCK - 2);
          }
        }
      }
    }

    if (garbageAlertUntil > performance.now() && !over) {
      g.fillStyle = "rgba(239, 68, 68, 0.86)";
      g.fillRect(0, 8, mainCanvas.width, 28);
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.textAlign = "center";
      g.fillText(garbageAlertText, mainCanvas.width / 2, 27);
    }

    if (over) {
      g.fillStyle = "rgba(5, 8, 15, 0.78)";
      g.fillRect(0, 0, mainCanvas.width, mainCanvas.height);
      g.fillStyle = "#fff";
      g.font = "bold 24px sans-serif";
      g.textAlign = "center";
      g.fillText("对局结束", mainCanvas.width / 2, mainCanvas.height / 2 - 12);
      g.font = "14px sans-serif";
      g.fillStyle = "#38bdf8";
      g.fillText(`得分 ${score} · 消行 ${lines}`, mainCanvas.width / 2, mainCanvas.height / 2 + 18);
    } else if (userPaused) {
      g.fillStyle = "rgba(5, 8, 15, 0.78)";
      g.fillRect(0, 0, mainCanvas.width, mainCanvas.height);
      g.fillStyle = "#fff";
      g.font = "bold 24px sans-serif";
      g.textAlign = "center";
      g.fillText("已暂停", mainCanvas.width / 2, mainCanvas.height / 2 - 12);
      g.font = "13px sans-serif";
      g.fillStyle = "#38bdf8";
      g.fillText("按 P / Esc 或点击此处继续", mainCanvas.width / 2, mainCanvas.height / 2 + 18);
    }

    drawMini(ng, nextType);
    drawMini(hg, holdType);
    drawOpp();
    rafId = requestAnimationFrame(render);
  }

  function resetGame(seed) {
    rand = mulberry32(seed || Date.now());
    board = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
    bag = [];
    score = 0;
    lines = 0;
    over = false;
    setPaused(false, true);
    pauseBtn.disabled = false;
    dropMs = 700;
    dropAcc = 0;
    lastTs = 0;
    holdType = 0;
    holdUsed = false;
    oppBoard = null;
    nextType = pullType();
    spawnPiece();
    ctx.setHint("← → 移动 · ↑/W 旋转 · ↓ 加速 · Space 硬降 · C 暂存 · P/Esc 暂停");
    ctx.setStatus("分数：0 · 消行：0");
  }

  const onKey = (e) => {
    const tag = (e.target?.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (!ctx.isPaused?.() && !over && (e.key === "p" || e.key === "P" || e.key === "Escape")) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (isEffectivePaused()) return;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    if (over) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { if (!collides(cur.m, cur.x - 1, cur.y)) cur.x--; }
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { if (!collides(cur.m, cur.x + 1, cur.y)) cur.x++; }
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { if (!collides(cur.m, cur.x, cur.y + 1)) { cur.y++; score += 1; } }
    else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") rotatePiece();
    else if (e.key === " ") hardDrop();
    else if (e.key === "c" || e.key === "C" || e.key === "Shift") holdPiece();
  };

  const onPauseBtnClick = () => {
    togglePause();
    pauseBtn.blur();
  };
  const onCanvasClick = () => {
    if (userPaused && !over && !ctx.isPaused?.()) setPaused(false);
  };
  const onVisibilityChange = () => {
    if (document.hidden && !ctx.isMultiplayer() && !over && !userPaused) {
      setPaused(true, true);
      ctx.setStatus(`⏸ 已自动暂停 · 分数：${score} · 消行：${lines}`);
    }
  };

  pauseBtn.addEventListener("click", onPauseBtnClick);
  mainCanvas.addEventListener("click", onCanvasClick);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("keydown", onKey);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: () => resetGame(),
    onNetStart(seed) { resetGame(seed); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "tetris_board") oppBoard = p.board;
      else if (p.type === "tetris_garbage") addGarbage(p.lines || 1);
      else if (p.type === "tetris_lose") {
        ctx.sfx.play("win");
        ctx.setStatus("🏆 对手方块封顶，你赢了！");
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      pauseBtn.removeEventListener("click", onPauseBtnClick);
      mainCanvas.removeEventListener("click", onCanvasClick);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("keydown", onKey);
    }
  };
}

export const SOLO_GAMES = {
  suika: mountSuika,
  g2048: mount2048,
  minesweeper: mountMinesweeper,
  flappy: mountFlappy,
  tetris: mountTetris
};
