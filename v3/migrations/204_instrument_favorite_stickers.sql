-- =====================================================================
--  お気に入りに、貼ったステッカーを保存する（ギャラリーに出す）
--  200_instrument_favorite.sql を流した DB に追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    ADD COLUMN stickers TEXT CHARACTER SET ascii NULL DEFAULT NULL AFTER exhibited_at;
