// メンバーページの「白本・コレクション」欄。開いたときに初めて 3D を読んで、アバターを描き、楽器の画面（ギャラリーと同じ）を用意する。
// アバターと持ち物は、押すと大きく出す
let tools = null;
function load3d() {
  tools ||= import('./face_world.js').then((world) => {
    const stage = world.createStage();
    return stage && { stage, head: world.createPreview('head', 2), portrait: world.createPreview('portrait', 2) };
  });
  return tools;
}
async function snap(img, frame, width, height) {
  const got = await load3d();
  if (!got) return null; // 3D が使えない端末では代わりの文字（alt）のまま
  await got[frame].setPerson(JSON.parse(img.dataset.face));
  return got.stage.snapshot(got[frame], width, height);
}
// 3D の舞台は1つなので、順番に描く
let queue = Promise.resolve();
const enqueue = (job) => { queue = queue.then(job).catch((err) => console.error(err)); };

document.addEventListener('toggle', (e) => {
  const box = e.target;
  if (!box.matches?.('[data-collect][open]')) return;
  if (box.dataset.gallery) import(new URL(box.dataset.gallery, document.baseURI).href).catch((err) => console.error(err));
  enqueue(async () => {
    for (const img of box.querySelectorAll('img[data-face]:not([src])')) {
      const url = await snap(img, 'head', 288, 288);
      if (url) img.src = url;
    }
  });
}, true);

document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-view]');
  if (!button?.closest('[data-collect]')) return;
  const img = button.querySelector('img');
  const big = document.querySelector('[data-collect-big]');
  big.src = img.src;
  big.alt = button.dataset.view;
  document.querySelector('#collect-view .modal__title').textContent = button.dataset.view;
  window.openSheet('collect-view');
  if (img.dataset.face) enqueue(async () => { const url = await snap(img, 'portrait', 600, 700); if (url && big.alt === button.dataset.view) big.src = url; });
});
