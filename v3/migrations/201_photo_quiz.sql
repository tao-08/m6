-- =====================================================================
--  写真当てクイズ（quiz.php・quiz_play.php。合宿の班対抗）
--  200 まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--  写真のファイルは quiz_photos/。表には名前だけを持つ。時刻の *_ms はサーバーの時刻（ミリ秒）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE quiz (
    quiz_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code         CHAR(6)      NOT NULL,                 -- 参加コード
    host_user_id INT UNSIGNED NOT NULL,
    title        VARCHAR(50)  NOT NULL,
    time_limit   SMALLINT UNSIGNED NOT NULL DEFAULT 30, -- 1問の秒数
    phase        ENUM('lobby','question','end') NOT NULL DEFAULT 'lobby',
    photo_id     INT UNSIGNED DEFAULT NULL,             -- 出題中の写真
    start_ms     BIGINT       NOT NULL DEFAULT 0,
    end_ms       BIGINT       NOT NULL DEFAULT 0,
    show_answers TINYINT(1)   NOT NULL DEFAULT 0,       -- 各班の回答を発表
    show_correct TINYINT(1)   NOT NULL DEFAULT 0,       -- 正解を発表
    played_at    DATETIME     DEFAULT NULL,             -- 最後に出題した日時（自動削除の起点）
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (quiz_id),
    UNIQUE KEY uq_quiz_code (code),
    CONSTRAINT fk_quiz_host FOREIGN KEY (host_user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE quiz_photo (
    photo_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    quiz_id   INT UNSIGNED NOT NULL,
    file_name CHAR(36)     NOT NULL,
    answer    VARCHAR(100) NOT NULL DEFAULT '',
    PRIMARY KEY (photo_id),
    UNIQUE KEY uq_quiz_photo (quiz_id, photo_id),
    CONSTRAINT fk_quiz_photo_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE quiz_team (
    quiz_id INT UNSIGNED     NOT NULL,
    team_no TINYINT UNSIGNED NOT NULL,
    ready   TINYINT(1)       NOT NULL DEFAULT 0,        -- 準備OK
    PRIMARY KEY (quiz_id, team_no),
    CONSTRAINT fk_quiz_team_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 参加している端末。ログインしないので、端末ごとの合言葉のハッシュで見分ける
CREATE TABLE quiz_player (
    quiz_id    INT UNSIGNED      NOT NULL,
    token_hash CHAR(64)          NOT NULL,
    team_no    TINYINT UNSIGNED  NOT NULL,
    loaded     SMALLINT UNSIGNED NOT NULL DEFAULT 0,    -- 受け取った写真の枚数
    last_seen  DATETIME          NOT NULL,
    PRIMARY KEY (quiz_id, token_hash),
    KEY idx_quiz_player_token (token_hash),
    CONSTRAINT fk_quiz_player_team FOREIGN KEY (quiz_id, team_no) REFERENCES quiz_team (quiz_id, team_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 班の回答（班で1つ。班の全員が打てる）
CREATE TABLE quiz_answer (
    quiz_id   INT UNSIGNED     NOT NULL,
    photo_id  INT UNSIGNED     NOT NULL,
    team_no   TINYINT UNSIGNED NOT NULL,
    body      VARCHAR(100)     NOT NULL,
    editor    CHAR(64)         NOT NULL,                -- 最後に打った端末
    edited_ms BIGINT           NOT NULL,
    PRIMARY KEY (quiz_id, photo_id, team_no),
    CONSTRAINT fk_quiz_answer_photo FOREIGN KEY (quiz_id, photo_id) REFERENCES quiz_photo (quiz_id, photo_id) ON DELETE CASCADE,
    CONSTRAINT fk_quiz_answer_team FOREIGN KEY (quiz_id, team_no) REFERENCES quiz_team (quiz_id, team_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
