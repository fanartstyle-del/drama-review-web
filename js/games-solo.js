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
const TETRIS_SITE_SIG = "drama-battle-v1";
const TETRIS_CLOUD_API_BASE = "https://drama-battle-cloud.guangzhizhitianguangzhi.workers.dev";
const TETRIS_CLOUD_OVERRIDE_KEY = "drama_battle_cloud_api_v119";
const TETRIS_UID_KEY = "drama_battle_tetris_uid_v1";
const TETRIS_LB_CACHE_KEY = "drama_battle_tetris_lb_cache_v1";
const TETRIS_MQTT_LB_TOPIC = "drama_battle_vlan_v5/1eihtlr0mv7/leaderboard/tetris";

function getTetrisCloudBase() {
  try {
    const custom = String(localStorage.getItem(TETRIS_CLOUD_OVERRIDE_KEY) || "").trim().replace(/\/+$/, "");
    if (/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(custom)) return custom;
  } catch (_e) {}
  return TETRIS_CLOUD_API_BASE;
}

function getStableTetrisPlayerId() {
  try {
    const saved = String(localStorage.getItem(TETRIS_UID_KEY) || "").trim();
    if (/^[A-Za-z0-9_-]{4,48}$/.test(saved)) return saved;
    const next = `TR_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    localStorage.setItem(TETRIS_UID_KEY, next);
    return next;
  } catch (_e) {
    return `TR_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  }
}

function readCachedLeaderboard() {
  try {
    const raw = localStorage.getItem(TETRIS_LB_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_e) {
    return [];
  }
}

function writeCachedLeaderboard(entries) {
  try {
    if (Array.isArray(entries)) {
      localStorage.setItem(TETRIS_LB_CACHE_KEY, JSON.stringify(entries.slice(0, 20)));
    }
  } catch (_e) {}
}

function mergeLeaderboardEntry(list, item) {
  const map = new Map();
  for (const r of (Array.isArray(list) ? list : [])) {
    if (!r || !r.playerId) continue;
    map.set(r.playerId, {
      playerId: String(r.playerId),
      nick: String(r.nick || "战士").slice(0, 18),
      avatar: String(r.avatar || "⚡").slice(0, 6),
      score: Math.max(0, Math.floor(Number(r.score) || 0)),
      lines: Math.max(0, Math.floor(Number(r.lines) || 0)),
      updatedAt: Number(r.updatedAt) || 0
    });
  }
  if (item && item.playerId) {
    const prev = map.get(item.playerId);
    const nextScore = Math.max(0, Math.floor(Number(item.score) || 0));
    const isNew = !prev || nextScore > prev.score;
    map.set(item.playerId, {
      playerId: String(item.playerId),
      nick: String(item.nick || prev?.nick || "战士").slice(0, 18),
      avatar: String(item.avatar || prev?.avatar || "⚡").slice(0, 6),
      score: isNew ? nextScore : prev.score,
      lines: isNew ? Math.max(0, Math.floor(Number(item.lines) || 0)) : Math.max(prev?.lines || 0, Math.floor(Number(item.lines) || 0)),
      updatedAt: isNew ? Date.now() : (prev?.updatedAt || Date.now())
    });
  }
  return Array.from(map.values())
    .sort((a, b) => (b.score - a.score) || (a.updatedAt - b.updatedAt))
    .slice(0, 20)
    .map((r, idx) => ({ ...r, rank: idx + 1 }));
}

function mountTetris(container, ctx) {
  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 26;
  const DOUBLE_SPACE_MS = 320;
  // 保持原版方块形状与色彩资产不变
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

  const boardCol = document.createElement("div");
  boardCol.className = "tetris-board-col";
  const overtakeBannerEl = document.createElement("div");
  overtakeBannerEl.className = "tetris-overtake-banner";
  overtakeBannerEl.hidden = true;
  const mainCanvas = document.createElement("canvas");
  mainCanvas.width = COLS * BLOCK;
  mainCanvas.height = ROWS * BLOCK;
  mainCanvas.className = "battle-canvas";
  boardCol.append(overtakeBannerEl, mainCanvas);

  const sideCol = document.createElement("div");
  sideCol.className = "tetris-side";
  const pauseBtn = document.createElement("button");
  pauseBtn.type = "button";
  pauseBtn.className = "tetris-pause-btn";
  pauseBtn.textContent = "⏸ 暂停 (P)";

  const hudCard = document.createElement("div");
  hudCard.className = "tetris-hud-card";
  const scoreValEl = document.createElement("div");
  scoreValEl.className = "tetris-hud-val";
  scoreValEl.textContent = "0";
  const gainEl = document.createElement("div");
  gainEl.className = "tetris-hud-gain";
  const linesValEl = document.createElement("div");
  linesValEl.className = "tetris-hud-val";
  linesValEl.textContent = "0";
  const comboTagEl = document.createElement("div");
  comboTagEl.className = "tetris-combo-tag";
  comboTagEl.hidden = true;
  const lvlRow = document.createElement("div");
  lvlRow.className = "tetris-lvl-row";
  const lvlHead = document.createElement("div");
  lvlHead.className = "tetris-lvl-head";
  const lvlValEl = document.createElement("span");
  lvlValEl.textContent = "Lv.1";
  const lvlSubEl = document.createElement("span");
  lvlSubEl.textContent = "0/10";
  lvlHead.append(lvlValEl, lvlSubEl);
  const lvlTrack = document.createElement("div");
  lvlTrack.className = "tetris-lvl-track";
  const lvlFillEl = document.createElement("div");
  lvlFillEl.className = "tetris-lvl-fill";
  lvlTrack.appendChild(lvlFillEl);
  lvlRow.append(lvlHead, lvlTrack);
  const sRow = document.createElement("div");
  sRow.className = "tetris-hud-row";
  const sLbl = document.createElement("div");
  sLbl.className = "tetris-hud-lbl";
  sLbl.textContent = "当前得分";
  sRow.append(sLbl, scoreValEl, gainEl);
  const lRow = document.createElement("div");
  lRow.className = "tetris-hud-row";
  const lLbl = document.createElement("div");
  lLbl.className = "tetris-hud-lbl";
  lLbl.textContent = "累计消行";
  lRow.append(lLbl, linesValEl);
  hudCard.append(sRow, lRow, lvlRow, comboTagEl);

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
  oppCanvas.height = 170;
  oppCanvas.className = "battle-canvas";

  sideCol.append(pauseBtn, hudCard, nextLabel, nextCanvas, holdLabel, holdCanvas, oppLabel, oppCanvas);

  // Server Leaderboard Card
  const rankCard = document.createElement("div");
  rankCard.className = "tetris-rank-card";
  const rankHead = document.createElement("div");
  rankHead.className = "tetris-rank-head";
  const rankTitle = document.createElement("span");
  rankTitle.className = "tetris-rank-title";
  rankTitle.textContent = "🏆 服务器排行榜";
  const rankTools = document.createElement("div");
  rankTools.className = "tetris-rank-tools";
  const rankSrcEl = document.createElement("span");
  rankSrcEl.className = "tetris-rank-src";
  rankSrcEl.textContent = "同步中";
  const rankRefreshBtn = document.createElement("button");
  rankRefreshBtn.type = "button";
  rankRefreshBtn.className = "tetris-rank-refresh";
  rankRefreshBtn.textContent = "🔄";
  rankRefreshBtn.title = "刷新服务器排行榜";
  rankTools.append(rankSrcEl, rankRefreshBtn);
  rankHead.append(rankTitle, rankTools);

  const rankMeBar = document.createElement("div");
  rankMeBar.className = "tetris-rank-me-bar";
  const rankMeBestEl = document.createElement("span");
  rankMeBestEl.textContent = "我的纪录：0";
  const rankMePosEl = document.createElement("span");
  rankMePosEl.textContent = "排名：未上榜";
  rankMeBar.append(rankMeBestEl, rankMePosEl);

  const rankListEl = document.createElement("div");
  rankListEl.className = "tetris-rank-list";
  const rankFootEl = document.createElement("div");
  rankFootEl.className = "tetris-rank-foot";
  rankFootEl.textContent = "对局结束或破纪录自动上传服务器榜（可在右上 ⚙️ 修改玩家代号）";

  rankCard.append(rankHead, rankMeBar, rankListEl, rankFootEl);
  wrap.append(boardCol, sideCol, rankCard);
  container.innerHTML = "";
  container.appendChild(wrap);

  const g = mainCanvas.getContext("2d");
  const ng = nextCanvas.getContext("2d");
  const hg = holdCanvas.getContext("2d");
  const og = oppCanvas.getContext("2d");

  const LOCK_DELAY_MS = 450;
  const MAX_LOCK_RESETS = 10;
  const DAS_MS = 135;
  const ARR_MS = 32;

  let rand = mulberry32(Date.now());
  let board = [];
  let bag = [];
  let cur = null;
  let nextType = 1;
  let holdType = 0;
  let holdUsed = false;
  let score = 0;
  let displayScore = 0;
  let lines = 0;
  let level = 1;
  let combo = 0;
  let lastClearWasTetris = false;
  let over = false;
  let userPaused = false;
  let dropMs = 700;
  let dropAcc = 0;
  let lockAcc = 0;
  let lockResets = 0;
  let lastTs = 0;
  let rafId = 0;
  let oppBoard = null;
  let destroyed = false;

  // Smooth horizontal DAS/ARR state
  let heldHorizDir = 0;
  let dasElapsed = 0;
  let arrElapsed = 0;

  // Double-Space state
  let lastSpaceTapAt = 0;
  let spaceHintUntil = 0;

  // Visual & physical feedback state (TETR.IO / Tetris Effect inspired)
  let clearFlashes = [];
  let lockedCells = [];
  let shockwaves = [];
  let particles = [];
  let dropBeams = [];
  let scorePopups = [];
  let shakeUntil = 0;
  let shakeMag = 0;
  let boardOffsetY = 0;
  let boardVelY = 0;
  let boardScaleX = 1;
  let boardScaleY = 1;
  let hitstopUntil = 0;
  let boardFlashColor = "";
  let boardFlashUntil = 0;
  let hudPopTimer = null;
  let hudGainTimer = null;
  let overtakeTimer = null;
  const surpassedIds = new Set();

  // Leaderboard client state
  const myPlayerId = getStableTetrisPlayerId();
  let leaderboardEntries = readCachedLeaderboard();
  let leaderboardMe = null;
  let leaderboardTotal = leaderboardEntries.length;
  let leaderboardSource = "local";
  let lastServerBest = 0;
  let lastServerSubmitAt = 0;
  let prefersLocalServer = null; // null = unknown, true = use /api/battle/leaderboard, false = use cloud D1

  function currentPlayerIdentity() {
    const prof = ctx.getProfile?.() || ctx.net?.getMe?.() || {};
    return {
      playerId: myPlayerId,
      nick: String(prof.nick || "战士").trim().slice(0, 18) || "战士",
      avatar: String(prof.avatar || "⚡").trim().slice(0, 6) || "⚡"
    };
  }

  function renderLeaderboard() {
    if (destroyed) return;
    const srcLabels = {
      "cloud-d1": "☁️ 云端服",
      "site-server": "🖥️ 本机服",
      "vlan-mqtt": "🌐 局域网",
      "local": "💾 本地"
    };
    rankSrcEl.textContent = srcLabels[leaderboardSource] || "☁️ 服务器";
    const myEntry = leaderboardMe || leaderboardEntries.find((e) => e.playerId === myPlayerId) || null;
    if (myEntry) {
      lastServerBest = Math.max(lastServerBest, Number(myEntry.score) || 0);
      rankMeBestEl.textContent = `我的纪录：${myEntry.score}`;
      rankMePosEl.textContent = `第 ${myEntry.rank} 名 / ${Math.max(leaderboardTotal, leaderboardEntries.length)} 人`;
    } else {
      rankMeBestEl.textContent = `我的纪录：${lastServerBest}`;
      rankMePosEl.textContent = `共 ${Math.max(leaderboardTotal, leaderboardEntries.length)} 位玩家`;
    }

    rankListEl.innerHTML = "";
    if (!leaderboardEntries.length) {
      const empty = document.createElement("div");
      empty.className = "tetris-rank-empty";
      empty.textContent = "暂无服务器成绩，完成一局即可抢占榜首！";
      rankListEl.appendChild(empty);
      return;
    }

    for (const item of leaderboardEntries) {
      const row = document.createElement("div");
      const rk = Number(item.rank) || 0;
      row.className = "tetris-rank-row"
        + (rk === 1 ? " top1" : rk === 2 ? " top2" : rk === 3 ? " top3" : "")
        + (item.playerId === myPlayerId ? " is-me" : "");

      const posEl = document.createElement("span");
      posEl.className = "tetris-rank-pos";
      posEl.textContent = rk === 1 ? "🥇" : rk === 2 ? "🥈" : rk === 3 ? "🥉" : `#${rk}`;

      const userEl = document.createElement("div");
      userEl.className = "tetris-rank-user";
      const avEl = document.createElement("span");
      avEl.textContent = item.avatar || "⚡";
      const nickEl = document.createElement("span");
      nickEl.className = "tetris-rank-nick";
      nickEl.textContent = item.nick || "战士";
      userEl.append(avEl, nickEl);
      if (item.playerId === myPlayerId) {
        const meTag = document.createElement("span");
        meTag.className = "tetris-rank-me-tag";
        meTag.textContent = "我";
        userEl.appendChild(meTag);
      }

      const numsEl = document.createElement("div");
      numsEl.className = "tetris-rank-nums";
      const scEl = document.createElement("span");
      scEl.className = "tetris-rank-score";
      scEl.textContent = String(item.score || 0);
      const lnEl = document.createElement("span");
      lnEl.className = "tetris-rank-lines";
      lnEl.textContent = `${item.lines || 0} 行`;
      numsEl.append(scEl, lnEl);

      row.append(posEl, userEl, numsEl);
      rankListEl.appendChild(row);
    }
  }

  async function requestServerLeaderboard(method, payload = null) {
    const canTrySameOrigin = typeof location !== "undefined"
      && (location.protocol === "http:" || location.protocol === "https:")
      && !String(location.hostname || "").endsWith(".github.io");

    const doFetch = async (url, timeoutMs = 4500) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method,
          headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
          body: method === "POST" ? JSON.stringify(payload) : undefined,
          signal: ctrl.signal
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        return data;
      } finally {
        clearTimeout(timer);
      }
    };

    if (canTrySameOrigin && prefersLocalServer !== false) {
      try {
        const localUrl = method === "GET"
          ? `/api/battle/leaderboard?gameId=tetris&playerId=${encodeURIComponent(myPlayerId)}&limit=20`
          : "/api/battle/leaderboard";
        const data = await doFetch(localUrl, 2200);
        prefersLocalServer = true;
        return data;
      } catch (_e) {
        if (prefersLocalServer === null) prefersLocalServer = false;
      }
    }

    const cloudBase = getTetrisCloudBase();
    const cloudUrl = method === "GET"
      ? `${cloudBase}/api/leaderboard?gameId=tetris&playerId=${encodeURIComponent(myPlayerId)}&limit=20`
      : `${cloudBase}/api/leaderboard`;
    return await doFetch(cloudUrl, 5500);
  }

  async function fetchLeaderboard() {
    try {
      const data = await requestServerLeaderboard("GET");
      if (destroyed) return;
      leaderboardEntries = Array.isArray(data.entries) ? data.entries : [];
      leaderboardMe = data.me || null;
      leaderboardTotal = Number(data.totalPlayers) || leaderboardEntries.length;
      leaderboardSource = data.source || "cloud-d1";
      writeCachedLeaderboard(leaderboardEntries);
      renderLeaderboard();
    } catch (_err) {
      if (destroyed) return;
      if (leaderboardSource === "cloud-d1" || leaderboardSource === "site-server") return;
      leaderboardEntries = readCachedLeaderboard();
      renderLeaderboard();
    }
  }

  async function submitServerScore(curScore, curLines, { notifyNewRecord = false } = {}) {
    if (destroyed || curScore <= 0) return;
    lastServerSubmitAt = Date.now();
    const ident = currentPlayerIdentity();
    const optimistic = mergeLeaderboardEntry(leaderboardEntries, {
      ...ident,
      score: curScore,
      lines: curLines
    });
    leaderboardEntries = optimistic;
    writeCachedLeaderboard(optimistic);
    if (curScore > lastServerBest) lastServerBest = curScore;
    renderLeaderboard();

    try {
      const data = await requestServerLeaderboard("POST", {
        siteSig: TETRIS_SITE_SIG,
        gameId: "tetris",
        playerId: ident.playerId,
        nick: ident.nick,
        avatar: ident.avatar,
        score: curScore,
        lines: curLines
      });
      if (destroyed) return;
      leaderboardEntries = Array.isArray(data.entries) ? data.entries : leaderboardEntries;
      leaderboardMe = data.me || null;
      leaderboardTotal = Number(data.totalPlayers) || leaderboardEntries.length;
      leaderboardSource = data.source || "cloud-d1";
      writeCachedLeaderboard(leaderboardEntries);
      renderLeaderboard();
      if (notifyNewRecord && data.isNewRecord && data.me?.rank) {
        rankFootEl.textContent = `🏆 新纪录已上传服务器榜：第 ${data.me.rank} 名！`;
      }
    } catch (_err) {
      if (destroyed) return;
      if (ctx.net?.getMode?.() === "vlan" && ctx.net?.publishTopic) {
        ctx.net.publishTopic(TETRIS_MQTT_LB_TOPIC, {
          sig: TETRIS_SITE_SIG,
          entries: leaderboardEntries
        }, true);
        leaderboardSource = "vlan-mqtt";
      } else if (leaderboardSource !== "cloud-d1" && leaderboardSource !== "site-server") {
        leaderboardSource = "local";
      }
      renderLeaderboard();
    }
  }

  const unsubLbTopic = ctx.net?.onRawTopic?.((topic, payload) => {
    if (destroyed || topic !== TETRIS_MQTT_LB_TOPIC || !payload || !Array.isArray(payload.entries)) return;
    if (leaderboardSource === "cloud-d1" || leaderboardSource === "site-server") return;
    let merged = leaderboardEntries;
    for (const item of payload.entries) merged = mergeLeaderboardEntry(merged, item);
    leaderboardEntries = merged;
    leaderboardTotal = merged.length;
    leaderboardSource = "vlan-mqtt";
    writeCachedLeaderboard(merged);
    renderLeaderboard();
  }) || null;
  ctx.net?.subscribeTopics?.([TETRIS_MQTT_LB_TOPIC]);

  function showOvertakeBanner(text) {
    if (destroyed) return;
    overtakeBannerEl.textContent = text;
    overtakeBannerEl.hidden = false;
    overtakeBannerEl.style.animation = "none";
    void overtakeBannerEl.offsetWidth;
    overtakeBannerEl.style.animation = "";
    clearTimeout(overtakeTimer);
    overtakeTimer = setTimeout(() => {
      if (!destroyed) overtakeBannerEl.hidden = true;
    }, 2600);
  }

  function checkLeaderboardOvertake(curScore) {
    if (destroyed || curScore <= 0 || !leaderboardEntries.length) return;
    let newlyPassed = null;
    for (const item of leaderboardEntries) {
      if (!item || !item.playerId || item.playerId === myPlayerId) continue;
      const targetScore = Number(item.score) || 0;
      if (targetScore <= 0 || curScore <= targetScore || surpassedIds.has(item.playerId)) continue;
      surpassedIds.add(item.playerId);
      if (!newlyPassed || targetScore > (Number(newlyPassed.score) || 0)) {
        newlyPassed = item;
      }
    }
    if (newlyPassed) {
      const liveRank = leaderboardEntries.filter((e) => e.playerId !== myPlayerId && (Number(e.score) || 0) > curScore).length + 1;
      showOvertakeBanner(`🚀 超越「${newlyPassed.nick || "对手"}」升至第 ${liveRank} 名！`);
      ctx.sfx.play("tetris_overtake");
    }
  }

  function updateLevelHud() {
    const newLevel = Math.floor(lines / 10) + 1;
    const progress = lines % 10;
    lvlValEl.textContent = `Lv.${newLevel}`;
    lvlSubEl.textContent = `${progress}/10`;
    lvlFillEl.style.width = `${progress * 10}%`;
    if (newLevel > level) {
      level = newLevel;
      const now = performance.now();
      scorePopups.push({
        text: `⚡ SPEED UP! Lv.${level}`,
        subtext: "下落节奏加速",
        x: mainCanvas.width / 2,
        y: Math.round(mainCanvas.height * 0.38),
        color: "#a855f7",
        startTs: now,
        duration: 1150
      });
      boardFlashColor = "#a855f7";
      boardFlashUntil = Math.max(boardFlashUntil, now + 320);
      ctx.sfx.play("tetris_levelup");
    }
  }

  function triggerScoreHud(gain = 0, cleared = 0, curCombo = 0) {
    if (score === 0) displayScore = 0;
    scoreValEl.textContent = String(Math.round(displayScore));
    linesValEl.textContent = String(lines);
    if (curCombo >= 2) {
      comboTagEl.hidden = false;
      comboTagEl.textContent = `🔥 连击 ×${curCombo}`;
    } else {
      comboTagEl.hidden = true;
    }
    if (gain > 0) {
      scoreValEl.classList.remove("pop");
      void scoreValEl.offsetWidth;
      scoreValEl.classList.add("pop");
      clearTimeout(hudPopTimer);
      hudPopTimer = setTimeout(() => scoreValEl.classList.remove("pop"), 170);

      gainEl.textContent = cleared >= 4 ? `+${gain} TETRIS!` : `+${gain}`;
      gainEl.style.color = cleared >= 4 ? "#facc15" : cleared >= 2 ? "#38bdf8" : "#4ade80";
      gainEl.classList.add("show");
      clearTimeout(hudGainTimer);
      hudGainTimer = setTimeout(() => gainEl.classList.remove("show"), 950);
    }
  }

  const isEffectivePaused = () => userPaused || !!ctx.isPaused?.();

  function setPaused(flag, silent = false) {
    const nextPaused = Boolean(flag) && !over;
    if (nextPaused === userPaused) return;
    userPaused = nextPaused;
    if (userPaused) {
      lastSpaceTapAt = 0;
      spaceHintUntil = 0;
      heldHorizDir = 0;
    }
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
    lockAcc = 0;
    lockResets = 0;
    dropAcc = 0;
    lastSpaceTapAt = 0;
    spaceHintUntil = 0;
    if (collides(cur.m, cur.x, cur.y)) {
      over = true;
      setPaused(false, true);
      pauseBtn.disabled = true;
      heldHorizDir = 0;
      ctx.sfx.play("lose");
      ctx.setStatus(`方块到顶 · 最终分 ${score}`);
      ctx.reportPkState?.({ score, over: true }, true);
      if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "tetris_lose", score }, { reliable: true });
      if (score > 0) submitServerScore(score, lines, { notifyNewRecord: true });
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

  function spawnClearParticles(rowIdx, rowVals, intensity = 1) {
    const countPerCell = intensity >= 4 ? 5 : intensity >= 2 ? 4 : 3;
    for (let c = 0; c < COLS; c++) {
      const colColor = COLORS[rowVals[c]] || "#38bdf8";
      const cx = (c + 0.5) * BLOCK;
      const cy = (rowIdx + 0.5) * BLOCK;
      for (let k = 0; k < countPerCell; k++) {
        const angle = -Math.PI * Math.random();
        const spd = (55 + Math.random() * 145) * (1 + (intensity - 1) * 0.14);
        particles.push({
          x: cx + (Math.random() - 0.5) * 14,
          y: cy + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * spd + (Math.random() - 0.5) * 75,
          vy: Math.sin(angle) * spd - 38,
          size: 3 + Math.random() * (intensity >= 4 ? 5.5 : 4.2),
          color: colColor,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.25
        });
      }
    }
  }

  function spawnDropDust(mat, px, py, color) {
    let minC = COLS, maxC = -1, maxR = -1;
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        if (px + c < minC) minC = px + c;
        if (px + c > maxC) maxC = px + c;
        if (py + r > maxR) maxR = py + r;
      }
    }
    if (maxR < 0) return;
    const cx = ((minC + maxC + 1) / 2) * BLOCK;
    const cy = (maxR + 1) * BLOCK - 2;
    const now = performance.now();
    shockwaves.push({
      x: cx,
      y: cy - BLOCK * 0.35,
      r0: 8,
      r1: 52,
      color: color || "#93c5fd",
      lineW: 2.5,
      startTs: now,
      duration: 240
    });
    for (let k = 0; k < 10; k++) {
      const dir = k % 2 === 0 ? -1 : 1;
      particles.push({
        x: cx + (Math.random() - 0.5) * Math.max(18, (maxC - minC + 1) * BLOCK * 0.7),
        y: cy,
        vx: dir * (28 + Math.random() * 75),
        vy: -(18 + Math.random() * 55),
        size: 2.4 + Math.random() * 2.8,
        color: "#e2e8f0",
        life: 0,
        maxLife: 0.22 + Math.random() * 0.16
      });
    }
  }

  function mergePiece({ fromHardDrop = false, dropPts = 0, droppedRows = 0 } = {}) {
    const now = performance.now();
    const placedCells = [];
    const activeColor = COLORS[cur.type] || "#38bdf8";
    for (let r = 0; r < cur.m.length; r++) {
      for (let c = 0; c < cur.m[r].length; c++) {
        if (cur.m[r][c] && cur.y + r >= 0) {
          board[cur.y + r][cur.x + c] = cur.m[r][c];
          placedCells.push({ r: cur.y + r, c: cur.x + c });
        }
      }
    }

    if (fromHardDrop) {
      boardVelY += Math.min(180, 72 + droppedRows * 7);
      boardScaleX = Math.max(boardScaleX, 1.03);
      boardScaleY = Math.min(boardScaleY, 0.962);
      spawnDropDust(cur.m, cur.x, cur.y, activeColor);
    }

    const clearedRowIndices = [];
    const clearedSnapshots = [];
    for (let r = 0; r < ROWS; r++) {
      if (board[r].every((v) => v > 0)) {
        clearedRowIndices.push(r);
        clearedSnapshots.push([...board[r]]);
      }
    }
    for (let i = clearedRowIndices.length - 1; i >= 0; i--) {
      board.splice(clearedRowIndices[i], 1);
      board.unshift(new Array(COLS).fill(0));
    }

    // Flash surviving newly-locked blocks crisply
    for (const cell of placedCells) {
      if (clearedRowIndices.includes(cell.r)) continue;
      const shift = clearedRowIndices.filter((cr) => cr > cell.r).length;
      lockedCells.push({ r: cell.r + shift, c: cell.c, startTs: now, duration: 220 });
    }

    const cleared = clearedRowIndices.length;
    if (cleared > 0) {
      combo += 1;
      const isTetris = cleared >= 4;
      const basePts = [0, 100, 300, 500, 800][cleared] || 800;
      const comboPts = combo > 1 ? (combo - 1) * 50 : 0;
      const b2bPts = isTetris && lastClearWasTetris ? 400 : 0;
      const clearGain = basePts + comboPts + b2bPts;
      lastClearWasTetris = isTetris;

      score += clearGain;
      lines += cleared;
      dropMs = Math.max(130, 700 - lines * 14);

      const fxColor = isTetris ? "#facc15" : cleared === 3 ? "#c084fc" : cleared === 2 ? "#38bdf8" : "#4ade80";
      clearFlashes.push({ rows: clearedRowIndices, color: fxColor, startTs: now, duration: isTetris ? 340 : 270 });
      for (let i = 0; i < clearedRowIndices.length; i++) {
        spawnClearParticles(clearedRowIndices[i], clearedSnapshots[i], cleared);
      }

      const avgRow = clearedRowIndices.reduce((s, r) => s + r, 0) / cleared;
      hitstopUntil = Math.max(hitstopUntil, now + (isTetris ? 68 : cleared >= 2 ? 48 : 28));
      boardVelY += 75 + cleared * 28;
      boardScaleX = Math.max(boardScaleX, isTetris ? 1.055 : 1.036);
      boardScaleY = Math.min(boardScaleY, isTetris ? 0.945 : 0.964);
      shockwaves.push({
        x: mainCanvas.width / 2,
        y: (avgRow + 0.5) * BLOCK,
        r0: 14,
        r1: isTetris ? 185 : 110 + cleared * 22,
        color: fxColor,
        lineW: isTetris ? 4.2 : 3,
        startTs: now,
        duration: isTetris ? 380 : 300
      });

      const label = ["", "SINGLE", "DOUBLE!", "TRIPLE!!", "TETRIS!!"][cleared] || "TETRIS!!";
      const subs = [];
      if (combo > 1) subs.push(`连击 ×${combo} (+${comboPts})`);
      if (b2bPts > 0) subs.push(`B2B +${b2bPts}`);
      scorePopups.push({
        text: `+${clearGain} ${label}`,
        subtext: subs.join(" · "),
        x: mainCanvas.width / 2,
        y: Math.max(46, avgRow * BLOCK),
        color: fxColor,
        scaleBoost: isTetris ? 1.28 : cleared >= 2 ? 1.12 : 1,
        startTs: now,
        duration: isTetris ? 1120 : 980
      });

      boardFlashColor = fxColor;
      boardFlashUntil = now + (isTetris ? 440 : 280);
      if (cleared >= 2) {
        shakeMag = isTetris ? 6 : cleared === 3 ? 4 : 2.5;
        shakeUntil = now + (isTetris ? 260 : 170);
      }

      if (typeof ctx.sfx.playTetrisClear === "function") {
        ctx.sfx.playTetrisClear(cleared, combo, b2bPts > 0);
      } else {
        ctx.sfx.play(cleared >= 4 ? "tetris_clear_4" : cleared === 3 ? "tetris_clear_3" : cleared === 2 ? "tetris_clear_2" : "tetris_clear_1");
      }
      updateLevelHud();
      triggerScoreHud(clearGain + dropPts, cleared, combo);

      if (ctx.isMultiplayer() && cleared >= 2) {
        ctx.net.sendAction({ type: "tetris_garbage", lines: cleared === 4 ? 4 : cleared - 1 }, { reliable: true });
      }
      if (score > lastServerBest && Date.now() - lastServerSubmitAt >= 15000) {
        submitServerScore(score, lines);
      }
    } else {
      combo = 0;
      ctx.sfx.play(fromHardDrop ? "tetris_drop" : "tetris_lock");
      triggerScoreHud(dropPts, 0, 0);
    }

    checkLeaderboardOvertake(score);
    ctx.onScore(score, "tetris");
    const statusTags = [`分数：${score}`, `消行：${lines}`, `Lv.${level}`];
    if (combo >= 2) statusTags.push(`🔥连击×${combo}`);
    if (score > 0 && lastServerBest > 0 && score > lastServerBest) statusTags.push("👑破服务器纪录");
    ctx.setStatus(statusTags.join(" · "));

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

  function refreshLockDelayOnAdjust() {
    if (collides(cur.m, cur.x, cur.y + 1) && lockResets < MAX_LOCK_RESETS) {
      lockAcc = 0;
      lockResets += 1;
    }
  }

  function tryMoveHoriz(dx) {
    if (over || !cur || collides(cur.m, cur.x + dx, cur.y)) return false;
    cur.x += dx;
    refreshLockDelayOnAdjust();
    ctx.sfx.play("tetris_move");
    return true;
  }

  function rotatePiece() {
    if (over || !cur) return;
    const rot = cur.m[0].map((_, idx) => cur.m.map((row) => row[idx]).reverse());
    for (const kick of [0, -1, 1, -2, 2]) {
      if (!collides(rot, cur.x + kick, cur.y)) {
        cur.m = rot;
        cur.x += kick;
        refreshLockDelayOnAdjust();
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
    if (over || !cur) return;
    const startY = cur.y;
    let droppedRows = 0;
    while (!collides(cur.m, cur.x, cur.y + 1)) {
      cur.y++;
      droppedRows++;
    }
    const dropPts = droppedRows * 2;
    score += dropPts;
    const now = performance.now();
    if (droppedRows > 0) {
      const activeCols = [];
      for (let r = 0; r < cur.m.length; r++) {
        for (let c = 0; c < cur.m[r].length; c++) {
          if (cur.m[r][c]) activeCols.push(cur.x + c);
        }
      }
      const minC = Math.min(...activeCols);
      const maxC = Math.max(...activeCols);
      dropBeams.push({
        x: minC * BLOCK + 2,
        w: (maxC - minC + 1) * BLOCK - 4,
        yFrom: Math.max(0, startY * BLOCK),
        yTo: (cur.y + cur.m.length) * BLOCK,
        color: COLORS[cur.type] || "#38bdf8",
        startTs: now,
        duration: 210
      });
      shakeMag = Math.max(shakeMag, 2.2);
      shakeUntil = Math.max(shakeUntil, now + 95);
      if (droppedRows >= 4) {
        scorePopups.push({
          text: `+${dropPts}`,
          subtext: "",
          x: (minC + (maxC - minC + 1) / 2) * BLOCK,
          y: Math.max(30, cur.y * BLOCK - 6),
          color: "#93c5fd",
          startTs: now,
          duration: 540
        });
      }
    }
    mergePiece({ fromHardDrop: true, dropPts, droppedRows });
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
    og.fillRect(0, 0, oppCanvas.width, oppCanvas.height);
    if (!oppBoard) {
      og.fillStyle = "#64748b";
      og.font = "11px sans-serif";
      og.textAlign = "center";
      og.fillText(ctx.isMultiplayer() ? "等待对手同步" : "单人模式", oppCanvas.width / 2, oppCanvas.height / 2);
      return;
    }
    const cellW = oppCanvas.width / COLS;
    const cellH = oppCanvas.height / ROWS;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = oppBoard[r]?.[c] || 0;
        if (v) {
          og.fillStyle = COLORS[v] || "#94a3b8";
          og.fillRect(c * cellW + 1, r * cellH + 1, cellW - 2, cellH - 2);
        }
      }
    }
  }

  function render(ts) {
    if (destroyed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(ts - lastTs, 100);
    lastTs = ts;
    const now = performance.now();
    const pausedNow = isEffectivePaused();

    // Rolling animated HUD score counter
    if (displayScore !== score) {
      const diff = score - displayScore;
      displayScore = Math.abs(diff) < 1 ? score : displayScore + diff * Math.min(1, dt * 0.022);
      scoreValEl.textContent = String(Math.round(displayScore));
    }

    if (!over && !pausedNow) {
      const dtSec = dt / 1000;
      const inHitstop = hitstopUntil > now;

      // Damped vertical bounce & squash-stretch spring recovery
      const springAccel = -290 * boardOffsetY - 22 * boardVelY;
      boardVelY += springAccel * dtSec;
      boardOffsetY += boardVelY * dtSec;
      if (Math.abs(boardOffsetY) < 0.08 && Math.abs(boardVelY) < 0.6) {
        boardOffsetY = 0;
        boardVelY = 0;
      }
      const scaleLerp = Math.min(1, dtSec * 18);
      boardScaleX += (1 - boardScaleX) * scaleLerp;
      boardScaleY += (1 - boardScaleY) * scaleLerp;

      if (!inHitstop && cur) {
        // Smooth horizontal DAS / ARR auto-repeat
        if (heldHorizDir !== 0) {
          dasElapsed += dt;
          if (dasElapsed >= DAS_MS) {
            arrElapsed += dt;
            while (arrElapsed >= ARR_MS) {
              arrElapsed -= ARR_MS;
              if (!tryMoveHoriz(heldHorizDir)) break;
            }
          }
        }

        // Gravity + modern Guideline lock delay (450ms grace on floor)
        const onFloor = collides(cur.m, cur.x, cur.y + 1);
        if (onFloor) {
          lockAcc += dt;
          if (lockAcc >= LOCK_DELAY_MS) mergePiece();
        } else {
          lockAcc = 0;
          dropAcc += dt;
          while (dropAcc >= dropMs && !over) {
            dropAcc -= dropMs;
            if (!collides(cur.m, cur.x, cur.y + 1)) {
              cur.y++;
            } else {
              dropAcc = 0;
              break;
            }
          }
        }
      }

      // Step particles even during micro-hitstop for crisp impact feel
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dtSec;
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dtSec;
        pt.y += pt.vy * dtSec;
        pt.vy += 340 * dtSec;
      }
    }

    g.fillStyle = "#060911";
    g.fillRect(0, 0, mainCanvas.width, mainCanvas.height);

    g.save();
    let sx = 0, sy = boardOffsetY;
    if (!pausedNow && shakeUntil > now && shakeMag > 0) {
      const k = (shakeUntil - now) / 260;
      const mag = shakeMag * Math.min(1, k);
      sx += (Math.random() - 0.5) * 2 * mag;
      sy += (Math.random() - 0.5) * 2 * mag;
    }
    const cxBoard = mainCanvas.width / 2;
    const cyBoard = mainCanvas.height * 0.65;
    g.translate(cxBoard + sx, cyBoard + sy);
    g.scale(boardScaleX, boardScaleY);
    g.translate(-cxBoard, -cyBoard);

    g.fillStyle = "#090d16";
    g.fillRect(0, 0, mainCanvas.width, mainCanvas.height);
    g.strokeStyle = "rgba(148,163,184,0.08)";
    for (let c = 1; c < COLS; c++) { g.beginPath(); g.moveTo(c * BLOCK, 0); g.lineTo(c * BLOCK, ROWS * BLOCK); g.stroke(); }
    for (let r = 1; r < ROWS; r++) { g.beginPath(); g.moveTo(0, r * BLOCK); g.lineTo(COLS * BLOCK, r * BLOCK); g.stroke(); }

    // Top-4 danger zone pulse
    const dangerActive = !over && board.slice(0, 4).some((row) => row.some((v) => v > 0));
    if (dangerActive) {
      const pulse = 0.08 + 0.09 * (0.5 + 0.5 * Math.sin(now * 0.011));
      const dGrad = g.createLinearGradient(0, 0, 0, 4 * BLOCK);
      dGrad.addColorStop(0, `rgba(239, 68, 68, ${(pulse * 1.4).toFixed(3)})`);
      dGrad.addColorStop(1, "rgba(239, 68, 68, 0)");
      g.fillStyle = dGrad;
      g.fillRect(0, 0, mainCanvas.width, 4 * BLOCK);
    }

    // Hard-drop beams behind blocks
    for (let i = dropBeams.length - 1; i >= 0; i--) {
      const bm = dropBeams[i];
      const p = (now - bm.startTs) / bm.duration;
      if (p >= 1) { dropBeams.splice(i, 1); continue; }
      const alpha = Math.max(0, 1 - p) * 0.34;
      const grad = g.createLinearGradient(0, bm.yFrom, 0, bm.yTo);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(1, bm.color);
      g.globalAlpha = alpha;
      g.fillStyle = grad;
      g.fillRect(bm.x, bm.yFrom, bm.w, Math.max(4, bm.yTo - bm.yFrom));
      g.globalAlpha = 1;
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = board[r][c];
        if (v) {
          g.fillStyle = COLORS[v];
          g.fillRect(c * BLOCK + 1, r * BLOCK + 1, BLOCK - 2, BLOCK - 2);
        }
      }
    }

    // Newly-locked cell crisp white flash
    for (let i = lockedCells.length - 1; i >= 0; i--) {
      const lc = lockedCells[i];
      const p = (now - lc.startTs) / lc.duration;
      if (p >= 1) { lockedCells.splice(i, 1); continue; }
      if (lc.r >= 0 && lc.r < ROWS && board[lc.r]?.[lc.c]) {
        g.fillStyle = `rgba(255, 255, 255, ${((1 - p) * 0.65).toFixed(3)})`;
        g.fillRect(lc.c * BLOCK + 1, lc.r * BLOCK + 1, BLOCK - 2, BLOCK - 2);
      }
    }

    const spaceArmed = !pausedNow && !over && spaceHintUntil > now;
    if (cur && !over) {
      let gy = cur.y;
      while (!collides(cur.m, cur.x, gy + 1)) gy++;
      g.fillStyle = spaceArmed ? "rgba(56, 189, 248, 0.30)" : "rgba(255,255,255,0.14)";
      for (let r = 0; r < cur.m.length; r++) {
        for (let c = 0; c < cur.m[r].length; c++) {
          if (cur.m[r][c]) {
            g.fillRect((cur.x + c) * BLOCK + 2, (gy + r) * BLOCK + 2, BLOCK - 4, BLOCK - 4);
            if (spaceArmed) {
              g.strokeStyle = "#38bdf8";
              g.lineWidth = 1.5;
              g.strokeRect((cur.x + c) * BLOCK + 2, (gy + r) * BLOCK + 2, BLOCK - 4, BLOCK - 4);
            }
          }
        }
      }
      const lockRatio = lockAcc > 0 ? Math.min(1, lockAcc / LOCK_DELAY_MS) : 0;
      for (let r = 0; r < cur.m.length; r++) {
        for (let c = 0; c < cur.m[r].length; c++) {
          if (cur.m[r][c]) {
            g.fillStyle = COLORS[cur.m[r][c]];
            g.fillRect((cur.x + c) * BLOCK + 1, (cur.y + r) * BLOCK + 1, BLOCK - 2, BLOCK - 2);
            if (lockRatio > 0) {
              g.fillStyle = `rgba(255, 255, 255, ${(lockRatio * 0.42).toFixed(3)})`;
              g.fillRect((cur.x + c) * BLOCK + 1, (cur.y + r) * BLOCK + 1, BLOCK - 2, BLOCK - 2);
            }
          }
        }
      }
    }

    // Expanding shockwaves on hard-drop impact & line clears
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      const p = (now - sw.startTs) / sw.duration;
      if (p >= 1) { shockwaves.splice(i, 1); continue; }
      const ease = 1 - Math.pow(1 - p, 2);
      const rad = sw.r0 + (sw.r1 - sw.r0) * ease;
      g.save();
      g.globalAlpha = Math.max(0, (1 - p) * 0.68);
      g.strokeStyle = sw.color;
      g.lineWidth = Math.max(1, sw.lineW * (1 - p * 0.5));
      g.beginPath();
      g.arc(sw.x, sw.y, rad, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // Line-clear flash bars
    for (let i = clearFlashes.length - 1; i >= 0; i--) {
      const fl = clearFlashes[i];
      const p = (now - fl.startTs) / fl.duration;
      if (p >= 1) { clearFlashes.splice(i, 1); continue; }
      const alpha = (1 - p) * 0.78;
      for (const r of fl.rows) {
        g.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        g.fillRect(0, r * BLOCK, mainCanvas.width, BLOCK);
        g.fillStyle = fl.color;
        g.globalAlpha = alpha * 0.55;
        g.fillRect(0, r * BLOCK + 2, mainCanvas.width, BLOCK - 4);
        g.globalAlpha = 1;
      }
    }

    // Line-clear & landing dust particles
    for (const pt of particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      g.globalAlpha = alpha;
      g.fillStyle = pt.color;
      g.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    g.globalAlpha = 1;

    // Floating score / clear callouts (elastic pop scale)
    for (let i = scorePopups.length - 1; i >= 0; i--) {
      const pop = scorePopups[i];
      const p = (now - pop.startTs) / pop.duration;
      if (p >= 1) { scorePopups.splice(i, 1); continue; }
      const alpha = p < 0.7 ? 1 : Math.max(0, (1 - p) / 0.3);
      const popScale = (pop.scaleBoost || 1) * (p < 0.14 ? 0.75 + (p / 0.14) * 0.42 : Math.max(1, 1.17 - (p - 0.14) * 0.4));
      const yy = pop.y - p * 34;
      g.save();
      g.globalAlpha = alpha;
      g.translate(pop.x, yy);
      g.scale(popScale, popScale);
      g.textAlign = "center";
      g.font = "bold 17px sans-serif";
      g.lineWidth = 3;
      g.strokeStyle = "rgba(5, 8, 15, 0.92)";
      g.strokeText(pop.text, 0, 0);
      g.fillStyle = pop.color || "#38bdf8";
      g.fillText(pop.text, 0, 0);
      if (pop.subtext) {
        g.font = "bold 11.5px sans-serif";
        g.strokeText(pop.subtext, 0, 16);
        g.fillStyle = "#fde68a";
        g.fillText(pop.subtext, 0, 16);
      }
      g.restore();
    }

    // Board aura border flash
    if (boardFlashUntil > now && boardFlashColor) {
      const alpha = Math.min(1, (boardFlashUntil - now) / 280) * 0.85;
      g.save();
      g.globalAlpha = alpha;
      g.strokeStyle = boardFlashColor;
      g.lineWidth = 4;
      g.strokeRect(2, 2, mainCanvas.width - 4, mainCanvas.height - 4);
      g.restore();
    }

    if (spaceArmed) {
      g.fillStyle = "rgba(14, 165, 233, 0.88)";
      g.fillRect(mainCanvas.width / 2 - 74, mainCanvas.height - 28, 148, 22);
      g.fillStyle = "#fff";
      g.font = "bold 11.5px sans-serif";
      g.textAlign = "center";
      g.fillText("⚡ 再按一次 Space 速降", mainCanvas.width / 2, mainCanvas.height - 13);
    }

    if (garbageAlertUntil > now && !over) {
      g.fillStyle = "rgba(239, 68, 68, 0.86)";
      g.fillRect(0, 8, mainCanvas.width, 28);
      g.fillStyle = "#fff";
      g.font = "bold 13px sans-serif";
      g.textAlign = "center";
      g.fillText(garbageAlertText, mainCanvas.width / 2, 27);
    }

    g.restore();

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
    displayScore = 0;
    lines = 0;
    level = 1;
    combo = 0;
    lastClearWasTetris = false;
    over = false;
    lockAcc = 0;
    lockResets = 0;
    heldHorizDir = 0;
    dasElapsed = 0;
    arrElapsed = 0;
    lastSpaceTapAt = 0;
    spaceHintUntil = 0;
    clearFlashes = [];
    lockedCells = [];
    shockwaves = [];
    particles = [];
    dropBeams = [];
    scorePopups = [];
    shakeUntil = 0;
    boardOffsetY = 0;
    boardVelY = 0;
    boardScaleX = 1;
    boardScaleY = 1;
    hitstopUntil = 0;
    boardFlashUntil = 0;
    surpassedIds.clear();
    clearTimeout(overtakeTimer);
    overtakeBannerEl.hidden = true;
    setPaused(false, true);
    pauseBtn.disabled = false;
    dropMs = 700;
    dropAcc = 0;
    lastTs = 0;
    holdType = 0;
    holdUsed = false;
    oppBoard = null;
    updateLevelHud();
    triggerScoreHud(0, 0, 0);
    gainEl.classList.remove("show");
    nextType = pullType();
    spawnPiece();
    ctx.setHint("← → 移动(长按流畅平移) · ↑/W 旋转 · ↓ 加速 · 双击 Space 速降 · C 暂存 · P/Esc 暂停");
    ctx.setStatus("分数：0 · 消行：0 · Lv.1");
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
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key) || e.code === "Space") {
      e.preventDefault();
    }
    if (over) return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      if (!e.repeat || heldHorizDir !== -1) {
        heldHorizDir = -1;
        dasElapsed = 0;
        arrElapsed = 0;
        tryMoveHoriz(-1);
      }
    }
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      if (!e.repeat || heldHorizDir !== 1) {
        heldHorizDir = 1;
        dasElapsed = 0;
        arrElapsed = 0;
        tryMoveHoriz(1);
      }
    }
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      if (!collides(cur.m, cur.x, cur.y + 1)) {
        cur.y++;
        dropAcc = 0;
        score += 1;
        triggerScoreHud(0, 0, combo);
        checkLeaderboardOvertake(score);
        ctx.onScore(score, "tetris");
        ctx.setStatus(`分数：${score} · 消行：${lines} · Lv.${level}${combo >= 2 ? ` · 🔥连击×${combo}` : ""}`);
      }
    }
    else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") rotatePiece();
    else if (e.key === " " || e.code === "Space") {
      if (e.repeat) return;
      const now = performance.now();
      if (lastSpaceTapAt > 0 && (now - lastSpaceTapAt) <= DOUBLE_SPACE_MS) {
        lastSpaceTapAt = 0;
        spaceHintUntil = 0;
        hardDrop();
      } else {
        lastSpaceTapAt = now;
        spaceHintUntil = now + DOUBLE_SPACE_MS;
        ctx.sfx.play("tetris_tap");
      }
    }
    else if (e.key === "c" || e.key === "C" || e.key === "Shift") holdPiece();
  };

  const onKeyUp = (e) => {
    if ((e.key === "ArrowLeft" || e.key === "a" || e.key === "A") && heldHorizDir === -1) heldHorizDir = 0;
    else if ((e.key === "ArrowRight" || e.key === "d" || e.key === "D") && heldHorizDir === 1) heldHorizDir = 0;
  };
  const onWindowBlur = () => { heldHorizDir = 0; };

  const onPauseBtnClick = () => {
    togglePause();
    pauseBtn.blur();
  };
  const onRankRefreshClick = () => {
    rankRefreshBtn.blur();
    ctx.sfx.play("click");
    fetchLeaderboard();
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
  rankRefreshBtn.addEventListener("click", onRankRefreshClick);
  mainCanvas.addEventListener("click", onCanvasClick);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onWindowBlur);
  resetGame();
  renderLeaderboard();
  fetchLeaderboard();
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
      destroyed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(hudPopTimer);
      clearTimeout(hudGainTimer);
      clearTimeout(overtakeTimer);
      if (unsubLbTopic) unsubLbTopic();
      pauseBtn.removeEventListener("click", onPauseBtnClick);
      rankRefreshBtn.removeEventListener("click", onRankRefreshClick);
      mainCanvas.removeEventListener("click", onCanvasClick);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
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
