// The account area, order tracking and the newsletter result page.
import { data, t, money, url, h, api, cart, optionText, mountTurnstile, validateForm, setFieldError } from './core.js';

const date = (d) => new Intl.DateTimeFormat(data.locale, { dateStyle: 'medium' }).format(new Date(d));
const $ = (sel, root = document) => root.querySelector(sel);
const statusBox = $('[data-status]');
const say = (msg) => { if (!statusBox) return; statusBox.hidden = !msg; statusBox.querySelector('span').textContent = msg || ''; };

function orderFacts(o) {
  const rows = [[t('track.placed'), date(o.created_at)]];
  if (o.tracking_number) rows.push([t('track.tracking'), o.tracking_url ? h('a', { href: o.tracking_url, target: '_blank', rel: 'noopener noreferrer', text: o.tracking_number }) : o.tracking_number]);
  if (o.tracking_carrier) rows.push([t('track.carrier'), o.tracking_carrier]);
  return rows.map(([k, v]) => h('tr', {}, h('th', { scope: 'row', text: k }), h('td', {}, v)));
}
const statusTag = (s) => h('span', { class: `status${['pending', 'cancelled', 'refunded'].includes(s) ? ' status--steel' : ''}`, text: t(`status.${s}`) });
const itemLine = (i, currency) => h('li', { class: 'cart-line' },
  h('div', { class: 'well' }, i.image ? h('img', { src: i.image, alt: '', loading: 'lazy' }) : null),
  h('div', { class: 'cart-line-main' }, h('p', { class: 'pcard-name' }, i.slug ? h('a', { href: url(`/products/${i.slug}/`), text: i.name }) : i.name), h('p', { class: 'label muted', text: [i.variant_id, optionText(i.options)].filter(Boolean).join(' · ') }), h('p', { class: 'small muted', text: `${i.quantity} × ${money(i.unit_amount, currency)}` })),
  h('p', { class: 'cart-line-total', text: money(i.line_total, currency) }));

function showOrder(root, o) {
  $('[data-order-number]', root).textContent = o.number;
  const tag = statusTag(o.status);
  tag.setAttribute('data-order-status', '');
  $('[data-order-status]', root).replaceWith(tag);
  $('[data-order-facts]', root).replaceChildren(...orderFacts(o));
  $('[data-order-items]', root).replaceChildren(...o.items.map((i) => itemLine(i, o.currency)));
}

// ---------- Track an order (no account) ----------
const trackRoot = $('[data-track]');
if (trackRoot) {
  const form = $('[data-form="track"]', trackRoot);
  const widget = mountTurnstile($('[data-turnstile]', form));
  const q = new URLSearchParams(location.search);
  if (q.get('number')) form.elements.number.value = q.get('number');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    if (!validateForm(form)) return;
    try {
      const { order } = await api('/api/track', { method: 'POST', body: { number: form.elements.number.value.trim(), email: form.elements.email.value.trim(), turnstile: (await widget).token() } });
      showOrder(trackRoot, order);
      $('[data-track-result]', trackRoot).hidden = false;
    } catch (err) {
      say(err.status === 429 ? t('auth.rate') : err.code === 'turnstile_failed' ? t('form.turnstile') : t('track.not_found'));
      (await widget).reset();
    }
  });
}

// ---------- Newsletter result page ----------
const news = $('[data-newsletter-page]');
if (news) {
  const state = new URLSearchParams(location.search).get('state');
  ($(`[data-state="${['confirmed', 'unsubscribed'].includes(state) ? state : 'invalid'}"]`, news)).hidden = false;
}

// ---------- Account area ----------
const page = $('[data-account-page]')?.dataset.accountPage;
if (page) {
  const content = $('[data-content]');
  const loading = $('[data-loading]');
  const ready = () => { loading.hidden = true; content.hidden = false; };
  const fail = (err) => {
    if (err?.status === 401) { location.href = `${url('/account/sign-in/')}?next=${encodeURIComponent(location.pathname)}`; return; }
    loading.hidden = true;
    say(err?.code === 'email_not_verified' ? t('account.verify_first') : t('account.error'));
  };
  const post = (path, body) => api(path, { method: 'POST', body: { ...body, lang: data.lang } });
  const q = new URLSearchParams(location.search);

  const orderRow = (o) => h('li', { class: 'cart-line' },
    h('div', { class: 'well' }, o.items[0]?.image ? h('img', { src: o.items[0].image, alt: '', loading: 'lazy' }) : null),
    h('div', { class: 'cart-line-main' }, h('p', { class: 'pcard-name' }, h('a', { href: url(`/account/orders/${o.number}/`), text: o.number })), h('p', { class: 'small muted', text: `${date(o.created_at)} · ${o.items.length} × ${o.items.map((i) => i.name).join(', ')}` }), statusTag(o.status)),
    h('p', { class: 'cart-line-total', text: money(o.total, o.currency) }));

  async function loadOrders(limit) {
    const list = $('[data-orders]');
    try {
      const { orders } = await api('/api/account/orders');
      const shown = limit ? orders.slice(0, limit) : orders;
      list.replaceChildren(...(shown.length ? shown.map(orderRow) : [h('li', { class: 'muted', text: t('account.no_orders') })]));
    } catch (err) {
      if (err.code === 'email_not_verified') $('[data-verify-notice]').hidden = false; else throw err;
    }
  }

  const loaders = {
    async overview() {
      const me = await api('/api/account');
      if (q.get('welcome')) say(me.linked_orders ? `${t('account.welcome')} ${t('account.linked')}` : t('account.welcome'));
      $('[data-verify-notice]').hidden = me.verified;
      const plans = $('[data-plans]');
      plans.replaceChildren(...(me.plans.length ? [h('ul', { class: 'stack' }, me.plans.map((p) => h('li', { class: 'row row--between panel' },
        h('div', { class: 'stack' }, h('p', { class: 'title', text: p.name || p.id }), h('p', { class: 'label', text: `${money(p.unit_amount, p.currency)} · ${t(`account.${p.billing}`)}` }),
          p.current_period_end ? h('p', { class: 'small muted', text: t(p.cancel_at_period_end || p.status === 'canceled' ? 'account.ends' : 'account.next_payment', { date: date(p.current_period_end) }) }) : null),
        statusTag(p.status === 'active' ? 'paid' : p.status === 'canceled' ? 'cancelled' : 'pending')))),
        h('button', { class: 'btn btn--secondary', type: 'button', text: t('account.manage_plan'), onclick: async () => { try { location.href = (await post('/api/plan/portal', {})).url; } catch { say(t('account.error')); } } })]
        : [h('p', { class: 'muted', text: t('account.no_plans') })]));
      if (me.verified) await loadOrders(3);
    },
    orders: () => loadOrders(),
    async order() {
      const number = location.pathname.match(/([A-Z]+-\d+)\/?$/)?.[1] || q.get('number');
      const { orders } = await api(`/api/account/orders?number=${encodeURIComponent(number)}`);
      const o = orders[0];
      showOrder(content, o);
      $('[data-order-totals]').replaceChildren(...[[t('cart.subtotal'), o.subtotal], [t('cart.shipping'), o.shipping_amount], [t('cart.vat'), o.tax_amount], [t('cart.total'), o.total]].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: money(v, o.currency) })]));
      const actions = $('[data-order-actions]');
      if (o.invoice_url) actions.append(h('a', { class: 'btn btn--outline', href: o.invoice_url, target: '_blank', rel: 'noopener noreferrer', text: t('account.invoice') }));
      if (o.has_website && ['awaiting_details', 'in_setup'].includes(o.status)) actions.append(h('a', { class: 'btn btn--outline', href: url(`/orders/${o.number}/setup/`), text: t('account.setup_cta') }));
      if (o.status === 'ready_for_review') actions.append(h('a', { class: 'btn btn--outline', href: url(`/orders/${o.number}/setup/`), text: t('account.review_cta') }));
      actions.append(h('button', { class: 'btn btn--secondary', type: 'button', text: t('account.reorder'), onclick: () => { for (const i of o.items) if (i.type !== 'website') cart.add(i.product_id, i.variant_id, i.quantity); say(t('account.reorder_done')); document.dispatchEvent(new CustomEvent('nova-cart-added', {})); } }));
    },
    async addresses() {
      const list = $('[data-addresses]');
      const form = $('[data-form="address"]');
      const render = (addresses) => list.replaceChildren(...(addresses.length ? addresses.map((a) => h('li', { class: 'card address-card' },
        h('p', { class: 'label', text: [a.label, a.is_default ? t('account.default') : ''].filter(Boolean).join(' · ') || ' ' }),
        h('p', { text: [a.name, a.line1, a.line2, `${a.postal_code} ${a.city}`, a.state, a.country, a.phone].filter(Boolean).join('\n') }),
        h('div', { class: 'row' },
          h('button', { class: 'link-btn', type: 'button', text: t('account.edit'), onclick: () => { for (const [k, v] of Object.entries(a)) { const el = form.elements[k]; if (el) el.type === 'checkbox' ? (el.checked = Boolean(v)) : (el.value = v ?? ''); } form.hidden = false; form.elements.name.focus(); } }),
          h('button', { class: 'link-btn', type: 'button', text: t('account.remove'), onclick: async () => render((await post('/api/account/addresses', { action: 'delete', id: a.id })).addresses) })))) : [h('li', { class: 'muted', text: t('account.no_addresses') })]));
      render((await api('/api/account/addresses')).addresses);
      $('[data-address-add]').addEventListener('click', () => { form.reset(); form.elements.id.value = ''; form.hidden = false; form.elements.name.focus(); });
      $('[data-address-cancel]').addEventListener('click', () => { form.hidden = true; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!validateForm(form)) return;
        const v = Object.fromEntries(new FormData(form));
        try {
          render((await post('/api/account/addresses', { action: 'save', address: { ...v, id: v.id || null, is_default: v.is_default === 'on' } })).addresses);
          form.hidden = true; say(t('account.saved'));
        } catch { say(t('account.error')); }
      });
    },
    async company() {
      const me = await api('/api/account');
      const form = $('[data-form="company"]');
      for (const k of ['company_name', 'vat_number', 'invoice_email']) form.elements[k].value = me[k] || '';
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = form.elements.invoice_email;
        if (email.value && !email.checkValidity()) { setFieldError(email, t('form.email')); return; }
        try { await post('/api/account', Object.fromEntries(new FormData(form))); say(t('account.saved')); } catch { say(t('account.error')); }
      });
    },
    async settings() {
      const me = await api('/api/account');
      const prefs = $('[data-form="prefs"]');
      prefs.elements.email_news.checked = Boolean(me.email_news);
      prefs.elements.email_cart.checked = Boolean(me.email_cart);
      prefs.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await post('/api/account', { email_news: prefs.elements.email_news.checked, email_cart: prefs.elements.email_cart.checked, language: data.lang }); say(t('account.saved')); } catch { say(t('account.error')); }
      });
      const simple = (name, path, okMsg, check) => {
        const form = $(`[data-form="${name}"]`);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!validateForm(form)) return;
          const v = Object.fromEntries(new FormData(form));
          const problem = check?.(v, form);
          if (problem) return;
          try { await post(path, v); form.reset(); say(okMsg); }
          catch (err) { say(err.code === 'active_plan' ? t('account.active_plan') : err.code === 'weak_password' ? t('account.weak_password') : t('account.error')); }
        });
      };
      simple('change-email', '/api/auth/email', t('account.email_change_sent'));
      simple('change-password', '/api/auth/password', t('account.password_saved'), (v, f) => (v.password.length < 10 ? (setFieldError(f.elements.password, t('account.weak_password')), true) : false));
      const del = $('[data-form="delete"]');
      del.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (del.elements.confirm.value !== 'DELETE') { setFieldError(del.elements.confirm, t('account.delete_confirm')); return; }
        try { await post('/api/account/delete', { confirm: 'DELETE' }); cart.clear(); location.href = url('/'); }
        catch (err) { say(err.code === 'active_plan' ? t('account.active_plan') : t('account.error')); }
      });
    }
  };
  loaders[page]().then(ready, fail);
}
