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
 *    道      … 左の周回 = ボーナス倍率 +1 と上の 3 レーンへ、右の周回 = ジャックポット +25,000、左の坂 = 乗るたびに点が増え、内レーンへ戻る、右の坂 = 賞品台へ
 *    ride    … 賞品台にいる間、賞品が順に替わる。フリッパーを押したところの賞品をもらい、上の 3 レーンへ降りる
 *              内レーンを通ると、8 秒の間は次に通した道の効果が 2 倍
 *    外レーン… 左はキックバック（SHOW で復活）、右は打ち直し（POWER の的 3 枚で点く）
 *    LUCK    … 的を 4 枚そろえると、次のミラーハウスで抽選
 *    frenzy  … 提灯を 4 つそろえると花火タイム。20 秒間、部品に当てた点が 3 倍
 *    bonus   … 球を落としたときに bonus × bonusX
 *  ミッション（アトラクションの復旧）はチケット売り場で始まる。制限は電力で、切れると停電して失敗。6 つ・12 すべての復旧でパレード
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
const FRENZY_SEC = 20;
const LIFT = 880;        // 左の周回で奥まで届く速さ
const BOOST_SEC = 8;
const RIDE_SEC = 5;       // 押さなければここで決まる
const RIDE_SLOTS = 3.2;   // 1 秒に替わる賞品の数
const SCORE_MAX = 2000000000; // lib/pinball.php の PINBALL_MAX_SCORE と同じ
export const BALLS = 3;
export const POWER_MAX = 100;
const POWER_DRAIN = 1.5; // ミッションの間、1 秒あたり
export const BUMPER_POINTS = [500, 1000, 2000, 4000];
export const JACKPOT_MIN = 50000;
const JACKPOT_MAX = 500000;
export const SHOTS = ['orbitL', 'rampL', 'rampR', 'orbitR'];
export const RANKS = ['見習い', '案内係', '中堅キャスト', 'ベテランキャスト', 'キャストリーダー', '副支配人', '支配人', '伝説の支配人'];
const RANK_AT = [0, 1, 2, 4, 6, 8, 10, 12]; // 復旧した数

export const MISSIONS = [
  { key: 'circus', name: 'サーカス', todo: 'バンパー', goal: 20 },
  { key: 'lottery', name: 'くじ引き', todo: 'LUCKターゲット', goal: 5 },
  { key: 'coaster', name: 'コースター', todo: '赤・青コースター', goal: 3 },
  { key: 'stars', name: 'プラネタリウム', todo: 'スターマーカー', goal: 8 },
  { key: 'carousel', name: 'メリーゴーランド', todo: 'フリップボードの回転', goal: 25 },
  { key: 'plant', name: '発電所', todo: 'POWERターゲット', goal: 6 },
  { key: 'gallery', name: '射的', todo: 'ターゲット', goal: 10 },
  { key: 'gokart', name: 'ゴーカート', todo: '左右のフリップボード', goal: 3 },
  { key: 'ghost', name: 'お化け退治', todo: '動くお化け', goal: 4 },
  { key: 'fireworks', name: '花火大会', todo: 'レッドランプターゲット', goal: 4 },
  { key: 'mirror', name: 'ミラーハウス', todo: 'ミラーハウスの穴', goal: 3 },
  { key: 'lights', name: 'イルミネーション', todo: '点灯中の道', goal: 4 },
];
const HALF = MISSIONS.length / 2; // 半分復旧したところでも一度パレードになる
const LIGHT_ORDER = ['orbitL', 'rampR', 'orbitR', 'rampL'];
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
    this.targets = L.TARGETS.map(() => false); // 0〜3 = LUCK、4〜7 = 提灯
    this.lucky = false;     // 次のミラーハウスで抽選
    this.frenzy = 0;        // 花火タイムの残り秒数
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
    this.pick = 0;          // 次に始まるミッション
    this.fixed = MISSIONS.map(() => false);
    this.totalFixed = 0;
    this.lap = 0;
    this.kickback = true;
    this.relaunch = false;  // 右の外レーンに落ちたら打ち直せる
    this.cellsHit = [false, false, false];
    this.boost = 0;         // 次の道の効果が 2 倍になる残り秒数
    this.ride = null;       // 賞品台 {t, slot, list, double}
    this.rideExtra = true;  // 賞品台の EXTRA BALL は 1 回だけ
    this.rides = 0;         // 左の坂に乗った回数
    this.saveLeft = 0;
    this.saveArmed = true;
    this.skill = 0;         // 打ち出しで狙うレーン（-1 = 終わった）
    this.skillN = 0;
    this.spin = [0, 0];      // 回る板の速さと角度（左・右）
    this.spinAngle = [0, 0];
    this.ghostX = L.GHOST.x;
    this.cool = { booth: 0, haunt: 0, mirrorLow: 0, mirrorTop: 0 };
    this.blackout = 0;
    this.serve();
  }

  emit(type, data) { this.events.push({ type, ...data }); }
  get rank() { return RANKS[RANK_AT.filter((n) => n <= this.totalFixed).length - 1]; }
  get waiting() { return this.balls.find((b) => b.mode === 'plunger') || null; }
  isFixed(key) { return this.fixed[MISSIONS.findIndex((m) => m.key === key)]; }
  get ghostOn() { return this.mission !== null && this.mission.key === 'ghost'; }
  get laneShots() { // いま光っている道
    const lit = {};
    if (this.multi) Object.assign(lit, this.multi.lit);
    else if (this.mission && this.mission.key === 'lights') lit[LIGHT_ORDER[this.mission.count % 4]] = true;
    else if (this.mission && this.mission.key === 'coaster') lit.rampL = lit.rampR = true;
    else if (this.mission && (this.mission.key === 'gokart' || this.mission.key === 'carousel')) lit.orbitL = lit.orbitR = true;
    return lit;
  }

  add(points, x, y, label) {
    const n = points * this.fieldX * (this.frenzy > 0 && !label && points <= 5000 ? 3 : 1);
    this.score = Math.min(SCORE_MAX, this.score + n);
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
    if (this.ride && this.ride.t > 0.35) this.ride.stop = true;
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
    this.laneGain(key, x, y);
    if (key === 'rampL' && !this.targets[4]) this.hitTarget(4); // 赤いコースターの上の提灯
    if (this.multi && this.multi.lit[key]) {
      this.multi.lit[key] = false;
      const n = this.add(this.jackpot * (this.parade > 0 ? 2 : 1), x, y, 'JACKPOT');
      this.emit('jackpot', { n, key });
      if (!SHOTS.some((s) => this.multi.lit[s])) {
        if (this.balls.length + this.pending.length >= 3) { // スーパーは 3 球以上の間だけ
          this.multi.super = true;
          this.emit('superLit', {});
        } else this.relight();
      }
    }
    if (key === 'rampL' || key === 'rampR') this.progress('coaster');
    else this.progress('gokart');
    if (this.mission && this.mission.key === 'lights' && LIGHT_ORDER[this.mission.count % 4] === key) this.progress('lights');
  }

  /** 道ごとの効果 */
  laneGain(key, x, y) {
    const k = this.boost > 0 ? 2 : 1;
    this.boost = 0;
    let name = '';
    if (key === 'orbitL') {
      this.bonusX = Math.min(9, this.bonusX + k);
      name = `ボーナス ×${this.bonusX}`;
    } else if (key === 'orbitR') {
      this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 25000 * k);
      name = `ジャックポット +${k * 25},000`;
    } else if (key === 'rampL') {
      this.rides++;
      this.add(10000 * Math.min(5, this.rides) * k, x, y, `COASTER ${this.rides}`);
      name = `コースター ${this.rides}`;
    } else {
      this.nextRide = k === 2;
      return;
    }
    this.emit('gain', { key, name, double: k === 2 });
  }

  board(b) {
    b.mode = 'ride';
    if (this.ride) { this.leaveStand(b); return; } // 先に乗っている球があれば、そのまま降りる
    const list = [
      ['JACKPOT', () => { this.add(this.jackpot, 250, 40, 'JACKPOT'); this.jackpot = JACKPOT_MIN; }],
      ['得点 ×' + Math.min(5, this.fieldX + 1), () => this.raiseField()],
      this.mission ? ['ミッション +1', () => { if (this.mission) this.progress(this.mission.key); }] : ['50,000', () => this.add(50000, 250, 40, 'PRIZE')],
      ['バンパー強化', () => { this.bumperLv = Math.min(3, this.bumperLv + 1); }],
      this.rideExtra ? ['EXTRA BALL', () => { if (this.rideExtra) { this.rideExtra = false; this.giveExtra(); } }] : ['100,000', () => this.add(100000, 250, 40, 'PRIZE')],
    ];
    const start = Math.floor(this.rng() * list.length);
    this.ride = { t: 0, slot: start, start, list, double: this.nextRide === true, stop: false };
    this.nextRide = false;
    this.emit('ride', {});
  }

  stepRide(b, dt) {
    const r = this.ride;
    r.t += dt;
    const slot = (r.start + Math.floor(r.t * RIDE_SLOTS)) % r.list.length;
    if (slot !== r.slot) {
      r.slot = slot;
      this.emit('rideTick', {});
    }
    Object.assign(b, { x: L.STAND.x, y: L.STAND.y, z: L.STAND.z });
    const others = this.balls.some((o) => o !== b && (o.mode === 'field' || o.mode === 'rail')); // ほかの球で忙しいときは待たせない
    if (!r.stop && r.t < (others ? 1.2 : RIDE_SEC)) return;
    const [name, give] = r.list[r.slot];
    this.ride = null;
    give();
    if (r.double) give();
    this.emit('prize', { name, double: r.double });
    this.leaveStand(b);
  }

  leaveStand(b) {
    const e = L.STAND.exit;
    Object.assign(b, this.at(e.x, e.y, (this.rng() - 0.5) * 260, 60), { mode: 'field', z: e.z });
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
    if (this.totalFixed % 4 === 0) this.giveExtra();
    this.rotate();
    if (this.fixed.filter(Boolean).length % HALF === 0) this.startParade();
  }

  giveExtra() {
    this.extra++;
    this.emit('extra', {});
  }

  relight() {
    this.multi = { lit: { orbitL: true, rampL: true, rampR: true, orbitR: true }, super: false };
  }

  startMulti(balls) {
    this.relight();
    this.saveLeft = Math.max(this.saveLeft, 15);
    for (let i = 0; i < balls; i++) this.pending.push({ t: 0.7 + i * 0.8 });
  }

  startParade() {
    this.parade = PARADE_SEC;
    const all = this.fixed.every(Boolean);
    this.add(all ? 2000000 : 500000, L.MID, 380, 'PARADE');
    this.startMulti(all ? 4 : 3);
    this.saveLeft = PARADE_SEC * 0.6;
    this.emit('parade', { all });
  }

  enterHaunt() {
    this.add(2500, L.HAUNT.x, L.HAUNT.y);
    if (this.multi) {
      if (this.multi.super) {
        const n = this.add(this.jackpot * 4, L.HAUNT.x, L.HAUNT.y, 'SUPER JACKPOT');
        this.jackpot = Math.min(JACKPOT_MAX, this.jackpot + 50000);
        this.relight();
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

  enterMirror(h) {
    this.add(3000, h.x, h.y);
    this.progress('mirror');
    if (this.lucky) this.draw();
  }

  /** くじ引き。外れは無い */
  draw() {
    this.lucky = false;
    const list = [
      ['+100,000', () => this.add(100000, L.MID, 420, 'LUCKY BONUS')],
      ['ジャックポット獲得', () => this.add(this.jackpot, L.MID, 420, 'LUCKY BONUS')],
      ['得点 ×5', () => { this.fieldX = 5; this.fieldLeft = FIELD_SEC; }],
      ['花火タイム', () => { this.frenzy = FRENZY_SEC; }],
    ];
    if (this.extra === 0) list.push(['EXTRA BALL', () => { this.extra++; }]);
    const [name, give] = list[Math.floor(this.rng() * list.length)];
    give();
    this.emit('lottery', { name });
  }

  hitTarget(i) {
    const t = L.TARGETS[i];
    const from = i < 4 ? 0 : 4;
    this.targets[i] = true;
    this.add(2500, (t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2);
    this.bonus += 200;
    this.emit('target', { i });
    this.progress('gallery');
    this.progress(from ? 'fireworks' : 'lottery');
    if (!this.targets.slice(from, from + 4).every(Boolean)) return;
    this.targets.fill(false, from, from + 4);
    if (from) {
      this.add(20000, L.MID, 420, '花火タイム');
      this.frenzy = FRENZY_SEC;
      this.emit('frenzy', {});
    } else {
      this.add(20000, L.MID, 420, 'LUCK');
      this.lucky = true;
      this.emit('lucky', {});
    }
  }

  /** 床の星が 5 つそろった: 点と電力とボールセーブ。くり返すほど大きい */
  wish() {
    this.stars = L.STARS.map(() => false);
    this.wishes++;
    this.charge(POWER_MAX);
    this.saveLeft = Math.max(this.saveLeft, 10);
    const n = this.add(20000 * Math.min(3, this.wishes), L.MID, 432, 'スターボーナス');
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
    if (this.startMission()) return;
    this.add(5000, L.BOOTH.x, L.BOOTH.y);
    if (this.mission) {
      this.charge(50);
      this.emit('charge', {});
    }
  }

  /* ---------- 時間を 1 つ進める ---------- */
  step() {
    if (this.over) return;
    const dt = STEP;
    this.time += dt;
    const live = this.balls.some((b) => b.mode === 'field' || b.mode === 'rail');
    if (live) this.timers(dt);
    for (const k in this.cool) this.cool[k] -= dt;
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
    L.SPINNERS.forEach((sp, i) => {
      if (this.spin[i] <= 0.5) { this.spin[i] = 0; return; }
      const before = Math.floor(this.spinAngle[i]);
      this.spinAngle[i] += this.spin[i] * dt;
      this.spin[i] *= 1 - 1.0 * dt;
      if (Math.floor(this.spinAngle[i]) === before) return;
      this.add(this.mission && this.mission.key === 'carousel' ? 1000 : 200, (sp.x1 + sp.x2) / 2, sp.y);
      this.bonus += 20;
      this.emit('tick', {});
      this.progress('carousel');
    });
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
    this.frenzy = Math.max(0, this.frenzy - dt);
    this.boost = Math.max(0, this.boost - dt);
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
    if (this.fixed.every(Boolean)) {
      this.lap++;
      this.fixed = MISSIONS.map(() => false);
    }
    this.emit('paradeEnd', {});
  }

  stepBall(b, dt) {
    if (b.mode === 'plunger') return;
    if (b.mode === 'rail') { this.stepRail(b, dt); return; }
    if (b.mode === 'ride') { this.stepRide(b, dt); return; }
    if (b.mode === 'held') {
      if ((b.held -= dt) > 0) return;
      const side = this.rng() < 0.5 ? -1 : 1;
      b.mode = 'field';
      if (b.hole in L.MIRRORS) { // もう片方の鏡から出る
        const to = b.hole === 'mirrorLow' ? 'mirrorTop' : 'mirrorLow';
        const up = to === 'mirrorLow';
        Object.assign(b, this.at(L.MIRRORS[to].x, L.MIRRORS[to].y, up ? 40 + 130 * this.rng() : 60 + 90 * this.rng(), up ? -820 : 120), { mode: 'field' });
        this.cool.mirrorLow = this.cool.mirrorTop = 6;
        this.emit('eject', { from: to });
        return;
      }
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
    for (let i = 0; i < L.TARGETS.length; i++) {
      const t = L.TARGETS[i];
      if (!t.z && Math.abs(b.x - t.x1) < 45 && Math.abs(b.y - t.y1) < 45 && this.hitSeg(b, t) > 40) this.hitTarget(i);
    }
    if (b.y < 300 || (b.y > 460 && b.y < 520)) {
      for (let i = 0; i < L.BUMPERS.length; i++) {
        const m = L.BUMPERS[i];
        if (!this.hitCircle(b, m.x, m.y, m.r, m.kick || 560)) continue;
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
      if (r.key === 'rampR') {
        this.emit('railEnd', {});
        b.rail = null;
        this.board(b);
        return;
      }
      Object.assign(b, { mode: 'field', x, y, z, vx: 0, vy: 260, rail: null });
      b.px = x;
      b.py = y;
      this.emit('railEnd', {});
      return;
    }
    [b.x, b.y, b.z] = L.railAt(r, b.s);
  }

  sensors(b) {
    if (b.toLanes) {
      if (b.y > 110 && b.vy > 0) b.toLanes = false;
      else if (b.y < 64 && b.vx > 0 && b.x > L.STOPPER.x - L.STOPPER.r - L.BALL_R) {
        Object.assign(b, { toLanes: false, x: L.STOPPER.x - L.STOPPER.r - L.BALL_R, vx: -20 - 180 * Math.sqrt(this.rng()), vy: 40 });
        this.emit('stopper', {});
      }
    }
    // 打ち出した球がレーンの高さより下に戻ったら、スキルショットは終わり
    if (this.skill >= 0 && b.vy > 0 && b.py <= 110 && b.y > 110 && b.x < 458) this.skill = -1;
    if (b.y < 130) {
      L.LANES.forEach((l, i) => {
        if ((b.py - l.y) * (b.y - l.y) > 0 || b.py === b.y || Math.abs(b.x - l.x) > 18) return;
        if (this.skill >= 0) {
          if (this.skill === i) {
            this.skillN++;
            const n = this.add(100000 * this.skillN, l.x, l.y, 'SKILL SHOT');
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
    L.SPINNERS.forEach((s, i) => {
      if (b.x <= s.x1 - 2 || b.x >= s.x2 + 2 || (b.py - s.y) * (b.y - s.y) >= 0) return;
      this.spin[i] = Math.max(this.spin[i], Math.min(26, Math.abs(b.vy) / 48));
      this.emit('spin', {});
    });
    if (b.vy < -100) {
      for (const o of L.ORBITS) {
        if (b.x > o.x1 && b.x < o.x2 && b.py > o.y && b.y <= o.y) {
          this.shot(o.key, (o.x1 + o.x2) / 2, o.y);
          b.toLanes = o.key === 'orbitL';
          if (b.toLanes) b.vy = Math.min(b.vy, -LIFT); // 弱い球も奥まで届かせる
        }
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
        this.progress('stars');
        if (this.stars.every(Boolean)) this.wish();
      });
    }
    if (b.y > 730 && b.y < 790) {
      for (const r of L.ROLLS) {
        if (Math.abs(b.x - r.x) > 18 || b.py > r.y || b.y <= r.y) continue;
        const outer = r.key.startsWith('out');
        if (!outer) { // 外レーンは点もボーナスもなし
          this.add(1000, r.x, r.y);
          this.bonus += 200;
          this.charge(6);
          this.boost = BOOST_SEC;
        }
        this.emit('roll', { key: r.key });
      }
    }
    if (b.x < 48 && b.y > L.KICKBACK.y && b.vy > 0 && this.kickback) {
      this.kickback = false;
      Object.assign(b, { x: L.KICKBACK.x, y: L.KICKBACK.y, vx: 0, vy: -1500 });
      this.emit('kickback', {});
    }
    if (b.x > 420 && b.x < 456 && b.y > L.KICKBACK.y && b.vy > 0 && this.relaunch) {
      this.relaunch = false;
      Object.assign(b, this.at(L.PLUNGER.x, L.PLUNGER.y), { mode: 'plunger' });
      this.emit('relaunch', {});
      return;
    }
    this.hole(b, 'booth', L.BOOTH);
    this.hole(b, 'haunt', L.HAUNT);
    for (const k in L.MIRRORS) this.hole(b, k, L.MIRRORS[k]);
  }

  hole(b, key, h) {
    if (b.mode !== 'field' || this.cool[key] > 0 || Math.abs(b.y - h.y) > h.r) return;
    if (Math.hypot(b.x - h.x, b.y - h.y) > h.r || Math.hypot(b.vx, b.vy) > 1500) return;
    const mirror = key in L.MIRRORS;
    Object.assign(b, this.at(h.x, h.y), { mode: 'held', hole: key, held: mirror ? 0.6 : 1.2 });
    this.skill = -1;
    this.bonus += 300;
    this.emit('hole', { key });
    if (mirror) this.enterMirror(h);
    else if (key === 'booth') this.enterBooth();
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
    this.progress('plant');
    this.cellsHit[i] = true;
    if (this.cellsHit.every(Boolean)) {
      this.cellsHit = [false, false, false];
      this.add(10000, 400, 530, 'POWER');
      if (!this.relaunch) this.emit('relaunchLit', {});
      this.relaunch = true;
    }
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
    if (left === 2 && this.multi && this.multi.super) this.relight();
    if (left === 1 && this.multi) {
      this.multi = null;
      if (this.parade > 0) this.endParade();
      this.emit('multiEnd', {});
    }
    if (left > 0) return;
    if (this.parade > 0) this.endParade();
    this.multi = null;
    const total = this.bonus * this.bonusX;
    this.score = Math.min(SCORE_MAX, this.score + total);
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
    // 次の球: ミッションの進み・お化け・ジャックポットは残し、倍率は戻す
    Object.assign(this, { bonus: 0, bonusX: 1, fieldX: 1, fieldLeft: 0, combo: 0, comboLeft: 0, hurry: 0, frenzy: 0, boost: 0, rides: 0, kickback: true, saveArmed: true,
      bumperLv: Math.max(0, this.bumperLv - 1), lanes: [false, false, false] });
    if (this.mission) this.power = Math.max(this.power, 50);
    this.serve();
  }
}
