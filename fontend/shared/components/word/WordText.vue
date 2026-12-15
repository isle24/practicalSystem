<template>
  <div ref="input" class="word-text" :class="{ 'word-blank': !value && editable }"
    :data-hint="hint" :aria-label="label" :aria-required="required || undefined"
    :role="editable ? 'textbox' : undefined" :contenteditable="editable ? 'true' : undefined"
    :aria-multiline="editable || undefined" @input="publish" @compositionend="publish"
    @paste.prevent="paste" @drop.prevent @focus="emit('focus', input)" />
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { readParagraphs, writeParagraphs } from './wordText';

const props = defineProps({ value: String, paragraphs: Array, label: String, hint: String, required: Boolean, editable: Boolean });
const emit = defineEmits(['change','focus']);
const input = ref(null);
let published;
function sync() {
  if (input.value && (props.value !== published || document.activeElement !== input.value)) {
    writeParagraphs(input.value, props.value || '', props.paragraphs);
  }
}
function publish(event) {
  if (event.isComposing) return;
  const value = readParagraphs(input.value);
  published = value.text;
  emit('change', value);
}
function paste(event) {
  document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
}
onMounted(sync);
watch(() => [props.value, props.paragraphs], sync);
</script>

<style scoped>
.word-text { position: relative; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; outline: none; text-align: justify; }
.word-text[contenteditable] { cursor: text; min-height: 1.55em; }
.word-text.word-blank::before { position: absolute; color: #7084a2; content: attr(data-hint); font: 14px/1.7 system-ui,sans-serif; pointer-events:none; text-indent: 0; }
.word-text :deep(div), .word-text :deep(p) { text-indent: var(--indent,0); margin: 0 0 var(--para-gap,4px); }
.word-text :deep([style*="center"]),.word-text :deep([style*="right"]) { text-indent: 0; }
.word-text :deep(h2) { color: inherit; font: inherit; font-weight: bold; margin: 0 0 var(--para-gap,4px); }
.word-text :deep(ul), .word-text :deep(ol) { margin: 0; padding: 0 0 0 2em; }
.word-text :deep(ol) { list-style: decimal; }
.word-text :deep(ul) { list-style: disc; }
.word-text :deep(font[size="1"]) { font-size:10.5pt; }
.word-text :deep(font[size="2"]) { font-size:12pt; }
.word-text :deep(font[size="3"]) { font-size:14pt; }
.word-text :deep(font[size="4"]) { font-size:15pt; }
.word-text :deep(font[size="5"]) { font-size:16pt; }
.word-text :deep(font[size="6"]) { font-size:18pt; }
.word-text :deep(font[size="7"]) { font-size:22pt; }
</style>
