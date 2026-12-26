-- ゲーム1回にかかった時間（アビーの額を決める平均時間を見る。だれが遊んだかは持たない）
CREATE TABLE IF NOT EXISTS play_time (
    play_id    INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    game       VARCHAR(10)       CHARACTER SET ascii NOT NULL,
    level      VARCHAR(10)       CHARACTER SET ascii NOT NULL DEFAULT '',
    seconds    SMALLINT UNSIGNED NOT NULL,
    created_at DATETIME          NOT NULL,
    PRIMARY KEY (play_id),
    KEY idx_play_time_game (game, level, play_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
