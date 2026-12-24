<template>
  <section ref="notebook" class="notebook" :class="{ compact, 'show-detail': mobileDetail, handheld: !pageHeading }" aria-label="记事本"
    @keydown.esc="menu = false" @keydown="shortcut" @pointerdown="closeMenu">
    <component v-if="pageHeading" :is="pageHeading" title="记事本" />
    <aside class="note-list" aria-label="笔记列表">
      <header class="list-head">
        <form class="note-search" @submit.prevent="refresh">
          <Search :size="17" />
          <input v-model="keyword" type="search" placeholder="搜索笔记" aria-label="搜索标题、正文或附件名">
        </form>
        <button v-if="directListDelete && !trash && items.length" class="icon" :class="{ selected: selecting }" :title="selecting ? '结束选择' : '选择笔记'"
          :aria-pressed="selecting" @click="toggleSelection"><ListChecks :size="19" /></button>
        <button class="icon new-note" title="新建笔记" aria-label="新建笔记" :disabled="locked" @click="createNote"><SquarePen :size="19" /></button>
      </header>
      <nav class="note-filters" aria-label="筛选笔记">
        <button v-for="item in filters" :key="item.key" :aria-pressed="filter === item.key" :disabled="locked" @click="setFilter(item.key)">{{ item.label }}</button>
      </nav>
      <div v-if="recovery" class="notice">有未保存的本机草稿
        <button @click="restoreDraft">恢复编辑</button><button class="icon" title="暂不恢复" @click="recovery = null"><X :size="16" /></button>
      </div>
      <div ref="list" class="note-rows" :aria-busy="loading">
        <BusinessCardList :resource="selecting ? 'note.item' : ''" :rows="items" @deleted="afterSelectedDelete">
          <template v-for="row in summaries" :key="row.id">
            <h3 v-if="row.group"><Pin v-if="row.pinned_at && !trash" :size="13" />{{ row.group }}</h3>
            <div class="note-entry" :class="{ active: current?.id === row.id && !compact }">
              <BusinessRecordCheck v-if="selecting" :row="row" :label="row.title" />
              <button class="note-row" :aria-current="current?.id === row.id ? 'true' : undefined" @click="selectNote(row)">
                <strong>{{ row.title }}</strong>
                <span class="row-sub"><time>{{ row.time }}</time><span v-if="row.text">{{ row.text }}</span>
                  <small v-if="Number(row.attachment_count)"><Paperclip :size="13" />{{ row.attachment_count }}</small>
                </span>
              </button>
            </div>
          </template>
        </BusinessCardList>
        <div v-if="!items.length" class="empty-list">
          <component :is="trash ? Trash2 : keyword ? Search : NotebookPen" :size="28" />
          <span>{{ loading ? '正在读取…' : keyword ? '没有匹配的笔记' : emptyLabel }}</span>
          <button v-if="!loading && !trash && !keyword && compact" class="text-button" @click="createNote">新建笔记</button>
        </div>
      </div>
      <footer class="note-pager">
        <span>{{ pagination.total }} 篇笔记</span>
        <PageSizeSelect v-model="pagination.page_size" :disabled="loading" @update:model-value="refresh" />
        <template v-if="pages > 1">
          <button class="icon" title="上一页" :disabled="pagination.page <= 1 || loading" @click="load(pagination.page - 1, true)"><ChevronLeft :size="16" /></button>
          <span>{{ pagination.page }} / {{ pages }}</span>
          <button class="icon" title="下一页" :disabled="pagination.page >= pages || loading" @click="load(pagination.page + 1, true)"><ChevronRight :size="16" /></button>
        </template>
        <button class="icon" title="刷新列表" :disabled="loading" @click="refresh"><RefreshCw :size="15" /></button>
      </footer>
    </aside>
    <main class="note-main" :class="{ dragging }" @paste.capture="paste" @dragover.capture="dragOver" @dragleave="dragLeave" @drop.capture="drop">
      <template v-if="current">
        <header class="note-head">
          <button v-if="compact && !headerBack" class="icon" title="返回笔记列表" aria-label="返回笔记列表" @click="back"><ChevronLeft :size="22" /></button>
          <template v-if="!readOnly">
            <button class="save-state" title="保存笔记" :disabled="!dirty || saving || locked" aria-live="polite" @click="save">
              <component :is="saving || uploading ? LoaderCircle : saveError ? CloudAlert : dirty ? Save : current.id ? CloudCheck : PenLine"
                :class="{ rotating: saving || uploading }" :size="16" />{{ saveLabel }}
            </button>
            <span class="spacer" />
            <button class="icon" :class="{ selected: current.pinned }" :title="current.pinned ? '取消置顶' : '置顶笔记'" :aria-pressed="current.pinned" @click="current.pinned = !current.pinned"><Pin :size="18" :fill="current.pinned ? 'currentColor' : 'none'" /></button>
            <button class="icon" :class="{ selected: mode === 'preview' }" :title="mode === 'preview' ? '返回编辑' : '预览笔记'" @click="setMode(mode === 'preview' ? 'memo' : 'preview')">
              <component :is="mode === 'preview' ? PenLine : Eye" :size="19" />
            </button>
            <div ref="menuRoot" class="note-more">
              <button class="icon" title="更多操作" :aria-expanded="menu" @click="menu = !menu"><Ellipsis :size="21" /></button>
              <div v-if="menu" class="menu-pop">
                <button v-for="item in modes" :key="item.key" :class="{ selected: mode === item.key }" @click="setMode(item.key)">
                  <component :is="item.icon" :size="16" />{{ item.label }}<Check v-if="mode === item.key" class="check" :size="15" />
                </button>
                <hr>
                <button @click="showHelp = !showHelp; menu = false"><CircleHelp :size="16" />格式与附件说明</button>
                <button v-if="current.id" :disabled="locked || saving" @click="reloadNote"><RefreshCw :size="16" />重新读取</button>
                <button v-if="current.id" class="danger" :disabled="locked" @click="change('delete')"><Trash2 :size="16" />移入回收站</button>
              </div>
            </div>
          </template>
          <template v-else>
            <span class="muted">回收站</span><span class="spacer" />
            <button class="text-button" :disabled="locked" @click="change('restore')"><RotateCcw :size="16" />恢复</button>
            <button class="icon danger" title="永久删除" :disabled="locked" @click="change('purge')"><Trash2 :size="18" /></button>
          </template>
        </header>
        <div v-if="showHelp" class="notice">
          <span>正文选填，限 1 MB，支持 Markdown。可粘贴、拖入或选择附件，每篇最多 50 个。图片、TXT、CSV 每个限 10 MB，PDF 和 Office 文件限 50 MB，ZIP 限 100 MB。</span>
          <button class="icon" title="关闭说明" @click="showHelp = false"><X :size="16" /></button>
        </div>
        <div v-if="saveError" class="notice error" role="alert">
          <span>{{ saveError }}{{ draftSaved ? '，已暂存本机' : '' }}</span>
          <button v-if="conflict" @click="saveCopy">另存副本</button>
          <button v-else @click="save">重试</button>
        </div>
        <div class="note-title">
          <input ref="titleInput" v-model="current.title" maxlength="180" :readonly="readOnly || mode === 'preview'" :placeholder="readOnly || mode === 'preview' ? '未命名笔记' : '标题（选填）'"
            aria-label="笔记标题，选填，最多180字" title="标题选填，最多 180 字" @keydown.enter.prevent="editor?.focus()">
          <div class="meta"><time>{{ current.updated_at || '新笔记' }}</time><span>{{ characterCount }} 字</span>
            <span v-if="currentFiles.length">{{ currentFiles.length }} 个附件</span>
            <span v-if="mode === 'source' || mode === 'split'">Markdown</span>
          </div>
        </div>
        <div class="note-content" :class="{ split: mode === 'split' }">
          <NotebookEditor v-if="!readOnly" v-show="mode !== 'preview'" :key="serial" ref="editor" v-model="current.content_md" :files="fileMap" :source="mode !== 'memo'" />
          <article v-if="mode === 'preview' || mode === 'split'" class="note-rendered" @click="previewClick" v-html="rendered" />
          <div v-if="dragging" class="drop-hint"><Paperclip :size="22" />松开添加附件</div>
        </div>
        <footer v-if="!readOnly && mode !== 'preview'" class="note-tools" aria-label="编辑工具">
          <input ref="picker" type="file" hidden multiple :accept="noteFileTypes" @change="chooseFiles">
          <button class="icon attach" title="添加图片或文件" aria-label="添加图片或文件" :disabled="locked" @click="picker.click()"><Paperclip :size="19" /></button>
          <button v-for="item in commands" :key="item.key" class="icon" :title="item.label" :aria-label="item.label"
            @mousedown.prevent @click="editor.format(item.key)"><component :is="item.icon" :size="19" /></button>
          <span class="spacer" />
          <button class="icon" title="撤销" aria-label="撤销" @mousedown.prevent @click="editor.format('undo')"><Undo2 :size="17" /></button>
          <button class="icon" title="重做" aria-label="重做" @mousedown.prevent @click="editor.format('redo')"><Redo2 :size="17" /></button>
        </footer>
      </template>
      <div v-else class="note-welcome">
        <component :is="trash ? Trash2 : NotebookPen" :size="44" :stroke-width="1.45" />
        <strong>{{ busy || loading ? '正在读取…' : items.length ? '选择一篇笔记' : trash ? '回收站为空' : keyword ? '没有匹配的笔记' : '记下此刻的想法' }}</strong>
        <button v-if="!trash && !busy && !loading" class="create-button" @click="createNote"><SquarePen :size="17" />新建笔记</button>
      </div>
    </main>
    <div v-if="error" class="notice error floating-error" role="alert"><span>{{ error }}</span><button class="icon" title="关闭提示" @click="error = ''"><X :size="16" /></button></div>
  </section>
</template>

<script setup>
import PageSizeSelect from './PageSizeSelect.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  Bold, Check, ChevronLeft, ChevronRight, CircleHelp, CloudAlert, CloudCheck, CodeXml, Columns2, Ellipsis, Eye, Heading2,
  List, ListChecks, ListTodo, LoaderCircle, NotebookPen, Paperclip, PenLine, Pin, Redo2, RefreshCw, RotateCcw, Save, Search,
  SquarePen, Trash2, Undo2, X,
} from '@lucide/vue';
import { useBusinessRecords } from '../businessRecords';
import { claimNoteDraft } from '../noteDrafts';
import { attachmentMarkdown, noteFileTypes, noteSummary, openNoteAttachment, renderNote } from '../noteContent';
import BusinessCardList from './BusinessCardList.vue';
import BusinessRecordCheck from './BusinessRecordCheck.vue';
import NotebookEditor from './NotebookEditor.vue';

const props = defineProps({ pageHeading: String, headerBack: Boolean, request: { type: Function, required: true }, sessionKey: { type: String, required: true } });
const { enabled: directListDelete } = useBusinessRecords('note.item');
const filters = [
  { key: 'all', label: '全部', empty: '还没有笔记' }, { key: 'todo', label: '待办', empty: '没有未完成的待办' },
  { key: 'files', label: '附件', empty: '还没有带附件的笔记' }, { key: 'trash', label: '回收站', empty: '回收站为空' },
];
const commands = [
  { key: 'task', label: '插入待办事项', icon: ListTodo }, { key: 'list', label: '项目列表', icon: List },
  { key: 'heading', label: '插入标题', icon: Heading2 }, { key: 'bold', label: '加粗', icon: Bold },
];
const modes = computed(() => [
  { key: 'memo', label: '备忘录', icon: NotebookPen }, { key: 'source', label: 'Markdown 源码', icon: CodeXml },
  ...(!compact.value ? [{ key: 'split', label: '左右对照', icon: Columns2 }] : []),
]);
const notebook = ref(), list = ref(), editor = ref(), picker = ref(), titleInput = ref(), menuRoot = ref();
const compact = ref(!props.pageHeading), mobileDetail = ref(false), menu = ref(false), showHelp = ref(false), selecting = ref(false);
const items = ref([]), loading = ref(false), busy = ref(false), error = ref(''), keyword = ref(''), filter = ref('all');
const pagination = ref({ page: 1, page_size: 20, total: 0 });
const pages = computed(() => Math.max(1, Math.ceil(pagination.value.total / pagination.value.page_size)));
const trash = computed(() => filter.value === 'trash');
const emptyLabel = computed(() => filters.find(i => i.key === filter.value).empty);
const current = ref(null), serial = ref(0), baseline = ref(null), mode = ref('memo');
const readOnly = computed(() => Boolean(current.value?.deleted_at));
const saving = ref(false), saveError = ref(''), conflict = ref(false), uploading = ref(''), dragging = ref(false);
const locked = computed(() => busy.value || Boolean(uploading.value));
const localDraft = claimNoteDraft(props.sessionKey);
const recovery = ref(localDraft.draft), draftSaved = ref(false);
const lifetime = new AbortController();
let listSequence = 0, observer, searchTimer, saveTimer, draftTimer, draftDeadline, pendingSave, disposed = false;
const snapshot = () => [current.value.title, current.value.content_md, current.value.pinned];
const dirty = computed(() => Boolean(current.value && !readOnly.value && (!baseline.value || snapshot().some((value, i) => value !== baseline.value[i]))));
const saveLabel = computed(() => uploading.value || (saving.value ? '保存中…' : saveError.value ? '保存失败' : dirty.value ? '待保存' : current.value?.id ? '已保存' : '新笔记'));
const fileMap = computed(() => new Map((current.value?.attachments || []).map(file => [Number(file.id), file])));
const currentFiles = computed(() => [...new Set(Array.from(current.value?.content_md.matchAll(/\]\(note-file:([1-9]\d{0,15})\)/g) || [], m => Number(m[1])))]);
const characterCount = computed(() => (current.value?.content_md || '').replace(/!?\[[^\]\n]*\]\(note-file:\d+\)|\s/g, '').length);

const summaries = computed(() => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let previous;
  return items.value.map(row => {
    const stamp = row.deleted_at || row.updated_at;
    const date = new Date(stamp.replace(' ', 'T'));
    date.setHours(0, 0, 0, 0);
    const days = Math.round((today - date) / 86400000);
    const label = !trash.value && row.pinned_at ? '置顶' : days === 0 ? '今天' : days === 1 ? '昨天' : days < 7 ? '过去七天' : days < 30 ? '过去一个月' : '更早';
    const group = label === previous ? '' : label;
    previous = label;
    const time = days === 0 ? stamp.slice(11, 16) : stamp.slice(date.getFullYear() === today.getFullYear() ? 5 : 0, 10).replaceAll('-', '/');
    return { ...row, ...noteSummary(row), group, time };
  });
});

const previewText = ref('');
watch(() => [mode.value, serial.value, current.value?.content_md], ([view, key, text], last, onCleanup) => {
  if (!['preview', 'split'].includes(view)) { previewText.value = ''; return; }
  if (view !== last?.[0] || key !== last?.[1]) { previewText.value = text || ''; return; }
  const timer = setTimeout(() => { previewText.value = text || ''; }, 180);
  onCleanup(() => clearTimeout(timer));
});
const rendered = computed(() => renderNote(previewText.value, fileMap.value));
function previewClick(event) {
  const link = event.target.closest('[data-note-file]');
  if (!link) return;
  event.preventDefault();
  openNoteAttachment(Number(link.dataset.noteFile));
}
function closeMenu(event) {
  if (!menuRoot.value?.contains(event.target)) menu.value = false;
}
function setMode(next) {
  menu.value = false;
  mode.value = next;
  if (next !== 'preview') nextTick(() => editor.value?.focus());
}
async function load(page, resetScroll = false) {
  const sequence = ++listSequence;
  loading.value = true;
  const params = new URLSearchParams({ page, page_size: pagination.value.page_size, keyword: keyword.value.trim(), filter: filter.value, trash: trash.value });
  try {
    const data = await props.request('/note/list?' + params, { signal: lifetime.signal });
    if (disposed || sequence !== listSequence) return;
    if (page > 1 && !data.items.length) return load(1, true);
    items.value = data.items;
    pagination.value = data.pagination;
    if (resetScroll) list.value?.scrollTo(0, 0);
  } catch (e) { if (!disposed && sequence === listSequence) error.value = e.message; }
  finally { if (sequence === listSequence) loading.value = false; }
}
function refresh() { clearTimeout(searchTimer); return load(1, true); }
watch(keyword, () => {
  ++listSequence;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refresh, 250);
});

function showItem(item, draft = false) {
  serial.value++;
  menu.value = showHelp.value = selecting.value = conflict.value = false;
  saveError.value = error.value = '';
  current.value = item ? {
    ...item, title: item.title === '未命名笔记' ? '' : item.title,
    pinned: item.pinned ?? Boolean(item.pinned_at), attachments: item.attachments || [],
  } : null;
  baseline.value = item && !draft ? snapshot() : null;
  mode.value = readOnly.value ? 'preview' : 'memo';
  mobileDetail.value = Boolean(item);
}
async function beforeLeave() {
  if (locked.value) {
    if (uploading.value) error.value = '正在添加附件，请稍候';
    return false;
  }
  if (pendingSave && !(await pendingSave)) return false;
  if (conflict.value) return false;
  return !dirty.value || (await save() && !dirty.value);
}
async function selectNote(row, reload = false) {
  if (!reload && row.id === current.value?.id) { mobileDetail.value = true; return; }
  if (!reload && !(await beforeLeave())) return;
  busy.value = true;
  try {
    const { item } = await props.request('/note/detail?id=' + row.id, { signal: lifetime.signal });
    if (!disposed) showItem(item);
  } catch (e) { if (!disposed) error.value = e.message; }
  finally { busy.value = false; }
}
async function createNote() {
  if (!(await beforeLeave())) return;
  const clear = filter.value !== 'all' || keyword.value;
  filter.value = 'all';
  keyword.value = '';
  showItem({ id: null, uuid: crypto.randomUUID(), title: '', content_md: '', revision: 0 });
  if (clear) refresh();
  await nextTick();
  editor.value?.focus();
}
async function setFilter(value) {
  if (value === filter.value || !(await beforeLeave())) return;
  filter.value = value;
  showItem(null);
  await refresh();
  if (!compact.value && !current.value && items.value.length && value === filter.value) selectNote(items.value[0]);
}
function reloadNote() {
  menu.value = false;
  if (dirty.value && !window.confirm('重新读取会放弃本窗口未保存的修改，确认继续？')) return;
  clearTimeout(saveTimer);
  selectNote(current.value, true);
}
async function back() {
  if (!(await beforeLeave())) return;
  mobileDetail.value = menu.value = false;
}
async function toggleSelection() {
  if (!(await beforeLeave())) return;
  selecting.value = !selecting.value;
  if (selecting.value) { current.value = null; baseline.value = null; mobileDetail.value = false; }
}
async function afterSelectedDelete() {
  selecting.value = false;
  await refresh();
}
async function change(action) {
  menu.value = false;
  if (!(await beforeLeave()) || !current.value?.id) return;
  const prompts = { delete: '将这篇笔记移入回收站？', restore: '恢复这篇笔记？', purge: '永久删除这篇笔记？此操作无法恢复。' };
  if (!window.confirm(prompts[action])) return;
  busy.value = true;
  try {
    const { id, revision } = current.value;
    await props.request('/note/' + action, { method: 'POST', body: JSON.stringify({ id, revision }) });
    showItem(null);
    await load(pagination.value.page);
  } catch (e) { error.value = e.message; }
  finally { busy.value = false; }
}


function clearDraft() {
  try { localDraft.clear(); } catch { /* 本机存储可能被禁用。 */ }
}
function flushDraft() {
  clearTimeout(draftTimer);
  clearTimeout(draftDeadline);
  draftDeadline = null;
  if (!dirty.value || draftSaved.value) return;
  const { id, uuid, title, content_md, revision, updated_at, pinned } = current.value;
  const attachments = currentFiles.value.map(id => fileMap.value.get(id)).filter(Boolean);
  try {
    localStorage.setItem(localDraft.key, JSON.stringify({ item: { id, uuid, title, content_md, revision, updated_at, pinned, attachments } }));
    draftSaved.value = true;
  } catch { error.value = '本机草稿存储不可用，请及时保存到服务器'; }
}
async function restoreDraft() {
  if (!recovery.value || !(await beforeLeave())) return;
  localDraft.accept();
  if (trash.value) { filter.value = 'all'; refresh(); }
  showItem(recovery.value.item, true);
  recovery.value = null;
}
function queueSave() {
  clearTimeout(saveTimer);
  if (dirty.value && !conflict.value && !locked.value && !saving.value) saveTimer = setTimeout(save, 900);
}
watch(() => [serial.value, current.value?.title, current.value?.content_md, current.value?.pinned], () => {
  clearTimeout(draftTimer);
  draftSaved.value = false;
  if (dirty.value) {
    draftTimer = setTimeout(flushDraft, 350);
    draftDeadline ??= setTimeout(flushDraft, 2000);
  } else {
    saveError.value = '';
    conflict.value = false;
    clearTimeout(draftDeadline);
    draftDeadline = null;
    clearDraft();
  }
  queueSave();
});

function save() {
  if (pendingSave) return pendingSave;
  if (!dirty.value || locked.value || conflict.value) return false;
  clearTimeout(saveTimer);
  const sent = snapshot();
  const { id, uuid, title, content_md, revision, pinned } = current.value;
  const payload = { id, uuid, title, content_md, revision, pinned };
  const resetPage = !id || pinned !== baseline.value?.[2];
  saving.value = true;
  saveError.value = '';
  pendingSave = props.request('/note/save', { method: 'POST', body: JSON.stringify(payload) }).then(({ item }) => {
    if (disposed) return true;
    Object.assign(current.value, { id: item.id, revision: item.revision, updated_at: item.updated_at, pinned_at: item.pinned_at });
    baseline.value = sent;
    if (dirty.value) { draftSaved.value = false; flushDraft(); }
    else clearDraft();
    load(resetPage ? 1 : pagination.value.page, resetPage);
    return true;
  }).catch(e => {
    if (!disposed) {
      conflict.value = e.status === 409 || e.code === 409;
      saveError.value = e.message;
      flushDraft();
    }
    return false;
  }).finally(() => {
    pendingSave = null;
    saving.value = false;
    if (!disposed && !saveError.value) queueSave();
  });
  return pendingSave;
}
async function saveCopy() {
  if (locked.value || saving.value) return;
  const copy = { ...current.value, id: null, uuid: crypto.randomUUID(), revision: 0, updated_at: null };
  copy.title = (copy.title || '未命名笔记').slice(0, 175) + '（副本）';
  showItem(copy, true);
  await save();
}

function chooseFiles(event) {
  const files = [...event.target.files];
  event.target.value = '';
  upload(files);
}
function paste(event) {
  if (readOnly.value || mode.value === 'preview') return;
  const files = [...(event.clipboardData?.files || [])];
  if (!files.length) {
    for (const item of event.clipboardData?.items || []) {
      const file = item.kind === 'file' && item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (!files.length) return;
  event.preventDefault();
  event.stopPropagation();
  upload(files);
}
function dragOver(event) {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.stopPropagation();
  dragging.value = Boolean(current.value && !locked.value && !readOnly.value && mode.value !== 'preview');
  event.dataTransfer.dropEffect = dragging.value ? 'copy' : 'none';
}
function dragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false;
}
function drop(event) {
  if (!event.dataTransfer?.files.length) return;
  event.preventDefault();
  event.stopPropagation();
  dragging.value = false;
  upload([...event.dataTransfer.files], { x: event.clientX, y: event.clientY });
}
async function upload(files, point) {
  if (!files.length || !editor.value || readOnly.value || mode.value === 'preview') return;
  if (locked.value) { error.value = '请等待当前操作完成后再添加'; return; }
  if (files.length + currentFiles.value.length > 50) { error.value = '每篇笔记最多添加 50 个附件'; return; }
  error.value = '';
  clearTimeout(saveTimer);
  editor.value.markInsertion(point);
  const markup = [], failed = [];
  for (const [index, input] of files.entries()) {
    if (disposed) return;
    uploading.value = '上传中 ' + (index + 1) + '/' + files.length;
    const form = new FormData();
    form.append('file', input);
    try {
      const { file } = await props.request('/note/upload', { method: 'POST', body: form, signal: lifetime.signal });
      if (disposed) return;
      current.value.attachments.push(file);
      markup.push(attachmentMarkdown(file));
    } catch (e) { failed.push(input.name + '，' + e.message); }
  }
  uploading.value = '';
  if (disposed) return;
  editor.value.insertFiles(markup);
  if (failed.length) error.value = failed.join('。');
  queueSave();
}

function hide() { if (document.hidden) flushDraft(); }
function unload(event) {
  if (dirty.value || uploading.value) { flushDraft(); event.preventDefault(); event.returnValue = ''; }
}
function shortcut(event) {
  if (!event.ctrlKey && !event.metaKey) return;
  if (event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
  if (event.key.toLowerCase() === 'f' && (!compact.value || !mobileDetail.value)) {
    event.preventDefault();
    notebook.value.querySelector('.note-search input').focus();
  }
}
function resize() {
  compact.value = notebook.value.clientWidth < 730;
  if (compact.value && mode.value === 'split') mode.value = 'memo';
}
onMounted(async () => {
  window.addEventListener('pagehide', flushDraft);
  window.addEventListener('beforeunload', unload);
  document.addEventListener('visibilitychange', hide);
  observer = new ResizeObserver(resize);
  observer.observe(notebook.value);
  resize();
  await refresh();
  if (!disposed && !compact.value && !current.value && !recovery.value && items.value.length) selectNote(items.value[0]);
});
onBeforeUnmount(() => {
  disposed = true;
  flushDraft();
  lifetime.abort();
  observer.disconnect();
  clearTimeout(saveTimer);
  clearTimeout(searchTimer);
  window.removeEventListener('pagehide', flushDraft);
  document.removeEventListener('visibilitychange', hide);
  window.removeEventListener('beforeunload', unload);
  localDraft.release();
});
defineExpose({ beforeLeave, back, mobileDetail, refresh });
</script>

<style scoped>
.notebook {
  --note-paper: var(--surface, var(--app-surface, #fff));
  --note-soft: var(--surface-2, var(--app-surface-muted, #f6f7f9));
  --note-text: var(--text, var(--app-text, #202733));
  --note-muted: var(--muted, var(--app-text-secondary, #697482));
  --note-line: var(--line, var(--app-line, #e6e9ee));
  --note-accent: var(--primary, var(--app-primary, #2563aa));
  --note-tint: color-mix(in srgb, var(--note-accent) 12%, var(--note-paper));
  --note-inset: clamp(22px, 4.5%, 52px);
  position: relative;
  display: grid;
  grid-template-columns: clamp(260px, 29%, 340px) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: 100%;
  min-height: 340px;
  min-width: 0;
  border: 1px solid var(--note-line);
  border-radius: var(--panel-radius, var(--app-radius, 13px));
  background: var(--note-paper);
  color: var(--note-text);
  overflow: hidden;
  font-size: 14px;
}
.notebook *, .notebook { box-sizing: border-box; }
button, input { margin: 0; color: inherit; font: inherit; background: transparent; border: none; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 0; cursor: pointer; }
button:disabled { cursor: default; opacity: .48; }
button:focus-visible { outline: 2px solid var(--note-accent); outline-offset: -2px; }
button svg { flex: none; }
.icon { width: 34px; height: 34px; flex: none; border-radius: 9px; color: var(--note-muted); }
.icon:hover:not(:disabled), .icon.selected, .menu-pop button:hover, .menu-pop .selected { background: var(--note-tint); color: var(--note-accent); }
.text-button, .notice button { color: var(--note-accent); font-weight: 550; }
.danger, .icon.danger, .notice.error { color: var(--danger, var(--app-danger, #c83844)); }
.spacer { flex: 1; }
.muted { color: var(--note-muted); }
.note-list, .note-main { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.note-list { background: color-mix(in srgb, var(--note-soft) 80%, var(--note-paper)); border-right: 1px solid var(--note-line); }
.list-head, .note-head, .note-tools, .note-pager { display: flex; align-items: center; flex: none; gap: 5px; }
.list-head { padding: 14px 12px 10px; }
.note-search { min-width: 0; flex: 1; display: flex; align-items: center; gap: 7px; padding-inline: 10px 6px; height: 35px; background: var(--note-paper); border: 1px solid var(--note-line); color: var(--note-muted); border-radius: 10px; }
.note-search:focus-within { border-color: var(--note-accent); }
.note-search input { width: 0; flex: 1; padding: 0; outline: none; color: var(--note-text); font-size: 14px; }
input::placeholder { color: var(--note-muted); }
.icon.new-note, .create-button { color: var(--note-paper); background: var(--note-accent); }
.icon.new-note:hover:not(:disabled), .create-button:hover { color: var(--note-paper); background: color-mix(in srgb, var(--note-accent) 88%, var(--note-text)); }
.note-filters { display: flex; align-items: center; justify-content: space-between; gap: 2px; padding: 0 12px 10px; border-bottom: 1px solid var(--note-line); }
.note-filters button { flex: 1; min-height: 30px; white-space: nowrap; border-radius: 8px; color: var(--note-muted); font-size: 13px; }
.note-filters button[aria-pressed="true"] { background: var(--note-tint); color: var(--note-accent); font-weight: 600; }
.note-filters button:hover { color: var(--note-accent); }
.note-rows { flex: 1; overflow: auto; overscroll-behavior: contain; padding: 4px 8px 12px; }
.note-rows h3 { display: flex; align-items: center; gap: 5px; margin: 0; padding: 14px 11px 6px; color: var(--note-muted); font-weight: 550; font-size: 12px; }
.note-rows :deep(.business-card-actions) { padding: 6px 8px; }
.note-entry { display: flex; align-items: center; border-radius: 10px; padding-inline: 11px; }
.note-entry:hover { background: var(--note-paper); }
.note-entry.active { background: var(--note-tint); }
.note-row { width: 0; flex: 1; flex-direction: column; align-items: stretch; padding: 12px 0; text-align: left; line-height: 1.45; }
.note-entry + .note-entry:not(.active) .note-row { box-shadow: inset 0 1px var(--note-line); }
.note-entry.active + .note-entry .note-row { box-shadow: none; }
.note-row strong, .row-sub > span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.note-row strong { font-size: 15px; font-weight: 600; }
.row-sub { display: flex; align-items: center; gap: 9px; color: var(--note-muted); font-size: 13px; }
.row-sub time, .row-sub small { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; }
.row-sub small { display: flex; align-items: center; gap: 2px; margin-left: auto; }
.note-pager { flex-wrap: wrap; padding: 5px 10px 5px 18px; border-top: 1px solid var(--note-line); color: var(--note-muted); font-size: 12px; }
.note-pager span:first-child { margin-right: auto; }
.note-pager .icon { height: 30px; width: 28px; }
.note-main { position: relative; }
.note-head { padding: 10px 16px; }
.save-state { gap: 6px; color: var(--note-muted); font-size: 13px; min-height: 34px; padding-inline: 5px; }
.save-state:disabled { opacity: 1; }
.save-state:not(:disabled), .icon.attach { color: var(--note-accent); }
.note-more { position: relative; display: flex; }
.menu-pop { position: absolute; z-index: 8; right: 0; top: calc(100% + 4px); width: 195px; max-height: min(300px, 55dvh); overflow: auto; padding: 5px; background: var(--note-paper); border: 1px solid var(--note-line); border-radius: 12px; box-shadow: 0 8px 24px #0c1a3224; }
.menu-pop button { display: flex; justify-content: flex-start; width: 100%; padding: 9px 10px; gap: 10px; border-radius: 8px; font-size: 14px; }
.menu-pop .check { margin-left: auto; }
.menu-pop hr { border: 0; border-top: 1px solid var(--note-line); margin: 4px 6px; }
.notice { display: flex; align-items: center; gap: 8px; flex: none; padding: 8px 12px; line-height: 1.6; font-size: 13px; background: var(--note-soft); overflow-wrap: anywhere; }
.notice span { flex: 1; min-width: 0; max-height: 100px; overflow: auto; }
.notice button { flex: none; }
.floating-error { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); width: max-content; max-width: 94%; border-radius: 10px; box-shadow: 0 3px 18px #16202c1c; z-index: 9; border: 1px solid var(--note-line); }
.note-title { padding: 3px var(--note-inset) 13px; }
.note-title input { width: 100%; overflow: hidden; padding: 0; font-size: clamp(22px, 1.7vw, 28px); line-height: 1.4; font-weight: 650; outline: 0; text-overflow: ellipsis; }
.note-title input::placeholder { color: var(--note-muted); opacity: .75; font-weight: 500; }
.meta { display: flex; align-items: center; gap: 12px; margin-top: 6px; font-size: 12px; color: var(--note-muted); }
.note-content { position: relative; flex: 1; min-height: 0; min-width: 0; }
.note-content.split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); --note-inset: 18px; }
.note-tools { padding: 8px 14px; border-top: 1px solid var(--note-line); }
.note-tools .icon { color: var(--note-text); }
.note-tools .attach { color: var(--note-accent); margin-right: 5px; }
.empty-list, .note-welcome, .drop-hint { display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 14px; color: var(--note-muted); height: 100%; }
.empty-list { font-size: 13px; }
.note-welcome strong { color: var(--note-text); font-size: 17px; font-weight: 550; }
.create-button { padding: 10px 18px; border-radius: 10px; }
.drop-hint { position: absolute; inset: 0 10px 10px; height: auto; pointer-events: none; z-index: 5; background: color-mix(in srgb, var(--note-paper) 90%, transparent); border: 2px dashed var(--note-accent); color: var(--note-accent); border-radius: 12px; }
.note-rendered { height: 100%; overflow: auto; overscroll-behavior: contain; padding: 4px var(--note-inset) 32px; line-height: 1.8; overflow-wrap: anywhere; font-size: 16px; }
.split .note-rendered { border-left: 1px solid var(--note-line); }
.note-rendered :deep(:first-child) { margin-top: 0; }
.note-rendered :deep(a) { color: var(--note-accent); }
.note-rendered :deep(ul), .note-rendered :deep(ol) { padding-inline-start: 24px; }
.note-rendered :deep(.memo-task) { list-style: none; }
.note-rendered :deep(.memo-task.done) { text-decoration: line-through; color: var(--note-muted); }
.note-rendered :deep(.memo-task input) { width: 17px; height: 17px; margin: 0 7px 0 -24px; vertical-align: -.16em; }
.note-rendered :deep(img) { max-width: 100%; max-height: 420px; object-fit: contain; border-radius: 10px; }
.note-rendered :deep(pre), .note-rendered :deep(code) { background: var(--note-soft); padding: 3px 5px; border-radius: 5px; }
.note-rendered :deep(pre) { overflow-x: auto; padding: 12px; }
.note-rendered :deep(blockquote) { border-left: 3px solid var(--note-line); margin-left: 0; padding-left: 14px; }
.note-rendered :deep(table) { border-collapse: collapse; }
.note-rendered :deep(td), .note-rendered :deep(th) { border: 1px solid var(--note-line); padding: 6px 10px; }
.notebook.compact { grid-template-columns: minmax(0, 1fr); --note-inset: 17px; }
.compact.show-detail .note-list, .compact:not(.show-detail) .note-main { display: none; }
.compact .note-head, .compact .note-tools { padding: 6px 7px; gap: 1px; }
.compact .note-tools .icon { flex: 1; max-width: 45px; }
.compact .note-tools .spacer { flex: .6; }
.handheld { flex: 1; min-height: 350px; }
.handheld .icon { width: 40px; height: 42px; }
.handheld .note-search { height: 41px; }
.handheld .note-search input, .handheld .note-row strong { font-size: 16px; }
.handheld .note-filters button { font-size: 14px; min-height: 38px; }
.handheld .note-row { padding-block: 14px; }
.handheld .menu-pop button { min-height: 42px; }
@media (prefers-reduced-motion: no-preference) {
  .rotating { animation: rotating 1.4s linear infinite; }
  @keyframes rotating { to { transform: rotate(360deg); } }
}
</style>
