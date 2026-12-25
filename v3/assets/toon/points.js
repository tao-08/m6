// CPU 戦のポイントとランキング(api_toon.php)。手元の試作ページには API がないので使わない
const token = document.querySelector('meta[name="csrf-token"]')?.content;

async function post(body) {
  const res = await fetch('api_toon.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error);
  return data;
}

// 一覧を描く。名前は textContent で入れる
function render(root, data) {
  for (const [id, rows] of [['month', data.month_ranking], ['year', data.ranking]]) {
    const list = root.querySelector(`[data-list="${id}"]`);
    list.replaceChildren(...rows.map((r) => {
      const li = document.createElement('li');
      li.classList.toggle('me', r.me);
      for (const text of [r.rank, r.name + (r.real ? `（${r.real}）` : ''), r.score.toLocaleString('ja-JP') + 'P']) li.append(Object.assign(document.createElement('span'), { textContent: text }));
      return li;
    }));
    if (!rows.length) list.append(Object.assign(document.createElement('li'), { className: 'none', textContent: '記録がありません' }));
  }
}

export function createPoints({ root, result }) {
  if (!token) return null;
  let game = null;
  const tabs = [...root.querySelectorAll('[data-tab]')];
  const pick = (id) => {
    for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.tab === id);
    for (const l of root.querySelectorAll('[data-list]')) l.hidden = l.dataset.list !== id;
  };
  for (const b of tabs) b.addEventListener('click', () => pick(b.dataset.tab));
  pick('month');
  return {
    // 試合を始めたとき。通信に失敗しても試合はできる
    start(level) {
      result.textContent = '';
      game = post({ action: 'start', level }).catch(() => null);
    },
    async win() {
      const mine = game;
      let text;
      try {
        const data = await post({ action: 'win', game: (await mine)?.game });
        text = `+${data.points}P 月間 ${data.month_mine.rank}位`;
      } catch { text = 'ポイントを記録できませんでした'; }
      if (mine === game) result.textContent = text; // もう次の試合を始めていたら出さない
    },
    async open() {
      const say = root.querySelector('[role="alert"]');
      say.hidden = true;
      try { render(root, await post({ action: 'ranking' })); } catch { say.hidden = false; }
    },
  };
}
