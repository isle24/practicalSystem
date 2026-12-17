<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { Check, CircleAlert, CloudUpload, Eye, FileCheck2, LockKeyhole, Search, X } from '@lucide/vue';
import FormFieldLabel from './FormFieldLabel.vue';
import SearchableChoice from './SearchableChoice.vue';
import { previewFile } from '../filePreview';

const props = defineProps({
  row: { type: Object, required: true },
  data: { type: Object, required: true },
  busy: Boolean,
});
const emit = defineEmits(['save', 'cancel']);
const error = defineModel('error', { type: String, default: '' });
const { row, data } = props;
const editor = ref(null);
const picker = ref(null);
const dragging = ref(false);
const fileError = ref('');
const departmentSearch = ref('');
const moduleSearch = ref('');
const onlySelected = ref(false);
const defaultScope = data.departments.length === 1 || data.departments[0]?.dep_id === 0 ? data.departments[0].dep_id : null;
const form = reactive({
  id: row.id || 0, title: row.title || '', issuer: row.issuer || '', file: null,
  dep_id: row.id ? data.departments.find(dep => dep.dep_id === row.dep_id)?.dep_id : defaultScope,
  modules: (row.modules || []).filter(key => data.modules.some(item => item.key === key)),
  role_ids: [...(row.role_ids || [])],
});
const scope = computed(() => data.departments.find(dep => dep.dep_id === form.dep_id));
const departments = computed(() => data.departments
  .filter(dep => dep.dep_name.includes(departmentSearch.value.trim()))
  .map(dep => ({ value: dep.dep_id, label: dep.dep_name })));
const selected = computed(() => data.modules.filter(item => form.modules.includes(item.key)));
const shown = computed(() => (onlySelected.value ? selected.value : data.modules)
  .filter(item => item.name.toLowerCase().includes(moduleSearch.value.trim().toLowerCase())));
const allShownSelected = computed(() => shown.value.every(item => form.modules.includes(item.key)));
const allowed = computed(() => new Set(selected.value.flatMap(item => item.role_ids)));
watch(allowed, ids => {
  form.role_ids = form.role_ids.filter(id => ids.has(id));
  if (!form.modules.length) onlySelected.value = false;
}, { immediate: true });
const removedOptions = row.id && (row.modules.length !== form.modules.length || row.role_ids.length !== form.role_ids.length);
const uncovered = computed(() => selected.value.filter(item => !item.role_ids.some(id => form.role_ids.includes(id))));
const roleHint = computed(() => selected.value.length ? '带锁角色无所选模块权限' : '请先选择适用模块');
const problem = computed(() => {
  if (fileError.value) return fileError.value;
  if (!form.id && !form.file) return '请选择文件原件';
  if (!form.title.trim()) return '请填写文件标题';
  if (!scope.value) return '请选择发布范围';
  if (!form.modules.length) return '请选择适用模块';
  if (!form.role_ids.length) return '请选择可见角色';
  const missing = uncovered.value;
  if (missing.length) return '请为「' + missing[0].name + '」' + (missing.length > 1 ? '等 ' + missing.length + ' 个模块' : '') + '选择有权限的角色';
  return '';
});

function selectShown() {
  form.modules = [...new Set([...form.modules, ...shown.value.map(item => item.key)])];
}

function toggleSelected() {
  moduleSearch.value = '';
  onlySelected.value = !onlySelected.value;
}

const fileName = computed(() => form.file?.name || row.file_name);
const fileSize = computed(() => {
  const size = form.file?.size || row.size;
  return size >= 1024 * 1024 ? (size / 1024 / 1024).toFixed(2) + ' MB' : Math.ceil(size / 1024) + ' KB';
});
const titleFromFile = file => file?.name.replace(/\.[^.]+$/, '').slice(0, 180);

function setFile(file) {
  if (!form.title.trim() || form.title === titleFromFile(form.file)) form.title = titleFromFile(file) || row.title || '';
  form.file = file;
  fileError.value = error.value = '';
  editor.value.focus({ preventScroll: true });
}

function choose(files) {
  dragging.value = false;
  if (props.busy || !files?.length) return;
  error.value = '';
  const file = files[0];
  const doc = /\.(pdf|docx|xlsx)$/i.test(file.name);
  const limit = doc ? 30 : 10;
  if (files.length > 1) fileError.value = '每次只能选择一份原件';
  else if (!doc && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) fileError.value = '不支持此格式，请按上传区提示选择原件';
  else if (!file.size) fileError.value = '文件为空，请重新选择';
  else if (file.size > limit * 1024 * 1024) fileError.value = (doc ? '文档' : '图片') + '不能超过 ' + limit + ' MB';
  else setFile(file);
}

function paste(event) {
  const files = event.clipboardData?.files;
  if (!files?.length) return;
  event.preventDefault();
  choose(files);
}

function submit() {
  if (!props.busy && !problem.value) emit('save', form);
}

function handleEnter(event) {
  if (event.isComposing || event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    submit();
  } else if (event.target.tagName === 'INPUT') event.preventDefault();
}

onMounted(() => editor.value.focus({ preventScroll: true }));
</script>

<template>
  <form ref="editor" class="directive-editor" tabindex="-1" :aria-busy="busy"
    @paste="paste" @keydown.enter="handleEnter" @submit.prevent="submit" @input="error = ''">
    <fieldset :disabled="busy">
      <section class="document-pane">
        <div class="field">
          <div class="field-heading">
            <FormFieldLabel :required="!form.id">{{ form.id ? '替换原件' : '文件原件' }}</FormFieldLabel>
            <small v-if="form.id">不替换则保留原件</small>
          </div>
          <input ref="picker" type="file" hidden accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp,.gif"
            @change="choose($event.target.files); $event.target.value = ''">
          <div class="upload" :class="{ dragging, attached: fileName }" @dragover.prevent="dragging = !busy"
            @dragleave.self="dragging = false" @drop.prevent="choose($event.dataTransfer.files)">
            <button v-if="!fileName" type="button" class="pick" @click="picker.click()">
              <CloudUpload :size="28" :stroke-width="1.7" />
              <span><strong>选择文件</strong><span class="desktop-hint"> 或拖到这里</span></span>
              <small class="desktop-hint">也可按 Ctrl / ⌘ + V 粘贴文件或截图</small>
            </button>
            <template v-else>
              <FileCheck2 :size="25" />
              <strong class="filename" :title="fileName">{{ fileName }}</strong>
              <small>{{ form.file ? (form.id ? '待替换' : '已选择') : '现有原件' }} · {{ fileSize }}</small>
              <div class="file-actions">
                <button v-if="row.id" type="button" @click="previewFile(row)"><Eye :size="14" />预览原件</button>
                <button type="button" @click="picker.click()">{{ form.file ? '重新选择' : '替换文件' }}</button>
                <button v-if="form.file" class="remove" type="button" @click="setFile(null)">{{ form.id ? '取消替换' : '移除' }}</button>
              </div>
            </template>
          </div>
          <small class="formats"><span>PDF、DOCX、XLSX ≤ 30 MB</span><span>JPG、PNG、WebP、GIF ≤ 10 MB</span></small>
        </div>
        <label class="field">
          <span class="field-heading"><FormFieldLabel required>文件标题</FormFieldLabel><small>{{ form.title.length }} / 180</small></span>
          <input v-model="form.title" class="dir-input" required maxlength="180" placeholder="默认使用文件名，可修改">
        </label>
        <div class="fields">
          <label class="field">
            <span class="field-heading"><FormFieldLabel :required="false">发文单位</FormFieldLabel><small>{{ form.issuer.length }} / 100</small></span>
            <input v-model="form.issuer" class="dir-input" maxlength="100" title="最多 100 个字符" placeholder="如教务处">
          </label>
          <div class="field">
            <FormFieldLabel required>发布范围</FormFieldLabel>
            <SearchableChoice v-model="form.dep_id" label="发布范围" placeholder="选择学院" required :disabled="busy"
              :options="departments" :selected-label="scope?.dep_name" @search="departmentSearch = $event" @close="departmentSearch = ''" />
          </div>
        </div>
      </section>

      <section class="audience-pane">
        <p v-if="removedOptions" class="warning" role="status">已移除停用或无权限的模块和角色，请核对发布范围。</p>
        <div class="field-heading">
          <FormFieldLabel required>适用模块</FormFieldLabel>
          <button class="review" type="button" :aria-pressed="onlySelected" :disabled="!form.modules.length"
            @click="toggleSelected">{{ onlySelected ? '显示全部' : form.modules.length ? '只看已选' : '已选' }} {{ form.modules.length }} / {{ data.modules.length }}</button>
        </div>
        <div class="module-tools">
          <label class="dir-search">
            <Search :size="15" />
            <input v-model="moduleSearch" type="search" class="dir-input" aria-label="搜索适用模块" :placeholder="onlySelected ? '搜索已选模块' : '搜索模块'">
          </label>
          <button v-if="!onlySelected" type="button" :disabled="allShownSelected" @click="selectShown">{{ moduleSearch.trim() ? '全选结果' : '全选' }}</button>
          <button type="button" :disabled="!form.modules.length" @click="form.modules = []">清空已选</button>
        </div>
        <div class="choices modules" role="group" aria-label="适用模块">
          <label v-for="item in shown" :key="item.key" :class="{ missing: form.role_ids.length && uncovered.includes(item) }">
            <input v-model="form.modules" type="checkbox" :value="item.key">
            <Check v-if="form.modules.includes(item.key)" :size="13" />{{ item.name }}
          </label>
          <small v-if="!shown.length">没有匹配的模块</small>
        </div>
        <div class="field-heading role-heading">
          <FormFieldLabel required>可见角色</FormFieldLabel>
          <small>已选 {{ form.role_ids.length }} 个</small>
          <small v-if="allowed.size < data.roles.length" class="role-hint">{{ roleHint }}</small>
          <button type="button" :disabled="!allowed.size" @click="form.role_ids = form.role_ids.length === allowed.size ? [] : [...allowed]">
            {{ allowed.size && form.role_ids.length === allowed.size ? '清空角色' : '全选可用角色' }}
          </button>
        </div>
        <div class="choices roles" role="group" aria-label="可见角色">
          <label v-for="role in data.roles" :key="role.id" :title="!allowed.has(role.id) ? roleHint : undefined">
            <input v-model="form.role_ids" type="checkbox" :value="role.id" :disabled="!allowed.has(role.id)">
            <LockKeyhole v-if="!allowed.has(role.id)" :size="12" />
            <Check v-else-if="form.role_ids.includes(role.id)" :size="13" />{{ role.name }}
          </label>
        </div>
      </section>
    </fieldset>
    <footer class="app-action-bar is-sticky">
      <div v-if="error || fileError" class="feedback" role="alert">
        <CircleAlert :size="15" />{{ error || fileError }}
        <button v-if="fileError" type="button" aria-label="忽略本次文件选择" @click="fileError = ''"><X :size="16" /></button>
      </div>
      <div v-else class="feedback" role="status">
        <template v-if="problem">{{ problem }}</template>
        <template v-else>
          <Check :size="16" />
          <span>{{ scope.dep_name }} · <span>{{ form.modules.length }} 个模块</span> · <span>{{ form.role_ids.length }} 个角色</span></span>
        </template>
      </div>
      <div class="footer-actions">
        <button type="button" class="dir-button" :disabled="busy" @click="emit('cancel')">取消</button>
        <button type="submit" class="dir-button dir-primary" :disabled="busy || !!problem" title="Ctrl / ⌘ + Enter">
          {{ busy ? '发布中…' : form.id ? '保存并发布' : '发布文件' }}
        </button>
      </div>
    </footer>
  </form>
</template>

<style scoped>
.directive-editor {
  display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0;
  margin: 0 auto; width: min(100%, 1260px); outline: none;
}
.module-content-panel .directive-editor { max-height: 620px; }
fieldset {
  flex: 1; min-width: 0; min-height: 0; margin: 0; border: 0; padding: 0 0 var(--gutter);
  display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: var(--gutter);
  overflow: auto; scroll-padding: 12px;
}
.document-pane, .audience-pane {
  min-width: 0; display: flex; flex-direction: column; padding: var(--gutter);
  background: var(--skin-card, var(--surface)); border: 1px solid var(--line); border-radius: var(--panel-radius);
}
.document-pane { gap: clamp(12px, 1.6cqi, 20px); }
.document-pane > .field:first-child { flex: 1 0 auto; grid-template-rows: auto 1fr auto; }
.audience-pane { gap: 6px; }
.field, .fields { min-width: 0; display: grid; gap: 6px; align-content: start; }
.fields { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.field-heading, .module-tools, .feedback, .footer-actions, .file-actions, footer, button, .choices label {
  display: flex; align-items: center; gap: 6px;
}
.field-heading { justify-content: space-between; }
.field-heading, .field > .form-field-label { font-weight: 600; }
small { font-size: 12px; font-weight: 400; color: var(--muted); line-height: 1.5; }
button {
  border: none; padding: 3px 5px; min-height: 26px; font: inherit; font-size: 13px; font-weight: 500;
  color: var(--action-ink); background: transparent; border-radius: var(--radius); cursor: pointer; white-space: nowrap;
}
button:hover:enabled { background: var(--primary-soft); }
button:disabled { cursor: default; color: var(--muted); opacity: .65; }
svg { flex: none; }
.upload {
  min-width: 0; min-height: 120px; display: grid; border: 1.5px dashed color-mix(in srgb, var(--primary) 48%, var(--line));
  background: color-mix(in srgb, var(--primary) 5%, transparent); color: var(--action-ink); border-radius: var(--panel-radius);
}
.upload:has(.pick:hover), .upload.dragging { border-color: var(--primary); background: var(--primary-soft); }
.upload.dragging > * { pointer-events: none; }
.upload .pick, .upload.attached { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 10px; }
.upload .pick { gap: 6px; font-size: 14px; white-space: normal; border-radius: inherit; }
.pick span span { color: var(--text); font-weight: 400; }
.pick svg { margin-bottom: 2px; }
.upload.attached { border-style: solid; gap: 3px; }
.filename {
  max-width: 100%; color: var(--text); overflow-wrap: anywhere; line-height: 1.35;
  text-align: center; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
}
.file-actions { flex-wrap: wrap; justify-content: center; gap: 3px; }
.file-actions .remove, [role=alert] { color: var(--danger); }
.formats { display: flex; flex-wrap: wrap; gap: 0 10px; justify-content: space-between; }
.review { font-size: 12px; }
.review:enabled { background: var(--primary-soft); padding-inline: 9px; }
.module-tools { gap: 4px; }
.module-tools .dir-search { flex: 1; min-width: 0; }
.choices {
  display: flex; flex-wrap: wrap; align-content: flex-start; gap: 5px 6px;
  margin: -3px; padding: 3px; overflow-y: auto; scroll-padding: 4px;
}
.modules { flex: 1 0 104px; }
.roles { max-height: 122px; }
.choices label {
  position: relative; cursor: pointer; min-height: 29px; max-width: 100%; gap: 3px;
  border: 1px solid var(--line); border-radius: var(--chip-radius); background: var(--surface);
  padding: 3px 11px; color: var(--text); font-size: 13px; line-height: 1.4;
}
.choices svg { position: absolute; left: 4px; }
.choices label:has(svg) { padding-inline: 18px 4px; }
.choices input { position: absolute; width: 1px; height: 1px; opacity: 0; margin: 0; }
.choices label:has(:focus-visible) { outline: 2px solid var(--primary); outline-offset: 1px; }
.choices label:has(:enabled):hover { background: var(--primary-soft); border-color: var(--primary); }
.choices label:has(:checked), .choices label:has(:checked):hover {
  background: var(--primary); color: var(--primary-contrast); border-color: var(--primary);
}
.choices label:has(:disabled) { cursor: not-allowed; color: var(--muted); background: var(--surface-2); }
.choices label.missing:has(:checked) { background: var(--amber-soft); border-color: var(--amber); color: var(--amber); }
.role-heading { border-top: 1px solid var(--line); padding-top: 8px; margin-top: 2px; }
.role-hint { margin-left: 4px; }
.role-heading button { margin-left: auto; }
.warning { color: var(--amber); margin: 0; font-size: 13px; }
footer {
  flex: none; justify-content: space-between; padding: 10px 42px 10px var(--gutter);
  border: 1px solid var(--line); border-radius: var(--panel-radius); background: var(--skin-card, var(--surface));
}
.feedback { min-width: 0; font-size: 13px; line-height: 1.5; }
.feedback[role=status] { color: var(--muted); }
.feedback[role=status] svg { color: var(--green); }
.feedback span span { white-space: nowrap; }
.footer-actions { gap: 10px; }
.footer-actions button { padding-inline: 18px; }
@container (max-width: 880px) {
  .fields .field-heading small { display: none; }
  .role-heading { flex-wrap: wrap; }
  .role-hint { order: 1; flex-basis: 100%; margin: 0; }
}
@container (max-width: 760px) {
  .choices label { font-size: 12px; }
  .document-pane { gap: 10px; }
  .module-tools button { padding-inline: 3px; }
}
@container (min-width: 601px) and (max-height: 480px) {
  .document-pane { gap: 10px; }
  .upload { min-height: 104px; }
  .upload .pick, .upload.attached { padding: 6px; }
  .upload.attached > svg { display: none; }
  .choices label { min-height: 28px; }
  .role-heading { padding-top: 6px; gap: 3px 6px; }
  footer { padding-block: 8px; }
}
@container (min-width: 601px) and (max-height: 415px) {
  fieldset { padding-bottom: 6px; }
  .document-pane, .audience-pane { padding: 8px 10px; }
  .document-pane { gap: 6px; }
  .field, .audience-pane { gap: 4px; }
  .upload { min-height: 76px; }
  .upload .pick > svg { display: none; }
  .modules { flex-basis: 76px; }
  .roles { max-height: 76px; }
}
.mobile-shell footer {
  position: sticky; bottom: var(--app-tabbar-offset); z-index: 2; background: var(--surface);
  padding: 8px 10px; box-shadow: var(--app-shadow-sm);
}
@container (max-width: 600px) {
  fieldset { grid-template-columns: minmax(0, 1fr); align-content: start; padding: 0; }
  .modules { flex: none; max-height: clamp(126px, 20svh, 212px); }
  .roles { max-height: 164px; }
  .choices label { min-height: 36px; font-size: 13px; }
  .file-actions button, .module-tools button, .role-heading button { min-height: 36px; }
  .upload { min-height: 86px; }
  .desktop-hint { display: none; }
  footer { flex-wrap: wrap; gap: 5px; margin-top: 10px; padding: 8px 10px; }
  .feedback { flex: 1 1 110px; font-size: 12px; }
  .footer-actions { gap: 6px; margin-left: auto; }
  .footer-actions button { padding-inline: 10px; }
}
@container (max-width: 315px) {
  .fields { grid-template-columns: minmax(0, 1fr); }
  .role-heading small { display: none; }
  .module-tools { flex-wrap: wrap; }
  .module-tools .dir-search { flex-basis: 100%; }
}
</style>
