-- =====================================================================
--  AbbeyRoad.online v3 — 「一番合理的な構成」で設計し直したスキーマ
-- =====================================================================
--  local_abbeydb とは別の DB に流すこと（例: abbey_v3）。
--    phpMyAdmin で DB を作成 → 「インポート」でこのファイルを選ぶ
--
--  ER 図（1 ─< 多）
--
--    live ─< live_day ─< band >─ band_member ─< member ── user_account
--               │          │   │       │   ╲
--             venue   artist   │  instrument ╲
--                              └─< song ─< song_performer（曲ごとに誰が何を弾いたか）
--
--  設計の方針（なぜこうしたか）
--    1. 1つの事実は1か所にだけ書く（正規化）
--         - 「誰がどのバンドで何を弾いたか」は band_member の1テーブルだけ。
--           local_abbeydb の band_member + band_member_instrument の二重管理をやめた。
--         - 「ギターボーカル」は「Vo」と「Gt」の2行で表す（楽器の組み合わせを楽器マスタに入れない）。
--         - 「何のコピーか」を artist テーブルに分けた。
--           「ヨルシカ（安田）」「ヨルシカ（八木）」が同じヨルシカだと DB が分かるので、
--           「よくコピーされるアーティスト」が GROUP BY 1発で出せる。
--    2. 間違ったデータを DB が拒否する（制約）
--         - 主キー / UNIQUE / FOREIGN KEY / CHECK を全テーブルに付けた。
--         - 中間テーブルは複合主キーで「同じ行2回」を防ぐ。
--    3. 「分からない」は NULL で表す
--         - 日付不明を '0000-00-00'、年度不明を 0000 で表さない（NULL にする）。
--    4. 消すときの動きを決めておく（ON DELETE）
--         - ライブを消したら日程・バンド・出演記録も一緒に消える（CASCADE）。
--         - 出演記録があるメンバーは消せない（RESTRICT）→ 統合ツールを使う。
--
--  照合順序は utf8mb4_general_ci（XAMPP の MariaDB 10.4 で使え、
--  「は」と「ば」を別の文字として扱う。unicode_ci だと同じ扱いになり、名前の UNIQUE が誤爆する）
-- =====================================================================

SET NAMES utf8mb4;
-- 作り直し用: すでにテーブルがあれば消してから作る。
-- まっさらな DB に流すと「Note: #1051 '〜' は不明な表です」が表の数だけ出るが、
-- これは「消そうとした表が最初から無かった」というだけの“お知らせ”で、エラーではない。
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS instrument_sticker, instrument_favorite, billiards_chat, billiards_player, billiards_room, casino_round, casino_month, casino_item, casino_account, gakkiya_signal, gakkiya_month, gakkiya_player, gakkiya_room, toon_signal, toon_player, toon_room, toon_month, reversi_chat, daifugo_chat, artist_name_skip, band_audio, band_audio_chapter, band_audio_unconfirmed, band_drive_file, band_survey_view_year, band_survey_viewer, band_video, board_thread_year, eat_hours_usage, eat_place, eat_report, eat_review, live_video, practice_pin, sched_google_calendar, sched_studio_short, sheet_template, sheet_template_venue, song_kana, song_link_chapter, song_link_shared_mark, special_content, special_view_year, studio, studio_discount, studio_equipment, studio_equipment_room, studio_need, studio_pack, studio_pack_discount, studio_pack_room, studio_plan, studio_rate, studio_rate_discount, studio_rate_room, studio_rental, studio_room, venue_equipment, venue_station, youtube_title, yt_drive_folder, yt_upload_video, studio_area_order, studio_history, reversi_player, reversi_room, daifugo_month, daifugo_player, daifugo_room, band_survey, sched_nav_cache, sched_google_event, sched_fix, sched_google, sched_travel, sched_ignore, sched_weekly, sched_poll_studio, sched_poll_member, sched_poll, sched_busy, sched_class, sched_profile, crane_prize_stat, solo_best, intro_best, block_month_best, block_best, sheet_log, song_link_practice, song_link, song_part, song_work_primary, venue_image, song_catalog, song_tab_ai_usage, song_meta_image, song_tab_image, song_meta, song_tab_practice, song_tab_revision, song_tab, timetable_draft_presence, timetable_draft, band_image, notice_image, board_post_image, live_image, push_subscription, comment_like, comment_reply, comment, board_poll_vote, board_poll_option, board_thread_mute, board_notify_category, board_notify, board_report, board_post_like, board_post_reply, board_read, board_post, board_thread, board_category, notice_read, notice, notice_category, change_unit, change_op, inquiry, band_like, app_setting, login_attempt, track_preview, track_link_cache, album_link_cache,
    check_dismiss, band_check_member, member_role, role, artist_alias, member_favorite_album, song_performer, song, track, band_member, live_break, band,
    artist, live_day, live, venue, instrument, user_account, member;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
--  member — サークル員（出演する人）
-- ---------------------------------------------------------------------
CREATE TABLE member (
    member_id  INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    name       VARCHAR(50)       NOT NULL,             -- 表示名（空白なしで統一して保存）
    name_kana  VARCHAR(50)       NULL,                 -- 不明なら NULL（'' で代用しない）
    bio        VARCHAR(100)      NULL,                 -- プロフィールメッセージ（改行可）。書いていなければ NULL
    entry_year SMALLINT UNSIGNED NULL,                 -- 入部年度
    faculty    VARCHAR(20)       NULL,                 -- 学部（FACULTIES のどれか）。NULL = 選んでいない
    music_app  VARCHAR(20) CHARACTER SET ascii NULL,  -- 使っている音楽アプリ（マイアルバムのリンクをこれで開く）。NULL = 選んでいない
    retired    TINYINT(1)        NOT NULL DEFAULT 0,   -- 1 = 退会済み（行は消さずに印だけ。出演履歴を残すため）
    created_at DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (member_id),
    UNIQUE KEY uq_member_name (name),
    CONSTRAINT ck_member_entry CHECK (entry_year IS NULL OR entry_year BETWEEN 1950 AND 2100),
    CONSTRAINT ck_member_music_app
        CHECK (music_app IS NULL OR music_app IN ('spotify', 'apple_music', 'youtube_music', 'line_music')),
    CONSTRAINT ck_member_faculty CHECK (faculty IS NULL OR faculty IN
        ('法学部', '政治経済学部', '商学部', '経営学部', '文学部', '情報コミュニケーション学部',
         '総合数理学部', '理工学部', '農学部', '国際日本学部'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  role — 係（会計・PA など）のマスタ。プロフィールの「新しい係」で増える
--  member_role — 誰がどの係か（1人で複数の係を持てるので中間テーブル）
--    主キー (member_id, role_id): 同じ人に同じ係を2回付けられない
--    使われている係は消せない（ON DELETE RESTRICT。消すなら admin_roles.php で統合）
-- ---------------------------------------------------------------------
CREATE TABLE role (
    role_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name    VARCHAR(30)  NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,          -- 並び順（admin_venues.php・admin_roles.php の ↑↓）
    PRIMARY KEY (role_id),
    UNIQUE KEY uq_role_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE member_role (
    member_id INT UNSIGNED NOT NULL,
    role_id   INT UNSIGNED NOT NULL,
    PRIMARY KEY (member_id, role_id),
    CONSTRAINT fk_mr_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_mr_role FOREIGN KEY (role_id) REFERENCES role (role_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  user_account — ログインするアカウント
--    メンバーと 1対1（または未紐付け）。member_id を UNIQUE にして
--    「1人のメンバーに2つのアカウント」を DB レベルで防ぐ。
-- ---------------------------------------------------------------------
CREATE TABLE user_account (
    user_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
    login_id      VARCHAR(25)  NOT NULL,
    name          VARCHAR(50)  NOT NULL,
    game_name     VARCHAR(30)  NULL,                    -- ゲームのランキングに出す名義。NULL = 本名（api_game_name.php。migrations/163）
    password_hash VARCHAR(255) NOT NULL,               -- password_hash() の結果だけ
    password_changed_at DATETIME NULL,                 -- パスワードを変えた日時。セッションの写しと違う端末はログアウト（require_login。migrations/065）
    is_admin      BOOLEAN      NOT NULL DEFAULT FALSE, -- NULL を許さない（「NULL=管理者じゃない？」の曖昧さを消す）
    is_executive  BOOLEAN      NOT NULL DEFAULT FALSE, -- 幹部（管理者の権限の一部が使える。migrations/063）
    email         VARCHAR(254) NULL,                    -- 問い合わせの通知先。管理者だけが登録できる（contact.php）
    member_id     INT UNSIGNED NULL,
    tutorial_seen_at DATETIME  NULL,                    -- チュートリアルを閉じた日時。NULL = まだ見ていない（partials/tutorial.php）
    hide_retired_suggest BOOLEAN NOT NULL DEFAULT TRUE, -- 退会した人をメンバー名の候補に出さない（account.php）
    show_back_button BOOLEAN NOT NULL DEFAULT TRUE,     -- 左下の戻るボタンを出す（account.php・assets/app.js の setupBackButton）
    count_upcoming BOOLEAN NOT NULL DEFAULT FALSE,      -- まだ来ていない日程のバンドもメンバーページの集計に数える（account.php・member.php）
    push_board     BOOLEAN NOT NULL DEFAULT FALSE,      -- 掲示板をアプリ通知にする（account.php・lib/push.php。migrations/054）
    push_important BOOLEAN NOT NULL DEFAULT FALSE,      -- 重要なお知らせをアプリ通知にする
    push_notice    BOOLEAN NOT NULL DEFAULT FALSE,      -- その他のお知らせをアプリ通知にする
    push_versus    BOOLEAN NOT NULL DEFAULT TRUE,       -- 対戦の通知を受け取る（tools.php・lib/versus.php。migrations/184）
    practice_back  TINYINT UNSIGNED NULL,               -- 練習プレイヤーの戻す・進める秒数 1〜60（全動画共通。NULL = 動画ごとの値。migrations/081）
    practice_pad   TINYINT UNSIGNED NULL,               -- 練習プレイヤーのリピート前後幅 0〜10 秒（同上）
    see_anonymous BOOLEAN NOT NULL DEFAULT TRUE,        -- 管理者だけ: 匿名・名義の投稿に本名も併記して見る。0 = 一般と同じ表示（account.php・author_html()。migrations/082）
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deactivated_at DATETIME    NULL,                    -- 退会処理日時。NULL = 有効（migrations/114）
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_user_login (login_id),
    UNIQUE KEY uq_user_member (member_id),
    CONSTRAINT fk_user_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE SET NULL           -- メンバーが統合で消えても、アカウントは残る
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  venue — 会場
-- ---------------------------------------------------------------------
CREATE TABLE venue (
    venue_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name        VARCHAR(50)  NOT NULL,
    address     VARCHAR(255) NULL,
    website_url VARCHAR(255) NULL,
    note        VARCHAR(1000) NULL,                    -- メモ（搬入口・注意事項など。migrations/074）
    sort_order  INT UNSIGNED NOT NULL DEFAULT 0,       -- 並び順（admin_venues.php・admin_roles.php の ↑↓）
    PRIMARY KEY (venue_id),
    UNIQUE KEY uq_venue_name (name)                    -- 同じ会場が2つできない
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  live — ライブ（例: 2025年度 文化祭ライブ）
-- ---------------------------------------------------------------------
CREATE TABLE live (
    live_id     INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    fiscal_year SMALLINT UNSIGNED NOT NULL,            -- 年度（4月始まり）。YEAR 型は 1901〜2155 しか入らず 0000 も入るので使わない
    name        VARCHAR(50)       NOT NULL,
    youtube_url VARCHAR(500)      NULL,                -- ライブ映像などの YouTube のリンク。無ければ NULL（migrations/008）
    drive_url   VARCHAR(500)      NULL,                -- Google ドライブのフォルダのリンク（中のサブフォルダをバンドに割り当てる）。無ければ NULL（migrations/101）
    yt_playlist_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL, -- フォームで送られた動画を入れる再生リスト（migrations/162。scripts/yt_pipeline.py）
    yt_title VARCHAR(50) NULL, -- 動画タイトルの先頭。NULL ならライブ名から「ライブ」を除いたもの（migrations/164）
    PRIMARY KEY (live_id),
    UNIQUE KEY uq_live (fiscal_year, name),
    CONSTRAINT ck_live_year CHECK (fiscal_year BETWEEN 1990 AND 2100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  live_day — ライブの各日程（1日目 / 2日目 / 教室ライブ ...）
-- ---------------------------------------------------------------------
CREATE TABLE live_day (
    live_day_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    live_id      INT UNSIGNED NOT NULL,
    label        VARCHAR(50)  NOT NULL,                -- 「1日目」「教室ライブ」
    held_on      DATE         NULL,                    -- 開催日。不明なら NULL
    venue_id     INT UNSIGNED NULL,                    -- 不明なら NULL
    note         TEXT         NULL,
    total_bands  SMALLINT UNSIGNED NULL,               -- 総バンド数（手入力）。NULL = 登録済みのバンド数を使う。登録済みより少ないとトリ無し（migrations/013）
    order_unset  TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, -- 1 = 名簿だけの取り込みで出演順が未確定。トリ無し（migrations/092）
    PRIMARY KEY (live_day_id),
    UNIQUE KEY uq_live_day_label (live_id, label),     -- 同じライブに「1日目」が2つできない
    KEY idx_live_day_held_on (held_on),
    CONSTRAINT fk_day_live  FOREIGN KEY (live_id)  REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE,           -- ライブを消すと日程も消える
    CONSTRAINT fk_day_venue FOREIGN KEY (venue_id) REFERENCES venue (venue_id)
        ON UPDATE CASCADE ON DELETE SET NULL           -- 会場を消しても日程は残る
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  venue_station — 会場の最寄り駅（1会場に複数。venue_list.php / venue.php。migrations/069）
--    station_name は「駅」を付けずに保存。会場を消すと一緒に消える
-- ---------------------------------------------------------------------
CREATE TABLE venue_station (
    venue_station_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    venue_id         INT UNSIGNED      NOT NULL,
    station_name     VARCHAR(50)       NOT NULL,           -- 「駅」は付けずに保存（画面で「◯◯駅」と出す）
    walk_minutes     SMALLINT UNSIGNED NOT NULL,           -- 徒歩の分数
    sort_order       INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (venue_station_id),
    KEY idx_vs_venue (venue_id),
    CONSTRAINT fk_vs_venue FOREIGN KEY (venue_id) REFERENCES venue (venue_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  venue_equipment — 会場の機材（区分 + 機種名 + 台数。venue.php。migrations/069）
--    category の選択肢は venue.php の VENUE_EQUIP_CATEGORIES
-- ---------------------------------------------------------------------
CREATE TABLE venue_equipment (
    venue_equipment_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    venue_id           INT UNSIGNED      NOT NULL,
    category           VARCHAR(20)       NOT NULL,         -- 区分（ギターアンプ / ベースアンプ / ドラム / キーボード / PA / その他。一覧は venue.php の VENUE_EQUIP_CATEGORIES）
    maker              VARCHAR(50)       NULL,             -- メーカー（migrations/138）
    model_name         VARCHAR(100)      NOT NULL,         -- 型番（無ければ空文字）
    note               VARCHAR(100)      NULL,             -- メモ（卓など。migrations/138）
    cabinet            VARCHAR(100)      NULL,             -- キャビネット（アンプのみ。migrations/139）
    quantity           SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    sort_order         INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (venue_equipment_id),
    KEY idx_ve_venue (venue_id),
    CONSTRAINT fk_ve_venue FOREIGN KEY (venue_id) REFERENCES venue (venue_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  venue_image — 会場の添付画像（7枚まで。venue.php。migrations/071）
-- ---------------------------------------------------------------------
CREATE TABLE venue_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    venue_id   INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_vi_venue (venue_id, sort_order),
    CONSTRAINT fk_vi_venue FOREIGN KEY (venue_id) REFERENCES venue (venue_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  artist — コピー元のアーティスト（ヨルシカ、King Gnu ...）
-- ---------------------------------------------------------------------
CREATE TABLE artist (
    artist_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name      VARCHAR(100) NOT NULL,
    name_kana VARCHAR(100) NULL,       -- ふりがな。不明なら NULL（'' で代用しない）
    PRIMARY KEY (artist_id),
    UNIQUE KEY uq_artist_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  artist_alias — アーティストの別名（Oasis ⇔ オアシス など）
--    マイアルバムの artist_name は Spotify / iTunes の表記そのまま（Apple はカタカナのことがある）。
--    文字列の比較だけでは結び付けられないので、管理者が artist.php で別名を登録する。
--    主キー name: 1つの別名は1アーティストだけを指す
--    外部キー artist_id → artist: アーティストが消えたら別名も消える（統合時は artist.php が先に付け替える）
-- ---------------------------------------------------------------------
CREATE TABLE artist_alias (
    name      VARCHAR(255) NOT NULL,   -- 別名。マイアルバムの artist_name と同じ長さ
    artist_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (name),
    KEY idx_alias_artist (artist_id),
    CONSTRAINT fk_alias_artist FOREIGN KEY (artist_id) REFERENCES artist (artist_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  band — その日に出演したコピーバンド1組
--    name は「タイムテーブルに書いてあった名前」（ヨルシカ(安田) など）をそのまま残す。
--    artist_id は「何のコピーか」。
-- ---------------------------------------------------------------------
CREATE TABLE band (
    band_id     INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    live_day_id INT UNSIGNED      NOT NULL,
    artist_id   INT UNSIGNED      NULL,                -- オリジナル曲のバンドなどは NULL
    name        VARCHAR(100)      NOT NULL,
    play_order  SMALLINT UNSIGNED NOT NULL,            -- 出演順。その日の最大がトリ
    start_time  TIME              NULL,
    end_time    TIME              NULL,
    song_count  TINYINT UNSIGNED  NULL,                -- 曲数。NULL = 不明（未入力）。0 = 0曲（migrations/014）
    note        VARCHAR(255)      NULL,                -- 鍵盤の私物/貸出など
    youtube_url VARCHAR(500)      NULL,                -- このバンドの演奏動画の YouTube のリンク。無ければ NULL（migrations/012）
    is_omnibus  TINYINT(1)        NOT NULL DEFAULT 0,  -- 1 = いろんなアーティストの曲をやるバンド（曲ごとに song.artist_id を持つ。artist_id は NULL）
    needs_check TINYINT UNSIGNED  NOT NULL DEFAULT 0,  -- 🚩 確認依頼の理由のビット（0 = なし / 1 担当楽器 / 2 Vo か Vo/Gt / 4 メンバー。migrations/015, 026）
    setlist_private TINYINT(1)    NOT NULL DEFAULT 0,  -- 1 = セットリストを終演30分後まで非公開（メンバーと管理者には見える。migrations/023）
    setlist_unconfirmed TINYINT(1) NOT NULL DEFAULT 0, -- 1 = 曲の検出から保存して未確認。シャッフル再生に流さない（migrations/160）
    PRIMARY KEY (band_id),
    UNIQUE KEY uq_band_order (live_day_id, play_order), -- 同じ日に「3番目」が2組できない
    KEY idx_band_artist (artist_id),
    CONSTRAINT fk_band_day    FOREIGN KEY (live_day_id) REFERENCES live_day (live_day_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_band_artist FOREIGN KEY (artist_id) REFERENCES artist (artist_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_band_order CHECK (play_order >= 1),
    CONSTRAINT ck_band_time  CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  live_break — タイムテーブルの「休憩・転換・撤収」などバンドではない枠
--    band に混ぜると、バンドを数える所すべてで「休憩を除く」条件が要るので別テーブル。
--    並び: 「出演順が after_order のバンドの後」（0 = 最初のバンドより前）。同じ場所に複数なら seq 順
-- ---------------------------------------------------------------------
CREATE TABLE live_break (
    break_id    INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    live_day_id INT UNSIGNED      NOT NULL,
    after_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,  -- この出演順のバンドの後（0 = 最初のバンドより前）
    seq         TINYINT UNSIGNED  NOT NULL DEFAULT 0,  -- 同じ場所に2つ以上あるときの並び
    name        VARCHAR(50)       NOT NULL,            -- 休憩 / 転換 / 撤収 など
    start_time  TIME              NULL,
    end_time    TIME              NULL,
    PRIMARY KEY (break_id),
    KEY idx_break_day (live_day_id, after_order, seq),
    CONSTRAINT fk_break_day FOREIGN KEY (live_day_id) REFERENCES live_day (live_day_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_break_time CHECK (start_time IS NULL OR end_time IS NULL OR end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  instrument — 楽器マスタ
--    sort_order で表示順（Vo → Gt → Ba → Dr → Key ...）を DB が持つ。
--    「ギターボーカル」のような組み合わせは作らない（band_member に Vo と Gt の2行を入れる）。
-- ---------------------------------------------------------------------
CREATE TABLE instrument (
    instrument_id TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name          VARCHAR(30)      NOT NULL,           -- ボーカル
    short_name    VARCHAR(10)      NOT NULL,           -- Vo
    color         CHAR(7)          NULL,               -- '#rrggbb'（ライトモードの色。NULL = グレー。Vo など組み込みの楽器は app.css の色を使う。084_instrument_color.sql）
    sort_order    TINYINT UNSIGNED NOT NULL,
    default_name       VARCHAR(30)      NULL,          -- 初期設定（「初期設定に戻す」で戻る値。NULL = 初期設定なし = あとから追加した楽器。167_instrument_default.sql）
    default_short_name VARCHAR(10)      NULL,
    default_color      CHAR(7)          NULL,          -- NULL = 色なし（Vo などは app.css の色）
    default_sort_order TINYINT UNSIGNED NULL,
    PRIMARY KEY (instrument_id),
    UNIQUE KEY uq_instrument_short (short_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO instrument (instrument_id, name, short_name, sort_order) VALUES
(1, 'ボーカル',       'Vo',   1),
(2, 'ギター',         'Gt',   2),
(3, 'ベース',         'Ba',   3),
(4, 'ドラム',         'Dr',   4),
(5, 'キーボード',     'Key',  5),
(6, 'コーラス',       'Cho',  6),
(7, 'パーカッション', 'Perc', 7),
(8, 'ヴァイオリン',   'Vn',   8),
(9, 'サックス',       'Sax',  9),
(11, '同期音源',      'Prog', 10),
(12, 'ハーモニカ',    'Harm', 11),
(13, 'アコーディオン', 'Acc',  12),
(10, 'その他',        'etc',  99);
UPDATE instrument SET color = '#d90f0f' WHERE short_name = 'Perc';
UPDATE instrument SET color = '#e8590c' WHERE short_name = 'Vn';
UPDATE instrument SET color = '#9c7a2e' WHERE short_name = 'Sax';
UPDATE instrument SET color = '#1d6f96' WHERE short_name = 'Prog';
UPDATE instrument SET color = '#4a6b85' WHERE short_name = 'Harm';
UPDATE instrument SET default_name = name, default_short_name = short_name, default_color = color, default_sort_order = sort_order;

-- ---------------------------------------------------------------------
--  band_member — 誰がどのバンドで何を担当したか（中間テーブル）
--    band と member の many-to-many を解決し、さらに楽器も持つ。
--    複合主キー (band_id, member_id, instrument_id):
--      ・同じ人・同じ楽器の重複を DB が拒否する
--      ・同じ人が Vo と Ba を兼任 → 2行（instrument_id が違うので OK）
-- ---------------------------------------------------------------------
CREATE TABLE band_member (
    band_id       INT UNSIGNED     NOT NULL,
    member_id     INT UNSIGNED     NOT NULL,
    instrument_id TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (band_id, member_id, instrument_id),
    KEY idx_bm_member (member_id),                     -- 「この人の出演履歴」を速く引くため
    KEY idx_bm_instrument (instrument_id),
    CONSTRAINT fk_bm_band       FOREIGN KEY (band_id)       REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,           -- バンドを消すと出演記録も消える
    CONSTRAINT fk_bm_member     FOREIGN KEY (member_id)     REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,          -- 出演記録がある人は消せない
    CONSTRAINT fk_bm_instrument FOREIGN KEY (instrument_id) REFERENCES instrument (instrument_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  band_check_member — 🚩 確認依頼で「誰について確認してほしいか」（バンド × メンバー。migrations/026）
-- ---------------------------------------------------------------------
CREATE TABLE band_check_member (
    band_id   INT UNSIGNED NOT NULL,
    member_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (band_id, member_id),
    KEY idx_bcm_member (member_id),
    CONSTRAINT fk_bcm_band   FOREIGN KEY (band_id)   REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bcm_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  check_dismiss — 🚩 確認依頼のお知らせを ✕ で消した記録（ユーザー × バンド。migrations/027）
--    旗を外すと、そのバンドの行は消す（立て直したらまた届くように）
-- ---------------------------------------------------------------------
CREATE TABLE check_dismiss (
    user_id INT UNSIGNED NOT NULL,
    band_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, band_id),
    KEY idx_cd_band (band_id),
    CONSTRAINT fk_cd_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cd_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  track — Spotify / iTunes の曲1つ（曲の編集画面で🔍検索して紐付けたもの）
--    登録した瞬間の内容を保存する（スナップショット）。表示のたびに外部 API へ聞きに行かない。
--    主キー (source, track_id): 「どのサービスの何番の曲か」。同じ曲を何バンドが紐付けても1行
--    source / track_id は ascii_bin（Spotify の ID は大文字小文字を区別するため。004 と同じ理由）
-- ---------------------------------------------------------------------
CREATE TABLE track (
    source       VARCHAR(10)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 'itunes' / 'spotify'
    track_id     VARCHAR(40)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- そのサービスでの曲ID
    title        VARCHAR(255)      NOT NULL,                                  -- 曲名（サービスでの表記）
    artist_name  VARCHAR(255)      NOT NULL,
    album_title  VARCHAR(255)      NOT NULL,
    artwork_url  VARCHAR(500)      NOT NULL,                                  -- ジャケット（小さめ）
    release_year SMALLINT UNSIGNED NULL,
    PRIMARY KEY (source, track_id),
    CONSTRAINT ck_track_source CHECK (source IN ('itunes', 'spotify'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song — バンドが演奏した曲（セットリスト）
--    UNIQUE (band_id, track_no): 同じバンドの「2曲目」が2つできない
--    UNIQUE (song_id, band_id) : song_id だけで一意なので意味は同じだが、
--      下の song_performer から「(曲, バンド) の組」で外部キーを張るために必要
--    artist_id: オムニバスのバンド（band.is_omnibus = 1）のときだけ入れる。
--      NULL = バンドのアーティスト（band.artist_id）と同じ。同じ値を全曲にコピーしないため
--    (track_source, track_id): 紐付けた Spotify / iTunes の曲。両方 NULL = 紐付けなし
-- ---------------------------------------------------------------------
CREATE TABLE song (
    song_id      INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    band_id      INT UNSIGNED     NOT NULL,
    track_no     TINYINT UNSIGNED NOT NULL,            -- 何曲目か
    title        VARCHAR(100)     NOT NULL,
    is_se        TINYINT(1)       NOT NULL DEFAULT 0,  -- 1 = SE（曲数・演奏者・統計に数えない。migrations/057）
    artist_id    INT UNSIGNED     NULL,                -- その曲のアーティスト（NULL = バンドと同じ）
    track_source VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL,
    track_id     VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
    video_start  SMALLINT UNSIGNED NULL,                -- バンドの YouTube で始まる秒（YouTube から曲を検出。migrations/145）
    video_no     TINYINT UNSIGNED NOT NULL DEFAULT 0,  -- video_start が何本目の動画の秒か（0 = band.youtube_url。migrations/150）
    PRIMARY KEY (song_id),
    UNIQUE KEY uq_song_track (band_id, track_no),
    UNIQUE KEY uq_song_band (song_id, band_id),
    KEY idx_song_artist (artist_id),
    KEY idx_song_ext_track (track_source, track_id),
    CONSTRAINT fk_song_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_song_artist FOREIGN KEY (artist_id) REFERENCES artist (artist_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_song_ext_track FOREIGN KEY (track_source, track_id) REFERENCES track (source, track_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_song_ext_track CHECK ((track_source IS NULL) = (track_id IS NULL)), -- 片方だけ入っている行を作らない
    CONSTRAINT ck_song_track CHECK (track_no >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song_performer — その曲で、誰が、何の楽器を演奏したか
--
--    外部キーを「(band_id, member_id, instrument_id) → band_member」に張っているのがポイント。
--    → 「そのバンドのメンバーとして登録されていない人・楽器」は曲の演奏者にできない、を DB が保証する。
--      （曲だけ別の楽器を弾いた場合は、先に band_member にその楽器を足す。songs_edit.php が自動でやる。
--        逆に、曲に出ている人がどの曲でも弾いていない楽器は band_member から消す = 担当楽器はセトリの実績どおりになる）
--    → バンドからメンバーを外すと（band_member の行を消すと）、その人の曲ごとの記録も CASCADE で消える。
--
--    (song_id, band_id) も外部キーにしているので、
--    「Aバンドの曲に、Bバンドのメンバーを登録する」ような食い違いも起きない。
-- ---------------------------------------------------------------------
CREATE TABLE song_performer (
    song_id       INT UNSIGNED     NOT NULL,
    band_id       INT UNSIGNED     NOT NULL,
    member_id     INT UNSIGNED     NOT NULL,
    instrument_id TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (song_id, member_id, instrument_id),
    KEY idx_sp_member (member_id),
    KEY idx_sp_role (band_id, member_id, instrument_id),
    CONSTRAINT fk_sp_song FOREIGN KEY (song_id, band_id) REFERENCES song (song_id, band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sp_role FOREIGN KEY (band_id, member_id, instrument_id)
        REFERENCES band_member (band_id, member_id, instrument_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;


-- ---------------------------------------------------------------------
--  member_favorite_album — メンバーが登録した「好きなアルバム」
--
--    ・1人で最大30枚（上限はアプリ側 member_album_save.php で数えて止める）
--    ・アルバムの情報は Spotify（無ければ iTunes）から取ってきて「登録した瞬間の内容」を保存する
--      （スナップショット保存。ページを開くたびに外部サービスに聞きに行かない
--        → 表示が速い & 外部サービスが止まってもページは壊れない）
--
--    主キー (member_id, sort_order)
--      → 「同じ人の3枚目」が2つできない。並び順そのものが行の住所になる。
--      ※ 列名を rank にしなかったのは、RANK が MySQL 8 で予約語（関数名）だから。
--        予約語を列名にすると毎回 `rank` とバッククォートで囲む必要があり、事故の元。
--        instrument テーブルの sort_order と名前を揃えた。
--
--    UNIQUE (member_id, source, album_id)
--      → 同じ人が同じアルバムを2回登録できない、を DB が保証する。
--      source = どのサービスから取ったか（'itunes' / 'spotify'）。ID の形がサービスごとに違うので2列で決める。
--      album_id は ascii_bin: Spotify の ID は大文字小文字を区別するので、区別して比べる照合順序にする
--
--    外部キー member_id → member
--      ON DELETE CASCADE: メンバーが消えたら（統合など）アルバムも一緒に消える（孤児データを残さない）
--      ON UPDATE CASCADE: member_id が変わったらこっちも追従する
-- ---------------------------------------------------------------------
CREATE TABLE member_favorite_album (
    member_id            INT UNSIGNED      NOT NULL,
    sort_order           SMALLINT UNSIGNED NOT NULL,          -- 表示順 1, 2, 3...（小さいほど前）
    source               VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 'itunes' か 'spotify'
    album_id             VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- そのサービスでのアルバムID
    title                VARCHAR(255)      NOT NULL,          -- アルバム名
    artist_name          VARCHAR(255)      NOT NULL,          -- アーティスト名
    artwork_url          VARCHAR(500)      NOT NULL,          -- ジャケット画像のURL（600x600）
    release_year         SMALLINT UNSIGNED NULL,              -- 発売年。分からなければ NULL
    created_at           DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (member_id, sort_order),
    UNIQUE KEY uq_fav_album (member_id, source, album_id),
    CONSTRAINT fk_fav_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_fav_order CHECK (sort_order >= 1),
    CONSTRAINT ck_fav_source CHECK (source IN ('itunes', 'spotify'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  album_link_cache — 「このアルバムは、このアプリだとこの URL」の覚え書き（キャッシュ）
--
--    例: Spotify から登録したアルバムを Apple Music の人が押したとき、
--        iTunes で検索して見つけた Apple Music の URL をここに保存しておく。
--        → 2回目からは検索しないで済む（速い & 外部 API を叩きすぎない）
--
--    主キー (source, album_id, app): 「どのサービスの何番のアルバムを、どのアプリで開くか」で1行
--    url が NULL = 探したけど見つからなかった（そのときは検索ページを開く。毎回探し直さないために記録する）
--
--    ※ 外部キーは張っていない。source + album_id は Spotify / iTunes 側の ID で、
--      このDBに「アルバム」の親テーブルは無いため（member_favorite_album は「誰が登録したか」の表で、
--      同じアルバムが何人分も入るので参照先にできない）。消えても困らない「覚え書き」なのでこれで良い。
--    ※ source / album_id は 004 と同じく ascii_bin（Spotify の ID は大文字小文字を区別するため）
-- ---------------------------------------------------------------------
CREATE TABLE album_link_cache (
    source     VARCHAR(10)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 'itunes' / 'spotify'
    album_id   VARCHAR(40)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- そのサービスでのアルバムID
    app        VARCHAR(20)  CHARACTER SET ascii NOT NULL,                   -- 開くアプリ（member.music_app と同じ値）
    url        VARCHAR(500) NULL,                                           -- 見つかった URL。NULL = 見つからなかった
    checked_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,             -- 調べた日時
    PRIMARY KEY (source, album_id, app),
    CONSTRAINT ck_alc_source CHECK (source IN ('itunes', 'spotify')),
    CONSTRAINT ck_alc_app CHECK (app IN ('spotify', 'apple_music', 'youtube_music', 'line_music'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  track_link_cache — 「この曲は、このアプリだとこの URL」の覚え書き（album_link_cache の曲版）
--    Spotify で紐付けた曲を Apple Music の人が押したとき、iTunes で探した結果を覚えておく（song_go.php）。
--    url が NULL = 探したけど見つからなかった。
--    こちらは親の track テーブルがあるので外部キーを張る（曲が消えたら覚え書きも消える）
-- ---------------------------------------------------------------------
CREATE TABLE track_link_cache (
    source     VARCHAR(10)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    track_id   VARCHAR(40)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    app        VARCHAR(20)  CHARACTER SET ascii NOT NULL,                   -- 開くアプリ（member.music_app と同じ値）
    url        VARCHAR(500) NULL,                                           -- 見つかった URL。NULL = 見つからなかった
    checked_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (source, track_id, app),
    CONSTRAINT fk_tlc_track FOREIGN KEY (source, track_id) REFERENCES track (source, track_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_tlc_app CHECK (app IN ('spotify', 'apple_music', 'youtube_music', 'line_music'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  track_preview — セットリストの曲の「30秒試聴」の音源 URL（band.php の ▶ ボタン。api_track_preview.php）
--    試聴は iTunes のものだけ（Spotify の API は試聴の URL を返さなくなった）。
--    Spotify で紐付けた曲は iTunes で同じ曲を探して、その試聴を使う。
--    preview_url が NULL = 探したけど無かった
-- ---------------------------------------------------------------------
CREATE TABLE track_preview (
    source      VARCHAR(10)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    track_id    VARCHAR(40)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    preview_url VARCHAR(500) NULL,                                           -- 試聴の音源（https://*.apple.com の m4a）
    checked_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (source, track_id),
    CONSTRAINT fk_tp_track FOREIGN KEY (source, track_id) REFERENCES track (source, track_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  login_attempt — ログイン・招待コードの失敗の記録（総当たり攻撃を止める。lib/bootstrap.php の too_many_failures）
--    login_id に外部キーは付けない: 「存在しないログインID」での失敗も数えたいので、user_account に無い値も入る
--    パスワードは入れない
-- ---------------------------------------------------------------------
CREATE TABLE login_attempt (
    attempt_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ip           VARCHAR(45)     NOT NULL,
    login_id     VARCHAR(25)     NOT NULL,             -- 招待コードの失敗は '#invite'
    attempted_at DATETIME        NOT NULL,
    PRIMARY KEY (attempt_id),
    KEY idx_attempt_ip (ip, attempted_at),
    KEY idx_attempt_login (login_id, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  sheet_log — セッティングシートの PDF 作成ログ（管理者が sheet_log.php で見る。migrations/093）
-- ---------------------------------------------------------------------
CREATE TABLE sheet_log (
    log_id       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id      INT UNSIGNED    NULL,
    band_id      INT UNSIGNED    NULL,                 -- DB のバンドから作ったときだけ。白紙は NULL
    band_name    VARCHAR(100)    NOT NULL DEFAULT '',
    held_on      VARCHAR(30)     NOT NULL DEFAULT '',  -- シートに書いた出演日（書いたままの文字）
    template_key VARCHAR(100)    NOT NULL DEFAULT '',
    created_at   DATETIME        NOT NULL,
    PRIMARY KEY (log_id),
    KEY idx_sheet_log_created (created_at),
    CONSTRAINT fk_sheet_log_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_sheet_log_band FOREIGN KEY (band_id) REFERENCES band (band_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  app_setting — サイトの設定（いまは招待コードだけ。users.php で管理者が変える）
--    行が無い設定は config.php の値を使う（lib/bootstrap.php の invite_code()）
-- ---------------------------------------------------------------------
CREATE TABLE app_setting (
    setting_key   VARCHAR(50)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 'invite_code' など
    setting_value VARCHAR(255) NOT NULL,
    updated_by    INT UNSIGNED NULL,                                         -- 最後に変えた管理者
    updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (setting_key),
    CONSTRAINT fk_setting_user FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL                                   -- 変えた人のアカウントが消えても設定は残す
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  artist_name_skip — 「名前を選ぶ」画面（artist_names_pick.php）で、対象外にしたアーティスト名（migrations/169）
--    カタカナのままにしたい名前を、一覧から外して「対象外」にしまう。名前そのもので持つ
-- ---------------------------------------------------------------------
CREATE TABLE artist_name_skip (
    name       VARCHAR(255) NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- ---------------------------------------------------------------------
--  band_like — バンドのお気に入り（❤）。画面には数だけ出す（誰が押したかは出さない = 匿名。migrations/022）
--    複合主キー (band_id, user_id): 同じ人が同じバンドに2回付けられない

-- ---------------------------------------------------------------------
--  band_drive_file — バンドに紐付けた Google ドライブのファイル（音源・動画・写真・PDF など。説明は migrations/102）
-- ---------------------------------------------------------------------
CREATE TABLE band_drive_file (
    band_id    INT UNSIGNED      NOT NULL,
    file_id    VARCHAR(100)      CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name       VARCHAR(255)      NOT NULL,
    title      VARCHAR(100)      NULL,                -- バンド編集で付けるタイトル。NULL ならファイル名（migrations/103）
    mime_type  VARCHAR(100)      CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT '',
    size       BIGINT UNSIGNED   NULL,                -- バイト数。NULL = 不明（migrations/130）
    is_mix     TINYINT(1)        NOT NULL DEFAULT 0,  -- 1 = ミックス音源（バンドに MIX の印が付く。migrations/129）
    video_id   CHAR(11)          CHARACTER SET ascii COLLATE ascii_bin NULL, -- YouTube の区分: どの動画の音声か。NULL = 違う（migrations/153）
    yt_folder  VARCHAR(100)      CHARACTER SET ascii COLLATE ascii_bin NULL, -- 足した yt_drive_folder。NULL = 手で足した（migrations/158）
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (band_id, file_id),
    KEY idx_bdf_yt_folder (yt_folder),
    CONSTRAINT fk_bdf_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- フォームから YouTube に上げた動画。サイトで直すと pending = 1、次の回に YouTube に反映（migrations/164。api_yt_upload.php・api_yt_video.php）
CREATE TABLE yt_upload_video (
    video_id    CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    band_id     INT UNSIGNED NOT NULL,
    title       VARCHAR(100) NOT NULL,
    description TEXT         NOT NULL,
    thumb_file  VARCHAR(40)  NULL, -- 反映待ちのサムネイル（storage/live_images/）。反映したら消して NULL
    pending     BOOLEAN      NOT NULL DEFAULT FALSE,
    edited_at   DATETIME     NULL, -- サイトで最後に直した日時。NULL = 直していない
    PRIMARY KEY (video_id),
    KEY idx_yuv_band (band_id),
    KEY idx_yuv_pending (pending),
    CONSTRAINT fk_yuv_band FOREIGN KEY (band_id) REFERENCES band (band_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 「MP3 を紐付け」で紐付けたドライブのフォルダ（migrations/158。api_yt_drive.php）
CREATE TABLE yt_drive_folder (
    folder_id  VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name       VARCHAR(255) NULL, -- ドライブのフォルダ名（migrations/161）
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (folder_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
CREATE TABLE band_like (
    band_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (band_id, user_id),
    KEY idx_like_user (user_id),
    CONSTRAINT fk_like_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_like_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  inquiry — 問い合わせ・要望（contact.php。migrations/025）
--    メールが届かなかったときも消えないように DB にも残す。mailed = 1人以上に送れたか
-- ---------------------------------------------------------------------
CREATE TABLE inquiry (
    inquiry_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED NULL,          -- NULL = 匿名（誰が送ったかを残さない）
    sender_name VARCHAR(50)  NULL,         -- ログインできない人が書いた氏名（contact_guest.php。migrations/067）
    contact    VARCHAR(100) NULL,          -- その人への返信先（メールアドレスなど）
    category   VARCHAR(20)  NOT NULL,
    body       TEXT         NOT NULL,
    mailed     TINYINT(1)   NOT NULL DEFAULT 0,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (inquiry_id),
    KEY idx_inquiry_user (user_id, created_at),
    CONSTRAINT fk_inquiry_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  change_op / change_unit — 変更履歴と「元に戻す」（history.php・lib/history.php。migrations/028）
--    change_op   … 1回の操作（保存ボタン1回 = 1行）。誰が・いつ・何をしたか
--    change_unit … その操作で変わったもの（ライブ / 日程 / バンド）1つ分の「変更前の状態」。NULL = 変更前は無かった
-- ---------------------------------------------------------------------
CREATE TABLE change_op (
    op_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     INT UNSIGNED NULL,          -- 誰が（アカウントを消したら NULL = 削除済みのユーザー）
    action      VARCHAR(30)  NOT NULL,      -- band_edit / timetable / import ...（lib/history.php の CHANGE_ACTIONS）
    summary     VARCHAR(255) NOT NULL,
    live_id     INT UNSIGNED NULL,          -- 絞り込み用。ライブが消えても履歴は残すので外部キーにしない
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    restored_at DATETIME     NULL,          -- 「元に戻す」をした日時
    restored_by INT UNSIGNED NULL,
    PRIMARY KEY (op_id),
    KEY idx_op_created (created_at),
    KEY idx_op_live (live_id),
    CONSTRAINT fk_op_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_op_restored_by FOREIGN KEY (restored_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE change_unit (
    op_id     INT UNSIGNED                 NOT NULL,
    unit_type VARCHAR(20)                  NOT NULL,  -- live / day / band と、係・会場などのマスター（lib/history_master.php の CHANGE_MASTERS のキー。migrations/168）
    unit_id   INT UNSIGNED                 NOT NULL,
    label     VARCHAR(150)                 NOT NULL,  -- 表示用（2024年度 2月ライブ 1日目「King Gnu」）
    snapshot  MEDIUMBLOB                   NULL,      -- 変更前の行の JSON（圧縮）。NULL = 変更前は無かった
    PRIMARY KEY (op_id, unit_type, unit_id),
    KEY idx_unit_target (unit_type, unit_id),
    CONSTRAINT fk_unit_op FOREIGN KEY (op_id) REFERENCES change_op (op_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  sheet_template — 画面から追加したセッティングシートの型紙（migrations/031）
-- ---------------------------------------------------------------------
CREATE TABLE sheet_template (
    template_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    label       VARCHAR(100) NOT NULL,             -- プルダウンに出す名前
    pdf_path    VARCHAR(255) NOT NULL,             -- assets/sheets/uploads/xxx.pdf
    config      JSON         NOT NULL,
    created_by  INT UNSIGNED NULL,                 -- アカウントを消しても型紙は残す（NULL になる）
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (template_id),
    CONSTRAINT fk_sheet_template_user FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  sheet_template_venue — 型紙 ↔ 会場（この会場のバンドは、この型紙を最初から選ぶ）（migrations/033）
-- ---------------------------------------------------------------------
CREATE TABLE sheet_template_venue (
    template_id INT UNSIGNED NOT NULL,
    venue_id    INT UNSIGNED NOT NULL,
    PRIMARY KEY (template_id, venue_id),
    KEY idx_stv_venue (venue_id),
    CONSTRAINT fk_stv_template FOREIGN KEY (template_id) REFERENCES sheet_template (template_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_stv_venue FOREIGN KEY (venue_id) REFERENCES venue (venue_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  notice / notice_read — 管理者のお知らせと既読（notices.php。migrations/042）
-- ---------------------------------------------------------------------
CREATE TABLE notice_category (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name        VARCHAR(20)  NOT NULL,
    color       VARCHAR(10)  NOT NULL DEFAULT 'gray',  -- 表示色（NOTICE_COLORS。migrations/044）
    PRIMARY KEY (category_id),
    UNIQUE KEY uq_notice_category_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO notice_category (name) VALUES ('お知らせ'), ('イベント'), ('システム');
INSERT INTO notice_category (name, color) VALUES ('コメント', 'pink'); -- バンドへのコメントの通知（migrations/052）
INSERT INTO notice_category (name, color) VALUES ('掲示板', 'purple'); -- 掲示板の書き込みの通知（migrations/055）

CREATE TABLE notice (
    notice_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED NULL,          -- 書いた管理者。アカウントが消えても残す
    target_user_id INT UNSIGNED NULL,      -- 宛先。NULL = 全員。入っていればその人にだけ見える（migrations/052）
    category_id  INT UNSIGNED NOT NULL,
    is_important TINYINT(1)   NOT NULL DEFAULT 0,  -- 重要: 一覧で上に固定・ホームにバナー（migrations/043）
    title      VARCHAR(100) NOT NULL,
    body       TEXT         NOT NULL,
    link_url   VARCHAR(255) NULL,          -- お知らせから飛ぶ先（サイト内の相対 URL。migrations/052）
    publish_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- 公開日時。未来なら予約（migrations/045）
    pushed_at  DATETIME     NULL,          -- プッシュ通知を処理した日時。NULL = まだ（migrations/053）
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notice_id),
    KEY idx_notice_publish (publish_at),
    KEY idx_notice_pushed (pushed_at, publish_at),
    KEY idx_notice_important (is_important, notice_id),
    KEY idx_notice_target (target_user_id),
    CONSTRAINT fk_notice_target FOREIGN KEY (target_user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_notice_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_notice_category FOREIGN KEY (category_id) REFERENCES notice_category (category_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE notice_read (
    user_id   INT UNSIGNED NOT NULL,
    notice_id INT UNSIGNED NOT NULL,
    read_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, notice_id),
    KEY idx_nr_notice (notice_id),
    CONSTRAINT fk_nr_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_nr_notice FOREIGN KEY (notice_id) REFERENCES notice (notice_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- push_subscription — プッシュ通知を受け取る端末（lib/push.php。migrations/053）
CREATE TABLE push_subscription (
    subscription_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id         INT UNSIGNED NOT NULL,
    endpoint        VARCHAR(500) NOT NULL,
    endpoint_hash   CHAR(64)     NOT NULL,
    p256dh          VARCHAR(255) NOT NULL,
    auth            VARCHAR(64)  NOT NULL,
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (subscription_id),
    UNIQUE KEY uq_ps_endpoint (endpoint_hash),
    KEY idx_ps_user (user_id),
    CONSTRAINT fk_ps_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  board_* — 掲示板（board.php / board_thread.php。migrations/046）
-- ---------------------------------------------------------------------
CREATE TABLE board_category (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name        VARCHAR(20)  NOT NULL,
    color       VARCHAR(10)  NOT NULL DEFAULT 'gray',  -- 表示色（notices.php の NOTICE_COLORS と同じキー）
    PRIMARY KEY (category_id),
    UNIQUE KEY uq_board_category_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO board_category (name, color) VALUES ('雑談', 'gray'), ('募集', 'blue'), ('機材', 'green'), ('質問', 'yellow');

CREATE TABLE board_thread (
    thread_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    kind           VARCHAR(10)  NOT NULL DEFAULT 'free',
    entry_year     SMALLINT UNSIGNED NULL,               -- cohort のときだけ。どの入部年度のスレか
    fixed_key      VARCHAR(20)  NULL,                    -- 'active' / 'cohort:2025'。free は NULL（NULL は UNIQUE でも重複できる）
    category_id    INT UNSIGNED NULL,                    -- free のときだけ
    only_active    TINYINT(1)   NOT NULL DEFAULT 0,      -- free のとき 1 = 現役だけ
    cohort_year    SMALLINT UNSIGNED NULL,               -- free のとき値あり = その入部年度（立てた人の同期）だけ
    user_id       INT UNSIGNED NULL,                    -- 立てた人。active / cohort は NULL
    title          VARCHAR(100) NOT NULL,
    last_post_id   INT UNSIGNED NOT NULL DEFAULT 0,      -- 最後の書き込み（未読の判定用。書き込むたびに更新）
    last_posted_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at     DATETIME     NULL,
    deleted_by     INT UNSIGNED NULL,
    created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (thread_id),
    UNIQUE KEY uq_board_fixed (fixed_key),
    KEY idx_board_last (last_posted_at),
    CONSTRAINT ck_board_kind CHECK (kind IN ('free', 'active', 'cohort')),
    CONSTRAINT fk_bt_category FOREIGN KEY (category_id) REFERENCES board_category (category_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_bt_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_bt_deleted_by FOREIGN KEY (deleted_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 自由スレに参加できる入部年度（行なし = 制限なし。migrations/056）
CREATE TABLE board_thread_year (
    thread_id  INT UNSIGNED      NOT NULL,
    entry_year SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (thread_id, entry_year),
    CONSTRAINT fk_bty_thread FOREIGN KEY (thread_id) REFERENCES board_thread (thread_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE board_post (
    post_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    thread_id  INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NULL,
    body       TEXT         NOT NULL,
    anonymous  TINYINT(1)   NOT NULL DEFAULT 0,          -- 1 = 匿名（migrations/061）
    display_name VARCHAR(30) NULL,                       -- 送信元の名義（NULL = 本名。migrations/062）
    disclosure TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- 本名の開示。0 なし / 1 請求中 / 2 許可 / 3 却下（migrations/140）
    deleted_at DATETIME     NULL,
    deleted_by INT UNSIGNED NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id),
    KEY idx_bp_thread (thread_id, post_id),
    CONSTRAINT fk_bp_thread FOREIGN KEY (thread_id) REFERENCES board_thread (thread_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bp_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_bp_deleted_by FOREIGN KEY (deleted_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE board_read (
    user_id      INT UNSIGNED NOT NULL,
    thread_id    INT UNSIGNED NOT NULL,
    last_post_id INT UNSIGNED NOT NULL DEFAULT 0,        -- ここまで読んだ
    PRIMARY KEY (user_id, thread_id),
    KEY idx_br_thread (thread_id),
    CONSTRAINT fk_br_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_br_thread FOREIGN KEY (thread_id) REFERENCES board_thread (thread_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- スレ単位のミュート（migrations/050）。行があるスレはバッジに数えない
CREATE TABLE board_thread_mute (
    user_id   INT UNSIGNED NOT NULL,
    thread_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, thread_id),
    KEY idx_btm_thread (thread_id),
    CONSTRAINT fk_btm_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_btm_thread FOREIGN KEY (thread_id) REFERENCES board_thread (thread_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 通知設定（migrations/049）。board_notify の行が無い人は初期設定（すべて通知）
CREATE TABLE board_notify (
    user_id       INT UNSIGNED NOT NULL,
    cohort_active TINYINT(1)   NOT NULL DEFAULT 1,
    participating TINYINT(1)   NOT NULL DEFAULT 1,       -- 48時間以内に自分が書き込んだスレの新着を通知するか（migrations/050）
    PRIMARY KEY (user_id),
    CONSTRAINT fk_bn_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE board_notify_category (
    user_id     INT UNSIGNED NOT NULL,
    category_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id, category_id),
    KEY idx_bnc_category (category_id),
    CONSTRAINT fk_bnc_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bnc_category FOREIGN KEY (category_id) REFERENCES board_category (category_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 書き込みのお気に入り（❤）。書き込み × ユーザーの中間テーブル（migrations/048）
CREATE TABLE board_post_like (
    post_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, user_id),
    KEY idx_bpl_user (user_id),
    CONSTRAINT fk_bpl_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bpl_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 書き込みの通報。書き込み × 通報した人の中間テーブル（migrations/140）
CREATE TABLE board_report (
    post_id    INT UNSIGNED     NOT NULL,
    user_id    INT UNSIGNED     NOT NULL,
    reason     TINYINT UNSIGNED NOT NULL,
    created_at DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (post_id, user_id),
    KEY idx_brp_user (user_id),
    CONSTRAINT fk_brp_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_brp_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 書き込みの投票。選択肢と、1人1票の投票（migrations/136）
CREATE TABLE board_poll_option (
    option_id INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    post_id   INT UNSIGNED     NOT NULL,
    sort      TINYINT UNSIGNED NOT NULL,
    label     VARCHAR(25)      NOT NULL,
    PRIMARY KEY (option_id),
    KEY idx_bpo_post (post_id, sort),
    CONSTRAINT fk_bpo_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE board_poll_vote (
    post_id   INT UNSIGNED NOT NULL,
    user_id   INT UNSIGNED NOT NULL,
    option_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, user_id),
    KEY idx_bpv_option (option_id),
    KEY idx_bpv_user (user_id),
    CONSTRAINT fk_bpv_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bpv_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bpv_option FOREIGN KEY (option_id) REFERENCES board_poll_option (option_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 書き込みの返信先（1つの書き込みが複数に返信できる中間テーブル。migrations/047）
CREATE TABLE board_post_reply (
    post_id          INT UNSIGNED NOT NULL,
    reply_to_post_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (post_id, reply_to_post_id),
    KEY idx_bpr_to (reply_to_post_id),
    CONSTRAINT fk_bpr_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bpr_to FOREIGN KEY (reply_to_post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ライブ・バンドのコメント（migrations/051）
CREATE TABLE comment (
    comment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    live_id    INT UNSIGNED NULL,
    band_id    INT UNSIGNED NULL,
    user_id    INT UNSIGNED NULL,
    body       TEXT         NOT NULL,
    anonymous  TINYINT(1)   NOT NULL DEFAULT 0,          -- 1 = 匿名（migrations/061）
    display_name VARCHAR(30) NULL,                       -- 送信元の名義（NULL = 本名。migrations/062）
    deleted_at DATETIME     NULL,
    deleted_by INT UNSIGNED NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (comment_id),
    KEY idx_comment_live (live_id, comment_id),
    KEY idx_comment_band (band_id, comment_id),
    CONSTRAINT fk_comment_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_comment_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_comment_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_comment_deleted_by FOREIGN KEY (deleted_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE comment_reply (
    comment_id       INT UNSIGNED NOT NULL,
    reply_to_comment_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (comment_id, reply_to_comment_id),
    KEY idx_cr_to (reply_to_comment_id),
    CONSTRAINT fk_cr_comment FOREIGN KEY (comment_id) REFERENCES comment (comment_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cr_to FOREIGN KEY (reply_to_comment_id) REFERENCES comment (comment_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE comment_like (
    comment_id INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    PRIMARY KEY (comment_id, user_id),
    KEY idx_cl_user (user_id),
    CONSTRAINT fk_cl_comment FOREIGN KEY (comment_id) REFERENCES comment (comment_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cl_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ライブの添付画像（migrations/058）。ファイル本体は storage/live_images/
CREATE TABLE live_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    live_id    INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    taken_at   DATETIME     NULL,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_live_image_live (live_id, sort_order),
    CONSTRAINT fk_live_image_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 掲示板・お知らせ・バンドの添付画像（migrations/059）。ファイル本体は storage/live_images/
CREATE TABLE board_post_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    post_id    INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_bpi_post (post_id, sort_order),
    CONSTRAINT fk_bpi_post FOREIGN KEY (post_id) REFERENCES board_post (post_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE notice_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    notice_id  INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_ni_notice (notice_id, sort_order),
    CONSTRAINT fk_ni_notice FOREIGN KEY (notice_id) REFERENCES notice (notice_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE band_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    band_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_bi_band (band_id, sort_order),
    CONSTRAINT fk_bi_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_bi_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE band_audio (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    band_id    INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    title      VARCHAR(100) NOT NULL DEFAULT '',
    video_id   CHAR(11)     CHARACTER SET ascii COLLATE ascii_bin NULL, -- YouTube の区分: どの動画の音声か。NULL = MIX（migrations/153）
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (image_id),
    KEY idx_ba_band (band_id, sort_order),
    CONSTRAINT fk_ba_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- バンドの2本目以降の YouTube（1本目は band.youtube_url。説明は migrations/150）
CREATE TABLE band_video (
    band_id    INT UNSIGNED     NOT NULL,
    sort_order TINYINT UNSIGNED NOT NULL,  -- 1 = 2本目
    url        VARCHAR(500)     NOT NULL,
    PRIMARY KEY (band_id, sort_order),
    CONSTRAINT fk_bv_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 曲名のふりがな（説明は migrations/151）
CREATE TABLE song_kana (
    title VARCHAR(100) NOT NULL,
    kana  VARCHAR(100) NOT NULL,
    PRIMARY KEY (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- YouTube の動画のタイトル（複数の動画のポップアップに出す。migrations/150）
CREATE TABLE live_video (
    live_id    INT UNSIGNED     NOT NULL,
    sort_order TINYINT UNSIGNED NOT NULL,  -- 1 = 2つ目
    url        VARCHAR(500)     NOT NULL,
    PRIMARY KEY (live_id, sort_order),
    CONSTRAINT fk_lv_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- video_id には再生リストの ID も入る（migrations/176）
CREATE TABLE youtube_title (
    video_id VARCHAR(64)  NOT NULL,
    title    VARCHAR(200) NOT NULL,
    PRIMARY KEY (video_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 音源の再生位置に付けるチャプター（MC・曲。説明は migrations/130）
CREATE TABLE band_audio_chapter (
    chapter_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    band_id    INT UNSIGNED NOT NULL,
    audio_key  VARCHAR(110) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 'a:<band_audio.image_id>' か 'd:<ドライブのファイル ID>'
    kind       ENUM('mc','song','end','se') NOT NULL, -- end = 曲の終わり（migrations/152）、se = SE（migrations/154）
    song_no    SMALLINT UNSIGNED NULL, -- 曲のチャプターが当たるセトリの何曲目か（SE 以外）。NULL = 前の曲 + 1（migrations/157）
    at_ms      INT UNSIGNED NOT NULL,
    PRIMARY KEY (chapter_id),
    KEY idx_bac (band_id, audio_key, at_ms),
    CONSTRAINT fk_bac_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 自動で付けたチャプターのうち、まだ人が確認していない音源（migrations/160）。行があればシャッフル再生に流さない
CREATE TABLE band_audio_unconfirmed (
    band_id   INT UNSIGNED NOT NULL,
    audio_key VARCHAR(110) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (band_id, audio_key),
    CONSTRAINT fk_bau_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE timetable_draft (
    draft_id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    title             VARCHAR(100) NOT NULL,
    state             MEDIUMTEXT   NOT NULL,           -- JSON（日数・バンド・日程希望・並び・持ち時間など。同時編集で書き換わる）
    source            MEDIUMTEXT   NOT NULL,           -- JSON（読み取った名簿そのまま。公開時に取り込みへ渡す。編集しない）
    version           INT UNSIGNED NOT NULL DEFAULT 0, -- 変更のたびに +1（同時編集の同期用）
    created_by        INT UNSIGNED NULL,
    updated_by        INT UNSIGNED NULL,
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_live_id INT UNSIGNED NULL,
    live_id           INT UNSIGNED NULL,               -- 予定ライブから作った下書きの元のライブ（migrations/100）。NULL = 名簿ファイルから作った
    PRIMARY KEY (draft_id),
    CONSTRAINT fk_ttd_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_ttd_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_ttd_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 誰が開いているか（下書き × ユーザーの多対多なので中間テーブル）
CREATE TABLE timetable_draft_presence (
    draft_id  INT UNSIGNED NOT NULL,
    user_id   INT UNSIGNED NOT NULL,
    focus     VARCHAR(30)  NULL,                       -- 操作中の行の id
    last_seen DATETIME     NOT NULL,
    PRIMARY KEY (draft_id, user_id),
    CONSTRAINT fk_ttp_draft FOREIGN KEY (draft_id) REFERENCES timetable_draft (draft_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_ttp_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song_tab — 流れる TAB 譜（曲 × パート。song_key の形など、migrations/068 に説明）
-- ---------------------------------------------------------------------
CREATE TABLE song_tab (
    tab_id        INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    song_key      VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    track_source  VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL,
    track_id      VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
    title         VARCHAR(100)     NOT NULL,
    artist_name   VARCHAR(255)     NULL,
    part          VARCHAR(20)      NOT NULL,                 -- Gt1 / Ba など
    instrument_id TINYINT UNSIGNED NOT NULL,                 -- Gt / Ba / Dr
    kind          ENUM('string', 'drum') NOT NULL DEFAULT 'string', -- drum = ドラム譜（tuning にレーンの略号が入り、fret は奏法になる。lib/tabs.php）
    first_bar     SMALLINT UNSIGNED NOT NULL DEFAULT 1,      -- 小節番号の最初（部分 TAB は途中の小節から。1 = 曲の頭から）
    is_partial    TINYINT(1)       NOT NULL DEFAULT 0,       -- 1 = 部分 TAB（ギターソロだけ等）。offset_ms = その部分が音源のどこから始まるか
    tuning        VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, -- 低い弦から "E A D G B E"（ドラムは上のレーンから "CR RD HH SD T1 T2 FT BD"）
    bpm           DECIMAL(5,2)     NOT NULL DEFAULT 120,
    beats_per_bar TINYINT UNSIGNED NOT NULL DEFAULT 4,
    steps_per_beat TINYINT UNSIGNED NOT NULL DEFAULT 4,      -- 4 = 16分音符まで
    offset_ms     INT UNSIGNED     NOT NULL DEFAULT 0,       -- 1小節目が始まる位置（音源の何ミリ秒目か）
    capo          TINYINT UNSIGNED NOT NULL DEFAULT 0,       -- カポ（0〜12）。フレットはカポを基準に書く（ふつうの TAB と同じ。カポ2なら、カポの位置が0）
    youtube_id    VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin NULL,
    links         MEDIUMTEXT       NOT NULL DEFAULT '[]',     -- 参考にする TAB サイトなどのリンク（JSON。[{"u": URL, "l": 表示名}]、最大10個。履歴・復元にも含まれる）
    memo          MEDIUMTEXT       NULL,                      -- この TAB（パート）のメモ（20000文字まで。URL は自動でリンクになる）
    data          MEDIUMTEXT       NOT NULL,
    created_by    INT UNSIGNED     NULL,
    updated_by    INT UNSIGNED     NULL,
    updated_at    DATETIME(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3), -- ミリ秒まで（同じ1秒に2人が保存しても楽観ロックで気付けるように）
    PRIMARY KEY (tab_id),
    UNIQUE KEY uq_tab_part (song_key, part),
    KEY idx_tab_track (track_source, track_id),
    KEY idx_tab_instrument (instrument_id),
    CONSTRAINT fk_tab_track FOREIGN KEY (track_source, track_id) REFERENCES track (source, track_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_tab_instrument FOREIGN KEY (instrument_id) REFERENCES instrument (instrument_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_tab_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_tab_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_tab_data CHECK (JSON_VALID(data)),
    CONSTRAINT ck_tab_links CHECK (JSON_VALID(links)),
    CONSTRAINT ck_tab_capo CHECK (capo BETWEEN 0 AND 12),
    CONSTRAINT ck_tab_first_bar CHECK (first_bar BETWEEN 1 AND 999),
    CONSTRAINT ck_tab_bpm CHECK (bpm BETWEEN 20 AND 400),
    CONSTRAINT ck_tab_beats CHECK (beats_per_bar BETWEEN 1 AND 16),
    CONSTRAINT ck_tab_steps CHECK (steps_per_beat IN (1, 2, 3, 4, 6, 8))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song_tab_revision — TAB 譜の編集履歴（作成 / 保存 / 削除 / 復元）。tab.php の「履歴」で見て、戻せる
--    サイト全体の変更履歴（lib/history.php）とは別物。TAB 譜は1つが大きな JSON なので、
--    「その時点の行まるごと」を snapshot に入れておいて、そこへ戻す（差分は持たない）
--    snapshot … 作成・保存・復元は「その操作のあとの状態」、削除は「消す直前の状態」。data は配列にして入れる
--    tab_id に外部キーを張らないのは意図的: song_tab の行が消えても履歴を残して、削除した TAB を復元できるようにするため
--      （復元のときは同じ tab_id で入れ直す）
--    同じ人の10分以内の連続した「保存」は1行にまとめる。1つの TAB につき新しい200件だけ残す（lib/tabs.php の tab_record_revision）
-- ---------------------------------------------------------------------
CREATE TABLE song_tab_revision (
    rev_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
    tab_id     INT UNSIGNED NOT NULL,
    song_key   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    part       VARCHAR(20)  NOT NULL,
    action     ENUM('create', 'save', 'delete', 'restore') NOT NULL,
    snapshot   MEDIUMTEXT   NOT NULL,
    user_id    INT UNSIGNED NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (rev_id),
    KEY idx_rev_tab (tab_id, rev_id),
    KEY idx_rev_key (song_key, rev_id),
    CONSTRAINT fk_rev_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_rev_snapshot CHECK (JSON_VALID(snapshot))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song_tab_practice — 練習用マーカー（自分だけに見える。人ごと・TAB ごとに1行）
--    data … {"m": [{"t": ミリ秒, "e": ミリ秒 or null, "l": "ラベル（20文字まで）"}], "ab": [A, B] or null, "bpm": 練習BPM or null}
--    編集履歴（song_tab_revision）には入れない。JS が止まってから約1秒で自動保存する
--    tab_id に外部キーを張らないのは意図的: 履歴と同じ理由で、TAB を削除して復元しても（同じ tab_id で戻る）マーカーが残るように
--      （TAB を消したまま復元しない場合は、行が残り続けるだけで害は無い）
-- ---------------------------------------------------------------------
CREATE TABLE song_tab_practice (
    tab_id     INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    data       MEDIUMTEXT   NOT NULL,
    updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (tab_id, user_id),
    CONSTRAINT fk_practice_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_practice_data CHECK (JSON_VALID(data))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
-- ---------------------------------------------------------------------
--  song_meta — 曲ごとのメモ（全パート共通。曲キー song_key で結び付く。最初に保存したときに作る）
--    song_tab_image / song_meta_image — TAB・曲に添付した画像（耳コピのメモ、手書きの譜面など。lib/attach_image.php の kind）
--      song_tab_image の tab_id に外部キーを張らないのは意図的: TAB を削除して復元しても（同じ tab_id で戻る）画像が残るように
--      （履歴・マーカーと同じ理由。TAB を消したまま復元しなければ、画像のファイルと行が残り続けるだけ）
-- ---------------------------------------------------------------------
CREATE TABLE song_meta (
    meta_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    song_key   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    part       VARCHAR(20)  NOT NULL DEFAULT '',    -- パート名（Gt1 など）。'' = 曲全体。説明は migrations/076_song_part.sql
    memo       MEDIUMTEXT   NULL,
    updated_by INT UNSIGNED NULL,
    updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (meta_id),
    UNIQUE KEY uq_meta_key (song_key, part),
    CONSTRAINT fk_meta_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 曲ごとの TAB 譜・コード譜のリンク（U-FRET・楽器.me・Songsterr・YouTube など。説明は migrations/075_song_link.sql）
-- パートのカード（自作 TAB がまだ無いパート。説明は migrations/076_song_part.sql）
CREATE TABLE song_part (
    part_id       INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    song_key      VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    part          VARCHAR(20)      NOT NULL,
    instrument_id TINYINT UNSIGNED NOT NULL,
    created_by    INT UNSIGNED     NULL,
    created_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (part_id),
    UNIQUE KEY uq_part (song_key, part),
    CONSTRAINT fk_part_instrument FOREIGN KEY (instrument_id) REFERENCES instrument (instrument_id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_part_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE song_link (
    link_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    song_key   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    part       VARCHAR(20)  NOT NULL DEFAULT '',    -- パート名（Gt1 など）。'' = 曲全体
    site       VARCHAR(20)  NOT NULL,
    url        VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    label      VARCHAR(100) NULL,
    title      VARCHAR(100) NOT NULL,
    artist_name VARCHAR(255) NULL,
    created_by INT UNSIGNED NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (link_id),
    UNIQUE KEY uq_link_url (song_key, part, url),
    CONSTRAINT fk_link_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- YouTube リンクの練習プレイヤーの設定（自分だけ。説明は migrations/075_song_link.sql）
CREATE TABLE song_link_practice (
    link_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    data    JSON         NOT NULL,
    practicing TINYINT(1) NOT NULL DEFAULT 1,          -- 1 = 練習中リストに出す / 0 = リストから外した（設定は残す。migrations/078）
    PRIMARY KEY (link_id, user_id),
    CONSTRAINT fk_linkprac_link FOREIGN KEY (link_id) REFERENCES song_link (link_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_linkprac_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- YouTube 動画のチャプター（概要欄のタイムスタンプ）の控え。動画（リンク）ごとに1行・全員共通。説明は migrations/079_link_chapter.sql
CREATE TABLE song_link_chapter (
    link_id    INT UNSIGNED NOT NULL,
    data       JSON         NOT NULL,                  -- [{"t": ミリ秒, "l": ラベル}]。チャプターが無い動画は []
    fetched_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (link_id),
    CONSTRAINT fk_linkchap_link FOREIGN KEY (link_id) REFERENCES song_link (link_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- YouTube 動画の共通マーカー（曲構成のラベル付き。動画ごとに1行・全員共通。説明は migrations/080_link_shared_mark.sql）
CREATE TABLE song_link_shared_mark (
    link_id    INT UNSIGNED NOT NULL,
    data       JSON         NOT NULL,                  -- [{"t": ミリ秒, "l": ラベル}]
    updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (link_id),
    CONSTRAINT fk_linkshared_link FOREIGN KEY (link_id) REFERENCES song_link (link_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 練習プレイヤーのピン留め（人ごと・曲ごと。説明は migrations/077_practice_pin.sql）
CREATE TABLE practice_pin (
    user_id     INT UNSIGNED NOT NULL,
    song_key    VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    title       VARCHAR(100) NOT NULL,
    artist_name VARCHAR(255) NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, song_key),
    CONSTRAINT fk_pracpin_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE song_tab_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    tab_id     INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (image_id),
    KEY idx_tabimg_tab (tab_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE song_meta_image (
    image_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    meta_id    INT UNSIGNED NOT NULL,
    file_name  VARCHAR(40)  NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (image_id),
    KEY idx_metaimg_meta (meta_id, sort_order),
    CONSTRAINT fk_metaimg_meta FOREIGN KEY (meta_id) REFERENCES song_meta (meta_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
-- ---------------------------------------------------------------------
--  song_tab_ai_usage — AI で TAB を読み取る回数（ユーザーごと・日ごと。1日の上限は lib/tab_ai.php の TAB_AI_DAILY_LIMIT）
--    AI は1回ごとにお金がかかるので、使いすぎを止めるための小さな表。7日より古い行は呼ぶときに掃除する
-- ---------------------------------------------------------------------
CREATE TABLE song_tab_ai_usage (
    user_id INT UNSIGNED      NOT NULL,
    day     DATE              NOT NULL,
    n       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day),
    CONSTRAINT fk_aiusage_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
-- ---------------------------------------------------------------------
--  song_catalog — 曲データベース（songs.php。管理人だけ）に「手動で登録した曲」
--    セットリストに出てこない曲（これから練習する曲など）にも TAB 譜を付けられるようにする入口。
--    セットリストの曲（song）は自動で一覧に載るので、ここに入れるのは手動で足した曲だけ。
--    song_key は song_tab と同じ形（紐付けた曲は "spotify:ID" / "itunes:ID"、紐付けなしは "t:a<artist_id>|<曲名のキー>"）。
--      紐付けなしの手動登録は、アーティストマスタ（artist）にいるアーティストを必ず選ぶ。
--      自由入力のアーティストを許すと "t:b…" とは別の形のキーが要り、表記ゆれで同じ曲が別のキーになってしまうため
--    UNIQUE (song_key): 同じ曲を2回登録できない
--    track_source / track_id … 紐付けた曲のときだけ入る。曲（track）が消えても行は残る（ON DELETE SET NULL）
-- ---------------------------------------------------------------------
CREATE TABLE song_catalog (
    catalog_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
    song_key     VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    title        VARCHAR(100) NOT NULL,
    artist_name  VARCHAR(255) NULL,
    artist_id    INT UNSIGNED NULL,
    track_source VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL,
    track_id     VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_by   INT UNSIGNED NULL,
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (catalog_id),
    UNIQUE KEY uq_catalog_key (song_key),
    KEY idx_catalog_artist (artist_id),
    KEY idx_catalog_track (track_source, track_id),
    CONSTRAINT fk_catalog_artist FOREIGN KEY (artist_id) REFERENCES artist (artist_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_catalog_track FOREIGN KEY (track_source, track_id) REFERENCES track (source, track_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_catalog_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  song_work_primary — 楽曲データベースの版違い（アルバム違い）のうち、管理人が選んだメイン（migrations/070）
--    行が無い曲は自動（lib/tracks.php の song_version_rank）。song_key は song / song_catalog / song_tab のどれかの曲キー
-- ---------------------------------------------------------------------
CREATE TABLE song_work_primary (
    work_key   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    song_key   VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    updated_by INT UNSIGNED NULL,
    updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (work_key),
    CONSTRAINT fk_swp_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  studio_plan / studio_need — スタジオ割（studio.php）と練習の要否の回答（migrations/083 に説明）
-- ---------------------------------------------------------------------
CREATE TABLE studio_plan (
    studio_plan_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    live_id        INT UNSIGNED NOT NULL,
    state          MEDIUMTEXT   NOT NULL,
    version        INT UNSIGNED NOT NULL DEFAULT 0,
    share_token    CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    answer_open    TINYINT(1)   NOT NULL DEFAULT 1,
    created_by     INT UNSIGNED NULL,
    updated_by     INT UNSIGNED NULL,
    created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (studio_plan_id),
    UNIQUE KEY uq_studio_live (live_id),         -- 1つのライブにスタジオ割は1枚
    UNIQUE KEY uq_studio_token (share_token),    -- 合言葉から1枚を探すので一意 + インデックス
    CONSTRAINT fk_studio_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_studio_created FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_studio_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_need (
    band_id     INT UNSIGNED NOT NULL,
    need        TINYINT(1)   NOT NULL,             -- 1 = 必要 / 0 = 不要（未回答は「行が無い」で表す）
    answered_by INT UNSIGNED NULL,
    via_link    TINYINT(1)   NOT NULL DEFAULT 0,
    answered_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (band_id),
    CONSTRAINT fk_sneed_band FOREIGN KEY (band_id) REFERENCES band (band_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sneed_user FOREIGN KEY (answered_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  studio / studio_room / studio_rate / studio_pack / studio_rental / studio_equipment
--    — スタジオ情報（studio_list.php / studio_info.php。migrations/086 に説明）
-- ---------------------------------------------------------------------
CREATE TABLE studio (
    studio_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    name         VARCHAR(100)  NOT NULL,
    short_name   VARCHAR(30)   NULL,             -- スタジオ名の初期の短縮形（カレンダーの予定の {短縮}。migrations/115）
    website_url  VARCHAR(255)  NULL,
    reserve_url  VARCHAR(255)  NULL,             -- 予約ページ
    address      VARCHAR(255)  NULL,
    access       VARCHAR(100)  NULL,             -- 最寄り駅（例: 立川駅 北口 徒歩5分）
    area         VARCHAR(30)   NULL,             -- 一覧のエリア絞り込み用（例: 新宿。migrations/096）
    recommended  TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, -- 1 = おすすめ（migrations/096）
    late_night   TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, -- 1 = 深夜早朝（migrations/098）
    hours        VARCHAR(200)  NULL,             -- 営業時間（自由記入。例: 平日 10:00-23:00 / 土日祝 9:00-22:00）
    phone        VARCHAR(30)   NULL,
    lat          DECIMAL(9,6)  NULL,
    lng          DECIMAL(9,6)  NULL,
    student_note VARCHAR(500)  NULL,             -- 割引の条件（例: 学生証の提示が必要）
    sched_default TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, -- 1 = 日程調整の初期候補（migrations/105）
    note         VARCHAR(1000) NULL,
    sort_order   INT UNSIGNED  NOT NULL DEFAULT 0,
    updated_by   INT UNSIGNED  NULL,
    updated_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (studio_id),
    CONSTRAINT fk_studio_info_updated FOREIGN KEY (updated_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- スタジオ情報の編集履歴（migrations/097。lib/studio_history.php）
CREATE TABLE studio_history (
    history_id  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    studio_id   INT UNSIGNED    NOT NULL,
    studio_name VARCHAR(100)    NOT NULL,
    user_id     INT UNSIGNED    NULL,
    action      VARCHAR(30)     NOT NULL COMMENT 'save_info / save_rates / delete_studio など（lib/studio_history.php の STUDIO_HISTORY_ACTIONS）',
    snapshot    MEDIUMTEXT      NOT NULL COMMENT '操作の前の状態（圧縮した JSON）',
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (history_id),
    KEY idx_studio_history_studio (studio_id, history_id),
    KEY idx_studio_history_created (created_at),
    CONSTRAINT fk_studio_history_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- エリアの並び順（migrations/099）。studio.area は文字列のまま。表に無いエリアは後ろに名前順で並ぶ
CREATE TABLE studio_area_order (
    area       VARCHAR(30) NOT NULL,
    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (area)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_room (
    studio_room_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    studio_id      INT UNSIGNED NOT NULL,
    name           VARCHAR(50)  NOT NULL,          -- 部屋名（例: Aスタ）
    area_jo        DECIMAL(5,1) UNSIGNED NULL,     -- 広さ（帖。畳も同じ扱い）。検索・絞り込み用の数値（migrations/087）
    size_note      VARCHAR(50)  NULL,              -- 備考（例: 最大8人 / 2階）。広さの数字はここに書かない
    zero_start     TINYINT(1) UNSIGNED NOT NULL DEFAULT 1, -- 1=毎時0分から開始できる（migrations/122）
    half_start     TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, -- 1=毎時30分から開始できる。0分開始なし・30分開始ありのときだけ料金の時間帯も30分遅らせる（migrations/091, 095, 122）
    half_unit      TINYINT(1) UNSIGNED NOT NULL DEFAULT 1, -- 1=30分単位で利用可 / 0=1時間単位（migrations/091）
    sort_order     INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_room_id),
    KEY idx_sroom_studio (studio_id),
    CONSTRAINT fk_sroom_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_rate (
    studio_rate_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    studio_id      INT UNSIGNED      NOT NULL,
    people         TINYINT UNSIGNED  NULL,          -- NULL = バンド / n = 個人練習 n人
    day_type       TINYINT UNSIGNED  NOT NULL DEFAULT 0, -- 0 = 全日 / 1 = 平日 / 2 = 土日祝 / 3 = 土 / 4 = 日祝
    start_min      SMALLINT UNSIGNED NOT NULL,
    end_min        SMALLINT UNSIGNED NOT NULL,
    price          INT UNSIGNED      NOT NULL,
    sort_order     INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_rate_id),
    KEY idx_srate_studio (studio_id),
    CONSTRAINT fk_srate_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_pack (
    studio_pack_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    studio_id      INT UNSIGNED      NOT NULL,
    people         TINYINT UNSIGNED  NULL,          -- NULL = バンド / n = 個人練習 n人
    name           VARCHAR(50)       NOT NULL,      -- 例: 深夜パック
    day_type       TINYINT UNSIGNED  NOT NULL DEFAULT 0, -- 0 = 全日 / 1 = 平日 / 2 = 土日祝 / 3 = 土 / 4 = 日祝
    start_min      SMALLINT UNSIGNED NOT NULL,
    end_min        SMALLINT UNSIGNED NOT NULL,
    minutes        SMALLINT UNSIGNED NULL,          -- NULL = 時間帯まるごと
    price          INT UNSIGNED      NOT NULL,      -- パック1回の料金
    sort_order     INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_pack_id),
    KEY idx_spack_studio (studio_id),
    CONSTRAINT fk_spack_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_rental (
    studio_rental_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    studio_id        INT UNSIGNED NOT NULL,
    name             VARCHAR(100) NOT NULL,         -- 例: SM58
    price            INT UNSIGNED NOT NULL,
    per_hour         TINYINT(1)   NOT NULL DEFAULT 0, -- 1 = 1時間あたり / 0 = 1回あたり
    genre            TINYINT UNSIGNED NULL,          -- ジャンル（lib/studio_info.php の STUDIO_RENTAL_GENRES）。NULL = 名前から自動で判定（migrations/122）
    sort_order       INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_rental_id),
    KEY idx_srental_studio (studio_id),
    CONSTRAINT fk_srental_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_equipment (
    studio_equipment_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    studio_id           INT UNSIGNED      NOT NULL,
    category            VARCHAR(20)       NOT NULL, -- 区分（studio_info.php の STUDIO_EQUIP_CATEGORIES）
    maker               VARCHAR(50)       NULL,     -- メーカー（migrations/138）
    model_name          VARCHAR(100)      NOT NULL, -- 型番（無ければ空文字）
    note                VARCHAR(100)      NULL,     -- メモ（migrations/138）
    cabinet             VARCHAR(100)      NULL,     -- キャビネット（アンプのみ。migrations/139）
    quantity            SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    sort_order          INT UNSIGNED      NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_equipment_id),
    KEY idx_sequip_studio (studio_id),
    CONSTRAINT fk_sequip_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 料金・パック・機材 ←→ 部屋（多対多の中間テーブル。行が1つも無い = 全部屋共通。migrations/088）
CREATE TABLE studio_rate_room (
    studio_rate_id INT UNSIGNED NOT NULL,
    studio_room_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (studio_rate_id, studio_room_id),
    KEY idx_srr_room (studio_room_id),
    CONSTRAINT fk_srr_rate FOREIGN KEY (studio_rate_id) REFERENCES studio_rate (studio_rate_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_srr_room FOREIGN KEY (studio_room_id) REFERENCES studio_room (studio_room_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_pack_room (
    studio_pack_id INT UNSIGNED NOT NULL,
    studio_room_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (studio_pack_id, studio_room_id),
    KEY idx_spr_room (studio_room_id),
    CONSTRAINT fk_spr_pack FOREIGN KEY (studio_pack_id) REFERENCES studio_pack (studio_pack_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_spr_room FOREIGN KEY (studio_room_id) REFERENCES studio_room (studio_room_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_equipment_room (
    studio_equipment_id INT UNSIGNED NOT NULL,
    studio_room_id      INT UNSIGNED NOT NULL,
    PRIMARY KEY (studio_equipment_id, studio_room_id),
    KEY idx_ser_room (studio_room_id),
    CONSTRAINT fk_ser_equipment FOREIGN KEY (studio_equipment_id) REFERENCES studio_equipment (studio_equipment_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_ser_room FOREIGN KEY (studio_room_id) REFERENCES studio_room (studio_room_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 割引区分（学割・U20 …）と、区分ごとの料金（中間テーブル）。migrations/089
--   料金の行は「1行 = 1部屋 か 全部屋共通」（studio_rate_room は 0〜1行）。パック・機材は複数の部屋に共通にできる
CREATE TABLE studio_discount (
    studio_discount_id INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    studio_id          INT UNSIGNED     NOT NULL,
    name               VARCHAR(30)      NOT NULL,          -- 例: 学割 / U20
    day_type           TINYINT UNSIGNED NOT NULL DEFAULT 0, -- 使える曜日 0 = 全日 / 1 = 平日のみ / 2 = 土日祝のみ / 3 = 土のみ / 4 = 日祝のみ
    sort_order         INT UNSIGNED     NOT NULL DEFAULT 0,
    PRIMARY KEY (studio_discount_id),
    KEY idx_sdisc_studio (studio_id),
    CONSTRAINT fk_sdisc_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_rate_discount (
    studio_rate_id     INT UNSIGNED NOT NULL,
    studio_discount_id INT UNSIGNED NOT NULL,
    price              INT UNSIGNED NOT NULL,              -- kind に応じて: 金額 / 引く円 / 引く%
    kind               TINYINT UNSIGNED NOT NULL DEFAULT 0, -- 0 = 金額指定 / 1 = ◯円引き / 2 = ◯%引き（migrations/090）
    PRIMARY KEY (studio_rate_id, studio_discount_id),
    KEY idx_srd_discount (studio_discount_id),
    CONSTRAINT fk_srd_rate FOREIGN KEY (studio_rate_id) REFERENCES studio_rate (studio_rate_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_srd_discount FOREIGN KEY (studio_discount_id) REFERENCES studio_discount (studio_discount_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE studio_pack_discount (
    studio_pack_id     INT UNSIGNED NOT NULL,
    studio_discount_id INT UNSIGNED NOT NULL,
    price              INT UNSIGNED NOT NULL,              -- kind に応じて: 金額 / 引く円 / 引く%
    kind               TINYINT UNSIGNED NOT NULL DEFAULT 0, -- 0 = 金額指定 / 1 = ◯円引き / 2 = ◯%引き（migrations/090）
    PRIMARY KEY (studio_pack_id, studio_discount_id),
    KEY idx_spd_discount (studio_discount_id),
    CONSTRAINT fk_spd_pack FOREIGN KEY (studio_pack_id) REFERENCES studio_pack (studio_pack_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_spd_discount FOREIGN KEY (studio_discount_id) REFERENCES studio_discount (studio_discount_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  block_best — ブロックパズル（block.php）の自己ベスト。1人1行で、自己ベストより高いときだけ上書きする（migrations/104）
--    `lines` は MySQL の予約語なので、SQL ではバッククォートで囲む
-- ---------------------------------------------------------------------
CREATE TABLE block_best (
    user_id    INT UNSIGNED      NOT NULL,
    score      INT UNSIGNED      NOT NULL,
    `lines`    SMALLINT UNSIGNED NOT NULL,
    level      TINYINT UNSIGNED  NOT NULL,
    updated_at DATETIME          NOT NULL,
    PRIMARY KEY (user_id),
    KEY idx_block_score (score),
    CONSTRAINT fk_block_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  block_month_best — ブロックパズルの月間ランキング。1人につき1か月1行で、その月の自己ベストより高いときだけ上書きする（migrations/126）
--    month_start = その月の1日。block_best（月を問わない自己ベスト）とは別に持つ
-- ---------------------------------------------------------------------
CREATE TABLE block_month_best (
    user_id     INT UNSIGNED      NOT NULL,
    month_start DATE              NOT NULL,
    score       INT UNSIGNED      NOT NULL,
    `lines`     SMALLINT UNSIGNED NOT NULL,
    level       TINYINT UNSIGNED  NOT NULL,
    updated_at  DATETIME          NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_block_month_score (month_start, score),
    CONSTRAINT fk_block_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  solo_best — 一人用ゲーム（chord.php・reversi.php・mines.php・crane.php）の、ゲームごと・月ごとの自己ベスト（migrations/180）
-- ---------------------------------------------------------------------
CREATE TABLE solo_best (
    game        VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (game, user_id, month_start),
    KEY idx_solo_month_score (game, month_start, score),
    KEY idx_solo_user (user_id),
    CONSTRAINT fk_solo_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE                  -- アカウントが消えたら、その人の記録も消える
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  crane_prize_stat — クレーンゲームの、月ごと・景品ごとの置いた数と取られた数（migrations/194）。
--    prize は景品の id（lib/crane.php の CRANE_PRIZES）。コードの中の定数なので外部キーは無い
-- ---------------------------------------------------------------------
CREATE TABLE crane_prize_stat (
    month_start DATE         NOT NULL,
    prize       VARCHAR(12)  CHARACTER SET ascii NOT NULL,
    placed      INT UNSIGNED NOT NULL,
    won         INT UNSIGNED NOT NULL,
    PRIMARY KEY (month_start, prize),
    CONSTRAINT chk_crane_stat_won CHECK (won <= placed)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  intro_best — イントロクイズ（intro.php）の月間ランキング。1人につき1か月1行で、自己ベストより高いときだけ上書きする（migrations/125）
--    month_start = その月の1日。絞り込みなしで 10 問遊んだときだけ記録する
-- ---------------------------------------------------------------------
CREATE TABLE intro_best (
    user_id     INT UNSIGNED     NOT NULL,
    month_start DATE             NOT NULL,
    score       INT UNSIGNED     NOT NULL,
    correct     TINYINT UNSIGNED NOT NULL,
    updated_at  DATETIME         NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_intro_month_score (month_start, score),
    CONSTRAINT fk_intro_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  sched_* — スタ連の日程調整（sched*.php。説明は migrations/105）
-- ---------------------------------------------------------------------
CREATE TABLE sched_profile (
    member_id     INT UNSIGNED NOT NULL,
    campus        TINYINT UNSIGNED NULL,          -- メインのキャンパス。1 = 和泉 / 2 = 駿河台 / 3 = 中野 / 4 = 生田 / NULL = 学部・学年から自動
    campus2       TINYINT UNSIGNED NULL,          -- サブのキャンパス（1〜4。NULL = なし。メインと同じ値は入れない。migrations/123）
    ical_url      VARCHAR(1024) NULL,             -- 暗号化した iCal の URL（lib/sched_ical.php）
    ical_fetched_at DATETIME   NULL,              -- 最後に読めた日時
    ical_error    VARCHAR(100) NULL,              -- 最後に読めなかった理由（読めたら NULL）
    feed_version  INT UNSIGNED NOT NULL DEFAULT 0, -- 購読 URL の版。再発行で +1（古い URL は無効。migrations/112）
    ev_title      VARCHAR(100) NULL,              -- カレンダーに入れる練習の書式: タイトル（NULL = 初期。migrations/115）
    ev_location   VARCHAR(200) NULL,              -- 同: 場所
    ev_details    VARCHAR(500) NULL,              -- 同: メモ
    home_station  VARCHAR(30)  NULL,              -- 自宅の最寄り駅（= 定期の出発駅。migrations/117）
    pass_to       VARCHAR(30)  NULL,              -- 定期の到着駅（キャンパスの最寄り駅。NULL = 定期なし）
    pass_via      VARCHAR(2000) NULL,             -- 定期の経路（JSON {label, ids}。登録のときに選ぶ。NULL = 最初の経路）
    pass_on       TINYINT(1)   NOT NULL DEFAULT 1, -- 定期を運賃計算に考慮するか（1 = 考慮 / 0 = 無視して全額。migrations/119）
    buf_min       SMALLINT UNSIGNED NULL,         -- 取り込んだ予定の前後に付ける「予定あり」の枠の分数（0〜120・30分刻み。NULL = 初期の60分、0 = 付けない。migrations/120・121）
    updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (member_id),
    CONSTRAINT fk_sprof_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_sprof_campus CHECK (campus IS NULL OR campus IN (1, 2, 3, 4)),
    CONSTRAINT ck_sprof_campus2 CHECK (campus2 IS NULL OR campus2 IN (1, 2, 3, 4))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_nav_cache (
    cache_key  VARCHAR(190) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, -- 'g|明大前駅'（駅の座標）/ 'r|緯度,経度|緯度,経度'（経路）
    payload    MEDIUMTEXT   NOT NULL,
    fetched_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,              -- 180日たったら調べ直す（migrations/118）
    PRIMARY KEY (cache_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_class (
    member_id INT UNSIGNED     NOT NULL,
    term      TINYINT UNSIGNED NOT NULL,          -- 1 = 春 / 2 = 秋
    weekday   TINYINT UNSIGNED NOT NULL,          -- 1 = 月 〜 6 = 土
    period    TINYINT UNSIGNED NOT NULL,          -- 1〜6 限
    sub       TINYINT(1)       NOT NULL DEFAULT 0, -- 1 = サブのキャンパスの授業 / 0 = メイン（サブが NULL の人は 1 でもメイン扱い。migrations/123）
    PRIMARY KEY (member_id, term, weekday, period),
    CONSTRAINT fk_sclass_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_sclass_range CHECK (term IN (1, 2) AND weekday BETWEEN 1 AND 6 AND period BETWEEN 1 AND 6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_busy (
    sched_busy_id INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    member_id     INT UNSIGNED     NOT NULL,
    start_at      DATETIME         NOT NULL,
    end_at        DATETIME         NOT NULL,
    source        TINYINT UNSIGNED NOT NULL DEFAULT 0, -- 0 = 手入力 / 1 = iCal / 2 = 画像から読込（スクリーンショットを AI で読んで、本人が確かめて追加した予定）
    title         VARCHAR(600)     NULL, -- 暗号化した予定のタイトル（iCal・画像から読込。lib/sched_ical.php。本人にだけ見せる）
    PRIMARY KEY (sched_busy_id),
    -- 「この部員の、この期間の埋まり」を探すので (member_id, start_at) の順で索引を張る（複合インデックスは左の列から使われる）
    KEY idx_sbusy_member (member_id, start_at),
    CONSTRAINT fk_sbusy_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_sbusy_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_poll (
    sched_poll_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    title         VARCHAR(100)      NOT NULL,          -- 例: バンド名
    date_from     DATE              NOT NULL,          -- 候補の期間
    date_to       DATE              NOT NULL,
    day_start     SMALLINT UNSIGNED NOT NULL,          -- 候補の時間帯（0時からの分。例: 600 = 10:00）
    day_end       SMALLINT UNSIGNED NOT NULL,          -- 例: 1380 = 23:00
    length_min    SMALLINT UNSIGNED NOT NULL,          -- 練習の長さ（分）
    late_max      SMALLINT UNSIGNED NOT NULL DEFAULT 0, -- 遅刻を許す上限（分）。0 = 全員そろう枠だけ
    live_id       INT UNSIGNED      NULL,              -- 向けのライブ。NULL = ライブと関係ない（migrations/109, 110）
    -- ↓ status・fix_*・reserved_* は使っていない（migrations/124 で sched_fix に移した。本番のSQL先流し→デプロイの間、旧コードを壊さないために列だけ残してある）
    status        TINYINT UNSIGNED  NOT NULL DEFAULT 0, -- （使っていない）旧: 0 = 調整中 / 1 = 仮決定（日）/ 2 = 仮決定（日時）/ 3 = 決定。いまは sched_fix から導く
    fix_date      DATE              NULL,              -- （使っていない）
    fix_start     DATETIME          NULL,              -- （使っていない）
    fix_end       DATETIME          NULL,              -- （使っていない）
    fix_studio_id INT UNSIGNED      NULL,              -- （使っていない）
    fix_room_id   INT UNSIGNED      NULL,              -- （使っていない）
    reserved_at   DATETIME          NULL,              -- （使っていない）旧: 「予約完了」を押した日時（migrations/114）。いまは sched_fix.reserved_at
    reserved_by   INT UNSIGNED      NULL,              -- （使っていない）
    version       INT UNSIGNED      NOT NULL DEFAULT 0,
    created_by    INT UNSIGNED      NULL,
    created_at    DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (sched_poll_id),
    KEY idx_spoll_fix (status, fix_start),             -- （使っていない）旧: 「決定済みの練習」を期間で探す。いまは sched_fix の idx_sfix_status_start
    KEY idx_spoll_live (live_id),
    CONSTRAINT fk_spoll_user FOREIGN KEY (created_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_spoll_studio FOREIGN KEY (fix_studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_spoll_room FOREIGN KEY (fix_room_id) REFERENCES studio_room (studio_room_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_spoll_reserved_by FOREIGN KEY (reserved_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_spoll_live FOREIGN KEY (live_id) REFERENCES live (live_id)
        ON UPDATE CASCADE ON DELETE SET NULL,          -- ライブを消しても調整は残す
    CONSTRAINT ck_spoll_dates CHECK (date_to >= date_from),
    CONSTRAINT ck_spoll_times CHECK (day_end > day_start AND day_end <= 1440),
    CONSTRAINT ck_spoll_status CHECK (status BETWEEN 0 AND 3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_poll_member (
    sched_poll_id INT UNSIGNED NOT NULL,
    member_id     INT UNSIGNED NOT NULL,
    answered_at   DATETIME     NULL,
    fix_absent    TINYINT(1) UNSIGNED NOT NULL DEFAULT 0 COMMENT '（使っていない）旧: 1=決定した練習を欠席', -- migrations/106。いまは sched_fix.absent_member_id（migrations/124）
    PRIMARY KEY (sched_poll_id, member_id),
    KEY idx_spm_member (member_id),                    -- 「この部員が呼ばれている調整」を探す
    CONSTRAINT fk_spm_poll FOREIGN KEY (sched_poll_id) REFERENCES sched_poll (sched_poll_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_spm_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 決定した練習（1回 = 1行）。1つの調整で、別々の日に何回でも決められる（migrations/124）
--   調整全体の状態は、ここから導く: 決定（3）が1つでもあれば「決定」、無ければ仮決定（1・2）が1つでもあれば「仮決定」、どちらも無ければ「調整中」
CREATE TABLE sched_fix (
    sched_fix_id     INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    sched_poll_id    INT UNSIGNED     NOT NULL,
    status           TINYINT UNSIGNED NOT NULL,          -- 1 = 仮決定（日のみ）/ 2 = 仮決定（日時）/ 3 = 決定
    fix_date         DATE             NOT NULL,
    fix_start        DATETIME         NULL,              -- status = 1 は NULL
    fix_end          DATETIME         NULL,
    studio_id        INT UNSIGNED     NULL,
    room_id          INT UNSIGNED     NULL,
    absent_member_id INT UNSIGNED     NULL,              -- 欠席する部員（1回につき最大1人）
    reserved_at      DATETIME         NULL,              -- 「予約完了」を押した日時。NULL = 未予約
    reserved_by      INT UNSIGNED     NULL,              -- 押した人（user_account.user_id）
    created_at       DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sched_fix_id),
    UNIQUE KEY uq_sfix_poll_date (sched_poll_id, fix_date), -- 1つの調整で1日1回
    KEY idx_sfix_status_start (status, fix_start),          -- 「決定済みの練習」を期間で探す
    KEY idx_sfix_studio (studio_id),
    KEY idx_sfix_room (room_id),
    KEY idx_sfix_absent (absent_member_id),
    KEY idx_sfix_reserved_by (reserved_by),
    CONSTRAINT fk_sfix_poll FOREIGN KEY (sched_poll_id) REFERENCES sched_poll (sched_poll_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sfix_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_sfix_room FOREIGN KEY (room_id) REFERENCES studio_room (studio_room_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_sfix_absent FOREIGN KEY (absent_member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_sfix_reserved_by FOREIGN KEY (reserved_by) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_sfix_status CHECK (status BETWEEN 1 AND 3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_poll_studio (
    sched_poll_id INT UNSIGNED NOT NULL,
    studio_id     INT UNSIGNED NOT NULL,
    PRIMARY KEY (sched_poll_id, studio_id),
    KEY idx_sps_studio (studio_id),
    CONSTRAINT fk_sps_poll FOREIGN KEY (sched_poll_id) REFERENCES sched_poll (sched_poll_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sps_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 毎週くり返す NG（バイト等）。weekday は 1 = 月 〜 7 = 日（migrations/106）
CREATE TABLE sched_weekly (
    sched_weekly_id INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    member_id       INT UNSIGNED      NOT NULL,
    weekday         TINYINT UNSIGNED  NOT NULL,          -- 1 = 月 〜 7 = 日
    start_min       SMALLINT UNSIGNED NOT NULL,          -- 0時からの分
    end_min         SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (sched_weekly_id),
    KEY idx_sweekly_member (member_id, weekday),         -- 「この部員の、この曜日の NG」を探す
    CONSTRAINT fk_sweekly_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_sweekly_range CHECK (weekday BETWEEN 1 AND 7 AND end_min > start_min AND end_min <= 1440)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_ignore (
    member_id INT UNSIGNED NOT NULL,
    start_at  DATETIME     NOT NULL,
    end_at    DATETIME     NOT NULL,
    PRIMARY KEY (member_id, start_at, end_at),
    CONSTRAINT fk_signore_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_signore_range CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_travel (
    from_place VARCHAR(30)       NOT NULL,
    to_place   VARCHAR(30)       NOT NULL,
    minutes    SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (from_place, to_place)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Google カレンダー連携（lib/sched_google.php。説明は migrations/113）
CREATE TABLE sched_google (
    member_id      INT UNSIGNED  NOT NULL,
    refresh_token  VARCHAR(1024) NOT NULL,          -- 暗号化
    access_token   VARCHAR(2048) NULL,              -- 暗号化
    access_expires DATETIME      NULL,
    email          VARCHAR(255)  NULL,
    fetched_at     DATETIME      NULL,
    error          VARCHAR(100)  NULL,
    created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (member_id),
    CONSTRAINT fk_sgoogle_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Google 連携で取り込むカレンダー（本人が選ぶ。migrations/127）
CREATE TABLE sched_google_calendar (
    member_id   INT UNSIGNED NOT NULL,
    calendar_id VARCHAR(255) NOT NULL,              -- Google のカレンダー id（メインはメールアドレス）
    PRIMARY KEY (member_id, calendar_id),
    CONSTRAINT fk_sgcal_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE sched_studio_short (
    member_id  INT UNSIGNED NOT NULL,
    studio_id  INT UNSIGNED NOT NULL,
    short_name VARCHAR(30)  NOT NULL,             -- 人ごとのスタジオ名の短縮形（studio.short_name より優先。migrations/115）
    PRIMARY KEY (member_id, studio_id),
    KEY idx_sstshort_studio (studio_id),
    CONSTRAINT fk_sstshort_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sstshort_studio FOREIGN KEY (studio_id) REFERENCES studio (studio_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Google に入れた練習の予定。決定1回（sched_fix）× 部員ごとに1つ（migrations/124）
CREATE TABLE sched_google_event (
    sched_poll_id INT UNSIGNED  NOT NULL,           -- どの調整か（調整を消したとき一緒に消すための FK。同期は sched_fix_id で見る）
    sched_fix_id  INT UNSIGNED  NOT NULL,
    member_id     INT UNSIGNED  NOT NULL,
    event_id      VARCHAR(255)  NOT NULL,           -- Google の予定 ID
    PRIMARY KEY (sched_fix_id, member_id),
    KEY idx_sgevent_poll (sched_poll_id),
    KEY idx_sgevent_member (member_id),             -- 「この部員に入れた予定」を探す（連携の解除）
    CONSTRAINT fk_sgevent_poll FOREIGN KEY (sched_poll_id) REFERENCES sched_poll (sched_poll_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sgevent_fix FOREIGN KEY (sched_fix_id) REFERENCES sched_fix (sched_fix_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_sgevent_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- スペシャルコンテンツ（年度・ライブに付けるリンクとファイル。説明は migrations/135）
CREATE TABLE special_content (
    special_id  INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    fiscal_year SMALLINT UNSIGNED NOT NULL,
    live_id     INT UNSIGNED      NULL,              -- NULL = 年度全体。外部キーなし（ライブを履歴から戻すと同じ ID で戻るため）
    title       VARCHAR(100)      NOT NULL,
    author      VARCHAR(50)       NULL,              -- 作者（動画・資料を作った人の名前。自由入力。migrations/137）
    url         VARCHAR(500)      NULL,              -- url か file_name のどちらか一方
    file_name   VARCHAR(40)       NULL,              -- storage/live_images/ のファイル名
    user_id     INT UNSIGNED      NULL,
    created_at  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (special_id),
    KEY idx_special_year (fiscal_year),
    KEY idx_special_live (live_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
-- 見られる入部年度（migrations/155 に説明）
CREATE TABLE special_view_year (
    special_id INT UNSIGNED      NOT NULL COMMENT 'スペシャルコンテンツ',
    entry_year SMALLINT UNSIGNED NOT NULL COMMENT 'この入部年度の人が見られる',
    PRIMARY KEY (special_id, entry_year),
    CONSTRAINT fk_special_view_year FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  band_survey — バンド希望調査（migrations/142 に説明）
-- ---------------------------------------------------------------------
CREATE TABLE band_survey (
    survey_id  INT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '調査の ID',
    title      VARCHAR(100) NOT NULL COMMENT '調査名',
    data_enc   MEDIUMTEXT   NOT NULL COMMENT '回答行 [[バンド, メンバー, 順位]] の JSON を暗号化したもの',
    view_role  ENUM('all', 'exec') NOT NULL DEFAULT 'all' COMMENT '年度で見られる人: all = 一般と幹部 / exec = 幹部だけ（migrations/143）',
    created_by INT UNSIGNED NULL COMMENT 'アップロードしたアカウント。消えたら NULL',
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'アップロード日時',
    PRIMARY KEY (survey_id),
    CONSTRAINT fk_band_survey_user FOREIGN KEY (created_by) REFERENCES user_account (user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
-- 閲覧可能者（migrations/143 に説明）
CREATE TABLE band_survey_view_year (
    survey_id  INT UNSIGNED      NOT NULL COMMENT '調査',
    entry_year SMALLINT UNSIGNED NOT NULL COMMENT 'この入部年度の人が見られる',
    PRIMARY KEY (survey_id, entry_year),
    CONSTRAINT fk_band_survey_view_year FOREIGN KEY (survey_id) REFERENCES band_survey (survey_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE band_survey_viewer (
    survey_id INT UNSIGNED NOT NULL COMMENT '調査',
    member_id INT UNSIGNED NOT NULL COMMENT '個別に見られるようにしたメンバー',
    PRIMARY KEY (survey_id, member_id),
    KEY idx_band_survey_viewer_member (member_id),
    CONSTRAINT fk_band_survey_viewer_survey FOREIGN KEY (survey_id) REFERENCES band_survey (survey_id) ON DELETE CASCADE,
    CONSTRAINT fk_band_survey_viewer_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  おすすめ飲食店（eat.php。migrations/165）
--  eat_place  … お店。Google の Place ID で1店1行。名前・住所・座標は保存時にサーバーが Google から取り直す（lib/eat.php）
--               campus = いちばん近いキャンパス名（studio_campuses() の name）。キャンパスのタブの絞り込みに使う
--  eat_review … 口コミ。1人1店1件（同じ店にもう一度投稿すると上書き）。口コミが0件になったお店は消す
-- ---------------------------------------------------------------------
CREATE TABLE eat_place (
    eat_place_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    google_place_id VARCHAR(255)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name            VARCHAR(120)  NOT NULL,
    address         VARCHAR(255)  NOT NULL DEFAULT '',
    lat             DECIMAL(9,6)  NOT NULL,
    lng             DECIMAL(9,6)  NOT NULL,
    maps_url        VARCHAR(500)  NOT NULL DEFAULT '',
    hours           TEXT          NULL,          -- 曜日ごとの営業時間（月→日の7件の JSON 配列）。投稿で初めて保存するときに Google から取る
    hours_updated_at DATETIME     NULL,          -- hours を Google から取った日時。lib/eat_hours_cron.php が古い順に取り直す
    campus          VARCHAR(10)   NOT NULL,
    created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_place_id),
    UNIQUE KEY uq_eat_place_google (google_place_id),
    KEY idx_eat_place_campus (campus)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE eat_review (
    eat_review_id INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    eat_place_id  INT UNSIGNED     NOT NULL,
    user_id       INT UNSIGNED     NOT NULL,
    genre         VARCHAR(10)      CHARACTER SET ascii NOT NULL, -- EAT_GENRES のキー
    price         TINYINT UNSIGNED NOT NULL,                     -- EAT_PRICES のキー（1〜3）
    rating        TINYINT UNSIGNED NOT NULL,                     -- 1〜5
    menu          VARCHAR(40)      NOT NULL DEFAULT '',
    comment       VARCHAR(300)     NOT NULL DEFAULT '',
    created_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_review_id),
    UNIQUE KEY uq_eat_review_user (eat_place_id, user_id),
    KEY idx_eat_review_user (user_id),
    CONSTRAINT fk_eat_review_place FOREIGN KEY (eat_place_id) REFERENCES eat_place (eat_place_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eat_review_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  eat_report … 口コミの通報。1人1口コミ1件（掲示板の board_report と同じ作り）
-- ---------------------------------------------------------------------
CREATE TABLE eat_report (
    eat_review_id INT UNSIGNED     NOT NULL,
    user_id       INT UNSIGNED     NOT NULL,
    reason        TINYINT UNSIGNED NOT NULL,  -- BOARD_REPORT_REASONS のキー
    created_at    DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (eat_review_id, user_id),
    KEY idx_eat_report_user (user_id),
    CONSTRAINT fk_eat_report_review FOREIGN KEY (eat_review_id) REFERENCES eat_review (eat_review_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eat_report_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  eat_hours_usage … 営業時間を Google から取った回数（月ごと。migrations/166）
-- ---------------------------------------------------------------------
CREATE TABLE eat_hours_usage (
    month CHAR(7)      CHARACTER SET ascii NOT NULL,  -- 'YYYY-MM'
    calls SMALLINT UNSIGNED NOT NULL DEFAULT 0,       -- その月に営業時間つきで Google を呼んだ回数（Place Details Enterprise）
    PRIMARY KEY (month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  大富豪（daifugo.php。migrations/179）
--  daifugo_room   … 部屋。state は対戦の状態の JSON。version は state が変わるたびに増える
--  daifugo_player … 部屋にいる人（CPU は行を持たない）
--  daifugo_chat   … 部屋の中の発言（migrations/183）
--  daifugo_month  … 部員ごと・月ごとの点数の合計
-- ---------------------------------------------------------------------
CREATE TABLE daifugo_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      MEDIUMTEXT   NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_daifugo_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE daifugo_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 待機の画面を見ていない（通知を送る相手）
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_daifugo_player_seat (room_id, seat),
    KEY idx_daifugo_player_user (user_id),
    CONSTRAINT fk_daifugo_player_room FOREIGN KEY (room_id) REFERENCES daifugo_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_daifugo_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE daifugo_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_daifugo_chat_room (room_id, chat_id),
    KEY idx_daifugo_chat_user (user_id),
    CONSTRAINT fk_daifugo_chat_room FOREIGN KEY (room_id) REFERENCES daifugo_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_daifugo_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE daifugo_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_daifugo_month_score (month_start, score),
    CONSTRAINT fk_daifugo_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  toon_month — スプラッシュトゥーン（music_toon.php）の、部員ごと・月ごとの獲得ポイントの合計（migrations/187）
-- ---------------------------------------------------------------------
CREATE TABLE toon_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_toon_month_score (month_start, score),
    CONSTRAINT fk_toon_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  スプラッシュトゥーンの通信対戦（migrations/189）
--  toon_room   … 部屋。state は CPU の強さ・会場・席順などの JSON
--  toon_player … 部屋にいる人（CPU は行を持たない）
--  toon_signal … 端末どうしを直接つなぐための情報。相手が受け取ったら消す
-- ---------------------------------------------------------------------
CREATE TABLE toon_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL, -- 'wait' | 'play'
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    watch_data TEXT         NULL,     -- 観戦者に見せる試合の状況（部屋を仕切る端末が送る）
    watched_at DATETIME     NULL,     -- 観戦者が最後に見に来た時刻
    PRIMARY KEY (room_id),
    KEY idx_toon_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- CPU 戦の結果と、CPU の強さの感想（1 よわすぎ 〜 5 つよすぎ。答えていない試合は NULL）
CREATE TABLE cpu_match (
    match_id   INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED     NOT NULL,
    game       VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    level      VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    result     VARCHAR(4)       CHARACTER SET ascii NOT NULL, -- win / lose / draw
    detail     VARCHAR(30)      NOT NULL,                     -- 石の数・順位・金額など
    rating     TINYINT UNSIGNED NULL,
    created_at DATETIME         NOT NULL,
    PRIMARY KEY (match_id),
    KEY idx_cpu_match_game (game, level),
    KEY idx_cpu_match_user (user_id),
    CONSTRAINT fk_cpu_match_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE toon_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    peer      CHAR(12)         CHARACTER SET ascii NOT NULL, -- 端末どうしで使う番号。タブごとに違う
    seat      TINYINT UNSIGNED NOT NULL,                     -- 0・1 と 2・3 がそれぞれ味方
    weapon    VARCHAR(10)      CHARACTER SET ascii NOT NULL,
    look      TINYINT UNSIGNED NOT NULL,                     -- アバターの番号
    last_seen DATETIME         NOT NULL,
    hidden    TINYINT(1)       NOT NULL DEFAULT 0,           -- 画面を見ていない（対戦の通知を送る相手）
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_toon_player_seat (room_id, seat),
    KEY idx_toon_player_user (user_id),
    CONSTRAINT fk_toon_player_room FOREIGN KEY (room_id) REFERENCES toon_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_toon_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE toon_signal (
    signal_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id   INT UNSIGNED NOT NULL,
    from_user INT UNSIGNED NOT NULL,
    to_user   INT UNSIGNED NOT NULL,
    body      TEXT         NOT NULL,
    PRIMARY KEY (signal_id),
    KEY idx_toon_signal_to (room_id, to_user, signal_id),
    KEY idx_toon_signal_from (room_id, from_user),
    CONSTRAINT fk_toon_signal_from FOREIGN KEY (room_id, from_user) REFERENCES toon_player (room_id, user_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_toon_signal_to FOREIGN KEY (room_id, to_user) REFERENCES toon_player (room_id, user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  リバーシの対戦（reversi_vs.php。migrations/181）
--  reversi_room   … 部屋。state は対局の状態の JSON。version は state が変わるたびに増える
--  reversi_player … 部屋にいる2人（観戦者は行を持たない）
--  reversi_chat   … 部屋の中の発言（migrations/183）
-- ---------------------------------------------------------------------
CREATE TABLE reversi_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_reversi_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE reversi_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 待機の画面を見ていない（通知を送る相手）
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_reversi_player_seat (room_id, seat),
    KEY idx_reversi_player_user (user_id),
    CONSTRAINT fk_reversi_player_room FOREIGN KEY (room_id) REFERENCES reversi_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_reversi_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE reversi_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_reversi_chat_room (room_id, chat_id),
    KEY idx_reversi_chat_user (user_id),
    CONSTRAINT fk_reversi_chat_room FOREIGN KEY (room_id) REFERENCES reversi_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_reversi_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  ビリヤードの対戦（billiards_vs.php。migrations/196）
-- ---------------------------------------------------------------------
CREATE TABLE billiards_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      MEDIUMTEXT   NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (room_id),
    KEY idx_billiards_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE billiards_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 待機の画面を見ていない（通知を送る相手）
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_billiards_player_seat (room_id, seat),
    KEY idx_billiards_player_user (user_id),
    CONSTRAINT fk_billiards_player_room FOREIGN KEY (room_id) REFERENCES billiards_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_billiards_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE billiards_chat (
    chat_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    body       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL,
    PRIMARY KEY (chat_id),
    KEY idx_billiards_chat_room (room_id, chat_id),
    KEY idx_billiards_chat_user (user_id),
    CONSTRAINT fk_billiards_chat_room FOREIGN KEY (room_id) REFERENCES billiards_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_billiards_chat_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  たくさん稼げ！楽器屋バイト（gakkiya.php。migrations/185）
--  gakkiya_room   … 部屋。state は対戦の状態の JSON。version は state が変わるたびに増える
--  gakkiya_player … 部屋にいる人（CPU は行を持たない）。seat は 0〜3
--  gakkiya_signal … 端末どうしの接続情報と、直接つながらない人への中継
--  gakkiya_month  … 部員ごと・月ごとの1位の回数
-- ---------------------------------------------------------------------
CREATE TABLE gakkiya_room (
    room_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    version    INT UNSIGNED NOT NULL,
    phase      VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    watch_data TEXT         NULL,     -- 観戦者に見せる試合の状況（ホストが送る）
    watched_at DATETIME     NULL,     -- 観戦者が最後に見に来た時刻
    PRIMARY KEY (room_id),
    KEY idx_gakkiya_room_phase (phase, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_player (
    room_id   INT UNSIGNED     NOT NULL,
    user_id   INT UNSIGNED     NOT NULL,
    seat      TINYINT UNSIGNED NOT NULL,
    last_seen DATETIME         NOT NULL,
    hidden    BOOLEAN          NOT NULL DEFAULT FALSE, -- 画面を見ていない
    PRIMARY KEY (room_id, user_id),
    UNIQUE KEY uq_gakkiya_player_seat (room_id, seat),
    KEY idx_gakkiya_player_user (user_id),
    CONSTRAINT fk_gakkiya_player_room FOREIGN KEY (room_id) REFERENCES gakkiya_room (room_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_gakkiya_player_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_signal (
    room_id   INT UNSIGNED     NOT NULL,
    from_seat TINYINT UNSIGNED NOT NULL,
    to_seat   TINYINT UNSIGNED NOT NULL,
    kind      VARCHAR(4)       CHARACTER SET ascii NOT NULL, -- 'sdp' | 'data'
    rev       BIGINT UNSIGNED  NOT NULL,                     -- 書いた時刻（マイクロ秒）。書くたびに増える
    body      TEXT             NOT NULL,
    PRIMARY KEY (room_id, from_seat, to_seat, kind),
    KEY idx_gakkiya_signal_to (room_id, to_seat, rev),
    CONSTRAINT fk_gakkiya_signal_from FOREIGN KEY (room_id, from_seat) REFERENCES gakkiya_player (room_id, seat) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_gakkiya_signal_to FOREIGN KEY (room_id, to_seat) REFERENCES gakkiya_player (room_id, seat) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE gakkiya_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       INT UNSIGNED NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_gakkiya_month_score (month_start, score),
    CONSTRAINT fk_gakkiya_month_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  アビーカジノ（casino.php。migrations/186）
--  casino_account … 所持アビーと借金。最初に書き込むときに作る
--  casino_item    … 持ち物（1人1点ずつ）。worn は着けている持ち物（3つまで）
--  casino_month   … 部員ごと・月ごとのカジノのゲームの差し引き（マイナスあり）
--  casino_round   … ブラックジャックとハイ＆ローの進行中の勝負
-- ---------------------------------------------------------------------
CREATE TABLE casino_account (
    user_id    INT UNSIGNED    NOT NULL,
    cash       BIGINT UNSIGNED NOT NULL,
    debt       BIGINT UNSIGNED NOT NULL DEFAULT 0,
    bonus_on   DATE            NULL,             -- 毎日ボーナスを最後に受け取った日
    reward_on  DATE            NULL,             -- 使っていない
    reward_sum INT UNSIGNED    NOT NULL DEFAULT 0, -- 使っていない
    play_at    INT UNSIGNED    NOT NULL DEFAULT 0, -- 参加報酬を最後に付けた時刻（UNIX 秒）
    play_sum   INT UNSIGNED    NOT NULL DEFAULT 0, -- 使っていない
    updated_at DATETIME        NOT NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_casino_account_user FOREIGN KEY (user_id) REFERENCES user_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_item (
    user_id   INT UNSIGNED NOT NULL,
    item      VARCHAR(20)  CHARACTER SET ascii NOT NULL,
    worn      BOOLEAN      NOT NULL DEFAULT FALSE,
    bought_at DATETIME     NOT NULL,
    PRIMARY KEY (user_id, item),
    CONSTRAINT fk_casino_item_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_month (
    user_id     INT UNSIGNED NOT NULL,
    month_start DATE         NOT NULL,
    score       BIGINT       NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (user_id, month_start),
    KEY idx_casino_month_score (month_start, score),
    CONSTRAINT fk_casino_month_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE casino_round (
    user_id    INT UNSIGNED NOT NULL,
    game       VARCHAR(10)  CHARACTER SET ascii NOT NULL,
    state      TEXT         NOT NULL,
    updated_at DATETIME     NOT NULL,
    PRIMARY KEY (user_id, game),
    CONSTRAINT fk_casino_round_account FOREIGN KEY (user_id) REFERENCES casino_account (user_id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ゲーム1回にかかった時間（アビーの額を決める平均時間を見る。だれが遊んだかは持たない）
CREATE TABLE IF NOT EXISTS play_time (
    play_id    INT UNSIGNED      NOT NULL AUTO_INCREMENT,
    game       VARCHAR(10)       CHARACTER SET ascii NOT NULL,
    level      VARCHAR(10)       CHARACTER SET ascii NOT NULL DEFAULT '',
    seconds    SMALLINT UNSIGNED NOT NULL,
    created_at DATETIME          NOT NULL,
    PRIMARY KEY (play_id),
    KEY idx_play_time_game (game, level, play_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  face — アビーコレクションで作った顔（face.php。migrations/197_face.sql）
-- ---------------------------------------------------------------------
CREATE TABLE face (
    face_id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED  NOT NULL,                  -- 作った人
    member_id  INT UNSIGNED  NULL,                      -- 描かれたメンバー。メンバー以外は NULL
    name       VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL, -- メンバー以外の名前
    nickname   VARCHAR(20) NULL,
    parts      VARCHAR(2500) CHARACTER SET ascii NOT NULL, -- 整数だけの JSON（lib/face.php の FACE_FIELDS）
    is_private BOOLEAN       NOT NULL DEFAULT FALSE,    -- 1 = 作った人にだけ返す
    created_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (face_id),
    KEY idx_face_user (user_id, face_id),
    KEY idx_face_member (member_id, face_id),
    KEY idx_face_public (is_private, member_id, name, face_id),
    KEY idx_face_name (name, face_id),
    CONSTRAINT fk_face_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    -- ON UPDATE CASCADE は付けない（付けた列は下の CHECK に使えない）
    CONSTRAINT fk_face_member FOREIGN KEY (member_id) REFERENCES member (member_id)
        ON DELETE CASCADE,
    CONSTRAINT chk_face_person CHECK ((member_id IS NULL) <> (name IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  instrument_favorite — 楽器シミュレーターのお気に入り（migrations/200_instrument_favorite.sql）
--    parts は整数だけの JSON（lib/instrument_favorite.php）。同じ組み合わせは主キーで1行だけ
-- ---------------------------------------------------------------------
CREATE TABLE instrument_favorite (
    user_id    INT UNSIGNED NOT NULL,
    kind       CHAR(2)      CHARACTER SET ascii NOT NULL,
    parts      VARCHAR(1000) CHARACTER SET ascii NOT NULL,
    memo       VARCHAR(100) NOT NULL DEFAULT '',
    exhibited_at DATETIME   NULL DEFAULT NULL,      -- 「ギャラリー」に公開した日時（migrations/202_instrument_exhibit.sql）
    stickers   TEXT         CHARACTER SET ascii NULL DEFAULT NULL, -- 貼ったステッカーの JSON（migrations/204_instrument_favorite_stickers.sql）
    owner_user_id INT UNSIGNED NULL DEFAULT NULL,   -- 使っていない（migrations/209_instrument_favorite_owner.sql）
    owner_member_id INT UNSIGNED NULL DEFAULT NULL, -- 所有者のメンバー（migrations/210_instrument_favorite_owner_member.sql）
    owner_name VARCHAR(50) NULL DEFAULT NULL,        -- サークル外の所有者の名前。この2つが NULL なら制作者
    show_maker TINYINT(1) NOT NULL DEFAULT 1,        -- 0 = ギャラリーで制作者の名前を出さない
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, kind, parts),
    KEY idx_instrument_favorite_exhibited (exhibited_at),
    KEY idx_instrument_favorite_owner (owner_user_id),
    KEY idx_instrument_favorite_owner_member (owner_member_id),
    CONSTRAINT fk_instrument_favorite_owner_member FOREIGN KEY (owner_member_id) REFERENCES member (member_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_instrument_favorite_owner FOREIGN KEY (owner_user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_instrument_favorite_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  instrument_sticker — 楽器シミュレーターに部員が追加したステッカー（migrations/203_instrument_sticker.sql）
--    画像は storage/stickers/ に置く（lib/instrument_sticker.php）
-- ---------------------------------------------------------------------
CREATE TABLE instrument_sticker (
    sticker_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id    INT UNSIGNED NOT NULL,
    file_name  CHAR(21)     CHARACTER SET ascii NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sticker_id),
    KEY idx_instrument_sticker_user (user_id),
    CONSTRAINT fk_instrument_sticker_user FOREIGN KEY (user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ===== 写真当てクイズ（quiz.php・quiz_play.php） =====
CREATE TABLE quiz (
    quiz_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code         CHAR(6)      NOT NULL,                 -- 参加コード
    host_user_id INT UNSIGNED NOT NULL,
    title        VARCHAR(50)  NOT NULL,
    time_limit   SMALLINT UNSIGNED NOT NULL DEFAULT 30, -- 1問の秒数
    phase        ENUM('lobby','question','end') NOT NULL DEFAULT 'lobby',
    photo_id     INT UNSIGNED DEFAULT NULL,             -- 出題中の写真
    mode         ENUM('normal','buzz') NOT NULL DEFAULT 'normal', -- 出題中の問題の形式（buzz = 早押し）
    start_ms     BIGINT       NOT NULL DEFAULT 0,
    end_ms       BIGINT       NOT NULL DEFAULT 0,
    show_answers SMALLINT UNSIGNED NOT NULL DEFAULT 0,  -- 回答を発表した班（n班 = 2^(n-1) の足し算）
    show_correct TINYINT(1)   NOT NULL DEFAULT 0,       -- 正解を発表
    played_at    DATETIME     DEFAULT NULL,             -- 最後に出題した日時（自動削除の起点）
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (quiz_id),
    UNIQUE KEY uq_quiz_code (code),
    CONSTRAINT fk_quiz_host FOREIGN KEY (host_user_id) REFERENCES user_account (user_id)
        ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE quiz_photo (
    photo_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    quiz_id   INT UNSIGNED NOT NULL,
    file_name CHAR(36)     NOT NULL,
    answer    VARCHAR(100) NOT NULL DEFAULT '',
    played    TINYINT(1)   NOT NULL DEFAULT 0,          -- 出題済み
    PRIMARY KEY (photo_id),
    UNIQUE KEY uq_quiz_photo (quiz_id, photo_id),
    CONSTRAINT fk_quiz_photo_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE quiz_team (
    quiz_id INT UNSIGNED     NOT NULL,
    team_no TINYINT UNSIGNED NOT NULL,
    ready   TINYINT(1)       NOT NULL DEFAULT 0,        -- 準備OK
    PRIMARY KEY (quiz_id, team_no),
    CONSTRAINT fk_quiz_team_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 参加している端末。ログインしないので、端末ごとの合言葉のハッシュで見分ける
CREATE TABLE quiz_player (
    quiz_id    INT UNSIGNED      NOT NULL,
    token_hash CHAR(64)          NOT NULL,
    team_no    TINYINT UNSIGNED  NOT NULL,
    loaded     SMALLINT UNSIGNED NOT NULL DEFAULT 0,    -- 受け取った写真の枚数
    last_seen  DATETIME          NOT NULL,
    PRIMARY KEY (quiz_id, token_hash),
    KEY idx_quiz_player_token (token_hash),
    CONSTRAINT fk_quiz_player_team FOREIGN KEY (quiz_id, team_no) REFERENCES quiz_team (quiz_id, team_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 回答。端末ごとに持つ（打っている間もほかの端末を止めない）
--   n = 0 … 打っている途中の内容（通常の問題では、班で最後に打った内容が班の回答）
--   n >= 1 … 早押しで送信した回答（班で最も早いものが班の回答。2つ目以降も残す）
CREATE TABLE quiz_answer (
    quiz_id    INT UNSIGNED     NOT NULL,
    photo_id   INT UNSIGNED     NOT NULL,
    team_no    TINYINT UNSIGNED NOT NULL,
    token_hash CHAR(64)         NOT NULL,
    n          TINYINT UNSIGNED NOT NULL,
    body       VARCHAR(100)     NOT NULL,
    at_ms      BIGINT           NOT NULL,
    PRIMARY KEY (quiz_id, photo_id, team_no, token_hash, n),
    CONSTRAINT fk_quiz_answer_photo FOREIGN KEY (quiz_id, photo_id) REFERENCES quiz_photo (quiz_id, photo_id) ON DELETE CASCADE,
    CONSTRAINT fk_quiz_answer_team FOREIGN KEY (quiz_id, team_no) REFERENCES quiz_team (quiz_id, team_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
--  白本（migrations/208 に説明）
-- ---------------------------------------------------------------------
CREATE TABLE shirohon (
    special_id INT UNSIGNED NOT NULL,
    published  TINYINT(1)   NOT NULL DEFAULT 0,          -- 1 = 確認が済み、見られる人に出す
    PRIMARY KEY (special_id),
    CONSTRAINT fk_shirohon_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE shirohon_page (
    special_id INT UNSIGNED      NOT NULL,
    page_no    SMALLINT UNSIGNED NOT NULL,
    kind       ENUM('profile', 'ranking', 'other') NOT NULL DEFAULT 'other',
    name       VARCHAR(50)       NOT NULL DEFAULT '',    -- 自己紹介の本人の名前（読み取った、または直した文字）
    member_id  INT UNSIGNED      NULL,                   -- name に当たるメンバー。NULL = 当たる人がいない
    read_name  VARCHAR(50)       NOT NULL DEFAULT '',    -- 自動で補完したときの、読み取ったままの名前
    file_name  VARCHAR(40)       NOT NULL,               -- ページの画像（storage/live_images/）
    pdf_name   VARCHAR(40)       NULL,                   -- そのページだけの PDF。大きすぎるときは NULL
    PRIMARY KEY (special_id, page_no),
    KEY idx_shirohon_page_member (member_id),
    CONSTRAINT fk_shirohon_page_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_page_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE shirohon_rank (
    special_id INT UNSIGNED      NOT NULL,
    page_no    SMALLINT UNSIGNED NOT NULL,
    category   VARCHAR(40)       NOT NULL,
    rank_no    TINYINT UNSIGNED  NOT NULL,
    name       VARCHAR(50)       NOT NULL,
    member_id  INT UNSIGNED      NULL,
    read_name  VARCHAR(50)       NOT NULL DEFAULT '',    -- 自動で補完したときの、読み取ったままの名前
    PRIMARY KEY (special_id, page_no, category, name),
    KEY idx_shirohon_rank_member (member_id),
    CONSTRAINT fk_shirohon_rank_special FOREIGN KEY (special_id) REFERENCES special_content (special_id) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_rank_page FOREIGN KEY (special_id, page_no) REFERENCES shirohon_page (special_id, page_no) ON DELETE CASCADE,
    CONSTRAINT fk_shirohon_rank_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 自分のメンバーページに白本を出さない人
CREATE TABLE shirohon_hide (
    member_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (member_id),
    CONSTRAINT fk_shirohon_hide_member FOREIGN KEY (member_id) REFERENCES member (member_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
