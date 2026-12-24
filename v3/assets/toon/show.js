// 試合の始まりと終わりの演出。時間は描画ループの dt と試合の値だけで進め、タイマーは使わない。
import * as THREE from './vendor/three.module.js';
import * as S from './sim.js';

const $ = (id) => document.getElementById(id);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => t * t * (3 - 2 * t);

// 終わりの区切り(秒): 静止 → 俯瞰 → 割合 → 並び → 結果の欄
const FLY = 0.8, TALLY = 2, HIT = 3.2, LINE = 3.6, PANEL = 4.2;
const SKIP_AFTER = 0.5; // 撃つ連打で飛ばさない間
const ARM = 0.6; // 結果の欄は、最後の入力からこの間があくまで押せない
const LINE_Z = -18; // どの会場も z<-17 には箱がない
const PAPER = 180;

export function createShow({ renderer, scene, camera, sound, colors, calm, addNote }) {
  let state = null;
  let t = -1; // 終わりの演出の経過。-1 はしていない
  let copies = null; // 並びで見せる人物の写し
  let cue = null, count = null, roll = 0, quiet = 0, armed = false, lineT = 0, said = false;
  const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const to = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const look = new THREE.Object3D();
  // 俯瞰で床を遮る天井や梁、旗を、高さで切り取る
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  const aim = (out, x, y, z, tx, ty, tz, up = [0, 1, 0]) => {
    camera.position.set(x, y, z);
    camera.up.set(...up);
    camera.lookAt(tx, ty, tz);
    out.pos.copy(camera.position);
    out.quat.copy(camera.quaternion);
    camera.up.set(0, 1, 0);
  };
  const blend = (a, b, k) => {
    camera.position.lerpVectors(a.pos, b.pos, k);
    camera.quaternion.slerpQuaternions(a.quat, b.quat, k);
  };

  // 紙吹雪。人物より奥だけに降らせて顔を隠さない
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.14), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), PAPER);
  paper.frustumCulled = false;
  paper.count = 0;
  scene.add(paper);
  const tints = [colors[1], '#ffffff', '#ffd23f'].map((c) => new THREE.Color(c));
  const bits = Array.from({ length: PAPER }, (_, i) => {
    paper.setColorAt(i, tints[i % 3]);
    return { x: Math.random() * 9 - 4.5, y: Math.random() * 4.5, z: LINE_Z + 0.5 + Math.random() * 2.2, v: 0.6 + Math.random() * 0.8, spin: Math.random() * 6.28 };
  });

  function text(el, value) {
    el.textContent = value;
    el.hidden = !value;
    // 同じ要素のアニメーションを最初からやり直す
    el.classList.remove('pop');
    void el.offsetWidth;
    if (value) el.classList.add('pop');
  }

  function reset() {
    $('cue').classList.remove('go');
    t = -1; copies = null; cue = null; count = null; roll = 0; armed = false; said = false; lineT = 0;
    for (const id of ['cue', 'final', 'tally', 'verdict']) { $(id).hidden = true; $(id).classList.remove('pop'); }
    $('say').textContent = '';
    $('flash').classList.remove('pop');
    $('dim').style.opacity = 0;
    $('result').hidden = true;
    $('result').classList.remove('ready');
    for (const b of $('result').querySelectorAll('button')) b.disabled = true;
    paper.count = 0;
    renderer.clippingPlanes = [];
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  // 開始の 3,2,1 と残り10秒
  function cues() {
    const now = state.phase === 'count' ? Math.ceil(state.countdown) : 0;
    if (now !== cue) {
      if (now > 0) { text($('cue'), now); sound('stick'); } else if (cue > 0) {
        text($('cue'), 'スタート');
        $('cue').classList.add('go');
        $('flash').classList.add('pop');
        sound('cymbal');
      }
      cue = now;
    }
    const left = state.phase === 'play' && state.time <= 10 ? Math.ceil(state.time) : 0;
    if (left !== count) {
      count = left;
      text($('final'), left || '');
      if (left) sound('tock');
    }
  }

  function end(match) {
    if (t >= 0) return;
    state = match;
    t = 0;
    from.pos.copy(camera.position);
    from.quat.copy(camera.quaternion);
    $('final').hidden = true;
    $('cue').classList.remove('go');
    text($('cue'), '終了');
    sound('whistle');
    const { a, b } = state.result;
    // 棒は2色の取り分で伸ばすので、ぶつかる位置がそのまま勝敗になる。数字は本当の割合
    const share = a + b ? a / (a + b) : 0.5;
    $('tally').style.setProperty('--share', share);
    $('tallyA').textContent = (a * 100).toFixed(1) + '%';
    $('tallyB').textContent = (b * 100).toFixed(1) + '%';
    // 切り取りを足すと作り直しが入るので、止まっている間に済ませる
    renderer.clippingPlanes = [cut];
    cut.constant = 1000;
    if (calm) t = PANEL;
  }

  function skip() {
    if (t > SKIP_AFTER && t < PANEL) t = PANEL;
  }

  // 連打中は押せるようにしない
  function pressed() {
    if (t < 0) return;
    quiet = 0;
    skip();
  }
  addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#mute')) pressed(); }, true);
  addEventListener('keydown', (e) => {
    if (t < 0 || (e.code !== 'Enter' && e.code !== 'Space' && e.code !== 'NumpadEnter')) return;
    // 押しっぱなしや、欄が押せる前の Enter/Space でボタンが反応しないようにする
    if (e.repeat || !armed) { e.preventDefault(); pressed(); }
  }, true);

  const winner = () => state.result.winner;
  const lined = () => (winner() === 0 ? state.players.length : state.players.filter((p) => p.team === 1).length);

  // 並べた人物を、文字と結果の欄を除いた範囲の中央に収める
  function frameLine() {
    const w = innerWidth, h = innerHeight;
    const panel = $('result').querySelector('.panel');
    const wide = w > h;
    const right = wide ? w - panel.offsetWidth - 16 : w;
    const bottom = wide ? h : h - panel.offsetHeight - 16;
    const verdict = $('verdict');
    verdict.style.right = w - right + 'px';
    const top = verdict.offsetHeight || h * 0.18;
    const tan = Math.tan(camera.fov * Math.PI / 360), n = lined();
    const d = Math.max(2.4 / (2 * tan * ((bottom - top) / h)), (spacing() * n + 0.3) / (2 * tan * camera.aspect * (right / w)));
    camera.setViewOffset(w, h, w / 2 - right / 2, h / 2 - (top + bottom) / 2, w, h);
    return d;
  }
  const spacing = () => (innerWidth > innerHeight ? 1.3 : 0.95);

  function tallyStep() {
    const k = ease(clamp01((t - TALLY) / (HIT - TALLY)));
    $('tally').hidden = false;
    $('tally').style.setProperty('--k', k);
    $('tally').classList.toggle('hit', t >= HIT);
    if (t < HIT) {
      if (t >= roll) { sound('roll'); roll = t + 0.06; }
    } else if (roll < 99) {
      roll = 99;
      sound('kick');
      sound('cymbal');
    }
  }

  function lineStep(dt) {
    const w = winner();
    if ($('result').hidden) {
      $('tally').hidden = true;
      $('cue').hidden = true;
      const { a, b } = state.result;
      $('score').querySelector('.a').textContent = (a * 100).toFixed(1) + '%';
      $('score').querySelector('.b').textContent = (b * 100).toFixed(1) + '%';
      $('result').hidden = false;
      text($('verdict'), w === 0 ? '引き分け' : w === 1 ? '勝ち' : '負け');
      $('verdict').dataset.w = w;
      sound(w === 0 ? 'draw' : w === 1 ? 'win' : 'lose');
    }
    lineT += dt;
    const d = frameLine();
    const k = calm ? 1 : 1 - (1 - clamp01(lineT / 1.4)) ** 3;
    // 勝ちだけ正面の少し下から寄る
    const far = d * (w === 1 ? 1.3 - 0.3 * k : 1.08 - 0.08 * k);
    camera.position.set(0, w === 1 ? 0.7 : 1.4, LINE_Z - far);
    camera.lookAt(0, 1.05, LINE_Z);
    $('dim').style.opacity = w === 2 ? 0.4 * clamp01(lineT / 0.4) : 0;
    if (w !== 1 || calm) return;
    for (let i = 0; i < PAPER; i++) {
      const o = bits[i];
      o.y -= o.v * dt;
      o.spin += dt * 4;
      if (o.y < 0) o.y += 4.5;
      look.position.set(o.x + Math.sin(o.spin * 0.6) * 0.15, o.y, o.z);
      look.rotation.set(o.spin, o.spin * 0.7, o.spin * 0.3);
      look.updateMatrix();
      paper.setMatrixAt(i, look.matrix);
    }
    paper.count = PAPER;
    paper.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 14; i++) {
      const o = bits[i * 7];
      addNote((o.x * 0.8), (o.y * 0.8 + i * 0.3) % 3.8, o.z + 0.4, i % 3 === 0 ? 0 : 1, Math.sin(o.spin) * 0.4);
    }
  }

  return {
    reset,
    end,
    get ending() { return t >= 0; },
    // 静止から割合が出るまでは、場の動きをすべて止める
    get frozen() { return t >= 0 && t < LINE; },
    get lineup() { return t >= LINE; },
    get hideHud() { return t >= FLY; },

    // 並びで使う人物の写し。出さない人は alive を倒して渡す。試合の値は書き換えない
    pose(p, view) {
      // 出す人は team 1(引き分けは全員)。番号の若い順なので index がそのまま並び順になる
      copies ||= state.players.map((o) => ({ ...o, alive: winner() === 0 || o.team === 1, yaw: Math.PI }));
      view.x = ((lined() - 1) / 2 - p.index) * spacing();
      view.y = view.floor = 0;
      view.z = LINE_Z;
      view.blink = false;
      view.mood = winner() === 0 ? 'draw' : winner() === 1 ? 'win' : 'lose';
      view.still = calm;
      return copies[p.index];
    },

    // follow のカメラを置いたあとに呼ぶ。開始は上から定位置へ下りる
    intro(match) {
      if (calm || match.phase !== 'count') return;
      const k = ease(clamp01(1 - match.countdown / S.COUNTDOWN));
      if (k >= 1) return;
      to.pos.copy(camera.position);
      to.quat.copy(camera.quaternion);
      aim(from, 8, 7.6, -27, 0, 0, -6);
      blend(from, to, k);
    },

    // 毎フレーム呼ぶ。終わりの演出中はカメラもここで決める
    update(match, dt, playing) {
      state = match;
      if (t < 0) {
        if (playing) cues();
        return;
      }
      t += dt;
      quiet += dt;
      if (t < TALLY + 0.01 && t >= FLY) $('cue').hidden = true;
      if (t >= FLY && t < LINE) {
        const k = calm ? 1 : ease(clamp01((t - FLY) / (TALLY - FLY)));
        // 横長は長い方を横に、縦長は縦にして床全体を収める
        const wide = camera.aspect > 1, tan = Math.tan(camera.fov * Math.PI / 360);
        const h = 1.12 * Math.max((wide ? 16 : 24) / tan, (wide ? 24 : 16) / (tan * camera.aspect));
        if (wide) aim(to, -h * 0.07, h, 0, 0, 0, 0, [1, 0, 0]);
        else aim(to, 0, h, -h * 0.07, 0, 0, 0, [0, 0, 1]);
        blend(from, to, k);
        cut.constant = camera.position.y > 6.5 ? 6 : 1000;
      }
      if (t >= TALLY && t < LINE) tallyStep();
      if (t >= LINE) {
        cut.constant = 1000;
        lineStep(dt);
      }
      if (t >= PANEL && !said) {
        said = true;
        quiet = 0;
        $('result').classList.add('ready');
        const { a, b } = state.result;
        $('say').textContent = `${$('verdict').textContent} ${(a * 100).toFixed(1)}% ${(b * 100).toFixed(1)}%`;
      }
      if (said && !armed && quiet >= ARM) {
        armed = true;
        for (const button of $('result').querySelectorAll('button')) button.disabled = false;
        $('again').focus({ preventScroll: true });
      }
    },
  };
}
