import { computed, inject, onScopeDispose, provide, reactive, shallowRef, watch } from 'vue';
import { request } from '../api/client';
import { TABLE_WIDTH_SCOPE } from './tableWidths';

const FILTERS = Symbol('table-filters');
export const fixed = new Set(['academic_year', 'school_year', 'grade_id', 'grade_name', 'graduation_cohort_id', 'cohort_name',
  'cohort_year', 'dep_id', 'dep_name', 'department_id', 'department_name', 'profession_id', 'profession_name']);
const titles = {
  studentDirectory: '学生列表', teacherDirectory: '教师列表',
  baseCatalog: '基地列表', baseApplications: '基地申报', baseUsage: '基地审批', baseFlows: '基地统计', baseVisits: '基地巡查',
  baseVisitRecords: '走访记录', 'base-course-library': '基地课程库', users: '账号管理', plans: '实习计划', arrangements: '实习任务', pairs: '师生配对',
  applications: '实习申请', signIns: '签到记录', journals: '实习日志', reports: '实习报告', scores: '成绩管理',
  'internship-student-profiles': '学生实习档案', 'internship-student-changes': '学生异动', 'internship-enterprise-evaluations': '企业评价',
};
export const types = { text: '文本', number: '数值区间', date: '日期区间', dictionary: '字典多选' };
export const placements = { pin: '常用', extra: '按需添加', off: '关闭' };
const defaults = {
  rules: [],
  dictionaries: [
    { name: '启用状态', options: [{ value: 'enabled', label: '启用' }, { value: 'disabled', label: '停用' }] },
    { name: '是否', options: [{ value: '1', label: '是' }, { value: '0', label: '否' }] },
  ],
};

export function filterKey(storageKey) {
  if (!storageKey?.startsWith('practical:pc:columns:')) return storageKey || 'table';
  if (/:(baseVisits|baseVisitRecords|studentDirectory|teacherDirectory)$/.test(storageKey)) return storageKey.split(':').pop();
  return storageKey.replace(/^practical:pc:columns:\d+:/, '');
}

export function filterable(key) {
  return !['profile_json', 'payload', 'raw_payload', 'config_json', 'snapshot_json'].includes(key) && /^[a-zA-Z_][a-zA-Z_0-9]{0,95}$/.test(key || '') && !fixed.has(key);
}

export function filterColumns(columns, filters = []) {
  const fields = new Map();
  const originals = new Map(filters.filter(f => f.key !== 'keyword' && filterable(f.key)).map(f => [f.key, f]));
  const defaultPin = originals.keys().next().value;
  for (const column of [...columns, ...originals.values()]) {
    const field = column.key || column['column-key'] || column.columnKey || column.prop;
    if (!filterable(field) || fields.has(field) || !column.label || ['操作', '序号', '选择'].includes(column.label)) continue;
    const filter = originals.get(field);
    const native = column === filter;
    const options = (filter?.options
      || (field === 'base_status' || column.label === '启用状态' ? defaults.dictionaries[0].options : null)
      || (field === 'is_project_approved' ? defaults.dictionaries[1].options : []))
      .filter(item => item.value != null && !['', 'all'].includes(String(item.value)))
      .map(item => ({ label: String(item.label), value: String(item.value) }));
    const type = column.filterType || (options.length || filter?.type === 'select' ? 'dictionary' : /(?:_at|_date|^date|visit_time)$/.test(field) || /日期|时间$/.test(column.label)
      ? 'date' : /^(?:reception_\d{4}|.*_(?:count|amount|score|people)|capacity|credit|score)$/.test(field)
        || /(?:人数|数量|金额|学分|分数|学时|人次)$/.test(column.label) ? 'number' : 'text');
    fields.set(field, { field, label: column.label, type, options, native, original: Boolean(filter),
      placement: field === defaultPin ? 'pin' : 'extra', searchable: !native });
  }
  return [...fields.values()];
}

export function configuredFields(columns, list, config) {
  const common = new Map(), specific = new Map();
  for (const rule of config?.rules || []) {
    if (rule.list === list) specific.set(rule.field, rule);
    else if (rule.list === '*') common.set(rule.field, rule);
  }
  return columns.map(col => {
    const rule = specific.get(col.field) || common.get(col.field);
    if (!rule) return col;
    const type = (col.native || rule.type === 'auto') ? col.type : rule.type;
    const options = !col.native && rule.type === 'dictionary'
      ? config.dictionaries.find(d => d.name === rule.dictionary)?.options || [] : col.options;
    return { ...col, type, options, placement: rule.placement || col.placement,
      searchable: !col.native && rule.searchable !== false, rule };
  });
}

export function keywordRule(text, target, fields) {
  const keyword = text.trim();
  if (!keyword) return null;
  const scope = fields.filter(c => c.searchable && (!target || c.field === target));
  if (!scope.length) return null;
  const options = {};
  for (const col of scope) {
    if (col.type !== 'dictionary') continue;
    const values = col.options.filter(o => o.label.toLowerCase().includes(keyword.toLowerCase())).map(o => o.value);
    if (values.length) options[col.field] = values.slice(0, 100);
  }
  return { op: 'search', field: target, fields: scope.map(c => c.field), values: [keyword], options };
}

function createFilters(scope, admin) {
  const settings = shallowRef(null);
  const baseColumns = shallowRef([]);
  const catalog = reactive(new Map());
  let pending;
  let revision = 0;
  function register(list, fields, title) {
    if (!fields.length) return;
    const label = title || catalog.get(list)?.label || titles[list.split(':').pop()] || fields.slice(0, 3).map(c => c.label).join('、');
    const entries = new Map((catalog.get(list)?.fields || []).map(item => [item.field, item]));
    for (const field of fields) {
      const current = entries.get(field.field);
      if (current && !current.native && field.native) continue;
      entries.set(field.field, field);
    }
    catalog.set(list, { list, label, fields: [...entries.values()] });
  }
  watch(scope, () => {
    settings.value = pending = null;
    revision = 0;
    catalog.clear();
    baseColumns.value = [];
    for (const [list, keys] of Object.entries({
      baseVisits: { base_name: '基地名称', teacher_name: '负责教师', teacher_department: '所在部门', visit_time: '走访时间',
        participant_names: '走访人员', supervisor_name: '主管院长', contact_person: '联系人', contact_phone: '联系人电话',
        status: '状态', conflict_count: '时段提醒', base_address: '基地地址', base_category: '基地类型',
        project_year: '立项年份', base_location: '基地位置', scheduled_at: '排期更新时间', remark: '备注' },
      baseVisitRecords: { base_name: '基地名称', actual_at: '实际走访时间', participants: '参加人员', contact_person: '接待人员',
        news_url: '新闻链接', author_name: '填写人', updated_at: '更新时间' },
      'base-course-library': { code: '课程代码', name: '课程名称', status: '状态' },
    })) register(list, filterColumns(Object.entries(keys).map(([key, label]) => ({ key, label }))));
  }, { immediate: true });
  function load(requiredRevision = 0) {
    if (settings.value && requiredRevision <= revision) return Promise.resolve(settings.value);
    if (!pending) {
      const current = scope.value;
      const loading = request('/config/list-filters').then(data => {
        if (current !== scope.value || pending !== loading) return null;
        if (admin.value && data?.baseFields) {
          const columns = Object.entries(data.baseFields).filter(([key]) => !['base_name', 'dep_id'].includes(key))
            .map(([key, [label, type]]) => ({ key, label, filterType: ['money', 'count'].includes(type) ? 'number' : '' }));
          for (const [key, label] of Object.entries(data.baseSources)) columns.push({ key, label });
          baseColumns.value = columns;
        }
        revision = data?.revision ?? 0;
        settings.value = data?.rules ? { rules: data.rules, dictionaries: data.dictionaries } : defaults;
        return settings.value;
      }).finally(() => { if (pending === loading) pending = null; });
      pending = loading;
    }
    return pending;
  }
  function refresh({ detail }) {
    if (settings.value && detail > revision) load(detail).catch(() => {});
  }
  window.addEventListener('practical:filter-revision', refresh);
  onScopeDispose(() => window.removeEventListener('practical:filter-revision', refresh));
  async function save(value) {
    const current = scope.value;
    const saved = await request('/config/save', { method: 'POST', body: JSON.stringify({
      group: 'system', key: 'list_field_filters', value, description: '列表筛选字段与字典',
    }) });
    if (current === scope.value) {
      pending = null;
      revision = saved.revision ?? 0;
      settings.value = saved.value;
    }
  }
  return { admin, catalog, settings, baseColumns, register, load, save };
}

export function provideTableFilters(scope, admin) {
  const store = createFilters(scope, admin);
  provide(FILTERS, store);
  return store;
}

export function useTableFilters() {
  const store = inject(FILTERS, null);
  const scope = inject(TABLE_WIDTH_SCOPE, '');
  return store || createFilters(computed(() => scope?.value ?? scope), computed(() => false));
}

export function parseFilters(raw) {
  return raw ? JSON.parse(raw) : [];
}

export function fieldValue(row, field) {
  const year = field.match(/^reception_(\d{4})$/);
  if (year) return row.reception_stats?.[year[1]]?.student_count ?? row[field];
  if (field === 'visit_time' && !row.visit_time) return [row.visit_date, row.start_time, row.end_time].filter(Boolean).join(' ');
  const profile = row.profile || row.profile_json;
  const value = profile?.[field] ?? row[field] ?? row.source?.[field] ?? profile?.source?.[field];
  return Array.isArray(value) ? value.join('、') : typeof value === 'boolean' ? +value : value;
}

export function filteredRows(rows, raw, getters) {
  if (!raw) return rows;
  const rules = parseFilters(raw);
  return rows.filter(row => rules.every(({ field, op, values, fields, options }) => {
    if (op === 'search') return fields.some(key => {
      const value = String(getters?.get(key)?.(row) ?? fieldValue(row, key) ?? '');
      return value.toLowerCase().includes(values[0].toLowerCase()) || options?.[key]?.includes(value);
    });
    const value = String((getters?.get(field)?.(row) ?? fieldValue(row, field)) ?? '').trim().toLowerCase();
    const [from, to] = values;
    if (op === 'empty' || op === 'filled') return (value === '') === (op === 'empty');
    if (op === 'number') return value !== '' && Number.isFinite(+value) && (!from || +value >= +from) && (!to || +value <= +to);
    if (op === 'date') return /^\d{4}-\d{2}-\d{2}/.test(value) && (!from || value.slice(0, 10) >= from) && (!to || value.slice(0, 10) <= to);
    if (op === 'starts') return value.startsWith(from.toLowerCase());
    if (op === 'contains' || op === 'excludes') return value.includes(from.toLowerCase()) === (op === 'contains');
    return values.some(item => item.toLowerCase() === value) !== (op === 'ne');
  }));
}
