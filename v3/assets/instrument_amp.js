/* =====================================================================
 *  assets/instrument_amp.js — 楽器の音: アンプの回路を解く
 * =====================================================================
 *  全部の弦を混ぜた後の電圧を入れると、スピーカーから出る音になる。歪みは、和音を混ぜた後でないと実物と違う。
 *   1. プリアンプ   12AX7 の1段ずつを、抵抗とコンデンサの回路のまま解く。真空管は Koren の式、グリッドに流れる電流も解く
 *   2. トーン回路   抵抗・コンデンサ・つまみの回路（Fender・Marshall・Vox の形）
 *   3. 位相反転     2本の 12AX7。出力管のグリッドと結合コンデンサ、スピーカーからの帰還も同じ回路で解く
 *   4. 出力段       出力管2本ずつのプッシュプル + 出力トランス（鉄心の飽和）+ スピーカー。電源の電圧は大きい音で下がる
 *   5. スピーカー   コーンの重さ・ばね・コイルを電気の部品に置き換え、コーンの加速度を音にする
 *  JC だけは真空管を使わない（オペアンプとトランジスタ）。
 *  画面では AudioWorklet として動かす（最後の部分。読み込みは instrument_play.js）。ほかのファイルは import しない。
 *  tests/instrument_amp.test.mjs は、普通のモジュールとして読んで確かめる。
 *  Koren「Improved vacuum tube models for SPICE simulations」https://normankoren.com/Audio/Tubemodspice_article.html
 * ===================================================================== */
const { PI, exp, log, sqrt, atan, abs, max, min } = Math;

/* ----- 真空管 -----
 * 12AX7・6L6GC・6550 は Koren の表の値。
 * ほかは表に無いので、式の形は一般に出回っている値を使い、データシートの動作点の電流に合わせた:
 *   EL34  250V・−12.2V で 100mA、μ(g2g1) 11（Philips のデータシート）
 *   EL84  250V・−7.3V で 48mA、μ(g2g1) 19（Philips のデータシート）
 *   12AT7 250V・−2V で 10mA、μ 60 ／ 12AY7 250V・−4V で 3mA、μ 44
 */
export const TUBES = {
  '12AX7': { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300 },
  '12AT7': { mu: 60, ex: 1.35, kg1: 591, kp: 300, kvb: 300 },
  '12AY7': { mu: 44, ex: 1.4, kg1: 1511, kp: 300, kvb: 300 },
  '6L6GC': { mu: 8.7, ex: 1.35, kg1: 1460, kg2: 4500, kp: 48, kvb: 12 },
  6550: { mu: 7.9, ex: 1.35, kg1: 890, kg2: 4800, kp: 60, kvb: 24 },
  EL34: { mu: 11, ex: 1.35, kg1: 737, kg2: 4200, kp: 60, kvb: 24 },
  EL84: { mu: 19, ex: 1.35, kg1: 686, kg2: 4500, kp: 152, kvb: 18 },
};
const softplus = (x) => (x > 30 ? x : log(1 + exp(x)));

/* 累乗と指数は重いので、最初に表を作っておき、間は直線でつなぐ */
function table(from, to, size, f) {
  const step = (to - from) / size, v = new Float64Array(size + 2);
  for (let i = 0; i <= size + 1; i++) v[i] = f(from + i * step);
  return { from, inv: 1 / step, size, v };
}
const tables = new Map(); // 真空管の ex → 表
function powers(ex) {
  if (!tables.has(ex)) tables.set(ex, {
    soft: table(-20, 80, 8000, (x) => softplus(x) ** ex), // ln(1 + e^x) の ex 乗
    volt: table(0, 800, 8000, (x) => x ** ex),
  });
  return tables.get(ex);
}

/** 三極管の板の電流と、その傾き。out[0] = I, out[1] = dI/dVg, out[2] = dI/dVp（電圧はカソードから） */
export function triode(t, vg, vp, out) {
  if (vp <= 0) { out[0] = out[1] = out[2] = 0; return out; }
  const s = sqrt(t.kvb + vp * vp), arg = t.kp * (1 / t.mu + vg / s);
  if (arg < -19) { out[0] = out[1] = out[2] = 0; return out; }
  const { soft, volt } = t.table || (t.table = powers(t.ex));
  if (!t.scale) t.scale = 2 / t.kg1 / t.kp ** t.ex;
  // I = 2/kg1 × (vp/kp)^ex × ln(1+e^arg)^ex
  let p = (arg - soft.from) * soft.inv; let i = min(p | 0, soft.size); const b = soft.v[i] + (soft.v[i + 1] - soft.v[i]) * (p - i), db = (soft.v[i + 1] - soft.v[i]) * soft.inv;
  p = (min(vp, 800) - volt.from) * volt.inv; i = p | 0; const a = volt.v[i] + (volt.v[i + 1] - volt.v[i]) * (p - i), da = (volt.v[i + 1] - volt.v[i]) * volt.inv;
  const c = t.scale;
  out[0] = c * a * b;
  out[1] = c * a * db * t.kp / s;
  out[2] = c * (da * b - a * db * t.kp * vg * vp / (s * s * s));
  return out;
}
/** 五極管（ビーム管）の板の電流。vg2 = 2番目のグリッド */
export function pentode(t, vg, vp, vg2) {
  if (vp <= 0 || vg2 <= 0) return 0;
  const arg = t.kp * (1 / t.mu + vg / vg2);
  if (arg < -19) return 0;
  const { soft, volt } = t.table || (t.table = powers(t.ex));
  if (!t.scale) t.scale = 2 / t.kg1 / t.kp ** t.ex;
  let p = (arg - soft.from) * soft.inv; let i = min(p | 0, soft.size); const b = soft.v[i] + (soft.v[i + 1] - soft.v[i]) * (p - i);
  p = min(vg2, 800) * volt.inv; i = p | 0; const a = volt.v[i] + (volt.v[i + 1] - volt.v[i]) * (p - i);
  const x = vp / t.kvb, turn = x > 1 ? PI / 2 - 1 / x * (1 - 0.2854 / (x * x + 0.5)) : atan(x); // atan の近似（誤差 1% 未満）
  return t.scale * a * b * turn;
}
// グリッドがカソードより高くなると流れる電流（A）。結合コンデンサに電気がたまり、歪みの形と戻り方が変わる
const GRID = { k: 6e-4, soft: 0.12 };
const gridTable = table(-20, 80, 8000, (x) => softplus(x) ** 1.5);
const GRID_A = GRID.k * GRID.soft ** 1.5;
function gridCurrent(v, out) {
  const p = (v / GRID.soft - gridTable.from) * gridTable.inv;
  if (p <= 0) { out[0] = out[1] = 0; return out; }
  const i = min(p | 0, gridTable.size), d = gridTable.v[i + 1] - gridTable.v[i];
  out[0] = GRID_A * (gridTable.v[i] + d * (p - i));
  out[1] = GRID_A * d * gridTable.inv / GRID.soft;
  return out;
}

/* ----- 回路を解く -----
 * 節点の電圧を1コマずつ解く（台形則）。0 はアース。電源と入力は「抵抗を通してつないだ電圧」にする。
 * 抵抗・コンデンサ・コイルの行列は最初に1度だけ逆にしておく。毎コマ解き直すのは、真空管の電流だけ
 *（真空管の足の電圧 v = p − K × i(v) をニュートン法で解く。p は電流が無いときの電圧）
 */
export class Circuit {
  constructor(size, parts, rate) {
    this.n = size; this.dt = 1 / rate;
    this.res = []; this.caps = []; this.inds = []; this.sources = [];
    const ports = [], devices = [];
    for (const [type, ...args] of parts) {
      if (type === 'R') this.res.push({ a: args[0], b: args[1], v: args[2], name: args[3] });
      else if (type === 'C') this.caps.push({ a: args[0], b: args[1], v: args[2], u: 0, i: 0 });
      else if (type === 'L') this.inds.push({ a: args[0], b: args[1], v: args[2], u: 0, i: 0 });
      else if (type === 'V') this.sources.push({ a: args[0], r: args[1], v: args[2], name: args[3] });
      else if (type === 'T') { // グリッド, 板, カソード
        const [g, p, k, tube] = args;
        devices.push({ at: ports.length, t: TUBES[tube || '12AX7'] });
        ports.push([g, k], [p, k]);
      } else if (type === 'G') { devices.push({ at: ports.length }); ports.push([args[0], args[1]]); }
    }
    this.ports = ports; this.devices = devices;
    const m = ports.length;
    this.inv = new Float64Array(size * size);
    this.hd = new Float64Array(size * m); // 足に電流が流れたときの節点の動き
    this.K = new Float64Array(m * m);
    this.J = new Float64Array(m * m); this.M = new Float64Array(m * (m + 2));
    this.v = new Float64Array(m); this.p = new Float64Array(m); this.i = new Float64Array(m);
    this.b = new Float64Array(size + 1); this.x = new Float64Array(size + 1); // 0 番はアース
    this.tube = [0, 0, 0]; this.grid = [0, 0];
    this.factor();
  }
  /** 線形の部品だけの行列の逆。dc = コンデンサは切れ、コイルはつながっているとする */
  matrix(dc) {
    const n = this.n, A = Array.from({ length: n }, (_, r) => Float64Array.from({ length: n * 2 }, (__, c) => (c === n + r ? 1 : 0)));
    const add = (a, b, g) => {
      if (a) A[a - 1][a - 1] += g;
      if (b) A[b - 1][b - 1] += g;
      if (a && b) { A[a - 1][b - 1] -= g; A[b - 1][a - 1] -= g; }
    };
    for (const r of this.res) add(r.a, r.b, 1 / r.v);
    for (const s of this.sources) add(s.a, 0, 1 / s.r);
    for (const c of this.caps) add(c.a, c.b, dc ? 1e-12 : 2 * c.v / this.dt);
    for (const l of this.inds) add(l.a, l.b, dc ? 1e3 : this.dt / (2 * l.v));
    for (let c = 0; c < n; c++) {
      let best = c;
      for (let r = c + 1; r < n; r++) if (abs(A[r][c]) > abs(A[best][c])) best = r;
      [A[c], A[best]] = [A[best], A[c]];
      const d = 1 / A[c][c];
      for (let q = c; q < n * 2; q++) A[c][q] *= d;
      for (let r = 0; r < n; r++) {
        const f = A[r][c];
        if (r === c || f === 0) continue;
        for (let q = c; q < n * 2; q++) A[r][q] -= f * A[c][q];
      }
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) this.inv[r * n + c] = A[r][n + c];
    const { ports, inv, hd, K } = this, m = ports.length, z = (r, c) => (r && c ? inv[(r - 1) * n + c - 1] : 0);
    for (let r = 0; r < n; r++) ports.forEach(([a, b], q) => { hd[r * m + q] = z(r + 1, a) - z(r + 1, b); });
    ports.forEach(([a, b], r) => { for (let q = 0; q < m; q++) K[r * m + q] = (a ? hd[(a - 1) * m + q] : 0) - (b ? hd[(b - 1) * m + q] : 0); });
  }
  /** つまみを回したときは、部品の値を変えてからこれを呼ぶ。コンデンサの電気は残る */
  factor() { this.matrix(false); }
  set(name, v) { for (const r of this.res) if (r.name === name) r.v = max(1, v); }
  source(name) { return this.sources.find((s) => s.name === name); }
  node(a) { return this.x[a]; }
  /**
   * 真空管の足の電圧 v を解く。damp = 1回に動かしてよい電圧、near = 合ったとみなす差（V）。
   * 直した後の電流は傾きから足す（動きが小さければ、もう一度真空管の式を計算しない）
   */
  newton(damp, turns, near) {
    const { devices, K, J, M, v, p, i, tube, grid, extra } = this, m = p.length, w = extra ? m + 2 : m + 1;
    for (let turn = 0; turn < turns; turn++) {
      for (let d = 0; d < devices.length; d++) {
        const { at, t } = devices[d];
        gridCurrent(v[at], grid);
        i[at] = grid[0]; J[at * m + at] = grid[1];
        if (!t) continue;
        triode(t, v[at], v[at + 1], tube);
        i[at + 1] = tube[0]; J[(at + 1) * m + at] = tube[1]; J[(at + 1) * m + at + 1] = tube[2];
      }
      // (1 + K J) Δ = p − v − K i
      for (let r = 0; r < m; r++) {
        let e = p[r] - v[r];
        for (let c = 0; c < m; c++) e -= K[r * m + c] * i[c];
        M[r * w + m] = e;
        if (extra) M[r * w + m + 1] = extra[r];
      }
      for (let r = 0; r < m; r++) {
        for (let d = 0; d < devices.length; d++) { // J は真空管ごとの小さい四角にしか値が無い
          const { at, t } = devices[d], a = r * w + at;
          if (!t) { M[a] = (r === at ? 1 : 0) + K[r * m + at] * J[at * m + at]; continue; }
          const k0 = K[r * m + at], k1 = K[r * m + at + 1], n = (at + 1) * m + at;
          M[a] = (r === at ? 1 : 0) + k0 * J[at * m + at] + k1 * J[n];
          M[a + 1] = (r === at + 1 ? 1 : 0) + k1 * J[n + 1];
        }
      }
      for (let c = 0; c < m; c++) for (let r = c + 1; r < m; r++) {
        const f = M[r * w + c] / M[c * w + c];
        if (f === 0) continue;
        for (let q = c; q < w; q++) M[r * w + q] -= f * M[c * w + q];
      }
      let moved = 0;
      for (let r = m - 1; r >= 0; r--) {
        let s = M[r * w + m];
        for (let c = r + 1; c < m; c++) s -= M[r * w + c] * M[c * w + m];
        M[r * w + m] = s /= M[r * w + r];
        const step = s > damp ? damp : s < -damp ? -damp : s;
        M[r * w + m] = step;
        v[r] += step;
        if (step > moved) moved = step; else if (-step > moved) moved = -step;
        if (extra) { // 同じ式で、「p が extra だけ動いたときの v の動き」も解く
          let t = M[r * w + m + 1];
          for (let c = r + 1; c < m; c++) t -= M[r * w + c] * M[c * w + m + 1];
          M[r * w + m + 1] = t / M[r * w + r];
        }
      }
      for (let d = 0; d < devices.length; d++) {
        const { at, t } = devices[d], s0 = M[at * w + m];
        i[at] += J[at * m + at] * s0;
        if (t) i[at + 1] += J[(at + 1) * m + at] * s0 + J[(at + 1) * m + at + 1] * M[(at + 1) * w + m];
      }
      if (moved < near * 30) break;
    }
  }
  /** 電流が無いときの節点の電圧 */
  linear() {
    const { b, x, inv, n, dt, sources, caps, inds } = this;
    b.fill(0);
    for (let q = 0; q < sources.length; q++) { const s = sources[q]; b[s.a] += s.v / s.r; }
    for (let q = 0; q < caps.length; q++) { const c = caps[q], h = 2 * c.v / dt * c.u + c.i; b[c.a] += h; b[c.b] -= h; }
    for (let q = 0; q < inds.length; q++) { const l = inds[q], h = l.i + dt / (2 * l.v) * l.u; b[l.a] -= h; b[l.b] += h; }
    for (let r = 0; r < n; r++) { let s = 0; for (let c = 0; c < n; c++) s += inv[r * n + c] * b[c + 1]; x[r + 1] = s; }
  }
  /** 解けた電圧で、コンデンサとコイルの状態を進める */
  advance() {
    const { x, dt, caps, inds } = this;
    for (let q = 0; q < caps.length; q++) { const c = caps[q], u = x[c.a] - x[c.b]; c.i = 2 * c.v / dt * (u - c.u) - c.i; c.u = u; }
    for (let q = 0; q < inds.length; q++) { const l = inds[q], u = x[l.a] - x[l.b]; l.i += dt / (2 * l.v) * (u + l.u); l.u = u; }
  }
  /** 足の電圧の「電流が無いとき」を作り、解いて、節点に戻す */
  tubes(damp, turns, near) {
    const { ports, devices, x, p, i, hd, n } = this, m = p.length;
    if (!devices.length) return;
    for (let q = 0; q < m; q++) p[q] = x[ports[q][0]] - x[ports[q][1]];
    this.newton(damp, turns, near);
    for (let r = 0; r < n; r++) { let s = 0; for (let q = 0; q < m; q++) s += hd[r * m + q] * i[q]; x[r + 1] -= s; }
  }
  /**
   * 電源 source の電圧が 1V 変わると節点がどれだけ動くかを、今の真空管の傾きで求められるようにする。
   * tubes の後で moved(節点) を呼ぶ
   */
  watch(source) {
    const { n, inv, ports, devices } = this, m = ports.length;
    this.lift = Float64Array.from({ length: n + 1 }, (_, r) => (r ? inv[(r - 1) * n + source.a - 1] / source.r : 0));
    this.extra = Float64Array.from(ports, ([a, b]) => this.lift[a] - this.lift[b]);
    this.turned = new Float64Array(m); // 足の電流の動き
    for (const d of devices) if (d.t) d.pair = true;
  }
  sense() {
    const { devices, J, M, turned } = this, m = turned.length, w = m + 2;
    for (let d = 0; d < devices.length; d++) {
      const { at, t } = devices[d], a = M[at * w + m + 1];
      turned[at] = J[at * m + at] * a;
      if (t) turned[at + 1] = J[(at + 1) * m + at] * a + J[(at + 1) * m + at + 1] * M[(at + 1) * w + m + 1];
    }
  }
  moved(node) {
    const { hd, turned, lift } = this, m = turned.length;
    let s = lift[node];
    for (let q = 0; q < m; q++) s -= hd[(node - 1) * m + q] * turned[q];
    return s;
  }
  step() { this.linear(); this.tubes(10, 6, 3e-3); this.advance(); }
  /** 音を入れる前の、落ち着いた電圧を求めて、コンデンサにためる。guess = 足の電圧の見当（parts の順） */
  settle(guess = []) {
    this.matrix(true);
    this.v.set(guess);
    for (const c of this.caps) { c.u = 0; c.i = 0; }
    for (const l of this.inds) { l.u = 0; l.i = 0; }
    const caps = this.caps, inds = this.inds;
    this.caps = []; this.inds = [];
    this.linear();
    this.tubes(2, 2000, 1e-6);
    this.caps = caps; this.inds = inds;
    for (const c of caps) c.u = this.x[c.a] - this.x[c.b];
    for (const l of inds) l.i = (this.x[l.a] - this.x[l.b]) * 1e3;
    this.factor();
  }
  /** 節点 a へ 1A 流し込んだときに、それぞれの節点が上がる電圧 */
  response(a) { const { n, inv } = this; return Float64Array.from({ length: n + 1 }, (_, r) => (r ? inv[(r - 1) * n + a - 1] : 0)); }
}

/* ----- つまみ ----- */
/** 音量のつまみ（A カーブ） */
const audio = (x) => (30 ** x - 1) / 29;

/* ----- 1段の増幅 -----
 * 節点: 1 グリッド, 2 板, 3 カソード, 4 出力, 5 入力の手前。入力は stop の抵抗（bright があれば並列のコンデンサも）を通してグリッドへ。
 * コンデンサ 2.2pF（管の中）と配線の分が高い音を削る
 */
function gainStage(rate, { tube, rp = 100e3, rk = 1.5e3, ck = 25e-6, stop = 68e3, bright = 0, leak = 1e6, cc = 22e-9, rl = 1e6, b = 300 }) {
  const parts = [['V', 5, 1e3, 0, 'in'], ['R', 5, 1, stop], ['R', 1, 0, leak], ['C', 1, 2, 2.2e-12], ['C', 1, 3, 1.6e-12], ['T', 1, 2, 3, tube], ['V', 2, rp, b], ['R', 3, 0, rk], ['C', 2, 4, cc], ['R', 4, 0, rl]];
  if (ck) parts.push(['C', 3, 0, ck]);
  if (bright) parts.push(['C', 5, 1, bright]);
  const c = new Circuit(5, parts, rate);
  c.settle([-1.5, b * 0.6]);
  const input = c.source('in');
  return { circuit: c, run(v) { input.v = v; c.step(); return c.node(4); } };
}

/* ----- トーン回路 -----
 * Fender・Marshall・Vox に共通の形。r4 = 分かれ目の抵抗、ct・cb・cm = トレブル・ベース・ミドルのコンデンサ
 * 節点: 1 入口, 2 トレブルの上, 3 出力（つまみの中ほど）, 4 分かれ目, 5 トレブルの下, 6 ベースの下, 7 ミドルの中ほど
 */
export function toneStack(rate, { rt, rb, rm, r4, ct, cb, cm, src = 1.3e3 }) {
  const c = new Circuit(7, [
    ['V', 1, src, 0, 'in'], ['C', 1, 2, ct], ['R', 2, 3, rt / 2, 'tHi'], ['R', 3, 5, rt / 2, 'tLo'], ['R', 1, 4, r4],
    ['C', 4, 5, cb], ['R', 5, 6, rb / 2, 'bass'], ['C', 4, 7, cm], ['R', 6, 7, rm / 2, 'mHi'], ['R', 7, 0, rm / 2, 'mLo'], ['R', 3, 0, 1e6],
  ], rate);
  const input = c.source('in');
  return {
    circuit: c,
    knobs(bass, mid, treble) {
      c.set('tHi', rt * (1 - treble)); c.set('tLo', rt * treble); c.set('bass', rb * audio(bass)); c.set('mHi', rm * (1 - mid)); c.set('mLo', rm * mid);
      c.factor();
    },
    run(v) { input.v = v; c.step(); return c.node(3); },
  };
}

/* ----- SVT のトーン回路 -----
 * 低音と高音が別々の枝になっている形（回路図の値）。中音は実物ではコイルを使うが、値が載っていないので 800Hz の山と谷にする（推定）
 * 節点: 1 入口, 2 ベースの上, 3 ベースの中ほど, 4 ベースの下, 5 出力, 6 トレブルの上, 7 トレブルの下
 */
export function jamesStack(rate, { src = 20e3 }) {
  const c = new Circuit(7, [
    ['V', 1, src, 0, 'in'], ['R', 1, 2, 220e3], ['R', 2, 3, 500e3, 'bHi'], ['C', 2, 3, 1e-9], ['R', 3, 4, 500e3, 'bLo'], ['C', 3, 4, 10e-9], ['R', 4, 0, 22e3],
    ['R', 3, 5, 120e3], ['C', 1, 6, 470e-12], ['R', 6, 5, 500e3, 'tHi'], ['R', 5, 7, 500e3, 'tLo'], ['C', 7, 0, 4.7e-9], ['R', 5, 0, 1e6],
  ], rate);
  const input = c.source('in');
  let middle = null;
  return {
    circuit: c,
    knobs(bass, mid, treble) {
      c.set('bHi', 1e6 * (1 - audio(bass))); c.set('bLo', 1e6 * audio(bass)); c.set('tHi', 1e6 * (1 - audio(treble))); c.set('tLo', 1e6 * audio(treble));
      c.factor();
      middle = biquad(rate, 'peak', 800, 0.8, (mid - 0.5) * 20);
    },
    run(v) { input.v = v; c.step(); return middle(c.node(5)); },
  };
}

/* ----- 位相反転と出力管のグリッド -----
 * 節点: 1 入力の手前, 2 グリッド1, 3 グリッド2, 4 共通のカソード, 5 抵抗の継ぎ目, 6 尾の下（帰還が戻る所）, 7 プレゼンス,
 *       8・9 板, 10・11 出力管のグリッド
 */
function splitter(rate, { tube, b = 400, rp1 = 82e3, rp2 = 100e3, rk = 470, cin = 22e-9, tail = 10e3, foot = 4.7e3, nfb = 100e3, presence = 0.1e-6, cc = 0.1e-6, rg = 220e3, stop = 1.5e3, bias, clamp = 0 }) {
  const parts = [
    ['V', 1, 10e3, 0, 'in'], ['C', 1, 2, cin], ['R', 2, 5, 1e6], ['R', 3, 5, 1e6], ['C', 3, 6, 0.1e-6],
    ['T', 2, 8, 4, tube], ['T', 3, 9, 4, tube], ['V', 8, rp1, b], ['V', 9, rp2, b], ['C', 8, 9, 47e-12],
    ['R', 4, 5, rk], ['R', 5, 6, tail], ['R', 6, 0, foot], ['C', 6, 7, presence], ['R', 7, 0, 5e3, 'presence'],
    ['V', 6, nfb, 0, 'nfb'], ['C', 8, 10, cc], ['C', 9, 11, cc], ['V', 10, rg + stop, bias, 'bias1'], ['V', 11, rg + stop, bias, 'bias2'], ['V', 12, 1, clamp], ['G', 10, 12], ['G', 11, 12], // 12 = 出力管のカソードの電圧
  ];
  const c = new Circuit(12, parts, rate);
  c.settle([-1.5, b * 0.5, -1.5, b * 0.5, bias - clamp, bias - clamp]);
  const input = c.source('in'), back = c.source('nfb');
  // 帰還は1コマ遅らせると発振する。今の真空管の傾きから「帰還が 1V 変わったときの動き」を出して、出力段の式と一緒に解く
  c.watch(back);
  return {
    circuit: c, a: bias, b: bias, da: 0, db: 0,
    /** speaker = 帰還の見当。何度呼んでも、コマは進まない */
    run(v, speaker) {
      input.v = v; back.v = speaker;
      c.linear(); c.tubes(10, 6, 3e-3); c.sense();
      this.a = c.x[10]; this.b = c.x[11]; this.da = c.moved(10); this.db = c.moved(11);
    },
    /** 1コマ進める。帰還の見当との差 d が小さければ傾きで足し、大きければ解き直す */
    commit(speaker) {
      const d = speaker - back.v;
      if (this.far(d)) { back.v = speaker; c.linear(); c.tubes(10, 6, 3e-3); }
      else for (let q = 1; q <= c.n; q++) c.x[q] += c.moved(q) * d;
      c.advance();
    },
    /** 帰還の差 d が、出力管のグリッドを傾きで当てにできないほど動かすか */
    far(d) { return nfb < 1e8 && abs(d) > 0.3; },
  };
}

/* ----- 出力トランスとスピーカー -----
 * すべて出力トランスの一次側（片側の巻き線）から見た値にする。n = 巻き数の比
 * 節点: 1 一次側, 2 二次側（スピーカーの端子）, 3 ボイスコイルの抵抗の先, 4 コーンの動きの電圧
 * スピーカー: re・le = コイル、res・fs・q = コーンの共振（重さは容量、ばねはコイルに置き換わる）
 */
function outputLoad(rate, { raa, ohm, lp, re, le, res, fs, q }) {
  const n2 = raa / 4 / ohm, cmes = q / (2 * PI * fs * res), lces = 1 / ((2 * PI * fs) ** 2 * cmes);
  const c = new Circuit(4, [
    ['L', 1, 0, lp / 4], ['R', 1, 0, raa * 10], ['L', 1, 2, 3e-3], // 漏れのインダクタンス
    ['R', 2, 3, re * n2], ['L', 3, 4, le * n2], ['R', 4, 0, res * n2], ['C', 4, 0, cmes / n2], ['L', 4, 0, lces * n2],
  ], rate);
  c.settle();
  const h = c.response(1), z = h[1];
  return {
    circuit: c, z, h, n: sqrt(n2), mass: c.caps.find((k) => k.a === 4),
    /** 電流が無いときの一次側の電圧を解く */
    free() { c.linear(); return c.x[1]; },
    /** 一次側へ電流 i を流し込んだ分を足して、1コマ進める */
    push(i) { for (let q = 1; q < h.length; q++) c.x[q] += h[q] * i; c.advance(); },
  };
}

/* ----- 出力段 -----
 * 2本（または2組）が交互に押し引きする。板の電圧 = 電源 ∓ 一次側の電圧 v。v はトランスとスピーカーの式と一緒に解く
 */
function powerAmp(rate, { tube, pairs, b, screen, bias, cathode, sag, raa, speaker, flux }) {
  const t = TUBES[tube], load = outputLoad(rate, { raa, ...speaker }), dt = 1 / rate;
  const lp = speaker.lp / 4;
  const idle = 2 * pairs * pentode(t, bias, b, screen);
  const raw = b + sag.r * idle * (1 + 0.06);
  let supply = b, v = 0, link = 0, vk = cathode ? idle * cathode.r : 0, drawn = idle;
  const next = { i: 0, v: 0, g1: 0, g2: 0, vs: 0, B: 0 };
  return {
    load,
    /**
     * g1・g2 = 2つのグリッドの電圧（帰還が guess のときの値）。da・db = 帰還が 1V 変わったときのグリッドの動き。
     * 返すのはスピーカーの端子の電圧（V）。何度呼んでもコマは進まない。進めるのは commit
     */
    solve(g1, g2, da = 0, db = 0, guess = 0) {
      const vs = max(0, supply - (b - screen)) - vk, B = supply - vk;
      const c = load.circuit;
      // 鉄心の飽和: 磁束が大きいと、一次側の電流が急に増える
      const over = (link / flux) ** 6 * link / lp;
      const free = load.free(); // 管の電流が無いときの v
      const at = c.x[2], per = load.h[2] / load.z; // スピーカーの端子の電圧は、v に比例して動く
      const push = (u) => {
        const d = max(-20, min(20, (at + per * (u - free)) / load.n - guess)); // 傾きで当てにできる範囲まで
        return pairs * (pentode(t, g1 + da * d - vk, B - u, vs) - pentode(t, g2 + db * d - vk, B + u, vs)) - over;
      };
      // v = free + z × i(v)。i は v が上がるほど減るので、はさみうちの付いた割線法で必ず解ける
      let u = v, h = u - free - load.z * push(u);
      let u1 = u + 1, h1 = u1 - free - load.z * push(u1);
      for (let turn = 0; turn < 12 && abs(h1) > 0.01; turn++) {
        const slope = max(0.5, (h1 - h) / (u1 - u || 1e-9));
        u = u1; h = h1;
        u1 = max(-2 * b, min(2 * b, u - h / slope)); h1 = u1 - free - load.z * push(u1);
      }
      next.i = push(u1); next.v = u1; next.g1 = g1; next.g2 = g2; next.vs = vs; next.B = B;
      return (at + per * (u1 - free)) / load.n;
    },
    commit() {
      const { i, g1, g2, vs, B } = next;
      load.push(i);
      v = next.v;
      link = (link + v * dt) * (1 - dt * 6); // 直流は巻き線の抵抗で抜ける
      drawn = pairs * (pentode(t, g1 - vk, B - v, vs) + pentode(t, g2 - vk, B + v, vs));
      supply += dt / sag.c * (max(0, raw - supply) / sag.r - drawn * 1.06);
      if (cathode) vk += dt / cathode.c * (drawn - vk / cathode.r);
    },
    get supply() { return supply; },
  };
}

/* ----- アンプ -----
 * stages = プリアンプの段（段の間の div は抵抗で分ける割合）。gain のつまみは pot の段の前、master は位相反転の前。
 * 抵抗・コンデンサ・電源の電圧は回路図の値:
 *   Twin = Fender AB763（ビブラートの列。リバーブとトレモロは無し）  JCM800 = Marshall 2203（1976）。出力管はこの図の 6550 ではなく、日本・欧州向けの EL34
 *   Bassman = Fender 5F6-A  AC30 = AC30 Top Boost の回路図  SVT = Ampeg 1972（6550）。出力管の前の段は簡単にしてある
 *   JC-120 = Roland のサービス資料（1984）。リバーブ・コーラス・Hi-Treble のつまみは無し。gain は Distortion で、0 ならダイオードは切れる
 * 出力トランス・電源の下がり方は推定。スピーカーの抵抗と共振の高さは Celestion・Jensen の公表値（箱に入れた分の上がりと、ほかの値は推定）
 * level = どのアンプでも、アンプなしと同じくらいの大きさで聞こえる倍率
 */
/*
 * スピーカーと箱。fs = 箱に入れないときの共振（Hz）、vas = コーンのばねと同じ硬さの空気の量（L）、vb = 箱の中の1本あたりの空気の量（L）、
 * path = 裏に出た音が前へ回り込む道のり（m）、back = 実物の箱（open = 背面開放、closed = 密閉）。
 * ohm・re は並列にした全体の値。fs は Jensen・Celestion の公表値を元にし、vas・vb・path・高い音の山は推定
 */
const CAB = {
  fender: { back: 'open', ohm: 4, lp: 30, re: 3.3, le: 0.3e-3, res: 25, fs: 105, q: 5, vas: 24, vb: 35, path: 0.6, peaks: [[2400, 1.4, 4], [3800, 3, 3]], top: 5500 },
  marshall: { back: 'closed', ohm: 8, lp: 25, re: 6.7, le: 0.7e-3, res: 40, fs: 75, q: 4, vas: 45, vb: 42, path: 0.74, peaks: [[2200, 1.2, 5], [3600, 2.5, 3]], top: 5000 },
  vox: { back: 'open', ohm: 8, lp: 25, re: 6.4, le: 0.4e-3, res: 45, fs: 75, q: 6, vas: 45, vb: 40, path: 0.62, peaks: [[2800, 1.5, 5], [4200, 3, 4]], top: 5000 },
  bassman: { back: 'open', ohm: 2, lp: 30, re: 1.6, le: 0.15e-3, res: 10, fs: 95, q: 4, vas: 14, vb: 17, path: 0.56, peaks: [[2000, 1.2, 4], [3500, 2.5, 2]], top: 4500 },
  svt: { back: 'closed', ohm: 4, lp: 40, re: 3.2, le: 0.3e-3, res: 16, fs: 50, q: 3, vas: 30, vb: 33, path: 0.74, peaks: [[1800, 1, 3]], top: 4200 },
  jc: { back: 'open', ohm: 8, lp: 100, re: 6.2, le: 0.4e-3, res: 45, fs: 85, q: 5, vas: 35, vb: 50, path: 0.66, peaks: [[3000, 1.5, 3]], top: 7000 },
};
/** 実物の箱の形 */
export const backOf = (kind) => CAB[kind].back;
/**
 * 箱に入れたときのスピーカー。密閉は中の空気がばねになって、共振の高さと鋭さが √(1 + vas/vb) 倍になる
 * （電気の部品では、コーンのばねのコイルが 1/(1 + vas/vb) になる）。開放は空気を閉じ込めないので、そのまま
 */
export function boxed(cab, back) {
  const stiff = back === 'closed' ? sqrt(1 + cab.vas / cab.vb) : 1;
  return { ...cab, fs: cab.fs * stiff, q: cab.q * stiff };
}
export const AMPS = {
  fender: {
    name: 'Twin', bass: false, knobs: { gain: 0.45, bass: 0.5, mid: 0.6, treble: 0.55, master: 0.5 },
    input: { b: 410, cc: 1e-6 }, tone: { rt: 250e3, rb: 250e3, rm: 10e3, r4: 100e3, ct: 250e-12, cb: 100e-9, cm: 47e-9, src: 38e3 }, toneAfter: 0,
    stages: [{}, { b: 410, rk: 820, cc: 47e-9, div: 0.5 }], pot: 1,
    splitter: { tube: '12AT7', b: 450, cin: 1e-9, nfb: 820, foot: 100, tail: 22e3, bias: -52 },
    power: { tube: '6L6GC', pairs: 2, b: 460, screen: 458, bias: -52, raa: 2000, flux: 0.9, sag: { r: 60, c: 100e-6 } },
    level: 1.12,
  },
  marshall: {
    name: 'JCM800', bass: false, knobs: { gain: 0.75, bass: 0.5, mid: 0.6, treble: 0.6, master: 0.55 },
    input: { rk: 2.7e3, ck: 0.68e-6, b: 330 }, tone: { rt: 250e3, rb: 1e6, rm: 25e3, r4: 33e3, ct: 500e-12, cb: 22e-9, cm: 22e-9 }, toneAfter: 2,
    stages: [{ rk: 2.7e3, ck: 0.68e-6 }, { rk: 10e3, ck: 0, stop: 34e3, b: 330, div: 0.68 }, { rk: 820, ck: 0, stop: 470e3, bright: 470e-12, leak: 470e3, b: 320 }], pot: 1,
    splitter: { b: 420, nfb: 100e3, foot: 4.7e3, tail: 10e3, cc: 22e-9, rg: 150e3, bias: -40 },
    power: { tube: 'EL34', pairs: 2, b: 482, screen: 478, bias: -40, raa: 1700, flux: 0.8, sag: { r: 100, c: 100e-6 } },
    level: 0.083,
  },
  vox: {
    name: 'AC30', bass: false, knobs: { gain: 0.55, bass: 0.5, mid: 0.5, treble: 0.6, master: 0.6 }, noMid: true,
    input: { rp: 220e3, b: 275, cc: 47e-9 }, tone: { rt: 1e6, rb: 1e6, rm: 10e3, r4: 100e3, ct: 50e-12, cb: 22e-9, cm: 22e-9 }, toneAfter: 1,
    stages: [{}, { rk: 1.5e3, ck: 0, b: 275, cc: 1e-6, div: 0.5 }], pot: 1,
    // 帰還なし。出力管はカソードの抵抗で自分の位置が決まり、大きい音で動く
    splitter: { b: 275, rp1: 100e3, rp2: 100e3, rk: 1.2e3, cin: 47e-9, nfb: 1e9, foot: 100, tail: 47e3, bias: 0, clamp: 10 },
    power: { tube: 'EL84', pairs: 2, b: 320, screen: 318, bias: -10, cathode: { r: 47, c: 250e-6 }, raa: 4000, flux: 0.7, sag: { r: 150, c: 100e-6 } },
    level: 0.223,
  },
  jc: { name: 'JC-120', bass: false, solid: true, knobs: { gain: 0, bass: 0.5, mid: 0.5, treble: 0.55, master: 0.2 }, tone: { rt: 250e3, rb: 250e3, rm: 10e3, r4: 100e3, ct: 150e-12, cb: 82e-9, cm: 47e-9, src: 7.8e3 }, level: 0.089 },
  svt: {
    name: 'SVT', bass: true, knobs: { gain: 0.6, bass: 0.55, mid: 0.5, treble: 0.5, master: 0.5 },
    input: { rp: 220e3, rk: 3.3e3, ck: 0, cc: 10e-9 }, tone: { james: true }, toneAfter: 1,
    stages: [{}, { rp: 47e3, rk: 4.7e3, ck: 0, cc: 10e-9 }, { rp: 220e3, rk: 8e3, ck: 0, stop: 10e3, cc: 10e-9 }], pot: 1,
    splitter: { b: 362, nfb: 2.2e3, foot: 100, tail: 22e3, bias: -47, cc: 0.1e-6 },
    power: { tube: '6550', pairs: 3, b: 660, screen: 350, bias: -47, raa: 1900, flux: 3, sag: { r: 25, c: 80e-6 } },
    level: 0.205,
  },
  bassman: {
    name: 'Bassman', bass: true, knobs: { gain: 0.6, bass: 0.55, mid: 0.6, treble: 0.5, master: 0.6 },
    input: { tube: '12AY7', rk: 820, ck: 250e-6, b: 325, stop: 34e3 }, tone: { rt: 250e3, rb: 1e6, rm: 25e3, r4: 56e3, ct: 250e-12, cb: 20e-9, cm: 20e-9 }, toneAfter: 1,
    stages: [{}, { rk: 820, ck: 0, b: 325, stop: 270e3, leak: 270e3 }], pot: 1,
    splitter: { b: 385, cin: 20e-9, nfb: 27e3, foot: 5e3, tail: 10e3, bias: -48 },
    power: { tube: '6L6GC', pairs: 1, b: 432, screen: 430, bias: -48, raa: 4000, flux: 1.4, sag: { r: 120, c: 40e-6 } },
    level: 0.508,
  },
};

/* ----- スピーカーの先（コーンの割れる高い音と、箱） ----- */
function biquad(rate, type, f, q, db = 0) {
  const w = 2 * PI * min(f, rate * 0.45) / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
  let b, a;
  if (type === 'peak') { b = [1 + alpha * A, -2 * c, 1 - alpha * A]; a = [1 + alpha / A, -2 * c, 1 - alpha / A]; }
  else if (type === 'low') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + alpha, -2 * c, 1 - alpha]; }
  else { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + alpha, -2 * c, 1 - alpha]; }
  const [b0, b1, b2] = b.map((v) => v / a[0]), a1 = a[1] / a[0], a2 = a[2] / a[0];
  let z1 = 0, z2 = 0;
  return (x) => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; return y; };
}
function cabinet(rate, cab, back) {
  const chain = cab.peaks.map(([f, q, db]) => biquad(rate, 'peak', f, q, db));
  chain.push(biquad(rate, 'low', cab.top, 0.9), biquad(rate, 'low', cab.top * 1.15, 0.6), biquad(rate, 'high', 30, 0.7));
  if (back === 'open') {
    // コーンの裏の音は逆向きで、箱の縁を回って少し遅れて前に届き、打ち消す。波の短い高い音は回り込みにくい
    const line = new Float32Array(max(1, Math.round(cab.path / 343 * rate))), shadow = lowPass(rate, 500);
    let at = 0;
    chain.push((x) => { const late = line[at]; line[at] = x; at = (at + 1) % line.length; return x - 0.85 * shadow(late); });
  }
  return (x) => { for (let i = 0; i < chain.length; i++) x = chain[i](x); return x; };
}

/* ----- 真空管を使わないアンプ（JC） -----
 * オペアンプは電源の電圧（±15V、頭打ちは ±13.5V）で、出力のトランジスタは ±36V で、急に頭打ちになる。出力の抵抗がとても小さいので、スピーカーの共振は抑えられる
 */
const rails = (x, top) => x / (1 + (abs(x) / top) ** 8) ** 0.125;

/*
 * JC の歪みのダイオード。抵抗 3.9kΩ の先に、向かい合わせの2本（1S1588 の代表値、推定）とコンデンサがつながる。
 * 抵抗とコンデンサの分 r を通した電圧 x → ダイオードの電圧 v（v + r × i(v) = x）を、先に解いて表にする
 */
function clipper(rate, cap, res = 3.9e3) {
  const is = 2.5e-9, vt = 1.8 * 0.02585, dt = 1 / rate, r = res + dt / cap;
  const top = 15, curve = table(-top, top, 6000, (x) => {
    let v = Math.sign(x) * min(abs(x), vt * log(1 + abs(x) / (2 * is * r)));
    for (let turn = 0; turn < 40; turn++) {
      const up = exp(v / vt), f = v + r * is * (up - 1 / up) - x, d = 1 + r * is * (up + 1 / up) / vt;
      v -= max(-vt, min(vt, f / d));
      if (abs(f) < 1e-9) break;
    }
    return v;
  });
  let held = 0; // コンデンサの電圧
  return (input) => {
    const x = max(-top, min(top, input - held)), p = (x - curve.from) * curve.inv, i = min(p | 0, curve.size);
    const v = curve.v[i] + (curve.v[i + 1] - curve.v[i]) * (p - i), current = (x - v) / r;
    held += dt / cap * current;
    return input - res * current;
  };
}
/* 1次の高域通過・低域通過（抵抗とコンデンサ1つずつ） */
const highPass = (rate, f) => { const a = exp(-2 * PI * f / rate); let [x1, y] = [0, 0]; return (x) => { y = a * (y + x - x1); x1 = x; return y; }; };
const lowPass = (rate, f) => { const a = exp(-2 * PI * f / rate); let y = 0; return (x) => (y = x + a * (y - x)); };

/** 1つのアンプ。run(入力の電圧) → 音。rate は回路を解く速さ */
export function createAmp(kind, knobs, rate) {
  const model = AMPS[kind], k = { ...model.knobs, ...knobs };
  const tone = model.tone.james ? jamesStack(rate, model.tone) : toneStack(rate, model.tone);
  const cab = CAB[kind], back = k.back || cab.back, speaker = boxed(cab, back), sound = cabinet(rate, cab, back);
  let gain, master;
  const turn = (next) => {
    Object.assign(k, next);
    tone.knobs(k.bass, model.noMid ? 1 : k.mid, k.treble); // ミドルのつまみが無い形は、抵抗1本で固定
    gain = audio(k.gain); master = audio(k.master);
  };
  turn({});

  if (model.solid) {
    const load = outputLoad(rate, { raa: 4 * cab.ohm, ...speaker }); // raa = 4 × ohm は、巻き数の比が 1（トランスなし）
    const inHp = highPass(rate, 16), diodes = [clipper(rate, 82e-9), clipper(rate, 1e-6)], shade = lowPass(rate, 2000);
    const mid = lowPass(rate, 5900), outHp = highPass(rate, 16);
    return {
      turn,
      run(v) {
        const dist = k.gain > 0.001;
        // 入力の増幅 1 + 100k/39k、歪みの増幅 1 + 47k/(1k + つまみの残り)
        let x = rails(v * 3.56, 13.5);
        x = rails(inHp(x) * (1 + 47e3 / (1e3 + (dist ? 50e3 * audio(1 - k.gain) : 270e3))), 13.5);
        if (dist) x = shade(diodes[1](diodes[0](x)));
        // トーン回路の先は、音量 → 増幅（1 + 270k/22k）→ 抵抗で分けてから 2.8 倍
        x = rails(mid(tone.run(x) * k.master * 13.3), 13.5);
        const out = rails(outHp(rails(x * 1.15, 13.5)) * 28, 36);
        // 端子の電圧が out になるように電流を流す
        const free = load.free();
        load.push((out - free) / load.z);
        return sound(load.mass.i) * model.level;
      },
    };
  }

  const stages = [gainStage(rate, model.input), ...model.stages.slice(1).map((s) => gainStage(rate, s))];
  const split = splitter(rate, model.splitter);
  const power = powerAmp(rate, { ...model.power, speaker });
  let fed = 0; // スピーカーの端子の電圧（帰還の見当）
  return {
    turn,
    power,
    run(v) {
      let x = v;
      for (let i = 0; i < stages.length; i++) {
        if (i === model.pot) x *= gain;
        if (i > 0) x *= model.stages[i].div ?? 1;
        x = stages[i].run(x);
        if (i === model.toneAfter) x = tone.run(x);
      }
      if (model.toneAfter >= stages.length) x = tone.run(x);
      // 帰還の値を2回で合わせる（1回目の見当で出力を解き、その値でもう一度）
      for (let turn = 0; turn < 2; turn++) {
        split.run(x * master, fed);
        const guess = fed;
        fed = power.solve(split.b, split.a, split.db, split.da, guess);
        if (!split.far(fed - guess)) break;
      }
      power.commit();
      split.commit(fed);
      return sound(power.load.mass.i) * model.level;
    },
  };
}

/* ----- 速さを2倍にして解く -----
 * 歪みで出る高い倍音が、聞こえる音に折り返さないようにする
 */
const OVER = 2, TAPS = 32; // TAPS = 元の速さで何コマ分の窓か
const WINDOW = (() => {
  const n = OVER * TAPS, h = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) / OVER * 0.9, w = 0.42 - 0.5 * Math.cos(2 * PI * i / (n - 1)) + 0.08 * Math.cos(4 * PI * i / (n - 1));
    h[i] = (t ? Math.sin(PI * t) / (PI * t) : 1) * w;
    sum += h[i];
  }
  return h.map((v) => v / sum);
})();

/** rate = 元の速さ。process(input, output) は同じ長さの Float32Array */
export function createProcessor(kind, knobs, rate) {
  const amp = createAmp(kind, knobs, rate * OVER);
  const past = new Float64Array(TAPS * 2), fine = new Float64Array(WINDOW.length * 2);
  let at = 0, to = 0;
  return {
    amp,
    turn: (next) => amp.turn(next),
    process(input, output) {
      for (let n = 0; n < output.length; n++) {
        past[at] = past[at + TAPS] = input ? input[n] : 0;
        at = (at + 1) % TAPS;
        for (let p = 0; p < OVER; p++) {
          let u = 0;
          for (let i = 0; i < TAPS; i++) u += past[at + i] * WINDOW[(TAPS - 1 - i) * OVER + p];
          const y = amp.run(u * OVER);
          fine[to] = fine[to + WINDOW.length] = y;
          to = (to + 1) % WINDOW.length;
        }
        let y = 0;
        for (let i = 0; i < WINDOW.length; i++) y += fine[to + i] * WINDOW[i];
        output[n] = y;
      }
    },
  };
}

/* ----- AudioWorklet として動くとき。{ kind, knobs, scale } を受け取る。scale = 入力の大きさをピックアップの電圧にする倍率 ----- */
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('isim-amp', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.amp = null; this.kind = ''; this.back = ''; this.scale = 1; this.quiet = 0;
      this.input = new Float32Array(128);
      this.port.onmessage = ({ data }) => {
        this.scale = data.scale;
        const back = data.knobs.back || '';
        if (data.kind !== this.kind || back !== this.back) { this.kind = data.kind; this.back = back; this.amp = createProcessor(data.kind, data.knobs, sampleRate); this.quiet = 0; }
        else this.amp.turn(data.knobs);
      };
    }
    process(inputs, outputs) {
      const out = outputs[0][0], from = inputs[0]?.[0];
      let loud = false;
      for (let i = 0; i < out.length; i++) { const v = from ? from[i] * this.scale : 0; this.input[i] = v; if (v > 1e-5 || v < -1e-5) loud = true; }
      this.quiet = loud ? 0 : this.quiet + out.length;
      // 音が無くなって2秒たったら、解くのを休む（電池のため）
      if (this.amp && this.quiet < 2 * sampleRate) this.amp.process(this.input, out);
      for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
      return true;
    }
  });
}
