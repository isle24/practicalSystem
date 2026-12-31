import { ref } from 'vue';

export const visitRecordVersion = ref(0);

export function visitApi(request, upload, backendUrl) {
  return {
    get(action, params = {}, signal) {
      const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value != null && value !== ''));
      return request('/base-visit/' + action + '?' + query, { signal });
    },
    post(action, payload) {
      return request('/base-visit/' + action, { method: 'POST', body: JSON.stringify(payload) });
    },
    upload, backendUrl,
  };
}

export const recordStatus = { legacy: '历史记录', draft: '草稿', submitted: '已提交' };
export const statusOptions = Object.entries(recordStatus).map(([value, label]) => ({ value, label }));
export const visitParts = { verification: '走访检查', situation: '走访记录' };
export const partSubmitted = (row, part) => row.record_status === 'submitted' || Boolean(row.parts?.[part]?.submitted_at);
export function canEditPart(row, part) {
  if (!row || partSubmitted(row, part)) return false;
  return row.part_permissions ? row.part_permissions[part]?.can_edit === true : Boolean(row.can_edit ?? row.can_record);
}
export function partStatus(row, part) {
  if (partSubmitted(row, part)) return '已提交';
  const saved = row.parts?.[part];
  if (saved?.returned_at) return '已退回';
  if (saved) return '草稿';
  if (row.id && !row.parts?.verification && !row.parts?.situation) {
    const previous = part === 'verification' ? row.check_conclusion || row.verification?.version : row.content;
    if (previous) return '草稿';
  }
  return '未填写';
}
export function partVerb(row, part, write = canEditPart(row, part)) {
  if (!write || partSubmitted(row, part)) return '查看';
  if (partStatus(row, part) !== '未填写') return '编辑';
  return row.visit_ended ? '补填' : '新增';
}
export function partAction(row, part, write) {
  return partVerb(row, part, write) + visitParts[part];
}
export function recordLabel(row) {
  if (row.record_status !== 'draft') return recordStatus[row.record_status];
  if (partSubmitted(row, 'verification')) return '待提交' + visitParts.situation;
  if (partSubmitted(row, 'situation')) return '待提交' + visitParts.verification;
  return row.returned_at ? '已退回 · 草稿' : '草稿';
}
export function visitSlot(row) {
  if (!row.visit_date) return '';
  return [row.visit_date, [row.start_time, row.end_time].filter(Boolean).map(t => t.slice(0, 5)).join('–')].join(' ');
}
export function partSummary(row, part) {
  const saved = row.parts?.[part];
  const assigned = row[part + '_assignee_name'];
  const showAssigned = assigned && !partSubmitted(row, part) && row[part + '_assignee_id'] !== (saved?.writer_id ?? saved?.operator_id);
  return [saved?.operator_name, partStatus(row, part), showAssigned && '指定' + assigned].filter(Boolean).join(' · ');
}
export const visitContactLabel = row => [row.contact_person, row.contact_position].filter(Boolean).join(' · ');
export const visitFileId = file => Number(file.file_id || file.id);
export const visitContext = Symbol('visit');

export function visitChecks(definition, saved = []) {
  return definition.checklist.checks.map(({ points }, index) => {
    const row = saved[index] || {};
    return {
      checked: row.checked || [], evidence: row.evidence || '', rich: row.rich || {}, file_ids: row.file_ids || [],
      point_photo_ids: points.map((_, i) => row.point_photo_ids?.[i] || []),
      conclusion: row.conclusion,
    };
  });
}

export function visitCheckResult(points, checked) {
  if (points.some((point, i) => point.critical && !checked.includes(i + 1))) return '不达标';
  return checked.length === points.length ? '已达标' : '待整改';
}

export function visitOverall(results, threshold) {
  if (results.filter(result => result === '不达标').length >= threshold) return '不达标';
  return results.every(result => result === '已达标') ? '已达标' : '待整改';
}

export function hasVisitVerification(form) {
  return Boolean(form.check_conclusion || form.no_matches || form.verification.some(row =>
    row.checked.length || row.evidence.trim() || row.file_ids.length || row.point_photo_ids.some(ids => ids.length)));
}

export function visitAssessment(form, checklist, editable) {
  const rows = form.verification.map((value, index) => {
    const { name, points } = checklist.checks[index];
    const conclusion = editable ? visitCheckResult(points, value.checked) : value.conclusion;
    return { name, points, value, conclusion };
  });
  const results = rows.map(row => row.conclusion);
  const overall = editable ? (hasVisitVerification(form) ? visitOverall(results, checklist.fail_threshold) : '') : form.check_conclusion;
  return { rows, overall, failed: results.filter(result => result === '不达标').length };
}

export const visitDecisions = ['拟立项', '拟撤销'];

export function visitForm({ definition, defaults, item = {} }, edit, plan) {
  const record = plan ? {
    part_permissions: plan.part_permissions, can_record: plan.can_record, visit_ended: plan.visit_ended,
    verification_assignee_id: plan.verification_assignee_id, verification_assignee_name: plan.verification_assignee_name,
    situation_assignee_id: plan.situation_assignee_id, situation_assignee_name: plan.situation_assignee_name,
  } : item;
  const base = edit && defaults?.base_id ? defaults : plan || record;
  return {
    ...record, base_id: base.base_id, base_name: base.base_name,
    base_address: base.base_address, base_department: base.base_department,
    profession_text: plan?.profession_text ?? record.profession_text,
    visit_id: record.visit_id || plan?.id, visit_revision: record.visit_revision ?? plan?.revision,
    visit_date: record.visit_date || plan?.visit_date, start_time: record.start_time || plan?.start_time, end_time: record.end_time || plan?.end_time,
    news_url: (record.id ? record.news_url : plan?.news_url) || '',
    survey: {
      meeting_audio_ids: record.survey?.meeting_audio_ids || [],
      decision: record.verification?.conclusion === '不达标' && visitDecisions.includes(record.survey?.decision) ? record.survey.decision : '',
    },
    check_version: definition.checklist.version, check_conclusion: record.verification?.conclusion,
    verification: record.verification || edit ? visitChecks(definition, record.verification?.rows) : [],
    rich: record.rich?.content ? { content: record.rich.content } : {},
    files: record.materials || [],
  };
}

export function visitPayload(form, part, intent) {
  const { id, visit_id, visit_revision, base_id, news_url, rich, content, survey, verification } = form;
  const common = { id, visit_id, visit_revision, base_id, part, part_revision: form.parts?.[part]?.revision ?? 0, intent };
  if (part === 'situation') return { ...common, news_url, rich, content, survey: { meeting_audio_ids: survey.meeting_audio_ids } };
  return {
    ...common, survey: { decision: survey.decision },
    verification: hasVisitVerification(form) ? { version: form.check_version, rows: verification.map(({ conclusion, ...row }) => row) } : null,
  };
}
