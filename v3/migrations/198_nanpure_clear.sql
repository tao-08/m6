-- =====================================================================
--  ナンプレの難易度ごとのクリア記録（鬼むずクリアで最高難度を解放する）
--  197 まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE nanpure_clear (
    user_id    INT UNSIGNED NOT NULL,
    level      TINYINT UNSIGNED NOT NULL,
    cleared_at DATETIME NOT NULL,
    PRIMARY KEY (user_id, level),
    CONSTRAINT fk_nanpure_clear_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
