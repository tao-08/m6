-- =====================================================================
--  変更履歴にメンバーを加える（history.php・lib/history.php の CHANGE_ENTITIES）
--  166_eat_hours_usage.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  change_unit.unit_type に 'member' を足すだけ。ほかの種類を足すときも同じように ENUM を広げる
-- =====================================================================
ALTER TABLE change_unit
    MODIFY unit_type ENUM('live', 'day', 'band', 'member') NOT NULL;
