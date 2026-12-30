/*
 * 組み立てモードの加工の動き: 杢を印刷したフィルムを貼る（フォトフレイム）。書き方は instrument_effects.js
 *
 * 杢を刷ったフィルムを胴にかぶせ、真空と熱で密着させてからはがすと、インクだけが木に残る（fuzzfaced.net の Foto Flame の説明による）。
 * 作業中の写真は見つかっていない。フィルムを張る枠・はがす向き・速さは推測。杢の絵は、変えた後の胴から写し取る
 */
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { clamp, dissolve, facing, mix, noises, pixels, smooth, trace } from './instrument_fx_tools.js';

const LAND = 520; // かぶさるまで
const [PRESS, PRESSED] = [560, 1350]; // 温めて吸い付ける
const [PEEL, PEELED] = [1430, 2350]; // はがす
const LENGTH = 2650;
const EDGE = 26; // フィルムが胴からはみ出す幅（mm）
const ROLL = 34; // はがしたフィルムの丸まりの半径（mm）
const ROWS = 72;

/** 変えた後の胴から、杢だけが写る四角を探し、裏返しながら並べてフィルムの絵にする */
function printOf(fx, after, mask, box, face, [fw, fh]) {
  const { min, max } = box;
  const { data, width } = mask.getContext('2d').getImageData(0, 0, mask.width, mask.height);
  const solid = after.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, after.width, after.height).data;
  let best = null;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 10; j++) {
    const at = [mix(min.x, max.x, 0.04 + i * 0.09), mix(max.y, min.y, 0.06 + j * 0.075)];
    const [[x0, y0], [x1, y1]] = [fx.project([at[0], at[1], face]), fx.project([at[0] + (max.x - min.x) * 0.24, at[1] - (max.y - min.y) * 0.16, face])];
    const [left, right, top, bottom] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
    let score = 0;
    for (let y = top; y < bottom; y += 6) for (let x = left; x < right; x += 6) {
      if (solid[(Math.round(y) * after.width + Math.round(x)) * 4 + 3] < 250) score -= 4;
      score += data[((y >> 1) * width + (x >> 1)) * 4 + 3] > 0 ? 1 : 0;
    }
    if (!best || score > best.score) best = { score, left, top, wide: right - left, tall: bottom - top };
  }
  const print = sheet({ width: Math.ceil(fw), height: Math.ceil(fh) });
  const pen = print.getContext('2d');
  const { left, top, wide, tall } = best;
  for (let i = 0; i * wide < fw; i++) for (let j = 0; j * tall < fh; j++) {
    pen.setTransform(i % 2 ? -1 : 1, 0, 0, j % 2 ? -1 : 1, (i + (i % 2)) * wide, (j + (j % 2)) * tall);
    pen.drawImage(after, left, top, wide, tall, 0, 0, wide + 1, tall + 1);
  }
  return print;
}

export default {
  id: 'foto',
  play(fx) {
    const { over: ctx, before, w, h } = fx;
    const body = fx.part('body');
    if (!body) return dissolve(fx);
    const side = facing(fx);
    const { min, max } = body.box;
    const face = side > 0 ? max.z : min.z;
    const [o, along, deep] = [[0, 0], [0.05, 0], [0, 0.05]].map(([x, z]) => fx.project([x, body.center.y, z]));
    if (Math.abs(deep[0] - o[0]) > 0.6 * Math.abs(along[0] - o[0])) return dissolve(fx); // 横からでは、フィルムの面が見えない
    const { mask, top: first, bottom: end } = fx.changed();
    if (side < 0 && first === 0 && end === 1) return dissolve(fx); // 見えている側には杢が出ない
    const after = sheet({ width: w, height: h });
    after.getContext('2d').drawImage(ctx.canvas.previousElementSibling, 0, 0); // over のすぐ下が 3D の画面
    const mm = pixels(fx, [0, body.center.y, face]);
    const [left, right] = side > 0 ? [min.x - EDGE * MM, max.x + EDGE * MM] : [max.x + EDGE * MM, min.x - EDGE * MM]; // 画面の左・右
    const [top, bottom] = [max.y + EDGE * MM, min.y - EDGE * MM];
    const tall = top - bottom;
    const size = [Math.abs(right - left) / MM * mm, tall / MM * mm];
    const print = printOf(fx, after, mask, body.box, face, size);

    // しわ。胴の外側から縁へ向かう筋で、吸い付くと消える
    const wrinkles = Array.from({ length: 46 }, () => {
      const a = Math.random() * Math.PI * 2;
      return { a, from: mix(0.5, 0.8, Math.random()), long: mix(0.25, 0.55, Math.random()), bend: (Math.random() - 0.5) * 0.12, gone: mix(0.35, 1, Math.random()) };
    });

    // 吸い付いたフィルムに浮き出る、胴の縁の光と影
    const rim = sheet({ width: w, height: h });
    const rimPen = rim.getContext('2d');
    const gleam = sheet({ width: w, height: h });
    for (const [shift, color] of [[1.6, 'rgb(40, 28, 16)'], [-1.6, 'rgb(255, 255, 255)']]) { // 右下に影、左上に光
      const one = sheet({ width: w, height: h });
      const pen = one.getContext('2d');
      pen.drawImage(after, shift * mm, shift * mm);
      pen.globalCompositeOperation = 'destination-out';
      pen.drawImage(after, 0, 0);
      pen.globalCompositeOperation = 'source-in';
      pen.fillStyle = color;
      pen.fillRect(0, 0, w, h);
      rimPen.drawImage(one, 0, 0);
    }

    const sound = noises(fx.audio());
    sound.hiss({ length: 0.3, freq: 2600, q: 0.6, loud: 0.03, at: 0.25 });
    sound.hiss({ length: (PRESSED - PRESS) / 1000, freq: 520, q: 1.2, loud: 0.05, at: PRESS / 1000, attack: 0.3 });
    sound.hiss({ length: (PEELED - PEEL) / 1000, freq: 3400, q: 0.9, loud: 0.05, at: PEEL / 1000, attack: 0.1 });

    /** はがれ目の v。下から上へ動く */
    const frontAt = (t) => (t < PEEL ? 1 : 1.02 - 1.35 * smooth((t - PEEL) / (PEELED - PEEL)));
    /** フィルムの v（0 = 上の端、1 = 下の端）の所の [y, 面からの浮き] */
    const shape = (v, t) => {
      const near = smooth(t / LAND);
      if (t < PEEL) {
        const lift = (1 - near) * (0.24 - v * 0.14); // 下の端から先に着く
        return [top - v * tall + (1 - near) * 0.5, lift + (1 - smooth((t - PRESS) / 500)) * 6 * MM];
      }
      const front = frontAt(t);
      if (v <= front) return [top - v * tall, 0];
      const r = ROLL * MM;
      const s = (v - front) * tall; // はがれた所からの長さ
      const base = top - front * tall;
      const turn = Math.min(s / r, Math.PI * 0.92);
      const rest = Math.max(0, s - r * Math.PI * 0.92);
      return [base - Math.sin(turn) * r - Math.cos(turn) * rest, (1 - Math.cos(turn)) * r + Math.sin(turn) * rest];
    };
    const layers = [0, 1].map(() => { const canvas = sheet({ width: w, height: h }); return { canvas, pen: canvas.getContext('2d') }; }); // 杢の刷ってある所と、はがれた所
    /** 1段ずつ描く。奥（はがれていない所）から手前へ */
    const drawFilm = (t) => {
      const used = t >= PEEL; // はがしたフィルムには、もうインクが無い
      const fade = 1 - smooth((t - PEELED + 180) / 180);
      // 段の境目が透けて見えないように、別の絵に濃く描いてから、まとめて薄く重ねる
      for (const { pen } of layers) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, w, h); }
      const row = size[1] / ROWS;
      let [y0, z0] = shape(0, t);
      for (let i = 0; i < ROWS; i++) {
        const [y1, z1] = shape((i + 1) / ROWS, t);
        const [a, b, c, d] = [[left, y0, z0], [right, y0, z0], [left, y1, z1], [right, y1, z1]].map(([x, y, z]) => fx.project([x, y, face + side * (z + MM)]));
        const free = used && z1 > 0.2 * MM;
        // 上の辺と、左右の辺の平均から、段の傾きを決める
        const place = [(b[0] - a[0]) / size[0], (b[1] - a[1]) / size[0], (c[0] - a[0] + d[0] - b[0]) / 2 / row, (c[1] - a[1] + d[1] - b[1]) / 2 / row, a[0], a[1]];
        const { pen } = layers[free ? 1 : 0];
        pen.setTransform(...place);
        if (free) {
          const slope = Math.abs(z1 - z0) / (tall / ROWS); // 1 = 立っている。丸まりの照り返し
          pen.fillStyle = `rgb(255, 255, 255, ${mix(0.36, 0.9, smooth((slope - 0.55) / 0.45))})`;
          pen.fillRect(0, 0, size[0], row);
        } else pen.drawImage(print, 0, i * row, size[0], row, 0, 0, size[0], row * 1.25);
        [y0, z0] = [y1, z1];
      }
      layers.forEach(({ canvas }, i) => { ctx.globalAlpha = (i ? 0.85 : 0.82) * fade; ctx.drawImage(canvas, 0, 0); });
      ctx.globalAlpha = 1;
      // 端の線
      const rim = (x) => { for (let i = 0; i <= ROWS; i++) { const [y, z] = shape(i / ROWS, t); ctx.lineTo(...fx.project([x, y, face + side * (z + MM)])); } };
      ctx.strokeStyle = `rgba(110, 124, 134, ${0.6 * fade})`;
      ctx.lineWidth = Math.max(1, mm * 1.2);
      for (const x of [left, right]) { ctx.beginPath(); rim(x); ctx.stroke(); }
      for (const v of [0, 1]) { const [y, z] = shape(v, t); ctx.beginPath(); for (const x of [left, right]) ctx.lineTo(...fx.project([x, y, face + side * (z + MM)])); ctx.stroke(); }
    };
    const centre = fx.project([body.center.x, body.center.y, face]);
    const drawWrinkles = (k) => {
      ctx.lineCap = 'round';
      for (const p of wrinkles) {
        const alpha = 0.09 * (1 - smooth(k / p.gone));
        if (alpha <= 0) continue;
        for (const [shift, color] of [[0, `rgba(255, 255, 255, ${alpha})`], [mm * 3, `rgba(40, 30, 20, ${alpha * 0.5})`]]) {
          ctx.strokeStyle = color;
          for (const thick of [11, 7, 3]) { // 細い線を重ねて、縁をぼかす
            ctx.lineWidth = mm * thick;
            ctx.beginPath();
            for (let i = 0; i <= 6; i++) {
              const r = p.from + p.long * (i / 6 - 0.5);
              const a = p.a + p.bend * Math.sin(i / 6 * Math.PI);
              ctx.lineTo(centre[0] + Math.cos(a) * r * size[0] / 2 + shift, centre[1] + Math.sin(a) * r * size[1] / 2 + shift);
            }
            ctx.stroke();
          }
        }
      }
    };

    return {
      length: LENGTH,
      frame(t) {
        const press = clamp((t - PRESS) / (PRESSED - PRESS));
        const heat = smooth(press / 0.4) * (1 - smooth((t - PRESSED) / 350));
        fx.cover((pen) => {
          pen.fillStyle = '#000';
          if (t >= PEEL) { // はがれた所から下は、インクの残った木
            const [, y] = fx.project([body.center.x, top - frontAt(t) * tall, face]);
            pen.fillRect(0, y, w, h - y);
          }
          pen.globalAlpha = clamp((t - PEELED) / (LENGTH - PEELED));
          pen.fillRect(0, 0, w, h);
          pen.globalAlpha = 1;
        });
        if (t < PEELED) {
          drawFilm(t);
          if (t > LAND * 0.8 && t < PEEL) drawWrinkles(press);
          // 吸い付いて浮き出た胴の縁と、熱の色。まだはがれていないフィルムの上だけ
          const stuck = [[left, 0], [right, 0], [right, frontAt(t)], [left, frontAt(t)]].map(([x, v]) => fx.project([x, top - clamp(v) * tall, face]));
          ctx.save();
          trace(ctx, stuck);
          ctx.clip();
          ctx.globalAlpha = smooth(press * 1.4) * 0.85;
          ctx.drawImage(rim, 0, 0);
          ctx.globalAlpha = 0.36 * heat;
          ctx.fillStyle = '#ff6a1e';
          ctx.fillRect(0, 0, w, h);
          ctx.restore();
        }
        // 仕上げの照り返しが1本走る
        const shine = (t - PEELED) / (LENGTH - PEELED);
        if (shine > 0) {
          const x = mix(-0.3, 1.3, shine) * w;
          const g = ctx.createLinearGradient(x - w * 0.16, 0, x + w * 0.16, h * 0.12);
          for (const [k, a] of [[0, 0], [0.5, 0.4], [1, 0]]) g.addColorStop(k, `rgba(255, 255, 255, ${a})`);
          const pen = gleam.getContext('2d');
          pen.globalCompositeOperation = 'copy';
          pen.fillStyle = g;
          pen.fillRect(0, 0, w, h);
          pen.globalCompositeOperation = 'destination-in';
          pen.drawImage(before, 0, 0);
          ctx.drawImage(gleam, 0, 0);
        }
      },
      end() { sound.stop(); },
    };
  },
};
