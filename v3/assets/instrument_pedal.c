/* =====================================================================
 *  assets/instrument_pedal.c — エフェクターの回路を解く所（instrument_pedal.js の Net の、毎コマ動く部分）
 * =====================================================================
 *  直したら php v3/tests/build_amp.php を実行する（WebAssembly にして instrument_pedal.js の CORE に入れる）。
 *  網1つに1つずつ読み込むので、値は決まった大きさの置き場に入れる。行列と部品の並びは JS が書き込む。
 * ===================================================================== */
#define EXPORT(name) __attribute__((export_name(#name)))
enum { PORTS = 8, FLOWS = 6, CAPS = 12, WIDE = FLOWS + CAPS, LOOKS = PORTS + CAPS + 1 };
enum { DIODES, JFET, TRANSISTOR };

/* M = 行（部品の電圧, コンデンサの電圧, 出口）× 列（部品の電流, コンデンサにたまった分）。live・base = 入力と電源から来る分 */
double M[LOOKS * WIDE], live[LOOKS], base[LOOKS], g[CAPS], j[CAPS], v[PORTS], p[PORTS], i[FLOWS], is[PORTS], vt[PORTS], knee[PORTS], fet[3], pnp[2];
int m, f, k, devices, type[PORTS], look[PORTS], flow[PORTS], turns, stuck;
static double d0[FLOWS], d1[FLOWS], r[PORTS], s[FLOWS], before[PORTS]; /* before = 前のコマの p */

static inline double lesser(double a, double b) { return a < b ? a : b; }
static inline double greater(double a, double b) { return a > b ? a : b; }
/* e の x 乗（−600〜60）。2の累乗と、残りの多項式 */
static inline double expo(double x) {
  x = greater(-600, lesser(60, x));
  double n = __builtin_floor(x * 1.4426950408889634 + 0.5), t = x - n * 0.6931471805599453;
  union { long long bits; double value; } two = { ((long long)n + 1023) << 52 };
  return two.value * (1 + t * (1 + t * (1.0 / 2 + t * (1.0 / 6 + t * (1.0 / 24 + t * (1.0 / 120 + t * (1.0 / 720 + t * (1.0 / 5040 + t / 40320))))))));
}
/* e の x 乗 − 1 = u になる x（u は 0 以上） */
static double ln1(double u) { double y = u < 1 ? u : 1; for (int q = 0; q < 60; q++) { double e = expo(y), to = y - 1 + (1 + u) / e; if (to - y < 1e-9 && y - to < 1e-9) break; y = to > y + 2 ? y + 2 : to; } return y; }

/* 部品の電流 i と、見る電圧に対する傾き d0・d1 */
static inline void bend(void) {
  for (int e = 0; e < devices; e++) {
    int a = look[e], q = flow[e];
    if (type[e] == DIODES) {
      double t = 1 / vt[a], up = expo(v[a] * t), down = 1 / up;
      i[q] = is[a] * (up - down); d0[q] = is[a] * (up + down) * t;
    } else if (type[e] == JFET) { /* ソースとドレインは、電圧の高い方がドレインとして働く */
      double b = v[a + 1], u = b < 0 ? -b : b, on = greater(0, (b < 0 ? v[a] - b : v[a]) + fet[1]), more = 1 + fet[2] * u;
      int flat = u >= on;
      double y = fet[0] * (flat ? on * on : (2 * on - u) * u), gm = fet[0] * 2 * (flat ? on : u) * more, gd = (flat ? 0 : fet[0] * 2 * (on - u)) * more + y * fet[2];
      if (b < 0) { i[q] = -y * more; d0[q] = -gm; d1[q] = gm + gd; } else { i[q] = y * more; d0[q] = gm; d1[q] = gd; }
    } else { /* PNP。1つ目がコレクタ、2つ目がベースの電流 */
      double t = 1 / vt[a], up = is[a] * expo(v[a] * t), back = is[a] * expo(v[a + 1] * t);
      i[q] = up - back - (back - is[a]) * pnp[1]; i[q + 1] = (up - is[a]) * pnp[0] + (back - is[a]) * pnp[1];
      d0[q] = up * t; d1[q] = -back * t * (1 + pnp[1]); d0[q + 1] = up * t * pnp[0]; d1[q + 1] = back * t * pnp[1];
    }
  }
}
/* 指数で増える部品は、電流が1回に増えすぎないように、電圧の動きを抑える（SPICE と同じ考え方） */
static inline double calm(int a, double was, double to) {
  if (to <= knee[a] || to - was <= 2 * vt[a]) return to;
  return was > 0 ? was + vt[a] * ln1((to - was) / vt[a]) : knee[a];
}

/* 今の電圧 v でのずれ r = p + M × i(v) − v。返すのは2乗の合計 */
static inline double apart(void) {
  double all = 0;
  bend();
  for (int a = 0; a < m; a++) { double sum = p[a] - v[a]; for (int q = 0; q < f; q++) sum += M[a * WIDE + q] * i[q]; r[a] = sum; all += sum * sum; }
  return all;
}
/* ずれを消す向き: (1 − d M) × 電流の動き s = d × ずれ */
static inline void aim(void) {
  double A[FLOWS][FLOWS + 1];
  for (int e = 0; e < devices; e++) {
    int h = look[e], n = type[e] == TRANSISTOR ? 2 : 1;
    const double *one = M + h * WIDE, *next = one + WIDE;
    for (int a = flow[e]; a < flow[e] + n; a++) {
      if (type[e] == DIODES) { for (int q = 0; q < f; q++) A[a][q] = -d0[a] * one[q]; A[a][f] = d0[a] * r[h]; }
      else { for (int q = 0; q < f; q++) A[a][q] = -d0[a] * one[q] - d1[a] * next[q]; A[a][f] = d0[a] * r[h] + d1[a] * r[h + 1]; }
      A[a][a] += 1;
    }
  }
  for (int c = 0; c < f; c++) {
    int best = c;
    for (int a = c + 1; a < f; a++) if (A[a][c] * A[a][c] > A[best][c] * A[best][c]) best = a;
    if (best != c) for (int q = c; q <= f; q++) { double t = A[c][q]; A[c][q] = A[best][q]; A[best][q] = t; }
    double inv = 1 / A[c][c];
    for (int a = c + 1; a < f; a++) { double u = A[a][c] * inv; for (int q = c + 1; q <= f; q++) A[a][q] -= u * A[c][q]; }
    A[c][c] = inv;
  }
  for (int a = f - 1; a >= 0; a--) { double sum = A[a][f]; for (int q = a + 1; q < f; q++) sum -= A[a][q] * s[q]; s[a] = sum * A[a][a]; }
}
static inline double step(int a) { double to = r[a]; for (int q = 0; q < f; q++) to += M[a * WIDE + q] * s[q]; return to; }
static inline void finish(void) { for (int q = 0; q < f; q++) i[q] += s[q]; } /* 最後の動きは小さいので、傾きの分を足せば足りる */

/* 行ったり来たりして合わないとき。ずれが必ず減る幅まで、動きを縮めながら進む */
static __attribute__((noinline)) int careful(int most, double near) {
  double all = apart();
  for (int turn = 0; turn < most; turn++) {
    double was[PORTS], by[PORTS], moved = 0, part = 1;
    aim(); turns++;
    for (int a = 0; a < m; a++) { was[a] = v[a]; by[a] = step(a); moved = greater(moved, by[a] < 0 ? -by[a] : by[a]); }
    if (moved < near) { for (int a = 0; a < m; a++) v[a] += by[a]; finish(); return 1; }
    int half = 0;
    for (; half < 40; half++, part *= 0.5) {
      for (int a = 0; a < m; a++) v[a] = was[a] + part * by[a];
      double now = apart();
      if (now < all * (1 - 1e-4 * part)) { all = now; break; }
    }
    if (half == 40) return 0;
  }
  return 0;
}

/* ふつうの解き方。ほとんどのコマは2〜4回で合う */
static inline int quick(double near) {
  for (int turn = 0; turn < 8; turn++) {
    double moved = 0;
    apart(); aim(); turns++;
    for (int e = 0; e < devices; e++) {
      for (int a = look[e]; a < look[e] + (type[e] == DIODES ? 1 : 2); a++) {
        double was = v[a], to = was + step(a);
        if (type[e] == JFET) to = greater(was - 1, lesser(was + 1, to));
        else to = type[e] == DIODES && to < 0 ? -calm(a, -was, -to) : calm(a, was, to);
        moved = greater(moved, to > was ? to - was : was - to); v[a] = to;
      }
    }
    if (moved < near) { finish(); return 1; }
  }
  return 0;
}
/* それでも合わないとき。前のコマの答えから今のコマまでを、合う幅に刻んで少しずつ進む */
static __attribute__((noinline)) int walk(const double *from, double near) {
  double goal[PORTS], good[PORTS], at = 0, by = 0.5;
  for (int a = 0; a < m; a++) { goal[a] = p[a]; v[a] = good[a] = from[a]; }
  while (at < 1 && by > 1e-5) {
    double to = lesser(1, at + by);
    for (int a = 0; a < m; a++) p[a] = before[a] + (goal[a] - before[a]) * to;
    if (quick(near)) { at = to; by *= 2; for (int a = 0; a < m; a++) good[a] = v[a]; }
    else { by *= 0.5; for (int a = 0; a < m; a++) v[a] = good[a]; }
  }
  for (int a = 0; a < m; a++) p[a] = goal[a];
  return at >= 1;
}

/* 部品の電圧を解く: v = p + M × i(v)。near = 合ったとみなす動き（V） */
EXPORT(solve) void solve(int most, double near) {
  double from[PORTS];
  for (int a = 0; a < m; a++) from[a] = v[a];
  if (!quick(near)) {
    for (int a = 0; a < m; a++) v[a] = from[a];
    if (!careful(most, near) && !walk(from, near)) stuck++;
  }
  for (int a = 0; a < m; a++) before[a] = p[a];
}

/* 入力の電圧 → 出口の電圧 */
EXPORT(run) double run(double u) {
  if (m) {
    for (int a = 0; a < m; a++) { double sum = base[a] + live[a] * u; const double *row = M + a * WIDE + FLOWS; for (int q = 0; q < k; q++) sum += row[q] * j[q]; p[a] = sum; }
    solve(100, 1e-3);
  }
  double next[CAPS], sum = 0;
  for (int c = 0; c <= k; c++) {
    const double *row = M + (m + c) * WIDE;
    sum = base[m + c] + live[m + c] * u;
    for (int q = 0; q < f; q++) sum += row[q] * i[q];
    for (int q = 0; q < k; q++) sum += row[FLOWS + q] * j[q];
    if (c < k) next[c] = 2 * g[c] * sum - j[c];
  }
  for (int c = 0; c < k; c++) j[c] = next[c];
  return sum;
}
