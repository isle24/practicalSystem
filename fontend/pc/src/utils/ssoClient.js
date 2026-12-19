import { request } from '../api/client';
import { ssoMutation as mutate } from '../../../shared/ssoClient';
export { validateLaunch } from '../../../shared/ssoClient';

export const ssoMutation = (path, payload) => mutate(request, path, payload);

export function ssoResume() {
  const value = new URLSearchParams(window.location.search).get('sso_resume') || '';
  return /^[A-Za-z0-9_-]{20,128}$/.test(value) ? value : '';
}

export function finishSsoResume() {
  const resume = ssoResume();
  if (resume) window.location.assign(`/api/oidc/resume?resume=${encodeURIComponent(resume)}`);
  return Boolean(resume);
}
