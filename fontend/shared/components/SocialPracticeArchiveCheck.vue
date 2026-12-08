<script setup>
import { onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({ row: { type: Object, required: true }, request: { type: Function, required: true } });
const emit = defineEmits(['version','open','export']);
const result = ref(null), checked = ref(false), busy = ref(false), error = ref('');
let generation = 0;
onBeforeUnmount(() => { generation++; });
const statusText = value => ({ queued: '等待封存', generating: '正在封存', failed: '封存失败', archived: '已归档' }[value] || value);

async function read() {
  const current = ++generation;
  checked.value = false;
  result.value = null;
  busy.value = true;
  error.value = '';
  try {
    const { plan_id, project_id, student_id } = props.row;
    const data = await props.request('/social-practice/archive-readiness?' + new URLSearchParams({ plan_id, project_id, student_id }));
    if (current === generation) result.value = data;
  } catch (e) { if (current === generation) error.value = e.message; }
  finally { if (current === generation) busy.value = false; }
}
watch(() => [props.row.plan_id, props.row.project_id, props.row.student_id], read, { immediate: true });

async function confirm() {
  if (!checked.value || !result.value?.can_confirm || !result.value.ready || busy.value) return;
  const current = generation;
  busy.value = true;
  error.value = '';
  try {
    const { plan_id, project_id, student_id } = props.row;
    const data = await props.request('/social-practice/archive', { method: 'POST', body: JSON.stringify({ plan_id, project_id, student_id, confirmed: true }) });
    if (current === generation) emit('version', data.id);
  } catch (e) { if (current === generation) { const reason = e.message; await read(); if (generation === current + 1) error.value = reason; } }
  finally { if (current === generation) busy.value = false; }
}
</script>

<template>
  <section class="archive-check" aria-label="归档材料核对">
    <p v-if="error" class="missing" role="alert">{{ error }} <button type="button" :disabled="busy" @click="read">重新核对</button></p>
    <p v-if="busy && !result">正在读取归档条件…</p>
    <template v-if="result">
      <header><strong>{{ result.student_name }} · {{ result.project_title }}</strong><p>主指导教师 {{ result.teacher_name || '尚未分配' }}</p></header>
      <ul>
        <li v-for="item in result.checks" :key="item.key" :class="{ missing: !item.ok }">
          <strong>{{ item.label }}</strong><span>{{ item.reason }}</span>
          <small v-if="!item.ok">{{ item.owner }}办理 · {{ item.location }}</small>
          <div v-if="item.entry || item.export" class="check-links"><button v-if="item.entry" type="button" @click="emit('open', item.entry)">{{ item.entry.form ? '打开课程表单' : (item.entry.panel ? '前往办理' : '查看原记录') }}</button>
            <button v-if="item.export" type="button" @click="emit('export', item.export)">导出已审核报告</button></div>
        </li>
      </ul>
      <p v-if="!result.ready" class="missing" role="status">以上缺项处理完毕后，主指导教师可重新核对并归档。</p>
      <template v-if="result.can_confirm && result.ready">
        <label><input v-model="checked" type="checkbox" :disabled="busy"> 我已逐项核对该生全部材料、成绩和三份课程原稿，确认齐全。</label>
        <button class="primary" type="button" :disabled="busy || !checked" @click="confirm">确认并封存该生资料</button>
      </template>
      <p v-else-if="result.ready">资料已齐全，须由主指导教师本人确认归档。</p>
      <div v-if="result.versions.length"><strong>归档版本</strong><div class="versions"><button v-for="v in result.versions" :key="v.id" type="button" @click="emit('version', v.id)">第 {{ v.version }} 版 · {{ statusText(v.status) }}</button></div></div>
      <button class="refresh" type="button" :disabled="busy" @click="read">刷新归档条件</button>
    </template>
  </section>
</template>

<style scoped>
.archive-check { display: grid; gap: 12px; color: inherit; font-size: 14px; line-height: 1.55; }
.archive-check p { margin: 0; }
.archive-check ul { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--line, #d9dde2); }
.archive-check li { display: grid; grid-template-columns: minmax(9em, 1fr) 1fr; gap: 3px 10px; padding: 8px 0; border-bottom: 1px solid var(--line, #d9dde2); }
.archive-check small, .check-links { grid-column: 1 / -1; }
.check-links { display: flex; gap: 8px; }
.archive-check .check-links button { color: var(--primary-ink, #24588b); border: 0; background: transparent; padding: 3px 0; font-size: 13px; text-decoration: underline; }
.missing { color: var(--danger, #ae3232); }
.versions { display: flex; flex-wrap: wrap; gap: 8px; }
.archive-check button { justify-self: start; border: 1px solid var(--line, #c5ccd4); background: var(--surface, #fff); color: inherit; padding: 5px 10px; border-radius: 4px; font: inherit; cursor: pointer; }
.archive-check .primary { color: #fff; background: var(--primary, #2363a2); border-color: transparent; }
.archive-check button:disabled { opacity: .5; cursor: default; }
</style>
