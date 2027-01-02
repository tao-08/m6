/*
 * =====================================================================
 *  assets/instrument_sim.js — 楽器シミュレーター
 * =====================================================================
 *  アビーコレクションの FaceParts / face_instrument_meta.js / face_items.js を
 *  そのまま読み込んで 3D 描画する。コレクション側を変更すればここにも反映される。
 *  形は p.real で実物に寄せ、材質と照明は instrument_real.js。ネジは常に描く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { slotsBroken } from './face_shapes.js';
import * as Items from './face_items.js';
import { createReal } from './instrument_real.js';
import { createPlayer, el } from './instrument_play.js';
import { windingOf, knobNamesOf } from './instrument_sound.js';
import { NECK_KIND, neckKindOf, BOARD_KINDS, GLITTER, GOLD_TOP, METALLIC_LIGHT, METALLIC_DEEP, woodCuts, neckFinishOf, bodyFinishStandard } from './guitar_rules.js';
import { FITS, fitOf, withFit, standardKnob, headShapeOf, headShapesFor, headStandard, hasPegButton, knobAt, KNOB_SPOTS, knobsWith, knobColorAt, knobColorsWith, tipAt, tipsWith } from './guitar_choice.js';
import { SCREW_PARTS, screwColorOf, withScrewColor, hardwareOf, withHardware } from './guitar_screws.js';
import { puColorOf, CAP_COLORS, PICKUP_BLACK_HUM } from './guitar_pickup.js';
import { isOil } from './guitar_paint.js';
import { GUITARS, BASSES, curvesOf, bodyOf } from './guitar_shapes.js';
import { pinKind } from './guitar_strap.js';
import { buildInstrument } from './instrument_build.js';
import { createStickers, unfold, SIZE } from './instrument_stickers.js';
import { createSteps, WOODS, WOOD_ORDER, FLAT_GRAINS, woodAs, NECK_PAINTS, isNeckPaint } from './instrument_steps.js';
import { sound } from './instrument_effects.js';
import { isOff, isStringless, takeOff, withOff } from './instrument_stage.js';
import { xray } from './instrument_xray.js';
import { createTurner } from './instrument_turn.js';
import { createStrings } from './instrument_strings.js';
import { createArm } from './instrument_arm.js';
import {
  INSTRUMENTS, INSTRUMENT_BURST_SWATCHES, INSTRUMENT_COLOR_NAMES, PICKGUARD_NAMES, PICKGUARD_ORDER, guardSwatches,
  METALS, OIL_SWATCH, NECK_SWATCHES, NECK_NAMES, NECK_ORDER, NECK_WOOD_NAMES, NECK_WOOD_ORDER, BOARD_WOOD_NAMES, BOARD_WOOD_ORDER, INLAY_NAMES, INLAY_SWATCHES, INLAY_COLOR_NAMES, neckChoices, headChoices, GRAIN_NAMES, GRAIN_ORDER, HOTEI_KIND, GRAIN_DEPTH_NAMES, NECK_FINISH_NAMES, BODY_FINISH_NAMES, guardChoices, AGE_NAMES, AGE_ORDER,
  BIND_SWATCHES, BIND_NAMES, BIND_TYPE_NAMES, KB_STAND_NAMES, SHAPE_NAMES, SHAPE_FAMILIES, SHAPE_ORDER, familyOf, stringPairOf, versionsOf,
  instrumentColorSwatches, instrumentColorOrder, STANDARD_BRIDGES, SAME_AS_STANDARD, featured,
  PEG_NAMES, PEG_BUTTON_NAMES, PEG_COLOR_NAMES, PEG_COLOR_SWATCHES, KNOB_NAMES, KNOB_ORDER, DIE_KNOBS, KNOB_COLOR_NAMES, KNOB_COLOR_SWATCHES, TIP_NAMES, TIP_SWATCHES, BASS_BRIDGE_NAMES, PIN_NAMES, NUT_NAMES, NECK_PLATE_NAMES, HEAD_SHAPE_NAMES, SCREW_COLOR_NAMES, SCREW_SWATCHES, pickupChoices } from './face_instrument_meta.js';

const FaceParts = window.FaceParts;
const root = document.getElementById('isim');
const stageEl = root.querySelector('[data-stage]');
const slotEl = root.querySelector('[data-slot]');
const foldBtn = root.querySelector('[data-act="fold"]');
const tabsEl = root.querySelector('[data-tabs]');
const panelEl = root.querySelector('[data-panel]');
const sectionsEl = root.querySelector('[data-sections]');
const resetBtn = root.querySelector('[data-act="reset"]');
const fullBtn = root.querySelector('[data-act="full"]');
const playBtn = root.querySelector('[data-act="play"]');
const looksEl = root.querySelector('[data-looks]');
const favsEl = root.querySelector('[data-favs]');
const WORKSHOP = root.dataset.workshop !== undefined; // 楽器工房（instrument_workshop.php）
const soundBtn = root.querySelector('[data-act="sound"]'); // 組み立ての動きの音
const favBtn = root.querySelector('[data-act="favorite"]'); // 表が無いサーバーでは出ない

let instrument = 'gt';
let section = 'shape'; // 設定のタブ（キーボードは項目が少ないので分けない）
// 開いた直後はノーマル仕様
let parts = FaceParts.normalize({ ...standardParts('gt', 0), ...standardParts('ba', 0) });
// ここから2つはこのページだけの項目。コレクションには保存しない
const lefty = { gt: false, ba: false }; // 左利き
const looks = { gloss: true, light: true }; // 光沢と照明
const touched = new Set();

const isHidden = (key, val) => (FaceParts.HIDDEN_SHAPES?.[key] || []).includes(val);
const allowed = (key) => !(key === 'gtArm' && FaceParts.BRIDGES[parts.gtShape].length < 2) && !((key === 'gtArm' || key === 'gtLine') && parts.gtShape === FaceParts.ACOUSTIC)
  && !(key === 'baLine' && parts.baShape === FaceParts.VIOLIN)
  && !(key === 'baFence' && !FaceParts.FENCE_SHAPES.includes(parts.baShape))
  && !(key === 'baRest' && FaceParts.hasWoodRest(parts))
  && !(key.endsWith('Lid') && !(key === 'gtLid' && FaceParts.LID_GT.includes(parts.gtShape)))
  && !(key.endsWith('FHole') && !FaceParts.F_HOLES[`${key.slice(0, 2)}Shape`].includes(parts[`${key.slice(0, 2)}Shape`]));

/* ----- 3D 表示（Three.js） ----- */
let renderer = null;
let mainScene = null;
let camera = null;
let holder = null;
let currentObj = null;
const built = new Map(); // 種類 → { key, obj }
let realLook = null; // 材質と照明
let stickers = null;
let noSticker = null; // 見本用の空の絵
const orbit = { yaw: 0.25, pitch: 0.1, dist: 1.55 };
const baseOrbit = { yaw: 0.25, pitch: 0.1, dist: 1.55 };
const pitchOf = (kind) => (kind === 'kb' ? 0.45 : 0.1);
const target = new THREE.Vector3(); // カメラが見ている点。移動すると楽器の中心からずれる
const home = new THREE.Vector3(); // 「最初の向き」で見る点。組み立てでは工程ごとに違う
let steps = null; // 楽器工房の工程（instrument_steps.js）
let targetFor = null; // target を動かした楽器の種類
const thumbsCache = new Map();
const SLOT_METALS = 4; // 金具の色のうち、まとめて撮る数（銀・金・黒・ベージュ）
let metalPicked = false; // この画面で「パーツの色」を選んだか
const favThumbs = new Map();
const favSheet = document.getElementById('isim-fav-sheet');
const memoForm = document.getElementById('isim-memo');
let editing = null; // シートで開いているお気に入り

function initThree() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true });
  } catch (e) {
    console.error(e);
    stageEl.append(el('p', { class: 'isim-stage__err', text: 'この環境では3D表示を利用できません。' }));
    return false;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stageEl.prepend(renderer.domElement);

  mainScene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, 1, 0.02, 30);
  holder = new THREE.Group();
  mainScene.add(holder);
  stickers = createStickers(render, JSON.parse(root.dataset.stickers || '[]'), saveFavoriteStickers);
  noSticker = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  noSticker.needsUpdate = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  realLook = createReal(renderer, stickers.uniforms);
  mainScene.add(...realLook.lights);
  mainScene.environment = realLook.environment;
  realLook.set(mainScene, looks);
  resize();
  return true;
}

const hears = 'voice' in root.dataset; // 音を出してよい人か（lib/instrument_modules.php の instrument_sound_open）
const xrayBtn = root.querySelector('[data-act="xray"]');
let seeing = false; // 胴やピックガードを透かして、中の配線を見る
const seesInside = () => seeing && !xrayBtn.hidden;
const player = createPlayer({ voice: root.dataset.voice, amps: root.dataset.amps, onFlow: (flow) => {
  const kept = built.get(instrument);
  if (!kept?.glow || kept.obj !== currentObj) return;
  kept.glow(flow);
  render();
}, onTurn: () => { turner?.sync(); render(); }, onRing: (...note) => strings?.ring(...note), touchable: () => playing && !building() });
let playing = false; // 操作の切り替えがプレイか
let turner = null, arm = null, strings = null; // 3D のつまみと切り替え、アーム、弦
/** 組み立ての途中か。完成した楽器は、普段の楽器と同じく弾ける */
const building = () => Boolean(steps?.on && !steps.last);
/** 鳴らす楽器を今の姿に合わせる。組み立て中と、弦の無い楽器は鳴らない */
function syncPlayer() {
  const silent = !hears || instrument === 'kb' || building() || isStringless(parts, instrument);
  player.set(parts, silent ? '' : instrument);
  playBtn.hidden = silent;
}
/** 透視のボタンは、中に電装のある楽器だけに出す。組み立て中は出さない */
const showXray = () => { xrayBtn.hidden = !hears || instrument === 'kb' || building() || !windingOf(parts, instrument); };
function rebuildMesh() {
  showXray();
  xrayBtn.classList.toggle('is-active', seesInside());
  xrayBtn.setAttribute('aria-pressed', String(seesInside()));
  syncPlayer();
  if (!holder) return;
  if (currentObj) holder.remove(currentObj);
  currentObj = builtObject();
  if (instrument !== 'kb') stickers.show(instrument, lefty[instrument]);
  holder.add(currentObj);
  turner ||= createTurner({ stage: stageEl, canvas: renderer.domElement, camera, object: () => currentObj, lefty: () => Boolean(lefty[instrument]), player, draw: render, active: () => playing });
  arm ||= createArm({ stage: stageEl, canvas: renderer.domElement, camera, object: () => currentObj, player, draw: render, active: () => playing });
  strings ||= createStrings({ stage: stageEl, canvas: renderer.domElement, camera, object: () => currentObj, player, draw: render,
    beside: () => playing && !pointers.size, onGrab: (id) => { pointers.delete(id); } });
  turner.sync();
  arm.sync();
  if (steps?.on) { // 見る所は工程が決める
    steps.dress(currentObj);
    render();
    return;
  }
  const untouched = orbit.dist === baseOrbit.dist;
  baseOrbit.dist = Math.max(0.9, currentObj.userData.fit * 2.15);
  if (instrument === 'kb' && untouched) orbit.dist = baseOrbit.dist; // 鍵の数で幅が変わるので、拡大していなければ全体が入る距離に合わせる
  // キーボードは上の面を見下ろす。ギター・ベースと行き来したときだけ角度を直す
  if (baseOrbit.pitch !== pitchOf(instrument)) orbit.pitch = baseOrbit.pitch = pitchOf(instrument);
  if (orbit.dist === 1.55) orbit.dist = baseOrbit.dist;
  if (targetFor !== instrument) target.set(0, 0, 0); // 別の楽器にしたら中心に戻す
  targetFor = instrument;
  target.clampLength(0, panLimit());
  render();
}

/** 今の楽器の 3D モデル。種類ごとに直前の1本を残し、同じ組み合わせなら作り直さない（切り替えを軽くする） */
function builtObject() {
  const making = Boolean(steps?.on);
  const { color: bareWood, grain: bareGrain } = making ? steps.wood() : {};
  const key = JSON.stringify([{ ...currentCombo(), [`${instrument}Tone`]: 0 }, making, bareWood, bareGrain, seesInside()]); // 左利きは組み合わせに含まれる。音だけの項目では作り直さない
  const kept = built.get(instrument);
  if (kept?.key === key) return kept.obj;
  if (kept) Items.disposeItem(kept.obj);
  const obj = buildInstrument(instrument, { ...parts, lefty: lefty[instrument], real: true, screws: true, making: making || seesInside(), flow: seesInside(), bareWood, bareGrain }, 3);
  realLook.dress(obj);
  const glow = seesInside() ? xray(obj, instrument, parts) : null;
  if (!making && !glow && instrument !== 'kb') takeOff(obj, instrument, parts);
  built.set(instrument, { key, obj, glow });
  return obj;
}

function placeCamera() {
  if (!camera) return;
  // 横に長いキーボードは、縦長の画面だと左右が切れるので引いて映す
  const zoom = instrument === 'kb' ? Math.min(1, camera.aspect / 1.15) : 1;
  if (camera.zoom !== zoom) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  const flat = Math.cos(orbit.pitch) * orbit.dist;
  camera.position.set(Math.sin(orbit.yaw) * flat, Math.sin(orbit.pitch) * orbit.dist, Math.cos(orbit.yaw) * flat).add(target);
  camera.lookAt(target);
}

/** 見る点を動かせる範囲。楽器の端が画面の中央に来る程度まで */
const panLimit = () => (currentObj ? currentObj.userData.fit * 0.6 : 0);

/** 画面上の移動量（px）だけ、楽器が指について動くようにカメラを平行移動する */
function pan(dx, dy) {
  if (!camera) return;
  camera.updateMatrix();
  const perPx = 2 * orbit.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom / Math.max(1, stageEl.clientHeight);
  target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0), -dx * perPx)
    .addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1), dy * perPx)
    .clampLength(0, panLimit());
  settleTarget();
}

const FAR = 4;
/** 一番寄れる距離。ギターとベースはナットなどの細かい所まで寄れる */
const nearest = () => (instrument === 'kb' ? 0.55 : 0.2);
const zoomTo = (dist) => { orbit.dist = Math.max(nearest(), Math.min(FAR, dist)); };

/**
 * 見る点を、視線に沿って楽器の厚みの中央の面へ戻す。カメラは動かないので見た目は変わらない。
 * 斜めから見たまま移動すると見る点が楽器から離れ、次に傾けたときに楽器が画面の外へ飛ぶ
 */
function settleTarget() {
  if (instrument === 'kb') return; // 鍵盤は寝かせて置くので、この面には無い
  const ahead = new THREE.Vector3(-Math.sin(orbit.yaw) * Math.cos(orbit.pitch), -Math.sin(orbit.pitch), -Math.cos(orbit.yaw) * Math.cos(orbit.pitch));
  if (Math.abs(ahead.z) < 0.3) return; // 真横に近いと、面と交わる所が遠くなりすぎる
  const by = -target.z / ahead.z;
  if (Math.abs(by) < 1e-6) return;
  target.addScaledVector(ahead, by);
  zoomTo(orbit.dist + by);
}

function resetView() {
  steps?.skip();
  Object.assign(orbit, baseOrbit);
  target.copy(home);
  render();
}

function moved() {
  return Math.abs(orbit.yaw - baseOrbit.yaw) > 0.01
    || Math.abs(orbit.pitch - baseOrbit.pitch) > 0.01
    || Math.abs(orbit.dist - baseOrbit.dist) > 0.05
    || target.distanceTo(home) > 0.01;
}

/* ----- 組み立ての工程ごとの見る所 ----- */
/** 見る所（instrument_steps.js の viewOf）を、カメラの向き・距離・見る点に直す */
function aimOf(view) {
  if (view.target) return view; // here() で覚えた視点は、そのまま使う
  const { spot, y: own, dx = 0, dy = 0, w, h, yaw, pitch } = view;
  const mesh = currentObj.children[0];
  const at = own ?? mesh.userData.spots[spot];
  const y = spot || own !== undefined ? currentObj.position.y + mesh.position.y + (at?.y ?? at ?? mesh.userData.spots.head) + dy : 0;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return { yaw, pitch, dist: Math.max(h, w / camera.aspect) / 2 / half + 0.03, target: new THREE.Vector3(lefty[instrument] ? -dx : dx, y, 0) };
}
function setHome(view) {
  const { target: point, ...rest } = aimOf(view);
  Object.assign(baseOrbit, rest);
  home.copy(point);
}
/** 自分で回した・寄せた視点。動かしていなければ null */
const here = () => (moved() ? { yaw: orbit.yaw, pitch: orbit.pitch, dist: orbit.dist, target: target.clone() } : null);
let lookFrom = null;
/** 今の所から見る所へ寄せる。k = 割合。0 で始めの所を覚え、もう着いていれば 0 を返す */
function lookAt(view, k) {
  const aim = aimOf(view);
  if (k === 0 || !lookFrom) {
    lookFrom = { ...orbit, target: target.clone() };
    lookFrom.yaw = aim.yaw + Math.atan2(Math.sin(orbit.yaw - aim.yaw), Math.cos(orbit.yaw - aim.yaw)); // 近いほうへ回る
  }
  for (const key of ['yaw', 'pitch', 'dist']) orbit[key] = lookFrom[key] + (aim[key] - lookFrom[key]) * k;
  target.lerpVectors(lookFrom.target, aim.target, k);
  const far = Math.abs(aim.yaw - lookFrom.yaw) + Math.abs(aim.pitch - lookFrom.pitch) + Math.abs(aim.dist - lookFrom.dist) + aim.target.distanceTo(lookFrom.target);
  if (k === 1) lookFrom = null;
  return far > 0.02 ? 1 : 0;
}

function render() {
  if (!renderer) return;
  placeCamera();
  stageEl.classList.toggle('is-bench', Boolean(currentObj?.children.find((o) => o.name === 'making')?.userData.bench));
  renderer.render(mainScene, camera);
  resetBtn.hidden = !moved();
}

function resize() {
  if (!renderer) return;
  const w = Math.max(1, stageEl.clientWidth);
  const h = Math.max(1, stageEl.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (steps?.on && !moved()) steps.enter();
  render();
}

/** シェイプごとのノーマル仕様。返すのはその種類の項目だけ。model = ヘッドの違うモデル（headShapesFor の番号） */
function standardParts(kind, shape, model = 0) {
  const data = { [`${kind}Shape`]: shape };
  for (const [name, value] of Object.entries({ ...FaceParts.SHAPE_DEFAULTS[kind]?.[shape], ...headStandard(kind, model) })) data[kind + name] = value;
  const all = FaceParts.normalize(data);
  return Object.fromEntries(Object.keys(FaceParts.FIELDS)
    .filter((key) => key.startsWith(kind) && /[A-Z]/.test(key[kind.length]))
    .map((key) => [key, all[key]]));
}

/** 今のヘッドのモデル。標準は 0 */
const headModelOf = (pre) => (pre !== 'kb' && headShapeOf(parts, pre) ? fitOf(parts[`${pre}Fit`], 'HeadShape') : 0);
/** 今のシェイプとモデルのノーマル仕様 */
const standardNow = (pre = instrument) => standardParts(pre, parts[`${pre}Shape`], headModelOf(pre));

const isStandard = () => Object.entries(standardNow()).every(([key, value]) => parts[key] === value);

/** 今のシェイプのノーマル仕様での値。選択肢に薄い背景を付ける目印に使う。シェイプ自身には標準がない */
const standardOf = (key) => (key.endsWith('Shape') ? null : standardNow()[key]);
const standardClass = (name, on) => (on ? `${name} is-standard` : name);

/** 今の楽器にステッカーが貼ってあるか */
const hasStickers = () => instrument !== 'kb' && Boolean(stickers?.list(instrument).length);

/** 今のシェイプのノーマル仕様に戻し、貼ったステッカーもはがす */
function resetParts() {
  if (hasStickers()) stickers.load(instrument, []); // 登録済みのお気に入りの貼り方は変えない
  const standard = standardNow();
  for (const key of Object.keys(standard)) touched.delete(key);
  setParts(standard, false);
}

/* 見本の絵は描くのが重いので、先に画面を出してから少しずつ描く */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const thumbJobs = [];
let thumbTimer = 0;
let thumbHold = 0; // この時刻までは描かない。続けて選んでいる間に、見本が次のクリックを待たせないように
const THUMB_WAIT = 250;
/** 3D を回したり寄ったりしている間は描かない。見本は1枚で 0.5 秒かかることがあり、動きがその間止まる */
const holdThumbs = () => { thumbHold = Math.max(thumbHold, performance.now() + 1000); };

/*
 * シェイプと選択肢の見本は端末に残し、サーバーにも送ってほかの人が使う（lib/instrument_shot.php）。
 * 版は絵を描くファイルの中身から作る。変わったら名前ごと新しくして古い絵は捨てる（音だけの更新では変わらない）
 */
const THUMB_STORE = 'isim-thumbs-';
const thumbVersion = document.getElementById('isim').dataset.thumbs;
const thumbStore = (async () => {
  if (!window.caches) return null;
  const name = THUMB_STORE + thumbVersion;
  for (const old of await caches.keys()) if (old.startsWith(THUMB_STORE) && old !== name) caches.delete(old);
  return caches.open(name);
})().catch(() => null);
const thumbKey = (id) => `./isim-thumb?${encodeURIComponent(id)}`;
const storeThumb = async (id, url) => { try { await (await thumbStore)?.put(thumbKey(id), new Response(url)); } catch { /* 容量が足りなければ残さない */ } };

/** サーバーに残っている見本の名前。crypto.subtle が無い（https でない）ときは、サーバーを使わない */
const sharedNames = (async () => new Set(window.crypto?.subtle
  ? await (await fetch(`instrument_thumb?v=${thumbVersion}`)).json() : []))().catch(() => new Set());
const sharedName = async (id) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))).slice(0, 16),
  (n) => n.toString(16).padStart(2, '0')).join('');

/** 端末かサーバーに残してある見本。無ければ空 */
async function keptThumb(id) {
  try {
    const kept = await (await (await thumbStore)?.match(thumbKey(id)))?.text();
    if (kept) return kept;
    const names = await sharedNames;
    const name = names.size && await sharedName(id);
    if (!name || !names.has(name)) return '';
    const res = await fetch(`instrument_thumb?v=${thumbVersion}&k=${name}`);
    if (!res.ok || res.headers.get('Content-Type') !== 'image/png') return '';
    const blob = await res.blob();
    const url = await new Promise((done, fail) => Object.assign(new FileReader(), { onload() { done(this.result); }, onerror: fail }).readAsDataURL(blob));
    storeThumb(id, url);
    return url;
  } catch { return ''; }
}

// 描いた見本は1枚ずつ送る。失敗しても、次に開いた人が描く
let sending = Promise.resolve();
function shareThumb(id, url) {
  if (!window.crypto?.subtle || renderer?.getContext().isContextLost()) return; // 描けていない絵は送らない
  sending = sending.then(async () => {
    const names = await sharedNames;
    const name = await sharedName(id);
    if (names.has(name)) return;
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const body = new FormData();
    body.append('v', thumbVersion);
    body.append('key', name);
    body.append('image', new Blob([bytes], { type: 'image/png' }), 'thumb.png');
    const res = await fetch('api_instrument_thumb.php', { method: 'POST', headers: { 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content || '' }, body });
    if (res.ok) names.add(name);
  }).catch(() => {});
}
const keepThumb = (id, url) => { storeThumb(id, url); shareThumb(id, url); };

/** 見本の <img>。描いてあればすぐ出し、まだなら draw() で描く順番待ちにする。keep = 端末に残し、次に開いたときは描かない */
function thumbImg(id, draw, keep = false) {
  const img = el('img', { src: thumbsCache.get(id) || BLANK, alt: '' });
  if (renderer && !thumbsCache.has(id)) {
    thumbWaiting.set(img, { id, draw, img, keep });
    thumbSeen.observe(img);
  }
  return img;
}

// 画面に近づいた見本から描く
const thumbWaiting = new Map();
const thumbSeen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target: img } of entries) {
    if (!isIntersecting) continue;
    thumbSeen.unobserve(img);
    const job = thumbWaiting.get(img);
    thumbWaiting.delete(img);
    if (job.keep) keptThumb(job.id).then((url) => { if (url) { thumbsCache.set(job.id, url); img.src = url; } else thumbJobs.push(job); nextThumbs(30); });
    else thumbJobs.push(job);
  }
  nextThumbs(30);
}, { rootMargin: '200px' });

/** 画面に見えている見本があればすぐ、無ければ手の空いた時間に描く */
const inSight = ({ img }) => { const r = img.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
function nextThumbs(wait = 0) {
  if (!thumbJobs.length || thumbTimer) return;
  thumbTimer = thumbJobs.some(inSight) || !window.requestIdleCallback ? setTimeout(drawThumbs, wait) : requestIdleCallback(drawThumbs, { timeout: 3000 });
}

async function drawThumbs() {
  const start = performance.now();
  if (start < thumbHold || steps?.moving) { // 工房で部品が動いている間は、描くと動きが止まる
    thumbTimer = setTimeout(drawThumbs, Math.max(100, thumbHold - start));
    return;
  }
  let drew = false; // このまとまりで1枚でも描いたか
  while (thumbJobs.length && performance.now() - start < 30 && !steps?.moving) {
    const seen = thumbJobs.findIndex(inSight);
    if (drew && seen < 0) break; // 残りは見えていないので、手の空いた時間に回す
    const [{ id, draw, img, keep }] = thumbJobs.splice(Math.max(0, seen), 1);
    if (!img.isConnected) continue; // 欄を作り直したあとの、古い順番待ち
    if (!thumbsCache.has(id)) {
      let url = null;
      try { url = await draw(); } catch (e) { console.error(e); } // 1枚の失敗で、残りを止めない
      drew = true;
      if (url) { thumbsCache.set(id, url); if (keep) keepThumb(id, url); }
    }
    img.src = thumbsCache.get(id) || BLANK;
  }
  thumbTimer = 0;
  nextThumbs();
}

/** シェイプの見本。ノーマル仕様の姿を描く */
function shapeThumb(kind, shape) {
  const left = Boolean(lefty[kind]);
  return thumbImg(`${kind}:${shape}:${left}`, () => snapshot(kind, { ...FaceParts.normalize(standardParts(kind, shape)), lefty: left }, kind === 'kb' ? null : (left ? 1 : -1) * Math.PI / 4), true);
}

/** 木目の見本。今の色で塗った板に描く。黒や白では柄が見えないので木の色にする */
function grainThumb(key, val, depth = parts[`${key}Depth`]) {
  const own = new THREE.Color(FaceParts.INSTRUMENT_COLORS[parts[`${instrument}Color`]]);
  const { r, g, b } = own.clone().convertLinearToSRGB();
  const bright = 0.299 * r + 0.587 * g + 0.114 * b;
  const color = bright < 0.25 || bright > 0.75 ? new THREE.Color('#c98a4b') : own;
  return thumbImg(`grain:${val}:${depth}:${color.getHexString()}`, () => drawGrain(val, depth, color));
}

const drawGrain = (val, depth, color) => drawFinish(`body:${val}-${depth}-0`, color);

function drawFinish(finish, color) {
  const geometry = new THREE.PlaneGeometry(0.2, 0.2);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array(4).fill(color.toArray()).flat(), 3));
  geometry.addGroup(0, 6, 0);
  geometry.userData.finishes = [finish];
  const board = new THREE.Mesh(geometry);
  realLook.dress(board);
  const scene = new THREE.Scene().add(board);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 5);
  camera.position.z = 0.1 / Math.tan(THREE.MathUtils.degToRad(10));
  const url = shoot(scene, camera, 256, false); // 板は映り込みで柄が隠れないようにする
  geometry.dispose();
  return url;
}

/*
 * 選択肢の見本。ノーマル仕様に、見え方が変わる今の項目だけを足して、その選択肢を付けた姿を描く
 * （ほかの項目を変えても描き直さない）。focus = 寄る所 [spots の名前, 写す幅(m), ピックアップの位置 | 高さのずれ, 回す角度]
 */
const THUMB_KEYS = {
  Shape: ['Color', 'Head', 'Metal'],
  Age: ['Color', 'Grain', 'GrainDepth', 'GrainBody', 'Metallic', 'Guard', 'GuardColor', 'Metal', 'Hotei'],
  Inlay: ['Neck', 'InlayColor'],
  BodyFinish: ['Color', 'Grain', 'GrainDepth', 'GrainBody', 'Metallic', 'Age', 'Hotei'],
  NeckFinish: ['Neck', 'Wood', 'Color', 'NeckGrain'],
  Fret: ['Neck'],
  Guard: ['Color', 'GuardColor', 'Metal'],
  Hotei: ['Color', 'Grain', 'GrainDepth', 'GrainBody', 'Metallic', 'Metal'],
  Line: ['Color', 'Grain', 'GrainDepth', 'GrainBody', 'Metallic', 'Metal'],
  Arm: ['Color', 'Guard', 'GuardColor', 'Metal', 'Tail'],
  Bind: ['Color', 'Grain', 'GrainDepth', 'GrainBody', 'Hotei'],
  Peg: ['Metal', 'PegButton', 'PegColor'],
  PegButton: ['Metal', 'Peg', 'PegColor'],
  Knob: ['Color', 'Metal', 'KnobColor'],
  Pu: ['Color', 'Guard', 'GuardColor', 'Metal', 'PuColor', 'PuColorC', 'PuColorR', 'PuRing'],
};

function optionThumb(key, val, focus, looks = null) {
  const pre = instrument;
  if (['gtPuF', 'gtPuR'].includes(key) && !val) { // ピックガードを外して写すと、ジャガーはジャズマスターに、テレキャスターのカスタムとデラックスは普通の型になるので、標準を番号で指定する
    if (parts.gtShape === 3 && parts.gtGuard === 1) val = 8;
    if (parts.gtShape === 1 && (parts.gtGuard === 2 || (parts.gtGuard === 4 && key === 'gtPuF'))) val = 7;
  }
  const name = key.slice(2);
  const knobKindAt = (guard) => curvesOf({ ...parts, real: true, [`${pre}Guard`]: guard }, pre === 'ba')?.knobKind;
  const keys = looks || THUMB_KEYS[name.startsWith('Pu') ? 'Pu' : name];
  const own = keys?.includes('Metal') ? [...keys, 'Metals'] : keys; // 部品ごとの色も見本に出す
  const changes = Object.fromEntries(own.map((n) => [pre + n, parts[pre + n]]).filter(([, v]) => v !== undefined));
  if (name === 'Knob') changes[`${pre}KnobColor`] = knobColorAt(parts, pre, Math.max(0, knobSeat)); // 選んでいる所の色で写す
  if (name === 'PuColor' || name === 'PuRing') for (const n of ['PuF', 'PuC', 'PuR']) if (parts[pre + n] !== undefined) changes[pre + n] = parts[pre + n];
  // ピックガードは、選ぶ欄のほかでは外して写す（白い部品が紛れない）。Off は穴まで作るので、板に付く部品があるように外さない
  if (name === 'Off') delete changes[`${pre}Guard`];
  else if (key === `${pre}Knob` && !val && knobKindAt(parts[`${pre}Guard`]) !== knobKindAt(0)) changes[`${pre}Guard`] = parts[`${pre}Guard`]; // 標準のノブがピックガードで替わる形
  else if (name !== 'Guard') changes[`${pre}Guard`] = 0;
  else changes[`${pre}GuardColor`] = FaceParts.settleGuard({ ...parts, [key]: val }, parts, { [key]: val }, touched)[`${pre}GuardColor`];
  if (name === 'Bind') changes[`${pre}BindBody`] = 1;
  const p = FaceParts.normalize({ ...standardNow(pre), ...changes, [key]: val });
  const idOf = (q) => `option:${focus}:${JSON.stringify(Object.entries(q).filter(([k]) => k.startsWith(pre)))}`;
  // 金具の色を一度変えた後は、1回の組み立てでほかの色もまとめて撮り、しまっておく（オイルスリックは材質が違うので別）。
  // 開いただけのときは撮らない（1枚あたりが遅くなる）
  const metals = metalPicked && own.includes('Metal') && p[`${pre}Metal`] < SLOT_METALS
    ? Array.from({ length: SLOT_METALS }, (_, i) => ({ metal: i, id: idOf({ ...p, [`${pre}Metal`]: i }) })) : null;
  return thumbImg(idOf(p), () => closeup(pre, p, focus, metals), true);
}

/** 楽器の一部を写す。turn = 正面から横へ回す角度（0 は正面、π で真裏） */
async function closeup(kind, p, [spot, width, at = 0, turn = 0], metals = null) {
  if (!renderer) return null;
  // frontOnly = 胴の裏を粗くする。farBody = 胴を丸ごと粗くする。ペグは裏から写すが、ナットと同じく写るのはヘッドだけ
  // 細かさは写す所で変える（ブリッジの部品は 3 でないと描かれない。全身と指板は粗くてよく、速い）
  const make = (more) => buildInstrument(kind, { ...p, real: true, screws: true, frontOnly: Math.abs(turn) < Math.PI / 2 || spot === 'peg', farBody: spot === 'nut' || spot === 'peg', ...more }, { bridge: 3, knob: 3, peg: 3, pin: 3, nut: 3, plate: 3, pickups: 2, edge: 2, head: 2 }[spot] || 1);
  let obj = make(metals ? { metalSlots: SLOT_METALS } : null);
  if (metals && slotsBroken()) { // 色で形や質感が変わる部品があるときは、今の色だけを作り直す
    Items.disposeItem(obj);
    obj = make();
    metals = null;
  }
  realLook.dress(obj);
  if (p[`${kind}Off`]) takeOff(obj, kind, p);
  const mesh = obj.children[0];
  const { spots } = mesh.userData;
  const point = spot === 'pickups' ? { y: spots.pickups[at] } : typeof spots[spot] === 'number' ? { y: spots[spot] + at } : spots[spot]; // 高さだけの所と、横の位置もある所
  const center = obj.position.clone().add(mesh.position).add(new THREE.Vector3(point.x || 0, point.y, 0));
  const half = width / 2;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.05, 5);
  const cap = spot === 'knob' && mesh.userData.knobs.find((k) => Math.hypot(k.x - (point.x || 0), k.y - point.y) < 0.001);
  const deep = cap ? center.z + cap.z - 0.007 : turn ? 0.025 : 0; // 回して写すときは、ネックかノブの奥行きを中心にする
  camera.position.set(center.x + Math.sin(turn), center.y, deep + Math.cos(turn));
  camera.lookAt(center.x, center.y, deep);
  const scene = new THREE.Scene().add(obj);
  await warm(scene, camera);
  let url = null;
  if (metals) {
    const painted = [];
    obj.traverse((o) => { if (o.geometry?.userData.colorSlots) painted.push(o.geometry); });
    for (const { metal, id } of metals) {
      if (metal !== p[`${kind}Metal`] && thumbsCache.has(id)) continue;
      for (const g of painted) {
        g.attributes.color.array.set(g.userData.colorSlots[metal]);
        g.attributes.color.needsUpdate = true;
      }
      const shot = shoot(scene, camera, 192);
      if (metal === p[`${kind}Metal`]) url = shot;
      else if (!thumbsCache.has(id)) { thumbsCache.set(id, shot); keepThumb(id, shot); }
    }
  } else url = shoot(scene, camera, 192);
  Items.disposeItem(obj);
  return url;
}

/** 本体と同じ canvas に小さく描いて画像にする。呼んだあとは render() で本体を戻す。tilt を渡すと、傾けて枠いっぱいに写す */
function snapshot(kind, p, tilt = null) {
  if (!renderer) return null;
  const tmpScene = new THREE.Scene();
  const obj = buildInstrument(kind, { ...p, real: true, screws: true }, 1);
  realLook.dress(obj);
  const tmpCam = new THREE.PerspectiveCamera(34, 1, 0.05, 20);
  if (tilt === null) {
    tmpScene.add(obj);
    const d = Math.max(0.8, obj.userData.fit * 2.2);
    tmpCam.position.set(d * 0.12, d * (kind === 'kb' ? 0.5 : 0.06), d);
    tmpCam.lookAt(0, 0, 0);
  } else {
    const turned = new THREE.Group().add(obj);
    turned.rotation.z = tilt;
    tmpScene.add(turned);
    const box = new THREE.Box3().setFromObject(turned, true);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const d = Math.max(size.x, size.y) * 0.54 / Math.tan(THREE.MathUtils.degToRad(tmpCam.fov / 2)) + size.z / 2;
    tmpCam.position.set(center.x, center.y, center.z + d);
    tmpCam.lookAt(center);
  }

  const url = shoot(tmpScene, tmpCam, tilt === null ? 128 : 256);
  Items.disposeItem(obj);
  return url;
}

/** 見本を写す scene に、本体と同じ照明を付ける */
function lit(scene, gloss) {
  realLook.set(scene, { gloss, light: true });
  if (scene.userData.lit) return;
  scene.userData.lit = true;
  scene.add(...realLook.lights.map((light) => light.clone()));
  scene.environment = realLook.environment;
}

/** 写す前にシェーダーを裏で用意する。初めての材質は Windows だと1つに 0.5 秒かかり、描くときに用意すると画面が固まる */
function warm(scene, camera) {
  lit(scene, true);
  const ready = renderer.compileAsync(scene, camera);
  realLook.set(mainScene, looks); // 材質は本体と共通なので戻す
  return ready;
}

let redraw = 0;
/** 本体と同じ canvas に size 四方で描いた画像。照明は本体と同じで、ステッカーは写さない */
function shoot(scene, camera, size, gloss = true) {
  const { front, back, sideCount } = stickers.uniforms;
  const placed = [front.value, back.value, sideCount.value];
  front.value = back.value = noSticker;
  sideCount.value = 0;
  lit(scene, gloss);
  const prev = new THREE.Vector2();
  renderer.getSize(prev);
  const prevPR = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.setPixelRatio(prevPR);
  renderer.setSize(prev.x, prev.y, false);
  [front.value, back.value, sideCount.value] = placed;
  realLook.set(mainScene, looks); // 材質は本体と共通なので戻す
  redraw ||= requestAnimationFrame(() => { redraw = 0; render(); }); // canvas を借りたので、次に画面へ出る前に本体を描き直す
  return url;
}

/* ----- 状態変更 ----- */
/** 同じモデルの4弦と5弦の切り替えか。別のシェイプにするのと違い、色や部品は標準に戻さない */
const onlyStrings = (pre, changes) => Boolean(stringPairOf(pre, parts[`${pre}Shape`])?.includes(changes[`${pre}Shape`]));

function setParts(changes, user = true) {
  if (user && changes[`${instrument}Metal`] !== undefined && changes[`${instrument}Shape`] === undefined) metalPicked = true;
  if (steps?.on && user && changes[`${instrument}Shape`] !== undefined && !onlyStrings(instrument, changes)) {
    changes = steps.shapeParts(changes[`${instrument}Shape`]);
    user = false;
  }
  const next = { ...parts, ...changes };
  for (const pre of ['gt', 'ba']) {
    if (!user || changes[`${pre}Shape`] === undefined || onlyStrings(pre, changes)) continue;
    for (const [name, value] of Object.entries(FaceParts.SHAPE_DEFAULTS[pre][changes[`${pre}Shape`]])) {
      if (!touched.has(pre + name)) next[pre + name] = value;
    }
    next[`${pre}Fit`] = withFit(next[`${pre}Fit`], 'HeadShape', 0); // ヘッドは形ごとの物なので引き継がない
  }
  for (const pre of ['gt', 'ba']) for (const name of ['Knob', 'KnobColor', 'Tip']) if (changes[pre + name] !== undefined && changes[`${pre}${name}s`] === undefined) next[`${pre}${name}s`] = 0; // 全部を選び直したら、場所ごとの違いは消す
  FaceParts.settleGuard(next, parts, changes, touched);
  // 5弦に無い型（’51）から移るとピックガードが標準の型になる。色も標準のままだったなら、その型の色にする
  if (onlyStrings('ba', changes) && next.baGuard !== parts.baGuard && parts.baGuardColor === FaceParts.guardColorOf('ba', parts.baShape, parts.baGuard)) {
    next.baGuardColor = FaceParts.guardColorOf('ba', next.baShape, next.baGuard);
  }
  if (user) for (const k of Object.keys(changes)) touched[FaceParts.carries(k, changes[k]) ? 'add' : 'delete'](k);
  if (instrument !== 'kb') next[`${instrument}Off`] = settleOff(next, changes);
  const done = FaceParts.normalize(next);
  thumbHold = performance.now() + THUMB_WAIT;
  const change = () => { parts = done; rebuildMesh(); };
  if (steps?.on) steps.animate(Object.keys(done).filter((key) => key.startsWith(instrument) && done[key] !== parts[key]), change, (names) => paintColor(done, names), done);
  else change();
  renderPanel();
}

/** 付けない部品。部品を選んだら付ける。組み立てでは、元からあるピックガードを外したら、下の穴を見せる */
const OFF_BY = { Peg: ['Peg', 'PegButton', 'PegColor'], Bridge: ['Arm', 'Tail'] };
function settleOff(next, changes) {
  const pre = instrument;
  let off = next[`${pre}Off`];
  if (changes[`${pre}Off`] === undefined) for (const [name, keys] of Object.entries(OFF_BY)) if (keys.some((key) => changes[pre + key] !== undefined && changes[pre + key] !== parts[pre + key])) off = withOff(off, name, false);
  if (next[`${pre}Guard`]) return withOff(off, 'Guard', false);
  return steps?.on ? withOff(off, 'Guard', Boolean(standardParts(pre, next[`${pre}Shape`])[`${pre}Guard`])) : off;
}

/** 組み立てで吹き付ける霧の色 */
function paintColor(p, names) {
  const pre = instrument;
  const color = names.includes('Color') || !names.some((n) => n === 'Wood' || n === 'Head') ? FaceParts.INSTRUMENT_COLORS[p[`${pre}Color`]] : Items.neckColor({ ...p, real: true }, pre === 'ba');
  return new THREE.Color(color).getStyle();
}

function randomize() {
  const pick = (key) => {
    const [min, max] = FaceParts.FIELDS[key];
    const pool = [];
    for (let v = min; v <= max; v++) if (!isHidden(key, v)) pool.push(v);
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const pre = instrument;
  if (pre === 'kb') {
    setParts({ kbShape: pick('kbShape'), kbColor: pick('kbColor'), kbPanel: pick('kbPanel'), kbStand: pick('kbStand') });
    return;
  }
  const shape = pick(`${pre}Shape`);
  const guards = FaceParts.guardsOf(pre, shape);
  const changes = {
    [`${pre}Shape`]: shape,
    [`${pre}Color`]: pick(`${pre}Color`),
    [`${pre}Guard`]: guards[Math.floor(Math.random() * guards.length)] ?? 0,
    [`${pre}GuardColor`]: pick(`${pre}GuardColor`),
    [`${pre}Neck`]: pick(`${pre}Neck`),
    [`${pre}Head`]: pick(`${pre}Head`),
    [`${pre}Wood`]: Math.random() < 0.3 ? pick(`${pre}Wood`) : 0,
    [`${pre}Bind`]: pick(`${pre}Bind`),
    [`${pre}BindBody`]: pick(`${pre}BindBody`),
    [`${pre}BindHead`]: pick(`${pre}BindHead`),
    [`${pre}Inlay`]: pick(`${pre}Inlay`),
    [`${pre}InlayColor`]: pick(`${pre}InlayColor`),
    [`${pre}Metal`]: pick(`${pre}Metal`),
    [`${pre}Metals`]: 0,
    ...(pre === 'gt' ? { gtTail: Math.random() < 0.2 ? pick('gtTail') : 0 } : {}),
    [`${pre}Grain`]: Math.random() < 0.5 ? pick(`${pre}Grain`) : 0,
    [`${pre}GrainDepth`]: pick(`${pre}GrainDepth`),
    [`${pre}GrainBody`]: 1,
    [`${pre}Hotei`]: 0, // 木目が 12 を引くと布袋柄になる（normalize）
    [`${pre}GrainHead`]: pick(`${pre}GrainHead`),
    [`${pre}Metallic`]: Math.random() < 0.25 ? (Math.random() < 0.5 ? METALLIC_LIGHT : METALLIC_DEEP) : 0,
    [`${pre}Age`]: Math.random() < 0.25 ? pick(`${pre}Age`) : 0,
    [`${pre}BodyFinish`]: Math.random() < 0.25 ? pick(`${pre}BodyFinish`) : 0,
    [`${pre}NeckFinish`]: Math.random() < 0.25 ? pick(`${pre}NeckFinish`) : 0,
    [`${pre}Line`]: pick(`${pre}Line`),
    ...Object.fromEntries(['Peg', 'PegButton', 'PegColor', 'Knob', 'KnobColor', 'Tip'].map((name) => { // 「なし」はおまかせでは選ばない
      const value = Math.random() < 0.25 ? pick(pre + name) : 0;
      if (name === 'Knob' && DIE_KNOBS.includes(value) && Math.random() < 0.8) return [pre + name, 0]; // サイコロばかりにしない
      return [pre + name, value === { Knob: FaceParts.KNOB_NONE, Tip: FaceParts.TIP_NONE }[name] ? 0 : value];
    })),
    [`${pre}Fit`]: FITS.reduce((v, name) => (Math.random() < 0.25 ? withFit(v, name, fitOf(pick(`${pre}Fit`), name)) : v), 0),
    [`${pre}FHole`]: pick(`${pre}FHole`),
  };
  if (pre === 'gt') {
    const bridges = FaceParts.BRIDGES[changes.gtShape].filter((i) => i || !armOnly(changes.gtShape));
    changes.gtArm = bridges[Math.floor(Math.random() * bridges.length)];
    for (const key of ['gtPuF', 'gtPuC', 'gtPuR']) changes[key] = Math.random() < 0.3 ? pick(key) : 0;
    changes.gtLid = pick('gtLid');
    changes.gtPuColor = pick('gtPuColor');
    changes.gtPuRing = Math.random() < 0.3 ? pick('gtPuRing') : 0;
  } else {
    for (const key of ['baPuF', 'baPuR']) changes[key] = Math.random() < 0.3 ? pick(key) : 0;
    changes.baPuColor = pick('baPuColor');
    for (const key of ['baRest', 'baFence', 'baWrap']) changes[key] = Math.random() < 0.15 ? 1 : 0;
  }
  setParts(changes);
}

/* ----- お気に入り ----- */
let favorites = favBtn ? JSON.parse(root.dataset.favorites) : [];
let favBusy = false;

/** 標準のときは保存しない項目と、その値（lib/instrument_favorite.php と同じ） */
const optionalDefaults = (kind) => Object.fromEntries(['Hotei', 'NeckGrain', 'BoardGrain', 'NeckFinish', 'BodyFinish', 'Fret', 'PuColorC', 'PuColorR', 'Lid', 'Peg', 'PegButton', 'PegColor', 'Knob', 'Knobs', 'KnobColor', 'KnobColors', 'Tip', 'Tips', 'ScrewColor', 'Fit', 'Off', 'Tone', 'Metals']
  .filter((name) => FaceParts.FIELDS[kind + name]).map((name) => [kind + name, FaceParts.FIELDS[kind + name][2]]));

/** 今の楽器の組み合わせ（保存する形） */
function currentCombo() {
  const combo = Object.fromEntries(Object.keys(FaceParts.FIELDS).filter((k) => k.startsWith(instrument)).map((k) => [k, parts[k]]));
  for (const [key, value] of Object.entries(optionalDefaults(instrument))) if (combo[key] === value) delete combo[key];
  if (lefty[instrument]) combo.lefty = 1; // 右利きでは付けない（前に保存した分と同じ形のまま）
  return combo;
}

const sameCombo = (fav, combo) => fav.kind === instrument && Boolean(fav.parts.lefty) === Boolean(combo.lefty)
  && Object.keys(combo).every((k) => fav.parts[k] === combo[k])
  && Object.entries(optionalDefaults(instrument)).every(([k, v]) => (fav.parts[k] ?? v) === (combo[k] ?? v));

const favKey = (fav) => JSON.stringify([fav.kind, fav.parts]);

function favThumb(fav) {
  const id = favKey(fav);
  if (!favThumbs.has(id)) {
    const url = snapshot(fav.kind, { ...FaceParts.normalize(fav.parts), lefty: Boolean(fav.parts.lefty) });
    if (!url) return null;
    favThumbs.set(id, url);
  }
  return favThumbs.get(id);
}

/** 一覧を作り直す（登録・解除のあと） */
function renderFavorites() {
  if (!favBtn) return;
  const cached = favThumbs.size;
  const nodes = favorites.map((fav, i) => {
    const label = INSTRUMENTS.find(([id]) => id === fav.kind)?.[1] || fav.kind;
    const url = favThumb(fav);
    const name = `お気に入り ${i + 1}: ${fav.memo || label}`;
    return el('div', { class: 'isim-fav-item', 'data-key': favKey(fav) },
      el('button', { type: 'button', class: 'isim-thumb', 'aria-label': name, title: label, on: { click: () => applyFavorite(fav) } },
        url ? el('img', { src: url, alt: '' }) : el('span', { text: label }),
        fav.memo ? el('span', { class: 'isim-fav-item__memo', text: fav.memo }) : null),
      el('button', { type: 'button', class: 'icon-btn icon-btn--sm isim-fav-item__edit', 'aria-label': `${name}を編集`, title: '編集', on: { click: () => openFavorite(fav) } },
        el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: 'edit' })));
  });
  const first = !favsEl.children.length;
  motion.flip({
    items: () => [...favsEl.children],
    key: (node) => node.dataset.key,
    axis: 'x',
    enter: first ? false : (node) => motion.slide([node], { y: 8 }),
    change: () => { favsEl.replaceChildren(...nodes); favsEl.hidden = !nodes.length; },
  });
  if (favThumbs.size > cached) render();
  markFavorite();
}

/** 完成の欄の「マイギャラリーに保存」。保存先はお気に入り（非公開）で、保存したあとは押しても消さない */
function galleryButton() {
  const saved = favorites.some((fav) => sameCombo(fav, currentCombo()));
  return el('button', { type: 'button', class: 'btn btn--primary', 'data-gallery': '', disabled: saved ? '' : null, on: { click: toggleFavorite } },
    el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: saved ? 'check' : 'collections' }), saved ? '保存済み' : 'マイギャラリーに保存');
}

/** 今の組み合わせが登録済みかを、❤ と一覧に反映する */
function markFavorite() {
  if (!favBtn) return;
  const combo = currentCombo();
  let on = false;
  [...favsEl.children].forEach((node, i) => {
    const same = sameCombo(favorites[i], combo);
    on ||= same;
    node.firstElementChild.setAttribute('aria-pressed', String(same));
  });
  favBtn.setAttribute('aria-pressed', String(on));
  root.querySelector('[data-gallery]')?.replaceWith(galleryButton());
  renderEditing();
}

/* ----- ギャラリーから開いた楽器の保存 ----- */
const editingEl = root.querySelector('[data-editing]');
const EDIT_KEY = 'isim-edit'; // このタブで再読み込みしても続ける
/** 編集中: { kind, parts }（parts があればお気に入りを上書きできる。null はほかの人の楽器のコピー） */
let editTarget = null;

function setEditing(next) {
  editTarget = next;
  try {
    if (next) sessionStorage.setItem(EDIT_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(EDIT_KEY);
  } catch { /* 覚えられない環境では再読み込みで終わる */ }
  renderEditing();
}

/** 上書きする先。削除していれば無い */
const editingFavorite = () => (editTarget?.parts ? favorites.find((f) => f.kind === editTarget.kind && JSON.stringify(f.parts) === JSON.stringify(editTarget.parts)) : undefined);

function renderEditing() {
  if (!editingEl || !favBtn) return;
  editingEl.hidden = !editTarget || editTarget.kind !== instrument;
  if (editingEl.hidden) return;
  const mine = editingFavorite();
  const combo = currentCombo();
  editingEl.querySelector('[data-editing-name]').textContent = mine?.memo || SHAPE_NAMES[instrument][parts[`${instrument}Shape`]];
  const overwrite = editingEl.querySelector('[data-editing-overwrite]');
  overwrite.hidden = !mine;
  overwrite.disabled = favorites.some((f) => sameCombo(f, combo));
  editingEl.querySelector('[data-editing-add-label]').textContent = mine ? '別の楽器として保存' : 'マイギャラリーに保存';
  editingEl.querySelector('[data-editing-add]').disabled = favorites.some((f) => sameCombo(f, combo));
}

if (editingEl) {
  editingEl.querySelector('[data-editing-overwrite]').addEventListener('click', async () => {
    const combo = currentCombo();
    if (await overwriteFavorite(editingFavorite())) {
      const saved = favorites.find((f) => sameCombo(f, combo));
      if (saved) setEditing({ kind: saved.kind, parts: saved.parts });
    }
  });
  editingEl.querySelector('[data-editing-add]').addEventListener('click', async () => {
    if (favBusy) return;
    favBusy = true;
    try {
      const combo = currentCombo();
      if (await setFavorite(instrument, combo, true, instrument === 'kb' ? undefined : stickers?.list(instrument))) {
        const saved = favorites.find((f) => sameCombo(f, combo));
        if (saved) setEditing({ kind: saved.kind, parts: saved.parts });
      }
    } finally {
      favBusy = false;
    }
  });
  editingEl.querySelector('[data-editing-end]').addEventListener('click', () => setEditing(null));
}

function applyFavorite(fav) {
  steps?.toggle(false); // 登録した楽器は普段の編集で開く
  instrument = fav.kind;
  // 保存の無い登録（stickers が無い）は、今貼ってあるものを残す
  if (instrument !== 'kb' && fav.stickers) stickers?.load(instrument, fav.stickers);
  if (instrument !== 'kb') lefty[instrument] = Boolean(fav.parts.lefty);
  parts = FaceParts.normalize({ ...parts, ...optionalDefaults(fav.kind), ...fav.parts });
  renderTabs();
  rebuildMesh();
  renderPanel();
}

/* ----- 初回の吹き出し（端末ごとに1回だけ） ----- */
const hints = new Map(); // key → 出ている吹き出し

function closeHint(key) {
  hints.get(key)?.remove();
  hints.delete(key);
}

/** $place は吹き出しを DOM に入れる関数。出したら吹き出しを返し、出さなかったら null */
function showHint(key, text, place) {
  try {
    if (localStorage.getItem(key)) return null;
    localStorage.setItem(key, '1');
  } catch { return null; /* 覚えられない環境では出さない */ }
  const node = el('div', { class: `push-hint isim-hint isim-hint--${key.split('-')[1]}`, role: 'status' },
    el('span', { text }),
    el('button', { type: 'button', class: 'push-hint__close', 'aria-label': '閉じる', on: { click: () => closeHint(key) } },
      el('span', { class: 'icon', 'aria-hidden': 'true', text: 'close' })));
  hints.set(key, node);
  place(node);
  return node;
}

/** 初めて開いたときの案内。操作 → お気に入りの順に、1つずつ出す */
function showStartHints() {
  const favHint = () => { if (favBtn && !WORKSHOP) showHint('isim-fav-hint', '作った楽器を保存できます！', (node) => stageEl.append(node)); };
  const touchDevice = matchMedia('(pointer: coarse)').matches;
  const text = touchDevice ? '1本指で回転\n2本指で移動\nピンチで拡大・縮小' : 'ドラッグで回転\n右ドラッグで移動\nホイールで拡大・縮小';
  const ops = showHint('isim-ops-hint', text, (node) => stageEl.append(node));
  if (ops) ops.querySelector('button').addEventListener('click', favHint);
  else favHint();
}

/** 公開するか聞く。公開する → true、公開しない → false、閉じた・Esc → null */
function askExhibit() {
  const sheet = document.getElementById('isim-ask-sheet');
  return new Promise((resolve) => {
    let answer = null;
    const picks = sheet.querySelectorAll('[data-ask]');
    const onPick = (e) => { answer = e.currentTarget.dataset.ask === '1'; sheet.close(); };
    picks.forEach((b) => b.addEventListener('click', onPick));
    sheet.addEventListener('close', () => {
      picks.forEach((b) => b.removeEventListener('click', onPick));
      resolve(answer);
    }, { once: true });
    sheet.showModal();
  });
}

async function toggleFavorite() {
  if (favBusy) return;
  favBusy = true;
  closeHint('isim-fav-hint');
  const combo = currentCombo();
  const saved = favorites.find((fav) => sameCombo(fav, combo));
  try {
    // メモは消すと戻せないので、書いてあるときだけ確かめる
    if (saved?.memo && !confirm('お気に入りを削除しますか？メモも消えます。')) return;
    // 公開できるサーバーで新しく登録するときだけ、公開するか聞く（工房は聞かず公開）
    let exhibit;
    if (!saved && !WORKSHOP && favorites[0]?.exhibit !== undefined) {
      exhibit = await askExhibit();
      if (exhibit === null) return;
    }
    const done = await setFavorite(instrument, saved?.parts ?? combo, !saved, instrument === 'kb' ? undefined : stickers?.list(instrument), exhibit);
    // 公開できるサーバー（項目に exhibit がある）で初めて登録したら、編集ボタンを案内する
    if (done && !saved && !WORKSHOP && favorites[0]?.exhibit !== undefined) { // 工房には指す先の一覧が無い
      showHint('isim-edit-hint', '公開・非公開の設定ができます', (node) => {
        favsEl.before(node);
        favsEl.scrollLeft = 0; // 登録したものは先頭
        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }
  } finally {
    favBusy = false;
  }
}

async function setFavorite(kind, combo, on, placed, exhibit) {
  try {
    ({ favorites } = await apiPost('api_instrument_favorite.php', { kind, parts: combo, on, stickers: placed, exhibit },`${WORKSHOP ? 'ギャラリーに' : 'お気に入りを'}保存できませんでした`));
    renderFavorites();
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

let stickerQueue = Promise.resolve(); // 貼った順に送る

/** 登録済みの楽器のステッカーを変えたら、登録の分も書き換える（ギャラリーに出る） */
function saveFavoriteStickers(kind) {
  if (!favBtn || kind !== instrument) return;
  const fav = favorites.find((f) => sameCombo(f, currentCombo()));
  if (!fav || fav.stickers === undefined) return; // 未登録・保存できないサーバー
  const placed = stickers.list(kind);
  if (JSON.stringify(placed) === JSON.stringify(fav.stickers)) return;
  fav.stickers = placed;
  const body = { kind, parts: fav.parts, stickers: placed };
  stickerQueue = stickerQueue.then(() => apiPost('api_instrument_favorite.php', body, 'ステッカーを保存できませんでした'))
    .catch((e) => { fav.stickers = null; alert(e.message); });
}

/** 登録の中身を、今の画面の楽器で置き換える（メモ・公開は残す）。元に戻せないので確認する */
async function overwriteFavorite(fav) {
  if (favBusy || !fav) return false;
  if (!confirm('今の楽器で上書きしますか？元には戻せません。')) return false;
  favBusy = true;
  try {
    await window.autoform?.flush(memoForm, { force: true });
    const placed = instrument === 'kb' ? undefined : stickers?.list(instrument);
    ({ favorites } = await apiPost('api_instrument_favorite.php', { kind: fav.kind, parts: fav.parts, to: currentCombo(), stickers: placed }, '上書きできませんでした'));
    renderFavorites();
    favSheet.close();
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  } finally {
    favBusy = false;
  }
}

/** メモ・呼び出し・削除のシートを開く */
async function openFavorite(fav) {
  await window.autoform?.flush(memoForm, { force: true }); // 前の保存が終わる前に欄を入れ替えない
  closeHint('isim-edit-hint');
  editing = fav;
  memoForm.elements.kind.value = fav.kind;
  memoForm.elements.parts.value = JSON.stringify(fav.parts);
  memoForm.elements.memo.value = fav.memo;
  const maker = memoForm.querySelector('[type="checkbox"][name="show_maker"]');
  if (maker) maker.checked = fav.showMaker !== false;
  if (memoForm.elements.owner) window.fillSuggestId(memoForm.querySelector('[data-suggest-id]'), fav.holder, fav.ownerName);
  const exhibit = memoForm.querySelector('[type="checkbox"][name="exhibit"]');
  if (exhibit) exhibit.checked = Boolean(fav.exhibit);
  window.autoform?.resync(memoForm);
  openSheet(favSheet);
}

if (memoForm) {
  // 送った内容を一覧にも反映する（送っている間に次を開くことがあるので、送った値を控える）
  let sent = null;
  memoForm.autoformHooks = {
    begin: () => { sent = { fav: editing, memo: memoForm.elements.memo.value.trim(), exhibit: Boolean(memoForm.querySelector('[type="checkbox"][name="exhibit"]')?.checked), showMaker: memoForm.querySelector('[type="checkbox"][name="show_maker"]')?.checked, ...window.suggestOwner(memoForm) }; },
    after: () => {
      sent.fav.memo = sent.memo;
      sent.fav.exhibit = sent.exhibit;
      if (sent.holder !== undefined) Object.assign(sent.fav, { holder: sent.holder, ownerName: sent.ownerName, showMaker: sent.showMaker });
      renderFavorites();
      return false;
    },
  };
  favSheet.querySelector('[data-fav-load]').addEventListener('click', () => {
    favSheet.close();
    applyFavorite(editing);
    (narrow.matches ? slotEl : stageEl).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  favSheet.querySelector('[data-fav-overwrite]').addEventListener('click', () => overwriteFavorite(editing));
  favSheet.querySelector('[data-fav-delete]').addEventListener('click', async () => {
    if (!confirm('このお気に入りを削除しますか？')) return;
    await window.autoform?.flush(memoForm, { force: true });
    if (await setFavorite(editing.kind, editing.parts, false)) favSheet.close();
  });
}

function savePng() {
  if (!renderer) return;
  const shoot = () => {
    render();
    const a = document.createElement('a');
    a.download = `instrument_${instrument}.png`;
    a.href = renderer.domElement.toDataURL('image/png');
    a.click();
  };
  if (stickers) stickers.plain(shoot);
  else shoot();
}

/* ----- ステッカー ----- */
const canStick = () => instrument !== 'kb';
const raycaster = new THREE.Raycaster();
/** 光線が当たる胴の点 { x, y, back }（楽器の中の位置）。外れたら null */
function touch() {
  const [hit] = raycaster.intersectObject(currentObj, true);
  if (!hit) return null;
  const { x, y, z } = hit.object.worldToLocal(hit.point.clone());
  // 胴の横を指したら、側面の点。向き angle は面の外向き
  if (hit.object === currentObj.children[0] && hit.face) {
    const out = hit.face.normal.clone();
    if (out.dot(hit.object.worldToLocal(raycaster.ray.origin.clone()).sub(new THREE.Vector3(x, y, z))) < 0) out.negate();
    if (Math.abs(out.z) <= 0.35) return { x, y, z, back: false, side: true, angle: Math.atan2(out.y, out.x) * 180 / Math.PI, rim: hit.object.userData.back };
    return { x, y, back: out.z < 0, side: false }; // 丸めた縁は、面の向きで表と裏を決める（絵の映し方と同じ）
  }
  return { x, y, back: z < 0, side: false };
}
function touchAt(e) {
  const box = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
  return touch();
}
/** 見えている側の、胴のある所に貼る */
function stick(image) {
  const back = Math.cos(orbit.yaw) < 0;
  const mesh = currentObj.children[0];
  mesh.updateWorldMatrix(true, false);
  // 横から見ているときは、側面に貼る
  if (Math.abs(Math.cos(orbit.yaw)) < 0.35) {
    const from = Math.sign(Math.sin(orbit.yaw)) * Math.sign(mesh.getWorldScale(new THREE.Vector3()).x);
    for (const y of [-0.13, -0.09, -0.17, -0.05, 0]) {
      raycaster.set(mesh.localToWorld(new THREE.Vector3(from, y, -0.012)), mesh.localToWorld(new THREE.Vector3(0, y, -0.012)).sub(mesh.localToWorld(new THREE.Vector3(from, y, -0.012))).normalize());
      const at = touch();
      if (!at?.side) continue;
      stickers.add(image, at);
      renderPanel();
      return;
    }
  }
  const spots = [[-0.08, -0.13], [-0.1, -0.09], [0, -0.17], [0, -0.1], [0, 0]];
  const [x, y] = spots.find(([sx, sy]) => {
    const from = mesh.localToWorld(new THREE.Vector3(sx, sy, back ? -1 : 1));
    raycaster.set(from, mesh.localToWorld(new THREE.Vector3(sx, sy, 0)).sub(from).normalize());
    const at = touch();
    return at && !at.side && at.back === back;
  }) || spots.at(-1);
  stickers.add(image, { x, y, back, side: false });
  renderPanel();
}

async function uploadSticker(input) {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  try {
    stick(await stickers.upload(file));
  } catch (e) {
    alert(e.message);
  }
}

const STICKER_MAX = Number(root.dataset.stickerMax || 0); // 1人が追加できる数。0 = 追加できないサーバー
const STICKER_TIP = STICKER_MAX ? '追加した画像は部員全員が使えます' : '貼った位置はこの端末に保存します';
const SNAP = { every: 45, within: 5 }; // 角度は45度ごとに、近づいたときだけ吸い付く
const snapTurn = (v) => { const near = Math.round(v / SNAP.every) * SNAP.every; return Math.abs(v - near) <= SNAP.within ? near : v; };
/** 選んでいるステッカーの、大きさと角度のつまみ。shown = 値も書く。欄と浮かせた方の両方にあるので、片方を動かしたらもう片方も合わせる */
function stickerSlides(shown = false) {
  return [['大きさ', 'size', SIZE.min, SIZE.max, 0.002, (v) => `${(v * 100).toFixed(1)}cm`], ['角度', 'turn', -180, 180, 1, (v) => `${Math.round(v)}°`]].map(([label, key, min, max, step, text]) => {
    const set = (input, done) => {
      const value = key === 'turn' ? snapTurn(Number(input.value)) : Number(input.value);
      stickers.change({ [key]: value }, done);
      for (const other of root.querySelectorAll(`input[data-sticker="${key}"]`)) {
        other.value = value;
        const out = other.parentElement.querySelector('output');
        if (out) out.textContent = text(value);
      }
    };
    const value = stickers.selected[key];
    const input = el('input', { type: 'range', min, max, step, value, 'data-sticker': key, on: { input: () => set(input, false), change: () => set(input, true) } });
    return el('label', { class: 'isim-slide' }, el('span', {}, label, shown && ' ', shown && el('output', { text: text(value) })), input);
  });
}
/** スマホでは欄が楽器の下にあって見ながら直せないので、ステッカーを選んでいる間は楽器の上にも出す */
const floatEl = el('div', { class: 'isim-float', hidden: true });
stageEl.append(floatEl);
function showFloat() {
  const on = mode === 'sticker' && Boolean(stickers?.selected);
  floatEl.hidden = !on;
  floatEl.classList.toggle('is-solo', section !== 'sticker'); // 欄を開いていないときは、PC でもここで直す
  floatEl.replaceChildren(...(on ? [...stickerSlides(true), peelButton()] : []));
}
/** 選んでいるステッカーをはがすボタン。欄と浮かせた方の両方に置く */
const peelButton = () => el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'ステッカーをはがす', title: 'はがす', on: { click: () => { stickers.remove(); renderPanel(); } } }, el('span', { class: 'icon', 'aria-hidden': 'true', text: 'delete' }));
function stickerGroup() {
  const choices = stickers.choices();
  const { selected } = stickers;
  const scrolled = panelEl.querySelector('.isim-stickers')?.scrollTop; // 描き直しても一覧の位置を保つ
  if (scrolled) requestAnimationFrame(() => { panelEl.querySelector('.isim-stickers')?.scrollTo(0, scrolled); });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: () => uploadSticker(file) } });
  return el('section', { class: 'isim-group' },
    el('h2', { class: 'isim-group__title' }, 'ステッカー ', el('span', { class: 'icon icon--sm isim-tip', role: 'img', 'aria-label': STICKER_TIP, 'data-tip': STICKER_TIP, text: 'info' })),
    el('div', { class: 'isim-stickers' },
      ...choices.map(({ id, name, src, remove }) => el('div', { class: 'isim-sticker' },
        el('button', { type: 'button', class: 'isim-sticker__add', 'aria-label': `${name}を貼る`, title: name, on: { click: () => stick(id) } }, el('img', { src, alt: '', loading: 'lazy' })),
        remove && el('button', { type: 'button', class: 'icon-btn icon-btn--sm isim-sticker__del', 'aria-label': `${name}を削除`, title: '削除', on: { click: async () => {
          if (!confirm('この画像を削除しますか？全員のステッカーから消えます。')) return;
          try { await stickers.forget(remove); } catch (e) { alert(e.message); }
          renderPanel();
        } } }, el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: 'close' })))),
      choices.filter((c) => c.mine).length < STICKER_MAX && el('button', { type: 'button', class: 'isim-sticker__add isim-sticker__add--new', 'aria-label': '画像を追加', title: '画像を追加', on: { click: () => file.click() } }, el('span', { class: 'icon', 'aria-hidden': 'true', text: 'add_photo_alternate' }))),
    file,
    selected && el('div', { class: 'isim-sticker-edit' },
      ...stickerSlides(),
      peelButton()));
}

/* ----- UI 描画 ----- */
function renderLooks() {
  for (const b of looksEl.querySelectorAll('[data-look]')) {
    b.classList.toggle('is-active', looks[b.dataset.look]);
    b.setAttribute('aria-pressed', String(looks[b.dataset.look]));
  }
}

/** タブのボタンは最初の1回だけ作る。作り直すと app_ui.js の setupTabGlide が足した赤い丸まで消える（クラスの付け替えは丸が自分で追う） */
function renderTabs() {
  if (!tabsEl.querySelector('.tab')) {
    tabsEl.prepend(...INSTRUMENTS.map(([id, label]) => el('button', {
      type: 'button',
      class: 'tab',
      'data-id': id,
      text: label,
      on: {
        click: () => {
          steps?.skip();
          instrument = id;
          if (steps?.on) steps.start();
          renderTabs();
          rebuildMesh();
          if (steps?.on) steps.enter();
          else orbit.dist = baseOrbit.dist;
          render();
          renderPanel();
        },
      },
    })));
  }
  for (const tab of tabsEl.querySelectorAll('.tab')) {
    const on = tab.dataset.id === instrument;
    tab.hidden = Boolean(steps?.on) && tab.dataset.id === 'kb'; // 組み立てはギターとベースだけ
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-pressed', String(on));
  }
}

/** of・to = 1つの番号に複数の項目をまとめた欄で、選んでいる番号と、選んだときに入れる値 */
function swatchGroup(title, key, list, names, order = null, of = (v) => v, to = (i) => i, pick = (i) => setParts({ [key]: to(i) }), standard = /(?:gt|ba)Color$|gtBack$/.test(key) ? null : of(standardOf(key))) { // ボディの色に標準は示さない
  const ids = order || list.map((_, i) => i);
  const group = el('section', { class: 'isim-group' },
    el('h2', { class: 'isim-group__title', text: title }),
    el('div', { class: 'isim-swatches' }, ...standardFirst(ids.map((i) => el('button', {
      type: 'button',
      class: standardClass('isim-swatch', i === standard),
      'aria-label': names[i] === '標準' ? title : `${title}: ${names[i] || i}`,
      title: names[i] === '標準' ? '' : names[i] || String(i),
      'aria-pressed': String(of(parts[key]) === i),
      on: { click: () => pick(i) },
    }, el('span', { class: 'isim-swatch__dot', style: `background:${isOil(list[i]) ? OIL_SWATCH : list[i]}` })))))
  );
  if (names[ids[0]] === 'ボディと同じ') group.querySelector('.isim-swatch').after(el('span', { class: 'isim-swatches__rule', 'aria-hidden': 'true' }));
  return group;
}

/** 色が多い欄は3行まで出し、右下の「…」で全部を出す。選んでいる色は3行の中に残す */
function fewSwatches(build) {
  const [group] = build();
  const list = group.querySelector('.isim-swatches');
  const all = [...list.querySelectorAll('.isim-swatch')];
  const limit = list.querySelector('.isim-swatch--bare') ? 18 : 20; // 「塗装なし」は3つ分の幅
  if (all.length <= limit + 1) return [group];
  const shown = new Set(all.slice(0, limit));
  const picked = all.find((button) => button.getAttribute('aria-pressed') === 'true');
  if (picked && !shown.has(picked)) { shown.delete(all[limit - 1]); shown.add(picked); }
  for (const button of all) if (!shown.has(button)) button.remove();
  list.classList.add('is-few');
  list.append(el('button', { type: 'button', class: 'isim-swatch isim-swatch--more', 'aria-label': 'すべての色', text: '…', on: { click: () => openMore(group, build) } }));
  return [group];
}

/** 組み立てのネックの色。塗装なし（bare = ネックの木の番号）も選べる。塗り直すと艶は形の標準に戻す */
function neckPaint(pre, necksOf, bare) {
  return fewSwatches(() => [fullNeckPaint(pre, necksOf, bare)])[0];
}
function fullNeckPaint(pre, necksOf, bare) {
  const key = `${pre}Wood`;
  const none = parts[key] === bare && parts[`${pre}NeckFinish`] === 3;
  const [group] = neckGroups(pre, necksOf, (i) => setParts({ [key]: i, ...(parts[`${pre}NeckFinish`] === 3 ? { [`${pre}NeckFinish`]: 0 } : {}) })).neck;
  if (none) for (const swatch of group.querySelectorAll('[aria-pressed="true"]')) swatch.setAttribute('aria-pressed', 'false');
  const button = el('button', { type: 'button', class: 'isim-swatch isim-swatch--bare', 'aria-label': 'ネック: 塗装なし', 'aria-pressed': String(none), on: { click: () => setParts({ [key]: bare, [`${pre}NeckFinish`]: 3 }) } },
    el('span', { class: 'isim-swatch__dot isim-swatch__dot--bare', style: `background-color:${FaceParts.NECK_COLORS[bare] || '#d9ae72'}` }), '塗装なし');
  const rule = group.querySelector('.isim-swatches__rule');
  if (rule) rule.after(button); else group.querySelector('.isim-swatches').prepend(button);
  return group;
}

/** PRS の胴の裏の色。0 は表と同じ、n は色 n-1 */
function backColorGroup() {
  const solids = instrumentColorSwatches(FaceParts.INSTRUMENT_COLORS.slice(0, FaceParts.FIELDS.gtBack[1]), true);
  const front = INSTRUMENT_BURST_SWATCHES[parts.gtColor] || FaceParts.INSTRUMENT_COLORS[parts.gtColor];
  return swatchGroup('ボディ裏', 'gtBack', [front, ...solids], ['表と同じ', ...INSTRUMENT_COLOR_NAMES]);
}

/** 表を見ているときは裏へ回す（裏だけにある部品を替えたとき） */
function lookBehind() {
  if (Math.cos(orbit.yaw) < 0) return;
  orbit.yaw = Math.PI - baseOrbit.yaw;
  render();
}

function partToggle(key, label, after = () => {}) {
  const input = el('input', { type: 'checkbox' });
  input.checked = Boolean(parts[key]);
  input.addEventListener('change', () => { setParts({ [key]: input.checked ? 1 : 0 }); after(); });
  return el('label', { class: standardClass('isim-toggle', parts[key] === standardOf(key)) }, input, el('span', { text: label }));
}

/** メタリックの薄と濃。どちらか1つだけ付く。ゴールドトップは変わらないので出さない */
function metallicToggles(pre, painted = true) {
  if (painted && parts[`${pre}Color`] === GOLD_TOP) return [];
  const key = `${pre}Metallic`;
  return [[METALLIC_LIGHT, 'メタリック'], [METALLIC_DEEP, 'スパークル']].map(([value, label]) => {
    const input = el('input', { type: 'checkbox' });
    input.checked = parts[key] === value;
    input.addEventListener('change', () => setParts({ [key]: input.checked ? value : 0 }));
    return el('label', { class: 'isim-toggle' }, input, el('span', { text: label }));
  });
}

/** 塗った下の木目を残すか。外すとベタ塗り。付け直すと、外す前の柄に戻す */
const hiddenGrain = {};
function grainToggle(pre, set = (on) => {
  const key = `${pre}Grain`;
  if (!on) hiddenGrain[pre] = parts[key];
  setParts({ [key]: on ? hiddenGrain[pre] || woodGrainOf(pre) || FaceParts.WOOD_GRAINS[0] : 0 });
}) {
  const input = el('input', { type: 'checkbox' });
  input.checked = Boolean(parts[`${pre}Grain`]);
  input.addEventListener('change', () => set(input.checked));
  return el('label', { class: 'isim-toggle' }, input, el('span', { text: '木目を残す' }));
}

/**
 * 形の標準の部品が、名前のある選択肢のどれと同じ物か。同じ物があれば番号（まとめて1枚にする）、標準にしかない物は undefined（形の名前を付ける）
 */
const sameAsStandard = (pre, title) => {
  const shape = parts[`${pre}Shape`];
  const body = (pre === 'gt' ? GUITARS : BASSES)[shape] || {};
  const c = body.curves || {};
  const other = headShapeOf(parts, pre); // 付け替えたヘッドでは、糸巻きの標準もそのヘッドの物になる
  const known = (!(other && title.startsWith('ペグ')) && SAME_AS_STANDARD[pre][shape]) || {};
  const tuner = other?.head.tuner || body.head?.tuner || c.tuner;
  if (title === 'ペグ') return known.Peg ?? (pre === 'gt' ? { kluson: 1, sealed: 2, grover: 3, prs: 4 } : { bassOpen: 1, bassSealed: 2, bassLight: 3, bassReso: 4 })[tuner?.kind];
  if (title === 'ペグのつまみ') return known.PegButton ?? (pre === 'gt' ? { oval: 1, keystone: 2, wing: 3, imperial: 4, facet: 5, flare: 6, bean: 7 } : { clover: 1, bow: 2, yKey: 3, lollipop: 4 })[tuner?.button];
  if (title === 'ノブ') return known.Knob || standardKnob(curvesOf({ ...parts, real: true }, pre === 'ba') || {}); // ピックガードでノブの替わる形がある
  if (title === 'ナット') return c.nutColor === '#f1e3bd' ? 2 : !c.nutColor || c.nutColor === '#f4f2ee' ? 1 : 3;
  if (title === 'ジョイントプレート') return c.heelCaps ? 4 : c.boltRows === 3 ? 3 : undefined;
  if (title === 'ストラップピン') return { dish: 1, small: 2, lock: 4 }[pinKind({ ...parts, [`${pre}Fit`]: 0 }, pre)];
  const slot = ['フロント', 'センター', 'リア'].findIndex((name) => title === `${name}ピックアップ`);
  if (slot < 0 || !c.pickups?.length) return undefined;
  const now = pre === 'gt' ? bodyOf({ ...parts, real: true }, false).curves : c; // ジャガーやテレキャスターのデラックスは、同じ形でもピックアップが違う
  const own = (parts.gtGuard === 2 && now.largeGuard?.pickups) || now.pickups;
  const route = own[slot === 2 ? own.length - 1 : slot];
  const kind = route?.[5] || 'single';
  return (pre === 'gt' ? { single: 2, pill: 2, ring: 3, ringd: 3, bare: 3, open: 3, slab: 3, p90: 4, tron: 5, range: 7, jaguar: 8, eared: 10 } : { split: 2, box: 5 })[kind];
};
/** 標準にしかない部品の名前。形の名前を使う */
const standardName = (pre, title) => {
  if (title === 'ジョイントプレート') return '四角';
  if (title === 'ストラップピン' && parts[`${pre}Shape`] === FaceParts.ACOUSTIC && pre === 'gt') return 'エンドピン';
  return SHAPE_NAMES[pre][parts[`${pre}Shape`]];
};

/** 見本の絵と名前で選ぶ。imgOf(番号) = 見本の <img> */
function thumbGroup(title, key, names, imgOf, order = null, current = parts[key], pick = (i) => setParts({ [key]: i }), standard = standardOf(key), same = parts[key]) {
  const [min, max] = FaceParts.FIELDS[key];
  const buttons = [];
  // 「標準」の文字は出さない。同じ物がほかの番号にもあれば、その名前を付けて1つにまとめる
  const pre = key.slice(0, 2);
  const twin = names[0] === '標準' ? sameAsStandard(pre, title) : undefined;
  for (const i of order || Array.from({ length: max - min + 1 }, (_, n) => min + n)) {
    if (isHidden(key, i) || (twin !== undefined && i === twin)) continue;
    if (names[i] === '') continue; // 形に無い選択肢
    const name = names[i] === '標準' ? names[twin] || standardName(pre, title) : names[i] || `#${i + 1}`;
    const chosen = current === i || (i === 0 && twin !== undefined && current === twin);
    buttons.push(el('button', {
      type: 'button',
      class: standardClass('isim-thumb', i === standard),
      'data-pick': i,
      'aria-label': name ? `${title}: ${name}` : title,
      'aria-pressed': String(chosen),
      on: { click: () => pick(current === i ? same : i) }, // まとめた形は、選んでいるモデルのまま
    }, renderer ? imgOf(i) : null, name ? el('span', { text: name }) : null));
  }
  return el('section', { class: 'isim-group' }, el('h2', { class: 'isim-group__title', text: title }), el('div', { class: 'isim-thumbs' }, ...standardFirst(buttons)));
}
/** 標準の選択肢を先頭に出す */
const standardFirst = (buttons) => [...buttons].sort((a, b) => b.classList.contains('is-standard') - a.classList.contains('is-standard'));
/* ----- さらに表示 ----- */
const moreSheet = document.getElementById('isim-more-sheet');
/**
 * 部品の欄を、よく使う5つと「さらに表示」の6枠にする。6つまでの欄と、見本の欄でないものはそのまま。組み立ての画面では使わない。
 * build = 欄を作る関数（モーダルに出すときにも呼ぶ）、name = 部品の名前（face_instrument_meta.js の featured）
 */
function brief(build, name) {
  const [group] = build();
  const thumbs = [...(group?.querySelectorAll('.isim-thumb') || [])];
  const all = thumbs.map((thumb) => Number(thumb.dataset.pick));
  const chosen = Number(thumbs.find((thumb) => thumb.getAttribute('aria-pressed') === 'true')?.dataset.pick ?? all[0]);
  if (thumbs.length) group.classList.add('isim-brief');
  const shown = thumbs.length ? featured(instrument, parts[`${instrument}Shape`], name, all, chosen) : all;
  const usual = thumbs.find((thumb) => thumb.classList.contains('is-standard'));
  if (usual && shown.length < all.length) {
    const i = Number(usual.dataset.pick);
    if (!shown.includes(i)) shown.splice(-2, 1, i);
    shown.sort((a, b) => (b === i) - (a === i));
  }
  if (shown.length === all.length) return group ? [group] : [];
  const more = el('button', { type: 'button', class: 'isim-thumb isim-more', 'aria-haspopup': 'dialog', on: { click: () => openMore(group, build) } },
    el('span', { class: 'icon', 'aria-hidden': 'true', text: 'more_horiz' }), el('span', { text: 'さらに表示' }));
  const variants = group.querySelector('.isim-variants');
  group.querySelector('.isim-thumbs').replaceChildren(...shown.map((i) => thumbs[all.indexOf(i)]), more);
  if (variants) thumbs[all.indexOf(chosen)].after(variants);
  return [group];
}
function openMore(group, build) {
  moreSheet.querySelector('.modal__title').textContent = group.querySelector('.isim-group__title').textContent;
  // 選ぶと作り直す。開いた欄と、中のボタンでの絞り込みを今の値で出すため
  const fill = () => {
    const full = build()[0];
    if (!full) return moreSheet.close();
    (full.querySelector('.isim-group__head') || full.querySelector('.isim-group__title')).remove(); // 見出しはモーダルの題と同じ
    moreSheet.querySelector('[data-more]').replaceChildren(full);
  };
  fill();
  moreSheet.fill = fill;
  // 3Dプレビューは1つだけなので、開いている間はモーダルへ移す。元の場所は高さを残す
  slotEl.style.minHeight = `${slotEl.offsetHeight}px`;
  moreSheet.querySelector('[data-more]').before(stageEl);
  openSheet(moreSheet);
}
// 選んでも閉じない。選ぶ処理は見本のボタンが先に済ませる
moreSheet.addEventListener('click', (e) => {
  const button = e.target.closest('[data-more] button');
  if (!button) return;
  const index = [...moreSheet.querySelectorAll('[data-more] button')].indexOf(button);
  moreSheet.fill();
  moreSheet.querySelectorAll('[data-more] button')[index]?.focus({ preventScroll: true });
});
moreSheet.addEventListener('close', () => {
  moreSheet.querySelector('[data-more]').replaceChildren();
  slotEl.prepend(stageEl);
  slotEl.style.minHeight = '';
});

/* ----- ピックアップ ----- */
const PICKUP_TONE_NAMES = ['標準', '金属', '黒', 'ゼブラ', '白', 'クリーム', 'オイルスリック', '', 'ベージュ', '赤', '青', '金', '銀'];
const CAPPED = 11; // gtPuF などの番号。カバー付きシングル
const PICKUP_TONE_ORDER = [0, 1, 2, 6, 3, 4, 5];
const CAP_TONE_ORDER = [0, 1, 12, 11, 2, 4, 5, 8, 9, 10, 6];
const PICKUP_BASE_NAMES = ['標準', '黒', 'クリーム', '白', 'パーツの色', '金', '銀', 'なし', 'オイルスリック'];
const PICKUP_BASE_ORDER = [0, 7, 1, 2, 8, 3, 5, 6, 4];
const BASS_TONE_NAMES = ['標準', '金属カバー', '黒', '', '白', 'クリーム', 'オイルスリック'];
/* 色の欄の見本（番号は PICKUP_TONE_NAMES）。0 は出さず、種類ごとの標準の色を選んだ形にする */
const PICKUP_TONE_SWATCHES = [null, null, '#17171a', 'linear-gradient(90deg, #17171a 50%, #efe4c2 50%)', '#f4f2ee', '#efe4c2', OIL_SWATCH, null, ...CAP_COLORS];
/** 種類ごとの標準の色（guitar_pickup.js の drawPickup と同じ） */
const autoTone = (type) => [0, 0, 4, PICKUP_BLACK_HUM.includes(parts.gtShape) ? 2 : 1, 5, 1, 2, 1, 4, 2, 5, 2][type];
/** 位置の欄に色を足す。slot = 0 フロント, 1 センター, 2 リア */
function pickupLook(group, label, pre, slot, type, names, order) {
  if (type > 1) {
    const auto = pre === 'ba' ? 2 : autoTone(type);
    const colors = (i) => puColorOf(parts, i, pre);
    const pick = (i) => { // 位置ごとに持ち直す。フロントと同じ色は 0 に戻す
      const next = [0, 1, 2].map((n) => (n === slot ? i : colors(n)));
      setParts(Object.fromEntries([['PuColor', 0], ...(pre === 'gt' ? [['PuColorC', 1]] : []), ['PuColorR', 2]]
        .map(([name, n]) => [pre + name, !n ? next[0] : next[n] === next[0] ? 0 : next[n] || 7])));
    };
    const list = [null, METALS[parts[`${pre}Metal`]][0], ...PICKUP_TONE_SWATCHES.slice(2)];
    const row = swatchGroup('色', `${pre}PuColor`, list, names, order.filter((i) => i), () => (order.includes(colors(slot)) ? colors(slot) : 0) || auto, undefined, pick, auto); // 標準は種類ごとの色。選んでいる色ではない
    for (const button of row.querySelectorAll('.isim-swatch')) {
      button.setAttribute('aria-label', `${label}ピックアップの色: ${button.title}`);
    }
    group.append(...row.children);
  }
  return group;
}
/** 位置ごとの種類。選べる形だけ出す */
function pickupGroups() {
  if (instrument === 'ba') return pickupChoices(parts, 'ba', FaceParts).map(([key, label, names], at) => pickupLook(
    optionGroup(`${label}ピックアップ`, key, names, ['pickups', 0.12, at]), label, 'ba', at * 2, parts[key], BASS_TONE_NAMES, [1, 2, 4, 5, 6]));
  if (instrument !== 'gt') return [];
  // 土台の見本は、選んだピックアップのある位置（無ければリア）を写す
  const shown = [2, 0, 1].find((i) => [parts.gtPuF, parts.gtPuC, parts.gtPuR][i] > 1) ?? 2;
  const base = FaceParts.hasPickupRing(parts) ? [optionGroup('エスカッション', 'gtPuRing', PICKUP_BASE_NAMES, ['pickups', 0.12, shown], FaceParts.FIXED_RING_SHAPES.includes(parts.gtShape) ? PICKUP_BASE_ORDER.filter((i) => i !== 7) : PICKUP_BASE_ORDER)] : [];
  const groups = pickupChoices(parts, 'gt', FaceParts).map(([key, label, names], at) => pickupLook(
    optionGroup(`${label}ピックアップ`, key, names, ['pickups', 0.12, at]), label, 'gt', at, parts[key], PICKUP_TONE_NAMES, parts[key] === CAPPED ? CAP_TONE_ORDER : PICKUP_TONE_ORDER));
  return [...groups, ...base];
}

/** 編集画面のピックアップのタブ */
const pickupBrief = () => pickupGroups().flatMap((_, n) => brief(() => [pickupGroups()[n]], 'Pickup'));

/** 寄った見本で選ぶ欄。小さめに並べる。focus は選択肢の番号で変えるときは関数 */
function optionGroup(title, key, names, focus, order = null, ...rest) {
  const group = thumbGroup(title, key, names, (i) => optionThumb(key, i, typeof focus === 'function' ? focus(i) : focus), order, ...rest);
  group.classList.add('isim-small');
  return group;
}

/** 艶の欄。0（形の標準）は出さず、標準にあたる番号を選んだ形にする */
function finishGroup(title, key, names, focus, standard) {
  const [, max] = FaceParts.FIELDS[key];
  return optionGroup(title, key, names, focus, Array.from({ length: max }, (_, i) => i + 1), parts[key] || standard, undefined, standard, parts[key]);
}

/** シェイプの欄の中身。モデル違いがある形を選んでいるときは、その行の下に名前だけの選択を出す */
function shapeGroup(title, key) {
  const names = [...SHAPE_NAMES[instrument]];
  for (const { name, models } of SHAPE_FAMILIES[instrument] || []) models.forEach(([i], n) => { names[i] = n ? '' : name; }); // まとめた形は、先頭の番号の見本だけ出す
  const shape = parts[key];
  const family = familyOf(instrument, shape);
  const shown = family ? family.models[0][0] : versionsOf(instrument, shape)?.[0][0] ?? stringPairOf(instrument, shape)?.[0] ?? shape;
  const group = thumbGroup(title, key, names, (i) => shapeThumb(instrument, i), SHAPE_ORDER[instrument], shown);
  group.classList.add('isim-shapes');
  const selected = group.querySelector('.isim-thumb[aria-pressed="true"]');
  const guard = instrument === 'kb' ? {} : guardChoices(FaceParts, instrument, shape); // 鍵盤にピックガードは無い
  const variants = family ? family.models.map(([i, name]) => ({ name, on: shape === i, pick: () => setParts({ [key]: i }) }))
    : guard.models?.map((i) => ({ name: guard.names[i], on: guard.modelOf(parts[`${instrument}Guard`]) === i, pick: () => pickGuardModel(i) })) || headModels(instrument);
  if (variants && selected) selected.after(variantButtons(variants, shown));
  return group;
}

/** テレキャスターとジャズマスターのモデル違いは、ピックガードの番号として持つ。シェイプに付く選択なので、ほかの形へは引き継がない */
function pickGuardModel(i) {
  const key = `${instrument}Guard`;
  touched.delete(key);
  setParts({ [key]: i }, false);
}

/** ヘッドの違いが別のモデルになる形。無ければ undefined。選ぶとそのモデルの標準になる（自分で変えた項目は残す） */
function headModels(pre) {
  const heads = pre === 'kb' ? [] : headShapesFor(parts, pre);
  if (heads.length < 2) return undefined;
  const shape = parts[`${pre}Shape`], current = headModelOf(pre);
  const pick = (i) => {
    if (i === current) return;
    if (steps?.on) { setParts(steps.shapeParts(shape, i), false); return; }
    const [from, to] = [current, i].map((model) => standardParts(pre, shape, model));
    const changes = Object.fromEntries(Object.entries(to).filter(([key, value]) => value !== from[key] && !touched.has(key)));
    setParts({ ...changes, [`${pre}Fit`]: withFit(parts[`${pre}Fit`], 'HeadShape', i) }, false);
  };
  return heads.map((i) => ({ name: HEAD_SHAPE_NAMES[i], on: i === current, pick: () => pick(i) }));
}

/** モデルの選択。variants = [{ name, on, pick }] */
function variantButtons(variants, shape, label = 'モデル') {
  const buttons = variants.map(({ name, on, pick }) => el('button', {
    type: 'button',
    class: 'isim-variant',
    'aria-pressed': String(on),
    text: name,
    on: { click: pick },
  }));
  return el('div', { class: 'isim-variants', role: 'group', 'aria-label': label, 'data-id': `variants-${shape}` }, ...buttons);
}

/** 欄を入れ替える。モデルの選択が出入りするときは、下の行の見本を滑らせる */
function replacePanel(nodes) {
  const items = () => [...panelEl.querySelectorAll('.isim-shapes .isim-thumb, .isim-shapes .isim-variants')];
  const shown = () => panelEl.querySelector('.isim-variants')?.dataset.id;
  const before = shown();
  const next = nodes[0]?.querySelector?.('.isim-variants')?.dataset.id;
  const change = () => panelEl.replaceChildren(...nodes);
  if (!items().length || !nodes[0]?.classList.contains('isim-shapes') || before === next) { change(); return; }
  motion.flip({
    items,
    change,
    key: (node) => node.dataset.id || node.getAttribute('aria-label'),
    enter: (node) => motion.slide([node], { y: -8 }),
    axis: 'xy',
  });
}

/** 左利きの切り替え。弾く人に合わせるものなので、シェイプを変えてもリセットしても残る */
function leftyToggle() {
  const input = el('input', { type: 'checkbox' });
  input.checked = lefty[instrument];
  input.addEventListener('change', () => { lefty[instrument] = input.checked; rebuildMesh(); renderPanel(); });
  return el('label', { class: 'isim-toggle' }, input, el('span', { text: 'レフティ' }));
}

/** シェイプの欄。見出しの横に左利きの切り替えと、ノーマル仕様へ戻すボタンを置く */
function shapeSection(key) {
  const group = shapeGroup('シェイプ', key);
  const reset = el('button', { type: 'button', class: 'btn btn--sm', disabled: isStandard() && !hasStickers(), on: { click: resetParts } },
    el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: 'restart_alt' }), 'リセット');
  const actions = instrument === 'kb' ? reset : el('div', { class: 'isim-group__actions' }, leftyToggle(), reset);
  group.firstChild.replaceWith(el('div', { class: 'isim-group__head' }, group.firstChild.cloneNode(true), actions));
  return group;
}

function renderPanel() {
  matchMode();
  showFloat();
  saveState(); // 編集のたびにここを通る
  markFavorite();
  thumbSeen.disconnect(); // 作り直す前の欄の順番待ちは捨てる
  thumbWaiting.clear();
  const pre = instrument;
  renderSections();
  if (steps?.on) { // 工程を移ると、弾けるか・透かして見られるかが変わる
    syncPlayer();
    const seen = seesInside();
    showXray();
    if (seen !== seesInside()) rebuildMesh();
  }
  const card = steps?.on && steps.card();
  steps?.renderNav();
  root.classList.toggle('is-done', Boolean(steps?.last));
  if (card) {
    replacePanel([card]);
    showPicked();
    return;
  }
  if (pre === 'kb') {
    replacePanel([
      shapeSection('kbShape'),
      swatchGroup('色', 'kbColor', colorList('kbColor'), INSTRUMENT_COLOR_NAMES, instrumentColorOrder(colorList('kbColor').length)),
      swatchGroup('パネル', 'kbPanel', colorList('kbPanel'), INSTRUMENT_COLOR_NAMES, instrumentColorOrder(colorList('kbPanel').length)),
      thumbGroup('スタンド', 'kbStand', KB_STAND_NAMES, (i) => {
        const p = { ...parts, kbStand: i };
        return thumbImg(`stand:${p.kbShape}:${p.kbColor}:${p.kbPanel}:${i}`, () => snapshot('kb', p));
      }),
    ]);
    return;
  }
  const groups = { shape: shapeSections, body: bodySections, neck: neckSections, parts: partSections, tail: tailBrief, pickup: pickupBrief, sticker: () => [stickerGroup()] };
  replacePanel(groups[section](pre));
  showPicked();
}
/** 横に流れるノブ・ネジのタブは、作り直したあとも選んだものが見える位置にする */
function showPicked() {
  requestAnimationFrame(() => {
    for (const tab of document.querySelectorAll('[data-panel] .isim-knob-seats .is-active')) {
      tab.parentElement.scrollLeft = tab.offsetLeft - (tab.parentElement.clientWidth - tab.offsetWidth) / 2;
    }
  });
}
const colorList = (key) => FaceParts.INSTRUMENT_COLORS.slice(0, FaceParts.FIELDS[key][1] + 1);

/* ----- 設定のタブ ----- */
// 見えているタブの項目だけを作る（見本の絵は、そのタブを開いたときに描く）
const SECTIONS = [['shape', 'シェイプ'], ['body', 'ボディ'], ['neck', 'ネック'], ['parts', 'パーツ'], ['tail', 'テールピース'], ['pickup', 'ピックアップ'], ['sticker', 'ステッカー']];

function renderSections() {
  if (!sectionsEl.querySelector('.tab')) { // ボタンは1回だけ作る（renderTabs と同じ理由）
    sectionsEl.prepend(...SECTIONS.filter(([id]) => id !== 'sticker' || stickers).map(([id, label]) => el('button', {
      type: 'button',
      class: 'tab',
      'data-id': id,
      text: label,
      on: { click: () => showSection(id) },
    })));
  }
  sectionsEl.hidden = instrument === 'kb' || Boolean(steps?.on);
  // ピックアップを選べない形では、タブを出さない
  const noPickup = instrument !== 'kb' && !(instrument === 'ba' ? FaceParts.PICKUP_SHAPES_BA.includes(parts.baShape)
    : FaceParts.PICKUP_SHAPES.includes(parts.gtShape) || FaceParts.hasPickupRing(parts));
  const noTail = !hasTail();
  if ((noPickup && section === 'pickup') || (noTail && section === 'tail')) section = 'parts';
  for (const tab of sectionsEl.querySelectorAll('.tab')) {
    tab.hidden = (noPickup && tab.dataset.id === 'pickup') || (noTail && tab.dataset.id === 'tail');
    const on = tab.dataset.id === section;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-pressed', String(on));
  }
}

function showSection(id) {
  if (section === id) return;
  section = id;
  renderPanel();
  // 下まで見てから切り替えたときは、新しいタブの先頭へ戻る
  if (panelEl.getBoundingClientRect().top < 70) panelEl.scrollIntoView({ block: 'start' });
}

const shapeSections = (pre) => [shapeSection(`${pre}Shape`)];

/** 付ける場所（胴とヘッド） */
function addPlaces(pre, group, name) {
  if (parts[name] && !noHead(pre)) group.append(el('div', { class: 'isim-toggles', role: 'group' }, partToggle(`${name}Body`, 'ボディ'), partToggle(`${name}Head`, 'ヘッド')));
}

/** 木目の欄。order = 出す番号 */
/** 胴の選ぶ欄。組み立てでは工程ごとに分けて出す */
function bodyGroups(pre) {
  const { color: bindColor, type: bindType } = FaceParts.bindOf(parts[`${pre}Bind`]);
  const binding = swatchGroup('バインディング', `${pre}Bind`, BIND_SWATCHES, BIND_NAMES, null, (v) => FaceParts.bindOf(v).color, (i) => (i ? bindType * 10 + i : 0));
  addPlaces(pre, binding, `${pre}Bind`);
  const color = swatchGroup('色', `${pre}Color`, instrumentColorSwatches(colorList(`${pre}Color`), true), INSTRUMENT_COLOR_NAMES, instrumentColorOrder(colorList(`${pre}Color`).length));
  color.append(el('div', { class: 'isim-toggles', role: 'group' }, ...metallicToggles(pre), grainToggle(pre)));
  return {
    color: [color, ...(pre === 'gt' && parts.gtShape === 9 ? [backColorGroup()] : [])], // PRS は裏の色も
    grain: patternGroups(pre),
    finish: [finishGroup('ボディの塗装', `${pre}BodyFinish`, BODY_FINISH_NAMES, ['body', 0.3, 0, 0.5], bodyFinishStandard({ ...parts, [`${pre}BodyFinish`]: 0 }, pre))],
    age: [optionGroup('加工', `${pre}Age`, AGE_NAMES, ['body', 0.48], AGE_ORDER)],
    bind: [
      binding,
      ...(bindColor ? [bindTypeGroup(pre, bindColor)] : []),
    ],
  };
}
const bodySections = (pre) => [bodyWoodGroup(pre), ...Object.values(bodyGroups(pre)).flat()];
/** 編集画面の胴の木材。色と木目をまとめて選ぶ */
function bodyWoodGroup(pre) {
  const grain = parts[`${pre}Grain`];
  const flat = FLAT_GRAINS.includes(grain);
  const find = (match) => WOODS.findIndex((w) => w.color === parts[`${pre}Color`] && !parts[`${pre}Metallic`] && match(w));
  let current = find((w) => w.grain === grain || w.flat === grain);
  if (current < 0 && grain === 3) current = find(() => true);
  const apply = (wood) => ({ [`${pre}Grain`]: wood.grain, [`${pre}GrainDepth`]: 1, [`${pre}GrainBody`]: 1 });
  return stepGroups.woods('ボディの木材', WOODS.map((w) => woodAs(w, flat)), WOOD_ORDER, current,
    (i) => setParts({ [`${pre}Color`]: WOODS[i].color, ...apply(woodAs(WOODS[i], flat)), [`${pre}Metallic`]: 0, [`${pre}Wood`]: WOODS[i].neck, [`${pre}Neck`]: WOODS[i].board }), // ネックと指板も同じ木
    flat, (on) => setParts(apply(woodAs(WOODS[current] || { grain: 2, flat: 3 }, on)))); // 木材の色でないときは、色を残して木目だけ
}

/** バインディングの種類。値は色とまとめた番号 */
function bindTypeGroup(pre, color) {
  const key = `${pre}Bind`;
  const values = BIND_TYPE_NAMES.map((_, i) => i * 10 + color);
  const names = Object.fromEntries(values.map((v, i) => [v, BIND_TYPE_NAMES[i]]));
  const focus = (v) => (BIND_TYPE_NAMES[FaceParts.bindOf(v).type] === 'サイド' ? ['edge', 0.05, 0, 1] : ['edge', 0.03]); // サイドは正面から見えないので、横へ回して写す
  return optionGroup('バインディングの種類', key, names, focus, values, parts[key], undefined, FaceParts.bindOf(standardOf(key)).type * 10 + color);
}

function depthGroup(pre) {
  const group = thumbGroup('木目の濃さ', `${pre}GrainDepth`, GRAIN_DEPTH_NAMES, (i) => grainThumb(`${pre}Grain`, parts[`${pre}Grain`] + (parts[`${pre}Hotei`] ? HOTEI_KIND : 0), i));
  group.classList.add('isim-small');
  return inOrder(group, (i) => FaceParts.GRAIN_DEPTHS[i]);
}
/** 濃さは、標準を先頭に寄せず、薄い順に並べる */
function inOrder(group, depth = Number) {
  group.querySelector('.isim-thumbs').append(...[...group.querySelectorAll('.isim-thumb')].sort((a, b) => depth(a.dataset.pick) - depth(b.dataset.pick)));
  return group;
}

/** ネックと指板の木目の濃さ。なし と3段階 */
function woodDepthGroup(title, key, kind, color, cut) {
  const group = thumbGroup(title, key, ['なし', ...GRAIN_DEPTH_NAMES.slice(0, 3)], (i) => {
    const finish = i ? `wood:${kind}-${i - 1}-0-0-0-0-${cut}` : 'wood';
    return thumbImg(`wood:${finish}:${color.getHexString()}`, () => drawFinish(finish, color));
  });
  group.classList.add('isim-small');
  return inOrder(group);
}

/** 木材のカード。hexes = 番号ごとの色、kindOf = 色と番号から樹種 */
function boardThumbs(title, key, names, order, hexes, kindOf, cut, current, pick, standard = undefined) {
  const group = thumbGroup(title, key, names, (i) => {
    const [finish, color] = [`wood:${kindOf(hexes[i], i)}-1-0-0-0-0-${cut}`, new THREE.Color(hexes[i])];
    return thumbImg(`wood:${finish}:${color.getHexString()}`, () => drawFinish(finish, color));
  }, order, current, pick, standard);
  group.classList.add('isim-grains');
  return group;
}

const noHead = (pre) => pre === 'gt' && Items.isHeadless(parts.gtShape);
/** ネックの選ぶ欄。組み立てでは工程ごとに分けて出す。necksOf = 選べるネックの色、pick = 選んだとき */
function neckGroups(pre, necksOf = () => true, pick = undefined) {
  const backToo = pre === 'gt' && parts.gtShape === 2; // レスポールは胴の裏も同じ色
  const standard = Items.neckColor({ ...parts, real: true, [`${pre}Wood`]: 0 }, pre === 'ba');
  const necks = neckChoices(FaceParts, parts[`${pre}Wood`], standard, backToo, parts[`${pre}Color`]);
  const heads = headChoices(FaceParts, parts, pre, Items.neckColor({ ...parts, real: true }, pre === 'ba'));
  const cuts = woodCuts(parts, pre);
  const neckHex = Items.neckColor({ ...parts, real: true }, pre === 'ba');
  return { board: [
    swatchGroup('指板', `${pre}Neck`, NECK_SWATCHES, NECK_NAMES, NECK_ORDER),
    woodDepthGroup('指板の木目', `${pre}BoardGrain`, BOARD_KINDS[parts[`${pre}Neck`]] ?? NECK_KIND, new THREE.Color(FaceParts.BOARD_COLORS[parts[`${pre}Neck`]]), cuts.board),
  ], inlay: [
    optionGroup('インレイ', `${pre}Inlay`, INLAY_NAMES, ['neck', 0.075]),
    ...(parts[`${pre}Inlay`] ? [swatchGroup('インレイの色', `${pre}InlayColor`, INLAY_SWATCHES, INLAY_COLOR_NAMES)] : []),
  ], fret: [
    optionGroup('フレット', `${pre}Fret`, ['ノーマル', 'フレットレス', 'オイルスリック', '黒', '金', '銀'], ['neck', 0.075]),
  ], neck: [
    swatchGroup(backToo ? 'ネック・ボディ裏' : 'ネック', `${pre}Wood`, necks.list, necks.names, necks.order.filter(necksOf), undefined, undefined, pick),
    woodDepthGroup('ネックの木目', `${pre}NeckGrain`, neckKindOf(parts[`${pre}Wood`], neckHex), new THREE.Color(neckHex), cuts.neck),
  ], finish: [
    // 艶の出る裏を斜めから写す
    finishGroup('ネックの塗装', `${pre}NeckFinish`, NECK_FINISH_NAMES, ['neck', 0.06, 0, 3.6], neckFinishOf({ ...parts, [`${pre}NeckFinish`]: 0 }, pre)),
    ...(noHead(pre) ? [] : fewSwatches(() => [swatchGroup('ヘッド', `${pre}Head`, heads.list, heads.names, heads.order)])),
  ] };
}
/** 編集画面のネックのタブ。指板とネックは木材の名前のカードで選び、ネックの塗りつぶしの色は別の欄 */
function neckSections(pre) {
  const { board, inlay, fret, neck, finish } = neckGroups(pre, isNeckPaint);
  const [, grain] = neck;
  const paint = fewSwatches(() => {
    const [group] = neckGroups(pre, isNeckPaint).neck;
    group.querySelector('.isim-group__title').textContent = 'ネックの色';
    return [group];
  });
  return [...stepGroups.boardWoods(), ...board.slice(2), ...inlay, ...fret, neckWoodGroup(pre), grain, ...paint, ...finish];
}
/** ネックの木材。0 は形の標準の色で、メイプルと同じ形ではメイプルにまとめる */
function neckWoodGroup(pre) {
  const key = `${pre}Wood`;
  const own = Items.neckColor({ ...parts, real: true, [key]: 0 }, pre === 'ba');
  const maple = own === FaceParts.NECK_COLORS[1];
  const as = (v) => (maple && v === 0 ? 1 : v);
  return boardThumbs('ネックの木材', key, { ...NECK_WOOD_NAMES, 0: '標準' }, maple ? NECK_WOOD_ORDER : [0, ...NECK_WOOD_ORDER],
    [own, ...FaceParts.NECK_COLORS.slice(1)], (hex, i) => neckKindOf(i, hex), woodCuts(parts, instrument).neck, as(parts[key]), (i) => setParts({ [key]: i }), as(standardOf(key)));
}

/** ブリッジの名前（gtArm の番号順）。同じ番号でも形で実物の呼び名が違う */
function bridgeNames(shape) {
  const gibson = [2, 5, 6, 7, 8].includes(shape);
  const fixed = { 1: '3連サドル', 12: 'Gカットアウト', 16: 'R型', 17: 'R型', 18: 'R型', 19: 'トラピーズ', 23: 'Gカットアウト', 24: 'Gカットアウト' }[shape] || ([0, 3, 9, 13, 14, 15].includes(shape) ? 'アームなし' : 'チューンOマチック');
  const arm = gibson ? 'フロイドローズ' : [3, 9].includes(shape) ? 'トレモロ' : 'シンクロ';
  return [fixed, 'ビグスビー', arm, 'フロイドローズ', '6連サドル', 'チューンOマチック', 'ラップアラウンド', 'ムスタング', 'ロッキングバーブリッジ', 'バーブリッジA', 'マエストロ', 'バーブリッジB',
    'トラピーズ', '裏通し', 'ショートヴァイブローラ', 'Vプレート', 'TP-6', 'レストレム', 'サイドウェイ', 'フリクエンセーター', 'R型'];
}

/** ブリッジの見本の写し方。胴の端まで伸びるもの（グレッチとリッケンバッカーはどれも）は引き、駒の近くで終わるものは寄る */
const bridgeFocus = (i) => {
  if ([12, 19].includes(i) || [12, 16, 17, 18, 19, 23, 24].includes(parts.gtShape) && i !== 1 && i !== 8) return ['bridge', 0.26, -0.085];
  if ([1, 10, 18].includes(i) || [12, 23, 24].includes(parts.gtShape)) return ['bridge', 0.2, -0.025];
  return ['bridge', [14, 15, 17].includes(i) ? 0.16 : 0.12, i === 15 ? -0.03 : -0.012];
};

/** アームなしを選べない形（ストラト） */
const armOnly = (shape) => shape === 0;
/** 編集画面のテールピースのタブ。標準とほかを1つの欄にまとめる */
const tailBrief = () => tailGroups((build) => brief(build, 'Arm'));
/** テールピースの色とブリッジの欄。show = ブリッジの欄の出し方 */
function tailGroups(show) {
  if (isOff(parts.gtOff, 'Bridge')) return show(() => bridgeGroups('gt'));
  return [swatchGroup('テールピースの色', 'gtTail', [METALS[parts.gtMetal][0], ...METALS.map((m) => m[0])], ['パーツと同じ', ...METALS.map((m) => m[1])]), ...show(() => bridgeGroups('gt'))];
}

/** プリセットのあり・なし（ジャズマスター）、スイッチのあり・なし（ムスタング）。見本は左右のツノが入る幅で写す */
function variationGroup({ presets, presetName }) {
  if (!presets?.includes(parts.gtGuard)) return [];
  return [optionGroup('バリエーション', 'gtGuard', { [presets[0]]: `${presetName}あり`, [presets[1]]: `${presetName}なし` }, ['pickups', 0.27, 0], presets, parts.gtGuard, pickGuardModel)];
}

/** 4弦・5弦（ベース）。見本は、弦の数が分かるヘッドを写す */
function stringGroup(pair) {
  return pair ? [optionGroup('バリエーション', 'baShape', { [pair[0]]: '4弦', [pair[1]]: '5弦' }, ['head', 0.34], pair)] : [];
}

/** 年代の違い（リッケンバッカーのベース）。色や縁も年代の標準になるので、見本はシェイプと同じ標準の姿 */
function versionGroup(versions) {
  if (!versions) return [];
  const group = thumbGroup('バリエーション', 'baShape', Object.fromEntries(versions), (i) => shapeThumb('ba', i), versions.map(([i]) => i));
  group.classList.add('isim-small');
  return [group];
}

let lastGuard = 0; // ジャズマスター・ジャガーで最後に付けていたピックガード。「なし」にしても、「あり」で同じ型へ戻す
/** ジャズマスター・ジャガーのピックガードの欄。型はモデルとバリエーションで選ぶので、付け外しだけを選ぶ */
function modelGuardGroup([full]) {
  lastGuard = parts.gtGuard || lastGuard || full;
  return optionGroup('ピックガード', 'gtGuard', { 0: 'なし', [lastGuard]: 'あり' }, ['body', 0.48], [0, lastGuard], parts.gtGuard, (i) => (i ? pickGuardModel(i) : setParts({ gtGuard: i })), standardOf('gtGuard') ? lastGuard : 0);
}

/* ----- 付け替えられる部品。組み立ての画面からも1つずつ呼ぶ ----- */
/** 今の楽器に付けられるものと、標準の色（guitar_build.js の choices） */
const choicesNow = () => currentObj?.children[0].userData.choices || { pegs: [], bridges: [], nuts: [], plates: [] };
const NONE = -1; // 選択肢の「なし」
/**
 * 「なし」も選べる部品の欄。値は別の項目（Off）に入る
 * part = Off の中の名前、changesOf(番号) = 選んだときに変える項目、focus・looks = 「なし」の見本の写し方（optionThumb と同じ）
 */
function bareGroup(pre, part, title, key, names, imgOf, order, chosen, changesOf, focus, looks, ...rest) {
  const off = `${pre}Off`, bare = isOff(parts[off], part);
  const group = thumbGroup(title, key, { ...names, [NONE]: 'なし' }, (i) => (i === NONE ? optionThumb(off, withOff(0, part, true), focus, looks) : imgOf(i)),
    [...order.slice(0, 1), NONE, ...order.slice(1)], bare ? NONE : chosen, (i) => setParts({ ...(i === NONE ? {} : changesOf(i)), [off]: withOff(parts[off], part, i === NONE) }), ...rest);
  group.classList.add('isim-small');
  return group;
}
function pegGroups(pre) {
  const { pegs, button } = choicesNow();
  if (!pegs.length) return [];
  const [peg, shape] = [`${pre}Peg`, `${pre}PegButton`];
  const back = ['peg', 0.09, 0, Math.PI + 0.5]; // 裏から斜めに写す
  const chosen = pegs.includes(parts[peg]) ? parts[peg] : 0; // ほかの形から引き継いで、このヘッドに付かないものは標準になっている
  const metal = METALS[parts[`${pre}Metal`]][0];
  return [
    bareGroup(pre, 'Peg', 'ペグ', peg, PEG_NAMES[pre], (i) => optionThumb(peg, i, back), pegs, chosen, (i) => ({ [peg]: i }), back, THUMB_KEYS.Peg),
    ...(!isOff(parts[`${pre}Off`], 'Peg') && hasPegButton({ [peg]: chosen }, pre) ? [
      optionGroup('ペグのつまみ', shape, PEG_BUTTON_NAMES[pre], back),
      swatchGroup('ペグのつまみの色', `${pre}PegColor`, [button, metal, ...PEG_COLOR_SWATCHES], PEG_COLOR_NAMES),
    ] : []),
  ];
}
/** ノブの見本の欄。サイコロは1つの見本にまとめ、選ぶと下に目の選択を出す。now = 今の番号（null = まだ付けていない） */
function knobGroup(pre, now, pick) {
  const key = `${pre}Knob`, [first] = DIE_KNOBS, die = DIE_KNOBS.includes(now);
  const group = thumbGroup('ノブ', key, KNOB_NAMES, (i) => optionThumb(key, die && i === first ? now : i, ['knob', 0.05, 0, 0.7]), KNOB_ORDER, die ? first : now, pick, standardOf(key), now);
  group.classList.add('isim-small');
  if (die) group.querySelector('.isim-thumb[aria-pressed="true"]').after(variantButtons(DIE_KNOBS.map((kind, i) => ({ name: String(i + 1), on: now === kind, pick: () => pick(kind) })), 'die', 'サイコロの目'));
  return group;
}
function knobGroups(pre) {
  const { knob, paintKnob } = choicesNow();
  if (!knob) return [];
  return [
    knobGroup(pre, parts[`${pre}Knob`], (i) => setParts({ [`${pre}Knob`]: i })),
    ...(paintKnob ? [knobColorGroup(pre)] : []),
  ];
}
/**
 * 場所ごとに替えられる色の欄。2つ以上あれば、まとめて替えるか、1つずつ替えるかを選ぶ
 * name = KnobColor か Tip、seats = 替えられる場所の番号、seat = 選んでいる場所（-1 は全部）、go(番号) = 場所を選ぶ、at・withSpot = 番号の読み書き（guitar_choice.js）
 */
function spotColorGroup(pre, name, { title, list, names, order = null, count, seats, labels, seat, go, at, withSpot }) {
  const key = pre + name;
  const colors = [...new Set((seat < 0 ? seats : [seat]).map((n) => at(parts, pre, n)))];
  const now = colors.length > 1 ? null : !order || order.includes(colors[0]) ? colors[0] : 0;
  const pick = (i) => setParts(seat < 0 ? { [key]: i } : { [key]: 0, [`${key}s`]: withSpot(parts, pre, count, seat, i) });
  const group = swatchGroup(title, key, list, names, order, () => now, undefined, pick, standardOf(key));
  if (count > 1) pickTabs(group, [[-1, 'すべて'], ...seats.map((n) => [n, labels[n]])], seat, go);
  return group;
}
let [colorSeat, tipSeat] = [-1, -1]; // 色を替えるノブとスイッチ。-1 は全部
/** ノブの色。色の無いノブ（透明・なし）はタブに出さない */
function knobColorGroup(pre) {
  const { knob, metalKnob, knobLooks } = choicesNow();
  const count = Math.min(KNOB_SPOTS, knobLooks.length);
  const seats = knobLooks.slice(0, count).flatMap(({ paint }, n) => (paint ? [n] : []));
  if (!seats.includes(colorSeat)) colorSeat = -1;
  const oil = KNOB_COLOR_NAMES.indexOf('オイルスリック'); // 金属のノブだけ
  const order = KNOB_COLOR_NAMES.map((_, i) => i).filter((i) => i !== oil || (colorSeat < 0 ? metalKnob : knobLooks[colorSeat].metal));
  return spotColorGroup(pre, 'KnobColor', { title: 'ノブの色', list: [knob, ...KNOB_COLOR_SWATCHES], names: KNOB_COLOR_NAMES, order, count, seats, labels: knobNamesOf(parts, pre, count), seat: colorSeat, go: (n) => { colorSeat = n; }, at: knobColorAt, withSpot: knobColorsWith });
}
/** 欄の中で、どれを変えるかを選ぶタブ。list = [値, 名前] */
function pickTabs(group, list, now, pick) {
  group.querySelector('.isim-thumbs, .isim-swatches').before(el('div', { class: 'tabs isim-tabs isim-knob-seats' }, ...list.map(([id, label]) => el('button', {
    type: 'button', class: id === now ? 'tab is-active' : 'tab', 'aria-pressed': String(id === now), text: label, on: { click: () => { pick(id); renderPanel(); } },
  }))));
}
let knobSeat = -1; // 編集画面で替えるノブ。-1 は全部
/** 編集画面のノブの欄。2つ以上あれば、まとめて替えるか、1つずつ替えるかを選ぶ */
function knobSections(pre) {
  const rest = knobGroups(pre).slice(1); // 色
  if (!rest.length && !knobGroups(pre).length) return [];
  const count = Math.min(KNOB_SPOTS, currentObj?.children[0].userData.knobs?.length || 0);
  if (knobSeat >= count) knobSeat = -1;
  const kinds = Array.from({ length: count }, (_, n) => knobAt(parts, pre, n));
  const now = knobSeat >= 0 ? kinds[knobSeat] : parts[`${pre}Knobs`] && new Set(kinds).size > 1 ? null : kinds[0] ?? parts[`${pre}Knob`];
  const pick = (kind) => setParts(knobSeat < 0 ? { [`${pre}Knob`]: kind } : { [`${pre}Knob`]: 0, [`${pre}Knobs`]: knobsWith(parts, pre, count, knobSeat, kind) });
  const [group] = brief(() => [knobGroup(pre, now, pick)], 'Knob');
  if (count > 1) pickTabs(group, [[-1, 'すべて'], ...knobNamesOf(parts, pre, count).map((name, i) => [i, name])], knobSeat, (i) => { knobSeat = i; });
  return [group, ...rest.flatMap((_, n) => brief(() => [knobGroups(pre)[n + 1]], 'Knob'))];
}
const SCREW_NAMES = { neck: 'ネック', peg: 'ペグ', pickup: 'ピックアップ', guard: 'ピックガード', bridge: 'ブリッジ', pin: 'ストラップピン' };
let screwPart = 'all';
/** 編集画面のネジの色の欄。まとめて替えるか、部品を1つ選んで替える */
function screwPicker(pre) {
  const list = SCREW_PARTS.filter((part) => choicesNow().screws?.includes(part));
  if (!list.length) return [];
  if (!list.includes(screwPart)) screwPart = list.length > 1 ? 'all' : list[0];
  const [group] = screwGroups(pre, screwPart);
  if (list.length > 1) pickTabs(group, [['all', 'すべて'], ...list.map((part) => [part, SCREW_NAMES[part]])], screwPart, (part) => { screwPart = part; if (part === 'neck') lookBehind(); });
  return [group];
}
function tipGroups(pre) {
  const { tip, tips } = choicesNow();
  if (!tip) return [];
  const seats = tips.length ? tips.map((_, n) => n) : [0];
  if (!seats.includes(tipSeat)) tipSeat = -1;
  // 2本以上あるのはグレッチだけ。並びは音の切り替え（instrument_sound.js の switchesOf）と同じ
  const group = spotColorGroup(pre, 'Tip', { title: 'スイッチの先', list: [tip, ...TIP_SWATCHES], names: TIP_NAMES, count: seats.length, seats, labels: ['ピックアップ', 'トーン', 'スタンバイ'], seat: tipSeat, go: (n) => { tipSeat = n; }, at: tipAt, withSpot: tipsWith });
  if (tipSeat > 0) group.dataset.seat = tipSeat;
  group.classList.add('isim-zoom-tip'); // 組み立てでは、この欄の間はスイッチの先に寄る
  return [group];
}
/** Fit にまとめた部品の欄。looks = 見本の見え方が変わる項目（THUMB_KEYS と同じ） */
function fitGroup(pre, title, name, names, looks, focus, order = names.map((_, i) => i), after = () => {}) {
  const key = `${pre}Fit`;
  const chosen = fitOf(parts[key], name);
  const current = order.includes(chosen) ? chosen : 0; // ほかの形から引き継いで、この形に付かないものは標準になっている
  const group = thumbGroup(title, key, names, (i) => optionThumb(key, withFit(0, name, i), focus, looks), order, current, (i) => { setParts({ [key]: withFit(parts[key], name, i) }); after(); }, 0, current);
  group.classList.add('isim-small');
  return group;
}
/** ブリッジ。替えられない形は、「なし」と「標準」だけ */
function bridgeGroups(pre) {
  const [off, fit] = [`${pre}Off`, `${pre}Fit`];
  if (pre === 'gt') {
    const all = allowed('gtArm') ? FaceParts.BRIDGES[parts.gtShape] : [];
    const order = [...new Set([...(STANDARD_BRIDGES[parts.gtShape] || []), ...all])].filter((i) => all.includes(i) && (i || !armOnly(parts.gtShape)));
    if (order.length) return [bareGroup(pre, 'Bridge', 'ブリッジ', 'gtArm', bridgeNames(parts.gtShape), (i) => optionThumb('gtArm', i, bridgeFocus(i)), order, parts.gtArm, (i) => ({ gtArm: i }), bridgeFocus(parts.gtArm), [...THUMB_KEYS.Arm, 'Arm'])];
  }
  const looks = ['Color', 'Metal', 'ScrewColor'], focus = pre === 'ba' ? ['bridge', 0.11, -0.01, 0.35] : bridgeFocus(0);
  const { bridges } = choicesNow();
  if (pre === 'ba' && bridges.length) {
    const now = fitOf(parts[fit], 'Bridge'), chosen = bridges.includes(now) ? now : 0;
    return [bareGroup(pre, 'Bridge', 'ブリッジ', fit, BASS_BRIDGE_NAMES, (i) => optionThumb(fit, withFit(0, 'Bridge', i), focus, looks), bridges, chosen, (i) => ({ [fit]: withFit(parts[fit], 'Bridge', i) }), focus, looks, 0, chosen)];
  }
  return [bareGroup(pre, 'Bridge', 'ブリッジ', off, ['標準'], () => optionThumb(off, 0, focus, looks), [0], 0, () => ({}), focus, looks, 0, 0)];
}
/** ブリッジを「テールピース」のタブで選ぶ楽器か。ほかは「パーツ」で選ぶ */
const hasTail = () => instrument === 'gt' && parts.gtShape !== FaceParts.ACOUSTIC;
function nutGroups(pre) {
  const { nuts } = choicesNow();
  return nuts.length ? [fitGroup(pre, 'ナット', 'Nut', NUT_NAMES, ['Neck', 'Head', 'Metal'], ['nut', 0.056, 0, 0.45], nuts)] : [];
}
/** ネックを胴に留める板。ネックをネジで留める形だけ */
function plateGroups(pre) {
  const { plates } = choicesNow();
  return plates.length ? [fitGroup(pre, 'ジョイントプレート', 'Plate', NECK_PLATE_NAMES, ['Color', 'Neck', 'Metal', 'ScrewColor'], ['plate', 0.1, 0, Math.PI], plates, lookBehind)] : [];
}
const pinGroups = (pre) => [fitGroup(pre, 'ストラップピン', 'Pin', PIN_NAMES, ['Color', 'Metal', 'ScrewColor'], ['pin', 0.034, -0.007, 0])];
/** 部品を留めるネジの色の欄。part = guitar_screws.js の SCREW_PARTS か 'all'（今の楽器の全部）。今の楽器にそのネジが無ければ空 */
function screwGroups(pre, part, title = 'ネジの色') {
  const targets = (choicesNow().screws || []).filter((name) => part === 'all' || name === part);
  if (!targets.length) return [];
  const key = `${pre}ScrewColor`;
  const metal = METALS[parts[`${pre}Metal`]][0];
  // まとめて見るときは、全部同じ色のときだけ選ばれた印を付ける
  const of = (v) => { const [first, ...rest] = targets.map((name) => screwColorOf(v, name)); return rest.every((c) => c === first) ? first : -1; };
  return [swatchGroup(title, key, [metal, ...SCREW_SWATCHES], SCREW_COLOR_NAMES, null, of, (i) => targets.reduce((v, name) => withScrewColor(v, name, i), parts[key]))];
}

function partSections(pre) {
  return [
    ...offGroups(['String']), ...modelGroups(pre), ...guardGroups(pre), metalGroup(pre),
    ...pegGroups(pre).flatMap((_, n) => brief(() => [pegGroups(pre)[n]], n ? 'PegButton' : 'Peg')),
    ...knobSections(pre),
    ...tipGroups(pre),
    ...(hasTail() ? [] : brief(() => bridgeGroups(pre), 'Bridge')),
    ...brief(() => nutGroups(pre), 'Nut'),
    ...brief(() => plateGroups(pre), 'Plate'),
    ...pinSection(pre),
    ...screwPicker(pre),
    ...toggleGroup(pre, EXTRAS.map(([name]) => name).filter((name) => name !== 'Line')), // ラインは「柄」の欄
  ];
}

/** 部品を付けない欄。付けないあいだは、その部品の色や形の欄（groups）を出さない */
const OFF_NAMES = { String: '弦', Pin: 'ストラップピン' };
function offGroups(names, groups = []) {
  const key = `${instrument}Off`;
  return [...names.map((name) => {
    const input = el('input', { type: 'checkbox' });
    input.checked = isOff(parts[key], name);
    input.addEventListener('change', () => setParts({ [key]: withOff(parts[key], name, input.checked) }));
    return el('section', { class: 'isim-group' }, el('h2', { class: 'isim-group__title', text: OFF_NAMES[name] }), el('div', { class: 'isim-toggles' }, el('label', { class: 'isim-toggle' }, input, el('span', { text: 'なし' }))));
  }), ...(names.length === 1 && isOff(parts[key], names[0]) ? [] : groups)];
}

/** ストラップピンの欄。「なし」の切り替えは見出しの横に置く */
function pinSection(pre) {
  const [none, group] = offGroups(['Pin'], brief(() => pinGroups(pre), 'Pin'));
  if (!group) return [none];
  group.querySelector('.isim-group__title').replaceWith(el('div', { class: 'isim-group__head' }, group.querySelector('.isim-group__title').cloneNode(true), none.querySelector('.isim-toggles')));
  return [group];
}

/** 付け外しだけの部品 */
const EXTRAS = [['Line', 'ライン'], ['FHole', 'f字孔'], ['Rest', 'フィンガーレスト'], ['Fence', 'ピックアップフェンス'], ['Wrap', 'フレットラップ'], ['Lid', '裏蓋']];
function toggleGroup(pre, wanted) {
  const toggles = EXTRAS.filter(([name]) => wanted.includes(name) && FaceParts.FIELDS[pre + name] && allowed(pre + name))
    .map(([name, label]) => partToggle(pre + name, label, name === 'Lid' ? lookBehind : undefined));
  return toggles.length ? [el('section', { class: 'isim-group' }, el('h2', { class: 'isim-group__title', text: '仕上げ・装備' }), el('div', { class: 'isim-toggles' }, ...toggles))] : [];
}

/** 「柄」の欄。線の下の布袋柄とラインは、上の杢と重ねて付けられる。none = 杢を「なし」にしたときの木目 */
function patternGroups(pre, none = woodGrainOf(pre)) {
  const key = `${pre}Grain`;
  const grain = parts[key];
  const figure = FaceParts.WOOD_GRAINS.includes(grain) ? 0 : grain;
  const standard = FaceParts.WOOD_GRAINS.includes(standardOf(key)) ? 0 : standardOf(key);
  const group = thumbGroup('柄', key, GRAIN_NAMES, (i) => grainThumb(key, i), [0, ...GRAIN_ORDER.filter((i) => i && !FaceParts.WOOD_GRAINS.includes(i))], figure, (i) => setParts({ [key]: i || none }), standard);
  group.classList.add('isim-grains');
  addPlaces(pre, group, key);
  const overlays = [['Hotei', '布袋柄'], ['Line', 'ライン']].filter(([name]) => allowed(pre + name)).map(([name, label]) => {
    const on = Boolean(parts[pre + name]);
    return el('button', {
      type: 'button', class: 'isim-thumb', 'data-pick': name, 'aria-pressed': String(on),
      on: { click: () => setParts({ [pre + name]: on ? 0 : 1 }) },
    }, renderer ? optionThumb(pre + name, 1, ['body', 0.48]) : null, el('span', { text: label }));
  });
  group.append(el('hr', { class: 'isim-divider' }), el('div', { class: 'isim-thumbs' }, ...overlays));
  return [group, ...(grain || parts[`${pre}Hotei`] ? [depthGroup(pre)] : [])];
}
/** 「柄」を「なし」にしたときの木目。木の色の胴は木目を戻し、ほかは形の標準の木目（杢なら何も付けない） */
function woodGrainOf(pre) {
  const wood = WOODS.find((w) => w.color === parts[`${pre}Color`]);
  const standard = standardOf(`${pre}Grain`);
  if (wood && FaceParts.WOOD_GRAINS.includes(parts[`${pre}Grain`])) return parts[`${pre}Grain`]; // 板目はそのまま
  return wood?.grain ?? (FaceParts.WOOD_GRAINS.includes(standard) ? standard : 0);
}

const guardsNow = (pre) => guardChoices(FaceParts, pre, parts[`${pre}Shape`]);
/** 同じ形の中の違い（プリセット・弦の数・年代） */
const modelGroups = (pre) => [
  ...variationGroup(guardsNow(pre)),
  ...stringGroup(stringPairOf(pre, parts[`${pre}Shape`])),
  ...versionGroup(versionsOf(pre, parts[`${pre}Shape`])),
];
function guardGroups(pre) {
  const guard = guardsNow(pre);
  return !guard.order.length ? [] : [
    guard.presets && parts.gtShape === 3 ? modelGuardGroup(guard.presets) : optionGroup('ピックガード', `${pre}Guard`, guard.names, ['body', 0.48], guard.order, guard.modelOf(parts[`${pre}Guard`])),
    swatchGroup('ピックガードの色', `${pre}GuardColor`, guardSwatches(parts[`${pre}Metal`]), PICKGUARD_NAMES, PICKGUARD_ORDER),
  ];
}
const HARDWARE_NAMES = { bridge: 'ブリッジ', tail: 'テールピース', pickup: 'ピックアップ', peg: 'ペグ', nut: 'ナット', switch: 'スイッチ', jack: 'ジャック', guard: 'プレート', plate: 'ジョイントプレート', pin: 'ストラップピン' };
let metalPart = 'all';
/** パーツの色の欄。まとめて替えるか、今の楽器にある部品を1つ選んで替える */
function metalGroup(pre) {
  const present = choicesNow().metals || [];
  const list = Object.keys(HARDWARE_NAMES).filter((part) => present.includes(part));
  if (!list.includes(metalPart)) metalPart = 'all';
  const key = `${pre}Metal`;
  const all = parts[key], many = `${pre}Metals`, tail = pre === 'gt' ? parts.gtTail : 0;
  const colorOf = (part) => (part !== 'tail' && hardwareOf(parts[many], part) ? hardwareOf(parts[many], part) - 1 : ['tail', 'bridge'].includes(part) && tail ? tail - 1 : all);
  const digit = (i) => (i === all ? 0 : i + 1);
  const choose = (i) => {
    if (metalPart === 'all') return setParts({ [key]: i, [many]: 0, ...(pre === 'gt' && { gtTail: 0 }) });
    if (metalPart !== 'tail') return setParts({ [many]: withHardware(parts[many], metalPart, i + 1) });
    // 駒の色はそのまま、テールピースだけを替える
    const keep = list.includes('bridge') ? { [many]: withHardware(parts[many], 'bridge', colorOf('bridge') + 1) } : {};
    return setParts({ ...keep, gtTail: digit(i) });
  };
  const of = () => (metalPart === 'all' ? (parts[many] || tail ? -1 : all) : colorOf(metalPart));
  const group = swatchGroup('パーツの色', key, METALS.map((m) => m[0]), METALS.map((m) => m[1]), null, of, undefined, choose, metalPart === 'all' ? standardOf(key) : null);
  if (list.length > 1) pickTabs(group, [['all', 'すべて'], ...list.map((part) => [part, HARDWARE_NAMES[part]])], metalPart, (part) => { metalPart = part; if (part === 'plate') lookBehind(); });
  return group;
}

/* ----- 楽器工房の工程（instrument_steps.js）に渡す欄 ----- */
const stepGroups = {
  shape() {
    const group = shapeGroup('シェイプ', `${instrument}Shape`);
    group.firstChild.replaceWith(el('div', { class: 'isim-group__head' }, group.firstChild.cloneNode(true), tabsEl, leftyToggle())); // ギターかベースかも、ここで選ぶ
    return group;
  },
  models: () => modelGroups(instrument),
  /** 胴の木材。list = [{ name, color, grain }]。flat = 板目にしているか */
  woods(title, list, order, current, pick, flat, pickFlat) {
    const key = `${instrument}Grain`;
    const group = thumbGroup(title, key, list.map((w) => w.name), (i) => {
      const color = new THREE.Color(FaceParts.INSTRUMENT_COLORS[list[i].color]);
      return thumbImg(`grain:${list[i].grain}:1:${color.getHexString()}`, () => drawGrain(list[i].grain, 1, color));
    }, order, current, pick, null);
    group.classList.add('isim-grains');
    const input = el('input', { type: 'checkbox', checked: flat ? '' : null, on: { change: () => pickFlat(input.checked) } });
    group.append(el('div', { class: 'isim-toggles', role: 'group' }, el('label', { class: 'isim-toggle' }, input, el('span', { text: '板目' }))));
    return group;
  },
  /** ネックと指板の木材。木目の見本と木の名前のカードで選ぶ */
  neckWoods: (current, pick) => [
    boardThumbs('ネックの木材', `${instrument}Wood`, NECK_WOOD_NAMES, NECK_WOOD_ORDER, FaceParts.NECK_COLORS, (hex, i) => neckKindOf(i, hex), woodCuts(parts, instrument).neck, current, pick),
    neckGroups(instrument).neck[1],
  ],
  boardWoods: () => [
    boardThumbs('指板の木材', `${instrument}Neck`, BOARD_WOOD_NAMES, BOARD_WOOD_ORDER, FaceParts.BOARD_COLORS, (hex, i) => BOARD_KINDS[i] ?? NECK_KIND, woodCuts(parts, instrument).board),
    neckGroups(instrument).board[1],
  ],
  /** 組み立てでは、色と種類を1枚のカードにまとめる */
  bind: () => {
    const [group, types] = bodyGroups(instrument).bind;
    if (types) group.append(types.querySelector('.isim-thumbs'));
    return [group];
  },
  /** 磨いたあとの加工。ラメは塗るときに混ぜるので、glitter で別に選ぶ */
  age: () => [optionGroup('加工', `${instrument}Age`, AGE_NAMES, ['body', 0.48], AGE_ORDER.filter((i) => i !== GLITTER))],
  glitter: () => optionGroup('ラメ', `${instrument}Age`, AGE_NAMES, ['body', 0.48], [0, GLITTER]),
  board: () => neckGroups(instrument).board,
  inlay: () => neckGroups(instrument).inlay,
  fret: () => neckGroups(instrument).fret,
  neckPaint: (necksOf, bare) => neckPaint(instrument, necksOf, bare),
  neckFinish: () => neckGroups(instrument).finish,
  screws: (part) => screwGroups(instrument, part),
  /** 塗装。bare = 胴の木材、paint(色)・strip() = 塗る・塗装なしに戻す、necks = 一緒に塗るネックの色（別々に塗る形は null） */
  paint({ painted, bare, paint, strip, necks, bareNeck, keepGrain }) {
    const pre = instrument;
    const { finish } = bodyGroups(pre);
    const key = `${pre}Color`;
    const color = swatchGroup('色', key, instrumentColorSwatches(colorList(key), true), INSTRUMENT_COLOR_NAMES, instrumentColorOrder(colorList(key).length), (v) => (painted ? v : null), undefined, paint);
    const none = el('button', { type: 'button', class: 'isim-swatch isim-swatch--bare', 'aria-label': '色: 塗装なし', 'aria-pressed': String(!painted), on: { click: strip } },
      el('span', { class: 'isim-swatch__dot isim-swatch__dot--bare', style: `background-color:${FaceParts.INSTRUMENT_COLORS[bare.color]}` }), '塗装なし');
    color.querySelector('.isim-swatches').prepend(none);
    color.firstChild.replaceWith(el('div', { class: 'isim-group__head' }, color.firstChild.cloneNode(true), ...metallicToggles(pre, painted), ...(painted ? [grainToggle(pre, keepGrain)] : []))); // 塗る前は木目のまま
    const neck = necks && neckGroups(pre, necks);
    for (const group of finish) group.classList.add('isim-glance'); // 艶は、光が映る角度から見る
    return [color, ...(pre === 'gt' && parts.gtShape === 9 ? [backColorGroup()] : []), stepGroups.glitter(), ...finish, ...(neck ? [neckPaint(pre, necks, bareNeck), ...neck.finish] : [])];
  },
  pegs: () => pegGroups(instrument),
  metal: () => metalGroup(instrument),
  /** 組み立ては、フロントの次にピックアップのネジの欄を置く */
  pickups() {
    const list = pickupGroups();
    // ネジの欄は、付いている最初のピックアップの後に出す（フロントが「なし」なら飛ばす）
    const choices = pickupChoices(parts, instrument, FaceParts);
    const at = choices.findIndex(([key, , names]) => names[parts[key]] !== 'なし');
    const screws = at < 0 ? [] : screwGroups(instrument, 'pickup', `${choices[at][1]}ピックアップのネジ`);
    for (const group of screws) group.classList.add('isim-pickup-screws');
    list.splice(at + 1, 0, ...screws);
    return list;
  },
  hasGuard: () => guardsNow(instrument).order.length > 0,
  guards: () => guardGroups(instrument),
  nut: () => nutGroups(instrument),
  plate: () => plateGroups(instrument),
  bridge: () => (hasTail() ? tailGroups((build) => build()).reverse() : bridgeGroups(instrument)),
  knobs: () => [...knobGroups(instrument), ...tipGroups(instrument)],
  /** n か所目のノブ。placed = もう付けた、pick(番号) = 付ける */
  knobAt(n, placed, pick) {
    return knobGroup(instrument, placed ? knobAt(parts, instrument, n) : null, pick);
  },
  pins: () => offGroups(['Pin'], pinGroups(instrument)),
  stickers: () => [stickerGroup()],
  strings: () => offGroups(['String']),
  /** 完成。again = もう一度最初から */
  done: (again) => el('section', { class: 'isim-group' },
    el('h2', { class: 'isim-group__title', text: '完成' }),
    el('div', { class: 'isim-done' },
      favBtn && galleryButton(),
      el('button', { type: 'button', class: 'btn', on: { click: () => root.querySelector('[data-act="png"]').click() } }, el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: 'download' }), '画像を保存'),
      el('button', { type: 'button', class: 'btn', on: { click: again } }, el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: 'restart_alt' }), '最初から'))),
  toggles: (names) => toggleGroup(instrument, names),
  patterns: (none) => patternGroups(instrument, none),
};

/** 編集中の楽器をまとめて取り出す・入れ替える */
const packed = () => ({ instrument, section, parts, lefty: { ...lefty }, touched: [...touched], stickers: stickers ? { gt: stickers.list('gt'), ba: stickers.list('ba') } : null });
function unpack(saved) {
  if (INSTRUMENTS.some(([id]) => id === saved.instrument)) instrument = saved.instrument;
  if (SECTIONS.some(([id]) => id === saved.section)) section = saved.section;
  parts = FaceParts.normalize(saved.parts);
  for (const kind of Object.keys(lefty)) lefty[kind] = Boolean(saved.lefty?.[kind]);
  touched.clear();
  if (Array.isArray(saved.touched)) for (const key of saved.touched) touched.add(key);
  if (stickers && saved.stickers) for (const kind of ['gt', 'ba']) stickers.load(kind, saved.stickers[kind]);
}

function startSteps() {
  steps = createSteps({
    el,
    stepsEl: root.querySelector('[data-steps]'),
    navEl: root.querySelector('[data-step-nav]'),
    sim: {
      canvas: renderer.domElement, panel: panelEl, render, look: lookAt, here, home: setHome, groups: stepGroups, standard: standardParts, setParts, pack: packed, unpack,
      kind: () => instrument,
      setKind: (kind) => { instrument = kind; },
      parts: () => parts,
      object: () => currentObj,
      behind: () => Math.cos(orbit.yaw) < 0,
      project: (v) => v.project(camera),
      /** 今の種類だけを、渡した中身に入れ替える（最初から） */
      clear(changes) {
        lefty[instrument] = false;
        stickers.load(instrument, []);
        setParts(changes, false);
      },
      /** mode = 組み立てと普段の編集を切り替えた */
      redraw(mode = false) {
        if (mode) {
          root.classList.toggle('is-making', steps.on);
          renderTabs();
          rebuildMesh();
          if (!steps.on) {
            baseOrbit.yaw = 0.25;
            baseOrbit.pitch = pitchOf(instrument);
            home.set(0, 0, 0);
            resetView();
          }
        }
        renderPanel();
      },
    },
  });
}

/* ----- 回転・移動・拡大縮小 ----- */
// 回転: 1本指・左ドラッグ。移動: 2本指・右ドラッグ・ホイールボタンのドラッグ・Shift+ドラッグ。拡大縮小: ピンチ・ホイール
const pointers = new Map();
let lastPinch = 0;
let pinched = false; // 2本指にしたら、全部の指が離れるまで回転させない
const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
let dragged = null; // 動かしているステッカー
/**
 * 操作の切り替え。ビューは回す・拡大・移動だけ。プレイは弦・つまみ・切り替え・アームに触れる（楽器の上をなぞっても回らない）。
 * ステッカー編集は、1枚でも貼ってあるときだけある（楽器工房では仕上げの間だけ）。「ステッカー」の欄を開くと自動で切り替わる。全画面には無い
 */
const MODES = { view: 'ビュー', play: 'プレイ', sticker: 'ステッカー編集' };
const MODE_ICONS = { view: 'visibility', play: 'touch_app', sticker: 'edit' };
let mode = 'view';
let pasting = false; // ステッカーの編集中か
const stickable = () => canStick() && !stageEl.classList.contains('is-full') && (!steps?.on || Boolean(steps.stickable)) && Boolean(stickers?.list(instrument).length);
/** ステッカーの編集を始めたら切り替え、終えたらビューに戻す */
function matchMode() {
  const can = stickable(), now = can && Boolean(steps?.on || section === 'sticker');
  const changed = now !== pasting;
  pasting = now;
  if (changed && (now || mode === 'sticker')) setMode(now ? 'sticker' : 'view');
  else if (!can && mode === 'sticker') setMode('view');
}
const modeBtn = root.querySelector('[data-act="mode"]');
const modePop = root.querySelector('[data-mode-pop]');
let popTimer = 0;
function setMode(next) {
  mode = next;
  playing = next === 'play';
  if (playing) player.warm();
  if (next !== 'sticker' && stickers?.selected) { stickers.select(null); renderPanel(); } // 枠は編集の間だけ
  modeBtn.dataset.mode = next;
  modeBtn.setAttribute('aria-label', `モード: ${MODES[next]}`);
  modeBtn.title = `モード: ${MODES[next]}`;
  modeBtn.querySelector('.icon').textContent = MODE_ICONS[next];
  showFloat();
  modePop.textContent = MODES[next];
  modePop.hidden = false;
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { modePop.hidden = true; }, 1200);
  dragged = null;
}
stageEl.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button, .isim-float')) return;
  const panning = e.button === 1 || e.button === 2 || e.shiftKey;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, pan: panning, still: Boolean(playing && player.strings() && Math.cos(orbit.yaw) > 0 && touchAt(e)) });
  stageEl.setPointerCapture(e.pointerId);
  // ステッカーを押したら選び、そのまま動かせる。2本目の指が来たら移動と拡大縮小にする
  dragged = null;
  if (pointers.size > 1) pinched = true;
  if (pointers.size === 2) lastPinch = spread(); // 最初の間隔を持っておかないと、2本指の移動で大きさが少し変わる
  if (mode === 'sticker' && !(steps?.on && steps.skip()) && pointers.size === 1 && !panning) {
    const at = touchAt(e);
    const hit = at && stickers.hit(at);
    if (hit) dragged = { sticker: hit, dx: hit.x - at.x, dy: hit.y - at.y };
    if (hit !== stickers.selected) {
      stickers.select(hit);
      renderPanel();
    }
  }
});
stageEl.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  holdThumbs();
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const d = spread();
    if (lastPinch > 0 && d > 0) zoomTo(orbit.dist * (lastPinch / d));
    lastPinch = d;
    pan(dx / 2, dy / 2); // 動いたのは片方の指なので、2本の中点の移動はその半分
  } else if (dragged) {
    const at = touchAt(e);
    // 表・裏の中で動かす間は、つかんだ所のずれを保つ。側面は指の所に置く
    const flat = at && !at.side && !dragged.sticker.side;
    // 表と裏のステッカーは、側面へ引くと縁で折れて続く
    const wrap = at?.side && !dragged.sticker.side && unfold(at, dragged.sticker.back);
    if (at) stickers.change(flat ? { x: at.x + dragged.dx, y: at.y + dragged.dy, back: at.back } : wrap ? { x: wrap[0], y: wrap[1] } : at, false);
    if (at && !flat) dragged.dx = dragged.dy = 0;
    return;
  } else if (prev.pan) {
    pan(dx, dy);
  } else if (!pinched && !prev.still) {
    orbit.yaw -= dx * 0.01;
    target.applyAxisAngle(camera.up, -dx * 0.01); // 移動したあとも、横回転の軸は楽器の中心のまま
    orbit.pitch = Math.max(-1.2, Math.min(1.2, orbit.pitch + dy * 0.01));
  }
  render();
});
const release = (e) => { if (dragged) { stickers.change({}); dragged = null; } pointers.delete(e.pointerId); if (pointers.size < 2) lastPinch = 0; if (!pointers.size) pinched = false; };
/** ほとんど動かさずに離したら、3D の上を押したことにする（工房でノブの付く所を選ぶ） */
function tapped(e) {
  const press = pointers.get(e.pointerId);
  if (!steps?.on || !renderer || !press || pinched || Math.hypot(e.clientX - press.from.x, e.clientY - press.from.y) > 8) return;
  const box = renderer.domElement.getBoundingClientRect();
  steps.tap({ x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2 }, { w: box.width, h: box.height });
}
stageEl.addEventListener('pointerup', tapped);
stageEl.addEventListener('pointerup', release);
stageEl.addEventListener('pointercancel', release);
stageEl.addEventListener('contextmenu', (e) => e.preventDefault()); // 右ドラッグと長押しでメニューを出さない
stageEl.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // ホイールボタンの自動スクロールを止める
stageEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  holdThumbs();
  zoomTo(orbit.dist * (e.deltaY > 0 ? 1.12 : 0.89));
  render();
}, { passive: false });

/* ----- スマホの小窓 ----- */
const narrow = matchMedia('(max-width: 899px)'); // instrument_sim.css の小窓と同じ幅
const FOLD_KEY = 'isim-mini-folded';
let folded = false;
try { folded = localStorage.getItem(FOLD_KEY) === '1'; } catch { /* 覚えられない環境では開いた状態 */ }

function renderFold() {
  stageEl.classList.toggle('is-folded', folded);
  const label = folded ? 'プレビューを開く' : 'プレビューをたたむ';
  foldBtn.setAttribute('aria-expanded', String(!folded));
  foldBtn.setAttribute('aria-label', label);
  foldBtn.title = label;
  foldBtn.querySelector('.icon').textContent = folded ? 'preview' : 'keyboard_arrow_up';
}

let miniWanted = false;
/** 小窓の出し入れ。右から流して出し、流して消す。now は動かさずにすぐ戻す */
function setMini(on, now = false) {
  if (miniWanted === on && !now) return;
  miniWanted = on;
  motion.settle(stageEl);
  if (on) {
    if (!stageEl.classList.contains('is-mini')) {
      slotEl.style.height = `${stageEl.offsetHeight}px`; // 小窓にする前の高さを残して、下の項目が動かないようにする
      stageEl.classList.add('is-mini');
    }
    motion.slide(stageEl, { x: 40 });
    return;
  }
  const restore = () => {
    if (miniWanted) return; // 消している間にまた小窓になった
    motion.settle(stageEl);
    slotEl.style.height = '';
    stageEl.classList.remove('is-mini');
  };
  if (now || !stageEl.classList.contains('is-mini')) restore();
  else motion.slide(stageEl, { x: 40, out: true }).then(restore);
}

// ステージの下端がヘッダーの下 120px より上に出たら小窓にする
new IntersectionObserver(([entry]) => setMini(!WORKSHOP && narrow.matches && !entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: '-180px 0px 0px 0px' }).observe(slotEl);
narrow.addEventListener('change', () => { if (!narrow.matches) setMini(false, true); });
renderFold();

/* ----- 全画面 ----- */
// 画面いっぱいに広げるのは CSS（iPhone は要素の全画面表示ができない）。できる端末ではブラウザのバーも隠し、戻る操作で閉じる
function setFull(on) {
  if (stageEl.classList.contains('is-full') === on) return;
  stageEl.classList.toggle('is-full', on);
  matchMode();
  document.documentElement.classList.toggle('isim-full', on);
  const label = on ? '全画面を終了' : '全画面';
  fullBtn.setAttribute('aria-pressed', String(on));
  fullBtn.setAttribute('aria-label', label);
  fullBtn.title = label;
  fullBtn.querySelector('.icon').textContent = on ? 'fullscreen_exit' : 'fullscreen';
  if (on) stageEl.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setFull(false); });

looksEl.addEventListener('click', (e) => {
  const look = e.target.closest('[data-look]')?.dataset.look;
  if (!look) return;
  looks[look] = !looks[look];
  realLook?.set(mainScene, looks);
  renderLooks();
  render();
});

function showSound() {
  soundBtn.setAttribute('aria-pressed', String(sound.on));
  soundBtn.classList.toggle('is-active', sound.on);
  soundBtn.querySelector('.icon').textContent = sound.on ? 'volume_up' : 'volume_off';
}
showSound();
root.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'reset') resetView();
  if (act === 'zoom-in') { zoomTo(orbit.dist / 1.25); render(); }
  if (act === 'zoom-out') { zoomTo(orbit.dist * 1.25); render(); }
  if (act === 'play') player.demo();
  if (act === 'xray') {
    seeing = !seeing; // 切り替えても視点（場所・ズーム）は動かさない
    rebuildMesh();
  }
  if (act === 'random') randomize();
  if (act === 'sound') { sound.on = !sound.on; sound.wake(); showSound(); }
  if (act === 'png') savePng();
  if (act === 'fold') {
    folded = !folded;
    try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch { /* 同上 */ }
    renderFold();
    motion.settle(stageEl);
    motion.slide(stageEl, { x: 24 });
  }
  if (act === 'full') setFull(!stageEl.classList.contains('is-full'));
  if (act === 'favorite') toggleFavorite();
  if (act === 'mode') { const all = [...(stickable() ? ['sticker'] : []), 'view', 'play']; setMode(all[(all.indexOf(mode) + 1) % all.length]); }
});

new ResizeObserver(resize).observe(stageEl);

/* ----- 編集中の楽器 ----- */
// ページを離れても続きから始められるように、この端末に覚えておく（ステッカーは instrument_stickers.js が保存する）
const STATE_KEY = 'isim-state';
let saved = false; // このページで1度は保存したか

function saveState() {
  try {
    const now = steps ? packed() : { instrument, section, parts, lefty, touched: [...touched] };
    const last = JSON.parse(localStorage.getItem(STATE_KEY));
    let next = steps ? steps.save(now) : { ...now, making: false, draft: last?.draft, build: last?.build };
    // 別のタブの楽器工房（シミュレーター）が後から保存していたら、そちらの分は新しい方を残す
    if (steps && saved && last && Boolean(last.making) !== WORKSHOP) next = WORKSHOP ? { ...last, making: true, draft: next.draft, build: next.build } : { ...next, draft: last.draft, build: last.build };
    localStorage.setItem(STATE_KEY, JSON.stringify(next));
    saved = true;
  } catch { /* 覚えられない環境では毎回ノーマル仕様 */ }
}

function restoreState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STATE_KEY)); } catch { /* 読めなければ初めの楽器のまま */ }
  if (!saved?.parts) return;
  // ステッカーは instrument_stickers.js が今の楽器の分を覚えているので、ここでは戻さない
  const draft = steps?.restore(saved);
  unpack({ ...(draft || saved), stickers: null });
  root.classList.toggle('is-making', Boolean(steps?.on));
}

/** ギャラリーの「編集」で渡された楽器を開く。マイギャラリーからなら上書きもできる */
function openCopy() {
  let copy = null;
  try {
    copy = JSON.parse(sessionStorage.getItem('isim-copy'));
    sessionStorage.removeItem('isim-copy');
  } catch { /* 読めなければ初めの楽器のまま */ }
  if (!copy?.parts || !INSTRUMENTS.some(([id]) => id === copy.kind)) {
    try { setEditing(JSON.parse(sessionStorage.getItem(EDIT_KEY))); } catch { /* 読めなければ編集中にしない */ }
    return;
  }
  applyFavorite(copy);
  const saved = copy.mine ? favorites.find((f) => sameCombo(f, currentCombo())) : null;
  setEditing({ kind: copy.kind, parts: saved?.parts ?? null });
  orbit.dist = baseOrbit.dist;
  render();
}

// 楽器工房は、ページの上の部分と下のナビを除いた残りの高さに、楽器とカードを収める（instrument_sim.css）
if (WORKSHOP) {
  document.documentElement.classList.add('is-workshop');
  const fit = () => {
    const nav = document.querySelector('.nav'); // スマホは画面の下に固定されている
    root.style.setProperty('--isim-top', `${Math.round(root.getBoundingClientRect().top + scrollY)}px`);
    root.style.setProperty('--isim-bottom', `${nav && getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0}px`);
  };
  fit();
  addEventListener('resize', fit);
}

if (initThree()) {
  startSteps();
  restoreState();
  if (steps.on !== WORKSHOP) { // 前に開いていたのが、もう一方のページ
    steps.toggle();
    saveState();
  } else {
    renderTabs();
    rebuildMesh();
  }
  if (steps.on) steps.enter();
  else orbit.dist = baseOrbit.dist;
  render();
  renderPanel();
  renderFavorites();
  if (!WORKSHOP) openCopy();
  showStartHints();
} else {
  restoreState();
  if (section === 'sticker') section = 'shape'; // 3D が出ないとステッカーは使えない
  renderTabs();
  rebuildMesh(); // 3D が無くても、音は鳴らせる
  renderPanel();
  renderFavorites();
}
