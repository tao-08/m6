/*
 * =====================================================================
 *  assets/face_camera.js — 顔メーカーの写真と、人を呼ぶ画面
 * =====================================================================
 *  部屋の画をそのまま大きく映して撮る。写真はこの画面の中だけで作り、サーバーへ送らない。
 *  枠と文字の置き場所は assets/face_photo.js。
 * ===================================================================== */
const FaceParts = window.FaceParts;
const Rooms = window.FaceRooms;
const Photo = window.FacePhoto;
const CALL_MAX = 6;
const FRAME_NAMES = { none: '枠なし', white: '白', black: '黒', film: 'フィルム', ticket: 'チケット' };

export function createCamera({ app, el, icon, api, stage, givePicture, nameOf, memberNames, view, index, secret, back }) {
  const $ = (selector) => app.querySelector(selector);
  const screen = $('[data-camera]');
  const viewBox = $('[data-camera-view]');
  const shot = $('[data-shot]');
  const preview = $('[data-shot-preview]');
  const frames = $('[data-frames]');
  const comment = $('[data-comment]');
  const dialog = $('[data-call]');
  const list = $('[data-call-list]');
  const search = $('[data-call-q]');
  const family = () => getComputedStyle(document.body).fontFamily;
  const font = (size) => `700 ${size}px ${family()}`;
  const ruler = document.createElement('canvas').getContext('2d');
  const measure = (text, size) => { ruler.font = font(size); return ruler.measureText(text).width; };
  let photo = null; // {image, people}
  let choice = { frame: 'none', mode: 'none' };
  let busy = false;

  /* ----- 撮影範囲 ----- */
  function move(k, x, y) {
    const lens = view().lens;
    lens.k = k;
    lens.x = x;
    lens.y = y;
    view().aim();
    if (!stage.running) stage.render();
  }
  /** 画面の (px, py)（0〜1）を動かさずに拡大する */
  function zoom(factor, px = 0.5, py = 0.5) {
    const { k, x, y } = view().lens;
    const next = Math.min(4, Math.max(1, k * factor));
    move(next, x + (px - 0.5) * (1 / k - 1 / next), y + (py - 0.5) * (1 / k - 1 / next));
  }
  const pan = (dx, dy) => { const { k, x, y } = view().lens; move(k, x - dx / k, y - dy / k); };

  const fingers = new Map();
  const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  viewBox.addEventListener('pointerdown', (e) => { viewBox.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  viewBox.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const rect = viewBox.getBoundingClientRect();
    if (fingers.size === 2) {
      const before = spread();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = spread();
      pan((after.x - before.x) / rect.width, (after.y - before.y) / rect.height);
      if (before.d > 0) zoom(after.d / before.d, (after.x - rect.left) / rect.width, (after.y - rect.top) / rect.height);
    } else {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pan((e.clientX - last.x) / rect.width, (e.clientY - last.y) / rect.height);
    }
  });
  for (const type of ['pointerup', 'pointercancel']) viewBox.addEventListener(type, (e) => fingers.delete(e.pointerId));
  viewBox.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = viewBox.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY / 400), (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
  }, { passive: false });
  screen.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (step) pan(...step);
    else if (e.key === '+' || e.key === ';') zoom(1.25);
    else if (e.key === '-') zoom(0.8);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
  });

  /* ----- 開く・閉じる ----- */
  function start() {
    document.documentElement.classList.add('face-shooting');
    screen.hidden = false;
    api_.open = true;
    stage.show(viewBox, view());
    move(1, 0.5, 0.5);
    viewBox.focus({ preventScroll: true });
  }
  function close() {
    screen.hidden = true;
    shot.hidden = true;
    photo = null;
    api_.open = false;
    document.documentElement.classList.remove('face-shooting');
    move(1, 0.5, 0.5);
    stage.show(back(), view());
    $('[data-act="camera"]').focus({ preventScroll: true });
  }

  /* ----- 撮る ----- */
  async function shoot() {
    if (busy) return;
    busy = true;
    try {
      await document.fonts.ready;
      const taken = stage.shoot(1600);
      if (!taken) return;
      photo = {
        image: taken.image,
        people: taken.people.map(({ entry, points }) => ({ name: nameOf(entry.face), nickname: entry.face.nickname || '', points })),
      };
      choice = { frame: 'none', mode: 'none' };
      comment.value = '';
      pressNames();
      if (!stage.still) {
        viewBox.classList.remove('is-shot');
        void viewBox.offsetWidth;
        viewBox.classList.add('is-shot');
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      stage.show(null, null);
      screen.hidden = true;
      shot.hidden = false;
      fitShot();
      thumbs();
      redraw();
    } finally {
      busy = false;
    }
  }
  function retake() {
    shot.hidden = true;
    photo = null;
    screen.hidden = false;
    stage.show(viewBox, view());
    viewBox.focus({ preventScroll: true });
  }

  /* ----- 確認の画面 ----- */
  const planFor = (frame) => Photo.layout({ frame, photoW: photo.image.width, photoH: photo.image.height, people: photo.people, mode: choice.mode, comment: comment.value, measure });
  function paint(canvas, plan, scale = 1) {
    canvas.width = Math.round(plan.width * scale);
    canvas.height = Math.round(plan.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    Photo.draw(ctx, plan, photo.image, font);
  }
  function thumbs() {
    frames.replaceChildren(...Photo.FRAMES.map((frame) => el('button', {
      type: 'button', class: 'face-shot__frame', 'data-frame': frame, 'aria-label': FRAME_NAMES[frame], title: FRAME_NAMES[frame],
      'aria-pressed': String(frame === choice.frame), on: { click: () => { choice.frame = frame; redraw(); } },
    }, el('canvas'))));
  }
  function redraw() {
    if (!photo) return;
    const plan = planFor(choice.frame);
    paint(preview, plan);
    $('[data-shot-note]').hidden = !(choice.mode === 'nick' && plan.missing > 0);
    for (const button of frames.children) {
      button.setAttribute('aria-pressed', String(button.dataset.frame === choice.frame));
      const small = planFor(button.dataset.frame);
      paint(button.firstChild, small, 96 / Math.max(small.width, small.height));
    }
  }
  function pressNames() {
    for (const tab of app.querySelectorAll('[data-names]')) {
      tab.classList.toggle('is-active', tab.dataset.names === choice.mode);
      tab.setAttribute('aria-pressed', String(tab.dataset.names === choice.mode));
    }
  }
  for (const tab of app.querySelectorAll('[data-names]')) tab.addEventListener('click', () => { choice.mode = tab.dataset.names; pressNames(); redraw(); });
  comment.addEventListener('input', () => {
    const lines = comment.value.split('\n');
    if (lines.length > 3) comment.value = lines.slice(0, 3).join('\n') + lines.slice(3).join('');
    redraw();
  });
  /** キーボードが出ても、写真と入力欄が隠れない高さにする */
  function fitShot() {
    const vv = window.visualViewport;
    if (!vv || shot.hidden) return;
    shot.style.height = `${vv.height}px`;
    shot.style.top = `${vv.offsetTop}px`;
    // 画面の下がキーボードで隠れているときだけ、枠と名前の切り替えをたたむ
    shot.classList.toggle('is-typing', document.activeElement === comment && vv.height < window.innerHeight - 120);
  }
  window.visualViewport?.addEventListener('resize', fitShot);
  window.visualViewport?.addEventListener('scroll', fitShot);
  comment.addEventListener('focus', fitShot);
  comment.addEventListener('blur', () => setTimeout(fitShot, 100));

  async function save() {
    if (busy || !photo) return;
    busy = true;
    try {
      const canvas = document.createElement('canvas');
      paint(canvas, planFor(choice.frame));
      const now = new Date();
      const two = (n) => String(n).padStart(2, '0');
      await givePicture(canvas.toDataURL('image/png'), `写真_${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}`);
    } finally {
      busy = false;
    }
  }

  /* ----- 人を呼ぶ ----- */
  const keyOf = (face) => (face.member !== null ? face.member : face.name);
  let people = []; // [{key, name, ids, nicks}]

  async function candidates() {
    const all = index();
    if (secret()) { // ここでは自分の非公開の顔だけ
      const { ids } = await api('secret');
      const faces = [];
      for (let i = 0; i < ids.length; i += 30) faces.push(...(await api('faces', { ids: ids.slice(i, i + 30) })).faces);
      const by = new Map();
      for (const f of faces) {
        const key = keyOf(f);
        if (!by.has(key)) by.set(key, { key, name: nameOf(f), ids: [], nicks: new Map() });
        by.get(key).ids.push(f.id);
        if (f.nickname) by.get(key).nicks.set(f.id, f.nickname);
      }
      return [...by.values()];
    }
    const nicks = (ids) => new Map(ids.filter((id) => all.nicks[id]).map((id) => [id, all.nicks[id]]));
    return [
      ...all.members.map((m) => ({ key: m.m, name: memberNames.get(m.m) || '', ids: m.faces, nicks: nicks(m.faces) })),
      ...all.others.map((o) => ({ key: o.name, name: o.name, ids: o.faces, nicks: nicks(o.faces) })),
    ];
  }
  const actorOf = (key) => view().calls.find((a) => keyOf(a.entry.face) === key);
  function showList() {
    const q = search.value.trim().toLowerCase();
    const hit = people.filter((p) => !q || [p.name, ...p.nicks.values()].some((t) => t.toLowerCase().includes(q)));
    // 呼んでいる人を先に出す
    hit.sort((a, b) => Number(!!actorOf(b.key)) - Number(!!actorOf(a.key)));
    list.replaceChildren(...hit.slice(0, 30).map((person) => {
      const actor = actorOf(person.key);
      const nick = person.nicks.get(Rooms.versionOf(person.ids, index().date, person.key));
      return el('li', {}, el('button', {
        type: 'button', class: 'face-call__item', 'aria-pressed': String(!!actor),
        on: { click: () => (actor ? send(actor) : call(person)) },
      }, el('span', { text: person.name }), nick ? el('small', { text: nick }) : null, el('span', { class: 'face-call__mark', text: actor ? '帰す' : '呼ぶ' })));
    }));
  }
  async function openCall() {
    try {
      people = await candidates();
      search.value = '';
      showList();
      dialog.showModal();
    } catch (e) {
      flashToast(e.message);
    }
  }
  async function call(person) {
    if (busy) return;
    if (view().calls.length >= CALL_MAX) { flashToast(`呼べるのは${CALL_MAX}人までです`); return; }
    busy = true;
    try {
      const id = Rooms.versionOf(person.ids, index().date, person.key);
      const [face] = (await api('faces', { ids: [id] })).faces;
      if (!face) return;
      const parts = FaceParts.normalize(face.parts);
      const entry = { face, parts, like: 0 };
      dialog.close();
      const actor = view().call(entry, (e) => keyOf(e.face) === person.key, stage.still);
      if (!actor) { flashToast('立てる場所がありません'); return; }
      await actor.person.ready;
      if (!stage.running) stage.render();
    } catch (e) {
      flashToast(e.message);
    } finally {
      busy = false;
    }
  }
  function send(actor) {
    dialog.close();
    view().dismiss(actor, stage.still);
    if (!stage.running) stage.render();
  }
  search.addEventListener('input', showList);

  const acts = { close, shoot, in: () => zoom(1.4), out: () => zoom(1 / 1.4), call: openCall, 'call-close': () => dialog.close() };
  app.addEventListener('click', (e) => {
    const camera = e.target.closest('[data-camera-act]');
    if (camera) { acts[camera.dataset.cameraAct](); return; }
    const act = e.target.closest('[data-shot-act]')?.dataset.shotAct;
    if (act === 'retake') retake();
    if (act === 'save') save();
  });

  const api_ = { start, open: false };
  return api_;
}
