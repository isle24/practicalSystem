const key = 'practical:wechat-h5-login';
const returnKey = key + ':return';

function h5ReturnUrl(path) {
  if (typeof path !== 'string' || !/^\/h5(?:\/index\.html|\/)?(?:[?#]|$)/.test(path) || path.length > 2000) return null;
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !['/h5', '/h5/', '/h5/index.html'].includes(url.pathname)) return null;
  for (const field of ['code', 'state', 'wechat_bind_ticket', 'wechat_bind_error', 'wechat_oauth', 'passkey', 'login_key', 'key', 'wechat_login_error']) {
    if (url.searchParams.has(field)) url.searchParams.delete(field);
  }
  return url;
}

export function readWechatH5Login() {
  try { return sessionStorage.getItem(key); } catch { return 'paused'; }
}

export function rememberWechatH5Login(value = 'paused', returnPath = null) {
  try {
    const url = h5ReturnUrl(returnPath);
    if (url) sessionStorage.setItem(returnKey, url.pathname + url.search + url.hash);
    else sessionStorage.removeItem(returnKey);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
    return true;
  } catch { return false; }
}

export function restoreWechatH5LoginReturn() {
  if (new URLSearchParams(window.location.search).get('wechat_login_error') !== '1') return;
  let target;
  try {
    if (/^[a-f0-9]{64}$/.test(readWechatH5Login() || '')) target = h5ReturnUrl(sessionStorage.getItem(returnKey));
  } catch {}
  rememberWechatH5Login();
  if (target) {
    target.searchParams.set('wechat_login_error', '1');
    history.replaceState(history.state, '', target.pathname + target.search + target.hash);
  }
}
