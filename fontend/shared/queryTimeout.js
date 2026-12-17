export function queryTimeout(path, timeoutMs, status) {
  const message = status ? '服务器查询超时' : `查询超过 ${timeoutMs / 1000} 秒`;
  const error = new Error(`${message}，未获取到本次结果。请缩小筛选范围或稍后重试。`);
  error.name = 'TimeoutError';
  if (status) error.status = status;
  if (/[?&](?:page|page_size|list_filters)=/.test(path)) {
    window.dispatchEvent(new CustomEvent('practical-list-timeout', { detail: { message: error.message, path: path.split('?')[0] } }));
  }
  return error;
}
