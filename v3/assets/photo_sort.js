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

  if (typeof module !== 'undefined') module.exports = { exifTime, assign, spread };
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
  let photos = [];  // {file, url, date, min, day, band, pinned, keep(null = 自動)}
  let sending = false;

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };
  const clock = (m) => (m === null ? '' : `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`);

  async function read(file) {
    const t = exifTime(await file.slice(0, 256 * 1024).arrayBuffer());
    // shortcut: 元の画像をそのまま表示する。数百枚で重ければ縮小サムネイルを作る
    return { file, url: URL.createObjectURL(file), date: t?.date ?? null, min: t?.min ?? null, day: null, band: null, pinned: false, keep: null };
  }

  function sortDay(day) {
    const mine = photos.filter((p) => p.day === day.id);
    const ids = assign(day.bands, mine.map((p) => ({ min: p.min, band: p.pinned ? p.band : null })));
    mine.forEach((p, i) => { p.band = ids[i]; });
  }

  function card(p, day) {
    const bandSelect = el('select', { ariaLabel: 'バンド' }, el('option', { value: '' }, '未分類'),
      el('option', { value: LIVE }, 'ライブの画像'),
      ...day.bands.map((b) => el('option', { value: b.id }, b.name)));
    bandSelect.value = p.band ?? '';
    bandSelect.onchange = () => {
      p.band = +bandSelect.value || null;
      p.pinned = p.band !== null;
      p.keep = null;
      sortDay(day);
      render();
    };
    const check = el('input', { type: 'checkbox', checked: !!p.checked, disabled: p.band === null, ariaLabel: 'アップロードする' });
    check.onchange = () => { p.keep = check.checked; render(); };
    return el('li', { className: 'photo-sort__item' },
      el('label', {}, el('img', { src: p.url, alt: p.file.name, loading: 'lazy' }), check),
      el('span', { className: 'muted small' }, clock(p.min)), bandSelect);
  }

  function section(day, band, mine) {
    mine.sort((a, b) => (a.min ?? 1e9) - (b.min ?? 1e9));
    const title = band ? band.name : '未分類';
    const head = el('h3', {}, title);
    if (band) {
      // 上限まで: 手で付け外しした分を優先し、残りの枠は均等な間隔で選ぶ
      const auto = mine.filter((p) => p.keep === null);
      const cap = band.id === LIVE ? liveMax : max;
      // ライブの画像は、同じライブの別の日程で選んだ分も数える
      const other = band.id === LIVE ? photos.filter((p) => p.band === LIVE && p.day !== day.id && liveOf(p) === day.live && (p.checked || p.keep)).length : 0;
      const room = cap - band.images - other - mine.filter((p) => p.keep).length;
      const picked = spread(auto.length, room);
      mine.forEach((p) => { p.checked = p.keep === true; });
      auto.forEach((p, i) => { p.checked = picked.has(i); });
      const count = band.images + other + mine.filter((p) => p.checked).length;
      const add = el('input', { type: 'file', accept: input.accept, multiple: true, hidden: true });
      add.onchange = async () => {
        const added = await Promise.all([...add.files].map(read));
        added.forEach((p) => Object.assign(p, { day: day.id, band: band.id, pinned: true }));
        photos.push(...added);
        render();
      };
      head.append(' ', el('span', { className: count > cap ? 'tag photo-sort__over' : 'muted small' }, `${count}/${cap}`), ' ',
        el('label', { className: 'btn btn--ghost btn--sm', title: '写真を追加', ariaLabel: `${title}に写真を追加` },
          el('span', { className: 'icon', ariaHidden: 'true' }, 'add_photo_alternate'), add));
    }
    const lineup = el('div', { innerHTML: band?.lineup ?? '' }); // サーバーでエスケープ済み（lineup_html）
    return el('section', {}, head, lineup, el('ul', { className: 'photo-sort__list' }, ...mine.map((p) => card(p, day))));
  }

  function render() {
    const y = window.scrollY;
    const out = [];
    photos.forEach((p) => { p.checked = false; });
    const dates = [...new Set(photos.filter((p) => p.day === null).map((p) => p.date))];
    for (const date of dates) { // 開催日が合わなかった写真は、日程を選んでもらう
      const sel = el('select', { ariaLabel: '日程' }, el('option', { value: '' }, '日程を選ぶ'),
        ...days.map((d) => el('option', { value: d.id }, `${d.date ?? ''} ${d.label}`)));
      sel.onchange = () => {
        const day = days.find((d) => d.id === +sel.value);
        if (!day) return;
        photos.filter((p) => p.day === null && p.date === date).forEach((p) => { p.day = day.id; });
        sortDay(day);
        render();
      };
      const n = photos.filter((p) => p.day === null && p.date === date).length;
      out.push(el('p', { className: 'field' }, el('span', {}, `${date ?? '撮影日なし'}（${n}枚） `), sel));
    }
    for (const day of days) {
      const mine = photos.filter((p) => p.day === day.id);
      if (!mine.length) continue;
      out.push(el('h2', {}, `${day.date ?? ''} ${day.label}`));
      const rest = mine.filter((p) => p.band === null);
      if (rest.length) out.push(section(day, null, rest));
      const live = { id: LIVE, name: 'ライブの画像', images: day.liveImages };
      out.push(section(day, live, mine.filter((p) => p.band === LIVE)));
      for (const b of day.bands) out.push(section(day, b, mine.filter((p) => p.band === b.id)));
    }
    result.replaceChildren(...out);
    send.hidden = !photos.some((p) => p.checked && p.band !== null && p.day !== null);
    window.scrollTo(0, y);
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
    const over = bands.find((b) => b.images + queue.filter((p) => p.band === b.id).length > max);
    if (over) { note.textContent = `${over.name}の画像は ${max} 枚までです`; return; }
    if (days.some((d) => d.liveImages + queue.filter((p) => p.band === LIVE && liveOf(p) === d.live).length > liveMax)) {
      note.textContent = `ライブの画像は ${liveMax} 枚までです`;
      return;
    }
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
    note.textContent = `${done}枚をアップロードしました` + (error ? `。${queue.length - done}枚は失敗しました: ${error}` : '');
  };

  // 選んだ写真が、ページ移動で消えないように
  window.addEventListener('beforeunload', (e) => { if (sending || photos.length) e.preventDefault(); });
})();
