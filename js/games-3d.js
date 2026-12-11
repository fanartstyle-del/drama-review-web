// 5 True 3D-Engine Open-Source Arcade Mini-Games (Zero external libs, pure Canvas 3D projection & Raycasting)
// Interface: mount(container, ctx) -> { reset(), destroy(), onNetStart?, onNetAction? }

function proj3d(x, y, z, fov, cx, cy) {
  if (z <= 0.15) return null;
  const s = fov / z;
  return { x: cx + x * s, y: cy - y * s, s };
}

// ===== 11. 🔫 3D 迷宫射击 (Wolf3D Raycasting FPS) =====
function mountDoom3D(container, ctx) {
  const W = 600;
  const H = 380;
  const MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,2,0,0,0,0,1],
    [1,0,2,2,0,0,2,0,3,3,0,1],
    [1,0,2,0,0,0,0,0,0,3,0,1],
    [1,0,0,0,0,3,0,0,0,0,0,1],
    [1,0,0,0,0,3,3,0,0,2,0,1],
    [1,2,0,0,0,0,0,0,0,2,0,1],
    [1,0,0,3,0,0,0,2,0,0,0,1],
    [1,0,0,3,0,0,0,2,2,0,0,1],
    [1,0,0,0,0,2,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1]
  ];
  const WALL_COLORS = {
    1: ["#38bdf8", "#0284c7"],
    2: ["#a855f7", "#6b21a8"],
    3: ["#f97316", "#c2410c"]
  };

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let px = 1.5, py = 1.5, pa = 0.2;
  let hp = 100, ammo = 24, score = 0, oppScore = null, wave = 1;
  let enemies = [];
  let flashTimer = 0, hurtTimer = 0, walkBob = 0;
  let over = false;
  let keys = {};
  let dragging = false, lastDragX = 0;
  let rafId = 0;
  const zBuf = new Float32Array(W);

  function spawnWave() {
    const spots = [[4.5,1.5],[10.5,4.5],[9.5,9.5],[5.5,9.5],[1.5,8.5],[6.5,6.5],[8.5,3.5]];
    const count = Math.min(8, 3 + wave);
    for (let i = 0; i < count; i++) {
      const sp = spots[i % spots.length];
      enemies.push({
        x: sp[0] + (Math.random() - 0.5) * 0.28,
        y: sp[1] + (Math.random() - 0.5) * 0.28,
        hp: 2 + Math.floor(wave / 3),
        hitFlash: 0,
        spd: 0.015 + Math.min(0.02, wave * 0.0025)
      });
    }
  }

  function resetGame() {
    px = 1.5; py = 1.5; pa = 0.04;
    hp = 100; ammo = 30; score = 0; wave = 1;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    enemies = [];
    flashTimer = 0; hurtTimer = 0; over = false;
    spawnWave();
    ctx.setHint("WASD 移动 · ←/→ 或拖动画面转向 · 空格/点击开火（真光线投射 3D FPS）");
    ctx.setStatus("波次 1 · HP 100 · 得分 0");
  }

  function shoot() {
    if (ctx.isPaused?.()) return;
    if (over) { resetGame(); return; }
    if (flashTimer > 0) return;
    flashTimer = 8;
    ctx.sfx.play("hit");

    // Ray-circle hit test around center crosshair
    let bestIdx = -1, bestDist = 999;
    const dirX = Math.cos(pa), dirY = Math.sin(pa);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dx = e.x - px, dy = e.y - py;
      const dist = Math.hypot(dx, dy);
      const proj = dx * dirX + dy * dirY;
      if (proj <= 0.2) continue;
      const perp = Math.abs(dx * (-dirY) + dy * dirX);
      if (perp < 0.36 && dist < bestDist) {
        // Make sure no wall blocks line of sight
        let blocked = false;
        const steps = Math.ceil(dist * 6);
        for (let s = 1; s < steps; s++) {
          const tx = Math.floor(px + (dx * s) / steps);
          const ty = Math.floor(py + (dy * s) / steps);
          if (MAP[ty]?.[tx] > 0) { blocked = true; break; }
        }
        if (!blocked) { bestDist = dist; bestIdx = i; }
      }
    }

    if (bestIdx >= 0) {
      const target = enemies[bestIdx];
      target.hp--;
      target.hitFlash = 8;
      if (target.hp <= 0) {
        enemies.splice(bestIdx, 1);
        score += 100;
        hp = Math.min(100, hp + 4);
        ctx.sfx.play("score");
        ctx.onScore(score, "doom3d");
        if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "pk_score", score });
        if (enemies.length === 0) {
          wave++;
          spawnWave();
          ctx.sfx.play("win");
        }
      }
      ctx.setStatus(oppScore !== null ? `波次${wave} · 我 ${score} : ${oppScore} 对手` : `波次 ${wave} · HP ${Math.ceil(hp)} · 得分 ${score}`);
    }
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    if (flashTimer > 0) flashTimer--;
    if (hurtTimer > 0) hurtTimer--;

    const rotSpd = 0.048;
    const movSpd = 0.065;
    if (keys.ArrowLeft || keys.q || keys.Q) pa -= rotSpd;
    if (keys.ArrowRight || keys.e || keys.E) pa += rotSpd;

    let mx = 0, my = 0;
    if (keys.w || keys.W || keys.ArrowUp) { mx += Math.cos(pa) * movSpd; my += Math.sin(pa) * movSpd; }
    if (keys.s || keys.S || keys.ArrowDown) { mx -= Math.cos(pa) * movSpd; my -= Math.sin(pa) * movSpd; }
    if (keys.a || keys.A) { mx += Math.sin(pa) * movSpd; my -= Math.cos(pa) * movSpd; }
    if (keys.d || keys.D) { mx -= Math.sin(pa) * movSpd; my += Math.cos(pa) * movSpd; }

    if (mx || my) {
      walkBob += 0.22;
      const nx = px + mx, ny = py + my;
      const pad = 0.34;
      if (MAP[Math.floor(py)]?.[Math.floor(nx + (mx >= 0 ? pad : -pad))] === 0) px = nx;
      if (MAP[Math.floor(ny + (my >= 0 ? pad : -pad))]?.[Math.floor(px)] === 0) py = ny;
    }

    for (const e of enemies) {
      if (e.hitFlash > 0) e.hitFlash--;
      const dx = px - e.x, dy = py - e.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.55) {
        const vx = (dx / d) * e.spd, vy = (dy / d) * e.spd;
        if (MAP[Math.floor(e.y)]?.[Math.floor(e.x + vx)] === 0) e.x += vx;
        if (MAP[Math.floor(e.y + vy)]?.[Math.floor(e.x)] === 0) e.y += vy;
      } else {
        hp -= 0.35;
        hurtTimer = 4;
        if (hp <= 0) {
          hp = 0;
          over = true;
          ctx.sfx.play("lose");
          ctx.setStatus(`阵亡！波次 ${wave} · 最终分 ${score}`);
          ctx.reportPkState?.({ score, over: true }, true);
        } else {
          ctx.setStatus(`波次 ${wave} · HP ${Math.ceil(hp)} · 得分 ${score}`);
        }
      }
    }
  }

  function render() {
    step();
    const sky = g.createLinearGradient(0, 0, 0, H / 2);
    sky.addColorStop(0, "#05070e");
    sky.addColorStop(1, "#1e1b4b");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H / 2);

    const flr = g.createLinearGradient(0, H / 2, 0, H);
    flr.addColorStop(0, "#111827");
    flr.addColorStop(1, "#020617");
    g.fillStyle = flr;
    g.fillRect(0, H / 2, W, H / 2);

    const FOV = Math.PI / 3;
    for (let col = 0; col < W; col += 2) {
      const rayA = pa - FOV / 2 + (col / W) * FOV;
      const rdx = Math.cos(rayA), rdy = Math.sin(rayA);
      let mapX = Math.floor(px), mapY = Math.floor(py);
      const deltaX = Math.abs(1 / (rdx || 1e-6)), deltaY = Math.abs(1 / (rdy || 1e-6));
      let stepX, stepY, sideDistX, sideDistY;
      if (rdx < 0) { stepX = -1; sideDistX = (px - mapX) * deltaX; }
      else { stepX = 1; sideDistX = (mapX + 1 - px) * deltaX; }
      if (rdy < 0) { stepY = -1; sideDistY = (py - mapY) * deltaY; }
      else { stepY = 1; sideDistY = (mapY + 1 - py) * deltaY; }

      let hit = 0, side = 0;
      for (let k = 0; k < 24 && !hit; k++) {
        if (sideDistX < sideDistY) { sideDistX += deltaX; mapX += stepX; side = 0; }
        else { sideDistY += deltaY; mapY += stepY; side = 1; }
        hit = MAP[mapY]?.[mapX] || 0;
      }
      const rawDist = Math.max(0.28, side === 0 ? sideDistX - deltaX : sideDistY - deltaY);
      const corrDist = Math.max(0.28, rawDist * Math.cos(rayA - pa));
      zBuf[col] = corrDist;
      zBuf[col + 1] = corrDist;

      const hitPos = side === 0 ? (py + rawDist * rdy) : (px + rawDist * rdx);
      const u = hitPos - Math.floor(hitPos);
      const seam = (u < 0.05 || u > 0.95 || Math.abs(u - 0.5) < 0.03) ? 0.65 : 1;

      const lineH = Math.min(H * 1.15, H / corrDist);
      const top = (H - lineH) / 2;
      const pal = WALL_COLORS[hit] || WALL_COLORS[1];
      const shade = Math.max(0.22, (1 - corrDist / 11) * seam);
      g.fillStyle = side === 0 ? pal[0] : pal[1];
      g.globalAlpha = shade;
      g.fillRect(col, top, 2, lineH);
    }
    g.globalAlpha = 1;

    // Sort enemies far-to-near and render 3D sprites with Z-buffer occlusion
    const sorted = enemies
      .map((e) => ({ e, dist: Math.hypot(e.x - px, e.y - py) }))
      .sort((a, b) => b.dist - a.dist);

    for (const { e, dist } of sorted) {
      const ang = Math.atan2(e.y - py, e.x - px) - pa;
      let normA = ang;
      while (normA < -Math.PI) normA += Math.PI * 2;
      while (normA > Math.PI) normA -= Math.PI * 2;
      if (Math.abs(normA) > FOV * 0.65) continue;

      const screenX = (0.5 + normA / FOV) * W;
      const sprH = Math.min(H, (H * 0.78) / dist);
      const sprW = sprH * 0.72;
      const startX = Math.floor(screenX - sprW / 2);
      const endX = Math.ceil(screenX + sprW / 2);
      let anyVisible = false;
      for (let x = Math.max(0, startX); x < Math.min(W, endX); x += 4) {
        if (dist < zBuf[x]) { anyVisible = true; break; }
      }
      if (!anyVisible) continue;

      const top = H / 2 - sprH * 0.42;
      g.save();
      g.globalAlpha = Math.max(0.35, 1 - dist / 12);
      g.fillStyle = e.hitFlash > 0 ? "#ffffff" : "#ef4444";
      g.fillRect(startX, top, sprW, sprH);
      g.fillStyle = "#fde047";
      g.fillRect(startX + sprW * 0.22, top + sprH * 0.22, sprW * 0.16, sprH * 0.14);
      g.fillRect(startX + sprW * 0.62, top + sprH * 0.22, sprW * 0.16, sprH * 0.14);
      g.fillStyle = "#0f172a";
      g.fillRect(startX + sprW * 0.25, top + sprH * 0.56, sprW * 0.5, sprH * 0.16);
      g.restore();
    }

    // Gun viewmodel + muzzle flash
    const bobX = Math.sin(walkBob) * 6;
    const bobY = Math.abs(Math.cos(walkBob)) * 6 + (flashTimer > 4 ? 10 : 0);
    if (flashTimer > 3) {
      g.fillStyle = "rgba(250, 204, 21, 0.82)";
      g.beginPath();
      g.arc(W / 2 + bobX, H - 84 + bobY, 26, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#334155";
    g.fillRect(W / 2 - 22 + bobX, H - 86 + bobY, 44, 86);
    g.fillStyle = "#64748b";
    g.fillRect(W / 2 - 12 + bobX, H - 96 + bobY, 24, 30);

    // Crosshair
    g.strokeStyle = "rgba(56, 189, 248, 0.9)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(W / 2 - 10, H / 2); g.lineTo(W / 2 + 10, H / 2);
    g.moveTo(W / 2, H / 2 - 10); g.lineTo(W / 2, H / 2 + 10);
    g.stroke();

    // Minimap top-right
    const ms = 7;
    for (let r = 0; r < MAP.length; r++) {
      for (let c = 0; c < MAP[r].length; c++) {
        g.fillStyle = MAP[r][c] ? "rgba(56,189,248,0.65)" : "rgba(15,23,42,0.7)";
        g.fillRect(W - 92 + c * ms, 10 + r * ms, ms - 1, ms - 1);
      }
    }
    g.fillStyle = "#f43f5e";
    for (const e of enemies) g.fillRect(W - 92 + e.x * ms - 2, 10 + e.y * ms - 2, 4, 4);
    g.fillStyle = "#4ade80";
    g.fillRect(W - 92 + px * ms - 2, 10 + py * ms - 2, 4, 4);

    // HUD
    g.fillStyle = "rgba(9,13,24,0.72)";
    g.fillRect(10, 10, 210, 28);
    g.fillStyle = hp < 30 ? "#f87171" : "#4ade80";
    g.font = "bold 13px monospace";
    g.fillText(`HP ${Math.ceil(hp)} | WAVE ${wave} | ${score}pts`, 18, 29);

    if (hurtTimer > 0) {
      g.fillStyle = "rgba(239, 68, 68, 0.28)";
      g.fillRect(0, 0, W, H);
    }
    if (over) {
      g.fillStyle = "rgba(5,8,15,0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 28px sans-serif";
      g.textAlign = "center";
      g.fillText(`迷宫阵亡 · 得分 ${score}`, W / 2, H / 2 - 10);
      g.fillStyle = "#38bdf8";
      g.font = "15px sans-serif";
      g.fillText("点击画布或按空格重新挑战", W / 2, H / 2 + 24);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if (e.key === " ") shoot();
  };
  const onKU = (e) => { keys[e.key] = false; };
  const onDown = (e) => { if (ctx.isPaused?.()) return; dragging = true; lastDragX = e.clientX; shoot(); };
  const onMove = (e) => {
    if (!dragging) return;
    pa += (e.clientX - lastDragX) * 0.008;
    lastDragX = e.clientX;
  };
  const onUp = () => { dragging = false; };

  canvas.addEventListener("mousedown", onDown);
  canvas.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  window.addEventListener("keydown", onKD);
  window.addEventListener("keyup", onKU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) {
      if (msg.payload?.type === "pk_score") oppScore = msg.payload.score;
    },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousedown", onDown);
      canvas.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 12. 🚀 3D 赛博极速隧道 (Tunnel Runner 3D) =====
function mountTunnel3D(container, ctx) {
  const W = 600;
  const H = 400;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let shipA = Math.PI / 2;
  let speed = 0.095;
  let score = 0, oppScore = null;
  let obstacles = [];
  let crystals = [];
  let ringOff = 0;
  let over = false;
  let keys = {};
  let rafId = 0;

  function spawnGate(z) {
    const gapA = Math.random() * Math.PI * 2;
    obstacles.push({ z, gapA, span: 1.5, hue: Math.floor(Math.random() * 360) });
    if (Math.random() < 0.7) {
      crystals.push({ z: z - 2.5, a: gapA + (Math.random() - 0.5) * 0.5, collected: false });
    }
  }

  function resetGame() {
    shipA = Math.PI / 2;
    speed = 0.095;
    score = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    obstacles = [];
    crystals = [];
    over = false;
    for (let i = 1; i <= 5; i++) spawnGate(7 + i * 5.2);
    ctx.setHint("移动鼠标或按 ←/→ / A/D 绕 3D 霓虹隧道旋转躲避挡板，收集蓝色水晶加速得分！");
    ctx.setStatus("距离：0");
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    if (keys.ArrowLeft || keys.a || keys.A) shipA += 0.07;
    if (keys.ArrowRight || keys.d || keys.D) shipA -= 0.07;
    speed = Math.min(0.24, speed + 0.000045);
    ringOff = (ringOff + speed) % 2;
    score += Math.round(speed * 20);

    for (const o of obstacles) o.z -= speed;
    for (const c of crystals) c.z -= speed;

    for (const o of obstacles) {
      if (o.z <= 1.25 && o.z >= 0.85) {
        let diff = Math.abs(Math.atan2(Math.sin(shipA - o.gapA), Math.cos(shipA - o.gapA)));
        if (diff > o.span * 0.52) {
          over = true;
          ctx.sfx.play("lose");
          ctx.setStatus(`撞毁！最终里程 ${score}`);
          ctx.reportPkState?.({ score, over: true }, true);
        }
      }
    }
    for (const c of crystals) {
      if (!c.collected && c.z <= 1.3 && c.z >= 0.8) {
        const diff = Math.abs(Math.atan2(Math.sin(shipA - c.a), Math.cos(shipA - c.a)));
        if (diff < 0.42) {
          c.collected = true;
          score += 120;
          ctx.sfx.play("score");
        }
      }
    }

    if (obstacles.length && obstacles[0].z < 0.5) {
      obstacles.shift();
      spawnGate(obstacles[obstacles.length - 1].z + 5.2);
      ctx.onScore(score, "tunnel3d");
      if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "pk_score", score });
    }
    crystals = crystals.filter((c) => c.z > 0.5 && !c.collected);
    if (!over) {
      ctx.setStatus(oppScore !== null ? `我 ${score} : ${oppScore} 对手` : `3D 里程：${score}`);
    }
  }

  function render() {
    step();
    g.fillStyle = "#040711";
    g.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, FOV = 320, R = 1.65;

    // 3D receding tunnel rings
    for (let i = 14; i >= 1; i--) {
      const z = i * 2 - ringOff;
      if (z <= 0.3) continue;
      const rad = (R * FOV) / z;
      g.strokeStyle = `hsla(${(190 + i * 10) % 360}, 90%, 60%, ${Math.max(0.08, 1 - z / 28)})`;
      g.lineWidth = Math.max(1, 3 - z * 0.09);
      g.beginPath();
      g.arc(cx, cy, rad, 0, Math.PI * 2);
      g.stroke();
    }

    // Draw 3D barrier arcs back-to-front
    const sorted = [...obstacles].sort((a, b) => b.z - a.z);
    for (const o of sorted) {
      if (o.z <= 0.4) continue;
      const rad = (R * FOV) / o.z;
      const startA = o.gapA + o.span / 2;
      const endA = o.gapA + Math.PI * 2 - o.span / 2;
      g.strokeStyle = `hsla(340, 95%, 58%, ${Math.min(0.92, 1.8 / o.z)})`;
      g.lineWidth = Math.max(6, Math.min(28, 34 / o.z));
      g.beginPath();
      g.arc(cx, cy, rad, startA, endA);
      g.stroke();
    }

    // Draw 3D energy crystals
    for (const c of crystals) {
      if (c.z <= 0.5) continue;
      const p = proj3d(Math.cos(c.a) * (R * 0.85), -Math.sin(c.a) * (R * 0.85), c.z, FOV, cx, cy);
      if (!p) continue;
      const sz = Math.max(4, 18 / c.z);
      g.fillStyle = "#38bdf8";
      g.beginPath();
      g.moveTo(p.x, p.y - sz);
      g.lineTo(p.x + sz * 0.7, p.y);
      g.lineTo(p.x, p.y + sz);
      g.lineTo(p.x - sz * 0.7, p.y);
      g.closePath();
      g.fill();
    }

    // Player 3D ship
    const sx = cx + Math.cos(shipA) * (R * 0.86 * FOV) / 1.15;
    const sy = cy + Math.sin(shipA) * (R * 0.86 * FOV) / 1.15;
    g.save();
    g.translate(sx, sy);
    g.rotate(shipA + Math.PI / 2);
    g.fillStyle = "#facc15";
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(12, 12);
    g.lineTo(0, 6);
    g.lineTo(-12, 12);
    g.closePath();
    g.fill();
    g.restore();

    if (over) {
      g.fillStyle = "rgba(4,7,17,0.78)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.fillText(`隧道坠毁 · 里程 ${score}`, W / 2, H / 2 - 12);
      g.fillStyle = "#38bdf8";
      g.font = "15px sans-serif";
      g.fillText("点击画布或按空格重新起飞", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W - W / 2;
    const my = ((e.clientY - rect.top) / rect.height) * H - H / 2;
    shipA = Math.atan2(my, mx);
  };
  const onDown = () => { if (!ctx.isPaused?.() && over) resetGame(); };
  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    keys[e.key] = true;
    if (over && e.key === " ") { e.preventDefault(); resetGame(); }
  };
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
    onNetAction(msg) { if (msg.payload?.type === "pk_score") oppScore = msg.payload.score; },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

// ===== 13. 🏗️ 3D 立体叠叠乐 (Isometric 3D Tower Stack) =====
function mountStack3D(container, ctx) {
  const W = 480;
  const H = 500;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  const BLOCK_H = 22;
  let stack = [];
  let debris = [];
  let active = null;
  let camY = 0;
  let targetCamY = 0;
  let streak = 0;
  let score = 0, oppScore = null;
  let over = false;
  let rafId = 0;

  function iso(x, y, z) {
    return {
      x: W / 2 + (x - z) * 0.86,
      y: H * 0.72 + (x + z) * 0.45 - (y - camY)
    };
  }

  function hslFaces(hue) {
    return {
      top: `hsl(${hue}, 82%, 62%)`,
      left: `hsl(${hue}, 78%, 46%)`,
      right: `hsl(${hue}, 76%, 34%)`
    };
  }

  function drawIsoBox(b) {
    const f = hslFaces(b.hue);
    const p00 = iso(b.x, b.y + b.h, b.z);
    const p10 = iso(b.x + b.w, b.y + b.h, b.z);
    const p11 = iso(b.x + b.w, b.y + b.h, b.z + b.d);
    const p01 = iso(b.x, b.y + b.h, b.z + b.d);

    const b10 = iso(b.x + b.w, b.y, b.z);
    const b11 = iso(b.x + b.w, b.y, b.z + b.d);
    const b01 = iso(b.x, b.y, b.z + b.d);

    // Top face
    g.fillStyle = f.top;
    g.beginPath(); g.moveTo(p00.x, p00.y); g.lineTo(p10.x, p10.y); g.lineTo(p11.x, p11.y); g.lineTo(p01.x, p01.y); g.closePath(); g.fill();
    // Right face (+X)
    g.fillStyle = f.right;
    g.beginPath(); g.moveTo(p10.x, p10.y); g.lineTo(p11.x, p11.y); g.lineTo(b11.x, b11.y); g.lineTo(b10.x, b10.y); g.closePath(); g.fill();
    // Left face (+Z)
    g.fillStyle = f.left;
    g.beginPath(); g.moveTo(p01.x, p01.y); g.lineTo(p11.x, p11.y); g.lineTo(b11.x, b11.y); g.lineTo(b01.x, b01.y); g.closePath(); g.fill();
  }

  function spawnLayer() {
    const prev = stack[stack.length - 1];
    const axis = stack.length % 2 === 0 ? "x" : "z";
    const hue = (195 + stack.length * 14) % 360;
    const spd = Math.min(4.6, 2.3 + stack.length * 0.07);
    active = {
      x: axis === "x" ? -145 : prev.x,
      z: axis === "z" ? -145 : prev.z,
      y: prev.y + BLOCK_H,
      w: prev.w,
      d: prev.d,
      h: BLOCK_H,
      axis,
      dir: spd,
      hue
    };
    targetCamY = Math.max(0, (stack.length - 5) * BLOCK_H);
  }

  function resetGame() {
    stack = [{ x: -65, z: -65, y: 0, w: 130, d: 130, h: BLOCK_H * 2, hue: 195 }];
    debris = [];
    camY = 0;
    targetCamY = 0;
    streak = 0;
    score = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    over = false;
    spawnLayer();
    ctx.setHint("点击画布或按空格精准落块堆叠彩虹 3D 高塔！完美对齐连续加分扩宽");
    ctx.setStatus("层数：0");
  }

  function placeBlock() {
    if (over) { resetGame(); return; }
    if (!active) return;
    const prev = stack[stack.length - 1];
    const ax = active.axis;
    const delta = active[ax] - prev[ax];
    const sizeKey = ax === "x" ? "w" : "d";

    if (Math.abs(delta) >= prev[sizeKey]) {
      debris.push({ ...active, vy: 0 });
      active = null;
      over = true;
      ctx.sfx.play("lose");
      ctx.setStatus(`倒塌！最终堆高 ${score} 层`);
      ctx.reportPkState?.({ score, over: true }, true);
      return;
    }

    if (Math.abs(delta) <= 5) {
      // Perfect align!
      active[ax] = prev[ax];
      streak++;
      if (streak >= 3) {
        active.w = Math.min(138, active.w + 4);
        active.d = Math.min(138, active.d + 4);
      }
      ctx.sfx.play("score");
    } else {
      streak = 0;
      const overlap = prev[sizeKey] - Math.abs(delta);
      const cutSize = prev[sizeKey] - overlap;
      const cutPiece = { ...active, [sizeKey]: cutSize, vy: 0 };
      if (delta > 0) {
        cutPiece[ax] = prev[ax] + prev[sizeKey];
        active[ax] = prev[ax] + delta;
      } else {
        active[ax] = prev[ax];
        cutPiece[ax] = active[ax] + delta;
      }
      active[sizeKey] = overlap;
      debris.push(cutPiece);
      ctx.sfx.play("drop");
    }

    stack.push(active);
    score = stack.length - 1;
    ctx.onScore(score, "stack3d");
    if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "pk_score", score });
    ctx.setStatus(oppScore !== null ? `我 ${score} 层 vs ${oppScore} 层` : `当前堆高：${score} 层${streak >= 2 ? ` · ✨完美x${streak}` : ""}`);
    spawnLayer();
  }

  function step() {
    camY += (targetCamY - camY) * 0.12;
    if (ctx.isPaused?.()) return;
    if (active && !over) {
      active[active.axis] += active.dir;
      if (active[active.axis] > 140) active.dir = -Math.abs(active.dir);
      if (active[active.axis] < -150) active.dir = Math.abs(active.dir);
    }
    for (const d of debris) {
      d.vy += 0.45;
      d.y -= d.vy;
    }
    debris = debris.filter((d) => d.y > camY - 300);
  }

  function render() {
    step();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, `hsl(${(220 + score * 4) % 360}, 45%, 14%)`);
    bg.addColorStop(1, "#060913");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    for (const b of stack) if (b.y > camY - 360) drawIsoBox(b);
    for (const d of debris) drawIsoBox(d);
    if (active) drawIsoBox(active);

    g.fillStyle = "#fff";
    g.font = "bold 40px monospace";
    g.textAlign = "center";
    g.fillText(String(score), W / 2, 56);
    if (streak >= 2) {
      g.fillStyle = "#fde047";
      g.font = "bold 14px sans-serif";
      g.fillText(`✨ 完美连击 x${streak}`, W / 2, 80);
    }

    if (over) {
      g.fillStyle = "rgba(5,8,15,0.74)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#f87171";
      g.font = "bold 26px sans-serif";
      g.fillText(`高度记录：${score} 层`, W / 2, H / 2 - 10);
      g.fillStyle = "#38bdf8";
      g.font = "15px sans-serif";
      g.fillText("点击或按空格重建高塔", W / 2, H / 2 + 22);
    }
    g.textAlign = "left";
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); placeBlock(); }
  };
  const onDown = () => { if (!ctx.isPaused?.()) placeBlock(); };
  canvas.addEventListener("mousedown", onDown);
  window.addEventListener("keydown", onKD);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart: () => resetGame(),
    onNetAction(msg) { if (msg.payload?.type === "pk_score") oppScore = msg.payload.score; },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKD);
    }
  };
}

// ===== 14. 🏎️ 3D 复古霓虹赛车 (OutRun Pseudo-3D) =====
function mountRacer3D(container, ctx) {
  const W = 620;
  const H = 400;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let playerX = 0; // -1..1
  let posZ = 0;
  let spd = 0;
  let score = 0, oppScore = null;
  let cars = [];
  let keys = {};
  let crashed = 0;
  let rafId = 0;

  function roadCurve(z) {
    return Math.sin(z * 0.008) * 1.4 + Math.cos(z * 0.019) * 0.8;
  }

  function resetGame() {
    playerX = 0;
    posZ = 0;
    spd = 0.6;
    score = 0;
    crashed = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    cars = [];
    for (let i = 1; i <= 14; i++) {
      cars.push({
        z: i * 18 + Math.random() * 6,
        x: (Math.random() - 0.5) * 1.35,
        spd: 0.35 + Math.random() * 0.35,
        color: ["#38bdf8", "#a855f7", "#4ade80", "#facc15"][i % 4]
      });
    }
    ctx.setHint("↑/W 加速 · ←/→/A/D 转向 · Shift 氮气冲刺！超车闪避霓虹车流");
    ctx.setStatus("0 km/h · 0m");
  }

  function step() {
    if (ctx.isPaused?.()) return;
    if (crashed > 0) crashed--;
    const maxSpd = (keys.Shift && !crashed) ? 2.35 : 1.75;
    if (keys.ArrowUp || keys.w || keys.W || keys.Shift) spd = Math.min(maxSpd, spd + 0.025);
    else if (keys.ArrowDown || keys.s || keys.S) spd = Math.max(0.2, spd - 0.045);
    else spd = Math.max(0.75, spd + (1.15 - spd) * 0.02);

    const curve = roadCurve(posZ);
    if (keys.ArrowLeft || keys.a || keys.A) playerX -= 0.042 * Math.min(1.3, spd);
    if (keys.ArrowRight || keys.d || keys.D) playerX += 0.042 * Math.min(1.3, spd);
    playerX -= curve * spd * 0.012;
    if (Math.abs(playerX) > 1.02) spd *= 0.96;
    playerX = Math.max(-1.4, Math.min(1.4, playerX));

    posZ += spd;
    const newScore = Math.floor(posZ);
    if (newScore > score) {
      score = newScore;
      ctx.onScore(score, "racer3d");
      if (ctx.isMultiplayer() && score % 10 === 0) ctx.net.sendAction({ type: "pk_score", score });
    }

    for (const c of cars) {
      c.z += c.spd;
      if (c.z < posZ - 2) {
        c.z = posZ + 210 + Math.random() * 40;
        c.x = (Math.random() - 0.5) * 1.4;
      }
      if (Math.abs(c.z - (posZ + 2.8)) < 1.6 && Math.abs(c.x - playerX) < 0.34 && crashed === 0) {
        spd = 0.25;
        crashed = 24;
        ctx.sfx.play("hit");
      }
    }
    const kmh = Math.round(spd * 135);
    ctx.setStatus(oppScore !== null ? `${kmh}km/h · 我 ${score}m : ${oppScore}m` : `${kmh} km/h · 里程 ${score}m`);
  }

  function render() {
    step();
    const horizon = H * 0.44;
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#090418");
    sky.addColorStop(1, "#4c1d95");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizon);

    // Synthwave sun
    g.fillStyle = "#f97316";
    g.beginPath();
    g.arc(W / 2 - roadCurve(posZ) * 45, horizon - 18, 42, Math.PI, 0);
    g.fill();

    // Pseudo-3D scanline segments
    const baseSeg = Math.floor(posZ);
    let camCurve = 0;
    const curveStep = roadCurve(posZ);
    const drawLines = [];

    for (let i = 1; i <= 75; i++) {
      const z = i + (1 - (posZ - baseSeg));
      const p = 1 / z;
      const yTop = horizon + (H - horizon) * p * 0.98;
      const yPrev = i === 1 ? H : horizon + (H - horizon) * (1 / (z - 1)) * 0.98;
      camCurve += curveStep * 0.015 * i * 0.04;
      const centerX = W / 2 - playerX * (W * 0.45) * p + camCurve * 35;
      const roadW = W * 1.15 * p;
      const segIdx = baseSeg + i;
      const alt = Math.floor(segIdx / 2) % 2 === 0;

      g.fillStyle = alt ? "#0b132b" : "#111c3a";
      g.fillRect(0, yTop, W, Math.max(1, yPrev - yTop + 1));

      // Rumble strips
      const rW = roadW * 0.09;
      g.fillStyle = alt ? "#f43f5e" : "#f8fafc";
      g.fillRect(centerX - roadW / 2 - rW, yTop, roadW + rW * 2, Math.max(1, yPrev - yTop + 1));

      // Asphalt
      g.fillStyle = alt ? "#1e293b" : "#162033";
      g.fillRect(centerX - roadW / 2, yTop, roadW, Math.max(1, yPrev - yTop + 1));

      if (alt) {
        g.fillStyle = "rgba(56, 189, 248, 0.7)";
        g.fillRect(centerX - roadW * 0.015, yTop, Math.max(2, roadW * 0.03), Math.max(1, yPrev - yTop + 1));
      }
      drawLines[i] = { centerX, roadW, yTop, p };
    }

    // Draw AI traffic back-to-front
    const visCars = cars
      .map((c) => ({ c, dz: c.z - posZ }))
      .filter((x) => x.dz > 1.2 && x.dz < 72)
      .sort((a, b) => b.dz - a.dz);

    for (const { c, dz } of visCars) {
      const seg = drawLines[Math.min(75, Math.max(1, Math.round(dz)))];
      if (!seg) continue;
      const p = 1 / dz;
      const cw = Math.max(10, 92 * p * 2.1);
      const ch = cw * 0.56;
      const cx = seg.centerX + c.x * (seg.roadW * 0.42);
      const cy = seg.yTop - ch;
      g.fillStyle = c.color;
      g.fillRect(cx - cw / 2, cy, cw, ch);
      g.fillStyle = "#090d16";
      g.fillRect(cx - cw * 0.35, cy + ch * 0.18, cw * 0.7, ch * 0.28);
      g.fillStyle = "#ef4444";
      g.fillRect(cx - cw * 0.42, cy + ch * 0.65, cw * 0.2, ch * 0.18);
      g.fillRect(cx + cw * 0.22, cy + ch * 0.65, cw * 0.2, ch * 0.18);
    }

    // Player sports car
    const carX = W / 2;
    const carY = H - 62 + (crashed % 4 > 1 ? -4 : 0);
    g.fillStyle = "#06b6d4";
    g.fillRect(carX - 38, carY, 76, 36);
    g.fillStyle = "#0f172a";
    g.fillRect(carX - 24, carY - 14, 48, 16);
    g.fillStyle = keys.Shift ? "#facc15" : "#f43f5e";
    g.fillRect(carX - 32, carY + 12, 16, 8);
    g.fillRect(carX + 16, carY + 12, 16, 8);

    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => { if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault(); keys[e.key] = true; };
  const onKU = (e) => { keys[e.key] = false; };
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

// ===== 15. 🧊 3D 霓虹斜坡滚球 (Slope 3D Runner) =====
function mountVoxel3D(container, ctx) {
  const W = 600;
  const H = 400;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let bx = 0, by = 0, bvy = 0;
  let speed = 0.22;
  let scrollZ = 0;
  let score = 0, oppScore = null;
  let blocks = [];
  let over = false;
  let keys = {};
  let rafId = 0;

  function spawnRow(z) {
    const type = Math.random() < 0.22 ? "pad" : "pillar";
    blocks.push({
      x: (Math.random() - 0.5) * 4.4,
      z,
      w: type === "pad" ? 1.1 : 0.72,
      h: type === "pad" ? 0.14 : 1.1,
      type
    });
  }

  function resetGame() {
    bx = 0; by = 0; bvy = 0;
    speed = 0.22;
    scrollZ = 0;
    score = 0;
    oppScore = ctx.isMultiplayer() ? 0 : null;
    blocks = [];
    over = false;
    for (let i = 1; i <= 14; i++) spawnRow(12 + i * 3.4);
    ctx.setHint("A / D 或 ← / → 控制 3D 霓虹斜坡滚球 · 空格跳跃避开红柱，踩绿跳板飞跃！");
    ctx.setStatus("得分：0");
  }

  function step() {
    if (ctx.isPaused?.() || over) return;
    if (keys.ArrowLeft || keys.a || keys.A) bx -= 0.11;
    if (keys.ArrowRight || keys.d || keys.D) bx += 0.11;
    if (Math.abs(bx) > 3.1) {
      over = true;
      ctx.sfx.play("lose");
      ctx.setStatus(`掉出 3D 斜坡！最终分 ${score}`);
      ctx.reportPkState?.({ score, over: true }, true);
      return;
    }

    by += bvy;
    bvy -= 0.018;
    if (by <= 0) { by = 0; bvy = 0; }

    speed = Math.min(0.45, speed + 0.00008);
    scrollZ += speed;
    score++;
    if (score % 20 === 0) {
      ctx.onScore(score, "voxel3d");
      if (ctx.isMultiplayer()) ctx.net.sendAction({ type: "pk_score", score });
    }

    for (const blk of blocks) {
      blk.z -= speed;
      if (Math.abs(blk.z - 2.2) < 0.55 && Math.abs(blk.x - bx) < blk.w * 0.55 + 0.24) {
        if (blk.type === "pad") {
          bvy = 0.34;
          score += 30;
          ctx.sfx.play("score");
          blk.z = -10;
        } else if (by < blk.h - 0.12) {
          over = true;
          ctx.sfx.play("lose");
          ctx.setStatus(`撞上 3D 红柱！得分 ${score}`);
          ctx.reportPkState?.({ score, over: true }, true);
        }
      }
    }
    if (blocks.length && blocks[0].z < 0.5) {
      blocks.shift();
      spawnRow(blocks[blocks.length - 1].z + 3.4);
    }
    if (!over) ctx.setStatus(oppScore !== null ? `我 ${score} : ${oppScore} 对手` : `3D 斜坡分：${score}`);
  }

  function render() {
    step();
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#040814");
    sky.addColorStop(1, "#0f1e36");
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    const cx = W / 2, cy = H * 0.38, FOV = 290;
    const camY = -1.6;

    // Perspective 3D Neon Track Grid
    g.strokeStyle = "rgba(56, 189, 248, 0.35)";
    g.lineWidth = 1.2;
    for (let x = -3; x <= 3; x += 1) {
      const pNear = proj3d(x - bx * 0.35, camY, 1.4, FOV, cx, cy);
      const pFar = proj3d(x - bx * 0.35, camY, 34, FOV, cx, cy);
      if (pNear && pFar) { g.beginPath(); g.moveTo(pNear.x, pNear.y); g.lineTo(pFar.x, pFar.y); g.stroke(); }
    }
    const zPhase = scrollZ % 2;
    for (let z = 2 - zPhase; z <= 34; z += 2) {
      if (z <= 0.6) continue;
      const pL = proj3d(-3 - bx * 0.35, camY, z, FOV, cx, cy);
      const pR = proj3d(3 - bx * 0.35, camY, z, FOV, cx, cy);
      if (pL && pR) { g.beginPath(); g.moveTo(pL.x, pL.y); g.lineTo(pR.x, pR.y); g.stroke(); }
    }

    // 3D Obstacles & Boost Pads back-to-front
    const sorted = [...blocks].sort((a, b) => b.z - a.z);
    for (const blk of sorted) {
      if (blk.z <= 0.8) continue;
      const base = proj3d(blk.x - bx * 0.35, camY, blk.z, FOV, cx, cy);
      const top = proj3d(blk.x - bx * 0.35, camY + blk.h, blk.z, FOV, cx, cy);
      if (!base || !top) continue;
      const bw = blk.w * base.s;
      const bh = Math.max(4, base.y - top.y);
      g.fillStyle = blk.type === "pad" ? "#4ade80" : "#ef4444";
      g.fillRect(base.x - bw / 2, top.y, bw, bh);
      g.fillStyle = blk.type === "pad" ? "#bbf7d0" : "#fca5a5";
      g.fillRect(base.x - bw / 2, top.y, bw, Math.max(3, bw * 0.14));
    }

    // 3D Ball + ground shadow
    const sh = proj3d(bx * 0.65, camY, 2.2, FOV, cx, cy);
    const bp = proj3d(bx * 0.65, camY + 0.3 + by, 2.2, FOV, cx, cy);
    if (sh && bp) {
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.beginPath(); g.ellipse(sh.x, sh.y, 18, 6, 0, 0, Math.PI * 2); g.fill();
      const grad = g.createRadialGradient(bp.x - 6, bp.y - 6, 3, bp.x, bp.y, 20);
      grad.addColorStop(0, "#e0f2fe");
      grad.addColorStop(0.5, "#38bdf8");
      grad.addColorStop(1, "#0369a1");
      g.fillStyle = grad;
      g.beginPath(); g.arc(bp.x, bp.y, 19, 0, Math.PI * 2); g.fill();
    }

    if (over) {
      g.fillStyle = "rgba(4,8,20,0.76)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.fillText(`斜坡挑战结束 · 得分 ${score}`, W / 2, H / 2 - 12);
      g.fillStyle = "#38bdf8";
      g.font = "15px sans-serif";
      g.fillText("点击或按空格重新滚球", W / 2, H / 2 + 22);
      g.textAlign = "left";
    }
    rafId = requestAnimationFrame(render);
  }

  const onKD = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if (e.key === " ") {
      if (over) resetGame();
      else if (by === 0) { bvy = 0.25; ctx.sfx.play("click"); }
    }
  };
  const onKU = (e) => { keys[e.key] = false; };
  const onDown = () => { if (ctx.isPaused?.()) return; if (over) resetGame(); else if (by === 0) { bvy = 0.25; ctx.sfx.play("click"); } };

  canvas.addEventListener("mousedown", onDown);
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
      canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKD);
      window.removeEventListener("keyup", onKU);
    }
  };
}

export const GAMES_3D = {
  doom3d: mountDoom3D,
  tunnel3d: mountTunnel3D,
  stack3d: mountStack3D,
  racer3d: mountRacer3D,
  voxel3d: mountVoxel3D
};
