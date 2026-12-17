/* ==========================================================
 * 中獎特效：彩帶、金色粒子、煙火（獨立 Canvas，覆蓋在最上層）
 * ========================================================== */
window.LR = window.LR || {};

LR.FX = (function () {
  'use strict';
  let W = 1920, H = 1080;     // 直式手機版會改成 1080×1920
  let cv, c, rs = 1;
  let parts = [];
  let timers = [];
  let dirty = false;
  const CONF = ['#C8323A', '#E7B64A', '#F6CF5F', '#E9899A', '#FFF1C8', '#A9282F', '#3F7D4E', '#EE8A2E'];
  const GOLD = ['#F6CF5F', '#E7B64A', '#FFE3A0', '#FFF4DC'];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function init(canvas) { cv = canvas; c = cv.getContext('2d'); }
  function setScale(s) { rs = s; cv.width = Math.round(W * s); cv.height = Math.round(H * s); }

  function confetti(n) {
    for (let i = 0; i < n; i++) {
      parts.push({
        t: 'c', x: rnd(-40, W + 40), y: rnd(-500, -20), vx: rnd(-80, 80), vy: rnd(120, 300),
        rot: rnd(0, 6.28), vr: rnd(-8, 8), w: rnd(10, 18), h: rnd(6, 11), color: pick(CONF),
        ph: rnd(0, 6.28), life: rnd(5, 7.5),
      });
    }
  }
  function burst(x, y, n, colors, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(speed * 0.35, speed);
      const l = rnd(life * 0.6, life);
      parts.push({ t: 's', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: l, max: l, color: pick(colors), size: rnd(2.5, 5.5) });
    }
  }

  function celebrate(x, y) {
    burst(x, y, 160, GOLD, 620, 1.6);
    confetti(240);
    for (let i = 0; i < 6; i++) {
      timers.push(setTimeout(() => launch(rnd(260, W - 260), rnd(140, 440), i % 2 ? CONF : GOLD), 250 + i * 520 + rnd(-80, 80)));
    }
  }

  /* 一發煙火：先升空（拖尾＋哨音），到頂點再爆開（悶響＋劈啪） */
  function launch(x, y, colors) {
    const flight = rnd(0.5, 0.75);
    const pan = (x / W) * 2 - 1;
    const dist = rnd(0.1, 0.8);
    parts.push({ t: 'r', x: x + rnd(-40, 40), y: H + 10, tx: x, ty: y, age: 0, flight, life: flight + 0.1, max: flight });
    if (LR.Audio) LR.Audio.fireworkLaunch(pan, flight);
    timers.push(setTimeout(() => {
      burst(x, y, 90, colors, 420, 1.5);
      if (LR.Audio) LR.Audio.fireworkBoom(pan, dist);
    }, flight * 1000));
  }

  function clear() {
    timers.forEach(clearTimeout);
    timers = [];
    parts = [];
  }

  function update(dt) {
    if (!parts.length) return;
    const keep = [];
    for (const p of parts) {
      p.life -= dt;
      if (p.t === 'r') {
        p.age += dt;
        const k = Math.min(1, p.age / p.flight), e = 1 - Math.pow(1 - k, 2.2);
        p.cx = p.x + (p.tx - p.x) * e;
        p.cy = p.y + (p.ty - p.y) * e;
        if (Math.random() < 0.7) parts.push({ t: 's', x: p.cx + rnd(-2, 2), y: p.cy + rnd(0, 6), vx: rnd(-15, 15), vy: rnd(10, 60), life: 0.45, max: 0.45, color: '#FFE3A0', size: rnd(1.5, 2.8) });
        if (p.age < p.flight) keep.push(p);
      } else if (p.t === 'c') {
        p.vy += (190 - p.vy) * Math.min(1, dt * 1.4);
        p.vx *= 0.99;
        p.ph += dt * 6;
        p.x += (p.vx + Math.sin(p.ph) * 60) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.life > 0 && p.y < H + 40) keep.push(p);
      } else {
        p.vy += 380 * dt;
        p.vx *= 0.975; p.vy *= 0.975;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.life > 0) keep.push(p);
      }
    }
    parts = keep;
  }

  function draw() {
    if (!parts.length) {
      if (dirty) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); dirty = false; }
      return;
    }
    dirty = true;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(rs, 0, 0, rs, 0, 0);
    for (const p of parts) {
      if (p.t === 'c') {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.scale(1, Math.cos(p.ph));
        c.fillStyle = p.color;
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.restore();
      }
    }
    c.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.t === 'r' && p.cx != null) {
        c.globalAlpha = 1;
        c.fillStyle = '#FFF6D6';
        c.beginPath(); c.arc(p.cx, p.cy, 4, 0, Math.PI * 2); c.fill();
        continue;
      }
      if (p.t !== 's') continue;
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a;
      c.fillStyle = p.color;
      c.beginPath(); c.arc(p.x, p.y, p.size * (0.6 + a * 0.6), 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  function setLayout(w, h) { W = w; H = h; }

  return { init, setScale, setLayout, celebrate, clear, update, draw };
})();
