/*
 * app_list.js — 一覧の絞り込み・検索候補・スロット・並び替え・表のドラッグ
 *   app.js の続き。全ページで app.js の後に読み込み、setup◯◯ は app.js の DOMContentLoaded から呼ぶ。
 */

/* ---------------------------------------------------------------------
 * 統計の「Voを合算する」（stats.php）
 *   JS が無くてもリンク（?vo=sum）で切り替わるが、JS があればページを移動せずに切り替える。
 *   両方の数え方の表はもうページに入っている（data-vo-view="combo" / "sum"）ので、hidden を付け替えるだけ。
 *   アドレスバーの URL と絞り込みフォームの vo もそろえる（再読み込み・絞り込みをしても切り替えた状態のまま）。
 * ------------------------------------------------------------------- */
/** data-autofocus-pc … PC（マウスのある環境）だけ、開いたとき入力欄にカーソルを置く。
 *  スマホは autofocus だとキーボードが開いて、ページ遷移のアニメーションが途切れるため使わない */
function setupAutofocusPc() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.querySelector('[data-autofocus-pc]')?.focus({ preventScroll: true });
}

/** data-search-suggest … 検索ページの入力欄で、打っている途中に検索語の候補を出す（api_search_suggest.php）。
 *  data-suggest-local="行のセレクタ" … 通信せず、その行（data-text = 名前、data-kana・data-alias = 別の読み）から候補を作る。
 *    選ぶと入力欄に入れて input を出す（data-filter の絞り込みが動く）。管理 > アーティストの絞り込み欄で使う
 *  候補を選ぶとその語で検索する。↑↓ で選んで Enter、Esc で閉じる。
 *  通信は 150ms 待ってから（打ち続けている間は送らない）。前の問い合わせは中止し、同じ文字の結果は覚えておく。
 *  日本語の変換中も候補を出す（ふりがなで当てるため）。ただし変換中の ↑↓ Enter は IME のものなので触らない */
function setupSearchSuggest() {
  document.querySelectorAll('[data-search-suggest], [data-suggest-local]').forEach(setupSuggestFor);
}

function setupSuggestFor(input) {
  const localSel = input.dataset.suggestLocal || '';
  const KIND = { member: 'メンバー', band: 'バンド', artist: 'アーティスト', live: 'ライブ', venue: '会場', studio: 'スタジオ', equip: '機材', special: 'スペシャルコンテンツ', role: '係', faculty: '学部', song: '曲名' };
  const cache = new Map(); // 入力した文字 → 候補の配列
  let ctrl = null;         // 通信中の問い合わせ（新しく打ったら中止する）
  let timer = 0;
  let pop = null;
  let buttons = [];
  let list = [];
  let active = -1;

  const close = () => {
    pop?.remove();
    pop = null; buttons = []; list = []; active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const place = () => {
    if (!pop) return;
    const r = input.getBoundingClientRect();
    pop.style.left = `${r.left}px`;
    pop.style.top = `${r.bottom + 4}px`;
    pop.style.minWidth = `${r.width}px`;
    // 8件がそのまま入る高さにする（既定の上限だと最後の1件がスクロールバーで切れる）。画面の下に入りきらないときだけ縮める
    pop.style.maxHeight = 'none';
    pop.style.maxHeight = `${Math.min(pop.offsetHeight, window.innerHeight - r.bottom - 12)}px`;
  };

  let skipInput = false; // 候補を選んで input を出したとき、候補をもう一度開かないため
  const choose = (text) => {
    input.value = text;
    close();
    if (localSel) {
      skipInput = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      skipInput = false;
    } else {
      input.form?.requestSubmit();
    }
  };

  // 通信しない候補: 行の名前・ふりがな・別称に、打った文字が含まれるもの（最大8件）。ふりがな・別称で当たったときは、それも右に出す
  const localItems = (q) => {
    const f = fold(q);
    const out = [];
    for (const row of document.querySelectorAll(localSel)) {
      const name = row.dataset.text || '';
      const alt = [row.dataset.kana, ...(row.dataset.alias || '').split('、')].filter(Boolean);
      const hit = fold(name).includes(f) ? '' : alt.find((a) => fold(a).includes(f));
      if (fold(name).includes(f) || hit) out.push({ text: name, kana: hit || '' });
      if (out.length >= 8) break;
    }
    return out;
  };

  const setActive = (i) => {
    active = i;
    buttons.forEach((b, j) => b.classList.toggle('is-active', j === i));
    if (i >= 0) input.setAttribute('aria-activedescendant', buttons[i].id);
    else input.removeAttribute('aria-activedescendant');
  };

  // 一致した部分を赤くする（textContent で組むので XSS にならない）
  // カタカナ → ひらがな、濁点・半濁点・小さい字を外す（DB の照合と同じく「が」「か」「ゃ」「や」を同じに見る）。1文字ずつ置き換えるので位置はずれない
  const KANA_FROM = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔぁぃぅぇぉっゃゅょゎゕゖ';
  const KANA_TO = 'かきくけこさしすせそたちつてとはひふへほはひふへほうあいうえおつやゆよわかけ';
  const fold = (s) => s.toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔぁぃぅぇぉっゃゅょゎゕゖ]/g, (c) => KANA_TO[KANA_FROM.indexOf(c)]);
  const label = (text, q) => {
    const span = document.createElement('span');
    span.className = 'live-pop__name';
    const at = fold(text).indexOf(fold(q));
    if (at < 0) { span.textContent = text; return span; }
    const mark = document.createElement('mark');
    mark.textContent = text.slice(at, at + q.length);
    span.append(text.slice(0, at), mark, text.slice(at + q.length));
    return span;
  };

  const render = (items, q) => {
    close();
    if (!items.length || document.activeElement !== input) return;
    list = items;
    pop = document.createElement('div');
    pop.className = 'live-pop live-pop--float suggest-pop';
    pop.id = 'search-suggest-pop';
    pop.setAttribute('role', 'listbox');
    buttons = items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.id = `search-suggest-${i}`;
      b.className = 'live-pop__item';
      b.setAttribute('role', 'option');
      const kind = document.createElement('span');
      kind.className = 'suggest-pop__kana suggest-pop__kind';
      kind.textContent = KIND[it.kind] || '';
      b.append(label(it.text, q));
      if (it.kana) { // ふりがなで当たったときは、一致した部分を赤くしたふりがなも名前の右に出す
        const k = label(it.kana, q);
        k.className = 'suggest-pop__kana';
        b.append(k);
      }
      b.append(kind);
      b.addEventListener('click', () => choose(it.text));
      pop.append(b);
      return b;
    });
    // 押した瞬間に入力欄からフォーカスが外れて（blur で）消えないようにする
    ['mousedown', 'pointerdown'].forEach((ev) => pop.addEventListener(ev, (e) => e.preventDefault()));
    document.body.append(pop);
    place();
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', pop.id);
  };

  const load = async (q) => {
    if (localSel) { if (input.value.trim() === q) render(localItems(q), q); return; }
    ctrl?.abort();
    ctrl = new AbortController();
    try {
      const kinds = input.dataset.searchSuggest; // 例: "song,artist"（空なら全種類）
      const res = await fetch(`api_search_suggest?q=${encodeURIComponent(q)}${kinds ? `&kinds=${encodeURIComponent(kinds)}` : ''}`, { credentials: 'same-origin', signal: ctrl.signal });
      if (!res.ok) return;
      const items = (await res.json()).items || [];
      cache.set(q, items);
      if (input.value.trim() === q) render(items, q); // 返ってくる間に打ち直していたら捨てる
    } catch (e) { /* 中止・通信エラーは何も出さない（候補が出ないだけ） */ }
  };

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');

  input.addEventListener('input', () => {
    if (skipInput) return;
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) { ctrl?.abort(); close(); return; }
    if (localSel) { load(q); return; }
    if (cache.has(q)) { render(cache.get(q), q); return; }
    timer = setTimeout(() => load(q), 150);
  });

  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229 || !pop) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      setActive(e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(list[active].text);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  input.addEventListener('focusout', () => { clearTimeout(timer); ctrl?.abort(); close(); });
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
}

function setupVoSum() {
  const toggles = [...document.querySelectorAll('[data-vo-sum-toggle]')];
  if (!toggles.length) return;
  toggles.forEach((toggle) => toggle.addEventListener('click', (e) => {
    e.preventDefault();
    const on = toggle.getAttribute('aria-checked') !== 'true';
    document.querySelectorAll('[data-vo-view]').forEach((list) => {
      list.hidden = (list.dataset.voView === 'sum') !== on;
      // 出した方のアニメーション（CSS の .is-switched）を最初から。offsetWidth を読むとクラスを外した状態が一度反映される
      list.classList.remove('is-switched');
      if (!list.hidden) {
        void list.offsetWidth;
        list.classList.add('is-switched');
      }
    });

    // 今の URL（#◯◯ は付けない）
    const url = new URL(location.href);
    url.hash = '';
    if (on) url.searchParams.set('vo', 'sum'); else url.searchParams.delete('vo');
    history.replaceState(null, '', url);

    // 2つのボタンの見た目と、JS が無いとき・新しいタブで開いたとき用のリンク先（もう一度押したら戻る URL）
    toggles.forEach((t) => {
      t.classList.toggle('is-on', on);
      t.setAttribute('aria-checked', String(on));
      t.querySelector('.icon').textContent = on ? 'check_box' : 'check_box_outline_blank';
      const next = new URL(url);
      if (on) next.searchParams.delete('vo'); else next.searchParams.set('vo', 'sum');
      next.hash = new URL(t.href).hash;
      t.href = next.href;
    });

    // 絞り込みフォームの <input type="hidden" name="vo">
    const form = document.querySelector('form.stats-filter');
    let input = form?.querySelector('input[name="vo"]');
    if (on && form && !input) {
      input = Object.assign(document.createElement('input'), { type: 'hidden', name: 'vo', value: 'sum' });
      form.append(input);
    } else if (!on && input) {
      input.remove();
    }
  }));
}

/* ---------------------------------------------------------------------
 * 絞り込み検索: 入力した文字を含まない行（カード）を隠す
 *   <input data-filter=".member-row"> → .member-row の data-text を見て絞る
 * ------------------------------------------------------------------- */
function setupFilter() {
  document.querySelectorAll('[data-filter]').forEach((input) => {
    const items = document.querySelectorAll(input.dataset.filter);
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      const shown = [];
      items.forEach((el) => {
        const text = (el.dataset.text ? [el.dataset.text, el.dataset.kana, el.dataset.alias].filter(Boolean).join(' ') : el.textContent).toLowerCase(); // 名前に加えて、ふりがな・別称（あれば）でも絞る
        const hide = q !== '' && !text.includes(q);
        if (el.hidden && !hide) shown.push(el); // 隠れていたのが出てきたものだけ動かす
        el.hidden = hide;
      });
      animateIn(shown, 200);
    });
  });
}

/* ---------------------------------------------------------------------
 * カードなどを上から順にふわっと出す（年度スロットの切り替え・並び替えボタンで共通）
 *   画面の外の分まで動かすと遅れて見えるので、見えている所だけ。動きを減らす設定の人には何もしない
 *   連続で切り替えたときは、前のアニメーションを止めてから出し直す（重なってチラつかないように）
 * ------------------------------------------------------------------- */
function animateIn(elements, duration = 240) {
  if (reduceMotion) return;
  [...elements]
    .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().top < window.innerHeight)
    .forEach((el, i) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration, delay: Math.min(i, 12) * 25, easing: 'ease-out', fill: 'backwards' });
    });
}

/* ---------------------------------------------------------------------
 * スロット: リールを縦にドラッグして1つ選ぶ部品（年度スロット・学年スロットで共通）
 *   上にドラッグ → 次の段へ / 下にドラッグ → 前の段へ
 *   ホイール・↑↓キー・上下の段のタップでも1つずつ動く
 *   最初は .is-current が付いた段（無ければ先頭）を選ぶ
 *   選ぶたびに onSelect(value, changed) を呼ぶ（changed = 前と違う段になったか。最初の1回は false）
 * ------------------------------------------------------------------- */
function makeSlot(slot, onSelect) {
  const reel = slot.querySelector('.year-slot__reel');
  const items = [...reel.children];
  const max = items.length - 1;
  let index = Math.max(0, items.findIndex((el) => el.classList.contains('is-current')));

  const clamp = (n) => Math.max(0, Math.min(max, n));
  const slim = slot.classList.contains('year-slot--slim');
  // 1段の高さと、0番目を真ん中の段に置くためのずらし量（窓は3段ぶんの高さ）
  const itemH = () => items[0].offsetHeight;
  const top = () => (slot.clientHeight - itemH()) / 2;
  const move = (px) => { reel.style.transform = `translateY(${top() + px}px)`; };

  const select = (i, first = false) => {
    const before = index;
    index = clamp(i);
    // 最初の1回（読み込み直後）はアニメーションなしでその段に置く（集計で送信したあと、上から回って見えないように）
    reel.classList.toggle('is-dragging', first);
    move(-index * itemH());
    if (first) { reel.offsetHeight; reel.classList.remove('is-dragging'); }
    items.forEach((el, n) => el.classList.toggle('is-current', n === index));
    const value = items[index].dataset.value;
    slot.setAttribute('aria-valuetext', items[index].textContent);
    slot.classList.toggle('is-filtered', value !== '');
    onSelect(value, !first && index !== before);
  };

  // ---- タップで開くプルダウン（独自デザイン）: body 直下に固定位置で出す（スロットの overflow で切れないように） ----
  let menu = null;
  const closeMenu = () => {
    if (!menu) return;
    menu.remove();
    menu = null;
    document.removeEventListener('pointerdown', outside, true);
    removeEventListener('scroll', onScroll, true);
    removeEventListener('resize', closeMenu);
  };
  const onScroll = (e) => { if (!menu?.contains(e.target)) closeMenu(); };
  const outside = (e) => { if (!menu.contains(e.target) && !slot.contains(e.target)) closeMenu(); };
  const openMenu = () => {
    if (menu) { closeMenu(); return; }
    menu = document.createElement('div');
    menu.className = 'slot-menu';
    menu.setAttribute('role', 'listbox');
    items.forEach((el, n) => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = 'slot-menu__item' + (n === index ? ' is-current' : '');
      opt.setAttribute('role', 'option');
      opt.textContent = el.dataset.label || el.textContent.trim();
      opt.addEventListener('click', () => { closeMenu(); select(n); slot.focus(); });
      menu.append(opt);
    });
    document.body.append(menu);
    const r = slot.getBoundingClientRect();
    const below = innerHeight - r.bottom - 8;
    menu.style.minWidth = `${r.width}px`;
    menu.style.left = `${Math.min(r.left, innerWidth - menu.offsetWidth - 8)}px`;
    if (below < Math.min(menu.offsetHeight, 200) && r.top > below) {
      menu.style.bottom = `${innerHeight - r.top + 4}px`;
      menu.style.maxHeight = `${Math.min(r.top - 12, 340)}px`;
    } else {
      menu.style.top = `${r.bottom + 4}px`;
      menu.style.maxHeight = `${Math.min(below, 340)}px`;
    }
    menu.querySelector('.is-current')?.scrollIntoView({ block: 'center' });
    document.addEventListener('pointerdown', outside, true);
    addEventListener('scroll', onScroll, true);
    addEventListener('resize', closeMenu);
  };

  // ---- ドラッグ（マウスもタッチも pointer イベントでまとめて扱う） ----
  let startY = null;
  let dy = 0;
  slot.addEventListener('pointerdown', (e) => {
    closeMenu();
    startY = e.clientY;
    dy = 0;
    slot.setPointerCapture(e.pointerId);
    reel.classList.add('is-dragging');
  });
  slot.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    dy = e.clientY - startY;
    const h = itemH();
    let pos = -index * h + dy;
    // 端より先はゴムのように 1/3 しか動かない
    const min = -max * h;
    if (pos > 0) pos /= 3;
    if (pos < min) pos = min + (pos - min) / 3;
    move(pos);
  });
  const end = (e) => {
    if (startY === null) return;
    startY = null;
    const h = itemH();
    if (Math.abs(dy) < 4) {
      // ほぼ動いていない = タップ → プルダウンを開く（.year-slot--slim はプルダウンなしで次の段へ。最後の次は最初）
      if (slim) { select(index === max ? 0 : index + 1); return; }
      select(index);
      openMenu();
    } else {
      select(Math.round(index - dy / h));
    }
  };
  slot.addEventListener('pointerup', end);
  slot.addEventListener('pointercancel', end);

  // ---- ホイール（連続で回りすぎないよう 120ms に1回） ----
  let wheelAt = 0;
  slot.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now - wheelAt < 120 || e.deltaY === 0) return;
    wheelAt = now;
    select(index + Math.sign(e.deltaY));
  }, { passive: false });

  slot.addEventListener('keydown', (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (step) { e.preventDefault(); select(index + step); }
    if (e.key === 'Home') { e.preventDefault(); select(0); }
    if (e.key === 'End') { e.preventDefault(); select(max); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (slim) select(index === max ? 0 : index + 1); else openMenu(); }
    if (e.key === 'Escape') closeMenu();
  });

  select(index, true);

  // ---- 非表示（display: none）だったスロットが表示されたとき、位置を測り直す ----
  //   集計の絞り込みは、タブを切り替えるまで スロットが display: none（CSS の [data-show-when]）。
  //   非表示のあいだは高さが 0 なので、上の select(index, true) は「高さ 0」で位置を計算してしまい、
  //   表示された瞬間に今の年度が真ん中からズレる。
  //   → ResizeObserver（要素の大きさの変化を教えてくれるブラウザ標準の API）で、
  //     高さが 0 → 表示サイズに変わったら、もう一度 select(index, true) で置き直す。
  //   ResizeObserver はレイアウト計算のあと・画面に描く前に呼ばれるので、ズレた状態は一瞬も見えない
  if (typeof ResizeObserver !== 'undefined') {
    let lastH = slot.clientHeight;
    new ResizeObserver(() => {
      const h = slot.clientHeight;
      const shown = lastH === 0 && h > 0; // 非表示 → 表示 になった瞬間だけ
      lastH = h;
      if (shown) select(index, true);
    }).observe(slot);
  }

  // 隠れていた（高さ 0 の）スロットを出したときに、位置を測り直すための関数を返す（学年絞り込み用。上の ResizeObserver とは別に残す）
  return () => select(index, true);
}

/* ---------------------------------------------------------------------
 * 年度スロット（ライブ一覧・メンバーの出演履歴）
 *   上にドラッグ → 古い年度へ / 下にドラッグ → 新しい年度（先頭は「すべて」）
 *   選んだ年度以外の <section data-year> を隠し、残った年度の見出しとカードをふわっと出す（animateIn）
 *   data-year-slot="セレクタ" なら、それに当たる要素を隠す（メンバーの出演履歴: section[data-history-year]）
 * ------------------------------------------------------------------- */
function setupYearSlot() {
  const slot = document.querySelector('[data-year-slot]');
  if (!slot) return;
  const sections = document.querySelectorAll(slot.dataset.yearSlot || 'section[data-year]');
  // 横に検索バーがあれば（ライブ一覧・メンバーの出演履歴）、縦横の比率はそのままで検索バーの高さに合わせて縮める
  const search = slot.parentElement.querySelector('.search');
  if (search && slot.classList.contains('year-slot--live')) {
    // ライブ一覧: 縮めずに、高さだけ検索バーに合わせる（1段 = 高さの半分。幅と文字は CSS）
    const h = search.offsetHeight;
    slot.style.height = `${h}px`;
    slot.querySelectorAll('.year-slot__item').forEach((el) => { el.style.height = `${h / 2}px`; });
  } else if (search) {
    slot.style.zoom = search.offsetHeight / slot.offsetHeight;
  }
  // 選んだ年度をタブの間だけ覚え、戻る（ブラウザ・端末・戻るボタン・パンくず）・再読み込みで来たときだけ同じ年度で開く。
  // ナビゲーションバーなど普通のリンクで来たときは「すべて」から
  const key = `year-slot:${location.pathname}${location.search}`;
  const nav = performance.getEntriesByType?.('navigation')[0]?.type;
  let saved = null;
  try {
    const fab = sessionStorage.getItem('back-fab') !== null;
    sessionStorage.removeItem('back-fab');
    if (fab || nav === 'back_forward' || nav === 'reload') saved = sessionStorage.getItem(key);
  } catch { /* 覚えられないだけ */ }
  const savedItem = saved !== null && [...slot.querySelectorAll('.year-slot__item')].find((el) => el.dataset.value === saved);
  if (savedItem) {
    slot.querySelectorAll('.year-slot__item.is-current').forEach((el) => el.classList.remove('is-current'));
    savedItem.classList.add('is-current');
  }
  makeSlot(slot, (value, changed) => {
    try { sessionStorage.setItem(key, value); } catch { /* 覚えられないだけ */ }
    sections.forEach((sec) => { sec.hidden = value !== '' && (sec.dataset.year || sec.dataset.historyYear) !== value; });
    // 年度が変わったときだけ動かす（端でさらに回した・真ん中をタップした、では動かさない）
    //   見出し（h2 / h3）→ カード（ライブ一覧は .grid の中、出演履歴は <ol> の <li>）の順
    if (changed) {
      animateIn([...sections].filter((sec) => !sec.hidden)
        .flatMap((sec) => [...sec.querySelectorAll(':scope > :is(h2, h3), .grid > *, ol > li')]));
    }
  });
}

/* フォームを送る（ページを読み直す）けど、今のスクロール位置は保つ（集計の絞り込み）。戻すのは setupSmallThings */
function submitKeepScroll(form) {
  if (form.hasAttribute('data-live')) return liveFilter(form); // メンバーページ: ページ移動なし
  // 目印: 絞り込み（sticky）の下に見えている最初の見出し。その画面上の位置も覚える
  const under = form.getBoundingClientRect().bottom;
  const anchor = keepScrollAnchors().find((el) => el.getBoundingClientRect().bottom > under);
  const data = { path: location.pathname, y: scrollY };
  if (anchor) Object.assign(data, { key: keepScrollKey(anchor), top: anchor.getBoundingClientRect().top });
  try { sessionStorage.setItem('keep-scroll', JSON.stringify(data)); } catch { /* 保てないだけ */ }
  form.submit();
}
/* メンバーページの絞り込み（data-live）: ページを移動せず、読み直した HTML から上の数字・楽器と右の集計カードだけ差し替える。
 *   応答が速いとちらつくので、読み込み中に薄くするのは 150ms たっても返らないときだけ（.is-updating）。
 *   差し替えは View Transitions で古い表示と新しい表示をクロスフェード（対応していない・動きを減らす設定のときは animateIn）。失敗したら今まで通り送信 */
let liveFilterCtl = null;
async function liveFilter(form) {
  liveFilterCtl?.abort();
  const ctl = liveFilterCtl = new AbortController();
  const query = `?${new URLSearchParams(new FormData(form))}`;
  const targets = () => document.querySelectorAll('.hero dl.stats, .hero .partbar, .split aside > :not(.stats-filter)');
  const dimTimer = setTimeout(() => targets().forEach((el) => el.classList.add('is-updating')), 150);
  try {
    const res = await fetch(location.pathname + query, { signal: ctl.signal, credentials: 'same-origin' });
    if (!res.ok) throw new Error(String(res.status));
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const newHero = doc.querySelector('.hero');
    const newAside = doc.querySelector('.split aside');
    if (!document.querySelector('.hero') || !newHero || !document.querySelector('.split aside') || !newAside) throw new Error('no target');
    const swap = () => {
      const aside = document.querySelector('.split aside');
      document.querySelector('.hero').replaceWith(document.importNode(newHero, true));
      aside.querySelectorAll(':scope > :not(.stats-filter)').forEach((el) => el.remove());
      newAside.querySelectorAll(':scope > :not(.stats-filter)').forEach((el) => aside.append(document.importNode(el, true)));
      window.setupPartnerBox?.(); // app_album.js
      targets().forEach((el) => el.classList.remove('is-updating'));
    };
    history.replaceState(null, '', location.pathname + query);
    if (document.startViewTransition && !reduceMotion) {
      document.documentElement.classList.add('live-vt');
      try { await document.startViewTransition(swap).finished; } finally { document.documentElement.classList.remove('live-vt'); }
    } else {
      swap();
      animateIn(document.querySelectorAll('.hero dl.stats > div, .hero .partbar, .split aside > *'));
    }
  } catch (e) {
    if (e.name === 'AbortError') return; // 続けて変えたので、新しい方に任せる
    form.submit();
  } finally {
    clearTimeout(dimTimer);
    if (liveFilterCtl === ctl) targets().forEach((el) => el.classList.remove('is-updating'));
  }
}
const keepScrollAnchors = () => [...document.querySelectorAll('main .section-title, main .table-card')];
const keepScrollKey = (el) => (el.matches('.table-card') ? 'table' : el.textContent.trim());

/* ---------------------------------------------------------------------
 * フォームの中のスロット（集計の学年別）: data-slot-input
 *   回したら、中の hidden input に選んだ値を入れてフォームを送信する
 * ------------------------------------------------------------------- */
function setupSlotInput() {
  document.querySelectorAll('[data-slot-input]').forEach((slot) => {
    const input = slot.querySelector('input[type="hidden"]');
    makeSlot(slot, (value, changed) => {
      input.value = value;
      if (changed) submitKeepScroll(input.form);
    });
  });
}

/* ---------------------------------------------------------------------
 * 学年の絞り込み（メンバー一覧）: タブ（全学年 / 上下3学年 / 学年別）+ 学年別のときだけ出る学年スロット
 *   今の絞り込みの値: '' = 全学年 / 'near' = 上下3学年（タブの data-min〜data-max の入学年度）/ 入学年度 / 'none' = 入学年度が不明
 *   行（tr[data-entry]）は .is-grade-hidden で隠す（hidden は名前検索が使うので、ぶつからないよう別にする）
 *   切り替えたら:
 *     ・# の順位を、見えている人の中で付け直す（data-score の多い順。同じなら同じ順位。出演なしの人は —）
 *     ・上の「出演者」「登録」の人数を数え直す
 *     ・URL（?who=&entry=）に今の学年を入れる（再読み込みで戻らないように）
 * ------------------------------------------------------------------- */
function setupGradeSlot() {
  const box = document.querySelector('[data-grade-filter]');
  if (!box) return;
  const slot = box.querySelector('[data-grade-slot]');
  const radios = [...box.querySelectorAll('input[name="who"]')];
  const rows = [...document.querySelectorAll('tr[data-entry]')];
  const table = document.querySelector('[data-grade-table]');
  const empty = document.querySelector('[data-grade-empty]');
  const count = (name) => document.querySelector(`[data-grade-count="${name}"]`);
  const hideRetired = box.querySelector('[data-hide-retired]'); // 退会した人がいないときは出ていない（null）
  let slotValue = '';

  const apply = (changed) => {
    const radio = radios.find((r) => r.checked) || radios[0];
    const who = radio.value;
    box.classList.toggle('is-grade', who === 'grade'); // 学年スロットを出す（CSS の .grade-slot-wrap がアニメーションで広がる）
    const match = (entry) => {
      if (who === 'all') return true;
      // 上下3学年・現役・卒業生: 入学年度が data-min 〜 data-max の人（無い側は制限なし）。入学年度が不明な人は出さない
      if (who !== 'grade') {
        const { min, max } = radio.dataset;
        return entry !== '' && (min === undefined || +entry >= +min) && (max === undefined || +entry <= +max);
      }
      return slotValue === 'none' ? entry === '' : entry === slotValue;
    };
    const retiredOff = hideRetired && hideRetired.checked;
    rows.forEach((tr) => tr.classList.toggle('is-grade-hidden',
      !match(tr.dataset.entry) || (retiredOff && 'retired' in tr.dataset)));
    const shown = rows.filter((tr) => !tr.classList.contains('is-grade-hidden'));

    // 順位 = 自分より data-score が多い人の数 + 1（出演なしの人は —）
    const played = shown.filter((tr) => +tr.dataset.bands > 0).map((tr) => +tr.dataset.score);
    const ranking = !!document.querySelector('.table--members.is-ranking');
    shown.forEach((tr) => {
      const n = +tr.dataset.score;
      // # に順位を出すのはランキングの並びのときだけ（それ以外は空）。
      //   左端の # と、スマホで右端に出す # の2つがある
      const rank = !ranking ? '' : +tr.dataset.bands > 0 ? played.filter((m) => m > n).length + 1 : '—';
      tr.querySelectorAll('[data-rank]').forEach((cell) => { cell.textContent = rank; });
    });
    if (count('played')) count('played').textContent = played.length;
    if (count('all')) count('all').textContent = shown.length;
    if (table) table.hidden = shown.length === 0;
    if (empty) empty.hidden = shown.length > 0;

    // URL と並べ替えリンクに今の学年を入れる
    const setParams = (params) => {
      params.delete('who');
      params.delete('entry');
      params.set('who', who); // 全学年も書く（書かないと、再読み込みで最初のタブ = 現役の人は「現役」に戻ってしまう）
      if (who === 'grade') params.set('entry', slotValue);
      // 退会した人を表示する（チェックを外した）ときだけ書く。初期値は「隠す」
      params.delete('retired');
      if (hideRetired && !hideRetired.checked) params.set('retired', 'show');
    };
    const url = new URL(location.href);
    setParams(url.searchParams);
    history.replaceState(history.state, '', url);

    if (changed) animateIn(shown);
  };

  // スロットは最初の1回（changed = false）で今の段を覚えるだけ。そのあと回したら絞り込み直す
  const refreshSlot = slot ? makeSlot(slot, (value, changed) => {
    slotValue = value;
    if (changed) apply(true);
  }) : () => {};
  radios.forEach((r) => r.addEventListener('change', () => {
    // 学年別にしたときは、隠れていて高さ 0 だったスロットの位置を測り直す
    if (r.value === 'grade') refreshSlot();
    apply(true);
  }));
  hideRetired?.addEventListener('change', () => apply(true));
  // 見出しで並べ替えたら（setupClientSort）: 出演・ライブ・トリならその列の順位を # に出す。ほかは # を空にする
  const membersTable = document.querySelector('.table--members');
  membersTable?.addEventListener('client-sort', (e) => {
    const col = ['bands', 'lives', 'headliners'].includes(e.detail.sort) ? e.detail.sort : '';
    // 順位の列（スマホは順位を出すときだけ幅を取る）が出入りするとき、残りの列は横に滑り、順位は左から流れてくる
    const ranking = !!col;
    if (ranking !== membersTable.classList.contains('is-ranking')) {
      const card = membersTable.closest('.table-card');
      // 見出しは中身だけ動かす（灰色の背景はその場に残す）。順位の列は除く
      const shown = () => [...membersTable.rows].filter((r) => r.offsetParent)
        .flatMap((r) => [...r.cells].slice(1).flatMap((c) => (c.tagName === 'TH' ? [...c.children] : [c]))).filter((c) => c.offsetParent);
      card?.classList.add('is-sliding');
      motion.flip({ items: shown, change: () => membersTable.classList.toggle('is-ranking', ranking), enter: false, axis: 'x' });
      if (ranking) motion.slide([...membersTable.querySelectorAll('tbody tr > :first-child')].filter((c) => c.offsetParent), { x: -16, stagger: 0 });
      setTimeout(() => card?.classList.remove('is-sliding'), motion.ms('--t-slow') + 50);
    }
    const head = membersTable.querySelector('[data-rank-head]');
    if (head) head.textContent = col ? '#' : '';
    const prop = 'score' + (col || 'bands').replace(/^./, (c) => c.toUpperCase());
    rows.forEach((tr) => { tr.dataset.score = tr.dataset[prop]; });
    apply(false);
  });
  apply(false);
}

/* ---------------------------------------------------------------------
 * メンバー一覧のスマホ用タブ（[data-member-view]）: 楽器・アルバム・出演数のどれを表に出すかを切り替える
 *   table[data-view] を書き換えるだけ。どの列を隠すかは app.css（.table--members[data-view=…]）が決める。切り替えは横に流れる動き（motion.slide の x）
 *   見出しで出演・ライブ・トリに並べ替えたら、出演数に切り替える（並べた数字が見えるように）
 * ------------------------------------------------------------------- */
function setupMemberView() {
  const bar = document.querySelector('[data-member-view]');
  const table = document.querySelector('.table--members');
  if (!bar || !table) return;
  const tabs = [...bar.querySelectorAll('[data-view]')];
  const card = table.closest('.table-card');
  const COLS = { inst: '.col-inst', album: '.col-album', count: '.col-count' };
  // その列の動かす要素。本文はセルそのもの、見出しは中身だけ（見出しの背景はその場に残す）。隠れている行は動かさない
  const parts = (view) => [...table.querySelectorAll(`tbody ${COLS[view]}, thead ${COLS[view]} > *`)];
  const cells = (view) => parts(view).filter((c) => c.offsetParent);
  const rowCells = () => [...table.tBodies[0].rows].filter((tr) => tr.offsetParent).flatMap((tr) => [...tr.cells].slice(0, 3)).filter((c) => c.offsetParent); // どの切り替えでも出ている列（順位・名前・入学。順位が隠れているときは除く）
  const mark = (view) => tabs.forEach((t) => {
    const on = t.dataset.view === view;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  // 名前を1行に収める。入らなければ文字を小さくし（data-fit 1・2）、それでも入らなければ折り返す（3）。アルバムは折り返す。実際の幅を測って決める
  const narrow = matchMedia('(max-width: 600px)');
  const over = (td) => td.scrollWidth > td.clientWidth;
  const fit = () => {
    const tds = [...table.tBodies[0].rows].map((tr) => tr.cells[1]).filter((td) => td && td.offsetParent);
    tds.forEach((td) => td.removeAttribute('data-fit'));
    if (!narrow.matches || table.dataset.view === 'album') return;
    let rest = tds.filter(over);
    [1, 2].forEach((n) => { rest.forEach((td) => { td.dataset.fit = n; }); rest = rest.filter(over); });
    rest.forEach((td) => { td.dataset.fit = 3; });
  };
  let fitting = 0;
  const refit = () => { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(fit); };
  new ResizeObserver(refit).observe(table.tHead.rows[0].cells[1]); // 名前の列の幅が変わるとき（画面の向き・順位の出入り・列の切り替え）
  new MutationObserver(refit).observe(table.tBodies[0], { attributes: true, subtree: true, attributeFilter: ['class', 'hidden', 'style'] }); // 絞り込みで行が出てきたとき
  document.fonts?.ready.then(refit);
  let seq = 0;
  // 切り替えるとき、今の列が横に流れて消え、次の列が同じ向きから流れてくる（右のタブへ = 左へ流れる）
  const show = async (view) => {
    const from = table.dataset.view;
    const mine = ++seq;
    mark(view);
    Object.keys(COLS).forEach((v) => parts(v).forEach((c) => motion.settle(c))); // 途中の動きを止める（今の列に戻すときも）
    if (view === from) { card?.classList.remove('is-sliding'); return; }
    const dir = tabs.findIndex((t) => t.dataset.view === view) > tabs.findIndex((t) => t.dataset.view === from) ? 1 : -1;
    const far = 24;
    card?.classList.add('is-sliding'); // 流れている間、カードの外にはみ出して横スクロールが出ないように
    const old = cells(from);
    // 行の高さが変わるのはアルバムの出入りだけ。その2つのときだけ、下の行を軽く滑らせる（測る数が多いので、要らないときは測らない）
    const heightChanges = from === 'album' || view === 'album';
    const stay = heightChanges ? rowCells() : []; // どの切り替えでも出ている列。出入りしないので、先に1回だけ集める
    await motion.slide(old, { x: -dir * far, out: true, stagger: 0, duration: motion.ms('--t-fast', .6) });
    if (mine !== seq) return; // 続けて押されたら、最後に押した切り替えだけ進める
    const change = () => { table.dataset.view = view; old.forEach((c) => motion.settle(c)); fit(); };
    if (heightChanges) motion.flip({ items: () => stay, change, enter: false, axis: 'xy', duration: motion.ms('--t-base') }); // 名前の幅も変わるので、入学は横にも滑る
    else change();
    await motion.slide(cells(view), { x: dir * far, stagger: 0, duration: motion.ms('--t-base') });
    if (mine === seq) card?.classList.remove('is-sliding');
  };
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.view)));
  table.addEventListener('client-sort', (e) => {
    if (['bands', 'lives', 'headliners'].includes(e.detail.sort)) show('count');
  });
}

/* ---------------------------------------------------------------------
 * 再読み込みなしで並べ替える表（table[data-client-sort]。ユーザー管理・メンバー・アーティスト・マスター管理）
 *   並び方ごとの行の位置は PHP が計算して tr[data-pos] に入れてある（lib/bootstrap.php の sort_positions）。
 *   JS は比べ方を持たず、その番号の順に行を並べ直すだけ（開いたときの PHP の並びと必ず同じになる）
 *   見出しの button[data-sort=列][data-sort-first=最初の向き] を押すたびに 最初の向き → 逆の向き
 *     table[data-sort-clear] なら、その次で解除（いつもの並び = data-pos の '' ）
 *   並べ替えたら URL を ?sort=&dir= に書き換える（再読み込み・共有しても同じ並び。PHP が同じ GET で並べる）
 *     table[data-sort-save=URL] なら、そこにも ?sort=&dir= を送ってサーバーに覚えてもらう（マスター管理）
 *   並べ替えたら table に client-sort イベントを出す（メンバー一覧の # の付け直しが聞いている）
 * ------------------------------------------------------------------- */
function setupClientSort() {
  // form[data-keep-query]: 別のページに送るフォームにも今の並び順（URL の ?…）を付けて、処理のあと同じ並びで戻れるように
  document.querySelectorAll('form[data-keep-query]').forEach((form) => {
    const base = form.getAttribute('action');
    form.addEventListener('submit', () => { form.action = base + location.search; });
  });
  document.querySelectorAll('table[data-client-sort]').forEach((table) => {
    const tbody = table.tBodies[0];
    const pos = new Map([...tbody.rows].map((tr) => [tr, JSON.parse(tr.dataset.pos)]));
    const btns = [...table.querySelectorAll('button[data-sort]')];
    let sort = table.dataset.sortCurrent || '';
    let dir = table.dataset.dirCurrent || '';
    btns.forEach((btn) => btn.addEventListener('click', () => {
      const col = btn.dataset.sort;
      const first = btn.dataset.sortFirst || 'asc';
      const flip = first === 'asc' ? 'desc' : 'asc';
      if (sort !== col) [sort, dir] = [col, first];
      else if (dir === first) dir = flip;
      else if ('sortClear' in table.dataset) [sort, dir] = ['', ''];
      else dir = first;

      const key = sort ? `${sort}:${dir}` : '';
      const rows = [...pos.keys()].sort((a, b) => pos.get(a)[key] - pos.get(b)[key]);
      tbody.append(...rows);
      btns.forEach((b) => {
        const th = b.closest('th');
        const on = b.dataset.sort === sort;
        if (on) th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
        b.querySelector('.sortable__arrow').textContent = on ? (dir === 'asc' ? '▲' : '▼') : '';
      });

      const url = new URL(location.href);
      ['sort', 'dir'].forEach((k) => url.searchParams.delete(k));
      if (sort) {
        url.searchParams.set('sort', sort);
        url.searchParams.set('dir', dir);
      }
      history.replaceState(history.state, '', url);
      if (table.dataset.sortSave && sort) {
        fetch(`${table.dataset.sortSave}&sort=${encodeURIComponent(sort)}&dir=${dir}`, { credentials: 'same-origin' });
      }
      table.dispatchEvent(new CustomEvent('client-sort', { bubbles: true, detail: { sort, dir } }));
      animateIn(rows, 120);
    }));
  });
}

/* ---------------------------------------------------------------------
 * 並び替えボタン: 押すたびに新しい順 ⇔ 古い順（メンバーの出演履歴・ライブ一覧）
 *   <button data-sort-toggle="#history-list"> → その中の年度 section と、各 <ol> の <li> の順番を逆にする
 *   data-sort-items=".grid" なら、<ol> の代わりにそれの中身を逆にする（ライブ一覧の年度ごとのカード）
 *   append は「今ある要素を最後に移動する」ので、逆順に append し直せば並びが逆になる（作り直さない）
 *   並べ替えたら、見えているカードを上から順にふわっと出す（どこが動いたか分かるように）
 * ------------------------------------------------------------------- */
/* ---------------------------------------------------------------------
 * 楽器フィルター（lib/repository.php の inst_filter）
 *   data-inst-items があれば、その行を data-insts で隠す（メンバー一覧）
 *   無ければ出演履歴: バンド → 日のカード → 年度 の順に、残るものが無ければ隠す
 *   メニューは body に移して position: fixed（表の横スクロールの枠で切れない・translate の親の中だと fixed がずれるため）
 * ------------------------------------------------------------------- */
function setupInstFilter() {
  document.querySelectorAll('[data-inst-filter]').forEach((box) => {
    const list = document.querySelector(box.dataset.instFilter);
    const btn = box.querySelector('.inst-filter__btn');
    const menu = box.querySelector('.inst-filter__menu');
    if (!list) return;
    const funnel = btn.innerHTML;
    document.body.append(menu);
    const open = (on) => {
      menu.hidden = !on;
      btn.setAttribute('aria-expanded', String(on));
      if (!on) return;
      const r = btn.getBoundingClientRect();
      menu.style.top = `${r.bottom + 4}px`;
      menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    };
    const has = (el, inst) => (el.dataset.insts || '').split(' ').includes(inst);
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(menu.hidden); });
    document.addEventListener('click', (e) => { if (!box.contains(e.target) && !menu.contains(e.target)) open(false); });
    window.addEventListener('scroll', () => open(false), { passive: true, capture: true });
    menu.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-inst]');
      if (!opt) return;
      const inst = opt.dataset.inst;
      btn.innerHTML = inst ? opt.innerHTML : funnel;
      btn.classList.toggle('is-active', !!inst);
      if (box.dataset.instItems) {
        list.querySelectorAll(box.dataset.instItems).forEach((row) => {
          row.classList.toggle('is-inst-hidden', !!inst && !has(row, inst));
        });
      } else {
        list.querySelectorAll('.history__band').forEach((b) => { b.hidden = !!inst && !has(b, inst); });
        list.querySelectorAll('.history__item').forEach((d) => {
          d.classList.toggle('is-inst-hidden', !d.querySelector('.history__band:not([hidden])'));
        });
        list.querySelectorAll('section').forEach((y) => {
          y.classList.toggle('is-inst-hidden', !y.querySelector('.history__item:not(.is-inst-hidden)'));
        });
      }
      // 絞り込み後の一覧をふわっと出す（動きを減らす設定なら出さない）
      if (!reduceMotion) {
        list.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
      }
      open(false);
    });
  });
}

function setupSortToggle() {
  document.querySelectorAll('[data-sort-toggle]').forEach((btn) => {
    const list = document.querySelector(btn.dataset.sortToggle);
    if (!list) return;
    const itemsSel = btn.dataset.sortItems || 'ol';
    const reverse = (parent) => [...parent.children].reverse().forEach((el) => parent.append(el));
    btn.addEventListener('click', () => {
      reverse(list);
      list.querySelectorAll(itemsSel).forEach(reverse);
      const asc = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(asc));
      btn.textContent = asc ? '古い順 ↑' : '新しい順 ↓';
      animateIn(list.querySelectorAll(`:scope > * > :is(h2, h3), ${itemsSel} > *`)); // 年度の見出しとカードを、上から順に
    });
  });
}

/* ---------------------------------------------------------------------
 * ライブ詳細の日程タブ
 *   URL の #day-12 を見て、その日程だけ表示する（リンクで直接その日を開ける）
 * ------------------------------------------------------------------- */
function setupTabs() {
  const tabs = document.querySelectorAll('a[data-tab][href^="#"]'); // a の #リンクに限る: TAB 譜（div[data-tab]）やツールのタブ（tools?tab=…）は対象外
  if (!tabs.length) return;

  const showDay = (hash) => {
    const target = hash && document.querySelector(hash);
    if (!target || !target.classList.contains('day')) return;
    document.querySelectorAll('.day').forEach((d) => { d.hidden = d !== target; });
    tabs.forEach((t) => t.classList.toggle('is-active', t.getAttribute('href') === '#' + target.id));
    // スマホで日程が4つ以上あるとタブのバーは横にスクロールする → 選んだタブがバーの外にあれば見える所まで動かす
    //   scrollIntoView だとページごと縦に動くことがあるので、バーの scrollLeft だけを変える
    const active = [...tabs].find((t) => t.classList.contains('is-active'));
    const bar = active && active.parentElement;
    if (bar && bar.scrollWidth > bar.clientWidth) {
      const left = active.offsetLeft - bar.offsetLeft;
      if (left < bar.scrollLeft) bar.scrollLeft = left - 8;
      else if (left + active.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = left + active.offsetWidth - bar.clientWidth + 8;
    }
  };

  // JS が動くときだけ2日目以降を隠す（動かなければ全日程が縦に並ぶ）
  document.querySelectorAll('.day[data-hidden]').forEach((d) => { d.hidden = true; });
  tabs.forEach((t) => t.addEventListener('click', (e) => {
    e.preventDefault(); // 本来の「#へジャンプ」を止める
    history.replaceState(null, '', t.getAttribute('href'));
    showDay(t.getAttribute('href'));
  }));
  showDay(location.hash);
}

/* ---------------------------------------------------------------------
 * ライブ詳細の縮小ボタン（[data-timeline-compact]）
 *   押すと全日程のタイムテーブル（.timeline）がバンド名だけになる（左の順番・時刻はそのまま。CSS: .timeline--compact）
 *   もう一度で元に戻る。選んだ状態は localStorage に覚える
 *   アニメーション: 切り替えの前後で各行（.slot）の高さを測り、前の高さ → 後の高さへ滑らせる
 *   （見えている日程の行だけ。動きを減らす設定の人には動かさない）
 * ------------------------------------------------------------------- */
function setupTimelineCompact() {
  const buttons = document.querySelectorAll('[data-timeline-compact]');
  if (!buttons.length) return;
  const KEY = 'timelineCompact';
  const apply = (on, animate = false) => {
    const slots = animate && !reduceMotion ? [...document.querySelectorAll('.timeline .slot')].filter((s) => s.offsetParent !== null) : [];
    // 行の高さと、行の上端から見たバンド名の位置（名前は中央へ飛ばずに、元の位置からスライドさせる）
    const measure = (s) => {
      const r = s.getBoundingClientRect();
      const n = s.querySelector('.slot__name');
      return { h: r.height, nameY: n ? n.getBoundingClientRect().top - r.top : 0 };
    };
    const before = slots.map(measure);
    document.querySelectorAll('.timeline').forEach((t) => t.classList.toggle('timeline--compact', on));
    slots.forEach((s, i) => {
      const after = measure(s);
      if (Math.abs(after.h - before[i].h) < 1) return; // 休憩の行など、高さが変わらないものは動かさない
      const opt = { duration: 280, easing: 'ease' };
      s.animate([{ height: before[i].h + 'px', overflow: 'hidden' }, { height: after.h + 'px', overflow: 'hidden' }], opt);
      const name = s.querySelector('.slot__name');
      const dy = before[i].nameY - after.nameY;
      if (name && Math.abs(dy) >= 1) name.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opt);
    });
    buttons.forEach((b) => {
      b.setAttribute('aria-pressed', String(on));
      const label = on ? '展開' : '縮小';
      b.setAttribute('aria-label', label);
      b.title = label;
      const icon = b.querySelector('.icon');
      if (icon) icon.textContent = on ? 'unfold_more' : 'unfold_less';
    });
  };
  buttons.forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    apply(on, true);
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* 覚えられなくても動く */ }
  }));
  try { apply(localStorage.getItem(KEY) === '1'); } catch (e) { /* 同上 */ }
}

/* ---------------------------------------------------------------------
 * ライブ詳細の MIX ボタン（[data-mix-filter]）
 *   押すと全日程のタイムテーブルが MIX のバンド（.slot--mix）だけになる（CSS: .timeline--mix）。もう一度で元に戻る
 * ------------------------------------------------------------------- */
function setupMixFilter() {
  const buttons = document.querySelectorAll('[data-mix-filter]');
  buttons.forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    document.querySelectorAll('.timeline').forEach((t) => t.classList.toggle('timeline--mix', on));
    buttons.forEach((x) => x.setAttribute('aria-pressed', String(on)));
  }));
}

/* ---------------------------------------------------------------------
 * ライブ一覧の「1ヶ月以上先を非表示」（input[data-hide-far="#一覧のid"]）
 *   チェックすると一覧に .hide-far が付いて、data-far のカードを CSS で隠す。状態は localStorage に覚える（最初はオン）
 * ------------------------------------------------------------------- */
function setupHideFar() {
  const box = document.querySelector('[data-hide-far]');
  const list = box && document.querySelector(box.dataset.hideFar);
  if (!list) return;
  const KEY = 'liveHideFar';
  const apply = (on) => { box.checked = on; list.classList.toggle('hide-far', on); };
  box.addEventListener('change', () => {
    apply(box.checked);
    // 解除したときは、出てきたカードをふわっと表示（検索・年度スロットと同じ animateIn）
    animateIn(box.checked ? [] : list.querySelectorAll('.live-card[data-far]'), 200);
    try { localStorage.setItem(KEY, box.checked ? '1' : '0'); } catch (e) { /* 覚えられなくても動く */ }
  });
  // 最初（覚えた値がないとき）はオン。外した人は '0' を覚えているのでオフのまま
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* 覚えが使えなければオン */ }
  apply(saved !== '0');
}

/* ---------------------------------------------------------------------
 * 横にはみ出す表（.table-scroll / 一覧の表のカード .table-card）をマウスでつかんで左右に動かす
 *   .table-card の中に .table-scroll がある画面では、はみ出すのは中の .table-scroll だけ
 *   （外のカードは scrollWidth <= clientWidth なので何もしない）
 *   入力欄・プルダウン・ボタンの上で押したときは、いつもどおり文字選択や操作をさせる。
 *   5px 以上動かしたら「ドラッグ」とみなし、離したときのクリックは無効にする（誤クリック防止）。
 *   スマホ（タッチ）は元々指でスクロールできるので、マウスのときだけ動かす。
 * ------------------------------------------------------------------- */
function setupDragScroll() {
  const boxes = [...document.querySelectorAll('.table-scroll, .table-card')];
  if (!boxes.length) return;

  // はみ出しているときだけ「つかめる」カーソルにする（列の追加や画面幅で変わるので毎回見直す）
  const markDraggable = () => boxes.forEach((box) => box.classList.toggle('is-draggable', box.scrollWidth > box.clientWidth));
  markDraggable();
  window.addEventListener('resize', markDraggable);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-add-roster-col], [data-add-tt-col]')) setTimeout(markDraggable); });

  boxes.forEach((box) => {
    let startX = 0;
    let startScroll = 0;
    let pressed = false;
    let moved = false;

    box.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target.closest('input, select, textarea, button, a, label')) return;
      if (box.scrollWidth <= box.clientWidth) return;
      pressed = true;
      moved = false;
      startX = e.clientX;
      startScroll = box.scrollLeft;
    });
    box.addEventListener('pointermove', (e) => {
      if (!pressed) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        box.classList.add('is-dragging');
        box.setPointerCapture(e.pointerId); // 表の外までマウスが出ても追いかける
        window.getSelection()?.removeAllRanges(); // 押した瞬間に始まった文字選択を消す
      }
      box.scrollLeft = startScroll - dx;
    });
    const release = () => {
      pressed = false;
      box.classList.remove('is-dragging');
      setTimeout(() => { moved = false; }); // 直後のクリックを捨て終わったら戻す
    };
    box.addEventListener('pointerup', release);
    box.addEventListener('pointercancel', release);
    // ドラッグの終わりに起きるクリックを捨てる（チェックボックスなどが勝手に切り替わらないように）
    box.addEventListener('click', (e) => {
      if (!moved) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  });
}
