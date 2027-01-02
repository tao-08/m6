"""胴の外の空気を解いて、v3/assets/snare_air.js を作る。使い方: python3 bake.py（numpy と scipy が要る。約1分）"""
import base64
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from scipy.special import jn_zeros, jv
from bem import C, field, gl, mesh, solve

R, DEPTHS = 0.178, (0.140, 0.165)      # 胴の半径と深さ（m）。snare_sound.js の機種と同じ
TOP_M, TOP_J, STEP, COUNT = 14, 30, 0.5, 31  # 持つ振動の範囲と、ka（= 2πf/C × 半径）の刻み。0.25 から STEP おき
MIC = 60                                # 部屋へ出る音の向き（度）。1m 先
CLOSE = (0.25, 0.25)                    # マイクの場所。胴の中心の軸からの距離と、打面からの高さ（m）
SHAPES = [(m, n, z) for m in range(TOP_M + 1) for n, z in enumerate(jn_zeros(m, 12)) if z < TOP_J]


def solve_one(job):
    depth, m, ka = job
    k = ka / R; f = k * C / (2 * np.pi)
    drum = mesh(R, depth, min(.022, C / f / 6.5)); a, b, L, _, mid, side = drum
    x, w = gl(4); r = a[:, 0, None] + (b - a)[:, 0, None] * x
    js = [z for mm, _, z in SHAPES if mm == m]
    v = np.stack([(jv(m, z * r / R) * w).sum(1) for z in js], 1)          # それぞれの板での、振動の形
    p, q = solve(k, m, drum, v * (side == 0)[:, None])                     # 打面だけが外へ動いたとき
    th = np.radians([MIC, 180 - MIC]); out, up = CLOSE
    mics = np.array([*np.stack([np.sin(th), np.cos(th)], 1), [out, depth / 2 + up], [out, -depth / 2 - up]])
    h = field(k, m, drum, p, q, mics) * np.exp(1j * k * np.array([1, 1, up, up]))[:, None]  # 届くまでの遅れは、どの音にも共通なので抜く
    turn = 2 * np.pi if m == 0 else np.pi
    push = lambda s: turn * (p * v * ((side == s) * mid[:, 0] * L)[:, None]).sum(0)
    own, other = push(0), push(2)
    w0 = 2 * np.pi * f
    return np.stack([h[0].real, h[0].imag, h[1].real, h[1].imag, own.real, own.imag / w0, other.real, h[2].real, h[2].imag, h[3].real, h[3].imag], 1)


if __name__ == '__main__':
    kas = [0.25 + STEP * i for i in range(COUNT)]
    text = []
    for depth in DEPTHS:
        jobs = [(depth, m, ka) for m in range(TOP_M + 1) for ka in kas]
        with ProcessPoolExecutor(3) as pool: done = list(pool.map(solve_one, jobs, chunksize=4))
        table = np.concatenate([np.stack(done[m * COUNT:(m + 1) * COUNT], 1) for m in range(TOP_M + 1)])  # 振動 × ka × 11
        table[..., 4] = np.maximum(0, table[..., 4])                       # 丸め誤差で負になった分
        scale = np.abs(table).max(1)                                       # 振動 × 11。それぞれ −32767〜32767 に直す
        ints = np.round(table / np.maximum(scale, 1e-30)[:, None] * 32767).astype('<i2')
        text.append(f"  {{ depth: {depth}, scale: {[[float(f'{v:.4g}') for v in row] for row in scale]}, data: '{base64.b64encode(ints.tobytes()).decode()}' }},".replace(' ', '', 0))
        np.save(f'/tmp/snare_air_{depth}.npy', table)
    shapes = [[m, n + 1] for m, n, _ in SHAPES]
    out = Path(__file__).resolve().parents[2] / 'v3/assets/snare_air.js'
    out.write_text(f"""/* 胴の外の空気。ヘッドの振動ごとに、{MIC}° の向きの 1m 先と、打面の近くのマイク（軸から {CLOSE[0]}m、高さ {CLOSE[1]}m）へ届く音、空気から押し返される力。tools/snare_air/ で作った表なので、手で直さない
 * data = 振動（shapes の順）× ka（from から step おきに count 個）× [打面の音の実部・虚部, 裏面の音の実部・虚部, 逃げる力, 空気の重さ, 反対側のヘッドを押す力, マイクへ届く打面の音の実部・虚部, マイクへ届く裏面の音の実部・虚部] の int16 */
export const SNARE_AIR = {{ radius: {R}, from: 0.25, step: {STEP}, count: {COUNT}, shapes: {shapes}, drums: [
""".replace("(振動", "(振動") + '\n'.join(text) + '\n] };\n')
    print(out, out.stat().st_size, len(SHAPES))
