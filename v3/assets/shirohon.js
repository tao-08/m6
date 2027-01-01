/* 白本（shirohon.php）: 選んだ PDF をページに分け、画像と1ページだけの PDF を順に送る。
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
    const file = input.files[0];
    if (!file) return;
    if (Number(box.dataset.count) && !confirm('同じページは置き換わり、直した内容は消えます。取り込みますか？')) { input.value = ''; return; }
    input.disabled = true;
    const leave = (e) => e.preventDefault();
    addEventListener('beforeunload', leave);
    try {
      const pdfjs = await import(url(box.dataset.pdfjs));
      pdfjs.GlobalWorkerOptions.workerSrc = url(box.dataset.worker);
      await loadScript(box.dataset.pdflib);
      const bytes = await file.arrayBuffer();
      const doc = await pdfjs.getDocument({
        data: bytes.slice(0), cMapUrl: url('assets/vendor/pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: url('assets/vendor/pdfjs/standard_fonts/'),
      }).promise;
      const src = await window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true }).catch(() => null);
      let failed = 0;
      for (let n = 1; n <= doc.numPages; n++) {
        status.textContent = `${n} / ${doc.numPages}`;
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 2000 / Math.max(base.width, base.height) });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const form = new FormData();
        form.append('action', 'page');
        form.append('page', n);
        form.append('jpg', await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85)), 'page.jpg');
        if (src) {
          const one = await window.PDFLib.PDFDocument.create();
          one.addPage((await one.copyPages(src, [n - 1]))[0]);
          form.append('pdf', new Blob([await one.save()], { type: 'application/pdf' }), 'page.pdf');
        }
        const res = await fetch(`shirohon?id=${box.dataset.id}`, { method: 'POST', body: form, headers: { 'X-CSRF-Token': box.dataset.csrf } });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) failed++;
      }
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
