<template>
  <div v-if="enabled" class="business-delete" @click.stop>
    <template v-if="confirming">
      <span role="status">确认删除选中的 {{ records.length }} 条记录？{{ resource === 'socialPractice.participant' ? '同一参与记录对应的教师行将一起移除。' : '' }}</span>
      <button type="button" class="danger" :disabled="busy" @click="remove">{{ busy ? '删除中…' : '确认删除' }}</button>
      <button type="button" :disabled="busy" @click="confirming = false">取消</button>
    </template>
    <button v-else type="button" :disabled="!records.length || records.length > 100 || busy" @click="confirming = true">删除选中{{ records.length ? '（' + records.length + '）' : '' }}</button>
    <span v-if="records.length > 100" role="status">每次最多可删除 100 条，请减少选择。</span>
    <span v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</span>
  </div>
</template>
<script setup>
import { computed, ref, toRef, unref, watch } from 'vue';
import { businessRecordId, useBusinessRecords } from '../businessRecords';
const props = defineProps({ resource: String, rows: { type: Array, default: () => [] } });
const emit = defineEmits(['deleted']);
const { session, enabled } = useBusinessRecords(toRef(props, 'resource'));
const confirming = ref(false), busy = ref(false), message = ref(''), failed = ref(false);
const records = computed(() => {
  const rows = props.rows.filter(row => businessRecordId(props.resource, row) > 0);
  return props.resource === 'socialPractice.participant' ? [...new Map(rows.map(row => [row.id, row])).values()] : rows;
});
const ids = computed(() => records.value.map(row => businessRecordId(props.resource, row)));
watch([() => props.resource, () => unref(session?.key), () => ids.value.join(',')], () => { confirming.value = false; message.value = ''; });
async function remove() {
  if (!enabled.value || !confirming.value || busy.value || !ids.value.length || ids.value.length > 100) return;
  const key = unref(session.key), resource = props.resource;
  const selectedIds = [...ids.value];
  const planId = resource === 'internship.archiveMaterial' ? records.value[0].material.plan_id : undefined;
  const revisions = Object.fromEntries(records.value.filter(row => row.revision != null).map(row => [businessRecordId(resource,row), { revision: row.revision, visit_revision: row.visit_revision }]));
  busy.value = true; failed.value = false; message.value = '';
  try {
    const result = await session.request('/business-record/delete-selected', { method: 'POST', body: JSON.stringify({ resource, ids: selectedIds, revisions, plan_id: planId }) });
    if (unref(session.key) !== key || resource !== props.resource) return;
    confirming.value = false;
    emit('deleted', { ...result, ids: selectedIds });
  } catch (e) { if (unref(session.key) === key && resource === props.resource) { failed.value = true; message.value = e.message; } }
  finally { busy.value = false; }
}
</script>
<style scoped>
.business-delete {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
  max-width: 100%;
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
}
.business-delete button {
  flex: none;
  min-height: var(--app-touch-size, 28px);
  margin: 0;
  padding: 3px 10px;
  border: 1px solid var(--line);
  border-radius: var(--control-radius, 6px);
  background: var(--surface);
  color: inherit;
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.business-delete button:hover:not(:disabled) { border-color: var(--line-strong, var(--app-line-strong)); background: var(--surface-2); }
.business-delete button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.business-delete button.danger, .business-delete [role=alert] { color: var(--danger); }
.business-delete button:disabled { color: var(--muted); opacity: .65; cursor: default; }
.business-delete span { overflow-wrap: anywhere; white-space: normal; }
</style>
