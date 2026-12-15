<template>
  <div class="wp-tools" aria-label="图文排版" @mousedown="remember">
    <select aria-label="段落" @change="pick($event, 'formatBlock')"><option value="">段落</option><option value="div">正文</option><option value="h2">小标题</option></select>
    <select aria-label="字体" @change="pick($event, 'fontName')"><option value="">字体</option><option v-for="name in fonts" :key="name">{{ name }}</option></select>
    <select aria-label="字号" @change="pick($event, 'fontSize')"><option value="">字号</option><option v-for="(name,i) in sizeNames" :key="name" :value="i+1">{{ name }}</option></select>
    <button v-for="[command,label,icon] in commands" :key="command" type="button" :title="label" :aria-label="label"
      @mousedown.prevent @click="format(command)"><component :is="icon" :size="16" /></button>
  </div>
</template>

<script setup>
import { Bold, Italic, Underline, List, ListOrdered, Undo2, Redo2, AlignLeft, AlignCenter, AlignRight, AlignJustify } from '@lucide/vue';
import { fonts, sizeNames } from './wordText';

const props = defineProps({ input: Object });
const commands = [
  ['bold','加粗',Bold], ['italic','斜体',Italic], ['underline','下划线',Underline],
  ['justifyLeft','左对齐',AlignLeft], ['justifyCenter','居中',AlignCenter], ['justifyRight','右对齐',AlignRight], ['justifyFull','两端对齐',AlignJustify],
  ['insertUnorderedList','项目符号',List], ['insertOrderedList','编号',List], ['undo','撤销',Undo2], ['redo','重做',Redo2],
];
let selection;
function remember() {
  const s = window.getSelection();
  selection = s.rangeCount && props.input?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
}
function pick(event, command) {
  format(command, event.target.value);
  event.target.value = '';
}
function format(command, value) {
  const input = props.input;
  if (!input?.isConnected || !input.isContentEditable) return;
  input.focus({ preventScroll: true });
  if (selection && input.contains(selection.startContainer)) {
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(selection);
  }
  selection = null;
  document.execCommand(command, false, value);
}
</script>

<style scoped>
.wp-tools { display: flex; align-items: center; gap: 2px; overflow-x: auto; min-width: 0; scrollbar-width: thin; }
.wp-tools select { padding: 3px; color: #415570; background: white; border: 0; font: inherit; width: 59px; }
.wp-tools button { border: 0; padding: 6px; background: transparent; color: #415570; display: flex; cursor: pointer; }
.wp-tools button:hover { background: #e5efff; }
</style>
