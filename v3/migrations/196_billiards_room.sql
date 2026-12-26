-- =====================================================================
--  ビリヤードの対戦（billiards_vs.php）の部屋・参加者・チャットの表を作る
--  195_play_time.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  billiards_room   — 部屋。state は対局の状態の JSON（直前の一打の動きも持つので MEDIUMTEXT）
--  billiards_player — 部屋にいる2人（観戦者は行を持たない）
--  billiards_chat   — 部屋の中の発言。部屋が消えると一緒に消える
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE billiards_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      MEDIUMTEXT   NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_billiards_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE billiards_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 待機の画面を見ていない（通知を送る相手）
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_billiards_player_seat (room_id, seat),
    KEY idx_billiards_player_user (user_id),
    CONSTRAINT fk_billiards_player_room FOREIGN KEY (room_id) REFERENCES billiards_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_billiards_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE billiards_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_billiards_chat_room (room_id, chat_id),
    KEY idx_billiards_chat_user (user_id),
    CONSTRAINT fk_billiards_chat_room FOREIGN KEY (room_id) REFERENCES billiards_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_billiards_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
