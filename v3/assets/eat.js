/* =====================================================================
 *  assets/eat.js — おすすめ飲食店（eat.php）の動き
 * =====================================================================
 *  1. 地図（#eat-map）… Google マップを出し、#eat-pins のお店と、今のキャンパス（#eat-campus）の吹き出しを立てる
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
  // ピンの中の柄（Material Symbols に無いもの。色は白、大きさは CSS の .sinfo-pin svg）
  const svg = (body) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';
  const PIN_SVG = {
    matsu: '<svg viewBox="0 0 512 512" aria-hidden="true"><path fill="#fff" stroke="none" d="M492.722,241.72c0,0,0-0.052-0.064-0.122c-8.134-12.015-18.527-22.346-30.544-30.48c0,0,0-0.058-0.065-0.058c-18.024-12.207-39.864-19.342-63.277-19.342c-8.262,0-16.274,0.941-24.034,2.565c-9.452-57.015-59.026-100.456-118.736-100.456c-59.712,0-109.284,43.441-118.738,100.456c-7.76-1.624-15.772-2.565-24.035-2.565C50.702,191.717,0,242.416,0,304.949c0,24.093,7.512,46.374,20.341,64.718c7.574,10.892,17.09,20.399,27.98,27.979c18.398,12.955,40.812,20.529,64.908,20.529c53.828,0,89.254-22.41,142.773-22.41c53.516,0,88.942,22.41,142.77,22.41c62.532,0,113.228-50.7,113.228-113.225C512,281.533,504.926,259.818,492.722,241.72z M181.704,337.15c-5.382,7.934-30.641-1.985-63.368-22.037c-30.518-18.698-41.018-37.222-35.632-45.149c5.378-7.928,25.5-3.661,55.12,16.435C167.434,306.502,187.082,329.222,181.704,337.15z M271.554,242.648c-2.994,41.418-9.088,67.451-15.553,67.451c-6.468,0-12.568-26.033-15.556-67.451c-2.688-37.176,3.577-71.349,15.556-71.349C267.977,171.299,274.239,205.472,271.554,242.648z M390.268,315.113c-32.726,20.052-57.989,29.97-63.367,22.037c-5.385-7.928,14.263-30.648,43.879-50.751c29.62-20.096,49.736-24.363,55.121-16.435C431.279,277.891,420.786,296.415,390.268,315.113z"/></svg>', // 松の葉（ユーザー提供のアイコン）
    raimon: svg('<path transform="translate(12 12) scale(.9) translate(-12 -12)" d="M20 20H5Q4 20 4 19V5Q4 4 5 4H19Q20 4 20 5V15Q20 16 19 16H9Q8 16 8 15V9Q8 8 9 8H15Q16 8 16 9V11Q16 12 15 12H12" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'), // 雷文
    fish: svg('<path d="M2 12C5 7 12 6 17.5 9.5L21.5 7.5V16.5L17.5 14.5C12 18 5 17 2 12Z" fill="#fff" stroke="#fff" stroke-width="1.5"/><circle cx="7" cy="11" r="1.3" fill="var(--c)" stroke="none"/>'), // 魚
    beer: '<svg viewBox="170 175 1150 1150" aria-hidden="true"><g fill="#fff" stroke="#fff" stroke-width="56"><path d="M380 545C330 500 325 440 350 400C380 350 440 350 482 362C510 310 560 290 605 292C650 292 690 310 712 335C760 315 820 325 850 370C890 365 930 380 960 420C990 470 975 520 935 548H845C840 560 850 600 840 620C820 650 755 650 745 620C740 590 750 545 735 545H380Z"/><path d="M380 545V1150C380 1190 420 1205 460 1205H860C905 1205 935 1180 935 1135V545Z"/><path d="M935 650H1040C1085 650 1110 690 1110 735V960C1110 1010 1080 1040 1040 1040H935" fill="none" stroke-width="100"/><path d="M520 700V1030M657 700V1030M795 750V1030M380 1110H935" stroke="var(--c)"/></g></svg>', // ビールジョッキ（ユーザー提供の画像をなぞり、塗りつぶし）
    gravy: '<svg viewBox="-150 -540 2300 1700" preserveAspectRatio="none" aria-hidden="true"><g fill="#fff" stroke="#fff" stroke-width="70" stroke-linejoin="round"><path d="M0 90C60 25 140 0 250 0C650 0 850 250 1100 252C1250 253 1400 235 1507 205L1578 258C1450 500 1300 610 1137 662L1192 805C1205 835 1195 872 1145 872H670C625 872 615 835 628 805L692 637C470 550 400 350 270 220C190 140 100 110 0 90Z"/><rect x="592" y="905" width="622" height="115" rx="30"/></g><path d="M1540 235A230 230 0 1 1 1625 545" stroke-width="90"/></svg>', // グレービーボート（ユーザー提供の画像をなぞったもの）
  };
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';

  // ===================================================================
  //  1. 地図
  // ===================================================================
  const setupMap = () => {
    const box = document.getElementById('eat-map');
    const pins = readJson('eat-pins') || [];
    const campus = readJson('eat-campus');
    if (!box || !campus) return null;

    // Google マップの読み込み（非同期）が終わる前に絞り込み・カード操作が来ることがあるので、最後の条件を覚えておいて読み込み後に当てる
    let pending = null;
    let setVisible = (ids) => { pending = ids; };
    let openPin = () => {};

    // Google の <script ... &callback=eatMapReady> が読み終わったら呼ぶ（eat.php の最後で読む）
    window.eatMapReady = async () => {
      const { Map, InfoWindow } = await google.maps.importLibrary('maps');
      const { AdvancedMarkerElement } = await google.maps.importLibrary('marker');
      const dark = document.documentElement.dataset.theme === 'dark';
      const map = new Map(box, {
        mapId: 'DEMO_MAP_ID', colorScheme: dark ? 'DARK' : 'LIGHT', gestureHandling: 'cooperative',
        mapTypeControl: false, streetViewControl: false, center: { lat: campus.lat, lng: campus.lng }, zoom: 16,
      });
      const info = new InfoWindow();
      const pinEl = (cls, html) => { const d = el('div', cls); d.innerHTML = html; return d; }; // HTML は固定の文字だけ

      // キャンパスの吹き出し（CSS は studio_info.css の .sinfo-campus）
      const logo = document.getElementById('eat-campus').dataset.logo;
      if (campus.univ !== false) { // 新宿など、キャンパスでないエリアには出さない
        new AdvancedMarkerElement({
          map, position: { lat: campus.lat, lng: campus.lng }, title: '明治大学 ' + campus.name, zIndex: -1,
          content: pinEl('sinfo-campus', '<span class="sinfo-campus__bubble"><img src="' + encodeURI(logo) + '" alt=""></span>'),
        });
      }

      const markers = new window.Map(); // お店の id → マーカー（Map は Google の Map に隠れるので window.Map）
      pins.forEach((p) => {
        const pop = el('div', 'sinfo-pop');
        const a = el('a', '', p.name);
        a.href = '#eat-' + p.id;
        a.addEventListener('click', (e) => { e.preventDefault(); focusCard(p.id, false); }); // 名前を押したときだけ、そのカードへスクロール
        pop.append(a, el('div', 'muted small', p.sub));
        const m = new AdvancedMarkerElement({ map, position: { lat: p.lat, lng: p.lng }, title: p.name, content: pinEl('sinfo-pin tag--c-' + p.color, '<span>' + (PIN_SVG[p.icon] || '<i class="icon icon--fill" aria-hidden="true">' + p.icon + '</i>') + '</span>') });
        m.open = () => { info.setContent(pop); info.open({ map, anchor: m }); };
        m.addListener('click', m.open); // ピンは吹き出しを開くだけ。スクロールしない
        markers.set(String(p.id), m);
      });

      // 表示範囲: キャンパスとピン全部が入るように。ピンが無ければキャンパスの周り。寄りすぎないよう 16 まで
      const fit = (list) => {
        const all = [{ lat: campus.lat, lng: campus.lng }, ...list.map((m) => m.position)];
        if (all.length === 1) { map.setCenter(all[0]); map.setZoom(16); return; }
        const b = new google.maps.LatLngBounds();
        all.forEach((q) => b.extend(q));
        map.fitBounds(b, 30);
        google.maps.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 17) map.setZoom(17); });
      };
      fit([...markers.values()]);

      // 絞り込み（setupFilter）から呼ばれる: ids（Set）のピンだけ残す
      setVisible = (ids) => {
        const shown = [];
        markers.forEach((m, id) => {
          const on = ids.has(id);
          m.map = on ? map : null; // null = 地図から外す
          if (on) shown.push(m);
        });
        fit(shown);
      };
      openPin = (id) => {
        const m = markers.get(String(id));
        if (m) { map.panTo(m.position); m.open(); }
      };
      // 現在地ボタン: 押したときだけ位置を取り、青い点を置いて地図を寄せる（位置はブラウザの中だけで使い、送らない）
      let here = null;
      const locate = el('button', 'eat-locate');
      locate.type = 'button';
      locate.setAttribute('aria-label', '現在地');
      locate.title = '現在地';
      locate.innerHTML = '<i class="icon" aria-hidden="true">my_location</i>';
      locate.addEventListener('click', () => {
        if (!navigator.geolocation) return;
        locate.disabled = true;
        navigator.geolocation.getCurrentPosition((pos) => {
          locate.disabled = false;
          const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (here) here.position = at;
          else here = new AdvancedMarkerElement({ map, position: at, title: '現在地', zIndex: 1000, content: el('div', 'eat-here') });
          map.panTo(at);
          document.dispatchEvent(new CustomEvent('eat:here', { detail: at })); // 徒歩の分数を現在地から数え直す（setupFilter）
        },() => { locate.disabled = false; }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
      });
      map.controls[google.maps.ControlPosition.RIGHT_BOTTOM].push(locate);

      if (pending) setVisible(pending);
    };
    return { setVisible: (ids) => setVisible(ids), openPin: (id) => openPin(id) };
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
      const before = new Map(cards.map((c) => [c, c.getBoundingClientRect().top])); // 動く前の位置（FLIP）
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
      // 並び替えのアニメーション: 前の位置から今の位置へすべらせる
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cards.forEach((c) => {
          if (c.hidden || !before.get(c)) return; // 隠れていたカード（top = 0）は動かさない
          const dy = before.get(c) - c.getBoundingClientRect().top;
          if (dy) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 300, easing: 'ease' });
        });
      }

      count.textContent = shown.size < cards.length ? shown.size + ' / ' + cards.length : '';
      if (empty) empty.hidden = shown.size > 0;
      mapApi?.setVisible(shown);
    };
    box.addEventListener('input', apply);
    box.addEventListener('change', apply);
    // 現在地ボタンのあと: 徒歩の分数を現在地から数え直す（直線距離 × 1.25 ÷ 分速 80m。PHP の eat_walk_min と同じ）
    document.addEventListener('eat:here', (e) => {
      const rad = (d) => d * Math.PI / 180;
      cards.forEach((c) => {
        const lat = Number(c.dataset.lat), lng = Number(c.dataset.lng);
        const dLat = rad(lat - e.detail.lat), dLng = rad(lng - e.detail.lng);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(e.detail.lat)) * Math.cos(rad(lat)) * Math.sin(dLng / 2) ** 2;
        const min = Math.max(1, Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 1000 * 1.25 / 80));
        c.dataset.walk = min;
        c.querySelector('[data-walk-min]').textContent = min;
      });
      if (sort.value === 'near') apply();
    });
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
    // 地図に戻る: 地図までスクロールして、そのお店のピンの吹き出しを開く
    document.querySelectorAll('[data-to-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.closest('.eat-card').dataset.eatId;
        focusCard(id, true);
        document.getElementById('eat-map')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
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
      // すでに登録済みのお店（カードから開いたとき）は DB の値が使われるので、直せない
      for (const [k, val] of [['name', v.name], ['address', v.address || '']]) {
        form.elements[k].value = val;
        form.elements[k].readOnly = !!v.gid;
      }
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

  // 「マップで見る」: Android は標準のマップアプリで開く。iPhone・PC は Google マップのリンクのまま（iPhone は Google マップのアプリがあればアプリで開く）
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-geo]');
    if (!a || !/Android/.test(navigator.userAgent)) return;
    e.preventDefault();
    const ll = a.dataset.geo;
    location.href = 'geo:' + ll + '?q=' + ll + '(' + encodeURIComponent(a.dataset.geoName) + ')';
  });

  mapApi = setupMap();
  setupFilter();
  setupCards();
  setupPost();
})();
