<script setup>
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import SearchableChoice from './SearchableChoice.vue';

const props = defineProps({
  modelValue: { type: String, default: '' }, selected: Object, depId: [Number, String],
  fetchCourses: { type: Function, required: true }, label: { type: String, default: '课程代码' },
  disabled: Boolean, required: Boolean, validationMessage: String, purpose: { type: String, default: 'plan' },
});
const emit = defineEmits(['update:modelValue', 'select']);
const fieldId = useId(), picker = ref(null), rows = ref([]), saved = ref(null);
const page = ref(0), hasMore = ref(false), loading = ref(false), error = ref('');
let keyword = '', timer, version = 0;

function option(row, key = row.key) {
  const [origin, id] = key.split(':');
  const source = row.source_label || ({ teaching: '教学计划中心', execution: '同步执行计划' })[origin];
  const number = origin === 'execution' && row.source_number ? row.source_number : id && '#' + id;
  const detail = [source, number, row.academic_year || row.source_period, row.semester, row.grade_name, row.profession_name,
    row.dep_name && (props.purpose === 'budget' ? '开课学院 ' + row.dep_name : row.dep_name),
    props.purpose === 'budget' && row.scope_dep_name && row.scope_dep_name !== row.dep_name && '专业所属学院 ' + row.scope_dep_name].filter(Boolean).join(' · ');
  return { value: key, label: [row.code, row.title].filter(Boolean).join(' · ') || key, detail, disabled: row.disabled, reason: row.reason };
}
const options = computed(() => rows.value.map(row => option(row)));
const selectedLabel = computed(() => {
  const key = props.modelValue;
  if (!key) return '';
  const row = saved.value?.key === key ? saved.value : props.selected && (!props.selected.key || props.selected.key === key) ? props.selected : {};
  const item = option(row, key);
  return [item.label, item.detail].filter(Boolean).join(' · ');
});
function cancel() {
  clearTimeout(timer);
  ++version;
  loading.value = false;
}
function search(term) {
  cancel();
  keyword = term.trim();
  rows.value = []; page.value = 0; hasMore.value = false; error.value = ''; loading.value = true;
  timer = setTimeout(load, keyword ? 220 : 0);
}
async function load() {
  if (props.disabled) return;
  const ticket = ++version, target = page.value + 1;
  loading.value = true; error.value = '';
  try {
    const data = await props.fetchCourses({ keyword, purpose: props.purpose, ...(props.depId ? { dep_id: props.depId } : {}), page: target });
    if (ticket !== version) return;
    rows.value = target === 1 ? data.items : [...rows.value, ...data.items];
    const selected = data.items.find(row => row.key === props.modelValue);
    if (selected) saved.value = selected;
    page.value = target; hasMore.value = data.has_more;
  } catch (e) {
    if (ticket === version) error.value = e.message || '课程查询失败，请重试。';
  } finally {
    if (ticket === version) loading.value = false;
  }
}
function select(key) {
  const row = rows.value.find(item => item.key === key);
  if (key && (!row || row.disabled)) return;
  saved.value = row || null;
  emit('update:modelValue', key);
  emit('select', row || null);
}
watch([() => String(props.depId || ''), () => props.fetchCourses, () => props.purpose, () => props.disabled, () => props.modelValue],
  ([dep, fetch, purpose, disabled, key], [oldDep, oldFetch, oldPurpose, oldDisabled, oldKey]) => {
    if (dep === oldDep && fetch === oldFetch && purpose === oldPurpose && disabled === oldDisabled) return;
    picker.value?.close(); cancel();
    rows.value = []; page.value = 0; hasMore.value = false; error.value = '';
    if (dep !== oldDep) {
      saved.value = null;
      if (key && key === oldKey && !disabled) select('');
    }
  });
onBeforeUnmount(cancel);
</script>

<template>
  <div class="education-course-choice">
    <label :for="fieldId"><FormFieldLabel :required="required">{{ label }}</FormFieldLabel></label>
    <SearchableChoice :id="fieldId" ref="picker" :model-value="modelValue" :selected-label="selectedLabel" :options="options" :label="label"
      placeholder="输入课程代码或名称选择" :disabled="disabled" :required="required" :loading="loading" :error="error" :has-more="hasMore"
      :validation-error-id="validationMessage ? fieldId + '-error' : undefined"
      empty-text="没有匹配的教学计划或同步课程，请核对搜索条件和教务数据。" more-text="加载更多课程"
      @search="search" @more="load" @retry="load" @close="cancel" @update:model-value="select" />
    <small v-if="validationMessage" :id="fieldId + '-error'" class="education-course-error" role="alert">{{ validationMessage }}</small>
  </div>
</template>

<style scoped>
.education-course-choice { display: grid; min-width: 0; align-content: start; gap: 5px; font-size: 14px; }
.education-course-error { color: var(--course-error, #b4233a); font-size: 12px; }
</style>
