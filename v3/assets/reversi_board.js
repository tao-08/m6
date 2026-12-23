/* =====================================================================
 *  assets/reversi_board.js — リバーシの盤の描画（reversi.js と reversi_vs.js が使う）
 * ===================================================================== */
(() => {
  'use strict';
  /** boardEl にマスを 64 個作り、描く関数を返す。onPick(番号) はマスを押したとき */
  window.ReversiBoard = (boardEl, onPick) => {
    const cells = Array.from({ length: 64 }, (_, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'rv-cell';
      cell.append(document.createElement('span'));
      cell.addEventListener('click', () => onPick(i));
      boardEl.append(cell);
      return cell;
    });
    /** board = 0/1/2 の 64 個、legal = 打てる番号、last = 直前の手 */
    return (board, legal = [], last = -1) => {
      cells.forEach((cell, i) => {
        const s = board[i];
        const can = legal.includes(i);
        cell.classList.toggle('is-legal', can);
        cell.classList.toggle('is-last', i === last);
        cell.setAttribute('aria-disabled', String(!can)); // disabled にするとキーボードのフォーカスが外れる
        cell.setAttribute('aria-label', `${Math.floor(i / 8) + 1}行${(i % 8) + 1}列${s ? (s === 1 ? ' 黒' : ' 白') : ''}`);
        cell.firstChild.className = 'rv-disc' + (s ? (s === 1 ? ' is-black' : ' is-white') : '');
      });
    };
  };
})();
