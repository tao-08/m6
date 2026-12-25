// この端末だけに覚える設定
const KEY = 'toon-settings';
export const QUALITIES = ['high', 'mid', 'low'];
export const RANGES = { bgm: [0, 100, 50], se: [0, 100, 100], look: [30, 200, 100] }; // 最小、最大、最初の値(%)
// character.js の LOOKS と同じ順。絵は avatars.webp に同じ順で並ぶ
export const AVATARS = ['ディラン', 'クロエ', 'イリス', 'オスカー', 'ロッティ', 'ブレイズ', 'ルーナ', 'マーカス', 'ピポ', 'ロウシ'];

// 選んでいない人(null)に、だれとも重ならない人物を割り当てる
export function cast(chosen, seed) {
  const free = AVATARS.map((_, i) => i).filter((i) => !chosen.includes(i));
  let n = seed % free.length;
  return chosen.map((id) => id ?? free[n++ % free.length]);
}

// 壊れた保存は最初の値に戻す
export function parse(text, quality) {
  let data = null;
  try { data = JSON.parse(text); } catch { /* 最初の値を使う */ }
  const out = { quality: QUALITIES.includes(data?.quality) ? data.quality : quality };
  out.avatar = Number.isInteger(data?.avatar) && AVATARS[data.avatar] ? data.avatar : 0;
  for (const [id, [min, max, first]] of Object.entries(RANGES)) out[id] = Number.isFinite(data?.[id]) ? Math.max(min, Math.min(max, data[id])) : first;
  return out;
}

export function loadSettings(quality) {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { /* 保存できない環境では今回だけ */ }
  return parse(text, quality);
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 同上 */ }
}
