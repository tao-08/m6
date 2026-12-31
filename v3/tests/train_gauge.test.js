// node v3/tests/train_gauge.test.js — 自分の電車が通る幅に、柱・壁・草木が食い込んでいないか（全路線・全区間）
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const assets = path.join(__dirname, '../assets');
const HALF = 1.4;        // 線路の真ん中から車体の端まで
const [LOW, HIGH] = [0.45, 3.3]; // レールの上の高さ
const WEED = 1.2;         // これより低い草は当たってよい
const EYE = 2.6;         // 運転台の目の高さ
const CELL = 8;

const fake = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : (k in t && k !== 'name' && k !== 'length' ? t[k] : (t[k] = fake()))),
  apply: () => fake(),
  construct: () => fake(),
});

(async () => {
  const real = await import(pathToFileURL(path.join(assets, 'toon/vendor/three.module.js')).href);
  let seen; // 最後に描いた [景色, カメラ]
  class WebGLRenderer { constructor() { return new Proxy(this, { get: (t, k) => (k === 'render' ? (scene, camera) => { seen = [scene, camera]; } : k in t ? t[k] : (t[k] = fake())), set: (t, k, v) => { t[k] = v; return true; } }); } }
  class PMREMGenerator { fromScene() { return { texture: null }; } dispose() {} }
  globalThis.__three = { ...real, WebGLRenderer, PMREMGenerator };
  const module = `data:text/javascript,${encodeURIComponent(`const t = globalThis.__three; ${Object.keys(real).map((k) => `export const ${k} = t.${k};`).join('')}`.replace(/export const (WebGLRenderer|PMREMGenerator) = t\.\1;/g, '') + 'export const WebGLRenderer = t.WebGLRenderer, PMREMGenerator = t.PMREMGenerator;')}`;

  const page = fs.readFileSync(path.join(__dirname, '../train.php'), 'utf8');
  const files = [...new Set(page.match(/train_view3d[a-z_]*\.js/g))];
  const env = { document: fake(), window: fake(), localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Image: fake(), devicePixelRatio: 1 };
  const trainView3d = new Function(...Object.keys(env), `${files.map((f) => fs.readFileSync(path.join(assets, f), 'utf8')).join('\n')}; return trainView3d;`)(...Object.values(env));
  const { LINES } = require('../assets/train.js');

  const bad = [];
  let looked = 0;
  for (const line of LINES) {
    const view = await trainView3d(fake(), line.legs, module, { back: !!line.back, rapid: LINES[0].legs });
    view.size(640, 360);
    line.legs.forEach((leg, n) => {
      view.load(n);
      // 1m おきの、線路の真ん中の位置と向き
      const near = new Map();
      for (let pos = leg.start; pos < leg.stop; pos += 1) {
        view.draw(pos, 0);
        const { position: p, rotation: r } = seen[1];
        const c = { pos, x: p.x, y: p.y - EYE, z: p.z, cos: Math.cos(r.y), sin: Math.sin(r.y) };
        const key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
        near.set(key, [...near.get(key) || [], c]);
      }
      const hits = new Map();
      /** 線路の点 c から見た [横, 高さ, 前後] */
      const from = (c, x, y, z) => [(x - c.x) * c.cos - (z - c.z) * c.sin, y - c.y, (x - c.x) * c.sin + (z - c.z) * c.cos];
      seen[0].traverse((mesh) => {
        if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.geometry.index || !mesh.geometry.attributes.color || mesh.parent !== seen[0] || mesh.material.blending === real.AdditiveBlending) return; // 光は除く
        const p = mesh.geometry.attributes.position.array;
        const ix = mesh.geometry.index.array;
        const leaf = !!mesh.material.alphaTest;
        for (let t = 0; t < ix.length; t += 3) {
          const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
          const len = Math.max(...[[a, b], [b, c], [c, a]].map(([i, j]) => Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2])));
          if (len > 60) continue; // 遠くの地面など
          const lo = [0, 2].map((k) => Math.floor(Math.min(p[a + k], p[b + k], p[c + k]) / CELL) - 1);
          const hi = [0, 2].map((k) => Math.floor(Math.max(p[a + k], p[b + k], p[c + k]) / CELL) + 1);
          const box = [[-HALF, HALF], [leaf ? WEED : LOW, HIGH], [-0.5, 0.5]];
          for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (const rail of near.get(`${i},${j}`) || []) {
            looked++;
            const v = [a, b, c].map((o) => from(rail, p[o], p[o + 1], p[o + 2]));
            if (box.some(([min, max], k) => v.every((q) => q[k] <= min) || v.every((q) => q[k] >= max))) continue;
            const m = Math.max(1, Math.ceil(len / 0.3));
            for (let d = 0; d <= m; d++) for (let e = 0; e <= m - d; e++) {
              const q = box.map((_, k) => v[0][k] + (v[1][k] - v[0][k]) * d / m + (v[2][k] - v[0][k]) * e / m);
              if (box.every(([min, max], k) => q[k] > min && q[k] < max)) hits.set(Math.round(rail.pos / 10) * 10, `横 ${q[0].toFixed(1)} 高さ ${q[1].toFixed(1)}`);
            }
          }
        }
      });
      hits.forEach((v, pos) => bad.push(`${line.id} ${leg.from}→${leg.to} ${pos}m ${v}`));
    });
    view.dispose();
  }
  assert(looked > 10000, `形を調べている（${looked}）`);
  assert.deepStrictEqual(bad, [], '線路に食い込む形がない');
  console.log('ok', looked);
})().catch((e) => { console.error(String(e.stack).slice(0, 3000)); process.exit(1); });
