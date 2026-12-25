/* =====================================================================
 *  assets/versus_wait.js — 対戦の待機中に、ほかのページで「待機中」を浮かせる（partials/footer.php の [data-versus-wait]）
 *  開いている間は api_versus_mine.php を呼んで待機を続ける。始まったら表示が変わる。押すと部屋を開く
 *  待機の画面（reversi_vs.js・daifugo.js・gakkiya_lobby.js）も versusJoined を使う
 * ===================================================================== */

/** 前に見たときから増えた人を「○○が入室しました」と知らせる。key = 'daifugo:12'、names = 自分以外の名前。初めて見る部屋では出さない */
function versusJoined(key, names) {
  const KEY = 'versus-joined';
  try { // ページを移っても1回だけ出すため、タブを閉じるまで覚える。使えない環境では出さない
    const saved = JSON.parse(sessionStorage.getItem(KEY)) || {};
    const before = saved[key] || names;
    names.filter((n) => !before.includes(n)).forEach((n) => flashToast(`${n}が入室しました`, 'info'));
    sessionStorage.setItem(KEY, JSON.stringify({ ...saved, [key]: names }));
  } catch { /* 同上 */ }
}

document.addEventListener('DOMContentLoaded', () => {
  const box = document.querySelector('[data-versus-wait]');
  if (!box) return;
  let timer = 0;
  let loading = false;

  // 今開いている部屋は、その画面が自分で待機を続ける
  const here = ({ url }) => {
    const to = new URL(url, document.baseURI);
    return to.pathname === location.pathname.replace(/\.php$/, '') && to.searchParams.get('room') === new URLSearchParams(location.search).get('room');
  };

  /** 描いて、続けて調べる必要があれば true */
  function render(all) {
    const rooms = all.filter((r) => !here(r));
    rooms.forEach((r) => versusJoined(r.key, r.others));
    const state = JSON.stringify(rooms.map((r) => [r.key, r.started]));
    if (box.dataset.state !== state) { // 同じ内容で作り直すと、押している途中のリンクが消える
      box.dataset.state = state;
      box.replaceChildren(...rooms.map((r) => {
        return mkNode('a', { class: `versus-wait__room${r.started ? ' is-started' : ''}`, href: r.url },
          mkNode('span', { class: r.started ? 'icon' : 'loading__spinner', text: r.started ? 'play_arrow' : '', 'aria-hidden': 'true' }),
          mkNode('span', { class: 'versus-wait__name', text: r.name }),
          mkNode('span', { class: 'versus-wait__state', text: r.started ? '対戦が始まりました' : '待機中' }));
      }));
      box.hidden = !rooms.length;
    }
    return rooms.length > 0;
  }

  async function load() {
    clearTimeout(timer);
    if (loading) return;
    loading = true;
    let more = true;
    try {
      const res = await postJson('api_versus_mine.php', {});
      if (res.ok) more = render((await res.json()).rooms);
      else more = res.status !== 401;
    } catch { /* 次の回で取り直す */ }
    loading = false;
    if (more) timer = setTimeout(load, 5000);
  }

  if (render(JSON.parse(box.dataset.versusWait))) load();
  // ブラウザの「戻る」で前の画面がそのまま出たときは、待機を始める前の内容なので調べ直す
  window.addEventListener('pageshow', (e) => { if (e.persisted) load(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !box.hidden) load(); });
});
