/*
 * =====================================================================
 *  assets/instrument_real.js — 楽器シミュレーターのリアルモード（材質と照明）
 * =====================================================================
 *  guitar_paint.js の finishOf が p.real のときに分けた質感（geometry.userData.finishes）へ材質を割り当てる。
 *  影と毎フレームの描画は使わない（スマートフォンでも重くしない）。アビーコレクションでは読み込まない。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { MARBLE_KINDS, surface } from './instrument_surface.js';

/** 質感ごとの [粗さ, 金属らしさ] */
const FINISHES = { body: [0.72, 0], metal: [0.2, 1], wood: [0.6, 0], plastic: [0.38, 0], string: [0.3, 1], matte: [1, 0], guard: [0.38, 0],
  satin: [0.34, 0], panel: [0.42, 0.25], ivory: [0.14, 0] }; // キーボードの筐体、操作面、鍵とガラス
const GLOSS = 0.055; // 胴の光沢がオンのときの粗さ
/*
 * ネック・指板と、グロスでない胴の艶。[粗さ, 導管の所を荒らすか]。番号は guitar_rules.js の withSheen
 * 光沢計の値の目安（60度でグロス 90、サテン 50、手で塗ったオイル 35）に合わせて、映り込みのぼけ方を決めた
 */
const SHEENS = [null, [0.08, 0], [0.2, 0], [0.34, 1], [0.48, 1], [0.34, 1], [0.24, 0], [0.62, 0]]; // グロス、サテン、オイル、ローズウッド、エボニー、胴のサテン、胴のマット
const SHINE = 0.3; // 塗装に映る細長い照明の明るさ。金具に対する割合
/** メタリック塗装。下の金属の粒は鈍く光り、上のクリアがくっきり映す */
const METALLIC = { metalness: 0.35, roughness: 0.4, clearcoatRoughness: 0.08 };
/** ゴールドトップ。金の粉は塗装より金属らしく、金色のまま映り込む */
const GOLD = { metalness: 0.55, roughness: 0.42, clearcoatRoughness: 0.05 };

/**
 * ジャックの穴（質感 'bore'）。平らな円の上で、視線が金属の筒の内側のどこに当たるかを計算し、奥行きのある筒と接点を描く。
 * 色の r・g に、穴の中心から見た位置（-1〜1 を 0〜1 に直した値）が入っている。長さの単位は穴の半径
 */
const boreMaterial = () => new THREE.ShaderMaterial({
  vertexColors: true,
  uniforms: { power: { value: 1 } },
  vertexShader: `
    varying vec2 vSpot; varying vec3 vAt; varying vec3 vOut;
    void main() {
      vSpot = color.rg * 2.0 - 1.0;
      vec4 at = modelViewMatrix * vec4(position, 1.0);
      vAt = at.xyz;
      vOut = normalMatrix * normal;
      gl_Position = projectionMatrix * at;
    }`,
  fragmentShader: `
    uniform float power;
    varying vec2 vSpot; varying vec3 vAt; varying vec3 vOut;
    const float SLEEVE = 3.1; // 筒の長さ。先は胴の中の空洞
    const float CONTACT = 4.6; // 接点のばねの深さ
    // 筒に映る部屋。上が明るく、横に細い照明がある
    float room(vec3 r) {
      return 0.16 + 0.75 * smoothstep(-0.5, 1.0, r.y) + 1.1 * smoothstep(0.12, 0.0, abs(r.x + r.y * 0.4 + 0.35)) + 0.5 * smoothstep(0.1, 0.0, abs(r.x - 0.5));
    }
    void main() {
      vec3 n = normalize(vOut);
      vec3 dx = dFdx(vAt), dy = dFdy(vAt);
      vec2 sx = dFdx(vSpot), sy = dFdy(vSpot);
      float det = sx.x * sy.y - sx.y * sy.x;
      vec3 t = normalize((dx * sy.y - dy * sx.y) * sign(det));
      vec3 u = normalize((dy * sx.x - dx * sy.x) * sign(det));
      vec3 v = normalize(vAt);
      vec3 ray = vec3(dot(v, t), dot(v, u), max(0.001, -dot(v, n)));
      float a = max(1e-6, dot(ray.xy, ray.xy));
      float half_ = dot(vSpot, ray.xy);
      float far = (-half_ + sqrt(max(0.0, half_ * half_ + a * (1.0 - min(1.0, dot(vSpot, vSpot)))))) / a;
      float deep = far * ray.z;
      vec3 c = vec3(0.004);
      if (deep < SLEEVE) {
        vec2 hit = vSpot + ray.xy * far;
        vec3 wall = -(t * hit.x + u * hit.y);
        float light = room(reflect(v, wall)) * exp(-deep * 1.15) * smoothstep(SLEEVE, SLEEVE - 0.35, deep);
        light *= 1.0 - 0.35 * smoothstep(0.12, 0.0, abs(deep - 2.3)); // 筒の段
        c += vec3(0.80, 0.76, 0.69) * light * power;
      } else { // 奥に、先の曲がった接点のばねが覗く
        vec2 hit = vSpot + ray.xy / ray.z * CONTACT;
        float leaf = smoothstep(0.4, 0.34, abs(hit.x)) * smoothstep(-0.35, -0.25, hit.y);
        c += vec3(0.75, 0.6, 0.36) * leaf * (0.05 + 0.3 * smoothstep(0.3, 0.0, abs(hit.y - 0.05))) * power;
      }
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/*
 * ----- 透明な樹脂のスピードノブ（質感 'knobRay'・'knobRayGold'） -----
 * 外形の円すい台の面の上で、視線を樹脂の中へ屈折させ、裏の塗った面に当たるまでたどる。外壁と上の面の内側では全反射する。
 * 数字は裏の約45度の斜面に1組だけ。横からは樹脂ごしに、上からは斜面の正面が、低い角度では奥の外壁に映った鏡写しが見える。
 * 頂点の色に、ノブの中の位置が入っている（guitar_knob.js の speedKnob）。長さは mm
 */
/** 裏の塗った面の断面 [半径, 高さ]。斜面、丸い輪、軸の周りのくぼみ、軸の頭。写真から測った値（底の直径を 25.8 と置く） */
const KNOB_BACK = [[12.8, 0.2], [8.35, 4.65], [7.8, 6.8], [7.6, 7.6], [7.25, 8.15], [6.85, 8.45], [6.45, 8.35], [6.15, 7.95], [5.95, 7.4], [5.85, 1], [2.95, 1.15], [2.85, 8], [1.9, 8.3], [0, 8.5]];
const KNOB_BARE = [8, 10]; // 塗りの届かない、立った壁（くぼみと軸の穴）
/** 斜面の数字と目盛りの絵。横 = まわり（左から右へ、外から見て右回りに進む）、縦 = 斜面（下が底の縁） */
function knobDial() {
  const [wide, tall] = [2048, 192];
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: wide, height: tall });
  const g = canvas.getContext('2d');
  const mm = tall / Math.hypot(KNOB_BACK[0][0] - KNOB_BACK[1][0], KNOB_BACK[1][1] - KNOB_BACK[0][1]); // 斜面の 1mm
  const around = wide / (Math.PI * 2 * 10.9) / mm; // 数字の高さの所で、まわりの 1mm が横に何倍か
  g.fillStyle = '#000';
  g.fillRect(0, 0, wide, tall);
  Object.assign(g, { strokeStyle: '#fff', lineCap: 'round', lineJoin: 'round', lineWidth: 0.4 * mm });
  const line = (x, from, to) => { g.beginPath(); g.moveTo(x, tall - from * mm); g.lineTo(x, tall - to * mm); g.stroke(); };
  // 丸い書体の数字。幅1・高さ2の枠に、通る点を並べる。角は丸めてつなぐ
  const DIGITS = [
    [[0.5, 0], [0.88, 0.2], [1, 1], [0.88, 1.8], [0.5, 2], [0.12, 1.8], [0, 1], [0.12, 0.2], [0.5, 0]],
    [[0.5, 2], [0.5, 0]],
    [[0.04, 1.5], [0.3, 1.95], [0.75, 1.95], [0.98, 1.5], [0.8, 1], [0.05, 0.02], [0.05, 0], [1, 0]],
    [[0.05, 1.65], [0.4, 2], [0.85, 1.85], [0.9, 1.3], [0.45, 1.05], [0.95, 0.75], [0.9, 0.2], [0.45, 0], [0.03, 0.35]],
    [[0.75, 0], [0.75, 2], [0.72, 2], [0, 0.62], [0, 0.6], [1, 0.6]],
    [[0.92, 2], [0.2, 2], [0.18, 2], [0.08, 1.1], [0.45, 1.3], [0.92, 1.05], [0.98, 0.5], [0.6, 0.02], [0.2, 0.08], [0.03, 0.4]],
    [[0.88, 1.75], [0.55, 2], [0.15, 1.7], [0, 0.9], [0.12, 0.2], [0.5, 0], [0.9, 0.2], [0.98, 0.7], [0.75, 1.15], [0.4, 1.2], [0.05, 0.85]],
    [[0, 2], [0.98, 2], [1, 1.98], [0.38, 0]],
    [[0.5, 1.06], [0.12, 1.3], [0.12, 1.78], [0.5, 2], [0.88, 1.78], [0.88, 1.3], [0.5, 1.06], [0.04, 0.78], [0.06, 0.22], [0.5, 0], [0.94, 0.22], [0.96, 0.78], [0.5, 1.06]],
    [[0.95, 1.15], [0.6, 0.8], [0.25, 0.85], [0.02, 1.3], [0.1, 1.8], [0.5, 2], [0.88, 1.8], [1, 1.1], [0.85, 0.3], [0.45, 0], [0.12, 0.25]],
  ];
  const [high, across] = [2.75 * mm, 1.6 * mm * around]; // 線の太さを足すと高さ約2.9
  const digit = (n, left) => {
    const at = DIGITS[n].map(([u, v]) => [left + u * across, tall - 2.05 * mm - v * high / 2]);
    g.beginPath();
    g.moveTo(...at[0]);
    for (let i = 1; i < at.length - 1; i++) g.quadraticCurveTo(...at[i], (at[i][0] + at[i + 1][0]) / 2, (at[i][1] + at[i + 1][1]) / 2);
    g.lineTo(...at.at(-1));
    g.stroke();
  };
  for (let n = 0; n <= 10; n++) for (const lap of [-wide, 0, wide]) { // 30度おき。10 と 0 の間は1つ空ける
    const x = (((n + 1) * 30 + 270) % 360) / 360 * wide + lap;
    line(x, 0.25, 1.5);
    if (n < 10) line(x + wide / 24, 0.25, 2.7);
    const gap = 0.75 * mm * around;
    const widths = [...String(n)].map((ch) => (ch === '1' ? 0 : across)); // 「1」はただの縦棒
    let left = x - (widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1)) / 2;
    [...String(n)].forEach((ch, i) => { digit(Number(ch), left - (ch === '1' ? across / 2 : 0)); left += widths[i] + gap; });
  }
  const texture = new THREE.CanvasTexture(canvas);
  Object.assign(texture, { wrapS: THREE.RepeatWrapping, generateMipmaps: false, minFilter: THREE.LinearFilter });
  return texture;
}
let dial = null;
const knobMaterial = (gold) => new THREE.ShaderMaterial({
  vertexColors: true,
  uniforms: { power: { value: 1 }, dial: { value: dial ||= knobDial() } },
  defines: gold ? { GOLD: 1 } : {},
  vertexShader: `
    varying vec3 vSpot; varying float vFlip; varying vec3 vAt; varying vec3 vOut;
    void main() {
      vFlip = step(0.5, color.b);
      vSpot = vec3(color.rg * 26.0 - 13.0, (color.b - 0.5 * vFlip) * 26.0);
      vec4 at = modelViewMatrix * vec4(position, 1.0);
      vAt = at.xyz;
      vOut = normalMatrix * normal;
      gl_Position = projectionMatrix * at;
    }`,
  fragmentShader: `
    uniform float power; uniform sampler2D dial;
    varying vec3 vSpot; varying float vFlip; varying vec3 vAt; varying vec3 vOut;
    const float TALL = 12.3; const float BASE = 12.9; const float TOP = 12.1;
    const float IOR = 1.49;
    const int COUNT = ${KNOB_BACK.length};
    const vec2 BACK[COUNT] = vec2[COUNT](${KNOB_BACK.map(([r, z]) => `vec2(${r.toFixed(2)}, ${z.toFixed(2)})`).join(', ')});
    const vec3 LAMP = vec3(-0.38, 0.52, 0.76); // 大きい面の照明の向き
    // 外の面に映る部屋。大きくやわらかい照明と、上ほど明るい壁
    float room(vec3 r) {
      return 0.1 + 0.35 * smoothstep(-0.6, 1.0, r.y) + 1.3 * smoothstep(0.72, 0.98, dot(r, LAMP)) + 0.35 * smoothstep(0.75, 0.97, dot(r, vec3(0.62, 0.1, 0.78)));
    }
    float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    // 円すいの面 (r0,z0)-(r1,z1) との交点。無ければ 1e9
    float cone(vec3 o, vec3 d, vec2 p0, vec2 p1) {
      float k = (p1.x - p0.x) / (p1.y - p0.y);
      float rho = p0.x + k * (o.z - p0.y);
      float a = dot(d.xy, d.xy) - k * k * d.z * d.z;
      float b = dot(o.xy, d.xy) - k * rho * d.z;
      float c = dot(o.xy, o.xy) - rho * rho;
      float best = 1e9;
      float lo = min(p0.y, p1.y), hi = max(p0.y, p1.y);
      if (abs(a) < 1e-7) { float t = -c / (2.0 * b); float z = o.z + t * d.z; if (t > 1e-3 && z >= lo && z <= hi && p0.x + k * (z - p0.y) >= 0.0) best = t; return best; }
      float disc = b * b - a * c;
      if (disc < 0.0) return best;
      float root = sqrt(disc);
      for (int i = 0; i < 2; i++) {
        float t = (-b + (i == 0 ? -root : root)) / a;
        float z = o.z + t * d.z;
        if (t > 1e-3 && t < best && z >= lo && z <= hi && p0.x + k * (z - p0.y) >= 0.0) best = t;
      }
      return best;
    }
    vec3 coneNormal(vec3 q, vec2 p0, vec2 p1) {
      float k = (p1.x - p0.x) / (p1.y - p0.y);
      return normalize(vec3(normalize(q.xy + 1e-5), -k));
    }
    // 裏の塗った面の色。n = 面の向き（樹脂の側）、d = 視線
    vec3 paint(vec3 q, vec3 n, vec3 d, int part, float fine) {
      float lit = 0.25 + 0.75 * max(0.0, dot(n, LAMP));
      vec3 back = reflect(d, n);
      float shine = pow(max(0.0, dot(back, LAMP)), 6.0) + 0.3 * pow(max(0.0, dot(back, vec3(0.62, 0.1, 0.78))), 10.0);
      bool bare = part == ${KNOB_BARE[0]} || part == ${KNOB_BARE[1]};
      #ifdef GOLD
        // 金の粉。粒ごとに向きがばらつき、照明を返す粒だけが強く光る
        float grain = hash(floor(q / 0.07));
        float glitter = smoothstep(0.86, 1.0, grain) * fine;
        vec3 c = vec3(0.40, 0.265, 0.07) * (0.3 + 0.8 * lit) * (0.84 + 0.32 * hash(floor(q / 0.045)) * fine);
        c += vec3(1.0, 0.8, 0.42) * (0.55 * shine + glitter * (0.18 + 1.5 * shine));
        c += vec3(1.0, 0.9, 0.7) * 0.9 * pow(max(0.0, dot(back, LAMP)), 48.0); // 輪の照り
        if (bare) c = vec3(0.16, 0.085, 0.02) * (0.5 + lit); // 塗りの届かない壁は、濃い茶色に透ける
      #else
        vec3 c = vec3(0.012) + vec3(0.035) * shine * (part < 8 ? 1.0 : 0.0);
      #endif
      if (part == 0) { // 斜面の数字と目盛り
        float u = atan(q.y, q.x) / 6.2831853;
        float v = (BACK[0].x - length(q.xy)) / (BACK[0].x - BACK[1].x);
        float ink = texture2D(dial, vec2(vFlip > 0.5 ? -u : u, v)).r * step(0.0, v) * step(v, 1.0);
        c = mix(c, vec3(0.86, 0.84, 0.78) * (0.45 + 0.6 * lit), ink);
      }
      return c * power;
    }
    // 樹脂の中の点 o から d へ進む光の色
    vec3 trace(vec3 o, vec3 d, float fine) {
      for (int bounce = 0; bounce < 6; bounce++) {
        float best = 1e9; int part = -1;
        for (int i = 0; i < COUNT - 1; i++) {
          float t = cone(o, d, BACK[i], BACK[i + 1]);
          if (t < best) { best = t; part = i; }
        }
        float wall = cone(o, d, vec2(BASE, 0.0), vec2(TOP, TALL));
        float lid = d.z > 0.0 ? (TALL - o.z) / d.z : 1e9;
        if (lid < 1e-3) lid = 1e9;
        float out_ = min(wall, lid);
        if (best <= out_) {
          if (part < 0) break;
          vec3 q = o + d * best;
          vec3 n = coneNormal(q, BACK[part], BACK[part + 1]);
          if (dot(n, d) > 0.0) n = -n;
          return paint(q, n, d, part, fine);
        }
        vec3 q = o + d * out_;
        vec3 n = lid < wall ? vec3(0.0, 0.0, -1.0) : -coneNormal(q, vec2(BASE, 0.0), vec2(TOP, TALL));
        if (dot(n, d) > 0.0) n = -n;
        float cosine = -dot(n, d);
        if (1.0 - IOR * IOR * (1.0 - cosine * cosine) > 0.0) { // 外へ抜ける。向こうの明るさを薄く足す
          #ifdef GOLD
            return vec3(0.22, 0.15, 0.06) * power;
          #else
            return vec3(0.02) * power;
          #endif
        }
        o = q; d = reflect(d, n);
      }
      #ifdef GOLD
        return vec3(0.2, 0.13, 0.035) * power;
      #else
        return vec3(0.012) * power;
      #endif
    }
    void main() {
      vec3 dx = dFdx(vAt), dy = dFdy(vAt);
      vec3 sx = dFdx(vSpot), sy = dFdy(vSpot);
      vec3 n = normalize(vOut);
      float scale = sqrt(length(cross(sx, sy)) / max(1e-12, length(cross(dx, dy)))); // 画面の長さ → mm
      float fine = clamp(0.06 / max(length(sx), length(sy)), 0.0, 1.0); // 粒が画面の点より細かくなったら、ならす
      vec3 sum = vec3(0.0);
      for (int k = 0; k < 4; k++) { // 1つの点を4か所で計算して、中の角のギザギザを減らす
        vec2 off = vec2(k == 0 || k == 3 ? -0.25 : 0.25, k < 2 ? -0.25 : 0.25);
        vec3 spot = vSpot + sx * off.x + sy * off.y;
        vec3 v = normalize(vAt + dx * off.x + dy * off.y);
        vec3 face = spot.z > TALL - 0.02 ? vec3(0.0, 0.0, 1.0) : normalize(vec3(normalize(spot.xy), (BASE - TOP) / TALL));
        // 視線を、ノブの中の向きに直す。面に沿う成分は画面の傾きから、面に立つ成分は面の向きから
        float aa = dot(dx, dx), ab = dot(dx, dy), bb = dot(dy, dy);
        float det = max(1e-20, aa * bb - ab * ab);
        float va = dot(v, dx), vb = dot(v, dy);
        vec3 ray = normalize(sx * ((va * bb - vb * ab) / det) + sy * ((vb * aa - va * ab) / det) + face * dot(v, n) * scale);
        float cosine = clamp(-dot(ray, face), 0.0, 1.0);
        float mirror = 0.04 + 0.96 * pow(1.0 - cosine, 5.0);
        vec3 c = trace(spot - face * 1e-3, refract(ray, face, 1.0 / IOR), fine) * (1.0 - mirror);
        c += vec3(1.0, 0.98, 0.95) * room(reflect(v, n)) * mirror * power;
        sum += c;
      }
      gl_FragColor = vec4(sum / 4.0, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** 映り込む部屋の明るさ。上ほど明るい壁に、斜めの細長い照明 [中心, 太さの半分, 明るさ] を並べる */
const STRIPS = [[-0.37, 0.022, 9], [-0.315, 0.004, 7], [0.2, 0.02, 7], [0.6, 0.03, 6], [-0.75, 0.03, 6]];
function brightness({ x, y }, strip = 1) {
  let v = 0.06 + 0.4 * ((y + 1) / 2) ** 1.5;
  if (y > 0.75) v += 1.5 * THREE.MathUtils.smoothstep(y, 0.75, 0.9);
  const across = x + y * 0.4;
  for (const [at, half, power] of STRIPS) v += strip * power * (1 - THREE.MathUtils.smoothstep(Math.abs(across - at), half, half + 0.01));
  return v;
}
/** 金属が映す部屋。平らな金具でも明暗の帯が出るように、正面にも細かい濃淡を付ける */
const forMetal = (v) => 0.25 + 1.6 * (0.5 + 0.5 * Math.sin((v.x + v.y * 0.7) * 9 + 4.3)) ** 2 + (v.y > 0.75 ? 1 : 0);
function studio(light = brightness) {
  const g = new THREE.SphereGeometry(5, 256, 64);
  const color = new Float32Array(g.attributes.position.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < color.length / 3; i++) color.fill(Math.max(0.05, light(v.fromBufferAttribute(g.attributes.position, i).normalize())), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return new THREE.Scene().add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
}

/**
 * 巻き弦。細い線を隙間なく巻いた溝を、弦に沿って並べる。離れて溝が画面の点より細くなると、溝をならした明るさに切り替える。
 * どの距離でも、中央が光って縁が暗く落ちる（縁まで明るいと、ナイロンに見える）
 */
const WIND = 0.55 * MM; // 溝の間隔。ベース。StingRay 5 の実物写真で、弦の間隔を 17.5mm と置いて測ると E・A 弦が約0.54mm、B 弦が約0.69mm。どの弦も同じにする
const WIND_FINE = 0.3 * MM; // ギター。ジャズマスターの実物写真で、弦の間隔を 10.4mm と置いて測ると 6弦が約0.32mm、5弦が約0.24mm
function wound(material, wind) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAlong; varying vec3 vAxis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = position.y; vAxis = normalMatrix * vec3(0.0, 1.0, 0.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlong; varying vec3 vAxis;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float turn = vAlong / ${wind.toFixed(7)};
  float near = 1.0 - smoothstep(0.25, 0.6, fwidth(turn)); // 溝が見える距離なら 1
  float ridge = fract(turn) * 2.0 - 1.0; // 1本の線の、端から端まで
  float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  diffuseColor.rgb *= (mix(0.14, 0.95, facing * facing) + 0.6 * pow(facing, 14.0)) * mix(0.86, 1.1 - 0.75 * pow(abs(ridge), 4.0), near);
  vec3 axis = normalize(vAxis - normal * dot(vAxis, normal));
  normal = normalize(normal + axis * ridge * 0.7 * near);
}`);
  };
  material.customProgramCacheKey = () => `wound${wind}`;
  return material;
}

/** stickers = 胴とピックガードに重ねる絵の uniform { front, back } */
export function createReal(renderer, stickers) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const capture = (room) => {
    const { texture } = pmrem.fromScene(room, 0, 0.1, 20);
    room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return texture;
  };
  const environment = capture(studio());
  const metalRoom = capture(studio(forMetal));
  const paintRoom = capture(studio((v) => brightness(v, SHINE)));
  pmrem.dispose();

  const materials = {};
  for (const [name, [roughness, metalness]] of Object.entries(FINISHES)) {
    const params = { vertexColors: true, side: THREE.DoubleSide, roughness, metalness };
    materials[name] = new THREE.MeshStandardMaterial(params);
  }
  // 光る液晶・ボタンと、印字。照明に左右されない
  materials.glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  materials.body.envMap = paintRoom;
  materials.metal.envMap = materials.string.envMap = metalRoom;
  materials['string:fine'] = wound(materials.string.clone(), WIND_FINE);
  wound(materials.string, WIND);
  for (const name of ['body', 'guard']) surface(materials[name], {}, stickers);
  // 透明アクリル。下の胴が透ける
  materials['guard:18'] = new THREE.MeshPhysicalMaterial({ color: '#eef6fa', side: THREE.FrontSide, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03 });
  // 裏に色を塗った透明アクリル。塗装は艶の無い金属の粉で、上の透明な厚みは映り込みだけを足す
  materials['guard:paint'] = surface(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.46, metalness: 0.4 }), {}, stickers);
  materials['guard:plexi'] = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.05, ior: 1.49, transparent: true, depthWrite: false, envMap: paintRoom,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  materials.knobRay = knobMaterial(false);
  materials.knobRayGold = knobMaterial(true);
  materials.bore = boreMaterial();
  // ノブの樹脂。下に塗った金の粉や黒を、つやのある透明な層ごしに見せる
  materials.knob = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMap: paintRoom });
  let bodyRoughness = FINISHES.body[0];
  let glossy = true;
  let intensity = 1;
  /** 質感の名前から材質を返す。木目の付いたものは初めて使うときに作る */
  const materialOf = (name) => {
    if (materials[name]) return materials[name];
    const [base, spec] = name.split(':');
    const [roughness, metalness] = FINISHES[base];
    const params = { vertexColors: true, side: THREE.DoubleSide, roughness, metalness };
    if (base === 'guard') {
      Object.assign(params, { roughness: 0.14, metalness: 0.12 });
      return materials[name] = surface(new THREE.MeshStandardMaterial(params), { marble: MARBLE_KINDS[spec] }, stickers);
    }
    const [kind, depth, age, stain, metallic, under, cut, sheen] = spec.split('-').map(Number);
    const made = metallic ? new THREE.MeshPhysicalMaterial({ ...params, ...(metallic === 2 ? GOLD : METALLIC), clearcoat: glossy ? 1 : 0 }) : new THREE.MeshStandardMaterial(params);
    if (base === 'body') {
      Object.assign(made, { envMap: paintRoom, envMapIntensity: intensity * 1.15 });
      if (!metallic) made.roughness = bodyRoughness;
    }
    if (sheen) {
      const [smoothness, porous] = SHEENS[sheen];
      // 木の色のネックは細く、胴と同じ弱い照明では艶が見えないので、部屋の照明をそのまま映す
      if (metallic) made.clearcoatRoughness = smoothness; // 金属の粉は下の層。艶は上のクリアで決まる
      else {
        made.roughness = glossy ? smoothness : roughness;
        made.userData.sheen = { on: smoothness, off: roughness };
      }
      return materials[name] = surface(made, { kind, depth, age, stain, metallic, under, cut, porous }, stickers);
    }
    return materials[name] = surface(made, { kind, depth, age, stain, metallic, under, cut }, stickers);
  };
  // 裏に回しても同じ明るさになるように、前と後ろの対称な位置から照らす
  const lamps = [1, -1].map((side) => {
    const lamp = new THREE.DirectionalLight('#fff6ea', 1);
    lamp.position.set(1.6 * side, 2.4, 3.2 * side);
    return lamp;
  });
  return {
    environment,
    lights: lamps,
    /** 面ごとの材質を付ける */
    dress(object) {
      object.traverse((o) => {
        if (!o.isMesh) return;
        const names = o.geometry.userData.finishes;
        o.material = names ? names.map(materialOf) : materials.plastic;
      });
    },
    /** gloss = 胴とネックの光沢、light = 照明 */
    set(scene, { gloss, light }) {
      bodyRoughness = gloss ? GLOSS : FINISHES.body[0];
      glossy = gloss;
      intensity = light ? 0.75 : 0.4;
      const paint = intensity * 1.15; // 照明の帯を暗くした分、塗装の明るさを戻す
      for (const [name, m] of Object.entries(materials)) {
        const { sheen } = m.userData;
        if (sheen) m.roughness = gloss ? sheen.on : sheen.off;
        if (!name.startsWith('body')) continue;
        m.envMapIntensity = paint; // 自分の映り込み先を持つので、scene の明るさは届かない
        if (m.isMeshPhysicalMaterial) m.clearcoat = gloss ? 1 : 0;
        else if (!sheen) m.roughness = bodyRoughness;
      }
      materials.satin.roughness = gloss ? FINISHES.satin[0] : 0.8;
      for (const lamp of lamps) lamp.intensity = light ? 1.35 : 0;
      scene.environmentIntensity = intensity;
      materials.metal.envMapIntensity = materials.string.envMapIntensity = materials['string:fine'].envMapIntensity = light ? 1 : 0.6;
      materials.bore.uniforms.power.value = materials.knobRay.uniforms.power.value = materials.knobRayGold.uniforms.power.value = light ? 1 : 0.6;
      materials.knob.envMapIntensity = paint;
    },
  };
}
