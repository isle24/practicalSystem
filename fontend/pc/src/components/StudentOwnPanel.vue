<template>
  <section class="student-own-panel" :class="{ 'student-own-embedded': embedded }">
    <PageHeading :title="embedded ? undefined : title" :description="embedded ? undefined : description" :view-key="embedded ? undefined : title">
      <el-button :icon="RefreshCw" :loading="loading" @click="emit('refresh')">刷新</el-button>
    </PageHeading>
    <header v-if="embedded" class="student-own-head">
      <strong>{{ title }}</strong>
      <small>{{ description }}</small>
    </header>

    <div v-if="rows.length" class="student-own-grid">
      <article v-for="(row, index) in rows" :key="rowKey(row, index)" class="student-own-card">
        <header>
          <strong>{{ cardTitle(row) }}</strong>
          <el-tag v-if="statusValue(row)" :type="statusType(row)">
            {{ statusText(row) }}
          </el-tag>
        </header>
        <dl>
          <template v-for="field in fields" :key="field.key || field.label">
            <dt>{{ field.label }}</dt>
            <dd>{{ fieldText(field, row) }}</dd>
          </template>
        </dl>
        <footer v-if="timelineEntity || $slots.actions">
          <el-button v-if="timelineEntity" size="small" type="primary" plain @click="emit('timeline', row)">
            记录
          </el-button>
          <slot name="actions" :row="row" />
        </footer>
      </article>
    </div>

    <div v-else class="student-own-empty">
      <ClipboardList :size="30" />
      <span>{{ emptyText }}</span>
    </div>

    <footer class="student-own-pagination">
      <span>共 {{ pagination.total }} 条</span>
      <ListPagination
        size="small"
        layout="prev, pager, next"
        :current-page="pagination.page || 1"
        :page-size="pagination.page_size || 20"
        :disabled="loading"
        @update:page-size="size => emit('update:pagination', { ...pagination, page: 1, page_size: size })"
        :total="pagination.total || 0"
        @current-change="page => emit('page-change', page)"
      />
    </footer>
  </section>
</template>

<script setup>
import { ClipboardList, RefreshCw } from '@lucide/vue';

const props = defineProps({
  embedded: Boolean,
  description: {
    type: String,
    default: '',
  },
  emptyText: {
    type: String,
    default: '暂无数据',
  },
  fields: {
    type: Array,
    default: () => [],
  },
  loading: {
    type: Boolean,
    default: false,
  },
  pagination: {
    type: Object,
    default: () => ({ page: 1, page_size: 20, total: 0 }),
  },
  rows: {
    type: Array,
    default: () => [],
  },
  statusFormatter: {
    type: Function,
    default: value => value || '-',
  },
  statusTagType: {
    type: Function,
    default: () => 'primary',
  },
  timelineEntity: {
    type: String,
    default: '',
  },
  title: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['update:pagination', 'page-change', 'refresh', 'timeline']);

function cardTitle(row) {
  return row.title || row.arrangement_title || row.course_name || row.student_name || row.name || (row.id ? `记录 ${row.id}` : '记录');
}

function rowKey(row, index) {
  if (row.id || row.uuid) {
    return row.id || row.uuid;
  }
  if (row.plan_id && row.student_id) {
    return `course-${row.plan_id}-${row.student_id}`;
  }
  return `row-${index}`;
}

function statusValue(row) {
  return row.status || row.teacher_status || row.admin_status || '';
}

function statusText(row) {
  return props.statusFormatter(statusValue(row));
}

function statusType(row) {
  return props.statusTagType(statusValue(row));
}

function fieldText(field, row) {
  if (typeof field.formatter === 'function') {
    return field.formatter(row);
  }
  const value = row[field.key];
  return value === null || value === undefined || value === '' ? '-' : value;
}
</script>

<style scoped>
.student-own-panel { grid-template-rows: minmax(0, 1fr) auto; }
.student-own-embedded { grid-template-rows: auto minmax(0, 1fr) auto; }
.student-own-head { min-height: 0; justify-content: flex-start; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; }
</style>
