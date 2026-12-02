<template>
  <section class="support-panel export-task-panel">
    <div v-if="focused.id" class="support-toolbar list-toolbar target-toolbar">
      <el-button :icon="ArrowLeft" @click="showList">返回列表</el-button>
      <strong ref="targetHeading" tabindex="-1">任务 #{{ focused.id }}</strong>
      <el-button :icon="RefreshCw" :loading="focused.loading" @click="locateTask({ id: focused.id })">刷新</el-button>
      <p v-if="focused.reason" class="export-reason" role="status"><strong>失败原因</strong> {{ focused.reason }}</p>
    </div>
    <div v-show="!focused.id" class="support-toolbar list-toolbar">
      <FilterToolbar class="list-filter-controls" :values="filters">
        <el-select v-model="filters.status" placeholder="请选择任务状态" @change="loadTasks(1)">
          <el-option label="全部状态" value="all" />
          <el-option label="待处理" value="pending" />
          <el-option label="处理中" value="processing" />
          <el-option label="已完成" value="completed" />
          <el-option label="失败" value="failed" />
          <el-option label="超时" value="timeout" />
        </el-select>
        <el-input v-model="filters.keyword" clearable placeholder="搜索文件名、类型、创建人" @keyup.enter="loadTasks(1)" />
        <template #actions><el-button type="primary" :icon="Search" :loading="loading" @click="loadTasks(1)">查询</el-button>
        <el-button :icon="RefreshCw" :loading="loading" @click="loadTasks(pagination.page)">刷新</el-button>
      </template></FilterToolbar>
      <div v-if="canCreate" class="list-toolbar-actions">
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">创建任务</el-button>
      </div>
    </div>

    <section class="support-table">
      <el-table ref="taskTable" width-storage-key="export-task-center:tasks" :data="visibleTasks" delete-resource="export.task" @records-deleted="loadTasks(1)" :row-class-name="focused.id ? 'located-export' : ''" height="100%" stripe v-loading="focused.id ? focused.loading : loading">
        <el-table-column v-if="focused.id" prop="id" label="任务号" width="80" align="center" />
        <el-table-column v-else type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, pagination)" />
        <el-table-column prop="file_name" label="文件名" min-width="220">
          <template #default="{ row }">{{ exportTaskName(row) }}</template>
        </el-table-column>
        <el-table-column prop="type" label="类型" width="140" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)">{{ statusText(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="进度" width="160">
          <template #default="{ row }">
            <el-progress :percentage="Number(row.progress || 0)" :stroke-width="8" />
          </template>
        </el-table-column>
        <el-table-column prop="total_rows" label="记录数" width="90" />
        <el-table-column prop="user_name" label="创建人" width="120" />
        <el-table-column prop="created_at" label="创建时间" width="168" />
        <el-table-column prop="finished_at" label="完成时间" width="168" />
        <el-table-column label="失败原因" min-width="180">
          <template #default="{ row }">
            <span class="log-payload" :title="row.error_message || '-'">{{ row.error_message || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column row-actions label="操作">
          <template #default="{ row }">
            <el-button v-if="['failed', 'timeout'].includes(row.status)" link type="primary" @click="locateTask({ id: row.id, action: 'reason' })">查看原因</el-button>
            <el-button v-else link type="primary" :loading="downloading.has(row.id)" :disabled="row.status !== 'completed' || !(row.download_url || row.file_url)" @click="openFile(row)">{{ row.reminder_acknowledged_at ? '再次下载' : '下载' }}</el-button>
            <template v-if="canRetry">
              <small v-if="row.params?.demo_operator && ['failed', 'timeout'].includes(row.status)">请从业务页面重新导出</small>
              <el-button v-else link type="primary" :disabled="saving || !['failed', 'timeout'].includes(row.status)" @click="retryTask(row)">重试</el-button>
            </template>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="!focused.id" class="file-pagination">
        <span>共 {{ pagination.total }} 个任务</span>
        <ListPagination
          size="small"
          layout="prev, pager, next"
          :current-page="pagination.page"
          :page-size="pagination.page_size"
          :total="pagination.total"
          @current-change="loadTasks"
        />
      </div>
    </section>

    <small v-if="message" role="status">{{ message }}</small>

    <OperationDialog
      :visible="createDialog.visible"
      title="创建导出任务"
      dialog-class="export-create-dialog"
      :busy="saving"
      @close="createDialog.visible = false"
    >
        <div class="operation-form">
          <label>
            <span>导出类型</span>
            <input v-model="createDialog.form.type" placeholder="如 internship_journals">
          </label>
          <label>
            <span>文件名</span>
            <input v-model="createDialog.form.file_name" placeholder="不填则自动生成">
          </label>
          <label class="span-2">
            <span>参数 JSON</span>
            <textarea v-model="createDialog.paramsText" rows="7" placeholder='{"grade_id":1}' />
          </label>
        </div>
        <template #footer>
          <el-button @click="createDialog.visible = false">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="saving" @click="createTask">创建</el-button>
        </template>
    </OperationDialog>
  </section>
</template>

<script setup>
import FilterToolbar from './FilterToolbar.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ArrowLeft, Plus, RefreshCw, Save, Search } from '@lucide/vue';
import { createExportTask, fetchExportTask, fetchExportTasks, retryExportTask } from '../api/system';
import { request } from '../api/client';
import { acknowledgeExportTask, downloadExportTask, exportTaskName } from '../../../shared/exportDownload';
import { tableSequence } from '../utils/table';
import OperationDialog from './OperationDialog.vue';

const props = defineProps({ canCreate: Boolean, canRetry: Boolean, accountId: Number, target: Object });
const loading = ref(false);
const saving = ref(false);
const message = ref('');
const tasks = ref([]);
const taskTable = ref(null);
const targetHeading = ref(null);
const focused = reactive({ id: 0, task: null, reason: '', loading: false });
const visibleTasks = computed(() => focused.id ? (focused.task ? [focused.task] : []) : tasks.value);
const downloading = reactive(new Set());
const lifetime = new AbortController();
let detailRevision = 0;
let listRevision = 0;
let missingReminder = 0;
const filters = reactive({
  status: 'all',
  keyword: '',
});
const pagination = reactive({
  page: 1,
  page_size: 20,
  total: 0,
});
const createDialog = reactive({
  visible: false,
  paramsText: '{}',
  form: {
    type: 'common_export',
    file_name: '',
  },
});

watch(() => [props.target?.id, props.target?.action, props.target?.nonce], async ([id, action]) => {
  if (!id) return showList();
  locateTask({ id: Number(id), action });
  await nextTick();
  if (focused.id === Number(id)) {
    targetHeading.value?.focus({ preventScroll: true });
    taskTable.value?.setScrollLeft(0);
  }
}, { immediate: true });

onMounted(() => window.addEventListener('practical:export-reminders-refreshed', syncFocusedTask));
onBeforeUnmount(() => {
  window.removeEventListener('practical:export-reminders-refreshed', syncFocusedTask);
  detailRevision++;
  listRevision++;
  lifetime.abort();
});

function syncFocusedTask(event) {
  const task = focused.task;
  if (!task || focused.loading || Number(task.user_id) !== props.accountId || !['pending', 'processing'].includes(task.status)) return;
  const reminder = event.detail.find(item => Number(item.id) === task.id);
  if (reminder) {
    missingReminder = 0;
    if (['pending', 'processing'].includes(reminder.status)) {
      task.status = reminder.status;
      task.progress = reminder.progress;
      return;
    }
  } else {
    if (missingReminder === task.id) return;
    missingReminder = task.id;
  }
  locateTask({ id: task.id });
}

function showList() {
  detailRevision++;
  missingReminder = 0;
  Object.assign(focused, { id: 0, task: null, reason: '', loading: false });
  loadTasks(pagination.page);
}

async function locateTask({ id, action = 'locate' }) {
  const revision = ++detailRevision;
  if (focused.id !== id) missingReminder = 0;
  Object.assign(focused, { id, task: focused.id === id ? focused.task : null, reason: '', loading: true });
  message.value = '';
  try {
    const { task } = await fetchExportTask(id, { signal: lifetime.signal });
    if (revision !== detailRevision) return;
    focused.task = task;
    focused.loading = false;
    if (action === 'download') {
      if (task.status === 'completed') await openFile(focused.task);
      else message.value = '任务状态已更新，当前无法下载';
    } else if (action === 'reason' && ['failed', 'timeout'].includes(task.status)) {
      focused.reason = task.error_message || (task.status === 'timeout' ? '任务处理超时' : '任务生成失败，后台未提供详细原因');
      await nextTick();
      if (revision === detailRevision && Number(task.user_id) === props.accountId) {
        await acknowledgeExportTask(request, task, null, lifetime.signal);
      }
    }
  } catch (error) {
    if (revision === detailRevision) {
      if (focused.loading) focused.task = null;
      message.value = error.message;
    }
  } finally {
    if (revision === detailRevision) focused.loading = false;
  }
}

async function loadTasks(page = 1) {
  const revision = ++listRevision;
  loading.value = true;
  message.value = '';
  try {
    const data = await fetchExportTasks({
      page,
      page_size: pagination.page_size,
      status: filters.status,
      keyword: filters.keyword,
    }, { signal: lifetime.signal });
    if (revision !== listRevision) return;
    tasks.value = data.items || [];
    Object.assign(pagination, data.pagination || {});
  } catch (error) {
    if (revision === listRevision && !focused.id) message.value = error.message;
  } finally {
    if (revision === listRevision) loading.value = false;
  }
}

function openCreateDialog() {
  createDialog.form = {
    type: 'common_export',
    file_name: '',
  };
  createDialog.paramsText = '{}';
  createDialog.visible = true;
}

async function createTask() {
  saving.value = true;
  message.value = '';
  try {
    let params = {};
    if (createDialog.paramsText.trim()) {
      params = JSON.parse(createDialog.paramsText);
    }
    await createExportTask({
      ...createDialog.form,
      params,
    });
    createDialog.visible = false;
    await loadTasks(1);
    message.value = '导出任务已创建';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function retryTask(row) {
  if (saving.value) return;
  saving.value = true;
  message.value = '';
  try {
    await retryExportTask(row.id);
    if (focused.id === row.id) await locateTask({ id: row.id });
    else await loadTasks(pagination.page || 1);
    message.value = '已重新排队';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function openFile(row) {
  if (downloading.has(row.id)) return;
  downloading.add(row.id);
  message.value = '';
  try {
    const ownTask = Number(row.user_id) === props.accountId;
    const result = await downloadExportTask(request, row, lifetime.signal, ownTask);
    if (result?.reminder_acknowledged_at) {
      row.reminder_acknowledged_at = result.reminder_acknowledged_at;
      if (focused.task?.id === row.id) focused.task.reminder_acknowledged_at = result.reminder_acknowledged_at;
    }
  } catch (error) {
    if (!lifetime.signal.aborted && (!focused.id || focused.id === row.id)) message.value = error.message;
  } finally {
    downloading.delete(row.id);
  }
}

function statusText(status) {
  const names = {
    pending: '待处理',
    processing: '处理中',
    completed: '已完成',
    failed: '失败',
    timeout: '超时',
  };
  return names[status] || status || '-';
}

function statusTagType(status) {
  if (status === 'completed') {
    return 'success';
  }
  if (['failed', 'timeout'].includes(status)) {
    return 'danger';
  }
  if (status === 'processing') {
    return 'warning';
  }
  return 'info';
}
</script>

<style scoped>
.support-toolbar.list-toolbar,
.message-template-library-toolbar.list-toolbar {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.list-filter-controls {
  flex: 1 1 420px;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.list-filter-controls :deep(.shared-filter-fields > .el-select) { width: 150px; max-width: 100%; }
.list-filter-controls :deep(.shared-filter-fields > .el-input) { width: 250px; max-width: 100%; }

.list-toolbar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.list-toolbar :deep(.el-button) {
  height: var(--control-height);
  margin: 0;
}

.target-toolbar { align-items: center; }
.export-task-panel :deep(.located-export > td.el-table__cell) { background-color: var(--primary-soft); }
.export-reason { flex-basis: 100%; margin: 0; max-height: 8rem; overflow: auto; color: var(--el-color-danger); white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
