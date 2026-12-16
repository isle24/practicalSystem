import { filterAcademicClasses, listProfessions } from './academicCascade';

export function isHistoricalPractice(row) {
  return Boolean(row.historical_grade) || row.practice_mode === 'historical_grade' || row.source_type === 'historical_grade';
}

export function practiceGradeName(row) {
  return row.grade_name || (row.source_type === 'historical_grade' ? '历史跨年级' : '');
}

export function practiceTerm(row) {
  return [row.academic_year && `${row.academic_year} 学年`, row.semester && `第 ${row.semester} 学期`].filter(Boolean).join(' ');
}

export function creditRecognized(row) {
  return row.credit_recognized === true || row.credit_recognized === 'true';
}

export function secondPracticeTeacher(row) {
  return row.second_teacher_id && String(row.second_teacher_id) === String(row.teacher_id) ? '' : row.second_teacher_name;
}

export function historicalCompletion(row) {
  if (!row.historical_grade) return '';
  return creditRecognized(row) ? '已完成' : '未完成';
}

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
    { key: 'profession_id', label: '专业', placeholder: '请选择专业', options: listProfessions(options, filters).map(item => ({ value: item.profession_id, label: item.profession_name })) },
    { key: 'class_id', label: '班级', options: filterAcademicClasses(options, filters).map(item => ({ value: item.class_id, label: item.class_name })) },
    { key: 'plan_id', label: '实践计划', options: options.plans.filter(item => !filters.grade_id || item.source_type === 'historical_grade' || Number(item.grade_id) === Number(filters.grade_id) || item.grade_ids?.some(id => Number(id) === Number(filters.grade_id))).map(item => ({ value: item.id, label: item.display_name || item.title })) },
  ];
}

export function normalizeCourseExportFilters(options, filters) {
  for (const key of ['profession_id', 'class_id', 'plan_id']) {
    const field = courseExportFields(options, filters).find(item => item.key === key);
    if (!field.options.some(item => Number(item.value) === Number(filters[key]))) filters[key] = '';
  }
}

export const courseTitles = { syllabus: '附件 1 · 课程教学大纲', report: '附件 3 · 学生课程报告', summary: '附件 4 · 课程总结' };

export const reportIdentityFields = [['department','学院'],['class_name','班级'],['student','姓名'],['number','学号'],['score','已审核成绩']];
export const practiceActivityTypes = ['社会调查','志愿者服务','公益活动','普法宣传','社区服务','其他'];
export const reportPracticeMethods = { team: '团队实践', individual: '个人实践' };
export const reportGroups = [
  { title: '报告封面和摘要', fields: [['title','报告题目','text'],['practice_method','实践方式'],['team_name','团队名称','text'],['activity_type','实践类型'],['location','实践地点','text'],['start_date','实践开始日期','date'],['end_date','实践结束日期','date'],['abstract','1 摘要']] },
  { title: '2 课题来源、项目背景与前期准备', fields: [['source','课题来源'],['background','项目背景'],['preparation','前期准备'],['unit_contact','单位联络（实践地情况）']] },
  { title: '3 实践过程及收获', fields: [['schedule','3.1 实践日程安排'],['activities','3.2 主要活动及实践项目'],['achievements','3.3 实践目标完成及收获']] },
  { title: '4 实践感悟及总结', fields: [['reflections','4.1 成员实践感悟'],['summary','4.2 实践总结']] },
  { title: '5 附录', fields: [['outcomes','5.1 实践成果展示'],['evidence','5.2 实践重要资料展示'],['impact','5.3 实践社会影响展示']] },
];

export function isStudentReportMaterial(row) {
  return row.submit_scope === 'student' && ['practice_report','social_practice_report'].includes(row.material_type);
}

export async function readPracticeReviewDetail(resource, row, fetchDetail) {
  const report = resource === 'material' && (isStudentReportMaterial(row) || !row.material_type || row.report_form_json);
  if (resource !== 'material' && resource !== 'implementation') return { ...row };
  const detail = await fetchDetail(resource, row.id);
  if (report) {
    const form = detail.report_form;
    const readable = form === null ? !row.report_form_json
      : form && typeof form === 'object' && !Array.isArray(form) && Array.isArray(detail.attachments);
    if (!readable || Number(detail.id) !== Number(row.id)) throw new Error('未能读取附件 3 报告正文，请刷新后重试');
  }
  return detail;
}

export function projectDocumentActions(resource, row, role, selfTeacher, canExport, canSubmit) {
  const projectId = resource === 'project' ? row.id : row.project_id;
  if (!projectId) return [];
  const target = { project_id: projectId, project_title: row.project_title || row.title };
  if (role === 'student' && canSubmit && !isHistoricalPractice(row) && (resource === 'participant' || (resource === 'project' && (row.practice_mode === 'centralized' || row.implementation_status === 'accept' || row.source_declaration_id)) || (resource === 'material' && isStudentReportMaterial(row)))) {
    return [{ key: 'form-report', label: '填写学生课程报告', target: { ...target, kind: 'report' } }];
  }
  const paired = ['participant','teacher'].includes(resource);
  if (!paired && !(resource === 'project' && role === 'teacher')) return [];
  const teacher = paired ? row.teacher_id : selfTeacher;
  if (!teacher || (role === 'teacher' ? Number(teacher) !== Number(selfTeacher) : !canExport || !['school_admin','super_admin','college_admin','profession_admin'].includes(role))) return [];
  const batch = { ...target, teacher_id: teacher, teacher_name: paired ? row.teacher_name : '' };
  return [...(isHistoricalPractice(row) ? [] : ['syllabus','summary'].map(kind => ({ key: 'form-' + kind, label: (role === 'teacher' ? '填写' : '查看') + (kind === 'syllabus' ? '教学大纲' : '课程总结'), target: { ...batch, kind } }))),
    ...(paired || Number(row.participant_count) > 0 ? [{ key: 'teacher-statistics', label: '导出本批学生统计表', payload: { kind: 'teacher_statistics', project_id: projectId, teacher_id: teacher } }] : [])];
}
