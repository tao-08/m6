/*
 * =====================================================================
 *  assets/face_camera.js — アビーコレクションの写真と、人を呼ぶ画面
 * =====================================================================
 *  部屋の画をそのまま大きく映して撮る。写真はこの画面の中だけで作り、サーバーへ送らない。
 *  枠と文字の置き場所は assets/face_photo.js。
 * ===================================================================== */
const FaceParts = window.FaceParts;
const Rooms = window.FaceRooms;
const Photo = window.FacePhoto;
const CALL_MAX = 6;
const PARTS = { vo: ['Vo', 'ボーカル'], gt: ['Gt', 'ギター'], ba: ['Ba', 'ベース'], dr: ['Dr', 'ドラム'], key: ['Key', 'キーボード'] };
const FRAME_NAMES = { none: '枠なし', white: '白', black: '黒', film: 'フィルム', ticket: 'チケット' };

export function createCamera({ app, el, icon, api, stage, world, givePicture, nameOf, memberNames, view, index, room, secret, back, onClose }) {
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
  const partBox = $('[data-call-parts]');
  const partLabel = (play) => el('span', { class: `part part--${play}`, text: PARTS[play][0] });
  const family = () => getComputedStyle(document.body).fontFamily;
  const font = (size) => `700 ${size}px ${family()}`;
  const ruler = document.createElement('canvas').getContext('2d');
  const measure = (text, size) => { ruler.font = font(size); return ruler.measureText(text).width; };
  let photo = null; // {image, people}
  let choice = { frame: 'none', mode: 'none' };
  let busy = false;

  /* ----- 角度と撮影範囲 ----- */
  const recenterButton = $('[data-camera-act="recenter"]');
  function changed() {
    recenterButton.hidden = !view().moved();
    if (!stage.running) stage.render();
  }
  const controls = world.orbitControls(viewBox, () => (screen.hidden ? null : view()), changed);
  const zoom = (factor) => { controls.zoom(factor); changed(); };
  function recenter() { view().recenter(); changed(); viewBox.focus({ preventScroll: true }); }
  screen.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    close();
    e.preventDefault();
  });

  /* ----- 開く・閉じる ----- */
  function start() {
    document.documentElement.classList.add('face-shooting');
    motion.show(screen, true, { y: 0 });
    api_.open = true;
    stage.show(viewBox, view());
    changed(); // 部屋で変えた角度のまま撮る
    viewBox.focus({ preventScroll: true });
  }
  function close() {
    screen.hidden = true;
    shot.hidden = true;
    photo = null;
    api_.open = false;
    document.documentElement.classList.remove('face-shooting');
    stage.show(back(), view());
    onClose();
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
      motion.show(shot, true, { y: 12 });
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
    motion.show(screen, true, { y: 0 });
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
      ...all.members.map((m) => ({ key: m.m, name: memberNames.get(m.m) || '', ids: m.faces, nicks: nicks(m.faces), role: m.role })),
      ...all.others.map((o) => ({ key: o.name, name: o.name, ids: o.faces, nicks: nicks(o.faces), role: null })),
    ];
  }
  const actorOf = (key) => view().actors.find((a) => !a.called?.leaving && keyOf(a.entry.face) === key);
  function instrumentFor(person) {
    const current = room?.();
    if (current !== 'studio' && current !== 'live') return null;
    const part = Rooms.partFor(person.role);
    if (part.play) return { play: part.play, sing: !!part.sing };
    const used = new Set(view().actors.filter((a) => !a.called?.leaving).map((a) => a.called?.pose || a.place?.action));
    const fallback = ['gt', 'ba', 'key', 'vo', 'dr'].find((role) => !used.has(role)) || 'gt';
    return { play: fallback, sing: fallback === 'vo' };
  }
  /** 名前の一覧と楽器の選択を切り替える。person があれば楽器の選択 */
  function step(person) {
    search.hidden = list.hidden = !!person;
    partBox.hidden = $('[data-call-back]').hidden = !person;
    $('[data-call-title]').textContent = person ? person.name : '人を呼ぶ';
  }
  function showList() {
    step(null);
    const q = search.value.trim().toLowerCase();
    const hit = people.filter((p) => !q || [p.name, ...p.nicks.values()].some((t) => t.toLowerCase().includes(q)));
    // 呼んでいる人を先に出す
    hit.sort((a, b) => Number(!!actorOf(b.key)) - Number(!!actorOf(a.key)));
    list.replaceChildren(...hit.slice(0, 30).map((person) => {
      const actor = actorOf(person.key);
      const nick = person.nicks.get(Rooms.versionOf(person.ids, index().date, person.key));
      const { play } = Rooms.partFor(person.role);
      return el('li', {}, el('button', {
        type: 'button', class: 'face-call__item', 'aria-pressed': String(!!actor),
        on: { click: () => (actor ? send(actor) : pick(person)) },
      }, el('span', { class: 'face-call__name', text: person.name }, nick ? el('small', { text: nick }) : null),
      play ? partLabel(play) : null, el('span', { class: 'face-call__mark', text: actor ? '帰す' : '呼ぶ' })));
    }));
  }
  async function openCall() {
    try {
      people = await candidates();
      search.value = '';
      showList();
      dialog.showModal();
      dialog.focus();
    } catch (e) {
      flashToast(e.message);
    }
  }
  /** スタジオとライブは、呼ぶ前に楽器を選ぶ */
  function pick(person) {
    const usual = instrumentFor(person);
    if (!usual) { call(person, null); return; }
    step(person);
    partBox.replaceChildren(...Object.entries(PARTS).map(([play, [, name]]) => el('button', {
      type: 'button', class: 'face-call__part', 'aria-pressed': String(play === usual.play), 'aria-label': name,
      on: { click: () => call(person, { play, sing: play === 'vo' || (play === usual.play && usual.sing) }) },
    }, partLabel(play))));
    dialog.focus();
  }
  async function call(person, playInfo) {
    if (busy) return;
    // 入れ替わりで帰る人がいれば、上限でも呼べる
    const leaving = playInfo ? view().replaced(playInfo).filter((a) => view().calls.includes(a)).length : 0;
    if (view().calls.length - leaving >= CALL_MAX) { flashToast(`呼べるのは${CALL_MAX}人までです`); return; }
    busy = true;
    try {
      const id = Rooms.versionOf(person.ids, index().date, person.key);
      const [face] = (await api('faces', { ids: [id] })).faces;
      if (!face) return;
      const parts = FaceParts.normalize(face.parts);
      const entry = { face, parts, like: 0 };
      dialog.close();
      const actor = view().call(entry, (e) => keyOf(e.face) === person.key, stage.still, playInfo);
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

  const acts = { close, shoot, recenter, in: () => zoom(1.4), out: () => zoom(1 / 1.4), call: openCall, 'call-back': () => { showList(); dialog.focus(); }, 'call-close': () => dialog.close() };
  app.addEventListener('click', (e) => {
    const camera = e.target.closest('[data-camera-act]');
    if (camera) { acts[camera.dataset.cameraAct](); return; }
    const act = e.target.closest('[data-shot-act]')?.dataset.shotAct;
    if (act === 'retake') retake();
    if (act === 'save') save();
  });

  const api_ = { start, openCall, open: false };
  return api_;
}
