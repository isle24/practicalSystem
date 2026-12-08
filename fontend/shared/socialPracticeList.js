import { isHistoricalPractice } from './socialPracticeDocuments';

export async function loadSocialPracticeListData(request, params, state, current, fetchOptions) {
  const includeFilters = !state.options.filtersLoaded;
  const { filter_options: filters, ...data } = await request(includeFilters ? { ...params, include_filters: 1 } : params);
  if (!current()) return null;
  if (includeFilters && !state.options.filtersLoaded) {
    if (filters) {
      Object.assign(state.options, filters);
    } else {
      const options = await fetchOptions();
      if (!current()) return null;
      Object.assign(state.options, options, { loaded: true, projects: (options.projects || []).filter(project => !isHistoricalPractice(project)) });
    }
    state.options.filtersLoaded = true;
    if (!state.filters.grade_id && state.options.current_grade_id) state.filters.grade_id = state.options.current_grade_id;
  }
  return data;
}

export const participantCourseFilters = [
  { key: 'practice_mode', label: '实践模式', type: 'select', placeholder: '全部模式', options: [
    { value: 'centralized', label: '集中项目' }, { value: 'distributed', label: '分散项目' }, { value: 'historical_grade', label: '历史成绩' },
  ] },
  { key: 'course_code', label: '课程代码', type: 'input', placeholder: '输入课程代码' },
  { key: 'course_name', label: '课程名称', type: 'input', placeholder: '输入课程名称' },
];
