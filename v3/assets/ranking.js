/* =====================================================================
 *  assets/ranking.js — ランキングのカード（partials/ranking_card.php）の動き。ブロックパズル・イントロクイズ共通
 *    ・「月間」「ベストスコア」のタブの切り替え
 *    ・「すべて表示 / 畳む」（一覧ごと）
 *    ・API の返事（ranking / month_ranking / last_month_top）で一覧を描き直す: Ranking.render(root, data)
 *    ・結果欄の文: Ranking.bestText(r)（自己ベスト更新）/ Ranking.rankText(r)（順位）。r は API の返事
 *  名前は textContent で入れる（HTML として解釈されない）。
 *  ブロックパズル・イントロクイズの JS より先に読み込む（どちらも defer で、並んだ順に実行される）
 * ===================================================================== */
(() => {
  const fmt = (n) => Number(n).toLocaleString('ja-JP');
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };

  /** 先月の1位の文。lib/ranking.php の ranking_last_text と同じ形 */
  const lastText = (top) => (top ? `先月の1位: ${top.names.join('、')} ${fmt(top.score)}` : '');

  /** 自分の名前のボタン（partials/ranking_card.php と同じ形） */
  function editButton(name) {
    const b = el('button', 'game-ranking__name game-ranking__edit', '');
    const text = el('span', '', name);
    text.dataset.rankMyName = '';
    const pen = el('span', 'icon', 'edit');
    pen.setAttribute('aria-hidden', 'true');
    b.append(text, pen);
    b.type = 'button';
    b.dataset.rankEdit = '';
    b.setAttribute('aria-label', 'ニックネームを変更');
    b.title = 'ニックネームを変更';
    return b;
  }

  /** 自分の名前を押すと入力欄に変わる。Enter・外を押すと保存（api_game_name.php）、Esc でやめる。空欄で本名に戻る */
  function setupEdit(root) {
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rank-edit]');
      if (!btn) return;
      const old = btn.querySelector('[data-rank-my-name]').textContent;
      const real = root.dataset.realName || '';
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 30;
      input.value = old === real ? '' : old;
      input.placeholder = real;
      input.setAttribute('aria-label', 'ニックネーム');
      const wrap = el('span', 'game-ranking__name game-ranking__name-edit', '');
      wrap.append(input);
      btn.replaceWith(wrap);
      input.focus();
      let done = false;
      const finish = async (save) => {
        if (done) return;
        done = true;
        let name = old;
        if (save && input.value.trim() !== (old === real ? '' : old)) {
          try {
            name = (await apiPost('api_game_name.php', { name: input.value }, '保存できませんでした')).name;
          } catch (err) {
            alert(err.message);
          }
        }
        wrap.replaceWith(editButton(name));
        root.querySelectorAll('[data-rank-my-name]').forEach((s) => { s.textContent = name; }); // もう片方のタブの自分の行もそろえる
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.isComposing) return;
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        if (ev.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
    });
  }

  function setup(root) {
    setupEdit(root);
    const tabs = root.querySelectorAll('[data-rank-tab]');
    const panels = root.querySelectorAll('[data-rank-panel]');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => {
          const on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
        panels.forEach((p) => { p.hidden = p.dataset.rankPanel !== tab.dataset.rankTab; });
      });
    });
    // 畳む行（.is-fold）を隠すのは CSS（一覧が is-collapsed のとき）。一覧ごとにボタンで付け外しする
    panels.forEach((p) => {
      const tgl = p.querySelector('[data-rank-toggle]');
      const lst = p.querySelector('[data-rank-list]');
      if (!tgl || !lst) return;
      tgl.addEventListener('click', () => {
        const open = lst.classList.toggle('is-collapsed') === false; // toggle は「付いた」なら true を返す → false なら展開中
        const label = open ? '畳む' : 'すべて表示';
        tgl.setAttribute('aria-expanded', String(open));
        tgl.setAttribute('aria-label', label);
        tgl.title = label;
        // 向きの反転は CSS（[aria-expanded="true"] で回転）。アイコン名の差し替えはしない: フォントは使う名前だけ読み込む（lib/icon_names.php）
      });
    });
  }

  /** API の返事で描き直す。開閉・選んでいるタブの状態は要素の class が持つので、描き直しても保たれる */
  function render(root, data) {
    const lists = { month: data.month_ranking || [], best: data.ranking || [] };
    root.querySelectorAll('[data-rank-panel]').forEach((p) => {
      const rows = lists[p.dataset.rankPanel] || [];
      p.querySelector('[data-rank-list]').replaceChildren(...rows.map((x) => {
        const li = document.createElement('li');
        li.className = 'game-ranking__row' + (x.me ? ' is-me' : '') + (x.fold ? ' is-fold' : '');
        const name = x.me ? editButton(x.name) : el('span', 'game-ranking__name', x.name);
        if (!x.me && x.real) name.append(' ', el('span', 'muted', `（${x.real}）`));
        li.append(el('span', 'game-ranking__rank', String(x.rank)), name, el('span', 'game-ranking__score', fmt(x.score)));
        return li;
      }));
      p.querySelector('[data-rank-empty]').hidden = rows.length > 0;
      p.querySelector('[data-rank-toggle]').hidden = !rows.some((x) => x.fold); // 畳む行が無ければボタンも要らない
      const last = p.querySelector('[data-rank-last]');
      if (last) {
        last.textContent = lastText(data.last_month_top);
        last.hidden = !data.last_month_top;
      }
    });
  }

  /** ベストスコアを超えたら「自己ベスト更新」、今月の記録だけ超えたら「今月の自己ベスト更新」。どちらでもなければ '' */
  const bestText = (r) => (r?.best ? '自己ベスト更新' : r?.month_best ? '今月の自己ベスト更新' : '');

  /** 月間とベストの順位を短く */
  const rankText = (r) => [r.month_mine && `月間 ${r.month_mine.rank}位`, r.mine && `ベスト ${r.mine.rank}位`].filter(Boolean).join(' / ');

  window.Ranking = { fmt, render, bestText, rankText };
  document.querySelectorAll('[data-ranking]').forEach(setup);
})();
