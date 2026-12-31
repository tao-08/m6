# 箱物の胴の揺れの計算

`v3/assets/instrument_box_data.js`（楽器の音が使う表）を作る道具。本番には上がらない。

```
pip install numpy scipy
mkdir -p /tmp/box && cd /tmp/box && cp <このフォルダ>/* .   # 途中のファイルが多いので、写して使う
node <このフォルダ>/geo.mjs                                  # 輪郭・f字孔・ピックアップの位置 → geo.json
OMP_NUM_THREADS=1 python3 run.py gt0 gt1 gt2 gt5 gt9 gt12 gt16 gt17 gt23 gt24 ba0 ba1   # 形ごとに 10〜60 秒
python3 bake.py <リポジトリ>/v3/assets/instrument_box_data.js gt0 gt1 gt2 gt5 gt9 gt12 gt16 gt17 gt23 gt24 ba0 ba1
```

- `box.py` 計算の中身。表板・裏板は木目で硬さの違う板、真ん中の木は表と裏をつなぐ詰まった所、側板は硬い枠、ネックは梁、中の空気は固有振動と f字孔の出入り
- `run.py` の `KIND` 形ごとの寸法。真ん中の木の幅・外の壁・板の厚み・盛り上がり
- `bench.py` 17インチのアーチトップの実測（VSA Papers 2021、完成品）との比較。`python3 bench.py 0.05 0.3 0.010`

| 揺れ | 実測 Hz | 計算 Hz |
| --- | --- | --- |
| 空気 | 138 | 144 |
| 表板 | 223 | 223 |
| 裏板 | 268 | 260 |
| 表板の縦 | 304 | 302 |

盛り上がりの硬さの係数（表 0.05、裏 0.30）と力木の高さは、この実測に合わせて決めた。ほかの形にも同じ係数を使う。

板の厚み、リッケンバッカー・レスポール・PRS の中の寸法、グレッチの力木は、公表値がなく推定。
