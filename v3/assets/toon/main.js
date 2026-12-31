import * as THREE from './vendor/three.module.js';
import * as S from './sim.js';
import { botInput, LEVELS } from './bot.js';
import { createCharacter } from './character.js';
import { STAGES } from './stages.js';
import { createStage } from './stage.js';
import { applySnapshot, SPAN } from './watch.js';
import { noteGeometry, toonMaterial, outlineMaterial } from './notes.js';
import { createShow } from './show.js';
import { createLayout } from './layout.js';
import { createSmooth } from './smooth.js';
import { AVATARS, RANGES, cast, loadSettings, saveSettings } from './settings.js';
import { createMusic } from './music.js';
import { createPoints } from './points.js';

const COLORS = [null, '#ff8a1f', '#2f6bff'];
const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const auto = query.get('auto') === '1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let weapon = Object.hasOwn(S.WEAPONS, query.get('weapon')) ? query.get('weapon') : 'guitar';
let stage = Object.hasOwn(STAGES, query.get('stage')) ? query.get('stage') : 'fes';
let level = Object.hasOwn(LEVELS, query.get('level')) ? query.get('level') : 'normal';
let mode = 'menu'; // menu | play | pause | settings | arrange(タッチ操作の配置) | result(終わりの演出を含む)
let state;
let sync = null; // 通信対戦の試合中だけ入る(sync.js)
let cpuLevel = ''; // この試合の CPU の強さ。CPU がいなければ空
let watch = null; // 観戦中だけ入る { follow: 追いかける席, top: 真上から, t: 状況を受けてからの秒 }

// ---------- 描画の土台 ----------
const canvas = $('view');
const probe = document.createElement('canvas').getContext('webgl2');
if (!probe) $('unsupported').hidden = false;
// パソコンの内蔵 GPU は MSAA だけで描画時間が倍になるので、軽いなめらか処理に替える
const gpu = probe ? probe.getParameter(probe.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? probe.RENDERER) : '';
const light = !coarse && /Intel.*(HD|Iris|Graphics)|Radeon(\(TM\))? (Vega \d+ )?Graphics|Basic Render|SwiftShader/i.test(gpu);
probe?.getExtension('WEBGL_lose_context')?.loseContext();
const settings = loadSettings(light ? 'mid' : 'high');
const msaa = settings.quality === 'high'; // 作った後では変えられないので、変えたときはメニューで読み込み直す
const renderer = new THREE.WebGLRenderer({ canvas, antialias: msaa, powerPreference: 'high-performance' });
const smooth = createSmooth(renderer);
// 画質ごとの細かさの上限と、重いときに自動で下げる限度
const SHARP = { high: [1.5, 0.75], mid: [coarse ? 1.25 : 1, 0.75], low: [0.75, 0.6] };
let ratio = 1;
function applyQuality() {
  ratio = Math.min(devicePixelRatio, SHARP[settings.quality][0]);
  resize();
}
const WIDE = Math.tan(30 * Math.PI / 180) * 16 / 9; // 左右に見える広さ(16:9 で縦60度)
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 120);

function resize() {
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = Math.min(76, Math.atan(WIDE / camera.aspect) * 360 / Math.PI); // どの端末でも左右の広さをそろえて公平にする
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
applyQuality();

// ---------- 塗り ----------
// 上半分は2階の層
const paintData = new Uint8Array(S.NX * S.NZ * 2 * 4);
const paintTex = new THREE.DataTexture(paintData, S.NX, S.NZ * 2);
paintTex.magFilter = paintTex.minFilter = THREE.LinearFilter;
paintTex.needsUpdate = true;
let paintVersion = -1, paintState = null;

function updatePaint() {
  if (paintState === state && paintVersion === state.version) return;
  paintState = state; paintVersion = state.version;
  const g = state.grid;
  for (let i = 0; i < g.length; i++) {
    paintData[i * 4] = g[i] === 1 ? 255 : 0;
    paintData[i * 4 + 1] = g[i] === 2 ? 255 : 0;
  }
  paintTex.needsUpdate = true;
}

// pattern ごとに床の地の明るさ k を作る。細かい柄は遠くでちらつくので fine で消す
const PATTERNS = {
  plank: `
    float row = floor(vWorld.x * 1.25);
    float k = 0.94 + 0.06 * fract(row * 0.37);
    k -= 0.1 * fine * (1.0 - step(0.04, fract(vWorld.x * 1.25)));
    k -= 0.08 * fine * (1.0 - step(0.008, fract(vWorld.z * 0.3 + row * 0.43)));`,
  concrete: `
    float k = 1.0 + 0.08 * fine * (hash(floor(vWorld.xz * 14.0)) - 0.5) + 0.06 * (hash(floor(vWorld.xz * 1.7)) - 0.5);
    vec2 joint = step(0.008, fract(vWorld.xz * 0.25));
    k -= 0.14 * (1.0 - joint.x * joint.y);`,
  // トラスの上の足場板。遠くでは格子をならした明るさにする
  grate: `
    vec2 hole = step(0.22, fract(vWorld.xz * vec2(5.0, 2.5)));
    vec2 plate = step(0.02, fract(vWorld.xz * 0.5));
    float k = mix(0.72, 1.0 - 0.42 * hole.x * hole.y, fine) * (0.7 + 0.3 * plate.x * plate.y);`,
  carpet: `
    vec2 weave = step(0.5, fract(vWorld.xz * 9.0));
    float k = 1.0 + fine * (0.09 * (abs(weave.x - weave.y) - 0.5) + 0.1 * (hash(floor(vWorld.xz * 18.0)) - 0.5));`,
};

const paintMaterial = (base, sunDir, pattern, layer = 0) => new THREE.ShaderMaterial({
  fog: true,
  uniforms: {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    map: { value: paintTex },
    base: { value: new THREE.Color(base) },
    colorA: { value: new THREE.Color(COLORS[1]) },
    colorB: { value: new THREE.Color(COLORS[2]) },
    layer: { value: layer },
    sunDir: { value: new THREE.Vector3().copy(sunDir).normalize() },
  },
  vertexShader: `
    varying vec3 vWorld;
    #include <fog_pars_vertex>
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      vec4 mvPosition = viewMatrix * w;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    uniform sampler2D map;
    uniform float layer;
    uniform vec3 base, colorA, colorB, sunDir;
    varying vec3 vWorld;
    #include <fog_pars_fragment>
    const vec2 SIZE = vec2(${S.HALF_X * 2}.0, ${S.HALF_Z * 2}.0);
    const vec2 TEXEL = vec2(1.0 / ${S.NX}.0, 0.5 / ${S.NZ}.0);
    float cover(vec2 uv) { vec2 t = texture2D(map, uv).rg; return t.r + t.g; }
    float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    void main() {
      vec2 uv = vWorld.xz / SIZE + 0.5;
      uv.y = (uv.y + layer) * 0.5;
      vec2 t = texture2D(map, uv).rg;
      float c = t.r + t.g;
      float a = smoothstep(0.42, 0.56, c);
      vec3 paint = mix(colorA, colorB, smoothstep(-0.08, 0.08, t.g - t.r));
      // 縁の傾きとゆるい波で、盛り上がった絵の具に見せる
      float dx = cover(uv + vec2(TEXEL.x, 0.0)) - cover(uv - vec2(TEXEL.x, 0.0));
      float dz = cover(uv + vec2(0.0, TEXEL.y)) - cover(uv - vec2(0.0, TEXEL.y));
      // 遠くの波は縞になって見えるので消す(終わりの俯瞰)
      float calmWave = 1.0 - smoothstep(16.0, 26.0, length(cameraPosition - vWorld));
      vec2 wave = 0.09 * calmWave * vec2(sin(vWorld.x * 6.0 + vWorld.z * 2.3), sin(vWorld.z * 5.0 - vWorld.x * 3.1));
      vec3 n = normalize(vec3(wave.x * a - dx, 1.0, wave.y * a - dz));
      vec3 toEye = cameraPosition - vWorld;
      vec3 view = normalize(toEye);
      float fine = 1.0 - smoothstep(9.0, 24.0, length(toEye));
      ${PATTERNS[pattern] || PATTERNS.plank}
      // 縁の外に影、内側に明るい盛り上がり
      vec3 ground = base * k * (1.0 - 0.35 * smoothstep(0.05, 0.42, c));
      float lip = 1.0 - smoothstep(0.56, 0.95, c);
      vec3 wet = paint * (0.74 + 0.32 * max(dot(n, sunDir), 0.0));
      wet = mix(wet, vec3(1.0), 0.22 * lip + 0.14 * pow(1.0 - max(view.y, 0.0), 4.0));
      float spec = pow(max(dot(reflect(-sunDir, n), view), 0.0), 28.0) * 0.6;
      gl_FragColor = vec4(mix(ground, wet + spec, a), 1.0);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
});

// ---------- ステージ ----------
let st = null, stStage = null;
function useStage(id) {
  if (stStage === id) return;
  if (st) { scene.remove(st.object); st.dispose(); }
  stStage = id;
  st = createStage(STAGES[id], { paintMaterial, colors: COLORS });
  scene.add(st.object);
  scene.background = st.background;
  scene.fog = st.fog;
}

// ---------- 始まりと終わりの演出 ----------
const stageShow = createShow({
  renderer, scene, camera, colors: COLORS, calm,
  sound: (name) => sound(name),
  addNote: (x, y, z, team, roll) => put(eighths, x, y, z, 0.28, 0.28, team, roll),
});

// ---------- キャラクター ----------
let actors = [];
const view = { x: 0, y: 0, z: 0, floor: 0, friend: false, blink: false };

function updateActors(alpha, dt) {
  const t = performance.now() / 1000;
  const { cellH } = STAGES[state.stage];
  for (const p of state.players) {
    const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha, z = p.pz + (p.z - p.pz) * alpha;
    const i = S.cellAt(state, x, z, y + 0.05);
    view.x = x; view.y = y; view.z = z;
    view.floor = i >= 0 && cellH[i] <= y + 0.05 ? cellH[i] : 0;
    view.friend = p.team === 1;
    view.blink = p.invuln > 0 && state.phase === 'play' && Math.floor(t * 10) % 2 === 1;
    view.mood = null;
    view.still = false;
    const shownAs = stageShow.lineup ? stageShow.pose(p, view) : p;
    actors[p.index].update(shownAs, view, dt);
  }
}

// ---------- 弾と飛沫 ----------
const dummy = new THREE.Object3D();
const teamColor = COLORS.map((c) => new THREE.Color(c || '#ffffff'));
const toon = toonMaterial(), ink = outlineMaterial();
function instanced(geo, material, count) {
  const m = new THREE.InstancedMesh(geo, material, count);
  m.frustumCulled = false;
  m.count = 0;
  scene.add(m);
  return m;
}
function pool(geo, count, outlineGeo) {
  const m = instanced(geo, toon, count);
  for (let i = 0; i < count; i++) m.setColorAt(i, teamColor[1]);
  if (outlineGeo) {
    m.outline = instanced(outlineGeo, ink, count);
    m.outline.instanceMatrix = m.instanceMatrix;
  }
  m.used = 0;
  return m;
}
const BULLETS = 160, PARTS = 320; // BULLETS は sim.js の弾の上限と同じ
const notePool = (kind, count) => pool(noteGeometry(kind), count, noteGeometry(kind, 0.08));
const BEAMS = 8, BEAM_NOTES = 16;
const eighths = notePool('eighth', BULLETS + PARTS + BEAMS * BEAM_NOTES);
const halves = notePool('half', BULLETS);
const sixteenths = notePool('sixteenth', PARTS);
const drops = pool(new THREE.SphereGeometry(1, 6, 5), BULLETS * 3 + PARTS);
// 弾の見た目の大きさ(m)
const SHOT = { guitar: [eighths, 0.48], bass: [halves, 0.85] };
const parts = Array.from({ length: PARTS }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, tilt: 0, mesh: drops, team: 1 }));
let partNext = 0;
// キーボードの五線と、敵がためている間の狙いの線。長さ1の棒をまとめて1回で描く
const LINES = BEAMS * 5 + 4;
const lines = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), LINES);
for (let i = 0; i < LINES; i++) lines.setColorAt(i, teamColor[1]);
lines.used = 0;
const aimColor = teamColor.map((c) => c.clone().lerp(teamColor[0], 0.25));
const BEAM_LIFE = 0.3;
const beams = Array.from({ length: BEAMS }, () => ({ life: 0, team: 1, len: 0, from: new THREE.Vector3(), dir: new THREE.Vector3() }));
let beamNext = 0;
const along = new THREE.Vector3(), aimDir = new THREE.Vector3(), side = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

function addBeam(e, team) {
  const b = beams[beamNext = (beamNext + 1) % BEAMS];
  b.life = BEAM_LIFE; b.team = team;
  // 後ろからは体に隠れるので、楽器のある右下から当たった点へ向ける
  const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
  b.from.set(e.x + sin * 0.6 - cos * 0.45, e.y - 0.4, e.z + cos * 0.6 + sin * 0.45);
  b.dir.set(e.ex, e.ey, e.ez).sub(b.from);
  b.len = b.dir.length();
  b.dir.normalize();
}

// ドラムの衝撃波。前向きの弧を盛り上げた形で、大きい波と追いかける小さい波の2本
// 弧は扇に分けて並べ、壁がある向きの扇だけそこで止める
const WAVE_LIFE = 0.25, WAVES = 12, SECTORS = 10, ARC = 2.44;
const crest = new THREE.LatheGeometry([[0.87, 0], [0.93, 0.55], [0.965, 1], [1, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 2, -ARC / SECTORS / 2, ARC / SECTORS);
// 頂を明るくして波の形を見せる
crest.setAttribute('color', new THREE.Float32BufferAttribute(Array.from(crest.attributes.position.array).filter((_, i) => i % 3 === 1).flatMap((y) => Array(3).fill(0.75 + y * 1.6)), 3));
const waveMesh = instanced(crest, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), WAVES * 2 * SECTORS);
for (let i = 0; i < WAVES * 2 * SECTORS; i++) waveMesh.setColorAt(i, teamColor[1]);
const waves = Array.from({ length: WAVES }, () => ({ life: 0, x: 0, y: 0, z: 0, yaw: 0, r: 0, spread: 1, height: 0, team: 1, limit: new Float32Array(SECTORS) }));
let waveNext = 0;

function addWave(e, team) {
  const w = S.WEAPONS.drum, strong = e.beat === 0;
  const o = waves[waveNext = (waveNext + 1) % WAVES];
  const i = S.cellAt(state, e.x, e.z, e.y - S.EYE + 0.05), floor = i >= 0 ? STAGES[state.stage].cellH[i] : 0;
  o.life = WAVE_LIFE; o.team = team; o.yaw = e.yaw;
  o.x = e.x; o.y = Math.min(floor, e.y - S.EYE) + 0.02; o.z = e.z;
  o.r = strong ? w.range : w.beatRange;
  o.spread = strong ? 1 : (2 * Math.asin(w.beatHalf / w.beatRange)) / ARC;
  o.height = strong ? 0.42 : 0.22;
  const { boxes } = STAGES[state.stage], y = o.y + 0.3;
  for (let k = 0; k < SECTORS; k++) {
    const a = o.yaw + sectorAngle(o, k);
    o.limit[k] = o.r * S.rayBoxes(boxes, o.x, y, o.z, o.x + Math.sin(a) * o.r, y, o.z + Math.cos(a) * o.r);
  }
  // 縁に音符としぶき。連打は左右交互に寄せる
  if (strong) burstParts(e.x, e.y - 0.6, e.z, team, 22, 13, e.yaw, w.angle, 0.12, 0.5, sixteenths);
  else for (const a of [0.15, 0.55]) {
    const yaw = e.yaw + (e.beat % 2 ? a : -a);
    burstParts(e.x + Math.sin(yaw) * 2.2, o.y + 0.25, e.z + Math.cos(yaw) * 2.2, team, 3, 3, yaw, 0.6, 0.09, 0.65);
  }
}

const sectorAngle = (o, k) => ((k + 0.5) / SECTORS - 0.5) * ARC * o.spread;

function updateWaves(dt) {
  let used = 0;
  for (const o of waves) {
    if (o.life <= 0) continue;
    o.life -= dt;
    const t = clamp(1 - o.life / WAVE_LIFE, 0, 1), fade = Math.min(1, (1 - t) * 2.5);
    if (fade <= 0) continue;
    const grow = calm ? 0.75 + 0.25 * t : 0.3 + 0.7 * (1 - (1 - t) ** 2);
    for (const [k, h] of [[1, 1], [0.66, 0.6]]) {
      for (let i = 0; i < SECTORS; i++) {
        const r = Math.min(o.r * grow * k, o.limit[i]);
        dummy.position.set(o.x, o.y, o.z);
        dummy.rotation.set(0, o.yaw + sectorAngle(o, i), 0);
        // 横を縮めると扇の角度も同じ割合で狭くなる
        dummy.scale.set(r * o.spread, o.height * h * fade, r);
        dummy.updateMatrix();
        waveMesh.setMatrixAt(used, dummy.matrix);
        waveMesh.setColorAt(used++, teamColor[o.team]);
      }
    }
  }
  waveMesh.count = used;
  waveMesh.instanceMatrix.needsUpdate = true;
  waveMesh.instanceColor.needsUpdate = true;
}

// from から dir 向きの長さ len の棒。off は side 方向のずれ
function bar(from, dir, len, off, thick, color) {
  dummy.position.copy(from).addScaledVector(dir, len / 2).addScaledVector(side, off);
  dummy.quaternion.setFromUnitVectors(X, dir);
  dummy.scale.set(len, thick, thick);
  dummy.updateMatrix();
  lines.setMatrixAt(lines.used, dummy.matrix);
  lines.setColorAt(lines.used++, color);
}
// 横と上の中間へ並べると、後ろからも横からも5本に見える
const spread = (dir) => side.crossVectors(dir, Y).normalize().add(Y).normalize();

function updateLines(dt) {
  for (const b of beams) {
    if (b.life <= 0) continue;
    b.life -= dt;
    const run = Math.min(1, (BEAM_LIFE - b.life) / 0.08), fade = clamp(b.life / 0.15, 0, 1);
    if (fade === 0) continue;
    spread(b.dir);
    for (let k = -2; k <= 2; k++) bar(b.from, b.dir, b.len * run, k * 0.12, 0.03 * fade, teamColor[b.team]);
    for (let n = 0; n < BEAM_NOTES; n++) {
      const d = 1.4 + n * 1.25;
      if (d > b.len * run) break;
      const s = 0.42 * fade * Math.min(1, d / 4 + 0.3);
      along.copy(b.from).addScaledVector(b.dir, d).addScaledVector(side, ((n * 3) % 5 - 2) * 0.12);
      put(eighths, along.x, along.y + s * 0.3, along.z, s, s, b.team);
    }
  }
  const me = state.players[0];
  for (const p of state.players) {
    if (watch || mode === 'result' || p.team === me.team || !p.alive || !(p.charge > 0)) continue;
    const { x0, y0, z0, ex, ey, ez } = S.beamEnd(state, p, p.charge);
    along.set(x0, y0 - 0.1, z0);
    aimDir.set(ex, ey, ez).sub(along);
    const len = aimDir.length();
    if (len < 0.1) continue;
    spread(aimDir.normalize());
    bar(along, aimDir, len, 0, 0.035 + 0.045 * p.charge, aimColor[p.team]);
    put(drops, ex, ey, ez, 0.12, 0.12, p.team);
  }
  lines.count = lines.used;
  lines.used = 0;
  lines.instanceMatrix.needsUpdate = true;
  lines.instanceColor.needsUpdate = true;
}

// notes は音符にする割合、残りは丸い粒
function burstParts(x, y, z, team, n, speed, yaw, spread = Math.PI, size = 0.1, notes = 0.35, note = eighths) {
  for (let k = 0; k < n; k++) {
    const o = parts[partNext = (partNext + 1) % PARTS];
    const a = (yaw || 0) + (Math.random() * 2 - 1) * spread, v = speed * (0.4 + Math.random() * 0.6);
    o.life = 0.25 + Math.random() * 0.25;
    o.x = x; o.y = y; o.z = z; o.team = team;
    o.vx = Math.sin(a) * v; o.vz = Math.cos(a) * v; o.vy = Math.random() * speed * 0.5;
    o.mesh = Math.random() < notes ? note : drops;
    o.tilt = (Math.random() - 0.5) * 0.9;
    o.s = size * (0.6 + Math.random() * 0.8) * (o.mesh === drops ? 1 : 3.2);
  }
}

// 音符は画面と平行に向け、roll だけ傾ける
function put(mesh, x, y, z, sx, sy, team, roll = 0) {
  dummy.position.set(x, y, z);
  dummy.quaternion.copy(camera.quaternion);
  dummy.rotateZ(roll);
  dummy.scale.set(sx, sy, sx);
  dummy.updateMatrix();
  mesh.setMatrixAt(mesh.used, dummy.matrix);
  mesh.setColorAt(mesh.used++, teamColor[team]);
}
function commit(mesh) {
  mesh.count = mesh.used;
  if (mesh.outline) mesh.outline.count = mesh.used;
  mesh.used = 0;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
}
function updateShots(alpha, dt) {
  for (const b of state.bullets) {
    if (!b.active || stageShow.lineup) continue;
    const x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha, z = b.pz + (b.z - b.pz) * alpha;
    const [mesh, size] = SHOT[b.weapon];
    // 撃った直後の約0.1秒は小さくして、手元の画面を塞がない
    const s = size * Math.min(1, 0.3 + b.travel * 0.25);
    const wave = calm ? 0 : Math.sin(b.travel * 1.3), bounce = calm ? 0 : 0.1 * Math.sin(b.travel * 2.6);
    put(mesh, x, y, z, s * (1 + bounce), s * (1 - bounce), b.team, 0.35 * wave);
    const dx = b.x - b.px, dy = b.y - b.py, dz = b.z - b.pz, d = Math.hypot(dx, dy, dz) || 1;
    for (let k = 1; k <= 3; k++) {
      const back = size * (0.35 + 0.4 * k);
      if (back > b.travel) break;
      const r = size * (0.14 - 0.03 * k);
      put(drops, x - dx / d * back, y - dy / d * back + (k % 2 ? 0.06 : -0.05), z - dz / d * back, r, r, b.team);
    }
  }
  for (const o of parts) {
    if (o.life <= 0) continue;
    o.life -= dt;
    o.vy -= 14 * dt;
    o.x += o.vx * dt; o.y = Math.max(0.02, o.y + o.vy * dt); o.z += o.vz * dt;
    const s = o.s * Math.min(1, o.life * 6);
    put(o.mesh, o.x, o.mesh === drops ? o.y : Math.max(o.y, s / 2), o.z, s, s, o.team, o.tilt);
  }
  updateLines(dt);
  updateWaves(dt);
  for (const m of [eighths, halves, sixteenths, drops]) commit(m);
}

// ---------- 効果音 ----------
let audio = null, noise = null, muted = false, seOut = null, bgmOut = null, music = null;
// 大きさは2乗にして、つまみの動きと聞こえ方をそろえる
function applyVolume() {
  if (!audio) return;
  seOut.gain.value = 2 * (settings.se / 100) ** 2;
  bgmOut.gain.value = muted ? 0 : 0.5 * (settings.bgm / 100) ** 2;
}
const lastPlayed = {};
function unlockAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
    seOut = audio.createGain(); seOut.connect(audio.destination);
    bgmOut = audio.createGain(); bgmOut.connect(audio.destination);
    applyVolume();
    music = createMusic(audio, bgmOut);
    noise = audio.createBuffer(1, audio.sampleRate * 0.4, audio.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  audio.resume();
}
// [波形, 開始周波数, 終了周波数, 長さ, 音量, 最短間隔, 和音の周波数比]
const SOUNDS = {
  guitar: ['square', 620, 330, 0.07, 0.07, 0.1],
  bass: ['sawtooth', 130, 55, 0.22, 0.2, 0.15],
  drum: ['noise', 1800, 200, 0.2, 0.25, 0.15],
  keys: ['triangle', 523, 515, 0.35, 0.1, 0.15, [1, 1.26, 1.5]],
  snare: ['noise', 3400, 1500, 0.09, 0.09, 0.08],
  kick: ['sine', 140, 45, 0.26, 0.3, 0.2],
  splat: ['noise', 900, 250, 0.08, 0.07, 0.09],
  hit: ['triangle', 1200, 1500, 0.06, 0.15, 0.08],
  hurt: ['sawtooth', 220, 110, 0.12, 0.15, 0.15],
  down: ['square', 500, 60, 0.45, 0.18, 0.2],
  // ここから演出。8番目はノイズの通し方
  stick: ['triangle', 1900, 900, 0.05, 0.35, 0.05],
  cymbal: ['noise', 7000, 4000, 0.7, 0.16, 0.3, [1], 'highpass'],
  tock: ['square', 990, 960, 0.09, 0.12, 0.3],
  whistle: ['square', 2100, 2050, 0.7, 0.09, 1, [1, 1.03]],
  roll: ['noise', 2600, 1600, 0.07, 0.11, 0.04],
  win: ['triangle', 523, 523, 1.3, 0.12, 1, [1, 1.26, 1.5, 2]],
  lose: ['triangle', 330, 196, 1.1, 0.13, 1, [1, 1.19]],
  draw: ['triangle', 392, 392, 0.7, 0.13, 1, [1, 1.5]],
};
function sound(name, scale = 1) {
  if (!audio || muted || scale < 0.05) return;
  const [type, f0, f1, len, vol, gap, chord = [1], pass] = SOUNDS[name];
  const now = audio.currentTime;
  if (now - (lastPlayed[name] ?? -9) < gap) return;
  lastPlayed[name] = now;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(vol * scale, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + len);
  gain.connect(seOut);
  for (const ratio of chord) {
    let src, freq;
    if (type === 'noise') {
      src = audio.createBufferSource();
      src.buffer = noise;
      src.loop = true; // 雑音は0.4秒しかないので長い音は繰り返す
      const filter = audio.createBiquadFilter();
      if (pass) filter.type = pass;
      freq = filter.frequency;
      src.connect(filter).connect(gain);
    } else {
      src = audio.createOscillator();
      src.type = type;
      freq = src.frequency;
      src.connect(gain);
    }
    freq.setValueAtTime(f0 * ratio, now);
    freq.exponentialRampToValueAtTime(f1 * ratio, now + len);
    src.start(now);
    src.stop(now + len);
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) audio?.suspend(); else audio?.resume(); });
// ための音は鳴らし続けて高さだけ変え、ためが消えたら止める
let hum = null;
function chargeSound(charge) {
  if (!audio || muted || charge <= 0) {
    hum?.osc.stop();
    hum = null;
    return;
  }
  if (!hum) {
    hum = { osc: audio.createOscillator(), gain: audio.createGain() };
    hum.osc.type = 'triangle';
    hum.osc.connect(hum.gain).connect(seOut);
    hum.osc.start();
  }
  const now = audio.currentTime, full = charge >= 1;
  hum.osc.frequency.setTargetAtTime(full ? 880 : 220 + 440 * charge, now, 0.02);
  // 満タンは音量を震わせて知らせる
  hum.gain.gain.setTargetAtTime(full && Math.floor(now * 8) % 2 ? 0.02 : 0.06, now, 0.02);
}
const near = (x, z) => clamp(1 - Math.hypot(x - state.players[0].x, z - state.players[0].z) / 25, 0, 1);

// ---------- 入力 ----------
const held = new Set(); // 押されているキー
const pad = { mx: 0, mz: 0, fire: false, jump: false, dive: false, firePress: false, jumpPress: false };
let camYaw = 0, camPitch = -0.15;
let stickId = null, stickX = 0, stickY = 0;
const looks = new Map(); // pointerId -> 直前の位置

function look(dx, dy, sens) {
  sens *= settings.look / 100;
  camYaw -= dx * sens;
  camPitch = clamp(camPitch - dy * sens, -0.9, 0.6);
}
// 入力の解除は「離して撃つ」ではないので、ためは捨てる
function cancelCharge() {
  if (state && !sync) state.players[0].charge = 0;
}
function releaseAll() {
  held.clear(); looks.clear();
  cancelCharge();
  stickId = null; $('stick').hidden = true;
  Object.assign(pad, { mx: 0, mz: 0, fire: false, jump: false, dive: false, firePress: false, jumpPress: false });
  document.querySelectorAll('.held').forEach((e) => e.classList.remove('held'));
}

addEventListener('keydown', (e) => {
  // ロック解除と同じ Esc で再開しないよう、再開はボタンだけにする
  if (e.code === 'Escape') { if (mode === 'play') pause(); else if (mode === 'settings') closeSettings(); else if (!$('ranking').hidden) closeRanking(); return; }
  if (mode !== 'play') return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) pad.jumpPress = true; }
  held.add(e.code);
});
addEventListener('keyup', (e) => held.delete(e.code));
function lockMouse() {
  if (coarse || auto || document.pointerLockElement) return;
  // 失敗してもドラッグで視点を動かせるので握りつぶす
  try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* 同上 */ }
}
canvas.addEventListener('mousedown', (e) => {
  if (coarse || mode !== 'play' || e.button !== 0) return;
  lockMouse();
  pad.fire = pad.firePress = true;
});
addEventListener('mouseup', (e) => { if (!coarse && e.button === 0) pad.fire = false; });
addEventListener('mousemove', (e) => {
  if (mode === 'play' && !coarse && (document.pointerLockElement || e.buttons & 1)) look(e.movementX, e.movementY, 0.0025);
});
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  if (wasLocked && !document.pointerLockElement && mode === 'play') pause();
  wasLocked = !!document.pointerLockElement;
});

const touch = $('touch');
const layout = createLayout({ touch, size: $('size'), reset: $('reset') });
// なぞった後の最初のタップ(完了・戻る)がブラウザに飲み込まれるので、ジェスチャー扱いをやめさせる
touch.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
touch.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const button = e.target.closest('button');
  (button || touch).setPointerCapture(e.pointerId);
  if (mode === 'arrange') { layout.down(e, button || e.target.closest('.zone')); return; }
  const zone = layout.zone(e.clientX, e.clientY);
  if (button) {
    button.classList.add('held');
    if (button.id === 'bFire') { pad.fire = pad.firePress = true; looks.set(e.pointerId, { x: e.clientX, y: e.clientY }); }
    if (button.id === 'bJump') pad.jump = pad.jumpPress = true;
    if (button.id === 'bDive') pad.dive = true;
  } else if (zone === 'zMove') {
    if (stickId !== null) return;
    stickId = e.pointerId; stickX = e.clientX; stickY = e.clientY;
    const s = $('stick');
    s.hidden = false;
    s.style.left = stickX + 'px'; s.style.top = stickY + 'px';
    s.firstChild.style.transform = '';
  } else if (zone) looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
touch.addEventListener('pointermove', (e) => {
  if (mode === 'arrange') { layout.move(e); return; }
  if (e.pointerId === stickId) {
    let dx = (e.clientX - stickX) / 55, dy = (e.clientY - stickY) / 55;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    pad.mx = dx; pad.mz = -dy;
    $('stick').firstChild.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
  }
  const l = looks.get(e.pointerId);
  if (l) {
    look(e.clientX - l.x, e.clientY - l.y, 0.0065);
    l.x = e.clientX; l.y = e.clientY;
  }
});
function touchEnd(e) {
  if (mode === 'arrange') { layout.up(e); return; }
  if (e.pointerId === stickId) { stickId = null; pad.mx = pad.mz = 0; $('stick').hidden = true; }
  looks.delete(e.pointerId);
  const button = e.target.closest?.('button');
  if (!button) return;
  button.classList.remove('held');
  if (button.id === 'bFire') {
    pad.fire = false;
    if (e.type === 'pointercancel') cancelCharge();
  }
  if (button.id === 'bJump') pad.jump = false;
  if (button.id === 'bDive') pad.dive = false;
}
touch.addEventListener('pointerup', touchEnd);
touch.addEventListener('pointercancel', touchEnd);

for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'dragstart']) {
  addEventListener(type, (e) => e.preventDefault());
}
addEventListener('blur', () => { if (!auto && mode === 'play') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

// 画面中央の照準が指す点へ弾が向かう yaw/pitch を作る。肩越しの視差はここで消す
function aim() {
  const p = state.players[0];
  const cp = Math.cos(camPitch);
  const fx = Math.sin(camYaw) * cp, fy = Math.sin(camPitch), fz = Math.cos(camYaw) * cp;
  const c = camera.position;
  // keys は speed を持たず直進するので、下の drop も付かない
  // 自分より手前の物は狙わない
  const from = Math.max(0, (p.x - c.x) * fx + (p.y + S.EYE - c.y) * fy + (p.z - c.z) * fz) + 0.5;
  const x0 = c.x + fx * from, y0 = c.y + fy * from, z0 = c.z + fz * from;
  const x1 = x0 + fx * 30, y1 = y0 + fy * 30, z1 = z0 + fz * 30;
  const { boxes } = STAGES[state.stage];
  let t = S.rayBoxes(boxes, x0, y0, z0, x1, y1, z1);
  if (y1 < 0) t = Math.min(t, Math.max(0, y0 / (y0 - y1)));
  if (Math.abs(x1) > S.HALF_X) t = Math.min(t, (S.HALF_X - Math.abs(x0)) / (Math.abs(x1) - Math.abs(x0)));
  if (Math.abs(z1) > S.HALF_Z) t = Math.min(t, (S.HALF_Z - Math.abs(z0)) / (Math.abs(z1) - Math.abs(z0)));
  for (const e of state.players) if (e.team !== p.team && e.alive) t = Math.min(t, S.rayPlayer(e, x0, y0, z0, x1, y1, z1, 0.1));
  t = Math.max(0, t);
  let tx = x0 + (x1 - x0) * t, ty = y0 + (y1 - y0) * t, tz = z0 + (z1 - z0) * t;
  if (coarse) {
    let best = 0.13;
    for (const e of state.players) {
      if (e.team === p.team || !e.alive || e.submerged) continue;
      const dx = e.x - c.x, dy = e.y + 0.9 - c.y, dz = e.z - c.z, d = Math.hypot(dx, dy, dz);
      const angle = Math.acos(clamp((dx * fx + dy * fy + dz * fz) / d, -1, 1));
      if (angle >= best || S.rayBoxes(boxes, p.x, p.y + S.EYE, p.z, e.x, e.y + 0.9, e.z) < 1) continue;
      best = angle;
      tx += (e.x - tx) * 0.7; ty += (e.y + 0.9 - ty) * 0.7; tz += (e.z - tz) * 0.7;
    }
  }
  const dx = tx - p.x, dz = tz - p.z, hd = Math.hypot(dx, dz);
  if (hd < 1.2) return { yaw: camYaw, pitch: camPitch };
  const w = S.WEAPONS[p.weapon];
  const drop = w.speed ? 0.5 * w.g * (Math.min(hd, w.range) / w.speed) ** 2 : 0;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(ty - p.y - S.EYE + drop, hd) };
}

function humanInput() {
  const k = (a, b) => (held.has(a) || held.has(b) ? 1 : 0);
  let mx = pad.mx + k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  let mz = pad.mz + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const a = aim();
  // 移動は画面の向きが基準なので、弾の向きの座標へ直して渡す
  const turn = a.yaw - camYaw, sin = Math.sin(turn), cos = Math.cos(turn);
  return {
    mx: mx * cos + mz * sin,
    mz: mz * cos - mx * sin,
    yaw: a.yaw, pitch: a.pitch,
    fire: pad.fire || pad.firePress,
    jump: pad.jump || pad.jumpPress || held.has('Space'),
    dive: pad.dive || !!k('ShiftLeft', 'ShiftRight'),
  };
}

// ---------- 試合の進行 ----------
let shake = 0, markTime = 0, killed = 0;

let people = [], names = [];
// 人物を作り直す。CPU 戦の名前は人物の名前
function dress() {
  if (!sync && !watch) names = people.map((i) => AVATARS[i]);
  for (const a of actors) { scene.remove(a.object); a.dispose(); }
  actors = state.players.map((p) => createCharacter({ look: people[p.index], team: p.team, weapon: p.weapon, colors: COLORS }));
  for (const a of actors) scene.add(a.object);
  tags.forEach((el, i) => { el.textContent = names[i]; el.style.borderColor = COLORS[state.players[i].team]; });
}
// 自分以外の頭の上の名前。敵は、体が見えているときだけ出す
const tags = [0, 1, 2, 3].map(() => $('names').appendChild(document.createElement('b')));
const tagAt = new THREE.Vector3();
function updateNames(alpha) {
  if ($('hud').hidden) return;
  camera.updateMatrixWorld();
  const c = camera.position, solid = STAGES[state.stage].boxes.filter((b) => b.kind !== 'glass');
  tags.forEach((el, i) => {
    const p = state.players[i];
    if (i === 0 && !watch) { el.hidden = true; return; } // 自分の名前は出さない
    const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha, z = p.pz + (p.z - p.pz) * alpha;
    const seen = p.alive && (watch || p.team === 1 || (!p.submerged && [1.35, 0.7].some((h) => S.rayBoxes(solid, c.x, c.y, c.z, x, y + h, z) >= 1)));
    tagAt.set(x, y + (p.submerged ? 0.5 : 1.8), z).project(camera);
    el.hidden = !seen || tagAt.z > 1 || Math.abs(tagAt.x) > 1 || Math.abs(tagAt.y) > 1;
    if (!el.hidden) el.style.transform = `translate(${(tagAt.x + 1) / 2 * innerWidth}px, ${(1 - tagAt.y) / 2 * innerHeight}px) translate(-50%, -100%)`;
  });
}

function newMatch(online = null, seats = [], seed = 0) {
  sync = online;
  watch = null;
  document.body.classList.remove('watch');
  const w = S.WEAPON_IDS.indexOf(weapon);
  const id = (n) => S.WEAPON_IDS[(w + n) % S.WEAPON_IDS.length];
  cpuLevel = !online || seats.filter(Boolean).length < 4 ? level : '';
  state = online?.state ?? S.createMatch({ seed: (Math.random() * 2 ** 31) | 0, weapons: [weapon, id(1), weapon, id(2)], stage });
  useStage(state.stage);
  if (online) {
    const bySeat = cast([0, 1, 2, 3].map((seat) => seats[seat]?.look ?? null), seed);
    people = state.players.map((p) => bySeat[online.seatOf(p.index)]);
    names = state.players.map((p, i) => seats[online.seatOf(p.index)]?.name ?? AVATARS[people[i]]);
  } else people = cast([settings.avatar, null, null, null], Math.floor(Math.random() * AVATARS.length));
  dress();
  for (const o of parts) o.life = 0;
  for (const b of beams) b.life = 0;
  for (const o of waves) o.life = 0;
  camYaw = 0; camPitch = -0.15; shake = 0; markTime = 0; killed = 0;
  stageShow.reset();
}

function show(next) {
  const arrange = next === 'arrange';
  $('back').hidden = arrange || (next === 'play' && !coarse); // PC は Esc で一時停止できる
  $('mute').hidden = arrange;
  $('settings').hidden = next !== 'settings';
  $('arrange').hidden = !arrange;
  mode = next;
  $('start').hidden = next !== 'menu';
  $('pause').hidden = next !== 'pause';
  $('hud').hidden = next === 'menu' || next === 'settings' || arrange;
  touch.hidden = !(coarse && next === 'play') && !arrange;
  layout.edit(arrange); // 見えている大きさを測るので、出してから呼ぶ
  if (next !== 'play') { releaseAll(); if (document.pointerLockElement) document.exitPointerLock(); }
  updateTurn();
}
// スマホの縦持ちは左右がほとんど見えないので、横向きになるまで始めない
const upright = () => coarse && innerHeight > innerWidth;
let waiting = null; // 横向きになったら始めること
function updateTurn() {
  $('turn').hidden = !(upright() && (waiting || mode === 'play'));
}
function sideways(run) {
  if (!upright()) return run();
  waiting = run;
  updateTurn();
  landscape();
}
// できる端末では自動で横の全画面にする（指で触れた直後だけ効く）。iPhone などは手で回してもらう
function landscape() {
  document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock('landscape')).catch(() => {});
}
addEventListener('resize', () => {
  if (upright()) { if (mode === 'play' && !sync && !auto) pause(); } else if (waiting) { const run = waiting; waiting = null; run(); }
  updateTurn();
});
function pickStage(id) {
  stage = id;
  for (const o of $('stages').children) o.setAttribute('aria-pressed', o.dataset.s === id);
}
function pickLevel(id) {
  level = id;
  for (const o of $('levels').querySelectorAll('button')) o.setAttribute('aria-pressed', o.dataset.l === id);
}
const points = createPoints({ root: $('ranking'), result: $('points') });
function start(w = weapon, s = stage, l = level) {
  if (S.WEAPONS[w]) weapon = w;
  if (Object.hasOwn(LEVELS, l)) pickLevel(l);
  if (Object.hasOwn(STAGES, s)) pickStage(s);
  releaseAll();
  newMatch();
  points?.start(level);
  acc = 0;
  show('play');
  document.activeElement?.blur();
}
// 通信対戦では試合は止まらず、自分が操作をやめるだけになる
function pause() { show('pause'); $('resume').focus(); }
function resume() { show('play'); document.activeElement?.blur(); lockMouse(); }

// 操作を解除して終わりの演出へ。結果の欄は演出が出す
function finish() {
  $('kills').textContent = `倒した数 ${killed}`;
  $('vignette').style.opacity = 0;
  show('result');
  document.querySelector('.cpu-fb')?.remove();
  if (cpuLevel) {
    const { winner, a, b } = state.result;
    $('again').before(window.cpuMatch('toon', cpuLevel, winner === 1 ? 'win' : winner === 2 ? 'lose' : 'draw', `${Math.round(a * 100)}%-${Math.round(b * 100)}%`));
  }
  if (state.result.winner === 1) {
    const diff = Math.max(0, (state.result.a - state.result.b) * 100);
    if (sync) points?.reward(room.claim(diff));
    else points?.win(diff);
  }
  stageShow.end(state);
}

function handleEvents() {
  const me = state.players[0], self = watch ? -1 : 0; // 観戦では、どの人も自分ではない
  for (const e of state.events) {
    if (e.type === 'shot') {
      const p = state.players[e.by];
      const volume = e.by === self ? 1 : near(e.x, e.z) * 0.5;
      if (e.weapon === 'drum') {
        sound('snare', volume);
        if (e.beat === 0) { sound('kick', volume); sound('drum', volume); }
      } else sound(e.weapon, volume);
      if (e.weapon === 'drum') addWave(e, p.team);
      else if (e.weapon === 'keys') addBeam(e, p.team);
      else burstParts(e.x + Math.sin(e.yaw) * 0.6, e.y, e.z + Math.cos(e.yaw) * 0.6, p.team, 2, 3, e.yaw, 0.5, 0.07);
    } else if (e.type === 'splat') {
      burstParts(e.x, e.y + 0.1, e.z, e.team, e.r > 0.5 ? 4 : 1, 4);
      if (e.r > 0.5) sound('splat', near(e.x, e.z));
    } else if (e.type === 'hit') {
      if (e.by === self) { markTime = 0.15; sound('hit'); }
      if (e.target === self) { shake = 0.12; sound('hurt'); }
    } else if (e.type === 'down') {
      const fell = e.by === e.target;
      burstParts(e.x, fell ? 0.1 : e.y + 0.9, e.z, state.players[e.by].team, 30, 8, 0, Math.PI, 0.18, 0.35, sixteenths);
      sound('down', e.by === self || e.target === self ? 1 : near(e.x, e.z) * 0.6);
      if (e.by === self && !fell) killed++;
    } else if (e.type === 'respawn' && e.target === self) {
      camYaw = me.yaw; camPitch = -0.15;
    } else if (e.type === 'end') {
      finish();
    }
  }
}

function tickOnline() {
  sync.step((i) => (i ? botInput(state, i, S.DT, level) : mode === 'play' ? humanInput() : {}));
  pad.firePress = pad.jumpPress = false;
  handleEvents();
}

function tick() {
  const inputs = [];
  if (auto) {
    inputs[0] = botInput(state, 0, S.DT, level);
    if (state.players[0].alive) camYaw = inputs[0].yaw;
  } else inputs[0] = humanInput();
  for (let i = 1; i < 4; i++) inputs[i] = botInput(state, i, S.DT, level);
  S.step(state, inputs);
  pad.firePress = pad.jumpPress = false;
  handleEvents();
}

// ---------- カメラと HUD ----------
const CAM_BACK = 2.7; // 肩からカメラまで(m)
let camHeight = 1.6;
function updateCamera(alpha, dt) {
  if (watch?.top) { // 真上から全体。横長の画面はステージの長い方を横にする
    const wide = camera.aspect > 1, tan = Math.tan(camera.fov * Math.PI / 360);
    const h = 1.12 * Math.max((wide ? 16 : 24) / tan, (wide ? 24 : 16) / (tan * camera.aspect));
    camera.position.set(0, h, 0);
    camera.up.set(wide ? 1 : 0, 0, wide ? 0 : 1);
    camera.lookAt(0, 0, 0);
    camera.up.set(0, 1, 0);
    return;
  }
  const p = state.players[watch ? watch.follow : 0];
  if (watch) { // 追いかける人の向きへ、なめらかに回る
    camYaw += Math.atan2(Math.sin(p.yaw - camYaw), Math.cos(p.yaw - camYaw)) * Math.min(1, dt * 6);
    camPitch = -0.15;
  }
  const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha, z = p.pz + (p.z - p.pz) * alpha;
  camHeight += ((p.submerged ? 1.15 : 1.65) - camHeight) * Math.min(1, dt * 10);
  const cp = Math.cos(camPitch);
  const fx = Math.sin(camYaw) * cp, fy = Math.sin(camPitch), fz = Math.cos(camYaw) * cp;
  const head = y + 1.3;
  const { boxes } = STAGES[state.stage];
  let px = x - Math.cos(camYaw) * 0.65, py = y + camHeight, pz = z + Math.sin(camYaw) * 0.65;
  const s = Math.max(0, S.rayBoxes(boxes, x, head, z, px, py, pz) - 0.2);
  px = x + (px - x) * s; py = head + (py - head) * s; pz = z + (pz - z) * s;
  const dx = px - fx * CAM_BACK, dy = py - fy * CAM_BACK, dz = pz - fz * CAM_BACK;
  const t = Math.max(0, S.rayBoxes(boxes, px, py, pz, dx, dy, dz) - 0.08);
  camera.position.set(
    px + (dx - px) * t,
    Math.max(0.3, py + (dy - py) * t),
    pz + (dz - pz) * t,
  );
  const c = camera.position;
  camera.lookAt(c.x + fx, c.y + fy, c.z + fz);
  shake = Math.max(0, shake - dt * 0.6);
  if (!calm && shake) { c.x += (Math.random() - 0.5) * shake; c.y += (Math.random() - 0.5) * shake; }
}

const shown = new Map();
// 値が変わったときだけ DOM に触る
function set(key, value, apply) {
  if (shown.get(key) === value) return;
  shown.set(key, value);
  apply(value);
}
function updateHud(dt) {
  const p = state.players[0];
  const t = Math.ceil(state.time);
  set('time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, (v) => { $('time').textContent = v; });
  for (const [team, key] of [[1, 'A'], [2, 'B']]) {
    // 残り30秒からは結果まで伏せる。棒の長さでもわかるので一緒に隠す
    const v = t <= 30 ? '？' : Math.round(state.counts[team] / STAGES[state.stage].paintableCount * 1000) / 10;
    set(key, v, () => { $('bar' + key).style.width = v === '？' ? 0 : v + '%'; $('pct' + key).textContent = v === '？' ? v : Math.round(v) + '%'; });
  }
  set('hp', watch ? 100 : Math.ceil(p.hp), (v) => {
    $('hp').firstChild.style.height = v + '%';
    $('vignette').style.opacity = mode === 'menu' ? 0 : (1 - v / 100) * 0.95;
  });
  set('ink', Math.floor(p.ink), (v) => { $('ink').firstChild.style.height = v + '%'; });
  const charge = p.alive && mode !== 'menu' ? Math.round(p.charge * 100) : 0;
  set('charge', charge, (v) => {
    const ring = $('charge');
    ring.hidden = !v;
    ring.style.setProperty('--p', v + '%');
    ring.classList.toggle('full', v >= 100);
  });
  chargeSound(mode === 'play' && p.alive ? p.charge : 0);
  // 開始待ちの間は照準まわりを出さない
  set('waiting', state.phase === 'count' && mode !== 'menu', (v) => { $('hud').classList.toggle('waiting', v); });
  markTime -= dt;
  set('mark', markTime > 0, (v) => { $('mark').hidden = !v; });
  const percent = (v) => Math.round(v * 100);
  const big = watch ? (state.phase === 'end' && state.result ? `${percent(state.result.a)}% - ${percent(state.result.b)}%` : '')
    : state.phase === 'play' && !p.alive ? Math.ceil(p.respawn) : '';
  set('big', big, (v) => { $('big').textContent = v; });
}

// ---------- ループ ----------
let acc = 0, last = performance.now(), frameAvg = 1000 / 60, slow = 0, stageTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last;
  last = now;
  const dt = Math.min(0.1, ms / 1000);
  if (ms < 250) frameAvg += (ms - frameAvg) * 0.05;
  if (watch) {
    watch.t += dt;
    acc += Math.min(0.25, ms / 1000);
    while (acc >= S.DT) { // 弾だけを手元で飛ばす。人と床は届いた状況のとおり
      for (const b of state.bullets) if (b.active) S.stepBullet(state, b);
      state.events.length = 0;
      acc -= S.DT;
    }
  } else if (sync && state.phase !== 'end') {
    if (sync.wait(now)) {
      for (let n = Math.min(8, sync.due(now)); n > 0 && state.phase !== 'end'; n--) tickOnline();
      acc = sync.rest(now);
    }
  } else if (mode === 'play' && !(upright() && !auto)) {
    acc += Math.min(0.25, ms / 1000);
    let n = 0;
    while (acc >= S.DT && n < 5 && mode === 'play') { tick(); acc -= S.DT; n++; }
    if (n === 5) acc = 0;
  }
  if (mode === 'play') {
    // 重い端末は解像度を一段ずつ下げる
    slow = frameAvg > 19 ? slow + dt : 0;
    if (slow > 2 && ratio > SHARP[settings.quality][1]) { ratio = Math.max(SHARP[settings.quality][1], ratio - 0.25); slow = 0; resize(); }
  }
  const alpha = watch ? clamp(watch.t / SPAN, 0, 1) : mode === 'play' || sync ? clamp(acc / S.DT, 0, 1) : 1;
  if (!stageShow.ending) {
    updateCamera(alpha, dt);
    if (mode === 'play' || mode === 'pause' || sync) stageShow.intro(state);
  }
  const halted = !sync && (mode === 'pause' || mode === 'settings' || mode === 'arrange');
  stageShow.update(state, halted ? 0 : dt, mode === 'play');
  if (stageShow.ending) $('hud').hidden = stageShow.hideHud;
  const moving = !halted && !stageShow.frozen;
  updateActors(alpha, moving ? dt : 0);
  updateNames(alpha);
  updateShots(watch ? clamp(acc / S.DT, 0, 1) : alpha, moving ? dt : 0);
  updatePaint();
  if (moving && !calm) stageTime = now / 1000;
  st.update(stageTime);
  updateHud(dt);
  renderer.render(scene, camera);
  if (settings.quality !== 'low' && !msaa) smooth();
  music?.set(state.stage, mode === 'settings' || (state.phase === 'play' && (mode === 'play' || mode === 'watch' || !!sync)), state.phase === 'count');
}

// ---------- 画面 ----------
$('weapons').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  weapon = b.dataset.w;
  for (const o of $('weapons').children) o.setAttribute('aria-pressed', o === b);
});
for (const [id, { name }] of Object.entries(STAGES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.s = id;
  b.textContent = name;
  $('stages').append(b);
}
pickStage(stage);
for (const o of $('weapons').children) o.setAttribute('aria-pressed', o.dataset.w === weapon);
$('stages').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.s === stage) return;
  pickStage(b.dataset.s);
  newMatch();
});
pickLevel(level);
$('levels').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) pickLevel(b.dataset.l);
});
$('go').addEventListener('click', () => { unlockAudio(); sideways(() => { start(); lockMouse(); }); });
$('again').addEventListener('click', () => { unlockAudio(); if (sync) backToRoom(); else sideways(() => { start(); lockMouse(); }); });
$('change').addEventListener('click', () => { newMatch(); show('menu'); $('go').focus(); });

// ランキング。メニューの上に重ねるだけなので mode は変えない
if (points) $('trophy').hidden = false;
$('trophy').addEventListener('click', () => { $('start').hidden = true; $('ranking').hidden = false; $('ranked').focus(); points.open(); });
function closeRanking() { $('ranking').hidden = true; $('start').hidden = false; $('trophy').focus(); }
$('ranked').addEventListener('click', closeRanking);

// 設定
let settingsFrom = 'menu';
AVATARS.forEach((name, i) => {
  const b = document.createElement('button'), face = document.createElement('i');
  b.type = 'button';
  face.style.backgroundImage = `url(${$('avatars').dataset.faces})`;
  face.style.backgroundPosition = `${i / (AVATARS.length - 1) * 100}% 0`;
  b.append(face, name);
  $('avatars').append(b);
});
function showAvatar() {
  [...$('avatars').children].forEach((o, i) => o.setAttribute('aria-pressed', i === settings.avatar));
}
showAvatar();
$('avatars').addEventListener('click', (e) => {
  const i = [...$('avatars').children].indexOf(e.target.closest('button'));
  if (i < 0 || i === settings.avatar) return;
  settings.avatar = i;
  showAvatar(); saveSettings(settings);
  const other = people.indexOf(i);
  if (other > 0) people[other] = people[0]; // その人物の CPU とは入れ替わる
  people[0] = i;
  dress();
});
function showQuality() {
  for (const o of $('quality').children) o.setAttribute('aria-pressed', o.dataset.q === settings.quality);
}
showQuality();
$('quality').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  settings.quality = b.dataset.q;
  showQuality(); saveSettings(settings); applyQuality();
});
for (const [id, [min, max]] of Object.entries(RANGES)) {
  const input = $(id), print = () => { input.nextElementSibling.textContent = input.value + '%'; };
  Object.assign(input, { min, max, step: 5, value: settings[id] });
  print();
  input.addEventListener('input', () => { settings[id] = +input.value; print(); applyVolume(); });
  input.addEventListener('change', () => { saveSettings(settings); if (id === 'se') sound('guitar'); });
}
for (const b of document.querySelectorAll('button.settings')) b.addEventListener('click', () => { unlockAudio(); settingsFrom = mode; $('avatars').hidden = !!sync; show('settings'); });
function closeSettings() {
  if (settingsFrom === 'menu' && msaa !== (settings.quality === 'high')) {
    location.search = new URLSearchParams({ weapon, stage, level });
    return;
  }
  show(settingsFrom);
}
$('settled').addEventListener('click', closeSettings);
document.querySelector('button.arrange').addEventListener('click', () => show('arrange'));
$('done').addEventListener('click', () => show('settings'));
$('turn').addEventListener('click', () => { waiting = null; updateTurn(); });
$('back').addEventListener('click', (e) => {
  if (mode === 'play') { e.preventDefault(); pause(); } // 試合中はまず一時停止
  else if (mode === 'settings') { e.preventDefault(); closeSettings(); }
  else if (!$('ranking').hidden) { e.preventDefault(); closeRanking(); }
  else if (sync) { e.preventDefault(); room.leave(); }
});
$('resume').addEventListener('click', () => { unlockAudio(); sideways(resume); });
$('quit').addEventListener('click', () => {
  if (sync) { room.leave(); return; }
  newMatch();
  show('menu');
  $('go').focus();
});
$('mute').addEventListener('click', (e) => {
  muted = !muted;
  applyVolume();
  e.currentTarget.setAttribute('aria-pressed', muted);
  e.currentTarget.blur();
});

window.__paint = {
  get sync() { return sync; },
  get links() { return links; },
  get state() { return state; },
  get fps() { return Math.round(1000 / frameAvg); },
  get info() { return renderer.info; },
  get music() { return music?.playing; },
  get stage() { return state.stage; },
  start,
  // 確認用: 塗りと勝敗を作って終わりの演出だけ見る。winner は 1 / 2 / 0
  end(winner) {
    if (stageShow.ending) return;
    const { paintable, paintableCount } = STAGES[state.stage];
    const rate = [[0.45, 0.45], [0.52, 0.38], [0.38, 0.52]][winner];
    const need = rate.map((r) => Math.round(r * paintableCount));
    const cells = [...paintable.keys()].filter((i) => paintable[i]).sort((a, b) => Math.floor(a / S.NX) % S.NZ - Math.floor(b / S.NX) % S.NZ); // 行(z)の順
    state.grid.fill(0);
    for (const i of cells.slice(0, need[0])) state.grid[i] = 1;
    for (const i of cells.slice(-need[1])) state.grid[i] = 2;
    state.counts = [paintableCount - need[0] - need[1], need[0], need[1]];
    state.version++;
    state.phase = 'end';
    state.time = 0;
    state.result = { winner, a: need[0] / paintableCount, b: need[1] / paintableCount };
    finish();
  },
  step(seconds) { for (let i = 0; i < Math.round(seconds / S.DT) && state.phase !== 'end'; i++) tick(); },
};

// ---------- 観戦 ----------
/** 部屋を仕切る端末は、観戦者がいる間だけ状況を送る。いないときは、来たかどうかをときどき確かめる */
async function feedWatchers() {
  let wait = 3000;
  if (sync && room?.room?.phase === 'play' && room.room.host === room.room.me) {
    try {
      if ((await room.snap(feedWatchers.on ? JSON.stringify({ m: room.room.match, ...sync.snapshot() }) : null))?.watched) { wait = 300; feedWatchers.on = true; }
      else feedWatchers.on = false;
    } catch { /* 次の回で送り直す */ }
  }
  setTimeout(feedWatchers, wait);
}

async function startWatch(id) {
  const me = watch = { follow: 0, top: false, t: 0, id };
  let match = null, memo = {}, seen = '';
  $('watchTop').setAttribute('aria-pressed', 'false');
  room.hide();
  const poll = async () => {
    if (watch !== me) return;
    let wait = 300;
    try {
      const r = await room.watch(id);
      if (watch !== me) return;
      if (r.phase !== 'play' && match === null) { stopWatch(); return; }
      if (match !== r.match && r.phase === 'play') {
        match = r.match; memo = {}; seen = '';
        const seat = (s) => r.seats.find((o) => o.seat === s);
        state = S.createMatch({ seed: r.seed, stage: r.stage, weapons: [0, 1, 2, 3].map((s) => seat(s)?.weapon ?? S.WEAPON_IDS[(r.seed + s) % 4]) });
        useStage(state.stage);
        people = cast([0, 1, 2, 3].map((s) => seat(s)?.look ?? null), r.seed);
        names = [0, 1, 2, 3].map((s) => seat(s)?.name ?? AVATARS[people[s]]);
        dress();
        for (const o of [...parts, ...beams, ...waves]) o.life = 0;
        stageShow.reset();
        acc = 0;
      }
      if (r.data && r.data !== seen) {
        seen = r.data;
        const snap = JSON.parse(r.data);
        if (snap.m === match) {
          for (const e of applySnapshot(state, snap, memo, clamp(me.t / SPAN, 0, 1))) {
            state.players[e.by].sinceShot = 0;
            if (e.weapon === 'drum') state.players[e.by].beat = e.beat;
            S.ghostShot(state, e);
            state.events.push(e);
          }
          me.t = 0;
          handleEvents();
        }
      }
    } catch (e) {
      if (e.status === 404) { stopWatch(); return; }
      wait = 1500;
    }
    setTimeout(poll, wait);
  };
  document.body.classList.add('watch');
  $('watchbar').hidden = false;
  show('watch');
  await poll();
}

function stopWatch() {
  if (!watch) return;
  $('watchbar').hidden = true;
  newMatch(); // watch を消して、手元の試合に戻す
  show('menu');
  $('start').hidden = true;
  room.show();
}
$('watchTop').addEventListener('click', (e) => {
  if (!watch) return;
  watch.top = !watch.top;
  e.currentTarget.setAttribute('aria-pressed', String(watch.top));
  $('watchNext').disabled = watch.top;
});
$('watchNext').addEventListener('click', () => { if (watch) watch.follow = (watch.follow + 1) % 4; });
$('watchEnd').addEventListener('click', stopWatch);

// ---------- 通信対戦(部屋の API があるページだけ) ----------
let room = null, links = null, backToRoom = null;
async function setupOnline(api) {
  const [{ createLobby }, { createLinks }, { createSync }] = await Promise.all([import('./lobby.js'), import('./net.js'), import('./sync.js')]);
  let seatOf = new Map(), idOf = new Map(), ice = [];
  const leaveMatch = () => { if (sync) newMatch(); show('menu'); };
  room = createLobby({
    api, weapon: () => weapon, look: () => settings.avatar,
    onIce(servers) { ice = servers; },
    onRoom(r) {
      links ??= createLinks({
        me: r.me, ice, signal: (to, data) => room.signal(to, data),
        onData: (id, data) => { if (seatOf.has(id)) sync?.receive(seatOf.get(id), data, performance.now()); },
        onOpen: (id, on) => { if (seatOf.has(id)) sync?.open(seatOf.get(id), on); },
      });
      links.update(r.players.map((p) => p.id));
    },
    onSignal: (from, data) => links?.receive(from, data),
    onMatch(r) {
      const mine = r.seats.find((s) => s.id === r.me);
      if (!mine) return; // 始まったあとに入った人は、次の試合から
      seatOf = new Map(r.seats.map((s) => [s.id, s.seat])); idOf = new Map(r.seats.map((s) => [s.seat, s.id]));
      const seats = [0, 1, 2, 3].map((seat) => { const p = r.seats.find((s) => s.seat === seat); return { seat, human: !!p, weapon: p?.weapon ?? S.WEAPON_IDS[(r.seed + seat) % 4] }; });
      pickLevel(r.level);
      releaseAll();
      points?.clear();
      newMatch(createSync({ seat: mine.seat, seats, stage: r.stage, seed: r.seed, match: r.match, send: (seat, data, safe) => links.send(idOf.get(seat), data, safe) }), [0, 1, 2, 3].map((seat) => r.seats.find((s) => s.seat === seat)), r.seed);
      for (const [seat, id] of idOf) sync.open(seat, links.isOpen(id));
      $('change').hidden = true;
      room.hide();
      show('play');
      document.activeElement?.blur();
    },
    onLeave() { links?.close(); links = null; $('change').hidden = false; leaveMatch(); },
    onWatch(id) { unlockAudio(); startWatch(id); },
  });
  backToRoom = () => { room.finish(); leaveMatch(); $('start').hidden = true; room.show(); };
  $('online').hidden = false;
  feedWatchers();
  $('online').addEventListener('click', () => { unlockAudio(); sideways(() => { $('start').hidden = true; room.open(); }); });
  if (new URLSearchParams(location.search).has('room')) { // 「待機中」から戻ってきた。音と横の全画面は、最初に触れたときに戻す
    $('start').hidden = true;
    room.open();
    addEventListener('pointerup', () => { unlockAudio(); if (coarse) landscape(); }, { once: true });
  }
}

newMatch();
if (auto) start(); else show('menu');
if (document.body.dataset.rooms) setupOnline(document.body.dataset.rooms);
$('go').disabled = false; // 読み込みが終わるまで押せない
requestAnimationFrame(frame);
