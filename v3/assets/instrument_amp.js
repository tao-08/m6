/* =====================================================================
 *  assets/instrument_amp.js — 楽器の音: アンプの回路を解く
 * =====================================================================
 *  全部の弦を混ぜた後の電圧を入れると、スピーカーから出る音になる。歪みは、和音を混ぜた後でないと実物と違う。
 *   1. プリアンプ   12AX7 の1段ずつを、抵抗とコンデンサの回路のまま解く。真空管は Koren の式、グリッドに流れる電流も解く
 *   2. トーン回路   抵抗・コンデンサ・つまみの回路（Fender・Marshall・Vox の形）。手前にカソードフォロワがある形は、それも一緒に解く
 *   3. 位相反転     2本の 12AX7。出力管のグリッドと結合コンデンサ、スピーカーからの帰還も同じ回路で解く
 *   4. 出力段       出力管2本ずつのプッシュプル + 出力トランス（鉄心の飽和）+ スピーカー。電源の電圧は大きい音で下がる
 *   5. スピーカー   コーンの重さ・ばね・コイルを電気の部品に置き換え、コーンの加速度を音にする
 *  JC は真空管を使わない（FET とトランジスタ）。HA3500 は 12AX7 が1本で、ほかはオペアンプとトランジスタ。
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
 *   12AT7 250V・−2V で 10mA、μ 60 ／ 12AY7 250V・−4V で 3mA、μ 44 ／ 12BH7 250V・−10.5V で 11.5mA、μ 16.5
 *   12AU7 250V・−8.5V で 10.5mA、μ 17（12DW7 の片側。JJ のデータシート）
 */
export const TUBES = {
  '12AX7': { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300 },
  '12AT7': { mu: 60, ex: 1.35, kg1: 591, kp: 300, kvb: 300 },
  '12AY7': { mu: 44, ex: 1.4, kg1: 1511, kp: 300, kvb: 300 },
  '12AU7': { mu: 17, ex: 1.35, kg1: 2387, kp: 90, kvb: 300 },
  '12BH7': { mu: 16.5, ex: 1.35, kg1: 1481, kp: 120, kvb: 300 },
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

/*
 * JC の FET（2SK184 の GR）。Toshiba のデータシート: ゲートが 0V のとき 2.6〜6.5mA、傾き 15mS（代表値）→ 4.5mA と、2×4.5mA/15mS = 0.6V で切れるとする。
 * 電流は (ゲートの電圧 + 0.6V) の2乗。返し方は triode と同じ
 */
const FET = { idss: 4.5e-3, off: 0.6, tilt: 0.01 };
export function jfet(vg, vd, out) {
  const on = max(0, vg + FET.off), k = FET.idss / FET.off ** 2;
  if (vd <= 0) { out[0] = 2 * k * on * vd; out[1] = 2 * k * vd * (on > 0 ? 1 : 0); out[2] = 2 * k * on + 1e-7; return out; }
  const lift = 1 + FET.tilt * vd, open = vd < on, i = k * (open ? (2 * on - vd) * vd : on * on);
  out[0] = i * lift; out[1] = 2 * k * (open ? vd : on) * lift; out[2] = (open ? 2 * k * (on - vd) * lift : 0) + i * FET.tilt + 1e-9;
  return out;
}
/** 向かい合わせのダイオード（1SS133）。特性のグラフの数字は読めないので、同じ小信号用の 1N4148 の値で代用（推定）。0.75V から先は直線 */
const DIODE = { is: 2.5e-9, vt: 1.8 * 0.02585, top: 0.75 };
function diodes(v, out) {
  const { is, vt, top } = DIODE, w = min(abs(v), top), up = exp(w / vt), g = is * (up + 1 / up) / vt;
  out[0] = Math.sign(v) * (is * (up - 1 / up) + (abs(v) - w) * g); out[1] = g;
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
    this.res = []; this.caps = []; this.inds = []; this.sources = []; this.chips = [];
    const ports = [], devices = [];
    for (const [type, ...args] of parts) {
      if (type === 'R') this.res.push({ a: args[0], b: args[1], v: args[2], name: args[3] });
      else if (type === 'C') this.caps.push({ a: args[0], b: args[1], v: args[2], u: 0, i: 0 });
      else if (type === 'L') this.inds.push({ a: args[0], b: args[1], v: args[2], u: 0, i: 0 });
      else if (type === 'V') this.sources.push({ a: args[0], r: args[1], v: args[2], name: args[3] });
      else if (type === 'O') this.chips.push(args); // オペアンプの ＋・−・出口。2つの入口が同じ電圧になるように、出口が動く（頭打ちは外で付ける）
      else if (type === 'T') { // グリッド, 板, カソード
        const [g, p, k, tube] = args;
        devices.push({ at: ports.length, t: TUBES[tube || '12AX7'] });
        ports.push([g, k], [p, k]);
      } else if (type === 'J') { // FET のゲート, ドレイン, ソース
        const [g, d, k] = args;
        devices.push({ at: ports.length, t: FET, fet: true });
        ports.push([g, k], [d, k]);
      } else if (type === 'D') { devices.push({ at: ports.length, diode: true }); ports.push([args[0], args[1]]); } else if (type === 'G') { devices.push({ at: ports.length }); ports.push([args[0], args[1]]); }
    }
    this.ports = ports; this.devices = devices;
    const m = ports.length;
    this.inv = new Float64Array(size * size);
    this.hd = new Float64Array(size * m); // 足に電流が流れたときの節点の動き
    this.K = new Float64Array(m * m);
    this.J = new Float64Array(m * m); this.M = new Float64Array(m * (m + 2));
    this.v = new Float64Array(m); this.p = new Float64Array(m); this.i = new Float64Array(m);
    this.b = new Float64Array(size + 1); this.x = new Float64Array(size + 1); // 0 番はアース
    this.plate = new Uint8Array(m); for (const d of devices) if (d.t) this.plate[d.at + 1] = 1;
    this.tube = [0, 0, 0]; this.grid = [0, 0];
    this.near = devices.some((d) => d.fet) ? 1e-4 : 3e-3; // FET とダイオードは、小さい電圧で電流が大きく変わる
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
    for (const [plus, minus, out] of this.chips) { A[out - 1].fill(0, 0, n); if (plus) A[out - 1][plus - 1] = 1; if (minus) A[out - 1][minus - 1] = -1; }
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
    const { ports, inv, hd, K } = this, m = ports.length, z = (r, c) => (r && c && !this.chips.some((o) => o[2] === c) ? inv[(r - 1) * n + c - 1] : 0);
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
    const { devices, K, J, M, v, p, i, tube, grid, extra, plate } = this, m = p.length, w = extra ? m + 2 : m + 1;
    for (let turn = 0; turn < turns; turn++) {
      for (let d = 0; d < devices.length; d++) {
        const { at, t, fet, diode } = devices[d];
        if (diode) diodes(v[at], grid); else gridCurrent(fet ? v[at] - 0.6 : v[at], grid); // FET のゲートは 0.6V から流れる
        i[at] = grid[0]; J[at * m + at] = grid[1];
        if (!t) continue;
        if (fet) jfet(v[at], v[at + 1], tube); else triode(t, v[at], v[at + 1], tube);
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
        const most = (plate[r] ? damp * 8 : damp) * (turn < 8 ? 1 : 8 / turn / turn), step = s > most ? most : s < -most ? -most : s; // 板の電圧は大きく動く。行き来して決まらないときは、歩幅を縮める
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
    for (let q = 0; q < this.chips.length; q++) b[this.chips[q][2]] = 0;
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
  step() { this.linear(); this.tubes(10, 40, this.near); this.advance(); }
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
 * 節点: 1 グリッド, 2 板, 3 カソード, 4 出力, 5 入力, 6 つまみの上, 7 つまみの中ほど。
 * pot = グリッドの前にあるゲインのつまみ（series・seriesBright = つまみの手前の抵抗とコンデンサ、potBright = つまみの上半分に付く、高い音の抜け道）。
 * 中ほどでは、つまみの抵抗と真空管の中のコンデンサで高い音が減る。つまみから stop の抵抗を通してグリッドへ。
 * コンデンサ 2.2pF（管の中）と配線の分が高い音を削る。
 * follow = 板に直結したカソードフォロワのカソードの抵抗。その先のトーン回路 tone まで一緒に解く
 *（板の電圧が上がりきると、フォロワのグリッドに電流が流れて、音の片側がつぶれる）
 */
export function gainStage(rate, { tube, rp = 100e3, rk = 1.5e3, ck = 25e-6, stop = 68e3, bright = 0, leak = 1e6, cc = 22e-9, rl = 1e6, b = 300, pot = 0, potBright = 0, series = 0, seriesBright = 0, linear = false, follow = 0, tone }) {
  const top = pot ? 7 : 5;
  const parts = [['V', 5, 1e3, 0, 'in'], ['R', top, 1, stop], ['R', 1, 0, leak], ['C', 1, 2, 2.2e-12], ['C', 1, 3, 1.6e-12], ['T', 1, 2, 3, tube], ['V', 2, rp, b], ['R', 3, 0, rk], ['R', 4, 0, rl]];
  if (!follow) parts.push(['C', 2, 4, cc]);
  if (ck) parts.push(['C', 3, 0, ck]);
  if (bright) parts.push(['C', top, 1, bright]);
  if (pot) {
    parts.push(['R', 5, 6, series || 10], ['R', 6, 7, pot / 2, 'hi'], ['R', 7, 0, pot / 2, 'lo']);
    if (potBright) parts.push(['C', 6, 7, potBright]);
    if (seriesBright) parts.push(['C', 5, 6, seriesBright]);
  }
  let size = top, out = 4, stack = null;
  if (follow) {
    const plate = size + 1, head = size + 2; // フォロワの板（電源）, カソード = トーン回路の入口
    const [list, turn, end] = toneParts(tone, size + 1, head);
    parts.push(['V', plate, 10, b], ['T', 2, plate, head], ['R', head, 0, follow], ...list);
    size += 8; out = end; stack = turn;
  }
  const c = new Circuit(size, parts, rate);
  c.settle(follow ? [-1.5, b * 0.6, -1, b * 0.4] : [-1.5, b * 0.6]);
  const input = c.source('in');
  return {
    circuit: c,
    knobs: stack && ((k) => stack(c, k)),
    turn: pot ? (k) => { const x = linear ? k.gain : audio(k.gain); c.set('hi', pot * (1 - x)); c.set('lo', pot * x); c.factor(); } : null,
    run(v) { input.v = v; c.step(); return c.node(out); },
  };
}

/* ----- トーン回路 -----
 * Fender・Marshall・Vox に共通の形。r4 = 分かれ目の抵抗、ct・cb・cm = トレブル・ベース・ミドルのコンデンサ
 * fender = ミドルのコンデンサがベースの下につながる形（Fender・Roland）、log = トレブルとミドルも A カーブ
 * 節点: 1 入口, 2 トレブルの上, 3 出力（つまみの中ほど）, 4 分かれ目, 5 トレブルの下, 6 ベースの下, 7 ミドルの中ほど
 */
/** トーン回路の部品。at = 節点の番号を1つ手前からずらす数、head = 入口の節点。返すのは [部品, つまみを回す関数, 出口の節点, 節点の数] */
function toneParts({ rt, rb, rm, r4, ct, cb, cm, fender = false, log = false, rx = 1, load = 1e6 }, at = 0, head = 1) {
  const n = (k) => (k === 1 ? head : k ? k + at : 0);
  const parts = [
    ['C', 1, 2, ct], ['R', 2, 3, rt / 2, 'tHi'], ['R', 3, 5, rt / 2, 'tLo'], ['R', 1, 4, r4],
    ['C', 4, 5, cb], ['R', 5, 6, rb / 2, 'bass'], ['C', 4, fender ? 6 : 7, cm], ['R', 6, 7, rm / 2, 'mHi'], ['R', 7, 0, rm / 2, 'mLo'],
    ['R', 3, 0, load],
  ].map(([type, a, b, ...rest]) => [type, n(a), n(b), ...rest]);
  const knobs = (c, { bass, mid, treble }) => {
    const t = log ? audio(treble) : treble, m = log ? audio(mid) : mid;
    c.set('tHi', rt * (1 - t)); c.set('tLo', rt * t); c.set('bass', rb * audio(bass) + rx);
    // Fender の形のミドルは、下の端とアースの間の抵抗が変わるだけ。ほかは、中ほどにコンデンサがつながる
    c.set('mHi', fender ? 1 : rm * (1 - m)); c.set('mLo', rm * m);
    c.factor();
  };
  return [parts, knobs, n(3), 7];
}
export function toneStack(rate, { src = 1.3e3, ...values }) {
  const [parts, turn, out, size] = toneParts(values), c = new Circuit(size, [['V', 1, src, 0, 'in'], ...parts], rate), input = c.source('in');
  return { circuit: c, knobs: (k) => turn(c, k), run(v) { input.v = v; c.step(); return c.node(out); } };
}

/* ----- SVT のトーン回路 -----
 * 低音と高音が別々の枝になっている形（回路図の値）。中音は次の段（svtMiddle）にある
 * 節点: 1 入口, 2 ベースの上, 3 ベースの中ほど, 4 ベースの下, 5 出力, 6 トレブルの上, 7 トレブルの下
 */
export function jamesStack(rate, { src = 20e3 }) {
  const c = new Circuit(7, [
    ['V', 1, src, 0, 'in'], ['R', 1, 2, 220e3], ['R', 2, 3, 500e3, 'bHi'], ['C', 2, 3, 1e-9], ['R', 3, 4, 500e3, 'bLo'], ['C', 3, 4, 10e-9], ['R', 4, 0, 22e3],
    ['R', 3, 5, 120e3], ['C', 1, 6, 470e-12], ['R', 6, 5, 500e3, 'tHi'], ['R', 5, 7, 500e3, 'tLo'], ['C', 7, 0, 4.7e-9], ['R', 5, 0, 1e6],
  ], rate);
  const input = c.source('in');
  return {
    circuit: c,
    knobs({ bass, treble }) {
      c.set('bHi', 1e6 * (1 - audio(bass))); c.set('bLo', 1e6 * audio(bass)); c.set('tHi', 1e6 * (1 - audio(treble))); c.set('tLo', 1e6 * audio(treble));
      c.factor();
    },
    run(v) { input.v = v; c.step(); return c.node(5); },
  };
}

/* ----- SVT の中音 -----
 * 12AX7 の3つ分（増幅 → 増幅 → カソードフォロワ）を、出口から入口のカソードへの帰還（56kΩ）ごと解く。
 * 中音のつまみの中ほどから、コイルとコンデンサ（0.15μF）を直列にしてアースへ落とす。共振する高さだけ、
 * つまみを上げると帰還が減って大きくなり、下げると出口が落ちて小さくなる。
 * コイルの値は図に無いので、盤面の表示 800Hz とコンデンサから L = 1/((2πf)²C) = 0.26H とした。コイルの抵抗は推定
 * 節点: 1・2・3 1つ目のグリッド・板・カソード, 4 カソードの抵抗の継ぎ目, 5・6・7 2つ目, 8 電源, 9 フォロワのカソード, 10 出口の継ぎ目,
 *       11・12 つまみの左, 13 つまみの中ほど, 14・15 つまみの右, 16 コイルとコンデンサの間, 17 入力, 18 出力, 19 コイルの抵抗の先
 */
export function svtMiddle(rate, { b = 300, f = 800, cap = 0.15e-6 } = {}) {
  const c = new Circuit(19, [
    ['V', 17, 1e3, 0, 'in'], ['C', 17, 1, 10e-9], ['R', 1, 4, 1e6], ['T', 1, 2, 3], ['V', 2, 220e3, b], ['R', 3, 4, 560], ['R', 4, 0, 7.5e3], ['C', 1, 2, 2.2e-12],
    ['C', 2, 5, 10e-9], ['R', 5, 0, 1e6], ['T', 5, 6, 7], ['V', 6, 470e3, b], ['R', 7, 0, 3.3e3], ['C', 5, 6, 2.2e-12],
    ['V', 8, 10, b], ['T', 6, 8, 9], ['R', 9, 10, 47e3], ['R', 10, 0, 6.8e3], ['R', 9, 3, 56e3],
    ['C', 3, 11, 0.68e-6], ['R', 11, 12, 470], ['R', 12, 13, 25e3, 'up'], ['R', 13, 14, 25e3, 'down'], ['R', 14, 15, 620], ['C', 15, 10, 0.68e-6], ['R', 14, 0, 220e3],
    ['R', 13, 19, 60], ['L', 19, 16, 1 / ((2 * PI * f) ** 2 * cap)], ['C', 16, 0, cap], ['R', 16, 0, 220e3],
    ['C', 10, 18, 20e-9], ['R', 18, 0, 1e6],
  ], rate);
  c.settle([-1, b * 0.55, -1, b * 0.4, -1, b * 0.55]);
  const input = c.source('in');
  return {
    circuit: c,
    turn(k) { c.set('up', 50e3 * (1 - k.mid)); c.set('down', 50e3 * k.mid); c.factor(); },
    run(v) { input.v = v; c.step(); return c.node(18); },
  };
}

/** 音量のつまみ（1MΩ の A カーブ）。中ほどから見た抵抗は、上と下の抵抗の並列になる */
const masterPot = (c, back, input) => ({
  share: 1,
  turn(k) { const x = audio(k.master); this.share = x; input.r = 1e6 * x * (1 - x) + 1e3; c.factor(); c.watch(back); },
});

/* ----- 位相反転と出力管のグリッド -----
 * 節点: 1 入力の手前, 2 グリッド1, 3 グリッド2, 4 共通のカソード, 5 抵抗の継ぎ目, 6 尾の下（帰還が戻る所）, 7 プレゼンス,
 *       8・9 板, 10・11 出力管のグリッド
 */
function splitter(rate, { tube, b = 400, rp1 = 82e3, rp2 = 100e3, rk = 470, cin = 22e-9, tail = 10e3, foot = 4.7e3, nfb = 100e3, presence = 0.1e-6, cc = 0.1e-6, rg = 220e3, stop = 1.5e3, bias, clamp = 0, grid = 0, cg = 0, tap = false, cut = 0 }) {
  // tap = プレゼンスのつまみが尾の抵抗 foot を兼ねる形（Bassman）。ほかは、コンデンサとつまみが foot と並ぶ。cut = 出力管の2つのグリッドの間で高い音を打ち消すつまみ（AC30）
  const size = (grid ? 14 : 12) + (cut ? 1 : 0);
  // grid = 出力管のグリッドの手前の抵抗（2本分の並列）、cg = 出力管の中のコンデンサ。大きいと、グリッドに電流が流れても手前の電圧は動かない
  const [ga, gb] = grid ? [13, 14] : [10, 11];
  const parts = [
    ['V', 1, 10e3, 0, 'in'], ['C', 1, 2, cin], ['R', 2, 5, 1e6], ['R', 3, 5, 1e6], ['C', 3, 6, 0.1e-6],
    ['T', 2, 8, 4, tube], ['T', 3, 9, 4, tube], ['V', 8, rp1, b], ['V', 9, rp2, b], ['C', 8, 9, 47e-12], ['C', 2, 8, 1.7e-12], ['C', 3, 9, 1.7e-12],
    ['R', 4, 5, rk], ['R', 5, 6, tail], ...(tap ? [['R', 6, 7, foot, 'over'], ['R', 7, 0, 1, 'under'], ['C', 7, 0, presence]] : [['R', 6, 0, foot], ['C', 6, 7, presence], ['R', 7, 0, 5e3, 'presence']]),
    ...(cut ? [['C', 10, size, 4.7e-9], ['R', size, 11, cut, 'cut']] : []),
    ['V', 6, nfb, 0, 'nfb'], ['C', 8, 10, cc], ['C', 9, 11, cc], ['V', 10, rg + stop, bias, 'bias1'], ['V', 11, rg + stop, bias, 'bias2'], ['V', 12, 1, clamp], ['G', ga, 12], ['G', gb, 12], ...(grid ? [['R', 10, ga, grid], ['R', 11, gb, grid], ['C', ga, 0, cg], ['C', gb, 0, cg]] : []), // 12 = 出力管のカソードの電圧
  ];
  const c = new Circuit(size, parts, rate);
  c.settle([-1.5, b * 0.5, -1.5, b * 0.5, bias - clamp, bias - clamp]);
  const input = c.source('in'), back = c.source('nfb');
  // 帰還は1コマ遅らせると発振する。今の真空管の傾きから「帰還が 1V 変わったときの動き」を出して、出力段の式と一緒に解く
  c.watch(back);
  const pot = masterPot(c, back, input);
  return {
    circuit: c, a: bias, b: bias, da: 0, db: 0,
    share: 1,
    turn(k) {
      if (tap) { c.set('over', foot * (1 - k.presence) + 1); c.set('under', foot * k.presence + 1); } else if (k.presence !== undefined) c.set('presence', 5e3 * (1 - k.presence) + 1);
      if (cut) c.set('cut', cut * (1 - audio(k.cut)) + 1);
      pot.turn(k); this.share = pot.share; // ここで行列を作り直す
    },
    /** speaker = 帰還の見当。何度呼んでも、コマは進まない */
    run(v, speaker) {
      input.v = v * this.share; back.v = speaker;
      c.linear(); c.tubes(10, 40, 3e-3); c.sense();
      this.a = c.x[ga]; this.b = c.x[gb]; this.da = c.moved(ga); this.db = c.moved(gb);
    },
    /** 1コマ進める。帰還の見当との差 d が小さければ傾きで足し、大きければ解き直す */
    commit(speaker) {
      const d = speaker - back.v;
      if (this.far(d)) { back.v = speaker; c.linear(); c.tubes(10, 40, 3e-3); }
      else for (let q = 1; q <= c.n; q++) c.x[q] += c.moved(q) * d;
      c.advance();
    },
    /** 帰還の差 d が、出力管のグリッドを傾きで当てにできないほど動かすか */
    far(d) { return nfb < 1e8 && abs(d) > 0.3; },
  };
}

/* ----- SVT の出力管の手前 -----
 * 12DW7（片側が 12AX7、もう片側が 12AU7 と同じ真空管）の増幅（ここに帰還が戻る）と、板とカソードから逆向きの2つを取り出す位相反転 → 12BH7 の増幅 → 12BH7 のカソードフォロワ → 6550 のグリッド。
 * 値は回路図のもの。図の真空管の名前は 12AX7 だが、位相反転の電圧（280V・95V = 5.5mA）は 12AX7 では流れない電流で、もともと使われていた 12DW7 と合う。
 * 釣り合いのつまみ（15kΩ）は、図の電圧になる 6kΩ に固定。フォロワは電流を流せるので、出力管のグリッドに電流が流れてもつぶれにくい。bias = 図の「BIAS CONTROL」の分
 * 前半の節点: 1 グリッド, 2 板, 3 カソード, 4 帰還が戻る所, 5 位相反転のグリッド, 6 板, 7 カソード, 8 抵抗の継ぎ目, 9・10 出口
 * 後半の節点（2つ同じ物）: 1 グリッド, 2 板, 3 カソード, 4 フォロワのグリッド, 5 その板, 6 そのカソード, 7 出力管のグリッド
 */
export function svtDriver(rate, { bias = -73 } = {}) {
  const head = new Circuit(10, [
    ['V', 1, 1e3, 0, 'in'], ['T', 1, 2, 3], ['V', 2, 220e3, 362], ['R', 3, 4, 2.2e3], ['R', 4, 0, 220], ['V', 4, 47e3, 0, 'nfb'], ['C', 1, 2, 1.7e-12],
    ['C', 2, 5, 0.1e-6], ['C', 2, 0, 120e-12], ['R', 5, 8, 1e6], ['T', 5, 6, 7, '12AU7'], ['V', 6, 15e3, 362], ['R', 7, 8, 1e3], ['R', 8, 0, 16e3],
    ['C', 6, 9, 0.1e-6], ['C', 7, 10, 0.1e-6], ['R', 9, 0, 470e3], ['R', 10, 0, 470e3],
  ], rate);
  head.settle([-1.5, 200, -5, 185]);
  const input = head.source('in'), back = head.source('nfb');
  head.watch(back);
  const half = () => {
    const c = new Circuit(7, [
      ['V', 1, 1e3, 0, 'in'], ['T', 1, 2, 3, '12BH7'], ['V', 2, 47e3, 342], ['R', 3, 0, 1.8e3], ['C', 1, 2, 2.4e-12],
      ['C', 2, 4, 47e-9], ['V', 4, 150e3, bias], ['V', 5, 10, 350], ['T', 4, 5, 6, '12BH7'], ['V', 6, 47e3, -150], ['R', 6, 7, 47e3 / 3], ['G', 7, 0],
    ], rate);
    c.settle([-7, 150, -25, 395, -47]);
    c.watch(c.source('in'));
    return { c, input: c.source('in') };
  };
  const halves = [half(), half()], solve = (c) => { c.linear(); c.tubes(10, 40, 3e-3); c.sense(); };
  const all = () => { solve(head); halves.forEach((h, i) => { h.input.v = head.x[9 + i]; solve(h.c); }); };
  return {
    a: 0, b: 0, da: 0, db: 0, head, halves,
    ...masterPot(head, back, input),
    run(v, speaker) {
      input.v = v * this.share; back.v = speaker;
      all();
      const [{ c: p }, { c: q }] = halves;
      // 帰還が戻るのはカソードなので、入力と同じ向きに出る側が帰還を打ち消す向きになるようにつなぐ
      this.a = p.x[7]; this.b = q.x[7]; this.da = p.moved(7) * head.moved(9); this.db = q.moved(7) * head.moved(10);
    },
    commit(speaker) {
      const d = speaker - back.v;
      if (this.far(d)) { back.v = speaker; all(); }
      else {
        halves.forEach(({ c }, i) => { const e = head.moved(9 + i) * d; for (let q = 1; q <= c.n; q++) c.x[q] += c.moved(q) * e; });
        for (let q = 1; q <= head.n; q++) head.x[q] += head.moved(q) * d;
      }
      head.advance(); for (const { c } of halves) c.advance();
    },
    far(d) { return abs(d) > 0.3; },
  };
}

/* ----- 出力トランスとスピーカー -----
 * すべて出力トランスの一次側（片側の巻き線）から見た値にする。n = 巻き数の比
 * 節点: 1 一次側, 2 二次側（スピーカーの端子）, 3 ボイスコイルの抵抗の先, 4 コーンの動きの電圧
 * スピーカー: re・le = コイル、res・fs・q = コーンの共振（重さは容量、ばねはコイルに置き換わる）
 */
function outputLoad(rate, { raa, ohm, lp, re, le, eddy, res, fs, q, leak = 3e-3, port }) {
  const n2 = raa / 4 / ohm, cmes = q / (2 * PI * fs * res), lces = 1 / ((2 * PI * fs) ** 2 * cmes);
  // バスレフ: コーンの裏の空気のばね（4-5）の先に、穴の空気の重さ（5）がつながる
  const air = port && lces * port.air, hole = port && 1 / ((2 * PI * port.f) ** 2 * air), holed = port ? [['L', 4, 5, air * n2], ['C', 5, 0, hole / n2], ['R', 5, 0, 7 / (2 * PI * port.f * hole) * n2]] : [];
  const c = new Circuit(port ? 5 : 4, [
    ['L', 1, 0, lp / 4], ['R', 1, 0, raa * 10], ['L', 1, 2, leak], // 漏れのインダクタンス
    ['R', 2, 3, re * n2], ['L', 3, 4, le * n2], ['R', 3, 4, eddy * n2], // 高い音では鉄に渦電流が流れて、コイルの効きが弱まる
    ['R', 4, 0, res * n2], ['C', 4, 0, cmes / n2], ['L', 4, 0, lces * n2], ...holed,
  ], rate);
  c.settle();
  const h = c.response(1), z = h[1];
  return {
    circuit: c, z, h, n: sqrt(n2), mass: c.caps.find((k) => k.a === 4), spring: c.inds.find((k) => k.a === 4), hole: port && c.caps.find((k) => k.a === 5), share: port && cmes / hole,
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
    load, push1: idle / 2, push2: idle / 2, // 2つの側の板の電流（A）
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
      // v = free + z × i(v)。i は v が上がるほど減るので、差 h は v より速く増える。だから答えは v と v − h の間に必ずある。
      // その間をはさみうちの付いた割線法で狭める
      const off = (u) => u - free - load.z * push(u);
      let u = v, h = off(u), u1 = u - h, h1 = off(u1);
      for (let turn = 0; turn < 60 && abs(h1) > 0.01; turn++) {
        if (h * h1 > 0) { u = u1; h = h1; u1 -= h1; h1 = off(u1); continue; } // 計算の誤差で外れたとき
        let mid = u1 - h1 * (u1 - u) / (h1 - h);
        if (turn % 4 === 3) mid = (u + u1) / 2;
        const e = off(mid);
        if (e * h1 < 0) { u = u1; h = h1; } else h *= 0.5;
        u1 = mid; h1 = e;
      }
      next.i = push(u1); next.v = u1; next.g1 = g1; next.g2 = g2; next.vs = vs; next.B = B;
      return (at + per * (u1 - free)) / load.n;
    },
    commit() {
      const { i, g1, g2, vs, B } = next;
      load.push(i);
      v = next.v;
      link = (link + v * dt) * (1 - dt * 6); // 直流は巻き線の抵抗で抜ける
      this.push1 = pairs * pentode(t, g1 - vk, B - v, vs); this.push2 = pairs * pentode(t, g2 - vk, B + v, vs);
      drawn = this.push1 + this.push2;
      supply += dt / sag.c * (max(0, raw - supply) / sag.r - drawn * 1.06);
      if (cathode) vk += dt / cathode.c * (drawn - vk / cathode.r);
    },
    get supply() { return supply; },
  };
}

/* ----- アンプ -----
 * stages = プリアンプの段（段の間の div は抵抗で分ける割合）。gain のつまみは pot のある段の入口、master は位相反転の前。
 * 抵抗・コンデンサ・電源の電圧は回路図の値:
 *   Twin = Fender AB763（ビブラートの列。リバーブとトレモロは無し）  JCM800 = Marshall 2203（1976）。出力管はこの図の 6550 ではなく、日本・欧州向けの EL34
 *   JCM2000 = Marshall DSL100（1997年、Issue 1）。高い電圧は図に無いので、電源トランスの公表値（交換用 Hammond 290CG の 338V → 整流して約 475V）と修理の記事の実測（450〜500V）から、バイアスは Marshall の指示（片側 90mV = 1本 45mA）から決めた。出力トランスは交換用の公表値（1.7kΩ）。リバーブ・TONE SHIFT・DEEP は切った状態
 *   OR120 = Orange OR120（1974年）。出力トランスは交換用の公表値（Tube Amp Doctor OR120A の 1.85kΩ）
 *   Bassman = Fender 5F6-A  AC30 = AC30 Top Boost の回路図  SVT = Ampeg 1972（6550）。出力管の手前の、入力を助ける段（6C4）だけ省いた
 *   HA3500 = SAMSON HA-3500 の回路図（2002年1月18日）。値はすべて図のもの。EQ の IC（M5227P）の中は三菱のデータシート
 *   JC-120 = JC-120UT/JT のサービス資料（Roland、2000年9月 第2版）。リバーブ・コーラス・ブライトは無し。gain は Distortion で、0 なら歪みの道が切れる
 * 出力トランス・電源の下がり方は推定。スピーカーの抵抗と共振の高さは Celestion・Jensen の公表値（箱に入れた分の上がりと、ほかの値は推定）
 * level = どのアンプでも、アンプなしと同じくらいの大きさで聞こえる倍率
 */
/*
 * コーンの音の出方。分割振動（紙がたわんで、場所ごとに違う動きをする）は形と紙の値が公表されていないので、メーカーの周波数特性のグラフに合わせる。
 * グラフから、コイルとコーンの回路の計算を引いた残りを、フィルターに直した（7kHz まで平均の誤差 1.2dB 以内）
 *   Jensen C12N・P10R https://www.jensentone.com/frequency-response-chart/16/0 ・ /36/0
 *   Celestion G12-65 https://www.toutlehautparleur.com/media/catalog/product/datasheet/celestion/Guitar_Speaker_Catalogue.pdf （11ページ）・ Blue https://www.parts-express.com/pedocs/specs/294-2208--g12-blue-spec-sheet.pdf
 *   Celestion G12T-75 は同じカタログの 19ページ、G12H は 10ページ（グラフは 75Hz の型。55Hz の型も高い音は同じとした）
 *   Eminence Legend B810 https://www.toutlehautparleur.com/media/catalog/product/datasheet/eminence/LEGEND_B810-32.pdf
 *   Roland JC-120 の純正はメーカーの公表値が無いので、実機3台の測定に合わせて、箱の計算の分を引いた。250Hz から上は、無響室・正面 1m の測定（香川高専、日本音響学会関西支部 2023）と、
 *   イコライザーを通らない RETURN から鳴らした測定（ameblo）の平均。下は、RETURN の測定2つの平均。無響室の測定はつまみの分を引いていない（RETURN の測定と 100Hz〜8kHz でほぼ重なる）
 *   https://kitalab.net/pdf/2023_ASJkansai_kitamura_poster.pdf ・ https://tomachikeita.hatenablog.com/entry/2024/09/25/140335 ・ https://ameblo.jp/pt8/entry-10372467649.html
 */
const CONES = {
  c12n: [['shelf', 900, 0.7, -2.9], ['low', 5057, 0.98], ['low', 6288, 1.93], ['peak', 391, 1.5, -4.3], ['peak', 1187, 4.8, 6.1], ['peak', 3565, 2.1, 7.9], ['peak', 2157, 2.4, 10]],
  g1265: [['shelf', 1940, 0.7, -10.8], ['low', 7589, 0.56], ['low', 10227, 0.51], ['peak', 6000, 2.2, -5.8], ['peak', 5196, 6, 10], ['peak', 715, 1.3, 4.4], ['peak', 2947, 1.2, 10]],
  g12t75: [['shelf', 1389, 0.7, -11.9], ['low', 8003, 0.5], ['low', 11204, 0.5], ['peak', 4916, 6, 7.3], ['peak', 1375, 3.6, -7.3], ['peak', 2700, 1.1, 10], ['peak', 603, 1.2, 3.8]],
  g12h: [['shelf', 1075, 0.7, -14.4], ['low', 5608, 1.13], ['low', 7852, 0.72], ['peak', 392, 2.8, -5], ['peak', 1515, 2.6, -11.5], ['peak', 414, 0.6, 10], ['peak', 3106, 0.8, 10]],
  blue: [['shelf', 1263, 0.7, -13.3], ['low', 6160, 0.73], ['low', 8624, 0.57], ['peak', 156, 1.6, 3.2], ['peak', 628, 0.6, 6.7], ['peak', 1373, 3.8, -8.1], ['peak', 3410, 0.8, 10]],
  p10r: [['shelf', 1160, 0.7, -9], ['low', 6725, 0.72], ['low', 9415, 0.6], ['peak', 1805, 3.2, -11.5], ['peak', 405, 2, -5.2], ['peak', 3928, 1.4, 10], ['peak', 2009, 2.3, 9.5]],
  b810: [['shelf', 916, 0.7, -6.1], ['low', 5530, 0.64], ['low', 7411, 0.68], ['peak', 2571, 6, 7.8], ['peak', 4151, 1.4, 7.1], ['peak', 6000, 2.1, -10.3], ['peak', 5138, 2.8, 10]],
  jc: [['shelf', 500, 0.7, 2], ['low', 5000, 1.11], ['peak', 458, 2.4, 10], ['peak', 709, 0.6, -5.6], ['peak', 3863, 3.3, 5.2], ['peak', 7256, 5.9, -9.7], ['peak', 218, 0.6, -9.4]],
};
/*
 * スピーカーと箱。fs = 箱に入れないときの共振（Hz）、vas = コーンのばねと同じ硬さの空気の量（L）、
 * radius = コーンの半径（m）、size = 箱の外側の幅・高さ・奥行き（m）、count = スピーカーの本数、back = 実物の箱（open = 背面開放、closed = 密閉、ported = バスレフ。vents = 穴の数・半径・深さ（m））、
 * eddy = コイルの渦電流の抵抗。
 * ohm・re は並列にした全体の値。Twin = Jensen C12N、Bassman = P10R（どちらも公表のインピーダンスのグラフに合わせた）、JCM800 = Celestion G12-65（1979〜83年ごろの 1960 の箱に付いていた。公表は re と fs だけ）、
 * JCM2000 = Celestion G12T-75（1960A・B の箱の標準。公表は re と fs だけ）、OR120 = Celestion G12H の 55Hz の型（1973年の Orange の 4×12 に付いていた T1217。公表は re と fs だけ）、AC30 = Celestion Blue（公表は re と fs だけ）、SVT = Eminence Legend B810（8x10 の交換用。当時の CTS・Eminence の公表値は見つからない。インピーダンスのグラフにも合わせた）、
 * HA3500 = 410XL。箱の大きさと本数は公表値、穴の大きさは写真から。アルミの振動板のスピーカーは、公表値も測定も見つからないので、同じ10インチのベース用の B810 で代用（箱の公表値 30Hz〜5kHz と、上の切れ目は近い）。穴の奥に筒は無いとした（推定。筒があれば、低い音の山はもっと下がる）
 * JC = 純正（実機の測定に合わせた。re・le・eddy は公表も測定も無いので C12N の値）。上に無い値は推定
 * 箱の大きさは販売店・メーカーの公表値。JC・Twin・Bassman の開放は実物写真（JC 5台、Twin 2台、Bassman 3台、AC30 3台）、JCM800（1960）と SVT の密閉は製品の説明で確かめた
 */
const CAB = {
  fender: { back: 'open', ohm: 4, lp: 30, re: 3.75, le: 0.48e-3, eddy: 11.4, res: 18.4, fs: 107, q: 6.2, vas: 22.6, radius: 0.13, size: [0.673, 0.505, 0.267], count: 2, cone: CONES.c12n },
  dsl: { back: 'closed', ohm: 8, lp: 25, re: 6.77, le: 0.84e-3, eddy: 50, res: 45, fs: 85, q: 6, vas: 35, radius: 0.13, size: [0.77, 0.755, 0.365], count: 4, cone: CONES.g12t75 },
  marshall: { back: 'closed', ohm: 8, lp: 25, re: 6.9, le: 0.84e-3, eddy: 50, res: 45, fs: 85, q: 6, vas: 35, radius: 0.13, size: [0.77, 0.755, 0.365], count: 4, cone: CONES.g1265 },
  orange: { back: 'closed', ohm: 15, lp: 25, re: 12.11, le: 1.56e-3, eddy: 93, res: 83, fs: 55, q: 6, vas: 60, radius: 0.13, size: [0.78, 0.74, 0.37], count: 4, cone: CONES.g12h },
  vox: { back: 'open', ohm: 8, lp: 25, re: 6.4, le: 0.84e-3, eddy: 50, res: 45, fs: 75, q: 6, vas: 45, radius: 0.13, size: [0.69, 0.515, 0.26], count: 2, cone: CONES.blue },
  bassman: { back: 'open', ohm: 2, lp: 30, re: 1.87, le: 0.14e-3, eddy: 4.1, res: 23.8, fs: 96, q: 22, vas: 27.4, radius: 0.105, size: [0.597, 0.568, 0.27], count: 4, cone: CONES.p10r },
  svt: { back: 'closed', ohm: 4, lp: 40, re: 3.44, le: 0.57e-3, eddy: 9.9, res: 66.9, fs: 52, q: 12.7, vas: 66.4, radius: 0.105, size: [0.66, 1.219, 0.406], count: 8, cone: CONES.b810 },
  hartke: { back: 'ported', vents: { count: 2, radius: 0.035, deep: 0.019 }, ohm: 8, lp: 100, re: 6.88, le: 1.14e-3, eddy: 19.8, res: 133.8, fs: 52, q: 12.7, vas: 66.4, radius: 0.105, size: [0.61, 0.61, 0.381], count: 4, cone: CONES.b810 },
  jc: { back: 'open', ohm: 8, lp: 100, re: 7.5, le: 0.96e-3, eddy: 22.8, res: 50.4, fs: 75, q: 6.2, vas: 45, radius: 0.13, size: [0.76, 0.56, 0.28], count: 2, cone: CONES.jc },
};
/** 実物の箱の形 */
export const backOf = (kind) => CAB[kind].back;
/**
 * 箱に入れたときのスピーカー。密閉は中の空気がばねになって、共振の高さと鋭さが √(1 + vas/箱の空気) 倍になる
 * （電気の部品では、コーンのばねのコイルが 1/(1 + vas/箱の空気) になる）。開放は空気を閉じ込めないので、そのまま
 */
export function boxed(cab, back) {
  const [w, h, d] = cab.size, air = (w - 0.036) * (h - 0.036) * (d - 0.066) * 1000 / cab.count; // 1本あたりの空気（L）。板は 18mm、前のネットの奥まりは 30mm（推定）
  const stiff = back === 'closed' ? sqrt(1 + cab.vas / air) : 1, q = cab.q * stiff;
  const loss = 1 / (1 + q / (back === 'closed' ? 8 : 15)); // 箱のすき間や板が吸う分（密閉の箱でよくある値。開放は推定）
  // 穴の共振 = 音の速さ/2π × √(穴の広さ / (箱の空気 × 穴の空気の長さ))。長さは板の厚さに、両端で一緒に動く空気（半径の 0.85 倍ずつ）を足す
  const port = back === 'ported' && { air: air / cab.vas, f: 343 / (2 * PI) * sqrt(cab.vents.count * PI * cab.vents.radius ** 2 / (air * cab.count / 1000 * (cab.vents.deep + 1.7 * cab.vents.radius))) };
  return { ...cab, fs: cab.fs * stiff, q: q * loss, res: cab.res * loss, ...(port && { port }) };
}
export const AMPS = {
  fender: {
    name: 'Twin', bass: false, knobs: { gain: 0.45, bass: 0.3, mid: 0.7, treble: 0.7, master: 0.5 },
    input: { b: 410, cc: 1e-6 }, tone: { rt: 250e3, rb: 250e3, rm: 10e3, r4: 100e3, ct: 250e-12, cb: 100e-9, cm: 47e-9, src: 38e3, fender: true, log: true }, toneAfter: 0,
    stages: [{}, { b: 410, rk: 820, cc: 47e-9, pot: 1e6, stop: 1e3 }],
    splitter: { tube: '12AT7', b: 450, cin: 1e-9, nfb: 820, foot: 100, tail: 22e3, bias: -52 },
    power: { tube: '6L6GC', pairs: 2, b: 460, screen: 458, bias: -52, raa: 2000, flux: 0.9, sag: { r: 60, c: 100e-6 } },
    level: 0.607,
  },
  marshall: {
    name: 'JCM800', bass: false, knobs: { gain: 0.75, bass: 0.5, mid: 0.6, treble: 0.6, master: 0.55, presence: 0 },
    input: { rk: 2.7e3, ck: 0.68e-6, b: 330 }, tone: { rt: 250e3, rb: 1e6, rm: 25e3, r4: 33e3, ct: 500e-12, cb: 22e-9, cm: 22e-9 }, toneAfter: 2,
    stages: [{ rk: 2.7e3, ck: 0.68e-6 }, { rk: 10e3, ck: 0, stop: 1e3, b: 330, pot: 1e6, potBright: 1e-9, series: 470e3, seriesBright: 470e-12 }, { rk: 820, ck: 0, stop: 470e3, bright: 470e-12, leak: 470e3, b: 320, follow: 100e3 }],
    splitter: { b: 420, nfb: 100e3, foot: 4.7e3, tail: 10e3, cc: 22e-9, rg: 150e3, bias: -40 },
    power: { tube: 'EL34', pairs: 2, b: 482, screen: 478, bias: -40, raa: 1700, flux: 0.8, sag: { r: 100, c: 100e-6 } },
    level: 0.117,
  },
  dsl: {
    name: 'JCM2000', bass: false, mode: 'lead1', modes: { clean: { gain: 0.7, master: 0.85 }, crunch: { gain: 0.6, master: 0.5 }, lead1: {}, lead2: {} }, knobs: { gain: 0.5, bass: 0.5, mid: 0.5, treble: 0.55, master: 0.4, presence: 0 },
    tone: { rt: 200e3, rb: 1e6, rm: 22e3, r4: 33e3, ct: 470e-12, cb: 22e-9, cm: 22e-9, load: 500e3 }, toneAfter: 2,
    stages: [{}, { rk: 1e3, ck: 0, stop: 100e3, leak: 25e3, b: 455, follow: 100e3 }],
    // 帰還は 4Ω の端子から 47kΩ。8Ω の端子の電圧で計算しているので、√2 倍の抵抗と同じ
    splitter: { b: 450, nfb: 66.5e3, foot: 4.7e3, tail: 10e3, cc: 22e-9, rg: 220e3, stop: 0, bias: -41.4, grid: 110e3, cg: 64e-12 },
    power: { tube: 'EL34', pairs: 2, b: 470, screen: 466, bias: -41.4, raa: 1700, flux: 0.8, sag: { r: 100, c: 165e-6 } },
    level: 0.16,
  },
  orange: {
    name: 'OR120', bass: false, orange: true, knobs: { gain: 0.6, bass: 0.5, treble: 0.6, fac: 0.2, drive: 0.3 }, stages: [{}],
    splitter: { bias: -37 },
    power: { tube: 'EL34', pairs: 2, b: 480, screen: 470, bias: -37, raa: 1850, flux: 0.8, sag: { r: 100, c: 100e-6 } },
    level: 0.141,
  },
  vox: {
    name: 'AC30', bass: false, knobs: { gain: 0.55, bass: 0.5, mid: 0.5, treble: 0.6, master: 0.6, cut: 0 }, noMid: true,
    input: { rp: 220e3, b: 275, cc: 500e-12, rl: 500e3 }, tone: { rt: 1e6, rb: 1e6, rm: 10e3, r4: 100e3, ct: 50e-12, cb: 22e-9, cm: 22e-9 }, toneAfter: 1,
    stages: [{}, { rk: 1.5e3, ck: 0, b: 275, cc: 1e-6, pot: 500e3, potBright: 100e-12, stop: 1e3, follow: 56e3 }],
    // 帰還なし。出力管はカソードの抵抗で自分の位置が決まり、大きい音で動く
    splitter: { b: 275, rp1: 100e3, rp2: 100e3, rk: 1.2e3, cin: 47e-9, nfb: 1e9, foot: 100, tail: 47e3, bias: 0, clamp: 10, cut: 250e3 },
    power: { tube: 'EL84', pairs: 2, b: 320, screen: 318, bias: -10, cathode: { r: 47, c: 250e-6 }, raa: 4000, flux: 0.7, sag: { r: 150, c: 100e-6 } },
    level: 0.352,
  },
  jc: { name: 'JC-120', bass: false, solid: true, knobs: { gain: 0, bass: 0.5, mid: 0.5, treble: 0.55, master: 0.1 }, tone: { rt: 250e3, rb: 250e3, rm: 10e3, r4: 100e3, ct: 150e-12, cb: 82e-9, cm: 47e-9, fender: true, rx: 1e3 }, level: 0.061 },
  svt: {
    name: 'SVT', bass: true, knobs: { gain: 0.6, bass: 0.55, mid: 0.5, treble: 0.5, master: 0.5 },
    input: { rp: 220e3, rk: 3.3e3, ck: 0, cc: 0.1e-6 }, tone: { james: true }, toneAfter: 1,
    stages: [{}, { rp: 47e3, rk: 4.7e3, ck: 0, cc: 10e-9, pot: 1e6, linear: true, stop: 1e3 }, { middle: true }],
    splitter: { svt: true },
    power: { tube: '6550', pairs: 3, b: 660, screen: 350, bias: -47, raa: 1900, flux: 3, sag: { r: 25, c: 80e-6 } },
    level: 0.746,
  },
  hartke: {
    name: 'HA3500', bass: true, chips: true, labels: { gain: 'TUBE' },
    knobs: { gain: 0.5, solid: 0.5, comp: 0.3, bass: 0.5, treble: 0.5, master: 0.4, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`eq${i + 1}`, 0.5])) },
    level: 0.04,
  },
  bassman: {
    name: 'Bassman', bass: true, knobs: { gain: 0.6, bass: 0.55, mid: 0.6, treble: 0.5, master: 0.6, presence: 0 },
    input: { tube: '12AY7', rk: 820, ck: 250e-6, b: 325, stop: 34e3 }, tone: { rt: 250e3, rb: 1e6, rm: 25e3, r4: 56e3, ct: 250e-12, cb: 20e-9, cm: 20e-9 }, toneAfter: 1,
    stages: [{}, { rk: 820, ck: 0, b: 325, pot: 1e6, stop: 270e3, leak: 270e3, follow: 100e3 }],
    splitter: { b: 385, cin: 20e-9, nfb: 27e3, foot: 5e3, tap: true, tail: 10e3, bias: -48 },
    power: { tube: '6L6GC', pairs: 1, b: 432, screen: 430, bias: -48, raa: 4000, flux: 1.4, sag: { r: 120, c: 40e-6 } },
    level: 0.74,
  },
};

/* ----- スピーカーの先（コーンの割れる高い音と、箱） ----- */
function biquad(rate, type, f, q, db = 0) {
  const w = 2 * PI * min(f, rate * 0.45) / rate, c = Math.cos(w), alpha = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
  let b, a;
  if (type === 'peak') { b = [1 + alpha * A, -2 * c, 1 - alpha * A]; a = [1 + alpha / A, -2 * c, 1 - alpha / A]; }
  else if (type === 'low') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + alpha, -2 * c, 1 - alpha]; }
  else if (type === 'shelf') { // 低い音だけを db 変える
    const r = 2 * sqrt(A) * alpha;
    b = [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r)]; a = [A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r];
  } else { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + alpha, -2 * c, 1 - alpha]; }
  const [b0, b1, b2] = b.map((v) => v / a[0]), a1 = a[1] / a[0], a2 = a[2] / a[0];
  let z1 = 0, z2 = 0;
  return (x) => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; return y; };
}
function cabinet(rate, cab, back) {
  const chain = cab.cone.map((filter) => biquad(rate, ...filter));
  // グラフは真正面の値。高い音は前へ細く飛ぶので、正面から20°ずれた所で聞くと小さくなる
  //（半径 a の丸い板の式 2J1(x)/x、x = 2πfa sin20°/343 を、6dB の段で近似した）
  chain.push(biquad(rate, 'shelf', 286 / cab.radius, 0.7, 6));
  chain.push(biquad(rate, 'high', 30, 0.7), biquad(rate, 'shelf', 115 / cab.size[0], 0.7, -3)); // 箱の幅より長い波は後ろへも広がり、前では小さい（床の反射で半分戻る）
  if (back === 'open') {
    // コーンの裏の音は逆向きで、箱の縁を回って少し遅れて前に届き、打ち消す。波の短い高い音は回り込みにくい
    const path = cab.size[0] / 2 + cab.size[2]; // 裏の音が箱の横を回って前に来る道のり（m）
    const line = new Float32Array(max(1, Math.round(path / 343 * rate))), shadow = lowPass(rate, 500);
    let at = 0;
    const far = 1 / (1 + path); // 1m 離れて聞く。裏の音は、その分だけ遠い
    chain.push((x) => { const late = line[at]; line[at] = x; at = (at + 1) % line.length; return x - far * shadow(late); });
  }
  return (x) => { for (let i = 0; i < chain.length; i++) x = chain[i](x); return x; };
}

/* ----- 真空管を使わないアンプ（JC） -----
 * 値は JC-120UT のサービス資料（2000年）の、歪みのあるチャンネル。FET で 10 倍 → トーン回路 → FET で受けて → 音量 → FET で 10 倍。
 * 歪みは、FET の増幅の出口から入口へ、向かい合わせのダイオードで戻す形。音量のつまみの上で、元の音に混ざる
 */
const rails = (x, top) => x / (1 + (abs(x) / top) ** 8) ** 0.125; // 電源の電圧で、急に頭打ちになる

/**
 * 節点: 1 入力, 2・3・4・5 1つ目の FET の手前・ゲート・ドレイン・ソース, 6〜11 トーン回路, 12・13・14・15 受けの FET
 */
function jcFront(rate, tone) {
  const [list, turn, out] = toneParts({ ...tone, load: 1e8 }, 4, 4);
  const c = new Circuit(15, [
    ['V', 1, 33e3, 0, 'in'], ['C', 1, 0, 150e-12], ['C', 1, 2, 68e-9], ['R', 2, 3, 680], ['V', 3, 681.8e3, 26 * 1.8 / 69.8], ['C', 3, 4, 33e-12], ['J', 3, 4, 5], ['V', 4, 15e3, 26], ['R', 5, 0, 1229],
    ...list,
    ['C', out, 12, 68e-9], ['R', 12, 13, 680], ['V', 13, 714e3, 9.5], ['J', 13, 14, 15], ['V', 14, 10, 19], ['R', 15, 0, 68e3],
  ], rate);
  c.settle([-0.3, 13, -0.4, 9]);
  const input = c.source('in');
  return { circuit: c, knobs: (k) => turn(c, k), run(v) { input.v = v; c.step(); return c.x[15]; } };
}
/**
 * 節点: 1 入口, 2・3 元の音の道とつまみの上, 4 音量のつまみの中ほど, 5・6・7・8 後の FET, 9・10 歪みの FET の手前とゲート, 11 ダイオードの先, 12・13 ドレインとソース,
 *       14・15 歪みのつまみ, 16・17・18 歪みの音の道（17-18 が切り替えの FET）
 */
function jcBack(rate, from) {
  const c = new Circuit(18, [
    ['V', 1, 400, from, 'in'], ['C', 1, 2, 68e-9], ['R', 2, 3, 68e3], ['R', 3, 4, 500e3, 'vHi'], ['R', 4, 0, 500e3, 'vLo'],
    ['C', 4, 5, 68e-9], ['R', 5, 6, 680], ['V', 6, 681.5e3, 19 * 1.5 / 69.5], ['C', 6, 7, 3e-12], ['J', 6, 7, 8], ['V', 7, 15e3, 19], ['R', 8, 0, 1031],
    ['C', 1, 9, 68e-9], ['R', 9, 10, 33e3], ['V', 10, 686e3, 18.4 * 6.8 / 74.8], ['D', 10, 11], ['R', 10, 11, 1e8], ['C', 11, 12, 82e-9], ['C', 10, 12, 150e-12], ['J', 10, 12, 13], ['V', 12, 15e3, 18.4], ['R', 13, 0, 3.3e3],
    ['R', 13, 14, 330], ['C', 14, 15, 1e-6], ['R', 15, 0, 10e3, 'dist'], ['C', 12, 16, 68e-9], ['R', 16, 17, 6.8e3], ['R', 17, 0, 15e3], ['R', 17, 18, 1e9, 'switch'], ['R', 18, 0, 680e3], ['C', 18, 3, 68e-9],
  ], rate);
  c.settle([-0.4, 10, 0, -0.4, 9]);
  const input = c.source('in');
  return {
    circuit: c,
    knobs({ gain, master }) {
      c.set('vHi', 1e6 * (1 - master)); c.set('vLo', 1e6 * master); // 音量は B カーブ、歪みは C カーブ（右へ回すと 0Ω）
      c.set('dist', 10e3 * audio(1 - gain)); c.set('switch', gain > 0.001 ? 150 : 1e9);
      c.factor();
    },
    run(v) { input.v = v; c.step(); return c.x[7]; },
  };
}
export function jcPreamp(rate, tone) {
  const front = jcFront(rate, tone), back = jcBack(rate, front.circuit.x[15]);
  return {
    front: front.circuit, back: back.circuit,
    knobs(k) { front.knobs(k); back.knobs(k); },
    run: (v) => back.run(front.run(v)),
  };
}

/* ----- JCM2000（DSL100）の手前 -----
 * 回路図の番号で V1 → V2（位相反転の前の V3 は gainStage）。モードは4つで、リレーとスイッチがつなぎ方を変える:
 *   clean・crunch = CLASSIC GAIN の側（V1 の片側 → つまみ → V2）  lead1・lead2 = ULTRA GAIN の側（V1 の両側 → V2）
 * 選んでいない側の道はアースに落ちる。光で動く抵抗（NSL-32）は、つながる側を 0Ω、切れる側を無しとする。
 * 図がかすれて読めない FET（TR1）の働きは、つながりから「ULTRA のときだけ V2 のカソードのコンデンサを効かせる」と読んだ
 */
const GLASS = (g, p, k, tube) => [['T', g, p, k, tube], ['C', g, p, 2.2e-12], ['C', g, k, 1.6e-12]];
const IDLE = 0.97e-3; // V1 のもう片側の、音が無いときの電流（A）
/** 1つ目。節点: 1 入力, 2・3・4 V1 のグリッド・板・カソード, 5 出口のコンデンサの先, ほかはチャンネルごと。つまみの中ほど（clean・crunch）か、2つ目の板のコンデンサの先（lead）が出口 */
function dslFront(rate, mode) {
  const ultra = mode.startsWith('lead'), first = [
    ['V', 1, 1e3, 0, 'in'], ['R', 1, 2, 68e3], ['R', 2, 0, 1e8], ...GLASS(2, 3, 4), ['V', 3, 220e3, 427], ['C', 3, 4, 100e-12], ['R', 4, 0, 1.8e3], ['C', 4, 0, 4.7e-6], ['C', 3, 5, 22e-9], ['R', 5, 0, 1e6],
  ];
  // 6 つまみの上, 7 つまみの中ほど
  const pot = [['R', 6, 7, 500e3, 'hi'], ['R', 7, 0, 500e3, 'lo']];
  const classic = [...pot, ['C', 6, 7, 100e-12], ['R', 7, 0, 1e6]], clean = [
    ['C', 5, 8, 220e-12], ['R', 8, 9, 82e3], ['R', 5, 10, 100e3], ['R', 9, 10, 150e3], ['R', 10, 0, 1e6], ['C', 10, 11, 47e-9], ['R', 11, 0, 10e3], ['R', 9, 6, 100e3],
  ], crunch = [['C', 5, 8, 4.7e-9], ['R', 8, 6, 470e3], ['C', 8, 6, 470e-12], ['C', 6, 7, 1e-9]];
  const lead = [
    ['C', 5, 8, 4.7e-9], ['C', 8, 9, 2.2e-9], ['R', 9, 6, 4.7e3], ['R', 8, 6, 470e3], ...pot, ['C', 6, 7, 470e-12], mode === 'lead1' ? ['R', 6, 0, 150e3] : ['C', 7, 0, 470e-12],
    ...GLASS(7, 10, 11), ['V', 10, 100e3, 412], ['C', 10, 0, 470e-12], ['R', 11, 0, 1.8e3], ['C', 11, 12, 1e-6], ['R', 12, 0, mode === 'lead2' ? 1 : 10e3],
    ['C', 10, 13, 4.7e-9], ['R', 13, 0, 1e6], ['R', 13, 0, 480e3 + 1e6],
  ];
  const c = new Circuit(ultra ? 13 : mode === 'clean' ? 11 : 8, [...first, ...(ultra ? lead : [...classic, ...(mode === 'clean' ? clean : crunch)])], rate), input = c.source('in'), out = ultra ? 13 : 7;
  c.settle(ultra ? [-1.2, 230, -1.5, 260] : [-1.2, 230]);
  return {
    circuit: c,
    turn({ gain }) { const x = audio(gain); c.set('hi', 1e6 * (1 - x) + 10); c.set('lo', 1e6 * x + 10); c.factor(); },
    run(v) { input.v = v; c.step(); return c.x[out]; },
  };
}
/** 2つ目。節点: 1 入力, 2・3・4 と 6・7・8 V2 の2つ, 5 間のコンデンサの先, 9 カソードのコンデンサの下, 10・11 出口の分け前（1/11 に落とす） */
function dslMiddle(rate, mode) {
  const ultra = mode.startsWith('lead');
  const c = new Circuit(11, [
    ['V', 1, 100, 0, 'in'], ['R', 1, 2, 480e3, 'from'], ['R', 2, 0, ultra ? 1e6 : 1e8], ...(ultra ? [['C', 2, 0, 470e-12]] : []),
    ...GLASS(2, 3, 4), ['V', 3, 100e3, 416], ['R', 4, 0, 4.7e3], ['C', 3, 5, 22e-9], ['R', 5, 6, 470e3], ['R', 6, 0, 470e3],
    ...GLASS(6, 7, 8), ['V', 7, 100e3, 436], ['R', 8, 0, 2.2e3], ['C', 8, 9, 1e-6], ['R', 9, 0, ultra ? 85 : 100e3], ['C', 7, 10, 22e-9], ['R', 10, 11, 220e3], ['R', 11, 0, 22e3], ['R', 11, 0, 126e3],
  ], rate), input = c.source('in');
  c.settle([-2.5, 270, -1.8, 260]);
  return {
    circuit: c,
    turn({ gain }) { if (ultra) return; const x = audio(gain); c.set('from', 1e6 * x * (1 - x) + 100); c.factor(); }, // つまみの中ほどから見た抵抗
    run(v) { input.v = v; c.step(); return c.x[11]; },
  };
}

/* ----- Orange OR120 -----
 * 1974年の回路図の値。V1 の増幅 → 低音・高音 → ゲイン → V1 のもう片側（手前）、F.A.C. → V2 の増幅（カソードに帰還が戻る）→ V2 のもう片側で逆向きの2つに分ける（後半）。
 * 前半の節点: 1 入力, 2・3・4 V1 のグリッド・板・カソード, 5 結合コンデンサの先, 6・7・8 低音の上・中ほど・下, 9 ゲインの上, 10・11 高音の上・下, 12 ゲインの中ほど = もう片側のグリッド, 13・14 板・カソード, 15 出口
 */
function orangeFront(rate) {
  const c = new Circuit(15, [
    ['V', 1, 1e3, 0, 'in'], ['R', 1, 2, 68e3], ['R', 2, 0, 1e6], ...GLASS(2, 3, 4), ['V', 3, 220e3, 330], ['R', 4, 0, 2.2e3], ['C', 4, 0, 47e-6], ['C', 3, 5, 68e-9],
    ['R', 5, 6, 100e3], ['R', 6, 7, 500e3, 'bHi'], ['C', 6, 7, 2.2e-9], ['R', 7, 8, 500e3, 'bLo'], ['C', 7, 8, 22e-9], ['R', 8, 0, 22e3], ['R', 7, 9, 100e3],
    ['C', 5, 10, 1.5e-9], ['R', 10, 9, 500e3, 'tHi'], ['R', 9, 11, 500e3, 'tLo'], ['C', 11, 0, 10e-9],
    ['R', 9, 12, 500e3, 'hi'], ['R', 12, 0, 500e3, 'lo'], ['C', 9, 12, 330e-12],
    ...GLASS(12, 13, 14), ['V', 13, 220e3, 330], ['R', 14, 0, 2.2e3], ['C', 14, 0, 47e-6], ['C', 13, 15, 68e-9], ['R', 15, 0, 1.1e6],
  ], rate), input = c.source('in');
  c.settle([-1.5, 170, -1.5, 170]);
  return {
    circuit: c,
    turn(k) {
      for (const [id, up, down] of [['bass', 'bHi', 'bLo'], ['treble', 'tHi', 'tLo'], ['gain', 'hi', 'lo']]) { const x = audio(k[id]); c.set(up, 1e6 * (1 - x)); c.set(down, 1e6 * x); }
      c.factor();
    },
    run(v) { input.v = v; c.step(); return c.x[15]; },
  };
}
/** F.A.C. の6つの位置。回すほどコンデンサが直列に増えて、低い音が減る */
const FAC = [0, 4.7e-9, 4.7e-9, 2.2e-9, 1e-9, 330e-12];
/**
 * 節点: 1 入口, 2 F.A.C. の先, 3・4・5 V2 のグリッド・板・カソード, 6・7 もう片側の板・カソード, 8 H.F. ドライブのつまみの中ほど, 9・10 結合コンデンサの先, 11・12 出力管のグリッド, 13 出力管のカソード
 */
function orangeDriver(rate, { bias }) {
  const c = new Circuit(13, [
    ['V', 1, 1e3, 0, 'in'], ['R', 1, 2, 1, 'direct'], ['C', 1, 2, 4.7e-9], ['R', 2, 3, 100e3], ['R', 3, 0, 1e6],
    ...GLASS(3, 4, 5), ['V', 4, 390e3, 370], ['C', 4, 0, 1e-9], ['R', 5, 0, 1.5e3], ['R', 5, 8, 500, 'over'], ['R', 8, 0, 500, 'under'], ['C', 8, 0, 0.47e-6], ['V', 5, 15e3, 0, 'nfb'],
    ...GLASS(4, 6, 7), ['V', 6, 100e3, 370], ['R', 7, 0, 100e3], ['C', 6, 9, 68e-9], ['C', 7, 10, 68e-9], ['V', 9, 220e3, bias], ['V', 10, 220e3, bias],
    ['R', 9, 11, 1.1e3], ['R', 10, 12, 1.1e3], ['C', 11, 0, 64e-12], ['C', 12, 0, 64e-12], ['V', 13, 1, 0], ['G', 11, 13], ['G', 12, 13],
  ], rate), input = c.source('in'), back = c.source('nfb'), chain = c.caps[0], solve = () => { c.linear(); c.tubes(10, 40, 3e-3); c.sense(); };
  c.settle([-0.7, 87, -1.2, 185, bias, bias]);
  c.watch(back);
  return {
    circuit: c, a: bias, b: bias, da: 0, db: 0,
    turn(k) {
      const at = Math.round(k.fac * (FAC.length - 1));
      c.set('direct', at ? 1e12 : 1);
      chain.v = at ? 1 / FAC.slice(1, at + 1).reduce((sum, v) => sum + 1 / v, 0) : 4.7e-9;
      c.set('over', 1e3 * (1 - k.drive) + 1); c.set('under', 1e3 * k.drive + 1);
      c.factor(); c.watch(back);
    },
    // カソードから出る側（a）が、帰還を打ち消す向きになる
    run(v, speaker) { input.v = v; back.v = speaker; solve(); this.a = c.x[12]; this.b = c.x[11]; this.da = c.moved(12); this.db = c.moved(11); },
    commit(speaker) {
      const d = speaker - back.v;
      if (this.far(d)) { back.v = speaker; solve(); } else for (let q = 1; q <= c.n; q++) c.x[q] += c.moved(q) * d;
      c.advance();
    },
    far(d) { return abs(d) > 0.3; },
  };
}

/* ----- Hartke HA3500 -----
 * 12AX7 の道（固定のトーン回路 → TUBE のつまみ）と、オペアンプだけの道（SOLID のつまみ）を混ぜる → コンプ → 低い音を切る → コントゥアー → 10本の EQ → 音量 → 出力段。
 * オペアンプの回路も、図の抵抗とコンデンサのまま解く。50kHz より上だけに効くコンデンサと、1Hz より下を切るだけのコンデンサは省いた。EQ の切り替えは IN、裏の BAL は真ん中、SEND・RETURN は何もつながない
 */
const CHIP = 13.5; // オペアンプの頭打ち。電源は ±15V（出口が届く高さは推定）
/** 抵抗とコンデンサとオペアンプだけの段。turn(c, k) = つまみ、ids = 効くつまみ（動いたときだけ組み直す） */
function chipStage(rate, size, parts, out, ids, turn) {
  const c = new Circuit(size, parts, rate), input = c.source('in');
  let was = '';
  return {
    circuit: c,
    turn(k) { const now = ids.map((id) => k[id]).join(); if (now === was) return; was = now; turn(c, k); c.factor(); },
    run(v) { input.v = v; c.step(); return rails(c.x[out], CHIP); },
  };
}
/**
 * 真空管の道。1つ目の板に、もう片側のカソードフォロワが直結。
 * 節点: 1 入力, 2・3・4 グリッド・板・カソード, 5・6 フォロワの板・カソード, 7 トーン回路の入口, 8 1kΩ の先, 9・10・11・12 トーン回路の継ぎ目, 13 出口
 */
function hartkeTube(rate) {
  const c = new Circuit(13, [
    ['V', 1, 1, 0, 'in'], ['C', 1, 2, 0.22e-6], ['R', 2, 0, 1e6], ...GLASS(2, 3, 4), ['V', 3, 100e3, 200], ['C', 3, 0, 180e-12], ['R', 4, 0, 4.7e3],
    ['V', 5, 10, 200], ...GLASS(3, 5, 6), ['R', 6, 0, 100e3], ['C', 6, 7, 0.1e-6], ['R', 7, 0, 1e6],
    ['R', 7, 8, 1e3], ['C', 8, 9, 1e-9], ['R', 7, 10, 56e3], ['C', 10, 11, 0.22e-6], ['C', 10, 12, 0.047e-6], ['R', 9, 11, 100e3], ['R', 11, 12, 100e3], ['R', 12, 0, 5.6e3], ['C', 12, 0, 0.033e-6],
    ['R', 9, 13, 120e3], ['R', 13, 0, 150e3], ['C', 13, 0, 300e-12],
  ], rate), input = c.source('in');
  c.settle([-1.5, 130, -1, 65]);
  return { circuit: c, run(v) { input.v = v; c.step(); return rails(c.x[13], CHIP); } };
}
/** TUBE・SOLID のつまみ（50kΩ）。オペアンプの帰還の抵抗で、0〜10倍。節点: 1 入力, 2 コンデンサの先, 3 −の入口, 4 出口 */
const hartkeGain = (rate, id, cap) => chipStage(rate, 4, [['V', 1, 1, 0, 'in'], ['C', 1, 2, cap], ['R', 2, 3, 4.99e3], ['R', 3, 4, 25e3, 'turn'], ['C', 3, 4, 150e-12], ['O', 0, 3, 4]], 4, [id], (c, k) => c.set('turn', 50e3 * k[id]));
/**
 * コンプ。入力の大きさを、ダイオードで対数にして、コンデンサにためる（上がるのは速く、下がるのは 2.2MΩ でゆっくり）→ 2連のつまみで、効き始める大きさと比を決める → 音量を下げる IC（SSM2018、30mV で 1dB）
 * 2連のつまみの向き（回すと両方とも図の上へ動く）は、どちらも上側に 10kΩ が付く事から読んだ
 */
function hartkeComp(rate) {
  const { is, vt } = DIODE, dt = 1 / rate, block = highPass(rate, 1.6), store = 10e-6, hold = 2.2e-6;
  let held = -0.24, sent = 0, blend = 0, lift = 0;
  return {
    get db() { return -sent / 0.03; },
    turn({ comp }) {
      const x = audio(comp), up = 1 / (1 / (50e3 * (1 - x) + 1) + 1e-4), down = 50e3 * x + 1; // つまみの上側には 10kΩ が並ぶ
      blend = down / (up + down);
      const low = -15 * 1.5 / 11.5, foot = 1304 + down; // もう1連は −15V と、10kΩ・1.5kΩ で分けた電圧の間
      lift = 0.0075 * (15 - (15 + low) * up / (up + foot));
    },
    /** 入力の電圧 → 音量の倍率 */
    run(v) {
      const a = (block(v) / 10e3 + held / 10e6) / (2 * is), log1 = -Math.sign(a) * vt * log(abs(a) + sqrt(a * a + 1));
      const w = min(20, (log1 - held) / vt), e = is * exp(w), flow = min(0.02, e - is);
      held += dt * (flow - (held + 15) / 2.2e6 - held / 10e6) / (store + dt * min(e, 0.02) / vt);
      const want = min(CHIP, (held * 1.0075 + lift) * blend * (1 + 33 / 4.7)), idle = sent * 37.7 / 40.4; // ダイオードは押すだけで、引かない
      sent += dt / hold * ((max(want, idle) - sent) / 2.7e3 - sent / 4.7e3);
      return exp(-sent / 0.03 * 0.115129);
    },
  };
}
/** 低い音を切る。節点: 1 入力, 2・3 コンデンサの先, 4 ＋の入口, 5 出口 */
const hartkeCut = (rate) => chipStage(rate, 5, [['V', 1, 1, 0, 'in'], ['C', 1, 2, 1e-6], ['R', 2, 0, 22e3], ['C', 2, 3, 0.056e-6], ['C', 3, 4, 0.056e-6], ['R', 3, 5, 47e3], ['R', 4, 0, 200e3], ['O', 4, 5, 5]], 5, [], () => {});
/** コントゥアーの高音と低音。節点: 1 入力, 2・3・4 つまみの左・中ほど・右, 5 出口, 6 −の入口（低音は、つまみの中ほどがそのまま −の入口） */
const contour = (id) => (c, k) => { c.set('hi', 100e3 * (1 - k[id])); c.set('lo', 100e3 * k[id]); };
const hartkeHigh = (rate) => chipStage(rate, 6, [['V', 1, 1, 0, 'in'], ['R', 1, 6, 20e3], ['R', 6, 5, 20e3], ['R', 1, 2, 2e3], ['R', 2, 3, 50e3, 'hi'], ['R', 3, 4, 50e3, 'lo'], ['R', 4, 5, 2e3], ['C', 3, 6, 0.047e-6], ['O', 0, 6, 5]], 5, ['treble'], contour('treble'));
const hartkeLow = (rate) => chipStage(rate, 5, [['V', 1, 1, 0, 'in'], ['R', 1, 3, 20e3], ['R', 3, 5, 20e3], ['R', 1, 2, 2e3], ['R', 2, 3, 50e3, 'hi'], ['R', 3, 4, 50e3, 'lo'], ['C', 2, 4, 0.22e-6], ['R', 4, 5, 2e3], ['O', 0, 3, 5]], 5, ['bass'], contour('bass'));
/**
 * 10本の EQ。つまみの中ほどから、コンデンサ c2 と IC の中の共振の回路でアースへ落とす。上げると帰還が減り、下げると入力が落ちる。
 * IC の中（ボルテージフォロワ、560Ω と 47kΩ）と外の c1 は、560Ω + 「コイル 560 × (47k − 560) × c1 と 46.44kΩ の並列」と全く同じ働きをする
 * 節点: 1 ＋の入口, 2 −の入口, 3 出口, あとは1本ごとに3つ（つまみの中ほど, c2 の先, 560Ω の先）
 */
const EQ = [[4.7, 0.22], [2.2, 0.1], [1, 0.047], [0.47, 0.027], [0.33, 0.01], [0.22, 0.0047], [0.056, 0.0039], [0.039, 0.0025], [0.022, 0.0015], [0.015, 0.001]]; // [c2, c1]（μF）
const hartkeEq = (rate) => chipStage(rate, 3 + EQ.length * 3, [
  ['V', 1, 4.7e3, 0, 'in'], ['R', 1, 0, 47e3], ['R', 2, 3, 4.7e3], ['C', 2, 3, 100e-12], ['O', 1, 2, 3],
  ...EQ.flatMap(([c2, c1], i) => { const w = 4 + i * 3; return [['R', 2, w, 50e3, `up${i}`], ['R', w, 1, 50e3, `down${i}`], ['C', w, w + 1, c2 * 1e-6], ['R', w + 1, w + 2, 560], ['L', w + 2, 0, 560 * 46440 * c1 * 1e-6], ['R', w + 2, 0, 46440]]; }),
], 3, EQ.map((_, i) => `eq${i + 1}`), (c, k) => EQ.forEach((_, i) => { c.set(`up${i}`, 100e3 * (1 - k[`eq${i + 1}`])); c.set(`down${i}`, 100e3 * k[`eq${i + 1}`]); }));
/*
 * 出力段の電源。図に電圧の数字が無いので、公表の出力（8Ω で 240W = 山が 62V、4Ω で 350W = 53V）の両方に合う値にした: 音が無いとき 75V、抵抗 5.2Ω。コンデンサ 4700μF は図の値。
 * 鳴らし続けると電圧が下がり、鳴り始めだけは大きく出る
 */
const HARTKE_SUPPLY = { top: 75, r: 5.2, c: 4700e-6 };
function hartkeAmp(rate, { cab, speaker, sound, level }) {
  const tube = hartkeTube(rate), warm = hartkeGain(rate, 'gain', 0.68e-6), solid = hartkeGain(rate, 'solid', 2.2e-6), comp = hartkeComp(rate), cut = hartkeCut(rate), high = hartkeHigh(rate), low = hartkeLow(rate), eq = hartkeEq(rate);
  const enter = highPass(rate, 8.8), foot = highPass(rate, 1 / (2 * PI * 680 * 22e-6)), load = outputLoad(rate, { raa: 4 * cab.ohm, leak: 1e-6, ...speaker });
  const { top, r, c } = HARTKE_SUPPLY, dt = 1 / rate, parts = [warm, solid, comp, cut, high, low, eq];
  let master = 0, plus = top, minus = top, current = 0, [side, squeezed, shaped, volts] = [0, 0, 0, 0];
  return {
    parts: { tube, warm, solid, comp, cut, high, low, eq }, circuits: [tube.circuit], load,
    get supply() { return min(plus, minus); }, get volts() { return volts; },
    turn(k) {
      for (const part of parts) part.turn(k);
      const under = 1 / (1 / (10e3 * k.master + 1e-3) + 1 / 1.5e3); // 音量のつまみ（10kΩ）の中ほどに、1.5kΩ がぶら下がる
      master = under / (under + 10e3 * (1 - k.master)) * 2;
    },
    /** 入力の電圧, 真空管の2つの電流, SOLID の道, コンプの先, EQ の先, 出力の上と下のトランジスタの電流, コーンの位置 */
    probe: (v) => [v, tube.circuit.i[1], tube.circuit.i[3], side, squeezed, shaped, max(0, current), max(0, -current), load.spring.i],
    run(v) {
      const x = -rails(v, CHIP); // 入口の IC は −1 倍
      side = solid.run(-x);
      const mixed = rails(-warm.run(tube.run(x)) - side, CHIP);
      squeezed = enter(mixed) * comp.run(x);
      // +7dB → SEND・RETURN の基板で 1/4 → 2倍
      const sent = rails(rails(squeezed * (1 + 27 / 22), CHIP) / 4 * 2, CHIP);
      shaped = eq.run(low.run(high.run(cut.run(sent))));
      const drive = rails(shaped * master, CHIP), want = drive + foot(drive) * 33 / 0.68;
      volts = rails(want, max(1, want > 0 ? plus : minus));
      const free = load.free();
      current = (volts - free) / load.z;
      load.push(current);
      plus += dt / c * ((top - plus) / r - max(0, current)); minus += dt / c * ((top - minus) / r - max(0, -current));
      return sound(load.mass.i - (load.hole ? load.hole.i * load.share : 0)) * level; // 穴から出る音は、コーンの動きと箱の空気の縮みの差
    },
  };
}

/*
 * SVT の入口のダイオード。抵抗の先に、向かい合わせの2本（推定）とコンデンサがつながる。
 * 抵抗とコンデンサの分 r を通した電圧 x → ダイオードの電圧 v（v + r × i(v) = x）を、先に解いて表にする
 */
function clipper(rate, cap, res) {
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

/** 初めのつまみ。モードのあるアンプは、チャンネルごとに違う */
export const knobsAt = (kind, mode = AMPS[kind].mode) => ({ ...AMPS[kind].knobs, ...AMPS[kind].modes?.[mode], ...(AMPS[kind].modes && { mode }) });

/** 1つのアンプ。run(入力の電圧) → 音。rate は回路を解く速さ */
export function createAmp(kind, knobs, rate) {
  const model = AMPS[kind], k = { ...knobsAt(kind, knobs?.mode), ...knobs };
  const cab = CAB[kind], back = k.back || cab.back, speaker = boxed(cab, back), sound = cabinet(rate, cab, back);
  const { mode } = k, chips = model.chips && hartkeAmp(rate, { cab, speaker, sound, level: model.level });
  const stages = chips ? [chips] : model.solid ? [] : [...(mode ? [dslFront(rate, mode), dslMiddle(rate, mode)] : model.orange ? [orangeFront(rate)] : [gainStage(rate, model.input)]), ...model.stages.slice(1).map((s) => (s.middle ? svtMiddle(rate) : gainStage(rate, { ...s, tone: model.tone })))];
  // カソードフォロワのある形は、トーン回路がその段の中にある
  const inside = stages.find((s) => s.knobs), tone = inside || (model.orange || chips ? { knobs() {} } : model.solid ? jcPreamp(rate, model.tone) : model.tone.james ? jamesStack(rate, model.tone) : toneStack(rate, model.tone));
  const split = model.solid || chips ? null : model.splitter.svt ? svtDriver(rate) : model.orange ? orangeDriver(rate, model.splitter) : splitter(rate, model.splitter);
  if (model.noMid) k.mid = 1; // ミドルのつまみが無い形は、抵抗1本で固定
  let goal = null, wait = 0;
  const apply = () => { tone.knobs(k); for (const s of stages) s.turn?.(k); split?.turn(k); };
  apply();
  // つまみは、音が途切れないように少しずつ動かす
  const glide = () => {
    if (!goal || ++wait < 32) return;
    wait = 0;
    let far = 0;
    for (const id of Object.keys(goal)) { const d = goal[id] - k[id]; far = max(far, abs(d)); k[id] = abs(d) < 1e-3 ? goal[id] : k[id] + d * 0.06; }
    apply();
    if (far < 1e-3) goal = null;
  };
  const turn = (next) => {
    goal = {};
    for (const id of Object.keys(model.knobs)) if (id in next && !(id === 'mid' && model.noMid)) goal[id] = next[id];
  };

  if (chips) return { turn, chips, circuits: chips.circuits, load: chips.load, probe: chips.probe, run(v) { glide(); return chips.run(v); } };

  if (model.solid) {
    const load = outputLoad(rate, { raa: 4 * cab.ohm, leak: 1e-6, ...speaker }); // raa = 4 × ohm は、巻き数の比が 1（トランスなし）
    const { front, back: rear } = tone, rest = rear.x[7], dc = highPass(rate, 2), mix = highPass(rate, 31), soft = lowPass(rate, 15.6e3);
    let current = 0;
    return {
      turn, preamp: tone,
      /** 絵に出す値: 入力の電圧, 入口・歪みの FET の電流, ダイオードの電流, 後の FET の電流, 出力の上と下のトランジスタの電流（押す側と引く側が交代で流す）, コーンの位置 */
      probe: (v) => [v, front.i[1], rear.i[4], rear.i[2], rear.i[1], max(0, current), max(0, -current), load.spring.i],
      run(v) {
        glide();
        // 1 + 68k/4.7k 倍 → ほかの音と混ぜる抵抗で 1/3 → 出力段は 1 + 68k/3.3k 倍（±36V で頭打ち。電源の電圧は図に無く、推定）
        const x = rails(soft(dc(tone.run(v) - rest)) * 15.5, 8.3) * 0.32;
        const out = rails(mix(x) * 0.909 * 21.6, 36);
        // 端子の電圧が out になるように電流を流す
        const free = load.free();
        current = (out - free) / load.z;
        load.push(current);
        return sound(load.mass.i) * model.level;
      },
    };
  }

  const guard = model.splitter.svt ? clipper(rate, 1, 2e3) : null; // SVT の入口の、向かい合わせのダイオード
  const power = powerAmp(rate, { ...model.power, speaker });
  let fed = 0; // スピーカーの端子の電圧（帰還の見当）
  const circuits = [...stages.map((s) => s.circuit), ...(split.head ? [split.head, ...split.halves.map((h) => h.c)] : [split.circuit])];
  const plates = circuits.flatMap((c) => c.devices.filter((d) => d.t).map((d) => [c.i, d.at + 1]));
  if (mode && !mode.startsWith('lead')) plates.splice(1, 0, [[IDLE], 0]); // CLASSIC の側では、V1 のもう片側は音が来ず、同じ電流が流れ続ける
  return {
    turn,
    /** 絵に出す値: 入力の電圧, 小さい真空管の板の電流（信号の順）, 出力管の2つの側の電流, スピーカーのコーンの位置 */
    probe: (v) => [v, ...plates.map(([i, at]) => i[at]), power.push2, power.push1, power.load.spring.i],
    power, circuits,
    run(v) {
      glide();
      let x = v;
      for (let i = 0; i < stages.length; i++) {
        if (i > 0) x *= model.stages[i]?.div ?? 1;
        x = stages[i].run(x);
        if (i === model.toneAfter && !inside) x = tone.run(x);
      }
      if (guard) x = guard(x);
      // 帰還の値を合わせる。見当で出力を解き、離れていれば、その値でもう一度。
      // 見当より上に出たら答えは上、下に出たら下にある（負の帰還）。行き過ぎたときは、間の半分にする
      let lo = -Infinity, hi = Infinity;
      for (let turn = 0; turn < 24; turn++) {
        split.run(x, fed);
        const guess = fed;
        fed = power.solve(split.b, split.a, split.db, split.da, guess);
        if (!split.far(fed - guess)) break;
        if (fed > guess) lo = guess; else hi = guess;
        if (fed <= lo || fed >= hi) fed = (lo + hi) / 2;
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

/** 絵に出す波形。入力が下から上へ 0 を横切った所から、span 秒を POINTS 点でとる（毎回同じ所から始まり、波形が止まって見える） */
export const POINTS = 128;
export function createTap(amp, rate, span) {
  const every = max(1, Math.round(span * rate / POINTS)), rest = Math.round(rate / 20); // 1秒に20回まで
  let data = null, n = 0, count = 0, wait = 0, last = 0;
  return {
    /** v = 入力の電圧。1枚とり終えたときだけ、点ごとに並んだ値（amp.probe の並び）を返す */
    take(v) {
      const up = last <= 0 && v > 0;
      last = v;
      if (!data) {
        if (++wait < rest || (!up && wait < rest * 2)) return null;
        n = count = 0; data = [];
      }
      if (count++ % every) return null;
      data.push(...amp.probe(v));
      if (++n < POINTS) return null;
      const full = Float32Array.from(data);
      data = null; wait = 0;
      return full;
    },
  };
}

/** rate = 元の速さ。process(input, output) は同じ長さの Float32Array */
export function createProcessor(kind, knobs, rate) {
  const amp = createAmp(kind, knobs, rate * OVER);
  const past = new Float64Array(TAPS * 2), fine = new Float64Array(WINDOW.length * 2);
  const rest = Float32Array.from(amp.probe(0)); // 音が無いときの値
  let at = 0, to = 0, tap = null, send = null;
  return {
    amp,
    /** 絵を見ている間だけ、波形を to へ渡す。span = 1枚の長さ（秒）。to が null なら止める */
    watch(span, to) { send = to; tap = to && createTap(amp, rate, span); },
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
        const shot = tap?.take(input ? input[n] : 0);
        if (shot) send(shot, rest);
      }
    },
  };
}

/* ----- AudioWorklet として動くとき。{ kind, knobs, scale, watch } を受け取る。scale = 入力の大きさをピックアップの電圧にする倍率、watch = 絵に出す波形の長さ（秒。0 なら送らない） ----- */
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('isim-amp', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.amp = null; this.kind = ''; this.back = ''; this.scale = 1; this.quiet = 0;
      this.input = new Float32Array(128);
      const make = () => { this.amp = createProcessor(this.kind, this.knobs, sampleRate); this.look(); };
      this.look = () => this.amp.watch(this.span, this.span ? (shot, rest) => this.port.postMessage({ kind: this.kind, shot, rest }, [shot.buffer]) : null);
      this.make = make; this.span = 0;
      this.port.onmessage = ({ data }) => {
        const span = data.watch || 0, looked = span !== this.span;
        this.span = span;
        this.scale = data.scale; this.knobs = data.knobs;
        const back = `${data.knobs.back || ''} ${data.knobs.mode || ''}`; // 箱とモードは、回路を組み直す
        if (data.kind !== this.kind || back !== this.back) { this.kind = data.kind; this.back = back; make(); this.quiet = 0; }
        else { this.amp.turn(data.knobs); if (looked) this.look(); }
      };
    }
    process(inputs, outputs) {
      const out = outputs[0][0], from = inputs[0]?.[0];
      let loud = false;
      for (let i = 0; i < out.length; i++) { const v = from ? from[i] * this.scale : 0; this.input[i] = v; if (v > 1e-5 || v < -1e-5) loud = true; }
      this.quiet = loud ? 0 : this.quiet + out.length;
      // 音が無くなって2秒たったら、解くのを休む（電池のため）
      if (this.amp && this.quiet < 2 * sampleRate) this.amp.process(this.input, out);
      if (!Number.isFinite(out[out.length - 1])) { out.fill(0); this.make(); } // 計算が壊れたら作り直す
      for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
      return true;
    }
  });
}
