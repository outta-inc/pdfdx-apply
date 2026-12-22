import worker, { validateNew, encodeForm } from '../src/index.js';
import assert from 'node:assert/strict';

const env = {
  STRIPE_SECRET_KEY: 'sk_test_dummy', ALLOWED_ORIGINS: 'https://outta-inc.github.io', UNIT_AMOUNT: '7000',
  SUCCESS_URL: 'https://outta-inc.github.io/pdfdx-apply/apply-test.html#paid',
  CANCEL_URL: 'https://outta-inc.github.io/pdfdx-apply/apply-test.html#new'
};
const good = { type: 'new', plan: 'paid', count: 3, company: 'テスト株式会社', person: 'テスト 太郎', email: 'test@example.com', phone: '03-1234-5678', agree: { terms: true, privacy: true, declare: true } };
const req = (body, origin = 'https://outta-inc.github.io', method = 'POST') =>
  new Request('https://x.workers.dev/api/checkout', { method, headers: { Origin: origin, 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body) : undefined });

const calls = [];
globalThis.fetch = async (url, init) => {
  calls.push({ url, init });
  if (url.endsWith('/customers')) return new Response(JSON.stringify({ id: 'cus_test1' }), { status: 200 });
  if (url.endsWith('/checkout/sessions')) return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_test_x' }), { status: 200 });
  return new Response('{}', { status: 404 });
};
const origErr = console.error; const logs = []; console.error = (...a) => logs.push(a.join(' '));

// 正常系
let r = await worker.fetch(req(good), env); let j = await r.json();
assert.equal(r.status, 200); assert.match(j.url, /^https:\/\/checkout\.stripe\.com/);
const cust = decodeURIComponent(calls[0].init.body), sess = decodeURIComponent(calls[1].init.body);
assert.match(cust, /name=テスト株式会社/); assert.match(cust, /email=test@example.com/); assert.match(cust, /phone=03-1234-5678/);
assert.match(sess, /line_items\[0\]\[quantity\]=3/);
assert.match(sess, /line_items\[0\]\[price_data\]\[unit_amount\]=7000/);
assert.match(sess, /tax_behavior\]=inclusive/);
assert.match(sess, /mode=subscription/); assert.match(sess, /customer=cus_test1/);
assert.match(sess, /metadata\]\[company\]=テスト株式会社/);
assert.match(calls[1].init.headers['Idempotency-Key'], /^cs-PDX-/);
console.log('ok 正常系: 人数3・会社名・メール・電話が渡り、単価7,000円(税込)');

// 画面から金額を送っても使わない
calls.length = 0;
await worker.fetch(req({ ...good, unit_amount: 1, amount: 1 }), env);
assert.match(decodeURIComponent(calls[1].init.body), /unit_amount\]=7000/);
console.log('ok 金額はサーバー側で決まる');

// 入力チェック
for (const [name, b, field] of [
  ['人数0', { ...good, count: 0 }, 'count'], ['人数100', { ...good, count: 100 }, 'count'], ['人数が小数', { ...good, count: 1.5 }, 'count'],
  ['会社名なし', { ...good, company: ' ' }, 'company'], ['メール不正', { ...good, email: 'a@b' }, 'email'],
  ['同意なし', { ...good, agree: { terms: true, privacy: true } }, 'agree'], ['無料プラン', { ...good, plan: 'free' }, 'plan'],
  ['電話不正', { ...good, phone: 'abc' }, 'phone']
]) {
  calls.length = 0;
  r = await worker.fetch(req(b), env); j = await r.json();
  assert.equal(r.status, 422, name); assert.ok(j.fields.includes(field), name); assert.equal(calls.length, 0, name);
}
console.log('ok 入力チェック8件');

// よそのサイトからは受け付けない
r = await worker.fetch(req(good, 'https://evil.example'), env); assert.equal(r.status, 403);
// 本番の鍵では動かない
calls.length = 0;
r = await worker.fetch(req(good), { ...env, STRIPE_SECRET_KEY: 'sk_live_xxx' }); assert.equal(r.status, 503); assert.equal(calls.length, 0);
r = await worker.fetch(req(good), { ...env, STRIPE_SECRET_KEY: '' }); assert.equal(r.status, 503);
// 隠し項目
r = await worker.fetch(req({ ...good, website: 'x' }), env); assert.equal(r.status, 400);
// プリフライト
r = await worker.fetch(req(null, 'https://outta-inc.github.io', 'OPTIONS'), env); assert.equal(r.status, 204);
assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://outta-inc.github.io');
console.log('ok よそのサイト・本番の鍵・ボットは拒否、CORSは許可したサイトだけ');

// Stripe エラーでも個人情報をログに出さない
globalThis.fetch = async () => new Response(JSON.stringify({ error: { type: 'invalid_request_error', message: 'test@example.com テスト株式会社' } }), { status: 400 });
r = await worker.fetch(req(good), env); assert.equal(r.status, 502);
assert.ok(logs.every((l) => !l.includes('test@example.com') && !l.includes('テスト株式会社')));
console.log('ok Stripeのエラー時もログに個人情報なし');

// PRICE_ID を入れたら価格IDを使う
globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(url.endsWith('/customers') ? { id: 'cus_1' } : { url: 'https://checkout.stripe.com/x' }), { status: 200 }); };
calls.length = 0;
await worker.fetch(req(good), { ...env, PRICE_ID: 'price_test_123' });
assert.match(decodeURIComponent(calls[1].init.body), /line_items\[0\]\[price\]=price_test_123/);
console.log('ok PRICE_IDを入れると既存の価格を使う');
console.error = origErr;
console.log('すべて合格');
