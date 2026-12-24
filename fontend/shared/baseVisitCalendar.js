import { reactive, watch } from 'vue';
import { CalendarDays, List } from '@lucide/vue';

export const visitModes = [
  { value: 'list', label: '列表', icon: List },
  { value: 'calendar', label: '日历', icon: CalendarDays },
];
export const visitStatuses = [
  { value: 'pending_time', label: '待填时间' },
  { value: 'scheduled', label: '已安排' },
  { value: 'completed', label: '已完成' },
  { value: 'cancelled', label: '已取消' },
];

export function localDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function useBaseVisitCalendar(fetchVisits, reloadList, sessionKey) {
  const modeKey = () => `practical:base-visit:mode:${sessionKey()}`;
  const initial = () => {
    let mode = 'calendar';
    try { if (reloadList && localStorage.getItem(modeKey()) === 'list') mode = 'list'; } catch {}
    return {
      mode, date: localDate(), id: null, pending: false, filters: {},
      loading: false, error: '', items: [],
    };
  };
  const calendar = reactive(initial());
  let pageToReload = 0;

  if (reloadList) watch(() => calendar.mode, mode => {
    try { localStorage.setItem(modeKey(), mode); } catch {}
  });

  function locate(row) {
    calendar.mode = 'calendar';
    calendar.pending = row.status === 'pending_time';
    if (row.visit_date) calendar.date = row.visit_date;
    calendar.id = row.id ?? null;
  }

  function switchMode(mode) {
    if (mode === 'list') {
      calendar.mode = mode;
      if (pageToReload) reloadList(pageToReload);
    } else if (calendar.filters.visit_date || calendar.filters.status === 'pending_time') locate(calendar.filters);
    else calendar.mode = mode;
  }

  function queryCalendar(filters = {}, page = 1) {
    calendar.filters = { ...filters };
    if (filters.status) calendar.pending = filters.status === 'pending_time';
    pageToReload = calendar.mode === 'calendar' ? page : 0;
    return calendar.mode === 'calendar';
  }

  watch([() => calendar.mode, () => calendar.date.slice(0, 7), () => calendar.filters], async ([mode, month, filters], _, onCleanup) => {
    calendar.items = [];
    calendar.error = '';
    calendar.loading = mode === 'calendar';
    if (!calendar.loading) return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const { keyword, status, dep_id } = filters;
    try {
      const data = await fetchVisits({ keyword, status, dep_id, visit_month: month }, { signal: controller.signal });
      if (!controller.signal.aborted) calendar.items = data.items;
    } catch (error) {
      if (!controller.signal.aborted) calendar.error = error.message;
    } finally {
      if (!controller.signal.aborted) calendar.loading = false;
    }
  });

  return { calendar, locate, switchMode, queryCalendar, resetCalendar: () => Object.assign(calendar, initial()) };
}
