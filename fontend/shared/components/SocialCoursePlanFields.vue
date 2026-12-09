<script setup>
import { computed, reactive, useId, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import EducationCoursePicker from './EducationCoursePicker.vue';
import SocialProjectChoices from './SocialProjectChoices.vue';
import { socialPracticeTeacherName } from '../socialPracticeTeacherName';
import { courseNumberFields, courseTextFields, newSocialCoursePlan } from '../socialCoursePlan';

const props = defineProps({ form: { type: Object, required: true }, options: { type: Object, required: true }, readonly: Boolean, mobile: Boolean, fetchCourses: Function });
const headingId = useId();
const course = computed(() => props.form.course_fields);
const catalogForm = computed(() => 'education_source' in course.value);
const source = computed(() => course.value.education_source);
let alternateDraft;
watch(() => props.form, () => { alternateDraft = null; });
function changeMethod(fromEducation) {
  const { title, code, education_course_key, organizer_dep_id, course_fields } = props.form;
  Object.assign(props.form, alternateDraft || newSocialCoursePlan(props.options, fromEducation));
  alternateDraft = { title, code, education_course_key, organizer_dep_id, course_fields };
}
function selectSource(row) {
  props.form.education_course_key = row?.key || '';
  props.form.code = row?.code || '';
  props.form.title = row?.title || '';
  props.form.organizer_dep_id = row?.dep_id || props.options.default_dep_id || null;
  Object.assign(course.value, { education_source: row, course_category: row?.category || '', total_credit: row?.credit ?? '' });
}
const departments = computed(() => props.options.departments || []);
const departmentName = computed(() => departments.value.find(row => Number(row.dep_id) === Number(props.form.organizer_dep_id))?.dep_name
  || props.form.organizer_dep_name || source.value?.dep_name || (props.form.organizer_dep_id ? `院系（编号 ${props.form.organizer_dep_id}）` : ''));
const courseProfessions = computed(() => {
  const units = new Map((props.options.project_departments || departments.value).map(row => [Number(row.dep_id), row.dep_name]));
  const grades = new Map((props.options.grades || []).map(row => [Number(row.grade_id), row.grade_name]));
  const rows = props.options.course_all_professions_allowed === false ? props.options.professions : props.options.project_professions || props.options.professions;
  return (rows || []).filter(row => units.has(Number(row.dep_id))).map(row => ({ ...row, dep_name: units.get(Number(row.dep_id)), grade_name: grades.get(Number(row.grade_id)) }));
});
const originalNames = reactive({});
watch(() => props.form.course_fields, saved => {
  for (const kind of ['grade', 'profession', 'teacher']) {
    originalNames[kind] = new Map((saved[kind + '_ids'] || []).map((id, index) => [Number(id), saved[kind + '_names']?.[index]]));
  }
}, { immediate: true });
const selectedIds = computed(() => Object.fromEntries(['grade', 'profession', 'teacher'].map(key =>
  [key, [...new Set((course.value[key + '_ids'] || []).map(Number))]])));
const gradeIds = computed(() => new Set(selectedIds.value.grade));
const choices = computed(() => [
  { key: 'grade', title: '授课对象年级', hint: '选择或搜索年级', help: '可多选，名称合计最多 50 字。调整年级会移除不适用的专业。', rows: props.options.grades || [], max: 50 },
  { key: 'profession', title: '授课对象专业', hint: '按专业或院系查找', help: '可多选，专业名称合计最多 500 字。', rows: courseProfessions.value, max: 500 },
  { key: 'teacher', title: '授课教师', hint: '按教师姓名或工号查找', help: '可多选，姓名合计最多 200 字。任课教师与项目指导教师分别保存。', rows: props.options.teachers || [], max: 200 },
].map(({ key, title, hint, help, rows, max }) => {
  const items = new Map(rows.map(row => {
    const id = Number(row[key + '_id']), name = row[key + '_name'] || '';
    const label = key === 'teacher' ? (socialPracticeTeacherName(name) || '姓名待核实') + (row.teacher_num ? `（工号 ${row.teacher_num}）` : '') : name;
    const detail = key === 'profession' ? [row.dep_name, row.grade_name].filter(Boolean).join(' · ') : '';
    return [id, { id, label, detail, grade: Number(row.grade_id), length: [...name].length }];
  }));
  return { key, title, hint, help, options: ids => {
    const selected = new Set(ids);
    const saved = originalNames[key];
    const length = ids.reduce((sum, id) => sum + (items.get(id)?.length ?? [...(saved.get(id) || `档案 ${id}`)].length) + 1, 0);
    const options = Array.from(items.values(), item => ({
      id: item.id, label: item.label, detail: item.detail, selectedLabel: item.detail ? item.label + ' · ' + item.detail : item.label,
      reason: key === 'profession' && item.grade && !gradeIds.value.has(item.grade) ? '不属于所选年级'
        : !selected.has(item.id) && length + item.length > max ? `名称合计超过 ${max} 字` : '',
    }));
    for (const id of selectedIds.value[key]) {
      if (items.has(id)) continue;
      const name = saved.get(id);
      const label = key === 'teacher' && name ? socialPracticeTeacherName(name) || `姓名待核实（档案 ${id}）` : name || `档案 ${id}`;
      options.push({ id, label, reason: '已不在当前可选范围' });
    }
    return options;
  } };
}));
function setChoices(key, ids) {
  const removedGrade = key === 'grade' && [...gradeIds.value].some(id => !ids.includes(id));
  course.value[key + '_ids'] = ids;
  if (removedGrade) {
    const allowed = new Set(courseProfessions.value.filter(row => !Number(row.grade_id) || gradeIds.value.has(Number(row.grade_id))).map(row => Number(row.profession_id)));
    course.value.profession_ids = ids.length ? course.value.profession_ids.filter(id => allowed.has(Number(id))) : [];
  }
}
const detail = computed(() => {
  const c = course.value;
  const names = key => (c[key + '_names'] || []).join('、');
  if (catalogForm.value) return [
    ['课程代码', props.form.code], ['课程名称', props.form.title], ['课程类别', c.course_category],
    ['开课院系', props.form.organizer_dep_name || source.value?.dep_name], ['学分', c.total_credit],
    ['教务来源', source.value?.source_label], ['授课对象', [...(c.grade_names || []), ...(c.profession_names || [])].join(' · ')],
  ];
  return [
    ['学年', c.academic_year], ['课程代码', props.form.code], ['课程名称', props.form.title], ['课程类别', c.course_category],
    ['开课院系', props.form.organizer_dep_name || departments.value.find(row => Number(row.dep_id) === Number(props.form.organizer_dep_id))?.dep_name],
    ['授课对象专业', c.all_professions ? '所有专业' : names('profession')], ['授课对象年级', names('grade')], ['开课学期', c.semester],
    ...Object.entries(courseNumberFields).map(([key, label]) => [label, c[key]]),
    ['授课教师', names('teacher')], ['实习时间', c.practice_time], ['实习地点', c.practice_location], ['备注', c.remarks],
  ];
});
</script>

<template>
  <dl v-if="readonly" class="course-plan-details" :class="{ 'is-mobile': mobile }">
    <div v-for="[label, value] in detail" :key="label"><dt>{{ label }}</dt><dd>{{ value == null || value === '' ? '未填写' : value }}</dd></div>
  </dl>
  <section v-else class="course-plan-fields" :class="{ 'is-mobile': mobile }" :aria-labelledby="headingId">
    <h3 :id="headingId">{{ catalogForm ? '计划课程' : '课程信息' }}</h3>
    <div class="course-plan-grid">
      <label v-if="!form.id" class="course-field wide">
        <FormFieldLabel required>录入方式</FormFieldLabel>
        <select :value="catalogForm ? 'education' : 'manual'" @change="changeMethod($event.target.value === 'education')">
          <option value="education">从教务课程选择</option>
          <option value="manual">手工填写</option>
        </select>
      </label>
      <template v-if="catalogForm">
        <EducationCoursePicker :model-value="form.education_course_key" :selected="source" :fetch-courses="fetchCourses" :disabled="form.education_course_locked" required @select="selectSource" />
        <label class="course-field">
          <FormFieldLabel required>课程名称</FormFieldLabel><output>{{ form.title || '待选择课程' }}</output>
          <small>选择教务课程后自动带出。</small>
        </label>
        <label class="course-field">
          <FormFieldLabel :required="false">课程类别</FormFieldLabel>
          <output v-if="source?.category">{{ source.category }}</output>
          <input v-else v-model.trim="course.course_category" :disabled="!source" maxlength="80" :placeholder="source ? '填写课程类别' : '待选择课程'">
          <small>{{ source?.category_is_code ? '教务来源提供的课程类别码。' : source?.category ? '取教务来源记录。' : '来源未提供时可补填，最多 80 字。' }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>开课院系</FormFieldLabel>
          <output v-if="source?.dep_id || form.education_course_locked">{{ departmentName || '待选择课程' }}</output>
          <select v-else v-model="form.organizer_dep_id" :disabled="!source" required>
            <option :value="null">请选择开课院系</option><option v-for="dep in departments" :key="dep.dep_id" :value="dep.dep_id">{{ dep.dep_name }}</option>
          </select>
          <small>{{ source?.dep_id ? '取教务开课院系。' : '教务来源未指定时，选择实际开课院系。' }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel :required="false">学分</FormFieldLabel>
          <output v-if="source?.credit != null">{{ source.credit }}</output>
          <input v-else v-model.trim="course.total_credit" :disabled="!source" inputmode="decimal" maxlength="6" :placeholder="source ? '填写学分' : '待选择课程'">
          <small>{{ source?.credit != null ? '取教务来源记录。' : '来源未提供时可补填，0 至 999.99，最多两位小数。' }}</small>
        </label>
        <label v-if="source" class="course-field">
          <FormFieldLabel>授课对象</FormFieldLabel>
          <output>{{ [source.grade_name, source.profession_name].filter(Boolean).join(' · ') || '教务来源未提供' }}</output>
          <small>随所选教务课程确定。</small>
        </label>
        <p v-if="form.education_course_locked" class="wide course-hint">已有项目或业务资料，课程和开课院系已锁定。</p>
      </template>
      <template v-else>
        <p class="wide course-hint">按原课程表填写，序号和审核盖章栏无需录入。</p>
        <label class="course-field">
          <FormFieldLabel :required="false">学年</FormFieldLabel><input v-model="course.academic_year" maxlength="50">
          <small>取原表表头，例如 2026–2027。</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>开课院系</FormFieldLabel>
          <output v-if="form.education_course_key || form.education_course_locked">{{ departmentName || '未填写' }}</output>
          <select v-else v-model="form.organizer_dep_id" required>
            <option :value="null">请选择开课院系</option>
            <option v-for="dep in departments" :key="dep.dep_id" :value="dep.dep_id" :disabled="[...dep.dep_name].length > 50">{{ dep.dep_name }}{{ [...dep.dep_name].length > 50 ? '（名称超过 50 字）' : '' }}</option>
          </select>
          <small>计划由该院系管理。</small>
        </label>
        <label class="course-field">
          <FormFieldLabel :required="false">课程代码</FormFieldLabel><input :disabled="!!form.education_course_key || form.education_course_locked" v-model="form.code" maxlength="50">
          <small>{{ form.education_course_key ? '已关联教务课程。' : '最多 50 字。' }}</small>
        </label>
        <label class="course-field">
          <FormFieldLabel required>课程名称</FormFieldLabel><input :disabled="!!form.education_course_key || form.education_course_locked" v-model="form.title" maxlength="200" required>
          <small>最多 200 字。</small>
        </label>
        <label class="course-field">
          <FormFieldLabel :required="false">课程类别</FormFieldLabel><input v-model="course.course_category" maxlength="20">
          <small>例如必修、选修，最多 20 字。</small>
        </label>
        <label class="course-field">
          <FormFieldLabel :required="false">开课学期</FormFieldLabel><input v-model="course.semester" maxlength="50">
          <small>例如春季学期、秋季学期，最多 50 字。</small>
        </label>
        <template v-for="field in choices" :key="field.key">
          <label v-if="field.key === 'profession'" class="course-field">
            <FormFieldLabel required>专业范围</FormFieldLabel>
            <select v-model="course.all_professions" aria-label="授课对象专业范围" required @change="course.all_professions !== false && (course.profession_ids = [])">
              <option :value="null">请选择专业范围</option>
              <option :value="true" :disabled="options.course_all_professions_allowed === false">所有专业{{ options.course_all_professions_allowed === false ? '（超出专业管理范围）' : '' }}</option>
              <option :value="false">指定专业</option>
            </select>
            <small>{{ options.course_all_professions_allowed === false ? '限选当前账号可管理的专业。' : '所有专业覆盖所选年级的各学院。' }}</small>
          </label>
          <SocialProjectChoices v-if="field.key !== 'profession' || course.all_professions === false" :model-value="selectedIds[field.key]"
            :label="field.title" :search-hint="field.hint" :help="field.help" :required="field.key !== 'teacher'" :choices="field.options" :mobile="mobile"
            :disabled="field.key === 'profession' && !gradeIds.size" disabled-hint="请先选择授课对象年级" @update:model-value="setChoices(field.key, $event)" />
        </template>
        <label v-for="(label, key) in courseNumberFields" :key="key" class="course-field">
          <FormFieldLabel :required="false">{{ label }}</FormFieldLabel>
          <input v-model.trim="course[key]" :inputmode="key.endsWith('_hours') ? 'numeric' : 'decimal'" :maxlength="key.endsWith('_hours') ? 3 : 6">
          <small>{{ key.endsWith('_hours') ? '1 至 999 的整数。' : '0 至 999.99，最多两位小数。' }}</small>
        </label>
        <label v-for="key in ['practice_time', 'practice_location', 'remarks']" :key="key" class="course-field wide">
          <FormFieldLabel :required="false">{{ courseTextFields[key].label }}</FormFieldLabel>
          <textarea v-model="course[key]" :maxlength="courseTextFields[key].max" :rows="key === 'remarks' ? 3 : 2"></textarea>
          <small>{{ key === 'practice_time' ? '可填写周次或日期范围。' : '' }}最多 {{ courseTextFields[key].max }} 字。</small>
        </label>
      </template>
    </div>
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
  grid-column: 1 / -1; container-type: inline-size; min-width: 0; padding: 16px 20px;
  border: 1px solid var(--project-line); border-radius: var(--panel-radius, var(--app-radius, 10px));
  background: var(--project-surface); color: var(--project-ink);
}
.course-plan-fields h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; font-size: 16px; line-height: 24px; font-weight: 600; }
.course-plan-fields h3::before { content: ''; width: 3px; height: 16px; border-radius: 2px; background: var(--primary, var(--app-primary)); }
.course-plan-grid, .course-plan-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 16px 24px; }
.course-plan-grid .wide { grid-column: 1 / -1; }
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
.course-plan-fields :deep(.form-field-requirement.is-required) { color: var(--danger, var(--app-danger)); background: color-mix(in srgb, var(--danger, var(--app-danger)) 8%, var(--project-surface)); }
.course-field > small, .course-hint { margin: 0; color: var(--project-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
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
