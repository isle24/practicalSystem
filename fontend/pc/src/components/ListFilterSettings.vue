<template>
  <section class="field-settings" v-loading="loading">
    <div class="settings-head">
      <h2>列表筛选配置</h2>
      <div class="settings-tools">
        <el-button v-if="draft && tab === 'rules'" :icon="Eye" @click="previewRaw = ''; previewValues = {}; preview = true">预览</el-button>
        <el-button type="primary" :loading="saving" :disabled="!draft" @click="save">保存配置</el-button>
      </div>
    </div>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <el-tabs v-if="draft" v-model="tab">
      <el-tab-pane label="字段规则" name="rules">
        <div class="settings-tools settings-target">
          <strong>配置范围</strong>
          <el-select v-model="target" filterable placeholder="选择列表（必填）" aria-label="配置范围" @change="onlySet = false; query = ''">
            <el-option v-for="item in lists" :key="item.list" :label="item.label" :value="item.list" />
          </el-select>
          <span>本列表配置优先，未配置的字段沿用通用规则或自动识别。新增业务列默认可筛选。</span>
        </div>
        <div class="settings-notice">
          <LockKeyhole :size="15" />学年、届次、学院、专业保留原有规则，先选学院再选专业。超出首行的常用字段置顶在「添加筛选」中。
        </div>
        <div class="settings-tools settings-find">
          <div class="field-tabs">
            <button type="button" :aria-pressed="!onlySet" @click="onlySet = false">全部字段 {{ fields.length }}</button>
            <button type="button" :aria-pressed="onlySet" @click="onlySet = true">已配置 {{ currentRules.length }}</button>
          </div>
          <el-button link type="primary" :disabled="!currentRules.length" @click="restore">恢复默认</el-button>
          <el-input v-model="query" :prefix-icon="Search" clearable placeholder="搜索字段名称" aria-label="搜索字段名称" />
        </div>
        <div class="settings-table">
          <table>
            <thead><tr><th>字段名称</th><th>筛选类型</th><th>绑定字典</th><th>显示方式</th><th>关键词搜索</th><th>规则来源</th></tr></thead>
            <tbody>
              <tr v-for="item in visible" :key="item.field">
                <td><span :title="item.field"><component :is="icons[item.type]" :size="15" />{{ item.label }}</span></td>
                <td>
                  <select :value="item.rule?.type || 'auto'" :aria-label="item.label + '筛选类型'" :disabled="item.native || item.placement === 'off'"
                    @change="update(item, 'type', $event.target.value)">
                    <option value="auto">自动 · {{ types[item.originalType] }}</option>
                    <option v-for="(label, key) in types" :key="key" :value="key">{{ label }}</option>
                  </select>
                </td>
                <td>
                  <select v-if="item.rule?.type === 'dictionary'" :value="item.rule.dictionary" :aria-label="item.label + '绑定字典（必填）'"
                    @change="update(item, 'dictionary', $event.target.value)">
                    <option value="" disabled>请选择字典（必填）</option>
                    <option v-for="d in draft.dictionaries" :key="d.name" :value="d.name">{{ d.name }}</option>
                  </select>
                  <span v-else class="muted">{{ item.type === 'dictionary' ? '沿用原选项' : '—' }}</span>
                </td>
                <td>
                  <select :value="item.placement" :aria-label="item.label + '显示方式'" @change="update(item, 'placement', $event.target.value)">
                    <option v-for="(label,key) in placements" :key="key" :value="key">{{ label }}</option>
                  </select>
                </td>
                <td>
                  <input type="checkbox" :checked="item.placement !== 'off' && item.searchable" :disabled="item.placement === 'off' || item.native"
                    :title="item.native ? '仅用于原有条件，无对应显示列' : ''" :aria-label="item.label + '关键词搜索'"
                    @change="update(item, 'searchable', $event.target.checked)" />
                </td>
                <td>
                  <span v-if="item.rule?.list === target" class="active-rule">
                    {{ target === '*' ? '通用规则' : '本列表' }}
                    <button type="button" :title="'恢复' + item.label + '默认设置'" @click="removeRule(item)"><RotateCcw :size="14" /></button>
                  </span>
                  <span v-else class="muted">{{ item.rule ? '通用规则' : item.native ? '原有条件' : '自动识别' }}</span>
                </td>
              </tr>
              <tr v-if="!visible.length"><td colspan="6">{{ query ? '没有匹配的字段' : '当前范围没有单独配置的字段' }}</td></tr>
            </tbody>
          </table>
        </div>
        <p>「常用」直接显示在搜索栏，「按需添加」可从下拉或表头选择，「关闭」从筛选和关键词搜索中移除。仅有筛选入口、没有对应显示列的条件保留原取值方式。</p>
        <OperationDialog v-if="preview" visible title="筛选预览" @close="preview = false">
          <div class="field-preview">
            <strong>{{ currentLabel }}</strong>
            <p>预览使用当前草稿，修改不会影响现有列表。</p>
            <ListFilterBar :fields="fields.filter(c => c.placement !== 'off')" :rows="[]" :values="previewValues" :raw="previewRaw"
              @native="(key, value) => previewValues[key] = value" @apply="v => previewRaw = v" @reset="previewValues = {}; previewRaw = ''" />
          </div>
        </OperationDialog>
      </el-tab-pane>
      <el-tab-pane label="筛选字典" name="dict">
        <div class="settings-head">
          <p>名称、存储值和显示名称均必填。存储值需与列表原值一致，每个字典最多 100 项。</p>
          <el-button @click="createDictionary">新建字典</el-button>
        </div>
        <div v-for="(dict, index) in draft.dictionaries" :key="index" class="dictionary-block">
          <div class="settings-head">
            <el-input :model-value="dict.name" maxlength="160" placeholder="字典名称" aria-label="字典名称" @change="rename(dict, $event)" />
            <el-button :disabled="dict.options.length >= 100" @click="dict.options.push({ value: '', label: '' })">添加选项</el-button>
            <el-button link type="danger" @click="removeDictionary(dict, index)">移除字典</el-button>
          </div>
          <div v-for="(item, i) in dict.options" :key="i" class="settings-grid option">
            <el-input v-model="item.value" maxlength="160" placeholder="存储值，如 enabled" aria-label="存储值" />
            <el-input v-model="item.label" maxlength="160" placeholder="显示名称，如 启用" aria-label="显示名称" />
            <el-button link type="danger" :disabled="dict.options.length === 1" @click="dict.options.splice(i, 1)">移除</el-button>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox, ElTabs, ElTabPane } from 'element-plus';
import { CalendarDays, Eye, Hash, ListChecks, LockKeyhole, RotateCcw, Search, Type } from '@lucide/vue';
import { configuredFields, filterColumns, placements, types, useTableFilters } from '../utils/tableFilters';
import { socialPracticeLists } from '../utils/socialPracticeLists';
import { participantCourseFilters } from '../../../shared/socialPracticeList';
import ListFilterBar from './ListFilterBar.vue';
import OperationDialog from './OperationDialog.vue';

const props = defineProps({ catalog: { type: Array, default: () => [] } });
const store = useTableFilters();
const target = ref('companyManage:baseFlows');
const tab = ref('rules');
const draft = ref(null);
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const query = ref('');
const onlySet = ref(false);
const preview = ref(false);
const previewRaw = ref('');
const previewValues = ref({});
const icons = { text: Type, number: Hash, dictionary: ListChecks, date: CalendarDays };
const lists = computed(() => {
  const values = new Map([['*', { list: '*', label: '通用规则（所有列表同名字段）' }], ...store.catalog]);
  for (const r of draft.value.rules) if (!values.has(r.list)) values.set(r.list, { list: r.list, label: r.listLabel, fields: [] });
  return [...values.values()];
});
const currentLabel = computed(() => lists.value.find(l => l.list === target.value)?.label);
const currentRules = computed(() => draft.value.rules.filter(rule => rule.list === target.value));
const fields = computed(() => {
  const source = target.value === '*' ? [...store.catalog.values()].flatMap(item => item.fields) : store.catalog.get(target.value)?.fields || [];
  const all = new Map();
  for (const f of source) {
    if (all.has(f.field) && !all.get(f.field).native) continue;
    all.set(f.field, { ...f, options: f.options || [], originalType: f.type });
  }
  for (const r of currentRules.value) {
    if (!all.has(r.field)) all.set(r.field, { field: r.field, label: r.label, type: 'text', originalType: 'text', options: [], placement: 'extra' });
  }
  return configuredFields([...all.values()], target.value, draft.value);
});
const visible = computed(() => fields.value.filter(c => (!onlySet.value || c.rule?.list === target.value)
  && (c.label + c.field).toLowerCase().includes(query.value.trim().toLowerCase())));
function update(item, key, value) {
  let rule = currentRules.value.find(r => r.field === item.field);
  if (!rule) {
    rule = { list: target.value, listLabel: currentLabel.value, field: item.field, label: item.label,
      type: item.rule?.type || 'auto', dictionary: item.rule?.dictionary || '', placement: item.placement, searchable: item.searchable };
    draft.value.rules.push(rule);
  }
  rule[key] = value;
  if (key === 'type') rule.dictionary = value === 'dictionary' ? (draft.value.dictionaries.find(d => d.name === item.label)?.name || '') : '';
}
function removeRule(item) {
  draft.value.rules = draft.value.rules.filter(r => r.list !== target.value || r.field !== item.field);
}
async function restore() {
  const ok = await ElMessageBox.confirm('清除「' + currentLabel.value + '」的单独配置，保留字典和其他范围。保存后生效。', '恢复默认',
    { confirmButtonText: '恢复默认', cancelButtonText: '取消' }).catch(() => false);
  if (!ok) return;
  draft.value.rules = draft.value.rules.filter(r => r.list !== target.value);
  onlySet.value = false;
}
function createDictionary() {
  draft.value.dictionaries.unshift({ name: '', options: [{ value: '', label: '' }] });
}
function rename(dict, value) {
  const old = dict.name;
  dict.name = value.trim();
  if (old) for (const rule of draft.value.rules) if (rule.dictionary === old) rule.dictionary = dict.name;
}
function removeDictionary(dict, index) {
  if (dict.name && draft.value.rules.some(r => r.type === 'dictionary' && r.dictionary === dict.name)) {
    ElMessage.warning('请先解除该字典的字段绑定');
    return;
  }
  draft.value.dictionaries.splice(index, 1);
}
onMounted(async () => {
  try { draft.value = JSON.parse(JSON.stringify(await store.load())); }
  catch (e) { error.value = e.message; return; }
  finally { loading.value = false; }
  for (const item of props.catalog) {
    const columns = item.profile ? [...item.columns, ...store.baseColumns.value] : item.columns;
    store.register(item.list, filterColumns(columns, item.filters), item.label);
  }
  const social = socialPracticeLists();
  for (const [key, item] of Object.entries({ ...social, distributed: { ...social.centralized, title: '分散项目' } })) {
    const participant = item.resource === 'participant';
    store.register('socialPractice:' + key + (participant ? '-guides' : ''), filterColumns(item.columns,
      participant ? participantCourseFilters : []), '社会实践 / ' + item.title);
  }
});
async function save() {
  saving.value = true;
  error.value = '';
  try {
    const value = JSON.parse(JSON.stringify(draft.value, (_, v) => typeof v === 'string' ? v.trim() : v));
    await store.save(value);
    ElMessage.success('列表筛选配置已保存');
    draft.value = value;
  } catch (e) { error.value = e.message; }
  finally { saving.value = false; }
}
</script>


<style scoped>
.field-settings { height: 100%; min-height: 0; min-width: 0; display: flex; flex-direction: column; gap: 10px; color: var(--text); background: var(--surface); padding: 16px 20px; overflow: auto; }
.field-settings h2 { margin: 0; font-size: 20px; font-weight: 600; }
.field-settings :deep(.el-tabs),.field-settings :deep(.el-tabs__content) { min-height: 0; display: flex; flex: 1; flex-direction: column; }
.field-settings :deep(.el-tab-pane) { min-height: 0; overflow: auto; }
.field-settings :deep(.el-tabs__item) { font-size: 14px; }
.settings-head,.settings-tools,.field-tabs,.settings-notice,.settings-table td span { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.settings-head { justify-content: space-between; }
.settings-tools :deep(.el-button + .el-button) { margin-left: 0; }
.settings-target .el-select { width: min(300px,100%); }
.settings-target span,.settings-notice,.field-settings p,.muted { color: var(--muted,#627087); font-size: 13px; line-height: 1.65; }
.settings-notice { background: color-mix(in srgb, var(--primary) 5%,transparent); padding: 10px 14px; border-radius: 7px; margin: 14px 0 18px; }
.settings-find { margin-bottom: 12px; }
.settings-find .el-input { width: 210px; margin-left: auto; }
.field-tabs { background: color-mix(in srgb,var(--muted) 9%,transparent); padding: 3px; border-radius: 7px; gap: 2px; }
.active-rule button { display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; font: inherit; color: inherit; padding: 0; cursor: pointer; }
.field-tabs button { cursor: pointer; background: none; height: 29px; padding: 0 12px; border: 1px solid transparent; color: var(--muted); border-radius: 5px; font-size: 13px; }
.field-tabs button[aria-pressed=true] { background: var(--surface,#fff); border-color: var(--line); color: var(--text); font-weight: 550; }
.settings-table { border: 1px solid var(--line); overflow: auto; border-radius: 8px; max-height: max(300px,55vh); }
.settings-table table { width: 100%; min-width: 785px; border-spacing: 0; border-collapse: separate; text-align: left; font-size: 14px; }
.settings-table :is(td,th) { padding: 8px 12px; border-bottom: 1px solid var(--line); }
.settings-table th { position: sticky; top: 0; z-index: 1; background: var(--el-fill-color-light,#f5f7fa); font-size: 13px; height: 40px; font-weight: 550; color: var(--muted); }
.settings-table td { height: 50px; }
.settings-table tr:last-child td { border-bottom: 0; }
.settings-table tr:hover td { background: color-mix(in srgb,var(--primary) 3%,transparent); }
.settings-table :is(th,td):nth-child(5) { text-align: center; width: 110px; }
.settings-table td:first-child span { flex-wrap: nowrap; }
.settings-table td svg { color: var(--muted); flex: none; }
.settings-table select { width: 100%; max-width: 195px; min-width: 115px; height: 32px; border: 1px solid var(--line); border-radius: 6px; color: inherit; background: var(--surface,#fff); font-size: 13px; padding: 0 6px; }
.settings-table select:disabled { color: var(--muted); }
.settings-table input[type=checkbox] { width: 16px; height: 16px; accent-color: var(--primary); cursor: pointer; }
.active-rule { color: var(--primary); font-size: 13px; }
.field-preview { min-height: 250px; padding: 18px; }
.field-settings p,.field-preview p { margin: 10px 0; font-size: 13px; color: var(--muted); }
.settings-head :is(.el-input,.el-select) { max-width: 360px; }
.settings-grid.option { display: grid; grid-template-columns: 1fr 1fr auto; align-items: center; gap: 10px; margin-top: 10px; }
.dictionary-block { border-top: 1px solid var(--line,#dbe2eb); margin-top: 14px; padding: 14px 0; }
</style>
