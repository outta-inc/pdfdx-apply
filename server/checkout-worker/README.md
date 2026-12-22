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

## 本人の作業（鍵）
1. Stripe → テスト環境 → 開発者 → APIキー → 「制限付きキーを作成」
   権限：Checkout Sessions＝書き込み、Customers＝書き込み、Products＝読み取り、Prices＝書き込み
2. Cloudflare → Workers & Pages → pdfdx-checkout → 設定 → 変数とシークレット → 「追加」
   種類「シークレット」、名前 `STRIPE_SECRET_KEY`、値に1の鍵を貼り付けて保存
   （鍵はチャットやGitHubには書かない）

## 確認
`node test/test.mjs`（Stripe には繋がずに動きを確かめるテスト）

## 未対応：既存のお客様の人数追加
- テナントID ↔ Stripe のサブスクリプションIDの対応表が要る（本体のDBか、Stripe側のメタデータ tenant_id）
- 追加はサブスクリプションの数量を増やす（subscriptions/{id} の items[0][quantity] を更新、日割りの扱いを決める）
- 本人確認：テナントIDと管理者メールの照合はサーバー側で行う（今の画面の照合は見本）
- カードの再入力が要らないなら決済画面は不要。必要なら Stripe のカスタマーポータルで数量変更を許可する方法もある
