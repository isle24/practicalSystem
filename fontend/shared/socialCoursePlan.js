export const courseTextFields = {
  academic_year: { label: '学年', max: 50 },
  course_category: { label: '课程类别', max: 20 },
  semester: { label: '开课学期', max: 50 },
  practice_time: { label: '实习时间', max: 10000 },
  practice_location: { label: '实习地点', max: 10000 },
  remarks: { label: '备注', max: 100000 },
};

export const courseNumberFields = {
  total_credit: '总学分', practice_credit: '实习学分',
  total_hours: '总学时', practice_hours: '实习学时',
};

export function newSocialCoursePlan(options = {}, fromEducation = true) {
  return {
    title: '', code: '', education_course_key: null, organizer_dep_id: options.default_dep_id || null,
    course_fields: {
      ...(fromEducation ? { education_source: null } : {}),
      academic_year: '', course_category: '', semester: '', all_professions: options.course_all_professions_allowed === false ? false : null,
      grade_ids: [], profession_ids: [], teacher_ids: [],
      total_credit: '', practice_credit: '', total_hours: '', practice_hours: '',
      practice_time: '', practice_location: '', remarks: '',
    },
  };
}

export function socialCoursePlanError(form) {
  const course = form.course_fields;
  if ('education_source' in course) {
    if (!form.education_course_key || !form.code || !form.title) return '请从教务数据中选择课程代码和课程名称';
    if (!form.organizer_dep_id) return '请选择开课院系';
    if ([...(course.course_category || '')].length > 80) return '课程类别最多 80 字';
    const credit = course.total_credit;
    return credit != null && credit !== '' && !/^\d{1,3}(?:\.\d{1,2})?$/.test(String(credit)) ? '学分须在 0 至 999.99 之间，最多两位小数' : '';
  }
  if (!form.title?.trim()) return '请填写课程名称';
  if ([...form.title.trim()].length > 200 || (!form.education_course_key && [...(form.code || '').trim()].length > 50)) return '课程名称最多 200 字，课程代码最多 50 字';
  if (!form.organizer_dep_id) return '请选择开课院系';
  if (!course.grade_ids.length) return '请选择授课对象年级';
  if (typeof course.all_professions !== 'boolean') return '请选择所有专业或指定专业';
  if (!course.all_professions && !course.profession_ids.length) return '请选择至少一个授课对象专业';
  for (const [key, { label, max }] of Object.entries(courseTextFields)) {
    if ([...String(course[key] ?? '').trim()].length > max) return `${label}最多 ${max} 字`;
  }
  for (const [key, label] of Object.entries(courseNumberFields)) {
    const value = course[key];
    if (value == null || value === '') continue;
    if (key.endsWith('_hours') ? !/^[1-9]\d{0,2}$/.test(value) : !/^\d{1,3}(?:\.\d{1,2})?$/.test(value)) {
      return label + (key.endsWith('_hours') ? '须为 1 至 999 的整数' : '须在 0 至 999.99 之间，最多两位小数');
    }
  }
  return '';
}
