<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { subjectUnavailable } from '../expenseBudget';
import ExpenseExcelTools from './ExpenseExcelTools.vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import FormFieldLabel from './FormFieldLabel.vue';

defineOptions({inheritAttrs:false});
const props = defineProps({ request: { type: Function, required: true } });
const subjects = ref([]), canManage = ref(false), busy = ref(false), message = ref(''), form = ref(null);
let revision = 0;
const columns = computed(() => [
  {key:'sort_order',label:'序号',width:68}, {key:'direction',label:'使用方向',width:135},
  {key:'item',label:'具体事项',width:175,wide:true}, {key:'budget_subject',label:'预算科目',width:160},
  {key:'operating_cost',label:'是否计入教学日常运行支出',width:200}, {key:'evidence',label:'主要报销依据',width:210,wide:true},
  {key:'enabled',label:'状态',width:85,value:r=>Number(r.enabled) ? '启用' : '停用'},
  ...(canManage.value ? [{key:'actions',label:'操作',width:85,fixed:'right'}] : []),
]);
async function load() {
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    const data = await props.request('/practice-budget/subjects');
    if (ticket === revision) { subjects.value = data.items; canManage.value = data.can_manage; }
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
function edit(row) {
  message.value = '';
  form.value = row ? {...row, enabled:Number(row.enabled)} : {id:0,sort_order:Math.max(0,...subjects.value.map(s=>Number(s.sort_order)))+1,
    direction:'',item:'',budget_subject:'',operating_cost:'是',evidence:'',enabled:1};
}
async function save() {
  if (busy.value) return;
  const ticket = ++revision; busy.value = true; message.value = '';
  try {
    await props.request('/practice-budget/subject',{method:'POST',body:JSON.stringify(form.value)});
    if (ticket !== revision) return;
    form.value = null; await load();
    if (!message.value) message.value = '已保存预算科目。';
  } catch (error) { if (ticket === revision) message.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
const canRefresh = computed(() => !busy.value && !form.value);
defineExpose({canRefresh,refresh:load});
onMounted(load); onBeforeUnmount(()=>revision++);
</script>

<template>
  <section class="expense-ledger-panel" aria-label="预算科目对照表" :aria-busy="busy">
    <p v-if="message" class="expense-ledger-status" role="status">{{ message }}</p>
    <div class="expense-ledger-block">
      <header class="expense-ledger-head"><div><h3>预算科目对照表</h3><span>附件 2 · {{ subjects.length }} 项</span></div>
        <button v-if="canManage" type="button" class="primary" :disabled="busy || !!form" @click="edit()">新增科目</button></header>
      <ExpenseExcelTools kind="subjects" :request="request" :can-import="canManage" :disabled="busy || !!form" @imported="load" />
      <form v-if="form" class="expense-ledger-form" @submit.prevent="save">
        <h4>{{ form.id ? '编辑科目' : '新增科目' }}</h4>
        <div class="expense-ledger-fields">
          <label><FormFieldLabel required>序号</FormFieldLabel><input v-model.number="form.sort_order" type="number" min="1" max="99999" step="1" required></label>
          <label><FormFieldLabel required>使用方向</FormFieldLabel><input v-model.trim="form.direction" maxlength="100" required></label>
          <label><FormFieldLabel required>具体事项</FormFieldLabel><input v-model.trim="form.item" maxlength="500" required></label>
          <label><FormFieldLabel required>预算科目</FormFieldLabel><input v-model.trim="form.budget_subject" maxlength="180" required></label>
          <label><FormFieldLabel required>是否计入教学日常运行支出</FormFieldLabel><select v-model="form.operating_cost" required><option>是</option><option>是（统筹列支）</option><option>否</option></select></label>
          <label><FormFieldLabel required>状态</FormFieldLabel><select v-model.number="form.enabled" required><option :value="1">启用</option><option :value="0">停用</option></select></label>
          <label class="wide"><FormFieldLabel required>主要报销依据</FormFieldLabel><textarea v-model.trim="form.evidence" maxlength="1000" rows="2" required></textarea></label>
        </div>
        <footer class="expense-ledger-actions"><button type="button" :disabled="busy" @click="form=null">取消</button><button type="submit" class="primary" :disabled="busy">保存科目</button></footer>
      </form>
      <ExpenseLedgerTable storage-key="expense-budget-subjects" :columns="columns" :rows="subjects" empty-text="暂无预算科目。">
        <template #operating_cost="{row}">{{ row.operating_cost }}<small v-if="subjectUnavailable(row)" class="expense-subject-reason">{{ subjectUnavailable(row) }}</small></template>
        <template #actions="{row}"><button type="button" class="expense-ledger-button" :disabled="busy || !!form" @click="edit(row)">编辑</button></template>
      </ExpenseLedgerTable>
    </div>
  </section>
</template>

<style scoped>
.expense-subject-reason { display: block; color: var(--expense-muted); }
</style>
