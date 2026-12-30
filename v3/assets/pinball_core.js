/* =====================================================================
 *  assets/pinball_core.js — アビスダイバー（pinball.php）の盤面・物理・ルール
 * =====================================================================
 *  DOM を使わないので node でも動く（tests/pinball.test.js）。描画と操作は pinball.js。
 *  座標は 400 × 720（x は右、y は下が正）。1 回の step は STEP 秒で、球は 1 step に最大でも半径の半分しか
 *  進まないので、壁をすり抜けない。
 *  起きたことは events に積む（描画側が音と演出にして空にする）。
 * ===================================================================== */
(function (root) {
  'use strict';

  const W = 400;
  const H = 720;
  const STEP = 1 / 480;
  const BALL_R = 9;
  const GRAVITY = 820;
  const MAX_SPEED = 1700;
  const FLIP_UP_SPEED = 19;   // rad/s
  const FLIP_DOWN_SPEED = 13;
  const PLUNGER_X = 373;
  const PLUNGER_Y = 661;
  const SAVE_SEC = 12;        // 打ち出してから球が戻ってくる秒数
  const BALLS = 3;
  const MAX_BALLS = 5;
  const FUEL_MAX = 100;
  const FUEL_DRAIN = 0.7;          // 1 秒あたり
  const FUEL_DRAIN_MISSION = 1.3;

  /* ---------- 盤面 ---------- */
  const walls = [];
  const line = (pts, opt) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      walls.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], r: 3, e: 0.42, ...opt });
    }
  };
  // 外周（左の壁 → 上の丸み → 右の壁）
  const arc = [];
  for (let i = 0; i <= 32; i++) {
    const a = Math.PI + (Math.PI * i) / 32;
    arc.push([200 + 188 * Math.cos(a), 192 + 186 * Math.sin(a)]);
  }
  line([[12, 760], [12, 192]]);
  line(arc);
  line([[388, 192], [388, 672], [358, 672]]);
  line([[358, 760], [358, 250]]);
  // 打ち出しレーンの出口（落ちてくる球だけ止める一方通行）
  walls.push({ x1: 358, y1: 250, x2: 388, y2: 222, r: 3, e: 0.3, oneway: true, gate: true });
  // 左右の外レーン・内レーンの仕切り
  line([[44, 520], [44, 598], [108, 641]]);
  line([[326, 520], [326, 598], [262, 641]]);
  // スリングショット（斜めの辺は弾く）。下の角と仕切りの間は球が通れる幅を空ける
  line([[104, 600], [72, 578], [72, 530]]);
  line([[72, 530], [104, 600]], { kick: 430, sling: 0 });
  line([[266, 600], [298, 578], [298, 530]]);
  line([[298, 530], [266, 600]], { kick: 430, sling: 1 });
  // 上のレーンの仕切り
  for (const x of [125, 167, 209, 251]) line([[x, 68], [x, 104]], { r: 4, e: 0.5 });
  // 左右の周回レーンの内側
  line([[60, 150], [60, 252]], { r: 5 });
  line([[316, 150], [316, 252]], { r: 5 });
  // 宝の的の上下（裏に球が入らないように）
  line([[12, 296], [40, 310]]);
  line([[40, 412], [12, 428]]);

  const DROPS = [0, 1, 2].map((i) => ({ x1: 40, y1: 313 + i * 34, x2: 40, y2: 341 + i * 34, r: 4, e: 0.35 }));
  const FUELS = [0, 1, 2].map((i) => ({ x1: 354, y1: 352 + i * 36, x2: 354, y2: 376 + i * 36, r: 4, e: 0.6 }));
  const BUMPERS = [{ x: 128, y: 196, r: 23 }, { x: 248, y: 196, r: 23 }, { x: 188, y: 262, r: 23 }];
  const KRAKEN = { x: 188, y: 143, r: 21 };
  const HATCH = { x: 188, y: 368, r: 15 };
  const LANES = [{ x: 146, y: 88 }, { x: 188, y: 88 }, { x: 230, y: 88 }];
  const SPINNER = { x1: 14, x2: 56, y: 214 };
  const ORBITS = [{ x1: 14, x2: 56, y: 170 }, { x1: 320, x2: 386, y: 170 }];
  const FLIPPERS = [
    { x: 108, y: 642, len: 62, rest: 0.50, up: -0.52 },
    { x: 262, y: 642, len: 62, rest: Math.PI - 0.50, up: Math.PI + 0.52 },
  ];
  const FLIP_R = 7;

  /* ---------- 任務 ---------- */
  const MISSIONS = [
    { key: 'jelly', name: 'クラゲ討伐', icon: '🪼', goal: 15 },
    { key: 'treasure', name: '沈没船の宝', icon: '💰', goal: 6 },
    { key: 'whirl', name: '渦潮', icon: '🌀', goal: 20 },
    { key: 'trench', name: '海溝降下', icon: '⬇️', goal: 4 },
    { key: 'kraken', name: 'クラーケン', icon: '🐙', goal: 6 },
  ];

  class Table {
    constructor(rng) {
      this.rng = rng || Math.random;
      this.events = [];
      this.score = 0;
      this.ballsLeft = BALLS;
      this.fuel = FUEL_MAX;
      this.done = 0;        // 成功した任務の数（全周の合計）
      this.round = 0;       // 5 任務を何周したか
      this.next = 0;        // 次の任務の番号
      this.mission = null;  // {key, name, icon, goal, count}
      this.flippers = FLIPPERS.map((f) => ({ ...f, a: f.rest, w: 0, on: false }));
      this.drops = [true, true, true];
      this.lanes = [false, false, false];
      this.spin = 0;        // スピナーの残りの回転速度（回転/秒）
      this.spinAngle = 0;
      this.balls = [];
      this.hatchCool = 0;
      this.over = false;
      this.time = 0;
      this.saveLeft = 0;
      this.saveArmed = true;
      this.serve();
    }

    emit(type, data) { this.events.push({ type, ...data }); }

    get mult() { return Math.min(5, 1 + Math.floor(this.done / 2)); }
    get dark() { return this.fuel <= 0; }

    add(points, x, y) {
      const n = points * this.mult * (this.dark ? 0.5 : 1);
      this.score += n;
      if (x !== undefined) this.emit('score', { x, y, n });
    }

    /** 打ち出し位置に球を置く */
    serve() {
      this.balls.push({ x: PLUNGER_X, y: PLUNGER_Y, vx: 0, vy: 0, plunger: true, held: 0, still: 0, px: PLUNGER_X, py: PLUNGER_Y });
    }

    get waiting() { return this.balls.find((b) => b.plunger) || null; }

    launch(power) {
      const b = this.waiting;
      if (!b || this.over) return false;
      const p = Math.min(1, Math.max(0, power));
      b.plunger = false;
      b.vy = -(1080 + 420 * p);
      b.vx = 0;
      this.emit('launch', { power: p });
      if (this.saveArmed) {
        this.saveLeft = SAVE_SEC;
        this.saveArmed = false;
      }
      return true;
    }

    flip(side, on) {
      const f = this.flippers[side];
      if (f.on === on) return;
      f.on = on;
      if (on) {
        this.emit('flip', { side });
        // 上のレーンの点灯はフリッパーで左右に回せる
        this.lanes = side === 0
          ? [this.lanes[1], this.lanes[2], this.lanes[0]]
          : [this.lanes[2], this.lanes[0], this.lanes[1]];
      }
    }

    refuel(n) {
      const was = this.dark;
      this.fuel = Math.min(FUEL_MAX, this.fuel + n);
      if (was && this.fuel > 0) this.emit('power', {});
    }

    startMission() {
      if (this.mission || this.dark) return false;
      const m = MISSIONS[this.next];
      this.mission = { ...m, goal: Math.round(m.goal * (1 + 0.5 * this.round)), count: 0 };
      if (m.key === 'treasure') this.drops = [true, true, true];
      this.emit('mission', { name: m.name, icon: m.icon });
      return true;
    }

    progress(key) {
      const m = this.mission;
      if (!m || m.key !== key) return;
      m.count++;
      if (m.count < m.goal) return;
      this.mission = null;
      this.done++;
      this.add(25000);
      this.refuel(35);
      this.emit('complete', { name: m.name });
      this.next = (this.next + 1) % MISSIONS.length;
      if (this.next === 0) { // 全部成功: 3 球同時と球の追加
        this.round++;
        this.add(100000);
        this.ballsLeft = Math.min(MAX_BALLS, this.ballsLeft + 1);
        this.saveLeft = SAVE_SEC * 2;
        for (let i = 0; i < 2; i++) {
          this.balls.push({ x: HATCH.x, y: HATCH.y, vx: (i ? 1 : -1) * 320, vy: -260, plunger: false, held: 0, still: 0, px: HATCH.x, py: HATCH.y });
        }
        this.hatchCool = 2;
        this.emit('multiball', {});
      }
    }

    /* ---------- 1 step ---------- */
    step() {
      if (this.over) return;
      const dt = STEP;
      this.time += dt;
      const playing = this.balls.some((b) => !b.plunger && !b.held);
      if (playing) {
        if (this.saveLeft > 0) this.saveLeft = Math.max(0, this.saveLeft - dt);
        const before = this.fuel;
        this.fuel = Math.max(0, this.fuel - (this.mission ? FUEL_DRAIN_MISSION : FUEL_DRAIN) * dt);
        if (before > 0 && this.fuel === 0) {
          if (this.mission) this.emit('fail', { name: this.mission.name });
          this.mission = null;
          this.emit('dark', {});
        }
      }
      if (this.hatchCool > 0) this.hatchCool -= dt;
      for (const f of this.flippers) {
        const target = f.on ? f.up : f.rest;
        const dir = Math.sign(target - f.a);
        const speed = f.on ? FLIP_UP_SPEED : FLIP_DOWN_SPEED;
        const move = Math.min(Math.abs(target - f.a), speed * dt) * dir;
        f.a += move;
        f.w = move / dt;
      }
      if (this.spin > 0.4) {
        const before = Math.floor(this.spinAngle);
        this.spinAngle += this.spin * dt;
        this.spin *= 1 - 1.1 * dt;
        if (Math.floor(this.spinAngle) > before) {
          this.add(100);
          this.emit('tick', {});
          this.progress('whirl');
        }
      } else {
        this.spin = 0;
      }
      for (const b of [...this.balls]) this.stepBall(b, dt);
      this.collideBalls();
    }

    stepBall(b, dt) {
      if (b.plunger) return;
      if (b.held > 0) {
        b.held -= dt;
        if (b.held <= 0) {
          b.held = 0;
          b.vx = -150 - 90 * this.rng();
          b.vy = 260;
          this.hatchCool = 1;
          this.emit('eject', {});
        }
        return;
      }
      b.vy += GRAVITY * dt;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > MAX_SPEED) {
        b.vx *= MAX_SPEED / speed;
        b.vy *= MAX_SPEED / speed;
      }
      b.px = b.x;
      b.py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      for (const w of walls) this.hitSeg(b, w);
      for (let i = 0; i < 3; i++) {
        if (this.drops[i] && this.hitSeg(b, DROPS[i]) > 40) this.hitDrop(i);
        if (this.hitSeg(b, FUELS[i]) > 40) {
          this.refuel(9);
          this.add(300, FUELS[i].x1 - 14, FUELS[i].y1 + 12);
          this.emit('fuel', { i });
        }
      }
      for (let i = 0; i < 3; i++) {
        const m = BUMPERS[i];
        if (this.hitCircle(b, m.x, m.y, m.r, 0.5, 520)) {
          this.add(500, m.x, m.y - m.r);
          this.emit('bumper', { i });
          this.progress('jelly');
        }
      }
      if (this.mission && this.mission.key === 'kraken' && this.hitCircle(b, KRAKEN.x, KRAKEN.y, KRAKEN.r, 0.6, 480)) {
        this.add(3000, KRAKEN.x, KRAKEN.y - 26);
        this.emit('kraken', {});
        this.progress('kraken');
      }
      for (const f of this.flippers) this.hitFlipper(b, f);
      this.sensors(b);

      // 打ち出しが弱くてレーンに落ちてきた球は、打ち出し位置に戻す
      if (b.x > 358 && b.y > 655 && Math.abs(b.vy) < 60) {
        Object.assign(b, { x: PLUNGER_X, y: PLUNGER_Y, vx: 0, vy: 0, plunger: true });
        return;
      }
      // 引っかかって止まった球は少し弾く（フリッパーで抱えている間は除く）
      const cradle = (this.flippers[0].on || this.flippers[1].on) && b.y > 590;
      b.still = Math.hypot(b.vx, b.vy) < 14 && !cradle ? b.still + dt : 0;
      if (b.still > 1.5) {
        b.vx = (this.rng() - 0.5) * 260;
        b.vy = -260;
        b.still = 0;
      }
      if (b.y > H + 20) this.drain(b);
    }

    /** 線分との衝突。当たったら、ぶつかる向きの速さを返す */
    hitSeg(b, w) {
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const t = Math.min(1, Math.max(0, ((b.x - w.x1) * dx + (b.y - w.y1) * dy) / (dx * dx + dy * dy)));
      let nx = b.x - (w.x1 + dx * t);
      let ny = b.y - (w.y1 + dy * t);
      const min = BALL_R + w.r;
      const d2 = nx * nx + ny * ny;
      if (d2 >= min * min || d2 === 0) return 0;
      const d = Math.sqrt(d2);
      nx /= d;
      ny /= d;
      if (w.oneway) { // 上から落ちてきた球だけ止める
        const above = (p) => (p.x - w.x1) * dy - (p.y - w.y1) * dx > 0;
        if (!above({ x: b.px, y: b.py })) return 0;
      }
      b.x += nx * (min - d);
      b.y += ny * (min - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return 0;
      b.vx -= (1 + w.e) * vn * nx;
      b.vy -= (1 + w.e) * vn * ny;
      if (w.kick && -vn > 90) {
        b.vx += nx * w.kick;
        b.vy += ny * w.kick;
        this.add(100);
        this.emit('sling', { i: w.sling });
      } else if (-vn > 220) {
        this.emit('wall', { v: -vn });
      }
      return -vn;
    }

    hitCircle(b, x, y, r, e, kick) {
      let nx = b.x - x;
      let ny = b.y - y;
      const min = BALL_R + r;
      const d2 = nx * nx + ny * ny;
      if (d2 >= min * min || d2 === 0) return false;
      const d = Math.sqrt(d2);
      nx /= d;
      ny /= d;
      b.x = x + nx * min;
      b.y = y + ny * min;
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return false;
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      const out = b.vx * nx + b.vy * ny;
      if (out < kick) {
        b.vx += nx * (kick - out);
        b.vy += ny * (kick - out);
      }
      return true;
    }

    /** フリッパー: 当たった点の動く速さを足して打ち返す */
    hitFlipper(b, f) {
      const dx = Math.cos(f.a) * f.len;
      const dy = Math.sin(f.a) * f.len;
      const t = Math.min(1, Math.max(0, ((b.x - f.x) * dx + (b.y - f.y) * dy) / (f.len * f.len)));
      const cx = f.x + dx * t;
      const cy = f.y + dy * t;
      let nx = b.x - cx;
      let ny = b.y - cy;
      const min = BALL_R + FLIP_R - 2 * t; // 先は少し細い
      const d2 = nx * nx + ny * ny;
      if (d2 >= min * min || d2 === 0) return;
      const d = Math.sqrt(d2);
      nx /= d;
      ny /= d;
      b.x = cx + nx * min;
      b.y = cy + ny * min;
      const sx = -f.w * (cy - f.y);
      const sy = f.w * (cx - f.x);
      const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
      if (vn >= 0) return;
      const e = f.w === 0 ? 0.25 : 0.4;
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
    }

    hitDrop(i) {
      this.drops[i] = false;
      this.add(1000, 56, DROPS[i].y1 + 14);
      this.emit('drop', { i });
      this.progress('treasure');
      if (!this.drops.some(Boolean)) {
        this.add(5000, 70, 355);
        this.emit('bank', {});
        this.drops = [true, true, true];
      }
    }

    sensors(b) {
      for (let i = 0; i < 3; i++) {
        const l = LANES[i];
        if ((b.py - l.y) * (b.y - l.y) <= 0 && b.py !== b.y && Math.abs(b.x - l.x) < 17 && !this.lanes[i]) {
          this.lanes[i] = true;
          this.add(500, l.x, l.y);
          this.emit('lane', { i });
          if (this.lanes.every(Boolean)) {
            this.lanes = [false, false, false];
            this.refuel(40);
            this.add(3000, 188, 60);
            this.emit('lanes', {});
          }
        }
      }
      if (b.x >= SPINNER.x1 && b.x <= SPINNER.x2 && (b.py - SPINNER.y) * (b.y - SPINNER.y) < 0) {
        this.spin = Math.max(this.spin, Math.min(22, Math.abs(b.vy) / 45));
      }
      for (const o of ORBITS) { // 下から上へ抜けたときだけ数える
        if (b.x >= o.x1 && b.x <= o.x2 && b.py > o.y && b.y <= o.y && b.vy < -120) {
          // 打ち出した直後の右の通り抜けは数えない
          if (o.x1 > 300 && b.x > 358) continue;
          this.add(2000, (o.x1 + o.x2) / 2, o.y);
          this.emit('orbit', {});
          this.progress('trench');
        }
      }
      if (this.hatchCool <= 0 && Math.hypot(b.x - HATCH.x, b.y - HATCH.y) < HATCH.r && Math.hypot(b.vx, b.vy) < 1000) {
        Object.assign(b, { x: HATCH.x, y: HATCH.y, vx: 0, vy: 0, held: 1.3 });
        this.add(1000, HATCH.x, HATCH.y - 24);
        this.emit('hatch', {});
        this.startMission();
      }
    }

    collideBalls() {
      for (let i = 0; i < this.balls.length; i++) {
        for (let j = i + 1; j < this.balls.length; j++) {
          const a = this.balls[i];
          const b = this.balls[j];
          if (a.plunger || b.plunger || a.held || b.held) continue;
          let nx = b.x - a.x;
          let ny = b.y - a.y;
          const d = Math.hypot(nx, ny);
          if (d >= BALL_R * 2 || d === 0) continue;
          nx /= d;
          ny /= d;
          const push = (BALL_R * 2 - d) / 2;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv >= 0) continue;
          a.vx += rv * nx; a.vy += rv * ny;
          b.vx -= rv * nx; b.vy -= rv * ny;
        }
      }
    }

    drain(b) {
      this.balls.splice(this.balls.indexOf(b), 1);
      if (this.saveLeft > 0) {
        this.serve();
        this.emit('save', {});
        return;
      }
      if (this.balls.length) return;
      this.emit('drain', {});
      this.ballsLeft--;
      if (this.ballsLeft <= 0) {
        this.over = true;
        this.mission = null;
        this.emit('over', {});
        return;
      }
      this.saveArmed = true;
      this.refuel(Math.max(0, 60 - this.fuel)); // 次の球は燃料 60 以上で始める
      this.lanes = [false, false, false];
      this.serve();
    }
  }

  const Pinball = {
    W, H, STEP, BALL_R, FUEL_MAX, walls, DROPS, FUELS, BUMPERS, KRAKEN, HATCH, LANES, SPINNER, ORBITS, FLIP_R, MISSIONS, Table,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Pinball;
  else root.Pinball = Pinball;
})(this);
