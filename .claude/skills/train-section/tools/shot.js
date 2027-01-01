// 運転台からの眺めを撮る（リポジトリの直下で実行）
//   node .claude/skills/train-section/tools/shot.js <路線 chuo|local> <区間の番号 0〜> <出力フォルダー> [位置m,位置m,...]
// 位置を省くと区間を 100m おきに撮る。1 枚ごとに三角形の数と描画の回数を出す。位置はゲームと同じ（各駅停車は -s）
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const [id, n, out, list] = process.argv.slice(2);
const root = path.resolve(__dirname, '../../../../v3');
const { LINES } = require(path.join(root, 'assets/train.js'));
const line = LINES.find((l) => l.id === id);
const leg = line && line.legs[+n];
if (!leg || !out) { console.error('使い方: shot.js <chuo|local> <区間の番号> <出力フォルダー> [位置,...]'); process.exit(1); }
const at = list ? list.split(',').map(Number) : Array.from({ length: Math.ceil((leg.stop - leg.start) / 100) }, (_, i) => leg.start + i * 100).concat(leg.stop);
const views = [...new Set(fs.readFileSync(path.join(root, 'train.php'), 'utf8').match(/train_view3d[a-z_]*\.js/g))];
const html = `<!doctype html><meta charset="utf-8"><body style="margin:0"><canvas width="844" height="390"></canvas>${['train.js', ...views].map((f) => `<script src="/assets/${f}"></script>`).join('')}`;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); return; }
  const file = path.join(root, path.normalize(url));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'image/webp');
  res.end(fs.readFileSync(file));
}).listen(0, '127.0.0.1', async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } }); // スマホの横向き
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async ([id, n]) => {
    const line = TrainSim.LINES.find((l) => l.id === id);
    window.view = await trainView3d(document.querySelector('canvas'), line.legs, `${location.origin}/assets/toon/vendor/three.module.js`, { back: !!line.back, rapid: TrainSim.LINES[0].legs, sign: '/assets/train_sign.webp' });
    view.size(844, 390);
    view.load(n);
  }, [id, +n]);
  for (const pos of at) {
    // quality(0) は自動の画質下げを戻すため
    const s = await page.evaluate((p) => { view.quality(0); view.draw(p, 0); return view.stats(); }, pos);
    const file = path.join(out, `${id}${n}_${pos}.png`);
    await page.locator('canvas').screenshot({ path: file });
    console.log(file, `三角形 ${s.triangles} 描画 ${s.calls}`);
  }
  await browser.close();
  server.close();
});
