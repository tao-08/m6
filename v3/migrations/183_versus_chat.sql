-- =====================================================================
--  対戦ゲーム（大富豪・リバーシ）の部屋のチャットの表を作る
--  182_sched_avail.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  daifugo_chat / reversi_chat — 部屋の中の発言。部屋が消えると一緒に消える
--  部屋への外部キーを張るため、表はゲームごとに分ける
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE daifugo_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_daifugo_chat_room (room_id, chat_id),
    KEY idx_daifugo_chat_user (user_id),
    CONSTRAINT fk_daifugo_chat_room FOREIGN KEY (room_id) REFERENCES daifugo_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_daifugo_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE reversi_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_reversi_chat_room (room_id, chat_id),
    KEY idx_reversi_chat_user (user_id),
    CONSTRAINT fk_reversi_chat_room FOREIGN KEY (room_id) REFERENCES reversi_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_reversi_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
