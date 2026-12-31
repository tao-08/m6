/* =====================================================================
 *  assets/snare.js — スネアを叩く画面（snare.php）。押した所を読んで、揺らして、鳴らす
 * =====================================================================
 *  打面を押すと叩く。フープを押すとリムだけを叩く。
 *  チューニング: ボルトを押して選び、右へ動かすと締まる。取り外し: 部品を押すと外れる。
 *  スネアの外か胴を押して動かすと向きが変わり、2本指かホイールで拡大する。
 *  音は snare_play.js。読み込めなくても、見るだけはできる。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createSnare, snareRoom, TURNS, MOST } from './snare_model.js';

const FOV = 26;
const START = { yaw: 0.35, pitch: 0.82, zoom: 1 };
const REACH = 30, DRAG = 90; // ボルトに触れたとみなす距離と、1回転ぶん動かす距離（px）
const root = document.getElementById('snare'), stage = root.querySelector('[data-stage]'), force = root.querySelector('[data-force]');
const picked = (name) => root.querySelector(`[name="${name}"]:checked`).value;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

let player = null, snare = null;
import('./snare_play.js').then(({ createSnarePlayer }) => { player = createSnarePlayer({ voice: root.dataset.voice }); voice(); }).catch((error) => console.error(error));
/** 今の締め具合と、付いている部品を音へ渡す。計算し直すので、動かし終えたときだけ呼ぶ */
function voice() {
  if (!snare) return;
  const { state, parts } = snare;
  player?.set(picked('kind'), {
    tune: { batter: [...state.batter], reso: [...state.reso] }, strain: state.strain, hoops: { batter: parts.batterHoop, reso: parts.resoHoop },
    ...(state.lever && parts.wires ? {} : { wires: 'off' }),
  });
}

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }), canvas = renderer.domElement;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvas.setAttribute('role', 'img');
  stage.prepend(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 10);
  scene.environment = snareRoom(renderer);
  for (const side of [1, -1]) { const lamp = new THREE.DirectionalLight('#fff6ea', 1); lamp.position.set(1.6 * side, 2.4, 3.2 * side); scene.add(lamp); }

  // 当たった所に出る輪
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e0483e', transparent: true, depthWrite: false }));
  mark.visible = false; mark.renderOrder = 5; scene.add(mark);
  // 選んだボルトに付ける輪
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0095, 0.0011, 10, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e0483e', transparent: true, depthTest: false }));
  ring.visible = false; ring.renderOrder = 6; scene.add(ring);
  let age = 1, frame = 0, last = 0, goal = null, bolt = 0, all = true, base = null;
  const view = { ...START, at: new THREE.Vector3() }, held = new Map(), ray = new THREE.Raycaster(), spot = new THREE.Vector2(), middle = new THREE.Vector3();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function show() {
    snare?.dispose();
    snare = createSnare(picked('kind'));
    scene.add(snare.object);
    canvas.setAttribute('aria-label', root.querySelector('[name="kind"]:checked').parentElement.textContent.trim());
    middle.set(0, snare.size.y / 2, 0); view.at.copy(middle);
    aim(true);
  }
  function place() {
    const flat = Math.cos(view.pitch), half = Math.tan(FOV / 2 * Math.PI / 180);
    const far = (0.232 / half / Math.min(1, camera.aspect) + 0.06) / view.zoom;
    camera.position.set(Math.sin(view.yaw) * flat, Math.sin(view.pitch), Math.cos(view.yaw) * flat).multiplyScalar(far).add(view.at);
    camera.lookAt(view.at); camera.updateMatrixWorld();
  }
  /** 選んだ所が見える向きへ、カメラを寄せる */
  function aim(atOnce = false) {
    const mode = picked('mode'), side = picked('side'), under = mode === 'tune' && side === 'reso';
    let to = { ...START, at: middle.clone() };
    if (mode === 'tune' && side === 'strainer') { const { point, angle } = snare.spot('strainer'); to = { yaw: angle + 0.5, pitch: 0.1, zoom: 2.2, at: point }; }
    else if (mode === 'tune' && !all) { const { point, angle } = snare.spot(side, bolt); to = { yaw: angle + 0.3, pitch: under ? -0.3 : 0.3, zoom: 3, at: point }; }
    else if (under) to.pitch = -0.7;
    else if (mode === 'parts') Object.assign(to, { pitch: 0.4, zoom: 0.8 });
    to.yaw = view.yaw + Math.atan2(Math.sin(to.yaw - view.yaw), Math.cos(to.yaw - view.yaw)); // 近い方へ回る
    if (atOnce || calm.matches) { Object.assign(view, to); goal = null; } else goal = to;
    draw();
  }
  function glide(dt) {
    if (!goal) return false;
    const k = 1 - Math.exp(-dt * 9);
    for (const name of ['yaw', 'pitch', 'zoom']) view[name] += (goal[name] - view[name]) * k;
    view.at.lerp(goal.at, k);
    if (Math.abs(goal.yaw - view.yaw) + Math.abs(goal.pitch - view.pitch) + Math.abs(goal.zoom - view.zoom) < 0.004) goal = null;
    return true;
  }
  function paint(now) {
    frame = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016), sway = snare.tick(dt), moved = glide(dt), side = picked('side');
    ring.visible = picked('mode') === 'tune' && side !== 'strainer' && !all && snare.parts[`${side}Hoop`];
    if (ring.visible) ring.position.copy(snare.spot(side, bolt).point).y += side === 'batter' ? -0.009 : 0.009;
    age += dt * 3.4;
    mark.visible = age < 1;
    if (mark.visible) { mark.scale.setScalar(0.012 + 0.03 * age); mark.material.opacity = 0.8 * (1 - age); }
    place(); renderer.render(scene, camera);
    last = sway || moved || age < 1 ? now : 0;
    if (last) draw();
  }
  function draw() { if (!frame && snare) frame = requestAnimationFrame(paint); }
  new ResizeObserver(() => {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
  }).observe(stage);

  function touched(e) {
    const box = canvas.getBoundingClientRect();
    place();
    ray.setFromCamera(spot.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
    return ray.ray;
  }
  /** 押した所に一番近いボルト。無ければ -1 */
  function boltAt(e) {
    const side = picked('side'), box = canvas.getBoundingClientRect(); let best = REACH, found = -1;
    if (picked('mode') !== 'tune' || side === 'strainer' || !snare.parts[`${side}Hoop`]) return -1;
    place();
    for (let i = 0; i < snare.state[side].length; i++) {
      const p = snare.spot(side, i).point.project(camera), far = Math.hypot((p.x + 1) / 2 * box.width + box.left - e.clientX, (1 - p.y) / 2 * box.height + box.top - e.clientY);
      if (far < best) { best = far; found = i; }
    }
    return found;
  }

  /* チューニングと取り外し */
  const turn = root.querySelector('[data-turn]'), value = root.querySelector('[data-value]');
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  function sync() {
    const { state, parts } = snare, side = picked('side'), strainer = side === 'strainer', now = strainer ? state.strain : all ? mean(state[side]) : state[side][bolt];
    turn.max = strainer ? 1 : MOST; turn.step = strainer ? 0.01 : 0.05; turn.value = now;
    value.textContent = strainer ? `${Math.round(now * 100)}%` : `${now.toFixed(2)}回転`;
    turn.setAttribute('aria-valuetext', value.textContent);
    for (const el of root.querySelectorAll('[data-for]')) el.hidden = (el.dataset.for === 'strainer') !== strainer;
    root.querySelector('[data-all]').setAttribute('aria-pressed', String(all));
    root.querySelector('[data-number]').textContent = all ? '–' : bolt + 1;
    for (const el of root.querySelectorAll('[data-wires]')) el.setAttribute('aria-pressed', String(state.lever && parts.wires));
    for (const el of root.querySelectorAll('[data-part]')) el.setAttribute('aria-pressed', String(parts[el.dataset.part]));
    const gone = strainer ? !parts.wires : !parts[`${side}Hoop`]; // 外した所は締められない
    for (const el of [turn, ...root.querySelectorAll('[data-step]')]) el.disabled = gone;
    root.querySelector('[data-hit]').disabled = !parts.batterHead;
  }
  /** 動かし始めの値 base から、足した分だけ変える。すべてのときも、ボルトごとの差は残す */
  function wind(add) {
    const side = picked('side');
    base ??= side === 'strainer' ? snare.state.strain : [...snare.state[side]];
    snare.tune(side === 'strainer' ? { strain: base + add } : { [side]: base.map((v, i) => (all || i === bolt ? v + add : v)) }, calm.matches);
    sync(); draw();
  }
  function wound() { base = null; sync(); voice(); }
  function attach(name, on) { snare.attach(name, on, calm.matches); sync(); voice(); draw(); }
  function choose(i) { all = i === null; if (!all) bolt = (i + 10) % 10; sync(); aim(); }
  const from = () => { const side = picked('side'); return side === 'strainer' ? base : all ? mean(base) : base[bolt]; };
  turn.addEventListener('input', () => { const to = Number(turn.value); wind(0); wind(to - from()); });
  turn.addEventListener('change', wound);
  root.addEventListener('click', (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    const { step, bolt: go, part } = el.dataset;
    if (step) { wind(step * (picked('side') === 'strainer' ? 0.05 : 0.25)); wound(); }
    else if (go) choose(all ? bolt : bolt + Number(go));
    else if (part) attach(part, !snare.parts[part]);
    else if ('all' in el.dataset) choose(all ? bolt : null);
    else if ('wires' in el.dataset) {
      const on = !(snare.state.lever && snare.parts.wires);
      snare.tune({ lever: on }, calm.matches);
      if (on) snare.attach('wires', true, calm.matches);
      sync(); voice(); draw();
    }
    else if ('standard' in el.dataset) { snare.tune({ batter: Array(10).fill(TURNS.batter), reso: Array(10).fill(TURNS.reso), strain: 0.5, lever: true }, calm.matches); wound(); draw(); }
    else if ('hit' in el.dataset) beat();
  });
  /** 画面を押さずに叩く。1本ずつ締めているときは、そのボルトの前を叩く */
  function beat() {
    const near = picked('mode') === 'tune' && picked('side') !== 'strainer' && !all, at = near ? 0.75 : 0.2, angle = near ? snare.spot('batter', bolt).angle : 1.57;
    strike(at, picked('how'), snare.head.center.clone().add(new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(at * snare.head.radius)));
  }
  function strike(at, how, point) {
    if (!snare.parts.batterHead) return;
    const power = Number(force.value);
    player?.hit({ at, force: power, how });
    if (!calm.matches) { if (how !== 'rim') snare.shake(power); mark.position.copy(point).y += 0.002; age = 0; }
    draw();
  }

  let grab = null, tap = null; // つかんだボルトと、動かさずに離すかもしれない指
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
    const near = boltAt(e), hit = near < 0 && picked('mode') !== 'parts' ? snare.touch(touched(e)) : null;
    if (near >= 0 && !held.size) { if (all || near !== bolt) choose(near); grab = { id: e.pointerId, x: e.clientX }; stage.setPointerCapture(e.pointerId); return; }
    // 叩いた指では回さない。両手（2本指）でも続けて叩ける
    if (hit && !held.size) { strike(hit.at, hit.how === 'rim' ? 'rim' : picked('how'), hit.point); return; }
    held.set(e.pointerId, [e.clientX, e.clientY]); stage.setPointerCapture(e.pointerId); goal = null;
    tap = held.size === 1 ? [e.clientX, e.clientY] : null;
  });
  const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  stage.addEventListener('pointermove', (e) => {
    if (grab?.id === e.pointerId) { wind((e.clientX - grab.x) / DRAG); return; }
    const from = held.get(e.pointerId);
    if (!from) return;
    if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 6) tap = null;
    const before = held.size === 2 ? spread() : 0;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 2) view.zoom = clamp(view.zoom * spread() / (before || 1), 0.7, 4);
    else { view.yaw -= (e.clientX - from[0]) * 0.008; view.pitch = clamp(view.pitch + (e.clientY - from[1]) * 0.008, -1.5, 1.5); }
    draw();
  });
  for (const name of ['pointerup', 'pointercancel']) stage.addEventListener(name, (e) => {
    held.delete(e.pointerId);
    if (grab?.id === e.pointerId) { grab = null; if (base) wound(); }
    if (tap && name === 'pointerup' && picked('mode') === 'parts') { const part = snare.pick(touched(e)); if (part) attach(part, false); }
    tap = null;
  });
  stage.addEventListener('wheel', (e) => { e.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.001), 0.7, 4); draw(); }, { passive: false });
  root.querySelector('[data-reset]').addEventListener('click', () => aim());
  // キーボード: スペースで打面の中心寄りを叩く
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.target.closest('input[type="text"], textarea, button, a')) return;
    e.preventDefault(); beat();
  });
  root.addEventListener('change', (e) => {
    const { name, value: chosen } = e.target;
    if (name === 'kind') { show(); sync(); voice(); }
    if (name === 'mode') for (const el of root.querySelectorAll('[data-panel]')) motion.show(el, el.dataset.panel === chosen);
    if (name === 'mode' || name === 'side') { base = null; sync(); aim(); }
  });
  addEventListener('pagehide', () => player?.stop());
  show(); sync(); voice();
}
try { start(); } catch (error) {
  console.error(error);
  const note = document.createElement('p'); note.className = 'snare__error'; note.textContent = '3D を表示できません'; stage.append(note);
}
