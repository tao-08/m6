// 対戦1試合の進行。ホストの端末が試合を進め、ほかの端末は届いた状況の続きを予測して動かす。DOM と通信には依存しない。
import * as S from './sim.js';
import { botInput, createMemory } from './bot.js';

const KINDS = ['guitar', 'drum', 'special'];
const ITEM_STATES = ['belt', 'floor', 'air', 'held'];
const BADGE_STATES = ['none', 'floor', 'held'];
const EVENTS = ['deliver', 'hit', 'badge', 'special', 'order'];
const STYLES = ['delivery', 'tackle', 'badge'];
const LAST = Math.round(S.RULES.matchTime / S.DT);
export const COUNT = 180;       // 開始前の3秒
const WAIT = 600;               // 全員がそろうのを待つ上限（10秒）
const LOST = 180;               // 3秒届かなければ CPU が代わる
const MAX_PENDING = 180;        // これより先は予測しない
const HISTORY = 90;             // 出来事を送り直す長さ（欠けても届くように）

const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v, lo = -1e9, hi = 1e9) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
const int = (v, lo, hi) => Math.trunc(num(v, lo, hi));
const four = (a, f) => [0, 1, 2, 3].map((i) => f(Array.isArray(a) ? a[i] : undefined));

/** 試合の状況を小さな配列にする。stats は集計用なので送らない */
export function pack(g) {
  return [g.rng, g.tick, +g.over, g.nextId, g.bag, KINDS.indexOf(g.bagKind),
    [BADGE_STATES.indexOf(g.badge.state), g.badge.owner, r3(g.badge.x), r3(g.badge.y), g.badge.noPick],
    g.players.map((p) => [r3(p.x), r3(p.y), r3(p.fx), r3(p.fy), +p.moving, p.money, p.item?.id ?? 0, +p.manager,
      p.dashUntil, +p.dashing, p.readyAt, p.stunUntil, p.invulnUntil, p.knockUntil, r3(p.kx), r3(p.ky)]),
    g.items.map((o) => [o.id, KINDS.indexOf(o.kind), o.color, r3(o.x), r3(o.y), ITEM_STATES.indexOf(o.state), o.owner,
      r3(o.vx), r3(o.vy), r3(o.left), r3(o.tx), r3(o.ty), o.thrower ?? -1, o.noPick]),
    [KINDS.indexOf(g.order.kind), g.order.side, g.order.until]];
}

/** pack の逆。ほかの人の端末から届くので、値はすべて範囲に収める */
export function unpack(a) {
  const g = S.createGame({ bots: 0 });
  const [rng, tick, over, nextId, bag, bagKind, badge, players, items, order] = a;
  const noPick = (list) => four(list, (v) => int(v, 0, 1e6));
  const pos = (v, max) => num(v, 0, max);
  g.rng = int(rng, -2147483648, 2147483647);
  g.tick = int(tick, 0, LAST);
  g.time = Math.max(0, S.RULES.matchTime - g.tick * S.DT);
  g.over = !!over;
  g.nextId = int(nextId, 1, 1e6);
  g.bag = bag.slice(0, 4).map((c) => int(c, 0, 3));
  g.bagKind = KINDS[int(bagKind, 0, 1)];
  g.badge = { state: BADGE_STATES[int(badge[0], 0, 2)], owner: int(badge[1], -1, 3), x: pos(badge[2], S.W), y: pos(badge[3], S.H), noPick: noPick(badge[4]) };
  g.order = { kind: KINDS[int(order[0], -1, 1)] ?? null, side: int(order[1], 0, 1), until: int(order[2], 0, 1e6) };
  g.items = items.slice(0, 20).map((o) => ({
    id: int(o[0], 1, 1e6), kind: KINDS[int(o[1], 0, 2)], color: int(o[2], -1, 3), x: pos(o[3], S.W), y: pos(o[4], S.H),
    state: ITEM_STATES[int(o[5], 0, 3)], owner: int(o[6], -1, 3), vx: num(o[7], -1, 1), vy: num(o[8], -1, 1), left: num(o[9], 0, 10),
    tx: pos(o[10], S.W), ty: pos(o[11], S.H), thrower: int(o[12], -1, 3), noPick: noPick(o[13]),
  }));
  g.players.forEach((p, i) => {
    const v = players[i];
    Object.assign(p, {
      x: pos(v[0], S.W), y: pos(v[1], S.H), fx: num(v[2], -1, 1), fy: num(v[3], -1, 1), moving: !!v[4], money: int(v[5], 0, 1e6),
      manager: !!v[7], dashUntil: int(v[8], 0, 1e6), dashing: !!v[9], readyAt: int(v[10], 0, 1e6), stunUntil: int(v[11], 0, 1e6),
      invulnUntil: int(v[12], 0, 1e6), knockUntil: int(v[13], 0, 1e6), kx: num(v[14], -1, 1), ky: num(v[15], -1, 1),
    });
    const item = g.items.find((o) => o.id === v[6] && o.state === 'held' && !g.players.some((q) => q.item === o));
    p.item = item ?? null;
    if (item) item.owner = i;
  });
  g.items = g.items.filter((o) => o.state !== 'held' || g.players.some((p) => p.item === o));
  return g;
}

const cleanInput = (v) => ({ x: num(v?.[0], -1, 1), y: num(v?.[1], -1, 1), action: !!v?.[2] });

export class Session {
  /** humans = 席ごとに部員がいるか */
  constructor({ me, seed, level, humans }) {
    Object.assign(this, { me, seed, level, humans, host: -1, epoch: 0, game: null, count: COUNT, waiting: true, n: 0, waited: 0 });
    this.away = [false, false, false, false];
    this.key = Math.floor(Math.random() * 1e9); // 開き直したことを相手に伝える
    this.seq = 0;
    this.pending = [];
    this.last = four(null, () => ({ x: 0, y: 0, action: false }));
    this.off = four(null, () => ({ x: 0, y: 0 })); // 直した位置へなめらかに寄せるためのずれ
    this.log = [];
    this.eventId = 0;
    this.stamp = -Infinity;
    this.heardHost = 0;
    this.memories = four(null, () => null);
    this.peers = four(null, () => null);
  }

  get isHost() { return this.host === this.me; }

  setHost(host, epoch) {
    if (epoch <= this.epoch) return;
    this.host = host; this.epoch = epoch;
    this.stamp = -Infinity;
    this.heardHost = this.n;
    this.peers = four(null, () => null);
    this.pending = [];
    // 引き継いだ直後に全員が CPU にならないよう、聞こえたものとして数え始める
    this.since = this.n;
  }

  /** まだ試合がないホストが始める */
  begin() { this.game = S.createGame({ seed: this.seed, bots: 0 }); }

  /** 1/60秒進める。画面に出す出来事を返す */
  tick(input) {
    this.n++;
    for (const o of this.off) { o.x *= 0.85; o.y *= 0.85; }
    const mine = { x: Math.round(input.x * 100) / 100, y: Math.round(input.y * 100) / 100, action: input.action };
    if (this.isHost) return this.game ? this.tickHost(mine) : [];
    if (this.me < 0) { if (this.game) this.predict(mine); return []; } // 観戦は入力を持たない
    this.seq++;
    this.pending.push({ seq: this.seq, input: mine });
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    else if (this.game) this.predict(mine);
    return [];
  }

  tickHost(mine) {
    const inputs = [0, 1, 2, 3].map((i) => {
      if (i === this.me) return mine;
      const got = this.consume(i);
      if (this.humans[i] && !this.away[i] && this.n - (this.peers[i]?.heard ?? this.since) < LOST) return got;
      this.memories[i] ??= createMemory(this.seed + i + 1, STYLES[(i + this.seed) % 3], this.level);
      return botInput(this.game, i, this.memories[i]);
    });
    if (this.waiting) {
      this.waited++;
      if (this.waited < WAIT && [0, 1, 2, 3].some((i) => i !== this.me && this.humans[i] && !this.peers[i])) return [];
      this.waiting = false;
    }
    if (this.count > 0) { this.count--; return []; }
    if (this.game.over) return [];
    this.last = inputs;
    S.step(this.game, inputs, S.DT);
    const events = this.game.events.filter((e) => EVENTS.includes(e.type)).map((e) => ({ ...e, id: ++this.eventId, tick: this.game.tick }));
    this.log = [...this.log.filter((e) => e.tick > this.game.tick - HISTORY), ...events];
    return events;
  }

  /** i の人の入力を1つ使う。届いていなければ、向きだけ続ける */
  consume(i) {
    const p = this.peers[i];
    if (!p) return { x: 0, y: 0, action: false };
    // 1秒間ずっと残っている分は遅れなので、まとめて詰める
    if (this.n % 60 === 0) { p.skip = Math.max(0, p.low - 1); p.low = Infinity; }
    let action = false;
    for (let k = 0; k < (p.skip > 0 ? 2 : 1) && p.buf.length; k++) {
      const next = p.buf.shift();
      if (k) p.skip--;
      p.ack = next.seq; p.x = next.input.x; p.y = next.input.y;
      action ||= next.input.action;
    }
    p.low = Math.min(p.low, p.buf.length);
    return { x: p.x, y: p.y, action };
  }

  /** ホストの続きを手元で進める。終わりだけはホストの知らせを待つ */
  predict(mine) {
    if (this.waiting) return;
    if (this.count > 0) { this.count--; return; }
    if (this.game.over || this.game.tick >= LAST - 1) return;
    S.step(this.game, this.last.map((v, i) => (i === this.me ? mine : { x: v.x, y: v.y, action: false })), S.DT);
  }

  /** 相手へ送る中身。relay = サーバー経由（間隔が長いので、入力を多めに入れる） */
  packet(relay = false) {
    if (this.isHost) {
      if (!this.game) return null;
      return { t: 's', e: this.epoch, w: +this.waiting, c: this.count, g: pack(this.game), a: this.peers.map((p) => p?.ack ?? -1),
        i: this.last.map((v) => [r3(v.x), r3(v.y)]), v: this.log.map((e) => [e.id, EVENTS.indexOf(e.type), e.player ?? e.victim ?? -1, e.by ?? -1, r3(e.x ?? 0), r3(e.y ?? 0), e.amount ?? 0, e.tick]) };
    }
    const list = this.pending.slice(relay ? -90 : -12);
    return { t: 'i', e: this.epoch, k: this.key, n: this.seq, l: list.map((p) => [p.input.x, p.input.y, +p.input.action]) };
  }

  /** 届いた中身を反映する。画面に出す出来事を返す。壊れたものは捨てる */
  receive(from, msg) {
    try {
      if (msg?.e !== this.epoch) return [];
      if (msg.t === 'i' && this.isHost) this.receiveInput(from, msg);
      else if (msg.t === 's' && !this.isHost && from === this.host) return this.receiveState(msg);
    } catch { /* 形の違うデータ */ }
    return [];
  }

  receiveInput(from, msg) {
    if (!Array.isArray(msg.l) || !Number.isSafeInteger(msg.n)) return;
    let p = this.peers[from];
    const list = msg.l.slice(-90);
    if (!p || p.key !== msg.k) p = this.peers[from] = { key: msg.k, ack: msg.n - 2, buf: [], x: 0, y: 0, low: Infinity, skip: 0, heard: 0 };
    p.heard = this.n;
    let tail = p.buf.length ? p.buf[p.buf.length - 1].seq : p.ack;
    list.forEach((v, j) => {
      const seq = msg.n - list.length + 1 + j;
      if (seq > tail && p.buf.length < 200) { p.buf.push({ seq, input: cleanInput(v) }); tail = seq; }
    });
  }

  receiveState(msg) {
    const game = unpack(msg.g), count = int(msg.c, 0, COUNT), stamp = game.tick - count;
    if (stamp < this.stamp) return []; // 追い越された古い状況
    this.stamp = stamp;
    this.heardHost = this.n;
    const before = this.game?.players.map((p, i) => ({ x: p.x + this.off[i].x, y: p.y + this.off[i].y }));
    const ack = int(msg.a?.[this.me], -1, 1e9);
    this.game = game; this.count = count; this.waiting = !!msg.w;
    this.last = four(msg.i, cleanInput);
    this.pending = this.pending.filter((p) => p.seq > ack);
    for (const p of this.pending) this.predict(p.input);
    if (before) this.off = before.map((b, i) => {
      const x = b.x - this.game.players[i].x, y = b.y - this.game.players[i].y;
      return Math.hypot(x, y) > 2 ? { x: 0, y: 0 } : { x, y };
    });
    const events = msg.v.slice(-40).map((e) => ({ id: int(e[0], 0, 1e6), type: EVENTS[int(e[1], 0, EVENTS.length - 1)], player: int(e[2], -1, 3), victim: int(e[2], -1, 3),
      by: int(e[3], -1, 3), x: num(e[4], 0, S.W), y: num(e[5], 0, S.H), amount: int(e[6], 0, 1e4), tick: int(e[7], 0, LAST) }))
      .filter((e) => e.id > this.eventId && (e.type !== 'deliver' || e.player >= 0));
    if (events.length) this.eventId = events[events.length - 1].id;
    this.log = events;
    return events;
  }
}
