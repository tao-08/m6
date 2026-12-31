import json, numpy as np, sys; from box import solve; import run
g = json.load(open('geo.json'))['gt12']; k = 431.8 / np.ptp(np.array(g['outline'])[:,0])
sc = lambda p: (np.array(p) * k).tolist()
et, eb, brace = map(float, sys.argv[1:]); a = .2159; R = a*a / 2 / .0222
t = dict(e1=11.9e9, e2=.75e9, g=.75e9, rho=420, t=.0055); b = dict(e1=12.6e9, e2=1.4e9, g=1.3e9, rho=680, t=.0055)
arch = [e * np.sqrt(m['e1']*m['e2']) * m['t'] / R**2 for e, m in ((et,t), (eb,b))]
x = [[-110,110,110,-140, 12e9*.006*brace**3/12, 420*.006*brace, 0],[110,110,-110,-140, 12e9*.006*brace**3/12, 420*.006*brace, 0]]
ol=np.array(sc(g['outline'])); ymax=ol[:,1].max()
solid=lambda X,Y: (abs(X)<.032)&(Y*1000>ymax-45)
neck=run.neck_of(dict(scale=628.7), ymax, run.MAPLE)
r = solve(dict(solid=solid, wall=solid, ribs=.75, block=run.MAPLE, neck=neck, outline=sc(g['outline']), holes=[sc(h) for h in g['holes']], top=t, back=b, deep=.0762 + .02, arch=arch, braces=x, modes=70, load=[[-37,0,.02],[37,0,.02]]), 700)
print(et, eb, brace, ' '.join(f"{f:.0f}{'*' if a>.3 else ''}({b*b:.1f})" for f, b, a in zip([x for x in r['f']][:16], r['b'], r['air'])))
