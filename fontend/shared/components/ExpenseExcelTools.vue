<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { formatBudgetAmount } from '../expenseBudget';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import WorkflowHistory from './WorkflowHistory.vue';

const props = defineProps({
  request: { type: Function, required: true }, kind: { type: String, required: true },
  filters: { type: Object, default: () => ({}) }, canImport: Boolean, canExport: { type: Boolean, default: true },
  accountId: [Number, String], backendUrl: Function, disabled: Boolean,
});
const emit = defineEmits(['imported']);
const attachmentNumber = computed(()=>({allocation:1,subjects:2,plan:3,lines:3})[props.kind]);
const input = ref(null), file = ref(null), result = ref(null), notice = ref(''), busy = ref(false);
const reviewItems = ref([]), reviewing = ref(null);
const parameters = computed(() => Object.fromEntries(Object.entries({kind:props.kind, ...props.filters})
  .filter(([,value]) => value != null && value !== '')));
const resultColumns = [
  {key:'sheet',label:'工作表'}, {key:'row_number',label:'行号',width:76},
  {key:'label',label:'导入内容',width:240,wide:true}, {key:'errors',label:'校验结果',width:220,wide:true,value:r=>r.errors?.join('、') || '可导入'},
];
let revision = 0;
function clear() {
  revision++; file.value = null; result.value = null; notice.value = ''; busy.value = false;
  reviewItems.value = []; reviewing.value = null;
  if (input.value) input.value.value = '';
}
watch(() => JSON.stringify(parameters.value), clear);
onBeforeUnmount(() => revision++);

async function exportFile(layout) {
  if (busy.value) return;
  const ticket = ++revision;
  busy.value = true; notice.value = '';
  try {
    const params = layout ? {...parameters.value,layout} : parameters.value;
    const data = await props.request('/practice-budget/excel-export', {method:'POST',body:JSON.stringify(params)});
    if (ticket === revision) notice.value = '导出任务已创建' + (data.task?.id ? '（#' + data.task.id + '）' : '') + '，请到下载中心领取 Excel。';
  } catch (error) { if (ticket === revision) notice.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
async function importFile(preview) {
  if (busy.value || !file.value || (!preview && !result.value?.can_import)) return;
  const ticket = ++revision;
  const body = new FormData();
  for (const [key,value] of Object.entries(parameters.value)) body.set(key,String(value));
  body.set('file',file.value); body.set('preview',preview ? '1' : '0');
  if (!preview) body.set('preview_token',result.value.preview_token);
  busy.value = true; notice.value = '';
  try {
    const data = await props.request('/practice-budget/excel-import',{method:'POST',body});
    if (ticket !== revision) return;
    if (preview || !data.can_import) {
      result.value = data;
      notice.value = data.message || (data.can_import ? '请核对预览后确认导入。' : '请按行号修正文件后重新预览。');
      return;
    }
    file.value = null; input.value.value = ''; result.value = null;
    reviewItems.value = data.review_items || []; reviewing.value = null;
    notice.value = data.message || (reviewItems.value.length ? '审批意见已读取，请逐项确认。' : '已导入 ' + data.imported_count + ' 行。');
    if (!reviewItems.value.length) emit('imported',data);
  } catch (error) { if (ticket === revision) notice.value = error.message; }
  finally { if (ticket === revision) busy.value = false; }
}
function choose(event) {
  const selected = event.target.files?.[0];
  if (!selected) return;
  clear();
  if (!/\.xlsx?$/i.test(selected.name) || selected.size>10*1024*1024) { notice.value='请选择不超过 10 MB 的 .xls 或 .xlsx 文件。'; return; }
  file.value = selected; importFile(true);
}
function reviewDone() {
  reviewItems.value = reviewItems.value.filter(item => item.task_id !== reviewing.value?.task_id);
  reviewing.value = null; notice.value = '该项审批已办理。';
  emit('imported');
}
</script>

<template>
  <div v-if="canImport || canExport" class="expense-excel" :aria-busy="busy">
    <div class="expense-excel-actions">
      <template v-if="canExport">
        <button v-if="attachmentNumber" type="button" :class="{primary:kind!=='lines'}" :disabled="disabled || busy" @click="exportFile('official')">导出附件 {{ attachmentNumber }}</button>
        <button type="button" :disabled="disabled || busy" @click="exportFile(attachmentNumber ? 'maintenance' : undefined)">{{ attachmentNumber ? '导出维护表' : '导出 Excel' }}</button>
      </template>
      <template v-if="canImport">
        <input ref="input" type="file" hidden accept=".xlsx,.xls" aria-label="选择经费 Excel 文件" @change="choose">
        <button type="button" :disabled="disabled || busy" title="选择 .xls 或 .xlsx 文件，最多 10 MB，先预览后确认" @click="input.click()">导入 Excel</button>
      </template>
      <span v-if="busy" role="status">处理中…</span>
      <span v-if="notice" role="status">{{ notice }}</span>
      <slot name="summary" />
    </div>
    <section v-if="result" class="expense-excel-preview">
      <header><strong>导入预览</strong><span>{{ file?.name }} · {{ result.row_count }} 行</span></header>
      <div v-for="college in result.colleges || []" :key="college.dep_id" class="expense-excel-summary">
        {{ college.dep_name }} · 学院额度 {{ formatBudgetAmount(college.limit_cents) }} 元 · 计划合计 {{ formatBudgetAmount(college.total_cents) }} 元 · 未编制额度 {{ formatBudgetAmount(college.remaining_cents) }} 元
      </div>
      <ul v-if="result.errors?.length" class="expense-excel-errors"><li v-for="(error,i) in result.errors" :key="i">{{ error.sheet }} {{ error.row_number ? '第 '+error.row_number+' 行' : '' }} {{ error.message }}</li></ul>
      <ExpenseLedgerTable v-if="result.items?.length" :storage-key="'expense-import-'+kind" :rows="result.items" :columns="resultColumns" :max-height="250" row-key="" />
      <footer><button type="button" :disabled="busy" @click="clear">取消</button><button type="button" class="primary" :disabled="disabled || busy || !result.can_import" @click="importFile(false)">{{ kind === 'inbox' ? '读取待确认意见' : '确认导入' }}</button></footer>
    </section>
    <section v-if="reviewItems.length" class="expense-excel-preview">
      <header><strong>逐项确认审批</strong><span>还有 {{ reviewItems.length }} 条</span></header>
      <div v-for="item in reviewItems" :key="item.task_id" class="expense-excel-review">
        <button type="button" @click="reviewing = reviewing?.task_id === item.task_id ? null : item">{{ item.title }} · {{ item.action === 'accept' ? '通过' : '退回' }}{{ item.signature_required ? ' · 需要签名' : '' }}</button>
        <p v-if="item.opinion">审批意见 {{ item.opinion }}</p>
      </div>
      <WorkflowHistory v-if="reviewing" :key="reviewing.task_id" :entity-type="reviewing.entity_type || filters.entity_type" :entity-id="reviewing.entity_id"
        :task-id="reviewing.task_id" :instance-id="reviewing.instance_id" :instance-revision="reviewing.revision"
        :initial-decision="reviewing.action" :initial-opinion="reviewing.opinion" :request="request" :account-id="accountId" :backend-url="backendUrl" @updated="reviewDone" />
    </section>
  </div>
</template>

<style scoped>
.expense-excel,.expense-excel-preview { display: grid; gap: 8px; min-width: 0; }
.expense-excel-actions,.expense-excel-preview header,.expense-excel-preview footer { display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap; }
.expense-excel-preview { padding: 12px; border: 1px solid var(--expense-line,var(--app-line)); border-radius: 8px; background: var(--expense-surface,var(--app-surface)); }
.expense-excel-preview footer { justify-content: flex-end; }
.expense-excel-actions span,.expense-excel-preview header span,.expense-excel-review p { color: var(--expense-muted,var(--app-text-secondary)); font-size: 12px; }
.expense-excel-errors,.expense-excel-summary { margin: 0; font-size: 13px; }
.expense-excel-errors { max-height: 160px; overflow: auto; color: var(--danger,var(--app-danger,#b33345)); }
.expense-excel button { min-height: 30px; padding: 4px 10px; font: inherit; font-size: 13px; color: inherit; background: var(--expense-surface,var(--app-surface)); border: 1px solid var(--expense-line,var(--app-line)); border-radius: 6px; cursor: pointer; }
.expense-excel button.primary { color: #fff; background: #165dff; border-color: #165dff; }
.expense-excel button:disabled { opacity: .5; cursor: default; }
@container expense (max-width: 620px) { .expense-excel button { min-height: 44px; } }
</style>
