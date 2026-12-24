<script setup>
import { useListOrder } from '../utils/tableOrder';
import { Plus, RefreshCw } from '@lucide/vue';
import ExpenseWorkspace from '../../../shared/components/ExpenseWorkspace.vue';
import ExpenseSubjectPanel from '../../../shared/components/ExpenseSubjectPanel.vue';
import ExpensePlanPanel from '../../../shared/components/ExpensePlanPanel.vue';
import ExpenseExcelTools from '../../../shared/components/ExpenseExcelTools.vue';
import { budgetTabs, budgetDescriptions } from '../../../shared/expenseBudget';
import PracticeBudgetPanel from '../../../shared/components/PracticeBudgetPanel.vue';
import SearchableChoice from '../../../shared/components/SearchableChoice.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { computed, onBeforeUnmount, reactive, ref, useId, watch } from 'vue';
import WorkflowHistory from '../../../shared/components/WorkflowHistory.vue';
import WorkflowInbox from '../../../shared/components/WorkflowInbox.vue';
import { workflowSnapshot } from '../../../shared/workflowPresentation';
import ListPagination from './ListPagination.vue';
import { uploadFile } from '../api/system';

const expenseOrder = useListOrder(page => load(page));

const props = defineProps({ request: { type: Function, required: true }, backendUrl: { type: Function, default: value => value }, accountId: { type: [Number, String], required: true }, openInboxItem: { type: Object, default: null }, canBudget: Boolean, canManageBudget: Boolean, canView: { type: Boolean, default: false }, canCreate: { type: Boolean, default: false }, canExport: { type: Boolean, default: false } });
const emit = defineEmits(['close-inbox-item']);
const rows = ref([]);
const pagination = reactive({ page: 1, page_size: 20, total: 0 });
const view = ref(props.canBudget ? 'college' : props.canView ? 'applications' : 'approvals');
const budget = ref(null);
const budgetPanels = {budget:PracticeBudgetPanel,subjects:ExpenseSubjectPanel,plan:ExpensePlanPanel,college:ExpensePlanPanel};
const tabs = computed(() => [...(props.canBudget ? budgetTabs : []), ['approvals','审批与抄送']]);
const activeTab = computed(() => ({ subjects: 'budget', applications: 'approvals' })[view.value] || view.value);
const description = computed(() => budgetDescriptions[view.value] || (view.value === 'applications' ? '基地建设费用申请与办理进度' : '查看待办审批与抄送记录'));
const options = reactive({ units: [], semesters: [], categories: [] });
const baseOptions = reactive({ keyword: '', items: [], selected: null, page: 1, page_size: 10, formLoaded: false, hasMore: false, loading: false, message: '' });
const baseFieldId = useId();
const selected = ref(null);
const selectedWorkflow = ref(null);
const inbox = ref(null);
const busy = ref(false);
const message = ref('');
const editorVisible = ref(false);
const workflowPreview = ref([]);
const workflowPreviewVisible = ref(false);
const form = reactive(emptyForm());
let alive = true;
let detailRevision = 0;
let baseRevision = 0;
let baseTimer;

function emptyForm() { return { id: 0, name: '', title: '', base_id: 0, dep_id: 0, term_id: 0, semester: '', base_type: '', base_category: '', amount_upper: '', remark: '', items: [{ project: '', amount: '' }], attachment_ids: [], attachments: [] }; }
const total = computed(() => (form.items.reduce((sum, item) => sum + amountCents(item.amount), 0) / 100).toFixed(2));
const amountUpper = computed(() => chineseAmount(form.items.reduce((sum, item) => sum + amountCents(item.amount), 0)));
const selectedBase = computed(() => Number(baseOptions.selected?.id) === Number(form.base_id) ? baseOptions.selected : null);
const baseChoices = computed(() => baseOptions.items.map(base => ({
  value: Number(base.id), label: base.name, detail: [base.dep_name, base.base_type, '#' + base.id].filter(Boolean).join(' · '),
})));
function amountCents(value) { const match = String(value || '').match(/^(?:0|[1-9]\d*)(?:\.(\d{1,2}))?$/); if (!match) return 0; const [whole, fraction = ''] = String(value).split('.'); return Number(whole) * 100 + Number((fraction + '00').slice(0, 2)); }
function chineseAmount(cents) {
  const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  const units = ['', '拾', '佰', '仟'];
  const groups = ['', '万', '亿', '兆'];
  const toGroup = value => {
    let result = '';
    let zero = false;
    let position = 0;
    while (value > 0) {
      const digit = value % 10;
      value = Math.floor(value / 10);
      if (digit === 0) zero = result !== '';
      else { result = digits[digit] + units[position] + (zero ? '零' : '') + result; zero = false; }
      position++;
    }
    return result;
  };
  let yuan = Math.floor(cents / 100);
  const fraction = cents % 100;
  const hasYuan = yuan > 0;
  let text = '';
  if (!hasYuan) text = '零';
  else {
    let group = 0;
    let lowerGroup = -1;
    let lowerPart = 0;
    while (yuan > 0) {
      const part = yuan % 10000;
      yuan = Math.floor(yuan / 10000);
      if (part > 0) {
        const prefix = text !== '' && (group - lowerGroup > 1 || lowerPart < 1000) ? '零' : '';
        text = toGroup(part) + groups[group] + prefix + text;
        lowerGroup = group;
        lowerPart = part;
      }
      group++;
    }
  }
  text += '元';
  const jiao = Math.floor(fraction / 10);
  const fen = fraction % 10;
  if (jiao || fen) {
    if (jiao) text += digits[jiao] + '角';
    if (fen) text += (jiao || hasYuan ? '' : '零') + digits[fen] + '分';
  } else text += '整';
  return text;
}
async function refreshData(page = pagination.page) {
  if (!alive) return;
  if (!props.canView) { rows.value = []; return; }
  const list = await props.request(`/expense/list?${new URLSearchParams(expenseOrder.listSort)}&page=${page}&page_size=${pagination.page_size}`);
  if (!alive) return;
  Object.assign(pagination, list.pagination);
  const lastPage = Math.max(1, Math.ceil(pagination.total / pagination.page_size));
  if (page > lastPage) return refreshData(lastPage);
  rows.value = list.items || [];
}
async function load(page = pagination.page) {
  if (!alive || busy.value) return;
  busy.value = true;
  message.value = '';
  try { await refreshData(page); }
  catch (error) { if (alive) message.value = error.message; }
  finally { if (alive) busy.value = false; }
}

async function loadBases(page = 1) {
  clearTimeout(baseTimer);
  const revision = ++baseRevision;
  const current = () => alive && editorVisible.value && revision === baseRevision;
  baseOptions.loading = true;
  baseOptions.message = '';
  try {
    const query = new URLSearchParams({
      base_keyword: baseOptions.keyword.trim(),
      base_page: page,
      base_page_size: baseOptions.page_size,
      ...(baseOptions.formLoaded ? { purpose: 'base_search' } : { base_id: form.base_id || 0 }),
    });
    const data = await props.request(`/expense/options?${query}`);
    if (!current()) return;
    const { bases, base_pagination, selected_base, units, semesters, categories } = data;
    if (!baseOptions.formLoaded) {
      Object.assign(options, { units, semesters, categories });
      baseOptions.selected = selected_base;
      baseOptions.formLoaded = true;
    }
    baseOptions.page = base_pagination.page;
    baseOptions.hasMore = base_pagination.has_more ?? page * baseOptions.page_size < base_pagination.total;
    baseOptions.items = page === 1 ? bases : [...baseOptions.items, ...bases];
  } catch (error) {
    if (current()) baseOptions.message = error.message;
  } finally {
    if (current()) baseOptions.loading = false;
  }
}

function searchBases(keyword) {
  if (keyword === baseOptions.keyword && !baseOptions.message && (baseOptions.loading || baseOptions.items.length)) return;
  baseOptions.keyword = keyword;
  clearTimeout(baseTimer);
  baseRevision++;
  Object.assign(baseOptions, { page: 1, hasMore: false, items: [], loading: true, message: '' });
  baseTimer = setTimeout(loadBases, 250);
}
function closeEditor() {
  clearTimeout(baseTimer);
  baseRevision++;
  editorVisible.value = false;
}
function openCreate() {
  if (busy.value || !props.canCreate) return;
  Object.assign(form, emptyForm());
  Object.assign(baseOptions, { keyword: '', items: [], selected: null, page: 1, formLoaded: false, hasMore: false });
  editorVisible.value = true;
  loadBases();
}
async function openEdit(row) {
  if (busy.value || !canEdit(row)) return false;
  busy.value = true; editorVisible.value = false; message.value = '';
  try {
    const data = await props.request(`/expense/detail?id=${Number(row.id)}`);
    if (!alive) return false;
    const item = data.item;
    if (!item || !canEdit(item)) { message.value = '当前申请已不可编辑，请刷新列表'; return false; }
    const ids = Array.isArray(item.attachment_ids) ? item.attachment_ids : JSON.parse(item.attachment_ids || '[]');
    Object.assign(form, emptyForm(), item, { items: (item.items || []).map(line => ({ project: line.project, amount: line.amount })), attachment_ids: ids, attachments: item.attachments || [] });
    Object.assign(baseOptions, { keyword: '', items: [], selected: null, page: 1, formLoaded: false, hasMore: false });
    editorVisible.value = true;
    await loadBases();
    return Boolean(selectedBase.value);
  } catch (error) { if (alive) message.value = error.message; return false; }
  finally { if (alive) busy.value = false; }
}
async function editAndSubmit(row) { if (await openEdit(row)) await save(true); }
function selectBase(id) {
  const base = baseOptions.items.find(item => Number(item.id) === id);
  if (id && !base) return;
  clearTimeout(baseTimer); baseRevision++;
  form.base_id = id || 0;
  baseOptions.selected = base || null;
  baseOptions.loading = false;
  baseOptions.message = '';
  if (!options.units.some(unit => Number(unit.dep_id) === Number(form.dep_id))) {
    form.dep_id = options.units.some(unit => Number(unit.dep_id) === Number(base?.dep_id)) ? Number(base.dep_id) : 0;
  }
  form.title = selectedBase.value?.name || '';
  form.base_type = selectedBase.value?.base_type || '';
  form.base_category = selectedBase.value?.base_category || '';
}
function addItem() { form.items.push({ project: '', amount: '' }); }
function copyItem(index) { form.items.splice(index + 1, 0, { ...form.items[index] }); }
function removeItem(index) { if (form.items.length > 1) form.items.splice(index, 1); }
function requestId() { return typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2); }
async function save(submit = false) { if (!alive || busy.value || !editorVisible.value || baseOptions.loading) return; if (!selectedBase.value) { message.value = '请选择可用基地'; return; } busy.value = true; message.value = ''; try { const creating = !form.id; const data = await props.request('/expense/save', { method: 'POST', body: JSON.stringify({ ...form, total_amount: total.value }) }); if (!alive) return; Object.assign(form, data.item || {}); closeEditor(); await refreshData(creating ? 1 : pagination.page); if (!alive) return; if (submit) { const preview = await props.request(`/workflow/preview?entity_type=base_expense&entity_id=${Number(form.id)}`); if (!alive) return; workflowPreview.value = preview.nodes || []; workflowPreviewVisible.value = true; } else message.value = '草稿已保存'; } catch (error) { message.value = error.message; } finally { busy.value = false; } }
async function confirmSubmit() { if (!alive || busy.value || !form.id || !workflowPreviewVisible.value) return; busy.value = true; message.value = ''; try { await props.request('/expense/submit', { method: 'POST', body: JSON.stringify({ id: form.id, request_id: requestId() }) }); if (!alive) return; workflowPreviewVisible.value = false; await refreshData(); message.value = '申请已提交审批'; } catch (error) { message.value = error.message; } finally { busy.value = false; } }
async function uploadAttachments(event) {
  const files = [...(event.target.files || [])]; event.target.value = '';
  if (busy.value || !editorVisible.value || !files.length) return;
  busy.value = true; message.value = '';
  try {
    for (const file of files) {
      const uploaded = await uploadFile(file, { category: 'base_expense', is_temporary: 'false' });
      if (!alive) return;
      form.attachment_ids.push(Number(uploaded.file_id));
      form.attachments = [...(form.attachments || []), { file_id: Number(uploaded.file_id), name: uploaded.name || file.name, url: uploaded.url || '' }];
    }
  } catch (error) { if (alive) message.value = error.message; }
  finally { if (alive) busy.value = false; }
}
function removeAttachment(fileId) { form.attachment_ids = form.attachment_ids.filter(id => Number(id) !== Number(fileId)); form.attachments = (form.attachments || []).filter(file => Number(file.file_id) !== Number(fileId)); }
async function exportItem(row, format = 'docx') { try { await props.request('/expense/export', { method: 'POST', body: JSON.stringify({ id: row.id, format }) }); message.value = '导出任务已创建，请在导出中心查看'; } catch (error) { message.value = error.message; } }
function canEdit(row) { return ['draft', 'modify'].includes(String(row.workflow_status)) && Number(row.submitter_id) === Number(props.accountId); }
function statusText(value) { return ({ draft: '草稿', wait: '审批中', accept: '已通过', modify: '已退回', cancelled: '已取消' })[String(value)] || String(value || '—'); }
async function openExpense(id) {
  const ticket = ++detailRevision;
  selectedWorkflow.value = null;
  selected.value = null;
  if (!id) return;
  message.value = '';
  try {
    const data = await props.request(`/expense/detail?id=${Number(id)}`);
    if (alive && ticket === detailRevision) selected.value = data.item || null;
  } catch (error) { if (alive && ticket === detailRevision) message.value = error.message; }
}
function openWorkflowExpense(row) {
  detailRevision++;
  selectedWorkflow.value = row;
  selected.value = { ...workflowSnapshot(row), id: row.entity_id, workflow_status: row.status };
}
function onWorkflowUpdated(instance) {
  if (instance && selected.value) selected.value.workflow_status = instance.status;
  inbox.value?.load();
  if (view.value === 'applications') load();
}
function closeDetail() {
  detailRevision++;
  selected.value = null;
  selectedWorkflow.value = null;
  emit('close-inbox-item');
}
function changeView(value) {
  if (view.value===value) return;
  message.value=''; view.value = value;
  if (value === 'applications') load();
}
defineExpose({ load });
watch(() => props.accountId, () => { if(view.value==='applications') load(1); }, { immediate: true });
watch(() => props.openInboxItem, row => { if (row) openWorkflowExpense(row); }, { immediate: true });
onBeforeUnmount(() => { alive = false; detailRevision++; clearTimeout(baseTimer); });
</script>

<template>
  <section class="expense-panel" :aria-busy="busy">
    <ExpenseWorkspace :description="description" :tabs="tabs" :active="activeTab" @select="changeView">
      <template #page-heading>
        <PageHeading title="经费管理" :description="description" :view-key="view">
          <el-button v-if="canBudget && activeTab === 'budget'" size="small" data-tour-panel="subjects" @click="changeView(view === 'subjects' ? 'budget' : 'subjects')">{{ view === 'subjects' ? '返回预算' : '预算科目对照表' }}</el-button>
          <el-button v-if="canView && activeTab === 'approvals'" size="small" @click="changeView(view === 'applications' ? 'approvals' : 'applications')">{{ view === 'applications' ? '返回审批与抄送' : '申请列表' }}</el-button>
          <el-button v-if="view !== 'approvals'" :icon="RefreshCw" :disabled="budgetPanels[view] ? !budget?.canRefresh : busy" @click="budgetPanels[view] ? budget?.refresh() : load()">刷新</el-button>
          <el-button v-if="view === 'applications' && canCreate" type="primary" :icon="Plus" :disabled="busy" @click="openCreate">新建申请</el-button>
        </PageHeading>
      </template>
    <p v-if="message" class="expense-message" role="status">{{ message }}</p>
    <component :is="budgetPanels[view]" ref="budget" v-if="budgetPanels[view] && canBudget" :request="request" :account-id="accountId" :backend-url="backendUrl" :can-manage="canManageBudget"
      v-bind="view === 'plan' || view === 'college' ? { collegeDetails: view === 'college' } : {}" @open-college="changeView('college')" />
    <template v-else-if="view === 'applications'">
    <ExpenseExcelTools kind="applications" :request="request" :can-export="canExport" :can-import="canCreate" :disabled="busy" @imported="load(1)" />
    <el-table v-bind="expenseOrder" v-if="rows.length || expenseOrder.listSort.list_filters" :data="rows" delete-resource="expense.record" @records-deleted="refreshData(1)" row-key="id" height="100%" class="expense-table expense-list" width-storage-key="expense-list">
      <el-table-column prop="code" column-key="code" label="审批编号" min-width="140"><template #default="{ row }">{{ row.code || row.id }}</template></el-table-column>
      <el-table-column prop="title" column-key="title" label="基地" min-width="180"><template #default="{ row }">{{ row.title || row.name || '—' }}</template></el-table-column>
      <el-table-column prop="name" column-key="name" label="单位" min-width="180"><template #default="{ row }">{{ row.name || '—' }}</template></el-table-column>
      <el-table-column prop="total_amount" column-key="total_amount" label="总金额" min-width="120"><template #default="{ row }">{{ row.total_amount || row.amount || '0.00' }}</template></el-table-column>
      <el-table-column prop="workflow_status" column-key="workflow_status" label="状态" min-width="100"><template #default="{ row }">{{ statusText(row.workflow_status) }}</template></el-table-column>
      <el-table-column row-actions column-key="actions" label="操作"><template #default="{ row }"><button v-if="canEdit(row)" @click="openEdit(row)">编辑</button><button v-if="canEdit(row)" class="primary" @click="editAndSubmit(row)">提交</button><button @click="openExpense(row.id)">查看详情</button><button v-if="canExport" @click="exportItem(row, 'docx')">Word</button><button v-if="canExport" @click="exportItem(row, 'pdf')">PDF</button></template></el-table-column>
    </el-table>
    <p v-else-if="!busy && !message" class="expense-empty"><strong>暂无基地建设费用申请</strong><span v-if="canCreate">可从「新建申请」填写基地和费用明细</span></p>
    <ListPagination v-if="pagination.total" layout="total, prev, pager, next" :disabled="busy" :current-page="pagination.page" v-model:page-size="pagination.page_size" :total="pagination.total" @current-change="load" />
    </template>
    <WorkflowInbox v-else ref="inbox" expense-filters :account-id="accountId" :request="request" :backend-url="backendUrl" @open-expense="openWorkflowExpense" />
    </ExpenseWorkspace>
    <Teleport to="body">
    <div v-if="editorVisible" class="expense-editor"><div class="expense-editor-card"><header><h3>{{ form.id ? '编辑费用申请' : '新建费用申请' }}</h3><button :disabled="busy" @click="closeEditor">关闭</button></header>
      <p v-if="message" class="expense-message" role="status">{{ message }}</p>
      <fieldset :disabled="busy" class="expense-editor-fields">
      <label><FormFieldLabel :required="true">申请单位</FormFieldLabel><select v-model.number="form.dep_id"><option :value="0">请选择单位</option><option v-for="unit in options.units" :key="unit.dep_id" :value="Number(unit.dep_id)">{{ unit.dep_name }}</option></select></label>
      <div class="expense-base-picker">
        <label :for="baseFieldId"><FormFieldLabel required>基地</FormFieldLabel></label>
        <SearchableChoice :id="baseFieldId" label="基地" required :model-value="form.base_id || ''" :options="baseChoices"
          :selected-label="selectedBase?.name || (form.base_id ? form.title || '原申请基地' : '')" placeholder="输入基地名称、编号或学院选择"
          :disabled="busy" :loading="baseOptions.loading" :error="baseOptions.message" :has-more="baseOptions.hasMore"
          empty-text="未找到符合条件的基地" more-text="加载更多基地" @search="searchBases" @more="loadBases(baseOptions.page + 1)"
          @retry="loadBases(baseOptions.items.length ? baseOptions.page + 1 : 1)" @update:model-value="selectBase" />
        <small v-if="form.base_id && !selectedBase && !baseOptions.loading && !baseOptions.message" role="status">当前基地不可用，请重新选择。</small>
        <small v-if="baseOptions.message" role="status">{{ baseOptions.message }}</small>
      </div>
      <label><FormFieldLabel :required="false">学年学期</FormFieldLabel><select v-model="form.semester"><option value="">未选择</option><option v-for="term in options.semesters" :key="term" :value="term">{{ term }}</option></select></label><p>基地类型：{{ form.base_type || '—' }}；基地类别：{{ form.base_category || '—' }}</p><label><FormFieldLabel :required="false">备注</FormFieldLabel><textarea v-model.trim="form.remark" rows="3"></textarea></label>
      <div class="expense-lines"><div class="expense-line-head"><strong>费用明细</strong><button @click="addItem">新增明细</button></div><div v-for="(item, index) in form.items" :key="index" class="expense-line"><label><FormFieldLabel :required="true">建设项目</FormFieldLabel><input v-model.trim="item.project" list="expense-projects" placeholder="建设项目"></label><label><FormFieldLabel :required="true">项目金额</FormFieldLabel><input v-model.trim="item.amount" inputmode="decimal" placeholder="项目金额"></label><button @click="copyItem(index)">复制</button><button :disabled="form.items.length <= 1" @click="removeItem(index)">删除</button></div><datalist id="expense-projects"><option v-for="project in options.categories" :key="project" :value="project"></option></datalist><strong class="expense-total">合计：{{ total }}（{{ amountUpper }}）</strong></div>
      <label><FormFieldLabel :required="false">附件</FormFieldLabel><input type="file" multiple @change="uploadAttachments"><small>支持常见文档和图片格式</small></label><ul v-if="form.attachments?.length" class="expense-attachments"><li v-for="file in form.attachments" :key="file.file_id"><a :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.name }}</a><button type="button" @click="removeAttachment(file.file_id)">移除</button></li></ul>
      </fieldset>
      <footer><button :disabled="busy || baseOptions.loading" @click="save(false)">保存草稿</button><button class="primary" :disabled="busy || baseOptions.loading" @click="save(true)">保存并提交</button></footer></div></div>
    <div v-if="selected" class="expense-detail-backdrop" @click.self="closeDetail">
      <article class="expense-detail">
        <header><h3>{{ selectedWorkflow?.entity_type==='practice_expense_plan' ? '经费使用计划审批' : '费用申请详情' }}</h3><button @click="closeDetail">关闭</button></header>
        <p v-if="selectedWorkflow" class="expense-muted">{{ selectedWorkflow.kind === 'cc' ? '抄送' : '审批待办' }} · 第 {{ selectedWorkflow.round }} 轮提交内容</p>
        <template v-if="selectedWorkflow?.entity_type!=='practice_expense_plan'">
        <dl class="expense-detail-fields"><dt>审批编号</dt><dd>{{ selected.code || selected.id }}</dd><dt>申请人</dt><dd>{{ selected.submitter_name || `账号 ${selected.submitter_id || '—'}` }}</dd><dt>申请单位</dt><dd>{{ selected.name || '—' }}</dd><dt>基地名称</dt><dd>{{ selected.title || '—' }}</dd><dt>学年学期</dt><dd>{{ selected.semester || '—' }}</dd><dt>基地类型 / 类别</dt><dd>{{ selected.base_type || '—' }} / {{ selected.base_category || '—' }}</dd><dt>提交时间</dt><dd>{{ selected.submitted_at || selected.created_at || '—' }}</dd><dt>状态</dt><dd>{{ statusText(selected.workflow_status) }}</dd></dl>
        <el-table v-if="selected.items?.length" local-pagination :data="selected.items" class="expense-table" width-storage-key="expense-item-detail">
          <el-table-column prop="project" column-key="project" label="建设项目" min-width="300" />
          <el-table-column prop="amount" column-key="amount" label="项目金额" min-width="160" />
        </el-table>
        <p class="expense-detail-total">合计：{{ selected.total_amount || selected.amount || '0.00' }}（{{ selected.amount_upper || '—' }}）</p>
        <ul v-if="selected.attachments?.length" class="expense-attachments"><li v-for="file in selected.attachments" :key="file.file_id"><a :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ file.name }}</a></li></ul><p v-else class="expense-muted">无附件</p>
        <p class="expense-detail-remark">备注：{{ selected.remark || '无' }}</p>
        </template>
        <div class="expense-detail-history"><WorkflowHistory :entity-type="selectedWorkflow?.entity_type || 'base_expense'" :entity-id="selected.id" :instance-id="selectedWorkflow?.instance_id" :instance-revision="selectedWorkflow?.revision" :task-id="selectedWorkflow?.task_id" :review-allowed="!selectedWorkflow || selectedWorkflow.kind === 'review'" :account-id="accountId" :request="request" :backend-url="backendUrl" @updated="onWorkflowUpdated" /></div>
        <footer v-if="canExport && !selectedWorkflow"><button @click="exportItem(selected, 'docx')">导出 Word</button><button @click="exportItem(selected, 'pdf')">导出 PDF</button></footer>
      </article>
    </div>
    <div v-if="workflowPreviewVisible" class="expense-preview-backdrop" @click.self="!busy && (workflowPreviewVisible = false)">
      <article class="expense-preview">
        <header><h3>提交前确认审批流程</h3><button type="button" :disabled="busy" @click="workflowPreviewVisible = false">关闭</button></header>
        <p v-if="message" class="expense-message" role="status">{{ message }}</p>
        <ol><li v-for="(node, index) in workflowPreview" :key="index"><strong>{{ index + 1 }}. {{ node.name }}</strong><span>{{ node.kind === 'cc' ? '抄送' : node.mode === 'all' ? '会签' : '或签' }}</span><p>{{ (node.candidates || []).map(person => person.name).join('、') || '无已解析人员' }}</p></li></ol>
        <footer><button type="button" :disabled="busy" @click="workflowPreviewVisible = false">返回修改</button><button type="button" class="primary" :disabled="busy || !workflowPreview.length" @click="confirmSubmit">确认提交</button></footer>
      </article>
    </div>
    </Teleport>
  </section>
</template>

<style scoped>
.expense-line > label { min-width: 0; margin: 0; }
.expense-panel { display: flex; flex-direction: column; height: 100%; min-width: 0; min-height: 0; overflow: hidden; color: var(--text); }
.expense-panel :deep(.expense-workspace) { flex: 1 1 0; display: flex; flex-direction: column; min-height: 0; overflow: auto; gap: 16px; padding: 0 16px 16px; border: 0; border-radius: 8px; }
.expense-panel :deep(.expense-workspace-head) { display: block; flex: none; padding: 0; border: 0; }
.expense-panel :deep(.expense-workspace > .expense-ledger-panel) { flex: 1 1 0; min-height: 0; overflow: auto; }
.expense-panel .expense-list { flex: 1 0 102px; min-height: 102px; margin: 0; }
.expense-panel .expense-empty { flex: 1 0 auto; }
.expense-panel .list-pagination, .expense-panel .expense-message { flex: none; }
.expense-empty { display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 140px; border-block: 1px solid var(--line); }
.expense-empty strong { color: var(--text); font-size: 14px; }
.expense-panel :deep(.workflow-inbox) { flex: 1 1 0; height: auto; min-height: 0; padding: 0; }
.expense-editor-card > header,.expense-detail > header,.expense-line-head { display: flex; align-items: center; gap: 12px; }
.expense-editor-card > header h3,.expense-detail > header h3 { margin-right: auto; }
h2,h3,p { margin: 0; }
.expense-message,.expense-empty { color: var(--muted); font-size: 13px; margin-top: 5px; }
button { border: 1px solid var(--line); border-radius: 5px; padding: 7px 12px; background: var(--surface); color: var(--text); cursor: pointer; }
button.primary { color: var(--primary-contrast); border-color: var(--primary); background: var(--primary); }
button:disabled { opacity: .5; cursor: default; }
.expense-table { width: 100%; margin-top: 18px; }
.expense-table :deep(.cell button) { margin-right: 6px; }
.expense-editor { position: fixed; inset: var(--desktop-top-inset, 0px) 0 0; z-index: 9200; box-sizing: border-box; background: rgba(20,31,48,.35); display: grid; place-items: center; padding: 20px; }
.expense-editor-card,.expense-detail { background: var(--surface); border-radius: 9px; width: min(760px,calc(100vw - 40px)); max-height: calc(100dvh - var(--desktop-top-inset, 0px) - 40px); overflow: auto; padding: 20px; box-sizing: border-box; }
.expense-detail-backdrop { position: fixed; inset: var(--desktop-top-inset, 0px) 0 0; z-index: 9201; background: rgba(20,31,48,.35); display: grid; place-items: center; padding: 20px; box-sizing: border-box; }
.expense-detail { box-shadow: 0 16px 48px rgba(20,31,48,.28); }
.expense-preview-backdrop { position: fixed; inset: var(--desktop-top-inset, 0px) 0 0; z-index: 9202; display: grid; place-items: center; padding: 20px; box-sizing: border-box; background: rgba(20,31,48,.35); }
.expense-preview { width: min(680px,calc(100vw - 40px)); max-height: calc(100dvh - var(--desktop-top-inset, 0px) - 40px); overflow: auto; padding: 20px; box-sizing: border-box; border-radius: 9px; background: var(--surface); box-shadow: 0 16px 48px rgba(20,31,48,.28); }
.expense-preview > header,.expense-preview > footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.expense-preview h3 { margin: 0; }
.expense-preview ol { display: grid; gap: 10px; padding-left: 26px; }
.expense-preview li { padding: 10px; border: 1px solid var(--line); border-radius: 6px; }
.expense-preview li span { margin-left: 8px; color: var(--muted); font-size: 12px; }
.expense-preview li p { margin: 6px 0 0; color: var(--muted); font-size: 13px; }
.expense-preview .primary { color: var(--primary-contrast); border-color: var(--primary); background: var(--primary); }
.expense-editor-card { display: grid; gap: 16px; border: 1px solid var(--line); border-radius: 12px; }
.expense-editor-card > header { border-bottom: 1px solid var(--line); padding-bottom: 12px; }
.expense-editor-card > footer { border-top: 1px solid var(--line); padding-top: 12px; }
.expense-editor-fields > p { align-self: end; color: var(--muted); font-size: 12px; }
.expense-editor-card :is(select,input:not([type=file]),button) { min-height: 36px; }
.expense-editor-card :is(input,select,textarea):focus-visible { outline: 2px solid #165dff; outline-offset: 1px; }
label { display: grid; gap: 5px; font-size: 13px; }
input,select,textarea { min-width: 0; background: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: 5px; padding: 8px; font: inherit; box-sizing: border-box; }
.expense-editor-fields { border: 0; padding: 0; margin: 0; min-width: 0; display: grid; gap: 14px; }
.expense-base-picker { display: grid; align-content: start; gap: 5px; min-width: 0; }
@media (min-width: 651px) { .expense-editor-fields { grid-template-columns: repeat(2,minmax(0,1fr)); } .expense-editor-fields > :nth-child(n+5) { grid-column: 1/-1; } }
.expense-base-picker small { color: var(--muted); }
.expense-lines { display: grid; gap: 9px; }
.expense-line { display: grid; grid-template-columns: minmax(0,1fr) 150px auto auto; gap: 8px; }
.expense-total,.expense-detail-total { text-align: right; }
footer { display: flex; justify-content: flex-end; gap: 10px; }
.expense-detail-fields { display: grid; grid-template-columns: 130px minmax(0,1fr); gap: 9px 12px; margin: 18px 0; font-size: 13px; }
.expense-detail-fields dt { color: var(--muted); }
.expense-detail-fields dd { margin: 0; overflow-wrap: anywhere; }
.expense-detail-total { margin: 12px 0; font-weight: 600; }
.expense-detail-remark { margin: 14px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.expense-muted { color: var(--muted); font-size: 13px; }
.expense-detail-history { border-top: 1px solid var(--line); padding-top: 14px; }
@media (max-width: 650px) { .expense-line { grid-template-columns: minmax(0,1fr) minmax(0,1fr); } .expense-detail-fields { grid-template-columns: 90px minmax(0,1fr); } }
</style>
