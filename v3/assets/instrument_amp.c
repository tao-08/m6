/* アンプの回路を解く計算の中心（instrument_amp.js の Circuit と出力段が呼ぶ）。
 * スマホの音の処理に間に合わせるため、WebAssembly にして instrument_amp.js に埋め込む。直したら php v3/tests/build_amp.php で作り直す。
 * 配列はすべて instrument_amp.js が置き、番地を Circuit に書く。節点 0 はアース */
typedef double F;
typedef struct { F from, inv; int size; F *v; } Table;
typedef struct { F mu, kp, kvb, scale; Table *soft, *volt; } Tube; /* mu = 1/μ */
typedef struct {
  int n, m, nd, nc, nl, ns, no, sensing;
  F near;
  F *inv, *hd, *K, *J, *M, *v, *p, *i, *b, *x, *lift, *extra, *turned;
  F *cu, *ci, *cg, *lu, *li, *lg, *sv, *sg; /* コンデンサ・コイルの電圧、電流、2C/dt・dt/2L。電源の電圧と 1/r */
  int *ca, *cb, *la, *lb, *sa, *oo, *pa, *pb, *at, *type; /* つながる節点。type: 0 グリッドだけ 1 真空管 2 FET 3 ダイオード */
  Tube **tube;
  int *plate; /* その足が板か */
  int plain;
} Circuit;
__attribute__((import_module("m"), import_name("exp"))) F exp_(F);
#define EXPORT(name) __attribute__((export_name(#name))) name
#define sqrt_ __builtin_sqrt
#define abs_ __builtin_fabs
static Table *grid; static F grid_a, grid_soft, fet_k, fet_off, fet_tilt, dio_is, dio_vt, dio_top;
void EXPORT(constants)(Table *g, F a, F soft, F idss, F off, F tilt, F is, F vt, F top) {
  grid = g; grid_a = a; grid_soft = soft; fet_k = idss / off / off; fet_off = off; fet_tilt = tilt; dio_is = is; dio_vt = vt; dio_top = top;
}

static inline F read(const Table *t, F x, F *slope) {
  F p = (x - t->from) * t->inv; int i = (int)p; if (i > t->size) i = t->size;
  F a = t->v[i], d = t->v[i + 1] - a;
  *slope = d; return a + d * (p - i);
}
/* 板の電流 out[0] と、グリッド・板の電圧に対する傾き out[1]・out[2] */
void EXPORT(triode)(const Tube *t, F vg, F vp, F *out) {
  out[0] = out[1] = out[2] = 0;
  if (vp <= 0) return;
  F s = sqrt_(t->kvb + vp * vp), arg = t->kp * (t->mu + vg / s);
  if (arg < -19) return;
  F db, da, b = read(t->soft, arg, &db), a = read(t->volt, vp < 800 ? vp : 800, &da);
  db *= t->soft->inv; da *= t->volt->inv;
  out[0] = t->scale * a * b;
  out[1] = t->scale * a * db * t->kp / s;
  out[2] = t->scale * (da * b - a * db * t->kp * vg * vp / (s * s * s));
}
static void jfet(F vg, F vd, F *out) {
  F on = vg + fet_off > 0 ? vg + fet_off : 0, k = fet_k;
  if (vd <= 0) { out[0] = 2 * k * on * vd; out[1] = on > 0 ? 2 * k * vd : 0; out[2] = 2 * k * on + 1e-7; return; }
  F lift = 1 + fet_tilt * vd; int open = vd < on; F i = k * (open ? (2 * on - vd) * vd : on * on);
  out[0] = i * lift; out[1] = 2 * k * (open ? vd : on) * lift; out[2] = (open ? 2 * k * (on - vd) * lift : 0) + i * fet_tilt + 1e-9;
}
void EXPORT(fet)(F vg, F vd, F *out) { jfet(vg, vd, out); }
static inline void leak(F v, F *i, F *g) {
  F x = v / grid_soft; *i = *g = 0;
  if (x <= grid->from) return;
  F d; *i = grid_a * read(grid, x, &d); *g = grid_a * d * grid->inv / grid_soft;
}
static void diodes(F v, F *i, F *g) {
  F w = abs_(v) < dio_top ? abs_(v) : dio_top, up = exp_(w / dio_vt); *g = dio_is * (up + 1 / up) / dio_vt;
  F y = dio_is * (up - 1 / up) + (abs_(v) - w) * *g; *i = v < 0 ? -y : y;
}

/* 電流が無いときの節点の電圧 */
void EXPORT(linear)(Circuit *c) {
  int n = c->n; F *b = c->b, *x = c->x;
  for (int q = 0; q <= n; q++) b[q] = 0;
  for (int q = 0; q < c->ns; q++) b[c->sa[q]] += c->sv[q] * c->sg[q];
  for (int q = 0; q < c->nc; q++) { F h = c->cg[q] * c->cu[q] + c->ci[q]; b[c->ca[q]] += h; b[c->cb[q]] -= h; }
  for (int q = 0; q < c->nl; q++) { F h = c->li[q] + c->lg[q] * c->lu[q]; b[c->la[q]] -= h; b[c->lb[q]] += h; }
  for (int q = 0; q < c->no; q++) b[c->oo[q]] = 0;
  for (int r = 1; r <= n; r++) x[r] = 0;
  for (int k = 0; k < n; k++) { /* inv は対称とは限らないので、列ごとに置いてある */
    F s = b[k + 1]; if (s == 0) continue;
    const F *restrict a = c->inv + k * n; F *restrict y = x + 1;
    for (int r = 0; r < n; r++) y[r] += a[r] * s;
  }
}
void EXPORT(advance)(Circuit *c) {
  const F *x = c->x;
  for (int q = 0; q < c->nc; q++) { F u = x[c->ca[q]] - x[c->cb[q]]; c->ci[q] = c->cg[q] * (u - c->cu[q]) - c->ci[q]; c->cu[q] = u; }
  for (int q = 0; q < c->nl; q++) { F u = x[c->la[q]] - x[c->lb[q]]; c->li[q] += c->lg[q] * (u + c->lu[q]); c->lu[q] = u; }
}
/* 真空管の足の電圧 v をニュートン法で解いて、節点に戻す。damp = 1回に動かしてよい電圧、near = 合ったとみなす差（V）。
 * 直した後の電流は傾きから足す。動きが小さければ、もう一度真空管の式を計算しない。
 * 足の数 m と並び plain（1 = 全部が真空管、2 = 真空管2つとグリッド2つ）を決めて展開すると、繰り返しがほどけて速い（下の tubes が振り分ける） */
static inline __attribute__((always_inline)) void settle(Circuit *c, F damp, int turns, F near, const int m, const int sensing, const int plain) {
  const int nd = plain == 2 ? 4 : plain ? m / 2 : c->nd, wide = m + 2;
  F *K = c->K, *J = c->J, *M = c->M, *v = c->v, *p = c->p, *i = c->i, *x = c->x, out[3];
  for (int q = 0; q < m; q++) p[q] = x[c->pa[q]] - x[c->pb[q]];
  for (int turn = 0; turn < turns; turn++) {
    for (int d = 0; d < nd; d++) {
      int at = plain ? (d < 2 || plain == 1 ? d * 2 : d + 2) : c->at[d], type = plain == 1 || (plain && d < 2) ? 1 : plain ? 0 : c->type[d]; F *jj = J + at * m + at;
      if (type == 3) diodes(v[at], i + at, jj); else leak(type == 2 ? v[at] - 0.6 : v[at], i + at, jj); /* FET のゲートは 0.6V から流れる */
      if (type != 1 && type != 2) continue;
      if (type == 2) jfet(v[at], v[at + 1], out); else triode(c->tube[d], v[at], v[at + 1], out);
      i[at + 1] = out[0]; jj[m] = out[1]; jj[m + 1] = out[2];
    }
    /* (1 + K J) Δ = p − v − K i。J は真空管ごとの小さい四角にしか値が無い */
    for (int r = 0; r < m; r++) {
      F e = p[r] - v[r], *row = M + r * wide; const F *k = K + r * m;
      for (int q = 0; q < m; q++) e -= k[q] * i[q];
      row[m] = e; if (sensing) row[m + 1] = c->extra[r];
      for (int d = 0; d < nd; d++) {
        int at = plain ? (d < 2 || plain == 1 ? d * 2 : d + 2) : c->at[d], type = plain == 1 || (plain && d < 2) ? 1 : plain ? 0 : c->type[d]; const F *jj = J + at * m + at;
        if (type != 1 && type != 2) { row[at] = k[at] * jj[0]; continue; }
        row[at] = k[at] * jj[0] + k[at + 1] * jj[m]; row[at + 1] = k[at + 1] * jj[m + 1];
      }
      row[r] += 1;
    }
    for (int q = 0; q < m; q++) {
      const F *a = M + q * wide; F one = 1 / a[q];
      for (int r = q + 1; r < m; r++) {
        F *row = M + r * wide, f = row[q] * one;
        if (f == 0) continue;
        for (int k = q + 1; k < wide; k++) row[k] -= f * a[k];
      }
    }
    F moved = 0, slow = turn < 8 ? 1 : 8.0 / turn / turn; /* 行き来して決まらないときは、歩幅を縮める */
    for (int r = m - 1; r >= 0; r--) {
      F *row = M + r * wide, s = row[m], one = 1 / row[r], most = damp * slow;
      for (int q = r + 1; q < m; q++) s -= row[q] * M[q * wide + m];
      s *= one;
      if (plain == 1 ? r & 1 : c->plate[r]) most *= 8; /* 板の電圧は大きく動く */
      if (s > most) s = most; else if (s < -most) s = -most;
      row[m] = s; v[r] += s;
      if (abs_(s) > moved) moved = abs_(s);
      if (sensing) { /* 「p が extra だけ動いたときの v の動き」も解く */
        F t = row[m + 1];
        for (int q = r + 1; q < m; q++) t -= row[q] * M[q * wide + m + 1];
        row[m + 1] = t * one;
      }
    }
    for (int d = 0; d < nd; d++) {
      int at = plain ? (d < 2 || plain == 1 ? d * 2 : d + 2) : c->at[d], type = plain == 1 || (plain && d < 2) ? 1 : plain ? 0 : c->type[d]; const F *jj = J + at * m + at; F s = M[at * wide + m];
      i[at] += jj[0] * s;
      if (type == 1 || type == 2) i[at + 1] += jj[m] * s + jj[m + 1] * M[(at + 1) * wide + m];
    }
    if (moved < near * 30) break;
  }
  for (int r = 0; r < c->n; r++) { F s = 0; const F *h = c->hd + r * m; for (int q = 0; q < m; q++) s += h[q] * i[q]; x[r + 1] -= s; }
}
void EXPORT(tubes)(Circuit *c, F damp, int turns, F near) {
  int m = c->m, sensing = c->sensing;
  if (!m) return;
#define WHEN(size, sees) if (c->plain && m == size && !sensing == !sees) { settle(c, damp, turns, near, size, sees, 1); return; }
  WHEN(2, 0) WHEN(4, 0) WHEN(4, 1) WHEN(6, 0)
#undef WHEN
  if (c->plain == 2 && sensing) settle(c, damp, turns, near, 6, 1, 2); else settle(c, damp, turns, near, m, sensing, 0);
}
void EXPORT(step)(Circuit *c) { linear(c); tubes(c, 10, 40, c->near); advance(c); }
/* 見張っている電源が 1V 変わったときの、足の電流の動き → 節点の動き */
void EXPORT(sense)(Circuit *c) {
  int m = c->m, wide = m + 2;
  for (int d = 0; d < c->nd; d++) {
    int at = c->at[d], type = c->type[d]; const F *jj = c->J + at * m + at; F a = c->M[at * wide + m + 1];
    c->turned[at] = jj[0] * a;
    if (type == 1 || type == 2) c->turned[at + 1] = jj[m] * a + jj[m + 1] * c->M[(at + 1) * wide + m + 1];
  }
}
F EXPORT(moved)(const Circuit *c, int node) {
  F s = c->lift[node]; const F *h = c->hd + (node - 1) * c->m;
  for (int q = 0; q < c->m; q++) s -= h[q] * c->turned[q];
  return s;
}
/* 見張っている電源が by 変わった分を、傾きで節点に足す */
void EXPORT(shift)(Circuit *c, F by) { for (int q = 1; q <= c->n; q++) c->x[q] += moved(c, q) * by; }
/* 節点へ電流 i を流し込んだ分を足す */
void EXPORT(push)(Circuit *c, const F *h, F i) { for (int q = 1; q <= c->n; q++) c->x[q] += h[q] * i; }

/* 五極管（ビーム管）の板の電流。atan は近似（誤差 1% 未満） */
extern F atan_(F) __attribute__((import_module("m"), import_name("atan")));
F EXPORT(pentode)(const Tube *t, F vg, F vp, F vg2) {
  if (vp <= 0 || vg2 <= 0) return 0;
  F arg = t->kp * (t->mu + vg / vg2);
  if (arg < -19) return 0;
  F d, b = read(t->soft, arg, &d), a = read(t->volt, vg2 < 800 ? vg2 : 800, &d), x = vp / t->kvb;
  return t->scale * a * b * (x > 1 ? 1.5707963267948966 - 1 / x * (1 - 0.2854 / (x * x + 0.5)) : atan_(x));
}
/* 出力段の式 u − free − z × i(u) = 0 を解く。at = 帰還の見当のときの端子、per = 一次側 1V あたりの端子の動き。
 * 左辺 h は u より速く増えるので、答えは u と u − h の間に必ずある。前の傾き out[1] から始めて、2点の傾きで詰める。はみ出したら真ん中をとる。返すのは一次側の電圧 u */
typedef struct { const Tube *t; F pairs, g1, g2, da, db, B, vs, vk, over, at, per, free, turns, guess; } Power;
static F pull(const Power *w, F u) {
  F d = (w->at + w->per * (u - w->free)) / w->turns - w->guess; if (d > 20) d = 20; if (d < -20) d = -20;
  return w->pairs * (pentode(w->t, w->g1 + w->da * d - w->vk, w->B - u, w->vs) - pentode(w->t, w->g2 + w->db * d - w->vk, w->B + u, w->vs)) - w->over;
}
F EXPORT(power)(const Tube *t, F *out, F pairs, F g1, F g2, F da, F db, F B, F vs, F vk, F over, F at, F per, F free, F z, F turns, F guess, F v) {
  Power w = { t, pairs, g1, g2, da, db, B, vs, vk, over, at, per, free, turns, guess };
  F u = v, i = pull(&w, u), h = u - free - z * i, slope = out[1] > 1 ? out[1] : 1, low = h > 0 ? u - h : u, high = h > 0 ? u : u - h;
  for (int turn = 0; turn < 60 && abs_(h) > 0.003; turn++) {
    F next = u - h / slope;
    if (!(next > low && next < high) || turn % 6 == 5) next = (low + high) / 2;
    F ni = pull(&w, next), nh = next - free - z * ni;
    if (nh > 0) high = next; else low = next;
    if (next != u) { slope = (nh - h) / (next - u); if (slope < 1) slope = 1; }
    u = next; h = nh; i = ni;
  }
  out[0] = i; out[1] = slope;
  return u;
}
