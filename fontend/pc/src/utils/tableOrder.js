import { reactive } from 'vue';
import { filteredRows } from './tableFilters';

const compareText = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function readColumnOrder(key) {
  if (!key) return [];
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}

export function moveColumn(order, visible, from, to) {
  const next = [...new Set([...order, ...visible])];
  const start = next.indexOf(from);
  const end = next.indexOf(to);
  if (start < 0 || end < 0 || start === end) return order;
  next.splice(start, 1);
  next.splice(end, 0, from);
  return next;
}

export function orderedRows(rows, sort) {
  rows = filteredRows(rows, sort?.list_filters, sort?.getters);
  if (!sort?.sort_by) return rows;
  const factor = sort.sort_dir === 'desc' ? -1 : 1;
  const value = sort.value || (row => row[sort.sort_by]);
  return rows.map((row, index) => ({ row, value: value(row, index) })).sort((a, b) => {
    const emptyA = a.value == null || a.value === '', emptyB = b.value == null || b.value === '';
    if (emptyA || emptyB) return Number(emptyA) - Number(emptyB);
    const difference = Number(a.value) - Number(b.value);
    return factor * (Number.isFinite(difference) ? difference : compareText.compare(String(a.value), String(b.value)));
  }).map(item => item.row);
}

export function useListOrder(reload) {
  const listSort = reactive({});
  return {
    listSort,
    onListSort(next) {
      Object.assign(listSort, next);
      reload(1);
    },
  };
}
