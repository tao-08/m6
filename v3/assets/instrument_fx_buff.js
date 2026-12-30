/* 組み立てモードの加工の動き: 艶出しのバフがけ。書き方は instrument_effects.js */
import { bodyView, clearOver, filmOn, noiseOf, restOn, smooth, specksOf, strokes, within } from './instrument_fx_film.js';

const [START, STOP, END] = [260, 3500, 4100]; // 水研ぎの曇りが出る → 磨く → 照りが走る（ミリ秒）
const WHEEL = [84, 72]; // 綿のバフ [半径, 幅]（mm）
const SHEETS = 5; // 重ねるバフの枚数
const TURN = 0.021; // 1ミリ秒に回る角度。実物の毎分1750回転は速すぎて止まって見えるので、遅くする

const LOOK = {
  // r = 水研ぎの曇り
  top: `
float scratch = fxNoise(vec2(at.x * 1.6 + at.y * 0.5, at.y * 0.05 - at.x * 0.016)) * 0.6 + 0.4 * fxNoise(vec2(at.x * 0.06, at.y * 1.8));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72 + vec3(0.12), film.r * (0.55 + 0.45 * scratch));
float shine = exp(-pow((at.x * 0.8 + at.y * 0.6 - glint) / 26.0, 2.0));
diffuseColor.rgb += vec3(0.42) * shine;`,
  rough: 'roughnessFactor = mix(roughnessFactor, 0.72, film.r); filmDull = film.r;',
};

/** 綿の布を重ねた、円いバフと軸 */
function wheelOf({ THREE, MM }) {
  const tool = new THREE.Group();
  const spin = new THREE.Group();
  tool.add(spin);
  const [radius, wide] = WHEEL;
  const cotton = new THREE.MeshStandardMaterial({ color: '#f6f2e8', roughness: 1, side: THREE.DoubleSide, vertexColors: true });
  const step = wide / SHEETS;
  const tint = new THREE.Color();
  for (let n = 0; n < SHEETS; n++) {
    const x = (n - (SHEETS - 1) / 2) * step;
    // 1枚の断面。縁はふくらみ、間に溝ができる
    const sheet = new THREE.LatheGeometry([[17, -1.6], [30, -2.6], [radius * 0.7, -step * 0.45], [radius * 0.955, -step * 0.5], [radius * 0.99, -step * 0.42], [radius, -step * 0.2], [radius, step * 0.2], [radius * 0.99, step * 0.42], [radius * 0.955, step * 0.5], [radius * 0.7, step * 0.45], [30, 2.6], [17, 1.6]].map(([r, y]) => new THREE.Vector2(r, y)), 72);
    const at = sheet.attributes.position;
    const color = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const [a, r] = [Math.atan2(at.getX(i), at.getZ(i)), Math.hypot(at.getX(i), at.getZ(i))];
      const out = (r - 17) / (radius - 17);
      const pleat = Math.sin(a * 18 + n * 1.7) * 0.6 + Math.sin(a * 31 + n) * 0.4; // 布のひだと、ほつれた縁
      const k = 1 + (Math.sin(a * 47 + n * 5) * Math.sin(a * 29 + n)) * 0.012 * out ** 4;
      at.setXYZ(i, at.getX(i) * k, at.getY(i) + pleat * 1.3 * (1 - out) * out * 4, at.getZ(i) * k);
      const side = Math.abs(at.getY(i)) / (step / 2);
      tint.setScalar(0.94 + pleat * 0.06 * (1 - out ** 4) - 0.12 * smooth((side - 0.8) * 4) * out);
      color.set([tint.r, tint.g, tint.b * 0.97], i * 3);
    }
    sheet.setAttribute('color', new THREE.BufferAttribute(color, 3));
    sheet.computeVertexNormals();
    spin.add(new THREE.Mesh(sheet.rotateZ(Math.PI / 2).translate(x, 0, 0).scale(MM, MM, MM), cotton));
  }
  // 縁からほつれた糸
  const threads = [];
  for (let i = 0; i < 420; i++) {
    const [a, r, x] = [Math.random() * Math.PI * 2, radius * (1.01 + Math.random() * 0.055), (Math.random() - 0.5) * wide * 1.02];
    const b = a + (Math.random() - 0.5) * 0.06;
    threads.push(x, Math.cos(a) * radius * 0.98, Math.sin(a) * radius * 0.98, x + (Math.random() - 0.5) * 3, Math.cos(b) * r, Math.sin(b) * r);
  }
  const fringe = new THREE.BufferGeometry();
  fringe.setAttribute('position', new THREE.Float32BufferAttribute(threads.map((v) => v * MM), 3));
  spin.add(new THREE.LineSegments(fringe, new THREE.LineBasicMaterial({ color: '#e6dfcd', transparent: true, opacity: 0.75 })));
  const steel = new THREE.MeshStandardMaterial({ color: '#c5cad2', metalness: 0.9, roughness: 0.28 });
  const add = (geometry) => spin.add(new THREE.Mesh(geometry.rotateZ(Math.PI / 2).scale(MM, MM, MM), steel));
  add(new THREE.CylinderGeometry(8, 8, wide + 46, 20)); // 軸
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(24, 24, 3, 28).translate(0, side * (wide / 2 - 2), 0)); // 布を挟む板
    add(new THREE.CylinderGeometry(14, 14, 9, 6).translate(0, side * (wide / 2 + 5), 0)); // ナット
  }
  return { tool, spin };
}

export default {
  id: 'buff',
  play(fx) {
    const { MM, THREE } = fx;
    const glint = { value: -9999 };
    const film = filmOn(fx, { ...LOOK, uniforms: { glint }, start: [1, 0, 0, 0] });
    if (!film) return null;
    const { box } = film.relief;
    const { tool, spin } = wheelOf(fx);
    fx.props.add(tool);
    const run = strokes(film.relief, WHEEL[1] * 0.92 * MM);
    const lint = specksOf(fx, { color: '#cfc6b0', size: 0.7, fall: 160, life: 700, alpha: 0.6 });
    const sound = noiseOf(fx, { freq: 420, q: 0.9, loud: 0.16 });
    const sweep = [box.min.x * 0.8 + box.min.y * 0.6, box.max.x * 0.8 + box.max.y * 0.6].map((v) => v / MM);
    let floor = box.max.z;
    let past = 0;
    return {
      length: END,
      view: fx.from === fx.to ? bodyView(box) : null, // 艶だけを替えたときは、今の見る所のまま
      frame(t) {
        clearOver(fx, within(t, 0, START)); // 艶だけを替えたときは、替える前の姿から始まる
        for (let i = 1; i <= 6; i++) {
          const at = past + (t - past) * i / 6;
          if (at < START || at > STOP) continue;
          const { x, y } = run(within(at, START, STOP));
          film.add(0, x, y, [41 * MM, 30 * MM], -0.42);
        }
        if (t > STOP - 200) film.fade(0, within(t, STOP - 200, STOP));
        const { x, y, speed } = run(within(t, START, STOP));
        const on = restOn(film, x, y, [WHEEL[1] / 2 * MM, 14 * MM]);
        if (on.z !== null) floor += (on.z - floor) * 0.5; // 段差で跳ねない
        const away = Math.max(1 - smooth(within(t, 0, START)), smooth(within(t, STOP, STOP + 260)));
        tool.position.set(x, y, floor + (WHEEL[0] * 0.96 + away * 60) * MM);
        tool.rotation.set(0, on.tiltY, 0);
        tool.scale.setScalar(Math.max(0.001, 1 - away));
        tool.visible = away < 1;
        spin.rotation.x = t * TURN;
        if (away < 0.1 && on.z !== null) lint.emit(fx.project([x, y - 20 * MM, floor]), 2, 26, [0, 60]);
        lint.draw(t);
        sound.set(away < 1 ? (1 - away) * (0.6 + 0.4 * speed) : 0, 0.85 + 0.25 * speed);
        glint.value = t < STOP ? -9999 : sweep[0] - 80 + (sweep[1] - sweep[0] + 160) * smooth(within(t, STOP + 40, END));
        past = t;
      },
      end() { sound.end(); film.end(); },
    };
  },
};
