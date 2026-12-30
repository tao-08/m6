# 秋葉原 → 御茶ノ水の各駅停車（西行き）の線路から、gen.py 用の line.json を作る
# 使い方: 空のフォルダーで line_akiba.py → 建物を b.json に置く → gen.py akiba
# b.json は api.openstreetmap.org の map.json（範囲 139.7625,35.6962,139.7740,35.7012）の way に、点の座標を geometry として入れたもの
# akiba_own.json は train_view3d_local.js の線路の形 [m, m]（gen.py の xy と同じ座標、7836m から 10m おき。© OpenStreetMap contributors）
import json,math,os
P=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"akiba_own.json")))
a,b=P[-2],P[-1]; l=math.dist(a,b)
P+=[[b[0]+(b[0]-a[0])/l*20*i,b[1]+(b[1]-a[1])/l*20*i] for i in range(1,8)]
c=[0]
for p,q in zip(P,P[1:]): c.append(c[-1]+math.dist(p,q))
json.dump({"P":P,"cum":c,"s":[7836+x for x in c]},open("line.json","w"))
