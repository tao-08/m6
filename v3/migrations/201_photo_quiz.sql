-- =====================================================================
--  写真当てクイズ（quiz.php・quiz_play.php。合宿の班対抗）
--  200 まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--  写真のファイルは quiz_photos/。表には名前だけを持つ。時刻の *_ms はサーバーの時刻（ミリ秒）
-- =====================================================================
SET NAMES utf8mb4;

-- 公開前に表の形を変えたので、先に流していた場合は作り直す（この機能はまだ公開していない）
DROP TABLE IF EXISTS quiz_answer, quiz_player, quiz_team, quiz_photo, quiz;

CREATE TABLE quiz (
    quiz_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code         CHAR(6)      NOT NULL,                 -- 参加コード
    host_user_id INT UNSIGNED NOT NULL,
    title        VARCHAR(50)  NOT NULL,
    time_limit   SMALLINT UNSIGNED NOT NULL DEFAULT 30, -- 1問の秒数
    phase        ENUM('lobby','question','end') NOT NULL DEFAULT 'lobby',
    photo_id     INT UNSIGNED DEFAULT NULL,             -- 出題中の写真
    mode         ENUM('normal','buzz') NOT NULL DEFAULT 'normal', -- 出題中の問題の形式（buzz = 早押し）
    start_ms     BIGINT       NOT NULL DEFAULT 0,
    end_ms       BIGINT       NOT NULL DEFAULT 0,
    show_answers SMALLINT UNSIGNED NOT NULL DEFAULT 0,  -- 回答を発表した班（n班 = 2^(n-1) の足し算）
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
    played    TINYINT(1)   NOT NULL DEFAULT 0,          -- 出題済み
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

-- 回答。端末ごとに持つ（打っている間もほかの端末を止めない）
--   n = 0 … 打っている途中の内容（通常の問題では、班で最後に打った内容が班の回答）
--   n >= 1 … 早押しで送信した回答（班で最も早いものが班の回答。2つ目以降も残す）
CREATE TABLE quiz_answer (
    quiz_id    INT UNSIGNED     NOT NULL,
    photo_id   INT UNSIGNED     NOT NULL,
    team_no    TINYINT UNSIGNED NOT NULL,
    token_hash CHAR(64)         NOT NULL,
    n          TINYINT UNSIGNED NOT NULL,
    body       VARCHAR(100)     NOT NULL,
    at_ms      BIGINT           NOT NULL,
    PRIMARY KEY (quiz_id, photo_id, team_no, token_hash, n),
    CONSTRAINT fk_quiz_answer_photo FOREIGN KEY (quiz_id, photo_id) REFERENCES quiz_photo (quiz_id, photo_id) ON DELETE CASCADE,
    CONSTRAINT fk_quiz_answer_team FOREIGN KEY (quiz_id, team_no) REFERENCES quiz_team (quiz_id, team_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
