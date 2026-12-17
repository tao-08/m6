-- ライブの YouTube のリンクを複数にする（2つ目以降。1つ目は live.youtube_url）
CREATE TABLE live_video (
    live_id    INT UNSIGNED     NOT NULL,
    sort_order TINYINT UNSIGNED NOT NULL,  -- 1 = 2つ目
    url        VARCHAR(500)     NOT NULL,
    PRIMARY KEY (live_id, sort_order),
    CONSTRAINT fk_lv_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- タイトルの保存先に、再生リストの ID（最長64文字）も入れられるようにする
ALTER TABLE youtube_title MODIFY video_id VARCHAR(64) NOT NULL;
