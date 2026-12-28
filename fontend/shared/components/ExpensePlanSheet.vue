<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronDown, History, ListPlus, Search, SquarePen, X } from '@lucide/vue';
import { budgetCents, formatBudgetAmount as money, inputBudgetAmount, planStatus, subjectUnavailable } from '../expenseBudget';
import EducationCoursePicker from './EducationCoursePicker.vue';
import ExpenseExcelTools from './ExpenseExcelTools.vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import ExpensePlanRows from './ExpensePlanRows.vue';
import FormFieldLabel from './FormFieldLabel.vue';
import WorkflowHistory from './WorkflowHistory.vue';

const props = defineProps({
  request: {type:Function,required:true}, accountId: {type:[Number,String],required:true}, backendUrl: Function,
  year: {type:String,required:true}, academicYear: {type:String,required:true}, years: {type:Array,default:()=>[]}, college: {type:Object,required:true}, loading: Boolean,
});
const emit = defineEmits(['changed','locked']);
const sheet = ref(null), subjects = ref([]), busy = ref(false), message = ref(''), editing = ref(false);
const draft = ref([]), form = ref(null), preview = ref(null), showVersion = ref(0), removing = ref(null);
const sources = ref(null), picked = ref([]), sourceActions = ref({}), cancelId = ref(0), reason = ref('');
const search = ref(''), keyword = ref(''), historyOpen = ref(false);
const showPlan = ref(false);
const execution = computed(()=>!editing.value && !showPlan.value && sheet.value?.execution);
let revision = 0, sequence = 0, submissionId = '';
const filters = computed(()=>({budget_year:props.year,dep_id:props.college.dep_id}));
const version = computed(()=>sheet.value?.versions.find(v=>Number(v.id)===showVersion.value));
const pending = computed(()=>sheet.value?.versions.find(v=>v.status==='wait'));
const latest = computed(()=>sheet.value?.versions[0]);
const limit = computed(()=>sheet.value?.limit_cents);
const amount = computed(()=>editing.value
  ? preview.value?.total_cents ?? draft.value.reduce((sum,r)=>sum + Number(r.amount_cents || 0),0)
  : execution.value ? execution.value.used_cents : sheet.value?.total_cents);
const remaining = computed(()=>limit.value == null ? null : limit.value - amount.value);
const overBudget = computed(()=>remaining.value != null && remaining.value < 0);
const percent = computed(()=>limit.value > 0 ? 100 * amount.value / limit.value : 0);
const planNotice = computed(()=>{
  if (!sheet.value?.configured) return '预算待核定';
  if (execution.value) return '实习和社会实践共用学院预算，每份占用经费的申请列一行。';
  if (preview.value) return sheet.value.direct ? '预览完整计划，确认保存后立即生效' : '预览完整计划，提交并通过审批后生效';
  if (editing.value) return '正在编辑课程计划，保存计划不会占用实施经费';
  if (pending.value) return '第 '+pending.value.version_no+' 版待审批，可展开历史版本查看进度';
  if (!sheet.value.can_edit) return '当前身份仅可查看本学院计划';
  if (!sheet.value.rows.length) return '暂无生效课程费用，可从项目或计划生成';
  return sheet.value.direct ? '当前显示已生效的课程费用，学校保存新版本后立即生效' : '当前显示已生效的课程费用，学院调整后须审批通过才生效';
});
const original = computed(()=>new Map((sheet.value?.rows || []).filter(r=>r.id).map(r=>[Number(r.id),r])));
const subjectMap = computed(()=>new Map(subjects.value.map(s=>[Number(s.id),s])));
const terms = computed(()=>[...new Set([form.value?.term,props.academicYear+'-1',props.academicYear+'-2',...props.years.flatMap(y=>[y+'-1',y+'-2'])].filter(Boolean))]);
const sourceRows = computed(()=>new Map(draft.value.filter(r=>r.source_key).map(r=>[r.source_key,r])));
function previousCourse(source) {
  const row = sourceRows.value.get(source.source_key);
  return row && source.plan_course_key && row.course_key===source.plan_course_key && row.course_key!==source.course_key ? row : null;
}
const courseBudgets = computed(()=>{
  const courses = new Map();
  draft.value.forEach((row,index)=>{
    const course = courses.get(row.course_key) || {total:0,manual:[]};
    course.total += Number(row.amount_cents || 0);
    if (!row.source_key) course.manual.push({row,number:index+1});
    courses.set(row.course_key,course);
  });
  return courses;
});
function actionFor(source) {
  if (previousCourse(source)) return 'rebind';
  if (sourceActions.value[source.source_key]) return sourceActions.value[source.source_key];
  return sourceRows.value.has(source.source_key) || courseBudgets.value.get(source.course_key)?.manual.length ? '' : 'add';
}
const selectedSources = computed(()=>{
  const keys = new Set(picked.value);
  return (sources.value || []).filter(r=>keys.has(r.source_key) && !sourceReason(r));
});
const selectedTargets = computed(()=>new Map(selectedSources.value.filter(r=>typeof actionFor(r)==='number').map(r=>[actionFor(r),r.source_key])));
const readyToAdd = computed(()=>selectedSources.value.length>0 && selectedSources.value.every(r=>actionFor(r) && (typeof actionFor(r)!=='number' || selectedTargets.value.get(actionFor(r))===r.source_key)));
function sourceDelta(source) {
  return Number(source.amount_cents) - Number(sourceRows.value.get(source.source_key).amount_cents);
}
const addedCents = computed(()=>{
  let delta = 0;
  for (const source of selectedSources.value) {
    const action = actionFor(source);
    if (action==='update') delta += sourceDelta(source);
    if (action==='add') {
      if (source.amount_cents==null) return null;
      delta += Number(source.amount_cents);
    }
  }
  return delta;
});
const invalidRow = computed(()=>draft.value.findIndex(r=>rowProblem(r)));
const listed = computed(()=>execution.value?.rows || preview.value?.rows || (editing.value ? draft.value : sheet.value?.rows || []));
watch(search, (value, _, onCleanup) => {
  removing.value = null;
  const term = value.trim().toLowerCase();
  if (!term) { keyword.value = ''; return; }
  const timer = setTimeout(()=>{ keyword.value = term; }, 200);
  onCleanup(()=>clearTimeout(timer));
});
const filteredRows = computed(()=>keyword.value ? listed.value.filter(row =>
  [row.course_name, row.expense_item, row.subject_item, row.budget_subject, row.source_label, row.month && row.month+'月']
    .some(text=>text?.toLowerCase().includes(keyword.value))
) : listed.value);
const filteredCents = computed(()=>filteredRows.value.reduce((sum,row)=>sum+Number(row.amount_cents ?? 0),0));
const versionColumns = [
  {key:'version_no',label:'版本',width:78,value:r=>'第 '+r.version_no+' 版'}, {key:'status',label:'状态',width:110,value:r=>r.is_current?'当前生效':planStatus[r.status] || r.status},
  {key:'kind',label:'变更方式',value:r=>({baseline:'原有台账',direct:'学校保存',submitted:'学院报审'})[r.kind] || r.kind},
  {key:'author_name',label:'操作人'}, {key:'created_at',label:'提交 / 保存时间',width:172},
  {key:'total_cents',label:'合计（元）',width:130,align:'right',value:r=>money(r.total_cents)}, {key:'actions',label:'操作',width:155,fixed:'right'},
];
const sourceColumns = [
  {key:'pick',label:'选择',width:80}, {key:'source_label',label:'项目或计划',width:200,wide:true},
  {key:'course_name',label:'课程（环节）',width:170}, {key:'expense_item',label:'费用事项',width:180},
  {key:'month',label:'月份',width:72,value:r=>r.month ? r.month+'月' : '—'},
  {key:'amount_cents',label:'来源金额（元）',width:130,align:'right',value:r=>r.amount_cents==null?'待填写':money(r.amount_cents)},
  {key:'course_amount',label:'同课程现有合计（元）',width:160,align:'right',value:r=>money(courseBudgets.value.get(r.course_key)?.total || 0)},
  {key:'method',label:'计入方式与金额变化',width:275,wide:true},
];
function sourceReason(source) {
  if (source.disabled_reason) return source.disabled_reason;
  const row = sourceRows.value.get(source.source_key);
  if (!row || previousCourse(source)) return '';
  if (source.course_key!==row.course_key) return '已有关联行，请核对课程';
  if (source.subject_id && Number(source.subject_id)!==Number(row.subject_id)) return '已有关联行，请核对预算科目';
  if (source.amount_cents==null || row.amount_cents==null) return '已有关联行，金额待核实';
  return sourceDelta(source)===0 ? '已在计划中，金额一致' : '';
}
const fetchCourses = filters => props.request('/social-practice/plan-courses?'+new URLSearchParams({...filters,dep_id:props.college.dep_id}));
const newRequestId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);

function clearEditor() {
  editing.value = false; draft.value = []; form.value = null; preview.value = null;
  sources.value = null; picked.value = []; removing.value = null;
}
async function load() {
  const ticket = ++revision;
  historyOpen.value = false;
  clearEditor(); sheet.value = null; cancelId.value = 0; reason.value = ''; showVersion.value = 0; busy.value = true; message.value = '';
  try {
    const data = await props.request('/practice-budget/plan?'+new URLSearchParams(filters.value));
    if (ticket === revision) sheet.value = data;
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
async function begin(rows, generate = false) {
  if (busy.value || !sheet.value?.can_edit) return;
  if (execution.value) search.value = '';
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    const data = await props.request('/practice-budget/subjects');
    if (ticket !== revision) return;
    subjects.value = data.items; draft.value = rows.map(r=>({...r,draftKey:++sequence}));
    submissionId = newRequestId(); editing.value = true; showVersion.value = 0; cancelId.value = 0;
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
  if (ticket === revision && editing.value && generate) await readSources();
}
function editRow(row) {
  message.value = ''; removing.value = null;
  if (!row) search.value = '';
  form.value = row ? {...row,subject_id:row.subject_id || '',amount:row.amount_cents==null?'':inputBudgetAmount(row.amount_cents)}
    : {id:0,draftKey:++sequence,course_key:'',course_name:'',course_code:'',subject_id:'',practice_type:'',organization_mode:'',
      student_count:'',term:'',expense_item:'',amount:'',remark:'',source_key:'',source_label:''};
}
function subjectChanged() {
  const choice = subjectMap.value.get(Number(form.value.subject_id));
  if (!form.value.expense_item || form.value.expense_item === form.value.subject_item) form.value.expense_item = choice?.item || '';
  form.value.subject_item = choice?.item || ''; form.value.budget_subject = choice?.budget_subject || '';
}
function chooseCourse(course) {
  form.value.course_code = course?.code || '';
  form.value.course_name = course?.title || '';
}
function priorSubject(row) {
  const old = original.value.get(Number(row.id));
  const cents = row === form.value ? budgetCents(row.amount) : row.amount_cents;
  const sameCourse = old && (row.course_key === old.course_key || (old.source_key && row.plan_course_key === old.course_key));
  return sameCourse && (row.source_key || '') === (old.source_key || '') && cents != null && cents <= old.amount_cents && Number(old.subject_id || 0) === Number(row.subject_id || 0);
}
function rowProblem(row) {
  if (!row.course_key) return '请选择教务课程';
  const subject = subjectMap.value.get(Number(row.subject_id));
  if (!priorSubject(row) && (!subject || subjectUnavailable(subject))) return '请选择可由学院列支的科目';
  if (!row.practice_type || !row.organization_mode || !row.term || !row.expense_item) return '请填写实习类型、组织形式、执行学期和经费使用事项';
  if (row.amount_cents == null) return '请填写非负金额，最多两位小数';
  return '';
}
function keepRow() {
  const {amount:input,...row} = form.value;
  row.amount_cents = budgetCents(input);
  const problem = rowProblem(row);
  if (problem) { message.value = problem; return; }
  const index = draft.value.findIndex(r=>r.draftKey===row.draftKey);
  if (index < 0) draft.value.push(row); else draft.value.splice(index,1,row);
  submissionId = newRequestId(); form.value = null; message.value = '';
}
function removeRow(row) {
  draft.value = draft.value.filter(r=>r.draftKey!==row.draftKey);
  submissionId = newRequestId(); removing.value = null;
}
async function readSources() {
  const ticket = ++revision;
  search.value = '';
  busy.value = true; sources.value = null; picked.value = []; sourceActions.value = {}; message.value = '';
  try {
    const data = await props.request('/practice-budget/plan-sources?'+new URLSearchParams(filters.value));
    if (ticket === revision) sources.value = data.items;
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
function linkedRow(source) {
  return courseBudgets.value.get(source.course_key)?.manual.find(item=>item.row.draftKey===actionFor(source))?.row;
}
function addSources() {
  if (!readyToAdd.value) return;
  for (const source of selectedSources.value) {
    if (sourceReason(source)) continue;
    const link = {source_key:source.source_key,source_label:source.source_label,source_amount_cents:source.amount_cents};
    const bound = sourceRows.value.get(source.source_key);
    const target = linkedRow(source);
    if (bound) {
      const action = actionFor(source);
      Object.assign(bound,link);
      if (action==='update') bound.amount_cents = Number(source.amount_cents);
      if (action==='rebind') Object.assign(bound,{plan_course_key:source.plan_course_key,course_key:source.course_key,course_name:source.course_name,course_code:source.course_code});
    } else if (target) Object.assign(target,link);
    else {
      const subject = subjectMap.value.get(Number(source.subject_id));
      draft.value.push({...source,...link,id:0,draftKey:++sequence,subject_item:subject?.item,budget_subject:subject?.budget_subject});
    }
  }
  sources.value = null; picked.value = []; sourceActions.value = {}; submissionId = newRequestId();
  message.value = '所选来源已计入本次计划。请核对逐行科目、金额和剩余额度。';
}
function payload() {
  const rows = draft.value.map(row=>({
    id:row.id || 0, course_key:row.course_key, subject_id:row.subject_id || 0, source_key:row.source_key || '',
    practice_type:row.practice_type, organization_mode:row.organization_mode, student_count:row.student_count,
    term:row.term, expense_item:row.expense_item, amount:inputBudgetAmount(row.amount_cents), remark:row.remark || '',
  }));
  return {...filters.value,base_version_id:sheet.value.version_id,rows,request_id:submissionId};
}
async function toPreview() {
  if (busy.value) return;
  search.value = '';
  if (invalidRow.value >= 0) {
    message.value = '第 '+(invalidRow.value+1)+' 行：'+rowProblem(draft.value[invalidRow.value]); return;
  }
  if (overBudget.value) { message.value = '计划合计超过学院总预算，请先调整费用行。'; return; }
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    const data = await props.request('/practice-budget/plan-preview',{method:'POST',body:JSON.stringify(payload())});
    if (ticket===revision) preview.value = {...data,rows:data.rows.map((row,index)=>({...row,draftKey:draft.value[index].draftKey,source_amount_cents:draft.value[index].source_amount_cents}))};
  } catch (error) { if (ticket===revision) message.value = error.message; }
  finally { if (ticket===revision) busy.value = false; }
}
async function save() {
  if (!preview.value || preview.value.changed===false || busy.value) return;
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    const data = await props.request('/practice-budget/plan',{method:'POST',body:JSON.stringify(payload())});
    if (ticket !== revision) return;
    sheet.value = data; clearEditor(); historyOpen.value = false; showVersion.value = 0;
    message.value = data.saved_status === 'wait' ? '已提交审批，终审通过后生效。' : '已保存，当前版本已生效。';
    emit('changed');
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
async function cancelVersion() {
  if (busy.value || !reason.value.trim()) return;
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    await props.request('/workflow/cancel',{method:'POST',body:JSON.stringify({entity_type:'practice_expense_plan',entity_id:cancelId.value,reason:reason.value.trim()})});
    if (ticket !== revision) return;
    await reloadAfterChange();
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
async function reloadAfterChange(result) {
  await load();
  if (result?.imported_count != null && sheet.value) message.value = result.message || '已导入经费明细。';
  emit('changed');
}
function selectVersion(row) {
  showVersion.value = showVersion.value===Number(row.id) ? 0 : Number(row.id);
  cancelId.value = 0; reason.value = '';
}
watch([()=>props.year,()=>props.college.dep_id],load,{immediate:true});
watch(()=>editing.value || busy.value || !!cancelId.value, locked=>emit('locked',locked),{immediate:true});
onBeforeUnmount(()=>{++revision;emit('locked',false);});
defineExpose({refresh:load});
</script>

<template>
  <section class="expense-ledger-panel expense-sheet" aria-label="学院经费计划明细" :aria-busy="busy">
    <div class="expense-plan-bar">
      <div v-if="$slots.filters" class="expense-plan-scope"><slot name="filters" /></div>
      <div class="expense-plan-search">
        <Search :size="16" aria-hidden="true" />
        <input ref="searchInput" v-model="search" type="search" :aria-label="execution ? '搜索课程名称、月份或使用事项' : '搜索课程名称、使用事项或对照科目'"
          :placeholder="execution ? '搜索课程名称 / 月份 / 使用事项' : '搜索课程名称 / 使用事项 / 对照科目'" :disabled="!sheet || loading || !!preview || !!sources || !!form" @keydown.esc="search=''" />
        <button v-if="search" type="button" aria-label="清空搜索" @click="search=''; $refs.searchInput.focus()"><X :size="16" /></button>
      </div>
      <div v-if="!editing && (sheet?.execution || sheet?.can_edit)" class="expense-ledger-actions">
        <button v-if="sheet.execution" type="button" :disabled="busy || loading" @click="showPlan=!showPlan; search=''">{{ execution ? '查看课程计划' : '查看实施明细' }}</button>
        <button v-if="sheet.can_edit" type="button" :disabled="busy || loading" @click="begin(sheet.rows,true)"><ListPlus :size="16" />从项目或计划生成</button>
        <button v-if="sheet.can_edit" type="button" class="primary" :disabled="busy || loading" @click="begin(sheet.rows)"><SquarePen :size="15" />编辑计划</button>
      </div>
    </div>
    <p v-if="message" class="expense-ledger-status" role="status">{{ message }}</p>
    <p v-if="busy && !sheet" class="expense-ledger-status" role="status">正在读取学院计划…</p>
    <template v-if="sheet">
      <section class="expense-plan-budget" :class="{'is-over':overBudget}">
        <header>
          <h3>{{ college.dep_name }} · 经费计划表</h3>
          <span class="expense-plan-badge">{{ planNotice }}</span>
        </header>
        <dl class="expense-plan-metrics">
          <div><dt>学院总预算（元）</dt><dd>{{ limit == null ? '待核定' : money(limit) }}</dd></div>
          <div><dt>{{ execution ? '预扣及已批准占用' : '计划课程合计' }}（元）</dt><dd>{{ money(amount) }}</dd></div>
          <div><dt>{{ execution ? '学院剩余可用预算' : '未编制额度' }}（元）</dt><dd>{{ remaining == null ? '—' : money(remaining) }}</dd></div>
        </dl>
        <div v-if="limit != null" class="expense-plan-progress">
          <span>{{ execution ? '预算执行进度' : '计划编制进度' }}</span>
          <progress :value="overBudget ? 100 : percent" max="100" :aria-label="execution ? '预算执行进度' : '计划编制进度'"
            :aria-valuetext="overBudget ? '超出预算 '+money(-remaining)+' 元' : percent.toFixed(1)+'%'" />
          <strong v-if="limit > 0 || !overBudget">{{ percent.toFixed(1) }}%</strong>
          <strong v-if="overBudget">超支 {{ money(-remaining) }} 元</strong>
        </div>
      </section>
      <p v-if="!sheet.configured" class="expense-ledger-status">该预算年度尚未核定学院预算，请由学校在「实践经费预算」核定后编制。</p>
      <ExpenseExcelTools v-if="!editing" :key="showPlan" kind="lines" :request="request" :filters="{...filters,view:execution?'execution':'course'}" :can-import="sheet.can_edit" :disabled="busy || loading" @imported="reloadAfterChange">
        <template #summary>
          <div class="expense-plan-totals" role="status">
            {{ keyword ? '筛选结果' : '共' }} <strong>{{ filteredRows.length }}</strong> 条
            <span>合计 <strong>{{ money(filteredCents) }}</strong> 元</span>
          </div>
        </template>
      </ExpenseExcelTools>
      <div v-if="editing && !preview" class="expense-sheet-tools expense-ledger-actions">
        <button type="button" :disabled="busy || !!form || !!sources" @click="editRow(null)">新增费用行</button>
        <button type="button" :disabled="busy || !!form || !!sources" @click="readSources">从项目或计划生成</button>
        <button type="button" :disabled="busy" @click="clearEditor(); message=''">放弃本次修改</button>
        <div v-if="keyword" class="expense-plan-totals" role="status">筛选结果 {{ filteredRows.length }} 条，合计 {{ money(filteredCents) }} 元</div>
      </div>
      <section v-if="sources" class="expense-ledger-block expense-sheet-sources">
        <header class="expense-ledger-head"><div><h4>选择实际来源</h4><span>已选 {{ picked.length }} 行</span></div></header>
        <ExpenseLedgerTable storage-key="expense-plan-sources" :rows="sources" :columns="sourceColumns" row-key="source_key" :max-height="330" empty-text="该预算年度和学院没有可生成费用的计划或项目。">
          <template #pick="{row}"><label class="expense-source-check"><input v-model="picked" type="checkbox" :value="row.source_key" :disabled="!!sourceReason(row)" :aria-label="'选择'+row.source_label"></label></template>
          <template #source_label="{row}">{{ row.source_label }}<small v-if="row.binding_notice" class="expense-binding-note">{{ row.binding_notice }}</small></template>
          <template #method="{row}">
            <span v-if="sourceReason(row)">{{ sourceReason(row) }}</span>
            <div v-else-if="previousCourse(row)" class="expense-source-method">
              <strong>更新课程关联</strong>
              <small>{{ previousCourse(row).course_key }} → {{ row.course_key }} · {{ row.course_code }} {{ row.course_name }}</small>
              <small>原费用行转入新课程，保留 {{ money(previousCourse(row).amount_cents) }} 元，学院合计变化 0.00 元。</small>
            </div>
            <div v-else-if="sourceRows.has(row.source_key)" class="expense-source-method">
              <small>现额 {{ money(sourceRows.get(row.source_key).amount_cents) }} 元，来源额 {{ money(row.amount_cents) }} 元，相差 {{ sourceDelta(row)>0 ? '+' : '' }}{{ money(sourceDelta(row)) }} 元。</small>
              <select v-model="sourceActions[row.source_key]" :disabled="!picked.includes(row.source_key)" :aria-label="row.source_label+'金额处理'">
                <option disabled :value="undefined">请选择金额处理方式</option>
                <option value="update">更新已有行至来源金额</option><option value="keep">保留现有手调金额</option>
              </select>
            </div>
            <div v-else-if="courseBudgets.get(row.course_key)?.manual.length" class="expense-source-method">
              <select :value="actionFor(row)" :disabled="!picked.includes(row.source_key)" :aria-label="row.source_label+'计入方式'" @change="sourceActions[row.source_key]=$event.target.value==='add'?'add':Number($event.target.value)">
                <option disabled value="">请选择追加或关联已有费用行</option><option value="add">追加为独立费用行</option>
                <option v-for="m in courseBudgets.get(row.course_key).manual" :key="m.row.draftKey" :value="m.row.draftKey"
                  :disabled="selectedTargets.has(m.row.draftKey) && selectedTargets.get(m.row.draftKey)!==row.source_key">关联第 {{ m.number }} 行 · {{ m.row.expense_item || '待填事项' }} · {{ money(m.row.amount_cents) }} 元</option>
              </select>
              <small v-if="linkedRow(row)">保留原行 {{ money(linkedRow(row).amount_cents) }} 元，合计变化 0.00 元。<template v-if="row.amount_cents!=null">原行比来源{{ linkedRow(row).amount_cents>=row.amount_cents ? '多' : '少' }} {{ money(Math.abs(linkedRow(row).amount_cents-row.amount_cents)) }} 元。</template></small>
              <small v-else-if="actionFor(row)==='add'">{{ row.amount_cents==null ? '来源金额待填写' : '课程合计将增加 '+money(row.amount_cents)+' 元' }}</small>
              <small v-else>金额已含在现有预算时，请关联对应费用行。</small>
            </div>
            <span v-else>{{ row.amount_cents==null ? '追加费用行，金额待填写' : '追加费用行，增加 '+money(row.amount_cents)+' 元' }}</span>
          </template>
        </ExpenseLedgerTable>
        <p v-if="picked.length" class="expense-ledger-status">
          <template v-if="readyToAdd && addedCents!=null">本次合计变化 {{ addedCents>0 ? '+' : '' }}{{ money(addedCents) }} 元，计划合计将为 {{ money(amount+addedCents) }} 元，剩余 {{ money(limit-amount-addedCents) }} 元。</template>
          <template v-else>{{ readyToAdd ? '部分来源金额待填写，加入后请编辑金额。' : '请为所选来源确认计入或金额处理方式。' }}</template>
        </p>
        <footer class="expense-ledger-actions"><button type="button" @click="sources=null; picked=[]">取消</button><button type="button" class="primary" :disabled="!readyToAdd" @click="addSources">加入本次计划</button></footer>
      </section>
      <form v-if="form" class="expense-ledger-form" @submit.prevent="keepRow">
        <h4>{{ draft.some(r=>r.draftKey===form.draftKey) ? '调整费用行' : '新增费用行' }}</h4>
        <p v-if="form.source_label" class="expense-ledger-subtle">来源 {{ form.source_label }} · 课程随来源确定，可调整费用科目与金额。</p>
        <div class="expense-ledger-fields">
          <EducationCoursePicker class="wide" purpose="budget" v-model="form.course_key" :selected="{key:form.course_key,title:form.course_name,code:form.course_code}"
            :fetch-courses="fetchCourses" :dep-id="college.dep_id" :disabled="!!form.source_key" label="教务课程" required @select="chooseCourse" />
          <label><FormFieldLabel required help="最多 80 字">实习类型</FormFieldLabel><input v-model.trim="form.practice_type" list="expense-plan-types" required maxlength="80"><datalist id="expense-plan-types"><option v-for="t in ['认识实习','专业实习','生产实习','毕业实习','课内实践','毕业论文（设计）','实验实训','社会实践']" :key="t">{{ t }}</option></datalist></label>
          <label><FormFieldLabel required help="最多 80 字">组织形式</FormFieldLabel><input v-model.trim="form.organization_mode" list="expense-plan-modes" required maxlength="80"><datalist id="expense-plan-modes"><option v-for="m in ['集中实习','分散实习','集中项目','分散项目']" :key="m">{{ m }}</option></datalist></label>
          <label><FormFieldLabel :required="false" help="0 至 10000000 的整数">学生人数</FormFieldLabel><input v-model="form.student_count" type="number" min="0" max="10000000" step="1"></label>
          <label><FormFieldLabel required>执行学期</FormFieldLabel><select v-model="form.term" required><option disabled value="">请选择学期</option><option v-for="t in terms" :key="t">{{ t }}</option></select></label>
          <label class="wide"><FormFieldLabel :required="!!form.subject_id || !priorSubject(form)" :help="priorSubject(form) ? '可保留原行科目，变更时请选择学院可列支项' : '请选择启用且可由学院列支的事项'">对照科目</FormFieldLabel>
            <select v-model="form.subject_id" :required="!priorSubject(form)" @change="subjectChanged">
              <option value="" :disabled="!priorSubject(form)">{{ priorSubject(form) && !form.subject_id ? '保留原行未关联科目' : '请选择科目' }}</option>
              <option v-for="s in subjects" :key="s.id" :value="s.id" :disabled="!!subjectUnavailable(s)">{{ s.sort_order }}. {{ s.item }} · {{ s.budget_subject }}{{ subjectUnavailable(s) ? '（'+subjectUnavailable(s)+'）' : '' }}</option>
            </select>
          </label>
          <label><FormFieldLabel required help="非负金额，最多两位小数">预计金额（元）</FormFieldLabel><input v-model="form.amount" type="number" min="0" step="0.01" max="9999999999.99" required></label>
          <label class="wide"><FormFieldLabel required help="最多 500 字">经费使用事项</FormFieldLabel><input v-model.trim="form.expense_item" maxlength="500" required></label>
          <label><FormFieldLabel :required="false" help="最多 500 字">备注</FormFieldLabel><input v-model.trim="form.remark" maxlength="500"></label>
        </div>
        <footer class="expense-ledger-actions"><button type="button" @click="form=null">取消编辑行</button><button class="primary" type="submit">保留到本次计划</button></footer>
      </form>
      <p v-if="preview" class="expense-ledger-status">提交前预览 · 共 {{ draft.length }} 行，合计 {{ money(amount) }} 元，未编制额度 {{ money(limit-amount) }} 元。{{ preview.changed===false ? '与生效版本一致，可完成核对。' : sheet.direct ? '确认后新版本立即生效。' : '确认后提交本学院审批。' }}</p>
      <ExpensePlanRows :key="!!execution" :rows="filteredRows" :execution="!!execution" :editable="editing && !preview" :storage-key="execution?'expense-implementation-lines':'expense-plan-lines'"
        :empty-text="keyword ? '没有匹配的课程明细，请更换关键词或清空搜索。' : undefined">
        <template #actions="{row}"><div class="expense-ledger-actions">
          <template v-if="removing===row.draftKey"><button type="button" @click="removeRow(row)">确认移除</button><button type="button" @click="removing=null">取消</button></template>
          <template v-else><button type="button" :disabled="busy || !!form || !!sources" @click="editRow(row)">编辑</button><button type="button" :disabled="busy || !!form || !!sources" @click="removing=row.draftKey">移除</button></template>
        </div><small v-if="rowProblem(row)" class="expense-ledger-negative">{{ rowProblem(row) }}</small></template>
      </ExpensePlanRows>
      <footer v-if="editing" class="expense-sheet-tools expense-ledger-actions">
        <template v-if="preview"><button type="button" :disabled="busy" @click="preview=null">返回修改</button><button v-if="preview.changed===false" type="button" class="primary" @click="clearEditor();message='已保留当前生效计划。'">完成核对</button><button v-else type="button" class="primary" :disabled="busy" @click="save">{{ sheet.direct ? '确认保存并生效' : '确认提交审批' }}</button></template>
        <button v-else type="button" class="primary" :disabled="busy || !!form || !!sources || removing!=null" @click="toPreview">预览计划</button>
      </footer>
      <section v-if="!editing" class="expense-plan-history">
        <header class="expense-version-bar">
          <h4><History :size="16" />版本记录</h4>
          <template v-if="latest">
            <span>{{ sheet.version_no ? '当前生效 第 '+sheet.version_no+' 版' : '暂无生效版本' }}</span>
            <span class="expense-version-status">
              <template v-if="!latest.is_current">第 {{ latest.version_no }} 版 · </template>
              {{ latest.kind === 'direct' ? '学校保存，已生效' : latest.kind === 'baseline' ? '原有台账' : planStatus[latest.status] || latest.status }}
            </span>
            <span>{{ latest.kind === 'submitted' ? '提交时间' : '保存时间' }} {{ latest.created_at || '—' }}</span>
            <button type="button" :aria-expanded="historyOpen" :disabled="busy || !!cancelId" @click="historyOpen=!historyOpen; showVersion=0">
              {{ historyOpen ? '收起历史版本' : '展开历史版本' }}<ChevronDown :size="15" />
            </button>
          </template>
          <span v-else>暂无版本记录</span>
        </header>
        <ExpenseLedgerTable v-if="historyOpen" storage-key="expense-plan-versions" :rows="sheet.versions" :columns="versionColumns">
          <template #actions="{row}"><div class="expense-ledger-actions">
            <button type="button" :aria-expanded="showVersion===Number(row.id)" @click="selectVersion(row)">{{ showVersion===Number(row.id) ? '收起' : '查看版本' }}</button>
          </div></template>
        </ExpenseLedgerTable>
        <section v-if="historyOpen && version" class="expense-sheet-version">
          <header class="expense-ledger-head"><div><h4>第 {{ version.version_no }} 版明细</h4><span>{{ planStatus[version.status] }} · 合计 {{ money(version.total_cents) }} 元</span></div>
            <div class="expense-ledger-actions">
              <button v-if="sheet.can_edit && ['modify','cancelled'].includes(version.status) && Number(version.base_version_id)===Number(sheet.version_id)" type="button" :disabled="busy" @click="begin(version.rows)">按此版修改</button>
              <button v-if="version.can_cancel" type="button" :disabled="busy" @click="cancelId=version.id">撤回申请</button>
            </div>
          </header>
          <form v-if="cancelId" class="expense-ledger-form" @submit.prevent="cancelVersion"><label><FormFieldLabel required help="最多 2000 字">撤回原因</FormFieldLabel><input v-model.trim="reason" maxlength="2000" required></label>
            <footer class="expense-ledger-actions"><button type="button" :disabled="busy" @click="cancelId=0;reason=''">取消</button><button type="submit" :disabled="busy || !reason">确认撤回</button></footer>
          </form>
          <ExpensePlanRows :rows="version.rows" storage-key="expense-plan-version-lines" />
          <WorkflowHistory v-if="version.workflow" collapse-snapshots entity-type="practice_expense_plan" :entity-id="version.id" :instance-id="version.workflow.instance_id"
            :instance-revision="version.workflow.revision" :review-allowed="!!version.workflow.can_review" :account-id="accountId" :request="request" :backend-url="backendUrl" @updated="reloadAfterChange" />
        </section>
      </section>
    </template>
  </section>
</template>

<style scoped>
.expense-sheet { gap: 14px; font-variant-numeric: tabular-nums; }
.expense-plan-bar,.expense-plan-scope,.expense-plan-budget header,.expense-version-bar,.expense-plan-progress {
  display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; min-width: 0;
}
.expense-plan-scope :deep(.expense-ledger-filter) {
  grid-template-columns: auto minmax(0,1fr); align-items: center; min-width: 0; gap: 8px;
}
.expense-plan-scope :deep(select) { min-height: 36px; width: 128px; }
.expense-plan-scope :deep(label:last-child select) { width: 184px; }
.expense-plan-search {
  display: flex; align-items: center; gap: 8px; flex: 1 1 276px; min-width: 0; max-width: 360px; min-height: 36px;
  box-sizing: border-box; padding-inline: 10px 4px; color: var(--expense-muted); background: var(--expense-surface);
  border: 1px solid var(--expense-line); border-radius: 6px;
}
.expense-plan-search:focus-within { border-color: var(--expense-blue); }
.expense-plan-search input {
  flex: 1; min-width: 0; padding: 0; border: 0; outline: none; background: transparent;
  color: var(--expense-text); font: inherit; line-height: 32px;
}
.expense-plan-search input::placeholder { color: var(--expense-muted); }
.expense-plan-search input::-webkit-search-cancel-button { display: none; }
.expense-plan-search button,.expense-version-bar button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 30px; padding: 0;
  border: 0; background: none; font: inherit; color: var(--expense-blue); cursor: pointer;
}
.expense-plan-search button { width: 30px; color: inherit; }
.expense-plan-bar .expense-ledger-actions,.expense-plan-totals,.expense-version-bar button { margin-inline-start: auto; }
.expense-plan-bar .expense-ledger-actions button {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; padding-inline: 14px; font-weight: 500;
}
.expense-plan-bar button:not(:disabled):hover,.expense-sheet > :deep(.expense-excel-actions > button:not(:disabled):hover) { border-color: var(--expense-blue); color: var(--expense-blue); }
.expense-plan-bar button.primary:not(:disabled):hover { background: var(--ui-primary-hover); color: var(--ui-primary-contrast); }
.expense-plan-budget,.expense-plan-history { min-width: 0; border: 1px solid var(--expense-line); border-radius: 10px; }
.expense-plan-budget {
  display: grid; gap: 16px; padding: 16px 20px; background: color-mix(in srgb, var(--expense-subtle) 58%, var(--expense-surface));
}
.expense-plan-budget h3 { font-size: 16px; }
.expense-plan-budget header { justify-content: space-between; gap: 8px; }
.expense-plan-badge,.expense-version-status {
  padding: 3px 10px; border-radius: 12px; font-size: 12px; line-height: 1.5;
  color: var(--expense-blue); background: var(--expense-blue-soft);
}
.expense-plan-metrics { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); margin: 0; }
.expense-plan-metrics div + div { padding-inline-start: 8%; border-inline-start: 1px solid var(--expense-line); }
.expense-plan-metrics dt,.expense-plan-progress,.expense-version-bar,.expense-plan-totals { color: var(--expense-muted); }
.expense-plan-metrics dd { margin: 4px 0 0; font-size: 24px; line-height: 1.25; font-weight: 600; overflow-wrap: anywhere; }
.expense-plan-metrics div:nth-child(2) dd { color: var(--expense-blue); }
.expense-plan-progress { gap: 10px; font-size: 12px; }
.expense-plan-progress progress {
  appearance: none; flex: 1; min-width: 64px; height: 6px; overflow: hidden; border: 0;
  border-radius: 6px; background: var(--expense-line); color: var(--ui-primary);
}
.expense-plan-progress progress::-webkit-progress-bar { background: var(--expense-line); }
.expense-plan-progress progress::-webkit-progress-value { border-radius: 6px; background: currentColor; }
.expense-plan-progress progress::-moz-progress-bar { border-radius: 6px; background: currentColor; }
.expense-plan-progress strong { font-size: 13px; color: var(--expense-blue); }
.is-over .expense-plan-metrics div:last-child dd,.is-over .expense-plan-progress :is(strong,progress) { color: var(--ui-danger); }
.expense-plan-totals { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px; font-size: 13px; }
.expense-plan-totals strong { color: var(--expense-text); font-weight: 600; }
.expense-plan-totals span { margin-inline-start: 8px; padding-inline-start: 12px; border-inline-start: 1px solid var(--expense-line); }
.expense-plan-totals span strong { font-size: 15px; }
.expense-sheet > .expense-excel { margin-bottom: -4px; }
.expense-sheet > :deep(.expense-ledger-data) { border-radius: 8px; }
.expense-sheet > :deep(.expense-ledger-data .el-table__cell) { border-inline-end-color: transparent; }
.expense-sheet > :deep(.expense-ledger-data .el-table__body td.el-table__cell) { height: 46px; padding-block: 6px; }
.expense-sheet > :deep(.expense-ledger-data .el-table__header th.el-table__cell) { height: 38px; }
.expense-sheet > :deep(.expense-ledger-data .cell) { line-height: 20px; padding-inline: 10px; }
.expense-version-bar { gap: 8px 16px; padding: 10px 16px; }
.expense-version-bar h4 { display: inline-flex; align-items: center; gap: 8px; color: var(--expense-text); }
.expense-version-bar button[aria-expanded="true"] svg { transform: rotate(180deg); }
.expense-sheet-version { margin: 12px; }
.expense-sheet-sources { display: grid; }
@container expense (max-width: 980px) {
  .expense-plan-search { max-width: none; }
  .expense-plan-scope { flex: 1 1 auto; }
  .expense-plan-scope :deep(label:last-child) { flex: 1; }
  .expense-plan-scope :deep(label:last-child select) { width: 100%; }
}
@container expense (max-width: 700px) {
  .expense-plan-scope { display: grid; grid-template-columns: minmax(124px,2fr) minmax(0,3fr); width: 100%; gap: 8px; }
  .expense-plan-scope :deep(.expense-ledger-filter) { grid-template-columns: minmax(0,1fr); gap: 4px; }
  .expense-plan-scope :deep(select),.expense-plan-bar .expense-ledger-actions { width: 100%; }
  .expense-plan-scope :deep(select),.expense-plan-search,.expense-plan-bar .expense-ledger-actions button { min-height: 44px; }
  .expense-plan-bar .expense-ledger-actions { justify-content: flex-end; gap: 8px; }
  .expense-plan-bar .expense-ledger-actions button { padding-inline: 9px; }
  .expense-plan-budget { padding: 14px; gap: 12px; }
  .expense-plan-metrics dd { font-size: 18px; }
  .expense-version-bar { padding: 10px 12px; gap: 6px 10px; }
}
@container expense (max-width: 500px) {
  .expense-plan-metrics { grid-template-columns: 1fr; gap: 6px; }
  .expense-plan-metrics div { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .expense-plan-metrics div + div { padding: 0; border: 0; }
  .expense-plan-metrics dd { margin: 0; text-align: end; }
  .expense-plan-metrics dt { flex-shrink: 0; font-size: 12px; }
  .expense-plan-badge { border-radius: 6px; text-wrap: balance; }
  .expense-plan-totals { width: 100%; }
}
@container expense (max-width: 320px) {
  .expense-sheet > :deep(.expense-excel-actions) { column-gap: 6px; }
  .expense-sheet > :deep(.expense-excel-actions > button) { padding-inline: 6px; }
}
.expense-source-method { display:grid; gap:3px; min-width:0; }
.expense-binding-note { display:block; }
.expense-binding-note,.expense-source-method small { color:var(--expense-muted); }
.expense-source-method select { width:100%; box-sizing:border-box; max-width:100%; min-height:32px; color:inherit; background:var(--expense-surface); border:1px solid var(--expense-line); border-radius:5px; }
.expense-source-check { display:inline-grid; place-items:center; min-width:30px; min-height:30px; }
@container expense (max-width:620px) { .expense-source-method select,.expense-source-check { min-height:44px; } }
.expense-sheet-sources footer { padding: 8px 12px; justify-content: flex-end; }
.expense-sheet-version { border: 1px solid var(--expense-line); border-radius: 6px; min-width: 0; }
.expense-sheet-version .workflow-history { padding: 10px; }
.expense-ledger-block { gap: 8px; }
</style>
