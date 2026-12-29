-- =====================================================================
--  みんなの楽器（instrument_gallery.php）。200_instrument_favorite.sql を流した DB に追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    ADD COLUMN exhibited_at DATETIME NULL DEFAULT NULL AFTER memo,
    ADD KEY idx_instrument_favorite_exhibited (exhibited_at);
