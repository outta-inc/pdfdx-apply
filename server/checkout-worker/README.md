# pdfdx-checkout（PDF_DX 申込 → Stripe 決済画面をその場で作るサーバー）

申込画面（apply-test.html）の「新規・有料プラン」で入れた **人数** と **会社名・担当者・メール・電話** を Stripe に引き継ぎ、
その人数で決済画面（Stripe Checkout）を作って URL を返す。テスト環境（サンドボックス）専用。

## 置き場所：Cloudflare Workers（おすすめ）
- 費用：無料枠（1日10万リクエスト）で足りる。
- 移しやすさ：このフォルダ（src/index.js と wrangler.toml）をそのまま Thinple の Cloudflare に入れれば動く。
  コードは標準の fetch だけなので、Supabase Edge Functions など他の置き場所にも少しの手直しで移せる。

## 動き
POST /api/checkout（JSON）
`{ type:"new", plan:"paid", count, company, person, email, phone, agree:{terms,privacy,declare} }`
1. 入力をサーバーで確かめる（人数1〜99、必須項目、メール形式、同意3つ）
2. 金額はサーバーで決める（UNIT_AMOUNT=7000、税込）。画面から来た金額は使わない
3. Stripe に顧客を作る（会社名・メール・電話、担当者名などはメタデータ）
4. 人数＝数量で、月額サブスクの決済画面を作る → `{ url }` を返す
- 許可したサイト（ALLOWED_ORIGINS）以外からは受け付けない
- テスト用の鍵（sk_test_ / rk_test_）でしか動かない。本番の鍵を入れても止まる
- 個人情報はログに出さない

## 公開先
- https://pdfdx-checkout.outta-ooo.workers.dev （アウタのCloudflare、2026/12/22 公開）
- 確認口: GET /api/status → `{"ready": true|false}`。鍵が入るまでは false で、申込テストページは「決済の準備中です」と表示する。

## 本人の作業（鍵）※PCのブラウザで
1. Stripe（テスト環境 thinple.jp）→ 開発者 → API キー →「＋ シークレットキーを作成」
   - 「自社のシステムの構築」→ 続ける →「カスタム権限」→ 続ける
   - 次の4つを「作成」にする: Customers、Products（Core）、Prices（Billing）、Checkout Sessions
   - 名前は「pdfdx-checkout」など。作成後に出る sk_test_ / rk_test_ で始まる値をコピー（表示は1回だけ）
2. Cloudflare → Workers & Pages → pdfdx-checkout → 設定 →「ランタイム変数とシークレット」→「＋ 変数を追加する」
   - 種類「シークレット」、変数名 `STRIPE_SECRET_KEY`、値に1を貼り付け →「デプロイ」
   （鍵はチャットやGitHubには書かない）

## 確認
`node test/test.mjs`（Stripe には繋がずに動きを確かめるテスト）

## 未対応：既存のお客様の人数追加
- テナントID ↔ Stripe のサブスクリプションIDの対応表が要る（本体のDBか、Stripe側のメタデータ tenant_id）
- 追加はサブスクリプションの数量を増やす（subscriptions/{id} の items[0][quantity] を更新、日割りの扱いを決める）
- 本人確認：テナントIDと管理者メールの照合はサーバー側で行う（今の画面の照合は見本）
- カードの再入力が要らないなら決済画面は不要。必要なら Stripe のカスタマーポータルで数量変更を許可する方法もある
