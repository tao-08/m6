-- =====================================================================
--  たくさん稼げ！楽器屋バイト（gakkiya.php）の部屋・参加者・接続情報・月間ランキングの表を作る
--  184_versus_push.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  gakkiya_room   — 部屋。state は対戦の状態の JSON。version は state が変わるたびに増える
--  gakkiya_player — 部屋にいる人（CPU は行を持たない）。seat は 0〜3
--  gakkiya_signal — 端末どうしの接続情報と、直接つながらない人への中継。相手と種類ごとに最新の1件だけ持つ
--  gakkiya_month  — 部員ごと・月ごとの1位の回数
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE gakkiya_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_gakkiya_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 画面を見ていない
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_gakkiya_player_seat (room_id, seat),
    KEY idx_gakkiya_player_user (user_id),
    CONSTRAINT fk_gakkiya_player_room FOREIGN KEY (room_id) REFERENCES gakkiya_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_gakkiya_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_signal (
    room_id   INT UNSIGNED     NOT NULL,
    from_seat TINYINT UNSIGNED NOT NULL,
    to_seat   TINYINT UNSIGNED NOT NULL,
    kind      VARCHAR(4)       CHARACTER SET ascii NOT NULL, -- 'sdp' | 'data'
    rev       BIGINT UNSIGNED  NOT NULL,                     -- 書いた時刻（マイクロ秒）。書くたびに増える
    body      TEXT             NOT NULL,
    PRIMARY KEY (room_id, from_seat, to_seat, kind),
    KEY idx_gakkiya_signal_to (room_id, to_seat, rev),
    CONSTRAINT fk_gakkiya_signal_from FOREIGN KEY (room_id, from_seat) REFERENCES gakkiya_player (room_id, seat) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_gakkiya_signal_to FOREIGN KEY (room_id, to_seat) REFERENCES gakkiya_player (room_id, seat) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_gakkiya_month_score (month_start, score),
    CONSTRAINT fk_gakkiya_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
