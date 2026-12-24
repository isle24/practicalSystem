<script setup>
import { useListOrder } from '../utils/tableOrder';
import { computed, onBeforeUnmount, onMounted, reactive, watch } from 'vue';
import { ElCheckbox, ElDropdown, ElDropdownItem, ElDropdownMenu, ElMessageBox, ElSkeleton, ElTabPane, ElTabs } from 'element-plus';
import { Check, ChevronDown, Download, RefreshCw, Upload } from '@lucide/vue';
import EduFieldChanges from './EduFieldChanges.vue';
import OperationDialog from './OperationDialog.vue';
import AccountImportDialog from './AccountImportDialog.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { request } from '../api/client';
import {
  cancelEduBatch,
  classifyEduCandidate,
  confirmEduCandidates,
  fetchEduBatchDetail,
  fetchEduBatches,
  fetchEduCandidates,
  fetchEduChanges,
  fetchEduIssues,
  fetchEduPeriodOptions,
  fetchEduSource,
  publishEduBatch,
  resolveEduIssue,
  uploadEduData,
} from '../api/system';

const batchOrder = useListOrder(page => loadBatches(page));
const sourceOrder = useListOrder(page => loadSource(page));
const candidateOrder = useListOrder(page => loadCandidates(page));
const issueOrder = useListOrder(page => loadIssues(page));
const changeOrder = useListOrder(page => loadDetailPage('changes', page));
const detailIssueOrder = useListOrder(page => loadDetailPage('issues', page));

const props = defineProps({
  canImport: { type: Boolean, default: false },
  canConfirm: { type: Boolean, default: false },
  canIssue: { type: Boolean, default: false },
  canManageAccounts: { type: Boolean, default: false },
  sessionKey: { type: String, default: '' },
  offeringRequest: { type: Number, default: 0 },
});
const emit = defineEmits(['open-target']);

const today = new Date();
const academicStartYear = today.getFullYear() - (today.getMonth() < 8 ? 1 : 0);
const currentAcademicYear = `${academicStartYear}-${academicStartYear + 1}`;
const currentSemester = today.getMonth() >= 1 && today.getMonth() < 8 ? '2' : '1';

const state = reactive({
  tab: 'batches',
  loading: false,
  message: '',
  accountImportVisible: false,
  uploadType: '',
  uploadLoading: false,
  academic_year: '',
  semester: '',
  periodOptions: { academic_years: [], semesters: [] },
  uploadPeriodVisible: false,
  uploadPeriod: { academic_year: currentAcademicYear, semester: currentSemester },
  batches: [],
  batchPagination: { page: 1, page_size: 20, total: 0 },
  batchStatus: '',
  selectedBatch: null,
  detailVisible: false,
  detailLoading: false,
  detail: { changes: { items: [], pagination: {} }, issues: { items: [], pagination: {} } },
  sourceType: 'student',
  sourceItems: [],
  sourcePagination: { page: 1, page_size: 20, total: 0 },
  sourceLoading: false,
  candidates: [],
  candidateStatus: 'pending',
  candidatePagination: { page: 1, page_size: 20, total: 0 },
  candidateLoading: false,
  candidateSubmitting: false,
  sourceReview: null,
  reviewSubmitting: false,
  reviewError: '',
  selectedCandidateIds: [],
  issues: [],
  issuePagination: { page: 1, page_size: 20, total: 0 },
  issueBatchId: '',
});

let inputElement = null;
let refreshTimer = null;
let batchRequestId = 0;
let sourceRequestId = 0;
let detailRequestId = 0;
let candidateRequestId = 0;
let issueRequestId = 0;

const templateDefinitions = [
  { type: 'student', label: '在校学生模板' },
  { type: 'teaching_plan', label: '开课计划模板' },
  { type: 'course_offering', label: '开课情况模板' },
];

const sourceDefinitions = [
  { type: 'student', label: '学生数据' },
  { type: 'teaching_plan', label: '开课计划' },
  { type: 'course_offering', label: '开课情况' },
];

const processing = computed(() => state.batches.some(item => ['queued', 'parsing', 'validating', 'publishing'].includes(item.status)));
const candidateSelectionReady = computed(() => state.selectedCandidateIds.length > 0);
const sourceReviewDiff = computed(() => {
  const review = state.sourceReview?.source_change;
  if (!review) return [];
  return Object.entries(review.after_json || {}).flatMap(([field, after]) => {
    const before = review.before_json?.[field] ?? null;
    return before === after ? [] : [{ field, before, after }];
  });
});
const canFilterPeriod = computed(() => ['batches', 'teaching_plan', 'course_offering'].includes(state.tab));
const academicYearOptions = computed(() => [...new Set([
  ...Array.from({ length: 8 }, (_, index) => `${academicStartYear + 2 - index}-${academicStartYear + 3 - index}`),
  ...state.periodOptions.academic_years,
])].sort().reverse());
const semesterOptions = computed(() => [...new Set(['1', '2', ...state.periodOptions.semesters])]);

function semesterLabel(value) {
  return ({ '1': '第一学期', '2': '第二学期' })[value] || value || '-';
}

async function loadPeriodOptions() {
  try { state.periodOptions = await fetchEduPeriodOptions(); }
  catch (error) { state.message = error.message; }
}

function refreshCurrentTab() {
  handleTabChange(state.tab);
}

function handlePeriodChange() {
  if (canFilterPeriod.value) refreshCurrentTab();
}

function statusLabel(status) {
  return {
    queued: '排队中',
    parsing: '解析中',
    validating: '校验中',
    pending_confirm: '待确认',
    publishing: '发布中',
    completed: '已完成',
    partial_failed: '部分失败',
    failed: '失败',
    cancelled: '已取消',
  }[status] || status || '-';
}

function statusType(status) {
  return {
    completed: 'success',
    pending_confirm: 'warning',
    failed: 'danger',
    partial_failed: 'danger',
    cancelled: 'info',
  }[status] || 'info';
}

function typeLabel(type) {
  return templateDefinitions.find(item => item.type === type)?.label || type || '-';
}

function downloadTemplate(type) {
  window.open(`/api/edu-data/template?type=${encodeURIComponent(type)}`, '_blank', 'noopener,noreferrer');
}

function chooseUpload(type) {
  if (!props.canImport || state.uploadLoading) {
    return;
  }
  state.uploadType = type;
  if (type !== 'student') {
    state.uploadPeriod = {
      academic_year: state.academic_year || currentAcademicYear,
      semester: state.semester || currentSemester,
    };
    state.uploadPeriodVisible = true;
    return;
  }
  chooseFile();
}

function chooseFile() {
  state.uploadPeriodVisible = false;
  if (!inputElement) {
    inputElement = document.createElement('input');
    inputElement.type = 'file';
    inputElement.accept = '.xls,.xlsx';
    inputElement.addEventListener('change', handleFileChange);
  }
  inputElement.value = '';
  inputElement.click();
}

async function handleFileChange(event) {
  const file = event.target.files?.[0];
  const type = state.uploadType;
  if (!file || !type) {
    return;
  }
  if (file.size > 500 * 1024 * 1024) {
    state.message = '文件不能超过 500MB';
    return;
  }
  state.uploadLoading = true;
  state.message = '';
  try {
    await uploadEduData(type, file, type === 'student' ? {} : { ...state.uploadPeriod });
    state.academic_year = type === 'student' ? '' : state.uploadPeriod.academic_year;
    state.semester = type === 'student' ? '' : state.uploadPeriod.semester;
    state.message = `${typeLabel(type)}导入任务已排队`;
    state.tab = 'batches';
    await loadBatches(1);
    ensurePolling();
    await loadPeriodOptions();
  } catch (error) {
    state.message = error.message;
  } finally {
    state.uploadLoading = false;
  }
}

async function loadBatches(page = 1) {
  const requestId = ++batchRequestId;
  state.loading = true;
  try {
    const data = await fetchEduBatches({ ...batchOrder.listSort, page, page_size: state.batchPagination.page_size, status: state.batchStatus, academic_year: state.academic_year, semester: state.semester });
    if (requestId !== batchRequestId) return;
    state.batches = data.items || [];
    state.batchPagination = { ...state.batchPagination, ...(data.pagination || {}), page };
    ensurePolling();
  } catch (error) {
    if (requestId === batchRequestId) state.message = error.message;
  } finally {
    if (requestId === batchRequestId) state.loading = false;
  }
}

async function openBatch(row) {
  const requestId = ++detailRequestId;
  state.selectedBatch = row;
  state.detail = { changes: { items: [], pagination: {} }, issues: { items: [], pagination: {} } };
  state.issueBatchId = String(row.id);
  state.detailVisible = true;
  state.detailLoading = true;
  try {
    const detail = await fetchEduBatchDetail(row.id);
    if (requestId === detailRequestId) state.detail = detail;
  } catch (error) {
    if (requestId === detailRequestId) state.message = error.message;
  } finally {
    if (requestId === detailRequestId) state.detailLoading = false;
  }
}

async function loadDetailPage(type, page) {
  if (state.detailLoading || !state.selectedBatch) return;
  const requestId = ++detailRequestId;
  state.detailLoading = true;
  try {
    const params = { ...(type === 'changes' ? changeOrder : detailIssueOrder).listSort, page, page_size: state.detail[type].pagination.page_size };
    const result = type === 'changes'
      ? await fetchEduChanges(state.selectedBatch.id, params)
      : await fetchEduIssues(state.selectedBatch.id, params);
    if (requestId === detailRequestId) state.detail[type] = result;
  } catch (error) {
    if (requestId === detailRequestId) state.message = error.message;
  } finally {
    if (requestId === detailRequestId) state.detailLoading = false;
  }
}

async function publishBatch(row) {
  if (!props.canConfirm || Number(row.invalid_rows) > 0 || !['pending_confirm', 'partial_failed'].includes(row.status)) {
    return;
  }
  try {
    await ElMessageBox.confirm('确认发布该批次？发布后会更新当前教务源数据和基础档案。', '确认发布', { type: 'warning' });
    await publishEduBatch(row.id);
    state.message = '批次已发布';
    await loadBatches(state.batchPagination.page || 1);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      state.message = error.message;
    }
  }
}

async function cancelBatch(row) {
  if (!props.canConfirm || !['queued', 'parsing', 'validating', 'pending_confirm', 'failed'].includes(row.status)) {
    return;
  }
  try {
    await ElMessageBox.confirm('确认取消该批次？暂存数据将被清理。', '确认取消', { type: 'warning' });
    await cancelEduBatch(row.id);
    state.message = '批次已取消';
    await loadBatches(state.batchPagination.page || 1);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      state.message = error.message;
    }
  }
}

async function loadSource(page = 1) {
  const requestId = ++sourceRequestId;
  const type = state.sourceType;
  state.sourceLoading = true;
  try {
    const period = type === 'student' ? {} : { academic_year: state.academic_year, semester: state.semester };
    const data = await fetchEduSource(type, { ...sourceOrder.listSort, page, page_size: state.sourcePagination.page_size, ...period });
    if (requestId !== sourceRequestId) return;
    state.sourceItems = data.items || [];
    state.sourcePagination = { ...state.sourcePagination, ...(data.pagination || {}), page };
  } catch (error) {
    if (requestId === sourceRequestId) state.message = error.message;
  } finally {
    if (requestId === sourceRequestId) state.sourceLoading = false;
  }
}

async function loadCandidates(page = 1) {
  const requestId = ++candidateRequestId;
  state.candidateLoading = true;
  try {
    const data = await fetchEduCandidates({ ...candidateOrder.listSort, page, page_size: state.candidatePagination.page_size, candidate_status: state.candidateStatus });
    if (requestId !== candidateRequestId) return;
    state.candidates = data.items || [];
    state.candidatePagination = { ...state.candidatePagination, ...(data.pagination || {}), page };
  } catch (error) {
    if (requestId === candidateRequestId) state.message = error.message;
  } finally {
    if (requestId === candidateRequestId) state.candidateLoading = false;
  }
}

async function loadIssues(page = 1) {
  const requestId = ++issueRequestId;
  if (!state.issueBatchId) {
    state.issues = [];
    return;
  }
  try {
    const data = await fetchEduIssues(state.issueBatchId, { ...issueOrder.listSort, page, page_size: state.issuePagination.page_size });
    if (requestId !== issueRequestId) return;
    state.issues = data.items || [];
    state.issuePagination = { ...state.issuePagination, ...(data.pagination || {}), page };
  } catch (error) {
    if (requestId === issueRequestId) state.message = error.message;
  }
}

async function resolveIssue(row) {
  if (!props.canIssue || String(row.resolved) === 'true') {
    return;
  }
  try {
    await ElMessageBox.confirm('标记后保留行校验结果。无效行须修正文件并重新上传。', '确认已阅', { confirmButtonText: '标记已阅' });
    await resolveEduIssue(row.id);
    state.message = '导入问题已标记为已阅';
    await loadIssues(state.issuePagination.page || 1);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      state.message = error.message;
    }
  }
}

async function classify(row, type) {
  if (!props.canConfirm || !type) {
    return;
  }
  try {
    await classifyEduCandidate(row.id, type);
    state.message = '候选项已分类';
    await loadCandidates(state.candidatePagination.page || 1);
  } catch (error) {
    state.message = error.message;
  }
}

async function confirmSelectedCandidates() {
  if (!props.canConfirm || !candidateSelectionReady.value || state.candidateSubmitting) {
    return;
  }
  state.candidateSubmitting = true;
  try {
    const ids = [...state.selectedCandidateIds];
    await ElMessageBox.confirm(`将为选中的 ${ids.length} 条课程记录生成业务草稿，不会自动提交审核，确认继续？`, '确认生成业务草稿', { type: 'warning' });
    const result = await confirmEduCandidates(ids);
    state.message = `业务草稿生成完成：${result.created || 0} 条，失败 ${result.failed || 0} 条`;
    state.selectedCandidateIds = [];
    await loadCandidates(1);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') state.message = error.message;
  } finally {
    state.candidateSubmitting = false;
  }
}

function toggleCandidate(row, checked) {
  const id = Number(row.id);
  if (checked && !state.selectedCandidateIds.includes(id)) {
    state.selectedCandidateIds.push(id);
  } else if (!checked) {
    state.selectedCandidateIds = state.selectedCandidateIds.filter(item => item !== id);
  }
}

function openCandidateTarget(row) {
  if (!row?.generated_business_id) return;
  state.sourceReview = null;
  emit('open-target', { id: row.id, target_id: row.generated_business_id });
}

function reviewCandidateSource(row) {
  state.reviewError = '';
  state.sourceReview = row;
}

async function retainCandidatePlan() {
  const row = state.sourceReview;
  if (!props.canConfirm || !row?.source_change?.id || row.source_change.reviewed_at || state.reviewSubmitting) return;
  const session = props.sessionKey;
  state.reviewSubmitting = true;
  state.reviewError = '';
  try {
    await request('/edu-data/retain-candidate-plan', {
      method: 'POST', body: JSON.stringify({ id: Number(row.id), review_id: Number(row.source_change.id) }),
      isCurrent: () => props.sessionKey === session,
    });
    if (props.sessionKey !== session) return;
    state.sourceReview = null;
    state.message = '已记录本次来源核对，继续使用既有计划';
    await loadCandidates(1);
  } catch (error) {
    if (props.sessionKey === session) state.reviewError = error.message;
  } finally {
    if (props.sessionKey === session) state.reviewSubmitting = false;
  }
}

function handleTabChange(tab) {
  if (tab === 'batches') loadBatches(1);
  if (tab === 'student' || tab === 'teaching_plan' || tab === 'course_offering') {
    state.sourceType = tab;
    loadSource(1);
  }
  if (tab === 'candidates') loadCandidates(1);
  if (tab === 'issues') loadIssues(1);
}

function ensurePolling() {
  if (refreshTimer || !processing.value) {
    return;
  }
  refreshTimer = window.setInterval(async () => {
    await loadBatches(state.batchPagination.page || 1);
    if (!processing.value) {
      window.clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }, 3000);
}

onMounted(async () => {
  await Promise.all([loadBatches(1), loadPeriodOptions()]);
  ensurePolling();
});

onBeforeUnmount(() => {
  if (refreshTimer) {
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }
  inputElement?.removeEventListener('change', handleFileChange);
});

watch(() => props.offeringRequest, request => {
  if (!request) return;
  state.tab = 'course_offering';
  handleTabChange(state.tab);
}, { immediate: true });

watch(() => props.sessionKey, () => {
  state.accountImportVisible = false;
  state.sourceReview = null;
  state.reviewSubmitting = false;
});
</script>

<template>
  <section class="admin-panel edu-data-panel">
    <PageHeading title="教务数据" description="按标准模板导入，发布前保留差异和问题记录。" :view-key="state.tab">
      <el-dropdown trigger="click" placement="bottom-end">
        <el-button :icon="Download">下载模板<ChevronDown :size="14" aria-hidden="true" /></el-button>
        <template #dropdown><el-dropdown-menu>
          <el-dropdown-item v-for="item in templateDefinitions" :key="item.type" @click="downloadTemplate(item.type)">{{ item.label }}</el-dropdown-item>
        </el-dropdown-menu></template>
      </el-dropdown>
      <el-dropdown v-if="props.canImport" trigger="click" placement="bottom-end" :disabled="state.uploadLoading">
        <el-button type="primary" :icon="Upload" :loading="state.uploadLoading">{{ state.uploadLoading ? `正在上传${typeLabel(state.uploadType)}` : '导入数据' }}<ChevronDown :size="14" aria-hidden="true" /></el-button>
        <template #dropdown><el-dropdown-menu>
          <el-dropdown-item v-for="item in templateDefinitions" :key="item.type" @click="chooseUpload(item.type)">{{ item.type === 'student' ? '导入学生档案' : item.label.replace('模板', '') }}</el-dropdown-item>
        </el-dropdown-menu></template>
      </el-dropdown>
      <el-button v-if="state.tab === 'student' && props.canManageAccounts" type="primary" @click="state.accountImportVisible = true">一键导入用户</el-button>
      <el-button v-if="state.tab === 'candidates' && state.candidateStatus === 'pending'" type="primary" :icon="Check" :loading="state.candidateSubmitting" :disabled="!props.canConfirm || !candidateSelectionReady" @click="confirmSelectedCandidates">生成业务草稿</el-button>
      <el-button :icon="RefreshCw" :loading="state.loading || state.sourceLoading || state.candidateLoading" @click="refreshCurrentTab">刷新</el-button>
    </PageHeading>

    <div class="edu-data-navigation">
      <el-tabs class="edu-data-tabs" v-model="state.tab" @tab-change="handleTabChange">
        <el-tab-pane label="导入批次" name="batches" />
        <el-tab-pane v-for="item in sourceDefinitions" :key="item.type" :label="item.label" :name="item.type" />
        <el-tab-pane label="业务候选" name="candidates" />
        <el-tab-pane label="导入问题" name="issues" />
      </el-tabs>
      <div class="edu-period-filters">
        <label class="edu-period-field">
          <span>学年</span>
          <el-select v-model="state.academic_year" aria-label="筛选学年" placeholder="全部学年" :disabled="!canFilterPeriod" @change="handlePeriodChange">
            <el-option label="全部学年" value="" />
            <el-option v-for="year in academicYearOptions" :key="year" :label="year" :value="year" />
          </el-select>
        </label>
        <label class="edu-period-field">
          <span>学期</span>
          <el-select v-model="state.semester" aria-label="筛选学期" placeholder="全部学期" :disabled="!canFilterPeriod" @change="handlePeriodChange">
            <el-option label="全部学期" value="" />
            <el-option v-for="semester in semesterOptions" :key="semester" :label="semesterLabel(semester)" :value="semester" />
          </el-select>
        </label>
      </div>
    </div>

    <el-alert v-if="state.message" :title="state.message" type="warning" :closable="false" show-icon />
    <p v-if="state.tab === 'student'" class="edu-source-hint">学生名单为已发布的全校档案，不按学年、学期筛选。</p>

    <el-table v-bind="batchOrder" width-storage-key="edu-data-panel:state-batches" v-if="state.tab === 'batches'" :data="state.batches" delete-resource="edu.batch" @records-deleted="loadBatches(1)" stripe size="small" v-loading="state.loading" height="100%" class="edu-data-table">
      <el-table-column type="index" label="序号" width="60" />
      <el-table-column prop="import_type" label="类型" width="120">
        <template #default="{ row }">{{ typeLabel(row.import_type) }}</template>
      </el-table-column>
      <el-table-column prop="name" label="文件" min-width="220" show-overflow-tooltip />
      <el-table-column prop="academic_year" label="学年" width="110" />
      <el-table-column prop="semester" label="学期" width="70" />
      <el-table-column column-key="progress" label="进度" width="130">
        <template #default="{ row }"><el-progress :percentage="Number(row.progress || 0)" :stroke-width="8" /></template>
      </el-table-column>
      <el-table-column column-key="status" label="状态" width="110"><template #default="{ row }"><el-tag :type="statusType(row.status)">{{ statusLabel(row.status) }}</el-tag></template></el-table-column>
      <el-table-column column-key="total_rows" label="数量" width="180"><template #default="{ row }"><span v-if="row.total_rows == null">—</span><span v-else>{{ row.total_rows }} / 有效 {{ row.valid_rows }} / 无效 {{ row.invalid_rows }}</span></template></el-table-column>
      <el-table-column row-actions label="操作">
        <template #default="{ row }">
          <el-button link type="primary" @click="openBatch(row)">详情</el-button>
          <template v-if="props.canConfirm && ['pending_confirm', 'partial_failed'].includes(row.status)">
            <el-button link type="success" :disabled="Number(row.invalid_rows) > 0" @click="publishBatch(row)">{{ row.status === 'partial_failed' ? '继续发布' : '发布' }}</el-button>
            <small v-if="Number(row.invalid_rows) > 0">请取消批次，按问题表修正文件后重新上传</small>
          </template>
          <el-button v-if="props.canConfirm && ['queued', 'parsing', 'validating', 'pending_confirm', 'failed'].includes(row.status)" link type="warning" @click="cancelBatch(row)">取消</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-table v-bind="sourceOrder" :width-storage-key="`edu-data-panel:state-sourceItems:${state.tab}`" v-else-if="['student', 'teaching_plan', 'course_offering'].includes(state.tab)" :data="state.sourceItems" :delete-resource="({student: 'edu.student', teaching_plan: 'edu.teachingPlan', course_offering: 'edu.courseOffering'})[state.tab]" @records-deleted="loadSource(1)" stripe size="small" v-loading="state.sourceLoading" height="100%" class="edu-data-table">
      <el-table-column type="index" label="序号" width="60" />
      <el-table-column v-if="state.tab === 'student'" prop="student_num" label="学号" width="120" />
      <el-table-column v-if="state.tab === 'student'" prop="student_name" label="学生" width="110" />
      <el-table-column v-if="state.tab !== 'student'" prop="course_code" label="课程代码" width="130" />
      <el-table-column v-if="state.tab !== 'student'" prop="course_name" label="课程名称" min-width="190" show-overflow-tooltip />
      <el-table-column v-if="state.tab !== 'student'" prop="academic_year" label="学年" width="120" />
      <el-table-column v-if="state.tab !== 'student'" column-key="semester" label="学期" width="100"><template #default="{ row }">{{ semesterLabel(row.semester) }}</template></el-table-column>
      <el-table-column prop="grade_name" label="年级" width="90" />
      <el-table-column column-key="dep_name" label="学院" min-width="150" show-overflow-tooltip><template #default="{ row }">{{ row.dep_name || row.open_dep_name || '-' }}</template></el-table-column>
      <el-table-column prop="profession_name" label="专业" min-width="160" show-overflow-tooltip />
      <el-table-column v-if="state.tab === 'student'" prop="class_name" label="班级" min-width="160" />
      <el-table-column column-key="source_status" label="来源状态" width="120"><template #default="{ row }">{{ ({ active: '有效', missing: '本批次未出现', deleted: '已删除', inactive: '已失效' })[row.source_status] || row.source_status || '-' }}</template></el-table-column>
      <el-table-column column-key="mapping_status" label="映射状态" width="100"><template #default="{ row }">{{ ({ matched: '已匹配', pending: '待匹配', failed: '匹配失败' })[row.mapping_status] || row.mapping_status || '-' }}</template></el-table-column>
    </el-table>

    <section v-else-if="state.tab === 'candidates'" class="edu-candidate-section">
      <div class="edu-candidate-toolbar">
        <el-select v-model="state.candidateStatus" aria-label="候选状态" style="width: 150px" @change="state.selectedCandidateIds = []; loadCandidates(1)">
          <el-option label="待生成" value="pending" /><el-option label="来源待变更" value="change_pending" /><el-option label="已生成" value="generated" /><el-option label="已忽略" value="ignored" />
        </el-select>
      </div>
      <el-table v-bind="candidateOrder" width-storage-key="edu-data-panel:state-candidates" :data="state.candidates" delete-resource="edu.candidate" @records-deleted="loadCandidates(1)" stripe size="small" v-loading="state.candidateLoading" height="100%" class="edu-data-table">
        <el-table-column v-if="state.candidateStatus === 'pending'" label="选择" width="60">
          <template #default="{ row }"><el-checkbox :aria-label="`选择${row.name || '课程'}`" :disabled="!props.canConfirm || state.candidateSubmitting" :model-value="state.selectedCandidateIds.includes(Number(row.id))" @change="value => toggleCandidate(row, value)" /></template>
        </el-table-column>
        <el-table-column prop="name" label="课程" min-width="220" show-overflow-tooltip />
        <el-table-column prop="business_type" label="分类" width="130">
          <template #default="{ row }">
            <el-select :model-value="row.business_type" size="small" :disabled="state.candidateStatus !== 'pending' || !props.canConfirm || state.candidateSubmitting" @change="value => classify(row, value)">
              <el-option label="待分类" value="pending" /><el-option label="实习" value="internship" /><el-option label="实验" value="lab" /><el-option label="实训" value="training" /><el-option label="社会实践" value="social_practice" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column prop="classification_reason" label="分类依据" min-width="210" show-overflow-tooltip />
        <el-table-column prop="mapping_status" label="映射" width="100" />
        <el-table-column v-if="['change_pending', 'generated'].includes(state.candidateStatus)" column-key="generated_business_id" label="业务计划" width="160">
          <template #default="{ row }">
            <span v-if="row.generated_business_id">计划 #{{ row.generated_business_id }}</span>
            <span v-if="!row.source_change && state.candidateStatus === 'change_pending'">待学校管理员核对</span>
          </template>
        </el-table-column>
        <el-table-column v-if="['change_pending', 'generated'].includes(state.candidateStatus)" row-actions label="操作">
          <template #default="{ row }">
            <el-button v-if="row.generated_business_id" link type="primary" @click="openCandidateTarget(row)">打开计划 #{{ row.generated_business_id }}</el-button>
            <el-button v-if="row.source_change" link type="primary" @click="reviewCandidateSource(row)">{{ row.source_change.reviewed_at ? '核对记录' : '核对来源变更' }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-table v-bind="issueOrder" width-storage-key="edu-data-panel:state-issues" v-else :data="state.issues" stripe size="small" height="100%" class="edu-data-table">
      <el-table-column prop="batch_id" label="批次" width="80" />
      <el-table-column prop="row_number" label="行号" width="80" />
      <el-table-column prop="field_name" label="字段" width="140" />
      <el-table-column prop="issue_type" label="类型" width="120" />
      <el-table-column prop="message" label="问题" min-width="260" />
      <el-table-column column-key="resolved" label="查阅状态" width="100"><template #default="{ row }">{{ String(row.resolved) === 'true' ? '已阅' : '待查阅' }}</template></el-table-column>
      <el-table-column row-actions label="操作">
        <template #default="{ row }">
          <el-button v-if="props.canIssue && String(row.resolved) !== 'true'" link type="primary" @click="resolveIssue(row)">标记已阅</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div v-if="state.tab === 'batches'" class="file-pagination">
      <span>共 {{ state.batchPagination.total || 0 }} 条</span>
      <ListPagination size="small" layout="prev, pager, next" :current-page="state.batchPagination.page" v-model:page-size="state.batchPagination.page_size" :total="state.batchPagination.total" @current-change="loadBatches" />
    </div>

    <div v-else-if="['student', 'teaching_plan', 'course_offering'].includes(state.tab)" class="file-pagination">
      <span>共 {{ state.sourcePagination.total || 0 }} 条</span>
      <ListPagination size="small" layout="prev, pager, next" :current-page="state.sourcePagination.page" v-model:page-size="state.sourcePagination.page_size" :total="state.sourcePagination.total" @current-change="loadSource" />
    </div>

    <div v-else-if="state.tab === 'candidates'" class="file-pagination">
      <span>共 {{ state.candidatePagination.total || 0 }} 条</span>
      <ListPagination size="small" layout="prev, pager, next" :current-page="state.candidatePagination.page" v-model:page-size="state.candidatePagination.page_size" :total="state.candidatePagination.total" @current-change="loadCandidates" />
    </div>

    <div v-else-if="state.tab === 'issues'" class="file-pagination">
      <span>共 {{ state.issuePagination.total || 0 }} 条</span>
      <ListPagination size="small" layout="prev, pager, next" :current-page="state.issuePagination.page" v-model:page-size="state.issuePagination.page_size" :total="state.issuePagination.total" @current-change="loadIssues" />
    </div>

    <AccountImportDialog :visible="state.accountImportVisible" mode="student" :session-key="props.sessionKey" @close="state.accountImportVisible = false" @completed="state.tab === 'student' && loadSource(state.sourcePagination.page || 1)" />
    <OperationDialog :visible="Boolean(state.sourceReview)" title="核对开课来源变更" dialog-class="edu-batch-detail-dialog" :busy="state.reviewSubmitting" @close="state.sourceReview = null">
      <div v-if="state.sourceReview" class="edu-batch-detail-body">
        <p class="edu-detail-title">{{ state.sourceReview.name }} · 业务计划 #{{ state.sourceReview.generated_business_id }} · 来源批次 #{{ state.sourceReview.source_change.batch_id }}</p>
        <EduFieldChanges :value="sourceReviewDiff" />
        <p v-if="state.sourceReview.source_change.reviewed_at">已核对并继续使用既有计划 · {{ state.sourceReview.source_change.reviewed_at }}</p>
        <p v-else>计划需采纳本次来源内容时，请打开关联计划并提交原业务变更审核。</p>
        <el-alert v-if="state.reviewError" :title="state.reviewError" type="error" :closable="false" />
      </div>
      <template #footer>
        <el-button :disabled="state.reviewSubmitting" @click="openCandidateTarget(state.sourceReview)">打开关联计划</el-button>
        <el-button v-if="props.canConfirm && !state.sourceReview?.source_change?.reviewed_at" type="primary" :loading="state.reviewSubmitting" @click="retainCandidatePlan">已核对，继续使用既有计划</el-button>
      </template>
    </OperationDialog>
    <OperationDialog :visible="state.uploadPeriodVisible" title="选择开课数据所属学期" dialog-class="menu-dialog" @close="state.uploadPeriodVisible = false">
      <div class="operation-form menu-dialog-form">
        <label><FormFieldLabel :required="true" help="各行学年须与所选学年一致。">学年</FormFieldLabel><el-select v-model="state.uploadPeriod.academic_year" aria-label="上传学年"><el-option v-for="year in academicYearOptions" :key="year" :label="year" :value="year" /></el-select></label>
        <label><FormFieldLabel :required="true" help="各行学期须与所选学期一致。">学期</FormFieldLabel><el-select v-model="state.uploadPeriod.semester" aria-label="上传学期"><el-option v-for="semester in semesterOptions" :key="semester" :label="semesterLabel(semester)" :value="semester" /></el-select></label>
      </div>
      <footer><el-button @click="state.uploadPeriodVisible = false">取消</el-button><el-button type="primary" :disabled="!state.uploadPeriod.academic_year || !state.uploadPeriod.semester" @click="chooseFile">选择文件</el-button></footer>
    </OperationDialog>

    <OperationDialog :visible="state.detailVisible" title="导入批次详情" dialog-class="edu-batch-detail-dialog" @close="state.detailVisible = false">
      <div class="edu-batch-detail-body">
      <el-skeleton v-if="state.detailLoading" :rows="8" animated />
      <template v-else>
        <p class="edu-detail-title">{{ state.selectedBatch?.name || '-' }} · {{ statusLabel(state.selectedBatch?.status) }}</p>
        <el-alert v-if="Number(state.detail.invalid_rows) > 0" type="warning" :closable="false" title="批次含无效行，请按问题表修正文件，取消原批次后重新上传。" />
        <el-tabs>
          <el-tab-pane label="差异">
            <el-table v-bind="changeOrder" width-storage-key="edu-data-panel:state-detail-changes-items" :data="state.detail.changes?.items || []" size="small" max-height="54vh">
              <el-table-column column-key="change_type" label="类型" width="80"><template #default="{ row }">{{ ({ created: '新增', updated: '更新', unchanged: '未变化', missing: '缺失', deleted: '删除' })[row.change_type] || row.change_type }}</template></el-table-column>
              <el-table-column column-key="source_key" label="数据记录" min-width="190" show-overflow-tooltip><template #default="{ row }">{{ row.after_json?.course_name || row.after_json?.student_name || row.before_json?.course_name || row.source_key }}</template></el-table-column>
              <el-table-column column-key="diff_json" label="字段差异" min-width="380"><template #default="{ row }"><details class="edu-change-detail"><summary>查看字段变更</summary><EduFieldChanges :value="row.diff_json" /></details></template></el-table-column>
            </el-table>
            <ListPagination layout="total, prev, pager, next" v-if="state.detail.changes?.pagination" :disabled="state.detailLoading" :current-page="state.detail.changes.pagination.page" v-model:page-size="state.detail.changes.pagination.page_size" :total="state.detail.changes?.pagination?.total || 0" @current-change="loadDetailPage('changes', $event)" />
          </el-tab-pane>
          <el-tab-pane label="问题">
            <el-table v-bind="detailIssueOrder" width-storage-key="edu-data-panel:state-detail-issues-items" :data="state.detail.issues?.items || []" size="small"><el-table-column prop="row_number" label="行号" width="80" /><el-table-column prop="field_name" label="字段" width="130" /><el-table-column prop="message" label="问题" min-width="320" /></el-table>
            <ListPagination layout="total, prev, pager, next" v-if="state.detail.issues?.pagination" :disabled="state.detailLoading" :current-page="state.detail.issues.pagination.page" v-model:page-size="state.detail.issues.pagination.page_size" :total="state.detail.issues?.pagination?.total || 0" @current-change="loadDetailPage('issues', $event)" />
          </el-tab-pane>
        </el-tabs>
      </template>
      </div>
    </OperationDialog>
  </section>
</template>

<style scoped>
.edu-data-panel.admin-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  gap: 12px;
  padding: 12px;
  overflow: auto;
}
.edu-data-panel > * { flex-shrink: 0; }
.edu-batch-detail-body { padding: 20px 24px; min-height: 0; overflow: auto; }
.edu-change-detail summary { color: var(--el-color-primary); cursor: pointer; padding: 6px 0; }
:global(.edu-batch-detail-dialog) { width: min(1100px, 94vw); }
.edu-data-navigation, .edu-period-filters, .edu-period-field { display: flex; align-items: center; }
.edu-data-navigation { min-width: 0; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; }
.edu-data-tabs { min-width: 0; max-width: 100%; }
.edu-data-tabs :deep(.el-tabs__header) { margin: 0; }
.edu-data-tabs :deep(.el-tabs__item) { height: 34px; }
.edu-data-tabs :deep(.el-tabs__content) { display: none; }
.edu-period-filters { flex-wrap: wrap; gap: 6px 12px; }
.edu-period-field { gap: 6px; }
.edu-period-field span, .edu-source-hint { color: var(--muted, #667085); font-size: 12px; }
.edu-period-field .el-select { width: 128px; }
.edu-source-hint { margin: 0; }
.edu-detail-title { margin: 0 0 12px; color: var(--muted, #667085); }
.edu-data-panel .edu-data-table { min-width: 0; min-height: 102px; flex: 1 0 102px; }
.edu-candidate-section { display: flex; flex: 1 0 146px; flex-direction: column; min-height: 0; gap: 12px; }
.edu-candidate-toolbar { flex: none; }
</style>
