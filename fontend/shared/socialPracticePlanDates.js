const planDates = [
  ['register_start_at', '报名开始', '不得晚于报名截止'],
  ['register_end_at', '报名截止', '不得早于报名开始或晚于实践开始'],
  ['practice_start_at', '实践开始', '不得早于报名截止或晚于实践结束'],
  ['practice_end_at', '实践结束', '不得早于实践开始或晚于成果截止'],
  ['result_deadline_at', '成果截止', '不得早于实践结束或晚于成绩截止'],
  ['score_deadline_at', '成绩截止', '不得早于成果截止'],
];

export const socialPracticeDateKeys = [...planDates.map(([key]) => key), 'start_at', 'end_at'];

export function normalizeSocialPracticeFormDates(form) {
  for (const key of socialPracticeDateKeys) {
    if (!form[key]) continue;
    const value = form[key].replace(' ', 'T');
    form[key] = form.resource === 'project' ? value : value.slice(0, 16);
  }
  return form;
}

const projectDates = [
  { key: 'start_at', label: '实践开始时间', defaultTime: '00:00:00' },
  { key: 'end_at', label: '实践结束时间', defaultTime: '23:59:59' },
];

export function socialPracticeProjectDateFields(form, plan) {
  const planStart = (plan?.practice_start_at || '').replace(' ', 'T');
  const planEnd = (plan?.practice_end_at || '').replace(' ', 'T');
  const [start, end] = projectDates.map(({ key, defaultTime }) => {
    const value = form[key] || '';
    if (value.length === 10) return `${value}T${defaultTime}`;
    return value.length === 16 ? value + ':00' : value;
  });
  return projectDates.map(field => {
    const isStart = field.key === 'start_at';
    const value = isStart ? start : end;
    const min = !isStart && start > planStart ? start : planStart;
    const max = isStart && end && (!planEnd || end < planEnd) ? end : planEnd;
    let error = '';
    if (value && planStart && value < planStart) error = '不得早于计划开始时间 ' + planStart.replace('T', ' ');
    else if (value && planEnd && value > planEnd) error = '不得晚于计划结束时间 ' + planEnd.replace('T', ' ');
    else if (start && end && start >= end) error = '项目结束时间必须晚于开始时间';
    return { ...field, min, max, exclusive: isStart ? end : start, error, help: `日期必填，时分选填，留空按 ${field.defaultTime} 保存` };
  });
}

export function socialPracticePlanDateFields(form) {
  let previous;
  return planDates.map(([key, label, help], index) => {
    const value = form[key];
    const next = planDates.slice(index + 1).find(([nextKey]) => form[nextKey]);
    const min = previous?.value || '';
    const nextValue = next ? form[next[0]] : '';
    const max = nextValue >= min ? nextValue : '';
    const error = previous && value && value < min ? `${label}不能早于${previous.label}（${min.replace('T', ' ')}）` : '';
    if (value) previous = { value, label };
    return { key, label, help: `草稿可留空，${help}`, min, max, error };
  });
}
