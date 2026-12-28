/* =====================================================================
 *  assets/reversi_review.js — 一人用リバーシの「手の分析」の欄（reversi.js が使う。計算は reversi_analyze.js）
 * =====================================================================
 *  const review = ReversiReview(root);  review(log) … log = [[打つ前の盤（64 文字）, 打った番号], ...]
 *  結果は盤と手の組で覚えるので、待ったで手が減っても、同じ手を打ち直しても、そのまま使える
 * ===================================================================== */
(() => {
  'use strict';
  const GRADES = { best: '最善手', good: '好手', ok: '惜しい', bad: '悪手', only: '打てる場所は1か所' };
  const KEY = 'reversi-review';
  const name = (at) => 'ABCDEFGH'[at % 8] + (Math.floor(at / 8) + 1);
  const result = (n) => (n ? `${Math.abs(n)}石差で${n > 0 ? '勝ち' : '負け'}` : '引き分け');

  function reasonText({ grade, best, reason: r }) {
    const to = name(best);
    switch (r.type) {
      case 'corner': return `${to}で角を取れます`;
      case 'gives': return `次に相手が角を取れます。${to}なら防げます`;
      case 'moves': return `相手の打てる場所は${r.mine}か所。${to}なら${r.best}か所です`;
      case 'shape': return `先まで読むと${to}が有利です`;
      case 'end': return grade === 'best' ? `最善を続けると${result(r.mine)}` : `最善を続けると${result(r.mine)}。${to}なら${result(r.best)}`;
      default: return '';
    }
  }

  window.ReversiReview = (root) => {
    const $ = (sel) => root.querySelector(sel);
    const toggle = $('[data-review-toggle]');
    const panel = $('[data-review]');
    const [prev, next] = [$('[data-review-prev]'), $('[data-review-next]')];
    const cells = Array.from({ length: 64 }, () => {
      const cell = document.createElement('span');
      cell.append(document.createElement('i'));
      $('[data-review-board]').append(cell);
      return cell;
    });
    const done = new Map();
    const keyOf = ([b, at]) => `${b}:${at}`;
    let log = [];
    let at = -1;       // 見ている手。-1 は最後の手
    let worker = null;
    let working = false;
    let failed = false;
    let on = true;
    try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* 保存できない端末では毎回オン */ }

    const shown = () => (at < 0 || at >= log.length ? log.length - 1 : at);

    /** 見ている手 → 新しい手 の順に、まだの手を1つずつ分析する */
    function pump() {
      if (!on || working || failed || !log.length) return;
      const job = [log[shown()], ...log.slice().reverse()].find((m) => !done.has(keyOf(m)));
      if (!job) return;
      try {
        if (!worker) {
          worker = new Worker(panel.dataset.worker);
          worker.onmessage = ({ data }) => {
            working = false;
            done.set(keyOf([data.b, data.at]), data);
            draw();
            pump();
          };
          worker.onerror = () => { failed = true; draw(); };
        }
        working = true;
        worker.postMessage({ b: job[0], at: job[1] });
      } catch {
        failed = true;
        draw();
      }
    }

    function draw() {
      toggle.setAttribute('aria-pressed', String(on));
      toggle.classList.toggle('is-active', on);
      panel.hidden = !on || !log.length;
      if (panel.hidden) return;
      const i = shown();
      const [b, mine] = log[i];
      const r = done.get(keyOf(log[i]));
      prev.disabled = i === 0;
      next.disabled = i === log.length - 1;
      cells.forEach((cell, c) => {
        const s = c === mine ? 1 : Number(b[c]);
        cell.className = c === mine ? 'is-mine' : r && c === r.best ? 'is-best' : '';
        cell.firstChild.className = s ? (s === 1 ? 'is-black' : 'is-white') : '';
      });
      $('[data-review-title]').textContent = `${i + 1}手目 ${name(mine)}`;
      const grade = $('[data-review-grade]');
      grade.textContent = r ? GRADES[r.grade] : failed ? '分析できません' : '分析中';
      grade.dataset.grade = r ? r.grade : '';
      $('[data-review-reason]').textContent = r ? reasonText(r) : '';
      $('[data-review-depth]').textContent = r && r.depth ? (r.exact ? '終局まで読み切り' : `${r.depth}手先まで`) : '';
      $('[data-review-best]').hidden = !r || r.best === mine;
      const count = (g) => log.filter((m) => done.get(keyOf(m))?.grade === g).length;
      $('[data-review-total]').textContent = ['best', 'good', 'ok', 'bad'].map((g) => `${GRADES[g]} ${count(g)}`).join(' / ');
    }

    prev.addEventListener('click', () => { at = shown() - 1; draw(); pump(); });
    next.addEventListener('click', () => { at = shown() + 1; if (at >= log.length - 1) at = -1; draw(); pump(); });
    toggle.addEventListener('click', () => {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 今の画面だけに効く */ }
      draw();
      pump();
    });

    return (moves) => {
      if (moves.length !== log.length) at = -1;
      log = moves;
      draw();
      pump();
    };
  };
})();
