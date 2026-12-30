import * as S from './sim.js';
import { botInput, createMemory } from './bot.js';
import { INK, GOLD, ELECTRICS, GRETSCH, circle, box, drawGuitar, drawDrum } from './guitars.js';
import { drawShelves } from './shelves.js';
import * as sound from './sound.js';
import { Session } from './session.js';
import { Net, post } from './net.js';
import { fly } from '../toon/points.js';

const COLORS = ['#d5493a', '#2f6fb5', '#4c8a3f', '#d99a1c'];
const MARKS = ['●', '▲', '■', '◆'];
const ROOM = Number(document.body.dataset.room); // 0 なら1人で遊ぶ
const WATCH = document.body.dataset.watch === '1'; // 観戦。me は追いかけて映す席
let names = ['あなた', 'CPU 1', 'CPU 2', 'CPU 3'];
let me = 0; // 自分の席
let session = null, net = null; // 対戦のときだけ
const $ = (id) => document.getElementById(id);
// 外周の壁はほとんど映さず、店内を大きく見せる
const CROP = 0.7, VIEW_W = S.W - CROP * 2, VIEW_H = S.H - CROP * 2;
const ITEM_SCALE = 1.6;
const ZOOM = 1.35; // 縦長の画面では拡大し、はみ出す左右は自分を追って動かす
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = $('view'), ctx = canvas.getContext('2d');
const floorLayer = document.createElement('canvas');

let game = S.createGame({ seed: 1 });
let memories = [];
let mode = 'menu'; // menu | count | play | pause | result | room（対戦中）
let resumeTo = 'play';
let countdown = 0, acc = 0, last = 0, unit = 20, shake = 0, clock = 0;
let effects = [];

// ---------- 描画の部品（単位はマス） ----------
// 小さすぎる文字サイズはブラウザで崩れるので、拡大して描く
function text(c, str, x, y, size, fill, stroke) {
  c.save();
  c.translate(x, y); c.scale(size / 32, size / 32);
  c.font = '800 32px Inter, "Noto Sans JP", system-ui, sans-serif'; // サイトの書体
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 6; c.lineJoin = 'round'; c.strokeText(str, 0, 0); }
  c.fillStyle = fill; c.fillText(str, 0, 0);
  c.restore();
}
// 印は文字だと書体ごとに上下へずれるので、図形で描く
function drawMark(c, i, x, y, size, stroke) {
  const r = size * 0.4;
  c.save();
  c.translate(x, y);
  c.beginPath();
  if (i === 0) c.arc(0, 0, r, 0, Math.PI * 2);
  else if (i === 1) { c.moveTo(0, -r * 0.95); c.lineTo(r * 1.1, r * 0.95); c.lineTo(-r * 1.1, r * 0.95); c.closePath(); }
  else if (i === 2) c.rect(-r * 0.9, -r * 0.9, r * 1.8, r * 1.8);
  else { c.moveTo(0, -r * 1.2); c.lineTo(r * 1.2, 0); c.lineTo(0, r * 1.2); c.lineTo(-r * 1.2, 0); c.closePath(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = size * 0.19; c.lineJoin = 'round'; c.stroke(); }
  c.fillStyle = COLORS[i]; c.fill();
  c.restore();
}
function ticket(c, x, y, color) {
  box(c, x - 0.19, y - 0.19, 0.38, 0.38, '#fff');
  drawMark(c, color, x, y, 0.34);
}

function drawSparkles(c) {
  for (const [x, y, size, phase] of [[-0.5, -0.25, 0.17, 0], [0.12, -0.55, 0.13, 1.7], [0.58, 0.02, 0.18, 3.1], [0.2, 0.52, 0.14, 4.4], [-0.55, 0.36, 0.13, 5.4], [-0.12, -0.3, 0.11, 2.4]]) {
    const r = size * (calm ? 0.8 : Math.max(0, Math.sin(clock * 3.5 + phase)));
    if (r < 0.01) continue;
    c.beginPath();
    for (let n = 0; n < 8; n++) {
      const a = n * Math.PI / 4, d = n % 2 ? r * 0.28 : r;
      c.lineTo(x + Math.sin(a) * d, y - Math.cos(a) * d);
    }
    c.closePath();
    c.lineJoin = 'round'; c.strokeStyle = '#e0a800'; c.lineWidth = 0.04; c.stroke();
    c.fillStyle = '#fffbe0'; c.fill();
  }
}
function drawItem(c, item, x, y, scale = 1) {
  c.save();
  c.translate(x, y); c.scale(scale, scale);
  if (item.kind === 'guitar') drawGuitar(c, item.id % ELECTRICS);
  else if (item.kind === 'drum') drawDrum(c);
  else { drawGuitar(c, GRETSCH); drawSparkles(c); }
  if (item.color >= 0) ticket(c, 0.27, item.kind === 'guitar' ? 0.36 : 0.27, item.color);
  c.restore();
}
function drawBadge(c, x, y) {
  box(c, x - 0.32, y - 0.2, 0.64, 0.4, GOLD);
  box(c, x - 0.32, y - 0.09, 0.64, 0.04, '#8a6a0a', 0);
  text(c, '★', x, y + 0.05, 0.34, '#fff', '#8a6a0a');
}

function drawSlime(p, x, y) {
  const wob = p.moving && !calm ? Math.sin(clock * 16 + p.index) * 0.07 : 0;
  const stunned = game.tick < p.stunUntil;
  ctx.save();
  ctx.translate(x, y);
  if (p.index === me) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.1;
    ctx.beginPath(); ctx.ellipse(0, 0.3, 0.56, 0.28, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (game.tick < p.invulnUntil) ctx.globalAlpha = calm || Math.floor(clock * 10) % 2 ? 0.4 : 0.9;
  // 足元を固定して伸び縮み
  ctx.translate(0, 0.38);
  ctx.scale(1 + wob + (p.dashing ? 0.15 : 0), 1 - wob - (stunned ? 0.25 : 0));
  ctx.translate(0, -0.38);
  ctx.fillStyle = COLORS[p.index];
  ctx.beginPath();
  ctx.moveTo(-0.45, 0.2);
  ctx.bezierCurveTo(-0.45, -0.66, 0.45, -0.66, 0.45, 0.2);
  ctx.bezierCurveTo(0.45, 0.46, -0.45, 0.46, -0.45, 0.2);
  ctx.fill();
  box(ctx, -0.26, 0.04, 0.52, 0.34, '#fbf7ee', 0.12);
  drawMark(ctx, p.index, 0, 0.21, 0.24);
  for (const side of [-0.15, 0.15]) {
    const ex = side + p.fx * 0.13, ey = -0.17 + p.fy * 0.08;
    if (stunned) text(ctx, '×', ex, ey, 0.26, INK);
    else {
      circle(ctx, ex, ey, 0.11, '#fff');
      circle(ctx, ex + p.fx * 0.045, ey + p.fy * 0.045, 0.06, INK);
    }
  }
  if (p.manager) {
    drawBadge(ctx, -0.42, 0.06);
    text(ctx, '♛', 0, -0.62, 0.55, GOLD, INK);
  }
  ctx.restore();
}

function drawGuestBody(c, hop) {
  c.fillStyle = '#8b7f9c';
  c.beginPath();
  c.moveTo(-0.5, 0.3);
  c.bezierCurveTo(-0.5, -0.75 - hop, 0.5, -0.75 - hop, 0.5, 0.3);
  c.bezierCurveTo(0.5, 0.55, -0.5, 0.55, -0.5, 0.3);
  c.fill();
  for (const x of [-0.16, 0.16]) { circle(c, x, -0.12 - hop, 0.12, '#fff'); circle(c, x, -0.12 - hop, 0.06, INK); }
}
function drawGuest(cam, wide) {
  const { kind, side, until } = game.order;
  if (!kind) return;
  const { orderLead: lead, orderWait: wait } = S.RULES, opens = S.orderOpensIn(game);
  // 受け取り始めるまでは、壁ぎわから入ってくる途中として薄く描く
  const at = { x: S.GUESTS[side].x + (side ? 1 : -1) * opens / lead * 0.6, y: S.GUESTS[side].y }, hop = calm ? 0 : Math.abs(Math.sin(clock * 5)) * 0.12;
  ctx.save();
  ctx.globalAlpha = opens ? 0.55 : 1;
  ctx.translate(at.x, at.y); drawGuestBody(ctx, hop);
  ctx.restore();
  // 拡大した画面ではお客さんが外に出るので、吹き出しは見える範囲に残す
  const x = Math.max(cam + CROP + 1, Math.min(cam + CROP + wide - 1, at.x + (side ? -0.3 : 0.3))), y = at.y - 1.75;
  const left = opens ? 1 - opens / lead : Math.max(0, (until - game.tick) * S.DT / (wait - lead));
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(x - 0.25, y + 0.7); ctx.lineTo(x + 0.25, y + 0.7); ctx.lineTo(x + Math.max(-0.7, Math.min(0.7, at.x - x)), y + 1.05); ctx.fill();
  box(ctx, x - 0.9, y - 0.8, 1.8, 1.55, '#fff', 0.25);
  drawItem(ctx, { id: 0, kind, color: -1 }, x, y - 0.17, kind === 'drum' ? 1.2 : 0.95);
  box(ctx, x - 0.7, y + 0.5, 1.4, 0.14, '#d9d0c4', 0.07);
  if (left > 0.02) box(ctx, x - 0.7, y + 0.5, 1.4 * left, 0.14, opens ? '#a99f95' : left < 0.3 ? '#d5493a' : '#4c8a3f', 0.07);
}

function drawFloor() {
  const c = floorLayer.getContext('2d');
  const k = canvas.height / VIEW_H;
  floorLayer.width = Math.ceil(k * VIEW_W); floorLayer.height = canvas.height;
  c.setTransform(k, 0, 0, k, -CROP * k, -CROP * k);
  for (let y = 0; y < S.H; y++) {
    c.fillStyle = y % 2 ? '#c99a66' : '#c29360';
    c.fillRect(0, y, S.W, 1);
    c.fillStyle = '#a9794a';
    c.fillRect(0, y, S.W, 0.03);
    for (let x = (y * 7) % 4 + 1; x < S.W; x += 4) c.fillRect(x, y, 0.03, 1);
  }
  // ベルトコンベア
  box(c, S.SOURCE.x - 0.55, 1, 1.1, S.BELT_END_Y - 0.6, '#6d6259');
  for (let y = 1.3; y < S.BELT_END_Y; y += 0.6) box(c, S.SOURCE.x - 0.45, y, 0.9, 0.12, '#837870');
  box(c, S.SOURCE.x - 0.8, 0.1, 1.6, 0.95, '#3b342f');
  S.COUNTERS.forEach((r, i) => {
    c.globalAlpha = 0.4;
    box(c, r.x, r.y, r.w, r.h, COLORS[i], 0.2);
    c.globalAlpha = 1;
    c.strokeStyle = COLORS[i]; c.lineWidth = 0.12;
    c.strokeRect(r.x + 0.06, r.y + 0.06, r.w - 0.12, r.h - 0.12);
    drawMark(c, i, r.x + r.w / 2, r.y + r.h / 2, 1.3, '#fbf7ee');
  });
  for (const w of S.WALLS) box(c, w.x, w.y, w.w, w.h, '#5a3f2b', 0.05);
  drawShelves(c, S.SHELVES);
}

// 描く位置。対戦では、通信で直した分をなめらかに寄せる
function shown(p) {
  const o = session?.off[p.index];
  return o ? { x: p.x + o.x, y: p.y + o.y } : p;
}

function render() {
  const k = canvas.height / VIEW_H, wide = canvas.width / k;
  const cam = Math.max(0, Math.min(VIEW_W - wide, shown(game.players[me]).x - CROP - wide / 2));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(floorLayer, -cam * k, 0);
  const jolt = calm ? 0 : shake * 0.25;
  ctx.setTransform(k, 0, 0, k, (Math.sin(clock * 90) * jolt - CROP - cam) * k, (Math.cos(clock * 70) * jolt - CROP) * k);
  for (const item of game.items) if (item.state !== 'held') {
    if (item.state === 'air') circle(ctx, item.x, item.y + 0.3, 0.2, '#0004');
    ctx.globalAlpha = item.state === 'belt' ? 0.55 : 1; // まだ拾えない
    drawItem(ctx, item, item.x, item.y - (item.state === 'air' ? 0.2 : 0), ITEM_SCALE);
    ctx.globalAlpha = 1;
  }
  if (game.badge.state === 'floor') drawBadge(ctx, game.badge.x, game.badge.y);
  for (const p of [...game.players].sort((a, b) => a.y - b.y)) {
    const at = shown(p);
    drawSlime(p, at.x, at.y);
    if (p.item) {
      // 上の端では頭上に置けないので、店の内側の横へずらす
      const up = (p.manager ? 1.4 : 1) + (p.item.kind === 'drum' ? 0 : 0.25), lift = Math.min(up, at.y - CROP - 0.6);
      drawItem(ctx, p.item, at.x + (up - lift) * (at.x < S.W / 2 ? 1 : -1), at.y - lift, ITEM_SCALE * 0.85);
    }
  }
  drawGuest(cam, wide);
  for (const e of effects) {
    ctx.globalAlpha = Math.min(1, e.life * 3);
    if (e.text) text(ctx, e.text, e.x, e.y - (1 - e.life) * (calm ? 0 : 1), e.size, e.color, '#fff');
    else for (let n = 0; n < 5; n++) {
      const a = n * 1.26, d = calm ? 0.6 : 0.3 + (0.5 - e.life) * 2;
      text(ctx, '★', e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, 0.4, GOLD, INK);
    }
    ctx.globalAlpha = 1;
  }
}

function resize() {
  const area = $('play');
  unit = Math.max(1, Math.min(area.clientWidth / VIEW_W * ZOOM, area.clientHeight / VIEW_H));
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.min(area.clientWidth, unit * VIEW_W);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${unit * VIEW_H}px`;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(unit * VIEW_H * ratio);
  drawFloor();
}
new ResizeObserver(resize).observe($('play'));

// ---------- HUD ----------
const chips = names.map((_, i) => {
  const li = document.createElement('li');
  li.style.borderColor = COLORS[i];
  const label = document.createElement('span'), name = document.createElement('i'), rank = document.createElement('span'), money = document.createElement('b');
  label.append(name, rank);
  li.append(label, money);
  $('scores').append(li);
  if (WATCH) li.addEventListener('click', () => { me = i; held = null; }); // 押した人を追いかける
  return { name, rank, money };
});
let held = null;

function updateHud() {
  const sec = Math.ceil(game.time);
  $('time').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const rank = S.ranks(game);
  game.players.forEach((p, i) => {
    chips[i].name.textContent = MARKS[i] + (ROOM || i === me ? names[i] : 'CPU');
    chips[i].rank.textContent = `${rank[i]}位`;
    chips[i].money.textContent = `${p.money}円`;
    if (WATCH) chips[i].name.parentElement.parentElement.classList.toggle('follow', i === me);
  });
  const holding = !!game.players[me].item;
  if (holding === held) return;
  held = holding;
  $('iThrow').toggleAttribute('hidden', !holding);
  $('iTackle').toggleAttribute('hidden', holding);
  $('action').setAttribute('aria-label', holding ? '投げる' : '体当たり');
}

function onEvent(e) {
  if (e.type === 'deliver') {
    sound.play(e.amount >= S.RULES.price.special ? 'bonus' : 'coin', e.player === me ? 1 : 0.25);
    effects.push({ life: 1, x: e.x, y: e.y, text: `+${e.amount}`, size: 0.9, color: COLORS[e.player] });
  } else if (e.type === 'hit') {
    sound.play(e.victim === me ? 'hurt' : 'hit', e.victim === me || e.by === me ? 1 : 0.25);
    effects.push({ life: 0.5, x: e.x, y: e.y });
    if (e.victim === me || e.by === me) shake = 0.5;
  } else if (e.type === 'order') {
    sound.play('notice');
  } else if (e.type === 'badge' || e.type === 'special') {
    sound.play('notice');
    effects.push({ life: 1.5, x: S.CENTER.x, y: S.CENTER.y - 1.2, text: e.type === 'badge' ? '店長の証' : '特注品', size: 1, color: '#8a6a0a' });
  }
}

// 自分の動きと秒読みの音、BGM。前のコマとの違いから鳴らす（対戦では自分の動きの出来事が届かないため）
let heard = {}, beat = '';
function updateSound() {
  const p = game.players[me], count = $('big').textContent, sec = Math.ceil(game.time);
  const live = !game.over && (mode === 'play' || (mode === 'room' && !!session?.game && !count));
  if (live) {
    if (p.manager && !heard.manager) sound.play('crown');
    else if (p.item && heard.item === undefined) sound.play('pick');
    if (!p.item && heard.item !== undefined && game.items.some((o) => o.id === heard.item && o.state === 'air')) sound.play('toss');
    if (p.dashing && !heard.dashing) sound.play('dash');
  }
  heard = { item: p.item?.id, manager: p.manager, dashing: p.dashing };

  const now = /^\d$/.test(count) ? `count${count}` : !live ? '' : sec <= 10 ? `tick${sec}` : 'go';
  if (now !== beat) {
    if (now.startsWith('count')) sound.play('count');
    else if (now.startsWith('tick')) sound.play('tick');
    else if (now && beat.startsWith('count')) { sound.play('go'); sound.rewind(); }
    beat = now;
  }
  sound.music(!live ? 0 : sec <= S.RULES.specialBefore ? 1.25 : 1);
}

// ---------- 入力 ----------
const keys = new Set();
const KEYMAP = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
let pressed = false;
let stick = null; // { id, x, y, dx, dy }
let buttonId = null;

function releaseInput() {
  keys.clear();
  pressed = false;
  stick = null;
  buttonId = null;
  $('stick').hidden = true;
  $('action').classList.remove('held');
}
addEventListener('keydown', (e) => {
  if (mode !== 'play' && mode !== 'count' && mode !== 'room') return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) pressed = true;
  } else if (KEYMAP[e.code]) {
    e.preventDefault();
    keys.add(e.code);
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', releaseInput);
addEventListener('contextmenu', (e) => e.preventDefault());

$('action').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  buttonId = e.pointerId;
  pressed = true;
  $('action').classList.add('held');
});
$('play').addEventListener('pointerdown', (e) => {
  if (WATCH || stick || e.pointerId === buttonId) return;
  e.preventDefault();
  stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  moveStick(e);
  $('stick').style.left = `${e.clientX}px`;
  $('stick').style.top = `${e.clientY}px`;
  $('stick').hidden = false;
});
function moveStick(e) {
  if (!stick || e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.x) / 40, dy = (e.clientY - stick.y) / 40;
  const d = Math.hypot(dx, dy);
  if (d > 1) { dx /= d; dy /= d; }
  stick.dx = d < 0.2 ? 0 : dx;
  stick.dy = d < 0.2 ? 0 : dy;
  $('stick').firstElementChild.style.transform = `translate(${dx * 33}px, ${dy * 33}px)`;
}
function endPointer(e) {
  if (stick?.id === e.pointerId) { stick = null; $('stick').hidden = true; }
  if (buttonId === e.pointerId) { buttonId = null; $('action').classList.remove('held'); }
}
addEventListener('pointermove', moveStick);
addEventListener('pointerup', endPointer);
addEventListener('pointercancel', endPointer);

function myInput() {
  let x = stick?.dx || 0, y = stick?.dy || 0;
  for (const code of keys) { x += KEYMAP[code][0]; y += KEYMAP[code][1]; }
  const d = Math.hypot(x, y);
  if (d > 1) { x /= d; y /= d; }
  const action = pressed;
  pressed = false;
  return { x, y, action };
}

// ---------- 進行 ----------
function setMode(next) {
  mode = next;
  $('start').hidden = next !== 'menu';
  $('pause').hidden = next !== 'pause';
  $('result').hidden = next !== 'result';
  $('big').textContent = '';
  if ($('menu')) $('menu').hidden = !['count', 'play', 'room'].includes(next);
}
function begin() {
  const seed = Date.now() | 0;
  game = S.createGame({ seed });
  const styles = ['delivery', 'tackle', 'badge'], level = document.querySelector('#level input:checked').value;
  memories = [null, ...styles.map((_, i) => createMemory(seed + i + 1, styles[(i + (seed >>> 0)) % 3], level))];
  effects = []; shake = 0; countdown = 3; acc = 0;
  cpuLevel = level;
  document.querySelector('.cpu-fb')?.remove();
  releaseInput();
  document.activeElement?.blur();
  setMode('count');
}
function finish() {
  const rank = S.ranks(game);
  if (mode !== 'result') sound.play(rank[me] === 1 ? 'win' : 'lose');
  $('ranking').replaceChildren(...[...game.players].sort((a, b) => b.money - a.money).map((p) => {
    const li = document.createElement('li');
    li.style.borderColor = COLORS[p.index];
    const name = document.createElement('span'), money = document.createElement('span');
    name.textContent = `${rank[p.index]}位 ${MARKS[p.index]} ${names[p.index]}`;
    money.textContent = `${p.money}円`;
    li.append(name, money);
    return li;
  }));
  releaseInput();
  setMode('result');
  askCpu(WATCH ? '' : cpuLevel, rank);
}
// CPU がいた試合だけ、強さの感想を聞く
function askCpu(level, rank) {
  if (!level || document.querySelector('.cpu-fb')) return; // 記録は1試合に1回
  const result = rank[me] === 1 ? 'win' : rank[me] === 4 ? 'lose' : 'draw';
  $('again').before(window.cpuMatch('gakkiya', level, result, `${rank[me]}位 ${game.players[me].money}円`));
}
// ---------- 対戦 ----------
const LATE = 20000; // 開始からこれより後は、新しく試合を始めない
let sent = false, ended = false;
let cpuLevel = ''; // この試合の CPU の強さ。CPU がいなければ空

function stopRoom(message) {
  net?.stop();
  releaseInput();
  setMode('stopped');
  $('stopped').hidden = false;
  $('stoppedText').textContent = message;
}
function onSync(res) {
  if (res.phase === 'wait') { net.stop(); location.replace(`gakkiya?room=${ROOM}`); return; }
  if (res.phase === 'end') { endRoom(res); return; }
  if (!session) {
    me = res.me;
    names = res.names.map((name, i) => (i === me ? 'あなた' : name ?? 'CPU'));
    session = new Session({ me, seed: res.seed, level: res.level, humans: res.names.map((n) => n !== null) });
    cpuLevel = res.names.includes(null) ? res.level : '';
  }
  session.away = res.away;
  session.setHost(res.host, res.epoch);
  // 途中で開き直した人は試合の状況を持っていないので、ほかの人に任せる
  if (session.isHost && !session.game) {
    if (res.age < LATE) session.begin();
    else net.decline = true;
  } else net.decline = false;
}
async function sendResult() {
  if (sent || ended) return;
  sent = true;
  try {
    onSync(await post({ action: 'result', room: ROOM, money: game.players.map((p) => p.money) }));
  } catch {
    setTimeout(() => { sent = false; sendResult(); }, 2000);
  }
}
function endRoom(res) {
  if (ended) return;
  ended = true;
  net.stop();
  if (!WATCH) me = res.me;
  names = res.names.map((name, i) => (!WATCH && i === me ? 'あなた' : name ?? 'CPU'));
  if (res.result.money) game.players.forEach((p, i) => { p.money = res.result.money[i]; });
  else if (!game.over) { stopRoom('試合は終了しました'); return; }
  finish();
  if (WATCH) return;
  if (res.abby) {
    $('result').classList.add('ready'); // fly は結果の欄が出たことをこのクラスで知る
    fly($('note'), res.abby.n);
  }
  const mine = res.ranking.month_mine;
  $('note').textContent = !res.result.counted ? '勝利数は記録されませんでした' : res.result.winners.includes(me) && mine ? `月間 ${mine.score}勝 ${mine.rank}位` : '';
}
function startRoom() {
  setMode('room');
  net = new Net({
    room: ROOM, onSync,
    onData: (seat, data) => session?.receive(seat, data).forEach(onEvent),
    packet: (relay) => session?.packet(relay) ?? null,
    onFail: (fails, e) => { if ([401, 403, 404].includes(e?.status)) stopRoom(e.message); },
  });
}
/** 観戦。ホストがサーバーに置いた状況を受け取って、続きを予測して映す */
function startWatch() {
  setMode('room');
  document.body.classList.add('watch');
  let stopped = false, seen = '';
  net = { fails: 0, flush() {}, stop() { stopped = true; } };
  const poll = async () => {
    let wait = 250;
    try {
      const res = await post({ action: 'watch', room: ROOM });
      net.fails = 0;
      if (stopped) return;
      if (res.phase === 'wait') { location.replace(`gakkiya?room=${ROOM}`); return; }
      if (res.phase === 'end') { endRoom(res); return; }
      names = res.names.map((name) => name ?? 'CPU');
      if (!session) {
        me = res.host;
        session = new Session({ me: -1, seed: res.seed, level: res.level, humans: res.names.map((n) => n !== null) });
      }
      session.setHost(res.host, res.epoch);
      if (res.data && res.data !== seen) { seen = res.data; session.receive(res.host, JSON.parse(res.data)).forEach(onEvent); }
    } catch (e) {
      if ([401, 403, 404].includes(e.status)) { stopRoom(e.message); return; }
      net.fails++;
      wait = 1000;
    }
    if (!stopped) setTimeout(poll, document.hidden ? 3000 : wait);
  };
  poll();
}
function tickRoom() {
  session.tick(myInput()).forEach(onEvent);
  if (session.n % (session.isHost ? 3 : 2) === 0) net.flush();
  if (!session.game) return;
  game = session.game;
  if (game.over && !sent) { finish(); if (WATCH) sent = true; else sendResult(); }
}
function roomText() {
  if (net.fails >= 3) return '通信できません';
  if (!session?.game || session.waiting || (!session.isHost && session.n - session.heardHost > 120)) return '接続中';
  return session.count > 0 ? String(Math.ceil(session.count / 60)) : '';
}

function pause() {
  releaseInput();
  if (mode !== 'play' && mode !== 'count') return;
  resumeTo = mode;
  setMode('pause');
}
// ボタンの左右は端末に覚える（保存できない環境では左のまま）
const SIDE_KEY = 'gakkiya_side';
const sides = [...document.querySelectorAll('#side input')];
const setSide = (side) => document.body.classList.toggle('left', side !== 'right');
let side = 'left';
try { if (localStorage.getItem(SIDE_KEY) === 'right') side = 'right'; } catch { /* 保存できない */ }
for (const input of sides) {
  input.addEventListener('change', () => {
    side = input.value;
    setSide(side);
    try { localStorage.setItem(SIDE_KEY, side); } catch { /* 保存できない */ }
  });
}
setSide(side);
// 読み込み直すと、ブラウザが前の選択を後から復元することがあるので、そのあとにも合わせる
const showSide = () => { for (const input of sides) input.checked = input.value === side; };
showSide();
addEventListener('pageshow', showSide);

const showSound = () => $('sound').setAttribute('aria-pressed', String(sound.isOn()));
showSound();
$('sound').addEventListener('click', () => { sound.setOn(!sound.isOn()); showSound(); $('sound').blur(); });

$('begin').addEventListener('click', begin);
$('again').addEventListener('click', begin);
$('back').addEventListener('click', () => { game = S.createGame({ seed: 1 }); effects = []; setMode('menu'); });
// 対戦は止められないので、試合を流したまま一時停止の欄を重ねる
$('menu')?.addEventListener('click', () => {
  $('menu').blur();
  if (!ROOM) { pause(); return; }
  releaseInput();
  $('pause').hidden = false;
});
$('resume').addEventListener('click', () => { document.activeElement?.blur(); if (ROOM) $('pause').hidden = true; else setMode(resumeTo); });
$('quit').addEventListener('click', async () => {
  if (!ROOM) { $('back').click(); return; }
  $('quit').disabled = true;
  try {
    await post({ action: 'quit', room: ROOM });
    ended = true;
    net.stop();
    location.href = 'gakkiya';
  } catch {
    $('quit').disabled = false;
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (mode !== 'pause') {
    clock += dt;
    shake = Math.max(0, shake - dt * 2);
    for (const e of effects) e.life -= dt;
    effects = effects.filter((e) => e.life > 0);
  }
  if (mode === 'count') {
    countdown -= dt;
    $('big').textContent = String(Math.max(1, Math.ceil(countdown)));
    if (countdown <= 0) { pressed = false; setMode('play'); }
  } else if (ROOM && (mode === 'room' || mode === 'result')) {
    // 結果を出したあとも、全員に届くまでホストは送り続ける
    acc += dt;
    while (acc >= S.DT) { acc -= S.DT; if (session && !ended) tickRoom(); }
    const label = mode === 'room' ? roomText() : '';
    if ($('big').textContent !== label) $('big').textContent = label;
  } else if (mode === 'play') {
    acc += dt;
    while (acc >= S.DT && !game.over) {
      acc -= S.DT;
      S.step(game, game.players.map((p, i) => (p.bot ? botInput(game, i, memories[i]) : myInput())), S.DT);
      game.events.forEach(onEvent);
    }
    if (game.over) finish();
  }
  updateHud();
  updateSound();
  render();
  requestAnimationFrame(frame);
}

for (const icon of document.querySelectorAll('[data-icon]')) {
  icon.width = icon.height = 88;
  const c = icon.getContext('2d'), kind = icon.dataset.icon;
  c.setTransform(70, 0, 0, 70, 42, 46);
  if (kind === 'order') { c.translate(0, 0.05); drawGuestBody(c, 0); }
  else if (kind === 'badge') { c.scale(1.4, 1.4); drawBadge(c, 0, 0); }
  else drawItem(c, { id: kind === 'other' ? 1 : 0, kind: kind === 'other' ? 'guitar' : kind, color: kind === 'other' ? 1 : kind === 'special' ? -1 : 0 }, 0, 0);
}
resize();
requestAnimationFrame(frame);
if (ROOM) (WATCH ? startWatch : startRoom)();
