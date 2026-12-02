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
