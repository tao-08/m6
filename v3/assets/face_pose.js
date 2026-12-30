/*
 * =====================================================================
 *  assets/face_pose.js — アビーコレクションの姿勢と動き
 * =====================================================================
 *  持ち物は体の座標（person.held）に置き、同じ点へ手を伸ばすので、手と物がずれない。
 *  床に置く物は person.group に置く（大きさは変えない）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { V, PI, clamp, lerp } from './face_shapes.js';
import { BODY_SCALE, NECK, REST, WRIST } from './face_model.js';
import * as Items from './face_items.js';

export const STRIDE = 0.37 * BODY_SCALE; // 歩くとき、位相が π 進む間に前へ出る距離（足が地面ですべらない）
export const SEAT = 0.22;                // 低いいす（ベンチ）の座面の高さ

/** 口の前の点（大きさ1の体の座標） */
function mouthAt(person) {
  person.group.updateMatrixWorld(true);
  const at = V(0, 1.019 - person.parts.mouthY * 0.017 - NECK, 0.43);
  return person.body.worldToLocal(person.bones.head.localToWorld(at)).divideScalar(person.k);
}

const q = new THREE.Quaternion();
/** 手首を target（大きさ1の体の座標）へ持っていく。ひじは外の下へ曲がる */
function reach(person, side, target) {
  const s = side === 'L' ? -1 : 1;
  const S = REST[`arm${side}`];
  const upper = REST[`fore${side}`].clone().sub(S);
  const lower = WRIST[side].clone().sub(REST[`fore${side}`]);
  const a = upper.length();
  const c = lower.length();
  const to = target.clone().sub(S);
  const d = clamp(to.length(), Math.abs(a - c) + 0.001, a + c - 0.001);
  to.normalize();
  const along = (a * a - c * c + d * d) / (2 * d);
  const bend = V(s, -0.7, -0.35).addScaledVector(to, -V(s, -0.7, -0.35).dot(to)).normalize();
  const elbow = to.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
  const hand = to.clone().multiplyScalar(d);
  const arm = person.bones[`arm${side}`];
  arm.quaternion.setFromUnitVectors(upper.normalize(), elbow.clone().normalize());
  person.bones[`fore${side}`].quaternion.setFromUnitVectors(lower.normalize(), hand.sub(elbow).normalize().applyQuaternion(q.copy(arm.quaternion).invert()));
}

/** その人の持ち物。初めて使うときに作る。parent = held（体といっしょに動く）| group（床に置く）| 骨の名前 */
function show(person, key, make, parent = 'held') {
  let m = person.props[key];
  if (!m) {
    m = person.props[key] = make();
    const at = parent === 'held' ? person.held : parent === 'group' ? person.group : person.bones[parent];
    at.add(m);
  }
  m.visible = true;
  return m;
}
/** 人の持ち物を捨てる */
export function disposeProps(person) {
  for (const m of Object.values(person.props)) if (!m.isSprite) Items.disposeItem(m); else m.removeFromParent();
  person.props = {};
}

/** 口へ運ぶ動き（0 = 手元、1 = 口の前） */
const biteAt = (t) => clamp(Math.sin(t * 2) * 1.8, 0, 1);

/** 手に持つ紅茶は、小さく見えないように大きくする */
function heldTea() {
  const cup = Items.createTea(false);
  cup.scale.setScalar(1.7);
  return cup;
}

/* ----- 食べる・飲む。座っていても立っていても使う ----- */
function eat(person, what, t, o) {
  const bite = biteAt(t);
  const k = person.bones;
  if (what === 'soup' || what === 'gyoza') { // 丼は置いたまま。れんげか箸を口へ運ぶ
    const bowl = V(-0.17, 0.57, 0.34);
    const dish = show(person, 'ramen', Items.createRamen);
    dish.position.copy(bowl);
    dish.scale.setScalar(o.bowl || 1);
    reach(person, 'L', bowl.clone().add(V(-0.07, -0.05, -0.04)));
    const from = what === 'soup' ? bowl.clone().add(V(0.05, 0.13, 0)) : V(0.16, 0.6, 0.36);
    const at = from.clone().lerp(mouthAt(person).add(V(0.02, -0.02, 0.04)), bite);
    reach(person, 'R', at.clone().add(V(0.09, -0.04, -0.03)));
    show(person, what, what === 'soup' ? Items.createRenge : Items.createGyoza).position.copy(at);
    if (what === 'gyoza') show(person, 'plate', Items.createGyozaPlate).position.set(0.18, 0.55, 0.36);
    return bite > 0.95 ? 'smile' : o.mood;
  }
  if (what === 'cake' || what === 'ramen') {
    const noodle = what === 'ramen';
    k.head.rotation.x += bite * 0.16;
    const plate = V(-0.17, noodle ? 0.57 : 0.6, 0.34);
    const dish = show(person, what, noodle ? Items.createRamen : Items.createCake);
    dish.position.copy(plate);
    dish.scale.setScalar(noodle ? o.bowl || 1 : 1);
    reach(person, 'L', plate.clone().add(V(-0.07, -0.05, -0.04)));
    const hand = V(0.07, 0.69, 0.37).lerp(V(0.2, 0.82, 0.38), bite);
    const tip = plate.clone().add(V(0.04, 0.13, 0)).lerp(mouthAt(person), bite);
    reach(person, 'R', hand);
    const tool = show(person, noodle ? 'chopsticks' : 'fork', noodle ? Items.createChopsticks : Items.createFork);
    tool.position.copy(hand).add(V(0, -0.03, 0.04));
    tool.scale.set(1, tip.distanceTo(tool.position), 1);
    tool.quaternion.setFromUnitVectors(V(0, 1, 0), tip.sub(tool.position).normalize());
    return bite > 0.95 ? 'smile' : o.mood;
  }
  const drop = { ice: -0.2, coffee: -0.07, tea: -0.06, onigiri: -0.03, sandwich: -0.03 }[what];
  const at = V(0.17, 0.62, 0.3).lerp(mouthAt(person).add(V(0.02, drop, 0.05)), bite);
  reach(person, 'R', at.clone().add(V(0.03, -0.02, -0.04)));
  const make = { ice: Items.createIce, coffee: Items.createCoffee, tea: heldTea, onigiri: Items.createOnigiri, sandwich: Items.createSandwich }[what];
  show(person, what, make).position.copy(at);
  return bite > 0.95 ? 'smile' : o.mood;
}

/** 手に持つギター・ベースの大きさ */
const HOLD = 1.2;
/** ギター・ベースを抱える。弦をはじく手と、ネックを押さえる手を、その楽器の形に合わせる */
function strings(person, bass, t) {
  const m = show(person, bass ? 'ba' : 'gt', () => (bass ? Items.createBass : Items.createGuitar)(person.parts, person.detail));
  const tilt = 1.08;
  m.scale.setScalar(HOLD);
  const { grip, strum, back } = m.userData;
  const at = V(-0.02, 0.53, 0.178 + back * HOLD); // 厚い胴でも体にめり込まない
  const front = m.userData.front * HOLD;
  m.position.copy(at);
  m.rotation.set(0, 0, -tilt);
  const along = (d, z) => at.clone().add(V(Math.sin(tilt) * d, Math.cos(tilt) * d, z));
  const beat = Math.sin(t * (bass ? 6 : 9));
  reach(person, 'R', along(grip * HOLD + Math.sin(t * 1.3) * 0.02, front + 0.005).add(V(0, -0.01, 0)));
  reach(person, 'L', along(strum * HOLD, front + 0.045).add(V(beat * 0.012, beat * 0.042, 0)));
  person.bones.head.rotation.z = Math.sin(t * 3) * 0.08;
  person.body.position.y = Math.abs(Math.sin(t * 3)) * 0.025;
}

function keyboard(person, t) {
  const p = person.parts;
  const m = show(person, 'key', () => Items.createKeyboard(p), p.kbShape === 2 ? 'held' : 'group');
  if (m.userData.keytar) { // 肩から下げる
    m.position.set(0.05, 0.55, 0.25);
    m.rotation.set(PI / 2 - 0.25, 0, 0.3, 'ZXY');
    reach(person, 'L', V(-0.12 + Math.sin(t * 5) * 0.06, 0.52, 0.32)); // 鍵を弾く手
    reach(person, 'R', V(0.38, 0.63, 0.27)); // ネックを握る手
  } else {
    const y = 0.6;
    const z = 0.27 + m.userData.depth / 2;
    m.position.set(0, y, z);
    show(person, 'stand', () => Items.createStand(p.kbStand, m.userData.width, y - 0.03), 'group').position.set(0, 0, z);
    for (const [side, s] of [['L', -1], ['R', 1]]) reach(person, side, V(s * 0.16 + Math.sin(t * 2.3 + s) * 0.06, (y + 0.07 + Math.max(0, Math.sin(t * 9 + s * 1.6)) * 0.035) / person.k, 0.31));
  }
  person.bones.head.rotation.z = Math.sin(t * 2.4) * 0.07;
  person.body.position.y = Math.abs(Math.sin(t * 2.4)) * 0.018;
}

/**
 * 弾きながら歌う人のマイク。口の前に置き、スタンドの足は楽器に当たらない所から腕を伸ばす。
 * 鍵盤は横、ドラムは後ろの横、ギターとベースは正面の先
 */
const MIC_BASES = { key: [-0.74, 0.42], dr: [0.48, -0.3], gt: [0, 0.62], ba: [0, 0.62] };
function singer(person, play) {
  let { mic } = person;
  if (!mic) { // 体の揺れでマイクが動かないように、位置は最初に決める
    const at = person.group.worldToLocal(person.body.localToWorld(mouthAt(person).multiplyScalar(person.k)));
    mic = person.mic = at.add(V(0, -0.04, 0.1));
  }
  const [x, z] = MIC_BASES[play];
  show(person, `micboom-${play}`, () => Items.createMicBoom(V(x, 0, z), mic), 'group');
  show(person, 'mic', Items.createMic, 'group').position.copy(mic);
}
/** 歌う口。6秒歌って2秒休む。休みの間は本人の口。ときどき目を閉じる。それ以外は null */
const singMood = (t) => (t % 8 < 6 ? (Math.sin(t * 0.9) > 0.7 ? 'singShut' : Math.sin(t * 7) > 0 ? 'sing2' : 'sing1') : null);

/**
 * 姿勢を付ける。t = 秒、o.phase = 歩く・走る位相、o.mood = まばたきなどの表情、o.food = ピクニックで食べる物、o.side = 話し相手の向き（±1）
 * 名前: stand walk leash run furoshiki bicycle hop cheer wave sit floor swing slide climb sleep cake ramen ice coffee tea
 *       read phone camera game soccer flower cat guitar picnic gt ba key dr vo
 */
export function pose(person, name, t, o = {}) {
  const { bones: k, body, group, shadow, k: size } = person;
  for (const bone of Object.values(k)) { bone.rotation.set(0, 0, 0); bone.position.copy(bone.userData.rest); }
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  shadow.visible = true;
  for (const m of Object.values(person.props)) m.visible = false;
  let mood = o.mood;
  const breath = Math.sin(t * 2.2);
  k.chest.position.y += breath * 0.004;
  k.head.rotation.z = Math.sin(t * 0.7) * 0.03;
  k.armL.rotation.z = -0.06 - breath * 0.02;
  k.armR.rotation.z = 0.06 + breath * 0.02;
  const phase = o.phase ?? t * 6;
  const step = (amp, knee, arm) => {
    const s = Math.sin(phase);
    // 地面に着いた足が一定の速さで後ろへ動く角度にする（すべらないように）
    const swing = Math.asin(Math.sin(amp) * (2 / PI) * Math.asin(s));
    k.legL.rotation.x = swing;
    k.legR.rotation.x = -swing;
    k.shinL.rotation.x = Math.max(0, -Math.cos(phase)) * knee;
    k.shinR.rotation.x = Math.max(0, Math.cos(phase)) * knee;
    k.armL.rotation.x = -s * arm;
    k.armR.rotation.x = s * arm;
    body.position.y = (Math.cos(s * amp) - 1) * 0.3 * size;
    k.head.rotation.z = s * 0.04;
    k.chest.rotation.y = s * 0.09;
  };
  const sit = (height, spread = 0.1, shin = 1.45) => {
    body.position.y = height;
    for (const [s, x] of [['L', -1], ['R', 1]]) {
      k[`leg${s}`].rotation.x = -1.52;
      k[`shin${s}`].rotation.x = shin;
      k[`leg${s}`].rotation.y = x * spread;
    }
    reach(person, 'L', V(-0.13, 0.46, 0.2));
    reach(person, 'R', V(0.13, 0.46, 0.2));
  };
  const floor = () => sit(-0.27 * size, 0.3, 0.1);

  if (name === 'walk' || name === 'leash' || name === 'furoshiki') step(0.6, 0.7, 0.55);
  if (name === 'leash') reach(person, 'R', V(0.36, 0.55, 0.14));
  if (name === 'furoshiki') {
    const bundle = show(person, 'bundle', Items.createBundle, 'chest');
    bundle.scale.setScalar(size);
    bundle.position.set(0, 0.1 * size, -0.3 * size);
    k.chest.rotation.x = 0.16;
    reach(person, 'L', V(-0.11, 0.7, 0.2));
    reach(person, 'R', V(0.11, 0.7, 0.2));
  }
  if (name === 'run') { step(0.95, 1.4, 1.1); body.rotation.x = 0.14; body.position.y = Math.abs(Math.sin(phase)) * 0.07; }
  if (name === 'climb') { step(0.7, 1.3, 0.7); body.rotation.x = 0.12; }
  if (name === 'hop' || name === 'cheer') {
    const up = Math.abs(Math.sin(t * 5));
    body.position.y = up * 0.2;
    reach(person, 'L', V(-0.54, 0.95 + up * 0.08, 0.22));
    reach(person, 'R', V(0.54, 0.95 + (name === 'cheer' ? up * 0.08 : 0), 0.22));
    k.shinL.rotation.x = k.shinR.rotation.x = (1 - up) * 0.5;
    mood = 'smile';
  }
  if (name === 'wave') {
    const sway = Math.sin(t * 8);
    k.armR.rotation.set(0, -0.5, 1.45);
    k.foreR.rotation.z = 1.0 + sway * 0.3;
    k.head.rotation.z = -0.08;
  }
  if (o.seat !== undefined && name !== 'sit') sit(o.seat - 0.3 * size); // いすに座ったまま過ごす
  if (name === 'sit') sit((o.seat ?? SEAT) - 0.3 * size);
  if (name === 'floor') floor();
  if (name === 'swing') {
    sit(0, 0.1, 1.0);
    reach(person, 'L', V(-0.59, 0.74, 0));
    reach(person, 'R', V(0.59, 0.74, 0));
    mood = 'smile';
  }
  if (name === 'slide') {
    sit(0, 0.12, 0.15);
    reach(person, 'L', V(-0.45, 0.95, 0.15));
    reach(person, 'R', V(0.45, 0.95, 0.15));
    mood = 'smile';
  }
  if (name === 'sleep') { // 横向きに寝る。体は敷物（高さ 0.26）、頭は枕の高さまで
    body.rotation.z = PI / 2;
    body.position.set(NECK * size + 0.09, 0.13 + 0.22 * size, 0);
    shadow.visible = false;
    k.head.rotation.set(0, 0.3, -0.12); // 顔を少し上へ向ける
    k.head.position.x += 0.3;           // 枕の高さへ
    for (let i = 0; i < 3; i++) {
      const z = show(person, `z${i}`, Items.createZ, 'group');
      const f = (t * 0.3 + i / 3) % 1;
      z.position.set(-0.35 + f * 0.45 + i * 0.05, 0.98 + f * 0.6, 0.2);
      z.scale.setScalar(0.6 + f * 0.7);
    }
    show(person, 'bed', Items.createBed, 'group');
    k.legL.rotation.x = -0.35;
    k.legR.rotation.x = -0.55;
    k.shinL.rotation.x = 0.55;
    k.shinR.rotation.x = 0.75;
    reach(person, 'L', V(-0.08, 0.6, 0.2));
    reach(person, 'R', V(0.1, 0.56, 0.18));
    mood = 'sleep';
  }
  if (name === 'cake' || name === 'ice' || name === 'coffee' || name === 'tea' || name === 'ramen' || name === 'soup' || name === 'gyoza') mood = eat(person, name, t, o);
  if (name === 'talk') {
    const talk = Math.sin(t * 1.3);
    k.head.rotation.y = (o.side ?? 1) * (0.45 + talk * 0.12);
    k.head.rotation.x += Math.max(0, Math.sin(t * 5)) * 0.05;
    reach(person, 'R', V(0.22, 0.62 + Math.max(0, talk) * 0.1, 0.32));
    if (talk > 0.3) mood = 'smile';
  }
  if (name === 'wait') {
    reach(person, 'L', V(-0.1, 0.58, 0.34));
    reach(person, 'R', V(0.1, 0.58, 0.34));
    k.head.rotation.y = Math.sin(t * 0.8) * 0.35;
  }
  if (name === 'peace') { // 顔の横でピース
    reach(person, 'R', V(0.42, 0.98, 0.3));
    reach(person, 'L', V(-0.2, 0.5, 0.16));
    k.head.rotation.z = -0.14;
    mood = 'smile';
  }
  if (name === 'read') {
    const book = show(person, 'book', Items.createBook);
    book.position.set(0, 0.64, 0.36);
    book.rotation.set(0.45, PI, 0);
    reach(person, 'L', V(-0.2, 0.6, 0.32));
    reach(person, 'R', V(0.2, 0.6, 0.32));
    k.head.rotation.x = 0.12;
  }
  if (name === 'phone' || name === 'twitter') {
    const phone = show(person, 'phone', Items.createPhone);
    phone.position.set(0.13, 0.76, 0.36);
    phone.rotation.set(-0.3, -0.25, 0);
    reach(person, 'R', V(0.17, 0.69, 0.33));
    k.head.rotation.x = 0.1;
    mood = Math.sin(t * 0.8) > 0.8 ? 'smile' : mood;
    if (name === 'twitter') {
      const sprite = show(person, 'bubble-twitter', () => Items.createBubble('twitter'), 'group');
      sprite.position.set(0.66, 1.98 + Math.sin(t * 4) * 0.02, 0.15); // 髪に重ならない所
    }
  }
  if (name === 'duel') { // 胸の前から振り上げて、掲げたまま止める。t = 0 は掲げた姿（動きを減らす設定で見える姿）
    const c = (t + 1.5) % 3.2;
    const u = c < 0.7 ? 0 : c < 0.95 ? (c - 0.7) / 0.25 : c < 2.8 ? 1 : 1 - (c - 2.8) / 0.4;
    const up = u * u * (3 - 2 * u);
    const arc = Math.sin(up * PI);
    const over = c > 0.95 && c < 1.3 ? Math.sin((c - 0.95) / 0.35 * PI) * 0.03 : 0;
    const at = V(0.2, 0.6, 0.36).lerp(V(0.5, 1.02 + Math.sin(t * 1.6) * 0.02, 0.2), up).add(V(arc * 0.12, arc * 0.02 + over, 0));
    reach(person, 'R', at);
    const card = show(person, 'duel', Items.createDuelCard);
    card.position.set(at.x + 0.045 + 0.045 * up, at.y + 0.165, at.z + 0.02);
    card.rotation.set(-0.1, Math.sin(t * 1.2) * 0.1, -0.12 * up);
    body.position.y += over * 1.5;
    k.head.rotation.z = 0.05 * up;
    mood = up > 0.5 && c < 2.4 ? 'smile' : mood;
  }
  if (name === 'camera') {
    const up = clamp(Math.sin(t * 1.2) * 2, 0, 1);
    const at = V(0, 0.64, 0.36).lerp(mouthAt(person).add(V(0, -0.02, 0.1)), up);
    show(person, 'camera', Items.createCamera).position.copy(at);
    reach(person, 'L', at.clone().add(V(-0.14, -0.04, -0.02)));
    reach(person, 'R', at.clone().add(V(0.14, -0.04, -0.02)));
  }
  if (name === 'game') {
    const pad = show(person, 'console', Items.createConsole);
    pad.position.set(Math.sin(t * 3) * 0.02, 0.66, 0.35);
    pad.rotation.set(0.35, 0, Math.sin(t * 3) * 0.12);
    reach(person, 'L', V(-0.18, 0.64, 0.32));
    reach(person, 'R', V(0.18, 0.64, 0.32));
    k.head.rotation.x = 0.1;
    mood = Math.sin(t * 0.9) > 0.85 ? 'smile' : mood;
  }
  if (name === 'soccer') {
    const hit = Math.abs(Math.sin(t * 3.2));
    const ball = show(person, 'ball', Items.createBall, 'group');
    ball.position.set(0.12, 0.2 + hit * 0.42, 0.38);
    ball.rotation.set(t * 4, 0, t);
    k.legR.rotation.x = -(1 - hit) * 0.9;
    k.armL.rotation.z = -0.7;
    k.armR.rotation.z = 0.7;
    k.head.rotation.x = 0.08;
    mood = 'smile';
  }
  if (name === 'flower') {
    const sniff = clamp(Math.sin(t * 1.1) * 2, 0, 1);
    const at = V(0.19, 0.66, 0.3).lerp(mouthAt(person).add(V(0.03, -0.2, 0.08)), sniff);
    show(person, 'flower', Items.createBouquet).position.copy(at);
    reach(person, 'R', at.clone().add(V(0.02, -0.08, -0.03)));
    mood = sniff > 0.9 ? 'smile' : mood;
  }
  if (name === 'cat') {
    floor();
    const cat = show(person, 'cat', Items.createCat, 'group');
    cat.position.set(0.62, 0, 0.22);
    cat.rotation.y = -0.45;
    cat.userData.tail.rotation.z = Math.sin(t * 2) * 0.35;
    reach(person, 'R', V(0.52, 0.47 + Math.sin(t * 3) * 0.025, 0.2));
    mood = Math.sin(t * 0.9) > 0.3 ? 'smile' : mood;
  }
  if (name === 'bicycle') {
    const bike = show(person, 'bicycle', Items.createBicycle, 'group');
    for (const wheel of bike.userData.wheels) wheel.rotation.x = phase * 0.8;
    body.position.set(0, 0.62 - 0.38 * size, -0.14);
    for (const [s, turn] of [['L', 0], ['R', PI]]) {
      k[`leg${s}`].rotation.x = -0.95 + Math.sin(phase * 0.8 + turn) * 0.35;
      k[`shin${s}`].rotation.x = 1.0 + Math.cos(phase * 0.8 + turn) * 0.35;
    }
    body.rotation.x = 0.12;
    reach(person, 'L', V(-0.29, 0.54, 0.34));
    reach(person, 'R', V(0.29, 0.54, 0.34));
  }
  if (name === 'picnic') {
    floor();
    const turn = Math.floor((t + 0.5) / 4.5) % 4; // 食べる・飲む・話す・笑う
    if (turn < 2) mood = eat(person, turn === 1 && !o.food ? 'coffee' : o.food || (person.parts.eye % 2 ? 'sandwich' : 'onigiri'), t * 1.2, o);
    else {
      const bubble = turn === 2 ? ['note', 'heart', 'star'][person.parts.mouth % 3] : 'laugh';
      const sprite = show(person, `bubble-${bubble}`, () => Items.createBubble(bubble), 'group');
      sprite.position.set((o.side || 1) * 0.42, 1.86 + Math.sin(t * 4) * 0.02, 0.15);
      k.head.rotation.y = turn === 2 ? (o.side || 1) * 0.45 : 0;
      if (turn === 3) { k.head.rotation.x = -0.14; body.position.y += Math.abs(Math.sin(t * 9)) * 0.03; }
      reach(person, 'R', turn === 2 ? V(0.3, 0.72 + Math.sin(t * 6) * 0.03, 0.26) : V(0.12, 0.64, 0.24));
      mood = turn === 3 || Math.sin(t * 9) > 0 ? 'smile' : 'sing1';
    }
  }
  if (name === 'guitar' || name === 'gt') strings(person, false, t);
  if (name === 'ba') strings(person, true, t);
  if (name === 'key') keyboard(person, t);
  if (name === 'dr') {
    sit(SEAT - 0.3 * size, 0.45, 1.4);
    show(person, 'drums', () => Items.createDrums(person.kit), 'group');
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const hit = Math.max(0, Math.sin(t * 7 + (s > 0 ? PI : 0)));
      const hand = V(s * 0.3, 0.66 + hit * 0.12, 0.28);
      reach(person, side, hand);
      const stick = show(person, `stick${side}`, Items.createSticks);
      stick.position.copy(hand).add(V(0, -0.02, 0.02));
      stick.rotation.set(0.45 - hit * 0.75, -s * 0.05, 0);
    }
    k.head.rotation.z = Math.sin(t * 3.5) * 0.08;
    mood = o.mood || (Math.sin(t * 0.9) > 0.5 ? 'smile' : null);
  }
  if (name === 'vo') {
    show(person, 'micstand', Items.createMicStand, 'group').position.set(0, 0, 0.53);
    show(person, 'mic', Items.createMic, 'group').position.set(0, 0.98, 0.47);
    reach(person, 'L', V(-0.04, 0.83, 0.4));
    reach(person, 'R', V(0.04, 0.77, 0.4));
    k.head.rotation.z = Math.sin(t * 2) * 0.1;
    body.position.y = Math.abs(Math.sin(t * 3)) * 0.025;
    mood = singMood(t) || mood;
  }
  if (o.sing && MIC_BASES[name]) {
    singer(person, name);
    mood = singMood(t) || o.mood;
  }
  if (name !== 'sleep') k.head.rotation.x -= o.lookUp || 0; // 見下ろすカメラへ少し顔を上げる
  person.setMood(mood);
}
