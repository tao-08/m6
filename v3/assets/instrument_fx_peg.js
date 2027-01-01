/*
 * 組み立てモードの動き: ペグを裏から差し、表のナット（ブッシュ）をレンチで締める。書き方は instrument_effects.js
 * ペグは、糸巻きの軸の位置（表と裏が重なる丸い部品）ごとに分ける。ロッドカバーなど軸から遠い物は、初めから置いておく
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { camera, clusters, during, group, mesh, paint, smooth, sounds, steel } from './instrument_fx_bench.js';
import { nearby, take } from './instrument_fx_drive.js';
import { ORDER } from './instrument_stage.js';

const PUSH = 420; // 1本を差し込むまで
const NEXT = 150;
const WRENCH = 330; // ナット1つを締める

const round = (one) => Math.abs(one.size.x - one.size.y) < 0.12 * one.size.x && one.size.x > 9 * MM && one.size.x < 19.5 * MM;

/** 軸ごとの [{ x, y, back 裏の部品と軸, nut 表のナット, high ナットの上の面 }] と、そのほか */
export function postsOf(list) {
  const rounds = nearby(list.filter(round), 8, 80).map((axis) => ({ ...axis, top: Math.max(...axis.parts.map((p) => p.center.z)) }));
  // 丸いつまみは軸ではない。そばに、もっと表まで届く丸い物（本当の軸）がある
  const axes = rounds.filter((a) => !rounds.some((b) => b !== a && Math.abs(b.center.y - a.center.y) < 13 * MM && Math.abs(b.center.x - a.center.x) < 46 * MM && b.top > a.top + 7 * MM));
  const posts = axes.map(({ center, top }) => ({ x: center.x, y: center.y, top, back: [], nut: [], high: top }));
  // 真ん中にある縦長の板はロッドカバー。ネジごと、ペグとは一緒に動かさない
  const cover = list.find(({ center, size }) => Math.abs(center.x) < MM && size.y > 20 * MM)?.box;
  const covers = ({ center: { x, y } }) => cover && x > cover.min.x && x < cover.max.x && y > cover.min.y && y < cover.max.y;
  const other = [];
  for (const one of list) {
    if (covers(one)) { other.push(one); continue; }
    const away = (p) => Math.hypot(one.center.x - p.x, one.center.y - p.y);
    const post = posts.toSorted((a, b) => away(a) - away(b))[0];
    if (!post || away(post) > 46 * MM) other.push(one);
    else if (away(post) < 6 * MM && round(one) && one.center.z > post.top - 9 * MM && one.size.z < 7 * MM) { post.nut.push(one); post.high = Math.max(post.nut.length > 1 ? post.high : -1, one.box.max.z); } else post.back.push(one);
  }
  return { posts: posts.toSorted((a, b) => b.y - a.y || a.x - b.x), other };
}

/** 六角の口のめがねレンチ。口の中心が原点、柄が +x。対辺 10mm のナット用を、口の大きさに合わせて使う */
function wrench(parent) {
  const g = group(parent);
  const head = group(g);
  const ring = new THREE.Shape().absarc(0, 0, 11.5, 0, Math.PI * 2);
  ring.holes.push(new THREE.Path(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(7.2 * Math.cos(i * Math.PI / 3), 7.2 * Math.sin(i * Math.PI / 3)))));
  const thick = (shape) => new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: true, bevelSize: 0.6, bevelThickness: 0.6, bevelSegments: 1 }).scale(MM, MM, MM);
  mesh(thick(ring), steel(), head);
  mesh(thick(new THREE.Shape([[10.5, -4], [95, -6], [101, -3], [101, 3], [95, 6], [10.5, 4]].map(([x, y]) => new THREE.Vector2(x, y)))), steel(), head);
  return g;
}

/** swap = つまみを替えたとき。ナットは上から、ペグは下から同時に来て、穴の所で合わさる */
function play(fx, swap) {
  const part = take(fx, 'peg');
  if (!part) return null;
  let { posts, other } = postsOf(part.list);
  if (!posts.length) posts = [{ x: 0, y: fx.spots.peg.y, back: other.splice(0), nut: [], high: 0 }]; // 丸い軸の無い形は、まとめて差す
  const noise = sounds(fx);
  if (other.length) part.make(other);
  const movers = posts.map((post) => {
    const back = group(fx.props);
    if (post.back.length) back.add(part.make(post.back));
    back.visible = false;
    const nut = group(fx.props);
    nut.position.set(post.x, post.y, 0);
    if (post.nut.length) { const m = part.make(post.nut); m.position.set(-post.x, -post.y, 0); nut.add(m); }
    nut.visible = false;
    return { post, back, nut };
  });
  const tool = wrench(fx.props);
  const tight = movers.filter(({ post }) => post.nut.length);
  const pushed = 300 + NEXT * (movers.length - 1) + PUSH + (swap ? 300 : 0);
  const turning = pushed + (swap ? 100 : 750); // 表へ回り、ナットが落ちてくる
  const length = turning + WRENCH * tight.length + 350;
  const y = fx.spots.peg.y;
  const behind = { y, dx: 0, w: 0.24, h: 0.3, yaw: Math.PI + 0.75, pitch: 0.28 };
  const front = { ...behind, yaw: 0.55, pitch: 0.42 };
  const side = { ...behind, h: 0.36, yaw: 1.25, pitch: 0.12 }; // 表と裏の両方が見える向き
  const shot = camera(fx, swap ? [[0, side], [pushed, side], [pushed + 550, front], [length, front]] : [[0, behind], [pushed, behind], [pushed + 550, front], [length, front]]);
  const close = fx.openHead(); // 差し終わるまで、ヘッドの穴は開いている
  fx.props.traverse((o) => { if (o.isMesh) o.renderOrder = ORDER.inHead; }); // 穴の中を通る所も見せる
  const heard = new Set();
  const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
  return {
    length,
    view: shot.view,
    frame(t) {
      shot.move(t);
      movers.forEach(({ back }, i) => {
        const k = during(t, 300 + NEXT * i, PUSH);
        back.visible = k > 0;
        back.position.set(0, swap ? -(1 - smooth(k)) * 110 * MM : 0, -(1 - smooth(k)) * (swap ? 40 : 70) * MM);
        if (k >= 1) once(`p${i}`, () => noise.tap(1800, 230, 0.16));
      });
      let now = -1;
      tight.forEach(({ nut, post }, i) => {
        const k = swap ? during(t, 300 + NEXT * movers.findIndex((m) => m.post === post), PUSH) : during(t, pushed + 350 + 70 * i, 380);
        const done = smooth(during(t, turning + WRENCH * i + 80, WRENCH - 100));
        nut.visible = k > 0;
        nut.position.set(post.x, post.y + (1 - k * k) * 110 * MM, ((1 - k * k) * 40 + 4 * (1 - done)) * MM);
        nut.rotation.z = -done * Math.PI * 1.5;
        if (t >= turning + WRENCH * i) now = i;
        if (done > 0) once(`n${i}`, () => noise.rub(0.18, 1300, 0.12));
      });
      tool.visible = now >= 0 && t < turning + WRENCH * tight.length + 120;
      if (tool.visible) {
        const { post } = tight[now];
        const done = smooth(during(t, turning + WRENCH * now + 80, WRENCH - 100));
        tool.position.set(post.x, post.y, post.high + (4 * (1 - done) - 4 + 30 * (1 - smooth(during(t, turning + WRENCH * now, 80)))) * MM);
        // 柄は、ヘッドの外へ向ける
        tool.rotation.z = (post.x > 0.002 ? 0 : Math.PI) + 0.5 - done * 1;
      }
    },
    end() { close(); noise.stop(); part.release(); },
  };
}

export default { id: 'peg', holds: ['peg'], play: (fx) => play(fx, false) };
export const pegSwap = { id: 'peg', holds: ['peg'], play: (fx) => play(fx, true) };
