/* ==========================================================
 * 2.5D 等距視角渲染（Canvas 2D，無外部引擎）
 *  - 地板一次預先繪製到離屏 Canvas（高解析度）
 *  - 樹叢牆、獎品盒、車輛依深度排序（畫家演算法）每幀繪製
 *  - 編號牌在螢幕座標最後繪製，保證遠處也清楚
 * ========================================================== */
window.LR = window.LR || {};

LR.Render = (function () {
  'use strict';
  const C = LR.CONFIG, PAL = C.palette;
  const HW = 44, HH = 22, ZH = 50;     // 半格寬、半格高、每單位高度像素
  const W = 1920, H = 1080;
  const PRIZE_Y = -0.72;               // 獎品盒中心 y
  const SLAB = 0.6;                    // 底座厚度
  const pad = LR.pad;

  let canvas, ctx, rs = 1;
  let G = null;   // 場景幾何
  let V = null;   // 當前畫面狀態（由 main 每幀提供）

  const P = (x, y, z) => [(x + y) * HW, (y - x) * HH - (z || 0) * ZH];

  /* ---------- 顏色工具 ---------- */
  const shadeCache = new Map();
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, k) {
    k = Math.round(k * 100) / 100;
    const key = hex + '|' + k;
    let v = shadeCache.get(key);
    if (v) return v;
    const [r, g, b] = hexToRgb(hex);
    const t = k < 0 ? 0 : 255, p = Math.abs(k);
    v = `rgb(${Math.round(r + (t - r) * p)},${Math.round(g + (t - g) * p)},${Math.round(b + (t - b) * p)})`;
    shadeCache.set(key, v);
    return v;
  }
  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
  }
  /* 依面法線決定明暗（光從左上方來） */
  const faceK = (nx, ny) => -0.21 + 0.09 * (-nx - ny);

  /* ---------- 基本繪圖 ---------- */
  function poly(c, pts, fill) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }

  function drawBox(x0, y0, x1, y1, z0, z1, color, topK) {
    poly(ctx, [P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], shade(color, faceK(-1, 0)));
    poly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], shade(color, faceK(0, 1)));
    poly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], shade(color, topK == null ? 0.1 : topK));
  }

  /* 任意方向的長方體（車體用） */
  function drawOBox(cx, cy, ux, uy, hl, hw, z0, z1, color, topK) {
    const vx = -uy, vy = ux;
    const pts = [
      [cx + ux * hl + vx * hw, cy + uy * hl + vy * hw],
      [cx - ux * hl + vx * hw, cy - uy * hl + vy * hw],
      [cx - ux * hl - vx * hw, cy - uy * hl - vy * hw],
      [cx + ux * hl - vx * hw, cy + uy * hl - vy * hw],
    ];
    const normals = [[vx, vy], [-ux, -uy], [-vx, -vy], [ux, uy]];
    for (let i = 0; i < 4; i++) {
      const n = normals[i];
      if (n[1] - n[0] <= 0.001) continue;
      const a = pts[i], b = pts[(i + 1) % 4];
      poly(ctx, [P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1)], shade(color, faceK(n[0], n[1])));
    }
    poly(ctx, pts.map((p) => P(p[0], p[1], z1)), shade(color, topK == null ? 0.12 : topK));
  }

  /* ---------- 初始化 ---------- */
  function init(cv) {
    canvas = cv;
    ctx = cv.getContext('2d');
  }
  function setScale(s) {
    rs = s;
    canvas.width = Math.round(W * s);
    canvas.height = Math.round(H * s);
  }

  function setup(opt) {
    const M = 1.5;
    G = {
      cols: opt.cols, rows: opt.rows, maze: opt.maze, seed: opt.seed, M,
      bounds: { x0: -M, x1: opt.cols + M, y0: -1 - M, y1: opt.rows + 1 + M },
      floor: null, floorBox: null,
    };
    G.statics = buildStatics();
  }

  /* 主畫面構圖用的板子外框（世界投影座標） */
  function boardBox() {
    const b = G.bounds;
    const pts = [P(b.x0, b.y0, 0), P(b.x1, b.y0, 0), P(b.x1, b.y1, 0), P(b.x0, b.y1, 0), P(b.x0, b.y1, -SLAB), P(b.x1, b.y1, -SLAB)];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  /* ---------- 靜態物件（牆、分隔柱、樹） ---------- */
  function buildStatics() {
    const list = [];
    const { cols, rows, maze } = G;
    const T = 0.075, WH = 0.3;
    const hedge = PAL.hedge;
    const wallX = (x, y0, y1) => list.push({ key: (y0 + y1) / 2 - x, draw: () => drawHedge(x - T, y0 - T, x + T, y1 + T, WH) });
    const wallY = (y, x0, x1) => list.push({ key: y - (x0 + x1) / 2, draw: () => drawHedge(x0 - T, y - T, x1 + T, y + T, WH) });

    for (let y = -1; y <= rows; y++) { wallX(0, y, y + 1); wallX(cols, y, y + 1); }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x < cols - 1 && !maze.openE[y][x]) wallX(x + 1, y, y + 1);
        if (y < rows - 1 && !maze.openS[y][x]) wallY(y + 1, x, x + 1);
      }
    }
    // 出發區、獎品區的低矮分隔柱
    for (let x = 1; x < cols; x++) {
      list.push({ key: rows + 0.5 - x, draw: () => drawBox(x - 0.035, rows + 0.14, x + 0.035, rows + 0.9, 0, 0.12, '#FFFFFF') });
      list.push({ key: -0.5 - x, draw: () => drawBox(x - 0.035, -0.92, x + 0.035, -0.14, 0, 0.12, PAL.gold) });
    }
    // 獎品盒（狀態會變，但位置固定）
    for (let c = 0; c < cols; c++) list.push({ key: PRIZE_Y - (c + 0.5), draw: () => drawGift(c) });

    // 樹（兩端與獎品區後方兩側）
    const r = LR.Maze.rng(G.seed ^ 0x5bd1e995);
    const b = G.bounds;
    const addTree = (x, y) => {
      const s = 0.8 + r() * 0.45;
      const hue = r();
      list.push({ key: y - x, draw: () => drawTree(x, y, s, hue) });
    };
    for (let y = b.y0 + 0.5; y < b.y1 - 0.3; y += 0.95) {
      addTree(b.x0 + 0.45 + r() * 0.25, y + r() * 0.3);
      addTree(b.x1 - 0.55 - r() * 0.25, y + r() * 0.3);
    }
    for (let x = b.x0 + 1.4; x < 3.5; x += 1.0) addTree(x + r() * 0.3, b.y0 + 0.5 + r() * 0.3);
    for (let x = cols - 3.5; x < b.x1 - 1.2; x += 1.0) addTree(x + r() * 0.3, b.y0 + 0.5 + r() * 0.3);

    list.sort((a, b2) => a.key - b2.key);
    return list;
  }

  function drawHedge(x0, y0, x1, y1, h) {
    drawBox(x0, y0, x1, y1, 0, h, PAL.hedge, 0.16);
    // 頂部亮邊，增加微縮模型質感
    const a = P(x0, y1, h), b = P(x1, y1, h), c = P(x0, y0, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(c[0], c[1]); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }

  function drawTree(x, y, s, hue) {
    drawBox(x - 0.05, y - 0.05, x + 0.05, y + 0.05, 0, 0.3 * s, '#8B5E3C');
    const green = hue < 0.33 ? '#4FAE62' : hue < 0.66 ? '#5DBB6B' : '#3E9C59';
    const p1 = P(x, y, 0.48 * s);
    const rad = 17 * s;
    const sh = P(x, y, 0);
    ctx.fillStyle = 'rgba(30,50,30,0.18)';
    ctx.beginPath(); ctx.ellipse(sh[0], sh[1], rad * 0.9, rad * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = shade(green, -0.15);
    ctx.beginPath(); ctx.arc(p1[0], p1[1], rad, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = green;
    ctx.beginPath(); ctx.arc(p1[0] - rad * 0.18, p1[1] - rad * 0.22, rad * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = shade(green, 0.3);
    ctx.beginPath(); ctx.arc(p1[0] - rad * 0.35, p1[1] - rad * 0.42, rad * 0.32, 0, Math.PI * 2); ctx.fill();
  }

  /* ---------- 獎品盒 ---------- */
  function drawGift(col) {
    const prize = col + 1;
    const cx = col + 0.5, cy = PRIZE_Y, s = 0.24, h = 0.34;
    const claimed = V.claimedPrizes.has(prize);
    const isTarget = V.highlightPrize === prize;
    const base = PAL.giftColors[col % PAL.giftColors.length];
    const color = claimed && !isTarget ? PAL.claimed : base;
    const ribbon = claimed && !isTarget ? '#E6E7EC' : '#FFF6DF';

    if (isTarget) {
      const g = P(cx, cy, 0);
      const pulse = 0.75 + 0.25 * Math.sin(V.time * 5);
      const grad = ctx.createRadialGradient(g[0], g[1], 4, g[0], g[1], 80);
      grad.addColorStop(0, `rgba(255,214,90,${0.85 * pulse})`);
      grad.addColorStop(1, 'rgba(255,214,90,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(g[0], g[1], 80, 40, 0, 0, Math.PI * 2); ctx.fill();
    }

    drawBox(cx - s, cy - s, cx + s, cy + s, 0, h, color);
    // 盒身緞帶
    poly(ctx, [P(cx - 0.05, cy + s, 0), P(cx + 0.05, cy + s, 0), P(cx + 0.05, cy + s, h), P(cx - 0.05, cy + s, h)], shade(ribbon, faceK(0, 1) * 0.6));
    poly(ctx, [P(cx - s, cy - 0.05, 0), P(cx - s, cy + 0.05, 0), P(cx - s, cy + 0.05, h), P(cx - s, cy - 0.05, h)], shade(ribbon, faceK(-1, 0) * 0.6));

    let lidZ = h - 0.05;
    let opened = claimed;
    if (claimed) {
      const k = isTarget ? easeOutBack(Math.min(1, V.revealT / 0.7)) : 1;
      lidZ += 0.38 * k;
      // 盒內（深色）
      poly(ctx, [P(cx - s, cy - s, h), P(cx + s, cy - s, h), P(cx + s, cy + s, h), P(cx - s, cy + s, h)], shade(color, -0.55));
    }
    const ls = s + 0.035;
    drawBox(cx - ls, cy - ls, cx + ls, cy + ls, lidZ, lidZ + 0.09, color, 0.18);
    const zt = lidZ + 0.09;
    poly(ctx, [P(cx - 0.05, cy - ls, zt), P(cx + 0.05, cy - ls, zt), P(cx + 0.05, cy + ls, zt), P(cx - 0.05, cy + ls, zt)], ribbon);
    poly(ctx, [P(cx - ls, cy - 0.05, zt), P(cx + ls, cy - 0.05, zt), P(cx + ls, cy + 0.05, zt), P(cx - ls, cy + 0.05, zt)], ribbon);
    const bow = P(cx, cy, zt);
    ctx.fillStyle = shade(ribbon, -0.08);
    ctx.beginPath(); ctx.ellipse(bow[0] - 6, bow[1] - 4, 7, 5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bow[0] + 6, bow[1] - 4, 7, 5, 0.4, 0, Math.PI * 2); ctx.fill();

    if (isTarget && opened) {
      // 光柱
      const g = P(cx, cy, h);
      const a = Math.min(1, V.revealT / 0.5) * (0.65 + 0.2 * Math.sin(V.time * 4));
      const grad = ctx.createLinearGradient(0, g[1], 0, g[1] - 260);
      grad.addColorStop(0, `rgba(255,236,150,${a})`);
      grad.addColorStop(1, 'rgba(255,236,150,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(g[0] - 20, g[1]);
      ctx.lineTo(g[0] - 46, g[1] - 260);
      ctx.lineTo(g[0] + 46, g[1] - 260);
      ctx.lineTo(g[0] + 20, g[1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

  /* ---------- 賽車與小車手 ---------- */
  function drawCar(car) {
    const { x, y, color } = car;
    const ux = car.dx, uy = car.dy, vx = -uy, vy = ux;
    const sp = P(x, y, 0);
    const selected = V.selected === car.driver && (V.phase === 'selected');
    const active = V.activeDriver === car.driver;

    if (selected || active) {
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 6);
      ctx.save();
      ctx.strokeStyle = `rgba(255,200,60,${0.65 + 0.35 * pulse})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(sp[0], sp[1], 34 + pulse * 6, 17 + pulse * 3, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,100,0.28)';
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(30,35,45,0.24)';
    ctx.beginPath(); ctx.ellipse(sp[0], sp[1] + 2, 25, 13, 0, 0, Math.PI * 2); ctx.fill();

    const wheel = '#2A2D38';
    for (const a of [0.2, -0.2]) for (const b of [0.17, -0.17]) {
      drawOBox(x + ux * a + vx * b, y + uy * a + vy * b, ux, uy, 0.085, 0.045, 0, 0.11, wheel, 0.08);
    }
    drawOBox(x, y, ux, uy, 0.31, 0.155, 0.045, 0.15, color);
    // 前翼
    drawOBox(x + ux * 0.31, y + uy * 0.31, ux, uy, 0.045, 0.2, 0.03, 0.075, '#FFFFFF', 0.05);
    // 車頂賽車條紋
    const zt = 0.151;
    poly(ctx, [
      P(x + ux * 0.3 + vx * 0.04, y + uy * 0.3 + vy * 0.04, zt), P(x + ux * 0.3 - vx * 0.04, y + uy * 0.3 - vy * 0.04, zt),
      P(x - ux * 0.3 - vx * 0.04, y - uy * 0.3 - vy * 0.04, zt), P(x - ux * 0.3 + vx * 0.04, y - uy * 0.3 + vy * 0.04, zt),
    ], 'rgba(255,255,255,0.85)');

    const spoiler = () => {
      drawOBox(x - ux * 0.27, y - uy * 0.27, ux, uy, 0.02, 0.02, 0.15, 0.2, '#30333E');
      drawOBox(x - ux * 0.27, y - uy * 0.27, ux, uy, 0.05, 0.2, 0.2, 0.245, shade(color.startsWith('#') ? color : '#888888', -0.25));
    };
    const helmet = () => {
      const hp = P(x - ux * 0.02, y - uy * 0.02, 0.24);
      const r = 9;
      const g = ctx.createRadialGradient(hp[0] - 3, hp[1] - 4, 1, hp[0], hp[1], r);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(1, '#D9DDE6');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(hp[0], hp[1], r, Math.PI * 1.05, Math.PI * 1.95); ctx.lineTo(hp[0], hp[1] - 2); ctx.fill();
      const f = P(x + ux, y + uy, 0), o = P(x, y, 0);
      let sx = f[0] - o[0], sy = f[1] - o[1];
      const l = Math.hypot(sx, sy) || 1; sx /= l; sy /= l;
      ctx.fillStyle = '#1F2A44';
      ctx.beginPath(); ctx.ellipse(hp[0] + sx * 4.5, hp[1] + sy * 3 + 1, 5, 3.2, Math.atan2(sy, sx), 0, Math.PI * 2); ctx.fill();
    };
    if (ux - uy > 0) { helmet(); spoiler(); } else { spoiler(); helmet(); }
  }

  /* ---------- 地板（離屏預繪） ---------- */
  function buildFloor(drawnDrivers) {
    const { cols, rows, bounds: b } = G;
    const corners = [P(b.x0, b.y0, 0), P(b.x1, b.y0, 0), P(b.x1, b.y1, 0), P(b.x0, b.y1, 0), P(b.x0, b.y1, -SLAB), P(b.x1, b.y1, -SLAB)];
    const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
    const padPx = 90;
    const box = { x: Math.min(...xs) - padPx, y: Math.min(...ys) - padPx, w: 0, h: 0 };
    box.w = Math.max(...xs) + padPx - box.x;
    box.h = Math.max(...ys) + padPx - box.y;
    const FS = 2;
    const cv = G.floor || document.createElement('canvas');
    cv.width = Math.ceil(box.w * FS);
    cv.height = Math.ceil(box.h * FS);
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(FS, 0, 0, FS, -box.x * FS, -box.y * FS);

    // 底座陰影
    c.save();
    c.shadowColor = 'rgba(40,60,70,0.35)';
    c.shadowBlur = 70;
    c.shadowOffsetY = 36;
    poly(c, [P(b.x0, b.y0, 0), P(b.x1, b.y0, 0), P(b.x1, b.y1, 0), P(b.x1, b.y1, -SLAB), P(b.x0, b.y1, -SLAB), P(b.x0, b.y0, -SLAB)], 'rgba(0,0,0,0.25)');
    c.restore();
    // 底座側面（木頭）
    poly(c, [P(b.x0, b.y0, 0), P(b.x0, b.y1, 0), P(b.x0, b.y1, -SLAB), P(b.x0, b.y0, -SLAB)], shade(PAL.slab, -0.08));
    poly(c, [P(b.x0, b.y1, 0), P(b.x1, b.y1, 0), P(b.x1, b.y1, -SLAB), P(b.x0, b.y1, -SLAB)], shade(PAL.slab, -0.24));
    // 木紋細線
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = 2;
    for (const z of [-0.06, -0.3]) {
      c.beginPath();
      let p = P(b.x0, b.y0, z); c.moveTo(p[0], p[1]);
      p = P(b.x0, b.y1, z); c.lineTo(p[0], p[1]);
      p = P(b.x1, b.y1, z); c.lineTo(p[0], p[1]);
      c.stroke();
    }

    // ---- 以下在「地面座標」繪製（仿射轉換成等距） ----
    c.save();
    c.transform(HW, -HH, HW, HH, 0, 0);
    c.fillStyle = PAL.grass;
    c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    const r = LR.Maze.rng(G.seed ^ 0x2545f491);
    c.fillStyle = PAL.grassDot;
    for (let i = 0; i < 900; i++) {
      const gx = b.x0 + r() * (b.x1 - b.x0), gy = b.y0 + r() * (b.y1 - b.y0);
      c.fillRect(gx, gy, 0.05, 0.05);
    }

    // 賽道底板
    const tb = { x0: -0.18, y0: -1.18, x1: cols + 0.18, y1: rows + 1.18 };
    c.fillStyle = PAL.trackBed;
    c.fillRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0);
    // 紅白路緣
    const curbW = 0.1, seg = 0.5;
    const curb = (x0, y0, x1, y1, horizontal) => {
      const len = horizontal ? x1 - x0 : y1 - y0;
      const n = Math.ceil(len / seg);
      for (let i = 0; i < n; i++) {
        c.fillStyle = i % 2 ? PAL.curbWhite : PAL.curbRed;
        if (horizontal) c.fillRect(x0 + i * seg, y0, Math.min(seg, x1 - x0 - i * seg), curbW);
        else c.fillRect(x0, y0 + i * seg, curbW, Math.min(seg, y1 - y0 - i * seg));
      }
    };
    curb(tb.x0, tb.y0, tb.x1, tb.y0, true);
    curb(tb.x0, tb.y1 - curbW, tb.x1, tb.y1, true);
    curb(tb.x0, tb.y0, tb.x0, tb.y1, false);
    curb(tb.x1 - curbW, tb.y0, tb.x1, tb.y1, false);

    // 迷宮地磚
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        c.fillStyle = (x + y) % 2 ? PAL.cellA : PAL.cellB;
        c.fillRect(x + 0.02, y + 0.02, 0.96, 0.96);
      }
    }
    // 出發區
    for (let x = 0; x < cols; x++) {
      const d = x + 1;
      const used = drawnDrivers.has(d);
      const col = LR.carColor(x);
      c.fillStyle = used ? '#E2E2E6' : mix(col, '#FFFFFF', 0.74);
      c.fillRect(x + 0.06, rows + 0.06, 0.88, 0.88);
      c.strokeStyle = used ? '#C9CAD2' : col;
      c.lineWidth = 0.04;
      c.strokeRect(x + 0.08, rows + 0.08, 0.84, 0.84);
      c.save();
      c.translate(x + 0.5, rows + 0.78);
      c.scale(0.01, 0.01);
      c.fillStyle = used ? '#B4B6C0' : shade(col.startsWith('#') ? col : '#888888', -0.25);
      c.font = `800 34px ${C.fonts.number}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(pad(d), 0, 0);
      c.restore();
    }
    // 獎品區
    for (let x = 0; x < cols; x++) {
      c.fillStyle = PAL.prizePad;
      c.fillRect(x + 0.06, -0.94, 0.88, 0.88);
    }
    // 起跑線 / 終點線（棋盤格）
    const checker = (y) => {
      const sq = 0.125;
      for (let i = 0; i * sq < cols; i++) {
        for (let j = 0; j < 2; j++) {
          c.fillStyle = (i + j) % 2 ? '#FFFFFF' : '#2B2F3A';
          c.fillRect(i * sq, y + j * sq * 0.6, sq, sq * 0.6);
        }
      }
    };
    checker(rows - 0.0);
    checker(-0.15);

    // 地面字
    const groundText = (text, x, y, size, color) => {
      c.save();
      c.translate(x, y);
      c.scale(0.01, 0.01);
      c.fillStyle = color;
      c.font = `900 ${size}px ${C.fonts.ui}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 0, 0);
      c.restore();
    };
    groundText('START  ▸  起跑區', cols / 2, rows + 1 + G.M * 0.55, 72, 'rgba(255,255,255,0.9)');
    groundText('GOAL  ▸  獎品區', cols / 2, -1 - G.M * 0.5, 72, 'rgba(255,255,255,0.9)');
    c.restore();

    G.floor = cv;
    G.floorBox = box;
  }

  /* ---------- 鏡頭（focus 由 main 每幀指定） ---------- */
  const camS = { x: 0, y: 0, zoom: 1 };
  let base = { x: 0, y: 0, zoom: 1 };
  function computeBase() {
    const b = boardBox();
    const f = C.camera.fit;
    const zoom = Math.min(f.w / b.w, f.h / b.h);
    base = { x: b.x + b.w / 2 - f.offsetX / zoom, y: b.y + b.h / 2 - f.offsetY / zoom, zoom };
  }
  function targetFor(spec) {
    const cc = C.camera;
    spec = spec || { mode: 'overview' };
    if (spec.mode === 'select') {
      const p = P(spec.x, spec.y, 0);
      return { x: base.x + (p[0] - base.x) * 0.3, y: base.y + (p[1] - base.y) * 0.3, zoom: base.zoom * cc.selectZoom };
    }
    if (spec.mode === 'start' || spec.mode === 'follow') {
      const la = spec.mode === 'follow' ? cc.lookahead : 0.6;
      const p = P(spec.x + spec.dx * la, spec.y + spec.dy * la, 0.2);
      return { x: p[0], y: p[1], zoom: base.zoom * cc.raceZoom };
    }
    if (spec.mode === 'reveal') {
      const zoom = base.zoom * cc.revealZoom;
      const p = P(spec.prize - 0.5, PRIZE_Y + 0.2, 0.4);
      return { x: p[0], y: p[1], zoom };
    }
    return { x: base.x, y: base.y, zoom: base.zoom };
  }
  function snap(spec) { const t = targetFor(spec); camS.x = t.x; camS.y = t.y; camS.zoom = t.zoom; }
  function updateCamera(spec, dt) {
    const t = targetFor(spec);
    const k = 1 - Math.exp(-C.camera.smoothing * dt);
    const kz = 1 - Math.exp(-C.camera.zoomSmoothing * dt);
    camS.x += (t.x - camS.x) * k;
    camS.y += (t.y - camS.y) * k;
    camS.zoom += (t.zoom - camS.zoom) * kz;
  }
  function prizeScreen(prize) { return toScreen(P(prize - 0.5, PRIZE_Y, 0.5)); }

  /* ---------- 每幀繪製 ---------- */
  function draw(view, dt) {
    if (!G.camReady) { computeBase(); snap({ mode: 'overview' }); G.camReady = true; }
    updateCamera(view.focus, dt || 0);
    view.cam = camS;
    view.baseZoom = base.zoom;
    V = view;
    const cam = view.cam;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const z = cam.zoom * rs;
    ctx.setTransform(z, 0, 0, z, rs * W / 2 - cam.x * z, rs * H / 2 - cam.y * z);
    if (G.floor) ctx.drawImage(G.floor, G.floorBox.x, G.floorBox.y, G.floorBox.w, G.floorBox.h);

    // 動態物件依深度合併繪製
    const dyn = view.cars.map((car) => ({ key: car.y - car.x, car }));
    dyn.sort((a, b) => a.key - b.key);
    const st = G.statics;
    let i = 0, j = 0;
    while (i < st.length || j < dyn.length) {
      if (j >= dyn.length || (i < st.length && st[i].key <= dyn[j].key)) { st[i].draw(); i++; }
      else { drawCar(dyn[j].car); j++; }
    }

    drawLabels();
  }

  function toScreen(p) {
    const z = V.cam.zoom;
    return [(p[0] - V.cam.x) * z + W / 2, (p[1] - V.cam.y) * z + H / 2];
  }

  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  /* ---------- 編號牌（螢幕座標） ---------- */
  function labelScale() {
    return Math.max(0.9, Math.min(1.5, Math.sqrt(V.cam.zoom / V.baseZoom)));
  }

  function drawLabels() {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    const ls = labelScale();
    const { cols } = G;
    V.flagHits = [];

    // 獎品編號牌
    for (let col = 0; col < cols; col++) {
      const prize = col + 1;
      const cx = col + 0.5;
      const claimed = V.claimedPrizes.has(prize);
      const isTarget = V.highlightPrize === prize;
      // 揭曉中的獎品牌升高，避免被車手旗號擋住
      const zl = isTarget ? 2.3 : col % 2 ? 1.55 : 0.98;
      const top = toScreen(P(cx, PRIZE_Y, zl));
      const bot = toScreen(P(cx, PRIZE_Y, 0.48));
      if (top[0] < -80 || top[0] > W + 80 || top[1] < -80 || top[1] > H + 80) continue;
      ctx.strokeStyle = claimed && !isTarget ? 'rgba(120,124,140,0.6)' : 'rgba(150,100,20,0.75)';
      ctx.lineWidth = 2 * ls;
      ctx.beginPath(); ctx.moveTo(bot[0], bot[1]); ctx.lineTo(top[0], top[1]); ctx.stroke();

      const s = isTarget ? ls * (1.35 + 0.06 * Math.sin(V.time * 6)) : ls;
      const w = 48 * s, h = 36 * s;
      const x = top[0] - w / 2, y = top[1] - h;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 6 * s;
      ctx.shadowOffsetY = 2 * s;
      rrect(x, y, w, h, 9 * s);
      ctx.fillStyle = claimed && !isTarget ? '#D7D9E0' : isTarget ? '#FFD34D' : '#FFFFFF';
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = claimed && !isTarget ? '#AEB1BC' : PAL.gold;
      rrect(x, y, w, h, 9 * s);
      ctx.stroke();
      ctx.fillStyle = claimed && !isTarget ? '#8A8E9B' : PAL.ink;
      ctx.font = `800 ${24 * s}px ${C.fonts.number}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad(prize), top[0], y + h / 2 + 1 * s);
      if (claimed && !isTarget) {
        // 右上角小標：由哪位車手抽中
        const d = V.prizeOwner[prize];
        if (d) {
          const bx = x + w - 2 * s, by = y + 2 * s, br = 10 * s;
          ctx.fillStyle = LR.carColor(d - 1);
          ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `800 ${11 * s}px ${C.fonts.number}`;
          ctx.fillText(pad(d), bx, by + 0.5 * s);
        }
      }
    }

    // 車手旗號
    const showFlag = (car) => car.status !== 'done' || V.activeDriver === car.driver;
    const flagCars = V.cars.filter(showFlag);
    // 被選中 / 行駛中的車最後畫（蓋在最上層）
    flagCars.sort((a, b) => (a.driver === V.activeDriver || a.driver === V.selected) - (b.driver === V.activeDriver || b.driver === V.selected));
    for (const car of flagCars) {
      const isSel = V.selected === car.driver || V.activeDriver === car.driver;
      const parked = car.status === 'parked';
      const zl = parked && !isSel ? (car.col % 2 ? 1.38 : 0.84) : car.status === 'done' ? 0.75 : 1.05;
      const bob = isSel ? Math.sin(V.time * 5) * 4 : 0;
      const top = toScreen(P(car.x, car.y, zl));
      top[1] += bob;
      const bot = toScreen(P(car.x, car.y, 0.3));
      if (top[0] < -80 || top[0] > W + 80 || top[1] < -80 || top[1] > H + 80) continue;
      const dim = V.phase === 'selected' && !isSel ? 0.55 : 1;
      const s = isSel ? ls * 1.45 : ls;
      const w = 50 * s, h = 34 * s;
      const x = top[0] - w / 2, y = top[1] - h;
      ctx.globalAlpha = dim;
      ctx.strokeStyle = 'rgba(40,44,60,0.55)';
      ctx.lineWidth = 2 * ls;
      ctx.beginPath(); ctx.moveTo(bot[0], bot[1]); ctx.lineTo(top[0], top[1]); ctx.stroke();
      ctx.save();
      ctx.shadowColor = isSel ? 'rgba(255,190,40,0.9)' : 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = isSel ? 18 : 6 * s;
      ctx.shadowOffsetY = isSel ? 0 : 2 * s;
      rrect(x, y, w, h, 8 * s);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
      // 左側色條
      ctx.save();
      rrect(x, y, w, h, 8 * s);
      ctx.clip();
      ctx.fillStyle = car.color;
      ctx.fillRect(x, y, 9 * s, h);
      ctx.restore();
      ctx.lineWidth = (isSel ? 4 : 2.5) * s;
      ctx.strokeStyle = isSel ? '#FFC21A' : car.color;
      rrect(x, y, w, h, 8 * s);
      ctx.stroke();
      ctx.fillStyle = PAL.ink;
      ctx.font = `800 ${22 * s}px ${C.fonts.number}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad(car.driver), top[0] + 4 * s, y + h / 2 + 1 * s);
      ctx.globalAlpha = 1;
      if (parked) V.flagHits.push({ driver: car.driver, x: top[0], y: y + h / 2, car: toScreen(P(car.x, car.y, 0.1)), r: 30 * s });
    }
  }

  /* 點擊判定：回傳被點到的車手編號（只限停在起跑區的車） */
  function hitTest(sx, sy) {
    if (!V || !V.flagHits) return null;
    let best = null, bd = 1e9;
    for (const h of V.flagHits) {
      const d1 = Math.hypot(sx - h.x, sy - h.y);
      const d2 = Math.hypot(sx - h.car[0], sy - h.car[1]);
      const d = Math.min(d1, d2);
      if (d < h.r + 6 && d < bd) { bd = d; best = h.driver; }
    }
    return best;
  }

  /* 世界座標 → 投影座標（給鏡頭用） */
  function project(x, y, z) { return P(x, y, z); }
  function projectToScreen(x, y, z) { return toScreen(P(x, y, z)); }

  function refresh(drawnDrivers) { buildFloor(drawnDrivers); }
  function snapTo(spec) { if (!G.camReady) { computeBase(); G.camReady = true; } snap(spec); }

  return { kind: '2d', init: (o) => init(o.labels), setScale, setup, refresh, draw, hitTest, snap: snapTo, prizeScreen, project, projectToScreen, PRIZE_Y };
})();
