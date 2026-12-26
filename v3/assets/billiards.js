/* =====================================================================
 *  assets/billiards.js — 一人用ビリヤード（billiards.php）の画面の動き
 *  球の動きと判定はすべて api_billiards.php。ここは打ち方を送り、返ってきた打ちを順に再生する
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('billiards-app');
  if (!app) return;

  const $ = (sel) => app.querySelector(sel);
  const startBtn = $('[data-act="start"]');
  const tableBox = $('[data-table]');
  let view = null;
  let side = 1;   // 最後に知らせた番
  let turnNo = 0; // 再生中にやめたら、続きを描かない

  const GUIDE_KEY = 'billiards-guide';
  const table = BilliardsTable(app, shoot, (on) => { try { localStorage.setItem(GUIDE_KEY, on ? '1' : '0'); } catch { /* 保存できない設定 */ } });
  try { table.guide(localStorage.getItem(GUIDE_KEY) !== '0'); } catch { table.guide(true); }
  const send = async (body) => {
    const res = await postJson('api_billiards.php', body);
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new Error(json?.error || '通信できません');
    return json; // アビーは再生が終わってから出す
  };

  function showError(e) {
    $('[data-error-text]').textContent = e instanceof TypeError ? '通信できません' : e.message;
    $('[data-error]').hidden = false;
  }

  function mark(turn) {
    app.querySelectorAll('[data-side]').forEach((el) => el.classList.toggle('is-turn', Number(el.dataset.side) === turn));
  }

  let fbGame = null;
  /** サーバーの対局をそのまま映す。null なら開始前 */
  function show(v) {
    if (v && v.game !== view?.game) side = v.turn;
    view = v;
    $('[data-setup]').hidden = !!v;
    $('[data-stats]').hidden = !v;
    tableBox.hidden = !v;
    $('[data-act="quit"]').hidden = !!v && v.over;
    $('[data-error]').hidden = true;
    $('[data-result]').hidden = !(v && v.over);
    startBtn.disabled = false;
    table.active(!!v && !v.over);
    if (!v) return;
    mark(v.over ? 0 : v.turn);
    table.set(v.balls, v.hand, !v.over && v.turn === 1);
    if (!v.over) return;
    $('[data-title]').textContent = v.winner === 1 ? '勝ち' : '負け';
    if (v.game !== fbGame) { // 同じ対局を映し直しても、記録は1回
      fbGame = v.game;
      app.querySelector('.cpu-fb')?.remove();
      $('[data-act="again"]').before(cpuMatch('billiards', v.level, v.winner === 1 ? 'win' : 'lose', `${v.n}打`));
    }
  }

  /** 番が変わったら帯で知らせる */
  async function turnTo(next, foul) {
    if (next === side) return;
    side = next;
    mark(next);
    table.sound(foul ? 'foul' : next === 1 ? 'turn' : 'other');
    if (foul && motion.reduced()) table.say('ファウル'); // 帯を出さない設定
    await gameEnd.cutin(next === 1 ? 'turn' : 'draw', next === 1 ? 'あなたの番' : 'CPUの番', foul ? 'ファウル' : '');
  }

  async function replay(v) {
    const id = ++turnNo;
    let foul = false;
    for (const shot of v.shots) {
      await turnTo(shot.side, foul);
      if (id !== turnNo) return;
      mark(shot.side);
      await table.play(shot);
      if (id !== turnNo) return;
      foul = shot.foul;
    }
    // CPU の番が残っていれば、続きを打ってもらう
    if (!v.over && v.turn === 2) {
      await turnTo(2, foul);
      if (id !== turnNo) return;
      const next = await send({ action: 'cpu', game: v.game, n: v.n });
      if (id === turnNo) await replay(next);
      return;
    }
    if (v.over) await gameEnd.finish('試合終了');
    if (id !== turnNo) return;
    if (v.abby) abbyToast(v.abby);
    show(v);
    if (!v.over) turnTo(1, foul); // 待たずに狙える
    if (v.over) table.sound(v.winner === 1 ? 'win' : 'lose');
    if (v.over) gameEnd.result(v.winner === 1 ? 'win' : 'lose', $('[data-title]').textContent, '');
  }

  async function shoot(shot) {
    try {
      await replay(await send({ action: 'shot', game: view.game, n: view.n, ...shot }));
    } catch (e) {
      showError(e);
    }
  }

  /** state を取り直して描き直す。restoreOver = 終わった対局も映す */
  async function sync(restoreOver) {
    try {
      const v = await send({ action: 'state' });
      show(v.game && (restoreOver || !v.over) ? v : null);
      if (v.game && !v.over && v.turn === 2) await replay({ ...v, shots: [] });
    } catch (e) {
      startBtn.disabled = false;
      showError(e);
    }
  }

  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      show(await send({ action: 'start', level: Number(app.querySelector('input[name="level"]:checked').value) }));
    } catch (e) {
      startBtn.disabled = false;
      showError(e);
    }
  });
  $('[data-act="quit"]').addEventListener('click', async () => {
    if (!(await askYesNo('試合をやめますか？'))) return;
    try {
      await send({ action: 'quit' });
      turnNo++;
      gameEnd.clear();
      show(null);
    } catch (e) {
      showError(e);
    }
  });
  $('[data-act="retry"]').addEventListener('click', () => sync(true));
  $('[data-act="again"]').addEventListener('click', () => { gameEnd.clear(); show(null); });

  sync(false); // 再読み込みしたときは、途中の対局の続きから
})();
