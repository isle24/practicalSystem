<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import SearchableChoice from './SearchableChoice.vue';

const props = defineProps({
  loadPage: { type: Function, required: true },
  toOption: { type: Function, required: true },
});
const emit = defineEmits(['select']);
const rows = ref([]), loading = ref(false), error = ref(''), more = ref(false);
const options = computed(() => rows.value.map(props.toOption));
let request, timer, keyword = '', page = 1;

function cancel() {
  clearTimeout(timer);
  request?.abort();
  loading.value = false;
}

function search(value) {
  cancel();
  keyword = value.trim();
  page = 1;
  rows.value = [];
  more.value = false;
  error.value = '';
  loading.value = true;
  timer = setTimeout(load, keyword ? 220 : 0);
}

async function load() {
  const { signal } = request = new AbortController();
  loading.value = true;
  error.value = '';
  try {
    const { items, pagination } = await props.loadPage({ keyword, page, page_size: 10 }, signal);
    if (signal.aborted) return;
    rows.value.push(...items);
    more.value = pagination?.has_more ?? (page * pagination?.page_size < pagination?.total);
    page++;
  } catch (e) {
    if (!signal.aborted) error.value = e.message || '查询失败，请重试';
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

function select(value) {
  const index = options.value.findIndex(option => option.value === value);
  emit('select', rows.value[index] || null);
}

onBeforeUnmount(cancel);
</script>

<template>
  <SearchableChoice :options="options" :loading="loading" :has-more="more" :error="error"
    @search="search" @more="load" @retry="load" @close="cancel" @update:model-value="select" />
</template>
