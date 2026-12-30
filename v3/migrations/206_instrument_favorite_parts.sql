-- =====================================================================
--  お気に入りの楽器の組み合わせを長くする（弦と木材、付けない部品）
--  205_instrument_favorite_parts.sql を流した DB に追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    MODIFY parts VARCHAR(1000) CHARACTER SET ascii NOT NULL;
