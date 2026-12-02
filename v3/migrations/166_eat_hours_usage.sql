-- =====================================================================
--  おすすめ飲食店: 営業時間の取得回数（月ごと。EAT_HOURS_MONTHLY_LIMIT で止める）
--  165_eat.sql まで流した DB（本番も含む）に、追加で流す。
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE eat_hours_usage (
    month CHAR(7)      CHARACTER SET ascii NOT NULL,  -- 'YYYY-MM'
    calls SMALLINT UNSIGNED NOT NULL DEFAULT 0,       -- その月に営業時間つきで Google を呼んだ回数（Place Details Enterprise）
    PRIMARY KEY (month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
