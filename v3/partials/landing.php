<?php
/**
 * =====================================================================
 *  partials/landing.php — 未ログインで「/」を開いたときの説明ページ
 * =====================================================================
 *  Google の OAuth 審査（ブランド確認）は「ログインページだけのホームページは不可」。
 *  サービスの説明と、プライバシーポリシーへのリンクを、ログインなしで見られるようにする。
 *  index.php が、未ログインのときだけ読み込む。
 *
 *  形は「スクショが主役」: 見出し → ボタン → ライブ一覧の大きなスクショ → 機能3つ → 機能のスクショ2枚 → もう一度ボタン。
 *  スクリーンショットは assets/landing/ に置くと出る（無ければその画像だけ出さない。個人名が写らない画面で撮ること）。
 *    live.png（一番上の大きな画像）・practice.png / practice.jpg（練習プレイヤー）・stats.png / stats.jpg（集計）
 *  Google カレンダー連携の説明は審査に要るので、ページの下に残す。
 * =====================================================================
 */
declare(strict_types=1);

// assets/landing/{key}.png か .jpg があればその URL、無ければ null
$shotUrl = static function (string $key): ?string {
    foreach (['png', 'jpg'] as $ext) {
        if (is_file(__DIR__ . '/../assets/landing/' . $key . '.' . $ext)) {
            return asset_url('assets/landing/' . $key . '.' . $ext);
        }
    }
    return null;
};
$needInvite = invite_code() !== ''; // 招待コードが要るときだけ、新規登録の下に書く

$cta = static function (): void { ?>
        <div class="landing__cta">
            <a class="btn btn--primary" href="login">ログイン</a>
            <a class="btn" href="register">新規登録</a>
        </div>
<?php };

render_header(APP_NAME);
?>
<article class="landing">
    <section class="landing__hero">
        <h1 class="landing__title">軽音サークルの<br>ライブデータベース</h1>
        <p class="landing__lead">ライブ・バンド・セットリスト・出演履歴を記録して、いつでも検索できます。</p>
        <?php $cta(); ?>
        <?php if ($needInvite): ?><p class="muted small">新規登録にはサークルの招待コードが必要です</p><?php endif; ?>
    </section>

    <?php if (($u = $shotUrl('live')) !== null): ?>
    <figure class="landing__hero-shot">
        <img src="<?= h($u) ?>" alt="ライブ一覧の画面" width="800" height="506">
    </figure>
    <?php endif; ?>

    <section class="landing__grid">
        <div>
            <?= icon('event', 'landing__icon') ?>
            <h2>ライブ・出演履歴</h2>
            <p>誰がどのバンドで何を演奏したか、年度ごとにたどれます。</p>
        </div>
        <div>
            <?= icon('play_circle', 'landing__icon') ?>
            <h2>練習プレイヤー</h2>
            <p>曲を探して、動画に合わせてそのまま練習できます。ログインしなくても使えます。</p>
        </div>
        <div>
            <?= icon('monitoring', 'landing__icon') ?>
            <h2>集計・掲示板・TAB</h2>
            <p>出演数の集計、部員同士の掲示板、TAB譜の共有にも使えます。</p>
        </div>
    </section>

    <section class="landing__shots">
        <figure class="landing__shot">
            <figcaption>
                <h2>練習プレイヤー</h2>
                <p class="muted">ログインしなくても使えます。</p>
                <a class="text-link landing__shot-link" href="practice">練習プレイヤーを開く</a>
            </figcaption>
            <?php if (($u = $shotUrl('practice')) !== null): ?><img src="<?= h($u) ?>" alt="練習プレイヤーの画面" loading="lazy"><?php endif; ?>
        </figure>
        <figure class="landing__shot">
            <figcaption>
                <h2>何回出たか、すぐわかる</h2>
                <p class="muted">年度ごと、学年ごとの出演数を集計します。</p>
            </figcaption>
            <?php if (($u = $shotUrl('stats')) !== null): ?><img src="<?= h($u) ?>" alt="集計の画面" loading="lazy"><?php endif; ?>
        </figure>
    </section>

    <section class="landing__end">
        <h2>部員の方はこちらから</h2>
        <?php $cta(); ?>
    </section>

    <p class="landing__note muted small">Googleカレンダーとの連携は任意です。読み取るのは予定の時刻とタイトルのみで、本人以外には「予定あり」とだけ表示します。取得したデータの扱いは<a class="text-link" href="privacy#google">プライバシーポリシー</a>に記載しています。</p>
</article>
<?php render_footer();
