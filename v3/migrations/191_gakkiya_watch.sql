-- 楽器屋バイトの観戦: ホストが送る試合の状況と、観戦者が最後に見に来た時刻
ALTER TABLE gakkiya_room
    ADD COLUMN IF NOT EXISTS watch_data TEXT NULL,
    ADD COLUMN IF NOT EXISTS watched_at DATETIME NULL;
