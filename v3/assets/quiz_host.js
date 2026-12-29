/* =====================================================================
 *  assets/quiz_host.js — 写真当てクイズの出題者の画面（quiz.php）
 *  準備: 写真を1枚ずつ送る。進行: 1秒ごとに状況を取り、班の回答を打っている途中から表示する
 * ===================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('quiz-host');
  if (!root) return;
  const quiz = Number(root.dataset.quiz);
  const $ = (sel) => root.querySelector(sel);

  const upload = $('[data-quiz-upload]');
  upload?.addEventListener('change', async () => {
    const files = [...upload.files];
    const progress = $('[data-quiz-progress]');
    let failed = '';
    for (const [i, file] of files.entries()) {
      progress.textContent = `追加中 ${i + 1}/${files.length}`;
      const form = new FormData();
      form.set('action', 'upload');
      form.set('quiz', quiz);
      form.set('photo', file);
      try {
        const res = await fetch('api_quiz_host.php', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() }, body: form });
        if (!res.ok) failed = (await res.json().catch(() => ({}))).error || '追加できませんでした';
      } catch {
        failed = '追加できませんでした';
      }
    }
    if (failed) {
      progress.textContent = failed;
      upload.value = '';
      return;
    }
    location.reload();
  });

  if (root.dataset.view !== 'run') return;

  let data = null;
  let offset = 0; // サーバーの時刻 - この端末の時刻
  let selected = 0; // 次に出す写真
  let timer = 0;
  let loading = false;
  const serverNow = () => Date.now() + offset;

  async function send(action, extra = {}) {
    const sent = Date.now();
    const res = await postJson('api_quiz_host.php', { action, quiz, ...extra }, { signal: AbortSignal.timeout(8000) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || '送信できませんでした');
    offset = json.now - (sent + Date.now()) / 2;
    data = json;
    render();
  }

  async function poll() {
    clearTimeout(timer);
    if (loading) return;
    loading = true;
    try {
      await send('state');
      $('[data-offline]').hidden = true;
    } catch {
      $('[data-offline]').hidden = false;
    }
    loading = false;
    timer = setTimeout(poll, 1000);
  }

  const running = () => data?.phase === 'question' && serverNow() < data.end;

  function renderTimer() {
    if (!data) return;
    let text = '';
    if (data.phase === 'question') {
      const now = serverNow();
      if (now < data.start) text = `開始まで ${Math.ceil((data.start - now) / 1000)}`;
      else if (now < data.end) text = `残り ${Math.ceil((data.end - now) / 1000)}秒`;
      else text = '締め切り';
    } else if (data.phase === 'end') {
      text = '終了';
    }
    $('[data-timer]').textContent = text;
    const closed = data.phase === 'question' && !running();
    $('[data-act="start"]').disabled = running() || !selected;
    $('[data-act="stop"]').disabled = !running();
    $('[data-act="answers"]').disabled = !closed;
    $('[data-act="correct"]').disabled = !closed;
  }

  const seconds = (ms) => `${(ms / 1000).toFixed(1)}秒`;

  function render() {
    const ids = data.photos.map((p) => p.id);
    if (!ids.includes(selected)) selected = ids.includes(data.photo) ? data.photo : (ids[0] || 0);

    const picker = $('[data-picker]');
    const key = ids.join(',');
    if (picker.dataset.ids !== key) {
      picker.dataset.ids = key;
      picker.replaceChildren(...data.photos.map((p, i) => mkNode('button', {
        type: 'button', class: 'quiz-pick', 'data-id': p.id, 'aria-label': `写真${i + 1}`,
        onclick: () => { selected = p.id; render(); },
      }, mkNode('img', { src: p.url, alt: '' }))));
    }
    picker.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.id) === selected));
      b.classList.toggle('is-played', data.photos.some((p) => p.id === Number(b.dataset.id) && p.played));
    });

    const photo = data.photos.find((p) => p.id === selected);
    const img = $('[data-img]');
    img.hidden = !photo;
    if (photo && img.getAttribute('src') !== photo.url) img.src = photo.url;
    $('[data-answer]').textContent = photo ? photo.answer : '写真がありません';

    const asking = data.phase === 'question';
    const closed = asking && !running();
    const teamsKey = JSON.stringify([data.teams, asking, closed, data.mode]);
    if ($('[data-teams]').dataset.key !== teamsKey) {
      $('[data-teams]').dataset.key = teamsKey;
      $('[data-teams]').replaceChildren(...data.teams.map((t) => mkNode('li', { class: `card quiz-team${t.ready ? ' is-ready' : ''}` },
      mkNode('div', { class: 'quiz-team__head' },
        mkNode('strong', { text: `${t.no}班` }),
        asking && t.rank ? mkNode('span', { class: 'tag', text: `${t.rank}着 ${seconds(t.ms)}` })
          : mkNode('span', { class: 'tag', text: t.ready ? '準備OK' : '準備中' }),
        mkNode('span', { class: 'muted small', text: `受信 ${t.loaded}/${t.online}台` })),
      asking && mkNode('p', { class: 'quiz-team__text', text: t.text }),
      asking && t.others.length > 0 && mkNode('span', { class: 'muted small', text: `ほか: ${t.others.join(' / ')}` }),
      asking && t.typing.length > 0 && mkNode('span', { class: 'muted small', text: data.mode === 'buzz' ? `入力中: ${t.typing.join(' / ')}` : '入力中' }),
      closed && mkNode('button', { type: 'button', class: 'btn btn--sm', 'data-reveal': t.no, 'aria-pressed': String(t.shown), text: '発表' }))));
    }

    $('[data-act="answers"]').setAttribute('aria-pressed', String(data.teams.every((t) => t.shown)));
    $('[data-act="correct"]').setAttribute('aria-pressed', String(data.showCorrect));
    renderTimer();
  }

  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-copy]')) {
      const url = new URL(`quiz_play?code=${root.dataset.code}`, document.baseURI).href;
      try {
        await navigator.clipboard.writeText(url);
        flashToast('コピーしました', 'success');
      } catch {
        flashToast(url, 'info');
      }
      return;
    }
    const reveal = e.target.closest('[data-reveal]');
    if (reveal) {
      try {
        await send('reveal', { what: 'answers', team: Number(reveal.dataset.reveal), on: reveal.getAttribute('aria-pressed') !== 'true' });
      } catch (err) {
        flashToast(err.message, 'error');
      }
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act || !data) return;
    try {
      if (act === 'start') {
        const waiting = data.teams.filter((t) => t.online && (!t.ready || t.loaded < t.online)).map((t) => `${t.no}班`);
        if (waiting.length && !window.confirm(`${waiting.join('・')}が準備中です。開始しますか？`)) return;
        if (data.photos.some((p) => p.id === selected && p.played) && !window.confirm('回答を消して、もう一度出題しますか？')) return;
        await send('start', { photo: selected, mode: $('[name="mode"]:checked').value });
      } else if (act === 'stop') {
        await send('stop');
      } else if (act === 'end') {
        if (window.confirm('クイズを終了しますか？')) await send('end');
      } else {
        await send('reveal', { what: act, on: e.target.closest('[data-act]').getAttribute('aria-pressed') !== 'true' });
      }
    } catch (err) {
      flashToast(err.message, 'error');
    }
  });

  setInterval(renderTimer, 200);
  poll();
});
