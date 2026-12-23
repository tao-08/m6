-- =====================================================================
--  大富豪（daifugo.php）の部屋・参加者・月間ランキングの表を作る
--  177_drop_band_acr_file.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  daifugo_room   — 部屋。state は対戦の状態の JSON（手札を含むので、そのまま画面に返さない）。
--                   version は state が変わるたびに増える。phase は募集一覧の絞り込み用
--  daifugo_player — 部屋にいる人（CPU は行を持たない）。last_seen は最後に通信した時刻
--  daifugo_month  — 部員ごと・月ごとの負かした人数の合計
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE daifugo_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      MEDIUMTEXT   NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_daifugo_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE daifugo_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_daifugo_player_seat (room_id, seat),
    KEY idx_daifugo_player_user (user_id),
    CONSTRAINT fk_daifugo_player_room FOREIGN KEY (room_id) REFERENCES daifugo_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_daifugo_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE daifugo_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_daifugo_month_score (month_start, score),
    CONSTRAINT fk_daifugo_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
