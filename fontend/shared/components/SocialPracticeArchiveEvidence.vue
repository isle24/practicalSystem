<template>
  <section v-if="snapshot" class="archive-evidence">
    <p v-if="snapshot.teacher_confirmation">主指导教师 {{ snapshot.teacher_confirmation.teacher_name }} 已于 {{ snapshot.teacher_confirmation.confirmed_at }} 核对并签认。</p>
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
    <template v-if="!snapshot.teacher_confirmation">
      <p class="archive-error">历史版本仅保存归档依据，未封存附件1教学大纲、附件3学生报告和附件4教师总结原件。</p>
      <button type="button" :disabled="busy" @click="emit('export', { kind: 'evidence', archive_id: recordId })">导出第 {{ version }} 版归档依据</button>
    </template>
    <template v-else-if="archive.status !== 'archived'">
      <strong>归档状态 · {{ { queued: '等待学校队列封存', generating: '正在生成并保存原件', failed: '封存失败' }[archive.status] || archive.status }}</strong>
      <p v-if="archive.vault_error || error" class="archive-error" role="alert">{{ error || archive.vault_error }}</p>
      <div><button type="button" :disabled="retrying" @click="emit('refresh')">刷新状态</button>
        <button v-if="archive.can_retry" type="button" :disabled="retrying" @click="retry">{{ retrying ? '正在提交' : '重新安排封存' }}</button></div>
    </template>
    <template v-else>
      <h4>第 {{ version }} 版封存原件</h4>
      <ul><li v-for="file in archive.vault_files" :key="file.key"><span><small>{{ file.group }}</small>{{ file.name }}</span>
        <div><FilePreviewButton :file="{ archive_id: recordId, archive_entry: file.key, name: file.name, size: file.size }" />
        <button type="button" :disabled="busy" @click="download(file.key)">导出</button></div></li></ul>
      <button type="button" :disabled="busy" @click="download('package')">导出该生整套归档资料</button>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { historicalCompletion, practiceTerm } from '../socialPracticeDocuments';
import FilePreviewButton from './FilePreviewButton.vue';

const props = defineProps({
  snapshot: { type: Object, default: null }, archive: { type: Object, required: true }, request: { type: Function, required: true },
  recordId: { type: [Number, String], default: '' }, version: { type: [Number, String], default: 1 }, busy: Boolean,
});
const score = computed(() => props.snapshot?.scores?.at(-1));
const error = ref(''), retrying = ref(false);
const emit = defineEmits(['export', 'refresh']);
function download(entry) { emit('export', { kind: 'archive_document', archive_id: props.recordId, entry }); }
async function retry() {
  if (retrying.value) return;
  error.value = ''; retrying.value = true;
  try { await props.request('/social-practice/archive-retry', { method: 'POST', body: JSON.stringify({ archive_id: props.recordId }) }); emit('refresh'); }
  catch (e) { error.value = e.message; } finally { retrying.value = false; }
}
</script>

<style scoped>
.archive-evidence, .archive-evidence dl { display: grid; gap: 8px; }
.archive-evidence { font-size: 14px; }
.archive-evidence :is(dl, p, h4, ul) { margin: 0; }
.archive-evidence dl { grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); }
.archive-evidence dd { margin: 4px 0 0; }
.archive-evidence ul { padding: 0; list-style: none; }
.archive-evidence li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; border-bottom: 1px solid var(--line, #d8dde4); padding: 6px 0; overflow-wrap: anywhere; }
.archive-evidence li small { display: block; opacity: .75; }
.archive-evidence button { justify-self: start; border: 1px solid var(--line, #c5ccd4); color: inherit; border-radius: 4px; padding: 4px 8px; cursor: pointer; background: var(--surface, #fff); font: inherit; }
.archive-error { color: var(--danger, #ae3232); }
</style>
