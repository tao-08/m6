-- =====================================================================
--  楽器の所有者をメンバー（またはサークル外の名前）にし、制作者を公開するかを持つ。209_instrument_favorite_owner.sql を流した DB に追加で流す。
--  owner_user_id はもう使わない（消すのは別のマイグレーションで）。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument_favorite
    ADD COLUMN owner_member_id INT UNSIGNED NULL DEFAULT NULL AFTER owner_user_id,
    ADD COLUMN owner_name VARCHAR(50) NULL DEFAULT NULL AFTER owner_member_id,
    ADD COLUMN show_maker TINYINT(1) NOT NULL DEFAULT 1 AFTER owner_name,
    ADD KEY idx_instrument_favorite_owner_member (owner_member_id),
    ADD CONSTRAINT fk_instrument_favorite_owner_member FOREIGN KEY (owner_member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE SET NULL;

UPDATE instrument_favorite f JOIN user_account u ON u.user_id = f.owner_user_id
    SET f.owner_member_id = u.member_id;
