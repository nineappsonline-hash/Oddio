import { t } from './i18n.mjs';
import { request } from './api.mjs';
import { registerPlugin } from '@capacitor/core';
const native = registerPlugin('OddioAudio');
const $ = (id) => document.getElementById(id);
export function initAccount(onChange) {
  let signup = false,
    busy = false,
    user = null;
  let deletionAvailable = false;
  let deletionStatus = null;
  const deletionStatusMessage = {
    pending: 'Deletion pending',
    processing: 'Deletion processing',
    failed: 'Deletion requires support',
    completed: 'Deletion completed',
  };
  const form = $('account-form');
  function render() {
    $('account-button').textContent = user?.displayName || t('Account');
    $('account-form').hidden = !!user;
    $('account-mode').hidden = !!user;
    $('account-signout').hidden = !user;
    $('account-delete').hidden = !user || !deletionAvailable || !!deletionStatus;
    $('account-deletion-status').textContent =
      user && deletionStatus ? t(deletionStatusMessage[deletionStatus] || '') : '';
    $('account-name').textContent = user ? user.displayName + ' · @' + user.handle : '';
    $('signup-fields').hidden = !signup;
    for (const input of $('signup-fields').querySelectorAll('input')) {
      input.disabled = !signup;
      input.required = signup;
    }
    form.elements.password.autocomplete = signup ? 'new-password' : 'current-password';
    form.elements.password.minLength = signup ? 8 : 1;
    $('account-submit').textContent = signup ? t('Create account') : t('Sign in');
    $('account-mode').textContent = signup
      ? t('Already have an account? Sign in')
      : t('New to Oddio? Create account');
  }
  async function refresh() {
    user = await request('/api/auth/session');
    deletionAvailable = false;
    deletionStatus = null;
    if (user) {
      try {
        const result = await request('/api/auth/delete-account');
        deletionAvailable = result?.enabled === true;
        deletionStatus = ['pending', 'processing', 'failed', 'completed'].includes(
          result?.status,
        )
          ? result.status
          : null;
      } catch {}
    }
    render();
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    $('account-message').textContent = '';
    try {
      await fn();
    } catch (e) {
      $('account-message').textContent = e.message || 'Account request failed';
    } finally {
      busy = false;
      form.elements.password.value = '';
    }
  }
  $('account-button').addEventListener('click', () => {
    $('account-screen').hidden = false;
    void run(refresh);
  });
  $('account-close').addEventListener('click', () => {
    if (!busy) {
      form.reset();
      $('account-screen').hidden = true;
    }
  });
  $('account-mode').addEventListener('click', () => {
    if (!busy) {
      signup = !signup;
      form.reset();
      render();
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fields = new FormData(form);
    const payload = {
      email: String(fields.get('email')).trim(),
      password: String(fields.get('password')),
    };
    if (signup) {
      payload.displayName = String(fields.get('displayName')).trim();
      payload.handle = String(fields.get('handle')).trim().toLowerCase();
    }
    void run(async () => {
      await native.resetPlayback();
      const result = await request(
        '/api/auth/' + (signup ? 'signup' : 'login'),
        'POST',
        payload,
      );
      await refresh();
      if (user) {
        form.reset();
        onChange();
      } else if (signup && result?.emailed)
        $('account-message').textContent = t(
          'Check your email to confirm your account, then sign in.',
        );
      else $('account-message').textContent = t('Session could not be verified.');
    });
  });
  $('account-signout').addEventListener(
    'click',
    () =>
      void run(async () => {
        await native.resetPlayback();
        await request('/api/auth/logout', 'POST');
        await refresh();
        if (user) throw new Error('Sign out could not be verified.');
        onChange();
      }),
  );
  const deletion = $('delete-account-dialog'),
    deletionForm = $('delete-account-form');
  $('account-delete').addEventListener('click', () => {
    if (busy || !user || !deletionAvailable) return;
    deletionForm.reset();
    $('delete-account-status').textContent = '';
    deletion.showModal();
  });
  $('delete-account-cancel').addEventListener('click', () => {
    if (!busy) deletion.close();
  });
  deletion.addEventListener('close', () => deletionForm.reset());
  deletion.addEventListener('cancel', (e) => {
    if (busy) e.preventDefault();
  });
  deletionForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !user || !deletionAvailable || !deletionForm.elements.confirm.checked)
      return;
    busy = true;
    const submit = deletionForm.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      const result = await request('/api/auth/delete-account', 'POST', {
        password: deletionForm.elements.password.value,
        confirm: true,
      });
      if (result?.requested !== true) throw Error(t('Deletion request failed'));
      deletion.close();
      $('account-message').textContent = t('Deletion requested');
    } catch (e) {
      $('delete-account-status').textContent = e.message || t('Deletion request failed');
    } finally {
      busy = false;
      submit.disabled = false;
      deletionForm.elements.password.value = '';
    }
  });
  render();
  return refresh().catch(() => {});
}
