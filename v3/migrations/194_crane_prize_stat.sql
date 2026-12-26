-- =====================================================================
--  クレーンゲーム（crane.php）の、景品ごとの取られやすさの記録の表を作る
--  193 まで流した DB（本番も含む）に、追加で流す。流す前でも、基本の点数で遊べる。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  crane_prize_stat — 月ごと・景品ごとの、置いた数と取られた数（終わったゲームだけを足す。点数の計算 = lib/crane.php）
--    prize は景品の id（lib/crane.php の CRANE_PRIZES）。コードの中の定数なので外部キーは無い（solo_best の game と同じ）。
--    month_start はその月の1日（Asia/Tokyo）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE crane_prize_stat (
    month_start DATE         NOT NULL,
    prize       VARCHAR(12)  CHARACTER SET ascii NOT NULL,
    placed      INT UNSIGNED NOT NULL,
    won         INT UNSIGNED NOT NULL,
    PRIMARY KEY (month_start, prize),
    CONSTRAINT chk_crane_stat_won CHECK (won <= placed)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
