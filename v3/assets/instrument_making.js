/*
 * =====================================================================
 *  assets/instrument_making.js — 楽器シミュレーターの組み立てモードの 3D（途中の姿と、胴の中）
 * =====================================================================
 *  p.making で組み立てた1つの形（guitar_build.js）を、部品の名前ごとに切り分けて出し入れする。頂点は共有するので、切り分けは速い。
 *
 *  胴の穴は、胴の面をくり抜かずに見せる。描く順は次のとおり。
 *    1. 胴  2. 穴のふたの形に印（ステンシル）を付ける  3. 印の所の奥行きだけを消す  4. 印の所に穴の中を描く  5. ほかの部品
 *  印は、胴の手前にふたが見えている所にしか付かないので、裏から見たときに透けることはない。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const ORDER = { body: 0, mark: 1, clear: 2, inside: 3, parts: 4, glass: 5 };
const marked = { stencilWrite: true, stencilRef: 1 };
const mark = new THREE.MeshBasicMaterial({ ...marked, colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilZPass: THREE.ReplaceStencilOp });
const clear = new THREE.ShaderMaterial({
  ...marked, colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); gl_FragDepth = 1.0; }',
});
const bare = new THREE.MeshStandardMaterial({ ...marked, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc });
const glass = new THREE.MeshStandardMaterial({ color: '#d9b98a', roughness: 0.3, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });

/** 部品の名前で切り分けた形。頂点は元の形と共有し、面だけを選ぶ。keep(名前) */
export function slice(geometry, keep) {
  const { names, owner } = geometry.userData.parts;
  const wanted = names.map((name) => keep(name));
  const from = geometry.index.array;
  const list = [];
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
  for (const { start, count, materialIndex } of geometry.groups) {
    const at = list.length;
    for (let i = start; i < start + count; i += 3) if (wanted[owner[from[i]]]) list.push(from[i], from[i + 1], from[i + 2]);
    if (list.length > at) g.addGroup(at, list.length - at, materialIndex);
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
  g.userData.finishes = geometry.userData.finishes;
  return g;
}

/** 切り分けた形が占める範囲（使っている頂点だけ） */
export function boundsOf(geometry) {
  const { position } = geometry.attributes;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const i of geometry.index.array) box.expandByPoint(v.fromBufferAttribute(position, i));
  return box;
}

const own = (geometry, material, order) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.userData.own = true; // instrument_real.js の dress で材質を付け替えない
  mesh.raycast = () => {};
  return mesh;
};

/**
 * 組み立ての途中の姿にする。show = 出す部品の名前、cavity = 見せる穴の名前（pocket・route・rear・bridge・hollow）、
 * flying = そのうち、動かすために別々の形にする部品の名前。返すのは、動かす形の一覧 [{ name, mesh, center }]。
 * 前の姿は片付ける。元の形（obj.children[0]）は見えなくするだけで、当たり判定と位置に使う
 */
export function stage(obj, { show, cavity, flying = [] }) {
  const source = obj.children[0];
  unstage(obj);
  source.visible = false;
  const group = new THREE.Group();
  group.name = 'making';
  group.scale.copy(source.scale);
  group.position.copy(source.position);
  const wanted = new Set(show);
  for (const name of flying) wanted.delete(name);
  const add = (geometry, order) => {
    const mesh = new THREE.Mesh(geometry, source.material);
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  add(slice(source.geometry, (name) => name === 'body' && wanted.has(name)), ORDER.body);
  add(slice(source.geometry, (name) => name !== 'body' && wanted.has(name)), ORDER.parts);
  for (const name of cavity) {
    const set = source.userData.inside?.[name];
    if (!set) continue;
    group.add(own(set.mask, mark, ORDER.mark), own(set.mask, clear, ORDER.clear), own(set.walls, bare, ORDER.inside));
    if (set.frame) group.add(own(set.frame, bare, ORDER.inside));
    if (name === 'hollow') group.add(own(set.mask, glass, ORDER.glass));
  }
  const movers = flying.flatMap((name) => pieces(source.geometry, name).map((geometry) => ({
    name, mesh: add(geometry, ORDER.parts), center: boundsOf(geometry).getCenter(new THREE.Vector3()),
  })));
  obj.add(group);
  return movers;
}

/** 1つの名前の部品を、縦に離れているもの（ペグ・ノブ・ピックアップなど）ごとに分ける */
function pieces(geometry, name) {
  const whole = slice(geometry, (n) => n === name);
  if (!whole.index.count) return [];
  if (!SPLIT.includes(name)) return [whole];
  const { position } = geometry.attributes;
  const list = whole.index.array;
  const spans = [];
  for (let i = 0; i < list.length; i += 3) {
    const ys = [0, 1, 2].map((n) => position.getY(list[i + n]));
    spans.push([Math.min(...ys), Math.max(...ys)]);
  }
  const ends = [];
  let end = -Infinity;
  for (const [lo, hi] of spans.toSorted((a, b) => a[0] - b[0])) {
    if (lo > end + 0.001) ends.push(lo);
    end = Math.max(end, hi);
  }
  if (ends.length < 2) return [whole];
  const which = spans.map(([lo]) => ends.findLastIndex((from) => lo >= from - 1e-9));
  const parts = ends.map((_, n) => {
    const g = new THREE.BufferGeometry();
    for (const [key, attribute] of Object.entries(geometry.attributes)) g.setAttribute(key, attribute);
    const index = [];
    for (const { start, count, materialIndex } of whole.groups) {
      const at = index.length;
      for (let i = start; i < start + count; i += 3) if (which[i / 3] === n) index.push(list[i], list[i + 1], list[i + 2]);
      if (index.length > at) g.addGroup(at, index.length - at, materialIndex);
    }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    g.userData.finishes = geometry.userData.finishes;
    return g;
  });
  return parts.reverse(); // 上から順に付ける
}
const SPLIT = ['peg', 'knob', 'tip', 'pickup', 'pot', 'shaft', 'pin', 'lid'];

/** 途中の姿をやめて、元の1つの形に戻す */
export function unstage(obj) {
  obj.children[0].visible = true;
  for (const old of obj.children.filter((o) => o.name === 'making')) {
    obj.remove(old);
    for (const mesh of old.children) {
      if (mesh.userData.own) continue;
      // 頂点は元の形のものなので、面の一覧だけを片付ける
      for (const key of Object.keys(mesh.geometry.attributes)) mesh.geometry.deleteAttribute(key);
      mesh.geometry.dispose();
    }
  }
}

/** 2枚の絵で色の違う所だけが不透明な絵と、その上下の端（0〜1）。小さくして比べる */
function changed(before, after) {
  const [w, h] = [Math.ceil(before.width / 2), Math.ceil(before.height / 2)];
  const pixels = [before, after].map((image) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    return [ctx, ctx.getImageData(0, 0, w, h)];
  });
  const [[, { data: a }], [ctx, out]] = pixels;
  const b = out.data;
  let [top, bottom] = [1, 0];
  for (let i = 0; i < b.length; i += 4) {
    const far = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    b[i + 3] = Math.max(0, Math.min(255, 6 * (far - 36))); // 艶だけの差は数えない
    if (far > 80) {
      const y = Math.floor(i / 4 / w) / h;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  ctx.putImageData(out, 0, 0);
  return { mask: ctx.canvas, top: bottom ? top : 0, bottom: bottom || 1 };
}

/* ----- 動き ----- */
const MOVE = 620; // 1つの部品が付くまで（ミリ秒）
const GAP = 110; // 次の部品が動き出すまで
const TURN = 520; // カメラが回り込むまで
const PAINT = 1500; // 塗り終わるまで
const FADE = 320; // 木材や部品の色が入れ替わるまで
/** 部品が飛んでくる向き（楽器の中の位置）。behind = 裏から入れる電装 */
const from = (name, behind) => ({
  neck: [0, 0.3, 0.1], peg: [0, 0, -0.16], lid: [0, 0, -0.26], pin: [0, -0.1, 0], string: [0, 0, 0.12], body: [0, -0.12, 0],
}[name] || [0, 0, behind && INNARDS.includes(name) ? -0.24 : 0.24]);
const INNARDS = ['pot', 'wire', 'switch', 'jack'];
const ease = (t) => 1 - (1 - t) ** 3;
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
    const start = performance.now();
    const end = () => { cancelAnimationFrame(handle); finish = null; done(); };
    const tick = () => {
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
   * 部品を順に付ける。phases = [{ names 動かす部品, show・cavity 動いている間に見せるもの, view 見る所 }]、last = 終わりの姿 { show, cavity }
   */
  function attach(obj, phases, last) {
    skip();
    const settle = () => { stage(obj, last); if (last.view) look(last.view, 1); render(); };
    if (still()) { settle(); return; }
    const behind = Boolean(obj.children[0].userData.inside?.rear);
    const next = (i) => {
      const phase = phases[i];
      if (!phase) { stage(obj, last); render(); return; }
      const movers = stage(obj, { show: phase.show, cavity: phase.cavity, flying: phase.names });
      const turn = phase.view ? look(phase.view, 0) * TURN : 0; // 動かす必要がなければ 0
      if (!movers.length && !turn) { next(i + 1); return; }
      const gap = Math.min(GAP, 900 / Math.max(1, movers.length));
      run(turn * 0.6 + (movers.length ? MOVE + gap * (movers.length - 1) : turn * 0.4), (t) => {
        if (turn) look(phase.view, smooth(Math.min(1, t / turn)));
        movers.forEach(({ name, mesh, center }, n) => {
          const k = Math.max(0, Math.min(1, (t - turn * 0.6 - gap * n) / MOVE));
          const size = Math.min(1, 0.2 + k * 2.4);
          const far = 1 - ease(k);
          const [x, y, z] = from(name, behind);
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
   * 吹き付けて塗る。color が無いときは、吹き付けずに入れ替える。
   * 今の絵を上に重ね、change() で塗り終わった姿にしてから、上の絵を吹き付けた所から消していく。color = 霧の色
   */
  function spray(change, color) { // color は rgb(…) の形
    const clear = color?.replace('rgb(', 'rgba(').replace(')', ',0)'); // ただの transparent は黒くにごる
    skip();
    if (still()) { change(); return; }
    render();
    const { width: w, height: h } = canvas;
    const old = Object.assign(document.createElement('canvas'), { width: w, height: h });
    old.getContext('2d').drawImage(canvas, 0, 0);
    const over = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'isim-stage__spray' });
    const ctx = over.getContext('2d');
    change();
    canvas.after(over);
    if (!color) {
      run(FADE, (t) => {
        ctx.globalCompositeOperation = 'copy';
        ctx.globalAlpha = 1 - t / FADE;
        ctx.drawImage(old, 0, 0);
      }, () => over.remove());
      return;
    }
    // 色が変わる所だけに付ける（胴を塗るときに、ネックへ色が移らない）
    const wet = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const wetCtx = wet.getContext('2d');
    const { mask, top, bottom } = changed(old, canvas);
    const dots = Array.from({ length: 90 }, () => [Math.random() ** 0.5, Math.random() * Math.PI * 2, 0.5 + Math.random()]);
    const wide = h * 0.13;
    run(PAINT, (t) => {
      const k = t / PAINT;
      const y = top * h - wide + ((bottom - top) * h + wide * 2) * k;
      const x = w / 2 + Math.sin(k * Math.PI * 9) * w * 0.3; // 左右に振りながら下りる
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(old, 0, 0);
      const band = (to, stops) => {
        const g = to.createLinearGradient(0, y - wide, 0, y + wide);
        for (const [at, fill] of stops) g.addColorStop(at, fill);
        to.fillStyle = g;
        to.fillRect(0, 0, w, h);
      };
      wetCtx.globalCompositeOperation = 'copy'; // 塗りたてのぬれた色
      band(wetCtx, [[0, color], [0.55, color], [1, clear]]);
      wetCtx.globalCompositeOperation = 'destination-in';
      wetCtx.drawImage(mask, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(wet, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      band(ctx, [[0, '#000'], [0.5, 'transparent']]);
      ctx.globalCompositeOperation = 'source-over';
      const mist = ctx.createRadialGradient(x, y, 0, x, y, wide * 1.1);
      mist.addColorStop(0, color);
      mist.addColorStop(1, clear);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = mist;
      ctx.fillRect(x - wide * 1.2, y - wide * 1.2, wide * 2.4, wide * 2.4);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.5;
      for (const [r, a, size] of dots) {
        ctx.beginPath();
        ctx.arc(x + Math.cos(a + t / 90) * r * wide * 1.3, y + Math.sin(a + t / 90) * r * wide * 1.1, size * h / 420, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }, () => over.remove());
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

  return { attach, turnTo, spray, skip };
}
