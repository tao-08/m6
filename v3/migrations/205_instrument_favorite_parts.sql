-- =====================================================================
--  お気に入りの楽器の組み合わせを長くする（ネックと指板の木目の濃さ）
--  200_instrument_favorite.sql を流した DB に追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    MODIFY parts VARCHAR(600) CHARACTER SET ascii NOT NULL;
