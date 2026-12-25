-- =====================================================================
--  絵しりとり（eshiritori.php）の部屋・参加者・絵の表を作る
--  191_gakkiya_watch.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  eshiritori_room    — 部屋。state は進行の JSON。version は state が変わるたびに増える。phase は一覧の絞り込み用
--  eshiritori_player  — 部屋にいる人。last_seen は最後に通信した時刻
--  eshiritori_drawing — 描かれた絵と、描いた人が答えた言葉。image は PNG の base64
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE eshiritori_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_eshiritori_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE eshiritori_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    TINYINT(1)       NOT NULL DEFAULT 0,
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_eshiritori_player_seat (room_id, seat),
    KEY idx_eshiritori_player_user (user_id),
    CONSTRAINT fk_eshiritori_player_room FOREIGN KEY (room_id) REFERENCES eshiritori_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eshiritori_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE eshiritori_drawing (
    room_id INT UNSIGNED     NOT NULL,
    turn_no TINYINT UNSIGNED NOT NULL,
    user_id INT UNSIGNED     NOT NULL,
    word    VARCHAR(20)      NOT NULL,
    image   MEDIUMTEXT       CHARACTER SET ascii NOT NULL,
    PRIMARY KEY (room_id, turn_no),
    KEY idx_eshiritori_drawing_user (user_id),
    CONSTRAINT fk_eshiritori_drawing_room FOREIGN KEY (room_id) REFERENCES eshiritori_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eshiritori_drawing_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
