-- =====================================================================
--  リバーシの対戦（reversi_vs.php）の部屋と参加者の表を作る
--  180_solo_best.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  reversi_room   — 部屋。state は対局の状態の JSON。version は state が変わるたびに増える。phase は一覧の絞り込み用
--  reversi_player — 部屋にいる2人（観戦者は行を持たない）。last_seen は最後に通信した時刻
--  点数はコンピューター戦と同じ solo_best（game = 'reversi'）に入れる
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE reversi_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_reversi_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE reversi_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_reversi_player_seat (room_id, seat),
    KEY idx_reversi_player_user (user_id),
    CONSTRAINT fk_reversi_player_room FOREIGN KEY (room_id) REFERENCES reversi_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_reversi_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
