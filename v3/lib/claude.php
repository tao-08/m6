<?php
declare(strict_types=1);

/**
 * =====================================================================
 *  claude.php — Claude（AI）の Messages API を呼ぶ共通の関数
 * =====================================================================
 *  画像の読み取り（lib/import/ai_reader.php）とアーティストのふりがな（api_artist_kana.php）で使う。
 *  composer（公式 SDK）が使えないレンタルサーバーでも動くように、cURL で直接 HTTP を送っている。
 *  返事は JSON スキーマで形を固定する（output_config.format）→ 必ずその形の JSON が返る。
 *
 *  ※ API キーは config.php の anthropic.api_key（パスワードと同じ。git に入れない）
 * =====================================================================
 */

/** AI が断ったとき（stop_reason = refusal）の例外コード。呼ぶ側で用途に合ったメッセージに変える */
const CLAUDE_ERR_REFUSAL = 1;
/** 返事が max_tokens で途中で切れたときの例外コード */
const CLAUDE_ERR_MAX_TOKENS = 2;

/**
 * 料金（ドル / 100万トークン。2026-10 時点の Anthropic の公式価格）。in = 入力、out = 出力、cache = キャッシュ読み込み
 *   ウェブ検索は1回 $0.01（1,000回 $10）。円は yen_per_usd() で換算（ざっくりの目安）
 */
const CLAUDE_PRICES = [
    'claude-opus-5-5'   => ['in' => 4.00, 'out' => 20.00, 'cache' => 0.20],
    'claude-sonnet-5-5' => ['in' => 2.00, 'out' => 10.00, 'cache' => 0.20],
    'claude-haiku-5-5'  => ['in' => 0.10, 'out' => 0.50,  'cache' => 0.01],
];
const CLAUDE_WEB_SEARCH_USD = 0.01;
const CLAUDE_YEN_PER_USD = 150; // 管理者が変えていないときのレート

/** 円への換算レート（1ドルあたり）。管理者が gemini_usage.php で変えた値（app_setting）を優先する */
function yen_per_usd(): float
{
    try {
        $st = db()->prepare('SELECT setting_value FROM app_setting WHERE setting_key = ?');
        $st->execute(['yen_per_usd']);
        $v = $st->fetchColumn();
    } catch (Throwable $e) {
        $v = false;
    }
    return is_numeric($v) && (float)$v > 0 ? (float)$v : (float)CLAUDE_YEN_PER_USD;
}

/** レートを変える */
function set_yen_per_usd(float $rate, int $userId): void
{
    db()->prepare('INSERT INTO app_setting (setting_key, setting_value, updated_by) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)')
        ->execute(['yen_per_usd', rtrim(rtrim(number_format($rate, 2, '.', ''), '0'), '.'), $userId]);
}

/** 直前の claude_json() の使用量と実費（pause_turn で続けた分も合計）。まだ呼んでいなければ null */
function claude_last_usage(): ?array
{
    return $GLOBALS['claude_last_usage'] ?? null;
}

/** API の usage（1回分）から実費（ドル）を出す。値段の分からないモデルは Opus の値段で多めに見積もる */
function claude_usage_cost(string $model, array $u): float
{
    $p = CLAUDE_PRICES[$model] ?? CLAUDE_PRICES['claude-opus-5-5'];
    $in = (int)($u['input_tokens'] ?? 0);
    $write = (int)($u['cache_creation_input_tokens'] ?? 0); // キャッシュの書き込みは入力の 1.25 倍
    $read = (int)($u['cache_read_input_tokens'] ?? 0);
    $out = (int)($u['output_tokens'] ?? 0);
    $search = (int)($u['server_tool_use']['web_search_requests'] ?? 0);
    return ($in * $p['in'] + $write * $p['in'] * 1.25 + $read * $p['cache'] + $out * $p['out']) / 1e6 + $search * CLAUDE_WEB_SEARCH_USD;
}

/**
 * 画面で選べるモデル（モデル ID => 画面に出す名前）。料金表（CLAUDE_PRICES）にあるモデルだけ
 *   画面から送られてきたモデル名は、必ずこの一覧に無いと使わない（任意のモデル名を API に流させない）
 */
function claude_models(): array
{
    return ['claude-opus-5-5' => 'Opus', 'claude-sonnet-5-5' => 'Sonnet', 'claude-haiku-5-5' => 'Haiku'];
}

function claude_enabled(): bool
{
    return (string)(config('anthropic')['api_key'] ?? '') !== '';
}

/**
 * Claude に聞いて、スキーマどおりの JSON を連想配列で受け取る。
 * @param array $content  user メッセージの中身（text / image のブロックの配列）
 * @param array $schema   返事の形（JSON スキーマ）
 * @throws RuntimeException 失敗したとき（画面に出してよい日本語のメッセージ。code は CLAUDE_ERR_*）
 */
function claude_json(string $system, array $content, array $schema, int $maxTokens = 16000, int $timeoutSec = 180, ?string $model = null, array $tools = []): array
{
    if (!claude_enabled()) {
        throw new RuntimeException(error_detail('AI は現在使えません', 'config.php の anthropic.api_key が未設定です'));
    }
    if (!function_exists('curl_init')) {
        throw new RuntimeException(error_detail('AI は現在使えません', 'サーバーで cURL が使えません'));
    }
    $cfg = config('anthropic') ?? [];
    $body = [
        'model'      => $model ?? (string)($cfg['model'] ?? 'claude-opus-5-5'), // $model = 用途ごとに変えたいとき（BPM の推定は軽いモデルで足りる）
        'max_tokens' => $maxTokens,
        'system'     => $system,
        'messages'   => [['role' => 'user', 'content' => $content]],
        'output_config' => [
            'effort' => 'medium',
            'format' => ['type' => 'json_schema', 'schema' => $schema],
        ],
    ];
    // サーバー側のツール（ウェブ検索など）。検索は Anthropic のサーバーが実行して、結果を踏まえた返事が返ってくる
    //   ツールと一緒だとスキーマの文法が大きすぎて 400 になることがある（大きなスキーマ + 検索）ので、
    //   ツールがあるときは形の固定（output_config.format）をやめ、スキーマを文章で渡して返事の JSON を取り出す
    $schemaText = "

最終的な返事は、次の JSON スキーマに合う JSON だけを出力する（前置き・説明・コードブロックは付けない）:
" . json_encode($schema, JSON_UNESCAPED_UNICODE);
    if ($tools) {
        $body['tools'] = $tools;
        unset($body['output_config']['format']);
        $body['system'] .= $schemaText;
    }
    // プロンプトキャッシュ: 指示文（ツール + system）までを5分間覚えてもらい、同じ指示での再呼び出し・pause_turn の続きで入力代を約1/10にする
    //   最小の長さに届かないときは黙ってキャッシュされないだけ（エラーにはならない）
    $body['system'] = [['type' => 'text', 'text' => $body['system'], 'cache_control' => ['type' => 'ephemeral']]];
    // AI が安全上の理由で断ったとき、自動で別のモデルに回してもらう
    // Haiku にはこの仕組みが無い（送るとエラーになる）ので、Haiku 以外のときだけ付ける
    $useFallback = !str_starts_with($body['model'], 'claude-haiku');
    if ($useFallback) {
        $body['fallbacks'] = 'default';
    }
    // 返事を待つ間に PHP の実行時間の上限（レンタルサーバーだと 30 秒など）で止められないようにする
    @set_time_limit($timeoutSec + 30);
    $total = ['model' => $body['model'], 'input_tokens' => 0, 'output_tokens' => 0, 'cache_read_input_tokens' => 0, 'web_search_requests' => 0, 'usd' => 0.0];

    // pause_turn（サーバーツールの処理が長引いて一旦止まった）のときは、そこまでの返事を assistant として足して続きを頼む（最大3回）
    for ($round = 0; ; $round++) {
        $ch = curl_init('https://api.anthropic.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            CURLOPT_TIMEOUT        => $timeoutSec,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER     => [
                'content-type: application/json',
                'x-api-key: ' . (string)$cfg['api_key'],
                'anthropic-version: 2023-06-01',
                ...($useFallback ? ['anthropic-beta: server-side-fallback-2026-07-01'] : []),
            ],
        ]);
        $raw = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($raw === false) {
            error_log('Claude API curl: ' . curl_error($ch));
            throw new RuntimeException('エラー：接続 AI につながりませんでした。時間をおいて試してください');
        }
        $res = json_decode((string)$raw, true);
        // スキーマが大きすぎて形の固定ができない（400「compiled grammar is too large」）ときは、ツールありのときと同じくスキーマを文章で渡してやり直す
        if ($status === 400 && isset($body['output_config']['format']) && str_contains((string)$raw, 'grammar is too large')) {
            unset($body['output_config']['format']);
            $body['system'][0]['text'] .= $schemaText;
            continue;
        }
        if ($status !== 200 || !is_array($res)) {
            // エラーの中身（API キーの間違いなど）は管理者にしか意味がないので、画面にはざっくり出してログに残す
            error_log('Claude API error ' . $status . ': ' . substr((string)$raw, 0, 1000));
            $msg = match (true) {
                $status === 401 => error_detail('AI は現在使えません', 'AI の API キーが正しくありません'),
                $status === 429 => 'エラー：429 AI が混み合っているか、利用上限に達しました。時間をおいて試してください',
                $status >= 500  => "エラー：{$status} AI 側で一時的な問題が起きています。時間をおいて試してください",
                default         => "エラー：{$status} AI が依頼を受け付けませんでした",
            };
            throw new RuntimeException($msg);
        }
        // 使用量を足していく。断られて別のモデルに回ったときは、実際に答えたモデル（$res['model']）の値段で数える
        $u = is_array($res['usage'] ?? null) ? $res['usage'] : [];
        $served = (string)($res['model'] ?? $body['model']);
        $total['model'] = $served;
        $total['input_tokens'] += (int)($u['input_tokens'] ?? 0) + (int)($u['cache_creation_input_tokens'] ?? 0);
        $total['output_tokens'] += (int)($u['output_tokens'] ?? 0);
        $total['cache_read_input_tokens'] += (int)($u['cache_read_input_tokens'] ?? 0);
        $total['web_search_requests'] += (int)($u['server_tool_use']['web_search_requests'] ?? 0);
        $total['usd'] += claude_usage_cost($served, $u);
        $total['yen'] = round($total['usd'] * yen_per_usd(), 1);
        $GLOBALS['claude_last_usage'] = $total;
        if (($res['stop_reason'] ?? '') !== 'pause_turn' || $round >= 3) {
            break;
        }
        $asst = $res['content'] ?? [];
        // 続きの依頼では、ここまでの検索結果（大きい）をキャッシュさせる。印は system と合わせて最大4つ（続きは最大3回）。thinking には付けられない
        $last = array_key_last($asst);
        if ($last !== null && !in_array($asst[$last]['type'] ?? '', ['thinking', 'redacted_thinking'], true)) {
            $asst[$last]['cache_control'] = ['type' => 'ephemeral'];
        }
        $body['messages'][] = ['role' => 'assistant', 'content' => $asst];
    }

    $stop = $res['stop_reason'] ?? '';
    if ($stop === 'refusal') {
        throw new RuntimeException('AI が回答を断りました', CLAUDE_ERR_REFUSAL);
    }
    if ($stop === 'max_tokens') {
        throw new RuntimeException('AI の返事が長すぎて途中で切れました', CLAUDE_ERR_MAX_TOKENS);
    }
    // content には思考（thinking）のブロックなども入るので、最後の text ブロックを答えとして使う
    $text = null;
    foreach ($res['content'] ?? [] as $block) {
        if (($block['type'] ?? '') === 'text') {
            $text = (string)$block['text'];
        }
    }
    $data = $text === null ? null : json_decode($text, true);
    if (!is_array($data) && $text !== null && preg_match('/\{.*\}/s', $text, $m)) { // 前置きやコードブロックが付いていたら、最初の { から最後の } までを読む
        $data = json_decode($m[0], true);
    }
    if (!is_array($data)) {
        throw new RuntimeException('AI の返事を読み取れませんでした。もう一度試してください');
    }
    return $data;
}

/**
 * 曲名から「ふりがなを付ける部分」だけを取り出す。
 * 後ろにつく括弧・ダッシュ・フューチャリングと、それ以降は読まない（例: 「群青 (Live)」→「群青」、「Hello（feat. X）」→「Hello」、「Hey Jude - Remastered」→「Hey Jude」）。
 *   ・括弧は ( （ [ ［ 【 〔 の最初の1つ。そこから最後までを捨てる
 *   ・ダッシュは - – — の前後に空白があるものだけ（「Re-Birth」のような語中のハイフンは切らない）
 *   ・feat. / ft. / featuring / フューチャリング / フィーチャリング も、前に空白があればそこから後ろを捨てる（「Hello feat. X」→「Hello」）
 *   ・先頭が括弧の曲名（「(I Can't Get No) Satisfaction」）は消えないよう、括弧の前に文字があるときだけ切る
 *   ・曲名のふりがな（song_kana）は元の曲名ごとに保存する。ここで作るのは AI に読ませる部分だけ
 */
function song_kana_core(string $title): string
{
    // ^(.*?\S) … 先頭から、最初の括弧の手前まで（最低1文字は空白以外を含む）
    // (?:\s*[括弧]|\s+[ダッシュ]\s) … 括弧、前後が空白のダッシュ、または feat./ft./featuring/フューチャリング/フィーチャリング（前に空白があるもの）のうち、先に出てきた方。そこから最後まで捨てる（s = 改行も . に含める / i = 大文字小文字を区別しない / u = UTF-8）
    if (preg_match('/^(.*?\S)(?:\s*[(（\[［【〔]|\s+[-–—]\s|\s+(?:(?:feat|ft)\.|(?:feat|ft|featuring|フューチャリング|フィーチャリング)(?=\s|$))).*$/siu', $title, $m)) {
        return trim($m[1]);
    }
    return trim($title);
}

/**
 * 曲名のカタカナの部分は、AI がひらがなで返してきても、読みもカタカナに直す。
 *   例: 「少年ハート」→ AI が「しょうねんはーと」と返しても「しょうねんハート」にする
 * 曲名にあるカタカナのかたまり（ラン）ごとに、読みの中から同じ音のひらがなを前から順に探して置き換える。
 *   ・すでにカタカナで入っていたらそのまま（ひらがなの別の場所を誤って直さない）
 */
function song_kana_keep_katakana(string $title, string $kana): string
{
    if (!preg_match_all('/[\x{30A1}-\x{30FA}ー]+/u', $title, $m)) {
        return $kana; // カタカナが無い曲名は何もしない
    }
    $cursor = 0; // 読みの中で、どこまで見たか（同じ音が2回出てきても順番に直すため）
    foreach ($m[0] as $run) {
        $pos = mb_strpos($kana, $run, $cursor);
        if ($pos !== false) { // すでにカタカナで入っている
            $cursor = $pos + mb_strlen($run);
            continue;
        }
        $hira = mb_convert_kana($run, 'c'); // カタカナ → ひらがな（探すため）
        $pos = mb_strpos($kana, $hira, $cursor);
        if ($pos !== false) {
            $kana = mb_substr($kana, 0, $pos) . $run . mb_substr($kana, $pos + mb_strlen($hira));
            $cursor = $pos + mb_strlen($run);
        }
    }
    return $kana;
}

/**
 * そのアーティスト名にどんなふりがなを付けるか。
 *   'none'     … ひらがな・カタカナだけの名前（ヨルシカ など）。読みはそのままなので付けない
 *   'katakana' … 英字が入っている名前（Oasis → オアシス）。漢字と日本語読みの数字の部分だけはひらがな、かなの部分はそのまま
 *                （ヤバイTシャツ屋さん → ヤバイティーシャツやさん、Official髭男dism → オフィシャルひげだんディズム）
 *   'hiragana' … それ以外（漢字が入っている名前。米津玄師 → よねづけんし）
 */
function artist_kana_style(string $name): string
{
    if (preg_match('/\p{Latin}/u', $name)) {
        return 'katakana';
    }
    // かな・長音と、記号・空白・数字（おたくフレンズ! など）だけなら付けない
    if (preg_match('/^[\p{Hiragana}\p{Katakana}ー\p{P}\p{S}\p{Z}\p{N}]+$/u', $name) && preg_match('/[\p{Hiragana}\p{Katakana}]/u', $name)) {
        return 'none';
    }
    return 'hiragana';
}

/** AI で一度にふりがなを付ける数（多すぎると返事が途中で切れる・待ち時間が延びる） */
const KANA_AI_BATCH = 150;

/**
 * ふりがなが空で、付ける必要がある名前（かなだけの名前は付けないので除く。artist_kana_style）。kana.php・artists.php・songs.php が使う
 * @param string $kind 'artist' = artist.name_kana が空のアーティスト / 'song' = song_kana に無い曲名（セットリスト + 楽曲データベース）
 * @return string[]
 */
function kana_needing(PDO $pdo, string $kind): array
{
    if ($kind === 'song') {
        require_once __DIR__ . '/repository.php'; // song_db_extra_sql()
        $names = $pdo->query('SELECT u.title FROM (SELECT title FROM song WHERE is_se = 0 UNION SELECT x.title FROM (' . song_db_extra_sql() . ') x) u
            LEFT JOIN song_kana k ON k.title = u.title WHERE k.title IS NULL AND u.title <> \'\'')->fetchAll(PDO::FETCH_COLUMN);
    } else {
        $names = $pdo->query('SELECT name FROM artist WHERE name_kana IS NULL ORDER BY artist_id')->fetchAll(PDO::FETCH_COLUMN);
    }
    // 曲名は後ろの括弧・ダッシュ以降を除いた部分で判定する（「あいう (Live)」は括弧を除けばかなだけ → 付けない）
    return array_values(array_filter($names, static fn($n) => artist_kana_style($kind === 'song' ? song_kana_core((string)$n) : (string)$n) !== 'none'));
}

/**
 * アーティスト名（$kind = 'song' なら曲名）のふりがなを AI に付けてもらう（英字の名前はカタカナ、それ以外はひらがな。かなだけの名前は送らない）。まとめて1回のリクエストで送る。
 * @param string[] $names アーティスト名・曲名
 * @return array<string, string> 名前 => ふりがな（AI が返さなかった名前は入らない）
 */
function claude_artist_kana(array $names, string $kind = 'artist'): array
{
    // AI に読ませる文字列。曲名は後ろの括弧・ダッシュ以降を除く（アーティスト名はそのまま）
    $core = static fn(string $n): string => $kind === 'song' ? song_kana_core($n) : $n;
    $names = array_values(array_unique(array_filter($names, static fn($n) => is_string($n) && $n !== '' && artist_kana_style($core($n)) !== 'none')));
    if (!$names) {
        return [];
    }
    $sendMap = []; // AI に送る文字列 => その読みを使う元の名前（「群青」と「群青 (Live)」は同じ読みを共有する）
    foreach ($names as $n) {
        $sendMap[$core($n)][] = $n;
    }
    $send = array_map('strval', array_keys($sendMap)); // 「1975」のような名前はキーが int になるので文字列に戻す
    $system = <<<'PROMPT'
あなたは日本の軽音サークルのデータベースで、アーティスト名（バンド名・歌手名）に「ふりがな」を付ける係です。
ふりがなは、サイトの一覧を名前順（あいうえお順）に並べることと、ひらがなで検索できるようにすることに使います。

- 英字（アルファベット）が入っている名前は、英字の部分をカタカナ、漢字の部分をひらがなにし、ひらがな・カタカナの部分は名前のとおりに書く
  （例: Oasis → オアシス、ヤバイTシャツ屋さん → ヤバイティーシャツやさん、Official髭男dism → オフィシャルひげだんディズム、銀杏BOYZ → ぎんなんボーイズ）
- 英字が入っていない名前は、全部ひらがなで書く（例: 米津玄師 → よねづけんし、緑黄色社会 → りょくおうしょくしゃかい）
- 伸ばす音は「ー」。記号・空白・句読点は入れない
- 公式の読みがあればそれを使う（例: [ALEXANDROS] → アレキサンドロス）
- 数字の部分はその名前での読み方にする。日本語読みならひらがな、英語読みならカタカナで書く（例: MONGOL800 → モンゴルはっぴゃく、171 → いちななーいち、10-FEET → テンフィート、AKB48 → エーケービーフォーティーエイト）
- 表記ゆれや書き間違いの名前も、正しいアーティストの読みにする（例: RADWINPS → ラッドウィンプス）
- 読みに自信がない名前は unsure を true にする
- 渡された名前は全部、name をそのまま（1文字も変えずに）返す
PROMPT;
    if ($kind === 'song') {
        // 規則はアーティスト名と同じ（英字はカタカナ・それ以外はひらがな）。例が名前向けなので曲名向けの注意を足す
        $system = str_replace('アーティスト名（バンド名・歌手名）', '曲名', $system);
        // 「英字が入っていない名前は全部ひらがな」は曲名では当てはまらない（カタカナの部分はカタカナのまま）ので差し替える
        $system = str_replace(
            '- 英字が入っていない名前は、全部ひらがなで書く（例: 米津玄師 → よねづけんし、緑黄色社会 → りょくおうしょくしゃかい）',
            '- 英字が入っていない曲名は、漢字の部分だけひらがなにし、ひらがなの部分はそのまま、カタカナの部分は読みもカタカナのまま書く（ひらがなに直さない）'
            . '（例: 群青 → ぐんじょう、少年ハート → しょうねんハート、恋するフォーチュンクッキー → こいするフォーチュンクッキー）',
            $system
        ) . <<<'PROMPT'
- 曲名の読みは、その曲で歌われている・公式に示されている読みを使う（例: 残酷な天使のテーゼ → ざんこくなてんしのテーゼ、群青 → ぐんじょう）
- カタカナの部分は必ずカタカナで書く（ひらがなにしない）
- 曲名の後ろの括弧・「 - 」・feat.（フューチャリング）以降の書き添えは、あらかじめ除いて渡している（読まなくてよい）
PROMPT;
    }
    $schema = [
        'type' => 'object',
        'properties' => [
            'items' => [
                'type' => 'array',
                'items' => [
                    'type' => 'object',
                    'properties' => [
                        'name'   => ['type' => 'string'],
                        'kana'   => ['type' => 'string'],
                        'unsure' => ['type' => 'boolean'],
                    ],
                    'required' => ['name', 'kana', 'unsure'],
                    'additionalProperties' => false,
                ],
            ],
        ],
        'required' => ['items'],
        'additionalProperties' => false,
    ];
    $content = [['type' => 'text', 'text' => '次の' . ($kind === 'song' ? '曲名' : 'アーティスト名') . "にふりがなを付けてください。\n" . implode("\n", $send)]];
    try {
        $data = claude_json($system, $content, $schema, 16000, 120);
    } catch (RuntimeException $e) {
        if ($e->getCode() === CLAUDE_ERR_MAX_TOKENS) {
            throw new RuntimeException('一度に送った名前が多すぎました。少しずつ試してください');
        }
        throw $e;
    }
    $out = [];
    foreach ($data['items'] ?? [] as $it) {
        $name = (string)($it['name'] ?? ''); // AI に送った文字列（曲名なら括弧以降を除いたもの）
        // かな・長音だけにする（AI が記号を混ぜても並べ替えが崩れないように）
        $kana = preg_replace('/[^\p{Hiragana}\p{Katakana}ー]/u', '', (string)($it['kana'] ?? ''));
        $hasKatakana = (bool)preg_match('/[\x{30A1}-\x{30FA}]/u', $name); // 曲名にカタカナがあるか
        if (artist_kana_style($name) === 'hiragana' && !($kind === 'song' && $hasKatakana)) {
            $kana = mb_convert_kana($kana, 'c');        // 英字が無い名前は全部ひらがな（曲名はカタカナが入っているとき除く）
        } elseif (!preg_match('/[\x{3041}-\x{309F}\x{3400}-\x{9FFF}0-9０-９]/u', $name)) { // ひらがな・漢字・数字の範囲（\p{Han} だと「・」まで当たる）
            $kana = mb_convert_kana($kana, 'C');        // 英字とカタカナだけの名前は全部カタカナ（漢字・ひらがな・数字が混ざる名前は AI の書き分けのまま）
        }
        if ($kind === 'song') {
            $kana = song_kana_keep_katakana($name, $kana); // 曲名のカタカナの部分は、読みもカタカナ
        }
        // The で始まる名前は「ザ ビートルズ」のように冠詞のあとを空ける（空白は上で消しているので付け直す）
        if (preg_match('/^the\s/i', $name)) {
            $kana = preg_replace('/^(ザ|ジ)(?=.)/u', '$1 ', $kana);
        }
        if (isset($sendMap[$name]) && $kana !== '' && mb_strlen($kana) <= 100) {
            foreach ($sendMap[$name] as $orig) { // 括弧付きの曲名も含め、元の名前ごとに読みを返す
                $out[$orig] = $kana;
            }
        }
    }
    return $out;
}
