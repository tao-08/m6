-- =====================================================================
--  ナンプレのベストスコア専用の表（月間記録 solo_best を残したままベストスコアをリセットする）
--  198 まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE nanpure_best (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_nanpure_best_score (score),
    CONSTRAINT fk_nanpure_best_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
