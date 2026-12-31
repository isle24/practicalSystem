<template>
  <section class="support-panel doc-center-panel">
    <PageHeading>
      <el-button :icon="RefreshCw" :loading="loading" @click="reload">刷新</el-button>
      <el-button v-if="canManage" :icon="Plus" @click="openCategoryDialog()">分类</el-button>
      <el-button v-if="canManage" type="primary" :icon="Plus" @click="openArticleDialog()">新增文档</el-button>
    </PageHeading>
    <div class="support-toolbar list-toolbar">
      <FilterToolbar class="list-filter-controls" :values="filters">
        <el-select v-model="filters.category_id" clearable filterable placeholder="全部分类" @change="loadArticles(1)">
          <el-option v-for="item in flatCategories" :key="item.id" :label="item.name" :value="item.id" />
        </el-select>
        <el-select v-if="canManage" v-model="filters.status" placeholder="请选择文档状态" @change="loadArticles(1)">
          <el-option label="全部状态" value="all" />
          <el-option label="草稿" value="draft" />
          <el-option label="已发布" value="published" />
          <el-option label="已归档" value="archived" />
        </el-select>
        <el-input v-model="filters.keyword" clearable placeholder="搜索标题、内容、分类" @keyup.enter="loadArticles(1)" />
        <template #actions><el-button type="primary" :icon="Search" :loading="loading" @click="loadArticles(1)">查询</el-button></template>
      </FilterToolbar>
    </div>

    <div class="support-layout doc-layout">
      <aside class="support-side">
        <BusinessCardList resource="doc.category" :rows="flatCategories" @deleted="categoriesDeleted">
          <button type="button" class="category-choice" :class="{ active: !filters.category_id }" @click="setCategory('')">
            <BookOpen :size="17" />
            <span>全部文档</span>
          </button>
          <div v-for="item in flatCategories" :key="item.id" class="business-category-option">
            <button
              type="button"
              class="category-choice"
              :class="{ active: Number(filters.category_id) === Number(item.id) }"
              :title="item.name"
              @click="setCategory(item.id)"
            >
              <BookOpen :size="17" />
              <span>{{ item.name }}</span>
            </button>
            <BusinessRecordCheck :row="item" />
          </div>
        </BusinessCardList>
      </aside>

      <section class="support-table">
        <el-table collapsible-filters v-bind="articleOrder" width-storage-key="doc-center:articles" :data="articles" delete-resource="doc.article" @records-deleted="loadArticles(1)" height="100%" stripe v-loading="loading" @row-click="row => openDetail(row, true)">
          <el-table-column type="index" label="序号" width="56" align="center" :index="index => tableSequence(index, pagination)" />
          <el-table-column prop="title" label="标题" min-width="180" />
          <el-table-column prop="category_name" label="分类" width="130" />
          <el-table-column prop="version" label="版本" width="90" />
          <el-table-column column-key="status" label="状态" width="96">
            <template #default="{ row }">
              <el-tag :type="statusTagType(row.status)">{{ articleStatusText(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="author_name" label="维护人" width="120" />
          <el-table-column prop="updated_at" label="更新时间" width="168" />
          <el-table-column row-actions v-if="canManage" label="操作">
            <template #default="{ row }">
              <el-button link type="primary" @click.stop="openArticleDialog(row)">编辑</el-button>
              <el-button link type="danger" @click.stop="deleteArticle(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="file-pagination">
          <span>共 {{ pagination.total }} 篇文档</span>
          <ListPagination
            size="small"
            layout="prev, pager, next"
            :current-page="pagination.page"
            v-model:page-size="pagination.page_size"
            :total="pagination.total"
            @current-change="loadArticles"
          />
        </div>
      </section>

      <aside ref="preview" class="support-detail" aria-label="文档预览">
        <template v-if="selectedArticle">
          <header>
            <span>{{ selectedArticle.category_name || '未分类' }}</span>
            <strong>{{ selectedArticle.title }}</strong>
            <small>版本 {{ selectedArticle.version || '-' }} / 浏览 {{ selectedArticle.view_count || 0 }}</small>
          </header>
          <article class="rich-content support-rich" v-html="sanitizeRichHtml(selectedArticle.content)" />
          <footer v-if="canManage">
            <el-button :icon="FileClock" @click="loadHistory(selectedArticle.id)">版本记录</el-button>
          </footer>
        </template>
        <div v-else class="module-empty-state">
          <strong>选择文档</strong>
          <span>点击列表中的文档查看内容。</span>
        </div>
      </aside>
    </div>

    <small v-if="message">{{ message }}</small>

    <OperationDialog
      :visible="articleDialog.visible"
      :title="articleDialog.form.id ? '编辑文档' : '新增文档'"
      dialog-class="doc-edit-dialog"
      :busy="saving"
      @close="closeArticleDialog"
    >
        <div class="operation-form">
          <el-alert v-if="articleError" class="span-2" :title="articleError" type="error" :closable="false" />
          <label>
            <FormFieldLabel :required="true">标题</FormFieldLabel>
            <input v-model="articleDialog.form.title">
          </label>
          <label>
            <FormFieldLabel :required="false">分类</FormFieldLabel>
            <el-select v-model="articleDialog.form.category_id" clearable filterable placeholder="选择分类" @change="syncArticleVisibleRolesByCategory">
              <el-option v-for="item in flatCategories" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false" help="留空使用 1.0">版本</FormFieldLabel>
            <input v-model="articleDialog.form.version">
          </label>
          <label>
            <FormFieldLabel :required="false">状态</FormFieldLabel>
            <el-select v-model="articleDialog.form.status" placeholder="请选择文档状态">
              <el-option label="草稿" value="draft" />
              <el-option label="发布" value="published" />
              <el-option label="归档" value="archived" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false" help="未选择时使用分类的默认可见角色">适用角色</FormFieldLabel>
            <el-select v-model="articleDialog.form.visible_roles" multiple collapse-tags collapse-tags-tooltip placeholder="请选择适用角色">
              <el-option v-for="item in roleOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </label>
          <label class="span-2">
            <FormFieldLabel :required="false">变更说明</FormFieldLabel>
            <input v-model="articleDialog.form.change_note" placeholder="用于版本记录">
          </label>
          <section class="span-2 doc-rich-field">
            <FormFieldLabel :required="false">正文</FormFieldLabel>
            <div class="rich-editor-toolbar">
              <button type="button" @click="applyArticleBlock('h3')">标题</button>
              <button type="button" @click="applyArticleBlock('p')">正文</button>
              <button type="button" @click="applyArticleFormat('bold')">B</button>
              <button type="button" @click="applyArticleFormat('insertUnorderedList')">列表</button>
              <button type="button" @click="applyArticleFormat('insertOrderedList')">编号</button>
              <button type="button" @click="insertArticleTemplate">模板</button>
            </div>
            <div
              ref="articleEditorRef"
              class="rich-editor doc-rich-editor"
              :contenteditable="!saving && articleReady"
              data-placeholder="请输入文档正文"
              @input="syncArticleEditor"
              @paste="pasteArticle"
              @drop.prevent
            />
          </section>
        </div>
        <template #footer>
          <el-button @click="closeArticleDialog">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="saving" :disabled="!articleReady" @click="saveArticle">{{ articleLoading ? '读取正文中' : '保存' }}</el-button>
        </template>
    </OperationDialog>

    <OperationDialog
      :visible="categoryDialog.visible"
      title="文档分类"
      dialog-class="category-edit-dialog"
      :busy="saving"
      @close="closeCategoryDialog"
    >
        <div class="operation-form">
          <label>
            <FormFieldLabel :required="true">分类名称</FormFieldLabel>
            <input v-model="categoryDialog.form.name">
          </label>
          <label>
            <FormFieldLabel :required="false">编码</FormFieldLabel>
            <input v-model="categoryDialog.form.code" placeholder="如 practice_flow">
          </label>
          <label>
            <FormFieldLabel :required="false">父级</FormFieldLabel>
            <el-select v-model="categoryDialog.form.parent_id" clearable filterable placeholder="顶级">
              <el-option v-for="item in flatCategories" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false">排序</FormFieldLabel>
            <input v-model="categoryDialog.form.sort" type="number">
          </label>
        </div>
        <template #footer>
          <el-button @click="closeCategoryDialog">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="saving" @click="saveCategory">保存分类</el-button>
        </template>
    </OperationDialog>

    <OperationDialog :visible="historyDialog.visible" title="版本记录" dialog-class="history-dialog" @close="historyDialog.visible = false">
        <el-table width-storage-key="doc-center:historyDialog-items" local-pagination :data="historyDialog.items" height="100%" stripe>
          <el-table-column type="index" label="序号" width="66" align="center" />
          <el-table-column prop="version" label="版本" width="90" />
          <el-table-column prop="title" label="标题" min-width="180" />
          <el-table-column prop="change_note" label="说明" min-width="220" />
          <el-table-column prop="editor_name" label="维护人" width="120" />
          <el-table-column prop="created_at" label="时间" width="168" />
        </el-table>
    </OperationDialog>
  </section>
</template>

<script setup>
import { useListOrder } from '../utils/tableOrder';
import { useBusinessRecords } from '../../../shared/businessRecords';
import BusinessCardList from '../../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../../shared/components/BusinessRecordCheck.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import FilterToolbar from './FilterToolbar.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { sanitizeRichHtml } from '../../../shared/richHtml';
import { BookOpen, FileClock, Plus, RefreshCw, Save, Search } from '@lucide/vue';
import {
  deleteDocArticle,
  fetchDocCategories,
  fetchDocDetail,
  fetchDocHistory,
  fetchDocList,
  saveDocArticle,
  saveDocCategory,
} from '../api/system';
import OperationDialog from './OperationDialog.vue';
import { tableSequence } from '../utils/table';

const articleOrder = useListOrder(page => loadArticles(page));

const { enabled: directListDelete } = useBusinessRecords('doc.article');
const props = defineProps({
  canManage: {
    type: Boolean,
    default: false,
  },
});

const loading = ref(false);
const saving = ref(false);
const articleLoading = ref(false);
const articleError = ref('');
const articleReady = ref(true);
let editorRevision = 0;
let listRevision = 0;
let detailRevision = 0;
let alive = true;
const message = ref('');
const categories = ref([]);
const articles = ref([]);
const selectedArticle = ref(null);
const preview = ref(null);
const articleEditorRef = ref(null);
const filters = reactive({
  category_id: '',
  status: 'all',
  keyword: '',
});
const roleOptions = [
  { value: 'all', label: '全员' },
  { value: 'admin', label: '管理员' },
  { value: 'teacher', label: '教师' },
  { value: 'student', label: '学生' },
  { value: 'enterprise', label: '企业' },
];
const pagination = reactive({
  page: 1,
  page_size: 20,
  total: 0,
});
const articleDialog = reactive({
  visible: false,
  form: emptyArticleForm(),
});
const categoryDialog = reactive({
  visible: false,
  form: emptyCategoryForm(),
});
const historyDialog = reactive({
  visible: false,
  items: [],
});

const flatCategories = computed(() => flattenCategories(categories.value));

onMounted(reload);
onBeforeUnmount(() => { alive = false; editorRevision++; listRevision++; detailRevision++; });

async function categoriesDeleted({ ids }) {
  if (ids.includes(Number(filters.category_id))) filters.category_id = '';
  await reload();
}
async function reload() {
  await loadCategories();
  await loadArticles(1);
}

async function loadCategories() {
  if (!alive) return;
  try {
    const data = await fetchDocCategories();
    if (!alive) return;
    categories.value = data.tree || data.items || [];
  } catch (error) {
    message.value = error.message;
  }
}

async function loadArticles(page = 1) {
  if (!alive) return;
  const ticket = ++listRevision;
  detailRevision++;
  loading.value = true;
  message.value = '';
  try {
    const data = await fetchDocList({
      ...articleOrder.listSort,
      page,
      page_size: pagination.page_size,
      category_id: filters.category_id || '',
      status: filters.status,
      keyword: filters.keyword,
    });
    if (!alive || ticket !== listRevision) return;
    articles.value = data.items || [];
    Object.assign(pagination, data.pagination || {});
    if (selectedArticle.value && !articles.value.some(item => Number(item.id) === Number(selectedArticle.value.id))) {
      selectedArticle.value = null;
    }
    if (!selectedArticle.value && articles.value.length) {
      await openDetail(articles.value[0]);
    }
  } catch (error) {
    if (alive && ticket === listRevision) message.value = error.message;
  } finally {
    if (alive && ticket === listRevision) loading.value = false;
  }
}

async function openDetail(row, reveal = false) {
  if (!alive) return;
  const ticket = ++detailRevision;
  try {
    const data = await fetchDocDetail(row.id);
    if (!alive || ticket !== detailRevision) return;
    selectedArticle.value = data.article;
    if (reveal) {
      await nextTick();
      preview.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  } catch (error) {
    if (alive && ticket === detailRevision) message.value = error.message;
  }
}

function setCategory(id) {
  filters.category_id = id;
  selectedArticle.value = null;
  loadArticles(1);
}

function openArticleDialog(row = null) {
  if (!props.canManage || saving.value) return;
  const ticket = ++editorRevision;
  articleDialog.form = row ? {
    id: row.id,
    category_id: row.category_id || '',
    title: row.title || '',
    version: row.version || '1.0',
    status: row.status || 'draft',
    visible_roles: Array.isArray(row.visible_roles) && row.visible_roles.length ? row.visible_roles : defaultVisibleRoles(row),
    content: selectedArticle.value?.id === row.id ? selectedArticle.value.content : '',
    change_note: '更新文档',
  } : emptyArticleForm();
  const target = articleDialog.form;
  articleError.value = '';
  articleLoading.value = Boolean(row && target.content === '');
  articleReady.value = !articleLoading.value;
  if (row && articleDialog.form.content === '') {
    fetchDocDetail(row.id).then((data) => {
      if (!alive || ticket !== editorRevision || !articleDialog.visible || !props.canManage) return;
      target.content = sanitizeRichHtml(data.article?.content);
      articleReady.value = true;
      nextTick(syncArticleEditorDom);
    }).catch((error) => {
      if (alive && ticket === editorRevision) articleError.value = error.message;
    }).finally(() => { if (alive && ticket === editorRevision) articleLoading.value = false; });
  }
  articleDialog.visible = true;
  nextTick(syncArticleEditorDom);
}

function closeArticleDialog() {
  if (saving.value) return;
  editorRevision++;
  articleLoading.value = false;
  articleDialog.visible = false;
}

async function saveArticle() {
  if (!props.canManage || saving.value || !articleReady.value || !articleDialog.visible) return;
  syncArticleEditor();
  saving.value = true;
  message.value = '';
  try {
    const data = await saveDocArticle(articleDialog.form);
    articleDialog.visible = false;
    await loadArticles(pagination.page || 1);
    if (data.article) {
      selectedArticle.value = data.article;
    }
    message.value = '已保存';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

function activeArticleEditor() {
  const editor = articleEditorRef.value;
  return Array.isArray(editor) ? editor.at(-1) : editor;
}

function syncArticleEditorDom() {
  const editor = activeArticleEditor();
  const content = sanitizeRichHtml(articleDialog.form.content);
  if (editor && editor.innerHTML !== content) {
    editor.innerHTML = content;
  }
}

function syncArticleEditor() {
  const editor = activeArticleEditor();
  articleDialog.form.content = sanitizeRichHtml(editor?.innerHTML);
}

function pasteArticle(event) {
  event.preventDefault();
  if (!props.canManage || saving.value || !articleReady.value) return;
  const html = event.clipboardData?.getData('text/html');
  if (html) document.execCommand('insertHTML', false, sanitizeRichHtml(html));
  else document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
  syncArticleEditor();
}

function applyArticleFormat(command) {
  if (!props.canManage || saving.value || !articleReady.value) return;
  const editor = activeArticleEditor();
  if (!editor) {
    return;
  }
  editor.focus();
  document.execCommand(command, false, null);
  syncArticleEditor();
}

function applyArticleBlock(tagName) {
  if (!props.canManage || saving.value || !articleReady.value) return;
  const editor = activeArticleEditor();
  if (!editor) {
    return;
  }
  editor.focus();
  document.execCommand('formatBlock', false, tagName);
  syncArticleEditor();
}

function insertArticleTemplate() {
  if (!props.canManage || saving.value || !articleReady.value) return;
  const editor = activeArticleEditor();
  const html = articleTemplateHtml();
  if (!editor) {
    articleDialog.form.content = html;
    return;
  }

  editor.focus();
  if (!stripHtml(articleDialog.form.content).trim()) {
    editor.innerHTML = html;
  } else {
    document.execCommand('insertHTML', false, html);
  }
  syncArticleEditor();
}

async function deleteArticle(row) {
  if (!props.canManage || saving.value) return;
  if (!directListDelete.value && !window.confirm(`确认删除文档「${row.title}」？`)) {
    return;
  }
  saving.value = true;
  message.value = '';
  try {
    await deleteDocArticle(row.id);
    if (selectedArticle.value?.id === row.id) {
      selectedArticle.value = null;
    }
    await loadArticles(1);
    message.value = '已删除';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

function openCategoryDialog() {
  if (!props.canManage || saving.value) return;
  categoryDialog.form = emptyCategoryForm();
  categoryDialog.visible = true;
}

function closeCategoryDialog() {
  if (saving.value) return;
  categoryDialog.visible = false;
}

async function saveCategory() {
  if (!props.canManage || saving.value || !categoryDialog.visible) return;
  saving.value = true;
  message.value = '';
  try {
    const data = await saveDocCategory(categoryDialog.form);
    categories.value = data.categories?.tree || data.categories?.items || [];
    categoryDialog.visible = false;
    message.value = '分类已保存';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function loadHistory(articleId) {
  if (!props.canManage) return;
  historyDialog.visible = true;
  historyDialog.items = [];
  try {
    const data = await fetchDocHistory(articleId);
    historyDialog.items = data.items || [];
  } catch (error) {
    message.value = error.message;
  }
}

function emptyArticleForm() {
  return {
    id: null,
    category_id: '',
    title: '',
    version: '1.0',
    visible_roles: ['all'],
    status: 'draft',
    content: articleTemplateHtml(),
    change_note: '新增文档',
  };
}

function defaultVisibleRoles(row) {
  const code = row?.category_code || '';
  if (code === 'admin_help') {
    return ['admin'];
  }
  if (code === 'teacher_help') {
    return ['teacher', 'admin'];
  }
  if (code === 'student_help') {
    return ['student', 'teacher', 'admin'];
  }
  return ['all'];
}

function syncArticleVisibleRolesByCategory() {
  const category = flatCategories.value.find(item => Number(item.id) === Number(articleDialog.form.category_id));
  articleDialog.form.visible_roles = defaultVisibleRoles({
    category_code: category?.code || '',
  });
}

function articleTemplateHtml() {
  return '<h3>操作流程</h3><p></p><h3>常见问题</h3><p></p>';
}

function stripHtml(content) {
  const element = document.createElement('div');
  element.innerHTML = sanitizeRichHtml(content);
  return element.textContent || element.innerText || '';
}

function emptyCategoryForm() {
  return {
    id: null,
    parent_id: '',
    name: '',
    code: '',
    icon: 'BookOpen',
    sort: 0,
    status: 'enabled',
  };
}

function flattenCategories(items, level = 0) {
  const rows = [];
  (items || []).forEach((item) => {
    rows.push({
      ...item,
      name: `${'　'.repeat(level)}${item.name}`,
    });
    rows.push(...flattenCategories(item.children || [], level + 1));
  });
  return rows;
}

function articleStatusText(status) {
  const names = {
    draft: '草稿',
    published: '已发布',
    archived: '已归档',
  };
  return names[status] || status || '-';
}

function statusTagType(status) {
  if (status === 'published') {
    return 'success';
  }
  if (status === 'archived') {
    return 'info';
  }
  return 'warning';
}
</script>

<style scoped>
.doc-center-panel {
  container: doc-center / inline-size;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(290px, 1fr) auto;
  overflow: auto;
}
.doc-layout {
  grid-template-columns: 176px minmax(0, 1fr) minmax(270px, 36%);
  grid-template-rows: minmax(340px, 1fr);
  overflow: auto;
}
.support-table, .support-detail { min-width: 0; }
.support-detail { overflow-wrap: anywhere; }
.file-pagination { flex-wrap: wrap; gap: 6px; }
.business-category-option { display: flex; align-items: center; gap: 4px; min-width: 0; }
.business-category-option .category-choice { flex: 1; }
.category-choice svg { flex: none; }
.category-choice span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.support-side :deep(.business-card-actions) { gap: 4px 8px; margin-bottom: 4px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.support-toolbar.list-toolbar {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.list-filter-controls {
  flex: 1 1 420px;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.list-filter-controls :deep(.shared-filter-fields > .el-select) { width: 150px; max-width: 100%; }
.list-filter-controls :deep(.shared-filter-fields > .el-input) { width: 250px; max-width: 100%; }

.list-toolbar :deep(.el-button) {
  height: var(--control-height);
  margin: 0;
}

@container doc-center (max-width: 960px) {
  .doc-layout {
    grid-template-columns: minmax(0, 1fr) minmax(236px, 36%);
    grid-template-rows: max-content minmax(280px, 1fr);
  }
  .support-side {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
  }
  .support-side > * { flex: none; }
  .support-side > .category-choice { width: auto; }
  .support-side > .business-category-option { max-width: min(220px, 85%); }
  .support-side :deep(.business-card-actions) {
    margin: 0;
    padding: 0 8px 0 0;
    border: 0;
    border-right: 1px solid var(--line);
  }
}
@container doc-center (max-width: 610px) {
  .doc-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: max-content minmax(340px, 1fr) minmax(275px, 1fr);
  }
}
</style>
