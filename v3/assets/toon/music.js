// 試合中の曲。音源ファイルを使わず、会場ごとに最初に1回だけ計算して、あとは繰り返し流す
const RATE = 32000;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

// 和音の形。power は根音と5度だけ
const CHORDS = { power: [0, 7, 12], M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10] };
const chords = (text) => text.trim().split(/\s+/).map((c) => { const [note, shape = 'power'] = c.split(':'); return [+note, shape]; });
// 主旋律。1小節を8分音符8つで書く。. は休み、- は前の音を伸ばす
const melody = (text) => text.trim().split('|').map((bar) => bar.trim().split(/\s+/).map((n) => (n === '.' ? 0 : n === '-' ? 1 : +n)));

// どの曲も16小節。[前半, 後半] で書き、1小節は16分音符16個。
// kick・snare・hat は x が鳴る所(o は強く)。bass は数字が根音から上がる半音の数(8 は1オクターブ)で、- は伸ばす。
// back は伴奏の [始まり, 長さ, 大きさ]。level は曲どうしの音量をそろえる倍率
export const SONGS = {
  // 青空の下のパンク
  fes: {
    bpm: 156, level: 0.9, tone: 'square', sound: 'drive',
    chords: chords('40 47 49 45 40 47 45 47 45 47 44 49 45 47 40 40'),
    kick: ['x.......x.x.....', 'x.....x.x.......'], snare: ['....x.......x...', '....x.......x...'], hat: ['o.x.o.x.o.x.o.x.', 'o.x.o.x.o.x.o.x.'],
    bass: ['0.0.0.0.0.0.0.8.', '0.0.0.0.0.0.0.8.'],
    back: [[[0, 2.2, 0.4], [2, 1.6, 0.28], [4, 1.6, 0.28], [6, 1.6, 0.28], [8, 2.2, 0.4], [10, 1.6, 0.28], [12, 1.6, 0.28], [14, 1.6, 0.28]], [[0, 6, 0.4], [6, 2, 0.28], [8, 8, 0.4]]],
    lead: melody(`76 - 75 71 - 68 71 - | 75 - 71 66 - 71 - . | 73 - 76 80 - 76 73 - | 73 - 71 69 - 71 73 -
      | 76 - 75 71 - 68 71 - | 78 - 75 71 - 75 - . | 73 76 - 73 76 - 81 - | 80 - 78 - 75 - 71 -
      | 81 - - 80 76 - 73 - | 78 - - 75 71 - 75 - | 80 - - 75 71 - 68 - | 76 - 73 76 80 - - .
      | 81 - 80 81 - 85 - 81 | 83 - 80 78 - 75 78 - | 80 - - 76 - 71 76 - | 76 - - - . 71 73 75`),
  },
  // 暗いフロアで刻む、短調の速いロック
  house: {
    bpm: 176, level: 0.74, tone: 'square', sound: 'drive',
    chords: chords('40 40 43 45 40 40 48 47 48 50 40 43 48 50 47 47'),
    kick: ['x..x..x.x..x..x.', 'x.x...x.x.x...x.'], snare: ['....o.......o...', '....o.......o...'], hat: ['x.x.x.x.x.x.x.x.', 'o...o...o...o...'],
    bass: ['0.00..0.0.00..0.', '0.0.0.0.0.0.0.8.'],
    back: [[[0, 1.4, 0.42], [2, 0.8, 0.26], [3, 0.8, 0.26], [6, 1.4, 0.38], [8, 1.4, 0.42], [10, 0.8, 0.26], [11, 0.8, 0.26], [14, 1.4, 0.38]], [[0, 6, 0.42], [6, 2, 0.3], [8, 5, 0.42], [14, 2, 0.32]]],
    lead: melody(`64 - 67 64 - 62 64 - | . 64 67 69 - 67 64 - | 62 - 67 - 71 - 67 - | 69 - 72 71 - 69 67 -
      | 64 - 67 64 - 62 64 - | . 71 - 69 67 - 64 - | 72 - 71 72 - 76 - 72 | 71 - 75 - 78 - 75 -
      | 76 - - 74 72 - 67 - | 74 - - 72 69 - 66 - | 71 - 74 76 - 79 - 76 | 74 - - 71 - 67 71 -
      | 76 - - 74 72 - 76 - | 78 - - 76 74 - 69 - | 75 - 71 - 78 - 75 - | 83 - - - . 78 75 71`),
  },
  // 夜の録音ブースの、跳ねるファンク
  studio: {
    bpm: 108, level: 1.15, tone: 'bell', sound: 'keys', swing: 0.18,
    chords: chords('41:M7 40:7 45:m7 48:7 41:M7 40:7 45:m7 45:m7 50:m7 43:7 48:M7 45:7 50:m7 43:7 40:7 40:7'),
    kick: ['x..x......x.....', 'x.....x..x......'], snare: ['....x..x.x..x...', '....x.......x..x'], hat: ['x.xxx.x.x.xxx.x.', 'xxx.x.x.xxx.x.x.'],
    bass: ['0--.0.8.-.7.0.8.', '0-.0..7.8-.7..0.'],
    back: [[[0, 5, 0.5], [6, 2, 0.34], [11, 4, 0.42]], [[2, 3, 0.42], [7, 2, 0.34], [10, 5, 0.46]]],
    lead: melody(`. . 76 - 72 - 69 - | 71 - - 68 - - . . | . 72 74 76 - 74 72 - | 70 - 67 - - . . .
      | . . 76 - 77 - 79 - | 80 - - 76 - - 74 - | 72 - 69 - - - . . | . . 67 69 72 - 74 -
      | 77 - - 74 - 72 74 - | 71 - - 67 - - . . | 76 - - 74 71 - 67 - | 73 - - 69 - - . .
      | 77 - 76 74 - 72 69 - | 74 - 71 - 67 - 65 - | 68 - 71 - 74 - 76 - | 80 - - - . . . .`),
  },
  // 学園祭の広場の、明るいスカ
  campus: {
    bpm: 144, level: 1.12, tone: 'whistle', sound: 'organ',
    chords: chords('48:M 45:m 41:M 43:M 48:M 45:m 50:m 43:M 41:M 43:M 40:m 45:m 41:M 43:M 48:M 48:M'),
    kick: ['x.......x.......', 'x...x...x...x...'], snare: ['....x.......x...', '....x.......x.x.'], hat: ['..o...o...o...o.', 'x.o.x.o.x.o.x.o.'],
    bass: ['0-..4-..7-..4-..', '0-..7-..8-..7-..'],
    back: [[[2, 1.6, 0.4], [6, 1.6, 0.4], [10, 1.6, 0.4], [14, 1.6, 0.4]], [[2, 1.6, 0.42], [3.9, 0.8, 0.2], [6, 1.6, 0.42], [10, 1.6, 0.42], [11.9, 0.8, 0.2], [14, 1.6, 0.42]]],
    lead: melody(`79 - 76 79 - 84 - 79 | 76 - 72 - 69 - - . | 77 - 76 77 - 81 - 77 | 79 - - 74 - - . .
      | 79 - 76 79 - 84 - 86 | 84 - 81 - 76 - - . | 77 - 74 77 - 81 - 77 | 79 - 83 - 86 - . .
      | 84 - - 81 77 - 81 - | 83 - - 79 74 - 79 - | 83 - 79 76 - 79 - 76 | 81 - - 76 72 - - .
      | 84 - 81 84 - 86 - 84 | 83 - 79 83 - 86 - 83 | 84 - - 79 - 76 79 - | 84 - - - . . . .`),
  },
};

// 波形を1つずつ足していく。画面が止まらないよう、少しずつ手を休める
export async function render(id, rest = () => new Promise((done) => setTimeout(done))) {
  const song = SONGS[id], step = 60 / song.bpm / 4, bars = song.chords.length, size = Math.round(bars * 16 * step * RATE);
  const out = new Float32Array(size), gtr = new Float32Array(size), bass = new Float32Array(size);
  // 終わりの余韻は頭に重ねて、つなぎ目を消す
  const voice = (to, t, len, vol, wave) => {
    const from = Math.round(t * RATE), n = Math.round(len * RATE), fall = 0.001 ** (1 / n);
    for (let i = 0, v = vol; i < n; i++, v *= fall) to[(from + i) % size] += wave(i / RATE, i) * v * Math.min(1, i / 60);
  };
  let busy = performance.now();
  const breathe = async () => { if (performance.now() - busy > 4) { await rest(); busy = performance.now(); } };
  const sin = (x) => Math.sin(2 * Math.PI * x);
  const saw = (f) => (t) => { const p = t * f; return 2 * (p - Math.floor(p)) - 1; };
  const TONES = {
    square: (f) => (t) => { const p = t * f - Math.floor(t * f); return 4 * Math.abs(p - 0.5) - 1 + (p < 0.5 ? 0.3 : -0.3); },
    bell: (f) => (t) => sin(t * f + 0.22 * Math.exp(-t * 5) * sin(t * f * 4)) + 0.25 * sin(t * f * 2),
    whistle: (f) => (t) => sin(t * f + 0.004 * f / 80 * sin(t * 5.5)) + 0.18 * sin(t * f * 2) + 0.1 * sin(t * f * 3),
    keys: (f) => (t) => sin(t * f + 0.3 * Math.exp(-t * 6) * sin(t * f)) + 0.12 * Math.exp(-t * 9) * sin(t * f * 7),
    organ: (f) => (t) => 0.7 * sin(t * f) + 0.5 * sin(t * f * 2) + 0.3 * sin(t * f * 3) + 0.2 * sin(t * f * 4),
  };
  const slide = (f0, f1, len) => (t) => Math.sin(2 * Math.PI * f0 * len / Math.log(f1 / f0) * ((f1 / f0) ** (t / len) - 1));
  // 雑音。sharp が1に近いほど低い音も残る
  const hiss = (sharp) => { let last = 0, y = 0; return () => { const x = Math.random() * 2 - 1; y = sharp * x + (1 - sharp) * (x - last); last = x; return y; }; };

  for (let bar = 0; bar < bars; bar++) {
    const [root, shape] = song.chords[bar], fill = bar % 8 === 7, half = bar < bars / 2 ? 0 : 1;
    // 裏の16分音符を少し遅らせると跳ねる
    const at = (k) => (bar * 16 + k + (k % 2 === 1 ? song.swing || 0 : 0)) * step;
    const held = (row, k) => { let n = 1; while (row[k + n] === '-') n++; return n; };
    for (let k = 0; k < 16; k++) {
      await breathe();
      const t = at(k), drum = song.snare[half][k];
      if (song.kick[half][k] === 'x') voice(out, t, 0.22, 0.7, slide(150, 45, 0.22));
      // 8小節ごとの終わりは、小太鼓を連打して次へつなぐ
      if (drum !== '.' || (fill && k > 8 && k % 2 === 0)) {
        const v = drum === 'x' && song.swing && k % 4 ? 0.3 : drum === 'o' ? 1.15 : 1; // 跳ねる曲の合間の小太鼓は弱く
        voice(out, t, 0.18, 0.32 * v, hiss(0.7)); voice(out, t, 0.1, 0.35 * v, slide(230, 150, 0.1));
      } else if (fill && k > 12) voice(out, t, 0.12, 0.26, hiss(0.7));
      const hat = song.hat[half][k];
      if (hat !== '.') voice(out, t, hat === 'o' ? 0.08 : 0.05, half ? 0.09 : 0.06, hiss(0));
      if (k === 0 && bar % 8 === 0) voice(out, t, 1.3, 0.14, hiss(0.1));
      const low = song.bass[half][k];
      if (low >= '0' && low <= '9') {
        const up = low === '8' ? 12 : low === '4' && shape[0] === 'm' ? 3 : +low;
        voice(bass, t, step * (held(song.bass[half], k) + 1.2), 0.42, saw(hz(root - (root > 45 ? 12 : 0) + up)));
      }
    }
    for (const [k, len, vol] of song.back[half]) {
      await breathe();
      if (song.sound === 'drive') CHORDS[shape].forEach((n, i) => voice(gtr, at(k), step * len * 1.3, vol, saw(hz(root + n) * [0.997, 1.003, 1][i])));
      // 和音は旋律の下に収まる高さ(55〜66)へそろえる
      else for (const n of CHORDS[shape]) voice(out, at(k), step * len * 1.5, vol * 0.22, TONES[song.sound](hz(55 + (root + n - 55 + 120) % 12)));
    }
    for (const [k, note] of song.lead[bar].entries()) {
      if (note < 2) continue;
      await breathe();
      let hold = 1;
      while (song.lead[bar][k + hold] === 1) hold++;
      voice(out, at(k * 2), step * 2 * hold + 0.15, 0.15, TONES[song.tone](hz(note)));
    }
  }
  // ギターは歪ませて高い所を削り、ベースはこもらせる。最後に大きすぎる所をなだらかに抑える
  let g1 = 0, g2 = 0, b1 = 0;
  for (let i = 0; i < size; i++) {
    g1 += 0.36 * (Math.tanh(gtr[i] * 4) - g1); g2 += 0.36 * (g1 - g2); b1 += 0.16 * (bass[i] - b1);
    out[i] = Math.tanh((out[i] + g2 * 0.17 + b1) * song.level);
  }
  return out;
}

// out につないで流す。同じ曲は止めた所から続ける
export function createMusic(audio, out) {
  const songs = new Map(); // 会場 -> 計算した曲
  let id = null, source = null, from = 0, at = 0, wanted = false;
  const halt = () => {
    if (!source) return;
    at = (audio.currentTime - from) % source.buffer.duration;
    source.stop(); source = null;
  };
  const go = () => {
    const buffer = songs.get(id);
    if (!buffer || source || !wanted) return;
    source = audio.createBufferSource();
    source.buffer = buffer; source.loop = true;
    source.connect(out);
    source.start(0, at);
    from = audio.currentTime - at;
  };
  async function load(next) {
    songs.set(next, null); // 計算中
    try {
      const data = await render(next), buffer = audio.createBuffer(1, data.length, RATE);
      buffer.getChannelData(0).set(data);
      songs.set(next, buffer);
      go();
    } catch { /* 曲が作れなくても試合はできる */ }
  }
  return {
    set(stage, on, rewind = false) {
      if (stage !== id) { halt(); id = stage; at = 0; if (!songs.has(id)) load(id); }
      if (rewind) at = 0;
      wanted = on;
      if (on) go(); else halt();
    },
    get playing() { return source ? id : null; },
  };
}
