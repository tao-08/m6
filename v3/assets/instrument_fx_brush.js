/*
 * 組み立てモードの加工の動き: 杢を刷毛で描く（ペイントフレイム）。書き方は instrument_effects.js
 *
 * 染料を含ませた刷毛や布で、縞の向きに短く引いて杢に見せる。動画3本の静止画（縞を描いた胴とネック）を見て作った。刷毛の形・運び方・速さは推測
 */
import * as THREE from './toon/vendor/three.module.js';
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { box, clamp, dissolve, facing, group, mix, noises, pixels, punch, smooth, STEEL } from './instrument_fx_tools.js';

const START = 160; // 刷毛が来るまで
const DONE = 1650; // 描き終わり
const LENGTH = 1900;
const LANES = 11; // 上から下までに、左右へ引く回数
const WIDE = 52; // 刷毛の幅（mm）
const HAIRS = 26;

/** 毛先が原点、柄が +y */
function brush() {
  const wood = { color: '#b9854f', roughness: 0.5 };
  return group(
    ...Array.from({ length: 9 }, (_, i) => box([WIDE / 9 - 0.6, 30 + (i % 3) * 2, 9], { color: i % 2 ? '#3a2415' : '#4b2f1b', roughness: 0.9 }, [(i - 4) * WIDE / 9, 16, 0])),
    box([WIDE + 2, 24, 13], STEEL, [0, 42, 0]), box([WIDE - 4, 16, 14], wood, [0, 62, 0]), box([20, 90, 12], wood, [0, 112, 0]),
  );
}

export default {
  id: 'brush',
  faces: true,
  play(fx) {
    const { over: ctx, before, w, h, props } = fx;
    const body = fx.part('body');
    if (!body) return dissolve(fx);
    const side = facing(fx);
    // 塗る所 = 変える前と後で色の違う所のまわり。すき間を埋めるため、少しぼかして重ねる
    const solid = sheet({ width: w, height: h });
    const solidPen = solid.getContext('2d');
    const { mask, top: first, bottom: end } = fx.changed(); // 刷毛を足す前に比べる
    if (side < 0 && first === 0 && end === 1) return dissolve(fx); // 見えている側には杢が出ない
    for (let i = 0; i < 12; i++) solidPen.drawImage(mask, Math.cos(i * Math.PI / 6) * 3, Math.sin(i * Math.PI / 6) * 3, w, h);
    solidPen.globalCompositeOperation = 'destination-in';
    solidPen.drawImage(before, 0, 0);
    const shade = sheet({ width: w, height: h });
    const { min, max } = body.box;
    const face = side > 0 ? max.z : min.z;
    const mm = pixels(fx, [0, body.center.y, face]);
    const tool = group(brush());
    tool.rotation.set(side * 0.75, 0, 0);
    props.add(tool);

    // 1回ずつの引き。左右交互に、少し波打たせる
    const span = (DONE - START) / LANES;
    const strokes = Array.from({ length: LANES }, (_, i) => ({ from: START + span * i, y: mix(max.y, min.y, (i + 0.5) / LANES), way: i % 2 ? -1 : 1, wave: Math.random() * 6, tilt: (Math.random() - 0.5) * 12 * MM }));
    const lane = (max.y - min.y) / LANES;
    const spot = (s, k) => { // k = 0〜1。端から端まで
      const x = mix(min.x - 14 * MM, max.x + 14 * MM, s.way > 0 ? k : 1 - k);
      return [x, s.y + s.tilt * (k - 0.5) + Math.sin(s.wave + k * 7) * 4 * MM, face];
    };
    const PULL = 0.8; // 1回のうち、引いている間の割合。残りは持ち上げて次へ
    const painted = sheet({ width: w, height: h });
    const pen = painted.getContext('2d');
    pen.lineCap = 'round';
    const wet = sheet({ width: w, height: h }); // ぬれた筋。だんだん乾く
    const wetPen = wet.getContext('2d');
    wetPen.lineCap = 'round';
    const hairs = Array.from({ length: HAIRS }, (_, i) => ({ at: (i + 0.5) / HAIRS - 0.5, start: Math.random() * 0.05, stop: 1 - Math.random() * 0.05, thick: mix(0.9, 1.7, Math.random()), dark: Math.random() }));
    let last = 0;

    const sound = noises(fx.audio());
    for (const s of strokes) sound.hiss({ length: span * PULL / 1000, freq: mix(1500, 2100, Math.random()), q: 0.7, loud: 0.045, at: s.from / 1000 });

    /** from〜to の間に引いた分を足す */
    const drag = (from, to) => {
      for (const s of strokes) {
        const [a, b] = [from, to].map((t) => smooth((t - s.from) / (span * PULL)));
        if (b <= a) continue;
        const steps = Math.max(1, Math.ceil((b - a) * 24));
        for (const hair of hairs) {
          const [k0, k1] = [Math.max(a, hair.start), Math.min(b, hair.stop)];
          if (k1 <= k0) continue;
          for (const to of [pen, wetPen]) {
            to.lineWidth = lane / MM * mm * 1.25 / HAIRS * hair.thick;
            to.strokeStyle = to === pen ? '#000' : `rgba(58, 30, 12, ${mix(0.12, 0.5, hair.dark)})`;
            to.beginPath();
            for (let i = 0; i <= steps; i++) {
              const [x, y, z] = spot(s, mix(k0, k1, i / steps));
              to.lineTo(...fx.project([x, y + hair.at * lane * 1.25, z]));
            }
            to.stroke();
          }
        }
      }
    };

    const place = new THREE.Vector3();
    return {
      length: LENGTH,
      frame(t) {
        drag(last, t);
        const dry = clamp((t - last) / 420); // 筋は 0.4 秒ほどで落ち着く
        wetPen.globalCompositeOperation = 'destination-out';
        wetPen.fillStyle = `rgba(0, 0, 0, ${dry})`;
        wetPen.fillRect(0, 0, w, h);
        wetPen.globalCompositeOperation = 'source-over';
        last = t;

        fx.cover((to) => {
          to.drawImage(painted, 0, 0);
          to.globalAlpha = clamp((t - DONE) / (LENGTH - DONE));
          to.fillStyle = '#000';
          to.fillRect(0, 0, w, h);
          to.globalAlpha = 1;
        });
        // ぬれた筋は、杢の入る所にだけ重ねる
        const shown = shade.getContext('2d');
        shown.globalCompositeOperation = 'copy';
        shown.drawImage(wet, 0, 0);
        shown.globalCompositeOperation = 'destination-in';
        shown.drawImage(solid, 0, 0);
        ctx.drawImage(shade, 0, 0);

        /* 刷毛 */
        const i = clamp(Math.floor((t - START) / span), 0, LANES - 1);
        const s = strokes[i];
        const k = clamp((t - s.from) / span);
        const lift = smooth((k - PULL) / (1 - PULL));
        place.set(...spot(s, smooth(k / PULL)));
        if (i < LANES - 1) place.lerp(new THREE.Vector3(...spot(strokes[i + 1], 0)), lift);
        place.z += side * Math.sin(lift * Math.PI) * 26 * MM;
        const away = Math.max(1 - smooth(t / START), smooth((t - DONE) / 280));
        tool.visible = away < 1;
        tool.position.copy(place).add(new THREE.Vector3(away * 0.35, away * 0.25, side * (away * 0.2 + 2 * MM)));
        tool.rotation.z = s.way * mix(0.28, -0.28, lift) * (i < LANES - 1 ? 1 : 0.6);
        if (tool.visible) punch(fx, tool);
      },
      end() { sound.stop(); },
    };
  },
};
