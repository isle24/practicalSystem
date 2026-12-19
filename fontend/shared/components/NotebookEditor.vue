<template>
  <div ref="host" class="memo-input" :class="{ 'is-source': source }" />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { GFM } from '@lezer/markdown';
import { noteDecorations, refreshNoteView } from '../noteDecorations';

const props = defineProps({ modelValue: String, files: Map, source: Boolean });
const emit = defineEmits(['update:modelValue']);
const host = ref();
let view;
let anchor;

function format(command) {
  if (!view) return;
  if (command === 'undo' || command === 'redo') {
    (command === 'undo' ? undo : redo)(view);
  } else {
    const { doc, selection } = view.state;
    const { from, to } = selection.main;
    if (command === 'bold') {
      const text = doc.sliceString(from, to);
      const wrapped = from >= 2 && doc.sliceString(from - 2, from) === '**' && doc.sliceString(to, to + 2) === '**';
      const offset = wrapped ? -2 : 2;
      view.dispatch({
        changes: wrapped ? { from: from - 2, to: to + 2, insert: text } : { from, to, insert: '**' + text + '**' },
        selection: { anchor: from + offset, head: to + offset }, scrollIntoView: true, userEvent: 'input',
      });
    } else {
      const prefix = { heading: '## ', list: '- ', task: '- [ ] ' }[command];
      const changes = [];
      const last = doc.lineAt(to > from ? to - 1 : to);
      for (let n = doc.lineAt(from).number; n <= last.number; n++) {
        const line = doc.line(n);
        const previous = /^(?:#{1,6} |[-*+] (?:\[[ xX]\] )?)/.exec(line.text)?.[0] || '';
        const remove = command === 'task' ? previous.includes('[') : previous === prefix;
        changes.push({ from: line.from, to: line.from + previous.length, insert: remove ? '' : prefix });
      }
      const set = view.state.changes(changes);
      view.dispatch({ changes: set, selection: { anchor: set.mapPos(from, 1), head: set.mapPos(to, 1) }, scrollIntoView: true, userEvent: 'input' });
    }
  }
  view.focus();
}

function markInsertion(point) {
  const position = point && view.posAtCoords(point);
  const { from, to } = view.state.selection.main;
  anchor = position == null ? { from, to } : { from: position, to: position };
}
function insertFiles(markup) {
  const { doc } = view.state;
  const { from, to } = anchor || view.state.selection.main;
  anchor = null;
  if (!markup.length) return;
  const insert = (doc.lineAt(from).from < from ? '\n' : '') + markup.join('\n') + '\n';
  view.dispatch({
    changes: { from, to, insert }, selection: { anchor: from + insert.length }, scrollIntoView: true, userEvent: 'input.paste',
  });
  view.focus();
}

onMounted(() => {
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: props.modelValue || '',
      extensions: [
        history(), EditorView.lineWrapping, placeholder('开始记录…'),
        markdown({ extensions: [GFM], completeHTMLTags: false, pasteURLAsLink: false }),
        keymap.of([{ key: 'Mod-b', run: () => { format('bold'); return true; } }, ...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': '笔记正文', 'aria-multiline': 'true', spellcheck: 'false' }),
        noteDecorations(props),
        EditorView.updateListener.of(update => {
          if (!update.docChanged) return;
          if (anchor) anchor = { from: update.changes.mapPos(anchor.from, 1), to: update.changes.mapPos(anchor.to, 1) };
          emit('update:modelValue', update.state.doc.toString());
        }),
      ],
    }),
  });
});
watch(() => [props.files, props.source], () => view?.dispatch({ effects: refreshNoteView.of(null) }), { flush: 'post' });
onBeforeUnmount(() => { view?.destroy(); view = null; });
defineExpose({ format, focus: () => view?.focus(), markInsertion, insertFiles });
</script>

<style scoped>
.memo-input { min-width: 0; min-height: 0; height: 100%; }
.memo-input :deep(.cm-editor) { height: 100%; outline: none; color: var(--note-text); font-size: 16px; }
.memo-input :deep(.cm-scroller) { overflow: auto; overscroll-behavior: contain; font-family: inherit; line-height: 1.8; }
.memo-input :deep(.cm-content) { padding: 4px 0 40px; caret-color: var(--note-accent); }
.memo-input :deep(.cm-line) { padding: 0 var(--note-inset); }
.memo-input :deep(.cm-placeholder) { color: var(--note-muted); }
.memo-input.is-source :deep(.cm-content) { font: 14px/1.8 ui-monospace, "SFMono-Regular", Consolas, monospace; }
.memo-input :deep(.memo-heading) { padding-top: .55em; font-weight: 650; font-size: 1.1em; line-height: 1.55; }
.memo-input :deep(.memo-h1) { font-size: 1.45em; }
.memo-input :deep(.memo-h2) { font-size: 1.26em; }
.memo-input :deep(.memo-bold) { font-weight: 700; }
.memo-input :deep(.memo-italic) { font-style: italic; }
.memo-input :deep(.memo-complete), .memo-input :deep(.memo-strike) { color: var(--note-muted); text-decoration: line-through; }
.memo-input :deep(.memo-link) { color: var(--note-accent); }
.memo-input :deep(.memo-code) { padding: 2px 4px; font: .95em ui-monospace, monospace; background: var(--note-soft); border-radius: 5px; }
.memo-input :deep(.memo-check) { appearance: none; display: inline-block; vertical-align: -.22em; width: 19px; height: 19px; border-radius: 50%; border: 1.6px solid var(--note-muted); background: transparent; margin: 0 3px 0 0; cursor: pointer; }
.memo-input :deep(.memo-check:checked) { background: var(--note-accent); border-color: var(--note-accent); }
.memo-input :deep(.memo-check:checked::before) { content: ""; display: block; width: 8px; height: 4px; border: solid var(--note-paper); border-width: 0 0 2px 2px; transform: translate(4px, 4.5px) rotate(-45deg); }
.memo-input :deep(.memo-file) { position: relative; display: inline-flex; vertical-align: middle; align-items: center; max-width: 100%; margin: 6px 0; border: 1px solid var(--note-line); border-radius: 12px; background: var(--note-soft); }
.memo-input :deep(.memo-file button) { display: inline-flex; align-items: center; gap: 10px; min-width: 0; background: none; color: inherit; border: 0; padding: 9px 10px; font: inherit; font-size: 14px; line-height: 1.45; cursor: pointer; text-align: left; border-radius: 10px; }
.memo-input :deep(.memo-file button:hover) { color: var(--note-accent); }
.memo-input :deep(.memo-file b) { background: var(--note-tint); padding: 10px 5px; border-radius: 7px; min-width: 38px; font-size: 11px; text-align: center; color: var(--note-accent); }
.memo-input :deep(.memo-file button span) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 320px; }
.memo-input :deep(.memo-file small) { display: block; color: var(--note-muted); }
.memo-input :deep(.memo-file .memo-remove) { flex: none; justify-content: center; width: 32px; height: 32px; margin-right: 4px; padding: 0; color: var(--note-muted); font-size: 20px; }
.memo-input :deep(.memo-picture button:first-child) { padding: 0; overflow: hidden; }
.memo-input :deep(.memo-picture img) { max-width: 100%; max-height: 320px; object-fit: contain; }
.memo-input :deep(.memo-picture .memo-remove) { position: absolute; top: 6px; right: 2px; color: #fff; background: #13202db3; border-radius: 50%; }
</style>
