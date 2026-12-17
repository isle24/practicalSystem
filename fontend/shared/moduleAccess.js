const permissionModules = {
  internship: 'internship',
  practice: 'practice',
  social_practice: 'socialPractice',
  expense: 'expenseManage',
  teaching_plan: 'teachingPlanCenter',
  stat: 'stat',
};

export function hasModulePermission(context, permissionSet, code, moduleKey) {
  if (!code) return true;
  if (context.module_access) {
    const key = moduleKey || (code === 'config:user' ? 'userManage'
      : code.startsWith('edu:data:') ? 'eduData' : permissionModules[code.split(':')[0]]);
    if (key) return context.module_access[key]?.includes(code) || false;
  }
  return permissionSet.has(code);
}

export function scopeIdsForModule(context, moduleKey, field, fallback) {
  const scopes = context.module_scopes?.[moduleKey];
  const ids = (scopes ?? context.organization_scopes ?? []).map(scope => scope[field]);
  if (!scopes) {
    const filter = fallback?.[field];
    ids.push(...(Array.isArray(filter) ? filter : [filter]));
  }
  return [...new Set(ids.filter(id => id != null && id !== '').map(String))];
}
