// CPU 戦の結果を記録して、結果画面に置く「CPUの強さ」のスライダーを作る（api_cpu_match.php）。
// 呼ぶのは試合が終わった瞬間に1回だけ
window.cpuMatch = (game, level, result, detail) => {
  const TEXT = ['よわすぎ', 'よわい', 'ちょうどいい', 'つよい', 'つよすぎ'];
  const post = async (body) => {
    const res = await fetch('api_cpu_match.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content ?? '' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  };
  const record = () => post({ game, level: String(level), result, detail }).then((r) => r.id);
  let id = record().catch(() => null);

  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const box = make('div', { className: 'cpu-fb' });
  const value = make('b', { textContent: TEXT[2] });
  const range = make('input', { type: 'range', min: '1', max: '5', step: '1', value: '3' });
  range.setAttribute('aria-label', 'CPUの強さアンケート');
  range.setAttribute('aria-valuetext', TEXT[2]);
  const send = make('button', { type: 'button', textContent: '送る' });
  range.addEventListener('input', () => {
    value.textContent = TEXT[range.value - 1];
    range.setAttribute('aria-valuetext', value.textContent);
    send.disabled = false;
    send.textContent = '送る';
  });
  // 矢印キーでスライダーを動かしても、ゲームの操作にはしない
  box.addEventListener('keydown', (e) => e.stopPropagation());
  send.addEventListener('click', async () => {
    send.disabled = true;
    try {
      let match = await id;
      if (match === null) match = await (id = record()); // 記録できていなければ送り直す
      await post({ id: match, rating: Number(range.value) });
      send.textContent = '送信済み';
    } catch {
      id = Promise.resolve(await id).catch(() => null);
      send.disabled = false;
    }
  });
  const ends = make('span', { className: 'cpu-fb__ends' });
  ends.append(make('span', { textContent: TEXT[0] }), make('span', { textContent: TEXT[4] }));
  const head = make('span', { className: 'cpu-fb__head', textContent: 'CPUの強さアンケート' });
  head.append(value);
  box.append(head, range, ends, send);
  return box;
};
