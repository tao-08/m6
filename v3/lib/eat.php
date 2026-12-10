<?php
/**
 * =====================================================================
 *  lib/eat.php — おすすめ飲食店（eat.php・api_eat_search.php）の部品
 * =====================================================================
 *  ・地図は Leaflet + OpenStreetMap（スタジオマップと同じ）。お店の検索だけ Google の Places API (New) を使う
 *  ・Google への問い合わせはサーバー（PHP）からだけ行う → API キーはブラウザに出ない
 *    キーは config.php の places.api_key。空なら drive / youtube の api_key を使う（lib/sched_fare.php と同じ順）
 *    Google Cloud Console で、そのキーのプロジェクトの「Places API (New)」を有効にし、キーの「APIの制限」に足す
 *
 *  ★ 「クライアント（ブラウザ）を信用するな」（lib/itunes.php と同じ考え方）
 *    投稿のとき、座標はブラウザの値を使わず、サーバーが Google の Place ID から取り直す。
 *    店名・住所は最初の投稿者が直せる（空なら Google の値）。→ 遠く離れた座標を送り込まれても保存されない
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/board.php'; // 通報の理由（BOARD_REPORT_REASONS）と信号・モーダルの HTML
require_once __DIR__ . '/studio_info.php'; // studio_campuses()（明治大学の4キャンパス）

/** ジャンル。キー => 名前。キーは DB（eat_review.genre）と CSS のクラス（eat-g--キー）に使う */
const EAT_GENRES = [
    'ramen'   => 'ラーメン',
    'teishoku' => '和食・定食',
    'curry'   => 'カレー',
    'western' => '洋食・イタリアン',
    'chinese' => '中華',
    'sushi'   => '寿司・海鮮',
    'cafe'    => 'カフェ・甘味',
    'izakaya' => '居酒屋・バー',
    'other'   => 'その他',
];

/** ジャンルのタグの色（app.css の tag--c-◯◯。お知らせのカテゴリと同じ色の組） */
const EAT_GENRE_COLORS = [
    'ramen' => 'red', 'teishoku' => 'green', 'curry' => 'yellow', 'western' => 'orange', 'chinese' => 'pink',
    'sushi' => 'blue', 'cafe' => 'brown', 'izakaya' => 'purple', 'other' => 'gray',
];

/** ピンのアイコン。Material Symbols の名前、または eat.js の PIN_SVG のキー（matsu=松 / raimon=雷文 / fish=魚 / gravy=ルー入れ / beer=ジョッキ） */
const EAT_GENRE_ICONS = [
    'ramen' => 'ramen_dining', 'teishoku' => 'matsu', 'curry' => 'gravy', 'western' => 'lunch_dining', 'chinese' => 'raimon',
    'sushi' => 'fish', 'cafe' => 'local_cafe', 'izakaya' => 'beer', 'other' => 'restaurant',
];

/** 1人あたりの予算。キー => 表示 */
const EAT_PRICES = [1 => '〜¥1,000', 2 => '¥1,000〜2,000', 3 => '¥2,000〜'];

/** キャンパスからこの距離（km）より遠いお店は投稿できない */
const EAT_RADIUS_KM = 2.0;

/** 営業時間の自動更新（lib/eat_hours_cron.php）。Google の料金（Place Details Enterprise: 月1,000回まで無料）に収まるよう、間隔と1回の件数を決める */
const EAT_HOURS_REFRESH_DAYS = 30; // 取ってからこの日数がたったお店を取り直す
const EAT_HOURS_MONTHLY_LIMIT = 1000; // 営業時間つきで Google を呼ぶ月の上限（Place Details Enterprise の無料枠）。超えたら営業時間なしで呼ぶ
const EAT_HOURS_BATCH = 100;       // 1回の実行で取り直す最大件数（暴走しても課金が膨らまないように）
const EAT_HOURS_ACTIVE_DAYS = 365; // 口コミがこの日数以内にあるお店だけ取り直す

/** 1人が1分間に検索できる回数（Google の料金が増えすぎないように） */
const EAT_SEARCH_PER_MIN = 20;

/** Google のジャンル（primaryType）から、こちらのジャンルの初期値を推測する。合わなければ null */
function eat_guess_genre(string $type): ?string
{
    $map = [
        'ramen'    => '/ramen|noodle/',
        'curry'    => '/curry|indian/',
        'sushi'    => '/sushi|seafood/',
        'chinese'  => '/chinese/',
        'western'  => '/italian|pizza|french|western|steak|hamburger|american|spanish/',
        'cafe'     => '/cafe|coffee|bakery|dessert|tea|ice_cream|confection/',
        'izakaya'  => '/bar|pub|izakaya|wine/',
        'teishoku' => '/japanese|tonkatsu|udon|soba|yakiniku|tempura|donburi|yakitori/',
    ];
    foreach ($map as $genre => $re) {
        if (preg_match($re, $type)) {
            return $genre;
        }
    }
    return null;
}

/** 2点間の距離（km）。地球を球として計算する（ハバーサインの公式）。数 km の範囲なら誤差は気にしなくてよい */
function eat_distance_km(float $lat1, float $lng1, float $lat2, float $lng2): float
{
    $rad = M_PI / 180;
    $a = sin(($lat2 - $lat1) * $rad / 2) ** 2
        + cos($lat1 * $rad) * cos($lat2 * $rad) * sin(($lng2 - $lng1) * $rad / 2) ** 2;
    return 2 * 6371 * asin(min(1.0, sqrt($a)));
}

/** エリア（タブ）の一覧 = 4キャンパス + 新宿。新宿は univ = false（地図に大学の吹き出しを出さない）。座標は新宿駅 */
function eat_areas(): array
{
    return [['name' => '新宿', 'lat' => 35.690921, 'lng' => 139.700258, 'fit' => true, 'univ' => false], ...studio_campuses()];
}

/** エリア名 => エリア（eat_areas() の1件）。名前が違えば null */
function eat_campus(string $name): ?array
{
    foreach (eat_areas() as $c) {
        if ($c['name'] === $name) {
            return $c;
        }
    }
    return null;
}

/** いちばん近いキャンパスの名前。EAT_RADIUS_KM より遠ければ null */
function eat_nearest_campus(float $lat, float $lng): ?string
{
    $best = null;
    $bestKm = INF;
    foreach (eat_areas() as $c) {
        $km = eat_distance_km($lat, $lng, (float)$c['lat'], (float)$c['lng']);
        if ($km < $bestKm) {
            $best = $c['name'];
            $bestKm = $km;
        }
    }
    return $bestKm <= EAT_RADIUS_KM ? $best : null;
}

/** 徒歩の目安（分）。直線距離 × 1.25（道の曲がり）を分速 80m で割る（不動産の表示と同じ分速） */
function eat_walk_min(float $km): int
{
    return max(1, (int)round($km * 1000 * 1.25 / 80));
}

/** Google の Place ID の形か（英数字と _ - だけ。長さは Google の実際の ID に余裕を持たせた上限） */
function eat_valid_place_id(string $id): bool
{
    return (bool)preg_match('/\A[A-Za-z0-9_-]{10,255}\z/', $id);
}

/** Places API のキー。無ければ RuntimeException */
function eat_google_key(): string
{
    $key = (string)((config('places')['api_key'] ?? '') ?: (config('drive')['api_key'] ?? '') ?: (config('youtube')['api_key'] ?? ''));
    if ($key === '') {
        throw new RuntimeException(error_detail('お店の検索は現在使えません', 'config.php の places.api_key が未設定です'));
    }
    return $key;
}

/**
 * Places API (New) を呼ぶ。返ってきた JSON（配列）を返す。失敗したら RuntimeException
 *   $fields = X-Goog-FieldMask（返してほしい項目だけを書く。項目が多いほど料金の区分が上がる）
 *   $body   = POST の本文。null なら GET
 */
function eat_places_request(string $url, string $fields, ?array $body = null): array
{
    if (!function_exists('curl_init')) {
        throw new RuntimeException(error_detail('お店の検索は現在使えません', 'サーバーで cURL が使えません'));
    }
    $ch = curl_init($url);
    $headers = ['X-Goog-Api-Key: ' . eat_google_key(), 'X-Goog-FieldMask: ' . $fields];
    $opts = [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5];
    if ($body !== null) {
        $headers[] = 'Content-Type: application/json';
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE);
    }
    $opts[CURLOPT_HTTPHEADER] = $headers;
    curl_setopt_array($ch, $opts);
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $json = $raw === false ? null : json_decode((string)$raw, true);
    if ($raw === false || $status >= 400 || !is_array($json)) {
        // 原因（キーの制限・API の無効など）はログにだけ残す。画面には中の仕組みを出さない
        error_log('eat_places_request: HTTP ' . $status . ' ' . mb_substr((string)$raw, 0, 300));
        throw new RuntimeException('お店を検索できませんでした', $status); // $status = HTTP の番号（404 = お店が無い）
    }
    return $json;
}

/**
 * キャンパスの近くでお店を検索する。[['id', 'name', 'address', 'km', 'genre'], ...]（近い順）
 *   locationRestriction（長方形）でキャンパスの周り EAT_RADIUS_KM の範囲に絞る。円が使えるのは locationBias だけなので四角で囲む
 */
function eat_search(string $q, array $campus): array
{
    $dLat = EAT_RADIUS_KM / 111.0;                                    // 緯度 1度 ≒ 111km
    $dLng = EAT_RADIUS_KM / (111.0 * cos(deg2rad((float)$campus['lat']))); // 経度 1度の長さは緯度で縮む
    $json = eat_places_request(
        'https://places.googleapis.com/v1/places:searchText',
        'places.id,places.displayName,places.formattedAddress,places.location,places.primaryType',
        [
            'textQuery' => $q,
            'languageCode' => 'ja',
            'regionCode' => 'JP',
            'maxResultCount' => 10,
            'locationRestriction' => ['rectangle' => [
                'low'  => ['latitude' => $campus['lat'] - $dLat, 'longitude' => $campus['lng'] - $dLng],
                'high' => ['latitude' => $campus['lat'] + $dLat, 'longitude' => $campus['lng'] + $dLng],
            ]],
        ]
    );
    $out = [];
    foreach ($json['places'] ?? [] as $p) {
        $lat = $p['location']['latitude'] ?? null;
        $lng = $p['location']['longitude'] ?? null;
        if (!is_string($p['id'] ?? null) || !is_numeric($lat) || !is_numeric($lng)) {
            continue;
        }
        $out[] = [
            'id' => $p['id'],
            'name' => (string)($p['displayName']['text'] ?? ''),
            'address' => eat_short_address((string)($p['formattedAddress'] ?? '')),
            'km' => round(eat_distance_km((float)$campus['lat'], (float)$campus['lng'], (float)$lat, (float)$lng), 2),
            'genre' => eat_guess_genre((string)($p['primaryType'] ?? '')),
        ];
    }
    usort($out, fn($a, $b) => $a['km'] <=> $b['km']);
    return $out;
}

/**
 * Place ID からお店の情報を取り直す（投稿のとき）。['name', 'address', 'lat', 'lng', 'maps_url', 'hours']
 *   見つからない・形がおかしければ RuntimeException
 */
function eat_place_details(string $placeId, bool $withHours = true): array
{
    $p = eat_places_request(
        'https://places.googleapis.com/v1/places/' . rawurlencode($placeId) . '?languageCode=ja&regionCode=JP',
        'id,displayName,formattedAddress,location,googleMapsUri' . ($withHours ? ',regularOpeningHours.weekdayDescriptions' : '') // 営業時間を足すと料金の区分が上がる
    );
    $lat = $p['location']['latitude'] ?? null;
    $lng = $p['location']['longitude'] ?? null;
    $name = trim((string)($p['displayName']['text'] ?? ''));
    if ($name === '' || !is_numeric($lat) || !is_numeric($lng)) {
        throw new RuntimeException('お店の情報を取得できませんでした');
    }
    $url = (string)($p['googleMapsUri'] ?? '');
    return [
        'name' => mb_substr($name, 0, 120),
        'address' => mb_substr(eat_short_address((string)($p['formattedAddress'] ?? '')), 0, 255),
        'lat' => (float)$lat,
        'lng' => (float)$lng,
        'maps_url' => str_starts_with($url, 'https://') ? mb_substr($url, 0, 500) : '', // https のリンクだけ残す
        'hours' => eat_hours_json($p),
    ];
}

/** Places の応答から営業時間を取り出す。月→日の7件そろったときだけ JSON で返す（今日の分を曜日の番号で引くため）。無ければ null */
function eat_hours_json(array $p): ?string
{
    $days = $p['regularOpeningHours']['weekdayDescriptions'] ?? [];
    if (!is_array($days) || count($days) !== 7 || array_filter($days, 'is_string') !== $days) {
        return null;
    }
    return json_encode(array_map(fn($d) => mb_substr($d, 0, 80), array_values($days)), JSON_UNESCAPED_UNICODE);
}

/**
 * 営業時間つきで Google を呼ぶ1回分を、今月の上限の中で確保する。確保できたら true（呼んでよい）、上限なら false
 *   UPDATE の WHERE で「上限未満のときだけ +1」にしているので、同時に呼ばれても上限を超えない。呼びに行って失敗した分も数える（多めに数える側）
 *   月は日本時間のカレンダー月。Google の請求の月とは数時間ずれる
 */
function eat_hours_reserve(PDO $pdo): bool
{
    $month = date('Y-m');
    $pdo->prepare('INSERT IGNORE INTO eat_hours_usage (month, calls) VALUES (?, 0)')->execute([$month]);
    $st = $pdo->prepare('UPDATE eat_hours_usage SET calls = calls + 1 WHERE month = ? AND calls < ?');
    $st->execute([$month, EAT_HOURS_MONTHLY_LIMIT]);
    return $st->rowCount() === 1;
}

/** 営業時間だけを取り直す（Place Details Enterprise の1回分）。お店が無ければ RuntimeException（code 404） */
function eat_place_hours(string $placeId): ?string
{
    return eat_hours_json(eat_places_request(
        'https://places.googleapis.com/v1/places/' . rawurlencode($placeId) . '?languageCode=ja&regionCode=JP',
        'regularOpeningHours.weekdayDescriptions'
    ));
}

/** 住所の頭の「日本、〒123-4567 」を落とす（画面が長くなるだけで、近所のお店では要らない） */
function eat_short_address(string $addr): string
{
    return trim((string)preg_replace('/\A日本、\s*(〒\d{3}-\d{4}\s*)?/u', '', $addr));
}

/**
 * 検索の回数制限。1人1分 EAT_SEARCH_PER_MIN 回まで。超えたら false
 *   セッションに「直近1分の検索の時刻」を覚える（DB を使わない簡易版。ログインしている人だけが使う API なので十分）
 */
function eat_search_allowed(): bool
{
    $now = time();
    $log = array_values(array_filter($_SESSION['eat_search'] ?? [], fn($t) => is_int($t) && $t > $now - 60));
    if (count($log) >= EAT_SEARCH_PER_MIN) {
        $_SESSION['eat_search'] = $log;
        return false;
    }
    $log[] = $now;
    $_SESSION['eat_search'] = $log;
    return true;
}

/**
 * キャンパスのお店と口コミ。お店ごとに reviews（新しい順）と平均点・件数をまとめて返す（並びは最後の投稿が新しい順）
 *   1回の SQL で口コミを全部読み、PHP でお店ごとに分ける（お店の数だけ SQL を投げる N+1 問題を避ける）
 */
function eat_places(PDO $pdo, string $campus, int $userId): array
{
    $st = $pdo->prepare('SELECT p.eat_place_id, p.google_place_id, p.name, p.address, p.lat, p.lng, p.maps_url, p.hours,
            r.eat_review_id, r.user_id, r.genre, r.price, r.rating, r.menu, r.comment, r.updated_at, u.name AS author
        FROM eat_place p JOIN eat_review r ON r.eat_place_id = p.eat_place_id
        LEFT JOIN user_account u ON u.user_id = r.user_id
        WHERE p.campus = ?
        ORDER BY r.updated_at DESC, r.eat_review_id DESC');
    $st->execute([$campus]);
    $c = eat_campus($campus);
    $places = [];
    foreach ($st->fetchAll() as $r) {
        $id = (int)$r['eat_place_id'];
        if (!isset($places[$id])) {
            $km = $c ? eat_distance_km((float)$c['lat'], (float)$c['lng'], (float)$r['lat'], (float)$r['lng']) : 0.0;
            $places[$id] = [
                'id' => $id, 'gid' => $r['google_place_id'], 'name' => $r['name'], 'address' => $r['address'],
                'lat' => (float)$r['lat'], 'lng' => (float)$r['lng'], 'maps_url' => $r['maps_url'],
                'today' => ($today = eat_today_label($r['hours'])), 'open' => eat_is_open($today), 'walk' => eat_walk_min($km), 'latest' => $r['updated_at'], 'reviews' => [],
            ];
        }
        $places[$id]['reviews'][] = [
            'id' => (int)$r['eat_review_id'], 'mine' => (int)$r['user_id'] === $userId,
            'genre' => $r['genre'], 'price' => (int)$r['price'], 'rating' => (int)$r['rating'],
            'menu' => $r['menu'], 'comment' => $r['comment'], 'date' => $r['updated_at'], 'author' => $r['author'] ?? '退会ユーザー', // 画面に出すのは「匿名を表示」の管理者だけ（eat.php）
        ];
    }
    $ids = [];
    foreach ($places as $p) {
        foreach ($p['reviews'] as $r) {
            $ids[] = $r['id'];
        }
    }
    $reports = eat_report_counts($pdo, $userId, $ids);
    foreach ($places as &$p) {
        foreach ($p['reviews'] as &$r) {
            $r['report'] = $reports[$r['id']] ?? [];
        }
        unset($r);
        $n = count($p['reviews']);
        $p['count'] = $n;
        $p['avg'] = round(array_sum(array_column($p['reviews'], 'rating')) / $n, 1);
        $p['genre'] = eat_mode(array_column($p['reviews'], 'genre'));       // いちばん多いジャンル
        $p['price'] = (int)eat_mode(array_column($p['reviews'], 'price'));  // いちばん多い予算
    }
    unset($p); // 参照（&$p）を切っておく。残すと、あとで $p に代入したとき最後の要素が書き換わる
    return array_values($places);
}

/** 口コミごとの通報の数と、自分が通報しているか。eat_review_id => ['count' => int, 'mine' => bool] */
function eat_report_counts(PDO $pdo, int $userId, array $reviewIds): array
{
    if (!$reviewIds) {
        return [];
    }
    $in = implode(',', array_fill(0, count($reviewIds), '?'));
    $st = $pdo->prepare("SELECT eat_review_id, COUNT(*) AS cnt, SUM(user_id = ?) AS mine FROM eat_report WHERE eat_review_id IN ($in) GROUP BY eat_review_id");
    $st->execute([$userId, ...$reviewIds]);
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $out[(int)$r['eat_review_id']] = ['count' => (int)$r['cnt'], 'mine' => (int)$r['mine'] > 0];
    }
    return $out;
}

/** 口コミを通報する。初めての通報だけ、書いた人に重要のお知らせを出す。通報の数を返す */
function eat_report_add(PDO $pdo, array $review, int $userId, int $reason): int
{
    $id = (int)$review['eat_review_id'];
    $st = $pdo->prepare('INSERT IGNORE INTO eat_report (eat_review_id, user_id, reason) VALUES (?, ?, ?)');
    $st->execute([$id, $userId, $reason]);
    if ($st->rowCount() > 0) {
        $pdo->exec("INSERT IGNORE INTO notice_category (name, color) VALUES ('おすすめ飲食店', 'green')");
        $cat = (int)$pdo->query("SELECT category_id FROM notice_category WHERE name = 'おすすめ飲食店'")->fetchColumn();
        $pdo->prepare('INSERT INTO notice (target_user_id, category_id, is_important, title, body, link_url) VALUES (?, ?, 1, ?, ?, ?)')
            ->execute([(int)$review['user_id'], $cat, 'あなたの口コミが通報されました',
                $review['name'] . ' のあなたの口コミが通報されました

理由: ' . (BOARD_REPORT_REASONS[$reason] ?? ''),
                'eat?campus=' . rawurlencode((string)$review['campus']) . '#eat-' . (int)$review['eat_place_id']]);
    }
    return eat_report_count($pdo, $id);
}

function eat_report_cancel(PDO $pdo, int $reviewId, int $userId): int
{
    $pdo->prepare('DELETE FROM eat_report WHERE eat_review_id = ? AND user_id = ?')->execute([$reviewId, $userId]);
    return eat_report_count($pdo, $reviewId);
}

function eat_report_count(PDO $pdo, int $reviewId): int
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM eat_report WHERE eat_review_id = ?');
    $st->execute([$reviewId]);
    return (int)$st->fetchColumn();
}

/** 保存した営業時間（JSON）から今日の分だけ。「月曜日: 11:00～22:00」の曜日の頭は落とす。無ければ空文字 */
function eat_today_hours(?string $json): string
{
    $days = $json === null ? null : json_decode($json, true);
    $line = is_array($days) ? ($days[(int)date('N') - 1] ?? '') : ''; // date('N') = 月1〜日7
    return is_string($line) ? trim((string)preg_replace('/\A[^:：]*[:：]\s*/u', '', $line)) : '';
}

/** 今日の表示。定休日の日は「定休日：月・火」と、定休日の曜日をすべて並べる */
function eat_today_label(?string $json): string
{
    $today = eat_today_hours($json);
    if (!str_contains($today, '定休日')) {
        return $today;
    }
    $days = json_decode((string)$json, true);
    $off = [];
    foreach (is_array($days) ? $days : [] as $i => $line) {
        if (is_string($line) && str_contains($line, '定休日')) {
            $off[] = mb_substr('月火水木金土日', (int)$i, 1);
        }
    }
    return $off ? '定休日：' . implode('・', $off) : $today;
}

/**
 * 「今日の営業時間」の文字列で、いま営業中か。時間外なら false。読み取れない書き方は true（赤くしない）
 *   shortcut: 日をまたぐ営業の前日分（深夜0時以降）は見ない。Google の書き方が増えたら見直す
 */
function eat_is_open(string $today, ?int $now = null): bool
{
    if ($today === '') {
        return true;
    }
    if (str_contains($today, '定休日')) {
        return false;
    }
    if (!preg_match_all('/(\d{1,2}):(\d{2})\s*[～〜~–-]\s*(\d{1,2}):(\d{2})/u', $today, $m, PREG_SET_ORDER)) {
        return true;
    }
    $now ??= (int)date('G') * 60 + (int)date('i');
    foreach ($m as $t) {
        $from = (int)$t[1] * 60 + (int)$t[2];
        $to = (int)$t[3] * 60 + (int)$t[4];
        if ($to <= $from) {
            $to += 1440; // 日をまたぐ（例 18:00～2:00）
        }
        if ($now >= $from && $now < $to) {
            return true;
        }
    }
    return false;
}

/** 最頻値（同数なら先に出たほう = 新しい口コミのほう） */
function eat_mode(array $values): string
{
    $count = array_count_values(array_map('strval', $values));
    arsort($count); // 回数の多い順。同数は元の順を保つ（PHP 8 から安定ソート）
    return (string)array_key_first($count);
}

/** ★の文字列（3 → ★★★☆☆）。平均は四捨五入 */
function eat_stars(float $rating): string
{
    $n = max(0, min(5, (int)round($rating)));
    return str_repeat('★', $n) . str_repeat('☆', 5 - $n);
}
