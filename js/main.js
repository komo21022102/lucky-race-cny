/* ==========================================================
 * 主畫面流程控制
 * idle → selected → countdown → racing → reveal → (下一位) idle … → finished
 * 渲染：有 WebGL 用 3D（Three.js），否則自動改用 2D 等距版本
 * ========================================================== */
(function () {
  'use strict';
  const C = LR.CONFIG, S = LR.Store, A = LR.Audio, FX = LR.FX, MZ = LR.Maze, GS = LR.GiftShow;
  const pad = LR.pad;
  const $ = (id) => document.getElementById(id);
  let W = 1920, H = 1080;           // 直式手機版：1080×1920
  let portrait = false;
  const REVEAL_DELAY = 1000; // 車抵達後，先在賽道上看盒蓋彈開，再切到開箱畫面

  let R = LR.Render;
  let mode, state, maze;
  let cars = [];
  let phase = 'idle';
  let selected = null;
  let race = null;           // { driver, prize, route, t, recovered }
  let revealT = 0;
  let revealOpen = false;
  let timers = [];
  let lastCmdNonce = null;
  let time = 0;

  /* ---------- 選擇渲染器 ---------- */
  function pickRenderer() {
    const force2d = /[?&]renderer=2d\b/.test(location.search);
    if (!force2d && LR.Render3D && LR.Render3D.supported()) {
      try {
        LR.Render3D.init({ gl: $('gl'), labels: $('board') });
        R = LR.Render3D;
        document.body.classList.add('webgl');
        return;
      } catch (e) {
        console.warn('WebGL 初始化失敗，改用 2D 版本', e);
        $('gl').style.display = 'none';
      }
    }
    R = LR.Render;
    R.init({ labels: $('board') });
  }

  /* ---------- 版面縮放（橫式 1920×1080／直式手機 1080×1920，等比放大縮小） ---------- */
  function fitStage() {
    // 直式螢幕（手機直拿）且有 3D 時，切成直式版面；2D 備援維持橫式
    const wantPortrait = R && R.kind === '3d' && !!R.setLayout && window.innerHeight > window.innerWidth * 1.05;
    // 直式：寬固定 1080，高度依手機長寬比（1700～2400），避免上下黑邊
    const wantH = wantPortrait ? Math.round(Math.max(1700, Math.min(2400, 1080 * window.innerHeight / window.innerWidth))) : 1080;
    if (wantPortrait !== portrait || wantH !== H || !fitStage.done) {
      fitStage.done = true;
      portrait = wantPortrait;
      W = portrait ? 1080 : 1920; H = wantH;
      document.body.classList.toggle('portrait', portrait);
      const st = $('stage');
      st.style.width = W + 'px'; st.style.height = H + 'px';
      st.style.setProperty('--extra', ((H - 1920) / 2) + 'px');
      ['gl', 'board', 'fx'].forEach((id) => { $(id).style.width = W + 'px'; $(id).style.height = H + 'px'; });
      if (R.setLayout) R.setLayout(W, H, portrait);
      if (FX.setLayout) FX.setLayout(W, H);
      if (GS.setLayout) GS.setLayout(portrait);
      if (LR.Decor && LR.Decor.layout) LR.Decor.layout(W, H, portrait);
    }
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    $('stage').style.transform = `translate(${(window.innerWidth - W * s) / 2}px, ${(window.innerHeight - H * s) / 2}px) scale(${s})`;
    const rs = Math.max(1, Math.min(2, s * (window.devicePixelRatio || 1)));
    R.setScale(rs);
    FX.setScale(rs);
  }

  /* ---------- 啟動 / 重新載入 ---------- */
  function boot() {
    clearTimers();
    A.engineStop();
    FX.clear();
    GS.stop();
    hideOverlays();
    document.body.classList.remove('cinema', 'racing');
    $('fatal').classList.remove('show');

    mode = S.getMode();
    document.body.classList.toggle('test-mode', mode === 'test');
    try {
      state = S.load(mode);
    } catch (e) {
      $('fatalMsg').textContent = e.message;
      $('fatal').classList.add('show');
      state = null;
      return;
    }

    maze = MZ.generate(state.count, state.maze.rows, state.maze.seed, state.maze.loopRatio);
    R.setup({ cols: state.count, rows: state.maze.rows, maze, seed: state.maze.seed });

    const drawn = S.drawnDrivers(state);
    cars = [];
    for (let i = 0; i < state.count; i++) {
      const d = i + 1;
      const car = { driver: d, col: i, color: LR.carColor(i), x: i + 0.5, y: state.maze.rows + 0.5, dx: 0, dy: -1, status: 'parked' };
      if (drawn.has(d) && !(state.current && state.current.driver === d)) parkAtPrize(car, state.assignment[d]);
      cars.push(car);
    }
    R.refresh(S.drawnDrivers(state));
    buildChips();

    selected = null;
    race = null;
    if (state.current) {
      recoverCurrent();
    } else {
      setPhase(remaining() === 0 ? 'finished' : 'idle');
      R.snap({ mode: 'overview' });
    }
    updateHUD();
  }

  function parkAtPrize(car, prize) {
    car.x = prize - 0.5;
    car.y = MZ.END_Y;
    car.dx = 0; car.dy = -1;
    car.status = 'done';
  }

  const remaining = () => state.count - state.records.length;

  /* ---------- 介面 ---------- */
  function buildChips() {
    const box = $('chips');
    box.innerHTML = '';
    box.style.gridTemplateColumns = `repeat(${state.count <= 16 ? Math.min(8, state.count) : 10}, 1fr)`;
    box.classList.toggle('with-sheep', !!LR.sheepSVG && state.count <= 16);
    for (let i = 0; i < state.count; i++) {
      const b = document.createElement('button');
      b.className = 'chip';
      if (LR.sheepSVG && state.count <= 16) b.innerHTML = LR.sheepSVG(i + 1) + `<b>${pad(i + 1)}</b>`;
      else b.textContent = pad(i + 1);
      b.style.setProperty('--c', LR.carColor(i));
      b.dataset.driver = i + 1;
      b.setAttribute('aria-label', `${pad(i + 1)} 號 ${LR.sheepName ? LR.sheepName(i + 1) : '車手'}`);
      b.addEventListener('click', () => trySelect(i + 1));
      box.appendChild(b);
    }
  }

  function updateHUD() {
    if (!state) return;
    const drawn = S.drawnDrivers(state);
    const n = state.count;
    $('remain').textContent = remaining();
    $('remainTotal').textContent = '/ ' + n;
    $('progress').textContent = state.records.length;
    $('progressTotal').textContent = '/ ' + n;
    $('bar').style.width = (state.records.length / n * 100) + '%';
    document.querySelectorAll('.chip').forEach((b) => {
      const d = +b.dataset.driver;
      const used = drawn.has(d);
      b.disabled = used || !(phase === 'idle' || phase === 'selected');
      if (used) {
        const rec = state.records.find((r) => r.driver === d);
        b.dataset.prize = rec && (!state.current || state.current.driver !== d) ? '→' + pad(rec.prize) : '';
      } else b.dataset.prize = '';
      b.classList.toggle('sel', selected === d);
    });
    const sel = $('selInfo');
    if (phase === 'finished') sel.innerHTML = '<span class="hint">全部車手都已出發，抽獎完成！</span>';
    else if (selected) sel.innerHTML = (LR.sheepSVG ? `<span class="sel-sheep">${LR.sheepSVG(selected, { full: true })}</span>` : '') + `<span class="swatch" style="background:${LR.carColor(selected - 1)}">${pad(selected)}</span> ${LR.sheepName ? LR.sheepName(selected) + ' ' : '號車手 '}準備就緒！`;
    else sel.innerHTML = '<span class="hint">點選賽道上的小羊車手，或下方編號</span>';
    $('btnGo').disabled = !(phase === 'selected');
    document.body.classList.toggle('muted', A.isMuted());
  }

  function setPhase(p) {
    phase = p;
    document.body.classList.toggle('cinema', p === 'countdown' || p === 'racing' || p === 'reveal');
    document.body.classList.toggle('racing', p === 'racing' || p === 'countdown');
    $('finished').classList.toggle('show', p === 'finished');
    updateHUD();
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function hideOverlays() {
    $('reveal').classList.remove('show', 'opened', 'recovered');
    $('countdown').classList.remove('show');
    revealOpen = false;
  }

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  /* ---------- 選擇車手 ---------- */
  function trySelect(d) {
    if (!state) return;
    if (!(phase === 'idle' || phase === 'selected')) return;
    if (S.drawnDrivers(state).has(d)) { toast(`${pad(d)} 號車手已經抽過了`); return; }
    if (selected === d) return;
    selected = d;
    A.select();
    setPhase('selected');
  }

  function deselect() {
    if (phase !== 'selected') return;
    selected = null;
    setPhase('idle');
  }

  /* ---------- 開始衝刺 ---------- */
  function startRace() {
    if (phase !== 'selected' || !selected) return;
    A.unlock();
    let rec;
    try {
      rec = S.beginDraw(state, selected); // ★ 先寫入結果，再播放動畫
    } catch (e) {
      toast(e.message);
      return;
    }
    const route = MZ.route(maze, selected - 1, rec.prize - 1, C.race);
    race = { driver: selected, prize: rec.prize, route, t: 0, recovered: false };
    cars[selected - 1].status = 'racing';
    R.refresh(S.drawnDrivers(state));
    setPhase('countdown');
    $('hudDriver').textContent = pad(selected);
    if (LR.sheepName && $('hudName')) $('hudName').textContent = LR.sheepName(selected);
    runCountdown();
  }

  function runCountdown() {
    const el = $('cdNum');
    const box = $('countdown');
    box.classList.add('show');
    const seq = ['3', '2', '1', 'GO!'];
    seq.forEach((txt, i) => {
      timers.push(setTimeout(() => {
        el.textContent = txt;
        el.className = '';
        void el.offsetWidth;
        el.className = 'pop' + (i === 3 ? ' go-word' : '');
        if (i < 3) A.tick(); else A.go();
        if (i === 3) beginDriving();
      }, i * C.countdown.stepMs));
    });
    timers.push(setTimeout(() => box.classList.remove('show'), seq.length * C.countdown.stepMs + 100));
  }

  function beginDriving() {
    if (phase !== 'countdown') return;
    setPhase('racing');
    A.engineStart();
  }

  function skip() {
    if (phase === 'countdown' || phase === 'racing') {
      clearTimers();
      $('countdown').classList.remove('show');
      race.t = race.route.T;
      arrive(true);
    }
  }

  function arrive(skipped) {
    A.engineStop();
    parkAtPrize(cars[race.driver - 1], race.prize);
    S.markRevealed(state);
    setPhase('reveal');
    revealT = 0;
    timers.push(setTimeout(() => showReveal(false), skipped ? 500 : REVEAL_DELAY));
  }

  function showReveal(recovered) {
    const d = race.driver, p = race.prize;
    const tag = $('rvDriver');
    tag.textContent = pad(d);
    tag.style.background = LR.carColor(d - 1);
    if (GS.setDriver) GS.setDriver(d);
    if (LR.sheepSVG) { $('rvSheep').innerHTML = LR.sheepSVG(d, { full: true }); $('rvSheepName').textContent = LR.sheepName(d); }
    $('rvPrize').textContent = pad(p);
    $('rvName').textContent = C.prizeNames[p] || '';
    const rv = $('reveal');
    rv.classList.remove('show', 'opened');
    void rv.offsetWidth;
    rv.classList.add('show');
    rv.classList.toggle('recovered', !!recovered);
    revealOpen = false;
    if (!recovered) A.drumroll(GS.OPEN_AT - 0.45);
    GS.play('#E8452F', () => {
      rv.classList.add('opened');
      revealOpen = true;
      FX.celebrate(W / 2, portrait ? 760 + (H - 1920) / 2 : 360);
      A.win();
      timers.push(setTimeout(() => $('btnNext').focus(), 400));
    }, !!recovered);
  }

  function next() {
    if (phase !== 'reveal' || !revealOpen) return;
    A.click();
    S.completeDraw(state);
    clearTimers();
    FX.clear();
    GS.stop();
    hideOverlays();
    cars[race.driver - 1].status = 'done';
    race = null;
    selected = null;
    R.refresh(S.drawnDrivers(state));
    setPhase(remaining() === 0 ? 'finished' : 'idle');
  }

  /* 意外重新整理：直接恢復到本輪揭曉畫面（結果早已寫入） */
  function recoverCurrent() {
    const cur = state.current;
    race = { driver: cur.driver, prize: cur.prize, route: null, t: 0, recovered: true };
    parkAtPrize(cars[cur.driver - 1], cur.prize);
    S.markRevealed(state);
    revealT = 2;
    setPhase('reveal');
    R.snap(focusSpec());
    showReveal(true);
  }

  /* ---------- 鏡頭焦點 ---------- */
  function focusSpec() {
    if (phase === 'selected' && selected) {
      const c = cars[selected - 1];
      return { mode: 'select', x: c.x, y: c.y };
    }
    if ((phase === 'countdown' || phase === 'racing') && race) {
      const c = cars[race.driver - 1];
      return { mode: phase === 'racing' ? 'follow' : 'start', x: c.x, y: c.y, dx: c.dx, dy: c.dy };
    }
    if (phase === 'reveal' && race) return { mode: 'reveal', prize: race.prize };
    return { mode: 'overview' };
  }

  /* ---------- 主迴圈 ---------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    if (state) {
      if (phase === 'racing' && race && race.route) {
        race.t += dt;
        const p = MZ.at(race.route, race.t);
        const car = cars[race.driver - 1];
        car.x = p.x; car.y = p.y; car.dx = p.dx; car.dy = p.dy;
        A.engineSet(Math.min(1, p.speed / race.route.vmax));
        if (p.done) arrive(false);
      }
      if (phase === 'reveal') revealT += dt;
      const prizeOwner = {};
      state.records.forEach((r) => { prizeOwner[r.prize] = r.driver; });
      const revealing = phase === 'reveal' && race;
      const claimed = new Set();
      state.records.forEach((r) => {
        if (race && r.driver === race.driver && !revealing) return; // 抵達前不顯示為已抽出
        claimed.add(r.prize);
      });
      // 開箱畫面完全蓋住賽道時，降低 3D 繪製負擔
      const covered = revealOpen || ($('reveal').classList.contains('show') && revealT > REVEAL_DELAY / 1000 + 0.5);
      if (!covered || (Math.floor(time * 60) % 6 === 0)) {
        R.draw({
          focus: focusSpec(), time, phase, selected,
          activeDriver: race ? race.driver : null,
          cars, claimedPrizes: claimed, prizeOwner,
          highlightPrize: revealing ? race.prize : null,
          revealT,
        }, dt);
      }
    }
    FX.update(dt);
    FX.draw();
    requestAnimationFrame(frame);
  }

  /* ---------- 管理頁指令 / 跨視窗同步 ---------- */
  function pollCmd() {
    const cmd = S.readCmd();
    if (!cmd || cmd.nonce === lastCmdNonce) return;
    lastCmdNonce = cmd.nonce;
    if (cmd.type === 'skip') skip();
  }

  /* 備援：部分環境（例如直接以 file:// 開啟）storage 事件可能不觸發，改以輪詢偵測模式切換 / 重置 */
  function pollSync() {
    const m = S.getMode();
    if (m !== mode) { boot(); toast('已切換為「' + S.MODE_LABEL[mode] + '」'); return; }
    if (!state) return;
    try {
      const s = S.read(mode);
      if (s && s.eventId !== state.eventId) boot();
    } catch (e) { boot(); }
  }

  window.addEventListener('storage', (e) => {
    if (e.key === S.KEY_CMD) { pollCmd(); return; }
    if (e.key === S.KEY_MODE || (mode && e.key === S.stateKey(mode))) {
      boot();
      if (e.key === S.KEY_MODE) toast('已切換為「' + S.MODE_LABEL[mode] + '」');
    }
  });

  /* ---------- 事件 ---------- */
  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => toast('瀏覽器不允許全螢幕'));
    else document.exitFullscreen();
  }

  function stagePoint(e) {
    const r = $('board').getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
  }

  function bindEvents() {
    // 主畫面視角：拖曳調整傾斜／旋轉、滾輪縮放、雙擊重置（僅 3D、非比賽中）
    const canOrbit = () => R.orbit && (phase === 'idle' || phase === 'selected' || phase === 'finished');
    let drag = null, dragged = false;
    // 手機：雙指捏合縮放
    const touches = new Map();
    let pinchD = 0;
    const pinchDist = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    $('board').addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) { pinchD = pinchDist(); drag = null; dragged = true; return; }
      }
      if (!canOrbit()) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragged = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2 && canOrbit() && R.zoomBy) {
          const d = pinchDist();
          if (pinchD > 0 && d > 0) R.zoomBy(pinchD / d);
          pinchD = d;
          return;
        }
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!dragged && Math.hypot(dx, dy) < 6) return;
      if (!dragged) { dragged = true; $('board').setPointerCapture && $('board').setPointerCapture(e.pointerId); document.body.classList.add('orbiting'); }
      R.orbit(-dx * 0.18, dy * 0.14);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const endDrag = (e) => {
      if (e && touches.has(e.pointerId)) { touches.delete(e.pointerId); pinchD = 0; }
      drag = null; document.body.classList.remove('orbiting');
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    $('board').addEventListener('wheel', (e) => {
      if (!canOrbit()) return;
      e.preventDefault();
      R.zoomBy(Math.exp(e.deltaY * 0.0012));
    }, { passive: false });
    $('board').addEventListener('dblclick', () => { if (canOrbit()) R.resetView(); });
    $('btnView').addEventListener('click', () => { if (R.resetView) R.resetView(); });
    if (!R.orbit) $('btnView').style.display = 'none';

    $('board').addEventListener('click', (e) => {
      if (dragged) { dragged = false; return; }
      const [x, y] = stagePoint(e);
      const d = R.hitTest(x, y);
      if (d) trySelect(d);
    });
    $('board').addEventListener('mousemove', (e) => {
      const [x, y] = stagePoint(e);
      $('board').style.cursor = (phase === 'idle' || phase === 'selected') && R.hitTest(x, y) ? 'pointer' : 'default';
    });
    $('btnGo').addEventListener('click', startRace);
    $('btnNext').addEventListener('click', next);
    $('btnFull').addEventListener('click', toggleFullscreen);
    $('btnSound').addEventListener('click', () => { A.unlock(); A.setMuted(!A.isMuted()); updateHUD(); });
    $('btnAdmin').addEventListener('click', () => window.open('admin.html', 'luckyRaceAdmin', 'width=1200,height=860'));

    let digitBuf = '', digitTimer = null;
    const pick = () => { const d = parseInt(digitBuf, 10); digitBuf = ''; if (d >= 1 && state && d <= state.count) trySelect(d); };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key;
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        if (phase === 'selected') startRace();
        else if (phase === 'reveal') next();
      } else if (k === 'f' || k === 'F') toggleFullscreen();
      else if (k === 'm' || k === 'M') { A.unlock(); A.setMuted(!A.isMuted()); updateHUD(); }
      else if (k === 's' || k === 'S') skip();
      else if (k === 'Escape') deselect();
      else if (/^[0-9]$/.test(k)) {
        digitBuf += k;
        clearTimeout(digitTimer);
        if (digitBuf.length >= 2) pick(); else digitTimer = setTimeout(pick, 900);
      }
    });
    window.addEventListener('resize', fitStage);
    setInterval(pollCmd, 400);
    setInterval(pollSync, 1000);
  }

  /* ---------- 啟動 ---------- */
  $('brandTitle').textContent = C.title;
  $('brandSub').textContent = C.subtitle;
  $('tagline').textContent = C.tagline;
  pickRenderer();
  document.body.classList.toggle('r3d', R.kind === '3d');
  GS.init({ canvas: $('giftCv'), svg: $('giftSvg'), use3d: R.kind === '3d' });
  FX.init($('fx'));
  fitStage();
  const c0 = S.readCmd();
  lastCmdNonce = c0 ? c0.nonce : null; // 不重播舊指令
  bindEvents();
  boot();
  requestAnimationFrame(frame);

  // 方便除錯 / 自動化測試
  window.__luckyRace = {
    get phase() { return phase; }, get state() { return state; }, get race() { return race; },
    get renderer() { return R.kind; }, get revealOpen() { return revealOpen; },
    trySelect, startRace, skip, next,
  };
})();
