/*
 * 弦張りの道具の音（ワインダー・プラグ・ニッパー）。録音は使わず、その場で合成する。
 * 長さと高さの目安は実際の作業の動画から測った値: 切る音は 2〜17kHz が平らで 30ms 以内に消え、少し後に握りの戻る小さな音。
 * 挿す音は 1.2〜3kHz が中心で 20ms で 1/5。巻く音は手本の動画では周りの雑音とほぼ同じ大きさで測れず、形は推測。
 */

/** 音を出してはいけないときは、何もしない同じ形を返す */
export function toolSounds(fx) {
  const context = fx.audio();
  if (!context) return { wind() {}, plug() {}, snip() {}, stop() {} };
  const out = context.createGain();
  const boost = context.createGain();
  boost.gain.value = 2.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
  out.connect(context.createDynamicsCompressor()).connect(boost).connect(context.destination); // 重なっても割れない
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  /** 帯を絞った雑音を鳴らす。at = 何秒後、rise で立ち上がり、decay の時定数で消える */
  const burst = (at, { type = 'bandpass', hz, to = hz, q = 1, loud, rise = 0.0005, hold = 0, decay }) => {
    const from = context.currentTime + at;
    const end = from + rise + hold + decay * 6;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(hz, from);
    filter.frequency.linearRampToValueAtTime(to, end);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, from);
    gain.gain.linearRampToValueAtTime(loud, from + rise);
    gain.gain.setTargetAtTime(0, from + rise + hold, decay);
    source.connect(filter).connect(gain).connect(out);
    source.start(from, Math.random() * 0.5);
    source.stop(end);
  };

  return {
    /** ワインダー: turns 回転を seconds 秒で。口がつまみに当たる軽い音（4分の1回転ごと）と、張られていく弦のきしみ */
    wind(seconds, turns) {
      const ticks = Math.round(turns * 4);
      for (let n = 0; n < ticks; n++) {
        const at = seconds * (n + Math.random() * 0.3) / ticks;
        burst(at, { hz: n % 4 ? 2300 : 1500, q: 3, loud: (n % 4 ? 0.12 : 0.22) * (0.8 + Math.random() * 0.4), decay: 0.004 });
      }
      burst(0, { hz: 900, q: 0.8, loud: 0.035, rise: 0.03, hold: seconds - 0.05, decay: 0.012 });
      burst(seconds * 0.3, { hz: 420, to: 1100, q: 14, loud: 0.12, rise: seconds * 0.4, hold: seconds * 0.25, decay: 0.012 });
    },
    /** シールドが刺さる: 本体の「カチッ」と、接点のばねが当たる小さな音、奥まで入った低い音 */
    plug() {
      burst(0, { hz: 1800, q: 1.2, loud: 0.36, rise: 0.004, decay: 0.012 });
      burst(0, { type: 'highpass', hz: 3500, loud: 0.036, rise: 0.004, decay: 0.007 });
      burst(0.002, { type: 'lowpass', hz: 160, q: 2, loud: 0.29, rise: 0.006, decay: 0.018 });
      burst(0.042, { hz: 2600, q: 2, loud: 0.1, rise: 0.002, decay: 0.006 });
    },
    /** ニッパーで切る: 鋭い「パチン」と、握りが戻る音 */
    snip() {
      burst(0, { type: 'highpass', hz: 4500, loud: 0.45, rise: 0.0025, decay: 0.004 });
      burst(0, { hz: 3200, q: 1.5, loud: 0.32, rise: 0.0025, decay: 0.008 });
      burst(0.07, { hz: 5200, q: 3, loud: 0.12, decay: 0.004 });
    },
    stop() {
      out.gain.setTargetAtTime(0, context.currentTime, 0.03);
      setTimeout(() => out.disconnect(), 300);
    },
  };
}
