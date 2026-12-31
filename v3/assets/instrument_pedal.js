/* =====================================================================
 *  assets/instrument_pedal.js — 楽器の音: 歪みのエフェクターの回路を解く（OD-3・BD-2）
 * =====================================================================
 *  弦を混ぜた後の電圧を入れると、ペダルの出口の電圧になる。アンプ（instrument_amp.js）の手前に置く。
 *   OD-3  入口のバッファ → ダイオードが帰還に入った増幅1（DRIVE）→ FET 1つの増幅2（ここも帰還にダイオード）→ オペアンプの音色 → TONE → LEVEL
 *   BD-2  入口のバッファ → 増幅1（GAIN の1連目）→ ダイオード2本ずつ → 増幅2（GAIN の2連目）→ TONE → LEVEL → 120Hz を持ち上げるオペアンプ
 *  増幅1・2 は、FET 2つとトランジスタ1つで組んだオペアンプ。電源に届いて割れる形も、部品の電流を解いて出す。
 *  回路図: OD-3 は kanengomibako が実物から起こした物（非公式）、BD-2 はサービス資料。部品の番号は回路図と pedal_board_data.js と同じ
 *  画面では AudioWorklet の isim-pedal として動かす（最後の部分）。ほかのファイルは import しない。
 *  tests/instrument_pedal.test.mjs は、普通のモジュールとして読んで確かめる
 * ===================================================================== */
const { PI, abs, log, sqrt, min, max } = Math;

/* ----- 部品の特性 -----
 * 音の聞こえ方に合わせて動かさない。直すのは、部品の資料が見つかったときだけ
 * FET 2SK184（GR、Toshiba のデータシート）: ゲートが 0V で 2.6〜6.5mA → 真ん中の 4.5mA。そのときの傾き 17.5mS から、切れる電圧は 2 × 4.5 / 17.5 = 0.51V（I_D–V_GS のグラフから読んでも 0.50〜0.52V）
 * PNP 2SA1048（GR、Toshiba）: 増幅は 200〜400 倍 → 300 倍。約 0.95mA で 0.62V（I_B–V_BE のグラフ）。2SA1335 は資料が無く、同じ値とする
 * ダイオード: RhPf Electronics「Diode Lab」の実測の中央値（1SS133 は 100 本、1N400x は 20 本）に、使う電流に近い所で合わせた。1SS133 は 0.1〜1mA、1N4004 は 0.1〜0.4mA（回路では約 0.02mA 以下なので、その先は式で延ばす）
 */
const HEAT = 0.02585; // 27℃ の kT/q（V）
const FET = { idss: 4.5e-3, off: 0.51, tilt: 0.01 };
const PNP = { is: 3.8e-14, vt: HEAT, beta: 300, back: 5 };
const SMALL = { is: 4.1e-9, vt: 1.872 * HEAT };
const RECTIFIER = { is: 1.7e-9, vt: 1.639 * HEAT };
/** 同じダイオードを n 本、縦につないだ物 */
const row = (d, n) => ({ is: d.is, vt: d.vt * n });
/** オペアンプ M5218 の出口が 4V から動ける幅（V）。電源 ±4V のとき、上は 3.5V、下は 2.6V（Mitsubishi のデータシートの「最大出力電圧–電源電圧」、負荷 2kΩ） */
const rails = (v) => max(-2.6, min(3.5, v));

/* ----- 毎コマ解く所 -----
 * instrument_pedal.c を WebAssembly にした物（php v3/tests/build_amp.php が書く）。網1つに1つずつ読み込む。大きさは C の enum と同じ
 */
/*CORE e30268af6aade85d*/const CORE = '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';/*END*/
const PORTS = 8, FLOWS = 6, CAPS = 12, WIDE = FLOWS + CAPS, LOOKS = PORTS + CAPS + 1;
let core = null;
function open() {
  core ||= new WebAssembly.Module(bytes(CORE));
  const { exports } = new WebAssembly.Instance(core), { buffer } = exports.memory;
  // 値の置き場の名前 → (数, 整数か) → 配列
  return { exports, at: Object.fromEntries(Object.entries(exports).filter(([, v]) => v instanceof WebAssembly.Global).map(([name, { value }]) => [name, (n, whole) => new (whole ? Int32Array : Float64Array)(buffer, value, n)])) };
}
/** AudioWorklet には atob が無い */
function bytes(text) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = [];
  let bits = 0, n = 0;
  for (const c of text) { const v = abc.indexOf(c); if (v < 0) continue; bits = (bits << 6 | v) & 0xffffff; n += 6; if (n >= 8) { n -= 8; out.push(bits >> n & 255); } }
  return Uint8Array.from(out);
}

/* ----- 回路を解く -----
 * 節点の電圧を1コマずつ解く（台形則）。0 はアース。
 * 抵抗とコンデンサは、つまみを回したときだけ1つの行列にまとめる。毎コマ解くのは、曲がった特性の部品の電流だけ（ニュートン法）:
 *   部品にかかる電圧 v = p + K × i(v)。p は、部品の電流が無いときの電圧
 *
 *   ['R', a, b, Ω, 名前]  ['C', a, b, F]  ['V', a, 抵抗, 電圧]（電圧を省くと入力）
 *   ['O', ＋, −, 出口]（オペアンプ。頭打ちは外で付ける）  ['B', 入口, 出口, 倍率]（バッファ）
 *   ['D', a, b, 特性]（向かい合わせの2本）  ['J', ゲート, ドレイン, ソース]  ['Q', ベース, コレクタ, エミッタ]（PNP）
 */
export class Net {
  constructor(rate, out, parts) {
    this.dt = 1 / rate; this.parts = parts; this.out = out;
    this.n = max(...parts.flatMap(([type, ...a]) => a.slice(0, type === 'V' ? 1 : 'JQO'.includes(type) ? 3 : 2)));
    this.caps = parts.filter((p) => p[0] === 'C');
    this.held = parts.filter((p) => p[0] === 'O' || p[0] === 'B').map((p) => (p[0] === 'O' ? p[3] : p[2])); // 出口の電圧が決まっている節点
    this.ports = []; this.flows = []; this.devices = []; // ports = 電圧を見る2つの節点、flows = 電流が流れ出る節点と流れ込む節点
    for (const [type, a, b, c] of parts) {
      const at = { type, v: this.ports.length, i: this.flows.length };
      if (type === 'D') { this.ports.push([a, b]); this.flows.push([a, b]); this.devices.push({ ...at, ...c }); }
      if (type === 'J') { this.ports.push([a, c], [b, c]); this.flows.push([b, c]); this.devices.push(at); }
      if (type === 'Q') { this.ports.push([c, a], [b, a]); this.flows.push([c, b], [c, a]); this.devices.push(at); } // エミッタ → コレクタ、エミッタ → ベース
    }
    const m = this.ports.length, f = this.flows.length, k = this.caps.length, own = open(), { at, exports } = own;
    if (m > PORTS || f > FLOWS || k > CAPS) throw new Error('部品が多すぎる');
    this.solve = exports.solve; this.go = exports.run; this.count = [at.turns(1, true), at.stuck(1, true)];
    Object.assign(this, { M: at.M(LOOKS * WIDE), live: at.live(LOOKS), base: at.base(LOOKS), g: at.g(k), j: at.j(k), v: at.v(m), p: at.p(m), i: at.i(f) }); // j = コンデンサにたまった分
    [['m', m], ['f', f], ['k', k], ['devices', this.devices.length]].forEach(([name, n]) => at[name](1, true).set([n]));
    at.fet(3).set([FET.idss / FET.off ** 2, FET.off, FET.tilt]); at.pnp(2).set([1 / PNP.beta, 1 / PNP.back]);
    const [type, look, flow] = ['type', 'look', 'flow'].map((name) => at[name](m, true)), [is, vt, knee] = ['is', 'vt', 'knee'].map((name) => at[name](m));
    this.devices.forEach((d, q) => {
      type[q] = 'DJQ'.indexOf(d.type); look[q] = d.v; flow[q] = d.i;
      const own = d.type === 'Q' ? PNP : d;
      if (d.type !== 'J') for (let a = d.v; a < d.v + (d.type === 'Q' ? 2 : 1); a++) { is[a] = own.is; vt[a] = own.vt; knee[a] = own.vt * log(own.vt / (1.4142 * own.is)); }
    });
    this.settle();
  }
  set(name, ohm) { for (const p of this.parts) if (p[4] === name) p[3] = max(1, ohm); }
  /** 線形の部品をまとめる。still = 音が無いときの電圧を求めるとき（コンデンサは切れているとする） */
  build(still = false) {
    const { n, parts, caps, held, ports, flows } = this, w = n * 2, A = Array.from({ length: n }, (_, r) => { const a = new Float64Array(w); a[n + r] = 1; return a; });
    const add = (a, b, g) => { if (a) A[a - 1][a - 1] += g; if (b) A[b - 1][b - 1] += g; if (a && b) { A[a - 1][b - 1] -= g; A[b - 1][a - 1] -= g; } };
    const g = caps.map((c) => (still ? 1e-12 : 2 * c[3] / this.dt));
    for (const [type, a, b, c] of parts) { if (type === 'R') add(a, b, 1 / c); else if (type === 'V') add(a, 0, 1 / b); }
    caps.forEach((c, q) => add(c[1], c[2], g[q]));
    for (const [type, a, b, c] of parts) {
      if (type === 'O') { A[c - 1].fill(0, 0, n); if (a) A[c - 1][a - 1] = 1; if (b) A[c - 1][b - 1] -= 1; }
      if (type === 'B') { A[b - 1].fill(0, 0, n); A[b - 1][a - 1] = c; A[b - 1][b - 1] = -1; }
    }
    for (let c = 0; c < n; c++) {
      let best = c;
      for (let r = c + 1; r < n; r++) if (abs(A[r][c]) > abs(A[best][c])) best = r;
      [A[c], A[best]] = [A[best], A[c]];
      const d = 1 / A[c][c];
      for (let q = c; q < w; q++) A[c][q] *= d;
      for (let r = 0; r < n; r++) { const f = A[r][c]; if (r !== c && f) for (let q = c; q < w; q++) A[r][q] -= f * A[c][q]; }
    }
    // 節点 b へ 1A 流し込んだときの、節点 a の電圧
    const z = (a, b) => (a && b && !held.includes(b) ? A[a - 1][n + b - 1] : 0), across = ([a, b], [to, from]) => z(a, to) - z(a, from) - z(b, to) + z(b, from);
    const looks = [...ports, ...caps.map((c) => [c[1], c[2]]), [this.out, 0]], push = [...flows.map(([a, b]) => [b, a]), ...Array(FLOWS - flows.length).fill([0, 0]), ...caps.map((c) => [c[1], c[2]])];
    // 行 = 部品の電圧・コンデンサの電圧・出口、列 = 部品の電流・コンデンサにたまった分
    looks.forEach((look, r) => push.forEach((p, q) => { this.M[r * WIDE + q] = across(look, p); }));
    const from = (look, live) => parts.reduce((sum, [type, a, r, v]) => sum + (type === 'V' && (v === undefined) === live ? across(look, [a, 0]) / r * (live ? 1 : v) : 0), 0);
    this.live.set(looks.map((look) => from(look, true))); this.base.set(looks.map((look) => from(look, false)));
    this.g.set(g);
  }
  /** 音を入れる前の、落ち着いた電圧 */
  settle() {
    this.build(true);
    const { p, base, caps, M, i, ports } = this, m = ports.length, at = (look) => i.reduce((sum, now, q) => sum + M[look * WIDE + q] * now, base[look]);
    for (let part = 1; part <= 20; part++) { for (let a = 0; a < m; a++) p[a] = base[a] * part / 20; if (m) this.solve(500, 1e-9); } // 電源を少しずつ上げる
    const held = caps.map((_, q) => at(m + q));
    this.rest = at(m + caps.length);
    this.build();
    held.forEach((u, q) => { this.j[q] = this.g[q] * u; });
  }
  /** 入力の電圧 → 出口の電圧（音が無いときからの動き） */
  run(u) { return this.go(u) - this.rest; }
  /** 解くのに繰り返した回数の合計 */
  get turns() { return this.count[0][0]; }
  /** 合わないまま打ち切った回数 */
  get stuck() { return this.count[1][0]; }
}

/* ----- つまみと、バッファ ----- */
/** つまみを回した割合 → 抵抗の割合。ALPS の標準のカーブ（A = 15A、B = 1B）を図から読んだ点を結ぶ。両端に、回しても変わらない所がある */
const curve = (...points) => (x) => { const n = points.findIndex(([a]) => a >= x), [a, b] = points[max(1, n)], [c, d] = points[max(1, n) - 1]; return n < 0 ? 1 : max(0, d + (b - d) * (x - c) / (a - c)); };
const audio = curve([0.04, 0], [0.1, 0.007], [0.2, 0.022], [0.3, 0.073], [0.4, 0.129], [0.5, 0.175], [0.6, 0.23], [0.7, 0.37], [0.8, 0.66], [0.9, 0.95], [0.96, 1]);
const even = curve([0.05, 0], [0.95, 1]);
/** FET のソースフォロワ。ゲートが 4V、ソースの抵抗が ohm のときの、[倍率, 出口の抵抗]。音の大きさでは曲がらないので、直線とする */
const follower = (() => {
  let [lo, hi] = [0, FET.idss];
  const ohm = 10e3;
  for (let q = 0; q < 60; q++) { const i = (lo + hi) / 2; if (4 + FET.off * (1 - sqrt(i / FET.idss)) > i * ohm) lo = i; else hi = i; }
  const gm = 2 / FET.off * sqrt(FET.idss * lo);
  return [gm * ohm / (1 + gm * ohm), ohm / (1 + gm * ohm)];
})();
const [NEARLY, SOFT] = follower;
const LAST = 0.99; // 出口のトランジスタのフォロワ
/**
 * つまみ（TONE の 10kΩ と LEVEL の 100kΩ）。TONE の下は低い音の道、中ほどから LEVEL の上へ。at = 節点: 上, 中ほど, 下, LEVEL の中ほど
 */
const pots = (top, mid, low, end) => [['R', top, mid, 5e3, 'tHi'], ['R', mid, low, 5e3, 'tLo'], ['R', mid, end, 50e3, 'lHi'], ['R', end, 0, 50e3, 'lLo']];
const turnPots = (net, tone, level) => { net.set('tHi', 10e3 * (1 - tone)); net.set('tLo', 10e3 * tone); net.set('lHi', 100e3 * (1 - level)); net.set('lLo', 100e3 * level); };
/** つまみの値が動いた網だけ、組み直す */
const turner = (net, ids, turn) => { let was = ''; return (k) => { const now = ids.map((id) => k[id]).join(); if (now === was) return; was = now; turn(k); net.build(); }; };

/* ----- OD-3 ----- */
function od3(rate) {
  // 入口のバッファ Q8 と Q10。1 入口, 2 R42 の先, 3 Q8 のゲート, 4・5 ソース, 6 切り替えの FET の先, 7 Q10 のゲート, 8 Q10 のソース
  const enter = new Net(rate, 8, [['V', 1, 1], ['R', 1, 2, 10e3], ['C', 2, 3, 47e-9], ['R', 3, 0, 1e6], ['B', 3, 4, NEARLY], ['R', 4, 5, SOFT],
    ['C', 5, 6, 1e-6], ['R', 6, 0, 165e3], ['C', 6, 7, 18e-9], ['R', 7, 0, 100e3], ['B', 7, 8, NEARLY]]);
  // 増幅1。4pF は Q11 の中のコンデンサ（データシート）。1 Q10 のソース, 2 C30 の先, 3 R48, 4 C31, 5 Q13 のゲート, 6 D9・D12 の先, 7 Q13 のドレイン, 8 共通のソース, 9 5V, 10 Q14 のゲート, 11 C33, 12 VR1, 13 出口
  const first = new Net(rate, 13, [['V', 1, SOFT], ['C', 1, 2, 1e-6], ['R', 2, 3, 10e3], ['R', 3, 5, 10e3], ['C', 2, 5, 10e-9], ['R', 3, 4, 3.3e3], ['C', 4, 0, 56e-9],
    ['D', 5, 6, SMALL], ['R', 5, 6, 1e9], ['C', 6, 0, 1e-6], ['V', 9, 1, 5], ['R', 9, 5, 220e3], ['R', 5, 0, 220e3],
    ['J', 5, 7, 8], ['J', 10, 9, 8], ['R', 8, 0, 6.8e3], ['R', 9, 7, 2.7e3], ['Q', 7, 13, 9], ['R', 13, 0, 2.7e3], ['C', 7, 13, 4e-12],
    ['R', 10, 11, 470], ['C', 11, 0, 470e-9], ['R', 10, 12, 3.3e3], ['R', 12, 13, 15e3, 'drive'], ['D', 10, 13, SMALL]]);
  // 増幅2。ダイオードと FET の中のコンデンサ（1N4004 は 0V で 19〜30pF を2本、2SK184 は 3pF・10pF。データシート）も、高い音を削るので入れる。1 入口, 2 C23, 3 Q15 のゲート, 4 D6・D7 の先, 5 ドレイン, 6 ソース, 7 C35, 8 R26 の先, 9 C15, 10 U1A の＋
  const second = new Net(rate, 10, [['V', 1, 1], ['C', 1, 2, 56e-9], ['R', 2, 3, 100e3], ['R', 3, 0, 33e3], ['C', 3, 0, 1.2e-9], ['D', 3, 4, RECTIFIER], ['R', 3, 4, 1e9], ['C', 4, 5, 470e-9],
    ['J', 3, 5, 6], ['C', 3, 5, 3e-12], ['C', 3, 6, 10e-12], ['C', 3, 4, 52e-12], ['V', 5, 10e3, 5], ['R', 6, 0, 2.2e3], ['R', 6, 7, 1e3], ['C', 7, 0, 10e-6], ['R', 5, 8, 4.7e3], ['C', 8, 0, 12e-9], ['C', 8, 9, 1e-6], ['R', 9, 10, 47e3], ['R', 10, 0, 150e3]]);
  // オペアンプ U1A（7.8倍）と U1B（高い音の形）
  const lift = new Net(rate, 3, [['V', 1, 1], ['O', 1, 2, 3], ['R', 2, 3, 6.8e3], ['R', 2, 4, 1e3], ['C', 4, 0, 10e-6]]);
  const shape = new Net(rate, 4, [['V', 1, 1], ['R', 1, 2, 12e3], ['C', 1, 3, 6.8e-9], ['R', 3, 2, 4.7e3], ['O', 0, 2, 4], ['R', 2, 4, 12e3], ['R', 2, 5, 4.7e3], ['C', 5, 4, 18e-9]]);
  // 1 入口, 2 TONE の上, 3 中ほど, 4 下, 5 LEVEL の中ほど, 6 C12 の先, 7 Q1 のベース
  const last = new Net(rate, 7, [['V', 1, 1], ['C', 1, 2, 33e-9], ...pots(2, 3, 4, 5), ['C', 4, 0, 22e-9], ['C', 5, 6, 1e-6], ['R', 6, 0, 500e3], ['C', 6, 7, 10e-6], ['R', 7, 0, 100e3]]);
  const turns = [turner(first, ['drive'], (k) => first.set('drive', 100e3 * audio(k.drive))), turner(last, ['tone', 'level'], (k) => turnPots(last, even(k.tone), even(k.level)))];
  return { nets: { enter, first, second, lift, shape, last }, turn(k) { for (const t of turns) t(k); }, run: (v) => LAST * last.run(rails(shape.run(rails(lift.run(second.run(first.run(enter.run(v)))))))) };
}

/* ----- BD-2 ----- */
/** FET 2つと PNP で組んだオペアンプ。4pF は PNP の中のコンデンサ（データシート）。at = 節点: ＋, −, ドレイン, 共通のソース, 8V, 出口 */
const discrete = ([plus, minus, drain, tail, top, out], small) => [['V', top, 1, 8], ['J', plus, drain, tail], ['J', minus, top, tail], ['R', tail, 0, 4.7e3], ['R', top, drain, 2.2e3], ['Q', drain, out, top], ['R', out, 0, 2.2e3], ['C', drain, out, small + 4e-12]];
function bd2(rate) {
  // 入口のバッファ Q3。1 入口, 2 R18 の先, 3 ゲート, 4・5 ソース, 6 切り替えの FET, 7 Q10 のゲート
  const enter = new Net(rate, 7, [['V', 1, 1], ['R', 1, 2, 10e3], ['C', 2, 3, 47e-9], ['R', 3, 0, 1e6], ['B', 3, 4, NEARLY], ['R', 4, 5, SOFT], ['C', 5, 6, 10e-6], ['R', 6, 0, 50e3], ['C', 6, 7, 0.1e-6], ['R', 7, 0, 220e3]]);
  // 増幅1と、その先の音色・ダイオード。1 Q10 のゲート, 2 Q11 のゲート, 3 ドレイン, 4 ソース, 5 8V, 6 出口, 7 C22, 8 GAIN, 9 C26 の先, 10 ダイオード, 11 R38 の先, 12 R51 の上, 13 Q14 のゲート
  const first = new Net(rate, 13, [['V', 1, 1], ['V', 1, 1, 8], ...discrete([1, 2, 3, 4, 5, 6], 47e-12), ['R', 2, 7, 1.5e3], ['C', 7, 0, 0.15e-6], ['C', 2, 6, 47e-12], ['R', 2, 8, 22e3], ['R', 8, 6, 38e3, 'gain'],
    ['C', 6, 9, 220e-12], ['R', 9, 10, 330e3], ['R', 6, 11, 100e3], ['C', 11, 10, 0.1e-6], ['C', 11, 12, 47e-9], ['R', 10, 12, 1e6], ['R', 12, 0, 15e3], ['D', 10, 0, row(SMALL, 2)], ['C', 10, 13, 2.2e-9], ['R', 13, 0, 1e6]]);
  // 増幅2 と TONE・LEVEL。9 R26 の先, 10 TONE の上, 11 中ほど, 12 下, 13 LEVEL の中ほど, 14 IC1 の＋
  const second = new Net(rate, 14, [['V', 1, 1], ['V', 1, 1, 8], ...discrete([1, 2, 3, 4, 5, 6], 100e-12), ['R', 2, 7, 2.2e3], ['C', 7, 0, 1e-6], ['C', 2, 6, 100e-12], ['R', 2, 8, 33e3], ['R', 8, 6, 38e3, 'gain'],
    ['R', 6, 9, 5.6e3], ['C', 6, 9, 6.8e-9], ['C', 9, 0, 5.6e-9], ['C', 9, 10, 18e-9], ...pots(10, 11, 12, 13), ['C', 12, 0, 18e-9], ['C', 13, 14, 47e-9], ['R', 14, 0, 470e3]]);
  // IC1 と、Q7 で作ったコイル。強く弾くと Q7 の電流が足りなくなり、コイルとして働かなくなる。Q7 は NPN なので、電圧の向きをすべて逆にして PNP として解く。1 ＋, 2 −, 3 出口, 4 C9 の先, 5 Q7 のベース, 6 エミッタ, 7 コレクタ（8V）
  const lift = new Net(rate, 3, [['V', 1, 1], ['O', 1, 2, 3], ['R', 2, 3, 6.8e3], ['C', 2, 3, 2.2e-9], ['C', 2, 4, 56e-9], ['R', 4, 6, 1.2e3], ['C', 4, 5, 56e-9], ['V', 5, 470e3, -4], ['Q', 5, 7, 6], ['R', 6, 0, 10e3], ['V', 7, 1, -8]]);
  const turns = [turner(first, ['drive'], (k) => first.set('gain', 250e3 * audio(k.drive))), turner(second, ['drive', 'tone', 'level'], (k) => { second.set('gain', 250e3 * audio(k.drive)); turnPots(second, even(k.tone), audio(k.level)); })];
  // ゲートは 4V。入口の2つの電圧（音と 8V）を、同じ抵抗で半分ずつ足している
  return { nets: { enter, first, second, lift }, turn(k) { for (const t of turns) t(k); }, run: (v) => LAST * rails(-lift.run(-second.run(2 * first.run(2 * enter.run(v))))) };
}

export const PEDALS = { od3, bd2 };
/** はじめのつまみ。3つとも真ん中（pedal_model.js と同じ） */
export const KNOBS = { level: 0.5, tone: 0.5, drive: 0.5 };
/** つまみ { level, tone, drive }（0〜1。BD-2 の GAIN も drive）。run(入力の電圧) → 出口の電圧 */
export function createPedal(kind, knobs, rate) { const pedal = PEDALS[kind](rate); pedal.turn({ ...KNOBS, ...knobs }); return pedal; }

/* ----- 速さを2倍にして解く（歪みで出る高い倍音が、聞こえる音に折り返さないように） ----- */
const OVER = 2, TAPS = 32, SPAN = OVER * TAPS;
const WINDOW = (() => {
  const h = new Float64Array(SPAN).map((_, i) => { const t = (i - (SPAN - 1) / 2) / OVER * 0.9, a = 2 * PI * i / (SPAN - 1); return (t ? Math.sin(PI * t) / (PI * t) : 1) * (0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a)); });
  const sum = h.reduce((a, b) => a + b);
  return h.map((v) => v / sum);
})();
const FADE = 0.02; // 踏んでから切り替わる時間（秒）。実物は 1MΩ と 0.047μF で FET をゆっくり開け閉めする
/** rate = 元の速さ。process(input, output) は同じ長さの Float32Array */
export function createProcessor(kind, knobs, rate, on = true) {
  let pedal = createPedal(kind, knobs, rate * OVER), at = 0, to = 0, mix = on ? 1 : 0, want = mix;
  const past = new Float64Array(TAPS * 2), fine = new Float64Array(SPAN * 2), step = 1 / (FADE * rate * OVER), through = NEARLY * LAST;
  return {
    get pedal() { return pedal; },
    turn: (next, down = true) => { want = down ? 1 : 0; pedal.turn({ ...KNOBS, ...next }); },
    process(input, output) {
      for (let n = 0; n < output.length; n++) {
        past[at] = past[at + TAPS] = input ? input[n] : 0;
        at = (at + 1) % TAPS;
        for (let p = 0; p < OVER; p++) {
          let u = 0;
          for (let i = 0; i < TAPS; i++) u += past[at + i] * WINDOW[(TAPS - 1 - i) * OVER + p];
          u *= OVER;
          mix = want > mix ? min(1, mix + step) : max(want, mix - step);
          const y = mix > 0 ? mix * pedal.run(u) + (1 - mix) * through * u : through * u; // 踏んでいない間は、歪みを計算しない
          fine[to] = fine[to + SPAN] = y;
          to = (to + 1) % SPAN;
        }
        let y = 0;
        for (let i = 0; i < SPAN; i++) y += fine[to + i] * WINDOW[i];
        output[n] = y;
      }
    },
  };
}

/*
 * ----- AudioWorklet として動くとき -----
 * { kind: 'od3' | 'bd2', knobs: { level, tone, drive }, on, scale } を受け取る。scale = 入力の大きさをピックアップの電圧にする倍率（アンプへ送る値と同じ）。
 * 出口は scale で割って戻すので、後ろのアンプには今までと同じ scale を送ればよい
 */
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('isim-pedal', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.made = null; this.kind = ''; this.scale = 1; this.quiet = 0; this.input = new Float32Array(128);
      this.make = () => { this.made = createProcessor(this.kind, this.knobs, sampleRate, this.on); };
      this.port.onmessage = ({ data }) => {
        this.scale = data.scale || 1; this.knobs = data.knobs; this.on = data.on !== false;
        if (data.kind !== this.kind) { this.kind = data.kind; this.make(); this.quiet = 0; } else this.made.turn(data.knobs, this.on);
      };
    }
    process(inputs, outputs) {
      const out = outputs[0][0], from = inputs[0]?.[0];
      if (!this.made) { if (from) out.set(from); return true; }
      if (this.input.length !== out.length) this.input = new Float32Array(out.length);
      let loud = false;
      for (let i = 0; i < out.length; i++) { const v = from ? from[i] * this.scale : 0; this.input[i] = v; if (v > 1e-5 || v < -1e-5) loud = true; }
      this.quiet = loud ? 0 : this.quiet + out.length;
      if (this.quiet >= 2 * sampleRate) return true; // 音が無くなって2秒たったら、解くのを休む（電池のため）
      this.made.process(this.input, out);
      if (!Number.isFinite(out[out.length - 1])) { out.fill(0); this.make(); } // 計算が壊れたら作り直す
      for (let i = 0; i < out.length; i++) out[i] /= this.scale;
      return true;
    }
  });
}
