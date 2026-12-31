export function visitPersonLabel(name, teacherNum) {
  return [name, teacherNum].filter(Boolean).join(' · ') || '—';
}

export function visitAssignees(plan) {
  return {
    verification_assignee_id: Number(plan?.verification_assignee_id) || null,
    situation_assignee_id: Number(plan?.situation_assignee_id) || null,
  };
}

export function supervisorKey(person) {
  return person.supervisor_teacher_id ? `teacher:${person.supervisor_teacher_id}` : Number(person.account_id || person.supervisor_id) || '';
}

export function supervisorChoices(data) {
  return [...(data.supervisors || []), ...(data.supervisor_teachers || [])];
}

export function supervisorFields(value) {
  return String(value || '').startsWith('teacher:')
    ? { supervisor_id: null, supervisor_teacher_id: Number(value.slice(8)) }
    : { supervisor_id: Number(value) || null, supervisor_teacher_id: null };
}

export function visitTimeFields(plan, date = '') {
  return {
    visit_date: plan?.visit_date || date,
    start_time: plan?.start_time?.slice(0, 5) || '',
    end_time: plan?.end_time?.slice(0, 5) || '',
  };
}

export function visitTimeError(form) {
  if (!form.visit_date || !form.start_time || !form.end_time) return '请完整填写走访日期、开始时间和结束时间。';
  return form.end_time <= form.start_time ? '结束时间必须晚于开始时间。' : '';
}
