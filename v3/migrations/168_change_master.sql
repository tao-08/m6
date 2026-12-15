-- =====================================================================
--  変更履歴に会場・アーティスト・楽器を加える（history.php・lib/history.php の CHANGE_ENTITIES）
--  167_change_member.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
ALTER TABLE change_unit
    MODIFY unit_type ENUM('live', 'day', 'band', 'member', 'venue', 'artist', 'instrument') NOT NULL;
