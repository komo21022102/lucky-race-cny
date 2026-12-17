/* ==========================================================
 * 管理頁：模式切換、紀錄、CSV 匯出、跳過動畫、重置（二次確認）
 * 透過 localStorage 與主畫面同步（storage 事件 + 輪詢）
 * ========================================================== */
(function () {
  'use strict';
  const C = LR.CONFIG, S = LR.Store, pad = LR.pad;
  const $ = (id) => document.getElementById(id);

  let mode = S.getMode();
  let state = null;

  function loadState() {
    mode = S.getMode();
    $('error').classList.remove('show');
    try {
      state = S.load(mode);
    } catch (e) {
      state = null;
      $('error').textContent = e.message + '（如需重新開始，可使用「重置活動」。）';
      $('error').classList.add('show');
    }
  }

  function render() {
    loadState();
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    const tag = $('modeTag');
    tag.textContent = S.MODE_LABEL[mode];
    tag.className = 'tag' + (mode === 'test' ? ' test' : '');
    const sum = $('summary');
    const rows = $('rows');
    rows.innerHTML = '';
    if (!state) {
      sum.innerHTML = '';
      $('empty').style.display = 'block';
      $('btnCsv').disabled = true;
      $('btnSkip').disabled = true;
      return;
    }
    const n = state.count, done = state.records.length;
    const cur = state.current;
    sum.innerHTML = `
      <div><small>剩餘獎品</small><b>${n - done} / ${n}</b></div>
      <div><small>抽獎進度</small><b>${done} / ${n}</b></div>
      <div class="wide"><small>進行中的一輪</small><b>${cur ? `${pad(cur.driver)} 號車手（主畫面尚未按「下一位」）` : '無'}</b></div>
      <div class="wide"><small>活動 ID</small><b>${state.eventId}</b></div>
      <div class="wide"><small>建立時間 / 最後更新</small><b>${S.fmtTime(state.createdAt)}　/　${S.fmtTime(state.updatedAt)}</b></div>`;
    $('btnCsv').disabled = done === 0;
    $('btnSkip').disabled = !cur;
    state.records.slice().reverse().forEach((r) => {
      const tr = document.createElement('tr');
      const live = cur && cur.driver === r.driver;
      tr.innerHTML = `
        <td class="num">${r.seq}</td>
        <td class="num"><span class="dot" style="background:${LR.carColor(r.driver - 1)}"></span>${pad(r.driver)}</td>
        <td class="num">${pad(r.prize)}</td>
        <td>${C.prizeNames[r.prize] || '—'}</td>
        <td>${S.fmtTime(r.startedAt)}</td>
        <td>${S.fmtTime(r.revealedAt) || '—'}</td>
        <td>${live ? '<span class="status-live">進行中</span>' : '完成'}</td>`;
      rows.appendChild(tr);
    });
    $('empty').style.display = done ? 'none' : 'block';
  }

  document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => {
    const target = b.dataset.mode;
    if (target === mode) return;
    let cur = null;
    try { cur = S.read(mode); } catch (e) { cur = null; }
    if (cur && cur.current) {
      alert('目前模式還有進行中的一輪（' + pad(cur.current.driver) + ' 號車手），請先在主畫面按「下一位」完成後再切換。');
      return;
    }
    if (target === 'formal' && !confirm('切換到「正式抽獎模式」？\n主畫面會立即切換，之後的抽獎都會列入正式紀錄。')) return;
    S.setMode(target);
    render();
  }));

  $('btnSkip').addEventListener('click', () => S.sendCmd('skip'));

  $('btnCsv').addEventListener('click', () => {
    if (!state) return;
    const blob = new Blob([S.toCSV(state)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    a.href = URL.createObjectURL(blob);
    a.download = `獎品衝刺賽_${mode === 'test' ? '測試' : '正式'}紀錄_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });

  // 重置：第一次確認（對話框）→ 第二次確認（輸入「重置」）
  const dlg = $('resetDlg');
  $('btnReset').addEventListener('click', () => {
    const label = S.MODE_LABEL[mode];
    if (!confirm(`即將重置「${label}」的活動資料。\n所有紀錄會被清除、獎品重新洗牌。\n\n要繼續嗎？`)) return;
    $('dlgMode').textContent = label;
    $('dlgInput').value = '';
    $('dlgOk').disabled = true;
    dlg.showModal();
    $('dlgInput').focus();
  });
  $('dlgInput').addEventListener('input', (e) => { $('dlgOk').disabled = e.target.value.trim() !== '重置'; });
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok' && $('dlgInput').value.trim() === '重置') {
      S.reset(mode);
      render();
      alert(`「${S.MODE_LABEL[mode]}」已重置，獎品已重新洗牌。`);
    }
  });

  window.addEventListener('storage', render);
  setInterval(render, 1500);
  render();
})();
