-- =====================================================================
--  ゲームのランキング（ブロックパズル・イントロクイズ共通）に出す名義
--  162_live_yt_playlist.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  user_account.game_name — NULL = 本名（name）を出す。ランキングの自分の名前を押して変える（api_game_name.php）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE user_account ADD COLUMN game_name VARCHAR(30) NULL AFTER name;
