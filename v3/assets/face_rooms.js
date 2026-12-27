/*
 * =====================================================================
 *  assets/face_rooms.js — 顔メーカーの部屋の割り振り
 * =====================================================================
 *  「だれがどの部屋に出るか・どの楽器か」の計算。DOM も three.js も使わない（node tests/face.test.js）。
 *  部屋に出るのは1人につき1体。割り振りは保存しない。日付と member_id（メンバー以外は名前）から決めるので、同じ日はだれが開いても同じになる。
 * ===================================================================== */
(function (root) {
  'use strict';

  const ROOMS = ['park', 'studio', 'live'];
  const CAPS = { park: 20, studio: 15, live: 25 }; // 1部屋に出す数の上限
  const TURNS = ['park', 'live', 'studio', 'park', 'live']; // この順にメンバーを1人ずつ配る
  const BAND = 5;
  const ROLES = ['gt', 'dr', 'vo', 'ba', 'key']; // 人数が足りないときは左から埋める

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
   * 部屋に分ける（1人は1つの部屋だけ）。{park: [key…], studio: [...], live: [...]}
   * メンバー以外（names）は公園だけで、メンバーの後ろに並ぶ
   */
  function assign(ids, date, names = []) {
    const rooms = { park: [], studio: [], live: [] };
    shuffled(ids, `${date}:`).forEach((id, i) => rooms[TURNS[i % TURNS.length]].push(id));
    rooms.park.push(...shuffled(names, `${date}:`));
    return rooms;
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

  /**
   * スタジオの組分け。people = [{role: ふだんの楽器か null…}]。組の人数はそろえ、同じ組に同じ楽器は置かない。
   * ふだんの楽器が空いている組に先に入れ、残りは空いているパートに回す。[[{person, role}…]…]
   */
  function bands(people) {
    const count = Math.ceil(people.length / BAND);
    const sizes = Array.from({ length: count }, (_, i) => Math.floor(people.length / count) + (i < people.length % count ? 1 : 0));
    const out = sizes.map(() => []);
    const open = (test) => out.map((_, n) => n).filter((n) => out[n].length < sizes[n] && test(n)).sort((a, b) => out[a].length - out[b].length || a - b)[0];
    const free = (i, role) => !out[i].some((m) => m.role === role);
    const rest = [];
    for (const person of people) {
      const i = ROLES.includes(person.role) ? open((n) => free(n, person.role)) : undefined;
      if (i === undefined) rest.push(person);
      else out[i].push({ person, role: person.role });
    }
    for (const person of rest) {
      const i = open(() => true);
      out[i].push({ person, role: ROLES.find((role) => free(i, role)) });
    }
    return out;
  }

  /** ライブのステージの1組と客席。ふだんの楽器がそろうように選ぶ。{band: [{person, role}…], crowd: [person…]} */
  function stage(people) {
    const picked = new Map();
    for (const role of ROLES) {
      const person = people.find((p) => p.role === role);
      if (person) picked.set(role, person);
    }
    const others = people.filter((p) => ![...picked.values()].includes(p));
    for (const role of ROLES) {
      if (!picked.has(role) && others.length) picked.set(role, others.shift());
    }
    return { band: [...picked].map(([role, person]) => ({ person, role })), crowd: others };
  }

  const FaceRooms = { ROOMS, CAPS, assign, versionOf, pageOf, bands, stage };

  if (typeof module !== 'undefined' && module.exports) module.exports = FaceRooms;
  else root.FaceRooms = FaceRooms;
})(this);
