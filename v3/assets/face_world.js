/*
 * =====================================================================
 *  assets/face_world.js — 顔メーカーの部屋（公園・スタジオ・ライブ）
 * =====================================================================
 *  前半は「だれがどの部屋に出るか・どの楽器か」の割り振り（DOM を使わない。tests/face.test.js）、後半は canvas の描画と動き。
 *  部屋に出るのは1人につき1体。割り振りは保存しない。日付と member_id（メンバー以外は名前）から決めるので、同じ日はだれが開いても同じになる。
 *  体の絵は face_parts.js。顔と体は1回だけ画像にして使い回し、動きは requestAnimationFrame 1本。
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

  /* =================================================================
   * ここから描画（ブラウザだけ）
   * ================================================================= */
  const INK = '#4a322c';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function shape(ctx, fill, stroke, width, draw) {
    ctx.beginPath();
    draw(ctx);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
  }
  const box = (ctx, x, y, w, h, r, fill, stroke = INK, width = 2) => shape(ctx, fill, stroke, width, (c) => c.roundRect(x, y, w, h, r));
  const oval = (ctx, x, y, rx, ry, fill, stroke = null, width = 2) => shape(ctx, fill, stroke, width, (c) => c.ellipse(x, y, rx, ry, 0, 0, TAU));
  const stroke = (ctx, color, width, points) => shape(ctx, null, color, width, (c) => points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))));
  const poly = (ctx, fill, color, width, points) => shape(ctx, fill, color, width, (c) => { points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); });

  /* ----- 楽器と道具（体と同じ座標。足の裏が y=282、中心 x=120） ----- */
  function guitar(ctx, bass) {
    const color = bass ? '#3d6fae' : '#d9594c';
    ctx.save();
    ctx.translate(132, 226);
    ctx.rotate(bass ? 0.26 : 0.2);
    box(ctx, bass ? -96 : -82, -5, bass ? 96 : 82, 10, 3, '#8a5a36', INK, 2.5);
    box(ctx, (bass ? -96 : -82) - 16, -9, 18, 15, 5, color, INK, 2.5);
    shape(ctx, color, INK, 3, (c) => {
      c.moveTo(-16, -8);
      c.bezierCurveTo(-8, -26, 8, -8, 14, -16);
      c.bezierCurveTo(38, -24, 40, 22, 16, 21);
      c.bezierCurveTo(-2, 30, -26, 18, -16, -8);
    });
    oval(ctx, 8, 1, 11, 9, '#f6e7c8');
    stroke(ctx, '#fff', 1, [[bass ? -96 : -82, 0], [18, 0]]);
    ctx.restore();
  }

  function keyboard(ctx) {
    stroke(ctx, '#555b68', 6, [[78, 240], [158, 280]]);
    stroke(ctx, '#555b68', 6, [[162, 240], [82, 280]]);
    box(ctx, 56, 224, 128, 24, 5, '#3b404d', INK, 3);
    box(ctx, 61, 232, 118, 12, 1, '#fff', null);
    for (let i = 1; i < 14; i++) {
      stroke(ctx, '#9a9fab', 1, [[61 + i * 8.4, 232], [61 + i * 8.4, 244]]);
      if (i % 7 !== 3 && i % 7 !== 0) box(ctx, 58 + i * 8.4, 232, 5, 7, 1, '#22252e', null);
    }
  }

  function drums(ctx, color = '#d9594c') {
    for (const [x, y] of [[48, 210], [192, 204]]) {
      stroke(ctx, '#8b909c', 3, [[x, y], [x, 280]]);
      oval(ctx, x, y, 27, 6, '#f1c95a', INK, 2.5);
    }
    for (const x of [72, 168]) {
      stroke(ctx, '#8b909c', 3, [[x, 244], [x + (x < 120 ? -8 : 8), 280]]);
      box(ctx, x - 20, 230, 40, 22, 5, color, INK, 2.5);
      oval(ctx, x, 230, 20, 6, '#fbf5ea', INK, 2.5);
    }
    stroke(ctx, '#8b909c', 4, [[92, 272], [82, 283]]);
    stroke(ctx, '#8b909c', 4, [[148, 272], [158, 283]]);
    oval(ctx, 120, 249, 34, 33, color, INK, 3);
    oval(ctx, 120, 249, 26, 25, '#fbf5ea', INK, 2);
    oval(ctx, 120, 249, 7, 7, color);
  }

  function mic(ctx, x, y) {
    stroke(ctx, '#3b404d', 7, [[x - 4, y + 17], [x + 3, y - 2]]);
    oval(ctx, x + 5, y - 7, 8, 8, '#c9ced8', INK, 2.5);
  }

  function micStand(ctx) {
    stroke(ctx, '#8b909c', 4, [[120, 190], [120, 278]]);
    stroke(ctx, '#8b909c', 4, [[102, 282], [120, 272], [138, 282]]);
    oval(ctx, 120, 186, 8, 9, '#c9ced8', INK, 2.5);
  }

  /** アンプ（足もとの中心が x, y。u は人の背丈 1/250） */
  function amp(ctx, x, y, u, color = '#3b404d') {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(u, u);
    box(ctx, -44, -84, 88, 84, 8, color, INK, 3);
    box(ctx, -36, -62, 72, 54, 4, '#d8c49a', INK, 2);
    for (let i = -52; i < -10; i += 8) stroke(ctx, '#a48f68', 2, [[-32, i], [32, i]]);
    for (let i = -28; i <= 28; i += 14) oval(ctx, i, -73, 4, 4, '#f4f2ee', INK, 1.5);
    ctx.restore();
  }

  function note(ctx, x, y, r, color) {
    oval(ctx, x - r * 0.5, y + r * 0.6, r * 0.55, r * 0.42, color);
    stroke(ctx, color, r * 0.26, [[x, y + r * 0.6], [x, y - r], [x + r * 0.7, y - r * 0.6]]);
  }

  function icon(ctx, kind, x, y, r) {
    if (kind === 0) note(ctx, x, y, r, '#4576bd');
    else if (kind === 1) {
      shape(ctx, '#e8607c', null, 0, (c) => {
        c.moveTo(x, y + r);
        c.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.7, y - r * 1.5, x, y - r * 0.4);
        c.bezierCurveTo(x + r * 0.7, y - r * 1.5, x + r * 1.7, y - r * 0.2, x, y + r);
      });
    } else if (kind === 2) {
      poly(ctx, '#f3b843', null, 0, Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const d = i % 2 ? r * 0.5 : r * 1.15;
        return [x + Math.cos(a) * d, y + Math.sin(a) * d];
      }));
    } else {
      stroke(ctx, '#47a374', r * 0.4, [[x, y - r], [x, y + r * 0.25]]);
      oval(ctx, x, y + r * 0.9, r * 0.24, r * 0.24, '#47a374');
    }
  }

  function bubble(ctx, x, y, r, kind) {
    poly(ctx, '#fff', INK, 2, [[x - r * 0.4, y + r], [x, y + r * 1.8], [x + r * 0.4, y + r]]);
    oval(ctx, x, y, r * 1.35, r * 1.15, '#fff', INK, 2);
    icon(ctx, kind, x, y, r * 0.65);
  }

  /* ----- 画像づくり（1回だけ） ----- */
  function makeSprites(FaceParts, redraw) {
    const cache = new Map();
    let px = 1; // 体の座標 1 あたりの画素
    const load = (svg, w, h) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w));
      canvas.height = Math.max(1, Math.ceil(h));
      const img = new Image();
      img.onload = () => { canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height); redraw(); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      return canvas;
    };
    const get = (key, make) => {
      if (!cache.has(key)) cache.set(key, make());
      return cache.get(key);
    };
    return {
      size(value) {
        const next = Math.ceil(value * 10) / 10;
        if (next !== px) { px = next; cache.clear(); }
      },
      item: (id) => get(`i${id}`, () => load(FaceParts.item(id, 160), 160, 160)),
      head: (face) => get(`h${face.id}:${JSON.stringify(face.parts)}`, () => ({
        head: load(FaceParts.render(face.parts, { layer: 'head', size: Math.ceil(240 * px) }), 240 * px, 240 * px),
        back: load(FaceParts.render(face.parts, { layer: 'back', size: Math.ceil(240 * px) }), 240 * px, 240 * px),
      })),
      body: (face) => get(`b${face.parts.clothes}:${face.parts.skin}`, () => {
        const b = FaceParts.body(face.parts, px);
        const [, , w, h] = FaceParts.BODY.view;
        const [, , lw, lh] = FaceParts.BODY.limbBox;
        return { torso: load(b.torso, w * px, h * px), arm: load(b.arm, lw * px, lh * px), leg: load(b.leg, lw * px, lh * px) };
      }),
    };
  }

  /**
   * 1人を描く。x, y = 足の裏の位置、s = 倍率。pose: lift（浮く高さ）armL armR（開く角度）footL footR（足を上げる高さ）
   * tilt（傾き）sit（足を縮める）behind / front（体の前後に描く道具）
   */
  function person(ctx, sprites, face, x, y, s, pose = {}) {
    const { lift = 0, armL = 0.3, armR = 0.3, footL = 0, footR = 0, tilt = 0, sit = false } = pose;
    const head = sprites.head(face);
    const body = sprites.body(face);
    ctx.save();
    ctx.translate(x, y - lift * s);
    ctx.rotate(tilt);
    ctx.scale(s, s);
    ctx.translate(-120, -282);
    pose.under?.(ctx);
    ctx.drawImage(head.back, 0, 0, 240, 240);
    const limb = (img, ax, ay, angle, scaleY = 1) => {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.scale(1, scaleY);
      ctx.drawImage(img, -22, -12, 44, 72);
      ctx.restore();
    };
    if (sit) {
      limb(body.leg, 106, 242, 0.45, 0.65);
      limb(body.leg, 134, 242, -0.45, 0.65);
    } else {
      limb(body.leg, 109, 235 - footL, 0);
      limb(body.leg, 131, 235 - footR, 0);
    }
    ctx.drawImage(body.torso, 0, 0, 240, 290);
    pose.behind?.(ctx);
    ctx.drawImage(head.head, 0, 0, 240, 240);
    pose.middle?.(ctx);
    limb(body.arm, SHOULDER, 197, armL);
    limb(body.arm, 240 - SHOULDER, 197, -armR);
    pose.front?.(ctx);
    ctx.restore();
  }

  /* ----- 好きなもの。番号は face_parts.js の item() ----- */
  const SHOULDER = 98;
  const HAND = 37; // 肩から手まで
  /** 手の位置（体の座標）。side = -1 が画面の左の手 */
  const hand = (side, angle) => [120 + side * (120 - SHOULDER) + side * Math.sin(angle) * HAND, 197 + Math.cos(angle) * HAND];

  /**
   * 好きなものを持って1人を描く。t は秒。x, y = 足の裏の位置
   * 1犬 2猫 3ケーキ 4風呂敷 5寝る 6コーヒー 7ラーメン 8アイス 9読書 10スマホ 11カメラ 12ゲーム 13サッカー 14自転車 15花 16ギター
   */
  function enjoy(ctx, sprites, face, x, y, s, id, t = 0) {
    const thing = (cx, cy, size, angle = 0) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.drawImage(sprites.item(id), -size / 2, -size / 2, size, size);
      ctx.restore();
    };
    const held = (side, angle, size, dx = 0, dy = 0) => { const [hx, hy] = hand(side, angle); thing(hx + dx, hy + dy, size); };
    const sip = Math.max(0, Math.sin(t * 1.6)); // ときどき口へ運ぶ
    const step = Math.sin(t * 6);
    const walk = { footL: Math.max(0, step) * 12, footR: Math.max(0, -step) * 12 };
    let pose = {};
    switch (id) {
      case 1: // 犬の散歩
        pose = { ...walk, armL: 0.3 - step * 0.2, armR: 0.95, front: () => {
          const [hx, hy] = hand(1, 0.95);
          const dy = Math.abs(step) * 4;
          stroke(ctx, '#d9433f', 3, [[hx, hy], [213, 250 - dy]]);
          thing(217, 250 - dy, 76);
          oval(ctx, hx, hy, 5, 5, '#d9433f');
        } };
        break;
      case 2: pose = { armL: -0.55, armR: -0.55, front: () => thing(120, 226 + Math.sin(t * 2), 62) }; break;
      case 3: {
        const a = -0.3 + sip * 2.3;
        pose = { armL: -0.35, armR: a, front: () => {
          held(-1, -0.35, 62, -4, -8);
          const [hx, hy] = hand(1, a);
          stroke(ctx, '#aab2c0', 4, [[hx, hy], [hx - 14, hy - 12]]);
          oval(ctx, hx - 15, hy - 13, 5, 5, '#fffaf4');
        } };
        break;
      }
      case 4: // 風呂敷を背負う
        pose = { ...walk, armL: 0.25, armR: 0.25, under: () => thing(120, 214, 156), front: () => {
          poly(ctx, '#4a9d61', INK, 2.4, [[104, 192], [120, 204], [136, 192], [126, 212], [120, 206], [114, 212]]);
        } };
        break;
      case 5: { // 芝生で寝る
        const asleep = { ...face, id: `${face.id}z`, parts: { ...face.parts, eye: 9, mouth: 4, mouthSize: -3, brow: face.parts.brow } };
        oval(ctx, x, y - 14 * s, 165 * s, 28 * s, '#8cc77a');
        ctx.save();
        ctx.translate(x + 125 * s, y - 100 * s);
        ctx.rotate(-Math.PI / 2 + 0.06);
        person(ctx, sprites, asleep, 0, 0, s, { armL: 0.25, armR: 0.25, lift: Math.sin(t * 1.6) * 2 });
        ctx.restore();
        for (let i = 0; i < 3; i++) {
          const p = (t * 0.3 + i / 3) % 1;
          const zx = x + 20 * s + p * 60 * s + i * 12 * s;
          const zy = y - 180 * s - p * 70 * s;
          const r = (8 + i * 4) * s;
          stroke(ctx, '#5b76c8', Math.max(1.5, 5 * s), [[zx - r, zy - r], [zx + r, zy - r], [zx - r, zy + r], [zx + r, zy + r]]);
        }
        return;
      }
      case 6: { const a = 0.1 + sip * 2; pose = { armR: a, front: () => held(1, a, 58, 8, -10) }; break; }
      case 7: {
        const a = 0.2 + sip * 1.7;
        pose = { sit: true, armL: -0.7, armR: a, front: () => {
          thing(116, 240, 66);
          const [hx, hy] = hand(1, a);
          stroke(ctx, '#b5793f', 3.4, [[hx - 2, hy + 4], [hx - 20, hy - 12]]);
          stroke(ctx, '#f6c65a', 3, [[hx - 18, hy - 11], [hx - 20, hy + 6]]);
        } };
        break;
      }
      case 8: { const a = 0.6 + sip * 1.6; pose = { armR: a, front: () => held(1, a, 68, 6, -20) }; break; }
      case 9: pose = { sit: true, armL: -0.5, armR: -0.5, tilt: Math.sin(t) * 0.03, front: () => thing(120, 232, 70) }; break;
      case 10: pose = { armL: 0.25, armR: 2, tilt: -0.03, front: () => held(1, 2, 54, 6, -8) }; break;
      case 11: {
        const up = sip > 0.5;
        const a = up ? -1.5 : -0.6;
        pose = { armL: a, armR: a, front: () => {
          thing(120, up ? 190 : 228, 62);
          if (sip > 0.96) oval(ctx, 138, 182, 12, 12, 'rgba(255,240,150,.9)');
        } };
        break;
      }
      case 12: pose = { armL: -0.65, armR: -0.65, lift: Math.abs(step) * 2, front: () => thing(120, 228, 58, Math.sin(t * 5) * 0.08) }; break;
      case 13: pose = { footR: Math.max(0, step) * 16, armL: 0.8, armR: 0.8, tilt: -step * 0.03, front: () => thing(166 + Math.max(0, -step) * 22, 264 - Math.max(0, -step) * 14, 48, t * 4) }; break;
      case 14: pose = { lift: 30 + Math.abs(step) * 2, sit: true, armL: -0.3, armR: 0.9, front: () => thing(120, 266, 128) }; break;
      case 15: pose = { armR: 0.75, front: () => held(1, 0.75, 72, 14, -20) }; break;
      case 16: pose = { armL: 1, armR: -0.5 + Math.sin(t * 8) * 0.2, tilt: Math.sin(t * 2) * 0.04, middle: () => thing(120, 224, 100) }; break;
    }
    person(ctx, sprites, face, x, y, s, pose);
  }

  /** 楽器を持った人の姿勢。t は秒、k は人ごとのずれ */
  function playing(role, t, k) {
    const beat = t * 6 + k;
    const bob = Math.abs(Math.sin(beat / 2)) * 5;
    switch (role) {
      case 'gt':
      case 'ba':
        return { lift: bob * 0.6, tilt: Math.sin(beat / 4) * 0.05, armL: 1.15, armR: -0.55 + Math.sin(beat * (role === 'gt' ? 2 : 1)) * 0.2, middle: (ctx) => guitar(ctx, role === 'ba') };
      case 'dr': {
        const a = Math.sin(beat);
        const stick = (ctx, x, angle, side) => {
          const hx = x + side * Math.sin(angle) * 42;
          const hy = 197 + Math.cos(angle) * 42;
          stroke(ctx, '#c99a5b', 5, [[hx, hy], [hx + side * 24, hy - 20]]);
        };
        const armL = 0.75 + Math.max(0, a) * 0.8;
        const armR = 0.75 + Math.max(0, -a) * 0.8;
        return { armL, armR, sit: true, behind: null, middle: drums, front: (ctx) => { stick(ctx, 89, armL, -1); stick(ctx, 151, armR, 1); } };
      }
      case 'key':
        return { armL: -0.12 + Math.sin(beat) * 0.18, armR: -0.12 + Math.cos(beat * 1.3) * 0.18, tilt: Math.sin(beat / 4) * 0.04, middle: keyboard };
      default:
        return { lift: bob, armL: 1.2 + Math.sin(beat / 2) * 0.7, armR: -1.45, tilt: Math.sin(beat / 4) * 0.08, front: (ctx) => mic(ctx, 110, 199) };
    }
  }

  /* ----- 部屋の背景 ----- */
  function gradient(ctx, y0, y1, a, b) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }

  function parkBackground(ctx, W, H, u) {
    const horizon = H * 0.34;
    ctx.fillStyle = gradient(ctx, 0, horizon, '#a9dcf5', '#e8f7fb');
    ctx.fillRect(0, 0, W, horizon);
    oval(ctx, W * 0.9, H * 0.08, 26 * u * 2, 26 * u * 2, '#ffe28a');
    for (const [x, y, r] of [[0.18, 0.09, 1], [0.58, 0.14, 0.75]]) {
      for (const [dx, dy, k] of [[-26, 4, 0.7], [0, -5, 1], [27, 4, 0.75]]) oval(ctx, W * x + dx * r, H * y + dy * r, 26 * r * k, 20 * r * k, '#fff');
    }
    for (let i = 0; i * W * 0.12 <= W + 40; i++) oval(ctx, i * W * 0.12, horizon, W * 0.09, 20 + (hash(`bush${i}`) % 24), '#8cc77a');
    ctx.fillStyle = gradient(ctx, horizon, H, '#a9d883', '#c3e597');
    ctx.fillRect(0, horizon, W, H - horizon);
    shape(ctx, '#efdcb4', null, 0, (c) => { c.moveTo(0, H * 0.76); c.bezierCurveTo(W * 0.3, H * 0.62, W * 0.65, H * 0.9, W, H * 0.7); c.lineTo(W, H * 0.8); c.bezierCurveTo(W * 0.65, H, W * 0.3, H * 0.72, 0, H * 0.86); });
    for (const x of [0.02, 0.985]) {
      box(ctx, W * x - 7, horizon - 34, 14, 50, 4, '#9c6b45');
      for (const [dx, dy, r] of [[-18, -40, 24], [18, -42, 24], [0, -62, 30]]) oval(ctx, W * x + dx, horizon + dy, r, r, '#6fb267', INK, 2);
      oval(ctx, W * x, horizon - 46, 24, 20, '#6fb267');
    }
    for (let i = 0; i < 26; i++) {
      const x = (hash(`fx${i}`) % 1000) / 1000 * W;
      const y = horizon + 30 + (hash(`fy${i}`) % 1000) / 1000 * (H - horizon - 40);
      oval(ctx, x, y, 3, 3, ['#fff', '#ffd0dc', '#ffe68a'][i % 3]);
    }
  }

  function studioBackground(ctx, x, y, W, H, n) {
    const floor = y + H * 0.42;
    ctx.fillStyle = ['#e9d8c4', '#d3e2e6', '#e4dbec'][n % 3];
    ctx.fillRect(x, y, W, floor - y);
    for (let i = 14; i < W - 14; i += 26) { // 吸音材
      box(ctx, x + i, y + 10, 16, Math.max(12, H * 0.14), 4, 'rgba(90,60,50,.13)', null);
    }
    ctx.fillStyle = '#c69a6d';
    ctx.fillRect(x, floor, W, y + H - floor);
    for (let i = floor + 14; i < y + H; i += 18) stroke(ctx, 'rgba(90,50,20,.22)', 1.5, [[x, i], [x + W, i]]);
    stroke(ctx, INK, 2.5, [[x, floor], [x + W, floor]]);
    box(ctx, x, y, W, H, 0, null, INK, 3);
  }

  function liveBackground(ctx, W, H) {
    ctx.fillStyle = gradient(ctx, 0, H, '#211a36', '#3a2a4a');
    ctx.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 34) box(ctx, x, 0, 26, H * 0.34, 10, 'rgba(255,255,255,.045)', null);
    ctx.fillStyle = '#8b6448'; // ステージ
    ctx.fillRect(0, H * 0.3, W, H * 0.27);
    for (let y = H * 0.33; y < H * 0.57; y += 16) stroke(ctx, 'rgba(40,20,10,.25)', 1.5, [[0, y], [W, y]]);
    ctx.fillStyle = '#5a3d2e';
    ctx.fillRect(0, H * 0.57, W, H * 0.04);
    stroke(ctx, INK, 3, [[0, H * 0.57], [W, H * 0.57]]);
    stroke(ctx, '#8b909c', 5, [[0, 12], [W, 12]]);
  }

  /* ----- 部屋 ----- */
  function create(canvas, FaceParts, opts = {}) {
    const ctx = canvas.getContext('2d');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const back = document.createElement('canvas');
    let room = 'park';
    let faces = [];
    let W = 0;
    let H = 0;
    let dpr = 1;
    let h = 80;      // 人の背丈（px）
    let actors = [];
    let studio = [];
    let spots = {};  // 公園の道具の位置
    let hits = [];
    let active = false;
    let raf = 0;
    let last = 0;
    let time = 0;
    let marked = null;
    let queued = false;

    const redraw = () => {
      if (raf || queued || !active) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; draw(0); });
    };
    const sprites = makeSprites(FaceParts, redraw);
    const scale = () => h / 250;

    /* 公園 */
    function setupPark() {
      h = clamp(W * 0.2, 56, 116);
      spots = {
        swing: { x: W * 0.19, y: H * 0.5 },
        bench: { x: W * 0.5, y: H * 0.45 },
        slide: { x: W * 0.8, y: H * 0.52 },
        ball: { x: W * 0.27, y: H * 0.95, dx: Math.max(h * 1.3, W * 0.2) },
      };
      const plan = ['walk', 'swing', 'bench', 'walk', 'slide', 'ball', 'ball', 'walk', 'swing', 'bench'];
      const jobs = faces.map((_, i) => plan[i] || 'walk');
      if (jobs.filter((j) => j === 'ball').length === 1) jobs[jobs.indexOf('ball')] = 'walk';
      const walkers = jobs.filter((j) => j === 'walk').length;
      const cols = Math.min(walkers, W < 700 ? 4 : 7) || 1;
      const rows = Math.ceil(walkers / cols);
      let walk = 0;
      const count = {};
      actors = faces.map((face, i) => {
        const job = jobs[i];
        const n = count[job] = (count[job] ?? -1) + 1;
        const a = { face, job, n, k: (hash(`k${face.id}`) % 628) / 100, wait: 0, chat: 0, cool: 1 + n % 4, icon: 0 };
        if (job === 'walk') {
          const col = walk % cols;
          const row = Math.floor(walk / cols);
          walk++;
          a.x = W * (0.1 + 0.8 * (cols === 1 ? 0.5 : (col + (row % 2) * 0.35) / (cols - 0.65)));
          a.y = H * (rows === 1 ? 0.73 : 0.64 + 0.2 * row / (rows - 1));
          a.tx = a.x;
          a.ty = a.y;
          a.wait = (a.k % 2);
        }
        return a;
      });
      // 最初から1組はおしゃべりしている
      const pair = actors.filter((a) => a.job === 'walk');
      if (pair.length >= 2) meet(pair[0], pair[1]);
    }

    function meet(a, b) {
      const mid = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      const gap = h * 0.36;
      const left = a.x <= b.x ? a : b;
      const right = left === a ? b : a;
      const x = clamp(mid, W * 0.14, W * 0.86);
      Object.assign(left, { x: x - gap, y, tx: x - gap, ty: y, chat: 4, side: 1, turn: 0 });
      Object.assign(right, { x: x + gap, y, tx: x + gap, ty: y, chat: 4, side: -1, turn: 1 });
      left.icon = hash(`${left.face.id}-${right.face.id}`) % 4;
      right.icon = (left.icon + 1) % 4;
    }

    function walkStep(dt) {
      const walkers = actors.filter((a) => a.job === 'walk');
      for (const a of walkers) {
        a.cool -= dt;
        if (a.chat > 0) { a.chat -= dt; if (a.chat <= 0) { a.cool = 7; a.tx = a.x + a.side * -h; } continue; }
        const dx = a.tx - a.x;
        const dy = a.ty - a.y;
        const dist = Math.hypot(dx, dy);
        a.moving = dist > 2;
        if (a.moving) {
          const step = Math.min(dist, h * 0.32 * dt);
          a.x += dx / dist * step;
          a.y += dy / dist * step;
        } else if ((a.wait -= dt) <= 0) {
          a.tx = W * (0.08 + Math.random() * 0.84);
          a.ty = H * (0.62 + Math.random() * 0.23);
          a.wait = 1 + Math.random() * 3;
        }
        for (const b of walkers) {
          if (b === a) continue;
          const gx = a.x - b.x;
          const gy = (a.y - b.y) * 2.5;
          const d = Math.hypot(gx, gy);
          if (d < h * 0.75 && a.cool <= 0 && b.cool <= 0 && !(b.chat > 0)) { meet(a, b); break; }
          if (d < h * 0.55 && d > 0) a.x += gx / d * h * 0.25 * dt; // 重ならないように少し離れる
        }
        a.x = clamp(a.x, h * 0.34, W - h * 0.34);
      }
    }

    function drawPark() {
      const s = scale();
      const list = [];
      const { swing, bench, slide, ball } = spots;
      // ブランコ
      const top = swing.y - h * 1.5;
      list.push({ y: swing.y - 4, draw() {
        for (const x of [swing.x - h * 0.8, swing.x + h * 0.8]) {
          stroke(ctx, '#d9594c', 5, [[x - h * 0.14, swing.y], [x, top], [x + h * 0.14, swing.y]]);
        }
        stroke(ctx, '#d9594c', 6, [[swing.x - h * 0.8, top], [swing.x + h * 0.8, top]]);
        for (let n = 0; n < 2; n++) {
          const px = swing.x + (n ? 1 : -1) * h * 0.36;
          const rider = actors.find((a) => a.job === 'swing' && a.n === n);
          const angle = rider ? Math.sin(time * 2 + n * 2) * 0.24 : 0;
          ctx.save();
          ctx.translate(px, top);
          ctx.rotate(angle);
          const len = h * 1.25;
          for (const x of [-h * 0.2, h * 0.2]) stroke(ctx, '#8b909c', 2, [[x, 0], [x, len]]);
          if (rider) {
            person(ctx, sprites, rider.face, 0, len + h * 0.08, s, { sit: true, armL: 1.5, armR: 1.5 });
          }
          box(ctx, -h * 0.24, len, h * 0.48, 6, 3, '#9c6b45');
          ctx.restore();
          if (rider) hit(rider.face, px - Math.sin(angle) * len, top + Math.cos(angle) * len + h * 0.08);
        }
      } });
      // ベンチ
      list.push({ y: bench.y, draw() {
        box(ctx, bench.x - h * 0.75, bench.y - h * 0.56, h * 1.5, h * 0.12, 4, '#b47c4d');
        for (const x of [-0.62, 0.62]) box(ctx, bench.x + h * x - 3, bench.y - h * 0.52, 6, h * 0.52, 2, '#6b4a3a');
        box(ctx, bench.x - h * 0.8, bench.y - h * 0.27, h * 1.6, h * 0.11, 4, '#c98f5c');
        for (const a of actors.filter((p) => p.job === 'bench')) {
          const x = bench.x + (a.n ? 1 : -1) * h * 0.36;
          person(ctx, sprites, a.face, x, bench.y - h * 0.11, s, { sit: true, tilt: (a.n ? -1 : 1) * (0.05 + Math.sin(time * 1.4) * 0.04) });
          hit(a.face, x, bench.y - h * 0.11);
          if ((time + a.n * 2.5) % 5 < 2) bubble(ctx, x + (a.n ? 1 : -1) * h * 0.2, bench.y - h * 1.22, h * 0.14, a.n ? 1 : 0);
        }
      } });
      // すべり台
      const sw = h * 0.75;
      const high = h * 0.85;
      list.push({ y: slide.y - 2, draw() {
        for (const x of [-sw, -sw * 0.55]) stroke(ctx, '#4576bd', 5, [[slide.x + x, slide.y], [slide.x + x, slide.y - high - h * 0.25]]);
        for (let i = 1; i < 6; i++) stroke(ctx, '#4576bd', 3, [[slide.x - sw, slide.y - high * i / 6], [slide.x - sw * 0.55, slide.y - high * i / 6]]);
        box(ctx, slide.x - sw, slide.y - high, sw * 0.7, 8, 3, '#4576bd');
        stroke(ctx, INK, 13, [[slide.x - sw * 0.35, slide.y - high + 3], [slide.x + sw * 0.95, slide.y - 6]]);
        stroke(ctx, '#f3b843', 9, [[slide.x - sw * 0.35, slide.y - high + 3], [slide.x + sw * 0.95, slide.y - 6]]);
        const a = actors.find((p) => p.job === 'slide');
        if (!a) return;
        const phase = still ? 0.55 : (time / 6) % 1; // のぼる → 上で待つ → すべる → 戻る
        const mix = (p, q, t) => p + (q - p) * t;
        const climbX = slide.x - sw * 0.78;
        let x = climbX;
        let y = slide.y;
        let pose = { armL: 1.9, armR: 1.9, footL: Math.max(0, Math.sin(time * 9)) * 14, footR: Math.max(0, -Math.sin(time * 9)) * 14 };
        if (phase < 0.35) y = mix(slide.y, slide.y - high, phase / 0.35);
        else if (phase < 0.55) { y = slide.y - high; pose = { armL: 2, armR: 2 }; }
        else if (phase < 0.72) {
          const t = ((phase - 0.55) / 0.17) ** 1.6;
          x = mix(slide.x - sw * 0.35, slide.x + sw * 0.85, t);
          y = mix(slide.y - high, slide.y - 8, t);
          pose = { sit: true, armL: 2.1, armR: 2.1, tilt: -0.15 };
        } else {
          const t = (phase - 0.72) / 0.28;
          x = mix(slide.x + sw * 0.85, climbX, t);
          y = slide.y + Math.sin(t * Math.PI) * h * 0.2;
          pose = { footL: Math.max(0, Math.sin(time * 9)) * 14, footR: Math.max(0, -Math.sin(time * 9)) * 14 };
        }
        person(ctx, sprites, a.face, x, y, s, pose);
        hit(a.face, x, y);
      } });
      // ボール遊び
      const players = actors.filter((a) => a.job === 'ball');
      if (players.length === 2) {
        const phase = still ? 0.3 : (time / 1.4) % 2;
        const t = phase < 1 ? phase : 2 - phase;
        players.forEach((a) => {
          const x = ball.x + (a.n ? ball.dx : 0);
          const near = a.n ? t > 0.82 : t < 0.18;
          list.push({ y: ball.y, draw() {
            person(ctx, sprites, a.face, x, ball.y, s, { armL: near ? 1.9 : 0.6, armR: near ? 1.9 : 0.6, lift: near ? 14 : 0, tilt: a.n ? -0.08 : 0.08 });
            hit(a.face, x, ball.y);
          } });
        });
        list.push({ y: ball.y + 1, draw() {
          const x = ball.x + h * 0.3 + t * (ball.dx - h * 0.6);
          const y = ball.y - h * 0.35 - Math.sin(t * Math.PI) * h * 0.8;
          oval(ctx, x, ball.y, h * 0.1, h * 0.025, 'rgba(40,60,20,.2)');
          oval(ctx, x, y, h * 0.12, h * 0.12, '#fff', INK, 2);
          shape(ctx, '#e0605a', null, 0, (c) => { c.moveTo(x, y); c.arc(x, y, h * 0.11, time * 4, time * 4 + 1.6); });
          shape(ctx, '#4576bd', null, 0, (c) => { c.moveTo(x, y); c.arc(x, y, h * 0.11, time * 4 + 3.1, time * 4 + 4.7); });
        } });
      }
      // 歩く人・話す人
      for (const a of actors.filter((p) => p.job === 'walk')) {
        list.push({ y: a.y, draw() {
          const beat = time * 8 + a.k;
          let pose;
          if (a.chat > 0) {
            const mine = Math.floor(a.chat / 1) % 2 === a.turn;
            pose = { tilt: a.side * 0.07, lift: mine ? Math.abs(Math.sin(beat)) * 6 : 0, armR: a.side > 0 && mine ? 1.4 : 0.3, armL: a.side < 0 && mine ? 1.4 : 0.3 };
          } else if (a.moving) {
            pose = { footL: Math.max(0, Math.sin(beat)) * 12, footR: Math.max(0, -Math.sin(beat)) * 12, armL: 0.3 + Math.sin(beat) * 0.3, armR: 0.3 - Math.sin(beat) * 0.3, tilt: Math.sin(beat) * 0.04 };
          } else {
            pose = { lift: Math.sin(time * 1.3 + a.k) > 0.92 ? Math.abs(Math.sin(beat)) * 22 : 0 };
          }
          shadow(a.x, a.y);
          person(ctx, sprites, a.face, a.x, a.y, s, pose);
          hit(a.face, a.x, a.y);
        } });
      }
      list.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
      for (const a of actors) {
        if (a.job === 'walk' && a.chat > 0 && Math.floor(a.chat) % 2 === a.turn) bubble(ctx, a.x, a.y - h * 1.12, h * 0.14, a.icon);
      }
    }

    const shadow = (x, y, color = 'rgba(40,30,20,.18)') => oval(ctx, x, y, h * 0.24, h * 0.055, color);

    /* スタジオ */
    function setupStudio() {
      const groups = bands(faces);
      const tall = W < 700;
      const bw = tall ? W : W / groups.length;
      const bh = tall ? H / groups.length : H;
      // 1組だけのときは、広い部屋のまん中に寄せる
      const inner = Math.min(bw, tall ? bw : bh * 1.1);
      h = clamp(Math.min(inner * 0.27, bh * 0.37), 44, 150);
      studio = groups.map((members, i) => ({
        x: tall ? 0 : i * bw, y: tall ? i * bh : 0, w: bw, h: bh, inner,
        members: members.map((m) => ({ face: m.person, role: m.role })),
      }));
    }

    const STUDIO_POS = { dr: [0.63, 0.32], key: [0.25, 0.3], gt: [0.14, 0.88], vo: [0.44, 0.94], ba: [0.84, 0.86] };

    function drawStudio() {
      const s = scale();
      studio.forEach((b, i) => {
        const floor = b.y + b.h * 0.42;
        const left = b.x + (b.w - b.inner) / 2;
        const at = (role) => [left + b.inner * STUDIO_POS[role][0], floor + (b.y + b.h - floor) * STUDIO_POS[role][1]];
        studioBackground(ctx, b.x, b.y, b.w, b.h, i);
        amp(ctx, left + b.inner * 0.09, floor + (b.y + b.h - floor) * 0.3, s * 0.9);
        amp(ctx, left + b.inner * 0.9, floor + (b.y + b.h - floor) * 0.34, s, '#6b4a3a');
        for (const role of ['key', 'dr', 'gt', 'ba', 'vo']) {
          const [x, y] = at(role);
          const m = b.members.find((p) => p.role === role);
          if (!m) { // いないパートは楽器だけ置く
            ctx.save();
            ctx.translate(x - 120 * s, y - 282 * s);
            ctx.scale(s, s);
            if (role === 'dr') drums(ctx);
            else if (role === 'key') keyboard(ctx);
            else if (role === 'vo') micStand(ctx);
            else { ctx.translate(0, 30); guitar(ctx, role === 'ba'); }
            ctx.restore();
            continue;
          }
          shadow(x, y);
          person(ctx, sprites, m.face, x, y, s, playing(role, time, hash(`s${m.face.id}`) % 6));
          hit(m.face, x, y);
        }
        for (let n = 0; n < 3; n++) {
          const p = (time * 0.35 + n / 3 + i * 0.17) % 1;
          ctx.globalAlpha = Math.sin(p * Math.PI);
          note(ctx, left + b.inner * (0.34 + n * 0.17), floor - b.h * 0.04 - p * b.h * 0.2, h * 0.09, ['#4576bd', '#d9594c', '#47a374'][n]);
          ctx.globalAlpha = 1;
        }
      });
    }

    /* ライブ */
    function setupLive() {
      const tall = W < 700;
      h = clamp(Math.min(W * 0.21, H * 0.17), 56, 120);
      const { band, crowd } = stage(faces);
      const cols = tall ? 5 : 10;
      const total = Math.max(crowd.length, cols * 2); // 少ないときは影の客で埋める
      const rows = Math.ceil(total / cols);
      actors = band.map((m) => ({ face: m.person, role: m.role }));
      // 顔のある客は、前の列のまん中寄りに立つ
      const seats = [];
      for (let i = 0; i < rows * cols; i++) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        seats.push({ x: W * (col + 0.3 + (row % 2) * 0.4) / cols, y: H * (rows === 1 ? 0.9 : 0.77 + 0.21 * row / (rows - 1)), rank: Math.abs(col - (cols - 1) / 2) + Math.abs(row - (rows - 1) / 2) * 2 });
      }
      const order = [...seats].sort((a, b) => a.rank - b.rank);
      order.forEach((seat, i) => { seat.face = crowd[i] || null; });
      studio = seats;
    }

    const LIVE_POS = { dr: [0.5, 0.39], key: [0.77, 0.41], gt: [0.17, 0.53], vo: [0.47, 0.56], ba: [0.83, 0.54] };

    function drawLive() {
      const s = scale();
      const inner = Math.min(W, H * 1.2);
      const left = (W - inner) / 2;
      ['#ff5f6d', '#ffd35c', '#5ce1ff', '#b37bff'].forEach((color, i) => {
        const x = W * (0.14 + i * 0.24);
        const to = x + Math.sin(time * 0.9 + i * 1.7) * W * 0.2;
        ctx.globalAlpha = 0.17 + Math.sin(time * 3 + i) * 0.05;
        poly(ctx, color, null, 0, [[x - 8, 16], [x + 8, 16], [to + W * 0.09, H * 0.57], [to - W * 0.09, H * 0.57]]);
        ctx.globalAlpha = 1;
        box(ctx, x - 11, 8, 22, 18, 6, '#555b68');
        oval(ctx, x, 26, 8, 4, color);
      });
      amp(ctx, left + inner * 0.06, H * 0.47, s);
      amp(ctx, left + inner * 0.94, H * 0.47, s);
      for (const role of ['dr', 'key', 'gt', 'ba', 'vo']) {
        const a = actors.find((p) => p.role === role);
        const x = left + inner * LIVE_POS[role][0];
        const y = H * LIVE_POS[role][1];
        if (!a) {
          if (role === 'dr') {
            ctx.save();
            ctx.translate(x - 120 * s, y - 282 * s);
            ctx.scale(s, s);
            drums(ctx);
            ctx.restore();
          }
          continue;
        }
        shadow(x, y, 'rgba(0,0,0,.3)');
        person(ctx, sprites, a.face, x, y, s, playing(role, time, hash(`l${a.face.id}`) % 6));
        hit(a.face, x, y);
      }
      studio.forEach((seat, i) => {
        const beat = time * 6 + (i * 1.9) % 6;
        const jump = Math.abs(Math.sin(beat / 2)) * 24;
        if (!seat.face) {
          const y = seat.y - jump * s * 0.6;
          ctx.globalAlpha = 0.55;
          oval(ctx, seat.x, y - h * 0.16, h * 0.2, h * 0.24, '#140f24');
          oval(ctx, seat.x, y - h * 0.5, h * 0.2, h * 0.2, '#140f24');
          ctx.globalAlpha = 1;
          return;
        }
        const up = i % 3 !== 0;
        const color = ['#ff5f6d', '#ffd35c', '#5ce1ff', '#8affa0'][i % 4];
        const arm = up ? 2.05 + Math.sin(beat) * 0.25 : 0.4;
        person(ctx, sprites, seat.face, seat.x, seat.y, s * 0.9, {
          lift: jump, armL: arm, armR: up && i % 2 ? arm : 0.4,
          front: up ? (c) => { stroke(c, color, 8, [[89 - Math.sin(arm) * 42, 197 + Math.cos(arm) * 42], [89 - Math.sin(arm) * 70, 197 + Math.cos(arm) * 70]]); } : null,
        });
        hit(seat.face, seat.x, seat.y - jump * s);
      });
    }

    function hit(face, x, y) {
      hits.push({ face, x, y, x0: x - h * 0.27, x1: x + h * 0.27, y0: y - h, y1: y });
    }

    function nameTag() {
      const found = [...hits].reverse().find((b) => b.face.id === marked);
      if (!found) return;
      const style = getComputedStyle(canvas);
      ctx.font = `700 13px ${style.fontFamily}`;
      const w = ctx.measureText(found.face.name).width + 18;
      const x = clamp(found.x - w / 2, 2, W - w - 2);
      const y = clamp(found.y - h - 26, 2, H - 24);
      box(ctx, found.x - h * 0.32, found.y - h * 1.03, h * 0.64, h * 1.07, 12, null, '#fff', 5);
      box(ctx, found.x - h * 0.32, found.y - h * 1.03, h * 0.64, h * 1.07, 12, null, '#d90f0f', 2.5);
      box(ctx, x, y, w, 22, 11, '#fff', INK, 2);
      ctx.fillStyle = INK;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(found.face.name, x + w / 2, y + 12);
    }

    function draw(dt) {
      if (!W) return;
      time += dt;
      hits = [];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(back, 0, 0, W, H);
      if (room === 'park') {
        if (dt) walkStep(dt);
        drawPark();
      } else if (room === 'studio') drawStudio();
      else drawLive();
      nameTag();
    }

    function frame(now) {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      draw(dt);
      raf = requestAnimationFrame(frame);
    }

    function run() {
      const go = active && !still && !document.hidden;
      if (go && !raf) { last = 0; raf = requestAnimationFrame(frame); }
      if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    function layout() {
      const width = canvas.clientWidth;
      if (!width) return;
      W = width;
      H = Math.round(W < 700 ? W * 1.5 : Math.min(W * 0.58, 640));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.height = `${H}px`;
      back.width = canvas.width;
      back.height = canvas.height;
      const b = back.getContext('2d');
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (room === 'park') { setupPark(); parkBackground(b, W, H, h / 100); }
      else if (room === 'studio') setupStudio();
      else { setupLive(); liveBackground(b, W, H); }
      sprites.size(scale() * dpr);
      draw(0);
    }

    function pick(e) {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      return [...hits].reverse().find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)?.face || null;
    }

    function mark(id) {
      if (marked === id) return;
      marked = id;
      redraw();
    }

    canvas.addEventListener('click', (e) => { const face = pick(e); if (face) opts.onPick?.(face); });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const face = pick(e);
      canvas.style.cursor = face ? 'pointer' : '';
      mark(face?.id ?? null);
    });
    canvas.addEventListener('pointerleave', () => mark(null));
    document.addEventListener('visibilitychange', run);
    let width = 0;
    new ResizeObserver(() => { if (canvas.clientWidth !== width) { width = canvas.clientWidth; layout(); } }).observe(canvas);

    return {
      show(nextRoom, list) {
        room = nextRoom;
        faces = list;
        marked = null;
        active = true;
        width = canvas.clientWidth;
        layout();
        run();
      },
      stop() { active = false; run(); },
      mark,
    };
  }

  const FaceWorld = { ROOMS, CAPS, assign, versionOf, pageOf, bands, stage, create, makeSprites, person, enjoy };

  if (typeof module !== 'undefined' && module.exports) module.exports = FaceWorld;
  else root.FaceWorld = FaceWorld;
})(this);
