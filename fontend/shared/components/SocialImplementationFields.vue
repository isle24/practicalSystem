<script setup>
import { computed, ref, useId, watch } from 'vue';
import { ChevronDown, Paperclip, Plus } from '@lucide/vue';
import FilePreviewButton from './FilePreviewButton.vue';
import PracticeImplementationBudget from './PracticeImplementationBudget.vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({
  form: { type: Object, required: true }, project: Object, plan: Object, options: Object,
  readonly: Boolean, uploadFile: Function, request: Function, backendUrl: Function,
});
const emit = defineEmits(['uploading','budget-blocked']);
const uploading = ref(false), uploadError = ref('');
const legacyTerm = ref(''), id = useId();
const fields = computed(() => props.form.application_form || {});
const projectYear = computed(() => props.project?.academic_year || props.form.project_academic_year);
const isPersonal = computed(() => (props.project?.practice_mode || props.form.practice_mode) === 'distributed');
const course = computed(() => props.plan?.course_fields || props.plan || {});
const defaults = computed(() => ({
  unit_name: props.project?.organizer_dep_name || props.plan?.organizer_dep_name || props.form.organizer_dep_name,
  academic_term: projectYear.value || [course.value.academic_year, course.value.semester].filter(Boolean).join(' '),
  course_name: props.plan?.title || props.project?.plan_title || props.form.plan_title,
  credit: course.value.practice_credit ?? props.plan?.credit,
  activity_type: props.project?.activity_type,
  organization_mode: isPersonal.value ? '分散' : '集中',
}));
const facts = computed(() => [
  ...(props.readonly ? [['申请编号', props.form.id], ['申请人档案院系', props.form.applicant_department || '未记录']] : []),
  ['单位名称', fields.value.unit_name || defaults.value.unit_name],
  ['课程名称', fields.value.course_name || defaults.value.course_name],
  ['学分', fields.value.credit ?? defaults.value.credit], ['实践类型', fields.value.activity_type || defaults.value.activity_type],
  ['组织形式', fields.value.organization_mode || defaults.value.organization_mode],
]);
const years = computed(() => [...new Set([fields.value.academic_year,...(props.options?.academic_years || [])].filter(Boolean))].sort().reverse());
const monthNotice = computed(() => {
  const { semester, month } = fields.value;
  if (!semester || !month) return '';
  const first = Number(semester) === 1;
  if (first === (month >= 9 || month === 1)) return '';
  return `${first ? '第一学期通常为 9 月至次年 1 月' : '第二学期通常为 2 至 8 月'}。已选 ${month} 月，请核对实际实施月份，确认无误可直接提交。`;
});
const proposalLength = computed(() => Array.from(String(props.form.content || '').replace(/\s/gu, '')).length);
const columns = [['profession','专业'],['grade','年级'],['week','周次'],['weekday','星期'],['location','地点'],['time','时间'],['leader','带队']];
const totalStudents = computed(() => isPersonal.value ? 1 : (fields.value.arrangements?.reduce((n, row) => n + (Number(row.count) || 0), 0) || fields.value.total_students || props.project?.capacity));
const invalidAmount = computed(() => (fields.value.expenses || []).some(row => row.amount !== '' && row.amount != null && !/^\d{1,10}(?:\.\d{1,2})?$/.test(String(row.amount))));
const totalBudget = computed(() => fields.value.expenses?.length ? (fields.value.expenses.reduce((sum, item) => sum + Math.round((Number(item.amount) || 0) * 100), 0) / 100).toFixed(2) : (props.readonly ? props.form.budget_amount ?? '0.00' : '0.00'));
watch(() => [props.form, props.form.project_id, props.options?.current_academic_term, projectYear.value], ([form]) => {
  if (props.readonly || !form.project_id) return;
  form.application_form ||= {};
  const f = form.application_form;
  f.arrangements ||= [];
  if (!Array.isArray(f.expenses)) f.expenses = Number(form.budget_amount) > 0 ? [{ name: '原申请预算', amount: form.budget_amount }] : [];
  const raw = String(f.academic_term || '').trim();
  const priorYear = raw.match(/(\d{4})\s*[-—–至]\s*(\d{4})/u);
  const priorTerm = raw.replace(/.*?\d{4}\s*[-—–至]\s*\d{4}/u, '').match(/(?:第?\s*([12一二])(?:学期)?|([春秋])季?(?:学期)?)/u);
  legacyTerm.value = raw && (!priorYear || !priorTerm) ? raw : '';
  const current = props.options?.current_academic_term || {};
  form.budget_year ||= current.budget_year || '';
  f.academic_year ||= priorYear ? priorYear[1]+'-'+priorYear[2] : raw ? '' : current.academic_year || '';
  if (projectYear.value) f.academic_year = projectYear.value;
  f.semester ||= priorTerm ? (['1','一','秋'].includes(priorTerm[1]||priorTerm[2])?'1':'2') : raw ? '' : current.semester || '';
  f.month ??= '';
  form.attachments ||= [];
}, { immediate: true });
function addArrangement() {
  fields.value.arrangements.push({ profession: '', grade: '', count: isPersonal.value ? 1 : '', week: '', weekday: '', location: props.project?.location || '', time: '', leader: '' });
}
async function addFiles(event) {
  const input = event.target;
  uploading.value = true; emit('uploading', true); uploadError.value = '';
  try {
    for (const file of Array.from(input.files || [])) {
      const saved = await props.uploadFile(file, { category: 'social_practice_implementation', is_temporary: 'false' });
      if (!props.form.attachments.some(item => Number(item.file_id || item.id) === Number(saved.file_id))) props.form.attachments.push({ ...saved, id: saved.file_id, name: saved.name || file.name });
    }
  } catch (error) { uploadError.value = error.message; }
  finally { uploading.value = false; emit('uploading', false); input.value = ''; }
}
</script>

<template>
  <div class="implementation-fields" :class="{ 'is-readonly': readonly }">
    <section v-if="$slots.project && !readonly" class="impl-section">
      <h3>申请信息</h3>
      <div class="impl-grid">
        <label class="impl-field">
          <FormFieldLabel required>所属项目</FormFieldLabel>
          <span class="impl-select impl-project-select">
            <slot name="project" :input-id="id + '-project'" :help-id="id + '-project-help'" />
            <ChevronDown class="impl-project-arrow" :size="16" aria-hidden="true" />
          </span>
          <small :id="id + '-project-help'" class="impl-help">{{ form.id ? '已保存的申请不可变更所属项目。' : '选择可办理的项目。已有申请请从列表继续办理。' }}</small>
        </label>
        <label class="impl-field">
          <FormFieldLabel required>实施申请名称</FormFieldLabel>
          <input v-model="form.title" required maxlength="180" placeholder="请输入实施申请名称" :aria-describedby="id + '-title-help'">
          <small :id="id + '-title-help'" class="impl-help">保存时必填，最多 180 字。</small>
        </label>
        <label v-if="form.venue_requirement || form.show_legacy_requirements" class="impl-field">
          <FormFieldLabel :required="false">原场地要求</FormFieldLabel><textarea v-model="form.venue_requirement" rows="2" maxlength="10000"></textarea>
        </label>
        <label v-if="form.material_requirement || form.show_legacy_requirements" class="impl-field">
          <FormFieldLabel :required="false">原材料要求</FormFieldLabel><textarea v-model="form.material_requirement" rows="2" maxlength="10000"></textarea>
        </label>
      </div>
    </section>

    <template v-if="readonly || form.project_id">
      <section class="impl-section">
        <h3>课程与实施方案</h3>
        <dl class="implementation-facts">
          <div v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value ?? '—' }}</dd></div>
        </dl>
        <div class="impl-grid impl-academic">
          <template v-if="readonly">
            <label class="impl-field"><FormFieldLabel>学年学期</FormFieldLabel><output>{{ fields.academic_term || defaults.academic_term || '—' }}</output></label>
            <label class="impl-field"><FormFieldLabel>月份</FormFieldLabel><output>{{ fields.month ? fields.month + '月' : '—' }}</output></label>
          </template>
          <template v-else>
            <label class="impl-field">
              <FormFieldLabel required>学年</FormFieldLabel>
              <output v-if="projectYear">{{ projectYear }} 学年</output>
              <span v-else class="impl-select"><select v-model="fields.academic_year" required :aria-describedby="legacyTerm ? id + '-term-help' : undefined"><option disabled value="">请选择学年</option><option v-for="y in years" :key="y" :value="y">{{ y }} 学年</option></select><ChevronDown :size="16" aria-hidden="true" /></span>
            </label>
            <label class="impl-field">
              <FormFieldLabel required>学期</FormFieldLabel>
              <span class="impl-select"><select v-model="fields.semester" required :aria-describedby="legacyTerm ? id + '-term-help' : undefined"><option disabled value="">请选择学期</option><option value="1">第一学期</option><option value="2">第二学期</option></select><ChevronDown :size="16" aria-hidden="true" /></span>
            </label>
            <label class="impl-field">
              <FormFieldLabel :required="false">月份</FormFieldLabel>
              <span class="impl-select"><select v-model="fields.month" :aria-describedby="monthNotice ? id + '-month-help' : undefined"><option value="">请选择实际月份</option><option v-for="month in 12" :key="month" :value="month">{{ month }}月</option></select><ChevronDown :size="16" aria-hidden="true" /></span>
            </label>
            <p v-if="legacyTerm" :id="id + '-term-help'" class="impl-wide impl-note">原学年学期为“{{ legacyTerm }}”，请选择对应的学年和学期。</p>
          </template>
          <label class="impl-field">
            <FormFieldLabel :required="readonly ? undefined : false">课程类型</FormFieldLabel>
            <output v-if="readonly">{{ fields.course_type || '—' }}</output><input v-else v-model="fields.course_type" maxlength="100" placeholder="如独立设课">
          </label>
          <label class="impl-field">
            <FormFieldLabel :required="readonly ? undefined : false">实习方式</FormFieldLabel>
            <output v-if="readonly">{{ fields.practice_method || '—' }}</output><input v-else v-model="fields.practice_method" maxlength="100" placeholder="如现场实习">
          </label>
          <p v-if="!readonly && monthNotice" :id="id + '-month-help'" class="impl-wide impl-note" role="status">{{ monthNotice }}</p>
          <label class="impl-field impl-wide">
            <FormFieldLabel :required="readonly ? undefined : true">实施方案</FormFieldLabel>
            <output v-if="readonly" class="impl-prose">{{ form.content || '—' }}</output>
            <template v-else>
              <textarea v-model="form.content" class="impl-proposal" rows="5" required minlength="200" maxlength="100000" placeholder="填写实践内容和具体实施安排" :aria-describedby="id + '-proposal-help ' + id + '-count'"></textarea>
              <span class="impl-field-foot">
                <small :id="id + '-proposal-help'" class="impl-help">保存时至少填写 200 个非空白字符。</small>
                <small :id="id + '-count'" class="impl-count" :class="{ 'is-met': proposalLength >= 200 }">已填写 {{ proposalLength }} 字<span v-if="proposalLength"> · {{ proposalLength < 200 ? '还需 ' + (200 - proposalLength) + ' 字' : '已达标' }}</span></small>
              </span>
            </template>
          </label>
        </div>
      </section>

      <section class="impl-section">
        <div class="impl-heading"><h3>实习组织安排</h3><span class="impl-total">总人数 <strong>{{ totalStudents ?? '—' }}</strong> 人</span></div>
        <p v-if="!readonly" class="impl-help">{{ isPersonal ? '仅安排申请学生本人，无需指定指导教师。' : '可按专业填写预计安排，申请时无需添加学生或指定指导教师。' }}</p>
        <table v-if="fields.arrangements?.length" class="impl-table impl-arrangements" aria-label="实习组织安排">
          <thead><tr><th v-for="[key, label] in columns" :key="key" scope="col">{{ label }}</th><th scope="col">预计人数</th><th v-if="!readonly" scope="col" class="impl-action-col">操作</th></tr></thead>
          <tbody>
            <tr v-for="(row, i) in fields.arrangements" :key="i">
              <td v-for="[key, label] in columns" :key="key">
                <label class="impl-cell"><FormFieldLabel class="impl-cell-name" :required="readonly ? undefined : false">{{ label }}</FormFieldLabel><output v-if="readonly">{{ row[key] || '—' }}</output><input v-else v-model="row[key]" maxlength="255"></label>
              </td>
              <td><label class="impl-cell"><FormFieldLabel class="impl-cell-name" :required="readonly || isPersonal ? undefined : true">预计人数</FormFieldLabel><output v-if="readonly || isPersonal">{{ isPersonal ? 1 : row.count }}</output><input v-else v-model="row.count" required type="number" inputmode="numeric" min="1" step="1" :max="project?.capacity" :aria-describedby="id + '-arrangement-help'"></label></td>
              <td v-if="!readonly" class="impl-row-action"><button type="button" class="impl-remove" :aria-label="'移除第 ' + (i + 1) + ' 条组织安排'" @click="fields.arrangements.splice(i, 1)">移除</button></td>
            </tr>
          </tbody>
        </table>
        <p v-if="!readonly && fields.arrangements?.length" :id="id + '-arrangement-help'" class="impl-help">{{ isPersonal ? '预计人数固定为 1 人，其余字段选填。' : '每行的预计人数须填写正整数' + (project?.capacity ? '，合计不超过 ' + project.capacity + ' 人' : '') + '。其余字段选填。' }}</p>
        <p v-if="readonly && !fields.arrangements?.length" class="impl-help">未填写组织安排。</p>
        <button v-if="!readonly && (!isPersonal || !fields.arrangements.length)" type="button" class="impl-add" @click="addArrangement"><Plus :size="16" aria-hidden="true" />添加组织安排</button>
      </section>

      <section class="impl-section">
        <div class="impl-heading"><h3>实习经费</h3><span v-if="readonly" class="impl-total">总金额 <strong>{{ totalBudget }}</strong> 元</span></div>
        <p v-if="readonly" class="impl-note">预算年度　{{ form.budget_year ? form.budget_year + ' 年' : '未记录' }}</p>
        <PracticeImplementationBudget v-else v-model:budget-year="form.budget_year" :request="request" :project-id="form.project_id" :entity-id="form.id" :academic-year="fields.academic_year" :amount="totalBudget" :invalid-amount="invalidAmount" :line-count="fields.expenses?.length || 0" @blocked="emit('budget-blocked', $event)" />
        <table v-if="fields.expenses?.length" class="impl-table impl-expenses" aria-label="实习经费明细">
          <thead><tr><th scope="col">费用名称</th><th scope="col">金额（元）</th><th v-if="!readonly" scope="col" class="impl-action-col">操作</th></tr></thead>
          <tbody>
            <tr v-for="(row, i) in fields.expenses" :key="i">
              <td><label class="impl-cell"><FormFieldLabel class="impl-cell-name" :required="readonly ? undefined : true">费用名称</FormFieldLabel><output v-if="readonly">{{ row.name }}</output><input v-else v-model="row.name" required maxlength="180" placeholder="填写费用名称"></label></td>
              <td><label class="impl-cell"><FormFieldLabel class="impl-cell-name" :required="readonly ? undefined : true">金额（元）</FormFieldLabel><output v-if="readonly">{{ row.amount }}</output><input v-else v-model="row.amount" type="number" inputmode="decimal" min="0" step="0.01" max="9999999999.99" required placeholder="0.00" :aria-describedby="id + '-expense-help'"></label></td>
              <td v-if="!readonly" class="impl-row-action"><button type="button" class="impl-remove" :aria-label="'移除第 ' + (i + 1) + ' 条经费明细'" @click="fields.expenses.splice(i, 1)">移除</button></td>
            </tr>
          </tbody>
        </table>
        <p v-if="!readonly || !fields.expenses?.length" :id="id + '-expense-help'" class="impl-help">{{ readonly ? '未填写经费明细。' : fields.expenses.length ? '每项须填写费用名称及非负金额，金额最多两位小数。' : '如需经费，可添加费用名称和金额。' }}</p>
        <button v-if="!readonly" type="button" class="impl-add" @click="fields.expenses.push({ name: '', amount: '' })"><Plus :size="16" aria-hidden="true" />添加经费明细</button>
      </section>

      <section class="impl-section">
        <h3>备注与附件</h3>
        <label class="impl-field">
          <FormFieldLabel :required="readonly ? undefined : false">备注</FormFieldLabel>
          <output v-if="readonly" class="impl-prose">{{ fields.remark || '—' }}</output><textarea v-else v-model="fields.remark" rows="2" maxlength="2000" placeholder="补充说明，最多 2000 字"></textarea>
        </label>
        <FormFieldLabel :required="readonly ? undefined : false">附件</FormFieldLabel>
        <ul v-if="form.attachments?.length" class="impl-files">
          <li v-for="(file, i) in form.attachments" :key="file.file_id || file.id">
            <span>{{ file.download_name || file.name || '附件 ' + (i + 1) }}</span><FilePreviewButton :file="file" />
            <button v-if="!readonly" type="button" class="impl-remove" :aria-label="'移除附件 ' + (file.download_name || file.name || i + 1)" @click="form.attachments.splice(i, 1)">移除</button>
          </li>
        </ul>
        <p v-else-if="readonly" class="impl-help">无附件。</p>
        <label v-if="!readonly && uploadFile" class="impl-add impl-upload" :class="{ 'is-disabled': uploading }">
          <Paperclip :size="16" aria-hidden="true" /><span>{{ uploading ? '正在上传' : '添加附件' }}</span>
          <input type="file" multiple :disabled="uploading" aria-label="添加实施申请附件" @change="addFiles">
        </label>
        <span v-if="!readonly && uploading" class="impl-sr" role="status">正在上传</span><p v-if="!readonly && uploadError" class="impl-error" role="alert">{{ uploadError }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.implementation-fields {
  --impl-control: 36px;
  --impl-line: var(--line, var(--ui-border));
  --impl-control-line: var(--line-strong, var(--app-line-strong, var(--ui-border-strong)));
  --impl-radius: var(--control-radius, var(--ui-radius-sm));
  --impl-paper: var(--surface, var(--ui-surface));
  --impl-subtle: var(--surface-2, var(--ui-surface-subtle));
  --impl-ink: var(--text, var(--ui-text));
  --impl-muted: var(--muted, var(--ui-text-secondary));
  --impl-accent: var(--primary-ink, var(--primary, var(--ui-primary)));
  --impl-danger: var(--danger, var(--ui-danger));
  container: implementation / inline-size;
  grid-column: 1 / -1; display: grid; gap: 16px; min-width: 0;
  color: var(--impl-ink); font-size: 14px; line-height: 1.5;
}
.impl-section {
  display: grid; align-content: start; gap: 12px; min-width: 0; padding: 16px 20px;
  border: 1px solid var(--impl-line); border-radius: var(--panel-radius, var(--app-radius, 10px)); background: var(--impl-paper);
}
.impl-section h3 { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--impl-ink); font-size: 16px; font-weight: 600; line-height: 24px; }
.impl-section h3::before { content: ''; flex: none; width: 3px; height: 16px; border-radius: 2px; background: var(--primary, var(--ui-primary)); }
.impl-heading, .impl-field-foot { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px 16px; }
.implementation-facts { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px 16px; margin: 0; padding: 10px 12px; border: 1px solid var(--impl-line); border-radius: var(--impl-radius); background: var(--impl-subtle); }
@container implementation (min-width: 740px) {
  .implementation-facts { grid-template-columns: repeat(5,minmax(0,1fr)); }
  .impl-grid.impl-academic { grid-template-columns: repeat(5,minmax(0,1fr)); }
}
.implementation-facts > div { display: grid; gap: 2px; min-width: 0; align-content: start; }
.implementation-facts dt, .impl-help, .impl-count, .impl-total { color: var(--impl-muted); font-size: 12px; line-height: 1.5; }
.implementation-facts dd { min-width: 0; margin: 0; font-weight: 500; overflow-wrap: anywhere; }
.impl-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 24px; align-items: start; }
.impl-field, .impl-cell { display: grid; align-content: start; gap: 5px; min-width: 0; }
.impl-wide { grid-column: 1 / -1; }
.implementation-fields :deep(.form-field-label-heading) { align-items: center; gap: 6px; min-height: 20px; color: var(--impl-ink); font-size: 14px; line-height: 20px; font-weight: 500; }
.implementation-fields :deep(.form-field-requirement) { padding: 0 5px; border-radius: 4px; color: var(--impl-muted); background: var(--impl-subtle); font-size: 11px; line-height: 16px; }
.implementation-fields :deep(.form-field-requirement.is-required) { color: var(--impl-danger); background: var(--danger-soft, var(--ui-danger-soft)); }
.impl-help, .impl-note, .impl-error { margin: 0; overflow-wrap: anywhere; }
.impl-note { padding: 8px 12px; border-inline-start: 3px solid var(--amber, var(--ui-warning)); background: var(--impl-subtle); font-size: 13px; }
.impl-error { color: var(--impl-danger); font-size: 13px; }
.impl-count, .impl-total, .impl-expenses { font-variant-numeric: tabular-nums; }
.impl-count.is-met { color: var(--green, var(--ui-success)); }
.impl-total strong { margin-inline: 3px; color: var(--impl-ink); font-size: 15px; font-weight: 600; }
.impl-field > :is(input, textarea), .impl-select :deep(select), .impl-cell > input {
  display: block; box-sizing: border-box; width: 100%; min-width: 0; min-height: var(--impl-control);
  padding: 6px 10px; border: 1px solid var(--impl-control-line); border-radius: var(--impl-radius);
  background: var(--impl-paper); color: var(--impl-ink); font: inherit; line-height: 1.5;
}
.impl-field > textarea { resize: vertical; }
.impl-field > .impl-proposal { min-height: 110px; }
.impl-field :is(input, textarea)::placeholder, .impl-cell input::placeholder { color: var(--impl-muted); opacity: 1; }
.impl-select { position: relative; display: block; min-width: 0; }
.impl-select :deep(select) { appearance: none; padding-inline-end: 34px; text-overflow: ellipsis; cursor: pointer; }
.impl-select :deep(select:disabled) { background: var(--impl-subtle); color: var(--impl-muted); cursor: not-allowed; }
.impl-select > svg { position: absolute; top: 50%; inset-inline-end: 10px; transform: translateY(-50%); pointer-events: none; color: var(--impl-muted); }
.impl-select .impl-project-arrow { display: none; }
.impl-project-select:has(select) .impl-project-arrow { display: block; }
.impl-project-select :deep(.el-select__wrapper) { min-height: var(--impl-control); border-radius: var(--impl-radius); }
.impl-field > output, .impl-cell > output { display: block; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.impl-prose { line-height: 1.7; }
.is-readonly :deep(.form-field-label-heading) { font-size: 13px; font-weight: 400; color: var(--impl-muted); }
.impl-table { width: 100%; min-width: 0; table-layout: fixed; border-spacing: 0; font-size: 13px; text-align: start; }
.impl-table th, .impl-table td { padding: 6px 4px; border: 0; border-bottom: 1px solid var(--impl-line); vertical-align: middle; text-align: start; }
.impl-table th { font-weight: 500; color: var(--impl-muted); }
.impl-table th:first-child, .impl-table td:first-child { padding-inline-start: 0; }
.impl-table th:last-child, .impl-table td:last-child { padding-inline-end: 0; }
.impl-table .impl-action-col { width: 52px; }
.impl-table :is(.impl-action-col, .impl-row-action) { text-align: end; }
.impl-table .impl-cell { position: relative; }
.impl-sr, .impl-cell-name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.impl-expenses :is(td, th):nth-child(2) { width: 33%; }
.impl-expenses td:nth-child(2) :is(input, output), .impl-expenses th:nth-child(2) { text-align: end; }
.impl-add, .impl-remove, .impl-files :deep(.file-preview-button), .implementation-fields :deep(.practice-funds button) {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: fit-content; min-height: var(--impl-control);
  padding: 0 10px; border: 1px solid transparent; border-radius: var(--impl-radius); background: transparent; color: var(--impl-accent); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
}
.impl-add, .implementation-fields :deep(.practice-funds button) { border-color: var(--impl-control-line); background: var(--impl-paper); }
.impl-remove { color: var(--impl-danger); padding: 0 6px; }
.implementation-fields :is(input, select, textarea, button):focus-visible, .impl-upload:focus-within, .impl-project-select :deep(select:focus-visible), .implementation-fields :deep(.practice-funds button:focus-visible) { outline: 2px solid var(--impl-accent); outline-offset: 2px; }
@media (hover: hover) {
  .impl-add:not(.is-disabled):hover, .impl-files :deep(.file-preview-button:hover), .implementation-fields :deep(.practice-funds button:hover) { color: var(--impl-accent); background: var(--impl-subtle); }
  .impl-remove:hover { background: var(--danger-soft, var(--ui-danger-soft)); }
}
.implementation-fields :deep(.practice-funds:not(.funds-preview)) {
  --el-color-primary: var(--impl-accent); --el-text-color-primary: var(--impl-ink); --el-text-color-secondary: var(--impl-muted); --el-color-danger: var(--impl-danger);
  margin: 0; border-radius: 0 var(--impl-radius) var(--impl-radius) 0; background: var(--impl-subtle);
}
.implementation-fields :deep(.practice-funds button) { margin-inline-start: 4px; }
.impl-files { display: grid; margin: 0; padding: 0; list-style: none; }
.impl-files li { display: flex; align-items: center; gap: 4px; min-width: 0; padding-block: 4px; border-bottom: 1px solid var(--impl-line); }
.impl-files li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.impl-files li > button { flex: none; }
.impl-upload { position: relative; }
.impl-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: inherit; }
.impl-upload.is-disabled { color: var(--impl-muted); background: var(--impl-subtle); cursor: not-allowed; }
@container implementation (max-width: 820px) {
  .impl-arrangements { display: block; }
  .impl-arrangements thead { display: none; }
  .impl-arrangements tbody { display: grid; gap: 10px; }
  .impl-arrangements tr { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 10px; border: 1px solid var(--impl-line); border-radius: var(--impl-radius); }
  .impl-arrangements td { display: block; padding: 0; border: 0; }
  .impl-arrangements .impl-row-action { grid-column: 1 / -1; }
  .impl-arrangements .impl-cell-name { position: static; width: auto; height: auto; overflow: visible; clip-path: none; color: var(--impl-muted); }
}
@container implementation (max-width: 560px) {
  .impl-section { --impl-control: 44px; padding: 12px; }
  .impl-grid, .impl-arrangements tr { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .implementation-facts { grid-template-columns: minmax(0, 1fr); gap: 5px; }
  .implementation-facts > div { grid-template-columns: minmax(7em, auto) minmax(0, 1fr); align-items: baseline; gap: 8px; }
  .impl-field > :is(input, textarea), .impl-select :deep(select), .impl-cell > input { font-size: 16px; }
  .impl-expenses, .impl-expenses td { display: block; }
  .impl-expenses thead { display: none; }
  .impl-expenses tbody { display: grid; gap: 10px; }
  .impl-expenses tr { display: grid; gap: 8px; padding: 10px; border: 1px solid var(--impl-line); border-radius: var(--impl-radius); }
  .impl-expenses td, .impl-expenses td:nth-child(2) { width: auto; padding: 0; border: 0; }
  .impl-expenses td:nth-child(2) :is(input, output) { text-align: start; }
  .impl-expenses .impl-cell-name { position: static; width: auto; height: auto; overflow: visible; clip-path: none; color: var(--impl-muted); }
  .is-readonly .impl-cell { grid-template-columns: minmax(5em, auto) minmax(0, 1fr); gap: 8px; }
  .impl-files li { flex-wrap: wrap; }
  .impl-files li > span { flex-basis: 100%; }
  .impl-remove { min-width: 44px; }
}
</style>
