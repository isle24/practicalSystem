import MarkdownIt from 'markdown-it';
import DOMPurify from 'dompurify';
import { attachmentImageUrl, previewFile } from './filePreview';

const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true });
const escape = markdown.utils.escapeHtml;
const attachmentId = url => Number(/^note-file:([1-9]\d{0,15})$/.exec(url)?.[1]);
export const noteFileTypes = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip';

export function attachmentMarkdown(file) {
  const name = file.name.replace(/[\\\[\]\r\n]/g, '_');
  return (imageSource(file) ? '!' : '') + '[' + name + '](note-file:' + file.id + ')';
}
export function imageSource(file) {
  return /^\/files\/[\w-]+\/[\w.-]+\/note_attachment\/\d+\/[\w-]+\.(?:png|jpe?g|gif|webp)$/i.test(file?.url)
    ? attachmentImageUrl(file) : '';
}
export function openNoteAttachment(id) {
  if (Number.isSafeInteger(id) && id > 0) return previewFile({ id });
}
export function noteSummary(row) {
  const lines = (row.preview || '').replace(/!?\[([^\]\n]*)\]\(note-file:\d+\)/g, '$1')
    .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s*)?|>\s*)/gm, '')
    .replace(/[*_~`]/g, '').split('\n').map(line => line.trim()).filter(Boolean);
  const title = row.title && row.title !== '未命名笔记' ? row.title : lines.shift() || '未命名笔记';
  return { title, text: lines.join('  ') };
}

markdown.core.ruler.after('inline', 'memo_tasks', ({ tokens, Token }) => {
  for (let i = 2; i < tokens.length; i++) {
    if (tokens[i - 2].type !== 'list_item_open' || tokens[i].type !== 'inline') continue;
    const first = tokens[i].children[0];
    const marker = first?.type === 'text' && /^\[([ xX])\]\s+/.exec(first.content);
    if (!marker) continue;
    const checked = marker[1] !== ' ';
    tokens[i - 2].attrSet('class', checked ? 'memo-task done' : 'memo-task');
    first.content = first.content.slice(marker[0].length);
    const box = new Token('task_box', 'input', 0);
    box.attrs = [['type', 'checkbox'], ['disabled', ''], ['aria-label', checked ? '已完成' : '待办']];
    if (checked) box.attrSet('checked', '');
    tokens[i].children.unshift(box);
  }
});

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const id = attachmentId(token.attrGet('href'));
  if (id) {
    token.attrSet('href', '#');
    token.attrSet('data-note-file', String(id));
  } else {
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener noreferrer');
  }
  return self.renderToken(tokens, index, options);
};
markdown.renderer.rules.image = (tokens, index, options, env) => {
  const token = tokens[index];
  const id = attachmentId(token.attrGet('src'));
  const file = env.files.get(id);
  const url = imageSource(file);
  if (!url) return escape(token.content || '图片');
  return `<a href="#" data-note-file="${id}"><img loading="lazy" src="${escape(url)}" alt="${escape(file.name)}"></a>`;
};
export function renderNote(text, files) {
  return DOMPurify.sanitize(markdown.render(text, { files }), {
    FORBID_TAGS: ['iframe', 'form'], ADD_ATTR: ['target'],
  });
}
