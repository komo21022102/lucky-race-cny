/* ==========================================================
 * 16 隻小羊車手：資料 + 2D 插畫（SVG，扁平手繪風）
 *  - LR.sheepOf(driver)  取得第 n 號車手的小羊設定
 *  - LR.sheepSVG(driver, opt) 產生小羊插畫（全身 / 只有頭）
 * 3D 版小羊在 render3d.js（makeSheep），用同一份設定。
 * 名字與造型可在 config.js 的 sheep 陣列修改。
 * ========================================================== */
window.LR = window.LR || {};

(function () {
  'use strict';
  const DEFAULT = [
    { name: '咩寶', wool: '#FFF8EC', face: '#F3D3BD', acc: 'scarf' },
    { name: '綿綿', wool: '#F7D6DA', face: '#F6DCC8', acc: 'flower' },
    { name: '阿財', wool: '#FFF8EC', face: '#3B2B27', acc: 'hat' },
    { name: '湯圓', wool: '#F3E6CC', face: '#F3D3BD', acc: 'bow' },
    { name: '福福', wool: '#FFF8EC', face: '#E9C2A6', acc: 'headband' },
    { name: '小金', wool: '#F4DFA8', face: '#F3D3BD', acc: 'crown' },
    { name: '豆豆', wool: '#E6DFD6', face: '#3B2B27', acc: 'glasses' },
    { name: '糖糖', wool: '#FBE3E6', face: '#F6DCC8', acc: 'beanie' },
    { name: '旺旺', wool: '#FFF8EC', face: '#D9A88A', acc: 'horns' },
    { name: '年糕', wool: '#EAD3B0', face: '#F3D3BD', acc: 'bell' },
    { name: '雲朵', wool: '#FFFFFF', face: '#F3D3BD', acc: 'goggles' },
    { name: '喜喜', wool: '#F7D6DA', face: '#3B2B27', acc: 'coin' },
    { name: '毛毛', wool: '#E6DFD6', face: '#F3D3BD', acc: 'sprout' },
    { name: '小春', wool: '#FFF8EC', face: '#F6DCC8', acc: 'lantern' },
    { name: '棉花', wool: '#F3E6CC', face: '#3B2B27', acc: 'scarfGreen' },
    { name: '樂樂', wool: '#FBE3E6', face: '#E9C2A6', acc: 'hongbao' },
  ];

  LR.sheepOf = function (driver) {
    const list = (LR.CONFIG && LR.CONFIG.sheep && LR.CONFIG.sheep.length) ? LR.CONFIG.sheep : DEFAULT;
    return list[(driver - 1) % list.length];
  };
  LR.sheepName = (driver) => LR.sheepOf(driver).name;

  const RED = '#C8323A', GOLD = '#E7B64A', GOLD_D = '#C98E2E', INK = '#3B2420', PINK = '#EE9AA8', GREEN = '#3F7D4E';
  const dark = (hex) => hex === '#3B2B27';

  /* 頭部（以 60,52 為臉中心） */
  function head(s) {
    const f = s.face, eye = dark(f) ? '#FFF4DC' : INK;
    let o = '';
    // 耳朵
    // 耳朵包在 <g> 裡，CSS 動畫只轉外層，不會干擾內層的 transform 屬性
    o += `<g class="ear l"><ellipse cx="30" cy="50" rx="13" ry="7" fill="${f}" transform="rotate(-25 30 50)"/><ellipse cx="30" cy="50" rx="7" ry="3.5" fill="${PINK}" opacity=".7" transform="rotate(-25 30 50)"/></g>`;
    o += `<g class="ear r"><ellipse cx="90" cy="50" rx="13" ry="7" fill="${f}" transform="rotate(25 90 50)"/><ellipse cx="90" cy="50" rx="7" ry="3.5" fill="${PINK}" opacity=".7" transform="rotate(25 90 50)"/></g>`;
    // 臉
    o += `<ellipse cx="60" cy="58" rx="22" ry="24" fill="${f}"/>`;
    // 頭頂羊毛
    o += [[46, 36, 10], [58, 31, 11], [71, 35, 10], [52, 40, 8], [66, 40, 8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${s.wool}"/>`).join('');
    // 眼睛、腮紅、嘴
    o += `<ellipse cx="51" cy="58" rx="3.2" ry="4" fill="${eye}"/><ellipse cx="69" cy="58" rx="3.2" ry="4" fill="${eye}"/>`;
    o += `<circle cx="52" cy="56.6" r="1.1" fill="#fff"/><circle cx="70" cy="56.6" r="1.1" fill="#fff"/>`;
    o += `<ellipse cx="45" cy="67" rx="5" ry="3" fill="${PINK}" opacity=".75"/><ellipse cx="75" cy="67" rx="5" ry="3" fill="${PINK}" opacity=".75"/>`;
    o += `<path d="M56 70 Q60 74 64 70" fill="none" stroke="${eye}" stroke-width="2" stroke-linecap="round"/>`;
    return o;
  }

  /* 配件（頭部座標系） */
  function accessory(s) {
    switch (s.acc) {
      case 'hat': return `<path d="M44 34 L46 16 Q60 10 74 16 L76 34 Z" fill="${RED}"/><rect x="40" y="31" width="40" height="7" rx="3" fill="${GOLD}"/><ellipse cx="34" cy="24" rx="9" ry="4" fill="${GOLD}" transform="rotate(-20 34 24)"/><ellipse cx="86" cy="24" rx="9" ry="4" fill="${GOLD}" transform="rotate(20 86 24)"/><circle cx="60" cy="22" r="4" fill="${GOLD}"/>`;
      case 'flower': return `<g transform="translate(80 30)">${[0, 1, 2, 3, 4].map((k) => `<circle cx="${(Math.cos(k * 1.2566) * 6).toFixed(1)}" cy="${(Math.sin(k * 1.2566) * 6).toFixed(1)}" r="5" fill="${PINK}"/>`).join('')}<circle r="3.5" fill="${GOLD}"/></g>`;
      case 'bow': return `<g transform="translate(60 24)"><path d="M0 0 L-14 -8 L-14 8 Z" fill="${RED}"/><path d="M0 0 L14 -8 L14 8 Z" fill="${RED}"/><circle r="4" fill="#E04E4A"/></g>`;
      case 'headband': return `<path d="M38 44 Q60 32 82 44" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"/><rect x="54" y="32" width="12" height="12" rx="2" fill="${GOLD}" transform="rotate(45 60 38)"/>`;
      case 'crown': return `<path d="M46 30 L46 18 L53 25 L60 14 L67 25 L74 18 L74 30 Z" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="1.5"/><circle cx="60" cy="25" r="2.5" fill="${RED}"/>`;
      case 'glasses': return `<g fill="none" stroke-width="2.4"><circle cx="51" cy="58" r="8" stroke="${GOLD_D}"/><circle cx="69" cy="58" r="8" stroke="${GOLD_D}"/><path d="M59 58 L61 58" stroke="${GOLD_D}"/></g>`;
      case 'beanie': return `<path d="M38 38 Q40 14 60 14 Q80 14 82 38 Z" fill="${RED}"/><rect x="37" y="33" width="46" height="8" rx="4" fill="#E9DCC8"/><circle cx="60" cy="12" r="6" fill="#FFF4DC"/>`;
      case 'horns': return `<g fill="none" stroke="${GOLD}" stroke-width="5" stroke-linecap="round"><path d="M42 36 Q28 26 30 40 Q32 48 40 44"/><path d="M78 36 Q92 26 90 40 Q88 48 80 44"/></g>`;
      case 'bell': return `<path d="M42 80 Q60 88 78 80" fill="none" stroke="${RED}" stroke-width="5" stroke-linecap="round"/><circle cx="60" cy="88" r="6" fill="${GOLD}"/><rect x="58.5" y="89" width="3" height="4" fill="${GOLD_D}"/>`;
      case 'goggles': return `<path d="M36 42 Q60 30 84 42" fill="none" stroke="#5E2A25" stroke-width="5"/><circle cx="51" cy="37" r="7" fill="#BFE0E8" stroke="${GOLD}" stroke-width="3"/><circle cx="69" cy="37" r="7" fill="#BFE0E8" stroke="${GOLD}" stroke-width="3"/>`;
      case 'coin': return `<path d="M44 78 Q60 86 76 78" fill="none" stroke="${RED}" stroke-width="3"/><circle cx="60" cy="88" r="8" fill="${GOLD}"/><rect x="57" y="85" width="6" height="6" fill="${GOLD_D}"/>`;
      case 'sprout': return `<path d="M60 26 L60 14" stroke="${GREEN}" stroke-width="3"/><ellipse cx="53" cy="12" rx="7" ry="4" fill="#5FA36A" transform="rotate(-25 53 12)"/><ellipse cx="67" cy="12" rx="7" ry="4" fill="#5FA36A" transform="rotate(25 67 12)"/>`;
      case 'lantern': return `<line x1="88" y1="52" x2="92" y2="64" stroke="${GOLD}" stroke-width="2"/><ellipse cx="93" cy="72" rx="7" ry="8" fill="${RED}"/><rect x="89" y="62" width="8" height="3" fill="${GOLD}"/><rect x="89" y="79" width="8" height="3" fill="${GOLD}"/>`;
      case 'scarf': return `<path d="M40 78 Q60 90 80 78 L80 84 Q60 96 40 84 Z" fill="${RED}"/><rect x="70" y="84" width="8" height="14" rx="2" fill="${RED}"/>`;
      case 'scarfGreen': return `<path d="M40 78 Q60 90 80 78 L80 84 Q60 96 40 84 Z" fill="${GREEN}"/><rect x="70" y="84" width="8" height="14" rx="2" fill="${GREEN}"/><path d="M44 82 L76 82" stroke="#F6CF5F" stroke-width="1.5" stroke-dasharray="3 3"/>`;
      default: return '';
    }
  }

  /* 全身（身體羊毛 + 腳）；hongbao 這個造型拿著紅包 */
  function body(s) {
    let o = '';
    o += `<rect x="44" y="104" width="7" height="12" rx="3" fill="${s.face}"/><rect x="69" y="104" width="7" height="12" rx="3" fill="${s.face}"/>`;
    o += [[40, 92, 14], [60, 88, 17], [80, 92, 14], [48, 104, 12], [72, 104, 12], [60, 104, 13]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${s.wool}"/>`).join('');
    if (s.acc === 'hongbao') o += `<g class="hold"><rect x="70" y="88" width="20" height="26" rx="3" fill="#E04E4A" stroke="#FFF4DC" stroke-width="2" transform="rotate(12 80 100)"/><circle cx="80" cy="98" r="4" fill="${GOLD}"/></g>`;
    return o;
  }

  /* opt.full: 全身；opt.cls: 外層 class */
  LR.sheepSVG = function (driver, opt) {
    opt = opt || {};
    const s = LR.sheepOf(driver);
    const vb = opt.full ? '0 0 120 124' : '14 6 92 92';
    const outline = `filter="url(#sheepLine)"`;
    return `<svg class="sheep ${opt.cls || ''}" viewBox="${vb}" aria-hidden="true"><g ${outline}>${opt.full ? body(s) : ''}<g class="sheep-head">${head(s)}${accessory(s)}</g></g></svg>`;
  };
})();
