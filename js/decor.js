/* ==========================================================
 * 新春插畫裝飾層（純 SVG，扁平手繪風）
 *  - 點陣英文字（白色圓點）、點點燈串
 *  - 燈籠、元寶、紅包、鞭炮、梅花枝、金星、金幣、福字
 *  - 揭曉畫面：飄落的金幣與梅花
 * 只負責外觀，不碰抽獎流程。
 * ========================================================== */
window.LR = window.LR || {};

LR.Decor = (function () {
  'use strict';
  const C = LR.CONFIG;
  const NS = 'http://www.w3.org/2000/svg';

  /* ---------- 5×7 點陣字型 ---------- */
  const FONT = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '10001', '11001', '10101', '10011', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
    '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  };

  /* 把一行或多行文字畫成圓點；pitch = 點距 */
  function dotText(svg, lines, pitch, gapLine) {
    if (!svg) return;
    if (typeof lines === 'string') lines = [lines];
    const r = pitch * 0.36;
    let maxW = 0, out = '';
    lines.forEach((line, li) => {
      const y0 = li * (7 + (gapLine || 3)) * pitch;
      let x0 = 0;
      for (const ch of String(line).toUpperCase()) {
        const g = FONT[ch] || FONT[' '];
        for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) {
          if (g[y][x] === '1') {
            // 手繪感：每顆點的位置與大小稍微不規則
            const jx = (Math.random() - 0.5) * pitch * 0.12, jy = (Math.random() - 0.5) * pitch * 0.12;
            out += `<circle cx="${(x0 + x * pitch + r + jx).toFixed(1)}" cy="${(y0 + y * pitch + r + jy).toFixed(1)}" r="${(r * (0.88 + Math.random() * 0.2)).toFixed(1)}"/>`;
          }
        }
        x0 += 6 * pitch;
      }
      maxW = Math.max(maxW, x0 - pitch);
    });
    const h = (lines.length * 7 + (lines.length - 1) * (gapLine || 3)) * pitch;
    svg.setAttribute('width', Math.ceil(maxW + 2));
    svg.setAttribute('height', Math.ceil(h + 2));
    svg.setAttribute('viewBox', `0 0 ${Math.ceil(maxW + 2)} ${Math.ceil(h + 2)}`);
    svg.innerHTML = out;
  }

  /* ---------- 插畫元件（viewBox 皆為 100×100 為主） ---------- */
  const ART = {
    lantern: (fu) => `<svg viewBox="0 0 100 150">
      <line x1="50" y1="0" x2="50" y2="22" stroke="#5E2A25" stroke-width="3"/>
      <rect x="34" y="20" width="32" height="10" rx="3" fill="#E7B64A"/>
      <ellipse cx="50" cy="66" rx="42" ry="38" fill="#C8323A"/>
      <path d="M50 28 C26 40 26 92 50 104 M50 28 C74 40 74 92 50 104" fill="none" stroke="#A9282F" stroke-width="3"/>
      <ellipse cx="38" cy="54" rx="8" ry="14" fill="#E0564F" opacity=".7"/>
      ${fu ? '<text x="50" y="80" font-size="34" font-weight="900" text-anchor="middle" fill="#F6CF5F" font-family="PingFang TC,Noto Sans TC,serif">福</text>' : ''}
      <rect x="34" y="101" width="32" height="10" rx="3" fill="#E7B64A"/>
      <g stroke="#E7B64A" stroke-width="3"><line x1="44" y1="111" x2="42" y2="142"/><line x1="50" y1="111" x2="50" y2="146"/><line x1="56" y1="111" x2="58" y2="142"/></g>
    </svg>`,
    ingot: () => `<svg viewBox="0 0 120 80">
      <path d="M6 30 C20 36 34 38 40 30 C46 18 74 18 80 30 C86 38 100 36 114 30 C112 58 92 74 60 74 C28 74 8 58 6 30 Z" fill="#E7B64A"/>
      <ellipse cx="60" cy="28" rx="20" ry="13" fill="#F6CF5F"/>
      <path d="M14 40 C30 56 90 56 106 40" fill="none" stroke="#C98E2E" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="52" cy="24" rx="6" ry="4" fill="#FFF1C8"/>
    </svg>`,
    hongbao: () => `<svg viewBox="0 0 80 110">
      <rect x="4" y="4" width="72" height="102" rx="6" fill="#E04E4A" stroke="#FFF4DC" stroke-width="4"/>
      <path d="M4 30 Q40 56 76 30" fill="#B8302E"/>
      <circle cx="40" cy="44" r="12" fill="#F6CF5F"/>
      <text x="40" y="88" font-size="26" font-weight="900" text-anchor="middle" fill="#F6CF5F" font-family="PingFang TC,Noto Sans TC,serif">發</text>
    </svg>`,
    firecracker: () => {
      let s = '<svg viewBox="0 0 60 260"><path d="M30 0 Q32 20 30 40" stroke="#5E2A25" stroke-width="3" fill="none"/>';
      for (let i = 0; i < 7; i++) {
        const y = 36 + i * 30, x = i % 2 ? 36 : 24, rot = i % 2 ? 18 : -18;
        s += `<g transform="rotate(${rot} ${x} ${y + 12})"><rect x="${x - 8}" y="${y}" width="16" height="26" rx="3" fill="#C8323A" stroke="#7E1D20" stroke-width="1.5"/><rect x="${x - 8}" y="${y + 9}" width="16" height="5" fill="#F6CF5F"/></g>`;
      }
      s += '<path d="M30 250 l-6 8 M30 250 l6 8 M30 250 l0 10" stroke="#F6CF5F" stroke-width="3"/></svg>';
      return s;
    },
    plum: (flip) => {
      let s = `<svg viewBox="0 0 260 160"${flip ? ' style="transform:scaleX(-1)"' : ''}>
        <path d="M0 150 C60 120 90 80 150 70 C190 64 220 40 250 10" stroke="#5E2A25" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path d="M110 86 C120 60 140 44 160 30" stroke="#5E2A25" stroke-width="4" fill="none" stroke-linecap="round"/>
        <path d="M180 62 C200 80 215 90 238 96" stroke="#5E2A25" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      const fl = [[60, 118, 14], [100, 90, 12], [150, 68, 15], [160, 30, 11], [205, 44, 12], [236, 96, 11], [246, 14, 9], [128, 52, 9]];
      fl.forEach(([x, y, r], i) => {
        const col = i % 3 === 1 ? '#FFF4DC' : i % 3 === 2 ? '#F6B3BE' : '#E9899A';
        for (let k = 0; k < 5; k++) { const a = k * 1.2566 + i; s += `<circle cx="${(x + Math.cos(a) * r * 0.62).toFixed(1)}" cy="${(y + Math.sin(a) * r * 0.62).toFixed(1)}" r="${(r * 0.55).toFixed(1)}" fill="${col}"/>`; }
        s += `<circle cx="${x}" cy="${y}" r="${(r * 0.3).toFixed(1)}" fill="#E7B64A"/>`;
      });
      return s + '</svg>';
    },
    star: (col) => `<svg viewBox="0 0 100 100"><path d="M50 4 C54 38 62 46 96 50 C62 54 54 62 50 96 C46 62 38 54 4 50 C38 46 46 38 50 4 Z" fill="${col || '#F6CF5F'}"/></svg>`,
    coin: () => `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#E7B64A"/><circle cx="50" cy="50" r="36" fill="none" stroke="#C98E2E" stroke-width="5"/><rect x="38" y="38" width="24" height="24" fill="#C98E2E"/></svg>`,
    fu: () => `<svg viewBox="0 0 120 120"><rect x="22" y="22" width="76" height="76" rx="4" transform="rotate(45 60 60)" fill="#F2C55A" stroke="#FFF4DC" stroke-width="4"/><text x="60" y="76" font-size="46" font-weight="900" text-anchor="middle" fill="#B8302E" font-family="PingFang TC,Noto Sans TC,serif" transform="rotate(180 60 62)">福</text></svg>`,
    petal: (col) => `<svg viewBox="0 0 40 40">${[0, 1, 2, 3, 4].map((k) => { const a = k * 1.2566; return `<circle cx="${(20 + Math.cos(a) * 9).toFixed(1)}" cy="${(20 + Math.sin(a) * 9).toFixed(1)}" r="8" fill="${col}"/>`; }).join('')}<circle cx="20" cy="20" r="5" fill="#E7B64A"/></svg>`,
  };

  function place(parent, html, x, y, w, h, cls, extra) {
    const d = document.createElement('div');
    d.className = 'deco ' + (cls || '');
    d.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;${extra || ''}`;
    d.innerHTML = html;
    parent.appendChild(d);
    return d;
  }

  /* 點點燈串（懸垂弧線上排列小圓點） */
  function lightString(parent, x0, y0, x1, y1, sag, n) {
    const w = Math.abs(x1 - x0) + 20, h = Math.max(y0, y1) - Math.min(y0, y1) + sag + 20;
    const ox = Math.min(x0, x1) - 10, oy = Math.min(y0, y1) - 10;
    let s = `<svg class="lights" viewBox="0 0 ${w} ${h}">`;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t - ox, y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t) - oy;
      const col = i % 4 === 0 ? '#F6CF5F' : '#FFF4DC';
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 4 === 0 ? 5.5 : 4}" fill="${col}"/>`;
    }
    s += '</svg>';
    const d = place(parent, s, ox, oy, w, h, '');
    d.style.filter = 'none';
    return d;
  }

  /* 依舞台尺寸擺放裝飾；直式（手機）時改用另一組位置 */
  let built = '';
  function build(W, H, P) {
    W = W || 1920; H = H || 1080;
    const key = W + 'x' + H;
    if (built === key) return;
    built = key;
    const under = document.getElementById('decor');
    const top = document.getElementById('decorTop');
    const rv = document.getElementById('revealDecor');
    if (!under || !top) return;
    under.innerHTML = ''; top.innerHTML = ''; if (rv) rv.innerHTML = '';

    if (!P) {
      /* ---- 橫式 1920×1080 ---- */
      lightString(top, 880, -6, 1940, 40, 70, 46);
      lightString(top, 980, -10, 1940, 120, 60, 40);
      place(top, ART.lantern(true), 1745, 30, 96, 144, 'sway');
      place(top, ART.lantern(false), 1625, 42, 70, 105, 'sway', 'animation-delay:-1.4s');
      place(top, ART.lantern(false), 1840, 92, 60, 90, 'sway', 'animation-delay:-2.6s');
      place(top, ART.star(), 760, 70, 44, 44, 'twinkle');
      place(top, ART.star('#FFF4DC'), 690, 190, 26, 26, 'twinkle', 'animation-delay:-1s');
      place(top, ART.star(), 1480, 100, 30, 30, 'twinkle', 'animation-delay:-.6s');
      place(top, ART.plum(false), 1220, 0, 260, 160, '', 'transform:rotate(180deg) scaleX(-1);opacity:.95');
      place(under, ART.firecracker(), 18, 300, 60, 260, 'sway', 'animation-duration:5.5s');
      place(under, ART.ingot(), 40, 860, 140, 94, '');
      place(under, ART.coin(), 190, 920, 54, 54, '');
      place(under, ART.coin(), 228, 880, 38, 38, '');
      place(under, ART.hongbao(), 1860, 460, 56, 78, '', 'transform:rotate(14deg)');
      place(under, ART.fu(), 1838, 300, 80, 80, '');
      place(under, ART.star(), 26, 640, 34, 34, 'twinkle', 'animation-delay:-.3s');
      place(under, ART.star('#FFF4DC'), 120, 760, 22, 22, 'twinkle', 'animation-delay:-1.7s');
    } else {
      /* ---- 直式 1080×1920（手機） ---- */
      lightString(top, 560, -8, 1090, 60, 60, 26);
      place(top, ART.lantern(true), 900, 34, 110, 165, 'sway');
      place(top, ART.lantern(false), 790, 50, 74, 111, 'sway', 'animation-delay:-1.4s');
      place(top, ART.lantern(false), 1000, 120, 62, 93, 'sway', 'animation-delay:-2.6s');
      place(top, ART.star(), 690, 230, 40, 40, 'twinkle');
      place(top, ART.star('#FFF4DC'), 990, 330, 24, 24, 'twinkle', 'animation-delay:-1s');
      place(under, ART.firecracker(), 14, 560, 56, 240, 'sway', 'animation-duration:5.5s');
      place(under, ART.fu(), 990, 520, 74, 74, '');
      place(under, ART.ingot(), 24, 1080, 120, 80, '');
      place(under, ART.coin(), 960, 1100, 48, 48, '');
      place(under, ART.hongbao(), 1000, 1010, 50, 70, '', 'transform:rotate(14deg)');
    }

    /* 點陣英文字 */
    const dt = C.dotTitle || ['HAPPY', 'NEW YEAR'];
    dotText(document.getElementById('dotTitle'), Array.isArray(dt) ? dt.join(' ') : dt, P ? 8 : 7);
    dotText(document.getElementById('dotFooter'), C.dotFooter || 'LUCKY DRAW', 5);

    /* 揭曉畫面：四角插畫 + 飄落的金幣與梅花 */
    if (rv) {
      const corner = (html, x, y, w, h, extra) => { const d = place(rv, html, x, y, w, h, '', extra); d.className = 'corner'; return d; };
      if (!P) {
        corner(ART.lantern(true), 120, -20, 150, 225);
        corner(ART.lantern(false), 290, -40, 110, 165);
        corner(ART.lantern(true), 1650, -20, 150, 225);
        corner(ART.lantern(false), 1520, -40, 110, 165);
        corner(ART.ingot(), 150, 900, 200, 134);
        corner(ART.ingot(), 1580, 910, 190, 127, 'transform:scaleX(-1)');
        corner(ART.firecracker(), 30, 160, 70, 300);
        corner(ART.firecracker(), 1820, 160, 70, 300);
      } else {
        corner(ART.lantern(true), 40, -20, 150, 225);
        corner(ART.lantern(false), 200, -40, 100, 150);
        corner(ART.lantern(true), 890, -20, 150, 225);
        corner(ART.lantern(false), 780, -40, 100, 150);
        corner(ART.firecracker(), 20, 300, 64, 280);
        corner(ART.firecracker(), 996, 300, 64, 280);
        corner(ART.ingot(), 60, H - 160, 180, 120);
        corner(ART.ingot(), 840, H - 150, 170, 114, 'transform:scaleX(-1)');
      }
      const kinds = [() => ART.coin(), () => ART.petal('#E9899A'), () => ART.petal('#FFF4DC'), () => ART.star(), () => ART.petal('#F6B3BE')];
      const n = P ? 30 : 34;
      for (let i = 0; i < n; i++) {
        const sz = (P ? 26 : 18) + Math.random() * 26;
        const d = document.createElement('div');
        d.className = 'fall';
        d.style.cssText = `left:${(Math.random() * (W - 20)).toFixed(0)}px;width:${sz.toFixed(0)}px;height:${sz.toFixed(0)}px;animation-duration:${(7 + Math.random() * 7).toFixed(1)}s;animation-delay:${(-Math.random() * 14).toFixed(1)}s;opacity:${(0.7 + Math.random() * 0.3).toFixed(2)};--fall:${H + 120}px`;
        d.innerHTML = kinds[i % kinds.length]();
        d.firstChild.style.animationDelay = (-Math.random() * 2.4).toFixed(1) + 's';
        rv.appendChild(d);
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { if (!built) build(); });
  else build();

  return { dotText, ART, layout: build };
})();
