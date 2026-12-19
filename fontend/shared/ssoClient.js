import { restrictedHost } from './externalHost';

export async function ssoMutation(request, path, payload, signal) {
  const security = await request('/sso/security', { signal });
  if (!security?.csrf_token) throw new Error('授权操作校验不可用');
  return request(path, {
    method: 'POST', signal,
    headers: {
      'X-CSRF-Token': security.csrf_token,
      'X-Request-Token': crypto.randomUUID(),
    },
    body: JSON.stringify(payload),
  });
}

export function validateLaunch(data, favorite, issuer) {
  const target = new URL(data?.open_url || '');
  const registered = new URL(favorite?.url || '');
  if (target.protocol !== 'https:' || target.username || target.password || target.origin !== registered.origin
    || target.origin === issuer || restrictedHost(target.hostname)
    || data?.target_origin !== registered.origin || data?.issuer !== issuer
    || target.search || !/^claim_token=[A-Za-z0-9_-]{16,}$/.test(target.hash.slice(1))) {
    throw new Error('授权转接地址校验失败');
  }
  return target.href;
}
