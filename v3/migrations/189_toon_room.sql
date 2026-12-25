-- =====================================================================
--  スプラッシュトゥーン（music_toon.php）の通信対戦の部屋の表を作る
--  187 まで流した DB（本番も含む）に、追加で流す。188 が無くても流せる。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  toon_room   — 部屋。state は CPU の強さ・会場・席順などの JSON（lib/toon_room.php）
--  toon_player — 部屋にいる人（CPU は行を持たない）
--  toon_signal — 端末どうしを直接つなぐための情報。相手が受け取ったら消す
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE toon_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL, -- 'wait' | 'play'
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_toon_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE toon_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    peer      CHAR(12)         CHARACTER SET ascii NOT NULL, -- 端末どうしで使う番号。タブごとに違う
    seat      TINYINT UNSIGNED NOT NULL,                     -- 0・1 と 2・3 がそれぞれ味方
    weapon    VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    look      TINYINT UNSIGNED NOT NULL,                     -- アバターの番号
    last_seen DATETIME         NOT NULL,
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_toon_player_seat (room_id, seat),
    KEY idx_toon_player_user (user_id),
    CONSTRAINT fk_toon_player_room FOREIGN KEY (room_id) REFERENCES toon_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_toon_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE toon_signal (
    signal_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id   INT UNSIGNED NOT NULL,
    from_user INT UNSIGNED NOT NULL,
    to_user   INT UNSIGNED NOT NULL,
    body      TEXT         NOT NULL,
    PRIMARY KEY (signal_id),
    KEY idx_toon_signal_to (room_id, to_user, signal_id),
    KEY idx_toon_signal_from (room_id, from_user),
    CONSTRAINT fk_toon_signal_from FOREIGN KEY (room_id, from_user) REFERENCES toon_player (room_id, user_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_toon_signal_to FOREIGN KEY (room_id, to_user) REFERENCES toon_player (room_id, user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
