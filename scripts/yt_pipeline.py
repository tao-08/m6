"""ライブ動画のフォーム（バンドページの「動画を送る」）で送られた動画を YouTube に上げ、MP3 にしてサイトに紐付ける。

GitHub Actions（.github/workflows/yt_pipeline.yml）が30分ごとに動かす。手順は v3/README.md の「ライブ動画の自動アップロード」
  1. フォームの回答シートで、まだ済んでいない行を上から順に処理する
     1回答 = 動画1本: ドライブから落とす → YouTube に限定公開で上げる
     （タイトル・概要欄はフォームの答え。空なら「9月 バンド名」・セトリ。セトリがまだ無ければ「セトリ待ち」にして、入ったら書く）
     → 動画 ID をシートの「YouTube」列に書く → フォームの「サムネイル」があれば付ける → 「動画ID.mp3」にして MP3 のフォルダへ置く
     → サイト（api_yt_upload.php）でバンドに貼って紐付ける → ライブの編集で貼った再生リストに足す（無ければライブ名で作る）
     全部済んだら「処理」列に「済」
     途中で止まっても、次の回に続きからやる（動画 ID があれば上げ直さない・同じ名前の MP3 があれば置き直さない）
  2. サイトのバンド編集で直されたタイトル・概要欄・サムネイルを YouTube に反映する（サイトで直した動画は、あとでセトリが入っても上書きしない）
  3. ドライブの空きが KEEP_FREE を切ったら、処理が済んだ動画を古い順に完全に消す（ゴミ箱に入れると容量が空かない）。まだ済んでいない動画は消さない

このリポジトリは公開なので、Actions のログは誰でも読める。限定公開の動画 ID・ファイル ID・バンド名はログに出さない（行番号だけ）
自己テスト: python scripts/yt_pipeline.py --selftest
"""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import date

KEEP_FREE = 5 * 1024**3  # 送られてくる動画の分を空けておく。0 まで使うとライブ直後の送信が失敗する
COL_VIDEO, COL_DONE, COL_DELETED = 'YouTube', '処理', '削除'  # このスクリプトが足して書く列
# トークンは2つ: ドライブとシートはサークルのアカウント（ずっと同じ）、YouTube はその年のチャンネルのアカウント（毎年取り直す）
DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/spreadsheets']
YT_SCOPES = ['https://www.googleapis.com/auth/youtube']
QUOTA_REASONS = ('quotaExceeded', 'uploadLimitExceeded')
WAIT_SETLIST = 'セトリ待ち'  # 「処理」列: 上げたときサイトにセトリが無かった。入ったら概要欄に書いて「済」にする


def yt_text(s, limit):
    """YouTube はタイトル・概要欄の < > を受け付けない"""
    return s.replace('<', '＜').replace('>', '＞')[:limit]


def description_text(s):
    return yt_text(s, 5000).encode()[:4900].decode(errors='ignore')  # 上限は 5000 バイト（日本語は1文字3バイト）


def description(setlist):
    """セトリ → 概要欄（「1. 曲名」を並べるだけ）"""
    return description_text('\n'.join(f'{i}. {t}' for i, t in enumerate(setlist, 1)))


def reason_of(e):
    """HttpError → 理由（quotaExceeded など）"""
    return e.error_details[0].get('reason', '') if isinstance(e.error_details, list) and e.error_details else ''


def col_letter(i):
    """0 始まりの列番号 → A, B, ..., Z, AA"""
    s = ''
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def band_id(cell):
    """「123 バンド名」→ 123（名前は送る人の確認用）"""
    m = re.match(r'\s*(\d+)', cell or '')
    return int(m.group(1)) if m else None


def file_ids(cell):
    """フォームの回答のファイル（https://drive.google.com/open?id=…, …）→ ファイル ID のリスト"""
    return re.findall(r'[?&]id=([A-Za-z0-9_-]+)', cell or '')


def find_cols(header):
    """見出しの行 → (バンド, 動画, 動画タイトル, 概要欄, サムネイル) の列。無い列は None
    フォームの質問の名前: 「バンド」「動画タイトル」「概要欄」「動画」（必須）「サムネイル」（任意）"""
    def find(ok):
        return next((i for i, h in enumerate(header) if h not in (COL_VIDEO, COL_DONE, COL_DELETED) and ok(h)), None)
    return (find(lambda h: 'バンド' in h), find(lambda h: '動画' in h and 'タイトル' not in h),
            find(lambda h: 'タイトル' in h), find(lambda h: '概要' in h), find(lambda h: 'サムネ' in h))


def selftest():
    assert [col_letter(i) for i in (0, 25, 26, 27)] == ['A', 'Z', 'AA', 'AB']
    assert band_id('123 ほげバンド') == 123 and band_id(' 7') == 7 and band_id('バンド') is None
    assert file_ids('https://drive.google.com/open?id=abc_-1, https://drive.google.com/open?id=x') == ['abc_-1', 'x']
    assert file_ids('') == []
    assert description(['A<b>', 'C']) == '1. A＜b＞\n2. C' and description([]) == '' and len(description(['あ' * 3000]).encode()) <= 4900
    assert find_cols(['タイムスタンプ', 'バンド', 'ライブ動画', 'YouTube', '処理']) == (1, 2, None, None, None)
    assert find_cols(['タイムスタンプ', 'バンド', '動画タイトル', '概要欄', '動画', 'サムネイル', 'YouTube']) == (1, 4, 2, 3, 5)
    print('ok')


class Site:
    def __init__(self, url, token):
        self.url, self.token = url, token

    def call(self, body):
        req = urllib.request.Request(self.url, json.dumps(body).encode(), method='POST',
                                     headers={'Content-Type': 'application/json', 'X-Upload-Token': self.token})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f'サイト {e.code}: {e.read().decode(errors="replace")[:200]}') from None

    def put_mp3(self, band, video_id, path):
        """MP3 をサイトのサーバーに置く（api_yt_mp3.php）。同じ動画なら同じファイルを上書きする。戻り値は api_yt_upload の 'mp3' にそのまま渡せる"""
        with open(path, 'rb') as f:
            req = urllib.request.Request(f'{self.url.replace("api_yt_upload", "api_yt_mp3")}?band={int(band)}&video={video_id}', f, method='POST',
                                         headers={'Content-Type': 'audio/mpeg', 'Content-Length': str(os.path.getsize(path)), 'X-Upload-Token': self.token})
            try:
                with urllib.request.urlopen(req, timeout=600) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                raise RuntimeError(f'サイト {e.code}: {e.read().decode(errors="replace")[:200]}') from None


def main():
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload

    env = os.environ
    def creds(token, scopes):
        return Credentials(None, refresh_token=env[token], token_uri='https://oauth2.googleapis.com/token',
                           client_id=env['GOOGLE_CLIENT_ID'], client_secret=env['GOOGLE_CLIENT_SECRET'], scopes=scopes)
    drive_creds = creds('GOOGLE_REFRESH_TOKEN', DRIVE_SCOPES)
    drive = build('drive', 'v3', credentials=drive_creds, cache_discovery=False)
    yt = build('youtube', 'v3', credentials=creds('GOOGLE_YT_REFRESH_TOKEN', YT_SCOPES), cache_discovery=False)
    sheets = build('sheets', 'v4', credentials=drive_creds, cache_discovery=False).spreadsheets()
    site = Site(env['SITE_API_URL'], env['YT_UPLOAD_TOKEN'])
    sheet_id = env['SHEET_ID']

    tab = sheets.get(spreadsheetId=sheet_id).execute()['sheets'][0]['properties']['title']
    rows = sheets.values().get(spreadsheetId=sheet_id, range=f"'{tab}'").execute().get('values', [])
    if not rows:
        print('回答なし')
        return 0
    header = rows[0]
    for name in (COL_VIDEO, COL_DONE, COL_DELETED):  # 書く列が無ければ見出しの右端に足す
        if name not in header:
            header.append(name)
            sheets.values().update(spreadsheetId=sheet_id, range=f"'{tab}'!{col_letter(len(header) - 1)}1",
                                   valueInputOption='RAW', body={'values': [[name]]}).execute()
    c_band, c_file, c_title, c_desc, c_thumb = find_cols(header)
    if c_band is None or c_file is None:
        print('::error::回答シートに「バンド」「動画」を含む見出しがありません')
        return 1
    c_video, c_done, c_del = (header.index(n) for n in (COL_VIDEO, COL_DONE, COL_DELETED))

    def cell(row, c):
        return row[c].strip() if c is not None and c < len(row) else ''

    def row_files(row):  # 1回答 = 動画1本（フォームのファイル数は 1）
        return file_ids(cell(row, c_file))[:1]

    def put(n, c, value):  # n = シートの行番号（1 始まり）
        sheets.values().update(spreadsheetId=sheet_id, range=f"'{tab}'!{col_letter(c)}{n}",
                               valueInputOption='RAW', body={'values': [[value]]}).execute()

    def download(fid, path):
        with open(path, 'wb') as f:
            dl = MediaIoBaseDownload(f, drive.files().get_media(fileId=fid), chunksize=100 * 1024**2)
            done = False
            while not done:
                _, done = dl.next_chunk()

    def snippet(row, info):  # タイトル・概要欄はフォームの答え。空ならサイトの初期値（「9月 バンド名」・セトリ）
        title = yt_text(cell(row, c_title), 100).strip() or yt_text(info['title'], 100)
        desc = description_text(row[c_desc]).strip() if c_desc is not None and c_desc < len(row) else ''  # 改行を残す
        return {'title': title, 'categoryId': '10', 'description': desc or description(info['setlist'])}

    def set_thumbnail(n, row, vid, tmp):
        tfid = (file_ids(cell(row, c_thumb)) or [None])[0]
        if not tfid:
            return
        src = os.path.join(tmp, 'thumb_src')
        download(tfid, src)
        upload_thumbnail(f'{n}行目', vid, src, tmp)

    def upload_thumbnail(where, vid, src, tmp):
        jpg = os.path.join(tmp, 'thumb.jpg')
        try:  # YouTube の上限は 2MB。横 1280 の JPEG にすれば収まる
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2",
                            '-q:v', '3', jpg], check=True)
            yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(jpg, mimetype='image/jpeg')).execute()
        except subprocess.CalledProcessError:
            print(f'{where}: サムネイルを読めないので付けない')
        except HttpError as e:
            if reason_of(e) in QUOTA_REASONS:
                raise
            print(f'{where}: サムネイルを付けられない（Google {e.status_code} {reason_of(e)}）')  # 電話番号を確認していないチャンネルは 403

    def create_playlist(info, replace=None):
        new_id = yt.playlists().insert(part='snippet,status', body={
            'snippet': {'title': info['live_name'][:150]}, 'status': {'privacyStatus': 'unlisted'},
        }).execute()['id']
        body = {'live': info['live_id'], 'playlist': new_id} | ({'replace': replace} if replace else {})
        playlist = info['playlist'] = info['yt_playlist'] = site.call(body)['playlist']
        return playlist, playlist == new_id

    def add_to_playlist(n, info, vid):
        playlist, created = info['playlist'], False
        if not playlist:
            playlist, created = create_playlist(info)
        for attempt in range(4):
            try:
                if not yt.playlistItems().list(part='id', playlistId=playlist, videoId=vid).execute()['items']:  # あれば前の回で足したところで止まった
                    yt.playlistItems().insert(part='snippet', body={
                        'snippet': {'playlistId': playlist, 'resourceId': {'kind': 'youtube#video', 'videoId': vid}},
                    }).execute()
                return
            except HttpError as e:
                if e.status_code not in (403, 404) or reason_of(e) in QUOTA_REASONS:
                    raise
                if created and e.status_code == 404 and attempt < 3:
                    time.sleep(10)  # 作ったばかりの再生リストは、しばらく見つからないことがある
                    continue
                if (not created and e.status_code == 404 and playlist == info.get('yt_playlist')
                        and not yt.playlists().list(part='id', id=playlist).execute()['items']):
                    print(f'{n}行目: 前に作った再生リストが無いので作り直す')  # YouTube で消された
                    playlist, created = create_playlist(info, replace=playlist)
                    continue
                # 年をまたいで YouTube のアカウントを替えたあと、前のライブの動画が送られた
                print(f'{n}行目: 再生リストが別のチャンネルにあるので足さない（Google {e.status_code} {reason_of(e)}）')
                return

    failed = 0
    quota_out = False
    for n, row in enumerate(rows[1:], start=2):
        bid, fids = band_id(cell(row, c_band)), row_files(row)
        if not bid or not fids or quota_out:
            continue
        vids = [v for v in cell(row, c_video).split(',') if v]
        if cell(row, c_done) == WAIT_SETLIST:
            # shortcut: セトリが入らない行は毎回サイトに聞き続ける（1行1回の軽い問い合わせ）。行が増えて重くなったら期限を付ける
            try:
                info = site.call({'band': bid})
                if info['setlist']:
                    for vid in vids:
                        if vid in info['edited']:
                            continue  # サイトで直した動画はそちらを優先する
                        try:
                            yt.videos().update(part='snippet', body={'id': vid, 'snippet': snippet(row, info)}).execute()
                        except HttpError as e:
                            if reason_of(e) != 'videoNotFound':
                                raise
                            print(f'{n}行目: {vid} は YouTube で消されたので飛ばす')
                    put(n, c_done, '済')
                    row[c_done] = '済'
                    print(f'{n}行目: 概要欄にセトリを書いた')
            except HttpError as e:
                failed += 1
                print(f'::error::{n}行目: 概要欄 Google {e.status_code} {reason_of(e)}')
                quota_out = reason_of(e) in QUOTA_REASONS
            except Exception as e:
                failed += 1
                print(f'::error::{n}行目: 概要欄 {type(e).__name__}')
            continue
        if cell(row, c_done):
            continue
        print(f'{n}行目: 処理する（{len(fids)}本）')
        try:
            info = site.call({'band': bid})
            for i, fid in enumerate(fids):  # 1本ずつ: YouTube → MP3 → サイト → 再生リスト。どの動画も MP3 にする（音源はバンド編集で選び直せる）
                with tempfile.TemporaryDirectory() as tmp:
                    video_path, mp3_path = os.path.join(tmp, 'video'), os.path.join(tmp, 'audio.mp3')
                    if i < len(vids):
                        vid = vids[i]
                    else:
                        download(fid, video_path)
                        req = yt.videos().insert(part='snippet,status', body={
                            'snippet': snippet(row, info),
                            'status': {'privacyStatus': 'unlisted', 'selfDeclaredMadeForKids': False},
                        }, media_body=MediaFileUpload(video_path, chunksize=64 * 1024**2, resumable=True))
                        res = None
                        while res is None:
                            _, res = req.next_chunk()
                        vid = res['id']
                        vids.append(vid)
                        put(n, c_video, ','.join(vids))  # 先に書く: このあと止まっても上げ直さない
                        set_thumbnail(n, row, vid, tmp)
                    if not os.path.exists(video_path):  # 前の回で上げたところで止まった
                        download(fid, video_path)
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video_path, '-vn', '-ac', '2', '-b:a', '160k', mp3_path], check=True)
                    mp3 = site.put_mp3(bid, vid, mp3_path)  # サーバーに置く（同じ動画なら上書き）
                    sn = snippet(row, info)
                    site.call({'band': bid, 'video_id': vid, 'title': sn['title'], 'description': sn['description'],
                               'mp3': {'file_id': mp3['file_id'], 'name': mp3['name'], 'size': mp3['size']}})
                    add_to_playlist(n, info, vid)
                    # フォームのアカウントに残る動画の名前を YouTube と同じタイトルにする（拡張子は元のまま。同じ名前なら何もしない）
                    cur = drive.files().get(fileId=fid, fields='name').execute()['name']
                    new = sn['title'].strip().replace('/', '／') + os.path.splitext(cur)[1]
                    if new.strip() and cur != new:
                        drive.files().update(fileId=fid, body={'name': new}).execute()
            done = '済' if info['setlist'] or cell(row, c_desc) else WAIT_SETLIST
            put(n, c_done, done)
            row += [''] * (len(header) - len(row))
            row[c_done] = done
            print(f'{n}行目: {done}')
        except HttpError as e:
            failed += 1
            reason = reason_of(e)
            print(f'::error::{n}行目: Google {e.status_code} {reason}')
            quota_out = reason in QUOTA_REASONS  # 今日はもう上げられない。次の日の回に続ける
        except Exception as e:  # 1行の失敗で残りを止めない。中身に ID が入るのでメッセージは出さない
            failed += 1
            print(f'::error::{n}行目: {type(e).__name__}')

    # サイト（バンド編集）で直したタイトル・概要欄・サムネイルを YouTube に反映する（api_yt_video.php で反映待ちになったもの）
    for i, e in enumerate([] if quota_out else site.call({'edits': True})['edits'], start=1):
        try:
            yt.videos().update(part='snippet', body={'id': e['video_id'], 'snippet': {
                'title': yt_text(e['title'], 100), 'categoryId': '10', 'description': description_text(e['description'])}}).execute()
            if e['thumb']:
                with tempfile.TemporaryDirectory() as tmp:
                    src = os.path.join(tmp, 'thumb_src')
                    with open(src, 'wb') as f:
                        f.write(base64.b64decode(site.call({'thumb': e['video_id']})['jpeg']))
                    upload_thumbnail(f'サイトの編集{i}件目', e['video_id'], src, tmp)
            site.call({'applied': e['video_id'], 'edited_at': e['edited_at']})
            print(f'サイトの編集{i}件目: 反映した')
        except HttpError as ex:
            failed += 1
            print(f'::error::サイトの編集{i}件目: Google {ex.status_code} {reason_of(ex)}')
            if reason_of(ex) in QUOTA_REASONS:
                break
        except Exception as ex:
            failed += 1
            print(f'::error::サイトの編集{i}件目: {type(ex).__name__}')

    # ドライブの空きが KEEP_FREE を切ったら、済んだ動画を古い順に消す（回答シートは古い順に並ぶ）
    q = drive.about().get(fields='storageQuota').execute()['storageQuota']
    free = int(q['limit']) - int(q['usage']) if 'limit' in q else KEEP_FREE  # limit が無い = 容量無制限
    for n, row in enumerate(rows[1:], start=2):
        if free >= KEEP_FREE:
            break
        fids = row_files(row)
        if not fids or cell(row, c_done) not in ('済', WAIT_SETLIST) or cell(row, c_del):
            continue
        try:
            for fid in fids:
                try:
                    free += int(drive.files().get(fileId=fid, fields='size').execute().get('size') or 0)
                    drive.files().delete(fileId=fid).execute()  # 持ち主のファイルの delete はゴミ箱を通さず完全に消える
                except HttpError as e:
                    if e.status_code != 404:  # 404 = 手で消してある
                        raise
        except HttpError as e:
            failed += 1
            print(f'::error::{n}行目: 削除 {e.status_code}')
            continue
        put(n, c_del, date.today().isoformat())
        print(f'{n}行目: 動画を削除')
    print(f'空き: {free / 1024**3:.1f}GB')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(selftest() if '--selftest' in sys.argv else main())
