import { computed, inject, unref } from 'vue';

export const BUSINESS_RECORD_SESSION = Symbol('business-record-session');
export const BUSINESS_CARD_LIST = Symbol('business-card-list');

const internship = {
  baseCatalog: 'base', baseFlows: 'base', bases: 'base', baseApplications: 'baseApplication', baseUsage: 'baseUsage', mentors: 'mentor',
  plans: 'plan', arrangements: 'arrangement', arrangementChanges: 'arrangementChange', applications: 'application',
  pairs: 'pair', signIns: 'signIn', journals: 'journal', reports: 'report', delays: 'delay', scores: 'score',
  courseScores: 'courseScore', insurances: 'insurance', safetyLetters: 'safetyLetter', syllabuses: 'syllabus',
  guides: 'guide', implementationSheets: 'implementationSheet', teacherWorkReports: 'teacherWorkReport',
  inspections: 'inspection', studentChanges: 'studentChange',
};
const practice = {
  plans: 'plan', schedules: 'schedule', projects: 'project', syllabus: 'syllabus', lessonPlans: 'lessonPlan',
  gradeRules: 'gradeRule', scores: 'score', reflections: 'reflection', rooms: 'room', signIns: 'signIn',
  journals: 'journal', reports: 'report', archives: 'archive',
};
export function internshipResource(panel) { return internship[panel] ? 'internship.' + internship[panel] : ''; }
export function practiceResource(module, panel) { return ['lab','training','practice'].includes(module) && practice[panel] ? module + '.' + practice[panel] : ''; }

export function isSchoolWideAdminRole(role) {
  return role === 'super_admin' || role === 'school_admin';
}

export function useBusinessRecords(resource) {
  const session = inject(BUSINESS_RECORD_SESSION, null);
  const enabled = computed(() => Boolean(unref(resource)) && isSchoolWideAdminRole(unref(session?.role)));
  return { session, enabled };
}

export function businessRecordId(resource, row) {
  if (!row) return 0;
  if (resource === 'baseVisit.record' && row.can_delete === false) return 0;
  if (resource === 'favorite.item' && row.can_edit === false) return 0;
  if (resource === 'internship.archiveMaterial') return Number(row.material?.id) || 0;
  if (resource === 'file.item' && (row.status === 'deleted' || row.category === 'personal_signature')) return 0;
  if (resource === 'message.template' && row.is_system) return 0;
  const field = {
    'message.inbox': 'target_id', 'archive.department': 'dep_id', 'archive.grade': 'grade_id', 'archive.graduation_cohort': 'cohort_id',
    'archive.profession': 'profession_id', 'archive.class': 'class_id', 'archive.company': 'company_id',
    'internship.courseScore': 'manual_score_id', 'internship.enterpriseEvaluation': 'evaluation_id' }[resource] || 'id';
  return Number(row[field]) || 0;
}
