/* =====================================================================
 *  assets/quiz_play.js — 写真当てクイズの回答画面（quiz_play.php）
 *  写真は出題の前にすべて受け取ってメモリに持つ。出題のときはサーバーの「開始の時刻」に合わせて出す。
 *  班の回答は班で1つ。ほかの端末が打っている間は入力できない。
 * ===================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('quiz-play');
  if (!root) return;
  const $ = (sel) => root.querySelector(sel);
  const STORE = 'quiz-player';

  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || null; } catch { return null; } };
  const write = (v) => { try { v ? localStorage.setItem(STORE, JSON.stringify(v)) : localStorage.removeItem(STORE); } catch { /* 保存できなくても、この画面では続けられる */ } };

  let player = read(); // {code, token}
  if (player && root.dataset.code && player.code !== root.dataset.code) player = null; // 別のクイズのリンクから来た
  let data = null;
  let offset = 0;
  let bestRtt = Infinity;
  let pollTimer = 0;
  let polling = false;

  const photos = new Map(); // id → 受け取った写真の blob URL
  let fetching = false;

  let photoId = 0; // 入力欄がいま向いている写真
  let pending = null; // まだ届いていない入力
  let sending = false;
  let typedAt = 0;

  const serverNow = () => Date.now() + offset;
  const input = $('[data-input]');

  async function api(body) {
    const res = await fetch('api_quiz.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      credentials: 'omit', signal: AbortSignal.timeout(8000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.error || '通信できません'), { status: res.status });
    return json;
  }

  function show(view) {
    $('[data-view="join"]').hidden = view !== 'join';
    $('[data-view="game"]').hidden = view === 'join';
    $('[data-view="lobby"]').hidden = view !== 'lobby';
    $('[data-view="question"]').hidden = view !== 'question';
  }

  function leave() {
    player = null;
    data = null;
    write(null);
    clearTimeout(pollTimer);
    photos.forEach((url) => URL.revokeObjectURL(url));
    photos.clear();
    show('join');
    lookup();
  }

  /* ---- 参加 ---- */
  const form = $('[data-view="join"]');
  async function lookup() {
    const code = form.code.value.trim();
    const teams = $('[data-join-teams]');
    const title = $('[data-join-title]');
    teams.replaceChildren();
    title.textContent = '';
    if (!/^\d{6}$/.test(code)) return;
    try {
      const res = await api({ action: 'lookup', code });
      title.textContent = res.title;
      teams.replaceChildren(...res.teams.map((no) => mkNode('button', {
        type: 'button', class: 'btn quiz-big', text: `${no}班`,
        onclick: async () => {
          try {
            const joined = await api({ action: 'join', code, team: no });
            player = { code, token: joined.token };
            write(player);
            poll();
          } catch (err) {
            title.textContent = err.message;
          }
        },
      })));
    } catch (err) {
      title.textContent = err.message;
    }
  }
  form.code.addEventListener('input', lookup);
  form.addEventListener('submit', (e) => e.preventDefault());

  /* ---- 写真の受け取り（1枚ずつ。失敗したら次の回でやり直す） ---- */
  async function fetchPhotos() {
    if (fetching || !data) return;
    fetching = true;
    // 出題中の写真を先に
    const list = [...data.photos].sort((a, b) => Number(b.id === data.q?.photo) - Number(a.id === data.q?.photo));
    for (const p of list) {
      if (photos.has(p.id)) continue;
      try {
        const res = await fetch(p.url, { signal: AbortSignal.timeout(30000) });
        if (!res.ok) continue;
        photos.set(p.id, URL.createObjectURL(await res.blob()));
        render();
      } catch { break; }
    }
    fetching = false;
  }

  const loadedCount = () => (data ? data.photos.filter((p) => photos.has(p.id)).length : 0);

  /* ---- 状況の取得 ---- */
  async function poll() {
    clearTimeout(pollTimer);
    if (!player || polling) return;
    polling = true;
    try {
      const sent = Date.now();
      const res = await api({ action: 'state', token: player.token, loaded: loadedCount() });
      const rtt = Date.now() - sent;
      // 往復が短いときほど、時刻のずれを正確に測れる
      if (rtt <= bestRtt + 200) {
        offset = res.now - (sent + rtt / 2);
        bestRtt = Math.min(bestRtt, rtt);
      }
      data = res;
      $('[data-offline]').hidden = true;
      render();
      fetchPhotos();
    } catch (err) {
      if (err.status === 401) {
        polling = false;
        leave();
        return;
      }
      $('[data-offline]').hidden = false;
    }
    polling = false;
    // 30台が同じ瞬間に聞きに来ないように、間隔を少しずらす
    pollTimer = setTimeout(poll, (data?.phase === 'question' ? 1000 : 2000) + Math.random() * 300);
  }

  /* ---- 表示 ---- */
  function render() {
    if (!data) return;
    const q = data.q;
    show(q ? 'question' : 'lobby');
    const total = data.photos.length;
    const loaded = loadedCount();
    $('[data-loaded]').textContent = `写真 ${loaded}/${total}`;

    const select = $('[data-team]');
    if (select.options.length !== data.teams.length) {
      select.replaceChildren(...data.teams.map((t) => mkNode('option', { value: t.no, text: `${t.no}班` })));
    }
    if (document.activeElement !== select) select.value = String(data.team);

    const mine = data.teams.find((t) => t.no === data.team);
    $('[data-lobby-text]').textContent = data.phase === 'end' ? '終了しました'
      : total && loaded === total ? '出題を待っています' : '写真を受信中';
    const ready = $('[data-ready]');
    ready.hidden = data.phase === 'end';
    ready.disabled = !total || loaded < total;
    ready.setAttribute('aria-pressed', String(!!mine?.ready));
    $('[data-teams]').replaceChildren(...data.teams.map((t) => mkNode('li', { class: `card quiz-team${t.ready ? ' is-ready' : ''}` },
      mkNode('strong', { text: `${t.no}班` }),
      mkNode('span', { class: 'tag', text: t.ready ? '準備OK' : '準備中' }))));

    if (!q) {
      photoId = 0;
      pending = null;
      return;
    }
    if (q.photo !== photoId || q.start !== Number(input.dataset.start)) { // 次の問題（同じ写真の出し直しを含む）
      photoId = q.photo;
      input.dataset.start = q.start;
      pending = null;
      input.value = q.text;
    } else if (pending === null && !sending && !(q.mine && Date.now() - typedAt < 3000) && input.value !== q.text) {
      input.value = q.text; // ほかの端末の入力を映す
    }
    $('[data-correct]').textContent = q.correct === undefined ? '' : `正解: ${q.correct}`;
    $('[data-answers]').replaceChildren(...(q.answers || []).map((a) => mkNode('li', { class: 'card' },
      mkNode('strong', { text: `${a.team}班` }), mkNode('span', { text: a.text || '無回答' }))));
    tick();
  }

  /** 開始・締め切りは、通信を待たずにこの端末の時計（サーバーに合わせたもの）で切り替える */
  function tick() {
    const q = data?.q;
    if (!q) return;
    const now = serverNow();
    const started = now >= q.start;
    const open = started && now < q.end;
    const url = photos.get(q.photo);
    const img = $('[data-img]');
    img.hidden = !(started && url);
    if (started && url && img.getAttribute('src') !== url) img.src = url;
    const count = $('[data-count]');
    count.hidden = started && !!url;
    count.textContent = started ? '写真を受信中' : String(Math.ceil((q.start - now) / 1000));
    $('[data-timer]').textContent = !started ? '' : open ? `残り ${Math.ceil((q.end - now) / 1000)}秒` : '締め切り';
    input.disabled = !open || q.locked;
    $('[data-status]').textContent = open && q.locked ? 'ほかの人が入力中' : pending !== null ? '送信中' : '';
  }

  /* ---- 回答の送信（打つたびに、前の送信が終わってから最新の内容だけ） ---- */
  async function flush() {
    if (sending || pending === null || !player) return;
    sending = true;
    const text = pending;
    const photo = photoId;
    try {
      const res = await api({ action: 'answer', token: player.token, photo, text });
      if (pending === text) pending = null;
      if (!res.accepted) { // ほかの端末が先に打っていた
        pending = null;
        input.value = res.text;
      }
    } catch (err) {
      if (err.status === 409) pending = null; // 締め切り
    }
    sending = false;
    tick();
    if (pending !== null) setTimeout(flush, 700);
  }
  input.addEventListener('input', () => {
    pending = input.value;
    typedAt = Date.now();
    flush();
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) input.blur(); });

  $('[data-team]').addEventListener('change', async (e) => {
    pending = null;
    photoId = 0;
    try { await api({ action: 'team', token: player.token, team: Number(e.target.value) }); } catch (err) { flashToast(err.message, 'error'); }
    e.target.blur();
    poll();
  });
  $('[data-ready]').addEventListener('click', async (e) => {
    try { await api({ action: 'ready', token: player.token, ready: e.currentTarget.getAttribute('aria-pressed') !== 'true' }); } catch (err) { flashToast(err.message, 'error'); }
    poll();
  });
  $('[data-leave]').addEventListener('click', () => { if (window.confirm('退出しますか？')) leave(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  setInterval(tick, 100);
  if (player) {
    show('lobby');
    poll();
  } else {
    show('join');
    lookup();
  }
});
