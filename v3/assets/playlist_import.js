// セトリ編集の「プレイリストから取り込む」（songs_edit.php の [data-playlist-import]）
//   リンク（またはスクショ・Spotify のログイン後に選んだプレイリスト）を api_playlist_import に送り、読めた曲を
//   songs_edit に POST する（from_sheet と同じ流れ。保存はまだせず、カードに並べて確認してもらう）
const box = document.querySelector('[data-playlist-import]');
if (box) {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const url = box.querySelector('[data-pl-url]');
  const files = box.querySelector('[data-pl-files]');
  const select = box.querySelector('[data-pl-select]');
  const login = box.querySelector('[data-pl-login]');
  const go = box.querySelector('[data-pl-go]');
  const status = box.querySelector('[data-pl-status]');
  const say = (text) => { status.hidden = !text; status.textContent = text; };

  const call = async (body) => {
    const res = await fetch('api_playlist_import', { method: 'POST', headers: { 'X-CSRF-Token': csrf }, body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '読み取れませんでした');
    return json;
  };

  // 読めた曲を songs_edit に送る。置き換えにチェックが無ければ、いまの曲の後ろに足す
  const submit = (songs) => {
    const form = Object.assign(document.createElement('form'), { method: 'post', action: box.dataset.action });
    const add = (name, value) => form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
    add('csrf', csrf);
    add('band_id', new URL(box.dataset.action, location.href).searchParams.get('band'));
    add('from_sheet', '1');
    add('from_playlist', '1');
    if (!box.querySelector('[data-pl-replace]')?.checked) add('append', '1');
    songs.forEach((s) => { add('titles[]', s.title); add('tracks[]', s.track || ''); });
    document.body.append(form);
    form.submit();
  };

  const run = async (body) => {
    go.disabled = true;
    say('読み取り中…');
    try {
      submit((await call(body)).songs);
    } catch (e) {
      say(e.message);
      go.disabled = false;
    }
  };

  // Spotify にログイン済み: 自分のプレイリストを選べる
  if (select && 'spLogin' in box.dataset) {
    const body = new FormData();
    body.append('list', '1');
    call(body).then(({ playlists }) => {
      playlists.forEach((p) => select.append(new Option(p.name, p.id)));
      select.hidden = !playlists.length;
    }).catch((e) => say(e.message));
  }

  go.addEventListener('click', () => {
    const body = new FormData();
    if (files) {
      if (!files.files.length) return say('スクリーンショットを選んでください');
      [...files.files].forEach((f) => body.append('images[]', f));
    } else if (select && !select.hidden && !url.value.trim()) {
      body.append('spotify', select.value);
    } else {
      if (!url.value.trim()) return say('リンクを貼ってください');
      body.append('url', url.value.trim());
    }
    run(body);
  });
}
