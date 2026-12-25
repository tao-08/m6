// 同じ部屋の人と WebRTC で直接つなぐ。id の小さい方が申し込み、つながらなければ作り直す。
// つなぐための情報は signal で相手に渡してもらう(部屋の API)
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }]; // 中継の接続情報がないとき
const GATHER = 1500, RETRY = 12000;

// ice は中継を含む接続情報。空なら直接つなぐだけ
export function createLinks({ me, ice, signal, onData, onOpen }) {
  const links = new Map();

  function build(id, gen) {
    const old = links.get(id);
    if (old) close(old);
    const pc = new RTCPeerConnection({ iceServers: ice?.length ? ice : STUN });
    // fast は欠けてもよい状態、safe は必ず届ける塗りと当たり。どちらも順番は問わない
    const make = (n, options) => { const c = pc.createDataChannel('toon' + n, { negotiated: true, id: n, ordered: false, ...options }); c.binaryType = 'arraybuffer'; return c; };
    const l = { id, gen, pc, fast: make(1, { maxRetransmits: 0 }), safe: make(2), open: false };
    links.set(id, l);
    for (const c of [l.fast, l.safe]) {
      c.onmessage = (e) => onData(id, e.data);
      c.onopen = c.onclose = () => mark(l);
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') again(l); };
    l.timer = setTimeout(() => { if (!l.open) again(l); }, RETRY);
    return l;
  }
  function mark(l) {
    const open = l.fast.readyState === 'open' && l.safe.readyState === 'open';
    if (open === l.open || links.get(l.id) !== l) return;
    l.open = open;
    onOpen(l.id, open);
    if (!open) again(l);
  }
  function close(l) {
    clearTimeout(l.timer);
    if (links.get(l.id) === l) links.delete(l.id);
    if (l.open) { l.open = false; onOpen(l.id, false); }
    l.pc.close();
  }
  function again(l) {
    if (links.get(l.id) !== l) return;
    if (me < l.id) offer(l.id, l.gen + 1); // 受ける側は、次の申し込みを待つ
  }
  // 経路の候補が出そろってから1通で送る。部屋の API は数百ミリ秒ごとにしか届かないため
  async function describe(pc) {
    if (pc.iceGatheringState !== 'complete') await new Promise((done) => {
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') done(); });
      setTimeout(done, GATHER);
    });
    return pc.localDescription.sdp;
  }
  async function offer(id, gen) {
    const l = build(id, gen);
    try {
      await l.pc.setLocalDescription(await l.pc.createOffer());
      const sdp = await describe(l.pc);
      if (links.get(id) === l) signal(id, { type: 'offer', gen, sdp });
    } catch (e) { console.warn('接続の準備に失敗', e); }
  }

  return {
    /** 今いる人の id に合わせてつなぎ、いない人とは切る */
    update(ids) {
      for (const l of [...links.values()]) if (!ids.includes(l.id)) close(l);
      for (const id of ids) if (id !== me && me < id && !links.has(id)) offer(id, Date.now());
    },
    async receive(id, d) {
      const l = links.get(id);
      try {
        if (d?.type === 'offer' && id < me && !(l?.gen >= d.gen)) {
          const n = build(id, d.gen);
          await n.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
          await n.pc.setLocalDescription(await n.pc.createAnswer());
          const sdp = await describe(n.pc);
          if (links.get(id) === n) signal(id, { type: 'answer', gen: d.gen, sdp });
        } else if (d?.type === 'answer' && l?.gen === d.gen && l.pc.signalingState === 'have-local-offer') {
          await l.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
        }
      } catch (e) { console.warn('接続に失敗', e); }
    },
    send(id, data, safe) {
      const l = links.get(id);
      if (!l?.open) return;
      try { (safe ? l.safe : l.fast).send(data); } catch { /* 切れた直後。引き継ぎに任せる */ }
    },
    isOpen: (id) => !!links.get(id)?.open,
    close() { for (const l of [...links.values()]) close(l); },
    get list() { return [...links.values()]; },
  };
}
