<?php
/**
 * =====================================================================
 *  bootstrap.php — 全ページの最初に require する「土台」
 * =====================================================================
 *  ここでやっていること
 *    1. 文字コード・タイムゾーンの設定
 *    2. config.php（DB接続情報など）の読み込み
 *    3. セッション開始（ログイン状態を覚えておく仕組み）
 *    4. DB接続を返す db()
 *    5. XSS対策の h()、CSRF対策の csrf_*()、ログイン判定の require_login() など
 *
 *  各ページはこう書くだけで準備完了になる:
 *      require __DIR__ . '/lib/bootstrap.php';
 *      $user = require_login();
 * =====================================================================
 */
declare(strict_types=1); // 型を厳しくチェックする（"1" と 1 をうっかり混ぜるバグを防ぐ）

mb_internal_encoding('UTF-8');          // mb_ 系関数の既定の文字コード
date_default_timezone_set('Asia/Tokyo'); // date() を日本時間にする

const APP_NAME = 'AbbeyRoad.online';
/** 本番の URL（最後は /）。SNS のカード（OGP）の画像は絶対 URL が必要なので使う。Host ヘッダーは信用しない（app_env() の説明と同じ理由） */
const APP_URL = 'https://abbeyroad.online/';
/** SNS のカードに出す説明文 */
const APP_DESCRIPTION = 'アビーロードのライブデータベース';

/**
 * いま動いている環境の名前（'local' か 'production'）を返す。
 *
 *   1. サーバーの環境変数 APP_ENV が 'local' / 'production' ならそれを使う
 *   2. 無ければ OS で決める: Windows（XAMPP）なら local、それ以外は production
 *
 * $_SERVER['HTTP_HOST'] は使わない。Host ヘッダーはブラウザが送ってくる値なので、
 * 本番に「Host: localhost」と送られると local 用の設定（debug ON など）に切り替わってしまう。
 * 迷ったときは安全側の production に倒す。
 */
function app_env(): string
{
    $env = getenv('APP_ENV');
    if ($env === 'local' || $env === 'production') {
        return $env;
    }
    return PHP_OS_FAMILY === 'Windows' ? 'local' : 'production';
}

/**
 * config.php の値を取り出す。
 *   config()          → 配列まるごと
 *   config('db')      → ['dsn' => ..., 'user' => ..., 'pass' => ...]
 *
 * config.php に 'local' / 'production' の塊があれば、
 * 'common' の値に「いまの環境の塊」を上書きしたものを使う。
 * （塊が無い昔の書き方の config.php もそのまま使える）
 *
 * static 変数を使って「最初の1回だけファイルを読む」ようにしている。
 * （static 変数は関数を抜けても値が残る）
 */
function config(?string $key = null): mixed
{
    static $config = null;
    if ($config === null) {
        $path = __DIR__ . '/../config.php';
        if (!is_file($path)) {
            error_log('config.php がありません。config.sample.php をコピーして作成してください。');
            error_page(500);
        }
        $raw = require $path; // config.php は return [...] しているので、その配列が入る
        if (isset($raw['local']) || isset($raw['production'])) {
            $env = app_env();
            if (!isset($raw[$env])) {
                error_log("config.php に '{$env}' の設定がありません。");
                error_page(500);
            }
            // 'db' の中の 'pass' だけ上書き、のような入れ子の上書きもできるように _recursive を使う
            $config = array_replace_recursive($raw['common'] ?? [], $raw[$env]);
        } else {
            $config = $raw;
        }
    }
    return $key === null ? $config : ($config[$key] ?? null);
}

// 本番でエラー内容を画面に出すと、DBのテーブル名などが見えてしまうので debug のときだけ表示
ini_set('display_errors', config('debug') ? '1' : '0');
error_reporting(E_ALL);

// PHP の中で落ちた 500 は Apache の ErrorDocument が出ない（真っ白になる）ので、ここでエラーページを出す
if (!config('debug')) {
    set_exception_handler(static function (Throwable $e): void {
        error_log((string)$e);
        while (ob_get_level() > 0) { ob_end_clean(); }
        // 管理者だけ「詳細」を開ける（セッションだけで判定。DB が落ちていても見られるように）
        error_page(500, '', is_admin()
            ? get_class($e) . ': ' . $e->getMessage() . "
" . $e->getFile() . ':' . $e->getLine() . "

" . $e->getTraceAsString()
            : '');
    });
    register_shutdown_function(static function (): void {
        $err = error_get_last();
        if ($err !== null && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
            while (ob_get_level() > 0) { ob_end_clean(); }
            error_page(500, '', is_admin() ? $err['message'] . "
" . $err['file'] . ':' . $err['line'] : '');
        }
    });
}

/* ---------------------------------------------------------------------
 * セッション開始
 *   httponly: JavaScript から Cookie を読めなくする（XSS されてもセッションを盗まれにくい）
 *   samesite: 他サイトからのリクエストに Cookie を付けにくくする（CSRF の軽減）
 *   secure  : https のときだけ Cookie を送る
 * ------------------------------------------------------------------- */
/*
 * ログインしたままでいられる日数（最後にサイトを開いてから）。
 *   これを書かないと PHP の初期設定のままで、Cookie は「ブラウザを閉じたら消える」、サーバー側は「24分さわらないと消えることがある」。
 *   スマホでブラウザのアプリをスワイプで消すだけでログアウトしてしまう。
 *   長くするほど楽だが、スマホをなくしたときに拾った人に見られる期間も長くなる
 */
const SESSION_DAYS = 60;

// APP_NO_SESSION … ページの先頭で define すると、セッションを始めない（カレンダーアプリが自動で読みに来る sched_feed.php 用。
//   Cookie を持たない相手に、毎回セッションのファイルと Set-Cookie を作らないため）
if (!defined('APP_NO_SESSION') && session_status() !== PHP_SESSION_ACTIVE) {
    // strict_mode: サーバーが発行していないセッションID（攻撃者が用意したもの）を受け付けない
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1'); // URL の ?PHPSESSID=… では受け付けない（URL ごと漏れると乗っ取られる）
    // サーバー側: SESSION_DAYS 日さわられなかったセッションだけ消す
    ini_set('session.gc_maxlifetime', (string)(SESSION_DAYS * 86400));
    // 保存場所をこのサイト専用にする。共用のフォルダのままだと、同じサーバーの別のサイト（もっと短い設定）の掃除で
    // こちらのセッションまで消されてしまう。storage/ は .htaccess で外から見えないようにしてある
    $sessionDir = __DIR__ . '/../storage/sessions';
    if (is_dir($sessionDir) || @mkdir($sessionDir, 0700, true)) {
        session_save_path($sessionDir);
        ini_set('session.gc_probability', '1'); // 専用の場所は誰も掃除してくれないので、PHP に掃除させる（1000回に1回くらい）
        ini_set('session.gc_divisor', '1000');
    }
    $cookie = [
        'lifetime' => SESSION_DAYS * 86400, // ブラウザを閉じても消えない
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    ];
    session_set_cookie_params($cookie);
    session_start();
    // PHP は Cookie の期限を「作ったとき」にしか送らない → 開くたびに送り直して、期限を「最後に開いてから60日」にする
    if (!empty($_SESSION['user']) && !headers_sent()) {
        setcookie(session_name(), session_id(), ['expires' => time() + $cookie['lifetime']] + array_diff_key($cookie, ['lifetime' => 0]));
    }
}

/* ---------------------------------------------------------------------
 * セキュリティのヘッダー（全ページ共通。ブラウザに「こう守って」と伝える）
 *   nosniff           : 画像や CSV を HTML / JS と勘違いして実行させない
 *   frame-ancestors   : 他のサイトの <iframe> の中に表示させない（透明な枠を重ねてボタンを押させるクリックジャッキング対策）
 *   form-action 'self': フォームの送り先をこのサイトだけにする（XSS で偽のフォームを仕込まれても外へ送れない）
 *     例外は accounts.google.com だけ。「Google で連携」（sched_google.php）はフォームを送った後に Google の許可画面へ移動する。
 *     ブラウザは移動先も form-action で確かめるので、無いと止められる（Google のログイン画面へ送っても、攻撃者には何も届かない）
 *   Referrer-Policy   : 外のサイト（Spotify・YouTube など）へ移るとき、こちらの URL（member?id=… など）を渡さない。渡すのはドメインだけ
 *   X-Robots-Tag      : 検索エンジンに載せない（ログイン画面も含めて。サークル内向けのサイトなので）
 *   HSTS              : 一度 https で来たブラウザは、次から必ず https で来る（途中で http に書き換えられる攻撃を防ぐ）
 * ------------------------------------------------------------------- */
if (!headers_sent()) {
    header_remove('X-Powered-By'); // 「PHP/8.2.12」とバージョンを教えない（古いバージョンの弱点を狙われる手がかりになる）
    header('X-Content-Type-Options: nosniff');
    // iframe に入れられるのは同じサイトからだけ（シャッフル再生の外枠 player.php がサイトを中に入れる。ほかのサイトからは今までどおり入れられない）
    header('X-Frame-Options: SAMEORIGIN'); // frame-ancestors を知らない古いブラウザ用
    header("Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'; form-action 'self' https://accounts.google.com; object-src 'none'");
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
    header('X-Robots-Tag: noindex, nofollow');
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        header('Strict-Transport-Security: max-age=31536000');
    }
    // ログイン中のページはブラウザに保存させない（共用 PC でログアウトしたあと「戻る」で名前などが見えないように）
    if (!empty($_SESSION['user'])) {
        header('Cache-Control: private, no-store');
    }
}

/**
 * DB接続（PDO）を返す。何回呼んでも接続は1本だけ（static で使い回す）。
 *
 *   ERRMODE_EXCEPTION   : SQL エラー時に例外を投げる（エラーを見逃さない）
 *   FETCH_ASSOC         : fetch() の結果を ['列名' => 値] の形にする
 *   EMULATE_PREPARES=false : プリペアドステートメントを MySQL 側で本当に使う
 *                         （値が SQL 文に埋め込まれないので SQL インジェクションに強い）
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $c = config('db');
        $pdo = new PDO($c['dsn'], $c['user'], $c['pass'], [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
    return $pdo;
}

/**
 * XSS対策。HTML に値を出すときは「必ず」これを通す。
 *   <script> → &lt;script&gt; に変換されるので、ブラウザがタグとして解釈しなくなる。
 *   ENT_QUOTES で ' と " も変換するので、value="..." の中に出しても安全。
 */
function h(mixed $value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES, 'UTF-8');
}

// 本文用: エスケープ後に http(s):// のURLだけをリンク化して改行を <br> に（XSS対策のため必ず先に h() する）
function linkify_body(mixed $text): string
{
    $html = h($text);
    $html = preg_replace_callback(
        '~https?://[^\s<>　]+~u',
        static function (array $m): string {
            $url = $m[0];
            $tail = '';
            // 末尾の句読点・閉じ括弧・エスケープ済み引用符はリンクに含めない
            while (preg_match('~(?:&quot;|&#039;|&gt;|[.,;:!?)\]」』）、。])$~u', $url, $t)) {
                $url = substr($url, 0, -strlen($t[0]));
                $tail = $t[0] . $tail;
            }
            if (!preg_match('~^https?://[^/\s]+~', $url)) {
                return $m[0];
            }
            return '<a href="' . $url . '" target="_blank" rel="noopener noreferrer nofollow">' . $url . '</a>' . $tail;
        },
        $html
    );
    return nl2br($html);
}

/**
 * お知らせの本文を HTML にする。1行目だけ [[リンク先|文字]] をリンクにできる（コメント通知用。lib/comments.php）。
 *   先に h() で全部エスケープしてから置き換える。リンク先はサイト内の「ページ名?id=数字#c数字」の形だけ（それ以外は文字のまま）。
 *   2行目から先（コメント本文など）は、[[ ]] を書かれてもリンクにしない
 */
function notice_body_html(string $body): string
{
    [$first, $rest] = array_pad(explode("\n", $body, 2), 2, null);
    $html = preg_replace_callback(
        '/\[\[([a-z_]+(?:\?id=\d+)?(?:#c\d+)?)\|([^\]]+)\]\]/u',
        static fn(array $m) => '<a href="' . $m[1] . '">' . $m[2] . '</a>',
        h($first)
    );
    return $rest === null ? $html : $html . '<br>' . nl2br(h($rest));
}

/**
 * 編集フォームに付ける「未保存のまま離れたら警告」の目印（assets/app_form.js の setupUnsavedGuard）。
 *   POST で画面が出ている = 送信したがエラーで戻ってきた（成功なら redirect している）。
 *   入力はまだ保存されていないので、何も触っていなくても「変更あり」として扱う（data-unsaved="posted"）。
 */
function unsaved_attr(): string
{
    return is_post() ? ' data-unsaved="posted"' : ' data-unsaved';
}

/**
 * assets/ の CSS・JS の URL（?v= にファイルの更新時刻を付ける）。
 *   ブラウザやサーバーのキャッシュは URL ごとに持つので、ファイルを更新すると ?v= が変わり、必ず最新を取りに行く。
 *   以前は ?v=384 のように手で数字を上げていたが、一度でも本番に出した数字を使い回すと、
 *   サーバー側が古い内容を返し続けた（追随ボタンが効かなかった原因）。手で上げなくてよい
 */
function asset_url(string $path): string
{
    $mtime = @filemtime(__DIR__ . '/../' . $path);
    return h($path . '?v=' . ($mtime !== false ? $mtime : 0));
}

/**
 * Google Fonts の Material Symbols のアイコンを出す。icon('edit') → ✎ の代わりの鉛筆。
 *   アイコン名の一覧: https://fonts.google.com/icons
 *   アイコン名を文字として書くと、フォントが絵に置き換えてくれる（リガチャ）。
 *   aria-hidden: 読み上げで「edit」と英単語が読まれないようにする。意味はボタンの文字や aria-label で伝える。
 *   $class で大きさなどを足せる（例: icon('star', 'icon--fill')）
 */
function icon(string $name, string $class = ''): string
{
    return '<span class="icon' . ($class !== '' ? ' ' . h($class) : '') . '" aria-hidden="true">' . h($name) . '</span>';
}

/**
 * 表の行の編集（スマホ用）。PC は表の中でそのまま編集し、スマホは行を短くして右端の ✎ から下のシートで編集する
 *   表には .table--rowedit を付け、PC だけの列・欄に .only-wide、スマホだけのものに .only-narrow を付ける（app.css）
 *   row_edit_button … 行の右端の ✎。押すと id のシート（<dialog>）を開く（app_ui.js の setupSheets）
 *   sheet_open / sheet_close … シートの外枠。間に編集のフォームを置く。閉じるのは ✕・Esc・背景のクリック
 *     $center = true にすると、スマホでも下からではなく画面の中央に開くモーダルになる（幅が要る表・差分など。長ければ中でスクロール）
 *     開くのは [data-sheet-open="id"] のボタン、または JS の openSheet(id)（app_ui.js）
 */
function row_edit_button(string $sheetId, string $name): string
{
    return '<button class="btn-move btn-row-edit" type="button" data-sheet-open="' . h($sheetId) . '"'
        . ' aria-label="「' . h($name) . '」を編集" title="編集">' . icon('edit') . '</button>';
}

function sheet_open(string $sheetId, string $title, bool $center = false): string
{
    return '<dialog class="modal modal--sheet' . ($center ? ' modal--center' : '') . '" id="' . h($sheetId) . '" aria-labelledby="' . h($sheetId) . '-title">'
        . '<div class="modal__body"><div class="sheet__head">'
        . '<h3 class="modal__title" id="' . h($sheetId) . '-title">' . h($title) . '</h3>'
        . '<form method="dialog"><button class="icon-btn icon-btn--sm" aria-label="閉じる" title="閉じる">' . icon('close') . '</button></form>'
        . '</div>';
}

function sheet_close(): string
{
    return '</div></dialog>';
}

/**
 * 左下に浮かぶ「元に戻す / やり直す」。ボタンは [data-undo] / [data-redo] で各ページの JS が拾う
 *   $attr は外枠に足す属性（例: 'data-studio-undo'）
 */
function undo_redo_html(bool $canUndo = false, bool $canRedo = false, string $attr = ''): string
{
    $btn = fn(string $key, string $label, string $keys, bool $on) =>
        '<button type="button" class="btn btn--sm" data-' . $key . ' aria-label="' . $label . '" title="' . $label . '（' . $keys . '）"' . ($on ? '' : ' disabled') . '>' . icon($key) . '</button>';
    return '<div class="undo-float"' . ($attr !== '' ? ' ' . $attr : '') . '>'
        . $btn('undo', '元に戻す', 'Ctrl+Z', $canUndo) . $btn('redo', 'やり直す', 'Ctrl+Y', $canRedo) . '</div>';
}

/**
 * 🚩 確認依頼の理由。band.needs_check に「ビットの足し算」で入れる（複数選べる。0 = 依頼なし）
 *   並びは画面に出す順。1 は前からある「楽器を確認して」の意味のまま（migrations/026）
 */
const CHECK_REASONS = [
    2 => 'VoかVo/Gtか不明',
    4 => 'メンバーが合っているか不明',
    1 => '担当楽器が合っているか不明',
];

/**
 * フォームの🚩から band.needs_check に入れる値を作る。
 *   $flag: 旗のチェック / $reasons: 選んだ理由（CHECK_REASONS のキー）の配列
 *   旗が無ければ 0。旗があって理由を選んでいなければ「担当楽器」（1）にする（0 だと依頼なしになってしまうため）
 */
function check_bits(mixed $flag, mixed $reasons): int
{
    if (empty($flag)) {
        return 0;
    }
    $bits = 0;
    foreach ((array)$reasons as $r) {
        $r = (int)$r;
        if (isset(CHECK_REASONS[$r])) { // 知らない値は捨てる（書き換えられたリクエスト対策）
            $bits |= $r;
        }
    }
    return $bits ?: 1;
}

/** needs_check のビットから理由の文の配列を作る（表示用） */
function check_reason_labels(int $bits): array
{
    return array_values(array_filter(CHECK_REASONS, static fn($bit) => ($bits & $bit) !== 0, ARRAY_FILTER_USE_KEY));
}

/**
 * 🚩 の入力部品: 旗のトグル + 旗を立てたときだけ出る「理由」「誰について」のトグルボタン。
 *   送信される名前: {$prefix}[flag] / {$prefix}[reason][] / {$prefix}[who][]
 *   $members: [member_id => 名前]（空なら「誰について」は出さない） / $who: 選んでいる member_id の配列
 *   $vocalIds: ボーカル（Vo / Vo/Gt など）の人の member_id。「VoかVo/Gtか不明」を押すと JS がこの人たちを選ぶ（app_form.js の setupCheckPicker）
 *   チェックボックスを丸いボタンに見せている（assets/app.css の .check-picker）
 */
function check_picker(string $prefix, int $bits, array $members = [], array $who = [], string $label = '', array $vocalIds = []): string
{
    $p = h($prefix);
    $html = '<div class="check-picker">'
        . '<label class="flag-toggle" title="バンドのメンバーに確認してもらう"><input type="checkbox" name="' . $p . '[flag]" value="1"'
        . ($bits ? ' checked' : '') . ' aria-label="確認を依頼する">' . icon('flag') . '</label>'
        . ($label !== '' ? '<span class="check-picker__label">' . h($label) . '</span>' : '')
        . '<div class="check-picker__body">';
    foreach (CHECK_REASONS as $bit => $text) {
        $html .= '<label class="pick-chip"><input type="checkbox" name="' . $p . '[reason][]" value="' . $bit . '"'
            . (($bits & $bit) ? ' checked' : '') . '>' . h($text) . '</label>';
    }
    if ($members) {
        $html .= '<span class="check-picker__sep muted small">対象：</span>';
        foreach ($members as $id => $name) {
            $html .= '<label class="pick-chip pick-chip--who"><input type="checkbox" name="' . $p . '[who][]" value="' . (int)$id . '"'
                . (in_array((int)$id, $who, true) ? ' checked' : '') . (in_array((int)$id, $vocalIds, true) ? ' data-vocal' : '')
                . '>' . h($name) . '</label>';
        }
    }
    return $html . '</div></div>';
}

/**
 * YouTube のリンクとして使ってよい URL か。https で、ホストが YouTube（youtube.com / youtu.be）のものだけ OK。
 *   「javascript:alert(1)」や別サイトの URL を href に入れさせない（XSS・フィッシング対策）。
 *   parse_url で分解してホスト名を完全一致で見る（「youtube.com.example.com」のような偽物を通さない）
 */
function youtube_url_valid(string $url): bool
{
    if ($url === '' || strlen($url) > 500 || preg_match('/\s/', $url)) {
        return false;
    }
    $parts = parse_url($url);
    if ($parts === false || ($parts['scheme'] ?? '') !== 'https') {
        return false;
    }
    $host = strtolower($parts['host'] ?? '');
    return in_array($host, ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'], true);
}

/** TAB 譜の印（横書きの「TAB」の文字）。Material Symbols に無く、SVG にすると小さくて読めないので文字で出す。$fill = true で濃く（TAB がある印） */
function tab_icon(bool $fill = false): string
{
    return '<span class="tab-icon' . ($fill ? ' is-fill' : '') . '" aria-hidden="true">TAB</span>';
}

/** メトロノームのアイコン（台形の本体 + 斜めの振り子）。Material Symbols にメトロノームが無いので SVG で持つ。色は currentColor（オンのときの色がそのまま付く） */
function metronome_icon(): string
{
    return '<svg class="metro-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        . '<path d="M9.2 3h5.6L19 21H5L9.2 3z"/><path d="M6.2 16h11.6"/><path d="M12 16l5.5-10"/>'
        . '<circle cx="14.75" cy="11" r="1.7" fill="currentColor" stroke="none"/></svg>';
}

/** 担当楽器のアイコン。Material Symbols にギターが無いので SVG で持つ。色は currentColor、大きさは文字の大きさ（1em）に追従する */
function inst_icon(): string
{
    // 左上にエレキギター、右下にマイク。元の画像の輪郭を写したもの（ピックアップとマイクの帯は evenodd でくり抜く）
    return '<svg class="inst-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M20.12 17.49Q20.11 17.4 19.05 16.49Q18 15.59 17.89 15.56Q17.78 15.54 15.31 18.82Q12.83 22.1 12.8 22.35Q12.76 22.59 12.83 22.74Q12.91 22.89 13.05 23.03Q13.2 23.18 13.31 23.23Q13.42 23.28 13.62 23.28Q13.81 23.28 13.89 23.24Q13.96 23.2 17.04 20.39Q20.13 17.57 20.12 17.49ZM20.46 14.76Q18.37 12.99 18.27 13.19Q18.17 13.38 18.11 13.64Q18.05 13.9 18.06 14.2Q18.07 14.51 18.13 14.68Q18.2 14.85 19.4 15.89Q20.6 16.93 20.71 16.98Q20.82 17.03 21.17 17.01Q21.53 16.98 21.82 16.89Q22.11 16.79 22.33 16.65Q22.56 16.52 20.46 14.76ZM19.18 12.02Q18.83 12.31 20.98 14.16Q23.12 16 23.31 15.78Q23.51 15.56 23.62 15.37Q23.73 15.17 23.84 14.8Q23.95 14.44 23.94 13.95Q23.93 13.46 23.76 13.03Q23.58 12.6 23.47 12.44Q23.36 12.28 23.12 12.05Q22.87 11.82 22.43 11.6Q21.99 11.38 21.75 11.33Q21.5 11.28 21.18 11.28Q20.87 11.28 20.5 11.36Q20.13 11.45 19.82 11.6Q19.52 11.74 19.18 12.02ZM16.78 2.57Q16.58 2.58 16.43 2.74Q16.29 2.9 16.3 3.12Q16.31 3.34 16.44 3.47Q16.58 3.59 16.78 3.6Q16.97 3.61 17.13 3.48Q17.29 3.34 17.3 3.11Q17.31 2.88 17.14 2.72Q16.97 2.56 16.78 2.57ZM18.2 1.65Q18.02 1.63 17.84 1.75Q17.66 1.87 17.62 2.04Q17.58 2.22 17.62 2.33Q17.66 2.44 17.76 2.53Q17.85 2.63 18.05 2.66Q18.24 2.68 18.42 2.56Q18.59 2.44 18.61 2.23Q18.64 2.02 18.6 1.93Q18.56 1.85 18.47 1.76Q18.37 1.68 18.2 1.65ZM22.67 1.41Q22.21 0.89 21.97 0.81Q21.72 0.72 21.47 0.78Q21.21 0.84 20.3 1.56Q19.4 2.27 18.29 3.06Q17.19 3.86 17.09 3.99Q17 4.13 17.06 4.53Q17.12 4.93 14.13 7.82Q11.14 10.71 11.01 10.73Q10.87 10.74 10.73 10.62Q10.58 10.49 10.49 10.32Q10.41 10.15 10.38 9.87Q10.36 9.59 10.48 9.22Q10.6 8.85 10.97 8.39Q11.34 7.92 11.34 7.74Q11.34 7.56 11.25 7.44Q11.17 7.33 11.01 7.26Q10.85 7.19 10.54 7.18Q10.24 7.16 10.07 7.2Q9.89 7.24 9.4 7.47Q8.91 7.7 8.58 8Q8.25 8.29 7.96 8.71Q7.67 9.12 7.24 9.97Q6.81 10.81 6.61 11.07Q6.42 11.33 6.21 11.51Q6 11.69 5.73 11.84Q5.46 11.99 5.27 12.05Q5.07 12.11 4.35 12.24Q3.62 12.38 3.21 12.51Q2.79 12.65 2.24 12.96Q1.69 13.26 1.33 13.58Q0.98 13.9 0.72 14.25Q0.47 14.61 0.29 15.02Q0.12 15.44 0.06 15.8Q0 16.15 0.04 16.78Q0.07 17.4 0.24 17.9Q0.42 18.4 0.66 18.86Q0.91 19.31 1.27 19.81Q1.64 20.31 2.18 20.88Q2.72 21.44 3.12 21.77Q3.53 22.1 3.87 22.32Q4.21 22.54 4.6 22.71Q5 22.89 5.41 22.97Q5.83 23.06 6.29 23.02Q6.76 22.98 7.25 22.84Q7.74 22.69 8.22 22.44Q8.69 22.2 9.09 21.87Q9.48 21.54 9.7 21.24Q9.92 20.95 10.07 20.68Q10.21 20.41 10.32 20.13Q10.43 19.85 10.69 18.91Q10.95 17.96 11.17 17.55Q11.39 17.13 11.63 16.87Q11.88 16.62 12.07 16.48Q12.27 16.35 13.05 16.07Q13.84 15.78 14.09 15.64Q14.35 15.49 14.61 15.24Q14.87 15 15.02 14.69Q15.18 14.39 15.17 14.14Q15.16 13.9 15.1 13.81Q15.04 13.73 14.91 13.67Q14.79 13.6 14.56 13.63Q14.33 13.65 13.89 13.79Q13.44 13.92 13.19 13.92Q12.93 13.92 12.7 13.84Q12.47 13.75 12.26 13.52Q12.05 13.29 12.01 13.14Q11.98 12.99 12.01 12.83Q12.05 12.67 15.34 9.43Q18.64 6.18 18.87 6.12Q19.1 6.06 19.6 6.01Q20.11 5.96 20.33 5.83Q20.55 5.69 20.9 5.2Q21.26 4.71 22.14 3.75Q23.02 2.78 23.08 2.67Q23.14 2.56 23.17 2.36Q23.19 2.17 23.16 2.04Q23.12 1.92 22.67 1.41ZM5.73 15.13Q6.17 14.71 6.34 14.73Q6.51 14.76 7.48 15.75Q8.45 16.74 8.4 16.91Q8.35 17.08 7.92 17.47Q7.49 17.87 7.37 17.87Q7.25 17.87 6.27 16.9Q5.29 15.93 5.27 15.84Q5.24 15.76 5.27 15.66Q5.29 15.56 5.73 15.13ZM8.38 12.77Q8.84 12.33 9 12.36Q9.16 12.38 10.1 13.36Q11.04 14.34 11.03 14.47Q11.02 14.61 10.56 15.06Q10.09 15.51 9.92 15.5Q9.75 15.49 8.8 14.52Q7.86 13.56 7.85 13.47Q7.84 13.38 7.87 13.3Q7.91 13.21 8.38 12.77ZM19.36 0.7Q19.15 0.72 19.03 0.87Q18.91 1.02 18.89 1.15Q18.88 1.29 18.92 1.38Q18.96 1.48 19.11 1.6Q19.27 1.73 19.43 1.73Q19.59 1.73 19.67 1.69Q19.74 1.65 19.85 1.51Q19.96 1.36 19.93 1.15Q19.91 0.94 19.82 0.84Q19.74 0.75 19.65 0.71Q19.57 0.67 19.36 0.7Z"/></svg>';
}

/** YouTube のロゴ（赤い再生ボタン）。Material Symbols にブランドのロゴは無いので SVG で持つ */
function youtube_icon(): string
{
    return '<svg class="youtube-icon" viewBox="0 3.55 24 16.9" width="34" height="24" aria-hidden="true">'
        . '<path fill="#FF0000" d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81z"/>'
        . '<path fill="#FFFFFF" d="M9.55 15.57V8.43L15.82 12l-6.27 3.57z"/></svg>';
}

/**
 * live_day.label（日程名）のいつもの値。プルダウンの先頭にこの順で出す
 * これ以外の日程名も「＋ 新しい日程名を作る」で作れる（lib/repository.php の day_labels / resolve_day_label）
 */
const DAY_LABELS = ['1日目', '2日目', '3日目', '教室ライブ'];

/** プロフィールで選べる学部（member.faculty の CHECK 制約と同じ並び。変えるときは DB も一緒に） */
const FACULTIES = ['法学部', '政治経済学部', '商学部', '経営学部', '文学部', '情報コミュニケーション学部',
    '総合数理学部', '理工学部', '農学部', '国際日本学部'];

/** 別ページへ移動して処理を終える（exit を忘れると後ろの処理が動いてしまうので関数にまとめた） */
/**
 * ユーザー管理へ戻る URL。今の並び順（?sort=entry|name&order=asc|desc）を付けたまま戻す。
 * 決まった値だけ通す（GET/POST の値をそのまま URL に入れない）
 */
function users_url(array $q): string
{
    $sort = $q['sort'] ?? '';
    if (!in_array($sort, ['entry', 'name'], true)) return 'users';
    return 'users?sort=' . $sort . '&dir=' . (($q['dir'] ?? '') === 'desc' ? 'desc' : 'asc');
}

/*
 * ---- 再読み込みなしの並べ替え（assets/app_list.js の setupClientSort）----
 *   並び方ごとの各行の位置を PHP が全部計算して、行の data-pos に入れておく。JS はその番号の順に行を並べ直すだけ。
 *   比べ方を PHP にだけ書けば、開いたとき（GET）と押したとき（JS）の並びが必ず同じになる
 *   並び方のキーは '列:asc' / '列:desc'。'' は並べ替えなし（いつもの並び）
 */

/** 列の一覧（列 => 最初に押したときの向き）から並び方のキーを全部作る。$withDefault なら '' も入れる */
function sort_keys(array $columns, bool $withDefault): array
{
    $keys = $withDefault ? [''] : [];
    foreach (array_keys($columns) as $col) {
        $keys[] = $col . ':asc';
        $keys[] = $col . ':desc';
    }
    return $keys;
}

/**
 * 並び方ごとの各行の位置。$cmp($a, $b, $sort, $dir) は usort と同じ（負なら a が前）
 * 戻り値: $rows の添字 => ['name:asc' => 3, ...]（行の data-pos に json_encode して入れる）
 */
function sort_positions(array $rows, array $keys, callable $cmp): array
{
    $pos = array_fill_keys(array_keys($rows), []);
    foreach ($keys as $key) {
        [$sort, $dir] = $key === '' ? ['', ''] : explode(':', $key);
        $idx = array_keys($rows);
        usort($idx, static fn($i, $j) => $cmp($rows[$i], $rows[$j], $sort, $dir));
        foreach ($idx as $p => $i) {
            $pos[$i][$key] = $p;
        }
    }
    return $pos;
}

/** 並べ替えの見出し（押すと JS が並べ替える）。今の並びの列には aria-sort と ▲▼ を付けておく */
function sort_button_th(string $col, string $label, string $sort, string $dir, string $first, string $class = '', string $extra = ''): string
{
    $on = $col === $sort;
    return '<th class="' . h(trim('sortable ' . $class)) . '"' . ($on ? ' aria-sort="' . ($dir === 'asc' ? 'ascending' : 'descending') . '"' : '') . '>'
        . '<button type="button" class="th-sort" data-sort="' . h($col) . '" data-sort-first="' . h($first) . '"' . $extra . '>'
        . h($label) . '<span class="sortable__arrow">' . ($on ? ($dir === 'asc' ? '▲' : '▼') : '') . '</span></button></th>';
}

/**
 * エラーページを出して終わる（lib/error_page.php）。$detail を渡すと見出しの文言になる（「アルバムが見つかりません」など）。
 * http_response_code() + exit('文字') の代わりに使う
 */
function error_page(int $code, string $detail = '', string $trace = ''): never
{
    require_once __DIR__ . '/error_page.php';
    render_error_page($code, $detail, $trace);
}

function redirect(string $path): never
{
    header('Location: ' . $path);
    exit;
}

/** 普通は $url へ移動する。?json=1 のときだけ、移動せず {"url": …} を返す（スマホの app.js が飛び先だけを聞きに来る） */
function redirect_or_json(string $url): never
{
    if (($_GET['json'] ?? '') === '1') {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['url' => $url], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }
    redirect($url);
}

function is_post(): bool
{
    return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
}

/* =====================================================================
 *  招待コード（新規登録の合言葉）
 * ---------------------------------------------------------------------
 *  管理者が users.php から変えられるように、app_setting テーブルに置く。
 *  行が無ければ（まだ一度も変えていない・021 のマイグレーション前）config.php の invite_code を使う。
 *  '' なら誰でも登録できる。
 * ===================================================================== */
function invite_code(): string
{
    static $code = null;
    if ($code === null) {
        try {
            $st = db()->prepare('SELECT setting_value FROM app_setting WHERE setting_key = ?');
            $st->execute(['invite_code']);
            $v = $st->fetchColumn();
        } catch (PDOException $e) {
            $v = false; // app_setting がまだ無い（migrations/021 を流していない）DB でも止まらないように
        }
        $code = $v === false ? (string)config('invite_code') : (string)$v;
    }
    return $code;
}

/** 招待コードを変える（'' で「誰でも登録できる」） */
function set_invite_code(string $code, int $userId): void
{
    db()->prepare('INSERT INTO app_setting (setting_key, setting_value, updated_by) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)')
        ->execute(['invite_code', $code, $userId]);
}

/* =====================================================================
 *  総当たり攻撃（ブルートフォース）対策
 * ---------------------------------------------------------------------
 *  何もしないと、プログラムでパスワード（招待コード）を何万回でも試せてしまう。
 *  失敗を login_attempt テーブルに記録し、15分の間に失敗が多すぎたら、しばらく受け付けない。
 *    同じログインID … 5回まで（1人のアカウントを狙い撃ちされるのを止める）
 *    同じ IP アドレス … 30回まで（いろいろなIDを順番に試されるのを止める。サークルの部室など
 *                         同じ回線から何人もログインすることがあるので、少し多めにしている）
 * ===================================================================== */
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_PER_ID = 5;
const LOGIN_MAX_PER_IP = 30;
const INVITE_MAX = 20; // 招待コードは「みんなの失敗の合計」なので多め（新歓で何人も同時に登録して打ち間違えても止まらないように）

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

/** このログインID（招待コードなら '#invite'）か、この IP の失敗が多すぎるか */
function too_many_failures(string $loginId, int $maxPerId = LOGIN_MAX_PER_ID): bool
{
    $st = db()->prepare('SELECT
            SUM(login_id = ?) AS by_id,
            SUM(ip = ?) AS by_ip
        FROM login_attempt
        WHERE attempted_at > NOW() - INTERVAL ' . LOGIN_WINDOW_MINUTES . ' MINUTE AND (login_id = ? OR ip = ?)');
    $st->execute([$loginId, client_ip(), $loginId, client_ip()]);
    $row = $st->fetch();
    return (int)$row['by_id'] >= $maxPerId || (int)$row['by_ip'] >= LOGIN_MAX_PER_IP;
}

function record_failure(string $loginId): void
{
    $pdo = db();
    $pdo->prepare('INSERT INTO login_attempt (ip, login_id, attempted_at) VALUES (?, ?, NOW())')
        ->execute([client_ip(), mb_substr($loginId, 0, 25)]);
    $pdo->exec('DELETE FROM login_attempt WHERE attempted_at < NOW() - INTERVAL 1 DAY'); // 古い記録はためない
}

/** 成功したら、そのログインIDの失敗の記録を消す（次に1回間違えただけで止まらないように） */
function clear_failures(string $loginId): void
{
    db()->prepare('DELETE FROM login_attempt WHERE login_id = ?')->execute([$loginId]);
}

/**
 * ログイン中の人の回数制限（料金のかかる外部 API 用）。同じ人が $window（'HOUR' か 'DAY'）の間に $max 回まで。
 *   回数は login_attempt に記録して数える（guest_take と同じ借り方）。ip に 'u'＋user_id を入れるので、
 *   ログイン失敗の IP 制限（too_many_failures）には数えられない
 *   戻り値: 続けてよければ true（その場で1回分を記録する）
 */
function user_take(string $bucket, int $userId, int $max, string $window): bool
{
    $interval = $window === 'DAY' ? '1 DAY' : '1 HOUR';
    $pdo = db();
    $ip = 'u' . $userId;
    $st = $pdo->prepare("SELECT COUNT(*) FROM login_attempt WHERE login_id = ? AND ip = ? AND attempted_at > NOW() - INTERVAL $interval");
    $st->execute([$bucket, $ip]);
    if ((int)$st->fetchColumn() >= $max) {
        return false;
    }
    $pdo->prepare('INSERT INTO login_attempt (ip, login_id, attempted_at) VALUES (?, ?, NOW())')->execute([$ip, $bucket]);
    $pdo->exec('DELETE FROM login_attempt WHERE attempted_at < NOW() - INTERVAL 1 DAY');
    return true;
}

/**
 * パスワードを変える（account.php の変更・password_reset.php の再設定で共通）。
 * password_changed_at も新しくするので、ほかの端末は次のページ表示で require_login() にログアウトさせられる。
 * 戻り値は新しい password_changed_at。変えた本人の端末を残すときは $_SESSION['user']['pw_at'] に入れる
 */
function set_password(int $userId, string $new): string
{
    $changedAt = date('Y-m-d H:i:s');
    db()->prepare('UPDATE user_account SET password_hash = ?, password_changed_at = ? WHERE user_id = ?')
        ->execute([password_hash($new, PASSWORD_DEFAULT), $changedAt, $userId]);
    return $changedAt;
}

/* =====================================================================
 *  CSRF 対策
 * ---------------------------------------------------------------------
 *  CSRF = 悪いサイトに「このサイトへの POST フォーム」を仕込まれ、
 *         ログイン中のユーザーが知らないうちに削除などを実行させられる攻撃。
 *  対策 : セッションにランダムな合言葉（トークン）を保存し、自分のフォームにだけ埋め込む。
 *         POST を受け取ったら合言葉が一致するか確認する。悪いサイトは合言葉を知らないので失敗する。
 * ===================================================================== */

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32)); // 推測できない64文字
    }
    return $_SESSION['csrf'];
}

/** フォームの中に置く hidden input */
function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . h(csrf_token()) . '">';
}

/** POST を処理する前に必ず呼ぶ。合言葉が違えばそこで止める */
function verify_csrf(): void
{
    // fetch() から送るときは X-CSRF-Token ヘッダーでも受け付ける
    $sent = $_POST['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    // hash_equals は「比較にかかる時間」から合言葉を推測されないようにする比較関数
    if (!is_string($sent) || !hash_equals(csrf_token(), $sent)) {
        error_page(400, 'ページを再読み込みしてください'); // CSRF トークンの不一致（開きっぱなしでセッションが切れた等）
    }
}

// お知らせ・掲示板のカテゴリの色（保存するのはキーだけ。CSS のクラス名 tag--c-◯◯ に使うので、ここにある名前以外は受け付けない）
const NOTICE_COLORS = ['gray' => 'グレー', 'blue' => '青', 'green' => '緑', 'yellow' => '黄', 'red' => '赤', 'purple' => '紫', 'pink' => 'ピンク'];

// お知らせのカテゴリのうち、サイトが自動で出す通知専用のもの（lib/comments.php・lib/board.php が名前で探す）。
// 名前・色の変更と削除はできず、管理者の手動投稿でも選べない（notices.php）
const NOTICE_SYSTEM_CATEGORIES = ['コメント', '掲示板', 'スタ連']; // スタ連 = 日程調整（lib/sched.php）

/**
 * お知らせを「通知」（自動。ベル・notifications.php）と「お知らせ」（管理者の告知。notices.php）に分ける WHERE 句。n は notice の別名。
 * 混ぜると掲示板の通知で告知が押し流されるので、未読数・一覧・既読はそれぞれ別に数える
 */
function notice_kind_sql(bool $system): string
{
    $names = implode(',', array_map(static fn(string $s) => db()->quote($s), NOTICE_SYSTEM_CATEGORIES));
    return 'n.category_id ' . ($system ? 'IN' : 'NOT IN') . " (SELECT category_id FROM notice_category WHERE name IN ($names))";
}

/** 公開済みで自分に見える未読の数（通知 or お知らせ） */
function notice_unread_count(int $userId, bool $system): int
{
    $st = db()->prepare('SELECT COUNT(*) FROM notice n LEFT JOIN notice_read r ON r.notice_id = n.notice_id AND r.user_id = ?
        WHERE r.user_id IS NULL AND n.publish_at <= NOW() AND (n.target_user_id IS NULL OR n.target_user_id = ?) AND ' . notice_kind_sql($system));
    $st->execute([$userId, $userId]);
    return (int)$st->fetchColumn();
}

/**
 * 未読の数を「通知」と「お知らせ」まとめて1回の問い合わせで数える（全ページのヘッダーが使う）。
 * 別々に2回数えていたのを、SUM(条件) で条件ごとの数を同時に出して1回にした。条件は notice_unread_count と同じ
 * 戻り値: ['notif' => 通知（自動）の未読数, 'notice' => お知らせ（告知）の未読数]
 */
function notice_unread_counts(int $userId): array
{
    $st = db()->prepare('SELECT SUM(' . notice_kind_sql(true) . ') AS notif, SUM(' . notice_kind_sql(false) . ') AS notice
        FROM notice n LEFT JOIN notice_read r ON r.notice_id = n.notice_id AND r.user_id = ?
        WHERE r.user_id IS NULL AND n.publish_at <= NOW() AND (n.target_user_id IS NULL OR n.target_user_id = ?)');
    $st->execute([$userId, $userId]);
    $row = $st->fetch();
    return ['notif' => (int)$row['notif'], 'notice' => (int)$row['notice']]; // 該当が0行だと SUM は NULL → (int) で 0
}

// ベルのポップアップの各タブに出す件数（api_notice_read.php も同じ件数だけ既読にする）
const NOTIF_POPUP_LIMIT = 5;

/** ベルのポップアップのタブ（通知 or お知らせ）に出す直近の分。お知らせは重要（4日以内）を先頭に固定 */
function notice_recent(int $userId, bool $system): array
{
    $st = db()->prepare('SELECT n.notice_id, n.title, n.link_url, n.publish_at, n.is_important, (r.user_id IS NULL) AS is_new FROM notice n
        LEFT JOIN notice_read r ON r.notice_id = n.notice_id AND r.user_id = ?
        WHERE n.publish_at <= NOW() AND (n.target_user_id IS NULL OR n.target_user_id = ?) AND ' . notice_kind_sql($system) . '
        ORDER BY (n.is_important = 1 AND n.publish_at > NOW() - INTERVAL 4 DAY) DESC, n.publish_at DESC, n.notice_id DESC LIMIT ' . NOTIF_POPUP_LIMIT);
    $st->execute([$userId, $userId]);
    return $st->fetchAll();
}

/* =====================================================================
 *  ログイン関係
 * ---------------------------------------------------------------------
 *  ログインに成功すると $_SESSION['user'] に次の配列が入る（login.php 参照）
 *    ['user_id' => 13, 'login_id' => 'taro_01', 'name' => '山田太郎',
 *     'admin' => true/false, 'member_id' => 1 または null]
 * ===================================================================== */

function current_user(): ?array
{
    return $_SESSION['user'] ?? null;
}

function is_admin(): bool
{
    return !empty($_SESSION['user']['admin']) && !is_preview();
}

/** 幹部の権限があるか（幹部、または管理者。管理者は幹部の権限もすべて持つ） */
function is_executive(): bool
{
    return is_admin() || (!empty($_SESSION['user']['executive']) && !is_preview());
}

/* =====================================================================
 *  一般ユーザー表示（管理者のプレビュー。preview.php で切り替える）
 * ---------------------------------------------------------------------
 *  管理者が一般ユーザーの画面を確かめるためのもの。$_SESSION['user']['preview'] が立っている間は
 *    ・is_admin() / is_executive() が false、$user['admin'] / ['executive'] も false（require_login が書き換える）
 *    ・POST はすべて断る（preview_guard。閲覧のみ）。例外は切り替え（preview.php）とログアウトだけ
 *  フラグは $_SESSION['user'] の中に置くので、ログアウト・別アカウントでのログインで必ず消える。
 *  本当に管理者かは require_login() が毎回 DB から読んで real_admin に入れる。管理者でなくなったらフラグも消す
 * ===================================================================== */

/** いま一般ユーザー表示か（本当に管理者のときだけ true） */
function is_preview(): bool
{
    return !empty($_SESSION['user']['preview']) && !empty($_SESSION['user']['real_admin']);
}

const PREVIEW_DENY = 'プレビュー中は保存できません';

/** プレビュー中の POST を断る（bootstrap の最後で全ページに対して呼ぶ） */
function preview_guard(): void
{
    if (!is_preview() || !is_post() || in_array(basename((string)($_SERVER['SCRIPT_NAME'] ?? '')), ['preview.php', 'logout.php'], true)) {
        return;
    }
    if (($_SERVER['HTTP_X_AUTOSAVE'] ?? '') === '1') { // 自動保存（lib/autosave.php の autosave_fail と同じ形）
        http_response_code(422);
        header('Content-Type: application/json; charset=utf-8');
        exit(json_encode(['error' => PREVIEW_DENY, 'revert' => true], JSON_UNESCAPED_UNICODE));
    }
    if (!str_contains((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'text/html')) {
        error_page(403, PREVIEW_DENY); // fetch() からの送信は文字だけ返る
    }
    // 普通のフォーム: 元の画面に戻してトーストで知らせる（戻り先は同じサイトの中だけ）
    flash(PREVIEW_DENY, 'error');
    redirect(preview_back((string)($_SERVER['HTTP_REFERER'] ?? '')));
}

/** 戻り先の URL を同じサイトの中のパスだけに絞る（外へ飛ばされないように）。使えなければトップ */
function preview_back(string $url): string
{
    $p = parse_url($url);
    if ($p === false) {
        return './';
    }
    if (isset($p['host']) && $p['host'] !== ($_SERVER['HTTP_HOST'] ?? '')) {
        return './';
    }
    $path = (string)($p['path'] ?? '');
    if ($path === '' || $path[0] !== '/' || str_starts_with($path, '//') || str_contains($path, '\\')) {
        return './';
    }
    return $path . (isset($p['query']) ? '?' . $p['query'] : '');
}

/** プレビュー中に管理者・幹部のページを開いたとき。帯の「管理者に戻る」が押せるよう、ヘッダー付きで出す */
function preview_blocked_page(string $message): never
{
    if (!str_contains((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'text/html') || embed_mode()) {
        error_page(403, $message);
    }
    http_response_code(403);
    render_header('権限がありません');
    echo '<div class="empty card"><p class="empty__title">' . h($message) . '</p></div>';
    render_footer();
    exit;
}

/**
 * ログインしていなければ login.php へ飛ばす。
 * ログイン後に元のページへ戻れるよう、今の URL を覚えておく。
 */
function require_login(): array
{
    $user = current_user();
    if ($user === null) {
        $_SESSION['after_login'] = $_SERVER['REQUEST_URI'] ?? './';
        redirect('login'); // ログイン画面なのは見ればわかるので「ログインしてください」のお知らせは出さない
    }
    // DB を作り直した・管理者に削除された等でアカウントが消えていたら、古いセッションを捨てる
    // メンバーの入学年度・退会も同じ問い合わせで一緒に読む（my_entry_year / board_scope が別に引かなくて済むように）
    $st = db()->prepare('SELECT u.name, u.is_admin, u.is_executive, u.member_id, u.hide_retired_suggest, u.show_back_button, u.count_upcoming, u.see_anonymous, u.password_changed_at, u.deactivated_at,
            m.entry_year, m.retired
        FROM user_account u LEFT JOIN member m ON m.member_id = u.member_id WHERE u.user_id = ?');
    $st->execute([$user['user_id']]);
    $row = $st->fetch();
    if (!$row || $row['deactivated_at'] !== null) {
        $_SESSION = [];
        session_regenerate_id(true);
        flash('アカウントが見つかりません。もう一度ログインしてください', 'error');
        redirect('login');
    }
    // ログインした後にパスワードが変わっていたら（別の端末で変更・パスワード再設定）、この端末はログアウト。
    // 乗っ取られて再設定したとき、犯人の端末のログイン（最大 SESSION_DAYS 日続く）も切れるように
    if (($user['pw_at'] ?? null) !== $row['password_changed_at']) {
        $_SESSION = [];
        session_regenerate_id(true);
        flash('パスワードが変更されました。もう一度ログインしてください', 'error');
        redirect('login');
    }
    // 名前・権限・メンバーの紐付けは、管理者が別の画面から変えることがある。
    // セッションはログインした瞬間の写しなので、毎回 DB の値で上書きして古いままにしない
    // （古いままだと、紐付けを外された人が前のメンバーのプロフィールを編集できてしまう）
    $_SESSION['user']['name'] = $row['name'];
    // 一般ユーザー表示（is_preview）の間は管理者・幹部を外して見せる。本当の権限は real_admin に残す
    $_SESSION['user']['real_admin'] = (bool)$row['is_admin'];
    if (!$row['is_admin']) {
        unset($_SESSION['user']['preview']); // 管理者でなくなったらプレビューも終わり
    }
    $preview = is_preview();
    $_SESSION['user']['admin'] = (bool)$row['is_admin'] && !$preview;
    $_SESSION['user']['executive'] = (bool)$row['is_executive'] && !$preview; // 幹部のラベル用。権限の判定は is_executive()
    $_SESSION['user']['member_id'] = $row['member_id'] === null ? null : (int)$row['member_id'];
    $_SESSION['user']['hide_retired'] = (bool)$row['hide_retired_suggest']; // member_name_choices() が見る
    $_SESSION['user']['back_button'] = (bool)$row['show_back_button']; // partials/header.php が見る
    $_SESSION['user']['count_upcoming'] = (bool)$row['count_upcoming']; // member.php が見る
    $_SESSION['user']['see_anonymous'] = (bool)$row['see_anonymous']; // sees_real_names() が見る（管理者のみ意味あり）
    // 入学年度・退会はセッションには入れない（名簿を直したとき古い値が残るため）。このリクエストの間だけ覚える
    request_member_info([
        'user_id'    => (int)$user['user_id'],
        'member_id'  => $_SESSION['user']['member_id'],
        'entry_year' => $row['entry_year'] === null ? null : (int)$row['entry_year'],
        'retired'    => (bool)$row['retired'],
    ]);
    return $_SESSION['user'];
}

/**
 * require_login() が読んだ「ログイン中ユーザーのメンバー情報」（入学年度・退会）を、そのリクエストの間だけ覚えておく入れ物。
 * 引数ありで保存、引数なしで取り出す（require_login を通っていないページは null → 呼び出し側が DB から引く）
 */
function request_member_info(?array $set = null): ?array
{
    static $info = null;
    if ($set !== null) {
        $info = $set;
    }
    return $info;
}

/**
 * 匿名・名義の投稿に、本名も併記して見るか（author_html() の第5引数に渡す）。
 * 管理者で、かつアカウント設定の「匿名の本名を表示」がオンの人だけ true。
 * 画面表示だけの話で、削除などの管理者権限（is_admin）は変わらない
 */
function sees_real_names(array $user): bool
{
    return !empty($user['admin']) && ($user['see_anonymous'] ?? true);
}

/** 幹部（と管理者）専用ページで使う */
function require_executive(): array
{
    $user = require_login();
    if (!is_executive()) {
        if (is_preview()) {
            preview_blocked_page('幹部のみ実行できます');
        }
        error_page(403, '幹部のみ実行できます');
    }
    return $user;
}

/** 管理者専用ページで使う */
function require_admin(): array
{
    $user = require_login();
    if (!is_admin()) {
        if (is_preview()) {
            preview_blocked_page('管理者のみ実行できます');
        }
        error_page(403, '管理者のみ実行できます');
    }
    return $user;
}

/* =====================================================================
 *  フラッシュメッセージ（「登録しました」など、次のページで1回だけ出すメッセージ）
 *  redirect() の前に flash() → 移動先の header.php で take_flashes() して表示。
 * ===================================================================== */

function flash(string $message, string $type = 'success'): void
{
    $_SESSION['flash'][] = ['message' => $message, 'type' => $type];
}

/**
 * 画面には $message だけ出し、$detail は ⓘ を押すと出るエラー文にする（原因はログにも残す）。
 *   区切りの U+2063 は assets/app_ui.js の setupErrorDetail が ⓘ に置き換える。$detail に鍵の値は入れない
 */
function error_detail(string $message, string $detail): string
{
    error_log($message . ' / ' . $detail);
    return $message . "\u{2063}" . $detail;
}

function take_flashes(): array
{
    $messages = $_SESSION['flash'] ?? [];
    unset($_SESSION['flash']); // 1回出したら消す
    return $messages;
}

/* =====================================================================
 *  表示用の小さな関数
 * ===================================================================== */

/** '2025-10-30' → '10/30（木）'。NULL（日付不明）は空文字 */
/**
 * まだ来ていない日（今日も含む）か。「予定」タグを出すのに使う（index / live / band / member）。
 *   held_on は 'YYYY-MM-DD' の文字列なので、>= でそのまま日付を比べられる。日付未設定（NULL）は予定にしない
 */
function is_upcoming(?string $date): bool
{
    return $date !== null && $date >= date('Y-m-d');
}

/** 「予定」タグ（出演タグと同じ見た目）。まだ来ていない日だけ出す */
function upcoming_tag(?string $date): string
{
    return is_upcoming($date) ? '<span class="tag tag--plan">予定</span>' : '';
}

function fmt_date(?string $date): string
{
    if (!$date) {
        return '';
    }
    $w = ['日', '月', '火', '水', '木', '金', '土'];
    $ts = strtotime($date);
    return date('n/j', $ts) . '（' . $w[(int)date('w', $ts)] . '）';
}

/**
 * ランキングの順位。同じ値なら同じ順位にして、次はその人数分とばす（10, 8, 8, 5 → 1, 2, 2, 4）
 *   $rows は並べ済みの配列。$score は1行から「比べる値」を取り出す関数（[日数, 組数] のような配列でもいい）。
 *   戻り値は $rows と同じキーで順位を入れた配列。
 */
function tie_ranks(array $rows, callable $score): array
{
    $ranks = [];
    $i = 0;
    $rank = 0;
    $prev = null;
    foreach ($rows as $k => $r) {
        $i++;
        $s = $score($r);
        if ($i === 1 || $s !== $prev) {
            $rank = $i; // 前の行と値が違うときだけ、順位を「何番目か」に進める
        }
        $ranks[$k] = $rank;
        $prev = $s;
    }
    return $ranks;
}

/** live.fiscal_year → '2025年度' */
function fmt_year(mixed $year): string
{
    return ((int)$year) > 0 ? (int)$year . '年度' : '年度未設定';
}

/* ---------------------------------------------------------------------
 *  年度・学年
 *    年度は4月始まり。学年 = 今年度 - 入学年度 + 1（例: 2026年度に 2023入学 → 4年）
 *    集計（stats.php）とメンバー一覧（members.php）など、複数のページで使うのでここにまとめている。
 * ------------------------------------------------------------------- */

/** 今年度。1〜3月は前の年が今年度になる（2027年2月 → 2026年度） */
function current_fiscal_year(): int
{
    return (int)date('n') >= 4 ? (int)date('Y') : (int)date('Y') - 1;
}

/** 4月始まりの年度。1〜3月は前の年の年度になる（2026年1月のライブ → 2025年度） */
function academic_year(int $month, int $year): int
{
    return $month >= 4 ? $year : $year - 1;
}

/** "2026-01-12" → 2025（年度）。日付として正しくなければ null */
function fiscal_year_from_date(string $date): ?int
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $d) || !checkdate((int)$d[2], (int)$d[3], (int)$d[1])) {
        return null;
    }
    return academic_year((int)$d[2], (int)$d[1]);
}

/** 入学年度 → 学年（1, 2, …）。入学年度が無い・未来になっている（データの誤り）なら null */
function grade_of(?int $entryYear): ?int
{
    if ($entryYear === null) {
        return null;
    }
    $grade = current_fiscal_year() - $entryYear + 1;
    return $grade >= 1 ? $grade : null;
}

/** 学年 → 表示（1〜4年生は「3年」、それ以降は「OB1」「OB2」…） */
function grade_label(int $grade): string
{
    return $grade <= 4 ? $grade . '年' : 'OB' . ($grade - 4);
}

/** 学年スロットの1段（メンバー一覧・集計）。$value が今の段なら is-current を付ける（app.js はそこから始める） */
function grade_slot_item(string $value, string $labelHtml, string $current, string $attrs = ''): string
{
    return '<div class="year-slot__item' . ($value === $current ? ' is-current' : '') . '" data-value="' . h($value) . '"'
        . $attrs . '>' . $labelHtml . '</div>';
}

/**
 * ログイン中ユーザーの入学年度。アカウントがメンバーに紐付いていない・未登録なら null。
 * セッションには member_id しか入っていない。require_login() が毎回読み直した値（request_member_info）があればそれを使い、
 * 無い（require_login を通っていない）ときだけ member テーブルから引く。
 * （セッションに entry_year を入れると、後で名簿を直したときに古い値が残るため、セッションには入れない）
 */
function my_entry_year(): ?int
{
    $memberId = current_user()['member_id'] ?? null;
    if ($memberId === null) {
        return null;
    }
    $me = request_member_info();
    if ($me !== null && $me['member_id'] === (int)$memberId) {
        return $me['entry_year']; // require_login() の問い合わせで読み済み（もう1回引かない）
    }
    $st = db()->prepare('SELECT entry_year FROM member WHERE member_id = ?');
    $st->execute([$memberId]);
    $v = $st->fetchColumn();
    return ($v === false || $v === null) ? null : (int)$v;
}

/** '13:30:00' → '13:30' */
function fmt_time(?string $time): string
{
    return $time ? substr($time, 0, 5) : '';
}

/**
 * 組み込みの楽器の略称（楽器の管理ページ instruments.php で、色だけ変えられる。略称・正式名称の変更と削除はできない）。
 *   プログラムが略称で直接探している楽器（'Vo' で instrument_id_by_short() するなど）なので、
 *   略称を変えたり消したりすると、取り込み・TAB 譜・兼任の表示が壊れる。
 *   色が NULL のあいだは assets/app.css の色（--vo / --gt …。ダークは手で決めた色）
 */
const LOCKED_INSTRUMENTS = ['Vo', 'Gt', 'Ba', 'Dr', 'Key', 'Cho', 'etc'];

/** 組み込みの楽器の、色が NULL のときの色（assets/app.css のライトモードの --vo など。管理ページのピッカーの初期値に使う） */
const BUILTIN_INSTRUMENT_COLORS = [
    'vo' => '#13915c', 'gt' => '#c58a00', 'ba' => '#7653d6', 'dr' => '#d90f0f', 'key' => '#d6338a', 'cho' => '#6fa31a', 'other' => '#6c6a75',
];

/** その略称が組み込みの楽器か（略称の変更・削除ができない。大文字小文字は区別しない） */
function instrument_locked(string $short): bool
{
    // array_map('strtolower', …) = 配列の全部の要素を小文字にする
    return in_array(strtolower($short), array_map('strtolower', LOCKED_INSTRUMENTS), true);
}

/**
 * 楽器 → 色分け用の CSS クラス名（.part--◯◯ の ◯◯ 部分）。
 *   変更できない楽器 … 決まった名前（vo / gt / ba / dr / key / cho）。色は app.css に書いてある
 *   それ以外の楽器   … 'i' + instrument_id（例: i12）。色は DB の instrument.color で、
 *                      ページの <head> に instrument_color_css() が書き出す <style> で付く
 *   見つからない楽器・etc・空文字（ライブ全体の TAB など）… 'other'（グレー）
 * ※ 略称ではなく ID でクラスを作るので、略称を変えても色はその楽器に付いたまま
 */
function instrument_class(?string $short): string
{
    $lower = strtolower((string)$short);
    if (in_array($lower, ['vo', 'gt', 'ba', 'dr', 'key', 'cho'], true)) {
        return $lower;
    }
    foreach (instruments() as $ins) {
        if ($lower !== 'etc' && strtolower($ins['short_name']) === $lower) {
            return 'i' . (int)$ins['instrument_id'];
        }
    }
    return 'other';
}

/** '#rrggbb' の形か（色の入力チェック。<style> に直接書くので、この形以外は絶対に通さない） */
function is_hex_color(?string $color): bool
{
    // preg_match = 正規表現に合うか（合えば 1）。^ と $ で「全体が」この形のときだけにする
    return is_string($color) && preg_match('/^#[0-9a-fA-F]{6}$/', $color) === 1;
}

/**
 * DB に色がある楽器の CSS（partials/header.php が <head> に <style> で書き出す）。
 *   ・ライトモード … 登録した色そのもの
 *   ・ダークモード … 暗い背景でも読めるように、明るさ（OKLCH の L）を 0.78 以上に引き上げる
 *     「oklch(from 色 l c h)」は相対色構文（元の色から明るさ・鮮やかさ・色相を取り出して作り直す）。
 *     対応していない古いブラウザでは @supports で外れて、登録した色のまま表示される
 *   色が NULL の楽器は何も書かない（追加した楽器はグレー、組み込みの楽器は app.css の色）
 *   組み込みの楽器（vo / gt …）は --inst-vo などに書く。--vo そのものは楽器以外の所（予定表の色など）でも使っているので上書きしない
 *   （app.css の .part--vo と part_badge() が var(--inst-vo, var(--vo)) で読む）
 */
function instrument_color_css(): string
{
    $light = $dark = $parts = '';
    try {
        $list = instruments();
    } catch (Throwable) {
        return ''; // DB に繋がらないページ（エラー画面など）でも、ヘッダーは出せるように
    }
    foreach ($list as $ins) {
        $cls = instrument_class($ins['short_name']);
        // is_hex_color で形を確かめた色だけを書く（CSS の中に変な文字が入らないように。XSS 対策）
        if (!is_hex_color($ins['color'] ?? null)) {
            continue;
        }
        $c = strtolower($ins['color']);
        $var = isset(BUILTIN_INSTRUMENT_COLORS[$cls]) ? "inst-{$cls}" : $cls; // 組み込みは --inst-vo、追加した楽器は --i12
        $light .= "--{$var}:{$c};";
        $dark .= "--{$var}:oklch(from {$c} max(l, .78) c h);";
        if ($var === $cls) {
            $parts .= ".part--{$cls}{--part-c:var(--{$cls})}";
        }
    }
    if ($light === '') {
        return '';
    }
    return ":root{{$light}}{$parts}@supports (color: oklch(from red l c h)){[data-theme=\"dark\"]{{$dark}}}";
}

/**
 * instrument テーブルを全部取る（セレクトボックス用）。1リクエスト中は使い回す。
 * 表示順は DB の sort_order 列が持っている（PHP 側に並び順を書かなくて済む）。
 */
function instruments(): array
{
    static $list = null;
    $list ??= db()->query('SELECT instrument_id, name, short_name, color, sort_order FROM instrument ORDER BY sort_order')->fetchAll();
    return $list;
}

/**
 * 「誰がどのバンドにいたか」（楽器は問わない）を表すサブクエリ。
 * band_member は (バンド, 人, 楽器) で1行なので、兼任していると同じ人が2行ある。
 * DISTINCT で (バンド, 人) を1行にまとめてから数えないと、出演回数が2倍になる。
 *   使い方: FROM (" . MEMBERSHIP_SQL . ") bm
 */
const MEMBERSHIP_SQL = 'SELECT DISTINCT band_id, member_id FROM band_member';

/**
 * 日程ごとの「トリの出演順」を表すサブクエリ（live_day_id, max_order）。
 * トリ = その日程で出演順が一番うしろのバンド。
 * ただし総バンド数（live_day.total_bands）より登録済みが少ない日程は、本当の最後のバンドが
 * 登録されていない → 登録済みの最後はトリではないので、その日程の行を出さない（HAVING）。
 * 名簿だけを取り込んで出演順が未確定の日程（live_day.order_unset = 1）も同じく出さない（WHERE）。
 *   使い方: JOIN (" . HEADLINER_SQL . ") last ON last.live_day_id = b.live_day_id AND last.max_order = b.play_order
 */
const HEADLINER_SQL = 'SELECT b.live_day_id, MAX(b.play_order) AS max_order
    FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.order_unset = 0
    GROUP BY b.live_day_id, d.total_bands
    HAVING d.total_bands IS NULL OR COUNT(*) >= d.total_bands';

/**
 * 埋め込み表示（ほかのページのモーダルの <iframe> の中に出す）か。true を渡すとオンにする
 *   オンのときは、ヘッダー（ナビ）・フッター・チュートリアルを出さない（partials/header.php・footer.php が見る）
 *   static … 関数の中で、呼び出しをまたいで値を覚えておく変数
 */
function embed_mode(?bool $set = null): bool
{
    static $on = false;
    if ($set !== null) {
        $on = $set;
    }
    return $on;
}

/** 管理者ページ配下の画面の先頭に置くパンくず。$here があれば、その名前の1段下に置く */
function admin_crumbs(?string $here = null, ?string $href = null): string
{
    $html = '<nav class="crumbs"><a href="admin">管理者ページ</a>';
    if ($here !== null) {
        $html .= '<span>/</span>' . ($href !== null ? '<a href="' . h($href) . '">' . h($here) . '</a>' : '<span>' . h($here) . '</span>');
    }
    return $html . '</nav>';
}

/** ヘッダー（<html> 〜 <main>）を出す。$active はナビのどこを光らせるか */
function render_header(string $title, string $active = ''): void
{
    $pageTitle = $title;
    $activeNav = $active;
    require __DIR__ . '/../partials/header.php';
}

function render_footer(): void
{
    require __DIR__ . '/../partials/footer.php';
}

/** 「見つかりません」のページを 404 で出して終了する。$message = 「バンドが見つかりません」など、$backHref = 戻り先 */
function not_found_page(string $message, string $backHref = './'): never
{
    http_response_code(404);
    render_header('見つかりません');
    echo '<div class="empty card"><p class="empty__title">' . $message . '</p><a class="btn" href="' . $backHref . '">一覧へ戻る</a></div>';
    render_footer();
    exit;
}


/**
 * 取り込みのプレビュー・タイムテーブルの編集のフォームは入力欄が多い（数百個）。
 * PHP には「1回の POST で受け取れる項目数」の上限（php.ini の max_input_vars、XAMPP では 1000）があり、
 * 超えた分は「エラーも出さずに捨てられる」。名簿が大きいと登録内容が欠けてしまう。
 *
 * 対策: JavaScript が送信直前に全項目を JSON 1個（payload）にまとめて送る（assets/app.js）。
 * ここで JSON を元の $_POST と同じ形の配列に戻す。
 * JavaScript が動かないときは payload が無いので、普通の $_POST をそのまま使う。
 */
function read_form_input(): array
{
    $payload = $_POST['payload'] ?? null;
    if (!is_string($payload) || $payload === '') {
        return $_POST;
    }
    $pairs = json_decode($payload, true);
    if (!is_array($pairs)) {
        return $_POST;
    }
    // $pairs は [["tt[0][s][3][name]", "King Gnu"], ["action", "commit"], ...] の形
    $input = [];
    foreach ($pairs as $pair) {
        if (!is_array($pair) || count($pair) !== 2 || !is_string($pair[0]) || !is_string($pair[1])) {
            continue;
        }
        // "tt[0][s][3][name]" → ['tt', '0', 's', '3', 'name'] に分解
        if (!preg_match('/^([^\[\]]+)((?:\[[^\[\]]*\])*)$/', $pair[0], $m)) {
            continue;
        }
        preg_match_all('/\[([^\[\]]*)\]/', $m[2], $sub);
        $keys = array_merge([$m[1]], $sub[1]);

        // $input['tt']['0']['s']['3']['name'] = 'King Gnu' を、キーの数がいくつでも動くように書いたもの
        // $ref は「今いる場所」を指す参照。1段ずつ奥へ進んでいく
        $ref = &$input;
        foreach ($keys as $k) {
            if (!is_array($ref)) {
                $ref = [];
            }
            if ($k === '') {
                // "x[reason][]" の [] は「後ろに足す」（PHP の $_POST と同じ）。上書きすると最後の1つしか残らない
                $ref[] = null;
                $k = array_key_last($ref);
            }
            $ref = &$ref[$k];
        }
        $ref = $pair[1];
        unset($ref); // 参照を切っておかないと、次のループで上書き事故が起きる
    }
    return $input;
}

// 一般ユーザー表示の間は、どのページへの POST も保存させない（require_login を呼ばない API も含めるため、ここで全部まとめて止める）。
// const（PREVIEW_DENY）は上から順に定義されるので、ファイルの最後で呼ぶ
preview_guard();
