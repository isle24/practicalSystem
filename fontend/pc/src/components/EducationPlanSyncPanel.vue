<template>
  <section class="education-sync-panel" :class="{ 'is-embedded': embedded }">
    <EducationSyncToolbar
      v-if="!embedded"
      title="教务计划同步"
      :view-key="state.tab"
      :hint="tabHints[state.tab]"
      :gateway="canConfigure || canOpenEducationSync ? gatewayHost : ''"
      :gateway-label="canOpenEducationSync ? '网关' : '旧接口网关'"
      :synced-at="lastSyncTime"
      :status="state.gatewayJob?.status"
      :status-label="lastSyncStatus"
    >
      <el-button v-if="canConfigure" :icon="Settings" :loading="state.configLoading" @click="openConfig">同步配置</el-button>
      <el-button :icon="RefreshCw" :loading="state.loading" @click="refreshPanel">刷新</el-button>
      <el-button v-if="canOpenEducationSync" type="primary" :icon="Download" title="打开教务同步，选择执行计划课程" @click="emit('open-education-sync')">主动同步</el-button>
      <el-button v-else-if="canConfigure" type="primary" :icon="Download" :disabled="!state.config.configured" :loading="state.pulling" @click="pullPlans">主动同步</el-button>
    </EducationSyncToolbar>

    <section class="education-sync-inbox" aria-label="计划接收箱">
      <div class="education-sync-inbox-toolbar">
        <h3 v-if="!embedded">计划接收箱</h3>
        <el-tabs v-model="state.tab" class="education-sync-tabs" @tab-change="loadInbox()">
          <el-tab-pane label="待接收" name="pending" />
          <el-tab-pane label="已生成" name="generated" />
          <el-tab-pane label="已提交审核" name="submitted" />
          <el-tab-pane label="已忽略" name="ignored" />
        </el-tabs>
        <FilterToolbar class="education-sync-filter" :values="{ keyword: state.keyword }">
          <input v-model.trim="state.keyword" aria-label="搜索课程、学院、专业" placeholder="搜索课程、学院、专业" @keyup.enter="loadInbox()">
          <template #actions><el-button :icon="Search" :loading="state.loading" @click="loadInbox()">查询</el-button></template>
        </FilterToolbar>
      </div>

      <div class="education-sync-results">
        <el-table collapsible-filters v-bind="inboxOrder"
          ref="inboxTable"
          width-storage-key="education-plan-sync-panel:state-items"
          :data="state.items"
          delete-resource="educationPlan.inbox"
          row-key="id"
          height="100%"
          size="small"
          empty-text="当前筛选条件下暂无计划"
          class="education-sync-table"
          v-loading="state.loading"
          @records-deleted="loadInbox()"
        >
          <el-table-column type="index" :index="index => (state.pagination.page - 1) * state.pagination.page_size + index + 1" label="序号" width="52" align="center" class-name="education-sync-mono" />
          <el-table-column prop="course_name" label="课程名称" min-width="158" class-name="education-sync-course" show-overflow-tooltip />
          <el-table-column prop="course_code" label="课程代码" min-width="104" class-name="education-sync-mono" show-overflow-tooltip />
          <el-table-column prop="grade_name" label="年级" width="66" class-name="education-sync-mono" show-overflow-tooltip />
          <el-table-column prop="dep_name" label="学院" min-width="128" show-overflow-tooltip />
          <el-table-column prop="profession_name" label="专业" min-width="128" show-overflow-tooltip />
          <el-table-column prop="credit" label="学分" width="56" align="right" class-name="education-sync-mono" />
          <el-table-column label="组织映射" width="80" align="center">
            <template #default="{ row }">
              <span class="education-sync-mapping" :data-matched="row.mapping_status === 'matched'">
                {{ row.mapping_status === 'matched' ? '已匹配' : '需处理' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="来源更新时间" width="156" class-name="education-sync-mono">
            <template #default="{ row }">{{ row.source_updated_at || row.received_at || '—' }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="98" align="center">
            <template #default="{ row }">
              <span class="education-sync-status" :data-status="row.status">{{ statusLabel(row.status) }}</span>
            </template>
          </el-table-column>
          <el-table-column row-actions fixed="right" label="操作">
            <template #default="{ row }">
              <el-button link type="primary" @click="openDetail(row)">查看差异</el-button>
              <template v-if="isPending(row)">
                <el-button link type="success" :disabled="Boolean(confirmBlocked(row))" @click="confirmRow(row)">{{ row.status === 'change_pending' ? '提交变更' : '确认生成' }}</el-button>
                <small v-if="confirmBlocked(row)">{{ confirmBlocked(row) }}</small>
              </template>
              <el-button v-if="isPending(row)" link type="warning" @click="openIgnore(row)">忽略</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <footer class="education-sync-footer" role="status">
        <span v-if="state.loading">正在读取计划…</span>
        <ListPagination size="small" :disabled="state.loading" layout="total, prev, pager, next" :current-page="state.pagination.page"
          v-model:page-size="state.pagination.page_size" :total="state.pagination.total" @current-change="loadInbox" />
        <span v-if="state.message" class="education-sync-message">{{ state.message }}</span>
      </footer>
    </section>

    <OperationDialog
      v-if="canConfigure"
      :visible="state.configVisible"
      title="同步配置"
      dialog-class="education-plan-config-dialog"
      :busy="state.configLoading"
      :resizable="false"
      :maximizable="false"
      @close="closeConfig"
    >
      <div class="education-sync-config-body">
        <p>这里维护旧计划接口。执行计划课程使用学校网关。</p>
        <el-button v-if="canOpenEducationSync" link type="primary" @click="closeConfig(); emit('open-education-sync')">打开教务同步</el-button>
        <div class="education-sync-form">
          <label>
            <FormFieldLabel :required="false" help="拉取旧接口时必填，填写 HTTPS 地址。">教务计划接口地址</FormFieldLabel>
            <input v-model.trim="state.configDraft.pull_url" class="education-sync-mono" maxlength="500" placeholder="https://example.edu/open-api" autocomplete="off">
          </label>
          <label>
            <FormFieldLabel :required="false" help="拉取旧接口时必填。">应用编号</FormFieldLabel>
            <input v-model.trim="state.configDraft.pull_app_id" class="education-sync-mono" maxlength="120" placeholder="请输入应用编号" autocomplete="off">
          </label>
          <label>
            <FormFieldLabel :required="false" :help="state.config.secret_configured ? '留空保留已保存的密钥。' : '首次拉取旧接口前须配置。'">应用密钥</FormFieldLabel>
            <input v-model="state.configDraft.pull_app_secret" type="password" maxlength="255" placeholder="请输入应用密钥" autocomplete="new-password">
          </label>
        </div>
        <el-alert v-if="state.configError" type="error" :closable="false" :title="state.configError" />
      </div>
      <template #footer>
        <el-button v-if="canOpenEducationSync && state.config.configured" class="education-sync-legacy" :disabled="state.configLoading" :loading="state.pulling" title="使用已保存的旧接口配置" @click="closeConfig(); pullPlans()">拉取旧接口</el-button>
        <el-button :disabled="state.configLoading" @click="closeConfig">取消</el-button>
        <el-button type="primary" :icon="Save" :loading="state.configLoading" @click="saveConfig">保存配置</el-button>
      </template>
    </OperationDialog>

    <OperationDialog
      :visible="state.detailVisible"
      title="教学计划差异"
      dialog-class="education-sync-detail-dialog"
      :busy="state.detailLoading"
      @close="state.detailVisible = false"
    >
      <el-skeleton v-if="state.detailLoading" :rows="8" animated />
      <template v-else>
        <div class="education-sync-detail-head">
          <strong>{{ state.detail.item?.course_name || '-' }}</strong>
          <span>{{ state.detail.item?.raw_payload?.jxzxjhkcxx_id || state.detail.item?.source_plan_id || '—' }}</span>
          <span v-if="state.detail.item?.source_period">来源建议学期 {{ state.detail.item.source_period }}</span>
        </div>
        <el-alert
          v-if="state.detail.item?.mapping_status !== 'matched'"
          type="error"
          :closable="false"
          title="基础档案映射失败，修正年级、学院或专业后重新同步"
        />
        <el-alert v-else-if="state.detail.item?.status === 'pending'" type="info" :closable="false"
          title="确认后生成计划草稿。请在实习计划补齐类别、届次或年级后提交审核。" />
        <div v-else-if="state.detail.local_plan" class="education-sync-detail-head">
          <span v-if="state.detail.item?.status === 'change_pending'">{{ confirmBlocked({ ...state.detail.item, local_plan_status: state.detail.local_plan.status }) || '核对差异后提交变更审核，保留本地计划的学期及届次。' }}</span>
          <span v-if="state.detail.item?.review_snapshot?.before">原版本 {{ state.detail.item.review_snapshot.before.source_version || '—' }} · 原学院 {{ state.detail.item.review_snapshot.before.dep_id || '—' }}</span>
          <span v-if="state.detail.item?.review_snapshot?.workflow_instance_id">审批实例 {{ state.detail.item.review_snapshot.workflow_instance_id }}</span>
          <span v-else-if="state.detail.item?.review_snapshot?.plan_recording_id">提交记录 {{ state.detail.item.review_snapshot.plan_recording_id }}</span>
          <el-link type="primary" href="#panel=internship:plans" @click="state.detailVisible = false">实习计划表</el-link>
        </div>
        <el-table local-pagination width-storage-key="education-plan-sync-panel:state-detail-diff" :data="state.detail.diff || []" size="small" stripe>
          <el-table-column prop="label" label="字段" width="130" />
          <el-table-column prop="source" label="教务系统" min-width="220" show-overflow-tooltip />
          <el-table-column prop="local" label="本地数据" min-width="220" show-overflow-tooltip />
        </el-table>
        <section class="education-sync-raw-preview">
          <span>来源信息</span>
          <pre>{{ rawPreview }}</pre>
        </section>
      </template>
    </OperationDialog>

    <OperationDialog
      :visible="state.ignoreVisible"
      title="忽略教学计划"
      dialog-class="education-sync-ignore-dialog"
      :busy="state.ignoreLoading"
      @close="state.ignoreVisible = false"
    >
      <label class="education-sync-ignore-field">
        <span>忽略原因</span>
        <textarea v-model.trim="state.ignoreReason" rows="5" maxlength="500" placeholder="请填写忽略原因" />
        <small>{{ state.ignoreReason.length }} / 500</small>
      </label>
      <template #footer>
        <el-button @click="state.ignoreVisible = false">取消</el-button>
        <el-button type="warning" :loading="state.ignoreLoading" @click="ignoreRow">确认忽略</el-button>
      </template>
    </OperationDialog>
  </section>
</template>

<script setup>
import { useListOrder } from '../utils/tableOrder';
import FilterToolbar from './FilterToolbar.vue';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { ElLink, ElMessageBox, ElSkeleton, ElTabPane, ElTabs } from 'element-plus';
import { Download, RefreshCw, Save, Search, Settings } from '@lucide/vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import EducationSyncToolbar from './EducationSyncToolbar.vue';
import OperationDialog from './OperationDialog.vue';
import { request } from '../api/client';
import {
  confirmEducationPlanSync,
  fetchEducationPlanSyncConfig,
  fetchEducationPlanSyncDetail,
  fetchEducationPlanSyncInbox,
  ignoreEducationPlanSync,
  pullEducationPlans,
  saveEducationPlanSyncConfig,
} from '../api/system';

const props = defineProps({
  canConfigure: {
    type: Boolean,
    default: false,
  },
  canOpenEducationSync: { type: Boolean, default: false },
  embedded: Boolean,
});
const emit = defineEmits(['open-education-sync']);
const inboxTable = ref(null);
let inboxRequest;

const inboxOrder = useListOrder(page => loadInbox(page));
const state = reactive({
  tab: 'pending',
  keyword: '',
  items: [],
  pagination: { page: 1, page_size: 100, total: 0 },
  loading: false,
  pulling: false,
  configLoading: false,
  message: '',
  config: { pull_url: '', pull_app_id: '', pull_app_secret: '', last_synced_at: '' },
  configVisible: false,
  configDraft: {},
  configError: '',
  gatewayUrl: null,
  gatewayJob: null,
  gatewayFailed: false,
  detailVisible: false,
  detailLoading: false,
  detail: { item: null, diff: [] },
  ignoreVisible: false,
  ignoreLoading: false,
  ignoreReason: '',
  ignoreRowId: 0,
});

const tabHints = {
  pending: '在待接收记录中查看差异，核对组织映射后生成草稿或提交来源变更。',
  generated: '通过“查看差异”核对已生成草稿与教务来源，到实习计划补齐后提交审核。',
  submitted: '通过“查看差异”核对本次来源变更，到实习计划查看审核进度。',
  ignored: '通过“查看差异”核对已忽略课程的来源字段与本地信息。',
};
const gatewayHost = computed(() => {
  const url = props.canOpenEducationSync ? state.gatewayUrl : state.config.pull_url;
  if (state.gatewayFailed) return '读取失败';
  if (url === null) return '读取中';
  if (!url) return '未配置';
  try { return new URL(url).host; }
  catch { return '地址无效'; }
});
const lastSyncTime = computed(() => {
  if (!props.canOpenEducationSync) return state.config.last_synced_at;
  const job = state.gatewayJob;
  return job?.finished_at || job?.started_at || job?.created_at;
});
const lastSyncStatus = computed(() => {
  if (!props.canOpenEducationSync) return lastSyncTime.value ? '完成' : '尚未同步';
  if (state.gatewayFailed) return '读取失败';
  if (state.gatewayUrl === null) return '读取中';
  return {
    queued: '等待执行', fetching: '拉取中', applying: '写入中', retry_wait: '等待重试',
    completed: '完成', completed_with_errors: '部分失败', failed: '失败', cancelled: '已取消',
  }[state.gatewayJob?.status] || '尚未同步';
});
const rawPreview = computed(() => JSON.stringify(state.detail.item?.raw_payload || {}, null, 2));

function statusLabel(status) {
  return {
    pending: '待接收',
    change_pending: '待确认变更',
    mapping_failed: '映射失败',
    generated: '已生成',
    submitted: '已提交审核',
    ignored: '已忽略',
    superseded: '已被新版本替换',
  }[status] || status || '-';
}

function isPending(row) {
  return ['pending', 'change_pending', 'mapping_failed'].includes(row?.status);
}

function confirmBlocked(row) {
  if (row.mapping_status !== 'matched') return '请修正基础档案后重新同步';
  if (row.status !== 'change_pending') return '';
  if (row.local_plan_status === 'wait') return '请在实习计划处理当前审核';
  if (row.local_plan_status === 'accept') return '请在实习计划执行通过后修改';
  if (!['draft', 'modify'].includes(row.local_plan_status)) return '请核对原计划状态';
  return '';
}

async function loadConfig() {
  if (state.configLoading) return false;
  state.configLoading = true;
  try {
    const data = await fetchEducationPlanSyncConfig();
    Object.assign(state.config, data || {});
    return true;
  } catch (error) {
    state.message = error.message;
    return false;
  } finally {
    state.configLoading = false;
  }
}

async function loadGatewayStatus() {
  try {
    const [settings, jobs] = await Promise.all([
      request('/education-sync/settings'),
      request('/education-sync/jobs?resource=execution_plan_course&page=1&page_size=10'),
    ]);
    state.gatewayUrl = settings.base_url;
    state.gatewayJob = jobs.items?.[0] || null;
    state.gatewayFailed = false;
  } catch {
    state.gatewayFailed = true;
  }
}

async function loadInbox(page = 1) {
  inboxRequest?.abort();
  inboxRequest = new AbortController();
  const { signal } = inboxRequest;
  const filters = { ...inboxOrder.listSort, page, page_size: state.pagination.page_size, status: state.tab, keyword: state.keyword };
  state.loading = true;
  state.message = '';
  try {
    const data = await fetchEducationPlanSyncInbox(filters, signal);
    if (signal.aborted) return;
    state.items = data.items;
    state.pagination = data.pagination;
    inboxTable.value?.setScrollTop(0);
  } catch (error) {
    if (!signal.aborted) {
      state.items = [];
      state.pagination.total = 0;
      state.message = error.message;
    }
  } finally {
    if (!signal.aborted) state.loading = false;
  }
}

function refreshPanel() {
  return Promise.all([
    loadInbox(),
    props.canConfigure && loadConfig(),
    props.canOpenEducationSync && loadGatewayStatus(),
  ]);
}

async function openConfig() {
  if (!await loadConfig()) return;
  const { pull_url, pull_app_id } = state.config;
  state.configDraft = { pull_url, pull_app_id, pull_app_secret: '' };
  state.configError = '';
  state.configVisible = true;
}

function closeConfig() {
  state.configVisible = false;
  state.configDraft = {};
}

async function saveConfig() {
  if (state.configLoading) {
    return;
  }
  state.configLoading = true;
  state.configError = '';
  try {
    const data = await saveEducationPlanSyncConfig(state.configDraft);
    Object.assign(state.config, data || {});
    closeConfig();
    state.message = '同步配置已保存';
  } catch (error) {
    state.configError = error.message;
  } finally {
    state.configLoading = false;
  }
}

async function pullPlans() {
  if (state.pulling || !props.canConfigure) {
    return;
  }
  try {
    await ElMessageBox.confirm('同步只会进入接收箱，不会直接覆盖本地计划。', '确认主动同步', {
      type: 'warning',
      confirmButtonText: '确认同步',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  state.pulling = true;
  state.message = '';
  try {
    const result = await pullEducationPlans({});
    await refreshPanel();
    const message = `同步完成，接收 ${result.received || 0} 条，新增 ${result.created || 0} 条，更新 ${result.updated || 0} 条`;
    state.message = state.message ? `${message}。${state.message}` : message;
  } catch (error) {
    state.message = error.message;
  } finally {
    state.pulling = false;
  }
}

async function openDetail(row) {
  state.detailVisible = true;
  state.detailLoading = true;
  state.detail = { item: row, diff: [] };
  try {
    state.detail = await fetchEducationPlanSyncDetail(row.id);
  } catch (error) {
    state.message = error.message;
  } finally {
    state.detailLoading = false;
  }
}

async function confirmRow(row) {
  if (state.loading || confirmBlocked(row)) return;
  const isChange = row.status === 'change_pending';
  const action = isChange ? '提交变更审核' : '确认生成计划';
  try {
    await ElMessageBox.confirm(
      isChange ? `将「${row.course_name || row.source_plan_id}」的来源变更提交实习计划审核？` : `将「${row.course_name || row.source_plan_id}」生成为新的本地计划草稿？`,
      action,
      {
        type: 'warning',
        confirmButtonText: action,
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }
  state.loading = true;
  state.message = '';
  try {
    const result = await confirmEducationPlanSync({ ids: [row.id] });
    const message = result.items?.[0]?.action === 'submitted' ? '来源变更已提交实习计划审核' : '教学计划已生成本地草稿';
    await loadInbox();
    state.message = state.message ? `${message}。${state.message}` : message;
  } catch (error) {
    state.message = error.message;
  } finally {
    state.loading = false;
  }
}

function openIgnore(row) {
  state.ignoreRowId = row.id;
  state.ignoreReason = '';
  state.ignoreVisible = true;
}

async function ignoreRow() {
  if (!state.ignoreRowId || !state.ignoreReason) {
    state.message = '请填写忽略原因';
    return;
  }
  state.ignoreLoading = true;
  try {
    await ignoreEducationPlanSync({ id: state.ignoreRowId, reason: state.ignoreReason });
    state.ignoreVisible = false;
    await loadInbox();
    state.message = state.message ? `教学计划已忽略。${state.message}` : '教学计划已忽略';
  } catch (error) {
    state.message = error.message;
  } finally {
    state.ignoreLoading = false;
  }
}

onMounted(refreshPanel);
onBeforeUnmount(() => inboxRequest?.abort());
defineExpose({
  refresh: loadInbox,
  get tab() { return state.tab; },
  get hint() { return tabHints[state.tab]; },
});
</script>

<style scoped>
.education-sync-panel,
:global(.operation-dialog.education-plan-config-dialog) {
  --primary: #165dff;
  --primary-ink: #165dff;
  --primary-hover: #0e42d2;
  --primary-soft: #e8f3ff;
  --surface: #fff;
  --surface-2: #f8fafc;
  --text: #0f172a;
  --muted: #475569;
  --line: #e2e8f0;
  --el-color-primary: var(--primary);
  --el-color-primary-dark-2: var(--primary-hover);
  --el-color-primary-light-9: var(--primary-soft);
  --el-text-color-regular: var(--text);
  --el-bg-color: var(--surface);
  --el-border-color: var(--line);
}

.education-sync-panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: #f8fafc;
  color: var(--text);
}

.education-sync-panel.is-embedded { flex: 1 1 0; }

.education-sync-inbox {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.education-sync-inbox-toolbar h3 {
  margin: 0;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 650;
}

.education-sync-mono,
.education-sync-panel :deep(td.education-sync-mono) {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}

.education-sync-filter :deep(.el-button) {
  height: 34px;
  margin: 0;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 12px;
}

.education-sync-inbox {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 10px;
}

.education-sync-inbox-toolbar {
  display: flex;
  align-items: center;
  flex: none;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.education-sync-tabs { max-width: 100%; min-width: 0; }
.education-sync-tabs :deep(.el-tabs__header) { margin: 0; }
.education-sync-tabs :deep(.el-tabs__content),
.education-sync-tabs :deep(.el-tabs__active-bar),
.education-sync-tabs :deep(.el-tabs__nav-wrap::after) { display: none; }

.education-sync-tabs :deep(.el-tabs__nav) {
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: #f1f5f9;
}

.education-sync-tabs :deep(.el-tabs__item.is-top) {
  height: 28px;
  padding: 0 8px;
  border-radius: 5px;
  color: var(--muted);
  font-size: 12px;
}

.education-sync-tabs :deep(.el-tabs__item.is-active) {
  background: var(--surface);
  color: var(--primary);
  box-shadow: 0 1px 2px #0f172a18;
}

.education-sync-filter { align-items: center; margin-inline-start: auto; gap: 6px; }
.education-sync-filter :deep(.shared-filter-actions) { gap: 6px; }

.education-sync-results { flex: 1; min-width: 0; min-height: 0; position: relative; }

.education-sync-panel .education-sync-results :deep(.el-table) {
  --el-table-border-color: #e8edf4;
  --el-table-header-bg-color: #f8fafc;
  --el-table-header-text-color: var(--muted);
  --el-table-bg-color: var(--surface);
  --el-table-tr-bg-color: var(--surface);
  --el-table-text-color: var(--text);
  --el-table-row-hover-bg-color: #eff6ff;
  border-radius: 8px;
}

.education-sync-panel .education-sync-results :deep(.el-table__header-wrapper) {
  position: sticky;
  top: 0;
  z-index: 3;
}

.education-sync-panel .education-sync-results :deep(.el-table .el-table__cell) {
  height: 34px;
  padding: 0;
  border-right-color: transparent;
  font-size: 12px;
}

.education-sync-panel .education-sync-results :deep(.el-table .cell) { padding-inline: 8px; }
.education-sync-panel .education-sync-results :deep(.el-table td.education-sync-course) { font-weight: 600; }
.education-sync-panel .education-sync-results :deep(.el-table .business-select-column .cell) {
  --app-touch-size: 28px;
  padding: 0;
}

.education-sync-panel :deep(.row-action-trigger) {
  min-height: 25px;
  padding-inline: 6px;
  border-color: transparent;
  background: transparent;
  color: var(--primary);
  font-size: 12px;
}

.education-sync-mapping,
.education-sync-status {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  font-size: 11px;
  line-height: 18px;
}

.education-sync-mapping { gap: 5px; color: #92400e; }
.education-sync-mapping[data-matched='true'] { color: #047857; }
.education-sync-mapping::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.education-sync-status { padding-inline: 6px; border-radius: 4px; background: #f1f5f9; color: #475569; }
.education-sync-status[data-status='pending'] { background: var(--primary-soft); color: var(--primary); }
.education-sync-status[data-status='generated'] { background: #ecfdf5; color: #047857; }
.education-sync-status:is([data-status='change_pending'], [data-status='mapping_failed'], [data-status='submitted']) {
  background: #fffbeb;
  color: #92400e;
}

.education-sync-footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  color: var(--muted);
  font-size: 12px;
  line-height: 18px;
}

.education-sync-footer strong { color: var(--text); }
.education-sync-message { min-width: 0; overflow-wrap: anywhere; }

:global(.operation-dialog.education-plan-config-dialog) {
  --theme-window-background: #fff;
  width: min(540px, calc(100vw - 32px));
  grid-template-rows: auto minmax(0, 1fr) auto;
  border-radius: 12px;
  background: #fff;
  color: #0f172a;
}

.education-sync-config-body {
  overflow: auto;
  padding: 16px;
  color: #475569;
  font-size: 12px;
}

.education-sync-config-body p { display: inline; margin: 0 8px 0 0; }
.education-sync-config-body .el-alert { margin-top: 10px; }
.education-sync-legacy { margin-inline-end: auto; }

.education-sync-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.education-sync-form label:first-child { grid-column: 1 / -1; }
.education-sync-form label,
.education-sync-ignore-field { display: grid; align-content: start; gap: 6px; }

.education-sync-form input,
.education-sync-filter input,
.education-sync-ignore-field textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 0 10px;
  color: var(--text);
  background: var(--surface-2);
}

.education-sync-form input,
.education-sync-filter input {
  height: 34px;
  border-radius: 8px;
  font-size: 12px;
}

.education-sync-inbox-toolbar .education-sync-filter :deep(.shared-filter-fields > input) { width: 190px; max-width: 100%; }
.education-sync-form input:focus-visible,
.education-sync-filter input:focus-visible {
  outline: 2px solid #165dff;
  outline-offset: -1px;
}

.education-sync-ignore-field span { color: var(--muted); font-size: 12px; }
.education-sync-ignore-field textarea { padding-block: 9px; }

.education-sync-detail-head {
  display: grid;
  gap: 4px;
  margin-bottom: 14px;
}

.education-sync-detail-head strong {
  color: var(--text);
  font-size: 16px;
}

.education-sync-detail-head span,
.education-sync-raw-preview > span,
.education-sync-ignore-field small {
  color: var(--muted);
  font-size: 12px;
}

.education-sync-raw-preview {
  display: grid;
  gap: 6px;
  margin-top: 14px;
}

.education-sync-raw-preview pre {
  max-height: 180px;
  overflow: auto;
  margin: 0;
  padding: 10px;
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 500px) {
  .education-sync-form { grid-template-columns: minmax(0, 1fr); }
}
</style>
