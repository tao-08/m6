-- =====================================================================
--  変更履歴にアカウントの権限・メンバーとの紐付けを加える（lib/history.php の CHANGE_ENTITIES）
--  168_change_master.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--  パスワード・メールなどは履歴に入れない
-- =====================================================================
ALTER TABLE change_unit
    MODIFY unit_type ENUM('live', 'day', 'band', 'member', 'venue', 'artist', 'instrument', 'user') NOT NULL;
