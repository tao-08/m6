/* 組み立てモードの加工の動き: 塗装の吹き付け。バーストは、中央の明るい色を全体に吹き、縁へ濃い色を1周ずつ重ねる。書き方は instrument_effects.js */
import { burstOf, burstMix } from './guitar_paint.js';
import { clamp, clearOver, filmOn, noiseOf, smooth, specksOf, within } from './instrument_fx_film.js';

/** 中央の色 → 中間の色 → 縁の色を吹き終わる時刻（ミリ秒） */
const [CENTRE, MIDDLE, RIM, END] = [720, 1570, 2420, 2600];
const FAR = 78; // 先端から胴まで（mm）
const ROWS = 5; // 全体に吹くときの往復の数

const LOOK = {
  // r = 中央の色、g = 中間の色、b = 縁の色が付いた割合。吹き始めは粒が見える
  color: `
float speck = fxNoise(at * 1.3) * 0.6 + fxNoise(at * 3.1) * 0.4;
vec3 wet = clamp(film.rgb * 1.5 - (1.0 - film.rgb) * speck * 0.6, 0.0, 1.0);
vec3 last = diffuseColor.rgb;
diffuseColor.rgb = mix(mix(mix(v_filmBare, v_filmCentre, wet.r), v_filmMiddle, wet.g), last, wet.b);`,
  rough: 'roughnessFactor = mix(0.62, roughnessFactor, smoothstep(0.3, 1.0, film.r));',
};

/** attributes(胴の形) = 段ごとの頂点の色。BURSTS の色をたどって縁からの位置に直し、そこより内側の色に置き換える */
function stagesOf({ THREE, pre, from, to }) {
  const solid = window.FaceParts.INSTRUMENT_COLORS[to[`${pre}Color`]]; // 単色は、同じ色を同じ順で吹く
  const marks = burstOf(pre, to[`${pre}Shape`], to[`${pre}Color`]) || [[0, solid], [1, solid]];
  const stops = marks.map(([, hex]) => new THREE.Color(hex));
  const end = marks.at(-1)[0];
  const light = ({ r, g, b }) => (0.3 * r + 0.59 * g + 0.11 * b) ** 0.45;
  const table = Array.from({ length: 97 }, (_, i) => burstMix(new THREE.Color(), marks, stops, end * i / 96));
  const [dark, pale] = [light(table[0]), light(table[96])];
  const half = Math.max(8, table.findIndex((c) => light(c) > dark + (pale - dark) * 0.42)); // 縁の色と中央の色の間
  const was = burstOf(pre, from[`${pre}Shape`], from[`${pre}Color`]);
  const bare = new THREE.Color(was ? was.at(-1)[1] : window.FaceParts.INSTRUMENT_COLORS[from[`${pre}Color`]]);
  const attributes = (geometry) => {
    const color = geometry.attributes.color;
    const size = color.itemSize;
    const out = { filmBare: null, filmCentre: null, filmMiddle: null };
    for (const name of Object.keys(out)) out[name] = new Float32Array(color.count * 3);
    const put = (list, i, { r, g, b }) => { list[i * 3] = r; list[i * 3 + 1] = g; list[i * 3 + 2] = b; };
    const mine = new THREE.Color();
    const seen = new Uint8Array(color.count);
    for (const i of geometry.index.array) {
      if (seen[i]) continue;
      seen[i] = 1;
      mine.setRGB(color.array[i * size], color.array[i * size + 1], color.array[i * size + 2], THREE.LinearSRGBColorSpace);
      let [best, near] = [0, Infinity];
      for (let n = 0; n < table.length; n++) {
        const c = table[n];
        const far = (c.r - mine.r) ** 2 + (c.g - mine.g) ** 2 + (c.b - mine.b) ** 2;
        if (far < near) { near = far; best = n; }
      }
      const sprayed = near < 0.0016; // 木の裏や線など、バーストでない所はそのまま
      put(out.filmBare, i, sprayed ? bare : mine);
      put(out.filmCentre, i, sprayed ? table[96] : mine);
      put(out.filmMiddle, i, sprayed ? table[Math.max(half, best)] : mine);
    }
    return out;
  };
  return { attributes, paints: [table[96], table[half], table[0]] };
}

/** 縁に沿って1周する道。中心から見た向きごとの、いちばん外の点をつなぐ。k（0〜1）→ [x, y] */
function lapOf({ left, low, wide, high, cell, at, box }) {
  const COUNT = 96;
  const [cx, cy] = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2];
  const far = Array.from({ length: COUNT }, () => [0, cx, cy]);
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const [x, y] = [left + (i + 0.5) * cell, low + (j + 0.5) * cell];
    if (at(x, y) === null) continue;
    const n = Math.floor((Math.atan2(x - cx, y - cy) / (Math.PI * 2) + 1) * COUNT) % COUNT;
    const d = Math.hypot(x - cx, y - cy);
    if (d > far[n][0]) far[n] = [d, x, y];
  }
  const line = far.filter(([d]) => d);
  const smoothed = line.map((_, i) => [1, 2].map((axis) => [-1, 0, 1].reduce((sum, d) => sum + line[(i + d + line.length) % line.length][axis] / 3, 0)));
  const lengths = smoothed.map((p, i) => Math.hypot(...p.map((v, axis) => v - smoothed[(i + 1) % smoothed.length][axis])));
  const total = lengths.reduce((a, b) => a + b, 0);
  return (k) => {
    let rest = (k - Math.floor(k)) * total;
    let i = 0;
    while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];
    const [a, b] = [smoothed[i], smoothed[(i + 1) % smoothed.length]];
    return a.map((v, axis) => v + (b[axis] - v) * clamp(rest / (lengths[i] || 1)));
  };
}

/** 塗料の容器が上に付いた、小さいスプレーガン。先端が原点、-z へ吹く */
function gunOf({ THREE, MM }) {
  const tool = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.9, roughness: 0.24 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c49a4a', metalness: 0.85, roughness: 0.3 });
  const black = new THREE.MeshStandardMaterial({ color: '#232428', roughness: 0.6 });
  const cup = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.25, transparent: true, opacity: 0.45, depthWrite: false });
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.3 });
  const add = (geometry, material) => { const mesh = new THREE.Mesh(geometry.scale(MM, MM, MM), material); tool.add(mesh); return mesh; };
  const tube = (list, material, segments = 20) => add(new THREE.LatheGeometry(list.map(([r, z]) => new THREE.Vector2(r, z)), segments).rotateX(Math.PI / 2), material); // 半径と、先端からの距離
  tube([[0, 1], [2.2, 0], [3, 2], [9, 4], [12.5, 8], [12.5, 13], [10, 15], [10, 19]], brass);
  tube([[10, 18], [11.5, 20], [11.5, 30], [9, 34], [9, 88], [7, 92], [0, 92]], steel);
  tube([[0, 112], [5, 112], [6, 109], [6, 98], [3.5, 96], [3.5, 91]], brass, 14); // 後ろの調整ねじ
  // 引き金と握り
  add(new THREE.BoxGeometry(15, 66, 20, 1, 1, 1).translate(0, -33, 0).rotateX(-0.22).translate(0, -4, 74), steel);
  add(new THREE.BoxGeometry(16, 44, 21).translate(0, -40, 0).rotateX(-0.22).translate(0, -4, 74), black);
  add(new THREE.CylinderGeometry(4.5, 4.5, 16, 12).translate(0, -73, 0).rotateX(-0.22).translate(0, -4, 74), brass);
  add(new THREE.BoxGeometry(9, 44, 3).translate(0, -22, 0).rotateX(0.16).translate(0, -4, 47), steel);
  // 空気のホース
  const hose = new THREE.CatmullRomCurve3([[0, -80, 92], [0, -104, 98], [4, -138, 118], [16, -180, 160]].map((p) => new THREE.Vector3(...p)));
  add(new THREE.TubeGeometry(hose, 18, 4.4, 8), black);
  // 容器と、中の塗料
  add(new THREE.CylinderGeometry(4, 4, 16, 12).translate(0, 16, 40), steel);
  add(new THREE.LatheGeometry([[0, 21], [6, 21], [23, 32], [24, 72]].map(([r, y]) => new THREE.Vector2(r * 0.94, y)).concat(new THREE.Vector2(0, 62)), 24).translate(0, 1, 40), paint).name = 'paint';
  add(new THREE.LatheGeometry([[6, 20], [24, 31], [25, 78]].map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(0, 0, 40), cup);
  add(new THREE.LatheGeometry([[0, 85], [8, 84], [26, 81], [26.5, 77], [25, 77]].map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(0, 0, 40), black);
  return { tool, paint };
}

export default {
  id: 'burst',
  play(fx) {
    const { MM, THREE } = fx;
    if (!fx.part('body')) return null;
    const { attributes, paints } = stagesOf(fx);
    const film = filmOn(fx, { ...LOOK, attributes });
    if (!film) return null;
    const { relief } = film;
    const { box } = relief;
    const lap = lapOf(relief);
    const centre = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2];
    const { tool, paint } = gunOf(fx);
    fx.props.add(tool);
    const css = paints.map((c) => c.getStyle());
    const mists = css.map((color) => specksOf(fx, { color, size: 0.75, life: 260, alpha: 0.7, most: 160 }));
    const sound = noiseOf(fx, { freq: 5200, q: 0.4, loud: 0.07 });
    const top = box.max.z;
    /** 段と、その中の割合 → 狙う点と、ガンの向き（胴から見て、どちら側から吹くか） */
    const aimAt = (stage, k) => {
      if (stage === 0) { // 横に振りながら下りる
        const n = Math.min(ROWS - 1, Math.floor(k * ROWS));
        const t = smooth(k * ROWS - n);
        const wide = (box.max.x - box.min.x) / 2 + 20 * MM;
        const y = box.max.y - (box.max.y - box.min.y) * (n + 0.5 + (t - 0.5) * 0.6) / ROWS;
        return { x: centre[0] + (n % 2 ? 1 - 2 * t : 2 * t - 1) * wide, y, side: [0.62, -0.18] };
      }
      const [x, y] = lap(0.36 + k * 1.02); // 右下から1周し、少し重ねる
      const [dx, dy] = [x - centre[0], y - centre[1]];
      const far = Math.hypot(dx, dy) || 1;
      return { x, y, side: [dx / far * 0.2, dy / far * 0.42] }; // 外から斜めに吹く
    };
    const spans = [[0, CENTRE], [CENTRE, MIDDLE], [MIDDLE, RIM]];
    const size = [[70, 58], [56, 56], [54, 54]];
    let past = 0;
    return {
      length: END,
      frame(t) {
        clearOver(fx, within(t, 0, 160));
        spans.forEach(([start, stop], stage) => {
          if (t <= start || past >= stop) return;
          const steps = 8;
          for (let i = 1; i <= steps; i++) {
            const k = within(past + (t - past) * i / steps, start + 60, stop - 90);
            if (k <= 0 || k >= 1) continue;
            const { x, y } = aimAt(stage, k);
            film.add(stage, x, y, size[stage].map((v) => v * MM), Math.min(0.5, (t - past) / steps / 18), { soft: true });
          }
          if (t > stop - 220) film.fill(stage, within(t, stop - 220, stop)); // 吹き残しをなじませる
        });
        const stage = t < CENTRE ? 0 : t < MIDDLE ? 1 : 2;
        const [start, stop] = spans[stage];
        const { x, y, side } = aimAt(stage, within(t, start + 60, stop - 90));
        const back = new THREE.Vector3(side[0], side[1], 0.75).normalize();
        const mouth = back.clone().multiplyScalar(FAR * MM).add(new THREE.Vector3(x, y, top));
        tool.position.copy(mouth);
        tool.lookAt(fx.props.localToWorld(mouth.clone().add(back)));
        const change = Math.min(smooth((t - start) / 110), smooth((stop - t) / 90)); // 色を替える間は引っ込める
        tool.scale.setScalar(Math.max(0.001, change));
        tool.visible = t < RIM && change > 0.25;
        paint.color.copy(paints[stage]);
        const firing = change > 0.9;
        if (firing) {
          const [ax, ay] = fx.project(mouth.toArray());
          const [bx, by] = fx.project([x, y, top]);
          const { over: ctx } = fx;
          const spread = fx.h * 0.075;
          const cone = ctx.createLinearGradient(ax, ay, bx, by);
          const clear = css[stage].replace('rgb(', 'rgba(').replace(')', ',0)');
          cone.addColorStop(0, css[stage]);
          cone.addColorStop(1, clear);
          const [nx, ny] = [-(by - ay), bx - ax].map((v) => v / (Math.hypot(bx - ax, by - ay) || 1));
          ctx.fillStyle = cone;
          for (const [wide, alpha] of [[1, 0.2], [0.6, 0.25], [0.3, 0.3]]) { // 芯ほど濃い
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx + nx * spread * wide, by + ny * spread * wide);
            ctx.lineTo(bx - nx * spread * wide, by - ny * spread * wide);
            ctx.fill();
          }
          const cloud = ctx.createRadialGradient(bx, by, 0, bx, by, spread * 1.5);
          cloud.addColorStop(0, css[stage]);
          cloud.addColorStop(1, clear);
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = cloud;
          ctx.fillRect(bx - spread * 1.5, by - spread * 1.5, spread * 3, spread * 3);
          ctx.globalAlpha = 1;
          mists[stage].emit([bx, by], 7, 30, [(bx - ax) * 0.25, (by - ay) * 0.25]);
        }
        sound.set(firing ? 1 : 0, stage === 0 ? 0.9 : 1.1);
        for (const mist of mists) mist.draw(t);
        past = t;
      },
      end() { sound.end(); film.end(); },
    };
  },
};
