/* 組み立てモードの加工の動き: 単色の吹き付け。書き方は instrument_effects.js（ほかの動きの手本） */
import { sheet } from './instrument_effects.js';

const PAINT = 1500; // 塗り終わるまで
const FADE = 320; // 吹き付けずに入れ替えるとき

export default {
  id: 'spray',
  play(fx) {
    const { over: ctx, before, w, h, color } = fx;
    if (!color) { // 木材や部品の色は、重ねた絵を薄くして入れ替える
      return {
        length: FADE,
        frame(t, k) {
          ctx.globalCompositeOperation = 'copy';
          ctx.globalAlpha = 1 - k;
          ctx.drawImage(before, 0, 0);
        },
      };
    }
    const clear = color.replace('rgb(', 'rgba(').replace(')', ',0)'); // ただの transparent は黒くにごる
    // 色が変わる所だけに付ける（胴を塗るときに、ネックへ色が移らない）
    const wet = sheet({ width: w, height: h });
    const wetCtx = wet.getContext('2d');
    const { mask, top, bottom } = fx.changed();
    const dots = Array.from({ length: 90 }, () => [Math.random() ** 0.5, Math.random() * Math.PI * 2, 0.5 + Math.random()]);
    const wide = h * 0.13;
    return {
      length: PAINT,
      frame(t, k) {
        const y = top * h - wide + ((bottom - top) * h + wide * 2) * k;
        const x = w / 2 + Math.sin(k * Math.PI * 9) * w * 0.3; // 左右に振りながら下りる
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(before, 0, 0);
        const band = (to, stops) => {
          const g = to.createLinearGradient(0, y - wide, 0, y + wide);
          for (const [at, fill] of stops) g.addColorStop(at, fill);
          to.fillStyle = g;
          to.fillRect(0, 0, w, h);
        };
        wetCtx.globalCompositeOperation = 'copy'; // 塗りたてのぬれた色
        band(wetCtx, [[0, color], [0.55, color], [1, clear]]);
        wetCtx.globalCompositeOperation = 'destination-in';
        wetCtx.drawImage(mask, 0, 0, w, h);
        ctx.globalCompositeOperation = 'source-atop';
        ctx.drawImage(wet, 0, 0);
        ctx.globalCompositeOperation = 'destination-out';
        band(ctx, [[0, '#000'], [0.5, 'transparent']]);
        ctx.globalCompositeOperation = 'source-over';
        const mist = ctx.createRadialGradient(x, y, 0, x, y, wide * 1.1);
        mist.addColorStop(0, color);
        mist.addColorStop(1, clear);
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = mist;
        ctx.fillRect(x - wide * 1.2, y - wide * 1.2, wide * 2.4, wide * 2.4);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5;
        for (const [r, a, size] of dots) {
          ctx.beginPath();
          ctx.arc(x + Math.cos(a + t / 90) * r * wide * 1.3, y + Math.sin(a + t / 90) * r * wide * 1.1, size * h / 420, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      },
    };
  },
};
