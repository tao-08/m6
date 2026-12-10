-- 169_artist_name_skip.sql — 「名前を選ぶ」画面（artist_names_pick.php）で、対象外にしたアーティスト名
--   カタカナのままにしたい名前（スピッツなど）を、一覧から外して下の「対象外」にしまう。
--   主キー name: 1つの名前は1回だけ。名前そのもの（artist_name と同じ表記）で持つ
CREATE TABLE IF NOT EXISTS artist_name_skip (
    name       VARCHAR(255) NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
