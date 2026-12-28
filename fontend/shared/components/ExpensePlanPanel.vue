<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { listDepartments } from '../academicCascade';
import { formatBudgetAmount as money } from '../expenseBudget';
import ExpenseExcelTools from './ExpenseExcelTools.vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import ExpensePlanSheet from './ExpensePlanSheet.vue';

const props = defineProps({
  request:{type:Function,required:true}, accountId:{type:[Number,String],required:true}, backendUrl:Function, canManage:Boolean, collegeDetails:Boolean,
});
const emit = defineEmits(['open-college']);
const matrix = ref(null), year = ref(''), department = ref(0), openDepartment = ref(0), sheet = ref(null);
const busy = ref(false), locked = ref(false), message = ref('');
let revision = 0;
const departmentOptions = computed(() => listDepartments(matrix.value, 'expense'));
const selected = computed(()=>matrix.value?.departments.find(c=>Number(c.dep_id)===openDepartment.value));
const columns = computed(()=>[
  {key:'dep_name',label:'学院',width:170,wide:true}, {key:'limit_cents',label:'学院总预算（元）',width:150,align:'right',value:r=>money(r.limit_cents)},
  ...(matrix.value?.columns || []).map(c=>({key:c.key,label:c.label+(c.code ? '（'+c.code+'）' : ''),width:145,align:'right',
    mobileVisible:r=>Object.hasOwn(r.course_amounts,c.key) || !!r.course_sources?.[c.key]?.count})),
  {key:'total_cents',label:'课程合计（元）',width:145,align:'right',value:r=>money(r.total_cents)},
  {key:'remaining_cents',label:'未编制额度（元）',width:145,align:'right',value:r=>money(r.remaining_cents)},
]);
function sourceReference(source) {
  if (source.missing_count >= source.count) return '参考金额待填（'+source.count+' 笔）';
  const known = money(source.known_cents)+' 元';
  return source.missing_count ? '已知参考 '+known+'，另有 '+source.missing_count+' 笔待填' : '项目参考 '+known;
}
function selectDepartment(id) {
  if (id) openDepartment.value = id;
  load(year.value, id);
}
watch(() => props.collegeDetails, visible => {
  if (visible && !busy.value && department.value) openDepartment.value = department.value;
});
async function load(y=year.value, id=department.value) {
  const ticket = ++revision; busy.value = true; message.value = '';
  const params = new URLSearchParams();
  if (y) params.set('budget_year',y);
  if (id) params.set('dep_id',id);
  try {
    const data = await props.request('/practice-budget/matrix?'+params);
    if (ticket!==revision) return;
    const choices = listDepartments(data, 'expense');
    if (id && !choices.some(d => Number(d.dep_id) === id)) return load(data.budget_year, 0);
    matrix.value = data;
    year.value = data.budget_year;
    department.value = Number(id || (data.departments.length === 1 && choices.length ? choices[0].dep_id : 0));
    const target = !props.collegeDetails && department.value ? department.value : openDepartment.value;
    openDepartment.value = choices.some(c => Number(c.dep_id) === target) ? target : Number(choices[0]?.dep_id || 0);
  } catch (error) { if (ticket===revision) { matrix.value=null; message.value=error.message; } }
  finally { if (ticket===revision) busy.value=false; }
}
async function refresh() { await load(); if (sheet.value) await sheet.value.refresh(); }
const canRefresh = computed(()=>!busy.value && !locked.value);
defineExpose({canRefresh,refresh});
onMounted(()=>load()); onBeforeUnmount(()=>revision++);
</script>

<template>
  <section class="expense-ledger-panel" :aria-label="collegeDetails ? '经费计划表' : '经费汇总'" :aria-busy="busy">
    <p v-if="message" class="expense-ledger-status" role="status">{{ message }}</p>
    <p v-if="busy && !matrix" class="expense-ledger-status">正在读取经费使用计划…</p>
    <template v-if="matrix">
      <div v-if="!collegeDetails || !selected" class="expense-ledger-toolbar expense-plan-filters">
        <label class="expense-ledger-filter">预算年度（自然年）<select :value="year" :disabled="busy || locked" @change="load($event.target.value, 0)"><option v-for="y in matrix.budget_years" :key="y" :value="y">{{ y }} 年</option></select></label>
        <label v-if="!collegeDetails" class="expense-ledger-filter">学院范围<select :value="department" :disabled="busy || locked" @change="selectDepartment(Number($event.target.value))">
          <option v-if="matrix.departments.length !== 1 || !departmentOptions.length" :value="0">全部可见学院</option>
          <option v-for="dep in departmentOptions" :key="dep.dep_id" :value="dep.dep_id">{{ dep.dep_name }}</option>
        </select></label>
      </div>
      <div v-if="!collegeDetails" class="expense-ledger-block">
        <header class="expense-ledger-head"><div><h3>经费汇总</h3><span>附件 3 · {{ matrix.colleges.length }} 个学院 · {{ matrix.columns.length }} 门课程 · 金额单位为元</span><span>此处汇总课程计划。点击学院名称查看实施占用和可用余额。</span></div></header>
        <p v-if="!matrix.configured" class="expense-ledger-status">本年度尚未核定。学院额度按计算人数试算，请先在「实践经费预算」核定。</p>
        <ExpenseExcelTools kind="plan" :request="request" :filters="{budget_year:year,dep_id:department}" :can-import="canManage && matrix.configured" :disabled="busy || locked" @imported="refresh" />
        <ExpenseLedgerTable storage-key="expense-plan-matrix" :columns="columns" :rows="matrix.colleges" row-key="dep_id" empty-text="当前范围没有可见学院。">
          <template #dep_name="{row}"><button type="button" class="expense-ledger-link" :disabled="busy || locked" :title="'查看' + row.dep_name + '经费明细'"
            @click="openDepartment=Number(row.dep_id); emit('open-college')">{{ row.dep_name }}</button></template>
          <template v-for="c in matrix.columns" #[c.key]="{row}">
            <span v-if="Object.hasOwn(row.course_amounts,c.key)">{{ money(row.course_amounts[c.key]) }}</span>
            <span v-else-if="row.course_sources?.[c.key]?.count" class="expense-course-pending">
              <strong>待编制</strong><small>{{ sourceReference(row.course_sources[c.key]) }}</small>
            </span>
            <span v-else>—</span>
          </template>
        </ExpenseLedgerTable>
      </div>
      <p v-if="collegeDetails && !selected" class="expense-ledger-status">当前范围没有可见学院。</p>
      <ExpensePlanSheet v-if="selected && (collegeDetails || locked)" v-show="collegeDetails" ref="sheet" :key="year+':'+selected.dep_id" :request="request" :account-id="accountId" :backend-url="backendUrl" :college="selected"
        :year="year" :academic-year="matrix.academic_year" :years="matrix.years" :loading="busy" @locked="locked=$event" @changed="load()">
        <template #filters>
          <label class="expense-ledger-filter">预算年度（自然年）<select :value="year" :disabled="busy || locked" @change="load($event.target.value, 0)">
            <option v-for="y in matrix.budget_years" :key="y" :value="y">{{ y }} 年</option>
          </select></label>
          <label class="expense-ledger-filter">学院<select v-model.number="openDepartment" :disabled="busy || locked">
            <option v-if="!departmentOptions.includes(selected)" hidden :value="openDepartment">{{ selected.dep_name }}</option>
            <option v-for="dep in departmentOptions" :key="dep.dep_id" :value="Number(dep.dep_id)">{{ dep.dep_name }}</option>
          </select></label>
        </template>
      </ExpensePlanSheet>
    </template>
  </section>
</template>

<style scoped>
.expense-plan-filters { grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr)); }
.expense-course-pending { display:grid; gap:2px; line-height:1.4; }
.expense-course-pending strong { font-weight:550; }
.expense-course-pending small { color:var(--expense-muted); font-size:12px; white-space:normal; }
</style>
