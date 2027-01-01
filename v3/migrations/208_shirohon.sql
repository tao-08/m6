-- =====================================================================
--  白本（shirohon.php。lib/shirohon.php）。スペシャルコンテンツの1件が1冊
--  3つとも special_id を持たせる（変更履歴から戻すときに一緒に戻すため。lib/history_master.php の 'special'）
--  （これから新しく作る人は schema.sql に含まれているので不要）
-- =====================================================================
SET NAMES utf8mb4;

CREATE TABLE shirohon (
    special_id INT UNSIGNED NOT NULL,
    published  TINYINT(1)   NOT NULL DEFAULT 0,          -- 1 = 確認が済み、見られる人に出す
    PRIMARY KEY (special_id),
    CONSTRAINT fk_shirohon_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE shirohon_page (
    special_id INT UNSIGNED      NOT NULL,
    page_no    SMALLINT UNSIGNED NOT NULL,
    kind       ENUM('profile', 'ranking', 'other') NOT NULL DEFAULT 'other',
    name       VARCHAR(50)       NOT NULL DEFAULT '',    -- 自己紹介の本人の名前（読み取った、または直した文字）
    member_id  INT UNSIGNED      NULL,                   -- name に当たるメンバー。NULL = 当たる人がいない
    read_name  VARCHAR(50)       NOT NULL DEFAULT '',    -- 自動で補完したときの、読み取ったままの名前
    file_name  VARCHAR(40)       NOT NULL,               -- ページの画像（storage/live_images/）
    pdf_name   VARCHAR(40)       NULL,                   -- そのページだけの PDF。大きすぎるときは NULL
    PRIMARY KEY (special_id, page_no),
    KEY idx_shirohon_page_member (member_id),
    CONSTRAINT fk_shirohon_page_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_page_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE shirohon_rank (
    special_id INT UNSIGNED      NOT NULL,
    page_no    SMALLINT UNSIGNED NOT NULL,
    category   VARCHAR(40)       NOT NULL,
    rank_no    TINYINT UNSIGNED  NOT NULL,
    name       VARCHAR(50)       NOT NULL,
    member_id  INT UNSIGNED      NULL,
    read_name  VARCHAR(50)       NOT NULL DEFAULT '',    -- 自動で補完したときの、読み取ったままの名前
    PRIMARY KEY (special_id, page_no, category, name),
    KEY idx_shirohon_rank_member (member_id),
    CONSTRAINT fk_shirohon_rank_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_rank_page FOREIGN KEY (special_id, page_no) REFERENCES shirohon_page (special_id, page_no) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_rank_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 自分のメンバーページに白本を出さない人
CREATE TABLE shirohon_hide (
    member_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (member_id),
    CONSTRAINT fk_shirohon_hide_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
