export const fonts = ['宋体', '仿宋', '黑体', '楷体', '微软雅黑', '华文中宋'];
export const sizes = [10.5, 12, 14, 15, 16, 18, 22];
export const sizeNames = ['五号', '小四', '四号', '小三', '三号', '小二', '二号'];

export function writeParagraphs(element, text, paragraphs) {
  element.replaceChildren();
  if (!paragraphs?.length && !text) return;
  let list;
  for (const p of paragraphs || text.split(/\r?\n/).map(line => ({ runs: [{ text: line }] }))) {
    const isList = ['ul','ol'].includes(p.style);
    if (!isList) list = null;
    else if (list?.localName !== p.style) {
      list = document.createElement(p.style);
      element.append(list);
    }
    const line = document.createElement(isList ? 'li' : p.style === 'h2' ? 'h2' : 'div');
    if (p.align && p.align !== 'both') line.style.textAlign = p.align;
    for (const run of p.runs) {
      let node = document.createTextNode(run.text);
      for (const type of ['b','i','u']) if (run[type]) {
        const tag = document.createElement(type);
        tag.append(node);
        node = tag;
      }
      if (run.font || run.size) {
        const font = document.createElement('font');
        if (run.font) font.face = run.font;
        if (run.size) font.size = String(sizes.indexOf(run.size) + 1);
        font.append(node);
        node = font;
      }
      line.append(node);
    }
    if (!line.textContent) line.append(document.createElement('br'));
    (list || element).append(line);
  }
}

export function readParagraphs(element) {
  const paragraphs = [];
  let line;
  function visit(node, marks, style, align) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.data) return;
      if (!line) paragraphs.push(line = { style, align, runs: [] });
      line.runs.push({ text: node.data.replace(/\u00a0/g, ' '), ...marks });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.localName;
    const block = ['div','p','li','h2'].includes(tag);
    if (block || tag === 'br') {
      style = tag === 'li' ? node.parentElement.localName : tag === 'h2' ? 'h2' : 'p';
      align = ['left','center','right'].includes(node.style.textAlign) ? node.style.textAlign : align;
      if (tag === 'br' && !node.nextSibling && line) return;
      if (tag !== 'br' || !line) paragraphs.push(line = { style, align, runs: [] });
      if (tag === 'br') { line = null; return; }
    }
    const next = { ...marks };
    if (tag === 'b' || tag === 'strong' || node.style.fontWeight === 'bold') next.b = true;
    if (tag === 'i' || tag === 'em' || node.style.fontStyle === 'italic') next.i = true;
    if (tag === 'u' || node.style.textDecoration.includes('underline')) next.u = true;
    if (fonts.includes(node.face)) next.font = node.face;
    if (tag === 'font' && sizes[node.size - 1]) next.size = sizes[node.size - 1];
    for (const child of node.childNodes) visit(child, next, style, align);
    if (block) line = null;
  }
  for (const node of element.childNodes) visit(node, {}, 'p', 'both');
  return { text: paragraphs.map(p => p.runs.map(run => run.text).join('')).join('\n'), paragraphs };
}
