const size = value => Buffer.byteLength(JSON.stringify(value));
const marker = '\n[…已精简中间内容…]\n';

// 在请求副本中截取首尾，不改变本地消息或工具参数。
function excerpt(value, bytes) {
  if (Buffer.byteLength(value) <= bytes) return value;
  const data = Buffer.from(value);
  const head = Math.min(384, Math.floor(bytes / 4));
  let left = head, right = data.length - bytes + head + Buffer.byteLength(marker);
  while (left && (data[left] & 192) === 128) left--;
  while (right < data.length && (data[right] & 192) === 128) right++;
  return data.toString('utf8', 0, left) + marker + data.toString('utf8', right);
}

// 粗估只用于预留输入空间，统计始终采用模型返回的用量。
function estimate(value) {
  return Math.ceil(size(value) / 2);
}

export function schoolRequest(original, config, previous, reduced = false) {
  const { messages: [system, ...messages], ...options } = original;
  if (previous) {
    delete options.tools;
    delete options.tool_choice;
    if (config.qwen38) options.reasoning_effort = 'none';
  }
  const capacity = config.context_window || 32768;
  const reserve = Math.max(512, Math.ceil(capacity * 0.04));
  const limit = Math.min(options.max_tokens, Math.floor(capacity / 2));
  const normal = Math.min(capacity - limit - reserve, Math.floor(capacity * 0.75));
  const target = reduced ? Math.floor(normal * 0.55) : normal;
  const maxBytes = Math.min((config.computer ? 392 : 500) * 1024, target * 2);
  const lastUser = messages.findLastIndex(message => message.role === 'user');
  const required = size({ ...options, messages: [system, messages[lastUser]] });
  const allowance = Math.min(192 * 1024, Math.max(1024, Math.floor((maxBytes - required) * 0.75)));
  const tail = previous ? [
    { role: 'assistant', content: excerpt(previous, allowance),
      ...(config.reasoning_replay ? { reasoning_content: '' } : {}) },
    { role: 'user', content: '上条回复因长度限制中断。直接从末尾的下一个字符接着写，保持原来的语言、编号、段落、表格或代码格式。不要重复已有内容，不要重新开头或说明续写过程，不要调用工具。' },
  ] : [];
  const budget = maxBytes - size({ ...options, messages: [system, ...tail] });
  let bytes = messages.reduce((total, entry) => total + size(entry) + 1, 0);
  const over = () => bytes > budget || messages.length + 1 + tail.length > (config.computer ? 63 : 64);
  let compacted = false;
  function replace(index, message) {
    bytes += size(message) - size(messages[index]);
    messages[index] = message;
    compacted = true;
  }
  function remove(index, count) {
    for (const entry of messages.splice(index, count)) bytes -= size(entry) + 1;
    compacted = true;
  }
  for (let i = 0; i < lastUser && over(); i++) {
    const entry = messages[i];
    if (entry.role === 'user' && Array.isArray(entry.content)) {
      replace(i, { ...entry, content: entry.content.map(p => p.type === 'text' ? p.text : '[历史图片省略]').join('\n') });
    }
  }
  // 成组移除较早的工具往返，保留本轮最新的工具及其所有结果。
  for (let i = 0; i < messages.length && over();) {
    if (!messages[i].tool_calls) { i++; continue; }
    let end = i + 1;
    while (messages[end]?.role === 'tool') end++;
    if (end === messages.length) break;
    remove(i, end - i);
  }
  const current = messages.findLastIndex(message => message.role === 'user');
  for (let i = 0; i < current && over(); i++) {
    const entry = messages[i];
    if (typeof entry.content === 'string' && !entry.tool_calls && entry.role !== 'tool' && size(entry.content) > 768) {
      replace(i, { ...entry, content: excerpt(entry.content, 640) });
    }
  }
  while (over()) {
    const end = messages.findIndex((entry, i) => i > 0 && entry.role === 'user');
    if (end < 0) break;
    remove(0, end);
  }
  if (over()) {
    const results = messages.filter(m => m.role === 'tool');
    const allowance = Math.max(512, Math.floor((budget - bytes + results.reduce((n, m) => n + size(m.content), 0)) / Math.max(1, results.length)));
    for (const entry of results) {
      if (typeof entry.content === 'string' && Buffer.byteLength(entry.content) > allowance)
        replace(messages.indexOf(entry), { ...entry, content: excerpt(entry.content, allowance) });
    }
  }
  const body = { ...options, messages: [system, ...messages, ...tail] };
  const available = capacity - estimate(body) - reserve;
  body.max_tokens = Math.min(limit, Math.max(512, available), reduced ? Math.max(512, Math.min(4096, Math.floor(limit / 2))) : limit);
  return { body, compacted: compacted || reduced || Boolean(previous && tail[0].content !== previous) };
}
