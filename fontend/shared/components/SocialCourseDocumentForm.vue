<template>
  <div class="course-document-form">
    <p v-if="loading" role="status">正在读取课程资料…</p>
    <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    <template v-if="record">
      <p class="form-context">{{ [record.project_title || target.project_title, record.teacher_name || target.teacher_name, statusText].filter(Boolean).join(' · ') }}</p>
      <p v-if="!isReport && target.kind === 'summary'">学校原件要求总结正文不少于 2000 字。当前正文 {{ wordCount }} 字。</p>
      <template v-if="isReport">
        <p>学院、班级、姓名、学号和已审核成绩取自系统。已有的项目信息直接带入。</p>
        <details v-if="record.legacy_content"><summary>原已保存的材料正文</summary><p class="legacy-content">{{ record.legacy_content }}</p></details>
        <dl class="cover-facts"><template v-for="[key, label] in reportIdentityFields" :key="key"><div><dt>{{ label }}</dt><dd>{{ record.cover?.[key] ?? '—' }}</dd></div></template></dl>
      </template>
      <fieldset v-for="group in groups" :key="group.title" :disabled="!record.editable || busy">
        <legend>{{ group.title }}</legend>
        <label v-for="[key, label, type] in group.fields" :key="key">
          <template v-if="isReport && fixedCover(key)">
            <span>{{ label }}（系统带入）</span><output>{{ displayCover(key) }}</output>
          </template>
          <template v-else>
            <FormFieldLabel :submit-required="required.includes(key)" :required="required.includes(key) ? undefined : false">{{ label }}</FormFieldLabel>
            <select v-if="key === 'practice_method'" v-model="form[key]"><option value="">请选择</option><option v-for="(label, value) in reportPracticeMethods" :key="value" :value="value">{{ label }}</option></select>
            <select v-else-if="key === 'activity_type'" v-model="form[key]"><option value="">请选择</option><option v-for="item in activityTypes" :key="item">{{ item }}</option></select>
            <input v-else-if="type" v-model="form[key]" :type="type" :maxlength="key === 'title' ? 180 : undefined">
            <textarea v-else v-model="form[key]" rows="4" />
          </template>
        </label>
      </fieldset>
      <fieldset v-if="isReport" :disabled="!record.editable || busy">
        <legend>活动与附录配图</legend>
        <p>可选。选择 JPG 或 PNG，指定放入报告的栏目。原有成果附件会保留。</p>
        <div v-for="(figure, index) in form.figures" :key="figure.file_id" class="figure-row">
          <span>{{ fileLabel(figure.file_id) }}</span>
          <label>放置栏目<select v-model="figure.section"><option v-for="[key,label] in figureSections" :value="key" :key="key">{{ label }}</option></select></label>
          <label>图注（选填）<input v-model="figure.caption" maxlength="180"></label>
          <button v-if="record.editable" type="button" @click="form.figures.splice(index, 1)">移除配图</button>
        </div>
        <label v-if="record.editable">添加配图<input type="file" accept="image/jpeg,image/png" multiple @change="addFigures"></label>
      </fieldset>
      <p v-if="notice" role="status">{{ notice }}</p>
      <footer>
        <button v-if="record.editable" :disabled="busy" type="button" @click="save(false)">保存草稿</button>
        <button v-if="record.editable" :disabled="busy" type="button" @click="save(true)">{{ isReport ? '提交审核' : '提交定稿' }}</button>
        <button v-if="exportable" :disabled="busy || exporting || dirty" type="button" @click="emit('export', exportParams)">导出 Word 至下载中心</button>
      </footer>
    </template>
    <button v-else-if="!loading && error" type="button" @click="load">重新读取</button>
  </div>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import { reportGroups, reportIdentityFields, reportPracticeMethods } from '../socialPracticeDocuments';
const props = defineProps({ target: Object, request: Function, upload: Function, exporting: Boolean });
const emit = defineEmits(['export', 'saved', 'busy']);
const activityTypes = ['社会调查','志愿者服务','公益活动','普法宣传','社区服务','其他'];
const figureSections = [['activities','主要活动及实践项目'],['outcomes','实践成果展示'],['evidence','重要资料展示'],['impact','社会影响展示']];
const layout = {
  syllabus: [{ title: '教学大纲正文', fields: [['learning_analysis','学情调查'],['objectives','一、课程教育教学目标'],['schedule','二、课程的内容、形式及时间安排'],['organization','三、课程的组织与实施'],['references','四、参考书目及影音资料'],['assessment','五、课程的评价考核']] }],
  summary: [{ title: '课程总结', fields: [['document_date','落款日期','date'],['overview','一、社会实践课程指导概述'],['process','二、社会实践指导过程总结'],['reflection','三、社会实践指导反思及建议'],['additional','补充内容']] }],
  report: reportGroups,
};
const groups = computed(() => layout[props.target.kind]);
const isReport = computed(() => props.target.kind === 'report');
const loading = ref(false), busy = ref(false), error = ref(''), notice = ref(''), record = ref(null), form = ref({}), original = ref(''), attachments = ref([]);
let alive = true;
onBeforeUnmount(() => { alive = false; });
const required = computed(() => record.value?.required_on_submit || []);
const dirty = computed(() => original.value !== JSON.stringify(form.value));
const statusText = computed(() => ({ draft: '草稿', submitted: '已定稿', wait: '已提交，待审核', accept: '已审核', modify: '已退回，可修改' }[record.value?.status] || '未填写'));
const exportable = computed(() => ['submitted','wait','accept'].includes(record.value?.status));
const exportParams = computed(() => ({ kind: props.target.kind, project_id: props.target.project_id, ...(isReport.value ? {} : { teacher_id: props.target.teacher_id }), source: 'form' }));
const wordCount = computed(() => Array.from(['overview','process','reflection','additional'].map(key => form.value[key] || '').join('').replace(/\s/gu,'')).length);
const fixedCover = key => ['practice_method','location','activity_type','start_date','end_date'].includes(key) && Boolean(record.value?.cover?.[key]);
const displayCover = key => key === 'practice_method' ? (reportPracticeMethods[record.value.cover[key]] || record.value.cover[key]) : record.value.cover[key];
function fileLabel(id) { const file = attachments.value.find(f => Number(f.file_id || f.id) === Number(id)); return file?.download_name || file?.name || '配图'; }
async function load() {
  loading.value = true; error.value = '';
  try {
    const query = new URLSearchParams({ project_id: props.target.project_id });
    if (!isReport.value) { query.set('kind', props.target.kind); query.set('teacher_id', props.target.teacher_id); }
    const data = await props.request('/social-practice/' + (isReport.value ? 'student-report' : 'teacher-document') + '?' + query);
    if (!alive) return;
    record.value = data;
    attachments.value = [...(data.attachments || [])];
    form.value = isReport.value ? { ...(data.report_form || {}), title: data.title || '', figures: [...(data.report_form?.figures || [])] } : { ...(data.form || {}) };
    original.value = JSON.stringify(form.value);
  } catch (e) { if (alive) error.value = e.message; } finally { if (alive) loading.value = false; }
}
onMounted(load);
function setBusy(value) { busy.value = value; emit('busy',value); }
async function addFigures(event) {
  const files = [...event.target.files]; event.target.value = ''; if (!files.length) return;
  error.value = ''; setBusy(true);
  try {
    for (const file of files) {
      if (!['image/jpeg','image/png'].includes(file.type)) throw new Error('请选择 JPG 或 PNG 图片');
      const added = await props.upload(file, { category: 'social_practice_material', is_temporary: 'false' });
      if (!alive) return;
      const id = Number(added.file_id);
      if (!attachments.value.some(f => Number(f.file_id || f.id) === id)) attachments.value.push({ file_id: id, name: file.name });
      if (!form.value.figures.some(f => Number(f.file_id) === id)) form.value.figures.push({ file_id: id, section: 'activities', caption: '' });
    }
  } catch (e) { if (alive) error.value = e.message; } finally { if (alive) setBusy(false); }
}
async function save(submit) {
  if (busy.value) return;
  error.value = ''; notice.value = '';
  if (submit) {
    const missing = groups.value.flatMap(g => g.fields).find(([k]) => required.value.includes(k) && !String(form.value[k] || '').trim() && !fixedCover(k));
    if (missing) { error.value = '提交前请填写' + missing[1]; return; }
  }
  setBusy(true);
  try {
    const data = record.value, { title, ...report } = form.value;
    const payload = isReport.value
      ? { id: data.id, plan_id: data.plan_id, project_id: props.target.project_id, student_id: data.student_id, submit_scope: 'student', material_type: data.material_type,
          title, file_ids: attachments.value.map(f => Number(f.file_id || f.id)), report_form: report, submit }
      : { project_id: props.target.project_id, kind: props.target.kind, form: form.value, submit };
    await props.request('/social-practice/' + (isReport.value ? 'save-material' : 'teacher-document'), { method: 'POST', body: JSON.stringify(payload) });
    if (!alive) return;
    await load();
    if (alive) { notice.value = submit ? (isReport.value ? '报告已提交审核。' : '已提交定稿，可以导出 Word。') : '草稿已保存。'; emit('saved'); }
  } catch (e) { if (alive) error.value = e.message; } finally { if (alive) setBusy(false); }
}
</script>
<style scoped>
.course-document-form, .course-document-form fieldset, .course-document-form label { display: grid; gap: 8px; min-width: 0; }
.course-document-form { gap: 16px; color: var(--text, var(--app-text)); }
.course-document-form p, .cover-facts { margin: 0; }
.course-document-form fieldset { margin: 0; padding: 10px 0; border: 0; gap: 14px; }
.course-document-form legend { font-weight: 650; padding: 0; }
.course-document-form :is(input, select, textarea, output) { box-sizing: border-box; width: 100%; padding: 8px; font: inherit; color: inherit; background: var(--surface, var(--app-surface)); border: 1px solid var(--line, var(--app-line)); border-radius: var(--control-radius, 6px); }
.course-document-form textarea { line-height: 1.5; resize: vertical; }
.course-document-form .form-error { color: var(--danger, var(--app-danger)); }
.course-document-form footer, .cover-facts { display: flex; gap: 8px 16px; flex-wrap: wrap; }
.course-document-form button { padding: 7px 12px; font: inherit; color: inherit; background: var(--surface, var(--app-surface)); border: 1px solid var(--line, var(--app-line)); border-radius: var(--control-radius,6px); cursor: pointer; }
.course-document-form button:disabled { opacity: .55; cursor: default; }
.cover-facts dd { margin: 2px 0 0; }
.form-context,.cover-facts dt { color: var(--muted,var(--app-text-secondary)); }
.legacy-content { white-space: pre-wrap; }
.figure-row { display: grid; gap: 6px; }
</style>
