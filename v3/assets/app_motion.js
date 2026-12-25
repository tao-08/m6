/*
 * app_motion.js — 行・枠の出入りと並べ替えの動きの共通部品
 *   app.js の続き。全ページで app_sortable.js より前に読み込む（motion はグローバル）。
 *   これまで画面ごとに書いていた「滑る（FLIP）」「高さを滑らせる」「出入り」をここに集めた。
 *   新しく動きを付けるときは、画面に animate() を直に書かず、必ずここを使う。
 *
 *   motion.flip({ items, change, key, enter, axis })  … 並びが変わるとき、残った要素が元の位置から滑る（axis: 'x' で横向き、'xy' で両方。既定は縦）
 *   motion.enter(el)                            … 足した要素を、高さとフェードで広げる
 *   motion.leave(el, { remove })                … 消す要素を、高さとフェードで縮める（Promise。remove: true で終わりに外す）
 *   motion.slide(els, { y, x, out, stagger })  … 要素を縦（x を渡すと横）に短く流しながら出す・消す（高さは変えない。Promise。out: true で消す。els は複数でも可。stagger = 1つごとの遅れ ms。表のセルなど数が多いときは 0）
 *   motion.show(el, on, { y })                  … タブの中身・画面・結果など、hidden の切り替え。出るときだけふわっと出す（消えるのは即時。前から出ていれば動かさない）。中に position: fixed があるものは y: 0
 *   motion.settle(el)                           … この部品が付けた動きを止めて元に戻す（leave の fill を外すときなど）
 *   motion.height(box, change)                  … 中身が変わって枠の高さが変わるとき、高さを滑らせる
 *   motion.rise(el, change, pivot)                     … 下端が固定の枠（下から出るシート）の高さが変わるとき、レイアウトは先に確定して transform で上下に滑らせる（高さを毎フレーム動かさないので軽い）
 *   motion.fall(el, pivot, change)              … rise の逆。pivot（消す要素）を外して枠が縮むとき、枠を下へ滑らせる（pivot は透明に、pivot より下は止まったまま）
 *
 * 部品が守ること（過去の不具合の再発防止）
 *   ・画面とその前後 1 画面ぶんの外にある要素は動かさない（見えない動きを作る時間で、人数が多いほど動き出しが遅れるため。flip は位置を測るだけで、slide は渡された要素から外す）
 *   ・動かす要素は渡されたものだけ。中のボタンや文字は、枠に付いて動くだけで単独では滑らない
 *   ・測る前に途中のアニメを止める → 二重に動いて出る残像・カクッとした飛びが起きない
 *   ・高さを滑らせる間は overflow:hidden と align-content:start にする → 中身が引き伸ばされて動かない
 *   ・「動きを減らす」設定のときは動かさず、change だけ実行して終わる（判定はここだけ）
 *   ・時間とイージングは app.css の --t-base / --t-slow / --ease-out から読む（数字を直書きしない）
 *
 * 使う側の約束
 *   ・<tr> の高さは動かせない。表の行は、中のセルを items で渡す
 *   ・消すときは leave を待ってから DOM を入れ替え、そのあとに flip する（leave → flip の順）
 *   ・flip の change の中は同期で書く（await しない）。DOM を入れ替えるところだけを入れる
 */
const motion = (() => {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  /** 時間（ms）。token は '--t-fast' / '--t-base' / '--t-slow'。times で倍にできる */
  const ms = (token = '--t-base', times = 1) => (parseFloat(css(token)) || 0.2) * 1000 * times;
  const ease = () => css('--ease-out') || 'ease-out';
  const TAG = 'motion';
  /** 画面とその前後 1 画面ぶんの中か（上端の高さで見る）。外の要素に動きを作っても見えないので、作らない */
  const near = (top) => top > -innerHeight * 0.5 && top < innerHeight * 1.5;

  /** この部品が付けた途中のアニメを止める（止めると transform / height は元に戻る） */
  const settle = (el) => el.getAnimations().filter((a) => a.id.startsWith(TAG)).forEach((a) => a.cancel());

  /**
   * 並びが変わるとき、残った要素が元の位置から今の位置へ滑る（FLIP）。
   *   items   … () => 要素の配列（change の前後で呼ぶ。隠れているものは含めない）
   *   change  … 同期。DOM を入れ替える
   *   key     … (el) => 前後で同じものを結ぶ印。既定は要素そのもの（作り直すなら必ず渡す）
   *   enter   … (el) => 新しく現れた要素の動き。既定は motion.enter。false で何もしない
   */
  function flip({ items, change, key = (el) => el, enter = (el) => enter_(el), duration, axis = 'y' }) {
    if (reduced()) { change(); return; }
    const at = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, top: r.top }; };
    const before = new Map();
    items().forEach((el) => before.set(key(el), at(el))); // 途中の位置も含めて測る（連続で動かしても飛ばない）
    items().forEach(settle);
    change();
    const t = duration ?? ms('--t-slow');
    items().forEach((el) => {
      settle(el);
      const k = key(el);
      const b = before.get(k);
      if (!b) { if (enter) enter(el); return; }
      const n = at(el);
      const dx = axis === 'y' ? 0 : b.l - n.l;
      const dy = axis === 'x' ? 0 : b.top - n.top;
      if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && (near(b.top) || near(n.top))) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { id: TAG + '-flip', duration: t, easing: ease() });
    });
  }

  /** 高さ 0・透明 ⇄ 本来の高さ（padding・margin・枠線も 0 から） */
  const boxFrames = (el) => ({
    full: { opacity: 1, height: el.offsetHeight + 'px', overflow: 'hidden' },
    zero: { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px', overflow: 'hidden' },
  });

  /** 足した要素を広げる。終わった Promise を返す */
  function enter_(el, duration) {
    if (!el || reduced()) return Promise.resolve();
    settle(el); // 直前の leave が fill で残っていても、広げ直せるように
    const { full, zero } = boxFrames(el);
    return el.animate([zero, full], { id: TAG + '-enter', duration: duration ?? ms(), easing: ease() }).finished.catch(() => {});
  }

  /** 消す要素を縮める。remove: true なら終わりに外す。終わった Promise を返す */
  function leave(el, { remove = false, duration } = {}) {
    const done = () => { if (remove) el.remove(); };
    if (!el || el.hidden || reduced()) { done(); return Promise.resolve(); }
    const { full, zero } = boxFrames(el);
    return el.animate([full, zero], { id: TAG + '-leave', duration: duration ?? ms(), easing: ease(), fill: 'forwards' }).finished.then(done, done);
  }

  /**
   * 中身が変わって box の高さが変わるとき、高さを滑らせる（下の要素は自然に付いてくる）。
   * 枠そのものの位置は動かさない。中身は上に固定したまま、はみ出た分を隠す。
   */
  function height(box, change, { duration } = {}) {
    if (reduced()) { change(); return Promise.resolve(); }
    settle(box);
    const h0 = box.getBoundingClientRect().height;
    change();
    const h1 = box.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) <= 1) return Promise.resolve();
    const prev = { overflow: box.style.overflow, alignContent: box.style.alignContent, gridAutoRows: box.style.gridAutoRows };
    box.style.overflow = 'hidden';
    box.style.alignContent = 'start'; // 枠が grid のとき、高さを動かす間に中身が引き伸ばされない
    box.style.gridAutoRows = 'max-content'; // 縮められもしない（セット図のような行がつぶれると、下のボタンが上に被る）
    const restore = () => { box.style.overflow = prev.overflow; box.style.alignContent = prev.alignContent; box.style.gridAutoRows = prev.gridAutoRows; };
    return box.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { id: TAG + '-height', duration: duration ?? ms('--t-slow'), easing: ease() }).finished.then(restore, restore);
  }

  /** 縦に y(px) 流れながら出す／消す。高さは動かさない（枠の高さの変化は height / flip に任せる） */
  function slide(els, { x = 0, y = x ? 0 : 10, out = false, stagger = 40, duration } = {}) {
    const list = [].concat(els).filter(Boolean).filter((el) => near(el.getBoundingClientRect().top));
    if (reduced() || !list.length) return Promise.resolve();
    const hide = { opacity: 0, transform: `translate(${x}px, ${y}px)` };
    const show = { opacity: 1, transform: 'none' };
    const t = duration ?? ms(out ? '--t-fast' : '--t-slow');
    return Promise.all(list.map((el, i) => el.animate(out ? [show, hide] : [hide, show], {
      id: TAG + '-slide', duration: t, delay: out ? 0 : i * stagger, easing: ease(), fill: out ? 'forwards' : 'backwards',
    }).finished.catch(() => {})));
  }

  /** hidden を切り替え、新しく出たときだけふわっと出す。y: 0 は透明度だけ（transform は中の position: fixed の基準をずらすため） */
  function show(el, on, { y = 6 } = {}) {
    const appears = on && el.hidden;
    el.hidden = !on;
    if (!appears || reduced()) return;
    settle(el);
    el.animate([{ opacity: 0, ...(y && { transform: `translateY(${y}px)` }) }, {}], { id: TAG + '-show', duration: ms(), easing: ease() });
  }

  /**
   * 下端が固定の枠（スマホの下から出るシート）の中身が変わって高さが変わるとき、上端を滑らせる。
   * change のあとのレイアウトを先に確定し、枠を「元の見た目の位置」から transform で戻す。
   * 高さ・位置のアニメは毎フレーム再レイアウトになって重い。transform なら合成だけで済む。
   * pivot（足した要素）を渡すと、pivot とそれより下の中身は逆向きにずらして止めておき（足すと 0 のまま動かない）、
   * pivot は上の行が離れてから現れる。渡さないときは、枠の中身がそのまま一緒に上がる。
   */
  function rise(el, change, pivot, { duration } = {}) {
    if (reduced()) { change(); return Promise.resolve(); }
    settle(el);
    const h0 = el.getBoundingClientRect().height;
    change();
    const dy = el.getBoundingClientRect().height - h0; // 増えた分
    if (dy <= 1) return Promise.resolve(); // 縮むときは動かさない（戻す位置が画面の下端より上になり、下に隙間が見えてしまう）
    const opt = { id: TAG + '-rise', duration: duration ?? ms('--t-slow'), easing: ease() };
    const anims = [el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opt)];
    if (pivot) {
      const edge = pivot.getBoundingClientRect().bottom - 1;
      const below = [...el.querySelectorAll('*')].filter((n) => n !== pivot && !n.contains(pivot) && !pivot.contains(n) && n.getBoundingClientRect().top >= edge);
      const still = below.filter((n) => !below.includes(n.parentElement)); // いちばん外側だけ（中身は付いて動く）
      still.forEach(settle);
      [pivot, ...still].forEach((n) => anims.push(n.animate([{ transform: `translateY(${-dy}px)` }, { transform: 'none' }], opt)));
      anims.push(pivot.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], opt));
    }
    return anims[0].finished.catch(() => {});
  }

  /**
   * rise の逆。下端が固定の枠（スマホの下から出るシート）から pivot を外して高さが縮むとき、上端を下へ滑らせる。
   * 枠を下へ滑らせながら、pivot とそれより下の中身は逆向きにずらして止めておく（同じ時間・イージングなので、足すと 0 のまま動かない）。
   * pivot は止まったまま先に透明になる。下の中身は待たない。
   * 終わったところで pivot を外して元に戻す（同じ描画の前に入れ替えるので、途中の姿は見えない）。
   * 長くてスクロールする枠は動かさない。
   */
  function fall(el, pivot, change, { duration } = {}) {
    if (reduced() || el.scrollHeight > el.clientHeight + 1) { change(); return Promise.resolve(); }
    settle(el);
    const h0 = el.getBoundingClientRect().height;
    const edge = pivot.getBoundingClientRect().bottom - 1;
    const below = [...el.querySelectorAll('*')].filter((n) => n !== pivot && !n.contains(pivot) && !pivot.contains(n) && n.getBoundingClientRect().top >= edge);
    const still = below.filter((n) => !below.includes(n.parentElement)); // いちばん外側だけ（中身は付いて動く）
    still.forEach(settle);
    const was = pivot.hidden;
    pivot.hidden = true; // 外したときの高さを測る（描画の前に戻すので見えない）
    const dy = h0 - el.getBoundingClientRect().height;
    pivot.hidden = was;
    if (dy <= 1) { change(); return Promise.resolve(); }
    const opt = { id: TAG + '-fall', duration: duration ?? ms('--t-slow'), easing: ease(), fill: 'forwards' };
    const anims = [
      el.animate([{ transform: 'none' }, { transform: `translateY(${dy}px)` }], opt),
      // pivot も逆向きにずらして、その場に止める（枠と一緒に下へ滑ると、止まっている下の中身に重なる）。上の行が来る前に、先に透明になりきる
      ...[pivot, ...still].map((n) => n.animate([{ transform: 'none' }, { transform: `translateY(${-dy}px)` }], opt)),
      pivot.animate([{ opacity: 1 }, { opacity: 0 }], { ...opt, duration: opt.duration * 0.4 }),
    ];
    return anims[0].finished.catch(() => {}).then(() => {
      change();
      anims.forEach((a) => a.cancel());
    });
  }

  return { flip, enter: enter_, leave, height, slide, show, rise, fall, settle, reduced, ms };
})();
