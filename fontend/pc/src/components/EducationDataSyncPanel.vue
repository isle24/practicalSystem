<script setup>
import { useListOrder } from '../utils/tableOrder';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElDialog, ElForm, ElMessageBox, ElTabPane, ElTabs } from 'element-plus';
import { Download, RefreshCw, Save, Settings } from '@lucide/vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import EducationPlanSyncPanel from './EducationPlanSyncPanel.vue';
import EducationSyncToolbar from './EducationSyncToolbar.vue';
import ListPagination from './ListPagination.vue';
import { request } from '../api/client';

const jobOrder = useListOrder(page => loadJobs(page));
const itemOrder = useListOrder(page => loadItems(page));

const props = defineProps({
  sessionKey: { type: String, required: true },
  jobRequest: Object,
  active: { type: Boolean, default: true },
  canViewClasses: { type: Boolean, default: false },
  canViewOfferings: { type: Boolean, default: false },
  canViewInternshipPlans: { type: Boolean, default: false },
});

const emit = defineEmits(['open-result']);
const resources = [
  { value: 'administrative_class', label: '行政班', keyLabel: '班号（xzbh）', description: '按页拉取，按班号更新班级管理中的班名及所属组织。', classModule: 'administrativeClass', result: 'classManage', resultLabel: '打开班级管理' },
  { value: 'student', label: '学生', keyLabel: '学号', description: '按学号更新学生档案，按班号关联行政班。' },
  { value: 'teacher', label: '教职工', keyLabel: '工号', description: '按工号更新教职工档案。' },
  { value: 'teaching_class', label: '教学班', keyLabel: '教学班 ID（jxb_id）', description: '逐页核对数量，按教学班 ID 更新开课情况，保留已有行政班组成。', classModule: 'teachingClass', result: 'eduData', resultLabel: '打开开课情况' },
  { value: 'timetable', label: '课表', keyLabel: '课表记录标识', description: '同一学期按学生、课程、教学班、时段、教师和教室合并重复记录，采用最后返回的内容。接口分页可能漏项，未返回的旧记录会保留。' },
  { value: 'execution_plan_course', label: '执行计划课程', keyLabel: '执行计划课程 ID', description: '按页拉取到实习计划接收箱。确认后生成草稿，已有计划通过原流程审核。', result: 'internship', resultLabel: '打开实习计划接收箱' },
];
const availableResources = computed(() => resources.filter(item => item.value !== 'timetable' && (item.result !== 'internship' || props.canViewInternshipPlans)));
const personnelResources = resources.filter(({ value }) => value === 'student' || value === 'teacher');
const personnelProtection = '同步跳过管理员，保留已有账号的密码、角色和绑定，以及本次来源中缺失的档案。';
const accountRules = {
  student: '学生同步只维护档案，学生账号可在用户管理中开通。',
  teacher: '新增教职工时按工号创建教师账号。教职工类别为“离职教职工”或教务已明确标记离职时，该工号的教师档案和对应教师账号均停用。已有档案缺少账号时，按完整工号同步可补建。',
};
const activeStatuses = ['queued', 'fetching', 'applying', 'retry_wait'];
const statusNames = {
  queued: '等待执行', fetching: '拉取中', applying: '写入中', retry_wait: '等待自动重试',
  completed: '同步完成', completed_with_errors: '完成但有失败项', failed: '任务失败', cancelled: '已取消',
  staged: '已暂存', pending: '待处理', created: '已新增', updated: '已更新', unchanged: '无变化', skipped: '已跳过',
};
const countFields = [
  ['received_count', '已接收'], ['distinct_count', '不同编号'], ['duplicate_count', '重复编号'],
  ['created_count', '新增'], ['updated_count', '更新'], ['unchanged_count', '无变化'],
  ['skipped_count', '跳过'], ['failed_count', '失败'],
];
const editableFields = ['base_url', 'page_size', 'student_policy', 'interval_seconds', 'enabled', 'diagnostics_enabled'];
const emptyPage = () => ({ page: 1, page_size: 20, total: 0 });
const defaultForm = () => ({
  base_url: '', app_id: '', app_key: '', page_size: 100, student_policy: 'active_new',
  interval_seconds: 1, enabled: false, diagnostics_enabled: true,
});
const initialState = () => ({
  tab: props.canViewInternshipPlans ? 'inbox' : 'jobs', settings: null, form: defaultForm(),
  settingsVisible: false, refreshing: false, loadingSettings: false, loadingJobs: false,
  schedule: null, scheduleEnabled: false, loadingSchedule: false, scheduleError: '', scheduleNotice: '',
  loadingDetail: false, loadingItems: false, busy: '', error: '', notice: '', jobsError: '', detailError: '',
  jobs: [], latestJob: null, jobsPage: emptyPage(), activeCount: null, selectedJob: null, items: [], itemsPage: emptyPage(), itemStatus: '',
  probes: {}, lastRefreshed: '', filterForm: { resource: 'student', number: '', name: '', mobile: '' }, filteredProbe: null, filterError: '',
  term: { xn: '', xq: '' }, sourceTerm: null, sourceStudent: '', sourceRows: [], sourcePage: emptyPage(), sourceLoading: false, sourceError: '',
});
const state = reactive(initialState());
const planInbox = ref(null);
const manualSync = ref(null);
const jobList = ref(null);
const jobDetail = ref(null);
const pageVisible = ref(typeof document === 'undefined' || document.visibilityState === 'visible');
let generation = 0;
let disposed = false;
let controller = new AbortController();
let pollTimer = null;
let polling = false;
let jobsSequence = 0;
let detailSequence = 0;
let itemsSequence = 0;
let scheduleSequence = 0;
let scheduleEditVersion = 0;
let filteredSequence = 0;
let sourceSequence = 0;
const requestIds = new Map();

const dirty = computed(() => Boolean(state.settings) && (
  editableFields.some(key => state.form[key] !== state.settings[key])
  || Boolean(state.form.app_id || state.form.app_key)
));
const hasActiveJob = computed(() => state.activeCount !== null
  ? state.activeCount > 0
  : state.jobs.some(isActive) || isActive(state.selectedJob));
const pendingRequest = computed(() => state.busy !== '' || state.loadingSettings);
const scheduleDirty = computed(() => Boolean(state.schedule) && state.scheduleEnabled !== state.schedule.enabled);
const scheduleNeedsTakeover = computed(() => state.schedule?.enabled === false
  && (state.schedule.blocked_code === 'actor_revoked'
    || (state.schedule.owner?.configured && state.schedule.owner.active === false)));
const scheduleEnableBlockedReason = computed(() => {
  if (!state.settings) return '请先读取连接配置。';
  if (dirty.value) return '连接配置有未保存的修改，请先保存配置。';
  if (!state.settings.ready || !state.settings.enabled) return state.settings.blocked_reason || '请先完成连接配置并启用同步。';
  if (scheduleNeedsTakeover.value) return '';
  return state.schedule?.blocked_reason || '';
});
const canSaveSchedule = computed(() => Boolean(state.schedule) && scheduleDirty.value && !pendingRequest.value
  && !state.loadingSchedule && (!state.scheduleEnabled || !scheduleEnableBlockedReason.value));
const scheduleStatus = computed(() => {
  if (!state.schedule) return '定时设置未读取';
  if (!state.schedule.enabled) return '已停用';
  return state.schedule.blocked_reason ? '已启用，等待解除阻塞' : '已启用';
});
const canRun = computed(() => Boolean(state.settings?.ready && state.settings?.enabled) && !dirty.value && !pendingRequest.value);
const gatewayHost = computed(() => {
  if (!state.settings) return state.loadingSettings ? '读取中' : '配置未读取';
  if (!state.settings.base_url) return '未配置';
  try { return new URL(state.settings.base_url).host; }
  catch { return '地址无效'; }
});
const latestSyncTime = computed(() => {
  const job = state.latestJob;
  const time = job?.finished_at || job?.started_at || job?.created_at;
  return time ? scheduleTime(time) : '';
});
const latestSyncStatus = computed(() => {
  if (state.latestJob) return statusLabel(state.latestJob.status);
  if (state.loadingJobs) return '读取中';
  return state.jobsError ? '读取失败' : '暂无同步记录';
});
const filteredFilters = computed(() => Object.fromEntries([
  [state.filterForm.resource === 'student' ? 'xh' : 'jzgh', state.filterForm.number.trim()],
  ['xm', state.filterForm.name.trim()], ['sjhm', state.filterForm.mobile.trim()],
].filter(([, value]) => value)));
const hasFilteredConditions = computed(() => Object.keys(filteredFilters.value).length > 0);
const canStartFiltered = computed(() => canRun.value && !hasActiveJob.value && hasFilteredConditions.value
  && state.filteredProbe?.recordCount > 0 && state.filteredProbe.configRevision === state.settings.revision);
const validTerm = computed(() => {
  const years = /^(\d{4})-(\d{4})$/.exec(state.term.xn);
  return Boolean(years && Number(years[1]) + 1 === Number(years[2]) && ['1', '2'].includes(state.term.xq));
});
const canStartTimetable = computed(() => canRun.value && !hasActiveJob.value && validTerm.value
  && state.probes.timetable?.success && state.probes.timetable.record_count > 0);
const runBlockedReason = computed(() => {
  if (!state.settings) return '请先读取并保存同步配置。';
  if (dirty.value) return '配置有未保存的修改，请保存后继续。';
  if (!state.settings.ready || !state.settings.enabled) return state.settings.blocked_reason || '请完成配置并启用同步。';
  if (pendingRequest.value) return '正在处理操作，请稍候。';
  return '';
});
const nextStep = computed(() => {
  if (!state.settings?.ready || !state.settings.enabled || dirty.value) return '连接配置';
  if (hasActiveJob.value) return '查看任务进度';
  if (state.selectedJob?.status === 'completed_with_errors' || state.selectedJob?.status === 'failed') return '核对错误原因并重试';
  if (state.selectedJob?.status === 'cancelled') return '同步已取消';
  if (state.selectedJob?.status === 'completed') return state.settings.diagnostics_enabled && state.selectedJob.scope !== 'filtered' ? '核对结果并确认联调' : '查看同步结果';
  return '检查连接并发起同步';
});
const canValidate = computed(() => state.selectedJob?.status === 'completed'
  && state.selectedJob.scope !== 'filtered'
  && Number(state.selectedJob.failed_count) === 0 && state.settings?.diagnostics_enabled
  && Number(state.selectedJob.config_revision) === Number(state.settings.revision)
  && state.activeCount === 0 && !hasActiveJob.value && !state.loadingJobs && !state.jobsError && !dirty.value && !pendingRequest.value);
const writingPhase = computed(() => state.selectedJob?.phase === 'apply' || state.selectedJob?.status === 'applying');
const progress = computed(() => {
  const job = state.selectedJob;
  if (!job) return null;
  if (['stage_wait', 'verify'].includes(job.phase)) return null;
  const denominator = Number(writingPhase.value ? job.distinct_count : job.remote_total);
  if (!denominator) return null;
  const processed = ['created_count', 'updated_count', 'unchanged_count', 'skipped_count', 'failed_count']
    .reduce((sum, key) => sum + Number(job[key] || 0), 0);
  return Math.min(100, Math.round(100 * (writingPhase.value ? processed : Number(job.received_count || 0)) / denominator));
});

function isActive(job) { return activeStatuses.includes(job?.status); }
function isScheduledJob(job) { return String(job?.request_id || '').startsWith('daily.'); }
function termLabel(term) { return `${term.xn} 学年第 ${term.xq} 学期`; }
function jobScopeLabel(job) {
  if (job?.term) return termLabel(job.term);
  return isScheduledJob(job) ? '定时 · 全量' : (job?.scope === 'filtered' ? '按条件' : '全量');
}
function retryLabel(job) { return job.scope === 'filtered' ? '按原条件重新拉取' : '重新拉取'; }
function phaseLabel(value) { return { fetch: '拉取', fetching: '拉取', stage_wait: '等待后台处理', verify: '校验', apply: '写入', applying: '写入' }[value] || value || '—'; }
function scheduleTime(value) {
  if (!value) return '—';
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}
function resourceInfo(value) { return resources.find(item => item.value === value); }
function resourceLabel(value) { return resourceInfo(value)?.label || '未知资源'; }
function canOpenResult(resource) {
  if (resource?.result === 'classManage') return props.canViewClasses;
  if (resource?.result === 'eduData') return props.canViewOfferings;
  return resource?.result === 'internship' && props.canViewInternshipPlans;
}
const selectedResource = computed(() => resourceInfo(state.selectedJob?.resource_type));
function statusLabel(value) { return statusNames[value] || value || '—'; }
function statusType(value) {
  if (['failed', 'completed_with_errors'].includes(value)) return 'danger';
  if (value === 'completed') return 'success';
  if (['retry_wait', 'skipped'].includes(value)) return 'warning';
  return 'info';
}
function numberText(value) { return value === null || value === undefined ? '—' : Number(value).toLocaleString('zh-CN'); }
function matchCountText(probe) { return probe.total === null ? `至少匹配 ${numberText(probe.recordCount)}` : `匹配 ${numberText(probe.total)}`; }
function isCurrent(token) { return !disposed && token === generation; }
function showError(error, key = 'error') { state[key] = error?.message || '请求失败，请稍后重试。'; }
function api(path, body, token = generation) {
  return request(`/education-sync/${path}`, {
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    signal: controller.signal, isCurrent: () => isCurrent(token),
  });
}
function savedSettingsForm(settings) {
  const form = defaultForm();
  if (settings) Object.assign(form, Object.fromEntries(editableFields.map(key => [key, settings[key]])));
  return form;
}
function applySettings(settings) {
  state.settings = settings;
  state.form = savedSettingsForm(settings);
  state.probes = {};
  state.filteredProbe = null;
  filteredSequence++;
}

function resetSettingsDraft() {
  state.form = savedSettingsForm(state.settings);
  state.error = '';
}

function applySchedule(schedule) {
  state.schedule = schedule;
  state.scheduleEnabled = schedule.enabled;
}
function pagination(data, page) { return { ...emptyPage(), ...(data || {}), page }; }

async function loadSettings() {
  if (state.loadingSettings || state.busy) return;
  const token = generation;
  state.loadingSettings = true;
  state.error = '';
  try {
    const settings = await api('settings', undefined, token);
    if (isCurrent(token)) applySettings(settings);
  } catch (error) {
    if (isCurrent(token)) showError(error);
  } finally {
    if (isCurrent(token)) state.loadingSettings = false;
  }
}

async function reloadSettings() {
  const token = generation;
  if (dirty.value) {
    try { await ElMessageBox.confirm('重新读取会放弃尚未保存的配置修改。', '重新读取配置', { confirmButtonText: '放弃修改并读取', cancelButtonText: '返回' }); }
    catch { return; }
  }
  if (isCurrent(token)) await Promise.all([loadSettings(), loadSchedule(true)]);
}

async function refreshWorkspace() {
  const token = generation;
  state.refreshing = true;
  try {
    await Promise.all([
      loadJobs(1),
      !state.settings && loadSettings(),
      state.tab === 'jobs' ? loadSchedule(true) : planInbox.value?.refresh(),
    ]);
  } finally {
    if (isCurrent(token)) state.refreshing = false;
  }
}

async function loadSchedule(quiet = false) {
  if (state.loadingSchedule || state.busy === 'schedule' || (quiet && scheduleDirty.value)) return;
  const token = generation;
  const sequence = ++scheduleSequence;
  const editVersion = scheduleEditVersion;
  state.loadingSchedule = !quiet;
  if (!quiet) state.scheduleError = '';
  try {
    const data = await api('schedule', undefined, token);
    if (!isCurrent(token) || sequence !== scheduleSequence || editVersion !== scheduleEditVersion) return;
    applySchedule(data.schedule);
    state.scheduleError = '';
  } catch (error) {
    if (isCurrent(token) && sequence === scheduleSequence) showError(error, 'scheduleError');
  } finally {
    if (isCurrent(token) && sequence === scheduleSequence) state.loadingSchedule = false;
  }
}

async function reloadSchedule() {
  if (pendingRequest.value || state.loadingSchedule) return;
  const token = generation;
  if (scheduleDirty.value) {
    try { await ElMessageBox.confirm('重新读取会放弃尚未保存的定时设置修改。', '重新读取定时设置', { confirmButtonText: '放弃修改并读取', cancelButtonText: '返回' }); }
    catch { return; }
  }
  if (isCurrent(token)) await loadSchedule();
}

function scheduleEdited() {
  scheduleEditVersion++;
  state.scheduleNotice = '';
}

async function saveSchedule() {
  if (!canSaveSchedule.value) return;
  const token = generation;
  scheduleSequence++;
  state.busy = 'schedule';
  state.scheduleError = '';
  state.scheduleNotice = '';
  try {
    const data = await api('schedule', { revision: Number(state.schedule.revision), enabled: state.scheduleEnabled }, token);
    if (!isCurrent(token)) return;
    applySchedule(data.schedule);
    state.scheduleNotice = data.schedule.enabled
      ? '定时设置已保存，每日北京时间 03:00 依次同步教职工、行政班、教学班和学生。'
      : '每日自动同步已停用，定时任务将停止继续执行；手动任务需在任务记录中自行取消。';
  } catch (error) {
    if (isCurrent(token)) showError(error, 'scheduleError');
  } finally {
    if (isCurrent(token)) { state.busy = ''; schedulePoll(); }
  }
}

function validateForm() {
  const form = state.form;
  const url = form.base_url.trim();
  if (url) {
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('网关基础地址格式不正确。'); }
    const internal = parsed.protocol === 'http:' && url.replace(/\/$/, '') === state.settings.http_origin;
    if ((!internal && parsed.protocol !== 'https:') || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error('请填写 HTTPS 基础地址或本校获准的内网 HTTP 地址，不含账号、密码、查询参数或片段。');
    }
  }
  if (!Number.isInteger(form.page_size) || form.page_size < 10 || form.page_size > 500) throw new Error('每页条数须为 10–500 的整数。');
  if (!Number.isInteger(form.interval_seconds) || form.interval_seconds < 1 || form.interval_seconds > 60) throw new Error('请求间隔须为 1–60 秒的整数。');
  for (const key of ['app_id', 'app_key']) {
    if (form[key] && (/[\s\x00-\x1f\x7f]/.test(form[key]) || new TextEncoder().encode(form[key]).length > 512)) {
      throw new Error('应用编号和密钥不允许空白或控制字符，长度最多 512 字节。');
    }
  }
  if (form.enabled && (!url || !(form.app_id && form.app_id !== '******' || state.settings.app_id_configured)
    || !(form.app_key && form.app_key !== '******' || state.settings.app_key_configured))) {
    throw new Error('启用时必须填写获准的网关基础地址，并保存完整的应用编号和密钥。');
  }
}

async function saveSettings() {
  if (pendingRequest.value || !state.settings) return;
  await mutate('save', async token => {
    validateForm();
    const body = { ...Object.fromEntries(editableFields.map(key => [key, state.form[key]])), revision: Number(state.settings.revision) };
    body.base_url = body.base_url.trim();
    for (const key of ['app_id', 'app_key']) {
      if (state.form[key] && state.form[key] !== '******') body[key] = state.form[key];
    }
    const settings = await api('save-settings', body, token);
    if (!isCurrent(token)) return;
    applySettings(settings);
    state.notice = '配置已保存。地址、凭据或范围变更后，已有任务不能继续使用旧配置。';
    state.settingsVisible = false;
    await loadSchedule(true);
  });
}

async function clearCredentials() {
  if (pendingRequest.value || !state.settings) return;
  const token = generation;
  try {
    await ElMessageBox.confirm('此操作立即停用同步，并清空已保存的应用编号和密钥。未保存的表单修改不会写入。', '清空同步凭据', {
      type: 'warning', confirmButtonText: '停用并清空', cancelButtonText: '返回',
    });
  } catch { return; }
  if (!isCurrent(token)) return;
  await mutate('clear', async current => {
    const settings = await api('save-settings', { revision: Number(state.settings.revision), enabled: false, clear_credentials: true }, current);
    if (isCurrent(current)) {
      applySettings(settings);
      state.notice = '同步已停用，应用编号和密钥已清空。';
      await loadSchedule(true);
    }
  });
}

async function mutate(name, action) {
  if (pendingRequest.value) return;
  const token = generation;
  state.busy = name;
  state.error = '';
  state.notice = '';
  try { await action(token); }
  catch (error) { if (isCurrent(token)) showError(error); }
  finally { if (isCurrent(token)) { state.busy = ''; schedulePoll(); } }
}

async function probe(resource) {
  if (!canRun.value || hasActiveJob.value || (resource === 'timetable' && !validTerm.value)) return;
  const filters = resource === 'timetable' ? { ...state.term } : undefined;
  const revision = state.settings.revision;
  const current = token => isCurrent(token) && revision === state.settings?.revision
    && (!filters || (filters.xn === state.term.xn && filters.xq === state.term.xq));
  await mutate(`probe:${resource}`, async token => {
    delete state.probes[resource];
    try {
      const data = await api('probe', { resource, filters }, token);
      if (current(token)) state.probes[resource] = data;
    } catch (error) {
      if (!current(token)) return;
      state.probes[resource] = { success: false, message: error.message, diagnostics: safeProbeDiagnostics(error.payload?.data?.diagnostics) };
      throw error;
    }
  });
}

function resetSources() {
  sourceSequence++;
  state.sourceLoading = false;
  state.sourceError = '';
  state.sourceRows = [];
  state.sourcePage = emptyPage();
}

function openSources(term) {
  state.sourceTerm = { ...term };
  state.sourceStudent = '';
  loadSources();
}

async function loadSources(page = 1) {
  if (!state.sourceTerm) return;
  const token = generation;
  const sequence = ++sourceSequence;
  state.sourceLoading = true;
  state.sourceRows = [];
  state.sourceError = '';
  try {
    const data = await api('timetable', { filters: state.sourceTerm, xh: state.sourceStudent.trim(), page, page_size: state.sourcePage.page_size }, token);
    if (!isCurrent(token) || sequence !== sourceSequence) return;
    state.sourceRows = data.items;
    state.sourcePage = pagination(data.pagination, page);
  } catch (error) {
    if (isCurrent(token) && sequence === sourceSequence) showError(error, 'sourceError');
  } finally {
    if (isCurrent(token) && sequence === sourceSequence) state.sourceLoading = false;
  }
}

async function probeFiltered() {
  if (!canRun.value || hasActiveJob.value || !hasFilteredConditions.value) return;
  const resource = state.filterForm.resource;
  const filters = { ...filteredFilters.value };
  const configRevision = state.settings.revision;
  const sequence = ++filteredSequence;
  state.filteredProbe = null;
  state.filterError = '';
  await mutate('probe:filtered', async token => {
    try {
      const data = await api('probe', { resource, filters }, token);
      if (!isCurrent(token) || sequence !== filteredSequence) return;
      if (data.scope !== 'filtered') throw new Error('后端尚未支持按条件同步，请更新并重启后端后重新检查。');
      state.filteredProbe = { total: data.pagination.total, recordCount: data.record_count, configRevision };
    } catch (error) {
      if (isCurrent(token) && sequence === filteredSequence) showError(error, 'filterError');
    }
  });
}

async function startFiltered() {
  if (!canStartFiltered.value) return;
  const token = generation;
  const resource = state.filterForm.resource;
  const filters = { ...filteredFilters.value };
  const checked = state.filteredProbe;
  const sequence = filteredSequence;
  try {
    await ElMessageBox.confirm(`当前条件${matchCountText(checked)} 条${resourceLabel(resource)}记录，实际数量以重新拉取的结果为准。${accountRules[resource]}${personnelProtection}`, '按条件同步', {
      confirmButtonText: '按条件同步', cancelButtonText: '返回', type: 'warning',
    });
  } catch { return; }
  if (!isCurrent(token) || sequence !== filteredSequence || state.filteredProbe !== checked || !canStartFiltered.value) return;
  await mutate('start:filtered', async current => {
    const submissionKey = `start:filtered:${sequence}:${checked.configRevision}`;
    const data = await api('start', { resource, filters, request_id: requestId(submissionKey) }, current);
    if (!isCurrent(current)) return;
    requestIds.delete(submissionKey);
    state.filteredProbe = null;
    state.notice = '按条件同步任务已提交，将按本次条件拉取、进入页面队列并写入档案；实际匹配数量请查看任务结果。';
    await loadJobs(1);
    if (isCurrent(current)) await selectJob(data.job);
  });
}

const probeDiagnosticLabels = { page_num: '请求页码', page_size: '请求每页条数', stage: '执行阶段', error: '错误分类', exception_type: '异常类型', exception_file: '代码文件', exception_line: '行号', redis_extension_loaded: 'PHP Redis 扩展（1为已加载）', curl_errno: 'HTTP 传输错误码', http_status: 'HTTP 状态', business_code: '业务码', remote_current: '返回页码', remote_size: '返回每页条数', remote_total: '返回总量', remote_pages: '返回页数', sqlstate: 'SQLSTATE', driver_code: '数据库错误码' };
function safeProbeDiagnostics(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.keys(probeDiagnosticLabels).filter(key => (typeof value[key] === 'number' && Number.isFinite(value[key])) || (typeof value[key] === 'string' && /^[a-zA-Z0-9_.:\\-]{1,200}$/.test(value[key]))).map(key => [key, value[key]]));
}

function requestId(key) {
  if (!requestIds.has(key)) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    requestIds.set(key, Array.from(bytes, value => value.toString(16).padStart(2, '0')).join(''));
  }
  return requestIds.get(key);
}

async function openManualSync() {
  if (!canRun.value) {
    state.settingsVisible = true;
    return;
  }
  if (state.tab === 'inbox' && !hasActiveJob.value) {
    await startJob('execution_plan_course');
    return;
  }
  state.tab = 'jobs';
  await nextTick();
  (hasActiveJob.value ? jobList.value : manualSync.value)?.scrollIntoView({ block: 'start' });
}

async function startJob(resource, previousJob = null) {
  if (!canRun.value || hasActiveJob.value) return;
  const timetable = resource === 'timetable';
  if (timetable && !previousJob && !canStartTimetable.value) return;
  const checked = state.probes.timetable;
  const filters = timetable ? { ...(previousJob?.term || state.term) } : undefined;
  const token = generation;
  const filteredRetry = previousJob?.scope === 'filtered';
  const action = previousJob ? (filteredRetry ? '按原条件重新拉取' : '重新完整拉取') : `同步${resourceLabel(resource)}`;
  const termText = timetable ? `${termLabel(filters)}${previousJob ? '' : '，接口报告 ' + numberText(checked.pagination.total) + ' 条'}。仅写入课表来源记录。` : '';
  const description = termText + (resourceInfo(resource)?.description || '');
  const protection = accountRules[resource] ? `${accountRules[resource]}${personnelProtection}` : '';
  const retryDescription = previousJob
    ? (filteredRetry ? '将按原任务条件从第一页重新拉取，实际匹配数量以新任务为准。' : '将从第一页重新完整拉取。')
    : '';
  try {
    await ElMessageBox.confirm(description + protection + retryDescription, action, {
      confirmButtonText: action, cancelButtonText: '返回', type: 'warning',
    });
  } catch { return; }
  if (!isCurrent(token) || !canRun.value || hasActiveJob.value) return;
  if (timetable && !previousJob && (!canStartTimetable.value || checked !== state.probes.timetable)) return;
  const key = previousJob ? `retry:${previousJob.id}` : `start:${resource}`;
  await mutate(key, async current => {
    const submissionKey = `${key}:${state.settings.revision}${filters ? ':' + termLabel(filters) : ''}`;
    const data = await api(previousJob ? 'retry' : 'start', {
      ...(previousJob ? { job_id: previousJob.id } : { resource, filters }), request_id: requestId(submissionKey),
    }, current);
    if (!isCurrent(current)) return;
    requestIds.delete(submissionKey);
    if (timetable) delete state.probes.timetable;
    state.tab = 'jobs';
    state.notice = `${filteredRetry ? '按原条件重新拉取的' : ''}任务已提交。请在任务记录中查看拉取、校验和写入状态，完成后核对结果。`;
    await loadJobs(1);
    if (isCurrent(current)) await selectJob(data.job);
  });
}

async function cancelJob(job) {
  if (pendingRequest.value || !isActive(job)) return;
  const token = generation;
  try {
    await ElMessageBox.confirm(`取消后停止后续处理，已写入的记录会保留。${accountRules[job.resource_type] ? '已开通的账号也会保留。' : ''}`, '取消同步任务', { confirmButtonText: '取消任务', cancelButtonText: '继续执行', type: 'warning' });
  } catch { return; }
  if (!isCurrent(token)) return;
  await mutate(`cancel:${job.id}`, async current => {
    const data = await api('cancel', { job_id: job.id }, current);
    if (!isCurrent(current)) return;
    if (state.selectedJob?.id === job.id) state.selectedJob = data.job;
    state.notice = '已提交取消，请核对任务的最终状态。';
    await loadJobs(state.jobsPage.page);
  });
}

async function confirmValidated() {
  if (!canValidate.value) return;
  const token = generation;
  const jobId = state.selectedJob.id;
  try {
    await ElMessageBox.confirm(`请确认已在部署服务器核对任务 #${jobId} 的总量、重复编号、变更计数${accountRules[state.selectedJob.resource_type] ? '和管理员跳过情况' : ''}，并重跑核对幂等。所有同步任务结束后才可关闭诊断，常规任务及异常日志继续保留。连接检查通过不能代替完整联调。`, '确认服务器联调并关闭诊断', {
      confirmButtonText: '已核对，关闭诊断', cancelButtonText: '尚未完成核对', type: 'warning',
    });
  } catch { return; }
  if (!isCurrent(token) || !canValidate.value || state.selectedJob.id !== jobId) return;
  await mutate('validate', async current => {
    await loadJobs(1, true);
    if (!isCurrent(current)) return;
    if (state.jobsError || state.activeCount === null) throw new Error('无法确认当前任务状态，请刷新任务记录后重试。');
    if (hasActiveJob.value) throw new Error('仍有同步任务运行，请等待所有任务结束后再确认联调。');
    const settings = await api('confirm-validated', { job_id: jobId, revision: Number(state.settings.revision) }, current);
    if (isCurrent(current)) { applySettings(settings); state.notice = '已记录管理员确认并关闭诊断日志，常规任务和异常日志继续保留。'; }
  });
}

async function loadJobs(page = state.jobsPage.page, quiet = false) {
  const token = generation;
  const sequence = ++jobsSequence;
  state.loadingJobs = !quiet;
  state.jobsError = '';
  try {
    const data = await api(`jobs?${new URLSearchParams(jobOrder.listSort)}&page=${page}&page_size=${state.jobsPage.page_size}`, undefined, token);
    if (!isCurrent(token) || sequence !== jobsSequence) return;
    state.jobs = data.items || [];
    if (page === 1) state.latestJob = state.jobs[0] || null;
    state.jobsPage = pagination(data.pagination, page);
    state.activeCount = Number.isInteger(data.active_count) && data.active_count >= 0 ? data.active_count : null;
    state.lastRefreshed = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  } catch (error) {
    if (isCurrent(token) && sequence === jobsSequence) {
      state.activeCount = null;
      showError(error, 'jobsError');
    }
  } finally {
    if (isCurrent(token) && sequence === jobsSequence) { state.loadingJobs = false; schedulePoll(); }
  }
}

async function selectJob(job) {
  if (!job) return;
  state.selectedJob = job;
  state.items = [];
  state.itemsPage = emptyPage();
  state.itemStatus = '';
  itemsSequence++;
  await nextTick();
  jobDetail.value?.scrollIntoView({ block: 'start' });
  await loadDetail();
}

async function loadDetail(quiet = false) {
  if (!state.selectedJob) return;
  const token = generation;
  const sequence = ++detailSequence;
  const itemsVersion = itemsSequence;
  const jobId = state.selectedJob.id;
  state.loadingDetail = !quiet;
  state.detailError = '';
  try {
    const data = await api(`detail?job_id=${jobId}`, undefined, token);
    if (!isCurrent(token) || sequence !== detailSequence || jobId !== state.selectedJob?.id) return;
    state.selectedJob = data.job;
    if (itemsVersion === itemsSequence) await loadItems(state.itemsPage.page, quiet);
  } catch (error) {
    if (isCurrent(token) && sequence === detailSequence) showError(error, 'detailError');
  } finally {
    if (isCurrent(token) && sequence === detailSequence) state.loadingDetail = false;
  }
}

async function loadItems(page = 1, quiet = false) {
  if (!state.selectedJob) return;
  const token = generation;
  const sequence = ++itemsSequence;
  const jobId = state.selectedJob.id;
  state.loadingItems = !quiet;
  if (!quiet) state.items = [];
  state.detailError = '';
  try {
    const query = new URLSearchParams({ ...itemOrder.listSort, job_id: String(jobId), page: String(page), page_size: String(state.itemsPage.page_size), status: state.itemStatus });
    const data = await api(`items?${query}`, undefined, token);
    if (!isCurrent(token) || sequence !== itemsSequence || jobId !== state.selectedJob?.id) return;
    state.items = data.items || [];
    state.itemsPage = pagination(data.pagination, page);
  } catch (error) {
    if (isCurrent(token) && sequence === itemsSequence) showError(error, 'detailError');
  } finally {
    if (isCurrent(token) && sequence === itemsSequence) state.loadingItems = false;
  }
}

function stopPoll() { window.clearTimeout(pollTimer); pollTimer = null; }
function schedulePoll() {
  stopPoll();
  if (disposed || polling || !props.active || !pageVisible.value || (!hasActiveJob.value && !state.schedule?.enabled)) return;
  const token = generation;
  pollTimer = window.setTimeout(async () => {
    if (!isCurrent(token)) return;
    polling = true;
    try {
      await Promise.all([loadJobs(state.tab === 'inbox' ? 1 : state.jobsPage.page, true), loadSchedule(true)]);
      if (isCurrent(token) && props.active && pageVisible.value && state.tab === 'jobs' && state.selectedJob) await loadDetail(true);
    } finally {
      if (isCurrent(token)) { polling = false; schedulePoll(); }
    }
  }, hasActiveJob.value ? 5000 : 30000);
}
function visibilityChanged() { pageVisible.value = document.visibilityState === 'visible'; schedulePoll(); }
watch(() => [props.active, state.tab, hasActiveJob.value, state.schedule?.enabled], schedulePoll);
watch(() => props.canViewInternshipPlans, allowed => {
  if (!allowed && state.tab === 'inbox') state.tab = 'jobs';
});
watch(() => state.tab, tab => {
  if (tab === 'inbox') planInbox.value?.refresh();
});
watch(() => [state.filterForm.resource, state.filterForm.number, state.filterForm.name, state.filterForm.mobile], () => {
  filteredSequence++;
  state.filteredProbe = null;
  state.filterError = '';
}, { flush: 'sync' });
watch(() => [state.term.xn, state.term.xq], () => { delete state.probes.timetable; }, { flush: 'sync' });
watch(() => state.sourceStudent, resetSources, { flush: 'sync' });
watch(() => props.sessionKey, async () => {
  generation++;
  controller.abort();
  controller = new AbortController();
  stopPoll();
  polling = false;
  jobsSequence++;
  detailSequence++;
  itemsSequence++;
  scheduleSequence++;
  scheduleEditVersion++;
  filteredSequence++;
  requestIds.clear();
  Object.assign(state, initialState());
  if (!props.sessionKey) return;
  await Promise.all([loadSettings(), loadSchedule(), loadJobs(1)]);
}, { immediate: true });
watch(() => props.jobRequest, async request => {
  if (!request || request.sessionKey !== props.sessionKey) return;
  state.tab = 'jobs';
  await nextTick();
  if (request !== props.jobRequest || request.sessionKey !== props.sessionKey) return;
  if (request.job) await selectJob(request.job);
  else manualSync.value?.scrollIntoView({ block: 'start' });
}, { immediate: true });
onMounted(() => document.addEventListener('visibilitychange', visibilityChanged));
onBeforeUnmount(() => {
  disposed = true;
  generation++;
  controller.abort();
  stopPoll();
  requestIds.clear();
  state.form.app_id = '';
  state.form.app_key = '';
  document.removeEventListener('visibilitychange', visibilityChanged);
});
</script>

<template>
  <section class="education-data-sync" aria-label="教务同步">
    <EducationSyncToolbar
      title="教务数据同步"
      :description="state.tab === 'inbox' ? '接收执行计划课程，核对组织映射与本地实习计划差异。' : '从学校网关同步教务数据，查看任务进度和写入结果。'"
      :hint="state.tab === 'inbox' ? planInbox?.hint : undefined"
      :view-key="state.tab === 'inbox' ? (planInbox?.tab || 'pending') : state.tab"
      :gateway="gatewayHost"
      :synced-at="latestSyncTime"
      :status="state.latestJob?.status"
      :status-label="latestSyncStatus"
    >
      <el-button :icon="Settings" @click="state.settingsVisible = true">同步配置</el-button>
      <el-button :icon="RefreshCw" :loading="state.refreshing" @click="refreshWorkspace">刷新</el-button>
      <el-button type="primary" :icon="Download" :disabled="pendingRequest" :loading="state.busy === 'start:execution_plan_course'" @click="openManualSync">主动同步</el-button>
    </EducationSyncToolbar>
    <el-alert v-if="state.error && !state.settingsVisible" :title="state.error" type="error" :closable="false" show-icon />
    <el-alert v-if="state.notice && !state.settingsVisible" :title="state.notice" type="success" :closable="false" />

    <el-tabs v-model="state.tab" class="sync-tabs">
      <el-tab-pane v-if="canViewInternshipPlans" label="计划接收箱" name="inbox" class="sync-inbox-pane" lazy>
        <p v-if="state.settings && (!state.settings.ready || !state.settings.enabled)" class="sync-inbox-notice" role="status">
          {{ runBlockedReason }}<el-button link type="primary" @click="state.settingsVisible = true">同步配置</el-button>
        </p>
        <EducationPlanSyncPanel :key="sessionKey" ref="planInbox" embedded />
      </el-tab-pane>
      <el-tab-pane label="同步任务" name="jobs" class="sync-jobs-pane" lazy>
        <div class="sync-current-step" aria-live="polite">
          <strong>当前步骤：{{ nextStep }}</strong>
          <span v-if="runBlockedReason">{{ runBlockedReason }}</span>
          <span v-else-if="hasActiveJob">等待任务写入完成后核对结果；拉取完成不代表同步成功。</span>
          <span v-else-if="['completed_with_errors', 'failed'].includes(state.selectedJob?.status)">查看任务错误和失败明细；处理原因后重新拉取。</span>
          <span v-else-if="state.selectedJob?.status === 'completed'">核对变更和成功写入的记录。</span>
          <span v-else>检查连接后可发起同步，完成后查看任务结果。</span>
          <el-button v-if="!state.settings?.ready || !state.settings?.enabled || dirty" link type="primary" @click="state.settingsVisible = true">打开连接配置</el-button>
        </div>
        <section class="sync-section sync-schedule" aria-label="每日自动同步" :aria-busy="state.loadingSchedule || state.busy === 'schedule'">
          <div class="sync-section-heading">
            <div><h3>每日自动同步</h3><span>每日北京时间 03:00 依次同步教职工、行政班、教学班和学生。</span></div>
            <el-button :icon="RefreshCw" :loading="state.loadingSchedule" :disabled="pendingRequest || state.loadingSchedule" @click="reloadSchedule">重新读取定时设置</el-button>
          </div>
          <el-alert v-if="state.scheduleError" :title="state.scheduleError" type="error" :closable="false" show-icon />
          <el-alert v-if="state.scheduleNotice" :title="state.scheduleNotice" type="success" :closable="false" />
          <div class="sync-schedule-fields">
            <label class="sync-schedule-toggle">
              <FormFieldLabel :required="true" help="仅对当前学校生效；切换后须保存定时设置。">自动同步开关</FormFieldLabel>
              <el-switch v-model="state.scheduleEnabled" :disabled="pendingRequest || state.loadingSchedule || !state.schedule || (!state.scheduleEnabled && Boolean(scheduleEnableBlockedReason))" active-text="启用" inactive-text="停用" @change="scheduleEdited" />
            </label>
            <dl class="sync-schedule-meta" aria-live="polite">
              <div><dt>已保存状态</dt><dd>{{ scheduleStatus }}</dd></div>
              <div><dt>下次执行（北京时间）</dt><dd>{{ state.schedule ? (state.schedule.next_run_at ? scheduleTime(state.schedule.next_run_at) : (state.schedule.enabled ? '等待调度' : '未启用')) : '尚未读取' }}</dd></div>
            </dl>
          </div>
          <p v-if="state.schedule?.blocked_reason || scheduleEnableBlockedReason || scheduleNeedsTakeover" class="sync-help sync-schedule-feedback" role="status">
            <span v-if="state.schedule?.blocked_reason">定时阻塞原因：{{ state.schedule.blocked_reason }}</span>
            <span v-if="scheduleEnableBlockedReason && scheduleEnableBlockedReason !== state.schedule?.blocked_reason">开启受限：{{ scheduleEnableBlockedReason }}</span>
            <span v-if="scheduleNeedsTakeover">重新启用并保存后，将由当前管理员接管定时设置。</span>
            <el-button v-if="!state.settings?.ready || !state.settings?.enabled || dirty" link type="primary" @click="state.settingsVisible = true">打开连接配置</el-button>
          </p>
          <p class="sync-help">仅超级管理员和学校管理员维护；每次定时执行前重新校验启用管理员的权限及已保存的连接配置。停用后定时任务将停止继续执行；手动任务需在下方任务记录中自行取消。</p>
          <div class="sync-actions">
            <el-button type="primary" :icon="Save" :disabled="!canSaveSchedule" :loading="state.busy === 'schedule'" @click="saveSchedule">保存定时设置</el-button>
            <span class="sync-help">{{ scheduleDirty ? '定时设置有未保存的修改；下次执行时间仍按已保存设置显示。' : `定时版本 ${state.schedule?.revision ?? '—'}；连接配置版本 ${state.schedule?.source_config_revision ?? '—'}` }}</span>
          </div>
        </section>

        <section ref="manualSync" class="sync-section">
          <div class="sync-section-heading"><div><h3>手动同步</h3><span>按对象检查连接或发起全量同步。</span></div></div>
          <div v-for="resource in availableResources" :key="resource.value" class="sync-resource-row">
            <strong>{{ resource.label }}</strong>
            <span>{{ resource.description }}
              <template v-if="resource.value === 'student'">{{ { active_new: '新增仅在校；已有档案继续同步学籍。', all: '范围为全部历史学生。', existing: '仅更新已有学生档案。' }[state.settings?.student_policy] }}</template>
              <template v-if="accountRules[resource.value]">{{ accountRules[resource.value] }}</template>
              <el-button v-if="resource.classModule" type="primary" link @click="emit('open-result', resource.classModule)">查看{{ resource.label }}</el-button>
              <el-button v-if="canOpenResult(resource)" type="primary" link @click="emit('open-result', resource.result)">{{ resource.resultLabel }}</el-button>
            </span>
            <RowActionMenu :aria-label="`${resource.label}的操作`">
              <el-button :disabled="!canRun || hasActiveJob" :loading="state.busy === `probe:${resource.value}`" @click="probe(resource.value)">检查连接</el-button>
              <el-button type="primary" :disabled="!canRun || hasActiveJob" :loading="state.busy === `start:${resource.value}`" @click="startJob(resource.value)">同步{{ resource.label }}</el-button>
            </RowActionMenu>
          </div>
          <p class="sync-help">检查连接仅读取第一页，不写入档案。{{ hasActiveJob ? '当前有任务运行，完成或取消后可再次检查或发起。' : runBlockedReason }}</p>
          <div v-for="resource in availableResources.filter(item => state.probes[item.value])" :key="resource.value" class="sync-probe-result" role="status">
            <strong>{{ resource.label }}连接检查：{{ state.probes[resource.value].success ? '通过' : '未通过' }}</strong>
            <template v-if="state.probes[resource.value].success">
            <span>第一页 {{ numberText(state.probes[resource.value].record_count) }} 条</span>
            <span v-if="state.probes[resource.value].pagination.total === null">总量待翻页确认</span>
            <span v-else>远端总量 {{ numberText(state.probes[resource.value].pagination.total) }} 条 / {{ numberText(state.probes[resource.value].pagination.pages) }} 页</span>
            <span>HTTP {{ numberText(state.probes[resource.value].diagnostics?.http_status) }}，业务码 {{ numberText(state.probes[resource.value].diagnostics?.business_code) }}，耗时 {{ numberText(state.probes[resource.value].diagnostics?.duration_ms) }} ms</span>
            </template>
            <template v-else><span v-for="(value, key) in state.probes[resource.value].diagnostics" :key="key">{{ probeDiagnosticLabels[key] }}：{{ value }}</span></template>
            <small>{{ state.probes[resource.value].message || '连接检查通过，可发起同步。' }}</small>
          </div>
        </section>

        <section class="sync-section" aria-label="课表按学期同步">
          <div class="sync-section-heading"><div><h3>课表按学期同步</h3><span>仅手动拉取，保存到课表来源记录，不改动实验实训排课。</span></div></div>
          <el-form class="sync-form" :disabled="state.busy.endsWith(':timetable')" @submit.prevent>
            <label><FormFieldLabel :required="true" help="请用半角短横线连接相邻年份，如 2026-2027。">学年</FormFieldLabel>
              <el-input v-model.trim="state.term.xn" maxlength="9" clearable placeholder="例如 2026-2027" />
            </label>
            <label><FormFieldLabel :required="true" help="每次只拉取所选学期。">学期</FormFieldLabel>
              <el-select v-model="state.term.xq" placeholder="请选择学期">
                <el-option label="第 1 学期" value="1" /><el-option label="第 2 学期" value="2" />
              </el-select>
            </label>
          </el-form>
          <p class="sync-help">{{ resourceInfo('timetable').description }}</p>
          <div v-if="state.probes.timetable?.success" class="sync-probe-result" role="status">
            <strong>{{ termLabel(state.term) }}，接口报告 {{ numberText(state.probes.timetable.pagination.total) }} 条</strong>
            <span>已读取第一页 {{ numberText(state.probes.timetable.record_count) }} 条，未写入课表。</span>
          </div>
          <el-alert v-else-if="state.probes.timetable" :title="state.probes.timetable.message" type="error" :closable="false" />
          <div class="sync-actions">
            <el-button :disabled="!validTerm || !canRun || hasActiveJob" :loading="state.busy === 'probe:timetable'" @click="probe('timetable')">检查课表</el-button>
            <el-button type="primary" :disabled="!canStartTimetable" :loading="state.busy === 'start:timetable'" @click="startJob('timetable')">拉取所选学期课表</el-button>
            <el-button :disabled="!validTerm" @click="openSources(state.term)">查看来源记录</el-button>
            <span class="sync-help" role="status">
              <template v-if="!validTerm">请填写有效学年并选择学期。</template>
              <template v-else-if="runBlockedReason">{{ runBlockedReason }}</template>
              <template v-else-if="hasActiveJob">当前任务结束后可检查课表。</template>
              <template v-else-if="!state.probes.timetable?.success">拉取前请先检查课表。</template>
              <template v-else-if="!state.probes.timetable.record_count">所选学期没有记录，请核对学年学期。</template>
              <template v-else>请核对学期和数量后再拉取。</template>
            </span>
          </div>
        </section>

        <section class="sync-section" aria-label="按条件同步">
          <div class="sync-section-heading"><div><h3>人员按条件同步</h3><span>至少填写一个条件；先检查匹配数量，再发起同步。</span></div></div>
          <p class="sync-help">单人同步请优先填写完整学号或工号。检查仅从服务器读取第一页并显示数量，不写入档案，不展示人员原始资料。</p>
          <el-form class="sync-form" :disabled="state.busy === 'start:filtered'" @submit.prevent>
            <label><FormFieldLabel :required="true" help="切换资源后清空编号和检查结果。">同步对象</FormFieldLabel><el-select v-model="state.filterForm.resource" @change="state.filterForm.number = ''">
              <el-option v-for="resource in personnelResources" :key="resource.value" :value="resource.value" :label="resource.label" />
            </el-select></label>
            <label><FormFieldLabel :required="false" help="单人同步请填写完整编号，最多 80 字；与其他条件至少填写一项。">{{ state.filterForm.resource === 'student' ? '学号' : '工号' }}</FormFieldLabel><el-input v-model="state.filterForm.number" maxlength="80" clearable autocomplete="off" :placeholder="state.filterForm.resource === 'student' ? '请输入完整学号' : '请输入完整工号'" /></label>
            <label><FormFieldLabel :required="false" help="最多 80 字；可能匹配多人，请先检查数量。">姓名</FormFieldLabel><el-input v-model="state.filterForm.name" maxlength="80" clearable autocomplete="off" placeholder="按姓名筛选" /></label>
            <label><FormFieldLabel :required="false" help="按来源登记值填写，最多 40 字。">手机号</FormFieldLabel><el-input v-model="state.filterForm.mobile" maxlength="40" clearable autocomplete="off" placeholder="按手机号筛选" /></label>
          </el-form>
          <el-alert v-if="state.filterError" :title="state.filterError" type="error" :closable="false" show-icon />
          <div v-if="state.filteredProbe" class="sync-probe-result" role="status">
            <strong>{{ matchCountText(state.filteredProbe) }} 条{{ resourceLabel(state.filterForm.resource) }}记录</strong>
            <span>本次检查读取第一页 {{ numberText(state.filteredProbe.recordCount) }} 条，未写入档案。</span>
            <small v-if="state.filteredProbe.total === 0">没有匹配记录；请调整条件后重新检查，当前不能发起同步。</small>
            <small v-else-if="state.filteredProbe.total === 1">当前匹配 1 条；确认条件后可发起按条件同步。检查结果不冻结来源数据，实际数量以任务结果为准。</small>
            <small v-else>当前匹配多条记录，发起后将同步符合条件的全部记录。需要单人同步时请填写完整编号后重新检查；实际数量以任务结果为准。</small>
          </div>
          <p class="sync-help" aria-live="polite">
            <template v-if="runBlockedReason">{{ runBlockedReason }}<el-button v-if="!state.settings?.ready || !state.settings?.enabled || dirty" link type="primary" @click="state.settingsVisible = true">打开连接配置</el-button></template>
            <template v-else-if="hasActiveJob">当前有任务运行；完成或取消后可检查条件并发起同步。</template>
            <template v-else-if="!hasFilteredConditions">当前步骤：填写条件。下一步：点击“按条件检查”，不填写条件不会发起全量同步。</template>
            <template v-else-if="!state.filteredProbe">当前步骤：等待检查。下一步：点击“按条件检查”读取匹配数量。</template>
            <template v-else-if="state.filteredProbe.recordCount > 0">当前步骤：已检查。下一步：核对数量后点击“按条件同步”。</template>
          </p>
          <div class="sync-actions">
            <el-button :disabled="!canRun || hasActiveJob || !hasFilteredConditions" :loading="state.busy === 'probe:filtered'" @click="probeFiltered">按条件检查</el-button>
            <el-button type="primary" :disabled="!canStartFiltered" :loading="state.busy === 'start:filtered'" @click="startFiltered">按条件同步</el-button>
          </div>
        </section>

        <section ref="jobList" class="sync-section">
          <div class="sync-section-heading">
            <div><h3>任务记录</h3><span>{{ state.lastRefreshed ? `最近读取 ${state.lastRefreshed}` : '尚未读取任务' }}{{ hasActiveJob ? '；当前页面可见时每 5 秒刷新' : '' }}</span></div>
            <el-button :icon="RefreshCw" :loading="state.loadingJobs" @click="loadJobs()">刷新任务</el-button>
          </div>
          <el-alert v-if="state.jobsError" :title="state.jobsError" type="error" :closable="false" />
          <el-table v-bind="jobOrder" :data="state.jobs" delete-resource="educationSync.job" @records-deleted="loadJobs(1)" v-loading="state.loadingJobs" size="small" row-key="id" empty-text="尚无同步任务；完成连接配置后可检查接口或发起同步。" width-storage-key="education-data-sync:jobs">
            <el-table-column prop="id" label="任务 ID" width="100" />
            <el-table-column column-key="resource_type" label="资源" min-width="160"><template #default="{ row }"><div>{{ resourceLabel(row.resource_type) }}</div><span class="sync-trigger">{{ jobScopeLabel(row) }}</span></template></el-table-column>
            <el-table-column column-key="status" label="状态" min-width="155"><template #default="{ row }"><el-tag :type="statusType(row.status)" size="small">{{ statusLabel(row.status) }}</el-tag></template></el-table-column>
            <el-table-column column-key="received_count" label="接收 / 远端总量" min-width="150" align="right"><template #default="{ row }">{{ numberText(row.received_count) }} / {{ numberText(row.remote_total) }}</template></el-table-column>
            <el-table-column column-key="failed_count" label="失败" width="75" align="right"><template #default="{ row }">{{ numberText(row.failed_count) }}</template></el-table-column>
            <el-table-column prop="created_at" label="创建时间" min-width="170" />
            <el-table-column row-actions label="操作"><template #default="{ row }">
              <el-button link type="primary" @click="selectJob(row)">查看结果</el-button>
              <el-button v-if="row.term" link type="primary" @click="openSources(row.term)">查看来源记录</el-button>
              <el-button v-if="isActive(row)" link type="danger" :disabled="pendingRequest" @click="cancelJob(row)">取消</el-button>
              <el-button v-else-if="['failed', 'completed_with_errors', 'cancelled'].includes(row.status)" link type="primary" :disabled="!canRun || hasActiveJob" @click="startJob(row.resource_type, row)">{{ retryLabel(row) }}</el-button>
            </template></el-table-column>
          </el-table>
          <ListPagination :current-page="state.jobsPage.page" v-model:page-size="state.jobsPage.page_size" :total="Number(state.jobsPage.total)" layout="total, prev, pager, next" @current-change="page => loadJobs(page)" />
        </section>

        <section v-if="state.selectedJob" ref="jobDetail" class="sync-section" v-loading="state.loadingDetail">
          <div class="sync-section-heading">
            <div><h3>任务 #{{ state.selectedJob.id }} · {{ resourceLabel(state.selectedJob.resource_type) }} · {{ jobScopeLabel(state.selectedJob) }}</h3><span>{{ statusLabel(state.selectedJob.status) }} · {{ state.selectedJob.uuid }}</span></div>
            <div class="sync-actions"><el-button :icon="RefreshCw" @click="loadDetail()">刷新结果</el-button><el-button v-if="canOpenResult(selectedResource)" @click="emit('open-result', selectedResource.result)">{{ selectedResource.resultLabel }}</el-button><el-button v-if="isActive(state.selectedJob)" type="danger" plain :disabled="pendingRequest" @click="cancelJob(state.selectedJob)">取消任务</el-button><el-button v-else-if="['failed', 'completed_with_errors', 'cancelled'].includes(state.selectedJob.status)" :disabled="!canRun || hasActiveJob" :loading="state.busy === `retry:${state.selectedJob.id}`" @click="startJob(state.selectedJob.resource_type, state.selectedJob)">{{ retryLabel(state.selectedJob) }}</el-button></div>
          </div>
          <el-alert v-if="state.detailError" :title="state.detailError" type="error" :closable="false" />
          <div v-if="selectedResource?.classModule" class="sync-actions">
            <el-button @click="emit('open-result', selectedResource.classModule)">查看{{ selectedResource.label }}</el-button>
            <span class="sync-help">按编号查看各班最近成功同步的内容，当前任务的失败和跳过记录见下方明细。</span>
          </div>
          <div v-if="state.selectedJob.term" class="sync-actions">
            <el-button @click="openSources(state.selectedJob.term)">查看来源记录</el-button>
            <span class="sync-help">已合并 {{ numberText(state.selectedJob.duplicate_count) }} 条重复记录。接口可能漏项，请结合来源记录的最近任务 ID 核对。</span>
          </div>
          <el-alert v-if="state.selectedJob.error_code || state.selectedJob.error_message" type="error" :closable="false" :title="`${state.selectedJob.error_code || '任务异常'}：${state.selectedJob.error_message || '请根据错误码排查服务器日志。'}`" />
          <div class="sync-job-meta">
            <span>阶段 {{ phaseLabel(state.selectedJob.phase) }}</span>
            <span v-if="state.selectedJob.phase === 'stage_wait'">已暂存，等待后台处理。</span>
            <span v-if="state.selectedJob.phase === 'fetch'">请求页码 {{ numberText(state.selectedJob.next_page) }}</span>
            <span v-if="state.selectedJob.remote_total === null || (Number(state.selectedJob.remote_total) > 0 && !Number(state.selectedJob.remote_pages))">总页数待确认</span>
            <span v-else>共 {{ numberText(state.selectedJob.remote_pages) }} 页</span>
            <span>每页 {{ numberText(state.selectedJob.page_size) }} 条</span>
            <span v-if="state.selectedJob.next_run_at">下次执行 {{ state.selectedJob.next_run_at }}</span>
            <span>开始 {{ state.selectedJob.started_at || '尚未开始' }}</span><span>结束 {{ state.selectedJob.finished_at || '尚未结束' }}</span>
          </div>
          <div v-if="isActive(state.selectedJob) && progress !== null" class="sync-progress"><span>{{ writingPhase ? '写入' : '拉取' }}进度</span><el-progress :percentage="progress" /></div>
          <dl class="sync-counts"><div v-for="[key, label] in countFields" :key="key"><dt>{{ state.selectedJob.term ? label.replace('编号', '记录') : label }}</dt><dd>{{ numberText(state.selectedJob[key]) }}</dd></div></dl>
          <div class="sync-result-toolbar">
            <label><FormFieldLabel :required="false" help="留空显示全部结果。">结果筛选</FormFieldLabel>
              <el-select v-model="state.itemStatus" clearable placeholder="全部结果" @change="loadItems(1)">
                <el-option v-for="status in ['pending', 'created', 'updated', 'unchanged', 'skipped', 'failed']" :key="status" :value="status" :label="statusLabel(status)" />
              </el-select>
            </label>
            <p class="sync-help">明细包含业务编号、结果原因及变更字段名。结果明细保留 30 天，历史任务汇总保留。</p>
          </div>
          <el-alert v-if="state.selectedJob.details_expired" type="info" :closable="false" title="本任务已超过结果明细保留期，以下统计仍保留；明细为空不表示本轮没有变更。" />
          <el-table v-bind="itemOrder" :data="state.items" v-loading="state.loadingItems" row-key="id" size="small" empty-text="当前筛选下没有结果；任务拉取和校验期间可能尚未写入。" width-storage-key="education-data-sync:items">
            <el-table-column prop="business_key" :label="selectedResource?.keyLabel || '业务编号'" min-width="160" />
            <el-table-column column-key="page_number" label="页 / 序号" width="85"><template #default="{ row }">{{ row.page_number }} / {{ row.row_number }}</template></el-table-column>
            <el-table-column column-key="status" label="结果" width="105"><template #default="{ row }">{{ statusLabel(row.status) }}</template></el-table-column>
            <el-table-column prop="result_code" label="结果代码" min-width="160" show-overflow-tooltip />
            <el-table-column prop="message" label="原因 / 处理说明" min-width="240" show-overflow-tooltip />
            <el-table-column column-key="changed_fields" label="变更字段" min-width="180" show-overflow-tooltip><template #default="{ row }">{{ Array.isArray(row.changed_fields) ? row.changed_fields.join('、') || '—' : '—' }}</template></el-table-column>
            <el-table-column prop="target_id" label="本地记录 ID" width="95" />
          </el-table>
          <ListPagination :current-page="state.itemsPage.page" v-model:page-size="state.itemsPage.page_size" :total="Number(state.itemsPage.total)" layout="total, prev, pager, next" @current-change="page => loadItems(page)" />
          <div v-if="!state.selectedJob.term" class="sync-validation">
            <div><strong>服务器联调确认</strong><p>核对接收总量、重复编号和变更计数，并重跑核对幂等。所有同步任务结束后，才可使用当前配置版本下“同步完成”且没有失败项的全量任务确认。</p><p v-if="state.selectedJob.scope === 'filtered'">按条件同步不能用于确认全量联调或关闭诊断；请完成全量同步后核对。</p><p v-if="hasActiveJob">仍有任务运行；请等待所有同步任务结束后再关闭诊断。</p><p v-else-if="state.jobsError || state.activeCount === null">全校任务状态尚未读取成功，请刷新任务记录后再确认。</p><p v-if="state.settings && Number(state.selectedJob.config_revision) !== Number(state.settings.revision)">本任务使用配置版本 {{ state.selectedJob.config_revision }}，当前版本 {{ state.settings.revision }}；需按当前配置重新同步后确认。</p></div>
            <el-button v-if="state.settings?.diagnostics_enabled" :disabled="!canValidate" :loading="state.busy === 'validate'" @click="confirmValidated">确认联调并关闭诊断</el-button>
            <span v-else>诊断已关闭，常规任务及异常日志保留。</span>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>

    <el-dialog :model-value="Boolean(state.sourceTerm)" :title="state.sourceTerm ? '课表来源记录 · ' + termLabel(state.sourceTerm) : '课表来源记录'"
      class="education-data-sync-config-dialog" width="min(1240px, calc(100vw - 32px))" top="6vh" append-to-body destroy-on-close
      @close="state.sourceTerm = null; state.sourceStudent = ''; resetSources()">
      <section class="sync-section">
        <div class="sync-result-toolbar">
          <label><FormFieldLabel :required="false" help="最多 80 字符，留空查询整个学期。">学号</FormFieldLabel>
            <el-input v-model="state.sourceStudent" clearable maxlength="80" autocomplete="off" placeholder="完整学号" @keyup.enter="loadSources()" />
          </label>
          <el-button type="primary" :loading="state.sourceLoading" @click="loadSources()">查询来源记录</el-button>
          <p class="sync-help">显示所选学期已保存的记录，包含本次未返回的旧记录。最近任务 ID 表示最后一次收到该记录的同步任务。表头筛选和排序仅作用于当前页。</p>
        </div>
        <el-alert v-if="state.sourceError" type="error" :title="state.sourceError" :closable="false" />
        <el-table v-else :data="state.sourceRows" v-loading="state.sourceLoading" row-key="id" size="small" max-height="50vh"
          empty-text="没有符合条件的来源记录，请核对学号和学期，或先拉取课表。" width-storage-key="education-data-sync:timetable">
          <el-table-column prop="id" label="记录 ID" width="90" />
          <el-table-column label="学生 / 学号" min-width="136"><template #default="{ row }"><div>{{ row.xm }}</div>{{ row.xh }}</template></el-table-column>
          <el-table-column label="课程 / 课程号" min-width="170"><template #default="{ row }"><div>{{ row.kcmc }}</div>{{ row.kch }}</template></el-table-column>
          <el-table-column label="教学班 / 班号" min-width="148"><template #default="{ row }"><div>{{ row.jxbmc }}</div>{{ row.jxbh }}</template></el-table-column>
          <el-table-column label="上课时间" min-width="150"><template #default="{ row }"><div>{{ row.zc }} {{ row.dsz }}</div>星期{{ row.xqj }} {{ row.jc }}</template></el-table-column>
          <el-table-column label="教师 / 工号" min-width="115"><template #default="{ row }"><div>{{ row.jsxm }}</div>{{ row.gh }}</template></el-table-column>
          <el-table-column label="教室" min-width="160"><template #default="{ row }"><div>{{ row.jsssxqmc }} {{ row.jxlmc }}</div>{{ row.jsmc || row.jsdm || '—' }}</template></el-table-column>
          <el-table-column prop="last_job_id" label="最近任务 ID" width="112" />
          <el-table-column prop="updated_at" label="最近接收时间" min-width="165" />
        </el-table>
        <ListPagination :current-page="state.sourcePage.page" v-model:page-size="state.sourcePage.page_size" :total="Number(state.sourcePage.total)" layout="total, prev, pager, next" @current-change="loadSources" />
      </section>
    </el-dialog>

    <el-dialog
      v-model="state.settingsVisible"
      title="同步配置"
      class="education-data-sync-config-dialog"
      width="min(640px, calc(100vw - 32px))"
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
      :close-on-press-escape="!pendingRequest"
      :show-close="!pendingRequest"
      @closed="resetSettingsDraft"
    >
        <section class="sync-section sync-settings-body" v-loading="state.loadingSettings">
          <div class="sync-section-heading"><div><h3>学校网关配置</h3><span>仅超级管理员和学校管理员维护；修改后须重新检查连接。</span></div><el-button :icon="RefreshCw" :disabled="pendingRequest" @click="reloadSettings">重新读取</el-button></div>
          <el-alert v-if="state.error" :title="state.error" type="error" :closable="false" show-icon />
          <el-alert v-if="state.notice" :title="state.notice" type="success" :closable="false" />
          <el-alert v-if="state.form.base_url.trim().startsWith('http://')" type="warning" :closable="false" title="当前填写的是临时内网 HTTP 地址。服务器向网关发送的凭据和教务数据未经传输加密，域名恢复后请切回 HTTPS。" />
          <el-alert v-else type="info" :closable="false" title="请求从服务器通过 HTTPS 发出。超级管理员可在学校设置的平台集成中批准网关来源，服务器使用受信任的 CA 验证证书。" />
          <p class="sync-help">服务器批准状态：{{ state.settings ? (state.settings.allowed_origin ? '当前已保存地址获准' : '当前已保存地址尚未获准') : '未读取' }}。学校配置不能自行批准网关。{{ state.settings?.blocked_reason }}</p>
          <el-form :disabled="pendingRequest || !state.settings" class="sync-form" @submit.prevent>
            <label class="sync-form-wide"><FormFieldLabel :submit-required="true" help="启用时必填。填写获准的 HTTPS 地址，可含端口。临时 HTTP 仅限服务器为本校指定的内网 IP 和端口。系统自动添加接口路径。">网关基础地址</FormFieldLabel><el-input v-model="state.form.base_url" maxlength="500" placeholder="https://网关主机" autocomplete="off" /></label>
            <label><FormFieldLabel :submit-required="true" :help="`启用时须已配置；${state.settings?.app_id_configured ? '已保存，留空保留' : '尚未配置'}。最多 512 字节，不含空白。`">应用编号</FormFieldLabel><el-input v-model="state.form.app_id" type="password" autocomplete="new-password" :placeholder="state.settings?.app_id_configured ? '已配置，留空保持不变' : '请输入应用编号'" /></label>
            <label><FormFieldLabel :submit-required="true" :help="`启用时须已配置；${state.settings?.app_key_configured ? '已保存，留空保留' : '尚未配置'}。最多 512 字节，不含空白。`">应用密钥</FormFieldLabel><el-input v-model="state.form.app_key" type="password" autocomplete="new-password" :placeholder="state.settings?.app_key_configured ? '已配置，留空保持不变' : '请输入应用密钥'" /></label>
            <label class="sync-form-wide"><FormFieldLabel :required="true" help="只影响学生范围；同步学籍不会自动禁用已有登录账号。">学生同步范围</FormFieldLabel><el-select v-model="state.form.student_policy">
              <el-option value="active_new" label="新增仅在校，已有档案继续同步学籍" /><el-option value="all" label="全部历史学生" /><el-option value="existing" label="仅更新已有学生档案" />
            </el-select></label>
            <label><FormFieldLabel :required="true" help="用于所有教务同步对象的分页。范围为 10–500 条整数，默认 100 条。">每页条数</FormFieldLabel><el-input-number v-model="state.form.page_size" :min="10" :max="500" :step="1" :precision="0" controls-position="right" /></label>
            <label><FormFieldLabel :required="true" help="1–60 秒，整数；同校请求共享间隔，默认 1 秒。">请求间隔（秒）</FormFieldLabel><el-input-number v-model="state.form.interval_seconds" :min="1" :max="60" :step="1" :precision="0" controls-position="right" /></label>
            <label><FormFieldLabel :required="true" help="保存启用时由服务器验证地址、凭据和证书配置。">同步开关</FormFieldLabel><el-switch v-model="state.form.enabled" active-text="启用" inactive-text="停用" /></label>
            <div><FormFieldLabel :required="true" help="联调阶段保留诊断。成功任务核对后，从任务结果执行“确认联调并关闭诊断”；可重新开启排错。">诊断日志</FormFieldLabel><el-switch v-model="state.form.diagnostics_enabled" :disabled="Boolean(state.settings?.diagnostics_enabled)" active-text="开启" inactive-text="关闭" /></div>
          </el-form>
        </section>
      <template #footer>
        <div class="sync-config-footer">
          <el-button type="danger" plain :disabled="pendingRequest || !state.settings || !(state.settings.app_id_configured || state.settings.app_key_configured)" @click="clearCredentials">停用并清空凭据</el-button>
          <div class="sync-actions">
            <span class="sync-help">{{ dirty ? '有未保存的修改' : `配置版本 ${state.settings?.revision ?? '—'}` }}</span>
            <el-button :disabled="pendingRequest" @click="state.settingsVisible = false">取消</el-button>
            <el-button type="primary" :icon="Save" :disabled="pendingRequest || !state.settings" :loading="state.busy === 'save'" @click="saveSettings">保存配置</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.education-data-sync,
:global(.education-data-sync-config-dialog.el-dialog) {
  --primary: #165dff;
  --primary-ink: var(--primary);
  --primary-soft: #e8f3ff;
  --surface: #fff;
  --surface-2: #f8fafc;
  --line: #e2e8f0;
  --text: #0f172a;
  --muted: #475569;
  --el-color-primary: var(--primary);
  --el-color-primary-dark-2: #0e42d2;
  --el-color-primary-light-9: var(--primary-soft);
  --el-text-color-primary: var(--text);
  --el-text-color-regular: var(--text);
  --el-fill-color-blank: var(--surface);
  --el-border-color: var(--line);
}

.education-data-sync {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  gap: 12px;
  padding: 12px;
  overflow: hidden;
  background: var(--surface-2);
  color: var(--text);
  container: education-data-sync / size;
}
.education-data-sync > .el-alert { flex: 0 0 auto; }
.sync-section-heading, .sync-config-footer, .sync-validation { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.sync-section-heading span, .sync-validation p { display: block; margin: 4px 0 0; }
.sync-help, .sync-section-heading span, .sync-job-meta, .sync-validation p {
  color: var(--muted);
  font-size: 12px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.sync-help, .sync-job-meta { margin: 0; }
.sync-help:empty { display: none; }
.sync-current-step {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  padding: 8px 12px;
  border-radius: var(--control-radius, 8px);
  background: var(--surface-2);
  font-size: 13px;
  line-height: 20px;
}
.sync-current-step > span { color: var(--muted); overflow-wrap: anywhere; }
.sync-section {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--skin-card-radius, 8px);
  background: var(--surface);
}
.sync-section { display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: max-content; align-content: start; gap: 12px; padding: 16px; }
.sync-section-heading { align-items: flex-start; }
.sync-section-heading > div { flex: 1 1 240px; min-width: 0; }
.sync-section h3 { margin: 0; font-size: 16px; line-height: 20px; font-weight: 600; }
.sync-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.sync-actions :deep(.el-button + .el-button) { margin-left: 0; }
.sync-schedule-fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); align-items: start; gap: 16px; }
.sync-schedule-toggle { display: grid; gap: 4px; min-width: 0; }
.sync-schedule-meta {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
  gap: 12px;
  margin: 0;
  padding: 8px 12px;
  border-radius: var(--control-radius, 8px);
  background: var(--surface-2);
  line-height: 20px;
}
.sync-schedule-meta dt, .sync-trigger { color: var(--muted); font-size: 12px; }
.sync-schedule-meta dd { margin: 4px 0 0; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.sync-schedule-feedback { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; }
.sync-resource-row { display: grid; grid-template-columns: 72px minmax(0, 1fr) auto; gap: 8px 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.sync-resource-row > span { color: var(--muted); line-height: 20px; }
.sync-probe-result, .sync-validation { padding: 12px; border-radius: var(--control-radius, 8px); background: var(--surface-2); }
.sync-probe-result { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 12px; line-height: 20px; overflow-wrap: anywhere; }
.sync-probe-result small { flex-basis: 100%; color: var(--muted); }
.sync-job-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; }
.sync-progress { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 8px; align-items: center; font-size: 12px; }
.sync-counts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0; gap: 16px; }
.sync-counts dt { color: var(--muted); font-size: 12px; }
.sync-counts dd { margin: 4px 0 0; font-size: 20px; line-height: 24px; font-variant-numeric: tabular-nums; }
.sync-result-toolbar { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 16px; }
.sync-result-toolbar label { display: grid; gap: 8px; width: min(200px, 100%); }
.sync-result-toolbar .sync-help { flex: 1 1 260px; }
.sync-validation { font-size: 13px; }
.sync-validation > div { flex: 1 1 320px; min-width: 0; }
.sync-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; min-width: 0; }
.sync-form > :is(label, div) { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.sync-form :deep(.form-field-label) { flex: 1 0 auto; }
.sync-form :deep(.el-switch) { align-self: flex-start; }
.sync-form-wide { grid-column: 1 / -1; }
.sync-form :deep(.el-input-number), .sync-form :deep(.el-select) { width: 100%; }
.sync-config-footer .el-button { margin: 0; }
.sync-tabs { display: flex; flex: 1 1 0; flex-direction: column; min-height: 0; overflow: hidden; }
.sync-tabs > :deep(.el-tabs__header) { flex: 0 0 auto; margin: 0 0 6px; }
.sync-tabs > :deep(.el-tabs__header .el-tabs__item) { height: 32px; font-size: 13px; }
.sync-tabs > :deep(.el-tabs__content) { flex: 1 1 0; min-width: 0; min-height: 0; overflow: hidden; }
.sync-jobs-pane, .sync-inbox-pane { height: 100%; min-width: 0; min-height: 0; }
.sync-inbox-pane { display: flex; flex-direction: column; gap: 6px; }
.sync-inbox-notice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.sync-jobs-pane {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 12px;
  padding-inline-end: 8px;
  overflow: auto;
  overscroll-behavior: contain;
}

:global(.education-data-sync-config-dialog.el-dialog) {
  --el-dialog-bg-color: #fff;
  border-radius: 12px;
}

.sync-settings-body {
  max-height: min(55dvh, 480px);
  padding: 0 4px 0 0;
  border: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
@container education-data-sync (max-width: 640px) {
  .sync-schedule-fields, .sync-form { grid-template-columns: minmax(0, 1fr); }
  .sync-resource-row { grid-template-columns: 72px minmax(0, 1fr); }
  .sync-resource-row :deep(.row-action-trigger) { grid-column: 1 / -1; }
  .sync-counts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 600px) {
  .sync-settings-body .sync-form { grid-template-columns: minmax(0, 1fr); }
}
</style>
