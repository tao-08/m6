/*
 * 写真の振り分け（photo_sort.php）。
 * 撮影時刻（EXIF）を読み、タイムテーブルとのズレを推定してバンドに分ける。手で移した写真は固定し、残りの推定の手がかりにする。
 * バンドID -1 は「ライブの画像」（手で分けるだけ。自動では入れない）。
 * 時刻はすべて「その日の 0:00 からの分」。
 */
(() => {
  const LIVE = -1;                   // ライブの画像
  const DEFAULT_LEN = 20;           // 終了も次の開始も無いバンドの長さ
  const MIN_OFF = -30, MAX_OFF = 90; // 推定するズレの範囲（巻き30分〜押し90分）
  const SLACK = 10;                  // 枠の外でも、これ以内なら近いバンドに入れる

  /** JPEG の先頭部分から撮影日時を読む。無ければ null */
  function exifTime(buf) {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    for (let p = 2; p + 10 < v.byteLength;) {
      const marker = v.getUint16(p), len = v.getUint16(p + 2);
      if (marker === 0xffe1 && v.getUint32(p + 4) === 0x45786966) { // "Exif"
        const t = p + 10, le = v.getUint16(t) === 0x4949;
        const u16 = (o) => v.getUint16(t + o, le), u32 = (o) => v.getUint32(t + o, le);
        const find = (ifd, tag) => {
          for (let i = 0, n = u16(ifd); i < n; i++) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12;
          return null;
        };
        try {
          const sub = find(u32(4), 0x8769);
          const e = sub === null ? null : find(u32(sub + 8), 0x9003);
          if (e === null) return null;
          const s = String.fromCharCode(...new Uint8Array(buf, t + u32(e + 8), 19));
          const m = s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
          return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, min: +m[4] * 60 + +m[5] + +m[6] / 60 } : null;
        } catch { return null; } // 壊れた EXIF
      }
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
      p += 2 + len;
    }
    return null;
  }

  const toMin = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null);

  /**
   * @param bands  出演順の [{id, start, end}]（'HH:MM:SS' か null）
   * @param photos [{min, band}]。min = 撮影時刻（null 可）、band = 手で決めたバンドID（null = 未指定）
   * @return 写真と同じ並びのバンドID（分からなければ null）
   * ズレはバンドごとに持ち、枠に入る写真が多く、境目が写真の途切れに重なり、ズレの変化が少ない組み合わせを選ぶ（DP）
   */
  function assign(bands, photos) {
    const slots = [];
    bands.forEach((b, i) => {
      const s = toMin(b.start);
      if (s === null) return;
      const next = bands.slice(i + 1).map((n) => toMin(n.start)).find((x) => x !== null);
      slots.push({ id: b.id, s, e: toMin(b.end) ?? next ?? s + DEFAULT_LEN });
    });
    const result = photos.map((p) => p.band);
    const times = photos.filter((p) => p.min !== null).map((p) => p.min).sort((a, b) => a - b);
    if (!slots.length || !times.length) return result;

    // 写真がまばらなときは、間隔が空いていても交代とは限らないので、タイムテーブルを優先する
    const steps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
    const dense = steps.length > 0 && steps[steps.length >> 1] <= 3;
    const before = (t) => { // t より前の写真の枚数
      let lo = 0, hi = times.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m; }
      return lo;
    };
    const gapAt = (t) => { // t の前後で写真が途切れている長さ（分）。撮影の普通の間隔（2分）は数えない
      const lo = before(t);
      return lo === 0 || lo === times.length ? 0 : Math.max(0, Math.min(times[lo] - times[lo - 1], 7) - 2);
    };
    const offs = [];
    for (let o = MIN_OFF; o <= MAX_OFF; o++) offs.push(o);
    const score = (slot, off) => {
      const inside = before(slot.e + off) - before(slot.s + off);
      // 途切れの加点は写真がある枠だけ（撮っていないバンドが、途切れに引き寄せられないように）
      let n = inside + (inside && dense ? gapAt(slot.s + off) * 1.5 : 0) - Math.abs(off) * 0.001;
      for (const p of photos) { // 手で決めた写真は、そのバンドの枠に入るようにする
        if (p.band === slot.id && p.min !== null) n -= 100 * Math.max(0, slot.s + off - p.min, p.min - slot.e - off);
      }
      return n;
    };
    let best = offs.map((o) => score(slots[0], o));
    const back = [];
    for (let i = 1; i < slots.length; i++) {
      const from = [];
      best = offs.map((o, k) => {
        let top = -Infinity, at = 0;
        for (let j = 0; j < offs.length; j++) {
          const start = slots[i].s + o, prevEnd = slots[i - 1].e + offs[j];
          // 前のバンドの枠と重なる写真は、二重に数えないように引く
          const twice = prevEnd > start ? before(prevEnd) - before(start) : 0;
          const v = best[j] - Math.abs(j - k) * 0.15 - twice - Math.max(0, prevEnd - start) * 0.3;
          if (v > top) { top = v; at = j; }
        }
        from[k] = at;
        return top + score(slots[i], o);
      });
      back.push(from);
    }
    let k = best.indexOf(Math.max(...best));
    for (let i = slots.length - 1; i >= 0; i--) {
      slots[i].off = offs[k];
      if (i) k = back[i - 1][k];
    }
    photos.forEach((p, n) => {
      if (result[n] !== null || p.min === null) return;
      let top = SLACK;
      for (const s of slots) { // 重なったら後のバンド
        const d = Math.max(0, s.s + s.off - p.min, p.min - (s.e + s.off));
        if (d <= top) { top = d; result[n] = s.id; }
      }
    });
    return result;
  }

  /** n 枚から k 枚を均等な間隔で選ぶ添字 */
  const spread = (n, k) => new Set(Array.from({ length: Math.max(0, Math.min(n, k)) }, (_, i) => Math.floor(((i + 0.5) * n) / Math.min(n, k))));

  /**
   * 仕切りの位置（時刻。分）。th[i] = i 番目と i+1 番目のバンドの境目で、バンド i は th[i-1] 以上 th[i] 未満の写真。
   * assign の結果（写真ごとのバンドID）から、バンドが切り替わる所を写真の間の時刻にする。バンドの無い写真は直前のバンドに付ける
   */
  function toThresholds(ids, mins, assigned) {
    const order = new Map(ids.map((id, i) => [id, i]));
    let last = 0;
    const idx = assigned.map((id) => { if (order.has(id)) last = Math.max(last, order.get(id)); return last; });
    const mid = (n) => (n <= 0 ? (mins[0] ?? 0) - 0.01 : n >= mins.length ? mins[mins.length - 1] + 0.01 : (mins[n - 1] + mins[n]) / 2);
    let prev = -Infinity;
    return ids.slice(1).map((_, i) => (prev = Math.max(prev, mid(idx.filter((x) => x <= i).length))));
  }
  const bandAt = (th, min) => th.filter((t) => t <= min).length;

  if (typeof module !== 'undefined') module.exports = { exifTime, assign, spread, toThresholds, bandAt };
  if (typeof document === 'undefined') return;
  const root = document.querySelector('[data-photo-sort]');
  if (!root) return;

  // ダウンロードの選択（ライブ → バンド → 写真）。親のチェックは中をまとめて切り替える
  const dl = document.querySelector('[data-photo-dl]');
  if (dl) {
    const photosIn = (e) => [...e.querySelectorAll('[data-dl-photo]')];
    const checked = () => photosIn(dl).filter((c) => c.checked);
    dl.addEventListener('change', (e) => {
      if (e.target.matches('[data-dl-all]')) {
        photosIn(e.target.closest('[data-dl-group]')).forEach((c) => { c.checked = e.target.checked; });
      }
      dl.querySelectorAll('[data-dl-group]').forEach((g) => {
        const all = photosIn(g);
        const n = all.filter((c) => c.checked).length;
        const head = g.querySelector('[data-dl-all]');
        head.checked = n === all.length;
        head.indeterminate = n > 0 && n < all.length;
      });
      const n = checked().length;
      dl.querySelector('[data-dl-send]').disabled = !n;
      dl.querySelector('[data-dl-count]').textContent = n ? `${n}枚をダウンロード` : 'ダウンロード';
    });
    // 1項目にまとめて送る（チェックが1000を超えても、PHP の max_input_vars で切られない）
    dl.addEventListener('submit', () => { dl.querySelector('[data-dl-ids]').value = checked().map((c) => c.value).join(','); });
  }

  const days = JSON.parse(document.querySelector('[data-ps-days]').textContent);
  const max = +root.dataset.max;
  const liveMax = +root.dataset.liveMax;
  const liveOf = (p) => days.find((d) => d.id === p.day)?.live;
  const input = root.querySelector('[data-ps-files]');
  const note = root.querySelector('[data-ps-note]');
  const result = root.querySelector('[data-ps-result]');
  const send = root.querySelector('[data-ps-send]');
  // {file, url, date, min, day, band, pinned, keep(null = 自動), el}
  //   時刻があって pinned でない写真は、日程の「時刻の線」に載り、仕切りでバンドに分かれる。pinned は手で置いた写真（band = バンドID / LIVE / null = 取り除く）
  let photos = [];
  let sending = false;
  let activeDay = null; // 日程のタブで選んでいる日程
  let drag = null; // 動かしている仕切り {day, j}
  let dragPhoto = null;
  let pkSeq = 0;

  /** 写真の拡大（虫眼鏡）。アップロード前の写真も、ダウンロードの写真も、同じボタンで開く */
  const zoomButton = () => el('button', { type: 'button', className: 'ps-zoom-btn', ariaLabel: '拡大' }, el('span', { className: 'icon', ariaHidden: 'true' }, 'zoom_in'));
  let zoomDialog = null;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.ps-zoom-btn');
    if (!b) return;
    e.preventDefault();
    const img = b.closest('label').querySelector('img');
    if (!zoomDialog) {
      zoomDialog = el('dialog', { className: 'ps-zoom' }, el('img', { alt: '' }));
      zoomDialog.onclick = () => zoomDialog.close();
      document.body.append(zoomDialog);
    }
    zoomDialog.querySelector('img').src = img.dataset.full || img.src;
    zoomDialog.showModal();
  });
  const folds = new Map(); // 開け閉めを手で変えたセクション（作り直しても覚えておく）

  /** <details data-fold> の開け閉め。閉じる動きを見せるため、ブラウザ任せにせず自分で開け閉めする */
  document.addEventListener('click', (e) => {
    const head = e.target.closest('details[data-fold] > summary');
    if (!head || e.target.closest('input, label, button, a, select')) return; // 中の操作は開け閉めしない
    e.preventDefault();
    const d = head.parentElement;
    const body = d.querySelector(':scope > [data-fold-body]');
    if (d.dataset.busy) return;
    const open = !d.open;
    if (d.dataset.fold) folds.set(d.dataset.fold, open);
    d.dataset.busy = '1';
    if (open) {
      d.open = true;
      motion.enter(body).then(() => { delete d.dataset.busy; });
    } else {
      motion.leave(body).then(() => { d.open = false; motion.settle(body); delete d.dataset.busy; });
    }
  });

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };
  const clock = (m) => (m === null ? '' : `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`);
  const timeline = (day) => photos.filter((p) => p.day === day.id && p.min !== null && !p.pinned).sort((a, b) => a.min - b.min);

  async function read(file) {
    const t = exifTime(await file.slice(0, 256 * 1024).arrayBuffer());
    // shortcut: 元の画像をそのまま表示する。数百枚で重ければ縮小サムネイルを作る
    const p = { file, url: URL.createObjectURL(file), date: t?.date ?? null, min: t?.min ?? null, day: null, band: null, pinned: false, keep: null };
    p.pk = String(++pkSeq);
    p.check = el('input', { type: 'checkbox', ariaLabel: 'アップロードする' });
    p.check.onchange = () => { p.keep = p.check.checked; render(); };
    p.sel = el('div', { className: 'ps-sel' });
    p.el = el('li', { className: 'photo-sort__item', draggable: true },
      el('label', {}, el('img', { src: p.url, alt: file.name, loading: 'lazy', draggable: false }), p.check, zoomButton()),
      el('span', { className: 'muted small' }, clock(p.min)), p.sel);
    p.el.dataset.pk = p.pk;
    p.el.ondragstart = (e) => { dragPhoto = p; e.dataTransfer.setData('text/plain', p.pk); e.dataTransfer.effectAllowed = 'move'; };
    p.el.ondragend = () => { dragPhoto = null; document.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over')); };
    return p;
  }

  /** 時刻の線に載った写真から、仕切りの初めの位置を決める（assign の結果を、写真の間の時刻にする） */
  function sortDay(day) {
    if (day.manual) return; // 手で動かした仕切りは、写真を足しても動かさない
    const list = timeline(day);
    day.th = toThresholds(day.bands.map((b) => b.id), list.map((p) => p.min), assign(day.bands, list.map((p) => ({ min: p.min, band: null }))));
  }

  /** 仕切り j を、時刻の線の n 枚目の前に動かす。両隣の仕切りは押して付いてくる */
  function setCut(day, j, n, list) {
    const at = n <= 0 ? list[0].min - 0.01 : n >= list.length ? list[n - 1].min + 0.01 : (list[n - 1].min + list[n].min) / 2;
    if (at === day.th[j]) return;
    day.th[j] = at;
    for (let k = j + 1; k < day.th.length; k++) day.th[k] = Math.max(day.th[k], at);
    for (let k = j - 1; k >= 0; k--) day.th[k] = Math.min(day.th[k], at);
    day.manual = true;
    render();
  }
  const cutIndex = (day, j, list) => list.filter((p) => p.min < day.th[j]).length;

  /** ドラッグ中、仕切りを指の位置に合わせて写真1枚ずつ動かす */
  function follow(x, y) {
    const list = timeline(drag.day);
    if (!list.length) return;
    const { day, j } = drag;
    const start = cutIndex(day, j, list);
    // 滑っている最中の写真は、動きを除いた本来の位置で見る（動く途中の位置で測ると、仕切りが行き来して引っかかる）
    const box = (p) => {
      const r = p.el.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(p.el).transform);
      return { top: r.top - m.m42, bottom: r.bottom - m.m42, width: r.width };
    };
    // 指が行を横切る間に、その行の写真を1枚ずつ越える（列に関係なく、上下の動きだけで決める。同じ行の2枚が一度に動かない）
    const rects = list.map(box), thr = list.map(() => -Infinity);
    for (let a = 0; a < list.length;) {
      if (!rects[a].width) { a++; continue; }
      let b = a + 1;
      while (b < list.length && rects[b].width && Math.abs(rects[b].top - rects[a].top) < 4) b++;
      for (let i = a; i < b; i++) thr[i] = rects[a].top + ((i - a + 0.5) * (rects[a].bottom - rects[a].top)) / (b - a);
      a = b;
    }
    let n = 0;
    while (n < list.length && thr[n] < y) n++;
    if (n !== start) setCut(day, j, n, list);
    // 仕切りは写真の間に吸着したまま、指の高さにもなめらかに付いてくる
    const at = result.querySelector('.ps-divider.is-drag');
    if (at) {
      const r = at.getBoundingClientRect(), off = +at.dataset.off || 0;
      const d = Math.max(-120, Math.min(120, y - (r.top + r.height / 2 - off)));
      at.dataset.off = d;
      at.style.transform = `translateY(${d}px)`;
    }
  }

  /** ドラッグ中に消える（戻ると現れる）もの。写真と、掴んでいる仕切りだけを残す */
  const chrome = (tl, h) => [...[...result.children].filter((n) => n !== tl), ...tl.querySelectorAll('.ps-card > summary, .ps-card:not([open]), .ps-divider')].filter((n) => n !== h);
  result.addEventListener('pointerdown', async (e) => {
    const h = e.target.closest('[data-ps-div]');
    if (!h || drag) return;
    e.preventDefault();
    const mine = { day: days.find((d) => d.id === +h.dataset.day), j: +h.dataset.psDiv, ready: false };
    drag = mine;
    // チップは、カードのバンド名があった所から滑ってくる
    const from = [mine.day.bands[mine.j], mine.day.bands[mine.j + 1]].map((b) => document.querySelector(`[data-fold="${mine.day.id}:${b.id}"] h3`)?.getBoundingClientRect());
    // カードの枠と背景も、ほかのものと一緒に薄くなって消える
    const frames = [...h.closest('.ps-tl').querySelectorAll('.ps-card[open]')].map((c) => c.animate({ borderColor: 'transparent', backgroundColor: 'transparent' }, { duration: motion.ms('--t-slow'), fill: 'forwards' }));
    await motion.slide(chrome(h.closest('.ps-tl'), h), { y: 0, out: true, stagger: 0 }); // ほかのカードなどはフェードで消える
    frames.forEach((f) => f.cancel());
    if (drag !== mine) return; // 消えている間に指を離した
    mine.ready = true;
    document.body.classList.add('is-ps-dragging');
    // 写真だけの表示になって配置が変わるので、仕切りが指の位置に来るよう画面を合わせる。
    //   合わせるのは並べ替えの中（滑りの始点を測る前）。あとで動かすと、写真が元の位置からではなくずれた所から滑り出す
    render(() => {
      const at = result.querySelector('.ps-divider.is-drag');
      if (at) { const r = at.getBoundingClientRect(); window.scrollBy({ top: r.top + r.height / 2 - e.clientY, behavior: 'instant' }); }
    });
    if (!motion.reduced()) {
      const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'ease-out';
      ['prev', 'next'].forEach((k, i) => {
        const chip = result.querySelector(`.ps-chip--${k}`);
        const o = from[i];
        if (!chip || !o) return;
        const n = chip.getBoundingClientRect();
        chip.animate([{ transform: `translate(${o.left - n.left}px, ${o.top - n.top}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: motion.ms('--t-slow'), easing });
      });
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag?.ready) return;
    if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14); // 端に寄せると画面も動く
    follow(e.clientX, e.clientY);
  });
  const release = () => {
    if (!drag) return;
    const was = drag;
    drag = null;
    if (!was.ready) return;
    document.body.classList.remove('is-ps-dragging');
    render();
    const tl = result.querySelector(`[data-ps-div][data-day="${was.day.id}"]`)?.closest('.ps-tl');
    if (tl) motion.slide(chrome(tl, null), { y: 0, stagger: 0 }); // 戻るときはフェードで現れる
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  result.addEventListener('keydown', (e) => { // キーボード: ↑← で1枚前、↓→ で1枚後へ
    const h = e.target.closest('[data-ps-div]');
    const delta = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (!h || !delta) return;
    e.preventDefault();
    const day = days.find((d) => d.id === +h.dataset.day);
    const list = timeline(day);
    const j = +h.dataset.psDiv;
    if (list.length) setCut(day, j, Math.max(0, Math.min(list.length, cutIndex(day, j, list) + delta)), list);
    result.querySelector(`[data-ps-div="${j}"][data-day="${day.id}"]`)?.focus();
  });

  /** 写真を、バンド・ライブの画像・取り除く枠に落とす */
  function dropTarget(node, day, band) { // band: バンドID / LIVE / null（取り除く）
    node.addEventListener('dragover', (e) => { if (dragPhoto?.day === day.id) { e.preventDefault(); node.classList.add('is-over'); } });
    node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('is-over'); });
    node.addEventListener('drop', (e) => {
      e.preventDefault();
      node.classList.remove('is-over');
      if (dragPhoto?.day !== day.id) return;
      Object.assign(dragPhoto, { pinned: true, band, keep: null });
      render();
    });
  }

  /** 写真の下のプルダウン（手で置いた写真・時刻のない写真。ドラッグできない端末用） */
  function pickBand(p, day) {
    const sel = el('select', { ariaLabel: 'バンド' }, el('option', { value: '' }, '未分類'),
      el('option', { value: LIVE }, 'ライブの画像'), ...day.bands.map((b) => el('option', { value: b.id }, b.name)));
    sel.value = p.band ?? '';
    sel.onchange = () => {
      Object.assign(p, { band: +sel.value || null, pinned: true, keep: null });
      render();
    };
    p.sel.replaceChildren(sel);
  }

  function section(day, band, mine, extra = {}) { // band: バンド / ライブの画像 / null（時刻のない写真・取り除いた写真）
    mine.sort((a, b) => (a.min ?? 1e9) - (b.min ?? 1e9));
    const title = band ? band.name : '時刻なし';
    const key = `${day.id}:${band?.id ?? ''}`;
    const head = el('h3', {}, title);
    const cap = band?.id === LIVE ? liveMax : max;
    let count = 0;
    if (band) {
      // 上限まで: 手で付け外しした分を優先し、残りの枠は均等な間隔で選ぶ
      const auto = mine.filter((p) => p.keep === null);
      // ライブの画像は、同じライブの別の日程で選んだ分も数える
      const other = band.id === LIVE ? photos.filter((p) => p.band === LIVE && p.day !== day.id && liveOf(p) === day.live && (p.checked || p.keep)).length : 0;
      const room = cap - band.images - other - mine.filter((p) => p.keep).length;
      // 選んだ写真は仕切りを動かしても外さない（上限を超えたらアップロードの前に知らせる）。はじめて並ぶ写真だけ、空いた枠に均等な間隔で選ぶ
      const kept = auto.filter((p) => p.was), fresh = auto.filter((p) => !p.was);
      const s3 = spread(fresh.length, room - kept.length);
      mine.forEach((p) => { p.checked = p.keep === true; });
      kept.forEach((p) => { p.checked = true; });
      fresh.forEach((p, i) => { p.checked = s3.has(i); });
      count = band.images + other + mine.filter((p) => p.checked).length;
      const add = el('input', { type: 'file', accept: input.accept, multiple: true, hidden: true });
      add.onchange = async () => {
        const added = await Promise.all([...add.files].map(read));
        added.forEach((p) => Object.assign(p, { day: day.id, band: band.id, pinned: true }));
        photos.push(...added);
        render();
      };
      head.append(' ', ...(band.lineup ? [infoButton(band)] : []), ' ', el('span', { className: 'ps-count' + (count > cap ? ' is-over' : '') }, `${count}/${cap}`), ' ',
        el('label', { className: 'btn btn--ghost btn--sm', title: '写真を追加', ariaLabel: `${title}に写真を追加` },
          el('span', { className: 'icon', ariaHidden: 'true' }, 'add_photo_alternate'), add));
    }
    mine.forEach((p) => {
      p.slot = key;
      if (extra.timeline?.has(p)) { p.sel.replaceChildren(); } else { pickBand(p, day); }
      p.check.checked = !!p.checked;
      p.check.disabled = !band;
    });
    // 写真のないバンドは畳んでおく
    const fold = el('details', { className: 'photo-fold ps-card', open: folds.get(key) ?? (mine.length > 0 || !band) },
      el('summary', {}, head, el('span', { className: 'icon photo-fold__caret', ariaHidden: 'true' }, 'expand_more')),
      el('div', {}, el('ul', { className: 'photo-sort__list' }, ...mine.map((p) => p.el))));
    fold.dataset.fold = key;
    if (band?.lineup) fold.append(el('div', { id: `ps-lu-${band.id}`, hidden: true, innerHTML: band.lineup })); // ⓘ のポップアップの中身。サーバーでエスケープ済み（lineup_html）
    fold.querySelector('summary + div').dataset.foldBody = '';
    if (extra.time && !extra.noTime) fold.dataset.time = extra.time;
    dropTarget(fold, day, band ? band.id : null);
    return fold;
  }

  /** バンド名の横の ⓘ。押す（PC は乗せる）とメンバーが出る */
  function infoButton(band) {
    const b = el('button', { type: 'button', className: 'ps-info', ariaLabel: 'メンバー' }, el('span', { className: 'icon', ariaHidden: 'true' }, 'info'));
    b.dataset.tip = '';
    b.dataset.tipFrom = `#ps-lu-${band.id}`;
    return b;
  }

  function build() {
    const y = window.scrollY;
    const out = [];
    photos.forEach((p) => { p.was = p.checked; p.checked = false; });
    // 撮影日ごとに、どのライブ・日程に入れるかを選ぶ（合ったものは選んだ状態で、いつでも変えられる）
    for (const date of new Set(photos.map((p) => p.date))) {
      const group = photos.filter((p) => p.date === date);
      const sel = el('select', { ariaLabel: 'ライブ' }, el('option', { value: '' }, '日程を選択'),
        ...days.map((d) => el('option', { value: d.id }, `${d.date ?? ''} ${d.label}`)));
      sel.value = group.every((p) => p.day === group[0].day) ? (group[0].day ?? '') : '';
      sel.onchange = () => {
        const day = days.find((d) => d.id === +sel.value);
        if (!day) return;
        group.forEach((p) => { p.day = day.id; });
        sortDay(day);
        render();
      };
      out.push(el('p', { className: 'field' }, el('span', {}, `${date ?? '撮影日なし'}（${group.length}枚）`), sel));
    }
    const used = days.filter((d) => photos.some((p) => p.day === d.id));
    if (!used.some((d) => d.id === activeDay)) activeDay = used[0]?.id ?? null;
    if (used.length > 1) {
      const tabs = el('div', { className: 'tabs' }, ...used.map((d) => {
        const t = el('button', { type: 'button', className: 'tab' + (d.id === activeDay ? ' is-active' : '') }, d.dayLabel);
        t.onclick = () => { activeDay = d.id; render(); };
        return t;
      }));
      out.push(tabs);
    }
    for (const day of days) {
      const mine = photos.filter((p) => p.day === day.id);
      if (!mine.length) continue;
      const shown = out.length;
      const line = timeline(day);
      const onLine = new Set(line);
      line.forEach((p) => { p.band = day.bands[Math.min(day.bands.length - 1, bandAt(day.th, p.min))].id; });
      mine.filter((p) => !onLine.has(p) && p.min === null && !p.pinned).forEach((p) => { p.band = null; });
      if (used.length === 1) out.push(el('h2', {}, `${day.date ?? ''} ${day.label}`));
      const live = { id: LIVE, name: 'ライブの画像', images: day.liveImages };
      out.push(section(day, live, mine.filter((p) => p.pinned && p.band === LIVE)));
      const rows = [];
      day.bands.forEach((b, i) => {
        if (i) { // 仕切り（バンドの間）
          const h = el('div', { className: 'ps-divider' + (drag?.day === day && drag.j === i - 1 ? ' is-drag' : ''), tabIndex: 0, role: 'separator', ariaLabel: `${day.bands[i - 1].name}と${b.name}の仕切り`, title: 'ドラッグで写真を分ける' },
            el('span', { className: 'icon', ariaHidden: 'true' }, 'unfold_more'));
          if (drag?.day === day && drag.j === i - 1) { // ドラッグ中は、前後のバンド名だけをチップで出す
            h.append(el('span', { className: 'ps-chip ps-chip--prev' }, day.bands[i - 1].name), el('span', { className: 'ps-chip ps-chip--next' }, b.name));
          }
          h.dataset.psDiv = String(i - 1);
          h.dataset.day = String(day.id);
          rows.push(el('div', { className: 'ps-row' }, el('span', { className: 'ps-time' }), h));
        }
        const here = mine.filter((p) => p.band === b.id && (onLine.has(p) || p.pinned));
        rows.push(el('div', { className: 'ps-row' }, el('span', { className: 'ps-time' }, b.start ? b.start.slice(0, 5) : ''),
          section(day, b, here, { timeline: onLine })));
      });
      out.push(el('div', { className: 'ps-tl' + (drag?.day === day ? ' is-drag-tl' : '') }, ...rows));
      const tray = mine.filter((p) => (p.pinned && p.band === null) || (!p.pinned && p.min === null));
      if (tray.length) out.push(section(day, null, tray));
      if (day.id !== activeDay) out.length = shown; // 選んでいない日程は出さない（選択の計算だけ済ませる）
    }
    result.replaceChildren(...out);
    send.hidden = !photos.some((p) => p.checked && p.band !== null && p.day !== null);
    window.scrollTo(0, y);
  }

  /** 作り直すとき、残る写真は元の位置から今の位置へ滑る（仕切りを動かすと写真が隣のバンドへ移る） */
  function render(after) {
    // 作り直しても画面がずれないよう、見えている写真を目印にスクロールを合わせる（ドラッグ中は並びが変わるので合わせない）
    const mark = [...result.querySelectorAll('[data-pk]')].find((n) => n.getBoundingClientRect().bottom > 0);
    const top = mark?.getBoundingClientRect().top;
    motion.flip({ items: () => [...result.querySelectorAll('[data-pk]')], key: (n) => n.dataset.pk, change: () => {
      build();
      const now = mark?.isConnected ? mark.getBoundingClientRect().top : null;
      if (!drag && now !== null && now !== top) window.scrollBy({ top: now - top, behavior: 'instant' });
      after?.();
    }, enter: false, axis: 'xy', });
  }

  input.onchange = async () => {
    note.textContent = '読み込み中…';
    const added = await Promise.all([...input.files].map(read));
    input.value = '';
    for (const p of added) {
      const same = days.filter((d) => d.date !== null && d.date === p.date);
      p.day = same.length === 1 ? same[0].id : null; // 同じ日に2つ以上あれば選んでもらう
      if (p.day === null && days.length === 1) p.day = days[0].id;
    }
    photos.push(...added);
    days.forEach(sortDay);
    note.textContent = '';
    render();
  };

  send.onclick = async () => {
    const bands = days.flatMap((d) => d.bands);
    const queue = photos.filter((p) => p.checked && p.band !== null && p.day !== null);
    // 超えているバンドの枠を開いて、そこへ移る
    const jump = (day, id, text) => {
      note.textContent = text;
      activeDay = day.id;
      folds.set(`${day.id}:${id}`, true);
      render();
      requestAnimationFrame(() => document.querySelector(`[data-fold="${day.id}:${id}"]`)?.scrollIntoView({ block: 'center', behavior: motion.reduced() ? 'auto' : 'smooth' }));
    };
    for (const d of days) {
      const over = d.bands.find((b) => b.images + queue.filter((p) => p.band === b.id).length > max);
      if (over) return jump(d, over.id, `${over.name}の画像は${max}枚までです`);
    }
    const full = days.find((d) => d.liveImages + queue.filter((p) => p.band === LIVE && liveOf(p) === d.live).length > liveMax);
    if (full) return jump(full, LIVE, `ライブの画像は${liveMax}枚までです`);
    sending = true;
    send.disabled = true;
    result.inert = true;
    let done = 0;
    let error = '';
    for (const p of queue) {
      note.textContent = `${done + 1}/${queue.length}`;
      const form = new FormData();
      const live = liveOf(p);
      form.append(p.band === LIVE ? 'live_id' : 'band_id', p.band === LIVE ? live : p.band);
      form.append('images[]', p.file);
      try {
        const res = await fetch('api_photo_sort', {
          method: 'POST', body: form,
          headers: { 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content },
        });
        const json = await res.json();
        if (!json.ok) { error = json.error; continue; }
      } catch {
        error = '通信に失敗しました';
        continue;
      }
      done++;
      if (p.band === LIVE) {
        days.filter((d) => d.live === live).forEach((d) => { d.liveImages++; });
      } else {
        bands.find((b) => b.id === p.band).images++;
      }
      URL.revokeObjectURL(p.url);
      photos.splice(photos.indexOf(p), 1); // 失敗した分だけ残るので、もう一度押せる
    }
    sending = false;
    send.disabled = false;
    result.inert = false;
    render();
    if (error) console.error(error);
    note.textContent = `${done}枚をアップロードしました` + (error ? `（${queue.length - done}枚失敗）` : '');
  };

  // 選んだ写真が、ページ移動で消えないように
  window.addEventListener('beforeunload', (e) => { if (sending || photos.length) e.preventDefault(); });
})();
