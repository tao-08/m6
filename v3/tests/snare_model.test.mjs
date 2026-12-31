/* スネアの実物の3D（部品の位置・面の向き・叩いた所の読み取り）。node v3/tests/snare_model.test.mjs */
import assert from 'node:assert';

const stub = () => new Proxy(() => {}, { get: (t, k) => (k in t && k !== 'name' && k !== 'length' ? t[k] : k === 'width' ? 0 : stub()), set: (t, k, v) => { try { t[k] = v; } catch { /* 読むだけの名前 */ } return true; }, apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createSnare, SNARE_KINDS, TURNS } = await import('../assets/snare_model.js');
const THREE = await import('../assets/toon/vendor/three.module.js');
const close = (a, b, gap, message) => assert.ok(Math.abs(a - b) < gap, `${message}: ${a} と ${b}`);
const DEPTH = { carbonply: 139.7, lm402: 165.1 };

/** 閉じた形の体積。面が裏返っていると負になる */
function volume(geo) {
  const p = geo.attributes.position, [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()); let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
}
function check(kind, look) {
  const snare = createSnare(kind, look), label = `${kind} ${JSON.stringify(look)}`;
  let faces = 0;
  snare.object.traverse((o) => {
    if (!o.isMesh) return;
    const { position, normal, uv } = o.geometry.attributes;
    for (const list of [position, normal, uv]) for (const v of list.array) if (!Number.isFinite(v)) assert.fail(`${label} ${o.name}: 数でない値`);
    for (let i = 0; i < normal.count; i++) close(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 0.01, `${label} ${o.name}: 面の向きの長さ`);
    faces += position.count / 3 * (o.count ?? 1);
    // 閉じた部品は、面が外を向く
    if (['hoop top', 'hoop bottom', 'batter ring', 'reso ring', 'lug', 'gasket', 'strainer', 'strainer screws', 'badge back', 'plates'].includes(o.name)) assert.ok(volume(o.geometry) > 0, `${label} ${o.name}: 面が裏返っている`);
  });
  assert.ok(faces > 20000 && faces < 110000, `${label}: 面が ${faces}`);
  close(new THREE.Box3().setFromObject(snare.object).min.y, 0, 1e-6, `${label}: 床に着いていない`);
  return snare;
}

/** フープの、角度 deg（正面から +x へ）の所の高さの平均（mm） */
function hoopAt(snare, group, deg) {
  const p = snare.groups[group].children[0].geometry.attributes.position; let sum = 0, n = 0;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)) * 180 / Math.PI; if (Math.abs(((a - deg) % 360 + 540) % 360 - 180) < 1.5) { sum += p.getY(i); n++; } }
  assert.ok(n > 5, `${deg}度に点が無い`); return sum / n;
}
/** 締めた所だけフープが沈み、ゆるめると戻る */
function tuning(snare, kind) {
  const PITCH = 25.4 / 24, rest = [90, 270, 54].map((d) => hoopAt(snare, 'batterHoop', d)), under = hoopAt(snare, 'resoHoop', 18);
  const { angle } = snare.spot('batter', 0); close(angle, Math.PI / 2, 1e-6, `${kind}: 0番のボルト`);
  close(snare.spot('batter', 1).angle, Math.PI / 2 - Math.PI / 5, 1e-6, `${kind}: 上から見て右回り`);
  const one = Array(10).fill(TURNS.batter), high = snare.spot('batter', 0).point.y; one[0] += 2;
  snare.tune({ batter: one }, true);
  close(rest[0] - hoopAt(snare, 'batterHoop', 90), 2 * PITCH, 0.1, `${kind}: 締めた所の沈み`);
  close(rest[1] - hoopAt(snare, 'batterHoop', 270), 0, 0.01, `${kind}: 反対側は動かない`);
  assert.ok(Math.abs(rest[2] - hoopAt(snare, 'batterHoop', 54)) < 0.2, `${kind}: 隣のボルトは動かない`);
  close((high - snare.spot('batter', 0).point.y) * 1000, 2 * PITCH, 1e-3, `${kind}: ボルトもフープと同じだけ沈む`);
  const loose = Array(10).fill(TURNS.reso); loose[2] = 0; // 裏の2番 = 18度
  snare.tune({ reso: loose, strain: 9 }, true);
  close(under - hoopAt(snare, 'resoHoop', 18), TURNS.reso * PITCH, 0.1, `${kind}: 裏はゆるめると下がる`);
  assert.equal(snare.state.strain, 1, `${kind}: 上限で止まる`);
  snare.tune({ lever: false }); let n = 0; while (snare.tick(0.016) && n < 300) n++; assert.ok(n > 5 && n < 300, `${kind}: レバーの動きが止まらない`);
  snare.tune({ batter: Array(10).fill(TURNS.batter), reso: Array(10).fill(TURNS.reso), strain: 0.5, lever: true }, true);
  close(hoopAt(snare, 'batterHoop', 90), rest[0], 1e-3, `${kind}: 標準に戻る`);
}
/** 外す順と付ける順を守り、外した所は叩けない */
function removal(snare, kind) {
  const down = new THREE.Vector3(0, -1, 0), from = (x) => new THREE.Ray(new THREE.Vector3(x, 1, 0), down), gone = () => Object.keys(snare.parts).filter((n) => !snare.parts[n]).sort().join();
  assert.equal(snare.pick(from(0.05)), 'batterHead'); assert.equal(snare.pick(from(0.184)), 'batterHoop');
  snare.attach('batterHoop', false, true); assert.equal(gone(), 'batterHoop'); assert.equal(snare.touch(from(0.184)), null); assert.equal(snare.touch(from(0)).how, 'head');
  snare.attach('batterHoop', true, true);
  snare.attach('batterHead', false); assert.equal(gone(), 'batterHead,batterHoop');
  let n = 0; while (snare.tick(0.016) && n < 400) n++; assert.ok(n < 400, `${kind}: 外す動きが止まらない`);
  assert.equal(snare.groups.batter.visible, false); assert.equal(snare.touch(from(0)), null); assert.notEqual(snare.pick(from(0.05)), 'batterHead');
  snare.attach('resoHead', false, true); assert.equal(gone(), 'batterHead,batterHoop,resoHead,resoHoop,wires');
  snare.attach('batterHoop', true, true); snare.attach('wires', true, true); assert.equal(gone(), '');
}
const sound = await import('../assets/snare_sound.js');
if (sound.TURNS) assert.deepEqual({ ...TURNS }, { ...sound.TURNS }, '標準の締め具合が、音の側と違う');

for (const kind of SNARE_KINDS) {
  const snare = check(kind), { head, size } = snare;
  // フープの外側を含めた大きさ。胴の深さより、上下に 1cm 前後ずつ出る
  assert.ok(size.y * 1000 > DEPTH[kind] + 14 && size.y * 1000 < DEPTH[kind] + 32, `${kind}: 高さ ${size.y}`);
  assert.ok(size.x > 0.38 && size.x < 0.43, `${kind}: 幅 ${size.x}`);
  assert.equal(snare.groups.lugs.children.find((o) => o.name === 'lug').count, 10, `${kind}: ラグの数`);

  const down = new THREE.Vector3(0, -1, 0), tap = (x) => snare.touch(new THREE.Ray(new THREE.Vector3(x, 1, 0), down));
  assert.deepEqual([tap(0).how, tap(0).at], ['head', 0]);
  close(tap(head.radius / 2).at, 0.5, 1e-6, `${kind}: 半分の所`);
  assert.equal(tap(0.184).how, 'rim');
  assert.equal(tap(0.23), null);
  assert.equal(snare.touch(new THREE.Ray(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 1, 0))), null, `${kind}: 裏からは叩けない`);

  assert.equal(snare.tick(0.01), false);
  snare.shake(1); assert.equal(snare.tick(0.01), true);
  for (let i = 0; i < 100; i++) snare.tick(0.016);
  assert.equal(snare.tick(0.016), false, `${kind}: 揺れが止まらない`);
  const skin = snare.groups.batter.children[0].geometry.attributes.position;
  close(Math.max(...Array.from({ length: skin.count }, (_, i) => skin.getY(i))), DEPTH[kind] / 2, 1e-3, `${kind}: 揺れの後の打面`);
  tuning(snare, kind); removal(snare, kind);
  snare.dispose();
  // 部品の入れ替え
  for (const look of [{ hoop: 'diecast' }, { hoop: 'triple' }, { shell: 'carbon' }, { shell: 'aluminum' }, { metal: 'black' }, { wires: null }, { wires: { strands: 42, plate: 'copper', wire: 'bronze' } }, { batter: 'clear', reso: 'coated' }]) check(kind, look).dispose();
}
assert.throws(() => createSnare('none'));
console.log('  ok   スネア: 2機種とも面が外を向き、叩いた所の中心からの距離が読め、部品を替えられる。締めた所だけ沈み、順を守って外れる');
