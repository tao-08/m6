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

const el = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const coin = () => el('img', { src: 'assets/abby.svg', alt: 'アビー' });

// 結果の欄に「+○」を出し、欄が出たら左上の所持金へ飛ばす。画面の操作はさえぎらない
export async function fly(result, n) {
  const chip = el('span', { className: 'abby-plus' }, coin(), `+${n.toLocaleString('ja-JP')}`);
  result.after(chip);
  const state = await fetch('api_casino.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: '{"action":"state"}' })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const screen = result.closest('.screen');
  while (!screen.classList.contains('ready')) {
    if (!chip.isConnected) return; // 次の試合を始めた（結果の欄は終わりの演出のあとに出る）
    await new Promise((done) => setTimeout(done, 200));
  }
  if (!state) return;
  const cash = state.account.cash;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const amount = el('b', { textContent: (still ? cash : cash - n).toLocaleString('ja-JP') });
  const wallet = el('div', { className: 'abby-wallet' }, coin(), amount);
  document.body.append(wallet);
  setTimeout(() => wallet.remove(), 5000);
  if (still) return;
  await new Promise((done) => setTimeout(done, 1200));
  if (screen.hidden || !chip.isConnected) return;
  const from = chip.getBoundingClientRect(), to = amount.getBoundingClientRect();
  const flying = chip.cloneNode(true);
  Object.assign(flying.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px` });
  flying.classList.add('flying');
  document.body.append(flying);
  chip.style.visibility = 'hidden';
  flying.getBoundingClientRect(); // 位置を確定させてから動かす
  flying.style.transform = `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(.6)`;
  await new Promise((done) => setTimeout(done, 700));
  flying.remove();
  const t0 = performance.now();
  const count = () => {
    const rest = 1 - Math.min(1, (performance.now() - t0) / 700);
    amount.textContent = Math.round(cash - n * rest ** 3).toLocaleString('ja-JP');
    if (rest) requestAnimationFrame(count);
  };
  count();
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
  const clear = () => document.querySelectorAll('.abby-plus, .abby-wallet').forEach((node) => node.remove());
  let match = 0;
  return {
    clear() { match++; result.textContent = ''; clear(); },
    // 通信対戦の勝ち。claim は部屋の返事を待つ Promise
    async reward(claim) {
      const mine = ++match;
      clear();
      const data = await claim.catch(() => null);
      if (data?.abby && mine === match) fly(result, data.abby.n);
    },
    // 試合を始めたとき。通信に失敗しても試合はできる
    start(level) {
      result.textContent = '';
      match++;
      clear();
      game = post({ action: 'start', level }).catch(() => null);
    },
    async win(diff = 0) {
      const mine = game;
      let text, abby;
      try {
        const data = await post({ action: 'win', game: (await mine)?.game, diff });
        text = `+${data.points}P 月間 ${data.month_mine.rank}位`;
        abby = data.abby;
      } catch { text = 'ポイントを記録できませんでした'; }
      if (mine !== game) return; // もう次の試合を始めていたら出さない
      result.textContent = text;
      if (abby) fly(result, abby.n);
    },
    async open() {
      const say = root.querySelector('[role="alert"]');
      say.hidden = true;
      try { render(root, await post({ action: 'ranking' })); } catch { say.hidden = false; }
    },
  };
}
