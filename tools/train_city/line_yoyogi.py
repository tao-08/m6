# 千駄ケ谷の先 → 新宿の各駅停車（西行き）の線路から、gen.py 用の line.json を作る
# 使い方: 空のフォルダーで line_yoyogi.py → 建物を b.json に置く → gen.py yoyogi
# b.json は api.openstreetmap.org の map.json（範囲 139.6955,35.680,139.712,35.6985）の way に、点の座標を geometry として入れたもの
# yoyogi_own.json は train_view3d_yoyogi.js の線路の形 [m, m]（gen.py の xy と同じ座標、-460m から 10m おき。© OpenStreetMap contributors）
import json,math,os
P=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"yoyogi_own.json")))
def on(a,b,n):  # 端から先は、まっすぐ延ばす
    l=math.dist(a,b); return [[b[0]+(b[0]-a[0])/l*20*i,b[1]+(b[1]-a[1])/l*20*i] for i in range(1,n)]
head=on(P[1],P[0],26)[::-1]
P=head+P+on(P[-2],P[-1],8)
c=[0]
for p,q in zip(P,P[1:]): c.append(c[-1]+math.dist(p,q))
base=c[len(head)]
json.dump({"P":P,"cum":c,"s":[x-base-460 for x in c]},open("line.json","w"))
