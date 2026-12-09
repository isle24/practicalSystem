<template>
  <div class="rich-editor-anchor">
    <Teleport :to="dialog" :disabled="!expanded">
      <div class="rich-editor" :class="{ 'rich-editor-expandable': expandable }">
        <nav class="rich-toolbar" aria-label="排版">
          <button v-for="tool in tools" :key="tool.command" type="button" :title="tool.title" :aria-label="tool.title"
            @mousedown.prevent @click="format(tool)">
            <component :is="tool.icon" :size="17" />
          </button>
          <button v-if="expandable" ref="expandButton" type="button" class="rich-expand" :aria-pressed="expanded" @click="toggleExpanded">
            <Minimize2 v-if="expanded" :size="17" />
            <Maximize2 v-else :size="17" />
            {{ expanded ? '退出全屏' : '全屏编辑' }}
          </button>
        </nav>
        <div ref="surface" class="rich-surface" contenteditable="true" role="textbox" aria-multiline="true"
          :aria-label="label" :aria-required="required || undefined" :aria-describedby="describedBy"
          :data-placeholder="modelValue ? undefined : placeholder" @input="publish" @paste="paste" @drop.prevent />
      </div>
    </Teleport>
    <dialog v-if="expandable" ref="dialog" class="rich-fullscreen" :aria-label="label + '全屏编辑'" @close="restoreInline" @keydown.esc.stop />
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref, watch } from 'vue';
import { Bold, Italic, List, ListOrdered, Heading2, Undo2, Maximize2, Minimize2 } from '@lucide/vue';
import { sanitizeRichHtml } from '../richHtml';

const props = defineProps({
  modelValue: { type: String, default: '' },
  label: { type: String, default: '更新说明' },
  placeholder: String,
  describedBy: String,
  plainText: Boolean,
  expandable: Boolean,
  required: Boolean,
});
const emit = defineEmits(['update:modelValue']);
const surface = ref(null);
const dialog = ref(null);
const expandButton = ref(null);
const expanded = ref(false);
let published;
const tools = [
  { command: 'bold', title: '加粗', icon: Bold },
  { command: 'italic', title: '斜体', icon: Italic },
  { command: 'formatBlock', value: 'h2', title: '标题', icon: Heading2 },
  { command: 'insertUnorderedList', title: '项目列表', icon: List },
  { command: 'insertOrderedList', title: '编号列表', icon: ListOrdered },
  { command: 'undo', title: '撤销', icon: Undo2 },
];

function publish() {
  published = props.required && !surface.value.textContent.trim() ? '' : sanitizeRichHtml(surface.value.innerHTML);
  emit('update:modelValue', published);
}

function format(tool) {
  surface.value.focus();
  document.execCommand(tool.command, false, tool.value);
  publish();
}

function paste(event) {
  event.preventDefault();
  document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
}

function sync() {
  if (!surface.value || (!props.plainText && props.modelValue === published)) return;
  if (props.plainText) surface.value.textContent = props.modelValue;
  else {
    const html = sanitizeRichHtml(props.modelValue);
    if (surface.value.innerHTML !== html) surface.value.innerHTML = html;
  }
}

async function toggleExpanded() {
  if (expanded.value) {
    dialog.value.close();
    return;
  }
  expanded.value = true;
  await nextTick();
  dialog.value.showModal();
  surface.value.focus();
}

async function restoreInline() {
  expanded.value = false;
  await nextTick();
  expandButton.value?.focus();
}

watch(() => [props.modelValue, props.plainText], sync);
onMounted(sync);
</script>

<style scoped>
.rich-editor-anchor { flex-shrink: 0; min-width: 0; }
.rich-editor {
  display: flex; flex-direction: column; min-width: 0;
  border: 1px solid var(--line, var(--app-line)); border-radius: 6px; overflow: hidden;
  background: var(--surface, var(--app-surface)); color: var(--text, var(--app-text));
}
.rich-editor:focus-within { border-color: var(--primary, var(--app-primary)); }
.rich-toolbar {
  flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 6px 10px;
  border-bottom: 1px solid var(--line, var(--app-line)); background: var(--surface-2, var(--app-surface-muted));
}
.rich-toolbar button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-width: 34px; min-height: 34px; padding: 0 8px; border: 0; border-radius: 5px;
  font: inherit; background: transparent; color: inherit; cursor: pointer;
}
.rich-toolbar button:hover { background: var(--primary-soft, var(--app-primary-soft)); }
.rich-toolbar button:focus-visible { outline: 2px solid var(--primary, var(--app-primary)); outline-offset: -2px; }
.rich-toolbar .rich-expand { margin-inline-start: auto; color: var(--primary-ink, var(--app-primary)); }
.rich-surface {
  min-height: 230px; max-height: 400px; overflow: auto; overscroll-behavior: contain;
  padding: 14px 18px; outline: none; line-height: 1.75; overflow-wrap: anywhere;
}
.rich-editor-expandable .rich-surface { min-height: 280px; white-space: pre-wrap; }
.rich-surface[data-placeholder]:not(:focus)::before { content: attr(data-placeholder); color: var(--muted, var(--app-text-secondary)); }
.rich-surface :deep(pre) { white-space: pre-wrap; }
.rich-surface :deep(img) { max-width: 100%; }
.rich-fullscreen {
  position: fixed; inset: 0; margin: 0; width: 100%; height: 100%; max-width: none; max-height: none;
  padding: 0; border: 0; overflow: hidden; background: var(--surface, var(--app-surface)); color: var(--text, var(--app-text));
}
.rich-fullscreen[open] { display: flex; }
.rich-fullscreen .rich-editor { flex: 1; min-height: 0; border: 0; border-radius: 0; padding-block-end: env(safe-area-inset-bottom); }
.rich-fullscreen .rich-toolbar { padding-top: max(6px, env(safe-area-inset-top)); }
.rich-fullscreen .rich-surface {
  flex: 1; min-height: 0; max-height: none;
  padding-inline: max(18px, calc((100% - 900px) / 2));
}
@media (pointer: coarse) {
  .rich-toolbar button { min-width: 44px; min-height: 44px; }
  .rich-editor-expandable .rich-surface { font-size: 16px; }
}
</style>
