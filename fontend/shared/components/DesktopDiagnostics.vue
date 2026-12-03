<template>
  <button ref="caption" type="button" class="diagnostics-caption" :disabled="disabled" :aria-expanded="visible"
    :title="activity.recording ? '打开正在记录的客户端诊断' : '连续点击五次打开客户端诊断'"
    @click="activate" @mousedown.stop @dblclick.stop>
    <slot />
    <span v-if="activity.recording && !disabled" class="diagnostics-indicator">记录中</span>
  </button>
  <Teleport to="body">
    <section v-if="visible" ref="panel" class="diagnostics-panel" role="dialog" aria-label="客户端诊断"
      tabindex="-1" @keydown.esc.stop.prevent="close()">
      <header>
        <h2>客户端诊断</h2>
        <button class="diagnostics-close" type="button" aria-label="关闭诊断面板" @click="close()"><X :size="17" /></button>
      </header>
      <p>点击开始记录后重现问题，结束记录后将日志包保存到本机。</p>
      <p role="status">{{ recordingStatus }}</p>
      <div class="diagnostics-actions">
        <button v-if="!activity.recording" type="button" :disabled="!!pending" @click="run('start')">开始记录</button>
        <button v-else type="button" :disabled="!!pending" @click="run('stop')">结束记录</button>
        <button type="button" :disabled="!!pending || !activity.can_export" @click="run('export')">保存日志包</button>
        <button type="button" :disabled="!!pending" @click="run('open_tools')">打开开发者工具</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="diagnostics-error" role="alert">{{ error }}</p>
    </section>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { X } from '@lucide/vue';

const props = defineProps({ request: { type: Function, required: true }, disabled: Boolean });
const visible = ref(false);
const caption = ref(null);
const panel = ref(null);
const activity = ref({ recording: false, can_export: false });
const pending = ref('');
const notice = ref('');
const error = ref('');
let clicks = 0;
let lastClick = 0;
let revision = 0;

const recordingStatus = computed(() => {
  if (activity.value.recording) return '正在记录';
  if (!activity.value.can_export) return '等待开始记录';
  const { events, dropped } = activity.value;
  return dropped ? `已结束，保留最近 ${events} 条事件` : `已结束，共 ${events} 条事件`;
});

function close(restoreFocus = true) {
  visible.value = false;
  if (restoreFocus) caption.value?.focus();
}

async function activate(event) {
  if (!event.isTrusted || props.disabled) return;
  if (activity.value.recording || visible.value) {
    visible.value = true;
    await nextTick();
    panel.value?.focus();
    return;
  }
  const now = performance.now();
  clicks = now - lastClick <= 700 ? clicks + 1 : 1;
  lastClick = now;
  if (clicks < 5) return;
  clicks = 0;
  visible.value = true;
  await nextTick();
  panel.value?.focus();
  await run('open_tools');
}

async function run(action) {
  if (pending.value || props.disabled) return;
  pending.value = action;
  error.value = '';
  notice.value = '';
  try {
    const response = await props.request({ action });
    activity.value = response;
    if (action === 'start') close();
    if (response.saved) notice.value = '日志包已保存。';
  } catch (reason) {
    error.value = reason?.message || String(reason || '客户端诊断操作失败');
  } finally {
    pending.value = '';
  }
}

function stateChanged(event) {
  revision++;
  activity.value = event.detail;
}

function refresh() {
  if (props.disabled) return;
  const current = revision;
  props.request({ action: 'status' }).then(value => {
    if (current === revision) activity.value = value;
  }).catch(() => {});
}

function record(event) {
  if (activity.value.recording && !props.disabled) {
    props.request({ action: 'event', event }).catch(() => {});
  }
}

const exceptions = new Set(['Error', 'TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'DOMException']);
function exceptionName(name) { return exceptions.has(name) ? name : 'Unknown'; }

function onError(event) {
  if (event instanceof ErrorEvent) {
    const origin = `${location.protocol}//${location.host}`;
    const path = event.filename?.startsWith(`${origin}/`) ? event.filename.slice(origin.length) : '';
    const source = /^\/(?:pc\/)?assets\/([0-9A-Za-z_-]+\.(?:js|mjs|css))$/.exec(path)?.[1];
    record({ kind: 'exception', name: exceptionName(event.error?.name), file: source, line: event.lineno, column: event.colno, unhandled_promise: false });
  } else if (event.target instanceof HTMLElement) {
    const resources = { SCRIPT: 'script', LINK: 'style', IMG: 'image', IFRAME: 'frame' };
    record({ kind: 'resource_error', resource: resources[event.target.tagName] ?? 'other' });
  }
}

function onRejection(event) {
  record({ kind: 'exception', name: exceptionName(event.reason?.name), unhandled_promise: true });
}

function pageEvent(event) { record(event.detail); }

watch(() => props.disabled, value => {
  if (value) close(false);
  else refresh();
});
onMounted(() => {
  window.addEventListener('practical-diagnostics-change', stateChanged);
  window.addEventListener('practical-diagnostics-event', pageEvent);
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection);
  refresh();
});
onBeforeUnmount(() => {
  window.removeEventListener('practical-diagnostics-change', stateChanged);
  window.removeEventListener('practical-diagnostics-event', pageEvent);
  window.removeEventListener('error', onError, true);
  window.removeEventListener('unhandledrejection', onRejection);
});
</script>

<style scoped>
.diagnostics-caption {
  display: inline-flex; align-items: center; gap: 8px; padding: 0;
  border: 0; background: transparent; color: inherit; font: inherit; text-align: inherit; cursor: default;
}
.diagnostics-caption:not(:disabled) { cursor: pointer; }
.diagnostics-indicator { font-size: 11px; font-weight: 500; white-space: nowrap; }
.diagnostics-indicator::before {
  content: ''; display: inline-block; width: 6px; height: 6px;
  margin-inline-end: 4px; border-radius: 50%; background: #c83245; vertical-align: 1px;
}
.diagnostics-panel {
  position: fixed; z-index: 23000; top: 48px; left: 12px; width: min(400px, calc(100vw - 24px));
  box-sizing: border-box; padding: 16px; border: 1px solid var(--line, #c6d0dd); border-radius: 12px;
  background: var(--surface, #f9fbfe); color: var(--text, #1c2838); box-shadow: 0 12px 36px #13243a33;
  font-size: 13px; line-height: 1.55;
}
.diagnostics-panel header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.diagnostics-panel h2 { margin: 0; font-size: 16px; }
.diagnostics-panel p { margin: 8px 0; }
.diagnostics-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.diagnostics-panel button {
  color: inherit; font: inherit; border: 1px solid var(--line, #c6d0dd);
  background: transparent; border-radius: 6px; padding: 4px 8px; cursor: pointer;
}
.diagnostics-panel button:hover:not(:disabled) { background: var(--surface-2, #eaf0f9); }
.diagnostics-panel button:disabled { opacity: .48; cursor: default; }
.diagnostics-panel .diagnostics-close { display: grid; place-items: center; padding: 4px; border-color: transparent; }
.diagnostics-panel .diagnostics-error { color: var(--danger, #b42336); }
</style>
