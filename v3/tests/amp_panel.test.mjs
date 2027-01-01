/* アンプの実物の3D（ノブの場所・回る向き・印字との対応・パネルの向き）。node v3/tests/amp_panel.test.mjs */
import assert from 'node:assert';
import { existsSync } from 'node:fs';

const stub = () => new Proxy(() => {}, { get: (t, k) => (k in t && k !== 'name' && k !== 'length' ? t[k] : k === 'width' ? 0 : stub()), set: (t, k, v) => { try { t[k] = v; } catch { /* 読むだけの名前 */ } return true; }, apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
globalThis.Path2D = class {};
const { createAmpPanel, AMP_KINDS, AMP_DIALS } = await import('../assets/amp_panel.js');
const THREE = await import('../assets/toon/vendor/three.module.js');

const close = (a, b, message, gap = 1e-6) => assert.ok(Math.abs(a - b) < gap, `${message}: ${a} と ${b}`);
/** 実物に無いつまみ */
const NONE = { fender: ['master', 'presence', 'cut'], marshall: ['cut'], dsl: ['cut'], orange: ['mid', 'master', 'presence', 'cut'], vox: ['mid', 'master', 'presence'], jc: ['presence', 'cut'], svt: ['master', 'presence', 'cut'], bassman: ['master', 'cut'], hartke: ['mid', 'presence', 'cut'] };
assert.deepEqual([...AMP_KINDS].sort(), Object.keys(NONE).sort());

for (const kind of AMP_KINDS) {
  const amp = createAmpPanel(kind), { panel, knobs, size, object } = amp;
  assert.deepEqual(AMP_DIALS.filter((id) => !knobs[id]), NONE[kind], `${kind}: 実物に無いつまみ`);
  let faces = 0;
  object.traverse((o) => {
    if (!o.isMesh) return;
    const { position, normal, uv } = o.geometry.attributes;
    for (const list of [position, normal, uv]) for (const v of list.array) if (!Number.isFinite(v)) assert.fail(`${kind} ${o.name}: 座標か向きが数でない`);
    for (let i = 0; i < normal.count; i++) if (Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) > 0.01) assert.fail(`${kind} ${o.name}: 面の向きの長さが 1 でない`);
    faces += position.count / 3;
  });
  assert.ok(faces > 5000 && faces < 45000, `${kind}: 面が ${faces}`);
  const box = new THREE.Box3().setFromObject(object);
  close(box.min.y, 0, `${kind}: 床に着いていない`, 0.004);
  assert.ok(size.x > 0.55 && size.x < 0.85 && size.y < 1.6, `${kind}: 大きさ ${size.toArray()}`);

  const right = panel.up.clone().cross(panel.normal), out = new THREE.Vector3(), axis = new THREE.Vector3(), spots = new Set();
  close(panel.up.dot(panel.normal), 0, `${kind}: パネルの向き`);
  // AC30 と Bassman は天板にあり、後ろから読む（右が -x、上が客席側）。ほかは正面
  if (['vox', 'bassman'].includes(kind)) assert.ok(panel.normal.y > 0.99 && panel.up.z > 0.99 && right.x < -0.99, `${kind}: パネルが天板にない`);
  else assert.ok(panel.normal.z > 0.9 && panel.up.y > 0.9 && right.x > 0.99, `${kind}: パネルが正面にない`);

  // 印字の板のすぐ後ろに別の面があると、離れて見たときに縞になる
  object.updateMatrixWorld(true);
  for (const dx of [-0.45, -0.21, 0.13, 0.37]) {
    const from = panel.center.clone().addScaledVector(right, dx * panel.width).addScaledVector(panel.up, 0.41 * panel.height).addScaledVector(panel.normal, 0.1);
    const hits = new THREE.Raycaster(from, panel.normal.clone().negate()).intersectObject(object, true), n = hits.findIndex((hit) => hit.object.name === 'panel');
    if (n >= 0 && hits[n + 1]) assert.ok(hits[n + 1].distance - hits[n].distance > 0.00015, `${kind}: 板の後ろの ${hits[n + 1].object.name} が近すぎる`);
  }

  for (const mode of amp.modes.length ? amp.modes : [null]) {
    amp.setMode(mode);
    for (const [id, knob] of Object.entries(knobs)) {
      if (!knob) continue;
      const way = knob.at.clone().sub(panel.center);
      assert.ok(Math.abs(way.dot(right)) < panel.width / 2 && Math.abs(way.dot(panel.up)) < panel.height / 2 && Math.abs(way.dot(panel.normal)) < 0.001, `${kind} ${id}: ノブがパネルの上にない`);
      spots.add(knob.at.toArray().join());
      object.updateMatrixWorld(true);
      knob.node.getWorldPosition(out); close(out.distanceTo(knob.at), 0, `${kind} ${id}: 軸の位置`);
      axis.set(0, 0, 1).transformDirection(knob.node.matrixWorld); close(axis.distanceTo(knob.axis), 0, `${kind} ${id}: 軸の向き`);
      // 値が増えると右に回る。0 と 1 の位置は from と sweep のとおり
      const pointer = (v) => { knob.turn(v); object.updateMatrixWorld(true); const p = new THREE.Vector3(0, 1, 0).transformDirection(knob.node.matrixWorld); return Math.atan2(p.dot(right), p.dot(panel.up)); };
      const same = (a, b) => close(Math.cos(a - b), 1, `${kind} ${id}: 指す向き`);
      same(pointer(0), -knob.from); same(pointer(1), -knob.from + knob.sweep); same(pointer(0.3), -knob.from + knob.sweep * 0.3);
      assert.ok(Math.sin(pointer(0.4) - pointer(0.3)) > 0, `${kind} ${id}: 逆に回る`);
      same(pointer(9), pointer(1)); same(pointer(NaN), pointer(0));
      knob.node.traverse((o) => assert.equal(o.userData.knob, id, `${kind} ${id}: つかんだノブの名前`));
    }
  }
  // 名前の違うノブが同じ場所に重ならない
  assert.equal(spots.size, Object.values(knobs).filter(Boolean).length + (kind === 'dsl' ? 2 : 0), `${kind}: ノブの場所`);
  amp.dispose();
}
console.log('  ok   アンプ: 9機種とも、ノブがパネルの上にあり、値が増えると右に回る。実物に無いつまみは null');

// JCM2000: 選んだチャンネルの GAIN と VOLUME だけがつかめる
{
  const amp = createAmpPanel('dsl');
  assert.deepEqual([...amp.modes].sort(), ['clean', 'crunch', 'lead1', 'lead2']);
  const ultra = { ...amp.knobs };
  amp.setMode('clean');
  assert.ok(amp.knobs.gain !== ultra.gain && amp.knobs.master !== ultra.master && amp.knobs.bass === ultra.bass);
  assert.equal(ultra.gain.node.userData.knob, null);
  amp.setMode('lead2'); assert.equal(amp.knobs.gain, ultra.gain);
}
console.log('  ok   アンプ: JCM2000 は setMode で CLASSIC GAIN と ULTRA GAIN のノブが入れ替わる');

// 残響と揺れのつまみは、音の回路が効くアンプのパネルにある
for (const [kind, ids] of Object.entries({ fender: ['reverb', 'speed', 'depth'], jc: ['reverb', 'speed', 'depth'], vox: ['speed'] })) {
  const amp = createAmpPanel(kind);
  for (const id of ids) assert.ok(amp.knobs[id], `${kind}: ${id} のノブがない`);
  amp.dispose();
}
console.log('  ok   アンプ: リバーブと揺れのノブがパネルにある');

// 音の回路（instrument_amp.js）にあるアンプは、どれも3Dがある
if (existsSync(new URL('../assets/instrument_amp.js', import.meta.url))) {
  globalThis.AudioWorkletProcessor ||= class {}; globalThis.registerProcessor ||= () => {}; globalThis.sampleRate ||= 48000;
  const { AMPS } = await import('../assets/instrument_amp.js');
  assert.deepEqual(Object.keys(AMPS).filter((kind) => !AMP_KINDS.includes(kind)), [], '3Dの無いアンプ');
  console.log('  ok   アンプ: 音の回路にあるアンプは、どれも3Dがある');
}
// HA3500 のスライダー。0 が下、1 が上で、端までの長さは reach
{
  const { sliders, object, panel } = createAmpPanel('hartke'), list = Object.values(sliders);
  assert.deepEqual(list.map((s) => s.label), ['30Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1KHz', '2KHz', '3KHz', '5KHz', '8KHz']);
  for (const slider of list) for (const [v, y] of [[0, -1], [0.5, 0], [1, 1], [9, 1], [NaN, -1]]) {
    slider.turn(v); object.updateMatrixWorld(true);
    close(slider.node.getWorldPosition(new THREE.Vector3()).sub(slider.at).dot(panel.up), y * slider.reach, `${slider.label} の高さ`);
  }
  console.log('  ok   アンプ: HA3500 の10本のスライダーは、値が増えると上に動く');
}
assert.throws(() => createAmpPanel('none'));
// 差し込み口。パネルの上にあり、チャンネルを替えると、そのチャンネルのつまみだけになる
{
  for (const kind of AMP_KINDS) {
    const { jacks, panel } = createAmpPanel(kind), right = panel.up.clone().cross(panel.normal);
    for (const [id, { at }] of Object.entries(jacks)) { const way = at.clone().sub(panel.center); assert.ok(Math.abs(way.dot(right)) < panel.width / 2 && Math.abs(way.dot(panel.up)) < panel.height / 2, `${kind} ${id}: 差し込み口がパネルの上にない`); }
    assert.equal(new Set(Object.values(jacks).map(({ at }) => at.toArray().join())).size, Object.keys(jacks).length, `${kind}: 差し込み口が重なる`);
  }
  const twin = createAmpPanel('fender'), was = twin.knobs.gain;
  twin.setJack('normal2'); assert.ok(twin.knobs.gain !== was && twin.knobs.gain.at.x < was.at.x);
  twin.setJack('vibrato1'); assert.equal(twin.knobs.gain, was);
  const jc = createAmpPanel('jc');
  jc.setJack('ch1low'); assert.ok(!jc.knobs.gain && jc.knobs.master); // CHANNEL-1 に歪みは無い
  const svt = createAmpPanel('svt');
  svt.setJack('bright2'); assert.ok(!svt.knobs.mid && svt.knobs.treble); // 2つ目のチャンネルに中音は無い
  console.log('  ok   アンプ: 差し込み口はパネルの上にあり、選んだチャンネルのつまみだけがつかめる');
}
{
  const { clothMaterial, meshMaterial } = await import('../assets/amp_cloth.js');
  for (const kind of AMP_KINDS) {
    const m = kind === 'hartke' ? meshMaterial() : clothMaterial(kind), { width, height, data } = m.map.image;
    assert.equal(data.length, width * height * 4, `${kind}: 布の絵の大きさ`);
    assert.ok(width <= 512 && height <= 768, `${kind}: 布の絵が大きすぎる`);
    assert.ok(m.normalMap.repeat.equals(m.map.repeat), `${kind}: 色と凹凸の繰り返しがずれている`);
    if (kind === 'hartke') continue;
    // 立体の計算は three.js の中身を書き替えて足している。版が変わって効かなくなったら気づけるように
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(shader);
    for (const word of ['textureGrad( map', 'textureGrad( normalMap', 'textureGrad( roughnessMap', 'textureGrad( metalnessMap', 'outgoingLight *= clothShade']) assert.ok(shader.fragmentShader.includes(word), `${kind}: 布の立体の計算が入っていない（${word}）`);
    assert.ok(shader.vertexShader.includes('vFrame = frame'), `${kind}: 縁までの距離が渡っていない`);
  }
  console.log('  ok   アンプ: 前の布と網は全機種にあり、色と凹凸の繰り返しがそろう');
}
