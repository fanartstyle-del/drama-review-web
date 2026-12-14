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

// ===== 10. 极速反应抢点 (Reflex Duel v12.2) =====
const REFLEX_MODES = {
  10: { sec: 10, maxTargets: 50, label: "10s · 50靶" },
  30: { sec: 30, maxTargets: 100, label: "30s · 100靶" },
  60: { sec: 60, maxTargets: 200, label: "60s · 200靶" }
};
const REFLEX_MODE_KEY = "drama_battle_reflex_mode_v1";

function mountReflex(container, ctx) {
  const W = 640;
  const H = 440;
  const MAX_ACTIVE = 3;
  const TARGET_R = 26;
  const PTS_PER_HIT = 100;
  const MIN_DIST = 64;

  let selectedSec = 10;
  try {
    const saved = Number(localStorage.getItem(REFLEX_MODE_KEY));
    if (REFLEX_MODES[saved]) selectedSec = saved;
  } catch {}

  container.innerHTML = `
    <div class="reflex-wrap">
      <div class="reflex-topbar">
        <div class="reflex-modes" role="group" aria-label="挑战时长模式">
          ${[10, 30, 60].map((s) => `<button type="button" class="reflex-mode-btn${s === selectedSec ? " is-active" : ""}" data-reflex-sec="${s}">${REFLEX_MODES[s].label}</button>`).join("")}
        </div>
        <div class="reflex-hud">
          <span class="reflex-hud-chip" id="reflex-hud-time">⏱ ${selectedSec.toFixed(1)}s</span>
          <span class="reflex-hud-chip" id="reflex-hud-count">🎯 0/${REFLEX_MODES[selectedSec].maxTargets}</span>
          <span class="reflex-hud-chip is-score" id="reflex-hud-score">⭐ 0</span>
          <span class="reflex-hud-chip" id="reflex-hud-acc">🎯 100%</span>
        </div>
      </div>
      <canvas width="${W}" height="${H}" class="battle-canvas reflex-canvas"></canvas>
    </div>
  `;

  const modeBtns = Array.from(container.querySelectorAll("[data-reflex-sec]"));
  const hudTime = container.querySelector("#reflex-hud-time");
  const hudCount = container.querySelector("#reflex-hud-count");
  const hudScore = container.querySelector("#reflex-hud-score");
  const hudAcc = container.querySelector("#reflex-hud-acc");
  const canvas = container.querySelector(".reflex-canvas");
  const g = canvas.getContext("2d");

  let spawned = 0;
  let totalHits = 0;
  let myHits = 0;
  let oppHits = 0;
  let misses = 0;
  let score = 0;
  let oppScore = 0;
  let combo = 0;
  let maxCombo = 0;
  let targets = []; // { id, x, y, r, bornAt }
  let reactionTimes = [];
  let particles = []; // { x, y, vx, vy, r, color, life, maxLife }
  let rings = []; // { x, y, r, maxR, color, life, maxLife }
  let floatTexts = []; // { text, x, y, color, life, maxLife }
  let started = false;
  let startAt = 0;
  let remainingMs = REFLEX_MODES[selectedSec].sec * 1000;
  let done = false;
  let endReason = "";
  let rafId = 0;
  let lastHud = { time: "", count: "", score: "", acc: "" };

  function getCfg() {
    return REFLEX_MODES[selectedSec] || REFLEX_MODES[10];
  }

  function isHost() {
    return !ctx.isMultiplayer() || ctx.getMyIndex() === 0;
  }

  function updateModeButtons() {
    modeBtns.forEach((btn) => {
      const s = Number(btn.dataset.reflexSec);
      btn.classList.toggle("is-active", s === selectedSec);
    });
  }

  function setHudChip(el, key, text) {
    if (!el || lastHud[key] === text) return;
    lastHud[key] = text;
    el.textContent = text;
  }

  function updateHud(now) {
    const cfg = getCfg();
    const secLeft = Math.max(0, remainingMs / 1000);
    setHudChip(hudTime, "time", `⏱ ${secLeft.toFixed(1)}s`);
    if (hudTime) {
      hudTime.classList.toggle("is-warn", started && !done && secLeft <= 3 && secLeft > 1.5);
      hudTime.classList.toggle("is-danger", started && !done && secLeft <= 1.5);
    }
    setHudChip(hudCount, "count", `🎯 ${totalHits}/${cfg.maxTargets}`);
    const scoreLabel = ctx.isMultiplayer() ? `我 ${score} : ${oppScore}` : `⭐ ${score}`;
    setHudChip(hudScore, "score", scoreLabel);
    const totalClicks = myHits + misses;
    const acc = totalClicks ? Math.round((myHits / totalClicks) * 100) : 100;
    const avgMs = reactionTimes.length ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length) : 0;
    setHudChip(hudAcc, "acc", avgMs ? `${acc}% · ${avgMs}ms` : `🎯 ${acc}%`);
    void now;
  }

  function pickTargetPos() {
    const minX = 46;
    const maxX = W - 46;
    const minY = 52;
    const maxY = H - 46;
    let best = { x: minX + Math.random() * (maxX - minX), y: minY + Math.random() * (maxY - minY), dist: -1 };
    for (let attempt = 0; attempt < 28; attempt++) {
      const x = minX + Math.random() * (maxX - minX);
      const y = minY + Math.random() * (maxY - minY);
      let nearest = Infinity;
      for (let i = 0; i < targets.length; i++) {
        const d = Math.hypot(x - targets[i].x, y - targets[i].y);
        if (d < nearest) nearest = d;
      }
      if (nearest >= MIN_DIST) return { x, y };
      if (nearest > best.dist) best = { x, y, dist: nearest };
    }
    return { x: best.x, y: best.y };
  }

  function syncToPeer() {
    if (!ctx.isMultiplayer() || !isHost()) return;
    ctx.net.sendAction({
      type: "reflex_sync",
      sec: selectedSec,
      spawned,
      totalHits,
      remainingMs: Math.round(remainingMs),
      started,
      targets: targets.map((t) => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y), r: t.r }))
    }, { reliable: true });
  }

  function fillTargets() {
    if (!isHost() || done) return;
    const cfg = getCfg();
    let changed = false;
    while (targets.length < MAX_ACTIVE && spawned < cfg.maxTargets) {
      spawned += 1;
      const pos = pickTargetPos();
      targets.push({
        id: spawned,
        x: pos.x,
        y: pos.y,
        r: TARGET_R,
        bornAt: performance.now()
      });
      changed = true;
    }
    if (changed) syncToPeer();
  }

  function spawnFx(x, y, hit, label) {
    const color = hit ? "#22d3ee" : "#fb7185";
    rings.push({ x, y, r: hit ? TARGET_R * 0.7 : 8, maxR: hit ? TARGET_R * 2.1 : 34, color, life: 0, maxLife: 240 });
    const count = hit ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = (hit ? 1.8 : 1.0) + Math.random() * (hit ? 2.8 : 1.3);
      particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: hit ? 3 + Math.random() * 2 : 2,
        color: i % 3 === 0 ? "#fde047" : color,
        life: 0,
        maxLife: hit ? 280 + Math.random() * 120 : 200
      });
    }
    if (label) {
      floatTexts.push({ text: label, x, y: y - 10, color: hit ? "#4ade80" : "#fda4af", life: 0, maxLife: 560 });
    }
  }

  function finishGame(reason) {
    if (done) return;
    done = true;
    endReason = reason;
    targets = [];
    const cfg = getCfg();
    const avg = reactionTimes.length ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length) : 0;
    const elapsedSec = Math.max(0.1, started ? (cfg.sec - Math.max(0, remainingMs) / 1000) : cfg.sec);
    const tps = (myHits / elapsedSec).toFixed(2);
    ctx.sfx.play("win");
    ctx.onScore(score, "reflex");
    ctx.reportPkState?.({ score, over: true }, true);
    if (ctx.isMultiplayer() && isHost()) {
      ctx.net.sendAction({ type: "reflex_end", reason, totalHits, remainingMs: Math.round(remainingMs) }, { reliable: true });
    }
    if (ctx.isMultiplayer()) {
      ctx.setStatus(`对决结束 · 我 ${score} : ${oppScore} 对手（共击中 ${totalHits}/${cfg.maxTargets} 靶）`);
    } else {
      const title = reason === "cleared" ? `${cfg.sec}s 满靶通关!` : `${cfg.sec}s 时间到`;
      ctx.setStatus(`${title} · ${score} 分 (${myHits}/${cfg.maxTargets} 靶 · ${tps} 靶/秒${avg ? ` · 均速 ${avg}ms` : ""})`);
    }
  }

  function resetGame(nextSec) {
    if (nextSec && REFLEX_MODES[nextSec]) {
      selectedSec = nextSec;
      try { localStorage.setItem(REFLEX_MODE_KEY, String(selectedSec)); } catch {}
    }
    const cfg = getCfg();
    updateModeButtons();
    spawned = 0;
    totalHits = 0;
    myHits = 0;
    oppHits = 0;
    misses = 0;
    score = 0;
    oppScore = 0;
    combo = 0;
    maxCombo = 0;
    targets = [];
    reactionTimes = [];
    particles = [];
    rings = [];
    floatTexts = [];
    started = false;
    startAt = 0;
    remainingMs = cfg.sec * 1000;
    done = false;
    endReason = "";
    ctx.setHint(`当前 ${cfg.sec}s 模式（靶子上限 ${cfg.maxTargets} 个，每击中 1 个 +100 分）；单人点击首靶立即计时！`);
    ctx.setStatus(`准备就绪 · ${cfg.sec}s / ${cfg.maxTargets} 靶 · 点击首靶开始计时`);
    if (isHost()) fillTargets();
    updateHud(performance.now());
  }

  modeBtns.forEach((btn) => {
    btn.onclick = () => {
      const s = Number(btn.dataset.reflexSec);
      if (!REFLEX_MODES[s]) return;
      if (ctx.isMultiplayer() && !isHost()) {
        ctx.setStatus("联机模式下由房主切换挑战时长");
        return;
      }
      resetGame(s);
      if (ctx.isMultiplayer() && isHost()) {
        ctx.net.sendAction({ type: "reflex_mode", sec: s }, { reliable: true });
      }
    };
  });

  function render(now) {
    const cfg = getCfg();
    if (!done && !ctx.isPaused?.()) {
      if (ctx.isMultiplayer() && isHost() && !started && targets.length > 0) {
        started = true;
        startAt = now;
        syncToPeer();
      }
      if (started) {
        remainingMs = Math.max(0, cfg.sec * 1000 - (now - startAt));
        if (remainingMs <= 0 && isHost()) {
          finishGame("timeout");
        }
      }
    }

    // Background grid
    g.fillStyle = "#070b15";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(56, 189, 248, 0.06)";
    g.lineWidth = 1;
    for (let gx = 40; gx < W; gx += 40) {
      g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, H); g.stroke();
    }
    for (let gy = 40; gy < H; gy += 40) {
      g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke();
    }

    // Progress & remaining bars
    const timePct = Math.max(0, Math.min(1, remainingMs / (cfg.sec * 1000)));
    g.fillStyle = "rgba(148, 163, 184, 0.14)";
    g.fillRect(16, 12, W - 32, 6);
    g.fillStyle = timePct > 0.3 ? "#22d3ee" : (timePct > 0.15 ? "#facc15" : "#ef4444");
    g.fillRect(16, 12, (W - 32) * timePct, 6);

    // Subtle canvas watermark HUD
    g.fillStyle = "rgba(148, 163, 184, 0.72)";
    g.font = "600 12px sans-serif";
    g.textAlign = "left";
    g.fillText(started ? (combo >= 3 ? `🔥 连击 x${combo}` : `已生成 ${spawned}/${cfg.maxTargets}`) : "🎯 点击任意靶心开始计时", 18, 34);
    g.textAlign = "right";
    g.fillText(`最高可拿 ${cfg.maxTargets * PTS_PER_HIT} 分`, W - 18, 34);

    // Expanding rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      rg.life += 16.7;
      const p = Math.min(1, rg.life / rg.maxLife);
      const rad = rg.r + (rg.maxR - rg.r) * p;
      g.beginPath();
      g.arc(rg.x, rg.y, rad, 0, Math.PI * 2);
      g.strokeStyle = rg.color;
      g.globalAlpha = 1 - p;
      g.lineWidth = 2.5;
      g.stroke();
      g.globalAlpha = 1;
      if (p >= 1) rings.splice(i, 1);
    }

    // Active targets
    if (!done && !ctx.isPaused?.()) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const age = now - t.bornAt;
        const scale = Math.min(1, 0.65 + (age / 90) * 0.35);
        const r = t.r * scale;

        g.beginPath();
        g.arc(t.x, t.y, r + 5, 0, Math.PI * 2);
        g.strokeStyle = "rgba(34, 211, 238, 0.45)";
        g.lineWidth = 2;
        g.stroke();

        const grad = g.createRadialGradient(t.x - r * 0.25, t.y - r * 0.25, 2, t.x, t.y, r);
        grad.addColorStop(0, "#67e8f9");
        grad.addColorStop(0.7, "#06b6d4");
        grad.addColorStop(1, "#0e7490");
        g.beginPath();
        g.arc(t.x, t.y, r, 0, Math.PI * 2);
        g.fillStyle = grad;
        g.fill();

        g.beginPath();
        g.arc(t.x, t.y, r * 0.44, 0, Math.PI * 2);
        g.strokeStyle = "rgba(255, 255, 255, 0.72)";
        g.lineWidth = 1.5;
        g.stroke();

        g.fillStyle = "#042f2e";
        g.font = "bold 12px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("+100", t.x, t.y);
        g.textBaseline = "alphabetic";
      }
    } else if (!done && ctx.isPaused?.()) {
      const pulse = 0.55 + 0.35 * Math.sin(now * 0.008);
      g.fillStyle = `rgba(125, 211, 252, ${pulse})`;
      g.font = "bold 16px sans-serif";
      g.textAlign = "center";
      g.fillText("⏳ 等待开局倒计时...", W / 2, H / 2);
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life += 16.7;
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      const p = pt.life / pt.maxLife;
      if (p >= 1) {
        particles.splice(i, 1);
        continue;
      }
      g.globalAlpha = 1 - p;
      g.fillStyle = pt.color;
      g.beginPath();
      g.arc(pt.x, pt.y, pt.r * (1 - p * 0.4), 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }

    // Floating feedback labels
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life += 16.7;
      const p = ft.life / ft.maxLife;
      if (p >= 1) {
        floatTexts.splice(i, 1);
        continue;
      }
      g.globalAlpha = 1 - p;
      g.fillStyle = ft.color;
      g.font = "bold 14px sans-serif";
      g.textAlign = "center";
      g.fillText(ft.text, ft.x, ft.y - p * 22);
      g.globalAlpha = 1;
    }

    // Game over summary overlay
    if (done) {
      g.fillStyle = "rgba(5, 8, 15, 0.78)";
      g.fillRect(0, 0, W, H);
      const avg = reactionTimes.length ? Math.round(reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length) : 0;
      const totalClicks = myHits + misses;
      const acc = totalClicks ? Math.round((myHits / totalClicks) * 100) : 100;
      const usedSec = Math.max(0.1, cfg.sec - Math.max(0, remainingMs) / 1000);
      const tps = (myHits / usedSec).toFixed(2);

      g.fillStyle = "#ffffff";
      g.font = "bold 26px sans-serif";
      g.textAlign = "center";
      g.fillText(endReason === "cleared" ? `🏆 满靶通关！总分 ${score}` : `⏱ 挑战结束！总分 ${score}`, W / 2, H / 2 - 36);

      g.fillStyle = "#38bdf8";
      g.font = "600 15px sans-serif";
      g.fillText(`命中 ${myHits}/${cfg.maxTargets} 靶 · 命中率 ${acc}% · 最长连击 ${maxCombo}`, W / 2, H / 2 - 2);

      g.fillStyle = "#cbd5e1";
      g.font = "14px sans-serif";
      g.fillText(`速度 ${tps} 靶/秒${avg ? ` · 平均反应 ${avg}ms` : ""} · 用时 ${usedSec.toFixed(1)}s`, W / 2, H / 2 + 26);

      g.fillStyle = "#94a3b8";
      g.font = "13px sans-serif";
      g.fillText("点击上方 10s / 30s / 60s 按钮或「重新开局」再来一局", W / 2, H / 2 + 58);
    }

    updateHud(now);
    rafId = requestAnimationFrame(render);
  }

  canvas.onmousedown = (e) => {
    if (ctx.isPaused?.() || done) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    const now = performance.now();

    let hitIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const d = Math.hypot(mx - t.x, my - t.y);
      if (d <= t.r + 6 && d < bestDist) {
        bestDist = d;
        hitIdx = i;
      }
    }

    if (hitIdx >= 0) {
      const hitTarget = targets[hitIdx];
      targets.splice(hitIdx, 1);
      if (!started) {
        started = true;
        startAt = now;
      }
      const ms = Math.max(1, Math.round(now - hitTarget.bornAt));
      reactionTimes.push(ms);
      myHits += 1;
      totalHits = Math.min(getCfg().maxTargets, ctx.isMultiplayer() ? myHits + oppHits : myHits);
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      score += PTS_PER_HIT;
      ctx.sfx.play("score");
      spawnFx(hitTarget.x, hitTarget.y, true, combo >= 3 ? `+100 · x${combo}` : `+100`);
      ctx.onScore(score, "reflex");
      ctx.reportPkState?.({ score, over: false }, true);
      ctx.setStatus(`命中 (${ms}ms) · 已打 ${totalHits}/${getCfg().maxTargets} 靶 · 得分 ${score}`);

      if (ctx.isMultiplayer()) {
        ctx.net.sendAction({ type: "reflex_hit", hitId: hitTarget.id, newScore: score, hits: myHits }, { reliable: true });
      }
      if (isHost()) {
        if (totalHits >= getCfg().maxTargets) {
          finishGame("cleared");
        } else {
          fillTargets();
        }
      }
    } else if (started && targets.length > 0) {
      misses += 1;
      combo = 0;
      ctx.sfx.play("alarm");
      spawnFx(mx, my, false, "MISS");
    }
  };

  resetGame();
  rafId = requestAnimationFrame(render);

  window.__reflexDebug = {
    getState: () => {
      const cfg = getCfg();
      return {
        sec: selectedSec,
        maxTargets: cfg.maxTargets,
        spawned,
        totalHits,
        myHits,
        oppHits,
        score,
        oppScore,
        misses,
        combo,
        maxCombo,
        remainingMs: Math.max(0, Math.round(remainingMs)),
        started,
        done,
        targets: targets.map((t) => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y), r: t.r }))
      };
    }
  };

  return {
    reset: () => resetGame(),
    onNetStart() { resetGame(); },
    onNetAction(msg) {
      const p = msg.payload || {};
      if (p.type === "reflex_mode" && !isHost() && REFLEX_MODES[p.sec]) {
        resetGame(p.sec);
      } else if (p.type === "reflex_sync" && !isHost()) {
        if (p.sec && REFLEX_MODES[p.sec]) selectedSec = p.sec;
        updateModeButtons();
        spawned = p.spawned ?? spawned;
        totalHits = p.totalHits ?? totalHits;
        remainingMs = p.remainingMs ?? remainingMs;
        if (p.started && !started) {
          started = true;
          startAt = performance.now() - (getCfg().sec * 1000 - remainingMs);
        }
        const now = performance.now();
        const prevMap = new Map(targets.map((t) => [t.id, t]));
        targets = (p.targets || []).map((t) => ({
          ...t,
          bornAt: prevMap.get(t.id)?.bornAt || now
        }));
      } else if (p.type === "reflex_hit") {
        oppScore = p.newScore ?? oppScore;
        oppHits = p.hits ?? (oppHits + 1);
        const idx = targets.findIndex((t) => t.id === p.hitId);
        if (idx >= 0) {
          const t = targets[idx];
          targets.splice(idx, 1);
          spawnFx(t.x, t.y, false, "对手抢先");
        }
        ctx.setStatus(`我 ${score} : ${oppScore} 对手`);
        if (isHost() && !done) {
          totalHits = Math.min(getCfg().maxTargets, myHits + oppHits);
          if (totalHits >= getCfg().maxTargets) {
            finishGame("cleared");
          } else {
            fillTargets();
          }
        }
      } else if (p.type === "reflex_end" && !isHost()) {
        totalHits = p.totalHits ?? totalHits;
        remainingMs = p.remainingMs ?? remainingMs;
        finishGame(p.reason || "timeout");
      }
    },
    destroy() {
      cancelAnimationFrame(rafId);
      canvas.onmousedown = null;
      modeBtns.forEach((b) => { b.onclick = null; });
      if (window.__reflexDebug) delete window.__reflexDebug;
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
