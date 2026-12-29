/* =====================================================================
 *  assets/casino.js — アビーカジノ（casino.php）の画面の動き
 * =====================================================================
 *  勝敗とお金はすべて api_casino.php。ここは「送る」「演出する」「返事を描く」だけ。
 *  送るのは一度に1つ（busy）。所持金などの表示は、演出が終わってから更新する（先に結果がわからないように）。
 *  名前は textContent で入れる。
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('casino-app');
  if (!app) return;

  const $ = (sel) => app.querySelector(sel);
  const $$ = (sel) => app.querySelectorAll(sel);
  const fmt = (n) => Number(n).toLocaleString('ja-JP');
  const wait = (ms) => new Promise((r) => setTimeout(r, motion.reduced() ? 0 : ms));
  const MIN_BET = 100;
  const MAX_BET = 1000000;
  const MAX_SPOTS = 50;
  const KINDS = { acc: 'アクセサリー', inst: '楽器', amp: 'アンプ', fx: 'エフェクター', camera: '機材', car: '車', right: '権限' };
  const SUITS = ['スペード', 'ハート', 'ダイヤ', 'クラブ'];
  const FACES = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

  const init = JSON.parse(app.dataset.state);
  const items = new Map(init.items.map((x) => [x.id, x]));
  const symbols = new Map(init.symbols.map((x) => [x.id, x]));
  let account = init.account;
  let rounds = init.rounds;
  let rankings = init.rankings;
  let busy = false;
  let rankKey = 'total';
  const placed = []; // 置いた順の [spot ボタン, 額]（1つ戻すため）

  // 返事がないまま回り続けないように時間切れを付ける
  const post = (body) => {
    // 賭け金を払う操作は、返事を待たずに所持金を減らして見せる（失敗したら run が取り直して戻す）
    pay(body.bet ?? body.bets?.reduce((s, b) => s + b.amount, 0) ?? (body.move === 'double' ? rounds.blackjack.bet : 0));
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('送信できませんでした')), 15000); });
    return Promise.race([apiPost('api_casino.php', body, '送信できませんでした'), late]).finally(() => clearTimeout(timer));
  };
  const notice = (text) => { $('[data-notice]').replaceChildren(...abbyText(text)); };
  const error = (text) => { $('[data-error]').textContent = text; };
  const result = (game, text, win = false) => {
    const p = $(`[data-result="${game}"]`);
    p.replaceChildren(...abbyText(text));
    p.classList.toggle('is-win', win);
  };
  const game = () => $('.casino-picker input:checked').value;
  /** 勝ったときのコインと音。rate は賭け金に対する払い戻しの倍率 */
  const celebrate = (name, rate) => {
    const big = rate >= 5;
    casinoSlot.burst(big ? 60 : 24, big, $(`[data-result="${name}"]`));
    casinoSlot.play('win', big ? 8 : 4);
  };
  let cutAt = 0;
  let gain = 0; // 所持金にまだ足して見せていない払い戻し
  let counting = 0; // 所持金を描き直したら、前の数え上げは捨てる
  /** 賭け金を払う: 音を鳴らし、「-○」を落としながら所持金を数え下げる */
  function pay(amount) {
    if (!amount || amount > account.cash) return;
    casinoSlot.play('pay');
    const cash = $('[data-cash]');
    const to = account.cash - amount;
    const run = ++counting;
    if (motion.reduced()) { cash.textContent = fmt(to); return; }
    const at = cash.getBoundingClientRect();
    const chip = mkEl('span', 'casino-pay', '');
    chip.setAttribute('aria-hidden', 'true');
    chip.append(...abbyText(`-${fmt(amount)} アビー`));
    chip.style.setProperty('--x', `${at.left + at.width / 2}px`);
    chip.style.setProperty('--y', `${Math.min(innerHeight - 100, Math.max(80, at.bottom))}px`); // 所持金が画面の外でも見える所に出す
    app.append(chip);
    setTimeout(() => chip.remove(), 900);
    const t0 = performance.now();
    const step = () => {
      if (run !== counting) return;
      const rest = 1 - Math.min(1, (performance.now() - t0) / 500);
      cash.textContent = fmt(Math.round(to + amount * rest ** 3));
      if (rest) requestAnimationFrame(step);
    };
    step();
    setTimeout(() => { if (run === counting) cash.textContent = fmt(to); }, 550); // 裏のタブでも正しい数字にする
  }
  /** カットインの「+○」が所持金へ飛び、着いてから所持金の数字が増える。done() の直後に呼ぶ */
  function flyGain() {
    const amount = gain;
    gain = 0;
    if (!amount || motion.reduced()) return;
    const cash = $('[data-cash]');
    const to = account.cash;
    const run = counting;
    cash.textContent = fmt(to - amount);
    setTimeout(() => {
      if (run !== counting) return;
      const sub = app.querySelector('.casino-cutin__sub');
      const from = sub?.getBoundingClientRect();
      if (sub) sub.style.visibility = 'hidden';
      const end = cash.getBoundingClientRect();
      const chip = mkEl('span', 'casino-fly', '');
      chip.setAttribute('aria-hidden', 'true');
      chip.append(...abbyText(`+${fmt(amount)} アビー`));
      chip.style.setProperty('--x0', `${from ? from.left + from.width / 2 : innerWidth / 2}px`);
      chip.style.setProperty('--y0', `${from ? from.top + from.height / 2 : innerHeight / 2}px`);
      chip.style.setProperty('--x1', `${end.left + end.width / 2}px`);
      chip.style.setProperty('--y1', `${end.top + end.height / 2}px`);
      app.append(chip);
      setTimeout(() => { // 裏のタブでも必ず終わるよう、animationend ではなくタイマーで待つ
        chip.remove();
        if (run !== counting) return;
        casinoSlot.play('coins', 0.6);
        cash.classList.remove('is-new');
        void cash.offsetWidth;
        cash.classList.add('is-new');
        const t0 = performance.now();
        const step = () => {
          if (run !== counting) return;
          const rest = 1 - Math.min(1, (performance.now() - t0) / 700);
          cash.textContent = fmt(Math.round(to - amount * rest ** 3));
          if (rest) requestAnimationFrame(step);
        };
        step();
        setTimeout(() => { if (run === counting) cash.textContent = fmt(to); }, 750);
      }, 700);
    }, Math.max(0, cutAt + 1150 - performance.now()));
  }
  /** 画面を横切る帯。操作は止めない。結果の文は別に読み上げるので、読み上げの対象から外す */
  function cutIn(text, sub = '') {
    app.querySelector('.casino-cutin')?.remove();
    if (motion.reduced()) return;
    cutAt = performance.now();
    const band = mkEl('div', `casino-cutin${text === 'YOU LOSE' ? ' is-lose' : ''}`, '');
    band.setAttribute('aria-hidden', 'true');
    const title = mkEl('span', 'casino-cutin__title', '');
    title.style.fontSize = `min(88px, ${108 / text.length}vw)`; // 長い言葉も画面の幅に収める
    title.append(...[...text].map((c, i) => {
      const s = mkEl('span', '', c);
      s.style.setProperty('--i', i);
      return s;
    }));
    const amount = mkEl('span', 'casino-cutin__sub', '');
    amount.append(...abbyText(sub));
    const inner = mkEl('div', 'casino-cutin__band', '');
    inner.append(title, amount);
    band.append(inner);
    inner.addEventListener('animationend', (e) => { if (e.target === inner) band.remove(); });
    app.append(band);
  }
  /** 勝負が終わったときの演出。引き分けや、一部だけ戻ったときは何も出さない */
  function finish(name, payout, stakes, title = 'YOU WIN') {
    if (payout > stakes) {
      gain = payout;
      celebrate(name, title === 'YOU WIN' ? payout / stakes : 5);
      cutIn(title, `+${fmt(payout)} アビー`);
    } else if (!payout) {
      casinoSlot.play('lose');
      cutIn('YOU LOSE');
    }
  }
  const active = (name) => (rounds[name] && !rounds[name].over ? rounds[name] : null);
  const maxBet = () => Math.min(MAX_BET, account.cash);
  const sum = () => placed.reduce((s, [, n]) => s + n, 0);

  function button(cls, text, act, data = {}) {
    const b = mkEl('button', cls, text);
    b.type = 'button';
    b.dataset.act = act;
    Object.assign(b.dataset, data);
    return b;
  }

  function image(src, alt, size) {
    const img = mkEl('img', '', '');
    img.src = src;
    img.alt = alt;
    img.width = size;
    img.height = size;
    return img;
  }

  function clampBet() {
    const input = $('[data-bet]');
    input.max = String(maxBet());
    if (Number(input.value) > maxBet() && maxBet() >= MIN_BET) input.value = String(maxBet());
  }

  /** 勝負中は賭け金の欄にその勝負の額を出し、終わったら入力した額に戻す（欄を消すと画面が上下に動く） */
  let typedBet = null;
  function showBet(live) {
    const input = $('[data-bet]');
    if (live) {
      typedBet ??= input.value;
      input.value = String(live.bet);
    } else if (typedBet !== null) {
      input.value = typedBet;
      typedBet = null;
      clampBet();
    }
  }

  /** 押せるかどうかはここ1か所で決める */
  function refresh() {
    const bj = active('blackjack');
    const hl = active('hilo');
    const mf = active('muff');
    const live = active(game());
    $$('button[data-act]').forEach((b) => {
      const { act, move, item } = b.dataset;
      let off = false;
      if (live && ['chip', 'bet-clear'].includes(act)) off = true;
      else if (['chip', 'slot', 'bj-deal', 'hl-start', 'mf-start', 'chinchiro'].includes(act)) off = account.cash < MIN_BET;
      else if (['roulette', 'undo', 'clear'].includes(act)) off = !placed.length;
      else if (act === 'bj-move') off = move === 'double' && !(bj?.can_double && account.cash >= bj.bet);
      else if (act === 'hl-move') off = move === 'cash' ? !hl?.pot : !hl?.[move];
      else if (act === 'mf-open') off = !rounds.muff; // 開けたマスはフォーカスが残るよう aria-disabled にする
      else if (act === 'mf-cash') off = !mf?.pot;
      else if (act === 'buy') off = account.items.includes(item) || account.cash < items.get(item).price;
      // 音は回っている間も切り替えられる。「振る」は自分の番になったら押せる
      b.disabled = act !== 'sound' && !(act === 'chinchiro' && throwNow) && (busy || off);
    });
    showBet(live);
    $('[data-bet]').disabled = busy || !!live;
    $$('input[name="muffs"]').forEach((i) => { i.disabled = busy || !!mf; });
    app.setAttribute('aria-busy', String(busy));
  }

  /* ---------- 所持金・ショップ・コレクション ---------- */
  function renderAccount() {
    counting++;
    $('[data-cash]').textContent = fmt(account.cash);
    $('[data-total]').textContent = fmt(account.total);
    $('[data-debt]').textContent = fmt(account.debt);
    $('[data-debt-box]').hidden = !account.debt;
    $('[data-act="bonus"]').hidden = !account.bonus;
    $('[data-act="borrow-open"]').hidden = !account.borrow;
    $('[data-act="repay-open"]').hidden = !(account.debt > 0 && account.cash > 0);
    if (typedBet === null && !active(game())) clampBet();
    renderShop();
    renderInventory();
  }

  /** 飾りの英字の看板 */
  function plate(text) {
    const p = mkEl('p', 'casino-plate', text);
    p.setAttribute('aria-hidden', 'true');
    return p;
  }

  function card(item, extra) {
    const li = mkEl('li', 'casino-item card', '');
    li.append(image(item.img, '', 96), mkEl('span', 'casino-item__name', item.name), ...extra);
    return li;
  }

  function renderShop() {
    $('[data-shop]').replaceChildren(plate('SHOP'), ...Object.entries(KINDS).flatMap(([kind, label]) => {
      const list = mkEl('ul', 'casino-items', '');
      list.append(...init.items.filter((x) => x.kind === kind).map((x) => {
        const owned = account.items.includes(x.id);
        const short = !owned && account.cash < x.price;
        const price = mkEl('span', 'casino-item__price', '');
        price.append(...abbyText(`${fmt(x.price)} アビー`));
        const buy = owned ? mkEl('span', 'tag tag--ok casino-item__owned', '所持済み') : button('btn casino-go', '購入', 'buy', { item: x.id });
        if (!owned) buy.setAttribute('aria-label', `${x.name}を購入`);
        const li = card(x, [price, buy]);
        li.classList.toggle('is-short', short);
        if (short) li.append(mkEl('span', 'casino-item__short', '所持金不足'));
        return li;
      }));
      return [mkEl('h2', 'casino-head', label), list];
    }));
  }

  function renderInventory() {
    const own = init.items.filter((x) => account.items.includes(x.id));
    const box = $('[data-inventory]');
    if (!own.length) {
      box.replaceChildren(plate('COLLECTION'), mkEl('p', 'muted casino-empty', 'コレクションがありません'), button('btn casino-empty', 'ショップを見る', 'to-shop'));
      return;
    }
    const list = mkEl('ul', 'casino-items', '');
    list.append(...own.map((x) => {
      const half = Math.floor(x.price / 2);
      const sell = button('btn', '', 'sell', { item: x.id });
      sell.append(...abbyText(`売却 ${fmt(half)} アビー`));
      sell.setAttribute('aria-label', `${x.name}を${fmt(half)}アビーで売却`);
      const extra = [sell];
      const on = account.wear.includes(x.id);
      const wear = button(on ? 'btn casino-go' : 'btn', on ? '外す' : '付ける', 'wear', { item: x.id });
      wear.setAttribute('aria-label', `${x.name}を${on ? '外す' : '付ける'}`);
      extra.unshift(wear);
      return card(x, extra);
    }));
    box.replaceChildren(plate('COLLECTION'), list);
  }

  /* ---------- ランキング ---------- */
  function renderRanking() {
    const rows = rankings[rankKey] || [];
    $('[data-rank-list]').replaceChildren(...rows.map((r, i) => {
      const li = mkEl('li', 'game-ranking__row' + (r.me ? ' is-me' : '') + (r.fold ? ' is-fold' : ''), '');
      const name = mkEl('button', 'casino-who-btn', '');
      name.type = 'button';
      name.dataset.who = String(i);
      name.append(mkEl('span', 'game-ranking__name', r.name + (r.real ? `（${r.real}）` : '')));
      for (const worn of r.wear.map((id) => items.get(id))) name.append(image(worn.img, worn.name, 24));
      const score = mkEl('span', 'game-ranking__score', '');
      score.append(...abbyText(`${fmt(r.score)} アビー`));
      li.append(mkEl('span', 'game-ranking__rank', String(r.rank)), name, score);
      return li;
    }));
    $('[data-rank-empty]').hidden = rows.length > 0;
    $('[data-rank-toggle]').hidden = !rows.some((r) => r.fold);
    const top = rankings.last_month_top;
    const last = $('[data-rank-last]');
    last.replaceChildren(...abbyText(top ? `先月の1位: ${top.names.join('、')} ${fmt(top.score)} アビー` : ''));
    last.hidden = rankKey !== 'month' || !top;
    $('[data-rank-note]').hidden = rankKey !== 'month' && rankKey !== 'best';
  }

  function showWho(row) {
    const dialog = document.getElementById('casino-who');
    dialog.querySelector('.modal__title').textContent = `${row.name}のコレクション`;
    const own = init.items.filter((x) => row.items.includes(x.id));
    dialog.querySelector('[data-who]').replaceChildren(...own.map((x) => {
      const li = mkEl('li', '', '');
      li.append(image(x.img, '', 64), mkEl('span', '', x.name));
      return li;
    }));
    dialog.querySelector('[data-who-empty]').hidden = own.length > 0;
    dialog.showModal();
  }

  /* ---------- 通信 ---------- */
  /** 1回分の操作。失敗したら文言を出して、サーバーの状態を取り直す */
  async function run(job) {
    if (busy) return;
    busy = true;
    const focused = document.activeElement;
    error('');
    notice('');
    refresh();
    try {
      await job();
    } catch (e) {
      error(e instanceof TypeError ? '送信できませんでした' : e.message);
      try {
        const res = await post({ action: 'state' });
        account = res.account;
        rounds = res.rounds;
        renderAccount();
        renderBlackjack();
        renderHilo();
        renderMuff();
      } catch { /* 取り直せなくても、上の文言は出ている */ }
    }
    busy = false;
    refresh();
    // 押したボタンは無効化や描き直しでフォーカスを失うので戻す
    if (focused?.dataset?.act && document.activeElement === document.body) {
      const { act, item } = focused.dataset;
      const next = focused.isConnected ? focused : $(`[data-act="${act}"][data-item="${item}"]`);
      next?.focus({ preventScroll: true });
    }
  }

  const done = (res) => {
    account = res.account;
    renderAccount();
    flyGain();
    if (!res.play) return;
    const play = mkEl('small', 'casino-play', '');
    play.append(...abbyText(`参加報酬 +${fmt(res.play)} アビー`));
    $(`[data-result="${game()}"]`).append(play);
  };

  /** 賭け金の欄。範囲の外なら文言を出して null */
  function bet(room = maxBet()) {
    const n = Number($('[data-bet]').value);
    if (Number.isInteger(n) && n >= MIN_BET && n <= room) return n;
    error(room < MIN_BET ? 'アビーが足りません' : `賭け金は${fmt(MIN_BET)}から${fmt(room)}までです`);
    return null;
  }

  /* ---------- スロット ---------- */
  casinoSlot.init(init.symbols);
  const reels = [...$$('[data-reel]')];
  // レバーはキーボードの対象外なので、押してもフォーカスを移さない
  $('.casino-lever').addEventListener('mousedown', (e) => e.preventDefault());

  function showSound() {
    const on = casinoSlot.soundOn();
    $$('[data-act="sound"]').forEach((b) => {
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.icon').textContent = on ? 'volume_up' : 'volume_off';
    });
  }
  showSound();

  async function slot() {
    const amount = bet();
    if (amount === null) return;
    result('slot', '');
    const spin = casinoSlot.spin();
    let res;
    try {
      res = await post({ action: 'slot', bet: amount });
    } catch (e) {
      await spin.cancel();
      throw e;
    }
    await spin.stop(res.reels);
    const names = res.reels.map((id) => symbols.get(id).name);
    reels.forEach((c, i) => c.setAttribute('aria-label', names[i]));
    casinoSlot.celebrate(res.reels, res.payout, amount);
    if (res.payout > amount) gain = res.payout;
    if (res.payout > amount) cutIn(res.payout >= amount * 777 ? 'JACKPOT' : res.payout >= amount * 150 ? 'BIG WIN' : 'YOU WIN', `+${fmt(res.payout)} アビー`);
    if (res.payout > amount) await casinoSlot.countUp($('[data-result="slot"]'), res.payout, amount);
    result('slot', `${res.payout ? `払い戻し ${fmt(res.payout)} アビー` : 'はずれ'}`, res.payout > amount);
    $('[data-result="slot"]').append(mkEl('span', 'solo-sr', ` ${names.join('、')}`));
    done(res);
  }

  /* ---------- ルーレット ---------- */
  const spots = [...$$('.casino-spot')];
  const chipText = (n) => (n >= 10000 ? `${fmt(Math.floor(n / 1000) / 10)}万` : fmt(n));
  const stake = (spot) => placed.reduce((s, [b, n]) => (b === spot ? s + n : s), 0);

  function renderBets() {
    spots.forEach((b) => {
      const n = stake(b);
      const chip = b.querySelector('.casino-chip');
      chip.hidden = !n;
      chip.textContent = n ? chipText(n) : '';
      const { kind, label } = b.dataset;
      const name = kind === 'number' ? `数字の${label}` : label;
      b.setAttribute('aria-label', n ? `${name} 賭け金 ${fmt(n)} アビー` : name);
    });
    $('[data-roulette-sum]').textContent = fmt(sum());
    refresh();
  }

  function place(spot) {
    const room = maxBet() - sum();
    const amount = bet(room);
    if (amount === null) return;
    if (!stake(spot) && new Set(placed.map(([b]) => b)).size >= MAX_SPOTS) { error(`賭けられる場所は${MAX_SPOTS}か所までです`); return; }
    error('');
    spots.forEach((b) => b.classList.remove('is-hit'));
    placed.push([spot, amount]);
    renderBets();
  }

  const red = new Set(spots.filter((b) => b.dataset.kind === 'number' && b.classList.contains('is-red')).map((b) => Number(b.dataset.value)));
  casinoRoulette.init(red);

  async function roulette() {
    const list = [...new Set(placed.map(([b]) => b))];
    if (!list.length) return;
    if (sum() > maxBet()) { error('アビーが足りません'); return; }
    result('roulette', '');
    spots.forEach((b) => b.classList.remove('is-hit'));
    const bets = list.map((b) => ({ kind: b.dataset.kind, value: b.dataset.value === '' ? null : Number(b.dataset.value), amount: stake(b) }));
    const total = sum();
    const res = await post({ action: 'roulette', bets });
    const num = $('[data-wheel-num]');
    num.hidden = true;
    await casinoRoulette.spin(res.number);
    const color = res.number === 0 ? '' : red.has(res.number) ? '赤' : '黒';
    num.textContent = String(res.number);
    num.hidden = false;
    num.className = 'casino-wheel__num';
    num.classList.add(res.number === 0 ? 'is-green' : red.has(res.number) ? 'is-red' : 'is-black');
    spots.find((b) => b.dataset.kind === 'number' && Number(b.dataset.value) === res.number)?.classList.add('is-hit');
    res.wins.forEach((i) => list[i]?.classList.add('is-hit'));
    result('roulette', `${color}${res.number} ${res.payout ? `払い戻し ${fmt(res.payout)} アビー` : 'はずれ'}`, res.payout > total);
    finish('roulette', res.payout, total);
    placed.length = 0;
    renderBets();
    done(res);
  }

  /* ---------- 札 ---------- */
  /** small: これまでの札。小さいので数字とスートだけ */
  function playingCard(c, small) {
    const el = mkEl('span', 'casino-card', '');
    el.setAttribute('role', 'img');
    if (!c) {
      el.setAttribute('aria-label', '伏せた札');
      el.classList.add('casino-card--back');
      return el;
    }
    el.setAttribute('aria-label', `${SUITS[c.suit]}の${FACES[c.rank] || c.rank}`);
    el.innerHTML = playingCardSvg(c.rank, c.suit, small);
    return el;
  }

  /** 増えた札・開いた札だけに出る動きを付ける */
  function setCards(box, cards) {
    const old = [...box.children];
    box.style.setProperty('--n', cards.length);
    box.replaceChildren(...cards.map((c, i) => {
      const el = playingCard(c, box.matches('.casino-cards--past'));
      if (old[i]?.getAttribute('aria-label') !== el.getAttribute('aria-label')) el.classList.add('is-new');
      return el;
    }));
  }

  /* ---------- ブラックジャック ---------- */
  const BJ_TEXT = { blackjack: 'ブラックジャック', win: '勝ち', push: '引き分け', lose: '負け' };

  /** 合計の数字。21とバーストは色を変え、変わったときだけ弾ませる */
  function setTotal(who, total) {
    const el = $(`[data-bj-${who}-total]`);
    const text = String(total ?? '');
    const bust = Number(total) > 21;
    if (el.textContent !== text) {
      el.textContent = text;
      el.classList.remove('is-new');
      void el.offsetWidth; // 続けて変わっても、動きを最初から出す
      el.classList.add('is-new');
    }
    el.classList.toggle('is-21', Number(total) === 21);
    el.classList.toggle('is-bust', bust);
    const box = $(`[data-bj-${who}]`);
    box.classList.toggle('is-bust', bust);
  }

  function renderBlackjack() {
    const r = rounds.blackjack;
    setCards($('[data-bj-dealer]'), r ? (r.over ? r.dealer : [r.dealer[0], null]) : []);
    setCards($('[data-bj-player]'), r ? r.player : []);
    setTotal('dealer', r?.dealer_total);
    setTotal('player', r?.player_total);
    const live = !!active('blackjack');
    $('[data-act="bj-deal"]').hidden = live;
    $$('[data-act="bj-move"]').forEach((b) => { b.hidden = !live; });
    result('blackjack', r?.over ? `${r.player_total > 21 ? 'バースト ' : ''}${BJ_TEXT[r.outcome]}${r.payout ? ` 払い戻し ${fmt(r.payout)} アビー` : ''}` : '', r?.outcome === 'win' || r?.outcome === 'blackjack');
  }

  async function blackjack(body) {
    const res = await post(body);
    const r = res.round;
    if (body.action === 'blackjack') {
      setCards($('[data-bj-dealer]'), []);
      setCards($('[data-bj-player]'), []);
      setTotal('dealer', '');
      setTotal('player', '');
    }
    result('blackjack', '');
    if (r.over) { // 自分の札を見せてから、ディーラーの札を1枚ずつ開く
      setCards($('[data-bj-player]'), r.player);
      setTotal('player', r.player_total);
      if (r.player_total > 21) {
        casinoSlot.play('bust');
        await wait(900);
      }
      for (let i = 1; i <= r.dealer.length; i++) {
        setCards($('[data-bj-dealer]'), i === 1 ? [r.dealer[0], null] : r.dealer.slice(0, i));
        await wait(500);
      }
    }
    rounds.blackjack = r;
    renderBlackjack();
    if (r.over) finish('blackjack', r.payout, r.bet, r.outcome === 'blackjack' ? 'BLACKJACK' : 'YOU WIN');
    if (!r.over) await wait(300);
    done(res);
  }

  /* ---------- ハイ＆ロー ---------- */
  function renderHilo() {
    const r = rounds.hilo;
    setCards($('[data-hl-card]'), r ? [r.card] : [null]);
    setCards($('[data-hl-past]'), r ? r.cards.slice(0, -1) : []);
    const live = !!active('hilo');
    $('[data-act="hl-start"]').hidden = live;
    $$('[data-act="hl-move"]').forEach((b) => {
      const { move } = b.dataset;
      b.hidden = !live;
      if (move === 'cash') b.replaceChildren(...abbyText(r?.pot ? `降りる ${fmt(r.pot)} アビー` : '降りる'));
      else b.textContent = (move === 'high' ? 'ハイ' : 'ロー') + (r?.[move] ? ` ${r[move].mult.toFixed(2)}倍` : '');
    });
    result('hilo', r?.over ? (r.payout ? `払い戻し ${fmt(r.payout)} アビー` : 'はずれ') : '', r?.outcome === 'cash');
  }

  async function hilo(body) {
    const res = await post(body);
    rounds.hilo = res.round;
    renderHilo();
    if (res.round.over) finish('hilo', res.round.payout, res.round.bet);
    await wait(400);
    done(res);
  }

  /* ---------- マフ避け ---------- */
  const cells = [...$$('.casino-cell')];

  function renderMuff() {
    const r = rounds.muff;
    const live = !!active('muff');
    cells.forEach((b, i) => {
      const safe = !!r?.opened.includes(i);
      const muff = !!r?.mines?.includes(i);
      const hit = r?.hit === i;
      const img = muff ? init.muff_img : safe ? init.safe_img : '';
      if (b.dataset.shown !== img) {
        b.classList.toggle('is-new', !!img && b.dataset.shown !== undefined); // 開いたときだけめくる（開き直した画面では動かさない）
        b.dataset.shown = img;
        b.replaceChildren(...(img ? [image(img, '', 36)] : []));
      }
      b.classList.toggle('is-safe', safe);
      b.classList.toggle('is-hit', hit);
      b.setAttribute('aria-disabled', String(!live || safe));
      const state = hit ? '踏んだ Big Muff' : muff ? 'Big Muff' : safe ? '安全' : '閉じている';
      b.setAttribute('aria-label', `${Math.floor(i / 5) + 1}行${(i % 5) + 1}列 ${state}`);
    });
    if (live) $(`input[name="muffs"][value="${r.muffs}"]`).checked = true;
    $('[data-mf-mult]').textContent = live ? `${r.opened.length ? `今 ${r.mult.toFixed(2)}倍 / ` : ''}次 ${r.next.toFixed(2)}倍` : '';
    $('[data-act="mf-start"]').hidden = live;
    const cash = $('[data-act="mf-cash"]');
    cash.hidden = !live;
    cash.replaceChildren(...abbyText(r?.pot ? `降りる ${fmt(r.pot)} アビー` : '降りる'));
    result('muff', r?.over ? (r.payout ? `払い戻し ${fmt(r.payout)} アビー` : 'はずれ') : '', r?.outcome === 'cash');
  }

  async function muff(body) {
    const res = await post(body);
    rounds.muff = res.round;
    renderMuff();
    if (res.round.over) {
      if (res.round.hit !== null) {
        casinoSlot.play('bust');
        await wait(600); // 踏んだマスの動きを見せてから
      }
      finish('muff', res.round.payout, res.round.bet);
      await wait(400);
    }
    done(res);
  }

  /* ---------- チンチロ ---------- */
  // 3×3 のマスのうち点を打つ位置
  const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const CC_NAMES = { pinzoro: 'ピンゾロ', shigoro: 'シゴロ', none: '目なし', hifumi: 'ヒフミ' };
  const handName = (t) => (t.hand === 'zorome' ? `ゾロ目 ${t.point}` : t.hand === 'point' ? `${t.point}の目` : CC_NAMES[t.hand]);

  function setDie(die, n) {
    [...die.children].forEach((dot, i) => dot.classList.toggle('is-on', !!PIPS[n]?.includes(i)));
    die.setAttribute('aria-label', n ? `サイコロ ${n}` : 'サイコロ');
  }

  $$('[data-cc-dice]').forEach((box) => {
    box.append(...[0, 1, 2].map(() => {
      const die = mkEl('span', 'casino-die', '');
      die.setAttribute('role', 'img');
      die.append(...Array.from({ length: 9 }, () => mkEl('i', '', '')));
      setDie(die, 0);
      return die;
    }));
  });

  let bowl = null; // どんぶり。読み込めない端末では null のままで、下の小さいサイコロだけが動く
  let bowlLoad = null;
  let throwNow = null; // 投げるのを待っている間だけ、すぐに投げる関数
  function loadBowl() {
    const canvas = $('[data-bowl]');
    bowlLoad ??= import(new URL(canvas.dataset.bowl, document.baseURI).href)
      .then((m) => { bowl = m.createBowl(canvas, casinoSlot.play, motion.reduced); })
      .catch(() => { $('[data-bowl-box]').hidden = true; });
    return bowlLoad;
  }

  /** 自分の番。かき混ぜて離すか「振る」を押すと投げる */
  function playerThrow(roll, again) {
    const hint = $('[data-bowl-hint]');
    const done = bowl.wait(roll, () => {
      throwNow = null;
      hint.textContent = '';
      refresh();
    });
    throwNow = bowl.release;
    hint.textContent = again ? 'もう一度、かき混ぜて離すと振ります' : 'かき混ぜて離すと振ります';
    refresh();
    if (document.activeElement === document.body) $('[data-act="chinchiro"]').focus({ preventScroll: true });
    return done;
  }

  /** どちらの番かを、どんぶりの上と下の欄に出す。hand があれば役も並べる */
  function showTurn(who, hand = '') {
    const owner = who === 'dealer' ? '親' : who === 'player' ? '自分' : '';
    const label = $('[data-bowl-turn]');
    label.textContent = hand ? `${owner} ${hand}` : owner && `${owner}の番`;
    label.classList.toggle('is-hand', !!hand);
    ['dealer', 'player'].forEach((w) => $(`[data-cc-dice="${w}"]`).parentElement.classList.toggle('is-turn', w === who));
  }

  async function throwDice(who, turn) {
    showTurn(who);
    const dice = [...$(`[data-cc-dice="${who}"]`).children];
    for (const [n, roll] of turn.rolls.entries()) {
      if (bowl) {
        await (who === 'player' ? playerThrow(roll, n > 0) : bowl.toss(roll));
        dice.forEach((d, i) => setDie(d, roll[i]));
        await wait(700);
        continue;
      }
      const timer = motion.reduced() ? 0 : setInterval(() => dice.forEach((d) => setDie(d, 1 + Math.floor(Math.random() * 6))), 80);
      dice.forEach((d) => d.classList.add('is-rolling'));
      await wait(600);
      clearInterval(timer);
      dice.forEach((d, i) => { d.classList.remove('is-rolling'); setDie(d, roll[i]); });
      await wait(500);
    }
    $(`[data-cc-name="${who}"]`).textContent = handName(turn);
    showTurn(who, handName(turn));
    await wait(900);
  }

  async function chinchiro() {
    const amount = bet();
    if (amount === null) return;
    result('chinchiro', '');
    showTurn('');
    await loadBowl();
    if (bowl) $('[data-bowl]').scrollIntoView({ behavior: motion.reduced() ? 'auto' : 'smooth', block: 'nearest' });
    const res = await post({ action: 'chinchiro', bet: amount });
    ['dealer', 'player'].forEach((who) => {
      $(`[data-cc-name="${who}"]`).textContent = '';
      [...$(`[data-cc-dice="${who}"]`).children].forEach((d) => setDie(d, 0));
    });
    await throwDice('dealer', res.dealer);
    await throwDice('player', res.player);
    result('chinchiro', res.payout ? `勝ち 払い戻し ${fmt(res.payout)} アビー` : '負け', res.outcome === 'win');
    finish('chinchiro', res.payout, amount);
    $('[data-result="chinchiro"]').append(mkEl('span', 'solo-sr', ` 親 ${handName(res.dealer)}、自分 ${handName(res.player)}`));
    done(res);
  }

  /* ---------- 操作 ---------- */
  const actions = {
    slot: () => run(slot),
    sound: () => { casinoSlot.setSound(!casinoSlot.soundOn()); showSound(); },
    roulette: () => run(roulette),
    place,
    undo: () => { placed.pop(); renderBets(); },
    clear: () => { placed.length = 0; renderBets(); },
    chip: (b) => {
      const input = $('[data-bet]');
      input.value = String(Math.min(Number(input.value) + Number(b.dataset.chip), maxBet()));
      error('');
    },
    'bet-clear': () => { $('[data-bet]').value = '0'; error(''); },
    'bj-deal': () => {
      const amount = bet();
      if (amount !== null) run(() => blackjack({ action: 'blackjack', bet: amount }));
    },
    'bj-move': (b) => run(() => blackjack({ action: 'blackjack_act', move: b.dataset.move, n: rounds.blackjack.n })),
    'hl-start': () => {
      const amount = bet();
      if (amount !== null) run(() => hilo({ action: 'hilo', bet: amount }));
    },
    'hl-move': (b) => run(() => hilo({ action: 'hilo_act', move: b.dataset.move, n: rounds.hilo.n })),
    'mf-start': () => {
      const amount = bet();
      if (amount !== null) run(() => muff({ action: 'muff', bet: amount, muffs: Number($('input[name="muffs"]:checked').value) }));
    },
    'mf-open': (b) => {
      if (b.getAttribute('aria-disabled') !== 'true') run(() => muff({ action: 'muff_act', move: 'open', cell: Number(b.dataset.cell), n: rounds.muff.n }));
    },
    'mf-cash': () => run(() => muff({ action: 'muff_act', move: 'cash', n: rounds.muff.n })),
    chinchiro: () => (throwNow ? throwNow() : run(chinchiro)),
    bonus: () => run(async () => { done(await post({ action: 'bonus' })); notice('ボーナスを受け取りました'); }),
    'borrow-open': () => {
      const input = $('[data-borrow]');
      input.max = String(account.borrow);
      input.value = '';
      $('[data-borrow-max]').textContent = fmt(account.borrow);
      document.getElementById('casino-borrow').showModal();
    },
    'borrow-all': () => { $('[data-borrow]').value = $('[data-borrow]').max; },
    borrow: () => {
      const input = $('[data-borrow]');
      const amount = Number(input.value);
      if (!Number.isInteger(amount) || amount < Number(input.min) || amount > Number(input.max)) { input.reportValidity(); input.focus(); return; }
      document.getElementById('casino-borrow').close();
      run(async () => { done(await post({ action: 'borrow', amount })); notice(`${fmt(amount)} アビーを借りました`); });
    },
    'repay-open': () => {
      const input = $('[data-repay]');
      input.max = String(Math.min(account.cash, account.debt));
      input.value = '';
      document.getElementById('casino-repay').showModal();
    },
    'repay-all': () => { $('[data-repay]').value = $('[data-repay]').max; },
    repay: () => {
      const input = $('[data-repay]');
      const amount = Number(input.value);
      if (!Number.isInteger(amount) || amount < 1 || amount > Number(input.max)) { input.reportValidity(); input.focus(); return; }
      document.getElementById('casino-repay').close();
      run(async () => { done(await post({ action: 'repay', amount })); notice(`${fmt(amount)} アビーを返済しました`); });
    },
    buy: async (b) => {
      const x = items.get(b.dataset.item);
      if (await askYesNo(`${x.name}を ${fmt(x.price)} アビーで購入しますか？${x.kind === 'right' ? '購入すると、管理者に申請が届きます。' : ''}`)) {
        run(async () => { done(await post({ action: 'buy', item: x.id })); notice(x.kind === 'right' ? `${x.name}を申請しました` : `${x.name}を購入しました`); });
      }
    },
    sell: async (b) => {
      const x = items.get(b.dataset.item);
      if (await askYesNo(`${x.name}を ${fmt(Math.floor(x.price / 2))} アビーで売却しますか？`)) {
        run(async () => { done(await post({ action: 'sell', item: x.id })); notice(`${x.name}を売却しました`); });
      }
    },
    wear: (b) => run(async () => done(await post({ action: 'wear', item: b.dataset.item, on: !account.wear.includes(b.dataset.item) }))),
    'to-shop': () => $('[data-tab="shop"]').click(),
  };

  function selectTab(buttons, on) {
    buttons.forEach((t) => {
      t.classList.toggle('is-active', t === on);
      t.setAttribute('aria-selected', String(t === on));
    });
  }

  app.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { act, tab, rank, who } = b.dataset;
    if (act) {
      actions[act]?.(b);
      refresh();
    } else if (tab) {
      throwNow?.(); // 投げずに離れたら、代わりに投げて勝負を終える
      selectTab($$('[data-tab]'), b);
      $$('[data-pane]').forEach((p) => motion.show(p, p.dataset.pane === tab));
      notice('');
      error('');
      if (tab === 'ranking') {
        post({ action: 'rankings' }).then((res) => { rankings = res.rankings; renderRanking(); })
          .catch(() => error('ランキングを取得できませんでした'));
      }
    } else if (rank) {
      const keys = [...$$('[data-rank]')].map((t) => t.dataset.rank);
      const dir = Math.sign(keys.indexOf(rank) - keys.indexOf(rankKey));
      rankKey = rank;
      selectTab($$('[data-rank]'), b);
      renderRanking();
      // 右の項目へ移るときは右から、左へ戻るときは左から入る
      if (dir) {
        const shown = ['note', 'list', 'empty', 'last'].map((k) => $(`[data-rank-${k}]`)).filter((el) => !el.hidden);
        motion.slide(shown, { x: 40 * dir, stagger: 0 });
      }
    } else if (who !== undefined) {
      showWho(rankings[rankKey][Number(who)]);
    } else if (b.hasAttribute('data-rank-toggle')) {
      const open = !$('[data-rank-list]').classList.toggle('is-collapsed');
      const label = open ? '畳む' : 'すべて表示';
      b.setAttribute('aria-expanded', String(open));
      b.setAttribute('aria-label', label);
      b.title = label;
    }
  });

  function showGame() {
    throwNow?.();
    $$('[data-game]').forEach((p) => motion.show(p, p.dataset.game === game()));
    if (game() === 'chinchiro') loadBowl();
    refresh();
  }
  $('.casino-picker').addEventListener('change', () => { error(''); showGame(); });

  renderAccount();
  renderRanking();
  renderBlackjack();
  renderHilo();
  renderMuff();
  renderBets();
  // 途中の勝負があれば、そのゲームを開いて再開する
  const resume = ['blackjack', 'hilo', 'muff'].find((name) => active(name));
  if (resume) {
    $(`.casino-picker input[value="${resume}"]`).checked = true;
    $('.casino-picker').dispatchEvent(new Event('change'));
  }
  refresh();
})();
