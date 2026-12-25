// 通信対戦の同期。端末ごとに1つ持つ。DOM・WebRTC・実時間に依存させず、送る手段と時刻は外から渡す
//
// ・自分のキャラ(と受け持ちの CPU)は手元で計算し、ほかの人は届いた状態を少し遅らせて滑らかに動かす
// ・当たりは撃った側の画面で決めて相手に知らせ、体力を減らすのは相手の端末
// ・塗りは「時刻×席」の新しい方を残す。届く順が違っても全員の床が同じになる
// ・どの端末でも自分は players[0]・チーム1。席 s の人は手元の番号 s ^ 自分の席 で、チーム2の端末は
//   世界を180度回して持つ(ステージは点対称)。通信に載せるのは回す前の座標・席・チーム
import * as S from './sim.js';
import { packGrid } from './watch.js';

const LAYER = S.NX * S.NZ, MS = S.DT * 1000;
const EVERY = 3;      // 何刻みごとに送るか(20Hz)。通信量はほぼ回数で決まる
const REPEAT = 2;     // 欠けに備え、直前の分も一緒に送る数
const SILENT = 3000;  // これだけ届かない人は抜けたとみなし、CPU が引き継ぐ(ms)
const READY = 8000;   // 全員がそろうのを待つ長さ
const SETTLE = 1500;  // 終わりに、残りの塗りが届くのを待つ長さ
const WIDTH = 9;      // 1人分の Int16 の数
// 出来事を名前なしの並びで送る。順番は両端で同じ
const FIELDS = { shot: ['by', 'x', 'y', 'z', 'yaw', 'pitch', 'beat', 'charge', 'ex', 'ey', 'ez'], down: ['by', 'target', 'x', 'y', 'z'], claim: ['by', 'target', 'amount'] };
const KINDS = Object.keys(FIELDS);
const pack = (e) => { const a = [KINDS.indexOf(e.type), ...FIELDS[e.type].map((k) => e[k] ?? null)]; while (a.at(-1) === null) a.pop(); return a; };
const unpack = ([kind, ...v]) => { const e = { type: KINDS[kind] }; FIELDS[e.type].forEach((k, i) => { if (v[i] != null) e[k] = v[i]; }); return e; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a, b, k) => a + (b - a) * k;
const round = (v) => Math.round(v * 100) / 100;

/**
 * seats: [{ seat, weapon, human }] を4席分。send(席, 送る物, 確実に届けるか)。送る物は文字列か ArrayBuffer
 * match は何試合目か。前の試合の遅れて届いた分を捨てるのに使う
 */
export function createSync({ seat, seats, stage, seed, match, send }) {
  const flip = seat >= 2, sign = flip ? -1 : 1, turn = flip ? Math.PI : 0;
  const local = (s) => s ^ seat, cell = (i) => (flip ? (i < LAYER ? LAYER : LAYER * 3) - 1 - i : i), side = (t) => (flip ? 3 - t : t);
  const weapon = (s) => seats.find((o) => o.seat === s).weapon;
  const humans = seats.filter((o) => o.human).map((o) => o.seat).sort();
  const state = S.createMatch({ seed, stage, home: seat & 1, weapons: [0, 1, 2, 3].map((i) => weapon(local(i))) });
  const CELLS = state.grid.length, stamps = new Uint32Array(CELLS);
  const peers = new Map(humans.filter((s) => s !== seat).map((s) => [s, {
    seat: s, open: false, heard: -Infinity, ready: false, best: [], frames: [], late: [], delay: 4, queue: [], sent: 0, got: 0, need: null, dumped: -Infinity,
  }]));
  let t0 = null, go = null, tick = 0, since = null, beat = -Infinity, last = null, clock = 0;
  let marks = [], events = [], claims = [], past = [];
  let shots = [], shotId = 0; // 観戦者に見せる、直近の撃った出来事

  const net = state.net = {
    owned: [true, false, false, false], by: 0, settled: false,
    mark(i, team) {
      const key = tick * 4 + local(net.by);
      if (key < stamps[i]) return false;
      stamps[i] = key;
      const end = marks.at(-1);
      if (end && end.tick === tick && end.by === net.by && end.team === team) end.cells.push(cell(i));
      else marks.push({ tick, by: net.by, team, cells: [cell(i)] });
      return true;
    },
  };

  // ---------- 送る ----------
  function post(p, data, safe) {
    if (!p.open) return;
    if (safe) p.sent++;
    send(p.seat, data, safe);
  }
  const say = (p, o, safe) => post(p, JSON.stringify({ m: match, ...o }), safe);
  const all = (fn) => { for (const p of peers.values()) fn(p); };

  function packFrames() {
    const own = [0, 1, 2, 3].filter((i) => net.owned[i]);
    const one = [tick, own.length];
    for (const i of own) {
      const p = state.players[i];
      const flags = +p.alive | p.dive << 1 | p.submerged << 2 | p.grounded << 3 | (p.invuln > 0) << 4;
      one.push(local(i), p.x * 500 * sign, p.y * 500, p.z * 500 * sign, p.vx * 500 * sign, p.vz * 500 * sign,
        wrap(p.yaw + turn) * 5000, Math.ceil(p.hp) | flags << 7, Math.round((p.pitch + 1.5) * 40) << 8 | Math.round((p.charge || p.windup) * 100));
    }
    past.push(one);
    if (past.length > REPEAT) past.shift();
    return Int16Array.from([1, match & 0x7fff, past.length, ...past.flat()]).buffer;
  }
  // 弾などの出来事と塗りを1通にまとめる。小包ごとの見出しが中身より大きいので、数を減らすほうが効く
  // [2, 試合, 出来事の長さ](各2バイト) 出来事(JSON) (時刻2, 席<<2|チーム1, 帯の数2, 始まり2, 長さ1, (前の帯の1段下からのずれ1, 長さ1)…)…
  function packNews() {
    const list = new TextEncoder().encode(events.length ? JSON.stringify(events) : '');
    const out = [2, 0, match & 255, match >> 8 & 127, list.length & 255, list.length >> 8, ...list];
    for (const { tick: at, by, team, cells } of marks) {
      cells.sort((a, b) => a - b);
      const runs = [];
      for (const c of cells) {
        const end = runs.at(-1);
        if (end && c < end[0] + end[1]) continue;
        if (end && c === end[0] + end[1] && end[1] < 255) end[1]++; else runs.push([c, 1]);
      }
      out.push(at & 255, at >> 8, local(by) << 2 | side(team), runs.length & 255, runs.length >> 8, runs[0][0] & 255, runs[0][0] >> 8, runs[0][1]);
      for (let k = 1; k < runs.length; k++) {
        const d = runs[k][0] - runs[k - 1][0] - S.NX + 127;
        if (d >= 0 && d < 255) out.push(d, runs[k][1]); else out.push(255, runs[k][0] & 255, runs[k][0] >> 8, runs[k][1]);
      }
    }
    return Uint8Array.from(out).buffer;
  }
  // 途中から入った人へ、床をまるごと渡す
  function dump(p) {
    const size = 4096;
    for (let from = 0; from < CELLS; from += size) {
      const out = new Uint32Array(size + 2);
      out[0] = 3 | (match & 0x7fff) << 16; out[1] = from;
      for (let k = 0; k < size; k++) { const i = cell(from + k); out[k + 2] = stamps[i] * 4 + (state.grid[i] && side(state.grid[i])); }
      post(p, out.buffer, true);
    }
  }

  // ---------- 受け取る ----------
  function paint(at, c, team) {
    const i = cell(c);
    if (at < stamps[i]) return;
    stamps[i] = at;
    S.paintCell(state, i, side(team));
  }
  function readFrames(p, a) {
    let o = 3, newest = 0;
    for (let k = 0; k < a[2]; k++) {
      const at = a[o], n = a[o + 1], who = {};
      o += 2;
      for (let j = 0; j < n; j++, o += WIDTH) who[a[o]] = a.subarray(o, o + WIDTH);
      newest = Math.max(newest, at);
      if (p.frames.some((f) => f.tick === at)) continue;
      p.frames.push({ tick: at, who });
    }
    p.frames.sort((x, y) => x.tick - y.tick);
    if (p.frames.length > 40) p.frames.splice(0, p.frames.length - 40);
    if (t0 === null) return;
    p.late.push((clock - t0) / MS - newest);
    if (p.late.length > 90) p.late.shift();
  }
  function readNews(p, a) {
    const two = () => a[o++] | a[o++] << 8;
    let o = 4;
    const size = two();
    if (size) for (const [at, ...e] of JSON.parse(new TextDecoder().decode(a.subarray(o, o + size)))) {
      const event = unpack(e);
      if (event.type === 'claim') claims.push(event); else p.queue.push({ tick: at, event });
    }
    o += size;
    while (o < a.length) {
      const at = two(), who = a[o++], n = two(), runs = [two(), a[o++]];
      for (let k = 1; k < n; k++) {
        const d = a[o++];
        runs.push(d === 255 ? two() : runs.at(-2) + S.NX - 127 + d, a[o++]);
      }
      p.queue.push({ tick: at, key: at * 4 + (who >> 2), team: who & 3, runs });
    }
  }
  function receive(from, data, now) {
    const p = peers.get(from);
    if (!p) return;
    clock = now;
    if (typeof data === 'string') {
      const d = JSON.parse(data);
      if (d.m !== match) return;
      p.heard = now;
      if (d.k === 'ping') say(p, { k: 'pong', t: d.t, u: now }, false);
      else if (d.k === 'pong') {
        // 往復が一番短かった回の時計の差が、一番正しい
        p.best.push({ rtt: now - d.t, off: d.u - (d.t + now) / 2 });
        if (p.best.length > 20) p.best.shift();
      } else if (d.k === 'ready') {
        p.ready = true;
        if (t0 !== null) {
          say(p, { k: 'go', t0 }, false);
          if (tick > 120 && now - p.dumped > 5000) { p.dumped = now; dump(p); }
        }
      } else if (d.k === 'go') go ??= { p, t0: d.t0 };
      else if (d.k === 'done') p.need = d.n;
      return;
    }
    const head = new Uint8Array(data);
    if ((head[2] | head[3] << 8) === (match & 0x7fff) && head[0] === 2) { p.heard = now; p.got++; readNews(p, head); return; }
    if (head[0] === 2) return;
    const a = new Int16Array(data);
    if (a[1] !== (match & 0x7fff)) return;
    p.heard = now;
    if (a[0] === 1) readFrames(p, a);
    else if (a[0] === 3) { p.got++; const b = new Uint32Array(data); for (let k = 2; k < b.length; k++) if (b[k] >> 2) paint(b[k] >> 2, b[1] + k - 2, b[k] & 3); }
  }

  // ---------- 始まる前 ----------
  const offset = (p) => p.best.reduce((a, b) => (b.rtt < a.rtt ? b : a)).off;
  /** 始まるまで毎コマ呼ぶ。始まったら true */
  function wait(now) {
    clock = now;
    since ??= now;
    if (t0 !== null) return true;
    if (now - beat > 250) {
      beat = now;
      all((p) => { say(p, { k: 'ping', t: now }, false); say(p, { k: 'ready' }, false); });
    }
    if (go && go.p.best.length > 2) t0 = go.t0 - offset(go.p);
    else if (!go) {
      const list = [...peers.values()], late = now - since > READY;
      // 合図を出すのは一番若い席の人。その人がつながらなければ次の人
      const first = list.every((p) => p.seat > seat || (late && !p.ready));
      if (first && (late || list.every((p) => p.ready))) { t0 = now + 600; all((p) => say(p, { k: 'go', t0 }, false)); }
    }
    if (t0 !== null) all((p) => { p.heard = p.ready ? now : -Infinity; });
    return t0 !== null;
  }

  // ---------- 試合中 ----------
  const here = (s) => s === seat || (peers.get(s)?.open && clock - peers.get(s).heard < SILENT);
  // その席を動かしている人。本人がいなければ、残った人の中で一番若い席
  const keeper = (s) => (here(s) && humans.includes(s) ? s : humans.find(here));

  function follow(i, from) {
    const p = state.players[i], who = local(i), f = from.frames;
    p.px = p.x; p.py = p.y; p.pz = p.z;
    p.sinceShot += S.DT; p.sinceHurt += S.DT;
    const at = tick - from.delay;
    let a = null, b = null;
    for (const o of f) { if (!o.who[who]) continue; if (o.tick <= at) a = o; else { b = o; break; } }
    a ??= b;
    if (!a) return;
    const u = a.who[who], v = (b ?? a).who[who];
    // 途切れたら、0.1秒だけ今の速さで進めて待つ
    const k = b && b !== a ? (at - a.tick) / (b.tick - a.tick) : 0, ahead = b ? 0 : Math.min(6, Math.max(0, at - a.tick)) * S.DT;
    const flags = u[7] >> 7, hp = u[7] & 127, was = p.alive;
    p.alive = !!(flags & 1); p.dive = !!(flags & 2); p.submerged = !!(flags & 4); p.grounded = !!(flags & 8); p.invuln = flags & 16 ? 1 : 0;
    p.x = mix(u[1], v[1], k) / 500 * sign; p.y = mix(u[2], v[2], k) / 500; p.z = mix(u[3], v[3], k) / 500 * sign;
    p.vx = u[4] / 500 * sign; p.vz = u[5] / 500 * sign;
    p.x += p.vx * ahead; p.z += p.vz * ahead;
    p.yaw = u[6] / 5000 + wrap((v[6] - u[6]) / 5000) * k + turn;
    p.pitch = (u[8] >> 8) / 40 - 1.5;
    const power = (u[8] & 255) / 100;
    if (p.weapon === 'keys') p.charge = power; else if (p.weapon === 'drum') p.windup = power;
    if (hp < p.hp - 3) p.sinceHurt = 0;
    p.hp = hp;
    if (was !== p.alive || Math.hypot(p.x - p.px, p.z - p.pz) > 2) { p.px = p.x; p.py = p.y; p.pz = p.z; }
  }

  function outgoing(e) {
    const o = { ...e };
    for (const k of ['by', 'target']) if (k in o) o[k] = local(o[k]);
    for (const k of ['x', 'z', 'ex', 'ez']) if (k in o) o[k] = round(o[k] * sign);
    for (const k of ['y', 'ey', 'pitch']) if (k in o) o[k] = round(o[k]);
    if ('yaw' in o) o.yaw = round(wrap(o.yaw + turn));
    return o;
  }
  const incoming = outgoing; // 180度の回転と席の読み替えは、どちら向きも同じ計算になる

  function play(q) {
    if (q.runs) {
      let n = 0, sx = 0, sz = 0, y = 0;
      for (let k = 0; k < q.runs.length; k += 2) for (let c = q.runs[k]; c < q.runs[k] + q.runs[k + 1]; c++) {
        paint(q.key, c, q.team);
        const i = cell(c);
        n++; sx += i % S.NX; sz += Math.floor(i / S.NX) % S.NZ; y = Math.max(y, S.floorAt(state, i));
      }
      if (n) state.events.push({ type: 'splat', x: (sx / n + 0.5) * S.CELL - S.HALF_X, y, z: (sz / n + 0.5) * S.CELL - S.HALF_Z, r: Math.sqrt(n / Math.PI) * S.CELL, team: side(q.team) });
      return;
    }
    const e = incoming(q.event);
    if (e.type === 'shot') e.weapon = state.players[e.by].weapon;
    if (e.type === 'shot') {
      const p = state.players[e.by];
      p.sinceShot = 0;
      if ('beat' in e) p.beat = e.beat;
      S.ghostShot(state, e);
    } else if (e.type === 'down' && e.by !== e.target) state.players[e.by].kills++;
    state.events.push(e);
  }

  /** 今やるべき刻みの数。長く止まっていたら途中を飛ばす */
  function due(now) {
    clock = now;
    const target = Math.floor((now - t0) / MS);
    if (target - tick > 60) {
      tick = target - 1;
      const t = tick * S.DT - S.COUNTDOWN;
      if (t < 0) state.countdown = -t; else if (state.phase === 'count' || state.phase === 'play') { state.phase = 'play'; state.countdown = 0; state.time = Math.max(S.DT, S.MATCH_TIME - t); }
    }
    return Math.max(0, target - tick);
  }

  /** 次の刻みまでの端数(秒)。描画をなめらかにするのに使う */
  const rest = (now) => Math.max(0, Math.min(S.DT, (now - t0) / 1000 - tick * S.DT));

  /** 1刻み進める。input(i) は手元の番号 i の操作を返す */
  function step(input) {
    tick++;
    all((p) => {
      const sorted = [...p.late].sort((a, b) => a - b), want = sorted.length ? Math.min(20, Math.max(1, sorted[Math.floor(sorted.length * 0.95)]) + EVERY + 1) : 4;
      p.delay += Math.max(-0.02, Math.min(0.5, want - p.delay));
    });
    for (let i = 1; i < 4; i++) {
      const by = keeper(local(i)), mine = by === seat, p = state.players[i];
      if (mine && !net.owned[i] && tick > 1) Object.assign(p, { ink: 100, cooldown: 0, windup: 0, charge: 0, respawn: p.alive ? 0 : 2 });
      net.owned[i] = mine;
      if (!mine) follow(i, peers.get(by));
    }
    S.step(state, state.players.map((_, i) => (net.owned[i] ? input(i) : {})));

    if (state.phase === 'play') for (const c of claims) {
      const e = incoming(c);
      if (net.owned[e.target]) { net.by = e.target; S.damage(state, state.players[e.target], e.amount, state.players[e.by]); }
    }
    claims = [];
    for (const e of state.events) {
      // 当たりは全員に届くが、使うのは相手の端末だけ
      if (FIELDS[e.type]) events.push([tick, ...pack(outgoing(e))]);
    }
    if (tick % EVERY === 0 || state.phase === 'last') {
      const frames = packFrames();
      all((p) => post(p, frames, false));
      if (marks.length || events.length) { const data = packNews(); all((p) => post(p, data, true)); marks = []; events = []; }
    }
    if (tick % 60 === 0) all((p) => say(p, { k: 'ping', t: clock }, false));
    all((p) => {
      p.queue = p.queue.filter((q) => { if (state.phase !== 'last' && q.tick > tick - p.delay) return true; play(q); return false; });
    });
    for (const e of state.events) if (e.type === 'shot') shots.push({ ...outgoing(e), id: ++shotId });
    if (shots.length > 40) shots = shots.slice(-40);
    if (state.phase === 'last') {
      last ??= clock;
      all((p) => say(p, { k: 'done', n: p.sent }, false));
      net.settled = clock - last > SETTLE || [...peers.values()].every((p) => !here(p.seat) || (p.need !== null && p.got >= p.need));
    }
  }

  /** 観戦者へ送る状況。席の順で、席0の端末から見た向きにそろえる */
  function snapshot() {
    const grid = new Uint8Array(CELLS);
    for (let i = 0; i < CELLS; i++) if (state.grid[i]) grid[cell(i)] = side(state.grid[i]);
    const [none, a, b] = state.counts, r = state.result;
    return {
      p: state.phase, c: round(state.countdown), t: round(state.time), g: packGrid(grid), n: flip ? [none, b, a] : [none, a, b], s: shots,
      r: r && flip ? { winner: r.winner && 3 - r.winner, a: r.b, b: r.a } : r,
      pl: [0, 1, 2, 3].map((s) => {
        const p = state.players[local(s)];
        return [round(p.x * sign), round(p.y), round(p.z * sign), round(p.vx * sign), round(p.vz * sign), round(wrap(p.yaw + turn)), round(p.pitch),
          +p.alive | p.dive << 1 | p.submerged << 2 | p.grounded << 3 | (p.invuln > 0) << 4, Math.ceil(p.hp)];
      }),
    };
  }

  return {
    state, wait, due, rest, step, receive, snapshot,
    open(s, on) {
      const p = peers.get(s);
      if (!p) return;
      // つなぎ直したら数え直す。前の接続の分が残ると、終わりに全部届いたと早合点する。切れた時だと、直後に届いた分が残る
      if (on && !p.open) Object.assign(p, { sent: 0, got: 0, need: null });
      p.open = on;
    },
    seatOf: local,
    get tick() { return tick; },
    get info() { return [...peers.values()].map((p) => ({ seat: p.seat, here: here(p.seat), delay: Math.round(p.delay * MS), rtt: p.best.length ? Math.round(Math.min(...p.best.map((b) => b.rtt))) : null })); },
  };
}
