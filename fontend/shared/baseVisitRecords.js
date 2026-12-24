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
export const recordLabel = row => row.record_status === 'draft' && row.returned_at ? '已退回 · 草稿' : recordStatus[row.record_status];
export const visitFileId = file => Number(file.file_id || file.id);
export const visitContext = Symbol('visit');

export function surveyRequired(field, survey) {
  return field.requirement === 'required'
    || (field.requirement === 'issue' && survey.issue_categories.length > 0)
    || (field.requirement === 'review' && Boolean(survey.review));
}

export function visitYears(time) {
  const year = Number(time?.slice(0, 4)) || new Date().getFullYear();
  return [year - 2, year - 1, year];
}

export function visitForm({ definition, defaults, item = {} }, edit, plan) {
  const record = plan ? {} : item;
  const source = edit && !Object.keys(record.survey || {}).length ? defaults : record.survey;
  const survey = {
    issue_categories: source?.issue_categories || [], signature_ids: source?.signature_ids || [],
    year_counts: { ...source?.year_counts }, photos: source?.photos || [],
    construction: definition.construction.map((_, i) => source?.construction?.[i] || { result: '', number: '' }),
  };
  for (const group of definition.groups) {
    for (const { key } of group.fields) survey[key] = source?.[key] ?? '';
  }
  const participants = record.participant_rows || plan?.participant_rows || [];
  const people = (record.participant_ids || plan?.participant_ids || []).map(id =>
    participants.find(p => Number(p.account_id) === Number(id)) || { account_id: id, name: '历史参加人员 #' + id });
  return {
    ...record, base_id: record.base_id || plan?.base_id, base_name: record.base_name || plan?.base_name,
    base_address: record.base_address || plan?.base_address, base_department: record.base_department || plan?.base_department || defaults?.base_department,
    visit_id: record.visit_id || plan?.id, visit_date: record.visit_date || plan?.visit_date, visit_revision: record.visit_revision ?? plan?.revision,
    actual_at: (record.actual_at || '').replace(' ', 'T'), people, news_url: (record.id ? record.news_url : plan?.news_url) || '',
    participants: edit && record.participants_auto_generated ? '' : record.participants || '',
    contact_person: record.contact_person || (edit && !record.id ? defaults?.contact_person : '') || '',
    survey, verification: { ...record.verification }, rich: { ...record.rich },
    attachment_ids: (record.attachments || []).map(visitFileId), files: [...(record.attachments || []), ...(record.materials || [])],
  };
}

export function visitPayload(form, intent) {
  const { id, revision, visit_id, visit_revision, base_id, participants, contact_person, news_url,
    rich, content, problems, follow_up, attachment_ids, survey, verification } = form;
  let actual_at = form.actual_at.replace('T', ' ');
  if (actual_at.length === 16) actual_at += ':00';
  return {
    id, revision, visit_id, visit_revision, base_id, intent, actual_at, participants, contact_person, news_url,
    participant_ids: form.people.map(person => Number(person.account_id)), participants_text_mode: participants.trim() ? 'custom' : 'auto',
    rich, content, problems, follow_up, attachment_ids, survey, verification,
  };
}

export function missingVisitFields(form, definition) {
  const { survey } = form;
  const missing = [[], [], [], []];
  const blank = value => !String(value ?? '').trim();
  if (!form.base_id) missing[0].push('实习基地');
  if (form.base_id && blank(form.base_department)) missing[0].push('所属学院（请先维护基地资料）');
  if (blank(form.actual_at)) missing[0].push('实际走访时间');
  if (!form.people.length) missing[0].push('参加人员');
  if (blank(form.contact_person)) missing[0].push('合作单位对接人');
  for (const [index, group] of definition.groups.entries()) {
    for (const field of group.fields) {
      if (surveyRequired(field, survey) && blank(survey[field.key])) missing[[0, 0, 1, 1, 3][index]].push(field.label);
    }
  }
  if (visitYears(form.actual_at).some(year => blank(survey.year_counts[year]))) missing[0].push('近三年接收人数');
  if (survey.construction.some(item => !item.result || blank(item.number))) missing[1].push('七大建设内容及佐证编号');
  if (!Object.keys(form.verification).length) missing[2].push('走访核验');
  if (blank(form.content)) missing[3].push('走访内容');
  if (survey.issue_categories.length && blank(form.problems)) missing[3].push('问题描述');
  if (!survey.issue_categories.length && !blank(form.problems)) missing[3].push('问题类别');
  if (!survey.signature_ids.length) missing[3].push('现场签字');
  if (survey.photos.length < 3 || survey.photos.some(row => !row.kind || blank(row.number))
    || definition.photo_types.some(type => !survey.photos.some(row => row.kind === type))) missing[3].push('三类现场照片及编号');
  return missing;
}
