<script setup>
import { getCurrentInstance } from 'vue';

defineProps({
  columns: { type: Array, required: true }, rows: { type: Array, required: true },
  storageKey: { type: String, required: true }, rowKey: { type: String, default: 'id' },
  emptyText: { type: String, default: '暂无记录' }, maxHeight: [Number, String], showIndex: Boolean,
});
const { ElTable: desktopTable, ElTableColumn: desktopColumn } = getCurrentInstance().appContext.components;
const valueOf = (row, column) => (column.value ? column.value(row) : row[column.key]) ?? '—';
</script>

<template>
  <component :is="desktopTable" v-if="desktopTable" class="expense-ledger-data" :data="rows" :row-key="rowKey"
    :width-storage-key="storageKey" :empty-text="emptyText" :max-height="maxHeight" size="small">
    <component :is="desktopColumn" v-if="showIndex" type="index" column-key="sequence" label="序号" fixed="left" width="64" align="center" :resizable="false" />
    <component :is="desktopColumn" v-for="c in columns" :key="c.key" :column-key="c.key" :sort-value="c.value" :label="c.label"
      :min-width="c.width || 120" :align="c.align" :fixed="c.fixed">
      <template #default="{ row, $index }"><slot :name="c.key" :row="row" :index="$index">{{ valueOf(row,c) }}</slot></template>
    </component>
  </component>
  <div v-else class="expense-ledger-cards">
    <p v-if="!rows.length" class="expense-ledger-empty">{{ emptyText }}</p>
    <dl v-for="(row,index) in rows" :key="row[rowKey] ?? index" class="expense-ledger-card">
      <div v-if="showIndex" class="expense-card-index"><dt>序号</dt><dd>{{ index + 1 }}</dd></div>
      <template v-for="column in columns" :key="column.key">
        <div v-if="!column.mobileVisible || column.mobileVisible(row)" :class="{wide:column.wide || column.key==='actions'}">
          <dt>{{ column.label }}</dt><dd><slot :name="column.key" :row="row" :index="index">{{ valueOf(row,column) }}</slot></dd>
        </div>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.expense-ledger-data,.expense-ledger-cards { width: 100%; min-width: 0; }
.expense-ledger-data :deep(.cell) { font-variant-numeric: tabular-nums; }
.expense-card-index { display: flex; align-items: baseline; gap: 6px; }
.expense-ledger-cards { display: grid; }
.expense-ledger-card { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px 12px; margin: 0; padding: 12px; }
.expense-ledger-card + .expense-ledger-card { border-top: 1px solid var(--expense-line,var(--app-line)); }
.expense-ledger-card .wide,.expense-ledger-card > div:first-child { grid-column: 1 / -1; }
.expense-ledger-card dt { color: var(--expense-muted,var(--app-text-secondary)); font-size: 12px; }
.expense-ledger-card dd { margin: 2px 0 0; color: inherit; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.expense-ledger-empty { padding: 12px; margin: 0; color: var(--expense-muted,var(--app-text-secondary)); }
</style>
