// Sign-in, sign-up and password reset. Error messages never reveal whether an email is registered.
import { data, t, url, api, mountTurnstile, validateForm, setFieldError } from './core.js';

const root = document.querySelector('[data-auth]');
const kind = root.dataset.auth;
const statusBox = root.querySelector('[data-status]');
const say = (msg) => { statusBox.hidden = !msg; statusBox.querySelector('span').textContent = msg || ''; if (msg) statusBox.focus?.(); };
const params = new URLSearchParams(location.search);
const next = params.get('next');
const goNext = (admin) => { location.href = next && /^\/[a-z0-9/_-]*$/i.test(next) ? next : url(admin ? '/admin/' : '/account/'); };

if (params.get('link') === 'expired') say(t('account.link_expired'));
if (params.get('link') === 'failed') say(t('account.link_failed'));

// Google (and Apple, if switched on) buttons appear only when the server says the provider is on.
const providers = root.querySelector('[data-providers]');
api('/api/auth/me').then((me) => {
  if (me.signed_in && kind !== 'reset') { goNext(me.admin); return; }
  let any = false;
  for (const a of root.querySelectorAll('[data-provider]')) {
    const on = Boolean(me.providers?.[a.dataset.provider]);
    a.hidden = !on;
    any ||= on;
    if (next) a.href += `&next=${encodeURIComponent(next)}`;
  }
  if (providers) providers.hidden = !any;
}).catch(() => {});

function submitter(form, handler) {
  let widget;
  const box = form.querySelector('[data-turnstile]');
  if (box) widget = mountTurnstile(box);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    if (!validateForm(form)) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await handler(Object.fromEntries(new FormData(form)), (await widget)?.token() || null);
    } catch (err) {
      say(err.status === 429 ? t('auth.rate') : err.code === 'turnstile_failed' ? t('form.turnstile') : err.code === 'weak_password' ? t('account.weak_password') : err.status === 401 ? t('auth.invalid') : t('account.error'));
      (await widget)?.reset();
    } finally {
      button.disabled = false;
    }
  });
}

const forms = Object.fromEntries([...root.querySelectorAll('[data-form]')].map((f) => [f.dataset.form, f]));

if (forms['sign-in']) {
  submitter(forms['sign-in'], async (v, turnstile) => {
    const out = await api('/api/auth/sign-in', { method: 'POST', body: { email: v.email.trim(), password: v.password, turnstile, lang: data.lang } });
    if (out.mfa_required) return showMfa(out);
    goNext(out.admin);
  });
  submitter(forms.magic, async (v) => {
    await api('/api/auth/magic-link', { method: 'POST', body: { email: v.email.trim(), lang: data.lang, next } });
    say(t('account.sent'));
    forms.magic.reset();
  });
}

// Two-step sign-in for the admin: enrol an authenticator app once, then enter its code.
const mfaBox = root.querySelector('[data-mfa]');
let factorId = null;
async function showMfa(out) {
  root.querySelector('.form').hidden = true;
  mfaBox.hidden = false;
  if (!out.mfa_enrolled) {
    const enrol = await api('/api/admin/mfa', { method: 'POST', body: { action: 'enroll' } });
    factorId = enrol.factor_id;
    mfaBox.querySelector('[data-mfa-secret]').textContent = enrol.secret;
    mfaBox.querySelector('[data-mfa-setup]').hidden = false;
  }
  forms.mfa.querySelector('input').focus();
}
forms.mfa?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = forms.mfa.elements.code;
  try {
    await api('/api/admin/mfa', { method: 'POST', body: { action: 'verify', factor_id: factorId, code: input.value.trim() } });
    goNext(true);
  } catch {
    setFieldError(input, t('admin.mfa_failed'));
  }
});

if (forms['sign-up']) {
  submitter(forms['sign-up'], async (v, turnstile) => {
    if ((v.password || '').length < 10) { setFieldError(forms['sign-up'].elements.password, t('account.weak_password')); return; }
    await api('/api/auth/sign-up', { method: 'POST', body: { email: v.email.trim(), password: v.password, news: v.news === 'on', turnstile, lang: data.lang } });
    forms['sign-up'].hidden = true;
    if (providers) providers.hidden = true;
    say(t('account.signup_sent'));
  });
}

if (forms.reset) {
  if (params.get('step') === 'new') { forms.reset.hidden = true; forms['new-password'].hidden = false; }
  submitter(forms.reset, async (v, turnstile) => {
    await api('/api/auth/reset', { method: 'POST', body: { email: v.email.trim(), turnstile, lang: data.lang } });
    say(t('account.sent'));
    forms.reset.reset();
  });
  submitter(forms['new-password'], async (v) => {
    if ((v.password || '').length < 10) { setFieldError(forms['new-password'].elements.password, t('account.weak_password')); return; }
    await api('/api/auth/password', { method: 'POST', body: { password: v.password, lang: data.lang } });
    forms['new-password'].hidden = true;
    say(t('account.password_saved'));
    setTimeout(() => { location.href = url('/account/'); }, 1500);
  });
}
