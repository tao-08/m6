/**
 * ライブ動画のフォームが送られたら、GitHub Actions の YouTube upload（.github/workflows/yt_pipeline.yml）をすぐ動かす
 * 置き場所: フォームの編集画面 ⋮ →「スクリプト エディタ」。手順は bash scripts/yt_setup_wizard.sh --trigger
 * トークンはスクリプト プロパティ GITHUB_TOKEN（このリポジトリの Actions の読み書きだけの、細かい権限のトークン）
 * 失敗すると Apps Script からフォームの持ち主にメールが届く（トークンを消した・作った人がリポジトリを触れなくなったなど）。30分ごとの定期実行は残るので、動画は遅れて上がる
 */
const WORKFLOW_URL = 'https://api.github.com/repos/tao-08/m6/actions/workflows/yt_pipeline.yml/dispatches';

function onSubmit(e) {
  try {
    rename_(e.response);
  } catch (err) {
    Logger.log('名前を付け替えられませんでした: ' + err); // 付け替えに失敗しても、YouTube への投稿は止めない
  }
  dispatch_();
}

/** 送られた動画の名前を、YouTube と同じタイトルにする。タイトルが空なら「バンド名」。付け替えは yt_pipeline.py も後で同じ名前にする */
function rename_(response) {
  const items = response.getItemResponses();
  const answer = (ok) => {
    const r = items.filter((i) => ok(i.getItem().getTitle()))[0];
    return r ? r.getResponse() : null;
  };
  const band = String(answer((t) => t.indexOf('バンド') >= 0) || '').replace(/^\s*\d+\s*/, '');
  const title = String(answer((t) => t.indexOf('タイトル') >= 0) || '').trim() || band;
  const ids = answer((t) => t.indexOf('動画') >= 0 && t.indexOf('タイトル') < 0) || [];
  if (!title) return;
  ids.forEach((id) => {
    const file = DriveApp.getFileById(id);
    const m = file.getName().match(/\.[^.]+$/);
    file.setName(title.replace(/\//g, '／').slice(0, 100) + (m ? m[0] : ''));
  });
}

/** 最初に1回だけ実行する: 送信のトリガーを付け、試しに1回動かす */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'onSubmit')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onSubmit').forForm(FormApp.getActiveForm()).onFormSubmit().create();
  dispatch_();
  Logger.log('設定できました。GitHub の Actions タブで YouTube upload が動いたか確かめてください');
}

function dispatch_() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('スクリプト プロパティに GITHUB_TOKEN がありません');
  const res = UrlFetchApp.fetch(WORKFLOW_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main' }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 204) {
    throw new Error('GitHub ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  }
}
