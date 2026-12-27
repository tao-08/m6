/*
 * rate.js — 開始画面のレートを、選んでいる難しさの額に切り替える（lib/casino.php の casino_rate_html）
 *   画面側の JS は何も書かない。JS で難しさを選び直すときは、change を発火させる
 */
(() => {
  'use strict';
  const sync = () => document.querySelectorAll('[data-rate-from]').forEach((box) => {
    const on = document.querySelector(box.dataset.rateFrom);
    if (!on) return;
    const level = on.value || on.dataset.l;
    box.querySelectorAll('[data-rate-level]').forEach((c) => { c.hidden = c.dataset.rateLevel !== level; });
  });
  // DOMContentLoaded: 画面の JS が読み込み時に前回の難しさを選び直した分を合わせる
  ['change', 'click', 'DOMContentLoaded'].forEach((t) => document.addEventListener(t, sync));
})();
