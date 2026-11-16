// Website set-up form and review. Opened from the signed link in the email, or from the account.
import { data, t, url, h, api } from './core.js';

const root = document.querySelector('[data-setup]');
const statusBox = root.querySelector('[data-status]');
const say = (msg) => { statusBox.hidden = !msg; statusBox.querySelector('span').textContent = msg || ''; };
const form = root.querySelector('[data-form="setup"]');
const review = root.querySelector('[data-review]');
const q = new URLSearchParams(location.search);
const number = location.pathname.match(/\/orders\/([A-Z]+-\d+)\/setup\/?$/)?.[1] || q.get('number');
const access = { number, exp: q.get('exp'), sig: q.get('sig') };
const query = new URLSearchParams(Object.entries(access).filter(([, v]) => v)).toString();

function render(v) {
  root.querySelector('[data-loading]').hidden = true;
  form.hidden = !['awaiting_details', 'in_setup'].includes(v.order.status);
  review.hidden = v.order.status !== 'ready_for_review';
  if (form.hidden && review.hidden) say(t('setup.saved'));
  form.querySelector('[data-order-number]').textContent = `${v.order.number} · ${v.order.items.map((i) => i.name).join(', ')}`;
  for (const el of form.querySelectorAll('[data-setup-field]')) {
    el.hidden = !v.fields.includes(el.dataset.setupField);
    const input = el.querySelector('input, textarea');
    if (v.answers[el.dataset.setupField] != null && !input.value) input.value = v.answers[el.dataset.setupField];
  }
  form.querySelector('[data-setup-files]').hidden = !v.fields.some((f) => ['logo', 'photos'].includes(f));
  form.querySelector('[data-file-list]').replaceChildren(...v.files.map((f) => h('li', { class: 'label', text: `${f.name} · ${Math.ceil(f.size / 1024)} KB` })));
  if (v.order.preview_url) review.querySelector('[data-preview]').href = v.order.preview_url;
}

async function load() {
  try { render(await api(`/api/setup?${query}`)); }
  catch (err) {
    root.querySelector('[data-loading]').hidden = true;
    say(err.code === 'link_invalid' ? t('setup.link_invalid') : t('account.error'));
    if (err.code === 'link_invalid') root.append(h('p', {}, h('a', { class: 'btn btn--secondary', href: `${url('/account/sign-in/')}?next=${encodeURIComponent(location.pathname)}`, text: t('account.sign_in') })));
  }
}

const post = (body) => api('/api/setup', { method: 'POST', body: { ...access, ...body } });

form.querySelector('input[type="file"]').addEventListener('change', async (e) => {
  for (const file of e.target.files) {
    say(t('setup.uploading', { name: file.name }));
    try {
      const res = await fetch(`/api/setup/upload?${query}&name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file, credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      render(await res.json());
      say('');
    } catch { say(t('setup.upload_failed', { name: file.name })); }
  }
  e.target.value = '';
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const answers = Object.fromEntries([...form.querySelectorAll('[data-setup-field]:not([hidden]) input, [data-setup-field]:not([hidden]) textarea')].map((i) => [i.name, i.value.trim()]));
  try { render(await post({ action: 'save', answers })); say(t('setup.saved')); } catch { say(t('account.error')); }
});

review.querySelector('[data-approve]').addEventListener('click', async () => {
  try { render(await post({ action: 'approve' })); say(t('setup.approved')); } catch { say(t('account.error')); }
});
review.querySelector('[data-form="changes"]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = e.target.elements.message.value.trim();
  if (!message) return;
  try { render(await post({ action: 'request_changes', message })); say(t('setup.changes_sent')); } catch { say(t('account.error')); }
});

if (data.lang && number) load(); else say(t('setup.link_invalid'));
