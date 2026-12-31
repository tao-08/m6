import json, sys, time, numpy as np; from box import solve, inside
G = json.load(open('geo.json'))
LAM = dict(e1=12.2e9, e2=1.3e9, g=1.1e9, rho=620)            # メイプル・ポプラ・メイプルの3枚重ね
SOLID = {'maple': dict(e1=12.6e9, e2=1.4e9, g=1.3e9, rho=700), 'alder': dict(e1=9.5e9, e2=.75e9, g=.8e9, rho=410), 'ash': dict(e1=12e9, e2=1.1e9, g=1.2e9, rho=600), 'mahogany': dict(e1=10.1e9, e2=.9e9, g=.8e9, rho=560)}
MAPLE = SOLID['maple']
def dist(ol, X, Y):
    p = np.asarray(ol); d = np.full(X.shape, 9e9)
    for a, b in zip(p, np.roll(p, -1, 0)):
        v = b - a; L = v @ v
        if L == 0: continue
        t = np.clip(((X-a[0])*v[0] + (Y-a[1])*v[1]) / L, 0, 1); d = np.minimum(d, np.hypot(X-a[0]-t*v[0], Y-a[1]-t*v[1]))
    return d
def neck_of(g, ymax, wood, heavy=.2):
    long = g['scale'] - ymax; E, rho = wood['e1'], wood['rho']; out = []
    for k in range(20): # 指板 5mm とネック。断面の重ね合わせは instrument_voice.js の section と同じ
        t = (k + .5) / 20; far = 1 - (ymax + long * t) / g['scale']; w = (.043 + .017 * (1 - t)) if g['scale'] < 700 else (.041 + .022 * (1 - t)); hn = .0165 + .002 * (1 - t); z = [hn/2, hn + .0025]; a = [w*hn*.78, w*.005]; e = [E, 11.5e9]; I = [w*hn**3/12*.78*.6, w*.005**3/12]
        ea = sum(p*q for p, q in zip(a, e)); c = sum(p*q*y for p, q, y in zip(a, e, z)) / ea; ei = sum(q*(i + p*(y-c)**2) for p, q, i, y in zip(a, e, I, z)); out.append((long/1000/20, ei, rho*a[0] + 830*a[1]))
    head = .22 if g['scale'] > 700 else .18
    for k in range(4): out.append((head/4, E*.078*.0155**3/12, rho*.078*.0155 + (.36 if g['scale'] > 700 else heavy)/head))
    return out
HOLLOW = ('gt12','gt23','gt24')
KIND = {
  # block = 真ん中の木の幅の半分（mm）、wall = 外周に残す木、t = 表・裏の板の厚み、arch = 板の盛り上がり
  'gt5': dict(block=51, wall=0, t=(5.5,5.5), wood=(LAM,LAM), core=MAPLE, arch=12, extra=10, load=.06),
  'gt12': dict(block=0, wall=0, t=(5.5,5.5), wood=(LAM,LAM), arch=16, extra=0, load=.06, bars=1),
  'gt23': dict(block=0, wall=0, t=(5.5,5.5), wood=(LAM,LAM), arch=16, extra=0, load=.06, bars=1),
  'gt24': dict(block=0, wall=0, t=(5.5,5.5), wood=(LAM,LAM), arch=14, extra=0, load=.06, bars=1),
  'gt16': dict(block=45, wall=12, t=(6,6), own='maple', arch=0, extra=0, load=.06), 'gt17': dict(block=45, wall=12, t=(6,6), own='maple', arch=0, extra=0, load=.06),
  'gt2': dict(block=48, wall=14, t=(9,6), wood=(MAPLE, SOLID['mahogany']), core=SOLID['mahogany'], arch=0, extra=0, load=.06),
  'gt9': dict(block=48, wall=14, t=(9,6), wood=(MAPLE, SOLID['mahogany']), core=SOLID['mahogany'], arch=0, extra=0, load=.06),
  'gt0': dict(block=48, wall=16, t=(6.35,6.35), own='alder', arch=0, extra=0, load=.2), 'gt1': dict(block=48, wall=16, t=(6.35,6.35), own='ash', arch=0, extra=0, load=.15),
  'ba0': dict(block=55, wall=16, t=(6.35,6.35), own='alder', arch=0, extra=0, load=.2), 'ba1': dict(block=55, wall=16, t=(6.35,6.35), own='alder', arch=0, extra=0, load=.2),
}
def run(name, top_f=4000, modes=260):
    g, k = G[name], KIND[name]; woods = k.get('wood') or (SOLID[k['own']],)*2; ol = np.asarray(g['outline'])
    T, B = [dict(w, t=t/1000) for w, t in zip(woods, k['t'])]; wide = np.ptp(ol[:,0]) / 2000; deep = (g['thick'] - sum(k['t']) + k['extra']) / 1000
    arch = [0, 0]
    if k['arch']: R = wide**2 / 2 / (k['arch']/1000); arch = [e * np.sqrt(m['e1']*m['e2']) * m['t'] / R**2 for e, m in ((.05,T), (.30,B))]
    neck = max(g['pickups']) + 25; ymax, ymin = ol[:,1].max(), ol[:,1].min()
    def wall(X, Y): x, y = X*1000, Y*1000; return (dist(ol, x, y) < k['wall']) if k['wall'] else (np.abs(x) < 32) & (y > ymax - 45) # 箱でも、ネックの付け根は木の塊
    def solid(X, Y): return wall(X, Y) | (np.abs(X*1000) < k['block'])
    ribs = 0 if k['wall'] else sum(np.hypot(*(a-b)) for a,b in zip(ol, np.roll(ol,-1,0)))/1000 * .0055 * deep * 650 # 側板
    s = dict(wall=wall, ribs=ribs, outline=g['outline'], holes=[] if g['painted'] else g['holes'], top=T, back=B, block=k.get('core') or MAPLE if name in HOLLOW or k.get('core') else woods[0], neck=neck_of(g, ymax, SOLID['mahogany' if name in ('gt5','gt2') else 'maple']), deep=deep, arch=arch, solid=solid, modes=modes, load=[[-37,0,k['load']/2],[37,0,k['load']/2]])
    if k.get('bars'): # 縦の力木2本と、裏板へ届く支え
        m = 420*.012*.02; ei = 12e9*.012*.02**3/12
        s['braces'] = [[x, ymax*.5, x*1.35, ymin*.7, ei, m, 0] for x in (-40, 40)]
        s['posts'] = [[x, y, 3e6] for x in (-45, 45) for y in (45, -45)] if k['bars'] == 2 else []
        s['load'] += [[x, y, .05] for y in g['pickups'] for x in (-30, 30)]
    return s, solve(s, top_f)
if __name__ == '__main__':
    for n in sys.argv[1:]:
        t = time.time(); _, r = run(n); o = np.argsort(-r['b']**2)[:9]; o = sorted(o)
        print(n, f"{time.time()-t:.0f}s V{r['volume']*1000:.1f}L 孔{[(float(a),b,float(c)) for a,b,c in r['holes']]} 空洞{np.round(r['cavity'])} 揺れ{len(r['f'])}個\n   低い順", ' '.join(f"{f:.0f}{'*' if a>.3 else ''}({b*b:.3f})" for f,b,a in zip(r['f'][:9], r['b'], r['air'])), '\n   大きい順', ' '.join(f"{r['f'][i]:.0f}({r['b'][i]**2:.2f})" for i in o))
        np.savez(f'out_{n}.npz', **{k: r[k] for k in ('f','b','prof','air')})
