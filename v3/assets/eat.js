/* =====================================================================
 *  assets/eat.js — おすすめ飲食店（eat.php）の動き
 * =====================================================================
 *  1. 地図（#eat-map）… Leaflet で OpenStreetMap を出し、#eat-pins のお店と、今のキャンパス（#eat-campus）の吹き出しを立てる
 *  2. 絞り込み・並び替え（#eat-filter）… キーワード・ジャンル・予算でカードとピンを隠し、新着・評価・近い順に並べ替える
 *  3. 口コミの開閉（[data-more-toggle]）… 2件目以降の口コミを出す / 隠す
 *  4. 投稿（#eat-post）… 「探す」で api_eat_search に聞いて候補を出し、選んだお店でフォームを開く。
 *       カードの「口コミを書く」からは、そのお店を選んだ状態で開く
 *
 *  ■ XSS 対策（JS 側）
 *    店名・住所・口コミなど DB や Google から来た文字は innerHTML に入れず、textContent で入れる
 * ===================================================================== */
(() => {
  'use strict';

  const readJson = (id) => {
    const node = document.getElementById(id);
    if (!node) return null;
    try {
      return JSON.parse(node.textContent);
    } catch (e) {
      return null;
    }
  };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';

  // ===================================================================
  //  1. 地図
  // ===================================================================
  const setupMap = () => {
    const box = document.getElementById('eat-map');
    const pins = readJson('eat-pins') || [];
    const campus = readJson('eat-campus');
    if (!box || !campus || !window.L) return null;
    const L = window.L;

    const map = L.map(box, { scrollWheelZoom: false }); // ページのスクロールで地図が拡大縮小しないように（スタジオマップと同じ）
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(map);

    // キャンパスの吹き出し（スタジオマップと同じ見た目。CSS は studio_info.css の .sinfo-campus）
    const logo = document.getElementById('eat-campus').dataset.logo;
    const cIcon = L.divIcon({
      className: 'sinfo-campus',
      html: '<span class="sinfo-campus__bubble"><img src="' + encodeURI(logo) + '" alt=""></span>',
      iconSize: [44, 50], iconAnchor: [22, 50],
    });
    const campusMarker = L.marker([campus.lat, campus.lng], { icon: cIcon, title: '明治大学 ' + campus.name, keyboard: false }).addTo(map);

    const icon = L.divIcon({ className: 'sinfo-pin', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -24] });
    const markers = new Map(); // お店の id → マーカー
    pins.forEach((p) => {
      const pop = el('div', 'sinfo-pop');
      const a = el('a', '', p.name);
      a.href = '#eat-' + p.id;
      pop.append(a, el('div', 'muted small', p.sub));
      const m = L.marker([p.lat, p.lng], { icon, title: p.name }).bindPopup(pop).addTo(map);
      // ピンを押したら、そのカードまでスクロールして目立たせる
      m.on('click', () => focusCard(p.id, false));
      markers.set(String(p.id), m);
    });

    // 表示範囲: キャンパスとピン全部が入るように。ピンが無ければキャンパスの周り
    const fit = (shownMarkers) => {
      if (shownMarkers.length) {
        map.fitBounds(L.featureGroup([campusMarker, ...shownMarkers]).getBounds(), { padding: [30, 30], maxZoom: 17 });
      } else {
        map.setView([campus.lat, campus.lng], 16);
      }
    };
    fit([...markers.values()]);

    // 絞り込み（setupFilter）から呼ばれる: ids（Set）のピンだけ残す
    const setVisible = (ids) => {
      const shown = [];
      markers.forEach((m, id) => {
        if (ids.has(id)) {
          if (!map.hasLayer(m)) m.addTo(map);
          shown.push(m);
        } else if (map.hasLayer(m)) {
          map.removeLayer(m);
        }
      });
      fit(shown);
    };
    const openPin = (id) => {
      const m = markers.get(String(id));
      if (m) {
        map.panTo(m.getLatLng());
        m.openPopup();
      }
    };
    return { setVisible, openPin };
  };

  // カードを目立たせる（ピンから来たときはスクロール、カードから来たときは地図のポップアップを開く）
  let mapApi = null;
  const focusCard = (id, fromCard) => {
    const card = document.getElementById('eat-' + id);
    if (!card) return;
    document.querySelectorAll('.eat-card.is-focus').forEach((c) => c.classList.remove('is-focus'));
    card.classList.add('is-focus');
    if (fromCard) mapApi?.openPin(id);
    else card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  // ===================================================================
  //  2. 絞り込み・並び替え
  // ===================================================================
  const setupFilter = () => {
    const box = document.getElementById('eat-filter');
    const list = document.getElementById('eat-list');
    if (!box || !list) return;
    const cards = [...list.querySelectorAll('.eat-card')];
    const q = box.querySelector('[name="q"]');
    const genre = box.querySelector('[name="genre"]');
    const price = box.querySelector('[name="price"]');
    const sort = box.querySelector('[name="sort"]');
    const count = box.querySelector('[data-filter-count]');
    const empty = document.querySelector('[data-filter-empty]');

    const apply = () => {
      // 空白で区切った語が「すべて」含まれるカードだけ残す（AND 検索）
      const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const shown = new Set();
      cards.forEach((c) => {
        const ok = (!genre.value || c.dataset.genre === genre.value)
          && (!price.value || c.dataset.price === price.value)
          && words.every((w) => c.dataset.hay.includes(w));
        c.hidden = !ok;
        if (ok) shown.add(c.dataset.eatId);
      });
      // 並び替え: DOM の順番を入れ替える（appendChild は「移動」になる）
      const key = {
        new: (c) => Number(c.dataset.order),
        rating: (c) => -Number(c.dataset.rating) * 1000 - Number(c.dataset.count),
        near: (c) => Number(c.dataset.walk),
      }[sort.value] || ((c) => Number(c.dataset.order));
      [...cards].sort((a, b) => key(a) - key(b)).forEach((c) => list.appendChild(c));

      count.textContent = shown.size < cards.length ? shown.size + ' / ' + cards.length : '';
      if (empty) empty.hidden = shown.size > 0;
      mapApi?.setVisible(shown);
    };
    box.addEventListener('input', apply);
    box.addEventListener('change', apply);
  };

  // ===================================================================
  //  3. 口コミの開閉 / カードを押したらピンを開く
  // ===================================================================
  const setupCards = () => {
    document.querySelectorAll('[data-more-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = btn.closest('.eat-card');
        const more = card.querySelectorAll('[data-more]');
        const open = [...more].some((m) => m.hidden);
        more.forEach((m) => { m.hidden = !open; });
        btn.classList.toggle('is-open', open);
      });
    });
    document.querySelectorAll('.eat-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a, button, form')) return; // リンク・ボタンを押したときは、そちらの動きだけ
        focusCard(card.dataset.eatId, true);
      });
    });
    // 投稿のあと（#eat-12 で戻ってくる）は、そのお店を目立たせる
    const m = location.hash.match(/^#eat-(\d+)$/);
    if (m) focusCard(m[1], true);
  };

  // ===================================================================
  //  4. 投稿
  // ===================================================================
  const setupPost = () => {
    const box = document.getElementById('eat-post');
    if (!box) return;
    const searchForm = box.querySelector('[data-search]');
    const status = box.querySelector('[data-search-status]');
    const results = box.querySelector('[data-results]');
    const form = box.querySelector('[data-post-form]');
    const genreNames = {};
    form.querySelectorAll('[name="genre"] option').forEach((o) => { genreNames[o.value] = o.textContent; });

    const say = (text) => {
      status.textContent = text;
      status.hidden = !text;
    };

    // お店を選ぶ → フォームを出す。v = {placeId, name, address, genre, price, rating, menu, comment}（無い項目は初期値のまま）
    const pick = (v) => {
      form.elements.place_id.value = v.placeId;
      form.querySelector('[data-picked-name]').textContent = v.name;
      form.querySelector('[data-picked-address]').textContent = v.address || '';
      if (v.genre && genreNames[v.genre]) form.elements.genre.value = v.genre;
      if (v.price) form.elements.price.value = String(v.price);
      if (v.rating) form.querySelector('[name="rating"][value="' + Number(v.rating) + '"]').checked = true;
      form.elements.menu.value = v.menu || '';
      form.elements.comment.value = v.comment || '';
      searchForm.hidden = true;
      results.replaceChildren();
      say('');
      form.hidden = false;
    };
    const unpick = () => {
      form.hidden = true;
      form.elements.place_id.value = '';
      searchForm.hidden = false;
      searchForm.elements.q.focus();
    };
    form.querySelector('[data-unpick]').addEventListener('click', unpick);

    searchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = searchForm.elements.q.value.trim();
      if (!q) return;
      say('検索中…');
      results.replaceChildren();
      const res = await fetch('api_eat_search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf() },
        body: JSON.stringify({ q, campus: searchForm.dataset.campus }),
      }).catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if (!res || !res.ok || !data || !Array.isArray(data.places)) {
        say((data && data.error) || 'お店を検索できませんでした');
        return;
      }
      if (!data.places.length) {
        say('見つかりませんでした');
        return;
      }
      say('');
      data.places.forEach((p) => {
        const li = el('li');
        const btn = el('button', 'eat-result');
        btn.type = 'button';
        const text = el('span', 'eat-result__text');
        text.append(el('strong', '', p.name), el('span', 'muted small', p.address));
        btn.append(text, el('span', 'muted small eat-result__km', Math.max(1, Math.round(p.km * 1000 * 1.25 / 80)) + '分'));
        btn.addEventListener('click', () => pick({ placeId: p.id, name: p.name, address: p.address, genre: p.genre }));
        li.append(btn);
        results.append(li);
      });
    });

    // カードの「口コミを書く / 口コミを編集」→ そのお店を選んだ状態で投稿フォームを開く（自分の口コミがあれば、その内容を入れる）
    //   gid = Google の Place ID。投稿済みのお店なので、サーバーは DB から探して Google を呼ばない
    document.querySelectorAll('[data-write]').forEach((btn) => {
      btn.addEventListener('click', () => {
        let v = null;
        try {
          v = JSON.parse(btn.dataset.place);
        } catch (e) {
          return;
        }
        pick({ ...v, placeId: v.gid });
        box.open = true;
        box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    });
  };

  mapApi = setupMap();
  setupFilter();
  setupCards();
  setupPost();
})();
