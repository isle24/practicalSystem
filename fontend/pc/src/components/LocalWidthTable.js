import { cloneVNode, computed, defineComponent, Fragment, h, inject, isVNode, shallowRef, unref, watch } from 'vue';
import BusinessCardList from '../../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../../shared/components/BusinessRecordCheck.vue';
import { useBusinessRecords } from '../../../shared/businessRecords';
import { ElTable, ElTableColumn } from 'element-plus';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import { columnWidthIdentity, readTableWidths, TABLE_WIDTH_SCOPE, validColumnWidth, writeTableWidths } from '../utils/tableWidths';

export default defineComponent({
  name: 'LocalWidthTable',
  inheritAttrs: false,
  emits: ['records-deleted'],
  props: { data: { type: Array, default: () => [] }, deleteResource: { type: String, default: '' }, widthStorageKey: { type: String, default: '' } },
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

    expose(new Proxy({}, {
      get: (target, key) => Reflect.has(target, key) ? Reflect.get(target, key) : table.value?.[key],
      has: (target, key) => Reflect.has(target, key) || Boolean(table.value && key in table.value),
    }));

    function columns(nodes) {
      return (Array.isArray(nodes) ? nodes : [nodes]).map(node => {
        if (!isVNode(node)) return node;
        if (node.type === Fragment && Array.isArray(node.children)) {
          const result = cloneVNode(node);
          result.children = columns(node.children);
          result.dynamicChildren = null;
          return result;
        }
        if (node.type !== ElTableColumn) return node;
        const key = columnWidthIdentity({ ...node.props, rawColumnKey: node.key });
        const width = widths.value[key];
        const rowActions = node.props?.['row-actions'] !== undefined;
        const sizing = rowActions ? { width: 96, fixed: 'right', align: 'center' } : {};
        if (validColumnWidth(width)) sizing.width = width;
        const result = cloneVNode(node, sizing);
        const children = node.children;
        if (children && typeof children.default === 'function') {
          if (rowActions) {
            delete result.props['row-actions'];
            result.children = { ...children, default: scope => [
              h(RowActionMenu, { key: scope.row.id, row: scope.row }, { default: () => children.default(scope) }),
            ] };
          } else {
            result.children = { ...children, default: (...args) => columns(children.default(...args)) };
          }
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

    const renderTable = () => h(ElTable, {
      border: true,
      data: props.data,
      ...attrs,
      key: storageKey.value || props.widthStorageKey || 'table',
      ref: table,
      class: ['resizable-data-table', !canDelete.value && attrs.class],
      style: canDelete.value ? undefined : attrs.style,
      onHeaderDragend: resized,
    }, { ...slots, default: slots.default ? (...args) => [...(canDelete.value ? [deleteColumn()] : []), ...columns(slots.default(...args))] : undefined });
    return () => canDelete.value
      ? h('div', {
        class: ['business-record-table', attrs.class, { 'is-fill': attrs.height === '100%' }],
        style: attrs.style,
      }, [
        h(BusinessCardList, {
          resource: props.deleteResource, rows: props.data, table: true,
          onDeleted: () => emit('records-deleted'),
        }, { default: renderTable }),
      ])
      : renderTable();
  },
});
