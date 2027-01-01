/* 組み立てモードの加工の動き: 木地の研磨と、導管を埋める目止め。書き方は instrument_effects.js */
import { sheet } from './instrument_effects.js';
import { bodyView, clearOver, filmOn, noiseOf, reliefOf, restOn, smooth, specksOf, strokes, within } from './instrument_fx_film.js';

/** 荒い木地を磨く → 目止めを塗って、斜めにこすり取る → 乾いた目止めを磨いて落とす（ミリ秒） */
const [SAND, FILL, LEVEL, END] = [1050, 2050, 3100, 3350];
const BLOCK = [66, 122, 34]; // 当て木 [横, 縦, 高さ]（mm）
const CARD = [88, 56]; // ヘラ [幅, 高さ]
const SLANT = 0.6; // ヘラの向き。木目に対して斜め
/** 磨く前の木は暗くくすんで見せる（選んだ木の色に掛ける値）。磨くと選んだ色になる（instrument_steps.js） */
export const RAW = [0.82, 0.855, 0.926];
/** 磨いた木は、磨いている間の明るさのまま残す（塗るまで） */
export const SANDED = [1.2, 1.18, 1.14];

const LOOK = {
  // r = 磨いた粉、g = 目止め、b = 磨き終わった所
  top: `
float grain = fxNoise(vec2(at.x * 0.9, at.y * 0.045));
float saw = 0.5 + 0.5 * sin(at.y * 1.9 + fxNoise(at * 0.06) * 5.0);
diffuseColor.rgb *= 1.0 - rawness * (1.0 - film.b) * (0.05 + 0.07 * saw * fxNoise(at * vec2(0.05, 0.4)));
diffuseColor.rgb *= mix(vec3(${RAW.join(', ')}), vec3(${SANDED.join(', ')}), film.b);
vec2 way = vec2(at.x * ${Math.cos(SLANT).toFixed(3)} + at.y * ${Math.sin(SLANT).toFixed(3)}, at.y * ${Math.cos(SLANT).toFixed(3)} - at.x * ${Math.sin(SLANT).toFixed(3)});
float smear = fxNoise(vec2(way.x * 0.35, way.y * 0.025)) * 0.65 + 0.35 * fxNoise(vec2(way.x * 1.1, way.y * 0.05));
// 粉も目止めも薄い膜。下の木の色と木目が、どの段でも見えるようにする
vec3 wood = diffuseColor.rgb;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.30, 0.205, 0.105), wood * 0.7, 0.4), film.g * (0.26 + 0.34 * smear));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(wood * 1.5 + 0.02, vec3(0.86, 0.78, 0.64), 0.2), film.r * (0.3 + 0.2 * grain));`,
  rough: 'roughnessFactor = mix(roughnessFactor, 0.42, film.g * 0.7);',
};

/** 黒いゴムの当て木。下に紙やすりを巻く */
function blockOf({ THREE, MM }) {
  const [w, h, d] = BLOCK.map((v) => v * MM);
  const tool = new THREE.Group();
  const outline = new THREE.Shape();
  const r = 5 * MM; // 角の丸み
  outline.moveTo(-w / 2 + r, -h / 2);
  for (const [x, y, from] of [[1, -1, -0.5], [1, 1, 0], [-1, 1, 0.5], [-1, -1, 1]]) outline.absarc(x * (w / 2 - r), y * (h / 2 - r), r, from * Math.PI, (from + 0.5) * Math.PI);
  const rubber = new THREE.ExtrudeGeometry(outline, { depth: d - 6 * MM, bevelSize: 2.5 * MM, bevelThickness: 3 * MM, bevelOffset: -2.5 * MM, bevelSegments: 3, curveSegments: 5 });
  tool.add(new THREE.Mesh(rubber.translate(0, 0, 4 * MM), new THREE.MeshStandardMaterial({ color: '#26272a', roughness: 0.62 })));
  const paper = new THREE.MeshStandardMaterial({ color: '#c79a4e', roughness: 0.95 });
  const sheet = (sx, sy, sz, x, y, z) => tool.add(new THREE.Mesh(new THREE.BoxGeometry(sx * MM, sy * MM, sz * MM).translate(x * MM, y * MM, z * MM), paper));
  sheet(BLOCK[0] - 1, BLOCK[1] + 2, 1.4, 0, 0, 0.7);
  for (const side of [-1, 1]) sheet(BLOCK[0] - 1, 1.2, 15, 0, side * (BLOCK[1] / 2 + 0.6), 7.5); // 端の折り返し
  return tool;
}

/** 目止めをこすり取る、薄いヘラ。下の縁に目止めがたまる */
function cardOf({ THREE, MM }) {
  const [w, h] = CARD.map((v) => v * MM);
  const tool = new THREE.Group();
  const plate = new THREE.PlaneGeometry(w, h, 1, 10).translate(0, h / 2, 0);
  const at = plate.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, 9 * MM * (1 - at.getY(i) / h) ** 2); // 押されてしなる
  plate.computeVertexNormals();
  tool.add(new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ color: '#e7dcc0', roughness: 0.4, side: THREE.DoubleSide })));
  const paste = new THREE.CapsuleGeometry(3.4 * MM, w * 0.9, 4, 10).rotateZ(Math.PI / 2).translate(0, -3 * MM, 3 * MM);
  tool.add(new THREE.Mesh(paste, new THREE.MeshStandardMaterial({ color: '#8f7850', roughness: 0.45 })));
  return tool;
}

const SCRAPE = 1300; // 杢を削り落とす長さ（ミリ秒）

/** 杢を「なし」にするとき: 当て木で磨いて、通った所から下の無地の木を出す */
export const scrape = {
  id: 'scrape',
  faces: true,
  play(fx) {
    const { MM, THREE, over: ctx, w, h } = fx;
    const body = fx.part('body');
    if (!body) return null;
    const relief = reliefOf(fx, body);
    const block = blockOf(fx);
    fx.props.add(block);
    const rub = strokes(relief, 62 * MM);
    const [mask, face] = [sheet({ width: w, height: h }), relief.box.max.z];
    const pen = mask.getContext('2d');
    const corner = (x, y, sx, sy) => fx.project([x + sx * BLOCK[0] * 0.62 * MM, y + sy * BLOCK[1] * 0.62 * MM, face]);
    const powder = specksOf(fx, { color: '#d9c49c', size: 1.25, fall: 620, life: 560 });
    const sound = noiseOf(fx, { freq: 2600, q: 0.6, loud: 0.09 });
    let past = 0;
    return {
      length: SCRAPE,
      frame(t) {
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const { x, y } = rub(within(past + (t - past) * i / steps, 0, SCRAPE - 250));
          pen.beginPath();
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pen.lineTo(...corner(x, y, sx, sy));
          pen.fill();
        }
        past = t;
        fx.cover((to) => { // 磨いた所から、変えた後の木が見える。最後に磨き残しも消す
          to.drawImage(mask, 0, 0);
          to.globalAlpha = within(t, SCRAPE - 250, SCRAPE);
          to.fillRect(0, 0, w, h);
          to.globalAlpha = 1;
        });
        const { x, y, speed } = rub(within(t, 0, SCRAPE - 250));
        block.position.set(x, y, face);
        block.visible = t < SCRAPE - 200;
        if (block.visible) powder.emit(fx.project([x, y - BLOCK[1] / 2 * MM, face]), 9, 20, [0, 30]);
        powder.draw(t, ctx);
        sound.set(block.visible ? 0.25 + 0.75 * speed : 0, 0.8 + 0.4 * speed);
      },
      end() { sound.end(); },
    };
  },
};

export default {
  id: 'sand',
  play(fx) {
    const { MM, THREE } = fx;
    if (fx.painted) return null; // 塗った後に戻ってきたとき
    const rawness = { value: 0 };
    const film = filmOn(fx, { ...LOOK, uniforms: { rawness } });
    if (!film) return null;
    for (const skin of film.skins) skin.color.setRGB(1, 1, 1); // 膜は選んだ色から作り、磨けていない所だけを暗くする
    const { box } = film.relief;
    const [block, card] = [blockOf(fx), cardOf(fx)];
    const holder = new THREE.Group(); // 傾き。中の道具は、向きだけを持つ
    fx.props.add(holder);
    holder.add(block, card);
    const rub = strokes(film.relief, 62 * MM);
    // ヘラは斜めの帯を、上から順にこする
    const [cx, cy] = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2];
    const [aside, along] = [[Math.cos(SLANT), Math.sin(SLANT)], [-Math.sin(SLANT), Math.cos(SLANT)]];
    const long = Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y) / 2;
    const bands = Math.ceil(long * 2 / (76 * MM));
    const wipe = (k) => {
      const n = Math.min(bands - 1, Math.floor(k * bands));
      const t = smooth(k * bands - n);
      const [u, v] = [long - (n + 0.5) * long * 2 / bands, long * 0.78 * (1 - 2 * t)];
      return { x: cx + aside[0] * u + along[0] * v, y: cy + aside[1] * u + along[1] * v };
    };
    const powder = specksOf(fx, { color: '#d9c49c', size: 1.25, fall: 620, life: 760 });
    const sound = noiseOf(fx, { freq: 2600, q: 0.6, loud: 0.09 });
    const steps = 6; // 1コマで動く間を、細かく塗る
    const corner = new THREE.Vector3();
    let past = 0;
    /** 道具を当てる。胴の外では、縁の高さのまま浮かせる */
    let floor = box.max.z;
    const boards = ['neck', 'board', 'fret'].map((name) => fx.part(name)?.box).filter(Boolean); // 付いているネックに、道具が刺さらないように浮かせる
    let lift = 0;
    const rest = (tool, x, y, half) => {
      const on = restOn(film, x, y, half);
      if (on.z !== null) floor = on.z;
      const over = boards.filter(({ min, max }) => x + half[0] > min.x && x - half[0] < max.x && y + half[1] * 2 > min.y);
      lift += (Math.max(0, ...over.map(({ max }) => max.z - floor)) - lift) * 0.6;
      holder.position.set(x, y, floor + lift + (on.z === null ? 6 * MM : 0));
      holder.rotation.set(on.tiltX, on.tiltY, 0);
      for (const each of [block, card]) each.visible = each === tool;
      return on.z !== null;
    };
    return {
      length: END,
      view: bodyView(box),
      frame(t) {
        clearOver(fx);
        rawness.value = smooth(t / 180);
        if (t < SAND || t >= FILL) {
          const [start, stop] = t < SAND ? [0, SAND] : [FILL, LEVEL];
          for (let i = 1; i <= steps; i++) {
            const at = past + (t - past) * i / steps;
            const { x, y } = rub(within(at, start, stop));
            const size = [38 * MM, 66 * MM];
            film.add(2, x, y, size, 1);
            if (t >= FILL) film.add(1, x, y, size, -0.5);
            film.add(0, x, y, size, at < stop ? 0.17 : 0);
          }
          const { x, y, speed } = rub(within(t, start, stop));
          const touching = rest(block, x, y, [BLOCK[0] / 2 * MM, BLOCK[1] / 2 * MM]);
          if (touching && t < stop) {
            const [px, py] = fx.project([x, y - BLOCK[1] / 2 * MM, floor]);
            powder.emit([px, py], 9, 20, [0, 30]);
          }
          sound.set(t < stop ? 0.25 + 0.75 * speed : 0, 0.8 + 0.4 * speed);
          if (t >= LEVEL) { // 粉を払って終わる
            const k = within(t, LEVEL, END);
            film.fade(0, k);
            film.fade(1, k);
            film.fill(2, k); // 磨き残しなく、磨いた色にそろえる
            block.visible = k < 0.25;
          }
        } else {
          const fine = steps * 3; // ヘラは速いので、もっと細かく
          for (let i = 1; i <= fine; i++) {
            const { x, y } = wipe(within(past + (t - past) * i / fine, SAND, FILL - 60));
            film.add(1, x, y, [46 * MM, 26 * MM], 0.55, { turn: SLANT });
            film.add(0, x, y, [46 * MM, 26 * MM], -0.5, { turn: SLANT });
          }
          const { x, y } = wipe(within(t, SAND, FILL - 60));
          const touching = rest(card, x, y, [CARD[0] / 2 * MM, 12 * MM]);
          card.rotation.set(0.62, 0, SLANT, 'ZXY'); // 手前へ寝かせて引く
          sound.set(touching ? 0.45 : 0.1, 0.35);
        }
        powder.draw(t);
        if (block.visible) { // 当て木の手前に粉を描かない
          holder.updateMatrix();
          const { over: ctx } = fx;
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ctx.lineTo(...fx.project(corner.set(sx * BLOCK[0] / 2 * MM, sy * BLOCK[1] / 2 * MM, BLOCK[2] * MM).applyMatrix4(holder.matrix).toArray()));
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
        past = t;
      },
      end() { sound.end(); film.end(); },
    };
  },
};
