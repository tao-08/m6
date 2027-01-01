/* =====================================================================
 *  assets/pinball/main.js — ミッドナイトパーク（pinball.php）の操作・表示板・記録
 *    ルールと物理は game.js、3D は view.js、音は sound.js。apiPost・gameEnd・Ranking は先に読み込む共通の JS
 * ===================================================================== */
import { Game, STEP, MISSIONS, BALLS, POWER_MAX } from './game.js';
import { createView } from './view.js';
import { ICONS } from './art.js';
import { createSound } from './sound.js';

const app = document.getElementById('pinball-app');
const $ = (s) => app.querySelector(s);
const stage = $('[data-stage]');
const canvas = $('canvas');
const overlay = $('[data-overlay]');
const startBtn = $('[data-act="start"]');
const startText = $('[data-start-text]');
const pauseBtn = $('[data-act="pause"]');
const muteBtn = $('[data-act="mute"]');
const retryBtn = $('[data-act="retry"]');
const overBox = $('[data-over]');
const errBox = $('[data-error]');
const pops = $('[data-pops]');
const hud = Object.fromEntries(['score', 'ball', 'line', 'sub', 'power', 'field', 'bonus', 'jackpot', 'save', 'stock'].map((k) => [k, $(`[data-${k}]`)]));
const rankBox = document.getElementById('pinball-ranking');
const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
const post = (body) => apiPost('api_pinball_score.php', body, '記録を保存できませんでした');
const sound = createSound();

let view = null;
let game = new Game();
let state = 'ready'; // ready | playing | paused | over
let token = null;
let charging = null; // 打ち出しを引いている指
let auto = 0;
let last = 0;
let acc = 0;
let shownScore = 0;
let message = null;  // 表示板の知らせ {a, b, until, level}

/* ---------- 表示板 ---------- */
// level の高い知らせを、低い知らせで消さない
function say(a, b = '', sec = 1.8, level = 1) {
  const now = performance.now();
  if (message && message.until > now && message.level > level) return;
  message = { a, b, until: now + sec * 1000, level };
}
function idleText() {
  const g = game;
  if (state === 'ready') return ['MIDNIGHT PARK', ''];
  if (g.waiting && g.balls.length === 1) return [`BALL ${g.ballNo}`, '長押しして離す'];
  if (g.ride) return [g.ride.list[g.ride.slot][0], g.ride.double ? 'フリッパーで決定 2倍' : 'フリッパーで決定'];
  if (g.parade > 0) return [`PARADE ${Math.ceil(g.parade)}`, '点灯中の道でジャックポット'];
  if (g.multi) return g.multi.super ? ['お化け屋敷', 'スーパージャックポット'] : ['MULTIBALL', '点灯中の道でジャックポット'];
  if (g.hurry > 0) return [fmt(Math.round(g.hurry / 100) * 100), 'チケット売り場で獲得'];
  if (g.mission) return [`${g.mission.name} ${g.mission.count}/${g.mission.goal}`, g.mission.todo];
  if (g.lucky) return ['LUCKY BONUS', 'ミラーハウスで抽選'];
  return [MISSIONS[g.pick].name, 'チケット売り場で復旧開始'];
}
// 台の外の灯り: ミッションの要素を左右に 6 個ずつ。復旧した順に点く
const restored = $('[data-restored]');
const lights = ICONS.map((icon, i) => {
  const el = document.createElement('span');
  el.textContent = icon;
  app.querySelectorAll('.pinball-lights')[i < ICONS.length / 2 ? 0 : 1].append(el);
  return el;
});
function paintLights(g) {
  const dark = g.blackout > 0; // 停電中はすべて消える
  lights.forEach((el, i) => {
    el.classList.toggle('is-lit', !dark && (g.fixed[i] || g.parade > 0));
    el.classList.toggle('is-running', !dark && g.mission?.key === MISSIONS[i].key);
  });
  const label = `復旧 ${g.fixed.filter(Boolean).length}/${ICONS.length}`;
  if (restored.getAttribute('aria-label') !== label) restored.setAttribute('aria-label', label);
}
const shown = {};
function put(key, value) {
  if (shown[key] === value) return;
  shown[key] = value;
  hud[key].textContent = value;
}
function paint() {
  const g = game;
  shownScore += (g.score - shownScore) * 0.22;
  if (g.score - shownScore < 40) shownScore = g.score;
  put('score', fmt(shownScore));
  put('ball', '●'.repeat(Math.max(0, BALLS - g.ballNo + 1 + g.extra)));
  const live = message && message.until > performance.now();
  const [a, b] = live ? [message.a, message.b] : idleText();
  put('line', a);
  put('sub', b);
  put('field', `×${g.fieldX}`);
  put('bonus', `×${g.bonusX}`);
  put('stock', fmt(g.bonus));
  put('jackpot', fmt(g.jackpot));
  const save = Math.ceil(g.saveLeft);
  put('save', `${save}s`);
  $('[data-save-box]').hidden = save <= 0;
  const power = Math.round((g.power / POWER_MAX) * 100);
  if (shown.power !== power) {
    shown.power = power;
    hud.power.style.setProperty('--power', `${power}%`);
    hud.power.classList.toggle('is-low', power < 35);
    hud.power.setAttribute('aria-valuenow', String(power));
  }
  hud.power.classList.toggle('is-on', g.mission !== null);
  paintLights(g);
}

/** 当たった場所に点を出す */
function pop(e) {
  if (e.n < 2000 && !e.label) return;
  if (pops.childElementCount > 7) pops.firstElementChild.remove();
  const [x, y] = view.project(e.x, e.y);
  const el = document.createElement('span');
  el.className = 'pinball-pop' + (e.n >= 50000 ? ' is-big' : '');
  el.style.left = `${Math.min(84, Math.max(16, x * 100))}%`;
  el.style.top = `${y * 100}%`;
  if (e.label) {
    const small = document.createElement('small');
    small.textContent = e.label;
    el.append(small);
  }
  el.append(fmt(e.n));
  el.addEventListener('animationend', () => el.remove());
  pops.append(el);
}

function handle(e) {
  sound.play(e);
  view.react(e);
  switch (e.type) {
    case 'score': pop(e); break;
    case 'mission': say(e.name, `${e.todo} ${e.goal}`, 2, 3); break;
    case 'step': if (e.count < e.goal && e.goal < 10) say(`あと ${e.goal - e.count}`, '', 0.9, 1); break;
    case 'complete': say(`${e.name} 復旧`, `${fmt(e.n)}  ${e.rank}`, 2.8, 4); break;
    case 'fail': say('停電', `${e.name} 失敗`, 2.4, 4); break;
    case 'gain': say(e.name, e.double ? '2倍' : '', 1.4, 2); break;
    case 'ride': message = null; break;
    case 'prize': say(e.name, e.double ? '獲得 2倍' : '獲得', 2, 4); break;
    case 'charge': say('電力 +50', '', 1.2, 2); break;
    case 'relaunchLit': say('RETRY 点灯', '', 1.2, 2); break;
    case 'relaunch': say('RETRY', '', 1.2, 3); break;
    case 'field': say(`得点 ×${e.x}`, '', 1.5, 2); break;
    case 'lanes': say('バンパー強化', `ボーナス ×${e.x}`, 1.6, 2); break;
    case 'mystery': say(e.name, `お化け ${e.haunt}/3`, 2, 2); break;
    case 'hurry': say('HURRY UP', 'チケット売り場で獲得', 1.6, 2); break;
    case 'lucky': say('LUCKY BONUS', 'ミラーハウスで抽選', 1.8, 3); break;
    case 'lottery': say(e.name, '当たり', 2.2, 4); break;
    case 'frenzy': say('花火タイム', 'ターゲットとバンパーの得点 ×3', 2, 3); break;
    case 'wish': say('スターボーナス', fmt(e.n), 1.8, 3); break;
    case 'hurryGet': case 'skill': say(e.type === 'skill' ? 'SKILL SHOT' : 'HURRY UP', fmt(e.n), 1.8, 3); break;
    case 'jackpot': say('JACKPOT', fmt(e.n), 1.6, 4); break;
    case 'superLit': say('お化け屋敷', 'スーパージャックポット', 1.6, 4); break;
    case 'super': say('SUPER JACKPOT', fmt(e.n), 2.4, 5); break;
    case 'multi': say('MULTIBALL', 'お化けの大脱走', 2.2, 5); break;
    case 'parade': say(e.all ? '全アトラクション復旧' : 'パレード', '点灯中の道でジャックポット', 3, 6); break;
    case 'extra': say('EXTRA BALL', '', 1.8, 5); break;
    case 'again': say('EXTRA BALL', '', 1.6, 6); break;
    case 'kickback': say('KICKBACK', '', 1, 2); break;
    case 'save': say('BALL SAVE', '', 1.2, 3); break;
    case 'drain': say(`BONUS ${fmt(e.total)}`, `${fmt(e.bonus)} ×${e.x}`, 2.2, 5); break;
    case 'over': finish(); break;
    default:
  }
}

/* ---------- 時間を進める ---------- */
const pull = () => (charging ? Math.min(1, (performance.now() - charging.at) / 900) : 0);
let slow = 0;
let frames = 0;
/** 描くのが追いつかない端末では、解像度を下げる */
function watchSpeed(dt) {
  if (state !== 'playing' || dt > 0.2) return;
  frames++;
  slow += dt;
  if (frames < 90) return;
  if (slow / frames > 1 / 42 && view.ratio > 1) {
    view.setRatio(Math.max(1, view.ratio - 0.35));
    resize();
  }
  frames = slow = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000 || 0;
  last = now;
  if (state === 'paused' || document.hidden) return;
  watchSpeed(raw);
  const dt = Math.min(0.05, raw);
  if (state === 'playing') {
    acc += dt;
    while (acc >= STEP) { game.step(); acc -= STEP; }
    // 遊んでいる球がほかにあるときは、戻ってきた球を自動で打ち出す
    if (game.waiting && game.balls.length + game.pending.length > 1 && !charging) {
      if ((auto += dt) > 0.6) { game.launch(0.3 + Math.random() * 0.7); auto = 0; }
    }
    const list = game.events;
    game.events = [];
    list.forEach(handle);
    sound.music(game.multi ? 'multi' : game.mission ? 'mission' : 'calm');
  }
  view.draw(game, dt, pull());
  paint();
}

/* ---------- 大きさ ---------- */
function resize() {
  const nav = document.querySelector('.nav');
  const navH = nav && getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0;
  const top = stage.getBoundingClientRect().top + window.scrollY;
  const h = Math.max(340, window.innerHeight - top - navH - 8);
  const w = app.clientWidth;
  stage.style.width = `${w}px`;
  stage.style.height = `${h}px`;
  view.resize(w, h, view.ratio, Math.min(w - 24, h * 0.78)); // 台の大きさは幅 inner で決め、残りは余白
}

/* ---------- 始める・終わる ---------- */
async function start() {
  sound.unlock();
  if (state === 'paused') {
    state = 'playing';
  } else {
    startBtn.disabled = true;
    try {
      token = (await post({ action: 'start' })).token;
    } catch (e) {
      token = null; // つながらなくても遊べる。記録は残らない
    }
    startBtn.disabled = false;
    gameEnd.clear();
    game = new Game();
    state = 'playing';
    shownScore = acc = 0;
    message = null;
  }
  overBox.hidden = true;
  overlay.hidden = true;
  pauseBtn.disabled = false;
}

function letGo() {
  charging = null;
  fingers.clear();
  game.flip(0, false);
  game.flip(1, false);
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  letGo();
  sound.suspend();
  startText.textContent = '再開';
  overlay.hidden = false;
  pauseBtn.disabled = true;
}

async function finish() {
  state = 'over';
  letGo();
  pauseBtn.disabled = true;
  await gameEnd.finish('GAME OVER');
  $('[data-final]').textContent = fmt(game.score);
  $('[data-rank]').textContent = game.rank;
  $('[data-result]').textContent = '';
  startText.textContent = 'もう一度';
  overBox.hidden = false;
  overlay.hidden = false;
  submit();
}

async function submit() {
  retryBtn.hidden = true;
  errBox.hidden = true;
  if (!token || game.score <= 0) return;
  try {
    const r = await post({ action: 'finish', token, score: game.score });
    token = null;
    Ranking.render(rankBox, r);
    $('[data-result]').textContent = Ranking.bestText(r) || Ranking.rankText(r);
    gameEnd.score(r, game.score);
  } catch (e) {
    errBox.textContent = e.message;
    errBox.hidden = false;
    retryBtn.hidden = false;
  }
}

/* ---------- 操作 ---------- */
const fingers = new Map(); // 指・キー → 左右
function press(side, id) {
  if (state !== 'playing') return;
  if (game.waiting && game.balls.length + game.pending.length === 1) {
    if (!charging) charging = { id, at: performance.now() };
    return;
  }
  fingers.set(id, side);
  game.flip(side, true);
}
function release(id) {
  if (charging && charging.id === id) {
    if (state === 'playing') game.launch(pull());
    charging = null;
    return;
  }
  const side = fingers.get(id);
  if (side === undefined) return;
  fingers.delete(id);
  if (![...fingers.values()].includes(side)) game.flip(side, false);
}
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  e.preventDefault();
  sound.unlock();
  const box = stage.getBoundingClientRect();
  press(e.clientX < box.left + box.width / 2 ? 0 : 1, e.pointerId);
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => release(e.pointerId));
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false }); // iOS の虫めがねを出さない

const KEYS = { KeyZ: 0, ArrowLeft: 0, ShiftLeft: 0, Slash: 1, ArrowRight: 1, ShiftRight: 1 };
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select') || state !== 'playing') return;
  if (e.code === 'Escape') { pause(); return; }
  const plunge = e.code === 'Space' || e.code === 'ArrowDown';
  if (!plunge && !(e.code in KEYS)) return;
  e.preventDefault();
  if (e.repeat) return;
  sound.unlock();
  if (plunge) {
    if (game.waiting && !charging) charging = { id: e.code, at: performance.now() };
  } else {
    fingers.set(e.code, KEYS[e.code]);
    game.flip(KEYS[e.code], true);
  }
});
window.addEventListener('keyup', (e) => release(e.code));

function paintMute() {
  muteBtn.querySelector('.icon').textContent = sound.muted ? 'volume_off' : 'volume_up';
  muteBtn.setAttribute('aria-pressed', String(sound.muted));
}
startBtn.addEventListener('click', start);
pauseBtn.addEventListener('click', pause);
retryBtn.addEventListener('click', submit);
muteBtn.addEventListener('click', () => { sound.toggle(); paintMute(); });

/* ---------- ルール ---------- */
const rules = document.getElementById('pinball-rules');
const RULES_SEEN = 'pinball-rules-seen';
for (const m of MISSIONS) {
  const row = document.createElement('div');
  const name = document.createElement('dt');
  const todo = document.createElement('dd');
  name.textContent = m.name;
  todo.textContent = `${m.todo} ×${m.goal}`;
  row.append(name, todo);
  rules.querySelector('[data-missions]').append(row);
}
// 開くのは app_tutorial.js（data-tutorial-open）。開く前に一時停止する
const rulesBtn = $('[data-act="rules"]');
rulesBtn.addEventListener('click', pause);
// 初めての人には一度だけ自動で開く。保存できない端末では毎回開く
rules.addEventListener('close', () => { try { localStorage.setItem(RULES_SEEN, '1'); } catch (e) { /* 保存できない */ } });
let seen = false;
try { seen = localStorage.getItem(RULES_SEEN) !== null; } catch (e) { /* 読めない */ }
if (!seen) {
  // load まで待つ（app.js がボタンに開く動きを付けたあと）。初回チュートリアルが開くページでは、閉じてから
  window.addEventListener('load', () => {
    const tutorial = document.querySelector('[data-tutorial-dialog][data-tutorial-auto]');
    if (tutorial) tutorial.addEventListener('close', () => rulesBtn.click(), { once: true });
    else rulesBtn.click();
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', pause);

paintMute();
try {
  view = createView(canvas);
  view.setRatio(Math.min(2, window.devicePixelRatio || 1));
  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
} catch (e) { // WebGL が使えない端末
  startBtn.hidden = true;
  $('[data-nogl]').hidden = false;
}
