// 駅名標の画像 v3/assets/train_sign.webp を作る。駅・番号・デザインを変えたら作り直す
//   字は Noto Sans（SIL Open Font License）。フォントそのものは配らず、絵にして使う
//   mkdir /tmp/fonts && cd /tmp/fonts && npm init -y && npm i --ignore-scripts @fontsource/noto-sans @fontsource/noto-sans-jp @fontsource/noto-sans-sc @fontsource/noto-sans-kr
//   node tools/train_sign/make.js /tmp/fonts/node_modules/@fontsource   （Playwright と Python の Pillow が要る）
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const fonts = path.resolve(process.argv[2]);
const assets = path.join(__dirname, '../../v3/assets');
const css = ['', '-jp', '-sc', '-kr'].flatMap((f) => [500, 700, 900].map((w) => `<link rel="stylesheet" href="/noto-sans${f}/${w}.css">`)).join('');
const server = http.createServer((req, res) => {
  if (req.url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(`<!doctype html>${css}<canvas></canvas>`); return; }
  const file = path.join(fonts, path.normalize(req.url));
  if (!file.startsWith(fonts) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', file.endsWith('.css') ? 'text/css' : 'font/woff2');
  res.end(fs.readFileSync(file));
}).listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.addScriptTag({ content: fs.readFileSync(path.join(assets, 'train_view3d_sign.js'), 'utf8') + fs.readFileSync(path.join(__dirname, 'paint.js'), 'utf8') });
  const data = await page.evaluate(async () => {
    const letters = JSON.stringify([STATIONS, LINES]) + '0123456789';
    const loaded = await Promise.all(['', ' JP', ' SC', ' KR'].flatMap((f) => [500, 700, 900].map((w) => document.fonts.load(`${w} 20px "Noto Sans${f}"`, letters))));
    if (loaded.some((l) => !l.length)) throw new Error('フォントが読めない');
    const canvas = document.querySelector('canvas');
    sheet(canvas);
    return canvas.toDataURL('image/png');
  });
  const out = path.join(assets, 'train_sign.webp');
  // 64 色に減らして劣化なしの webp にする（約 100KB）
  execFileSync('python3', ['-c', 'import io,sys; from PIL import Image; Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB").quantize(64, dither=0).convert("RGB").save(sys.argv[1], "WEBP", lossless=True, method=6)', out], { input: Buffer.from(data.split(',')[1], 'base64') });
  console.log(out, fs.statSync(out).size);
  await browser.close();
  server.close();
});
