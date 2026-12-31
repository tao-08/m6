/* =====================================================================
 *  assets/snare_room.js — 吸音したスタジオの、壁・床・天井からの反射
 * =====================================================================
 *  箱形の部屋の壁を鏡とみて、鏡に映ったスネアから届く音を足す（鏡像法）。録音した響きは使わない。
 *  直接届く音は含まない。snare_voice.js が、計算した1打の音に畳み込んで足す。
 *    const [left, right] = studio(44100); // それぞれ { up, down }
 * ===================================================================== */
const { exp, sqrt, hypot, ceil, PI } = Math;
const C = 343;
/** 部屋の広さと、スネア・聞く所の場所（m）。小さなドラムブースを想定して選んだ値 */
const ROOM = [5.0, 4.0, 2.7], DRUM = [2.1, 1.7, 0.75], EARS = 0.17;
/**
 * 音を吸う割合 [低い音 125・250Hz, 中 500・1000Hz, 高い音 2000・4000Hz] の平均。公開されている表の値
 *  床 = クッションを敷いたカーペット（Sengpiel の表）
 *  壁と天井 = 8割を厚み100mm のグラスウール（Owens Corning 703。1 を超える値は 0.97 とした）、残りは石こうボード（HyperPhysics）。8割は選んだ値
 */
const FLOOR = [0.16, 0.63, 0.72], WALL = [0, 1, 2].map((b) => 0.8 * [0.9, 0.97, 0.97][b] + 0.2 * [0.2, 0.045, 0.085][b]);
const CUTS = [350, 1400]; // 低・中・高の境目（Hz）

/** 左右の耳に届く反射 [{ up, down }, { up, down }]。up = スネアから上へ出た音の分、down = 下へ出た音の分。スネアから 1m 先の音の大きさを 1 とし、直接の音が届いた時を 0 秒とする */
export function studio(rate, seconds = 0.25) {
  const size = ceil(seconds * rate), far = 1 + seconds * C;
  const mic = [DRUM[0] + 0.25, DRUM[1], DRUM[2] + 0.33], near = 0.35; // snare_voice.js のマイク（軸から 0.25m、打面から 0.25m 上）と、直接の音が届くまでの長さ
  const keep = [FLOOR, WALL].map((list) => list.map((a) => sqrt(1 - a)));
  return [-1, 1].map((ear) => {
    const at = [mic[0], mic[1] + ear * EARS / 2, mic[2]], taps = [0, 1].map(() => [0, 1, 2].map(() => new Float64Array(size)));
    const reach = ROOM.map((length) => ceil(far / (2 * length)));
    for (let x = -reach[0]; x <= reach[0]; x++) for (let y = -reach[1]; y <= reach[1]; y++) for (let z = -reach[2]; z <= reach[2]; z++) for (let flip = 0; flip < 8; flip++) {
      const [a, b, c] = [flip & 1, flip >> 1 & 1, flip >> 2];
      const walls = Math.abs(x - a) + Math.abs(x) + Math.abs(y - b) + Math.abs(y), low = Math.abs(z - c), high = Math.abs(z);
      if (!walls && !low && !high) continue; // 直接の音
      const rise = at[2] - ((c ? -1 : 1) * DRUM[2] + 2 * z * ROOM[2]), bands = taps[rise * (c ? -1 : 1) < 0 ? 1 : 0]; // 床で折り返した音は、下へ出た音
      const way = hypot((a ? -1 : 1) * DRUM[0] + 2 * x * ROOM[0] - at[0], (b ? -1 : 1) * DRUM[1] + 2 * y * ROOM[1] - at[1], rise);
      const spot = (way - near) / C * rate, i = Math.floor(spot), part = spot - i;
      if (i + 1 >= size) continue;
      for (let k = 0; k < 3; k++) {
        const loud = keep[1][k] ** (walls + high) * keep[0][k] ** low / way;
        bands[k][i] += loud * (1 - part); bands[k][i + 1] += loud * part;
      }
    }
    const [up, down] = taps.map((bands) => join(bands, rate));
    return { up, down };
  });
}
/** 低・中・高の割合で反射した音を、境目でつないで1つにする */
function join(bands, rate) {
  const slow = CUTS.map((f) => exp(-2 * PI * f / rate)), held = [0, 0, 0, 0];
  return Float32Array.from(bands[0], (low, i) => {
    const mid = bands[1][i], high = bands[2][i];
    held[0] += (1 - slow[0]) * (low - held[0]);
    held[1] += (1 - slow[0]) * (mid - held[1]);
    held[2] += (1 - slow[1]) * (mid - held[2]);
    held[3] += (1 - slow[1]) * (high - held[3]);
    return held[0] + (held[2] - held[1]) + (high - held[3]);
  });
}
