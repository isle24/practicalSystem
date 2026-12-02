<template>
  <fieldset class="social-project-fields">
    <label class="wide"><FormFieldLabel required>项目名称</FormFieldLabel><input v-model="form.title" required maxlength="180"></label>
    <label><FormFieldLabel required>组织单位</FormFieldLabel><select v-model="form.organizer_dep_id" required><option :value="null">请选择组织单位</option><option v-for="unit in options.project_departments" :key="unit.dep_id" :value="unit.dep_id">{{ unit.dep_name }}</option></select></label>
    <label><FormFieldLabel required>实践类型</FormFieldLabel><select v-model="form.activity_type" required><option value="">请选择实践类型</option><option v-for="type in options.activity_types" :key="type">{{ type }}</option></select></label>
    <PracticeDateTimeField v-for="field in dateFields" :key="field.key" v-model="form[field.key]" :field="field" :native="nativeTimeSelects" />
    <label><FormFieldLabel required help="填写正整数，学生报名获准后占用名额">所需人数</FormFieldLabel><input v-model.number="form.capacity" type="number" min="1" max="4294967295" step="1" required></label>
    <label><FormFieldLabel :required="false" help="留空时使用所属计划的招生范围">限定专业</FormFieldLabel><select v-model="form.enrollment_profession_id" :disabled="!plan"><option :value="null">不限专业</option><option v-for="item in professions" :key="item.profession_id" :value="item.profession_id">{{ item.profession_name }}</option></select></label>
    <label><span>指导教师</span><output>{{ teacher?.teacher_name || form.leader_teacher_name || (isTeacher ? '请完善当前账号的教师档案' : '由管理员在实施申请审核时指定') }}</output></label>
    <label><span>指导教师工号</span><output>{{ teacher?.teacher_num || form.leader_teacher_num || (isTeacher ? '请先完善当前教师档案的工号' : '待指定') }}</output></label>
    <label class="wide"><FormFieldLabel required>实践内容</FormFieldLabel><textarea v-model="form.content" required rows="4" maxlength="100000"></textarea></label>
    <label><FormFieldLabel :required="false" help="留空时自动生成">项目编号</FormFieldLabel><input v-model="form.project_code" maxlength="120"></label>
    <label><FormFieldLabel :required="false">实践地点</FormFieldLabel><input v-model="form.location" maxlength="255"></label>
    <label class="wide"><FormFieldLabel :required="false">实践目标</FormFieldLabel><textarea v-model="form.objective" rows="2" maxlength="10000"></textarea></label>
  </fieldset>
</template>

<script setup>
import { computed, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import PracticeDateTimeField from './PracticeDateTimeField.vue';
import { socialPracticeProjectDateFields } from '../socialPracticePlanDates';

const props = defineProps({ form: Object, options: Object, isTeacher: Boolean, plan: Object, nativeTimeSelects: Boolean });
const dateFields = computed(() => socialPracticeProjectDateFields(props.form, props.plan));
const teacher = computed(() => props.options.teachers.find(row => Number(row.teacher_id) === Number(props.form.leader_teacher_id || (props.isTeacher && props.options.current_teacher_id))));
const professions = computed(() => {
  if (!props.plan) return [];
  const scopes = props.plan.scopes || [];
  return props.options.professions.filter(item => (!item.grade_id || !props.plan.grade_id || Number(item.grade_id) === Number(props.plan.grade_id))
    && scopes.some(scope => scope.scope_type === 'school'
      || (scope.scope_type === 'college' && Number(scope.dep_id) === Number(item.dep_id))
      || (['profession', 'class'].includes(scope.scope_type) && Number(scope.profession_id || props.options.classes.find(row => Number(row.class_id) === Number(scope.class_id))?.profession_id) === Number(item.profession_id))));
});
watch(professions, items => {
  if (props.form.enrollment_profession_id && !items.some(row => Number(row.profession_id) === Number(props.form.enrollment_profession_id))) props.form.enrollment_profession_id = null;
});
watch(() => props.options.project_departments, units => {
  if (!props.form.organizer_dep_id && units?.length === 1) props.form.organizer_dep_id = units[0].dep_id;
}, { immediate: true });
</script>

<style scoped>
.social-project-fields{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 18px;min-width:0;margin:0;padding:0;border:0}
.social-project-fields label{display:grid;align-content:start;gap:5px;min-width:0;font-size:14px}
.social-project-fields .wide{grid-column:1/-1}
.social-project-fields input,.social-project-fields select,.social-project-fields textarea{box-sizing:border-box;width:100%;min-width:0;min-height:36px;padding:7px 9px;border:1px solid var(--el-border-color,#c9d1da);border-radius:5px;font:inherit;background:var(--el-bg-color,#fff);color:inherit}
.social-project-fields output{min-height:24px;padding:6px 0}
@media(max-width:600px){.social-project-fields{grid-template-columns:1fr}}
</style>
