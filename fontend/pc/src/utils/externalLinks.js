import { reactive } from 'vue';
import { ElMessage } from 'element-plus';
import { request } from '../api/client';
import { ssoMutation, validateLaunch } from './ssoClient';
import { restrictedHost } from '../../../shared/externalHost';
export { restrictedHost };

const openingLinks = reactive(new Set());
const linkKey = item => String(item?.favoriteId || item?.id || item?.url || '');
export const isExternalLinkOpening = item => openingLinks.has(linkKey(item));

/** 收藏、桌面与菜单共用的外链入口。 */
export async function openExternalLink(item, mode, onCurrent = null) {
  const key = linkKey(item);
  if (openingLinks.has(key)) return;
  const desktop = window.__PRACTICAL_DESKTOP__;
  const placeholder = item?.auth_mode === 'oidc' && !desktop
    ? window.open('', '_blank') : null;
  if (placeholder) {
    placeholder.opener = null;
    placeholder.document.title = '正在打开授权应用';
    placeholder.document.body.textContent = '正在申请授权，请稍候…';
  }
  openingLinks.add(key);
  try {
    return await openResolvedExternalLink(item, mode, onCurrent, placeholder);
  } catch (error) {
    placeholder?.close();
    throw error;
  } finally {
    openingLinks.delete(key);
  }
}

async function openResolvedExternalLink(item, mode, onCurrent, placeholder) {
  const id = Number(item?.favoriteId || item?.id) || 0;
  if (id) item = await request(`/favorite/detail?id=${id}`);
  mode ||= item?.open_mode || 'client';
  if (item?.auth_mode === 'oidc') {
    if (!id || item.sso_available === false) throw new Error(item.sso_unavailable_reason || '授权应用不可用');
    if (mode === 'current') {
      ElMessage.info('授权应用将在专用窗口中打开');
      mode = 'client';
      if (placeholder) placeholder.document.body.textContent = '授权应用将在专用窗口中打开…';
    }
    if (window.__PRACTICAL_DESKTOP__?.openSso) {
      return window.__PRACTICAL_DESKTOP__.openSso(id, mode);
    }
    if (!placeholder) throw new Error('浏览器阻止了授权窗口，请允许弹出窗口后重试');
    const data = await ssoMutation('/sso/launch', { favorite_id: id, open_mode: mode === 'browser' ? 'browser' : 'client' });
    const url = validateLaunch(data, item, window.location.origin);
    placeholder.location.replace(url);
    return;
  }
  placeholder?.close();
  const url = new URL(String(item?.url || ''));
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('链接地址无效');
  if (restrictedHost(url.hostname)) throw new Error('链接地址不允许访问本机或内部网络');
  if (mode === 'current') {
    const school = window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin;
    let schoolOrigin;
    try { schoolOrigin = new URL(school).origin; } catch { schoolOrigin = window.location.origin; }
    if (url.origin === schoolOrigin || url.origin === window.location.origin) throw new Error('当前页只允许外部网页，不能打开学校或本机内部地址');
    if (item.request_config?.method === 'POST' || (item.request_config?.form || []).length) throw new Error('此链接需要认证交换，请使用客户端窗口打开');
    const current = { ...item, url: url.href };
    if (onCurrent) onCurrent(current);
    else window.dispatchEvent(new CustomEvent('practical-open-current-link', { detail: current }));
    return;
  }
  if (window.__PRACTICAL_DESKTOP__?.openExternal) {
    await window.__PRACTICAL_DESKTOP__.openExternal(url.href, mode, id);
  } else {
    for (const { key, value } of item.request_config?.query || []) url.searchParams.set(key, value);
    if (item.request_config?.method === 'POST') {
      const form = document.createElement('form');
      form.method = 'POST'; form.action = url.href; form.target = '_blank'; form.rel = 'noopener noreferrer';
      for (const { key, value } of item.request_config.form || []) { const input = document.createElement('input'); input.type = 'hidden'; input.name = key; input.value = value; form.appendChild(input); }
      document.body.appendChild(form); HTMLFormElement.prototype.submit.call(form); form.remove();
    } else window.open(url.href, '_blank', 'noopener,noreferrer');
  }
}
