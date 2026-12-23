-- =====================================================================
--  一人用ゲーム（コード鍵盤 chord.php・リバーシ reversi.php・マインスイーパー mines.php）の記録の表を作る
--  179 まで流した DB（本番も含む）に、追加で流す。178・179 が無くても流せる。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  solo_best — 部員ごと・ゲームごと・月ごとの自己ベスト（自己ベストより高いときだけ上書きする = lib/solo_game.php）
--    game はゲームの名前（lib/solo_game.php の SOLO_GAMES）。month_start はその月の1日（Asia/Tokyo）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE solo_best (
    game        VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (game, user_id, month_start),
    KEY idx_solo_month_score (game, month_start, score),
    KEY idx_solo_user (user_id),
    CONSTRAINT fk_solo_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE                  -- アカウントが消えたら、その人の記録も消える
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
