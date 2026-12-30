/* 組み立てモードの動き: ピックガード（と裏蓋）のネジ打ち。書き方は instrument_effects.js */
import { camera, sounds } from './instrument_fx_bench.js';
import { isHead, nearby, screwing, take } from './instrument_fx_drive.js';

export default {
  id: 'screws',
  holds: ['screw'],
  play(fx) {
    const part = take(fx, 'screw');
    if (!part) return null;
    const heads = nearby(part.list.filter(isHead(14)), 4);
    if (!heads.length) return null;
    const rest = part.list.filter((one) => !isHead(14)(one));
    if (rest.length) part.make(rest); // 座金などは、初めから置いておく
    const noise = sounds(fx);
    // 表のネジを締めてから、裏へ回って裏蓋のネジ
    const sides = [heads.filter((h) => h.center.z >= 0), heads.filter((h) => h.center.z < 0)].filter((list) => list.length);
    const stops = [];
    const runs = [];
    let from = 250;
    for (const list of sides) {
      const run = screwing(fx, part, list, { from, noise });
      const [xs, ys] = ['x', 'y'].map((k) => list.map((h) => h.center[k]));
      const view = {
        y: (Math.min(...ys) + Math.max(...ys)) / 2 + 0.02, dx: (Math.min(...xs) + Math.max(...xs)) / 2,
        w: Math.max(0.3, (Math.max(...xs) - Math.min(...xs)) * 1.35), h: Math.max(0.4, (Math.max(...ys) - Math.min(...ys)) * 1.45),
        yaw: list[0].center.z < 0 ? Math.PI + 0.55 : 0.55, pitch: 0.4,
      };
      stops.push([from, view], [run.length - 150, view]);
      runs.push(run);
      from = run.length + 450;
    }
    const length = runs.at(-1).length + 250;
    const shot = camera(fx, [...stops, [length, stops.at(-1)[1]]]);
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        // 次の面のネジは、前の面が終わるまで出さない（frame が時刻で決める）
        for (const run of runs) run.frame(t);
      },
      end() { noise.stop(); part.release(); },
    };
  },
};
