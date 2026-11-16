// Admin: order list, order detail and stock. Every request is checked on the server.
import { data, t, plural, money, h, api } from './core.js';

const root = document.querySelector('[data-admin]');
const view = root.dataset.admin;
const gate = root.querySelector('[data-admin-gate]');
const content = root.querySelector('[data-admin-content]');
const statusBox = root.querySelector('[data-status]');
const say = (msg) => { if (statusBox) { statusBox.hidden = !msg; statusBox.querySelector('span').textContent = msg || ''; } };
const when = new Intl.DateTimeFormat(data.locale, { dateStyle: 'medium', timeStyle: 'short' });
const statusTag = (s) => h('span', { class: `status${['pending', 'cancelled', 'refunded'].includes(s) ? ' status--steel' : ''}`, text: t(`status.${s}`) });
const post = (path, body) => api(path, { method: 'POST', body });

function deny(err) {
  gate.hidden = false;
  content.hidden = true;
  if (err.status === 401) { gate.querySelector('span').textContent = t('admin.signin'); root.querySelector('[data-admin-signin]').hidden = false; }
  else if (err.code === 'mfa_required') { gate.querySelector('span').textContent = t('admin.mfa'); root.querySelector('[data-admin-signin]').hidden = false; }
  else gate.querySelector('span').textContent = err.status === 403 ? t('admin.denied') : t('admin.error');
}
const show = () => { gate.hidden = true; content.hidden = false; };

// ---------- Order list ----------
if (view === 'list') {
  const form = root.querySelector('[data-admin-filters]');
  const load = async () => {
    try {
      const out = await api(`/api/admin/orders?${new URLSearchParams(new FormData(form))}`);
      show();
      root.querySelector('[data-admin-count]').textContent = out.total ? plural('admin.count', out.total) : t('admin.none');
      root.querySelector('[data-admin-rows]').replaceChildren(...out.orders.map((o) => h('tr', {},
        h('th', { scope: 'row', class: 'num' }, h('a', { href: `/admin/order/?number=${encodeURIComponent(o.number)}`, text: o.number })),
        h('td', { text: when.format(new Date(o.created_at)) }), h('td', {}, statusTag(o.status)),
        h('td', { text: [o.customer_name, o.email || t('admin.guest'), o.shipping_country].filter(Boolean).join(' · ') }),
        h('td', { text: o.items.map((i) => `${i.quantity} × ${i.variant_id}`).join(', ') }),
        h('td', { text: money(o.total, o.currency) }),
        h('td', {}, o.provider_payment_id && o.payment_provider === 'stripe' ? h('a', { href: `https://dashboard.stripe.com/payments/${encodeURIComponent(o.provider_payment_id)}`, target: '_blank', rel: 'noopener noreferrer', text: 'Stripe', 'aria-label': `${t('admin.open_payment')}: ${o.number}` }) : h('span', { class: 'muted', text: o.payment_provider })))));
    } catch (err) { deny(err); }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); load(); });
  load();
}

// ---------- Order detail ----------
const NEXT = { paid: ['packed', 'shipped', 'cancelled'], awaiting_details: ['in_setup', 'cancelled'], in_setup: ['ready_for_review', 'awaiting_details', 'cancelled'], ready_for_review: ['in_setup', 'delivered'], packed: ['shipped', 'paid', 'cancelled'], shipped: ['delivered', 'packed'], delivered: ['shipped'], pending: ['cancelled'] };
if (view === 'order') {
  const number = new URLSearchParams(location.search).get('number');
  const form = root.querySelector('[data-form="admin-order"]');
  const address = (a) => (a ? [a.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join(', ') : '');
  const load = async () => {
    try {
      const { order: o } = await api(`/api/admin/order?number=${encodeURIComponent(number)}`);
      show();
      document.querySelector('[data-order-number]').textContent = o.number;
      const facts = [['Status', statusTag(o.status)], [t('admin.customer'), [o.customer_name, o.email].filter(Boolean).join(' · ')], [t('admin.ship_to'), address(o.shipping_address)], [t('admin.bill_to'), address(o.billing_address)], ['VAT ID', o.vat_id || ''],
        [t('admin.payment'), o.provider_payment_id ? h('a', { href: `https://dashboard.stripe.com/payments/${encodeURIComponent(o.provider_payment_id)}`, target: '_blank', rel: 'noopener noreferrer', text: o.provider_payment_id }) : o.payment_provider],
        ['Total', `${money(o.total, o.currency)} (VAT ${money(o.tax_amount, o.currency)}, shipping ${money(o.shipping_amount, o.currency)})`], ['Invoice', o.invoice_url ? h('a', { href: o.invoice_url, target: '_blank', rel: 'noopener noreferrer', text: 'Open' }) : '']];
      root.querySelector('[data-facts]').replaceChildren(...facts.map(([k, v]) => h('tr', {}, h('th', { scope: 'row', text: k }), h('td', {}, v))));
      root.querySelector('[data-items]').replaceChildren(...o.items.map((i) => h('li', { class: 'row row--between' }, h('span', { text: `${i.quantity} × ${i.name} (${i.variant_id})` }), h('span', { class: 'mono', text: money(i.line_total, o.currency) }))));
      const setup = root.querySelector('[data-setup]');
      const hasSite = o.items.some((i) => i.product_type === 'website');
      root.querySelector('[data-setup-box]').hidden = !hasSite;
      setup.replaceChildren(...(o.setup ? [
        h('table', { class: 'spec' }, h('tbody', {}, Object.entries(o.setup.answers || {}).map(([k, v]) => h('tr', {}, h('th', { scope: 'row', text: k }), h('td', { text: v }))))),
        h('ul', { class: 'stack small' }, (o.setup.files || []).map((f) => h('li', {}, f.url ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer', text: f.name }) : f.name))),
        o.setup.change_request ? h('p', { class: 'notice', text: o.setup.change_request }) : null
      ] : [h('p', { class: 'muted', text: t('admin.no_setup') })]));
      root.querySelector('[data-log]').replaceChildren(...o.log.map((l) => h('tr', {}, h('td', { text: when.format(new Date(l.created_at)) }), h('td', { text: `${l.from_status || '-'} → ${l.to_status}` }), h('td', { text: l.actor }), h('td', { text: l.note || '' }))));
      root.querySelector('[data-emails]').replaceChildren(...o.emails.map((m) => h('tr', {}, h('td', { text: when.format(new Date(m.created_at)) }), h('td', { text: m.template }), h('td', { text: m.to_email }), h('td', {}, h('span', { class: `status${m.status === 'sent' ? '' : ' status--steel'}`, text: m.status })),
        h('td', {}, h('button', { class: 'btn btn--sm btn--outline', type: 'button', text: t('admin.resend'), onclick: async () => { try { const r = await post('/api/admin/resend', { id: m.id }); say(r.ok ? t('admin.resent') : t('admin.resend_failed')); load(); } catch { say(t('admin.resend_failed')); } } })))));
      root.querySelector('[data-notes]').replaceChildren(...o.notes.map((n) => h('li', { class: 'panel', text: `${when.format(new Date(n.created_at))} · ${n.author}: ${n.body}` })));
      const select = form.elements.status;
      select.replaceChildren(h('option', { value: '', text: t(`status.${o.status}`) }), ...(NEXT[o.status] || []).map((s) => h('option', { value: s, text: `→ ${t(`status.${s}`)}` })));
      for (const k of ['tracking_number', 'tracking_carrier', 'tracking_url', 'preview_url']) form.elements[k].value = o[k] || '';
      form.elements.preview_url.closest('.field').hidden = !hasSite;
    } catch (err) { deny(err); }
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    // Cancelling is destructive: ask first.
    if (v.status === 'cancelled' && !window.confirm(`${t('status.cancelled')}: ${number}?`)) return;
    try { await post('/api/admin/order', { number, ...v, status: v.status || null }); form.elements.note.value = ''; say(t('admin.saved')); load(); }
    catch (err) { say(err.code === 'transition_not_allowed' ? t('admin.transition') : t('admin.error')); }
  });
  load();
}

// ---------- Stock ----------
if (view === 'stock') {
  const rows = root.querySelector('[data-stock-rows]');
  const render = (variants) => rows.replaceChildren(...variants.map((v) => {
    const input = h('input', { class: 'input mono', type: 'number', min: 0, step: 1, value: v.stock, 'aria-label': `${t('admin.col_stock')}: ${v.id}` });
    return h('tr', {},
      h('th', { scope: 'row' }, h('span', { text: `${v.name} ` }), h('span', { class: 'label muted', text: v.id }), v.low ? h('span', { class: 'status status--solid', text: t('admin.low') }) : null),
      h('td', {}, input), h('td', { class: 'num', text: v.reserved }), h('td', { class: 'num', text: v.available }),
      h('td', {}, h('button', { class: 'btn btn--sm btn--secondary', type: 'button', text: t('admin.save'), onclick: async () => {
        const stock = Number(input.value);
        if (!Number.isInteger(stock) || stock < 0) return;
        try { render((await post('/api/admin/stock', { variant_id: v.id, stock })).variants); say(t('admin.saved')); } catch { say(t('admin.error')); }
      } })));
  }));
  api('/api/admin/stock').then((out) => { show(); render(out.variants); }, deny);
}
