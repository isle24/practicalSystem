import { ref } from 'vue';

export function useSocialPracticeNavigation(isStudent) {
  const projectMode = ref('');
  const projectSection = ref('projects');
  const implementationSection = ref('applications');
  const enrollmentProject = ref(null);

  function chooseMode(mode) {
    projectMode.value = mode;
    projectSection.value = mode === 'centralized' && isStudent.value ? 'available' : 'projects';
  }
  function resetNavigation(panel) {
    chooseMode(panel === 'distributed' || panel === 'declarations' ? 'distributed' : isStudent.value ? '' : 'centralized');
    implementationSection.value = 'applications';
    enrollmentProject.value = null;
  }
  function showEnrollments(project = null) {
    enrollmentProject.value = project;
    implementationSection.value = 'history';
  }
  return { projectMode, projectSection, implementationSection, enrollmentProject, chooseMode, resetNavigation, showEnrollments };
}

export function implementationProjectOptions(options, form, isStudent) {
  const projects = (options.implementation_projects || []).map(project => {
    const reason = Number(project.implementation_id) && Number(project.implementation_id) !== Number(form.id)
      ? '已有实施申请' : !form.id && project.practice_mode === 'distributed' && !isStudent ? '须由学生本人发起' : '';
    return { ...project, value: project.id, disabled: Boolean(reason),
      label: [project.practice_mode === 'distributed' ? '分散' : '集中', project.title, project.academic_year].filter(Boolean).join(' · ') + (reason ? `（${reason}）` : '') };
  });
  if (form.id && form.project_id && !projects.some(item => Number(item.id) === Number(form.project_id))) {
    projects.push({ id: form.project_id, value: form.project_id, label: form.project_title || '原项目', practice_mode: form.practice_mode, disabled: true });
  }
  return projects;
}

export function projectImplementationProgress(row, student = false) {
  if (row.source_type === 'historical_grade' || row.practice_mode === 'historical_grade') return '历史归档';
  if (row.source_declaration_id && !row.implementation_id) return '原分散申报已通过';
  if (student === true && row.practice_mode === 'centralized' && (!row.implementation_id || row.implementation_status === 'accept')) return '已参加，可按计划签到和提交材料';
  return ({
    draft: '实施草稿，待提交', wait: '实施申请审核中', modify: '实施申请已退回，待修改',
    accept: row.practice_mode === 'distributed' ? '已通过，可以开始实践' : '实施已通过，可按条件报名',
  })[row.implementation_status] || '待发起实施申请';
}

export function pairedTeacherSummary(row, role, currentTeacherId, canExport) {
  if (!row.project_id || !row.teacher_id || !(role === 'teacher' ? Number(currentTeacherId) === Number(row.teacher_id) : canExport && role !== 'student')) return null;
  return { kind: 'summary', project_id: row.project_id, teacher_id: row.teacher_id };
}
