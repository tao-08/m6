-- スプラッシュトゥーンの観戦: 部屋を仕切る端末が送る試合の状況と、観戦者が最後に見に来た時刻
ALTER TABLE toon_room
    ADD COLUMN IF NOT EXISTS watch_data TEXT NULL,
    ADD COLUMN IF NOT EXISTS watched_at DATETIME NULL;
