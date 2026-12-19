import { syntaxTree } from '@codemirror/language';
import { StateEffect } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { imageSource, openNoteAttachment } from './noteContent';

export const refreshNoteView = StateEffect.define();

class TaskBox extends WidgetType {
  constructor(at, checked) {
    super();
    this.at = at;
    this.checked = checked;
  }
  eq(other) { return this.at === other.at && this.checked === other.checked; }
  toDOM(view) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'memo-check';
    box.checked = this.checked;
    box.setAttribute('aria-label', this.checked ? '标为待办' : '标为完成');
    box.onchange = () => {
      view.dispatch({ changes: { from: this.at, to: this.at + 1, insert: box.checked ? 'x' : ' ' }, userEvent: 'input' });
    };
    return box;
  }
}

class FileChip extends WidgetType {
  constructor(file, from, to) {
    super();
    this.file = file;
    this.from = from;
    this.to = to;
  }
  eq(other) { return this.file === other.file && this.from === other.from && this.to === other.to; }
  toDOM(view) {
    const file = this.file;
    const root = document.createElement('span');
    root.className = 'memo-file';
    const open = document.createElement('button');
    open.type = 'button';
    open.title = '预览 ' + file.name;
    open.setAttribute('aria-label', open.title);
    open.onclick = () => openNoteAttachment(Number(file.id));
    const source = imageSource(file);
    if (source) {
      const img = document.createElement('img');
      img.alt = file.name;
      img.src = source;
      img.onload = () => view.requestMeasure();
      img.onerror = () => { img.replaceWith(document.createTextNode(file.name)); view.requestMeasure(); };
      open.append(img);
      root.classList.add('memo-picture');
    } else {
      const extension = document.createElement('b');
      extension.textContent = file.name.split('.').pop().slice(0, 5).toUpperCase();
      const name = document.createElement('span');
      name.textContent = file.name;
      const size = document.createElement('small');
      size.textContent = file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + ' MB' : Math.ceil(file.size / 1024) + ' KB';
      name.append(size);
      open.append(extension, name);
    }
    const remove = document.createElement('button');
    remove.className = 'memo-remove';
    remove.type = 'button';
    remove.title = '移除附件 ' + file.name;
    remove.setAttribute('aria-label', remove.title);
    remove.textContent = '×';
    remove.onclick = () => {
      view.dispatch({ changes: { from: this.from, to: this.to }, selection: { anchor: this.from }, userEvent: 'delete' });
      view.focus();
    };
    root.append(open, remove);
    return root;
  }
}

const styles = {
  StrongEmphasis: 'memo-bold', Emphasis: 'memo-italic', Strikethrough: 'memo-strike',
  InlineCode: 'memo-code', Link: 'memo-link',
};

function decorate(view, props) {
  if (props.source) return { decorations: Decoration.none, atomic: Decoration.none };
  const { doc, selection } = view.state;
  const tree = syntaxTree(view.state);
  const spans = [], atomic = [];
  const lineStyle = (at, name) => spans.push(Decoration.line({ class: name }).range(doc.lineAt(at).from));
  const replace = (from, to, widget) => atomic.push(Decoration.replace({ widget }).range(from, to));
  const cursorIn = (from, to) => view.hasFocus && selection.main.from < to && selection.main.to > from;
  for (const range of view.visibleRanges) {
    tree.iterate({
      from: range.from, to: range.to,
      enter(node) {
        const { name, from, to } = node;
        if (name === 'Link' || name === 'Image') {
          const id = /\]\(note-file:([1-9]\d{0,15})\)$/.exec(doc.sliceString(from, to))?.[1];
          const file = id && props.files.get(Number(id));
          if (file && doc.lineAt(from).to >= to) {
            replace(from, to, new FileChip(file, from, to));
            return false;
          }
        }
        if (name === 'TaskMarker') {
          const start = node.node.parent.parent.from;
          const checked = doc.sliceString(from + 1, from + 2) !== ' ';
          replace(start, to, new TaskBox(from + 1, checked));
          if (checked) lineStyle(from, 'memo-complete');
        } else if (name.startsWith('ATXHeading')) {
          lineStyle(from, 'memo-heading memo-h' + name.slice(-1));
        } else if (name === 'HeaderMark') {
          if (!cursorIn(from, to)) replace(from, to + (doc.sliceString(to, to + 1) === ' ' ? 1 : 0));
        } else if (styles[name]) {
          spans.push(Decoration.mark({ class: styles[name] }).range(from, to));
        } else if (['EmphasisMark', 'StrikethroughMark', 'CodeMark'].includes(name)) {
          const parent = node.node.parent;
          if (styles[parent.name] && !cursorIn(parent.from, parent.to)) replace(from, to);
        }
      },
    });
  }
  return { decorations: Decoration.set([...spans, ...atomic], true), atomic: Decoration.set(atomic, true) };
}

export function noteDecorations(props) {
  return ViewPlugin.fromClass(class {
    constructor(view) { Object.assign(this, decorate(view, props)); }
    update(update) {
      if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged
        || syntaxTree(update.startState) !== syntaxTree(update.state)
        || update.transactions.some(t => t.effects.some(e => e.is(refreshNoteView)))) {
        Object.assign(this, decorate(update.view, props));
      }
    }
  }, {
    decorations: plugin => plugin.decorations,
    provide: plugin => EditorView.atomicRanges.of(view => view.plugin(plugin)?.atomic || Decoration.none),
  });
}
