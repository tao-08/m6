-- =====================================================================
--  161_yt_drive_folder_name.sql — 紐付けたフォルダの名前を覚える
-- =====================================================================
--  160_unconfirmed.sql まで流した DB（本番も含む）に、追加で流す。
--  ★ このSQLを本番DBで流してから、コードをデプロイすること
--  yt_drive_folder.name … ドライブのフォルダ名。紐付けたときに入れる（api_yt_drive.php）
--    NULL のフォルダは setlist_jobs.php?tab=chapter を開いたときに取って入れる
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE yt_drive_folder
    ADD COLUMN name VARCHAR(255) NULL AFTER folder_id;
