/* 組み立てモードの動き: ピックガード（と裏蓋）のネジ打ち。ピックアップのネジ（instrument_fx_pscrews.js）も同じ動き。書き方は instrument_effects.js */
import { camera, sounds } from './instrument_fx_bench.js';
import { isHead, nearby, screwing, take } from './instrument_fx_drive.js';

/** name の部品のネジを落として締める動き。small = ネジの周りを写す広さの下限（m） */
export const screwEffect = (id, name, [wide, high] = [0.3, 0.4]) => ({
  id,
  holds: [name],
  play(fx) {
    const part = take(fx, name);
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
      const run = screwing(fx, part, list, { from, noise, fine: name === 'pscrew' });
      const [xs, ys] = ['x', 'y'].map((k) => list.map((h) => h.center[k]));
      const view = {
        y: (Math.min(...ys) + Math.max(...ys)) / 2 + 0.02, dx: (Math.min(...xs) + Math.max(...xs)) / 2,
        w: Math.max(wide, (Math.max(...xs) - Math.min(...xs)) * 1.35), h: Math.max(high, (Math.max(...ys) - Math.min(...ys)) * 1.45),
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
  },});

export default screwEffect('screws', 'screw');
