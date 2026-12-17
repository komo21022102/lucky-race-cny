/* ==========================================================
 * 抽獎資料：洗牌、一對一對應、localStorage 存取、紀錄、指令通道
 * 主畫面 (index.html) 與管理頁 (admin.html) 共用
 * ========================================================== */
window.LR = window.LR || {};

LR.Store = (function () {
  'use strict';
  const C = LR.CONFIG;
  const PFX = C.storagePrefix;
  const KEY_MODE = PFX + '.mode';
  const KEY_CMD = PFX + '.cmd';
  const MODES = ['formal', 'test'];
  const MODE_LABEL = { formal: '正式抽獎模式', test: '測試模式' };
  const pad = LR.pad;

  const stateKey = (mode) => PFX + '.state.' + mode;
  const nowISO = () => new Date().toISOString();

  /* 以 crypto 產生無偏差的亂數整數 [0, n) */
  function randInt(n) {
    const limit = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* 建立車手 → 獎品的隱藏一對一對應。
   * avoidSame=true 時以「拒絕取樣」產生均勻分布的錯排（沒有人抽到同號），
   * 每位車手抽到其他任一號獎品的機率皆相同。 */
  function makeAssignment(n, avoidSame) {
    const prizes = Array.from({ length: n }, (_, i) => i + 1);
    for (let guard = 0; guard < 100000; guard++) {
      shuffleInPlace(prizes);
      if (!avoidSame || n < 2 || prizes.every((p, i) => p !== i + 1)) break;
    }
    const map = {};
    prizes.forEach((p, i) => { map[i + 1] = p; });
    return map;
  }

  function createState(mode) {
    const n = C.count;
    return {
      schema: 1,
      mode,
      eventId: 'EV-' + Date.now().toString(36).toUpperCase() + '-' + randInt(46656).toString(36).toUpperCase(),
      createdAt: nowISO(),
      updatedAt: nowISO(),
      count: n,
      maze: { seed: randInt(2147483646) + 1, rows: C.mazeRows, loopRatio: C.mazeLoopRatio },
      assignment: makeAssignment(n, C.avoidSameNumber),
      records: [],
      current: null,
    };
  }

  function getMode() {
    const m = localStorage.getItem(KEY_MODE);
    return MODES.includes(m) ? m : 'formal';
  }
  function setMode(m) {
    if (!MODES.includes(m)) throw new Error('未知的模式');
    localStorage.setItem(KEY_MODE, m);
  }

  function read(mode) {
    const raw = localStorage.getItem(stateKey(mode));
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      const err = new Error('抽獎資料損毀，無法讀取（JSON 解析失敗）。為避免重新洗牌，系統不會自動覆蓋，請到管理頁確認。');
      err.code = 'CORRUPT';
      throw err;
    }
  }

  function validate(s) {
    const p = [];
    if (!s || s.schema !== 1) return ['資料版本不符'];
    const n = s.count;
    if (!(n >= 2)) return ['車手數量錯誤'];
    const seen = new Set();
    for (let d = 1; d <= n; d++) {
      const pr = s.assignment && s.assignment[d];
      if (!(pr >= 1 && pr <= n)) { p.push(`車手 ${pad(d)} 缺少對應獎品`); continue; }
      if (seen.has(pr)) p.push(`獎品 ${pad(pr)} 被重複對應`);
      seen.add(pr);
    }
    const ds = new Set(), ps = new Set();
    (s.records || []).forEach((r) => {
      if (ds.has(r.driver)) p.push(`車手 ${pad(r.driver)} 重複抽獎`);
      if (ps.has(r.prize)) p.push(`獎品 ${pad(r.prize)} 重複抽出`);
      if (s.assignment[r.driver] !== r.prize) p.push(`第 ${r.seq} 筆紀錄與對應表不一致`);
      ds.add(r.driver); ps.add(r.prize);
    });
    if (s.current && !(s.records || []).some((r) => r.driver === s.current.driver && r.prize === s.current.prize)) {
      p.push('進行中的抽獎缺少對應紀錄');
    }
    return p;
  }

  /* 讀取（不存在就建立新的活動並立即洗牌存檔） */
  function load(mode) {
    let s = read(mode);
    if (!s) {
      s = createState(mode);
      save(s);
    }
    const problems = validate(s);
    if (problems.length) {
      const err = new Error('抽獎資料檢查未通過：' + problems.join('；'));
      err.code = 'INVALID';
      throw err;
    }
    return s;
  }

  function save(s) {
    s.updatedAt = nowISO();
    localStorage.setItem(stateKey(s.mode), JSON.stringify(s));
  }

  const drawnDrivers = (s) => new Set(s.records.map((r) => r.driver));
  const drawnPrizes = (s) => new Set(s.records.map((r) => r.prize));

  /* 開始一輪：在動畫開始「之前」就寫入紀錄，確保中途重新整理也能恢復結果 */
  function beginDraw(s, driver) {
    if (s.current) throw new Error('上一輪還沒結束，請先按「下一位」');
    if (!(driver >= 1 && driver <= s.count)) throw new Error('車手編號錯誤');
    if (drawnDrivers(s).has(driver)) throw new Error(`${pad(driver)} 號車手已經抽過了`);
    const prize = s.assignment[driver];
    if (drawnPrizes(s).has(prize)) throw new Error('資料異常：獎品已被抽出');
    const rec = {
      seq: s.records.length + 1,
      driver,
      prize,
      startedAt: nowISO(),
      revealedAt: null,
    };
    s.records.push(rec);
    s.current = { driver, prize, startedAt: rec.startedAt };
    save(s);
    return rec;
  }

  function markRevealed(s) {
    if (!s.current) return;
    const r = s.records.find((x) => x.driver === s.current.driver);
    if (r && !r.revealedAt) { r.revealedAt = nowISO(); save(s); }
  }

  function completeDraw(s) {
    if (!s.current) return;
    markRevealed(s);
    s.current = null;
    save(s);
  }

  function reset(mode) {
    const s = createState(mode);
    save(s);
    return s;
  }

  /* 管理頁 → 主畫面 的指令通道 */
  function sendCmd(type) {
    localStorage.setItem(KEY_CMD, JSON.stringify({ type, nonce: Date.now() + '-' + Math.random().toString(36).slice(2) }));
  }
  function readCmd() {
    try { return JSON.parse(localStorage.getItem(KEY_CMD) || 'null'); } catch (e) { return null; }
  }

  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const p2 = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }

  function toCSV(s) {
    const esc = (v) => {
      const t = String(v == null ? '' : v);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const rows = [['順序', '車手編號', '獎品編號', '獎品名稱', '開始時間', '揭曉時間', '模式', '活動ID']];
    s.records.forEach((r) => {
      rows.push([r.seq, pad(r.driver), pad(r.prize), C.prizeNames[r.prize] || '', fmtTime(r.startedAt), fmtTime(r.revealedAt), MODE_LABEL[s.mode], s.eventId]);
    });
    return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  }

  return {
    KEY_MODE, KEY_CMD, MODES, MODE_LABEL,
    stateKey, getMode, setMode, read, load, save, validate, reset,
    drawnDrivers, drawnPrizes, beginDraw, markRevealed, completeDraw,
    sendCmd, readCmd, toCSV, fmtTime, makeAssignment,
  };
})();
