// ギター・ベースの3Dを PNG に撮る。DB もログインも不要。
// 使い方: node .claude/skills/instrument-add/tools/render.mjs gt 12 /tmp/shots ['{"gtColor":8}'] [--bg=#ff00ff] [--clay]
// 出力: front back side front45 back45 head headback bridge heel の PNG
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../v3');
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [kind, shape, out, extra = '{}'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!out || !['gt', 'ba'].includes(kind)) { console.error('使い方: node render.mjs <gt|ba> <形の番号> <出力先> [parts の JSON] [--bg=#ff00ff] [--clay]'); process.exit(1); }
const bg = flags.find((f) => f.startsWith('--bg='))?.slice(5) || '#8d8d8d';

const page = `<!doctype html><body style="margin:0"><script src="/assets/face_parts.js"></script><script type="module">
import * as THREE from '/assets/toon/vendor/three.module.js';
import { buildInstrument } from '/assets/instrument_build.js';
import { createReal } from '/assets/instrument_real.js';
import { STICKER_SIDES } from '/assets/instrument_surface.js';
const FP = window.FaceParts;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); document.body.append(r.domElement);
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping;
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
const real = createReal(r, { front: { value: blank }, back: { value: blank }, rim: { value: .022 }, side: { value: blank }, sideCount: { value: 0 }, sideAt: { value: Array.from({ length: STICKER_SIDES }, () => new THREE.Vector4()) }, sideOut: { value: Array.from({ length: STICKER_SIDES }, () => new THREE.Vector2()) } });
let obj, scene;
window.build = (kind, shape, extra, bg, clay) => {
  const d = { [kind + 'Shape']: shape };
  for (const [n, v] of Object.entries(FP.SHAPE_DEFAULTS[kind]?.[shape] || {})) d[kind + n] = v;
  obj = buildInstrument(kind, { ...FP.normalize(d), ...extra, real: true, screws: true }, 3); real.dress(obj);
  if (clay) obj.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: '#b8b8b8', roughness: .22, metalness: .75, side: THREE.DoubleSide }); });
  scene = new THREE.Scene(); scene.background = new THREE.Color(bg); scene.environment = real.environment; scene.add(...real.lights, obj); real.set(scene, { gloss: true, light: true });
  obj.updateMatrixWorld(true);
};
window.shot = (spot, az, el, width, w, h) => {
  r.setSize(w, h);
  const mesh = obj.children[0];
  const t = new THREE.Vector3();
  if (spot === 'all') width = obj.userData.fit * 1.08 * w / h;
  else t.set(0, mesh.userData.spots[spot], 0).applyMatrix4(mesh.matrixWorld);
  const cam = new THREE.PerspectiveCamera(20, w / h, .01, 30);
  const d = width / 2 / Math.tan(10 * Math.PI / 180) / (w / h), a = az * Math.PI / 180, e = el * Math.PI / 180;
  cam.position.set(t.x + d * Math.sin(a) * Math.cos(e), t.y + d * Math.sin(e), t.z + d * Math.cos(a) * Math.cos(e)); cam.lookAt(t);
  r.render(scene, cam); return r.domElement.toDataURL('image/png');
};
window.ready = 1;
</script>`;

// 名前, 見る所, 横の角度, 縦の角度, 画面に入る幅(m), 画像の幅, 高さ
const VIEWS = [
  ['front', 'all', 0, 0, 0, 700, 1400], ['back', 'all', 180, 0, 0, 700, 1400], ['side', 'all', 90, 0, 0, 700, 1400],
  ['front45', 'all', 35, 15, 0, 900, 1400], ['back45', 'all', 145, 15, 0, 900, 1400],
  ['head', 'head', 0, 0, .3, 900, 900], ['headback', 'head', 180, 0, .3, 900, 900],
  ['bridge', 'bridge', 30, -35, .22, 900, 700], ['heel', 'neck', 140, -20, .5, 900, 900],
];

const types = { '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, s) => {
  const url = q.url.split('?')[0];
  if (url === '/page.html') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(page); }
  const file = path.join(root, url);
  if (!file.startsWith(root + '/assets/')) { s.writeHead(404); return s.end(); }
  fs.readFile(file, (err, data) => { s.writeHead(err ? 404 : 200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); s.end(data); });
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
try {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => { failed = true; console.error(e.message); });
  await tab.goto(`http://127.0.0.1:${server.address().port}/page.html`);
  await tab.waitForFunction('window.ready', null, { timeout: 60000 });
  await tab.evaluate(([k, s, x, b, c]) => window.build(k, s, x, b, c), [kind, Number(shape), JSON.parse(extra), bg, flags.includes('--clay')]);
  for (const [name, ...view] of VIEWS) {
    const url = await tab.evaluate((v) => window.shot(...v), view);
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? 'NG: ページでエラー' : `${VIEWS.length} 枚を ${out} に保存`);
process.exitCode = failed ? 1 : 0;
