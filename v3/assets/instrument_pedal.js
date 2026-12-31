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
 * FET 2SK184（GR）: Toshiba のデータシートは、ゲートが 0V のとき 2.6〜6.5mA・傾き 15mS（代表値）→ 4.5mA、0.6V で切れるとする（JC-120 と同じ値）
 * PNP 2SA1048・2SA1335（GR）: 電流の増幅は 200〜400 倍 → 300 倍。1mA で 0.62V になる値（推定）
 * ダイオード 1SS133: 同じ小信号用の 1N4148 の値で代用（推定）。1N4004 は、広く使われている SPICE の値
 */
const HEAT = 0.02585; // 27℃ の kT/q（V）
const FET = { idss: 4.5e-3, off: 0.6, tilt: 0.01 };
const PNP = { is: 3.8e-14, vt: HEAT, beta: 300, back: 5 };
const SMALL = { is: 2.5e-9, vt: 1.8 * HEAT };
const RECTIFIER = { is: 76.9e-12, vt: 1.45 * HEAT };
/** 同じダイオードを n 本、縦につないだ物 */
const row = (d, n) => ({ is: d.is, vt: d.vt * n });
const CHIP = 3; // オペアンプ M5218 の出口が 4V から動ける幅（V）。電源 8V から、両側 1V ずつを引いた（推定）
const rails = (v) => max(-CHIP, min(CHIP, v));

/* ----- 毎コマ解く所 -----
 * instrument_pedal.c を WebAssembly にした物（php v3/tests/build_amp.php が書く）。網1つに1つずつ読み込む。大きさは C の enum と同じ
 */
/*CORE 6306c0ee1bc01fe9*/const CORE = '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';/*END*/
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
/** A カーブ */
const audio = (x) => (30 ** x - 1) / 29;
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
  // 増幅1。1 Q10 のソース, 2 C30 の先, 3 R48, 4 C31, 5 Q13 のゲート, 6 D9・D12 の先, 7 Q13 のドレイン, 8 共通のソース, 9 5V, 10 Q14 のゲート, 11 C33, 12 VR1, 13 出口
  const first = new Net(rate, 13, [['V', 1, SOFT], ['C', 1, 2, 1e-6], ['R', 2, 3, 10e3], ['R', 3, 5, 10e3], ['C', 2, 5, 10e-9], ['R', 3, 4, 3.3e3], ['C', 4, 0, 56e-9],
    ['D', 5, 6, SMALL], ['R', 5, 6, 1e9], ['C', 6, 0, 1e-6], ['V', 9, 1, 5], ['R', 9, 5, 220e3], ['R', 5, 0, 220e3],
    ['J', 5, 7, 8], ['J', 10, 9, 8], ['R', 8, 0, 6.8e3], ['R', 9, 7, 2.7e3], ['Q', 7, 13, 9], ['R', 13, 0, 2.7e3],
    ['R', 10, 11, 470], ['C', 11, 0, 470e-9], ['R', 10, 12, 3.3e3], ['R', 12, 13, 15e3, 'drive'], ['D', 10, 13, SMALL]]);
  // 増幅2。ダイオードと FET の中のコンデンサ（52pF・3pF・13pF、推定）も、高い音を削るので入れる。1 入口, 2 C23, 3 Q15 のゲート, 4 D6・D7 の先, 5 ドレイン, 6 ソース, 7 C35, 8 R26 の先, 9 C15, 10 U1A の＋
  const second = new Net(rate, 10, [['V', 1, 1], ['C', 1, 2, 56e-9], ['R', 2, 3, 100e3], ['R', 3, 0, 33e3], ['C', 3, 0, 1.2e-9], ['D', 3, 4, RECTIFIER], ['R', 3, 4, 1e9], ['C', 4, 5, 470e-9],
    ['J', 3, 5, 6], ['C', 3, 5, 3e-12], ['C', 3, 6, 13e-12], ['C', 3, 4, 52e-12], ['V', 5, 10e3, 5], ['R', 6, 0, 2.2e3], ['R', 6, 7, 1e3], ['C', 7, 0, 10e-6], ['R', 5, 8, 4.7e3], ['C', 8, 0, 12e-9], ['C', 8, 9, 1e-6], ['R', 9, 10, 47e3], ['R', 10, 0, 150e3]]);
  // オペアンプ U1A（7.8倍）と U1B（高い音の形）
  const lift = new Net(rate, 3, [['V', 1, 1], ['O', 1, 2, 3], ['R', 2, 3, 6.8e3], ['R', 2, 4, 1e3], ['C', 4, 0, 10e-6]]);
  const shape = new Net(rate, 4, [['V', 1, 1], ['R', 1, 2, 12e3], ['C', 1, 3, 6.8e-9], ['R', 3, 2, 4.7e3], ['O', 0, 2, 4], ['R', 2, 4, 12e3], ['R', 2, 5, 4.7e3], ['C', 5, 4, 18e-9]]);
  // 1 入口, 2 TONE の上, 3 中ほど, 4 下, 5 LEVEL の中ほど, 6 C12 の先, 7 Q1 のベース
  const last = new Net(rate, 7, [['V', 1, 1], ['C', 1, 2, 33e-9], ...pots(2, 3, 4, 5), ['C', 4, 0, 22e-9], ['C', 5, 6, 1e-6], ['R', 6, 0, 500e3], ['C', 6, 7, 10e-6], ['R', 7, 0, 100e3]]);
  const turns = [turner(first, ['drive'], (k) => first.set('drive', 100e3 * audio(k.drive))), turner(last, ['tone', 'level'], (k) => turnPots(last, k.tone, k.level))];
  return { nets: { enter, first, second, lift, shape, last }, turn(k) { for (const t of turns) t(k); }, run: (v) => LAST * last.run(rails(shape.run(rails(lift.run(second.run(first.run(enter.run(v)))))))) };
}

/* ----- BD-2 ----- */
/** FET 2つと PNP で組んだオペアンプ。at = 節点: ＋, −, ドレイン, 共通のソース, 8V, 出口 */
const discrete = ([plus, minus, drain, tail, top, out], small) => [['V', top, 1, 8], ['J', plus, drain, tail], ['J', minus, top, tail], ['R', tail, 0, 4.7e3], ['R', top, drain, 2.2e3], ['Q', drain, out, top], ['R', out, 0, 2.2e3], ['C', drain, out, small]];
function bd2(rate) {
  // 入口のバッファ Q3。1 入口, 2 R18 の先, 3 ゲート, 4・5 ソース, 6 切り替えの FET, 7 Q10 のゲート
  const enter = new Net(rate, 7, [['V', 1, 1], ['R', 1, 2, 10e3], ['C', 2, 3, 47e-9], ['R', 3, 0, 1e6], ['B', 3, 4, NEARLY], ['R', 4, 5, SOFT], ['C', 5, 6, 10e-6], ['R', 6, 0, 50e3], ['C', 6, 7, 0.1e-6], ['R', 7, 0, 220e3]]);
  // 増幅1と、その先の音色・ダイオード。1 Q10 のゲート, 2 Q11 のゲート, 3 ドレイン, 4 ソース, 5 8V, 6 出口, 7 C22, 8 GAIN, 9 C26 の先, 10 ダイオード, 11 R38 の先, 12 R51 の上, 13 Q14 のゲート
  const first = new Net(rate, 13, [['V', 1, 1], ['V', 1, 1, 8], ...discrete([1, 2, 3, 4, 5, 6], 47e-12), ['R', 2, 7, 1.5e3], ['C', 7, 0, 0.15e-6], ['C', 2, 6, 47e-12], ['R', 2, 8, 22e3], ['R', 8, 6, 38e3, 'gain'],
    ['C', 6, 9, 220e-12], ['R', 9, 10, 330e3], ['R', 6, 11, 100e3], ['C', 11, 10, 0.1e-6], ['C', 11, 12, 47e-9], ['R', 10, 12, 1e6], ['R', 12, 0, 15e3], ['D', 10, 0, row(SMALL, 2)], ['C', 10, 13, 2.2e-9], ['R', 13, 0, 1e6]]);
  // 増幅2 と TONE・LEVEL。9 R26 の先, 10 TONE の上, 11 中ほど, 12 下, 13 LEVEL の中ほど, 14 IC1 の＋
  const second = new Net(rate, 14, [['V', 1, 1], ['V', 1, 1, 8], ...discrete([1, 2, 3, 4, 5, 6], 100e-12), ['R', 2, 7, 2.2e3], ['C', 7, 0, 1e-6], ['C', 2, 6, 100e-12], ['R', 2, 8, 33e3], ['R', 8, 6, 38e3, 'gain'],
    ['R', 6, 9, 5.6e3], ['C', 6, 9, 6.8e-9], ['C', 9, 0, 5.6e-9], ['C', 9, 10, 18e-9], ...pots(10, 11, 12, 13), ['C', 12, 0, 18e-9], ['C', 13, 14, 47e-9], ['R', 14, 0, 470e3]]);
  // IC1 と、Q7 で作ったコイル。1 ＋, 2 −, 3 出口, 4 C9 の先, 5 Q7 のベース, 6・7 エミッタ
  const lift = new Net(rate, 3, [['V', 1, 1], ['O', 1, 2, 3], ['R', 2, 3, 6.8e3], ['C', 2, 3, 2.2e-9], ['C', 2, 4, 56e-9], ['R', 4, 7, 1.2e3], ['C', 4, 5, 56e-9], ['R', 5, 0, 470e3], ['B', 5, 6, 1], ['R', 6, 7, 75], ['R', 5, 7, 75 * 300], ['R', 7, 0, 10e3]]);
  const turns = [turner(first, ['drive'], (k) => first.set('gain', 250e3 * audio(k.drive))), turner(second, ['drive', 'tone', 'level'], (k) => { second.set('gain', 250e3 * audio(k.drive)); turnPots(second, k.tone, audio(k.level)); })];
  // ゲートは 4V。入口の2つの電圧（音と 8V）を、同じ抵抗で半分ずつ足している
  return { nets: { enter, first, second, lift }, turn(k) { for (const t of turns) t(k); }, run: (v) => LAST * rails(lift.run(second.run(2 * first.run(2 * enter.run(v))))) };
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
