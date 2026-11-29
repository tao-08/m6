-- =====================================================================
--  162_live_yt_playlist.sql — フォームで送られた動画を入れる、ライブごとの YouTube の再生リスト
-- =====================================================================
--  161_yt_drive_folder_name.sql まで流した DB（本番も含む）に、追加で流す。
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
--  live.yt_playlist_id … scripts/yt_pipeline.py が最初の動画を上げたときに作った再生リスト（名前はライブ名・限定公開）
--    live.youtube_url とは別。そちらは他人の再生リストのこともあり、自分のチャンネルの再生リストにしか動画を足せないため
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE live
    ADD COLUMN yt_playlist_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER drive_url;
