-- =====================================================================
--  ギャラリーの楽器の持ち主（作った人と別のとき）。202_instrument_exhibit.sql を流した DB に追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    ADD COLUMN owner_user_id INT UNSIGNED NULL DEFAULT NULL AFTER stickers,
    ADD KEY idx_instrument_favorite_owner (owner_user_id),
    ADD CONSTRAINT fk_instrument_favorite_owner FOREIGN KEY (owner_user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL;
