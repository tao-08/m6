/* =====================================================================
 *  assets/pinball/game.js — ミッドナイトパークの物理とルール（画面を使わない。node でも動く）
 * =====================================================================
 *  step() を STEP 秒ごとに呼ぶ。起きたことは events に積む（view.js・sound.js・main.js が読んで空にする）。
 *
 *  得点が伸びる仕組み（どれも掛け合わさる）
 *    fieldX  … SHOW の的を 4 枚倒すと +1（最大 ×5）。30 秒で 1 段ずつ下がる
 *    bumperLv… 上の 3 レーンをそろえるとバンパーの色と点が上がる（4 段階）。bonusX も +1
 *    combo   … 周回・坂・お化け屋敷を 5 秒以内に続けて通す
 *    jackpot … バンパーと射的で育ち、マルチボール中に光る道で受け取る。4 本そろえるとスーパージャックポット
 *    hurry   … 射的に 3 回当てると始まる。減っていく点をチケット売り場で受け取る
 *    stars   … 床の星を 5 つ踏むと、点・電力の満タン・ボールセーブ
 *    bonus   … 球を落としたときに bonus × bonusX
 *  任務（アトラクションの復旧）はチケット売り場で始まる。制限は電力で、切れると停電して失敗。6 つ復旧でパレード
 * ===================================================================== */
import * as L from './layout.js';

export const STEP = 1 / 480;
const GRAVITY = 1000;
const MAX_SPEED = 2100;
const FLIP_UP = 18.5;    // rad/s
const FLIP_DOWN = 13;
const COMBO_SEC = 5;
const FIELD_SEC = 30;
const SAVE_SEC = 12;
export const BALLS = 3;
export const POWER_MAX = 100;
const POWER_DRAIN = 1.5; // 任務の間、1 秒あたり
export const BUMPER_POINTS = [500, 1000, 2000, 4000];
export const JACKPOT_MIN = 50000;
const JACKPOT_MAX = 500000;
export const SHOTS = ['orbitL', 'rampL', 'rampR', 'orbitR'];
export const RANKS = ['見習い', '案内係', '整備士', '花形', '副園長', '園長', '伝説の園長'];

export const MISSIONS = [
  { key: 'circus', name: 'サーカス', todo: 'バンパー', goal: 20 },
  { key: 'coaster', name: 'コースター', todo: '左右の坂', goal: 3 },
  { key: 'carousel', name: 'メリーゴーランド', todo: '左のスピナー', goal: 25 },
  { key: 'gallery', name: '射的', todo: '的', goal: 8 },
  { key: 'ghost', name: 'お化け退治', todo: '動くお化け', goal: 4 },
  { key: 'wheel', name: '観覧車', todo: '光る道', goal: 4 },
];
const WHEEL_ORDER = ['orbitL', 'rampR', 'orbitR', 'rampL'];
const PARADE_SEC = 45;

/* 壁は 50 ごとのマスに分けておき、球の近くだけ調べる */
const CELL = 50;
const cells = new Map();
for (const w of L.walls) {
  const pad = L.BALL_R + w.r + 2;
  for (let cx = Math.floor((Math.min(w.x1, w.x2) - pad) / CELL); cx <= Math.floor((Math.max(w.x1, w.x2) + pad) / CELL); cx++) {
    for (let cy = Math.floor((Math.min(w.y1, w.y2) - pad) / CELL); cy <= Math.floor((Math.max(w.y1, w.y2) + pad) / CELL); cy++) {
      const k = cx * 1000 + cy;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(w);
    }
  }
}
const NONE = [];

export class Game {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.events = [];
    this.time = 0;
    this.score = 0;
    this.ballNo = 1;
    this.extra = 0;
    this.over = false;
    this.flippers = L.FLIPPERS.map((f) => ({ ...f, a: f.rest, w: 0, on: false }));
    this.balls = [];
    this.pending = [];      // あとから出てくる球 [{t, from}]
    this.drops = [true, true, true, true];
    this.dropReset = 0;
    this.lanes = [false, false, false];
    this.stars = L.STARS.map(() => false);
    this.wishes = 0;
    this.bumperLv = 0;
    this.fieldX = 1;
    this.fieldLeft = 0;
    this.bonus = 0;
    this.bonusX = 1;
    this.jackpot = JACKPOT_MIN;
    this.combo = 0;
    this.comboLeft = 0;
    this.galleryHits = 0;
    this.hurry = 0;         // 受け取れる点（0 = 出ていない）
    this.haunt = 0;         // 捕まえたお化け（2 → 次でマルチボール）
    this.multi = null;      // {lit: {orbitL: true…}, super: bool}
    this.parade = 0;        // パレードの残り秒数
    this.power = POWER_MAX;
    this.mission = null;
    this.pick = 0;          // 次に始まる任務
    this.fixed = MISSIONS.map(() => false);
    this.totalFixed = 0;
    this.lap = 0;
    this.kickback = true;
    this.saveLeft = 0;
    this.saveArmed = true;
    this.skill = 0;         // 打ち出しで狙うレーン（-1 = 終わった）
    this.skillN = 0;
    this.spin = 0;
    this.spinAngle = 0;
    this.ghostX = L.GHOST.x;
    this.cool = { booth: 0, haunt: 0 };
    this.blackout = 0;
    this.serve();
  }

  emit(type, data) { this.events.push({ type, ...data }); }
  get rank() { return RANKS[Math.min(RANKS.length - 1, this.totalFixed)]; }
  get waiting() { return this.balls.find((b) => b.mode === 'plunger') || null; }
  get ghostOn() { return this.mission !== null && this.mission.key === 'ghost'; }
  get laneShots() { // いま光っている道
    const lit = {};
    if (this.multi) Object.assign(lit, this.multi.lit);
    else if (this.mission && this.mission.key === 'wheel') lit[WHEEL_ORDER[this.mission.count % 4]] = true;
    else if (this.mission && this.mission.key === 'coaster') lit.rampL = lit.rampR = true;
    return lit;
  }

  add(points, x, y, label) {
    const n = points * this.fieldX;
    this.score += n;
    if (n >= 1000 || label) this.emit('score', { x, y, n, label });
    return n;
  }

  serve() {
    this.balls.push({ mode: 'plunger', ...this.at(L.PLUNGER.x, L.PLUNGER.y) });
    if (this.balls.length === 1) this.skill = Math.floor(this.rng() * 3);
  }
  at(x, y, vx = 0, vy = 0) { return { x, y, z: 0, vx, vy, px: x, py: y, still: 0, held: 0, rail: null, s: 0, v: 0 }; }

  launch(power) {
    const b = this.waiting;
    if (!b || this.over) return false;
    const p = Math.min(1, Math.max(0, power));
    Object.assign(b, { mode: 'field', vx: 0, vy: -(1290 + 460 * p) });
    this.emit('launch', { power: p });
    if (this.saveArmed) { this.saveLeft = SAVE_SEC; this.saveArmed = false; }
    return true;
  }

  flip(side, on) {
    const f = this.flippers[side];
    if (f.on === on) return;
    f.on = on;
    if (!on) return;
    this.emit('flip', { side });
    const l = this.lanes; // 点いたレーンはフリッパーで左右に送れる
    this.lanes = side === 0 ? [l[1], l[2], l[0]] : [l[2], l[0], l[1]];
  }

  charge(n) { this.power = Math.min(POWER_MAX, this.power + n); }

  /* ---------- ルール ---------- */
  shot(key, x, y) {
    this.combo = this.comboLeft > 0 ? this.combo + 1 : 1;
    this.comboLeft = COMBO_SEC;
    this.bonus += 500;
    this.emit('shot', { key, combo: this.combo });
    if (this.combo > 1) {
      this.add(5000 * Math.min(10, this.combo), x, y, `${this.combo} COMBO`);
      this.emit('combo', { n: this.combo });
    } else {
      this.add(3000, x, y);
    }
    if (this.multi && this.multi.lit[key]) {
      this.multi.lit[key] = false;
      const n = this.add(this.jackpot * (this.parade > 0 ? 2 : 1), x, y, 'JACKPOT');
      this.emit('jackpot', { n, key });
      if (!SHOTS.some((s) => this.multi.lit[s])) {
        this.multi.super = true;
        this.emit('superLit', {});
      }
    }
    if (key === 'rampL' || key === 'rampR') this.progress('coaster');
    if (this.mission && this.mission.key === 'wheel' && WHEEL_ORDER[this.mission.count % 4] === key) this.progress('wheel');
  }

  startMission() {
    if (this.mission || this.parade > 0) return false;
    const m = MISSIONS[this.pick];
    this.mission = { ...m, count: 0, goal: Math.round(m.goal * (1 + 0.4 * this.lap)) };
    this.power = POWER_MAX;
    this.emit('mission', { name: m.name, todo: m.todo, goal: this.mission.goal, key: m.key });
    return true;
  }

  rotate() {
    if (this.mission || this.fixed.every(Boolean)) return;
    do { this.pick = (this.pick + 1) % MISSIONS.length; } while (this.fixed[this.pick]);
    this.emit('pick', { i: this.pick });
  }

  progress(key) {
    const m = this.mission;
    if (!m || m.key !== key) return;
    m.count++;
    this.emit('step', { count: m.count, goal: m.goal });
    if (m.count < m.goal) return;
    this.mission = null;
    this.fixed[this.pick] = true;
    this.totalFixed++;
    this.bonus += 10000;
    const n = this.add(100000 + 50000 * (this.fixed.filter(Boolean).length - 1), L.MID, 420, m.name);
    this.emit('complete', { key: m.key, name: m.name, n, rank: this.rank });
    if (this.totalFixed % 3 === 0) this.giveExtra();
    if (this.fixed.every(Boolean)) this.startParade();
    else this.rotate();
  }

  giveExtra() {
    this.extra++;
    this.emit('extra', {});
  }

  startMulti(balls) {
    this.multi = { lit: { orbitL: true, rampL: true, rampR: true, orbitR: true }, super: false };
    this.saveLeft = Math.max(this.saveLeft, 15);
    for (let i = 0; i < balls; i++) this.pending.push({ t: 0.7 + i * 0.8 });
  }

  startParade() {
    this.parade = PARADE_SEC;
    this.add(500000, L.MID, 380, 'PARADE');
    this.startMulti(3);
    this.saveLeft = PARADE_SEC * 0.6;
    this.emit('parade', {});
  }

  enterHaunt() {
    this.add(2500, L.HAUNT.x, L.HAUNT.y);
    if (this.multi) {
      if (this.multi.super) {
        const n = this.add(this.jackpot * 4, L.HAUNT.x, L.HAUNT.y, 'SUPER JACKPOT');
        this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 50000);
        this.multi = { lit: { orbitL: true, rampL: true, rampR: true, orbitR: true }, super: false };
        this.emit('super', { n });
      }
      return;
    }
    this.haunt++;
    if (this.haunt >= 3) {
      this.haunt = 0;
      this.startMulti(2);
      this.emit('multi', {});
      return;
    }
    this.mystery();
  }

  mystery() {
    const list = [
      ['+25,000', () => this.add(25000, L.HAUNT.x, L.HAUNT.y)],
      ['ジャックポット +50,000', () => { this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 50000); }],
      ['得点 ×' + Math.min(5, this.fieldX + 1), () => this.raiseField()],
      ['ボーナス ×' + Math.min(9, this.bonusX + 1), () => { this.bonusX = Math.min(9, this.bonusX + 1); }],
      ['キックバック', () => { this.kickback = true; }],
      ['ボールセーブ', () => { this.saveLeft = Math.max(this.saveLeft, 15); }],
    ];
    const [name, give] = list[Math.floor(this.rng() * list.length)];
    give();
    this.emit('mystery', { name, haunt: this.haunt });
  }

  /** 床の星が 5 つそろった: 点と電力とボールセーブ。くり返すほど大きい */
  wish() {
    this.stars = L.STARS.map(() => false);
    this.wishes++;
    this.charge(POWER_MAX);
    this.saveLeft = Math.max(this.saveLeft, 6);
    const n = this.add(30000 * Math.min(5, this.wishes), L.MID, 432, '願い星');
    this.emit('wish', { n });
  }

  raiseField() {
    this.fieldX = Math.min(5, this.fieldX + 1);
    this.fieldLeft = FIELD_SEC;
    this.emit('field', { x: this.fieldX });
  }

  enterBooth() {
    if (this.hurry > 0) {
      const n = this.add(Math.round(this.hurry / 100) * 100, L.BOOTH.x, L.BOOTH.y, 'HURRY UP');
      this.hurry = 0;
      this.emit('hurryGet', { n });
    }
    if (!this.startMission()) this.add(5000, L.BOOTH.x, L.BOOTH.y);
  }

  /* ---------- 時間を 1 つ進める ---------- */
  step() {
    if (this.over) return;
    const dt = STEP;
    this.time += dt;
    const live = this.balls.some((b) => b.mode === 'field' || b.mode === 'rail');
    if (live) this.timers(dt);
    this.cool.booth -= dt;
    this.cool.haunt -= dt;
    this.blackout = Math.max(0, this.blackout - dt);
    if (this.dropReset > 0 && (this.dropReset -= dt) <= 0) {
      this.drops = [true, true, true, true];
      this.emit('dropsUp', {});
    }
    for (const f of this.flippers) {
      const target = f.on ? f.up : f.rest;
      const move = Math.sign(target - f.a) * Math.min(Math.abs(target - f.a), (f.on ? FLIP_UP : FLIP_DOWN) * dt);
      f.a += move;
      f.w = move / dt;
    }
    if (this.spin > 0.5) {
      const before = Math.floor(this.spinAngle);
      this.spinAngle += this.spin * dt;
      this.spin *= 1 - 1.0 * dt;
      if (Math.floor(this.spinAngle) > before) {
        this.add(this.mission && this.mission.key === 'carousel' ? 1000 : 200, 35, L.SPINNER.y);
        this.bonus += 20;
        this.emit('tick', {});
        this.progress('carousel');
      }
    } else {
      this.spin = 0;
    }
    this.ghostX = L.GHOST.x + Math.sin(this.time * 1.3) * L.GHOST.swing;
    if (this.pending.length) {
      for (const p of this.pending) p.t -= dt;
      if (this.pending[0].t <= 0) {
        this.pending.shift();
        this.balls.push({ mode: 'field', ...this.at(L.HAUNT.x, L.HAUNT.y + 6, -40 - 90 * this.rng(), 240) });
        this.cool.haunt = 1;
        this.emit('eject', { from: 'haunt' });
      }
    }
    for (const b of [...this.balls]) this.stepBall(b, dt);
    if (this.balls.length > 1) this.collideBalls();
  }

  timers(dt) {
    if (this.saveLeft > 0) this.saveLeft = Math.max(0, this.saveLeft - dt);
    if (this.comboLeft > 0 && (this.comboLeft -= dt) <= 0) this.combo = 0;
    if (this.fieldX > 1 && (this.fieldLeft -= dt) <= 0) {
      this.fieldX--;
      this.fieldLeft = FIELD_SEC;
      this.emit('fieldDown', { x: this.fieldX });
    }
    if (this.hurry > 0 && (this.hurry -= 6000 * dt) < 10000) {
      this.hurry = 0;
      this.emit('hurryEnd', {});
    }
    if (this.parade > 0 && (this.parade -= dt) <= 0) this.endParade();
    if (this.mission && (this.power -= POWER_DRAIN * dt) <= 0) {
      this.emit('fail', { name: this.mission.name });
      this.mission = null;
      this.power = 0;
      this.blackout = 2.5;
      this.rotate();
    }
  }

  endParade() {
    this.parade = 0;
    this.lap++;
    this.fixed = MISSIONS.map(() => false);
    this.emit('paradeEnd', {});
  }

  stepBall(b, dt) {
    if (b.mode === 'plunger') return;
    if (b.mode === 'rail') { this.stepRail(b, dt); return; }
    if (b.mode === 'held') {
      if ((b.held -= dt) > 0) return;
      const side = this.rng() < 0.5 ? -1 : 1;
      b.mode = 'field';
      b.vx = b.hole === 'booth' ? side * (105 + 45 * this.rng()) : -40 - 60 * this.rng();
      b.vy = b.hole === 'booth' ? 200 : 260;
      this.cool[b.hole] = 0.8;
      this.emit('eject', { from: b.hole });
      return;
    }
    b.vy += GRAVITY * dt;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) { b.vx *= MAX_SPEED / speed; b.vy *= MAX_SPEED / speed; }
    b.px = b.x;
    b.py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.z > 0) b.z = Math.max(0, b.z - 160 * dt); // 坂の出口から盤面へ落ちる見た目だけ

    for (const w of cells.get(Math.floor(b.x / CELL) * 1000 + Math.floor(b.y / CELL)) || NONE) this.hitSeg(b, w);
    if (b.x < 60 && b.y > 440 && b.y < 625) {
      for (let i = 0; i < 4; i++) if (this.drops[i] && this.hitSeg(b, L.DROPS[i]) > 30) this.hitDrop(i);
    }
    if (b.x > 410 && b.x < 456 && b.y > 450 && b.y < 610) {
      for (let i = 0; i < 3; i++) if (this.hitSeg(b, L.CELLS[i]) > 40) this.hitCell(i);
    }
    if (b.x < 110 && b.y < 385 && b.y > 345 && this.hitSeg(b, L.GALLERY) > 40) this.hitGallery();
    if (b.y < 300) {
      for (let i = 0; i < L.BUMPERS.length; i++) {
        const m = L.BUMPERS[i];
        if (!this.hitCircle(b, m.x, m.y, m.r, 560)) continue;
        this.add(BUMPER_POINTS[this.bumperLv], m.x, m.y);
        this.bonus += 50;
        this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 500);
        this.emit('bumper', { i });
        this.progress('circus');
      }
    }
    if (this.ghostOn && this.hitCircle(b, this.ghostX, L.GHOST.y, L.GHOST.r, 420)) {
      this.add(10000, this.ghostX, L.GHOST.y);
      this.emit('ghost', { x: this.ghostX });
      this.progress('ghost');
    }
    if (b.y > 780) for (const f of this.flippers) this.hitFlipper(b, f);
    this.sensors(b);
    if (b.mode !== 'field') return;

    if (b.x > 458 && b.y > 875 && Math.abs(b.vy) < 90) { // 弱い打ち出しで戻ってきた球
      Object.assign(b, this.at(L.PLUNGER.x, L.PLUNGER.y), { mode: 'plunger' });
      return;
    }
    const cradle = (this.flippers[0].on || this.flippers[1].on) && b.y > 770;
    b.still = Math.hypot(b.vx, b.vy) < 16 && !cradle ? b.still + dt : 0;
    if (b.still > 1.2) { // どこかで止まった球は軽く弾く
      Object.assign(b, { vx: (this.rng() - 0.5) * 320, vy: -340, still: 0 });
    }
    if (b.y > L.H + 25) this.drain(b);
  }

  /** 坂の上: 最高点までは減速し、越えたら下りきる。届かなければ入口から戻る */
  stepRail(b, dt) {
    const r = b.rail;
    if (!b.passed) {
      b.v -= 760 * dt;
      if (b.s >= r.apexS) {
        b.passed = true;
        b.v = Math.max(b.v, 260);
        this.shot(r.key, b.x, b.y);
      }
    } else {
      b.v = Math.min(820, b.v + 420 * dt);
    }
    b.s += b.v * dt;
    if (b.s <= 0) {
      Object.assign(b, { mode: 'field', x: (r.x1 + r.x2) / 2, y: r.y + 8, z: 0, vx: 0, vy: Math.max(120, -b.v), rail: null });
      return;
    }
    if (b.s >= r.length) {
      const [x, y, z] = r.pts[r.pts.length - 1];
      Object.assign(b, { mode: 'field', x, y, z, vx: 0, vy: 260, rail: null });
      b.px = x;
      b.py = y;
      this.emit('railEnd', {});
      return;
    }
    [b.x, b.y, b.z] = L.railAt(r, b.s);
  }

  sensors(b) {
    if (b.y < 130) {
      L.LANES.forEach((l, i) => {
        if ((b.py - l.y) * (b.y - l.y) > 0 || b.py === b.y || Math.abs(b.x - l.x) > 18) return;
        if (this.skill >= 0) {
          if (this.skill === i) {
            this.skillN++;
            const n = this.add(25000 * this.skillN, l.x, l.y, 'SKILL SHOT');
            this.emit('skill', { n });
          }
          this.skill = -1;
        }
        this.add(1000, l.x, l.y);
        this.bonus += 100;
        if (!this.lanes[i]) {
          this.lanes[i] = true;
          this.emit('lane', { i });
        }
        if (this.lanes.every(Boolean)) {
          this.lanes = [false, false, false];
          this.bumperLv = Math.min(3, this.bumperLv + 1);
          this.bonusX = Math.min(9, this.bonusX + 1);
          this.add(10000, 250, 84);
          this.emit('lanes', { lv: this.bumperLv, x: this.bonusX });
        }
      });
    }
    if (b.x < 58 && (b.py - L.SPINNER.y) * (b.y - L.SPINNER.y) < 0) {
      this.spin = Math.max(this.spin, Math.min(26, Math.abs(b.vy) / 48));
      this.emit('spin', {});
    }
    if (b.vy < -100) {
      for (const o of L.ORBITS) {
        if (b.x > o.x1 && b.x < o.x2 && b.py > o.y && b.y <= o.y) this.shot(o.key, (o.x1 + o.x2) / 2, o.y);
      }
      for (const r of L.rails) {
        if (b.x > r.x1 && b.x < r.x2 && b.y <= r.y && b.y > r.y - 40) {
          Object.assign(b, { mode: 'rail', rail: r, s: 1, v: -b.vy, passed: false });
          this.skill = -1;
          this.emit('rail', { key: r.key });
          return;
        }
      }
    }
    if (b.y > 415 && b.y < 665) {
      L.STARS.forEach((s, i) => {
        if (this.stars[i] || Math.abs(b.x - s.x) > 17 || Math.abs(b.y - s.y) > 17) return;
        this.stars[i] = true;
        this.add(2000, s.x, s.y);
        this.bonus += 200;
        this.emit('star', { i });
        if (this.stars.every(Boolean)) this.wish();
      });
    }
    if (b.y > 730 && b.y < 790) {
      for (const r of L.ROLLS) {
        if (Math.abs(b.x - r.x) > 18 || b.py > r.y || b.y <= r.y) continue;
        const outer = r.key.startsWith('out');
        this.add(outer ? 5000 : 1000, r.x, r.y);
        this.bonus += 200;
        if (!outer) this.charge(6);
        this.emit('roll', { key: r.key });
      }
    }
    if (b.x < 48 && b.y > L.KICKBACK.y && b.vy > 0 && this.kickback) {
      this.kickback = false;
      Object.assign(b, { x: L.KICKBACK.x, y: L.KICKBACK.y, vx: 0, vy: -1500 });
      this.emit('kickback', {});
    }
    this.hole(b, 'booth', L.BOOTH);
    this.hole(b, 'haunt', L.HAUNT);
  }

  hole(b, key, h) {
    if (b.mode !== 'field' || this.cool[key] > 0 || Math.abs(b.y - h.y) > h.r) return;
    if (Math.hypot(b.x - h.x, b.y - h.y) > h.r || Math.hypot(b.vx, b.vy) > 1500) return;
    Object.assign(b, this.at(h.x, h.y), { mode: 'held', hole: key, held: 1.2 });
    this.skill = -1;
    this.bonus += 300;
    this.emit('hole', { key });
    if (key === 'booth') this.enterBooth();
    else this.enterHaunt();
  }

  hitDrop(i) {
    this.drops[i] = false;
    this.add(1500, 50, L.DROPS[i].y1 + 14);
    this.bonus += 200;
    this.emit('drop', { i });
    this.progress('gallery');
    if (this.drops.some(Boolean)) return;
    this.dropReset = 0.8;
    this.add(15000, 60, 530, 'SHOW');
    this.kickback = true;
    this.raiseField();
  }

  hitCell(i) {
    this.add(1000, 424, L.CELLS[i].y1 + 15);
    this.bonus += 100;
    this.charge(15);
    this.emit('cell', { i });
    this.progress('gallery');
  }

  hitGallery() {
    this.add(5000, 82, 370);
    this.bonus += 300;
    this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 10000);
    this.galleryHits++;
    this.emit('gallery', { n: this.galleryHits });
    this.progress('gallery');
    if (this.galleryHits >= 3 && this.hurry === 0) {
      this.galleryHits = 0;
      this.hurry = 120000;
      this.emit('hurry', {});
    }
  }

  /* ---------- ぶつかる ---------- */
  hitSeg(b, w) {
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const t = Math.min(1, Math.max(0, ((b.x - w.x1) * dx + (b.y - w.y1) * dy) / (dx * dx + dy * dy)));
    let nx = b.x - (w.x1 + dx * t);
    let ny = b.y - (w.y1 + dy * t);
    const min = L.BALL_R + w.r;
    const d2 = nx * nx + ny * ny;
    if (d2 >= min * min || d2 === 0) return 0;
    if (w.oneway && (b.px - w.x1) * dy - (b.py - w.y1) * dx < 0) return 0; // 下から来た球は通す
    const d = Math.sqrt(d2);
    nx /= d;
    ny /= d;
    b.x += nx * (min - d);
    b.y += ny * (min - d);
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return 0;
    const kick = w.kind === 'sling' && -vn > 90;
    b.vx -= (1 + w.e) * vn * nx - (kick ? nx * 480 : 0);
    b.vy -= (1 + w.e) * vn * ny - (kick ? ny * 480 : 0);
    if (kick) {
      this.add(110, b.x, b.y);
      this.bonus += 10;
      this.emit('sling', { i: w.sling });
      this.rotate();
    } else if (-vn > 240) {
      this.emit('wall', { v: -vn, x: b.x, y: b.y });
    }
    return -vn;
  }

  hitCircle(b, x, y, r, kick) {
    let nx = b.x - x;
    let ny = b.y - y;
    const min = L.BALL_R + r;
    const d2 = nx * nx + ny * ny;
    if (d2 >= min * min || d2 === 0) return false;
    const d = Math.sqrt(d2);
    nx /= d;
    ny /= d;
    b.x = x + nx * min;
    b.y = y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return false;
    const push = Math.max(kick, -vn * 0.5) - vn;
    b.vx += nx * push;
    b.vy += ny * push;
    return true;
  }

  hitFlipper(b, f) {
    const dx = Math.cos(f.a) * f.len;
    const dy = Math.sin(f.a) * f.len;
    const t = Math.min(1, Math.max(0, ((b.x - f.x) * dx + (b.y - f.y) * dy) / (f.len * f.len)));
    const cx = f.x + dx * t;
    const cy = f.y + dy * t;
    let nx = b.x - cx;
    let ny = b.y - cy;
    const min = L.BALL_R + L.FLIP_R - 3 * t; // 先は細い
    const d2 = nx * nx + ny * ny;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2);
    nx /= d;
    ny /= d;
    b.x = cx + nx * min;
    b.y = cy + ny * min;
    const vn = (b.vx + f.w * (cy - f.y)) * nx + (b.vy - f.w * (cx - f.x)) * ny; // フリッパーの動きに対する速さ
    if (vn >= 0) return;
    const e = f.w === 0 ? 0.25 : 0.35;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }

  collideBalls() {
    const list = this.balls.filter((b) => b.mode === 'field');
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        let nx = b.x - a.x;
        let ny = b.y - a.y;
        const d = Math.hypot(nx, ny);
        if (d >= L.BALL_R * 2 || d === 0) continue;
        nx /= d;
        ny /= d;
        const push = L.BALL_R - d / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv >= 0) continue;
        a.vx += rv * nx; a.vy += rv * ny;
        b.vx -= rv * nx; b.vy -= rv * ny;
      }
    }
  }

  /* ---------- 球を落とした ---------- */
  drain(b) {
    this.balls.splice(this.balls.indexOf(b), 1);
    if (this.saveLeft > 0) {
      this.serve();
      this.emit('save', {});
      return;
    }
    const left = this.balls.length + this.pending.length;
    if (left === 1 && this.multi) {
      this.multi = null;
      if (this.parade > 0) this.endParade();
      this.emit('multiEnd', {});
    }
    if (left > 0) return;
    if (this.parade > 0) this.endParade();
    this.multi = null;
    const total = this.bonus * this.bonusX;
    this.score += total;
    this.emit('drain', { bonus: this.bonus, x: this.bonusX, total });
    if (this.extra > 0) {
      this.extra--;
      this.emit('again', {});
    } else if (this.ballNo >= BALLS) {
      this.over = true;
      this.mission = null;
      this.emit('over', {});
      return;
    } else {
      this.ballNo++;
    }
    // 次の球: 任務の進み・お化け・ジャックポットは残し、倍率は戻す
    Object.assign(this, { bonus: 0, bonusX: 1, fieldX: 1, fieldLeft: 0, combo: 0, comboLeft: 0, hurry: 0, kickback: true, saveArmed: true,
      bumperLv: Math.max(0, this.bumperLv - 1), lanes: [false, false, false] });
    if (this.mission) this.power = Math.max(this.power, 50);
    this.serve();
  }
}
