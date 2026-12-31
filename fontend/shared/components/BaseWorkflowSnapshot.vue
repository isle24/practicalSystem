<script setup>
import { computed } from 'vue';
import { profileValue, receptionFields } from '../baseProfile';
import { previewFile } from '../filePreview';
import { workflowSnapshot } from '../workflowPresentation';

const props = defineProps({
  entityType: { type: String, required: true },
  instance: { type: Object, required: true },
  previous: Object,
  embedded: Boolean,
});
const application = computed(() => props.entityType === 'base_application');
const data = computed(() => workflowSnapshot(props.instance));
const previous = computed(() => props.instance.previous_snapshot_json
  ? { snapshot_json: props.instance.previous_snapshot_json, round: props.instance.previous_round }
  : props.previous);
const systemFields = ['最后编辑时间', '最后编辑人', '管理员', '数字'];
const keyFields = ['基地负责人', '合作或依托单位', '服务校内专业', '计划实习内容', '年预计接纳学生人次数', '立项经费'];

function fieldsOf(instance) {
  const row = workflowSnapshot(instance);
  if (row.profile_fields) return row.profile_fields;
  return {
    基地名称: instance.snapshot_json?.base?.name || row.base_name,
    计划实习内容: String(row.description || row.content || '').replace(/<[^>]*>/g, ''),
  };
}

const fields = computed(() => fieldsOf(props.instance));
const title = computed(() => data.value.application_title || data.value.title || fields.value['基地名称']);
const applicant = computed(() => {
  const name = data.value.applicant_name || props.instance.applicant_display || data.value.submitter_name;
  const via = data.value.teacher_direct_edit ? '教师直接修改' : data.value.exempt ? '管理员免审' : '';
  return [name && '申请人 ' + name, via].filter(Boolean).join(' · ');
});
function changeRow({ label, before, after }) {
  const original = profileValue(before);
  const proposed = profileValue(after);
  const oldLines = original.split(/\r?\n/);
  const newLines = proposed === '—' ? ['已清空'] : proposed.split(/\r?\n/);
  const existing = oldLines.length === newLines.length ? null : new Set(oldLines);
  return {
    label,
    before: original === '—' ? '未填写' : original,
    after: newLines.map((text, index) => ({
      text,
      changed: existing ? !existing.has(text) : oldLines[index] !== text,
    })),
  };
}
const changes = computed(() => {
  if (props.entityType === 'base_change') return (data.value.changes || []).map(changeRow);
  if (!application.value || !previous.value) return [];
  const before = fieldsOf(previous.value);
  const after = fields.value;
  return Object.keys(after)
    .filter(label => !systemFields.includes(label) && Object.hasOwn(before, label)
      && profileValue(before[label]) !== profileValue(after[label]))
    .map(label => changeRow({ label, before: before[label], after: after[label] }));
});
const highlights = computed(() => application.value && (!props.embedded || props.instance.status === 'wait') && !changes.value.length
  ? keyFields.filter(label => profileValue(fields.value[label]) !== '—') : []);
const details = computed(() => Object.entries(fields.value).filter(([label, value]) =>
  !systemFields.includes(label) && profileValue(value) !== '—'));
const originalContent = computed(() => String(data.value.content || '').replace(/<[^>]*>/g, '').trim());
const reception = computed(() => application.value
  ? receptionFields(props.instance.reception_stats).filter(field => field.value !== '—') : []);
</script>

<template>
  <section class="base-snapshot">
    <template v-if="!embedded">
      <h3>{{ title }}</h3>
      <div class="base-meta">
        <span v-if="data.dep_name || fields['依托学院']">{{ data.dep_name || fields['依托学院'] }}</span>
        <span v-if="applicant">{{ applicant }}</span>
        <time v-if="instance.created_at">{{ instance.created_at.slice(0, 16) }}</time>
      </div>
    </template>
    <table v-if="changes.length" class="base-changes">
      <caption>{{ application ? '与第 ' + previous.round + ' 轮相比' : '本次变更' }}（{{ changes.length }} 项）</caption>
      <thead>
        <tr><th scope="col">变更字段</th><th scope="col">{{ application ? '上轮' : '原值' }}</th><th scope="col">{{ application ? '本轮' : '申请值' }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="change in changes" :key="change.label">
          <th scope="row">{{ change.label }}</th>
          <td><small>{{ application ? '上轮' : '原值' }}</small>{{ change.before }}</td>
          <td>
            <small>{{ application ? '本轮' : '申请值' }}</small>
            <template v-for="(line, index) in change.after" :key="index">
              <br v-if="index">
              <mark v-if="line.changed">{{ line.text }}</mark><template v-else>{{ line.text }}</template>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else-if="application && previous" class="base-meta">与第 {{ previous.round }} 轮相比，可对照的申报字段没有变化。</p>
    <dl v-if="highlights.length || data.reason || data.attachments?.length">
      <template v-for="label in highlights" :key="label">
        <dt>{{ label }}</dt><dd>{{ profileValue(fields[label]) }}</dd>
      </template>
      <template v-if="data.reason"><dt>撤销说明</dt><dd>{{ data.reason }}</dd></template>
      <template v-if="data.attachments?.length">
        <dt>撤销附件</dt>
        <dd><button v-for="file in data.attachments" :key="file.file_id" type="button" @click="previewFile(file)">预览 {{ file.name }}</button></dd>
      </template>
    </dl>
    <details v-if="details.length || originalContent || data.application_attachments?.length || reception.length">
      <summary>{{ application ? '本轮申报资料' : '原申报资料' }}<template v-if="data.application_attachments?.length">（含 {{ data.application_attachments.length }} 个附件）</template></summary>
      <dl>
        <template v-for="[label, value] in details" :key="label">
          <dt>{{ label }}</dt><dd>{{ profileValue(value) }}</dd>
        </template>
        <template v-if="originalContent && originalContent !== fields['计划实习内容']"><dt>原申报内容</dt><dd>{{ originalContent }}</dd></template>
        <template v-if="data.application_attachments?.length">
          <dt>原申报附件</dt>
          <dd><button v-for="file in data.application_attachments" :key="file.file_id" type="button" @click="previewFile(file)">预览 {{ file.name }}</button></dd>
        </template>
      </dl>
      <template v-if="reception.length">
        <strong>基地当前接纳人数</strong>
        <dl><template v-for="field in reception" :key="field.label"><dt>{{ field.label }}</dt><dd>{{ field.value }}</dd></template></dl>
      </template>
    </details>
  </section>
</template>

<style scoped>
.base-snapshot { container: base-snapshot / inline-size; margin-block-start: 12px; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 16px; line-height: 1.5; }
.base-meta { display: flex; flex-wrap: wrap; gap: 2px 16px; margin-block: 4px 12px; color: var(--muted); font-size: 13px; }
.base-changes { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; margin-block-end: 8px; border: 1px solid var(--line); border-radius: var(--control-radius, 6px); overflow: hidden; }
caption { text-align: start; font-weight: 600; padding-block-end: 8px; }
th, td { padding: 9px 12px; vertical-align: top; text-align: start; white-space: pre-wrap; }
thead { background: var(--surface-2); }
thead th { color: var(--muted); font-size: 13px; font-weight: 500; }
thead th:first-child { width: 27%; }
tbody th, td { border-block-start: 1px solid var(--line); }
tbody th { font-weight: 500; }
td { color: var(--muted); }
td:last-child { color: var(--text); }
.base-changes mark { color: var(--ui-danger, #be123c); background: var(--ui-danger-soft, #fff1f2); font-weight: 700; padding-inline: 2px; border-radius: 3px; }
td small { display: none; }
dl { display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr); gap: 8px 16px; margin: 8px 0 12px; }
dt { max-width: 12em; color: var(--muted); }
dd { margin: 0; white-space: pre-wrap; }
dd button { max-width: 100%; cursor: pointer; color: var(--primary-ink, var(--primary)); background: none; border: 0; font: inherit; padding: 0 8px 0 0; min-height: var(--app-touch-size, 24px); text-align: start; overflow-wrap: anywhere; }
dd button:hover { text-decoration: underline; }
summary { cursor: pointer; color: var(--primary-ink, var(--primary)); padding-block: 7px; }
@container base-snapshot (max-width: 500px) {
  .base-changes, caption, tbody, th, td { display: block; }
  .base-changes { border: 0; }
  thead { display: none; }
  tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  th, td { padding: 6px 8px; }
  tbody th { grid-column: 1 / -1; font-weight: 600; }
  td { border: 0; }
  td small { display: inline; margin-inline-end: 8px; font-size: 12px; }
  tr + tr { margin-block-start: 6px; }
  dt { max-width: 6em; }
  dl { column-gap: 10px; }
}
</style>
