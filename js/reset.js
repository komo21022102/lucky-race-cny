/* ==========================================================
 * 主畫面的「重置」按鈕
 *  - 重新整理畫面：保留抽獎紀錄（進行中的那一輪會照原結果恢復）
 *  - 全部重抽：清除目前模式的所有紀錄、獎品重新洗牌
 *    為避免誤觸，需在 5 秒內再按一次確認
 * 只呼叫 LR.Store.reset（與管理頁相同），不更動抽獎流程。
 * ========================================================== */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const dlg = $('resetDlg'), redraw = $('rsRedraw');
  if (!dlg || !$('btnReset')) return;
  let armTimer = 0;

  function disarm() {
    clearTimeout(armTimer);
    redraw.classList.remove('armed');
    $('rsRedrawLabel').textContent = '全部重抽';
    $('rsRedrawHint').textContent = '清除所有抽獎紀錄、獎品重新洗牌（無法復原）';
  }
  function open() { disarm(); dlg.classList.add('show'); }
  function close() { disarm(); dlg.classList.remove('show'); }

  $('btnReset').addEventListener('click', open);
  $('rsCancel').addEventListener('click', close);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  // 對話框開著時，不讓按鍵傳到主畫面（避免 Enter 觸發開始衝刺）
  window.addEventListener('keydown', (e) => {
    if (!dlg.classList.contains('show')) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') close();
  }, true);

  $('rsReload').addEventListener('click', () => location.reload());

  redraw.addEventListener('click', () => {
    if (!redraw.classList.contains('armed')) {
      redraw.classList.add('armed');
      $('rsRedrawLabel').textContent = '確定要全部重抽？再按一次';
      const mode = LR.Store.getMode();
      $('rsRedrawHint').textContent = `會清除「${LR.Store.MODE_LABEL[mode]}」的所有紀錄（5 秒內再按一次才會執行）`;
      armTimer = setTimeout(disarm, 5000);
      return;
    }
    LR.Store.reset(LR.Store.getMode());
    location.reload();
  });
})();
