((config, credentials) => {
  'use strict';
  const rule = config.rule;
  const trusted = () => window.top === window && location.protocol === 'https:' &&
    location.origin === config.origin && location.pathname === config.path;
  if (!trusted()) return 'stop';
  const visible = element => {
    if (!element || !element.isConnected || !element.getClientRects().length || element.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
    const style = getComputedStyle(element);
    return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0;
  };
  const controls = (key, root = document) => {
    if (!key || !/^[#.]?[A-Za-z0-9_][A-Za-z0-9_.:-]{0,79}$/.test(key)) return [];
    const nodes = key.startsWith('#') ? root.querySelectorAll('[id]') :
      key.startsWith('.') ? root.getElementsByClassName(key.slice(1)) : root.querySelectorAll('[name]');
    return Array.from(nodes).filter(node => (key.startsWith('#') ? node.id === key.slice(1) :
      key.startsWith('.') || node.getAttribute('name') === key) && visible(node));
  };
  const one = items => items.length === 1 ? items[0] : null;
  const editable = node => node && visible(node) && !node.disabled && !node.readOnly && !node.matches(':disabled');
  const challenge = /captcha|verify[_-]?(code|img)|verification|v[_-]?code|otp|one-time-code|2fa|sms[_-]?code|turnstile|geetest|滑块|验证码|动态码|短信校验|人机验证/i;
  const isChallenge = node => challenge.test(['name', 'id', 'class', 'autocomplete', 'placeholder', 'alt', 'title', 'src', 'aria-label']
    .map(key => node.getAttribute(key) || '').join(' '));
  const loggedIn = () => !!rule?.logged_in && controls(rule.logged_in).length > 0;
  if (loggedIn()) return 'stop';
  const passwords = Array.from(document.querySelectorAll('input[type="password"]')).filter(visible);
  if (passwords.length > 1) return 'stop';
  const password = rule ? one(controls(rule.password_field)) : one(passwords);
  if (!editable(password) || password !== passwords[0]) return 'wait';
  if (isChallenge(password) || password.autocomplete.includes('new-password')) return 'stop';
  const form = password.form;
  if (!form || !form.contains(password)) return 'stop';
  const configuredCaptcha = controls(rule?.captcha_field);
  const accountType = node => node instanceof HTMLInputElement && ['text', 'email', 'tel'].includes(node.type) &&
    !isChallenge(node) && !configuredCaptcha.includes(node);
  const username = rule ? one(controls(rule.user_field, form)) :
    one(Array.from(form.querySelectorAll('input')).filter(node => editable(node) && accountType(node)));
  if (!editable(username) || !accountType(username) || username.form !== form) return 'wait';
  const submit = rule ? one(controls(rule.submit_field, form)) :
    one(Array.from(form.querySelectorAll('button,input[type="submit"],input[type="button"]')).filter(node =>
      ['button', 'submit'].includes(node.type) && visible(node) &&
      /^(?:登\s*[录入]|sign\s*in|log\s*in)$/i.test((node.textContent || node.value || '').trim())));
  if (!(submit instanceof HTMLButtonElement || submit instanceof HTMLInputElement) ||
      !['submit', 'button'].includes(submit.type) || submit.form !== form) return 'wait';
  const safeForm = () => {
    if (!trusted() || !form.isConnected || !form.contains(submit) || username.form !== form ||
        password.form !== form || password.type !== 'password' || !accountType(username)) return false;
    const method = submit.hasAttribute('formmethod') ? submit.formMethod : form.method;
    const target = submit.hasAttribute('formtarget') ? submit.formTarget : form.target;
    if (method !== 'post' || (target && target !== '_self')) return false;
    const action = submit.hasAttribute('formaction') ? submit.formAction : form.action;
    try {
      const address = new URL(action, location.href);
      return address.origin === config.origin && address.protocol === 'https:' && !address.username && !address.password;
    } catch { return false; }
  };
  if (!safeForm() || password.value || configuredCaptcha.includes(password) || !form.contains(username)) return 'stop';
  const extras = [];
  for (const field of rule?.fields || []) {
    const node = one(controls(field.key, form));
    if (!editable(node) || node === username || node === password || node.form !== form || isChallenge(node) || configuredCaptcha.includes(node) ||
        !(node instanceof HTMLSelectElement || (node instanceof HTMLInputElement && node.type === 'text'))) return 'stop';
    if (node instanceof HTMLSelectElement && !Array.from(node.options).some(option => !option.disabled && option.value === field.value)) return 'stop';
    extras.push({ node, value: field.value });
  }
  if (!credentials) return 'ready';
  if (username.value && username.value !== credentials.username) return 'stop';
  const set = (node, value) => {
    const type = node instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  };
  for (const field of extras) set(field.node, field.value);
  if (loggedIn() || !safeForm() || !editable(username) || !editable(password)) return 'stop';
  set(username, credentials.username);
  if (loggedIn() || !safeForm() || !editable(password) || username.value !== credentials.username || password.value) return 'stop';
  set(password, credentials.password);
  const captcha = () => {
    const configured = controls(rule?.captcha_field);
    if (configured.length) return configured[0];
    return Array.from(document.querySelectorAll('input,img,iframe,canvas,[role="slider"],[data-sitekey],div[id],div[class]'))
      .find(node => (isChallenge(node) || node.hasAttribute('data-sitekey') || node.getAttribute('role') === 'slider') && visible(node));
  };
  const focus = node => {
    if (node instanceof HTMLInputElement && node !== username && node !== password) node.focus();
  };
  const pending = captcha();
  if (pending) { focus(pending); return 'captcha'; }
  if (rule?.auto_submit === false) return 'filled';
  let touched = false;
  const changed = event => { if (event.isTrusted) touched = true; };
  const events = ['input', 'keydown', 'pointerdown', 'submit'];
  events.forEach(type => document.addEventListener(type, changed, true));
  setTimeout(() => {
    events.forEach(type => document.removeEventListener(type, changed, true));
    if (touched || loggedIn() || !safeForm() || !editable(username) || !editable(password) || !editable(submit) ||
        username.value !== credentials.username || password.value !== credentials.password) return;
    const remaining = captcha();
    if (remaining) { focus(remaining); return; }
    if (Array.from(form.elements).some(element => element.willValidate && !element.validity.valid)) return;
    if (Array.from(form.querySelectorAll('input')).some(node =>
      editable(node) && !node.value && node !== username && node !== password && ['text', 'email', 'tel', 'number'].includes(node.type))) return;
    submit.click();
  }, 550);
  return 'filled';
})
