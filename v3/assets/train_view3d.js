/* =====================================================================
 *  assets/train_view3d.js — 電車の運転ゲームの立体の眺め
 * =====================================================================
 *  await trainView3d(canvas, LEGS) で作る。load(区間の番号) で景色を作り、size(W, H) のあと draw(pos, t) で 1 コマ描く。stats() は直前の描画の量。
 *  景色は区間ごとに作り、前の区間のものは捨てる（スマホの負担を増やさないため）。
 *  このファイルは道具と、新宿 → 四ツ谷の景色。四ツ谷 → 御茶ノ水の景色と線路の形は train_view3d_east.js、御茶ノ水 → 東京は train_view3d_tokyo.js、
 *  中野 → 新宿は train_view3d_nakano.js。
 *  opt.back = true は各駅停車の西行き。opt.rapid の快速の区間から同じ景色を作り、反対の向きから見る。位置は -s で受け取る。
 *  景色は東へ走る向きから見える面だけを作っているので、西行きでは箱や建物の裏の面を作り、快速の標識は裏にする。
 *  秋葉原 → 御茶ノ水の線路と景色、西行きの標識は train_view3d_local.js、千駄ケ谷の先 → 新宿は train_view3d_yoyogi.js。
 *  WebGL が使えない端末では例外になる。canvas は 2d で使い始めていないものを渡す。
 *  座標は s = 新宿からの m（中野の側は負）、x = 自分の線路の中心から右へ m、y = レールの上面からの高さ m。at(s, x, y) で曲がった線路に沿わせる。
 *  日の光・影・金属やガラスへの空の映り込みを計算する。遅い端末では lighter() が 影の範囲と細かさ → 影 → 光の計算 の順に自動で落とす。
 *  opt.lite = true は光を計算しない軽い絵（明るさを頂点の色に焼き込む）。opt.onGrade(段) は落としたときに呼ばれる。
 *  形は区切りごとに 1 つにまとめ、遠いものは描かない。
 *  形と位置は実際の前面展望から目で測ったもの。絵はすべてここで canvas に描く。
 * ===================================================================== */
const trainView3d = async (canvas, LEGS, moduleUrl, opt) => {
  'use strict';
  const LITE = !!(opt && opt.lite);
  const BACK = !!(opt && opt.back);
  const D = BACK ? -1 : 1;                       // 進むと s が増えるか、減るか
  const RAPID = (opt && opt.rapid) || LEGS;      // 景色のもとになる快速の区間
  const LINE = RAPID.find((l) => l.start === 0); // 新宿 → 四ツ谷。下の景色はこの区間のもの
  const NEXT = RAPID[RAPID.indexOf(LINE) + 1];   // 四ツ谷 → 御茶ノ水
  const WEST = trainNakano;                     // 新宿より手前
  // 四ツ谷から先の線路の形。御茶ノ水の先は trainTokyo が続ける
  const join = (name, at = trainTokyo.FROM) => (s, x) => (s < at ? trainEast : trainTokyo)[name](s, x);
  const local = (name) => (s, x) => (s < trainLocal.FROM ? trainEast : trainLocal)[name](s, x);
  const EAST = BACK ? {
    ...trainEast,
    bend: local('bend'), rise: local('rise'), terrain: local('terrain'), R: local('R'), E: local('E'), W: local('W'), RH: local('RH'),
    LH: (s) => (s < trainLocal.FROM ? trainEast.LH(s) : 0),
  } : {
    ...trainEast,
    TUNNELS: [...trainEast.TUNNELS, ...trainTokyo.TUNNELS],
    bend: join('bend', trainTokyo.BENDS), rise: join('rise'), terrain: join('terrain'), R: join('R'),
    water: (s) => (s < trainTokyo.FROM ? trainEast.water(s) : undefined),
  };
  const base = document.querySelector('script[src*="train_view3d.js"]');
  const THREE = await import(moduleUrl || new URL('toon/vendor/three.module.js', base ? base.src : new URL('assets/', document.baseURI)).href);

  const EYE = 2.6;
  const START = -91.7;    // 切りのよい位置で面の境目が目の真下に来ないように、半端な数にする
  const END = EAST.FROM;  // このファイルで景色を作る終わり。ここから先は EAST
  const LAST = 10900;     // 線路の形の終わり
  const AHEAD = 340;      // 区間の停止位置から先に作る景色
  const FAR_FROM = 960;   // ここから先は、線路の脇を表（LEFT / RIGHT）から並べる
  const FLOOR = 1.1;      // ホームの高さ
  const GROUND = -0.24;   // 砂利の高さ

  // ---- 小さな道具 ----
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (s, a, b) => { const k = clamp((s - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const rand = (n) => { const v = Math.sin(n * 91.7 + 3.1) * 43758.5; return v - Math.floor(v); };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  /** [s, 値] の折れ線 */
  const curve = (knots) => (s) => {
    const i = knots.findIndex(([k]) => k >= s);
    if (i === 0) return knots[0][1];
    if (i < 0) return knots[knots.length - 1][1];
    const [[a, va], [b, vb]] = [knots[i - 1], knots[i]];
    return mix(va, vb, smooth(s, a, b));
  };

  // ---- 線路の曲がり（右 = 正、1/半径） ----
  const westBend = curve([[62, 0], [92, -1 / 420], [150, -1 / 420], [190, 1 / 800], [250, 1 / 800], [285, 0], [330, -1 / 1100], [415, -1 / 1100],
    [460, 1 / 430], [635, 1 / 430], [682, -1 / 290], [800, -1 / 290], [860, 0],
    [1520, 0], [1560, 1 / 380], [1650, 1 / 380], [1690, 0], [2550, 0], [2600, -1 / 400], [2800, -1 / 400], [2840, 0], [3420, 0], [3450, -1 / 420], [3520, -1 / 420], [3560, 0]]);
  const YOYOGI = BACK ? trainYoyogi.TO : -Infinity; // 西行きは、ここより新宿の側を trainYoyogi が作る
  const bend = (s) => (s < YOYOGI ? trainYoyogi.bend(s) : s < START ? WEST.bend(s) : s < 3570 ? westBend(s) : EAST.bend(s));
  const path = [];
  for (let s = START - 40, X = 0, Z = 0, h = 0; s <= LAST + 60; s++) {
    path.push([X, Z, h]);
    h += bend(s);
    X += Math.sin(h);
    Z -= Math.cos(h);
  }
  let origin = START - 40; // path の最初の位置
  const before = [];
  for (let [X, Z, h] = path[0]; origin > WEST.FROM - 60;) { // 新宿の手前へ、逆にたどる
    X -= Math.sin(h);
    Z += Math.cos(h);
    origin--;
    h -= bend(origin);
    before.push([X, Z, h]);
  }
  path.unshift(...before.reverse());
  const center = (s) => {
    const f = clamp(s - origin, 0, path.length - 1.001);
    const i = Math.floor(f);
    return [0, 1, 2].map((n) => mix(path[i][n], path[i + 1][n], f - i));
  };
  // ---- 高さ。国土地理院の標高と地図の橋・盛土の区分からの概算 ----
  const slope = (knots) => (s) => {
    const i = knots.findIndex(([k]) => k >= s);
    if (i === 0) return knots[0][1];
    if (i < 0) return knots[knots.length - 1][1];
    const [[a, va], [b, vb]] = [knots[i - 1], knots[i]];
    return mix(va, vb, (s - a) / (b - a));
  };
  /** 線路の高さ（新宿 = 0）。代々木の先が高く、四ツ谷へ下る */
  const westRise = slope([[300, 0], [600, 2], [800, 3.1], [1000, 2.8], [1150, 1.6], [1350, -0.7], [1550, -2.8], [1700, -4.3], [1850, -6.4], [2050, -7.6], [2250, -8.8], [2500, -9.2], [2600, -9.7], [2900, -12.4], [3040, -13.2], [3200, -14.5], [3420, -16.8], [3700, -17]]);
  const rise = (s) => (s < YOYOGI ? trainYoyogi.rise(s) : s < START ? WEST.rise(s) : s < 3700 ? westRise(s) : EAST.rise(s));
  // まわりの地面の高さ（線路から見て。負 = 線路が高い）。960m より手前は作り込んだ景色なので動かさない
  const groundL = slope([[990, 0], [1030, -4], [1200, -4], [1300, -1.5], [1550, -0.5], [1750, -4], [1870, -4], [1960, -1.5], [2040, 4], [2280, 7], [2350, 0], [2510, 0], [2580, 2.5], [2660, -6], [2950, -6], [3010, 0]]);
  const groundR = slope([[990, 0], [1060, -4.5], [1350, -4], [1450, -2], [1580, -4], [1850, -5], [1950, -2.5], [2550, -2], [2650, -6.5], [2930, -6], [3000, 0]]);
  let flat = null; // 建物や木は傾けず、まとめて同じ高さだけ動かす
  const terrain = (s, x) => {
    if (s < YOYOGI) return trainYoyogi.terrain(s, x);
    if (s < START) return WEST.terrain(s, x);
    if (s < 990) return 0;
    if (s > END) return EAST.terrain(s, x);
    if (x < -4.6) return groundL(s) * smooth(-x, 4.6, 8.5);
    const edge = rx4(s) + 4;
    return x > edge ? groundR(s) * smooth(x, edge, edge + 4) : 0;
  };
  const level = (value, fn) => { const prev = flat; flat = value; fn(); flat = prev; };
  const at = (s, x, y) => { const [X, Z, h] = center(s); return [X + Math.cos(h) * x, y + rise(s) + (flat ?? terrain(s, x)), Z + Math.sin(h) * x]; };

  // ---- 絵（canvas） ----
  // LITE = 光を計算しない軽い絵（色をそのまま出す）。ふつうは日の光と影を計算するので、色は光の量（リニア）に直して扱う
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: LITE ? 'low-power' : 'high-performance' });
  renderer.outputColorSpace = LITE ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
  const SPACE = LITE ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
  const lin = (v) => (LITE ? v : Math.pow(Math.min(1, v), 2.2));
  // 日の向き（世界の向きで固定）。午後の南西の日で、東へ走る間は右の後ろの上から差す
  const SUN = new THREE.Vector3(BACK ? -0.4 : 0.55, 0.78, BACK ? -0.46 : -0.3).normalize(); // 西行きは午前の日
  const paint = (w, h, fn, wrap = true) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (!LITE) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  let seed = 1;
  const rnd = () => rand(seed++);
  const grey = (v) => { const n = Math.round(clamp(v, 0, 1) * 255); return `rgb(${n},${n},${n})`; };
  const grain = (g, w, h, n, size, lo, hi) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = grey(lo + rnd() * (hi - lo));
      g.fillRect(rnd() * w, rnd() * h, size * (0.6 + rnd()), size * (0.6 + rnd()));
    }
  };
  const stones = (g, w, h, n) => {
    for (let i = 0; i < n; i++) {
      const v = 0.64 + rnd() * 0.36;
      const [x, y, r] = [rnd() * w, rnd() * h, 2 + rnd() * 3];
      for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { // 継ぎ目をつなぐ
        g.fillStyle = grey(v * 0.66);
        g.beginPath(); g.ellipse(x + dx + 0.8, y + dy + 1.2, r, r * 0.8, v * 6, 0, 7); g.fill();
        g.fillStyle = `rgb(${v * 255},${v * 247},${v * 236})`;
        g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.75, v * 6, 0, 7); g.fill();
      }
    }
  };

  const tex = {
    ballast: paint(256, 256, (g, w, h) => { g.fillStyle = '#a19a90'; g.fillRect(0, 0, w, h); stones(g, w, h, 1900); }),
    // まくらぎ 4 本 = 2.4m、幅 2.7m
    bed: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#8d8478'; g.fillRect(0, 0, w, h);
      stones(g, w, h, 1300);
      for (let i = 0; i < 4; i++) {
        const y = i * 64 + 14;
        g.fillStyle = 'rgba(30,24,18,.55)'; g.fillRect(22, y - 4, w - 44, 36);
        g.fillStyle = ['#a59686', '#9c8d7c', '#ac9e8e', '#a19180'][i]; g.fillRect(26, y, w - 52, 25);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(26, y, w - 52, 4);
        g.fillStyle = 'rgba(70,40,20,.6)';
        for (const x of [78, 178]) g.fillRect(x - 13, y + 3, 26, 19); // レールの締結
      }
      g.fillStyle = 'rgba(110,62,30,.20)'; g.fillRect(62, 0, 32, h); g.fillRect(162, 0, 32, h); // 鉄さび
    }),
    ceil: paint(64, 256, (g, w, h) => { // 波板の天井。線路と直角に筋が走る
      for (let y = 0; y < h; y++) { g.fillStyle = grey(0.52 + 0.4 * Math.pow(Math.sin(y / h * Math.PI * 8), 2)); g.fillRect(0, y, w, 1); }
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, w, 10); g.fillRect(0, 128, w, 4);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},.07)`; g.fillRect(rnd() * w, 0, 3 + rnd() * 8, h); }
    }),
    // ホームの床。横 = 端からの 4m、縦 = 1.2m
    floor: paint(512, 128, (g, w, h) => {
      g.fillStyle = '#d9d5c8'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 700, 2, 0.74, 0.9);
      g.strokeStyle = 'rgba(90,85,75,.35)'; g.strokeRect(166, 0, 173, h); g.strokeRect(339, 0, 173, h);
      g.fillStyle = '#efeee8'; g.fillRect(0, 0, 40, h);
      g.fillStyle = '#d77f3a'; g.fillRect(40, 0, 7, h);
      g.fillStyle = '#e6bd45'; g.fillRect(92, 0, 60, h); // 点字ブロック
      for (let y = 5; y < h; y += 10.66) for (let x = 98; x < 150; x += 10) {
        g.fillStyle = '#a77f1f'; g.fillRect(x + 1, y + 1, 6, 6);
        g.fillStyle = '#fbe08a'; g.fillRect(x, y, 5, 5);
      }
    }),
    concrete: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 2600, 3, 0.8, 0.95);
      for (let i = 0; i < 26; i++) { // 雨だれ
        const x = rnd() * w;
        const f = g.createLinearGradient(0, 0, 0, h * 0.8);
        f.addColorStop(0, 'rgba(70,64,54,.13)'); f.addColorStop(1, 'rgba(70,64,54,0)');
        g.fillStyle = f; g.fillRect(x, 0, 2 + rnd() * 12, h * 0.8);
      }
      g.fillStyle = 'rgba(60,56,50,.5)'; g.fillRect(0, 0, 3, h); g.fillRect(128, 0, 2, h);
    }),
    // 代々木の手前の、線路ぎわの長い板壁。縦の目地と胴縁
    panel: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#f7f6f3'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(96,92,84,.15)'; g.fillRect(x, 0, 2, h); }
      g.fillStyle = 'rgba(84,80,74,.55)'; g.fillRect(0, 0, 5, h); g.fillRect(128, 0, 3, h);
      g.fillStyle = 'rgba(84,80,74,.22)'; g.fillRect(0, 84, w, 4); g.fillRect(0, 170, w, 4);
      const f = g.createLinearGradient(0, 0, 0, h);
      f.addColorStop(0, 'rgba(70,64,56,.28)'); f.addColorStop(0.12, 'rgba(70,64,56,0)'); f.addColorStop(0.8, 'rgba(70,64,56,0)'); f.addColorStop(1, 'rgba(70,64,56,.35)');
      g.fillStyle = f; g.fillRect(0, 0, w, h);
    }),
    // 斜面を押さえる格子の枠。1 枚 = 3m
    grid: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#e9e8e2'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 1800, 3, 0.82, 0.96);
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        g.fillStyle = '#9b9a92'; g.fillRect(x * 128 + 22, y * 128 + 22, 84, 84);
        g.fillStyle = 'rgba(40,38,34,.45)'; g.fillRect(x * 128 + 22, y * 128 + 22, 84, 12); g.fillRect(x * 128 + 22, y * 128 + 22, 8, 84);
        g.fillStyle = '#7f8a66'; g.fillRect(x * 128 + 34, y * 128 + 84, 68, 22); // 枠の中の草
      }
    }),
    glass: paint(256, 256, (g, w, h) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const v = 0.62 + rnd() * 0.3;
        g.fillStyle = `rgb(${v * 175},${v * 215},${v * 255})`; g.fillRect(x * 32, y * 32, 32, 32);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x * 32, y * 32, 32, 9);
      }
      g.fillStyle = 'rgba(40,62,88,.75)';
      for (let i = 0; i < 8; i++) { g.fillRect(i * 32, 0, 2, h); g.fillRect(0, i * 32, w, 4); }
    }),
    office: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 500, 4, 0.88, 0.97);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const [px, py] = [x * 64 + 12, y * 64 + 18];
        g.fillStyle = '#c9c7c0'; g.fillRect(px - 2, py - 2, 44, 32);
        g.fillStyle = ['#5d7488', '#6f8799', '#4f6274', '#8399a8'][Math.floor(rnd() * 4)]; g.fillRect(px, py, 40, 27);
        g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(px + 19, py, 2, 27);
        if (rnd() < 0.4) { g.fillStyle = 'rgba(240,240,232,.7)'; g.fillRect(px, py, 40, 6 + rnd() * 12); }
      }
      g.fillStyle = 'rgba(90,90,86,.25)'; for (let y = 0; y < 4; y++) g.fillRect(0, y * 64, w, 2);
    }),
    balcony: paint(256, 256, (g, w, h) => { // 集合住宅
      g.fillStyle = '#e9e8e3'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 4; y++) {
        g.fillStyle = '#6d7a86'; g.fillRect(0, y * 64 + 6, w, 32);
        for (let x = 0; x < 4; x++) {
          g.fillStyle = '#a4b5c2'; g.fillRect(x * 64 + 14, y * 64 + 10, 34, 28);
          g.fillStyle = '#f0efea'; g.fillRect(x * 64, y * 64 + 4, 6, 36);
        }
        g.fillStyle = 'rgba(30,36,44,.45)'; g.fillRect(0, y * 64 + 4, w, 6);
        g.fillStyle = 'rgba(80,84,88,.5)'; g.fillRect(0, y * 64 + 38, w, 2); g.fillRect(0, y * 64 + 62, w, 2);
      }
    }),
    // れんが・タイル・白い板の建物。1 枚 = 横 8m × 4 階
    brick: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#efe6dc'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * -8; x < w; x += 16) { g.fillStyle = grey(0.82 + rnd() * 0.16); g.fillRect(x + 1, y + 1, 15, 7); }
      for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) { g.fillStyle = '#e8e6e0'; g.fillRect(x * 85 + 20, y * 64 + 14, 48, 38); g.fillStyle = '#4f6070'; g.fillRect(x * 85 + 23, y * 64 + 17, 42, 32); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x * 85 + 43, y * 64 + 17, 2, 32); }
    }),
    // 窓のないれんがの壁。1 枚 = 4m
    grain: paint(BACK ? 512 : 8, BACK ? 512 : 8, (g, w, h) => {
      g.fillStyle = '#cfc4b8'; g.fillRect(0, 0, w, h);
      for (let y = 0, n = 0; y < h; y += 10, n++) for (let x = (n % 2) * -14; x < w; x += 28) { g.fillStyle = grey(0.72 + rnd() * 0.26); g.fillRect(x + 1, y + 1, 26, 8); }
    }),
    tile: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#f1ede4'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 12) { g.fillStyle = grey(0.86 + rnd() * 0.12); g.fillRect(x + 1, y + 1, 11, 5); }
      for (let y = 0; y < 4; y++) { g.fillStyle = '#5d7182'; g.fillRect(0, y * 64 + 16, w, 30); g.fillStyle = 'rgba(245,242,235,.95)'; for (let x = 0; x < w; x += 32) g.fillRect(x, y * 64 + 16, 6, 30); g.fillStyle = 'rgba(40,46,54,.4)'; g.fillRect(0, y * 64 + 46, w, 4); }
    }),
    board: paint(256, 256, (g, w, h) => {
      g.fillStyle = '#f8f8f5'; g.fillRect(0, 0, w, h);
      grain(g, w, h, 400, 3, 0.9, 0.98);
      g.fillStyle = 'rgba(90,92,90,.3)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x += 1) { g.fillStyle = '#52667a'; g.fillRect(x * 64 + 20, y * 64 + 18, 24, 34); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x * 64 + 20, y * 64 + 18, 24, 7); }
    }),
    leaf: paint(1024, 256, (g) => {
      // [横の位置, 葉の描き方]。0 草むら / 1 低木 / 2 黄色い花の草 / 3 木
      const tones = ['#587a35', '#7b9c45', '#9ab955', '#b9cf6d', '#46642c'];
      const blade = (x, y, len, lean, c) => { g.strokeStyle = c; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * 0.3, y - len * 0.6, x + lean, y - len); g.stroke(); };
      const puff = (cx, cy, rx, ry, n, r) => {
        for (let i = 0; i < n; i++) {
          const a = rnd() * 6.283;
          const d = Math.sqrt(rnd());
          const y = cy + Math.sin(a) * d * ry;
          g.fillStyle = tones[clamp(Math.floor((cy + ry - y) / (2 * ry) * 3 + rnd() * 2 - 0.5), 0, 3)];
          g.beginPath(); g.ellipse(cx + Math.cos(a) * d * rx, y, r * (0.5 + rnd()), r * (0.4 + rnd() * 0.6), a, 0, 7); g.fill();
        }
      };
      g.lineWidth = 4;
      for (let i = 0; i < 190; i++) blade(30 + rnd() * 196, 256, 60 + rnd() * 150 * (1 - Math.abs(i % 19 / 19 - 0.5)), (rnd() - 0.5) * 80, tones[i % 4]);
      puff(384, 180, 104, 74, 620, 9);
      for (let i = 0; i < 130; i++) blade(542 + rnd() * 196, 256, 80 + rnd() * 130, (rnd() - 0.5) * 60, tones[1 + i % 3]);
      for (let i = 0; i < 90; i++) { g.fillStyle = i % 3 ? '#e3cf45' : '#c9b52f'; g.fillRect(548 + rnd() * 184, 50 + rnd() * 110, 7, 9); }
      [[896, 90, 70, 66], [840, 140, 58, 54], [950, 134, 60, 58], [880, 186, 80, 52], [930, 60, 46, 40]].forEach(([x, y, a, b]) => puff(x, y, a, b, 260, 9));
    }, false),
  };

  // ---- 文字・人・機械の絵（1 枚にまとめる） ----
  const cell = {};
  const sheet = { used: 0 };
  tex.sign = paint(1024, 2560, (g, W, H) => {
    let [cx, cy, row] = [4, 4, 0];
    const put = (name, w, h, fn) => {
      if (cx + w + 4 > W) { cx = 4; cy += row + 6; row = 0; }
      g.save(); g.translate(cx, cy); g.beginPath(); g.rect(0, 0, w, h); g.clip(); fn(w, h); g.restore();
      cell[name] = [(cx + 1) / W, 1 - (cy + h - 1) / H, (cx + w - 1) / W, 1 - (cy + 1) / H];
      cx += w + 6;
      row = Math.max(row, h);
    };
    const text = (s, x, y, size, color, weight = 900) => {
      g.fillStyle = color; g.font = `${weight} ${size}px "Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
    };
    const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    put('radio', 64, 232, (w, h) => { fill('#5d625f', 0, 0, w, h); fill('#eeeee6', 4, 4, w - 8, h - 8); [...'無線切替'].forEach((c, i) => text(c, w / 2, 34 + i * 55, 46, '#23262a')); });
    // 速度制限。白い板に数字、下に区間の長さ。制限が終わる所は、白と黒の三角の「解除」
    (BACK ? LEGS : [...new Set([...RAPID, ...LEGS])]).forEach((leg) => leg.limits.forEach(([from, v, size], i) => {
      const next = leg.limits[i + 1];
      const long = size ?? (next ? next[0] : leg.stop) - from;
      const name = `${BACK ? 'back' : 'limit'}${from}`;
      if (v === 100) {
        put(name, 128, 100, (w, h) => {
          fill('#f6f5ee', 0, 0, w, h); g.fillStyle = '#1b1c20';
          for (const y of [0, h]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.lineTo(w / 2, h / 2); g.fill(); }
        });
      } else {
        put(name, 128, long ? 150 : 106, (w, h) => {
          fill('#8b8d8c', 0, 0, w, h); fill('#f6f5ee', 3, 3, w - 6, 100);
          text(String(v), w / 2, 56, 88, '#15161a');
          if (long) { fill('#f6f5ee', 3, 106, w - 6, 41); text(String(long), w / 2, 128, 34, '#15161a'); }
        });
      }
    }));
    // 距離標。1km ごとは大きな数字、100m ごとは上に km・下に 100m の数
    for (const d of [103, 102, 101, 100, 99, 98, 97, 96, 95, 94, 93, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5]) {
      put(`km${d}`, d % 10 ? 56 : 80, 128, (w, h) => {
        fill('#f7f6f0', 0, 0, w, h);
        if (d % 10) { text(String(Math.floor(d / 10)), w / 2, 36, 42, '#15161a'); fill('#15161a', 8, 63, w - 16, 3); text(String(d % 10), w / 2, 96, 54, '#15161a'); } else text(String(d / 10), w / 2, 64, 66, '#15161a');
      });
    }
    // 停止位置目標。橙の枠の白いひし形。数字は入れない
    put('stop', 128, 128, (w, h) => {
      const diamond = (r, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(w / 2, h / 2 - r); g.lineTo(w / 2 + r, h / 2); g.lineTo(w / 2, h / 2 + r); g.lineTo(w / 2 - r, h / 2); g.fill(); };
      diamond(63, '#ff8c1a'); diamond(40, '#f7f6f0');
    });
    for (const m of [600, 400, 200, 100]) put(`left${m}`, 128, 80, (w, h) => { fill('#3a3d42', 0, 0, w, h); fill('#f39a3d', 6, 6, w - 12, h - 12); text(String(m), w / 2, h / 2 + 2, 54, '#15161a'); });
    put('route4', 80, 80, (w, h) => { fill('#f7f6f0', 0, 0, w, h); fill('#1f7a4d', 6, 6, w - 12, h - 12); text('4', w / 2, h / 2 + 3, 56, '#fff'); });
    put('notice', 96, 256, (w, h) => {
      fill('#f3b71c', 0, 0, w, h); fill('#fbe9b0', 8, 8, w - 16, 30); text('お知らせ', w / 2, 24, 18, '#5b2b0e');
      for (let y = 52; y < h - 10; y += 13) fill(y % 39 ? '#7b4a12' : '#c22f1c', 12, y, 40 + rnd() * 32, 6);
    });
    put('exit', 256, 92, (w, h) => { fill('#5b3a10', 0, 0, w, h); fill('#f39a1f', 4, 4, w - 8, h - 8); text('↑', 40, 46, 56, '#241503'); text('出口', 128, 40, 44, '#241503'); text('Exit', 128, 74, 20, '#241503', 700); fill('#fff3d8', 190, 20, 48, 52); text('階段', 214, 47, 19, '#241503'); });
    put('vending', 150, 256, (w, h) => {
      fill('#e9eef0', 0, 0, w, h); fill('#4f98bd', 8, 10, w - 16, 128); fill('#dff2fa', 12, 14, w - 24, 120);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) {
        fill(['#c8453a', '#2f7d4c', '#e7b02e', '#38609e', '#7a4a2e', '#dfe3e6'][Math.floor(rnd() * 6)], 16 + i * 13.4, 20 + r * 39, 9, 23);
        fill('#f6fafc', 16 + i * 13.4, 25 + r * 39, 9, 5); fill('#4d6f86', 14 + i * 13.4, 46 + r * 39, 12, 5);
      }
      fill('#69b7cf', 8, 146, w - 16, 74); fill('#d7edf3', 8, 146, 58, 74); fill('#1e252b', 104, 152, 32, 20); fill('#2a333a', 30, 226, 88, 20);
    });
    put('poster', 96, 132, (w, h) => { fill('#f7f3ea', 0, 0, w, h); fill('#d9452f', 6, 6, w - 12, 34); fill('#7aa9c4', 6, 46, w - 12, 46); for (let y = 100; y < 126; y += 8) fill('#555', 10, y, 70, 3); });
    put('stripe', 64, 64, (w, h) => { fill('#f2c21a', 0, 0, w, h); g.fillStyle = '#1b1b1d'; for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 16, 64); g.lineTo(i * 32 + 80, 0); g.lineTo(i * 32 + 64, 0); g.fill(); } });
    put('step', 128, 128, (w) => { for (let y = 0; y < 128; y += 16) { fill('#23272c', 0, y, w, 16); fill('#6b747c', 0, y, w, 4); for (let x = 2; x < w; x += 6) fill('#3d454c', x, y + 5, 2, 10); } });
    // ホームの人。後ろ姿と横向き
    const cloths = [['#2d3340', '#23262c'], ['#efeee9', '#39465c'], ['#e4ddd0', '#d8cfc0'], ['#33506e', '#2b2e35'], ['#f1f2f2', '#26282d'], ['#6b5a4c', '#33353b'], ['#25282e', '#6b6f76'], ['#a9bac7', '#2e3f5a']];
    cloths.forEach(([top, bottom], i) => put(`man${i}`, 80, 220, (w) => {
      const m = w / 2;
      const skirt = i === 2;
      g.fillStyle = '#d9ae8c'; g.fillRect(m - 14, 150, 10, 56); g.fillRect(m + 4, 150, 10, 56); g.fillRect(m - 31, 90, 9, 42); g.fillRect(m + 22, 90, 9, 42); g.fillRect(m - 6, 34, 12, 16);
      g.fillStyle = bottom;
      if (skirt) { g.beginPath(); g.moveTo(m - 18, 104); g.lineTo(m + 18, 104); g.lineTo(m + 27, 172); g.lineTo(m - 27, 172); g.fill(); } else { g.fillRect(m - 18, 108, 17, 98); g.fillRect(m + 1, 108, 17, 98); }
      g.fillStyle = top; g.beginPath(); g.roundRect(m - 23, 44, 46, 72, 12); g.fill(); g.beginPath(); g.roundRect(m - 32, 48, 13, 50, 6); g.fill(); g.beginPath(); g.roundRect(m + 19, 48, 13, 50, 6); g.fill();
      g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(m - 2, 60, 4, 54);
      g.fillStyle = i % 3 === 1 ? '#4c3626' : '#1d1a1a'; g.beginPath(); g.ellipse(m, 22, 14, 18, 0, 0, 7); g.fill();
      if (i % 3 === 2) g.fillRect(m - 13, 22, 26, 34);
      if (i === 0 || i === 6) { g.fillStyle = i ? '#4f6b52' : '#111418'; g.beginPath(); g.roundRect(m - 17, 54, 34, 48, 8); g.fill(); }
      if (i === 1) { g.fillStyle = '#3fb0ad'; g.fillRect(m + 14, 104, 24, 34); }
      g.fillStyle = '#1b1c1f'; g.fillRect(m - 18, 204, 15, 10); g.fillRect(m + 3, 204, 15, 10);
    }));
    // 電車の側面（1 両分）と正面。ステンレスに黄色の帯
    const side = (band) => (w, h) => {
      fill('#cfd3d5', 0, 0, w, h); fill(band, 0, 7, w, 9); fill(band, 0, 58, w, 9); fill('#a5abaf', 0, 68, w, 1); fill('#8d9296', 0, 88, w, 8);
      for (let i = 0; i < 4; i++) {
        const x = 44 + i * 126;
        fill('#b4babd', x, 18, 46, 72); fill(band, x, 58, 46, 9); fill('#7f868b', x + 22, 18, 2, 72); fill('#7f868b', x - 1, 18, 1, 72); fill('#7f868b', x + 46, 18, 1, 72);
        fill('#26313b', x + 4, 24, 16, 30); fill('#26313b', x + 26, 24, 16, 30);
        if (i < 3) { fill('#26313b', x + 54, 24, 64, 29); fill('#566471', x + 54, 24, 64, 7); fill('#b4babd', x + 85, 24, 2, 29); }
      }
      fill('#26313b', 10, 24, 22, 29); fill('#26313b', w - 32, 24, 22, 29);
    };
    put('white', 8, 8, (w, h) => fill('#fff', 0, 0, w, h));
    const BANDS = { orange: '#f07c24', yellow: '#f2c21a', green: '#7fb832', blue: '#2f9fd4' };
    Object.entries(BANDS).forEach(([name, band]) => put(`car${name}`, 480, 90, (w, h) => { g.scale(w / 512, h / 96); side(band)(512, 96); }));
    // 電車の正面。[帯の色, 灯りの色]
    Object.entries(BANDS).flatMap(([name, band]) => [[`nose${name}`, band, '#fffbe6'], [`tail${name}`, band, '#ff3b2c']]).forEach(([name, band, lamp]) => put(name, 96, 96, (w0, h0) => {
      const [w, h] = [128, 128];
      g.scale(w0 / w, h0 / h);
      fill('#d3d6d8', 0, 0, w, h); fill('#1a2028', 8, 8, w - 16, 68); fill('#33414d', 14, 26, 44, 44); fill('#33414d', 70, 26, 44, 44); fill('#e8c79a', 36, 12, 56, 10); fill(band, 0, 80, w, 14); fill('#8d9296', 0, 116, w, 12);
      g.strokeStyle = '#0f1419'; g.lineWidth = 2; g.beginPath(); g.moveTo(22, 70); g.lineTo(50, 46); g.moveTo(78, 70); g.lineTo(106, 46); g.stroke();
      g.fillStyle = lamp; for (const x of [18, w - 18]) { g.beginPath(); g.arc(x, 103, 7, 0, 7); g.fill(); }
    }));
    sheet.used = cy + row;
  }, false);

  // 駅名標の絵。使う面だけを、あとから写す。読めなければ字のない板になる
  const plateImage = opt && opt.sign ? await new Promise((done) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => done(null);
    image.src = opt.sign;
  }) : null;
  let plates = null;
  tex.plate = paint(...trainSign.SHEET, (g) => { plates = trainSign.book(g, plateImage); }, false);

  tex.glow = paint(64, 64, (g, w) => { const c = g.createRadialGradient(32, 32, 0, 32, 32, 32); c.addColorStop(0, '#fff'); c.addColorStop(0.3, '#777'); c.addColorStop(1, '#000'); g.fillStyle = c; g.fillRect(0, 0, w, w); }, false);
  tex.water = paint(128, 128, (g, w, h) => {
    g.fillStyle = '#d4e4e2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '40,80,84' : '255,255,255'},.10)`; g.fillRect(rnd() * w, rnd() * h, 10 + rnd() * 34, 1 + rnd() * 2); }
  });
  tex.sky = paint(1024, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h);
    [[0, '#2f7fd6'], [0.45, '#4a98e2'], [0.7, '#86bff0'], [0.88, '#c8e4f8'], [1, '#e9f4fb']].forEach(([k, c]) => f.addColorStop(k, c));
    g.fillStyle = f; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // 薄い雲
      const [x, y, r] = [rnd() * w, h * (0.5 + rnd() * 0.36), 20 + rnd() * 46];
      for (let k = 0; k < 9; k++) {
        const [px, py, pr] = [x + (rnd() - 0.5) * r * 4, y + (rnd() - 0.5) * r * 0.4, r * (0.3 + rnd() * 0.5)];
        for (const dx of [0, w, -w]) {
          const c = g.createRadialGradient(px + dx, py, 0, px + dx, py, pr);
          c.addColorStop(0, 'rgba(255,255,255,.26)'); c.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = c; g.fillRect(px + dx - pr, py - pr, pr * 2, pr * 2);
        }
      }
    }
  });
  tex.sky.wrapT = THREE.ClampToEdgeWrapping;

  // ---- 形を貯める。層と区切りごとに 1 つの形にする ----
  // [材質の設定, 区切りの長さ m, 見える距離 m]
  const LAYERS = {
    flat: [{}, 200, 620], fine: [{}, 130, 250], sign: [{ map: tex.sign, alphaTest: 0.5 }, 130, 330], plate: [{ map: tex.plate }, 1500, 330],
    ballast: [{ map: tex.ballast }, 180, 700], bed: [{ map: tex.bed }, 180, 420], ceil: [{ map: tex.ceil }, 300, 400], floor: [{ map: tex.floor }, 300, 400],
    concrete: [{ map: tex.concrete }, 180, 620], panel: [{ map: tex.panel }, 300, 620], leaf: [{ map: tex.leaf, alphaTest: 0.45 }, 180, 380],
    glass: [{ map: tex.glass }, 400, 1500], office: [{ map: tex.office }, 400, 1500], balcony: [{ map: tex.balcony }, 400, 1500], wire: [{}, 90, 300],
    brick: [{ map: tex.brick }, 1500, 700], grain: [{ map: tex.grain }, 180, 620], tile: [{ map: tex.tile }, 1500, 700], board: [{ map: tex.board }, 1500, 700],
    water: [{ map: tex.water }, 180, 700], grid: [{ map: tex.grid }, 180, 620],
    steel: [{}, 180, 420], lit: [{}, 90, 620],
    glow: [{ map: tex.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }, 180, 260],
  };
  const store = new Map();
  let [lo, hi] = [START - 60, END]; // 今作っている区間。ここから外れた形は貯めない
  const outside = (s) => s < lo || s >= hi;
  const bucket = (layer, s) => {
    const key = `${layer}|${Math.floor((s - START) / LAYERS[layer][1])}`;
    if (!store.has(key)) store.set(key, { layer, p: [], uv: [], c: [], n: [], i: [], from: Infinity, to: -Infinity });
    const b = store.get(key);
    b.from = Math.min(b.from, s);
    b.to = Math.max(b.to, s);
    return b;
  };
  const NOUV = [0, 0, 0, 0, 0, 0, 0, 0];
  /** 4 点の面。col は 1 色か、点ごとの 4 色 */
  // 屋根の下の暗さ。[から m, まで m, 明るさ]。信濃町の駅と御所トンネル
  const TUNNELS = [LINE.tunnel, ...EAST.TUNNELS, ...WEST.TUNNELS];
  const DARK = BACK ? [LINE.tunnel, trainYoyogi.COVER] : TUNNELS; // 運転席が暗くなる所。各駅停車は立体交差の上を通る
  const SHADE = [[2296, 2504, 0.6], [LINE.tunnel[0] + 2, LINE.tunnel[1] - 6, 0.4], ...(BACK ? [] : EAST.TUNNELS.map(([a, b]) => [a + 2, b - 3, 0.5])), [4378, 4402, 0.7], [5588, 5682, 0.62], [7559, 7582, 0.66], [7600, 7742, 0.8], ...(BACK ? [[...trainYoyogi.COVER, 0.45]] : trainTokyo.COVERS.map(([a, b]) => [a, b, 0.7]))];
  /** 面の向き。葉は上向き、絵の札は日に向けて、どこから見ても同じ明るさにする */
  const facing = (layer, pts) => {
    if (layer === 'leaf') return [0, 1, 0];
    if (layer === 'sign') return SUN.toArray();
    const [a, b, c, d] = pts;
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let n = null;
    for (const q of [d, c]) {
      const f = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
      n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      if (Math.hypot(...n) > 1e-9) break;
    }
    const len = Math.hypot(...n) || 1;
    return [n[0] / len, n[1] / len, n[2] / len];
  };
  const quad = (layer0, s, pts, uv, col) => {
    if (outside(s)) return;
    // 灯り（1 を超える色）は、光の計算をしない層へ
    const layer = (layer0 === 'flat' || layer0 === 'fine') && !Array.isArray(col[0]) && Math.max(...col) > 1 ? 'lit' : layer0;
    const b = bucket(layer, s);
    if (!LITE) { const n = facing(layer, pts); for (let k = 0; k < 4; k++) b.n.push(...n); }
    const n = b.p.length / 3;
    const k1 = layer === 'glow' ? 1 : (SHADE.find(([a, z]) => s >= a && s < z) || [0, 0, 1])[2];
    const k0 = !LITE && k1 > 0.5 ? mix(k1, 1, 0.6) : k1; // 屋根の下は本物の影が落ちるので、焼き込みは弱める（トンネルはそのまま）
    pts.forEach((p, k) => {
      const c = Array.isArray(col[0]) ? col[k] : col;
      b.p.push(...p);
      b.c.push(...(k0 < 1 && c[0] < 1 ? mul(c, k0) : c)); // 灯り（1 以上）は落とさない
    });
    b.uv.push(...(uv || NOUV));
    b.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const val = (v, s) => (typeof v === 'function' ? v(s) : v);
  /** 線路に沿う帯。a と b は [x, y] を返す関数か値、uw / ul は絵の繰り返し（横の回数・縦 1 回分の m） */
  const ribbon = (layer, s0, s1, a, b, col, { uw = 1, ul = 1, step = 5 } = {}) => {
    const side = (f, s) => { const v = val(f, s); return at(s, val(v[0], s), val(v[1], s)); };
    for (let s = s0; s < s1 - 0.01; s += step) {
      const e = Math.min(s1, s + step);
      const [c0, c1] = [val(col, s), val(col, e)];
      quad(layer, s, [side(a, s), side(b, s), side(b, e), side(a, e)], [0, s / ul, uw, s / ul, uw, e / ul, 0, e / ul], [c0, c0, c1, c1]);
    }
  };
  // 面の明るさ。日は右の後ろの上から
  const LIT = LITE ? { top: 1, left: 0.84, right: 0.97, front: 0.88, back: 0.7, under: 0.42 } : { top: 1, left: 1, right: 1, front: 1, back: 1, under: 1 };
  /** 線路に沿う箱。長いものは曲がりに合わせて分ける。skip で要らない面を省く */
  const box = (layer, s0, s1, x0, x1, y0, y1, color, { u = 1, v = 1, skip: hide = '', step = 10, lit = 1, topColor } = {}) => {
    const skip = BACK ? hide.replace(/[fB]/g, (c) => (c === 'f' ? 'B' : 'f')) : hide; // 西行きは、手前と奥が入れ替わる
    const c = typeof color === 'string' ? rgb(color) : color;
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    const [h, w] = [(y1 - y0) / v, (x1 - x0) / u];
    const k = (f) => mul(c, LIT[f] * lit);
    for (let i = 0; i < n; i++) {
      const [a, b] = [mix(s0, s1, i / n), mix(s0, s1, (i + 1) / n)];
      const [ua, ub] = [(a - s0) / u, (b - s0) / u];
      if (!skip.includes('l')) quad(layer, a, [at(b, x0, y0), at(a, x0, y0), at(a, x0, y1), at(b, x0, y1)], [ub, 0, ua, 0, ua, h, ub, h], k('left'));
      if (!skip.includes('r')) quad(layer, a, [at(a, x1, y0), at(b, x1, y0), at(b, x1, y1), at(a, x1, y1)], [ua, 0, ub, 0, ub, h, ua, h], k('right'));
      if (!skip.includes('t')) quad(layer === 'flat' || layer === 'fine' ? layer : 'flat', a, [at(a, x0, y1), at(a, x1, y1), at(b, x1, y1), at(b, x0, y1)], null, topColor ? mul(rgb(topColor), lit) : k('top'));
      if (!skip.includes('u')) quad(layer === 'fine' ? layer : 'flat', a, [at(a, x0, y0), at(a, x1, y0), at(b, x1, y0), at(b, x0, y0)], null, k('under'));
    }
    if (!skip.includes('f')) quad(layer, s0, [at(s0, x0, y0), at(s0, x1, y0), at(s0, x1, y1), at(s0, x0, y1)], [0, 0, w, 0, w, h, 0, h], k('front'));
    if (skip.includes('B')) return;
    quad(layer, s0, [at(s1, x1, y0), at(s1, x0, y0), at(s1, x0, y1), at(s1, x1, y1)], [0, 0, w, 0, w, h, 0, h], k('back'));
  };
  /** 点をつなぐ管。pts は [s, x, y] */
  const tube = (layer, pts, r, color, sides = 6, lit = 1) => {
    const c = typeof color === 'string' ? rgb(color) : color;
    const P = pts.map((p) => new THREE.Vector3(...at(...p)));
    const rings = P.map((p, i) => {
      const d = new THREE.Vector3().subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      const n = new THREE.Vector3(0, 1, 0);
      if (Math.abs(d.y) > 0.9) n.set(1, 0, 0);
      const e = new THREE.Vector3().crossVectors(d, n).normalize();
      n.crossVectors(e, d);
      return Array.from({ length: sides }, (_, k) => {
        const a = k / sides * Math.PI * 2;
        const o = new THREE.Vector3().addScaledVector(e, Math.cos(a)).addScaledVector(n, Math.sin(a));
        return [p.clone().addScaledVector(o, r).toArray(), mul(c, (LITE ? 0.72 + 0.25 * o.y + 0.12 * o.x : 1) * lit)];
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const m = (k + 1) % sides;
      const q = [rings[i][k], rings[i][m], rings[i + 1][m], rings[i + 1][k]];
      quad(layer, pts[i][0], q.map((v) => v[0]), null, q.map((v) => v[1]));
    }
  };
  /** 正面（手前）を向いた絵。快速だけの標識は、西行きからは灰色の裏が見える。own は西行きの標識 */
  const card = (name0, s, x, y, w, h, k0 = 1, turn = 0, own = false) => {
    const blank = BACK && !own && /^(limit|left|stop|radio)/.test(name0);
    const [name, k] = blank ? ['white', k0 * 0.5] : [name0, k0];
    const [ua, v0, ub, v1] = cell[name];
    const [u0, u1] = BACK ? [ub, ua] : [ua, ub];
    quad('sign', s, [at(s, x - w / 2, y), at(s + turn, x + w / 2, y), at(s + turn, x + w / 2, y + h), at(s, x - w / 2, y + h)], [u0, v0, u1, v0, u1, v1, u0, v1], [k, k, k]);
  };
  /** 駅名標。屋根からつり、線路と平行に向ける。q は板の手前の端、x は板の中心、y は屋根の裏の高さ
   *   sides は [左の面, 右の面]。それぞれ [線, その面に向いた線路の電車が東へ進むか（1 か -1）] */
  const hung = (name, q, x, y, sides) => {
    if (outside(q)) return;
    const { LONG, TALL } = trainSign;
    const [e, y0] = [q + LONG, FLOOR + 2.4];
    const [y1, d] = [y0 + TALL, 0.09];
    box('flat', q - 0.06, e + 0.06, x - d, x + d, y0 - 0.06, y1 + 0.06, '#2b2c2e', { step: 9 });
    for (const s of [q + 0.35, e - 0.4]) box('fine', s, s + 0.05, x - 0.025, x + 0.025, y1 + 0.06, y, '#3a3c3e', { skip: 'tuB' });
    sides.forEach(([line, way], i) => {
      const uv = plates.cell(name, line, i === 0, way > 0);
      if (!uv) return;
      const [u0, v0, u1, v1] = uv;
      const [a, b] = i ? [q, e] : [e, q]; // 面に向かって左の端と右の端
      const f = x + (i ? 1 : -1) * (d + 0.012);
      quad('plate', q, [at(a, f, y0), at(b, f, y0), at(b, f, y1), at(a, f, y1)], [u0, v0, u1, v0, u1, v1, u0, v1], [1, 1, 1]);
      tex.plate.needsUpdate = true;
    });
  };
  /** 快速の速度制限の標識。[ここから, km/h, 標識] */
  const SIGN_X = { '-340': 2.12, 9955: -3.8 }; // 左の線路が近くて、ふつうの位置（左 2.12m）に立てられない札の横の位置
  const limit = ([from, v, size]) => {
    if (size === null) return;
    const x = SIGN_X[from] ?? -2.12;
    tube('flat', [[from + 0.05, x, GROUND], [from + 0.05, x, 2]], 0.045, '#c9ccc9', 6);
    const h = v === 100 ? 0.55 : size === 0 ? 0.6 : 0.84;
    card(`limit${from}`, from, x, 2.15 - h, 0.72, h);
  };
  const disc = (layer, s, x, y, r, color, n = 10) => {
    if (outside(s)) return;
    const b = bucket(layer, s);
    const o = b.p.length / 3;
    const [p0, p1] = [at(s, x, y), at(s - 1, x, y)];
    for (let i = 0; i < n; i++) { b.p.push(...at(s, x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r)); b.c.push(...color); b.uv.push(0, 0); if (!LITE) b.n.push(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); if (i > 1) b.i.push(o, o + i - 1, o + i); }
  };
  /** 灯りのにじみ */
  const glow = (s, x, y, r, color) => quad('glow', s, [at(s, x - r, y - r), at(s, x + r, y - r), at(s, x + r, y + r), at(s, x - r, y + r)], [0, 0, 1, 0, 1, 1, 0, 1], color);
  const wire = (a, b, k = 0.3) => {
    if (outside(a[0])) return;
    const w = bucket('wire', a[0]);
    w.p.push(...at(...a), ...at(...b));
    w.c.push(k, k, k * 1.08, k, k, k * 1.08);
  };
  /** 草木。kind は葉の絵の番号 */
  const plant = (s, x, y, w, h, kind, k = 1) => {
    const [u0, u1] = [kind / 4 + 0.004, (kind + 1) / 4 - 0.004];
    const uv = [u0, 0.01, u1, 0.01, u1, 0.99, u0, 0.99];
    const [lo, hi] = [mul([1, 1, 0.95], k * 0.72), mul([1.12, 1.12, 1], k)];
    const a = rand(s * 3 + x) * 1.2 - 0.6;
    const prev = flat;
    flat = prev ?? terrain(s, x);
    for (const t of [a, a + 1.57]) {
      const [dx, ds] = [Math.cos(t) * w / 2, Math.sin(t) * w / 2];
      quad('leaf', s, [at(s - ds, x - dx, y), at(s + ds, x + dx, y), at(s + ds, x + dx, y + h), at(s - ds, x - dx, y + h)], uv, [lo, lo, hi, hi]);
    }
    flat = prev;
  };
  const weeds = (s0, s1, x0, x1, n, size, y = GROUND) => {
    for (let i = 0; i < n; i++) {
      const q = s0 * 7 + val(x0, s0) * 13 + i;
      const h = size * (0.6 + rand(q + 0.3) * 0.8);
      const s = mix(s0, s1, rand(q));
      const r = rand(q + 0.7);
      plant(s, mix(val(x0, s), val(x1, s), rand(q + 0.5)), val(y, s) - 0.05, h * 1.5, h, r < 0.5 ? 0 : r < 0.75 ? 1 : 2, 0.85 + rand(q + 0.9) * 0.25);
    }
  };
  const tree = (s, x, y, h) => {
    tube('flat', [[s, x, y], [s, x, y + h * 0.5]], 0.14, '#5b4a3a', 5);
    plant(s, x, y + h * 0.25, h * 0.8, h * 0.8, 3);
    plant(s + 0.7, x + h * 0.16, y + h * 0.16, h * 0.6, h * 0.6, 3, 0.88);
  };

  // ---- 両方の区間で使う部品 ----
  const rx = (q) => (q < YOYOGI ? trainYoyogi.R(q) : q < 3600 ? 3.8 + 5.7 * smooth(q, LINE.stop - 290, LINE.stop - 240) : EAST.R(q));
  const EASE = BACK ? 260 : 150; // 線路がホームをよけて広がり始める所。西行きは自分の線路なので、ゆるく曲げる
  const island = (q) => Math.max(0, ...LINE.passing.filter(([, at]) => at > FAR_FROM).map(([, at]) => smooth(q, at - EASE, at - 105) * (1 - smooth(q, at + 105, at + EASE))));
  const past = (q) => smooth(q, 3446, 3560); // 四ツ谷のホームの手前から、実際の線路の位置へ
  const aside = (q) => 5 * (1 - smooth(q, 815, 935)); // 代々木のホームの裏から出てきた各駅停車の線が、右に並ぶまでの離れ
  const rx3 = (q) => q < YOYOGI ? trainYoyogi.E(q) : mix(rx(q) + 4.2 + aside(q), EAST.E(q), past(q)); // 3 本目（各駅停車の東行き）
  const rx4 = (q) => q < YOYOGI ? trainYoyogi.W(q) : mix(rx(q) + 8.4 + aside(q) + 4 * island(q), EAST.W(q), past(q)); // 4 本目（各駅停車の反対向き）。各駅停車の駅では島式ホームを挟む
  // 首都高（右）。[見え始め, 見え終わり] と、線路側の縁の位置。遠くから寄ってきて並び、トンネルの手前でまた離れる
  const HIGHWAY = [1050, 2950];
  const SENDAGAYA = LINE.passing.find(([n]) => n === '千駄ヶ谷')[1];
  const stage = (q) => (BACK ? smooth(q, SENDAGAYA - 190, SENDAGAYA - 104) * (1 - smooth(q, SENDAGAYA + 104, SENDAGAYA + 170)) : 0); // 千駄ケ谷の西行きのホームの分だけ、首都高が離れる
  const road = (q) => rx4(q) + 4.6 + 5 * stage(q) + 58 * (1 - smooth(q, HIGHWAY[0], 1230)) + 66 * smooth(q, 2740, HIGHWAY[1]);
  // 手で作った建物の範囲 [s0, s1, x0, x1]。地図の建物はここを避ける
  let taken = [];
  /** 建物。(s, x) は線路側の手前の角、side は線路から見た向き */
  const building = (s, x, len, deep, h, look, color, { y = GROUND, roof = true, shade = 1, detail = true } = {}) => {
    const side = Math.sign(x);
    const [a, b] = side < 0 ? [x - deep, x] : [x, x + deep];
    taken.push([s - 1, s + len + 1, a - 1, b + 1]);
    const [u, v] = { glass: [12, 16], office: [12, 14], balcony: [14, 12.4], concrete: [9, 11], panel: [5, 30], board: [8, 12.8], tile: [8, 12.8] }[look];
    const prev = flat;
    flat = prev ?? terrain(s + len / 2, (a + b) / 2);
    box(look, s, s + len, a, b, y, y + h, color, { u, v, step: 400, skip: 'u', topColor: '#a7a9a7', lit: shade });
    if (!roof) { flat = prev; return; }
    box('flat', s - 0.15, s + len + 0.15, a - 0.15, b + 0.15, y + h, y + h + 0.7, mul(rgb(color), 0.88), { step: 400, skip: 'u' });
    const m = (a + b) / 2;
    if (detail && Math.min(Math.abs(a), Math.abs(b)) < trainCity.NEAR) { // 近い建物は、1 階・屋上・ベランダを足す
      const face = side < 0 ? { a: [b, s], b: [b, s + len], len, nx: 1, ns: 0, side: true } : { a: [a, s + len], b: [a, s], len, nx: -1, ns: 0, side: true };
      const back = BACK ? { a: [b, s + len], b: [a, s + len], len: deep, nx: 0, ns: 1, side: false } : { a: [a, s], b: [b, s], len: deep, nx: 0, ns: -1, side: false };
      trainCity.detail(kit, { put: ([px, ps], v) => at(ps, px, y + v), faces: [face, back], at: s, h, look: { office: 0, balcony: 1, glass: 2 }[look] ?? 3, color: mul(rgb(color), shade), n: Math.round(s * 3 + x), cx: m, cs: s + len / 2, w: deep, l: len, base: 0 });
    }
    flat = prev;
  };
  /** ホームの台。edge から back まで、端の絵は edge 側。plain は電車が停まらない所（黄色い線を引かない） */
  const deck = (s0, s1, edge, back, k, plain = false) => {
    if (s1 - s0 < 0.05) return;
    const d = Math.sign(val(back, s0) - val(edge, s0));
    const e = (n, y) => (s) => [val(edge, s) + d * n, y];
    const b = (y) => (s) => [val(back, s), y];
    const wide = (s) => Math.min(4, Math.abs(val(back, s) - val(edge, s)));
    if (plain) ribbon('flat', s0, s1, e(0, FLOOR), b(FLOOR), mul(rgb('#c9c5b8'), k));
    else {
      ribbon('floor', s0, s1, e(0, FLOOR), (s) => [val(edge, s) + d * wide(s), FLOOR], [k, k, k], { ul: 1.2 });
      ribbon('flat', s0, s1, (s) => [val(edge, s) + d * wide(s), FLOOR], b(FLOOR), mul(rgb('#cfcbbe'), k));
    }
    ribbon('concrete', s0, s1, e(0, FLOOR - 0.18), e(0.25, GROUND), mul([0.42, 0.41, 0.4], k), { ul: 3 });
    ribbon('flat', s0, s1, e(0, FLOOR), e(0, FLOOR - 0.18), mul(rgb('#d9d6cc'), k * 0.9));
    ribbon('concrete', s0, s1, b(FLOOR), b(GROUND), mul([0.45, 0.45, 0.44], k), { ul: 3 });
    for (const s of [s0, s1]) quad('flat', Math.min(s, s1 - 0.01), [at(s, val(edge, s), GROUND), at(s, val(back, s), GROUND), at(s, val(back, s), FLOOR), at(s, val(edge, s), FLOOR)], null, mul(rgb('#8a857b'), k));
  };
  const lamp = (s, x, y) => { box('flat', s, s + 2.4, x - 0.05, x + 0.05, y, y + 0.07, [1.1, 1.1, 1.06], { skip: 'B' }); box('fine', s - 0.1, s + 2.5, x - 0.13, x + 0.13, y + 0.07, y + 0.13, '#b9bcb8', { skip: 'B' }); };
  const LAMPS = { green: [0.25, 1, 0.78], red: [1, 0.2, 0.14], yellow: [1, 0.75, 0.2] };
  /** 西行きの色灯信号機。s が増える側から見える */
  const lamps = (s, x, y, lit, foot, arm) => {
    const pole = x + arm;
    tube('flat', [[s - 0.25, pole, foot], [s - 0.25, pole, y + 1.9]], 0.075, '#8b9296', 7);
    if (arm) for (const h of [y + 0.2, y + 1.3]) tube('fine', [[s - 0.2, pole, h], [s - 0.2, x, h]], 0.04, '#8b9296', 5);
    const dark = rgb('#15181b');
    disc('flat', s - 0.04, x, y + 1.35, 0.27, dark, 14); disc('flat', s - 0.04, x, y + 0.27, 0.27, dark, 14);
    box('flat', s - 0.2, s - 0.04, x - 0.27, x + 0.27, y + 0.27, y + 1.35, '#15181b', { skip: 'tuB' });
    ['yellow', 'red', 'yellow2', 'green'].forEach((name, i) => {
      const ly = y + 1.38 - i * 0.38;
      if (name === lit) { disc('lit', s + 0.01, x, ly, 0.155, mul(LAMPS[name], 0.45), 12); disc('lit', s + 0.03, x, ly, 0.12, LAMPS[name], 12); glow(s + 0.2, x, ly, 0.8, LAMPS[name]); } else disc('flat', s, x, ly, 0.11, [0.17, 0.18, 0.19], 10);
      tube('fine', [0, 1, 2, 3, 4].map((k) => [s + 0.12, x + Math.cos(k / 4 * Math.PI) * 0.15, ly + Math.sin(k / 4 * Math.PI) * 0.15]), 0.02, '#0e1012', 4);
    });
  };
  /** 色灯信号機。上が丸い黒い板に縦 4 灯。y は板の下端 */
  const signal = (s, x, y, lit0, foot = GROUND, arm = 0, own = false) => {
    if (own) { lamps(s, x, y, lit0, foot, arm); return; }
    const lit = BACK ? '' : lit0; // 快速の信号は、西行きからは裏が見えるだけ
    const pole = x + arm;
    tube('flat', [[s + 0.25, pole, foot], [s + 0.25, pole, y + 1.9]], 0.075, '#8b9296', 7);
    if (arm) for (const h of [y + 0.2, y + 1.3]) tube('fine', [[s + 0.2, pole, h], [s + 0.2, x, h]], 0.04, '#8b9296', 5);
    const dark = rgb('#15181b');
    disc('flat', s + 0.04, x, y + 1.35, 0.27, dark, 14); disc('flat', s + 0.04, x, y + 0.27, 0.27, dark, 14);
    box('flat', s + 0.04, s + 0.2, x - 0.27, x + 0.27, y + 0.27, y + 1.35, '#15181b', { skip: 'tuB' });
    ['yellow', 'red', 'yellow2', 'green'].forEach((name, i) => {
      const ly = y + 1.38 - i * 0.38;
      const on = name === lit;
      if (on) { disc('lit', s - 0.01, x, ly, 0.155, mul(LAMPS[name], 0.45), 12); disc('lit', s - 0.03, x, ly, 0.12, LAMPS[name], 12); glow(s - 0.2, x, ly, s < 100 ? 1.1 : 0.8, LAMPS[name]); } else disc('flat', s, x, ly, 0.11, [0.17, 0.18, 0.19], 10);
      tube('fine', [0, 1, 2, 3, 4].map((k) => [s - 0.12, x + Math.cos(k / 4 * Math.PI) * 0.15, ly + Math.sin(k / 4 * Math.PI) * 0.15]), 0.02, '#0e1012', 4); // ひさし
    });
    box('fine', s - 0.02, s, x - 0.16, x + 0.16, y - 0.42, y - 0.08, '#eceae2', { skip: 'uB' }); // 番号札
    box('fine', s - 0.03, s - 0.02, x - 0.09, x - 0.03, y - 0.36, y - 0.14, '#23262a', { skip: 'uB' });
    box('fine', s, s + 0.4, pole - 0.2, pole + 0.2, foot, foot + 0.9, '#b9bcb6', { skip: 'uB' });
  };
  /** ホームドア。edge はホームの端、side はホームがある向き。形は駅ごとに実物を調べて決めた
   *   old = 従来型（窓のある扉と平らな戸袋）、slit = スリットフレーム（横棒の扉と、上半分が抜けた戸袋）、smart = スマートホームドア（段のある箱と横の棒）
   *   線の色はホーム側だけに付く。線路側は白い */
  const gate = (s0, s1, edge, side, type, line = '#f2c91c') => {
    const [white, gray] = ['#eef0ee', '#b9c0c1'];
    for (let q = s0; q + 5 <= s1; q += 5) {
      if (outside(q)) continue;
      const x = val(edge, q + 2.5) + side * 0.22;
      const part = (a, b, y0, y1, color, w = 0.13, layer = 'flat', skip = 'uB') => box(layer, q + a, q + b, x - w, x + w, FLOOR + y0, FLOOR + y1, color, { skip });
      const stripe = (a, b, y0, y1) => { const w = x + side * 0.145; const v = [at(q + a, w, FLOOR + y0), at(q + b, w, FLOOR + y0), at(q + b, w, FLOOR + y1), at(q + a, w, FLOOR + y1)]; quad('flat', q, v, null, rgb(line)); };
      const pane = (a, b) => { for (const w of [-0.045, 0.045]) quad('fine', q, [at(q + a, x + w, FLOOR + 0.42), at(q + b, x + w, FLOOR + 0.42), at(q + b, x + w, FLOOR + 1.1), at(q + a, x + w, FLOOR + 1.1)], null, rgb('#5e6e75')); };
      if (type === 'smart') {
        part(0, 2.2, 0.03, 0.82, white, 0.15);
        part(0.35, 1.85, 0.82, 1.28, white, 0.15);
        part(0.9, 1.3, 0.03, 1.2, '#d5d9d9', 0.156, 'fine', 'tuB');
        part(2.2, 5, 0.66, 0.88, '#9ea5a8', 0.03);
        for (const y of [1.17, 0.46, 0.24]) part(2.2, 5, y, y + 0.05, '#dfe3e3', 0.025, 'fine');
        part(3.56, 3.64, 0.2, 1.2, '#33383b', 0.04, 'fine');
        continue;
      }
      if (type === 'slit') {
        part(0, 2.9, 0.02, 0.6, white, 0.14);
        part(0, 2.9, 1.0, 1.28, white);
        for (const a of [0, 2.72]) part(a, a + 0.18, 0.6, 1.0, white, 0.13, 'flat', 'tuB');
        for (const y of [0.7, 0.85]) part(0.18, 2.72, y, y + 0.05, '#dfe3e3', 0.03, 'fine');
        for (const y of [0.16, 0.36, 0.56, 0.76, 0.96, 1.14]) part(2.9, 3.95, y, y + 0.05, '#e3e6e6', 0.03, 'fine');
        part(3.95, 5, 0.12, 1.19, white, 0.035);
        pane(4.15, 4.85);
      } else {
        part(0, 2.9, 0.02, 1.28, white);
        part(2.9, 5, 0.1, 1.19, gray, 0.035);
        pane(3.05, 3.85); pane(4.05, 4.85);
      }
      stripe(0, 2.9, 1.14, 1.26);
    }
  };
  /** 柵。線路に沿って f(q) の位置に立てる。縦の棒は 1 枚の面で済ませる */
  const guard = (s0, s1, f, h = 1.15, color = '#dfe3e2', y = FLOOR) => {
    const c = rgb(color);
    for (let q = s0; q < s1 - 0.01; q += 2.5) {
      if (outside(q)) continue;
      const e = Math.min(s1, q + 2.5);
      box('fine', q, q + 0.07, val(f, q) - 0.035, val(f, q) + 0.035, y, y + h, color, { skip: 'uB' });
      for (const t of [0.12, h - 0.06]) quad('fine', q, [at(q, val(f, q), y + t), at(e, val(f, e), y + t), at(e, val(f, e), y + t + 0.05), at(q, val(f, q), y + t + 0.05)], null, c);
      for (let t = q + 0.25; t < e - 0.05; t += 0.25) quad('fine', q, [at(t, val(f, t), y + 0.12), at(t + 0.03, val(f, t), y + 0.12), at(t + 0.03, val(f, t), y + h - 0.06), at(t, val(f, t), y + h - 0.06)], null, mul(c, 0.9));
    }
  };
  /** ホームを横切る柵（端の立入禁止） */
  const barrier = (q, x0, x1, h = 1.15, color = '#dfe3e2') => {
    if (outside(q)) return;
    const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
    for (const t of [0.12, h - 0.06]) box('fine', q, q + 0.05, a, b, FLOOR + t, FLOOR + t + 0.05, color, { skip: 'uB' });
    for (let x = a; x <= b + 0.01; x += 0.14) box('fine', q, q + 0.03, x - 0.015, x + 0.015, FLOOR + 0.12, FLOOR + h - 0.06, color, { skip: 'tuB' });
    for (const x of [a, b]) box('fine', q, q + 0.07, x - 0.035, x + 0.035, FLOOR, FLOOR + h, color, { skip: 'uB' });
  };
  /** ホームの端。電車が停まらないので、黄色い線・人・ホームドアは置かず、柵で仕切る。near = 手前の端 */
  const tip = (s0, s1, edge, back, k, near) => {
    if (s1 - s0 < 0.5) return;
    deck(s0, s1, edge, back, k, true);
    const d = (q) => Math.sign(val(back, q) - val(edge, q));
    const q = near ? s1 - 0.1 : s0 + 0.1;
    if (Math.abs(val(back, q) - val(edge, q)) > 0.9) barrier(q, val(edge, q) + d(q) * 0.3, val(back, q) - d(q) * 0.05);
    guard(s0 + 0.3, s1 - 0.3, (t) => val(edge, t) + d(t) * 0.3);
  };
  const platform = (name, a, b, edge, back, doors = null, use = [a + 5, b - 5], lines = [['JB', 1], ['JB', -1]]) => {
    const ed = (q) => val(edge, q);
    const bk = (q) => val(back, q);
    const mid = (q) => (ed(q) + bk(q)) / 2;
    const [u0, u1] = use;
    tip(a, u0, edge, back, 0.95, true);
    deck(u0, u1, edge, back, 0.95);
    tip(u1, b, edge, back, 0.95, false);
    for (let q = a + 14; q < b - 10; q += 9) {
      box('flat', q, q + 0.25, mid(q) - 0.12, mid(q) + 0.13, FLOOR, 4.5, '#7e8b8a', { skip: 'tuB' });
      lamp(q, ed(q) + 1.5, 4.2);
    }
    ribbon('flat', a + 12, b - 8, (q) => [ed(q) + 0.6, 4.85], (q) => [bk(q) - 0.6, 4.85], rgb('#59677a'));
    ribbon('flat', a + 12, b - 8, (q) => [ed(q) + 0.6, 4.6], (q) => [bk(q) - 0.6, 4.6], rgb('#b9b3a0'));  // 屋根の裏と、鉄の梁
    ribbon('flat', a + 12, b - 8, (q) => [ed(q) + 0.55, 4.45], (q) => [ed(q) + 0.55, 4.9], rgb('#8f9a9c'));
    for (let q = a + 14; q < b - 9; q += 4.5) box('fine', q, q + 0.14, ed(q) + 0.7, bk(q) - 0.7, 4.38, 4.6, '#7b8278', { skip: 'tB' });
    for (const d of [-1.2, 1.2]) ribbon('flat', a + 12, b - 8, (q) => [mid(q) + d, 4.42], (q) => [mid(q) + d + 0.12, 4.42], rgb('#8b9187'));
    for (let q = u0 + 8, i = 0; q < u1 - 8; q += 7.5, i++) card(`man${i % 8}`, q + rand(q) * 4, ed(q) + 1.3 + rand(q + 1) * 1.8, FLOOR, 0.62, 1.65, 0.95);
    for (let q = a + 14 + 9 + 3.2; q < b - 14; q += 36) if (q > u0 && q + 3 < u1) hung(name, q, mid(q), 4.6, lines); // 柱と柱の間
    if (doors) { gate(u0, u1, ed, 1, doors); gate(u0, u1, bk, -1, doors); }
  };

  /** 四ツ谷のホーム。どちらの区間からも見える */
  const yotsuya = () => {
    const back = (q) => Math.min(7.85, EAST.R(q) - 1.55); // 先の方は右の線路が寄って細くなる
    platform(LINE.to, LINE.stop - 240, LINE.stop + 14, 1.65, back, null, [LINE.stop - 206, LINE.stop + 6], [['JC', 1], ['JC', -1]]); // 10 両 = 200m が停まる所だけ
    platform(LINE.to, 3482, LINE.stop - 14, (q) => rx3(q) + 1.62, (q) => rx4(q) - 1.62, 'slit'); // 各駅停車のホーム。ホームドアはこちらだけ
    if (LINE.stop < END) { // 四ツ谷のホームの、広告のない掲示板・緑の柵・赤と白の札
      for (const q of [LINE.stop - 226, LINE.stop - 200, LINE.stop - 120]) { box('flat', q, q + 0.2, 5.1, 6.9, FLOOR + 0.5, FLOOR + 2.3, '#4f86a8'); box('flat', q - 0.03, q, 5.25, 6.75, FLOOR + 0.65, FLOOR + 2.15, '#eef1ee', { skip: 'uB' }); }
      for (const q of [LINE.stop - 44, LINE.stop - 6]) {
        for (let x = back(q) - 1.8; x < back(q); x += 0.22) box('fine', q, q + 0.05, x, x + 0.05, FLOOR + 0.1, FLOOR + 1.4, '#2f9a5c', { skip: 'tuB' });
        for (const y of [0.1, 0.75, 1.4]) box('fine', q - 0.02, q + 0.06, back(q) - 1.8, back(q), FLOOR + y, FLOOR + y + 0.07, '#37ab68', { skip: 'uB' });
        box('flat', q - 0.06, q - 0.03, back(q) - 1.2, back(q) - 0.6, FLOOR + 0.6, FLOOR + 1.3, '#f08a2c', { skip: 'uB' });
      }
      for (const q of [LINE.stop - 90, LINE.stop - 30]) for (let k = 0; k < 6; k++) box('fine', q, q + 0.06, 3.1, 3.7, 3.7 + k * 0.12, 3.82 + k * 0.12, k % 2 ? '#d8392c' : '#f5f4ee', { skip: 'tuB' });
      // 左の土手の下の、白い板の囲いと建物
      ribbon('panel', LINE.stop - 60, END, [-6.4, GROUND], [-6.4, 2.1], rgb('#dfe2e0'), { ul: 6 });
      building(LINE.stop - 4, -9.5, 13, 8, 7.5, 'concrete', '#f3f3ef');
    }
    // 停止位置の目印。ぴったり止まると、運転席の少し先に見える
    {
      tube('flat', [[LINE.stop + 9.05, -1.9, GROUND], [LINE.stop + 9.05, -1.9, 0.6]], 0.04, '#444a4e', 6);
      card('stop', LINE.stop + 9, -1.9, 0.55, 0.66, 0.66);
      box('flat', LINE.stop + 6, LINE.stop + 6.3, -0.62, 0.62, 0, 0.03, '#f7f6f0', { skip: 'uB' });
    }
  };

  /** 新宿 → 四ツ谷 */
  const west = () => {
  // ---- 線路 ----
  const UNDER = 905; // 左の 2 線（低い方）は、ここまでに沈んで、こちらの線路の下をくぐる
  const shelf = (s) => -1.5 * smooth(s, 395, 480);                 // 左の 2 線は代々木へ向けて低くなる
  const drop = (s) => shelf(s) - 5 * smooth(s, 765, 880);
  const leftX = curve([[296, 0], [350, -4.6], [480, -6.6], [780, -6.6], [UNDER, -4.2]]);
  const leftY = curve([[326, -2.9], [420, -8.4], [500, -10.6], [780, -10.6], [UNDER, -8.2]]);
  const rightX = curve([[85, 10.4], [232, 3.8]]);
  const outer = curve([[60, 14.5], [300, 11], [500, 10.4], [575, 12.2]]);
  const dim = (s) => mix(LITE ? 0.4 : 0.62, 1, smooth(s, 72, 92)); // 新宿の屋根の下の暗さ
  const climb = (s) => (s > 3690 ? EAST.LH(s) : 0); // 四ツ谷を出ると、各駅停車の線路が上り始める
  // [どこから, どこまで, x, 高さ, 明るさ]
  const TRACKS = [
    [START, END, () => 0], [START, 240, rightX], [240, END, (s) => rx(s)], [770, END, rx3, climb], [770, END, rx4, climb],
    [START, 205, () => -5.6], [205, 288, curve([[205, -5.6], [288, 0]])],                 // 左のホームの線路が合流
    [88, 168, curve([[60, 4.4], [168, 0]])],                                              // 右から合流
    [172, 236, curve([[172, 0], [236, 3.8]])],                                            // 右隣への渡り
    [296, UNDER, leftX, drop], [326, UNDER, leftY, drop],
    [START, 660, outer], [150, 440, curve([[150, 18], [300, 14.8], [440, 14.4]])], [436, 520, curve([[436, 14.4], [520, 10.5]])],
    [232, 318, curve([[232, 3.8], [318, 10.95]])],
  ];
  const RAIL = rgb('#7d5a40');
  TRACKS.forEach(([s0, s1, x, y = () => 0], n) => {
    const lift = 0.006 * (n % 5);
    const tint = (s) => mul(n === 0 && s > 330 ? [1.06, 0.93, 0.8] : [1.02, 0.96, 0.9], dim(s));
    ribbon('bed', s0, s1, (s) => [x(s) - 1.35, y(s) - 0.19 + lift], (s) => [x(s) + 1.35, y(s) - 0.19 + lift], tint, { ul: 2.4 });
    for (const c of [-0.55, 0.55]) {
      const e = (d, h) => (s) => [x(s) + c + d, y(s) + h];
      ribbon('steel', s0, s1, e(-0.035, 0), e(0.035, 0), (s) => mul([0.84, 0.86, 0.88], mix(0.55, 1, dim(s))));
      ribbon('flat', s0, s1, e(-0.035, 0), e(-0.06, -0.17), (s) => mul(RAIL, 0.75 * dim(s)));
      ribbon('flat', s0, s1, e(0.035, 0), e(0.06, -0.17), (s) => mul(RAIL, dim(s)));
    }
  });
  // 地面。左は低い線路へ法面で落ちる
  const stoneTint = (s) => mul(s < 160 ? [0.86, 0.82, 0.78] : [0.98, 0.92, 0.83], dim(s));
  const plane = (a, b, ya, yb, s0 = START, s1 = END) => ribbon('ballast', s0, s1, (s) => [val(a, s), val(ya, s)], (s) => [val(b, s), val(yb, s)], stoneTint, { uw: 1, ul: 2.6, step: 10 });
  const bank = (s) => GROUND + drop(s);
  const ledge = (s) => GROUND + shelf(s) * (1 - smooth(s, 900, FAR_FROM));
  for (let x = -29.2; x < -13.7; x += 2.6) plane(x, Math.min(-13.6, x + 2.6), ledge, ledge); // 左の低い面
  const edge = (s) => -3.2 - 0.9 * smooth(s, 395, 480);
  for (let x = -13.6; x < -4.2; x += 2.35) { plane(x, x + 2.35, bank, bank, START, UNDER); plane(x, x + 2.35, ledge, ledge, UNDER); }
  plane(edge, -2.6, bank, GROUND, START, UNDER);
  plane(-4.2, -2.6, ledge, GROUND, UNDER);
  ribbon('concrete', 760, UNDER, [-13.6, -8], [-13.6, GROUND - 1.5], rgb('#a7a698'), { ul: 6 });       // 掘り下げた所の、奥の壁と突き当たり
  quad('concrete', UNDER, [at(UNDER, -13.6, -8), at(UNDER, -2.9, -8), at(UNDER, -2.9, GROUND), at(UNDER, -13.6, GROUND)], [0, 0, 1.8, 0, 1.8, 1.5, 0, 1.5], rgb('#918f84'));
  for (let i = 0; i < 14; i++) plant(UNDER - 2 - rand(i) * 2, -4 - i * 0.7, -2.2 + rand(i + 0.5) * 1.2, 3.4, 3 + rand(i + 0.2), 1, 0.82 + rand(i) * 0.16); // 突き当たりの壁に茂る草木
  for (let x = -2.6; x < 28; x += 2.6) plane(x, x + 2.6, GROUND, GROUND);
  for (let x = 28.6; x < 33; x += 2.6) plane(x, x + 2.6, GROUND + 0.02, GROUND + 0.02, 3440);
  plane((s) => rx3(s) - 2.4, (s) => rx4(s) + 2.4, (s) => GROUND + 0.01 + climb(s), (s) => GROUND + 0.01 + climb(s), 3686);
  ribbon('flat', START, END, [-160, GROUND - 1.6], [-29, GROUND - 1.55], rgb('#a9a79c'), { step: 30 });
  ribbon('flat', START, END, [28.5, GROUND], [160, GROUND], rgb('#b2afa5'), { step: 30 });

  // ---- 新宿駅 ----
  const ROOF = 92; // 屋根の終わり。ここから先のホームは空の下
  const cream = (s, k = 1) => mul(rgb('#d8d2c0'), mix(0.72, 1, smooth(s, 76, 100)) * k);
  // 波板の天井と梁
  ribbon('ceil', START, ROOF, [-30, 5.9], [26, 5.9], (s) => mul([0.66, 0.73, 0.8], mix(0.7, 0.95, smooth(s, 10, ROOF))), { uw: 8, ul: 4.8, step: 6 });
  for (let s = -34; s < ROOF; s += 7) box('flat', s, s + 0.4, -30, 26, 5.25, 5.9, '#3b434a', { skip: 'tlrB', step: 1 });
  for (const x of [-7.8, -2.9, 1.7]) box('flat', START, ROOF, x - 0.18, x + 0.18, 5.4, 5.9, '#474f55', { skip: 'tfB' });
  // 屋根の端の、厚い鼻隠し
  box('concrete', ROOF, ROOF + 1, -30, 26, 5.6, 7.2, '#a9adae', { u: 5, v: 4, skip: 'B' });
  const column = (s, x, w, top, color) => { box('concrete', s, s + w, x - w / 2, x + w / 2, GROUND, top, color, { u: 3, v: 6, skip: 'tuB' }); box('flat', s - 0.08, s + w + 0.08, x - w / 2 - 0.08, x + w / 2 + 0.08, GROUND, 0.25, mul(rgb('#8c8a84'), dim(s)), { skip: 'uB' }); };
  [30, 48.6, 53.6, 58.8, 65, 71, 77, 83].forEach((s) => column(s, -3.0, 0.68, 5.5, cream(s)));
  [78.5, 83].forEach((s) => column(s, 4.6, 0.75, 5.5, mul(rgb('#8f9696'), 0.8)));
  [[90, -8.7], [91, 13]].forEach(([s, x]) => column(s, x, 0.72, 5.9, cream(s)));
  // 停止位置の目印（中野から来たとき）
  if (RAPID[0] !== LINE) {
    tube('flat', [[9.05, -1.9, GROUND], [9.05, -1.9, 0.6]], 0.04, '#444a4e', 6);
    card('stop', 9, -1.9, 0.55, 0.66, 0.66);
    box('flat', 6, 6.3, -0.62, 0.62, 0, 0.03, '#f7f6f0', { skip: 'uB' });
  }
  // 左の柱の「無線切替」と、手前の鉄の柱
  card('radio', 48.55, -3.02, 2.75, 0.3, 1.1, 0.92);
  box('flat', 14, 14.22, -3.0, -2.8, GROUND, 5.5, '#474440', { skip: 'uB' });
  [[1.0, 1.7], [2.2, 2.6], [3.3, 4.1]].forEach(([a, b]) => box('flat', 13.8, 14, -3.12, -2.78, a, b, '#6d6f6b', { skip: 'B' }));
  box('flat', 13.7, 14, -2.7, -2.55, GROUND, 0.9, '#cfd0c8');
  box('flat', 25, 25.6, -2.6, -2.1, GROUND, 0.35, '#8f918c');
  // 線路を渡る板
  for (const s of [47.5, 90]) for (const [a, b] of [[-1.7, -0.68], [-0.42, 0.42], [0.68, 1.7]]) box('flat', s, s + 5, a, b, -0.2, -0.02, '#77797a', { skip: 'uB' });

  for (let s = -30; s < 48; s += 4.4) glow(s, 2.95, 4.2, 0.5, [0.5, 0.5, 0.46]);
  const people = (list, k) => list.forEach(([s, x, i]) => card(`man${i}`, s, x, FLOOR, 0.62, 1.62 + rand(s) * 0.16, k));
  // 右のホーム。端の線は先まで一直線（奥は屋根の下が暗い）
  deck(START, 50, 1.65, 8.6, 0.98);
  deck(50, 77, 1.65, 8.6, 0.8);
  ribbon('flat', START, 76, [2.6, 4.55], [8.8, 4.55], (s) => mul(rgb('#c4c5bd'), s < 50 ? 0.86 : 0.6));
  ribbon('flat', START, 76, [2.6, 4.55], [2.6, 5.4], rgb('#5d6364'));
  for (let s = -30; s < 48; s += 4.4) lamp(s, 2.95, 4.2);
  for (let s = -30; s < 74; s += 6) lamp(s, 6.4, 4.35);
  for (let y = 0; y < 4; y++) tube('fine', [[START, 2.35, 4.6 + y * 0.17], [0, 2.35, 4.6 + y * 0.17], [48, 2.35, 4.6 + y * 0.17]], 0.045, ['#8d9290', '#6e7476', '#a5a79f', '#74695a'][y], 5);
  for (const s of [-26, 7]) hung(LINE.from, s, 4.9, 4.55, [['JC', 1], ['JC', -1]]);
  [-14, 0.5, 14, 27.5, 40].forEach((s) => { // 銀色の丸い柱
    tube('flat', [[s, 3.65, FLOOR], [s, 3.65, 4.55]], 0.19, '#c3c6c3', 10);
    tube('flat', [[s, 3.65, FLOOR], [s, 3.65, FLOOR + 0.3]], 0.23, '#8b8f8d', 10);
  });
  box('flat', 21.2, 26, 5.4, 8.4, FLOOR, 4.55, '#dedfd8', { skip: 'tuB' }); // 自動販売機の後ろの壁
  box('flat', 20.15, 21, 5.55, 7.1, FLOOR, FLOOR + 1.98, '#e3e7e8', { skip: 'fuB' });
  card('vending', 20.13, 6.32, FLOOR + 0.02, 1.52, 1.94, 1.05);
  card('poster', 21.15, 7.75, FLOOR + 1.4, 0.8, 1.1, 0.95);
  box('flat', 33, 38, 5.6, 8.3, FLOOR, 4.55, '#b7b5aa', { skip: 'tuB' });
  card('stripe', 32.95, 6.1, FLOOR + 1.9, 0.9, 0.9, 0.95);
  card('notice', 32.95, 7.3, FLOOR + 0.6, 0.8, 2.1, 0.9);
  people([[17, 7.7, 3], [23.5, 3.15, 0], [24.2, 3.75, 4], [26, 4.6, 2], [27, 2.95, 6], [29, 4.3, 5], [30, 5.1, 7], [33, 3.6, 3], [35, 4.4, 1], [38, 3.3, 0], [43, 5.4, 6]], 0.95);
  // 階段の手前の柱、お知らせ、出口の案内、エスカレーター
  box('concrete', 53.6, 54.35, 3.75, 4.5, FLOOR, 4.55, '#e9e0b8', { u: 3, v: 6, skip: 'tuB' });
  card('notice', 53.55, 4.12, FLOOR + 1.1, 0.6, 1.7, 1);
  card('exit', 52.5, 5.7, 3.5, 1.8, 0.62, 1.05);
  for (const x of [5.0, 6.4]) wire([52.5, x, 4.1], [52.5, x, 4.55]);
  people([[54.6, 4.75, 1], [55, 5.25, 0], [60, 5.7, 4]], 0.95);
  {
    const [u0, v0, u1, v1] = cell.step;
    for (const x of [5.1, 6.75]) {
      for (let i = 0; i < 5; i++) quad('sign', 57 + i * 1.6, [at(57 + i * 1.6, x, FLOOR + i * 0.95), at(57 + i * 1.6, x + 1.15, FLOOR + i * 0.95), at(58.6 + i * 1.6, x + 1.15, FLOOR + 0.95 + i * 0.95), at(58.6 + i * 1.6, x, FLOOR + 0.95 + i * 0.95)], [u0, v0, u1, v0, u1, v1, u0, v1], [0.9, 0.9, 0.95]);
      for (const e of [x - 0.12, x + 1.27]) {
        quad('flat', 57, [at(56.5, e, FLOOR), at(65, e, FLOOR + 4.8), at(65, e, FLOOR + 5.8), at(56.5, e, FLOOR + 1)], null, rgb('#8fb4cf'));
        tube('flat', [[56.3, e, FLOOR + 0.95], [65, e, FLOOR + 5.85]], 0.06, '#2f6aa8', 5);
      }
    }
  }
  // 左のホーム
  deck(START, 84, -7.3, -14.5, 0.6);
  deck(84, 215, -7.3, -14.5, 0.98);
  ribbon('flat', START, 84, [-7.9, 4.3], [-14.5, 4.3], rgb('#6e7473'));
  ribbon('concrete', START, 84, [17, GROUND], [17, 5.9], [0.3, 0.32, 0.33], { ul: 9 });
  ribbon('flat', START, 84, [-14.5, FLOOR], [-14.5, 4.3], mul(rgb('#b9b9b0'), 0.5));
  for (let s = -20; s < 80; s += 5.5) lamp(s, -8.8, 3.9);
  for (let s = 6; s < 84; s += 9) box('flat', s, s + 0.4, -10.3, -9.9, FLOOR, 4.3, '#8d8f88', { skip: 'tuB' });
  [[18, 21], [38, 42], [66, 70]].forEach(([a, b]) => { box('flat', a, b, -12.6, -10.6, FLOOR, FLOOR + 2.3, '#aab2ae', { skip: 'uB' }); box('flat', a - 0.02, a, -12.4, -10.8, FLOOR + 0.7, FLOOR + 2, '#dfe9e4', { skip: 'lrtuB' }); });
  people([[24, -8.9, 0], [27, -9.4, 4], [45, -9, 3], [48, -10, 6], [57, -9.2, 1], [74, -9.6, 5]], 0.7);
  people([[104, -9.2, 2], [126, -8.9, 0], [131, -9.6, 4], [150, -9.4, 6], [163, -9.8, 3]], 0.95);
  // 屋根のないホーム。奥の柵と、背の低い照明
  for (let q = 86; q < 215; q += 2.5) box('fine', q, q + 0.08, -14.45, -14.37, FLOOR, FLOOR + 1.2, '#c9ced0', { skip: 'uB' });
  for (const y of [0.6, 1.2]) box('flat', 86, 215, -14.45, -14.4, FLOOR + y - 0.06, FLOOR + y, '#d6dadb', { skip: 'uB' });
  for (let q = 100; q < 212; q += 16) { tube('flat', [[q, -13.4, FLOOR], [q, -13.4, 4.6], [q, -12.6, 4.8]], 0.07, '#aab1b5', 5); box('flat', q - 0.1, q + 0.5, -12.7, -12.1, 4.72, 4.86, '#eef0ea'); }
  // 左の線路に止まっている保守の車両
  for (const [q, len] of [[132, 7], [142, 5.5]]) {
    box('flat', q, q + len, -6.75, -4.45, 0.55, 1.15, '#2a333a', { skip: 'u' });
    box('flat', q + 0.3, q + len * 0.45, -6.65, -4.55, 1.15, 2.9, '#2f9fb3');
    box('flat', q + 0.24, q + 0.3, -6.5, -4.7, 1.95, 2.65, '#1f2b36', { skip: 'uB' });
    box('flat', q + len * 0.45, q + len - 0.3, -6.5, -4.7, 1.15, 1.8, '#3a8fc0');
    box('flat', q + 0.2, q + 0.26, -6.65, -4.55, 1.2, 1.45, '#f2c21a', { skip: 'uB' });
    tube('flat', [[q + len * 0.6, -5.6, 1.8], [q + len * 0.75, -5.6, 3], [q + len - 0.3, -5.6, 2.3]], 0.14, '#f08a2c', 6);
    for (const x of [-6.2, -5.0]) for (const d of [1, len - 1]) disc('flat', q + d, x, 0.33, 0.33, rgb('#15171a'), 10);
  }

  // ---- 新宿を出たところ ----
  // 工事の資材
  box('flat', 172, 176, -5, -3.4, GROUND, 0.9, '#2f8fb8'); box('flat', 177, 179, -4.8, -3.6, GROUND, 1.5, '#3a9cc0');
  [[146, -4.4], [151, -3.9], [158, -4.4], [164, -3.7], [169, -4.2]].forEach(([s, x], i) => { box('flat', s, s + 2.6, x - 0.6, x + 0.5, GROUND, 0.15 + rand(i) * 0.4, ['#dfe0da', '#c9ccc8', '#e8e6dc'][i % 3]); });
  [147, 153, 160, 168].forEach((s) => box('flat', s, s + 0.12, -2.9, -2.78, GROUND, 0.85, '#efb51e', { skip: 'uB' }));
  for (let i = 0; i < 4; i++) tube('fine', [[134, 3.6 + i * 0.35, 0.05], [148, 6.4 + i * 0.35, 0.05]], 0.09, '#8d8f8c', 5);  // 線路ぎわの管
  tube('fine', [[125, -2.6, -0.1], [140, -2.3, -0.1], [158, -2.7, -0.1]], 0.07, '#d9dad4', 5);
  weeds(150, 180, 3.6, 7, 34, 1.15); weeds(180, 245, 6, 9.5, 70, 1.1); weeds(150, 240, 14.5, 24, 90, 1.5); weeds(140, 200, -4.8, -2.8, 26, 0.8); weeds(180, 290, -14, -8, 60, 1.2);
  // 線路をまたぐ道路の橋。左へ下る
  {
    const deckY = (x) => 7.2 + clamp((x + 14) / 60, -0.6, 0.5) * 3;
    const s = (x) => 212 + x * 0.5;
    for (let x = -80; x < 80; x += 8) {
      const [a, b] = [x, x + 8];
      const face = (ds, y0, y1, c, layer = 'flat') => quad(layer, 212, [at(s(a) + ds, a, deckY(a) + y0), at(s(b) + ds, b, deckY(b) + y0), at(s(b) + ds, b, deckY(b) + y1), at(s(a) + ds, a, deckY(a) + y1)], [a / 8, 0, b / 8, 0, b / 8, 0.6, a / 8, 0.6], rgb(c));
      face(0, 0, 1.3, '#7e8790'); face(-0.25, 1.3, 2.3, '#c3c8ca', 'concrete'); face(9, 0, 2.3, '#8b9298');
      quad('flat', 212, [at(s(a), a, deckY(a)), at(s(b), b, deckY(b)), at(s(b) + 9, b, deckY(b)), at(s(a) + 9, a, deckY(a))], null, rgb('#4f575e'));
    }
    for (const x of [-19, 8.2, 20.5]) box('concrete', s(x) + 3, s(x) + 5, x - 0.7, x + 0.7, GROUND, deckY(x), '#b7b9b6', { u: 4, v: 6, skip: 'tuB' });
  }

  // ---- 左の高架の建物（300m） ----
  for (let i = 0; i < 10; i++) {
    const s = 303 + i * 5.2;
    column(s, -8.9, 0.95, 7, '#dfddd4');
    column(s, -16, 0.95, 7, '#b9b8b2');
    if (i < 9) box('flat', s, s + 0.7, -22, -8, 6.3, 7, '#8f9698', { skip: 'tB' });
    box('fine', s + 0.2, s + 0.35, -7.7, -7.55, GROUND, 1.1, '#e9b41c', { skip: 'uB' });
  }
  for (let y = 0.6; y < 6.8; y += 0.62) box('fine', 303.2, 303.3, -8.3, -7.3, y, y + 0.09, '#8a979f', { skip: 'uB' }); // 手前の柱のはしご
  for (const x of [-8.3, -7.35]) box('fine', 303.2, 303.3, x, x + 0.09, GROUND, 7, '#8a979f', { skip: 'uB' });
  box('flat', 300, 356, -23, -7.2, 7, 7.8, '#a4acb0', { skip: '' });
  box('office', 301, 353, -23, -9, 7.8, 13.6, '#dfe6ea', { u: 11, v: 12, topColor: '#8e979b' });
  box('flat', 300.6, 353.4, -23.3, -8.7, 13.6, 14.1, '#c3cacd');
  for (let s = 300; s < 356; s += 2) box('fine', s, s + 0.07, -7.32, -7.25, 7.8, 9, '#6f8391', { skip: 'uB' });
  for (const y of [8.2, 8.6, 9]) box('fine', 300, 356, -7.31, -7.25, y - 0.05, y, '#7f93a1', { skip: 'uB' });
  ribbon('flat', 296, 352, [-8.2, GROUND + 0.05], [-5.2, GROUND + 0.05], rgb('#c1beb4'));
  box('flat', 318, 321, -7.2, -5.6, GROUND, -0.1, '#a9603a', { skip: 'uB' });
  weeds(355, 400, -7, -5.8, 16, 0.9); weeds(330, 392, -2.7, -2, 14, 0.6); weeds(360, 440, -19, -13, 60, 1.3);

  // ---- 右のよう壁と、その上の高いビル ----
  const cliff = curve([[235, 26], [300, 24], [470, 20.5], [560, 22]]);
  ribbon('concrete', 236, 560, (s) => [cliff(s), GROUND], (s) => [cliff(s) + 0.4, 5.4], rgb('#c3beb2'), { ul: 9 });
  ribbon('flat', 236, 560, (s) => [cliff(s) - 0.25, 5.4], (s) => [cliff(s) + 0.6, 5.55], rgb('#dcdad2'));
  ribbon('flat', 236, 560, (s) => [cliff(s) - 0.25, 5.05], (s) => [cliff(s) - 0.25, 5.4], rgb('#aeaaa0'));
  ribbon('flat', 236, 560, (s) => [cliff(s) + 0.5, 5.5], (s) => [cliff(s) + 60, 5.5], rgb('#a8a79f'), { step: 15 });
  for (let s = 238; s < 556; s += 3) box('fine', s, s + 0.08, cliff(s), cliff(s) + 0.08, 5.5, 6.7, '#cdd3d3', { skip: 'uB' });
  for (const y of [6.1, 6.7]) ribbon('fine', 236, 560, (s) => [cliff(s), y], (s) => [cliff(s), y - 0.07], rgb('#cdd3d3'));
  for (let s = 244; s < 556; s += 13) box('concrete', s, s + 0.9, cliff(s) - 0.6, cliff(s) + 0.4, GROUND, 5.1, '#b5b0a4', { u: 5, v: 6, skip: 'uB', step: 1 });
  weeds(250, 540, (s) => cliff(s) - 2.6, (s) => cliff(s) - 0.8, 120, 1);

  // 新宿の出口のまわり
  building(196, -26, 30, 26, 24, 'office', '#f1f3f3'); building(238, -30, 26, 22, 15, 'balcony', '#ffffff'); building(176, 30, 40, 30, 17, 'office', '#eef1f3');
  building(168, -21, 20, 14, 11, 'concrete', '#eeeeea'); building(262, -34, 30, 24, 30, 'office', '#dfe7ee');
  building(330, 46, 34, 22, 38, 'glass', '#cfdbe6', { y: 5.5 });
  // 300m の右の、青いガラスのビル
  building(352, 29, 30, 24, 46, 'balcony', '#a9c3dc', { y: 5.5 }); building(388, 27, 24, 20, 43, 'glass', '#9fc0e2', { y: 5.5 }); building(416, 28, 30, 22, 27, 'glass', '#d2e2ef', { y: 5.5 });
  building(455, 27, 26, 20, 34, 'office', '#dbe5ec', { y: 5.5 }); building(488, 30, 24, 20, 30, 'glass', '#b9d3e8', { y: 5.5 }); building(524, 34, 30, 22, 22, 'office', '#eef0ee', { y: 5.5 });
  // 420〜500m の左。白い大きな建物の列
  building(470, -28, 9, 9, 5, 'concrete', '#f4f4f0', { roof: false }); building(432, -46, 30, 24, 34, 'glass', '#b7cbdc'); building(476, -50, 26, 20, 27, 'balcony', '#c9b9a9');
  building(586, -27, 25, 24, 28, 'panel', '#f3f8fc'); building(616, -22, 26, 18, 15, 'panel', '#fbfdff');
  for (let k = 0; k < 28; k++) box('flat', 589.5 + (k % 4) * 5.6, 590.3 + (k % 4) * 5.6, -27, -26.75, 4 + Math.floor(k / 4) * 3.2, 5.6 + Math.floor(k / 4) * 3.2, '#8496a5', { skip: 'ltufB' });
  box('fine', 616.5, 616.8, -21.9, -21.6, GROUND, 14, '#d5dade', { skip: 'uB' });
  // 白い建物の外階段と窓の列
  const HOUSE = [648, 702];
  building(HOUSE[0], -19.5, 54, 16, 15.5, 'office', '#fffdf4');
  for (let f = 0; f < 5; f++) {
    const y = -1.5 + f * 3.1;
    box('flat', 643.6, 648, -23, -19.3, y + 2.9, y + 3.1, '#cfd1cb');
    box('fine', 643.6, 648, -19.42, -19.36, y + 3.1, y + 4.1, '#d9dcd6', { skip: 'u' });
    box('fine', 643.6, 643.66, -23, -19.3, y + 3.1, y + 4.1, '#e4e6e0', { skip: 'u' });
    const [a, b] = f % 2 ? [-22.8, -19.6] : [-19.6, -22.8];
    quad('flat', 645, [at(643.9, a, y), at(645.4, a, y), at(645.4, b, y + 3), at(643.9, b, y + 3)], null, rgb('#a7aaa6'));
  }
  for (const x of [-23, -19.4]) box('flat', 643.6, 643.8, x, x + 0.18, -1.7, 15, '#dfe1dc', { skip: 'uB' });
  for (let i = 0; i < 34; i++) plant(650 + rand(i) * 22, -19.1, -1.6 + rand(i + 0.4) * 5.5, 3.4, 3.6, 1, 0.82 + rand(i + 0.2) * 0.2); // つた
  building(716, -25, 20, 14, 8, 'office', '#e9ebe8'); building(741, -21, 14, 12, 7, 'concrete', '#f1efe8'); building(760, -29, 16, 20, 25, 'glass', '#7fa3c9'); building(784, -19, 16, 13, 9, 'balcony', '#f3f2ee');
  building(805, -34, 36, 18, 30, 'balcony', '#fbfaf6'); building(852, -26, 30, 20, 23, 'office', '#d8c6b4'); building(890, -40, 40, 20, 36, 'glass', '#b5cfe3'); building(935, -24, 40, 22, 24, 'balcony', '#f4f4f2'); building(985, -30, 44, 22, 30, 'office', '#e3e9ec');
  building(575, 38, 36, 24, 22, 'office', '#e8ecee'); building(625, 34, 34, 22, 26, 'glass', '#9fc3d8'); building(690, 36, 30, 20, 18, 'balcony', '#f0eee8'); building(730, 34, 34, 22, 11, 'office', '#cdbba9'); building(800, 24, 40, 24, 20, 'office', '#b79f8c'); building(860, 26, 46, 24, 28, 'glass', '#a8c9dc'); building(930, 24, 50, 26, 24, 'balcony', '#efeeea'); building(1000, 20, 50, 26, 34, 'office', '#dce6ec');
  for (let i = 0; i < 34; i++) { // 奥の街並み
    const side = i % 2 ? 1 : -1;
    const s = 250 + i * 25;
    building(s, side * (66 + rand(i) * 50), 16 + rand(i + 0.1) * 14, 18, 18 + rand(i + 0.3) * 38, ['glass', 'office', 'balcony'][i % 3], ['#b9cbdc', '#e2e6e8', '#d4d9dc', '#c9bfb4'][Math.floor(rand(i + 0.5) * 4)], { roof: false });
  }
  for (let i = 0; i < 9; i++) building(1070 + (i % 3) * 14, -70 + i * 17, 12, 13, 18 + rand(i + 9) * 30, ['office', 'glass', 'balcony'][i % 3], '#d5e0e8', { roof: false });

  // ---- 420m から先の、緑の柵と低い線路 ----
  const fence = (s0, s1, x, y, color, h = 1.15) => {
    const c = rgb(color);
    for (let s = s0; s < s1; s += 2) box('fine', s, s + 0.08, val(x, s) - 0.04, val(x, s) + 0.04, val(y, s), val(y, s) + h, color, { skip: 'uB' });
    for (const k of [0.2, 0.6, 1]) ribbon('flat', s0, s1, (s) => [val(x, s), val(y, s) + h * k], (s) => [val(x, s) + 0.02, val(y, s) + h * k - 0.09], mul(c, k === 1 ? 1.1 : 0.9));
  };
  fence(462, 940, -3.05, GROUND, '#3f9a68');
  ribbon('concrete', 440, UNDER, (s) => [-3.15, GROUND + 0.05], (s) => [-3.3, bank(s)], rgb('#a7a698'), { ul: 6 });
  fence(395, 560, -13.6, bank, '#d8bf3a', 1);
  fence(560, 640, -13.6, bank, '#3f9a68');
  weeds(440, 560, -20, -14, 110, 1.4, -1.8); weeds(465, 585, -5.2, -3.7, 34, 0.7, -1.75); weeds(585, 800, -4.7, -2.75, 210, 1.5, -0.7); weeds(700, 770, -3.4, -2.4, 46, 1, GROUND);
  weeds(420, 470, -3.6, -2.4, 26, 0.55); weeds(470, 560, 5.7, 7.6, 40, 0.8); weeds(560, 800, 5.8, 7.6, 150, 0.95); weeds(700, 780, 1.7, 2.3, 14, 0.6); weeds(560, 645, -18.6, -14.5, 50, 1.8, -1.8);
  [[505, -21], [514, -19], [523, -22], [536, -20], [548, -21], [640, -17], [706, -16.5], [714, -17.5], [742, -15.8], [764, -16], [790, -14], [820, -15], [402, -24], [412, -22], [424, -25]].forEach(([s, x], i) => tree(s, x, -1.8, 5 + rand(i) * 3));

  // ---- 右。代々木のホームの上屋と、線路ぎわの長い板壁 ----
  // 板壁の手前にある、緑がかった囲い
  box('panel', 548, 572, 7.4, 9.6, 1.0, 4.7, '#8d957f', { u: 4, v: 3.7 });
  box('flat', 547.6, 572, 7.1, 9.9, 4.7, 4.95, '#5d635e');
  box('concrete', 548, 572, 7.5, 9.5, GROUND, 1, '#b3afa4', { u: 6, v: 5 });
  const SHED = [572, 812];
  box('concrete', SHED[0], SHED[1], 8.1, 8.6, GROUND, 0.9, '#aba79b', { u: 6, v: 5, step: 5, skip: 'rB' });
  ribbon('panel', SHED[0], 660, [8.35, 0.9], [8.35, 5.7], rgb('#cdbfa8'), { ul: 5 });
  ribbon('panel', 660, 766, [8.35, 0.9], [8.35, 5.7], rgb('#dccfb8'), { ul: 20 });
  ribbon('panel', 766, SHED[1], [8.35, 0.9], [8.35, 5.7], rgb('#c3baa6'), { ul: 5 });
  quad('flat', SHED[0], [at(SHED[0], 8.35, 0.9), at(SHED[0], 18, 0.9), at(SHED[0], 18, 7.4), at(SHED[0], 8.35, 5.7)], null, rgb('#b5a88f'));
  ribbon('flat', SHED[0], SHED[1], [7.95, 5.55], [7.95, 5.85], rgb('#e9e8e2'));   // 白い軒
  ribbon('flat', SHED[0], SHED[1], [7.95, 5.55], [8.35, 5.5], rgb('#6f6a5f'));
  ribbon('flat', SHED[0], SHED[1], [7.95, 5.85], [18, 7.6], rgb('#d9dad6'));
  for (let s = SHED[0]; s < 662; s += 4) box('fine', s, s + 0.14, 8.2, 8.35, 0.9, 5.5, '#8a7a62', { skip: 'uB' });
  for (let s = SHED[0]; s < SHED[1]; s += 10) ribbon('fine', s, s + 0.18, [7.94, 5.87], [18, 7.63], rgb('#aeb1ae'));
  // 500m の右に見えるホーム
  deck(520, 572, 13.8, 19.5, 0.95);
  for (let s = 521; s < 572; s += 6) box('flat', s, s + 0.25, 15.8, 16.05, FLOOR, 4.6, '#7e8b8a', { skip: 'tuB' });
  ribbon('flat', 516, 574, [13.5, 4.9], [16.6, 4.4], rgb('#5e6b6d')); ribbon('flat', 516, 574, [16.6, 4.4], [19.8, 4.9], rgb('#6f7c7e'));
  box('flat', 516, 574, 13.3, 13.5, 4.65, 5.1, '#9aa7a6', { skip: 'u' });
  box('office', 522, 572, 18.9, 19.3, FLOOR, 4.6, '#f3efe0', { u: 9, v: 14, skip: 'tuB' });
  // ---- 架線の柱と梁 ----
  const STEEL = '#93a5b1';
  const hanger = (s, x, y) => { // 架線を吊る腕
    tube('fine', [[s, x - 0.9, y - 0.1], [s, x, y - 0.75]], 0.03, '#6e777d', 4);
    tube('fine', [[s, x, y], [s, x, 5.2]], 0.03, '#6e777d', 4);
    box('fine', s, s + 0.14, x - 0.07, x + 0.07, y - 0.35, y - 0.08, '#e8e6de', { skip: 'uB' });
  };
  /** 三角に組んだ梁の門 */
  const truss = (s, x0, x1, tracks, color = STEEL, top = 7.4) => {
    for (const x of [x0, x1]) box('flat', s, s + 0.3, x - 0.09, x + 0.09, val(bank, s), top + 1.1, color, { skip: 'uB' });
    for (const y of [top - 0.7, top]) for (const d of [0, 0.5]) box('flat', s + d, s + d + 0.08, x0, x1, y, y + 0.05, color, { skip: 'B', step: 1 });
    const c = mul(rgb(color), 0.8);
    for (let x = x0, k = 0; x < x1 - 0.1; x += 0.9, k++) {
      const [a, b] = k % 2 ? [top, top - 0.7] : [top - 0.7, top];
      quad('fine', s, [at(s, x, a), at(s, x + 0.04, a), at(s, x + 0.94, b), at(s, x + 0.9, b)], null, c);
    }
    tracks.forEach((x) => hanger(s, x, top - 0.7));
  };
  /** 角の丸い鋼管の門。both なら右の角も丸い */
  const hoop = (s, x0, x1, both, h = 7, foot = GROUND) => {
    const arc = (x, d) => [0, 1, 2, 3, 4].map((k) => { const a = k / 4 * Math.PI / 2; return [s, x + d * 1.5 * (1 - Math.cos(a)), h - 1.5 + 1.5 * Math.sin(a)]; });
    const left = [[s, x0, foot], ...arc(x0, 1)];
    const right = both ? [...arc(x1, -1).reverse(), [s, x1, GROUND]] : [[s, x1, h]];
    tube('flat', [...left, ...right], 0.08, '#8c9aa3', 8);
    if (!both) tube('flat', [[s, x1, GROUND], [s, x1, h + 2]], 0.1, '#8c9aa3', 8);
    for (const x of [0, rx(s)]) hanger(s, x, h - 0.05);
    for (const y of [1.6, 1.9]) box('fine', s - 0.16, s + 0.16, x0 - 0.16, x0 + 0.16, foot + y, foot + y + 0.05, '#d6dadb', { skip: 'uB' });
  };
  const concretePole = (s, x, h, foot = GROUND) => {
    tube('flat', [[s, x, foot], [s, x, h]], 0.17, '#a5a49e', 8);
    for (const y of [h - 0.4, h - 1.3]) { box('fine', s, s + 0.1, x - 0.9, x + 0.9, y, y + 0.1, '#7d868b', { skip: 'uB' }); for (const d of [-0.8, 0.8]) box('fine', s, s + 0.12, x + d - 0.06, x + d + 0.06, y + 0.1, y + 0.32, '#efeee8', { skip: 'uB' }); }
  };
  [[172, -6.8, 21], [200, -6.8, 21], [238, -8, 21.5], [274, -8, 21.5]].forEach(([s, a, b]) => truss(s, a, b, [0, rightX(s), outer(s)]));
  [[314, -7.0, 18.5], [340, -7.2, 18.5], [368, -12, 18], [396, -12, 18], [424, -13, 18]].forEach(([s, a, b]) => truss(s, a, b, [0, 3.8, leftX(s), outer(s), 14.6], s === 314 ? '#6fa0c2' : STEEL));
  [452, 480, 504].forEach((s) => { truss(s, -13, -3.4, [leftX(s), -9.5], '#a3afb5', 5.6); hoop(s, -2.75, 6.6, false, 7.2); truss(s + 3, 7.6, 17, [outer(s)], '#a3afb5', 6.6); });
  const HOOPS = [529, 558, 588, 619, 640, 661, 684, 711, 722, 738, 756, 776, 798, 822, 848, 876, 904, 934, 964];
  HOOPS.forEach((s, i) => hoop(s, -2.75, s > 840 ? rx4(s) + 2.6 : 6.7, s > 700, 7 + (i % 2) * 0.15));
  HOOPS.filter((s) => s < 790).forEach((s) => truss(s + 5, -13, -4.4, [leftX(s), leftY(s)], '#a9b4b8', 4.4));
  [[437, -3.0, 9.5], [523, 7.6, 9], [545, 7.4, 8.4], [633, -4.3, 8.6], [668, -4.6, 9], [718, -4.1, 10.5], [746, 7.2, 8.4], [590, 7.4, 8.4], [205, -4.2, 9], [186, 9.6, 9.5], [255, 9, 9], [410, 7.6, 9.6], [470, 9, 9]].forEach(([s, x, h]) => concretePole(s, x, h, s > 400 && x < -4 ? -1.7 : GROUND));
  weeds(845, 945, -13, -4, 110, 1.2, GROUND - 0.6); weeds(815, 960, (q) => rx4(q) + 1.8, (q) => rx4(q) + 4, 90, 1);
  // 変圧器の載った細い塔（700m の左）
  for (const x of [-9.4, -8.6]) box('flat', 742, 742.12, x, x + 0.12, -1.7, 7.4, '#b3a58c', { skip: 'uB' });
  for (let y = -1; y < 7.2; y += 0.8) box('fine', 742, 742.1, -9.4, -8.5, y, y + 0.08, '#b3a58c', { skip: 'uB' });
  // 架線。吊るす線のたるみと、縦の細い線
  const spans = [[0, START, END], [rx, 240, END], [rx3, 814, END, climb], [rx4, 814, END, climb], [outer, 170, 540], [leftX, 350, UNDER, drop], [leftY, 480, UNDER, drop], [rightX, 112, 240]];
  spans.forEach(([x, s0, s1, y = () => 0]) => {
    for (let s = s0; s < s1; s += 30) {
      const n = 6;
      const p = (k, h) => { const q = Math.min(s1, s + k * 30 / n); return [q, val(x, q), h + y(q)]; };
      for (let k = 0; k < n && s + k * 5 < s1; k++) {
        const sag = (j) => 5.35 + 0.75 * Math.pow(Math.abs(j / n * 2 - 1), 2);
        const roof = s < 84;
        wire(p(k, 5.1), p(k + 1, 5.1), 0.24);
        if (!roof) wire(p(k, sag(k)), p(k + 1, sag(k + 1)), 0.27);
      }
    }
  });
  [[-3, 8.6, 230, 860], [-3.8, 8.6, 230, 860], [7, 8.9, 230, 860], [8.1, 8.9, 230, 860], [7.4, 8, 230, 860], [16.5, 8.2, 230, 530]].forEach(([x, y, s0, s1]) => {
    for (let s = s0; s < s1; s += 10) { const d = (q) => y - 0.5 * Math.sin((q - s0) / 30 * Math.PI) ** 2; wire([s, x, d(s)], [s + 10, x, d(s + 10)], 0.34); }
  });

  // ---- 信号・標識・距離標 ----
  signal(62, -2.15, 3.75, 'green', GROUND);
  card('stripe', 61.95, -2.15, 1.2, 0.34, 0.9, 0.8);
  signal(554, -2.7, 4.3, 'green', GROUND, -0.35);
  signal(842, -2.7, 4.3, 'green', GROUND, -0.35);
  signal(462, 7.1, 3.6, 'red');
  signal(258, 7.4, 3.4, 'red');
  signal(655, -8.5, 2.2, 'red', -1.7);
  signal(395, -7.4, 3, 'red', GROUND);
  // 線路の間の低い標識（600m）
  tube('fine', [[634, 1.9, GROUND], [634, 1.9, 0.95]], 0.035, '#6c7276', 5); disc('flat', 633.95, 1.9, 1.1, 0.17, rgb('#23272b'), 12); disc('flat', 633.93, 1.9, 1.1, 0.07, rgb('#e6e6de'), 8);

  LINE.limits.slice(1).filter(([from]) => from < END).forEach(limit);
  for (const d of [102, 101, 100, 99, 98, 97, 96, 95, 90, 85, 80, 75, 70]) { // 新宿を 10.3km とした距離標
    const s = (103 - d) * 100;
    const big = d % 10 === 0;
    const [w, y, h] = big ? [0.42, 0.75, 0.66] : [0.26, 0.28, 0.58];
    const k = dim(s);
    box('flat', s, s + 0.12, -2.1 - w * 0.5, -2.1 + w * 0.5, GROUND, y + h + 0.03, mul(rgb('#f0efe8'), k), { skip: 'uB' });
    card(`km${d}`, s - 0.015, -2.1, y, w, h, k);
  }
  // 線路ぎわの箱・渡り板・ケーブルの溝
  for (let s = 180; s < FAR_FROM; s += 37) box('fine', s, s + 0.7, 1.7, 2.1, GROUND, 0.05, '#c9c8c0', { skip: 'uB' });
  for (let s = 340; s < 860; s += 24) for (const x of [-0.25, 3.55]) box('fine', s, s + 0.5, x, x + 0.5, -0.2, -0.08, '#d6c9ae', { skip: 'uB' });
  ribbon('concrete', 400, 860, [-2.72, GROUND + 0.07], [-2.35, GROUND + 0.07], rgb('#c4bfb1'), { ul: 3 });
  [[296, 1], [326, -4], [168, 1], [205, -6.8], [246, 5], [300, 9.5]].forEach(([s, x]) => { box('fine', s, s + 0.9, x + 0.3, x + 0.9, GROUND, 0.15, '#8d8f8b'); tube('fine', [[s + 0.4, x - 0.5, -0.1], [s + 0.4, x + 0.4, -0.1]], 0.04, '#55585a', 4); }); // 転てつ機
  tube('fine', [[286, 2.2, -0.15], [300, 1.9, -0.15], [312, 2.4, -0.15]], 0.06, '#33302c', 5);
  box('fine', 303, 309, 1.75, 1.95, GROUND, -0.12, '#b06a3a', { skip: 'uB' });

  // ---- 960m から四ツ谷まで ----
  // 線路の脇。[から m, まで m, 種類, 色, 高さ m]（平面の眺めと同じ、前面展望の書き出し）
  const LEFT = [
    [906, 966, 'grove', '#5d7d38', 2], [960, 1080, 'build', '#c8ced1', 20], [1080, 1230, 'grove', '#5d7d38', 7], [1230, 1370, 'build', '#d9dcda', 12], [1436, 1590, 'build', '#d2d8dc', 11],
    [1590, 1780, 'grove', '#587a35', 11], [1780, 1930, 'grove', '#5d7d38', 2.5], [1925, 1975, 'build', '#d8b9a8', 16], [1975, 2100, 'grove', '#5d7d38', 7],
    [2060, 2306, 'ivy', '#b9b5a9', 7], [2504, 2650, 'grove', '#6b8a3c', 5, 2], [2640, 2870, 'grove', '#587a35', 8],
    [2870, 2925, 'build', '#e3e8ea', 9], [2925, 3036, 'grove', '#587a35', 9],
    [3452, 3560, 'grove', '#5d7d38', 7], [3560, 4100, 'grove', '#587a35', 10],
  ];
  const RIGHT = [
    [1090, 1170, 'build', '#c4bfb4', 9], [...HIGHWAY, 'express'],
    [2860, 3036, 'grove', '#5d7d38', 4], [2972, 3040, 'wall', '#8f8a80', 6], ...(BACK ? [] : [[3452, 4100, 'grove', '#5d7d38', 7]]),
  ];
  const [TUNNEL_IN, TUNNEL_OUT] = LINE.tunnel;
  const open = (q) => q < TUNNEL_IN - 4 || q >= TUNNEL_OUT + 4;
  // 線路の上の覆い。[から m, まで m, 天井の高さ m]。信濃町の駅、四ツ谷の手前、丸ノ内線、四谷見附橋
  const COVERS = [[2292, 2508, 6.5], [3434, 3458, 6.5], [3494, 3506, 6.7], [3546, 3568, 6.7]];
  const covered = (q) => COVERS.some(([a, b]) => q > a - 3 && q < b + 3);
  const LOOKS = ['office', 'balcony', 'board', 'glass'];
  const lineside = (list, side) => list.forEach(([a, b, kind, color, h, flower = 0], n) => {
    const s1 = Math.min(b, END);
    if (a >= s1) return;
    const edge = (q) => (side < 0 ? -5.8 : rx4(q) + 4.6);
    if (kind === 'wall' || kind === 'behind') {
      const top = (q) => (kind === 'wall' ? 0.3 + (h - 0.3) * smooth(q, a, a + h * 6) : 3); // 低い所から、だんだん高くなる
      ribbon('concrete', a, s1, (q) => [edge(q), GROUND], (q) => [edge(q), top(q)], rgb(kind === 'wall' ? color : '#8d8b84'), { ul: 9, step: 8 });
      ribbon('flat', a, s1, (q) => [edge(q), top(q)], (q) => [edge(q) + side * 0.6, top(q) + 0.05], rgb('#b4b1a7'), { step: 8 });
      weeds(a, s1, (q) => edge(q) - side * 2.2, (q) => edge(q) - side * 0.5, Math.floor((s1 - a) / 9), 0.8);
    }
    if (kind === 'grove') { // 線路ぎわの草と、茂った木の斜面。flower は黄色い花の割合
      const far = (q) => (side < 0 ? -3.4 : rx4(q) + (q > TUNNEL_OUT ? 3.4 : 2.8));
      const shade = (k) => mul(rgb(color), k);
      const end = (q) => clamp(Math.min(q - a, s1 - q) / 16, 0, 1); // 両端は地面へなだらかに下ろす
      ribbon('ballast', a + 0.37, s1, (q) => [far(q), GROUND + 0.04], (q) => [far(q) + side * 3, mix(GROUND, 0.5, end(q))], shade(1.5), { ul: 2.6, step: 10 }); // 砂利の絵を緑にして草地に見せる。始まりは切りのよい位置を避ける
      ribbon('ballast', a + 0.37, s1, (q) => [far(q) + side * 3, mix(GROUND, 0.5, end(q))], (q) => [far(q) + side * (3 + 6 * Math.max(0.1, end(q))), mix(GROUND, h * 0.42, end(q))], shade(1.2), { uw: 2, ul: 2.6, step: 10 });
      weeds(a, s1, (q) => far(q) + side * 0.2, (q) => far(q) + side * 2.6, Math.floor((s1 - a) / 1.8), 0.9);
      weeds(a, s1, (q) => far(q) - side * 0.5, (q) => far(q) + side * 0.3, Math.floor((s1 - a) / 3), 0.5); // 境目をぼかす
      for (let q = a + 2, i = 0; q < s1 - 1; q += 4.2, i++) {
        const r = rand(q);
        plant(q, far(q) + side * (3.4 + r * 1.4), 0.1, 4.4, 2.6 + r * 1.6, i % 5 < flower ? 2 : 1, 0.9 + r * 0.15);
        if (i % 2) plant(q, far(q) + side * (6.4 + r * 3), h * 0.12, h * 0.95, h * (0.8 + r * 0.35), 3, 0.78 + r * 0.24);
      }
      if (side < 0 || a < TUNNEL_IN) for (let q = a, i = 0; q < s1; q += 24, i++) tree(q + rand(q) * 9, far(q) + side * (12 + rand(i) * 4), h * 0.3, h * 0.9);
    }
    if (kind === 'ivy') { // 高いよう壁。斜面の中から現れてだんだん高くなり、上から木とつたが垂れる
      const top = (q) => h * (0.08 + 0.92 * smooth(q, a, a + 44));
      for (const [x0, x1] of [[-3.3, -4.2], [-4.2, -6.55]]) ribbon('ballast', a + 0.37, s1, [x0, GROUND + 0.07], [x1, GROUND + 0.07], mul(rgb('#6b8145'), 1.35), { ul: 2.6, step: 10 }); // 足もとの草
      ribbon('concrete', a, s1, (q) => [edge(q), GROUND], (q) => [edge(q) - 0.7, top(q)], rgb(color), { ul: 9, step: 8 });
      ribbon('concrete', a, s1, (q) => [edge(q) - 0.7, top(q)], (q) => [edge(q) - 1.1, top(q) + 0.12], rgb('#d0cdc2'), { ul: 9, step: 8 });
      ribbon('flat', a + 30, s1, (q) => [edge(q) + 0.16, 1.42], (q) => [edge(q), 1.42], rgb('#bfc0b9'), { step: 8 }); // ケーブルの樋
      ribbon('flat', a + 30, s1, (q) => [edge(q) + 0.16, 1.2], (q) => [edge(q) + 0.16, 1.42], rgb('#a9aba4'), { step: 8 });
      weeds(a, s1, (q) => edge(q) + 1.1, (q) => edge(q) + 2.4, Math.floor((s1 - a) / 2), 0.9);
      for (let q = a, i = 0; q < s1; q += 3.2, i++) {
        const r = rand(q);
        const y = top(q);
        plant(q, edge(q) - 0.5, y - 1.4 - r * 1.6 * y / h, 4, 3.4 + r, 1, 0.8 + r * 0.2);
        if (i % 6 < 2) plant(q, edge(q) - 0.2, y * 0.35, 3.4, y * 0.62, 1, 0.76 + r * 0.2); // 壁をはう、つた
        if (i % 2) plant(q, edge(q) - 3 - r * 2, y - 0.6, 6.5, 6 + r * 3, 3, 0.8 + r * 0.2);
      }
    }
    if (kind === 'express') { // 線路の右を並んで走る首都高。擁壁の上に道路と防音壁。車は traffic が走らせる
      const prev = flat;
      flat = 0;
      const wide = { step: 8 };
      const far = (d, y) => (q) => [road(q) + d, y];
      ribbon('concrete', a, s1, far(0, GROUND - 8), far(0, 2.1), rgb('#aaa79e'), { ul: 6, step: 8 });
      ribbon('flat', a, s1, far(-0.35, 2.1), far(-0.35, 2.75), rgb('#cfcec7'), wide); // 縁の張り出し
      ribbon('flat', a, s1, far(-0.35, 2.1), far(0, 2.1), rgb('#7d7c76'), wide);
      ribbon('panel', a, s1, far(-0.1, 2.75), far(-0.1, 4.3), rgb('#b9c1c4'), { ul: 4, step: 8 });
      ribbon('flat', a, s1, far(-0.1, 4.3), far(0.1, 4.42), rgb('#e8ebec'), wide);
      ribbon('flat', a, s1, far(0, 2.6), far(11, 2.6), rgb('#55575b'), wide);
      for (const d of [0.7, 10.2]) ribbon('flat', a, s1, far(d, 2.63), far(d + 0.16, 2.63), rgb('#dfe0dc'), wide); // 路側の白線
      ribbon('concrete', a, s1, far(5.35, 2.6), far(5.35, 3.5), rgb('#c9c8c1'), { ul: 6, step: 8 }); // 中央分離帯
      ribbon('panel', a, s1, far(11, 2.6), far(11, 5), rgb('#c6cbcd'), { ul: 4, step: 8 });
      ribbon('flat', a, s1, far(11, 5), far(11.25, 5.12), rgb('#e8ebec'), wide);
      weeds(1215, 2760, (q) => road(q) - 1.8, (q) => road(q) - 0.4, 500, 0.8);
      for (let q = 1200; q < 2790; q += 15) if (!covered(q)) plant(q + rand(q) * 8, road(q) - 0.7, GROUND, 3.2, 1.4 + rand(q + 1) * 1.5, 1, 0.84 + rand(q) * 0.14); // 擁壁の足もとの茂み
      for (let q = a; q < s1; q += 2.6) if (!covered(q)) box('fine', q, q + 0.14, road(q) - 0.18, road(q) - 0.1, 2.75, 4.4, '#8d969b', { skip: 'uB' });
      for (let q = a + 12; q < s1; q += 34) {
        if (covered(q)) continue;
        const x = road(q) + 5.5;
        tube('flat', [[q, x, 2.6], [q, x, 9.6]], 0.11, '#aab1b5', 5);
        box('flat', q, q + 0.2, x - 1.8, x + 1.8, 9.5, 9.65, '#aab1b5', { skip: 'B' });
        for (const d of [-1.8, 1.5]) box('flat', q - 0.1, q + 0.4, x + d, x + d + 0.4, 9.35, 9.5, '#eef0ea');
      }
      for (const q of [1265, 1690, 2150, 2620]) { // 路線番号の標識
        tube('flat', [[q, road(q) + 0.6, 2.6], [q, road(q) + 0.6, 5.4]], 0.07, '#8b9296', 5);
        card('route4', q - 0.05, road(q) + 0.6, 5.3, 1.3, 1.3);
      }
      for (const [q, h0] of [[1905, 6.6], [2585, 6.8]]) { // 緑の案内標識。文字は入れない
        for (const d of [-0.5, 11.3]) tube('flat', [[q, road(q) + d, 2.4], [q, road(q) + d, h0 + 2.6]], 0.16, '#9aa3a8', 6);
        for (const y of [h0 + 0.3, h0 + 2]) box('flat', q, q + 0.2, road(q) - 0.5, road(q) + 11.3, y, y + 0.16, '#9aa3a8', { skip: 'uB', step: 1 });
        for (const d of [0.4, 5.9]) { box('flat', q - 0.12, q, road(q) + d, road(q) + d + 4.6, h0, h0 + 2.5, '#eef1ee', { skip: '' }); box('flat', q - 0.16, q - 0.12, road(q) + d + 0.12, road(q) + d + 4.48, h0 + 0.12, h0 + 2.38, '#1f7d55', { skip: 'uB' }); }
      }
      flat = prev;
      for (let q = 2830, i = 0; q < 2990; q += 7, i++) plant(q, road(q) - 6 - rand(i) * 5, -1, 9, 8 + rand(i + 0.4) * 4, 3, 0.8 + rand(i) * 0.2); // 離れていく道路を隠す木
      for (let q = 1235, i = 0; q < 2740; i++) {
        const len = 16 + rand(q) * 16;
        if (q + len < 2292 || q > 2508) building(q, road(q) + 16 + rand(i) * 8, len - 2, 12, 12 + rand(q + 2) * 16, LOOKS[i % 3], ['#c4bfb4', '#b8bdbf', '#e2e6e8', '#d8b9a8'][i % 4]);
        q += len;
      }
    }
    if (kind === 'screen') { // 道路の銀色の防音壁と、その奥の木
      ribbon('panel', a, s1, (q) => [edge(q), 0.7], (q) => [edge(q), h], rgb(color), { ul: 6, step: 8 });
      ribbon('concrete', a, s1, (q) => [edge(q) - 0.15, GROUND], (q) => [edge(q) - 0.15, 0.7], rgb('#a9a79e'), { ul: 6, step: 8 });
      ribbon('flat', a, s1, (q) => [edge(q) - 0.1, h], (q) => [edge(q) + 0.2, h + 0.12], rgb('#eef1f2'), { step: 8 });
      weeds(a, s1, (q) => edge(q) - 2, (q) => edge(q) - 0.5, Math.floor((s1 - a) / 4), 0.9);
      for (let q = a; q < s1; q += 9) plant(q, edge(q) + 5 + rand(q) * 5, 0, 9, 8 + rand(q + 1) * 3, 3, 0.8);
    }
    if (kind === 'build' || kind === 'behind') {
      if (kind === 'build') { // 映像では、草の細い帯と、建物の足もとの細い柵だけ
        const foot = (q) => (side < 0 ? -4.5 : edge(q) - 0.3);
        fence(a, s1, foot, GROUND, '#b4bcbc', 1);
        weeds(a, s1, (q) => foot(q) - side * 1.6, (q) => foot(q) - side * 0.2, Math.floor((s1 - a) / 0.8), 0.9);
        for (let q = a + 5; q < s1; q += 23) plant(q, foot(q) + side * 0.2, GROUND, 2.2, 1.8 + rand(q) * 1.4, 1, 0.85);
      }
      for (let q = a, i = n; q < s1 - 8; i++) {
        const len = Math.min(s1 - q, 14 + rand(q) * 16);
        const x = side < 0 ? (kind === 'build' ? -4.9 : edge(q) - 1.4) - (kind === 'behind' ? 6 : 0) - rand(i) * 1.5 : edge(q + len) + 1 + rand(i) * 1.5;
        const tall = h * (0.75 + rand(q + 2) * 0.5);
        building(q, x, len - 1.5, 9 + rand(q + 3) * 8, tall, LOOKS[i % 3], color);
        q += len;
      }
    }
  });
  lineside(LEFT, -1);
  lineside(RIGHT, 1);
  // 四ツ谷を出た所。東の地面は高さが違い、切れ目から空が見えるので、草の斜面でつなぐ
  if (!BACK) level(0, () => {
    const y = (x) => GROUND + EAST.terrain(END, x) + 0.02;
    for (let x = -40; x < 60; x += 0.8) {
      if (y(x) < GROUND + 0.04 && y(x + 0.8) < GROUND + 0.04 || x > rx3(END) - 3 && x < rx4(END) + 2.4) continue; // 平らな所と、各駅停車の線路
      const [u, v] = [x / 2.6, (x + 0.8) / 2.6];
      quad('ballast', END - 9, [at(END - 9, x, GROUND + 0.05), at(END - 9, x + 0.8, GROUND + 0.05), at(END + 0.3, x + 0.8, y(x + 0.8)), at(END + 0.3, x, y(x))], [u, 0, v, 0, v, 3.6, u, 3.6], mul(rgb('#6b8145'), 1.35));
    }
  });
  for (let q = FAR_FROM, i = 0; q < END; q += 34, i++) { // 奥の街並み
    if (!open(q) || q > TUNNEL_IN - 90 && q < TUNNEL_OUT) continue;
    const side = i % 2 ? 1 : -1;
    building(q, side * (48 + rand(i) * 46), 16 + rand(i + 0.1) * 14, 18, 16 + rand(i + 0.3) * 34, LOOKS[i % 4 === 2 ? 3 : i % 3], ['#b9cbdc', '#e2e6e8', '#d4d9dc', '#c9bfb4'][Math.floor(rand(i + 0.5) * 4)], { roof: false });
  }

  // 代々木の先の、段々に細くなる時計のある高いビル。位置は見え方に合わせた推測
  {
    const [q, x] = [1130, -52];
    const c = '#b9bfc4';
    const step = (w, y0, y1, look, k = 1) => box(look, q - w / 2, q + w / 2, x - w / 2, x + w / 2, y0, y1, mul(rgb(c), k), { u: 9, v: 14, step: 400, skip: 'u', topColor: '#a3a8ab' });
    step(30, GROUND, 76, 'office'); step(31, 75, 77, 'flat', 1.08);
    step(24, 77, 94, 'flat', 1.02); step(25, 93.4, 94.6, 'flat', 1.1);
    step(17, 94.6, 104, 'office', 1.05); step(12, 104, 111, 'flat', 0.98); step(7, 111, 117, 'flat', 1.05); step(3, 117, 122, 'flat', 0.9);
    tube('flat', [[q, x, 122], [q, x, 138]], 0.5, '#8d8378', 5);
    for (let k = -2; k <= 2; k++) { // 縦の柱の筋
      box('flat', q - 15.5, q - 15, x + k * 6 - 0.6, x + k * 6 + 0.6, 0, 76, mul(rgb(c), 1.12), { step: 400, skip: 'uB' });
      box('flat', q + k * 6 - 0.6, q + k * 6 + 0.6, x + 15, x + 15.5, 0, 76, mul(rgb(c), 1.08), { step: 400, skip: 'u' });
    }
    // 文字盤。手前と線路の側
    const face = (r, d, color) => [0, 1].forEach((right) => {
      const p = Array.from({ length: 16 }, (_, i) => { const [m, y] = [Math.cos(i / 16 * 6.2832) * r, 85.5 + Math.sin(i / 16 * 6.2832) * r]; return right ? at(q + m, x + 12 + d, y) : at(q - 12 - d, x + m, y); });
      for (let i = 1; i < 14; i += 2) quad('flat', q, [p[0], p[i], p[i + 1], p[i + 2] || p[15]], null, rgb(color));
    });
    face(7.3, 0.3, '#5f676e'); face(6.5, 0.6, '#f6f4ea');
    const hand = (dx, dy, w) => { // 10 時 10 分ごろ
      const n = Math.hypot(dx, dy);
      const e = [-dy / n * w, dx / n * w];
      const pts = [[-e[0], -e[1]], [e[0], e[1]], [dx + e[0], dy + e[1]], [dx - e[0], dy - e[1]]];
      quad('flat', q, pts.map(([m, y]) => at(q - 13, x + m, 85.5 + y)), null, rgb('#2c3238'));
      quad('flat', q, pts.map(([m, y]) => at(q + m, x + 13, 85.5 + y)), null, rgb('#2c3238'));
    };
    hand(-3, 1.9, 0.45); hand(4.5, 2.7, 0.32);
  }

  // 代々木の先の右の、窓の少ない大きな灰色の建物
  building(1024, 20, 58, 30, 25, 'board', '#9aa3ab');
  // 千駄ヶ谷の手前の左。白い集合住宅と、煉瓦色の建物
  building(1376, -9.5, 20, 12, 10.5, 'balcony', '#fbfaf6');
  building(1402, -10.5, 28, 14, 11.5, 'panel', '#a47563', { detail: false });
  for (let f = 0; f < 3; f++) {
    const y = 1 + f * 3.5;
    for (let k = 0; k < 3; k++) {
      box('flat', 1401.9, 1402, -13.6 - k * 3.8, -11.6 - k * 3.8, y + 0.4, y + 2.6, '#4d5b66', { skip: 'lrtuB' });
      box('flat', 1405 + k * 8.4, 1410.4 + k * 8.4, -10.5, -9.8, y - 0.1, y + 0.1, '#7f5f52');
      box('flat', 1405 + k * 8.4, 1410.4 + k * 8.4, -9.9, -9.8, y + 0.1, y + 1.05, '#b9a79c'); // ベランダの手すり壁
      box('flat', 1405.6 + k * 8.4, 1409.8 + k * 8.4, -10.45, -10.35, y + 0.1, y + 2.5, '#4d5b66', { skip: 'ltuB' });
      for (const x of [1405, 1410.25]) box('flat', x + k * 8.4, x + 0.15 + k * 8.4, -10.5, -9.8, y + 0.1, y + 1.05, '#b9a79c'); // 両端の仕切り
    }
  }
  // 千駄ヶ谷の先の左。色とりどりのベランダの白い集合住宅
  {
    const [q, x, tones] = [1888, -12.5, ['#d8574a', '#e5b93c', '#5aa564', '#3f8fc0', '#e08a3e', '#dfe4e4']];
    building(q, x, 28, 13, 27, 'concrete', '#fafbf8');
    for (let f = 0; f < 9; f++) {
      const y = 1.6 + f * 2.8;
      for (let k = 0; k < 6; k++) {
        const c = tones[Math.floor(rand(f * 7 + k * 3.3) * 6)];
        if (k < 3) {
          box('flat', q - 0.12, q, x - 4.4 - k * 3.9, x - 1.6 - k * 3.9, y + 0.9, y + 2.3, '#66727c', { skip: 'lrtuB' });
          if (k) box('flat', q - 1.1, q - 0.1, x - 4.8 - k * 3.9, x - 1.2 - k * 3.9, y - 0.1, y + 0.95, c, { skip: 'B' });
        }
        box('flat', q + 0.8 + k * 4.5, q + 4.4 + k * 4.5, x, x + 1.1, y - 0.1, y + 0.95, c, { skip: 'B' });
        box('flat', q + 1.2 + k * 4.5, q + 4 + k * 4.5, x, x + 0.06, y + 0.95, y + 2.3, '#66727c', { skip: 'lftuB' });
      }
    }
  }
  building(1955, 34, 26, 22, 48, 'glass', '#a9c3d6');
  building(2790, 40, 24, 24, 60, 'balcony', '#f4f6f6'); building(2850, -62, 22, 22, 56, 'balcony', '#fbfbf8'); building(2872, -84, 22, 22, 66, 'glass', '#8fb4d2');

  // 千駄ヶ谷の手前で道をまたぐ、クリーム色の低い桁
  for (const x of [-2.5, 1.9, 6]) {
    box('flat', 1652, 1668, x - 0.12, x + 0.12, GROUND, 0.85, '#d9cfa6', { skip: 'u' });
    for (let q = 1652; q <= 1668; q += 2) box('fine', q, q + 0.12, x - 0.28, x + 0.28, GROUND, 0.75, '#b9ad82', { skip: 'uB' });
  }
  // 盛土ののり面と、道をまたぐ鉄橋の桁
  const rows = [[990, 1100], [1100, 1350], [1350, 1600], [1600, 1850], [1850, 2040], [2040, 2300], [2640, 2960]];
  rows.forEach(([a, b]) => [-1, 1].forEach((side) => {
    const edge = (q) => (side < 0 ? -4.6 : rx4(q) + 4);
    if ((side < 0 ? groundL : groundR)((a + b) / 2) > -1) return;
    for (const [from, to, c] of [[0, 2, '#7d8a55'], [2, 4.2, '#66783f']]) ribbon('flat', a, b, (q) => [edge(q) + side * from, GROUND + 0.06], (q) => [edge(q) + side * to, GROUND + 0.06], rgb(c), { step: 10 });
    weeds(a, b, (q) => edge(q) + side * 0.2, (q) => edge(q) + side * 3, Math.floor((b - a) / 6), 0.8);
  }));
  [[996, 1024], [1132, 1150], [1268, 1282], [1504, 1528], [1748, 1760], [1827, 1860], [2696, 2710], [2911, 2925]].forEach(([a, b]) => {
    for (const x of [() => -3.7, (q) => rx4(q) + 2.2]) {
      ribbon('flat', a, b, (q) => [x(q), GROUND], (q) => [x(q), 0.75], rgb('#6f8b80'), { step: 4 });
      ribbon('flat', a, b, (q) => [x(q) - 0.12, 0.75], (q) => [x(q) + 0.12, 0.75], rgb('#a9bcb4'), { step: 4 });
      for (let q = a; q <= b; q += 2) box('fine', q, q + 0.12, x(q) - 0.14, x(q) + 0.14, GROUND, 0.75, '#56706a', { skip: 'uB' });
    }
  });
  // 線路の間と左の道床の草。千駄ヶ谷の前後と御所トンネルの手前は、映像では緑の帯に見える
  [[1100, 1330, 0.35], [1330, 1650, 1], [1670, 1960, 0.7], [1998, 2286, 1], [2512, 2700, 0.5], [2700, 3036, 0.9]].forEach(([a, b, k]) => {
    const wave = (q, n) => (rand(Math.round(q / 3) + n) - 0.5) * 0.5;
    if (k > 0.4) {
      ribbon('flat', a, b, (q) => [1.75 + wave(q, 0), GROUND + 0.05], (q) => [rx(q) - 1.7 + wave(q, 40), GROUND + 0.05], (q) => mix(rand(q), 1, 0.7) > 0.8 ? rgb('#75834a') : rgb('#86885a'), { step: 3 });
      ribbon('flat', a, b, (q) => [-3 + wave(q, 80), GROUND + 0.05], (q) => [-1.9 + wave(q, 120), GROUND + 0.05], rgb('#7c8650'), { step: 3 });
    }
    weeds(a, b, 1.7, (q) => rx(q) - 1.6, Math.floor((b - a) * k * 0.75), 0.42);
    weeds(a, b, -3.1, -1.8, Math.floor((b - a) * k * 0.5), 0.55);
    weeds(a, b, (q) => rx(q) + 1.7, (q) => rx3(q) - 1.7, Math.floor((b - a) * k * 0.25), 0.42);
  });
  weeds(3421, 3434, -4.6, -1.9, 22, 1.5); weeds(3421, 3452, 1.9, (q) => rx(q) - 1.9, 40, 0.8); // トンネルを出た所の茂み
  // 線路をまたぐ橋。[手前 m, 奥行き m, 桁の下 m, 桁の高さ m, 色]
  [[1985, 12, 6.6, 1.9, '#9aa5ab'], [2090, 6, 6.4, 1.3, '#a9b2b7'], [3012, 9, 6.2, 1.9, '#2fa4e4']].forEach(([q, deep, y, h, c]) => level(0, () => {
    const right = rx4(q) + 3.4;
    const [x0, x1] = [-22, right + 16];
    for (const x of [-5.4, right]) box('concrete', q + 0.6, q + deep - 0.6, x - 0.6, x + 0.6, GROUND, y, '#aaa79d', { u: 5, v: 6, skip: 'uB' });
    box('flat', q, q + deep, x0, x1, y, y + h, c, { skip: '' });
    box('flat', q - 0.3, q, x0, x1, y, y + 0.18, mul(rgb(c), 1.25)); box('flat', q - 0.3, q, x0, x1, y + h - 0.18, y + h, mul(rgb(c), 1.25));
    for (let x = x0; x < x1; x += 2.2) box('fine', q - 0.2, q, x, x + 0.14, y + 0.18, y + h - 0.18, mul(rgb(c), 1.1), { skip: 'tuB' });
    for (const k of [0.45, 0.8, 1.15]) box('flat', q, q + 0.08, x0, x1, y + h + k, y + h + k + 0.07, mul(rgb(c), 1.2), { skip: 'uB' });
    for (let x = x0; x < x1; x += 4.4) box('flat', q, q + 0.12, x, x + 0.12, y + h, y + h + 1.2, mul(rgb(c), 1.2), { skip: 'uB' });
  }));

  // 覆い。下は暗く、梁と柱が並ぶ
  COVERS.forEach(([a, b, y], n) => level(0, () => {
    const [x0, x1] = [-7, n ? 24 : 34];
    const c = ['#a4a8a8', '#8d8a84', '#a9aeb0', '#b9b0a0'][n];
    ribbon('flat', a, b, [x0 - 12, y], [x1, y], rgb('#2c2e31'), { step: 8 });
    ribbon('flat', a, b, [x0 - 12, y + 1.8], [x1, y + 1.8], rgb('#a9aaa6'), { step: 8 });
    box('flat', a - 0.3, a, x0 - 12, x1, y - 0.2, y + 1.8, c); box('flat', b, b + 0.3, x0 - 12, x1, y - 0.2, y + 1.8, mul(rgb(c), 0.8));
    box('flat', a - 0.4, a - 0.3, x0 - 12, x1, y + 0.55, y + 0.7, mul(rgb(c), 0.7), { skip: 'B' });
    for (const k of [0.5, 1]) box('fine', a - 0.2, a - 0.12, x0 - 12, x1, y + 1.8 + k, y + 1.87 + k, '#d5d9d8', { skip: 'uB' });
    for (let q = a + 1.5; q < b; q += 4.5) box('flat', q, q + 0.35, x0 - 2, x1, y - 0.35, y, '#4a4d50', { skip: 'tB' });
    ribbon('concrete', a, b, [x0, GROUND], [x0, y], rgb(n === 1 ? '#77756f' : '#55565a'), { ul: 9 });
    if (!n) { // 信濃町は右も壁で、天井の灯りだけで明るい
      ribbon('concrete', a, b, (q) => [rx4(q) + 3, GROUND], (q) => [rx4(q) + 3, y], rgb('#8d8a84'), { ul: 9 });
      for (let q = a + 4; q < b - 3; q += 9) for (const x of [1.9, rx(q) + 6.3]) { box('flat', q, q + 2.6, x, x + 0.18, y - 0.45, y - 0.38, [1.1, 1.08, 0.98], { skip: 'B' }); glow(q + 1.3, x, y - 0.45, 0.7, [0.34, 0.32, 0.26]); }
    }
    for (let q = a + 0.4; q < b - 0.5; q += n ? 6 : 9) {
      const mid = rx(q) - (n === 1 ? 2.2 : -2.1);
      if (n < 2) box('flat', q, q + 0.5, mid - 0.22, mid + 0.22, GROUND, y - 0.35, n ? '#d2d3cb' : '#6d7073', { skip: 'tuB' });
      box('flat', q, q + 0.5, -4.9, -4.4, GROUND, y - 0.35, n ? '#9b9c97' : '#606366', { skip: 'tuB' });
    }
  }));
  // 信濃町の覆いの上。ガラスのビルと駅の建物
  box('glass', 2318, 2350, -5, 19, 8.3, 40, '#b4cede', { u: 12, v: 13, step: 400, skip: 'u', topColor: '#97a5ad' });
  box('flat', 2317.6, 2350.4, -5.3, 19.3, 40, 41, '#8da3b0', { step: 400 });
  for (let y = 12.2; y < 40; y += 3.9) box('flat', 2317.8, 2318, -5, 19, y, y + 0.22, '#dbe7ee', { skip: 'uB' });
  for (let x = -5; x < 19; x += 4) box('flat', 2317.7, 2318, x, x + 0.18, 8.3, 40, '#7d93a1', { skip: 'tuB' });
  box('office', 2356, 2394, 1, 30, 8.3, 17, '#f1f1ec', { u: 12, v: 13, step: 400, skip: 'u', topColor: '#a7a9a7' });
  box('flat', 2355, 2356, 1, 30, 11, 11.5, '#6f8794');
  for (let x = -16; x <= -7; x += 4.5) plant(2309, x, 8, 7, 7 + rand(x) * 2, 3, 0.85);
  for (let x = 22; x <= 34; x += 4) plant(2309, x, 7.6, 6.5, 6 + rand(x) * 3, 3, 0.88);
  // 四ツ谷の橋の欄干の石の柱と灯り
  for (const x of [-9, 1, 11, 21]) { box('flat', 3545.4, 3546.4, x, x + 0.9, 8.5, 10.6, '#cfc6b4', { skip: 'uB' }); tube('flat', [[3545.9, x + 0.45, 10.6], [3545.9, x + 0.45, 13]], 0.09, '#3d4a45', 5); box('flat', 3545.6, 3546.2, x + 0.15, x + 0.75, 13, 13.7, '#f2efdf'); }
  signal(3454, 2.05, 3.2, 'green', GROUND);

  // 架線の柱。信濃町までは丸い管、その先は組んだ梁
  for (let q = 990; q < END; q += 42) {
    if (!open(q) || covered(q)) continue;
    if (q < 2200 || q > LINE.stop - 130) hoop(q, -2.75, rx4(q) + 2.9, true, 7);
    else truss(q, -3.4, rx4(q) + 2.4, [0, rx(q), rx3(q), rx4(q)], '#a3afb5', 6.9);
  }
  for (let q = 970; q < END; q += 37) if (open(q)) box('fine', q, q + 0.7, 1.7, 2.1, GROUND, 0.05, '#c9c8c0', { skip: 'uB' });

  // 駅。千駄ヶ谷と信濃町は各駅停車の右のホーム、四ツ谷は右の島式
  LINE.passing.filter(([, q]) => q > FAR_FROM && !(BACK && q === SENDAGAYA)).forEach(([name, q]) => platform(name, q - 100, q + 100, rx(q) + 5.9, rx(q) + 10.4, 'old'));
  [600, 400, 200, 100].forEach((m) => {
    const q = LINE.stop - m;
    tube('flat', [[q + 0.05, -2.12, GROUND], [q + 0.05, -2.12, 1.6]], 0.04, '#c9ccc9', 6);
    card(`left${m}`, q, -2.12, 1.4, 0.8, 0.5);
  });

  // 御所トンネル。坑口は 4 つ並び、内側は暗い壁と灯り
  if (END > TUNNEL_IN) {
    const front = TUNNEL_IN;
    const wall = '#a39d90';
    let left = -40;
    for (const x of [0, 3.8, 8, 12.2]) { // 上の角を落とした坑口。隣の線の奥は闇
      const [a, b] = [x - 1.75, x + 1.75];
      if (BACK && x > 12) { left = x + 4.4; continue; } // 西行きの線路の口は trainLocal.gosho
      box('concrete', front, front + 1.2, left, a, GROUND, 5.6, wall, { u: 6, v: 5, skip: 'B' });
      const top = [[a, 4.2], [x - 0.9, 5.2], [x + 0.9, 5.2], [b, 4.2]];
      for (let k = 0; k < 3; k++) {
        const [[xa, ya], [xb, yb]] = [top[k], top[k + 1]];
        quad('concrete', front, [at(front, xa, ya), at(front, xb, yb), at(front, xb, 5.6), at(front, xa, 5.6)], [xa / 6, ya / 5, xb / 6, yb / 5, xb / 6, 1.12, xa / 6, 1.12], mul(rgb(wall), LIT.front));
        quad('flat', front, [at(front, xa, ya), at(front, xb, yb), at(front + 1.2, xb, yb), at(front + 1.2, xa, ya)], null, mul(rgb(wall), 0.45));
      }
      for (const e of [a - 0.12, b]) quad('flat', front, [at(front - 0.04, e, GROUND), at(front - 0.04, e + 0.12, GROUND), at(front - 0.04, e + 0.12, 4.2), at(front - 0.04, e, 4.2)], null, rgb('#7d6654')); // さびの色の縁
      if (x) quad('flat', front, [at(front + 1.2, x > 0 ? Math.max(a, 2.4) : a, GROUND), at(front + 1.2, b, GROUND), at(front + 1.2, b, 5.6), at(front + 1.2, x > 0 ? Math.max(a, 2.4) : a, 5.6)], null, rgb('#15171b'));
      left = b;
    }
    box('concrete', front, front + 1.2, left, 48, GROUND, 5.6, wall, { u: 6, v: 5, skip: 'B' });
    ribbon('concrete', front - 19, front, [-3.1, GROUND], [-3.1, 8.4], rgb('#b3ada0'), { ul: 6 }); // 左の袖の壁
    quad('concrete', front - 19, [at(front - 19, -24, GROUND), at(front - 19, -3.1, GROUND), at(front - 19, -3.1, 8.4), at(front - 19, -24, 8.4)], [0, 0, 3.5, 0, 3.5, 1.7, 0, 1.7], rgb('#8f897c'));
    for (let q = front - 18; q < front; q += 3) plant(q, -3.4, 7.4, 3.4, 2.4, 1, 0.8);
    box('concrete', front, front + 1.2, -40, 48, 5.6, 8.4, wall, { u: 6, v: 4, skip: 'B' });
    box('flat', front - 0.35, front + 1.2, -40, 48, 8.4, 8.8, '#b9b3a6');
    ribbon('flat', front + 1, front + 14, [-46, 8.6], [52, 8.6], rgb('#4c6a2f'), { step: 13 });
    for (let x = -44; x <= 50; x += 4.5) { // 御用地の森
      plant(front + 3, x, 7.8, 7, 5 + rand(x) * 2, 1, 0.8);
      plant(front + 6 + rand(x) * 4, x + 1, 8.4, 10, 9 + rand(x + 1) * 4, 3, 0.75 + rand(x + 2) * 0.25);
    }
    for (const x of [-2.6, 2.4]) ribbon('flat', TUNNEL_IN, TUNNEL_OUT, [x, GROUND], [x, 5.8], rgb(x < 0 ? '#2b2e36' : '#23262d'), { step: 6 });
    ribbon('flat', TUNNEL_IN, TUNNEL_OUT, [-2.6, 5.8], [2.4, 5.8], rgb('#1b1d22'), { step: 6 });
    for (let q = TUNNEL_IN + 6; q < TUNNEL_OUT - 4; q += 14) {
      for (const x of [-2.58, 2.2]) box('flat', q, q + 0.25, x, x + 0.18, GROUND, 5.8, '#3c3f48', { skip: 'uB' });
      box('flat', q, q + 0.25, -2.6, 2.4, 5.55, 5.8, '#3c3f48', { skip: 'B' });
      box('flat', q + 1, q + 2, -2.57, -2.55, 3, 3.25, [1, 0.9, 0.62], { skip: 'ftuB' });
      glow(q + 1, -2.45, 3.1, 0.6, [0.5, 0.42, 0.24]);
    }
    signal(TUNNEL_OUT - 60, -2.1, 3, 'green', GROUND);
  }

  };

  // ---- まとめて画面へ ----
  const scene = new THREE.Scene();
  const haze = new THREE.Color();
  const night = new THREE.Color().setRGB(0.08, 0.085, 0.1, SPACE);
  scene.fog = new THREE.Fog(0xffffff, 60, 400);
  const materials = {};
  const basics = {};
  const ONE_SIDED = ['leaf', 'sign'];
  // つやのある層。空が映り込む
  const SHINE = { steel: { metalness: 1, roughness: 0.32 }, glass: { metalness: 0.75, roughness: 0.12 }, water: { metalness: 0.6, roughness: 0.18 } };
  Object.entries(LAYERS).forEach(([name, [opt]]) => {
    const plain = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opt });
    basics[name] = plain();
    if (name === 'wire') materials[name] = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false });
    else if (LITE || ['glow', 'lit', 'plate'].includes(name)) materials[name] = basics[name];
    else if (SHINE[name]) materials[name] = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opt, ...SHINE[name] });
    else materials[name] = new THREE.MeshLambertMaterial({ vertexColors: true, side: ONE_SIDED.includes(name) ? THREE.FrontSide : THREE.DoubleSide, shadowSide: THREE.FrontSide, ...opt });
  });
  // 日の光と空の明るさ。影は、進む先を含む四角い範囲を 1 枚に描いておき、その範囲を出るまで使い回す（毎コマ描かない・ちらつかない）
  const AIR = 1.1;
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.1);
  const air = new THREE.HemisphereLight(0xdde2ec, 0xb3ab9b, AIR);
  const SHADOW = { half: 100, ahead: 62, grid: 24, key: '' };
  const big = renderer.capabilities.maxTextureSize >= 4096 && (navigator.deviceMemory || 8) >= 4;
  sun.position.copy(SUN).multiplyScalar(320); // 影を描かない段でも、日の向きは同じにする
  /** 影の範囲と細かさ。中（段 1）は近くだけを小さい絵に描く */
  const shade = (near) => {
    const size = big && !near ? 4096 : 2048;
    Object.assign(SHADOW, near ? { half: 72, ahead: 46 } : { half: 100, ahead: 62 });
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose(); // 大きさが変わるので作り直す
    sun.shadow.map = null;
    Object.assign(sun.shadow.camera, { left: -SHADOW.half, right: SHADOW.half, top: SHADOW.half, bottom: -SHADOW.half, near: 120, far: 520 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = SHADOW.half / size * 1.7;
  };
  if (!LITE) {
    sun.shadow.bias = -0.00012;
    sun.shadow.autoUpdate = false;
    shade(false);
    sun.castShadow = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene.add(sun, sun.target, air);
  }
  let parts = [];
  /** 貯めた形を画面に載せる。前の区間のものは捨てる */
  const flush = () => {
    parts.forEach(({ mesh }) => { scene.remove(mesh); mesh.geometry.dispose(); });
    parts = [...store.values()].map((b) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('color', new THREE.Uint8ClampedBufferAttribute(b.c.map((v) => lin(v) * 255), 3, true));
      if (b.layer !== 'wire') {
        if (!LITE) geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        if (LAYERS[b.layer][0].map) geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        // 葉と絵の札は、裏から見ても同じ明るさにするため、裏向きの面も表として描く
        geo.setIndex(ONE_SIDED.includes(b.layer) && !LITE ? [...b.i, ...b.i.slice().reverse()] : b.i);
      }
      geo.computeBoundingSphere();
      const mesh = b.layer === 'wire' ? new THREE.LineSegments(geo, materials.wire) : new THREE.Mesh(geo, materials[b.layer]);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = !LITE && !['wire', 'glow', 'lit', 'plate'].includes(b.layer);
      mesh.receiveShadow = mesh.castShadow && b.layer !== 'leaf'; // 葉どうしの影は四角く出るので受けない
      scene.add(mesh);
      return { mesh, layer: b.layer, from: b.from, to: b.to, reach: LAYERS[b.layer][2] };
    });
    store.clear();
    SHADOW.key = '';
  };

  // ---- ほかの電車。自分がある位置まで来たら動き出す。側面・正面・屋根・床下までで 1 両 ----
  const CARS = 10;
  const pose = new THREE.Object3D();
  /** 1 両の形。手前の端が z = 0 で、奥へ 20m。side と nose は絵の名前 */
  const carShape = (side, nose) => {
    const [p, uv, c, idx] = [[], [], [], []];
    const face = (pts, name, k) => { // name は絵か、[r, g, b]
      const n = p.length / 3;
      const plain = Array.isArray(name);
      const [u0, v0, u1, v1] = plain ? [0, 0, 0, 0] : cell[name];
      const w = plain ? cell.white : null;
      pts.forEach((q) => { p.push(...q); c.push(...(plain ? name.map((v) => v * k) : [lin(k), lin(k), lin(k)])); });
      uv.push(...(plain ? [w[0], w[1], w[0], w[1], w[0], w[1], w[0], w[1]] : [u0, v0, u1, v0, u1, v1, u0, v1]));
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    /** 箱。見える 4 面と上 */
    const block = (w, y0, y1, z0, z1, color) => {
      face([[-w, y0, -z1], [-w, y0, -z0], [-w, y1, -z0], [-w, y1, -z1]], color, 0.9);
      face([[w, y0, -z0], [w, y0, -z1], [w, y1, -z1], [w, y1, -z0]], color, 1);
      face([[-w, y0, -z0], [w, y0, -z0], [w, y1, -z0], [-w, y1, -z0]], color, 0.8);
      face([[-w, y1, -z0], [w, y1, -z0], [w, y1, -z1], [-w, y1, -z1]], color, 1.1);
    };
    const [w, y0, y1, d] = [1.42, 0.9, 3.55, 19.5];
    face([[-w, y0, -d], [-w, y0, 0], [-w, y1, 0], [-w, y1, -d]], side, 0.94);
    face([[w, y0, 0], [w, y0, -d], [w, y1, -d], [w, y1, 0]], side, 0.98);
    face([[-w, y0, 0], [w, y0, 0], [w, y1, 0], [-w, y1, 0]], nose, 0.96);
    face([[w, y0, -d], [-w, y0, -d], [-w, y1, -d], [w, y1, -d]], nose, 0.8);
    const roof = rgb('#a9afb2');
    for (const s of [-1, 1]) { // 丸みのある屋根の肩
      const q = [[s * w, y1, 0], [s * w, y1, -d], [s * 1, y1 + 0.3, -d], [s * 1, y1 + 0.3, 0]];
      face(s > 0 ? q : [q[1], q[0], q[3], q[2]], roof, 1);
    }
    face([[-1, y1 + 0.3, 0], [1, y1 + 0.3, 0], [1, y1 + 0.3, -d], [-1, y1 + 0.3, -d]], roof, 1.05);
    face([[-w, y1, 0], [w, y1, 0], [1, y1 + 0.3, 0], [-1, y1 + 0.3, 0]], roof, 0.9);
    block(0.85, y1 + 0.3, y1 + 0.62, 7.5, 12, rgb('#c3c8ca'));      // 冷房
    block(0.9, 1, 3.3, d - 0.05, 20.05, rgb('#2b2e31'));            // 車両の間のほろ
    block(1.2, 0.28, y0, 5.6, 14, rgb('#4a4e51'));                  // 床下の機器
    for (const z of [1.6, 15.2]) block(1.05, 0, 0.82, z, z + 2.8, rgb('#33363a')); // 台車
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  /** 10 両 1 本。色と、見えるのが前か後ろかの組み合わせごとに、使うときに作る */
  const fleets = {};
  const fleet = (color, back) => fleets[color + back] ??= (() => {
    const mesh = new THREE.InstancedMesh(carShape(`car${color}`, (back ? 'tail' : 'nose') + color), materials.sign, CARS);
    mesh.frustumCulled = false; mesh.visible = false; mesh.receiveShadow = !LITE;
    scene.add(mesh);
    return mesh;
  })();
  /** ほかの電車が走る線路。[横の位置, 高さ] */
  const lift = (name) => (s) => (s >= 3690 && (BACK || s < trainTokyo.FROM) ? EAST[name](s) : 0);
  const past8 = (fn, near = () => 0) => (s) => (s < YOYOGI ? near(s) : s < trainLocal.FROM ? 0 : fn(s));
  const side = (name) => (s) => (s < YOYOGI ? trainYoyogi.low(s) : lift(name)(s));
  const TRACKS = { m: [past8(trainLocal.M, (s) => trainYoyogi.M(s)), past8(trainLocal.RH, (s) => trainYoyogi.low(s))], r: [rx, side('RH')], w: [rx4, lift('LH')], e: [rx3, side('LH')], ...trainTokyo.TRACKS, ...WEST.TRACKS };
  let runs = []; // { color, on: 線路, at: 現れる位置, from: 手前の端の最初の位置, v: 秒速（向かってくるのは負）, wait: 駅に停まっている秒, since: 現れた時刻 }
  const START_UP = 0.8; // 駅を出るときの加速 m/s²
  const meet = (pos, t) => {
    Object.values(fleets).forEach((mesh) => { mesh.visible = false; });
    for (const run of runs) {
      if (pos < run.at) { run.since = null; continue; }
      run.since ??= t;
      const run_t = Math.max(0, t - run.since - run.wait);
      const v = Math.abs(run.v);
      const up = run.wait ? v / START_UP : 0; // 停まっていた電車は、だんだん速くなる
      const gone = run_t < up ? START_UP * run_t * run_t / 2 : v * run_t - v * up / 2;
      const near = run.from + Math.sign(run.v) * gone;
      if (near + CARS * 20 < pos - 5 || near > pos + 1300) continue;
      const mesh = fleet(run.color, run.v > 0);
      if (mesh.visible) continue;
      mesh.visible = true;
      const [x, y] = TRACKS[run.on];
      for (let i = 0; i < CARS; i++) {
        const s = BACK ? -near - i * 20 - 20 : near + i * 20; // 車両の、新宿の側の端
        const [X, Z, h] = center(s + 10);
        // 車両の両端が線路に載る向き
        const turn = Math.atan2(x(s + 18) - x(s + 2), 16);
        const m = x(s + 10);
        const dir = h + turn + (BACK ? Math.PI : 0);
        const up = Math.atan2(rise(s + 18) + y(s + 18) - rise(s + 2) - y(s + 2), 16) * D;
        pose.rotation.set(up, -dir, 0, 'YXZ');
        pose.position.set(X + Math.cos(h) * m - Math.sin(dir) * 10, rise(s + 10) + y(s + 10) - Math.tan(up) * 10, Z + Math.sin(h) * m + Math.cos(dir) * 10);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  // ---- 首都高を走る車。手前の車線は同じ向き、奥の車線は向かってくる ----
  const TRAFFIC = 18;
  const cars = (() => {
    const [p, c, idx] = [[], [], []];
    const block = (w, y0, y1, z0, z1, k) => {
      const v = [[-w, y0, z0], [w, y0, z0], [w, y1, z0], [-w, y1, z0], [-w, y0, z1], [w, y0, z1], [w, y1, z1], [-w, y1, z1]];
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7]]) { const n = p.length / 3; f.forEach((i) => { p.push(...v[i]); c.push(k, k, k); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    };
    block(0.9, 0.25, 0.95, 2.2, -2.2, 1); block(0.8, 0.95, 1.4, 1.5, -1.2, 0.12); block(0.78, 1.4, 1.5, 1.4, -1.1, 1); block(0.86, 0, 0.3, 1.9, -1.9, 0.05);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(p.length / 3 * 2).fill(0), 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(geo, materials.flat, TRAFFIC);
    mesh.frustumCulled = false; mesh.visible = false;
    for (let i = 0; i < TRAFFIC; i++) mesh.setColorAt(i, new THREE.Color(['#eef0ef', '#2f6aa8', '#c4c8cb', '#b8433a', '#2c3033', '#f5f5f2'][i % 6]));
    scene.add(mesh);
    return mesh;
  })();
  const traffic = (pos, t) => {
    const [a, b] = HIGHWAY;
    cars.visible = BACK ? lo0 < a && pos < b + 500 && pos > a : first === START && pos > a - 500 && pos < b;
    if (!cars.visible) return;
    const span = 700; // 自分の前後だけを走らせ、出たら反対側から入れる
    for (let i = 0; i < TRAFFIC; i++) {
      const toward = i % 2;
      const run = i * span / TRAFFIC + rand(i) * 30 + (toward ? -20 - rand(i + 3) * 3 : 19 + rand(i + 3) * 4) * t;
      const base = BACK ? pos + 60 - span : pos - 60;
      const s = base + (((run - base) % span) + span) % span;
      const q = clamp(s, a, b);
      const [X, Z, h] = center(q);
      const x = road(q) + (toward ? 7.8 : 3);
      const dir = h + Math.atan2(road(q + 4) - road(q - 4), 8);
      const tall = i % 5 === 2; // 箱形のトラック
      pose.rotation.set(0, -dir, 0);
      pose.position.set(X + Math.cos(h) * x, rise(q) + 2.6, Z + Math.sin(h) * x);
      pose.scale.set(tall ? 1.25 : 1, s === q ? (tall ? 1.9 : 1) : 0, tall ? 1.7 : 1);
      pose.updateMatrix();
      cars.setMatrixAt(i, pose.matrix);
    }
    pose.scale.set(1, 1, 1);
    cars.instanceMatrix.needsUpdate = true;
  };

  const kit = { hung, limit, GROUND, FLOOR, START, at, center, rise, box, ribbon, tube, quad, card, disc, glow, wire, plant, weeds, tree, signal, rgb, mul, rand, val, level, deck, gate, lamp, bucket, guard, barrier, tip, outside, LINE: NEXT, LEGS: RAPID, THREE, LITE, BACK, D, rx, rx3, EAST, terrain, rx4, road, HIGHWAY, TUNNELS };
  let leg = LINE;
  let first = START;
  let lo0 = Infinity; // 西行きの景色を作った範囲の、新宿の側の端
  /** n 番目の区間の景色を作る */
  /** 地図の建物。区間の始まりから to m まで */
  function city(to) {
    [lo, hi] = [first - 200, to];
    trainCity.build(kit, lo, hi, taken);
  }

  function load(n) {
    // 時計のあるビル、信濃町の覆いの上の建物、千駄ヶ谷の先の色とりどりのベランダ
    taken = [[1112, 1148, -70, -34], [2316, 2396, -6, 32], [1885, 1918, -28, -11]];
    leg = LEGS[n];
    if (BACK) { loadBack(); return; }
    const far = leg.start > NEXT.start; // 御茶ノ水から先は 2 区間とも同じ景色。1 回だけ作る
    if (!far || first !== NEXT.stop - 10) {
      first = far ? NEXT.stop - 10 : leg === NEXT ? LINE.stop - 10 : leg === LINE ? START : leg.start - 30;
      const { FROM, build } = trainTokyo;
      if (far) {
        [lo, hi] = [first, FROM];
        trainEast.build(kit, lo, hi);
        [lo, hi] = [FROM, LEGS.at(-1).stop + AHEAD];
        taken.push(...trainTokyo.TAKEN);
        build(kit, lo, hi);
        city(hi + 300);
      } else if (leg === NEXT) {
        // 四ツ谷に停まったまま入れ替えるので、END までは前の区間とまったく同じ作り方にする
        [lo, hi] = [first, END];
        west();
        yotsuya();
        [lo, hi] = [END, FROM];
        trainEast.build(kit, lo, hi);
        [lo, hi] = [FROM, leg.stop + AHEAD + 260];
        taken.push(...trainTokyo.TAKEN);
        build(kit, lo, hi);
        city(hi + 300);
      } else if (leg === LINE) {
        [lo, hi] = [START - 60, END];
        west();
        yotsuya();
        [lo, hi] = [END, LINE.stop + AHEAD];
        trainEast.build(kit, lo, hi, 900);
        city(LINE.stop + AHEAD + 900);
      } else { // 中野 → 新宿。新宿のホームの先は、停まったまま入れ替わる次の区間と同じ景色
        [lo, hi] = [first, START];
        taken.push(...WEST.TAKEN);
        WEST.build(kit, lo, hi);
        [lo, hi] = [START, AHEAD];
        west();
        city(AHEAD + 300);
      }
      flush();
    }
    line();
  }

  /** 西行き。[この区間の出発がここ（m）より東なら, 新宿の側の端, 東の端] */
  const SCENES = [[5600, 4500, 8640], [3600, 2900, 5580], [2400, 1200, 3720], [1000, -460, 2560], [0, -460, 960]];
  function loadBack() {
    const [, a, b] = SCENES.find(([from]) => -leg.start > from);
    if (lo0 !== a) {
      lo0 = a;
      if (a < YOYOGI) {
        [lo, hi] = [a, Math.min(b, YOYOGI + 12)];
        trainYoyogi.build(kit, lo, hi);
      }
      if (a < END && b > YOYOGI) {
        [lo, hi] = [Math.max(a, YOYOGI), Math.min(b, END)];
        west();
        yotsuya();
        trainLocal.gosho(kit, LINE.tunnel);
        trainLocal.yotsuya(kit);
        trainLocal.sendagaya(kit, SENDAGAYA);
        trainLocal.banks(kit);
      }
      [lo, hi] = [Math.max(a, END), Math.min(b, trainLocal.FROM)];
      trainEast.build(kit, lo, hi, 0);
      if (a < END) trainLocal.woods(kit);
      if (b > trainLocal.FROM) {
        [lo, hi] = [trainLocal.FROM, b];
        trainLocal.build(kit, lo, hi);
      }
      [lo, hi] = [a, b];
      trainLocal.signs(kit, LEGS);
      [lo, hi] = [a - 700, b];
      trainCity.build(kit, lo, hi, taken);
      flush();
    }
    line();
  }

  /** この区間で走らせる、ほかの電車 */
  function line() {
    runs = [
      ...(leg.meets || []).map((at) => ({ color: 'orange', on: BACK ? 'm' : 'r', at, from: at + 480, v: -19, wait: 0, since: null })),
      ...(leg.trains || []).map(([color, on, at, from, v, wait]) => ({ color, on, at, from, v, wait, since: null })),
    ];
  }

  // 空。外の明るさに目が慣れるまでは白く飛ばす
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2 + 0.06), new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  if (!LITE) { // 金属・ガラス・水に映る空
    const around = new THREE.Scene();
    around.add(new THREE.Mesh(sky.geometry, new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide })));
    around.add(new THREE.Mesh(new THREE.SphereGeometry(1790, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8f8b80, side: THREE.BackSide })));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(around, 0, 1, 4000).texture;
    pm.dispose();
  }

  // 運転台。カメラの前 1m に貼る
  const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.4, 2200);
  scene.add(camera);
  const cab = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthTest: false, side: THREE.DoubleSide, transparent: true }));
  cab.renderOrder = 10;
  cab.frustumCulled = false;
  camera.add(cab);

  const HORIZON = 0.42;
  // 重い端末では、影の範囲と細かさ → 影 → 光の計算の順に落とす。段ごとの細かさ（画素の倍率の上限）
  const DETAIL = [2, 1.6, 1.25];
  let grade = 0;
  let sized = null;
  const pace = { last: 0, n: 0, slow: 0 };
  /** 段に合わせて影を入り切りする。細かさは size が決める */
  function apply() {
    const on = grade < 2;
    if (on) shade(grade === 1);
    sun.castShadow = on;
    renderer.shadowMap.enabled = on;
    Object.values(materials).forEach((m) => { m.needsUpdate = true; });
    SHADOW.key = '';
    if (sized) size(...sized);
  }
  /** 画質を選ぶ。0 = 高、1 = 中（影は近くだけ）。光の計算をやめたあとは戻せない */
  function quality(g) {
    if (LITE || grade >= 3) return;
    grade = clamp(g, 0, 2);
    apply();
  }
  function lighter() {
    if (LITE || grade >= 3) return;
    grade++;
    if (opt && opt.onGrade) opt.onGrade(grade);
    if (grade === 3) { scene.remove(sun, air); parts.forEach((p) => { if (p.layer !== 'wire') p.mesh.material = basics[p.layer]; }); materials.sign = basics.sign; Object.values(fleets).forEach((m) => { m.material = basics.sign; }); cars.material = basics.flat; Object.assign(materials, basics, { wire: materials.wire }); }
    apply();
  }
  function size(w, h) {
    sized = [w, h];
    renderer.setPixelRatio(Math.min(LITE ? 1.5 : DETAIL[grade] ?? 1, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const f = Math.min(w, h * 1.5) * 0.85; // 横長の大画面で寄りすぎないように
    camera.fov = 2 * Math.atan(h / 2 / f) * 180 / Math.PI; // 平面の眺めと同じ画角
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = -(1 - 2 * HORIZON);       // 地平線を少し上へ
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const p = [];
    const c = [];
    // 画面の割合（0〜1、下向き）で多角形を置く
    const shape = (hex, pts) => {
      const q = pts.map(([x, y]) => [(x - 0.5) * w / f, (HORIZON - y) * h / f, -1]);
      for (let i = 2; i < q.length; i++) { p.push(...q[0], ...q[i - 1], ...q[i]); for (let k = 0; k < 3; k++) c.push(...rgb(hex).map(lin)); }
    };
    shape('#232630', [[0.3, 0.86], [0.7, 0.86], [1, 0.9], [1, 1.01], [0, 1.01], [0, 0.9]]);
    shape('#41465a', [[0.3, 0.858], [0.7, 0.858], [0.7, 0.863], [0.3, 0.863]]);
    shape('#232630', [[0, 0], [0.015, 0], [0.015, 1], [0, 1]]);
    shape('#232630', [[0.985, 0], [1, 0], [1, 1], [0.985, 1]]);
    cab.geometry.dispose();
    cab.geometry = new THREE.BufferGeometry();
    cab.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    cab.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  }

  // 新宿の屋根の下は暗く、外は白く飛ぶ。中野の側からも、屋根に入るとだんだん暗くなる
  const glare = curve([[-190, 0], [-70, 1], [70, 0.9], [110, 0.25], [330, 0.15], [470, 0.05], [1000, 0]]);
  const fogNear = curve([[-190, 170], [-70, 72], [45, 34], [84, 45], [130, 90], [300, 110], [480, 170]]);
  const fogFar = curve([[-190, 1300], [-70, 125], [45, 88], [84, 300], [130, 600], [300, 800], [480, 1300]]);
  /** 西行きの線路の、s m の所の座標 */
  const seat = (s) => { const [X, Z, h] = center(s); const x = rx4(s); return [X + Math.cos(h) * x, rise(s) + lift('LH')(s), Z + Math.sin(h) * x]; };
  /** t は対向の電車を動かす時刻（秒） */
  function draw(now, t) {
    const pos = BACK ? -clamp(now, leg.start - 5, leg.stop + 40) : clamp(now, first === START ? -20 : first + 2, leg.stop + 40);
    const [X, Y, Z] = BACK ? seat(pos) : [center(pos)[0], rise(pos), center(pos)[1]];
    let turn = center(pos + 4)[2]; // 向いている方角
    if (BACK) { const [a, b] = [seat(pos + 4), seat(pos - 8)]; turn = Math.atan2(b[0] - a[0], a[2] - b[2]); }
    camera.position.set(X, EYE + Y, Z);
    camera.rotation.set(0, -turn, 0);
    sky.position.set(X, Y, Z);
    const k = BACK ? 0 : glare(pos);
    haze.setRGB(mix(0.85, 0.985, k), mix(0.925, 0.99, k), mix(0.975, 0.99, k), SPACE);
    // トンネルの中は、かすみを闇の色にする
    const dark = Math.max(...DARK.map(([a, b]) => smooth(pos, a - 3, a + 12) * (1 - smooth(pos, b - Math.min(70, (b - a) * 0.6), b - 5)) * (b - a > 100 ? 1 : 0.5)));
    haze.lerp(night, dark);
    renderer.setClearColor(haze);
    scene.fog.color.copy(haze);
    scene.fog.near = BACK ? 170 : fogNear(pos);
    scene.fog.far = BACK ? 1300 : fogFar(pos);
    sky.material.opacity = (1 - k * 0.92) * (1 - dark);
    meet(BACK ? -pos : pos, t);
    traffic(pos, t);
    parts.forEach((p) => { p.mesh.visible = BACK ? p.from < pos + 60 && p.to > pos - p.reach : p.to > pos - 60 && p.from < pos + p.reach; });
    if (!LITE && grade < 3) {
      air.intensity = AIR * (1 - 0.55 * dark);
      if (grade < 2) { // 影を描く範囲。升目に合わせて動かし、升目が変わったときだけ描き直す
        const g = SHADOW.grid;
        const c = [Math.round((X + Math.sin(turn) * SHADOW.ahead) / g) * g, Math.round(Y / 6) * 6, Math.round((Z - Math.cos(turn) * SHADOW.ahead) / g) * g];
        if (SHADOW.key !== c.join()) {
          SHADOW.key = c.join();
          sun.target.position.set(...c);
          sun.position.set(...c).addScaledVector(SUN, 320);
          sun.target.updateMatrixWorld();
          sun.updateMatrixWorld();
          sun.shadow.needsUpdate = true;
        }
      }
      // 続けて遅いコマが多ければ、1 段軽くする
      const tick = performance.now();
      const dt = tick - pace.last;
      pace.last = tick;
      if (dt > 0 && dt < 250) { pace.n++; if (dt > 30) pace.slow++; if (pace.n >= 90) { if (pace.slow > 50) lighter(); pace.n = pace.slow = 0; } }
    }
    renderer.render(scene, camera);
  }

  /** 別の路線の眺めに替えるときに、使っていた分を返す */
  const dispose = () => { renderer.dispose(); renderer.forceContextLoss(); };

  return { load, size, draw, dispose, sheet, lighter, quality, grade: () => (LITE ? 3 : grade), stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }) };
};
