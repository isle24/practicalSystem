<script setup>
import { ref } from 'vue';
import EducationCoursePicker from './EducationCoursePicker.vue';

const props = defineProps({ form: { type: Object, required: true }, fetchCourses: Function, savePlan: Function });
const emit = defineEmits(['busy']);
const open = ref(false), selected = ref(null), saving = ref(false), notice = ref(''), error = ref('');
const matches = params => props.fetchCourses({ ...params, legacy_plan_id: props.form.id });
async function bind() {
  if (!selected.value || saving.value) return;
  saving.value = true; error.value = ''; emit('busy', true);
  try {
    const result = await props.savePlan({ resource: 'plan', id: props.form.id, bind_education_course_key: selected.value.key });
    props.form.education_course_key = result.education_course_key;
    props.form.code = result.code;
    notice.value = '关联已保存。请按原流程提交计划审核。';
  } catch (e) { error.value = e.message; }
  finally { saving.value = false; emit('busy', false); }
}
</script>
<template>
  <section class="legacy-course-binding">
    <template v-if="form.education_course_key">
      <strong>已关联教务课程</strong>
      <span>{{ [form.code, form.title].filter(Boolean).join(' · ') }}（{{ form.education_course_key.startsWith('teaching:') ? '教学计划中心' : '同步执行计划' }} #{{ form.education_course_key.split(':')[1] }}）</span>
      <small v-if="notice" role="status">{{ notice }}</small>
    </template>
    <template v-else>
      <button type="button" :aria-expanded="open" @click="open = !open">关联教务课程</button>
      <template v-if="open">
        <p>在原学院内选择同名、同代码的教务课程。原代码为空时同时补入代码。此操作单独保存，保留原报名范围、项目及课表内容。</p>
        <EducationCoursePicker purpose="legacy" :model-value="selected?.key || ''" :selected="selected" :fetch-courses="matches" label="匹配的教务课程" @select="selected = $event" />
        <button type="button" :disabled="!selected || saving" @click="bind">{{ saving ? '正在保存…' : '保存课程关联' }}</button>
        <small v-if="error" role="alert">{{ error }}</small>
      </template>
    </template>
  </section>
</template>
<style scoped>
.legacy-course-binding{display:grid;grid-column:1/-1;gap:6px;font-size:14px}.legacy-course-binding p{margin:0;color:var(--el-text-color-secondary,#606b77)}.legacy-course-binding button{justify-self:start;color:var(--el-color-primary,#285e97);background:transparent;border:0;padding:5px 0;font:inherit;cursor:pointer}.legacy-course-binding button:disabled{opacity:.55;cursor:default}
</style>
