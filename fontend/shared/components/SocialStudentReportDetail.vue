<script setup>
import { computed } from 'vue';
import { courseTitles, reportGroups, reportIdentityFields, reportPracticeMethods } from '../socialPracticeDocuments';
import FilePreviewButton from './FilePreviewButton.vue';

const props = defineProps({ material: { type: Object, required: true } });
const cover = computed(() => ({ student: props.material.student_name, number: props.material.student_num, ...props.material.cover }));
const identity = computed(() => reportIdentityFields.filter(([key]) => cover.value[key] != null && cover.value[key] !== ''));
const sections = computed(() => {
  const { report_form: form, title, attachments } = props.material;
  const files = new Map(attachments.map(file => [file.id, file]));
  const figures = {};
  for (const figure of form.figures || []) {
    (figures[figure.section] ||= []).push({ caption: figure.caption, file: files.get(figure.file_id) });
  }
  const values = { ...form, title };
  return reportGroups.map(group => ({
    title: group.title,
    fields: group.fields.map(([key, label]) => {
      const value = cover.value[key] || values[key];
      return { key, label, value: key === 'practice_method' ? reportPracticeMethods[value] || value : value, figures: figures[key] || [] };
    }).filter(field => field.value || field.figures.length),
  })).filter(group => group.fields.length);
});
</script>

<template>
  <article class="student-report" :aria-label="courseTitles.report">
    <h3>{{ courseTitles.report }}</h3>
    <dl v-if="identity.length" class="report-identity">
      <div v-for="[key, label] in identity" :key="key"><dt>{{ label }}</dt><dd>{{ cover[key] }}</dd></div>
    </dl>
    <section v-for="group in sections" :key="group.title">
      <h4>{{ group.title }}</h4>
      <dl><div v-for="field in group.fields" :key="field.key">
        <dt>{{ field.label }}</dt>
        <dd>
          <p v-if="field.value">{{ field.value }}</p>
          <figure v-for="(figure, index) in field.figures" :key="index">
            <div v-if="figure.file">{{ figure.file.download_name || figure.file.name }} <FilePreviewButton :file="figure.file" /></div>
            <div v-else class="missing">配图原件不可用</div>
            <figcaption v-if="figure.caption">{{ figure.caption }}</figcaption>
          </figure>
        </dd>
      </div></dl>
    </section>
  </article>
</template>

<style scoped>
.student-report { display: grid; gap: 14px; min-width: 0; color: var(--text, var(--app-text)); line-height: 1.55; overflow-wrap: anywhere; }
.student-report :is(h3, h4, dl, dd, p, figure) { margin: 0; }
.student-report h3 { font-size: 16px; }
.student-report h4 { font-size: 14px; margin-bottom: 6px; }
.student-report section { border-top: 1px solid var(--line, var(--app-line)); padding-top: 10px; }
.student-report dl { display: grid; gap: 8px; }
.student-report .report-identity { display: flex; flex-wrap: wrap; gap: 6px 18px; }
.student-report dt, .student-report figcaption { font-size: 13px; color: var(--muted, var(--app-text-secondary)); }
.student-report p, .student-report figcaption { white-space: pre-wrap; }
.student-report figure { margin-top: 4px; }
.student-report .missing { color: var(--danger, var(--app-danger)); }
</style>
