<?php
/**
 * =====================================================================
 *  lib/turn.php — 通信対戦の中継（Cloudflare Realtime の TURN）。端末どうしが直接つながらない回線で使う
 * =====================================================================
 *  turn_ice() の戻り値を、そのまま RTCPeerConnection の iceServers に渡す。直接つながるときは中継を通らない。
 *  鍵は config.php の turn（本番に入れる手順は scripts/set_turn_key.ps1）。
 * =====================================================================
 */
declare(strict_types=1);

const TURN_SEC = 21600;    // 接続情報の期限。対戦の画面を開くたびに発行する
const TURN_PER_DAY = 60;   // 1人が1日に発行できる回数。ゲームをまたいで数える

/** Cloudflare の返事から、端末に渡す iceServers を取り出す。形が違えば空。53番はブラウザが使えず待ち時間になるだけなので除く */
function turn_parse(string $json): array
{
    $out = [];
    foreach ((array)(json_decode($json, true)['iceServers'] ?? []) as $s) {
        $urls = array_values(array_filter((array)($s['urls'] ?? []), static fn($u) => is_string($u) && preg_match('/^(stun|turns?):/', $u) && !preg_match('/:53(\?|$)/', $u)));
        if ($urls) {
            $out[] = ['urls' => $urls] + array_filter(['username' => $s['username'] ?? null, 'credential' => $s['credential'] ?? null], 'is_string');
        }
    }
    return $out;
}

/** 中継の接続情報を発行する。鍵がない・発行できない・1日の回数を超えたときは空（直接つなぐだけになる）。鍵そのものは端末に渡さない */
function turn_ice(int $userId): array
{
    ['key_id' => $id, 'secret' => $secret] = (config('turn') ?? []) + ['key_id' => '', 'secret' => ''];
    if ($id === '' || $secret === '' || !function_exists('curl_init') || !user_take('#u_turn', $userId, TURN_PER_DAY, 'DAY')) {
        return [];
    }
    $ch = curl_init('https://rtc.live.cloudflare.com/v1/turn/keys/' . rawurlencode($id) . '/credentials/generate-ice-servers');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode(['ttl' => TURN_SEC]),
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $secret, 'Content-Type: application/json'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 3,
    ]);
    $res = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $ice = $code === 201 && is_string($res) ? turn_parse($res) : [];
    if (!$ice) {
        error_log("中継の接続情報を発行できません（HTTP $code）");
    }
    return $ice;
}
