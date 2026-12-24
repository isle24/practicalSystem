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
export const visitContactLabel = row => [row.contact_person, row.contact_position].filter(Boolean).join(' · ');
export const visitFileId = file => Number(file.file_id || file.id);
export const visitContext = Symbol('visit');

export function surveyRequired(field, survey) {
  return field.requirement === 'required'
    || (field.requirement === 'issue' && survey.issue_categories.length > 0)
    || (field.requirement === 'review' && Boolean(survey.review));
}

export function visitChecks(definition, saved = {}) {
  return Object.fromEntries(Object.entries(definition.checks).map(([key, [, points]]) => {
    const row = saved[key] || {};
    return [key, {
      checked: row.checked || [], evidence: row.evidence || '', rich: row.rich || {}, file_ids: row.file_ids || [],
      point_photo_ids: points.map((_, i) => row.point_photo_ids?.[i] || []),
    }];
  }));
}

export function visitForm({ definition, defaults, item = {} }, edit, plan) {
  const record = plan ? {} : item;
  const source = record.survey || {};
  const maintained = edit ? defaults?.maintained : null;
  const base = maintained ? defaults : plan || record;
  const baseFields = [], missingBase = [];
  const year = !edit && record.actual_at ? Number(record.actual_at.slice(0, 4)) : definition.current_year;
  const savedYears = Object.keys(source.year_counts || {}).map(Number);
  const years = !edit && savedYears.length ? savedYears : [year - 2, year - 1, year];
  if (maintained && !base.base_department?.trim()) missingBase.push('所属学院');
  const survey = {
    issue_categories: source.issue_categories || [], signature_ids: source.signature_ids || [],
    year_counts: {}, photos: source.photos || [], plaque_photo_ids: source.plaque_photo_ids || [],
    meeting_audio_ids: source.meeting_audio_ids || [],
    construction: definition.construction.map((_, i) => ({ result: '', number: '', photo_ids: [], ...source.construction?.[i] })),
  };
  for (const group of definition.groups) {
    for (const field of group.fields) {
      const { key, from_base } = field;
      if (from_base) baseFields.push(key);
      survey[key] = (from_base && maintained ? maintained[key] : source[key]) ?? '';
      if (from_base && maintained && field.requirement === 'required' && !String(survey[key]).trim()) missingBase.push(field.label);
    }
  }
  if (maintained && !record.id) survey.contact_phone = defaults.contact_phone || '';
  for (const y of years) {
    survey.year_counts[y] = maintained ? maintained['received_' + y] : source.year_counts?.[y];
    if (maintained && survey.year_counts[y] == null) missingBase.push(y + ' 年接收人数');
  }
  const participants = record.participant_rows || plan?.participant_rows || [];
  const people = (record.participant_ids || plan?.participant_ids || []).map(id =>
    participants.find(p => Number(p.account_id) === Number(id)) || { account_id: id, name: '历史参加人员 #' + id });
  return {
    ...record, base_id: record.base_id || plan?.base_id, base_name: base.base_name,
    base_address: base.base_address, base_department: base.base_department,
    visit_id: record.visit_id || plan?.id, visit_date: record.visit_date || plan?.visit_date, visit_revision: record.visit_revision ?? plan?.revision,
    years, baseFields, missingBase, people, news_url: (record.id ? record.news_url : plan?.news_url) || '',
    contact_person: record.contact_person || (edit && !record.id ? defaults?.contact_person : '') || '',
    survey, verification: Object.keys(record.verification || {}).length ? visitChecks(definition, record.verification) : {},
    rich: { ...record.rich },
    attachment_ids: (record.attachments || []).map(visitFileId), files: [...(record.attachments || []), ...(record.materials || [])],
  };
}

export function visitPayload(form, intent) {
  const { id, revision, visit_id, visit_revision, base_id, contact_person, news_url,
    rich, content, problems, follow_up, attachment_ids, survey, verification } = form;
  const values = { ...survey };
  delete values.year_counts;
  for (const key of form.baseFields) delete values[key];
  return {
    id, revision, visit_id, visit_revision, base_id, intent, contact_person, news_url,
    participant_ids: form.people.map(person => Number(person.account_id)),
    rich, content, problems, follow_up, attachment_ids, survey: values, verification,
  };
}

export function missingVisitFields(form, definition) {
  const { survey } = form;
  const missing = [[], [], [], []];
  const blank = value => !String(value ?? '').trim();
  if (!form.base_id) missing[0].push('实习基地');
  if (!form.people.length) missing[0].push('参加人员');
  if (blank(form.contact_person)) missing[0].push('合作单位对接人');
  for (const [index, group] of definition.groups.entries()) {
    for (const field of group.fields) {
      if (!field.from_base && surveyRequired(field, survey) && blank(survey[field.key])) missing[[0, 0, 1, 1, 3][index]].push(field.label);
    }
  }
  if (!survey.plaque_photo_ids.length) missing[1].push('挂牌照片');
  if (survey.construction.some(item => !item.result)) missing[1].push('七大建设内容达成情况');
  if (!Object.keys(form.verification).length) missing[2].push('走访核验');
  if (blank(form.content)) missing[3].push('走访内容');
  if (survey.photos.length < 3) missing[3].push('至少 3 张不同的现场照片');
  return missing;
}
