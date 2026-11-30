import { filterAcademicClasses, filterAcademicProfessions } from './academicCascade';

export function courseDocumentAction(resource, row, role, canExport) {
  const teacher = role === 'teacher';
  const student = role === 'student';
  if (resource === 'plan' && (canExport || teacher)) {
    return { label: '导出教学大纲', payload: { kind: 'syllabus', plan_id: row.id } };
  }
  if (resource === 'teacher' && (canExport || teacher) && Number(row.assigned_count) > 0) {
    return { label: '导出课程总结', payload: { kind: 'summary', project_id: row.project_id, teacher_id: row.teacher_id } };
  }
  if (canExport || student || teacher) {
    if (resource === 'participant' && row.project_id) {
      return { label: '导出学生报告', payload: { kind: 'report', participant_id: row.id } };
    }
    if (resource === 'score' && row.course_participant_id) {
      return { label: '导出学生报告', payload: { kind: 'report', participant_id: row.course_participant_id } };
    }
    if (resource === 'project' && student) {
      return { label: '导出学生报告', payload: { kind: 'report', project_id: row.id } };
    }
  }
  return null;
}

export function courseExportFields(options, filters) {
  return [
    { key: 'grade_id', label: '年级', options: options.grades.map(item => ({ value: item.grade_id, label: item.grade_name })) },
    { key: 'dep_id', label: '学院', options: options.departments.map(item => ({ value: item.dep_id, label: item.dep_name })) },
    { key: 'profession_id', label: '专业', options: filterAcademicProfessions(options, filters).map(item => ({ value: item.profession_id, label: item.profession_name })) },
    { key: 'class_id', label: '班级', options: filterAcademicClasses(options, filters).map(item => ({ value: item.class_id, label: item.class_name })) },
    { key: 'plan_id', label: '实践计划', options: options.plans.filter(item => !filters.grade_id || Number(item.grade_id) === Number(filters.grade_id)).map(item => ({ value: item.id, label: item.title })) },
  ];
}

export function normalizeCourseExportFilters(options, filters) {
  for (const key of ['profession_id', 'class_id', 'plan_id']) {
    const field = courseExportFields(options, filters).find(item => item.key === key);
    if (!field.options.some(item => Number(item.value) === Number(filters[key]))) filters[key] = '';
  }
}
