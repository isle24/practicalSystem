<template>
  <div v-if="enabled && available.length" class="business-card-actions" role="group" aria-label="批量操作">
    <BusinessRecordCheck v-if="!table" page caption />
    <BusinessDeleteButton :resource="resource" :rows="selected" @deleted="finish" />
  </div>
  <slot />
</template>
<script setup>
import { computed, provide, ref, toRef, unref, watch } from 'vue';
import BusinessDeleteButton from './BusinessDeleteButton.vue';
import BusinessRecordCheck from './BusinessRecordCheck.vue';
import { BUSINESS_CARD_LIST, businessRecordId, useBusinessRecords } from '../businessRecords';
const props = defineProps({ resource: { type: String, default: '' }, rows: { type: Array, default: () => [] }, table: Boolean });
const emit = defineEmits(['deleted']);
const { enabled, session } = useBusinessRecords(toRef(props, 'resource'));
const ids = ref([]);
const id = row => businessRecordId(props.resource, row);
const available = computed(() => props.rows.filter(row => id(row) > 0));
const selected = computed(() => available.value.filter(row => ids.value.includes(id(row))));
const all = computed(() => available.value.length > 0 && selected.value.length === available.value.length);
const partial = computed(() => selected.value.length > 0 && !all.value);
function selectAll(on) { ids.value = on ? available.value.map(id) : []; }
function toggle(row, on) { ids.value = on ? [...ids.value, id(row)] : ids.value.filter(key => key !== id(row)); }
function finish(result) { ids.value = []; emit('deleted', result); }
watch([() => props.resource, () => props.rows, () => unref(session?.key)], () => { ids.value = []; });
provide(BUSINESS_CARD_LIST, { enabled, id, ids, all, partial, available, selectAll, toggle, table: props.table });
</script>
<style scoped>
.business-card-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-width: 0;
}
</style>
