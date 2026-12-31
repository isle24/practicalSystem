import { cloneVNode, computed, defineComponent, Fragment, h, inject, isVNode, shallowRef, unref, watch } from 'vue';
import { Funnel } from '@lucide/vue';
import { configuredFields, filterColumns, filterKey, filterable, fixed, parseFilters, useTableFilters } from '../utils/tableFilters';
import BusinessCardList from '../../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../../shared/components/BusinessRecordCheck.vue';
import { useBusinessRecords } from '../../../shared/businessRecords';
import { ElTable, ElTableColumn } from 'element-plus';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import { moveColumn, orderedRows, readColumnOrder } from '../utils/tableOrder';
import { columnWidthIdentity, readTableWidths, TABLE_WIDTH_SCOPE, validColumnWidth, writeTableWidths } from '../utils/tableWidths';

import ListFilterBar from './ListFilterBar.vue';
import ListPagination from './ListPagination.vue';

export default defineComponent({
  name: 'LocalWidthTable',
  inheritAttrs: false,
  emits: ['records-deleted', 'list-sort', 'open-filter'],
  props: {
    localPagination: Boolean, collapsibleFilters: Boolean, filterColumns: Array, filterDictionaries: Object, listSort: Object,
    data: { type: Array, default: () => [] }, deleteResource: { type: String, default: '' }, widthStorageKey: { type: String, default: '' },
  },
  setup(props, { attrs, slots, expose, emit }) {
    const table = shallowRef(null);
    const { enabled: canDelete } = useBusinessRecords(computed(() => props.deleteResource));
    function deleteColumn() {
      return h(ElTableColumn, {
        key: 'batch-delete', columnKey: 'batch-delete', className: 'business-select-column',
        width: 44, fixed: 'left', align: 'center', resizable: false,
      }, {
        header: () => h(BusinessRecordCheck, { page: true }),
        default: ({ row }) => h(BusinessRecordCheck, { row }),
      });
    }
    const widths = shallowRef({});
    const scope = inject(TABLE_WIDTH_SCOPE, '');
    const storageKey = computed(() => unref(scope) && props.widthStorageKey
      ? `practical:pc:table-widths:v1:${unref(scope)}:${props.widthStorageKey}` : '');
    watch(storageKey, key => { widths.value = readTableWidths(key); }, { immediate: true });

    const orderKey = computed(() => storageKey.value && storageKey.value.replace('table-widths:', 'table-order:'));
    const order = shallowRef([]);
    const localSort = shallowRef(null);
    const sorting = computed(() => localSort.value || props.listSort);
    const store = useTableFilters();
    const list = computed(() => filterKey(props.widthStorageKey));
    const localFilters = shallowRef('');
    const filterBar = shallowRef(null);
    const raw = computed(() => props.listSort?.list_filters || localFilters.value);
    const rules = computed(() => parseFilters(raw.value));
    const active = computed(() => new Set(rules.value.filter(r => r.op !== 'search').map(rule => rule.field)));
    const cells = new Map();
    const getters = new Map();
    const rows = computed(() => orderedRows(props.data, { ...localSort.value, list_filters: localFilters.value, getters }));
    const page = shallowRef(1), pageSize = shallowRef(20);
    const offset = computed(() => (page.value - 1) * pageSize.value);
    const displayed = computed(() => props.localPagination ? rows.value.slice(offset.value, offset.value + pageSize.value) : rows.value);
    if (props.localPagination) {
      watch([localFilters, localSort, () => props.data], () => { page.value = 1; });
      watch(() => rows.value.length, total => { page.value = Math.min(page.value, Math.max(1, Math.ceil(total / pageSize.value))); });
      watch([page, pageSize], () => table.value?.setScrollTop(0), { flush: 'post' });
    }
    const available = shallowRef([]);
    const extraSearch = shallowRef([]);
    const filterFields = computed(() => !props.filterDictionaries ? available.value : available.value.map(column => {
      const options = props.filterDictionaries[column.field];
      return options?.length ? { ...column, type: 'dictionary', options } : column;
    }));
    const fields = computed(() => props.filterColumns || configuredFields(filterFields.value, list.value, store.settings.value)
      .filter(f => f.placement !== 'off'));
    watch([list, filterFields, store.admin], ([key, items, admin]) => {
      if (admin && items.length) store.register(key, items);
    });
    function openFilters(anchor, key) {
      if (props.filterColumns) emit('open-filter', anchor, key);
      else filterBar.value?.open(anchor, key);
    }
    function prepare() {
      if (!props.listSort) {
        for (const [key, { props: col, id }] of cells) {
          const getter = col['sort-value'] || col.sortValue;
          if (typeof getter === 'function') getters.set(key, getter);
          else if (!props.data.some(row => row[key] !== undefined)) {
            const elements = table.value.$el.querySelectorAll('tr.el-table__row > td.' + id);
            const values = new Map(displayed.value.map((row, i) => [row, elements[i]?.innerText.trim() || elements[i]?.querySelector('input,textarea,select')?.value]));
            const previous = getters.get(key);
            if (previous) for (const row of props.data) if (!values.has(row)) values.set(row, previous(row));
            getters.set(key, row => values.get(row));
          }
        }
      }
    }
    function applyFilters(value) {
      if (props.listSort) emit('list-sort', { list_filters: value });
      else localFilters.value = value;
    }
    let dragged = '';
    watch(orderKey, key => {
      order.value = readColumnOrder(key);
      localFilters.value = '';
      available.value = [];
      cells.clear();
      getters.clear();
      localSort.value = null;
    }, { immediate: true });

    function saveOrder(next) {
      order.value = next;
      if (orderKey.value) {
        try { localStorage.setItem(orderKey.value, JSON.stringify(next)); } catch {}
      }
    }

    expose(new Proxy({ openFilters, resetColumnOrder: () => saveOrder([]) }, {
      get: (target, key) => Reflect.has(target, key) ? Reflect.get(target, key) : table.value?.[key],
      has: (target, key) => Reflect.has(target, key) || Boolean(table.value && key in table.value),
    }));

    function fitHeading(column, id) {
      if (column['column-group'] !== undefined || !column.label) return;
      const key = column['column-key'] || column.columnKey || column.prop || id;
      const filter = fields.value.some(item => item.field === key) || (key === id && !props.listSort);
      const text = Array.from(String(column.label)).reduce((n, c) => n + (c.charCodeAt(0) < 128 ? 8 : 14), 0);
      const minimum = 50 + (filter ? 17 : 0) + Math.min(112, text);
      if (column.width) {
        if (Number(column.width) < minimum) column.width = minimum;
      } else {
        const prop = 'min-width' in column ? 'min-width' : 'minWidth';
        if (Number(column[prop] || 0) < minimum) column[prop] = minimum;
      }
    }

    function header(node, id, ids, slot) {
      const column = node.props;
      const field = column['column-key'] || column.columnKey || column.prop || id;
      const group = column['column-group'] !== undefined;
      const key = field === id && !props.listSort ? 'display_' + Array.from(String(column.label), c => c.codePointAt(0).toString(16)).join('') : field;
      const enabled = !group && filterable(key) && fields.value.some(c => c.field === key);
      if (enabled) cells.set(key, { props: { ...column, key }, id: slot.column.id });
      const direction = sorting.value?.sort_by === field ? sorting.value.sort_dir : '';
      function sort(dir) {
        const next = dir && dir !== direction ? { sort_by: field, sort_dir: dir } : { sort_by: '', sort_dir: '' };
        if (props.listSort && field !== id) {
          localSort.value = null;
          emit('list-sort', next);
          return;
        }
        let value = column['sort-value'] || column.sortValue;
        if (!value && !props.data.some(row => row[field] !== undefined)) {
          const cells = table.value.$el.querySelectorAll('tr.el-table__row > td.' + slot.column.id);
          const texts = new Map(displayed.value.map((row, i) => [row, cells[i]?.innerText.trim() || cells[i]?.querySelector('input,textarea,select')?.value]));
          value = row => texts.get(row);
        }
        localSort.value = next.sort_by ? { ...next, value } : null;
      }
      function drop(event) {
        event.preventDefault();
        event.currentTarget.classList.remove('is-target');
        if (dragged && ids.includes(dragged)) saveOrder(moveColumn(order.value, ids, dragged, id));
        dragged = '';
      }
      const label = String(column.label || field);
      return h('span', {
        class: 'table-field-heading',
        onDragover(event) {
          if (!dragged || dragged === id) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          event.currentTarget.classList.add('is-target');
        },
        onDragleave: event => event.currentTarget.classList.remove('is-target'),
        onDrop: drop,
      }, [
        h('span', {
          class: 'table-field-label', draggable: true, title: label + ' · 左右拖动调整列顺序',
          onDragstart(event) {
            dragged = id;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', label);
          },
          onDragend: () => { dragged = ''; },
          onClick: group || node.children?.header ? undefined : () => sort(!direction ? 'asc' : direction === 'asc' ? 'desc' : ''),
        }, node.children?.header ? node.children.header(slot) : label),
        group ? null : h('span', { class: 'table-order-arrows' }, ['asc', 'desc'].map(dir => {
          const title = label + (direction === dir ? '取消排序' : dir === 'asc' ? '升序' : '降序');
          return h('button', {
            type: 'button', class: dir, title, 'aria-label': title, 'aria-pressed': direction === dir,
            onClick(event) { event.stopPropagation(); sort(dir); },
          });
        })),
        enabled ? h('button', {
          type: 'button', title: '筛选' + label, 'aria-label': '筛选' + label, 'aria-pressed': active.value.has(key),
          class: 'table-filter-button',
          onClick(event) { event.stopPropagation(); openFilters(event.currentTarget, key); },
        }, [h(Funnel, { size: 13 })]) : null,
      ]);
    }

    function columns(nodes, nested = false) {
      const flatten = nodes => nodes.flatMap(node => node?.type === Fragment && Array.isArray(node.children) ? flatten(node.children) : [node]);
      const list = flatten(nodes);
      const movable = node => isVNode(node) && node.type === ElTableColumn && node.props
        && !['selection', 'index', 'expand'].includes(node.props.type) && node.props['row-actions'] === undefined
        && !['序号', '选择'].includes(node.props.label) && (node.props.label !== '操作' || node.props['column-key'] === 'action')
        && (node.props.label || node.props.prop);
      const identity = node => columnWidthIdentity({ ...node.props, rawColumnKey: node.key });
      const fields = list.filter(movable);
      if (!nested && !props.filterColumns) {
        const columns = fields.filter(n => n.props['column-group'] === undefined).map(n => {
          const c = n.props;
          const key = c['column-key'] || c.columnKey || c.prop || (!props.listSort
            ? 'display_' + Array.from(String(c.label), char => char.codePointAt(0).toString(16)).join('') : '');
          return { ...c, key };
        });
        const locked = columns.filter(c => fixed.has(c.key) && !c.key.endsWith('_id'))
          .map(c => ({ field: c.key, label: c.label, searchable: true }));
        if (locked.length !== extraSearch.value.length || locked.some((f, i) => f.field !== extraSearch.value[i].field)) extraSearch.value = locked;
        const items = filterColumns(columns);
        if (items.length !== available.value.length || items.some((c, i) => c.field !== available.value[i].field || c.label !== available.value[i].label)) {
          available.value = items;
        }
      }
      const ids = fields.map(identity);
      const ranks = new Map([...new Set([...order.value, ...ids])].map((key, i) => [key, i]));
      fields.sort((a, b) => ranks.get(identity(a)) - ranks.get(identity(b)));
      let index = 0;
      return list.map(original => {
        if (!isVNode(original) || original.type !== ElTableColumn) return original;
        const dataColumn = movable(original);
        const node = dataColumn ? fields[index++] : original;
        const key = identity(node);
        const width = widths.value[key];
        const rowActions = node.props?.['row-actions'] !== undefined;
        const sizing = rowActions ? { width: 96, fixed: 'right', align: 'center' } : {};
        if (dataColumn) {
          sizing.key = key;
          sizing.fixed = original.props.fixed ?? false;
        }
        if (validColumnWidth(width)) sizing.width = width;
        const children = node.children;
        if (dataColumn) {
          const column = { ...node.props, ...sizing };
          if (!validColumnWidth(width)) fitHeading(column, key);
          const content = { ...children, header: slot => [header(node, key, ids, slot)] };
          if (column['column-group'] !== undefined) content.default = (...args) => columns(children.default(...args), true);
          delete column['column-group'];
          delete column['sort-value'];
          return h(ElTableColumn, column, content);
        }
        if (props.localPagination && node.props?.type === 'index' && !node.props.index) sizing.index = index => offset.value + index + 1;
        const result = cloneVNode(node, sizing);
        if (rowActions) {
          delete result.props['row-actions'];
          result.children = { ...children, default: scope => [
            h(RowActionMenu, { key: scope.row.id, row: scope.row }, { default: () => children.default(scope) }),
          ] };
        }
        return result;
      });
    }

    function resized(width, previous, column, event) {
      if (validColumnWidth(width)) {
        widths.value = { ...widths.value, [columnWidthIdentity(column)]: Math.round(width) };
        writeTableWidths(storageKey.value, widths.value);
      }
      const callbacks = Array.isArray(attrs.onHeaderDragend) ? attrs.onHeaderDragend : [attrs.onHeaderDragend];
      for (const callback of callbacks) if (typeof callback === 'function') callback(width, previous, column, event);
    }

    const renderTable = (nodes) => h(ElTable, {
      border: true,
      data: displayed.value,
      ...attrs,
      key: storageKey.value || props.widthStorageKey || 'table',
      ref: table,
      class: ['resizable-data-table', !canDelete.value && attrs.class],
      style: canDelete.value ? undefined : attrs.style,
      onHeaderDragend: resized,
    }, { ...slots, default: () => [...(canDelete.value ? [deleteColumn()] : []), ...nodes] });
    return () => {
      const nodes = columns(slots.default?.() || []);
      const tableNode = canDelete.value
        ? h('div', {
          class: ['business-record-table', attrs.class, { 'is-fill': attrs.height === '100%' }], style: attrs.style,
        }, [h(BusinessCardList, {
          resource: props.deleteResource, rows: props.localPagination ? displayed.value : props.data, table: true, onDeleted: () => emit('records-deleted'),
        }, { default: () => renderTable(nodes) })])
        : renderTable(nodes);
      const filter = !props.filterColumns && (fields.value.length || extraSearch.value.length || raw.value);
      if (!filter && !props.localPagination) return tableNode;
      const embedded = !props.listSort && attrs.height !== '100%';
      const controls = filter ? h(ListFilterBar, {
        ref: filterBar, key: list.value, compact: true, fields: fields.value, extraSearch: extraSearch.value, raw: raw.value, rows: props.data, getters,
        onApply: applyFilters, onReset: () => applyFilters(''), onPrepare: prepare,
      }) : h('span');
      return h('div', { class: ['list-filter-table', { 'is-fill': attrs.height === '100%', 'is-embedded': embedded, 'has-local-pages': props.localPagination }] }, [
        filter && props.collapsibleFilters ? h('details', { class: 'table-column-filters', key: list.value }, [
          h('summary', rules.value.length ? `按列筛选（已应用 ${rules.value.length} 项）` : '按列筛选'),
          controls,
        ]) : controls,
        tableNode,
        props.localPagination ? h(ListPagination, {
          size: 'small', layout: 'total, prev, pager, next', total: rows.value.length,
          currentPage: page.value, pageSize: pageSize.value,
          'onUpdate:currentPage': value => { page.value = value; },
          'onUpdate:pageSize': value => { pageSize.value = value; },
        }) : null,
      ]);
    };
  },
});
