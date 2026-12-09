<template>
  <div class="social-project-editor" :class="{ 'is-mobile': nativeTimeSelects }">
    <div class="project-plan-group">
      <dl class="project-context" aria-label="项目办理信息">
        <div><dt>所属计划</dt><dd>{{ plan?.title || planName || '尚未选择' }}</dd></div>
        <div><dt>牵头学院</dt><dd>{{ leadName || (form.plan_id ? '请选择组织单位' : '选择计划后确定') }}</dd></div>
        <div><dt>下一步</dt><dd>{{ form.id ? '保存修改后返回项目列表' : '保存后填写实施申请' }}</dd></div>
      </dl>

      <section class="project-section project-plan-section">
        <h3>立项依据与所属计划</h3>
        <div class="project-plan-row">
          <label class="project-field project-plan-field">
            <FormFieldLabel required>所属计划</FormFieldLabel>
            <output v-if="form.plan_change_blockers?.length" class="project-readonly">{{ planName }}</output>
            <template v-else>
              <small v-if="form.id && form.plan_id && planIssue">当前关联 {{ planName }}</small>
              <slot name="plan-select" />
            </template>
          </label>
          <div class="project-plan-status" :class="{ 'has-error': planIssue }">
            <span role="status" aria-live="polite">{{ form.plan_change_blockers?.length ? '已关联' + form.plan_change_blockers.join('、') + '，所属计划不可变更。' + (planReady ? '' : planMessage) : planMessage }}</span>
            <button v-if="form.plan_id" type="button" :disabled="checking" @click="$emit('recheck')">重新核对计划</button>
          </div>
        </div>
      </section>
    </div>

    <section class="project-section project-basic-section">
      <h3>{{ personal ? '分散项目基本信息' : '集中项目基本信息' }}</h3>
      <div class="project-fields-grid">
        <label class="project-field project-title">
          <FormFieldLabel required>项目名称</FormFieldLabel>
          <input v-model="form.title" required maxlength="180" placeholder="填写项目名称" :aria-describedby="id + '-title-help'">
          <small :id="id + '-title-help'">最多 180 字</small>
        </label>
        <SocialOrganizerSelect v-model="form.organizer_dep_ids" :choices="departments" :locked-id="fixedLead" :mobile="nativeTimeSelects"
          :plan-lead="fixedLead === Number(plan?.organizer_dep_id)" :locked-name="fixedLead ? leadName : undefined" :disabled="!plan"
          :help="personal ? '可多选组织学院，牵头学院负责项目管理和审批。' : '可多选组织学院。牵头学院负责管理，所选学院与计划范围共同决定报名资格。'" />
        <label class="project-field">
          <FormFieldLabel required>实践类型</FormFieldLabel>
          <select v-model="form.activity_type" required><option value="">请选择实践类型</option><option v-for="type in options.activity_types" :key="type">{{ type }}</option></select>
        </label>
        <label class="project-field">
          <FormFieldLabel required help="默认否。开启后，学生须在提交安全材料时确认本人是否参加。">是否组织统一购买保险</FormFieldLabel>
          <select v-model="form.insurance_enabled"><option :value="0">否</option><option :value="1">是</option></select>
        </label>
        <div class="project-field project-period">
          <FormFieldLabel required>实践起止日期</FormFieldLabel>
          <PracticeDateTimeField v-for="field in dateFields" :key="field.key" v-model="form[field.key]" :field="field" :native="nativeTimeSelects"
            :range-label="field.key === 'start_at' ? '开始' : '结束'" :aria-describedby="id + '-period-help'" />
          <small :id="id + '-period-help'">日期限于计划周期。时分选填，默认开始 {{ dateFields[0].defaultTime }}、结束 {{ dateFields[1].defaultTime }}。</small>
        </div>
        <template v-if="!personal">
          <SocialProjectChoices v-model="form.enrollment_grade_ids" label="面向年级" search-hint="选择或搜索年级" :mobile="nativeTimeSelects" help="可多选，留空包含所属计划的所有授课年级。" :choices="grades" :disabled="!plan" />
          <SocialProjectChoices v-model="form.enrollment_profession_ids" label="面向专业" search-hint="按专业名称或编号查找" :mobile="nativeTimeSelects" :required="Boolean(options.project_professions_required)"
            :help="options.project_professions_required ? '请至少选择一个获授权的专业，可多选。' : '可多选，留空包含计划和组织单位范围内的专业。'" :choices="professions" :disabled="!plan" />
          <label class="project-field">
            <FormFieldLabel required>学生人数</FormFieldLabel>
            <input v-model.number="form.capacity" type="number" inputmode="numeric" min="1" max="4294967295" step="1" required placeholder="填写可报名人数" :aria-describedby="id + '-capacity-help'">
            <small :id="id + '-capacity-help'">填写正整数，报名审核通过后占用名额。</small>
          </label>
        </template>
        <template v-else>
          <label class="project-field"><span>申请学生</span><output class="project-readonly">{{ form.owner_student_name || options.students?.[0]?.name || '当前学生' }}{{ studentNum ? '（' + studentNum + '）' : '' }}</output></label>
          <label class="project-field"><span>学生人数</span><output class="project-readonly">1 人，仅申请学生本人</output></label>
        </template>
        <SocialProjectChoices v-model="form.teacher_ids" label="指导教师及工号" search-hint="按教师姓名或工号查找" :mobile="nativeTimeSelects" help="可按姓名或工号选择多名教师，也可由管理员稍后配置。" :choices="teachers" :disabled="!plan" />
        <div class="project-field project-content">
          <FormFieldLabel required>实践内容</FormFieldLabel>
          <RichTextEditor :model-value="form.content_html ?? form.content ?? ''" :plain-text="form.content_html == null"
            label="实践内容" placeholder="填写实践内容" :described-by="id + '-content-help'" required expandable
            @update:model-value="form.content_html = $event" />
          <small :id="id + '-content-help'">最多 100000 字</small>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, useId, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import SocialProjectChoices from './SocialProjectChoices.vue';
import SocialOrganizerSelect from './SocialOrganizerSelect.vue';
import PracticeDateTimeField from './PracticeDateTimeField.vue';
import RichTextEditor from './RichTextEditor.vue';
import { socialPracticeProjectDateFields } from '../socialPracticePlanDates';
import { socialPracticeTeacherName } from '../socialPracticeTeacherName';

const props = defineProps({
  form: Object, options: Object, isStudent: Boolean, plan: Object, nativeTimeSelects: Boolean,
  planName: String, planMessage: String, planReady: Boolean, planIssue: Boolean, checking: Boolean,
  originalLead: Object,
});
defineEmits(['recheck']);
const id = useId();
const dateFields = computed(() => socialPracticeProjectDateFields(props.form, props.plan));
const personal = computed(() => props.form.practice_mode === 'distributed');
const studentNum = computed(() => props.form.owner_student_num || (props.isStudent && props.options.students?.[0]?.student_num));
const departments = computed(() => (props.options.project_departments || []).map(row => ({ id: Number(row.dep_id), label: row.dep_name, code: row.dep_code || '', shortLabel: row.dep_short_name || '' })));
const fixedLead = computed(() => Number((props.form.id && props.form.organizer_dep_id) || props.plan?.organizer_dep_id) || null);
const leadName = computed(() => {
  const id = fixedLead.value || props.form.organizer_dep_ids?.[0];
  if (!id) return '';
  return departments.value.find(row => row.id === id)?.label
    || (Number(props.plan?.organizer_dep_id) === id && props.plan?.organizer_dep_name)
    || (Number(props.originalLead?.id) === id && props.originalLead?.name) || `学院（编号 ${id}）`;
});
const planGrades = computed(() => (props.plan?.grade_ids || [props.plan?.grade_id]).filter(Boolean).map(Number));
const grades = computed(() => (props.options.grades || []).map(row => ({
  id: Number(row.grade_id), label: row.grade_name, reason: planGrades.value.includes(Number(row.grade_id)) ? '' : '超出计划年级',
})));
const professions = computed(() => {
  const { form, options, plan } = props;
  const allowedGrades = form.enrollment_grade_ids?.length ? form.enrollment_grade_ids : planGrades.value;
  const restrictDepartments = form.uses_organizer_scope !== false || form.organizer_dep_ids?.length > 1;
  const scopes = plan?.scopes || [];
  const depNames = new Map(departments.value.map(row => [row.id, row.label]));
  const gradeNames = new Map(grades.value.map(row => [row.id, row.label]));
  const classes = new Map((options.classes || []).map(row => [Number(row.class_id), Number(row.profession_id)]));
  return (options.project_professions || options.professions || []).map(row => {
    const id = Number(row.profession_id), dep = Number(row.dep_id), grade = Number(row.grade_id);
    const inPlan = scopes.some(scope => scope.scope_type === 'school' || (scope.scope_type === 'college' && Number(scope.dep_id) === dep)
      || (['profession', 'class'].includes(scope.scope_type) && (Number(scope.profession_id) || classes.get(Number(scope.class_id))) === id));
    return { id, label: row.profession_name, detail: [row.profession_code && '专业编号 ' + row.profession_code, depNames.get(dep), gradeNames.get(grade)].filter(Boolean).join(' · '),
      reason: restrictDepartments && !form.organizer_dep_ids?.includes(dep) ? '不属于所选组织单位' : grade && !allowedGrades.includes(grade) ? '不属于所选年级' : !inPlan ? '超出计划专业范围' : '' };
  });
});
const teacherRows = computed(() => {
  const choices = props.options.project_teachers || props.options.teachers || [];
  return [...choices, ...(props.form.teachers || []).filter(row => props.form.teacher_ids?.includes(Number(row.teacher_id))
    && !choices.some(item => Number(item.teacher_id) === Number(row.teacher_id)))];
});
const teachers = computed(() => teacherRows.value.map(row => {
  const name = socialPracticeTeacherName(row.teacher_name), num = String(row.teacher_num ?? '').trim();
  return { id: Number(row.teacher_id), label: (name || '姓名待核实') + (num ? `（${num}）` : ''),
    unknownName: !name, reason: num ? '' : '教师档案缺少工号' };
}).sort((a, b) => Number(a.unknownName) - Number(b.unknownName)));

watch(() => props.form.plan_id, (id, previous) => {
  if (id === previous) return;
  Object.assign(props.form, { organizer_dep_ids: [], organizer_dep_id: null, enrollment_grade_ids: [], enrollment_profession_ids: [], uses_organizer_scope: true });
});
watch([fixedLead, () => props.plan?.id], ([id, planId]) => {
  if (!planId || !id) return;
  if (!props.form.organizer_dep_ids?.includes(id)) props.form.organizer_dep_ids = [id, ...(props.form.organizer_dep_ids || [])];
}, { immediate: true });
watch(() => props.form.organizer_dep_ids, ids => { props.form.organizer_dep_id = fixedLead.value || ids?.[0] || null; }, { deep: true, immediate: true });
watch([grades, professions], ([levels, majors]) => {
  if (!props.plan || personal.value) return;
  for (const [field, options] of [['enrollment_grade_ids', levels], ['enrollment_profession_ids', majors]]) {
    const ids = props.form[field] || [];
    const allowed = new Set(options.filter(row => !row.reason).map(row => row.id));
    if (ids.some(id => !allowed.has(Number(id)))) props.form[field] = ids.filter(id => allowed.has(Number(id)));
  }
});
watch(personal, value => { if (value) props.form.capacity = 1; }, { immediate: true });
</script>

<style scoped>
.social-project-editor {
  --project-control: var(--social-project-control-height, 36px);
  --project-line: var(--line, var(--app-line));
  --project-radius: var(--control-radius, var(--app-radius-sm, 8px));
  --project-surface: var(--surface, var(--app-surface));
  --project-muted: var(--muted, var(--app-text-secondary));
  --project-ink: var(--text, var(--app-text));
  --project-accent: var(--primary-ink, var(--primary, var(--app-primary)));
  display: grid; gap: 16px; min-width: 0; color: var(--project-ink);
}
.project-plan-group { display: grid; min-width: 0; gap: 16px; }
.project-context, .project-section {
  min-width: 0; margin: 0; border: 1px solid var(--project-line);
  border-radius: var(--panel-radius, var(--app-radius, 10px)); background: var(--project-surface);
}
.project-context { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 1fr); padding: 10px 20px; gap: 16px; }
.project-context > div { display: flex; align-items: baseline; min-width: 0; gap: 8px; }
.project-context dt { flex: none; }
.project-context > div + div { padding-inline-start: 20px; border-inline-start: 1px solid var(--project-line); }
.project-context dt, .project-field small, .project-plan-status { color: var(--project-muted); font-size: 12px; line-height: 1.5; }
.project-context dd { min-width: 0; margin: 0; font-size: 14px; font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
.project-context > div:last-child dd { color: var(--project-accent); }
.project-section { padding: 16px 20px; }
.project-section h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--project-ink); }
.project-section h3::before { content: ''; width: 3px; height: 16px; border-radius: 2px; background: var(--primary, var(--app-primary)); }
.project-plan-row { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 24px; align-items: end; }
.project-plan-status { display: flex; align-items: center; gap: 4px 8px; flex-wrap: wrap; padding: 4px 0; overflow-wrap: anywhere; }
.project-plan-status.has-error { color: var(--danger, var(--app-danger)); }
.project-plan-status button { min-height: 28px; padding: 0; border: 0; background: transparent; color: var(--project-accent); font: inherit; font-weight: 600; cursor: pointer; }
.project-plan-status button:disabled { opacity: .55; cursor: default; }
.project-fields-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 24px; align-items: start; }
.project-title, .project-content { grid-column: 1 / -1; }
.project-field { display: grid; align-content: start; min-width: 0; gap: 4px; font-size: 14px; line-height: 20px; }
.project-field small { text-align: start; overflow-wrap: anywhere; }
.project-field > :is(input, select, textarea), .project-readonly {
  box-sizing: border-box; width: 100%; min-width: 0; min-height: var(--project-control); padding: 6px 10px;
  border: 1px solid var(--project-line); border-radius: var(--project-radius); font: inherit;
  background: var(--project-surface); color: var(--project-ink); text-overflow: ellipsis;
}
.project-field > textarea { resize: vertical; line-height: 1.5; }
.project-readonly { display: flex; align-items: center; overflow-wrap: anywhere; background: var(--surface-2, var(--app-surface-muted)); }
.project-period { --control-height: var(--project-control); }
.social-project-editor :deep(.form-field-label-heading) { min-height: 20px; align-items: center; gap: 6px; font-size: 14px; font-weight: 500; line-height: 20px; }
.social-project-editor :deep(.form-field-requirement) { padding: 0 5px; border-radius: 4px; color: var(--project-muted); background: var(--surface-2, var(--app-surface-muted)); font-size: 11px; line-height: 16px; }
.social-project-editor :deep(.form-field-requirement.is-required) { color: var(--danger, var(--app-danger)); background: color-mix(in srgb, var(--danger, var(--app-danger)) 8%, var(--project-surface)); }
.social-project-editor :is(input, textarea, select, button):focus-visible { outline: 2px solid var(--project-accent); outline-offset: 2px; }
.social-project-editor.is-mobile { --social-project-control-height: 44px; gap: 12px; }
.is-mobile .project-plan-group { display: flex; flex-direction: column-reverse; gap: 4px; padding: 12px; border: 1px solid var(--project-line); border-radius: var(--app-radius); background: var(--project-surface); }
.is-mobile .project-plan-section { padding: 0; border: 0; }
.is-mobile .project-plan-section h3, .is-mobile .project-context > div:first-child { display: none; }
.is-mobile .project-context { grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 8px 0 0; border: 0; border-top: 1px solid var(--project-line); border-radius: 0; }
.is-mobile .project-context > div + div { display: flex; align-items: baseline; gap: 8px; padding: 0; border: 0; }
.is-mobile .project-context dt { flex: 0 0 4em; }
.is-mobile .project-context dd { min-width: 0; margin: 0; font-size: 13px; font-weight: 500; }
.is-mobile .project-plan-row, .is-mobile .project-fields-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
.is-mobile .project-plan-row { gap: 4px; }
.is-mobile .project-plan-status { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 0; }
.is-mobile .project-plan-status button { min-height: 44px; }
.is-mobile .project-basic-section { padding: 0; border: 0; background: transparent; }
.is-mobile .project-basic-section h3 { margin: 4px 0 8px; }
.is-mobile .project-fields-grid > * { padding: 12px; border: 1px solid var(--project-line); border-radius: var(--app-radius); background: var(--project-surface); }
.is-mobile .project-field > :is(input, textarea, select), .is-mobile :deep(.plan-date-controls :is(.plan-native-date, input, select)) { font-size: 16px; }
.is-mobile .project-fields-grid > :focus-within { border-color: color-mix(in srgb, var(--project-accent) 48%, var(--project-line)); }
@container (max-width: 620px) {
  .project-fields-grid, .project-plan-row { grid-template-columns: minmax(0, 1fr); }
  .project-plan-row { gap: 4px; }
}
</style>
