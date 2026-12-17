<template>
  <OperationDialog visible :title="title" dialog-class="module-access-dialog" :busy="saving"
    :resizable="false" :maximizable="false" @close="emit('close')">
    <template #title>
      <span class="access-title">
        分管模块 <span class="access-dot">·</span>
        <span class="access-name">{{ account.name || account.login_name }}</span>
        <span class="access-dot">/</span>
        <span class="access-role">{{ role.name }}</span>
      </span>
    </template>
    <div class="access-body" :inert="saving">
      <p v-if="loading" class="access-empty" role="status">正在读取组织范围与角色权限</p>
      <p v-else-if="!currentScope" class="access-empty" role="status">{{ message || '请先在「系统配置 / 组织范围」为该角色保存所属学院或专业。' }}</p>
      <template v-else>
        <div class="access-scope">
          <div class="access-field">
            <label for="module-access-scope">组织范围 <span title="必填">*</span></label>
            <el-select id="module-access-scope" v-model="scopeId" filterable aria-label="组织范围（必填）" aria-required="true"
              popper-class="module-access-options" @change="resetPanel">
              <el-option v-for="scope in scopes" :key="scope.organization_id" :value="scope.organization_id" :label="scopeName(scope)" />
            </el-select>
          </div>
          <div class="access-field">
            <span>未指定模块</span>
            <div class="access-policy" role="radiogroup" aria-label="未指定模块" aria-required="true">
              <label v-for="(label, mode) in policies" :key="mode">
                <input type="radio" name="access-policy" v-model="currentScope.mode" :value="mode" @change="checkReportSource" />
                <span>{{ label }}</span>
              </label>
            </div>
          </div>
        </div>

        <div ref="panel" class="access-panel" :class="{ restricted }">
          <div class="access-heading">
            <h3>选择分管模块 <span class="access-badge" aria-live="polite">已选 {{ assigned.length }} / {{ modules.length }}</span></h3>
            <div class="access-actions">
              <button type="button" :disabled="assigned.length === modules.length" @click="selectAll(true)">全选</button>
              <button type="button" :disabled="!assigned.length" @click="selectAll(false)">清空勾选</button>
            </div>
          </div>
          <div class="access-grid" role="group" aria-label="选择分管模块">
            <label v-for="item in modules" :key="item.key" class="access-card"
              :class="{ chosen: isSelected(item), unavailable: !!disabledReason(item) }" :title="disabledReason(item)">
              <input type="checkbox" :checked="isSelected(item)" :disabled="!!disabledReason(item)"
                :aria-label="item.name" @change="toggle(item, $event.target.checked)" />
              <span>{{ item.name }}</span>
              <small v-if="disabledReason(item)">{{ disabledReason(item) }}</small>
              <span class="access-tick"><Check v-if="isSelected(item)" :size="13" :stroke-width="3" /></span>
            </label>
          </div>
          <div v-if="denied.length" class="access-denied">
            单独禁用
            <button v-for="item in denied" :key="item.key" type="button" :aria-label="item.name + '恢复角色默认'"
              title="恢复角色默认" @click="toggle(item, false)">{{ item.name }} <X :size="13" /></button>
          </div>

          <div class="access-heading permission-heading">
            <h3>已分管模块权限</h3>
            <small v-if="assigned.length && assigned.length < modules.length" class="access-tip">
              {{ restricted ? '未勾选的模块不生效' : denied.length ? '其余未指定模块沿用角色默认' : '未勾选的模块沿用角色默认' }}
            </small>
          </div>
          <p v-if="!assigned.length" class="access-empty access-tip" role="status">
            {{ restricted ? '当前无生效模块，请勾选分管模块。' : denied.length ? '除单独禁用的模块外，其他模块沿用角色默认。' : '未勾选分管模块，全部沿用角色默认权限。' }}
          </p>
          <div v-else class="access-rows">
            <div v-for="item in assigned" :key="item.key" class="access-row">
              <div class="access-row-bar">
                <div class="access-caption">
                  <span>{{ item.name }}</span>
                  <small :class="{ inactive: !effective[item.key].length }">
                    {{ effective[item.key].length ? effective[item.key].length + ' 项权限' : inactiveReason(item) }}
                  </small>
                </div>
                <div class="access-adjust">
                  <label class="access-select">
                    <select :value="levelOf(item)" :aria-label="item.name + '权限档位'" @change="setLevel(item, $event.target.value)">
                      <option value="inherit">角色默认</option>
                      <option value="view" :disabled="!!item.viewReason">仅查看{{ item.viewReason ? '（' + item.viewReason + '）' : '' }}</option>
                      <option value="full" :disabled="!!item.fullReason">全部权限{{ item.fullReason ? '（' + item.fullReason + '）' : '' }}</option>
                      <option v-if="levelOf(item) === 'custom'" value="custom">自定义权限</option>
                      <option v-if="levelOf(item) === 'add'" value="add">额外授予</option>
                    </select>
                    <ChevronDown :size="14" />
                  </label>
                  <button class="access-expand" type="button" :aria-expanded="expanded.has(item.key)"
                    :aria-label="item.name + (expanded.has(item.key) ? '收起明细' : '权限明细')" :aria-controls="'detail-' + item.key"
                    @click="toggleDetails(item, $event.currentTarget)">
                    {{ expanded.has(item.key) ? '收起明细' : '权限明细' }} <ChevronDown :size="14" />
                  </button>
                </div>
              </div>
              <div v-if="expanded.has(item.key)" :id="'detail-' + item.key" class="access-detail">
                <div v-if="['custom', 'add'].includes(levelOf(item))" class="access-chips" role="group" :aria-label="item.name + '操作权限'">
                  <button v-for="permission in item.permissions" :key="permission.code" type="button"
                    :disabled="!!codeReason(item, permission)" :title="codeReason(item, permission)"
                    :aria-pressed="codeSelected(item, permission)" @click="toggleCode(item, permission)">
                    <Check v-if="codeSelected(item, permission)" :size="13" />{{ permission.name }}
                  </button>
                </div>
                <div v-else class="access-chips">
                  <span v-for="permission in effective[item.key]" :key="permission.code">{{ permission.name }}</span>
                </div>
                <div class="access-advanced">
                  <small v-if="levelOf(item) === 'custom'">必选对应的查看权限</small>
                  <small v-else-if="levelOf(item) === 'add'">保留默认权限，至少增授一项</small>
                  <small v-else-if="item.viewOnlyDisabled">{{ item.viewOnlyDisabled }}，无法单独设置仅查看</small>
                  <button v-if="levelOf(item) !== 'custom' && item.canCustomize" type="button" @click="setLevel(item, 'custom')">自定义权限</button>
                  <button v-if="levelOf(item) !== 'add' && item.canAdd" type="button" @click="setLevel(item, 'add')">额外授予</button>
                  <button v-if="!restricted" type="button" @click="setLevel(item, 'deny')">单独禁用</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="access-summary" role="status" :class="{ inactive: restricted && !assigned.length }">{{ summary }}</div>
      <div class="access-footer-actions">
        <button type="button" :disabled="saving" @click="emit('close')">取消</button>
        <button v-if="!currentScope && message" type="button" class="primary" :disabled="loading" @click="load">重新读取</button>
        <button v-else type="button" class="primary" :disabled="saving || loading || !currentScope" @click="save">
          {{ saving ? '正在保存…' : '保存全部范围' }}
        </button>
      </div>
    </template>
  </OperationDialog>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { Check, ChevronDown, X } from '@lucide/vue';
import { ElMessage } from 'element-plus';
import OperationDialog from './OperationDialog.vue';
import { fetchModuleAccess, saveModuleAccess } from '../api/system';
import { usePermissions } from '../composables/usePermissions';

const props = defineProps({ account: { type: Object, required: true }, role: { type: Object, required: true } });
const emit = defineEmits(['close']);
const { state, hasPermission } = usePermissions();
const title = computed(() => `分管模块 · ${props.account.name || props.account.login_name} / ${props.role.name}`);
const target = { account_id: props.account.id, role_id: props.role.id };
const policies = { inherit: '沿用角色默认', selected: '仅允许勾选模块' };
const modules = ref([]);
const scopes = ref([]);
const scopeId = ref(null);
const currentScope = computed(() => scopes.value.find(scope => scope.organization_id === scopeId.value));
const restricted = computed(() => currentScope.value?.mode === 'selected');
const panel = ref(null);
const expanded = ref(new Set());
const loading = ref(false);
const saving = ref(false);
const message = ref('');

function scopeName(scope) {
  return [scope.dep_name, scope.profession_name, scope.class_name, scope.company_name].filter(Boolean).join(' / ') || `范围 ${scope.organization_id}`;
}

function canGrant(code) {
  return state.context.role_type === 'super_admin' || hasPermission(code);
}

function expenseView(code) {
  return code.startsWith('expense:budget:') ? 'expense:budget:view' : 'expense:view';
}

function prepareModule(item) {
  const full = item.permissions.map(p => p.code);
  const view = full.filter(code => item.views.includes(code));
  const canCustomize = view.some(canGrant);
  const canAdd = item.permissions.some(p => !p.default && canGrant(p.code))
    && item.permissions.some(p => item.views.includes(p.code) && (p.default || canGrant(p.code)));
  const viewReason = item.viewOnlyDisabled || (view.every(canGrant) ? '' : '本人无权授予全部查看权限');
  const fullReason = !full.every(canGrant) ? '包含本人无权授予的权限'
    : item.key === 'expenseManage' && full.some(code => !view.includes(expenseView(code))) ? '缺少对应的查看权限' : '';
  return { ...item, full, view, canCustomize, canAdd, viewReason, fullReason };
}

function isSelected(item) {
  const rule = currentScope.value?.modules[item.key];
  return !!rule && rule.mode !== 'deny';
}

const assigned = computed(() => modules.value.filter(isSelected));
const denied = computed(() => restricted.value ? [] : modules.value.filter(item => currentScope.value?.modules[item.key]?.mode === 'deny'));
const summary = computed(() => {
  if (!currentScope.value) return '';
  const names = assigned.value.map(item => item.name);
  if (names.length) return `已分管 ${names.length} 个模块：${names.join('、')}`;
  if (restricted.value) return '未勾选任何模块，当前无生效模块';
  if (denied.value.length) return `已单独禁用 ${denied.value.length} 个模块，其余沿用角色默认`;
  return '未勾选特定模块，全部沿用角色默认';
});

const effective = computed(() => {
  const scope = currentScope.value;
  const result = {};
  if (!scope) return result;
  for (const item of modules.value) {
    const rule = scope.modules[item.key];
    const mode = rule?.mode || scope.mode;
    const granted = item.permissions.filter(p =>
      (['inherit', 'add'].includes(mode) && p.default) || (['custom', 'add'].includes(mode) && rule.codes.includes(p.code)));
    const views = granted.filter(p => item.views.includes(p.code)).map(p => p.code);
    result[item.key] = item.key === 'expenseManage'
      ? granted.filter(p => views.includes(expenseView(p.code)))
      : views.length ? granted : [];
  }
  if (!result.internship?.length && !result.practice?.length) result.stat = [];
  return result;
});

function inactiveReason(item) {
  if (item.key === 'stat' && !effective.value.internship?.length && !effective.value.practice?.length) return '需先开放实习或实训';
  return '0 项权限，暂不生效';
}

function disabledReason(item) {
  if (isSelected(item)) return '';
  if (!item.canCustomize && !item.permissions.some(p => p.default && item.view.includes(p.code))) return '无可授予权限';
  if (item.key === 'stat' && !effective.value.internship?.length && !effective.value.practice?.length) return '需先选实习或实训';
  return '';
}

function levelOf(item) {
  const rule = currentScope.value.modules[item.key];
  return rule.preset || rule.mode;
}

function toggle(item, checked) {
  if (checked) {
    currentScope.value.modules[item.key] = { mode: 'inherit', codes: [] };
  } else {
    delete currentScope.value.modules[item.key];
    expanded.value.delete(item.key);
  }
  if (['internship', 'practice'].includes(item.key)) checkReportSource();
}

function checkReportSource() {
  const rules = currentScope.value.modules;
  if (!rules.stat || rules.stat.mode === 'deny' || effective.value.internship?.length || effective.value.practice?.length) return;
  delete rules.stat;
  expanded.value.delete('stat');
  ElMessage.warning('统计报表需要实习管理或实验实训的查看权限，已取消勾选');
}

function selectAll(checked) {
  for (const item of modules.value) {
    if (checked && !isSelected(item) && !disabledReason(item)) {
      currentScope.value.modules[item.key] = { mode: 'inherit', codes: [] };
    } else if (!checked && isSelected(item)) {
      delete currentScope.value.modules[item.key];
    }
  }
  if (!checked) expanded.value.clear();
}

function setLevel(item, level) {
  const rules = currentScope.value.modules;
  if (level === 'view' || level === 'full') {
    rules[item.key] = { mode: 'custom', preset: level, codes: [...item[level]] };
  } else {
    const codes = level === 'custom' ? effective.value[item.key].map(p => p.code).filter(canGrant) : [];
    rules[item.key] = { mode: level, codes };
  }
  if (level === 'deny') expanded.value.delete(item.key);
  if (['internship', 'practice'].includes(item.key)) checkReportSource();
}

function codeSelected(item, permission) {
  const rule = currentScope.value.modules[item.key];
  return (rule.mode === 'add' && permission.default) || rule.codes.includes(permission.code);
}

function codeReason(item, permission) {
  if (levelOf(item) === 'add' && permission.default) return '已由角色默认授予';
  if (!canGrant(permission.code)) return '本人无权授予';
  if (item.view.includes(permission.code)) return '';
  const required = item.key === 'expenseManage' ? expenseView(permission.code) : item.view[0];
  return item.permissions.some(p => p.code === required && codeSelected(item, p)) ? '' : '请先勾选对应的查看权限';
}

function toggleCode(item, permission) {
  const rule = currentScope.value.modules[item.key];
  const code = permission.code;
  if (!rule.codes.includes(code)) rule.codes.push(code);
  else if (item.view.includes(code)) {
    rule.codes = rule.codes.filter(c => item.key === 'expenseManage' && expenseView(c) !== code);
  } else {
    rule.codes = rule.codes.filter(c => c !== code);
  }
  if (['internship', 'practice'].includes(item.key)) checkReportSource();
}

function resetPanel() {
  expanded.value.clear();
  if (panel.value) panel.value.scrollTop = 0;
}

async function toggleDetails(item, button) {
  if (expanded.value.delete(item.key)) return;
  expanded.value.add(item.key);
  await nextTick();
  button.closest('.access-row').scrollIntoView({ block: 'nearest' });
}

async function load() {
  loading.value = true;
  message.value = '';
  try {
    const data = await fetchModuleAccess(target);
    modules.value = data.modules.map(prepareModule);
    scopes.value = data.scopes.map(scope => ({ ...scope, modules: { ...scope.modules } }));
    for (const scope of scopes.value) {
      for (const item of modules.value) {
        const rule = scope.modules[item.key];
        if (rule?.mode !== 'custom') continue;
        const levels = rule.preset === 'full' ? ['full', 'view'] : ['view', 'full'];
        rule.preset = levels.find(level => !item[level + 'Reason'] && rule.codes.length === item[level].length
          && item[level].every(code => rule.codes.includes(code)));
      }
    }
    scopeId.value = scopes.value[0]?.organization_id;
  } catch (error) {
    message.value = error.message;
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (saving.value || !currentScope.value) return;
  for (const scope of scopes.value) {
    for (const item of modules.value) {
      const rule = scope.modules[item.key];
      if (!['custom', 'add'].includes(rule?.mode)) continue;
      const codes = new Set(rule.codes);
      if (rule.mode === 'add') {
        for (const perm of item.permissions) if (perm.default) codes.add(perm.code);
      }
      const view = item.key === 'expenseManage'
        ? rule.codes.every(code => codes.has(expenseView(code)))
        : item.views.some(code => codes.has(code));
      if (rule.codes.length && view && rule.codes.every(canGrant)) continue;
      scopeId.value = scope.organization_id;
      resetPanel();
      expanded.value.add(item.key);
      await nextTick();
      document.getElementById('detail-' + item.key)?.scrollIntoView({ block: 'nearest' });
      const reason = !rule.codes.every(canGrant) ? '包含本人无权授予的操作，请联系上级管理员'
        : rule.mode === 'add' && !rule.codes.length ? '请至少增授一项权限' : '请包含对应的查看权限';
      ElMessage.warning(`${scopeName(scope)} / ${item.name}，${reason}`);
      return;
    }
  }
  saving.value = true;
  try {
    const payload = scopes.value.map(({ organization_id, mode, modules }) => ({ organization_id, mode, modules }));
    await saveModuleAccess({ ...target, scopes: payload });
    ElMessage.success('已保存全部范围，相关用户下次登录或会话到期后生效');
    emit('close');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
:global(:root .operation-mask:has(> .operation-dialog.module-access-dialog)) {
  padding: 16px;
  background: rgb(2 6 23 / 47%);
  backdrop-filter: blur(7px);
}
@media (min-width: 736px) {
  :global(:root .operation-mask:has(> .module-access-dialog .access-panel)) {
    grid-template-rows: minmax(0, 1fr);
    align-items: start;
    padding-top: max(16px, (100dvh - var(--desktop-top-inset, 0px) - 560px) / 2);
  }
}
:global(:root .operation-dialog.operation-dialog-managed.module-access-dialog) {
  --access-muted: #a2b2c9;
  --access-line: rgb(148 163 184 / 17%);
  --access-control: rgb(30 41 59 / 85%);
  --access-link: #79b6ff;
  --access-amber: #f7ca85;
  color-scheme: dark;
  width: min(768px, calc(100vw - 32px));
  max-height: min(100%, 880px, calc(100dvh - var(--desktop-top-inset, 0px) - 32px));
  grid-template-rows: auto minmax(0, 1fr) auto;
  font-size: 14px;
  color: #edf3fc;
  border-radius: 17px;
  corner-shape: round;
  outline: none;
  border: 1px solid rgb(148 172 209 / 29%);
  background: rgb(15 23 42 / 91%);
  box-shadow: 0 24px 76px rgb(0 0 0 / 48%);
  backdrop-filter: blur(24px);
}
:global(.module-access-dialog *), .access-caption::before { corner-shape: round; }
:global(:root .operation-dialog.module-access-dialog > header),
:global(:root .operation-dialog.module-access-dialog > footer) {
  padding: 12px 20px;
  background: transparent;
  border-color: var(--access-line);
}
:global(:root .operation-dialog.module-access-dialog > header) {
  padding-bottom: 8px;
  border: 0;
}
:global(.module-access-dialog > header > strong) { min-width: 0; }
:global(:root .module-access-dialog > header .operation-dialog-close) { color: var(--access-muted); margin-right: -6px; }
:global(:root .module-access-dialog > header .operation-dialog-close:hover) { background: #28354c; color: white; }
:global(:root .operation-dialog.module-access-dialog > footer) { background: rgb(15 23 42 / 62%); }
.access-title, .access-scope, .access-field, .access-heading, .access-heading h3, .access-actions, .access-card,
.access-caption, .access-row-bar, .access-adjust, .access-expand, .access-advanced, .access-footer-actions,
.access-chips, .access-denied, .access-denied button, .access-chips button { display: flex; align-items: center; }
.access-body button, .access-footer-actions button, .access-select select {
  margin: 0;
  padding: 0;
  font: inherit;
  line-height: 1.4;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.access-body button:disabled, .access-footer-actions button:disabled { opacity: .52; cursor: not-allowed; }
.access-body button:focus-visible, .access-footer-actions button:focus-visible, .access-select select:focus-visible,
.access-card:has(input:focus-visible), .access-policy input:focus-visible + span {
  outline: 2px solid #91c7ff;
  outline-offset: 2px;
}
.access-title { gap: 9px; color: #f8fbff; font-weight: 600; font-size: 17px; white-space: nowrap; line-height: 26px; }
.access-name { font-size: 15px; font-weight: 500; color: #e2e8f0; overflow: hidden; text-overflow: ellipsis; }
.access-dot { color: #718099; font-size: 14px; font-weight: 400; }
.access-role, .access-badge {
  color: #9ac9ff;
  background: rgb(59 130 246 / 16%);
  border-radius: 5px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}
.access-role { border: 1px solid rgb(96 165 250 / 22%); }
.access-body { min-height: 0; display: flex; flex-direction: column; line-height: 1.5; }
.access-scope, .access-heading, .access-row-bar { justify-content: space-between; gap: 12px; }
.access-scope { flex: none; padding: 6px 20px 16px; border-bottom: 1px solid var(--access-line); }
.access-field { min-width: 0; color: #b1bfd3; font-size: 13px; white-space: nowrap; gap: 10px; }
.access-field:first-child { flex: 1; max-width: 320px; }
.access-field:first-child label span { color: #ff8f9f; }
.access-field :deep(.el-select) { --text: #eef4ff; --primary: #75aff8; min-width: 0; flex: 1; }
.access-field :deep(.el-select .el-select__wrapper) {
  border: 1px solid #37465f;
  background: var(--access-control);
  box-shadow: none;
  border-radius: 8px;
  min-height: 35px;
  padding: 4px 11px;
}
.access-field :deep(.el-select .el-select__wrapper.is-focused) { border-color: #75aff8; }
.access-field :deep(.el-select .el-select__selected-item),
.access-field :deep(.el-select .el-select__input) { color: #eef4ff; font-size: 14px; }
.access-field :deep(.el-select .el-select__input:focus) { outline: none; }
.access-field :deep(.el-select__caret) { color: var(--access-muted); }
:global(.el-popper.module-access-options) {
  --primary-ink: #93c5ff;
  --el-bg-color-overlay: #19263b;
  --el-border-color-light: #35445c;
  --el-text-color-regular: #dee8f8;
  --el-fill-color-light: #283a54;
  --el-color-primary: #8dc1ff;
  color-scheme: dark;
}
.access-policy { display: flex; padding: 3px; border-radius: 9px; background: #090f20; border: 1px solid #303e56; }
.access-policy label, .access-card { position: relative; cursor: pointer; }
.access-policy input, .access-card input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.access-policy span { display: block; padding: 5px 12px; line-height: 18px; border-radius: 6px; color: var(--access-muted); }
.access-policy label:hover span, .access-actions button:enabled:hover, .access-advanced button:hover { color: white; }
.access-policy input:checked + span { color: white; background: #2667da; }
.access-policy input[value="selected"]:checked + span { color: #ffda96; background: #47341f; }
.access-panel { min-height: 0; padding: 16px 20px 20px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #445371 transparent; }
.access-heading { margin-bottom: 10px; }
.access-heading h3 { margin: 0; gap: 10px; font-size: 14px; line-height: 22px; font-weight: 600; color: #d7e1f2; }
.access-badge { font-variant-numeric: tabular-nums; border-radius: 20px; }
.access-actions { color: var(--access-muted); gap: 15px; font-size: 13px; }
.access-actions button { padding-block: 4px; }
.access-actions button:first-child, .access-advanced button { color: var(--access-link); }
.access-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.access-card {
  justify-content: space-between;
  gap: 6px;
  min-height: 44px;
  padding: 9px 13px;
  border-radius: 11px;
  border: 1px solid rgb(148 163 184 / 12%);
  color: #c8d4e6;
  background: rgb(36 49 70 / 48%);
  font-size: 14px;
  font-weight: 400;
}
.access-card:not(.unavailable):hover { border-color: #536582; background: #243249; }
.access-card.chosen, .access-card.chosen:hover { border-color: #3975ca; background: rgb(51 126 246 / 18%); color: #f5f9ff; font-weight: 500; }
.access-card.chosen:hover { border-color: #6eabff; }
.access-card.unavailable { color: var(--access-muted); cursor: not-allowed; flex-wrap: wrap; }
.access-card small { font-size: 12px; font-weight: 400; }
.access-tick {
  width: 17px;
  height: 17px;
  display: grid;
  place-items: center;
  flex: none;
  color: white;
  border-radius: 5px;
  border: 1px solid #536680;
  background: #111b2e;
}
.chosen .access-tick { border-color: #4694ff; background: #3787f6; }
.permission-heading { margin-top: 22px; }
.access-tip, .access-caption small, .access-advanced, .access-denied { font-size: 12px; color: var(--access-muted); }
.restricted .access-tip, .access-caption small.inactive, .access-summary.inactive { color: var(--access-amber); }
.access-empty {
  margin: 0;
  text-align: center;
  padding: 26px 12px;
  color: var(--access-muted);
  line-height: 20px;
  font-size: 13px;
}
.access-panel .access-empty { border: 1px dashed #304059; border-radius: 11px; }
.access-rows { display: grid; gap: 8px; }
.access-row { background: rgb(34 48 70 / 58%); border: 1px solid var(--access-line); border-radius: 11px; padding: 10px 14px; }
.access-caption { min-width: 0; gap: 9px; font-size: 14px; font-weight: 500; color: #f0f5fc; }
.access-caption::before { content: ''; width: 7px; height: 7px; flex: none; border-radius: 50%; background: #64a6fc; }
.access-caption small { font-weight: 400; }
.access-adjust { gap: 12px; flex: none; font-size: 13px; }
.access-select { position: relative; }
.access-select select {
  width: 118px;
  appearance: none;
  height: 31px;
  padding: 0 26px 0 10px;
  border-radius: 7px;
  border: 1px solid #3b4a63;
  color: #e1ebfa;
  background: #101b30;
}
.access-select select:hover { border-color: #60789a; }
.access-select svg { position: absolute; right: 9px; top: 9px; pointer-events: none; color: var(--access-muted); }
.access-adjust .access-expand { gap: 4px; color: #adbed4; padding: 5px 3px; border-radius: 5px; }
.access-adjust .access-expand:hover, .access-expand[aria-expanded="true"] { color: var(--access-link); }
.access-expand[aria-expanded="true"] svg { transform: rotate(180deg); }
.access-detail { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--access-line); }
.access-denied, .access-advanced, .access-chips { flex-wrap: wrap; gap: 7px; }
.access-chips span, .access-chips button, .access-denied button {
  padding: 4px 8px;
  border: 1px solid var(--access-line);
  border-radius: 5px;
  font-size: 12px;
  background: #121d31;
  color: #c4d0e1;
  gap: 4px;
}
.access-chips button[aria-pressed="true"] { color: #b3d7ff; border-color: #396398; background: #1f3c61; }
.access-chips button:enabled:hover { border-color: #8dc1ff; }
.access-denied, .access-advanced { margin-top: 10px; }
.access-denied button { color: var(--access-amber); }
.access-advanced { gap: 12px; justify-content: flex-end; }
.access-advanced small { font: inherit; margin-right: auto; }
.access-summary { flex: 1; min-width: 0; color: #adbed4; font-size: 13px; line-height: 1.6; }
.access-footer-actions { flex: none; gap: 9px; }
.access-footer-actions button {
  padding: 7px 16px;
  background: var(--access-control);
  border: 1px solid #38455e;
  color: #d5deed;
  border-radius: 8px;
  font-size: 14px;
}
.access-footer-actions button:enabled:hover { background: #304058; color: white; }
.access-footer-actions button.primary { background: #2563df; border-color: #3778f3; color: white; font-weight: 500; }
.access-footer-actions button.primary:enabled:hover { background: #3476ed; }
@media (max-width: 735px) {
  .access-scope { flex-direction: column; align-items: stretch; gap: 10px; }
  .access-field:first-child { max-width: none; flex: auto; }
  .access-field > :first-child { min-width: 65px; }
  .access-policy { flex: 1; }
  .access-policy label { flex: 1; text-align: center; }
  .access-policy span { padding-inline: 4px; }
  .access-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .access-card:last-child:nth-child(odd) { grid-column: span 2; }
  .access-row-bar, .permission-heading { flex-wrap: wrap; gap: 5px; }
}
@media (max-width: 540px) {
  :global(:root .operation-dialog.operation-dialog-managed.module-access-dialog) { max-height: calc(100dvh - var(--desktop-top-inset, 0px) - 32px); }
  :global(:root .operation-dialog.module-access-dialog > header), :global(:root .operation-dialog.module-access-dialog > footer),
  .access-panel, .access-scope { padding-inline: 13px; }
  :global(:root .operation-dialog.module-access-dialog > footer) { flex-direction: column; align-items: stretch; gap: 8px; }
  .access-title { gap: 5px; font-size: 15px; }
  .access-role, .access-badge { padding-inline: 5px; }
  .access-card { padding-inline: 10px; }
  .access-grid { gap: 6px; }
  .access-actions, .access-heading, .access-heading h3 { gap: 7px; }
  .access-policy { font-size: 12px; }
  .access-adjust { width: 100%; justify-content: space-between; }
  .access-summary { max-height: 64px; overflow-y: auto; }
  .access-footer-actions { justify-content: flex-end; }
}
@media (max-width: 365px) {
  .access-field:last-child { flex-direction: column; gap: 4px; align-items: stretch; }
  .access-heading, .access-card { flex-wrap: wrap; }
}
@media (prefers-reduced-transparency: reduce) {
  :global(:root .operation-mask:has(> .operation-dialog.module-access-dialog)) { backdrop-filter: none; }
  :global(:root .operation-dialog.operation-dialog-managed.module-access-dialog) { background: #0f172a; backdrop-filter: none; }
}
</style>
