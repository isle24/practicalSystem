<template>
  <component :is="docked ? 'aside' : 'dialog'" ref="panel" id="agent-file-preview" class="agent-file-preview"
    aria-labelledby="agent-preview-title" @click.self="closeFromBackdrop" @cancel.prevent="emit('close')" @keydown.esc.stop.prevent="emit('close')">
    <header>
      <h2 id="agent-preview-title">文件预览</h2>
      <button id="agent-preview-close" type="button" class="icon-button" title="收起文件预览" aria-label="收起文件预览" @click="emit('close')">
        <PanelRightClose :size="17" aria-hidden="true" />
      </button>
    </header>
    <p v-if="!file" class="preview-state">当前会话尚未写入工作区文件。</p>
    <template v-else>
      <div class="file-options">
        <label><Files :size="15" aria-hidden="true" /><span class="sr-only">选择已编辑文件</span>
          <select :value="file.path" :title="file.path" @change="selected = $event.target.value">
            <option v-for="item in files" :key="item.path" :value="item.path">{{ item.path }}</option>
          </select>
        </label>
        <label v-if="page?.sheets?.length"><span>工作表</span>
          <select :value="page.sheet" @change="cursors = [{ sheet: $event.target.value }]">
            <option v-for="sheet in page.sheets" :key="sheet" :value="sheet">{{ sheet }}</option>
          </select>
        </label>
      </div>
      <div ref="body" class="preview-body" role="region" :aria-label="file.path" :aria-busy="loading" tabindex="0">
        <p v-if="loading" class="preview-state" role="status">正在读取文件…</p>
        <div v-else-if="error" class="preview-state" role="alert">
          <p>{{ error }}</p><button type="button" @click="load">重新读取</button>
        </div>
        <template v-else-if="page">
          <p v-if="page.notice" class="preview-notice">{{ page.notice }}</p>
          <img v-if="page.kind === 'image'" :src="'data:' + page.mime_type + ';base64,' + page.data" :alt="file.path" />
          <template v-else-if="page.kind === 'grid'">
            <table v-if="page.rows.length">
              <thead><tr><th scope="col">行</th><th v-for="column in page.columns" :key="column" scope="col">{{ column }}</th></tr></thead>
              <tbody><tr v-for="[row, cells] in page.rows" :key="row">
                <th scope="row">{{ row }}</th><td v-for="(column, index) in page.columns" :key="column">{{ cells[index] }}</td>
              </tr></tbody>
            </table>
            <p v-else class="preview-state">当前范围没有非空单元格。</p>
            <p v-if="page.truncated" class="preview-notice">表格按行列分段显示，过长的单元格以省略号标记。</p>
          </template>
          <p v-else-if="!page.text" class="preview-state">文件没有可显示的文本。</p>
          <div v-else-if="markdown" class="agent-markdown preview-markdown" v-html="markdown"
            @click="emit('open-link', $event)" @auxclick="emit('open-link', $event)"></div>
          <pre v-else>{{ page.text }}</pre>
        </template>
      </div>
      <nav v-if="cursors.length > 1 || nextRows || nextColumns" aria-label="文件预览分页">
        <button v-if="cursors.length > 1" type="button" :disabled="loading" @click="cursors.pop()"><ChevronLeft :size="14" />返回上一段</button>
        <button v-if="nextRows" type="button" @click="advance({ offset: page.next_offset })">
          {{ page.kind === 'grid' ? '后续行' : '下一段' }}<ChevronRight :size="14" />
        </button>
        <button v-if="nextColumns" type="button" @click="advance({ column_offset: page.next_column_offset })">后续列<ChevronRight :size="14" /></button>
      </nav>
    </template>
  </component>
</template>

<script setup>
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { ChevronLeft, ChevronRight, Files, PanelRightClose } from '@lucide/vue';
import { renderAgentMarkdown } from '../../shared/agentMarkdown';

const props = defineProps({ files: { type: Array, required: true }, read: { type: Function, required: true }, docked: Boolean });
const emit = defineEmits(['close', 'open-link']);
const panel = ref(null);
watch(panel, element => {
  if (element instanceof HTMLDialogElement) element.showModal();
}, { flush: 'post' });

function closeFromBackdrop(event) {
  if (!props.docked && event.clientX < panel.value.getBoundingClientRect().left) emit('close');
}

const selected = ref('');
const file = computed(() => props.files.find(item => item.path === selected.value) || props.files.at(-1));
const cursors = ref([{}]), cursor = computed(() => cursors.value.at(-1));
const page = shallowRef(null), loading = ref(false), error = ref(''), body = ref(null);
const markdown = computed(() => page.value?.kind === 'text' && /\.(md|markdown)$/i.test(file.value?.path)
  ? renderAgentMarkdown(page.value.text) : '');
const nextRows = computed(() => page.value?.next_offset > (cursor.value.offset || 0));
const nextColumns = computed(() => page.value?.next_column_offset > (cursor.value.column_offset || 0));
let revision = 0;

function advance(position) {
  cursors.value.push({ ...cursor.value, ...position });
}
async function load() {
  const current = ++revision;
  page.value = null;
  error.value = '';
  loading.value = Boolean(file.value);
  if (!file.value) return;
  try {
    const result = await props.read(file.value.path, cursor.value);
    if (current === revision) {
      page.value = result;
      body.value?.scrollTo(0, 0);
    }
  } catch (reason) {
    if (current === revision) error.value = reason?.message || '无法预览此文件。';
  } finally {
    if (current === revision) loading.value = false;
  }
}
watch([() => file.value?.path, () => file.value?.revision], () => { cursors.value = [{}]; });
watch([() => file.value?.path, () => file.value?.revision, cursor], load, { immediate: true });
onScopeDispose(() => { revision++; });
</script>

<style scoped>
.agent-file-preview { display: flex; flex: 0 0 clamp(320px, 32vw, 540px); flex-direction: column; min-width: 0; min-height: 0; border-left: 1px solid var(--border); background: var(--surface); }
.agent-file-preview header { display: flex; align-items: center; justify-content: space-between; min-height: 56px; padding: 8px 14px 8px 18px; border-bottom: 1px solid var(--border); }
.agent-file-preview h2 { margin: 0; font-size: 14px; font-weight: 600; }
.file-options { display: grid; gap: 8px; padding: 12px 14px; border-bottom: 1px solid var(--border); }
.file-options label, .agent-file-preview nav, .agent-file-preview nav button { display: flex; align-items: center; gap: 6px; }
.file-options label { min-width: 0; color: var(--muted); font-size: 12px; }
.file-options svg, .file-options span { flex: none; }
.file-options select { flex: 1; min-width: 0; padding: 5px 7px; color: inherit; }
.preview-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.preview-body pre { margin: 0; padding: 14px 16px; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.7 ui-monospace, SFMono-Regular, Consolas, monospace; }
.preview-body img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.preview-body table { width: max-content; min-width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
.preview-body th, .preview-body td { padding: 6px 9px; border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); text-align: left; }
.preview-body th { background: var(--sidebar); color: var(--muted); font-weight: 500; }
.preview-body thead th { position: sticky; top: 0; z-index: 1; }
.preview-body tbody th { position: sticky; left: 0; }
.preview-body td { min-width: 64px; max-width: 24em; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; }
.preview-markdown, .preview-state, .preview-notice { margin: 0; padding: 15px 16px; }
.preview-state, .preview-notice { color: var(--muted); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.preview-state button { margin-top: 10px; }
.agent-file-preview nav { flex-wrap: wrap; padding: 10px 14px; border-top: 1px solid var(--border); }
.agent-file-preview nav button { min-height: 32px; }
.agent-file-preview:modal { position: fixed; inset: 0 0 0 auto; margin: 0; width: min(420px, 100%); height: 100%; max-width: 100%; max-height: none; padding: 0; border-width: 0 0 0 1px; color: inherit; box-shadow: -8px 0 20px #0001; }
@media (max-height: 650px) { .agent-file-preview header { min-height: 46px; padding-block: 5px; } }
</style>
