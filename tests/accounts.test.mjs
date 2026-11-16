// Phase 2 tests: accounts, Google sign-in, tracking, website set-up, admin tools, plans,
// newsletter and the scheduled emails. Real local Postgres, local stand-ins for the services.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDev } from '../scripts/dev.mjs';
import { USERS, freePort } from '../scripts/lib/local-services.mjs';
import { runJobs } from '../worker/fulfilment.js';

let dev, origin, pool, svc;
before(async () => {
  dev = await startDev({ port: await freePort(), servicesPort: await freePort(), dbPort: await freePort(), quiet: true });
  ({ origin } = dev);
  svc = dev.services;
  pool = svc.db.pool;
});
after(async () => { await dev.settle(); await dev.stop(); });

let ip = 0;
// A tiny browser: keeps cookies, does not follow redirects.
function client() {
  const jar = new Map();
  const call = async (path, { method = 'GET', body, raw, type } = {}) => {
    const headers = { Origin: origin, 'CF-Connecting-IP': `203.0.${Math.floor(ip / 250) % 250}.${(ip++ % 250) + 1}`, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (body) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = type;
    const res = await fetch(path.startsWith('http') ? path : `${origin}${path}`, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined), redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); if (v.join('=')) jar.set(k, v.join('=')); else jar.delete(k); }
    return res;
  };
  return { call, jar, json: async (...a) => { const r = await call(...a); return { status: r.status, body: await r.json().catch(() => ({})) }; } };
}
const settle = () => dev.settle();
const mails = (to, from = 0) => svc.emails.slice(from).filter((m) => m.to[0] === to);
const linkIn = (mail) => /href="([^"]+)"[^>]*>[^<]*<\/a><\/td><\/tr><\/table>/.exec(mail.html)?.[1]?.replace(/&amp;/g, '&');
const order = async (n) => (await pool.query('select * from orders where number = $1', [n])).rows[0];

async function paidOrder(items, { email = 'buyer@example.test', waiver = false } = {}) {
  const c = client();
  const { body } = await c.json('/api/checkout', { method: 'POST', body: { items, country: 'IT', lang: 'en', waiver } });
  const s = svc.sessions.get(body.url.split('/pay/')[1]);
  s.email = email; s.status = 'complete'; s.payment_status = 'paid';
  await svc.sendEvent('checkout.session.completed', svc.sessionObject(s));
  await settle();
  return { number: body.order_number, session: s };
}
async function signUp(email, password = 'long-password-1') {
  const c = client();
  const n = svc.emails.length;
  assert.equal((await c.json('/api/auth/sign-up', { method: 'POST', body: { email, password, lang: 'en' } })).status, 200);
  await settle();
  const confirm = mails(email, n).find((m) => m.subject === 'Confirm your email for NOVA');
  assert.ok(confirm, 'confirmation email sent');
  const res = await c.call(linkIn(confirm));
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), /\/account\/\?welcome=1$/);
  await settle();
  return c;
}

test('sign-up: confirmation link signs in, sends a welcome email and attaches earlier guest orders', async () => {
  const email = 'new.customer@example.test';
  const { number } = await paidOrder([{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 2 }], { email });
  assert.equal((await order(number)).customer_id, null, 'a guest order has no account yet');
  const c = await signUp(email);
  assert.ok(mails(email).some((m) => m.subject === 'Welcome to NOVA'));
  const me = await c.json('/api/account');
  assert.equal(me.body.verified, true);
  const { body } = await c.json('/api/account/orders');
  assert.deepEqual(body.orders.map((o) => o.number), [number]);
  assert.equal(body.orders[0].items[0].variant_id, 'NFC-CARD-PVC-213');
  // A link works once.
  const again = await client().call(linkIn(mails(email).find((m) => m.subject.startsWith('Confirm'))));
  assert.match(again.headers.get('location'), /link=expired/);
});

test('sign-up and reset answer the same for known and unknown emails, and passwords need 10 characters', async () => {
  const c = client();
  const n = svc.emails.length;
  const known = await c.json('/api/auth/sign-up', { method: 'POST', body: { email: USERS.customer.email, password: 'long-password-1' } });
  const weak = await c.json('/api/auth/sign-up', { method: 'POST', body: { email: 'weak@example.test', password: 'short' } });
  assert.equal(known.status, 200);
  assert.equal(weak.status, 400);
  const r1 = await c.json('/api/auth/reset', { method: 'POST', body: { email: 'nobody@example.test' } });
  const r2 = await c.json('/api/auth/reset', { method: 'POST', body: { email: USERS.customer.email } });
  assert.deepEqual(r1, r2);
  await settle();
  assert.equal(mails('nobody@example.test', n).length, 0);
  const reset = mails(USERS.customer.email, n).find((m) => m.subject === 'Reset your NOVA password');
  const res = await c.call(linkIn(reset));
  assert.match(res.headers.get('location'), /\/account\/reset-password\/\?step=new$/);
  assert.equal((await c.json('/api/auth/password', { method: 'POST', body: { password: 'brand-new-password' } })).status, 200);
  await settle();
  assert.ok(mails(USERS.customer.email, n).some((m) => m.subject === 'Your NOVA password was changed'));
  const signIn = await client().json('/api/auth/sign-in', { method: 'POST', body: { email: USERS.customer.email, password: 'brand-new-password' } });
  assert.equal(signIn.status, 200);
  svc.users.get(USERS.customer.id).password = USERS.customer.password;
});

test('magic link signs in and follows a same-site next path only', async () => {
  const c = client();
  const n = svc.emails.length;
  await c.json('/api/auth/magic-link', { method: 'POST', body: { email: USERS.customer.email, next: '/track/' } });
  await settle();
  const res = await c.call(linkIn(mails(USERS.customer.email, n).find((m) => m.subject === 'Your NOVA sign-in link')));
  assert.match(res.headers.get('location'), /\/track\/$/);
  const evil = client();
  await evil.json('/api/auth/magic-link', { method: 'POST', body: { email: USERS.customer.email, next: 'https://evil.example/' } });
  await settle();
  const res2 = await evil.call(linkIn(mails(USERS.customer.email).at(-1)));
  assert.match(res2.headers.get('location'), /^http:\/\/localhost:\d+\/account\/\?welcome=1$/);
});

test('Google sign-in through Supabase with PKCE; Apple stays off', async () => {
  const c = client();
  const start = await c.call('/api/auth/oauth?provider=google&lang=en');
  assert.equal(start.status, 303);
  const to = new URL(start.headers.get('location'));
  assert.equal(to.searchParams.get('provider'), 'google');
  assert.equal(to.searchParams.get('code_challenge_method'), 's256');
  assert.ok(c.jar.has('nova_oauth'));
  const back = await fetch(to, { redirect: 'manual' });
  const done = await c.call(back.headers.get('location').replace(/^https?:\/\/[^/]+/, ''));
  assert.match(done.headers.get('location'), /\/account\/$/);
  assert.equal((await c.json('/api/account')).body.email, 'google.user@example.test');
  assert.equal((await client().call('/api/auth/oauth?provider=apple')).status, 404);
  assert.equal((await client().call('/api/auth/callback?code=x')).headers.get('location').includes('link=failed'), true, 'no PKCE cookie, no sign-in');
  const me = await client().json('/api/auth/me');
  assert.deepEqual(me.body.providers, { google: true, apple: false });
});

test('accounts only see their own orders; unverified accounts see none', async () => {
  const a = await signUp('owner.a@example.test');
  const b = await signUp('owner.b@example.test');
  const { number } = await paidOrder([{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 1 }], { email: 'owner.a@example.test' });
  assert.equal((await a.json(`/api/account/orders?number=${number}`)).status, 200);
  assert.equal((await b.json(`/api/account/orders?number=${number}`)).status, 404);
  assert.equal((await b.json('/api/account/orders')).body.orders.length, 0);
  // An account whose email is not confirmed cannot see orders.
  const u = client();
  await u.json('/api/auth/sign-up', { method: 'POST', body: { email: 'unverified@example.test', password: 'long-password-1' } });
  svc.users.get([...svc.users.values()].find((x) => x.email === 'unverified@example.test').id).confirmed = true; // allow a password sign-in
  await u.json('/api/auth/sign-in', { method: 'POST', body: { email: 'unverified@example.test', password: 'long-password-1' } });
  svc.users.get([...svc.users.values()].find((x) => x.email === 'unverified@example.test').id).confirmed = false;
  const r = await u.json('/api/account/orders');
  assert.equal(r.status, 403);
  assert.equal(r.body.error, 'email_not_verified');
});

test('tracking needs the order number and the email; a wrong pair gets the same answer', async () => {
  const { number } = await paidOrder([{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 1 }], { email: 'tracker@example.test' });
  const ok = await client().json('/api/track', { method: 'POST', body: { number, email: 'TRACKER@example.test' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.status, 'paid');
  assert.equal(ok.body.order.shipping_address, undefined, 'no address without signing in');
  const wrongEmail = await client().json('/api/track', { method: 'POST', body: { number, email: 'other@example.test' } });
  const wrongNumber = await client().json('/api/track', { method: 'POST', body: { number: 'NOVA-99999', email: 'tracker@example.test' } });
  assert.equal(wrongEmail.status, 404);
  assert.deepEqual(wrongEmail, wrongNumber);
});

test('addresses, company details, saved cart, export and deletion', async () => {
  const c = await signUp('details@example.test');
  const save = await c.json('/api/account/addresses', { method: 'POST', body: { address: { name: 'Ada', line1: 'Via Roma 1', postal_code: '80100', city: 'Napoli', country: 'it', is_default: true } } });
  assert.equal(save.body.addresses[0].country, 'IT');
  assert.equal((await c.json('/api/account/addresses', { method: 'POST', body: { address: { name: 'x' } } })).status, 400);
  await c.json('/api/account', { method: 'POST', body: { company_name: 'Bar Ada', vat_number: 'IT123', email_cart: true } });
  const me = await c.json('/api/account');
  assert.equal(me.body.company_name, 'Bar Ada');
  assert.equal(me.body.email_cart, true);
  // Cart merge: highest quantity per variant wins.
  await c.json('/api/account/cart', { method: 'POST', body: { items: [{ p: 'NFC-CARD-PVC', v: 'NFC-CARD-PVC-213', q: 3 }] } });
  const merged = await c.json('/api/account/cart', { method: 'POST', body: { merge: true, items: [{ p: 'NFC-CARD-PVC', v: 'NFC-CARD-PVC-213', q: 1 }, { p: 'NFC-TAG-EPOXY', v: 'NFC-TAG-EPOXY-BLK', q: 2 }] } });
  assert.deepEqual(merged.body.items.map((i) => `${i.v}:${i.q}`).sort(), ['NFC-CARD-PVC-213:3', 'NFC-TAG-EPOXY-BLK:2']);
  const exp = await c.call('/api/account/export');
  assert.match(exp.headers.get('content-disposition'), /attachment/);
  const data = await exp.json();
  assert.equal(data.account.email, 'details@example.test');
  assert.equal(data.addresses.length, 1);
  assert.equal(data.profile.company_name, 'Bar Ada');
  const { number } = await paidOrder([{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 1 }], { email: 'details@example.test' });
  assert.equal((await c.json('/api/account/delete', { method: 'POST', body: { confirm: 'no' } })).status, 400);
  assert.equal((await c.json('/api/account/delete', { method: 'POST', body: { confirm: 'DELETE' } })).status, 200);
  assert.equal((await c.json('/api/account')).status, 401);
  const kept = await order(number);
  assert.ok(kept, 'the order record is kept');
  assert.equal(kept.customer_id, null, 'but no longer linked to the deleted account');
  assert.equal((await pool.query("select count(*)::int n from addresses where name = 'Ada'")).rows[0].n, 0);
});

async function admin() {
  const c = client();
  assert.equal((await c.json('/api/auth/sign-in', { method: 'POST', body: { email: USERS.admin.email, password: USERS.admin.password } })).status, 200);
  return c;
}

test('admin: status changes follow the allowed steps, shipping emails the tracking number, everything is logged', async () => {
  const a = await admin();
  const { number } = await paidOrder([{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 1 }], { email: 'ship@example.test' });
  assert.equal((await client().json(`/api/admin/order?number=${number}`)).status, 401);
  const bad = await a.json('/api/admin/order', { method: 'POST', body: { number, status: 'delivered' } });
  assert.equal(bad.status, 409);
  const n = svc.emails.length;
  const ok = await a.json('/api/admin/order', { method: 'POST', body: { number, status: 'shipped', tracking_number: 'TRK123', tracking_carrier: 'Poste', tracking_url: 'https://track.example/TRK123', note: 'Left on time' } });
  assert.equal(ok.body.status, 'shipped');
  await settle();
  const shipped = mails('ship@example.test', n).find((m) => m.subject === `Your order ${number} has shipped`);
  assert.ok(shipped && shipped.text.includes('TRK123'));
  const { body } = await a.json(`/api/admin/order?number=${number}`);
  assert.deepEqual(body.order.log.map((l) => l.to_status), ['pending', 'paid', 'shipped']);
  assert.equal(body.order.notes[0].body, 'Left on time');
  assert.ok(body.order.emails.some((e) => e.template === 'shipped'));
  // Resend from the email log.
  const resend = await a.json('/api/admin/resend', { method: 'POST', body: { id: body.order.emails.find((e) => e.template === 'shipped').id } });
  assert.equal(resend.body.ok, true, JSON.stringify(resend));
  // The tracking page now shows the carrier.
  const tr = await client().json('/api/track', { method: 'POST', body: { number, email: 'ship@example.test' } });
  assert.equal(tr.body.order.tracking_number, 'TRK123');
});

test('admin: stock edits, back-in-stock emails, and the CSV export for the accountant', async () => {
  const a = await admin();
  await client().json('/api/stock-alert', { method: 'POST', body: { variant_id: 'NFC-STAND-ACR-WHT', email: 'waiting@example.test' } });
  const n = svc.emails.length;
  const out = await a.json('/api/admin/stock', { method: 'POST', body: { variant_id: 'NFC-STAND-ACR-WHT', stock: 12 } });
  assert.equal(out.body.variants.find((v) => v.id === 'NFC-STAND-ACR-WHT').stock, 12);
  await settle();
  assert.equal(mails('waiting@example.test', n).filter((m) => m.subject === 'NFC table stand is back in stock').length, 1);
  await a.json('/api/admin/stock', { method: 'POST', body: { variant_id: 'NFC-STAND-ACR-WHT', stock: 13 } });
  await settle();
  assert.equal(mails('waiting@example.test', n).length, 1, 'told only once');
  assert.equal((await a.json('/api/admin/stock', { method: 'POST', body: { variant_id: 'NFC-STAND-ACR-WHT', stock: -1 } })).status, 400);
  await pool.query("update orders set customer_name = '=HYPERLINK(1)' where number = (select number from orders where status = 'paid' limit 1)");
  const csv = await (await a.call('/api/admin/export')).text();
  const [header, ...rows] = csv.trim().split('\r\n');
  assert.ok(header.endsWith('number,status,created_at,paid_at,email,customer_name,country,vat_id,currency,subtotal,shipping,tax,total,refunded,provider,payment_id,invoice_url,items'));
  assert.ok(rows.length >= 3);
  assert.ok(!rows.some((r) => r.includes(',=HYPERLINK')), 'formulas are neutralised');
  assert.equal((await client().call('/api/admin/export')).status, 401);
});

test('website order: signed set-up link, uploads, review and approval', async () => {
  const n = svc.emails.length;
  const { number } = await paidOrder([{ product_id: 'WEB-MENU', variant_id: 'WEB-MENU-STD', quantity: 1 }], { email: 'site@example.test', waiver: true });
  assert.equal((await order(number)).status, 'awaiting_details');
  const link = new URL(linkIn(mails('site@example.test', n).find((m) => m.subject === `Send us your website details for order ${number}`)));
  assert.equal(link.pathname, `/orders/${number}/setup/`);
  assert.equal((await fetch(`${origin}${link.pathname}`)).status, 200, 'the page is served for any order number');
  const access = `number=${number}&exp=${link.searchParams.get('exp')}&sig=${link.searchParams.get('sig')}`;
  const c = client();
  assert.equal((await c.json(`/api/setup?number=${number}&exp=${link.searchParams.get('exp')}&sig=${'0'.repeat(64)}`)).status, 403);
  const view = await c.json(`/api/setup?${access}`);
  assert.deepEqual(view.body.fields.sort(), ['business_name', 'domain', 'logo', 'photos', 'texts']);
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.equal((await c.call(`/api/setup/upload?${access}&name=logo.png`, { method: 'POST', raw: png, type: 'image/png' })).status, 200);
  assert.equal((await c.call(`/api/setup/upload?${access}&name=x.exe`, { method: 'POST', raw: png, type: 'application/x-msdownload' })).status, 415);
  const sig = Object.fromEntries(new URLSearchParams(access));
  const saved = await c.json('/api/setup', { method: 'POST', body: { ...sig, action: 'save', answers: { business_name: 'Bar Ada', texts: 'Open 8-20', domain: 'barada.it', evil: 'x' } } });
  assert.equal(saved.body.answers.business_name, 'Bar Ada');
  assert.equal(saved.body.answers.evil, undefined);
  assert.equal(saved.body.files[0].name, 'logo.png');
  const a = await admin();
  assert.equal((await a.json('/api/admin/order', { method: 'POST', body: { number, status: 'in_setup' } })).status, 200);
  const m = svc.emails.length;
  await a.json('/api/admin/order', { method: 'POST', body: { number, status: 'ready_for_review', preview_url: 'https://preview.example/barada' } });
  await settle();
  assert.ok(mails('site@example.test', m).some((x) => x.subject === `Your website is ready for review (${number})`));
  const admView = await a.json(`/api/admin/order?number=${number}`);
  assert.equal(admView.body.order.setup.files[0].name, 'logo.png');
  assert.ok(admView.body.order.setup.files[0].url.includes('/storage/v1/object/sign/setup/'));
  const changes = await c.json('/api/setup', { method: 'POST', body: { ...sig, action: 'request_changes', message: 'Bigger logo please' } });
  assert.equal(changes.body.order.status, 'in_setup');
  await a.json('/api/admin/order', { method: 'POST', body: { number, status: 'ready_for_review' } });
  const approved = await c.json('/api/setup', { method: 'POST', body: { ...sig, action: 'approve' } });
  assert.equal(approved.body.order.status, 'delivered');
  const o = await order(number);
  assert.ok(o.approved_at && o.delivered_at);
  assert.equal((await c.json('/api/setup', { method: 'POST', body: { ...sig, action: 'approve' } })).status, 409, 'cannot approve twice');
});

test('plans: need a verified account, start a Stripe subscription, and follow renewals, failures and cancellation', async () => {
  assert.equal((await client().json('/api/plan', { method: 'POST', body: { product_id: 'NFC-TAG-PERSONAL', billing: 'monthly', country: 'IT' } })).status, 401);
  const c = await signUp('plan@example.test');
  assert.equal((await c.json('/api/plan', { method: 'POST', body: { product_id: 'NFC-TAG-PERSONAL', billing: 'monthly', country: 'GB' } })).status, 400);
  assert.equal((await c.json('/api/plan', { method: 'POST', body: { product_id: 'NFC-CARD-PVC', billing: 'monthly', country: 'IT' } })).status, 404, 'no plan for this product');
  assert.equal((await c.json('/api/plan', { method: 'POST', body: { product_id: 'WEB-CARE', billing: 'yearly', country: 'IT' } })).status, 400, 'website plans need the tick box');
  const start = await c.json('/api/plan', { method: 'POST', body: { product_id: 'NFC-TAG-PERSONAL', billing: 'yearly', country: 'IT' } });
  assert.equal(start.status, 200);
  const s = svc.sessions.get(start.body.url.split('/pay/')[1]);
  assert.equal(s.params.get('mode'), 'subscription');
  assert.equal(s.params.get('line_items[0][price_data][recurring][interval]'), 'year');
  assert.equal(s.params.get('line_items[0][price_data][unit_amount]'), '4900', 'price comes from the database');
  const userId = s.params.get('metadata[user_id]');
  const periodEnd = Math.floor(Date.now() / 1000) + 365 * 86400;
  svc.subs.set('sub_test_1', { id: 'sub_test_1', status: 'active', cancel_at_period_end: false, current_period_end: periodEnd, metadata: { language: 'en' } });
  const n = svc.emails.length;
  await svc.sendEvent('checkout.session.completed', { id: s.id, object: 'checkout.session', mode: 'subscription', subscription: 'sub_test_1', customer: 'cus_test_1', currency: 'eur', customer_details: { email: 'plan@example.test' }, metadata: Object.fromEntries([...s.params].filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v])) });
  await settle();
  const me = await c.json('/api/account');
  assert.equal(me.body.plans[0].status, 'active');
  assert.equal(me.body.plans[0].billing, 'yearly');
  assert.ok(mails('plan@example.test', n).some((m) => m.subject === 'Receipt for your NOVA plan: Personalised NFC tag'));
  assert.equal((await pool.query('select stripe_customer_id from profiles where id = $1', [userId])).rows[0].stripe_customer_id, 'cus_test_1');
  assert.equal((await c.json('/api/plan/portal', { method: 'POST', body: {} })).body.url.endsWith('/portal'), true);
  assert.equal((await c.json('/api/account/delete', { method: 'POST', body: { confirm: 'DELETE' } })).body.error, 'active_plan');
  await svc.sendEvent('invoice.payment_failed', { id: 'in_1', object: 'invoice', subscription: 'sub_test_1', customer_email: 'plan@example.test', hosted_invoice_url: 'https://pay.example/in_1' });
  await settle();
  assert.equal((await c.json('/api/account')).body.plans[0].status, 'past_due');
  assert.ok(mails('plan@example.test', n).some((m) => m.subject === 'Payment failed for your NOVA plan' && m.html.includes('https://pay.example/in_1')));
  await svc.sendEvent('customer.subscription.deleted', { id: 'sub_test_1', object: 'subscription', status: 'canceled', cancel_at_period_end: false, current_period_end: periodEnd, metadata: { language: 'en' } });
  await settle();
  assert.equal((await c.json('/api/account')).body.plans[0].status, 'canceled');
  assert.ok(mails('plan@example.test', n).some((m) => m.subject === 'Your NOVA plan Personalised NFC tag is cancelled'));
});

test('newsletter: double opt-in, one-click unsubscribe', async () => {
  const n = svc.emails.length;
  assert.equal((await client().json('/api/newsletter', { method: 'POST', body: { email: 'reader@example.test', lang: 'en' } })).status, 200);
  await settle();
  const confirm = mails('reader@example.test', n).find((m) => m.subject === 'Confirm your NOVA newsletter sign-up');
  const before = (await pool.query("select confirmed_at from newsletter_subscribers where email = 'reader@example.test'")).rows[0];
  assert.equal(before.confirmed_at, null, 'not counted before the click');
  const res = await client().call(linkIn(confirm));
  assert.match(res.headers.get('location'), /\/newsletter\/\?state=confirmed$/);
  const token = new URL(linkIn(confirm)).searchParams.get('token');
  const un = await client().call(`/api/newsletter/unsubscribe?token=${token}`);
  assert.match(un.headers.get('location'), /state=unsubscribed/);
  assert.ok((await pool.query("select unsubscribed_at from newsletter_subscribers where email = 'reader@example.test'")).rows[0].unsubscribed_at);
  assert.match((await client().call('/api/newsletter/confirm?token=nonsense')).headers.get('location'), /state=invalid/);
});

test('scheduled emails: set-up reminder after 3 days, cart recovery only with consent, each sent once', async () => {
  const { number } = await paidOrder([{ product_id: 'WEB-MENU', variant_id: 'WEB-MENU-STD', quantity: 1 }], { email: 'slow@example.test', waiver: true });
  await pool.query("update orders set paid_at = now() - interval '4 days' where number = $1", [number]);
  // Two expired checkouts: one with marketing consent, one without.
  const expire = async (email, consent) => {
    const c = client();
    const { body } = await c.json('/api/checkout', { method: 'POST', body: { items: [{ product_id: 'NFC-CARD-PVC', variant_id: 'NFC-CARD-PVC-213', quantity: 1 }], country: 'IT', lang: 'en' } });
    const s = svc.sessions.get(body.url.split('/pay/')[1]);
    s.email = email;
    await svc.sendEvent('checkout.session.expired', { ...svc.sessionObject(s), status: 'expired', after_expiration: { recovery: { url: 'https://checkout.example/recover' } }, consent: consent ? { promotions: 'opt_in' } : null });
    await pool.query("update orders set updated_at = now() - interval '2 hours' where number = $1", [body.order_number]);
  };
  await expire('yes@example.test', true);
  await expire('no@example.test', false);
  const n = svc.emails.length;
  await runJobs({ ...dev.env, SITE_URL: origin });
  await runJobs({ ...dev.env, SITE_URL: origin });
  const sent = svc.emails.slice(n);
  assert.equal(sent.filter((m) => m.to[0] === 'slow@example.test' && m.subject.startsWith('Reminder: we need your website details')).length, 1);
  const recovery = sent.filter((m) => m.subject === 'You left something in your NOVA cart');
  assert.deepEqual(recovery.map((m) => m.to[0]), ['yes@example.test']);
  assert.ok(recovery[0].html.includes('https://checkout.example/recover') && /unsubscribe/.test(recovery[0].html), 'recovery link and unsubscribe link');
  assert.equal(sent.filter((m) => m.to[0] === 'no@example.test').length, 0, 'never emailed without consent');
});

test('new pages are served, noindex, and order pages are rewritten to one page', async () => {
  for (const path of ['/account/sign-in/', '/account/sign-up/', '/account/reset-password/', '/account/', '/account/orders/', '/account/settings/', '/track/', '/admin/stock/', '/it/account/', '/it/shop/']) {
    const res = await fetch(`${origin}${path}`);
    assert.equal(res.status, 200, path);
    const html = await res.text();
    if (path.startsWith('/it/shop/')) assert.ok(html.includes('hreflang="it"') && html.includes('<html lang="it">'));
    else assert.ok(html.includes('noindex'), `${path} is noindex`);
  }
  assert.equal((await fetch(`${origin}/account/orders/NOVA-1001/`)).status, 200);
  assert.equal((await fetch(`${origin}/it/orders/NOVA-1001/setup/`)).status, 200);
  assert.equal((await fetch(`${origin}/account/orders/../../admin/`)).status !== 500, true);
});
