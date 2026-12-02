-- =====================================================================
--  おすすめ飲食店（eat.php）: お店と口コミの表
--  164_yt_video_edit.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
-- =====================================================================
SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
--  おすすめ飲食店（eat.php。migrations/165）
--  eat_place  … お店。Google の Place ID で1店1行。名前・住所・座標は保存時にサーバーが Google から取り直す（lib/eat.php）
--               campus = いちばん近いキャンパス名（studio_campuses() の name）。キャンパスのタブの絞り込みに使う
--  eat_review … 口コミ。1人1店1件（同じ店にもう一度投稿すると上書き）。口コミが0件になったお店は消す
-- ---------------------------------------------------------------------
CREATE TABLE eat_place (
    eat_place_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    google_place_id VARCHAR(255)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name            VARCHAR(120)  NOT NULL,
    address         VARCHAR(255)  NOT NULL DEFAULT '',
    lat             DECIMAL(9,6)  NOT NULL,
    lng             DECIMAL(9,6)  NOT NULL,
    maps_url        VARCHAR(500)  NOT NULL DEFAULT '',
    hours           TEXT          NULL,          -- 曜日ごとの営業時間（月→日の7件の JSON 配列）。投稿で初めて保存するときに Google から取る
    hours_updated_at DATETIME     NULL,          -- hours を Google から取った日時。lib/eat_hours_cron.php が古い順に取り直す
    campus          VARCHAR(10)   NOT NULL,
    created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_place_id),
    UNIQUE KEY uq_eat_place_google (google_place_id),
    KEY idx_eat_place_campus (campus)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE eat_review (
    eat_review_id INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    eat_place_id  INT UNSIGNED     NOT NULL,
    user_id       INT UNSIGNED     NOT NULL,
    genre         VARCHAR(10)      CHARACTER SET ascii NOT NULL, -- EAT_GENRES のキー
    price         TINYINT UNSIGNED NOT NULL,                     -- EAT_PRICES のキー（1〜3）
    rating        TINYINT UNSIGNED NOT NULL,                     -- 1〜5
    menu          VARCHAR(40)      NOT NULL DEFAULT '',
    comment       VARCHAR(300)     NOT NULL DEFAULT '',
    created_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_review_id),
    UNIQUE KEY uq_eat_review_user (eat_place_id, user_id),
    KEY idx_eat_review_user (user_id),
    CONSTRAINT fk_eat_review_place FOREIGN KEY (eat_place_id) REFERENCES eat_place (eat_place_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eat_review_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  eat_report … 口コミの通報。1人1口コミ1件（掲示板の board_report と同じ作り）
-- ---------------------------------------------------------------------
CREATE TABLE eat_report (
    eat_review_id INT UNSIGNED     NOT NULL,
    user_id       INT UNSIGNED     NOT NULL,
    reason        TINYINT UNSIGNED NOT NULL,  -- BOARD_REPORT_REASONS のキー
    created_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_review_id, user_id),
    KEY idx_eat_report_user (user_id),
    CONSTRAINT fk_eat_report_review FOREIGN KEY (eat_review_id) REFERENCES eat_review (eat_review_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eat_report_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
