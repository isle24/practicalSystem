export const courseCategoryMaxLength = 80;

const creditPattern = /^\d{1,3}(?:\.\d{1,2})?$/;

export function newSocialCoursePlan(fromEducation = false) {
  return {
    title: '', code: '', education_course_key: null, organizer_dep_id: null,
    course_fields: {
      ...(fromEducation ? { education_source: null } : {}),
      course_category: '', total_credit: '',
    },
  };
}

export function socialCoursePlanErrors(form, mode, badCredit) {
  if (!mode) return { mode: '请选择录入方式' };

  const { course_fields: course } = form;
  const errors = {};
  const code = (form.code || '').trim();
  const title = (form.title || '').trim();
  const category = (course.course_category || '').trim();
  const credit = String(course.total_credit ?? '').trim();

  if (mode === 'education' && (!form.education_course_key || !code)) errors.code = '请选择教务课程';
  if (mode === 'manual' && !code) errors.code = '请填写课程代码';
  if (mode === 'manual' && !form.education_course_key && [...code].length > 50) errors.code = '课程代码最多 50 字';
  if (!title) errors.title = '请填写课程名称';
  else if ([...title].length > 200) errors.title = '课程名称最多 200 字';
  if (!category) errors.category = '请填写课程类别';
  else if ([...category].length > courseCategoryMaxLength) errors.category = '课程类别最多 80 字';
  if (!form.organizer_dep_id) errors.department = '请选择开课院系';
  if (badCredit || (credit && !creditPattern.test(credit))) errors.credit = '学分须在 0 至 999.99 之间，最多两位小数';
  else if (!credit) errors.credit = '请填写学分';
  return errors;
}
