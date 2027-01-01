import json,math,os,re,sys,random
# 引数なし: 新宿 → 御茶ノ水。tokyo: 御茶ノ水から先（line_tokyo.py）。nakano: 中野 → 新宿（line_nakano.py）
# akiba: 各駅停車の西行きに沿う秋葉原 → 御茶ノ水（line_akiba.py）。快速の線路とは別の線に沿うので、別の表（A と G）に入れる
# yoyogi: 各駅停車の西行きに沿う千駄ケ谷の先 → 新宿（line_yoyogi.py）。別の表（Y と Z）に入れる
# 作った範囲だけを、いまのデータと入れ替える
TOKYO="tokyo" in sys.argv[1:]
NAKANO="nakano" in sys.argv[1:]
AKIBA="akiba" in sys.argv[1:]
YOYOGI="yoyogi" in sys.argv[1:]
FROM,TO=(-900,1200) if YOYOGI else (7837,8640) if AKIBA else (8034,10880) if TOKYO else (-4900,-70) if NAKANO else (-60,8034)
L=json.load(open("line.json")); P=L["P"]; CUM=L["cum"]; S=L["s"]
LAT0=35.69
def xy(lat,lon): return ((lon-139.73)*111320*math.cos(math.radians(LAT0)),(lat-LAT0)*110950)
# 200m ごとの粗い索引
grid={}
for i in range(len(P)-1):
    for k in range(int(math.dist(P[i],P[i+1])//50)+1):
        t=k*50/max(1e-9,math.dist(P[i],P[i+1]))
        x=P[i][0]+(P[i+1][0]-P[i][0])*t; y=P[i][1]+(P[i+1][1]-P[i][1])*t
        grid.setdefault((int(x//100),int(y//100)),set()).add(i)
def project(q):
    cx,cy=int(q[0]//100),int(q[1]//100)
    segs=set()
    for r in (4,8,20,80):
        for a in range(cx-r,cx+r+1):
            for b in range(cy-r,cy+r+1): segs|=grid.get((a,b),set())
        if segs: break
    best=None
    for i in segs:
        a,b=P[i],P[i+1]; dx,dy=b[0]-a[0],b[1]-a[1]; l2=dx*dx+dy*dy
        if not l2: continue
        t=max(0,min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/l2))
        px,py=a[0]+dx*t,a[1]+dy*t; d=math.hypot(q[0]-px,q[1]-py)
        if best is None or d<best[0]:
            l=math.sqrt(l2)
            x=((q[0]-px)*dy-(q[1]-py)*dx)/l  # 右が正
            best=(d,i,t,x)
    d,i,t,x=best
    s=S[i]+(S[i+1]-S[i])*t
    # 向きは前後 30m の平均
    def at(r):
        for j in range(len(CUM)-1):
            if CUM[j+1]>=r:
                k=(r-CUM[j])/max(1e-9,CUM[j+1]-CUM[j]); return (P[j][0]+(P[j+1][0]-P[j][0])*k,P[j][1]+(P[j+1][1]-P[j][1])*k)
        return P[-1]
    r=CUM[i]+(CUM[i+1]-CUM[i])*t
    a,b=at(r-30),at(r+30)
    h=(b[0]-a[0],b[1]-a[1]); n=math.hypot(*h); h=(h[0]/n,h[1]/n)
    return s,(x if x>=0 else -d) if False else math.copysign(d,x),h
def hull(pts):
    pts=sorted(set(pts))
    if len(pts)<3: return pts
    def cr(o,a,b): return (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0])
    lo=[];up=[]
    for p in pts:
        while len(lo)>1 and cr(lo[-2],lo[-1],p)<=0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up)>1 and cr(up[-2],up[-1],p)<=0: up.pop()
        up.append(p)
    return lo[:-1]+up[:-1]
def obb(pts):
    h=hull(pts); best=None
    for a,b in zip(h,h[1:]+h[:1]):
        ang=math.atan2(b[1]-a[1],b[0]-a[0]); c,s=math.cos(ang),math.sin(ang)
        us=[p[0]*c+p[1]*s for p in h]; vs=[-p[0]*s+p[1]*c for p in h]
        ar=(max(us)-min(us))*(max(vs)-min(vs))
        if best is None or ar<best[0]:
            mu,mv=(max(us)+min(us))/2,(max(vs)+min(vs))/2
            best=(ar,ang,max(us)-min(us),max(vs)-min(vs),(mu*c-mv*s,mu*s+mv*c))
    return best
def simplify(p,tol):
    """閉じた多角形から、なくても形が tol m 以上変わらない点を抜く"""
    p=list(p)
    while len(p)>4:
        best=None
        for i,q in enumerate(p):
            a,b=p[i-1],p[(i+1)%len(p)]
            dx,dy=b[0]-a[0],b[1]-a[1]; l=math.hypot(dx,dy) or 1e-9
            d=abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)/l
            if best is None or d<best[0]: best=(d,i)
        if best[0]>tol: break
        p.pop(best[1])
    return p
def area(p): return abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(p,p[1:]+p[:1])))/2
d=json.loads(open("b.json",encoding="utf-8",errors="replace").read())
random.seed(1)
B=[];trees=[]
def inside(p,poly):
    x,y=p;c=False
    for a,b in zip(poly,poly[1:]+poly[:1]):
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]: c=not c
    return c
for e in d["elements"]:
    t=e.get("tags",{})
    if "geometry" not in e: continue
    pts=[xy(p["lat"],p["lon"]) for p in e["geometry"]]
    if "building" in t:
        kind=t["building"]
        if kind in ("train_station","roof","bridge","construction") or t.get("railway") or t.get("location")=="underground" or t.get("layer","0").startswith("-"): continue
        p=pts[:-1] if pts[0]==pts[-1] else pts
        if len(p)<3: continue
        A=area(p)
        if A<35: continue
        ar,ang,w,l,c=obb(p)
        s,x,h=project(c)
        if not FROM<s<TO or abs(x)>270 or abs(x)<7: continue
        def num(v):
            try: return float(str(v).split(";")[0].replace("m","").strip())
            except: return None
        H=num(t.get("height")); lv=num(t.get("building:levels"))
        if H is None:
            if lv: H=lv*3.2+0.6
            else: H=((15 if A<80 else 22 if A<200 else 29 if A<600 else 34) if TOKYO or AKIBA or YOYOGI else (6.5 if A<80 else 9.5 if A<200 else 14 if A<600 else 20))*(0.8+random.random()*0.55)
        H=max(4,min(H,200))
        if abs(x)>120 and A<170 and H<14: continue
        if abs(x)>200 and A<350 and H<20: continue
        # 向き。線路の進む向きからの角度（右回りが正）
        rel=math.atan2(h[1],h[0])-ang
        k=round(rel/(math.pi/2)); rel-=k*math.pi/2
        # ang の辺（長さ w）が進む向きに近いなら w が奥行き方向
        along,across=(w,l) if k%2==0 else (l,w)
        resid=kind in ("apartments","residential","house","dormitory") or (A<130 and H<13)
        school=kind in ("school","university","hospital","public")
        r=random.random()
        if H>45: look=2 if r<0.6 else 0
        elif resid: look=1 if r<0.45 else 4 if r<0.6 else 5 if r<0.75 else 6 if r<0.9 else 3
        elif school: look=3 if r<0.5 else 5
        else: look=0 if r<0.5 else 2 if r<0.65 else 5 if r<0.78 else 4 if r<0.86 else 6
        tone=[0,1,2,3,4,6,7][int(random.random()*7)]
        if look==2: tone=[5,10,11,14][int(random.random()*4)]
        if look==4: tone=[9,15,13][int(random.random()*3)]
        row=[round(s),round(x),round(across),round(along),round(math.degrees(rel)),round(H),look,tone]
        if abs(x)-across/2<105:  # 近い建物は地図の形のまま。[横, 進む向き] を中心から 0.5m 単位で
            poly=[(((q[0]-c[0])*h[1]-(q[1]-c[1])*h[0]),((q[0]-c[0])*h[0]+(q[1]-c[1])*h[1])) for q in simplify(p,1.0)]
            if sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(poly,poly[1:]+poly[:1]))<0: poly.reverse()
            for u,v in poly: row+=[round(u*2),round(v*2)]
        B.append(tuple(row))
    else:
        kind=t.get("leisure") or t.get("natural") or t.get("landuse")
        if kind not in ("park","garden","wood","forest","grass","cemetery"): continue
        if len(pts)<3 or pts[0]!=pts[-1]: continue
        p=pts[:-1]
        if area(p)<150: continue
        step=12 if kind in("wood","forest") else 17
        xs=[q[0] for q in p]; ys=[q[1] for q in p]
        x=min(xs)
        while x<max(xs):
            y=min(ys)
            while y<max(ys):
                q=(x+random.uniform(-3,3),y+random.uniform(-3,3))
                if inside(q,p):
                    s,xx,_=project(q)
                    if FROM<s<TO and 10<abs(xx)<240 and (kind!="grass" or random.random()<0.3) and (abs(xx)<110 or random.random()<0.55): trees.append((round(s),round(xx)))
                y+=step
            x+=step
B.sort(); trees=sorted(set(trees))
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../v3/assets/train_view3d_city_data.js")
old=open(out,encoding="utf-8").read()
def rows(key):
    m=re.search(r"\b"+key+r": '([^']*)'",old)
    return [tuple(map(int,q.split())) for q in m.group(1).split(";")] if m else []
def kept(key):  # 作り直さないほうの区間は、いまのまま
    return [q for q in rows(key) if q[0]<=FROM or q[0]>=TO]
new={k:rows(k) for k in "BTAGYZ"}
if YOYOGI: new.update(Y=B,Z=trees)
elif AKIBA: new.update(A=B,G=trees)
else: new.update(B=sorted(B+kept("B")),T=sorted(set(trees+kept("T"))))
text="".join("  %s: '%s',\n"%(k,";".join(" ".join(map(str,b)) for b in v)) for k,v in new.items())
open(out,"w").write("/* 線路から 270m までの建物と木。gen_city.py で作る。© OpenStreetMap contributors (ODbL)\n * 建物: s x 幅(線路と直角) 奥行き(線路の向き) 向き(度) 高さ 見た目 色 [近い建物は形の点 x s …（中心から 0.5m 単位、上から左回り）]\n * B 建物・T 木は快速の線路、A 建物・G 木は各駅停車の線路（7836m から先）、Y 建物・Z 木は同じく 1200m から新宿の側に沿う */\nconst trainCityData = {\n"+text+"};\n")
print({k:len(v) for k,v in new.items()})
