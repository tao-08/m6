// セトリ編集の「プレイリストから曲を登録」（songs_edit.php の チップ [data-playlist-open] と、中のモーダル [data-playlist-import]）
//   リンク（またはスクショ）を api_playlist_import で読み、曲の一覧を出す。
//   チェックした曲だけを songs_edit に POST する（from_sheet と同じ流れ。保存はまだせず、カードに並べて確認してもらう）
const box = document.querySelector('[data-playlist-import]'); // <dialog>
if (box) {
  document.querySelector('[data-playlist-open]').addEventListener('click', () => box.showModal());
  box.querySelector('[data-pl-close]').addEventListener('click', () => box.close());
}
// 使う音楽アプリが未設定のときは [data-pl-go] が無い（設定画面への案内だけ）
if (box?.querySelector('[data-pl-go]')) {
  const MAX = 15; // 1バンドの曲の上限（songs_edit.php の保存と同じ）
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const url = box.querySelector('[data-pl-url]');
  const files = box.querySelector('[data-pl-files]');
  const go = box.querySelector('[data-pl-go]');
  const label = box.querySelector('[data-pl-label]');
  const list = box.querySelector('[data-pl-songs]');
  const all = box.querySelector('[data-pl-all]');
  const allBox = all.querySelector('input');
  const replace = box.querySelector('[data-pl-replace]');
  const status = box.querySelector('[data-pl-status]');
  const existing = Number(box.dataset.existing) || 0;
  const bandArtist = box.dataset.artist || ''; // バンドのアーティスト（オムニバスは空）
  let songs = null; // 読めた曲。null = まだ読んでいない（ボタンは「読み取る」）
  const say = (text) => { status.hidden = !text; status.textContent = text; };

  const call = async (body) => {
    const res = await fetch('api_playlist_import', { method: 'POST', headers: { 'X-CSRF-Token': csrf }, body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '読み取れませんでした');
    return json;
  };

  const boxes = () => [...list.querySelectorAll('input')];
  // 取り込める数 = 15 - いまの曲（置き換えるなら 0）。上限に達したら、残りのチェックを止める
  const room = () => Math.max(0, MAX - (replace?.checked ? 0 : existing));
  const refresh = () => {
    const n = boxes().filter((b) => b.checked).length;
    boxes().forEach((b) => { b.disabled = !b.checked && n >= room(); });
    const full = Math.min(boxes().length, room()); // 入れられる最大の数
    allBox.checked = full > 0 && n === full;
    allBox.indeterminate = n > 0 && n < full;
    say(songs ? `${n} / ${room()}` : '');
  };

  // 比べるときは、大文字小文字・全角半角・空白・記号の違いを無視する
  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  // 最初にチェックする曲: 4曲以下なら全部。それより多ければ、バンドのアーティストの曲だけ（無ければ全部）。どれも15曲の上限まで
  const autoPick = (found) => {
    const same = bandArtist ? found.map((s) => s.artist.split(/\s*[,、/&]\s*/).some((a) => norm(a) !== '' && norm(a) === norm(bandArtist))) : [];
    const picks = found.length <= 4 || !same.includes(true) ? found.map(() => true) : same;
    let left = room();
    return picks.map((p) => p && left-- > 0);
  };

  const reset = () => { songs = null; list.hidden = true; all.hidden = true; list.replaceChildren(); label.textContent = '読み取る'; say(''); };

  const show = (found) => {
    songs = found;
    const pick = autoPick(found);
    list.replaceChildren(...found.map((s, i) => {
      const li = document.createElement('li');
      const l = document.createElement('label');
      l.className = 'check';
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', value: i, checked: pick[i] });
      const artist = Object.assign(document.createElement('span'), { className: 'muted playlist-songs__artist', textContent: s.artist });
      l.append(cb, s.title, artist); // 文字は append(文字列) / textContent なので、曲名に < > が入っていても安全
      li.append(l);
      return li;
    }));
    list.hidden = false;
    all.hidden = false;
    label.textContent = '取り込む';
    refresh();
  };

  // 読めた曲のうち、チェックしたものを songs_edit に送る。置き換えにチェックが無ければ、いまの曲の後ろに足す
  const submit = (picked) => {
    const form = Object.assign(document.createElement('form'), { method: 'post', action: box.dataset.action });
    // form.append ではなく appendChild: append という名前の入力（足す印）が form.append を隠してしまう
    const add = (name, value) => form.appendChild(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
    add('csrf', csrf);
    add('band_id', new URL(box.dataset.action, location.href).searchParams.get('band'));
    add('from_sheet', '1');
    add('from_playlist', '1');
    if (!replace?.checked) add('append', '1');
    picked.forEach((s) => { add('titles[]', s.title); add('tracks[]', s.track || ''); });
    document.body.append(form);
    form.submit();
  };

  const read = async (body) => {
    go.disabled = true;
    say('読み取り中…');
    try {
      show((await call(body)).songs);
    } catch (e) {
      reset();
      say(e.message);
    }
    go.disabled = false;
  };

  list.addEventListener('change', refresh);
  // すべて選択: 上から入る分まで（15曲の上限を超えない）。外すと全部外す
  allBox.addEventListener('change', () => {
    boxes().forEach((b, i) => { b.checked = allBox.checked && i < room(); });
    refresh();
  });
  // 置き換えの切り替えで取り込める数が変わる: 上から入る分だけチェックし直す
  replace?.addEventListener('change', () => {
    if (!songs) return;
    const pick = autoPick(songs);
    boxes().forEach((b, i) => { b.checked = pick[i]; });
    refresh();
  });
  // リンクとスクショはどちらか一方: 片方を入れたら、もう片方は空にする
  url?.addEventListener('input', () => { files.value = ''; reset(); });
  files.addEventListener('change', () => { if (url) url.value = ''; reset(); });

  go.addEventListener('click', () => {
    if (songs) { // 2回目: チェックした曲を取り込む
      const picked = boxes().filter((b) => b.checked).map((b) => songs[Number(b.value)]);
      return picked.length ? submit(picked) : say('曲を選んでください');
    }
    const body = new FormData();
    if (files.files.length) {
      [...files.files].forEach((f) => body.append('images[]', f));
    } else if (url?.value.trim()) {
      body.append('url', url.value.trim());
    } else {
      return say(url ? 'リンクを貼るか、スクリーンショットを選んでください' : 'スクリーンショットを選んでください');
    }
    read(body);
  });
}
