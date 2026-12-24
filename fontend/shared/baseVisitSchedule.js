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

export function needsVisitTime(form, mode) {
  return mode === 'schedule' || Boolean(form.visit_date || form.start_time || form.end_time);
}
