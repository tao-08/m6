<?php
/**
 * 設定ファイルのひな形。
 * このファイルを config.php という名前でコピーして、自分の環境に合わせて書き換える。
 * config.php はパスワードが入るので git に入れない（.gitignore 済み）。
 *
 * ローカル（XAMPP）と本番サーバーの設定を1つのファイルに書いておけるので、
 * ローカルで動いている config.php をそのまま本番にアップロードしてよい。
 *
 *   common     … どの環境でも同じ値
 *   local      … ローカル（XAMPP）用。common を上書きする
 *   production … 本番サーバー用。common を上書きする
 *
 * どちらを使うかは lib/bootstrap.php の app_env() が決める。
 *   - サーバーの環境変数 APP_ENV が 'local' / 'production' ならそれ
 *   - 無ければ Windows なら local、それ以外（レンタルサーバーなど）は production
 */
return [
    'common' => [
        // 新規登録に必要な招待コード（合言葉）の初期値。'' なら誰でも登録できる
        //   管理者が「ユーザー管理」（users.php）で変えたら、そっち（DB の app_setting）が優先される
        // サークルの LINE などで共有しておくと、外部の人がメンバーの実名を見られなくなる
        'invite_code' => '',
        'backup_token' => '', // DB バックアップの合言葉（32文字以上の乱数。GitHub の Secrets「BACKUP_TOKEN」と同じ値。空ならバックアップは使えない）
        // ライブ動画のフォーム（バンドページの「動画を送る」）。送られた動画は GitHub Actions が YouTube に上げて MP3 にする（scripts/yt_pipeline.py・手順は README の「ライブ動画の自動アップロード」）
        //   form_url   … フォームの「事前入力したリンクを取得」で出る URL の ? より前（https://docs.google.com/forms/d/e/…/viewform）
        //   band_entry … 同じリンクにある、バンドの質問の entry.数字
        //   title_entry … 同じリンクにある、動画タイトルの質問の entry.数字（空ならタイトルを入れておかない）
        //   desc_entry  … 同じリンクにある、概要欄の質問の entry.数字（空ならセトリを入れておかない）
        //   token      … api_yt_upload.php の合言葉（32文字以上の乱数。GitHub の Secrets「YT_UPLOAD_TOKEN」と同じ値。空なら API は使えない）
        //   form_url か band_entry が空ならリンクを出さない
        'yt_upload' => [
            'form_url'   => '',
            'band_entry' => '',
            'title_entry' => '',
            'desc_entry' => '',
            'token'      => '',
        ],
        // true: 管理者が1人もいないとき、新規登録した人を管理者にする
        'first_user_is_admin' => true,
        // 好きなアルバムの検索に使う Spotify のキー（https://developer.spotify.com/dashboard でアプリを作ると出る）
        //   空なら iTunes で検索する（キー不要。ただし邦楽のアルバム名がローマ字のことがある）
        //   ※ client_secret はパスワードと同じ。人に見せない・git に入れない
        'spotify' => [
            'client_id'     => '',
            'client_secret' => '',
            // セトリの「プレイリストから取り込む」で Spotify にログインするときの戻り先。ダッシュボードの Redirect URIs に同じ文字列を登録する
            //   空なら https://このサイトのドメイン/spotify_callback
            'redirect_uri'  => '',
        ],
        // 管理者限定の歌詞フレーズ検索に使う Gemini API キー（Google AI Studio で取得）
        //   Gemini + Google Search groundingで歌詞フレーズから曲候補を推定する
        //   ※ API キーは秘密情報なので config.php のみに設定し、GitHub には登録しない
        'gemini' => [
            'api_key' => '',
            'lyrics_search_model' => 'gemini-3.8-flash',
        ],
        // ライブのプレイリストの動画をバンドに割り当てる（live_youtube.php）のに使う YouTube Data API v3 のキー
        //   Google Cloud Console でプロジェクトを作り、YouTube Data API v3 を有効にして「APIキー」を作ると出る
        //   キーの「APIの制限」は YouTube Data API v3 だけにしておく。空なら割り当て機能だけ使えない
        //   ※ パスワードと同じ。人に見せない・git に入れない
        'youtube' => [
            'api_key' => '',
        ],
        // スタジオ一覧の地図（studio_list.php）に使う Maps JavaScript API のキー。ブラウザに見えるので、ほかのキーとは分ける
        //   キーの制限: 「ウェブサイト」に本番のドメイン（例 https://abbey.online/*）、「APIの制限」は Maps JavaScript API だけ
        //   空なら一覧に地図を出さない
        'maps' => [
            'api_key' => '',
        ],
        // YouTube のライブ動画から演奏曲を自動検出する ACRCloud（File Scanning）の設定
        //   ACRCloud のコンソールで、スコープ filescanning（と read-metadata）のトークンを作ると出る
        //   container_id は scripts/acr_poc.php が最初に作って表示する。そのあとここに入れる
        //   ※ パスワードと同じ。人に見せない・git に入れない
        'acrcloud' => [
            'access_token' => '',
            'container_id' => '',
            'region'       => 'ap-southeast-1',
        ],
        // 日程調整の交通費・移動時間（電車の経路と運賃）に使う NAVITIME Route(totalnavi) の RapidAPI キー
        //   https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi で Basic（無料・月500回）に登録すると出る「X-RapidAPI-Key」
        //   空なら交通費は出さない（移動時間は直線距離の見積もりのまま）
        //   ※ パスワードと同じ。人に見せない・git に入れない
        'navitime' => [
            'api_key' => '',
        ],
        // おすすめ飲食店（eat.php）の「お店を探す」に使う Google の Places API (New) のキー
        //   上の YouTube と同じプロジェクトで「Places API (New)」も有効にし、キーの「APIの制限」に足せば、
        //   ここは空のままで drive.api_key → youtube.api_key の順に使われる。別のキーにしたいときだけ入れる
        //   ※ サーバーから呼ぶので、キーの「アプリケーションの制限」に「ウェブサイト（HTTP リファラー）」は付けない
        //   ※ パスワードと同じ。人に見せない・git に入れない
        'places' => [
            'api_key' => '',
        ],
        // ドライブのフォルダのファイルをバンドに割り当てる（live_drive.php）のに使う Google Drive API のキー
        //   上の YouTube と同じプロジェクトで「Google Drive API」も有効にし、キーの「APIの制限」に Drive API を足せば、
        //   ここは空のままで youtube.api_key が使われる。別のキーにしたいときだけ入れる
        //   ※ キーで読めるのは共有が「リンクを知っている全員」のフォルダだけ
        'drive' => [
            'api_key' => '',
        ],

        // 曲ページの「検索」（tab.php）で U-FRET・楽器.me のページを探す Tavily のキー（https://tavily.com で無料登録。月1,000回まで無料）
        //   空なら AI 検索だけになる
        //   ※ パスワードと同じ。人に見せない・git に入れない
        'tavily' => [
            'api_key' => '',
        ],

        // タイムテーブル・名簿の「画像」を AI（Claude）で読み取る（import.php）のに使う Anthropic の API キー
        //   https://console.anthropic.com で作る。Console の「Limits」で月の利用上限を必ず設定しておく
        //   空なら画像の読み取りだけ使えない（CSV / Excel / PDF はそのまま使える）
        //   ※ パスワードと同じ。人に見せない・git に入れない
        //   ※ 画像はAnthropic のサーバーに送られる（名簿なら部員の実名も）。サークルで了承を取ってから使う
        'anthropic' => [
            'api_key' => '',
            'model'   => 'claude-opus-5-5', // 1回 10円前後。安くしたいなら 'claude-sonnet-5-5'（約6円）/ 'claude-haiku-5-5'（1円未満）。精度は実物で比べて決める
        ],
        // TAB の BPM を AI が推定する（tab.php の ✨ボタン）のモデル。省略すると 'claude-sonnet-5-5'。上の anthropic.api_key を共用する
        //   anthropic に 'sched_photo_model' => 'claude-sonnet-5-5' を足すと、マイスケジュールの画像読込のモデルを変えられる（既定は Haiku）
        //   anthropic に 'bpm_model' =>'claude-haiku-5-5'（安い・精度は劣る）/ 'claude-opus-5-5'（高い・マイナーな曲に強い）を足すと変えられる
        // lrc.red の歌詞フレーズ検索APIにアプリ名・URL・連絡先を通知するための連絡先メールアドレス
        //   lrc.red のAPI利用条件に従って設定する。config.php のみに設定し、GitHubには登録しない
        'lyrics_search' => [
            'contact_email' => '',
        ],
        // 問い合わせ（contact.php）のメールの差出人。サイトと同じドメインのアドレスにする
        //   （違うドメインだと迷惑メール扱いされやすい）。空ならメールは送らず、サイトの中に残すだけ
        'mail_from' => '',
        // プッシュ通知（lib/push.php）の VAPID 鍵。空 or vendor/ が無ければ、プッシュ通知の機能だけ休む
        //   鍵の作り方: php -r '$k=openssl_pkey_new(["private_key_type"=>OPENSSL_KEYTYPE_EC,"curve_name"=>"prime256v1"]);$d=openssl_pkey_get_details($k)["ec"];$b=fn($s)=>rtrim(strtr(base64_encode($s),"+/","-_"),"=");echo $b("\x04".$d["x"].$d["y"]),"\n",$b($d["d"]),"\n";'
        //   （1行目 = public_key、2行目 = private_key）。private_key はパスワードと同じ。人に見せない・git に入れない
        //   ※ public_key を変えると、登録済みの端末はすべて無効になる
        'push' => [
            'public_key'  => '',
            'private_key' => '',
            'subject'     => 'mailto:', // 連絡先のメールアドレス（例: mailto:contact@example.com）
        ],
        // スタ連の日程調整（sched_me.php）の「カレンダー連携」で、部員の iCal の URL を暗号化して DB に入れる鍵（32バイトを base64 にしたもの）
        //   作り方: php -r 'echo base64_encode(random_bytes(32)), "\n";'
        //   空なら、カレンダー連携だけ使えない（時間割・NG の手入力は使える）。vendor/ に sabre/vobject も要る（composer.json）
        //   ※ パスワードと同じ。人に見せない・git に入れない。変えると、登録済みの URL が全部読めなくなる（各自で登録し直し）
        'sched' => [
            'ical_key' => '',
        ],
        // マイスケジュールの「Google で連携」（lib/sched_google.php）に使う OAuth クライアント。Google カレンダーの予定を読み込み、決定した練習をカレンダーに入れる
        //   作り方: Google Cloud Console → API とサービス
        //     1. 「ライブラリ」で Google Calendar API を有効にする
        //     2. 「OAuth 同意画面」を作る（ユーザーの種類は「外部」。公開ステータスは「本番環境」にする。「テスト」のままだと7日で連携が切れる）
        //        スコープは calendar.events と calendar.calendarlist.readonly の2つだけ
        //     3. 「認証情報」→ OAuth クライアント ID（種類は「ウェブ アプリケーション」）を作る
        //        「承認済みのリダイレクト URI」に APP_URL + sched_google（例: https://abbeyroad.online/sched_google）を入れる
        //   Google の審査を受けなくても使えるが、ユーザーは100人まで・連携のとき「確認されていないアプリ」の警告が出る
        //   どちらかが空、または上の sched.ical_key（トークンの暗号化に使う）が無ければ、Google 連携だけ使えない（iCal の URL の取り込みは使える）
        //   ※ client_secret はパスワードと同じ。人に見せない・git に入れない
        'google_oauth' => [
            'client_id'     => '',
            'client_secret' => '',
        ],
        // true: エラーの詳細を画面に出す（開発中だけ）
        'debug' => false,
    ],

    'local' => [
        'db' => [
            // v3 専用の DB（schema.sql を流したもの）
            'dsn'  => 'mysql:host=127.0.0.1;dbname=abbey_v3;charset=utf8mb4',
            'user' => 'root',
            'pass' => '',   // XAMPP の初期状態は root / パスワードなし
        ],
        'debug' => true,
    ],

    'production' => [
        'db' => [
            // レンタルサーバーの管理画面に出ている「ホスト名・DB名・ユーザー名・パスワード」を入れる
            'dsn'  => 'mysql:host=localhost;dbname=abbey_v3;charset=utf8mb4',
            'user' => '',
            'pass' => '',
        ],
        // 本番では必ず false（エラーの詳細からテーブル名やファイルの場所が見えてしまう）
        'debug' => false,
        // 本番では false（管理者が0人になったとき、次に登録した人が管理者になってしまわないように）
        'first_user_is_admin' => false,
    ],
];
