// Phase 2 pages: sign-in, sign-up, password reset, the account area, order tracking,
// the website set-up page, the newsletter result page and the full admin.
// All of them are noindex. Data is loaded by the browser modules after sign-in checks on the server.
import { esc, icon, fieldError } from './lib/layout.mjs';

const field = (id, label, input, { hint, required = true } = {}) =>
  `<div class="field"><label class="label" for="${id}">${label}</label>${input.replace('<input', `<input id="${id}"${required ? ' required' : ''} aria-describedby="${id}-err${hint ? ` ${id}-hint` : ''}"`).replace('<textarea', `<textarea id="${id}"${required ? ' required' : ''} aria-describedby="${id}-err"`).replace('<select', `<select id="${id}"`)}${hint ? `<p class="field-hint" id="${id}-hint">${hint}</p>` : ''}${fieldError(`${id}-err`)}</div>`;
const status = () => `<p class="notice" data-status role="status" hidden>${icon.info}<span></span></p>`;
const head = (eyebrow, title, lead = '') => `<section class="page-head"><div class="wrap"><p class="label muted">${eyebrow}</p><h1 class="display-xl">${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div></section>`;
const countryOptions = (ctx) => ctx.site.shipCountries.map((c) => [c, ctx.countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], ctx.language.locale)).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');

// Google's own button: white, its four-colour mark, 48px, 4px corners. Apple stays hidden until it is switched on.
function providers(ctx) {
  const { t, lang } = ctx;
  return `<div class="stack" data-providers hidden>
    <a class="btn btn--provider btn--block" data-provider="google" href="/api/auth/oauth?provider=google&amp;lang=${lang}" hidden><img src="/assets/img/google-g.svg" width="18" height="18" alt="">${t('auth.google')}</a>
    <a class="btn btn--secondary btn--block" data-provider="apple" href="/api/auth/oauth?provider=apple&amp;lang=${lang}" hidden>${t('auth.apple')}</a>
    <p class="label muted or-rule"><span>${t('auth.or')}</span></p>
  </div>`;
}

function signIn(ctx) {
  const { t, url, site } = ctx;
  const body = `${head(t('account.eyebrow'), t('auth.sign_in_title'), t('auth.sign_in_lead'))}
<section class="section section--flush"><div class="wrap split" data-auth="sign-in">
  <div class="form stack-lg">
    ${status()}
    ${providers(ctx)}
    <form class="stack" data-form="sign-in" novalidate>
      ${field('si-email', t('form.email'), '<input class="input" name="email" type="email" autocomplete="username">')}
      ${field('si-password', t('auth.password'), '<input class="input" name="password" type="password" autocomplete="current-password">')}
      <div class="field" data-turnstile></div>
      <button class="btn btn--primary btn--block" type="submit">${t('auth.sign_in')}</button>
      <p class="small"><a href="${url('/account/reset-password/')}">${t('auth.forgot')}</a> · ${t('auth.no_account')} <a href="${url('/account/sign-up/')}">${t('auth.create')}</a></p>
    </form>
    <form class="panel stack" data-form="magic" novalidate>
      <h2 class="title">${t('auth.link_title')}</h2><p class="small muted">${t('auth.link_text')}</p>
      ${field('ml-email', t('form.email'), '<input class="input" name="email" type="email" autocomplete="email">')}
      <button class="btn btn--secondary" type="submit">${t('auth.link_send')}</button>
    </form>
  </div>
  <div class="stack" data-mfa hidden>
    <h2 class="title">${t('admin.mfa_title')}</h2>
    <p data-mfa-setup hidden>${t('admin.mfa_setup_text')}<br><span class="label">${t('admin.mfa_key')}</span> <code class="mono" data-mfa-secret></code></p>
    <p class="muted">${t('admin.mfa_text')}</p>
    <form class="stack" data-form="mfa" novalidate>${field('mfa-code', t('admin.mfa_code'), '<input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8">')}<button class="btn btn--secondary" type="submit">${t('admin.mfa_verify')}</button></form>
  </div>
</div></section>`;
  return { path: '/account/sign-in/', title: `${t('auth.sign_in_title')} | ${site.name}`, index: false, orange: 'page', body, scripts: ['auth.js'] };
}

function signUp(ctx) {
  const { t, url, site } = ctx;
  const body = `${head(t('account.eyebrow'), t('auth.sign_up_title'), t('auth.sign_up_lead'))}
<section class="section section--flush"><div class="wrap" data-auth="sign-up"><div class="form stack-lg">
  ${status()}
  ${providers(ctx)}
  <form class="stack" data-form="sign-up" novalidate>
    ${field('su-email', t('form.email'), '<input class="input" name="email" type="email" autocomplete="email">')}
    ${field('su-password', t('auth.password'), '<input class="input" name="password" type="password" autocomplete="new-password" minlength="10">', { hint: t('auth.password_hint') })}
    <label class="check"><input type="checkbox" name="news"><span>${t('auth.news_optin')}</span></label>
    <div class="field" data-turnstile></div>
    <button class="btn btn--primary btn--block" type="submit">${t('auth.sign_up')}</button>
    <p class="small">${t('auth.have_account')} <a href="${url('/account/sign-in/')}">${t('auth.sign_in')}</a> · <a href="${url('/legal/privacy/')}">${t('footer.privacy')}</a></p>
  </form>
</div></div></section>`;
  return { path: '/account/sign-up/', title: `${t('auth.sign_up_title')} | ${site.name}`, index: false, orange: 'page', body, scripts: ['auth.js'] };
}

function reset(ctx) {
  const { t, site } = ctx;
  const body = `${head(t('account.eyebrow'), t('auth.reset_title'), t('auth.reset_lead'))}
<section class="section section--flush"><div class="wrap" data-auth="reset"><div class="form stack-lg">
  ${status()}
  <form class="stack" data-form="reset" novalidate>
    ${field('rp-email', t('form.email'), '<input class="input" name="email" type="email" autocomplete="email">')}
    <div class="field" data-turnstile></div>
    <button class="btn btn--primary" type="submit">${t('auth.reset_send')}</button>
  </form>
  <form class="stack" data-form="new-password" novalidate hidden>
    <h2 class="title">${t('auth.new_password_title')}</h2>
    ${field('np-password', t('auth.new_password'), '<input class="input" name="password" type="password" autocomplete="new-password" minlength="10">', { hint: t('auth.password_hint') })}
    <button class="btn btn--secondary" type="submit">${t('auth.save_password')}</button>
  </form>
</div></div></section>`;
  return { path: '/account/reset-password/', title: `${t('auth.reset_title')} | ${site.name}`, index: false, orange: 'page', body, scripts: ['auth.js'] };
}

// Account area: shared shell with a sub-navigation.
function shell(ctx, { path, page, active, title, body, orange = 'none' }) {
  const { t, url, site } = ctx;
  const items = [['overview', '/account/', t('account.nav_overview')], ['orders', '/account/orders/', t('account.nav_orders')], ['addresses', '/account/addresses/', t('account.nav_addresses')],
    ['company', '/account/company/', t('account.nav_company')], ['settings', '/account/settings/', t('account.nav_settings')]];
  const html = `${head(t('account.eyebrow'), title)}
<section class="section section--flush"><div class="wrap split split--account" data-account-page="${page}">
  <nav class="account-nav" aria-label="${t('account.menu')}"><ul>${items.map(([id, href, label]) => `<li><a href="${url(href)}"${id === active ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ul></nav>
  <div class="stack-lg">
    <p class="loading" data-loading role="status">${t('setup.loading')}</p>
    ${status()}
    <div class="stack-lg" data-content hidden>${body}</div>
  </div>
</div></section>`;
  return { path, title: `${title} | ${site.name}`, index: false, orange, body: html, scripts: ['account.js'] };
}

function addressForm(ctx) {
  const { t } = ctx;
  return `<form class="panel stack" data-form="address" novalidate hidden>
    <h2 class="title" data-address-title>${t('account.add_address')}</h2>
    <input type="hidden" name="id">
    ${field('ad-label', t('account.label'), '<input class="input" name="label">', { required: false })}
    ${field('ad-name', t('account.full_name'), '<input class="input" name="name" autocomplete="name">')}
    ${field('ad-line1', t('account.line1'), '<input class="input" name="line1" autocomplete="address-line1">')}
    ${field('ad-line2', t('account.line2'), '<input class="input" name="line2" autocomplete="address-line2">', { required: false })}
    <div class="grid grid-2">${field('ad-postal', t('account.postal_code'), '<input class="input" name="postal_code" autocomplete="postal-code">')}${field('ad-city', t('account.city'), '<input class="input" name="city" autocomplete="address-level2">')}</div>
    ${field('ad-state', t('account.state'), '<input class="input" name="state" autocomplete="address-level1">', { required: false })}
    ${field('ad-country', t('account.country'), `<select class="select" name="country" autocomplete="country" required>${countryOptions(ctx)}</select>`)}
    ${field('ad-phone', t('account.phone'), '<input class="input" name="phone" type="tel" autocomplete="tel">', { required: false })}
    <label class="check"><input type="checkbox" name="is_default"><span>${t('account.default')}</span></label>
    <div class="row"><button class="btn btn--primary" type="submit">${t('account.save')}</button><button class="btn btn--outline" type="button" data-address-cancel>${t('account.cancel')}</button></div>
  </form>`;
}

function accountPages(ctx) {
  const { t } = ctx;
  return [
    shell(ctx, { path: '/account/', page: 'overview', active: 'overview', title: t('account.title'), body: `
      <p class="notice" data-verify-notice hidden>${icon.info}<span>${t('account.verify_notice')}</span></p>
      <div class="stack"><h2 class="title">${t('account.plans')}</h2><div data-plans></div></div>
      <div class="stack"><h2 class="title">${t('account.recent_orders')}</h2><ul class="cart-lines" data-orders></ul></div>` }),
    shell(ctx, { path: '/account/orders/', page: 'orders', active: 'orders', title: t('account.orders_title'), body: `
      <p class="notice" data-verify-notice hidden>${icon.info}<span>${t('account.verify_notice')}</span></p><ul class="cart-lines" data-orders></ul>` }),
    shell(ctx, { path: '/account/orders/view/', page: 'order', active: 'orders', title: t('account.order_title'), body: `
      <div class="row row--between"><h2 class="display-md mono" data-order-number></h2><span class="status" data-order-status></span></div>
      <table class="spec"><tbody data-order-facts></tbody></table>
      <ul class="cart-lines" data-order-items></ul>
      <dl class="summary" data-order-totals></dl>
      <div class="row" data-order-actions></div>` }),
    shell(ctx, { path: '/account/addresses/', page: 'addresses', active: 'addresses', title: t('account.addresses_title'), orange: 'page', body: `
      <ul class="grid grid-2" data-addresses></ul>
      <div><button class="btn btn--secondary" type="button" data-address-add>${t('account.add_address')}</button></div>
      ${addressForm(ctx)}` }),
    shell(ctx, { path: '/account/company/', page: 'company', active: 'company', title: t('account.company_title'), orange: 'page', body: `
      <p class="muted">${t('account.company_lead')}</p>
      <form class="form stack" data-form="company" novalidate>
        ${field('co-name', t('account.company_name'), '<input class="input" name="company_name" autocomplete="organization">', { required: false })}
        ${field('co-vat', t('account.vat_number'), '<input class="input" name="vat_number">', { required: false })}
        ${field('co-email', t('account.invoice_email'), '<input class="input" name="invoice_email" type="email" autocomplete="email">', { required: false })}
        <button class="btn btn--primary" type="submit">${t('account.save')}</button>
      </form>` }),
    shell(ctx, { path: '/account/settings/', page: 'settings', active: 'settings', title: t('account.settings_title'), orange: 'page', body: `
      <form class="form stack" data-form="prefs" novalidate>
        <h2 class="title">${t('account.email_prefs')}</h2>
        <label class="check"><input type="checkbox" name="email_news"><span>${t('account.pref_news')}</span></label>
        <label class="check"><input type="checkbox" name="email_cart"><span>${t('account.pref_cart')}</span></label>
        <p class="small muted">${t('account.pref_note')}</p>
        <button class="btn btn--primary" type="submit">${t('account.save')}</button>
      </form>
      <form class="form stack" data-form="change-email" novalidate>
        <h2 class="title">${t('account.change_email')}</h2>
        ${field('ce-email', t('account.new_email'), '<input class="input" name="email" type="email" autocomplete="email">')}
        <button class="btn btn--secondary" type="submit">${t('account.send_link')}</button>
      </form>
      <form class="form stack" data-form="change-password" novalidate>
        <h2 class="title">${t('account.change_password')}</h2>
        ${field('cp-password', t('auth.new_password'), '<input class="input" name="password" type="password" autocomplete="new-password" minlength="10">', { hint: t('auth.password_hint') })}
        <button class="btn btn--secondary" type="submit">${t('auth.save_password')}</button>
      </form>
      <div class="form stack"><h2 class="title">${t('account.data_title')}</h2><p class="small muted">${t('account.data_text')}</p><div><a class="btn btn--outline" href="/api/account/export" download>${t('account.download_data')}</a></div></div>
      <form class="form stack panel" data-form="delete" novalidate>
        <h2 class="title">${t('account.delete_title')}</h2><p class="small">${t('account.delete_text')}</p>
        ${field('da-confirm', t('account.delete_confirm_label'), '<input class="input" name="confirm" autocomplete="off">')}
        <button class="btn btn--outline" type="submit">${t('account.delete')}</button>
      </form>` })
  ];
}

function trackPage(ctx) {
  const { t, site } = ctx;
  const body = `${head(t('account.eyebrow'), t('track.title'), t('track.lead'))}
<section class="section section--flush"><div class="wrap split" data-track>
  <form class="form stack" data-form="track" novalidate>
    ${field('tr-number', t('track.number'), '<input class="input mono" name="number" autocomplete="off" placeholder="NOVA-1001">')}
    ${field('tr-email', t('form.email'), '<input class="input" name="email" type="email" autocomplete="email">')}
    <div class="field" data-turnstile></div>
    ${status()}
    <button class="btn btn--primary" type="submit">${t('track.submit')}</button>
  </form>
  <div class="stack" data-track-result hidden>
    <div class="row row--between"><h2 class="display-md mono" data-order-number></h2><span class="status" data-order-status></span></div>
    <table class="spec"><tbody data-order-facts></tbody></table>
    <ul class="cart-lines" data-order-items></ul>
  </div>
</div></section>`;
  return { path: '/track/', title: `${t('track.title')} | ${site.name}`, index: false, orange: 'page', body, scripts: ['account.js'] };
}

function setupPage(ctx) {
  const { t, site } = ctx;
  const fields = ['business_name', 'texts', 'domain'];
  const body = `${head(t('setup.eyebrow'), t('setup.title'), t('setup.lead'))}
<section class="section section--flush"><div class="wrap" data-setup>
  <p class="loading" data-loading role="status">${t('setup.loading')}</p>
  ${status()}
  <form class="form stack" data-form="setup" novalidate hidden>
    <p class="label" data-order-number></p>
    ${fields.map((f) => `<div class="field" data-setup-field="${f}" hidden><label class="label" for="sf-${f}">${t(`setup.field_${f}`)}</label>${f === 'texts' ? `<textarea class="textarea" id="sf-${f}" name="${f}" aria-describedby="sf-${f}-hint"></textarea>` : `<input class="input" id="sf-${f}" name="${f}"${f === 'texts' || f === 'domain' ? ` aria-describedby="sf-${f}-hint"` : ''}>`}${f !== 'business_name' ? `<p class="field-hint" id="sf-${f}-hint">${t(`setup.field_${f}_hint`)}</p>` : ''}</div>`).join('')}
    <div class="field" data-setup-files><label class="label" for="sf-files">${t('setup.files')}</label><input class="input" id="sf-files" type="file" multiple accept=".png,.jpg,.jpeg,.svg,.pdf,image/png,image/jpeg,image/svg+xml,application/pdf" aria-describedby="sf-files-hint"><p class="field-hint" id="sf-files-hint">${t('setup.files_hint')}</p><ul class="stack small" data-file-list></ul></div>
    <button class="btn btn--primary" type="submit">${t('setup.submit')}</button>
  </form>
  <div class="form stack" data-review hidden>
    <h2 class="display-md">${t('setup.review_title')}</h2><p>${t('setup.review_lead')}</p>
    <div><a class="btn btn--outline" data-preview target="_blank" rel="noopener noreferrer">${t('setup.open_preview')} ${icon.external}<span class="sr-only">${t('common.new_tab')}</span></a></div>
    <button class="btn btn--secondary" type="button" data-approve>${t('setup.approve')}</button>
    <form class="stack" data-form="changes" novalidate>${field('sf-changes', t('setup.changes'), '<textarea class="textarea" name="message"></textarea>')}<button class="btn btn--outline" type="submit">${t('setup.request_changes')}</button></form>
  </div>
</div></section>`;
  return { path: '/orders/setup/', title: `${t('setup.meta')} | ${site.name}`, index: false, orange: 'page', body, scripts: ['setup.js'] };
}

function newsletterPage(ctx) {
  const { t, url, site } = ctx;
  const states = ['confirmed', 'unsubscribed', 'invalid'];
  const body = `<section class="page-head"><div class="wrap" data-newsletter-page>${states.map((s) => `<div class="stack" data-state="${s}" hidden><h1 class="display-xl">${t(`newsletter.${s}_title`)}</h1><p class="lead">${t(`newsletter.${s}_text`)}</p></div>`).join('')}
  <div><a class="btn btn--secondary" href="${url('/')}">${t('nav.home')}</a></div></div></section>`;
  return { path: '/newsletter/', title: `${t('newsletter.meta')} | ${site.name}`, index: false, orange: 'header', body, scripts: ['account.js'] };
}

function adminPages(ctx) {
  const { t, site } = ctx;
  const statuses = t.raw('client.status');
  const sub = (active) => `<nav class="cat-nav" aria-label="Admin"><a class="tag" href="/admin/"${active === 'orders' ? ' aria-current="page"' : ''}>${t('admin.orders')}</a><a class="tag" href="/admin/stock/"${active === 'stock' ? ' aria-current="page"' : ''}>${t('admin.stock')}</a></nav>`;
  const gate = `<p class="notice" data-admin-gate role="status">${icon.info}<span>${t('admin.checking')}</span></p><p data-admin-signin hidden><a class="btn btn--secondary" href="/account/sign-in/?next=/admin/">${t('auth.sign_in')}</a></p>`;
  const list = `${head(t('admin.eyebrow'), t('admin.orders'))}
<section class="section section--flush"><div class="wrap stack-lg" data-admin="list">
  ${sub('orders')}${gate}
  <div class="stack-lg" data-admin-content hidden>
    <form class="admin-bar" data-admin-filters>
      <div class="field"><label class="label" for="a-q">${t('admin.search')}</label><input class="input" id="a-q" name="q" type="search" placeholder="${t('admin.search_hint')}"></div>
      <div class="field"><label class="label" for="a-status">${t('admin.status')}</label><select class="select" id="a-status" name="status"><option value="">${t('shop.all')}</option>${Object.entries(statuses).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
      <button class="btn btn--secondary" type="submit">${t('admin.apply')}</button>
    </form>
    <p class="label" data-admin-count role="status" aria-live="polite"></p>
    <div class="table-scroll"><table class="spec spec--data"><thead><tr><th scope="col">${t('admin.col_number')}</th><th scope="col">${t('admin.col_date')}</th><th scope="col">${t('admin.status')}</th><th scope="col">${t('admin.col_customer')}</th><th scope="col">${t('admin.col_items')}</th><th scope="col">${t('admin.col_total')}</th><th scope="col">${t('admin.col_payment')}</th></tr></thead><tbody data-admin-rows></tbody></table></div>
    <form class="admin-bar" data-admin-export action="/api/admin/export" method="get">
      <div class="field"><label class="label" for="x-from">${t('admin.export_from')}</label><input class="input" id="x-from" name="from" type="date"></div>
      <div class="field"><label class="label" for="x-to">${t('admin.export_to')}</label><input class="input" id="x-to" name="to" type="date"></div>
      <button class="btn btn--outline" type="submit">${t('admin.export')}</button>
      <p class="small muted">${t('admin.export_hint')}</p>
    </form>
    <p class="small muted">${t('admin.phase_note')}</p>
  </div>
</div></section>`;
  const detail = `<section class="page-head"><div class="wrap"><p class="label muted"><a href="/admin/">${t('admin.back')}</a></p><h1 class="display-xl mono" data-order-number>${t('admin.orders')}</h1></div></section>
<section class="section section--flush"><div class="wrap stack-lg" data-admin="order">
  ${gate}
  <div class="split" data-admin-content hidden>
    <div class="stack-lg">
      <table class="spec"><tbody data-facts></tbody></table>
      <div class="stack"><h2 class="title">${t('admin.items')}</h2><ul class="cart-lines" data-items></ul></div>
      <div class="stack" data-setup-box><h2 class="title">${t('admin.setup')}</h2><div data-setup></div></div>
      <div class="stack"><h2 class="title">${t('admin.log')}</h2><table class="spec spec--data"><tbody data-log></tbody></table></div>
      <div class="stack"><h2 class="title">${t('admin.emails')}</h2><table class="spec spec--data"><tbody data-emails></tbody></table></div>
    </div>
    <div class="stack-lg">
      ${status()}
      <form class="panel stack" data-form="admin-order" novalidate>
        ${field('ao-status', t('admin.change_status'), '<select class="select" name="status"></select>', { required: false })}
        ${field('ao-tracking', t('admin.tracking_number'), '<input class="input mono" name="tracking_number">', { required: false })}
        ${field('ao-carrier', t('admin.carrier'), '<input class="input" name="tracking_carrier">', { required: false })}
        ${field('ao-url', t('admin.tracking_url'), '<input class="input" name="tracking_url" type="url">', { required: false })}
        ${field('ao-preview', t('admin.preview_url'), '<input class="input" name="preview_url" type="url">', { required: false })}
        ${field('ao-note', t('admin.add_note'), '<textarea class="textarea" name="note"></textarea>', { required: false })}
        <button class="btn btn--secondary" type="submit">${t('admin.save')}</button>
      </form>
      <div class="stack"><h2 class="title">${t('admin.notes')}</h2><ul class="stack small" data-notes></ul></div>
    </div>
  </div>
</div></section>`;
  const stock = `${head(t('admin.eyebrow'), t('admin.stock_title'))}
<section class="section section--flush"><div class="wrap stack-lg" data-admin="stock">
  ${sub('stock')}${gate}${status()}
  <div class="table-scroll" data-admin-content hidden><table class="spec spec--data"><thead><tr><th scope="col">${t('admin.col_variant')}</th><th scope="col">${t('admin.col_stock')}</th><th scope="col">${t('admin.col_reserved')}</th><th scope="col">${t('admin.col_available')}</th><th scope="col"><span class="sr-only">${t('admin.save')}</span></th></tr></thead><tbody data-stock-rows></tbody></table></div>
</div></section>`;
  return [
    { path: '/admin/', title: `${t('admin.orders')} | ${site.name}`, index: false, orange: 'none', body: list, scripts: ['admin.js'] },
    { path: '/admin/order/', title: `${t('admin.orders')} | ${site.name}`, index: false, orange: 'none', body: detail, scripts: ['admin.js'] },
    { path: '/admin/stock/', title: `${t('admin.stock')} | ${site.name}`, index: false, orange: 'none', body: stock, scripts: ['admin.js'] }
  ];
}

export function accountAndAdminPages(ctx) {
  // The admin is English only; it is built once, at the root.
  return [signIn(ctx), signUp(ctx), reset(ctx), ...accountPages(ctx), trackPage(ctx), setupPage(ctx), newsletterPage(ctx), ...(ctx.language.prefix ? [] : adminPages(ctx))];
}
