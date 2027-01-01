# 使い方: 空のフォルダーで rail.json（線路と駅、overpass）を置き、line.py → q.txt を overpass に送って b.json → gen.py
import json,math,heapq,sys
d=json.loads(open("rail.json",encoding="utf-8",errors="replace").read())
pos={};g={}
LAT0=35.69
def xy(lat,lon): return ((lon-139.73)*111320*math.cos(math.radians(LAT0)),(lat-LAT0)*110950)
for e in d["elements"]:
    if e["type"]!="way": continue
    nm=e["tags"].get("name") or ""
    k=1 if nm in ("中央本線","中央線","JR中央線") else (1.3 if not nm else 2.5)
    if e["tags"].get("tunnel") and "中央" not in nm: k*=3
    ns=e["nodes"]
    for n,p in zip(ns,e["geometry"]): pos[n]=xy(p["lat"],p["lon"])
    for a,b in zip(ns,ns[1:]):
        w=math.dist(pos[a],pos[b])*k; g.setdefault(a,[]).append((b,w)); g.setdefault(b,[]).append((a,w))
chuo={n for e in d["elements"] if e["type"]=="way" and e["tags"].get("name")=="中央本線" for n in e["nodes"]}
def near(lat,lon):
    q=xy(lat,lon); return min(chuo,key=lambda n:math.dist(pos[n],q))
def path(a,b):
    D={a:0};P={};h=[(0,a)]
    while h:
        d_,u=heapq.heappop(h)
        if u==b: break
        if d_>D[u]: continue
        for v,w in g[u]:
            if d_+w<D.get(v,1e18): D[v]=d_+w;P[v]=u;heapq.heappush(h,(d_+w,v))
    out=[b]
    while out[-1]!=a: out.append(P[out[-1]])
    return out[::-1]
stations=[("新宿",0,35.6896,139.7006),("代々木",700,35.68365,139.70200),("千駄ヶ谷",1700,35.68127,139.71136),("信濃町",2400,35.68002,139.72049),("四ツ谷",3700,35.68603,139.73062),("市ケ谷",4417,35.69135,139.73555),("飯田橋",5710,35.70155,139.74450),("水道橋",6632,35.70205,139.75374),("御茶ノ水",7820,35.6996,139.76502)]
extra=stations[5:8]; stations=stations[:5]+stations[8:]
ids=[near(a,b) for _,_,a,b in stations]
line=[];marks=[0]
for a,b in zip(ids,ids[1:]):
    p=path(a,b)
    line += p if not line else p[1:]
    marks.append(len(line)-1)
P=[pos[n] for n in line]
cum=[0]
for a,b in zip(P,P[1:]): cum.append(cum[-1]+math.dist(a,b))
real=[cum[i] for i in marks]
for (n,s,_,_),r in zip(stations,real): print(n,s,round(r),file=sys.stderr)
game=[s for _,s,_,_ in stations]
# extend both ends
def ext(p0,p1,L):
    d=math.dist(p0,p1); return (p1[0]+(p1[0]-p0[0])/d*L, p1[1]+(p1[1]-p0[1])/d*L)
P=[ext(P[8],P[0],400)]+P+[ext(P[-9],P[-1],600)]
cum=[-400]+cum+[cum[-1]+600]
for n,sg,a,b in extra:
    q=xy(a,b); i=min(range(len(P)),key=lambda i:math.dist(P[i],q)); print(n,sg,round(cum[i]),round(math.dist(P[i],q)),file=sys.stderr)
    stations.append((n,sg,a,b)); real.append(cum[i]); game.append(sg)
real,game=map(list,zip(*sorted(zip(real,game))))
def to_s(r):
    if r<=real[0]: return r
    for i in range(len(real)-1):
        if r<=real[i+1]: return game[i]+(r-real[i])/(real[i+1]-real[i])*(game[i+1]-game[i])
    return game[-1]+r-real[-1]
json.dump({"P":P,"cum":cum,"s":[to_s(c) for c in cum]},open("line.json","w"))
# coarse polyline for overpass
out=[];last=-999
for p,c in zip(P,cum):
    if c-last>=90: out.append(p);last=c
ll=",".join(f"{p[1]/110950+LAT0:.5f},{p[0]/(111320*math.cos(math.radians(LAT0)))+139.73:.5f}" for p in out)
open("q.txt","w").write(f'[out:json][timeout:170];(way["building"](around:260,{ll});way["leisure"~"park|garden|pitch|stadium|track"](around:300,{ll});way["natural"~"wood|water"](around:300,{ll});way["landuse"~"forest|grass|cemetery"](around:300,{ll});way["highway"~"motorway|primary|trunk"](around:150,{ll}););out tags geom;')
# rail.json の問い合わせ:
# [out:json];(way["railway"="rail"](35.676,139.697,35.705,139.768);node["railway"="station"](35.676,139.697,35.705,139.768););out geom;
