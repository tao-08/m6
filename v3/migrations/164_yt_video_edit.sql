-- =====================================================================
--  ライブ動画の自動アップロード: 動画タイトルの先頭・サイトからの動画の編集
--  163_game_name.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
--
--  live.yt_title … 動画タイトルの先頭（「9月」→「9月 バンド名」）。NULL ならライブ名から「ライブ」を除いたもの（lib/youtube.php の live_yt_title）
--  yt_upload_video … フォームから YouTube に上げた動画（scripts/yt_pipeline.py が api_yt_upload.php で入れる）。
--    バンド編集のモーダルでタイトル・概要欄・サムネイルを直すと pending = 1 になり、次の回に YouTube に反映して 0 に戻す
--    thumb_file … 反映待ちのサムネイル（storage/live_images/ のファイル名）。反映したら消して NULL
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE live ADD COLUMN yt_title VARCHAR(50) NULL AFTER yt_playlist_id;

CREATE TABLE yt_upload_video (
    video_id    CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    band_id     INT UNSIGNED NOT NULL,
    title       VARCHAR(100) NOT NULL,
    description TEXT         NOT NULL,
    thumb_file  VARCHAR(40)  NULL,
    pending     BOOLEAN      NOT NULL DEFAULT FALSE,
    edited_at   DATETIME     NULL,
    PRIMARY KEY (video_id),
    KEY idx_yuv_band (band_id),
    KEY idx_yuv_pending (pending),
    CONSTRAINT fk_yuv_band FOREIGN KEY (band_id) REFERENCES band (band_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
