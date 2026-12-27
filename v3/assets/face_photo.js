/*
 * =====================================================================
 *  assets/face_photo.js — アビーコレクションの写真（枠と文字の置き場所）
 * =====================================================================
 *  だれが写っているかの判定と、枠・コメント・名前の置き場所の計算。DOM も three.js も使わない（node tests/face_photo.test.js）。
 *  layout() が置き場所を決め、draw() がそれを canvas に描く。確認の見本と保存する画像は同じ2つを通る。
 * ===================================================================== */
(function (root) {
  'use strict';

  const FRAMES = ['none', 'white', 'black', 'film', 'ticket'];
  const COMMENT_MAX = 60;
  const SHOWN = 1 / 3; // 顔のうち、これ以上が写っていれば名前を入れる

  /** コメントを整える。空白と改行だけなら ''。改行は2つまで、COMMENT_MAX 文字まで */
  function cleanComment(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const joined = lines.length > 3 ? lines.slice(0, 2).concat(lines.slice(2).join(' ')).join('\n') : lines.join('\n');
    const out = Array.from(joined).slice(0, COMMENT_MAX).join('').trim();
    return out;
  }

  const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

  /** 顔の点 [{x, y, ok}]（ok = こちらを向いていて隠れていない）のうち、rect の中で見えている割合 */
  const visibleRatio = (points, rect) => (points.length ? points.filter((p) => p.ok && inside(p, rect)).length / points.length : 0);

  /**
   * 写真に入れる名前。people = [{name, nickname, points}]、mode = 'none' | 'nick' | 'name'。
   * 左から順。missing = ニックネームが無くて載せなかった人の数
   */
  function names(people, rect, mode) {
    if (mode === 'none') return { list: [], missing: 0 };
    const centre = (p) => p.points.reduce((sum, q) => sum + q.x, 0) / p.points.length;
    const seen = people.filter((p) => visibleRatio(p.points, rect) >= SHOWN).sort((a, b) => centre(a) - centre(b));
    const list = seen.map((p) => (mode === 'nick' ? p.nickname : p.name)).filter(Boolean);
    return { list, missing: seen.length - list.length };
  }

  /** インスタントの枠に合わせて端を切る範囲。見えている顔の点が多く残る位置にする */
  function crop(width, height, ratio, people) {
    const w = Math.min(width, Math.round(height * ratio));
    const h = Math.min(height, Math.round(width / ratio));
    const points = people.flatMap((p) => p.points.filter((q) => q.ok));
    let best = null;
    for (let i = 0; i <= 20; i++) {
      // 中央に近い順に調べる（同じ数なら中央）
      const k = 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / 20;
      const rect = { x: Math.round((width - w) * k), y: Math.round((height - h) * k), w, h };
      const count = points.filter((p) => inside(p, rect)).length;
      if (!best || count > best.count) best = { rect, count };
    }
    return best.rect;
  }

  const graphemes = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter('ja').segment(text), (s) => s.segment)
    : Array.from(text));

  /** 幅に収まるように折り返す。英単語は途中で切らず、長すぎる語だけ1文字ずつ。units = すでに分けた語 */
  function wrap(units, max, width) {
    const lines = [];
    let line = '';
    const push = () => { if (line.trim()) lines.push(line.trim()); line = ''; };
    for (const unit of units) {
      if (width(line + unit) <= max) { line += unit; continue; }
      push();
      if (width(unit.trim()) <= max) { line = unit; continue; }
      for (const g of graphemes(unit)) {
        if (width(line + g) > max) push();
        line += g;
      }
    }
    push();
    return lines;
  }
  const words = (text) => text.match(/[A-Za-z0-9'’]+ *|./gu) || [];
  /** 行の頭に来ないようにする字 */
  const NO_HEAD = /^[、。，．！？!?）」』】ぁぃぅぇぉっゃゅょァィゥェォッャュョー]/;
  function commentLines(comment, size, max, measure) {
    return comment.split('\n').flatMap((part) => {
      const lines = wrap(words(part), max, (t) => measure(t, size));
      for (let i = 1; i < lines.length; i++) {
        const prev = graphemes(lines[i - 1]);
        if (NO_HEAD.test(lines[i]) && prev.length > 2) {
          lines[i] = prev.pop() + lines[i];
          lines[i - 1] = prev.join('');
        }
      }
      return lines;
    });
  }

  /** 文字のかたまり。コメントが上で大きく、名前が下で小さい。無いものの分は空けない */
  function block(comment, list, big, small, max, measure) {
    const rows = [];
    let y = 0;
    for (const line of comment ? commentLines(comment, big, max, measure) : []) {
      rows.push({ text: line, size: big, y: y + big * 0.7 });
      y += big * 1.4;
    }
    if (comment && list.length) y += small * 0.5;
    for (const line of wrap(list.map((n, i) => (i ? '　' : '') + n), max, (t) => measure(t, small))) {
      rows.push({ text: line, size: small, y: y + small * 0.7 });
      y += small * 1.4;
    }
    return { rows, height: y };
  }

  /** max の高さに入るまで小さくする。いちばん小さくても入らなければそのまま返す（余白のほうを伸ばす） */
  function fit(comment, list, unit, width, room, measure) {
    let out;
    for (let k = 1; k >= 0.6; k -= 0.05) {
      out = block(comment, list, unit * 0.052 * k, unit * 0.038 * k, width, measure);
      if (out.height <= room) break;
    }
    return out;
  }

  /**
   * 置き場所。photoW・photoH = 撮った写真の大きさ、measure(text, size) = 文字の幅。
   * 返り値: {width, height, frame, photo: {sx, sy, sw, sh, x, y}, texts: [{text, x, y, size, color}], area: {y, h}}
   */
  function layout({ frame, photoW, photoH, people = [], mode = 'none', comment = '', measure }) {
    const instant = frame === 'white' || frame === 'black';
    const rect = instant ? crop(photoW, photoH, photoW < photoH ? 46 / 62 : 62 / 46, people) : { x: 0, y: 0, w: photoW, h: photoH };
    const { list, missing } = names(people, rect, mode);
    const text = cleanComment(comment);
    const has = text !== '' || list.length > 0;
    const unit = Math.min(rect.w, rect.h) * (rect.w > rect.h ? 1.25 : 1);
    const pad = Math.round(unit * (instant ? 0.055 : frame === 'ticket' ? 0.04 : 0));
    const holes = frame === 'film' ? Math.round(unit * 0.085) : 0;
    const width = rect.w + pad * 2;
    const top = pad + holes;
    const after = top + rect.h + holes; // 写真と帯の下
    const gap = Math.round(unit * 0.03);
    const room = instant ? unit * 0.2 : unit * 0.3;
    const written = has ? fit(text, list, unit, width - gap * 2 - pad * 2, room, measure) : { rows: [], height: 0 };
    let area = has ? Math.ceil(written.height + gap * 2) : 0;
    if (instant) area = Math.max(Math.round(unit * 0.24), area);
    else if (frame === 'ticket') area += pad; // 切り取り線の下
    const height = after + area;
    const color = frame === 'black' || frame === 'film' ? '#f6f3ea' : '#2b2730';
    const start = after + Math.round((area - (frame === 'ticket' ? pad : 0) - written.height) / 2);
    return {
      width, height, frame, missing, list,
      photo: { sx: rect.x, sy: rect.y, sw: rect.w, sh: rect.h, x: pad, y: top },
      area: { y: after, h: area },
      texts: written.rows.map((r) => ({ text: r.text, size: r.size, color, x: width / 2, y: start + r.y })),
    };
  }

  const BACK = { none: '#ffffff', white: '#fdfcf8', black: '#1c1a20', film: '#151318', ticket: '#f6edd8' };

  /** layout の結果を描く。image = 撮った写真、font(size) = ctx.font、opaque = 角や欠けの外を白で塗る（JPEG） */
  function draw(ctx, plan, image, font) {
    const { width, height, frame, photo, area } = plan;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.fillStyle = BACK[frame];
    const radius = frame === 'white' || frame === 'black' || frame === 'ticket' ? width * 0.025 : 0;
    ctx.beginPath();
    if (radius && ctx.roundRect) ctx.roundRect(0, 0, width, height, radius);
    else ctx.rect(0, 0, width, height);
    ctx.fill();
    ctx.drawImage(image, photo.sx, photo.sy, photo.sw, photo.sh, photo.x, photo.y, photo.sw, photo.sh);
    if (frame === 'film') {
      const bar = photo.y;
      ctx.fillStyle = '#f6f3ea';
      const step = bar * 0.95;
      for (let x = step * 0.3; x < width - bar * 0.4; x += step) {
        for (const y of [bar * 0.28, photo.y + photo.sh + bar * 0.28]) ctx.fillRect(x, y, bar * 0.4, bar * 0.44);
      }
    }
    if (frame === 'ticket') { // 切り取り線と、その両端の欠け
      const y = photo.y + photo.sh + photo.x / 2;
      ctx.strokeStyle = '#b9a57c';
      ctx.lineWidth = Math.max(2, width * 0.004);
      ctx.setLineDash([width * 0.016, width * 0.012]);
      ctx.beginPath();
      ctx.moveTo(photo.x, y);
      ctx.lineTo(width - photo.x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'destination-out';
      for (const x of [0, width]) {
        ctx.beginPath();
        ctx.arc(x, y, Math.max(8, photo.x * 0.75), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of plan.texts) {
      ctx.fillStyle = t.color;
      ctx.font = font(t.size);
      ctx.fillText(t.text, t.x, t.y + (frame === 'ticket' ? photo.x / 2 : 0), area.h ? width - 8 : undefined);
    }
    ctx.restore();
  }

  const FacePhoto = { FRAMES, COMMENT_MAX, SHOWN, cleanComment, visibleRatio, names, crop, wrap, layout, draw };

  if (typeof module !== 'undefined' && module.exports) module.exports = FacePhoto;
  else root.FacePhoto = FacePhoto;
})(this);
