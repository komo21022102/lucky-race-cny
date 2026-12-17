/* ==========================================================
 * 迷宮生成（固定種子，重新整理後完全相同）＋ 路徑規劃 ＋ 行駛時間軸
 *
 * 座標系：x = 欄 (0..cols-1)，y = 列。
 *   y = rows      → 出發區（每欄一位車手）
 *   y = 0..rows-1 → 迷宮
 *   y = -1        → 獎品區（每欄一個獎品）
 * 每格中心為 (x+0.5, y+0.5)
 * ========================================================== */
window.LR = window.LR || {};

LR.Maze = (function () {
  'use strict';
  const END_Y = -0.08; // 車輛停在獎品盒前方

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 隨機 Prim 演算法產生完美迷宮，再打通部分牆面形成交叉路口 */
  function generate(cols, rows, seed, loopRatio) {
    const r = rng(seed);
    const openE = [], openS = [], visited = [];
    for (let y = 0; y < rows; y++) {
      openE.push(new Array(cols).fill(false));
      openS.push(new Array(cols).fill(false));
      visited.push(new Array(cols).fill(false));
    }
    const m = { cols, rows, openE, openS };
    const frontier = [];
    const addEdges = (x, y) => {
      if (x > 0) frontier.push([x, y, x - 1, y]);
      if (x < cols - 1) frontier.push([x, y, x + 1, y]);
      if (y > 0) frontier.push([x, y, x, y - 1]);
      if (y < rows - 1) frontier.push([x, y, x, y + 1]);
    };
    const sx = Math.floor(r() * cols), sy = Math.floor(r() * rows);
    visited[sy][sx] = true;
    addEdges(sx, sy);
    while (frontier.length) {
      const i = Math.floor(r() * frontier.length);
      const e = frontier[i];
      frontier[i] = frontier[frontier.length - 1];
      frontier.pop();
      const [ax, ay, bx, by] = e;
      if (visited[by][bx]) continue;
      openPassage(m, ax, ay, bx, by);
      visited[by][bx] = true;
      addEdges(bx, by);
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x < cols - 1 && !openE[y][x] && r() < loopRatio) openE[y][x] = true;
        if (y < rows - 1 && !openS[y][x] && r() < loopRatio) openS[y][x] = true;
      }
    }
    return m;
  }

  function openPassage(m, ax, ay, bx, by) {
    if (ay === by) m.openE[ay][Math.min(ax, bx)] = true;
    else m.openS[Math.min(ay, by)][ax] = true;
  }

  function canMove(m, x, y, dx, dy) {
    if (dx === 1) return x < m.cols - 1 && m.openE[y][x];
    if (dx === -1) return x > 0 && m.openE[y][x - 1];
    if (dy === 1) return y < m.rows - 1 && m.openS[y][x];
    if (dy === -1) return y > 0 && m.openS[y - 1][x];
    return false;
  }

  const DIRS = [[0, -1], [1, 0], [-1, 0], [0, 1]];

  function bfs(m, sx, sy, gx, gy) {
    const idx = (x, y) => y * m.cols + x;
    const prev = new Int32Array(m.cols * m.rows).fill(-2);
    const q = [idx(sx, sy)];
    prev[q[0]] = -1;
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      const x = c % m.cols, y = (c / m.cols) | 0;
      if (x === gx && y === gy) break;
      for (const [dx, dy] of DIRS) {
        if (!canMove(m, x, y, dx, dy)) continue;
        const n = idx(x + dx, y + dy);
        if (prev[n] !== -2) continue;
        prev[n] = c;
        q.push(n);
      }
    }
    if (prev[idx(gx, gy)] === -2) return null;
    const path = [];
    for (let c = idx(gx, gy); c !== -1; c = prev[c]) path.push([c % m.cols, (c / m.cols) | 0]);
    return path.reverse();
  }

  /* 少轉彎路徑：在「格子 × 行進方向」上做 Dijkstra，每轉一次彎多扣 turnPenalty 步。
   * 只影響車子怎麼開到目標（視覺路線），目標獎品仍由抽獎資料決定，不影響公平性。 */
  function path(m, sx, sy, gx, gy) {
    const P = (LR.CONFIG && LR.CONFIG.mazeTurnPenalty) || 0;
    if (!P) return bfs(m, sx, sy, gx, gy);
    const nC = m.cols * m.rows, S = nC * 4;
    const dist = new Float64Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1);
    const st = (x, y, d) => (y * m.cols + x) * 4 + d;
    const heap = [];
    const push = (c, s) => { heap.push([c, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let k = i; if (l < heap.length && heap[l][0] < heap[k][0]) k = l; if (r < heap.length && heap[r][0] < heap[k][0]) k = r; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
    const s0 = st(sx, sy, 0);   // 從出發區往上進入，起始方向 = 上
    dist[s0] = 0; push(0, s0);
    let best = -1, bestC = Infinity;
    while (heap.length) {
      const [c, s] = pop();
      if (c > dist[s]) continue;
      const d = s & 3, cell = s >> 2, x = cell % m.cols, y = (cell / m.cols) | 0;
      if (x === gx && y === gy) {
        const fc = c + (d === 0 ? 0 : P);      // 最後要往上開進獎品區
        if (fc < bestC) { bestC = fc; best = s; }
        continue;
      }
      DIRS.forEach(([dx, dy], nd) => {
        if (!canMove(m, x, y, dx, dy)) return;
        const ns = st(x + dx, y + dy, nd), nc = c + 1 + (nd === d ? 0 : P);
        if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = s; push(nc, ns); }
      });
    }
    if (best < 0) return null;
    const out = [];
    for (let s = best; s !== -1; s = prev[s]) { const cell = s >> 2; out.push([cell % m.cols, (cell / m.cols) | 0]); }
    return out.reverse();
  }

  const smooth01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));

  /* 由車手所在欄 → 獎品所在欄，產生一條「真的會抵達該獎品」的路線與時間軸 */
  function route(m, startCol, prizeCol, raceCfg) {
    const mid = path(m, startCol, m.rows - 1, prizeCol, 0);
    if (!mid) throw new Error('迷宮路徑不存在');
    const cells = [[startCol, m.rows]].concat(mid, [[prizeCol, -1]]);
    const pts = cells.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }));
    pts[pts.length - 1].y = END_Y;

    // 只保留轉彎點
    const corners = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], p = pts[i], b = pts[i + 1];
      if (Math.sign(p.x - a.x) !== Math.sign(b.x - p.x) || Math.sign(p.y - a.y) !== Math.sign(b.y - p.y)) corners.push(p);
    }
    corners.push(pts[pts.length - 1]);

    // 轉角圓滑化並取樣
    const STEP = 0.04, R = 0.5;    // 轉角半徑：0.5 = 用滿半格，彎道最圓
    const xs = [corners[0].x], ys = [corners[0].y];
    const cornerMarks = [];
    let cur = corners[0];
    const line = (a, b) => {
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(d / STEP));
      for (let k = 1; k <= n; k++) { xs.push(a.x + (b.x - a.x) * k / n); ys.push(a.y + (b.y - a.y) * k / n); }
    };
    for (let i = 1; i < corners.length - 1; i++) {
      const a = corners[i - 1], p = corners[i], b = corners[i + 1];
      const l1 = Math.hypot(p.x - a.x, p.y - a.y), l2 = Math.hypot(b.x - p.x, b.y - p.y);
      const din = { x: (p.x - a.x) / l1, y: (p.y - a.y) / l1 };
      const dout = { x: (b.x - p.x) / l2, y: (b.y - p.y) / l2 };
      const r = Math.min(R, l1 * 0.5, l2 * 0.5);
      const entry = { x: p.x - din.x * r, y: p.y - din.y * r };
      const exit = { x: p.x + dout.x * r, y: p.y + dout.y * r };
      line(cur, entry);
      const N = 14;
      for (let k = 1; k <= N; k++) {
        const t = k / N, u = 1 - t;
        xs.push(u * u * entry.x + 2 * u * t * p.x + t * t * exit.x);
        ys.push(u * u * entry.y + 2 * u * t * p.y + t * t * exit.y);
        if (k === N / 2) cornerMarks.push(xs.length - 1);
      }
      cur = exit;
    }
    line(cur, corners[corners.length - 1]);

    const n = xs.length;
    const ss = new Float64Array(n);
    for (let i = 1; i < n; i++) ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    const L = ss[n - 1];
    const cornerS = cornerMarks.map((i) => ss[i]);

    // 速度剖面：起步加速、彎道減速、終點煞停
    const f = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let dC = 99;
      for (const cs of cornerS) dC = Math.min(dC, Math.abs(ss[i] - cs));
      // 彎道只小幅減速（保持流暢、有速度感）；起步快速加速、終點平順煞停
      let v = 0.72 + 0.28 * smooth01(dC / 1.2);
      v *= 0.16 + 0.84 * smooth01(ss[i] / 1.3);
      v *= 0.08 + 0.92 * smooth01((L - ss[i]) / 1.5);
      f[i] = v;
    }
    const ts = new Float64Array(n);
    for (let i = 1; i < n; i++) ts[i] = ts[i - 1] + (ss[i] - ss[i - 1]) / ((f[i] + f[i - 1]) / 2);
    const T = Math.min(raceCfg.maxSec, Math.max(raceCfg.minSec, raceCfg.baseSec + cells.length * raceCfg.secPerCell));
    const k = T / ts[n - 1];
    let vmax = 0;
    for (let i = 0; i < n; i++) {
      ts[i] *= k;
      if (i > 0) vmax = Math.max(vmax, (ss[i] - ss[i - 1]) / Math.max(1e-6, ts[i] - ts[i - 1]));
    }

    // 每個取樣點的行進方向
    const hx = new Float64Array(n), hy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);   // 較寬的視窗 → 車頭轉向更平滑
      let dx = xs[b] - xs[a], dy = ys[b] - ys[a];
      const l = Math.hypot(dx, dy) || 1;
      hx[i] = dx / l; hy[i] = dy / l;
    }

    return { xs, ys, ss, ts, hx, hy, T, length: L, cells: cells.length, vmax, startCol, prizeCol };
  }

  /* 取得時間 t 時的位置 / 方向 / 速度 */
  function at(rt, t) {
    const n = rt.xs.length;
    if (t <= 0) return { x: rt.xs[0], y: rt.ys[0], dx: rt.hx[0], dy: rt.hy[0], speed: 0, done: false };
    if (t >= rt.T) return { x: rt.xs[n - 1], y: rt.ys[n - 1], dx: 0, dy: -1, speed: 0, done: true };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rt.ts[mid] <= t) lo = mid; else hi = mid;
    }
    const span = rt.ts[hi] - rt.ts[lo] || 1e-6;
    const u = (t - rt.ts[lo]) / span;
    let dx = rt.hx[lo] + (rt.hx[hi] - rt.hx[lo]) * u;
    let dy = rt.hy[lo] + (rt.hy[hi] - rt.hy[lo]) * u;
    const l = Math.hypot(dx, dy) || 1;
    return {
      x: rt.xs[lo] + (rt.xs[hi] - rt.xs[lo]) * u,
      y: rt.ys[lo] + (rt.ys[hi] - rt.ys[lo]) * u,
      dx: dx / l, dy: dy / l,
      speed: (rt.ss[hi] - rt.ss[lo]) / span,
      done: false,
    };
  }

  return { generate, route, at, bfs, path, rng, END_Y };
})();
