<script setup>
import { inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import { supervisorChoices, supervisorKey } from '../../baseVisitSchedule';
import PagedChoice from '../PagedChoice.vue';

const props = defineProps({
  kind: String, label: String, value: [Number, String], selected: String, disabled: Boolean,
  required: Boolean, people: Array, department: [Number, String],
});
const emit = defineEmits(['select']);
const { api } = inject(visitContext);
const placeholders = {
  base: '搜索基地名称、编号或学院',
  plan: '搜索基地或人员',
  participant: '搜索姓名、工号、单位或角色',
  supervisor: '搜索姓名、工号或单位',
  contact: '搜索姓名、账号、单位或手机',
};

function toOption(row) {
  if (props.kind === 'plan') return { value: Number(row.id), label: row.base_name, detail: [row.visit_date, row.teacher_name, '#' + row.id].filter(Boolean).join(' · ') };
  if (props.kind === 'base') return {
    value: Number(row.id), label: row.name, detail: [row.dep_name, row.base_category].filter(Boolean).join(' · '),
    disabled: Boolean(row.disabled_reason), reason: row.disabled_reason,
  };
  const value = props.kind === 'supervisor' ? supervisorKey(row) : Number(row.account_id);
  const chosen = props.kind === 'participant' && props.people.some(person => Number(person.account_id) === value);
  return {
    value, label: row.name || '账号 #' + value,
    detail: [row.dep_name || row.organization_name, row.teacher_num || row.mobile, row.supervisor_teacher_id ? '教师档案' : ''].filter(Boolean).join(' · '),
    disabled: chosen, reason: chosen ? '已选择' : '',
  };
}

async function loadPage({ keyword, page, page_size }, signal) {
  const kind = props.kind;
  if (kind === 'plan') return api.get('list', { keyword, record_eligible: 1, page, page_size }, signal);
  const data = await api.get('options', { kind, [kind + '_keyword']: keyword, dep_id: props.department, page, page_size }, signal);
  return { items: kind === 'supervisor' ? supervisorChoices(data) : data[kind + 's'], pagination: data.pagination };
}
</script>

<template>
  <PagedChoice :key="department" :label="label" :model-value="value" :selected-label="selected" :disabled="disabled"
    :empty-text="kind === 'participant' ? '当前范围内没有匹配的在用教师或管理账号' : undefined"
    :required="required" :placeholder="placeholders[kind]" :load-page="loadPage" :to-option="toOption" @select="emit('select', $event)" />
</template>
