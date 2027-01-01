/* アビーコレクションの人形（assets/face_model.js）。node v3/tests/face_model.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
// 顔の絵は画面が無いと描けないので、何もしない代わりを置く
const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
globalThis.Image = class { set src(v) { queueMicrotask(() => this.onload?.()); } decode() { return Promise.resolve(); } };
globalThis.URL.createObjectURL ??= () => 'blob:x';

const THREE = await import('../assets/toon/vendor/three.module.js');
const { createPerson } = await import('../assets/face_model.js');
const { pose } = await import('../assets/face_pose.js');

/** 頂点の世界の位置。test(色) に合う点だけ（test が無ければ全部） */
function points(mesh, test) {
  const { position, color } = mesh.geometry.attributes;
  const out = [];
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    if (test && !test(c.fromBufferAttribute(color, i))) continue;
    const v = new THREE.Vector3().fromBufferAttribute(position, i);
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(i, v);
    out.push(v.applyMatrix4(mesh.matrixWorld));
  }
  return out;
}

const gold = new THREE.Color(FaceParts.COLORS.glassesColor[4]);
const isFrame = (c) => Math.abs(c.r - gold.r) + Math.abs(c.g - gold.g) + Math.abs(c.b - gold.b) < 0.02;
let count = 0;
for (const [name, extra] of [['立っている', {}], ['眼鏡を上へ大きく', { glassesY: -4, glassesSize: 4 }]]) {
  const person = createPerson({ glasses: FaceParts.RIMLESS, glassesColor: 4, lens: 1, topColor: 0, bottomColor: 0, hairFront: 0, hairBack: 0, ...extra }, [], { detail: 2 });
  for (const [action, t] of [['stand', 0], ['walk', 0.4], ['walk', 1.3]]) {
    pose(person, action, t, {});
    person.group.updateMatrixWorld(true);
    // 左右の輪は、顔の中心より前にある。レンズは頭と同じ動きをする
    // 頭の向きに左右されないように、頭の骨から見た位置で比べる
    const toHead = person.bones.head.matrixWorld.clone().invert();
    const centre = (list) => new THREE.Box3().setFromPoints(list.map((v) => v.applyMatrix4(toHead))).getCenter(new THREE.Vector3());
    const lens = centre(person.lenses.flatMap((m) => points(m)));
    const rim = centre(points(person.mesh, isFrame));
    assert.ok(Math.abs(lens.x - rim.x) < 0.02 && Math.abs(lens.y - rim.y) < 0.02, `${name} ${action}: レンズ ${lens.x.toFixed(3)},${lens.y.toFixed(3)} 縁 ${rim.x.toFixed(3)},${rim.y.toFixed(3)}`);
  }
  person.dispose();
  count++;
  console.log(`  ok   眼鏡の縁とレンズの中心が合う（${name}）`);
}
// ヘッドの色（木・胴と同じ・黒）は、選べる形のすべてで変わる
const { createGuitar, createBass, createKeyboard, hasScrews, fHoleShapes, isHeadless } = await import('../assets/face_items.js');
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
  const [min, max] = FaceParts.FIELDS[`${pre}Shape`];
  for (const color of [4, 11]) { // 単色と、縁から色が変わるもの
    for (let shape = min; shape <= max; shape++) {
      if (FaceParts.HIDDEN_SHAPES[`${pre}Shape`].includes(shape) || (pre === 'gt' && isHeadless(shape))) continue; // ヘッドの無い形は色を選ばない
      const looks = [0, 1, 2].map((head) => {
        const item = create(FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Color`]: color, [`${pre}Head`]: head }), 1);
        const colors = [];
        item.traverse((m) => { if (m.isMesh) colors.push(m.geometry.attributes.color.array.join()); });
        return colors.join();
      });
      assert.equal(new Set(looks).size, 3, `${pre}Shape ${shape} 色 ${color}: ヘッドの色が変わらない`);
    }
  }
}
count++;
console.log('  ok   ヘッドの色を選べる（すべての形）');
// ネックの色は、標準（と同じ色のメイプル）のほかはすべて違う。リアルのレスポールは胴の裏も変わる
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
  const key = `${pre}Wood`;
  const ids = Array.from({ length: FaceParts.FIELDS[key][1] + 1 }, (_, i) => i);
  assert.equal(ids.length, FaceParts.NECK_COLORS.length, `${key}: 範囲と色の数が違う`);
  for (const real of [false, true]) {
    const looks = ids.map((i) => create({ ...FaceParts.normalize({ [key]: i }), real }, 1).geometry.attributes.color.array.join());
    assert.equal(looks[0], looks[1], `${key}: 標準がメイプルではない`);
    assert.equal(new Set(looks.slice(0, FaceParts.NECK_PICK)).size, FaceParts.NECK_PICK - 1, `${key}: 色が変わらない`);
    assert.ok(new Set(looks.slice(FaceParts.NECK_PICK)).size > 40, `${key}: 胴の色から選んだ色が変わらない`);
  }
}
const behind = (gtWood) => { // 胴の裏の色
  const { position, color } = createGuitar({ ...FaceParts.normalize({ gtShape: 2, gtColor: 3, gtWood }), real: true }, 1).geometry.attributes;
  const seen = new Set();
  for (let i = 0; i < position.count; i++) if (position.getY(i) < -0.1 && position.getZ(i) < -0.02) seen.add(new THREE.Color().fromBufferAttribute(color, i).getHexString());
  return seen;
};
const cherry = new THREE.Color(FaceParts.NECK_COLORS[7]).getHexString();
assert.ok(behind(7).has(cherry) && !behind(0).has(cherry), 'レスポールの裏の色が変わらない');
{ // PRS の裏は表と別の色を選べる（gtBack は 表と同じ 0、色 n-1 は n）
  const backOf = (gtBack) => { const { position, color } = createGuitar({ ...FaceParts.normalize({ gtShape: 9, gtColor: 3, gtBack }), real: true }, 1).geometry.attributes; const seen = new Set(); for (let i = 0; i < position.count; i++) if (position.getY(i) < -0.1 && position.getZ(i) < -0.02) seen.add(new THREE.Color().fromBufferAttribute(color, i).getHexString()); return seen; };
  const blue = new THREE.Color(FaceParts.INSTRUMENT_COLORS[4]).getHexString();
  assert.ok(backOf(5).has(blue) && !backOf(0).has(blue), 'PRS の裏の色が選べない');
}
{ // 後から足した胴の色は、保存済みのネックの木（71〜76）の番号をずらさない
  assert.deepEqual(FaceParts.NECK_COLORS.slice(71, 77), [19, 47, 49, 25, 46, 48].map((i) => FaceParts.INSTRUMENT_COLORS[i]), 'ネックの木の番号がずれた');
  FaceParts.INSTRUMENT_COLORS.forEach((hex, i) => {
    assert.equal(FaceParts.NECK_COLORS[FaceParts.neckPickOf(i)], hex, `色 ${i}: ネックの番号が違う`);
    assert.equal(FaceParts.neckPaintOf(FaceParts.neckPickOf(i)), i);
  });
  for (const i of [0, 20, 71, 76]) assert.equal(FaceParts.neckPaintOf(i), -1, `ネック ${i}: 木を塗装と読んだ`);
  // メタリック薄は、胴と、胴と同じ色で塗ったヘッドとネックに付く
  /** メタリック薄の面の点の高さ。質感は同じ名前どうしでまとまるので、名前の数でなく、付いている場所で確かめる */
  const metals = (o) => {
    const { geometry } = createGuitar({ ...FaceParts.normalize({ gtShape: 3, ...o }), real: true, skins: true }, 1);
    const { groups, index, attributes: { position }, userData: { finishes } } = geometry;
    return groups.filter((g) => { const [base, spec = ''] = finishes[g.materialIndex].split(':'); return ['body', 'wood'].includes(base) && spec.split('-')[4] === '3'; })
      .flatMap((g) => Array.from({ length: g.count }, (_, i) => position.getY(index ? index.getX(g.start + i) : g.start + i)));
  };
  const thin = { gtColor: 50, gtMetallic: 2 };
  const top = (o) => Math.max(...metals(o).slice(0, 1e5));
  const body = top(thin), head = top({ ...thin, gtHead: 61 }), neck = metals({ ...thin, gtWood: 77 });
  assert.ok(Number.isFinite(body), 'メタリック薄が胴に付かない');
  assert.ok(head > body + 0.3 && top({ ...thin, gtHead: 1 }) > body + 0.3, 'メタリック薄が、胴と同じ色のヘッドに付かない');
  assert.ok(neck.some((y) => y > body + 0.05 && y < head - 0.2), 'メタリック薄が、胴と同じ色のネックに付かない');
  for (const o of [{ gtColor: 50 }, { gtColor: 50, gtMetallic: 1 }, { gtColor: 20 }, { gtColor: 3, gtHead: 61, gtWood: 77 }]) assert.equal(metals(o).length, 0, `${JSON.stringify(o)}: 選んでいないのにメタリック薄になる`);
}
count++;
console.log('  ok   ネックの色を選べる');
// 木目: 種類と濃さで変わる。リアルの虎杢・キルト・バーズアイは胴の表だけ、ナチュラルと板目は裏とネックにも出る
{
  const look = (o) => { const { position, color } = createGuitar(FaceParts.normalize(o), 1).geometry.attributes; return position.count + color.array.join(); };
  assert.equal(new Set([...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((gtGrain) => look({ gtGrain })), ...[0, 2].map((gtGrainDepth) => look({ gtGrain: 3, gtGrainDepth }))]).size, 15, '木目が変わらない');
  assert.equal(FaceParts.normalize({ gtNatural: 1 }).gtGrain, 2, '前のナチュラルを引き継がない');
  assert.equal(FaceParts.normalize({ gtNatural: 1, gtGrain: 1 }).gtGrain, 1);
  for (const gtGrain of [1, 2, 3, 4, 5, 6, 7, 8, 9, 14, 15, 16, 17, 18, 19]) {
    const { finishes } = createGuitar({ ...FaceParts.normalize({ gtGrain }), real: true }, 1).geometry.userData;
    assert.ok(finishes.includes(`body:${gtGrain}-1-0`), `木目 ${gtGrain}: 胴の表に出ない`);
    assert.equal(finishes.some((f) => f.startsWith(`wood:${gtGrain}-1-0-`)), FaceParts.WOOD_GRAINS.includes(gtGrain), `木目 ${gtGrain}: ネックの木目が違う`);
    assert.equal(finishes.includes('body'), !FaceParts.WOOD_GRAINS.includes(gtGrain), `木目 ${gtGrain}: 胴の裏の木目が違う`);
  }
}
/** ネックや指板の木があり、どれにも加工とメタリックが付いていない（質感の名前は 種類-濃さ-加工-染め-メタリック-…） */
const plainWood = (finishes) => {
  const wood = finishes.filter((f) => f.startsWith('wood'));
  return wood.length > 0 && wood.every((f) => { const [, , age = '0', , metallic = '0'] = f.split('-'); return age === '0' && metallic === '0'; });
};
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) for (const age of [1, 2, 3, 4]) { // 加工は胴だけに付く
  const { finishes } = create({ ...FaceParts.normalize({ [`${pre}Age`]: age }), real: true }, 1).geometry.userData;
  assert.ok(finishes.includes(`body:0-1-${age}`) && plainWood(finishes), `${pre} 加工 ${age}`);
}
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) { // メタリックは胴だけに付く
  const { finishes } = create({ ...FaceParts.normalize({ [`${pre}Metallic`]: 1 }), real: true }, 1).geometry.userData;
  assert.ok(finishes.includes('body:0-1-0-0-1') && !finishes.includes('body') && plainWood(finishes), `${pre} メタリック`);
}
{ // ネックと指板の艶。質感の名前の最後の番号 = 1 グロス, 2 サテン, 3 オイル, 4 塗らないローズウッド, 5 エボニー
  const sheens = (create, o) => [...new Set(create({ ...FaceParts.normalize(o), real: true }, 1).geometry.userData.finishes.filter((f) => f.startsWith('wood:')).map((f) => Number(f.split('-')[7])))].sort();
  const cases = [
    [createGuitar, { gtShape: 0, gtNeck: 0 }, [1], 'メイプル指板はネックと同じ艶'], [createGuitar, { gtShape: 0, gtNeck: 1 }, [1, 4], 'ローズウッド指板は塗らない'],
    [createGuitar, { gtShape: 0, gtNeck: 8 }, [1, 5], 'エボニー指板は塗らない'], [createGuitar, { gtShape: 15, gtNeck: 0 }, [1, 2], 'サテンのネックでもヘッドの表はグロス'],
    [createGuitar, { gtShape: 15, gtNeck: 0, gtNeckFinish: 1 }, [1], '選んだ塗装が標準に勝つ'], [createGuitar, { gtShape: 0, gtNeck: 0, gtWood: 5 }, [2, 3], 'ローズウッドのネックは塗らない'],
    [createGuitar, { gtShape: 16, gtNeck: 1 }, [1], 'リッケンバッカーは指板も塗る'], [createBass, { baShape: 6, baNeck: 1 }, [1, 2, 4], 'TRBX はサテン'],
  ];
  for (const [create, o, want, name] of cases) assert.deepEqual(sheens(create, o), want, name);
  count++;
  console.log('  ok   ネックと指板の艶は、塗装と木の種類で変わる');
}
{ // 胴の艶。6 サテン, 7 マット。グロスは番号を付けない。塗ったネックは胴の艶に引きずられない
  const bodies = (create, o) => [...new Set(create({ ...FaceParts.normalize(o), real: true }, 1).geometry.userData.finishes.filter((f) => f.startsWith('body')).map((f) => Number(f.split('-')[7] || 1)))].sort();
  for (const [create, o, want] of [
    [createGuitar, { gtShape: 0 }, [1]], [createGuitar, { gtShape: 0, gtBodyFinish: 2 }, [6]], [createBass, { baShape: 1, baBodyFinish: 3, baAge: 2, baMetallic: 1 }, [7]],
    [createGuitar, { gtShape: 20 }, [6]], [createGuitar, { gtShape: 20, gtBodyFinish: 1 }, [1]], [createGuitar, { gtShape: 24 }, [6]], [createGuitar, { gtShape: 2, gtBodyFinish: 3, gtNeckFinish: 1 }, [1, 7]],
  ]) assert.deepEqual(bodies(create, o), want, `胴の艶 ${JSON.stringify(o)}`);
  count++;
  console.log('  ok   胴の艶は、選んだ塗装と形で変わる');
}
{ // 藍染めは胴の表だけを染め、コレクションでは頂点の色で描く
  const dyed = createGuitar({ ...FaceParts.normalize({ gtColor: 31 }), real: true }, 1).geometry.userData.finishes;
  assert.ok(dyed.includes('body:0-1-0-1') && dyed.includes('body:2-1-0') && plainWood(dyed), '藍染めの質感が違う');
  const { color } = createGuitar(FaceParts.normalize({ gtColor: 31 }), 1).geometry.attributes;
  assert.ok(new Set(color.array).size > 200, '藍染めの柄が出ない');
}
{ // 木目とバインディングは、ボディとヘッドを別に付け外しできる。前に保存した楽器は同じ見た目に引き継ぐ
  const { WOOD_GRAINS, normalize } = FaceParts;
  for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
    const finishes = (o) => create({ ...normalize({ [`${pre}Grain`]: 1, [`${pre}Head`]: 1, ...o }), real: true }, 1).geometry.userData.finishes;
    const faces = (o) => { // 木目の付く範囲 [胴, ヘッド]
      const { position, color } = create(normalize({ [`${pre}Grain`]: 7, [`${pre}Head`]: 1, [`${pre}Color`]: 3, ...o }), 1).geometry.attributes;
      const tones = [new Set(), new Set()];
      for (let i = 0; i < position.count; i++) if (position.getY(i) < 0 || position.getY(i) > 0.5) tones[position.getY(i) < 0 ? 0 : 1].add(new THREE.Color().fromBufferAttribute(color, i).getHexString());
      return tones.map((t) => t.size > 40);
    };
    for (const body of [0, 1]) for (const head of [0, 1]) {
      const o = { [`${pre}GrainBody`]: body, [`${pre}GrainHead`]: head };
      assert.deepEqual(faces(o), [body === 1, head === 1], `${pre} 木目 ${body}${head}: 付く場所が違う`);
      assert.equal(finishes(o).includes('body:1-1-0'), body + head > 0, `${pre} 木目 ${body}${head}: リアルの質感が違う`);
    }
    const count = (o) => create(normalize({ [`${pre}Bind`]: 1, ...o }), 1).geometry.attributes.position.count;
    const [none, body, head, both] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([b, h]) => count({ [`${pre}BindBody`]: b, [`${pre}BindHead`]: h }));
    assert.ok(body > none && head > none && both - none === body - none + head - none, `${pre}: バインディングの付く場所が違う`);
  }
  const old = (o) => { const p = normalize(o); return [p.gtBind, p.gtBindBody, p.gtBindHead, p.gtGrainBody, p.gtGrainHead]; };
  assert.deepEqual([old({ gtShape: 13, gtBind: 0, gtBindHead: 1 }), old({ gtShape: 6, gtBind: 0, gtBindHead: 1 }), old({ gtShape: 2, gtBind: 3, gtBindHead: 1 }), old({ gtShape: 11 })], [[1, 0, 1, 1, 0], [2, 0, 1, 1, 0], [3, 1, 1, 1, 0], [2, 0, 1, 1, 0]]);
  assert.deepEqual([{ gtGrain: WOOD_GRAINS[0] }, { gtGrain: 2, gtHead: 1 }, { gtGrain: 1 }, { gtShape: 10, gtGrain: 3 }, { gtGrain: 2, gtGrainHead: 0 }].map((o) => old(o)[4]), [1, 0, 0, 0, 0]);
}
count++;
console.log('  ok   木目の種類と濃さを選べる');
// ネジは楽器シミュレーターだけの項目。保存した見た目からは出ない
const jm = { gtShape: 3, gtGuard: 1 };
const size = (p) => createGuitar(p, 2).geometry.attributes.position.count;
const plain = size(FaceParts.normalize(jm));
assert.equal(size(FaceParts.normalize({ ...jm, screws: true })), plain, 'コレクションにネジが出る');
assert.ok(size({ ...FaceParts.normalize(jm), screws: true }) > plain, 'ネジが描かれない');
// 1本 = 丸 10 頂点 + 溝 4 頂点。'51 の駒の板のネジは、寄って見るときにブリッジと一緒に描くので数えない。ピックアップの枠のネジ（6本）も数える
for (const [pre, shape, guard, count] of [['gt', 6, 0, 0], ['gt', 3, 2, 37], ['gt', 3, 4, 33], ['gt', 6, 1, 17], ['gt', 0, 2, 23], ['gt', 1, 1, 17], ['gt', 1, 2, 24], ['gt', 1, 4, 22], ['ba', 0, 4, 11], ['ba', 0, 2, 22], ['ba', 0, 0, 9], ['ba', 1, 2, 26], ['ba', 1, 0, 16]]) {
  const bass = pre === 'ba';
  const many = (p) => (bass ? createBass : createGuitar)(p, 2).geometry.attributes.position.count;
  const p = FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Guard`]: guard });
  assert.equal(hasScrews(p, bass), count > 0);
  assert.equal(many({ ...p, screws: true }) - many(p), count * 14, `${pre}Shape ${shape} ${pre}Guard ${guard}: ネジの数`);
  assert.equal(many(FaceParts.normalize({ ...p, screws: true })), many(p), 'コレクションにネジが出る');
}
count++;
console.log('  ok   ネジはシミュレーターで選んだときだけ描く');
// 質感（材質の区分）はリアルモードだけ。コレクションは材質1つで、描画の回数を増やさない
for (const create of [createGuitar, createBass]) {
  const p = FaceParts.normalize({ gtShape: 5, baShape: 6 }); // 実物の寸法も裏の部品も持たない形
  const [toon, real] = [create(p, 2).geometry, create({ ...p, real: true }, 2).geometry];
  assert.equal(toon.groups.length, 0, 'コレクションの材質が分かれる');
  assert.equal(toon.userData.finishes, undefined);
  assert.ok(real.userData.finishes.includes('body') && real.userData.finishes.length <= 8, 'リアルの材質が分かれない');
  assert.ok(real.userData.finishes.includes(create === createBass ? 'string' : 'string:fine'), '巻き弦の質感がない');
  // 胴の縁の作り直しと裏の部品、サテンのネックで別に塗るヘッドの表で面の数は変わるが、大きくは増えない
  const added = (real.groups.reduce((sum, g) => sum + g.count, 0) - toon.index.count) / 3;
  assert.ok(added < 2400, `リアルで面が増えすぎる（${added}）`);
}
// キーボードは、リアルだけ角の丸みと印字を描く。コレクションには何体も並ぶので軽い形にする
for (const kbShape of [0, 1, 2, 3, 4, 5]) {
  const p = FaceParts.normalize({ kbShape });
  const [toon, real] = [createKeyboard(p).geometry, createKeyboard({ ...p, real: true }).geometry];
  assert.equal(toon.groups.length, 0, 'コレクションの材質が分かれる');
  assert.ok(real.userData.finishes.includes('satin') && real.userData.finishes.length <= 6, 'リアルの材質が分かれない');
  assert.ok(toon.index.count / 3 < 12000, `kbShape ${kbShape}: コレクションの面が多すぎる`);
  assert.ok(real.groups.reduce((sum, g) => sum + g.count, 0) / 3 < 50000, `kbShape ${kbShape}: リアルの面が多すぎる`);
}
count++;
console.log('  ok   リアルモードだけ材質を分ける');
// 裏の削りや部品が付く形は面が増える。胴の輪郭は曲がりに合わせて細かく割る（角ばらせない）ので、上限は6万6千面
for (const [create, parts] of [[createGuitar, { gtShape: 0 }], [createGuitar, { gtShape: 3 }], [createBass, { baShape: 0 }], [createGuitar, { gtShape: 2 }], [createGuitar, { gtShape: 9 }],
  ...[14, 15, 16, 17, 18, 19, 20, 21, 22].map((gtShape) => [createGuitar, { gtShape, gtColor: 0 }]),
  ...[12, 23, 24].map((gtShape) => [createGuitar, { gtShape }]),
  [createGuitar, { gtShape: 1, gtGuard: 4, gtGuardColor: 1 }], [createGuitar, { gtShape: 3, gtGuard: 4 }], [createBass, { baShape: 0, baGuard: 4, baGuardColor: 1 }],
  ...[8, 9, 10, 11, 12, 13].map((baShape) => [createBass, { baShape }])]) {
  const geometry = create({ ...FaceParts.normalize(parts), real: true }, 3).geometry;
  const faces = geometry.groups.reduce((sum, g) => sum + g.count, 0) / 3;
  const most = [12, 23, 24].includes(parts.gtShape) ? 92000 : parts.baShape > 7 ? 70000 : 66000; // グレッチは胴の丸みとビグスビーで6万6千面を超えるので、今より増えないことだけを見る。 5弦は、糸巻きと弦と駒とナットの溝が1つずつ多い。リッケンバッカーは、金具が多い
  assert.ok(faces < most, `${JSON.stringify(parts)}: リアルの面が多すぎる（${faces}）`);
}
{ // 4弦のヘッドはリアルだけ実物の長さ。'51 の駒は2つ。平らな裏にもぼかしが出る
  const { bodyOf, curveShape } = await import('../assets/guitar_shapes.js');
  const tall = (o, real) => { const { position } = createBass({ ...FaceParts.normalize(o), real }, 3).geometry.attributes; let y = -Infinity; for (let i = 0; i < position.count; i++) y = Math.max(y, position.getY(i)); return y; };
  for (const [baShape, long] of [[0, 221], [1, 217], [2, 218]]) {
    const { realHead } = bodyOf(FaceParts.normalize({ baShape }), true).curves;
    const top = Math.max(...curveShape(realHead.head, 1000).getPoints(20).map(({ y }) => y));
    assert.ok(Math.abs(top - long) < 2 && realHead.headScaleY === 1, `baShape ${baShape}: ヘッドの長さ ${top}`);
    assert.equal(bodyOf(FaceParts.normalize({ baShape: baShape + 8 }), true).curves.realHead, undefined, '5弦が4弦のヘッドになる');
  }
  assert.ok(tall({ baShape: 0 }, true) > tall({ baShape: 8 }, true) - 0.04, '4弦のヘッドが短い');
  assert.equal(bodyOf(FaceParts.normalize({ baShape: 0, baGuard: 4 }), true).curves.saddleBoxes.length, 2, "'51 の駒が2つでない");
  const { position, color } = createBass({ ...FaceParts.normalize({ baShape: 13, baColor: 39 }), real: true }, 3).geometry.attributes;
  const back = new Set();
  let low = 0;
  for (let i = 0; i < position.count; i++) if (position.getY(i) < 0.1) low = Math.min(low, position.getZ(i));
  for (let i = 0; i < position.count; i++) if (position.getY(i) < 0.1 && position.getZ(i) < low + 0.003) back.add(new THREE.Color().fromBufferAttribute(color, i).getHexString());
  assert.ok(back.size > 100, `4001 の裏が単色（${back.size}）`);
}
// ピックアップの周りの溝。寄って見るリアルだけに描き、選び直したどの種類にも付く
{
  const deep = new THREE.Color('#0b0b0d');
  const dark = (create, parts, real = true) => {
    const { color } = create({ ...FaceParts.normalize(parts), real }, 3).geometry.attributes;
    let n = 0;
    for (let i = 0; i < color.count; i++) if (Math.abs(color.getX(i) - deep.r) + Math.abs(color.getY(i) - deep.g) + Math.abs(color.getZ(i) - deep.b) < 1e-6) n++;
    return n;
  };
  for (const gtShape of [0, 1, 2, 3, 6, 7, 9, 12, 13, 14, 15, 21, 22, 23, 24]) assert.ok(dark(createGuitar, { gtShape }) > 0, `gtShape ${gtShape}: ピックアップの溝が無い`);
  for (const baShape of [0, 1, 2, 6, 7]) assert.ok(dark(createBass, { baShape }) > 0, `baShape ${baShape}: ピックアップの溝が無い`);
  for (const gtShape of [0, 2]) for (const type of [2, 3, 4, 5, 6]) assert.ok(dark(createGuitar, { gtShape, gtPuF: type, gtPuC: 1, gtPuR: type }) > 0, `gtShape ${gtShape} の種類 ${type}: 溝が無い`);
  for (const type of [2, 3, 4, 5, 6]) assert.ok(dark(createBass, { baShape: 0, baPuF: type, baPuR: type }) > 0, `ベースの種類 ${type}: 溝が無い`);
  // 磁石やネジの1本ずつの周りにも溝がある。2基外すと、磁石12本の穴（1つ12角）の分だけは必ず減る
  assert.ok(dark(createGuitar, { gtShape: 0 }) > dark(createGuitar, { gtShape: 0, gtPuF: 1, gtPuC: 1, gtPuR: 0 }) + 2 * 6 * 12, '磁石の周りの溝が無い');
  // ベースのピックアップの高さ。写真では胴から約11〜12mm。溝の一番低い所（胴の面）から磁石の穴までの高さで見る（1mm = 約 1/1069）
  for (const baShape of [0, 1, 2, 6, 7, 8, 9, 10, 11]) {
    const { color, position } = createBass({ ...FaceParts.normalize({ baShape }), real: true }, 3).geometry.attributes;
    const zs = [];
    for (let i = 0; i < color.count; i++) if (Math.abs(color.getX(i) - deep.r) + Math.abs(color.getY(i) - deep.g) + Math.abs(color.getZ(i) - deep.b) < 1e-6) zs.push(position.getZ(i));
    const high = (Math.max(...zs) - Math.min(...zs)) * 1069;
    assert.ok(high > 6.5 && high < 13.5, `baShape ${baShape}: ピックアップの高さが写真に合わない（${high.toFixed(1)}mm）`);
  }
  assert.equal(dark(createGuitar, { gtShape: 0 }, false), 0, 'デフォルメに溝が付いている');
}
// ストラトの裏蓋は、バネを隠して面を減らす。透明のときだけバネも残る
{
  const faces = (o) => createGuitar({ ...FaceParts.normalize({ gtShape: 0, ...o }), real: true }, 3).geometry.groups.reduce((sum, g) => sum + g.count, 0) / 3;
  const [open, shut, clear] = [faces({}), faces({ gtLid: 1, gtGuardColor: 0 }), faces({ gtLid: 1, gtGuardColor: 18 })];
  assert.ok(shut < open && clear > shut && clear < 66000, `裏蓋: 面の数（${open} / ${shut} / ${clear}）`);
}
// ドレッドノートは胴だけで6万6千面を超えるので、鳥のピックガードで増える分を見る
{
  const faces = (gtGuard) => createGuitar({ ...FaceParts.normalize({ gtShape: 10, gtGuard, gtGuardColor: 15 }), real: true }, 3).geometry.groups.reduce((sum, g) => sum + g.count, 0) / 3;
  for (const guard of [4, 5]) assert.ok(faces(guard) - faces(0) < 3000, `ドレッドノート ${guard}: 面が増えすぎる（${faces(guard) - faces(0)}）`);
}
count++;
console.log('  ok   リアルモードの面の数を抑える');
// バインディングの線と柄は、面が増える。どの種類も描けて、増え方を抑える
{
  const faces = (o) => createGuitar({ ...FaceParts.normalize({ gtShape: 2, gtBindBody: 1, gtBindHead: 1, ...o }), real: true }, 3).geometry.attributes;
  const plain = faces({ gtBind: 2 }).position.count;
  for (const type of [1, 2, 3, 4]) {
    const { position } = faces({ gtBind: type * 10 + 2 });
    assert.ok(position.count > plain && position.count < plain * 1.5, `種類 ${type}: 面の数（${plain} → ${position.count}）`);
    assert.ok(position.array.every(Number.isFinite), `種類 ${type}: 位置が数でない`);
  }
  // サイドは胴の側面だけ。表と裏の面には出ず、ヘッドは一重と同じ
  for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) for (const shape of FaceParts.SHAPE_DEFAULTS[pre].keys()) if (!FaceParts.HIDDEN_SHAPES[`${pre}Shape`].includes(shape)) for (const real of [true, false]) {
    const { userData: { parts: { names, owner } }, attributes: { position, normal } } = create({ ...FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Bind`]: 52, [`${pre}BindBody`]: 1, [`${pre}BindHead`]: 0, [`${pre}Line`]: 0 }), real, making: true }, 3).geometry;
    let many = 0;
    for (let i = 0; i < position.count; i++) if (names[owner[i]] === 'bind') { many++; assert.ok(Math.abs(normal.getZ(i)) < 0.9, `${pre} ${shape}: サイドが表か裏に出る`); }
    assert.ok(many > 0 && position.array.every(Number.isFinite), `${pre} ${shape}: サイドが描けない`);
  }
  assert.deepEqual(['gtBind', 'gtBindBody', 'gtBindHead'].map((k) => FaceParts.normalize({ gtShape: 11, ...Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS.gt[11]).map(([n, v]) => [`gt${n}`, v])) })[k]), [52, 1, 1], 'レブスターの標準は側面のクリーム');
  assert.equal(FaceParts.normalize({ gtBind: 20 }).gtBind, 0, '色の無い番号が残る');
  const toon = (v) => createGuitar(FaceParts.normalize({ gtShape: 2, gtBind: v }), 2).geometry.attributes.position.count;
  assert.equal(toon(22), toon(2), 'コレクションの面が増える');
}
count++;
console.log('  ok   バインディングは種類ごとに描ける');
// 追加のピックガードは、どの大きさでも元のものと違う形になり、位置が壊れない
for (const [pre, create, shape, guards] of [['gt', createGuitar, 1, [2, 4]], ['gt', createGuitar, 10, [2, 4, 5]], ['ba', createBass, 0, [2, 4]]]) for (const detail of [1, 2, 3]) for (const real of [false, true]) {
  const sizes = guards.map((v) => {
    const { array, count } = create({ ...FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Guard`]: v }), real }, detail).geometry.attributes.position;
    assert.ok(array.every(Number.isFinite), `${pre}Shape ${shape} ${pre}Guard ${v}: 位置が数でない`);
    return count;
  });
  assert.equal(new Set(sizes).size, guards.length, `${pre}Shape ${shape}: 追加のピックガードが描かれない`);
}
count++;
console.log('  ok   形ごとの追加のピックガードを描ける');
// ジャズマスターのプリセットなしとムスタングのスイッチなしは、部品が減るだけで胴とピックガードは同じ
for (const [gtShape, none] of [[3, 4], [14, 5]]) for (const real of [false, true]) {
  const [on, off] = [2, none].map((gtGuard) => { const g = createGuitar({ ...FaceParts.normalize({ gtShape, gtGuard }), real }, 3).geometry; g.computeBoundingBox(); return g; });
  assert.ok(off.attributes.position.array.every(Number.isFinite), 'プリセットなし: 位置が数でない');
  assert.ok(off.attributes.position.count < on.attributes.position.count, 'プリセットが残る');
  assert.deepEqual(off.boundingBox, on.boundingBox, 'プリセットなしで胴の大きさが変わる');
}
count++;
console.log('  ok   ジャズマスターのプリセットを外せる');
// 写真で測った形は、リアルモードだけネックが実物の長さになる
for (const gtShape of [0, 1]) for (const gtGuard of [1, 2]) {
  const p = FaceParts.normalize({ gtShape, gtGuard });
  const tall = (o) => { const g = createGuitar(o, 2).geometry; g.computeBoundingBox(); return g.boundingBox; };
  const [toon, real] = [tall(p), tall({ ...p, real: true })];
  assert.ok(real.max.y > toon.max.y + 0.03, `gtShape ${gtShape}: リアルのネックが伸びない`);
  assert.ok(Math.abs(real.min.y - toon.min.y) < 0.002, `gtShape ${gtShape}: 胴の下の端が動く`);
  assert.ok(real.max.x - real.min.x <= toon.max.x - toon.min.x + 1e-4, `gtShape ${gtShape}: 部品が胴からはみ出す`);
}
count++;
console.log('  ok   リアルモードだけネックを実物の長さにする');
// ほかの形も、リアルモードは全長と胴の幅の比が実物に近い（ギター 2.3〜3.3、ベース 2.9〜3.6）
for (const [create, key, shapes, low, high] of [[createGuitar, 'gtShape', [2, 3, 5, 6, 7, 8, 9, 10, 11], 2.3, 3.3], [createBass, 'baShape', [0, 1, 2, 6, 7, 8, 9, 10, 11, 12, 13], 2.9, 3.6]]) {
  for (const shape of shapes) {
    const g = create({ ...FaceParts.normalize({ [key]: shape }), real: true }, 2).geometry;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const ratio = (max.y - min.y) / (max.x - min.x);
    assert.ok(ratio > low && ratio < high, `${key} ${shape}: 全長と胴の幅の比が実物と違う（${ratio.toFixed(2)}）`);
  }
}
count++;
console.log('  ok   写真で測っていない形も、リアルモードはネックを実物の比にする');
// 5弦のベース: 弦・糸巻き・磁石が5弦分あり、弦は横に並んだ順に糸巻きへ行く。4弦の形は巻き込まない
{
  const { BASSES, FIVE_OF } = await import('../assets/guitar_shapes.js');
  assert.deepEqual(FIVE_OF, { 8: 0, 9: 1, 10: 2, 11: 6 }, '5弦の番号');
  for (const [five, four] of Object.entries(FIVE_OF)) {
    const [a, b] = [BASSES[five], BASSES[four]];
    assert.equal(a.strings, 5);
    assert.equal(b.strings, undefined, `${four}: もとの形まで5弦になる`);
    assert.equal(a.curves.pegs.length, 5, `${five}: 糸巻きの数`);
    assert.equal(a.curves.sides.length, 5, `${five}: つまみの側の数`);
    assert.equal(a.curves.body, b.curves.body, `${five}: 胴が4弦と違う`);
    assert.ok(a.curves.nut[2] > b.curves.nut[2], `${five}: ナットが4弦より広くない`);
    const [low, high] = [-1, 1].map((s) => a.curves.pegs.filter((_, i) => a.curves.sides[i] === s).map(([, y]) => y));
    assert.ok(low.every((y, i) => !i || y < low[i - 1]) && high.every((y, i) => !i || y > high[i - 1]), `${five}: 弦が交差する並び`);
    for (const [k, v] of Object.entries(FaceParts.SHAPE_DEFAULTS.ba[four])) assert.equal(FaceParts.SHAPE_DEFAULTS.ba[five][k], v, `${five}: 標準の ${k} が4弦と違う`);
    for (const kind of [2, 3, 4, 5, 6]) for (const color of [0, 1]) {
      const { position } = createBass({ ...FaceParts.normalize({ baShape: Number(five), baPuF: kind, baPuR: kind, baPuColor: color }), real: true }, 2).geometry.attributes;
      assert.ok(position.array.every(Number.isFinite), `${five}: ピックアップ ${kind} の位置が数でない`);
    }
  }
}
count++;
console.log('  ok   5弦のベースは4弦の胴に、5弦分の部品が付く');
// 装備: ピックアップフェンスは付けられる形だけ、フレットラップはどのベースにも付く
for (let shape = 0; shape <= FaceParts.FIELDS.baShape[1]; shape++) {
  if (FaceParts.HIDDEN_SHAPES.baShape.includes(shape)) continue;
  const made = (extra) => createBass({ ...FaceParts.normalize({ baShape: shape, ...extra }), real: true }, 3).geometry.attributes.position;
  const [plain, fence, wrap, rest] = [{}, { baFence: 1 }, { baWrap: 1 }, { baRest: 1 }].map(made);
  assert.equal(fence.count > plain.count, FaceParts.FENCE_SHAPES.includes(shape), `${shape}: ピックアップフェンスの有無が違う`);
  assert.ok(wrap.count > plain.count, `${shape}: フレットラップが付かない`);
  assert.ok(rest.count > plain.count, `${shape}: フィンガーレストが付かない`);
  for (const at of [fence, wrap, rest]) assert.ok(at.array.every(Number.isFinite), `${shape}: 装備の位置が数でない`);
}
count++;
console.log('  ok   ベースの装備は、付けられる形に描ける');
// f字孔: 付け外しできる形だけに描く。項目が無い（前に保存した顔）なら、もとから穴のある形だけに付く
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
  const shapeKey = `${pre}Shape`;
  assert.deepEqual(fHoleShapes(pre), FaceParts.F_HOLES[shapeKey], `${pre}: f字孔の絵がある形と、付け外しできる形が違う`);
  const [min, max] = FaceParts.FIELDS[shapeKey];
  const many = (p) => create(p, 1).geometry.attributes.position.count;
  for (let shape = min; shape <= max; shape++) {
    if (FaceParts.HIDDEN_SHAPES[shapeKey].includes(shape)) continue;
    const [off, on] = [0, 1].map((hole) => many(FaceParts.normalize({ [shapeKey]: shape, [`${pre}FHole`]: hole })));
    assert.equal(on > off, FaceParts.F_HOLES[shapeKey].includes(shape), `${shapeKey} ${shape}: f字孔の付け外しが違う`);
    assert.equal(many(FaceParts.normalize({ [shapeKey]: shape })), pre === 'gt' && [5, 12, 16, 17, 23, 24].includes(shape) ? on : off, `${shapeKey} ${shape}: 項目が無いときのf字孔が違う`);
  }
}
count++;
console.log('  ok   f字孔は選べる形だけに付け外しでき、前に保存した顔は変わらない');

// ヘッドのバインディング: 胴のバインディングと別に、どの形でも付け外しできる。前に保存した楽器には付かない
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
  const [min, max] = FaceParts.FIELDS[`${pre}Shape`];
  for (let shape = min; shape <= max; shape++) {
    if (FaceParts.HIDDEN_SHAPES[`${pre}Shape`].includes(shape) || (pre === 'gt' && isHeadless(shape))) continue;
    for (const real of [false, true]) {
      const many = (v) => create({ ...FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Bind`]: 0, ...v }), real }, 1).geometry.attributes.position.count;
      const [off, on] = [0, 1].map((v) => many({ [`${pre}BindHead`]: v }));
      assert.ok(on > off, `${pre}Shape ${shape}: ヘッドのバインディングが付かない`);
      assert.equal(many({}), pre === 'gt' && [11, 12, 13, 23].includes(shape) ? on : off, `${pre}Shape ${shape}: 項目が無いときのヘッドのバインディングが違う`);
    }
  }
}
count++;
console.log('  ok   ヘッドのバインディングは胴と別に付け外しでき、前に保存した楽器は変わらない');

// テールピースの「標準」: 選べる番号だけを並べ、最初に付いているものを必ず含む
const { STANDARD_BRIDGES } = await import('../assets/face_instrument_meta.js');
FaceParts.BRIDGES.forEach((bridges, shape) => {
  if (FaceParts.HIDDEN_SHAPES.gtShape.includes(shape) || shape === 10) return;
  const list = STANDARD_BRIDGES[shape];
  assert.ok(list?.every((v) => bridges.includes(v)), `gtShape ${shape}: 標準のブリッジに、選べない番号がある`);
  assert.ok(list.includes(FaceParts.SHAPE_DEFAULTS.gt[shape].Arm), `gtShape ${shape}: 最初のブリッジが標準に無い`);
});
count++;
console.log('  ok   テールピースの標準は、選べるものだけで、最初に付くものを含む');

// インレイ: どの形でも、形と色を別に選べる
const { INLAY_NAMES, INLAY_SWATCHES, INLAY_COLOR_NAMES, INSTRUMENT_COLOR_ORDER, INSTRUMENT_COLOR_NAMES } = await import('../assets/face_instrument_meta.js');
for (const [pre, create] of [['gt', createGuitar], ['ba', createBass]]) {
  assert.deepEqual([INLAY_NAMES.length, INLAY_SWATCHES.length, INLAY_COLOR_NAMES.length], [FaceParts.FIELDS[`${pre}Inlay`][1] + 1, FaceParts.FIELDS[`${pre}InlayColor`][1] + 1, FaceParts.FIELDS[`${pre}InlayColor`][1] + 1], 'インレイの名前か見本の数が違う');
  for (let shape = 0; shape <= FaceParts.FIELDS[`${pre}Shape`][1]; shape++) {
    if (FaceParts.HIDDEN_SHAPES[`${pre}Shape`].includes(shape)) continue;
    for (const real of [false, true]) {
      const make = (inlay, color) => create({ ...FaceParts.normalize({ [`${pre}Shape`]: shape, [`${pre}Inlay`]: inlay, [`${pre}InlayColor`]: color }), real }, 1).geometry.attributes;
      const none = make(0, 0).position.count;
      for (let i = 1; i < INLAY_NAMES.length; i++) {
        const { position } = make(i, 0);
        assert.ok(position.count > none, `${pre}Shape ${shape}: ${INLAY_NAMES[i]}のインレイが付かない`);
        assert.ok(!position.array.some(Number.isNaN), `${pre}Shape ${shape}: ${INLAY_NAMES[i]}のインレイの位置が壊れている`);
      }
      const [white, black] = [0, 1].map((c) => make(3, c));
      assert.equal(white.position.count, black.position.count, `${pre}Shape ${shape}: 色でインレイの形が変わる`);
      if (!real) assert.notDeepEqual([...white.color.array], [...black.color.array], `${pre}Shape ${shape}: インレイの色が変わらない`);
    }
  }
}
count++;
console.log('  ok   インレイはどの形でも、形と色を別に選べる');

// 指板の横の点: どの形でも低い弦の側だけに付き、インレイの有無では変わらない。色は指板の横の明るさで決まる
const { sideDots } = await import('../assets/guitar_inlay.js');
{
  const dotsOf = (frets, under, first) => {
    const added = [];
    sideDots({ add: (g, hex) => added.push([g, hex]) }, { top: 0.4, span: 0.6, frets, wide: (y) => 0.05 - y * 0.02, z: 0.012, under, radius: 0.001, first });
    return added;
  };
  assert.deepEqual([20, 21, 22, 24].map((n) => dotsOf(n, '#4f332a').length), [9, 10, 10, 12], '横の点: フレットの数と点の数が合わない');
  assert.equal(dotsOf(22, '#4f332a', true).length, 11, '横の点: グレッチの1フレットに点が付かない');
  const [dark, light] = ['#4f332a', '#f1e3bd'].map((c) => dotsOf(22, c));
  assert.ok(new Set(dark.map((d) => d[1])).size === 1 && dark[0][1] !== light[0][1], '横の点: 指板の横の明るさで色が変わらない');
  for (const [g] of dark) {
    const { position, normal } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const out = -(0.05 - position.getY(i) * 0.02) / 2 - position.getX(i);
      assert.ok(out > 0.0001 && out < 0.0002 && normal.getX(i) < -0.99, '横の点: 指板の横の面に沿っていない');
    }
  }
}
count++;
console.log('  ok   指板の横の点は、低い弦の側の面に沿って付く');

// テールピース: 選べる形のどれでも描けて、面が増えすぎない。テールピースの色は、形を変えずに色だけを変える
FaceParts.BRIDGES.forEach((bridges, shape) => {
  if (FaceParts.HIDDEN_SHAPES.gtShape.includes(shape) || shape === 10) return;
  const make = (gtArm, gtTail = 0, detail = 3) => createGuitar({ ...FaceParts.normalize({ gtShape: shape, gtArm, gtTail }), real: detail > 2 }, detail).geometry.attributes;
  const base = make(0);
  for (const v of bridges.filter((n) => n >= 12 || [0, 1, 2, 3, 12, 16, 23].includes(shape))) {
    const { position, color } = v ? make(v) : base;
    if ([0, 1, 2, 3, 12, 16, 23].includes(shape)) { // 作りの違う形だけで足りる
      const black = make(v, 3);
      assert.equal(position.count, black.position.count, `gtShape ${shape}: ブリッジ ${v} は色で形が変わる`);
      assert.ok(color.array.some((n, i) => n !== black.color.array[i]), `gtShape ${shape}: ブリッジ ${v} の色が変わらない`);
    }
    if (v < 12) continue;
    for (const a of [position, make(v, 0, 1).position]) assert.ok(!a.array.some(Number.isNaN), `gtShape ${shape}: ブリッジ ${v} の位置が壊れている`);
    assert.ok(position.count !== base.position.count || position.array.some((n, i) => n !== base.position.array[i]), `gtShape ${shape}: ブリッジ ${v} の形が標準と同じ`);
    assert.ok((position.count - base.position.count) / 3 < 12000, `gtShape ${shape}: ブリッジ ${v} の面が多すぎる`);
  }
});
count++;
console.log('  ok   テールピースは、選べる形のどれでも描ける');

const colorIds = FaceParts.INSTRUMENT_COLORS.map((_, i) => i);
assert.deepEqual([...INSTRUMENT_COLOR_ORDER].sort((a, b) => a - b), colorIds, '並び順に抜けか重なりがある');
assert.equal(INSTRUMENT_COLOR_NAMES.length, colorIds.length, '色の名前の数が違う');
for (const key of ['gtColor', 'baColor']) assert.equal(FaceParts.FIELDS[key][1], colorIds.length - 1, `${key}: 選べる色の数が違う`);
count++;
console.log('  ok   楽器の色は、並び順・名前・選べる数がそろっている');
const { createDrums, createAmp, STUDIO_LOOKS } = await import('../assets/face_items.js');
for (const [name, make, most] of [...STUDIO_LOOKS.map(({ kit }) => [`ドラム ${kit}`, () => createDrums(kit), 15000]), ...['stack', 'clean', 'bass'].map((kind) => [`アンプ ${kind}`, () => createAmp(kind), 5000])]) {
  const { geometry } = make();
  assert.ok(geometry.index.count / 3 < most, `${name}: 面が多すぎる（${geometry.index.count / 3}）`);
  assert.ok(geometry.attributes.position.array.every(Number.isFinite), `${name}: 位置が数でない`);
  geometry.computeBoundingBox();
  assert.ok(Math.abs(geometry.boundingBox.min.y) < 0.02, `${name}: 床に付いていない（${geometry.boundingBox.min.y}）`);
}
count++;
console.log('  ok   ドラムとアンプは床に付き、面が増えすぎない');
const { bevelPlies, GUARD_PLIES, pliesOf } = await import('../assets/guitar_guard.js');
{ // べっ甲の縁: 外から白・黒・白・べっ甲の順に、外側の高さから上の面まで続けて上がる。とがった角でも輪郭の外へ出ない
  const poly = [[0, 0], [0.1, 0], [0.1, 0.05], [0.004, 0.2], [0, 0.2]];
  const drawn = [];
  const top = bevelPlies({ add: (g, hex) => drawn.push([hex, g.attributes.position.array]) }, poly, 0, 0.0026, GUARD_PLIES, { hex: '#5c140c', finish: 'guard' });
  assert.deepStrictEqual(drawn.map(([hex]) => hex), ['#f4f2ee', '#17150f', '#f4f2ee', '#5c140c']);
  let from = 0;
  for (const [, at] of drawn) {
    const heights = at.filter((_, i) => i % 3 === 2);
    assert.ok(Math.abs(Math.min(...heights) - from) < 1e-6, '帯の間にすき間がある');
    from = Math.max(...heights);
    for (let i = 0; i < at.length; i += 3) assert.ok(at[i] > -1e-6 && at[i] < 0.1 + 1e-6 && at[i + 1] > -1e-6 && at[i + 1] < 0.2 + 1e-6, '輪郭の外へ出ている');
  }
  assert.ok(Math.abs(from - 0.0026) < 1e-6 && top.length >= 3);
}
count++;
// 実物どおりの重なり。1枚板（レスポールのクリーム、エクスプローラーの白、リッケンバッカーの白、'51）には線を付けない
assert.deepStrictEqual([['gt', 2, 1, 2], ['gt', 8, 2, 0], ['gt', 16, 2, 0], ['ba', 0, 4, 1]].map((v) => pliesOf(...v)), [null, null, null, null]);
assert.deepStrictEqual([['gt', 0, 2, 0], ['gt', 6, 1, 1], ['ba', 2, 2, 1]].map((v) => pliesOf(...v).filter(([, hex]) => hex).length), [1, 3, 1]);
console.log('  ok   ピックガードの縁は、実物どおりの層になる');
const { stage, unstage } = await import('../assets/instrument_stage.js');
const { buildInstrument } = await import('../assets/instrument_build.js');
{ // 組み立てモード: どの形も、部品の名前で切り分けたものを足すと元の形に戻り、胴の中は数の位置だけでできている
  const hidden = { gt: FaceParts.HIDDEN_SHAPES.gtShape || [], ba: FaceParts.HIDDEN_SHAPES.baShape || [] };
  for (const pre of ['gt', 'ba']) for (let shape = 0; shape <= FaceParts.FIELDS[`${pre}Shape`][1]; shape++) {
    if (hidden[pre].includes(shape)) continue;
    const label = `${pre}${shape}`;
    const defaults = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS[pre][shape]).map(([k, v]) => [pre + k, v]));
    const parts = FaceParts.normalize({ ...defaults, [`${pre}Shape`]: shape });
    const obj = buildInstrument(pre, { ...parts, real: true, screws: true, making: true, bareWood: '#cbb08c' }, 3);
    const source = obj.children[0];
    const { names } = source.geometry.userData.parts;
    for (const need of ['body', 'neck', 'bridge', 'string']) assert.ok(names.includes(need), `${label}: 部品 ${need} が無い`);
    const { inside } = source.userData;
    if (pre === 'ba' && inside.pocket && [0, 1, 2, 6, 7, 11].includes(parts.baShape)) { // ボルトの穴（底にあく小さい穴）が、差し込み口の幅と長さに収まる
      const { geometry: whole } = source;
      const { names, owner } = whole.userData.parts;
      const spot = (name) => { const [xs, ys] = [[], []]; for (let i = 0; i < owner.length; i++) if (names[owner[i]] === name) { xs.push(whole.attributes.position.getX(i)); ys.push(whole.attributes.position.getY(i)); } return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
      const [left, right, low] = spot('bolt');
      inside.pocket.open.computeBoundingBox();
      const { min, max } = inside.pocket.open.boundingBox;
      if (parts.baShape === 6 || parts.baShape === 11) assert.ok(max.x - min.x > (right - left) * 0.8 && min.y < low + 0.02, `${label}: ネックの差し込み口がボルトより狭い`);
    }
    if (shape !== FaceParts.ACOUSTIC || pre === 'ba') {
      assert.ok(inside.route || inside.rear, `${label}: 電装の穴が無い`);
      for (const need of ['pot', 'wire', 'jack', 'shaft']) assert.ok(names.includes(need), `${label}: 電装 ${need} が無い`);
    }
    for (const [hole, set] of Object.entries(inside)) for (const g of [set.mask, set.walls, set.frame].filter(Boolean)) {
      assert.ok(g.attributes.position.array.every(Number.isFinite), `${label}: ${hole} の位置が数でない`);
    }
    stage(obj, { show: names, cavity: [] });
    const drawn = obj.children[1].children.reduce((sum, m) => sum + m.geometry.index.count, 0);
    const { index, userData: { parts: { owner } } } = source.geometry;
    const plugged = index.array.filter((v) => names[owner[v]] === 'slot').length; // ナットの溝を埋める指板は、ナットを付けると出さない
    assert.strictEqual(drawn, index.count - plugged, `${label}: 切り分けで面が増減した`);
    unstage(obj);
    assert.ok(obj.children.length === 1 && source.visible && source.geometry.attributes.position, `${label}: 元の形に戻らない`);
  }
}
count++;
console.log('  ok   組み立てモードの部品と胴の中は、どの形でもそろっている');
console.log(`${count} 件成功`);
