/*
 * app_motion.js — 行・枠の出入りと並べ替えの動きの共通部品
 *   app.js の続き。全ページで app_sortable.js より前に読み込む（motion はグローバル）。
 *   これまで画面ごとに書いていた「滑る（FLIP）」「高さを滑らせる」「出入り」をここに集めた。
 *   新しく動きを付けるときは、画面に animate() を直に書かず、必ずここを使う。
 *
 *   motion.flip({ items, change, key, enter })  … 並びが変わるとき、残った要素が元の位置から滑る
 *   motion.enter(el)                            … 足した要素を、高さとフェードで広げる
 *   motion.leave(el, { remove })                … 消す要素を、高さとフェードで縮める（Promise。remove: true で終わりに外す）
 *   motion.slide(els, { y, out })               … 要素を縦に短く流しながら出す・消す（高さは変えない。Promise。out: true で消す。els は複数でも可）
 *   motion.settle(el)                           … この部品が付けた動きを止めて元に戻す（leave の fill を外すときなど）
 *   motion.height(box, change)                  … 中身が変わって枠の高さが変わるとき、高さを滑らせる
 *   motion.rise(el, change)                     … 下端が固定の枠（下から出るシート）の高さが変わるとき、レイアウトは先に確定して transform で上下に滑らせる（高さを毎フレーム動かさないので軽い）
 *   motion.sink(el, pivot, change)              … rise の逆。pivot（消す要素）を外して枠が縮むとき、上の中身だけが下へ滑り、pivot より下は止まったまま
 *
 * 部品が守ること（過去の不具合の再発防止）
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

  /** この部品が付けた途中のアニメを止める（止めると transform / height は元に戻る） */
  const settle = (el) => el.getAnimations().filter((a) => a.id.startsWith(TAG)).forEach((a) => a.cancel());

  /**
   * 並びが変わるとき、残った要素が元の位置から今の位置へ滑る（FLIP）。
   *   items   … () => 要素の配列（change の前後で呼ぶ。隠れているものは含めない）
   *   change  … 同期。DOM を入れ替える
   *   key     … (el) => 前後で同じものを結ぶ印。既定は要素そのもの（作り直すなら必ず渡す）
   *   enter   … (el) => 新しく現れた要素の動き。既定は motion.enter。false で何もしない
   */
  function flip({ items, change, key = (el) => el, enter = (el) => enter_(el), duration }) {
    if (reduced()) { change(); return; }
    const before = new Map();
    items().forEach((el) => before.set(key(el), el.getBoundingClientRect().top)); // 途中の位置も含めて測る（連続で動かしても飛ばない）
    items().forEach(settle);
    change();
    const t = duration ?? ms('--t-slow');
    items().forEach((el) => {
      settle(el);
      const k = key(el);
      if (!before.has(k)) { if (enter) enter(el); return; }
      const dy = before.get(k) - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { id: TAG + '-flip', duration: t, easing: ease() });
    });
  }

  /** 高さ 0・透明 ⇄ 本来の高さ（padding・margin も 0 から） */
  const boxFrames = (el) => ({
    full: { opacity: 1, height: el.offsetHeight + 'px', overflow: 'hidden' },
    zero: { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', overflow: 'hidden' },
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
    const prev = { overflow: box.style.overflow, alignContent: box.style.alignContent };
    box.style.overflow = 'hidden';
    box.style.alignContent = 'start'; // 枠が grid のとき、高さを動かす間に中身が引き伸ばされない
    const restore = () => { box.style.overflow = prev.overflow; box.style.alignContent = prev.alignContent; };
    return box.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { id: TAG + '-height', duration: duration ?? ms('--t-slow'), easing: ease() }).finished.then(restore, restore);
  }

  /** 縦に y(px) 流れながら出す／消す。高さは動かさない（枠の高さの変化は height / flip に任せる） */
  function slide(els, { y = 10, out = false, duration } = {}) {
    const list = [].concat(els).filter(Boolean);
    if (reduced() || !list.length) return Promise.resolve();
    const hide = { opacity: 0, transform: `translateY(${y}px)` };
    const show = { opacity: 1, transform: 'none' };
    const t = duration ?? ms(out ? '--t-fast' : '--t-slow');
    return Promise.all(list.map((el, i) => el.animate(out ? [show, hide] : [hide, show], {
      id: TAG + '-slide', duration: t, delay: out ? 0 : i * 40, easing: ease(), fill: out ? 'forwards' : 'backwards',
    }).finished.catch(() => {})));
  }

  /**
   * 下端が固定の枠（スマホの下から出るシート）の中身が変わって高さが変わるとき、上端を滑らせる。
   * change のあとのレイアウトを先に確定し、枠を「元の見た目の位置」から transform で戻す。
   * 高さ・位置のアニメは毎フレーム再レイアウトになって重い。transform なら合成だけで済む。
   */
  function rise(el, change, { duration } = {}) {
    if (reduced()) { change(); return Promise.resolve(); }
    settle(el);
    const h0 = el.getBoundingClientRect().height;
    change();
    const dy = el.getBoundingClientRect().height - h0; // 増えた分
    if (dy <= 1) return Promise.resolve(); // 縮むときは動かさない（戻す位置が画面の下端より上になり、下に隙間が見えてしまう）
    return el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { id: TAG + '-rise', duration: duration ?? ms('--t-slow'), easing: ease() }).finished.catch(() => {});
  }

  /**
   * rise の逆。下端が固定の枠から pivot を外して高さが縮むとき、上端を下へ滑らせる。
   * 枠を transform で上へずらして元の見た目に合わせ、pivot より下の中身は逆向きにずらして止めておく
   * （どちらも同じ時間・イージングなので、足すと 0 のまま動かない）。枠の下に出る隙間は、同じ色の影で埋める。
   * 枠は overflow:auto のことが多く、そのままだとずらした中身でスクロールバーが出たり、枠の外に出た下の中身が切れたりする。
   * 動かす間は overflow:visible にして、切れもスクロールバーも出さない。ただし中身がスクロールするほど長い枠は、はみ出してしまうので動かさない。
   */
  function sink(el, pivot, change, { duration } = {}) {
    if (reduced()) { change(); return Promise.resolve(); }
    settle(el);
    if (el.scrollHeight > el.clientHeight + 1) { change(); return Promise.resolve(); } // 長くてスクロールする枠は動かさない
    const h0 = el.getBoundingClientRect().height;
    const edge = pivot.getBoundingClientRect().bottom - 1;
    const below = [...el.querySelectorAll('*')].filter((n) => n !== pivot && !n.contains(pivot) && !pivot.contains(n) && n.getBoundingClientRect().top >= edge);
    const still = below.filter((n) => !below.includes(n.parentElement)); // いちばん外側だけ（中身は付いて動く）
    still.forEach(settle);
    change();
    const dy = h0 - el.getBoundingClientRect().height; // 減った分
    if (dy <= 1) return Promise.resolve();
    const opt = { id: TAG + '-sink', duration: duration ?? ms('--t-slow'), easing: ease() };
    const shadow = getComputedStyle(el).boxShadow;
    const keep = el.style.overflow;
    el.style.overflow = 'visible';
    const back = () => { el.style.overflow = keep; };
    still.forEach((n) => n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opt));
    const fill = `0 ${dy}px 0 0 ${css('--surface') || 'canvas'}`;
    const sh = (shadow && shadow !== 'none' ? shadow + ', ' : '') + fill;
    return el.animate([{ transform: `translateY(${-dy}px)`, boxShadow: sh }, { transform: 'none', boxShadow: sh }], opt).finished.catch(() => {}).then(back);
  }

  return { flip, enter: enter_, leave, height, slide, rise, sink, settle, reduced };
})();
