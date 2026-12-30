# 御茶ノ水 → 東京の線路から、gen.py 用の line.json と、建物を取る問い合わせ q.txt を作る
# 使い方: 空のフォルダーで line_tokyo.py → q.txt を overpass に送って b.json → gen.py tokyo（いまの建物に、8034m から先だけを入れ替える）
# tokyo_own.json は下りホームの手前から東京 1 番線の車止めまでの線路の形 [m, m]（gen.py の xy と同じ座標。© OpenStreetMap contributors）
import json,math,os
own=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"tokyo_own.json")))
S0=7726 # own の始点の、新宿からの m
cum=[0]
for a,b in zip(own,own[1:]): cum.append(cum[-1]+math.dist(a,b))
def at(r):
    r=max(0,min(cum[-1],r))
    i=next(i for i in range(len(own)-1) if cum[i+1]>=r)
    k=(r-cum[i])/max(1e-9,cum[i+1]-cum[i])
    return tuple(own[i][j]+(own[i+1][j]-own[i][j])*k for j in (0,1))
P=[at(s-S0) for s in range(7880,10290,8)]
a,b=P[-6],P[-1]; l=math.dist(a,b); u=((b[0]-a[0])/l,(b[1]-a[1])/l)
P+=[(b[0]+u[0]*i*20,b[1]+u[1]*i*20) for i in range(1,31)] # 車止めの先 600m
c=[0]
for p,q in zip(P,P[1:]): c.append(c[-1]+math.dist(p,q))
json.dump({"P":P,"cum":c,"s":[7880+x for x in c]},open("line.json","w"))
ll=",".join(f"{y/110950+35.69:.5f},{x/(111320*math.cos(math.radians(35.69)))+139.73:.5f}" for x,y in P[::10])
open("q.txt","w").write(f'[out:json][timeout:170];(way["building"](around:260,{ll});way["leisure"~"park|garden"](around:300,{ll});way["natural"="wood"](around:300,{ll});way["landuse"~"forest|grass|cemetery"](around:300,{ll}););out tags geom;')
