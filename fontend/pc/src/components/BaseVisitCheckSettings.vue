<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/vue';
import OperationDialog from './OperationDialog.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { visits } from '../api/baseVisits';
import '../../../shared/components/base-visit/visit.css';

const emit = defineEmits(['close']);
const versions = shallowRef([]), selected = ref(0), draft = ref(null), note = ref('');
const loading = ref(false), saving = ref(false), error = ref(''), message = ref(''), body = ref(null);
const controller = new AbortController();
const latest = computed(() => versions.value[0]);
const version = computed(() => versions.value[selected.value]);
const checks = computed(() => draft.value || version.value?.checks || []);
const pointCount = computed(() => checks.value.reduce((sum, item) => sum + item.points.length, 0));
const criticalGroups = computed(() => checks.value.filter(item => item.points.some(point => point.critical)).length);
const normalize = items => items.map(item => ({
  name: item.name.trim(), points: item.points.map(point => ({ text: point.text.trim(), critical: point.critical })),
}));
const differsFrom = entry => JSON.stringify(normalize(draft.value)) !== JSON.stringify(normalize(entry.checks));
const changed = computed(() => draft.value && differsFrom(latest.value));
const problem = computed(() => {
  if (!draft.value) return '';
  const names = new Set();
  for (const [i, item] of normalize(draft.value).entries()) {
    if (!item.name) return '请填写第 ' + (i + 1) + ' 个达标项名称';
    if (names.has(item.name)) return '第 ' + (i + 1) + ' 个达标项名称重复';
    names.add(item.name);
    const texts = new Set();
    for (const [j, point] of item.points.entries()) {
      if (!point.text) return '请填写「' + item.name + '」第 ' + (j + 1) + ' 条检查要点';
      if (texts.has(point.text)) return '「' + item.name + '」第 ' + (j + 1) + ' 条检查要点重复';
      texts.add(point.text);
    }
  }
  return '';
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const data = await visits.get('check-versions', {}, controller.signal);
    if (!controller.signal.aborted) versions.value = data.versions;
  } catch (e) { if (!controller.signal.aborted) error.value = e.message; }
  finally { loading.value = false; }
}
function select(index) {
  selected.value = index;
  error.value = message.value = note.value = '';
  draft.value = null;
  if (body.value) body.value.scrollTop = 0;
}
function edit() {
  draft.value = normalize(version.value.checks);
  message.value = '';
  body.value.scrollTop = 0;
}
function leave(close) {
  if (saving.value) return;
  if (draft.value && (differsFrom(version.value) || note.value.trim()) && !window.confirm('尚未发布，确定放弃本次编辑？')) return;
  if (close) emit('close');
  else select(selected.value);
}
function move(list, i, direction) {
  const [row] = list.splice(i, 1);
  list.splice(i + direction, 0, row);
}
async function add(item) {
  const point = { text: '', critical: false };
  if (item) item.points.push(point);
  else draft.value.push({ name: '', points: [point] });
  await nextTick();
  const groups = body.value.querySelectorAll('.edit-group');
  const group = groups[item ? draft.value.indexOf(item) : groups.length - 1];
  group.querySelector(item ? '.edit-point:last-child input' : '.edit-name input')?.focus();
}
function remove(list, index, name) {
  if (name && !window.confirm('确定从新版本移除「' + name + '」？已发布版本不受影响。')) return;
  list.splice(index, 1);
}
async function publish() {
  if (saving.value || !changed.value || problem.value) return;
  if (!window.confirm('确定发布检查表 V' + (latest.value.version + 1) + '？本校后续核验立即使用新版，已保存的核验保留原版。')) return;
  saving.value = true;
  error.value = '';
  try {
    const data = await visits.post('publish-checks', {
      base_version: latest.value.version, checks: normalize(draft.value), note: note.value.trim(),
    });
    if (controller.signal.aborted) return;
    versions.value = data.versions;
    select(0);
    message.value = '检查表 V' + latest.value.version + ' 已发布';
  } catch (e) { error.value = e.message; }
  finally { saving.value = false; }
}
onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <OperationDialog visible title="检查项目设置" dialog-class="visit-sheet" :busy="saving" @close="leave(true)">
    <div class="visit-ui settings" :inert="saving" @input="error = ''">
      <div v-if="loading" class="loading" role="status">正在读取检查项目…</div>
      <template v-else-if="version">
        <aside>
          <h3>版本记录</h3>
          <button v-for="(entry, i) in versions" :key="entry.version" type="button" :disabled="Boolean(draft)"
            :aria-pressed="i === selected" class="version" @click="select(i)">
            <strong>V{{ entry.version }} <span v-if="i === 0">当前生效</span></strong>
            <small>{{ entry.publisher || '账号 ' + entry.published_by }}</small>
            <small v-if="entry.published_at">{{ entry.published_at }}</small>
          </button>
        </aside>
        <div ref="body" class="content">
          <div class="heading">
            <h3>{{ draft ? '编辑新版 · 基于 V' + version.version : '走访检查记录表 V' + version.version }}</h3>
            <small>{{ checks.length }} 个达标项 · {{ pointCount }} 条检查要点</small>
          </div>
          <template v-if="!draft">
            <p v-if="version.note" class="note">{{ version.note }}</p>
            <p class="visit-help">已发布的版本只读。修改后发布为新版本，已保存的核验仍按原版本显示。</p>
          </template>
          <template v-else>
            <label class="visit-field">
              <FormFieldLabel :required="false" help="最多 240 字">版本说明</FormFieldLabel>
              <input v-model="note" class="visit-input" maxlength="240" placeholder="填写本次调整内容或依据">
            </label>
            <p class="visit-help">达标项名称、检查要点均必填。最多 30 个达标项，名称不超过 80 字。每项设 1 至 30 条要点，每条不超过 300 字。勾选「关键」可将要点加粗。</p>
          </template>
          <p class="visit-help">漏勾任一关键要点，该项不达标。仅普通要点未勾全为待整改。至少 {{ version.fail_threshold }} 项不达标，基地总体不达标。</p>
          <p v-if="draft && criticalGroups < version.fail_threshold" class="visit-help danger">仅 {{ criticalGroups }} 个达标项含关键要点，总体结论将无法判为不达标。</p>
          <template v-if="!draft">
            <section v-for="(item, i) in checks" :key="i" class="read-group">
              <strong>{{ i + 1 }}. {{ item.name }}</strong>
              <ul>
                <li v-for="(point, j) in item.points" :key="j">
                  <strong v-if="point.critical">{{ point.text }}</strong><template v-else>{{ point.text }}</template>
                </li>
              </ul>
            </section>
          </template>
          <template v-else>
            <section v-for="(item, i) in checks" :key="i" class="edit-group">
              <div class="edit-name">
                <strong>{{ i + 1 }}.</strong>
                <input v-model="item.name" class="visit-input" required maxlength="80" :aria-label="'达标项 ' + (i + 1) + ' 名称'" placeholder="达标项名称">
                <div class="tools">
                  <button type="button" title="上移达标项" :disabled="!i" @click="move(checks, i, -1)"><ArrowUp /></button>
                  <button type="button" title="下移达标项" :disabled="i === checks.length - 1" @click="move(checks, i, 1)"><ArrowDown /></button>
                  <button type="button" title="移除达标项及其要点" :disabled="checks.length === 1" @click="remove(checks, i, item.name)"><Trash2 /></button>
                </div>
              </div>
              <div class="edit-points">
                <div v-for="(point, j) in item.points" :key="j" class="edit-point">
                  <input v-model="point.text" class="visit-input" :class="{ bold: point.critical }" required maxlength="300"
                    :aria-label="item.name + ' 第 ' + (j + 1) + ' 条检查要点'" placeholder="检查要点">
                  <label><input v-model="point.critical" type="checkbox">关键</label>
                  <div class="tools">
                    <button type="button" title="上移要点" :disabled="!j" @click="move(item.points, j, -1)"><ArrowUp /></button>
                    <button type="button" title="下移要点" :disabled="j === item.points.length - 1" @click="move(item.points, j, 1)"><ArrowDown /></button>
                    <button type="button" title="移除要点" :disabled="item.points.length === 1" @click="remove(item.points, j, point.text)"><Trash2 /></button>
                  </div>
                </div>
              </div>
              <button type="button" class="visit-link" :disabled="item.points.length >= 30" @click="add(item)"><Plus :size="15" />添加要点</button>
            </section>
            <button type="button" class="visit-btn" :disabled="checks.length >= 30" @click="add()"><Plus :size="16" />添加达标项</button>
          </template>
        </div>
      </template>
    </div>
    <template #footer>
      <div class="visit-ui visit-footer">
        <div v-if="error || problem" class="danger" role="alert">{{ error || problem }}</div>
        <div v-else-if="message || saving" class="visit-notice" role="status">{{ saving ? '正在发布…' : message }}</div>
        <button v-if="!draft" class="visit-btn" type="button" @click="leave(true)">关闭</button>
        <button v-if="!version && !loading" class="visit-btn" type="button" @click="load">重新加载</button>
        <button v-if="version && !draft" class="visit-btn primary" type="button" @click="edit">{{ selected ? '基于此版本编辑' : '编辑检查项目' }}</button>
        <template v-if="draft">
          <button class="visit-btn" type="button" :disabled="saving" @click="leave(false)">取消编辑</button>
          <button class="visit-btn primary" type="button" :disabled="saving || !changed || Boolean(problem)" @click="publish">发布新版本 V{{ latest.version + 1 }}</button>
        </template>
      </div>
    </template>
  </OperationDialog>
</template>

<style scoped>
.settings { display:grid; grid-template-columns:190px minmax(0,1fr); min-height:0; container-type:inline-size; }
.settings h3 { font-size:15px; margin:0; font-weight:600; }
.loading,.settings aside { padding:16px; }
.settings aside { overflow:auto; border-right:1px solid var(--visit-line); }
.version { display:grid; gap:2px; text-align:left; font:inherit; color:inherit; width:100%; margin-top:8px; padding:10px; border:1px solid transparent; border-radius:var(--control-radius,6px); background:none; cursor:pointer; }
.version:not(:disabled):hover,.version[aria-pressed=true] { background:var(--visit-tint); }
.version[aria-pressed=true] { border-color:var(--visit-accent); }
.version:disabled { cursor:default; }
.version strong { display:flex; align-items:center; justify-content:space-between; gap:4px; }
.version span { color:var(--visit-accent); font-size:12px; }
.content { min-height:0; overflow:auto; padding:16px 20px 24px; display:flex; flex-direction:column; align-items:stretch; gap:12px; }
.content > * { flex:none; }
.content > .visit-field { align-self:stretch; }
.content .heading,.edit-name,.edit-point,.tools,.edit-point label { display:flex; align-items:center; gap:10px; }
.heading { justify-content:space-between; flex-wrap:wrap; }
.note { margin:0; }
.read-group { display:grid; grid-template-columns:minmax(120px,22%) minmax(0,1fr); gap:16px; border-top:1px solid var(--visit-line); padding-top:12px; }
.read-group ul { display:grid; gap:6px; padding-left:18px; margin:0; }
.read-group li::marker { color:var(--visit-muted); }
.edit-group { display:grid; gap:10px; padding:12px; border:1px solid var(--visit-line); border-radius:var(--app-radius,10px); }
.edit-group > button { justify-self:start; }
.edit-points { display:grid; gap:7px; }
.edit-point label { gap:5px; white-space:nowrap; cursor:pointer; }
.edit-point input[type=checkbox] { width:16px; height:16px; margin:0; accent-color:var(--visit-accent); }
.edit-name input,.edit-point .bold { font-weight:600; }
.edit-name input,.edit-point .visit-input { flex:1; }
.tools { gap:3px; }
.tools button { background:none; border:0; padding:7px; color:var(--visit-muted); border-radius:var(--control-radius,6px); display:inline-flex; cursor:pointer; }
.tools svg { width:16px; height:16px; }
.tools button:hover:not(:disabled) { background:var(--visit-tint); color:var(--visit-accent); }
.tools button:last-child:hover:not(:disabled) { color:var(--visit-danger); }
.tools button:disabled,.visit-link:disabled { opacity:.4; cursor:default; }
@media (max-width:820px) {
  .settings { grid-template-columns:1fr; grid-template-rows:auto minmax(0,1fr); }
  .settings aside { display:flex; align-items:center; gap:8px; padding:8px 12px; border:0; border-bottom:1px solid var(--visit-line); }
  .settings aside h3 { display:none; }
  .version { flex:0 0 160px; margin:0; padding:6px 8px; }
}
@container (max-width:600px) {
  .content { padding-inline:12px; }
  .read-group { grid-template-columns:1fr; gap:6px; }
  .edit-point { display:grid; grid-template-columns:1fr auto; gap:4px; }
  .edit-point .visit-input { grid-column:1/-1; }
}
</style>
