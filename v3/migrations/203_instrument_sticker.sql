-- =====================================================================
--  楽器シミュレーターに部員が追加したステッカー（instrument_sim.php）
--  200_instrument_favorite.sql を流した DB に追加で流す。202 とはどちらが先でもよい。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE instrument_sticker (
    sticker_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED NOT NULL,
    file_name  CHAR(21)     CHARACTER SET ascii NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sticker_id),
    KEY idx_instrument_sticker_user (user_id),
    CONSTRAINT fk_instrument_sticker_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
