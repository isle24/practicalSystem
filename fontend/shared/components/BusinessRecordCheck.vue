<template>
  <label
    v-if="list?.enabled.value && (page || recordId || list.table)"
    class="business-record-check"
    :class="{ 'with-caption': caption }"
    :title="name"
    @click.stop
    @keydown.stop
  >
    <input
      type="checkbox"
      :aria-label="name"
      :disabled="page ? !list.available.value.length : !recordId"
      :checked="page ? list.all.value : list.ids.value.includes(recordId)"
      :indeterminate="page && list.partial.value"
      @change="page ? list.selectAll($event.target.checked) : list.toggle(row, $event.target.checked)"
    >
    <span v-if="caption">{{ name }}</span>
  </label>
</template>
<script setup>
import { computed, inject } from 'vue';
import { BUSINESS_CARD_LIST } from '../businessRecords';
const props = defineProps({ row: Object, label: String, page: Boolean, caption: Boolean });
const list = inject(BUSINESS_CARD_LIST, null);
const recordId = computed(() => list?.id(props.row) || 0);
const name = computed(() => {
  if (props.page) return '全选本页';
  if (!recordId.value) return '此条记录不可选';
  const label = props.label || props.row?.title || props.row?.name || props.row?.file_name || props.row?.label;
  return label ? '选择' + label : '选择记录 ' + recordId.value;
});
</script>
<style scoped>
.business-record-check {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  justify-self: start;
  width: var(--app-touch-size, 24px);
  height: var(--app-touch-size, 28px);
  margin: 0;
  padding: 0;
  vertical-align: middle;
  cursor: pointer;
}
.business-record-check.with-caption {
  width: auto;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.4;
  white-space: nowrap;
}
.business-record-check input {
  flex: none;
  width: 16px;
  height: 16px;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
  accent-color: var(--primary);
  cursor: inherit;
}
.business-record-check input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.business-record-check:has(input:disabled) { cursor: default; }
</style>
