-- スプラッシュトゥーンの対戦通知: 画面を見ていない人を覚える（ほかの対戦の表と同じ列）
ALTER TABLE toon_player ADD COLUMN IF NOT EXISTS hidden TINYINT(1) NOT NULL DEFAULT 0;
