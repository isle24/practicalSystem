<script setup>
import { computed } from 'vue';

const props = defineProps({
  modelValue: { type: Number, required: true },
  disabled: Boolean,
  max: { type: Number, default: 100 },
});
const emit = defineEmits(['update:modelValue']);
const initial = props.modelValue;
const sizes = computed(() => [...new Set([10, 20, 50, 100, initial, props.modelValue])]
  .filter(size => size > 0 && size <= props.max).sort((a, b) => a - b));
</script>

<template>
  <select class="page-size-select" aria-label="每页条数" :value="modelValue" :disabled="disabled"
    @change="emit('update:modelValue', Number($event.target.value))">
    <option v-for="size in sizes" :key="size" :value="size">{{ size }} 条/页</option>
  </select>
</template>

<style scoped>
select.page-size-select {
  box-sizing: border-box; flex: none; width: auto; min-width: 88px; max-width: 116px; min-height: 28px;
  margin: 0; padding: 3px 6px; border: 1px solid var(--line, var(--el-border-color, #ccd5e0));
  border-radius: var(--control-radius, 6px); background-color: var(--surface, var(--el-bg-color, #fff));
  color: var(--text, var(--el-text-color-primary, #26364c)); font: inherit; font-size: 13px;
  font-variant-numeric: tabular-nums; cursor: pointer; appearance: auto;
}
select.page-size-select:focus-visible { outline: 2px solid var(--primary, #2563eb); outline-offset: 1px; }
select.page-size-select:disabled { opacity: .6; cursor: default; }
@media (pointer: coarse) {
  select.page-size-select {
    height: var(--app-touch-size, 36px);
    min-height: var(--app-touch-size, 36px);
    font-size: 16px;
  }
}
</style>
