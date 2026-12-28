-- =====================================================================
--  楽器シミュレーターのお気に入り（instrument_sim.php）
--  199 まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE instrument_favorite (
    user_id    INT UNSIGNED NOT NULL,
    kind       CHAR(2)      CHARACTER SET ascii NOT NULL,
    parts      VARCHAR(400) CHARACTER SET ascii NOT NULL,
    memo       VARCHAR(100) NOT NULL DEFAULT '',
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, kind, parts),
    CONSTRAINT fk_instrument_favorite_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
