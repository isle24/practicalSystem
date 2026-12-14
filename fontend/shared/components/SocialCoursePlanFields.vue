<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import EducationCoursePicker from './EducationCoursePicker.vue';
import { courseCategoryMaxLength, newSocialCoursePlan, socialCoursePlanErrors } from '../socialCoursePlan';

const props = defineProps({ form: { type: Object, required: true }, options: { type: Object, required: true }, readonly: Boolean, mobile: Boolean, busy: Boolean, fetchCourses: Function });
const headingId = useId();
const entryModes = [
  { id: 'education', label: '从教务课程选择', description: '检索并关联教务系统已有课程，自动回填代码、名称、院系及学分' },
  { id: 'manual', label: '手工填写', description: '适用于尚未同步至教务库的新设或专项实践课程' },
];
const course = computed(() => props.form.course_fields);
const catalogForm = computed(() => 'education_source' in course.value);
const source = computed(() => course.value.education_source);
const section = ref(null);
const entryMode = ref('');
const showErrors = ref(false);
const badCredit = ref(false);
const errors = computed(() => showErrors.value ? socialCoursePlanErrors(props.form, entryMode.value, badCredit.value) : {});
const manualIdentityLocked = computed(() => entryMode.value === 'manual' && Boolean(props.form.education_course_key || props.form.education_course_locked));
watch(() => props.form, form => {
  entryMode.value = form.id ? (catalogForm.value ? 'education' : 'manual') : '';
  showErrors.value = false;
  badCredit.value = false;
}, { immediate: true });

function changeMethod(mode) {
  if (mode === entryMode.value) return;
  Object.assign(props.form, newSocialCoursePlan(mode === 'education'));
  entryMode.value = mode;
  showErrors.value = false;
  badCredit.value = false;
}
function selectSource(row) {
  props.form.education_course_key = row?.key || '';
  props.form.code = row?.code || '';
  props.form.title = row?.title || '';
  props.form.organizer_dep_id = row?.dep_id || null;
  Object.assign(course.value, { education_source: row, course_category: row?.category || '', total_credit: row?.credit ?? '' });
  badCredit.value = false;
}
function updateCredit(event) {
  course.value.total_credit = event.target.value;
  badCredit.value = event.target.validity.badInput;
}
function validate() {
  showErrors.value = true;
  if (Object.keys(errors.value).length) {
    nextTick(() => section.value?.querySelector(':is(input, select)[aria-invalid="true"]:not(:disabled)')?.focus());
    return false;
  }
  return true;
}
defineExpose({ validate });

const departments = computed(() => props.options.departments || []);
const departmentOptions = computed(() => departments.value.map(dep => {
  let reason = '';
  if (source.value?.dep_id && Number(dep.dep_id) !== Number(source.value.dep_id)) reason = '与教务来源不一致';
  if (entryMode.value === 'manual' && [...dep.dep_name].length > 50) reason = '名称超过 50 字';
  return { ...dep, reason };
}));
const departmentName = computed(() => departments.value.find(row => Number(row.dep_id) === Number(props.form.organizer_dep_id))?.dep_name
  || props.form.organizer_dep_name || source.value?.dep_name || (props.form.organizer_dep_id ? `院系（编号 ${props.form.organizer_dep_id}）` : ''));
const detail = computed(() => [
  ['课程代码', props.form.code], ['课程名称', props.form.title], ['课程类别', course.value.course_category],
  ['开课院系', departmentName.value], ['学分', course.value.total_credit],
  ...(source.value ? [['教务来源', source.value.source_label]] : []),
]);
</script>

<template>
  <dl v-if="readonly" class="course-plan-details" :class="{ 'is-mobile': mobile }">
    <div v-for="[label, value] in detail" :key="label"><dt>{{ label }}</dt><dd>{{ value == null || value === '' ? '未填写' : value }}</dd></div>
  </dl>
  <section v-else ref="section" class="course-plan-fields" :class="{ 'is-mobile': mobile }" :aria-labelledby="headingId">
    <h3 :id="headingId">计划课程</h3>
    <fieldset class="course-modes" :disabled="Boolean(form.id) || busy" :aria-describedby="errors.mode ? headingId + '-mode-error' : undefined">
      <legend><FormFieldLabel required>录入方式</FormFieldLabel></legend>
      <div class="course-mode-grid">
        <label v-for="mode in entryModes" :key="mode.id" class="course-mode-card" :class="{ 'is-selected': entryMode === mode.id, 'has-error': errors.mode }">
          <input type="radio" :name="headingId + '-mode'" :value="mode.id" :checked="entryMode === mode.id" :aria-invalid="errors.mode ? true : undefined"
            :aria-labelledby="headingId + '-' + mode.id" :aria-describedby="headingId + '-' + mode.id + '-description'" required @change="changeMethod(mode.id)">
          <span>
            <strong :id="headingId + '-' + mode.id">{{ mode.label }}</strong>
            <small :id="headingId + '-' + mode.id + '-description'">{{ mode.description }}</small>
          </span>
        </label>
      </div>
      <p v-if="errors.mode" :id="headingId + '-mode-error'" class="course-field-error" role="alert">{{ errors.mode }}</p>
    </fieldset>
    <p v-if="!entryMode && !errors.mode" class="course-empty">请选择录入方式以填写课程信息。</p>
    <Transition name="course-reveal">
      <div v-if="entryMode" class="course-plan-grid course-basics">
        <EducationCoursePicker v-if="entryMode === 'education'" :model-value="form.education_course_key" :selected="source" :fetch-courses="fetchCourses"
          :disabled="busy || form.education_course_locked" :validation-message="errors.code" required @select="selectSource" />
        <label v-else class="course-field">
          <FormFieldLabel required>课程代码</FormFieldLabel>
          <input v-model.trim="form.code" :disabled="busy || manualIdentityLocked" :maxlength="form.education_course_key ? 120 : 50" required placeholder="请输入课程代码"
            :aria-invalid="errors.code ? true : undefined" :aria-describedby="errors.code ? headingId + '-code-error' : undefined">
          <small v-if="errors.code" :id="headingId + '-code-error'" class="course-field-error" role="alert">{{ errors.code }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>课程名称</FormFieldLabel>
          <input v-model.trim="form.title" :disabled="busy || manualIdentityLocked" maxlength="200" required placeholder="请输入课程名称"
            :aria-invalid="errors.title ? true : undefined" :aria-describedby="errors.title ? headingId + '-title-error' : undefined">
          <small v-if="errors.title" :id="headingId + '-title-error'" class="course-field-error" role="alert">{{ errors.title }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>课程类别</FormFieldLabel>
          <input v-model.trim="course.course_category" :disabled="busy" :maxlength="courseCategoryMaxLength" required placeholder="请输入课程类别"
            :aria-invalid="errors.category ? true : undefined" :aria-describedby="errors.category ? headingId + '-category-error' : headingId + '-category-help'">
          <small v-if="errors.category" :id="headingId + '-category-error'" class="course-field-error" role="alert">{{ errors.category }}</small>
          <small v-else :id="headingId + '-category-help'">最多 80 字</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>开课院系</FormFieldLabel>
          <select v-model="form.organizer_dep_id" :disabled="busy || form.education_course_locked || manualIdentityLocked" required
            :aria-invalid="errors.department ? true : undefined" :aria-describedby="errors.department ? headingId + '-department-error' : undefined">
            <option :value="null" :disabled="Boolean(source?.dep_id)">请选择开课院系</option>
            <option v-if="form.organizer_dep_id && !departments.some(dep => Number(dep.dep_id) === Number(form.organizer_dep_id))" :value="form.organizer_dep_id" disabled>{{ departmentName }}</option>
            <option v-for="dep in departmentOptions" :key="dep.dep_id" :value="dep.dep_id" :disabled="Boolean(dep.reason)">
              {{ dep.dep_name }}{{ dep.reason ? '（' + dep.reason + '）' : '' }}
            </option>
          </select>
          <small v-if="errors.department" :id="headingId + '-department-error'" class="course-field-error" role="alert">{{ errors.department }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>学分</FormFieldLabel>
          <input :value="course.total_credit ?? ''" :disabled="busy" type="number" inputmode="decimal" min="0" max="999.99" step="0.01" required placeholder="请输入学分"
            :aria-invalid="errors.credit ? true : undefined" :aria-describedby="errors.credit ? headingId + '-credit-error' : headingId + '-credit-help'" @input="updateCredit">
          <small v-if="errors.credit" :id="headingId + '-credit-error'" class="course-field-error" role="alert">{{ errors.credit }}</small>
          <small v-else :id="headingId + '-credit-help'">最多两位小数</small>
        </label>
        <p v-if="form.education_course_locked" class="wide course-hint">{{ catalogForm ? '已有项目或业务资料，教务关联和开课院系已锁定。' : '已有项目或业务资料，课程代码、名称和开课院系已锁定。' }}</p>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.course-plan-fields {
  --project-control: var(--social-project-control-height, 36px);
  --project-line: var(--line, var(--app-line));
  --project-radius: var(--control-radius, var(--app-radius-sm, 8px));
  --project-surface: var(--surface, var(--app-surface));
  --project-muted: var(--muted, var(--app-text-secondary));
  --project-ink: var(--text, var(--app-text));
  --project-accent: var(--primary-ink, var(--primary, var(--app-primary)));
  --course-error: var(--danger, var(--app-danger, #b4233a));
  grid-column: 1 / -1; container-type: inline-size; min-width: 0; padding: 16px 20px;
  border: 1px solid var(--project-line); border-radius: var(--panel-radius, var(--app-radius, 10px));
  background: var(--project-surface); color: var(--project-ink);
}
.course-plan-fields h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; font-size: 16px; line-height: 24px; font-weight: 600; }
.course-plan-fields h3::before { content: ''; width: 3px; height: 16px; border-radius: 2px; background: var(--primary, var(--app-primary)); }
.course-plan-grid, .course-plan-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 16px 24px; }
.course-plan-grid .wide { grid-column: 1 / -1; }
.course-modes { min-width: 0; margin: 0; padding: 0; border: 0; }
.course-modes legend { margin-bottom: 8px; padding: 0; }
.course-mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.course-modes .course-mode-card {
  display: flex; align-items: flex-start; gap: 9px; min-width: 0; padding: 12px;
  border: 1px solid var(--project-line); border-radius: var(--project-radius);
  cursor: pointer; transition: border-color .18s ease, background-color .18s ease;
}
.course-mode-card input { flex: none; width: 16px; height: 16px; margin: 2px 0 0; accent-color: #1677ff; }
.course-mode-card strong, .course-mode-card small { display: block; }
.course-mode-card strong { font-size: 14px; line-height: 20px; font-weight: 600; }
.course-mode-card small { margin-top: 4px; color: var(--project-muted); font-size: 12px; line-height: 1.45; }
.course-modes:not(:disabled) .course-mode-card:not(.has-error):hover { border-color: #1677ff; }
.course-modes .course-mode-card.is-selected { border-color: #1677ff; background: #f0f7ff; color: #1d2d43; }
.course-mode-card.is-selected small { color: #375574; }
.course-mode-card:focus-within { outline: 2px solid #1677ff; outline-offset: 2px; }
.course-modes:disabled .course-mode-card { cursor: default; }
.course-modes:disabled .course-mode-card.is-selected input {
  appearance: none; border: 1px solid #1677ff; border-radius: 50%; background: #1677ff;
  box-shadow: inset 0 0 0 3px #f0f7ff;
}
.course-modes .course-mode-card.has-error, .course-field > :is(input, select)[aria-invalid="true"] { border-color: var(--course-error); }
.course-empty { margin: 14px 0 0; padding: 10px; border: 1px dashed var(--project-line); border-radius: var(--project-radius); color: var(--project-muted); font-size: 13px; text-align: center; }
.course-basics { margin-top: 16px; }
.course-reveal-enter-active { transition: transform .2s ease, opacity .2s ease; }
.course-reveal-enter-from { transform: translateY(-5px); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .course-reveal-enter-active, .course-modes .course-mode-card { transition: none; } }
.course-field { display: grid; align-content: start; min-width: 0; gap: 4px; font-size: 14px; line-height: 20px; }
.course-field > :is(input, select, textarea, output) {
  box-sizing: border-box; width: 100%; min-width: 0; min-height: var(--project-control); padding: 6px 10px;
  border: 1px solid var(--project-line); border-radius: var(--project-radius); background: var(--project-surface); color: var(--project-ink); font: inherit;
}
.course-field > output, .course-field > :is(input, select):disabled { background: var(--surface-2, var(--app-surface-muted)); }
.course-field > output { display: flex; align-items: center; overflow-wrap: anywhere; }
.course-field > :is(input, select):disabled { color: var(--project-muted); opacity: 1; }
.course-field > textarea { resize: vertical; line-height: 1.5; }
.course-field > :is(input, select, textarea):focus-visible { outline: 2px solid var(--project-accent); outline-offset: 2px; }
.course-plan-fields :deep(.form-field-label-heading) { min-height: 20px; align-items: center; gap: 6px; font-size: 14px; font-weight: 500; line-height: 20px; }
.course-plan-fields :deep(.form-field-requirement) { padding: 0 5px; border-radius: 4px; color: var(--project-muted); background: var(--surface-2, var(--app-surface-muted)); font-size: 11px; line-height: 16px; }
.course-plan-fields :deep(.form-field-requirement.is-required) { border: 1px solid currentColor; color: var(--course-error); background: color-mix(in srgb, var(--course-error) 8%, var(--project-surface)); }
.course-field > small, .course-hint { margin: 0; color: var(--project-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.course-field > .course-field-error, .course-field-error { margin: 4px 0 0; color: var(--course-error); font-size: 12px; }
.course-plan-details { grid-column: 1 / -1; min-width: 0; margin: 0; }
.course-plan-details > div { min-width: 0; }
.course-plan-details dt { color: var(--muted, var(--app-text-secondary)); font-size: 12px; line-height: 1.5; }
.course-plan-details dd { margin: 3px 0 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.course-plan-fields.is-mobile { --social-project-control-height: 44px; padding: 12px; }
.is-mobile .course-plan-grid, .course-plan-details.is-mobile { grid-template-columns: minmax(0, 1fr); gap: 12px; }
.is-mobile .course-field > :is(input, select, textarea) { font-size: 16px; }
@container (max-width: 550px) { .course-plan-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .course-plan-details { grid-template-columns: minmax(0, 1fr); } }
</style>
