-- =====================================================================
--  変更履歴に、係・会場・楽器・アーティストを載せる（lib/history_master.php）
--  167_instrument_default.sql まで流した DB（本番も含む）に、追加で流す。
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
--
--  change_unit.unit_type は ENUM('live','day','band') だった。種類を足すたびに表を変えなくて済むよう、文字にする
--  （入る値は lib/history.php・lib/history_master.php が決める）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE change_unit
    MODIFY unit_type VARCHAR(20) NOT NULL;
