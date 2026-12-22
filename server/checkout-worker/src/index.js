// PDF_DX 申込 → Stripe Checkout をその場で作る小さなサーバー（Cloudflare Workers）
//
// 受け取るもの: 申込画面の「新規・有料プラン」の入力（人数・会社名・担当者・メール・電話・同意）
// 返すもの   : Stripe の決済画面のURL
//
// 守っていること
// - 金額はサーバー側で決める（画面から来た金額は使わない）
// - 入力はサーバー側で確かめる
// - テスト用の鍵（sk_test_ / rk_test_）でしか動かない
// - 個人情報をログに残さない
// - Stripe の秘密の鍵はコードに書かず、Cloudflare のシークレット STRIPE_SECRET_KEY から読む

const STRIPE_API = 'https://api.stripe.com/v1';
const MAX_COUNT = 99;

// 管理画面から変数を入れなくても動くように、既定値をここに置く（変数を入れればそちらが優先）
const DEFAULTS = {
  ALLOWED_ORIGINS: 'https://outta-inc.github.io',
  SUCCESS_URL: 'https://outta-inc.github.io/pdfdx-apply/apply-test.html?checkout=success',
  CANCEL_URL: 'https://outta-inc.github.io/pdfdx-apply/apply-test.html?checkout=cancel#new',
  UNIT_AMOUNT: '7000'
};
const cfg = (env, k) => (env && env[k]) || DEFAULTS[k] || '';

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins(env);
    const cors = allowed.includes(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' }
      : { 'Vary': 'Origin' };

    const url = new URL(request.url);
    const keyReady = /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || '');

    // 画面が「準備中」かどうかを先に知るための確認口（鍵の中身は返さない）
    if (url.pathname === '/api/status') {
      if (request.method === 'OPTIONS') {
        if (!allowed.includes(origin)) return new Response(null, { status: 403, headers: cors });
        return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '600' } });
      }
      return json({ ready: keyReady, mode: 'test' }, 200, cors);
    }
    if (url.pathname !== '/api/checkout') return json({ error: 'not_found' }, 404, cors);

    if (request.method === 'OPTIONS') {
      if (!allowed.includes(origin)) return new Response(null, { status: 403, headers: cors });
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }
      });
    }
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, cors);
    if (!allowed.includes(origin)) return json({ error: 'forbidden_origin' }, 403, cors);

    const key = env.STRIPE_SECRET_KEY || '';
    if (!/^(sk|rk)_test_/.test(key)) {
      // 鍵が未設定、または本番の鍵が入っている。本番では動かさない。
      console.error('checkout: stripe key missing or not a test key');
      return json({ error: 'not_configured', message: '決済の準備がまだできていません。' }, 503, cors);
    }

    let body;
    try {
      const text = await request.text();
      if (text.length > 4000) return json({ error: 'too_large' }, 413, cors);
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad_json' }, 400, cors);
    }

    // ボット対策の隠し項目
    if (body && body.website) return json({ error: 'rejected' }, 400, cors);

    const v = validateNew(body);
    if (v.errors.length) return json({ error: 'invalid', fields: v.errors }, 422, cors);
    const d = v.data;

    const unit = Number(cfg(env, 'UNIT_AMOUNT'));           // 1アカウント・月（税込）
    const applicationId = makeApplicationId();
    const meta = {
      application_id: applicationId,
      type: 'new',
      company: d.company,
      contact_person: d.person,
      accounts: String(d.count),
      source: 'pdfdx-apply'
    };

    try {
      // 1. 顧客を作る（会社名・メール・電話を Stripe に引き継ぐ）
      const customer = await stripe(key, 'customers', {
        name: d.company,
        email: d.email,
        ...(d.phone ? { phone: d.phone } : {}),
        preferred_locales: ['ja'],
        metadata: meta
      }, 'cus-' + applicationId);

      // 2. 決済画面を作る（人数をそのまま数量に）
      const lineItem = { quantity: d.count };
      if (env.PRICE_ID) {
        lineItem.price = env.PRICE_ID;
      } else {
        lineItem.price_data = {
          currency: 'jpy',
          unit_amount: unit,
          tax_behavior: 'inclusive',
          recurring: { interval: 'month' },
          ...(env.PRODUCT_ID ? { product: env.PRODUCT_ID } : { product_data: { name: 'PDF_DX 有料プラン' } })
        };
      }
      const session = await stripe(key, 'checkout/sessions', {
        mode: 'subscription',
        customer: customer.id,
        customer_update: { name: 'auto', address: 'auto' },
        client_reference_id: applicationId,
        line_items: [lineItem],
        locale: 'ja',
        tax_id_collection: { enabled: 'true' },
        metadata: meta,
        subscription_data: { metadata: meta },
        success_url: cfg(env, 'SUCCESS_URL') + (cfg(env, 'SUCCESS_URL').includes('?') ? '&' : '?') + 'session_id={CHECKOUT_SESSION_ID}',
        cancel_url: cfg(env, 'CANCEL_URL')
      }, 'cs-' + applicationId);

      return json({ url: session.url, application_id: applicationId }, 200, cors);
    } catch (e) {
      // Stripe のエラー本文には入力値が入ることがあるので、種類と状態コードだけ残す
      console.error('checkout: stripe error', e.status || '', e.type || '');
      return json({ error: 'stripe_error', message: '決済画面を作れませんでした。時間をおいてもう一度お試しください。' }, 502, cors);
    }
  }
};

export function validateNew(b) {
  const errors = [];
  const data = {};
  const str = (k, max) => (typeof b?.[k] === 'string' ? b[k].trim() : '').slice(0, max + 1);
  if (!b || typeof b !== 'object') return { errors: ['body'], data };

  if (b.type !== 'new') errors.push('type');
  if (b.plan !== 'paid') errors.push('plan');

  const count = Number(b.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) errors.push('count'); else data.count = count;

  data.company = str('company', 100);
  if (!data.company || data.company.length > 100) errors.push('company');
  data.person = str('person', 60);
  if (!data.person || data.person.length > 60) errors.push('person');
  data.email = str('email', 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || data.email.length > 254) errors.push('email');
  data.phone = str('phone', 20);
  if (data.phone && !/^[0-9+\-() ]{6,20}$/.test(data.phone)) errors.push('phone');

  const a = b.agree || {};
  if (a.terms !== true || a.privacy !== true || a.declare !== true) errors.push('agree');

  return { errors, data };
}

function allowedOrigins(env) {
  return String(cfg(env, 'ALLOWED_ORIGINS')).split(',').map((s) => s.trim()).filter(Boolean);
}

function makeApplicationId() {
  const d = new Date(Date.now() + 9 * 3600 * 1000); // 日本時間
  const p = (n) => String(n).padStart(2, '0');
  const rand = crypto.getRandomValues(new Uint8Array(3));
  const r = Array.from(rand, (x) => x.toString(16).padStart(2, '0')).join('');
  return 'PDX-' + d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + '-' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + '-' + r;
}

async function stripe(key, path, params, idempotencyKey) {
  const res = await fetch(STRIPE_API + '/' + path, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': idempotencyKey,
      'Stripe-Version': '2024-06-20'
    },
    body: encodeForm(params)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error('stripe');
    err.status = res.status;
    err.type = data?.error?.type;
    throw err;
  }
  return data;
}

// Stripe 形式（a[b][0][c]=...）にする
export function encodeForm(obj) {
  const out = [];
  const walk = (val, key) => {
    if (val === undefined || val === null) return;
    if (Array.isArray(val)) val.forEach((v, i) => walk(v, key + '[' + i + ']'));
    else if (typeof val === 'object') for (const k of Object.keys(val)) walk(val[k], key ? key + '[' + k + ']' : k);
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(val)));
  };
  walk(obj, '');
  return out.join('&');
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}
