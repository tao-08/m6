-- =====================================================================
--  楽器の「初期設定」を持たせる（楽器の管理ページ instruments.php の「初期設定に戻す」用）
--  166_eat_hours_usage.sql まで流した DB（本番も含む）に、追加で流す。
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
--
--  流した時点の 正式名称・略称・色・並び順 を、そのまま初期設定として写す。
--  あとから追加した楽器は default_name が NULL（初期設定なし。戻すときは触らない）
--  default_color の NULL は「色なし」（Vo などは app.css の色）の意味。初期設定があるかは default_name で見る
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE instrument
    ADD COLUMN default_name       VARCHAR(30)      NULL AFTER sort_order,
    ADD COLUMN default_short_name VARCHAR(10)      NULL AFTER default_name,
    ADD COLUMN default_color      CHAR(7)          NULL AFTER default_short_name,
    ADD COLUMN default_sort_order TINYINT UNSIGNED NULL AFTER default_color;

UPDATE instrument
SET default_name = name, default_short_name = short_name, default_color = color, default_sort_order = sort_order;
