/*
 * =====================================================================
 *  assets/instrument_surface.js — 楽器シミュレーターの塗装の表面
 * =====================================================================
 *  木目・使い込んだ加工・ピックガードの模様・ステッカーを、材質のシェーダーで描く。instrument_real.js の材質に重ねる。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { G_RECTS, G_TONES } from './face_instrument_meta.js';
import { NECK_KIND, woodCut } from './guitar_rules.js';

const linear = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(', ')})`;
const vec4 = (r) => `vec4(${r.map((v) => v.toFixed(5)).join(', ')})`;

/*
 * 木目。頂点を増やさず、材質が楽器の中の位置から描く。質感の名前の「:種類-濃さ-加工」は gtGrain・gtGrainDepth・gtAge の番号
 * 1 虎杢, 2 柾目, 3 板目, 4 キルト, 5 バーズアイ, 6 波杢, 7 縮み杢, 8 斑杢, 9 さざ波杢, 10 白縞虎杢, 11 大虎杢, 12（空き。布袋柄は hotei で重ねる）, 13 淡虎杢, 14 柾目（アルダー）, 15 淡板目（アルダー）, 16 粗板目（アッシュ）, 17 粗柾目（アッシュ）, 18 細柾目（メイプル）, 19 大板目（メイプル）, 20〜22 マホガニー・ウォルナット・ローズウッドの板目, 23〜25 マホガニー・ウォルナット・ローズウッドの柾目, 26〜29 アッシュとメイプルの板目・柾目。s = 木の幅の向き（側面は厚みで続ける）、y = ネックの向き。単位は m
 */
const WOOD_DEPTHS = [0.45, 1, 1.7]; // ネックと指板の木目の濃さ。元が淡いので、段階の差を広く取る

/* 胴の木目（grain()）の平均の明るさ。これで割り戻し、木目があっても塗装色の平均の明るさを変えない。木目の式を直したら測り直す。染めた杢（6〜11）は平均が暗くならないので入れない */
const GRAIN_MEAN = { 1: 0.907, 2: 0.801, 3: 0.866, 4: 0.824, 5: 0.855, 13: 0.986, 14: 0.991, 15: 0.969, 16: 0.955, 17: 0.955, 18: 0.989, 19: 0.986, 20: 0.967, 21: 0.963, 22: 1.047, 23: 0.984, 24: 1.042, 25: 1.033, 26: 0.958, 27: 0.959, 28: 0.998, 29: 0.991 };

export const GRAIN = `
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float gFine(vec2 p) { return smoothstep(0.55, 0.9, gNoise(p)) * (1.0 - smoothstep(0.4, 1.2, fwidth(p.x))); } // 遠くで細かすぎる筋は消す
float gCloud(vec2 p) { return 0.55 * gNoise(p) + 0.3 * gNoise(p * 2.1 + 17.0) + 0.15 * gNoise(p * 4.3 + 41.0); }
// 導管。列ごとにずれた短い線。size = [列の幅, 線の間隔]、many = 線のある割合。遠くで細かすぎるときは平均の濃さにする
float gPores(vec2 p, vec2 size, float many) {
  vec2 q = p / size;
  float col = floor(q.x);
  q.y += gHash(vec2(col, 3.7)) * 19.0;
  float id = gHash(vec2(col, floor(q.y)) + 0.5);
  float reach = 0.15 + 0.35 * fract(id * 7.0);
  float dash = step(id, many) * (0.4 + 0.6 * fract(id * 31.0)) * (1.0 - smoothstep(reach * 0.6, reach, abs(fract(q.y) - 0.5))) * (1.0 - smoothstep(0.2, 0.5, abs(fract(q.x) - 0.5)));
  return mix(dash, many * 0.22, smoothstep(0.6, 1.5, fwidth(q.x)));
}
// ここからネックと指板の樹種。まっすぐ通る縞にせず、実物の写真と同じく、山形に流れる年輪・短く途切れる筋・細かい粒で描く
float woodFine(vec2 p, vec2 freq) { vec2 q = p * freq; return mix(gNoise(q), 0.5, smoothstep(0.5, 1.4, max(fwidth(q.x), fwidth(q.y)))); } // 遠くで細かすぎる粒はならす
// 板目の年輪。中心のずれた山形が木の向きに重なる。返り値は年輪の番号（小数は輪の中の位置）
float woodRings(vec2 q, float many) {
  float mid = q.x - 0.012 + 0.05 * (gNoise(vec2(q.y * 5.0, 3.0)) - 0.5);
  return many * woodTrait.x * (sqrt(mid * mid + 0.00012) * 80.0 + woodTrait.w * (q.y * 17.0 + 4.4 * gNoise(q * vec2(20.0, 11.0))) + 0.2 * gNoise(q * vec2(70.0, 26.0)));
}
// 年輪の線。片側だけがにじむ細い線で、輪ごとに濃さが違い、途中で薄れる。width = 線の太さ（m）
float woodLine(vec3 p, vec2 q, float many, float width) {
  float ring = woodRings(q, many);
  float step1 = max(length(vec2(dFdx(ring), dFdy(ring))), 0.0001) / max(length(vec2(length(dFdx(p)), length(dFdy(p)))), 0.000001); // 1m あたりの輪の数
  float t = fract(ring);
  float line = exp(-(1.0 - t) / step1 / width) * smoothstep(0.0, 0.08, 1.0 - t + 0.08);
  float power = gHash(vec2(floor(ring), 5.0)); power = 0.3 + 0.7 * power * power;
  return line * power * smoothstep(0.15, 0.6, gNoise(q * vec2(30.0, 13.0) + 9.0)) * (1.0 - smoothstep(0.35, 0.9, fwidth(ring)));
}
// メイプル: 絹のような細かい粒と、ぼんやりした照りのむら。茶色い年輪は少しだけ
float mapleGrain(vec3 p, float many, float strong) {
  vec2 q = vec2(p.x + p.z * 0.6, p.y);
  float shimmer = gCloud(q * vec2(38.0, 24.0) + vec2(q.y * 14.0, 0.0)) - 0.5;
  float speck = 0.6 * woodFine(q, vec2(1500.0, 650.0)) + 0.4 * woodFine(q + 0.3, vec2(620.0, 330.0)) - 0.5;
  float fleck = gPores(q, vec2(0.0009, 0.007), 0.07);
  float ripple = (gNoise(vec2(q.x * 34.0 + 2.0 * gNoise(q * 25.0), q.y * 150.0)) - 0.5) * smoothstep(0.35, 0.7, gNoise(q * vec2(28.0, 17.0) + 4.0)); // 所々に浮く横向きの照り
  return 1.0 - 0.17 * shimmer - 0.12 * speck - 0.14 * fleck - 0.13 * woodTrait.z * ripple - strong * woodTrait.y * woodLine(p, q, many, 0.0016);
}
// ローズウッドの仲間: 赤茶と黒が短く入りまじり、黒い導管が散る。shortness = 筋の短さ、deep = 濃淡の強さ
float roseGrain(vec3 p, float shortness, float deep) {
  shortness *= mix(0.75, 1.2, woodTrait.w); // 柾目寄りは筋が長い
  deep *= mix(0.75, 1.0, woodTrait.y);
  vec2 q = vec2(p.x + p.z * 0.6, p.y);
  q.x += 0.009 * (gCloud(q * vec2(20.0, 9.0)) - 0.5) + 0.0012 * gNoise(q * vec2(160.0, 60.0));
  float broad = gNoise(vec2(q.x * 95.0 + 1.5 * gNoise(q * vec2(40.0, 14.0)), q.y * shortness * 0.45));
  float broken = 0.6 * woodFine(q, vec2(420.0, shortness)) + 0.4 * woodFine(q + 0.7, vec2(900.0, shortness * 2.4));
  float tone = smoothstep(0.25, 0.75, 0.45 * broad + 0.55 * broken);
  float pores = gPores(q, vec2(0.00055, 0.0055), 0.42) + 0.7 * gPores(q + 0.4, vec2(0.0008, 0.009), 0.25);
  return 1.0 + deep * (0.45 - tone) - 0.4 * pores;
}
// エボニー: ほとんど黒一色。ごく細かい導管だけ
float ebonyGrain(vec3 p) {
  vec2 q = vec2(p.x + p.z * 0.6, p.y);
  return 1.05 - 0.5 * (gCloud(q * vec2(60.0, 16.0)) - 0.5) - 0.35 * (woodFine(q, vec2(1100.0, 90.0)) - 0.5) - 0.3 * gPores(q, vec2(0.0005, 0.005), 0.35);
}
// ウォルナット: 山形の年輪に沿った、にじんだ濃淡と導管
float walnutGrain(vec3 p) {
  vec2 q = vec2(p.x + p.z * 0.6, p.y);
  float t = fract(woodRings(q, 0.8));
  float band = smoothstep(0.1, 0.8, t) * (1.0 - smoothstep(0.85, 1.0, t));
  return 1.1 - 0.26 * band - 0.24 * (gCloud(q * vec2(40.0, 14.0)) - 0.5) - 0.16 * (woodFine(q, vec2(900.0, 70.0)) - 0.5) - 0.28 * gPores(q, vec2(0.0007, 0.007), 0.35);
}
// 胴の樹種。年輪は、中央のずれた山形が木の向きに重なる。steep = 山形の間隔（1m あたり）。0 なら柾目
float bodyRings(vec2 q, float many, float steep) {
  float mid = q.x - 0.03 + 0.05 * (gCloud(vec2(q.y * 3.2, q.x * 2.0)) - 0.5);
  float bend = 2.2 * (gCloud(vec2(q.x * 9.0, q.y * 4.0)) - 0.5) + 0.3 * gNoise(vec2(q.x * 70.0, q.y * 24.0));
  return many * (steep > 0.0 ? sqrt(mid * mid + 0.0009) + 0.006 * bend : q.x * (0.75 + 0.5 * gNoise(vec2(q.x * 7.0, 2.0))) + 0.05 * mid + 0.004 * bend) + steep * q.y;
}
// アルダー: 短い繊維と、にじんだ幅の広い帯。導管は細く、所々に短い茶色の筋
float alderGrain(vec2 q, float many, float steep, float strong) {
  float ring = bodyRings(q, many, steep), t = fract(ring), power = gHash(vec2(floor(ring), 4.0));
  float band = smoothstep(0.2, 0.92, t) * (1.0 - smoothstep(0.93, 1.0, t)) * (0.25 + 0.75 * power) * (0.6 + 0.4 * smoothstep(0.1, 0.55, gNoise(q * vec2(14.0, 6.0) + 3.0))); // 帯は薄くなっても消さない（同じ場所がいつも抜けて見えるため）
  float fibre = 0.6 * woodFine(q, vec2(1100.0, 130.0)) + 0.4 * woodFine(q + 0.4, vec2(480.0, 60.0)) - 0.5;
  return 1.04 - strong * band - 0.17 * fibre - 0.13 * (gCloud(q * vec2(20.0, 7.0)) - 0.5) - 0.3 * gPores(q, vec2(0.0016, 0.022), 0.05) - 0.1 * gPores(q + 0.2, vec2(0.0006, 0.006), 0.4);
}
// アッシュ: 年輪ごとに太い導管が集まって、途切れ途切れの濃い線になる。その片側に薄くにじむ
float ashGrain(vec2 q, float many, float steep) {
  float ring = bodyRings(q, many, steep), t = fract(ring), power = 0.45 + 0.55 * gHash(vec2(floor(ring), 6.0));
  float far = smoothstep(0.35, 1.0, fwidth(ring));
  float line = mix(smoothstep(0.62, 0.86, t) * (1.0 - smoothstep(0.93, 1.0, t)), 0.2, far), haze = mix(smoothstep(0.1, 0.8, t) * (1.0 - smoothstep(0.93, 1.0, t)), 0.4, far);
  float pores = gPores(q, vec2(0.0007, 0.0075), 0.3 + 0.6 * line);
  return 1.05 - 0.13 * haze * power - line * power * (0.13 + 0.42 * pores) - 0.12 * pores * (1.0 - line) - 0.12 * (woodFine(q, vec2(900.0, 40.0)) - 0.5) - 0.12 * (gCloud(q * vec2(16.0, 5.0)) - 0.5);
}
// メイプル: 明るくなめらかな地に、細い茶色の年輪
float mapleBody(vec2 q, float many, float steep) {
  float ring = bodyRings(q, many, steep), t = fract(ring), power = gHash(vec2(floor(ring), 8.0));
  float line = mix(smoothstep(0.72, 0.95, t) * (1.0 - smoothstep(0.95, 1.0, t)), 0.12, smoothstep(0.35, 1.0, fwidth(ring)));
  float speck = 0.6 * woodFine(q, vec2(1300.0, 520.0)) + 0.4 * woodFine(q + 0.3, vec2(560.0, 260.0)) - 0.5;
  return 1.02 - 0.27 * line * (0.25 + 0.75 * power) - 0.05 * smoothstep(0.0, 0.9, t) * power - 0.12 * speck - 0.14 * (gCloud(q * vec2(22.0, 13.0)) - 0.5) - 0.2 * gPores(q, vec2(0.0011, 0.009), 0.03);
}
// マホガニーの柾目: 平らな地に、細く短い導管がびっしり並ぶ。遠目には筋がならされて目立たない
float mahoganyStraight(vec2 q) {
  return 1.02 - 0.06 * (gCloud(q * vec2(90.0, 6.0)) - 0.5) - 0.24 * gPores(q, vec2(0.00045, 0.0055), 0.5) - 0.18 * gPores(q + 0.3, vec2(0.0007, 0.009), 0.25);
}
// マホガニーの板目: 幅の広い淡い山形の帯と、長めの導管
float mahoganyFlat(vec2 q) {
  float ring = bodyRings(q, 62.0, 11.0), t = fract(ring), power = 0.4 + 0.6 * gHash(vec2(floor(ring), 12.0));
  float band = smoothstep(0.1, 0.85, t) * (1.0 - smoothstep(0.88, 1.0, t)) * power;
  return 1.07 - 0.24 * band - 0.14 * (gCloud(q * vec2(120.0, 8.0)) - 0.5) - 0.28 * gPores(q, vec2(0.0008, 0.014), 0.35 + 0.3 * band) - 0.16 * gPores(q + 0.3, vec2(0.0013, 0.026), 0.2);
}
// ウォルナットの板目: 大きくうねる山形に、濃いにじんだ帯と細い黒い線
float walnutFlat(vec2 q) {
  vec2 w = q + vec2(0.014 * (gCloud(q * vec2(17.0, 8.0)) - 0.5), 0.006 * (gNoise(q * vec2(30.0, 12.0)) - 0.5));
  float ring = bodyRings(w, 75.0, 14.0), t = fract(ring), power = 0.3 + 0.7 * gHash(vec2(floor(ring), 13.0));
  float band = smoothstep(0.15, 0.75, t) * (1.0 - smoothstep(0.82, 1.0, t)) * power;
  float line = smoothstep(0.76, 0.9, t) * (1.0 - smoothstep(0.92, 1.0, t)) * (1.0 - smoothstep(0.35, 1.0, fwidth(ring)));
  return 1.12 - 0.42 * band - 0.22 * line - 0.3 * (gCloud(w * vec2(34.0, 11.0)) - 0.5) - 0.22 * gPores(q, vec2(0.0009, 0.008), 0.3);
}
// ローズウッドの板目: 不規則な山形の黒い筋と赤茶の地、黒い導管
float rosewoodFlat(vec2 q) {
  vec2 w = q + vec2(0.018 * (gCloud(q * vec2(21.0, 7.0)) - 0.5) + 0.002 * gNoise(q * vec2(140.0, 45.0)), 0.0);
  float ring = bodyRings(w, 120.0, 17.0), t = fract(ring), power = 0.35 + 0.65 * gHash(vec2(floor(ring), 14.0));
  float far = smoothstep(0.35, 1.0, fwidth(ring));
  float line = mix(smoothstep(0.5, 0.72, t) * (1.0 - smoothstep(0.8, 0.98, t)), 0.25, far) * power * smoothstep(0.1, 0.6, gNoise(q * vec2(24.0, 10.0) + 6.0));
  return 1.16 - 0.66 * line - 0.3 * (gCloud(w * vec2(90.0, 6.0)) - 0.5) - 0.3 * gPores(q, vec2(0.0007, 0.007), 0.4);
}
// ウォルナットの柾目: まっすぐ寄りの濃淡の帯を、途切れさせる
float walnutStraight(vec2 q) {
  vec2 w = q + vec2(0.005 * (gCloud(q * vec2(25.0, 7.0)) - 0.5), 0.0);
  float ring = bodyRings(w, 150.0, 0.0), t = fract(ring), power = 0.3 + 0.7 * gHash(vec2(floor(ring), 15.0));
  float band = mix(smoothstep(0.2, 0.8, t) * (1.0 - smoothstep(0.85, 1.0, t)), 0.35, smoothstep(0.35, 1.0, fwidth(ring))) * power * (0.4 + 0.6 * smoothstep(0.15, 0.65, gNoise(q * vec2(26.0, 9.0) + 2.0)));
  return 1.13 - 0.48 * band - 0.34 * (gCloud(w * vec2(60.0, 5.0)) - 0.5) - 0.3 * gPores(q, vec2(0.0008, 0.008), 0.4);
}
// ローズウッドの柾目: 細く詰まった黒い筋が、短く途切れて並ぶ
float rosewoodStraight(vec2 q) {
  vec2 w = q + vec2(0.004 * (gCloud(q * vec2(21.0, 7.0)) - 0.5) + 0.001 * gNoise(q * vec2(140.0, 45.0)), 0.0);
  float ring = bodyRings(w, 300.0, 0.0), t = fract(ring), power = 0.35 + 0.65 * gHash(vec2(floor(ring), 16.0));
  float line = mix(smoothstep(0.45, 0.7, t) * (1.0 - smoothstep(0.8, 0.98, t)), 0.25, smoothstep(0.35, 1.0, fwidth(ring))) * power * smoothstep(0.1, 0.6, gNoise(q * vec2(40.0, 14.0) + 6.0));
  return 1.14 - 0.56 * line - 0.3 * (gCloud(w * vec2(100.0, 6.0)) - 0.5) - 0.3 * gPores(q, vec2(0.0006, 0.006), 0.45);
}
// 1枚の板を抜いた胴。表・裏・掘った底は同じ木目（裏は左右反転で見える）にし、厚みで木目がずれるのは側面と壁だけ
vec3 plank(vec3 p, vec3 n) { return vec3(p.xy, p.z * (1.0 - smoothstep(0.3, 0.9, abs(n.z)))); }
float grain(vec3 p) {
  float s = p.x + p.z * 0.6 + 0.004 * gNoise(vec2(p.y * 7.0, 1.0)), y = p.y;
  float pores = 0.22 * gFine(vec2(s * 1100.0, y * 45.0)) + 0.14 * gFine(vec2(s * 420.0, y * 9.0));
#if GRAIN_KIND == 34
  return mapleGrain(p, 1.0, 0.29);
#elif GRAIN_KIND == 35
  return roseGrain(p, 34.0, 0.66);
#elif GRAIN_KIND == 36
  return roseGrain(p + 0.21, 20.0, 0.62); // パーフェローは筋がやや長く、濃淡がはっきり
#elif GRAIN_KIND == 37
  return ebonyGrain(p);
#elif GRAIN_KIND == 38
  return mapleGrain(p, 1.0, 0.42) - 0.12 * (gNoise(vec2(p.y * 210.0 + 5.0 * gNoise(p.xy * 60.0), p.x * 40.0)) - 0.5); // 焼いたメイプルは年輪が濃く、横の杢も浮く
#elif GRAIN_KIND == 39
  return walnutGrain(p);
#elif GRAIN_KIND == 41
  return alderGrain(vec2(p.x + p.z * 0.6, p.y), 70.0, 0.0, 0.16);
#elif GRAIN_KIND == 42
  return ashGrain(vec2(p.x + p.z * 0.6, p.y), 190.0, 0.0);
#elif GRAIN_KIND == 2 || GRAIN_KIND == 40 // マホガニーのような、短い導管と淡い帯
  float w = s + 0.014 * gCloud(vec2(s * 6.0, y * 3.5)) + 0.05 * y;
  float cloud = gCloud(vec2(w * 26.0, y * 2.6));
  float many = 0.25 + 0.5 * cloud;
  return 1.06 - 0.26 * smoothstep(0.3, 0.75, cloud) - 0.2 * gCloud(vec2(w * 150.0, y * 9.0))
    - 0.26 * gPores(vec2(w, y), vec2(0.0007, 0.012), many) - 0.2 * gPores(vec2(w + 0.3, y), vec2(0.0012, 0.026), many * 0.6);
#elif GRAIN_KIND == 3 // 中心のずれた山形の年輪。輪ごとに濃さが違い、濃い所に導管が集まる
  float w = s - 0.02 + 0.05 * (gCloud(vec2(s * 5.0, y * 4.0)) - 0.5);
  float up = y + 0.2, rise = 0.095 * (1.0 - exp(-abs(up) * 3.6));
  float ring = length(vec2(w, rise)) * 95.0 + 1.5 * gCloud(vec2(s * 16.0, y * 6.0)) + 0.35 * gNoise(vec2(s * 90.0, y * 22.0));
  float t = fract(ring), power = 0.35 + 0.65 * gHash(vec2(floor(ring), 1.0));
  float band = smoothstep(0.15, 0.8, t) * (1.0 - smoothstep(0.86, 1.0, t)) * power;
  float dark = gPores(vec2(s, y), vec2(0.0009, 0.010), 0.25 + 0.7 * band);
  return 1.04 - 0.3 * band - 0.1 * gCloud(vec2(s * 150.0, y * 12.0)) - dark * (0.14 + 0.55 * band);
#elif GRAIN_KIND == 14
  return alderGrain(vec2(s, y), 70.0, 0.0, 0.16);
#elif GRAIN_KIND == 15
  return alderGrain(vec2(s, y), 85.0, 9.0, 0.27);
#elif GRAIN_KIND == 16
  return ashGrain(vec2(s, y), 130.0, 13.0);
#elif GRAIN_KIND == 17
  return ashGrain(vec2(s, y), 190.0, 0.0);
#elif GRAIN_KIND == 18
  return mapleBody(vec2(s, y), 210.0, 0.0);
#elif GRAIN_KIND == 19
  return mapleBody(vec2(s, y), 95.0, 15.0);
#elif GRAIN_KIND == 26
  return ashGrain(vec2(s, y), 75.0, 16.0);
#elif GRAIN_KIND == 27
  return ashGrain(vec2(s, y), 320.0, 0.0);
#elif GRAIN_KIND == 28
  return mapleBody(vec2(s, y), 100.0, 0.0);
#elif GRAIN_KIND == 29
  return mapleBody(vec2(s, y), 180.0, 13.0);
#elif GRAIN_KIND == 20
  return mahoganyFlat(vec2(s, y));
#elif GRAIN_KIND == 21
  return walnutFlat(vec2(s, y));
#elif GRAIN_KIND == 23
  return mahoganyStraight(vec2(s, y));
#elif GRAIN_KIND == 24
  return walnutStraight(vec2(s, y));
#elif GRAIN_KIND == 25
  return rosewoodStraight(vec2(s, y));
#elif GRAIN_KIND == 22
  return rosewoodFlat(vec2(s, y));
#elif GRAIN_KIND == 1
  float wave = 0.5 + 0.5 * sin(6.2832 * (y * 105.0 + sqrt(p.x * p.x + 0.0004) * 18.0 + 1.6 * gNoise(vec2(s * 32.0, y * 22.0))));
  return 1.06 - pores * 0.6 - 0.45 * wave * wave * (0.35 + 0.65 * gNoise(vec2(s * 40.0 + 7.0, y * 60.0)));
#elif GRAIN_KIND == 13
  // 染めていない虎杢。ほぼまっすぐな横縞が中央に集まり、側へ向かって消える。中央で鏡写し
  float x = abs(p.x);
  float a = y * 92.0 + x * 3.0 + 0.45 * gCloud(vec2(x * 14.0, y * 16.0)) + 0.9 * gNoise(vec2(y * 38.0, 0.0)); // 最後は縞の太さのむら
  float band = smoothstep(-0.35, 1.0, sin(6.2832 * a)) * (1.0 - smoothstep(0.4, 1.0, fwidth(y * 92.0)));
  float where = 0.3 + 0.7 * smoothstep(0.2, 0.75, gNoise(vec2(x * 18.0, y * 46.0)));
  float centre = 1.0 - 0.9 * smoothstep(0.035, 0.135, x);
  return 1.06 - 0.34 * band * where * centre - 0.12 * (gCloud(vec2(x * 9.0, y * 40.0)) - 0.5) - pores * 0.4;
#elif GRAIN_KIND == 4
  vec2 q = vec2(s * 60.0, y * 95.0); q += 1.3 * vec2(gNoise(q * 0.6 + 3.0), gNoise(q * 0.6 + 11.0));
  float cell = abs(sin(q.x * 1.57 + 0.8 * sin(q.y * 1.57)) * cos(q.y * 1.57));
  return 1.08 - pores * 0.5 - 0.45 * (1.0 - smoothstep(0.0, 0.75, cell));
#elif GRAIN_KIND == 5
  vec2 q = vec2(s * 125.0, y * 105.0), cell = floor(q);
  float eye = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = cell + vec2(float(i), float(j));
    if (gHash(c) < 0.5) continue;
    float d = length((q - c - 0.2 - 0.6 * vec2(gHash(c + 5.0), gHash(c + 9.0))) * vec2(1.0, 0.75));
    eye = max(eye, (1.0 - smoothstep(0.1, 0.2, d)) + 0.45 * smoothstep(0.17, 0.25, d) * (1.0 - smoothstep(0.25, 0.36, d)));
  }
  return 1.0 - pores - 0.38 * eye - 0.1 * gNoise(vec2(s * 60.0, y * 3.0));
#else
  return 1.0;
#endif
}
#if GRAIN_KIND > 5 && GRAIN_KIND < 13
/* 染めた杢。明るい筋 1〜濃い筋 0。tilt = 見る角度。傾けると明暗の筋が動く */
float dyed(vec3 p, float tilt) {
  float x = sqrt(p.x * p.x + 0.00015), y = p.y, side = p.x > 0.0 ? 9.0 : 0.0; // 中央で鏡写し。合わせ目は丸めて線や尖りを出さない。side は縮み杢だけ
#if GRAIN_KIND == 6
  float a = y * 82.0 + x * 20.0 + 3.4 * gCloud(vec2(x * 19.0, y * 15.0)) + 0.7 * gNoise(vec2(x * 85.0, y * 50.0));
  float wave = 0.5 + 0.5 * sin(6.2832 * a + tilt * 2.4);
  return mix(0.5, smoothstep(0.08, 0.9, wave), 0.3 + 0.7 * smoothstep(0.15, 0.6, gNoise(vec2(x * 30.0, y * 42.0)))) - 0.12 * gNoise(vec2(x * 380.0, y * 24.0));
#elif GRAIN_KIND == 7
  float a = y * 84.0 + 5.5 * gCloud(vec2(p.x * 17.0 + side, y * 10.0)) + 1.2 * gNoise(vec2(p.x * 75.0, y * 55.0));
  float crease = 1.0 - abs(sin(3.1416 * a + tilt * 1.6));
  float where = smoothstep(0.25, 0.65, gCloud(vec2(p.x * 30.0 + 4.0, y * 24.0)));
  return 0.9 - 0.6 * crease * where - 0.4 * smoothstep(0.35, 0.7, gCloud(vec2(p.x * 11.0, y * 7.0))) - 0.16 * gNoise(vec2(p.x * 300.0, y * 26.0));
#elif GRAIN_KIND == 10
  // 胴を横切る、長くてほぼまっすぐな細い縞。太さと間隔のむらがあり、淡い筋と濃い筋が重なる。中央で貼り合わせた鏡写しで、細い筋と明るさは左右で少し違う
  float right = p.x > 0.0 ? 1.0 : 0.0;
  float along = y + x * 0.04 + 0.0035 * (gNoise(vec2(x * 17.0, y * 11.0)) - 0.5) + 0.0016 * (gNoise(vec2(x * 55.0, y * 40.0)) - 0.5) + tilt * 0.0022;
  float wave = sin(6.2832 * (along * 112.0 + 1.2 * gNoise(vec2(x * 4.0, along * 48.0)))) * (0.5 + 0.5 * gNoise(vec2(x * 15.0 + 47.0, along * 65.0)));
  float wide = gNoise(vec2(x * 8.0 + 3.0, along * 140.0));                       // 縞の濃淡
  float mid = gNoise(vec2(x * 14.0 + 11.0 + right * 7.0, along * 270.0));        // 細い筋
  float thin = gNoise(vec2(x * 30.0 + 29.0 + right * 13.0, along * 540.0));      // 糸のような筋
  // まっすぐ通るごく細い線。うねらせず、胴の端から端へ長く走る。淡い線と濃い線
  float flat_ = y + x * 0.04 + 0.0008 * (gNoise(vec2(x * 9.0, y * 11.0)) - 0.5) + tilt * 0.0022;
  float fine = (1.0 - smoothstep(0.03, 0.17, abs(gNoise(vec2(x * 4.0 + 61.0 + right * 5.0, flat_ * 390.0)) - 0.5))) * smoothstep(0.2, 0.6, gNoise(vec2(x * 7.0 + 83.0, flat_ * 120.0)));
  float gleam = (1.0 - smoothstep(0.03, 0.17, abs(gNoise(vec2(x * 4.0 + 97.0 + right * 9.0, flat_ * 350.0)) - 0.5))) * smoothstep(0.25, 0.65, gNoise(vec2(x * 7.0 + 5.0, flat_ * 110.0)));
  float streak = 0.42 * wave + 0.5 * (wide - 0.5) + 0.62 * (mid - 0.5) + 0.42 * (thin - 0.5);
  float light = 0.6 + 0.82 * streak - 0.24 * fine + 0.26 * gleam
    + 0.34 * (gCloud(vec2(x * 11.0 + right * 3.0, y * 16.0)) - 0.5)             // 淡いまだら
    + right * 0.09 - 0.045                                                      // 貼り合わせた左右の差
    - 0.14 * (gNoise(vec2(p.x * 700.0, y * 130.0)) - 0.5);                      // 木の導管
  return clamp(mix(light, 0.58, smoothstep(0.55, 1.2, fwidth(y * 125.0))), 0.0, 1.0); // 遠くでは平均の濃さ
#elif GRAIN_KIND == 11
  // 胴を横切る太い縞。1本ずつ間隔と濃さが違い、途中で切れたり分かれたりする
  float a = y * 78.0 + x * 12.0 + 1.9 * gCloud(vec2(x * 15.0, y * 18.0)) + 0.5 * gNoise(vec2(x * 60.0, y * 45.0));
  float band = 0.5 + 0.5 * sin(6.2832 * a + tilt * 2.4);
  float strong = 0.2 + 0.8 * smoothstep(0.25, 0.75, gNoise(vec2(x * 22.0, y * 100.0)));
  return clamp(0.55 + (smoothstep(0.1, 0.9, band) - 0.55) * strong * 0.9 - 0.26 * gNoise(vec2(x * 340.0, y * 20.0)) + 0.12, 0.0, 1.0);
#elif GRAIN_KIND == 8
  float blot = gCloud(vec2(p.x * 24.0 + 1.6 * gNoise(vec2(p.x * 40.0, y * 50.0)), y * 40.0 + 1.6 * gNoise(vec2(p.x * 45.0 + 8.0, y * 60.0))) + tilt * 0.12);
  float streak = gCloud(vec2(p.x * 26.0, y * 150.0)), fibre = gNoise(vec2(p.x * 260.0, y * 18.0));
  float mass = smoothstep(0.44, 0.62, blot + 0.16 * (streak - 0.5) + 0.05 * (fibre - 0.5));
  return 0.97 - 0.62 * mass * (0.35 + 0.65 * streak) - 0.2 * smoothstep(0.35, 0.65, gCloud(vec2(p.x * 9.0 + 3.0, y * 16.0))) - 0.1 * fibre;
#else
  vec2 q = vec2(x * 34.0, y * 62.0);
  q += 0.9 * vec2(gNoise(q * 0.7 + 3.0), gNoise(q * 0.7 + 11.0));
  float lens = abs(sin(q.x * 1.57 + 1.1 * sin(q.y * 1.57)) * cos(q.y * 1.57));
  float fine = 0.5 + 0.5 * sin(6.2832 * (y * 150.0 + 1.1 * gCloud(vec2(x * 20.0, y * 20.0))) + tilt * 3.0);
  fine = mix(fine, 0.5, smoothstep(0.3, 0.8, fwidth(y * 150.0)));
  return clamp(0.15 + 0.6 * smoothstep(0.05, 0.6, lens + 0.12 * tilt) + 0.35 * fine, 0.0, 1.0);
#endif
}
#endif
#if GLITTER > 0
/*
 * 粒のラメ。粒ごとに向きが違い、見る角度で光る粒が入れ替わる。返り値 = [地の明るさ, 光る量]
 * 粒の大きさは約1mm。離れて見ると画面の点より細かくなるので、見える大きさまで粗い粒へ切り替える
 */
vec2 glitterAt(vec3 p, vec3 look, float freq) {
  // 面の向きごとに2方向だけを見る。側面は厚みの向きも使う
  vec3 n = abs(normalize(vFace));
  vec2 q = (n.z > 0.6 ? p.xy : n.x > n.y ? p.yz : p.xz) * freq, c = floor(q), id = c;
  float near = 9.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 k = c + vec2(float(i), float(j));
    float d = length(q - k - vec2(gHash(k + 1.3), gHash(k + 7.9)));
    if (d < near) { near = d; id = k; }
  }
  float a = gHash(id + 13.1), b = gHash(id + 29.7), d = gHash(id + 41.3);
  float shine = pow(0.5 + 0.5 * sin(dot(look, vec3(cos(a * 6.2832), sin(a * 6.2832), 0.4)) * (12.0 + 12.0 * b) + d * 6.2832), 9.0);
  return vec2(0.42 + 0.72 * b, shine * (1.0 - smoothstep(0.35, 0.65, near)) * (0.35 + 0.95 * a));
}
vec2 glitter(vec3 p, vec3 look) {
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float level = clamp(log2(max(1.0, pixel * 2400.0)), 0.0, 3.0), base = floor(level);
  vec2 near = glitterAt(p, look, 1000.0 / exp2(base)), far = glitterAt(p + 0.37, look, 500.0 / exp2(base));
  vec2 fine = glitterAt(p + 0.71, look, 1700.0 / exp2(base));
  return mix(max(near, fine * 0.8), max(far, near * 0.8), level - base);
}
#endif
#if STAIN_KIND > 0
/* 藍で染めた木。中央で鏡写し。写真のとおり、斜めの継ぎ目の上は横へ流れる筋、下はブリッジを囲む弧に、地の木の色が残る。inside = 縁 0〜内側 1 */
vec3 stain(vec3 p, float inside) {
  float x = abs(p.x), y = p.y, side = p.x > 0.0 ? 9.0 : 0.0;
  float fleck = gNoise(p.xy * 1100.0), hair = gNoise(vec2(p.x * 520.0, y * 70.0));
  vec3 navy = vec3(0.008, 0.016, 0.034), blue = vec3(0.034, 0.080, 0.155), steel = vec3(0.115, 0.180, 0.225), slate = vec3(0.055, 0.070, 0.070);
  vec3 tan1 = vec3(0.245, 0.155, 0.058), tan2 = vec3(0.480, 0.365, 0.180), burn = vec3(0.022, 0.011, 0.005);
  // s = 継ぎ目からの高さ。v = 筋を横切る向き、u = 筋に沿う向き
  float s = y + 0.084 + 0.58 * x + 0.010 * (gCloud(vec2(x * 30.0 + side, 2.0)) - 0.5);
  float low = 1.0 - smoothstep(-0.003, 0.004, s);
  float up = y + x * mix(0.58, -0.10, smoothstep(0.0, 0.17, s)) + 0.024 * (gCloud(vec2(x * 12.0 + side, y * 10.0)) - 0.5);
  float arc = length(vec2(x + 0.012, (y + 0.105) * 0.62)) + 0.045 * (gCloud(vec2(x * 13.0 + side, y * 13.0)) - 0.5);
  float v = mix(up, arc, low), u = mix(x, atan(x + 0.012, -(y + 0.105)) * 0.10, low);
  v += 0.0022 * gNoise(vec2(u * 140.0 + side, v * 160.0));
  float band = gCloud(vec2(v * mix(62.0, 48.0, low), u * 12.0 + 4.0)), f1 = 1.0 - abs(2.0 * gNoise(vec2(v * 190.0 + 4.0, u * 17.0 + side)) - 1.0), thin = gCloud(vec2(v * 430.0, u * 32.0 + side));
  float patchy = gCloud(vec2(x * 19.0 + side, y * 21.0 + 6.0));
  vec3 c = mix(navy, blue, smoothstep(0.30, 0.60, 0.6 * band + 0.4 * patchy));
  c = mix(c, steel, 0.8 * smoothstep(0.44, 0.68, 0.35 * band + 0.35 * thin + 0.3 * patchy));
  c = mix(c, vec3(0.080, 0.100, 0.098) * (0.45 + 1.1 * band), 0.75 * smoothstep(0.35, 0.62, gCloud(vec2(x * 9.0, y * 10.0) + 40.0) + 0.16 * low)); // 尾側は灰色がかる
  // 木の色: 上は腰からピックガードの脇に集まる筋、下は弧に沿ったかすれ
  float waist = (1.0 - smoothstep(0.05, 0.16, x)) * (1.0 - 0.5 * smoothstep(0.06, 0.13, y));
  float where = smoothstep(0.36, 0.60, gCloud(vec2(v * 30.0 + 20.0, u * 15.0 + 3.0)) + 0.13 * waist - 0.03);
  float line = smoothstep(0.70, 0.96, f1) * smoothstep(0.30, 0.60, gNoise(vec2(u * 45.0 + side, v * 80.0)));
  float haze = smoothstep(0.42, 0.72, 0.4 * band + 0.35 * thin + 0.25 * fleck);
  float seam = (1.0 - smoothstep(0.0, 0.0035, abs(s - 0.002))) * smoothstep(0.03, 0.06, x) * smoothstep(0.25, 0.6, gNoise(vec2(x * 60.0 + side, 1.0)));
  c = mix(c, mix(tan1, tan2, thin), clamp(line * (0.12 + 0.68 * where) * (1.0 - 0.45 * low) + haze * where * mix(0.55, 0.62, low) + 0.55 * seam, 0.0, 0.9));
  float dark = smoothstep(0.66, 0.92, 1.0 - abs(2.0 * gNoise(vec2(v * 240.0 + 77.0, u * 19.0 + side)) - 1.0));
  c = mix(c, burn, dark * 0.85 * where * waist * (1.0 - low));
  c *= 0.74 + 0.32 * hair + 0.32 * (fleck - 0.5);
  return mix(c * vec3(0.36, 0.48, 0.64), c, inside); // 縁は濃い藍
}
#endif
`;
/*
 * 使い込んだ加工。1 ウェザーチェック（塗装の長いひび）, 2 エイジド・ライト（縁の擦れと小さな傷）,
 * 3 エイジド・ヘビー（弾き込んだジャズマスターの写真に合わせた、角・肘・くびれの塗装はげと細かい網目のひび）, 4 エイジド・スーパーヘビー（塗装が半分以上はげる）
 * n = 面の向き。角の丸みは向きから見分ける。はげる場所は胴の中の位置（m）で決める
 */
const AGE = `
float ageCracks(vec3 p) {
  // 実物の写真のとおり、髪の毛ほどの線が約1cmおきに並び、所々で途切れる。間をつなぐ線は少ない
  float v = p.y * 92.0 + 2.6 * gCloud(vec2(p.x * 7.0, p.y * 5.0)) + 0.5 * gNoise(vec2(p.x * 34.0, p.y * 30.0)) + 0.16 * gNoise(vec2(p.x * 120.0, p.y * 90.0));
  float id = floor(v), thick = max(0.012, fwidth(v) * 0.62);
  float line = (1.0 - smoothstep(thick * 0.35, thick, abs(fract(v) - 0.5))) * smoothstep(0.34, 0.46, gNoise(vec2(p.x * 13.0 + id * 7.3, id * 3.1)));
  float w = p.x * 34.0 + 1.8 * gCloud(vec2(p.x * 6.0 + 30.0, p.y * 9.0)) + 0.3 * gNoise(vec2(p.x * 60.0, p.y * 70.0));
  float jd = floor(w), thin = max(0.006, fwidth(w) * 0.62);
  float across = (1.0 - smoothstep(thin * 0.35, thin, abs(fract(w) - 0.5))) * smoothstep(0.64, 0.7, gNoise(vec2(p.y * 24.0 + jd * 5.7, jd * 2.3)));
  float far = fwidth(p.y) * 920.0; // 1画素が何 mm か。線より粗いときは、太く見える分だけ薄くする
  return max(line, across) * mix(1.0, 0.72, smoothstep(0.15, 1.0, far));
}
// 太さの変わる線分までの距離。内側が負
float ageStroke(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return length(p - a - d * t) - mix(ra, rb, t);
}
// 網目の細かいひび。升ごとの点の境目
float ageCraze(vec2 p) {
  vec2 q = p * 330.0 + 1.2 * vec2(gNoise(p * 160.0), gNoise(p * 160.0 + 40.0)), c = floor(q);
  float a = 9.0, b = 9.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 k = c + vec2(float(i), float(j));
    float d = length(q - k - vec2(gHash(k + 2.0), gHash(k + 6.0)));
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return mix(1.0 - smoothstep(0.03, 0.16, b - a), 0.2, smoothstep(0.3, 0.9, fwidth(q.x)));
}
// 表の、手や肘でこすれて下の色が透ける所
float ageRub(vec3 p, vec3 n) {
  float d = ageStroke(p.xy, vec2(-0.082, 0.02), vec2(-0.075, -0.11), 0.03, 0.045);
  return step(0.3, n.z) * (1.0 - smoothstep(-0.03, 0.03, d + 0.05 * (gCloud(p.xy * 30.0) - 0.5)));
}
// 返り値 x = 木肌の見える量, y = はげた縁に残る下塗りの量
vec2 ageWorn(vec3 p, vec3 n) {
  float z = abs(n.z), rough = gCloud(p.xy * 26.0 + p.z * 40.0), fine = gCloud(p.xy * 130.0 + p.z * 90.0);
  float corner = smoothstep(0.12, 0.45, z) * (1.0 - smoothstep(0.8, 0.985, z));
  vec2 c = floor(p.xy * 34.0), f = fract(p.xy * 34.0);
  float dent = step(AGE_KIND == 2 ? 0.78 : AGE_KIND == 3 ? 0.84 : 0.6, gHash(c + 3.0)) * step(0.9, z) * (1.0 - smoothstep(AGE_KIND == 2 ? 0.05 : 0.01, AGE_KIND == 2 ? 0.16 : 0.11, length((f - 0.3 - 0.4 * vec2(gHash(c + 5.0), gHash(c + 8.0))) * vec2(1.0, 0.5 + gHash(c + 1.0))) + (AGE_KIND == 2 ? 0.12 : 0.4) * (fine - 0.5)));
  if (AGE_KIND == 2) {
  float v = corner * 0.5 + (rough - 0.5) * 0.95 + (fine - 0.5) * 0.3;
  return vec2(max(smoothstep(0.25, 0.30, v), dent), 0.0);
  }
  // 木の目に沿って縦に裂けた輪郭にする
  float tear = 0.022 * (gCloud(vec2(p.x * 75.0, p.y * 20.0) + p.z * 30.0) - 0.5) + 0.011 * (gCloud(vec2(p.x * 420.0, p.y * 60.0)) - 0.5) + 0.006 * (fine - 0.5);
  float d = 1.0;
  if (n.z > -0.3) {
    d = min(ageStroke(p.xy, vec2(-0.112, 0.18), vec2(-0.080, 0.058), 0.017, 0.013), ageStroke(p.xy, vec2(-0.064, 0.182), vec2(-0.040, 0.172), 0.006, 0.006));
    d = min(d, ageStroke(p.xy, vec2(-0.120, 0.045), vec2(-0.158, -0.055), 0.005, 0.009));
    d = min(d, ageStroke(p.xy, vec2(0.128, 0.070), vec2(0.116, 0.015), 0.005, 0.003));
    d = min(d, min(ageStroke(p.xy, vec2(-0.057, -0.068), vec2(-0.057, -0.086), 0.005, 0.004), ageStroke(p.xy, vec2(-0.045, -0.068), vec2(-0.045, -0.096), 0.005, 0.003)));
    d = min(d, ageStroke(p.xy, vec2(0.038, 0.137), vec2(0.044, 0.133), 0.003, 0.002));
  } else {
    d = min(ageStroke(p.xy, vec2(-0.045, -0.02), vec2(-0.015, -0.07), 0.022, 0.028), ageStroke(p.xy, vec2(-0.118, 0.06), vec2(-0.140, -0.02), 0.008, 0.006));
  }
  if (AGE_KIND == 4) {
  if (n.z > -0.3) {
    d = min(d, ageStroke(p.xy, vec2(-0.105, 0.17), vec2(-0.100, 0.03), 0.040, 0.030));
    d = min(d, ageStroke(p.xy, vec2(-0.105, 0.01), vec2(-0.095, -0.13), 0.040, 0.060));
    d = min(d, ageStroke(p.xy, vec2(-0.05, -0.17), vec2(0.06, -0.18), 0.030, 0.022));
    d = min(d, ageStroke(p.xy, vec2(0.125, 0.16), vec2(0.120, 0.02), 0.014, 0.012));
  } else d = min(d, ageStroke(p.xy, vec2(-0.05, 0.10), vec2(-0.01, -0.12), 0.050, 0.085));
  d += 0.10 * (gCloud(p.xy * vec2(34.0, 17.0) + p.z * 40.0) - 0.47); // 塗装の島を残す
  d -= 0.028 * corner;
  } else {
  d = min(d, 0.03 - 0.024 * corner - 0.045 * (rough - 0.5)); // 縁の欠け
  }
  d += tear;
  float wood = max(1.0 - smoothstep(-0.0006, 0.0006, d), dent);
  return vec2(wood, (1.0 - smoothstep(0.0008, 0.0026, d)) * (1.0 - wood));
}`;
/** マーブル模様のピックガード。流した絵の具のような筋。1 白とグレー, 2 赤紫, 3 ホワイトパール（貝のような、向きのそろわない細い筋の入ったかけら）, 4 オーロラパール（白い細かい粒が淡い虹色に光る） */
export const MARBLE_KINDS = { 16: 1, 17: 2, 13: 3, 19: 4, abalone: 5, tortoise: 6, redtortoise: 7 }; // ピックガードの色の番号（英字はバインディングの柄と、絵の付くピックガードのべっ甲） → 模様
const MARBLE = `
#if MARBLE_KIND == 6
// べっ甲。黒に近い茶の地に、琥珀色のまだら
vec3 marble(vec2 p, vec3 look, out float shine) {
  shine = 0.0;
  float blot = gCloud(p * 330.0 + 2.5 * vec2(gNoise(p * 160.0), gNoise(p * 160.0 + 30.0))), deep = gCloud(p * 90.0 + 30.0);
  vec3 c = mix(vec3(0.020, 0.008, 0.005), vec3(0.13, 0.035, 0.010), smoothstep(0.42, 0.56, blot));
  return mix(c, vec3(0.36, 0.11, 0.022), smoothstep(0.52, 0.68, blot) * smoothstep(0.4, 0.62, deep));
}
#elif MARBLE_KIND == 7
// 赤茶のべっ甲。ピックガードの色「べっ甲」と同じ色あい
vec3 marble(vec2 p, vec3 look, out float shine) {
  shine = 0.0;
  vec2 q = p * 105.0;
  q += 1.6 * vec2(gCloud(q * 1.05 + 3.0), gCloud(q * 1.05 + 41.0));
  float v = 0.55 * gCloud(q * 0.85) + 0.45 * gCloud(q * 2.1 + 17.0);
  vec3 c = mix(vec3(0.022, 0.003, 0.003), vec3(0.085, 0.006, 0.005), smoothstep(0.36, 0.52, v));
  c = mix(c, vec3(0.20, 0.011, 0.006), smoothstep(0.5, 0.64, v));
  return mix(c, vec3(0.42, 0.045, 0.009), smoothstep(0.62, 0.78, v));
}
#elif MARBLE_KIND > 2
vec3 marble(vec2 p, vec3 look, out float shine) {
  shine = 0.0;
  vec2 q = p * (MARBLE_KIND > 3 ? vec2(205.0, 180.0) : vec2(125.0, 105.0));
  q += 1.5 * vec2(gCloud(p * 70.0), gCloud(p * 70.0 + 19.0)) + 0.35 * vec2(gNoise(p * 420.0), gNoise(p * 420.0 + 27.0));
  vec2 c = floor(q), at = vec2(0.0), id = vec2(0.0);
  float near = 9.0, next = 9.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 k = c + vec2(float(i), float(j)), r = q - k - vec2(gHash(k + 1.0), gHash(k + 5.0));
    float turn = gHash(k + 8.0) * 3.1416, d = length(vec2(dot(r, vec2(cos(turn), sin(turn))) * 0.6, dot(r, vec2(-sin(turn), cos(turn))) * 1.25)) + 0.25 * gHash(k + 3.0);
    if (d < near) { next = near; near = d; at = r; id = k; } else next = min(next, d);
  }
  // かけらごとに筋の向きが違い、その向きと見る角度で明るさが変わる
  float turn = gHash(id + 8.0) * 3.1416 + 0.5 * (gNoise(q * 1.3) - 0.5);
  vec2 dir = vec2(cos(turn), sin(turn));
  float across = dot(at, vec2(-dir.y, dir.x)), sway = gNoise(vec2(dot(at, dir) * 1.6, across * 2.0) + id);
  float line = mix(gNoise(vec2(across * 16.0 + sway * 3.0, dot(at, dir) * 1.2) + id * 3.0), 0.5, smoothstep(0.4, 1.1, fwidth(q.x) * 16.0));
  float tilt = dot(look.xy, vec2(-dir.y, dir.x));
  float glow = 0.5 + 0.5 * sin(tilt * 7.0 + gHash(id + 11.0) * 6.2832 + (sway - 0.5) * 2.6 + across * 1.8);
  float light = clamp(0.12 + 0.66 * glow + 0.62 * (line - 0.5) + 0.16 * (gHash(id + 17.0) - 0.5), 0.0, 1.0);
  vec3 c3 = mix(vec3(0.36, 0.38, 0.40), vec3(0.88, 0.88, 0.865), smoothstep(-0.1, 1.0, light));
  c3 *= mix(vec3(1.0), gHash(id + 14.0) > 0.5 ? vec3(1.0, 0.985, 0.95) : vec3(0.96, 0.985, 1.0), 0.8);
#if MARBLE_KIND == 4
  // 粒ごとに色が違い、傾けると色が移る。近くの粒は色を少しそろえる
  float tone = gHash(id + 21.0) * 0.75 + gCloud(id * 0.09) * 1.6 + tilt * 0.9 + (sway - 0.5) * 0.35;
  vec3 hue = 0.5 + 0.5 * cos(6.2832 * (tone + vec3(0.0, 0.36, 0.62)));
  c3 = mix(c3, vec3(0.90, 0.895, 0.88), 0.42) * mix(vec3(1.0), 0.62 + 0.46 * hue, 0.12 + 0.34 * gHash(id + 24.0));
#elif MARBLE_KIND == 5
  // アバロン。灰色がかった貝に、緑と青、わずかな桃色が筋に沿って移る
  float tone = gHash(id + 21.0) * 0.5 + tilt * 0.8 + (sway - 0.5) * 0.5 + line * 0.4;
  vec3 hue = 0.5 + 0.5 * cos(6.2832 * (tone + vec3(0.55, 0.12, 0.30)));
  c3 *= mix(vec3(0.62, 0.62, 0.50), vec3(0.14, 0.22, 0.19) + 0.62 * hue * vec3(0.62, 1.0, 0.90), 0.6);
#endif
  return c3 * (1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.10, next - near)));
}
#else
vec3 marble(vec2 p, vec3 look, out float shine) {
  vec2 q = vec2(p.x * 44.0 + p.y * 9.0, p.y * 20.0);
  q += 2.2 * vec2(gCloud(q * 0.6), gCloud(q * 0.6 + 23.0));
  q += 1.5 * vec2(gCloud(q * 1.4 + 9.0), gCloud(q * 1.4 + 51.0));
  float flow = 0.6 * gCloud(q * vec2(1.6, 0.8)) + 0.4 * gCloud(q * vec2(4.2, 1.6) + 31.0), vein = 1.0 - abs(2.0 * gCloud(q * vec2(2.8, 0.9) + 5.0) - 1.0);
  shine = smoothstep(0.42, 0.66, flow);
#if MARBLE_KIND == 1
  vec3 c = mix(vec3(0.30, 0.30, 0.34), vec3(0.93, 0.93, 0.95), smoothstep(0.34, 0.54, flow));
  return mix(c, vec3(0.16, 0.14, 0.19), 0.55 * smoothstep(0.8, 1.0, vein) * gCloud(q * 1.1 + 70.0));
#else
  vec3 c = mix(vec3(0.022, 0.004, 0.014), vec3(0.17, 0.018, 0.075), smoothstep(0.36, 0.56, flow));
  return mix(c, vec3(0.42, 0.13, 0.27), 0.5 * smoothstep(0.75, 1.0, vein) * smoothstep(0.42, 0.6, flow));
#endif
}
#endif`;

/** ステッカーの絵が覆う胴の範囲（m）。中心 [x, y] と一辺 */
export const STICKER_AREA = { x: 0, y: 0, size: 0.6 };
export const STICKER_SIDES = 12; // 側面に出せる数
export const STICKER_CELLS = [4, 3]; // 側面のステッカーを並べる絵の、横と縦のます
/** 側面のステッカーの絵が覆う、中心からの長さ（m）。回しても収まる分 */
export const sideReach = (size) => size * 0.72;
/** 折り曲げの境目で向きが急に変わると、絵の細かさの自動の選び方が乱れる。位置から選ぶ */
const STICKER_LOD = `float lod(vec2 at) { return max(0.0, log2(max(fwidth(vWood.x) + fwidth(vWood.y), 1e-6) * float(textureSize(stickerFront, 0).x) / ${STICKER_AREA.size.toFixed(3)} * 0.7)); }\n`;
const STICKER_ROUGHNESS = 0.55; // ステッカーの表面の粗さ。塗装の艶によらず、照明をぼんやり映すビニール

/**
 * 材質に、木目・加工・マーブル模様・ステッカーを描き足す。面は増やさない。
 * kind・depth = 木目の種類と濃さ、under = 杢の下に重ねる柾目の濃さ（0 = なし、1〜3）、cut = 木目のパターン（guitar_rules.js の woodCuts）、porous = 塗膜で埋まっていない導管の艶を落とすか、age = 加工、marble = ピックガードの模様、stain = 藍染め、stickers = { front, back }（uniform）
 */
export function surface(material, { kind = 0, hotei = 0, depth = 1, age = 0, marble = 0, stain = 0, metallic = 0, under = 0, cut = 0, porous = 0, glass = 0 }, stickers) {
  const glitter = age === 5 ? 1 : 0; // 「ラメ」は加工の1つとして選ぶが、使い込んだ加工とは別に描く
  if (glitter) age = 0;
  const own = material.onBeforeCompile, ownKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : ''; // 先に書き換えてある材質（オイルスリック）には重ねる
  const key = `${ownKey}${material.type}-${kind}-${depth}-${age ? 'aged' : 0}-${marble}-${stain}-${glitter}-${metallic}-${under}-${porous}-${glass}-${hotei}`;
  material.customProgramCacheKey = () => key;
  Object.assign(material.defines ??= {}, { GRAIN_MEAN: (GRAIN_MEAN[kind] ?? 1).toFixed(3), GRAIN_KIND: kind, GRAIN_DEPTH: (kind >= NECK_KIND ? WOOD_DEPTHS : window.FaceParts.GRAIN_DEPTHS)[depth].toFixed(2), AGED: age ? 1 : 0, MARBLE_KIND: marble, STAIN_KIND: stain, STICKER_ROUGHNESS, GLITTER: glitter, METALLIC: metallic,
    NECK_UNDER: (under ? WOOD_DEPTHS[under - 1] : 0).toFixed(2), PLAIN_WOOD: kind >= NECK_KIND ? 1 : 0, NECK_KIND, HOTEI: hotei, POROUS: porous, GLASS: glass, STICKER_SIDES });
  const { x, y, size } = STICKER_AREA;
  material.onBeforeCompile = (shader, renderer) => {
    own.call(material, shader, renderer);
    shader.uniforms.stickerRim = stickers.rim;
    shader.uniforms.ageKind = { value: age };
    shader.uniforms.woodShift = { value: new THREE.Vector3(...woodCut(cut).shift, 0) }; // パターンごとにシェーダーを作り直さないように、値で渡す
    shader.uniforms.woodTrait = { value: new THREE.Vector4(...woodCut(cut).trait) };
    shader.uniforms.stickerFront = stickers.front;
    shader.uniforms.stickerBack = stickers.back;
    Object.assign(shader.uniforms, { stickerSide: stickers.side, sideCount: stickers.sideCount, sideAt: stickers.sideAt, sideOut: stickers.sideOut });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood; varying vec3 vFace; varying vec3 vLook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position; vFace = normal; vLook = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWood; varying vec3 vFace; varying vec3 vLook;\nuniform sampler2D stickerFront, stickerBack, stickerSide; uniform int sideCount; uniform vec4 sideAt[STICKER_SIDES]; uniform vec2 sideOut[STICKER_SIDES]; uniform float stickerRim; vec3 pasted = vec3(0.0); uniform vec3 woodShift; uniform vec4 woodTrait;\nfloat worn = 0.0, stuck = 0.0;\n${STICKER_LOD}${GRAIN}${age ? `\nuniform int ageKind;\n#define AGE_KIND ageKind${AGE}` : ''}${marble ? MARBLE : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 face = normalize(vFace), look = normalize(vLook);
  if (dot(face, look) < 0.0) face = -face; // 裏の面にも表向きの法線を持つ胴がある。見えている側に向ける
#if MARBLE_KIND > 0
  float shine;
  diffuseColor.rgb = marble(vWood.xy, look, shine) * (MARBLE_KIND > 2 ? 1.0 : 0.85 + 0.35 * shine * (0.5 + 0.5 * sin(look.y * 5.0 + look.x * 4.0 + vWood.y * 60.0)));
#endif
#if STAIN_KIND > 0
  diffuseColor.rgb = stain(vWood, diffuseColor.r);
#endif
diffuseColor.rgb *= pow(vec3(1.0 - (1.0 - mapleGrain(vWood + woodShift, 1.0, 0.29)) * NECK_UNDER), vec3(1.0, 1.25, 1.5)); // 杢のヘッドの下の柾目
#if HOTEI
  float hoteiPale = step(0.52, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))); // 明るい塗装は黒い線。杢で色が変わる前の塗装で決める
#endif
#if GRAIN_KIND > 5 && GRAIN_KIND < 12
  float tilt = look.y * 1.6 + look.x;
  float light = clamp(0.5 + (dyed(vWood, tilt) - 0.5) * GRAIN_DEPTH, 0.0, 1.0);
  vec3 dark = diffuseColor.rgb * diffuseColor.rgb * 0.7 + diffuseColor.rgb * 0.12;
  float lift = smoothstep(0.0, 0.3, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))); // 縁の濃い所は濃いまま残す
  diffuseColor.rgb = mix(dark, mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.76), 0.24 * lift) * (1.65 - 0.4 * lift), light);
  // 細かいきらめき。粒ごとに光る角度を変える
  vec2 grit = vWood.xy * 1100.0;
  float seed = gHash(floor(grit)), glint = pow(0.5 + 0.5 * sin(seed * 60.0 + (look.x + look.y * 1.3) * 45.0), 24.0) * step(0.62, seed) * (1.0 - smoothstep(0.2, 0.5, length(fract(grit) - 0.5)));
  glint = mix(glint, 0.05, smoothstep(0.7, 1.8, fwidth(grit.x)));
  diffuseColor.rgb += (diffuseColor.rgb + 0.05) * glint * (GRAIN_KIND == 10 ? 0.3 : 1.8) * (0.35 + light); // 白縞虎杢は粒を目立たせない
#elif GRAIN_KIND > 0
  float pale = 1.0 - 0.5 * smoothstep(0.55, 0.8, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))); // 白のような明るい塗装は弱くする
  #if GRAIN_KIND >= NECK_KIND
  pale = 1.0; // 樹種ごとに濃淡を決めてある
#endif
  float shade = max(0.1, 1.0 - (1.0 - grain(GRAIN_KIND >= NECK_KIND ? vWood + woodShift : plank(vWood, face))) * GRAIN_DEPTH * pale);
#if POROUS == 1
  worn = clamp((1.0 - shade) * 1.2, 0.0, 0.8);
#endif
  float even = 1.0; // 胴の木目は、暗くなる分を割り戻す。ネックと指板の樹種は色ごと決めてあるので戻さない
#if GRAIN_KIND < NECK_KIND
  even = max(0.1, 1.0 - (1.0 - GRAIN_MEAN) * GRAIN_DEPTH * pale);
#endif
#if GRAIN_KIND >= 35 && GRAIN_KIND <= 37
  diffuseColor.rgb *= shade > 1.0 ? pow(vec3(shade), vec3(1.5, 0.9, 0.6)) : vec3(shade); // 明るい所は赤茶、暗い所は黒
#elif GRAIN_KIND == 34 || GRAIN_KIND == 38 || GRAIN_KIND == 18 || GRAIN_KIND == 19
  diffuseColor.rgb *= pow(vec3(shade / even), vec3(0.75, 1.25, 1.8)); // 年輪は黒でなく茶色
#else
  diffuseColor.rgb *= pow(vec3(shade / even), vec3(1.0, 1.25, 1.5));
#endif
#endif
#if HOTEI
  {
    const vec4 bars[${G_RECTS.length}] = vec4[${G_RECTS.length}](${G_RECTS.map(vec4).join(', ')});
    float d = 1.0;
    for (int i = 0; i < ${G_RECTS.length}; i++) {
      vec2 q = max(bars[i].xy - vWood.xy, vWood.xy - bars[i].zw);
      d = min(d, max(q.x, q.y));
    }
    float soft = max(fwidth(vWood.x) + fwidth(vWood.y), 0.0002) * 0.5;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${linear(G_TONES[1])}, ${linear(G_TONES[0])}, hoteiPale), (1.0 - smoothstep(-soft, soft, d)) * min(1.0, float(GRAIN_DEPTH)));
  }
#endif
#if METALLIC == 2
  {
    // ゴールドトップ。金の粉は細かくそろっていて、ラメのようには光らない。丸みに沿ってなめらかに明暗が付く
    float facing = clamp(dot(face, look), 0.0, 1.0);
    vec2 grit = (vWood.xy + vWood.z * 0.7) * 1400.0;
    float near = 1.0 - smoothstep(0.7, 2.2, max(fwidth(grit.x), fwidth(grit.y)));
    diffuseColor.rgb *= mix(0.7, 1.15, facing * facing) * (1.0 + (gHash(floor(grit)) - 0.5) * 0.16 * near);
    float band = (vWood.x * 0.8 + vWood.y * 0.6) + 0.07 - look.x * 0.14 - look.y * 0.1;
    diffuseColor.rgb += diffuseColor.rgb * 0.5 * exp(-band * band / 0.006);
  }
#elif METALLIC == 3
  {
    // メタリック薄。粉は細かく、寄ったときだけ淡いざらつきに見える。平らな面は沈み、縁の丸みが広くにじんで光る
    float facing = clamp(dot(face, look), 0.0, 1.0);
    vec2 grit = (vWood.xy + vWood.z * 0.7) * 3000.0;
    float seed = gHash(floor(grit)), near = 1.0 - smoothstep(0.7, 2.2, max(fwidth(grit.x), fwidth(grit.y)));
    float slope = (1.0 - facing - 0.32) / 0.24;
    float sheen = 1.3 * exp(-slope * slope) * (0.8 + 0.4 * face.y); // 上の照明に向いた縁ほど明るい
    float spread = (vWood.y - vWood.x * 0.5 - 0.1 - look.y * 0.3 - look.x * 0.2) / 0.2;
    sheen += 0.45 * max(exp(-spread * spread), 0.6 * smoothstep(0.3, 0.5, vWood.y)) * facing; // 平らな面の、大きくなだらかな明暗。見る向きで動く。ヘッドは一様に明るい
    diffuseColor.rgb *= (0.7 + sheen) * (1.0 + (seed - 0.5) * 0.2 * near);
    diffuseColor.rgb += diffuseColor.rgb * step(0.93, seed) * (0.5 + 0.5 * sin(seed * 90.0 + (look.x + look.y * 1.3) * 30.0)) * 0.35 * near;
  }
#elif METALLIC > 0
  {
    // 正面から見える所は明るく、回り込む所は深く沈む。細かい金属の粒は、引いた絵では消える
    float facing = clamp(dot(face, look), 0.0, 1.0);
    vec2 grit = (vWood.xy + vWood.z * 0.7) * 1000.0;
    float seed = gHash(floor(grit)), near = 1.0 - smoothstep(0.7, 2.2, max(fwidth(grit.x), fwidth(grit.y)));
    float spark = step(0.82, seed) * (0.5 + 0.5 * sin(seed * 90.0 + (look.x + look.y * 1.3) * 30.0));
    diffuseColor.rgb *= mix(0.55, 1.4, facing * facing) * (1.0 + (seed - 0.5) * 0.5 * near);
    // 胴の丸みに沿った、にじんだ照り。見る向きで動く
    float band = (vWood.x * 0.8 + vWood.y * 0.6) + 0.07 - look.x * 0.14 - look.y * 0.1;
    diffuseColor.rgb += (diffuseColor.rgb * 1.3 + 0.012) * exp(-band * band / 0.0028);
    diffuseColor.rgb += (diffuseColor.rgb + 0.03) * spark * 0.8 * near;
  }
#endif
#if GLITTER > 0
  vec2 flakes = glitter(vWood, look);
  float lit = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = diffuseColor.rgb * flakes.x + (diffuseColor.rgb * 1.6 + 0.35 + 0.35 * lit) * flakes.y;
#endif
#if AGED
  diffuseColor.rgb *= vec3(0.98, 0.93, 0.82); // 焼けたクリア塗装
if (AGE_KIND == 1 || AGE_KIND == 4) {
  float crack = ageCracks(vWood);
  float bright = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, bright < 0.06 ? diffuseColor.rgb + 0.1 : diffuseColor.rgb * 0.35, crack * 0.8);
}
if (AGE_KIND > 2) {
  float rub = ageRub(vWood, face), craze = ageCraze(vWood.xy);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.17, 0.066, 0.012), rub * (0.45 + 0.5 * gCloud(vWood.xy * vec2(60.0, 34.0))));
  diffuseColor.rgb *= 1.0 - 0.5 * craze * rub;
  // 浅いひっかき傷
  vec2 bend = vWood.xy + 0.02 * vec2(gNoise(vWood.xy * 14.0), gNoise(vWood.xy * 14.0 + 30.0));
  float scratch = max(gPores(mat2(0.86, 0.5, -0.5, 0.86) * bend, vec2(0.0011, 0.034), 0.035), gPores(mat2(0.34, 0.94, -0.94, 0.34) * bend, vec2(0.0010, 0.026), 0.03))
    * step(0.9, abs(face.z)) * smoothstep(0.42, 0.62, gCloud(vWood.xy * 17.0 + 60.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.24, 0.10), 0.45 * scratch);
}
if (AGE_KIND > 1) {
  vec2 wear = ageWorn(vWood, face);
  worn = wear.x;
  float along = vWood.x + vWood.z * 0.6;
  float fibre = gNoise(vec2(along * 420.0, vWood.y * 14.0));
  vec3 bare;
  if (AGE_KIND == 2) bare = vec3(0.50, 0.30, 0.135) * (0.7 + 0.45 * fibre);
  else {
  float year = fract(along * 150.0 + 2.6 * gCloud(vec2(along * 14.0, vWood.y * 6.0)));
  bare = vec3(0.64, 0.385, 0.18) * (0.82 + 0.26 * fibre) * (1.0 - 0.32 * smoothstep(0.72, 0.94, year) * (1.0 - smoothstep(0.96, 1.0, year)));
  float dirt = smoothstep(0.42, 0.7, gCloud(vWood.xy * vec2(95.0, 11.0) + 13.0));
  bare = mix(bare, bare * vec3(0.55, 0.47, 0.40), dirt * (AGE_KIND == 4 ? 0.75 : 0.3)); // しみ込んだ汚れ
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.255, 0.045), wear.y * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, bare, worn);
}
#endif
  vec4 sticker = vec4(0.0); // 色は不透明度を掛けたもの
  if (PLAIN_WOOD == 0) {
    // 側面は、表と裏の絵を縁で折り曲げて続ける。縁からの深さの分、外へ伸ばした所を映す
    vec2 out2 = face.xy / max(length(face.xy), 0.001) * (1.0 - smoothstep(0.5, 0.9, abs(face.z)));
    for (int i = 0; i < 2; i++) {
      if (i == 0 ? face.z <= -0.35 : face.z >= 0.35) continue;
      float deep = clamp(i == 0 ? stickerRim - vWood.z : vWood.z + stickerRim, 0.0, 2.0 * stickerRim);
      vec2 at = (vWood.xy + out2 * deep - vec2(${x.toFixed(3)}, ${y.toFixed(3)})) / ${size.toFixed(3)} + 0.5;
      if (at.x <= 0.0 || at.x >= 1.0 || at.y <= 0.0 || at.y >= 1.0) continue;
      vec4 over = i == 0 ? textureLod(stickerFront, at, lod(at)) : textureLod(stickerBack, vec2(1.0 - at.x, at.y), lod(at));
      sticker = over + sticker * (1.0 - over.a);
    }
  }
  // 側面。貼った所の外向きの向きから平らに映す
  if (PLAIN_WOOD == 0) for (int i = 0; i < STICKER_SIDES; i++) {
    if (i >= sideCount) break;
    vec2 away = sideOut[i];
    vec3 d = vWood - sideAt[i].xyz;
    if (dot(face.xy, away) < 0.5 || abs(dot(d.xy, away)) > 0.025) continue;
    vec2 q = vec2(dot(d.xy, vec2(-away.y, away.x)), d.z) / sideAt[i].w * 0.5 + 0.5;
    if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0) continue;
    vec2 cell = vec2(float(i - i / ${STICKER_CELLS[0]} * ${STICKER_CELLS[0]}), float(${STICKER_CELLS[1] - 1} - i / ${STICKER_CELLS[0]}));
    vec4 over = textureLod(stickerSide, (cell + q) / vec2(${STICKER_CELLS.map((v) => v.toFixed(1)).join(', ')}), 0.0);
    sticker = over + sticker * (1.0 - over.a);
  }
  if (sticker.a > 0.0) {
    pasted = sticker.rgb / max(sticker.a, 0.001);
    diffuseColor.rgb = mix(diffuseColor.rgb, pasted, sticker.a);
    worn *= 1.0 - sticker.a;
    stuck = sticker.a;
  }
#if GLASS == 1
  diffuseColor.a = max(diffuseColor.a, stuck); // 透明の板は、ステッカーの所だけ透けない
#elif GLASS == 2
  diffuseColor.a = stuck; // 光を足す板は、ステッカーの所だけ下を隠す
#endif
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.7, worn), STICKER_ROUGHNESS, stuck);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - stuck;')
      .replace('#include <lights_physical_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, pasted, stuck);\n#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - stuck;\n#endif'); // ステッカーは塗装のクリアの上に貼る
  };
  return material;
}
