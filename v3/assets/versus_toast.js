/* =====================================================================
 *  assets/versus_toast.js — ゲームの画面で、対戦の相手を待っている人をトーストで知らせる
 *  読み込むページは lib/versus.php の VERSUS_TOAST_PAGES。同じ部屋は1回だけ（タブを閉じるまで覚える）。押すと部屋を開く
 * ===================================================================== */
(() => {
  const KEY = 'versus-toast';
  let timer = 0;
  let loading = false;

  function show(rooms) {
    let seen = [];
    try { seen = JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { /* 使えない環境では毎回出す */ }
    rooms.filter((r) => !seen.includes(r.key)).forEach((r) => {
      seen.push(r.key);
      const a = document.createElement('a');
      a.className = 'flash flash--info';
      a.setAttribute('role', 'status');
      a.href = r.url;
      a.textContent = r.text;
      showToast(a);
    });
    try { sessionStorage.setItem(KEY, JSON.stringify(seen.slice(-50))); } catch { /* 同上 */ }
  }

  async function load() {
    clearTimeout(timer);
    if (loading || document.hidden) return; // 見えるようになったら visibilitychange で再開する
    loading = true;
    let stop = false;
    try {
      const res = await postJson('api_versus_waiting.php', {});
      if (res.ok) show((await res.json()).rooms);
      stop = res.status === 401;
    } catch { /* 次の回で取り直す */ }
    loading = false;
    if (!stop) timer = setTimeout(load, 10000);
  }
  document.addEventListener('visibilitychange', load);
  load();
})();
