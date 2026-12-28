<script setup>
import { computed, inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitRecordBody from '../VisitRecordBody.vue';
import VisitFiles from './VisitFiles.vue';

const { form, definition, editable, mobile } = inject(visitContext);
const audioHelp = computed(() => {
  const { extensions, max_bytes } = definition.value.recording;
  return (mobile ? '可现场录音或上传文件。' : '') + '最多 20 段，支持 ' + extensions.join('、').toUpperCase() + '，每个不超过 ' + max_bytes / 1048576 + ' MB。';
});
</script>

<template>
  <VisitRecordBody :record="form" :editable="editable">
    <template #after-content>
      <div v-if="editable || form.survey.meeting_audio_ids.length" class="meeting">
        <FormFieldLabel :required="editable ? false : undefined" :help="editable ? audioHelp : ''">走访会议录音</FormFieldLabel>
        <VisitFiles v-model="form.survey.meeting_audio_ids" kind="audio" label="走访会议录音" />
      </div>
    </template>
  </VisitRecordBody>
</template>

<style scoped>
.meeting { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; }
</style>
