/* =====================================================================
 *  assets/crane/main.js — クレーンゲーム（crane.php）の画面の動き
 *    物理は sim.js、描画は view.js。ここは操作・1ゲームの流れ・記録（api_crane.php）だけ
 *    apiPost・gameEnd・Ranking は先に読み込む共通の JS
 * ===================================================================== */
import { load, createSim, DT } from './sim.js';
import { createView } from './view.js';
import { PRIZES } from './prizes.js';

const app = document.getElementById('crane-app');
const $ = (sel) => app.querySelector(sel);
const stage = $('[data-stage]');
const canvas = $('[data-view]');
const controls = $('[data-controls]');
const dropBtn = $('[data-act="drop"]');
const cameraBtn = $('[data-act="camera"]');
const againBtn = $('[data-act="again"]');
const retryBtn = $('[data-act="retry"]');
const errBox = $('[data-error]');
const resultBox = $('[data-result]');
const triesBox = $('.crane-tries');
const scoreBox = $('[data-score-now]');
const tray = $('[data-tray]');
const rankBox = document.getElementById('crane-ranking');
const TRIES = Number(app.dataset.tries);
const POINTS = JSON.parse(app.dataset.scores);
const MAX_STEPS = 4;

const post = (body) => apiPost('api_crane.php', body, '送信できませんでした');

let view = null;
let sim = null;
let game = '';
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

/* ---------- 1ゲーム ---------- */
async function start() {
  if (starting) return;
  starting = true;
  againBtn.disabled = true;
  clearError();
  gameEnd.clear();
  try {
    const res = await post({ action: 'start' });
    const next = createSim(crypto.getRandomValues(new Uint32Array(1))[0]);
    view.attach(next);
    sim?.free();
    sim = next;
    game = res.game;
    tries = TRIES;
    score = 0;
    won = [];
    tryWon = [];
    over = false;
    endWait = 0;
    tray.replaceChildren();
    scoreBox.textContent = '0';
    resultBox.hidden = true;
    controls.hidden = false;
    paintTries();
    dirty = true;
  } catch (e) {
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
  score += POINTS[id];
  scoreBox.textContent = Ranking.fmt(score);
  const li = document.createElement('li');
  const img = document.createElement('img');
  img.src = view.thumb(id);
  img.alt = PRIZES[id].name;
  li.append(img);
  tray.append(li);
  const points = tryWon.reduce((sum, i) => sum + POINTS[i], 0);
  cutin = gameEnd.cutin('win', tryWon.map((i) => PRIZES[i].name).join('・'), `${points}点`);
}

async function finish() {
  over = true;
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
}

/* ---------- 操作 ---------- */
const held = new Map(); // ポインタ番号やキー → 向き

/** 画面の上下左右を、いまのカメラから見た箱の向きにする */
function steer() {
  const on = new Set(held.values());
  const h = on.has('right') - on.has('left');
  const v = on.has('down') - on.has('up');
  sim.input.x = view.side ? v : h;
  sim.input.z = view.side ? -h : v;
}

function paintDirs() {
  const on = new Set(held.values());
  app.querySelectorAll('[data-dir]').forEach((b) => b.classList.toggle('is-on', on.has(b.dataset.dir)));
}

function hold(key, dir) {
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
  paintTries();
  paintDrop();
  dirty = true;
}

function toggleCamera() {
  view.side = !view.side;
  cameraBtn.setAttribute('aria-pressed', String(view.side));
  dirty = true;
}

function bind() {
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
  controls.addEventListener('mousedown', (e) => e.preventDefault()); // 押したボタンに焦点を残さない（Space が下ろすのまま）
  againBtn.addEventListener('click', start);
  retryBtn.addEventListener('click', () => retry?.());

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  };
  document.addEventListener('keydown', (e) => {
    if (over || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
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

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (!sim) return;
  steer();

  // 何も動いていないときは、計算も描画も止める（電池の節約）
  const busy = dirty || view.moving || held.size > 0 || sim.phase !== 'aim' || sim.vel.x !== 0 || sim.vel.z !== 0
    || (!over && tries === 0) || sim.prizes.some((p) => !p.body.isSleeping());
  idle = busy ? 0 : idle + dt;
  if (idle > .5) {
    acc = 0;
    frames = 0;
    spent = 0;
    return;
  }

  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < MAX_STEPS) {
    const got = sim.step();
    if (!over) got.forEach(take);
    if (!over && tries === 0 && sim.phase === 'aim') endWait += DT;
    acc -= DT;
    steps++;
  }
  if (steps === MAX_STEPS) acc = 0;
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
