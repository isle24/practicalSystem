<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { listDepartments } from '../academicCascade';
import { budgetCents, formatBudgetAmount as money, inputBudgetAmount } from '../expenseBudget';
import ExpenseExcelTools from './ExpenseExcelTools.vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import ExpensePlanSheet from './ExpensePlanSheet.vue';
import FormFieldLabel from './FormFieldLabel.vue';

defineOptions({inheritAttrs:false});
const props = defineProps({request:{type:Function,required:true},accountId:{type:[Number,String],required:true},backendUrl:Function});
const data=ref(null), year=ref(''), academicYear=ref(''), filterDep=ref(0), mode=ref('per_student'), rate=ref('130.00'), overrides=ref({});
const editSettings=ref(false), sheet=ref(null), sheetLocked=ref(false), message=ref(''), loading=ref(false), saving=ref(false);
let revision=0;
const departmentOptions = computed(() => listDepartments(data.value, 'expense'));
const selectedCollege=computed(()=>data.value?.colleges.find(c=>Number(c.dep_id)===filterDep.value));
const visibleColleges=computed(()=>filterDep.value ? data.value.colleges.filter(c=>Number(c.dep_id)===filterDep.value) : data.value?.colleges || []);
const count=c=>Number(c.calculation_count ?? c.student_count);
const columns=[
  {key:'dep_name',label:'学院',width:160}, {key:'calculation_count',label:'计算人数',width:110,align:'right',value:c=>count(c).toLocaleString('zh-CN')},
  {key:'enrolled_count',label:'在读人数',width:110,align:'right',value:c=>c.enrolled_count==null?'—':Number(c.enrolled_count).toLocaleString('zh-CN')},
  {key:'limit_cents',label:'原额度（元）',width:145,align:'right',value:c=>data.value.configured?money(c.limit_cents):'—'},
  {key:'available',label:'剩余可用预算（元）',width:160,align:'right',value:c=>c.has_allocation?money(c.limit_cents-c.held_cents-c.approved_cents):'—'},
  {key:'after',label:'调整后（元）',width:145,align:'right'}, {key:'difference',label:'差额（元）',width:120,align:'right'},
];
function predicted(c) {
  if (!editSettings.value) return c.limit_cents;
  const unit=budgetCents(rate.value);
  if (mode.value==='per_student') return unit==null ? null : Math.max(unit*count(c),c.manual_cents??0);
  if (Object.hasOwn(overrides.value,c.dep_id)) return budgetCents(overrides.value[c.dep_id]);
  return data.value.configured ? c.limit_cents : unit==null ? null : unit*count(c);
}
const totalAfter=computed(()=>{
  const values=(data.value?.colleges || []).map(predicted);
  return values.some(v=>v==null) ? null : values.reduce((sum,v)=>sum+v,0);
});
const changedBy=c=>data.value.configured && predicted(c)!=null ? predicted(c)-c.limit_cents : null;
function resetSettings(){
  academicYear.value=data.value.academic_year;
  mode.value=data.value.mode; rate.value=inputBudgetAmount(data.value.per_student_cents); overrides.value={}; editSettings.value=false;
}
function apply(d) {
  data.value=d; year.value=d.budget_year; resetSettings();
  if (d.colleges.length === 1 && departmentOptions.value.length) filterDep.value = Number(d.colleges[0].dep_id);
  else if (!departmentOptions.value.some(c => Number(c.dep_id) === filterDep.value)) filterDep.value = 0;
}
async function load(y=year.value){
  const ticket=++revision; message.value='';loading.value=true;
  const q=new URLSearchParams(); if(y) q.set('budget_year',y);
  try{const result=await props.request('/practice-budget/overview?'+q); if(ticket===revision)apply(result);}
  catch(error){if(ticket===revision){data.value=null; message.value=error.message;}}
  finally{if(ticket===revision)loading.value=false;}
}
function settings(){editSettings.value=true; message.value='';}
async function saveSettings(){
  if(saving.value)return;
  const ticket=++revision; saving.value=true; message.value='';
  try{
    const d=await props.request('/practice-budget/settings',{method:'POST',body:JSON.stringify({budget_year:year.value,academic_year:academicYear.value,dep_id:filterDep.value,
      mode:mode.value,per_student:rate.value,college_amounts:mode.value==='college'?overrides.value:{}})});
    if(ticket===revision){apply(d);message.value='学校预算已保存。';}
  }catch(error){if(ticket===revision)message.value=error.message;}
  finally{if(ticket===revision)saving.value=false;}
}
const canRefresh=computed(()=>!loading.value && !saving.value && !editSettings.value && !sheetLocked.value);
async function refresh(){await load(); if (sheet.value) await sheet.value.refresh();}
defineExpose({canRefresh,refresh});
onMounted(()=>load()); onBeforeUnmount(()=>revision++);
</script>

<template>
  <section class="practice-budget expense-ledger-panel" aria-label="实践经费预算" :aria-busy="loading || saving">
    <p v-if="message" class="expense-ledger-status" role="status">{{ message }}</p>
    <p v-if="!data && loading" class="expense-ledger-status" role="status">正在读取年度预算…</p>
    <template v-if="data">
      <form class="budget-allocation" @submit.prevent="editSettings && saveSettings()">
        <div class="expense-ledger-toolbar">
          <label class="expense-ledger-filter">预算年度（自然年）<select :value="year" :disabled="saving || loading || editSettings || sheetLocked" @change="load($event.target.value)"><option v-for="y in data.budget_years" :key="y" :value="y">{{ y }} 年</option></select></label>
          <label class="expense-ledger-filter"><FormFieldLabel :required="data.can_set_school ? true : undefined">关联学年</FormFieldLabel><select v-model="academicYear" required :disabled="!data.can_set_school || saving || loading || sheetLocked" @change="settings"><option v-for="y in data.years" :key="y">{{ y }}</option></select></label>
          <label class="expense-ledger-filter"><FormFieldLabel :required="data.can_set_school ? true : undefined">分配方式</FormFieldLabel><select v-model="mode" required :disabled="!data.can_set_school || saving || loading || sheetLocked" @change="settings(); if(mode==='college' && budgetCents(rate)==null) rate=inputBudgetAmount(data.per_student_cents)"><option value="per_student">按学生人数</option><option value="college">按学院定额</option></select></label>
          <label class="expense-ledger-filter"><FormFieldLabel :required="data.can_set_school && mode==='per_student' ? true : undefined">每人预算（元）</FormFieldLabel><input v-model="rate" class="expense-ledger-number" :disabled="!data.can_set_school || mode==='college' || saving || loading || sheetLocked" type="number" inputmode="decimal" min="0" step="0.01" max="9999999999.99" required @input="settings"></label>
          <label class="expense-ledger-filter">筛选学院<select v-model.number="filterDep" :disabled="saving || loading || sheetLocked">
            <option v-if="data.colleges.length !== 1 || !departmentOptions.length" :value="0">全部可见学院</option>
            <option v-if="selectedCollege && !departmentOptions.includes(selectedCollege)" hidden :value="filterDep">{{ selectedCollege.dep_name }}</option>
            <option v-for="c in departmentOptions" :key="c.dep_id" :value="Number(c.dep_id)">{{ c.dep_name }}</option>
          </select></label>
        </div>
        <div class="budget-allocation-note">
          <strong>{{ data.can_set_school ? '全校' : '可见学院' }}调整后合计 {{ totalAfter==null ? '—' : money(totalAfter) }} 元</strong>
          <span>预算按 {{ year }} 年 1 月 1 日至 12 月 31 日核算。关联学年用于匹配未选年度的历史项目，实施申请按申请人选择的预算年度扣减。</span>
          <span>{{ data.counted_at ? '计算人数核定于 '+data.counted_at+'。' : '首次保存时核定计算人数，当前为试算。' }}在读人数按现有学籍去重统计。人均额度使用计算人数。</span>
        </div>
        <div class="expense-ledger-block">
          <header class="expense-ledger-head">
            <div><h3>学院预算分配</h3><span>附件 1 · {{ visibleColleges.length }} 个学院</span></div>
            <div v-if="editSettings" class="expense-ledger-actions"><span>尚未保存</span><button type="button" :disabled="saving" @click="resetSettings">取消调整</button><button class="primary" :disabled="saving || totalAfter==null" type="submit">保存学校预算</button></div>
            <button v-else-if="data.can_set_school" type="button" :disabled="saving || loading || sheetLocked" @click="settings">调整学校预算</button>
          </header>
          <ExpenseExcelTools kind="allocation" :request="request" :filters="{budget_year:year,dep_id:filterDep}" :can-import="data.can_set_school" :disabled="!canRefresh" @imported="refresh" />
          <ExpenseLedgerTable storage-key="expense-college-allocation" :columns="columns" :rows="visibleColleges" row-key="dep_id" :max-height="330" empty-text="当前账号没有可见学院。">
            <template #dep_name="{row}"><button v-if="!editSettings" type="button" class="expense-ledger-link" :disabled="loading || saving || sheetLocked" :aria-label="'查看'+row.dep_name+'课程经费'" @click="filterDep=Number(row.dep_id)">{{ row.dep_name }}</button><strong v-else>{{ row.dep_name }}</strong></template>
            <template #after="{row}"><input v-if="row.dep_id && editSettings && mode==='college'" class="expense-ledger-number" type="number" inputmode="decimal" min="0" step="0.01" required max="9999999999.99" :disabled="saving"
              :aria-label="row.dep_name+'预算总金额'" :value="Object.hasOwn(overrides,row.dep_id)?overrides[row.dep_id]:inputBudgetAmount(predicted(row))" @input="overrides[row.dep_id]=$event.target.value"><b v-else-if="row.dep_id">{{ predicted(row)==null ? '—' : money(predicted(row)) }}</b></template>
            <template #difference="{row}"><span :class="{'expense-ledger-negative':changedBy(row)<0}">{{ changedBy(row)==null ? '—' : (changedBy(row)>0 ? '+' : '')+money(changedBy(row)) }}</span></template>
          </ExpenseLedgerTable>
        </div>
      </form>
      <template v-if="selectedCollege && !editSettings">
        <dl class="expense-ledger-summary"><div><dt>待审批预扣（元）</dt><dd>{{ money(selectedCollege.held_cents) }}</dd></div><div><dt>已批准占用（元）</dt><dd>{{ money(selectedCollege.approved_cents) }}</dd></div></dl>
        <ExpensePlanSheet ref="sheet" :key="year+':'+selectedCollege.dep_id" :request="request" :account-id="accountId" :backend-url="backendUrl" :year="year" :academic-year="data.academic_year" :years="data.years" :college="selectedCollege" @locked="sheetLocked=$event" @changed="load()" />
      </template>
      <p v-else-if="data.colleges.length && !editSettings" class="expense-ledger-subtle">选择学院名称，查看该学院的课程经费使用计划。</p>
    </template>
  </section>
</template>

<style scoped>
.budget-allocation { display:grid; gap:10px; min-width:0; }
.budget-allocation .expense-ledger-filter { flex: 1 1 125px; min-width: 0; }
.budget-allocation-note { display:flex; flex-wrap:wrap; align-items:center; gap:4px 16px; padding:0 2px; }
.budget-allocation-note strong { color:var(--expense-blue); font-size:14px; }
.budget-allocation-note span { color:var(--expense-muted); font-size:12px; }
</style>
