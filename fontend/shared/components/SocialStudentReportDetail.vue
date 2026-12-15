<script setup>
import { computed, ref } from 'vue';
import { courseTitles, reportGroups, reportIdentityFields, reportPracticeMethods } from '../socialPracticeDocuments';
import FilePreviewButton from './FilePreviewButton.vue';

import SocialCourseDocumentForm from './SocialCourseDocumentForm.vue';
import WordText from './word/WordText.vue';
const props = defineProps({ material: { type: Object, required: true }, review:Object, min:Number, max:Number });
const preview=ref(!!props.review && !!props.material.layout && !!props.material.report_form.proof_ids);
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
    <div class="report-header"><h3>{{ courseTitles.report }} · 第 {{ material.version || 1 }} 版</h3>
      <button v-if="material.layout" type="button" @click="preview=true">查看整份 Word 版式</button>
    </div>
    <SocialCourseDocumentForm v-if="preview" :target="{ kind:'report', project_id:material.project_id }" :material="material" @close="preview=false">
      <template v-if="review" #review>
        <section class="wp-review">
          <h3>整份验收 <small>第 {{ material.version || 1 }} 版</small></h3>
          <p>{{ material.submitted_at }} 提交</p>
          <strong>验收结果 · 必填</strong>
          <button :class="{chosen:review.status==='modify'}" @click="review.status='modify'">退回修改</button>
          <button :class="{chosen:review.status==='accept'}" @click="review.status='accept'">通过</button>
          <label v-if="review.status"><strong>审核意见 · {{ min?'必填，至少 '+min+' 字':'选填' }}</strong>
            <textarea v-model="review.opinion" class="ctrl" rows="4" :maxlength="max" :placeholder="'最多 '+max+' 字'"/>
          </label>
          <button class="primary" :disabled="!review.status || review.opinion.trim().length<min" @click="preview=false">下一步，确认审核结果</button>
        </section>
      </template>
    </SocialCourseDocumentForm>
    <div v-if="material.report_form.proof_ids">本次整份验收 · 实践照片 {{ material.report_form.figures.filter(f=>!material.report_form.proof_ids.includes(f.file_id)).length }} 张 · 证明 {{ material.report_form.proof_ids.length }} 份</div>
    <div v-for="file in material.attachments.filter(f=>material.report_form.proof_ids?.includes(Number(f.id)))" :key="file.id">实践证明　{{ file.download_name || file.name }} <FilePreviewButton :file="file" /></div>
    <dl v-if="identity.length" class="report-identity">
      <div v-for="[key, label] in identity" :key="key"><dt>{{ label }}</dt><dd>{{ cover[key] }}</dd></div>
    </dl>
    <section v-for="group in sections" :key="group.title">
      <h4>{{ group.title }}</h4>
      <dl><div v-for="field in group.fields" :key="field.key">
        <dt>{{ field.label }}</dt>
        <dd>
          <WordText v-if="material.report_form.rich?.[field.key]" :value="field.value" :paragraphs="material.report_form.rich[field.key]" />
          <p v-else-if="field.value">{{ field.value }}</p>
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
.wp-review textarea { margin-bottom:10px; resize:vertical; }
.wp-review .primary { margin-top:8px; }
.report-header { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.report-header button { color:#175cc9; border:1px solid #cbd8ee; background:#eff5ff; border-radius:5px; padding:7px 12px; cursor:pointer; }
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
