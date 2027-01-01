/*
 * =====================================================================
 *  assets/instrument_real.js — 楽器シミュレーターのリアルモード（材質と照明）
 * =====================================================================
 *  guitar_paint.js の finishOf が p.real のときに分けた質感（geometry.userData.finishes）へ材質を割り当てる。
 *  影と毎フレームの描画は使わない（スマートフォンでも重くしない）。アビーコレクションでは読み込まない。
 * ===================================================================== */
import { HOTEI_KIND } from './face_instrument_meta.js';
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { lensMaterial } from './instrument_knob.js';
import { cutMaterial } from './instrument_cut.js';
import { oilMaterial } from './instrument_oil.js';
import { innerLabel, innerWood } from './instrument_inner.js';
import { MARBLE_KINDS, surface } from './instrument_surface.js';

/** 質感ごとの [粗さ, 金属らしさ] */
const FINISHES = { body: [0.72, 0], metal: [0.2, 1], wood: [0.6, 0], plastic: [0.38, 0], string: [0.3, 1], matte: [1, 0], pewter: [0.4, 1], guard: [0.38, 0],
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
/** メタリック薄。粉が細かく、下の層はぼんやり広く光る */
const LIGHT = { metalness: 0.4, roughness: 0.46, clearcoatRoughness: 0.05 };
const METALS_IN = [null, METALLIC, GOLD, LIGHT]; // 質感の名前の中の番号（guitar_rules.js の metalPaintOf）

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

/** 映り込む部屋の明るさ。上ほど明るい壁に、斜めの細長い照明 [中心, 太さの半分, 明るさ] を並べる */
const STRIPS = [[-0.37, 0.022, 9], [-0.315, 0.004, 7], [0.2, 0.02, 7], [0.6, 0.03, 6], [-0.75, 0.03, 6]];
/* 明るさは点ごとに計算する。面の頂点で計算して間をつなぐと、斜めの照明が階段になり、平らな胴や金具に映ってギザギザに見える */
const brightness = (strip = 1) => `
  float v = 0.06 + 0.4 * pow((d.y + 1.0) / 2.0, 1.5) + 1.5 * smoothstep(0.75, 0.9, d.y);
  float across = d.x + d.y * 0.4;
  ${STRIPS.map(([at, half, power]) => `v += ${(strip * power).toFixed(4)} * (1.0 - smoothstep(${half.toFixed(4)}, ${(half + 0.01).toFixed(4)}, abs(across - ${at.toFixed(4)})));`).join('\n  ')}`;
/** 金属が映す部屋。平らな金具でも明暗の帯が出るように、正面にも細かい濃淡を付ける */
const forMetal = `
  float v = 0.25 + 1.6 * pow(0.5 + 0.5 * sin((d.x + d.y * 0.7) * 9.0 + 4.3), 2.0) + step(0.75, d.y);`;
function studio(light = brightness()) {
  return new THREE.Scene().add(new THREE.Mesh(new THREE.SphereGeometry(5, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 at; void main() { vec3 d = normalize(at);${light}
  gl_FragColor = vec4(vec3(max(0.05, v)), 1.0); }`,
  })));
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

/** stickers = 胴とピックガードに重ねる絵の uniform（instrument_stickers.js の uniforms） */
export function createReal(renderer, stickers) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const capture = (room) => {
    const { texture } = pmrem.fromScene(room, 0, 0.1, 20);
    room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return texture;
  };
  const environment = capture(studio());
  const metalRoom = capture(studio(forMetal));
  const paintRoom = capture(studio(brightness(SHINE)));
  pmrem.dispose();

  const materials = {};
  for (const [name, [roughness, metalness]] of Object.entries(FINISHES)) {
    const params = { vertexColors: true, side: THREE.DoubleSide, roughness, metalness };
    materials[name] = new THREE.MeshStandardMaterial(params);
  }
  // 光る液晶・ボタンと、印字。照明に左右されない
  materials.glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  materials.body.envMap = paintRoom;
  materials.metal.envMap = materials.pewter.envMap = materials.string.envMap = metalRoom;
  materials['string:fine'] = wound(materials.string.clone(), WIND_FINE);
  wound(materials.string, WIND);
  for (const name of ['body', 'guard']) surface(materials[name], {}, stickers);
  // 透明アクリル。下の胴が透ける
  materials['guard:18'] = surface(new THREE.MeshPhysicalMaterial({ color: '#eef6fa', side: THREE.FrontSide, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03 }), { glass: 1 }, stickers);
  // 裏に色を塗った透明アクリル。塗装は艶の無い金属の粉で、上の透明な厚みは映り込みだけを足す
  materials['guard:paint'] = surface(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.46, metalness: 0.4 }), {}, stickers);
  materials['guard:plexi'] = surface(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.05, ior: 1.49, transparent: true, depthWrite: false, envMap: paintRoom,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }), { glass: 2 }, stickers);
  // ピックガードの金属の板と、板の上の絵や線。ステッカーはこの上に貼る（胴の金具と分ける）
  for (const name of ['metal', 'plastic']) materials[`deco:${name}`] = surface(materials[name].clone(), {}, stickers);
  materials.oil = oilMaterial(metalRoom);
  materials['deco:oil'] = surface(oilMaterial(metalRoom), {}, stickers);
  materials.bore = boreMaterial();
  // ノブの樹脂。下に塗った金の粉や黒を、つやのある透明な層ごしに見せる
  materials.knob = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMap: paintRoom });
  let bodyRoughness = FINISHES.body[0];
  let glossy = true;
  let intensity = 1;
  const lensPower = { value: 1 }; // 透明のノブに当たる光
  /** 質感の名前から材質を返す。木目の付いたものは初めて使うときに作る */
  const materialOf = (name) => {
    if (materials[name]) return materials[name];
    const [base, spec] = name.split(':');
    if (base === 'inner') return materials[name] = innerWood(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), Number(spec));
    if (base === 'label') return materials[name] = innerLabel(spec);
    if (base === 'lens') return materials[name] = spec.startsWith('cut') ? cutMaterial(spec.slice(3), lensPower) : lensMaterial(spec, lensPower);
    const [roughness, metalness] = FINISHES[base];
    const params = { vertexColors: true, side: THREE.DoubleSide, roughness, metalness };
    if (base === 'guard') {
      Object.assign(params, { roughness: 0.14, metalness: 0.12 });
      return materials[name] = surface(new THREE.MeshStandardMaterial(params), { marble: MARBLE_KINDS[spec] }, stickers);
    }
    const [grain, depth, age, stain, metallic, under, cut, sheen] = spec.split('-').map(Number);
    const [kind, hotei] = [grain % HOTEI_KIND, grain >= HOTEI_KIND ? 1 : 0];
    const made = metallic ? new THREE.MeshPhysicalMaterial({ ...params, ...METALS_IN[metallic], clearcoat: glossy ? 1 : 0 }) : new THREE.MeshStandardMaterial(params);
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
      return materials[name] = surface(made, { kind, hotei, depth, age, stain, metallic, under, cut, porous }, stickers);
    }
    return materials[name] = surface(made, { kind, hotei, depth, age, stain, metallic, under, cut }, stickers);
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
        if (!o.isMesh || o.userData.own) return;
        const { back } = o.userData; // 胴の厚みの半分。ステッカーを側面へ折り曲げる高さ
        if (back) o.onBeforeRender = () => { stickers.rim.value = back; };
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
      materials.metal.envMapIntensity = materials['deco:metal'].envMapIntensity = materials.pewter.envMapIntensity = materials.oil.envMapIntensity = materials['deco:oil'].envMapIntensity = materials.string.envMapIntensity = materials['string:fine'].envMapIntensity = light ? 1 : 0.6;
      materials.bore.uniforms.power.value = light ? 1 : 0.6;
      lensPower.value = light ? 1 : 0.5;
      materials.knob.envMapIntensity = paint;
    },
  };
}
