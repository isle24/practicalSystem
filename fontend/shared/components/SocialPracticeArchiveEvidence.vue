<template>
  <section v-if="snapshot" class="archive-evidence">
    <dl>
      <div><dt>适用范围</dt><dd>{{ snapshot.plan?.scopes?.length ?? '—' }}</dd></div>
      <div><dt>师生关系</dt><dd>{{ snapshot.pairs?.length ?? '—' }}</dd></div>
      <div><dt>安全材料</dt><dd>{{ snapshot.safety?.length ?? '—' }}</dd></div>
      <div><dt>签到与补签</dt><dd>{{ snapshot.attendance?.length ?? '—' }} / {{ snapshot.patch_signs?.length ?? '—' }}</dd></div>
      <div><dt>材料记录</dt><dd>{{ snapshot.materials?.length ?? '—' }}</dd></div>
      <div><dt>审核意见</dt><dd>{{ snapshot.reviews?.length ?? '—' }}</dd></div>
      <div><dt>成绩</dt><dd>{{ score?.historical_grade ?? score?.final_score ?? '—' }}</dd></div>
      <template v-if="score?.historical_grade">
        <div v-if="practiceTerm(score)"><dt>修读学期</dt><dd>{{ practiceTerm(score) }}</dd></div>
        <div><dt>修读结果</dt><dd>{{ historicalCompletion(score) }}</dd></div>
      </template>
    </dl>
    <button type="button" :disabled="busy" @click="emit('export', { kind: 'evidence', archive_id: recordId })">导出第 {{ version }} 版归档依据</button>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { historicalCompletion, practiceTerm } from '../socialPracticeDocuments';

const props = defineProps({
  snapshot: { type: Object, default: null },
  recordId: { type: [Number, String], default: '' },
  version: { type: [Number, String], default: 1 },
  busy: { type: Boolean, default: false },
});
const score = computed(() => props.snapshot?.scores?.at(-1));
const emit = defineEmits(['export']);
</script>

<style scoped>
.archive-evidence,
.archive-evidence dl {
  display: grid;
  gap: 8px;
}
.archive-evidence dl {
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  margin: 0;
}
.archive-evidence dd {
  margin: 4px 0 0;
}
.archive-evidence button {
  justify-self: start;
}
</style>
