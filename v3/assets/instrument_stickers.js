/*
 * =====================================================================
 *  assets/instrument_stickers.js — 楽器シミュレーターのステッカー
 * =====================================================================
 *  表と裏の絵（canvas）に貼った順に描き、instrument_surface.js が胴とピックガードに重ねる。
 *  貼った位置は、この端末の localStorage に保存する。お気に入りの楽器の分はサーバーにも保存し、ギャラリーに出す。部員が追加した画像はサーバーにあり、全員が使える（api_instrument_sticker.php）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { STICKER_AREA, STICKER_SIDES, STICKER_CELLS, sideReach } from './instrument_surface.js';

const KEY = 'isim-stickers';
const PIXELS = 1536;     // 絵の一辺
const DRAFT = 768;       // 動かしている間の絵の一辺（小さい方が指に遅れない。指を離すと PIXELS で描き直す）
const SEND_SIDE = 768;   // 送る画像の長い辺（保存するときにサーバーがさらに縮める）
export const SIZE = { min: 0.02, max: 0.24, start: 0.09, side: 0.04 }; // 長い辺の長さ（m）。side = 側面に貼るとき
const CELL = 256; // 側面の1枚の絵の一辺
/** 初めから選べるもの { 番号: [名前, 画像] }。番号は保存するので変えない */
export const BUILTIN = {
  logo: ['Abbey Road', 'assets/logo-abbey.png'],
  a: ['A', 'assets/logo-a.svg'],
  apple: ['Apple', 'assets/stickers/apple.svg'],
  twitter: ['Twitter', 'assets/stickers/twitter.svg'],
  android: ['Android', 'assets/stickers/android.svg'],
  handle: ['取扱注意', 'assets/stickers/handle.webp'],
  kuroji: ['黒字', 'assets/stickers/kuroji.webp'],
  r171: ['イナイチ171', 'assets/stickers/171.webp'],
};

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

const sourceOf = (id) => (Object.hasOwn(BUILTIN, id) ? BUILTIN[id][1] : `instrument_sticker.php?id=${id.slice(1)}`);

/** 側面の向き angle（度）の、外向きの [x, y] */
const outward = (angle) => [Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180)];
/** 側面の点を、表（back なら裏）の面を延ばした所の [x, y] にする */
export const unfold = ({ x, y, z, angle, rim }, back) => outward(angle).map((v, i) => [x, y][i] + v * Math.max(0, back ? z + rim : rim - z));
/** 保存する形。side（側面）のものだけ、高さ z と向き angle を持つ */
const shaped = ({ image, x, y, size, turn, back, side, z, angle }) => ({ image, x, y, size, turn, back: Boolean(back), ...(side ? { side: true, z, angle } : {}) });

/** 画像の上の枠。line = 画面1px分の太さ */
function frame(c, w, h, line) {
  for (const [color, dash] of [['#ffffff', []], ['#e00000', [10, 8]]]) {
    c.strokeStyle = color;
    c.lineWidth = 3 * line;
    c.setLineDash(dash.map((v) => v * line));
    c.strokeRect(-w / 2 - 5 * line, -h / 2 - 5 * line, w + 10 * line, h + 10 * line);
  }
}

/** 胴に重ねる表と裏と側面の絵 */
function createSheets() {
  const sheet = (pixels) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = pixels;
    const texture = new THREE.CanvasTexture(canvas);
    Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, premultiplyAlpha: true, anisotropy: 8 });
    return { pixels, texture, context: canvas.getContext('2d'), drawn: '' }; // drawn = 今描いてある中身
  };
  const sides = [false, true].map((back) => ({ back, full: sheet(PIXELS), draft: null }));
  const uniforms = { front: { value: sides[0].full.texture }, back: { value: sides[1].full.texture } };
  // 側面は、1枚ずつ絵のますに描き、貼る所と向きを値で渡す
  const rim = document.createElement('canvas');
  [rim.width, rim.height] = STICKER_CELLS.map((n) => n * CELL);
  const rimTexture = new THREE.CanvasTexture(rim);
  Object.assign(rimTexture, { colorSpace: THREE.SRGBColorSpace, premultiplyAlpha: true, anisotropy: 8, generateMipmaps: false, minFilter: THREE.LinearFilter });
  Object.assign(uniforms, {
    rim: { value: 0.022 }, // 胴の表と裏の高さ。instrument_real.js が楽器ごとに入れる
    side: { value: rimTexture }, sideCount: { value: 0 },
    sideAt: { value: Array.from({ length: STICKER_SIDES }, () => new THREE.Vector4()) },
    sideOut: { value: Array.from({ length: STICKER_SIDES }, () => new THREE.Vector2()) },
  });
  let rimDrawn = '[]';
  const paintRim = (on, imageOf, selected, flip) => {
    on.forEach((s, i) => {
      uniforms.sideAt.value[i].set(s.x, s.y, s.z, sideReach(s.size));
      uniforms.sideOut.value[i].set(...outward(s.angle));
    });
    uniforms.sideCount.value = on.length;
    const next = JSON.stringify([flip, on.map((s) => [s.image, s.size, s.turn, s === selected, Boolean(imageOf(s.image))])]);
    if (next === rimDrawn) return; // 動かしただけなら、絵は描き直さない
    rimDrawn = next;
    const c = rim.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, rim.width, rim.height);
    on.forEach((s, i) => {
      const img = imageOf(s.image);
      if (!img) return;
      const [left, top] = [(i % STICKER_CELLS[0]) * CELL, Math.floor(i / STICKER_CELLS[0]) * CELL];
      const scale = CELL / 2 / sideReach(s.size);
      const [w, h] = sizeOf(img, s.size).map((v) => v * scale);
      c.save();
      c.beginPath();
      c.rect(left, top, CELL, CELL);
      c.clip();
      c.translate(left + CELL / 2, top + CELL / 2);
      c.rotate((flip ? -s.turn : s.turn) * Math.PI / 180);
      if (flip) c.scale(-1, 1);
      c.drawImage(img, -w / 2, -h / 2, w, h);
      if (s === selected) frame(c, w, h, 0.6);
      c.restore();
    });
    rimTexture.needsUpdate = true;
  };
  return {
    uniforms,
    /** list を順に描く。imageOf は読み込み済みの画像を返す（まだなら null）。selected には枠を付ける。
     *  flip（左利き）は楽器ごと鏡像にするので、画像が鏡文字にならないように先に裏返して描く。
     *  draft は動かしている間。中身が変わらない面は描き直さない（テクスチャを送り直すのが重い） */
    paint(list, imageOf, selected = null, flip = false, draft = false) {
      paintRim(list.filter((s) => s.side).slice(-STICKER_SIDES), imageOf, selected, flip);
      for (const side of sides) {
        const { back } = side;
        const on = list.filter((s) => !s.side && s.back === back);
        const to = draft ? (side.draft ??= sheet(DRAFT)) : side.full;
        uniforms[back ? 'back' : 'front'].value = to.texture;
        const next = JSON.stringify([flip, on.map((s) => [s.image, s.x, s.y, s.size, s.turn, s === selected, Boolean(imageOf(s.image))])]);
        if (next === to.drawn) continue;
        to.drawn = next;
        const { context: c, pixels } = to;
        const scale = pixels / STICKER_AREA.size, line = pixels / PIXELS;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, pixels, pixels);
        for (const s of on) {
          const img = imageOf(s.image);
          if (!img) continue;
          const [w, h] = sizeOf(img, s.size).map((v) => v * scale);
          // 裏は、裏から見た向きで描く
          c.setTransform(1, 0, 0, 1, pixels / 2 + (s.x - STICKER_AREA.x) * scale * (back ? -1 : 1), pixels / 2 - (s.y - STICKER_AREA.y) * scale);
          c.rotate((flip ? -s.turn : s.turn) * Math.PI / 180);
          if (flip) c.scale(-1, 1);
          c.drawImage(img, -w / 2, -h / 2, w, h);
          if (s === selected) frame(c, w, h, line);
        }
        to.texture.needsUpdate = true;
      }
    },
  };
}

/** 長い辺を size にしたときの [幅, 高さ]（m） */
const sizeOf = (img, size) => {
  const [w, h] = img ? [img.naturalWidth || 1, img.naturalHeight || 1] : [1, 1];
  return [w, h].map((v) => v * size / Math.max(w, h));
};

/** 保存されたステッカーを見せるだけの絵（ギャラリー）。無くなった画像は描かない */
export function createStickerView() {
  const sheets = createSheets();
  const images = new Map(); // 画像の番号 → 読み込んだ Image
  const loading = new Map();
  let drawn = '[]';
  return {
    uniforms: sheets.uniforms,
    /** 使う画像を読み込む */
    load: (list) => Promise.all((list || []).map(({ image }) => {
      if (!loading.has(image)) loading.set(image, loadImage(sourceOf(image)).then((img) => { images.set(image, img); }, () => {}));
      return loading.get(image);
    })),
    /** 絵を list にする。変わらなければ描き直さない */
    set(list, flip = false) {
      const ready = (list || []).filter((s) => images.has(s.image));
      const next = JSON.stringify(flip ? [ready, 'lefty'] : ready);
      if (next === drawn) return;
      drawn = next;
      sheets.paint(ready, (id) => images.get(id), null, flip);
    },
  };
}

/** onDraw = 絵が変わったので描き直してほしいとき、shared = 部員が追加した画像（lib/instrument_sticker.php の一覧）、
 *  onEdit = 利用者が貼る・動かす・はがすをしたとき */
export function createStickers(onDraw, shared, onEdit = () => {}) {
  const images = new Map(); // 画像の番号 → Image（読み込み中は null）
  const state = { gt: [], ba: [] };
  let kind = 'gt';
  let flipped = false; // 左利き
  let selected = null;

  const keyOf = (id) => `s${id}`; // 貼ったものに保存する画像の番号
  const isShared = (image) => shared.some((s) => keyOf(s.id) === image);
  const clean = (list) => (Array.isArray(list) ? list : []).filter((s) => s && (Object.hasOwn(BUILTIN, s.image) || isShared(s.image))
    && [s.x, s.y, s.size, s.turn, ...(s.side ? [s.z, s.angle] : [])].every(Number.isFinite)).map(shaped);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const k of ['gt', 'ba']) state[k] = clean(saved[k]);
  } catch { /* 読めない保存は使わない */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 保存できなくても貼れる */ } };

  const sheets = createSheets();

  /** 一覧を入れ替える。無くなった画像は、貼ったものごと消す */
  function replaceShared(list) {
    shared = list;
    for (const k of ['gt', 'ba']) state[k] = clean(state[k]);
    selected = null;
    save();
    refresh();
  }
  function imageOf(id) {
    if (!images.has(id)) {
      images.set(id, null);
      loadImage(sourceOf(id)).then((img) => { images.set(id, img); refresh(); }, () => {});
    }
    return images.get(id);
  }
  /** 貼る大きさ [幅, 高さ]（m） */
  const extent = (s) => sizeOf(imageOf(s.image), s.size);

  const draw = (marked = true, draft = false) => sheets.paint(state[kind], imageOf, marked ? selected : null, flipped, draft);
  let waiting = 0;
  function refresh(draft = false) {
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => { draw(true, draft); onDraw(); });
  }

  return {
    /** 材質に渡す uniform */
    uniforms: sheets.uniforms,
    /** 貼ってあるもの（保存する形） */
    list: (of) => state[of].map((s) => shaped(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10000) / 10000 : v])))),
    /** 保存しておいた貼り方に入れ替える */
    load(of, list) {
      state[of] = clean(list);
      selected = null;
      save();
      refresh();
    },
    get selected() { return selected; },
    /** 選べる画像 [{ id, name, src, remove = 消すときに渡す番号（消せないものは無し） }…] */
    choices: () => [...Object.entries(BUILTIN).map(([id, [name, src]]) => ({ id, name, src })), ...shared.map((s) => ({ id: keyOf(s.id), name: `${s.name}の画像`, src: sourceOf(keyOf(s.id)), remove: s.removable ? s.id : null, mine: s.mine }))],
    show(next, flip = false) { if (kind !== next) { kind = next; selected = null; } flipped = flip; refresh(); },
    /** 枠を付けずに描く（画像の保存用） */
    plain(shoot) { draw(false); shoot(); draw(); onDraw(); },
    select(s) { if (selected !== s) { selected = s; refresh(); } },
    add(image, at) {
      selected = shaped({ ...at, image, size: at.side ? SIZE.side : SIZE.start, turn: 0 });
      state[kind].push(selected);
      save();
      refresh();
      onEdit(kind);
    },
    change(values, done = true) {
      Object.assign(selected, values);
      refresh(!done);
      if (done) { save(); onEdit(kind); }
    },
    remove() {
      state[kind] = state[kind].filter((s) => s !== selected);
      selected = null;
      save();
      refresh();
      onEdit(kind);
    },
    /** その点にある一番上のステッカー */
    hit({ x, y, z, back, side, angle, rim }) {
      return state[kind].findLast((s) => {
        if (s.side ? !side : !side && s.back !== back) return false;
        const [w, h] = extent(s);
        // 側面では、表と裏から折り曲げて続いている分も選べる
        const [px, py] = side && !s.side ? unfold({ x, y, z, angle, rim }, s.back) : [x, y];
        let [dx, dy] = [(px - s.x) * (s.back ? -1 : 1), s.y - py];
        if (s.side) {
          const [nx, ny] = outward(s.angle);
          if (Math.cos((angle - s.angle) * Math.PI / 180) < 0.5 || Math.abs((x - s.x) * nx + (y - s.y) * ny) > 0.025) return false;
          [dx, dy] = [(x - s.x) * -ny + (y - s.y) * nx, s.z - z];
        }
        const a = (flipped ? s.turn : -s.turn) * Math.PI / 180;
        return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= h / 2;
      }) || null;
    },
    /** 画像を縮めてサーバーに加える。番号を返す */
    async upload(file) {
      const body = new FormData();
      body.append('image', await shrink(file), 'sticker');
      const { id, stickers } = await send({ body });
      replaceShared(stickers);
      return keyOf(id);
    },
    /** 追加した画像を消す。全員の一覧から無くなる */
    async forget(id) {
      const { stickers } = await send({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ remove: id }) });
      replaceShared(stickers);
    },
  };
}

async function send({ headers, body }) {
  const res = await fetch('api_instrument_sticker.php', { method: 'POST', headers: { ...headers, 'X-CSRF-Token': csrfToken() }, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || '画像を保存できませんでした');
  return json;
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url).catch(() => { throw new Error('この画像は読み込めません'); });
    const [w, h] = [img.naturalWidth || SEND_SIDE, img.naturalHeight || SEND_SIDE];
    const k = Math.min(1, SEND_SIDE / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('この画像は読み込めません'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
