(() => {
  "use strict";

  // ---------- osnovni podatki ----------
  const canvas = document.getElementById("maze");
  const ctx = canvas.getContext("2d");
  const wrap = document.getElementById("canvasWrap");

  const W = MAZE.w;
  const H = MAZE.h;
  const COLS = W + 1;          // pol celice roba levo in desno
  const ROWS = H + 2;          // ena celica roba zgoraj in spodaj
  const START = [-1, MAZE.start[1]]; // celica tik nad vhodom
  const EXIT = [H, MAZE.end[1]];      // celica tik pod izhodom

  // smeri v smeri urinega kazalca: [dr, dc, bit zidu]
  const UP = [-1, 0, 1], RIGHT = [0, 1, 2], DOWN = [1, 0, 4], LEFT = [0, -1, 8];
  const DIRS = [UP, RIGHT, DOWN, LEFT];
  const KEYMAP = {
    ArrowUp: UP, KeyW: UP, ArrowRight: RIGHT, KeyD: RIGHT,
    ArrowDown: DOWN, KeyS: DOWN, ArrowLeft: LEFT, KeyA: LEFT
  };

  const C = { yellow: "#fcee0a", cyan: "#00f0ff", magenta: "#ff2a6d", bg: "#07070d" };

  const sprite = new Image();
  sprite.src = "assets/runner.png";
  const SPR = 24, FRAMES = 4;

  const MANUAL_SPEED = 12;  // celic na sekundo pri ročni vožnji
  // Kratek pritisk iz mirovanja = 1 korak. Ta prvi korak traja HOLD_DELAY ms; če je tipka
  // ob koncu še pritisnjena, gre to za držanje in motor brez ustavljanja pelje naprej.
  const HOLD_DELAY = 140;
  const SCAN_TIME = 1.2;    // trajanje animacije iskanja (s)

  const ui = {
    status: document.getElementById("status"),
    time: document.getElementById("statTime"),
    steps: document.getElementById("statSteps"),
    optimal: document.getElementById("statOptimal"),
    mode: document.getElementById("statMode"),
    auto: document.getElementById("btnAuto"),
    reset: document.getElementById("btnReset"),
    sound: document.getElementById("btnSound"),
    algo: document.getElementById("algo"),
    speed: document.getElementById("speed"),
    speedVal: document.getElementById("speedVal"),
    overlay: document.getElementById("overlay"),
    overlayStats: document.getElementById("overlayStats"),
    again: document.getElementById("overlayAgain")
  };

  // ---------- labirint ----------
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const inGrid = (r, c) => r >= 0 && r < H && c >= 0 && c < W;

  function canMove(cell, d) {
    const [r, c] = cell;
    const next = [r + d[0], c + d[1]];
    if (same(cell, START)) return same(next, MAZE.start);
    if (same(cell, EXIT)) return same(next, MAZE.end);
    if (!inGrid(r, c) || (MAZE.cells[r][c] & d[2])) return false;
    return inGrid(next[0], next[1]) || same(next, START) || same(next, EXIT);
  }

  // Iskanje v širino (BFS): vrne vrstni red obiskanih celic in najkrajšo pot do izhoda.
  function bfs(from) {
    const dist = new Map([[from.join(), 0]]);
    const prev = new Map();
    const queue = [from];
    const order = [];
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i];
      const d = dist.get(cell.join());
      order.push([cell[0], cell[1], d]);
      if (same(cell, EXIT)) break;
      for (const dir of DIRS) {
        if (!canMove(cell, dir)) continue;
        const next = [cell[0] + dir[0], cell[1] + dir[1]];
        const k = next.join();
        if (dist.has(k)) continue;
        dist.set(k, d + 1);
        prev.set(k, cell);
        queue.push(next);
      }
    }
    const path = [];
    for (let cur = EXIT; cur; cur = prev.get(cur.join())) {
      path.unshift(cur);
      if (same(cur, from)) break;
    }
    return { order, path, maxDist: order[order.length - 1][2] };
  }

  // Algoritem iz učbenika: obrni se levo, nato desno, dokler pot ni prosta, in naredi korak.
  function leftHand(from, dirIndex) {
    const path = [];
    let cell = from;
    let dir = dirIndex;
    for (let guard = 0; guard < 20000 && !same(cell, EXIT); guard++) {
      dir = (dir + 3) % 4;
      while (!canMove(cell, DIRS[dir])) dir = (dir + 1) % 4;
      cell = [cell[0] + DIRS[dir][0], cell[1] + DIRS[dir][1]];
      path.push(cell);
    }
    return path;
  }

  const SOLUTION = bfs(START).path;
  ui.optimal.textContent = SOLUTION.length - 1;

  // ---------- stanje ----------
  const S = {};

  function reset() {
    Object.assign(S, {
      pos: START.slice(),
      route: [START.slice()],   // pobarvana pot
      move: null,               // trenutni premik {from, to, t, back}
      plan: [],                 // načrtovani koraki autopilota
      queue: [],                // ročni ukazi
      heading: Math.PI / 2,
      phase: "idle",            // idle | manual | scan | drive | done
      algo: ui.algo.value,
      usedAuto: false,
      paused: false,
      steps: 0,
      elapsed: 0,
      timerOn: false,
      scan: null,
      scanFade: 0,
      shake: 0,
      particles: [],
      doneAt: 0
    });
    ui.overlay.classList.add("hidden");
    updateUI();
  }

  // ---------- vnos ----------
  const held = [];              // trenutno držane smeri
  const pressedAt = new Map();   // kdaj je bila smer pritisnjena

  function press(dir) {
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
    held.push(dir);
    // med vožnjo (npr. zavoj) pritisk velja takoj, iz mirovanja pa šele po pragu
    pressedAt.set(dir, performance.now() - (S.move ? HOLD_DELAY : 0));
    manualInput(dir);
  }

  function release(dir) {
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
  }
  function manualInput(dir) {
    if (S.phase === "done") return;
    if ((S.phase === "drive" || S.phase === "scan") && !S.paused) return;
    if (S.phase !== "manual") {
      // ročna vožnja prekine (ustavljen) autopilot
      S.plan = [];
      S.scan = null;
      S.paused = false;
      S.phase = "manual";
      updateUI();
    }
    if (S.queue.length < 1) S.queue.push(dir);
  }

  function toggleAuto() {
    if (S.phase === "done") reset();
    if (S.phase === "drive" || S.phase === "scan") {
      S.paused = !S.paused;
      updateUI();
      return;
    }
    startAuto();
  }

  function startAuto() {
    S.queue = [];
    S.algo = ui.algo.value;
    S.usedAuto = true;
    S.timerOn = true;
    const origin = S.move ? S.move.to : S.pos;
    if (S.algo === "left") {
      const a = Math.round(S.heading / (Math.PI / 2));
      const dirIndex = [1, 2, 3, 0][((a % 4) + 4) % 4];
      S.plan = leftHand(origin, dirIndex);
      S.phase = "drive";
    } else {
      const result = bfs(origin);
      S.scan = { ...result, t: 0 };
      S.phase = "scan";
      Sound.scan();
    }
    updateUI();
  }

  // ---------- premikanje ----------
  // Naslednji korak: autopilot vzame iz načrta, ročna vožnja najprej kratek pritisk,
  // sicer smer tipke, ki je trenutno pritisnjena (zadnja pritisnjena ima prednost).
  function nextMove(t0) {
    if (S.phase === "drive" && S.plan.length) {
      beginMove(S.plan.shift(), t0);
    } else if (S.phase === "manual") {
      const tap = S.queue.shift();
      let dir = tap;
      if (!dir) {
        const h = held[held.length - 1];
        if (h && performance.now() - pressedAt.get(h) >= HOLD_DELAY - 25) dir = h;
      }
      if (!dir) return;
      if (canMove(S.pos, dir)) {
        beginMove([S.pos[0] + dir[0], S.pos[1] + dir[1]], t0);
        S.move.first = tap && !S.lastMoveAt; // začetek iz mirovanja
      }
      else if (tap) { S.shake = 1; Sound.bump(); }
    }
  }

  function beginMove(to, t0 = 0) {
    const r = S.route;
    const erase = S.phase === "manual" || S.algo !== "left";
    const back = erase && r.length >= 2 && same(r[r.length - 2], to);
    S.move = { from: S.pos, to, t: t0, back };
    S.timerOn = true;
  }

  function finishMove() {
    const { to, back } = S.move;
    if (back) S.route.pop();
    else S.route.push(to);
    S.pos = to;
    S.move = null;
    S.steps++;
    Sound.step();
    if (same(S.pos, EXIT)) win();
  }

  function win() {
    S.phase = "done";
    S.plan = [];
    S.queue = [];
    S.doneAt = performance.now();
    burst(...cellCenter(EXIT), 60);
    Sound.win();
    const eff = Math.round(((SOLUTION.length - 1) / S.steps) * 100);
    ui.overlayStats.innerHTML =
      `Čas: <b>${fmtTime(S.elapsed)}</b><br>Koraki: <b>${S.steps}</b> (optimalno ${SOLUTION.length - 1})` +
      `<br>Učinkovitost: <b>${eff} %</b>`;
    setTimeout(() => { if (S.phase === "done") ui.overlay.classList.remove("hidden"); }, 900);
    updateUI();
  }

  function update(dt) {
    if (S.phase === "scan" && !S.paused) {
      S.scan.t += dt / SCAN_TIME;
      if (S.scan.t >= 1) {
        S.plan = S.scan.path.slice(1);
        S.scanFade = 1;
        S.phase = "drive";
        updateUI();
      }
    }
    if (S.scanFade > 0 && S.phase !== "scan") {
      S.scanFade = Math.max(0, S.scanFade - dt * 1.2);
      if (S.scanFade === 0) S.scan = null;
    }

    const running = () => S.phase === "manual" || (S.phase === "drive" && !S.paused);
    if (!S.move && running()) nextMove(0);

    if (S.move && running()) {
      const speed = S.phase !== "manual" ? +ui.speed.value
        : S.move.first ? 1000 / HOLD_DELAY : MANUAL_SPEED;
      S.move.t += dt * speed;
      const dr = S.move.to[0] - S.move.from[0];
      const dc = S.move.to[1] - S.move.from[1];
      const target = Math.atan2(dr, dc);
      let diff = target - S.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      S.heading += diff * Math.min(1, dt * 18);
      if (Math.random() < dt * 40) spark();
      if (S.move.t >= 1) {
        // preostanek premika prenesemo v naslednjo celico, da ni sunka
        const extra = S.move.t - 1;
        finishMove();
        S.lastMoveAt = true;
        if (running()) nextMove(extra);
        if (!S.move) S.lastMoveAt = false;
      }
    }

    if (S.timerOn && S.phase !== "done" && !S.paused && S.phase !== "idle") S.elapsed += dt;
    S.shake = Math.max(0, S.shake - dt * 5);

    for (const p of S.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
      p.life -= dt;
    }
    S.particles = S.particles.filter((p) => p.life > 0);
  }

  // ---------- delci ----------
  function spark() {
    const [x, y] = bikePos();
    const back = S.heading + Math.PI;
    const a = back + (Math.random() - 0.5) * 0.9;
    const v = CS * (2 + Math.random() * 3);
    S.particles.push({
      x: x + Math.cos(back) * CS * 0.4, y: y + Math.sin(back) * CS * 0.4,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.35, max: 0.35, col: Math.random() < 0.5 ? C.yellow : C.magenta
    });
  }

  function burst(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = CS * (3 + Math.random() * 9);
      const life = 0.6 + Math.random() * 0.8;
      S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life,
        col: [C.yellow, C.magenta, C.cyan][i % 3] });
    }
  }

  // ---------- risanje ----------
  let CS = 20, dpr = 1, cssW = 0, cssH = 0;
  let staticLayer = null, trailGrad = null;

  const cellCenter = ([r, c]) => [(c + 1) * CS, (r + 1.5) * CS];

  function bikePos() {
    if (!S.move) return cellCenter(S.pos);
    const [x0, y0] = cellCenter(S.move.from);
    const [x1, y1] = cellCenter(S.move.to);
    const t = Math.min(1, S.move.t);
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    cssW = wrap.clientWidth;
    CS = cssW / COLS;
    cssH = CS * ROWS;
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    buildStatic();
  }

  // Ozadje in zidove narišemo enkrat na skrito platno, ker se ne spreminjajo.
  function buildStatic() {
    staticLayer = document.createElement("canvas");
    staticLayer.width = canvas.width;
    staticLayer.height = canvas.height;
    const g = staticLayer.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    g.fillStyle = C.bg;
    g.fillRect(0, 0, cssW, cssH);

    // tla: pikice v središču celic
    g.fillStyle = "rgba(0, 240, 255, 0.10)";
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const [x, y] = cellCenter([r, c]);
        g.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }

    const ox = CS * 0.5, oy = CS;
    const inner = new Path2D();
    const outer = new Path2D();
    const seg = (p, x0, y0, x1, y1) => { p.moveTo(ox + x0 * CS, oy + y0 * CS); p.lineTo(ox + x1 * CS, oy + y1 * CS); };
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const m = MAZE.cells[r][c];
        if (m & 1) seg(r === 0 ? outer : inner, c, r, c + 1, r);
        if (m & 8) seg(c === 0 ? outer : inner, c, r, c, r + 1);
        if (r === H - 1 && (m & 4)) seg(outer, c, r + 1, c + 1, r + 1);
        if (c === W - 1 && (m & 2)) seg(outer, c + 1, r, c + 1, r + 1);
      }
    }

    g.lineCap = "round";
    const glowLine = (path, color, width) => {
      g.strokeStyle = color;
      g.shadowColor = color;
      g.lineWidth = width;
      g.shadowBlur = CS * 0.7;
      g.stroke(path);
      g.stroke(path);
      g.shadowBlur = 0;
      g.strokeStyle = "rgba(235, 255, 255, 0.85)";
      g.lineWidth = Math.max(1, width * 0.3);
      g.stroke(path);
    };
    glowLine(inner, C.cyan, CS * 0.14);
    glowLine(outer, C.yellow, CS * 0.18);

    // napisa ob vhodu in izhodu
    g.font = `${Math.max(9, CS * 0.6)}px "Share Tech Mono", monospace`;
    g.textBaseline = "middle";
    const [sx, sy] = cellCenter(START);
    g.fillStyle = C.cyan;
    g.textAlign = "left";
    g.fillText("◄ VHOD", sx + CS * 0.9, sy);
    const [ex, ey] = cellCenter(EXIT);
    g.fillStyle = C.magenta;
    g.textAlign = "right";
    g.fillText("IZHOD ►", ex - CS * 0.9, ey);

    trailGrad = ctx.createLinearGradient(0, 0, 0, cssH);
    trailGrad.addColorStop(0, C.yellow);
    trailGrad.addColorStop(0.55, "#ff8a3d");
    trailGrad.addColorStop(1, C.magenta);
  }

  function polyline(points) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  }

  function draw(now) {
    const time = now / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(staticLayer, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sh = S.shake * CS * 0.12;
    if (sh) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);

    // utripajoč svetilnik na izhodu
    const [ex, ey] = cellCenter(EXIT);
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    const glow = ctx.createRadialGradient(ex, ey, 0, ex, ey, CS * (1.2 + pulse * 0.6));
    glow.addColorStop(0, "rgba(255, 42, 109, 0.75)");
    glow.addColorStop(1, "rgba(255, 42, 109, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(ex - CS * 2, ey - CS * 2, CS * 4, CS * 4);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(time * 1.5);
    ctx.strokeStyle = C.magenta;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-CS * 0.25, -CS * 0.25, CS * 0.5, CS * 0.5);
    ctx.restore();

    // val iskanja v širino
    if (S.scan) {
      const wave = S.phase === "scan" ? S.scan.t * S.scan.maxDist : S.scan.maxDist;
      const fade = S.phase === "scan" ? 1 : S.scanFade;
      for (const [r, c, d] of S.scan.order) {
        if (d > wave) break;
        const fresh = Math.max(0, 1 - (wave - d) / 6);
        ctx.fillStyle = `rgba(0, 240, 255, ${(0.07 + fresh * 0.35) * fade})`;
        const [x, y] = cellCenter([r, c]);
        ctx.fillRect(x - CS * 0.42, y - CS * 0.42, CS * 0.84, CS * 0.84);
      }
    }

    // predogled načrtovane poti
    if (S.plan.length && S.algo !== "left" && S.phase === "drive") {
      ctx.setLineDash([CS * 0.2, CS * 0.3]);
      ctx.lineDashOffset = -time * CS * 2;
      ctx.strokeStyle = "rgba(252, 238, 10, 0.45)";
      ctx.lineWidth = CS * 0.1;
      polyline([bikePos(), ...(S.move ? [cellCenter(S.move.to)] : []), ...S.plan.map(cellCenter)]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // pobarvana pot (sled motorja)
    const r = S.route;
    const committed = S.move && S.move.back ? r.slice(0, -1) : r;
    const pts = committed.map(cellCenter);
    if (S.move) pts.push(bikePos());
    if (pts.length > 1) {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = trailGrad;
      ctx.shadowColor = C.magenta;
      ctx.shadowBlur = CS * 0.8;
      ctx.lineWidth = CS * 0.3;
      polyline(pts);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = CS * 0.08;
      ctx.stroke();
    }

    // po zmagi energija steče po rešitvi
    if (S.phase === "done") {
      const a = Math.min(1, (now - S.doneAt) / 600);
      ctx.setLineDash([CS * 0.6, CS * 1.4]);
      ctx.lineDashOffset = -time * CS * 6;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * a})`;
      ctx.shadowColor = C.cyan;
      ctx.shadowBlur = CS * 0.6;
      ctx.lineWidth = CS * 0.14;
      polyline(SOLUTION.map(cellCenter));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    }

    // iskre
    for (const p of S.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.col;
      const s = CS * 0.12;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;

    // motor z žarometom
    const [bx, by] = bikePos();
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(S.heading);
    const beam = ctx.createRadialGradient(CS * 0.4, 0, 0, CS * 0.4, 0, CS * 2.2);
    beam.addColorStop(0, "rgba(220, 255, 255, 0.35)");
    beam.addColorStop(1, "rgba(220, 255, 255, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(CS * 0.4, 0);
    ctx.arc(CS * 0.4, 0, CS * 2.2, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();

    const size = CS * 1.3;
    const moving = !!S.move;
    const frame = Math.floor(time * (moving ? 14 : 3)) % FRAMES;
    if (sprite.complete && sprite.naturalWidth) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, frame * SPR, 0, SPR, SPR, -size / 2, -size / 2, size, size);
    } else {
      ctx.fillStyle = C.yellow;
      ctx.fillRect(-size / 3, -size / 6, size / 1.5, size / 3);
    }
    ctx.restore();
  }

  // ---------- vmesnik ----------
  const fmtTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = (s % 60).toFixed(1).padStart(4, "0");
    return `${String(m).padStart(2, "0")}:${sec}`;
  };

  const STATUS = {
    idle: ["PRIPRAVLJEN", ""],
    manual: ["ROČNA VOŽNJA", "run"],
    scan: ["SKENIRANJE MREŽE…", "run"],
    drive: ["AUTOPILOT", "run"],
    done: ["PAKET DOSTAVLJEN", "win"]
  };

  function updateUI() {
    const [text, cls] = S.paused ? ["PAVZA", ""] : STATUS[S.phase];
    ui.status.textContent = text;
    ui.status.className = "status " + cls;
    const auto = S.phase === "scan" || S.phase === "drive";
    ui.auto.textContent = auto && !S.paused ? "❚❚ PAVZA" : auto ? "▶ NADALJUJ" : "▶ AUTOPILOT";
    const showAlgo = auto || (S.phase === "done" && S.usedAuto);
    ui.mode.textContent = showAlgo ? (S.algo === "left" ? "LEVA ROKA" : "BFS") : "ROČNO";
  }

  function hud() {
    ui.time.textContent = fmtTime(S.elapsed);
    ui.steps.textContent = S.steps;
  }

  ui.auto.addEventListener("click", () => { toggleAuto(); ui.auto.blur(); });
  ui.reset.addEventListener("click", () => { reset(); ui.reset.blur(); });
  ui.again.addEventListener("click", () => reset());
  ui.speed.addEventListener("input", () => { ui.speedVal.textContent = ui.speed.value; });
  ui.sound.addEventListener("click", () => {
    const on = Sound.toggle();
    ui.sound.setAttribute("aria-pressed", on);
    ui.sound.textContent = on ? "♪ ZVOK: VKLOP" : "♪ ZVOK: IZKLOP";
    ui.sound.blur();
  });

  window.addEventListener("keydown", (e) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "SELECT") return;
    if (KEYMAP[e.code]) { e.preventDefault(); if (!e.repeat) press(KEYMAP[e.code]); }
    else if (e.code === "Space") { e.preventDefault(); if (!e.repeat) toggleAuto(); }
    else if (e.code === "KeyR") reset();
  });
  window.addEventListener("keyup", (e) => { if (KEYMAP[e.code]) release(KEYMAP[e.code]); });
  window.addEventListener("blur", () => { held.length = 0; });

  // potegi s prstom po labirintu
  let touch = null;
  canvas.addEventListener("pointerdown", (e) => { touch = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!touch) return;
    const dx = e.clientX - touch[0], dy = e.clientY - touch[1];
    touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    manualInput(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP));
  });
  const DPAD = { up: UP, right: RIGHT, down: DOWN, left: LEFT };
  document.querySelectorAll(".dpad button").forEach((b) => {
    const dir = DPAD[b.dataset.dir];
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); press(dir); });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, () => release(dir)));
  });

  new ResizeObserver(resize).observe(wrap);
  if (document.fonts) document.fonts.ready.then(resize);

  // ---------- glavna zanka ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw(now);
    hud();
    requestAnimationFrame(loop);
  }

  reset();
  resize();
  requestAnimationFrame(loop);
})();
