/* =====================================================================
 *  assets/snare_voice.js — スネアの音: 1打の波形を計算する
 * =====================================================================
 *  録音した音は使わない。どんなスネアかは snare_sound.js がまとめた数字（spec）で受け取る。
 *  1秒を 44,100 コマに分け、次のものを1コマずつ同時に解く。
 *   1. 打面と裏面   張った円い膜の振動（ベッセル関数の形）の足し合わせ。強くたたくと張りが増して音が高くなる（Berger の近似）
 *   2. 胴の中の空気 円筒の中の空気の固有振動。2枚のヘッドは、これを通して押し合う
 *   3. 響き線       重りをつないだ弦を何本か並べ、裏面に当たったり離れたりする所を解く。当たる所の硬さは、ヘッドの張りから決まる
 *   4. スティック   重さのある点。当たる力は Hertz の接触の式
 *   5. 胴とフープ   輪の曲げ振動。材料の硬さ・重さ・内部の損失がここに効く。胴とヘッドは、ふちで押し合う
 *  聞く位置は、打面の近くに立てたマイク。胴の中心の軸から 25cm、打面から 25cm 上。ヘッドから外の空気へ出る音と、押し返される力は、円筒のまわりの空気を解いた表（snare_air.js。useAir で渡す）から読む。
 *  表に無い細かい・高い振動は、広い板に付いた円板の放射の式で求める。部屋の反射は snare_room.js が後から足す。
 *  重い計算なので、画面では Worker として動かす（最後の部分。読み込みは snare_play.js）。ほかのファイルは import しない。
 * ===================================================================== */
const { PI, sin, cos, sqrt, abs, exp, max, min } = Math;
const AIR = 1.2, C = 343, STICKY = 1.8e-5; // 空気の密度 kg/m³、音の速さ m/s、粘り Pa·s
const TOP = 9000; // これより高い膜の振動は、当たる力がそのまま音になる分（下の direct）で表す
const MIC = 60 * PI / 180; // 部屋へ出る音の向き（打面の真上からの角度）
const CLOSE = 0.35; // 胴の中心からマイクまで m
// 表に無い高い音が届く割合。板に付いた円板の 1m 先の音を 1 とした、表の上の方（ka 7〜15）での比。[マイク, 1m 先の斜め上, 1m 先の斜め下]
const REACH = [[3.3, 1, 0.28], [0.33, 0.28, 1]]; // 打面, 裏面

/* ----- 胴の外の空気 ----- */
let outside = null;
/** 外の空気の表（snare_air.js の SNARE_AIR）を使う */
export function useAir(table) {
  const drums = table.drums.map(({ depth, scale, data }) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    return { depth, scale, ints: new Int16Array(bytes.buffer) };
  });
  outside = { ...table, drums, rows: new Map(table.shapes.map(([m, n], i) => [`${m}:${n}`, i])) };
  models.clear();
}
/**
 * 振動 (m, n) が高さ f で動くときの、表の値。ka の刻みの間は、前後4点を通る曲線でつなぐ。表に無ければ null
 * { near・far = 打面の側・裏面の側にあるときの、1m 先の音圧 / 速さ [実部, 虚部]、close・closeFar = 同じく、打面の近くのマイクでの値, resist = 逃げる力, heavy = 付いて動く空気の重さ, across = 反対側のヘッドを押す力 }
 */
function airAt(m, n, f, radius, depth) {
  const row = outside?.rows.get(`${m}:${n}`), at = outside ? (2 * PI * f / C * radius - outside.from) / outside.step : 0;
  if (row === undefined || at > outside.count - 1) return null;
  const { scale, ints } = outside.drums.reduce((a, b) => (abs(b.depth - depth) < abs(a.depth - depth) ? b : a));
  const i = min(outside.count - 2, max(0, Math.floor(at))), t = max(0, at - i);
  const value = (c) => {
    const [a, b, d, e] = [i - 1, i, i + 1, i + 2].map((k) => ints[(row * outside.count + min(outside.count - 1, max(0, k))) * 11 + c]);
    return (b + t * ((d - a) / 2 + t * (a - 2.5 * b + 2 * d - e / 2 + t * ((e - a) / 2 + 1.5 * (b - d))))) * scale[row][c] / 32767;
  };
  const small = at < 0 ? (at * outside.step + outside.from) / outside.from : 1; // 表より低い音は、逃げる力も音も小さくなる
  return { near: [value(0) * small, value(1) * small], far: [value(2) * small, value(3) * small], resist: max(0, value(4)) * small ** 2, heavy: value(5), across: max(0, value(6)) * small ** 2, close: [value(7) * small, value(8) * small], closeFar: [value(9) * small, value(10) * small] };
}

/* ----- ベッセル関数 ----- */
/** J_0(x)〜J_top(x)。大きい次数から下へたどる（Miller の方法） */
export function besselAll(top, x) {
  const out = new Float64Array(top + 1);
  if (abs(x) < 1e-9) { out[0] = 1; return out; }
  const start = 2 * Math.ceil((max(top, abs(x)) + 30) / 2);
  let next = 0, now = 1e-30, sum = 0;
  for (let k = start; k > 0; k--) {
    const prev = (2 * k / x) * now - next;
    next = now; now = prev;
    if (k - 1 <= top) out[k - 1] = now;
    if ((k - 1) % 2 === 0) sum += k - 1 === 0 ? now : 2 * now;
    if (abs(now) > 1e100) { now *= 1e-100; next *= 1e-100; sum *= 1e-100; for (let i = k - 1; i <= top; i++) out[i] *= 1e-100; }
  }
  for (let i = 0; i <= top; i++) out[i] /= sum;
  return out;
}
export const J = (m, x) => besselAll(m, x)[m];
const zeroCache = new Map();
/** J_m の零点（prime なら J_m' の零点）を limit まで */
export function zeros(m, limit, prime = false) {
  const key = `${m}:${limit}:${prime}`;
  if (!zeroCache.has(key)) {
    const f = prime ? (x) => { const v = besselAll(m + 1, x); return m === 0 ? -v[1] : (v[m - 1] - v[m + 1]) / 2; } : (x) => J(m, x);
    const list = [];
    let x = max(0.5, m * 0.9), before = f(x);
    while (x < limit) {
      const to = x + 0.7, after = f(to);
      if (before * after < 0) {
        let lo = x, hi = to;
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (f(mid) * before > 0) lo = mid; else hi = mid; }
        if (lo <= limit) list.push(lo);
      }
      x = to; before = after;
    }
    zeroCache.set(key, list);
  }
  return zeroCache.get(key);
}
/** ∫0^1 J_m(j x) J_m(a x) x dx（j は J_m の零点） */
const overlap = (j, jNext, atA, a) => (abs(j - a) < 1e-6 ? jNext * jNext / 2 : j * jNext * atA / (j * j - a * a));

/** Y_n と J_n から、外へ広がる円筒の波 H_n'(x) の大きさ（n ≥ 1） */
export function hankelSlope(n, x) {
  const j = besselAll(max(n + 1, Math.ceil(x) + 40), x), log = Math.log(x / 2) + 0.5772156649;
  let y0 = 2 / PI * log * j[0], y1 = -2 / (PI * x) * j[0] + 2 / PI * log * j[1];
  for (let k = 1; 2 * k + 1 < j.length; k++) {
    y0 -= 4 / PI * (-1) ** k * j[2 * k] / k;
    y1 += 2 / PI * (-1) ** k * (j[2 * k - 1] - j[2 * k + 1]) / k; // Y1 = −Y0'
  }
  let [low, now] = [y0, y1];
  for (let k = 1; k < n; k++) [low, now] = [now, 2 * k / x * now - low]; // Y は小さい次数から上へたどれる
  return Math.hypot(j[n - 1] - n / x * j[n], low - n / x * now);
}

/* ----- ヘッド ----- */
const SPLIT_UP_TO = 8; // 直径の節がこの本数までは、向きの違う対の振動を両方持つ
const FINEST = 80; // 持つ振動の細かさの上限（ベッセル関数の零点）。ゆるく張ったときに数が増えすぎるのを防ぐ
const CAVITY_TOP = 2600; // 胴の中の空気の固有振動を解く上限（Hz）
/** 膜の片側の空気が、揺れに付いて動く重さ（kg/m²）。無限に広い板に付いた膜の、低い音での式を積分したもの */
const airLoad = (m, j, jNext, radius) => {
  if (j > 14) return AIR * radius / j; // 細かい揺れでは、この形に近づく
  let sum = 0;
  for (let x = 0.1; x < 60; x += 0.2) sum += overlap(j, jNext, J(m, x), x) ** 2 * 0.2;
  return 2 * AIR * radius * sum / (jNext * jNext);
};
const loads = new Map();
/** 音の波長より小さい胴では、音が裏へも回り込んで、板に付いたときの半分になる。0.5〜1（つなぎ方は推定。表に無い振動だけに使う） */
const spread = (ka) => 0.5 + 0.5 * min(1, (ka / 2) ** 2);
/**
 * 1枚のヘッドの固有振動。head = { mu, h, tension, uneven, loss }、radius は m。sides = 空気に触れる面の数（胴の中は cavity が解くので、ふつうは 1）
 * 返すもの: { m, n, j, sine, f, mass, sigma, resist（放射の抵抗 N·s/m）, mic（音圧 = mic × 振動の加速度 + lead × 速さ。順に [マイク, 1m 先の斜め上, 1m 先の斜め下]） }
 */
export function headModes(head, radius, hoop = { split: 0, loss: 0.004 }, sides = 1, rate = 44100, depth = 0, under = false) {
  const { mu, h, tension, loss, uneven = [] } = head, list = [], top = min(TOP, rate * 0.3);
  const jMax = min(FINEST, 2 * PI * top * radius / sqrt(tension / mu));
  const film = 3.5e9 * h ** 3 / 12 / 0.91; // フィルムそのものの曲げの硬さ
  for (let m = 0; m < jMax; m++) {
    zeros(m, jMax).forEach((j, n) => {
      const jNext = J(m + 1, j), angle = m === 0 ? 2 * PI : PI, key = `${m}:${n}:${radius}`;
      if (!loads.has(key)) loads.set(key, airLoad(m, j, jNext, radius));
      const inside = j / radius > 2 * PI * CAVITY_TOP / C ? 1 : 0; // cavity が持たない細かい揺れの、胴の中の空気
      const pitch = (load) => j / (2 * PI * radius) * sqrt((tension + film * (j / radius) ** 2) / (mu + load));
      const area = angle * radius * radius / 2 * jNext * jNext, within = sides === 2 || inside ? loads.get(key) : 0;
      let air = depth ? airAt(m, n + 1, pitch(within + loads.get(key)), radius, depth) : null; // 高さで空気の重さが少し変わるので、1度目の高さで読み直す
      const wet = mu + within + (air ? air.heavy / area : loads.get(key)), f = pitch(wet - mu);
      if (air) air = airAt(m, n + 1, f, radius, depth);
      if (f > top) return;
      const mass = wet * area;
      const ka = 2 * PI * f / C * radius;
      const beam = (theta) => { const kappa = ka * sin(theta); return AIR * radius * radius * overlap(j, jNext, J(m, kappa), kappa); };
      // 放射で失う力 = 半球へ出る音の力を足したもの → 減る速さ
      let power = 0;
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const theta = (i + 0.5) * PI / 2 / steps;
        power += beam(theta) ** 2 * sin(theta) * PI / 2 / steps;
      }
      const resist = air ? air.resist : spread(ka) * power * angle / (AIR * C) * (2 * PI * f) ** 2;
      const bent = film * (j / radius) ** 2, inner = loss * bent / (tension + bent); // 張りで戻る分は失わない。フィルムが曲がる分だけが、材料の損失で減る
      const drag = sqrt(2 * PI * f * AIR * STICKY / 2) / wet; // 面に沿ってこすれる空気の粘りで失う分（両面）
      const sigma = inner * PI * f + drag + 0.4 + 200 * hoop.loss + resist / (2 * mass); // 0.4 からの2つは、縁とフープの締め付けで失う分（推定）
      const pair = m > 0 && m <= SPLIT_UP_TO;
      for (const sine of pair ? [false, true] : [false]) {
        const shift = pair ? (sine ? 1 : -1) * (hoop.split + (uneven[m] ?? 0)) / 2 : 0;
        // 聞く向きは方位 0。sin の向きの対は、少しずれた方位から聞く分だけ届く
        const facing = sine ? sin(m * 0.5) : cos(m * 0.5), plain = spread(ka) * beam(MIC);
        const paths = air && (under ? [air.closeFar, air.far, air.near] : [air.close, air.near, air.far]);
        list.push({
          m, n: n + 1, j, sine, f: f * (1 + shift), mass, sigma, resist, across: air?.across ?? 0,
          mic: REACH[under ? 1 : 0].map((reach, i) => facing * (paths ? paths[i][1] / (2 * PI * f) : plain * reach)), lead: [0, 1, 2].map((i) => (paths ? facing * paths[i][0] : 0)),
        });
      }
    });
  }
  return list;
}
/** 振動の、(r, th) での揺れ幅（r は半径に対する割合） */
const shapes = (modes, radius) => {
  const top = modes.reduce((a, q) => max(a, q.m), 0);
  return (r, th, tip = 0) => {
    const cache = new Map();
    return Float64Array.from(modes, ({ m, j, sine }) => {
      if (!cache.has(j)) cache.set(j, besselAll(top, j * r));
      const blunt = tip ? max(0, 1 - (j * tip / radius) ** 2 / 8) : 1; // 先端の幅より細かい形は、力が打ち消し合う
      return cache.get(j)[m] * (sine ? sin(m * th) : cos(m * th)) * blunt;
    });
  };
};

/* ----- 胴の中の空気 ----- */
/** 円筒の固有振動と、各ヘッドの振動との重なり。heads = [打面, 裏面] */
function cavity(radius, depth, heads) {
  const list = [], kMax = 2 * PI * CAVITY_TOP / C;
  const orders = Math.ceil(kMax * radius) + 1;
  for (let m = 0; m <= orders; m++) {
    const roots = [...(m === 0 ? [0] : []), ...zeros(m, kMax * radius + 0.001, true)];
    for (const alpha of roots) for (let l = 0; l < 40; l++) {
      const k2 = (alpha / radius) ** 2 + (l * PI / depth) ** 2;
      if (k2 > kMax * kMax) break;
      for (const sine of m > 0 && m <= SPLIT_UP_TO ? [false, true] : [false]) {
        const atA = alpha === 0 ? 1 : J(m, alpha);
        const norm = (m === 0 ? 2 * PI : PI) * radius * radius / 2 * (alpha === 0 ? 1 : (1 - (m / alpha) ** 2) * atA * atA) * (l === 0 ? depth : depth / 2);
        const couple = heads.map((modes, side) => {
          const index = [], value = [];
          modes.forEach((q, i) => {
            if (q.m !== m || q.sine !== sine) return;
            const jNext = J(m + 1, q.j);
            const area = (m === 0 ? 2 * PI : PI) * radius * radius * overlap(q.j, jNext, atA, alpha);
            index.push(i);
            value.push(side === 0 ? area : -((-1) ** l) * area); // 打面は押すと縮み、裏面は下がると広がる
          });
          return { index: Int32Array.from(index), value: Float64Array.from(value) };
        });
        list.push({ w: C * sqrt(k2), stiff: AIR * C * C / norm, couple });
      }
    }
  }
  return list;
}

/* ----- 胴とフープ: 輪の曲げ振動 ----- */
/**
 * 高さ tall の円筒が、まわりに n 個の波で揺れるときの音。無限に長い円筒の放射の式に、高さの分の向きのかたよりを掛ける。
 * 波の数より波長が長いと、隣どうしが打ち消し合ってほとんど鳴らない。resist = 1m² の放射の抵抗、mic = 1m 先の音圧 / 加速度
 */
function ringSound(n, f, radius, tall) {
  const k = 2 * PI * f / C, across = k * sin(MIC), up = k * cos(MIC) * tall / 2;
  return {
    resist: AIR * C * 2 / (PI * k * radius * hankelSlope(n, k * radius) ** 2),
    mic: AIR * tall / (PI * across * hankelSlope(n, across * radius)) * (up ? sin(up) / up : 1),
  };
}
/**
 * 胴の輪の振動。n = まわりの波の数。フープとラグの重さは胴に乗る分を足す。
 * f = n(n²−1)/√(n²+1) × √(D/(m R⁴)) / 2π（D = 曲げの硬さ、m = 1m² の重さ）
 */
export function shellModes(spec, rate = 44100) {
  const { layers, thick, loss } = spec.shell, R = spec.radius;
  let z = 0, ea = 0, ez = 0, ei = 0, mu = 0;
  for (const [part, e, rho] of layers) {
    const t = part * thick, mid = z + t / 2;
    ea += e * t; ez += e * t * mid; ei += e * (t * mid * mid + t ** 3 / 12); mu += rho * t;
    z += t;
  }
  const d = (ei - ez * ez / ea) / 0.91; // ポアソン比 0.3
  const area = 2 * PI * R * spec.depth;
  const loaded = mu + (spec.hoop.mass * 0.6 + spec.lugs * 0.05) / area;
  const list = [];
  for (let n = 2; n < 40; n++) {
    const f = n * (n * n - 1) / sqrt(n * n + 1) * sqrt(d / (loaded * R ** 4)) / (2 * PI);
    if (f > min(8000, rate * 0.3)) break;
    const { resist, mic } = ringSound(n, f, R, spec.depth);
    list.push({ n, f, mass: loaded * area / 2 * (1 + 1 / (n * n)), sigma: PI * f * (loss + 0.004) + 8 + resist / (2 * loaded), mic });
  }
  return list;
}
/** フープの振動（ラグの間がたわむ）。硬さ・重さ・内部の損失はフープの種類で決まる */
export function hoopModes(spec, rate = 44100) {
  const { mass, ei, loss } = spec.hoop, R = spec.radius, line = mass / (2 * PI * R);
  const list = [];
  for (let n = 2; n < 24; n++) {
    const f = n * (n * n - 1) / sqrt(n * n + 1) * sqrt(ei / (line * R ** 4)) / (2 * PI);
    if (f > min(9000, rate * 0.3)) break;
    const held = 1 + 60 * max(0, 1 - n / spec.lugs) ** 2; // ラグの数より少ない波は、締めたボルトで抑えられる
    list.push({ n, f, mass: mass / 2, sigma: held * PI * f * loss + 10 + held, mic: ringSound(n, f, R, 0.02).mic });
  }
  return list;
}
/**
 * スティック = Vic Firth 5A（ヒッコリー、長さ 406mm・太さ 14.4mm・50g）。
 * mass = 先端で感じる重さ。5B（53g）の当たる時間と力の実測（Wagner, KTH 2006: 3〜4.5ms・約100N）に合う値を、重さの比で直した。
 * bend = しなりの高さ。5B の実測 400・1000・1730・2770Hz を太さの比（14.4/15.1）で直した。しなりの重さは棒の理論値（全体の 1/4）、減りは推定
 */
const STICK_5A = { mass: 0.018, bend: [380, 950, 1650, 2640].map((f) => ({ f, mass: 0.0125, sigma: 35, mic: 0 })) };
/** 縁をたたいたときに、スティックから直接聞こえる音（重さと減りと大きさは推定） */
const STICK = [90, 120, 160, 300].map((sigma, i) => ({ f: STICK_5A.bend[i].f, mass: 0.02, sigma, mic: 2.5e-4 }));

/* ----- 振動をまとめて持つ ----- */
/** q'' + 2σq' + w²q = F/mass を1コマ進める係数にする */
function bank(modes, rate) {
  const n = modes.length, dt = 1 / rate;
  const b = { n, live: n, sigma: Float64Array.from(modes, (mode) => mode.sigma), q: new Float64Array(n), old: new Float64Array(n), f: new Float64Array(n), a1: new Float64Array(n), a2: new Float64Array(n), gain: new Float64Array(n), mic: [0, 1, 2].map(() => new Float64Array(n)), lead: [0, 1, 2].map(() => new Float64Array(n)), up: 0, low: 0 }; // 音 = mic × 加速度 + lead × 速さ
  modes.forEach((mode, i) => {
    const w = 2 * PI * mode.f, decay = exp(-mode.sigma * dt), wd = sqrt(max(0, w * w - mode.sigma * mode.sigma));
    b.a1[i] = 2 * decay * cos(wd * dt); b.a2[i] = -decay * decay;
    b.gain[i] = (1 - b.a1[i] - b.a2[i]) / (mode.mass * w * w); // 一定の力を加えたときのたわみが F/(mass w²) になる
    for (const k of [0, 1, 2]) { b.mic[k][i] = mode.mic[k] ?? mode.mic / (k ? 1 : CLOSE); b.lead[k][i] = (mode.lead?.[k] ?? 0) * dt / 2; } // 胴・フープ・スティックの音は、近い分だけ大きい。step が rate² を掛けるので、速さの分を合わせる
  });
  return b;
}
/** 力 f を加えて1コマ進め、マイクに届く音圧を返す。1m 先の斜め上・斜め下の音圧は b.up・b.low */
function step(b, rate2, sign) {
  const { q, old, f, a1, a2, gain, mic: [mic, micUp, micLow], lead: [lead, leadUp, leadLow] } = b;
  let sound = 0, up = 0, low = 0;
  for (let i = 0; i < b.live; i++) {
    const next = a1[i] * q[i] + a2[i] * old[i] + gain[i] * f[i];
    const speeding = next - 2 * q[i] + old[i], moving = next - old[i];
    sound += mic[i] * speeding + lead[i] * moving;
    up += micUp[i] * speeding + leadUp[i] * moving;
    low += micLow[i] * speeding + leadLow[i] * moving;
    old[i] = q[i]; q[i] = next; f[i] = 0;
  }
  b.up = up * rate2 * sign; b.low = low * rate2 * sign;
  return sound * rate2 * sign;
}

/* ----- 響き線 ----- */
const WIRE_TOP = 7000; // 響き線の当たりを、裏面の振動として解く上限（Hz）。低くすると、当たった後にヘッドが細かく鳴る分が抜けて、ジャリの高い音が足りなくなる
const STRANDS = 6, NODES = 57, SEEN = 19; // まとめて解く束の数、1束の重りの数、1束に沿ってヘッドの動きを求める点の数。束の数・重りの数・計算の刻みを増やしても、音はほぼ同じ
const WIRE = { length: 0.33, width: 0.065, mass: 0.035, tension: 60, press: 0.2e-3, uneven: 0.1, tip: 0.5e-3, bed: 0.1e-3, lose: 0.7e-6 };
// 20本の重さ kg（線の太さと巻きから計算した約33gに近い推定。端の板込みの市販品が約50g）・張り N（特許の記載は約67N）・両端をヘッドへ押し付ける深さ m と、1本ごとの張りのばらつき（推定）・らせんの1巻きがヘッドに触れる大きさ m
// bed = 線が全長でヘッドへ押し付くふくらみの深さ m（推定）。ふくらみも張りに比例するとみて、押す力は張りの2乗で増える
// lose = 当たって離れるときに失う分（s。硬さとの比）。らせんの巻きが震えて失うとみた推定。0 だと、強く張ったときほどジャリが長く残り、実物と逆になる
/**
 * 響き線が裏面に当たる所の硬さ N/m。らせんの線はヘッドよりずっと硬いので、へこむのはヘッドの側。
 * WIRE_TOP より細かい振動を全部足したヘッドのへこみ = ln(1 / (触れる大きさ × 波の細かさ)) / (2π × 張り)
 */
const touch = ({ tension, mu }) => 2 * PI * tension / max(1, Math.log(1 / (WIRE.tip * 2 * PI * WIRE_TOP / sqrt(tension / mu))));
/**
 * 裏面の動きと、響き線に沿って並ぶ点の動きの間の変換。点は前後・左右に対称なので、振動を対称の仕方で4組に分け、4分の1の点だけ計算して符号を変えて足す。
 * see(q, to) = 振動 → 点の動き、push(load, to) = 点を押す力 → 振動を押す力（to に足す）
 */
function wireGrid(modes, shape, radius) {
  const rows = STRANDS / 2, cols = (SEEN + 1) / 2, spots = rows * cols, groups = [0, 1, 2, 3].map(() => []);
  modes.forEach(({ m, sine }, i) => groups[(m + (sine ? 1 : 0)) % 2 + (sine ? 2 : 0)].push(i)); // 1 = 前後で逆、2 = 左右で逆
  const at = [];
  for (let s = 0; s < rows; s++) for (let k = 0; k < cols; k++) {
    const along = (0.5 - (1 + k * (NODES - 1) / (SEEN - 1)) / (NODES + 1)) * WIRE.length, // 端の重りから端の重りまで 
      side = (0.5 - s / (STRANDS - 1)) * WIRE.width;
    at.push(shape(min(0.98, Math.hypot(along, side) / radius), Math.atan2(side, along), 0.002));
  }
  const sets = groups.map((list) => ({ list: Int32Array.from(list), table: Float64Array.from(at.flatMap((row) => list.map((i) => row[i]))) }));
  const part = new Float64Array(4);
  const mirror = (s, k) => [s * SEEN + k, s * SEEN + SEEN - 1 - k, (STRANDS - 1 - s) * SEEN + k, (STRANDS - 1 - s) * SEEN + SEEN - 1 - k];
  const places = Int32Array.from(at.flatMap((_, p) => mirror(Math.floor(p / cols), p % cols)));
  return {
    see(q, to) {
      for (let p = 0; p < spots; p++) {
        for (let g = 0; g < 4; g++) {
          const { list, table } = sets[g], n = list.length;
          let sum = 0;
          for (let i = 0, a = p * n; i < n; i++, a++) sum += table[a] * q[list[i]];
          part[g] = sum;
        }
        const [a, b, c, d] = part;
        to[places[4 * p]] = a + b + c + d; to[places[4 * p + 1]] = a - b + c - d;
        to[places[4 * p + 2]] = a + b - c - d; to[places[4 * p + 3]] = a - b - c + d;
      }
    },
    push(load, to) {
      for (let p = 0; p < spots; p++) {
        const half = p % cols === cols - 1 ? 0.5 : 1; // 真ん中の点は、前後の相手が自分
        const a = load[places[4 * p]] * half, b = load[places[4 * p + 1]] * half, c = load[places[4 * p + 2]] * half, d = load[places[4 * p + 3]] * half;
        if (!a && !b && !c && !d) continue;
        part[0] = a + b + c + d; part[1] = a - b + c - d; part[2] = a + b - c - d; part[3] = a - b - c + d;
        for (let g = 0; g < 4; g++) {
          const { list, table } = sets[g], n = list.length, f = part[g];
          for (let i = 0, k = p * n; i < n; i++, k++) to[list[i]] += table[k] * f;
        }
      }
    },
  };
}
/** 線が触れる全部の点を押したときに、裏面が一番よく動く形での動き（m/N）。力 → 動き → 力 を繰り返すと、その形だけが残る */
function softest(grid, gain, low) {
  let push = Float64Array.from({ length: STRANDS * SEEN }, (_, p) => 1 + 0.3 * sin(p * 1.7)), most = 0;
  for (let k = 0; k < 24; k++) {
    const q = new Float64Array(low), move = new Float64Array(push.length);
    grid.push(push, q);
    for (let n = 0; n < low; n++) q[n] *= gain[n];
    grid.see(q, move);
    most = sqrt(move.reduce((sum, v) => sum + v * v, 0)) || 1;
    push = move.map((v) => v / most);
  }
  return most;
}
/** 1束の重りの位置へ、SEEN 個の点から3次の曲線でつなぐ重み。[最初の点, 4つの重み] */
const BLEND = Array.from({ length: NODES }, (_, k) => {
  const x = k / (NODES - 1) * (SEEN - 1), from = max(0, min(SEEN - 4, Math.floor(x) - 1));
  return [from, ...[0, 1, 2, 3].map((q) => [0, 1, 2, 3].reduce((v, z) => (z === q ? v : v * (x - from - z) / (q - z)), 1))];
});
const BLEND_AT = Int32Array.from(BLEND, ([from]) => from), BLEND_BY = Float64Array.from(BLEND.flatMap(([, ...by]) => by));
/** 束ごとの張りのばらつき −1〜1。毎回同じ値 */
const UNEVEN = Array.from({ length: STRANDS }, (_, s) => { const v = sin((s + 1) * 127.1) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; });

/** f より上だけを通す（2次） */
function highPass(f, rate) {
  const w = Math.tan(PI * min(f, rate * 0.45) / rate), a = 1 / (1 + Math.SQRT2 * w + w * w), b1 = 2 * a * (w * w - 1), b2 = a * (1 - Math.SQRT2 * w + w * w);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = a * (x - 2 * x1 + x2) - b1 * y1 - b2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

/* ----- 1打 ----- */
const LEVEL = 1 / 125; // マイクに届く音圧（Pa）→ 波形の大きさ。どのスネアも同じ倍率
/** 1打の波形（Float32Array）。部屋の反射は入れない */
export function strike(spec, hit, rate = 44100) { return finish(ring(spec, hit, rate).close, rate); }
/** 部屋の反射を足した1打 [左, 右]。room = snare_room.js の studio の値 */
export function hear(spec, hit, rate, room) {
  const { close, up, down } = ring(spec, hit, rate);
  return room.map((ear) => finish(echo([[up, ear.up], [down, ear.down]], close), rate));
}
/**
 * 1打の音圧 { close = マイクに直接届く音, up・down = 1m 先の斜め上・斜め下の音（部屋で跳ね返る分） }。hit = { at: 0 中心〜1 ふち, force: 0〜1, how: 'head'・'rim'・'rimshot' }
 */
function ring(spec, { at = 0.3, force = 0.6, how = 'head', seconds = 1.1 } = {}, rate = 44100) {
  const R = spec.radius, dt = 1 / rate, rate2 = rate * rate, size = Math.ceil(seconds * rate);
  if (!spec.batter) return { close: new Float64Array(size), up: new Float64Array(size), down: new Float64Array(size) }; // 打面に張りが無い
  const model = modelOf(spec, rate);
  const [top, bottom] = model.heads.map((modes) => bank(modes, rate));
  const shell = bank(model.shell, rate), hoop = bank(model.hoop, rate), stick = bank(STICK, rate);
  const air = model.cavity.map((c) => ({ ...c, a1: 0, z: 0, old: 0 }));
  // 胴の中で跳ね返る音の減り: 壁ぎわの空気の粘りと熱（境界層）= 計算、+1 は空気穴などの漏れ = 推定
  const walls = 0.37 * sqrt(3e-5) * (2 / R + 2 / spec.depth); // 1.47 / 4、空気の動粘性 1.5e-5 の2倍
  for (const c of air) if (c.w > 0) { const decay = exp(-(1 + walls * sqrt(c.w)) * dt); c.a1 = 2 * decay * cos(c.w * dt); c.a2 = -decay * decay; }

  /* スティック */
  const onHead = how !== 'rim', onRim = how !== 'head';
  const r = how === 'rimshot' ? min(0.75, max(0.1, at)) : min(0.93, max(0, at));
  const hard = max(0, min(1, force));
  const speed = 0.7 + 6 * hard;
  const where = model.shape[0](r, 0.3, 0.004);
  const stickState = { x: 0, v: speed, on: onHead, rim: onRim, y: 0, u: speed * (how === 'rim' ? 0.55 : 0.8) };
  const STICK_MASS = STICK_5A.mass, flex = bank(STICK_5A.bend, rate), HEAD_K = 4e6, RIM_K = 6e7;

  /* 響き線 */
  const wires = spec.wires && bottom.n ? model.wires : null, low = model.wireModes; // low = 当たりを調べるのに使う、裏面の低い方の振動の数
  const spots = STRANDS * SEEN, all = STRANDS * NODES, seen = new Float64Array(spots), load = new Float64Array(spots); // 点ごとの、裏面の動きと押す力
  const wire = new Float64Array(all), wireOld = new Float64Array(all), was = new Float64Array(all); // 重りの位置、1コマ前の位置、1コマ前の裏面の位置
  const share = (spec.wires?.strands ?? 0) / STRANDS, pull = spec.wires?.pull ?? 1; // 1束が受け持つ本数
  const mNode = WIRE.mass / 20 * share / NODES * (spec.wires?.heavy ?? 1), kString = WIRE.tension * pull * share / 20 / (WIRE.length / (NODES + 1));
  let firm = 0, damp = 0;
  if (wires) {
    firm = share * touch(spec.reso);
    // 当たりの硬さの上限。同じ力で大きく動くヘッドでは、1コマの間に行き過ぎて計算が壊れる。一番動きやすい形での動きから決める
    const ease = 1 / (mNode * rate2) + softest(wires, bottom.gain, low) * NODES / SEEN, lose = WIRE.lose * rate;
    firm *= min(1, 2.4 / (firm * (1 + 2 * lose) * ease)); damp = firm * lose;
  }
  const seat = kString * pull * 8 * WIRE.bed / (NODES + 1) ** 2; // 1つの重りを、ヘッドへ押し付ける力
  const slowing = [exp(-1300 * dt), exp(-4.4 * dt)], knock = AIR / (2 * PI * (spec.reso?.mu ?? 1)); // 落ち着かせる間と、打った後の、重りの減り（後の方は推定）
  const pushStatic = new Float64Array(low), pushed = new Float64Array(low); // 響き線が裏面を押す力（振動ごと）

  /* Berger: ヘッドが曲がると面が伸びて、張りが増える */
  const stretch = [spec.batter, spec.reso].map((head, side) => {
    if (!head) return null;
    const modes = model.heads[side];
    const k = Float64Array.from(modes, (q) => { const jNext = J(q.m + 1, q.j); return (q.j / R) ** 2 * (q.m === 0 ? 2 * PI : PI) * R * R / 2 * jNext * jNext; });
    return { k, stiff: 3.5e9 * head.h / (1 - 0.3 ** 2) / (PI * R * R) / 2 }; // PET のヤング率 3.5GPa
  });

  const pc = new Float64Array(size), pa = new Float64Array(size), pd = new Float64Array(size);
  const settle = wires ? Math.round(rate * 0.06) : 0; // 打つ前に、響き線を落ち着かせる
  // 膜の振動として解いた高さより上だけを、当たる力から足す。スティックと響き線で、解いた高さが違う
  const [tapHigh, wireHigh] = [model.tops[0], WIRE_TOP].map((f) => highPass(f, rate));

  const wiresUntil = Math.round(rate * 0.65); // これより後は、響き線の当たりは聞こえないほど小さい
  for (let i = -settle; i < size; i++) {
    if (i > 0 && i % 512 === 0) { // 60dB より静まった振動は、そこから計算しない
      for (const head of [top, bottom]) while (head.live > 40 && head.sigma[head.live - 1] * i * dt > 7) head.live--;
    }
    let tapPush = 0, wirePush = 0; // 膜の振動で表しきれない高い音。当たる力そのもの（質量則: p = ρ0 F / (2π μ)）
    /* 空気 */
    for (const c of air) {
      const [t, b] = c.couple;
      let s = 0;
      for (let k = 0; k < t.index.length; k++) s += t.value[k] * top.q[t.index[k]];
      for (let k = 0; k < b.index.length; k++) s += b.value[k] * bottom.q[b.index[k]];
      let p = s;
      if (c.w > 0) { p = s - c.z; const z = c.a1 * c.z + c.a2 * c.old + (1 - c.a1 - c.a2) * s; c.old = c.z; c.z = z; }
      p *= c.stiff;
      for (let k = 0; k < t.index.length; k++) top.f[t.index[k]] -= t.value[k] * p;
      for (let k = 0; k < b.index.length; k++) bottom.f[b.index[k]] -= b.value[k] * p;
    }
    /* 張りの増え */
    [top, bottom].forEach((head, side) => {
      if (!head.n) return;
      const { k, stiff } = stretch[side];
      let area = 0;
      for (let n = 0; n < head.live; n++) area += k[n] * head.q[n] * head.q[n];
      const extra = stiff * area;
      for (let n = 0; n < head.live; n++) head.f[n] -= extra * k[n] * head.q[n];
    });
    /* スティック */
    if (i >= 0 && stickState.on) {
      let w = 0;
      for (let n = 0; n < top.n; n++) w += where[n] * top.q[n];
      let bend = 0; // しなった分だけ、先端が前へ出る
      for (let n = 0; n < flex.n; n++) bend += flex.q[n];
      const deep = stickState.x + bend - w, push = deep > 0 ? HEAD_K * deep * sqrt(deep) : 0;
      for (let n = 0; n < flex.n; n++) flex.f[n] = -push;
      step(flex, rate2, 1);
      if (push) for (let n = 0; n < top.n; n++) top.f[n] += where[n] * push;
      stickState.v -= push / STICK_MASS * dt;
      stickState.x += stickState.v * dt;
      if (deep < 0 && stickState.v < 0 && i > rate * 0.012) stickState.on = false; // しなって戻った先端が、もう一度触れることがある
      tapPush -= AIR * push / (2 * PI * spec.batter.mu);
    }
    if (i >= 0 && stickState.rim) {
      let w = 0;
      for (let n = 0; n < hoop.n; n++) w += hoop.q[n];
      const deep = stickState.y - w, push = deep > 0 ? RIM_K * deep * sqrt(deep) : 0;
      if (push) {
        for (let n = 0; n < hoop.n; n++) hoop.f[n] += push;
        for (let n = 0; n < shell.n; n++) shell.f[n] += push * 0.35; // フープからボルトとラグを通って胴へ伝わる割合（推定）
        for (let n = 0; n < stick.n; n++) stick.f[n] += push * (how === 'rim' ? 1 : 0.3);
      }
      stickState.u -= push / STICK_MASS * dt;
      stickState.y += stickState.u * dt;
      if (deep < 0 && stickState.u < 0) stickState.rim = false;
    }
    /* ヘッドの端の力 → 胴。まわりの波の数が同じ振動どうし */
    for (const [ni, side, n, gain] of model.edge) { // 押した分だけ押し返される
      const head = side ? bottom : top;
      shell.f[ni] += gain * head.q[n];
      head.f[n] += gain * shell.q[ni];
    }
    /* 2枚のヘッドが同じ向きに動くと、上と下の音が打ち消し合って逃げる力が減る。逆に動くと増える */
    for (const [a, b, resist] of model.cross) {
      const va = (top.q[a] - top.old[a]) * rate, vb = (bottom.q[b] - bottom.old[b]) * rate;
      top.f[a] += resist * vb; bottom.f[b] += resist * va;
    }
    /* 響き線 */
    const rattling = wires && i < wiresUntil;
    if (rattling) {
      let end = -WIRE.press * sqrt(pull); // 両端の位置。負が裏面の側へ食い込む向き
      if (i < 0) { const k = min(1, (i + settle) / (settle * 0.7)); end *= k * k * (3 - 2 * k); } // 打つ前に、押し付けをゆっくり掛ける。急に掛けると、それだけで鳴る
      wires.see(bottom.q, seen);
      load.fill(0);
      const slow = slowing[i < 0 ? 0 : 1];
      for (let s = 0, p = 0; s < STRANDS; s++) {
        const spring = kString * (1 + WIRE.uneven * UNEVEN[s]);
        let left = end;
        for (let k = 0; k < NODES; k++, p++) {
          const b = s * SEEN + BLEND_AT[k], a = 4 * k;
          const w = BLEND_BY[a] * seen[b] + BLEND_BY[a + 1] * seen[b + 1] + BLEND_BY[a + 2] * seen[b + 2] + BLEND_BY[a + 3] * seen[b + 3];
          const y = wire[p], moved = y - wireOld[p], deep = w - y; // deep = 裏面（下向きが正）が、響き線へ食い込んだ深さ
          const push = deep > 0 ? max(0, firm * deep + damp * (w - was[p] - moved)) : 0;
          was[p] = w; wireOld[p] = y;
          wire[p] = y + moved * slow + (push + spring * (left + (k < NODES - 1 ? wire[p + 1] : end) - 2 * y) - seat) / mNode * dt * dt;
          left = y;
          if (push) {
            for (let z = 0; z < 4; z++) load[b + z] -= BLEND_BY[a + z] * push;
            wirePush += knock * push;
          }
        }
      }
      pushed.fill(0);
      wires.push(load, pushed);
      const fade = min(1, (wiresUntil - i) / (rate * 0.08));
      if (i < 0) pushStatic.set(pushed);
      for (let n = 0; n < low; n++) bottom.f[n] += i < 0 ? pushed[n] : (pushed[n] - pushStatic[n]) * fade; // 打った後は、押し付けたままの力は音にしない
    }

    const buzz = wireHigh(wirePush) * min(1, max(0, (wiresUntil - i) / (rate * 0.08))), tap = tapHigh(tapPush);
    const sound = step(top, rate2, -1) + step(bottom, rate2, 1) + step(shell, rate2, 1) + step(hoop, rate2, 1) + step(stick, rate2, 1);
    if (i < 0) continue;
    pc[i] = sound + REACH[0][0] * tap + REACH[1][0] * buzz;
    pa[i] = top.up + bottom.up + shell.up + hoop.up + stick.up + REACH[0][1] * tap + REACH[1][1] * buzz;
    pd[i] = top.low + bottom.low + shell.low + hoop.low + stick.low + REACH[0][2] * tap + REACH[1][2] * buzz;
  }

  return { close: pc, up: pa, down: pd };
}
/** 音圧 → 波形。20Hz より下を切り、大きすぎる山はなめらかに抑える */
function finish(pa, rate) {
  const size = pa.length, dt = 1 / rate;
  const out = new Float32Array(size);
  const keep = exp(-2 * PI * 45 * dt), fade = Math.floor(rate * 0.3);
  let x1 = pa[0], y1 = 0;
  for (let i = 0; i < size; i++) {
    y1 = keep * (y1 + pa[i] - x1); x1 = pa[i];
    const v = y1 * LEVEL;
    const soft = abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.29 * Math.tanh((abs(v) - 0.7) / 0.29));
    out[i] = soft * min(1, (size - i) / fade);
  }
  return out;
}

/* ----- 部屋の反射を足す ----- */
/** 高速フーリエ変換（長さは2の累乗）。結果は re・im に上書き */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, wr = Float64Array.from({ length: half }, (_, k) => cos(2 * PI * k / len)), wi = Float64Array.from({ length: half }, (_, k) => -sin(2 * PI * k / len));
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, x = re[b] * wr[k] - im[b] * wi[k], y = re[b] * wi[k] + im[b] * wr[k];
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
/** pairs = [音, 反射の並び] の畳み込みを全部足し、direct に重ねる */
function echo(pairs, direct) {
  let n = 1;
  while (n < direct.length + pairs[0][1].length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (const [sound, taps] of pairs) { // 2つの実数の並びを、実部と虚部に入れて一度に変換する
    const x = new Float64Array(n), y = new Float64Array(n);
    x.set(sound); y.set(taps);
    fft(x, y);
    for (let k = 0; k < n; k++) {
      const m = (n - k) % n, ar = (x[k] + x[m]) / 2, ai = (y[k] - y[m]) / 2, br = (y[k] + y[m]) / 2, bi = (x[m] - x[k]) / 2;
      re[k] += ar * br - ai * bi; im[k] += ar * bi + ai * br;
    }
  }
  fft(im, re); // 実部と虚部を入れ替えると、逆変換になる
  return direct.map((v, i) => v + re[i] / n);
}

/* ----- 同じスネアで何度も使う形 ----- */
const models = new Map();
export function modelOf(spec, rate = 44100) {
  const key = `${rate}:${JSON.stringify(spec)}`;
  if (models.has(key)) return models.get(key);
  const R = spec.radius;
  const heads = [spec.batter, spec.reso].map((head, side) => (head ? headModes(head, R, spec.hoop, spec.reso ? 1 : 2, rate, spec.reso ? spec.depth : 0, side === 1).sort((a, b) => a.f - b.f) : []));
  const shape = heads.map((modes) => shapes(modes, R));
  const shell = shellModes(spec, rate), hoop = hoopModes(spec, rate);
  const air = spec.reso ? cavity(R, spec.depth, heads) : []; // 裏面が無ければ、胴の中の空気は閉じ込められない
  const wireModes = heads[1].filter((q) => q.f < WIRE_TOP).length;
  const wires = spec.reso ? wireGrid(heads[1].slice(0, wireModes), shape[1], R) : null;
  // 端の力 = 張り × ふちでの傾き。そのうち胴を横へ押す分は、ベアリングエッジ45°とラグの締め付けからの推定。
  const edge = [];
  // さらに、ふちの上下の力は胴の壁へ波として伝わって失われる。壁が受ける強さ Z' = 厚み × √(硬さ × 密度) で、σ = 張り / (半径 × Z') が上限。
  // そのうち戻ってこない割合は、内部の損失が大きい材料ほど多いとする（推定）。振動の形によらず、どの振動も同じだけ早く静まる
  const { layers, thick, loss } = spec.shell;
  const wall = thick * layers.reduce((sum, [part, e, rho]) => sum + part * sqrt(e * rho), 0);
  heads.forEach((modes, side) => {
    if (!modes.length) return;
    const extra = (side ? spec.reso.tension : spec.batter.tension) / (R * wall) * min(1, 0.3 + 50 * loss);
    for (const q of modes) q.sigma += extra;
  });
  shell.forEach((mode, ni) => heads.forEach((modes, side) => modes.forEach((q, i) => {
    if (q.m !== mode.n || q.f > 6000) return;
    const tension = side ? spec.reso.tension : spec.batter.tension;
    if (!q.sine) edge.push([ni, side, i, -tension * q.j * J(q.m + 1, q.j) * PI * 0.12]);
  })));
  // 上と下のヘッドが、外の空気を通して押し合う力（表の値）。よく逃げる、輪の節のない振動だけ
  const cross = [];
  if (spec.reso) for (const m of [0, 1, 2, 3]) for (const sine of m ? [false, true] : [false]) {
    const [a, b] = heads.map((modes) => modes.findIndex((q) => q.m === m && q.n === 1 && q.sine === sine));
    if (a >= 0 && b >= 0) cross.push([a, b, min(sqrt(heads[0][a].across * heads[1][b].across), 0.99 * sqrt(heads[0][a].resist * heads[1][b].resist))]);
  }
  const model = { heads, tops: heads.map((modes) => modes.at(-1)?.f ?? 0), shape, shell, hoop, cavity: air, wires, wireModes, edge, cross };
  if (models.size > 4) models.delete(models.keys().next().value);
  models.set(key, model);
  return model;
}

/* ----- Worker として動くとき。{ air, room } で外の空気の表と部屋の反射、{ spec } でスネアを渡し、{ id, hit, rate } で1打を頼む。{ id, waves: [左, 右] } を返す ----- */
if (typeof WorkerGlobalScope !== 'undefined') {
  let spec = null, room = null;
  self.onmessage = ({ data }) => {
    if (data.air) { useAir(data.air); room = data.room; return; }
    if (data.spec) { spec = data.spec; return; }
    const waves = hear(spec, data.hit, data.rate, room);
    self.postMessage({ id: data.id, waves }, waves.map((wave) => wave.buffer));
  };
}
