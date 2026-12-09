/*
 * app_sortable.js — 縦の並び替え（≡ をドラッグ / ≡ にフォーカスして ↑↓キー）の共通部品
 *   app.js の続き。全ページで app.js の後に読み込み、setupSortSave は app.js の DOMContentLoaded から呼ぶ。
 *   曲の並び（app_songs.js）・タイムテーブルの行（app_timetable.js）・スタジオの並び（studio_info.js）・係の順番（admin_roles.php）が使う。
 *
 *   createSortable({ container, item, handle, ... })   … JS から使う。並べ替えの見た目と操作はここだけが持つ
 *   <tbody data-sort-save="role"> … 並べ替えたら api_sort_order.php に保存する形（setupSortSave）。HTML だけで使える
 *
 * 動き（pointer イベントなのでマウスでも指でも動く。≡ には CSS で touch-action: none を付けておく）
 *   つかんだもの … ポインタに付いてくる。離すと定位置へ滑って戻る
 *   ほかのもの   … 場所が入れ替わるときにスッと滑る（FLIP: 動かす前の位置を測る → 入れ替える → 差の分だけ戻して見せる → 0 までアニメーション）
 *   画面の上端・下端に近づけると自動でスクロール
 *
 * 使うときの約束
 *   ・.is-dragging が、つかんでいるあいだ item に付く。浮かせる見た目（影・z-index）は使う側の CSS で書く
 *   ・並びの順番を DOM が持つ。保存は使う側が onDone で行う（DOM の順番を読むだけでよい）
 */

/* =====================================================================
 * 共有ヘルパー（2026-12 に app_timetable.js から移した）
 *   renumberSlots … app_timetable.js のほか app_import.js も使う。
 *   autoScrollWhileDragging … app_timetable.js のほか app_album.js も使う。
 *   header.php の JS 振り分けで app_timetable.js を読まないページ
 *   （取り込みの名簿まわり・メンバー詳細など）でも壊れないよう、
 *   全ページで読まれるこのファイル（並び替えの土台）に置く。再び移さないこと。
 * ===================================================================== */

/* ---------------------------------------------------------------------
 * 表の行の出演順を振り直す（並び替え・取込の切り替えのあとに呼ぶ。タイムテーブル編集と取り込みが使う）
 *   取込にチェックがある行を上から 1, 2, 3…。チェックが無い行（休憩など）は空。
 *   タイムテーブル編集（timetable_edit.php）は取込のチェックが無い = バンドの行に全部番号を振る。
 *     休憩の行（[data-order] が無い）は番号なし。全部の行の pos（上から何行目か）も振り直す。
 *   表示用の文字と、送信用の hidden（PHP の commit_import_plan が並べ替えに使う）の両方を書き換える。
 * ------------------------------------------------------------------- */
function renumberSlots(tbody) {
  let n = 0;
  [...tbody.rows].forEach((tr, i) => {
    const pos = tr.querySelector('[data-pos]');
    if (pos) pos.value = i;
    if (!tr.querySelector('[data-order]')) return; // 休憩の行
    const include = tr.querySelector('[data-include]');
    const no = !include || include.checked ? String(++n) : '';
    tr.querySelector('[data-order]').value = no;
    tr.querySelector('[data-order-text]').textContent = no;
  });
}

/**
 * ドラッグ中の自動スクロール: 指の高さ（getY。ドラッグが終わっていれば undefined）が画面の上端・下端に近いと、16ms ごとに 12px ずつスクロールして onScroll を呼ぶ。
 *   戻り値は setInterval の id（ドラッグが終わったら clearInterval）
 */
function autoScrollWhileDragging(getY, onScroll) {
  return setInterval(() => {
    const y = getY();
    if (y == null) return;
    const edge = 60;
    const dy = y < edge ? -12 : y > window.innerHeight - edge ? 12 : 0;
    if (dy) {
      window.scrollBy(0, dy);
      onScroll();
    }
  }, 16);
}

/**
 * 並び替えを付ける。戻り値は { items }（今の並び。隠した行などは含まない）
 *   container  … item の親（pointerdown / keydown をここで待ち受ける）
 *   item       … 並べる要素のセレクタ
 *   handle     … つかむ所のセレクタ（item の中）
 *   parts      … (item) => 実際に動かして見せる要素の配列。既定は [item]。表の行は動かない <tr> ではなく中のセルを動かす
 *   movable    … (item) => 並べる対象か。既定は「隠れていない・消えている途中でない」
 *   grabLimit  … (item) => つかんだ所の高さの上限（item が縮むときに、指から外れないように）
 *   onStart / onEnd … つかんだとき / 離したとき（(item)）。body のクラスなどを付け外しする
 *   onReorder  … 並びが変わるたび（(item)）。番号の振り直しなど。DOM を入れ替えた直後（滑らせる前）に呼ぶ
 *   onDone     … 動かし終わったとき（離したとき・キー1回）。位置が変わったときだけ（({ item, from, to })）。保存はここ
 */
function createSortable(opts) {
  const { container, item: itemSel, handle: handleSel } = opts;
  const parts = opts.parts || ((el) => [el]);
  const movable = opts.movable || ((el) => !el.hidden && !el.classList.contains('is-leaving'));
  const items = () => [...container.querySelectorAll(itemSel)].filter(movable);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 滑っている途中・ポインタに付いている途中のずれ（transform の translateY）
  const shift = (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
  const first = (it) => parts(it)[0];
  const visualTop = (it) => first(it).getBoundingClientRect().top; // 見た目の位置
  const layoutTop = (it) => visualTop(it) - shift(first(it)); // ずれを引いた「本当の位置」。真ん中の判定はこれで測る（途中の位置で測ると行ったり来たりする）
  const stopAnimations = (it) => parts(it).forEach((p) => p.getAnimations().forEach((a) => a.cancel()));

  // change() で DOM を入れ替え、skip 以外を元の見た目の位置から新しい位置へ滑らせる
  const flip = (change, skip = null) => {
    const before = new Map(items().map((it) => [it, visualTop(it)]));
    change();
    if (reduce()) return;
    items().forEach((it) => {
      if (it === skip) return;
      stopAnimations(it); // 前のアニメーションの途中なら止めて、今の位置から始め直す
      const dy = (before.get(it) ?? visualTop(it)) - visualTop(it);
      if (Math.abs(dy) < 1) return;
      parts(it).forEach((p) => p.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }));
    });
  };

  let drag = null; // ドラッグ中だけ { item, handle, pointerId, from, grab（item の上端からつかんだ所までの距離）, y（今のポインタの高さ）, raf }

  // ポインタの高さに合わせて並びを入れ替える: 自分以外で「真ん中がポインタより下」の最初のものの前へ（無ければ一番下）
  const reorderTo = (y) => {
    const { item } = drag;
    const list = items();
    const others = list.filter((it) => it !== item);
    const target = others.find((it) => y < layoutTop(it) + it.offsetHeight / 2) ?? null;
    if (target === (list[list.indexOf(item) + 1] ?? null)) return; // 位置が変わらないときは何もしない
    flip(() => {
      if (target) target.before(item); else others[others.length - 1].after(item);
      opts.onReorder?.(item);
    }, item);
  };
  // つかんだものをポインタに付いてこさせる（本当の位置からのずれを transform で付ける）
  const follow = () => {
    const off = drag.y - drag.grab - layoutTop(drag.item);
    parts(drag.item).forEach((p) => { p.style.transform = `translateY(${off}px)`; });
  };
  const update = () => { reorderTo(drag.y); follow(); };

  // 自動スクロール: ポインタが画面の上端・下端の近く（EDGE px 以内）にあるあいだ、ページを動かす。端に近いほど速い
  //   スクロールするとポインタの下のものが変わるので、毎フレーム update() でやり直す。EDGE は、スマホの上下のバーに指がかかっても届くように大きめ
  const EDGE = 100;
  const MAX_SPEED = 18; // 1フレーム（約 1/60 秒）に動かす最大の px
  const autoScroll = () => {
    if (!drag) return;
    const y = drag.y;
    const speed = y < EDGE ? -(EDGE - y) / EDGE : y > innerHeight - EDGE ? (y - (innerHeight - EDGE)) / EDGE : 0;
    if (speed) {
      const before = scrollY;
      scrollBy(0, Math.round(Math.max(-1, Math.min(1, speed)) * MAX_SPEED));
      if (scrollY !== before) update(); // 端まで行って動かなかったときはやり直さない
    }
    drag.raf = requestAnimationFrame(autoScroll);
  };

  container.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest(handleSel);
    if (!handle || drag || !container.contains(handle) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const item = handle.closest(itemSel);
    if (!item || !movable(item)) return;
    e.preventDefault(); // 文字の選択やスクロールを始めさせない
    stopAnimations(item);
    let grab = e.clientY - layoutTop(item);
    if (opts.grabLimit) grab = Math.min(grab, opts.grabLimit(item));
    drag = { item, handle, pointerId: e.pointerId, from: items().indexOf(item), grab, y: e.clientY };
    item.classList.add('is-dragging');
    opts.onStart?.(item);
    handle.setPointerCapture(e.pointerId); // 指やマウスが ≡ の外に出ても追いかける
    drag.raf = requestAnimationFrame(autoScroll);
  });
  // pointermove / up は document で待つ。並び替えで item を動かすと、つかんだ ≡ から pointer capture が外れるブラウザがあるため
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.y = e.clientY;
    update();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { item, from, raf } = drag;
    cancelAnimationFrame(raf); // 自動スクロールを止める
    const off = shift(first(item));
    drag = null;
    // 離した場所から定位置へ滑って戻る。戻り終わってから「浮いている」見た目を外す
    parts(item).forEach((p) => {
      p.style.transform = '';
      if (!reduce() && Math.abs(off) >= 1) p.animate([{ transform: `translateY(${off}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    });
    setTimeout(() => { if (drag?.item !== item) item.classList.remove('is-dragging'); }, reduce() ? 0 : 150);
    opts.onEnd?.(item);
    const to = items().indexOf(item);
    if (to !== from) opts.onDone?.({ item, from, to });
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);

  // キーボード: ≡ にフォーカスして ↑↓ で1つずつ動かす（動かしたものも滑らせる）
  container.addEventListener('keydown', (e) => {
    const handle = e.target.closest?.(handleSel);
    if (!handle || drag || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !container.contains(handle)) return;
    const item = handle.closest(itemSel);
    if (!item || !movable(item)) return;
    e.preventDefault(); // ページがスクロールしないように
    const list = items();
    const from = list.indexOf(item);
    const up = e.key === 'ArrowUp';
    const other = list[from + (up ? -1 : 1)];
    if (!other) return; // 端なのでもう動けない
    flip(() => {
      if (up) other.before(item); else other.after(item);
      opts.onReorder?.(item);
    });
    handle.focus(); // 動かすとフォーカスが外れるブラウザがあるので戻す
    opts.onDone?.({ item, from, to: from + (up ? -1 : 1) });
  });

  return { items };
}

/**
 * 並べ替えて保存する表・リスト（HTML だけで使える形）
 *   <tbody data-sort-save="role">            … 保存先の種類（api_sort_order.php の対応表のキー）
 *     <tr data-sort-id="12"> … <button class="drag-handle" data-sort-handle>…</button></tr>
 *   離したとき（キー1回）に、今の順の id を送る。失敗したらお知らせを出して、元の順に戻す
 *   約束: data-sort-save の要素の中は、並べるもの（data-sort-id）だけにする（元に戻すとき、親に順に付け直すため）
 */
function setupSortSave() {
  document.querySelectorAll('[data-sort-save]').forEach((container) => {
    const kind = container.dataset.sortSave;
    const row = container.querySelector('[data-sort-id]');
    const isTable = row?.tagName === 'TR';
    const ids = () => [...container.querySelectorAll('[data-sort-id]')].map((el) => Number(el.dataset.sortId));
    let saved = ids(); // 最後に保存できた順（失敗したら戻す）
    let queue = Promise.resolve();
    createSortable({
      container,
      item: '[data-sort-id]',
      handle: '[data-sort-handle]',
      parts: isTable ? (el) => [...el.cells] : undefined, // 表の行は動かない <tr> ではなく、中のセルを動かす
      onStart: () => document.body.classList.add('is-row-dragging'),
      onEnd: () => document.body.classList.remove('is-row-dragging'),
      onDone: () => {
        const order = ids();
        // 続けて動かしたときも、送った順に保存する（あとの保存が先に着いて古い順で上書きされないように）
        queue = queue.then(() => apiPost('api_sort_order', { kind, ids: order }, '並び順を保存できませんでした'))
          .then(() => { saved = order; })
          .catch((err) => {
            flashToast(err.message, 'error');
            const byId = new Map([...container.querySelectorAll('[data-sort-id]')].map((el) => [Number(el.dataset.sortId), el]));
            const parent = container.querySelector('[data-sort-id]').parentElement; // 並べるものだけが入っている親（下の約束）
            saved.forEach((id) => parent.append(byId.get(id)));
          });
      },
    });
  });
}
