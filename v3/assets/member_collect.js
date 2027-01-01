// メンバーページの「コレクション」欄。開いたときに初めて 3D を読んで、絵の無い楽器とアバターを描く
let tools = null;
async function draw(box) {
  const waiting = [...box.querySelectorAll('img[data-face]:not([src]), img[data-inst]:not([src])')];
  if (!waiting.length) return;
  tools ||= import('./face_world.js').then((world) => {
    const stage = world.createStage();
    return stage && { world, stage, preview: world.createPreview('head', 2) };
  });
  const got = await tools;
  if (!got) return; // 3D が使えない端末では代わりの文字（alt）のまま
  const { world, stage, preview } = got;
  for (const img of waiting) {
    if (img.dataset.face) {
      await preview.setPerson(JSON.parse(img.dataset.face));
      img.src = stage.snapshot(preview, 288, 288);
    } else {
      const { kind, parts } = JSON.parse(img.dataset.inst);
      const view = world.createThing(kind === 'kb' ? 'key' : kind, window.FaceParts.normalize(parts));
      img.src = stage.snapshot(view, 360, 480);
      view.dispose();
    }
  }
}
// 絞り込みで欄ごと入れ替わるので document で受ける。toggle は伝わらないので capture
let queue = Promise.resolve();
document.addEventListener('toggle', (e) => {
  if (e.target.matches?.('[data-collect][open]')) queue = queue.then(() => draw(e.target)).catch((err) => console.error(err));
}, true);
