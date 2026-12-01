/**
 * PDF_DX 利用申込フォーム 受付スクリプト（Google Apps Script）
 *
 * 使い方
 * 1. 受付用のGoogleスプレッドシートを新規作成し、「拡張機能 > Apps Script」を開く
 * 2. このファイルの内容を貼り付け、NOTIFY_TO を通知先メールアドレスに書き換える
 * 3. 「デプロイ > 新しいデプロイ > ウェブアプリ」
 *      実行ユーザー: 自分 ／ アクセスできるユーザー: 全員
 * 4. 発行されたURL（https://script.google.com/macros/s/…/exec）を
 *    config.js の endpoint に貼り付ける
 */

const SHEET_NAME = '申込';
const NOTIFY_TO = ''; // 例: 'sales@example.co.jp'（空なら通知メールは送らない）
const MAX_ROWS = 60;
const MAX_LEN = 2000;

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const data = JSON.parse(e.postData.contents);

    // ボット対策の隠し項目に入力があれば、記録せず成功扱いで返す
    if (data.website) return json_({ ok: true });

    const rows = data.rows;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
      return json_({ ok: false, error: 'invalid' });
    }
    const labels = rows.map(function (r) { return clean_(r[0]); });
    const values = rows.map(function (r) { return clean_(r[1]); });

    const now = new Date();
    const receipt = 'PDX-' + Utilities.formatDate(now, 'Asia/Tokyo', 'yyyyMMdd-HHmmss');

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['受付番号', '受付日時'].concat(labels));
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([receipt, now].concat(values));

    if (NOTIFY_TO) {
      const body = rows.map(function (r) { return clean_(r[0]) + '：' + clean_(r[1]); }).join('\n');
      MailApp.sendEmail(
        NOTIFY_TO,
        '【PDF_DX】利用申込を受け付けました（' + receipt + '）',
        '受付番号：' + receipt + '\n\n' + body + '\n\n' + ss.getUrl()
      );
    }
    return json_({ ok: true, receipt: receipt });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

// 文字数を制限し、表計算の数式として解釈される先頭文字を無害化する
function clean_(v) {
  let s = String(v == null ? '' : v).slice(0, MAX_LEN);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
