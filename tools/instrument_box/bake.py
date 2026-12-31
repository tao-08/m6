"""run.py の結果（out_*.npz）から、音に効く揺れだけを選んで v3/assets/instrument_box_data.js に書く"""
import json, sys, numpy as np
YS = (0, 45, 90, 135, 170); out = []
num = lambda v, n: float(f'{v:.{n}g}')
for name in sys.argv[2:]:
    r = np.load(f'out_{name}.npz'); f, b, p, air = r['f'], r['b'], r['prof'], r['air']; w = 2*np.pi*f; loss = .038 + 2.5/f
    rows = []
    for i in range(len(f)):
        s = np.sign(b[i]) or 1
        if abs(b[i]) * max(abs(b[i]), abs(p[:, i]).max()) / (w[i] * loss[i]) > 3e-5: rows.append([round(float(f[i]), 1), num(b[i]*s, 3), round(float(air[i]), 2), *[num(v*s, 3) for v in p[1:, i]]])
    out.append(f"  {name}: {json.dumps(rows, separators=(',', ':'))},"); print(name, len(rows), len(out[-1]))
open(sys.argv[1], 'w').write("""/* 箱物の胴の揺れ。tools/instrument_box/ の計算で作った表なので、手で直さない（作り方は同じ場所の README.md）
 * 楽器の形ごとに [高さ Hz, 駒での振れ幅, 空気の揺れの割合 0〜1, 駒からネックの側へ 45・90・135・170mm の所の表板の振れ幅] の並び
 * 振れ幅は重さでそろえた値で、2乗すると 1 ÷ 動く重さ（kg）になる */
export const BOX_AT = [0, 0.045, 0.09, 0.135, 0.17]; // 振れ幅を求めた所。駒からの距離（m）
export const BOXES = {
""" + '\n'.join(out) + "\n};\n")
