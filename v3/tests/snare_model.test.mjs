/* スネアの実物の3D（部品の位置・面の向き・叩いた所の読み取り）。node v3/tests/snare_model.test.mjs */
import assert from 'node:assert';

const stub = () => new Proxy(() => {}, { get: (t, k) => (k in t && k !== 'name' && k !== 'length' ? t[k] : k === 'width' ? 0 : stub()), set: (t, k, v) => { try { t[k] = v; } catch { /* 読むだけの名前 */ } return true; }, apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createSnare, SNARE_KINDS } = await import('../assets/snare_model.js');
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
  snare.dispose();
  // 部品の入れ替え
  for (const look of [{ hoop: 'diecast' }, { hoop: 'triple' }, { shell: 'carbon' }, { shell: 'aluminum' }, { metal: 'black' }, { wires: null }, { wires: { strands: 42, plate: 'copper', wire: 'bronze' } }, { batter: 'clear', reso: 'coated' }]) check(kind, look).dispose();
}
assert.throws(() => createSnare('none'));
console.log('  ok   スネア: 2機種とも面が外を向き、叩いた所の中心からの距離が読め、フープ・胴・響き線を替えられる');
