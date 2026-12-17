<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { ChevronDown, FileText, Plus, RefreshCw, Search } from '@lucide/vue';
import DirectiveEditor from './DirectiveEditor.vue';
import SearchableChoice from './SearchableChoice.vue';
import FilePreviewButton from './FilePreviewButton.vue';
import { previewFile } from '../filePreview';

const props = defineProps({ request: { type: Function, required: true } });
const data = ref({ departments: [], roles: [], modules: [], items: [] });
const busy = ref(false);
const error = ref('');
const notice = ref('');
const editing = ref(null);
const editorTitle = computed(() => editing.value?.id ? '编辑指示文件' : '添加指示文件');
const records = ref(null);
const manager = ref(null);
const search = ref('');
const moduleFilter = ref('');
const moduleSearch = ref('');
const status = ref('');
const moduleNames = computed(() => new Map(data.value.modules.map(item => [item.key, item.name])));
const roleNames = computed(() => new Map(data.value.roles.map(role => [role.id, role.name])));
const filterOptions = computed(() => data.value.modules
  .filter(item => item.name.toLowerCase().includes(moduleSearch.value.trim().toLowerCase()))
  .map(item => ({ value: item.key, label: item.name })));
const documents = computed(() => data.value.items.map(row => ({
  row,
  modules: row.modules.map(key => moduleNames.value.get(key) || '已停用模块'),
  roles: row.role_ids.map(id => roleNames.value.get(id) || '已停用角色'),
  scope: row.dep_id ? row.dep_name || '原学院已停用' : '全校',
})));
const matches = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return documents.value.filter(({ row, modules, roles, scope }) =>
    (!moduleFilter.value || row.modules.includes(moduleFilter.value))
    && (!keyword || [row.title, row.issuer, row.file_name, scope, ...modules, ...roles]
      .some(value => value?.toLowerCase().includes(keyword))));
});
const tabs = computed(() => [
  { key: '', name: '全部', count: matches.value.length },
  { key: 'published', name: '已发布', count: matches.value.filter(item => item.row.status === 'published').length },
  { key: 'withdrawn', name: '已撤下', count: matches.value.filter(item => item.row.status === 'withdrawn').length },
]);
const rows = computed(() => matches.value.filter(({ row }) => !status.value || row.status === status.value));
watch([search, moduleFilter, status], () => records.value?.scrollTo(0, 0));

function clearFilters() {
  search.value = moduleFilter.value = status.value = '';
}

async function load() {
  if (busy.value || editing.value) return;
  busy.value = true;
  error.value = '';
  try {
    data.value = await props.request('/directive/manage');
    if (!moduleNames.value.has(moduleFilter.value)) moduleFilter.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}

let editTrigger;
function edit(event, row = {}) {
  editTrigger = event.currentTarget;
  notice.value = error.value = '';
  editing.value = row;
  nextTick(() => manager.value.scrollIntoView({ block: 'start' }));
}

function cancel() {
  editing.value = null;
  error.value = '';
  nextTick(() => editTrigger.focus());
}

async function change(action, row) {
  if (busy.value) return;
  const save = action === 'save';
  const verb = { save: '发布', withdraw: '撤下', delete: '删除' }[action];
  if (!save && !window.confirm('确认' + verb + '「' + row.title + '」？对应模块将停止展示此文件。')) return;
  const body = new FormData();
  body.append('id', row.id);
  if (save) {
    body.append('title', row.title.trim());
    body.append('issuer', row.issuer.trim());
    body.append('dep_id', row.dep_id);
    row.modules.forEach(key => body.append('modules[]', key));
    row.role_ids.forEach(id => body.append('role_ids[]', id));
    if (row.file) body.append('file', row.file);
  }
  error.value = notice.value = '';
  busy.value = true;
  let savedId;
  try {
    const result = await props.request('/directive/' + action, { method: 'POST', body });
    editing.value = null;
    if (save) savedId = result.id;
    notice.value = '已' + verb + '「' + row.title + '」';
    window.dispatchEvent(new CustomEvent('practical:directives-changed'));
  } catch (e) {
    error.value = e.message;
    return;
  } finally {
    busy.value = false;
  }
  await load();
  if (savedId && !error.value) {
    if (!rows.value.some(item => item.row.id === savedId)) clearFilters();
    records.value?.scrollTo(0, 0);
    manager.value?.scrollIntoView({ block: 'start' });
  }
}

onMounted(load);
defineExpose({ load });
</script>

<template>
  <section ref="manager" class="directive-manager">
    <div v-show="!editing" class="library">
      <header class="tools">
        <label class="dir-search">
          <Search :size="16" />
          <input v-model="search" type="search" class="dir-input" aria-label="搜索指示文件" placeholder="搜索标题、发文单位、学院或角色">
        </label>
        <SearchableChoice v-model="moduleFilter" label="筛选适用模块" placeholder="全部模块"
          :options="filterOptions" :selected-label="moduleNames.get(moduleFilter)" @search="moduleSearch = $event" @close="moduleSearch = ''" />
        <button type="button" class="dir-button refresh" aria-label="刷新" title="刷新" :disabled="busy" @click="load"><RefreshCw :size="16" /></button>
        <button type="button" class="dir-button dir-primary" :disabled="busy || !data.departments.length" @click="edit($event)"><Plus :size="17" />添加文件</button>
      </header>
      <div class="status-tabs" role="group" aria-label="发布状态">
        <button v-for="tab in tabs" :key="tab.key" type="button" :aria-pressed="status === tab.key" @click="status = tab.key">
          {{ tab.name }}<span>{{ tab.count }}</span>
        </button>
        <button v-if="search || moduleFilter || status" type="button" class="reset" @click="clearFilters">重置</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div ref="records" class="records" :aria-busy="busy">
        <p v-if="busy && !data.items.length" class="empty">正在读取指示文件…</p>
        <p v-else-if="!error && !data.departments.length" class="empty">当前账号没有可维护的学院，请联系学校管理员设置组织范围。</p>
        <div v-else-if="!error && !rows.length" class="empty">
          <FileText :size="32" :stroke-width="1.5" />
          <template v-if="data.items.length">
            没有匹配的文件
            <button type="button" class="dir-button" @click="clearFilters">清除筛选</button>
          </template>
          <template v-else>
            <strong>暂无指示文件</strong>
            <span>点击「添加文件」，选择原件和发布对象。</span>
          </template>
        </div>
        <article v-for="{ row, modules, roles, scope } in rows" :key="row.id">
          <div class="record">
            <div class="record-title">
              <button class="title" type="button" @click="previewFile(row)"><FileText :size="17" />{{ row.title }}</button>
              <span class="badge" :class="{ published: row.status === 'published' }">{{ row.status === 'published' ? '已发布' : '已撤下' }}</span>
            </div>
            <div>{{ [scope, row.issuer, row.published_at.slice(0, 10), row.ext.toUpperCase()].filter(Boolean).join(' · ') }}</div>
            <details v-if="modules.length > 3 || roles.length > 3">
              <summary><ChevronDown :size="14" />{{ modules.length > 3 ? modules[0] + '等 ' + modules.length + ' 个模块' : modules.join('、') }} · {{ roles.length }} 个角色</summary>
              <div>适用模块　{{ modules.join('、') }}</div>
              <div>可见角色　{{ roles.join('、') }}</div>
            </details>
            <div v-else>{{ modules.join('、') }} · {{ roles.join('、') }}</div>
          </div>
          <div class="actions">
            <FilePreviewButton :file="row" />
            <button type="button" :disabled="busy" @click="edit($event, row)">{{ row.status === 'published' ? '编辑' : '编辑并发布' }}</button>
            <button v-if="row.status === 'published'" type="button" :disabled="busy" @click="change('withdraw', row)">撤下</button>
            <button type="button" class="danger" :disabled="busy" @click="change('delete', row)">删除</button>
          </div>
        </article>
      </div>
    </div>
    <template v-if="editing">
      <slot name="editor-heading" :title="editorTitle"><h2>{{ editorTitle }}</h2></slot>
      <DirectiveEditor v-model:error="error" :data="data" :row="editing" :busy="busy" @cancel="cancel" @save="change('save', $event)" />
    </template>
  </section>
</template>

<style scoped>
.directive-manager {
  --radius: var(--control-radius, var(--app-radius-sm, 6px));
  --panel-radius: var(--skin-card-radius, var(--app-radius-panel, 8px));
  --chip-radius: var(--skin-primary-radius, var(--radius));
  --action-ink: var(--primary-ink, var(--primary));
  --input-height: var(--app-touch-size, var(--control-height, 36px));
  --gutter: clamp(10px, 1.5cqi, 18px);
  min-height: 0; min-width: 0; display: flex; flex-direction: column;
  container-type: inline-size; color: var(--text); font-size: 14px; line-height: 1.45;
  overflow-wrap: anywhere; scroll-margin-top: calc(var(--app-header-height, 0px) + env(safe-area-inset-top) + 10px);
}
.module-content-panel > .directive-manager { container-type: size; }
:root[data-theme="dark"]:not([data-ui-style="classic"]) .mobile-shell .directive-manager {
  --danger: var(--ui-danger); --amber: var(--ui-warning); --amber-soft: var(--ui-warning-soft);
  --green: var(--ui-success); --green-soft: var(--ui-success-soft);
}
.directive-manager :deep(.dir-input::placeholder) { color: var(--muted); opacity: 1; }
.directive-manager :deep(.dir-button), .directive-manager :deep(.dir-input) {
  min-height: var(--input-height); border-radius: var(--radius); border: 1px solid var(--line-strong, var(--app-line-strong));
  background: var(--surface); color: var(--text); font: inherit; padding: 6px 10px;
}
.directive-manager :deep(.dir-button) {
  display: inline-flex; gap: 5px; align-items: center; justify-content: center; cursor: pointer;
  white-space: nowrap; font-weight: 500; padding: 5px 12px;
}
.directive-manager :deep(.dir-button:enabled:hover) { background: var(--surface-2); border-color: var(--primary); }
.directive-manager :deep(.dir-button.dir-primary) {
  border-color: var(--primary); background: var(--primary); color: var(--primary-contrast);
  border-radius: var(--skin-primary-radius, var(--radius));
}
.directive-manager :deep(.dir-primary:enabled:hover) { background: color-mix(in srgb, var(--primary) 90%, var(--text)); }
.directive-manager :deep(.dir-input) { width: 100%; min-width: 0; }
.directive-manager :deep(.dir-input:focus) { border-color: var(--primary); outline: 2px solid color-mix(in srgb, var(--primary) 22%, transparent); outline-offset: 1px; }
.directive-manager :deep(.dir-search) { position: relative; }
.directive-manager :deep(.dir-search > svg) { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; }
.directive-manager :deep(.dir-search .dir-input) { padding-left: 32px; }
.directive-manager :deep(.search-choice .search-choice-input) { min-height: var(--input-height); border-color: var(--line-strong, var(--app-line-strong)); }
.directive-manager :deep(button:disabled) { cursor: not-allowed; opacity: .55; }
.directive-manager h2 { margin: 0 0 10px; font-size: 17px; font-family: var(--skin-heading-font, inherit); }
.library {
  display: flex; flex-direction: column; flex: 1; min-height: 0; padding: var(--gutter) var(--gutter) 0;
  border-radius: var(--panel-radius); background: var(--skin-card, var(--surface));
}
.tools { display: grid; grid-template-columns: minmax(0, 1fr) minmax(140px, 24%) auto auto; gap: 8px; }
.tools .refresh { padding-inline: 10px; }
.status-tabs, .actions, article, .record-title, .title, summary, .status-tabs button { display: flex; align-items: center; }
.status-tabs { gap: 18px; margin-top: 6px; border-bottom: 1px solid var(--line); }
.status-tabs button, .title, .actions button {
  color: var(--muted); background: transparent; font: inherit; font-size: 13px; border: none; padding: 0; cursor: pointer;
}
.status-tabs button { gap: 6px; min-height: 38px; border-bottom: 2px solid transparent; }
.status-tabs button[aria-pressed=true] { border-color: var(--primary); color: var(--action-ink); font-weight: 600; }
.status-tabs .reset { margin-left: auto; color: var(--action-ink); }
.records { min-height: 0; overflow: auto; }
article { gap: 12px; padding: 11px 0; }
article + article { border-top: 1px solid var(--line); }
.record { min-width: 0; flex: 1; color: var(--muted); font-size: 13px; line-height: 1.6; }
.record-title { gap: 8px; margin-bottom: 3px; align-items: baseline; }
.title { gap: 6px; color: var(--text); font-size: 15px; font-weight: 600; line-height: 1.4; text-align: left; }
.title svg { flex: none; color: var(--action-ink); }
.badge { flex: none; border-radius: var(--radius); background: var(--surface-2); font-size: 12px; padding: 1px 6px; }
.badge.published { background: var(--green-soft); color: var(--green); }
summary { gap: 4px; width: fit-content; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
details[open] svg { transform: rotate(180deg); }
.actions button { padding: 4px 8px; min-height: var(--app-touch-size, 32px); color: var(--action-ink); border-radius: var(--radius); }
.actions button:hover:enabled { background: var(--primary-soft); }
.title:hover, .status-tabs button:hover, summary:hover { color: var(--action-ink); }
.actions .danger, [role=alert] { color: var(--danger); }
[role=status] { color: var(--green); }
.library p { font-size: 13px; margin: 8px 0 0; }
.empty { display: grid; justify-items: center; gap: 8px; color: var(--muted); text-align: center; padding: 42px 0; }
.empty strong { color: var(--text); font-size: 16px; }
@container (max-width: 600px) {
  .library { padding: 12px 12px 0; }
  .tools { grid-template-columns: minmax(0, 1fr) auto auto; }
  .tools .dir-search { grid-column: 1 / -1; }
  .status-tabs { gap: 12px; }
  .status-tabs button { gap: 3px; }
  article { display: block; padding: 12px 0 4px; }
  .record-title { justify-content: space-between; }
  .actions { justify-content: flex-end; gap: 4px; }
  .directive-manager :deep(.dir-input), .directive-manager :deep(.search-choice .search-choice-input) { font-size: 16px; }
}
</style>
