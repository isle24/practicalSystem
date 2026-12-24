<script setup>
import { computed } from 'vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import { formatBudgetAmount } from '../expenseBudget';

const props = defineProps({
  rows: { type: Array, required: true }, editable: Boolean, execution: Boolean, storageKey: { type: String, required: true },
  emptyText: { type: String, default: '该学院本学年暂无课程费用明细。' },
});
const rowIdentity = computed(()=>props.execution ? 'source_key' : props.rows.every(r=>r.draftKey) ? 'draftKey' : props.rows.every(r=>Number(r.id)>0) ? 'id' : '');
const columns = computed(() => [
  {key:'course_name',label:'课程（环节）',width:164,wide:true}, {key:'practice_type',label:'实习类型',width:84},
  {key:'organization_mode',label:'组织形式',width:88}, {key:'student_count',label:'学生人数',width:78,align:'right'},
  {key:'term',label:'执行学期',width:110},
  ...(props.execution ? [{key:'month',label:'月份',width:72,value:r=>r.month ? r.month+'月' : '—'}] : []),
  {key:'expense_item',label:'经费使用事项',width:194,wide:true},
  ...(props.execution ? [] : [{key:'subject_item',label:'对照科目',width:148}]),
  {key:'amount_cents',label:props.execution?'金额（元）':'预计金额（元）',width:128,align:'right',value:r=>r.amount_cents == null ? '待填写' : formatBudgetAmount(r.amount_cents)},
  {key:'source_label',label:props.execution?'实施申请或任务':'项目或计划来源',width:164,wide:true},
  {key:'remark',label:'备注',width:150,value:r=>r.remark || '—',wide:true},
  ...(props.editable ? [{key:'actions',label:'操作',width:150,fixed:'right'}] : []),
]);
</script>

<template>
  <ExpenseLedgerTable show-index :columns="columns" :rows="rows" :storage-key="storageKey" :row-key="rowIdentity" :empty-text="emptyText">
    <template #course_name="{row}"><strong>{{ row.course_name || row.course_key || '待选课程' }}</strong><small v-if="row.course_code">{{ row.course_code }}</small></template>
    <template #subject_item="{row}">{{ row.subject_item || row.budget_subject || '—' }}<small v-if="row.subject_item && row.budget_subject">{{ row.budget_subject }}</small></template>
    <template #source_label="{row}">{{ row.source_label || (execution ? '—' : '手工录入') }}<small v-if="row.source_amount_cents!=null">来源原额 {{ formatBudgetAmount(row.source_amount_cents) }} 元</small></template>
    <template #actions="{row,index}"><slot name="actions" :row="row" :index="index" /></template>
  </ExpenseLedgerTable>
</template>

<style scoped>
strong { font-weight: 550; }
small { display: block; color: var(--expense-muted,var(--app-text-secondary)); font-size: 12px; }
</style>
