import { onBeforeUnmount, reactive, ref, watch } from 'vue';
import { visitRecordVersion } from './baseVisitRecords';

const filters = () => ({ keyword: '', record_status: '', actual_date: '' });
const initial = () => ({
  rows: [], filters: filters(), pagination: { page: 1, page_size: 20, total: 0 },
  canWrite: false, canManageChecks: false, loading: false, deleting: false, message: '',
});

export function useVisitRecords(api, props, mobile = false) {
  const state = reactive(initial());
  const recordWindow = ref(null);
  let request, generation = 0;
  async function loadList(page = 1, append = false) {
    request?.abort();
    const { signal } = request = new AbortController();
    state.loading = true;
    state.message = '';
    try {
      const data = await api.get('records', {
        ...state.filters, page, page_size: state.pagination.page_size, managed_only: props.managedOnly ? 1 : undefined,
      }, signal);
      if (signal.aborted) return;
      state.pagination = data.pagination;
      state.canWrite = data.can_write_record;
      state.canManageChecks = data.can_manage_checks;
      const last = Math.max(1, Math.ceil(state.pagination.total / state.pagination.page_size));
      if (page > last) return loadList(append ? 1 : last);
      state.rows = append ? [...state.rows, ...data.items] : data.items;
    } catch (e) { if (!signal.aborted) state.message = e.message; }
    finally { if (!signal.aborted) state.loading = false; }
  }
  function setFilter({ key, value }) { state.filters[key] = value ?? ''; }
  function resetFilters() { state.filters = filters(); loadList(); }
  async function deleteRecord(row) {
    if (!row.can_delete || state.deleting || !window.confirm('确定删除“' + row.base_name + '”的本次走访记录？')) return;
    const current = generation;
    state.deleting = true;
    try {
      await api.post('record-delete', { id: row.id, revision: row.revision, visit_revision: row.visit_revision });
      if (current === generation) visitRecordVersion.value++;
    } catch (e) { if (current === generation) state.message = e.message; }
    finally { if (current === generation) state.deleting = false; }
  }
  watch(visitRecordVersion, () => loadList(mobile ? 1 : state.pagination.page));
  watch([() => props.sessionKey, () => props.managedOnly], () => { generation++; Object.assign(state, initial()); loadList(); }, { immediate: true, flush: 'sync' });
  onBeforeUnmount(() => { generation++; request?.abort(); });
  return { state, recordWindow, loadList, setFilter, resetFilters, deleteRecord };
}
