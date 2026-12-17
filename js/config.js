/* ==========================================================
 * 好運開箱所｜獎品衝刺賽 — 集中設定檔
 * 所有可調整的參數都放在這裡（數量、秒數、配色、鏡頭…）
 * ========================================================== */
window.LR = window.LR || {};

LR.CONFIG = {
  /* ---------- 活動文字 ---------- */
  title: '好運開箱所',
  subtitle: '獎品衝刺賽',
  tagline: '新春開好運！選一隻幸運小羊，看牠開車衝向哪一份大獎！',
  dotTitle: ['HAPPY', 'NEW YEAR'],   // 標題上方的點陣英文字
  dotFooter: 'LUCKY DRAW 2027',      // 左下角點陣字

  /* ---------- 數量 ----------
   * 車手數 = 獎品數 = 賽道欄數。
   * 注意：活動資料建立後會把數量存進 localStorage，
   * 之後修改這裡不會影響進行中的活動，需「重置活動」才會套用。 */
  count: 16,

  /* ---------- 迷宮 ---------- */
  mazeRows: 6,            // 迷宮列數（越多越長、越曲折）
  mazeLoopRatio: 0.5,     // 額外打通的牆比例（越高越多交叉路口、路線越短越直）
  mazeTurnPenalty: 6,     // 車子選路時「每轉一次彎」等於多走幾格（越大越少轉彎；0 = 純最短路）

  /* 車手編號不會抽到同號獎品（避免「直直往上就是同號」被預測） */
  avoidSameNumber: true,

  /* ---------- 行駛動畫 ----------
   * 秒數 = baseSec + 路線格數 × secPerCell，再限制在 min ~ max 之間 */
  race: { minSec: 5.5, maxSec: 9, baseSec: 4.2, secPerCell: 0.1 },

  /* 倒數每一拍的毫秒數（3、2、1、GO） */
  countdown: { stepMs: 850 },

  /* ---------- 鏡頭 ---------- */
  camera: {
    fit: { w: 1880, h: 1060, offsetX: 0, offsetY: 0 }, // 主畫面整體構圖
    selectZoom: 1.12,   // 選擇車手時的輕微放大
    raceZoom: 1.65,     // 行駛中跟隨倍率
    revealZoom: 1.9,    // 揭曉時倍率
    smoothing: 2.6,     // 位置跟隨平滑度（越大越緊）
    zoomSmoothing: 1.8, // 縮放平滑度
    lookahead: 1.1,     // 往行進方向多看幾格
  },

  /* ---------- 音量（0～1） ---------- */
  audio: { master: 0.8, engine: 0.032, fireworks: 0.55 },

  /* ---------- 3D 鏡頭 ---------- */
  camera3d: {
    yaw: -32,          // 水平旋轉角度（負值：從左前方看）
    pitch: 46,         // 俯角
    fov: 30,
    offsetX: 1.5,      // 主畫面構圖往右偏移（格）
    offsetZ: 0,
    fit: { w: 1900, h: 1000 },
    selectDist: 0.88, startDist: 0.5, followDist: 0.42, revealDist: 0.34,
    shadowMap: 2048,   // 陰影解析度，電腦較慢可改 1024
    // 按下開始衝刺後的倒數近照（從車頭斜前方拍車子與號碼）
    closeup: { dist: 2.5, pitch: 20, angle: 24, height: 0.6, side: 0.6, fov: 34 },
    // 衝刺時的追車視角（dist 越小越貼近；turnSmoothing 越小轉彎越柔、越不暈）
    // fixedYaw: true → 鏡頭方向固定（從起跑區看向獎品區），轉彎時畫面不旋轉，比較不暈
    // fovBoost：衝刺越快視角越廣（速度感），0 = 關閉
    chase: { dist: 4.4, pitch: 36, height: 0.35, lookahead: 0.5, fov: 40, fovBoost: 9, turnSmoothing: 1.5, follow: 5, fixedYaw: true, yaw: 0 },
    sway: 1.6,         // 待機時鏡頭緩慢擺動的幅度（度），0 = 不擺動
    userPitch: [24, 78],  // 主畫面拖曳可調的俯角範圍
    /* 直式手機版（螢幕高 > 寬時自動切換，舞台 1080×1920）的鏡頭覆寫值
     * viewShiftY：主畫面把賽道往上推幾 px（留位置給下方面板）；
     * closeShiftY / chaseShiftY：倒數近照、追車時畫面上下位移（負值 = 車子往下、前方路面露更多） */
    portrait: {
      yaw: -4, pitch: 60, fov: 34, offsetX: 0, offsetZ: 0.2,
      fit: { w: 1030, h: 640 },
      viewShiftY: 120, closeShiftY: -230, chaseShiftY: -170,
      sway: 1.0,
      closeup: { dist: 3.1, pitch: 22, angle: 18, height: 0.55, side: 0, fov: 46 },
      chase: { dist: 5.2, pitch: 42, fov: 52, fovBoost: 8 },
    },
  },

  /* ---------- 小羊車手（依車手編號順序；超過 16 人會循環使用） ----------
   * acc 可用：scarf, scarfGreen, flower, hat, bow, headband, crown, glasses, beanie,
   *          horns, bell, goggles, coin, sprout, lantern, hongbao */
  sheep: [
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
  ],

  /* 獎品名稱（選填）。例如 { 1: 'iPad Air', 2: '禮券 3000 元' } */
  prizeNames: {},

  /* ---------- 配色 ---------- */
  palette: {
    bgTop: '#B8302E',
    bgBottom: '#9E2627',
    grass: '#EBC873',
    grassDot: '#E2BA62',
    slab: '#A92E2C',
    trackBed: '#F6E2B0',
    cellA: '#F3D891',
    cellB: '#EDCD80',
    hedge: '#3F7D4E',
    prizePad: '#FBE7B0',
    gold: '#D9A43A',
    curbRed: '#C4362F',
    curbWhite: '#FFF4DC',
    ink: '#4A1E1A',
    accent: '#C8323A',
    accent2: '#3F7D4E',
    /* 獎品盒：紅、金、粉、綠、橘（過年配色，不螢光） */
    giftColors: ['#C8323A', '#E7B64A', '#D96F80', '#3F7D4E', '#DD7A3C', '#A9282F', '#EFC766'],
    giftRibbons: ['#F2C55A', '#C8323A', '#F6D98A', '#F2C55A', '#F6D98A', '#F2C55A', '#B8302E'],
    claimed: '#C9B9A6',
  },

  /* ---------- 3D 場景配色（尾牙過年插畫風：暖黃地面、紅色底座、金色點綴） ---------- */
  palette3d: {
    grass: ['#E6C985', '#E1C27D', '#EACF8F', '#DDBC76', '#E4C681'],
    sand: '#F1E0BC',
    road: '#7C3B33',
    roadEdge: '#5E2A25',
    curbRed: '#C4362F',
    curbWhite: '#F6D98A',
    startLot: '#7C3B33',
    prizeLot: '#C4362F',
    prizePad: '#E9A84A',
    slab: '#B3302D',
    rocks: ['#D9A43A', '#E7B64A', '#C98E2E', '#F0C860'],   // 底座邊緣的金元寶石
    trees: ['#3F7D4E', '#4A8A57', '#376E45'],
    blossom: ['#F2A3B0', '#E9899A', '#F7C0C8', '#FFFFFF'], // 梅花樹冠
    bushes: ['#3F7D4E', '#4A8A57', '#376E45'],
    orange: '#EE8A2E',
    trunk: '#6B3B2A',
    coinA: '#E7B64A', coinB: '#C98E2E', coinRed: '#C4362F',
    lantern: '#C8323A', lanternGold: '#E7B64A',
    cabin: '#C4362F', roof: '#3A5E4A', tower: '#B8302E',
    hemiSky: 0xfff3dc, hemiGround: 0xb8503a, hemiIntensity: 0.62,
    sunColor: 0xfff0d8, sunIntensity: 0.8,
  },

  fonts: {
    ui: '"PingFang TC","Noto Sans TC","Microsoft JhengHei","Heiti TC",system-ui,sans-serif',
    number: '"Avenir Next","Helvetica Neue",Arial,"PingFang TC",sans-serif',
  },

  /* 揭曉畫面的大禮盒配色 */
  revealGift: { body: '#EFBE4E', ribbon: '#C8323A' },

  /* localStorage 鍵值前綴（改這個 = 換一個全新的活動存檔） */
  storagePrefix: 'luckyRace.cny.v2',
};

/* 30 台車的顏色：用色相輪均勻分布，再打散相鄰色 */
LR.carColor = function (index) {
  const n = LR.CONFIG.count;
  const hue = Math.round(((index * 11) % n) * (360 / n) + 8) % 360;
  const light = index % 3 === 0 ? 52 : index % 3 === 1 ? 58 : 48;
  return LR.hslToHex(hue, 58, light);
};

LR.hslToHex = function (h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return '#' + hex(f(0)) + hex(f(8)) + hex(f(4));
};

LR.pad = (n) => String(n).padStart(2, '0');
