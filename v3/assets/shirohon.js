/* 白本（shirohon.php）: 選んだ PDF か画像をページに分け、画像と1ページだけの PDF を順に送る。
   分けるのはブラウザなので、冊子全体の大きさはサーバーの上限に関係しない */
(() => {
  const box = document.querySelector('[data-shirohon]');
  const input = document.querySelector('[data-shirohon-file]');
  const status = document.querySelector('[data-shirohon-status]');
  if (!box || !input) return;
  const url = (p) => new URL(p, location.href).href;
  const loadScript = (src) => new Promise((ok, ng) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = ng;
    document.head.append(s);
  });

  input.addEventListener('change', async () => {
    // PDF は1つ。画像は1枚が1ページで、ファイル名の順（2.jpg は 10.jpg より前）
    const files = [...input.files].sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
    if (!files.length) return;
    if (Number(box.dataset.count) && !confirm('同じページは置き換わり、直した内容は消えます。取り込みますか？')) { input.value = ''; return; }
    input.disabled = true;
    const leave = (e) => e.preventDefault();
    addEventListener('beforeunload', leave);
    const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const toJpg = (canvas) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
    try {
      await loadScript(box.dataset.pdflib);
      const { PDFDocument } = window.PDFLib;
      let count = files.length;
      let render; // ページ番号 → { jpg, pdf }
      if (/\.pdf$/i.test(files[0].name)) {
        const pdfjs = await import(url(box.dataset.pdfjs));
        pdfjs.GlobalWorkerOptions.workerSrc = url(box.dataset.worker);
        const bytes = await files[0].arrayBuffer();
        const doc = await pdfjs.getDocument({
          data: bytes.slice(0), cMapUrl: url('assets/vendor/pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: url('assets/vendor/pdfjs/standard_fonts/'),
        }).promise;
        const src = await PDFDocument.load(bytes, { ignoreEncryption: true }).catch(() => null);
        count = doc.numPages;
        render = async (n) => {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: 2000 / Math.max(base.width, base.height) });
          const canvas = newCanvas(viewport.width, viewport.height);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          let pdf = null;
          if (src) {
            const one = await PDFDocument.create();
            one.addPage((await one.copyPages(src, [n - 1]))[0]);
            pdf = await one.save();
          }
          return { jpg: await toJpg(canvas), pdf };
        };
      } else {
        render = async (n) => {
          const img = await createImageBitmap(files[n - 1]);
          const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
          const canvas = newCanvas(Math.round(img.width * scale), Math.round(img.height * scale));
          const g = canvas.getContext('2d');
          g.fillStyle = '#fff'; // 透明な PNG が黒くならないように
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          const jpg = await toJpg(canvas);
          const one = await PDFDocument.create();
          const size = [canvas.width / 2, canvas.height / 2];
          one.addPage(size).drawImage(await one.embedJpg(await jpg.arrayBuffer()), { width: size[0], height: size[1] });
          return { jpg, pdf: await one.save() };
        };
      }
      let failed = 0;
      for (let n = 1; n <= count; n++) {
        status.textContent = `${n} / ${count}`;
        const { jpg, pdf } = await render(n);
        const form = new FormData();
        form.append('action', 'page');
        form.append('page', n);
        form.append('jpg', jpg, 'page.jpg');
        if (pdf) form.append('pdf', new Blob([pdf], { type: 'application/pdf' }), 'page.pdf');
        const res = await fetch(`shirohon?id=${box.dataset.id}`, { method: 'POST', body: form, headers: { 'X-CSRF-Token': box.dataset.csrf } });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) failed++;
      }
      const done = new FormData();
      done.append('action', 'complete');
      done.append('count', count);
      const res = await fetch(`shirohon?id=${box.dataset.id}`, { method: 'POST', body: done, headers: { 'X-CSRF-Token': box.dataset.csrf } });
      if (!res.ok) alert('名前を補完できませんでした。内容を確認してください');
      removeEventListener('beforeunload', leave);
      if (failed) alert(`${failed}ページを読み取れませんでした。内容を確認してください`);
      location.href = `shirohon?id=${box.dataset.id}&edit=1`;
    } catch (e) {
      console.error(e);
      status.textContent = '取り込めませんでした';
      removeEventListener('beforeunload', leave);
      input.disabled = false;
    }
  });
})();
