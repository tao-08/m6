/*
 * app_admin.js — 管理・編集の補助（アーティストの読み・楽器・ライブの添付画像・浮き枠）
 *   app.js の続き。全ページで app.js の後に読み込み、setup◯◯ は app.js の DOMContentLoaded から呼ぶ。
 */

/**
 * アーティストの編集欄の「AI で読みを入れる」（artist.php → api_artist_kana.php）。
 * 名前欄の今の値を送って、返ってきた読みをふりがな欄に入れるだけ。保存は「名前・ふりがなを変更」で人がする
 */
function setupKanaAi() {
  const btn = document.querySelector('[data-kana-ai]');
  if (!btn) return;
  const form = btn.closest('form');
  const nameInput = form.querySelector('input[name="name"]');
  const kanaInput = form.querySelector('input[name="name_kana"]');
  const status = form.querySelector('[data-kana-ai-status]');
  btn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) return;
    btn.disabled = true;
    status.textContent = 'AI で作成中…';
    try {
      const res = await postJson('api_artist_kana', { name });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.kana) throw new Error(data.error || '読み仮名を取得できませんでした');
      kanaInput.value = data.kana;
      // 値を JS で入れただけでは input イベントが出ない → 未保存の警告（form[data-unsaved]）が気づけるように出す
      kanaInput.dispatchEvent(new Event('input', { bubbles: true }));
      status.textContent = '入力しました。確認してから保存してください';
    } catch (e) {
      status.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  });
}

/**
 * 管理 > アーティスト（admin_artists.php）の名前・ふりがな・別称は、行ごとの form[data-autoform data-autoform-blur]（共通の自動保存。app_form.js）が保存する。
 *   ここは保存できたあとの後始末だけ: 絞り込みの候補が見る読み（data-kana / data-alias）と、名前を含む文（統合・削除の確認、見出し）を新しい値にする
 *   スマホでは欄がシートに移っているので、行は closest('tr') ではなく id で探す
 */
function setupArtistAutosave() {
  document.addEventListener('autoform:saved', (e) => {
    const form = e.target;
    const id = form.id?.startsWith('artist-form-') ? form.id.slice('artist-form-'.length) : '';
    const row = id ? document.getElementById(`row-${id}`) : null;
    if (!row) return;
    const name = form.elements.name.value.trim();
    if (name !== '') syncArtistRow(form.elements.name, name);
    row.dataset.kana = form.elements.name_kana.value.trim();
    row.dataset.alias = form.elements.aliases.value.trim();
    row.querySelector('.rowedit-kana').textContent = row.dataset.kana + (row.dataset.alias ? `（${row.dataset.alias}）` : '');
  }, true); // autoform:saved は伝わらない（bubbles なし）イベントなので、capture で拾う
}

const artistRow = (input) => document.getElementById(`row-${input.form?.id.replace('artist-form-', '')}`);

/**
 * スマホの ✎（[data-artist-edit]）で、下からのシート（#artist-sheet）に行の入力欄・統合・削除を移して開く。閉じたら行に戻す。
 *   要素ごと移すので、自動保存（欄は form 属性で行のフォームに属したまま）や確認ダイアログはそのまま動く。シートを1つにするのは、アーティストが数百あるため
 *   行の [data-artist-slot="x"] の中身 ⇄ シートの [data-sheet-slot="x"]
 */
function setupArtistSheet() {
  const sheet = document.getElementById('artist-sheet');
  if (!sheet) return;
  const omnibus = sheet.querySelector('[data-artist-omnibus]');
  let row = null;
  const move = (from, to, attrFrom, attrTo) => from.querySelectorAll(`[${attrFrom}]`).forEach((slot) => {
    const dest = to.querySelector(`[${attrTo}="${slot.getAttribute(attrFrom)}"]`);
    if (dest) dest.append(...slot.childNodes);
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-artist-edit]');
    if (!btn) return;
    row = btn.closest('tr');
    move(row, sheet, 'data-artist-slot', 'data-sheet-slot');
    sheet.querySelector('.modal__title').textContent = row.dataset.text;
    const used = Number(row.dataset.used);
    omnibus.hidden = used === 0;
    omnibus.querySelector('[name="artist_ids[]"]').value = row.id.replace('row-', '');
    omnibus.dataset.confirm = `「${row.dataset.text}」のバンド ${used} 組をオムニバスにします。`;
    sheet.showModal();
  });
  sheet.addEventListener('close', () => {
    if (!row) return;
    // 欄にいたまま閉じたときも保存する（値が変わっていなければ送らない）
    sheet.querySelectorAll('input[form^="artist-form-"]').forEach((input) => input.dispatchEvent(new Event('change', { bubbles: true })));
    move(sheet, row, 'data-sheet-slot', 'data-artist-slot');
    row = null;
  });
}

/**
 * メンバープロフィールの一括編集（members_entry.php）: スマホの ✎ で下のシート（#entry-sheet）に行の入力欄を移して開く。閉じたら行に戻す。
 *   入力欄は form="entry-form" で表の form に属したままなので、保存は表の「保存」ボタンのまま。
 *   一覧に出す ふりがな・入学年度（'26）は、シートを閉じたとき・上の2つのボタンを押したときに入力欄の値からそろえる
 *   行の [data-entry-slot="x"] の中身 ⇄ シートの [data-sheet-slot="x"]
 */
function setupEntrySheet() {
  const sheet = document.getElementById('entry-sheet');
  if (!sheet) return;
  let row = null;
  const move = (from, to, attrFrom, attrTo) => from.querySelectorAll(`[${attrFrom}]`).forEach((slot) => {
    const dest = to.querySelector(`[${attrTo}="${slot.getAttribute(attrFrom)}"]`);
    if (dest) dest.append(...slot.childNodes);
  });
  const refresh = (tr) => {
    const kana = tr.querySelector('input[name^="kana["]');
    const year = tr.querySelector('input[name^="entry["]');
    if (!kana || !year) return;
    tr.querySelector('[data-entry-show="kana"]').textContent = kana.value.trim();
    tr.querySelector('[data-entry-show="year"]').classList.toggle('is-filled', year.classList.contains('is-filled'));
    tr.querySelector('[data-entry-show="year"]').textContent = year.value !== '' ? `'${year.value.slice(-2).padStart(2, '0')}` : '—';
  };
  // 「統合」: 選んだ人のボタンを並べる。押した人が残る（送るのは #bulk-form）
  document.querySelector('[data-sheet-open="merge-sheet"]')?.addEventListener('click', () => {
    const list = document.querySelector('[data-merge-list]');
    const rows = [...document.querySelectorAll('.table--entry .entry__select input:checked')].map((cb) => cb.closest('tr'));
    if (rows.length < 2) {
      list.textContent = '2人以上選択してください';
      return;
    }
    list.replaceChildren(...rows.map((tr) => {
      const button = document.createElement('button');
      button.className = 'btn';
      button.type = 'submit';
      button.setAttribute('form', 'bulk-form');
      button.name = 'keep';
      button.value = tr.querySelector('.entry__select input').value;
      button.textContent = `${tr.dataset.name}（${tr.dataset.bands}バンド）`;
      button.dataset.confirm = `選択した${rows.length}人を「${tr.dataset.name}」に統合します。元に戻せません。よろしいですか？`;
      return button;
    }));
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sheet-open="entry-sheet"]');
    if (!btn) return;
    row = btn.closest('tr');
    move(row, sheet, 'data-entry-slot', 'data-sheet-slot');
    sheet.querySelector('.modal__title').textContent = row.dataset.name;
    sheet.querySelector('[data-entry-last]').textContent = row.dataset.last || '—';
  });
  sheet.addEventListener('close', () => {
    if (!row) return;
    move(sheet, row, 'data-sheet-slot', 'data-entry-slot');
    refresh(row);
    row = null;
  });
  // 初出演の年度を入力・退会のチェックのボタンは入力欄の値を直接書き換えるので、押したあとに一覧もそろえる
  document.querySelectorAll('[data-fill-hint], [data-check-inactive]').forEach((btn) =>
    btn.addEventListener('click', () => setTimeout(() => document.querySelectorAll('.table--entry tbody tr').forEach(refresh), 0)));
}

/**
 * 楽器の管理（instruments.php）: PC の行とスマホのシートに同じ楽器のフォーム（form[data-inst-form="ID"]）が2つある。
 *   片方を自動保存したら（autoform:saved）、もう片方の欄・プレビューと、スマホの行のラベルをそろえる
 *   （正式名称・シートの見出し・行の名前は app_ui.js の setupSheets が data-sheet-title でそろえる）
 *   もう片方の欄は値を書き換えるだけで input を出さない（出すと、そちらでも同じ値の保存が走る）
 */
function setupInstrumentSync() {
  document.addEventListener('autoform:saved', (e) => {
    const form = e.target;
    const id = form.dataset?.instForm;
    if (!id) return;
    const color = form.elements.color.value;
    const short = form.elements.short_name?.value.trim(); // 組み込みの楽器は略称の欄が無い（disabled で name も無い）
    document.querySelectorAll(`form[data-inst-form="${CSS.escape(id)}"]`).forEach((f) => {
      if (f === form) return;
      f.elements.color.value = color;
      const hex = f.querySelector('[data-inst-hex]');
      if (hex) hex.value = color;
      if (short !== undefined && f.elements.short_name) f.elements.short_name.value = short;
    });
    document.querySelectorAll(`[data-inst-box][data-inst-id="${CSS.escape(id)}"] [data-inst-preview]`).forEach((pv) => paintInstrumentPreview(pv, color, short));
    const chip = document.querySelector(`tr[data-inst-id="${CSS.escape(id)}"] [data-inst-chip]`);
    if (chip) {
      chip.style.setProperty('--chip', color);
      chip.classList.add('inst-chip--custom');
      if (short) chip.textContent = short;
    }
  }, true); // autoform:saved は伝わらない（bubbles なし）イベントなので、capture で拾う
}

/**
 * プレビューに色・略称を当てる。組み込みの楽器（app.css の色のまま）のプレビューも、色を当てたら --pv の色で出す
 *   short が undefined なら略称は変えない（組み込みの楽器）。空なら「—」
 */
function paintInstrumentPreview(preview, color, short) {
  if (color) {
    preview.style.setProperty('--pv', color);
    preview.classList.add('inst-pv--custom');
    preview.querySelector('[data-theme="dark"]')?.removeAttribute('data-theme');
  }
  if (short !== undefined) preview.querySelectorAll('[data-inst-preview-label]').forEach((el) => { el.textContent = short || '—'; });
}

/** スマホの一覧で、名前が折り返す長さなら文字を小さくして1行に収める（下限は --fs-2xs。それでも長い分は…で省く） */
function fitArtistName(el) {
  el.style.fontSize = '';
  const base = parseFloat(getComputedStyle(el).fontSize);
  const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs-2xs')) || 11;
  if (!el.clientWidth) return;
  let size = base;
  while (el.scrollWidth > el.clientWidth && size > min) {
    size = Math.max(min, size - 0.5);
    el.style.fontSize = size + 'px';
  }
}

function setupArtistNameFit() {
  if (!('ResizeObserver' in window)) return;
  const ro = new ResizeObserver((entries) => entries.forEach((e) => fitArtistName(e.target)));
  document.querySelectorAll('.artist-table .rowedit-name').forEach((el) => ro.observe(el));
}

/** 名前を保存したあと、同じ行の絞り込み用の文字・統合/削除の確認文に残っている古い名前を新しい名前に直す */
function syncArtistRow(input, newName) {
  const row = artistRow(input);
  if (!row) return;
  const oldName = row.dataset.text;
  row.dataset.text = newName;
  const label = row.querySelector('.rowedit-name');
  label.textContent = newName;
  fitArtistName(label);
  const sheet = input.closest('dialog.modal--sheet');
  if (sheet) sheet.querySelector('.modal__title').textContent = newName;
  if (!oldName || oldName === newName) return;
  const boxes = [row, input.closest('dialog')].filter(Boolean);
  boxes.flatMap((b) => [...b.querySelectorAll('form[data-confirm]')]).forEach((f) => {
    f.dataset.confirm = f.dataset.confirm.split(oldName).join(newName);
  });
  boxes.flatMap((b) => [...b.querySelectorAll('[aria-label]')]).forEach((el) => {
    if (el !== input) el.setAttribute('aria-label', el.getAttribute('aria-label').split(oldName).join(newName));
  });
}

/**
 * プレビューの浮いた枠を、PC ではウィンドウのように動かせて、右下の角で大きさも変えられるようにする
 * （セッティングシート作成 setting_sheet.js・型紙エディタ sheet_editor.js）。スマホは今のまま（画面いっぱい）。
 *   上に「つかむバー」を足す。位置と大きさは localStorage（key）に覚えて、次に開いたときも同じ所に出す
 *   onResize: 大きさが変わったとき（中の PDF の幅を合わせ直す用）
 *   開いたあとに呼ぶ place() を返す（hidden の間は大きさが測れないので、開くたびに呼んでもらう）
 */
function floatWin(box, key, onResize = () => {}) {
  const pc = window.matchMedia('(min-width: 761px)');
  const bar = document.createElement('div');
  bar.className = 'float-win__bar';
  bar.innerHTML = '<span class="icon" aria-hidden="true">drag_indicator</span>';
  bar.title = 'ドラッグで移動';
  box.prepend(bar);
  box.classList.add('float-win');
  const load = () => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const store = () => {
    if (!pc.matches || box.hidden) return;
    const r = box.getBoundingClientRect();
    try { localStorage.setItem(key, JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height })); } catch { /* 覚えられなくても動く */ }
  };
  // 画面からはみ出さないように収めて、left / top / width / height で置く（right / bottom の指定は消す）
  const put = (x, y, w, h) => {
    w = Math.min(Math.max(w, 260), innerWidth - 16);
    h = Math.min(Math.max(h, 200), innerHeight - 16);
    x = Math.min(Math.max(x, 8), innerWidth - w - 8);
    y = Math.min(Math.max(y, 8), innerHeight - h - 8);
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, right: 'auto', bottom: 'auto' });
  };
  function place() {
    if (!pc.matches) {
      box.removeAttribute('style'); // スマホは CSS の置き方に戻す
      return;
    }
    const s = load();
    if (s) {
      put(s.x, s.y, s.w, s.h);
    } else {
      const r = box.getBoundingClientRect(); // CSS の初期位置（右側）のまま、動かせる形にする
      put(r.left, r.top, r.width, r.height);
    }
  }
  let drag = null;
  bar.addEventListener('pointerdown', (e) => {
    if (!pc.matches) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
    bar.setPointerCapture(e.pointerId);
    box.classList.add('is-moving'); // 中の iframe にマウスを取られないように
  });
  bar.addEventListener('pointermove', (e) => {
    if (drag) put(e.clientX - drag.dx, e.clientY - drag.dy, drag.w, drag.h);
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    box.classList.remove('is-moving');
    store();
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  // 右下の角（CSS の resize）で大きさを変えたとき
  let timer = 0;
  new ResizeObserver(() => {
    if (box.hidden) return;
    onResize();
    clearTimeout(timer);
    timer = setTimeout(store, 300);
  }).observe(box);
  pc.addEventListener('change', place);
  return place;
}

/* -------------------------------------------------------------------
 * ライブの添付画像
 *   ライブページ: サムネイル（[data-live-img]）を押すと <dialog> で大きく表示。ダウンロードボタン付き。
 *   編集画面: 上限（data-max）を数える。追加する枚数が超えるとき・上限のときは追加ボタンを無効にして知らせる
 * ------------------------------------------------------------------- */
function setupLiveImages() {
  const modal = document.querySelector('[data-live-modal]');
  if (modal) {
    const img = modal.querySelector('[data-live-modal-img]');
    const taken = modal.querySelector('[data-live-modal-taken]');
    const dl = modal.querySelector('[data-live-modal-dl]');
    let clearTimer = 0;
    document.querySelectorAll('[data-live-img]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.liveImg;
        const base = btn.dataset.liveSrc || 'live_image?id='; // 掲示板・お知らせ・バンドは attach_image?k=…&id=
        if (btn.dataset.liveFile) { location.href = `${base}${id}&dl=1`; return; } // TAB 譜の PDF 以外のファイル: ダウンロードだけ
        // ドライブの PDF: スマホは枠の中で1ページ目しか出ない・拡大できないので、新しいタブで開く
        if (btn.dataset.liveTab && matchMedia('(pointer: coarse)').matches) { window.open(`${base}${id}`, '_blank', 'noopener'); return; }
        clearTimeout(clearTimer); // 閉じてすぐ開き直したとき、前の「外す」予約で画像が消えないように
        const pdf = !!btn.dataset.livePdf; // TAB 譜に添付した PDF は iframe でプレビュー
        const frame = modal.querySelector('[data-live-modal-pdf]');
        img.hidden = pdf;
        if (frame) {
          frame.hidden = !pdf;
          if (pdf) frame.src = `${base}${id}`; else frame.removeAttribute('src');
        }
        if (pdf) img.removeAttribute('src'); else img.src = `${base}${id}`;
        dl.href = `${base}${id}&dl=1`;
        taken.textContent = btn.dataset.taken || '';
        modal.showModal();
      });
    });
    modal.querySelector('[data-live-modal-close]').addEventListener('click', () => modal.close());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
    // 閉じるアニメーション（.modal の transition 0.2秒）が終わってから画像を外す。すぐ外すと、枠が縮む前に画像だけ消える
    modal.addEventListener('close', () => {
      clearTimer = setTimeout(() => { img.removeAttribute('src'); modal.querySelector('[data-live-modal-pdf]')?.removeAttribute('src'); }, 250);
    });
  }

  document.querySelectorAll('[data-live-img-edit]').forEach(setupLiveImageEdit);
}

function setupLiveImageEdit(edit) {
  const max = Number(edit.dataset.max);
  const input = edit.querySelector('[data-live-img-input]');
  const note = edit.querySelector('[data-live-img-note]');
  const addBtn = edit.querySelector('.live-img-edit__add');
  const list = edit.querySelector('.live-img-edit__list');
  // 選んだ画像をためておく入れ物。ファイル選択は選ぶたびに前の選択が消えるので、ここに足していって、input.files に入れ直す
  const picked = new DataTransfer();
  const pending = []; // 追加予定のプレビュー（✕で取り消せる）
  const shown = new WeakSet(); // もう出したファイル。新しく足した分だけアニメーションさせる（作り直しで全部が動かないように）
  const sync = () => {
    input.files = picked.files;
    pending.splice(0).forEach((el) => { URL.revokeObjectURL(el.dataset.url); el.remove(); });
    [...picked.files].forEach((f, i) => {
      const url = URL.createObjectURL(f);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'live-img-edit__item live-img-edit__item--new' + (shown.has(f) ? '' : ' is-pop');
      shown.add(f);
      el.dataset.url = url;
      el.setAttribute('aria-label', '追加を取り消し');
      // 画像以外（バンドの PDF・MP3）はアイコン
      const thumb = f.type.startsWith('image/') ? `<img src="${url}" alt="">`
        : `<span class="icon live-img-edit__file" aria-hidden="true">${isAudio(f) ? 'music_note' : 'picture_as_pdf'}</span>`;
      el.innerHTML = `${thumb}<span class="live-img-edit__x"><span class="icon" aria-hidden="true">close</span></span>`;
      el.addEventListener('click', () => {
        const next = new DataTransfer();
        [...picked.files].forEach((g, j) => { if (j !== i) next.items.add(g); });
        picked.items.clear();
        [...next.files].forEach((g) => picked.items.add(g));
        sync();
      });
      list.appendChild(el);
      pending.push(el);
    });
    update();
  };
  // MP3 は別の上限（サーバーが数える）なので、ここでは数えない
  const isAudio = (f) => /\.mp3$/i.test(f.name);
  const room = () => max - edit.querySelectorAll('[data-live-img-remove]:not(:checked)').length - [...picked.files].filter((f) => !isAudio(f)).length;
  function update() {
    const left = room();
    addBtn.classList.toggle('is-disabled', left <= 0);
    note.textContent = '';
  }
  input.addEventListener('change', () => {
    const over = [...input.files].filter((f) => !isAudio(f)).length > room();
    // 今回選んだ分を足す（上限を超える分は入れない）
    for (const f of [...input.files]) { if (isAudio(f) || room() > 0) picked.items.add(f); }
    sync();
    if (over) note.textContent = `${max}枚までです`;
  });
  // 削除のチェックを外すと空きが減るので数え直す
  edit.querySelectorAll('[data-live-img-remove]').forEach((c) => c.addEventListener('change', update));
  update();
}

/* ---------------------------------------------------------------------
 * 楽器の管理（instruments.php）: 色コードの入力欄
 *   カラーピッカー（<input type="color">）と、色コード（#0f9ba0）を打つ欄を、お互いに写し合う。
 *   送られる（name がある）のはピッカーだけ。ここは「打った色をピッカーに入れる」役目
 *   形が正しいか（#rrggbb か）はサーバー側の is_hex_color() が必ず確かめるので、ここは入力の助けだけ
 * ------------------------------------------------------------------- */
function setupInstrumentHex() {
  // 6 桁の 16 進数（先頭の # は付けても付けなくてもよい。大文字でもよい）
  const HEX = /^#?([0-9a-f]{6})$/i;
  document.querySelectorAll('[data-inst-hex]').forEach((text) => {
    const picker = text.closest('.inst-admin__colorbox')?.querySelector('[data-inst-color]');
    if (!picker) return;

    // 打つたびに: 正しい形ならピッカーに写す（# が無くても、大文字でも、'#' 付きの小文字にそろえる）。違う形なら赤い枠にする
    //   ピッカーにも input を出す（自動保存 setupAutoform・プレビューがピッカーを聞いている）。そのときは下のピッカー → 色コード欄の書き戻しをしない
    let fromText = false;
    text.addEventListener('input', () => {
      const m = HEX.exec(text.value.trim());
      text.classList.toggle('is-invalid', !m && text.value.trim() !== '');
      if (!m || picker.value === '#' + m[1].toLowerCase()) return;
      picker.value = '#' + m[1].toLowerCase();
      fromText = true;
      picker.dispatchEvent(new Event('input', { bubbles: true }));
      fromText = false;
    });

    // 欄から出たとき: 形が違ったままなら、今のピッカーの色に戻す（変な値のまま保存してしまわないように）。正しければ整える
    text.addEventListener('blur', () => {
      text.value = picker.value;
      text.classList.remove('is-invalid');
    });

    // ピッカーで選んだとき: 色コードの欄にも写す
    picker.addEventListener('input', () => {
      if (fromText) return;
      text.value = picker.value;
      text.classList.remove('is-invalid');
    });
  });
}

/**
 * 楽器の色の自前ピッカー（H・S・L のスライダー）。
 *   なぜ自前か: ブラウザ／OS 標準のピッカーの「カスタム」画面は、サイト側から初期値をいじれない。
 *   なので標準の <input type="color"> は「値を持つだけ」の部品にして隠し、押せる色見本ボタンから自前のポップアップを開く。
 *   開いた瞬間に、いま選ばれている色を HSL（色相 H 0〜360 / 彩度 S 0〜100 / 明度 L 0〜100）に直した値が入る。
 *   スライダーを動かすたび、input[type=color] の値を書き換えて input イベントを出す
 *   → 色コード欄・プレビュー・自動保存が、標準ピッカーのときと同じように反応する（それぞれ別の関数がこのイベントを聞いている）。
 *   JS が動かない環境では標準のピッカーがそのまま見えて使える（段階的な機能追加 = プログレッシブエンハンスメント）。
 */
function setupInstrumentColorPicker() {
  const pickers = document.querySelectorAll('[data-inst-color]');
  if (!pickers.length) return;

  // ---- 色の変換（16進 #rrggbb ⇔ HSL）----
  const hexToHsl = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  };
  const hslToHex = (h, s, l) => {
    s /= 100; l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
  };

  // ---- ポップアップ（ページに1つだけ作って使い回す）----
  const AXES = [['h', 'H', 360], ['s', 'S', 100], ['l', 'L', 100]];
  const ranges = {}, numbers = {};
  const swatch = mkEl('div', 'cpick__swatch');
  const code = mkEl('span', 'cpick__code');
  const pop = mkNode('div', { class: 'cpick', role: 'dialog', 'aria-label': '色の調整', hidden: true }, mkNode('div', { class: 'cpick__head' }, swatch, code));
  AXES.forEach(([key, label, max]) => {
    // 同じ値を、スライダー（指で動かす）と数字の欄（打ち込む）の両方で持つ。どちらを変えても反対側に写す
    ranges[key] = mkNode('input', { type: 'range', min: 0, max, step: 1, 'aria-label': label });
    numbers[key] = mkNode('input', { type: 'number', min: 0, max, step: 1, inputmode: 'numeric', 'aria-label': label + 'の値' });
    pop.append(mkNode('label', { class: 'cpick__row' }, mkEl('span', 'cpick__label', label), ranges[key], numbers[key]));
  });
  document.body.append(pop);

  let current = null; // いま開いている {picker, btn}
  let dirty = false;  // 開いてから色を変えたか（閉じるときの change = 即保存を出すか決める）
  const val = (key) => Math.min(Number(ranges[key].max), Math.max(0, Math.round(Number(ranges[key].value) || 0)));

  /** スライダーの背景（色の帯）を、いまの値に合わせて描き直す。見た目のためだけ */
  const paintTracks = () => {
    const [h, s, l] = [val('h'), val('s'), val('l')];
    ranges.h.style.setProperty('--track', 'linear-gradient(to right,' + [0, 60, 120, 180, 240, 300, 360].map((d) => `hsl(${d} ${s}% ${l}%)`).join(',') + ')');
    ranges.s.style.setProperty('--track', `linear-gradient(to right, hsl(${h} 0% ${l}%), hsl(${h} 100% ${l}%))`);
    ranges.l.style.setProperty('--track', `linear-gradient(to right, #000, hsl(${h} ${s}% 50%), #fff)`);
    const hex = hslToHex(h, s, l);
    swatch.style.background = hex;
    code.textContent = hex;
  };

  const sync = (picker, btn) => { btn.style.background = picker.value; };

  /** スライダー・数字の変更 → 色を計算して input[type=color] に入れる */
  const apply = () => {
    if (!current) return;
    const hex = hslToHex(val('h'), val('s'), val('l'));
    paintTracks();
    current.picker.value = hex;
    sync(current.picker, current.btn);
    current.picker.dispatchEvent(new Event('input', { bubbles: true }));
    dirty = true;
  };
  AXES.forEach(([key]) => {
    ranges[key].addEventListener('input', () => { numbers[key].value = ranges[key].value; apply(); });
    numbers[key].addEventListener('input', () => {
      if (numbers[key].value === '') return; // 打ち直し中（空）は何もしない
      ranges[key].value = numbers[key].value;
      numbers[key].value = ranges[key].value; // 範囲外（400 など）は範囲内に丸めた値に直す
      apply();
    });
  });

  const close = () => {
    if (!current) return;
    const { picker } = current;
    current = null;
    pop.hidden = true;
    if (dirty) picker.dispatchEvent(new Event('change', { bubbles: true })); // 閉じたら待たずに保存（自動保存は change を即保存として扱う）
    dirty = false;
  };

  const open = (picker, btn) => {
    current = { picker, btn };
    dirty = false;
    // ここが肝: いま選ばれている色を HSL にして、スライダーと数字の初期値にする
    const [h, s, l] = hexToHsl(picker.value);
    ranges.h.value = numbers.h.value = h;
    ranges.s.value = numbers.s.value = s;
    ranges.l.value = numbers.l.value = l;
    paintTracks();
    pop.hidden = false;
    // ボタンの真下に置く。右にはみ出すときは画面内へ寄せる（スマホ対策）
    const r = btn.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8));
    pop.style.left = `${left + window.scrollX}px`;
    pop.style.top = `${r.bottom + window.scrollY + 6}px`;
  };

  pickers.forEach((picker) => {
    const btn = mkNode('button', { type: 'button', class: 'cpick-btn', 'aria-label': picker.getAttribute('aria-label') || '色' });
    sync(picker, btn);
    picker.hidden = true; // 標準のピッカーは値を持つだけにして隠す（フォーム送信の値としては今まで通り使われる）
    picker.after(btn);
    btn.addEventListener('click', () => (current && current.btn === btn ? close() : (close(), open(picker, btn))));
    // 色コード欄に打った色・ほかの経路で変わった色を、見本ボタンにも写す
    picker.addEventListener('input', () => sync(picker, btn));
    picker.closest('.inst-admin__colorbox')?.querySelector('[data-inst-hex]')?.addEventListener('input', () => sync(picker, btn));
  });

  // 外を押す・Esc・スクロール（表が横にスクロールするとボタンの位置がずれるため）で閉じる
  document.addEventListener('pointerdown', (e) => {
    if (current && !pop.contains(e.target) && !current.btn.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('scroll', (e) => { if (current && !pop.contains(e.target)) close(); }, true);
}

/**
 * 楽器の管理（instruments.php）の「表示」欄: 実際のラベルを、色・略称を変えた瞬間にその場で更新する。
 *   色: ピッカー（input.inst-admin__color）か色コード欄を変えると、プレビューの --pv（CSS 変数）に色を入れ直す
 *   略称: 略称の入力欄の文字を、プレビューのラベルの文字に写す
 *   ※ 見た目の計算（ダークでの明るさ調整）は CSS 側。JS は値を入れるだけ（保存はこれまでどおり「保存」ボタン）
 */
function setupInstrumentPreview() {
  document.querySelectorAll('[data-inst-preview]').forEach((preview) => {
    const box = preview.closest('[data-inst-box]');
    const picker = box?.querySelector('[data-inst-color]');
    const short = box?.querySelector('input[name="short_name"]');
    if (!picker) return;
    // 色コード欄の入力も setupInstrumentHex がピッカーに写して input を出すので、ピッカーだけ聞けばよい
    picker.addEventListener('input', () => paintInstrumentPreview(preview, picker.value));
    short?.addEventListener('input', () => paintInstrumentPreview(preview, '', short.value.trim()));
  });
}

/* 名義の入力欄: 匿名にチェックが入っているあいだは入力できない。送信した名義は次回の初期値になる（このブラウザだけ） */
function setupAliasField() {
  const KEY = 'abbey.alias';
  document.querySelectorAll('[data-alias-field]').forEach((box) => {
    const name = box.querySelector('input[type="text"]');
    const anon = box.querySelector('input[type="checkbox"]');
    try { name.value = localStorage.getItem(KEY) ?? ''; } catch (e) { /* 保存が使えなくても入力はできる */ }
    box.closest('form')?.addEventListener('submit', () => {
      if (anon.checked) { return; } // 匿名のときは名義を送らないので、前回の名義を残す
      try { localStorage.setItem(KEY, name.value.trim()); } catch (e) { /* 同上 */ }
    });
    const sync = () => { name.disabled = anon.checked; };
    anon.addEventListener('change', sync);
    sync();
    // 説明: ⓘ を押すと開閉。外を押しても閉じる
    const btn = box.querySelector('[data-alias-info]');
    const pop = box.querySelector('.alias-field__pop');
    const toggle = (open) => { pop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(pop.hidden); });
    btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(pop.hidden); } });
    document.addEventListener('click', () => toggle(false));
  });
}

/* 楽器ラベル（.part）のポップアップは、共通の data-tip（setupTip）に統一した。
   以前ここにあった専用のポップアップ（.part-tip）は二重に出るので削除 */

/**
 * ライブ音源の編集状況（setlist_jobs.php?tab=chapter）の「MP3 を紐付け」。ドライブのフォルダの「動画ID.mp3」をバンドに紐付け（api_yt_drive.php）、
 * バンドにもスペシャルコンテンツにも無い動画を、開け閉めできる欄に動画のタイトルで並べる（タイトルが無ければファイル名）
 * 紐付けたフォルダは下の一覧（[data-yt-drive-folders]）に並ぶ。一覧のフォームは data-yt-drive にフォルダ ID を持ち、
 * 「紐付け直す」で古いフォルダを解除して URL のフォルダを紐付け、「紐付けを解除」でそのフォルダの MP3 をバンドから外す
 */
function setupYtDrive() {
  const box = document.querySelector('[data-yt-drive-folders]');
  if (!box) return;
  const list = box.querySelector('[data-yt-drive-list]');
  const rowOf = (folder) => [...list.querySelectorAll('[data-yt-drive]')].find((f) => f.dataset.ytDrive === folder);
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-yt-drive-remove]');
    if (!btn || !(await askYesNo('このフォルダの MP3 をバンドから外しますか？'))) return;
    const form = btn.closest('[data-yt-drive]');
    btn.disabled = true;
    try {
      const { count } = await apiPost('api_yt_drive', { remove: form.dataset.ytDrive }, '解除できませんでした');
      flashToast(`${count}本の紐付けを解除しました`);
      form.remove();
      box.hidden = !list.children.length;
    } catch (err) {
      flashToast(err.message, 'error');
      btn.disabled = false;
    }
  });
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-yt-drive]');
    if (!form) return;
    e.preventDefault();
    const miss = form.querySelector('[data-yt-drive-miss]');
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const { count, folder, name, unmatched } = await apiPost('api_yt_drive', { url: form.url.value, old: form.dataset.ytDrive }, '紐付けられませんでした');
      flashToast(`${count}本を紐付けました`);
      if (form.dataset.ytDrive) {
        form.dataset.ytDrive = folder;
        form.querySelector('[data-yt-drive-name]').textContent = name || '';
      } else if (!rowOf(folder)) { // 新しいフォルダは一覧に足す
        const row = box.querySelector('[data-yt-drive-row]').content.firstElementChild.cloneNode(true);
        row.dataset.ytDrive = folder;
        row.url.value = form.url.value;
        row.querySelector('[data-yt-drive-name]').textContent = name || '';
        list.append(row);
        box.hidden = false;
        form.url.value = '';
      }
      miss.querySelector('summary').textContent = `紐付けなかった動画 ${unmatched.length}本`;
      miss.querySelector('ul').replaceChildren(...unmatched.map(({ name, video_id: vid, title }) => {
        const li = document.createElement('li');
        li.append(vid ? Object.assign(document.createElement('a'), { href: `https://www.youtube.com/watch?v=${vid}`, target: '_blank', rel: 'noopener noreferrer', textContent: title || name }) : name);
        return li;
      }));
      miss.hidden = !unmatched.length;
    } catch (err) {
      flashToast(err.message, 'error');
    }
    btn.disabled = false;
  });
}

/**
 * ライブ音源の編集状況（setlist_jobs.php）の失敗の再試行。通常の速度（flex=1）で曲の検出をやり直し、状態を「待機中」にする
 * api_setlist_detect.php は $_POST を読むので FormData で送る（setlist_detect.js と同じ）
 */
function setupDetectRetry() {
  document.querySelectorAll('[data-detect-retry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const body = new FormData();
      body.append('band_id', btn.dataset.detectRetry);
      body.append('src', btn.dataset.src || '');
      body.append('flex', '1');
      const res = await fetch('api_setlist_detect', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() }, body }).catch(() => null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) {
        flashToast(json.error || '解析を始められませんでした', 'error');
        btn.disabled = false;
        return;
      }
      const row = btn.closest('tr, li'); // tr: 上の表の再試行、li: 下のセットリストの行の「解析」
      let s = row.querySelector('[data-chapter-state]');
      if (!s) {
        s = document.createElement('span');
        s.className = 'job-state';
        btn.before(s);
      }
      s.dataset.chapterState = 'queued';
      s.textContent = '待機中';
      s.removeAttribute('data-tip');
      const speed = row.querySelector('[data-detect-flex]');
      if (speed) speed.textContent = '通常';
      btn.remove();
    });
  });
}

/**
 * ライブ音源の編集状況（setlist_jobs.php?tab=chapter）の「未解析を解析」。api_chapter_bulk.php に頼んで、画面は移らずに状態だけ「待機中」にする
 * セトリの無いバンドの曲の検出（api_setlist_bulk.php）も一緒に頼む
 */
function setupChapterBulk() {
  // 行の「解析」ボタンを「待機中」に替える（未解析の行は状態のラベルが無いので作る）
  const markQueued = (btn) => {
    let s = btn.closest('tr, li').querySelector('[data-chapter-state]'); // tr: 上の表の再試行、li: 下の行の「解析」
    if (!s) {
      s = document.createElement('span');
      s.className = 'job-state';
      btn.before(s);
    }
    s.dataset.chapterState = 'queued';
    s.textContent = '待機中';
    s.removeAttribute('data-tip');
    s.style.cursor = '';
    btn.remove();
  };
  // 行の「解析」: その1本だけ（api_chapter_bulk.php に band_id と key を足す）
  document.querySelectorAll('[data-chapter-one]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const body = { live_id: Number(btn.closest('[data-chapter-live]').dataset.chapterLive), band_id: Number(btn.dataset.band), key: btn.dataset.chapterOne };
      try {
        if (!(await apiPost('api_chapter_bulk', body, '解析を始められませんでした')).count) throw new Error('解析対象がありませんでした');
      } catch (e) {
        flashToast(e.message, 'error');
        btn.disabled = false;
        return;
      }
      markQueued(btn);
    });
  });
  document.querySelectorAll('[data-chapter-bulk]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const live = btn.closest('[data-chapter-live]');
      btn.disabled = true;
      const body = { live_id: Number(live.dataset.chapterLive) };
      // チャプターと、セトリの無いバンドの曲の検出（api_setlist_bulk.php）は別の裏の処理で並んで進む
      const [chap, det] = await Promise.allSettled([
        apiPost('api_chapter_bulk', body, '解析を始められませんでした'),
        apiPost('api_setlist_bulk', body, '曲の解析を始められませんでした'),
      ]);
      if (chap.status === 'fulfilled' && chap.value.count) {
        live.querySelectorAll('[data-chapter-one]').forEach(markQueued); // 未解析・失敗の行（ボタンがあるのはその行だけ）
      }
      const msg = [
        chap.status === 'fulfilled' ? (chap.value.count ? `${chap.value.count}本を解析します` : '') : chap.reason.message,
        det.status === 'fulfilled' ? (det.value.count ? `${det.value.count}バンドの曲を解析します` : '') : det.reason.message,
      ].filter(Boolean);
      const failed = chap.status === 'rejected' || det.status === 'rejected';
      flashToast(msg.join('・') || '未解析の動画はありません', failed ? 'error' : undefined);
      if (failed) btn.disabled = false;
      else btn.remove();
    });
  });
}

/**
 * 変更履歴: 行を押すと、中央のモーダル（#history-sheet。狭い画面）にその変更の「変更前 → 変更後」を読み込む
 *   一覧を開くたびに全部の差分を計算すると重いので、開いたときに1件ずつ読む（一度読んだものは覚えておく）
 */
function setupHistorySheet() {
  const sheet = document.getElementById('history-sheet');
  const pane = document.getElementById('history-pane');
  if (!sheet || !pane) return;
  const wide = window.matchMedia('(min-width: 1000px)');
  const cache = new Map();
  let current = null;
  const parts = (box) => ({
    title: box.querySelector('.modal__title'),
    meta: box.querySelector('.history-sheet__meta'),
    diff: box.querySelector('.history-sheet__diff'),
    foot: box.querySelector('.history-sheet__foot'),
  });
  async function show(btn) {
    const op = btn.dataset.historyOp;
    current = op;
    document.querySelectorAll('.history-row__main.is-selected').forEach((b) => b.classList.remove('is-selected'));
    const isWide = wide.matches;
    if (isWide) btn.classList.add('is-selected');
    const t = parts(isWide ? pane : sheet);
    t.title.textContent = btn.querySelector('.history-row__summary').textContent;
    t.meta.innerHTML = btn.querySelector('.history-row__meta').innerHTML;
    t.meta.querySelector('.history-row__restored')?.remove(); // 詳細では下に文で出す
    t.foot.replaceChildren(btn.parentElement.querySelector('template[data-history-foot]').content.cloneNode(true));
    if (!isWide) openSheet(sheet);
    if (cache.has(op)) { t.diff.innerHTML = cache.get(op); return; }
    t.diff.innerHTML = '<p class="muted small">読み込み中…</p>';
    try {
      const res = await fetch(btn.dataset.diffSrc, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(res.status);
      const html = await res.text(); // サーバーが h() を通して作った HTML
      cache.set(op, html);
      if (current === op) t.diff.innerHTML = html;
    } catch (err) {
      if (current === op) t.diff.innerHTML = '<p class="muted small">読み込めませんでした</p>';
    }
  }
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-history-op]');
    if (!btn || e.target.closest('[data-tip]')) return; // 戻し済みのアイコンはポップアップだけ
    show(btn);
  });
  // 広い画面では、最初から先頭の履歴を選んでおく（右の欄が空にならないように）
  const first = document.querySelector('[data-history-op]');
  if (first && wide.matches) show(first);
  else pane.hidden = true;
  wide.addEventListener('change', () => { pane.hidden = !wide.matches; if (wide.matches && first && !document.querySelector('.is-selected')) show(first); });
}

/**
 * アーティストの管理: チェックした数をバーに出し、1つも無いときは実行ボタンを押せなくする
 */
function setupOmnibusCount() {
  const count = document.querySelector('[data-omnibus-count]');
  const submit = document.querySelector('[data-omnibus-submit]');
  if (!count || !submit) return;
  const update = () => {
    const n = document.querySelectorAll('[data-omnibus-check]:checked').length;
    count.textContent = String(n);
    submit.disabled = n === 0;
  };
  document.addEventListener('change', (e) => { if (e.target.closest('[data-omnibus-check]')) update(); });
  update();
}
