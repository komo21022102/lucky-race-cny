/* ==========================================================
 * 3D 場景（Three.js r147，本機檔案，可離線）
 *  - 尾牙過年插畫版：暖黃地面、紅色底座、金幣堆、燈籠、梅花樹、年桔、紅瓦小廟
 *  - 所有模型以程式產生（每台車可上不同顏色，也不需載入外部模型檔）
 *  - 編號牌畫在上層 2D Canvas，確保投影時清楚
 *
 * 座標對應：遊戲 (x, y) → three (X = x, Z = y)，Y 朝上
 * ========================================================== */
window.LR = window.LR || {};

LR.Render3D = (function () {
  'use strict';
  const C = LR.CONFIG, PAL = C.palette, P3 = C.palette3d, pad = LR.pad;
  let W = 1920, H = 1080;     // 舞台尺寸（直式手機版會切成 1080×1920）
  let PORTRAIT = false;
  const D2R = Math.PI / 180;
  const GIFT_Z = -0.56;
  const PPU = 128;              // 地面貼圖：每格像素
  const CAM = Object.assign({
    yaw: 0, pitch: 50, fov: 30,
    offsetX: 0, offsetZ: 0,
    fit: { w: 1840, h: 900, cx: 960, cy: 520 },
    selectDist: 0.88, startDist: 0.5, followDist: 0.42, revealDist: 0.34,
    lookahead: 1.1, smoothing: 2.6, zoomSmoothing: 1.8, shadowMap: 2048,
    // 倒數近照：從車頭斜前方拍車子與編號
    closeup: { dist: 2.5, pitch: 20, angle: 24, height: 0.6, side: 0.6, fov: 34 },
    // 衝刺：車尾追車視角
    chase: { dist: 3.6, pitch: 27, height: 0.4, lookahead: 0.8, fov: 42, turnSmoothing: 1.5, follow: 5 },
    angleSmoothing: 2.2,
    // 主畫面可由使用者拖曳調整的範圍
    userYaw: [-70, 70], userPitch: [24, 78], userZoom: [0.55, 1.5],
    sway: 1.6,         // 待機時鏡頭緩慢擺動的幅度（度），0 = 不擺動
  }, C.camera3d || {});
  // 合併巢狀設定（config 只寫部分欄位時保留預設值）
  ['closeup', 'chase'].forEach((k) => { if (C.camera3d && C.camera3d[k]) CAM[k] = Object.assign({}, CAM[k], C.camera3d[k]); });
  // 橫式（原本）設定的備份；直式時再疊上 camera3d.portrait 的覆寫值
  const CAM_LAND = JSON.parse(JSON.stringify(CAM));
  function applyCamLayout() {
    const P = (C.camera3d && C.camera3d.portrait) || {};
    const L = JSON.parse(JSON.stringify(CAM_LAND));
    Object.keys(CAM).forEach((k) => delete CAM[k]);
    Object.assign(CAM, L);
    if (PORTRAIT) {
      Object.keys(P).forEach((k) => {
        if (k === 'closeup' || k === 'chase' || k === 'fit') CAM[k] = Object.assign({}, CAM[k], P[k]);
        else CAM[k] = P[k];
      });
    }
  }

  /* 使用者視角（拖曳／滾輪），存在 localStorage */
  const VIEW_KEY = (C.storagePrefix || 'luckyRace.v1') + '.view';
  const user = { yaw: 0, pitch: 0, zoom: 1 };
  try { Object.assign(user, JSON.parse(localStorage.getItem(VIEW_KEY) || '{}')); } catch (e) { /* 忽略 */ }
  let saveTimer = null;
  function saveView() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(user)); } catch (e) { /* 忽略 */ } }, 300); }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function clampUser() {
    user.yaw = clamp(user.yaw, CAM.userYaw[0] - CAM.yaw, CAM.userYaw[1] - CAM.yaw);
    user.pitch = clamp(user.pitch, CAM.userPitch[0] - CAM.pitch, CAM.userPitch[1] - CAM.pitch);
    user.zoom = clamp(user.zoom, CAM.userZoom[0], CAM.userZoom[1]);
  }
  clampUser();
  function orbit(dYaw, dPitch) { user.yaw += dYaw; user.pitch += dPitch; clampUser(); saveView(); }
  function zoomBy(f) { user.zoom *= f; clampUser(); saveView(); }
  function resetView() { user.yaw = 0; user.pitch = 0; user.zoom = 1; saveView(); }
  let clock = 0;
  let speedK = 0;          // 0～1：目前衝刺車速（給 FOV、速度線、揚塵用）
  const streaks = [];      // 速度線

  let glCanvas, lctx, labelCanvas, renderer, camera, rs = 1;
  let scene = null, G = null, V = null;
  const cam = { tx: 0, ty: 0, tz: 0, dist: 30, yaw: 0, pitch: 50, fov: 30 };
  const base = { tx: 0, tz: 0, dist: 30 };
  let v3 = null;

  function supported() {
    try {
      if (!window.THREE) return false;
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }

  /* ---------- 材質 / 幾何快取 ---------- */
  let matCache = new Map();
  function mat(color, opt) {
    const key = color + JSON.stringify(opt || {});
    let m = matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.82, metalness: 0, flatShading: true }, opt || {}));
      matCache.set(key, m);
    }
    return m;
  }
  function mesh(geo, material, x, y, z, cast) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = cast !== false;
    m.receiveShadow = true;
    return m;
  }

  let GEO = null, SG = null;
  function buildGeometries() {
    const wheel = new THREE.CylinderGeometry(0.075, 0.075, 0.075, 10);
    wheel.rotateX(Math.PI / 2);
    const bow = new THREE.TorusGeometry(0.075, 0.028, 6, 14);
    SG = {   // 小羊用的單位幾何（以 scale 調整大小）
      ball: new THREE.SphereGeometry(1, 10, 8),
      puff: new THREE.IcosahedronGeometry(1, 1),
      ring: new THREE.TorusGeometry(0.05, 0.012, 6, 16),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
      cone: new THREE.ConeGeometry(1, 1, 8),
      box: new THREE.BoxGeometry(1, 1, 1),
    };
    GEO = {
      chassis: new THREE.BoxGeometry(0.46, 0.07, 0.15),
      nose: new THREE.BoxGeometry(0.2, 0.05, 0.09),
      pods: new THREE.BoxGeometry(0.22, 0.07, 0.3),
      cover: new THREE.BoxGeometry(0.17, 0.08, 0.12),
      fwing: new THREE.BoxGeometry(0.06, 0.02, 0.36),
      rwing: new THREE.BoxGeometry(0.08, 0.025, 0.34),
      pylon: new THREE.BoxGeometry(0.03, 0.09, 0.03),
      wheel,
      helmet: new THREE.SphereGeometry(0.058, 10, 8),
      visor: new THREE.BoxGeometry(0.03, 0.026, 0.075),
      giftBox: new THREE.BoxGeometry(0.44, 0.34, 0.44),
      giftRibA: new THREE.BoxGeometry(0.1, 0.345, 0.446),
      giftRibB: new THREE.BoxGeometry(0.446, 0.345, 0.1),
      lid: new THREE.BoxGeometry(0.5, 0.1, 0.5),
      lidRibA: new THREE.BoxGeometry(0.1, 0.104, 0.506),
      lidRibB: new THREE.BoxGeometry(0.506, 0.104, 0.1),
      bow,
    };
  }

  /* ---------- 模型：小羊車手（16 種造型，設定在 sheep.js / config.js） ---------- */
  function makeSheep(sp) {
    const g = new THREE.Group();
    const wool = mat(sp.wool, { roughness: 0.95 }), face = mat(sp.face), pink = mat('#EE9AA8');
    const eye = mat(sp.face === '#3B2B27' ? '#FFF4DC' : '#2A1C19');
    const red = mat('#C8323A'), gold = mat('#E7B64A', { roughness: 0.45, metalness: 0.2 }), green = mat('#3F7D4E');
    const ball = (r, m, x, y, z, sx, sy, sz, par) => { const o = mesh(SG.ball, m, x, y, z); o.scale.set(r * (sx || 1), r * (sy || 1), r * (sz || 1)); (par || g).add(o); return o; };
    // 身體：一團羊毛
    const body = new THREE.Group(); g.add(body);
    [[-0.03, 0.2, 0, 0.075], [0.02, 0.21, 0.045, 0.06], [0.02, 0.21, -0.045, 0.06], [-0.08, 0.2, 0, 0.06], [-0.02, 0.25, 0, 0.06]].forEach(([x, y, z, r]) => {
      const o = mesh(SG.puff, wool, x, y, z); o.scale.setScalar(r); o.rotation.set(x * 9, z * 7, y * 5); body.add(o);
    });
    // 頭
    const head = new THREE.Group(); head.position.set(0.085, 0.3, 0); g.add(head);
    ball(0.06, face, 0.01, 0, 0, 0.9, 1.05, 0.92, head);
    [[-0.005, 0.05, 0, 0.032], [-0.02, 0.045, 0.025, 0.026], [-0.02, 0.045, -0.025, 0.026], [0.012, 0.042, 0.012, 0.022], [0.012, 0.042, -0.012, 0.022]].forEach(([x, y, z, r]) => { const o = mesh(SG.puff, wool, x, y, z); o.scale.setScalar(r); head.add(o); });
    const ears = [];
    for (const side of [1, -1]) {
      const ear = new THREE.Group(); ear.position.set(-0.005, 0.015, side * 0.055); head.add(ear);
      ball(0.035, face, 0, 0, side * 0.02, 0.5, 0.32, 1, ear);
      ears.push(ear);
      ball(0.0095, eye, 0.058, 0.01, side * 0.022, 0.6, 1.2, 1, head);
      ball(0.012, pink, 0.052, -0.016, side * 0.036, 0.4, 0.7, 1, head);
    }
    // 配件
    const A = sp.acc;
    if (A === 'scarf' || A === 'scarfGreen') { const t = mesh(SG.ring, A === 'scarf' ? red : green, 0.06, 0.255, 0); t.rotation.set(Math.PI / 2, 0.5, 0); t.scale.setScalar(1.1); g.add(t); }
    if (A === 'hat') { const cap = mesh(SG.cyl, red, -0.005, 0.08, 0); cap.scale.set(0.042, 0.05, 0.042); head.add(cap); const brim = mesh(SG.box, gold, 0, 0.058, 0); brim.scale.set(0.1, 0.012, 0.11); head.add(brim); for (const sd of [1, -1]) { const w = mesh(SG.box, gold, 0, 0.09, sd * 0.07); w.scale.set(0.02, 0.012, 0.05); w.rotation.x = sd * 0.4; head.add(w); } }
    if (A === 'flower') { for (let k = 0; k < 5; k++) { const a = k * 1.2566; ball(0.012, pink, -0.005 + Math.cos(a) * 0.014, 0.06 + Math.sin(a) * 0.014, 0.04, 1, 1, 0.6, head); } ball(0.009, gold, -0.005, 0.06, 0.046, 1, 1, 1, head); }
    if (A === 'bow') { for (const sd of [1, -1]) { const c = mesh(SG.cone, red, -0.005, 0.075, sd * 0.02); c.scale.set(0.018, 0.03, 0.018); c.rotation.x = sd * Math.PI / 2; head.add(c); } ball(0.01, red, -0.005, 0.075, 0, 1, 1, 1, head); }
    if (A === 'headband') { const t = mesh(SG.ring, red, 0, 0.03, 0); t.rotation.x = Math.PI / 2; t.scale.set(1.05, 1.05, 0.6); head.add(t); ball(0.013, gold, 0.055, 0.04, 0, 0.6, 1, 1, head); }
    if (A === 'crown') { const c = mesh(SG.cyl, gold, -0.005, 0.085, 0); c.scale.set(0.035, 0.025, 0.035); head.add(c); for (let k = 0; k < 5; k++) { const a = k * 1.2566; const sp2 = mesh(SG.cone, gold, -0.005 + Math.cos(a) * 0.03, 0.105, Math.sin(a) * 0.03); sp2.scale.set(0.01, 0.02, 0.01); head.add(sp2); } }
    if (A === 'glasses') { for (const sd of [1, -1]) { const r = mesh(SG.ring, gold, 0.062, 0.01, sd * 0.022); r.rotation.y = Math.PI / 2; r.scale.setScalar(0.32); head.add(r); } }
    if (A === 'beanie') { ball(0.05, red, -0.005, 0.05, 0, 1, 0.75, 1, head); ball(0.016, mat('#FFF4DC'), -0.005, 0.095, 0, 1, 1, 1, head); }
    if (A === 'horns') { for (const sd of [1, -1]) { const h = mesh(SG.ring, gold, -0.01, 0.03, sd * 0.06); h.scale.setScalar(0.45); head.add(h); } }
    if (A === 'bell') { const t = mesh(SG.ring, red, 0.06, 0.255, 0); t.rotation.set(Math.PI / 2, 0.5, 0); g.add(t); ball(0.016, gold, 0.1, 0.235, 0, 1, 1, 1); }
    if (A === 'goggles') { const t = mesh(SG.ring, mat('#5E2A25'), 0, 0.03, 0); t.rotation.x = Math.PI / 2; t.scale.set(1.05, 1.05, 0.5); head.add(t); for (const sd of [1, -1]) ball(0.014, mat('#BFE0E8'), 0.05, 0.035, sd * 0.02, 0.6, 1, 1, head); }
    if (A === 'coin') { const c = mesh(SG.cyl, gold, 0.1, 0.23, 0); c.rotation.z = Math.PI / 2; c.scale.set(0.022, 0.006, 0.022); g.add(c); }
    if (A === 'sprout') { const st = mesh(SG.box, green, -0.005, 0.085, 0); st.scale.set(0.006, 0.03, 0.006); head.add(st); for (const sd of [1, -1]) ball(0.016, mat('#5FA36A'), -0.005, 0.1, sd * 0.014, 0.5, 0.35, 1, head); }
    if (A === 'lantern') { ball(0.018, mat('#C8323A', { emissive: 0x7a1010, emissiveIntensity: 0.4 }), 0, -0.035, 0.085, 1, 1.1, 1, head); }
    if (A === 'hongbao') { const hb = mesh(SG.box, mat('#E04E4A'), 0.13, 0.22, 0.05); hb.scale.set(0.012, 0.06, 0.045); hb.rotation.y = 0.3; g.add(hb); }
    g.userData = { head, ears, body };
    g.scale.setScalar(1.3);
    g.position.set(-0.05, -0.05, 0);
    return g;
  }

  /* ---------- 模型：賽車 ---------- */
  function makeCar(color, driver) {
    const g = new THREE.Group();
    const body = mat(color), white = mat('#FFFFFF'), dark = mat('#2A2D36');
    g.add(mesh(GEO.chassis, body, 0, 0.075, 0));
    g.add(mesh(GEO.nose, body, 0.3, 0.06, 0));
    g.add(mesh(GEO.pods, body, -0.02, 0.075, 0));
    g.add(mesh(GEO.cover, body, -0.12, 0.14, 0));
    g.add(mesh(GEO.fwing, white, 0.39, 0.035, 0));
    g.add(mesh(GEO.rwing, white, -0.27, 0.2, 0));
    g.add(mesh(GEO.pylon, dark, -0.27, 0.15, 0));
    if (driver && LR.sheepOf) { g.userData.sheep = makeSheep(LR.sheepOf(driver)); g.add(g.userData.sheep); }
    else { g.add(mesh(GEO.helmet, white, 0.03, 0.165, 0)); g.add(mesh(GEO.visor, dark, 0.075, 0.17, 0)); }
    const wheels = [];
    for (const [x, z] of [[0.19, 0.18], [0.19, -0.18], [-0.19, 0.18], [-0.19, -0.18]]) {
      const w = mesh(GEO.wheel, dark, x, 0.075, z);
      wheels.push(w);
      g.add(w);
    }
    Object.assign(g.userData, { wheels });
    g.scale.setScalar(1.05);
    return g;
  }

  /* ---------- 模型：禮物盒 ---------- */
  function makeGift(color, ribbonColor) {
    const g = new THREE.Group();
    const body = mat(color), rib = mat(ribbonColor || '#FFD45A', { roughness: 0.5, metalness: 0.15 });
    const boxParts = [
      mesh(GEO.giftBox, body, 0, 0.17, 0),
      mesh(GEO.giftRibA, rib, 0, 0.17, 0),
      mesh(GEO.giftRibB, rib, 0, 0.17, 0),
    ];
    boxParts.forEach((m) => g.add(m));
    const lid = new THREE.Group();
    lid.position.y = 0.34;
    const lidParts = [
      mesh(GEO.lid, body, 0, 0.05, 0),
      mesh(GEO.lidRibA, rib, 0, 0.05, 0),
      mesh(GEO.lidRibB, rib, 0, 0.05, 0),
    ];
    const b1 = mesh(GEO.bow, rib, -0.06, 0.15, 0); b1.rotation.set(0, Math.PI / 2, 0.55);
    const b2 = mesh(GEO.bow, rib, 0.06, 0.15, 0); b2.rotation.set(0, Math.PI / 2, -0.55);
    lidParts.push(b1, b2);
    lidParts.forEach((m) => lid.add(m));
    g.add(lid);
    g.userData = { lid, bodyMeshes: [boxParts[0], lidParts[0]], ribMeshes: [boxParts[1], boxParts[2], lidParts[1], lidParts[2], b1, b2], body, rib };
    return g;
  }

  /* ---------- 初始化 ---------- */
  function init(opts) {
    glCanvas = opts.gl;
    labelCanvas = opts.labels;
    lctx = labelCanvas.getContext('2d');
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    camera = new THREE.PerspectiveCamera(CAM.fov, W / H, 0.5, 400);
    v3 = new THREE.Vector3();
    glCanvas.style.display = 'block';
  }

  function setScale(s) {
    rs = s;
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(W * s), Math.round(H * s), false);
    labelCanvas.width = Math.round(W * s);
    labelCanvas.height = Math.round(H * s);
  }

  /* 切換舞台尺寸（橫式 1920×1080 ↔ 直式 1080×1920） */
  function setLayout(w, h, portrait) {
    W = w; H = h; PORTRAIT = !!portrait;
    applyCamLayout();
    clampUser();
    if (!camera) return;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    if (G && G.camReady) { computeBase(); snap(V ? V.focus : { mode: 'overview' }); }
  }

  function disposeScene() {
    if (!scene) return;
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    matCache = new Map();
    renderer.renderLists.dispose();
  }

  function setup(opt) {
    disposeScene();
    buildGeometries();
    const M = 2.4;
    const { cols, rows } = opt;
    G = {
      cols, rows, maze: opt.maze, seed: opt.seed, M,
      bounds: { x0: -M, x1: cols + M, y0: -1 - M, y1: rows + 1 + M },
      cars: new Map(), gifts: [], camReady: false, wheelSpin: new Map(),
    };
    scene = new THREE.Scene();
    dust.length = 0; dustGeo = null;
    const r = LR.Maze.rng(opt.seed ^ 0x51ed270b);
    buildLights();
    buildGround();
    buildSlab(r);
    buildMazeDecor(r);
    buildScenery(r);
    buildGifts();
    buildFx();
    computeBase();
    snap({ mode: 'overview' });
    G.camReady = true;
  }

  function buildLights() {
    const { cols, rows } = G;
    scene.add(new THREE.HemisphereLight(P3.hemiSky, P3.hemiGround, P3.hemiIntensity));
    const sun = new THREE.DirectionalLight(P3.sunColor, P3.sunIntensity);
    const cx = cols / 2, cz = rows / 2;
    sun.position.set(cx - 9, 20, cz + 7);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = true;
    const sc = sun.shadow.camera;
    sc.left = -cols / 2 - 5; sc.right = cols / 2 + 5; sc.top = rows / 2 + 9; sc.bottom = -rows / 2 - 9;
    sc.near = 1; sc.far = 60;
    sun.shadow.mapSize.set(CAM.shadowMap, CAM.shadowMap);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);
  }

  /* ---------- 地面（路網畫在高解析貼圖上） ---------- */
  function buildGround() {
    const b = G.bounds;
    const cv = document.createElement('canvas');
    cv.width = Math.round((b.x1 - b.x0) * PPU);
    cv.height = Math.round((b.y1 - b.y0) * PPU);
    G.gcv = cv;
    G.gctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    G.gtex = tex;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0, b.y1 - b.y0), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2);
    plane.receiveShadow = true;
    scene.add(plane);
    drawGround(new Set());
  }

  function drawGround(drawn) {
    const c = G.gctx, b = G.bounds, { cols, rows, maze } = G;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, G.gcv.width, G.gcv.height);
    c.setTransform(PPU, 0, 0, PPU, -b.x0 * PPU, -b.y0 * PPU);

    // 低多邊形草地
    const r = LR.Maze.rng(G.seed ^ 0x2545f491);
    const greens = P3.grass;
    const s = 0.85;
    const nx = Math.ceil((b.x1 - b.x0) / s) + 1, ny = Math.ceil((b.y1 - b.y0) / s) + 1;
    const pts = [];
    for (let j = 0; j <= ny; j++) {
      const row = [];
      for (let i = 0; i <= nx; i++) row.push([b.x0 + i * s + (r() - 0.5) * s * 0.6, b.y0 + j * s + (r() - 0.5) * s * 0.6]);
      pts.push(row);
    }
    const tri = (a, bb, cc) => {
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(bb[0], bb[1]); c.lineTo(cc[0], cc[1]); c.closePath();
      c.fillStyle = greens[(r() * greens.length) | 0];
      c.fill();
      c.strokeStyle = c.fillStyle; c.lineWidth = 0.02; c.stroke();
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      tri(pts[j][i], pts[j][i + 1], pts[j + 1][i]);
      tri(pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]);
    }

    // 外圍沙土帶
    c.fillStyle = P3.sand;
    c.beginPath(); c.roundRect(-0.55, -1.55, cols + 1.1, rows + 3.1, 0.6); c.fill();
    c.fillStyle = P3.grass[0];
    c.fillRect(0, 0, cols, rows);

    // 道路線段
    const segs = [], mazeSegs = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (x < cols - 1 && maze.openE[y][x]) mazeSegs.push([x + 0.5, y + 0.5, x + 1.5, y + 0.5]);
      if (y < rows - 1 && maze.openS[y][x]) mazeSegs.push([x + 0.5, y + 0.5, x + 0.5, y + 1.5]);
    }
    for (let x = 0; x < cols; x++) {
      segs.push([x + 0.5, rows - 0.5, x + 0.5, rows + 0.3]);
      segs.push([x + 0.5, 0.5, x + 0.5, -0.3]);
    }
    const all = mazeSegs.concat(segs);
    const strokeAll = (list, w, color, dash) => {
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.lineWidth = w; c.strokeStyle = color; c.setLineDash(dash || []);
      c.beginPath();
      for (const [x0, y0, x1, y1] of list) { c.moveTo(x0, y0); c.lineTo(x1, y1); }
      c.stroke();
      c.setLineDash([]);
    };
    // 路面：只有深色描邊 + 路面，不畫白色路緣線與中線
    strokeAll(all, 0.6, P3.roadEdge);
    strokeAll(all, 0.52, P3.road);

    // 出發區（柏油停車格）
    c.fillStyle = P3.startLot;
    c.fillRect(-0.1, rows + 0.02, cols + 0.2, 1.0);
    for (let x = 0; x < cols; x++) {
      const used = drawn.has(x + 1);
      const col = used ? '#A88A80' : LR.carColor(x);
      c.strokeStyle = col; c.lineWidth = 0.05;
      c.strokeRect(x + 0.1, rows + 0.14, 0.8, 0.8);
      c.save();
      c.translate(x + 0.5, rows + 0.84); c.scale(0.01, 0.01);
      c.fillStyle = used ? '#A88A80' : '#FFF4DC';
      c.font = `800 22px ${C.fonts.number}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(pad(x + 1), 0, 0);
      c.restore();
    }
    const checker = (y, n) => {
      const sq = 0.11;
      for (let i = 0; i * sq < cols + 0.2; i++) for (let j = 0; j < n; j++) {
        c.fillStyle = (i + j) % 2 ? '#F6D98A' : '#5E2A25';
        c.fillRect(-0.1 + i * sq, y + j * sq, sq, sq);
      }
    };
    checker(rows + 0.02, 1);
    // 前緣紅白路緣
    for (let i = 0; i * 0.3 < cols + 0.2; i++) { c.fillStyle = i % 2 ? P3.curbWhite : P3.curbRed; c.fillRect(-0.1 + i * 0.3, rows + 1.02, 0.3, 0.1); }

    // 獎品區
    c.fillStyle = P3.prizeLot;
    c.fillRect(-0.1, -1.05, cols + 0.2, 1.0);
    for (let x = 0; x < cols; x++) {
      c.fillStyle = P3.prizePad;
      c.fillRect(x + 0.08, -0.97, 0.84, 0.76);
    }
    checker(-0.13, 1);
    for (let i = 0; i * 0.3 < cols + 0.2; i++) { c.fillStyle = i % 2 ? P3.curbWhite : P3.curbRed; c.fillRect(-0.1 + i * 0.3, -1.15, 0.3, 0.1); }

    // 地面大字
    const text = (t, x, y, size) => {
      c.save(); c.translate(x, y); c.scale(0.01, 0.01);
      c.fillStyle = '#B8302E';
      c.font = `900 ${size}px ${C.fonts.ui}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(t, 0, 0);
      c.restore();
    };
    text('START  起跑區', cols / 2, rows + 1.85, 64);
    text('GOAL  獎品區', cols / 2, -1.95, 64);

    // 插畫點綴：外圍散落的小梅花、金幣、點點
    const rr = LR.Maze.rng(G.seed ^ 0x6a09e667);
    const inside = (x, y) => x > -0.7 && x < cols + 0.7 && y > -2.3 && y < rows + 2.3;
    for (let i = 0; i < 260; i++) {
      const x = b.x0 + rr() * (b.x1 - b.x0), y = b.y0 + rr() * (b.y1 - b.y0);
      if (inside(x, y)) continue;
      const k = rr();
      if (k < 0.45) {        // 五瓣小梅花
        const R = 0.05 + rr() * 0.04;
        c.fillStyle = rr() < 0.5 ? '#E9899A' : '#F6B3BE';
        for (let q = 0; q < 5; q++) { const a = q * 1.2566 + rr(); c.beginPath(); c.arc(x + Math.cos(a) * R, y + Math.sin(a) * R, R * 0.75, 0, 6.283); c.fill(); }
        c.fillStyle = '#E7B64A'; c.beginPath(); c.arc(x, y, R * 0.45, 0, 6.283); c.fill();
      } else if (k < 0.7) {  // 金幣
        const R = 0.07 + rr() * 0.04;
        c.fillStyle = '#E7B64A'; c.beginPath(); c.arc(x, y, R, 0, 6.283); c.fill();
        c.fillStyle = '#C98E2E'; c.fillRect(x - R * 0.32, y - R * 0.32, R * 0.64, R * 0.64);
      } else {               // 小點點
        c.fillStyle = rr() < 0.5 ? 'rgba(196,54,47,0.55)' : 'rgba(255,248,230,0.8)';
        c.beginPath(); c.arc(x, y, 0.025 + rr() * 0.02, 0, 6.283); c.fill();
      }
    }
    // 紙張顆粒（像素空間）
    c.setTransform(1, 0, 0, 1, 0, 0);
    const gw = G.gcv.width, gh = G.gcv.height, n = Math.round(gw * gh / 90);
    for (let i = 0; i < n; i++) {
      c.fillStyle = rr() < 0.55 ? 'rgba(90,30,20,0.10)' : 'rgba(255,250,235,0.16)';
      c.fillRect((rr() * gw) | 0, (rr() * gh) | 0, 2, 2);
    }

    G.gtex.needsUpdate = true;
  }

  /* ---------- 底座與岩石邊坡 ---------- */
  function buildSlab(r) {
    const b = G.bounds, D = 1.0;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, D, b.y1 - b.y0), mat(P3.slab));
    slab.position.set((b.x0 + b.x1) / 2, -D / 2 - 0.002, (b.y0 + b.y1) / 2);
    slab.receiveShadow = true;
    scene.add(slab);
    // 岩石
    const spots = [];
    const edge = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / 0.55);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        spots.push([x0 + (x1 - x0) * t + (r() - 0.5) * 0.2, z0 + (z1 - z0) * t + (r() - 0.5) * 0.2]);
      }
    };
    edge(b.x0, b.y1, b.x1, b.y1);
    edge(b.x0, b.y0, b.x0, b.y1);
    edge(b.x1, b.y0, b.x1, b.y1);
    edge(b.x0, b.y0, b.x1, b.y0);
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const im = new THREE.InstancedMesh(geo, mat('#FFFFFF'), spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const rockCols = P3.rocks.map((h) => new THREE.Color(h));
    spots.forEach(([x, z], i) => {
      e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e);
      sc.set(0.28 + r() * 0.22, 0.32 + r() * 0.3, 0.26 + r() * 0.2);
      p.set(x, -0.32 - r() * 0.18, z);
      m4.compose(p, q, sc);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, rockCols[(r() * rockCols.length) | 0]);
    });
    im.receiveShadow = true;
    scene.add(im);
  }

  /* ---------- 迷宮裝飾（關閉的牆位置放輪胎堆 / 護欄 / 灌木） ---------- */
  function stripeTexture(a, b2) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32;
    const c = cv.getContext('2d');
    c.fillStyle = b2; c.fillRect(0, 0, 128, 32);
    c.fillStyle = a;
    for (let i = -32; i < 160; i += 32) { c.beginPath(); c.moveTo(i, 32); c.lineTo(i + 16, 32); c.lineTo(i + 32, 0); c.lineTo(i + 16, 0); c.closePath(); c.fill(); }
    const t = new THREE.CanvasTexture(cv);
    return t;
  }

  function buildMazeDecor(r) {
    const { cols, rows, maze } = G;
    const walls = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (x < cols - 1 && !maze.openE[y][x]) walls.push({ x: x + 1, z: y + 0.5, alongZ: true });
      if (y < rows - 1 && !maze.openS[y][x]) walls.push({ x: x + 0.5, z: y + 1, alongZ: false });
    }
    const tires = [], bushes = [], barriers = [], cones = [];
    const tirePalettes = [[P3.coinA, P3.coinB], [P3.coinA, P3.coinA], [P3.coinB, P3.coinA], [P3.coinRed, P3.coinA]];
    for (const w of walls) {
      const k = r();
      const ax = w.alongZ ? 0 : 1, az = w.alongZ ? 1 : 0;
      if (k < 0.42) {
        const pal = tirePalettes[(r() * tirePalettes.length) | 0];
        for (const off of [-0.2, 0, 0.2]) {   // 金幣堆
          const n = 3 + ((r() * 3) | 0);
          for (let h = 0; h < n; h++) tires.push({ x: w.x + ax * off + (r() - 0.5) * 0.015, z: w.z + az * off, y: 0.018 + h * 0.036, color: pal[h % 2] });
        }
      } else if (k < 0.66) {
        barriers.push(w);
      } else if (k < 0.88) {
        bushes.push({ x: w.x + ax * (r() - 0.5) * 0.3, z: w.z + az * (r() - 0.5) * 0.3, s: 0.13 + r() * 0.06 });
        if (r() < 0.6) bushes.push({ x: w.x + ax * (r() - 0.5) * 0.6, z: w.z + az * (r() - 0.5) * 0.6, s: 0.09 + r() * 0.05 });
      } else {
        cones.push({ x: w.x, z: w.z, s: 0.75 + r() * 0.3 });
      }
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();

    // 金幣堆
    const tg = new THREE.CylinderGeometry(0.085, 0.085, 0.034, 12);
    const tm = new THREE.InstancedMesh(tg, mat('#FFFFFF', { roughness: 0.45, metalness: 0.25 }), tires.length);
    tires.forEach((t, i) => {
      e.set(0, r(), 0); q.setFromEuler(e); sc.set(1, 1, 1); p.set(t.x, t.y, t.z);
      m4.compose(p, q, sc); tm.setMatrixAt(i, m4); tm.setColorAt(i, new THREE.Color(t.color));
    });
    tm.castShadow = true; tm.receiveShadow = true;
    scene.add(tm);

    // 紅白護欄
    const bg = new THREE.BoxGeometry(0.72, 0.13, 0.05);
    const bmat = new THREE.MeshStandardMaterial({ map: stripeTexture(P3.curbRed, P3.curbWhite), roughness: 0.7, flatShading: true });
    const bm = new THREE.InstancedMesh(bg, bmat, barriers.length);
    const legG = new THREE.BoxGeometry(0.035, 0.12, 0.035);
    const lm = new THREE.InstancedMesh(legG, mat(P3.coinB), barriers.length * 2);
    barriers.forEach((w, i) => {
      e.set(0, w.alongZ ? Math.PI / 2 : 0, 0); q.setFromEuler(e); sc.set(1, 1, 1);
      p.set(w.x, 0.17, w.z); m4.compose(p, q, sc); bm.setMatrixAt(i, m4);
      const ax = w.alongZ ? 0 : 1, az = w.alongZ ? 1 : 0;
      for (let j = 0; j < 2; j++) {
        const off = j ? 0.28 : -0.28;
        p.set(w.x + ax * off, 0.06, w.z + az * off); m4.compose(p, q, sc); lm.setMatrixAt(i * 2 + j, m4);
      }
    });
    bm.castShadow = true; lm.castShadow = true;
    scene.add(bm, lm);

    // 兩側長護欄
    const railG = new THREE.BoxGeometry(0.05, 0.12, rows + 2.1);
    const railMat = new THREE.MeshStandardMaterial({ map: stripeTexture(P3.curbRed, P3.curbWhite), roughness: 0.7 });
    railMat.map.wrapS = THREE.RepeatWrapping; railMat.map.repeat.set(rows * 2, 1);
    for (const x of [-0.12, cols + 0.12]) {
      const rail = mesh(railG, railMat, x, 0.12, rows / 2);
      scene.add(rail);
    }

    // 灌木
    const bushG = new THREE.IcosahedronGeometry(1, 0);
    const bushM = new THREE.InstancedMesh(bushG, mat('#FFFFFF'), bushes.length);
    const bushCols = P3.bushes.map((h) => new THREE.Color(h));
    bushes.forEach((b2, i) => {
      e.set(r(), r(), r()); q.setFromEuler(e); sc.set(b2.s, b2.s * 0.85, b2.s); p.set(b2.x, b2.s * 0.6, b2.z);
      m4.compose(p, q, sc); bushM.setMatrixAt(i, m4); bushM.setColorAt(i, bushCols[(r() * 3) | 0]);
    });
    bushM.castShadow = true;
    scene.add(bushM);
    // 年桔：灌木上點綴橘子
    const oranges = [];
    bushes.forEach((b2) => { for (let k = 0; k < 3; k++) { const a = r() * 6.283; oranges.push([b2.x + Math.cos(a) * b2.s * 0.8, b2.s * (0.55 + r() * 0.5), b2.z + Math.sin(a) * b2.s * 0.8]); } });
    const orM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.032, 0), mat(P3.orange), oranges.length);
    oranges.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); orM.setMatrixAt(i, m4); });
    orM.castShadow = true;
    scene.add(orM);

    // 迷宮內的小松樹
    G.mazeTrees = cones.map((c) => ({ x: c.x, z: c.z, s: c.s * 0.55 }));
  }

  /* ---------- 周邊景物：松樹、小木屋、瞭望台 ---------- */
  function buildScenery(r) {
    const { cols, rows } = G, b = G.bounds;
    const trees = (G.mazeTrees || []).slice();
    const add = (x, z, s) => trees.push({ x, z, s });
    for (let z = b.y0 + 0.4; z < b.y1 - 0.4; z += 0.75) {
      add(b.x0 + 0.35 + r() * 0.7, z + r() * 0.3, 0.8 + r() * 0.5);
      if (r() < 0.7) add(b.x0 + 1.2 + r() * 0.5, z + r() * 0.3, 0.7 + r() * 0.4);
      add(b.x1 - 0.35 - r() * 0.7, z + r() * 0.3, 0.8 + r() * 0.5);
      if (r() < 0.7) add(b.x1 - 1.2 - r() * 0.5, z + r() * 0.3, 0.7 + r() * 0.4);
    }
    // 獎品區後方
    for (let x = b.x0 + 2; x < b.x1 - 2; x += 0.8) {
      if (x > 3.5 && x < 7.5) continue;            // 瞭望台位置
      if (x > cols - 7 && x < cols - 2.5) continue; // 小木屋位置
      add(x + r() * 0.4, b.y0 + 0.4 + r() * 0.5, 0.7 + r() * 0.5);
      if (r() < 0.5) add(x + r() * 0.4, b.y0 + 1.1 + r() * 0.3, 0.6 + r() * 0.3);
    }
    // 起跑區前方只在兩端放樹（避免擋住車手）
    for (const x of [b.x0 + 1.5, b.x0 + 2.2, b.x1 - 1.5, b.x1 - 2.2]) add(x, b.y1 - 0.6 - r() * 0.5, 0.6 + r() * 0.3);

    // 梅花樹（粉紅樹冠）與年桔樹（綠樹冠 + 橘子）
    const trunkG = new THREE.CylinderGeometry(0.03, 0.045, 0.34, 6);
    const crownG = new THREE.IcosahedronGeometry(1, 0);
    const trunk = new THREE.InstancedMesh(trunkG, mat(P3.trunk), trees.length);
    const crown = new THREE.InstancedMesh(crownG, mat('#FFFFFF'), trees.length * 3);
    const pinks = P3.blossom.map((h) => new THREE.Color(h)), greens = P3.trees.map((h) => new THREE.Color(h));
    const fruits = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    trees.forEach((t, i) => {
      const s = t.s, blossom = r() < 0.55;
      e.set(0, r() * 3, 0); q.setFromEuler(e);
      sc.set(s, s, s); p.set(t.x, 0.17 * s, t.z); m4.compose(p, q, sc); trunk.setMatrixAt(i, m4);
      const blobs = [[0, 0.42, 0, 0.2], [-0.09, 0.36, 0.05, 0.14], [0.09, 0.38, -0.04, 0.15]];
      blobs.forEach(([dx, y, dz, rad], k) => {
        e.set(r(), r(), r()); q.setFromEuler(e);
        sc.set(rad * s, rad * s * 0.9, rad * s); p.set(t.x + dx * s, y * s, t.z + dz * s);
        m4.compose(p, q, sc); crown.setMatrixAt(i * 3 + k, m4);
        crown.setColorAt(i * 3 + k, blossom ? pinks[(r() * pinks.length) | 0] : greens[(r() * greens.length) | 0]);
      });
      if (!blossom) for (let k = 0; k < 4; k++) { const a = r() * 6.283; fruits.push([t.x + Math.cos(a) * 0.17 * s, (0.34 + r() * 0.16) * s, t.z + Math.sin(a) * 0.17 * s, s]); }
    });
    trunk.castShadow = true; crown.castShadow = true; crown.receiveShadow = true;
    scene.add(trunk, crown);
    const fruitM = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.04, 0), mat(P3.orange), Math.max(1, fruits.length));
    fruits.forEach(([x, y, z, s], i) => { m4.compose(p.set(x, y, z), q.identity(), sc.set(s, s, s)); fruitM.setMatrixAt(i, m4); });
    fruitM.count = fruits.length;
    scene.add(fruitM);

    // 紅燈籠：沿著賽道兩側的立柱
    const lanterns = [];
    for (let z = 0.5; z < rows; z += 2) { lanterns.push([-0.5, z], [cols + 0.5, z]); }
    lanterns.push([-0.5, rows + 1.3], [cols + 0.5, rows + 1.3], [-0.5, -1.4], [cols + 0.5, -1.4]);
    const poleG = new THREE.CylinderGeometry(0.018, 0.022, 0.75, 6);
    const lanG = new THREE.SphereGeometry(0.13, 10, 8);
    const capG = new THREE.CylinderGeometry(0.06, 0.07, 0.035, 8);
    const tassG = new THREE.BoxGeometry(0.02, 0.09, 0.02);
    const poleM = new THREE.InstancedMesh(poleG, mat(P3.trunk), lanterns.length);
    const lanM = new THREE.InstancedMesh(lanG, mat(P3.lantern, { emissive: 0x7a1010, emissiveIntensity: 0.35 }), lanterns.length);
    const capM = new THREE.InstancedMesh(capG, mat(P3.lanternGold), lanterns.length * 2);
    const tasM = new THREE.InstancedMesh(tassG, mat(P3.lanternGold), lanterns.length);
    lanterns.forEach(([x, z], i) => {
      m4.makeTranslation(x, 0.375, z); poleM.setMatrixAt(i, m4);
      m4.compose(p.set(x, 0.86, z), q.identity(), sc.set(1, 0.82, 1)); lanM.setMatrixAt(i, m4);
      m4.makeTranslation(x, 0.97, z); capM.setMatrixAt(i * 2, m4);
      m4.makeTranslation(x, 0.75, z); capM.setMatrixAt(i * 2 + 1, m4);
      m4.makeTranslation(x, 0.69, z); tasM.setMatrixAt(i, m4);
    });
    [poleM, lanM, capM, tasM].forEach((o) => { o.castShadow = true; scene.add(o); });

    // 小木屋
    const cabin = (x, z, rot) => {
      const g = new THREE.Group();
      g.add(mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), mat(P3.cabin), 0, 0.25, 0));
      // 三角柱屋頂：圓柱 3 邊形，轉成沿 X 軸、尖端朝上
      const roof = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 3);
      roof.rotateZ(Math.PI / 2);
      roof.rotateX(-Math.PI / 2);
      const rm = mesh(roof, mat(P3.roof), 0, 0.7, 0);
      rm.scale.set(1, 0.75, 1);
      g.add(rm);
      g.add(mesh(new THREE.BoxGeometry(0.2, 0.3, 0.02), mat(P3.lanternGold), 0.0, 0.15, 0.36));
      g.add(mesh(new THREE.BoxGeometry(1.08, 0.05, 0.06), mat(P3.lanternGold), 0, 0.98, 0));   // 金色屋脊
      for (const sx of [-0.3, 0.3]) g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(P3.lantern, { emissive: 0x7a1010, emissiveIntensity: 0.35 }), sx, 0.42, 0.4));
      g.position.set(x, 0, z); g.rotation.y = rot;
      scene.add(g);
    };
    cabin(cols - 5.6, b.y0 + 0.9, 0.15);
    cabin(cols - 3.8, b.y0 + 1.1, -0.2);
    // 瞭望台
    const tower = new THREE.Group();
    const wood = mat(P3.tower);
    for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) tower.add(mesh(new THREE.BoxGeometry(0.06, 1.4, 0.06), wood, x, 0.7, z));
    tower.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 0.7), wood, 0, 1.4, 0));
    tower.add(mesh(new THREE.BoxGeometry(0.62, 0.3, 0.62), mat(P3.lanternGold), 0, 1.6, 0));
    const troof = new THREE.ConeGeometry(0.62, 0.35, 4); troof.rotateY(Math.PI / 4);
    tower.add(mesh(troof, mat(P3.roof), 0, 1.93, 0));
    const big = mesh(new THREE.SphereGeometry(0.2, 12, 10), mat(P3.lantern, { emissive: 0x7a1010, emissiveIntensity: 0.35 }), 0, 1.15, 0.0);
    big.scale.set(1, 0.85, 1); tower.add(big);
    tower.position.set(5.5, 0, b.y0 + 1.0);
    scene.add(tower);
  }

  /* ---------- 獎品盒 ---------- */
  function buildGifts() {
    G.greyBody = mat(PAL.claimed);
    G.greyRib = mat('#E6DCCB');
    for (let c = 0; c < G.cols; c++) {
      const k = c % PAL.giftColors.length;
      const g = makeGift(PAL.giftColors[k], (PAL.giftRibbons || [])[k]);
      g.position.set(c + 0.5, 0, GIFT_Z);
      g.rotation.y = (c % 3 - 1) * 0.12;
      scene.add(g);
      G.gifts.push(g);
    }
  }

  function setGiftState(c, claimed, isTarget, t) {
    const g = G.gifts[c], u = g.userData;
    const grey = claimed && !isTarget;
    u.bodyMeshes.forEach((m) => { m.material = grey ? G.greyBody : u.body; });
    u.ribMeshes.forEach((m) => { m.material = grey ? G.greyRib : u.rib; });
    if (claimed) {
      const k = isTarget ? easeOutBack(Math.min(1, t / 0.7)) : 1;
      u.lid.position.set(-0.08 * k, 0.34 + 0.32 * k, -0.06 * k);
      u.lid.rotation.set(0, 0, 0.5 * k);
    } else {
      u.lid.position.set(0, 0.34, 0);
      u.lid.rotation.set(0, 0, 0);
    }
  }
  const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

  /* ---------- 選取光圈 / 光柱 ---------- */
  function buildFx() {
    const ringG = new THREE.RingGeometry(0.33, 0.43, 40);
    ringG.rotateX(-Math.PI / 2);
    G.ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.9, depthWrite: false }));
    G.ring.visible = false;
    scene.add(G.ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.33, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.35, depthWrite: false }));
    G.ring.add(disc);

    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128;
    const c = cv.getContext('2d');
    const gr = c.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,236,150,0)');
    gr.addColorStop(1, 'rgba(255,236,150,1)');
    c.fillStyle = gr; c.fillRect(0, 0, 4, 128);
    const beamG = new THREE.CylinderGeometry(0.26, 0.4, 2.8, 24, 1, true);
    G.beam = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    G.beam.visible = false;
    scene.add(G.beam);
  }

  /* ---------- 鏡頭 ---------- */
  function applyCam(c) {
    const yaw = (c.yaw != null ? c.yaw : CAM.yaw) * D2R, pitch = (c.pitch != null ? c.pitch : CAM.pitch) * D2R;
    const ty = c.ty || 0;
    const fov = c.fov != null ? c.fov : CAM.fov;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // 垂直位移構圖（直式版用：把賽道推到標題與面板之間）；橫式為 0，不影響原本畫面
    const vs = c.vs || 0;
    if (Math.abs(vs) > 0.5) camera.setViewOffset(W, H, 0, vs, W, H);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.position.set(c.tx + c.dist * Math.sin(yaw) * Math.cos(pitch), ty + c.dist * Math.sin(pitch), c.tz + c.dist * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(c.tx, ty, c.tz);
    camera.updateMatrixWorld();
  }
  // 車頭方向 (dx,dy) → 從車尾看過去的 yaw（度）
  function behindYaw(dx, dy) { return Math.atan2(-dx, -dy) / D2R; }
  function wrapDeg(a) { return ((a + 540) % 360) - 180; }

  function computeBase() {
    const b = G.bounds;
    base.tx = G.cols / 2 + CAM.offsetX;
    base.tz = G.rows / 2 + CAM.offsetZ;
    const pts = [];
    for (const x of [b.x0, b.x1]) for (const z of [b.y0, b.y1]) for (const y of [0, -1]) pts.push([x, y, z]);
    const fits = (d) => {
      applyCam({ tx: base.tx, tz: base.tz, dist: d, yaw: CAM.yaw, pitch: CAM.pitch, fov: CAM.fov, vs: 0 });
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const [x, y, z] of pts) {
        v3.set(x, y, z).project(camera);
        const sx = (v3.x + 1) / 2 * W, sy = (1 - v3.y) / 2 * H;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      return x1 - x0 <= CAM.fit.w && y1 - y0 <= CAM.fit.h;
    };
    let lo = 3, hi = 300;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    base.dist = hi;
  }

  let chaseYaw = null;   // 追車視角平滑後的方向
  function targetFor(spec) {
    spec = spec || { mode: 'overview' };
    const sway = CAM.sway * Math.sin(clock * 0.16);
    const wide = { yaw: CAM.yaw + user.yaw + sway, pitch: CAM.pitch + user.pitch + sway * 0.25, fov: CAM.fov, ty: 0 };
    if (spec.mode !== 'follow') chaseYaw = null;
    wide.vs = CAM.viewShiftY || 0;
    if (spec.mode === 'select') return Object.assign(wide, { tx: base.tx + (spec.x - base.tx) * 0.3, tz: base.tz + (spec.y - base.tz) * 0.3, dist: base.dist * CAM.selectDist * user.zoom });
    if (spec.mode === 'start') {
      // 近照：鏡頭在車頭斜前方，車子偏左、右邊留給倒數數字
      const cu = CAM.closeup;
      const yaw = behindYaw(spec.dx, spec.dy) + 180 + cu.angle;
      const r = yaw * D2R;
      const rx = Math.cos(r), rz = -Math.sin(r);       // 鏡頭的右方向
      return { tx: spec.x + rx * cu.side, ty: cu.height, tz: spec.y + rz * cu.side, dist: cu.dist, yaw, pitch: cu.pitch, fov: cu.fov, vs: CAM.closeShiftY || 0 };
    }
    if (spec.mode === 'follow') {
      const ch = CAM.chase;
      // fixedYaw：鏡頭永遠從起跑區朝獎品區看，車子轉彎時畫面不跟著旋轉（比較不暈）
      const want = ch.fixedYaw ? (ch.yaw || 0) : behindYaw(spec.dx, spec.dy);
      if (chaseYaw == null) chaseYaw = want;
      return { tx: spec.x + spec.dx * ch.lookahead, ty: ch.height, tz: spec.y + spec.dy * ch.lookahead, dist: ch.dist * (1 + speedK * 0.08), yaw: want, pitch: ch.pitch, fov: ch.fov + speedK * (ch.fovBoost || 0), chase: true, vs: CAM.chaseShiftY || 0 };
    }
    if (spec.mode === 'reveal') return Object.assign(wide, { tx: spec.prize - 0.5, tz: GIFT_Z + 0.3, dist: base.dist * CAM.revealDist, vs: 0 });
    return Object.assign(wide, { tx: base.tx, tz: base.tz, dist: base.dist * user.zoom });
  }
  function snap(spec) {
    if (!G) return;
    const t = targetFor(spec);
    Object.assign(cam, { tx: t.tx, ty: t.ty, tz: t.tz, dist: t.dist, yaw: t.yaw, pitch: t.pitch, fov: t.fov, vs: t.vs || 0 });
    applyCam(cam);
  }
  function updateCamera(spec, dt) {
    const t = targetFor(spec);
    const k = 1 - Math.exp(-CAM.smoothing * dt);
    const kz = 1 - Math.exp(-CAM.zoomSmoothing * dt);
    const ka = 1 - Math.exp(-CAM.angleSmoothing * dt);
    // 追車時：位置要緊跟車子，否則車會跑出畫面
    const kp = t.chase ? 1 - Math.exp(-CAM.chase.follow * dt) : k;
    cam.tx += (t.tx - cam.tx) * kp;
    cam.tz += (t.tz - cam.tz) * kp;
    cam.ty += (t.ty - cam.ty) * kz;
    // 距離用對數平滑：遠景推到近景時，前段快、後段柔
    cam.dist = Math.exp(Math.log(cam.dist) + (Math.log(t.dist) - Math.log(cam.dist)) * kz);
    cam.pitch += (t.pitch - cam.pitch) * ka;
    cam.fov += (t.fov - cam.fov) * ka;
    cam.vs = (cam.vs || 0) + ((t.vs || 0) - (cam.vs || 0)) * ka;
    cam.yaw += wrapDeg(t.yaw - cam.yaw) * (t.chase ? 1 - Math.exp(-CAM.chase.turnSmoothing * dt) : ka);
    applyCam(cam);
  }

  /* ---------- 每幀 ---------- */
  function draw(view, dt) {
    V = view;
    dt = dt || 0;
    clock += dt;
    updateCamera(view.focus, dt);

    // 車輛
    for (const car of view.cars) {
      let g = G.cars.get(car.driver);
      if (!g) { g = makeCar(car.color, car.driver); scene.add(g); G.cars.set(car.driver, g); g.userData.last = [car.x, car.y]; }
      const sel = view.selected === car.driver && view.phase === 'selected';
      g.position.set(car.x, sel ? 0.03 + Math.abs(Math.sin(view.time * 5)) * 0.06 : 0, car.y);
      const yaw = Math.atan2(-car.dy, car.dx);
      const last = g.userData.last;
      const moved = Math.hypot(car.x - last[0], car.y - last[1]);
      // 車身動態：轉彎時往外側傾、加速時車頭微微抬起（YZX：先側傾再俯仰再轉向）
      g.rotation.order = 'YZX';
      const ud = g.userData;
      if (car.status === 'racing' && dt > 0) {
        const yawRate = Math.atan2(Math.sin(yaw - (ud.prevYaw != null ? ud.prevYaw : yaw)), Math.cos(yaw - (ud.prevYaw != null ? ud.prevYaw : yaw))) / dt;
        const spd = moved / dt;
        const acc = (spd - (ud.prevSpd || 0)) / dt;
        ud.roll = (ud.roll || 0) + (Math.max(-0.22, Math.min(0.22, yawRate * 0.06)) - (ud.roll || 0)) * Math.min(1, dt * 8);
        ud.pitch = (ud.pitch || 0) + (Math.max(-0.06, Math.min(0.08, acc * 0.02)) - (ud.pitch || 0)) * Math.min(1, dt * 6);
        ud.prevSpd = spd;
        if (view.activeDriver === car.driver) {
          speedK += (Math.min(1, spd / 3.2) - speedK) * Math.min(1, dt * 5);
          if (spd > 1) emitDust(car, spd);
        }
      } else { ud.roll = (ud.roll || 0) * 0.9; ud.pitch = (ud.pitch || 0) * 0.9; ud.prevSpd = 0; }
      ud.prevYaw = yaw;
      g.rotation.set(ud.roll, yaw, ud.pitch);
      if (moved > 0) g.userData.wheels.forEach((w) => { w.rotation.z -= moved / 0.075; });
      last[0] = car.x; last[1] = car.y;
      // 小羊動畫：待機點頭、耳朵擺動；被選到時左右張望；衝刺時抖動前傾；抵達時開心跳
      const sh = g.userData.sheep;
      if (sh) {
        const u = sh.userData, t = view.time + car.driver * 0.7;
        const racing = car.status === 'racing' && moved > 0;
        const happy = car.status === 'done' || (view.phase === 'reveal' && view.activeDriver === car.driver);
        u.head.rotation.set(
          sel ? Math.sin(t * 4) * 0.35 : Math.sin(t * 1.3) * 0.08,
          0,
          racing ? -0.25 + Math.sin(t * 22) * 0.05 : Math.sin(t * 2.1) * 0.12);
        u.ears.forEach((e, k) => { e.rotation.x = (k ? -1 : 1) * (0.25 + Math.sin(t * (racing ? 14 : 4) + k) * (racing ? 0.45 : 0.2)); });
        sh.position.y = -0.05 + (racing ? Math.abs(Math.sin(t * 16)) * 0.012 : happy ? Math.abs(Math.sin(t * 5)) * 0.05 : Math.sin(t * 2.4) * 0.006);
        u.body.scale.y = 1 + Math.sin(t * 2.4) * 0.03;
      }
    }

    // 光圈
    const ringDriver = view.phase === 'selected' ? view.selected : view.activeDriver;
    const rc = ringDriver ? view.cars[ringDriver - 1] : null;
    G.ring.visible = !!rc && view.phase !== 'reveal';
    if (rc) {
      G.ring.position.set(rc.x, 0.015, rc.y);
      const s = 1 + 0.12 * Math.sin(view.time * 6);
      G.ring.scale.set(s, 1, s);
    }

    // 禮物
    for (let c = 0; c < G.cols; c++) {
      const prize = c + 1;
      setGiftState(c, view.claimedPrizes.has(prize), view.highlightPrize === prize, view.revealT);
    }
    G.beam.visible = !!view.highlightPrize;
    if (view.highlightPrize) {
      G.beam.position.set(view.highlightPrize - 0.5, 1.5, GIFT_Z);
      G.beam.material.opacity = Math.min(1, view.revealT / 0.5) * (0.75 + 0.2 * Math.sin(view.time * 4));
    }

    if (view.phase !== 'racing') speedK *= Math.max(0, 1 - dt * 4);
    updateDust(dt);
    renderer.render(scene, camera);
    drawLabels();
    drawSpeedLines(dt);
  }

  /* ---------- 速度感：車尾揚塵（暖白小顆粒） ---------- */
  const dust = [];
  let dustGeo = null, dustAcc = 0;
  function emitDust(car, spd) {
    if (!dustGeo) dustGeo = new THREE.IcosahedronGeometry(1, 0);
    dustAcc += spd * 0.06;
    while (dustAcc > 1) {
      dustAcc -= 1;
      let d = dust.find((o) => o.life <= 0);
      if (!d) {
        if (dust.length > 40) return;
        const m = new THREE.Mesh(dustGeo, new THREE.MeshBasicMaterial({ color: Math.random() < 0.3 ? 0xf6cf5f : 0xfff4dc, transparent: true, depthWrite: false }));
        scene.add(m); d = { m, life: 0 }; dust.push(d);
      }
      const side = (Math.random() - 0.5) * 0.25;
      d.m.position.set(car.x - car.dx * 0.32 - car.dy * side, 0.04 + Math.random() * 0.04, car.y - car.dy * 0.32 + car.dx * side);
      d.v = [-car.dx * 0.4 + (Math.random() - 0.5) * 0.3, 0.25 + Math.random() * 0.2, -car.dy * 0.4 + (Math.random() - 0.5) * 0.3];
      d.life = d.max = 0.45 + Math.random() * 0.25;
      d.m.visible = true;
    }
  }
  function updateDust(dt) {
    for (const d of dust) {
      if (d.life <= 0) { d.m.visible = false; continue; }
      d.life -= dt;
      const k = Math.max(0, d.life / d.max);
      d.m.position.x += d.v[0] * dt; d.m.position.y += d.v[1] * dt; d.m.position.z += d.v[2] * dt;
      d.m.scale.setScalar(0.025 + (1 - k) * 0.06);
      d.m.material.opacity = 0.75 * k;
    }
  }

  /* ---------- 速度感：畫面四周的速度線（2D 覆蓋層，隨車速增減） ---------- */
  function drawSpeedLines(dt) {
    if (speedK < 0.15 || !V || V.phase !== 'racing') { streaks.length = 0; return; }
    const ctx = lctx, cx = W / 2, cy = H * (PORTRAIT ? 0.5 : 0.56);
    while (streaks.length < 46) streaks.push({ a: Math.random() * Math.PI * 2, r: 380 + Math.random() * 700, sp: 1800 + Math.random() * 1600, len: 70 + Math.random() * 160, w: 2 + Math.random() * 3 });
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.lineCap = 'round';
    const a0 = (speedK - 0.15) / 0.85;
    for (const s of streaks) {
      s.r += s.sp * dt * (0.4 + speedK);
      if (s.r > 1300) { s.r = 360 + Math.random() * 120; s.a = Math.random() * Math.PI * 2; }
      const c = Math.cos(s.a), sn = Math.sin(s.a) * 0.62;
      const fade = Math.min(1, (s.r - 360) / 160);
      ctx.strokeStyle = `rgba(255,244,220,${(0.38 * a0 * fade).toFixed(3)})`;
      ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(cx + c * s.r, cy + sn * s.r); ctx.lineTo(cx + c * (s.r + s.len * (0.5 + speedK)), cy + sn * (s.r + s.len * (0.5 + speedK))); ctx.stroke();
    }
  }

  /* ---------- 編號牌（2D 覆蓋層） ---------- */
  function toScreen(x, h, z) {
    v3.set(x, h, z).project(camera);
    const p = [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H];
    if (v3.z > 1) p[0] = p[1] = -1e4;            // 在鏡頭後方
    return p;
  }
  // 依與鏡頭的距離縮放編號牌：近的大、遠的小（有上下限）
  function depthScale(x, h, z, lo, hi) {
    const d = camera.position.distanceTo(v3.set(x, h, z));
    return Math.max(lo, Math.min(hi, Math.sqrt(base.dist / Math.max(0.5, d))));
  }
  function rrect(x, y, w, h, r) { lctx.beginPath(); lctx.roundRect(x, y, w, h, r); }

  function drawLabels() {
    const ctx = lctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    const ls = Math.max(0.9, Math.min(1.5, Math.sqrt(base.dist / cam.dist)));
    V.flagHits = [];
    const off = (p) => p[0] < -80 || p[0] > W + 80 || p[1] < -80 || p[1] > H + 80;

    for (let col = 0; col < G.cols; col++) {
      const prize = col + 1, cx = col + 0.5;
      const claimed = V.claimedPrizes.has(prize);
      const isTarget = V.highlightPrize === prize;
      const zl = isTarget ? 1.9 : col % 2 ? 1.25 : 0.85;
      const top = toScreen(cx, zl, GIFT_Z), bot = toScreen(cx, 0.48, GIFT_Z);
      if (off(top)) continue;
      ctx.strokeStyle = claimed && !isTarget ? 'rgba(120,124,140,0.6)' : 'rgba(150,100,20,0.75)';
      ctx.lineWidth = 2 * ls;
      ctx.beginPath(); ctx.moveTo(bot[0], bot[1]); ctx.lineTo(top[0], top[1]); ctx.stroke();
      const racingView = V.phase === 'racing';
      const pls = racingView ? depthScale(cx, zl, GIFT_Z, 0.5, 1.2) : depthScale(cx, zl, GIFT_Z, 0.8, 2.2);
      ctx.globalAlpha = racingView ? 0.85 : 1;
      const s = isTarget ? pls * (1.35 + 0.06 * Math.sin(V.time * 6)) : pls;
      const w = 48 * s, h = 36 * s, x = top[0] - w / 2, y = top[1] - h;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6 * s; ctx.shadowOffsetY = 2 * s;
      rrect(x, y, w, h, 9 * s);
      ctx.fillStyle = claimed && !isTarget ? '#E3D6C6' : isTarget ? '#F6C84E' : '#FFF6E0';
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 3 * s; ctx.strokeStyle = claimed && !isTarget ? '#AEB1BC' : PAL.gold;
      rrect(x, y, w, h, 9 * s); ctx.stroke();
      ctx.fillStyle = claimed && !isTarget ? '#8A8E9B' : PAL.ink;
      ctx.font = `800 ${24 * s}px ${C.fonts.number}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pad(prize), top[0], y + h / 2 + s);
      if (claimed && !isTarget) {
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
    ctx.globalAlpha = 1;

    const closeShot = V.phase === 'countdown' || V.phase === 'racing';
    const flagCars = V.cars.filter((car) => {
      const isSel = V.selected === car.driver || V.activeDriver === car.driver;
      if (closeShot && !isSel) return false;     // 近照／追車時只留主角的號碼牌
      return car.status !== 'done' || V.activeDriver === car.driver;
    });
    const isSelCar = (car) => V.selected === car.driver || V.activeDriver === car.driver;
    flagCars.sort((a, b) => isSelCar(a) - isSelCar(b));
    for (const car of flagCars) {
      const isSel = isSelCar(car);
      const parked = car.status === 'parked';
      const zl = parked && !isSel ? (car.col % 2 ? 1.1 : 0.7) : car.status === 'done' ? 0.65 : 0.9;
      const top = toScreen(car.x, zl, car.y), bot = toScreen(car.x, 0.25, car.y);
      if (isSel) top[1] += Math.sin(V.time * 5) * 4;
      if (off(top)) continue;
      const dim = V.phase === 'selected' && !isSel ? 0.55 : 1;
      const cls = depthScale(car.x, zl, car.y, 0.85, V.phase === 'racing' ? 1.6 : 2.6);
      const s = isSel ? cls * 1.45 : cls;
      const w = 50 * s, h = 34 * s, x = top[0] - w / 2, y = top[1] - h;
      ctx.globalAlpha = dim;
      ctx.strokeStyle = 'rgba(40,44,60,0.55)'; ctx.lineWidth = 2 * ls;
      ctx.beginPath(); ctx.moveTo(bot[0], bot[1]); ctx.lineTo(top[0], top[1]); ctx.stroke();
      ctx.save();
      ctx.shadowColor = isSel ? 'rgba(255,190,40,0.9)' : 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = isSel ? 18 : 6 * s; ctx.shadowOffsetY = isSel ? 0 : 2 * s;
      rrect(x, y, w, h, 8 * s); ctx.fillStyle = '#FFF6E0'; ctx.fill();
      ctx.restore();
      ctx.save(); rrect(x, y, w, h, 8 * s); ctx.clip(); ctx.fillStyle = car.color; ctx.fillRect(x, y, 9 * s, h); ctx.restore();
      ctx.lineWidth = (isSel ? 4 : 2.5) * s; ctx.strokeStyle = isSel ? '#FFC21A' : car.color;
      rrect(x, y, w, h, 8 * s); ctx.stroke();
      ctx.fillStyle = PAL.ink;
      ctx.font = `800 ${22 * s}px ${C.fonts.number}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pad(car.driver), top[0] + 4 * s, y + h / 2 + s);
      ctx.globalAlpha = 1;
      if (parked) V.flagHits.push({ driver: car.driver, x: top[0], y: y + h / 2, car: toScreen(car.x, 0.1, car.y), r: 30 * s });
    }
  }

  function hitTest(sx, sy) {
    if (!V || !V.flagHits) return null;
    let best = null, bd = 1e9;
    for (const h of V.flagHits) {
      const d = Math.min(Math.hypot(sx - h.x, sy - h.y), Math.hypot(sx - h.car[0], sy - h.car[1]));
      if (d < h.r + 6 && d < bd) { bd = d; best = h.driver; }
    }
    return best;
  }

  function refresh(drawn) { drawGround(drawn); }
  /* 除錯：即時調整鏡頭參數 */
  function tune(o) { Object.assign(CAM, o); computeBase(); snap({ mode: 'overview' }); return Object.assign({}, CAM, { baseDist: base.dist }); }
  function prizeScreen(prize) { return toScreen(prize - 0.5, 0.5, GIFT_Z); }

  return { kind: '3d', setLayout, tune, orbit, zoomBy, resetView, supported, init, setScale, setup, refresh, draw, hitTest, snap, prizeScreen, makeGift, makeCar, buildGeometries, mat };
})();
