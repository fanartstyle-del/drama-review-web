// 5 Retro Pixel-Art Popular Arcade Mini-Games (crisp pixel-grid rendering, zero external assets)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

function drawSpriteGrid(g, pattern, x, y, px, colorMap) {
  for (let r = 0; r < pattern.length; r++) {
    const row = pattern[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === "." || ch === " ") continue;
      g.fillStyle = colorMap[ch] || colorMap["#"] || "#fff";
      g.fillRect(Math.floor(x + c * px), Math.floor(y + r * px), px, px);
    }
  }
}

// ===== 16. 🦖 像素恐龙狂奔 Pro (Pixel Dino Run) =====
function mountDinoPx(container, ctx) {
  const W = 600, H = 260, GROUND = 212;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  const DINO_A = [
    "....#####",
    "...######",
    "...##.###",
    "...######",
    "...####..",
    "#..#####.",
    "##.######",
    "########.",
    ".######..",
    "..####...",
    "..#..#...",
    "..##.##.."
  ];
  const DINO_B = [
    "....#####",
    "...######",
    "...##.###",
    "...######",
    "...####..",
    "#..#####.",
    "##.######",
    "########.",
    ".######..",
    "..####...",
    "...##.#..",
    "...#..##."
  ];

  let y = GROUND - 36, vy = 0, jumps = 0, duck = false;
  let speed = 5.2, obs = [], stars = [], dist = 0, frame = 0, over = false, oppScore = null;
  let rafId = 0;

  function resetGame() {
    y = GROUND - 36; vy = 0; jumps = 0; duck = false;
    speed = 5.2; obs = []; dist = 0; frame = 0; over = false;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    stars = Array.from({ length: 24 }, () => ({ x: Math.random() * W, y: 18 + Math.random() * 120 }));
    ctx.setHint("Space/↑/W/点击跳跃（支持二段跳）· ↓/S 低头下蹲躲避翼龙 · 昼夜交替极速狂奔");
    ctx.setStatus("里程：0");
  }

  function jump() {
    if (ctx.isPaused?.()) return;
    if (over) { resetGame(); return; }
    if (jumps < 2) {
      vy = jumps === 0 ? -9.8 : -8.5;
      jumps++;
      ctx.sfx.play("click");
    }
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    frame++;
    speed = Math.min(11.5, 5.2 + dist * 0.0022);
    dist += speed * 0.14;
    const sc = Math.floor(dist);

    if (duck && y < GROUND - 36) vy += 0.9;
    vy += 0.56;
    y += vy;
    const hNow = duck ? 22 : 36;
    if (y >= GROUND - hNow) {
      y = GROUND - hNow;
      vy = 0;
      jumps = 0;
    }

    if (obs.length === 0 || W - obs[obs.length - 1].x > 190 + Math.random() * 160) {
      const isBird = sc > 80 && Math.random() < 0.34;
      obs.push(isBird
        ? { type: "bird", x: W + 20, y: Math.random() < 0.5 ? GROUND - 56 : GROUND - 30, w: 30, h: 18 }
        : { type: "cactus", x: W + 20, y: GROUND - (Math.random() < 0.45 ? 38 : 26), w: Math.random() < 0.4 ? 26 : 16, h: 38 });
    }

    const dx = 62, dy = y, dw = duck ? 36 : 26, dh = duck ? 22 : 34;
    for (const o of obs) {
      o.x -= speed;
      if (dx + dw - 6 > o.x && dx + 6 < o.x + o.w && dy + dh - 4 > o.y && dy + 4 < o.y + o.h) {
        over = true;
        ctx.sfx.play("lose");
        ctx.setStatus(`撞上障碍！里程 ${sc}`);
        ctx.reportPkState?.({ score: sc, over: true }, true);
      }
    }
    obs = obs.filter((o) => o.x > -50);
    if (!over && frame % 12 === 0) {
      ctx.onScore(sc, "dino_px");
      ctx.setStatus(oppScore !== null ? `我 ${sc}m : ${oppScore}m` : `像素狂奔：${sc} m`);
    }
  }

  function render() {
    step();
    const sc = Math.floor(dist);
    const night = Math.floor(sc / 300) % 2 === 1;
    g.fillStyle = night ? "#080c17" : "#182338";
    g.fillRect(0, 0, W, H);

    g.fillStyle = night ? "#fef08a" : "rgba(148,163,184,0.3)";
    for (const s of stars) g.fillRect(Math.floor(s.x), Math.floor(s.y), 2, 2);

    g.fillStyle = "#334155";
    g.fillRect(0, GROUND, W, 3);
    g.fillStyle = "#475569";
    for (let gx = -(frame * Math.floor(speed)) % 28; gx < W; gx += 28) {
      g.fillRect(gx, GROUND + 10, 12, 3);
    }

    // Obstacles
    for (const o of obs) {
      if (o.type === "cactus") {
        g.fillStyle = "#22c55e";
        g.fillRect(Math.floor(o.x), Math.floor(o.y), o.w, GROUND - o.y);
        g.fillStyle = "#4ade80";
        g.fillRect(Math.floor(o.x - 4), Math.floor(o.y + 8), 5, 10);
        g.fillRect(Math.floor(o.x + o.w - 1), Math.floor(o.y + 12), 5, 10);
      } else {
        const wingUp = Math.floor(frame / 8) % 2 === 0;
        g.fillStyle = "#f43f5e";
        g.fillRect(Math.floor(o.x), Math.floor(o.y + 6), 28, 8);
        g.fillRect(Math.floor(o.x + 8), Math.floor(wingUp ? o.y : o.y + 12), 10, 8);
      }
    }

    // Dino
    if (duck) {
      g.fillStyle = "#38bdf8";
      g.fillRect(58, Math.floor(y), 38, 20);
      g.fillStyle = "#0f172a";
      g.fillRect(88, Math.floor(y + 4), 4, 4);
    } else {
      const spr = Math.floor(frame / 6) % 2 === 0 ? DINO_A : DINO_B;
      drawSpriteGrid(g, spr, 58, y, 3, { "#": "#38bdf8" });
    }

    g.fillStyle = "#fff";
    g.font = "bold 18px monospace";
    g.textAlign = "right";
    g.fillText(`${String(sc).padStart(5, "0")} 米`, W - 18, 28);
    g.textAlign = "left";

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.72)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 24px sans-serif";
      g.textAlign = "center";
      g.fillText(`游戏结束 · ${sc} 米`, W / 2, H / 2 - 8);
      g.fillStyle = "#38bdf8";
      g.font = "14px sans-serif";
      g.fillText("按空格或点击重新奔跑", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if ([" ", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault();
    if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") jump();
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") duck = true;
  };
  const onKU = (e) => {
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") duck = false;
  };
  canvas.addEventListener("mousedown", jump);
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) { if (msg.payload?.type === "pk_score") oppScore = msg.payload.score; },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousedown", jump);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 17. 👾 像素太空侵略者 (Pixel Space Invaders) =====
function mountInvadersPx(container, ctx) {
  const W = 540, H = 440;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  const ALIEN_SPR = [
    "..#...#..",
    "...#.#...",
    "..#####..",
    ".##.#.##.",
    "#########",
    "#.#####.#",
    "#.#...#.#",
    "...##.##."
  ];

  let shipX = W / 2, aliens = [], bullets = [], eBullets = [], shields = [], pups = [];
  let dir = 1, wave = 1, score = 0, lives = 3, tripleTimer = 0, over = false, frame = 0;
  let keys = {}, fireCd = 0, ufo = null, rafId = 0;

  function buildShields() {
    shields = [];
    for (const bx of [110, 250, 390]) {
      for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) shields.push({ x: bx + c * 6, y: H - 96 + r * 5, hp: 2 });
    }
  }

  function spawnFleet() {
    aliens = [];
    const cols = 9, rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        aliens.push({
          x: 68 + c * 46,
          y: 54 + r * 36,
          w: 27,
          h: 24,
          color: ["#f43f5e", "#a855f7", "#38bdf8", "#4ade80"][r % 4],
          pts: (rows - r) * 20
        });
      }
    }
    dir = 1;
  }

  function resetGame() {
    shipX = W / 2; bullets = []; eBullets = []; pups = []; ufo = null;
    wave = 1; score = 0; lives = 3; tripleTimer = 0; over = false; frame = 0;
    buildShields();
    spawnFleet();
    ctx.setHint("←/→/A/D 移动激光炮台 · 空格连发 · 击落外星舰队抢三向散弹道具与红色 UFO！");
    ctx.setStatus(`波次 1 · 生命 3 · 得分 0`);
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    frame++;
    if (fireCd > 0) fireCd--;
    if (tripleTimer > 0) tripleTimer--;

    if (keys.ArrowLeft || keys.a || keys.A) shipX = Math.max(24, shipX - 5.2);
    if (keys.ArrowRight || keys.d || keys.D) shipX = Math.min(W - 24, shipX + 5.2);
    if ((keys[" "] || keys.w || keys.ArrowUp) && fireCd === 0) {
      fireCd = tripleTimer > 0 ? 10 : 14;
      if (tripleTimer > 0) {
        bullets.push({ x: shipX, y: H - 44, vx: 0, vy: -8 }, { x: shipX - 8, y: H - 42, vx: -1.6, vy: -7.8 }, { x: shipX + 8, y: H - 42, vx: 1.6, vy: -7.8 });
      } else {
        bullets.push({ x: shipX, y: H - 44, vx: 0, vy: -8 });
      }
      ctx.sfx.play("click");
    }

    // Move alien formation
    const spd = (0.65 + wave * 0.16) * (1 + (36 - aliens.length) * 0.035);
    let edgeHit = false;
    for (const a of aliens) {
      a.x += dir * spd;
      if (a.x < 18 || a.x + a.w > W - 18) edgeHit = true;
      if (a.y + a.h >= H - 56) {
        over = true;
        ctx.sfx.play("lose");
        ctx.reportPkState?.({ score, over: true }, true);
      }
    }
    if (edgeHit) {
      dir *= -1;
      for (const a of aliens) a.y += 14;
    }

    if (aliens.length && Math.random() < 0.025 + wave * 0.005) {
      const shooter = aliens[Math.floor(Math.random() * aliens.length)];
      eBullets.push({ x: shooter.x + shooter.w / 2, y: shooter.y + shooter.h, vy: 4.1 + wave * 0.25 });
    }

    if (!ufo && Math.random() < 0.003) ufo = { x: -40, y: 18, vx: 2.5 };
    if (ufo) {
      ufo.x += ufo.vx;
      if (ufo.x > W + 40) ufo = null;
    }

    // Player bullets
    for (const b of bullets) {
      b.x += b.vx; b.y += b.vy;
      for (const s of shields) {
        if (s.hp > 0 && b.x >= s.x && b.x <= s.x + 6 && b.y >= s.y && b.y <= s.y + 5) {
          s.hp--; b.y = -999; break;
        }
      }
      if (ufo && b.x >= ufo.x && b.x <= ufo.x + 36 && b.y >= ufo.y && b.y <= ufo.y + 14) {
        score += 250; ufo = null; b.y = -999; ctx.sfx.play("win");
      }
      for (let i = aliens.length - 1; i >= 0; i--) {
        const a = aliens[i];
        if (b.x >= a.x && b.x <= a.x + a.w && b.y >= a.y && b.y <= a.y + a.h) {
          aliens.splice(i, 1);
          score += a.pts;
          b.y = -999;
          ctx.sfx.play("score");
          ctx.onScore(score, "invaders_px");
          if (Math.random() < 0.14) pups.push({ x: a.x + 10, y: a.y, vy: 2.2 });
          break;
        }
      }
    }
    bullets = bullets.filter((b) => b.y > -20);

    for (const eb of eBullets) {
      eb.y += eb.vy;
      for (const s of shields) {
        if (s.hp > 0 && eb.x >= s.x && eb.x <= s.x + 6 && eb.y >= s.y && eb.y <= s.y + 5) {
          s.hp--; eb.y = 9999; break;
        }
      }
      if (Math.abs(eb.x - shipX) < 18 && eb.y >= H - 40 && eb.y <= H - 20) {
        eb.y = 9999;
        lives--;
        ctx.sfx.play("alarm");
        if (lives <= 0) {
          over = true;
          ctx.sfx.play("lose");
          ctx.reportPkState?.({ score, over: true }, true);
        }
      }
    }
    eBullets = eBullets.filter((eb) => eb.y < H + 20);
    shields = shields.filter((s) => s.hp > 0);

    for (const p of pups) {
      p.y += p.vy;
      if (Math.abs(p.x - shipX) < 22 && p.y >= H - 42 && p.y <= H - 16) {
        tripleTimer = 420;
        p.y = 9999;
        ctx.sfx.play("win");
      }
    }
    pups = pups.filter((p) => p.y < H + 20);

    if (aliens.length === 0 && !over) {
      wave++;
      spawnFleet();
      ctx.sfx.play("win");
    }
    ctx.setStatus(over ? `防线沦陷 · 得分 ${score}` : `波次 ${wave} · ❤${lives} · 得分 ${score}${tripleTimer > 0 ? " · 🔥三向" : ""}`);
  }

  function render() {
    step();
    g.fillStyle = "#060913";
    g.fillRect(0, 0, W, H);

    for (const s of shields) {
      g.fillStyle = s.hp === 2 ? "#22c55e" : "#15803d";
      g.fillRect(s.x, s.y, 5, 4);
    }
    for (const a of aliens) drawSpriteGrid(g, ALIEN_SPR, a.x, a.y, 3, { "#": a.color });
    if (ufo) {
      g.fillStyle = "#ef4444";
      g.fillRect(ufo.x, ufo.y + 4, 36, 8);
      g.fillStyle = "#fde047";
      g.fillRect(ufo.x + 10, ufo.y, 16, 5);
    }

    // Ship
    g.fillStyle = tripleTimer > 0 ? "#facc15" : "#38bdf8";
    g.fillRect(shipX - 16, H - 32, 32, 10);
    g.fillRect(shipX - 4, H - 40, 8, 8);

    g.fillStyle = "#38bdf8";
    for (const b of bullets) g.fillRect(b.x - 2, b.y, 4, 10);
    g.fillStyle = "#f43f5e";
    for (const eb of eBullets) g.fillRect(eb.x - 2, eb.y, 4, 10);
    g.fillStyle = "#fde047";
    for (const p of pups) g.fillRect(p.x - 6, p.y - 6, 12, 12);

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.fillText(`防线沦陷 · ${score} 分`, W / 2, H / 2 - 10);
      g.fillStyle = "#38bdf8";
      g.font = "14px sans-serif";
      g.fillText("按空格或点击重新迎战", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowLeft","ArrowRight","ArrowUp"," "].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if (over && e.key === " ") resetGame();
  };
  const onKU = (e) => { keys[e.key] = false; };
  const onDown = () => { if (ctx.isPaused?.()) return; if (over) resetGame(); };
  canvas.addEventListener("mousedown", onDown);
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 18. 🧱 像素炫彩打砖块 Pro (Pixel Breakout) =====
function mountBreakoutPx(container, ctx) {
  const W = 540, H = 440;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  let padX = W / 2 - 44, padW = 88, balls = [], bricks = [], pups = [], sparks = [];
  let level = 1, score = 0, fireTimer = 0, over = false, keys = {}, rafId = 0;

  function buildLevel(lv) {
    bricks = [];
    const cols = 10, rows = 6, bw = 48, bh = 16;
    const colors = ["#ef4444", "#f97316", "#facc15", "#4ade80", "#38bdf8", "#a855f7"];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((lv % 2 === 0) && (r + c) % 4 === 0) continue;
        const steel = r === 0 && lv >= 2;
        bricks.push({ x: 26 + c * (bw + 2), y: 46 + r * (bh + 4), w: bw, h: bh, hp: steel ? 2 : 1, color: steel ? "#94a3b8" : colors[r] });
      }
    }
  }

  function resetGame() {
    padW = 88; padX = W / 2 - padW / 2;
    balls = [{ x: W / 2, y: H - 56, vx: 3.4, vy: -4.1 }];
    pups = []; sparks = []; level = 1; score = 0; fireTimer = 0; over = false;
    buildLevel(1);
    ctx.setHint("移动鼠标或 ←/→/A/D 控制挡板，拾取 宽板(宽) / 多球(多) / 穿甲火球(火) 道具！");
    ctx.setStatus("关卡 1 · 得分 0");
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    if (fireTimer > 0) fireTimer--;
    if (keys.ArrowLeft || keys.a || keys.A) padX = Math.max(8, padX - 7);
    if (keys.ArrowRight || keys.d || keys.D) padX = Math.min(W - padW - 8, padX + 7);

    for (const b of balls) {
      b.x += b.vx; b.y += b.vy;
      if (b.x - 6 < 0) { b.x = 6; b.vx = Math.abs(b.vx); ctx.sfx.play("click"); }
      if (b.x + 6 > W) { b.x = W - 6; b.vx = -Math.abs(b.vx); ctx.sfx.play("click"); }
      if (b.y - 6 < 0) { b.y = 6; b.vy = Math.abs(b.vy); ctx.sfx.play("click"); }

      if (b.y + 6 >= H - 28 && b.y <= H - 14 && b.x >= padX && b.x <= padX + padW && b.vy > 0) {
        const ratio = (b.x - (padX + padW / 2)) / (padW / 2);
        b.vx = ratio * 5.4;
        b.vy = -Math.max(3.8, Math.min(6.4, Math.abs(b.vy) * 1.02));
        ctx.sfx.play("hit");
      }

      for (let i = bricks.length - 1; i >= 0; i--) {
        const br = bricks[i];
        if (b.x + 6 > br.x && b.x - 6 < br.x + br.w && b.y + 6 > br.y && b.y - 6 < br.y + br.h) {
          if (fireTimer === 0) b.vy *= -1;
          br.hp--;
          if (br.hp <= 0) {
            bricks.splice(i, 1);
            score += 20;
            ctx.onScore(score, "breakout_px");
            ctx.sfx.play("score");
            for (let k = 0; k < 6; k++) sparks.push({ x: br.x + br.w / 2, y: br.y + 8, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4, life: 1, c: br.color });
            if (Math.random() < 0.2) {
              const kind = ["W", "M", "F"][Math.floor(Math.random() * 3)];
              pups.push({ x: br.x + br.w / 2, y: br.y, vy: 2.3, kind });
            }
          } else {
            ctx.sfx.play("click");
          }
          break;
        }
      }
    }
    balls = balls.filter((b) => b.y < H + 20);
    if (balls.length === 0) {
      over = true;
      ctx.sfx.play("lose");
      ctx.reportPkState?.({ score, over: true }, true);
    }

    for (const p of pups) {
      p.y += p.vy;
      if (p.y >= H - 30 && p.y <= H - 12 && p.x >= padX && p.x <= padX + padW) {
        p.y = 9999;
        ctx.sfx.play("win");
        if (p.kind === "W") padW = Math.min(150, padW + 26);
        else if (p.kind === "F") fireTimer = 360;
        else if (p.kind === "M" && balls.length < 6) {
          const base = balls[0];
          balls.push({ x: base.x, y: base.y, vx: -base.vx, vy: base.vy }, { x: base.x, y: base.y, vx: 2.4, vy: -4.2 });
        }
      }
    }
    pups = pups.filter((p) => p.y < H + 20);
    sparks.forEach((s) => { s.x += s.vx; s.y += s.vy; s.life -= 0.05; });
    sparks = sparks.filter((s) => s.life > 0);

    if (bricks.length === 0 && !over) {
      level++;
      buildLevel(level);
      balls = [{ x: W / 2, y: H - 56, vx: 3.6, vy: -4.4 }];
      ctx.sfx.play("win");
    }
    ctx.setStatus(over ? `球掉光了 · 得分 ${score}` : `关卡 ${level} · 球数 ${balls.length} · 得分 ${score}`);
  }

  function render() {
    step();
    g.fillStyle = "#080c17";
    g.fillRect(0, 0, W, H);

    for (const br of bricks) {
      g.fillStyle = br.color;
      g.fillRect(br.x, br.y, br.w, br.h);
      g.fillStyle = "rgba(255,255,255,0.28)";
      g.fillRect(br.x, br.y, br.w, 3);
    }

    g.fillStyle = fireTimer > 0 ? "#f97316" : "#38bdf8";
    g.fillRect(Math.floor(padX), H - 26, padW, 12);

    g.fillStyle = fireTimer > 0 ? "#fde047" : "#f8fafc";
    for (const b of balls) g.fillRect(Math.floor(b.x - 6), Math.floor(b.y - 6), 12, 12);

    for (const p of pups) {
      g.fillStyle = p.kind === "W" ? "#38bdf8" : p.kind === "M" ? "#4ade80" : "#f97316";
      g.fillRect(Math.floor(p.x - 10), Math.floor(p.y - 8), 20, 14);
      g.fillStyle = "#090d16";
      g.font = "bold 11px sans-serif";
      g.textAlign = "center";
      g.fillText(p.kind === "W" ? "宽" : p.kind === "M" ? "多" : "火", p.x, p.y + 4);
    }
    for (const s of sparks) {
      g.globalAlpha = s.life;
      g.fillStyle = s.c;
      g.fillRect(Math.floor(s.x), Math.floor(s.y), 4, 4);
    }
    g.globalAlpha = 1;
    g.textAlign = "left";

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.75)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 24px sans-serif";
      g.textAlign = "center";
      g.fillText(`防线沦陷 · ${score} 分`, W / 2, H / 2 - 10);
      g.fillStyle = "#38bdf8";
      g.font = "14px sans-serif";
      g.fillText("点击画布重新开始", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    padX = Math.max(8, Math.min(W - padW - 8, x - padW / 2));
  };
  const onDown = () => { if (ctx.isPaused?.()) return; if (over) resetGame(); };
  const onKD = (e) => { if (ctx.isPaused?.()) return; if (["ArrowLeft","ArrowRight"].includes(e.key)) e.preventDefault(); keys[e.key] = true; };
  const onKU = (e) => { keys[e.key] = false; };
  canvas.addEventListener("mousemove", onMove);
  canvas.addEventListener("mousedown", onDown);
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 19. 🚜 像素坦克大战 1990 (Battle City Pixel · 单人守家 / 联机2P协同) =====
function mountTankPx(container, ctx) {
  const COLS = 15, ROWS = 13, SZ = 32;
  const W = COLS * SZ, H = ROWS * SZ;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  // 0 empty, 1 brick, 2 steel, 3 eagle base
  const BASE_MAP = [
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,1,0,1,0,1,0,2,0,1,0,1,0,1,0],
    [0,1,0,1,0,1,0,0,0,1,0,1,0,1,0],
    [0,1,1,1,0,1,1,0,1,1,0,1,1,1,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [1,1,0,2,2,0,1,1,1,0,2,2,0,1,1],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,1,1,0,1,1,0,2,0,1,1,0,1,1,0],
    [0,1,1,0,1,0,0,0,0,0,1,0,1,1,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,1,1,1,0,0,0,0,0,0],
    [0,0,0,0,0,0,1,3,1,0,0,0,0,0,0],
    [0,0,0,0,0,0,1,1,1,0,0,0,0,0,0]
  ];

  let grid = [], p1 = null, p2 = null, enemies = [], bullets = [];
  let score = 0, wave = 1, over = false, frame = 0, keys = {}, rafId = 0;
  let p2Remote = { dir: -1, fire: false, until: 0 };
  let lastCmdSentAt = 0, lastCmdDir = -1, lastCmdFire = false;

  function isHost() { return !ctx.isMultiplayer() || ctx.getMyIndex() === 0; }

  function spawnEnemies(cnt) {
    const spots = [0, 7, 14];
    for (let i = 0; i < cnt; i++) {
      enemies.push({ x: spots[i % 3] * SZ + 4, y: 4, dir: 2, cd: 30 + i * 20, hp: 1 + (wave >= 3 ? 1 : 0) });
    }
  }

  function resetGame() {
    grid = BASE_MAP.map((r) => [...r]);
    p1 = { x: 4 * SZ + 4, y: 12 * SZ + 4, dir: 0, cd: 0, alive: true, color: "#facc15" };
    p2 = ctx.isMultiplayer() ? { x: 10 * SZ + 4, y: 12 * SZ + 4, dir: 0, cd: 0, alive: true, color: "#38bdf8" } : null;
    enemies = []; bullets = []; score = 0; wave = 1; over = false; frame = 0;
    p2Remote = { dir: -1, fire: false, until: 0 };
    lastCmdSentAt = 0; lastCmdDir = -1; lastCmdFire = false;
    spawnEnemies(4);
    ctx.setHint(ctx.isMultiplayer() ? "💛 P1(房主) + 💙 P2(好友) 协同守卫老鹰基地！WASD/方向键 + 空格/J 开炮" : "WASD/方向键开坦克 · 空格/J 开炮保卫底部基地！支持联机双人协同作战");
    ctx.setStatus("波次 1 · 得分 0");
    if (ctx.isMultiplayer() && isHost()) {
      ctx.net.sendAction({ type: "tank_state", grid, p1, p2, enemies, bullets, score, wave, over });
    }
  }

  function blockedTile(tx, ty, size = 24) {
    const cs = [Math.floor(tx / SZ), Math.floor((tx + size) / SZ)];
    const rs = [Math.floor(ty / SZ), Math.floor((ty + size) / SZ)];
    for (const r of rs) {
      for (const c of cs) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
        if (grid[r][c] > 0) return true;
      }
    }
    return false;
  }

  function moveTank(t, dir, spd = 2.4) {
    if (!t || !t.alive) return;
    t.dir = dir;
    const dx = [0, spd, 0, -spd][dir];
    const dy = [-spd, 0, spd, 0][dir];
    if (!blockedTile(t.x + dx, t.y + dy)) {
      t.x += dx; t.y += dy;
    }
  }

  function fireTank(t, team) {
    if (!t || !t.alive || t.cd > 0) return;
    t.cd = 18;
    const vx = [0, 5.8, 0, -5.8][t.dir];
    const vy = [-5.8, 0, 5.8, 0][t.dir];
    bullets.push({ x: t.x + 12, y: t.y + 12, vx, vy, team });
    if (team === "player") ctx.sfx.play("hit");
  }

  function step() {
    frame++;
    if (ctx.isPaused?.() || over) return;
    const myIdx = ctx.isMultiplayer() ? ctx.getMyIndex() : 0;

    // Input for local tank
    let moveD = -1;
    if (keys.ArrowUp || keys.w || keys.W) moveD = 0;
    else if (keys.ArrowRight || keys.d || keys.D) moveD = 1;
    else if (keys.ArrowDown || keys.s || keys.S) moveD = 2;
    else if (keys.ArrowLeft || keys.a || keys.A) moveD = 3;
    const wantFire = !!(keys[" "] || keys.j || keys.J);

    if (ctx.isMultiplayer() && myIdx === 1) {
      const now = performance.now();
      const changed = moveD !== lastCmdDir || wantFire !== lastCmdFire;
      if ((moveD >= 0 || wantFire || changed) && (changed || now - lastCmdSentAt >= 48)) {
        lastCmdSentAt = now;
        lastCmdDir = moveD;
        lastCmdFire = wantFire;
        ctx.net.sendAction({ type: "tank_cmd", dir: moveD, fire: wantFire });
      }
      return;
    }

    if (p1.cd > 0) p1.cd--;
    if (p2 && p2.cd > 0) p2.cd--;
    if (moveD >= 0) moveTank(p1, moveD, 2.5);
    if (wantFire) fireTank(p1, "player");
    if (p2 && p2Remote.until > performance.now()) {
      if (p2Remote.dir >= 0) moveTank(p2, p2Remote.dir, 2.5);
      if (p2Remote.fire) fireTank(p2, "player");
    }

    const prevOver = over;
    const prevWave = wave;

    // AI Enemies
    for (const e of enemies) {
      if (e.cd > 0) e.cd--;
      const dx = [0, 1.4, 0, -1.4][e.dir], dy = [-1.4, 0, 1.4, 0][e.dir];
      if (blockedTile(e.x + dx, e.y + dy) || Math.random() < 0.015) {
        e.dir = Math.floor(Math.random() * 4);
      } else {
        e.x += dx; e.y += dy;
      }
      if (e.cd === 0 && Math.random() < 0.04) { e.cd = 45; fireTank(e, "enemy"); }
    }

    // Bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.y += b.vy;
      const c = Math.floor(b.x / SZ), r = Math.floor(b.y / SZ);
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) { bullets.splice(i, 1); continue; }
      const cell = grid[r][c];
      if (cell === 1) { grid[r][c] = 0; bullets.splice(i, 1); continue; }
      if (cell === 2) { bullets.splice(i, 1); continue; }
      if (cell === 3) { grid[r][c] = 0; over = true; ctx.sfx.play("lose"); bullets.splice(i, 1); continue; }

      if (b.team === "player") {
        let hitE = false;
        for (let ei = enemies.length - 1; ei >= 0; ei--) {
          const e = enemies[ei];
          if (b.x >= e.x && b.x <= e.x + 24 && b.y >= e.y && b.y <= e.y + 24) {
            e.hp--;
            if (e.hp <= 0) {
              enemies.splice(ei, 1);
              score += 100;
              ctx.onScore(score, "tank_px");
              ctx.sfx.play("score");
            }
            hitE = true;
            break;
          }
        }
        if (hitE) { bullets.splice(i, 1); continue; }
      } else {
        for (const pt of [p1, p2]) {
          if (pt && pt.alive && b.x >= pt.x && b.x <= pt.x + 24 && b.y >= pt.y && b.y <= pt.y + 24) {
            pt.alive = false;
            bullets.splice(i, 1);
            ctx.sfx.play("alarm");
            if (!p1.alive && (!p2 || !p2.alive)) { over = true; ctx.sfx.play("lose"); }
            break;
          }
        }
      }
    }

    if (enemies.length === 0 && !over) {
      wave++;
      spawnEnemies(4 + wave);
      ctx.sfx.play("win");
    }
    ctx.setStatus(over ? `基地沦陷 · 得分 ${score}` : `波次 ${wave} · 敌坦 ${enemies.length} · 得分 ${score}`);
    if (over && !prevOver) ctx.reportPkState?.({ score, over: true }, true);
    const syncEvery = ctx.net?.isReliableP2P?.() ? 3 : 5;
    if (ctx.isMultiplayer() && isHost() && (over !== prevOver || wave !== prevWave || frame % syncEvery === 0)) {
      ctx.net.sendAction({ type: "tank_state", grid, p1, p2, enemies, bullets, score, wave, over });
    }
  }

  function drawTank(t, bodyColor, tag = "") {
    if (!t || !t.alive) return;
    g.fillStyle = bodyColor;
    g.fillRect(Math.floor(t.x), Math.floor(t.y), 24, 24);
    g.fillStyle = "#0f172a";
    g.fillRect(Math.floor(t.x + 6), Math.floor(t.y + 6), 12, 12);
    g.fillStyle = "#f8fafc";
    const bx = [10, 16, 10, -2][t.dir], by = [-2, 10, 16, 10][t.dir];
    const bw = t.dir % 2 === 0 ? 4 : 10, bh = t.dir % 2 === 0 ? 10 : 4;
    g.fillRect(Math.floor(t.x + bx), Math.floor(t.y + by), bw, bh);
    if (tag) {
      g.fillStyle = bodyColor;
      g.font = "bold 9px monospace";
      g.textAlign = "center";
      g.fillText(tag, Math.floor(t.x + 12), Math.max(10, Math.floor(t.y - 3)));
      g.textAlign = "left";
    }
  }

  function render() {
    step();
    g.fillStyle = "#060913";
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = grid[r][c];
        if (v === 1) {
          g.fillStyle = "#b45309"; g.fillRect(c * SZ + 1, r * SZ + 1, SZ - 2, SZ - 2);
          g.fillStyle = "#d97706"; g.fillRect(c * SZ + 2, r * SZ + 2, 13, 12); g.fillRect(c * SZ + 17, r * SZ + 17, 13, 12);
        } else if (v === 2) {
          g.fillStyle = "#94a3b8"; g.fillRect(c * SZ + 1, r * SZ + 1, SZ - 2, SZ - 2);
          g.fillStyle = "#e2e8f0"; g.fillRect(c * SZ + 6, r * SZ + 6, SZ - 12, SZ - 12);
        } else if (v === 3) {
          g.fillStyle = "#38bdf8"; g.fillRect(c * SZ + 2, r * SZ + 2, SZ - 4, SZ - 4);
          g.fillStyle = "#fde047"; g.font = "18px sans-serif"; g.fillText("🦅", c * SZ + 6, r * SZ + 23);
        }
      }
    }
    drawTank(p1, p1?.color || "#facc15", ctx.isMultiplayer() ? "P1" : "");
    if (p2) drawTank(p2, p2.color, "P2");
    for (const e of enemies) drawTank(e, e.hp > 1 ? "#a855f7" : "#ef4444");

    g.fillStyle = "#fff";
    for (const b of bullets) g.fillRect(Math.floor(b.x - 3), Math.floor(b.y - 3), 6, 6);

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.fillText(`基地沦陷 · ${score} 分`, W / 2, H / 2 - 8);
      g.fillStyle = "#38bdf8";
      g.font = "14px sans-serif";
      g.fillText("点击重新开始保卫战", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if (over && e.key === " " && !ctx.isMultiplayer()) resetGame();
  };
  const onKU = (e) => { keys[e.key] = false; };
  canvas.addEventListener("mousedown", () => {
    if (ctx.isPaused?.()) return;
    if (over) { if (!ctx.isMultiplayer()) resetGame(); return; }
    if (ctx.isMultiplayer() && !isHost()) ctx.net.sendAction({ type: "tank_cmd", dir: -1, fire: true });
    else fireTank(p1, "player");
  });
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "tank_cmd" && isHost() && p2) {
        p2Remote = { dir: p.dir ?? -1, fire: !!p.fire, until: performance.now() + 260 };
        if (p.dir >= 0) moveTank(p2, p.dir, 2.5);
        if (p.fire) fireTank(p2, "player");
      } else if (p.type === "tank_state" && !isHost()) {
        grid = p.grid; p1 = p.p1; p2 = p.p2; enemies = p.enemies; bullets = p.bullets; score = p.score; wave = p.wave; over = p.over;
        ctx.setStatus(over ? `基地沦陷 · 得分 ${score}` : `波次 ${wave} · 敌坦 ${enemies.length} · 得分 ${score}`);
        ctx.onScore(score, "tank_px");
        if (over) ctx.reportPkState?.({ score, over: true }, true);
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 20. ⚔️ 像素肉鸽割草 (Pixel Survivor Roguelite) =====
function mountSurvivorPx(container, ctx) {
  const W = 580, H = 400;
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  wrap.style.position = "relative";

  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  canvas.className = "battle-canvas pixel-canvas";

  const levelBar = document.createElement("div");
  levelBar.className = "surv-levelup-bar";
  levelBar.hidden = true;

  wrap.append(canvas, levelBar);
  container.innerHTML = "";
  container.appendChild(wrap);
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;

  let player = null, mobs = [], shots = [], gems = [], bolts = [];
  let kills = 0, oppScore = null, frame = 0, over = false, paused = false;
  let keys = {}, rafId = 0;

  const UPGRADES = [
    { id: "spd", title: "⚡ 飞刀连射 +30%", fn: () => { player.fireRate = Math.max(8, Math.floor(player.fireRate * 0.72)); } },
    { id: "multi", title: "🗡️ 多重追踪飞刀 +1", fn: () => { player.multi++; } },
    { id: "orb", title: "🌀 环绕像素光刃 +1", fn: () => { player.orbs++; } },
    { id: "bolt", title: "🌩️ 链式落雷增强", fn: () => { player.boltLv++; } },
    { id: "heal", title: "❤️ 满血回复 + 移速提升", fn: () => { player.hp = player.maxHp; player.spd = Math.min(4.8, player.spd + 0.35); } }
  ];

  function resetGame() {
    player = { x: W / 2, y: H / 2, hp: 100, maxHp: 100, spd: 2.9, xp: 0, nextXp: 10, lv: 1, fireRate: 26, multi: 1, orbs: 1, boltLv: 0 };
    mobs = []; shots = []; gems = []; bolts = [];
    kills = 0; oppScore = ctx.isMultiplayer() ? 0 : null;
    frame = 0; over = false; paused = false;
    levelBar.hidden = true;
    ctx.setHint("WASD / 方向键走位风筝怪潮 · 自动放飞刀与环绕光刃，升级三选一割草无双！");
    ctx.setStatus("1级 · 击杀 0");
  }

  function showLevelUp() {
    paused = true;
    levelBar.innerHTML = `<div style="font-weight:700;color:#fde047;margin-bottom:6px">🎉 升级至 ${player.lv} 级！选一项强化：</div>`;
    const picks = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3);
    const row = document.createElement("div");
    row.className = "game-chip-row";
    for (const u of picks) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "primary";
      b.textContent = u.title;
      b.onclick = () => {
        u.fn();
        levelBar.hidden = true;
        paused = false;
        ctx.sfx.play("win");
      };
      row.appendChild(b);
    }
    levelBar.appendChild(row);
    levelBar.hidden = false;
  }

  function step() {
    if (ctx.isPaused?.() || over || paused) return;
    frame++;
    if (keys.ArrowLeft || keys.a || keys.A) player.x = Math.max(14, player.x - player.spd);
    if (keys.ArrowRight || keys.d || keys.D) player.x = Math.min(W - 14, player.x + player.spd);
    if (keys.ArrowUp || keys.w || keys.W) player.y = Math.max(14, player.y - player.spd);
    if (keys.ArrowDown || keys.s || keys.S) player.y = Math.min(H - 14, player.y + player.spd);

    // Spawn waves
    const rate = Math.max(10, 38 - Math.floor(frame / 180));
    if (frame % rate === 0 && mobs.length < 70) {
      const side = Math.floor(Math.random() * 4);
      const x = side === 0 ? -12 : side === 1 ? W + 12 : Math.random() * W;
      const y = side === 2 ? -12 : side === 3 ? H + 12 : Math.random() * H;
      const tough = Math.random() < Math.min(0.35, frame / 3600);
      mobs.push({ x, y, hp: tough ? 3 : 1, spd: tough ? 1.05 : 1.35 + Math.random() * 0.4, color: tough ? "#a855f7" : "#ef4444", r: tough ? 11 : 8 });
    }

    // Auto-fire homing knives to nearest mobs
    if (frame % player.fireRate === 0 && mobs.length > 0) {
      const sortedMobs = [...mobs].sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
      for (let i = 0; i < Math.min(player.multi, sortedMobs.length); i++) {
        const tgt = sortedMobs[i];
        const ang = Math.atan2(tgt.y - player.y, tgt.x - player.x);
        shots.push({ x: player.x, y: player.y, vx: Math.cos(ang) * 6.5, vy: Math.sin(ang) * 6.5 });
      }
    }

    // Lightning strike upgrade
    if (player.boltLv > 0 && frame % 90 === 0 && mobs.length > 0) {
      for (let k = 0; k < Math.min(player.boltLv, mobs.length); k++) {
        const idx = Math.floor(Math.random() * mobs.length);
        const m = mobs[idx];
        bolts.push({ x: m.x, y: m.y, life: 12 });
        m.hp -= 2;
      }
      ctx.sfx.play("hit");
    }

    // Orbiting blades collision
    for (let oi = 0; oi < player.orbs; oi++) {
      const ang = frame * 0.09 + (Math.PI * 2 * oi) / player.orbs;
      const ox = player.x + Math.cos(ang) * 48;
      const oy = player.y + Math.sin(ang) * 48;
      for (const m of mobs) {
        if (Math.hypot(m.x - ox, m.y - oy) < m.r + 8 && frame % 6 === 0) m.hp--;
      }
    }

    for (const s of shots) {
      s.x += s.vx; s.y += s.vy;
      for (const m of mobs) {
        if (Math.hypot(m.x - s.x, m.y - s.y) < m.r + 6) {
          m.hp--;
          s.x = -999;
          break;
        }
      }
    }
    shots = shots.filter((s) => s.x > -20 && s.x < W + 20 && s.y > -20 && s.y < H + 20);

    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (m.hp <= 0) {
        gems.push({ x: m.x, y: m.y });
        mobs.splice(i, 1);
        kills++;
        ctx.onScore(kills, "survivor_px");
        continue;
      }
      const d = Math.hypot(player.x - m.x, player.y - m.y) || 1;
      m.x += ((player.x - m.x) / d) * m.spd;
      m.y += ((player.y - m.y) / d) * m.spd;
      if (d < m.r + 10) {
        player.hp -= 0.45;
        if (player.hp <= 0) {
          player.hp = 0;
          over = true;
          ctx.sfx.play("lose");
          ctx.reportPkState?.({ score: kills, over: true }, true);
        }
      }
    }

    for (let i = gems.length - 1; i >= 0; i--) {
      const gm = gems[i];
      const d = Math.hypot(player.x - gm.x, player.y - gm.y);
      if (d < 72) { gm.x += (player.x - gm.x) * 0.16; gm.y += (player.y - gm.y) * 0.16; }
      if (d < 16) {
        gems.splice(i, 1);
        player.xp++;
        ctx.sfx.play("score");
        if (player.xp >= player.nextXp) {
          player.xp = 0;
          player.lv++;
          player.nextXp = Math.floor(player.nextXp * 1.45 + 4);
          showLevelUp();
        }
      }
    }

    bolts.forEach((b) => b.life--);
    bolts = bolts.filter((b) => b.life > 0);
    ctx.setStatus(over ? `力竭倒下 · 击杀 ${kills}` : (oppScore !== null ? `${player.lv}级 · 我 ${kills}杀 : ${oppScore}杀` : `${player.lv}级 · ❤${Math.ceil(player.hp)} · 击杀 ${kills}`));
  }

  function render() {
    step();
    g.fillStyle = "#080d18";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(148,163,184,0.06)";
    for (let x = 0; x < W; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }

    // XP Gems
    g.fillStyle = "#4ade80";
    for (const gm of gems) g.fillRect(Math.floor(gm.x - 3), Math.floor(gm.y - 3), 6, 6);

    // Mobs
    for (const m of mobs) {
      g.fillStyle = m.color;
      g.fillRect(Math.floor(m.x - m.r), Math.floor(m.y - m.r), m.r * 2, m.r * 2);
      g.fillStyle = "#fde047";
      g.fillRect(Math.floor(m.x - 4), Math.floor(m.y - 3), 3, 3);
      g.fillRect(Math.floor(m.x + 2), Math.floor(m.y - 3), 3, 3);
    }

    // Bolts
    g.strokeStyle = "#facc15";
    g.lineWidth = 3;
    for (const b of bolts) { g.beginPath(); g.moveTo(b.x, 0); g.lineTo(b.x, b.y); g.stroke(); }

    // Knives
    g.fillStyle = "#38bdf8";
    for (const s of shots) g.fillRect(Math.floor(s.x - 3), Math.floor(s.y - 3), 6, 6);

    // Orbiting blades
    g.fillStyle = "#c084fc";
    for (let oi = 0; oi < player.orbs; oi++) {
      const ang = frame * 0.09 + (Math.PI * 2 * oi) / player.orbs;
      g.fillRect(Math.floor(player.x + Math.cos(ang) * 48 - 5), Math.floor(player.y + Math.sin(ang) * 48 - 5), 10, 10);
    }

    // Player knight
    g.fillStyle = "#facc15";
    g.fillRect(Math.floor(player.x - 9), Math.floor(player.y - 9), 18, 18);
    g.fillStyle = "#090d16";
    g.fillRect(Math.floor(player.x - 4), Math.floor(player.y - 4), 8, 6);

    // XP & HP bars
    g.fillStyle = "#1e293b";
    g.fillRect(0, 0, W, 6);
    g.fillStyle = "#38bdf8";
    g.fillRect(0, 0, (player.xp / player.nextXp) * W, 6);

    g.fillStyle = "#1e293b";
    g.fillRect(Math.floor(player.x - 16), Math.floor(player.y + 13), 32, 4);
    g.fillStyle = "#22c55e";
    g.fillRect(Math.floor(player.x - 16), Math.floor(player.y + 13), (player.hp / player.maxHp) * 32, 4);

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 26px monospace";
      g.textAlign = "center";
      g.fillText(`割草战绩：${kills} 杀 (${player.lv}级)`, W / 2, H / 2 - 10);
      g.fillStyle = "#38bdf8";
      g.font = "14px sans-serif";
      g.fillText("点击画布或按空格再来一局", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if (over && e.key === " ") resetGame();
  };
  const onKU = (e) => { keys[e.key] = false; };
  canvas.addEventListener("mousedown", () => { if (!ctx.isPaused?.() && over) resetGame(); });
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) { if (msg.payload?.type === "pk_score") oppScore = msg.payload.score; },
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

export const GAMES_PIXEL = {
  dino_px: mountDinoPx,
  invaders_px: mountInvadersPx,
  breakout_px: mountBreakoutPx,
  tank_px: mountTankPx,
  survivor_px: mountSurvivorPx
};
