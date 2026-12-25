/* =====================================================================
 *  assets/gakkiya_lobby.js — たくさん稼げ！楽器屋バイトのトップと待機（gakkiya.php）
 *  判定はすべて api_gakkiya.php。名前などの値は textContent で入れる
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('gakkiya-lobby');
  if (!app) return;
  const API = 'api_gakkiya.php';
  const room = Number(app.dataset.room);
  const $ = (sel) => app.querySelector(sel);
  const errorText = (e) => (e instanceof TypeError ? '通信できませんでした' : e.message);
  const send = (body) => apiPost(API, body, '通信できませんでした');
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* ---------- トップ ---------- */
  if (!room) {
    const list = $('[data-rooms]');
    let timer = 0;
    let loading = false;
    const load = async () => {
      clearTimeout(timer);
      if (loading || document.hidden) return;
      loading = true;
      try {
        const { rooms } = await send({ action: 'list' });
        list.replaceChildren(...rooms.map((r) => {
          const a = el('a', `card rv-room${r.mine ? ' is-mine' : ''}`);
          a.href = `gakkiya?room=${Number(r.id)}`;
          a.append(el('b', 'rv-name', r.names.join('、')), el('span', 'tag', r.phase === 'wait' ? '待機中' : '対戦中'));
          const li = document.createElement('li');
          li.append(a);
          return li;
        }));
        $('[data-empty]').hidden = rooms.length > 0;
      } catch { /* 次の回で取り直す */ }
      loading = false;
      timer = setTimeout(load, 5000);
    };
    document.addEventListener('visibilitychange', load);
    load();

    const form = document.getElementById('gakkiya-create-form');
    const submit = form.querySelector('[type="submit"]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try {
        const res = await send({ action: 'create', level: form.elements.level.value });
        location.href = `gakkiya?room=${Number(res.room)}`;
      } catch (err) {
        submit.disabled = false;
        flashToast(errorText(err), 'error');
      }
    });
    return;
  }

  /* ---------- 待機 ---------- */
  let cur = null;
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let fails = 0;

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    $('[data-wait]').hidden = true;
    $('[data-offline]').hidden = true;
    $('[data-stopped-text]').textContent = message;
    $('[data-stopped]').hidden = false;
  }

  function apply(res) {
    if (dead) return;
    cur = res;
    if (res.phase !== 'wait') {
      if (res.me === null) { stop('対戦は始まっています'); return; }
      dead = true;
      location.replace(`gakkiya_play?room=${room}`);
      return;
    }
    const member = res.me !== null;
    const count = res.seats.filter(Boolean).length;
    $('[data-seats]').replaceChildren(...res.seats.map((s) => {
      const li = el('li', s?.me ? 'is-mine' : '');
      li.append(el('b', s ? 'rv-name' : 'muted', s ? s.name : 'CPU'));
      if (s?.away) li.append(el('span', 'tag', '離席'));
      return li;
    }));
    let text = '';
    if (member && count < 2) text = '対戦相手を待っています';
    else if (member && !res.canStart) text = '開始を待っています';
    else if (!member && count === res.seats.length) text = '満席です';
    if ($('[data-wait-text]').textContent !== text) $('[data-wait-text]').textContent = text;
    $('[data-act="join"]').hidden = member || count === res.seats.length;
    $('[data-act="start"]').hidden = !res.canStart;
    $('[data-act="start"]').disabled = count < 2;
    $('[data-act="leave"]').hidden = !member;
    $('[data-wait-home]').hidden = member;
    $('[data-wait-back]').hidden = !member;
    if (member) versusJoined(`gakkiya:${room}`, res.seats.filter((s) => s && !s.me).map((s) => s.name));
    $('[data-wait]').hidden = false;
  }

  async function poll() {
    clearTimeout(timer);
    if (dead || inflight) return;
    inflight = true;
    try {
      const res = await postJson(API, { action: 'state', room, hidden: document.hidden });
      const json = await res.json().catch(() => null);
      if ([401, 403, 404].includes(res.status)) stop(json?.error || '部屋が見つかりません');
      else if (!res.ok || !json) throw new Error('state');
      else if (!busy) { fails = 0; apply(json); }
    } catch {
      fails++;
    }
    inflight = false;
    if (dead) return;
    $('[data-offline]').hidden = fails < 3;
    timer = setTimeout(poll, fails || document.hidden ? 5000 : 2000);
  }

  async function act(action) {
    if (busy || dead) return;
    busy = true;
    try {
      const res = await send({ action, room });
      if (action === 'leave') {
        dead = true;
        location.href = 'gakkiya';
        return;
      }
      apply(res);
    } catch (e) {
      flashToast(errorText(e), 'error');
    }
    busy = false;
  }

  ['join', 'start', 'leave'].forEach((a) => $(`[data-act="${a}"]`).addEventListener('click', () => act(a)));

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { poll(); return; }
    // アプリを閉じる直前に、見ていないことを伝える（始まったら通知が届くように）
    if (!dead && cur?.phase === 'wait' && cur.me !== null) postJson(API, { action: 'state', room, hidden: true }, { keepalive: true }).catch(() => {});
  });
  poll();
})();
