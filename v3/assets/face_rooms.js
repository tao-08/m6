/*
 * =====================================================================
 *  assets/face_rooms.js — アビーコレクションの部屋の割り振り
 * =====================================================================
 *  「だれがどの部屋に出るか・どの楽器か」の計算。DOM も three.js も使わない（node tests/face.test.js）。
 *  部屋に出るのは1人につき1体。割り振りは保存しない。日付と member_id（メンバー以外は名前）から決めるので、同じ日はだれが開いても同じになる。
 * ===================================================================== */
(function (root) {
  'use strict';

  const ROOMS = ['park', 'studio', 'live', 'ramen'];
  const CAPS = { park: 20, live: 25, ramen: 16, secret: 20 }; // 1部屋に出す数の上限（スタジオは BAND）
  const TURNS = ['park', 'studio', 'live', 'ramen', 'park', 'studio', 'live', 'park']; // この順にメンバーを1人ずつ配る
  const BAND = 5;
  const ROLES = ['gt', 'dr', 'vo', 'ba', 'key']; // 人数が足りないときは左から埋める

  const ROLE_OF = { 1: 'vo', 2: 'gt', 3: 'ba', 4: 'dr', 5: 'key', 7: 'dr', 11: 'key', 13: 'key' }; // instrument_id → パート
  const CHORUS = 6;

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  /** keys は member_id（数値）か、メンバー以外の名前（文字列）。salt ごとに決まった順に並べ替える */
  const shuffled = (keys, salt) => [...keys].sort((a, b) => hash(salt + a) - hash(salt + b) || String(a).localeCompare(String(b)));

  /**
   * 部屋に分ける（1人は1つの部屋だけ）。{park: [key…], studio: [...], live: [...], ramen: [...]}
   * fans（ラーメンが好きな人）は、上限の半分までラーメン屋へ先に入る。メンバー以外（names）は公園だけで、メンバーの後ろに並ぶ
   */
  function assign(ids, date, names = [], fans = []) {
    const rooms = { park: [], studio: [], live: [], ramen: [] };
    rooms.ramen = shuffled(ids.filter((id) => fans.includes(id)), `${date}@`).slice(0, CAPS.ramen / 2);
    shuffled(ids.filter((id) => !rooms.ramen.includes(id)), `${date}:`).forEach((id, i) => rooms[TURNS[i % TURNS.length]].push(id));
    rooms.park.push(...shuffled(names, `${date}:`));
    return rooms;
  }

  /** ラーメン屋の過ごし方。ラーメンが好きな人は麺をすすり、ほかの人は順に配る */
  const RAMEN_ACTIONS = ['ramen', 'talk', 'soup', 'gyoza', 'ramen', 'wait'];
  function ramenPlan(likes) {
    let turn = 0;
    return likes.map((like) => (like === 7 ? 'ramen' : RAMEN_ACTIONS[turn++ % RAMEN_ACTIONS.length]));
  }

  /** その人の版（face_id の一覧）から、その日に出す1つを選ぶ。key は member_id か名前 */
  function versionOf(faceIds, date, key) {
    const sorted = [...faceIds].sort((a, b) => a - b);
    return sorted[hash(`${date}#${key}`) % sorted.length];
  }

  /** 上限ごとに区切った page 番目の顔ぶれ。最後の組が足りないときは先頭の人で埋める */
  function pageOf(list, cap, page) {
    const pages = Math.max(1, Math.ceil(list.length / cap));
    const p = ((page % pages) + pages) % pages;
    let items = list.slice(p * cap, (p + 1) * cap);
    if (pages > 1 && items.length < cap) items = items.concat(list.slice(0, cap - items.length));
    return { items, page: p, pages };
  }

  /*
   * 担当は {role: 立つ位置, play: 持つ楽器, sing: 歌うか}。
   * 弾きながら歌う人は、ギターなら中央のマイク（vo）の位置でギターを持ち、ほかは楽器の位置で歌って、その楽器と歌の両方の枠を使う
   */
  const slots = (role, sing) => (sing && role !== 'vo' ? [role, 'vo'] : [role]);
  const partOf = (person) => ({ role: person.role ?? null, play: person.play ?? person.role ?? null, sing: person.sing ?? person.role === 'vo' });
  const taken = (band) => band.flatMap((m) => slots(m.role, m.sing));
  const fits = (band, part) => ROLES.includes(part.role) && slots(part.role, part.sing).every((s) => !taken(band).includes(s));
  /** ふだんの担当が入らない人は、同じ楽器を歌わずに弾くか、空いているパートに回す */
  function spare(band, part) {
    if (ROLES.includes(part.play) && part.play !== 'vo' && !taken(band).includes(part.play)) return { role: part.play, play: part.play, sing: false };
    const role = ROLES.find((r) => !taken(band).includes(r));
    return role && { role, play: role, sing: role === 'vo' };
  }

  /** people を count 組に分ける。空いているパートが足りなければ null */
  function split(people, count) {
    const sizes = Array.from({ length: count }, (_, i) => Math.floor(people.length / count) + (i < people.length % count ? 1 : 0));
    const out = sizes.map(() => []);
    const open = (test) => out.map((_, n) => n).filter((n) => out[n].length < sizes[n] && test(n)).sort((a, b) => out[a].length - out[b].length || a - b)[0];
    const rest = [];
    for (const person of people) {
      const part = partOf(person);
      const i = open((n) => fits(out[n], part));
      if (i === undefined) rest.push(person);
      else out[i].push({ person, ...part });
    }
    for (const person of rest) {
      const i = open((n) => spare(out[n], partOf(person)));
      if (i === undefined) return null;
      out[i].push({ person, ...spare(out[i], partOf(person)) });
    }
    return out;
  }

  /**
   * スタジオの組分け。1組が1部屋で、5人まで。people = [{role, play, sing}]（ふだんの担当が無ければ role は null）。
   * 組の人数はそろえ、同じ組に同じ楽器は置かない。ふだんの担当が空いている組に先に入れ、残りは空いているパートに回す。
   * 弾きながら歌う人が枠を2つ使って入りきらないときは、組を増やして分け直す。[[{person, role, play, sing}…]…]
   */
  function bands(people) {
    for (let count = Math.ceil(people.length / BAND); ; count++) {
      const out = split(people, count);
      if (out) return out;
    }
  }

  /** i 番目のスタジオの名前（Ast, Bst, … Zst, AAst, …） */
  function studioName(i) {
    let name = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    return `${name}st`;
  }

  /** ライブのステージの1組と客席。ふだんの担当がそろうように選ぶ。{band: [{person, role, play, sing}…], crowd: [person…]} */
  function stage(people) {
    const band = [];
    const used = new Set();
    const put = (person, part) => { band.push({ person, ...part }); used.add(person); };
    for (const role of ROLES) {
      const person = people.find((p) => !used.has(p) && p.role === role && fits(band, partOf(p)));
      if (person) put(person, partOf(person));
    }
    // 空いたパートは、その楽器を弾く人から、いなければほかの人で埋める
    for (const role of ROLES) {
      if (taken(band).includes(role)) continue;
      const free = people.filter((p) => !used.has(p));
      const person = free.find((p) => p.play === role) || free[0];
      if (person) put(person, { role, play: role, sing: role === 'vo' });
    }
    return { band, crowd: people.filter((p) => !used.has(p)) };
  }

  /**
   * ふだんの担当の組み合わせ（instrument_id の並び）→ {role, play, sing}。コーラスは歌う人に数えない（コーラスだけの人はボーカル）。
   * ほかの楽器と出演なしは null の担当
   */
  function partFor(ids) {
    const list = ids || [];
    const roles = list.filter((id) => id !== CHORUS).map((id) => ROLE_OF[id]).filter(Boolean);
    const play = ['gt', 'ba', 'key', 'dr'].find((r) => roles.includes(r));
    const vocal = roles.includes('vo') || (!play && list.includes(CHORUS));
    if (!play) return { role: vocal ? 'vo' : null, play: vocal ? 'vo' : null, sing: vocal };
    return { role: vocal && play === 'gt' ? 'vo' : play, play, sing: vocal };
  }

  /* ----- 公園の過ごし方。好きなものの番号 → 動き ----- */
  const LIKE_ACTIONS = [null, 'leash', 'cat', 'cake', 'furoshiki', 'sleep', 'coffee', 'ramen', 'ice', 'read', 'phone', 'camera', 'game', 'soccer', 'bicycle', 'flower', 'guitar', 'twitter', 'duel', 'tea'];
  const FOODS = [3, 6, 7, 8, 19]; // ピクニックのシートで食べる・飲むもの
  const PICNIC_MAX = 4;
  /** 数に限りのある場所。いっぱいのときは次の候補にする */
  const LIMITS = { swing: 2, slide: 1, bench: 2, sleep: 2, lap: 6, bicycle: 5 };
  const LAP = ['walk', 'run', 'leash', 'furoshiki']; // 公園を歩いて回る過ごし方。合わせて lap 人まで
  /** 好きなものが無い人の過ごし方（この順に配る） */
  const PASTIMES = ['swing', 'slide', 'bench', 'walk', 'swing', 'bench', 'wave', 'walk', 'hop', 'stand', 'run'];

  /** ベンチに座ったままできる過ごし方 */
  const SITTABLE = ['read', 'phone', 'twitter', 'duel', 'coffee', 'tea', 'ice', 'game', 'camera'];

  /** その日に使う好きなものを1つ選ぶ（無ければ 0） */
  function likeOf(likes, date, key) {
    const list = (likes || []).filter((n) => n > 0);
    return list.length ? list[hash(`${date}!${key}`) % list.length] : 0;
  }

  /**
   * 公園でだれが何をするか。people = [{key, likes: [番号…]}]。返り値は people と同じ順の [{action, like, seat}]。
   * ピクニックは食べ物・飲み物が好きな人を先に座らせ、足りなければ好きなものが無い人で埋める（ほかのことをする人は座らせない）。
   * 1人だけのときは、その人がほかのことをしないなら1人で座る。seat はシートの何番目か
   */
  function parkPlan(people, date) {
    const plan = people.map((p) => ({ action: null, like: likeOf(p.likes, date, p.key), seat: null }));
    const order = shuffled(people.map((p) => p.key), `${date}&`).map((key) => people.findIndex((p) => p.key === key));
    const eaters = order.filter((i) => FOODS.includes(plan[i].like)).slice(0, PICNIC_MAX);
    const free = order.filter((i) => plan[i].like === 0);
    // 人数が少ない日は、先にブランコとすべり台を使う
    const few = people.length > 1 && people.length <= 8;
    const players = few ? order.filter((i) => !eaters.includes(i)).sort((a, b) => Number(plan[a].like !== 0) - Number(plan[b].like !== 0)).slice(0, 3) : [];
    players.forEach((i, n) => { plan[i].action = n === 1 ? 'slide' : 'swing'; });
    const rest = free.filter((i) => !players.includes(i));
    const want = people.length === 1 ? 1 : Math.max(eaters.length, 3);
    let seats = eaters.concat(rest.slice(0, Math.max(0, want - eaters.length)));
    if (few && seats.length < 2) seats = []; // 1人だけでは敷物を出さない
    const seated = seats;
    seated.forEach((i, seat) => { plan[i].action = 'picnic'; plan[i].seat = seat; });
    const used = {};
    for (const i of players) used[plan[i].action] = (used[plan[i].action] || 0) + 1;
    const take = (action) => {
      const name = LAP.includes(action) ? 'lap' : action;
      if (LIMITS[name] !== undefined && (used[name] || 0) >= LIMITS[name]) return false;
      used[name] = (used[name] || 0) + 1;
      return true;
    };
    let turn = 0;
    for (const i of order) {
      const p = plan[i];
      if (p.action) continue;
      if (p.like) {
        const action = LIKE_ACTIONS[p.like];
        p.action = take(action) ? action : 'floor';
        continue;
      }
      for (let n = 0; n < PASTIMES.length && !p.action; n++) {
        const name = PASTIMES[turn++ % PASTIMES.length];
        if (take(name)) p.action = name;
      }
      p.action ||= 'stand';
    }
    // ベンチを空けない: 座ったままできることをしている人を先に、足りなければ立っている人を座らせる
    for (const names of [SITTABLE, ['stand', 'wave', 'hop', 'run', 'walk']]) {
      for (const i of order) {
        if ((used.bench || 0) >= LIMITS.bench) break;
        const p = plan[i];
        if (p.bench || !names.includes(p.action)) continue;
        if (SITTABLE.includes(p.action)) p.bench = true;
        else p.action = 'bench';
        used.bench = (used.bench || 0) + 1;
      }
    }
    return plan;
  }

  /** シークレットルームの page 番目。自分自身（self = face_id）はどのページにも先頭で出る */
  function secretPage(faces, self, cap, page) {
    const me = faces.filter((f) => f.id === self);
    const rest = faces.filter((f) => f.id !== self);
    const out = pageOf(rest, cap - me.length, page);
    return { ...out, items: me.concat(out.items) };
  }

  const FaceRooms = { ROOMS, CAPS, ramenPlan, LIKE_ACTIONS, FOODS, assign, versionOf, pageOf, bands, studioName, stage, partFor, likeOf, parkPlan, secretPage };

  if (typeof module !== 'undefined' && module.exports) module.exports = FaceRooms;
  else root.FaceRooms = FaceRooms;
})(this);
