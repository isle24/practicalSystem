<template>
  <section class="data-list-panel">
    <div class="data-list-toolbar lf-toolbar">
      <ListFilterBar v-if="!$slots.alternate" ref="filterBar" :key="list" :fields="fields" :extra-search="extraSearch"
        :fixed-count="locked.length + ($slots.filters ? 1 : 0)" :raw="filterValues.list_filters" :values="filterValues"
        :rows="rows" :loading="loading" @apply="applyFilters" @native="setNative" @reset="resetQuery">
        <label v-for="filter in locked" :key="filter.key" class="lf-fixed">
          <el-select-v2 v-if="filter.type === 'select'" :model-value="filterValue(filter.key)"
            :options="filter.options || []" :disabled="filter.key === 'profession_id' && !Number(filterValue('dep_id'))"
            :no-data-text="filter.key === 'profession_id' ? '当前学院暂无可选专业' : '暂无数据'"
            clearable filterable :aria-label="filter.label" :placeholder="filterPlaceholder(filter)"
            @update:model-value="value => updateFilter(filter.key, value)" />
          <el-input v-else :model-value="filterValue(filter.key)" :aria-label="filter.label" :placeholder="filterPlaceholder(filter)"
            @update:model-value="value => updateFilter(filter.key, value)" @keyup.enter="emit('search')" />
        </label>
        <slot name="filters" />
      </ListFilterBar>
      <div v-else class="data-list-filters">
        <label v-for="filter in filters" :key="filter.key" class="data-list-filter-field">
          <el-select-v2 v-if="filter.type === 'select'" :model-value="filterValue(filter.key)" :options="filter.options || []"
            :disabled="filter.key === 'profession_id' && !Number(filterValue('dep_id'))" clearable filterable
            :aria-label="filter.label" :placeholder="filterPlaceholder(filter)" @update:model-value="value => updateFilter(filter.key, value)" />
          <input v-else :value="filterValue(filter.key)" :aria-label="filter.label" :placeholder="filterPlaceholder(filter)"
            @input="event => updateFilter(filter.key, event.target.value)" @keyup.enter="emit('search')">
        </label>
        <slot name="filters" />
        <div class="data-list-query-actions">
          <el-button type="primary" :icon="Search" :loading="loading" @click="emit('search')">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>
      </div>
      <div v-if="!$slots.alternate" class="data-list-actions">
        <BusinessDeleteButton v-if="canDelete" :resource="deleteResource" :rows="selectedPageRecords" @deleted="afterDelete" />
        <PageHeading v-if="pageToolbar && $slots.toolbar"><slot name="toolbar" /></PageHeading>
        <div v-else-if="$slots.toolbar" class="data-list-toolbar-actions">
          <slot name="toolbar" />
        </div>
        <div ref="columnMenuRef" class="data-list-column-selector">
          <el-button :aria-expanded="columnMenuOpen" @click="toggleColumnMenu">
            <Columns3 :size="15" />
            <span>显示字段</span>
          </el-button>
        </div>
        <Teleport to="body">
          <div
            v-if="columnMenuOpen"
            ref="columnMenuPanelRef"
            class="data-list-column-menu"
            :style="columnMenuStyle"
          >
            <header>
              <strong>显示字段</strong>
              <el-button link type="primary" @click="resetVisibleColumns">恢复默认</el-button>
            </header>
            <label
              v-for="column in selectableColumns"
              :key="columnKey(column)"
            >
              <input
                type="checkbox"
                :checked="isColumnVisible(column)"
                :disabled="isRequiredColumn(column)"
                @change="event => setColumnVisible(column, event.target.checked)"
              >
              <span>{{ column.label }}</span>
            </label>
          </div>
        </Teleport>
      </div>
    </div>

    <slot name="alternate" />
    <el-table v-show="!$slots.alternate" ref="recordsTable" :filter-columns="fields" @open-filter="(anchor, key) => filterBar?.open(anchor, key)" :width-storage-key="storageKey" :list-sort="filterValues" @list-sort="sortList" :data="rows" :row-key="rowIdentity" height="100%" size="small" stripe v-loading="loading" :element-loading-text="slowQuery ? '仍在查询，请稍候…' : ''" @selection-change="selectionChanged" @row-click="(row, column, event) => emit('row-click', row, column, event)">
      <el-table-column v-if="selectable || canDelete" :selectable="row => selectable || Boolean(businessRecordId(deleteResource, row))" type="selection" width="44" align="center" fixed="left" :reserve-selection="selectable && reserveSelection" />
      <el-table-column type="index" label="序号" width="66" fixed="left" align="center" :index="index => tableSequence(index, pagination)" />
      <el-table-column
        v-for="column in visibleColumns"
        :key="column.key || column.prop"
        :column-key="column.key || column.prop"
        :prop="column.prop || column.key"
        :label="column.label"
        :width="column.width"
        :min-width="column.minWidth"
        :fixed="column.fixed"
        :show-overflow-tooltip="column.tooltip !== false"
      >
        <template #default="{ row }">
          <slot :name="`cell-${column.key || column.prop}`" :row="row" :column="column">
            <el-tag v-if="column.tag" :type="column.tagType ? column.tagType(row) : 'primary'">
              {{ columnText(column, row) }}
            </el-tag>
            <span v-else>{{ columnText(column, row) }}</span>
          </slot>
        </template>
      </el-table-column>
      <el-table-column v-if="typeof actions === 'function' || actions.length || $slots.actions" label="操作" width="96" fixed="right" align="center">
        <template #default="{ row }">
          <RowActionMenu
            :items="typeof actions === 'function' ? actions(row) : actions"
            :row="row"
            @select="action => handleAction(action, row)"
          >
            <template v-if="$slots.actions" #default><slot name="actions" :row="row" /></template>
          </RowActionMenu>
        </template>
      </el-table-column>
    </el-table>

    <div v-show="!$slots.alternate" class="data-list-pagination">
      <span>共 {{ pagination.total || 0 }} 条</span>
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
    </div>

  </section>
</template>

<script setup>
import BusinessDeleteButton from '../../../shared/components/BusinessDeleteButton.vue';
import { businessRecordId, useBusinessRecords } from '../../../shared/businessRecords';
import { desktopTopInset } from '../composables/viewportArea';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElSelectV2 } from 'element-plus';
import { configuredFields, filterColumns, filterKey, fixed, useTableFilters } from '../utils/tableFilters';
import { Columns3, Search } from '@lucide/vue';
import ListFilterBar from './ListFilterBar.vue';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import { tableSequence } from '../utils/table';

const props = defineProps({
  pageToolbar: Boolean,
  deleteResource: { type: String, default: '' },
  actions: {
    type: [Array, Function],
    default: () => [],
  },
  actionHandler: {
    type: Function,
    default: null,
  },
  columns: {
    type: Array,
    default: () => [],
  },
  filters: {
    type: Array,
    default: () => [],
  },
  filterValues: {
    type: Object,
    default: () => ({}),
  },
  extraFilterKeys: { type: Array, default: () => [] },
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
  selectable: {
    type: Boolean,
    default: false,
  },
  reserveSelection: {
    type: Boolean,
    default: true,
  },
  storageKey: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['update:pagination', 'filter-change', 'page-change', 'reset', 'row-action', 'row-click', 'search', 'selection-change']);
const { enabled: canDelete, session: deleteSession } = useBusinessRecords(computed(() => props.deleteResource));
const recordsTable = ref(null);
const slowQuery = ref(false);
watch(() => props.loading, (loading, previous, onCleanup) => {
  slowQuery.value = false;
  if (!loading) return;
  const timer = window.setTimeout(() => { slowQuery.value = true; }, 3000);
  onCleanup(() => window.clearTimeout(timer));
}, { immediate: true });
const filterBar = ref(null);
const store = useTableFilters();
const list = computed(() => filterKey(props.storageKey));
const locked = computed(() => props.filters.filter(f => fixed.has(f.key)));
const extraSearch = computed(() => props.columns.map(c => c.key || c.prop).filter(key => fixed.has(key) && !key.endsWith('_id'))
  .map(field => ({ field, label: props.columns.find(c => (c.key || c.prop) === field).label, searchable: true })));
const allFields = computed(() => filterColumns(props.columns, props.filters));
const fields = computed(() => configuredFields(allFields.value, list.value, store.settings.value).filter(f => f.placement !== 'off'));
watch([list, allFields, store.admin], ([key, items, admin]) => {
  if (admin) store.register(key, items);
}, { immediate: true });
const selectedRecords = ref([]);
const selectedPageRecords = computed(() => {
  const selectedIds = new Set(selectedRecords.value.map(row => businessRecordId(props.deleteResource, row)));
  return props.rows.filter(row => selectedIds.has(businessRecordId(props.deleteResource, row)));
});
function rowIdentity(row) {
  if (props.deleteResource === 'socialPractice.participant' && row.row_key) return row.row_key;
  if (!canDelete.value) return row.id;
  return businessRecordId(props.deleteResource, row) || row.id || (row.pair_id ? 'pair-' + row.pair_id : [row.plan_id, row.student_id].join('-'));
}
function selectionChanged(rows) {
  selectedRecords.value = rows;
  emit('selection-change', rows);
}
function afterDelete() {
  recordsTable.value?.clearSelection();
  selectionChanged([]);
  emit('search');
}
watch(() => [props.deleteResource, deleteSession?.key.value], () => { recordsTable.value?.clearSelection(); selectedRecords.value = []; });
const localFilterValues = reactive({});
const columnMenuRef = ref(null);
const columnMenuPanelRef = ref(null);
const columnMenuOpen = ref(false);
const columnMenuPosition = reactive({ top: 0, left: 0 });
const visibleColumnKeys = ref([]);
let lastActionAt = 0;
const selectableColumns = computed(() => props.columns.filter(column => column.label));
const visibleColumns = computed(() => props.columns.filter(column => isColumnVisible(column)));
const columnMenuStyle = computed(() => ({
  top: `${columnMenuPosition.top}px`,
  left: `${columnMenuPosition.left}px`,
}));

watch(
  () => props.filterValues,
  (values = {}) => {
    Object.keys(localFilterValues).forEach((key) => {
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        delete localFilterValues[key];
      }
    });
    Object.entries(values).forEach(([key, value]) => {
      localFilterValues[key] = value;
    });
  },
  { immediate: true, deep: true },
);

watch(
  [() => props.columns, () => props.storageKey],
  () => {
    loadVisibleColumns();
  },
  { immediate: true, deep: true },
);

onMounted(() => {
  document.addEventListener('pointerdown', closeColumnMenuOutside);
  document.addEventListener('focusin', closeColumnMenuOutside);
  window.addEventListener('resize', positionColumnMenu);
  window.addEventListener('scroll', positionColumnMenu, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeColumnMenuOutside);
  document.removeEventListener('focusin', closeColumnMenuOutside);
  window.removeEventListener('resize', positionColumnMenu);
  window.removeEventListener('scroll', positionColumnMenu, true);
});

/** 点击列表外部时关闭字段菜单 */
function closeColumnMenuOutside(event) {
  if (!columnMenuOpen.value || (event.type === 'focusin' && !columnMenuRef.value?.closest('.desktop-shell-campus-os'))) return;
  if (!columnMenuRef.value?.contains(event.target) && !columnMenuPanelRef.value?.contains(event.target)) {
    columnMenuOpen.value = false;
  }
}

/** 切换字段菜单并计算视口位置 */
async function toggleColumnMenu() {
  columnMenuOpen.value = !columnMenuOpen.value;
  if (!columnMenuOpen.value) {
    return;
  }
  await nextTick();
  positionColumnMenu();
}

function positionColumnMenu() {
  if (!columnMenuOpen.value) return;
  const rect = columnMenuRef.value?.getBoundingClientRect();
  if (!rect) {
    return;
  }
  const width = 250;
  const panelHeight = columnMenuPanelRef.value?.offsetHeight || 360;
  columnMenuPosition.left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
  columnMenuPosition.top = rect.bottom + 6 + panelHeight > window.innerHeight - 12
    ? Math.max(desktopTopInset() + 12, rect.top - panelHeight - 6)
    : Math.max(desktopTopInset() + 12, rect.bottom + 6);
}

/** 返回稳定的列表字段标识 */
function columnKey(column) {
  return String(column.key || column.prop || column.label || '');
}

/** 判断字段是否不可隐藏 */
function isRequiredColumn(column) {
  return Boolean(column.required) || props.columns.indexOf(column) === 0;
}

/** 判断字段当前是否显示 */
function isColumnVisible(column) {
  return isRequiredColumn(column) || visibleColumnKeys.value.includes(columnKey(column));
}

/** 更新字段显示状态 */
function setColumnVisible(column, visible) {
  const key = columnKey(column);
  const keys = new Set(visibleColumnKeys.value);
  visible ? keys.add(key) : keys.delete(key);
  visibleColumnKeys.value = [...keys];
  persistVisibleColumns();
}

/** 恢复字段默认显示配置 */
function resetVisibleColumns() {
  recordsTable.value?.resetColumnOrder();
  visibleColumnKeys.value = defaultVisibleColumnKeys();
  persistVisibleColumns();
}

/** 读取字段显示配置 */
function loadVisibleColumns() {
  const available = new Set(props.columns.map(columnKey));
  if (props.storageKey) {
    try {
      const stored = JSON.parse(localStorage.getItem(props.storageKey) || '[]');
      if (Array.isArray(stored) && stored.length) {
        visibleColumnKeys.value = stored.filter(key => available.has(String(key))).map(String);
        return;
      }
    } catch {
      localStorage.removeItem(props.storageKey);
    }
  }
  visibleColumnKeys.value = defaultVisibleColumnKeys();
}

/** 保存字段显示配置 */
function persistVisibleColumns() {
  if (props.storageKey) {
    localStorage.setItem(props.storageKey, JSON.stringify(visibleColumnKeys.value));
  }
}

/** 返回默认显示字段 */
function defaultVisibleColumnKeys() {
  return props.columns
    .filter(column => column.defaultVisible !== false || isRequiredColumn(column))
    .map(columnKey);
}

function filterValue(key) {
  return Object.prototype.hasOwnProperty.call(localFilterValues, key)
    ? localFilterValues[key]
    : props.filterValues[key];
}

function setNative(key, value) {
  const options = props.filters.find(f => f.key === key)?.options;
  const item = options?.find(option => String(option.value) === value);
  updateFilter(key, item ? item.value : value);
}

function applyFilters(value) {
  if (props.filterValues.keyword) updateFilter('keyword', '');
  updateFilter('list_filters', value);
  emit('search');
}

function resetQuery() {
  if (props.filterValues.list_filters) updateFilter('list_filters', '');
  emit('reset');
}

function sortList(next) {
  for (const [key, value] of Object.entries(next)) updateFilter(key, value);
  emit('page-change', 1);
}

function updateFilter(key, value) {
  localFilterValues[key] = value ?? '';
  emit('filter-change', { key, value });
}

/** 返回筛选控件占位提示 */
function filterPlaceholder(filter) {
  if (filter.key === 'profession_id' && !Number(filterValue('dep_id'))) return '请选择专业';
  if (filter.type === 'select') {
    return filter.placeholder || `请选择${filter.label}`;
  }
  if (!filter.placeholder) {
    return `请输入${filter.label}`;
  }
  return String(filter.placeholder).startsWith('请输入')
    ? filter.placeholder
    : `请输入${filter.placeholder}`;
}

function columnText(column, row) {
  if (typeof column.formatter === 'function') {
    return column.formatter(row);
  }
  const value = row[column.prop || column.key];
  return value === null || value === undefined || value === '' ? '-' : value;
}

function handleAction(action, row) {
  const now = Date.now();
  if (now - lastActionAt < 80) {
    return;
  }
  lastActionAt = now;
  if (props.actionHandler) {
    props.actionHandler({ action: action.key, row });
    return;
  }
  emit('row-action', { action: action.key, row });
}

</script>

<style scoped>
.data-list-panel .lf-toolbar { grid-template-columns: minmax(0,1fr); align-items: center; gap: 8px; }
.data-list-panel .lf-toolbar > .data-list-actions { grid-column: 1; grid-row: 1; justify-content: flex-end; }
.lf-toolbar .lf-fixed { width: 147px; max-width: 100%; }
.lf-toolbar .lf-fixed :deep(.el-select-v2__wrapper) { min-height: var(--toolbar-control-height, 34px); }
.lf-toolbar :deep(.lf-main > label:not(.lf-fixed)) { max-width: 200px; }
@container (min-width: 850px) {
  .data-list-panel .lf-toolbar:not(:has(.data-list-actions > :not(.data-list-column-selector))) { grid-template-columns: minmax(0,1fr) auto; }
  .data-list-panel .lf-toolbar:not(:has(.data-list-actions > :not(.data-list-column-selector))) > .data-list-actions { grid-column: 2; align-self: start; }
}
</style>
