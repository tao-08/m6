/* =====================================================================
 *  assets/crane/sim.js — クレーンゲームの物理演算（画面には触らない。tests/crane.test.mjs から直接動かせる）
 *    アームの土台は決めた通りに動かし、3本の爪はばね（関節のモーター）で閉じる。
 *    つかめるかどうかは、爪と景品の当たり方・重さ・摩擦だけで決まる（確率は使わない）
 *  単位はおよそ 1 = 25cm。x 右 / y 上 / z 手前
 * ===================================================================== */
import RAPIER from './vendor/rapier.js';
import { PRIZES } from './prizes.js';

export const DT = 1 / 60;
export const W = 1.6; // 箱の中の幅の半分
export const D = 1.2; // 奥行きの半分
export const HOLE = { x: -.65, z: .3 }; // 取り出し口。左手前の角から、この x・z まで
export const LIP = .34; // 取り出し口の囲いの高さ
export const TOP = 2.15; // アームを上げたときの高さ
export const HOME = { x: (-W + HOLE.x) / 2, z: (D + HOLE.z) / 2 };
export const REACH = { x: -HOME.x, z: HOME.z }; // アームが動ける範囲（取り出し口の上の HOME まで含む）
/** 爪の形。閉じたときの [中心からの距離, 高さ] */
export const FINGER = [[.1, 0], [.36, -.14], [.37, -.44], [.05, -.68]];
export const FINGER_W = [.045, .045, .075]; // 各部分の幅の半分
const LOWEST = .74; // 爪の先が床に触れない高さ

const OPEN = .62; // 開く角度
const CLOSE = -.12;
const SPEED = 1.15;
const SQUEEZE = { open: [9, .5], close: [4.2, .5] }; // モーターの [強さ, 粘り]

const G_WALL = 0x00010006;
const G_SHELL = 0x00010002; // 景品だけに当たる壁
const G_GUIDE = 0x00010004; // 爪だけに当たる壁
const G_PRIZE = 0x00020007;
const G_CLAW = 0x00040003; // 爪どうしは当たらない
const G_LOOSE = 0x00020003; // 爪に当たらない景品

let ready;
export const load = () => (ready ??= RAPIER.init());

/** 再現できる乱数（mulberry32） */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** (ax,ay,az) → (bx,by,bz) に y 軸を合わせる回転 */
function alignY(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  const w = 1 + y / l;
  if (w < 1e-6) return { x: 1, y: 0, z: 0, w: 0 };
  const n = Math.hypot(z / l, x / l, w);
  return { x: z / l / n, y: 0, z: -x / l / n, w: w / n };
}

/** 体の +x を yaw の向きへ向けてから、縦に pitch だけ起こす回転 */
function turn(yaw, pitch) {
  const [sy, cy] = [Math.sin(-yaw / 2), Math.cos(-yaw / 2)];
  const [sp, cp] = [Math.sin(pitch / 2), Math.cos(pitch / 2)];
  return { x: sy * sp, y: sy * cp, z: cy * sp, w: cy * cp };
}

function collider([kind, ...v]) {
  const C = RAPIER.ColliderDesc;
  if (kind === 'ball') return C.ball(v[0]).setTranslation(v[1], v[2], v[3]);
  if (kind === 'box') return C.roundCuboid(v[0] - .015, v[1] - .015, v[2] - .015, .015).setTranslation(v[3], v[4], v[5]);
  if (kind === 'can') return C.roundCylinder(v[0] - .015, v[1] - .015, .015).setTranslation(v[2], v[3], v[4]);
  const [r, ax, ay, az, bx, by, bz] = v;
  return C.capsule(Math.hypot(bx - ax, by - ay, bz - az) / 2, r)
    .setTranslation((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2).setRotation(alignY(bx - ax, by - ay, bz - az));
}

/** lineup = この回に置く景品の id の一覧（サーバーが選ぶ） */
export function createSim(seed, lineup) {
  const rnd = random(seed);
  const world = new RAPIER.World({ x: 0, y: -14, z: 0 });
  world.timestep = DT;
  world.numSolverIterations = 8;

  // ---------- 箱 ----------
  const wall = (hx, hy, hz, x, y, z) => world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.5).setCollisionGroups(G_WALL));
  const T = .2;
  const span = (a, b) => [(b - a) / 2, (a + b) / 2];
  const [fx, cx] = span(HOLE.x, W);
  const [bz, cz] = span(-D, HOLE.z);
  const [hx, hcx] = span(-W, HOLE.x);
  const [hz, hcz] = span(HOLE.z, D);
  wall(fx, T, D, cx, -T, 0);        // 床（取り出し口の右）
  wall(hx, T, bz, hcx, -T, cz);     // 床（取り出し口の奥）
  wall(.02, LIP / 2 + .1, hz, HOLE.x, LIP / 2 - .1, hcz);
  wall(hx, LIP / 2 + .1, .02, hcx, LIP / 2 - .1, HOLE.z);
  const tall = 3;
  // 爪にはすべる壁にする。こすれると爪が開き、景品に当たったとみなして途中で止まるため
  const side = (...v) => {
    wall(...v).setCollisionGroups(G_SHELL);
    const guide = wall(...v);
    guide.setCollisionGroups(G_GUIDE);
    guide.setFriction(0);
    guide.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
  };
  side(T, tall, D + T * 2, -W - T, 0, 0);
  side(T, tall, D + T * 2, W + T, 0, 0);
  side(W + T * 2, tall, T, 0, 0, -D - T);
  side(W + T * 2, tall, T, 0, 0, D + T);
  wall(W + T, T, D + T, 0, -2 - T, 0); // 取り出し口の底

  // ---------- アーム ----------
  const hub = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(HOME.x, TOP, HOME.z));
  world.createCollider(RAPIER.ColliderDesc.cylinder(.05, .1).setCollisionGroups(G_CLAW).setFriction(.3), hub);
  const fingers = [0, 1, 2].map((i) => {
    const yaw = (i * Math.PI * 2) / 3 + Math.PI / 6;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const r = FINGER[0][0];
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(HOME.x + c * r, TOP, HOME.z + s * r).setCanSleep(false).setGravityScale(0).setCcdEnabled(true));
    for (let k = 0; k < 3; k++) {
      const [ax, ay] = FINGER[k];
      const [bx, by] = FINGER[k + 1];
      const m = (ax + bx) / 2 - r;
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(Math.hypot(bx - ax, by - ay) / 2, .008, FINGER_W[k], .012)
        .setTranslation(c * m, (ay + by) / 2, s * m).setRotation(turn(yaw, Math.atan2(by - ay, bx - ax)))
        .setMass(.08).setFriction(.8).setCollisionGroups(G_CLAW), body);
    }
    const axis = { x: -s, y: 0, z: c }; // プラスに回すと外へ開く
    const joint = world.createImpulseJoint(RAPIER.JointData.revolute({ x: c * r, y: 0, z: s * r }, { x: 0, y: 0, z: 0 }, axis), hub, body, true);
    joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    joint.setLimits(-.3, OPEN + .5);
    return { body, joint, axis };
  });
  const angle = ({ body, axis }) => {
    const q = body.rotation();
    return 2 * Math.atan2(q.x * axis.x + q.z * axis.z, q.w);
  };
  const squeeze = (to) => fingers.forEach(({ joint }) => joint.configureMotorPosition(to === 'open' ? OPEN : CLOSE, ...SQUEEZE[to]));
  squeeze('open');

  // ---------- 景品 ----------
  const prizes = [];
  const drop = (body) => {
    let x;
    let z;
    do {
      x = (rnd() * 2 - 1) * (W - .35);
      z = (rnd() * 2 - 1) * (D - .35);
    } while (x < HOLE.x + .35 && z > HOLE.z - .35);
    body.setTranslation({ x, y: .5 + rnd() * 1.1, z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  };
  const kinds = [...lineup];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  kinds.forEach((id, i) => {
    const p = PRIZES[id];
    const yaw = rnd() * Math.PI * 2;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setRotation(turn(yaw, (rnd() - .5) * .8)).setLinearDamping(.15).setAngularDamping(1.2));
    p.shapes.forEach((s) => world.createCollider(collider(s).setMass(p.mass / p.shapes.length)
      .setFriction(p.grip).setRestitution(.05).setCollisionGroups(G_PRIZE), body));
    drop(body);
    const t = body.translation();
    body.setTranslation({ x: t.x, y: .4 + i * .16, z: t.z }, true);
    prizes.push({ id, body });
  });

  const sim = {
    prizes, // 残っている景品 {id, body}
    fingers: fingers.map((f) => f.body),
    phase: 'aim', // aim → down → close → up → back → open → aim
    pos: { x: HOME.x, y: TOP, z: HOME.z },
    vel: { x: 0, z: 0 },
    input: { x: 0, z: 0 }, // -1〜1
    time: 0, // 今の動きに入ってからの秒数
    drop() { if (sim.phase === 'aim') enter('down'); },
    step,
    free: () => world.free(),
  };
  let rest = [];
  let settled = false;
  let lift = 0;

  function enter(phase) {
    sim.phase = phase;
    sim.time = 0;
    lift = 0;
    sim.vel.x = sim.vel.z = 0;
    if (phase === 'down') rest = fingers.map(angle);
    if (phase === 'close') squeeze('close');
    if (phase === 'open') squeeze('open');
  }

  /** 土台のすぐ下に景品があるか、3本の爪がすべて押し返されたか（1本や2本が当たっただけなら、押しのけて下り続ける） */
  function touched() {
    const p = sim.pos;
    const below = [[0, 0], [.09, 0], [-.09, 0], [0, .09], [0, -.09]].some(([dx, dz]) =>
      world.castRay(new RAPIER.Ray({ x: p.x + dx, y: p.y, z: p.z + dz }, { x: 0, y: -1, z: 0 }), .08, true, undefined, G_CLAW));
    return below || fingers.every((f, i) => Math.abs(angle(f) - rest[i]) > .4);
  }

  const group = (body, groups) => {
    for (let i = 0; i < body.numColliders(); i++) body.collider(i).setCollisionGroups(groups);
  };

  /** 開いた爪に引っかかったままの景品は、爪に当たらなくして落とす */
  function letGo() {
    for (const p of prizes) {
      const t = p.body.translation();
      if (p.loose || t.y < TOP - 1 || p.body.linvel().y < -1 || Math.hypot(t.x - sim.pos.x, t.z - sim.pos.z) > .8) continue;
      p.loose = true;
      group(p.body, G_LOOSE);
      p.body.wakeUp();
    }
  }

  const toward = (v, to, d) => (v < to ? Math.min(to, v + d) : Math.max(to, v - d));

  /** 1コマ（DT 秒）進める。取り出し口に落ちた景品の id を返す */
  function step() {
    const { pos, vel, input } = sim;
    sim.time += DT;
    if (sim.phase === 'aim') {
      const l = Math.max(1, Math.hypot(input.x, input.z));
      for (const k of ['x', 'z']) {
        vel[k] = toward(vel[k], (input[k] / l) * SPEED, DT * 6);
        const next = pos[k] + vel[k] * DT;
        pos[k] = Math.max(-REACH[k], Math.min(REACH[k], next));
        if (pos[k] !== next) vel[k] = 0;
      }
    } else if (sim.phase === 'down') {
      lift = Math.min(1.1, lift + DT * 4);
      pos.y = Math.max(LOWEST, pos.y - lift * DT);
      if (pos.y === LOWEST || touched()) enter('close');
    } else if (sim.phase === 'close') {
      if (sim.time > 1) enter('up');
    } else if (sim.phase === 'up') {
      lift = Math.min(.8, lift + DT * 1.6);
      pos.y = Math.min(TOP, pos.y + lift * DT);
      if (pos.y === TOP) enter('back');
    } else if (sim.phase === 'back' && sim.time > .25) {
      const dx = HOME.x - pos.x;
      const dz = HOME.z - pos.z;
      const left = Math.hypot(dx, dz);
      lift = Math.min(SPEED, lift + DT * 2, Math.sqrt(left * 4) + .05);
      if (left <= lift * DT) {
        pos.x = HOME.x;
        pos.z = HOME.z;
        if (sim.time > .5) enter('open');
      } else {
        pos.x += (dx / left) * lift * DT;
        pos.z += (dz / left) * lift * DT;
      }
    } else if (sim.phase === 'open' && sim.time > 1.8) {
      enter('aim');
    }
    if (sim.phase === 'open' && sim.time > .6) letGo();
    hub.setNextKinematicTranslation(pos);
    world.step();

    const won = [];
    for (let i = prizes.length - 1; i >= 0; i--) {
      const { id, body } = prizes[i];
      const t = body.translation();
      if (prizes[i].loose && t.y < TOP - 1.1) {
        prizes[i].loose = false;
        group(body, G_PRIZE);
      }
      if (t.y < -1) {
        won.push(id);
        world.removeRigidBody(body);
        prizes.splice(i, 1);
      } else if (Math.abs(t.x) > W + .1 || Math.abs(t.z) > D + .1 || t.y > 3) {
        if (settled) drop(body); // 押しつぶされて箱から抜けたものは中に戻す
      }
    }
    return won;
  }

  // 山が落ち着いてから始める。始める前に取り出し口へ転がったものは中に戻す
  for (let i = 0; i < 300; i++) {
    world.step();
    prizes.forEach(({ body }) => {
      const t = body.translation();
      // 取り出し口に入ったものと、開いた爪に引っかかったものは落とし直す
      const hooked = t.y > 1.7 && i >= 150 && i % 50 === 0;
      if (i < 260 && ((t.y < 1 && t.x < HOLE.x + .1 && t.z > HOLE.z - .1) || hooked)) drop(body);
    });
  }
  settled = true;
  return sim;
}
