<script setup>
import { computed, provide } from 'vue';
import { X } from '@lucide/vue';
import { visitApi, visitContext } from '../../baseVisitRecords';
import VisitChoice from './VisitChoice.vue';

const props = defineProps({ request: { type: Function, required: true }, disabled: Boolean, required: Boolean });
const model = defineModel({ type: Object });
const people = computed(() => Object.entries(model.value || {}).map(([id, name]) => ({ account_id: Number(id), name })));
provide(visitContext, { api: visitApi(props.request) });

function add(person) {
  if (person) model.value = { ...model.value, [person.account_id]: person.name };
}
function remove(id) {
  const next = { ...model.value };
  delete next[id];
  model.value = Object.keys(next).length ? next : null;
}
</script>

<template>
  <div class="base-visit-people">
    <VisitChoice kind="participant" label="走访参加人员" :people="people" :required="required && !people.length"
      :disabled="disabled || people.length >= 200" @select="add" />
    <div v-if="people.length" class="names">
      <button v-for="person in people" :key="person.account_id" type="button" :disabled="disabled"
        :aria-label="'移除' + person.name" @click.prevent="remove(person.account_id)">{{ person.name }}<X :size="14" /></button>
    </div>
  </div>
</template>

<style scoped>
.base-visit-people { display:grid; gap:7px; grid-template-columns:minmax(0,1fr); }
.names { display:flex; flex-wrap:wrap; gap:6px; }
.names button { display:inline-flex; align-items:center; padding:5px 8px; gap:6px; background:var(--primary-soft,#edf4ff); color:var(--primary,var(--app-primary,#1762ce)); border:0; border-radius:var(--control-radius,6px); font:inherit; cursor:pointer; }
</style>
