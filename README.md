# PDF_DX 利用申込フォーム

「PDF_DX 利用申込書」（Excel）をWebで記入できるようにしたフォームです。
サーバーを必要としない静的ファイルだけで構成しているため、GitHub Pages などにそのまま置けます。

## ファイル構成

| ファイル | 内容 |
| --- | --- |
| `index.html` | 申込フォーム本体（入力 → 確認 → 送信／PDF保存） |
| `config.js` | 送信先URL、固定の契約条件、規約の版の設定 |
| `terms.html` / `privacy.html` | 利用規約・プライバシーポリシーの本文ページ |
| `pdf/` | 利用規約・プライバシーポリシーのPDF原本 |
| `legal.css` | 規約ページの見た目 |
| `gas/Code.gs` | 申込内容をGoogleスプレッドシートに記録する受付スクリプト |

## 公開する（GitHub Pages）

1. このフォルダーの中身をリポジトリのルートに置いてpushする
2. GitHubの「Settings > Pages」で、Sourceを「Deploy from a branch」、Branchを `main` / `(root)` にする
3. 数分後に `https://<アカウント名>.github.io/<リポジトリ名>/` で開ける

無料プランのGitHub Pagesは公開リポジトリが前提です。利用規約・プライバシーポリシーの本文も誰でも読める状態になります。

## 申込内容の受け取り方

`config.js` の `endpoint` で切り替わります。

### A. 空のまま（初期状態）

送信は行いません。申込者は確認画面で「申込書をPDFに保存する」を押し、保存したPDFをメールで提出します。
`mailTo` に提出先アドレスを入れると、確認画面にそのアドレスが表示されます。

### B. Googleスプレッドシートで受け付ける

1. 受付用のスプレッドシートを作り、「拡張機能 > Apps Script」に `gas/Code.gs` を貼り付ける
2. `NOTIFY_TO` に通知先メールアドレスを入れる
3. 「デプロイ > 新しいデプロイ > ウェブアプリ」（実行ユーザー：自分／アクセスできるユーザー：全員）
4. 発行されたURLを `config.js` の `endpoint` に貼り付ける

申込があるたびにシート「申込」へ1行追加され、受付番号（`PDX-年月日-時分秒`）が申込者の画面に表示されます。

## 規約を改定したとき

1. `pdf/` に新しいPDFを置き、`terms.html` / `privacy.html` の本文を差し替える
2. `index.html` 内のPDFへのリンク（`pdf/terms_20261004.pdf` など）を新しいファイル名にする
3. `config.js` の `termsVersion` / `privacyVersion` を新しい版の表記にする
