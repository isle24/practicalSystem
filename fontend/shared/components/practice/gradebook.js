export const weeks = 16;
export const projects = 10;
export const scoreLabels = { J: '请假', K: '旷课', C: '迟到或早退' };
export const weights = { attendance_weight: '考勤', operation_weight: '实操', report_weight: '报告' };
const decimal = /^[+-]?\d+(?:\.\d{1,2})?$/;
const weekCell = /^([JKC]*)([+-]?\d+(?:\.\d{1,2})?)?$/i;

export function weekText(letter, value) {
  if (value === '' || value == null) return letter || '';
  return (letter || '') + (letter && Number(value) >= 0 ? '+' : '') + Number(value);
}

export function prepareSheet(data) {
  for (const row of data.rows) {
    row.cells = [
      ...row.weeks.map((value, index) => weekText(row.marks[index], value)),
      ...row.projects.map(n => n ?? ''), row.report_score ?? '',
    ];
  }
  return data;
}

export function validScore(value) {
  const text = String(value ?? '').trim();
  return decimal.test(text) && Number(text) >= 0 && Number(text) <= 100;
}

const cents = value => Math.round(Number(value) * 100);

export function ruleError(rules) {
  if ([...Object.keys(weights), ...Object.keys(scoreLabels)].some(key => !validScore(rules[key]))) {
    return '比例和扣分均为必填，请填 0 至 100 的数字，最多两位小数';
  }
  if (Object.keys(weights).reduce((sum, key) => sum + cents(rules[key]), 0) !== 10000) {
    return '考勤、实操、报告比例合计须为 100%';
  }
  return '';
}

export function calculate(row, rules) {
  if (row.exempt) return { exempt: true, student_id: row.student_id };
  const marks = [];
  const points = [];
  const scores = [];
  const errors = {};
  let attendance = 10000;
  let performance = null;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < weeks; i++) {
    const match = weekCell.exec(String(row.cells[i]).trim());
    if (!match || (match[2] && Math.abs(Number(match[2])) > 20)) {
      errors[i] = '第 ' + (i + 1) + ' 周仅支持 J、K、C 和 -20 至 20 的加减分，最多两位小数';
    }
    const mark = match?.[1].toUpperCase() || null;
    const point = match?.[2] == null ? null : Number(match[2]);
    marks.push(mark);
    points.push(point);
    if (point !== null) performance = (performance ?? 0) + cents(point);
    for (const code of (row.auto_marks[i] || '') + (mark || '')) attendance -= cents(rules[code]);
  }
  if (Math.abs(performance) > 2000) {
    errors[points.findLastIndex(value => value !== null)] = '课堂表现合计须在 -20 至 20 分之间';
  }
  const missing = {};
  let report = null;
  for (let i = weeks; i <= weeks + projects; i++) {
    const text = String(row.cells[i]).trim();
    const isReport = i === weeks + projects;
    if (text && !validScore(text)) {
      errors[i] = (isReport ? '课程报告' : '项目 ' + (i - weeks + 1)) + '请填 0 至 100 的数字，最多两位小数';
    }
    const score = text === '' ? null : Number(text);
    if (isReport) {
      report = score;
    } else {
      scores.push(score);
      if (score !== null) { sum += cents(score); count++; }
    }
  }
  if (Number(rules.operation_weight) > 0 && !count) missing[weeks] = '至少填写一项实操成绩';
  if (Number(rules.report_weight) > 0 && report === null) missing[weeks + projects] = '请填写课程报告成绩';
  attendance = Math.max(0, attendance);
  const divisor = count || 1;
  const total = (attendance * cents(rules.attendance_weight) + cents(report) * cents(rules.report_weight)
    + (performance ?? 0) * 10000) * divisor + sum * cents(rules.operation_weight);
  const valid = !Object.keys(errors).length && !ruleError(rules);
  return {
    student_id: row.student_id, exempt: false, weeks: points, marks, projects: scores, report_score: report,
    attendance_total: valid ? attendance / 100 : null, project_total: count && valid ? Math.round(sum / count) / 100 : null,
    performance: performance === null ? null : performance / 100,
    total_score: !valid || Object.keys(missing).length ? null : Math.max(0, Math.min(100, Math.round(total / (1000000 * divisor)))),
    errors, missing,
  };
}

export function classApi(request, moduleType) {
  return (path, params, post = false, signal) => {
    const data = { module_type: moduleType, ...params };
    const url = '/practice/' + path;
    return post
      ? request(url, { method: 'POST', body: JSON.stringify(data) })
      : request(url + '?' + new URLSearchParams(data), { signal });
  };
}
