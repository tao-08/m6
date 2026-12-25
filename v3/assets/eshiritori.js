/* =====================================================================
 *  assets/eshiritori.js — 絵しりとり（eshiritori.php）の画面
 *  判定はすべて api_eshiritori.php。ここは返事を描き、絵と言葉を送るだけ。名前などの値は textContent で入れる
 * ===================================================================== */
(() => {
  const app = document.getElementById('esr');
  if (!app) return;
  const API = 'api_eshiritori.php';
  const room = Number(app.dataset.room);
  const SIZE = Number(app.dataset.size);
  const LETTERS = [...app.dataset.letters];
  const COLORS = [['#1b1a1f', '黒'], ['#d90f0f', '赤'], ['#2563eb', '青'], ['#148a55', '緑'], ['#f2c200', '黄'], ['#8b5a2b', '茶']];
  const WIDTHS = [[5, '細い'], [12, '普通'], [32, '太い']];

  const el = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
    return e;
  };
  const icon = (name) => {
    const e = el('span', 'icon', name);
    e.setAttribute('aria-hidden', 'true');
    return e;
  };
  const button = (cls, onClick, ...kids) => {
    const b = el('button', cls, ...kids);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };
  const picture = (data, alt) => {
    const img = el('img', 'esr-picture');
    img.src = `data:image/png;base64,${data}`;
    img.alt = alt;
    return img;
  };
  const errorText = (e) => (e instanceof TypeError ? '通信に失敗しました' : e.message);

  /* ---------- トップ ---------- */
  if (!room) {
    const list = document.getElementById('esr-rooms');
    const empty = document.getElementById('esr-empty');
    const form = document.getElementById('esr-create-form');
    const load = async () => {
      try {
        const { rooms } = await apiPost(API, { action: 'list' }, '通信に失敗しました');
        list.replaceChildren(...rooms.map((r) => {
          const a = el('a', 'btn btn--primary', '参加');
          a.href = `eshiritori?room=${Number(r.id)}`;
          return el('li', 'card esr-row', el('b', '', r.host), el('span', 'tag', `${r.laps}周`), el('span', 'muted small', `${r.count}人`), a);
        }));
        empty.hidden = rooms.length > 0;
      } catch { /* 次の回で取り直す */ }
      setTimeout(load, document.hidden ? 15000 : 4000);
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        const res = await apiPost(API, { action: 'create', laps: Number(form.elements.laps.value) }, '作成できませんでした');
        location.href = `eshiritori?room=${Number(res.room)}`;
      } catch (err) {
        submit.disabled = false;
        flashToast(errorText(err), 'error');
      }
    });
    load();
    return;
  }

  /* ---------- 部屋 ---------- */
  const pushRow = document.getElementById('esr-push');
  let cur = null;
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let deadline = 0; // この番の残り時間が切れる時刻（performance.now() の値）
  let rollEnd = 0;  // ルーレットが止まる時刻
  let pad = null;   // 自分の番の描く欄 { turn, send(auto) }
  let clock = null; // 残り秒を出す要素
  let showing = false; // 終了の演出と答え合わせの間は、下の画面を描き直さない
  let audio = null;
  // 音はブラウザの決まりで、一度さわった後でないと鳴らせない
  document.addEventListener('pointerdown', () => {
    audio ||= new AudioContext();
    audio.resume();
  });

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    pushRow.hidden = true;
    const home = el('a', 'btn btn--ghost', 'トップへ戻る');
    home.href = 'eshiritori';
    app.replaceChildren(el('p', '', message), home);
  }

  function apply(res) {
    if (cur && res.v < cur.v) return;
    if ('left' in res) {
      deadline = performance.now() + res.left;
      rollEnd = performance.now() + res.roll;
    }
    if (!res.phase) return;
    // 描いている途中で作り直さない。待機中は v が同じでも顔ぶれの様子が変わる
    if (cur && res.v === cur.v && JSON.stringify(res.players) === JSON.stringify(cur.players) && res.host === cur.host) return;
    const prev = cur;
    cur = res;
    if (prev?.phase === 'play' && res.phase === 'end') finish(res.chain);
    else render();
  }

  /** 音を1つ鳴らす。from・length は秒 */
  function beep(hz, from, length, type = 'sine', volume = .2) {
    if (audio?.state !== 'running') return;
    const t = audio.currentTime + from;
    const o = audio.createOscillator();
    const gain = audio.createGain();
    o.type = type;
    o.frequency.value = hz;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + .02);
    gain.gain.setValueAtTime(volume, t + length * .6);
    gain.gain.linearRampToValueAtTime(0, t + length);
    o.connect(gain).connect(audio.destination);
    o.start(t);
    o.stop(t + length);
  }

  /** 全部つながっていれば大きな丸（ピンポンピンポン）、違えばバツ（ブッブー） */
  function verdict(ok) {
    if (ok) [0, .45].forEach((at) => { beep(988, at, .18); beep(784, at + .18, .26); });
    else [[0, .2], [.28, .8]].forEach(([at, length]) => beep(140, at, length, 'square', .15));
    const mark = el('div', `esr-verdict ${ok ? 'is-ok' : 'is-ng'}`, el('span', ''));
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', ok ? '全部つながりました' : 'つながりませんでした');
    document.body.append(mark);
    return new Promise((done) => { setTimeout(() => { mark.remove(); done(); }, 2500); });
  }

  /** 終了の笛（ピッ、ピーッ）。2つの高い音を細かく震わせる */
  function whistle() {
    if (audio?.state !== 'running') return;
    const t = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.value = 0;
    [[0, .15], [.25, .7]].forEach(([from, length]) => {
      gain.gain.setValueAtTime(0, t + from);
      gain.gain.linearRampToValueAtTime(.12, t + from + .02);
      gain.gain.setValueAtTime(.12, t + from + length - .05);
      gain.gain.linearRampToValueAtTime(0, t + from + length);
    });
    gain.connect(audio.destination);
    const trill = audio.createOscillator();
    const depth = audio.createGain();
    trill.frequency.value = 40;
    depth.gain.value = 90;
    trill.connect(depth);
    const tones = [2300, 2420].map((hz) => {
      const o = audio.createOscillator();
      o.frequency.value = hz;
      depth.connect(o.frequency);
      o.connect(gain);
      return o;
    });
    [trill, ...tones].forEach((o) => { o.start(t); o.stop(t + 1); });
  }

  /** 1枚ずつカメラが寄って、描いた人と言葉を出す。画面を押すと次へ */
  function reveal(chain) {
    if (!chain.length) return Promise.resolve();
    const frames = chain.map((d) => picture(d.image, ''));
    const track = el('div', 'esr-show__track', ...frames);
    const caption = el('div', 'esr-show__caption');
    caption.setAttribute('aria-live', 'polite');
    const skip = button('btn btn--sm esr-show__skip', () => close(), 'スキップ');
    const box = el('div', 'esr-show', el('div', 'esr-show__view', track), caption, skip);
    let i = -1;
    let timers = [];
    let close;
    const done = new Promise((resolve) => {
      close = () => {
        timers.forEach(clearTimeout);
        box.remove();
        resolve();
      };
    });
    const focus = () => {
      const frame = frames[i];
      track.style.transform = `translateX(${frames[0].offsetLeft - frame.offsetLeft}px)`;
    };
    const next = () => {
      timers.forEach(clearTimeout);
      if (dead || ++i >= chain.length) { close(); return; }
      const d = chain[i];
      frames.forEach((f, k) => f.classList.toggle('is-focus', k === i));
      focus();
      caption.classList.remove('is-open');
      caption.replaceChildren(
        el('span', 'strong', `${d.name} 作`),
        el('b', 'esr-show__word', d.word || '？'));
      timers = [
        setTimeout(() => {
          caption.classList.add('is-open');
          if (d.ok === false) caption.append(el('span', 'tag', 'つながらず'));
        }, 1200),
        setTimeout(next, 3400),
      ];
    };
    box.addEventListener('click', (e) => { if (!skip.contains(e.target)) next(); });
    document.body.append(box);
    next();
    return done;
  }

  async function finish(chain) {
    showing = true;
    pad = null;
    whistle();
    await gameEnd.finish('終了');
    await gameEnd.finish('答え合わせ');
    if (!dead) await reveal(chain);
    if (!dead && chain.length) await verdict(chain.every((d) => d.ok === true));
    showing = false;
    if (!dead) render(); // 演出の間に「もう一度」が押されていれば、待機の画面になる
  }

  async function poll() {
    clearTimeout(timer);
    if (dead || inflight) return;
    inflight = true;
    try {
      const res = await postJson(API, { action: 'state', room, v: cur ? cur.v : -1, hidden: document.hidden });
      const json = await res.json().catch(() => null);
      if ([401, 403, 404].includes(res.status)) stop(json?.error || '部屋が見つかりません');
      else if (res.ok && json && !dead) apply(json);
    } catch { /* 次の回で取り直す */ }
    inflight = false;
    if (!dead) timer = setTimeout(poll, document.hidden ? 5000 : cur?.phase === 'play' ? 1000 : 2000);
  }

  /** 操作を送る。成功したら true */
  async function act(action, extra = {}) {
    if (busy) return false;
    busy = true;
    let ok = false;
    try {
      const res = await apiPost(API, { action, room, ...extra }, '通信に失敗しました');
      if (action === 'leave') location.href = 'eshiritori';
      else apply(res);
      ok = true;
    } catch (e) {
      flashToast(errorText(e), 'error');
    }
    busy = false;
    return ok;
  }

  /* ---------- 描画 ---------- */
  const leaveButton = () => button('btn btn--ghost', () => act('leave'), '退出');

  function waitView() {
    const rows = cur.players.map((p) => el('li', 'card esr-row', el('b', '', p.name), p.away && el('span', 'tag', '離席')));
    const actions = el('div', 'esr-actions');
    if (!cur.member) {
      actions.append(button('btn btn--primary', () => act('join'), '参加'));
    } else {
      actions.append(leaveButton());
      if (cur.host) {
        const start = button('btn btn--primary', () => act('start'), icon('play_arrow'), '開始');
        start.disabled = cur.players.length < 2;
        actions.append(start);
      }
    }
    return [el('span', 'tag', `${cur.laps}周`), el('ul', 'esr-list', ...rows), actions];
  }

  /** 最初の文字のルーレット。だんだん遅くなって、決まった文字で止まる */
  function roulette() {
    const face = el('b', 'esr-letter', cur.letter);
    const box = el('div', 'esr-roulette', el('span', 'muted small', '最初の文字'), face);
    let i = Math.floor(Math.random() * LETTERS.length);
    const spin = () => {
      const left = rollEnd - performance.now();
      if (!face.isConnected) return;
      if (left <= 1000 || motion.reduced()) { // 最後の1秒は、決まった文字を見せる
        face.textContent = cur.letter;
        face.classList.add('is-set');
        return;
      }
      face.textContent = LETTERS[i++ % LETTERS.length];
      setTimeout(spin, 50 + 300 * Math.max(0, 1 - (left - 1000) / 2000) ** 2);
    };
    requestAnimationFrame(spin);
    return box;
  }

  function drawPad(turn) {
    const canvas = el('canvas', 'esr-picture esr-canvas');
    canvas.width = canvas.height = SIZE;
    canvas.setAttribute('aria-label', '絵を描く欄');
    const g = canvas.getContext('2d');
    g.lineCap = g.lineJoin = 'round';
    const strokes = []; // { color, width, points: [[x, y], …] }。1つ戻すときは描き直す
    let color = COLORS[0][0];
    let width = WIDTHS[1][0];
    let line = null;

    const segment = (s, a, b) => {
      g.strokeStyle = s.color;
      g.lineWidth = s.width;
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.stroke();
    };
    const redraw = () => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, SIZE, SIZE);
      strokes.forEach((s) => s.points.forEach((p, i) => segment(s, s.points[i - 1] || p, p)));
    };
    const point = (e) => {
      const box = canvas.getBoundingClientRect();
      return [((e.clientX - box.left) / box.width) * SIZE, ((e.clientY - box.top) / box.height) * SIZE];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (line || e.button > 0) return;
      canvas.setPointerCapture(e.pointerId);
      const p = point(e);
      line = { id: e.pointerId, color, width, points: [p] };
      strokes.push(line);
      segment(line, p, p);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (line?.id !== e.pointerId) return;
      const p = point(e);
      segment(line, line.points[line.points.length - 1], p);
      line.points.push(p);
    });
    const end = (e) => { if (line?.id === e.pointerId) line = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    redraw();

    const choices = [];
    const choice = (label, pressed, pick, ...kids) => {
      const b = button('esr-tool', () => {
        pick();
        choices.forEach((c) => c.b.setAttribute('aria-pressed', String(c.on())));
      }, ...kids);
      b.setAttribute('aria-label', label);
      b.title = label;
      choices.push({ b, on: pressed });
      b.setAttribute('aria-pressed', String(pressed()));
      return b;
    };
    const colors = COLORS.map(([c, name]) => {
      const dot = el('span', 'esr-dot');
      dot.style.background = c;
      return choice(name, () => color === c, () => { color = c; }, dot);
    });
    colors.push(choice('消しゴム', () => color === '#fff', () => { color = '#fff'; }, icon('ink_eraser')));
    const widths = WIDTHS.map(([w, name]) => {
      const dot = el('span', 'esr-dot esr-dot--pen');
      dot.style.width = dot.style.height = `${Math.max(4, w / 1.6)}px`;
      return choice(name, () => width === w, () => { width = w; }, dot);
    });
    const tool = (label, name, run) => {
      const b = button('esr-tool', () => { run(); redraw(); }, icon(name));
      b.setAttribute('aria-label', label);
      b.title = label;
      return b;
    };

    const input = el('input');
    input.name = 'word';
    input.maxLength = 20;
    input.placeholder = '描いた言葉をひらがなで';
    input.setAttribute('aria-label', '描いた言葉');
    input.autocomplete = 'off';
    const submit = el('button', 'btn btn--primary', '送信');
    const form = el('form', 'field esr-answer', input, submit);
    const send = async (auto) => {
      submit.disabled = true;
      await act('draw', { turn, word: input.value, image: canvas.toDataURL('image/png'), auto });
      submit.disabled = false;
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); send(false); });

    pad = { turn, send };
    return [canvas,
      el('div', 'esr-tools', ...colors),
      el('div', 'esr-tools', ...widths, tool('元に戻す', 'undo', () => strokes.pop()), tool('すべて消す', 'delete', () => strokes.splice(0))),
      form];
  }

  function playView() {
    clock = el('b', 'esr-clock');
    const head = el('div', 'esr-head',
      el('span', 'tag', `${cur.turn + 1}/${cur.total}枚目`),
      el('span', 'tag', `最初の文字「${cur.letter}」`),
      el('span', 'strong', cur.mine ? 'あなたの番' : `${cur.drawer}の番`),
      clock);
    const prev = cur.prev
      ? el('figure', 'esr-prev', el('figcaption', 'muted small', '前の絵'), picture(cur.prev, '前の絵'))
      : el('p', 'strong', `「${cur.letter}」で始まる言葉`);
    return [head, prev, ...(cur.mine ? drawPad(cur.turn) : [])];
  }

  function endView() {
    const items = cur.chain.map((d) => el('li', `card esr-result${d.ok === false ? ' is-ng' : ''}`,
      picture(d.image, d.word || '言葉なし'),
      el('b', 'esr-word', d.word || '？'),
      el('span', 'muted small', d.name),
      d.ok === false && el('span', 'tag', 'つながらず')));
    const actions = el('div', 'esr-actions');
    if (cur.member) actions.append(leaveButton(), button('btn btn--primary', () => act('again'), 'もう一度'));
    return [el('p', 'strong', `最初の文字「${cur.letter}」`), el('ol', 'esr-chain', ...items), actions];
  }

  function render() {
    if (showing) return;
    pad = null;
    clock = null;
    pushRow.hidden = !(cur.phase === 'wait' && cur.member);
    if (cur.phase === 'play' && rollEnd > performance.now() + 300) {
      app.replaceChildren(roulette());
      const v = cur.v;
      setTimeout(() => { if (!dead && cur.v === v) render(); }, rollEnd - performance.now());
      return;
    }
    app.replaceChildren(...(cur.phase === 'wait' ? waitView() : cur.phase === 'play' ? playView() : endView()));
  }

  let sentAt = 0;
  setInterval(() => {
    if (dead || cur?.phase !== 'play' || !clock) return;
    const left = Math.max(0, deadline - performance.now());
    clock.textContent = `${Math.ceil(left / 1000)}秒`;
    // 時間切れは描いた分を送る。失敗したら少し待ってやり直す
    if (!left && pad && pad.turn === cur.turn && !busy && performance.now() - sentAt > 1500) {
      sentAt = performance.now();
      pad.send(true);
    }
  }, 200);

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  // 開いた人は、待機中の部屋にそのまま入る
  (async () => {
    await poll();
    if (cur?.phase === 'wait' && !cur.member) await act('join');
  })();
})();
