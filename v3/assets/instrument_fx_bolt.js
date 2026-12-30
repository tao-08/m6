/*
 * 組み立てモードの動き: ネックをボルトで留める。裏の板（ジョイントプレート）を当ててから、ネジをドライバーで締める。書き方は instrument_effects.js
 */
import { MM } from './guitar_rules.js';
import { camera, during, smooth, sounds } from './instrument_fx_bench.js';
import { isHead, nearby, screwing, take } from './instrument_fx_drive.js';

export default {
  id: 'bolt',
  holds: ['bolt'],
  play(fx) {
    const part = take(fx, 'bolt');
    if (!part) return null;
    const heads = nearby(part.list.filter(isHead(14)), 4);
    const rest = part.list.filter((one) => !isHead(14)(one));
    const noise = sounds(fx);
    const plate = rest.length ? part.make(rest) : null;
    const run = heads.length ? screwing(fx, part, heads, { from: plate ? 900 : 500, noise }) : null;
    const all = part.list.map((one) => one.center);
    const [x, y] = ['x', 'y'].map((k) => (Math.min(...all.map((c) => c[k])) + Math.max(...all.map((c) => c[k]))) / 2);
    const near = { y, dx: x, w: 0.2, h: 0.27, yaw: Math.PI + 0.6, pitch: 0.38 };
    const length = (run?.length ?? 900) + 300;
    const shot = camera(fx, [[0, near], [length, near]]);
    let put = false;
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        if (plate) {
          const k = smooth(during(t, 100, 550));
          plate.position.set(0, (1 - k) * 90 * MM, -(1 - k) * 60 * MM);
          if (k >= 1 && !put) { put = true; noise.tap(2200, 260, 0.2); }
        }
        run?.frame(t);
      },
      end() { noise.stop(); part.release(); },
    };
  },
};
