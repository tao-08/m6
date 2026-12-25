// ステージの見た目。当たり判定は stages.js の箱がそのまま正で、ここは形を合わせて飾るだけ。
import * as THREE from './vendor/three.module.js';
import { isWall, topAt } from './stages.js';

const HX = 16, HZ = 24;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
// 毎回同じ絵になる乱数
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

const THEMES = {
  fes: {
    floor: '#c9c1b8', top: '#e6e0d8', pattern: 'plank', background: '#d9a9c9', fog: ['#dcb4cc', 55, 150],
    hemi: ['#fff1f4', '#a8929c', 2.0], sun: ['#ffe2c4', 1.5], sunDir: [-6, 11, 5], ground: '#8f9c86',
  },
  house: {
    floor: '#aeabb8', top: '#cbc8d6', pattern: 'concrete', background: '#140e22', fog: ['#1c1230', 45, 120],
    hemi: ['#efe6ff', '#766a8c', 2.1], sun: ['#ffeefa', 1.1], sunDir: [4, 12, -5], ground: '#3a3048',
  },
  studio: {
    floor: '#c8ccc3', top: '#e5e8df', pattern: 'carpet', background: '#f1e8da', fog: null,
    hemi: ['#ffffff', '#c0ab94', 2.1], sun: ['#fff6e6', 1.3], sunDir: [8, 10, 3], ground: '#b89b7c',
  },
  campus: {
    floor: '#d9d2c3', top: '#ece8dd', pattern: 'concrete', background: '#dfe9ec', fog: ['#e2e9ea', 62, 170],
    hemi: ['#f8faff', '#b3a690', 1.9], sun: ['#fff1d8', 1.4], sunDir: [4, 10, -6], ground: '#c2bcae',
  },
};

// ---------- 絵の貼り込み先(1枚にまとめて描画回数を抑える) ----------
function createAtlas(width = 2048, height = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d');
  const regions = {};
  let x = 0, y = 0, row = 0;
  function add(name, w, h, draw) {
    if (x + w > canvas.width) { x = 0; y += row + 8; row = 0; }
    if (y + h > canvas.height) throw new Error('atlas が足りない: ' + name);
    g.save();
    g.translate(x, y);
    g.beginPath(); g.rect(0, 0, w, h); g.clip();
    draw(g, w, h);
    g.restore();
    regions[name] = [(x + 1) / width, 1 - (y + h - 1) / height, (x + w - 1) / width, 1 - (y + 1) / height];
    x += w + 8; row = Math.max(row, h);
  }
  add('white', 16, 16, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 16, 16); });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { add, regions, texture };
}

const fill = (c, color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
const disc = (c, color, x, y, r) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, PI * 2); c.fill(); };
const ring = (c, color, x, y, r, w) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, PI * 2); c.stroke(); };
function text(c, str, x, y, font, color, maxWidth) {
  c.font = font; c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(str, x, y, maxWidth);
}
// 布の織り目
function weave(c, w, h, base, a, b) {
  fill(c, base, 0, 0, w, h);
  for (let y = 0; y < h; y += 4) for (let x = (y / 4 % 2) * 4; x < w; x += 8) { fill(c, a, x, y, 4, 2); fill(c, b, x, y + 2, 4, 2); }
}
// 布越しに透けるスピーカー
function ghost(c, x, y, r, alpha) {
  disc(c, `rgba(0,0,0,${alpha})`, x, y, r);
  ring(c, `rgba(255,255,255,${alpha * 0.45})`, x, y, r * 0.94, 4);
  disc(c, `rgba(255,255,255,${alpha * 0.14})`, x, y, r * 0.34);
}
function hexMesh(c, w, h, r) {
  c.strokeStyle = '#8b8fa3'; c.lineWidth = 2.2;
  const dx = r * Math.sqrt(3);
  for (let row = 0, y = 0; y < h + r; row++, y += r * 1.5) {
    for (let x = (row % 2) * dx / 2; x < w + dx; x += dx) {
      c.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = PI / 6 + i * PI / 3;
        c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      c.stroke();
    }
  }
}
function cone(c, x, y, r) {
  disc(c, '#11121a', x, y, r);
  ring(c, '#6d7186', x, y, r - 4, 7);
  disc(c, '#353848', x, y, r * 0.72);
  disc(c, '#252734', x, y, r * 0.5);
  disc(c, '#565a70', x, y, r * 0.24);
  disc(c, '#9a9fb6', x - r * 0.07, y - r * 0.07, r * 0.07);
}

function drawGear(atlas, fes) {
  const add = atlas.add;
  add('grill4', 384, 208, (c, w, h) => {
    weave(c, w, h, '#24222b', '#37343f', '#17161d');
    for (const x of [0.28, 0.72]) for (const y of [0.27, 0.73]) ghost(c, w * x, h * y, h * 0.23, 0.6);
  });
  add('grillCombo', 384, 144, (c, w, h) => {
    weave(c, w, h, '#a9adbb', '#c9ccd8', '#8d91a2');
    for (const x of [0.27, 0.73]) ghost(c, w * x, h / 2, h * 0.43, 0.42);
  });
  add('grillBass', 224, 320, (c, w, h) => {
    weave(c, w, h, '#2b2e38', '#404453', '#1d1f27');
    for (const x of [0.28, 0.72]) for (let k = 0; k < 4; k++) ghost(c, w * x, h * (0.14 + k * 0.24), w * 0.19, 0.7);
  });
  add('hexLow', 256, 200, (c, w, h) => {
    fill(c, '#1c1d27', 0, 0, w, h);
    cone(c, w / 2, h / 2, h * 0.45);
    for (const x of [0.09, 0.91]) for (const y of [0.16, 0.84]) disc(c, '#07070c', w * x, h * y, 11);
    hexMesh(c, w, h, 11);
  });
  add('hexHorn', 256, 160, (c, w, h) => {
    fill(c, '#1c1d27', 0, 0, w, h);
    c.fillStyle = '#4d5166';
    c.beginPath(); c.moveTo(24, 14); c.lineTo(w - 24, 14); c.lineTo(w * 0.62, 54); c.lineTo(w * 0.38, 54); c.fill();
    c.fillStyle = '#2b2d3b';
    c.beginPath(); c.moveTo(56, 24); c.lineTo(w - 56, 24); c.lineTo(w * 0.57, 54); c.lineTo(w * 0.43, 54); c.fill();
    fill(c, '#08080d', w * 0.43, 46, w * 0.14, 12);
    cone(c, w * 0.29, 108, 42); cone(c, w * 0.71, 108, 42);
    hexMesh(c, w, h, 9);
  });
  add('grillSub', 384, 176, (c, w, h) => {
    fill(c, '#20212c', 0, 0, w, h);
    cone(c, w * 0.27, h / 2, h * 0.45); cone(c, w * 0.73, h / 2, h * 0.45);
    hexMesh(c, w, h, 10);
  });
  add('goldPanel', 512, 72, (c, w, h) => {
    fill(c, '#d9bd6e', 0, 0, w, h); fill(c, '#f2dfa0', 0, 4, w, 10); fill(c, '#a98c45', 0, h - 8, w, 8);
    ['PRESENCE', 'BASS', 'MIDDLE', 'TREBLE', 'MASTER', 'GAIN'].forEach((s, i) => text(c, s, 52 + i * 64, 58, 'bold 12px sans-serif', '#3a2c14'));
    text(c, 'RAIJIN 100', w - 62, 24, 'italic bold 15px serif', '#3a2c14');
  });
  add('comboPanel', 512, 56, (c, w, h) => {
    fill(c, '#15161d', 0, 0, w, h); fill(c, '#4a4d5e', 0, 0, w, 3);
    for (let i = 0; i < 9; i++) text(c, ['VOL', 'TREBLE', 'MID', 'BASS', 'DIST', 'REVERB', 'SPEED', 'DEPTH', 'INPUT'][i], 34 + i * 40, 47, '10px sans-serif', '#8fe3f0');
  });
  add('silverPanel', 448, 72, (c, w, h) => {
    fill(c, '#c3c7d4', 0, 0, w, h); fill(c, '#e6e9f2', 0, 3, w, 12); fill(c, '#8e93a5', 0, h - 6, w, 6);
    ['GAIN', 'BASS', 'LO MID', 'HI MID', 'TREBLE', 'MASTER'].forEach((s, i) => text(c, s, 70 + i * 62, 57, 'bold 12px sans-serif', '#232838'));
  });
  add('logoRaijin', 256, 96, (c, w, h) => {
    c.lineJoin = 'round';
    c.font = 'italic bold 66px "Segoe Script", "Brush Script MT", cursive'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = '#1a1622'; c.lineWidth = 9; c.strokeText('Raijin', w / 2, h / 2 - 6, w - 20);
    c.fillStyle = '#fff'; c.fillText('Raijin', w / 2, h / 2 - 6, w - 20);
    fill(c, '#fff', 40, h - 16, 170, 5);
  });
  add('logoShizuku', 320, 48, (c, w, h) => text(c, 'SHIZUKU 120', w / 2, h / 2, '600 34px "Segoe UI", sans-serif', '#6fe0ee', w - 8));
  add('logoAbbey', 256, 56, (c, w, h) => text(c, 'ABBEY', w / 2, h / 2, '900 44px "Arial Black", sans-serif', '#f4f6ff', w - 8));
  add('cloth', 128, 48, (c, w, h) => weave(c, w, h, '#24222b', '#37343f', '#17161d'));
  add('logoOdoro', 192, 48, (c, w, h) => {
    fill(c, '#d9dce8', 0, 0, w, h);
    text(c, 'ODORO', w / 2, h / 2 + 2, '900 32px "Arial Black", sans-serif', '#1c1d27', w - 16);
  });
  for (const [name, str] of [['fragile', 'FRAGILE'], ['stageLeft', 'STAGE LEFT']]) {
    add(name, 320, 72, (c, w, h) => {
      text(c, str, w / 2, h / 2 + 3, '900 46px "Arial Black", sans-serif', '#f1f0ea', w - 16);
      // ステンシルの切れ目
      c.globalCompositeOperation = 'destination-out';
      for (let x = 28; x < w; x += 31) fill(c, '#000', x, 0, 3, h);
    });
  }
  add('jacks', 160, 128, (c, w, h) => {
    fill(c, '#a7abba', 0, 0, w, h); fill(c, '#7d8294', 6, 6, w - 12, h - 12);
    for (let i = 0; i < 3; i++) { disc(c, '#d5d8e2', 34 + i * 46, 44, 16); disc(c, '#15161d', 34 + i * 46, 44, 7); }
    text(c, 'SPEAKER  OUTPUT', w / 2, 82, 'bold 13px sans-serif', '#17181f');
    for (let i = 0; i < 2; i++) { fill(c, '#15161d', 24 + i * 66, 96, 46, 18); }
  });
  add('vent', 256, 64, (c, w, h) => {
    fill(c, '#3b3a46', 0, 0, w, h);
    for (let x = 14; x < w - 14; x += 18) fill(c, '#0c0b12', x, 10, 9, h - 20);
  });
  // バスドラムの正面。文字と、音を抜く穴
  add('kick', 192, 192, (c) => {
    for (const [str, y, size] of fes ? [['ROCK IN', 62, 33], ['MEIJI FES.', 97, 30]] : [['ABBEY', 80, 40]]) text(c, str, 96, y, `900 ${size}px "Arial Black", sans-serif`, '#3b2a45', 164);
    disc(c, '#3b3147', 132, 143, 25); disc(c, '#0d0a12', 132, 143, 20);
  });
  add('planks', 256, 192, (c, w, h) => {
    const r = seeded(7);
    for (let i = 0; i < 6; i++) {
      fill(c, ['#b08a70', '#a17c66', '#bd977b'][i % 3], 0, i * 32, w, 32);
      fill(c, '#6a4c46', 0, i * 32, w, 3);
      fill(c, '#6a4c46', r() * w, i * 32, 3, 32);
      for (let k = 0; k < 5; k++) fill(c, 'rgba(90,60,55,.35)', r() * w, i * 32 + 6 + r() * 20, 30 + r() * 50, 2);
    }
  });
  add('curtain', 256, 192, (c, w, h) => {
    for (let x = 0; x < w; x += 32) {
      const grad = c.createLinearGradient(x, 0, x + 32, 0);
      grad.addColorStop(0, '#191423'); grad.addColorStop(0.45, '#4a3d60'); grad.addColorStop(1, '#191423');
      fill(c, grad, x, 0, 32, h);
    }
  });
}

const THEME_ART = {
  fes(add) {
    add('wall', 256, 160, (c, w, h) => {
      fill(c, '#e9e1ec', 0, 0, w, h);
      for (let x = 0; x < w; x += 64) fill(c, '#c9b6da', x, 0, 32, h);
      fill(c, '#6d5b86', 0, 0, w, 12); fill(c, '#6d5b86', 0, h - 16, w, 16);
      for (let x = 16; x < w; x += 32) disc(c, '#4a3d60', x, 20, 4);
      text(c, '♪', 48, 82, 'bold 52px serif', '#8a74a8'); text(c, '★', 176, 82, 'bold 40px serif', '#7fae9c');
      fill(c, '#55506a', 0, 0, 7, h);
    });
    add('hazard', 128, 48, (c, w, h) => {
      fill(c, '#ffd400', 0, 0, w, h);
      c.fillStyle = '#17131f';
      for (const x of [-64, 0, 64]) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 32, h); c.lineTo(x + 32 + h, 0); c.lineTo(x + h, 0); c.fill(); }
    });
    add('danger', 184, 160, (c, w, h) => {
      const tri = (color, m) => { c.fillStyle = c.strokeStyle = color; c.lineWidth = 16; c.lineJoin = 'round'; c.beginPath(); c.moveTo(w / 2, 12 + m * 2); c.lineTo(w - 12 - m * 1.75, h - 12 - m); c.lineTo(12 + m * 1.75, h - 12 - m); c.closePath(); c.fill(); c.stroke(); };
      tri('#17131f', 0); tri('#ffd400', 9);
      c.fillStyle = '#17131f'; c.beginPath();
      [[100, 42], [66, 98], [90, 98], [78, 140], [120, 82], [95, 82], [110, 42]].forEach(([x, y]) => c.lineTo(x, y));
      c.fill();
    });
    add('banner', 192, 384, (c, w, h) => {
      fill(c, '#5a3f7a', 0, 0, w, h); fill(c, '#f3e7ee', 12, 12, w - 24, h - 24); fill(c, '#5a3f7a', 20, 20, w - 40, h - 40);
      text(c, '♫', w / 2, 90, 'bold 100px serif', '#f3e7ee');
      [['ROCK', 180, 50, '#f6d9a0'], ['IN', 225, 32, '#f3e7ee'], ['MEIJI', 270, 46, '#f6d9a0'], ['FES.', 322, 46, '#f3e7ee']].forEach(([str, y, size, color]) => text(c, str, w / 2, y, `900 ${size}px "Arial Black", sans-serif`, color, w - 52));
    });
    add('cloud', 384, 224, (c) => {
      const blobs = [[70, 165, 48], [125, 130, 62], [190, 90, 76], [255, 125, 66], [315, 165, 50], [190, 165, 60], [120, 175, 45], [260, 175, 45]];
      for (const [x, y, r] of blobs) disc(c, '#e8b9cf', x, y + 8, r);
      for (const [x, y, r] of blobs) disc(c, '#fbe3da', x - 4, y - 4, r - 7);
      for (const [x, y, r] of blobs.slice(0, 5)) disc(c, '#fff6e6', x - 14, y - 18, r * 0.5);
      c.clearRect(0, 196, 384, 28);
    });
  },
  house(add) {
    add('wall', 256, 256, (c, w, h) => {
      const r = seeded(11);
      fill(c, '#17111f', 0, 0, w, h);
      for (let row = 0; row < 8; row++) {
        for (let i = -1; i < 4; i++) {
          const x = i * 64 + (row % 2) * 32 + 2, col = ['#6a4884', '#5a3e74', '#78508e', '#513868'][Math.floor(r() * 4)];
          fill(c, col, x, row * 32 + 2, 60, 28);
          fill(c, 'rgba(255,220,255,.10)', x, row * 32 + 2, 60, 4);
          // 左右の端をつなげる
          if (i === -1) fill(c, col, x + 256, row * 32 + 2, 60, 28);
        }
      }
    });
    const posters = [
      ['夜更かし', 'ペンギン', '#f0d8ea', '#4a2c66'], ['MOCHI', 'ROCKETS', '#d8f08a', '#2a2438'],
      ['硝子の', '金魚', '#2a2438', '#ff8ad0'], ['SLEEPY', 'OWLS', '#efe9d6', '#2f6a5c'],
      ['AvardiA', '', '#1d1636', '#f2cf7a'], ['Day Jack', '', '#ffb347', '#1f2a5a'],
    ];
    posters.forEach(([a, b, bg, fg], i) => add('poster' + i, 176, 240, (c, w, h) => {
      fill(c, bg, 0, 0, w, h);
      ring(c, fg, w / 2, 88, 52, 8);
      text(c, ['♪', '★', '◆', '♫', 'A', 'J'][i], w / 2, 90, 'bold 64px serif', fg);
      if (b) {
        text(c, a, w / 2, 166, '900 34px sans-serif', fg, w - 16);
        text(c, b, w / 2, 201, '900 34px sans-serif', fg, w - 16);
      } else text(c, a, w / 2, 184, i === 4 ? 'italic bold 44px serif' : '900 40px sans-serif', fg, w - 16);
      text(c, '12.24 LIVE', w / 2, 228, 'bold 15px sans-serif', fg);
    }));
    for (const [name, word, pink, lime] of [['neon', 'LIVE', '#ff4fc0', '#c8ff5a'], ['neonBar', 'BAR', '#ffb13d', '#4fe0ff']]) add(name, 384, 160, (c, w, h) => {
      fill(c, '#1c1228', 0, 0, w, h);
      c.font = '900 108px "Arial Rounded MT Bold", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.shadowColor = pink; c.shadowBlur = 28;
      for (const [color, width] of [[pink, 14], ['#fff3e6', 5]]) { c.strokeStyle = color; c.lineWidth = width; c.strokeText(word, w / 2, h / 2 + 6); }
      c.shadowColor = lime; c.strokeStyle = lime; c.lineWidth = 6; c.strokeRect(14, 14, w - 28, h - 28);
    });
    const menus = [
      ['menuAlcohol', 'COCKTAIL', ['ジントニック', 'モスコミュール', 'カシスオレンジ', 'ハイボール'], 'SOUR', ['レモンサワー', 'グレープフルーツサワー', '巨峰サワー']],
      ['menuSoft', 'BEER', ['生ビール', '瓶ビール'], 'SOFT DRINK', ['ジンジャーエール', 'コーラ', 'レモンスカッシュ', 'メロンソーダ', 'ウーロン茶']],
    ];
    for (const [name, head1, list1, head2, list2] of menus) add(name, 220, 300, (c, w, h) => {
      fill(c, '#7a5236', 0, 0, w, h); fill(c, '#25302c', 9, 9, w - 18, h - 18);
      let y = 32;
      for (const [head, list] of [[head1, list1], [head2, list2]]) {
        text(c, head, w / 2, y, '900 28px sans-serif', '#ffe9a8', w - 36);
        list.forEach((t) => text(c, t, w / 2, y += 28, 'bold 21px sans-serif', '#f3f1e4', w - 36));
        y += 36;
      }
    });
  },
  studio(add) {
    add('wall', 256, 256, (c, w, h) => {
      const r = seeded(5);
      for (let i = 0; i < 8; i++) {
        fill(c, ['#e3c49c', '#d9b78e', '#e9cda8', '#d4b086'][i % 4], i * 32, 0, 32, h);
        fill(c, '#ae8a68', i * 32, 0, 2, h);
        for (let k = 0; k < 3; k++) fill(c, 'rgba(150,110,80,.3)', i * 32 + 5 + r() * 22, r() * h, 2, 30 + r() * 60);
      }
    });
    add('foam', 128, 128, (c, w, h) => {
      fill(c, '#5d6b72', 0, 0, w, h);
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        const vertical = (x + y) % 2;
        for (let k = 0; k < 4; k++) {
          const o = k * 16;
          fill(c, '#85979d', x * 64 + (vertical ? o : 0), y * 64 + (vertical ? 0 : o), vertical ? 8 : 64, vertical ? 64 : 8);
          fill(c, '#47545b', x * 64 + (vertical ? o + 8 : 0), y * 64 + (vertical ? 0 : o + 8), vertical ? 4 : 64, vertical ? 64 : 4);
        }
      }
    });
    add('window', 256, 256, (c, w, h) => {
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#bfe9f2'); grad.addColorStop(1, '#f4fbf2');
      fill(c, grad, 0, 0, w, h);
      for (const [x, y, r] of [[50, 215, 46], [110, 232, 40], [190, 205, 58], [240, 235, 40]]) disc(c, '#9fcf9a', x, y, r);
      for (const [x, y, r] of [[60, 70, 22], [88, 60, 28], [116, 74, 20]]) disc(c, '#fff', x, y, r);
    });
    add('control', 512, 192, (c, w, h) => {
      fill(c, '#2c3440', 0, 0, w, h);
      for (let i = 0; i < 3; i++) { fill(c, '#161b22', 40 + i * 160, 24, 120, 68); for (let k = 0; k < 9; k++) fill(c, '#7fe0b0', 50 + i * 160 + k * 12, 80 - (k * 23 % 41), 7, k * 23 % 41); }
      fill(c, '#4a5566', 0, 116, w, 76);
      for (let x = 16; x < w - 10; x += 20) { fill(c, '#20262f', x, 128, 6, 54); fill(c, '#e8ecf2', x - 4, 134 + (x * 7 % 34), 14, 9); }
      fill(c, 'rgba(255,255,255,.14)', 30, 0, 60, h); fill(c, 'rgba(255,255,255,.08)', 110, 0, 20, h);
    });
    add('rec', 160, 72, (c, w, h) => {
      fill(c, '#3a1420', 0, 0, w, h);
      disc(c, '#ff3b57', 34, h / 2, 15);
      text(c, 'REC', 102, h / 2 + 2, '900 40px sans-serif', '#ff8a9a');
    });
  },
};

// ---------- 形をためて1つに結合する ----------
function createBuilder(atlas, outlined) {
  const pos = [], nor = [], uv = [], col = [], onor = [];
  const white = atlas.regions.white;
  const whiteUv = [(white[0] + white[2]) / 2, (white[1] + white[3]) / 2];
  const color = new THREE.Color();
  const n = v3(0, 0, 0), a = v3(0, 0, 0);
  const b = {
    matrix: new THREE.Matrix4(),
    add(geometry, tint, region, alphas) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      g.applyMatrix4(b.matrix);
      const p = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv;
      const r = region && atlas.regions[region];
      color.set(tint);
      // 輪郭用は同じ位置の法線を足し合わせ、角が割れないようにする
      const sums = new Map(), keys = [];
      if (outlined) {
        for (let i = 0; i < p.count; i++) {
          const key = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
          keys.push(key);
          if (!sums.has(key)) sums.set(key, []);
          const list = sums.get(key);
          n.fromBufferAttribute(gn, i);
          if (!list.some((m) => m.distanceToSquared(n) < 1e-3)) list.push(n.clone());
        }
      }
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(gn.getX(i), gn.getY(i), gn.getZ(i));
        if (r) uv.push(r[0] + gu.getX(i) * (r[2] - r[0]), r[1] + gu.getY(i) * (r[3] - r[1]));
        else uv.push(...whiteUv);
        col.push(color.r, color.g, color.b);
        if (alphas) col.push(alphas[i]);
        if (outlined) {
          a.set(0, 0, 0);
          for (const m of sums.get(keys[i])) a.add(m);
          a.normalize();
          onor.push(a.x, a.y, a.z);
        }
      }
      if (g !== geometry) g.dispose();
      geometry.dispose();
    },
    geometry(alpha) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, alpha ? 4 : 3));
      if (outlined) g.setAttribute('onormal', new THREE.Float32BufferAttribute(onor, 3));
      return g;
    },
  };
  return b;
}

// 凸な面の集まりから作る。向きは中心から外へ自動で揃える
function hull(faces) {
  const pos = [], center = v3(0, 0, 0);
  let count = 0;
  for (const f of faces) for (const p of f) { center.add(p); count++; }
  center.divideScalar(count);
  const e1 = v3(0, 0, 0), e2 = v3(0, 0, 0), mid = v3(0, 0, 0);
  for (const f of faces) {
    mid.set(0, 0, 0);
    for (const p of f) mid.add(p);
    mid.divideScalar(f.length).sub(center);
    for (let i = 1; i + 1 < f.length; i++) {
      e1.subVectors(f[i], f[0]); e2.subVectors(f[i + 1], f[0]);
      const tri = e1.cross(e2).dot(mid) >= 0 ? [f[0], f[i], f[i + 1]] : [f[0], f[i + 1], f[i]];
      for (const p of tri) pos.push(p.x, p.y, p.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 面取りした箱
function chamfer(x, y, z, w, h, d, r) {
  r = Math.min(r, w / 3, h / 3, d / 3);
  const half = [w / 2, h / 2, d / 2], c = [x, y, z];
  const at = (s, axis) => v3(...[0, 1, 2].map((i) => c[i] + s[i] * (half[i] - (i === axis ? 0 : r))));
  const faces = [], signs = [-1, 1];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, w2 = (axis + 2) % 3;
    for (const s of signs) {
      faces.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const q = []; q[axis] = s; q[u] = i; q[w2] = j; return at(q, axis); }));
    }
    // axis に平行な辺の面取り
    for (const i of signs) for (const j of signs) {
      const q = (k) => { const o = []; o[axis] = k; o[u] = i; o[w2] = j; return o; };
      faces.push([at(q(-1), u), at(q(1), u), at(q(1), w2), at(q(-1), w2)]);
    }
  }
  for (const i of signs) for (const j of signs) for (const k of signs) faces.push([0, 1, 2].map((axis) => at([i, j, k], axis)));
  return hull(faces);
}

// 側面から見た形(z,y)を幅 w に押し出して面取りする
function prism(profile, w, r) {
  const cz = profile.reduce((s, p) => s + p[0], 0) / profile.length, cy = profile.reduce((s, p) => s + p[1], 0) / profile.length;
  const ringAt = (x, inset) => profile.map(([z, y]) => v3(x, y - Math.sign(y - cy) * inset, z - Math.sign(z - cz) * inset));
  const rings = [ringAt(-w / 2, r), ringAt(-w / 2 + r, 0), ringAt(w / 2 - r, 0), ringAt(w / 2, r)];
  const faces = [rings[0], rings[3]];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < profile.length; i++) {
      const j = (i + 1) % profile.length;
      faces.push([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]);
    }
  }
  return hull(faces);
}

// ---------- 道具 ----------
// signAtlas は看板や建物の絵を別に持つ会場だけ
function createKit(atlas, signAtlas) {
  const solid = createBuilder(atlas, true);   // 輪郭線つき
  const deco = createBuilder(atlas, false);   // 輪郭線なし
  const glow = createBuilder(atlas, false);   // 影を受けず光って見える面
  const sign = signAtlas && createBuilder(signAtlas, false);
  const builders = [solid, deco, glow, ...(sign ? [sign] : [])];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();

  // 三角形を節約するため、小物は面取りも輪郭線も付けない
  const box = (x, y, z, w, h, d, color, r = 0.04) => (Math.min(w, h, d) < 0.2
    ? deco.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color)
    : solid.add(chamfer(x, y, z, w, h, d, r), color));
  // 面取りなしの小さな箱
  const bit = (x, y, z, w, h, d, color, to = deco) => to.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
  function quad(p0, p1, p2, p3, color, region, to = deco, uvs = [0, 0, 1, 1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([p0, p1, p2, p0, p2, p3].flatMap((p) => p.toArray()), 3));
    const [u0, v0, u1, v1] = uvs;
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
    g.computeVertexNormals();
    to.add(g, color, region);
  }
  // 中心と向き(yaw)で置く板。yaw=0 は +z を向く
  function panel(x, y, z, w, h, region, yaw = 0, color = '#ffffff', to = deco) {
    const r = v3(Math.cos(yaw) * w / 2, 0, -Math.sin(yaw) * w / 2), u = v3(0, h / 2, 0), c = v3(x, y, z);
    quad(c.clone().sub(r).sub(u), c.clone().add(r).sub(u), c.clone().add(r).add(u), c.clone().sub(r).add(u), color, region, to);
  }
  function bar(p0, p1, t, color, to = deco) {
    const d = p1.clone().sub(p0), len = d.length();
    Q.setFromUnitVectors(v3(0, 1, 0), d.normalize());
    M.compose(p0.clone().add(p1).multiplyScalar(0.5), Q, v3(1, 1, 1));
    to.add(new THREE.BoxGeometry(t, len, t).applyMatrix4(M), color);
  }
  function cyl(x, y, z, r, len, axis, color, seg = 8, to = deco) {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    if (axis === 'x') g.rotateZ(-PI / 2);
    if (axis === 'z') g.rotateX(PI / 2);
    to.add(g.translate(x, y, z), color);
  }
  function shape(geometry, color, x, y, z, rx = 0, ry = 0, rz = 0, to = solid) {
    M.compose(v3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), v3(1, 1, 1));
    to.add(geometry.applyMatrix4(M), color);
  }
  const place = (x, z, yaw, y = 0) => {
    for (const b of builders) b.matrix.compose(v3(x, y, z), Q.setFromAxisAngle(v3(0, 1, 0), yaw), v3(1, 1, 1));
  };
  return { atlas, solid, deco, glow, sign, box, bit, quad, panel, bar, cyl, shape, place };
}

// ---------- 機材。原点は箱の底の中心、正面は +z、幅 W 奥行き D ----------
const units = (W, size = 2) => {
  const n = Math.max(1, Math.round(W / size)), u = W / n;
  return Array.from({ length: n }, (_, i) => [-W / 2 + u * (i + 0.5), u]);
};
const metal = '#c9ccd9', dark = '#211e29', gold = '#d8b866';

// 角の金具
function corners(k, x, w, y0, y1, D, color, s = 0.11) {
  for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * (w / 2 - s / 2 + 0.015), sy ? y1 - s / 2 + 0.012 : y0 + s / 2 - 0.012, sz * (D / 2 - s / 2 + 0.015), s, s, s, color, 0.035);
  }
}
// 正面の板の縁取り
function frame(k, x, y0, y1, w, z, color, t = 0.035) {
  const c = [v3(x - w / 2, y0, z), v3(x + w / 2, y0, z), v3(x + w / 2, y1, z), v3(x - w / 2, y1, z)];
  for (let i = 0; i < 4; i++) k.bar(c[i], c[(i + 1) % 4], t, color);
}
function handle(k, x, side, y, z, len = 0.34) {
  k.bit(x + side * 0.004, y, z, 0.012, 0.2, len + 0.12, '#14121a');
  k.box(x + side * 0.028, y, z, 0.035, 0.06, len, metal, 0.012);
}
function backPlate(k, x, y, w, D) {
  const z = -D / 2 - 0.006;
  k.panel(x, y, z, w * 0.34, w * 0.27, 'jacks', PI);
  k.panel(x, y + w * 0.24, z, w * 0.62, 0.16, 'vent', PI);
}

function stack(k, W, D) {
  const leather = '#2c2835', zf = D / 2;
  for (const [x, u] of units(W)) {
    const w = u - 0.03, gw = w - 0.24;
    // 下段
    k.box(x, 0.575, 0, w, 1.15, D, leather, 0.06);
    k.panel(x, 0.575, zf + 0.006, gw, 0.91, 'grill4');
    frame(k, x, 0.11, 1.04, gw + 0.02, zf + 0.014, gold);
    // 上段は上半分が後ろへ傾く
    const lean = Math.min(0.14, D * 0.14);
    k.solid.add(prism([[-D / 2, 1.165], [zf, 1.165], [zf, 1.72], [zf - lean, 2.3], [-D / 2, 2.3]], w, 0.04).translate(x, 0, 0), leather);
    const zAt = (y) => zf - Math.max(0, y - 1.72) / 0.58 * lean;
    const ys = [1.27, 1.72, 2.21];
    for (let i = 0; i < 2; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]], a = x - gw / 2, b = x + gw / 2;
      k.quad(v3(a, y0, zAt(y0) + 0.008), v3(b, y0, zAt(y0) + 0.008), v3(b, y1, zAt(y1) + 0.008), v3(a, y1, zAt(y1) + 0.008), '#ffffff', 'grill4', k.deco, [0, (y0 - 1.27) / 0.94, 1, (y1 - 1.27) / 0.94]);
      for (const bx of [a, b]) k.bar(v3(bx, y0, zAt(y0) + 0.016), v3(bx, y1, zAt(y1) + 0.016), 0.035, gold);
    }
    for (const y of [ys[0], ys[2]]) k.bar(v3(x - gw / 2, y, zAt(y) + 0.016), v3(x + gw / 2, y, zAt(y) + 0.016), 0.035, gold);
    k.panel(x, 0.82, zf + 0.022, 0.7, 0.262, 'logoRaijin');
    // ヘッド
    const hw = w - 0.08;
    k.box(x, 2.66, 0, hw, 0.68, D, leather, 0.08);
    k.panel(x, 2.5, zf + 0.006, hw - 0.18, 0.23, 'goldPanel');
    k.panel(x, 2.8, zf + 0.006, hw - 0.18, 0.3, 'cloth');
    frame(k, x, 2.65, 2.95, hw - 0.17, zf + 0.012, gold, 0.025);
    k.panel(x, 2.8, zf + 0.022, 0.8, 0.3, 'logoRaijin');
    const pw = hw - 0.18;
    for (let i = 0; i < 6; i++) {
      const kx = x - pw / 2 + pw * (52 + i * 64) / 512;
      k.cyl(kx, 2.515, zf + 0.022, 0.042, 0.035, 'z', dark, 8);
      k.cyl(kx, 2.515, zf + 0.042, 0.022, 0.006, 'z', metal, 8, k.deco);
    }
    for (const i of [0, 1]) k.bit(x + pw * (0.3 + i * 0.07), 2.49, zf + 0.025, 0.045, 0.075, 0.035, metal);
    k.cyl(x + pw * 0.45, 2.49, zf + 0.018, 0.028, 0.025, 'z', '#ff4a5e', 8, k.glow);
    // 金具、取っ手、裏
    corners(k, x, w, 0, 1.15, D, gold);
    corners(k, x, w, 1.165, 2.3, D - 0.01, gold);
    corners(k, x, hw, 2.32, 3, D, gold, 0.09);
    for (const s of [-1, 1]) { handle(k, x + s * w / 2, s, 0.72, 0); handle(k, x + s * w / 2, s, 1.62, -0.06); }
    for (const y of [0.55, 1.62]) backPlate(k, x, y, w * 0.8, D);
    k.panel(x, 2.66, -D / 2 - 0.006, hw * 0.7, 0.24, 'vent', PI);
    frame(k, x, 0.14, 1.02, w - 0.22, -D / 2 - 0.012, '#4a4456');
    frame(k, x, 1.3, 2.18, w - 0.22, -D / 2 - 0.012, '#4a4456');
  }
}

// 高さをベースアンプ(2.6)にそろえたギターアンプ
function half(k, W, D) {
  for (const b of [k.solid, k.deco, k.glow]) b.matrix.scale(v3(1, 2.6 / 3, 1));
  stack(k, W, D);
}

// 演奏者を向く床置きのスピーカー
function monitor(k, W, D) {
  const w = W - 0.03, z0 = -D / 2 + 0.16, z1 = D / 2;
  k.solid.add(prism([[-D / 2, 0], [z1, 0], [z1, 0.12], [z0, 0.45], [-D / 2, 0.45]], w, 0.03), '#353442');
  const at = (x, t) => v3(x, 0.12 + 0.33 * t + 0.008, z1 + (z0 - z1) * t + 0.008);
  k.quad(at(-w * 0.44, 0.08), at(w * 0.44, 0.08), at(w * 0.44, 0.92), at(-w * 0.44, 0.92), '#ffffff', 'grillSub');
  for (const s of [-1, 1]) handle(k, s * w / 2, s, 0.2, -0.08, 0.2);
}

// 3本足のスタンド。hub は足が開き始める高さ。ふつうは下半分、マイクは床の近く
function tripod(k, x, z, h, hub = h * 0.48) {
  const low = hub < 0.3, brace = low ? hub : hub / 3;
  k.cyl(x, (h + brace) / 2, z, 0.02, h - brace, 'y', metal, 6);
  k.cyl(x, hub, z, 0.042, 0.1, 'y', dark, 6);
  for (let i = 0; i < 3; i++) {
    const a = PI / 6 + i * PI * 2 / 3, at = (r, y) => v3(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    k.bar(at(0.03, hub), at(0.36, 0.03), 0.032, metal);
    if (!low) k.bar(at(0.01, brace), at(0.36 * 0.55, hub * 0.48), 0.02, metal); // 足を支える横棒
    k.bar(at(0.33, 0.03), at(0.4, 0.03), 0.055, dark);
  }
}

function micStand(k, x, y, z, yaw) {
  k.place(x, z, yaw, y);
  tripod(k, 0, 0, 1.34, 0.2);
  k.bar(v3(0, 1.32, -0.05), v3(0, 1.46, 0.24), 0.03, metal);
  k.bar(v3(0, 1.44, 0.2), v3(0, 1.5, 0.36), 0.05, dark);
  k.shape(new THREE.SphereGeometry(0.055, 8, 6), '#8d90a0', 0, 1.51, 0.39);
}

function casters(k, x, w, D, y = 0.07) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * (w / 2 - 0.16), cz = sz * (D / 2 - 0.16);
    k.bit(cx, y * 2 - 0.01, cz, 0.16, 0.05, 0.16, metal);
    k.cyl(cx, y, cz, y, 0.09, 'x', '#1b1a22', 8);
  }
}

function combo(k, W, D) {
  const zf = D / 2;
  for (const [x, u] of units(W)) {
    const w = u - 0.03;
    k.box(x, 0.61, 0, w, 0.98, D, '#4b4e5c', 0.06);
    casters(k, x, w, D);
    for (const s of [1, -1]) frame(k, x, 0.17, 1.04, w - 0.12, s * (zf + 0.012), metal);
    k.panel(x, 0.92, zf + 0.008, w - 0.18, 0.2, 'comboPanel');
    const pw = w - 0.18;
    for (let i = 0; i < 9; i++) {
      const kx = x - pw / 2 + pw * (34 + i * 40) / 512;
      k.cyl(kx, 0.935, zf + 0.026, 0.033, 0.035, 'z', metal, 7);
    }
    k.cyl(x + pw * 0.42, 0.935, zf + 0.018, 0.022, 0.02, 'z', '#ff4a5e', 6, k.glow);
    k.panel(x, 0.5, zf + 0.008, w - 0.18, 0.58, 'grillCombo');
    frame(k, x, 0.21, 0.79, w - 0.18, zf + 0.014, metal, 0.022);
    k.panel(x, 0.71, zf + 0.02, 0.72, 0.108, 'logoShizuku', 0, '#ffffff', k.glow);
    corners(k, x, w, 0.12, 1.1, D, metal);
    for (const s of [-1, 1]) handle(k, x + s * w / 2, s, 0.86, 0, 0.5);
    backPlate(k, x, 0.45, w * 0.8, D);
  }
}

function bass(k, W, D) {
  const body = '#333845', zf = D / 2;
  for (const [x, u] of units(W)) {
    const w = u - 0.03;
    k.box(x, 1.035, 0, w, 1.99, D, body, 0.07);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(x + sx * (w / 2 - 0.2), 0.02, sz * (D / 2 - 0.2), 0.08, 0.04, 'y', '#1b1a22', 6);
    k.panel(x, 1.02, zf + 0.007, w - 0.26, 1.82, 'grillBass');
    frame(k, x, 0.11, 1.93, w - 0.25, zf + 0.016, metal, 0.045);
    k.panel(x, 1.02, zf + 0.022, 0.8, 0.175, 'logoAbbey');
    k.box(x, 2.34, 0, w - 0.1, 0.52, D, '#454b5c', 0.07);
    const pw = w - 0.3;
    k.panel(x, 2.29, zf + 0.007, pw, 0.24, 'silverPanel');
    for (let i = 0; i < 6; i++) k.cyl(x - pw / 2 + pw * (70 + i * 62) / 448, 2.31, zf + 0.022, 0.045, 0.035, 'z', dark, 8);
    for (const s of [0, 1]) k.cyl(x - pw / 2 + 0.07 + s * 0.09, 2.31, zf + 0.018, 0.028, 0.025, 'z', '#3fe0c4', 8, k.glow);
    k.bit(x, 2.49, zf + 0.006, pw, 0.035, 0.012, '#3fe0c4', k.glow);
    corners(k, x, w, 0.04, 2.03, D, metal);
    corners(k, x, w - 0.1, 2.08, 2.6, D, metal, 0.09);
    for (const s of [-1, 1]) handle(k, x + s * w / 2, s, 1.25, 0);
    backPlate(k, x, 0.95, w * 0.8, D);
    k.panel(x, 2.34, -D / 2 - 0.006, w * 0.62, 0.22, 'vent', PI);
  }
}

function tower(k, W, D) {
  const body = '#3a3947', zf = D / 2;
  for (const [x, u] of units(W)) {
    const w = u - 0.04;
    for (const [y0, y1, shrink, region] of [[0, 1.48, 0, 'hexLow'], [1.5, 2.98, 0, 'hexLow'], [3.0, 4.2, 0.1, 'hexHorn']]) {
      const bw = w - shrink, h = y1 - y0, y = (y0 + y1) / 2;
      k.box(x, y, 0, bw, h, D, body, 0.07);
      for (const s of [1, -1]) {
        const z = s * (zf + 0.007);
        k.panel(x, y, z, bw - 0.18, h - 0.2, region, s > 0 ? 0 : PI, s > 0 ? '#ffffff' : '#9a98a8');
        frame(k, x, y0 + 0.09, y1 - 0.09, bw - 0.17, s * (zf + 0.014), '#777b8f', 0.04);
      }
      corners(k, x, bw, y0, y1, D, metal);
      for (const s of [-1, 1]) {
        handle(k, x + s * bw / 2, s, y, D * 0.22);
        // 吊り金具
        k.bit(x + s * (bw / 2 + 0.012), y, -D * 0.22, 0.024, h * 0.9, 0.11, metal);
        k.shape(new THREE.TorusGeometry(0.06, 0.018, 4, 8), metal, x + s * (bw / 2 + 0.026), y1 - 0.14, -D * 0.22, 0, PI / 2, 0, k.deco);
      }
    }
    k.panel(x, 3.12, zf + 0.03, 0.46, 0.115, 'logoOdoro');
    // 締め帯
    for (const sx of [-1, 1]) {
      for (const s of [-1, 1]) {
        const bx = x + sx * (w / 2 - 0.24);
        k.bit(bx, 1.49, s * (zf + 0.026), 0.1, 2.9, 0.016, '#b4c45a');
        k.bit(bx, 0.75, s * (zf + 0.038), 0.15, 0.13, 0.016, metal);
      }
    }
  }
}

function sub(k, W, D) {
  const zf = D / 2;
  for (const [x, u] of units(W)) {
    const w = u - 0.03;
    k.box(x, 0.62, 0, w, 0.96, D, '#353442', 0.06);
    casters(k, x, w, D);
    for (const s of [1, -1]) {
      const z = s * (zf + 0.007);
      k.panel(x, 0.62, z, w - 0.16, 0.8, 'grillSub', s > 0 ? 0 : PI);
      frame(k, x, 0.21, 1.03, w - 0.15, s * (zf + 0.014), '#777b8f', 0.04);
      const r = Math.min(0.36, (w - 0.16) * 0.2);
      for (const sx of [-1, 1]) k.shape(new THREE.TorusGeometry(r, 0.022, 4, 16), metal, x + sx * (w - 0.16) * 0.23, 0.62, s * (zf + 0.014), 0, 0, 0, k.deco);
    }
    k.panel(x, 0.27, zf + 0.03, 0.44, 0.11, 'logoOdoro');
    corners(k, x, w, 0.14, 1.1, D, metal);
    for (const s of [-1, 1]) handle(k, x + s * w / 2, s, 0.75, 0, 0.6);
  }
}

function flightCase(k, W, D, seed) {
  const zf = D / 2;
  units(W).forEach(([x, u], i) => {
    const w = u - 0.03, shell = ['#46405c', '#3d5660', '#54414f'][(seed + i) % 3];
    k.box(x, 0.62, 0, w - 0.02, 0.94, D - 0.02, shell, 0.03);
    casters(k, x, w, D);
    // アルミの枠
    const e = 0.065, hx = w / 2 - e / 2, hz = D / 2 - e / 2;
    for (const y of [0.18, 0.7, 1.1 - e / 2]) {
      for (const s of [-1, 1]) { k.box(x, y, s * hz, w, e, e, metal, 0.018); k.box(x + s * hx, y, 0, e, e, D - e, metal, 0.018); }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.box(x + sx * hx, 0.62, sz * hz, e, 0.93, e, metal, 0.018);
      for (const y of [0.19, 1.05]) k.box(x + sx * (hx - 0.01), y, sz * (hz - 0.01), 0.13, 0.13, 0.13, '#e4e6ee', 0.045);
    }
    // 留め金と蝶番
    for (const s of [-1, 1]) {
      const lx = x + s * w * 0.3;
      k.box(lx, 0.7, zf + 0.012, 0.17, 0.2, 0.035, '#e4e6ee', 0.012);
      k.bit(lx, 0.72, zf + 0.034, 0.08, 0.09, 0.016, '#5b5f73');
      k.box(lx, 0.7, -zf - 0.008, 0.26, 0.09, 0.03, '#9da1b3', 0.01);
      handle(k, x + s * w / 2, s, 0.46, 0);
    }
    const tag = (seed + i) % 2 ? 'fragile' : 'stageLeft';
    for (const s of [1, -1]) k.panel(x, 0.43, s * (D / 2 - 0.004), Math.min(1.25, w * 0.66), Math.min(1.25, w * 0.66) * 0.225, s > 0 ? tag : 'fragile', s > 0 ? 0 : PI);
    k.panel(x, 0.89, D / 2 - 0.004, 0.55, 0.124, tag === 'fragile' ? 'stageLeft' : 'fragile');
  });
}

function riser(k, W, D, style) {
  k.box(0, 0.55, 0, W - 0.08, 1.1, D - 0.08, '#3b3147', 0.02);
  const sides = [[0, D / 2, W, 0], [0, -D / 2, W, PI], [W / 2, 0, D, PI / 2], [-W / 2, 0, D, -PI / 2]];
  for (const [cx, cz, len, yaw] of sides) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
    const at = (t, y, off) => v3(cx + tx * t + nx * off, y, cz + tz * t + nz * off);
    const n = Math.max(1, Math.round(len / 1.5)), step = len / n;
    for (let i = 0; i < n; i++) {
      const a = -len / 2 + i * step, m = a + step / 2;
      const c = at(m, 0.55, -0.03);
      k.panel(c.x, c.y, c.z, step, 1.1, style, yaw);
      // 縁のトラス
      k.bar(at(a + 0.04, 0.12, -0.005), at(m, 0.88, -0.005), 0.035, metal);
      k.bar(at(m, 0.88, -0.005), at(a + step - 0.04, 0.12, -0.005), 0.035, metal);
    }
    for (let i = 0; i <= n; i++) k.bar(at(-len / 2 + Math.min(len - 0.03, Math.max(0.03, i * step)), 0, -0.03), at(-len / 2 + Math.min(len - 0.03, Math.max(0.03, i * step)), 1.08, -0.03), 0.06, metal);
    for (const y of [0.06, 0.93]) k.bar(at(-len / 2, y, -0.012), at(len / 2, y, -0.012), 0.05, metal);
    k.bar(at(-len / 2, 1.055, -0.015), at(len / 2, 1.055, -0.015), 0.085, '#6b5f7c');
    const bulbs = Math.floor(len / 0.45);
    for (let i = 0; i < bulbs; i++) {
      const p = at(-len / 2 + (i + 0.5) * len / bulbs, 0.99, 0.005);
      k.glow.add(new THREE.OctahedronGeometry(0.042).translate(p.x, p.y, p.z), i % 2 ? '#fff6d0' : '#ffffff');
    }
  }
}

// 坂。奥(+z)へ高くなる。面は塗れる板が別に乗る
function ramp(k, W, D, H) {
  const y = (z) => (z / D + 0.5) * H, a = -D / 2 + 0.03, b = D / 2;
  k.shape(prism([[a, 0], [b, 0], [b, H - 0.03]], W - 0.08, 0.02), '#3b3147', 0, 0, 0);
  const n = Math.max(2, Math.round(D / 1.5));
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.02);
    k.bar(v3(x, 0.03, a), v3(x, H - 0.05, b), 0.09, '#6b5f7c');
    k.bar(v3(x, 0.06, a), v3(x, 0.06, b), 0.05, metal);
    for (let i = 1; i <= n; i++) {
      const z = -D / 2 + i * D / n - (i === n ? 0.04 : 0);
      k.bar(v3(x, 0, z), v3(x, y(z) - 0.05, z), 0.06, metal);
      k.bar(v3(x, 0.06, z - D / n), v3(x, y(z) - 0.1, z), 0.035, metal);
    }
    for (let i = 0; i < D / 0.45; i++) {
      const z = -D / 2 + 0.2 + i * 0.45;
      k.glow.add(new THREE.OctahedronGeometry(0.042).translate(x + s * 0.05, y(z) - 0.03, z), i % 2 ? '#fff6d0' : '#ffffff');
    }
  }
}

// ライブハウスの階段。機材搬入用の金属の階段。斜面は塗れる板が別に乗るので、段は側面の骨組みで見せる
function stairs(k, W, D, H) {
  const y = (z) => (z / D + 0.5) * H, a = -D / 2 + 0.03, b = D / 2, n = 12, step = D / n;
  // 当たり判定は詰まっているので、奥に暗い板を入れて向こうが素通りに見えないようにする
  k.shape(prism([[a, 0], [b, 0], [b, H - 0.05]], W - 0.3, 0.02), '#241d30', 0, 0, 0);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.05);
    // 斜めのトラス桁
    k.bar(v3(x, 0.04, a), v3(x, H - 0.06, b - 0.04), 0.09, metal, k.solid);
    k.bar(v3(x, 0.04, -D / 2 + 1), v3(x, H - 0.6, b - 0.04), 0.07, metal, k.solid);
    k.bar(v3(x, 0.04, a), v3(x, 0.04, b - 0.04), 0.07, metal, k.solid);
    k.bar(v3(x, 0, b - 0.04), v3(x, H - 0.06, b - 0.04), 0.09, metal, k.solid);
    for (let i = 2; i < n; i += 2) {
      const z = -D / 2 + i * step;
      k.bar(v3(x, 0.04, z), v3(x, y(z) - 0.08, z), 0.045, metal);
      k.bar(v3(x, 0.04, z), v3(x, y(z + step * 2) - 0.6, Math.min(b - 0.04, z + step * 2)), 0.035, '#8d90a0');
    }
    // 踏み段と蹴上げの線
    for (let i = 0; i < n; i++) {
      const z = -D / 2 + i * step, x1 = x + s * 0.035;
      if (i) k.bar(v3(x1, y(z), z), v3(x1, y(z), z + step), 0.045, '#eef0f8');
      k.bar(v3(x1, y(z), z + step - 0.02), v3(x1, y(z + step) - 0.03, z + step - 0.02), 0.045, '#eef0f8');
    }
  }
  // 塗りを隠さない細さの段の縁と、登り口の光る線
  for (let i = 1; i < n; i++) {
    const z = -D / 2 + i * step;
    k.bar(v3(-W / 2 + 0.05, y(z) + 0.008, z), v3(W / 2 - 0.05, y(z) + 0.008, z), 0.022, '#8d90a0');
  }
  k.bar(v3(-W / 2, 0.025, -D / 2 - 0.02), v3(W / 2, 0.025, -D / 2 - 0.02), 0.05, '#b6ff4a', k.glow);
}

// ---------- 舞台の照明 ----------
const STAGE_LIGHTS = ['#ff52b8', '#b6ff4a', '#ffe95a', '#c07aff'];
const DOWN = v3(0, -1, 0);
// 吊り下げるパーライト。at はパイプに掛ける所、dir は光の向き。戻り値は光の出る所
function parLight(k, at, dir, color) {
  const q = new THREE.Quaternion().setFromUnitVectors(DOWN, dir), c = at.clone().add(v3(0, -0.24, 0)), tip = c.clone().addScaledVector(dir, 0.19);
  k.solid.add(new THREE.CylinderGeometry(0.11, 0.15, 0.32, 10).applyQuaternion(q).translate(c.x, c.y, c.z), '#1c1826');
  k.deco.add(new THREE.CylinderGeometry(0.165, 0.165, 0.035, 10).applyQuaternion(q).translate(tip.x - dir.x * 0.03, tip.y - dir.y * 0.03, tip.z - dir.z * 0.03), '#8d90a0');
  k.glow.add(new THREE.CircleGeometry(0.135, 10).rotateX(PI / 2).applyQuaternion(q).translate(tip.x, tip.y, tip.z), color);
  k.bit(at.x, at.y, at.z, 0.13, 0.13, 0.13, '#1c1826'); // パイプをつかむ金具
  k.bar(at, c, 0.035, metal);
  return tip;
}
// トラスの側面に付ける横長のバーライト。d はトラスに沿う向き、out は外向き
function barLight(k, at, d, out, color) {
  k.bar(at.clone().addScaledVector(d, -0.55), at.clone().addScaledVector(d, 0.55), 0.13, '#1c1826', k.solid);
  const yaw = Math.atan2(out.x, out.z);
  for (let i = 0; i < 7; i++) {
    const p = at.clone().addScaledVector(d, (i - 3) * 0.15).addScaledVector(out, 0.07);
    k.glow.add(new THREE.CircleGeometry(0.05, 6).rotateY(yaw).translate(p.x, p.y, p.z), i % 2 ? '#ffffff' : color);
  }
}

// ライブハウスの2階の床。照明用の四角トラスに足場板を載せる。座標はワールドのまま
// 2.9m より下は人がくぐるので、縁に沿った細いパイプと斜材だけにする
function loft(k, b, lofts, lamps) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const alongX = w > d, len = Math.max(w, d), wide = Math.min(w, d);
  // 長い向きに t、短い向きに u
  const at = (t, y, u) => (alongX ? v3(cx + t, y, cz + u) : v3(cx + u, y, cz + t));
  k.bit(cx, 3.135, cz, w, 0.11, d, '#453b5a');
  k.bar(at(-len / 2, 3.04, 0), at(len / 2, 3.04, 0), 0.08, '#6c5e8c');
  const n = Math.round(len / 1.5);
  for (let i = 0; i <= n; i++) {
    const t = (i / n - 0.5) * (len - 0.1);
    k.bar(at(t, 3.03, -wide / 2 + 0.05), at(t, 3.03, wide / 2 - 0.05), 0.08, '#8d90a0');
  }
  for (const f of [-0.3, 0, 0.3]) {
    const p = at(f * len, 2.99, 0);
    k.cyl(p.x, p.y, p.z, 0.15, 0.16, 'y', '#1c1826', 8);
    lamps.push({ at: v3(p.x, 2.905, p.z), dir: DOWN, len: 2.8, wide: 0.7, lens: true });
  }
  // 天井から吊るワイヤー。幅の狭い渡り廊下はカメラの目の前に来るので、南北に長い足場だけ
  if (!alongX) for (const f of [-0.42, 0.42]) for (const s of [-1, 1]) k.bar(at(f * len, 3.19, s * (wide / 2 - 0.05)), at(f * len, 9, s * (wide / 2 - 0.05)), 0.014, '#8d90a0');

  // 側面。隣の足場と接している区間は空ける
  for (const [isX, c, s] of [[true, b.x0, -1], [true, b.x1, 1], [false, b.z0, -1], [false, b.z1, 1]]) {
    let spans = [isX ? [b.z0, b.z1] : [b.x0, b.x1]];
    for (const o of lofts) {
      if ((isX ? (s > 0 ? o.x0 : o.x1) : (s > 0 ? o.z0 : o.z1)) !== c) continue;
      const [u, v] = isX ? [o.z0, o.z1] : [o.x0, o.x1];
      spans = spans.flatMap(([lo, hi]) => [[lo, Math.min(hi, u)], [Math.max(lo, v), hi]]).filter(([lo, hi]) => hi - lo > 0.01);
    }
    const p = (t, y, out) => (isX ? v3(c + s * out, y, t) : v3(t, y, c + s * out));
    for (const [lo, hi] of spans) {
      for (const y of [3.11, 2.6]) k.bar(p(lo, y, -0.04), p(hi, y, -0.04), 0.09, metal, k.solid);
      const m = Math.ceil((hi - lo) / 0.75), step = (hi - lo) / m;
      for (let i = 0; i < m; i++) k.bar(p(lo + i * step, i % 2 ? 3.08 : 2.63, -0.04), p(lo + (i + 1) * step, i % 2 ? 2.63 : 3.08, -0.04), 0.045, metal);
      for (const t of [lo + 0.04, hi - 0.04]) k.bar(p(t, 2.6, -0.04), p(t, 3.11, -0.04), 0.07, metal);
      // 灯体。壁に接した側には付けない
      if (Math.abs(c) < (isX ? HX : HZ)) {
        const count = Math.floor((hi - lo) / 1.5), out = isX ? v3(s, 0, 0) : v3(0, 0, s), along = isX ? v3(0, 0, 1) : v3(1, 0, 0);
        for (let i = 0; i < count; i++) {
          const t = lo + (hi - lo) * (i + 0.5) / count, color = STAGE_LIGHTS[(i + lamps.length) % 4];
          if (i % 3 === 1) { barLight(k, p(t, 2.85, 0.07), along, out, color); continue; }
          const dir = v3(0, -1, 0).addScaledVector(out, 0.55).addScaledVector(along, i % 2 ? 0.25 : -0.25).normalize();
          lamps.push({ at: parLight(k, p(t, 2.6, 0.1), dir, color), dir, color, len: 1.7, wide: 0.5 });
        }
      }
      // 上からも下からも縁がわかる光る線。塗る面(3.204)より上に出さない
      k.bar(p(lo, 3.18, 0.012), p(hi, 3.18, 0.012), 0.04, '#ff8ad0', k.glow);
    }
  }
}

// 四角い縦のトラス。中は抜けて見えるが、太さは当たり判定どおり
function pillar(k, W, D) {
  const x = W / 2 - 0.045, z = D / 2 - 0.045, c = [[x, z], [x, -z], [-x, -z], [-x, z]];
  k.box(0, 0.05, 0, W + 0.1, 0.1, D + 0.1, '#1c1826', 0.02);
  c.forEach(([px, pz], i) => {
    const [qx, qz] = c[(i + 1) % 4];
    k.bar(v3(px, 0.1, pz), v3(px, 3.08, pz), 0.09, metal, k.solid);
    for (let j = 0; j < 4; j++) {
      const lo = 0.14 + j * 0.72, hi = lo + 0.72;
      k.bar(v3(px, lo, pz), v3(qx, lo, qz), 0.045, metal);
      k.bar(j % 2 ? v3(qx, lo, qz) : v3(px, lo, pz), j % 2 ? v3(px, hi, pz) : v3(qx, hi, qz), 0.04, '#8d90a0');
    }
  });
}

// 漏電した水路。縁のしま・立ちのぼる光・標識で、遠くからでも落ちると危ないとわかるようにする
const WATER = -0.5;
function pit(k, b) {
  const c = [v3(b.x0, 0, b.z1), v3(b.x1, 0, b.z1), v3(b.x1, 0, b.z0), v3(b.x0, 0, b.z0)];
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4], len = p.distanceTo(q), n = Math.round(len);
    const along = q.clone().sub(p).divideScalar(len), out = v3(along.z, 0, -along.x).negate();
    // t は縁に沿った位置(m)、o は外へ出る幅
    const at = (t, o, y) => p.clone().addScaledVector(along, t).addScaledVector(out, o).setY(y);
    // 穴の内側から見える壁
    k.quad(at(len, 0, WATER - 0.1), at(0, 0, WATER - 0.1), at(0, 0, 0), at(len, 0, 0), '#8a2350', undefined, k.glow);
    for (let j = 0; j < n; j++) {
      const a = len * j / n, d = len * (j + 1) / n;
      k.quad(at(a, 0.4, 0.02), at(d, 0.4, 0.02), at(d, 0, 0.02), at(a, 0, 0.02), '#ffffff', 'hazard', k.glow);
    }
  }
  // 標識は水の中に立て、歩く所をふさがない
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
  k.cyl(x, 0.1, z, 0.05, 1.3, 'y', '#3b3147');
  for (const s of [0, PI]) k.panel(x, 1.05, z + Math.cos(s) * 0.06, 1.15, 1, 'danger', s, '#ffffff', k.glow);
}
function water(st, pits) {
  if (!pits.length) return;
  const mesh = (pos, material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    st.add(new THREE.Mesh(g, material));
  };
  const t = { value: 0 };
  const vertexShader = 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  st.mats.water = new THREE.ShaderMaterial({
    uniforms: { t },
    vertexShader,
    fragmentShader: `
      uniform float t; varying vec3 p;
      // 細い線を波打たせた稲妻。k を変えると別の筋になり、それぞれ明滅する
      float bolt(vec2 q, float k) {
        float s = floor(t * 9.0 + k * 3.0);
        float y = sin(q.x * 2.3 + s * 1.7 + k) * 0.55 + sin(q.x * 6.1 - s * 2.9) * 0.22 + sin(q.x * 14.0 + s * 4.1) * 0.08;
        float d = abs(mod(q.y + k * 1.1, 2.6) - 1.3 - y);
        return (1.0 - smoothstep(0.02, 0.09, d)) * step(0.45, fract(sin(s * 12.9 + k * 78.2) * 43758.5));
      }
      void main() {
        float a = sin(p.x * 2.1 + t * 0.9 + sin(p.z * 1.7 - t * 0.6) * 1.4) * sin(p.z * 2.6 - t * 0.7 + sin(p.x * 1.3 + t * 0.4) * 1.6);
        vec3 c = mix(vec3(0.10, 0.0, 0.07), vec3(0.62, 0.01, 0.20), smoothstep(-0.6, 0.9, a));
        c = mix(c, vec3(1.0, 0.88, 0.25), max(bolt(p.xz, 0.0), bolt(p.zx, 1.0)));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  mesh(pits.flatMap((b) => [[b.x0, b.z1], [b.x1, b.z1], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z0], [b.x0, b.z0]].flatMap(([x, z]) => [x, WATER, z])), st.mats.water);
  // 縁から立ちのぼる光
  st.mats.danger = new THREE.ShaderMaterial({
    uniforms: { t }, vertexShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    fragmentShader: `
      uniform float t; varying vec3 p;
      void main() {
        float h = clamp(p.y / 0.9, 0.0, 1.0);
        gl_FragColor = vec4(1.0, 0.05, 0.25, (1.0 - h) * (1.0 - h) * (0.45 + 0.2 * sin(t * 5.0)));
        #include <colorspace_fragment>
      }`,
  });
  mesh(pits.flatMap((b) => [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].flatMap(([x, z], i, c) => {
    const [u, w] = c[(i + 1) % 4];
    return [x, 0, z, u, 0, w, u, 0.9, w, x, 0, z, u, 0.9, w, x, 0.9, z];
  })), st.mats.danger);
  st.tick.push((now) => { t.value = now; });
}

// ---------- キャンパス(学園祭) ----------
const SHOPS = [
  ['焼きそば', '#c8344f', 'stripeR', ['ソース焼きそば  ¥350', '塩焼きそば  ¥350', '目玉焼きのせ  +¥50'], ['うまい！', '大盛り']],
  ['たこ焼き', '#d9822b', 'stripeY', ['6個入り  ¥400', '8個入り  ¥500', 'ねぎマヨ  +¥50'], ['あつあつ', '焼きたて']],
  ['ポテト', '#c79a1e', 'stripeR', ['うすしお  ¥250', 'コンソメ  ¥300', 'チーズ  ¥350'], ['揚げたて', 'サクサク']],
  ['チュロス', '#3f7f55', 'stripeG', ['シナモン  ¥250', 'チョコ  ¥300', 'いちご  ¥300'], ['おいしいよ', 'おやつに']],
  ['クレープ', '#d0577f', 'stripeP', ['チョコバナナ  ¥400', 'いちごクリーム  ¥450', 'シュガーバター  ¥300'], ['大人気', 'かわいい']],
  ['タピオカ', '#7a4f9e', 'stripeR', ['ミルクティー  ¥400', '抹茶ミルク  ¥450', 'いちごミルク  ¥450'], ['もちもち', 'ひんやり']],
  ['フランクフルト', '#b5402f', 'stripeY', ['プレーン  ¥250', 'チーズ  ¥300', 'ジャンボ  ¥400'], ['肉汁！', 'がぶり！']],
  ['わたあめ', '#d0577f', 'stripeG', ['ふつう  ¥200', 'レインボー  ¥350', 'おみやげ袋  ¥250'], ['ふわふわ', 'でかい！']],
];
const POP = '"Meiryo", "Yu Gothic UI", sans-serif';

function drawCampus(add) {
  add('white', 16, 16, (c) => fill(c, '#fff', 0, 0, 16, 16));
  // 絵の具の手書きらしく、行ごとに傾けて影を落とす
  const paint = (c, str, x, y, size, color, tilt = 0, max = 370) => {
    c.save(); c.translate(x, y); c.rotate(tilt);
    text(c, str, 3, 3, `900 ${size}px ${POP}`, 'rgba(40,20,50,.28)', max);
    text(c, str, 0, 0, `900 ${size}px ${POP}`, color, max);
    c.restore();
  };
  const boards = [
    ['#f6efdc', '#b8304e', '#2f6a48', 'アビーロード', '入会募集中', '初心者も経験者も'],
    ['#f7d7df', '#6a3584', '#2f6a48', 'アビーロード', '入会募集中', '楽器を始めたい人も'],
  ];
  boards.forEach(([bg, a, b, l1, l2, l3], i) => add('board' + i, 400, 232, (c, w, h) => {
    const r = seeded(41 + i);
    fill(c, bg, 0, 0, w, h);
    for (let k = 0; k < 26; k++) disc(c, ['#e8607f', '#6cbf7a', '#ffd84a', '#a878d8'][k % 4], r() < 0.5 ? r() * 50 : w - r() * 50, r() * h, 3 + r() * 9);
    paint(c, l1, w / 2, 56, 62, a, -0.03, 350);
    paint(c, l2, w / 2, 136, 66, b, 0.025, 296);
    paint(c, l3, w / 2, 198, 30, a, -0.01);
    paint(c, '♪', 28, 112, 40, b, -0.3); paint(c, '♫', w - 28, 108, 40, a, 0.25);
  }));
  SHOPS.forEach(([name, color, , items], i) => add('menu' + i, 240, 128, (c, w, h) => {
    fill(c, '#8a6a4e', 0, 0, w, h); fill(c, '#fbf6e8', 7, 7, w - 14, h - 14);
    text(c, 'お品書き', w / 2, 24, `900 20px ${POP}`, color);
    items.forEach((s, k) => text(c, s, w / 2, 54 + k * 27, `bold 19px ${POP}`, '#3a2a30', w - 20));
  }));
  SHOPS.forEach(([name, color], i) => add('shop' + i, 240, 56, (c, w, h) => {
    fill(c, color, 0, 0, w, h); fill(c, '#fff8ea', 5, 5, w - 10, h - 10);
    text(c, name, w / 2, h / 2 + 2, `900 38px ${POP}`, color, w - 20);
  }));
  add('hedge', 384, 128, (c, w, h) => {
    const r = seeded(3);
    fill(c, '#4f7a4c', 0, 0, w, h);
    for (let i = 0; i < 520; i++) {
      const x = r() * w, y = r() * 96, color = ['#5f8f55', '#6fa05c', '#44693f', '#81ad62'][i % 4], rad = 4 + r() * 5;
      for (const dx of [-w, 0, w]) disc(c, color, x + dx, y, rad);
    }
    fill(c, '#d6d0c3', 0, 96, w, 32); fill(c, '#efeae0', 0, 96, w, 6); fill(c, '#8f887c', 0, 122, w, 6);
    for (let x = 0; x < w; x += 64) fill(c, '#a49d90', x, 102, 3, 22);
  });
  add('stone', 256, 128, (c, w, h) => {
    const r = seeded(9);
    fill(c, '#8e877c', 0, 0, w, h);
    for (let row = 0; row < 4; row++) for (let i = 0; i < 5; i++) {
      const x = i * 64 - (row % 2) * 32;
      fill(c, ['#c9c2b4', '#bbb4a7', '#d3ccbf', '#c2bcb2'][Math.floor(r() * 4)], x + 2, row * 32 + 2, 60, 28);
      fill(c, 'rgba(255,255,255,.3)', x + 2, row * 32 + 2, 60, 4);
    }
  });
  add('glass', 256, 128, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#9fb9bd'); grad.addColorStop(0.5, '#c9dcdc'); grad.addColorStop(1, '#8aa6ac');
    fill(c, grad, 0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.beginPath(); c.moveTo(40, h); c.lineTo(120, 0); c.lineTo(150, 0); c.lineTo(70, h); c.fill();
    for (let x = 0; x < w; x += 64) fill(c, '#eef2f2', x, 0, 5, h);
    fill(c, '#eef2f2', 0, 0, w, 6); fill(c, '#dfe6e6', 0, 86, w, 4);
  });
  for (const [name, color] of [['stripeR', '#c8344f'], ['stripeG', '#3f8f5f'], ['stripeY', '#e0a233'], ['stripeP', '#d9688f']]) {
    add(name, 48, 128, (c, w, h) => { fill(c, '#fbf3e2', 0, 0, w, h); fill(c, color, 0, 0, w / 2, h); });
  }
  add('winband', 256, 96, (c, w, h) => {
    fill(c, '#5e737c', 0, 0, w, h); fill(c, '#86a0a8', 0, 0, w, 34);
    for (let x = 0; x < w; x += 32) { fill(c, '#e9ecec', x, 0, 4, h); fill(c, 'rgba(255,255,255,.18)', x + 8, 36, 7, h); }
    fill(c, '#cfd6d8', 0, 34, w, 4); fill(c, '#3f5058', 0, h - 8, w, 8);
  });
  add('louvre', 256, 96, (c, w, h) => {
    fill(c, '#8e969e', 0, 0, w, h);
    for (let y = 0; y < h; y += 16) { fill(c, '#e9ecee', 0, y, w, 9); fill(c, '#c4c9cf', 0, y + 7, w, 3); }
    for (let x = 0; x < w; x += 128) fill(c, '#aab1b8', x, 0, 3, h);
  });
  add('wood', 128, 96, (c, w, h) => {
    for (let x = 0; x < w; x += 16) { fill(c, ['#a98d72', '#9c8067', '#b4997c'][(x / 16) % 3], x, 0, 16, h); fill(c, '#6e584a', x, 0, 2, h); }
  });
  add('cloud', 352, 96, (c) => {
    for (const [x, y, rx, ry] of [[120, 56, 112, 9], [220, 44, 120, 11], [190, 66, 90, 7], [262, 60, 80, 6], [130, 38, 60, 7]]) {
      c.fillStyle = '#f7fafb'; c.beginPath(); c.ellipse(x, y, rx, ry, -0.04, 0, PI * 2); c.fill();
    }
  });
  add('fest', 448, 96, (c, w, h) => {
    fill(c, '#7a2f56', 0, 0, w, h); fill(c, '#fbf3e2', 6, 6, w - 12, h - 12);
    ['明', '大', '祭'].forEach((s, i) => text(c, s, 104 + i * 120, h / 2 + 3, `900 72px ${POP}`, '#5a2a86'));
  });
  add('mart', 448, 96, (c, w, h) => {
    fill(c, '#fbfbfd', 0, 0, w, h); fill(c, '#d9dae2', 0, h - 6, w, 6);
    text(c, '明大マート', w / 2, 38, `900 60px ${POP}`, '#46206e', w - 40);
    text(c, 'MEIDAI MART', w / 2, 79, `italic 900 18px ${POP}`, '#46206e');
    fill(c, '#46206e', 40, 75, 100, 6); fill(c, '#46206e', w - 140, 75, 100, 6);
  });
  add('open', 64, 192, (c, w, h) => {
    fill(c, '#6a3594', 0, 0, w, h); fill(c, '#fff', 8, 8, w - 16, 24);
    text(c, '明大マート', w / 2, 21, `900 10px ${POP}`, '#46206e', w - 20);
    ['営', '業', '中'].forEach((t, i) => text(c, t, w / 2, 62 + i * 46, `900 44px ${POP}`, '#fff'));
  });
  add('book', 128, 96, (c, w, h) => {
    fill(c, '#b23a52', 0, 0, w, h);
    text(c, '2F', 28, h / 2 + 3, `900 26px ${POP}`, '#fff'); text(c, '本', 82, h / 2 + 3, `900 64px ${POP}`, '#fff');
  });
  add('tile', 128, 96, (c, w, h) => {
    fill(c, '#c3c5c8', 0, 0, w, h);
    for (let y = 0; y < h; y += 12) { fill(c, '#aeb1b5', 0, y, w, 2); for (let x = (y / 12) % 2 * 16; x < w; x += 32) fill(c, '#aeb1b5', x, y, 2, 12); }
  });
  // 石に彫った模様。音符と若木
  add('relief', 128, 96, (c, w, h) => {
    fill(c, '#b7ab96', 0, 0, w, h); fill(c, '#c9bea9', 6, 6, w - 12, h - 12);
    for (const [dx, color] of [[2, '#f0e9da'], [0, '#8d806c']]) {
      text(c, '♫', 36 + dx, 40 + dx, '900 46px serif', color);
      text(c, '♪', 98 + dx, 62 + dx, '900 34px serif', color);
      ring(c, color, 74 + dx, 34 + dx, 17, 5);
      fill(c, color, 72 + dx, 34 + dx, 5, 46);
      fill(c, color, 14 + dx, 78 + dx, w - 28, 4);
    }
  });
  // 屋台の呼び込みの札。左は白地、右は色地
  SHOPS.forEach(([, color, , , calls], i) => calls.forEach((str, side) => add('call' + i + side, 60, 126, (c, w, h) => {
    fill(c, color, 0, 0, w, h);
    if (!side) fill(c, '#fff8ea', 4, 4, w - 8, h - 8);
    const step = (h - 14) / str.length, size = Math.min(38, step * 1.02);
    [...str].forEach((t, k) => text(c, t, w / 2, 7 + step * (k + 0.5) + 2, `900 ${size}px ${POP}`, side ? '#fff8ea' : color));
  })));
}

// 箱の4辺を順に。at(辺に沿った位置, 高さ, 外へのずれ) は面上の点
function eachSide(W, D, fn) {
  for (const [cx, cz, len, yaw] of [[0, D / 2, W, 0], [0, -D / 2, W, PI], [W / 2, 0, D, PI / 2], [-W / 2, 0, D, -PI / 2]]) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    fn((t, y, off = 0) => v3(cx + nz * t + nx * off, y, cz - nx * t + nz * off), len, yaw);
  }
}

// 背の高い植え込み。四角い当たり判定いっぱいに葉を茂らせる
function shrub(k) {
  const r = seeded(77), leaf = ['#5f9452', '#78ab5e', '#4c7c45', '#6b9d50'];
  k.box(0, 0.2, 0, 4, 0.4, 4, '#bdb6a9', 0.05);
  k.box(0, 0.45, 0, 3.8, 0.14, 3.8, '#e4ded1', 0.03);
  k.box(0, 1.3, 0, 3.4, 1.6, 3.4, '#4c7c45', 0.3);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const y of [1.05, 1.95]) {
    if (y < 1.5 && i % 3 && j % 3) continue;
    const size = 0.52 + r() * 0.13, j1 = () => (r() - 0.5) * 0.2, fit = (v) => Math.max(size - 2, Math.min(2 - size, v));
    k.shape(new THREE.IcosahedronGeometry(size, 1), leaf[Math.floor(r() * 4)], fit((i - 1.5) * 0.92 + j1()), y < 1.5 ? y + j1() : 2.58 - size, fit((j - 1.5) * 0.92 + j1()), 0, r() * 3, 0);
  }
  for (let i = 0; i < 36; i++) {
    const side = i % 4, t = r() * 3 - 1.5, y = 0.9 + r() * 1.2, d = 1.9;
    const [x, z] = [[t, d], [t, -d], [d, t], [-d, t]][side];
    k.deco.add(new THREE.OctahedronGeometry(0.07).translate(x, y, z), ['#f4e27a', '#e8607f', '#ffffff'][i % 3]);
  }
}

// 創立者レリーフの広場。人の顔は彫らず、音符と木の模様にする
function relief(k) {
  const stone = '#d5cdbd', trim = '#eae4d6';
  k.box(0, 0.12, 0, 4, 0.24, 4, '#bdb6a9', 0.03);
  k.shape(new THREE.CylinderGeometry(2, 2, 0.22, 20), trim, 0, 0.35, 0);
  k.shape(new THREE.CylinderGeometry(1.75, 1.75, 0.22, 20), stone, 0, 0.57, 0);
  k.box(0, 1.48, 0, 2.5, 1.66, 2.5, stone, 0.3);
  k.box(0, 2.45, 0, 2.8, 0.28, 2.8, trim, 0.1);
  for (const [x, z, yaw] of [[0, 1, 0], [0, -1, PI], [1, 0, PI / 2], [-1, 0, -PI / 2]]) k.panel(x * 1.256, 1.5, z * 1.256, 1.75, 1.3, 'relief', yaw, '#ffffff', k.sign);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(sx * 1.65, 1.12, sz * 1.65, 0.6, 1.76, 0.6, stone, 0.06);
    k.box(sx * 1.65, 2.04, sz * 1.65, 0.7, 0.12, 0.7, trim, 0.03);
    k.shape(new THREE.IcosahedronGeometry(0.33, 0), '#679a5b', sx * 1.65, 2.29, sz * 1.65);
  }
}

// 石の縁の植え込み兼ベンチ。上面は塗れるので何も立てない
// 石造りのテラス。下に濃い帯、上に縁石
function terrace(k, W, D, H) {
  k.box(0, H / 2, 0, W - 0.06, H - 0.02, D - 0.06, '#cbc3b4', 0.02);
  eachSide(W, D, (at, len, yaw) => {
    const slab = (y, h, off, color) => { const c = at(0, y, off), side = yaw === PI / 2 || yaw === -PI / 2; k.bit(c.x, c.y, c.z, side ? 0.08 : len, h, side ? len : 0.08, color); };
    slab(0.16, 0.32, -0.03, '#a59d90');
    slab(H - 0.12, 0.2, -0.02, '#efe9dc');
    // 石の目地
    for (const y of [0.32, 0.92, 1.5]) k.bar(at(-len / 2, y, -0.025), at(len / 2, y, -0.025), 0.025, '#a59d90');
    const n = Math.round(len / 1.4);
    for (let row = 0; row < 3; row++) for (let i = 0; i < n; i++) {
      const t = -len / 2 + (i + (row % 2 ? 0.5 : 1)) * len / n;
      if (t < len / 2 - 0.1) k.bar(at(t, [0.32, 0.92, 1.5][row], -0.025), at(t, [0.92, 1.5, H - 0.2][row], -0.025), 0.025, '#a59d90');
    }
  });
}
// 大階段。+z へ登る。当たり判定は坂なので、段は縁の線と側面で見せる
function grandSteps(k, W, D, H) {
  const n = 12, step = D / n, y = (z) => (z / D + 0.5) * H, a = -D / 2 + 0.03;
  k.shape(prism([[a, 0], [D / 2, 0], [D / 2, H - 0.03]], W - 0.1, 0.02), '#cbc3b4', 0, 0, 0);
  for (let i = 1; i < n; i++) {
    const z = -D / 2 + i * step;
    k.bar(v3(-W / 2 + 0.3, y(z) + 0.006, z), v3(W / 2 - 0.3, y(z) + 0.006, z), 0.035, '#8f8778');
  }
  for (const s of [-1, 1]) {
    // 両わきの袖石と、側面の段の線
    const x = s * (W / 2 - 0.14);
    k.bar(v3(x, 0.02, a), v3(x, H - 0.02, D / 2), 0.2, '#efe9dc');
    for (let i = 1; i < n; i++) {
      const z = -D / 2 + i * step;
      k.bar(v3(s * (W / 2 - 0.03), 0, z), v3(s * (W / 2 - 0.03), y(z) - 0.08, z), 0.025, '#a59d90');
    }
  }
}
function planter(k, W, D, i) {
  const r = seeded(100 + i);
  k.box(0, 0.15, 0, W, 0.3, D, '#bdb6a9', 0.03);
  k.box(0, 0.65, 0, W - 0.3, 0.7, D - 0.3, '#3f6340', 0.02);
  k.box(0, 1.03, 0, W, 0.14, D, '#e4ded1', 0.03);
  eachSide(W, D, (at, len, yaw) => {
    // 座面の板2枚
    for (const [off, trim, color] of [[-0.055, 0.02, '#a5825f'], [-0.165, 0.24, '#96744f']]) {
      const c = at(0, 0.47, off), l = len - trim, side = yaw === PI / 2 || yaw === -PI / 2;
      k.box(c.x, c.y, c.z, side ? 0.1 : l, 0.09, side ? l : 0.1, color, 0.02);
    }
    for (let t = -len / 2 + 0.18; t < len / 2 - 0.1; t += 0.15) {
      const p = at(t, 0.6 + r() * 0.29, -0.11);
      k.deco.add(new THREE.OctahedronGeometry(0.09 + r() * 0.05).rotateX(r() * 2).rotateY(r() * 3).translate(p.x, p.y, p.z), ['#5f9452', '#78ab5e', '#4c7c45'][Math.floor(r() * 3)]);
      if (r() < 0.12) k.deco.add(new THREE.OctahedronGeometry(0.05).translate(at(t, p.y, 0).x, p.y + 0.04, at(t, p.y, 0).z), ['#f4e27a', '#e8607f', '#ffffff'][Math.floor(r() * 3)]);
    }
    for (const t of [-len / 2 + 0.08, len / 2 - 0.08]) { const p = at(t, 0.65, -0.08); k.box(p.x, p.y, p.z, 0.14, 0.7, 0.14, '#d0c9bc', 0.02); }
  });
}

// 屋台。中は閉じた壁にして、入れそうに見せない
function booth(k, W, D, kind) {
  const [name, color, stripe] = SHOPS[kind];
  const zf = D / 2, canvas = '#efe6d3', woodColor = '#a5825f';
  const sheet = (p0, p1, p2, p3, n) => k.quad(p0, p1, p2, p3, '#ffffff', stripe, k.sign, [0, 0, n, 1]);
  // 柄を繰り返す代わりに、幅を割って並べる
  const stripes = (x0, x1, y0, z0, y1, z1) => {
    const n = Math.round(Math.abs(x1 - x0) / 0.5), step = (x1 - x0) / n;
    for (let s = 0; s < n; s++) sheet(v3(x0 + s * step, y0, z0), v3(x0 + (s + 1) * step, y0, z0), v3(x0 + (s + 1) * step, y1, z1), v3(x0 + s * step, y1, z1), 1);
  };
  k.box(0, 0.95, 0.075, W - 0.16, 1.9, D - 0.75, canvas, 0.03);
  for (const s of [-1, 1]) {
    k.box(s * (W / 2 - 0.05), 0.95, 0, 0.1, 1.9, D - 0.06, canvas, 0.02);
    for (const z of [-zf + 0.06, zf - 0.06]) k.box(s * (W / 2 - 0.06), 0.95, z, 0.12, 1.9, 0.12, woodColor, 0.02);
  }
  k.box(0, 0.48, zf - 0.19, W - 0.1, 0.96, 0.34, canvas, 0.02);
  stripes(-W / 2 + 0.05, W / 2 - 0.05, 0.02, zf - 0.012, 0.94, zf - 0.012);
  k.box(0, 1.01, zf - 0.19, W, 0.1, 0.38, woodColor, 0.02);
  k.panel(-W * 0.14, 1.43, zf - 0.29, 1.4, 0.72, 'menu' + kind, 0, '#ffffff', k.sign);
  // カウンターの品物
  for (let n = 0; n < 3; n++) {
    const x = W * 0.2 + n * 0.3, z = zf - 0.19;
    if (name === 'たこ焼き') {
      k.bit(x, 1.09, z, 0.26, 0.05, 0.28, '#e8cf9a');
      for (const [dx, dz] of [[-0.06, -0.07], [0.06, -0.07], [-0.06, 0.07], [0.06, 0.07]]) k.deco.add(new THREE.IcosahedronGeometry(0.065, 0).translate(x + dx, 1.17, z + dz), '#a8642c');
    } else if (name === 'ポテト') {
      k.bit(x, 1.16, z, 0.2, 0.2, 0.12, '#c8344f');
      for (let j = 0; j < 4; j++) k.bit(x - 0.07 + j * 0.047, 1.3 + (j % 2) * 0.04, z, 0.035, 0.2, 0.05, '#f0c64a');
    } else k.cyl(x, 1.17, z, 0.1, 0.22, 'y', ['#fbf6e8', color, '#fbf6e8'][n], 8);
  }
  for (const s of [-1, 1]) k.panel(s * (W / 2 - 0.32), 0.48, zf + 0.012, 0.43, 0.9, 'call' + kind + (s > 0 ? 1 : 0), 0, '#ffffff', k.sign);
  // 切妻の布屋根
  k.solid.add(prism([[-zf, 1.88], [zf, 1.88], [zf, 2.12], [0, 2.58], [-zf, 2.12]], W - 0.02, 0.02), color);
  for (const s of [1, -1]) stripes(-s * (W / 2 - 0.03), s * (W / 2 - 0.03), 2.136, s * (zf + 0.004), 2.592, 0);
  for (const s of [1, -1]) {
    for (let n = 0; n < 16; n++) k.bit(-W / 2 + (n + 0.5) * W / 16, 1.86, s * (zf - 0.015), W / 16 - 0.02, 0.1, 0.02, n % 2 ? '#fbf3e2' : color);
    k.panel(0, 2.1, s * (zf + 0.02), 2.1, 0.48, 'shop' + kind, s > 0 ? 0 : PI, '#ffffff', k.sign);
  }
  // 裏の段ボールとクーラーボックス
  const zb = -zf + 0.2;
  for (const [x, y, w, h] of [[-1.35, 0.28, 0.8, 0.56], [-0.5, 0.24, 0.7, 0.48], [-1.25, 0.8, 0.62, 0.46], [1.45, 0.22, 0.6, 0.44]]) {
    k.box(x, y, zb, w, h, 0.36, '#bfa078', 0.02);
    k.bit(x, y, zb - 0.183, 0.12, h - 0.03, 0.008, '#d8c29a');
  }
  k.box(0.55, 0.25, zb, 0.86, 0.5, 0.36, '#4f9a72', 0.05);
  k.box(0.55, 0.55, zb, 0.9, 0.1, 0.38, '#f4f1ea', 0.03);
  k.panel(0.4, 1.3, -zf + 0.44, 1.3, 0.72, 'menu' + kind, PI, '#d8d2c4', k.sign);
}

// n 軒をくっつけて並べる。店は会場ごとに順番に割り当てる
function stalls(k, x, z, yaw, n) {
  for (let j = 0; j < n; j++) {
    const o = (j - (n - 1) / 2) * 4;
    k.place(x + Math.cos(yaw) * o, z - Math.sin(yaw) * o, yaw);
    k.shops = (k.shops ?? -1) + 1;
    booth(k, 4, 2, k.shops % SHOPS.length);
  }
  k.place(0, 0, 0);
}

// 立て看板。下が開いた脚ではなく、裾まで板で塞ぐ
function board(k, W, D, i) {
  const woodColor = '#9a7654', zf = D / 2, top = 2.45, topZ = 0.17;
  const zAt = (y) => zf - 0.03 - (zf - 0.03 - topZ) * y / top;
  k.solid.add(prism([[-zAt(0), 0], [zAt(0), 0], [topZ, top], [-topZ, top]], W - 0.24, 0.02), '#c2a27c');
  for (const s of [1, -1]) {
    const x = s * (W / 2 - 0.2), y0 = 0.36, y1 = 2.38;
    k.quad(v3(-x, y0, s * (zAt(y0) + 0.008)), v3(x, y0, s * (zAt(y0) + 0.008)), v3(x, y1, s * (zAt(y1) + 0.008)), v3(-x, y1, s * (zAt(y1) + 0.008)), '#ffffff', 'board' + (i % 2), k.sign);
    for (const y of [y0 - 0.03, y1 + 0.02]) k.bar(v3(-x, y, s * (zAt(y) + 0.02)), v3(x, y, s * (zAt(y) + 0.02)), 0.07, woodColor);
    for (const sx of [-1, 1]) {
      k.bar(v3(sx * (W / 2 - 0.17), y0, s * (zAt(y0) + 0.02)), v3(sx * (W / 2 - 0.17), y1, s * (zAt(y1) + 0.02)), 0.07, woodColor);
      // 支えの脚
      k.bar(v3(sx * (W / 2 - 0.06), 0, s * (zf - 0.05)), v3(sx * (W / 2 - 0.06), 2.3, s * 0.05), 0.09, woodColor);
    }
    k.bar(v3(-W / 2 + 0.2, 0.18, s * (zAt(0.18) + 0.012)), v3(W / 2 - 0.2, 0.18, s * (zAt(0.18) + 0.012)), 0.05, woodColor);
    for (const sx of [-1.2, 1.2]) k.box(sx, 0.09, s * (zf - 0.11), 0.5, 0.18, 0.2, '#d9d0b8', 0.07);
  }
  for (const sx of [-1, 1]) {
    k.box(sx * (W / 2 - 0.06), 1.3, 0, 0.12, 2.6, 0.14, woodColor, 0.02);
    k.bar(v3(sx * (W / 2 - 0.06), 0.55, -zAt(0.55)), v3(sx * (W / 2 - 0.06), 0.55, zAt(0.55)), 0.07, woodColor);
  }
}

// ---------- 会場の共通部分 ----------
// 内向きの壁。from から to へ(内側から見て左から右)、1枚あたり tile m で絵を繰り返す
function wall(k, from, to, y0, y1, region, tileW, tileH, color = '#ffffff', into = k.deco) {
  const d = to.clone().sub(from), len = d.length();
  d.normalize();
  const n = Math.ceil(len / tileW - 0.01), rows = Math.ceil((y1 - y0) / tileH - 0.01);
  for (let i = 0; i < n; i++) {
    const a = i * tileW, b = Math.min(len, a + tileW);
    for (let j = 0; j < rows; j++) {
      const lo = y0 + j * tileH, hi = Math.min(y1, lo + tileH);
      const p = (t, y) => v3(from.x + d.x * t, y, from.z + d.z * t);
      k.quad(p(a, lo), p(b, lo), p(b, hi), p(a, hi), color, region, into, [0, 0, (b - a) / tileW, (hi - lo) / tileH]);
    }
  }
}
function room(k, hx, hz, y0, y1, region, tileW, tileH, color, into) {
  const c = [v3(-hx, 0, hz), v3(hx, 0, hz), v3(hx, 0, -hz), v3(-hx, 0, -hz)];
  for (let i = 0; i < 4; i++) wall(k, c[(i + 1) % 4], c[i], y0, y1, region, tileW, tileH, color, into);
}
function flat(k, x0, x1, z0, z1, y, color, to = k.deco) {
  k.quad(v3(x0, y, z1), v3(x1, y, z1), v3(x1, y, z0), v3(x0, y, z0), color, null, to);
}
function ceiling(k, hx, hz, y, color) {
  k.quad(v3(-hx, y, -hz), v3(hx, y, -hz), v3(hx, y, hz), v3(-hx, y, hz), color);
}
// 壁に貼る板。side は 0:+x 1:-x 2:+z 3:-z の壁
function onWall(k, side, dist, along, y, w, h, region, to = k.deco, color = '#ffffff') {
  const [x, z, yaw] = [[dist, along, -PI / 2], [-dist, along, PI / 2], [along, dist, PI], [along, -dist, 0]][side];
  k.panel(x, y, z, w, h, region, yaw, color, to);
}

// 根元が明るく先で消える光の筋
function beam(mat, length, radius, color, strength) {
  const g = new THREE.ConeGeometry(radius, length, 12, 1, true).translate(0, -length / 2, 0);
  const p = g.attributes.position, c = new THREE.Color(color), col = [];
  for (let i = 0; i < p.count; i++) col.push(c.r, c.g, c.b, p.getY(i) > -0.1 ? strength : 0);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return new THREE.Mesh(g, mat);
}

function drumKit(k, x, y, z, yaw) {
  k.place(x, z, yaw, y);
  drums(k);
}
function drums(k) {
  const shell = '#8c3f7a', head = '#f1ece2';
  const drum = (dx, dy, dz, r, h, axis) => {
    k.cyl(dx, dy, dz, r, h, axis, shell, 12, k.solid);
    for (const s of [-1, 1]) k.cyl(dx + (axis === 'x' ? s * h / 2 : 0), dy + (axis === 'y' ? s * h / 2 : 0), dz + (axis === 'z' ? s * h / 2 : 0), r * 0.9, 0.03, axis, head, 12, k.deco);
  };
  // +z が客席。右利きの並びなので、客席から見て右にハイハット、左にフロアタム
  drum(0, 0.55, 0.35, 0.55, 0.6, 'z');
  k.panel(0, 0.55, 0.675, 0.96, 0.96, 'kick');
  drum(0.3, 1.27, 0.15, 0.25, 0.26, 'y');
  drum(-0.3, 1.27, 0.15, 0.25, 0.26, 'y');
  drum(0.62, 0.78, -0.35, 0.28, 0.18, 'y');
  tripod(k, 0.62, -0.35, 0.7);
  drum(-0.85, 0.5, -0.4, 0.36, 0.5, 'y');
  for (let i = 0; i < 3; i++) k.cyl(-0.85 + Math.cos(i * PI * 2 / 3) * 0.37, 0.25, -0.4 + Math.sin(i * PI * 2 / 3) * 0.37, 0.018, 0.5, 'y', metal, 5);
  for (const [x, z, h, tilt] of [[1.2, 0.2, 1.7, 0.2], [-1.25, 0.1, 1.6, -0.2], [1.15, -0.4, 1.1, 0]]) {
    tripod(k, x, z, h);
    k.shape(new THREE.CylinderGeometry(0.04, 0.4, 0.07, 12), gold, x, h, z, -0.15, 0, tilt);
  }
  // 椅子
  tripod(k, 0, -0.85, 0.55);
  k.cyl(0, 0.6, -0.85, 0.25, 0.12, 'y', dark, 12, k.solid);
}

// 人影の群れ。spots は [x, z, 向き, 足元の高さ]
function crowd(st, r, points, spots, colors, jump, speed, sway) {
  const person = new THREE.Shape();
  points.forEach(([x, y], i) => person[i ? 'lineTo' : 'moveTo'](x, y));
  const mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(person), st.mats.crowd, spots.length);
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  const seeds = spots.map(() => ({ phase: r() * 6.28, size: 0.95 + r() * 0.35 }));
  spots.forEach((s, i) => mesh.setColorAt(i, tint.set(colors[i % colors.length])));
  st.add(mesh);
  st.tick.push((t) => {
    spots.forEach(([x, z, yaw, y], i) => {
      const { phase, size } = seeds[i];
      dummy.position.set(x, y + Math.abs(Math.sin(t * speed + phase)) * jump - 0.15, z);
      dummy.rotation.set(0, yaw, Math.sin(t * 1.7 + phase) * sway);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

// ---------- 会場ごと ----------
const SCENES = {
  fes(k, st) {
    const { add, mats } = st, r = seeded(31);
    room(k, HX, HZ, 0, 1.5, 'wall', 4, 1.5);
    for (const [s, len] of [[1, HZ], [-1, HZ]]) for (let z = -len; z < len; z += 8) k.panel(s * (HX - 0.02), 1.54, z + 4, 8, 0.08, null, -s * PI / 2, '#6d5b86');

    // マイクは細いので当たり判定を持たない
    for (const s of [-1, 1]) for (const x of [-1, 1]) micStand(k, x, 2.2, s * 2.8, s < 0 ? 0 : PI);
    k.place(0, 0, 0);

    // 高いトラス屋根とライト
    const truss = '#5a5470';
    const girder = (a, b, size) => {
      const d = b.clone().sub(a), n = Math.round(d.length() / 3);
      for (const o of [0, size]) k.bar(a.clone().setY(a.y + o), b.clone().setY(b.y + o), 0.12, truss);
      for (let i = 0; i < n; i++) k.bar(a.clone().addScaledVector(d, i / n), a.clone().addScaledVector(d, (i + 1) / n).setY(a.y + size), 0.07, truss);
    };
    for (const sx of [-1, 1]) {
      for (const z of [-30, -10, 10, 30]) {
        for (const dx of [-0.35, 0.35]) k.bar(v3(sx * 21.8 + dx, 0, z), v3(sx * 21.8 + dx, 10.8, z), 0.16, truss);
        for (let y = 0; y < 10; y += 1.4) k.bar(v3(sx * 21.8 - 0.35, y, z), v3(sx * 21.8 + 0.35, y + 1.4, z), 0.07, truss);
      }
      girder(v3(sx * 21.8, 10, -30), v3(sx * 21.8, 10, 30), 0.8);
    }
    for (const z of [-30, 30]) girder(v3(-21.8, 10, z), v3(21.8, 10, z), 0.8);
    let n = 0;
    for (const sx of [-1, 1]) {
      for (const z of [-20, 0, 20]) {
        const x = sx * 21.8;
        k.box(x, 9.75, z, 0.5, 0.3, 0.5, dark, 0.06);
        k.shape(new THREE.CylinderGeometry(0.22, 0.34, 0.65, 10), '#3a3550', x - sx * 0.1, 9.35, z, 0, 0, -sx * 0.5);
        const color = ['#ffc2e4', '#d8c8ff', '#fff0c0'][n % 3];
        k.glow.add(new THREE.CircleGeometry(0.29, 10).rotateX(PI / 2).rotateZ(-sx * 0.5).translate(x - sx * 0.26, 9.05, z), color);
        // 空へ向かう筋
        const b = beam(mats.beam, 14, 2.2, color, 0.3);
        b.position.set(x, 10.9, z);
        add(b);
        const phase = n++ * 1.3;
        st.tick.push((t) => b.rotation.set(Math.sin(t * 0.4 + phase) * 0.35, 0, PI - sx * (0.25 + Math.sin(t * 0.55 + phase) * 0.25)));
      }
      for (const z of [-20, 0, 20]) {
        k.panel(sx * 21.6, 7, z + 4.5 * sx, 2.4, 4.8, 'banner', -sx * PI / 2);
        k.bar(v3(sx * 21.8, 9.5, z + 4.5 * sx - 1.3), v3(sx * 21.8, 9.5, z + 4.5 * sx + 1.3), 0.1, truss);
      }
    }
    // 三角の旗
    const flags = ['#ff7fb6', '#fff2a8', '#8fe0c0', '#c9a8ff', '#ffffff'];
    for (const z of [-18, -6, 6, 18]) {
      const n2 = 40;
      for (let i = 0; i < n2; i++) {
        const at = (t) => v3(-21.6 + t * 43.2, 10 - Math.sin(t * PI) * 1.4, z);
        const a = at(i / n2), b = at((i + 1) / n2), tip = a.clone().add(b).multiplyScalar(0.5);
        tip.y -= 0.7;
        const color = flags[i % flags.length];
        for (const [p, q] of [[a, b], [b, a]]) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute([p, tip, q].flatMap((v) => v.toArray()), 3));
          g.computeVertexNormals();
          k.glow.add(g, color);
        }
        k.bar(a, b, 0.025, truss);
      }
    }

    // 空
    const sky = new THREE.SphereGeometry(88, 24, 16);
    const p = sky.attributes.position, col = [];
    const stops = [[-1, '#c9a0c6'], [0.02, '#f7dcc0'], [0.12, '#f4bfd0'], [0.3, '#c9a7da'], [0.62, '#8f86c4'], [1, '#6f6db0']].map(([h, c]) => [h, new THREE.Color(c)]);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / 88, j = stops.findIndex((s) => s[0] >= h);
      if (j <= 0) c.copy(stops[0][1]);
      else c.lerpColors(stops[j - 1][1], stops[j][1], (h - stops[j - 1][0]) / (stops[j][0] - stops[j - 1][0]));
      col.push(c.r, c.g, c.b);
    }
    sky.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(new THREE.Mesh(sky, mats.sky));
    // 入道雲、山、街の影
    const far = createBuilder(k.atlas, false);
    const ringPanel = (a, dist, y, w, h, region, color) => {
      const x = Math.sin(a) * dist, z = Math.cos(a) * dist, yaw = a + PI;
      const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
      k.quad(v3(x - rx, y, z - rz), v3(x + rx, y, z + rz), v3(x + rx, y + h, z + rz), v3(x - rx, y + h, z - rz), color, region, far);
    };
    for (const [a, w, y] of [[0.15, 46, 6], [-0.9, 30, 10], [1.5, 34, 7], [2.6, 44, 5], [-2.3, 36, 8], [-1.6, 24, 16]]) ringPanel(a, 82, y, w, w * 0.58, 'cloud', '#ffffff');
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * PI * 2, x = Math.sin(a) * 76, z = Math.cos(a) * 76, h = 6 + r() * 9, w = 15 + r() * 8;
      const tx = Math.cos(a), tz = -Math.sin(a);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x + tx * w, -1, z + tz * w, x - tx * w, -1, z - tz * w, x, h, z], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
      g.computeVertexNormals();
      far.add(g, i % 2 ? '#8a7bb0' : '#9b86b8');
    }
    for (let i = 0; i < 70; i++) {
      const a = i / 70 * PI * 2 + r() * 0.05, h = 2 + r() * 6;
      ringPanel(a, 68 + r() * 3, -1, 2 + r() * 2.5, h, null, '#6f6096');
      if (h > 4) ringPanel(a, 67.8, h - 2.2, 0.5, 0.5, null, '#ffeaa8');
    }
    add(new THREE.Mesh(far.geometry(), mats.sky2));

    // テントと観覧車
    for (const [x, z, color] of [[-30, 40, '#f4f0f6'], [-21, 46, '#e7a6c6'], [29, 41, '#a9dcc8'], [34, 30, '#f4f0f6'], [-34, -30, '#a9dcc8'], [28, -42, '#e7a6c6'], [-20, -46, '#f4f0f6']]) {
      k.shape(new THREE.ConeGeometry(3.6, 2.4, 8), color, x, 3.9, z);
      k.shape(new THREE.CylinderGeometry(3.2, 3.2, 2.7, 8, 1, true), '#d8cbe0', x, 1.35, z, 0, 0, 0, k.deco);
      k.cyl(x, 5.3, z, 0.08, 0.6, 'y', truss, 5);
    }
    const wheel = createBuilder(k.atlas, false);
    wheel.add(new THREE.TorusGeometry(11, 0.22, 4, 40), '#efe6f4');
    wheel.add(new THREE.TorusGeometry(8, 0.14, 4, 32), '#efe6f4');
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * PI * 2;
      wheel.add(new THREE.BoxGeometry(0.14, 11, 0.14).translate(0, 5.5, 0).rotateZ(a), '#d9cde6');
      wheel.add(new THREE.CircleGeometry(0.85, 8).translate(Math.sin(a) * 11, Math.cos(a) * 11, 0.3), flags[i % 5]);
      wheel.add(new THREE.CircleGeometry(0.85, 8).rotateY(PI).translate(Math.sin(a) * 11, Math.cos(a) * 11, -0.3), flags[i % 5]);
    }
    const wheelMesh = new THREE.Mesh(wheel.geometry(), mats.basic);
    wheelMesh.position.set(17, 14, 62);
    add(wheelMesh);
    for (const s of [-1, 1]) k.bar(v3(17 + s * 6, 0, 62.6), v3(17, 14, 62.6), 0.35, '#b9a9cc');
    st.tick.push((t) => { wheelMesh.rotation.z = t * 0.07; });

    // 観客
    const spots = [];
    for (const s of [-1, 1]) {
      for (let row = 0; row < 4; row++) for (let x = -19; x <= 19; x += 1.15) spots.push([x + r() * 0.5, s * (27 + row * 2.4 + r()), s > 0 ? PI : 0, row * 0.3]);
      for (let row = 0; row < 2; row++) for (let z = -25; z <= 25; z += 1.3) spots.push([s * (23.6 + row * 2.2 + r()), z + r() * 0.6, -s * PI / 2, row * 0.3]);
    }
    const pts = [[-0.3, 0], [0.3, 0], [0.34, 0.95], [0.62, 1.55], [0.52, 1.64], [0.24, 1.2], [0.14, 1.22], [0.2, 1.4], [0.15, 1.6], [0, 1.66], [-0.15, 1.6], [-0.2, 1.4], [-0.14, 1.22], [-0.24, 1.2], [-0.52, 1.64], [-0.62, 1.55], [-0.34, 0.95]];
    crowd(st, r, pts, spots, ['#564674', '#66527f', '#4b426c', '#735a86'], 0.14, 3, 0.12);
  },

  house(k, st) {
    const { add, mats } = st, r = seeded(17);
    const HW = 21.5, HL = 34, TOP = 9;
    room(k, HX, HZ, 0, 1.5, 'wall', 3, 3);
    for (const s of [-1, 1]) {
      k.panel(s * (HX - 0.015), 1.53, 0, HZ * 2, 0.09, null, -s * PI / 2, '#8a6aa8');
      k.panel(0, 1.53, s * (HZ - 0.015), HX * 2, 0.09, null, s > 0 ? PI : 0, '#8a6aa8');
    }
    room(k, HW, HL, 0, TOP, 'wall', 4, 4, '#ffffff', k.glow); // 暗がりでもれんがが読めるよう、影を付けない
    ceiling(k, HW, HL, TOP, '#3a2c52');

    // ポスターとステッカー
    let n = 0;
    for (const side of [0, 1]) {
      for (let z = -26; z <= 26; z += 6.5) {
        for (let i = 0; i < 2; i++, n++) onWall(k, side, HW - 0.02 - i * 0.005, z + i * 1.5 + r() * 0.3, 3 + r() * 0.8, 1.35, 1.85, 'poster' + (n % 6));
      }
    }
    for (const s of [-1, 1]) for (let x = -12; x <= 12; x += 6) k.panel(x + r(), 0.8 + r() * 0.2, s * (HZ - 0.02), 0.66, 0.9, 'poster' + (n++ % 6), s > 0 ? PI : 0);
    for (let i = 0; i < 70; i++) {
      const side = i % 2;
      k.glow.add(new THREE.CircleGeometry(0.09 + r() * 0.09, 3 + (i % 5)).rotateY(side ? PI / 2 : -PI / 2).translate(side ? -HX + 0.02 + r() * 0.004 : HX - 0.02 - r() * 0.004, 0.35 + r() * 0.95, -HZ + r() * HZ * 2), ['#d8679f', '#a9cf5c', '#cdbf5e', '#8d74c0', '#bfb8cc'][i % 5]);
    }
    onWall(k, 2, HL - 0.4, -9, 5.6, 7.2, 3, 'neon', k.glow);
    for (const side of [0, 1]) onWall(k, side, HW - 0.05, side ? 3 : -3, 5.9, 4.8, 2, 'neon', k.glow);

    barCounter(k, r, HW, HL);

    // 青チーム側の舞台。奥に幕
    {
      const s = 1, yaw = PI;
      k.panel(0, 0.6, s * 29.4, HW * 2, 1.2, 'curtain', yaw);
      flat(k, -HW, HW, Math.min(s * 29.4, s * HL), Math.max(s * 29.4, s * HL), 1.2, '#5a4a68');
      for (let x = -14; x <= 14; x += 1.1) k.glow.add(new THREE.OctahedronGeometry(0.09).translate(x, 1.12, s * 29.35), '#fff3c8');
      for (let x = -HW; x < HW; x += 1) {
        const near = Math.abs(x + 0.5) > 7;
        const h = near ? 8 : 1.2;
        k.panel(x + 0.5, 7.9 - h / 2 + (near ? 0 : 0), s * (HL - 0.1 - (Math.round(x + 40) % 2) * 0.12), 1.02, h, 'curtain', yaw, '#c890c0', k.glow);
      }
      // 機材。x は客席から見て右、d は客席側への張り出し
      const put = (x, d, turn = 0, y = 1.2) => k.place(-s * x, s * (31.6 - d), yaw + turn, y);
      put(0, -0.7);
      k.box(0, 0.25, 0, 3.6, 0.5, 2.7, '#2c2438', 0.04);
      k.bit(0, 0.44, 1.36, 3.5, 0.05, 0.02, '#ff52b8', k.glow);
      put(0, -0.6, 0, 1.7); drums(k);
      put(-4.8, -1.2); stack(k, 3.8, 0.9);
      put(4, -1.2); bass(k, 1.7, 0.9);
      put(6.1, -1.1); combo(k, 1.8, 0.9);
      for (const x of [-14, 14]) { put(x, 0.4); tower(k, 1.9, 1.2); put(x * 0.86, 0.6); sub(k, 1.6, 1.2); }
      put(9, 0.5, 2.3); keyboard(k, 0.95, '#d8486a'); keyboard(k, 1.4, '#3f4f8c');
      for (const [x, d, color, isBass] of [[-8, -0.6, '#e05a8a', false], [-9.1, -0.4, '#e9d9a0', false], [2.4, 0.5, '#3fa891', true]]) {
        put(x, d); tripod(k, 0, -0.12, 0.7);
        hangingGuitar(k, -s * x, 1.95, s * (31.6 - d), yaw, color, isBass, false);
      }
      for (const x of [-4.8, 0, 4.6]) micStand(k, -s * x, 1.2, s * 30.6, yaw + PI);
      for (const x of [-4.8, 0, 4.6, 8.6]) { put(x, 1.7, PI); monitor(k, 1.3, 0.8); }
      k.place(0, 0, 0);
      // 舞台の照明
      for (const y of [6.7, 7.2]) k.bar(v3(-15, y, s * 32.6), v3(15, y, s * 32.6), 0.09, '#6c5e8c');
      for (let x = -14, i = 0; x <= 14; x += 2, i++) {
        const dir = v3((i % 2 ? 0.3 : -0.3), -1, -s * 0.35).normalize(), color = STAGE_LIGHTS[i % 4];
        k.bar(v3(x, 6.7, s * 32.6), v3(x + 1, 7.2, s * 32.6), 0.05, '#57496f');
        st.lamps.push({ at: parLight(k, v3(x, 6.65, s * 32.6), dir, color), dir, color, len: 4.8, wide: 1 });
      }
    }

    // 配管と照明バー
    for (const [x, rad, color] of [[-19, 0.32, '#5a5270'], [-17.8, 0.14, '#7a5a78'], [18.6, 0.4, '#4c5a66']]) {
      k.cyl(x, 8.45, 0, rad, HL * 2 - 0.2, 'z', color, 10);
      for (let z = -30; z <= 30; z += 10) k.cyl(x, 8.45, z, rad + 0.05, 0.3, 'z', '#2b2438', 10);
    }
    const colors = STAGE_LIGHTS;
    n = 0;
    for (const z of [-27, -15, -3, 9, 21]) {
      k.bar(v3(-HW, 8.1, z), v3(HW, 8.1, z), 0.14, '#4a4260');
      for (const x of [-12, -4, 4, 12]) {
        const color = colors[n % 4], lx = x + (n % 2) * 1.2;
        k.bit(lx, 7.95, z, 0.12, 0.24, 0.12, dark);
        k.shape(new THREE.CylinderGeometry(0.2, 0.28, 0.45, 8), '#2a2436', lx, 7.72, z);
        k.glow.add(new THREE.CircleGeometry(0.26, 10).rotateX(PI / 2).translate(lx, 7.49, z), color);
        if ((n + Math.floor(n / 4)) % 2 === 0) {
          const b = beam(mats.beam, 7.4, 1.5, color, 0.2);
          b.position.set(lx, 7.5, z);
          add(b);
          const phase = n * 0.9;
          st.tick.push((t) => b.rotation.set(Math.sin(t * 0.7 + phase) * 0.3, 0, Math.cos(t * 0.5 + phase) * 0.35));
        }
        n++;
      }
    }

    // 天井のトラスと、動かない光の筋(1つにまとめて描画回数を増やさない)
    const truss = (a, b) => {
      const d = b.clone().sub(a), len = d.length(), n2 = Math.round(len / 1.6);
      for (const dy of [0, 0.6]) k.bar(a.clone().setY(a.y + dy), b.clone().setY(b.y + dy), 0.11, '#6c5e8c');
      for (let i = 0; i < n2; i++) k.bar(a.clone().addScaledVector(d, (i + i % 2) / n2), a.clone().addScaledVector(d, (i + 1 - i % 2) / n2).setY(a.y + 0.6), 0.06, '#57496f');
    };
    for (const x of [-8, 8, -16, 16]) truss(v3(x, 8.15, -HL), v3(x, 8.15, HL));
    const rays = createBuilder(k.atlas, false);
    [-21, -9, 3, 15, 27].forEach((z, i) => {
      truss(v3(-HW, 8.15, z), v3(HW, 8.15, z));
      [-16, -8, 0, 8, 16].forEach((x, j) => {
        const color = colors[(i + j * 3) % 4];
        k.shape(new THREE.CylinderGeometry(0.17, 0.25, 0.42, 8), '#3a3250', x, 7.85, z);
        k.glow.add(new THREE.CircleGeometry(0.23, 8).rotateX(PI / 2).translate(x, 7.63, z), color);
        if ((i + j) % 2) return;
        const g = new THREE.ConeGeometry(1.1, 4, 10, 1, true).translate(0, -2, 0).toNonIndexed();
        const p = g.attributes.position, alphas = [];
        for (let v = 0; v < p.count; v++) alphas.push(p.getY(v) > -0.1 ? 0.16 : 0);
        g.rotateZ((j - 2) * 0.16).rotateX(i % 2 ? 0.22 : -0.22).translate(x, 7.62, z);
        rays.add(g, color, null, alphas);
      });
    });
    // 足場の裏の照明。光の筋は上のものと一緒にまとめる
    st.lamps.forEach(({ at, dir, len, wide, lens, color: own }, i) => {
      const color = own ?? colors[i % 4];
      if (lens) k.glow.add(new THREE.CircleGeometry(0.12, 8).rotateX(PI / 2).translate(at.x, at.y, at.z), color);
      const g = new THREE.ConeGeometry(wide, len, 8, 1, true).translate(0, -len / 2, 0).toNonIndexed();
      const p = g.attributes.position, alphas = [];
      for (let v = 0; v < p.count; v++) alphas.push(p.getY(v) > -0.1 ? 0.14 : 0);
      rays.add(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, dir)).translate(at.x, at.y, at.z), color, null, alphas);
    });
    // 渡り廊下の下で首を振るムービングライト
    [[-7.5, -1.7], [7.5, 1.7], [-1.5, 1.7], [1.5, -1.7]].forEach(([x, z], i) => {
      k.box(x, 2.52, z, 0.34, 0.14, 0.26, '#1c1826', 0.03);
      for (const dx of [-0.17, 0.17]) k.bit(x + dx, 2.3, z, 0.05, 0.36, 0.14, '#3a3250');
      k.shape(new THREE.SphereGeometry(0.14, 8, 6), '#1c1826', x, 2.2, z);
      const b = beam(mats.beam, 2.2, 0.55, colors[i], 0.4);
      b.position.set(x, 2.2, z);
      add(b);
      st.tick.push((t) => b.rotation.set(Math.sin(t * 1.1 + i * 1.7) * 0.6, 0, Math.cos(t * 0.8 + i * 2.1) * 0.6));
    });
    add(new THREE.Mesh(rays.geometry(true), mats.beam));

    // ミラーボール
    const ball = new THREE.IcosahedronGeometry(0.72, 2);
    const col = [];
    for (let i = 0; i < ball.attributes.position.count / 3; i++) {
      const c = new THREE.Color(['#e9e6ff', '#8f86b8', '#c7b9ee', '#ffffff', '#6e668f'][Math.floor(r() * 5)]);
      for (let j = 0; j < 3; j++) col.push(c.r, c.g, c.b);
    }
    ball.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const ballMesh = new THREE.Mesh(ball, mats.ball);
    ballMesh.position.set(0, 8.3, 0);
    add(ballMesh);
    k.bar(v3(0, 8.95, 0), v3(0, TOP, 0), 0.05, metal);

    const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.13, 6), mats.dots, 90);
    const dirs = Array.from({ length: 90 }, () => ({ a: r() * PI * 2, e: -0.22 + r() * 0.55 }));
    const dummy = new THREE.Object3D(), tint = new THREE.Color();
    dirs.forEach((d, i) => dots.setColorAt(i, tint.set(['#ffffff', '#ff9ad8', '#d6ff9a', '#fff3a0'][i % 4])));
    dots.frustumCulled = false;
    add(dots);
    st.tick.push((t) => {
      ballMesh.rotation.y = t * 0.35;
      dirs.forEach(({ a, e }, i) => {
        const x = Math.sin(a + t * 0.25), z = Math.cos(a + t * 0.25), y = Math.tan(e);
        // 玉から出た光が当たる壁か天井を求める
        const tx = (HW - 0.08) / Math.abs(x), tz = (HL - 0.2) / Math.abs(z), ty = y > 0 ? (TOP - 0.05 - 8.3) / y : (8.3 - 0.4) / -y;
        const d = Math.min(tx, tz, ty);
        dummy.position.set(x * d, 8.3 + y * d, z * d);
        dummy.rotation.set(d === ty ? (y > 0 ? PI / 2 : -PI / 2) : 0, d === tx ? (x > 0 ? -PI / 2 : PI / 2) : d === tz && z > 0 ? PI : 0, 0);
        dummy.updateMatrix();
        dots.setMatrixAt(i, dummy.matrix);
      });
      dots.instanceMatrix.needsUpdate = true;
    });
  },

  studio(k, st) {
    const { add, mats } = st, r = seeded(23);
    const HW = 21.5, HL = 30, TOP = 9;
    room(k, HX, HZ, 0, 1.1, 'wall', 2, 2);
    for (const s of [-1, 1]) {
      k.panel(s * (HX - 0.015), 1.13, 0, HZ * 2, 0.1, null, -s * PI / 2, '#8a6a50');
      k.panel(0, 1.13, s * (HZ - 0.015), HX * 2, 0.1, null, s > 0 ? PI : 0, '#8a6a50');
    }
    room(k, HW, HL, 0, TOP, 'wall', 3, 3, '#c6a890');
    ceiling(k, HW, HL, TOP, '#fffaf0');
    for (let x = -14; x <= 14; x += 7) {
      for (let z = -24; z <= 24; z += 8) {
        k.glow.add(new THREE.CircleGeometry(0.75, 16).rotateX(PI / 2).translate(x, TOP - 0.03, z), '#fffaf0');
        k.shape(new THREE.TorusGeometry(0.78, 0.09, 5, 16), '#b7aa98', x, TOP - 0.06, z, PI / 2, 0, 0, k.deco);
      }
    }
    for (const x of [-10.5, 0, 10.5]) k.box(x, TOP - 0.2, 0, 0.4, 0.35, HL * 2 - 0.1, '#dcb890', 0.05);

    // 部屋の角のスピーカーと、録音ブースの録音中ランプ
    for (const s of [-1, 1]) {
      for (const [x0, x1, z0, z1] of [[-12, -5.5, -16, -9.5], [5, 12, -14.5, -8.5]]) {
        for (const x of [x0 + 0.35, x1 - 0.35]) for (const z of [z0 + 0.35, z1 - 0.35]) cornerSpeaker(k, s * x, s * z, s * (x0 + x1) / 2, s * (z0 + z1) / 2);
      }
      for (const x of [-4.15, 4.15]) cornerSpeaker(k, x, s * 4.15, 0, 0);
      k.panel(s * 4.55, 3.55, s * -5.04, 0.8, 0.36, 'rec', s > 0 ? PI : 0, '#ffffff', k.glow);
    }

    // 左右の壁: 窓と吸音材と楽器
    for (const side of [0, 1]) {
      for (const z of [-20, -4, 12]) {
        onWall(k, side, HW - 0.04, z, 4.4, 5.2, 4.2, 'window', k.glow);
        const x = (side ? -1 : 1) * (HW - 0.09);
        for (const dz of [-2.65, 0, 2.65]) k.bit(x, 4.4, z + dz, 0.12, 4.4, 0.14, '#fdf8ee');
        for (const y of [2.25, 4.4, 6.55]) k.bit(x, y, z, 0.14, 0.14, 5.5, '#fdf8ee');
        // 差し込む光
        const s = side ? -1 : 1;
        const g = new THREE.BufferGeometry();
        const a = v3(x, 6.4, z - 2.4), b = v3(x, 6.4, z + 2.4), c = v3(s * 16.3, 0.2, z + 4.4), d = v3(s * 16.3, 0.2, z - 0.4);
        g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((v) => v.toArray()), 3));
        const warm = new THREE.Color('#fff0c0');
        g.setAttribute('color', new THREE.Float32BufferAttribute([0.18, 0.18, 0, 0.18, 0, 0].flatMap((al) => [warm.r, warm.g, warm.b, al]), 4));
        const ray = new THREE.Mesh(g, mats.ray);
        add(ray);
      }
      for (const z of [-12, 4, 20]) {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) onWall(k, side, HW - 0.03, z + (i - 1) * 1.5, 5.3 + j * 1.5, 1.4, 1.4, 'foam');
        for (let i = -1; i <= 1; i++) hangingGuitar(k, (side ? -1 : 1) * (HW - 0.12), 3.1, z + i * 1.5, side ? PI / 2 : -PI / 2, ['#e05a8a', '#3fa891', '#e9d9a0', '#7a5ac0', '#c94a4a', '#f2f0e8'][Math.floor(r() * 6)], r() > 0.6);
      }
    }
    // 前後の壁: 調整室の窓と録音中ランプ
    for (const s of [-1, 1]) {
      const side = s > 0 ? 2 : 3, yaw = s > 0 ? PI : 0;
      onWall(k, side, HL - 0.04, 0, 3.6, 12, 3.6, 'control', k.glow);
      const z = s * (HL - 0.1);
      for (const x of [-6.1, -2, 2, 6.1]) k.bit(x, 3.6, z, 0.2, 3.8, 0.16, '#6e5848');
      for (const y of [1.75, 5.45]) k.bit(0, y, z, 12.4, 0.22, 0.18, '#6e5848');
      k.box(0, 6.4, s * (HL - 0.15), 2.3, 1.1, 0.2, '#4a3a44', 0.08);
      onWall(k, side, HL - 0.27, 0, 6.4, 2, 0.9, 'rec', k.glow);
      for (const x of [-13.5, -10, 10, 13.5]) for (let j = 0; j < 3; j++) onWall(k, side, HL - 0.03, x, 3 + j * 1.5, 1.4, 1.4, 'foam');

      // 場外に置く楽器と植物
      drumKit(k, -11 * s, 0, s * 29.2, yaw);
      k.place(10 * s, s * 29.3, yaw);
      keyboard(k, 0.95, '#d8486a');
      for (const x of [-5, -3, 4, 6]) {
        k.place(x, s * 29.3, yaw);
        k.cyl(0, 0.6, 0, 0.03, 1.2, 'y', dark, 5);
        for (let i = 0; i < 3; i++) k.bar(v3(0, 0.25, 0), v3(Math.sin(i * 2.1) * 0.35, 0, Math.cos(i * 2.1) * 0.35), 0.04, dark);
        k.shape(new THREE.BoxGeometry(0.7, 0.5, 0.04), '#3a3644', 0, 1.35, 0, -0.3, 0, 0);
        k.shape(new THREE.BoxGeometry(0.56, 0.38, 0.01), '#fbf8ee', 0, 1.36, 0.035, -0.3, 0, 0, k.deco);
      }
      k.place(0, 0, 0);
    }
    for (const [x, z] of [[-20.3, -28.5], [20.3, -28.5], [-20.3, 28.5], [20.3, 28.5], [-20.3, -12], [20.3, 4], [-20.3, 20]]) {
      k.shape(new THREE.CylinderGeometry(0.65, 0.45, 0.9, 10), '#b96a78', x, 0.45, z);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4, h = 1.2 + r() * 1.6, rad = 0.2 + r() * 0.65;
        const leaf = new THREE.OctahedronGeometry(0.55).scale(0.6, 0.14, 1.1);
        k.shape(leaf, ['#4f9a68', '#68b477', '#3f8262'][i % 3], x + Math.sin(a) * rad, h, z + Math.cos(a) * rad, 0.5 - r() * 0.9, a, 0);
      }
      k.cyl(x, 1.4, z, 0.07, 1.4, 'y', '#6e5848', 5);
    }
  },
  // -z が西の食堂、+z が東の図書館、+x が北。建物は正面を +z にした座標で作って置く
  campus(k, st) {
    const { add, mats } = st, r = seeded(61);
    const white = '#e9e7e1', grey = '#b9bcbf', trunk = '#7a5f50', frameWhite = '#f3f4f2';
    const place = (x, z, yaw, build) => { k.place(x, z, yaw); build(); k.place(0, 0, 0); };
    const block = (x0, x1, y0, y1, z0, z1, color) => k.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color, 0.05);
    // 正面(z)と左右の端の面
    const front = (x0, x1, z, y0, y1, region, tileW, tileH = y1 - y0) => wall(k, v3(x0, 0, z), v3(x1, 0, z), y0, y1, region, tileW, tileH, '#ffffff', k.sign);
    const ends = (x0, x1, z0, z1, y0, y1, region, tileW, tileH = y1 - y0) => {
      wall(k, v3(x0, 0, z0), v3(x0, 0, z1), y0, y1, region, tileW, tileH, '#ffffff', k.sign);
      wall(k, v3(x1, 0, z1), v3(x1, 0, z0), y0, y1, region, tileW, tileH, '#ffffff', k.sign);
    };
    const lawn = (x0, x1, z0, z1) => flat(k, x0, x1, z0, z1, -0.012, '#8cac6c');

    // 外周の生け垣と石の縁。場外のカメラをふさがないよう、内向きの面だけ
    room(k, HX, HZ, 0, 1.15, 'hedge', 3.45, 1.15, '#ffffff', k.sign);

    // 西: 食堂。左はガラス張りの2階建てと屋上テラス、右は灰色のタイルの棟
    place(2.5, -31, 0, () => {
      const L = -18, R = 4, F = 3.6, T = F * 2;
      for (const y of [0, F]) {
        k.panel((L + R) / 2, y + F / 2, -4.5, R - L, F, null, 0, y ? '#97a09c' : '#8a7f74');
        flat(k, L, R, -4.5, 0, y + 0.02, '#c9b190');
        for (let x = L + 1.6; x < R; x += 3.2) {
          k.glow.add(new THREE.OctahedronGeometry(0.22).scale(1.3, 0.5, 1.3).translate(x, y + 3, -1.6), '#ffe9a8');
          k.bit(x, y + 0.74, -1.5, 1.3, 0.09, 0.8, '#f3efe4');
          k.bit(x, y + 0.37, -1.5, 0.1, 0.72, 0.1, '#4a3a34');
          for (const e of [-1, 1]) {
            k.bit(x + e * 0.9, y + 0.44, -1.5, 0.42, 0.1, 0.42, '#d8643c');
            k.bit(x + e * 1.1, y + 0.75, -1.5, 0.06, 0.58, 0.42, '#d8643c');
          }
        }
        // すりガラスの面と、中が見える面を混ぜる
        for (const [i, from, to] of [[1, 1.2, 3.4], [2, 0.2, 3.4], [5, 1.2, 3.4], [6, 0.2, 3.4], [8, 2.3, 3.4]]) {
          const x = L + ((i + (y ? 2 : 0)) % 10 + 0.5) * 2.2;
          k.panel(x, y + (from + to) / 2, -0.06, 2.2, to - from, null, 0, '#c4dcd9');
        }
        for (const h of [1.2, 2.3]) k.bit((L + R) / 2, y + h, 0, R - L, 0.08, 0.1, frameWhite);
        for (const h of [1.2, 2.3]) k.bit(L, y + h, -2.25, 0.1, 0.08, 4.5, frameWhite);
      }
      for (let i = 0; i <= 10; i++) k.bit(L + i * 2.2, F, 0, 0.12, T, 0.14, frameWhite);
      for (const z of [-4.5, -2.25]) k.bit(L, F, z, 0.14, T, 0.12, frameWhite);
      block(L, R, 0, T, -7, -4.6, '#c9cbcc');
      block(L - 0.2, R + 0.1, F - 0.18, F + 0.14, -7, 0.4, frameWhite);
      block(L - 0.3, R + 0.1, T - 0.3, T, -7, 0.5, frameWhite);

      // 屋上テラスと、白い骨組みの屋根。前は斜めに立ち上がり、上は奥へ続く
      const X0 = L - 0.6, n = 11, w = (R - X0) / n;
      const pts = [[T + 0.25, 0.2], [T + 1.6, -0.5], [T + 2.9, -1.2], [T + 2.75, -4], [T + 2.6, -6.8]];
      const at = (i, j) => v3(X0 + i * w, ...pts[j]);
      for (let j = 0; j < pts.length; j++) k.bar(at(0, j), at(n, j), j === 2 ? 0.16 : 0.11, frameWhite);
      for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < n; i++) {
        k.bar(at(i, j), at(i + 1, j + 1), 0.09, frameWhite);
        k.bar(at(i + 1, j), at(i, j + 1), 0.09, frameWhite);
      }
      for (const i of [0, n]) for (let j = 0; j < pts.length - 1; j++) k.bar(at(i, j), at(i, j + 1), 0.13, frameWhite);
      for (let i = 0; i <= n; i += 2.75) k.bar(v3(X0 + i * w, T, -6.7), v3(X0 + i * w, T + 2.6, -6.7), 0.13, frameWhite);
      for (let x = L + 2.5; x < R; x += 4) {
        k.cyl(x, T + 0.72, -2.6, 0.6, 0.08, 'y', '#fbf8ee', 8);
        k.bit(x, T + 0.36, -2.6, 0.1, 0.7, 0.1, '#77797f');
        for (const e of [-1, 1]) k.bit(x + e * 0.95, T + 0.4, -2.6, 0.42, 0.75, 0.42, '#d23c4c');
      }

      // 右の棟。端は手前へ張り出す
      block(R, 13.5, 0, 8.2, -7, -0.6, '#c3c5c8');
      block(13.5, 18, 0, 9.6, -7, 2.4, '#c3c5c8');
      front(R + 0.05, 13.5, -0.56, 0, 8.2, 'tile', 3.2, 2.05);
      front(13.5, 18, 2.44, 0, 9.6, 'tile', 2.25, 1.6);
      ends(13.46, 18.04, -7, 2.4, 0, 9.6, 'tile', 2.35, 1.6);
      for (const [y0, y1] of [[0.9, 2.7], [4.5, 6.4]]) {
        const h = y1 - y0;
        k.panel(8.8, y0 + h / 2, -0.5, 7, h, null, 0, '#6b7c83');
        for (let i = 0; i <= 7; i++) k.bit(5.3 + i, y0 + h / 2, -0.46, 0.09, h, 0.08, frameWhite);
        for (const y of [y0, y0 + h / 2, y1]) k.bit(8.8, y, -0.46, 7.09, 0.09, 0.08, frameWhite);
      }
      k.panel(15.75, 6, 2.5, 3, 1.3, 'winband', 0, '#ffffff', k.sign);
      k.panel(15.75, 1.4, 2.5, 2.6, 2.8, null, 0, '#5b4a42');
      block(13.9, 17.6, 3, 3.2, 2.4, 3.8, frameWhite);

      // 外の席と青い日傘
      for (const x of [-13, -7.5, -2, 6.5]) {
        k.bit(x, 0.74, 2.2, 1.7, 0.09, 0.8, '#a86a4c');
        for (const e of [-1, 1]) k.bit(x, 0.44, 2.2 + e * 0.8, 1.7, 0.08, 0.3, '#a86a4c');
        k.bit(x, 1.3, 2.2, 0.07, 2.6, 0.07, '#e6e8ea');
        k.shape(new THREE.ConeGeometry(1.35, 0.55, 8), '#2f55b0', x, 2.55, 2.2);
      }
      for (const [x, size] of [[-16.6, 1], [-10.3, 0.8], [-4.8, 0.9], [3, 0.8], [10.5, 1]]) k.shape(new THREE.IcosahedronGeometry(size, 1).scale(1.2, 0.85, 1), '#6f9a4c', x, size * 0.6, 1.5);
    });
    // 屋上テラスの南端からラーニングスクエアの3階へ渡る連絡橋
    for (const [x0, x1, z0, z1] of [[-24.5, -15.6, -33.2, -31.8], [-24.5, -23.1, -31.8, -23.1]]) {
      block(x0, x1, 6.85, 7.2, z0, z1, '#d2d4d2');
      const along = x1 - x0 > z1 - z0;
      for (const s of [0, 1]) {
        const a = v3(along ? x0 : s ? x1 : x0, 8.25, along ? (s ? z1 : z0) : z0), b = v3(along ? x1 : a.x, 8.25, along ? a.z : z1);
        k.bar(a, b, 0.09, frameWhite);
        for (let i = 0; i <= 6; i++) { const p = a.clone().lerp(b, i / 6); k.bar(v3(p.x, 7.2, p.z), p, 0.06, '#8c9094'); }
      }
    }
    for (const [x, z] of [[-19.5, -32.5], [-23.8, -32.5], [-23.8, -27.5]]) k.cyl(x, 3.42, z, 0.18, 6.85, 'y', '#c6c8c9', 8, k.solid);

    // 南の西側: ラーニングスクエア。斜めに重なるテラス、外部階段、木の箱
    place(-21.5, -13.5, PI / 2, () => {
      for (let j = 0; j < 4; j++) {
        const y = 3.6 * (j + 1), x0 = -10.5 + j * 1.9, x1 = 10.5 - j * 0.7, z = -j * 1.4;
        block(x0, x1, y - 0.4, y, -10, z + 0.4, '#aaadb0');
        front(x0 + 0.5, x1 - 0.5, z - 1.5, y - 3.6, y - 0.4, 'glass', 4);
        ends(x0 + 0.5, x1 - 0.5, -10, z - 1.5, y - 3.6, y - 0.4, 'glass', 4);
        block(x0 + 0.6, x1 - 0.6, y - 3.6, y - 0.4, -10, z - 1.6, '#d5d6d3');
        k.bar(v3(x0, y + 1, z + 0.3), v3(x1, y + 1, z + 0.3), 0.08, frameWhite);
        for (let x = x0; x <= x1; x += 2.4) k.bar(v3(x, y, z + 0.3), v3(x, y + 1, z + 0.3), 0.06, '#8c9094');
      }
      for (const [x, y, z, w] of [[5.5, 5.3, -0.6, 4.5], [-2.5, 8.9, -2, 3.6], [4.5, 12.5, -3.4, 4]]) {
        block(x - w / 2, x + w / 2, y - 1.6, y + 1.1, z - 2, z, '#8f755f');
        front(x - w / 2, x + w / 2, z + 0.02, y - 1.6, y + 1.1, 'wood', 1.2);
        front(x - w * 0.3, x + w * 0.3, z + 0.04, y - 0.9, y + 0.5, 'winband', w * 0.6);
      }
      for (const [xa, xb, ya, z] of [[-8.5, -1.5, 0, 0.7], [-0.5, 6.5, 3.6, -0.5]]) {
        const yb = ya + 3.6;
        k.solid.add(prism([[xa, ya - 0.15], [xb, yb - 0.45], [xb, yb], [xa, ya + 0.15]], 1.2, 0.04).rotateY(PI / 2).translate(0, 0, z), '#c6c8c9');
        for (let i = 0; i < 14; i++) k.bit(xa + (i + 0.5) * (xb - xa) / 14, ya + (i + 1) * 3.6 / 14, z + 0.61, (xb - xa) / 15, 0.1, 0.06, '#77797f');
        k.bar(v3(xa, ya + 1.1, z + 0.62), v3(xb, yb + 1, z + 0.62), 0.09, frameWhite);
        for (let i = 0; i <= 4; i++) { const t = i / 4; k.bar(v3(xa + (xb - xa) * t, ya + 3.6 * t, z + 0.62), v3(xa + (xb - xa) * t, ya + 1.1 + 3.5 * t, z + 0.62), 0.06, '#8c9094'); }
      }
      // ウッドデッキと赤い椅子の席
      flat(k, -10.5, 10.5, -1.5, 4.8, -0.006, '#b49c80');
      for (let z = -1.2; z < 4.8; z += 0.55) flat(k, -10.5, 10.5, z, z + 0.04, -0.002, '#8f7a64');
      for (const x of [-7.5, -3, 3.5, 8]) {
        k.cyl(x, 0.74, 2.6, 0.55, 0.06, 'y', '#fbf8ee', 10, k.solid);
        k.cyl(x, 0.37, 2.6, 0.05, 0.72, 'y', '#77797f', 6);
        for (const s of [-1, 1]) {
          k.box(x + s * 0.85, 0.46, 2.6, 0.45, 0.09, 0.45, '#d23c4c', 0.02);
          k.bit(x + s * 1.05, 0.76, 2.6, 0.07, 0.55, 0.45, '#d23c4c');
          k.bit(x + s * 0.85, 0.22, 2.6, 0.06, 0.42, 0.06, '#77797f');
        }
      }
    });

    // 南の東側: メディア棟。柱に浮くガラスと灰色の箱
    place(-22, 5.5, PI / 2, () => {
      for (let x = -8; x <= 8; x += 4) k.cyl(x, 2.3, -0.4, 0.2, 4.6, 'y', '#e8eaea', 8, k.solid);
      front(-8, 8, -3, 0, 4.6, 'glass', 4);
      block(-8, 8, 0, 4.6, -9, -3.1, '#8c9296');
      block(-8.4, 8.4, 4.6, 14.2, -9, -0.08, grey);
      front(-8.5, 8.5, 0, 4.6, 14.2, 'glass', 3.4, 3.2);
      ends(-8.5, 8.5, -9, 0, 4.6, 14.2, 'glass', 4.5, 3.2);
      for (const y of [4.6, 7.8, 11, 14.3]) block(-8.7, 8.7, y - 0.12, y + 0.12, -9, 0.25, frameWhite);
      block(-1, 6.5, 8.4, 12, -2.5, 0.9, '#a7abb0');
      front(-0.2, 5.7, 0.91, 9.6, 11, 'winband', 3);
      block(-8.9, 8.9, 14.6, 14.95, -9.5, 0.6, '#e8eae9');
    });

    // 北の東側: 第一校舎。窓の帯6段、1階は吹き抜け、丸い塔屋は西寄り
    place(21.5, 9, -PI / 2, () => {
      k.panel(0, 1.8, -2.4, 18, 3.6, null, 0, '#56646c');
      for (let x = -7.2; x <= 7.3; x += 3.6) k.panel(x, 1.5, -2.35, 2.4, 2.6, 'winband', 0, '#ffffff', k.sign);
      for (let x = -8.7; x <= 8.8; x += 3.48) k.box(x, 1.8, -0.35, 0.55, 3.6, 0.55, white, 0.08);
      block(-9, 9, 3.6, 19.8, -8, -0.35, '#d9d7d2');
      for (let j = 0; j < 6; j++) {
        const y = 3.6 + j * 2.7;
        block(-9.2, 9.2, y, y + 1.15, -0.5, 0.3, white);
        front(-9, 9, -0.32, y + 1.15, y + 2.7, 'winband', 4.5);
        ends(-9.01, 9.01, -8, -0.4, y + 1.15, y + 2.7, 'winband', 4.5);
      }
      block(-9.4, 9.4, 19.8, 20.7, -8.4, 0.5, white);
      for (const x of [-9, 0, 9]) k.bit(x, 11.7, 0.32, 0.4, 16.2, 0.2, '#f4f3ef');
      k.shape(new THREE.CylinderGeometry(3, 3, 4.8, 20), white, -5.5, 23.1, -3.5);
      k.shape(new THREE.CylinderGeometry(3.05, 3.05, 1.4, 20, 1, true), '#64808a', -5.5, 23.7, -3.5, 0, 0, 0, k.deco);
      k.shape(new THREE.CylinderGeometry(3.6, 3.6, 0.4, 20), white, -5.5, 25.7, -3.5);
      for (let i = 0; i < 18; i++) k.bit(-5.5 + Math.sin(i * PI / 9) * 3.08, 23.7, -3.5 + Math.cos(i * PI / 9) * 3.08, 0.12, 1.4, 0.12, white);
      k.panel(0, 9.4, 0.45, 11.2, 2.4, 'fest', 0, '#ffffff', k.sign);
    });
    lawn(18, 34, 18.5, 29);
    block(34, 44, 0, 9, 20, 36, '#f0efea');
    for (const y of [1.6, 4.4, 7.2]) place(34, 28, -PI / 2, () => front(-7.5, 7.5, 0.06, y, y + 1.3, 'winband', 4));

    // 北の西側: 厚生会館。1階が売店、2階が書店。白い柱と深い軒
    place(22, -19, -PI / 2, () => {
      block(-7, 7, 0, 6.6, -8, -0.5, '#ece9e2');
      front(-6.8, 6.8, -0.48, 0.2, 2.9, 'glass', 3.3);
      front(-6.8, 6.8, -0.48, 5, 6.3, 'winband', 4.4);
      ends(-7.01, 7.01, -8, -0.6, 5, 6.3, 'winband', 4);
      for (const x of [-7, -3.5, 0, 7]) k.box(x, 3.3, -0.2, 0.6, 6.6, 0.6, '#f6f4ee', 0.06);
      // 左の3柱間は緑と青の帯、右の柱間に店の看板
      block(-7, 0, 3.1, 4.3, -0.5, 0.14, '#fbfbf8');
      block(-7, 0, 4, 4.3, -0.5, 0.18, '#3f9a5c');
      block(-7, 0, 3.1, 3.25, -0.5, 0.18, '#3a78b8');
      k.box(3.5, 3.85, 0.1, 6.5, 1.5, 0.5, '#fbfbfd', 0.1);
      k.panel(3.5, 3.85, 0.38, 6.2, 1.33, 'mart', 0, '#ffffff', k.sign);
      k.panel(-1.75, 5.3, 0.2, 2, 1.5, 'book', 0, '#ffffff', k.sign);
      for (const [x0, x1] of [[0.4, 6.6], [-6.7, -3.8]]) {
        k.solid.add(prism([[-0.3, 3.05], [1.3, 2.45], [1.3, 2.25], [-0.3, 2.8]], x1 - x0, 0.02).translate((x0 + x1) / 2, 0, 0), '#2f7f52');
      }
      for (const x of [0.2, 7.3]) {
        k.bar(v3(x - 0.55, 0, 1.9), v3(x - 0.55, 3.5, 1.9), 0.05, '#e6e8ea');
        k.panel(x, 2.05, 1.9, 0.95, 2.8, 'open', 0, '#ffffff', k.sign);
      }
      block(-7.6, 7.6, 6.6, 7.1, -8.3, 1.5, '#f1efe9');
    });
    // 芝生が奥まで開け、体育館の丸い屋根が小さく見える
    lawn(17, 56, -11.5, -0.5);
    place(60, -7, -PI / 2, () => {
      block(-10, 10, 0, 5, -10, 0, '#e2e0da');
      front(-9.5, 9.5, 0.05, 1.5, 3, 'winband', 4.5);
      k.shape(new THREE.CylinderGeometry(10, 10, 10, 18, 1, false, -PI / 2, PI).rotateX(-PI / 2).scale(1, 0.45, 1), '#c3cbd0', 0, 5, -5);
    });

    // 東: 図書館。北の端が遠くなるよう斜めに構え、上へ行くほど張り出す
    place(0, 39, PI - Math.atan(16 / 44), () => {
      front(-23, 23, -1.6, 0, 3.6, 'glass', 4);
      block(-23, 23, 0, 3.6, -9, -1.7, grey);
      for (let x = -22; x <= 22.1; x += 4.4) k.cyl(x, 1.8, -0.5, 0.16, 3.6, 'y', '#e6e8ea', 8, k.solid);
      for (let j = 0; j < 3; j++) {
        const y = 3.6 + j * 3.2, z = -0.4 + j * 0.75, w = 23 + j * 0.5;
        block(-w + 0.04, w - 0.04, y, y + 3.2, -9, z - 0.04, grey);
        front(-w, w, z, y, y + 3.2, 'louvre', 6);
        ends(-w, w, -9, z, y, y + 3.2, 'louvre', 6);
        block(-w - 0.1, w + 0.1, y - 0.08, y + 0.12, z - 0.3, z + 0.16, '#f2f3f4');
        for (const dy of [1.1, 2.15]) k.bit(0, y + dy, z + 0.12, w * 2, 0.09, 0.14, '#f2f3f4');
      }
      front(-23, 23, 0, 13.2, 14.6, 'glass', 4);
      block(-23, 23, 13.2, 14.6, -9, -0.1, grey);
      block(-24.6, 24.6, 14.6, 15.05, -10, 2.6, '#eef0f1');
      lawn(-22, 22, 0.6, 6);
      for (let x = -20; x <= 20; x += 2.5) if (x < 3 || x > 14) k.shape(new THREE.IcosahedronGeometry(0.7, 0).scale(1.4, 0.7, 1), x % 5 ? '#5f8c54' : '#6f9e5a', x, 0.35, 3.4);
    });

    // 南の東の端: 正門への並木道、街道、歩道橋、高架
    flat(k, -31, -HX - 0.5, 14, 24, -0.01, '#d3cbbb');
    for (const z of [15, 23]) {
      block(-32.4, -31.2, 0, 2.5, z - 0.65, z + 0.65, '#d9d4ca');
      block(-32.55, -31.05, 2.5, 2.75, z - 0.8, z + 0.8, '#eeeae2');
    }
    for (const [z0, z1] of [[-30, 14.3], [23.7, 34]]) {
      block(-32.1, -31.6, 0, 1.15, z0, z1, '#cbc5ba');
      block(-32.2, -31.5, 1.15, 1.3, z0, z1, '#e8e4da');
    }
    flat(k, -48, -34, -70, 70, -0.012, '#86858c');
    for (let z = -66; z < 68; z += 5) flat(k, -41.1, -40.85, z, z + 2.4, -0.006, '#e9e7e0');
    block(-50, -33, 4.6, 5.15, 17.9, 20.1, '#a9b8ac');
    for (const x of [-33.6, -49]) block(x - 0.45, x + 0.45, 0, 4.6, 18.4, 19.6, '#a7b0a8');
    for (const z of [18, 20]) {
      k.bar(v3(-50, 6.15, z), v3(-33, 6.15, z), 0.14, '#8d9c92');
      for (let x = -50; x <= -33; x += 1.7) k.bar(v3(x, 5.1, z), v3(x, 6.15, z), 0.07, '#8d9c92');
    }
    block(-58, -51, 9.4, 11.2, -62, 62, '#aaa8a6');
    k.bit(-50.9, 11.6, 0, 0.2, 0.8, 124, '#c6c5c2');
    for (let z = -54; z <= 54; z += 13.5) block(-55.5, -53.5, 0, 9.4, z - 1, z + 1, '#9d9b9a');

    // 北と東の遠くは住宅と木
    for (let i = 0; i < 26; i++) {
      const north = i < 14, a = north ? 46 + r() * 16 : -34 + (i - 14) * 6, b = north ? 4 + i * 4.3 : 56 + r() * 10;
      const x = a, z = b, w = 3 + r() * 2, h = 2.2 + r() * 2.5;
      k.bit(x, h / 2, z, w, h, w, ['#e8e2d6', '#d9d5cc', '#e3d4c4'][i % 3]);
      k.bit(x, h + 0.2, z, w + 0.3, 0.4, w + 0.3, ['#8d7f7c', '#7f8a90'][i % 2]);
      k.deco.add(new THREE.OctahedronGeometry(1.5 + r()).translate(north ? x - 4 : x + 3, 1.6, north ? z + 2 : z - 4), ['#6a9458', '#7fa661', '#a8a456'][i % 3]);
    }

    // 空と薄い雲、街並み。高層ビルは南の街道の向こう
    const sky = new THREE.SphereGeometry(88, 20, 14);
    const p = sky.attributes.position, col = [], c = new THREE.Color();
    const low = new THREE.Color('#e9efee'), mid = new THREE.Color('#c3d6de'), high = new THREE.Color('#9cb6c8');
    for (let i = 0; i < p.count; i++) {
      const h = Math.max(0, p.getY(i) / 88);
      if (h < 0.3) c.lerpColors(low, mid, h / 0.3);
      else c.lerpColors(mid, high, (h - 0.3) / 0.7);
      col.push(c.r, c.g, c.b);
    }
    sky.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(new THREE.Mesh(sky, mats.sky));
    const clouds = createBuilder(st.signs, false), far = createBuilder(k.atlas, false);
    const around = (a, dist, y, w, h, region, color, to) => k.panel(Math.sin(a) * dist, y + h / 2, Math.cos(a) * dist, w, h, region, a + PI, color, to);
    for (const [a, w, y] of [[0.5, 46, 30], [-0.8, 34, 22], [1.7, 40, 26], [2.7, 36, 34], [-2.2, 44, 24], [-1.4, 26, 38]]) around(a, 80, y, w, w * 0.27, 'cloud', '#ffffff', clouds);
    add(new THREE.Mesh(clouds.geometry(), mats.signSky));
    for (let i = 0; i < 72; i++) around(i / 72 * PI * 2, 74 + r() * 3, -1, 5 + r() * 3, 5 + r() * 7, null, ['#a9bac4', '#bac8cf', '#9dafbb'][i % 3], far);
    for (const [a, h] of [[-1.05, 30], [-1.18, 36], [-1.3, 25], [-1.62, 28], [-1.9, 34], [-2.02, 23], [-2.25, 31]]) {
      const w = 3.4 + r() * 2;
      around(a, 72, -1, w, h, null, '#b1c0ca', far);
      for (let y = 4; y < h - 2; y += 2.4) around(a, 71.8, y, w * 0.8, 0.7, null, '#d5e0e4', far);
    }
    add(new THREE.Mesh(far.geometry(), mats.sky2));

    // ケヤキ(丸く大きい)とイチョウ(黄色く縦長)
    const zelkova = (x, z, size, i) => {
      k.cyl(x, size * 0.9, z, size * 0.14, size * 1.8, 'y', trunk, 8, k.solid);
      for (const s of [-1, 1]) k.bar(v3(x, size * 1.2, z), v3(x + s * size * 0.7, size * 2.3, z + s * size * 0.2), size * 0.1, trunk);
      const leaf = i % 3 ? ['#6f9a58', '#84ad62', '#5c8750'] : ['#a3a552', '#c2b357', '#87984f'];
      [[0, 2.9, 0, 1], [-0.75, 2.45, 0.2, 0.72], [0.8, 2.5, -0.2, 0.74], [0.2, 2.4, 0.7, 0.62], [-0.2, 2.5, -0.7, 0.64], [0.1, 3.55, 0.1, 0.6]].forEach(([dx, dy, dz, s], n) => {
        k.shape(new THREE.IcosahedronGeometry(size * s, 1).scale(1, 0.82, 1), leaf[n % 3], x + dx * size, dy * size, z + dz * size, 0, n * 1.7, 0);
      });
    };
    [[23.5, 26.5, 1.9], [26, -10, 2], [31, -2, 2.3], [-19, -27, 1.4], [25, -30.5, 2]].forEach(([x, z, s], i) => zelkova(x, z, s, i));
    const ginkgo = (x, z) => {
      k.cyl(x, 0.9, z, 0.16, 1.8, 'y', trunk, 6, k.solid);
      for (const [y, rad, tall, color] of [[3.1, 1.15, 1.55, '#e6c63c'], [4.9, 0.78, 1.45, '#f4dc55']]) k.shape(new THREE.IcosahedronGeometry(rad, 1).scale(1, tall, 1), color, x, y, z, 0, x, 0);
    };
    for (const z of [15.6, 22.4]) for (const x of [-21.5, -25, -28.5]) ginkgo(x, z);
    // 落ち葉
    for (let i = 0; i < 130; i++) {
      const x = -16.8 - r() * 13, z = 13 + r() * 12;
      flat(k, x, x + 0.18, z, z + 0.14, -0.004 + r() * 0.001, ['#e8c93e', '#d9b23a', '#a5663c'][i % 3]);
    }
    // 円い花壇
    for (const [x, z] of [[-20, 28], [12, 28], [18.5, -5], [-19, -27]]) {
      k.shape(new THREE.CylinderGeometry(1.4, 1.5, 0.4, 16), '#d5cfc2', x, 0.2, z);
      k.shape(new THREE.CylinderGeometry(1.15, 1.15, 0.1, 16), '#5d8a50', x, 0.43, z, 0, 0, 0, k.deco);
      for (let i = 0; i < 20; i++) {
        const a = i * 2.4, d = Math.sqrt(i / 20);
        k.deco.add(new THREE.OctahedronGeometry(0.14).translate(x + Math.sin(a) * d, 0.56, z + Math.cos(a) * d), ['#d8506e', '#f4e27a', '#ffffff', '#a878d8'][i % 4]);
      }
    }

    // 南北の校舎に渡す三角旗と万国旗、風船。まとめて風で揺らす
    const flutter = createBuilder(k.atlas, false);
    const colors = ['#e0455f', '#ffd84a', '#4fae6a', '#fbf8ee', '#9a6fd0'];
    const tri = (points, color) => {
      for (const order of [points, [...points].reverse()]) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((v) => v.toArray()), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2));
        g.computeVertexNormals();
        flutter.add(g, color);
      }
    };
    [[-13, 11, 9], [-3, 11.5, 14], [14, 12.8, 16]].forEach(([z, ya, yb], line) => {
      const n = 52, at = (t) => v3(-21.5 + t * 43, ya + (yb - ya) * t - Math.sin(t * PI) * 2, z + Math.sin(t * PI) * (line % 2 ? 1.5 : -1.5));
      for (let i = 0; i < n; i++) {
        const a = at(i / n), b = at((i + 1) / n);
        k.bar(a, b, 0.025, '#6e6a70', flutter);
        const e = a.clone().lerp(b, 0.82), s = a.clone().lerp(b, 0.14), color = colors[(i + line) % 5];
        if (line % 2 === 0) tri([s, e, s.clone().lerp(e, 0.5).setY((a.y + b.y) / 2 - 0.62)], color);
        else {
          const down = v3(0, -0.46, 0), s2 = s.clone().add(down), e2 = e.clone().add(down);
          tri([s, e, e2], color); tri([s, e2, s2], color);
          const m = s.clone().add(e).multiplyScalar(0.5);
          m.y -= 0.23;
          const d = 0.12, mark = colors[(i + line + 2) % 5];
          for (const off of [0.006, -0.006]) {
            const o = v3(0, 0, off);
            tri([m.clone().add(o).setY(m.y + d), m.clone().add(o).setX(m.x - d), m.clone().add(o).setX(m.x + d)], mark);
            tri([m.clone().add(o).setY(m.y - d), m.clone().add(o).setX(m.x + d), m.clone().add(o).setX(m.x - d)], mark);
          }
        }
      }
    });
    [[-31.8, 2.75, 15], [-31.8, 2.75, 23], [-20.8, 0, -26], [20.8, 0, -12], [-8, 0, -30.2], [13, 0, -30.2], [-3, 0, 31], [20.8, 0, 20]].forEach(([x, y, z], i) => {
      [[-0.45, 2, 0], [0.4, 2.25, 0.2], [0, 2.75, -0.15]].forEach(([dx, dy, dz], n) => {
        flutter.add(new THREE.IcosahedronGeometry(0.4, 1).scale(1, 1.18, 1).translate(x + dx, y + dy, z + dz), colors[(i + n) % 5]);
        k.bar(v3(x, y + 0.3, z), v3(x + dx, y + dy - 0.45, z + dz), 0.02, '#8a8690', flutter);
      });
    });
    const wind = { value: 0 };
    mats.flutter = mats.toon.clone();
    mats.flutter.onBeforeCompile = (s) => {
      s.uniforms.wind = wind;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float wind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += sin(wind * 1.6 + position.x * 0.35 + position.z * 0.2) * 0.14 * clamp(position.y - 1.0, 0.0, 1.0);
          transformed.y += sin(wind * 2.3 + position.x * 0.9 + position.z) * 0.05;`);
    };
    add(new THREE.Mesh(flutter.geometry(), mats.flutter));
    st.tick.push((t) => { wind.value = t; });

    // 場外の屋台の列。図書館の前と、北の芝生
    for (const [x, z, yaw, n] of [[-8, 32.3, PI, 2], [2, 32.3, PI, 2], [10.5, 32.3, PI, 1], [22.6, -6, -PI / 2, 2]]) stalls(k, x, z, yaw, n);

    // 立ち話の学生。[x, z, 人数, 並ぶ向き]
    const spots = [];
    for (const [x, z, n, alongZ] of [[-10, -29.3, 3], [-1, -29.6, 4], [8, -29.3, 3], [15, -29.6, 3], [-20.8, -20, 3, 1], [-20.7, -8, 4, 1], [-20.8, 3, 3, 1], [-20.8, 19, 4, 1], [20.8, -18, 4, 1], [20.8, -3, 2, 1], [20.8, 7, 3, 1], [20.8, 15, 3, 1], [-12, 29.3, 3], [-2, 29.6, 4], [7, 29.3, 3], [15, 31, 3]]) {
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * 0.8, px = x + (alongZ ? r() * 0.2 : o), pz = z + (alongZ ? o : r() * 0.6);
        spots.push([px, pz, Math.atan2(-px, -pz * 0.4) + (r() - 0.5) * 0.6, 0.14]);
      }
    }
    const pts = [[-0.22, 0], [-0.03, 0], [0, 0.68], [0.03, 0], [0.22, 0], [0.22, 0.74], [0.34, 0.76], [0.26, 1.3], [0.09, 1.38], [0.17, 1.49], [0.16, 1.67], [0, 1.77], [-0.16, 1.67], [-0.17, 1.49], [-0.09, 1.38], [-0.26, 1.3], [-0.34, 0.76], [-0.22, 0.74]];
    crowd(st, r, pts, spots, ['#6d5b74', '#55685c', '#80605a', '#5a5a76', '#77715f'], 0.02, 2, 0.04);
  },
};

// 脚つきのキーボード。+z が弾く側
function keyboard(k, y, color) {
  for (const x of [-1.1, 1.1]) k.bar(v3(x, 0, 0.3), v3(-x * 0.5, y - 0.05, -0.1), 0.08, dark);
  k.box(0, y, 0, 2.6, 0.18, 0.65, color, 0.04);
  for (let i = 0; i < 24; i++) k.bit(-1.15 + i * 0.1, y + 0.1, 0.1, 0.085, 0.03, 0.38, '#f6f3ec');
  for (let i = 0; i < 23; i++) if (![2, 6].includes(i % 7)) k.bit(-1.1 + i * 0.1, y + 0.12, 0, 0.05, 0.04, 0.22, dark);
}

// ライブハウスのバーカウンター。-z の端の壁に付ける
function barCounter(k, r, HW, HL) {
  const wood = '#7a4a34', oak = '#c98d58', amber = '#ffb13d', put = (x, d, y = 1.2) => k.place(x, d - HL, 0, y);
  put(0, 0, 0);
  k.panel(0, 0.6, 4.6, HW * 2, 1.2, null, 0, '#4a3040');
  k.bit(0, 1.13, 4.62, HW * 2, 0.05, 0.03, amber, k.glow);
  k.place(0, 0, 0);
  flat(k, -HW, HW, -HL, 4.6 - HL, 1.2, '#6b4a48');

  // カウンター
  put(0, 2.5);
  k.box(0, 0.52, 0, 15, 1.04, 0.8, wood, 0.05);
  for (let x = -7; x <= 7; x += 1) k.bit(x, 0.52, 0.41, 0.86, 0.78, 0.03, '#8f5a3e');
  k.box(0, 1.1, 0.06, 15.5, 0.13, 1.15, oak, 0.04);
  k.bit(0, 1.0, 0.6, 15.2, 0.05, 0.03, amber, k.glow);
  k.bar(v3(-7.4, 0.2, 0.62), v3(7.4, 0.2, 0.62), 0.06, gold);
  // ビアサーバー、グラス、レジ
  for (const x of [-3.2, 3.2]) {
    k.box(x, 1.5, -0.1, 0.9, 0.16, 0.18, metal, 0.04);
    for (const dx of [-0.3, 0.3]) k.cyl(x + dx, 1.32, -0.1, 0.05, 0.32, 'y', metal, 8);
    for (const dx of [-0.3, 0, 0.3]) k.bit(x + dx, 1.68, 0, 0.07, 0.24, 0.07, dx ? '#2c2835' : '#d8486a');
  }
  for (let i = 0; i < 12; i++) {
    const x = -6.6 + i * 1.2, tone = ['#ffd24a', '#ff7a6a', '#8fe08a', '#a9e4ff'][i % 4];
    k.shape(new THREE.CylinderGeometry(0.085, 0.065, 0.24, 8), tone, x, 1.29, 0.32, 0, 0, 0, k.deco);
  }
  k.box(5.6, 1.4, 0, 0.6, 0.42, 0.45, '#3a3947', 0.04);
  k.panel(5.6, 1.44, 0.235, 0.44, 0.24, null, 0, '#9be8c8', k.glow);

  // 光る酒棚
  put(0, 0.35);
  k.box(0, 2.1, -0.15, 13.2, 3.9, 0.2, '#2c1c28', 0.04);
  for (const x of [-6.6, -2.2, 2.2, 6.6]) k.box(x, 2.1, 0.1, 0.16, 3.9, 0.5, wood, 0.03);
  const glass = ['#4fae6a', '#d98a3a', '#7ac4e8', '#c84a5e', '#e8d48a', '#8a6ad0', '#f2efe4'];
  for (let row = 0; row < 4; row++) {
    const y = 1 + row * 0.82;
    k.box(0, y, 0.12, 13.2, 0.07, 0.46, oak, 0.02);
    for (const x of [-4.4, 0, 4.4]) k.panel(x, y + 0.4, -0.04, 4.2, 0.7, null, 0, row % 2 ? '#c97a2e' : '#b8622e', k.glow);
    if (row === 3) continue;
    for (let x = -6.2; x <= 6.2; x += 0.36) {
      if (Math.abs(Math.abs(x) - 2.2) < 0.2 || r() < 0.08) continue;
      const h = 0.3 + r() * 0.14, color = glass[Math.floor(r() * 7)];
      k.shape(new THREE.CylinderGeometry(0.09, 0.09, h, 7), color, x, y + 0.04 + h / 2, 0.16, 0, 0, 0, k.deco);
      k.shape(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 5), color, x, y + 0.12 + h, 0.16, 0, 0, 0, k.deco);
    }
  }
  k.panel(0, 5.3, -0.2, 5.4, 2.25, 'neonBar', 0, '#ffffff', k.glow);
  for (const x of [-9, 9]) k.panel(x, 2.6, -0.25, 2.2, 3, x < 0 ? 'menuAlcohol' : 'menuSoft', 0, '#ffffff', k.glow);
  // 冷蔵庫
  for (const x of [-11.8, 11.8]) {
    k.box(x, 1.2, 0.2, 1.7, 2.4, 0.9, '#3a3947', 0.06);
    k.panel(x, 1.25, 0.66, 1.4, 2, null, 0, '#bfeaf5', k.glow);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) k.cyl(x - 0.55 + i * 0.22, 0.5 + j * 0.48, 0.7, 0.07, 0.3, 'y', glass[(i + j * 2) % 7], 6, k.deco);
  }

  // 椅子、立ち飲みの丸テーブル、つり下げ照明
  const stool = (x, d) => {
    put(x, d);
    k.cyl(0, 0.4, 0, 0.045, 0.8, 'y', metal, 6);
    k.cyl(0, 0.03, 0, 0.26, 0.05, 'y', metal, 10);
    k.cyl(0, 0.84, 0, 0.25, 0.13, 'y', '#c8405e', 12, k.solid);
  };
  for (let x = -6.4; x <= 6.4; x += 1.6) stool(x, 3.75);
  for (const x of [-17, -12.6, 12.6, 17]) {
    put(x, 3);
    k.cyl(0, 0.55, 0, 0.06, 1.1, 'y', metal, 6);
    k.cyl(0, 0.03, 0, 0.36, 0.06, 'y', metal, 12);
    k.cyl(0, 1.13, 0, 0.62, 0.08, 'y', oak, 16, k.solid);
    k.cyl(0.2, 1.29, 0.1, 0.07, 0.24, 'y', '#ffd24a', 8, k.deco);
    for (const dx of [-0.95, 0.95]) stool(x + dx, 3);
  }
  for (const x of [-17, -12.6, -6, -3, 0, 3, 6, 12.6, 17]) {
    put(x, 3.1, 0);
    k.bar(v3(0, 4.15, 0), v3(0, 9, 0), 0.03, dark);
    k.shape(new THREE.ConeGeometry(0.36, 0.34, 10, 1, true), '#2c2835', 0, 4.05, 0);
    k.shape(new THREE.SphereGeometry(0.15, 8, 6), '#ffe2a0', 0, 3.92, 0, 0, 0, 0, k.glow);
  }
  k.place(0, 0, 0);
}

function hangingGuitar(k, x, y, z, yaw, color, isBass, hook = true) {
  k.place(x, z, yaw, y);
  const s = new THREE.Shape();
  s.moveTo(0, -0.55);
  s.bezierCurveTo(0.55, -0.55, 0.45, -0.1, 0.24, 0.02);
  s.bezierCurveTo(0.45, 0.2, 0.36, 0.45, 0.18, 0.34);
  s.lineTo(-0.18, 0.34);
  s.bezierCurveTo(-0.45, 0.55, -0.42, 0.18, -0.24, 0.02);
  s.bezierCurveTo(-0.45, -0.1, -0.55, -0.55, 0, -0.55);
  k.solid.add(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false, curveSegments: 4 }), color);
  const neck = isBass ? 1.15 : 0.9;
  k.bit(0, 0.25 + neck / 2, 0.06, 0.09, neck, 0.06, '#8a5c48');
  k.box(0, 0.33 + neck, 0.06, 0.17, 0.26, 0.05, color, 0.03);
  k.bit(0, -0.08, 0.095, 0.24, 0.07, 0.015, '#f4f1ea');
  k.bit(0, -0.28, 0.095, 0.18, 0.08, 0.015, dark);
  k.bit(0, 0.3 + neck / 2 - 0.25, 0.098, 0.035, neck + 0.4, 0.008, '#e8e8f0');
  if (hook) k.bit(0, 1.55, -0.06, 0.3, 0.1, 0.1, '#6e5848');
  k.place(0, 0, 0);
}

// ---------- スタジオの仕切り ----------
// 木の腰壁と白い壁。y0〜y1 を両面と左右の端に張る
function boards(k, W, D, y0, y1, region, tile, color) {
  const w = W / 2, d = D / 2;
  wall(k, v3(-w, 0, d), v3(w, 0, d), y0, y1, region, tile, tile, color);
  wall(k, v3(w, 0, -d), v3(-w, 0, -d), y0, y1, region, tile, tile, color);
  wall(k, v3(w, 0, d), v3(w, 0, -d), y0, y1, region, tile, tile, color);
  wall(k, v3(-w, 0, -d), v3(-w, 0, d), y0, y1, region, tile, tile, color);
}
function partition(k, W, D) {
  k.box(0, 2, 0, W - 0.02, 3.99, D - 0.02, '#e9dcc6', 0.02);
  boards(k, W, D, 0, 1.1, 'wall', 1.1);
  k.bit(0, 1.14, 0, W + 0.04, 0.08, D + 0.04, '#8a6a50');
  k.bit(0, 4, 0, W + 0.04, 0.1, D + 0.04, '#8a6a50');
  // 吸音材
  const n = Math.floor((W - 0.1) / 1.25);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.panel((i - (n - 1) / 2) * 1.25, 2.55, s * (D / 2 + 0.012), 1.15, 1.7, 'foam', s > 0 ? 0 : PI);
}
// 1〜3.3m が窓。ガラスそのものは panes にためて最後にまとめて描く
function studioWindow(k, W, D, i, panes) {
  k.box(0, 0.5, 0, W, 1, D - 0.02, '#e9dcc6', 0.02);
  boards(k, W, D, 0, 1, 'wall', 1);
  k.box(0, 3.66, 0, W, 0.7, D - 0.02, '#e9dcc6', 0.02);
  for (const y of [1.03, 3.3]) k.bit(0, y, 0, W, 0.09, D + 0.06, '#5a4336');
  k.bit(0, 4, 0, W + 0.04, 0.1, D + 0.04, '#8a6a50');
  const n = Math.max(1, Math.round(W / 1.7));
  for (let j = 0; j <= n; j++) k.bit(-W / 2 + W * j / n + (j ? j === n ? -0.05 : 0 : 0.05), 2.16, 0, 0.1, 2.2, D * 0.5, '#5a4336');
  // 面全体の淡い青と、斜めの映り込み
  const pane = (x0, x1, lean, alpha) => {
    const p = [[x0, 1.08], [x1, 1.08], [x1 + lean, 3.25], [x0, 1.08], [x1 + lean, 3.25], [x0 + lean, 3.25]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap(([x, y]) => [x, y, 0]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
    g.computeVertexNormals();
    panes.matrix.copy(k.solid.matrix);
    panes.add(g, '#bfe6ff', null, new Array(6).fill(alpha));
  };
  pane(-W / 2, W / 2, 0, 0.13);
  for (let j = 0; j < n; j++) {
    const x = -W / 2 + W * (j + 0.12) / n;
    pane(x, x + 0.22, 0.55, 0.16); pane(x + 0.34, x + 0.42, 0.55, 0.12);
  }
}
// 録音卓。+z が操作する側
function mixer(k, W, D) {
  const w = W - 0.04, zf = D / 2, zb = -D / 2;
  k.solid.add(prism([[zb, 0.72], [zf, 0.72], [zf, 0.86], [zb + 0.42, 1.08], [zb + 0.36, 1.4], [zb, 1.4]], w, 0.03), '#3a3f4c');
  for (const s of [-1, 1]) k.box(s * (w / 2 - 0.09), 0.62, 0, 0.18, 1.24, D - 0.02, '#a8704a', 0.04);
  k.box(0, 0.4, zb + 0.35, w - 0.4, 0.72, 0.6, '#2c2f3a', 0.04);
  // 操作面は手前へ傾く。t は手前0〜奥1
  const zAt = (t) => zf - 0.05 + (zb + 0.45 - zf) * t, yAt = (t) => 0.875 + 0.21 * t, n = Math.floor((w - 0.5) / 0.13);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.13;
    k.bit(x, yAt(0.24), zAt(0.24), 0.018, 0.015, 0.26, '#14161c');
    k.bit(x, yAt(0.24) + 0.02, zAt(0.1 + (i * 7 % 11) * 0.026), 0.07, 0.035, 0.05, i % 8 === 7 ? '#ff5a5a' : '#f1f3f6');
    ['#ffd24a', '#5ac8ff', '#ff7ab0'].forEach((c, j) => k.bit(x, yAt(0.52 + j * 0.16) + 0.015, zAt(0.52 + j * 0.16), 0.06, 0.035, 0.06, c));
    // 音量計
    const h = 0.05 + (i * 5 % 7) * 0.022;
    k.bit(x, 1.15 + h / 2, zb + 0.41, 0.07, h, 0.02, i * 5 % 7 > 5 ? '#ffb13d' : '#5fe08a', k.glow);
  }
  k.bit(0, 1.24, zb + 0.385, w - 0.45, 0.25, 0.012, '#14161c');
}
// 部屋の天井近くの角に付けるスピーカー。(tx, tz) の方を斜め下に向く。飾りだけで当たらない
function cornerSpeaker(k, x, z, tx, tz) {
  k.place(x, z, Math.atan2(tx - x, tz - z), 3.42);
  k.bar(v3(0, 0.05, -0.36), v3(0, 0.05, 0), 0.07, dark);
  for (const b of [k.solid, k.deco, k.glow]) b.matrix.multiply(new THREE.Matrix4().makeRotationX(0.42));
  k.box(0, 0, 0.1, 0.46, 0.7, 0.4, '#2c2835', 0.05);
  k.cyl(0, -0.1, 0.305, 0.17, 0.02, 'z', '#8d90a0', 14);
  k.cyl(0, -0.1, 0.315, 0.13, 0.02, 'z', '#14121a', 14);
  k.cyl(0, -0.1, 0.325, 0.05, 0.02, 'z', '#5a5d6c', 10);
  k.cyl(0, 0.2, 0.305, 0.075, 0.02, 'z', '#8d90a0', 12);
  k.cyl(0, 0.2, 0.315, 0.05, 0.02, 'z', '#14121a', 10);
  k.bit(0.16, -0.29, 0.305, 0.03, 0.03, 0.01, '#5fe08a', k.glow);
  k.place(0, 0, 0);
}
const GEAR = { wall: partition, glass: studioWindow, mixer, half, drums, monitor, stack, combo, bass, tower, sub, case: flightCase, planter, board, shrub, relief };
const RISER_STYLE = { fes: 'planks', house: 'curtain', studio: 'planks' };

export function createStage(stage, { paintMaterial, colors }) {
  const th = THEMES[stage.id];
  const object = new THREE.Group();
  const atlas = createAtlas(2048, stage.id === 'house' ? 1280 : 1024);
  drawGear(atlas, stage.id === 'fes');
  THEME_ART[stage.id]?.(atlas.add);
  const signs = stage.id === 'campus' ? createAtlas(1024, 2048) : null;
  if (signs) drawCampus(signs.add);

  const gradient = new THREE.DataTexture(new Uint8Array([148, 148, 148, 255, 208, 208, 208, 255, 255, 255, 255, 255]), 3, 1);
  gradient.needsUpdate = true;
  const textured = { map: atlas.texture, vertexColors: true, alphaTest: 0.5 };
  const additive = { vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
  const outline = new THREE.MeshBasicMaterial({ color: '#2a1c3a', side: THREE.BackSide });
  outline.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 onormal;')
      .replace('#include <project_vertex>', `
        float far = -(modelViewMatrix * vec4(transformed, 1.0)).z;
        transformed += onormal * clamp(far * 0.004 / projectionMatrix[1][1], 0.006, 0.03);
        #include <project_vertex>`);
  };
  const mats = {
    toon: new THREE.MeshToonMaterial({ gradientMap: gradient, ...textured }),
    outline,
    basic: new THREE.MeshBasicMaterial(textured),
    sky: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
    sky2: new THREE.MeshBasicMaterial({ ...textured, fog: false }),
    ball: new THREE.MeshBasicMaterial({ vertexColors: true }),
    crowd: new THREE.MeshBasicMaterial(),
    dots: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
    beam: new THREE.MeshBasicMaterial(additive),
    ray: new THREE.MeshBasicMaterial({ ...additive, side: THREE.DoubleSide }),
    shadow: new THREE.MeshBasicMaterial({ color: '#1c1030', vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  };

  const kit = createKit(atlas, signs);
  if (signs) {
    mats.sign = new THREE.MeshToonMaterial({ gradientMap: gradient, ...textured, map: signs.texture });
    mats.signSky = new THREE.MeshBasicMaterial({ ...textured, map: signs.texture, fog: false });
  }
  const st = { add: (m) => object.add(m), mats, signs, tick: [], lamps: [], panes: createBuilder(atlas, false) };

  // 箱に合わせた機材
  stage.boxes.forEach((b, i) => {
    const sx = b.x1 - b.x0, sz = b.z1 - b.z0, W = b.fz ? sx : sz, D = b.fz ? sz : sx;
    const at = (y) => kit.place((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.atan2(b.fx, b.fz), y);
    at(b.y);
    if (b.kind === 'riser') riser(kit, W, D, RISER_STYLE[stage.id]);
    else if (b.kind === 'ramp') (b.stairs ? stairs : b.steps ? grandSteps : ramp)(kit, W, D, b.h);
    else if (b.kind === 'loft') { kit.place(0, 0, 0); loft(kit, b, stage.boxes.filter((o) => o.kind === 'loft'), st.lamps); }
    else if (b.kind === 'pillar') pillar(kit, W, D);
    else if (b.kind === 'deck' && stage.id === 'campus') terrace(kit, W, D, b.h);
    else if (b.kind === 'deck') for (let y = 0; y < b.h - 0.1; y += 1.1) { at(y); riser(kit, W, D, RISER_STYLE[stage.id]); }
    else if (b.kind === 'booth') stalls(kit, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, Math.atan2(b.fx, b.fz), W / 4);
    else GEAR[b.kind](kit, W, D, i, st.panes);
  });
  kit.place(0, 0, 0);

  for (const b of stage.pits) pit(kit, b);
  water(st, stage.pits);

  // 場外の地面と自陣の線
  for (const [x0, x1, z0, z1] of [[-60, -HX, -60, 60], [HX, 60, -60, 60], [-HX, HX, -60, -HZ], [-HX, HX, HZ, 60]]) flat(kit, x0, x1, z0, z1, -0.02, th.ground);
  for (const s of [-1, 1]) flat(kit, -HX, HX, s * 20 - 0.1, s * 20 + 0.1, 0.012, colors[s < 0 ? 1 : 2], kit.glow);

  SCENES[stage.id](kit, st);
  kit.place(0, 0, 0);

  const solid = kit.solid.geometry();
  st.add(new THREE.Mesh(solid, mats.toon));
  st.add(new THREE.Mesh(solid, mats.outline));
  st.add(new THREE.Mesh(kit.deco.geometry(), mats.toon));
  st.add(new THREE.Mesh(kit.glow.geometry(), mats.basic));
  if (signs) st.add(new THREE.Mesh(kit.sign.geometry(), mats.sign));
  if (stage.boxes.some((b) => b.kind === 'glass')) st.add(new THREE.Mesh(st.panes.geometry(true), mats.ray));

  // 塗れる面
  const sunDir = v3(...th.sunDir).normalize();
  // 床は穴の縁で割って、穴の所だけ張らない
  const floor = createBuilder(atlas, false);
  const cuts = (half, lo, hi) => [...new Set([-half, half, ...stage.pits.flatMap((b) => [b[lo], b[hi]])])].sort((a, b) => a - b);
  const xs = cuts(HX, 'x0', 'x1'), zs = cuts(HZ, 'z0', 'z1');
  const inPit = (x, z) => stage.pits.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, z = (zs[j - 1] + zs[j]) / 2;
    if (!inPit(x, z)) floor.add(new THREE.PlaneGeometry(xs[i] - xs[i - 1], zs[j] - zs[j - 1]).rotateX(-PI / 2).translate(x, 0, z), '#ffffff');
  }
  st.add(new THREE.Mesh(floor.geometry(), paintMaterial(th.floor, sunDir, th.pattern)));
  const tops = createBuilder(atlas, false), lofts = createBuilder(atlas, false);
  for (const b of stage.boxes) {
    if (isWall(b)) continue;
    const g = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0).rotateX(-PI / 2).translate((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, topAt(b, p.getX(i), p.getZ(i)) + 0.004);
    (b.kind === 'loft' ? lofts : tops).add(g, '#ffffff');
  }
  if (stage.loft) st.add(new THREE.Mesh(lofts.geometry(), paintMaterial(th.top, sunDir, 'grate', 1)));
  st.add(new THREE.Mesh(tops.geometry(), paintMaterial(th.top, sunDir, th.pattern)));

  // 足元のやわらかい影
  const shadow = createBuilder(atlas, false);
  for (const b of stage.boxes) {
    // 箱の角を中心に丸く広げる。0番目の輪は箱の縁そのもの
    const corners = [[b.x1, b.z1], [b.x1, b.z0], [b.x0, b.z0], [b.x0, b.z1]];
    const rings = [[0, 0.42], [0.16, 0.17], [0.5, 0]].map(([o, alpha]) => ({
      alpha,
      points: corners.flatMap(([x, z], c) => Array.from({ length: 5 }, (_, i) => {
        const t = (c + i / 4) * PI / 2;
        const px = x + Math.sin(t) * o, pz = z + Math.cos(t) * o;
        // 水の上には影を出さない
        return inPit(px, pz) ? v3(x, b.y + 0.007, z) : v3(px, b.y + 0.007, pz);
      })),
    }));
    const pos = [], alphas = [];
    const tri = (...list) => { for (const [p, alpha] of list) { pos.push(p.x, p.y, p.z); alphas.push(alpha); } };
    // 面取りや車輪のすき間から床が明るく見えないよう、真下も塗る
    const [c0, c1, c2, c3] = corners.map(([x, z]) => [v3(x, b.y + 0.007, z), rings[0].alpha]);
    tri(c0, c1, c2); tri(c0, c2, c3);
    for (let r = 0; r < 2; r++) {
      const [inner, outer] = [rings[r], rings[r + 1]];
      for (let i = 0; i < 20; i++) {
        const j = (i + 1) % 20;
        const a = [inner.points[i], inner.alpha], d = [inner.points[j], inner.alpha];
        const o = [outer.points[i], outer.alpha], q = [outer.points[j], outer.alpha];
        tri(a, o, q);
        if (inner.points[i].distanceToSquared(inner.points[j]) > 1e-6) tri(a, q, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(alphas.length * 2), 2));
    shadow.add(g, '#ffffff', null, alphas);
  }
  st.add(new THREE.Mesh(shadow.geometry(true), mats.shadow));

  const hemi = new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]);
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  sun.position.copy(sunDir).multiplyScalar(14);
  object.add(hemi, sun);

  const update = (t) => {
    for (const f of st.tick) f(t);
  };
  update(0);

  return {
    object,
    background: new THREE.Color(th.background),
    fog: th.fog ? new THREE.Fog(...th.fog) : null,
    update,
    dispose() {
      const seen = new Set([atlas.texture, gradient, ...Object.values(mats), ...(signs ? [signs.texture] : [])]);
      object.traverse((o) => {
        if (o.geometry) seen.add(o.geometry);
        if (o.material) seen.add(o.material);
        if (o.isInstancedMesh) seen.add(o);
      });
      for (const x of seen) x.dispose();
      object.clear();
    },
  };
}
