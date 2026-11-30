<template>
  <DesktopTaskStrip v-if="scopeKey" ref="strip" :items="items" :suspended="blocked"
    label="下载任务" entry-label="下载中心"
    @locate="item => openCenter(item, 'locate')" @action="item => openCenter(item, item.action.key)"
    @open-entry="emit('open-center', {})" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { Download } from '@lucide/vue';
import { exportTaskName } from '../../../shared/exportDownload';
import { request } from '../api/client';
import DesktopTaskStrip from './DesktopTaskStrip.vue';

const props = defineProps({
  scopeKey: { type: String, required: true },
  suspended: Boolean,
});
const emit = defineEmits(['open-center']);
const strip = ref(null);
const items = shallowRef([]);
const visible = ref(false);
const focused = ref(false);
const modalOpen = ref(false);
const blocked = computed(() => props.suspended || modalOpen.value);
const active = computed(() => Boolean(props.scopeKey) && !blocked.value && visible.value && focused.value);
const actions = {
  pending: { key: 'locate', label: '查看任务' },
  processing: { key: 'locate', label: '查看进度' },
  completed: { key: 'download', label: '下载文件', icon: Download },
  failed: { key: 'reason', label: '查看原因' },
  timeout: { key: 'reason', label: '查看原因' },
};
const labels = { pending: '等待处理', processing: '正在生成', completed: '可下载', failed: '生成失败', timeout: '已超时' };
let timer;
let pendingRequest;
let priorityId = 0;
let modalObserver;

function itemFor(id, row) {
  const title = exportTaskName(row);
  const available = row.status !== 'completed' || Boolean(row.download_url);
  return {
    source: 'export', key: id, title,
    displayTitle: title.replace(/_\d{8}_\d{6}(?=\.[^./\s]+$)/, ''),
    time: row.created_at?.slice(11, 16), status: row.status,
    statusLabel: available ? labels[row.status] : '已完成',
    progress: row.status === 'processing' ? row.progress : null,
    action: available ? actions[row.status] : actions.pending,
  };
}

function openCenter(item, action) {
  emit('open-center', { id: item.key, action });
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
    if (preferred) strip.value?.reveal({ source: 'export', key: preferred });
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

watch([() => props.scopeKey, active], ([scope, enabled], [previousScope]) => {
  if (scope !== previousScope) {
    items.value = [];
    priorityId = 0;
  }
  if (enabled) refresh();
  else cancelRefresh();
}, { flush: 'sync' });
onMounted(() => {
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
  window.removeEventListener('practical:export-task-created', created);
  window.removeEventListener('practical:export-task-changed', refresh);
  window.removeEventListener('focus', focusChanged);
  window.removeEventListener('blur', focusChanged);
  document.removeEventListener('visibilitychange', visibilityChanged);
  modalObserver.disconnect();
  cancelRefresh();
});
</script>
