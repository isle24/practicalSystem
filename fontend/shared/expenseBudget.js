export const budgetTabs = [
  ['budget', '实践经费预算'], ['plan', '经费汇总'], ['college', '经费计划表'],
];
export const budgetDescriptions = {
  budget: '按自然年核对学院计算人数、在读人数与包干经费',
  subjects: '附件 2 · 实践经费使用方向、预算科目与报销依据',
  plan: '附件 3 · 按自然年查看各学院的课程经费汇总',
  college: '按自然年、学院核对预算并编制课程经费计划',
};
export const formatBudgetAmount = cents => (Number(cents) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inputBudgetAmount = cents => (Number(cents) / 100).toFixed(2);
export function budgetCents(value) {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}
export function subjectUnavailable(subject) {
  if (!Number(subject.enabled)) return '已停用';
  if (subject.operating_cost === '是（统筹列支）') return '由学校统筹列支';
  return subject.operating_cost === '是' ? '' : '不计入教学日常运行支出';
}
export const planStatus = { accept: '已通过', wait: '待审批', modify: '已退回', cancelled: '已撤回' };
