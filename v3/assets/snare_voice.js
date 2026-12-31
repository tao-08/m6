/* =====================================================================
 *  assets/snare_voice.js — スネアの音: 1打の波形を計算する
 * =====================================================================
 *  録音した音は使わない。どんなスネアかは snare_sound.js がまとめた数字（spec）で受け取る。
 *  1秒を 44,100 コマに分け、次のものを1コマずつ同時に解く。
 *   1. 打面と裏面   張った円い膜の振動（ベッセル関数の形）の足し合わせ。強くたたくと張りが増して音が高くなる（Berger の近似）
 *   2. 胴の中の空気 円筒の中の空気の固有振動。2枚のヘッドは、これを通して押し合う
 *   3. 響き線       重りをつないだ弦を何本か並べ、裏面に当たったり離れたりする所を解く
 *   4. スティック   重さのある点。当たる力は Hertz の接触の式
 *   5. 胴とフープ   輪の曲げ振動。材料の硬さ・重さ・内部の損失がここに効く
 *  聞く位置は打面の斜め上。膜の各振動がそこへ届ける音圧は、円板の放射の式で求める。
 *  重い計算なので、画面では Worker として動かす（最後の部分。読み込みは snare_play.js）。ほかのファイルは import しない。
 * ===================================================================== */
const { PI, sin, cos, sqrt, abs, exp, max, min } = Math;
const AIR = 1.2, C = 343; // 空気の密度 kg/m³、音の速さ m/s
const TOP = 9000; // これより高い膜の振動は、当たる力がそのまま音になる分（下の direct）で表す
const MIC = 35 * PI / 180; // 聞く向き（打面の真上からの角度）
const UNDER = 0.6; // 裏面の音が、胴を回り込んで上へ届く割合（推定）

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

/* ----- ヘッド ----- */
const SPLIT_UP_TO = 8; // 直径の節がこの本数までは、向きの違う対の振動を両方持つ
/**
 * 1枚のヘッドの固有振動。head = { mu, h, tension, loss, rub }、radius は m。
 * 返すもの: { m, n, j, sine, f, mass, sigma, mic（1m 先の音圧 = mic × 振動の加速度） }
 */
export function headModes(head, radius, hoop = { split: 0, loss: 0.004 }, rate = 44100) {
  const { split } = hoop;
  const { mu, tension, loss, rub } = head, list = [], top = min(TOP, rate * 0.3);
  const jMax = 2 * PI * top * radius / sqrt(tension / mu);
  for (let m = 0; m < jMax; m++) {
    const found = zeros(m, jMax);
    found.forEach((j, n) => {
      const wet = mu + 1.5 * AIR * radius / j; // まわりの空気を一緒に動かす分（推定）
      const f = j / (2 * PI * radius) * sqrt(tension / wet);
      if (f > top) return;
      const jNext = J(m + 1, j), angle = m === 0 ? 2 * PI : PI;
      const mass = wet * angle * radius * radius / 2 * jNext * jNext;
      const k = 2 * PI * f / C;
      const beam = (theta) => { const kappa = k * radius * sin(theta); return AIR / (2 * PI) * 2 * PI * radius * radius * overlap(j, jNext, J(m, kappa), kappa); };
      // 放射で失う力 = 半球へ出る音の力を足したもの → 減る速さ
      let power = 0;
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const theta = (i + 0.5) * PI / 2 / steps;
        power += beam(theta) ** 2 * sin(theta) * PI / 2 / steps;
      }
      const resist = power * (m === 0 ? 2 * PI : PI) / (AIR * C) * (2 * PI * f) ** 2;
      const sigma = loss * PI * f + rub * f / 1000 + 2 + 250 * hoop.loss + resist / (2 * mass); // 後ろから2つ目は、縁とフープの締め付けで失う分（推定）
      for (const sine of m > 0 && m <= SPLIT_UP_TO ? [false, true] : [false]) {
        const shift = m > 0 && m <= SPLIT_UP_TO ? (sine ? 1 : -1) * split / 2 : 0;
        // 聞く向きは方位 0。sin の向きの対は、少しずれた方位から聞く分だけ届く
        list.push({ m, n: n + 1, j, sine, f: f * (1 + shift), mass, sigma, mic: beam(MIC) * (sine ? sin(m * 0.5) : cos(m * 0.5)) });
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
      const spread = tip ? max(0, 1 - (j * tip / radius) ** 2 / 8) : 1; // 先端の幅より細かい形は、力が打ち消し合う
      return cache.get(j)[m] * (sine ? sin(m * th) : cos(m * th)) * spread;
    });
  };
};

/* ----- 胴の中の空気 ----- */
/** 円筒の固有振動と、各ヘッドの振動との重なり。heads = [打面, 裏面] */
function cavity(radius, depth, heads) {
  const list = [], top = 2600, kMax = 2 * PI * top / C;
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
    const ka = 2 * PI * f / C * R;
    const out = min(1, (ka / n) ** 2); // 音の波長より細かい曲がりは、空気へ出にくい
    list.push({ n, f, mass: loaded * area / 2, sigma: PI * f * (loss + 0.004) + 8 + 40 * out, mic: AIR / (4 * PI) * area * out });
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
    const out = min(1, (2 * PI * f / C * 0.012) ** 2);
    list.push({ n, f, mass: mass / 2, sigma: held * PI * f * loss + 10 + held, mic: AIR / (4 * PI) * 2 * PI * R * 0.02 * sqrt(out) * 3 });
  }
  return list;
}
/** スティックの曲げ（縁をたたいたときに鳴る。高さと重さは推定） */
const STICK = [{ f: 560, mass: 0.02, sigma: 90, mic: 2e-4 }, { f: 1540, mass: 0.02, sigma: 160, mic: 3e-4 }, { f: 3000, mass: 0.02, sigma: 300, mic: 3e-4 }];

/* ----- 振動をまとめて持つ ----- */
/** q'' + 2σq' + w²q = F/mass を1コマ進める係数にする */
function bank(modes, rate) {
  const n = modes.length, dt = 1 / rate;
  const b = { n, live: n, sigma: Float64Array.from(modes, (mode) => mode.sigma), q: new Float64Array(n), old: new Float64Array(n), f: new Float64Array(n), a1: new Float64Array(n), a2: new Float64Array(n), gain: new Float64Array(n), mic: new Float64Array(n) };
  modes.forEach((mode, i) => {
    const w = 2 * PI * mode.f, decay = exp(-mode.sigma * dt), wd = sqrt(max(0, w * w - mode.sigma * mode.sigma));
    b.a1[i] = 2 * decay * cos(wd * dt); b.a2[i] = -decay * decay;
    b.gain[i] = (1 - b.a1[i] - b.a2[i]) / (mode.mass * w * w); // 一定の力を加えたときのたわみが F/(mass w²) になる
    b.mic[i] = mode.mic;
  });
  return b;
}
/** 力 f を加えて1コマ進め、聞こえる音圧を返す */
function step(b, rate2, sign) {
  const { q, old, f, a1, a2, gain, mic } = b;
  let sound = 0;
  for (let i = 0; i < b.live; i++) {
    const next = a1[i] * q[i] + a2[i] * old[i] + gain[i] * f[i];
    sound += mic[i] * (next - 2 * q[i] + old[i]);
    old[i] = q[i]; q[i] = next; f[i] = 0;
  }
  return sound * rate2 * sign;
}

/* ----- 響き線 ----- */
const STRANDS = 6, NODES = 7; // まとめて解く束の数と、1束の重りの数
const WIRE = { length: 0.33, width: 0.065, mass: 0.028, tension: 90, contact: 3e4, press: 0.15e-3 }; // 合計の重さ kg・張り N・当たりの硬さ N/m・押し付ける深さ m（推定）

/* ----- 1打 ----- */
const LEVEL = 1 / 55; // 1m 先の音圧（Pa）→ 波形の大きさ。どのスネアも同じ倍率
/**
 * 1打の波形（Float32Array）。hit = { at: 0 中心〜1 ふち, force: 0〜1, how: 'head'・'rim'・'rimshot' }
 */
export function strike(spec, { at = 0.3, force = 0.6, how = 'head', seconds = 0.8 } = {}, rate = 44100) {
  const R = spec.radius, dt = 1 / rate, rate2 = rate * rate, size = Math.ceil(seconds * rate);
  const model = modelOf(spec, rate);
  const [top, bottom] = [model.heads[0], model.heads[1]].map((modes) => bank(modes, rate));
  const shell = bank(model.shell, rate), hoop = bank(model.hoop, rate), stick = bank(STICK, rate);
  const air = model.cavity.map((c) => ({ ...c, a1: 0, z: 0, old: 0 }));
  for (const c of air) if (c.w > 0) { const decay = exp(-(8 + 0.002 * c.w) * dt); c.a1 = 2 * decay * cos(c.w * dt); c.a2 = -decay * decay; }

  /* スティック */
  const onHead = how !== 'rim', onRim = how !== 'head';
  const r = how === 'rimshot' ? min(0.75, max(0.1, at)) : min(0.93, max(0, at));
  const hard = max(0, min(1, force));
  const speed = 0.7 + 6 * hard;
  const where = model.shape[0](r, 0.3, 0.004);
  const stickState = { x: 0, v: speed, on: onHead, rim: onRim, y: 0, u: speed * (how === 'rim' ? 0.55 : 0.8) };
  const STICK_MASS = 0.035, HEAD_K = 4e6, RIM_K = 6e7;

  /* 響き線 */
  const wires = spec.wires ? model.wirePoints : [];
  const node = { y: new Float64Array(wires.length), old: new Float64Array(wires.length), rest: new Float64Array(wires.length) };
  const low = model.wireModes; // 当たりを調べるのに使う、裏面の低い方の振動の数
  const strands = spec.wires?.strands ?? 0, perStrand = strands / STRANDS, mNode = WIRE.mass / (STRANDS * NODES) * (strands / 20) * (spec.wires?.heavy ?? 1);
  const kString = WIRE.tension * perStrand / 20 / (WIRE.length / (NODES + 1));
  const kTouch = WIRE.contact * perStrand;
  const pushStatic = new Float64Array(low), pushed = new Float64Array(low); // 響き線が裏面を押す力（振動ごと）

  /* Berger: ヘッドが曲がると面が伸びて、張りが増える */
  const stretch = [spec.batter, spec.reso].map((head, side) => {
    const modes = model.heads[side];
    const k = Float64Array.from(modes, (q) => { const jNext = J(q.m + 1, q.j); return (q.j / R) ** 2 * (q.m === 0 ? 2 * PI : PI) * R * R / 2 * jNext * jNext; });
    return { k, stiff: 3.5e9 * head.h / (1 - 0.3 ** 2) / (PI * R * R) / 2 }; // PET のヤング率 3.5GPa
  });

  const pa = new Float64Array(size);
  const settle = wires.length ? Math.round(rate * 0.06) : 0; // 打つ前に、響き線を落ち着かせる
  let lowPassed = 0, lowPassed2 = 0;
  const smooth = exp(-2 * PI * 3400 * dt);

  const wiresUntil = Math.round(rate * 0.45); // これより後は、響き線の当たりは聞こえないほど小さい
  for (let i = -settle; i < size; i++) {
    if (i > 0 && i % 512 === 0) { // 60dB より静まった振動は、そこから計算しない
      for (const head of [top, bottom]) while (head.live > 40 && head.sigma[head.live - 1] * i * dt > 7) head.live--;
    }
    let direct = 0; // 膜の振動で表しきれない高い音。当たる力そのもの（質量則: p = ρ0 F / (2π μ)）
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
      const deep = stickState.x - w, push = deep > 0 ? HEAD_K * deep * sqrt(deep) : 0;
      if (push) for (let n = 0; n < top.n; n++) top.f[n] += where[n] * push;
      stickState.v -= push / STICK_MASS * dt;
      stickState.x += stickState.v * dt;
      if (deep < 0 && stickState.v < 0) stickState.on = false;
      direct -= AIR * push / (2 * PI * spec.batter.mu);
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
    for (const [ni, side, n, gain] of model.edge) shell.f[ni] += gain * (side ? bottom : top).q[n];
    /* 響き線 */
    const rattling = i < wiresUntil ? wires.length : 0;
    if (i < 0) { // 打つ前に、押し付けをゆっくり掛ける。急に掛けると、それだけで鳴る。負が裏面の側へ食い込む向き
      const k = min(1, (i + settle) / (settle * 0.7));
      node.rest.fill(-WIRE.press * k * k * (3 - 2 * k));
    }
    pushed.fill(0);
    for (let p = 0; p < rattling; p++) {
      const { shape, inner } = wires[p];
      let w = 0;
      for (let n = 0; n < low; n++) w += shape[n] * bottom.q[n];
      const y = node.y[p], vy = y - node.old[p];
      const deep = w - y; // 裏面（下向きが正）が、響き線へ食い込んだ深さ
      const speedIn = deep > 0 ? ((w - (wires[p].was ?? w)) - vy) * rate : 0;
      wires[p].was = w;
      const push = deep > 0 ? max(0, kTouch * deep + 0.35 * perStrand * speedIn) : 0;
      const left = inner ? node.y[p - 1] : node.rest[p], right = inner < NODES - 1 ? node.y[p + 1] : node.rest[p];
      const pull = kString * (left + right - 2 * y);
      const next = y + vy * (i < 0 ? 0.97 : 0.9995) + (push + pull) / mNode * dt * dt;
      node.old[p] = y; wires[p].next = next;
      if (push) {
        for (let n = 0; n < low; n++) pushed[n] -= shape[n] * push;
        direct += AIR * UNDER * push / (2 * PI * spec.reso.mu);
      }
    }
    for (let p = 0; p < rattling; p++) node.y[p] = wires[p].next;
    if (rattling) {
      const fade = min(1, (wiresUntil - i) / (rate * 0.08));
      if (i < 0) pushStatic.set(pushed);
      for (let n = 0; n < low; n++) bottom.f[n] += i < 0 ? pushed[n] : (pushed[n] - pushStatic[n]) * fade; // 打った後は、押し付けたままの力は音にしない
    }

    const sound = step(top, rate2, -1) + step(bottom, rate2, UNDER) + step(shell, rate2, 1) + step(hoop, rate2, 1) + step(stick, rate2, 1);
    if (i >= 0) {
      lowPassed += (1 - smooth) * (direct - lowPassed);
      lowPassed2 += (1 - smooth) * (lowPassed - lowPassed2);
      pa[i] = sound + (direct - lowPassed2) * min(1, max(0, (wiresUntil - i) / (rate * 0.08)));
    }
  }

  /* 20Hz より下を切り、大きすぎる山はなめらかに抑える */
  const out = new Float32Array(size);
  const keep = exp(-2 * PI * 45 * dt), fade = Math.floor(rate * 0.2);
  let x1 = pa[0], y1 = 0;
  for (let i = 0; i < size; i++) {
    y1 = keep * (y1 + pa[i] - x1); x1 = pa[i];
    const v = y1 * LEVEL;
    const soft = abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.29 * Math.tanh((abs(v) - 0.7) / 0.29));
    out[i] = soft * min(1, (size - i) / fade);
  }
  return out;
}

/* ----- 同じスネアで何度も使う形 ----- */
const models = new Map();
export function modelOf(spec, rate = 44100) {
  const key = `${rate}:${JSON.stringify(spec)}`;
  if (models.has(key)) return models.get(key);
  const R = spec.radius;
  const heads = [spec.batter, spec.reso].map((head) => headModes(head, R, spec.hoop, rate).sort((a, b) => a.f - b.f));
  const shape = heads.map((modes) => shapes(modes, R));
  const shell = shellModes(spec, rate), hoop = hoopModes(spec, rate);
  const air = cavity(R, spec.depth, heads);
  const wireModes = heads[1].filter((q) => q.f < 3400).length;
  const wirePoints = [];
  for (let s = 0; s < STRANDS; s++) {
    const side = (s / (STRANDS - 1) - 0.5) * WIRE.width;
    for (let k = 0; k < NODES; k++) {
      const along = ((k + 1) / (NODES + 1) - 0.5) * WIRE.length;
      const r = min(0.98, Math.hypot(along, side) / R), th = Math.atan2(side, along);
      wirePoints.push({ inner: k, shape: shape[1](r, th, 0.006).slice(0, wireModes) });
    }
  }
  // 端の力 = 張り × ふちでの傾き。そのうち胴を横へ押す分は、ベアリングエッジ45°とラグの締め付けからの推定。
  // 胴が揺れる分だけヘッドは早く静まる: σ = 力² × 胴の動きやすさ（コンダクタンス） / (2 × ヘッドの重さ × ω²)
  const edge = [];
  // さらに、ふちの上下の力は胴の壁へ波として伝わって失われる。壁が受ける強さ Z' = 厚み × √(硬さ × 密度) で、σ = 張り / (半径 × Z') が上限。
  // そのうち戻ってこない割合は、内部の損失が大きい材料ほど多いとする（推定）。振動の形によらず、どの振動も同じだけ早く静まる
  const { layers, thick, loss } = spec.shell;
  const wall = thick * layers.reduce((sum, [part, e, rho]) => sum + part * sqrt(e * rho), 0);
  heads.forEach((modes, side) => {
    const extra = (side ? spec.reso.tension : spec.batter.tension) / (R * wall) * min(1, 0.3 + 50 * loss);
    for (const q of modes) q.sigma += extra;
  });
  shell.forEach((mode, ni) => heads.forEach((modes, side) => modes.forEach((q, i) => {
    if (q.m !== mode.n || q.f > 6000) return;
    const tension = side ? spec.reso.tension : spec.batter.tension;
    const force = -tension * q.j * J(q.m + 1, q.j) * PI * 0.12;
    const w = 2 * PI * q.f, w0 = 2 * PI * mode.f, r = 2 * mode.sigma;
    const give = w * w * r / mode.mass / ((w0 * w0 - w * w) ** 2 + (r * w) ** 2);
    q.sigma += force * force * give / (2 * q.mass * w * w);
    if (!q.sine) edge.push([ni, side, i, force]);
  })));
  const model = { heads, shape, shell, hoop, cavity: air, wirePoints, wireModes, edge };
  if (models.size > 4) models.delete(models.keys().next().value);
  models.set(key, model);
  return model;
}

/* ----- Worker として動くとき。{ spec } でスネアを替え、{ id, hit, rate } で1打を頼む。{ id, wave } を返す ----- */
if (typeof WorkerGlobalScope !== 'undefined') {
  let spec = null;
  self.onmessage = ({ data }) => {
    if (data.spec) { spec = data.spec; return; }
    const wave = strike(spec, data.hit, data.rate);
    self.postMessage({ id: data.id, wave }, [wave.buffer]);
  };
}
