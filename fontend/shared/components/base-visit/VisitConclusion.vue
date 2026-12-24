<script setup>
import { computed, inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitRecordBody from '../VisitRecordBody.vue';
import VisitFiles from './VisitFiles.vue';
import SurveyFields from './SurveyFields.vue';

const { form, definition, editable, mobile } = inject(visitContext);
const survey = computed(() => form.value.survey);
const audioHelp = computed(() => {
  const { extensions, max_bytes } = definition.value.recording;
  return (mobile ? '可现场录音或上传文件。' : '') + '支持 ' + extensions.join('、').toUpperCase() + '，每个不超过 ' + max_bytes / 1048576 + ' MB。';
});
</script>

<template>
  <section class="visit-block">
    <h3>走访情况与问题</h3>
    <template v-if="editable">
      <FormFieldLabel :required="false" help="可多选。无问题时留空。选择类别后请填写责任人和完成时限，提交后进入在册基地问题清单。">问题类别</FormFieldLabel>
      <div class="visit-options">
        <label v-for="category in definition.issues" :key="category">
          <input v-model="survey.issue_categories" type="checkbox" :value="category">{{ category }}
        </label>
      </div>
    </template>
    <div v-else class="visit-field"><small>问题类别</small><span>{{ survey.issue_categories.join('、') || '未选择' }}</span></div>
    <VisitRecordBody :record="form" :editable="editable">
      <template #before-content>
        <div v-if="editable || survey.meeting_audio_ids.length" class="meeting">
          <FormFieldLabel :required="editable ? false : undefined" :help="editable ? audioHelp : ''">会议录音</FormFieldLabel>
          <VisitFiles v-model="survey.meeting_audio_ids" kind="audio" label="会议录音" />
        </div>
      </template>
    </VisitRecordBody>
  </section>
  <SurveyFields :index="4" />
  <section class="visit-block">
    <FormFieldLabel :submit-required="editable" :help="editable ? '至少上传 3 张不同的现场照片，最多 20 张。每张不超过 10 MB。' : ''">
      <strong>现场照片（第 34 项）</strong>
    </FormFieldLabel>
    <VisitFiles v-model="survey.photos" kind="site" label="现场照片" />
    <template v-if="!editable && survey.signature_ids.length">
      <h3>原现场签字</h3>
      <VisitFiles :model-value="survey.signature_ids" kind="archive" label="签字材料" />
    </template>
    <template v-if="!editable && form.attachment_ids.length">
      <h3>其他附件</h3>
      <VisitFiles :model-value="form.attachment_ids" kind="archive" label="附件" />
    </template>
  </section>
</template>

<style scoped>
.meeting { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; }
</style>
