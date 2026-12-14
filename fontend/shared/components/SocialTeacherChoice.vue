<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import SearchableChoice from './SearchableChoice.vue';
import { socialPracticeTeacherName } from '../socialPracticeTeacherName';

const props = defineProps({
  modelValue: [Number, String], fetchOptions: { type: Function, required: true },
  selected: Object, excluded: { type: Array, default: () => [] },
  project: Boolean, disabled: Boolean, required: Boolean,
});
const emit = defineEmits(['update:modelValue', 'select']);
const rows = ref([]), picked = ref(null), loading = ref(false), error = ref(''), more = ref(false);
let keyword = '', page = 0, revision = 0, timer;
const purpose = computed(() => props.project ? 'project_teachers' : 'teachers');
const label = row => [socialPracticeTeacherName(row.teacher_name) || '姓名待核实', row.teacher_num].filter(Boolean).join(' · ');
const choices = computed(() => {
  const excluded = new Set(props.excluded.map(Number));
  return rows.value.map(row => {
    const value = Number(row.teacher_id);
    const reason = excluded.has(value) && value !== Number(props.modelValue) ? '已添加'
      : props.project && !String(row.teacher_num || '').trim() ? '教师档案缺少工号' : '';
    return { value, label: label(row), disabled: !!reason, reason };
  });
});
watch(() => [props.modelValue, props.selected, purpose.value], async ([id, row], _, cleanup) => {
  if (!id) { picked.value = null; return; }
  if (Number(row?.teacher_id) === Number(id) && row.teacher_name) { picked.value = row; return; }
  if (Number(picked.value?.teacher_id) === Number(id)) return;
  let current = true;
  cleanup(() => { current = false; });
  picked.value = null;
  try {
    const data = await props.fetchOptions({ purpose: purpose.value, teacher_id: id });
    if (current) picked.value = data.items[0] || { teacher_name: '原教师不可用，请重新选择' };
  } catch (e) {
    if (current) picked.value = { teacher_name: '教师信息读取失败，请重新选择' };
  }
}, { immediate: true });

function cancel() {
  revision++;
  clearTimeout(timer);
  loading.value = false;
}
function search(term) {
  cancel();
  keyword = term.trim();
  rows.value = []; page = 0; more.value = false; error.value = ''; loading.value = true;
  timer = setTimeout(load, keyword ? 200 : 0);
}
async function load() {
  const ticket = ++revision;
  loading.value = true; error.value = '';
  try {
    const data = await props.fetchOptions({ purpose: purpose.value, keyword, page: page + 1 });
    if (ticket !== revision) return;
    rows.value.push(...data.items);
    page++;
    more.value = data.has_more;
  } catch (e) {
    if (ticket === revision) error.value = e.message || '教师查询失败，请重试';
  } finally {
    if (ticket === revision) loading.value = false;
  }
}
function choose(id) {
  const row = rows.value.find(item => Number(item.teacher_id) === id);
  picked.value = row || null;
  emit('update:modelValue', id || null);
  emit('select', row || null);
}
onBeforeUnmount(cancel);
</script>

<template>
  <SearchableChoice :model-value="modelValue || ''" :selected-label="picked && modelValue ? label(picked) : ''"
    :options="choices" label="指导教师" placeholder="输入教师姓名或工号" :required="required" :disabled="disabled"
    :loading="loading" :has-more="more" :error="error" empty-text="当前范围没有匹配的教师"
    @search="search" @close="cancel" @more="load" @retry="load" @update:model-value="choose" />
</template>
