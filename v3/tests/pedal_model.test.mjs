/* エフェクターの実物の3D（部品の位置・面の向き・触れた所の読み取り・基板の表）。node v3/tests/pedal_model.test.mjs */
import assert from 'node:assert';

const stub = () => new Proxy(() => {}, { get: (t, k) => (k in t && k !== 'name' && k !== 'length' ? t[k] : k === 'width' ? 0 : stub()), set: (t, k, v) => { try { t[k] = v; } catch { /* 読むだけの名前 */ } return true; }, apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
globalThis.Path2D = class {};
const { createPedal, PEDAL_KINDS } = await import('../assets/pedal_model.js');
const { readParts, bandsOf, titleOf, turnedBody, BOARD } = await import('../assets/pedal_board.js');
const THREE = await import('../assets/toon/vendor/three.module.js');
const close = (a, b, gap, message) => assert.ok(Math.abs(a - b) < gap, `${message}: ${a} と ${b}`);

/** 閉じた形の体積。面が裏返っていると負になる */
function volume(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()); let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
}
assert.ok(volume(turnedBody([[0, 0, '#fff'], [0, 1, '#fff'], [2, 1, '#fff'], [2, 0, '#fff']])) > 0, '回した形の面が裏返っている');
assert.deepEqual(bandsOf('4.7k'), bandsOf('47k').with(2, bandsOf('4.7k')[2]), '帯の色: 数字の2本は同じ');
assert.deepEqual(bandsOf('10k'), ['#6b3414', '#141210', '#dd6a1a'], '帯の色: 10k は茶・黒・橙');

// 回路図の番号の最後と、回路図にも無い番号
const GAPS = { od3: '', bd2: '24,49' }, COUNT = { od3: { resistor: 55, transistor: 15 }, bd2: { resistor: 52, transistor: 16 } };
for (const kind of PEDAL_KINDS) {
  const parts = readParts(kind), names = parts.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, `${kind}: 番号が重なっている`);
  for (const [type, most] of Object.entries(COUNT[kind])) {
    const seen = parts.filter((p) => p.type === type).map((p) => Number(p.name.slice(1)));
    const lost = Array.from({ length: most }, (_, i) => i + 1).filter((n) => !seen.includes(n));
    assert.equal(lost.join(','), type === 'resistor' ? GAPS[kind] : '', `${kind} ${type}: 抜けている番号`);
    assert.ok(Math.max(...seen) <= most, `${kind} ${type}: 番号が多い`);
  }
  for (const { name, value, type, pads } of parts) {
    for (const [x, y] of pads) assert.ok(x > 0 && x < BOARD.w && y > -1 && y < BOARD.h, `${kind} ${name}: 基板の外`);
    if (['resistor', 'electro', 'film', 'ceramic', 'tantalum'].includes(type)) assert.match(value, /^[\d.]+[kMnpμ]?$/, `${kind} ${name}: 値`);
  }
  assert.equal(titleOf({ name: 'R1', type: 'resistor', value: '1k' }), '抵抗 R1 1kΩ');

  const pedal = createPedal(kind); let faces = 0;
  pedal.object.traverse((o) => {
    if (!o.isMesh) return;
    const { position, normal } = o.geometry.attributes;
    for (const list of [position, normal]) for (const v of list.array) if (!Number.isFinite(v)) assert.fail(`${kind} ${o.name}: 数でない値`);
    faces += (o.geometry.index?.count ?? position.count) / 3 * (o.count ?? 1);
    if (['knob', 'pedal', 'step', 'pad', 'battery', 'thumb screw', 'parts gloss', 'solder'].includes(o.name)) assert.ok(volume(o.geometry) > 0, `${kind} ${o.name}: 面が裏返っている`);
  });
  assert.ok(faces > 40000 && faces < 110000, `${kind}: 面が ${faces}`);
  pedal.show('out');
  const box = new THREE.Box3(); for (const name of ['base', 'lid', 'plate', 'fittings']) box.expandByObject(pedal.groups[name]);
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(1000);
  close(size.x, 73, 1.5, `${kind}: 幅（公表値 73mm）`); close(size.z, 129, 1.5, `${kind}: 奥行き（公表値 129mm）`); close(size.y, 59, 2, `${kind}: 高さ（公表値 59mm）`); close(box.min.y, 0, 1e-4, `${kind}: 床`);

  // 真上からの光線で、つまみ・ペダル・外側を見分ける
  const down = (x, z) => pedal.touch(new THREE.Ray(new THREE.Vector3(x / 1000, 1, z / 1000), new THREE.Vector3(0, -1, 0)));
  assert.equal(down(-16.3, 16.2), 'level'); assert.equal(down(0, 29), 'tone'); assert.equal(down(16.3, 16.2), 'drive'); assert.equal(down(0, 95), 'pedal'); assert.equal(down(60, 60), null);
  // つまみは端で止まり、踏むとランプが入れ替わって、ペダルが戻る
  pedal.knobs.tone.turn(3); assert.equal(pedal.knobs.tone.value, 1); pedal.knobs.tone.turn(-1); assert.equal(pedal.knobs.tone.value, 0);
  assert.equal(pedal.stomp(), true); let n = 0; while (pedal.tick(0.016) && n < 300) n++; assert.ok(n > 5 && n < 300, `${kind}: ペダルが止まらない`); assert.equal(pedal.stomp(true), false);
  // 部品の真上を押すと、その部品が返る
  pedal.show('board'); pedal.object.updateMatrixWorld(true);
  for (const part of pedal.board.parts.filter((p) => p.type === 'electro' || p.type === 'transistor')) {
    const top = part.box.getCenter(new THREE.Vector3()); top.y = 50; const from = pedal.board.object.localToWorld(top), dir = new THREE.Vector3(0, -1, 0);
    const found = pedal.part(new THREE.Ray(from, dir)); assert.ok(found && found.box.max.y >= part.box.max.y - 0.01, `${kind} ${part.name}: 押しても出ない`);
  }
  pedal.dispose();

  // ほかの場面に置く軽い形。中は作らず、外の大きさと操作は同じ
  const light = createPedal(kind, { inside: false }), { in: input, out: output } = light.object.userData.jacks; let few = 0, calls = 0; const seen = new Set();
  light.object.traverse((o) => { if (!o.isMesh) return; calls++; few += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; if (o.userData.knob) seen.add(o.userData.knob); if (o.userData.stomp) seen.add('stomp'); });
  assert.ok(few < 15000 && calls < 40, `${kind}: 軽い形が ${few} 面・${calls} 個`); assert.deepEqual([...seen].sort(), ['drive', 'level', 'stomp', 'tone']);
  const plain = new THREE.Box3().setFromObject(light.object).getSize(new THREE.Vector3()).multiplyScalar(1000); close(plain.distanceTo(size), 0, 0.01, `${kind}: 軽い形の大きさ`);
  close(input.at.x, -output.at.x, 1e-9, `${kind}: ジャックは左右の同じ高さ`); assert.ok(input.at.x > 0.035 && input.way.x === 1 && output.way.x === -1, `${kind}: 入力は右`);
  light.setKnob('tone', 0.2); assert.equal(light.knobs.tone.value, 0.2); light.setOn(true, true); light.setOn(true, true); assert.equal(light.on, true); light.setOn(false, true); assert.equal(light.on, false);
  assert.equal(light.board, null); assert.equal(light.part(new THREE.Ray()), null); light.dispose();
}
console.log('  ok   エフェクター: 2機種とも公表の寸法に合い、面が外を向き、つまみ・ペダル・基板の部品を押し分けられる');
