/* =====================================================================
 *  assets/crane/main.js — クレーンゲーム（crane.php）の画面の動き
 *    物理は sim.js、描画は view.js。ここは操作・1ゲームの流れ・記録（api_crane.php）だけ
 *    apiPost・gameEnd・Ranking は先に読み込む共通の JS
 * ===================================================================== */
import { load, createSim, DT } from './sim.js';
import { createView } from './view.js';
import { PRIZES } from './prizes.js';
import { createSound } from './sound.js';

const app = document.getElementById('crane-app');
const $ = (sel) => app.querySelector(sel);
const stage = $('[data-stage]');
const canvas = $('[data-view]');
const controls = $('[data-controls]');
const dropBtn = $('[data-act="drop"]');
const cameraBtn = $('[data-act="camera"]');
const againBtn = $('[data-act="again"]');
const retryBtn = $('[data-act="retry"]');
const soundBtn = $('[data-act="sound"]');
const shutter = $('[data-shutter]');
const errBox = $('[data-error]');
const resultBox = $('[data-result]');
const triesBox = $('.crane-tries');
const scoreBox = $('[data-score-now]');
const tray = $('[data-tray]');
const rankBox = document.getElementById('crane-ranking');
const prizesBtn = $('[data-sheet-open="crane-prizes"]');
const TRIES = Number(app.dataset.tries);
const BASE = JSON.parse(app.dataset.base);
const MAX_STEPS = 4;
const SWAP_MS = 1100; // 「景品入れ替え中…」を読める最短の時間
const sfx = createSound();

const post = (body) => apiPost('api_crane.php', body, '送信できませんでした');

let view = null;
let sim = null;
let game = '';
let points = {};     // この回の景品の点数（サーバーが決める）
let tries = 0;
let score = 0;
let won = [];        // サーバーに送る景品の id
let tryWon = [];     // いまの1回で取った景品の id
let cutin = Promise.resolve();
let over = true;     // 始める前と終わったあと
let starting = false;
let retry = null;    // 再送信ボタンでやり直す処理
let dirty = true;    // 描き直しが必要

/* ---------- 表示 ---------- */
function paintTries() {
  triesBox.replaceChildren(...Array.from({ length: TRIES }, (_, i) => {
    const dot = document.createElement('i');
    dot.classList.toggle('is-on', i < tries);
    return dot;
  }));
  triesBox.setAttribute('aria-label', `残り${tries}回`);
}

function paintDrop() {
  const off = over || starting || tries <= 0 || sim.phase !== 'aim';
  if (dropBtn.disabled !== off) dropBtn.disabled = off;
}

function fail(message, again) {
  sfx.hum(null);
  errBox.textContent = message;
  errBox.hidden = false;
  retry = again;
  retryBtn.hidden = !again;
}

function clearError() {
  errBox.hidden = true;
  retryBtn.hidden = true;
  retry = null;
}

/* ---------- 景品の入れ替え ---------- */
/** シャッターを開け閉めし、動き終わるまで待つ */
function slideShutter(closed) {
  sfx.play(closed ? 'shutterClose' : 'shutterOpen');
  shutter.classList.toggle('is-closed', closed);
  return Promise.all(shutter.getAnimations().map((a) => a.finished)).catch(() => {});
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const painted = () => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); });

/** 帯を出してシャッターを閉じる。戻り値の関数で、読める時間がたってから帯を引いて開ける */
async function closeStage() {
  const dismiss = gameEnd.hold('景品入れ替え中…');
  const readable = wait(SWAP_MS);
  stage.setAttribute('aria-busy', 'true');
  window.scrollTo({ top: 0, behavior: motion.reduced() ? 'auto' : 'smooth' });
  await slideShutter(true);
  await painted(); // 閉じた画面を描いてから、重い処理（createSim）に入る
  return async () => {
    await readable;
    dismiss();
    await slideShutter(false);
    stage.setAttribute('aria-busy', 'false');
  };
}

/* ---------- 1ゲーム ---------- */
async function start() {
  if (starting) return;
  starting = true;
  againBtn.disabled = true;
  clearError();
  gameEnd.clear();
  sfx.hum(null);
  release();
  if (sim) paintDrop(); // 開くまで下ろせない
  const request = post({ action: 'start' });
  request.catch(() => {}); // 失敗は下の await で受ける（閉じている間に届いても未処理にしない）
  const reopen = sim ? await closeStage() : null; // 最初の読み込みでは閉じない
  try {
    const res = await request;
    const next = createSim(crypto.getRandomValues(new Uint32Array(1))[0], res.lineup);
    view.attach(next);
    sim?.free();
    sim = next;
    game = res.game;
    points = res.points;
    tries = TRIES;
    score = 0;
    won = [];
    tryWon = [];
    endWait = 0;
    phase = 'aim';
    tray.replaceChildren();
    scoreBox.textContent = '0';
    resultBox.hidden = true;
    controls.hidden = false;
    paintTries();
    view.sync(sim, 0);
    view.render(); // 開く前に、新しい箱を描いておく
    await reopen?.();
    over = false;
    dirty = true;
  } catch (e) {
    await reopen?.();
    fail(e.message || '送信できませんでした', start);
  } finally {
    starting = false;
    againBtn.disabled = false;
    if (sim) paintDrop();
  }
}

function take(id) {
  won.push(id);
  tryWon.push(id);
  score += points[id];
  scoreBox.textContent = Ranking.fmt(score);
  const li = document.createElement('li');
  const img = document.createElement('img');
  img.src = view.thumb(id);
  img.alt = PRIZES[id].name;
  li.append(img);
  tray.append(li);
  sfx.play(id === 'capsule' ? 'gold' : 'win');
  const got = tryWon.reduce((sum, i) => sum + points[i], 0);
  cutin = gameEnd.cutin('win', tryWon.map((i) => PRIZES[i].name).join('・'), `${got}点`);
}

/** この回の景品を、点数の高い順に並べる。基本の点数から動いたものには矢印 */
function paintPrizes() {
  const rows = Object.entries(points).sort((a, b) => b[1] - a[1]).map(([id, n]) => {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.src = view.thumb(id);
    img.alt = '';
    const name = document.createElement('span');
    name.textContent = PRIZES[id].name;
    const value = document.createElement('b');
    value.textContent = `${Ranking.fmt(n)}点`;
    const moved = document.createElement('i');
    if (Math.abs(n - BASE[id]) >= 10) {
      moved.append(app.querySelector(`template[data-moved="${n > BASE[id] ? 'up' : 'down'}"]`).content.cloneNode(true));
    }
    li.append(img, name, moved, value);
    return li;
  });
  $('[data-prizes]').replaceChildren(...rows);
  dirty = true;
}

async function finish() {
  over = true;
  sfx.hum(null);
  release();
  paintDrop();
  const body = { action: 'finish', game, prizes: [...won] };
  await cutin;
  await gameEnd.finish();
  send(body);
}

async function send(body) {
  clearError();
  let r;
  try {
    r = await post(body);
  } catch (e) {
    fail(e.message || '送信できませんでした', () => send(body));
    return;
  }
  $('[data-score]').textContent = Ranking.fmt(r.score);
  $('[data-best]').textContent = Ranking.bestText(r);
  $('[data-rank]').textContent = Ranking.rankText(r);
  resultBox.querySelectorAll('p').forEach((p) => { p.hidden = !p.textContent; });
  controls.hidden = true;
  resultBox.hidden = false;
  if (rankBox) Ranking.render(rankBox, r);
  gameEnd.score(r, r.score);
  if (r.score > 0) sfx.play('fanfare');
}

/* ---------- 操作 ---------- */
let facing = 0;         // 矢印の向きの基準。0 = 正面、1 = 右横、-1 = 左横
const held = new Map(); // ポインタ番号やキー → 向き

/** 画面の上下左右を、いまのカメラから見た箱の向きにする。押している間は基準を変えない */
function steer() {
  if (!held.size) {
    const turn = view.az / (Math.PI / 180);
    if (facing === 0 && Math.abs(turn) > 55) facing = Math.sign(turn);
    else if (facing !== 0 && turn * facing < 35) facing = 0;
  }
  const on = new Set(held.values());
  const h = on.has('right') - on.has('left');
  const v = on.has('down') - on.has('up');
  sim.input.x = facing ? v * facing : h;
  sim.input.z = facing ? -h * facing : v;
}

function paintDirs() {
  const on = new Set(held.values());
  app.querySelectorAll('[data-dir]').forEach((b) => b.classList.toggle('is-on', on.has(b.dataset.dir)));
}

function hold(key, dir) {
  if (starting) return;
  held.set(key, dir);
  paintDirs();
}

function unhold(key) {
  if (held.delete(key)) paintDirs();
}

function release() {
  held.clear();
  paintDirs();
}

function drop() {
  if (over || starting || tries <= 0 || sim.phase !== 'aim') return;
  tries--;
  tryWon = [];
  sim.drop();
  sfx.play('press');
  paintTries();
  paintDrop();
  dirty = true;
}

function paintCamera() {
  const side = String(Math.abs(view.az) > Math.PI / 4);
  if (cameraBtn.getAttribute('aria-pressed') !== side) cameraBtn.setAttribute('aria-pressed', side);
}

function toggleCamera() {
  view.preset(Math.abs(view.az) <= Math.PI / 4);
  paintCamera();
}

function paintSound() {
  soundBtn.setAttribute('aria-pressed', String(sfx.on));
  soundBtn.querySelector('.icon').textContent = sfx.on ? 'volume_up' : 'volume_off';
}

/** 箱の中の絵を指でのぞき込む: 1本でドラッグして回す、2本でつまんで拡大、続けて2回押すと元に戻る */
function bindCamera() {
  const fingers = new Map(); // ポインタ番号 → 位置
  let tap = null;            // 動かさずに離したら「押した」とみなす候補
  let lastTap = null;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tap = fingers.size === 1 ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const before = fingers.size === 2 ? spread() : 0;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (fingers.size === 2) {
      const after = spread();
      if (before > 0 && after > 0) view.zoomBy(after / before);
    } else {
      // 横は画面の幅で約 180 度
      const k = Math.PI / canvas.clientWidth;
      view.orbit(-dx * k, dy * k * .7);
      paintCamera();
    }
  });
  const end = (e) => {
    if (!fingers.delete(e.pointerId) || e.type !== 'pointerup' || !tap || e.timeStamp - tap.at > 300) return;
    if (lastTap && e.timeStamp - lastTap.at < 400 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      view.reset();
      paintCamera();
      lastTap = null;
    } else lastTap = { x: e.clientX, y: e.clientY, at: e.timeStamp };
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => canvas.addEventListener(t, end));
  // ホイール（トラックパッドのつまむ操作は ctrlKey）。これ以上変えられない向きは、ページのスクロールに任せる
  canvas.addEventListener('wheel', (e) => {
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    const changed = view.zoomBy(Math.exp(-px * (e.ctrlKey ? .01 : .0015)));
    if (changed || e.ctrlKey) e.preventDefault();
  }, { passive: false });
}

function bind() {
  bindCamera();
  app.querySelectorAll('[data-dir]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      hold(e.pointerId, b.dataset.dir);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => b.addEventListener(t, (e) => unhold(e.pointerId)));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  // 押した瞬間に動かす（移動ボタンを押したままの2本目の指では click が出ないため）。click はキーボードだけ
  [[dropBtn, drop], [cameraBtn, toggleCamera]].forEach(([b, run]) => {
    b.addEventListener('pointerdown', (e) => { if (e.button === 0) run(); });
    b.addEventListener('click', (e) => { if (e.detail === 0) run(); });
  });
  soundBtn.addEventListener('click', () => {
    sfx.set(!sfx.on);
    paintSound();
  });
  soundBtn.addEventListener('mousedown', (e) => e.preventDefault()); // Space はアームを下ろすのまま
  paintSound();
  controls.addEventListener('mousedown', (e) => e.preventDefault()); // 押したボタンに焦点を残さない（Space が下ろすのまま）
  againBtn.addEventListener('click', start);
  // 開くのは共通の data-sheet-open。開いている間はアームを動かさない
  prizesBtn.addEventListener('click', () => {
    release();
    paintPrizes();
  });
  retryBtn.addEventListener('click', () => retry?.());

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  };
  document.addEventListener('keydown', (e) => {
    if (over || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || app.querySelector('dialog[open]')) return;
    if (e.target.closest?.('input, textarea, select, dialog, [contenteditable]')) return;
    if (KEYS[e.code]) {
      e.preventDefault();
      hold(e.code, KEYS[e.code]);
    } else if (e.code === 'Space') {
      if (e.target.closest?.('button, summary')) return; // ボタンはそのまま押せる
      e.preventDefault();
      if (!e.repeat) drop();
    } else if (e.code === 'KeyV' && !e.repeat) {
      toggleCamera();
    }
  });
  document.addEventListener('keyup', (e) => unhold(e.code));
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    release();
    frames = 0;
    spent = 0;
    dirty = true;
  });

  new ResizeObserver(() => {
    view.resize();
    dirty = true;
  }).observe(stage);
  canvas.addEventListener('webglcontextrestored', () => { dirty = true; });
}

/* ---------- 毎コマ ---------- */
let last = 0;
let acc = 0;
let idle = 0;
let endWait = 0;  // 最後の1回のあと、転がっている景品を待つ秒数
let frames = 0;   // 画質を決めるために数えるコマ
let spent = 0;

/* ---------- 音 ---------- */
let phase = 'aim';
const fallSpeed = new WeakMap(); // 景品 → 1コマ前の縦の速さ

/** 物理を1コマ進めたあとに、状態を見て音を出す（読むだけ）。返すのは鳴らし続ける音 [種類, 高さ] */
function listen(before) {
  const { pos } = sim;
  if (sim.phase !== phase) {
    if (sim.phase === 'close') sfx.play('close');
    else if (sim.phase === 'open') sfx.play('open');
    else if (phase === 'open' && !over && !tryWon.length) sfx.play('miss');
    phase = sim.phase;
  }
  // 落ちてぶつかった音。始まってすぐの山の揺れは鳴らさない
  for (const p of sim.prizes) {
    const v = p.body.linvel().y;
    const hit = v - (fallSpeed.get(p) ?? 0);
    if (!over && tries < TRIES && fallSpeed.get(p) < -1 && hit > .9) sfx.play('thud', Math.min(1, hit / 4), .25);
    fallSpeed.set(p, v);
  }
  if (phase === 'down') return ['down', 1];
  const carry = (phase === 'up' || phase === 'back') && sim.prizes.some((p) => {
    const t = p.body.translation();
    return t.y > 1 && Math.hypot(t.x - pos.x, t.z - pos.z) < .45;
  });
  if (phase === 'up') return [carry ? 'carry' : 'up', 1];
  const speed = Math.hypot(pos.x - before.x, pos.z - before.z) / DT;
  return speed > .05 && !over ? ['move', (carry ? .85 : 1) * (.8 + .4 * Math.min(1, speed))] : [null];
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (!sim || starting) return; // 入れ替え中は進めない
  steer();

  // 何も動いていないときは、計算も描画も止める（電池の節約）
  const busy = dirty || view.moving || held.size > 0 || sim.phase !== 'aim' || sim.vel.x !== 0 || sim.vel.z !== 0
    || (!over && tries === 0) || sim.prizes.some((p) => !p.body.isSleeping());
  idle = busy ? 0 : idle + dt;
  if (idle > .5) {
    sfx.hum(null);
    acc = 0;
    frames = 0;
    spent = 0;
    return;
  }

  acc += dt;
  let steps = 0;
  let sound = null;
  while (acc >= DT && steps < MAX_STEPS) {
    const before = { x: sim.pos.x, z: sim.pos.z };
    const got = sim.step();
    if (!over) got.forEach(take);
    sound = listen(before);
    if (!over && tries === 0 && sim.phase === 'aim') endWait += DT;
    acc -= DT;
    steps++;
  }
  if (steps === MAX_STEPS) acc = 0;
  if (sound) sfx.hum(...sound);
  paintDrop();
  if (!over && endWait > .8) finish();
  if (!steps && !view.moving && !dirty) return;

  dirty = false;
  view.sync(sim, dt);
  view.render();

  frames++;
  spent += dt;
  if (frames >= 60) {
    if (spent / frames > .028) view.degrade();
    frames = 0;
    spent = 0;
  }
}

async function init() {
  try {
    await load();
    view = createView(canvas);
  } catch (e) {
    console.error(e);
    fail('読み込めませんでした');
    ready();
    return;
  }
  bind();
  await start();
  ready();
  requestAnimationFrame(frame);
}

function ready() {
  $('[data-loading]').hidden = true;
  stage.setAttribute('aria-busy', 'false');
}

init();
