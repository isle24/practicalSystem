const tag = '<tool_call>';

// Markdown 代码是展示内容，不能作为调用执行。
export function toolOffset(text, streaming = false) {
  const tail = text.lastIndexOf('<');
  if (tail >= 0 && text.length - tail < tag.length && (streaming || text.startsWith('<tool_', tail))
    && tag.startsWith(text.slice(tail))) text = text.slice(0, tail) + tag;
  const first = text.indexOf(tag);
  if (first < 0 || (!text.includes('`') && !text.includes('~~~'))) return first;
  let fence = '', offset = 0;
  for (const line of text.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = '';
    } else if (!fence && line.includes(tag)) {
      let inline = '';
      for (const { 0: token, index } of line.matchAll(/`+|<tool_call>/g)) {
        if (token === tag) {
          if (!inline) return offset + index;
        } else if (!inline) inline = token;
        else if (token === inline) inline = '';
      }
    }
    offset += line.length + 1;
  }
  return -1;
}

export function visibleReply(text, streaming = false) {
  const index = toolOffset(text, streaming);
  return index < 0 ? text : text.slice(0, index);
}

// 旧会话可能保留了模板输出的思考结束标记和未执行的工具文本。
export function storedReply(value, model) {
  const qwen = /(?:^|\/)qwen3[.-]8(?:[._:/-]|$)/i.test(model || '');
  let text = value;
  let thought = '';
  const end = text.indexOf('</think>');
  const open = text.trimStart().startsWith('<think>');
  if (end >= 0 && (open || (qwen && /^\s*(?:\r?\n|$)/.test(text.slice(end + 8)) && !text.slice(0, end).includes('```')))) {
    thought = text.slice(0, end).replace(/^\s*<think>/, '').trim();
    text = text.slice(end + 8).replace(/^[\r\n]+/, '');
  }
  const clean = visibleReply(text);
  if (clean !== text) text = [clean.trimEnd(), '旧回复中包含未识别的工具请求，请核对回执后继续。'].filter(Boolean).join('\n\n');
  return { text, thought: visibleReply(thought) };
}
