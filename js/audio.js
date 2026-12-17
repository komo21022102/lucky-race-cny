/* ==========================================================
 * 音效：全部以 Web Audio 即時合成，不需要任何音檔（可離線）
 * ========================================================== */
window.LR = window.LR || {};

LR.Audio = (function () {
  'use strict';
  const KEY_MUTED = LR.CONFIG.storagePrefix + '.muted';
  const VOL = Object.assign({ master: 0.8, engine: 0.032, fireworks: 0.55 }, LR.CONFIG.audio || {});
  let ac = null, master = null;
  let muted = localStorage.getItem(KEY_MUTED) === '1';
  let engine = null;
  let whiteBuf = null, brownBuf = null;

  function unlock() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = muted ? 0 : VOL.master;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master.connect(comp);
      comp.connect(ac.destination);
      // 白噪音（嘶聲、劈啪聲）與棕噪音（低沉的轟聲、胎噪）
      const len = ac.sampleRate * 2;
      whiteBuf = ac.createBuffer(1, len, ac.sampleRate);
      brownBuf = ac.createBuffer(1, len, ac.sampleRate);
      const w = whiteBuf.getChannelData(0), b = brownBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const r = Math.random() * 2 - 1;
        w[i] = r;
        last = (last + 0.02 * r) / 1.02;
        b[i] = last * 3.5;
      }
    }
    if (ac.state === 'suspended') ac.resume();
  }

  function tone(freq, start, dur, type, vol, slideTo, dest) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol || 0.25, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(dest || master);
    o.start(start); o.stop(start + dur + 0.05);
  }

  /* 一段濾波噪音；env = [[時間, 音量], ...] 相對於 start */
  function noiseShot(buf, start, env, filterType, freq, q, dest, freqTo) {
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ac.createBiquadFilter();
    f.type = filterType; f.frequency.setValueAtTime(freq, start); f.Q.value = q || 0.7;
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, start + env[env.length - 1][0]);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, start);
    env.forEach(([t, v]) => g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), start + t));
    src.connect(f); f.connect(g); g.connect(dest || master);
    const dur = env[env.length - 1][0];
    src.start(start, Math.random() * 1.0); src.stop(start + dur + 0.05);
  }

  const t0 = () => (ac ? ac.currentTime + 0.01 : 0);

  function click() { unlock(); tone(880, t0(), 0.08, 'triangle', 0.15, 1320); }
  function select() { unlock(); const t = t0(); tone(523, t, 0.1, 'triangle', 0.18); tone(784, t + 0.07, 0.16, 'triangle', 0.18); }
  function tick() { unlock(); const t = t0(); tone(587, t, 0.28, 'square', 0.1); tone(1174, t, 0.12, 'sine', 0.07); }
  function go() { unlock(); const t = t0(); tone(1174, t, 0.5, 'square', 0.1); tone(1568, t, 0.55, 'sine', 0.1); }

  /* ---------- 引擎：小排氣量賽車 ----------
   * 鋸齒波＋次諧波經低通濾波，再用「點火頻率」做振幅調變產生顆粒感，
   * 加上少量隨速度變大的胎噪；轉速變化較緩，聽起來不會像電子蜂鳴。 */
  function engineStart() {
    unlock();
    if (!ac || engine) return;
    const t = ac.currentTime;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(VOL.engine, t + 0.6);
    out.connect(master);

    const osc = ac.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 42;
    const sub = ac.createOscillator(); sub.type = 'triangle'; sub.frequency.value = 21;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.9;
    const am = ac.createGain(); am.gain.value = 0.65;
    const lfo = ac.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 21;
    const lfoDepth = ac.createGain(); lfoDepth.gain.value = 0.35;
    lfo.connect(lfoDepth); lfoDepth.connect(am.gain);
    // 轉速微小飄動，避免太「死板」
    const wob = ac.createOscillator(); wob.frequency.value = 3.3;
    const wobDepth = ac.createGain(); wobDepth.gain.value = 1.2;
    wob.connect(wobDepth); wobDepth.connect(osc.frequency);
    const subGain = ac.createGain(); subGain.gain.value = 0.6;
    osc.connect(lp); sub.connect(subGain); subGain.connect(lp);
    lp.connect(am); am.connect(out);

    // 胎噪 / 風切
    const road = ac.createBufferSource(); road.buffer = brownBuf; road.loop = true;
    const roadF = ac.createBiquadFilter(); roadF.type = 'lowpass'; roadF.frequency.value = 500;
    const roadG = ac.createGain(); roadG.gain.value = 0.0001;
    road.connect(roadF); roadF.connect(roadG); roadG.connect(out);

    [osc, sub, lfo, wob, road].forEach((n) => n.start(t));
    engine = { out, osc, sub, lp, lfo, wob, road, roadG, roadF };
  }
  function engineSet(norm) {
    if (!engine) return;
    const t = ac.currentTime;
    const rpm = 38 + norm * 62;            // 基頻 38～100 Hz
    engine.osc.frequency.setTargetAtTime(rpm, t, 0.22);
    engine.sub.frequency.setTargetAtTime(rpm / 2, t, 0.22);
    engine.lfo.frequency.setTargetAtTime(rpm / 2, t, 0.22);
    engine.lp.frequency.setTargetAtTime(220 + norm * 520, t, 0.25);
    engine.roadG.gain.setTargetAtTime(0.05 + norm * 0.35, t, 0.3);
    engine.roadF.frequency.setTargetAtTime(350 + norm * 500, t, 0.3);
  }
  function engineStop() {
    if (!engine) return;
    const e = engine; engine = null;
    const t = ac.currentTime;
    e.out.gain.cancelScheduledValues(t);
    e.out.gain.setTargetAtTime(0.0001, t, 0.18);
    e.osc.frequency.setTargetAtTime(30, t, 0.3);
    [e.osc, e.sub, e.lfo, e.wob, e.road].forEach((n) => n.stop(t + 1.2));
  }

  /* 小鼓滾奏：越來越密、越來越大聲，配合禮物盒搖晃 */
  function drumroll(dur) {
    unlock();
    if (!ac) return;
    const t = t0();
    let x = 0, i = 0;
    while (x < dur) {
      const k = x / dur;
      noiseShot(whiteBuf, t + x, [[0.003, 0.06 + 0.16 * k], [0.07, 0.0001]], 'bandpass', 1800 + (i % 2) * 300, 1.2);
      noiseShot(brownBuf, t + x, [[0.003, 0.05 + 0.12 * k], [0.06, 0.0001]], 'lowpass', 300, 0.7);
      x += 0.075 - 0.04 * k;
      i++;
    }
  }

  function win() {
    unlock();
    const t = t0();
    const notes = [523, 659, 784, 1047, 784, 1047, 1319];
    notes.forEach((n, i) => tone(n, t + i * 0.09, 0.32, 'triangle', 0.17));
    [523, 659, 784, 1047].forEach((n) => tone(n, t + 0.7, 1.3, 'sine', 0.1));
    for (let i = 0; i < 10; i++) tone(1800 + Math.random() * 1600, t + 0.8 + i * 0.07, 0.15, 'sine', 0.035);
  }

  /* ---------- 煙火 ----------
   * pan: -1（左）～ 1（右）；dist: 0（近）～ 1（遠，較小聲、較悶、延遲較多） */
  function panner(pan) {
    const out = ac.createGain();
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(p); p.connect(master);
    } else out.connect(master);
    return out;
  }

  /* 升空：上揚的哨音＋氣流聲 */
  function fireworkLaunch(pan, dur) {
    if (!ac || muted) return;
    const t = t0();
    const d = dur || 0.55;
    const out = panner(pan || 0);
    out.gain.value = VOL.fireworks * 0.55;
    noiseShot(whiteBuf, t, [[0.08, 0.18], [d * 0.8, 0.12], [d, 0.0001]], 'bandpass', 900, 6, out, 2600);
    if (Math.random() < 0.6) tone(900 + Math.random() * 300, t, d, 'sine', 0.05, 2200 + Math.random() * 500, out);
  }

  /* 爆開：低沉悶響（棕噪音＋下滑正弦）＋高頻劈啪尾巴 */
  function fireworkBoom(pan, dist) {
    if (!ac || muted) return;
    dist = dist == null ? Math.random() : dist;
    const t = t0() + dist * 0.12;
    const out = panner(pan || 0);
    out.gain.value = VOL.fireworks * (1 - dist * 0.45);
    const lpTop = 900 - dist * 450;
    noiseShot(brownBuf, t, [[0.008, 1.0], [0.25, 0.35], [1.6, 0.0001]], 'lowpass', lpTop, 0.6, out, 120);
    noiseShot(whiteBuf, t, [[0.005, 0.25], [0.12, 0.03], [0.5, 0.0001]], 'lowpass', 2500 - dist * 1200, 0.5, out, 400);
    tone(70 + Math.random() * 20, t, 0.7, 'sine', 0.45, 32, out);
    // 劈啪：隨機小爆點
    const n = 10 + (Math.random() * 14 | 0);
    for (let i = 0; i < n; i++) {
      const ct = t + 0.25 + Math.random() * 1.1;
      noiseShot(whiteBuf, ct, [[0.002, 0.08 + Math.random() * 0.12], [0.04, 0.0001]], 'highpass', 2500 + Math.random() * 3000, 0.7, out);
    }
  }

  function setMuted(m) {
    muted = !!m;
    localStorage.setItem(KEY_MUTED, muted ? '1' : '0');
    if (master) master.gain.setTargetAtTime(muted ? 0 : VOL.master, ac.currentTime, 0.05);
  }
  const isMuted = () => muted;

  return { unlock, click, select, tick, go, engineStart, engineSet, engineStop, drumroll, win, fireworkLaunch, fireworkBoom, setMuted, isMuted };
})();
