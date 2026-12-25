-- =====================================================================
--  対戦の通知（大富豪・リバーシ）の列を足す
--  183_versus_chat.sql まで流した DB（本番も含む）に、追加で流す。
--  （これから新しく作る人は schema.sql に含まれているので不要）
--
--  user_account.push_versus — 対戦の通知を受け取る
--  {ゲーム}_player.hidden   — 待機の画面を見ていない（通知を送る相手）
-- =====================================================================
SET NAMES utf8mb4;

ALTER TABLE user_account
    ADD COLUMN push_versus BOOLEAN NOT NULL DEFAULT TRUE AFTER push_notice;

ALTER TABLE daifugo_player
    ADD COLUMN hidden BOOLEAN NOT NULL DEFAULT FALSE AFTER last_seen;

ALTER TABLE reversi_player
    ADD COLUMN hidden BOOLEAN NOT NULL DEFAULT FALSE AFTER last_seen;
