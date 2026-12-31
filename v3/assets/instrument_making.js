/*
 * =====================================================================
 *  assets/instrument_making.js — 楽器シミュレーターの組み立てモードの、部品が付く動き
 * =====================================================================
 *  部品の切り分けと穴の見せ方は instrument_stage.js。加工の動きは instrument_effects.js。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { begin } from './instrument_effects.js';
import { ORDER, boundsOf, openHead, piecesOf, slice, stage } from './instrument_stage.js';

/** 加工の動きに渡す、部品を探す・分けて動かす道具。obj は stage() のあとの姿 */
function toolsOf(obj) {
  const source = obj.children[0];
  const group = () => obj.children.find((o) => o.name === 'making');
  const split = group()?.userData.split ?? new Map(); // 続けて流す動きと分け合う
  if (group()) group().userData.split = split;
  /** 出ている部品から name だけを抜き出して、別々の形にする */
  const pieces = (name) => {
    if (split.has(name)) return split.get(name);
    const making = group();
    if (making?.userData.bench) { // 板だけの場面は、部品ごとに別の形になっている
      const found = making.children.filter((o) => o.userData.part === name).map((mesh) => { mesh.userData.seen = true; return { mesh }; });
      split.set(name, found);
      return found;
    }
    const rest = making?.children.find((o) => !o.userData.own && o.renderOrder === ORDER.parts && !o.userData.piece);
    if (!rest) return [];
    split.set(name, []);
    const seen = making.userData.show.includes(name); // まだ付けていない部品（インレイを入れるときのフレット）は、出さずに位置だけを渡す
    const list = piecesOf(source.geometry, name, true).map((geometry) => {
      const mesh = new THREE.Mesh(geometry, source.material);
      mesh.renderOrder = ORDER.parts;
      mesh.userData.piece = true;
      mesh.visible = mesh.userData.seen = seen;
      making.add(mesh);
      return { mesh, center: boundsOf(geometry).getCenter(new THREE.Vector3()) };
    });
    split.set(name, list);
    making.userData.show = making.userData.show.filter((n) => n !== name);
    const old = rest.geometry;
    rest.geometry = slice(source.geometry, (n) => n !== 'body' && making.userData.show.includes(n));
    for (const key of Object.keys(old.attributes)) old.deleteAttribute(key);
    old.dispose();
    return list;
  };
  return {
    part(name) {
      const geometry = slice(source.geometry, (n) => n === name);
      if (!geometry.index.count) return null;
      const box = boundsOf(geometry);
      return { geometry, box, center: box.getCenter(new THREE.Vector3()) };
    },
    pieces,
    /** ネックの穴を開けて見せる。返す関数を呼ぶと、ふさぐ */
    openHead: () => openHead(obj, group() || obj),
    /** 動きの終わり。動かした部品を付いた所へ戻す */
    settle() {
      for (const { mesh } of [...split.values()].flat()) { mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); mesh.scale.setScalar(1); mesh.visible = mesh.userData.seen; }
    },
    /** あとの動きが付ける部品を、まだ見せない */
    hide: (names) => { for (const name of names) for (const { mesh } of pieces(name)) mesh.visible = false; },
    lift: (name, [x, y, z]) => { for (const { mesh } of pieces(name)) mesh.position.set(x, y, z); },
  };
}

/* ----- 動き ----- */
const MOVE = 620; // 1つの部品が付くまで（ミリ秒）
const GAP = 110; // 次の部品が動き出すまで
const TURN = 520; // カメラが回り込むまで
/** 部品が飛んでくる向き（楽器の中の位置）。behind = 裏から入れる電装 */
const from = (name, behind) => ({
  neck: [0, 0.3, 0.1], peg: [0, 0, -0.16], lid: [0, 0, -0.26], bolt: [0, 0, -0.22], pin: [0, -0.1, 0], string: [0, 0, 0.12], body: [0, -0.12, 0],
}[name] || [0, 0, behind && INNARDS.includes(name) ? -0.24 : 0.24]);
const INNARDS = ['pot', 'wire', 'switch', 'jack'];
const ease = (t) => 1 - (1 - t) ** 3;
/** ストラップピンは下のピンだけ下から入れる。肩や角のピンは上から落とし、裏の面のピンは裏から入れる */
const strap = (center, movers) => (center.y <= Math.min(...movers.filter((one) => one.name === 'pin').map((one) => one.center.y)) ? null : center.z < -0.015 ? [0, 0, -0.12] : [0, 0.12, 0]);
/** 真上から落ちる。だんだん速くなり、当たって少しだけ跳ねる。1 = 高い所、0 = 付いた所 */
const fall = (t) => (t < 0.72 ? 1 - (t / 0.72) ** 2 : 0.05 * Math.sin((t - 0.72) / 0.28 * Math.PI));
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * 動かす係。1つずつ動かし、途中で skip() を呼ぶと、すぐに終わりの姿になる。
 * render = 描き直す、look(姿, 割合) = カメラを今の所から次の姿へ寄せる
 */
export function createMover({ canvas, render, look }) {
  let finish = null;
  const still = () => motion.reduced();

  /** frame(経過ミリ秒) を length の間くり返し、最後に done() */
  function run(length, frame, done) {
    let handle = 0;
    let start = null; // 最初のコマから数える。直前の組み立てで画面が止まった分を、動きから削らない
    const end = () => { cancelAnimationFrame(handle); finish = null; done(); };
    const tick = () => {
      start ??= performance.now();
      const t = performance.now() - start;
      if (t >= length) { end(); return; }
      frame(t);
      handle = requestAnimationFrame(tick);
    };
    finish = end;
    frame(0);
    handle = requestAnimationFrame(tick);
  }

  /**
   * 部品を順に付ける。phases = [{ names 動かす部品, view 見る所, together まとめて1つに動かす（by = 飛んでくる向き）, out 付いた所から離れて外れる, ほかは stage() に渡すもの }]、last = 終わりの姿 { show, cavity }、after = 付け終わったあと
   */
  function attach(obj, phases, last, after = null) {
    skip();
    const settle = () => { stage(obj, last); if (last.view) look(last.view, 1); render(); };
    if (still() || skipping) { settle(); return; }
    const behind = Boolean(obj.children[0].userData.inside?.rear);
    const next = (i) => {
      const phase = phases[i];
      if (!phase) { stage(obj, last); render(); after?.(); return; }
      const movers = stage(obj, { ...phase, flying: phase.names });
      const turn = phase.view ? look(phase.view, 0) * TURN : 0; // 動かす必要がなければ 0
      if (!movers.length && !turn) { next(i + 1); return; }
      const [gap, move] = phase.out ? [0, MOVE * 0.6] : [phase.together ? 0 : Math.min(GAP, 900 / Math.max(1, movers.length)), MOVE];
      run(turn * 0.6 + (movers.length ? move + gap * (movers.length - 1) : turn * 0.4), (t) => {
        if (turn) look(phase.view, smooth(Math.min(1, t / turn)));
        movers.forEach(({ name, mesh, center }, n) => {
          const went = Math.max(0, Math.min(1, (t - turn * 0.6 - gap * n) / move));
          const k = phase.out ? 1 - went : went;
          const upper = !phase.together && name === 'pin' ? strap(center, movers) : null;
          const size = phase.together || phase.drop || upper ? 1 : Math.min(1, 0.2 + k * 2.4);
          const far = phase.drop || upper ? fall(k) : 1 - ease(k);
          const [x, y, z] = phase.drop ? [0, 0, 0.17] : phase.together ? phase.by || [0, 0, 0.24] : upper || from(name, behind || phase.bench);
          mesh.visible = k > 0;
          mesh.scale.setScalar(size);
          mesh.position.set(x * far + center.x * (1 - size), y * far + center.y * (1 - size), z * far + center.z * (1 - size));
        });
        render();
      }, () => { if (turn) look(phase.view, 1); if (skipping) { settle(); } else next(i + 1); });
    };
    next(0);
  }

  /** カメラだけを動かす */
  function turnTo(view) {
    skip();
    if (still() || !look(view, 0)) { look(view, 1); render(); return; }
    run(TURN, (t) => { look(view, smooth(t / TURN)); render(); }, () => { look(view, 1); render(); });
  }

  /**
   * 加工の動きを順に流す（instrument_effects.js の begin）。list = [{ effect, … }]、change = 楽器を変える（初めの動きの前に1回）、next = 流し終わったあと
   */
  function play(list, { change, next, ...more }) {
    skip();
    if (still() || !list.length) { change?.(); next?.(); return; }
    let changing = change;
    const at = (i) => {
      const act = i < list.length && !skipping ? begin(list[i], { ...more, change: changing, tools: toolsOf, later: list.slice(i + 1).flatMap(({ effect }) => effect.holds || []) }) : null;
      if (i < list.length && !skipping) changing = null;
      if (act) run(act.length, act.frame, () => { act.end(); at(i + 1); });
      else if (i < list.length && !skipping) at(i + 1);
      else next?.();
    };
    at(0);
  }

  let skipping = false;
  /** 動きを飛ばして、終わりの姿にする。動いていなければ false */
  function skip() {
    if (!finish) return false;
    skipping = true;
    finish();
    skipping = false;
    return true;
  }

  /** 今の動きが終わってから fn を呼ぶ。返す関数を呼ぶと、待つのをやめる */
  function after(fn) {
    let handle = 0;
    const wait = () => { if (finish) handle = requestAnimationFrame(wait); else fn(); };
    wait();
    return () => cancelAnimationFrame(handle);
  }

  return { attach, turnTo, play, skip, after, busy: () => Boolean(finish) };
}
