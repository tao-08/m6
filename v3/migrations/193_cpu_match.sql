-- CPU 戦の結果と、CPU の強さの感想（1 よわすぎ 〜 5 つよすぎ。答えていない試合は NULL）
CREATE TABLE IF NOT EXISTS cpu_match (
    match_id   INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED     NOT NULL,
    game       VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    level      VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    result     VARCHAR(4)       CHARACTER SET ascii NOT NULL, -- win / lose / draw
    detail     VARCHAR(30)      NOT NULL,                     -- 石の数・順位・金額など
    rating     TINYINT UNSIGNED NULL,
    created_at DATETIME         NOT NULL,
    PRIMARY KEY (match_id),
    KEY idx_cpu_match_game (game, level),
    KEY idx_cpu_match_user (user_id),
    CONSTRAINT fk_cpu_match_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
