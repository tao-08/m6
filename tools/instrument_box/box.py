"""中空の胴の揺れを解く。表板・裏板 = 直交異方性の薄い板の有限要素（ACM 要素）、中の空気 = 平らな空洞の音の固有振動、f字孔 = 空気のピストン。
長さ m。x = 横、y = 駒からネックの向き"""
import json, sys, numpy as np
from scipy import sparse as sp
from scipy.sparse.linalg import eigsh
from scipy.linalg import eigh
RHO, C = 1.2, 343.0
H = 0.010
def inside(poly, X, Y):
    p = np.asarray(poly); r = np.zeros(X.shape, bool); j = len(p) - 1
    for i in range(len(p)):
        (xi, yi), (xj, yj) = p[i], p[j]
        if yi != yj: r ^= ((yi > Y) != (yj > Y)) & (X < (xj - xi) * (Y - yi) / (yj - yi) + xi)
        j = i
    return r
def area(p): p = np.asarray(p); x, y = p.T; return abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
# ACM 要素。w = Σ c_i x^a y^b、自由度は [w, dw/dx, dw/dy] × 4 節点
POW = [(0,0),(1,0),(0,1),(2,0),(1,1),(0,2),(3,0),(2,1),(1,2),(0,3),(3,1),(1,3)]
def mono(x, y, dx=0, dy=0):
    out = []
    for a, b in POW:
        k = 1.0
        for _ in range(dx): k *= a; a -= 1
        for _ in range(dy): k *= b; b -= 1
        out.append(k * x ** a * y ** b if a >= 0 and b >= 0 else 0.0)
    return np.array(out)
def element(h):
    n = [(0,0),(h,0),(h,h),(0,h)]
    A = np.array([r for x, y in n for r in (mono(x, y), mono(x, y, 1, 0), mono(x, y, 0, 1))]); I = np.linalg.inv(A)
    g = [(1 + t * np.sqrt(3 / 5)) * h / 2 for t in (-1, 0, 1)]; w = [5/9*h/2, 8/9*h/2, 5/9*h/2]
    Kx = np.zeros((12,12)); Ky = Kx.copy(); Kv = Kx.copy(); Kt = Kx.copy(); M = Kx.copy(); f = np.zeros(12)
    for i in range(3):
        for j in range(3):
            q = w[i]*w[j]; x, y = g[i], g[j]
            xx, yy, xy, z = [mono(x, y, *d) @ I for d in ((2,0),(0,2),(1,1),(0,0))]
            Kx += q*np.outer(xx,xx); Ky += q*np.outer(yy,yy); Kv += q*(np.outer(xx,yy)+np.outer(yy,xx)); Kt += 4*q*np.outer(xy,xy); M += q*np.outer(z,z); f += q*z
    return Kx, Ky, Kv, Kt, M, f
KX, KY, KV, KT, MM, FF = element(H)
def bend(E1, E2, G, t, nu=0.3):
    """木目（y）の向き E1、横 E2。[Dx, Dy, Dv, Dt]"""
    n21 = nu * E2 / E1; k = t ** 3 / 12 / (1 - nu * n21)
    return E2 * k, E1 * k, n21 * E1 * k, G * t ** 3 / 12
def solve(s, top_f=5000):
    """s = { outline, holes（mm）, top, back = { e1, e2, g, rho, t }, deep = 中の深さ, arch: [表, 裏] = 板1枚の弾性の底（N/m³）, solid(x, y) = 中まで木の所, load = [[x, y, kg]…], braces }"""
    ol = np.asarray(s['outline']) / 1000; lo, hi = ol.min(0) - H, ol.max(0) + H
    nx, ny = np.ceil((hi - lo) / H).astype(int); cx = lo[0] + (np.arange(nx) + .5) * H; cy = lo[1] + (np.arange(ny) + .5) * H
    X, Y = np.meshgrid(cx, cy, indexing='ij'); body = inside(ol, X, Y)
    holes = [np.asarray(p) / 1000 for p in s['holes']]
    rim = s.get('rim', 0.006)
    part = np.where(body, np.array(s['solid'](X, Y), float), 0) # 木の詰まっている割合（側板の所は、板の厚み ÷ 要素の幅）
    solid = part > 0
    air = body & ~solid
    NX, NY = nx + 1, ny + 1; nid = lambda i, j: i * NY + j
    # 節点は 表 0..N、裏 N..2N。中まで木の所は同じ節点を使う
    N = NX * NY; tie = np.arange(2 * N)
    si, sj = np.nonzero(solid)
    for i, j in zip(si, sj):
        for a, b in ((0,0),(1,0),(1,1),(0,1)): tie[N + nid(i+a, j+b)] = nid(i+a, j+b)
    # 縁の節点: 胴の外の要素に触れる所は動かない
    pad = np.pad(body, 1); edge = np.zeros((NX, NY), bool); used = np.zeros((NX, NY), bool)
    for a in (0,1):
        for b in (0,1): edge |= ~pad[a:a+NX, b:b+NY]; used |= pad[a:a+NX, b:b+NY]
    rows, cols, ks, ms, kf = [], [], [], [], []
    vol = np.zeros(2 * N * 3)
    def put(cells, layer, D, m, found, thin=None, share=None):
        for i, j in cells:
            k = 1 if thin is None else thin[i, j]
            n = [nid(i,j), nid(i+1,j), nid(i+1,j+1), nid(i,j+1)]; n = [tie[layer * N + v] for v in n]
            d = np.array([v * 3 + c for v in n for c in range(3)])
            Dx, Dy, Dv, Dt = D
            K = k ** 3 * (Dx*KX + Dy*KY + Dv*KV + Dt*KT) ; M = k * m * MM; kf.append(((k * found) * MM).ravel()) # 盛り上がりの硬さは、枠から見たたわみに効く
            if share is not None: K = K * share[i, j]; M = M * share[i, j]
            rows.append(np.repeat(d, 12)); cols.append(np.tile(d, 12)); ks.append(K.ravel()); ms.append(M.ravel())
    T, B = s['top'], s['back']; free = list(zip(*np.nonzero(air)))
    # f字孔で切れた所は、板を開ける。細いので、要素の何割が穴かで、硬さと重さを減らす
    sub = (np.arange(5) + .5) / 5 - .5; cover = np.zeros(body.shape)
    for h in holes:
        for a in sub:
            for b in sub: cover += inside(h, X + a * H, Y + b * H) / 25
    open_ = np.where(cover > .45, .05, 1 - .5 * np.minimum(cover, 1))
    put(free, 0, bend(T['e1'], T['e2'], T['g'], T['t']), T['rho'] * T['t'], s['arch'][0], open_)
    put(free, 1, bend(B['e1'], B['e2'], B['g'], B['t']), B['rho'] * B['t'], s['arch'][1])
    if len(si):
        W = s['block']; full = s['deep'] + T['t'] + B['t']
        put(list(zip(si, sj)), 0, bend(W['e1'], W['e2'], W['g'], full), W['rho'] * full, 0, None, part)
    r = lambda v: np.concatenate(v); neck = s['neck']; ND = 6 * N + 2 * len(neck)
    ix = int(round((0 - lo[0]) / H)); column = [j for j in range(NY) if used[ix, j]]; top_j = max(column); heel = [top_j]
    line = [(tie[nid(ix, j)] * 3, tie[nid(ix, j)] * 3 + 2) for j in heel] + [(6*N + 2*k, 6*N + 2*k + 1) for k in range(len(neck))]
    beams = list(neck)
    for k, (l, ei, m) in enumerate(beams):
        d = np.array([*line[k], *line[k+1]]); a = np.array([[12,6*l,-12,6*l],[6*l,4*l*l,-6*l,2*l*l],[-12,-6*l,12,-6*l],[6*l,2*l*l,-6*l,4*l*l]]) * ei / l**3
        b = np.array([[156,22*l,54,-13*l],[22*l,4*l*l,13*l,-3*l*l],[54,13*l,156,-22*l],[-13*l,-3*l*l,-22*l,4*l*l]]) * m * l / 420
        rows.append(np.repeat(d, 4)); cols.append(np.tile(d, 4)); ks.append(a.ravel()); ms.append(b.ravel()); kf.append(np.zeros(16))
    Kf = sp.csr_matrix((r(kf), (r(rows), r(cols))), (ND, ND)); Ks = sp.csr_matrix((r(ks), (r(rows), r(cols))), (ND, ND)); Ms = sp.csr_matrix((r(ms), (r(rows), r(cols))), (ND, ND))
    def near(x, y): return int(round((x - lo[0]) / H)), int(round((y - lo[1]) / H))
    add = sp.lil_matrix((ND, ND)); addK = sp.lil_matrix((ND, ND))
    for x, y, kg in s.get('load', []): v = tie[nid(*near(x/1000, y/1000))] * 3; add[v, v] += kg
    for x, y, k in s.get('posts', []): # 表と裏をつなぐ柱
        a, b = tie[nid(*near(x/1000, y/1000))] * 3, tie[N + nid(*near(x/1000, y/1000))] * 3
        addK[a,a] += k; addK[b,b] += k; addK[a,b] -= k; addK[b,a] -= k
    for x0, y0, x1, y1, ei, m, layer in s.get('braces', []): # 力木。節点をたどる梁（近い節点へ、たわみだけの曲げ）
        L = np.hypot(x1-x0, y1-y0) / 1000; n = max(3, int(L / H)); pts = []
        for k in range(n + 1): v = tie[layer*N + nid(*near((x0+(x1-x0)*k/n)/1000, (y0+(y1-y0)*k/n)/1000))]; pts.append(v*3)
        l = L / n
        for k in range(1, n):
            idx = [pts[k-1], pts[k], pts[k+1]]
            for a, ca in zip(idx, (1,-2,1)):
                for b, cb in zip(idx, (1,-2,1)): addK[a, b] += ei / l**3 * ca * cb
            add[pts[k], pts[k]] += m * l
    Ks = Ks + addK.tocsr(); Ms = Ms + add.tocsr()
    fixed = np.zeros(2*N, bool); fixed[:N] = fixed[N:] = edge.ravel() # 縁は、側板と表裏の箱で硬い1枚の枠。枠ごと、上下と2つの傾きだけ動く
    stiff = np.zeros(2*N, bool) # 厚い壁の所は、向きも枠に従う
    if s.get('wall') is not None:
        for i, j in zip(*np.nonzero(body & np.array(s['wall'](X, Y), bool))):
            for a, b in ((0,0),(1,0),(1,1),(0,1)): stiff[tie[nid(i+a, j+b)]] = True
    jt = max(j for j in range(NY) if used[int(round((0 - lo[0]) / H)), j]); stiff[nid(int(round((0 - lo[0]) / H)), jt)] = True
    present = np.zeros(ND, bool); present[np.unique(r(rows))] = True
    fixed |= stiff; node = np.arange(2 * N); xs, ys_ = lo[0] + (node % N // NY) * H, lo[1] + (node % N % NY) * H
    loose = present.copy(); loose[np.nonzero(fixed)[0] * 3] = False
    for c in (1, 2): loose[np.nonzero(stiff)[0] * 3 + c] = False
    loose = np.nonzero(loose)[0]; F = np.nonzero(fixed & present[:6*N:3])[0]; Z = np.nonzero(stiff & present[:6*N:3])[0]; p0 = len(loose)
    ti = np.concatenate([loose, F*3, F*3, F*3, Z*3+1, Z*3+2]); tj = np.concatenate([np.arange(p0), np.full(len(F), p0), np.full(len(F), p0+1), np.full(len(F), p0+2), np.full(len(Z), p0+1), np.full(len(Z), p0+2)]); tv = np.concatenate([np.ones(p0 + len(F)), xs[F], ys_[F], np.ones(2*len(Z))])
    TT = sp.csr_matrix((tv, (ti, tj)), (ND, p0 + 3))
    shell = sp.lil_matrix((p0+3, p0+3)) # 側板の重さ
    if s.get('ribs'):
        per = [(x, y) for x, y in zip(xs[:N][edge.ravel() & used.ravel()], ys_[:N][edge.ravel() & used.ravel()])]; q = s['ribs'] / len(per)
        for x, y in per: v = np.array([1, x, y]); shell[p0:, p0:] += q * np.outer(v, v)
    T0 = TT.tolil(); T0[:, p0:] = 0; T0 = T0.tocsr()
    A, Mk = (TT.T @ Ks @ TT + T0.T @ Kf @ T0).tocsc(), (TT.T @ Ms @ TT + shell.tocsr()).tocsc()
    lam, V = eigsh(A, k=min(s.get('modes', 220), p0), M=Mk, sigma=-400); V = TT @ V
    order = np.argsort(lam); lam, V = np.maximum(lam[order], 0), V[:, order]; good = lam < (2*np.pi*top_f*1.15)**2; lam, V = lam[good], V[:, good]
    full = V; P = V.shape[1]
    get = lambda layer, i, j: full[tie[layer*N + nid(i, j)] * 3]
    # 空洞の音の固有振動（要素の双一次）
    an = -np.ones((NX, NY), int); q = 0
    for i, j in free:
        for a, b in ((0,0),(1,0),(1,1),(0,1)):
            if an[i+a, j+b] < 0: an[i+a, j+b] = q; q += 1
    ke = np.array([[4,-1,-2,-1],[-1,4,-1,-2],[-2,-1,4,-1],[-1,-2,-1,4]]) / 6; me = np.array([[4,2,1,2],[2,4,2,1],[1,2,4,2],[2,1,2,4]]) * H*H/36
    Ka, Ma = np.zeros((q, q)), np.zeros((q, q))
    # 板のたわみ → 空気の体積の変わり方。4 節点の平均で足す
    for i, j in free:
        d = [an[i,j], an[i+1,j], an[i+1,j+1], an[i,j+1]]; Ka[np.ix_(d,d)] += ke; Ma[np.ix_(d,d)] += me
    al, phi = eigh(Ka, Ma, subset_by_index=[0, min(q - 1, 45)]); al = np.maximum(al, 0); al[al < 1] = 0
    keepa = np.sqrt(al) * C / 2 / np.pi < top_f; al, phi = al[keepa], phi[:, keepa]; Q = len(al)
    W = np.zeros((Q, P))
    for layer in (0, 1):
        w = np.zeros((q, P)); 
        for i in range(NX):
            for j in range(NY):
                if an[i, j] >= 0: w[an[i, j]] = get(layer, i, j)
        W += (1 - 2 * layer) * phi.T @ (Ma @ w) # 裏板は、下へ動くと膨らむ
    # 孔。細長い楕円の孔の通りやすさ + 板の厚み
    pist, info = [], []
    for h in holes:
        S = area(h); p = np.asarray(h); d = p - p.mean(0); L = (d @ np.linalg.svd(d, full_matrices=False)[2][0]).ptp() if hasattr(d, 'ptp') else np.ptp(d @ np.linalg.svd(d, full_matrices=False)[2][0])
        a, b = L / 2, 2 * S / np.pi / L; Kc = np.log(4 * a / b); cond = 1 / (Kc / (np.pi * a) + T['t'] / S)
        hit = [(i, j) for i, j in free if inside(h, np.array([cx[i]]), np.array([cy[j]]))[0]] or [min(free, key=lambda ij: np.hypot(cx[ij[0]] - p[:,0].mean(), cy[ij[1]] - p[:,1].mean()))]
        mean = np.mean([phi[an[i:i+2, j:j+2].ravel()].mean(0) for i, j in hit], 0)
        pist.append((S * mean, RHO * S * S / cond)); info.append((round(S*1e4, 1), round(L*1000), round(cond, 4)))
    nh = len(pist); deep = s['deep']; live = al > 0; na = int(live.sum()); n = P + nh + na
    G = np.zeros((Q, n)); G[:, :P] = W
    for k, (g, _) in enumerate(pist): G[:, P + k] = g
    for c, m_ in enumerate(np.nonzero(live)[0]): G[m_, P + nh + c] = -deep * al[m_]
    KK = np.zeros((n, n)); KK[:P, :P] = np.diag(lam); KK += RHO * C * C / deep * G.T @ G
    MMd = np.concatenate([np.ones(P), [m for _, m in pist], RHO * deep * al[live]]); R = 1 / np.sqrt(MMd)
    ev, U = np.linalg.eigh(KK * R[:, None] * R[None]); f = np.sqrt(np.maximum(ev, 0)) / 2 / np.pi
    amp = (R[:, None] * U); at = lambda x, y, layer=0: get(layer, *near(x/1000, y/1000)) @ amp[:P]
    feet = s.get('feet', 37); b = (at(-feet, 0) + at(feet, 0)) / 2
    prof = [ (at(-20, y) + at(0, y) + at(20, y)) / 3 for y in s.get('ys', (0, 45, 90, 135, 170)) ]
    airy = (U[P:] ** 2).sum(0)
    volume = np.array([ (W[al == 0] @ amp[:P, k]).sum() for k in range(n)])
    pressure = [float(x) for x in np.sqrt(al[live][:4]) * C / 2 / np.pi]
    ok = (f > 20) & (f < top_f)
    return dict(f=f[ok], b=b[ok], prof=np.array(prof)[:, ok], air=airy[ok], holes=info, volume=float(air.sum() * H * H * deep), cavity=pressure, plate=np.sqrt(lam[:8]) / 2 / np.pi)
