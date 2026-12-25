// 端末どうしの通信（WebRTC）。直接つながらなければ中継サーバー（lib/turn.php）を通る。
// つながるまでと、どちらも使えないときは、サイトのサーバー経由（api_gakkiya.php の sync）で送る。
const API = 'api_gakkiya.php';
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const RETRY = 3;

export async function post(body, opts = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content },
    body: JSON.stringify(body), ...opts,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw Object.assign(new Error(json?.error || '通信できませんでした'), { status: res.status });
  return json;
}

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };

// 接続先の候補がそろうのを待ってから、1回で送る
async function gathered(pc) {
  if (pc.iceGatheringState !== 'complete') {
    await Promise.race([
      new Promise((ok) => { pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && ok(); }),
      new Promise((ok) => { setTimeout(ok, 1500); }),
    ]);
  }
  return pc.localDescription.sdp;
}

export class Net {
  /** onSync(返事), onData(席, 中身), packet(サーバー経由か), onFail(失敗の回数, エラー) */
  constructor({ room, onSync, onData, packet, onFail }) {
    Object.assign(this, { room, onSync, onData, packet, onFail, since: 0, fails: 0, peers: new Map(), out: new Map(), host: -1, epoch: 0, me: -1, stopped: false });
    this.away = [true, true, true, true];
    this.decline = false; // ホストを引き受けない
    this.humans = [];
    document.addEventListener('visibilitychange', () => (document.hidden ? this.hide() : this.sync()));
    addEventListener('pagehide', () => this.hide());
    // 中継の接続情報。届かなければ直接つなぐだけにする。参加中と伝わるよう、sync は待たせない
    this.ice = post({ action: 'ice' }).then((r) => (r.iceServers.length ? r.iceServers : STUN)).catch(() => STUN);
    this.sync();
  }

  /** 画面を離れたことをすぐ伝える（ホストなら、次の人が引き継ぐ） */
  hide() {
    if (!this.stopped) post({ action: 'sync', room: this.room, hidden: true, since: this.since, send: [] }, { keepalive: true }).catch(() => {});
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const seat of [...this.peers.keys()]) this.close(seat);
  }

  open(seat) { return this.peers.get(seat)?.dc?.readyState === 'open'; }

  /** 送る相手。ホストは全員、ほかの人はホストだけ */
  targets() {
    if (this.host !== this.me) return this.host >= 0 ? [this.host] : [];
    return [0, 1, 2, 3].filter((i) => i !== this.me && this.humans[i] && !this.away[i]);
  }

  /** 直接つながっている相手へ送る */
  flush() {
    const list = this.targets().filter((i) => this.open(i) && this.peers.get(i).dc.bufferedAmount < 65536);
    if (!list.length) return;
    const data = this.packet(false);
    if (!data) return;
    const text = JSON.stringify(data);
    for (const i of list) this.peers.get(i).dc.send(text);
  }

  async sync() {
    if (this.stopped || this.busy || document.hidden) return;
    this.busy = true;
    clearTimeout(this.timer);
    const send = [...this.out].map(([to, body]) => ({ to, kind: 'sdp', body }));
    this.out.clear();
    const relays = this.epoch ? this.targets().filter((i) => !this.open(i)) : [];
    const data = relays.length ? this.packet(true) : null;
    if (data) for (const to of relays) send.push({ to, kind: 'data', body: JSON.stringify(data) });
    // shortcut: 観戦はサーバー経由で毎秒約4回。観戦者が増えて重くなったら、ホストから直接つなぐ
    const view = this.watched && this.host === this.me ? this.packet(false) : null;
    let wait = 1500;
    try {
      const res = await post({ action: 'sync', room: this.room, hidden: document.hidden || this.decline, since: this.since, send, watch: view && JSON.stringify(view) });
      this.watched = !!res.watched;
      this.fails = 0;
      this.onFail(0);
      this.apply(res);
    } catch (e) {
      for (const m of send) if (m.kind === 'sdp' && !this.out.has(m.to)) this.out.set(m.to, m.body);
      this.onFail(++this.fails, e);
      wait = 1000;
    }
    this.busy = false;
    if (this.stopped) return;
    // shortcut: 直接つながらない人がいる間は毎秒約4回サーバーを呼ぶ。中継サーバーも使えないときだけなので、これ以上は対策しない
    if (!this.fails && (this.out.size || this.targets().some((i) => !this.open(i)))) wait = 200;
    else if (!this.fails && this.watched && this.host === this.me) wait = 250;
    this.timer = setTimeout(() => this.sync(), wait);
  }

  apply(res) {
    if (res.phase === 'play') {
      this.me = res.me; this.away = res.away; this.humans = res.names.map((n) => n !== null);
      if (res.epoch > this.epoch) {
        this.epoch = res.epoch; this.host = res.host;
        for (const seat of [...this.peers.keys()]) this.close(seat);
        this.tries = 0;
        this.onSync(res);
        if (this.host !== this.me) this.offer();
      } else this.onSync(res);
      for (const m of res.msgs) {
        this.since = Math.max(this.since, m.rev);
        const body = parse(m.body);
        if (body?.e !== this.epoch) continue;
        if (m.kind === 'data') { if (!this.open(m.from)) this.onData(m.from, body); }
        else this.signal(m.from, body).catch(() => this.close(m.from));
      }
    } else this.onSync(res);
  }

  close(seat) {
    const p = this.peers.get(seat);
    this.peers.delete(seat);
    p?.pc.close();
  }

  /** 接続情報を待つ間に、止まったかホストが交代したら null */
  async peer(seat, id) {
    const epoch = this.epoch, iceServers = await this.ice;
    if (this.stopped || epoch !== this.epoch) return null;
    this.close(seat);
    const pc = new RTCPeerConnection({ iceServers });
    const p = { pc, id, dc: null };
    this.peers.set(seat, p);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed' || this.peers.get(seat) !== p) return;
      this.close(seat);
      if (this.host !== this.me) this.offer();
    };
    return p;
  }

  attach(seat, p, dc) {
    p.dc = dc;
    dc.onmessage = (e) => { if (this.peers.get(seat) === p && typeof e.data === 'string' && e.data.length < 20000) this.onData(seat, parse(e.data)); };
    dc.onclose = () => {
      if (this.peers.get(seat) !== p) return;
      this.close(seat);
      if (this.host !== this.me) this.offer();
      this.sync();
    };
  }

  /** ホストへ直接つなぎにいく。続けて失敗したら、サーバー経由のままにする */
  async offer() {
    if (this.stopped || !window.RTCPeerConnection || this.tries >= RETRY) return;
    this.tries++;
    const host = this.host, epoch = this.epoch;
    try {
      const p = await this.peer(host, Math.floor(Math.random() * 1e9));
      if (!p) return;
      this.attach(host, p, p.pc.createDataChannel('g', { ordered: false, maxRetransmits: 0 }));
      await p.pc.setLocalDescription(await p.pc.createOffer());
      const sdp = await gathered(p.pc);
      if (this.peers.get(host) !== p) return;
      this.out.set(host, JSON.stringify({ e: epoch, id: p.id, type: 'offer', sdp }));
      this.sync();
    } catch { this.close(host); }
  }

  async signal(from, body) {
    if (body.type === 'offer' && this.host === this.me) {
      const p = await this.peer(from, body.id);
      if (!p) return;
      p.pc.ondatachannel = (e) => this.attach(from, p, e.channel);
      await p.pc.setRemoteDescription({ type: 'offer', sdp: String(body.sdp) });
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      const sdp = await gathered(p.pc);
      if (this.peers.get(from) !== p) return;
      this.out.set(from, JSON.stringify({ e: this.epoch, id: p.id, type: 'answer', sdp }));
      this.sync();
    } else if (body.type === 'answer' && from === this.host) {
      const p = this.peers.get(from);
      if (p?.id === body.id && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: String(body.sdp) });
    }
  }
}
