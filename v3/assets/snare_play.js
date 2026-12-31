/* =====================================================================
 *  assets/snare_play.js — スネアの音を鳴らす所
 * =====================================================================
 *  部品 → 数字は snare_sound.js、数字 → 波形は snare_voice.js（Worker）。ここは再生だけを持つ。画面は呼ぶ側が作る。
 *  鳴らす道具（AudioContext）は、最初に打ったときに作る。音は set の後に裏で計算して使い回す。
 *    const player = createSnarePlayer({ voice });        // voice = snare_voice.js の URL
 *    player.set('carbonply', { shell: 'maple' });        // 省いた部品は標準
 *    player.hit({ at: 0.3, force: 0.7, how: 'head' });   // 押した操作の中で呼ぶ
 * ===================================================================== */
import { soundOf } from './snare_sound.js';
import { SNARE_AIR } from './snare_air.js';
import { studio } from './snare_room.js';

const RATE = 44100;
const HOWS = ['head', 'rim', 'rimshot'];
/*
 * 1打の計算は、パソコンで1秒あまりかかる。打つたびに待たせないように、打つ所と強さを段に分け、
 * 部品を決めたら裏で順に計算しておく。まだ無い打ち方は、計算できている中で一番近い音を鳴らす
 */
const SPOTS = [0.05, 0.35, 0.65, 0.9];
const FORCES = [0.35, 0.65, 1];
const HITS = [
  ...[[0.35, 0.65], [0.35, 1], [0.35, 0.35], [0.05, 0.65], [0.65, 0.65]].map(([at, force]) => ({ how: 'head', at, force })),
  { how: 'rimshot', at: 0.35, force: 1 }, { how: 'rim', at: 0.9, force: 0.65 },
  ...['head', 'rimshot', 'rim'].flatMap((how) => SPOTS.flatMap((at) => FORCES.map((force) => ({ how, at, force })))),
];
const near = (list, value) => list.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best));
const keyOf = ({ how, at, force }) => `${how}:${at}:${force}`;
/** 打つ速さ（snare_voice.js の strike と同じ）。段の音を、実際の強さの大きさに直す */
const speed = (force) => 0.7 + 6 * force;

/** onError = 音を作れない端末のとき */
export function createSnarePlayer({ voice, onError } = {}) {
  let spec = null, specKey = '', ac = null, out = null, worker = null, broken = false, last = 0, ringing = null;
  let busy = null; // 計算中の { id, key, specKey }
  let wanted = null; // 次に計算してほしい打ち方
  const done = new Map(); // 打ち方 → { hit, waves: [左, 右], buffer }
  const waiting = new Map(); // 打ち方 → できあがりを待つ resolve の並び

  const settle = (key, value) => { for (const resolve of waiting.get(key) ?? []) resolve(value); waiting.delete(key); };
  const fail = () => { broken = true; for (const key of [...waiting.keys()]) settle(key, null); onError?.(); };
  function start() {
    if (worker || broken || !spec) return;
    try { worker = new Worker(voice, { type: 'module' }); } catch { fail(); return; }
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (!busy || data.id !== busy.id) return;
      if (busy.specKey === specKey) { // 途中で部品を替えた分は捨てる
        const made = { hit: busy.hit, waves: data.waves, buffer: null };
        done.set(busy.key, made);
        settle(busy.key, made);
      }
      busy = null;
      next();
    };
    worker.postMessage({ air: SNARE_AIR, room: studio(RATE) });
    worker.postMessage({ spec });
  }
  /** 手が空いていたら、待たれている打ち方か、まだ無い打ち方を1つ頼む */
  function next() {
    if (busy || !worker || broken) return;
    const hit = wanted && !done.has(keyOf(wanted)) ? wanted : HITS.find((h) => !done.has(keyOf(h)));
    wanted = null;
    if (!hit) return;
    busy = { id: ++last, key: keyOf(hit), specKey, hit };
    worker.postMessage({ id: busy.id, rate: RATE, hit });
  }
  function open() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { fail(); return false; }
    if (!ac) {
      ac = new AC({ latencyHint: 'interactive' });
      out = ac.createDynamicsCompressor(); // 続けて打って重なっても割れないように
      out.threshold.value = -3; out.ratio.value = 12; out.attack.value = 0.001; out.release.value = 0.1;
      out.connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume();
    return true;
  }
  /** この打ち方の音。無ければ、同じ打ち方で近いもの。それも無ければ、できるまで待つ */
  function soundFor(hit) {
    const key = keyOf(hit);
    if (done.has(key)) return Promise.resolve(done.get(key));
    wanted = hit;
    start();
    next();
    const close = [...done.values()].filter((made) => made.hit.how === hit.how)
      .sort((a, b) => Math.abs(a.hit.at - hit.at) + Math.abs(a.hit.force - hit.force) - Math.abs(b.hit.at - hit.at) - Math.abs(b.hit.force - hit.force))[0];
    if (close || broken) return Promise.resolve(close ?? null);
    return new Promise((resolve) => waiting.set(key, [...(waiting.get(key) ?? []), resolve]));
  }

  /** 前の音を短く絞る。同じヘッドは続けて打つと、前の揺れがほぼ置き換わる */
  function hush(amount) {
    if (!ringing) return;
    ringing.gain.gain.setTargetAtTime(amount * ringing.level, ac.currentTime, 0.015);
    if (!amount) ringing.source.stop(ac.currentTime + 0.1);
  }
  return {
    /** 部品を決める。裏の計算はここから始まる */
    set(kind, parts) {
      const made = soundOf(kind, parts), key = JSON.stringify(made);
      if (key === specKey) return;
      spec = made; specKey = key; done.clear(); wanted = null;
      for (const wait of [...waiting.keys()]) settle(wait, null);
      if (worker) { worker.postMessage({ spec }); next(); } else { start(); next(); }
    },
    async hit({ at = 0.3, force = 0.7, how = 'head' } = {}) {
      if (!spec || !open()) return;
      const real = Math.min(1, Math.max(0, Number(force) || 0));
      const made = await soundFor({ how: HOWS.includes(how) ? how : 'head', at: near(SPOTS, Number(at) || 0), force: near(FORCES, real) });
      if (!made) return;
      if (!made.buffer) { made.buffer = ac.createBuffer(2, made.waves[0].length, RATE); made.waves.forEach((wave, side) => made.buffer.copyToChannel(wave, side)); }
      const source = ac.createBufferSource(), gain = ac.createGain(), level = speed(real) / speed(made.hit.force);
      source.buffer = made.buffer;
      gain.gain.value = level;
      source.connect(gain).connect(out);
      hush(0.35);
      source.start();
      ringing = { source, gain, level };
    },
    stop() { if (ac) { hush(0); ringing = null; } },
  };
}
