import { formatDateKey } from './date';

export function workflowNoticeId(item) {
  const id = Number(item?.metadata?.workflow_outbox_id);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

export async function openMessageNotice(request, current, openTarget) {
  const url = new URL(window.location.href);
  const id = Number(url.searchParams.get('message_notice'));
  url.searchParams.delete('message_notice');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  if (!Number.isSafeInteger(id) || id <= 0) return { error: '消息链接无效' };
  let item;
  try {
    ({ item } = await request('/message/detail?id=' + id));
    if (!current()) return null;
    const route = /^#(?:panel|module|tab)=([A-Za-z0-9_-]+)(?::([A-Za-z0-9_-]+))?$/.exec(item.link_url || '');
    if (!route) return item;
    const feedback = await openTarget({ module: route[1], panel: route[2] || '', item, current });
    return feedback ? { ...item, feedback } : null;
  } catch (error) {
    if (!current() || error.name === 'AbortError') return null;
    if (item) return { ...item, feedback: { message: '暂时无法打开关联页面，请稍后重试。' } };
    return { error: error.message || '暂时无法读取消息，请稍后重试。' };
  }
}

export function resolveMessageLink(value) {
  const link = String(value || '').trim();
  if (!link || /[\u0000-\u001f\u007f]/.test(link)) return null;
  try {
    const url = new URL(link, window.location.href);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export function groupMessagesByDay(items) {
  const groups = new Map();
  const date = new Date();
  const today = formatDateKey(date);
  date.setDate(date.getDate() - 1);
  const yesterday = formatDateKey(date);
  for (const item of items) {
    const text = String(item.date_key || item.created_at || '');
    const key = /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : today;
    if (!groups.has(key)) {
      const label = key === today ? '今天' : key === yesterday ? '昨天' : key;
      groups.set(key, { key, label, items: [] });
    }
    groups.get(key).items.push(item);
  }
  return Array.from(groups.values());
}

export function messageTimeText(value) {
  if (value && typeof value === 'object') {
    return value.time_label || messageTimeText(value.created_at);
  }
  const text = String(value || '');
  return /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(text) ? text.slice(11, 16) : (text || '-');
}
