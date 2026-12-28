export function visitProfileGroups(fields) {
  const years = Object.keys(fields).filter(key => /^received_\d{4}$/.test(key)).sort();
  return [
    ['conditions', '实习条件', ['facilities', 'capacity', 'relevance', ...years, 'relevance_detail']],
    ['agreement', '协议与挂牌', ['agreement_number', 'signed_date', 'valid_from', 'valid_to', 'specifies_profession',
      'specifies_capacity', 'specifies_guidance', 'uniform_plaque', 'plaque_matches']],
  ].map(([key, name, keys]) => [key, name, keys.filter(id => fields[id])]).filter(([, , keys]) => keys.length);
}

export function baseProfileGroups(fields) {
  return [
    ['profile', '基地资料', ['dep_id', 'base_name', 'base_category', 'base_level', 'declaration_year', 'visit_participants']],
    ['budget', '经费与立项', [...Object.keys(fields).filter(id => id.startsWith('budget_')), 'approved_amount', 'project_time']],
    ['teaching', '专业与课程', ['industry_cobuilt', 'service_profession_count', 'profession_text', 'service_courses', 'curriculum_in_plan', 'manager_name', 'manager_phone']],
    ['company', '合作单位', ['company_name', 'unit_type', 'enterprise_level', 'district', 'address', 'company_contact_name', 'company_contact_position', 'company_contact_phone']],
    ['training', '实习安排', ['teacher_count', 'external_teacher_count', 'planned_content', 'expected_student_visits', 'expected_student_days']],
    ...visitProfileGroups(fields),
    ['reception', '年度接纳人数'],
    ['state', '协议与状态', ['has_signboard', 'has_agreement', 'base_state', 'remark']],
    ['source', '系统记录'],
  ];
}

export function profileValue(value) {
  if (value && typeof value === 'object') return Object.values(value).join('、') || '—';
  return value == null || String(value).trim() === '' ? '—' : String(value);
}

export function receptionYears(years) {
  return [...new Set(['2023', '2024', '2025', '2026', ...years])].sort();
}

export function receptionFields(statistics = {}) {
  const sources = new Map();
  const fields = receptionYears(Object.keys(statistics)).map(year => {
    const stat = statistics[year];
    if (stat?.source) {
      if (!sources.has(stat.source)) sources.set(stat.source, []);
      sources.get(stat.source).push(year);
    }
    return { label: year + '年接纳人数', value: stat?.student_count == null ? '—' : stat.student_count + ' 人' };
  });
  if (sources.size) fields.push({
    label: '接纳人数来源', wide: true,
    value: [...sources].map(([source, years]) => source + '（' + years.join('、') + '）').join('，'),
  });
  return fields;
}

export function baseProfileSections(options, detail) {
  const fields = options.base_profile_fields;
  const profile = detail.profile;
  return baseProfileGroups(fields).map(([key, name, keys]) => {
    let items;
    if (key === 'reception') {
      items = receptionFields(detail.reception_stats);
    } else if (key === 'source') {
      items = Object.entries(options.base_profile_sources || {}).map(([id, label]) => ({ label, value: profileValue(detail.source?.[id]) }));
    } else {
      items = keys.filter(id => fields[id]).map(id => ({
        label: fields[id][0],
        value: profileValue(id === 'dep_id' ? detail.item.dep_name : profile[id]),
        wide: fields[id][1] === 'multiline',
      }));
    }
    return { key, name, items };
  }).filter(section => section.items.length);
}
