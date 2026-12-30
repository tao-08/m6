/* =====================================================================
 *  assets/train_sound.js — 電車の運転ゲームの音（train.php）
 * =====================================================================
 *  音はすべて Web Audio の合成と、端末の読み上げ（車内放送）。素材のファイルは使わない。
 *  実在の車内放送・発車メロディ・車両の音階はまねない。
 *  前半（いつ何を鳴らすか）は画面に触らない関数。node の tests/train_sound.test.js から確かめる。
 *  ノードは最初の「出発」で一度だけ作り、あとは音量と高さを変えて使い回す。
 * ===================================================================== */
const TrainCue = (() => {
  'use strict';
  const RAIL = 25;   // レールの継ぎ目の間隔（m）
  const NEXT = 120;  // 駅を出てから、次の駅を告げるまで（m）
  const SOON = 500;  // まもなく、を告げる手前の距離（m）
  // 線路の上にかかる橋など。眺め（train_view3d.js・_east.js・_tokyo.js・_nakano.js の COVERS）と同じ位置
  const COVERS = [[2292, 2508], [3434, 3458], [3494, 3506], [3546, 3568], [4376, 4404], [5584, 5684], [7557, 7584], [9399, 9417], [-2905, -2812], [-836, -786]];

  const covered = (line, pos) => [line.tunnel, ...COVERS].some((c) => c && pos >= c[0] && pos <= c[1]);

  /** このコマで鳴らすものの名前を返す。memo は前のコマの状態 */
  function cues(memo, s) {
    const out = [];
    const id = s.line.to;
    if (memo.id !== id) Object.assign(memo, { id, joint: Math.floor(s.pos / RAIL), notch: s.notch, closed: false, next: false, soon: false });
    if (!memo.closed && s.door > 0 && s.door <= 5) { memo.closed = true; out.push('doorClose'); }
    const joint = Math.floor(s.pos / RAIL);
    if (joint !== memo.joint) { memo.joint = joint; out.push('joint'); }
    if (s.notch < memo.notch && s.notch < 0 && s.v > 0.5) out.push('brake');
    memo.notch = s.notch;
    const left = s.line.stop - s.pos;
    if (!memo.next && s.pos - s.line.start >= NEXT && left > SOON) { memo.next = true; out.push('next'); }
    if (!memo.soon && left <= SOON && left > 0 && s.v > 0) { memo.soon = true; out.push('soon'); }
    return out;
  }

  return { cues, covered, COVERS, SOON };
})();

/** button は消音のボタン（アイコンは volume_up / volume_off） */
function trainSound(button) {
  'use strict';
  const LEVEL = 0.45;
  const AC = window.AudioContext || window.webkitAudioContext;
  const talk = window.speechSynthesis;
  let ac = null;
  let n = null;       // 使い回すノード
  let memo = {};
  let active = false; // 出発してから、結果を閉じるまで
  let braked = 0;
  let muted = false;
  try { muted = localStorage.getItem('train-mute') === '1'; } catch { /* 保存できない端末では毎回音あり */ }

  const gain = (value, to) => { const g = ac.createGain(); g.gain.value = value; if (to) g.connect(to); return g; };
  const filter = (type, freq, to, q = 0.7) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(to); return f; };
  const osc = (type, freq, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(to); o.start(); return o; };
  const glide = (param, value, tc = 0.08) => param.setTargetAtTime(value, ac.currentTime, tc);

  function build() {
    const master = gain(muted ? 0 : LEVEL, ac.destination);
    // 響き（トンネル・橋の下）。send を開けたときだけ鳴る
    const send = gain(0);
    const delay = ac.createDelay(0.5);
    delay.delayTime.value = 0.09;
    const back = gain(0.4, delay);
    delay.connect(filter('lowpass', 1400, back));
    delay.connect(master);
    send.connect(delay);
    const bus = gain(1, master);
    bus.connect(send);

    const buffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0, last = 0; i < data.length; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.02; data[i] = Math.random() * 0.25 + last * 2.5 - 0.125; }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    noise.start();

    const roll = gain(0, bus);
    const rollTone = filter('lowpass', 200, roll);
    const motor = gain(0, bus);
    const motorTone = filter('lowpass', 900, motor);
    const motors = [osc('sawtooth', 110, gain(0.5, motorTone)), osc('triangle', 221, motorTone)];
    const thump = gain(0, bus);
    const air = gain(0, bus);
    const horn = gain(0, bus);
    const hornTone = filter('lowpass', 1500, horn);
    osc('sawtooth', 311, hornTone);
    osc('sawtooth', 392, hornTone);
    const bell = gain(0, bus);
    const bellTone = osc('sine', 600, bell);
    noise.connect(rollTone);
    noise.connect(filter('lowpass', 320, thump, 2));
    noise.connect(filter('highpass', 2200, air));
    n = { master, send, roll, rollTone, motor, motors, thump, air, horn, bell, bellTone };
  }

  /** 30ms で立ち上げて、hold 秒保ってから消える */
  function blip(node, peak, at = 0, hold = 0, fade = 0.03) {
    const t = ac.currentTime + at;
    const g = node.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(peak, t + 0.03);
    g.setValueAtTime(peak, t + 0.03 + hold);
    g.setTargetAtTime(0, t + 0.03 + hold, fade);
  }
  const chime = (notes, at) => notes.forEach((f, i) => {
    n.bellTone.frequency.setValueAtTime(f, ac.currentTime + at + i * 0.28);
    blip(n.bell, 0.22, at + i * 0.28, 0.08, 0.06);
  });
  const hush = (nodes) => nodes.forEach((node) => { node.gain.cancelScheduledValues(ac.currentTime); glide(node.gain, 0); });

  function say(text) {
    const voice = talk?.getVoices().find((v) => /^ja/i.test(v.lang));
    if (muted || !voice) return; // 日本語の声がない端末では黙る
    const u = new SpeechSynthesisUtterance(text);
    Object.assign(u, { voice, lang: voice.lang, volume: 0.6 });
    talk.speak(u);
  }

  const sounds = {
    joint(s) {
      const v = Math.max(s.v, 1);
      const peak = Math.min(0.9, 0.25 + v / 35);
      if (s.v > 1) { blip(n.thump, peak); blip(n.thump, peak * 0.8, Math.max(0.1, Math.min(0.35, 2.1 / v))); }
    },
    brake() { if (ac.currentTime - braked > 0.4) { braked = ac.currentTime; blip(n.air, 0.12, 0, 0.08, 0.12); } },
    horn() { blip(n.horn, 0.3, 0, 0.6, 0.08); },
    doorOpen() { blip(n.air, 0.1, 0.5, 0.15, 0.1); chime([523, 698], 0.8); },
    doorClose() { chime([698, 587, 440], 0); blip(n.air, 0.1, 1.1, 0.15, 0.1); blip(n.thump, 0.5, 1.7); },
    next(s) { say(`次は、${s.line.to}`); },
    soon(s) { say(`まもなく、${s.line.to}`); },
  };

  /** 走っている間の音を消す */
  const quiet = () => hush([n.roll, n.motor, n.send]);

  function mute(on) {
    muted = on;
    try { localStorage.setItem('train-mute', on ? '1' : '0'); } catch { /* 上と同じ */ }
    if (n) glide(n.master.gain, on ? 0 : LEVEL);
    if (on) talk?.cancel();
    show();
  }
  function show() {
    if (!button) return;
    button.setAttribute('aria-pressed', muted);
    button.querySelector('.icon').textContent = muted ? 'volume_off' : 'volume_up';
  }
  button?.addEventListener('click', () => mute(!muted));
  show();

  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) { talk?.cancel(); ac.suspend(); } else if (active) ac.resume();
  });

  return {
    /** 「出発」などを押したときに呼ぶ（ブラウザは、操作の前は音を出せない） */
    start() {
      active = true;
      if (!AC) return;
      if (!ac) {
        ac = new AC();
        build();
        talk?.getVoices(); // 声の一覧を読み込んでおく
        talk?.speak(new SpeechSynthesisUtterance('')); // iOS は、操作の中で一度呼んでおかないと後で読めない
      }
      if (ac.state !== 'running' && !document.hidden) ac.resume();
    },
    /** 毎コマ呼ぶ */
    frame(s, line) {
      if (!ac) return;
      const kmh = s.v * 3.6;
      const echo = TrainCue.covered(line, s.pos);
      glide(n.roll.gain, Math.min(1, kmh / 80) * (echo ? 0.7 : 0.5));
      glide(n.rollTone.frequency, 120 + kmh * 6);
      glide(n.motor.gain, s.notch > 0 && s.door === 0 ? 0.015 + s.notch * 0.012 : 0);
      n.motors.forEach((o, i) => glide(o.frequency, (110 + kmh * 7) * (i ? 2.01 : 1)));
      glide(n.send.gain, echo ? 0.7 : 0);
      TrainCue.cues(memo, s).forEach((name) => sounds[name](s));
    },
    /** horn = 警笛、arrive = 駅に止まった、halt = 途中で打ち切り */
    event(name) {
      if (!ac) return;
      if (name === 'horn') { sounds.horn(); return; }
      quiet();
      if (name === 'arrive') sounds.doorOpen();
    },
    mute,
    stop() {
      active = false;
      memo = {};
      talk?.cancel();
      if (ac) hush([n.roll, n.motor, n.send, n.thump, n.air, n.horn, n.bell]);
    },
  };
}

if (typeof module !== 'undefined') module.exports = TrainCue;
