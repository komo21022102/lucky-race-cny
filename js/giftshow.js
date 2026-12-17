/* ==========================================================
 * 開箱揭曉動畫（參考圖一風格）
 *  紅底金色放射光芒 + 大型 3D 金色禮盒（紅緞帶）：落下 → 搖晃 → 盒蓋彈開
 *  有 WebGL 時用 Three.js；沒有時改用 SVG 禮物盒（CSS 動畫）
 * ========================================================== */
window.LR = window.LR || {};

LR.GiftShow = (function () {
  'use strict';
  const DROP = 0.5, SHAKE_END = 1.7;   // 秒
  let canvas, svgEl, use3d = false;
  let renderer, scene, camera, gift, lid, glow, light;
  let raf = 0, t = 0, last = 0, opened = false, onOpen = null, playing = false;
  let rider = null;   // 本輪小羊車手（3D，和賽道上同一個造型）
  let mats = {};
  // 新春版：金色禮盒 + 紅緞帶（不受呼叫端傳入的顏色影響，維持紅底上的對比）
  const GIFT = Object.assign({ body: '#EFBE4E', ribbon: '#C8323A' }, (LR.CONFIG && LR.CONFIG.revealGift) || {});

  function init(opts) {
    canvas = opts.canvas;
    svgEl = opts.svg;
    use3d = opts.use3d != null ? opts.use3d : !!(LR.Render3D && LR.Render3D.supported());
    canvas.style.display = use3d ? 'block' : 'none';
    svgEl.style.display = use3d ? 'none' : 'block';
    if (!use3d) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(canvas.clientWidth || 760, canvas.clientHeight || 760, false);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 1.5, 4.4);
    camera.lookAt(0, 0.5, 0);
    scene.add(new THREE.HemisphereLight(0xfff3dc, 0xc0403a, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 0.75);
    key.position.set(-2, 3, 3);
    scene.add(key);
    light = new THREE.PointLight(0xffe2a0, 0, 3);
    light.position.set(0, 0.6, 0);
    scene.add(light);
    build();
  }

  function m(color, opt) {
    const k = color + JSON.stringify(opt || {});
    if (!mats[k]) mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.45, metalness: 0.05 }, opt || {}));
    return mats[k];
  }

  function build() {
    gift = new THREE.Group();
    const body = m(GIFT.body), rib = m(GIFT.ribbon, { roughness: 0.4, metalness: 0.05 });
    const R = 0.02;
    const add = (parent, geo, mat, x, y, z) => { const me = new THREE.Mesh(geo, mat); me.position.set(x, y, z); parent.add(me); return me; };
    gift.userData.body = add(gift, roundedBox(0.84, 0.66, 0.84, R), body, 0, 0.33, 0);
    add(gift, new THREE.BoxGeometry(0.17, 0.668, 0.88), rib, 0, 0.33, 0);
    add(gift, new THREE.BoxGeometry(0.88, 0.668, 0.17), rib, 0, 0.33, 0);
    lid = new THREE.Group();
    lid.position.y = 0.66;
    lid.userData.body = add(lid, roundedBox(0.94, 0.17, 0.94, R), body, 0, 0.07, 0);
    add(lid, new THREE.BoxGeometry(0.17, 0.178, 0.98), rib, 0, 0.07, 0);
    add(lid, new THREE.BoxGeometry(0.98, 0.178, 0.17), rib, 0, 0.07, 0);
    const loop = new THREE.TorusGeometry(0.15, 0.055, 10, 24);
    const l1 = add(lid, loop, rib, -0.13, 0.27, 0); l1.rotation.set(0, Math.PI / 2, 0.6); l1.scale.set(1, 1.15, 1);
    const l2 = add(lid, loop, rib, 0.13, 0.27, 0); l2.rotation.set(0, Math.PI / 2, -0.6); l2.scale.set(1, 1.15, 1);
    add(lid, new THREE.SphereGeometry(0.075, 14, 10), rib, 0, 0.2, 0);
    const tail = new THREE.BoxGeometry(0.12, 0.3, 0.02);
    const t1 = add(lid, tail, rib, -0.1, 0.05, 0.495); t1.rotation.z = 0.35;
    const t2 = add(lid, tail, rib, 0.1, 0.05, 0.495); t2.rotation.z = -0.35;
    gift.add(lid);
    // 盒內發光
    glow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.y = 0.665;
    gift.add(glow);
    scene.add(gift);
  }

  /* 簡易圓角盒（用倒角的 Box：以 ExtrudeGeometry 做圓角矩形擠出） */
  function roundedBox(w, h, d, r) {
    const s = new THREE.Shape();
    const x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.5, bevelSegments: 2, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -h / 2 + r, 0);
    return g;
  }

  function setColor(hex) {
    if (!use3d) { svgEl.style.setProperty('--gift', hex); return; }
    const mat = gift.userData.body.material;
    mat.color.set(hex);
  }

  const easeOutBounce = (x) => {
    const n1 = 7.5625, d1 = 2.75;
    if (x < 1 / d1) return n1 * x * x;
    if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
    if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
    return n1 * (x -= 2.625 / d1) * x + 0.984375;
  };

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (!opened && t >= SHAKE_END) { opened = true; if (onOpen) onOpen(); }

    if (t < DROP) {
      gift.position.y = 2.4 * (1 - easeOutBounce(t / DROP));
      gift.rotation.set(0, -0.5, 0);
      lid.position.set(0, 0.66, 0);
      lid.rotation.set(0, 0, 0);
    } else if (t < SHAKE_END) {
      gift.position.y = 0;
      const k = (t - DROP) / (SHAKE_END - DROP);
      const amp = 0.04 + 0.14 * k;
      gift.rotation.set(Math.sin(t * 31) * amp * 0.5, -0.5 + Math.sin(t * 2) * 0.1, Math.sin(t * 37) * amp);
      const sq = 1 + Math.sin(t * 22) * 0.03 * k;
      gift.scale.set(1 / sq, sq, 1 / sq);
      // 盒蓋蓋在盒子上輕輕跳動；位置與角度每幀完整重設，避免沿用上一輪飛走時的位置
      lid.position.set(0, 0.66 + Math.max(0, Math.sin(t * 26)) * 0.03 * k, 0);
      lid.rotation.set(0, 0, 0);
    } else {
      const o = t - SHAKE_END;
      gift.scale.set(1, 1, 1);
      gift.rotation.set(0, -0.5 + o * 0.35, 0);
      gift.position.y = Math.sin(o * 2) * 0.03;
      // 盒蓋往正上方彈飛出畫面（略偏右、遠離小羊），不會再掉回畫面
      lid.position.set(o * 0.35, 0.66 + o * 3.6 + o * o * 2, -o * 0.3);
      lid.rotation.set(-o * 1.2, 0, -o * 0.8);
      const a = Math.min(1, o / 0.25);
      glow.material.opacity = a * (0.85 + 0.15 * Math.sin(o * 6));
      light.intensity = a * 2.2;
      lid.visible = o < 1.0;
    }
    animateRider(t);
    renderer.render(scene, camera);
    if (playing) raf = requestAnimationFrame(frame);
  }

  /* 播放；instant=true 時直接呈現已開箱狀態（例如重新整理後恢復） */
  function play(color, cb, instant) {
    stop();
    onOpen = cb;
    opened = false;
    setColor(GIFT.body || color);
    if (!use3d) {
      svgEl.classList.remove('play', 'instant');
      void svgEl.getBoundingClientRect();
      svgEl.classList.add(instant ? 'instant' : 'play');
      raf = setTimeout(() => { opened = true; if (onOpen) onOpen(); }, instant ? 30 : SHAKE_END * 1000);
      return;
    }
    fitCanvas();
    t = instant ? SHAKE_END + 3 : 0;
    lid.visible = true;
    glow.material.opacity = 0;
    light.intensity = 0;
    playing = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  /* 寬畫布：禮盒置中，左側留給小羊車手 */
  function fitCanvas() {
    const w = canvas.clientWidth || 1400, h = canvas.clientHeight || 700;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* 設定本輪的小羊車手（3D 小羊 + 自己的車） */
  function setDriver(driver) {
    if (!use3d || !LR.Render3D || !LR.Render3D.makeCar) return;
    if (rider) { scene.remove(rider); rider = null; }
    try { rider = LR.Render3D.makeCar(LR.carColor(driver - 1), driver); } catch (e) { rider = null; return; }
    rider.scale.setScalar(RIDER.s);
    scene.add(rider);
  }

  // 小羊車手停的位置：橫式在禮盒左邊；直式畫面較窄，改停在禮盒左前方
  const RIDER_LAND = { x: -1.3, z: 0.25, s: 1.65 }, RIDER_PORT = { x: -0.62, z: 1.05, s: 1.25 };
  let RIDER = RIDER_LAND;
  function setLayout(portrait) {
    RIDER = portrait ? RIDER_PORT : RIDER_LAND;
    if (rider) rider.scale.setScalar(RIDER.s);
    if (!camera) return;
    if (portrait) { camera.position.set(0, 1.9, 5.4); camera.lookAt(0, 0.45, 0.3); }
    else { camera.position.set(0, 1.5, 4.4); camera.lookAt(0, 0.5, 0); }
  }
  function animateRider(tt) {
    if (!rider) return;
    const sh = rider.userData.sheep, u = sh && sh.userData;
    const k = Math.min(1, tt / 1.1), e = 1 - Math.pow(1 - k, 3);  // 開進來（減速停下）
    const prevX = rider.position.x;
    rider.position.set(-4.2 + (RIDER.x + 4.2) * e, 0, RIDER.z);
    rider.rotation.set(0, -0.85, 0);
    const moved = Math.abs(rider.position.x - prevX);
    if (moved > 0) rider.userData.wheels.forEach((w) => { w.rotation.z -= moved / 0.16; });
    if (!u) return;
    if (tt < SHAKE_END) {            // 等待開箱：盯著禮物、緊張地抖
      u.head.rotation.set(Math.sin(tt * 3) * 0.12, 0.35, Math.sin(tt * 9) * 0.04);
      u.ears.forEach((ear, i) => { ear.rotation.x = (i ? -1 : 1) * (0.3 + Math.sin(tt * 8 + i) * 0.25); });
      sh.position.y = -0.05 + Math.abs(Math.sin(tt * 10)) * 0.01;
    } else {                          // 開箱後：歡呼跳躍、搖頭、耳朵大力擺動
      const o = tt - SHAKE_END;
      const jump = Math.abs(Math.sin(o * 6.5));
      sh.position.y = -0.05 + jump * 0.11;
      sh.rotation.z = Math.sin(o * 6.5) * 0.12;
      u.head.rotation.set(Math.sin(o * 9) * 0.3, 0.25 + Math.sin(o * 3) * 0.2, 0.15);
      u.ears.forEach((ear, i) => { ear.rotation.x = (i ? -1 : 1) * (0.5 + Math.sin(o * 16 + i) * 0.6); });
      u.body.scale.set(1 + jump * 0.05, 1 - jump * 0.06 + 0.03, 1 + jump * 0.05);
      rider.position.y = Math.abs(Math.sin(o * 3.25)) * 0.04;
    }
  }

  function stop() {
    playing = false;
    if (use3d) cancelAnimationFrame(raf); else clearTimeout(raf);
  }

  return { init, play, stop, setDriver, setLayout, OPEN_AT: SHAKE_END };
})();
