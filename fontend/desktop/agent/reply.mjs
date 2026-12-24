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
  if (qwen && text.trimStart().startsWith('<tool_call>')) {
    text = '旧回复中包含未识别的工具请求，请核对回执后继续。';
  }
  return { text, thought };
}
