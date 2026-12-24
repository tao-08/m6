/* =====================================================================
 *  assets/versus_chat.js — 対戦の部屋のチャット（partials/versus_chat.php）。大富豪・リバーシ共通
 *    ゲームの JS は versusChat.show(出すか) を描画のたびに呼ぶだけ。これより後に読み込む（どちらも defer）
 *    描画と通信はゲームと分ける（大富豪は部屋を描き直すので、中に置くと入力中の文字が消える）
 *  名前と本文は textContent で入れる
 * ===================================================================== */
const versusChat = (() => {
  const box = document.getElementById('versus-chat');
  if (!box) return { show() {} };
  const API = 'api_versus_chat.php';
  const list = box.querySelector('.vchat__list');
  const form = box.querySelector('form');
  const input = form.querySelector('input');
  const base = { game: box.dataset.game, room: Number(box.dataset.room) };
  let on = false;
  let stopped = false;
  let inflight = false;
  let sending = false;
  let timer = 0;
  let last = 0; // 表示済みの最後の id

  const span = (cls, text) => {
    const e = document.createElement('span');
    e.className = cls;
    e.textContent = text;
    return e;
  };

  /** 送信の返事とポーリングが重なっても二重に出さないよう、last より大きい id だけ足す */
  function add(messages, mine) {
    const bottom = mine || list.scrollHeight - list.scrollTop - list.clientHeight < 8;
    messages.filter((m) => m.id > last).forEach((m) => {
      const li = document.createElement('li');
      li.className = `vchat__msg${m.me ? ' is-me' : ''}`;
      if (!m.me) li.append(span('vchat__name', m.name));
      li.append(span('vchat__text', m.text));
      list.append(li);
      last = m.id;
    });
    list.hidden = !list.children.length;
    if (bottom) list.scrollTop = list.scrollHeight;
  }

  async function poll() {
    if (!on || stopped || inflight) return;
    clearTimeout(timer);
    inflight = true;
    let failed = false;
    try {
      const res = await postJson(API, { ...base, after: last });
      if ([401, 403, 404].includes(res.status)) stopped = true;
      else if (!res.ok) failed = true;
      else add((await res.json()).messages);
    } catch {
      failed = true;
    }
    inflight = false;
    if (on && !stopped) timer = setTimeout(poll, failed || document.hidden ? 5000 : 2000);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value;
    if (sending || !text.trim()) return;
    sending = true;
    input.focus();
    try {
      const { messages } = await apiPost(API, { ...base, after: last, text }, '送信できませんでした');
      if (input.value === text) input.value = ''; // 送信中に書き足した文字は消さない
      add(messages, true);
    } catch (err) {
      flashToast(err instanceof TypeError ? '通信できませんでした' : err.message, 'error');
    }
    sending = false;
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  return {
    show(next) {
      if (next === on) return;
      on = next;
      box.hidden = !on;
      clearTimeout(timer);
      if (!on) return;
      stopped = false;
      list.scrollTop = list.scrollHeight; // 隠すとスクロール位置が戻るブラウザがある
      poll();
    },
  };
})();
