// 5 Multiplayer + Offline-AI Open-Source Mini-Games
// Interface: mount(container, ctx) -> { destroy(), reset(), onNetAction(msg, from), onNetStart(seed, players, myIndex) }

// ===== 6. 贪吃蛇大作战 (Snake Arena) =====
function mountSnake(container, ctx) {
  const COLS = 28;
  const ROWS = 22;
  const SZ = 20;
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const aiToggleBtn = document.createElement("button");
  let withAi = true;
  const scoreBadge = document.createElement("span");
  topBar.append(aiToggleBtn, scoreBadge);

  const canvas = document.createElement("canvas");
  canvas.width = COLS * SZ;
  canvas.height = ROWS * SZ;
  canvas.className = "battle-canvas";
  wrap.append(topBar, canvas);
  container.innerHTML = "";
  container.appendChild(wrap);
  const g = canvas.getContext("2d");

  let p1 = null;
  let p2 = null;
  let food = { x: 14, y: 11, golden: false };
  let tickTimer = null;
  let boost = false;
  let boost2 = false;
  let tickCount = 0;
  let winnerText = "";

  function spawnFood(occupied) {
    for (let i = 0; i < 80; i++) {
      const fx = Math.floor(Math.random() * COLS);
      const fy = Math.floor(Math.random() * ROWS);
      if (!occupied.some((c) => c.x === fx && c.y === fy)) {
        food = { x: fx, y: fy, golden: Math.random() < 0.2 };
        return;
      }
    }
  }

  function makeSnake(x, y, dx, dy, color, headColor, name) {
    return {
      body: [{ x, y }, { x: x - dx, y: y - dy }, { x: x - dx * 2, y: y - dy * 2 }],
      dir: { x: dx, y: dy },
      nextDir: { x: dx, y: dy },
      alive: true,
      score: 0,
      color,
      headColor,
      name
    };
  }

  function isHost() {
    return !ctx.isMultiplayer() || ctx.getMyIndex() === 0;
  }

  function resetGame() {
    clearInterval(tickTimer);
    winnerText = "";
    boost = false;
    boost2 = false;
    const mp = ctx.isMultiplayer();
    const room = ctx.getRoom();
    const n1 = mp ? (room?.players?.[0]?.nick || "P1") : "我";
    const n2 = mp ? (room?.players?.[1]?.nick || "P2") : "AI 对手";
    p1 = makeSnake(5, 11, 1, 0, "#38bdf8", "#7dd3fc", n1);
    p2 = (mp || withAi) ? makeSnake(COLS - 6, 11, -1, 0, "#f43f5e", "#fda4af", n2) : null;
    spawnFood([...p1.body, ...(p2 ? p2.body : [])]);
    aiToggleBtn.style.display = mp ? "none" : "";
    aiToggleBtn.textContent = withAi ? "🤖 AI对手：开启" : "🤖 AI对手：关闭";
    ctx.setHint(mp ? "🔵 P1(左) vs 🔴 P2(右) · WASD/方向键转向 · Shift 加速抢金果！" : "WASD / 方向键转向 · 按住 Shift 加速冲刺（支持离线AI对战与联机双蛇抢食）");
    updateStatus();
    draw();
    if (mp && isHost()) {
      ctx.net.sendAction({ type: "snake_state", p1, p2, food, winnerText });
    }
    tickTimer = setInterval(stepTick, 115);
  }

  function updateStatus() {
    if (winnerText) {
      ctx.setStatus(winnerText);
    } else if (p2) {
      ctx.setStatus(`${p1.name} ${p1.score} 分 vs ${p2.name} ${p2.score} 分`);
    } else {
      ctx.setStatus(`当前得分：${p1.score}`);
    }
    const mySnake = (ctx.isMultiplayer() && ctx.getMyIndex() === 1 && p2) ? p2 : p1;
    scoreBadge.textContent = `我的分：${mySnake.score}`;
    ctx.onScore(mySnake.score, "snake");
    if (ctx.isMultiplayer()) {
      ctx.reportPkState?.({ score: mySnake.score, over: !!winnerText });
    }
  }

  function chooseAiDir(snake, other) {
    if (!snake.alive) return;
    const dirs = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
    const blocked = new Set();
    for (const c of snake.body) blocked.add(`${c.x},${c.y}`);
    if (other) for (const c of other.body) blocked.add(`${c.x},${c.y}`);

    const head = snake.body[0];
    let best = snake.dir;
    let bestScore = -1e9;
    for (const d of dirs) {
      if (d.x === -snake.dir.x && d.y === -snake.dir.y) continue;
      const nx = head.x + d.x, ny = head.y + d.y;
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS || blocked.has(`${nx},${ny}`)) continue;
      const dist = Math.abs(food.x - nx) + Math.abs(food.y - ny);
      const sc = -dist + Math.random() * 0.4;
      if (sc > bestScore) { bestScore = sc; best = d; }
    }
    snake.nextDir = best;
  }

  function moveSnake(s, other) {
    if (!s || !s.alive) return;
    s.dir = { ...s.nextDir };
    const nx = s.body[0].x + s.dir.x;
    const ny = s.body[0].y + s.dir.y;
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      s.alive = false;
      return;
    }
    if (s.body.some((c) => c.x === nx && c.y === ny)) {
      s.alive = false;
      return;
    }
    if (other && other.alive && other.body.some((c) => c.x === nx && c.y === ny)) {
      s.alive = false;
      return;
    }
    s.body.unshift({ x: nx, y: ny });
    if (nx === food.x && ny === food.y) {
      s.score += food.golden ? 30 : 10;
      ctx.sfx.play("score");
      spawnFood([...p1.body, ...(p2 ? p2.body : [])]);
    } else {
      s.body.pop();
    }
  }

  function stepTick() {
    if (ctx.isPaused?.()) {
      draw();
      return;
    }
    tickCount++;
    if (isHost()) {
      if (!winnerText) {
        if (!ctx.isMultiplayer() && p2 && withAi) chooseAiDir(p2, p1);
        const p1Steps = boost ? 2 : 1;
        for (let i = 0; i < p1Steps; i++) {
          if (p1.alive) moveSnake(p1, p2);
        }
        const p2Steps = (ctx.isMultiplayer() && boost2) ? 2 : 1;
        for (let i = 0; i < p2Steps; i++) {
          if (p2 && p2.alive) moveSnake(p2, p1);
        }

        if (!p1.alive || (p2 && !p2.alive)) {
          if (!p1.alive && p2 && !p2.alive) winnerText = "平局！双双撞毁";
          else if (!p1.alive) winnerText = p2 ? `🏆 ${p2.name} 获胜！` : `撞毁！得分 ${p1.score}`;
          else winnerText = `🏆 ${p1.name} 获胜！`;
          ctx.sfx.play(p1.alive ? "win" : "lose");
        }
        updateStatus();
        if (ctx.isMultiplayer()) {
          ctx.net.sendAction({ type: "snake_state", p1, p2, food, winnerText });
        }
      }
    }
    draw();
  }

  function draw() {
    g.fillStyle = "#090d16";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = "rgba(148,163,184,0.06)";
    for (let x = 1; x < COLS; x++) { g.beginPath(); g.moveTo(x * SZ, 0); g.lineTo(x * SZ, canvas.height); g.stroke(); }
    for (let y = 1; y < ROWS; y++) { g.beginPath(); g.moveTo(0, y * SZ); g.lineTo(canvas.width, y * SZ); g.stroke(); }

    // Food
    g.fillStyle = food.golden ? "#facc15" : "#4ade80";
    g.beginPath();
    g.arc(food.x * SZ + SZ / 2, food.y * SZ + SZ / 2, SZ * 0.4, 0, Math.PI * 2);
    g.fill();

    for (const s of [p1, p2]) {
      if (!s) continue;
      for (let i = s.body.length - 1; i >= 0; i--) {
        const seg = s.body[i];
        g.fillStyle = !s.alive ? "#475569" : (i === 0 ? s.headColor : s.color);
        g.fillRect(seg.x * SZ + 2, seg.y * SZ + 2, SZ - 4, SZ - 4);
      }
      if (s.body.length) {
        const head = s.body[0];
        g.fillStyle = s.headColor;
        g.font = "bold 11px sans-serif";
        g.textAlign = "center";
        g.fillText(s.name || "", head.x * SZ + SZ / 2, Math.max(12, head.y * SZ - 4));
      }
    }

    if (winnerText) {
      g.fillStyle = "rgba(5,8,15,0.74)";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = "#fff";
      g.font = "bold 24px sans-serif";
      g.textAlign = "center";
      g.fillText(winnerText, canvas.width / 2, canvas.height / 2);
    }
  }

  aiToggleBtn.onclick = () => {
    withAi = !withAi;
    resetGame();
  };

  const onKeyDown = (e) => {
    if (ctx.isPaused?.()) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    if (e.key === "Shift") {
      if (ctx.isMultiplayer() && ctx.getMyIndex() === 1) ctx.net.sendAction({ type: "snake_boost", on: true });
      else boost = true;
      return;
    }
    let nd = null;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") nd = { x: 0, y: -1 };
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") nd = { x: 0, y: 1 };
    else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") nd = { x: -1, y: 0 };
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") nd = { x: 1, y: 0 };
    if (!nd) return;

    const mySnake = (ctx.isMultiplayer() && ctx.getMyIndex() === 1 && p2) ? p2 : p1;
    if (nd.x === -mySnake.dir.x && nd.y === -mySnake.dir.y) return;
    if (ctx.isMultiplayer() && ctx.getMyIndex() === 1) {
      ctx.net.sendAction({ type: "snake_dir", dir: nd }, { reliable: true });
    } else {
      mySnake.nextDir = nd;
    }
  };
  const onKeyUp = (e) => {
    if (e.key === "Shift") {
      if (ctx.isMultiplayer() && ctx.getMyIndex() === 1) ctx.net.sendAction({ type: "snake_boost", on: false });
      else boost = false;
    }
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  resetGame();

  return {
    reset: resetGame,
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "snake_dir" && isHost() && p2) {
        if (p.dir.x !== -p2.dir.x || p.dir.y !== -p2.dir.y) p2.nextDir = p.dir;
      } else if (p.type === "snake_boost" && isHost()) {
        boost2 = !!p.on;
      } else if (p.type === "snake_state" && !isHost()) {
        p1 = p.p1;
        p2 = p.p2;
        food = p.food;
        winnerText = p.winnerText || "";
        updateStatus();
        draw();
      }
    },
    destroy() {
      clearInterval(tickTimer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    }
  };
}

// ===== 7. 五子棋对决 (Gomoku 15x15) =====
function mountGomoku(container, ctx) {
  const N = 15;
  const CELL = 34;
  const PAD = 24;
  const SIZE = PAD * 2 + (N - 1) * CELL;

  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const undoBtn = document.createElement("button");
  undoBtn.textContent = "↶ 悔棋";
  const turnEl = document.createElement("span");
  topBar.append(undoBtn, turnEl);

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.className = "battle-canvas";
  wrap.append(topBar, canvas);
  container.innerHTML = "";
  container.appendChild(wrap);
  const g = canvas.getContext("2d");

  let board = [];
  let history = [];
  let turn = 1; // 1 black, 2 white
  let winLine = null;
  let winner = 0;

  function myColor() {
    if (!ctx.isMultiplayer()) return 1;
    return ctx.getMyIndex() === 0 ? 1 : 2;
  }

  function resetGame() {
    board = Array.from({ length: N }, () => new Array(N).fill(0));
    history = [];
    turn = 1;
    winLine = null;
    winner = 0;
    undoBtn.style.display = ctx.isMultiplayer() ? "none" : "";
    ctx.setHint(ctx.isMultiplayer() ? "联机五子棋：房主执黑先手，客机执白，先连五子者胜！" : "人机五子棋：你执黑子先手，点击棋盘交叉点落子");
    updateTurnText();
    draw();
  }

  function updateTurnText() {
    if (winner) {
      const msg = winner === 1 ? "⚫ 黑棋连五获胜！" : "⚪ 白棋连五获胜！";
      turnEl.textContent = msg;
      ctx.setStatus(msg);
      return;
    }
    const mine = myColor();
    const who = turn === 1 ? "⚫ 黑棋" : "⚪ 白棋";
    turnEl.textContent = ctx.isMultiplayer()
      ? (turn === mine ? `轮到你 (${who})` : `等待对手 (${who})`)
      : (turn === 1 ? "轮到你落子 (黑)" : "AI 思考中...");
    ctx.setStatus(turnEl.textContent);
  }

  function checkFive(r, c, color) {
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (const [dr, dc] of dirs) {
      const line = [[r, c]];
      for (const sgn of [-1, 1]) {
        let nr = r + dr * sgn, nc = c + dc * sgn;
        while (nr >= 0 && nr < N && nc >= 0 && nc < N && board[nr][nc] === color) {
          line.push([nr, nc]);
          nr += dr * sgn;
          nc += dc * sgn;
        }
      }
      if (line.length >= 5) return line;
    }
    return null;
  }

  function evalCellScore(r, c, color) {
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    let total = 0;
    for (const [dr, dc] of dirs) {
      let count = 1;
      let openEnds = 0;
      for (const sgn of [-1, 1]) {
        let nr = r + dr * sgn, nc = c + dc * sgn;
        while (nr >= 0 && nr < N && nc >= 0 && nc < N && board[nr][nc] === color) {
          count++;
          nr += dr * sgn;
          nc += dc * sgn;
        }
        if (nr >= 0 && nr < N && nc >= 0 && nc < N && board[nr][nc] === 0) openEnds++;
      }
      if (count >= 5) total += 100000;
      else if (count === 4 && openEnds === 2) total += 15000;
      else if (count === 4 && openEnds === 1) total += 2500;
      else if (count === 3 && openEnds === 2) total += 1800;
      else if (count === 3 && openEnds === 1) total += 300;
      else if (count === 2 && openEnds === 2) total += 120;
      else total += count * 10;
    }
    return total;
  }

  function aiMove() {
    if (winner) return;
    let best = null;
    let bestVal = -1;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (board[r][c] !== 0) continue;
        const atk = evalCellScore(r, c, 2) * 1.08;
        const def = evalCellScore(r, c, 1);
        const centerBias = 7 - Math.abs(r - 7) + (7 - Math.abs(c - 7));
        const val = Math.max(atk, def) + (atk + def) * 0.25 + centerBias;
        if (val > bestVal) { bestVal = val; best = [r, c]; }
      }
    }
    if (best) placeStone(best[0], best[1], false);
  }

  function placeStone(r, c, emitNet = true) {
    if (winner || board[r][c] !== 0) return;
    board[r][c] = turn;
    history.push([r, c, turn]);
    ctx.sfx.play("drop");
    const line = checkFive(r, c, turn);
    if (line) {
      winLine = line;
      winner = turn;
      const iWon = !ctx.isMultiplayer() ? winner === 1 : winner === myColor();
      ctx.sfx.play(iWon ? "win" : "lose");
      if (iWon) ctx.onScore(history.length > 0 ? Math.max(100, 1000 - history.length * 10) : 500, "gomoku");
    } else {
      turn = turn === 1 ? 2 : 1;
    }
    updateTurnText();
    draw();
    if (ctx.isMultiplayer()) {
      const iWon = winner === myColor();
      ctx.reportPkState?.({ score: winner ? (iWon ? 500 : 100) : history.length * 10, over: !!winner, statusText: winner ? (iWon ? "🏆 胜" : "败") : (turn === myColor() ? "⏳ 对方思考" : "⚡ 轮到TA") });
    }
    if (emitNet && ctx.isMultiplayer()) {
      ctx.net.sendAction({ type: "gomoku_move", r, c, step: history.length }, { reliable: true });
    } else if (!ctx.isMultiplayer() && !winner && turn === 2) {
      setTimeout(aiMove, 220);
    }
  }

  function draw() {
    g.fillStyle = "#d9a76a";
    g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = "#4b3216";
    g.lineWidth = 1;
    for (let i = 0; i < N; i++) {
      g.beginPath(); g.moveTo(PAD, PAD + i * CELL); g.lineTo(SIZE - PAD, PAD + i * CELL); g.stroke();
      g.beginPath(); g.moveTo(PAD + i * CELL, PAD); g.lineTo(PAD + i * CELL, SIZE - PAD); g.stroke();
    }
    for (const [sr, sc] of [[3, 3], [3, 11], [11, 3], [11, 11], [7, 7]]) {
      g.fillStyle = "#3a250d";
      g.beginPath();
      g.arc(PAD + sc * CELL, PAD + sr * CELL, 4, 0, Math.PI * 2);
      g.fill();
    }
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = board[r][c];
        if (!v) continue;
        const x = PAD + c * CELL, y = PAD + r * CELL;
        g.beginPath();
        g.arc(x, y, CELL * 0.43, 0, Math.PI * 2);
        const grad = g.createRadialGradient(x - 4, y - 4, 2, x, y, CELL * 0.45);
        if (v === 1) { grad.addColorStop(0, "#475569"); grad.addColorStop(1, "#090d16"); }
        else { grad.addColorStop(0, "#ffffff"); grad.addColorStop(1, "#cbd5e1"); }
        g.fillStyle = grad;
        g.fill();
        g.strokeStyle = v === 1 ? "#020617" : "#94a3b8";
        g.stroke();
      }
    }
    if (history.length) {
      const [lr, lc] = history[history.length - 1];
      g.fillStyle = "#ef4444";
      g.fillRect(PAD + lc * CELL - 3, PAD + lr * CELL - 3, 6, 6);
    }
    if (winLine) {
      g.strokeStyle = "#22c55e";
      g.lineWidth = 3;
      for (const [wr, wc] of winLine) {
        g.strokeRect(PAD + wc * CELL - 15, PAD + wr * CELL - 15, 30, 30);
      }
    }
  }

  canvas.onclick = (e) => {
    if (ctx.isPaused?.()) return;
    if (winner) {
      if (!ctx.isMultiplayer()) resetGame();
      return;
    }
    if (ctx.isMultiplayer() && turn !== myColor()) return;
    if (!ctx.isMultiplayer() && turn !== 1) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * SIZE;
    const y = ((e.clientY - rect.top) / rect.height) * SIZE;
    const c = Math.round((x - PAD) / CELL);
    const r = Math.round((y - PAD) / CELL);
    if (r >= 0 && r < N && c >= 0 && c < N) placeStone(r, c, true);
  };

  undoBtn.onclick = () => {
    if (ctx.isMultiplayer() || history.length < 2 || winner) return;
    for (let i = 0; i < 2; i++) {
      const [r, c] = history.pop();
      board[r][c] = 0;
    }
    turn = 1;
    updateTurnText();
    draw();
  };

  resetGame();

  return {
    reset: resetGame,
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "gomoku_move") {
        if (p.step !== undefined && p.step !== history.length + 1) return;
        placeStone(p.r, p.c, false);
      }
    },
    destroy() {
      canvas.onclick = null;
    }
  };
}

// ===== 8. 霓虹光速弹球 (Neon Pong) =====
function mountPong(container, ctx) {
  const W = 620;
  const H = 400;
  const wrap = document.createElement("div");
  wrap.className = "game-inner-col";
  const topBar = document.createElement("div");
  topBar.className = "game-subbar";
  const diffSel = document.createElement("select");
  diffSel.innerHTML = `<option value="0.065">AI：新手</option><option value="0.11" selected>AI：高手</option><option value="0.17">AI：地狱</option>`;
  const winRuleEl = document.createElement("span");
  winRuleEl.textContent = "先得 7 分获胜";
  topBar.append(diffSel, winRuleEl);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  wrap.append(topBar, canvas);
  container.innerHTML = "";
  container.appendChild(wrap);
  const g = canvas.getContext("2d");

  let p1Y = H / 2 - 42;
  let p2Y = H / 2 - 42;
  const PH = 84;
  let ball = { x: W / 2, y: H / 2, vx: 5, vy: 3 };
  let s1 = 0, s2 = 0;
  let winner = "";
  let rafId = 0;
  let keys = { up: false, down: false };
  let lastStateSentAt = 0;
  let lastPaddleSentAt = 0;
  let lastSentPaddleY = -999;

  function isHost() {
    return !ctx.isMultiplayer() || ctx.getMyIndex() === 0;
  }

  function resetBall(dir = 1) {
    ball = {
      x: W / 2,
      y: H / 2,
      vx: dir * 5.2,
      vy: (Math.random() - 0.5) * 5.6
    };
  }

  function resetGame() {
    p1Y = H / 2 - PH / 2;
    p2Y = H / 2 - PH / 2;
    s1 = 0;
    s2 = 0;
    winner = "";
    lastStateSentAt = 0;
    lastPaddleSentAt = 0;
    lastSentPaddleY = -999;
    resetBall(Math.random() < 0.5 ? 1 : -1);
    diffSel.style.display = ctx.isMultiplayer() ? "none" : "";
    const myIdx = ctx.isMultiplayer() ? ctx.getMyIndex() : 0;
    ctx.setHint(ctx.isMultiplayer()
      ? `你是${myIdx === 0 ? "左侧🔵蓝拍" : "右侧🔴红拍"} · 移动鼠标 / ↑↓ / W S 拦截光速弹球！7分制决胜`
      : "移动鼠标 / ↑↓ / W S 操控光速球拍！7分制决胜（房间自动开启低延迟传输）");
    ctx.setStatus("0 : 0");
    if (ctx.isMultiplayer() && isHost()) {
      ctx.net.sendAction({ type: "pong_state", p1Y: Math.round(p1Y), ball, s1, s2, winner });
    }
  }

  function step() {
    if (ctx.isPaused?.()) return;
    const now = performance.now();
    const myIdx = ctx.isMultiplayer() ? ctx.getMyIndex() : 0;
    const spd = 6.5;
    if (keys.up) {
      if (myIdx === 0) p1Y = Math.max(8, p1Y - spd);
      else p2Y = Math.max(8, p2Y - spd);
    }
    if (keys.down) {
      if (myIdx === 0) p1Y = Math.min(H - PH - 8, p1Y + spd);
      else p2Y = Math.min(H - PH - 8, p2Y + spd);
    }
    if (ctx.isMultiplayer() && myIdx === 1) {
      if (Math.abs(p2Y - lastSentPaddleY) >= 2 && now - lastPaddleSentAt >= 45) {
        lastPaddleSentAt = now;
        lastSentPaddleY = p2Y;
        ctx.net.sendAction({ type: "pong_paddle", y: Math.round(p2Y) });
      }
    }

    if (!isHost() && !winner) {
      // Smooth local ball prediction between host snapshots
      ball.x += ball.vx;
      ball.y += ball.vy;
      if (ball.y - 8 < 0) { ball.y = 8; ball.vy = Math.abs(ball.vy); }
      if (ball.y + 8 > H) { ball.y = H - 8; ball.vy = -Math.abs(ball.vy); }
      return;
    }

    if (isHost() && !winner) {
      if (!ctx.isMultiplayer()) {
        const react = parseFloat(diffSel.value || "0.11");
        const target = ball.y - PH / 2;
        p2Y += (target - p2Y) * react;
        p2Y = Math.max(8, Math.min(H - PH - 8, p2Y));
      }

      let scoreChanged = false;
      ball.x += ball.vx;
      ball.y += ball.vy;
      if (ball.y - 8 < 0) { ball.y = 8; ball.vy = Math.abs(ball.vy); ctx.sfx.play("click"); }
      if (ball.y + 8 > H) { ball.y = H - 8; ball.vy = -Math.abs(ball.vy); ctx.sfx.play("click"); }

      if (ball.x - 8 < 28 && ball.y > p1Y && ball.y < p1Y + PH && ball.vx < 0) {
        const hitPos = (ball.y - (p1Y + PH / 2)) / (PH / 2);
        ball.vx = Math.min(11, Math.abs(ball.vx) * 1.07);
        ball.vy = hitPos * 6.5;
        ctx.sfx.play("hit");
        scoreChanged = true;
      }
      if (ball.x + 8 > W - 28 && ball.y > p2Y && ball.y < p2Y + PH && ball.vx > 0) {
        const hitPos = (ball.y - (p2Y + PH / 2)) / (PH / 2);
        ball.vx = -Math.min(11, Math.abs(ball.vx) * 1.07);
        ball.vy = hitPos * 6.5;
        ctx.sfx.play("hit");
        scoreChanged = true;
      }

      if (ball.x < 0) {
        s2++;
        scoreChanged = true;
        ctx.sfx.play("score");
        if (s2 >= 7) { winner = ctx.isMultiplayer() ? "右侧玩家获胜！" : "AI 获胜，再战一局！"; }
        else resetBall(1);
      } else if (ball.x > W) {
        s1++;
        scoreChanged = true;
        ctx.sfx.play("score");
        ctx.onScore(s1 * 100, "pong");
        if (s1 >= 7) { winner = ctx.isMultiplayer() ? "左侧玩家获胜！" : "🏆 你击败了 AI！"; ctx.sfx.play("win"); }
        else resetBall(-1);
      }

      ctx.setStatus(winner || `左 ${s1} : ${s2} 右`);
      if (ctx.isMultiplayer() && scoreChanged) {
        ctx.reportPkState?.({ score: s1 * 100, over: !!winner }, !!winner);
      }
      if (ctx.isMultiplayer() && (scoreChanged || now - lastStateSentAt >= 50)) {
        lastStateSentAt = now;
        ctx.net.sendAction({
          type: "pong_state",
          p1Y: Math.round(p1Y),
          ball: { x: Math.round(ball.x * 10) / 10, y: Math.round(ball.y * 10) / 10, vx: Math.round(ball.vx * 100) / 100, vy: Math.round(ball.vy * 100) / 100 },
          s1,
          s2,
          winner
        });
      }
    }
  }

  function render() {
    step();
    g.fillStyle = "#060913";
    g.fillRect(0, 0, W, H);
    g.setLineDash([8, 8]);
    g.strokeStyle = "rgba(148,163,184,0.22)";
    g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
    g.setLineDash([]);

    g.fillStyle = "#38bdf8";
    g.fillRect(16, p1Y, 12, PH);
    g.fillStyle = "#f43f5e";
    g.fillRect(W - 28, p2Y, 12, PH);

    if (ctx.isMultiplayer()) {
      const myIdx = ctx.getMyIndex();
      g.font = "bold 11px sans-serif";
      g.textAlign = "left";
      g.fillStyle = "#7dd3fc";
      g.fillText(myIdx === 0 ? "我方 P1" : "对手 P1", 12, 20);
      g.textAlign = "right";
      g.fillStyle = "#fda4af";
      g.fillText(myIdx === 1 ? "我方 P2" : "对手 P2", W - 12, 20);
    }

    g.fillStyle = "#facc15";
    g.beginPath();
    g.arc(ball.x, ball.y, 8, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = "rgba(255,255,255,0.85)";
    g.font = "bold 36px monospace";
    g.textAlign = "center";
    g.fillText(String(s1), W * 0.25, 48);
    g.fillText(String(s2), W * 0.75, 48);

    if (winner) {
      g.fillStyle = "rgba(5,8,15,0.72)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 26px sans-serif";
      g.fillText(winner, W / 2, H / 2);
    }
    rafId = requestAnimationFrame(render);
  }

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const y = (((e.touches ? e.touches[0].clientY : e.clientY) - rect.top) / rect.height) * H - PH / 2;
    const clamped = Math.max(8, Math.min(H - PH - 8, y));
    if (ctx.isMultiplayer() && ctx.getMyIndex() === 1) p2Y = clamped;
    else p1Y = clamped;
  };
  const onKeyD = (e) => {
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { e.preventDefault(); keys.up = true; }
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { e.preventDefault(); keys.down = true; }
  };
  const onKeyU = (e) => {
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.up = false;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = false;
  };

  canvas.addEventListener("mousemove", onMove);
  canvas.addEventListener("touchmove", onMove, { passive: true });
  window.addEventListener("keydown", onKeyD);
  window.addEventListener("keyup", onKeyU);
  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "pong_paddle" && isHost()) p2Y = p.y;
      else if (p.type === "pong_state" && !isHost()) {
        p1Y = p.p1Y;
        ball = p.ball;
        s1 = p.s1;
        s2 = p.s2;
        winner = p.winner || "";
        ctx.setStatus(winner || `左 ${s1} : ${s2} 右`);
        ctx.reportPkState?.({ score: s2 * 100, over: !!winner });
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("touchmove", onMove);
      window.removeEventListener("keydown", onKeyD);
      window.removeEventListener("keyup", onKeyU);
    }
  };
}

// ===== 9. 超级四子棋 (Connect Four) =====
function mountConnect4(container, ctx) {
  const ROWS = 6;
  const COLS = 7;
  const boardEl = document.createElement("div");
  boardEl.className = "c4-board";
  container.innerHTML = "";
  container.appendChild(boardEl);

  let grid = [];
  let turn = 1; // 1 red, 2 yellow
  let winner = 0;
  let winCells = new Set();

  function myColor() {
    if (!ctx.isMultiplayer()) return 1;
    return ctx.getMyIndex() === 0 ? 1 : 2;
  }

  function resetGame() {
    grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
    turn = 1;
    winner = 0;
    winCells = new Set();
    ctx.setHint("点击任意一列投放棋子，率先横/竖/斜连成 4 枚者胜！");
    render();
    updateStatus();
  }

  function updateStatus() {
    if (winner === 3) ctx.setStatus("平局！棋盘已满");
    else if (winner) ctx.setStatus(winner === 1 ? "🔴 红方四连获胜！" : "🟡 黄方四连获胜！");
    else if (ctx.isMultiplayer()) ctx.setStatus(turn === myColor() ? "轮到你投放" : "等待对手投放...");
    else ctx.setStatus(turn === 1 ? "轮到你 (🔴 红子)" : "AI 思考中...");
  }

  function findRow(gRef, col) {
    for (let r = ROWS - 1; r >= 0; r--) if (gRef[r][col] === 0) return r;
    return -1;
  }

  function checkWinner(gRef) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = gRef[r][c];
        if (!p) continue;
        for (const [dr, dc] of dirs) {
          const cells = [[r, c]];
          for (let k = 1; k < 4; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && gRef[nr][nc] === p) cells.push([nr, nc]);
            else break;
          }
          if (cells.length === 4) return { winner: p, cells };
        }
      }
    }
    if (gRef[0].every((v) => v !== 0)) return { winner: 3, cells: [] };
    return null;
  }

  function scoreWindow(win) {
    const p2 = win.filter((x) => x === 2).length;
    const p1 = win.filter((x) => x === 1).length;
    const z = win.filter((x) => x === 0).length;
    let s = 0;
    if (p2 === 4) s += 10000;
    else if (p2 === 3 && z === 1) s += 30;
    else if (p2 === 2 && z === 2) s += 5;
    if (p1 === 3 && z === 1) s -= 60;
    return s;
  }

  function evalHeuristic(gRef) {
    let s = 0;
    for (let r = 0; r < ROWS; r++) if (gRef[r][3] === 2) s += 4;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c <= COLS - 4; c++) s += scoreWindow([gRef[r][c], gRef[r][c + 1], gRef[r][c + 2], gRef[r][c + 3]]);
    for (let c = 0; c < COLS; c++) for (let r = 0; r <= ROWS - 4; r++) s += scoreWindow([gRef[r][c], gRef[r + 1][c], gRef[r + 2][c], gRef[r + 3][c]]);
    for (let r = 0; r <= ROWS - 4; r++) {
      for (let c = 0; c <= COLS - 4; c++) {
        s += scoreWindow([gRef[r][c], gRef[r + 1][c + 1], gRef[r + 2][c + 2], gRef[r + 3][c + 3]]);
        s += scoreWindow([gRef[r + 3][c], gRef[r + 2][c + 1], gRef[r + 1][c + 2], gRef[r][c + 3]]);
      }
    }
    return s;
  }

  function minimax(gRef, depth, alpha, beta, maxing) {
    const res = checkWinner(gRef);
    if (res) {
      if (res.winner === 2) return [null, 100000 + depth];
      if (res.winner === 1) return [null, -100000 - depth];
      return [null, 0];
    }
    if (depth === 0) return [null, evalHeuristic(gRef)];
    const validCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => findRow(gRef, c) >= 0);
    let bestCol = validCols[0];
    let bestVal = maxing ? -1e9 : 1e9;
    for (const c of validCols) {
      const r = findRow(gRef, c);
      gRef[r][c] = maxing ? 2 : 1;
      const [, sc] = minimax(gRef, depth - 1, alpha, beta, !maxing);
      gRef[r][c] = 0;
      if (maxing) {
        if (sc > bestVal) { bestVal = sc; bestCol = c; }
        alpha = Math.max(alpha, bestVal);
      } else {
        if (sc < bestVal) { bestVal = sc; bestCol = c; }
        beta = Math.min(beta, bestVal);
      }
      if (alpha >= beta) break;
    }
    return [bestCol, bestVal];
  }

  function dropInCol(col, emitNet = true) {
    if (winner) return;
    const r = findRow(grid, col);
    if (r < 0) return;
    grid[r][col] = turn;
    ctx.sfx.play("drop");
    const res = checkWinner(grid);
    if (res) {
      winner = res.winner;
      winCells = new Set(res.cells.map(([rr, cc]) => `${rr},${cc}`));
      const iWon = !ctx.isMultiplayer() ? winner === 1 : winner === myColor();
      ctx.sfx.play(winner === 3 ? "click" : (iWon ? "win" : "lose"));
      if (iWon) ctx.onScore(500, "connect4");
    } else {
      turn = turn === 1 ? 2 : 1;
    }
    render();
    updateStatus();
    if (ctx.isMultiplayer()) {
      const iWon = winner === myColor();
      ctx.reportPkState?.({ score: winner ? (iWon ? 500 : 100) : 50, over: !!winner, statusText: winner ? (iWon ? "🏆 胜" : "败") : (turn === myColor() ? "⏳ 对方思考" : "⚡ 轮到TA") });
    }
    if (emitNet && ctx.isMultiplayer()) ctx.net.sendAction({ type: "c4_drop", col }, { reliable: true });
    else if (!ctx.isMultiplayer() && !winner && turn === 2) {
      setTimeout(() => {
        const [bestCol] = minimax(grid.map((row) => [...row]), 4, -1e9, 1e9, true);
        if (bestCol !== null) dropInCol(bestCol, false);
      }, 220);
    }
  }

  function render() {
    boardEl.innerHTML = "";
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const v = grid[r][c];
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "c4-cell" + (v === 1 ? " p1" : v === 2 ? " p2" : "") + (winCells.has(`${r},${c}`) ? " win" : "");
        cell.onclick = () => {
          if (ctx.isPaused?.()) return;
          if (ctx.isMultiplayer() && turn !== myColor()) return;
          if (!ctx.isMultiplayer() && turn !== 1) return;
          dropInCol(c, true);
        };
        boardEl.appendChild(cell);
      }
    }
  }

  resetGame();

  return {
    reset: resetGame,
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      if (msg.payload?.type === "c4_drop") dropInCol(msg.payload.col, false);
    },
    destroy() {}
  };
}

// ===== 10. 极速反应抢点 (Reflex Duel) =====
function mountReflex(container, ctx) {
  const W = 580;
  const H = 400;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "battle-canvas";
  container.innerHTML = "";
  container.appendChild(canvas);
  const g = canvas.getContext("2d");

  let round = 0;
  const MAX_ROUNDS = 10;
  let score = 0;
  let oppScore = 0;
  let target = null; // { id, x, y, r, kind, bornAt }
  let reactionTimes = [];
  let roundTimer = null;
  let rafId = 0;
  let done = false;
  let hitBanner = null; // { text, color, x, y, until }

  function isHost() {
    return !ctx.isMultiplayer() || ctx.getMyIndex() === 0;
  }

  function spawnNextTarget() {
    if (ctx.isPaused?.()) {
      clearTimeout(roundTimer);
      roundTimer = setTimeout(spawnNextTarget, 180);
      return;
    }
    if (done || round >= MAX_ROUNDS) {
      done = true;
      const avg = reactionTimes.length ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length) : 0;
      ctx.sfx.play("win");
      ctx.onScore(score, "reflex");
      ctx.reportPkState?.({ score, over: true }, true);
      ctx.setStatus(ctx.isMultiplayer() ? `对决结束 · 我 ${score} : ${oppScore} 对手` : `10 轮完成 · ${score} 分（均速 ${avg}ms）`);
      if (ctx.isMultiplayer() && isHost()) ctx.net.sendAction({ type: "reflex_end", score, oppScore }, { reliable: true });
      return;
    }
    round++;
    const roll = Math.random();
    const kind = roll < 0.2 ? "gold" : (roll < 0.35 ? "trap" : "normal");
    const r = kind === "gold" ? 22 : 28;
    const t = {
      id: round,
      x: 50 + Math.random() * (W - 100),
      y: 70 + Math.random() * (H - 120),
      r,
      kind,
      bornAt: performance.now()
    };
    target = t;
    if (ctx.isMultiplayer() && isHost()) {
      ctx.net.sendAction({ type: "reflex_target", round, target: { ...t, bornAt: undefined } }, { reliable: true });
    }
    if (kind === "trap") {
      clearTimeout(roundTimer);
      roundTimer = setTimeout(() => {
        if (target && target.id === t.id && isHost()) {
          target = null;
          setTimeout(spawnNextTarget, 320);
        }
      }, 1150);
    }
  }

  function resetGame() {
    clearTimeout(roundTimer);
    round = 0;
    score = 0;
    oppScore = 0;
    target = null;
    hitBanner = null;
    reactionTimes = [];
    done = false;
    ctx.setHint("抢点青靶(+100) 与金靶(+200)，千万别点红色陷阱(-80)！联机同屏比谁手快！");
    ctx.setStatus("准备抢点...");
    if (isHost()) roundTimer = setTimeout(spawnNextTarget, 450);
  }

  function render() {
    g.fillStyle = "#080c17";
    g.fillRect(0, 0, W, H);

    g.fillStyle = "#94a3b8";
    g.font = "bold 14px sans-serif";
    g.textAlign = "left";
    g.fillText(`第 ${round}/${MAX_ROUNDS} 靶 · 得分 ${score}`, 18, 28);
    if (ctx.isMultiplayer()) {
      g.textAlign = "right";
      g.fillStyle = "#fb7185";
      g.fillText(`对手 ${oppScore}`, W - 18, 28);
    }

    if (target && !done && !ctx.isPaused?.()) {
      const color = target.kind === "gold" ? "#facc15" : (target.kind === "trap" ? "#ef4444" : "#22d3ee");
      g.beginPath();
      g.arc(target.x, target.y, target.r + 6, 0, Math.PI * 2);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.stroke();

      g.beginPath();
      g.arc(target.x, target.y, target.r, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();

      g.fillStyle = "#090d16";
      g.font = "bold 13px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(target.kind === "trap" ? "✖" : (target.kind === "gold" ? "+200" : "+100"), target.x, target.y);
      g.textBaseline = "alphabetic";
    } else if (!done) {
      const pulse = 0.55 + 0.35 * Math.sin(performance.now() * 0.008);
      g.fillStyle = `rgba(125, 211, 252, ${pulse})`;
      g.font = "bold 16px sans-serif";
      g.textAlign = "center";
      g.fillText(ctx.isPaused?.() ? "⏳ 等待开局倒计时..." : "🎯 靶心即将出现，手指准备好！", W / 2, H / 2);
    }

    if (hitBanner && performance.now() < hitBanner.until) {
      g.fillStyle = hitBanner.color;
      g.font = "bold 16px sans-serif";
      g.textAlign = "center";
      g.fillText(hitBanner.text, hitBanner.x, hitBanner.y);
    }

    if (done) {
      g.fillStyle = "rgba(5,8,15,0.74)";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      const avg = reactionTimes.length ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length) : 0;
      g.fillText(`反应挑战完成！总分 ${score}`, W / 2, H / 2 - 14);
      g.fillStyle = "#38bdf8";
      g.font = "15px sans-serif";
      g.fillText(avg ? `平均反应速度 ${avg} ms` : "点击重新开始再战", W / 2, H / 2 + 20);
    }
    rafId = requestAnimationFrame(render);
  }

  canvas.onmousedown = (e) => {
    if (ctx.isPaused?.() || done || !target) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    const d = Math.hypot(mx - target.x, my - target.y);
    if (d <= target.r + 6) {
      const ms = Math.round(performance.now() - target.bornAt);
      const pts = target.kind === "trap" ? -80 : (target.kind === "gold" ? 200 : 100);
      if (pts > 0) reactionTimes.push(ms);
      score = Math.max(0, score + pts);
      ctx.sfx.play(pts > 0 ? "score" : "alarm");
      hitBanner = { text: pts > 0 ? `⚡ 你抢先 +${pts} (${ms}ms)` : `💥 误触陷阱 ${pts}`, color: pts > 0 ? "#4ade80" : "#f87171", x: target.x, y: target.y, until: performance.now() + 680 };
      const hitId = target.id;
      target = null;
      ctx.setStatus(`命中 (${ms}ms) · 得分 ${score}`);
      ctx.onScore(score, "reflex");
      ctx.reportPkState?.({ score, over: false }, true);
      if (ctx.isMultiplayer()) {
        ctx.net.sendAction({ type: "reflex_hit", hitId, pts, newScore: score }, { reliable: true });
      }
      if (isHost()) {
        clearTimeout(roundTimer);
        roundTimer = setTimeout(spawnNextTarget, 340);
      }
    }
  };

  resetGame();
  rafId = requestAnimationFrame(render);

  return {
    reset: resetGame,
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "reflex_target" && !isHost()) {
        round = p.round;
        target = { ...p.target, bornAt: performance.now() };
      } else if (p.type === "reflex_hit") {
        oppScore = p.newScore;
        if (target && target.id === p.hitId) {
          hitBanner = { text: "💨 对手抢先命中!", color: "#fda4af", x: target.x, y: target.y, until: performance.now() + 680 };
          target = null;
        }
        ctx.setStatus(`我 ${score} : ${oppScore} 对手`);
        if (isHost() && !done) {
          clearTimeout(roundTimer);
          roundTimer = setTimeout(spawnNextTarget, 340);
        }
      } else if (p.type === "reflex_end" && !isHost()) {
        done = true;
        ctx.reportPkState?.({ score, over: true }, true);
      }
    },
    destroy() {
      clearTimeout(roundTimer);
      cancelAnimationFrame(rafId);
      canvas.onmousedown = null;
    }
  };
}

export const MP_GAMES = {
  snake: mountSnake,
  gomoku: mountGomoku,
  pong: mountPong,
  connect4: mountConnect4,
  reflex: mountReflex
};
