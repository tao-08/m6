-- =====================================================================
--  スプラッシュトゥーン（music_toon.php）のポイントの表を作る
--  186 まで流した DB（本番も含む）に、追加で流す。185・186 が無くても流せる。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  toon_month — 部員ごと・月ごとの獲得ポイントの合計（勝つたびに足す = lib/toon.php）
--    month_start はその月の1日（Asia/Tokyo）。年間はこの表の合計で出す
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE toon_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_toon_month_score (month_start, score),
    CONSTRAINT fk_toon_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE                  -- アカウントが消えたら、その人の記録も消える
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
