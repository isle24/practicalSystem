<template>
  <DesktopTaskStrip v-if="visibleItems.length" ref="strip" :items="visibleItems" :suspended="blocked"
    label="下载任务" entry-label="下载中心" dismiss-label="隐藏下载提醒" @dismiss="hideReminders"
    @locate="item => emit('open-center', { id: item.key, action: 'locate' })"
    @preview="item => previewExportTask(item.task)" @action="handleAction"
    @open-entry="emit('open-center', {})" />
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Download } from '@lucide/vue';
import { canPreviewExportTask, downloadExportTask, exportTaskName, previewExportTask } from '../../../shared/exportDownload';
import { request } from '../api/client';
import DesktopTaskStrip from './DesktopTaskStrip.vue';

const props = defineProps({
  scopeKey: { type: String, required: true },
  suspended: Boolean,
});
const emit = defineEmits(['open-center']);
const strip = ref(null);
const items = shallowRef([]);
const hiddenIds = shallowRef(new Set());
const hiddenStorageKey = computed(() => `practical:pc:hidden-download-reminders:${props.scopeKey}`);
const downloading = reactive(new Set());
let transfers = new AbortController();
const visibleItems = computed(() => items.value.filter(item => !hiddenIds.value.has(item.key))
  .map(item => downloading.has(item.key) ? { ...item, busy: true } : item));
const visible = ref(false);
const focused = ref(false);
const modalOpen = ref(false);
const blocked = computed(() => props.suspended || modalOpen.value);
const active = computed(() => Boolean(props.scopeKey) && !blocked.value && visible.value && focused.value);
const actions = {
  pending: { key: 'locate', label: '查看任务' },
  processing: { key: 'locate', label: '查看进度' },
  completed: { key: 'download', label: '下载文件', icon: Download },
};
const labels = { pending: '等待处理', processing: '正在生成', completed: '可下载' };
let timer;
let pendingRequest;
let priorityId = 0;
let modalObserver;

function itemFor(id, row) {
  const title = exportTaskName(row);
  return {
    source: 'export', key: id, title, task: row, previewable: canPreviewExportTask(row),
    displayTitle: title.replace(/_\d{8}_\d{6}(?=\.[^./\s]+$)/, ''),
    time: row.created_at?.slice(11, 16), status: row.status,
    statusLabel: labels[row.status],
    expiresAt: row.reminder_seconds_left == null ? Infinity : Date.now() + row.reminder_seconds_left * 1000,
    progress: row.status === 'processing' ? row.progress : null,
    action: actions[row.status],
  };
}

async function handleAction(item) {
  if (item.action.key !== 'download') return emit('open-center', { id: item.key, action: item.action.key });
  if (downloading.has(item.key)) return;
  const { signal } = transfers;
  downloading.add(item.key);
  try {
    const result = await downloadExportTask(request, item.task, signal);
    if (!signal.aborted && result?.delivery) ElMessage.success(result.delivery);
  } catch (failure) {
    if (!signal.aborted) { ElMessage.error(failure.message); refresh(); }
  } finally {
    if (!signal.aborted) downloading.delete(item.key);
  }
}

function restoreHidden(event) {
  if (event?.key != null && event.key !== hiddenStorageKey.value) return;
  try { hiddenIds.value = new Set(JSON.parse(localStorage.getItem(hiddenStorageKey.value) || '[]')); }
  catch { hiddenIds.value = new Set(); }
}

function hideReminders() {
  const ids = items.value.map(item => item.key);
  hiddenIds.value = new Set(ids);
  try { localStorage.setItem(hiddenStorageKey.value, JSON.stringify(ids)); }
  catch { /* 本页仍保留隐藏状态。 */ }
}

function cancelRefresh() {
  window.clearTimeout(timer);
  pendingRequest?.abort();
  pendingRequest = undefined;
}

async function refresh() {
  cancelRefresh();
  if (!active.value) return;
  const controller = new AbortController();
  pendingRequest = controller;
  try {
    const received = new Map();
    let beforeId;
    do {
      const query = new URLSearchParams({ page_size: '100' });
      if (beforeId) query.set('before_id', beforeId);
      const page = await request('/export/reminders?' + query, { signal: controller.signal });
      for (const row of page.items) received.set(Number(row.id), row);
      beforeId = page.next_before_id;
    } while (beforeId);
    if (controller.signal.aborted) return;
    const previousFirst = items.value[0]?.key;
    const next = Array.from(received, ([id, row]) => itemFor(id, row));
    const newest = next[0]?.key;
    const preferred = received.has(priorityId) ? priorityId : (previousFirst && newest > previousFirst ? newest : 0);
    items.value = next;
    priorityId = 0;
    if (preferred) nextTick(() => strip.value?.reveal({ source: 'export', key: preferred }));
    window.dispatchEvent(new CustomEvent('practical:export-reminders-refreshed', {
      detail: Array.from(received, ([id, row]) => ({ id, status: row.status, progress: row.progress })),
    }));
  } catch {
    // 网络错误保留上一次完整的本人任务列表。
  } finally {
    if (pendingRequest === controller) {
      pendingRequest = undefined;
      const processing = items.value.some(item => ['pending', 'processing'].includes(item.status));
      timer = window.setTimeout(refresh, priorityId || processing ? 5000 : 30000);
    }
  }
}

function created(event) {
  if (!props.scopeKey || !event.detail?.id) return;
  priorityId = Number(event.detail.id);
  refresh();
}
function visibilityChanged() {
  visible.value = !document.hidden;
  focused.value = document.hasFocus();
}
function focusChanged(event) { focused.value = event.type === 'focus'; }
function readModal() {
  modalOpen.value = document.body.classList.contains('el-popup-parent--hidden')
    || Boolean(document.body.querySelector(':scope > .operation-mask'));
}

watch(items, (rows, _, onCleanup) => {
  const firstExpiry = rows.reduce((first, row) => Math.min(first, row.expiresAt), Infinity);
  if (!Number.isFinite(firstExpiry)) return;
  const expiryTimer = window.setTimeout(() => {
    const now = Date.now();
    items.value = rows.filter(row => row.expiresAt > now);
  }, Math.max(0, firstExpiry - Date.now()));
  onCleanup(() => window.clearTimeout(expiryTimer));
});

watch([() => props.scopeKey, active], ([scope, enabled], [previousScope]) => {
  if (scope !== previousScope) {
    transfers.abort();
    transfers = new AbortController();
    downloading.clear();
    items.value = [];
    priorityId = 0;
    restoreHidden();
  }
  if (enabled) refresh();
  else cancelRefresh();
}, { immediate: true, flush: 'sync' });
onMounted(() => {
  window.addEventListener('storage', restoreHidden);
  window.addEventListener('practical:export-task-created', created);
  window.addEventListener('practical:export-task-changed', refresh);
  window.addEventListener('focus', focusChanged);
  window.addEventListener('blur', focusChanged);
  document.addEventListener('visibilitychange', visibilityChanged);
  modalObserver = new MutationObserver(readModal);
  modalObserver.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
  readModal();
  visibilityChanged();
});
onBeforeUnmount(() => {
  transfers.abort();
  window.removeEventListener('storage', restoreHidden);
  window.removeEventListener('practical:export-task-created', created);
  window.removeEventListener('practical:export-task-changed', refresh);
  window.removeEventListener('focus', focusChanged);
  window.removeEventListener('blur', focusChanged);
  document.removeEventListener('visibilitychange', visibilityChanged);
  modalObserver.disconnect();
  cancelRefresh();
});
</script>
