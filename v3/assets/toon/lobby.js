// 通信対戦の部屋の画面と連絡役。DOM は自分で作る。外から来た文字は textContent だけで入れる。
const LEVELS = [['easy', 'よわい'], ['normal', 'ふつう'], ['hard', 'つよい'], ['max', 'さいきょう']];
const WEAPONS = ['guitar', 'bass', 'drum', 'keys'];
const HEADERS = { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content ?? '' };
const BACK = 'M14.5 5L8 12l6.5 7';

const load = (store, key) => { try { return window[store].getItem(key) || ''; } catch { return ''; } };
const save = (store, key, value) => {
  try { value ? window[store].setItem(key, value) : window[store].removeItem(key); } catch { /* 保存できなくても遊べる */ }
};

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const button = (props, ...children) => el('button', { type: 'button', ...props }, ...children);
const press = (node, on) => node.setAttribute('aria-pressed', on);

function weaponName(id) {
  return document.querySelector(`#weapons button[data-w="${id}"] strong`)?.textContent || id;
}
function weaponIcon(id) {
  const svg = document.querySelector(`#weapons button[data-w="${id}"] svg`)?.cloneNode(true);
  svg?.setAttribute('aria-hidden', 'true');
  return svg || el('span', { textContent: weaponName(id) });
}

// 人の名前は端末から送らず、部屋の API が決める（名義、なければ本名）
export function createLobby({ api, weapon, look, onIce, onRoom, onSignal, onMatch, onLeave, onWatch }) {
  // sessionStorage は窓ごと。同じ PC の別の窓は別人になる
  let token = load('sessionStorage', 'toon_token');
  if (!/^[0-9a-f]{32}$/.test(token)) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    save('sessionStorage', 'toon_token', token);
  }

  let room = null;
  let mode = 'off'; // off | list | room
  let epoch = 0; // 部屋を出入りするたびに増やし、前の返事を捨てる
  let lastMatch = 0;
  let timer = 0, polling = false, again = false, fails = 0, entering = false;
  let chain = Promise.resolve(); // 通信は1本ずつ。返事の順番が入れ替わらない
  let inbox = Promise.resolve();

  const call = (action, extra = {}) => post(api, { action, token, ...extra });
  function post(url, data) {
    const body = JSON.stringify(data);
    const result = chain.then(async () => {
      const res = await fetch(url, { method: 'POST', headers: HEADERS, body, signal: AbortSignal.timeout(5000) });
      const json = await res.json();
      if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
      return json;
    });
    chain = result.catch(() => {});
    return result;
  }

  /* ---------- 画面 ---------- */
  // 名義。空にすると本名に戻る。ログインのない試作では出さない
  const { real = '', name: shown = '' } = document.body.dataset;
  const nameInput = el('input', { maxLength: 30, autocomplete: 'off', placeholder: real, value: shown === real ? '' : shown });
  const nameRow = el('label', { className: 'lb-name', hidden: !real }, '名前', nameInput);
  let named = nameInput.value;
  nameInput.addEventListener('change', async () => {
    say();
    try {
      const { name } = await post('api_game_name.php', { name: nameInput.value });
      named = nameInput.value = name === real ? '' : name;
    } catch (e) {
      nameInput.value = named;
      say(e.status ? e.message : '通信できません');
    }
  });
  const rows = el('div', { className: 'lb-rooms' });
  const none = el('p', { className: 'lb-note', textContent: '待機中の部屋はありません', hidden: true });
  const create = button({ className: 'main', textContent: '部屋を作成' });
  const listPanel = el('div', { className: 'panel' }, nameRow, rows, none, create);

  const seats = [0, 1, 2, 3].map((seat) => {
    const node = button({ className: 'lb-seat' }, el('span', { className: 'lb-icon' }), el('span', { className: 'lb-who' }));
    node.addEventListener('click', () => act('seat', { seat }));
    return node;
  });
  const team = (n, list) => {
    const node = el('div', { className: 'lb-team' }, ...list);
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', `チーム${n}`);
    return node;
  };
  const teams = [team(1, seats.slice(0, 2)), team(2, seats.slice(2))];
  const weaponRow = el('div', { className: 'lb-weapons' });
  weaponRow.setAttribute('role', 'group');
  weaponRow.setAttribute('aria-label', '楽器');
  const weapons = WEAPONS.map((id) => {
    const node = button({}, weaponIcon(id));
    node.setAttribute('aria-label', weaponName(id));
    node.addEventListener('click', () => act('weapon', { weapon: id }));
    weaponRow.append(node);
    return node;
  });
  const levelRow = el('div', { className: 'lb-levels' }, el('span', { textContent: 'CPU' }));
  levelRow.setAttribute('role', 'group');
  levelRow.setAttribute('aria-label', 'CPUの強さ');
  const levels = LEVELS.map(([level, label]) => {
    const node = button({ textContent: label });
    node.addEventListener('click', () => act('level', { level }));
    levelRow.append(node);
    return node;
  });
  const start = button({ className: 'main', textContent: '始める' });
  start.addEventListener('click', () => act('start'));
  const wait = el('p', { className: 'lb-note', textContent: '開始を待っています' });
  const roomPanel = el('div', { className: 'panel' },
    el('div', { className: 'lb-teams' }, ...teams),
    weaponRow, levelRow, start, wait,
    el('a', { className: 'lb-away', href: 'tools?tab=game', textContent: '待機したまま戻る' }));

  const back = button({ className: 'lb-back' });
  back.setAttribute('aria-label', '戻る');
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', BACK);
  arrow.append(path);
  back.append(arrow);

  const error = el('p', { className: 'lb-error', hidden: true });
  error.setAttribute('role', 'alert');
  const screen = el('section', { className: 'screen lobby', hidden: true }, back, listPanel, roomPanel, error);
  // 入力中の文字が試合の操作として扱われないようにする
  screen.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(screen);

  function say(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }
  function visible(on) {
    screen.hidden = !on;
    document.body.classList.toggle('lobby-open', on); // 元の「戻る」リンクが重ならないようにする
  }
  function panels() {
    listPanel.hidden = !!room;
    roomPanel.hidden = !room;
  }

  // 作り直すと押している最中のボタンが消えるので、変わった所だけ書き換える
  function renderList(list) {
    const old = new Map([...rows.children].map((n) => [n.dataset.id, n]));
    for (const r of list) {
      let node = old.get(r.id);
      old.delete(r.id);
      if (!node) {
        node = button({}, el('span'), el('span'));
        node.dataset.id = r.id;
        node.addEventListener('click', () => (node.dataset.playing ? onWatch?.(r.id) : enter('join', { room: r.id })));
        rows.append(node);
      }
      node.children[0].textContent = r.host;
      node.dataset.playing = r.playing ? '1' : '';
      node.children[1].textContent = r.playing ? '観戦' : `${r.count}/4`;
      node.disabled = !r.open && !r.playing;
    }
    for (const node of old.values()) node.remove();
    none.hidden = list.length > 0;
  }

  function renderRoom() {
    const host = room.host === room.me;
    const waiting = room.phase === 'wait';
    const mine = room.players.find((p) => p.id === room.me);
    // ゲーム中は誰の画面でも自分がオレンジなので、自分のいるチームを t1 の色にする
    const myTeam = mine?.seat < 2 ? 0 : 1;
    teams.forEach((node, i) => node.classList.toggle('t2', i !== myTeam));
    seats.forEach((node, seat) => {
      const p = room.players.find((q) => q.seat === seat);
      const [icon, who] = node.children;
      if (icon.dataset.w !== (p?.weapon || '')) {
        icon.dataset.w = p?.weapon || '';
        icon.replaceChildren(...(p ? [weaponIcon(p.weapon)] : []));
      }
      who.textContent = p ? p.name : 'CPU';
      node.setAttribute('aria-label', p ? `${p.name} ${weaponName(p.weapon)}` : 'CPU');
      node.classList.toggle('empty', !p);
      node.classList.toggle('me', p?.id === room.me);
      node.disabled = !!p || !waiting;
    });
    weapons.forEach((node, i) => press(node, mine?.weapon === WEAPONS[i]));
    levels.forEach((node, i) => {
      press(node, room.level === LEVELS[i][0]);
      node.disabled = !host || !waiting;
    });
    start.hidden = !host;
    start.disabled = !waiting;
    wait.hidden = host;
  }

  /* ---------- 部屋の出入りと通信 ---------- */
  function apply(next) {
    const messages = next.inbox;
    room = next;
    save('sessionStorage', 'toon_room', room.id);
    renderRoom();
    const id = room.id;
    const safe = (fn) => { try { fn(); } catch (e) { console.error(e); } };
    safe(() => onRoom?.(next));
    if (next.phase === 'play' && next.match > lastMatch) {
      lastMatch = next.match;
      safe(() => onMatch?.(next));
    }
    for (const m of messages) {
      inbox = inbox.then(() => (room?.id === id ? onSignal?.(m.from, m.data) : undefined)).catch((e) => console.error(e));
    }
  }

  // 部屋の状態を捨てて一覧に戻す
  function drop() {
    epoch++;
    room = null;
    lastMatch = 0;
    save('sessionStorage', 'toon_room', '');
    if (mode === 'room') mode = 'list';
    panels();
    onLeave?.();
  }

  async function poll() {
    clearTimeout(timer);
    if (mode === 'off') return;
    if (polling) { again = true; return; }
    polling = true;
    const at = epoch;
    try {
      if (room) {
        const next = await call('state', { room: room.id, hidden: document.hidden });
        if (at === epoch) apply(next);
      } else {
        const { rooms } = await call('list');
        if (at === epoch) renderList(rooms);
      }
      fails = 0;
    } catch (e) {
      if (at === epoch) {
        if (room && (e.status === 404 || e.status === 403)) { drop(); say(e.message); }
        else fails++;
      }
    }
    polling = false;
    const base = !room ? 2000 : room.phase === 'play' ? 2000 : 1000;
    const delay = again ? 0 : Math.min(base * (fails + 1), 4000); // 10秒で外されるので空けすぎない
    again = false;
    if (mode !== 'off') timer = setTimeout(poll, delay);
  }

  async function act(action, extra = {}) {
    if (!room) return;
    const at = epoch;
    say();
    try {
      const next = await call(action, { room: room.id, ...extra });
      if (at === epoch) apply(next);
    } catch (e) {
      if (at === epoch) say(e.status ? e.message : '通信できません');
    }
    poll();
  }

  async function enter(action, extra = {}) {
    if (entering || room) return;
    entering = true;
    const at = epoch;
    say();
    try {
      const next = await call(action, { weapon: weapon(), look: look(), ...extra });
      if (at === epoch) { epoch++; mode = 'room'; apply(next); panels(); }
      else call('leave', { room: next.id }).catch(() => {}); // 入る前に画面を閉じた
    } catch (e) {
      if (at === epoch) say(e.status ? e.message : '通信できません');
    }
    entering = false;
    poll();
  }

  function leave() {
    if (!room) return Promise.resolve();
    const id = room.id;
    const done = call('leave', { room: id }).catch(() => {}); // 届かなくても10秒で外れる
    drop();
    say();
    if (screen.hidden) { mode = 'off'; clearTimeout(timer); } else poll();
    return done;
  }

  function close() {
    epoch++;
    mode = 'off';
    clearTimeout(timer);
    visible(false);
    say();
    onLeave?.();
  }

  create.addEventListener('click', () => enter('create'));
  back.addEventListener('click', () => (room ? leave() : close()));

  async function open() {
    visible(true);
    if (mode !== 'off') { panels(); return poll(); }
    mode = room ? 'room' : 'list';
    renderList([]);
    none.hidden = true;
    panels();
    call('ice').then((r) => onIce(r.iceServers)).catch(() => {}); // 通信は順番に流れるので、部屋に入る前に届く。届かなければ直接つなぐ
    const saved = new URLSearchParams(location.search).get('room') || load('sessionStorage', 'toon_room');
    if (!room && saved) { // 再読み込み。まだ席があれば部屋に戻る
      const at = epoch;
      try {
        const next = await call('state', { room: saved });
        if (at === epoch) { epoch++; mode = 'room'; apply(next); panels(); }
      } catch (e) {
        if (e.status) save('sessionStorage', 'toon_room', '');
        // 通知や「待機中」から別のタブで開いた: 同じ部屋に入り直す
        if (e.status === 403 && new URLSearchParams(location.search).has('room')) await enter('join', { room: saved });
      }
    }
    poll();
  }

  // ページを離れても退出しない。ほかのページでは versus_wait.js が待機を続け、続かなければ部屋の API が外す
  addEventListener('pageshow', (e) => { if (e.persisted) poll(); });
  // 画面を閉じる直前に、見ていないことを伝える（通知が届くように）
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { poll(); return; }
    if (room?.phase !== 'wait') return;
    const body = JSON.stringify({ action: 'state', token, room: room.id, hidden: true });
    fetch(api, { method: 'POST', headers: HEADERS, body, keepalive: true }).catch(() => {});
  });

  return {
    open,
    hide: () => visible(false),
    show: () => {
      if (mode === 'off') return open();
      visible(true);
      panels();
      poll();
    },
    async signal(to, data) {
      if (!room) return;
      const sent = call('signal', { room: room.id, to, data });
      poll(); // 送った直後の state を予約する（通信は順番に流れる）
      await sent;
    },
    // 勝ったことを知らせる。返事の abby が付いたアビー
    async claim(diff = 0) {
      return room ? call('result', { room: room.id, match: lastMatch, diff }) : null;
    },
    async finish() {
      if (room && room.host === room.me) await act('finish');
    },
    // 観戦者に見せる状況を送る。返事の watched は、観戦者がいるかどうか
    async snap(data) {
      return room && room.host === room.me ? call('snap', { room: room.id, data }) : null;
    },
    watch: (id) => call('watch', { room: id }),
    leave,
    get room() { return room; },
  };
}
