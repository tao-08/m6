# 中野 → 新宿の線路から、gen.py 用の line.json と、建物を取る問い合わせ q.txt を作る
# 使い方: 空のフォルダーで line_nakano.py → q.txt を overpass に送って b.json → gen.py nakano（いまの建物の -4900〜-70m だけを入れ替える）
# nakano_own.json は中野 8 番線の停止位置の手前から新宿 7 番線までの線路の形 [m, m]（gen.py の xy と同じ座標。© OpenStreetMap contributors）
import json,math,os
own=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"nakano_own.json")))
S0=-4444 # own の始点の、新宿からの m
cum=[0]
for a,b in zip(own,own[1:]): cum.append(cum[-1]+math.dist(a,b))
def at(s):
    r=s-S0
    if r<0:
        a,b=own[0],own[3]; l=math.dist(a,b); return (a[0]+(b[0]-a[0])/l*r,a[1]+(b[1]-a[1])/l*r)
    r=min(cum[-1],r)
    i=next(i for i in range(len(own)-1) if cum[i+1]>=r)
    k=(r-cum[i])/max(1e-9,cum[i+1]-cum[i])
    return tuple(own[i][j]+(own[i+1][j]-own[i][j])*k for j in (0,1))
P=[at(s) for s in range(-4960,60,8)]
c=[0]
for p,q in zip(P,P[1:]): c.append(c[-1]+math.dist(p,q))
json.dump({"P":P,"cum":c,"s":[-4960+x for x in c]},open("line.json","w"))
xs,ys=[p[0] for p in P],[p[1] for p in P]
ll=lambda x,y: (y/110950+35.69,x/(111320*math.cos(math.radians(35.69)))+139.73)
(a,b),(c,d)=ll(min(xs)-300,min(ys)-300),ll(max(xs)+300,max(ys)+300)
box=f"({a:.5f},{b:.5f},{c:.5f},{d:.5f})"
open("q.txt","w").write(f'[out:json][timeout:170];(way["building"]{box};way["leisure"~"park|garden"]{box};way["natural"="wood"]{box};way["landuse"~"forest|grass|cemetery"]{box};);out tags geom;')
