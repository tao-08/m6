/*
 * 組み立てモードの加工の動き: ハンダ付け。こてと煙。書き方は instrument_effects.js
 * 手順は写真から（iFixit のストラトのポット交換、Guitar World）: こて先を先に当てて温める → 反対の手から細いはんだを当てて溶かす →
 * はんだを離す → こてを離す。溶けている間は鏡のように光り、冷めると少し曇る
 */
import * as THREE from './toon/vendor/three.module.js';
import { camera, clusters, cord, cues, during, group, lerp, mesh, paint, smooth, sounds, steel, turned } from './instrument_fx_bench.js';

const JOINT = 1000; // 1か所
const SPREAD = 500; // 次の1か所へ移るまで重ねる分を引いた残り
const [HOT, FEED, AWAY, DONE] = [0.2, 0.32, 0.62, 0.76]; // 1か所の中の割合: こてが着く、はんだを当てる、はんだを離す、こてを離す
const SMOKE = 1500; // 煙の1つが消えるまで
const TAIL = 600; // 最後のハンダのあと、こてと煙が消えるまで

/** はんだごて。先が原点、軸は +z。比率は写真の、金属の筒・ローレットの輪・黒い柄（太さ : 長さは推測） */
function iron(parent, MM) {
  const body = group(parent);
  mesh(turned([[0, 0], [0.9, 0.5], [2.5, 11], [2.5, 18]]), steel('#8d9098'), body);
  mesh(turned([[3.1, 18], [3.3, 19], [3.3, 62], [0, 62]]), paint('#8a6f5c', 0.35, 0.85), body); // 熱で焼けた色の筒
  const ring = new THREE.CylinderGeometry(6.6 * MM, 5 * MM, 16 * MM, 24, 1).rotateX(Math.PI / 2).translate(0, 0, 68 * MM);
  mesh(ring, paint('#b3b6bb', 0.4, 0.9), body);
  mesh(turned([[6.6, 76], [11, 80], [12.5, 90], [11, 98], [10.5, 150], [13, 200], [12, 214], [0, 216]]), paint('#26272b', 0.55), body);
  mesh(turned([[12.8, 84], [12.8, 92]]), paint('#6f747b', 0.5), body);
  return body;
}

/** ふわっとした煙の粒の絵 */
function puff() {
  const image = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const pen = image.getContext('2d');
  const g = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(146,155,168,.72)');
  g.addColorStop(0.45, 'rgba(158,166,178,.36)');
  g.addColorStop(1, 'rgba(170,176,186,0)');
  pen.fillStyle = g;
  pen.fillRect(0, 0, 64, 64);
  return image;
}

/** 穴のふたの形から、(x, y) を囲む丸が穴の中に収まるかを答える関数を作る。木の下に隠れた端子を除くため */
export function opening(masks) {
  const faces = masks.flatMap(({ index, attributes: { position } }) => Array.from({ length: index.count / 3 }, (_, f) => [0, 1, 2].map((n) => index.getX(f * 3 + n)).map((i) => [position.getX(i), position.getY(i)])));
  const within = (x, y) => faces.some((face) => {
    const signs = face.map(([ax, ay], n) => { const [bx, by] = face[(n + 1) % 3]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax); });
    return signs.every((v) => v >= 0) || signs.every((v) => v <= 0);
  });
  return ({ x, y }, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => within(x + dx, y + dy));
}

export default {
  id: 'solder',
  play(fx) {
    const { MM, over: pen } = fx;
    const pots = fx.part('pot');
    if (!pots) return null;
    // 今、表と裏のどちらから見ているか。左利きは左右が逆になる
    const { center } = pots;
    const [left, right] = [-1, 1].map((s) => fx.project([center.x + s * 0.02, center.y, center.z])[0]);
    const front = right > left === fx.props.scale.x > 0;
    const out = front ? 1 : -1;
    const inside = fx.props.parent.children[0].userData.inside ?? {};
    const bench = fx.props.parent.children.some((o) => o.userData.bench); // 胴に載せる前なので、隠れる所が無い
    const open = bench ? () => true : opening((front ? ['route', 'hollow'] : ['rear']).map((name) => inside[name]?.mask).filter(Boolean));
    // 端子とポットの缶の上の、丸いはんだ。見えている側で、穴から見えるものだけ
    const [round, least, most] = front ? [80, 2.9, 3.9] : [100, 5, 7]; // guitar_inside.js の pot() の丸（面の数と、mm の大きさ）
    const blobs = clusters(pots.geometry).filter(({ faces, size: { x, y } }) => {
      const [slim, wide] = [Math.min(x, y) / MM, Math.max(x, y) / MM];
      return faces.length === round && slim > least && wide < most;
    }).filter(({ center: at, size }) => open(at, size.x / 2)).map((blob) => ({ at: blob.center.clone().setZ(front ? blob.box.max.z : blob.box.min.z), r: Math.max(blob.size.x, blob.size.y) / 2 }));
    if (!blobs.length) return null;
    // 離れた所を3つまで選ぶ
    const picked = [blobs.reduce((a, b) => (b.at.y > a.at.y ? b : a))];
    while (picked.length < 3) {
      const gap = (b) => Math.min(...picked.map((p) => p.at.distanceTo(b.at)));
      const next = blobs.reduce((a, b) => (gap(b) > gap(a) ? b : a));
      if (gap(next) < 9 * MM) break;
      picked.push(next);
    }
    picked.sort((a, b) => b.at.y - a.at.y);

    const tool = iron(fx.props, MM);
    const skins = [];
    tool.traverse(({ material }) => { if (material) { material.transparent = true; skins.push([material, material.opacity]); } });
    const toward = new THREE.Vector3(front ? 0.62 : -0.62, 0.42, out * 0.75).normalize(); // 画面の右上から
    tool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toward);
    const wire = cord(fx.props, steel('#d3d5da'), 18, 6);
    const line = Array.from({ length: 18 }, () => new THREE.Vector3());
    const other = new THREE.Vector3(front ? -0.7 : 0.7, 0.12, out * 0.6).normalize();
    const drops = picked.map(({ at, r }) => {
      const m = mesh(new THREE.SphereGeometry(r * 1.12, 20, 12).scale(1, 1, 0.55), paint('#dfe2e8', 0.06, 1), fx.props);
      m.position.copy(at);
      m.visible = false;
      return m;
    });

    const step = (JOINT + SPREAD) / 1.6;
    const starts = picked.map((_, i) => 60 + step * i);
    const last = starts.at(-1) + JOINT;
    const length = last + TAIL;
    const puffs = picked.flatMap(({ at }, i) => Array.from({ length: 34 }, (_, n) => {
      const born = starts[i] + JOINT * lerp(HOT + 0.04, DONE + 0.1, n / 33);
      const strong = born < starts[i] + JOINT * FEED ? 0.45 : 1; // 温めている間は細い煙
      return { at, born, strong, sway: Math.random() * 6, drift: (Math.random() - 0.5) * 0.5, size: 0.7 + Math.random() * 0.6 };
    }));
    const image = puff();
    const noise = sounds(fx);
    const cue = cues(starts.flatMap((from) => [
      [from + JOINT * HOT, () => noise.sizzle(0.16, 0.025)],
      [from + JOINT * FEED, () => noise.sizzle(0.5, 0.075)],
    ]));

    const middle = picked.reduce((sum, { at }) => sum.add(at), new THREE.Vector3()).divideScalar(picked.length);
    const reach = Math.max(...picked.map(({ at }) => at.distanceTo(middle)));
    const { box } = fx.part('body');
    const whole = { y: (box.min.y + box.max.y) / 2, w: (box.max.x - box.min.x) * 1.22, h: (box.max.y - box.min.y) * 1.16, yaw: front ? 0.25 : Math.PI - 0.25, pitch: 0.12 };
    const near = { dx: middle.x, y: middle.y + 0.016, w: reach * 2 + 0.09, h: reach * 2 + 0.1, yaw: front ? 0.1 : Math.PI - 0.1, pitch: 0.2 };
    const shot = camera(fx, [[0, near], [last + 100, near], [length, whole]]);

    const v = new THREE.Vector3();
    const cool = new THREE.Color('#b4b7bd');
    const hot = new THREE.Color('#eef1f6');
    return {
      length,
      view: shot.view,
      frame(t) {
        cue(t);
        shot.move(t);
        // こて: 1つ終わるごとに、浮かせて次へ運ぶ
        const n = Math.max(0, starts.findLastIndex((from) => t >= from));
        const k = (t - starts[n]) / JOINT;
        const { at } = picked[n];
        const from = n ? picked[n - 1].at : null;
        const high = k < HOT ? 1 - smooth(k / HOT) : smooth((k - DONE) / (1 - DONE));
        if (from && k < HOT) v.lerpVectors(from, at, smooth(k / HOT)); else v.copy(at);
        const far = k < HOT ? (n ? 16 : 70) : n === picked.length - 1 ? 45 : 16;
        tool.position.copy(v).addScaledVector(toward, (high * far + 0.4) * MM);
        // 最後は、こてを少し浮かせながら消す
        const gone = smooth(during(t, starts.at(-1) + JOINT * DONE, 400));
        for (const [material, full] of skins) material.opacity = full * (1 - gone);
        tool.visible = gone < 1;
        // はんだ: こてと反対から伸びて、溶けた分だけ短くなる
        const near2 = smooth((k - HOT) / (FEED - HOT)) * (1 - smooth((k - AWAY) / 0.12));
        wire.mesh.visible = near2 > 0;
        if (wire.mesh.visible) {
          line.forEach((p, i) => {
            const s = i / 17;
            p.copy(at).addScaledVector(other, ((1 - near2) * 45 + 1 + s * 190) * MM);
            p.y += Math.sin(s * 2.6) * 22 * MM - s * s * 30 * MM;
          });
          wire.draw(line, 0.5 * MM);
        }
        drops.forEach((drop, i) => {
          const q = (t - starts[i]) / JOINT;
          drop.visible = q > FEED;
          const grown = smooth((q - FEED) / (AWAY - FEED));
          drop.scale.set(lerp(0.35, 1, grown), lerp(0.35, 1, grown), lerp(0.4, 1.15 - 0.15 * smooth((q - DONE) * 5), grown));
          const cold = smooth((q - DONE - 0.05) * 3);
          drop.material.roughness = lerp(0.05, 0.34, cold);
          drop.material.color.lerpColors(hot, cool, cold);
        });
        // 煙
        pen.clearRect(0, 0, fx.w, fx.h);
        const unit = fx.h / 420;
        for (const { at: foot, born, strong, sway, drift, size } of puffs) {
          const age = (t - born) / SMOKE;
          if (age <= 0 || age >= 1) continue;
          const [x, y] = fx.project(foot.toArray());
          const up = (age * 175 + age * age * 60) * unit;
          const curl = Math.sin(age * 7 + born / 260) * 15 * age + Math.sin(age * 13 + sway) * 5 * age;
          const r = (4 + age * 34) * size * unit;
          pen.globalAlpha = strong * Math.min(1, age * 9) * (1 - age) ** 1.4 * (1 - smooth(during(t, length - 350, 350)));
          pen.drawImage(image, x + (curl + drift * age * 60) * unit - r, y - up - r * 1.5, r * 2, r * 3);
        }
        pen.globalAlpha = 1;
      },
      end() { noise.stop(); },
    };
  },
};
