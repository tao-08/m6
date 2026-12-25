-- =====================================================================
--  アビーカジノ（casino.php）の口座・持ち物・月間の稼ぎ・進行中の勝負の表を作る
--  185_gakkiya.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  casino_account — 所持アビーと借金。最初に書き込むときに作る
--  casino_item    — 持ち物（1人1点ずつ）。worn は着けているアクセサリー
--  casino_month   — 部員ごと・月ごとのカジノのゲームの差し引き（マイナスあり）
--  casino_round   — ブラックジャックとハイ＆ローの進行中の勝負。終わったら行を消す
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE casino_account (
    user_id    INT UNSIGNED    NOT NULL,
    cash       BIGINT UNSIGNED NOT NULL,
    debt       BIGINT UNSIGNED NOT NULL DEFAULT 0,
    bonus_on   DATE            NULL,             -- 毎日ボーナスを最後に受け取った日
    reward_on  DATE            NULL,             -- reward_sum の日
    reward_sum INT UNSIGNED    NOT NULL DEFAULT 0, -- その日のほかのゲームの報酬の合計
    play_at    INT UNSIGNED    NOT NULL DEFAULT 0, -- 参加報酬を最後に付けた時刻（UNIX 秒）
    play_sum   INT UNSIGNED    NOT NULL DEFAULT 0, -- その日の参加報酬の合計
    updated_at DATETIME        NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_casino_account_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_item (
    user_id   INT UNSIGNED NOT NULL,
    item      VARCHAR(20)  CHARACTER SET ascii NOT NULL,
    worn      BOOLEAN      NOT NULL DEFAULT FALSE,
    bought_at DATETIME     NOT NULL,
    PRIMARY KEY (user_id, item),
    CONSTRAINT fk_casino_item_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       BIGINT       NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_casino_month_score (month_start, score),
    CONSTRAINT fk_casino_month_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_round (
    user_id    INT UNSIGNED NOT NULL,
    game       VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (user_id, game),
    CONSTRAINT fk_casino_round_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
