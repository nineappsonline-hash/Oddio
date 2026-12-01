import { t } from './i18n.mjs';
import { request } from './api.mjs';
import { registerPlugin } from '@capacitor/core';
const native = registerPlugin('OddioAudio');
const $ = id => document.getElementById(id);
export function initAccount(onChange) {
  let signup=false, busy=false, user=null;
  const form=$('account-form');
  function render() {
    $('account-button').textContent=user?.displayName || t('Account');
    $('account-form').hidden=!!user;
    $('account-mode').hidden=!!user;
    $('account-signout').hidden=!user;
    $('account-name').textContent=user ? user.displayName+' · @'+user.handle : '';
    $('signup-fields').hidden=!signup;
    for(const input of $('signup-fields').querySelectorAll('input')){input.disabled=!signup;input.required=signup;}
    form.elements.password.autocomplete=signup?'new-password':'current-password';
    form.elements.password.minLength=signup?8:1;
    $('account-submit').textContent=signup?t('Create account'):t('Sign in');
    $('account-mode').textContent=signup?t('Already have an account? Sign in'):t('New to Oddio? Create account');
  }
  async function refresh() {
    user=await request('/api/auth/session');
    render();
  }
  async function run(fn) {
    if(busy)return;
    busy=true;
    $('account-message').textContent='';
    try {await fn();}catch(e){$('account-message').textContent=e.message || 'Account request failed';}
    finally{busy=false;form.elements.password.value='';}
  }
  $('account-button').addEventListener('click',()=>{$('account-screen').hidden=false;void run(refresh);});
  $('account-close').addEventListener('click',()=>{if(!busy){form.reset();$('account-screen').hidden=true;}});
  $('account-mode').addEventListener('click',()=>{if(!busy){signup=!signup;form.reset();render();}});
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const fields=new FormData(form);
    const payload={email:String(fields.get('email')).trim(),password:String(fields.get('password'))};
    if(signup){payload.displayName=String(fields.get('displayName')).trim();payload.handle=String(fields.get('handle')).trim().toLowerCase();}
    void run(async()=>{
      await native.resetPlayback();
      const result=await request('/api/auth/'+(signup?'signup':'login'),'POST',payload);
      await refresh();
      if(user){form.reset();onChange();}
      else if(signup&&result?.emailed)$('account-message').textContent=t('Check your email to confirm your account, then sign in.');
      else $('account-message').textContent=t('Session could not be verified.');
    });
  });
  $('account-signout').addEventListener('click',()=>void run(async()=>{
    await native.resetPlayback();
    await request('/api/auth/logout','POST');
    await refresh();
    if(user)throw new Error('Sign out could not be verified.');
    onChange();
  }));
  render();
  return refresh().catch(()=>{});
}
