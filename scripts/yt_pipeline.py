"""ライブ動画のフォーム（バンドページの「動画を送る」）で送られた動画を YouTube に上げ、MP3 にしてサイトに紐付ける。

GitHub Actions（.github/workflows/yt_pipeline.yml）が1時間ごとに動かす。手順は v3/README.md の「ライブ動画の自動アップロード」
  1. フォームの回答シートで、まだ済んでいない行を上から順に処理する
     ドライブから落とす → YouTube に限定公開で上げる（名前はバンド名）→ 動画 ID をシートの「YouTube」列に書く
     → 「動画ID.mp3」にして MP3 のフォルダへ置く → サイト（api_yt_upload.php）でバンドに貼って紐付ける
     → ライブの再生リスト（名前はライブ名。無ければ作る）に足す → 「処理」列に「済」
     途中で止まっても、次の回に続きからやる（動画 ID があれば上げ直さない・同じ名前の MP3 があれば置き直さない）
  2. ドライブの空きが KEEP_FREE を切ったら、処理が済んだ動画を古い順に完全に消す（ゴミ箱に入れると容量が空かない）。まだ済んでいない動画は消さない

このリポジトリは公開なので、Actions のログは誰でも読める。限定公開の動画 ID・ファイル ID・バンド名はログに出さない（行番号だけ）
自己テスト: python scripts/yt_pipeline.py --selftest
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import date

KEEP_FREE = 5 * 1024**3  # 送られてくる動画の分を空けておく。0 まで使うとライブ直後の送信が失敗する
COL_VIDEO, COL_DONE, COL_DELETED = 'YouTube', '処理', '削除'  # このスクリプトが足して書く列
SCOPES = ['https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/youtube', 'https://www.googleapis.com/auth/spreadsheets']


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


def file_id(cell):
    """フォームの回答のファイル（https://drive.google.com/open?id=…）→ ファイル ID。2つ以上なら最初の1つ"""
    m = re.search(r'[?&]id=([A-Za-z0-9_-]+)', cell or '')
    return m.group(1) if m else None


def find_cols(header):
    """見出しの行 → (バンドの列, ファイルの列)。フォームの質問の名前に「バンド」「動画」を入れておく"""
    band = next((i for i, h in enumerate(header) if 'バンド' in h), None)
    video = next((i for i, h in enumerate(header) if '動画' in h and h not in (COL_VIDEO, COL_DONE, COL_DELETED)), None)
    return band, video


def selftest():
    assert [col_letter(i) for i in (0, 25, 26, 27)] == ['A', 'Z', 'AA', 'AB']
    assert band_id('123 ほげバンド') == 123 and band_id(' 7') == 7 and band_id('バンド') is None
    assert file_id('https://drive.google.com/open?id=abc_-1, https://drive.google.com/open?id=x') == 'abc_-1'
    assert file_id('') is None
    assert find_cols(['タイムスタンプ', 'バンド', 'ライブ動画', 'YouTube', '処理']) == (1, 2)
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


def main():
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload

    env = os.environ
    creds = Credentials(None, refresh_token=env['GOOGLE_REFRESH_TOKEN'], token_uri='https://oauth2.googleapis.com/token',
                        client_id=env['GOOGLE_CLIENT_ID'], client_secret=env['GOOGLE_CLIENT_SECRET'], scopes=SCOPES)
    drive = build('drive', 'v3', credentials=creds, cache_discovery=False)
    yt = build('youtube', 'v3', credentials=creds, cache_discovery=False)
    sheets = build('sheets', 'v4', credentials=creds, cache_discovery=False).spreadsheets()
    site = Site(env['SITE_API_URL'], env['YT_UPLOAD_TOKEN'])
    sheet_id, mp3_folder = env['SHEET_ID'], env['MP3_FOLDER_ID']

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
    c_band, c_file = find_cols(header)
    if c_band is None or c_file is None:
        print('::error::回答シートに「バンド」「動画」を含む見出しがありません')
        return 1
    c_video, c_done, c_del = (header.index(n) for n in (COL_VIDEO, COL_DONE, COL_DELETED))

    def cell(row, c):
        return row[c].strip() if c < len(row) else ''

    def put(n, c, value):  # n = シートの行番号（1 始まり）
        sheets.values().update(spreadsheetId=sheet_id, range=f"'{tab}'!{col_letter(c)}{n}",
                               valueInputOption='RAW', body={'values': [[value]]}).execute()

    def download(fid, path):
        with open(path, 'wb') as f:
            dl = MediaIoBaseDownload(f, drive.files().get_media(fileId=fid), chunksize=100 * 1024**2)
            done = False
            while not done:
                _, done = dl.next_chunk()

    failed = 0
    quota_out = False
    for n, row in enumerate(rows[1:], start=2):
        bid, fid = band_id(cell(row, c_band)), file_id(cell(row, c_file))
        if not bid or not fid or cell(row, c_done) or quota_out:
            continue
        print(f'{n}行目: 処理する')
        with tempfile.TemporaryDirectory() as tmp:
            video_path, mp3_path = os.path.join(tmp, 'video'), os.path.join(tmp, 'audio.mp3')
            try:
                info = site.call({'band': bid})
                vid = cell(row, c_video)
                if not vid:
                    download(fid, video_path)
                    req = yt.videos().insert(part='snippet,status', body={
                        'snippet': {'title': info['band_name'][:100], 'categoryId': '10'},
                        'status': {'privacyStatus': 'unlisted', 'selfDeclaredMadeForKids': False},
                    }, media_body=MediaFileUpload(video_path, chunksize=64 * 1024**2, resumable=True))
                    res = None
                    while res is None:
                        _, res = req.next_chunk()
                    vid = res['id']
                    put(n, c_video, vid)  # 先に書く: このあと止まっても上げ直さない
                name = f'{vid}.mp3'
                found = drive.files().list(q=f"name = '{name}' and '{mp3_folder}' in parents and trashed = false",
                                           fields='files(id, size)').execute()['files']
                if found:
                    mp3 = found[0]
                else:
                    if not os.path.exists(video_path):  # 前の回で上げたところで止まった
                        download(fid, video_path)
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video_path, '-vn', '-ac', '2', '-b:a', '160k', mp3_path], check=True)
                    mp3 = drive.files().create(body={'name': name, 'parents': [mp3_folder]}, fields='id, size',
                                               media_body=MediaFileUpload(mp3_path, mimetype='audio/mpeg', resumable=True)).execute()
                site.call({'band': bid, 'video_id': vid, 'title': info['band_name'], 'folder': mp3_folder,
                           'mp3': {'file_id': mp3['id'], 'name': name, 'size': int(mp3.get('size') or 0) or None}})
                playlist = info['playlist']
                if not playlist:
                    created = yt.playlists().insert(part='snippet,status', body={
                        'snippet': {'title': info['live_name'][:150]}, 'status': {'privacyStatus': 'unlisted'},
                    }).execute()['id']
                    playlist = site.call({'live': info['live_id'], 'playlist': created})['playlist']
                yt.playlistItems().insert(part='snippet', body={
                    'snippet': {'playlistId': playlist, 'resourceId': {'kind': 'youtube#video', 'videoId': vid}},
                }).execute()
                put(n, c_done, '済')
                row += [''] * (len(header) - len(row))
                row[c_done] = '済'
                print(f'{n}行目: 済')
            except HttpError as e:
                failed += 1
                reason = e.error_details[0].get('reason', '') if isinstance(e.error_details, list) and e.error_details else ''
                print(f'::error::{n}行目: Google {e.status_code} {reason}')
                quota_out = reason in ('quotaExceeded', 'uploadLimitExceeded')  # 今日はもう上げられない。次の日の回に続ける
            except Exception as e:  # 1行の失敗で残りを止めない。中身に ID が入るのでメッセージは出さない
                failed += 1
                print(f'::error::{n}行目: {type(e).__name__}')

    # ドライブの空きが KEEP_FREE を切ったら、済んだ動画を古い順に消す（回答シートは古い順に並ぶ）
    q = drive.about().get(fields='storageQuota').execute()['storageQuota']
    free = int(q['limit']) - int(q['usage']) if 'limit' in q else KEEP_FREE  # limit が無い = 容量無制限
    for n, row in enumerate(rows[1:], start=2):
        if free >= KEEP_FREE:
            break
        fid = file_id(cell(row, c_file))
        if not fid or cell(row, c_done) != '済' or cell(row, c_del):
            continue
        try:
            size = int(drive.files().get(fileId=fid, fields='size').execute().get('size') or 0)
            drive.files().delete(fileId=fid).execute()  # 持ち主のファイルの delete はゴミ箱を通さず完全に消える
        except HttpError as e:
            if e.status_code != 404:  # 404 = 手で消してある
                failed += 1
                print(f'::error::{n}行目: 削除 {e.status_code}')
                continue
            size = 0
        free += size
        put(n, c_deleted, date.today().isoformat())
        print(f'{n}行目: 動画を削除')
    print(f'空き: {free / 1024**3:.1f}GB')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(selftest() if '--selftest' in sys.argv else main())
