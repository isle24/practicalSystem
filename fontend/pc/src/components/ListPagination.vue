<template>
  <div class="list-pagination" :class="attrs.class" :style="attrs.style">
    <PageSizeSelect :model-value="pageSize" :disabled="disabled" :max="maxPageSize" @update:model-value="resize" />
    <ElPagination v-bind="paginationAttrs()" :page-size="pageSize" :disabled="disabled"
      @update:current-page="emit('update:currentPage', $event)" @current-change="emit('current-change', $event)">
      <template v-for="(_, name) in $slots" #[name]="slotProps">
        <slot :name="name" v-bind="slotProps || {}" />
      </template>
    </ElPagination>
  </div>
</template>

<script setup>
import { useAttrs } from 'vue';
import { ElPagination } from 'element-plus';
import PageSizeSelect from '../../../shared/components/PageSizeSelect.vue';

defineOptions({ inheritAttrs: false });
defineProps({
  pageSize: { type: Number, default: 10 },
  maxPageSize: { type: Number, default: 100 },
  disabled: Boolean,
});
const emit = defineEmits(['update:pageSize', 'update:currentPage', 'current-change']);

function resize(size) {
  emit('update:pageSize', size);
  emit('update:currentPage', 1);
  emit('current-change', 1);
}

const attrs = useAttrs();

function paginationAttrs() {
  return Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class' && key !== 'style'));
}
</script>

<style scoped>
.list-pagination {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px 14px;
  max-width: 100%;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.list-pagination :deep(.el-pagination) {
  min-width: 0;
  flex-wrap: wrap;
  row-gap: 8px;
}
</style>
