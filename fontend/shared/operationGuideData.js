import { shallowRef } from 'vue';

const guides = shallowRef(new Map());
let loading;

export function loadOperationGuides() {
  return loading ??= import('./operation-guides.json').then(({ default: entries }) => {
    guides.value = new Map(entries.map(entry => [entry.key, entry]));
  }).catch(() => { loading = null; });
}

export function findOperationGuide(module, panel = '', parentPanel = '') {
  if (!module) return null;
  loadOperationGuides();
  return (panel && guides.value.get(`${module}.${panel}`))
    || (parentPanel && guides.value.get(`${module}.${parentPanel}`))
    || guides.value.get(module)
    || null;
}

const mobileModules = {
  doc: 'doc',
  templateLib: 'templateLib',
  notebook: 'notebook',
  releaseNotes: 'releaseNotes',
  message: 'message',
  mine: 'profile',
  signature: 'profile.signature',
  expense: 'expenseManage',
  baseVisit: 'baseVisits',
  socialPractice: 'socialPractice',
  teachingPlanCenter: 'teachingPlanCenter',
};
const internshipPanels = { workbench: 'overview', apply: 'applications', changes: 'studentChanges', score: 'scores' };
const internshipSections = { sign: 'signIns', journal: 'journals', report: 'reports', safety: 'safetyLetters', delay: 'delays' };
const internshipLists = { archiveMaterials: 'documents' };

export function mobileOperationGuideContext({ tab, visitPanel = '', internshipPanel = '', internshipList = '', internshipSection = '', practicePanel = '' } = {}) {
  let key = mobileModules[tab] || '';
  if (tab === 'companyManage') {
    const panel = { issues: 'baseVisitIssues', decisions: 'baseVisitDecisions', records: 'baseVisitRecords' }[visitPanel];
    key = panel ? 'companyManage.' + panel : 'companyManage';
  } else if (tab === 'baseVisit' && visitPanel === 'records') {
    key = 'baseVisitRecords';
  } else if (tab === 'internship') {
    const panel = internshipPanel === 'submit'
      ? internshipSections[internshipSection]
      : ['review', 'manage'].includes(internshipPanel) ? internshipLists[internshipList] || internshipList : internshipPanels[internshipPanel];
    key = panel ? `internship.${panel}` : (internshipPanel === 'submit' && !internshipSection ? 'internship' : '');
  } else if (tab === 'practice') {
    key = practicePanel ? `practice.${practicePanel}` : '';
  }
  if (key) loadOperationGuides();
  const guide = guides.value.get(key);
  return guide ? { module: guide.module, panel: guide.panel } : { module: '', panel: '' };
}
