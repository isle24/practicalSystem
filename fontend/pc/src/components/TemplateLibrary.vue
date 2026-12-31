<template>
  <section class="support-panel template-library-panel">
    <TextTabs
      :model-value="activeTab"
      :items="templateTabs"
      class="template-library-tabs"
      @update:model-value="setActiveTab"
    />
    <PageHeading
      :view-key="activeTab"
      :description="activeTab === 'word' ? '维护社会实践的 Word 填报模板。网页预览与正式导出共用同一版式。' : activeTab === 'message' ? '学生提交、教师审核和通过后修改时使用的待办与消息模板。' : '供各项业务使用的 Word、PDF 等材料文件模板。'"
      :hint="activeTab === 'word' ? '新版本用于首次保存的材料，已有资料和归档保留原版。' : activeTab === 'message' ? '学校已有默认流程模板，管理员可按需编辑。' : (canViewMessageTemplates ? '流程审核的待办和消息可切换到「流程审核待办/消息模板」维护。' : undefined)"
    >
      <template v-if="activeTab === 'file'">
        <el-button :icon="RefreshCw" :loading="loading" @click="reload">刷新</el-button>
        <el-button v-if="canManage" :icon="Plus" @click="openCategoryDialog">分类</el-button>
        <el-button v-if="canManage" type="primary" :icon="Upload" @click="openTemplateDialog()">上传模板</el-button>
      </template>
      <el-button v-else-if="activeTab === 'message' && canManageMessageTemplates" :icon="RefreshCw" :loading="messageSyncing" @click="syncDefaultMessageTemplates">
        同步默认流程模板
      </el-button>
    </PageHeading>

    <div v-if="activeTab === 'file'" class="support-toolbar list-toolbar">
      <FilterToolbar class="list-filter-controls" :values="filters">
        <el-select v-model="filters.category_id" clearable filterable placeholder="全部分类" @change="loadTemplates(1)">
          <el-option v-for="item in categories" :key="item.id" :label="item.name" :value="item.id" />
        </el-select>
        <el-select v-model="filters.business_code" clearable placeholder="全部业务" @change="loadTemplates(1)">
          <el-option v-for="item in businessOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-select v-model="filters.material_type" clearable filterable placeholder="全部材料" @change="loadTemplates(1)">
          <el-option v-for="item in materialOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-select v-model="filters.scope_type" clearable placeholder="全部层级" @change="loadTemplates(1)">
          <el-option v-for="item in scopeOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-input v-model="filters.keyword" clearable placeholder="搜索模板、说明、分类" @keyup.enter="loadTemplates(1)" />
        <template #actions><el-button type="primary" :icon="Search" :loading="loading" @click="loadTemplates(1)">查询</el-button></template>
      </FilterToolbar>
    </div>

    <div v-if="activeTab === 'file'" class="template-categories">
      <BusinessCardList resource="template.category" :rows="categories" @deleted="categoriesDeleted">
        <div class="template-category-strip">
          <button type="button" class="category-choice" :class="{ active: !filters.category_id }" @click="setCategory('')">全部</button>
          <span v-for="item in categories" :key="item.id" class="business-category-option">
            <button
              type="button"
              class="category-choice"
              :class="{ active: Number(filters.category_id) === Number(item.id) }"
              @click="setCategory(item.id)"
            >
              {{ item.name }}
            </button>
            <BusinessRecordCheck :row="item" />
          </span>
        </div>
      </BusinessCardList>
    </div>

    <section v-if="activeTab === 'file'" class="support-table">
      <el-table collapsible-filters v-bind="templateOrder" width-storage-key="template-library:templates" :data="templates" delete-resource="template.item" @records-deleted="loadTemplates(1)" height="100%" stripe v-loading="loading">
        <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, pagination)" />
        <template #empty>
          <div class="template-empty-state">
            <strong>暂无材料文件模板</strong>
            <span>这里仅显示 Word、PDF 等材料文件；流程审核的待办和消息模板在“流程审核待办/消息模板”中维护。</span>
            <div>
              <el-button v-if="canViewMessageTemplates" type="primary" @click="setActiveTab('message')">
                查看流程审核待办/消息模板
              </el-button>
              <el-button v-if="canManage" @click="openTemplateDialog()">上传材料文件模板</el-button>
            </div>
          </div>
        </template>
        <el-table-column column-key="name" label="模板" min-width="260">
          <template #default="{ row }">
            <div class="template-cell">
              <FileText :size="18" />
              <span>
                <strong>{{ row.name }}</strong>
                <small>{{ row.description || '无说明' }}</small>
              </span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="category_name" label="分类" width="150" />
        <el-table-column column-key="business_code" label="业务用途" min-width="190">
          <template #default="{ row }">
            <div class="template-purpose-cell">
              <strong>{{ businessText(row.business_code) }}</strong>
              <small>{{ materialText(row.material_type) }} · {{ scopeText(row.scope_type) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column column-key="practice_types" label="适用类型" min-width="150">
          <template #default="{ row }">{{ practiceTypesText(row.practice_types) }}</template>
        </el-table-column>
        <el-table-column prop="version" label="版本" width="90" />
        <el-table-column column-key="file_name" label="文件" min-width="180">
          <template #default="{ row }">
            {{ row.file?.download_name || row.file?.name || '-' }}
          </template>
        </el-table-column>
        <el-table-column column-key="size" label="大小" width="100">
          <template #default="{ row }">
            {{ formatFileSize(row.file?.size) }}
          </template>
        </el-table-column>
        <el-table-column prop="download_count" label="下载" width="80" />
        <el-table-column prop="updated_at" label="更新时间" width="168" />
        <el-table-column row-actions label="操作">
          <template #default="{ row }">
            <el-button link type="primary" @click="downloadTemplate(row)">下载</el-button>
            <el-button link type="primary" @click="downloadTemplate(row, true)">预览</el-button>
            <el-button v-if="canManage" link type="primary" @click="openTemplateDialog(row)">编辑</el-button>
            <el-button v-if="canManage" link type="danger" @click="deleteTemplate(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="file-pagination">
        <span>共 {{ pagination.total }} 个模板</span>
        <ListPagination
          size="small"
          layout="prev, pager, next"
          :current-page="pagination.page"
          v-model:page-size="pagination.page_size"
          :total="pagination.total"
          @current-change="loadTemplates"
        />
      </div>
    </section>

    <WordTemplateEditor v-else-if="activeTab === 'word' && canManage" />
    <section v-else class="support-table message-template-support">
      <div class="message-template-library-toolbar list-toolbar">
        <FilterToolbar class="list-filter-controls" :values="messageFilters">
          <el-select v-model="messageFilters.type" placeholder="请选择消息类型" @change="loadMessageTemplates(1)">
            <el-option
              v-for="item in messageTemplateTypeOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <el-select v-model="messageFilters.status" placeholder="请选择状态" @change="loadMessageTemplates(1)">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="enabled" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-input v-model="messageFilters.keyword" clearable placeholder="搜索名称、编码、内容" @keyup.enter="loadMessageTemplates(1)" />
          <template #actions><el-button type="primary" :icon="Search" :loading="messageLoading" @click="loadMessageTemplates(1)">查询</el-button></template>
        </FilterToolbar>
      </div>

      <el-table collapsible-filters v-bind="messageOrder" width-storage-key="template-library:messageTemplates" :data="messageTemplates" delete-resource="message.template" @records-deleted="loadMessageTemplates(1)" height="100%" stripe v-loading="messageLoading">
        <el-table-column type="index" label="序号" width="66" align="center" :index="index => tableSequence(index, messagePagination)" />
        <template #empty>
          <div class="template-empty-state">
            <strong>{{ messageTemplateEmptyTitle }}</strong>
            <span>{{ messageTemplateEmptyText }}</span>
            <el-button
              v-if="canManageMessageTemplates"
              type="primary"
              :loading="messageSyncing"
              @click="syncDefaultMessageTemplates"
            >
              同步默认流程模板
            </el-button>
          </div>
        </template>
        <el-table-column prop="name" label="模板名称" min-width="170" />
        <el-table-column prop="code" label="模板编码" min-width="210" show-overflow-tooltip />
        <el-table-column column-key="type" label="类型" width="100">
          <template #default="{ row }">{{ messageTypeText(row.type) }}</template>
        </el-table-column>
        <el-table-column column-key="level" label="级别" width="90">
          <template #default="{ row }">{{ messageLevelText(row.level) }}</template>
        </el-table-column>
        <el-table-column prop="title_tpl" label="标题模板" min-width="220" show-overflow-tooltip />
        <el-table-column prop="content_tpl" label="内容模板" min-width="320" show-overflow-tooltip />
        <el-table-column column-key="status" label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'enabled' ? 'success' : 'info'" size="small">
              {{ row.status === 'enabled' ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column row-actions label="操作">
          <template #default="{ row }">
            <el-button v-if="canManageMessageTemplates" link type="primary" @click="openMessageTemplateDialog(row)">
              编辑
            </el-button>
            <span v-else>-</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="file-pagination">
        <span>共 {{ messagePagination.total }} 个流程审核待办/消息模板</span>
        <ListPagination
          size="small"
          layout="prev, pager, next"
          :current-page="messagePagination.page"
          v-model:page-size="messagePagination.page_size"
          :total="messagePagination.total"
          @current-change="loadMessageTemplates"
        />
      </div>
    </section>

    <small v-if="message">{{ message }}</small>

    <OperationDialog
      :visible="messageTemplateDialog.visible"
      title="编辑流程消息模板"
      dialog-class="message-template-edit-dialog"
      :busy="messageSaving"
      @close="closeMessageTemplateDialog"
    >
        <div class="message-template-edit-body">
          <label>
            <FormFieldLabel :required="true">模板名称</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.name" maxlength="180" />
          </label>
          <label>
            <span>模板编码</span>
            <el-input v-model="messageTemplateDialog.form.code" disabled maxlength="120" />
          </label>
          <label>
            <FormFieldLabel :required="false">消息类型</FormFieldLabel>
            <el-select v-model="messageTemplateDialog.form.type" placeholder="请选择消息类型">
              <el-option
                v-for="item in messageTemplateTypeOptions.filter(option => option.value !== 'all')"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false">消息级别</FormFieldLabel>
            <el-select v-model="messageTemplateDialog.form.level" placeholder="请选择消息级别">
              <el-option label="普通" value="normal" />
              <el-option label="重要" value="important" />
              <el-option label="紧急" value="urgent" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false">状态</FormFieldLabel>
            <el-switch
              v-model="messageTemplateDialog.form.status"
              active-value="enabled"
              inactive-value="disabled"
              active-text="启用"
              inactive-text="停用"
            />
          </label>
          <label>
            <FormFieldLabel :required="false">排序</FormFieldLabel>
            <el-input v-model.number="messageTemplateDialog.form.sort" type="number" />
          </label>
          <label>
            <FormFieldLabel :required="false" help="站内消息固定保留。校级管理员可设置短信。">发送渠道</FormFieldLabel>
            <el-checkbox-group v-model="messageTemplateDialog.form.channels">
              <el-checkbox value="internal" disabled>站内消息</el-checkbox>
              <el-checkbox value="wechat">企业微信</el-checkbox>
              <el-checkbox value="sms" :disabled="!canConfigureSmsTemplates">短信</el-checkbox>
            </el-checkbox-group>
          </label>
          <label class="wide">
            <FormFieldLabel :required="true">标题模板</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.title_tpl" maxlength="255" show-word-limit />
          </label>
          <label class="wide">
            <FormFieldLabel :required="true">内容模板</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.content_tpl" type="textarea" :rows="4" />
          </label>
          <label class="wide">
            <FormFieldLabel :required="false">跳转地址模板</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.link_url_tpl" placeholder="#panel={module_key}:{panel_key}" />
          </label>
          <label class="wide">
            <FormFieldLabel :required="false" help="填写时须为有效 JSON">变量说明 JSON</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.variables_text" type="textarea" :rows="5" />
          </label>
          <label class="wide">
            <FormFieldLabel :required="false">说明</FormFieldLabel>
            <el-input v-model="messageTemplateDialog.form.description" type="textarea" :rows="2" maxlength="500" show-word-limit />
          </label>
        </div>
        <template #footer>
          <el-button @click="closeMessageTemplateDialog">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="messageSaving" @click="saveMessageTemplateDialog">保存</el-button>
        </template>
    </OperationDialog>

    <OperationDialog
      :visible="templateDialog.visible"
      :title="templateDialog.form.id ? '编辑模板' : '上传模板'"
      dialog-class="template-edit-dialog"
      :busy="saving"
      @close="closeTemplateDialog"
    >
        <div class="operation-form">
          <label>
            <FormFieldLabel :required="true">模板名称</FormFieldLabel>
            <input v-model="templateDialog.form.name">
          </label>
          <label>
            <FormFieldLabel :required="false">分类</FormFieldLabel>
            <el-select v-model="templateDialog.form.category_id" clearable filterable placeholder="选择分类">
              <el-option v-for="item in categories" :key="item.id" :label="item.name" :value="item.id" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false" help="留空使用 1.0">版本</FormFieldLabel>
            <input v-model="templateDialog.form.version">
          </label>
          <label>
            <FormFieldLabel :required="false">状态</FormFieldLabel>
            <el-switch
              v-model="templateDialog.form.flag"
              active-value="on"
              inactive-value="off"
              active-text="启用"
              inactive-text="停用"
            />
          </label>
          <label>
            <FormFieldLabel :required="false">业务编码</FormFieldLabel>
            <el-select v-model="templateDialog.form.business_code" clearable filterable allow-create default-first-option placeholder="选择或输入业务编码">
              <el-option v-for="item in businessOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false">材料类型</FormFieldLabel>
            <el-select v-model="templateDialog.form.material_type" clearable filterable placeholder="选择材料类型">
              <el-option v-for="item in materialOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </label>
          <label>
            <FormFieldLabel :required="false">材料层级</FormFieldLabel>
            <el-select v-model="templateDialog.form.scope_type" clearable placeholder="选择材料层级">
              <el-option v-for="item in scopeOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </label>
          <label class="span-2">
            <FormFieldLabel :required="false" help="未选择时适用全部实习类型">适用实习类型</FormFieldLabel>
            <el-select v-model="templateDialog.form.practice_types" multiple collapse-tags collapse-tags-tooltip clearable placeholder="全部类型">
              <el-option v-for="item in practiceTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </label>
          <label class="span-2">
            <FormFieldLabel :required="false">说明</FormFieldLabel>
            <textarea v-model="templateDialog.form.description" rows="3" />
          </label>
          <div class="span-2 template-upload-row">
            <FormFieldLabel :required="true">模板文件</FormFieldLabel>
            <button type="button" @click="chooseFile">
              <Upload :size="16" />
              <strong>{{ templateDialog.fileName || '选择文件' }}</strong>
            </button>
            <small>{{ templateDialog.form.file_id ? `文件ID：${templateDialog.form.file_id}` : '支持 doc/docx/xls/xlsx/pdf/ppt/zip/txt/csv' }}</small>
            <input ref="fileInputRef" type="file" hidden @change="handleFileSelected">
          </div>
        </div>
        <template #footer>
          <el-button @click="closeTemplateDialog">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="saving" @click="saveTemplate">保存</el-button>
        </template>
    </OperationDialog>

    <OperationDialog
      :visible="categoryDialog.visible"
      title="模板分类"
      dialog-class="category-edit-dialog"
      :busy="saving"
      @close="categoryDialog.visible = false"
    >
        <div class="operation-form">
          <label>
            <FormFieldLabel :required="true">分类名称</FormFieldLabel>
            <input v-model="categoryDialog.form.name">
          </label>
          <label>
            <FormFieldLabel :required="false">编码</FormFieldLabel>
            <input v-model="categoryDialog.form.code">
          </label>
          <label>
            <FormFieldLabel :required="false">排序</FormFieldLabel>
            <input v-model="categoryDialog.form.sort" type="number">
          </label>
          <label>
            <FormFieldLabel :required="false">状态</FormFieldLabel>
            <el-switch
              v-model="categoryDialog.form.flag"
              active-value="on"
              inactive-value="off"
              active-text="启用"
              inactive-text="停用"
            />
          </label>
          <label class="span-2">
            <FormFieldLabel :required="false">说明</FormFieldLabel>
            <textarea v-model="categoryDialog.form.description" rows="3" />
          </label>
        </div>
        <template #footer>
          <el-button @click="categoryDialog.visible = false">取消</el-button>
          <el-button type="primary" :icon="Save" :loading="saving" @click="saveCategory">保存分类</el-button>
        </template>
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
import { previewFile } from '../../../shared/filePreview';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { FileText, Plus, RefreshCw, Save, Search, Upload } from '@lucide/vue';
import { tableSequence } from '../utils/table';
import {
  deleteTemplateItem,
  downloadTemplateItem,
  fetchMessageTemplates,
  fetchTemplateCategories,
  fetchTemplateList,
  saveTemplateCategory,
  saveMessageTemplate,
  saveTemplateItem,
  syncMessageTemplates,
  uploadTemplateFile,
} from '../api/system';
import WordTemplateEditor from './WordTemplateEditor.vue';
import TextTabs from './TextTabs.vue';
import OperationDialog from './OperationDialog.vue';

const templateOrder = useListOrder(page => loadTemplates(page));
const messageOrder = useListOrder(page => loadMessageTemplates(page));

const { enabled: directListDelete } = useBusinessRecords('template.item');
const props = defineProps({
  canConfigureSmsTemplates: Boolean,
  canManage: {
    type: Boolean,
    default: false,
  },
  canViewMessageTemplates: {
    type: Boolean,
    default: false,
  },
  canManageMessageTemplates: {
    type: Boolean,
    default: false,
  },
});

const activeTab = ref(props.canViewMessageTemplates ? 'message' : 'file');
const templateTabs = computed(() => [
  ...(props.canViewMessageTemplates ? [{ key: 'message', label: '流程审核待办/消息模板' }] : []),
  { key: 'file', label: '材料文件模板' },
  ...(props.canManage ? [{ key: 'word', label: 'Word 填报模板' }] : []),
]);
const loading = ref(false);
const saving = ref(false);
const messageLoading = ref(false);
const messageSaving = ref(false);
const messageSyncing = ref(false);
const messageDefaultSynced = ref(false);
const message = ref('');
const categories = ref([]);
const templates = ref([]);
const messageTemplates = ref([]);
const fileInputRef = ref(null);
const filters = reactive({
  category_id: '',
  business_code: '',
  material_type: '',
  scope_type: '',
  keyword: '',
});
const businessOptions = [
  { label: '实习档案', value: 'internship_archive' },
];
const materialOptions = [
  { label: '实习计划', value: 'plan' },
  { label: '教学实习实施表', value: 'implementation_sheet' },
  { label: '实习教学大纲', value: 'syllabus' },
  { label: '实习指导书', value: 'guide' },
  { label: '实习情况登记表', value: 'registration' },
  { label: '指导教师工作报告', value: 'teacher_work_report' },
  { label: '实习周（日）志', value: 'journal' },
  { label: '实习/实训报告', value: 'report' },
  { label: '毕业实习报告', value: 'graduation_report' },
  { label: '毕业实习成绩鉴定表', value: 'graduation_appraisal' },
  { label: '成绩登记表', value: 'score_register' },
  { label: '学生实习安全承诺书', value: 'safety_commitment' },
];
const scopeOptions = [
  { label: '计划', value: 'plan' },
  { label: '任务', value: 'arrangement' },
  { label: '学生任务', value: 'student_task' },
  { label: '计划班级', value: 'plan_class' },
];
const practiceTypeOptions = [
  { label: '认识实习（校内）', value: 'cognition_internal' },
  { label: '认识实习（校外）', value: 'cognition_external' },
  { label: '专业实习（校内）', value: 'major_internal' },
  { label: '专业实习（校外）', value: 'major_external' },
  { label: '生产实习', value: 'production' },
  { label: '毕业实习', value: 'graduation' },
];
const messageFilters = reactive({
  type: 'all',
  status: 'enabled',
  keyword: '',
});
const messageTemplateTypeOptions = [
  { label: '全部类型', value: 'all' },
  { label: '系统通知', value: 'system' },
  { label: '待办提醒', value: 'todo' },
  { label: '处理结果', value: 'result' },
  { label: '预警提醒', value: 'alert' },
];
const pagination = reactive({
  page: 1,
  page_size: 20,
  total: 0,
});
const messagePagination = reactive({
  page: 1,
  page_size: 100,
  total: 0,
});

const messageTemplateEmptyTitle = computed(() => (
  hasMessageTemplateFilters() ? '当前筛选无流程模板' : '暂无启用流程审核待办/消息模板'
));
const messageTemplateEmptyText = computed(() => {
  if (hasMessageTemplateFilters()) {
    return '请调整类型、状态或关键词后重新查询。';
  }

  return props.canManageMessageTemplates
    ? '默认流程模板会自动写入学校业务库；学生提交、老师审核、通过后修改都会按启用模板发送待办和消息。'
    : '未读取到默认流程模板，请联系管理员同步。';
});
const templateDialog = reactive({
  visible: false,
  fileName: '',
  form: emptyTemplateForm(),
});
const messageTemplateDialog = reactive({
  visible: false,
  form: emptyMessageTemplateForm(),
});
const categoryDialog = reactive({
  visible: false,
  form: emptyCategoryForm(),
});

onMounted(reload);

watch(
  () => props.canViewMessageTemplates,
  async (canView) => {
    if (canView) {
      if (activeTab.value !== 'message') {
        activeTab.value = 'message';
      }
      await loadMessageTemplates(1);
      return;
    }

    if (activeTab.value === 'message') {
      activeTab.value = 'file';
      await reload();
    }
  }
);

async function categoriesDeleted({ ids }) {
  if (ids.includes(Number(filters.category_id))) filters.category_id = '';
  await reload();
}
async function reload() {
  if (activeTab.value === 'message') {
    await loadMessageTemplates(1);
    return;
  }

  await loadCategories();
  await loadTemplates(1);
}

async function setActiveTab(tab) {
  activeTab.value = tab;
  message.value = '';
  if (tab === 'word') return;
  if (tab === 'message') {
    await loadMessageTemplates(1);
    return;
  }

  if (!categories.value.length) {
    await loadCategories();
  }
  await loadTemplates(1);
}

async function loadCategories() {
  try {
    const data = await fetchTemplateCategories();
    categories.value = data.items || [];
  } catch (error) {
    message.value = error.message;
  }
}

async function loadTemplates(page = 1) {
  loading.value = true;
  message.value = '';
  try {
    const data = await fetchTemplateList({
      ...templateOrder.listSort,
      page,
      page_size: pagination.page_size,
      category_id: filters.category_id || '',
      business_code: filters.business_code || '',
      material_type: filters.material_type || '',
      scope_type: filters.scope_type || '',
      keyword: filters.keyword,
    });
    templates.value = data.items || [];
    Object.assign(pagination, data.pagination || {});
  } catch (error) {
    message.value = error.message;
  } finally {
    loading.value = false;
  }
}

async function loadMessageTemplates(page = 1) {
  if (!props.canViewMessageTemplates || messageLoading.value) {
    return;
  }

  messageLoading.value = true;
  message.value = '';
  try {
    if (page === 1 && shouldSyncDefaultMessageTemplates()) {
      await ensureDefaultMessageTemplates();
    }
    let data = await fetchMessageTemplates({
      ...messageOrder.listSort,
      page,
      page_size: messagePagination.page_size,
      type: messageFilters.type,
      status: messageFilters.status,
      keyword: messageFilters.keyword,
    });
    const shouldAutoSync = page === 1
      && props.canManageMessageTemplates
      && (data.items || []).length === 0
      && messageFilters.type === 'all'
      && ['all', 'enabled'].includes(messageFilters.status)
      && !String(messageFilters.keyword || '').trim();
    if (shouldAutoSync) {
      await syncMessageTemplates();
      data = await fetchMessageTemplates({
      ...messageOrder.listSort,
        page,
        page_size: messagePagination.page_size,
        type: messageFilters.type,
        status: messageFilters.status,
        keyword: messageFilters.keyword,
      });
    }
    messageTemplates.value = data.items || [];
    Object.assign(messagePagination, data.pagination || {});
  } catch (error) {
    message.value = error.message;
  } finally {
    messageLoading.value = false;
  }
}

async function syncDefaultMessageTemplates() {
  if (!props.canManageMessageTemplates || messageSyncing.value) {
    return;
  }

  messageSyncing.value = true;
  message.value = '';
  try {
    const data = await syncMessageTemplates();
    messageDefaultSynced.value = true;
    await loadMessageTemplates(1);
    message.value = `已同步默认流程模板，当前系统模板 ${data.system_total || 0} 个`;
  } catch (error) {
    message.value = error.message;
  } finally {
    messageSyncing.value = false;
  }
}

async function ensureDefaultMessageTemplates() {
  if (!props.canManageMessageTemplates || messageDefaultSynced.value || messageSyncing.value) {
    return;
  }

  messageSyncing.value = true;
  try {
    await syncMessageTemplates();
    messageDefaultSynced.value = true;
  } finally {
    messageSyncing.value = false;
  }
}

function shouldSyncDefaultMessageTemplates() {
  return props.canManageMessageTemplates
    && !messageDefaultSynced.value
    && messageFilters.type === 'all'
    && ['all', 'enabled'].includes(messageFilters.status)
    && !String(messageFilters.keyword || '').trim();
}

function hasMessageTemplateFilters() {
  return messageFilters.type !== 'all'
    || !['all', 'enabled'].includes(messageFilters.status)
    || Boolean(String(messageFilters.keyword || '').trim());
}

function setCategory(id) {
  filters.category_id = id;
  loadTemplates(1);
}

function openTemplateDialog(row = null) {
  templateDialog.form = row ? {
    id: row.id,
    category_id: row.category_id || '',
    name: row.name || '',
    description: row.description || '',
    file_id: row.file_id || '',
    version: row.version || '1.0',
    flag: row.flag || 'on',
    status: row.status || 'enabled',
    business_code: row.business_code || '',
    material_type: row.material_type || '',
    scope_type: row.scope_type || '',
    practice_types: Array.isArray(row.practice_types) ? [...row.practice_types] : [],
  } : emptyTemplateForm();
  templateDialog.fileName = row?.file?.download_name || row?.file?.name || '';
  templateDialog.visible = true;
}

function openMessageTemplateDialog(row) {
  if (!props.canManageMessageTemplates) {
    message.value = '当前账号不能维护流程消息模板';
    return;
  }
  messageTemplateDialog.form = emptyMessageTemplateForm(row || {});
  messageTemplateDialog.visible = true;
}

function closeMessageTemplateDialog() {
  if (!messageSaving.value) {
    messageTemplateDialog.visible = false;
  }
}

function closeTemplateDialog() {
  templateDialog.visible = false;
}

function chooseFile() {
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
    fileInputRef.value.click();
  }
}

async function handleFileSelected(event) {
  const file = event.target?.files?.[0];
  if (!file) {
    return;
  }
  saving.value = true;
  message.value = '';
  try {
    const data = await uploadTemplateFile(file);
    templateDialog.form.file_id = data.file_id;
    templateDialog.fileName = data.name || file.name;
    if (!templateDialog.form.name) {
      templateDialog.form.name = file.name.replace(/\.[^.]+$/, '');
    }
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function saveTemplate() {
  saving.value = true;
  message.value = '';
  try {
    await saveTemplateItem(templateDialog.form);
    templateDialog.visible = false;
    await loadTemplates(pagination.page || 1);
    message.value = '已保存';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function saveMessageTemplateDialog() {
  if (!props.canManageMessageTemplates || messageSaving.value) {
    return;
  }

  const form = messageTemplateDialog.form;
  if (!String(form.name || '').trim()) {
    message.value = '请填写模板名称';
    return;
  }
  if (!String(form.code || '').trim()) {
    message.value = '模板编码不能为空';
    return;
  }
  if (!String(form.title_tpl || '').trim()) {
    message.value = '请填写标题模板';
    return;
  }
  if (!String(form.content_tpl || '').trim()) {
    message.value = '请填写内容模板';
    return;
  }

  let variables = {};
  try {
    variables = form.variables_text ? JSON.parse(form.variables_text) : {};
  } catch (error) {
    message.value = '变量说明 JSON 格式不正确';
    return;
  }

  messageSaving.value = true;
  message.value = '';
  try {
    await saveMessageTemplate({
      id: form.id,
      name: form.name,
      code: form.code,
      title_tpl: form.title_tpl,
      content_tpl: form.content_tpl,
      type: form.type,
      level: form.level,
      status: form.status,
      sort: form.sort,
      description: form.description,
      link_url_tpl: form.link_url_tpl,
      variables,
      ...(!form.id || form.channels.length !== form.saved_channels.length || form.channels.some(channel => !form.saved_channels.includes(channel))
        ? { channels: form.channels }
        : {}),
      is_system: form.is_system,
    });
    messageTemplateDialog.visible = false;
    await loadMessageTemplates(messagePagination.page || 1);
    message.value = '流程消息模板已保存';
  } catch (error) {
    message.value = error.message;
  } finally {
    messageSaving.value = false;
  }
}

async function deleteTemplate(row) {
  if (!directListDelete.value && !window.confirm(`确认删除模板「${row.name}」？`)) {
    return;
  }
  saving.value = true;
  message.value = '';
  try {
    await deleteTemplateItem(row.id);
    await loadTemplates(1);
    message.value = '已删除';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

async function downloadTemplate(row, preview = false) {
  message.value = '';
  try {
    const data = await downloadTemplateItem(row.id);
    if (data.url) {
      if (preview) previewFile({ url: data.url, file_id: data.file_id, name: data.download_name || data.file_name });
      else window.open(data.url, '_blank', 'noopener');
    }
    await loadTemplates(pagination.page || 1);
  } catch (error) {
    message.value = error.message;
  }
}

function openCategoryDialog() {
  categoryDialog.form = emptyCategoryForm();
  categoryDialog.visible = true;
}

async function saveCategory() {
  saving.value = true;
  message.value = '';
  try {
    const data = await saveTemplateCategory(categoryDialog.form);
    categories.value = data.categories?.items || [];
    categoryDialog.visible = false;
    message.value = '分类已保存';
  } catch (error) {
    message.value = error.message;
  } finally {
    saving.value = false;
  }
}

function emptyTemplateForm() {
  return {
    id: null,
    category_id: '',
    name: '',
    description: '',
    file_id: '',
    version: '1.0',
    flag: 'on',
    status: 'enabled',
    business_code: '',
    material_type: '',
    scope_type: '',
    practice_types: [],
  };
}

function optionText(options, value, fallback = '-') {
  return options.find(item => item.value === value)?.label || value || fallback;
}

function businessText(value) {
  return optionText(businessOptions, value, '通用模板');
}

function materialText(value) {
  return optionText(materialOptions, value, '未绑定材料');
}

function scopeText(value) {
  return optionText(scopeOptions, value, '通用层级');
}

function practiceTypesText(values) {
  if (!Array.isArray(values) || !values.length) return '全部类型';
  return values.map(value => optionText(practiceTypeOptions, value, value)).join('、');
}

function emptyMessageTemplateForm(row = {}) {
  const channels = Array.isArray(row.channels) ? row.channels : ['internal'];
  return {
    id: row.id || null,
    name: row.name || '',
    code: row.code || '',
    title_tpl: row.title_tpl || '',
    content_tpl: row.content_tpl || '',
    type: row.type || 'todo',
    level: row.level || 'important',
    status: row.status || 'enabled',
    sort: Number(row.sort || 100),
    description: row.description || '',
    link_url_tpl: row.link_url_tpl || '',
    variables_text: JSON.stringify(row.variables || {}, null, 2),
    is_system: Boolean(row.is_system),
    channels: ['internal', ...channels.filter(channel => channel !== 'internal')],
    saved_channels: ['internal', ...channels.filter(channel => channel !== 'internal')],
  };
}

function messageTypeText(type) {
  return {
    system: '系统通知',
    alert: '预警提醒',
    audit: '审核消息',
    todo: '待办提醒',
    result: '审核结果',
  }[type] || '系统通知';
}

function messageLevelText(level) {
  return {
    normal: '普通',
    important: '重要',
    urgent: '紧急',
  }[level] || '普通';
}

function emptyCategoryForm() {
  return {
    id: null,
    code: '',
    name: '',
    description: '',
    sort: 0,
    flag: 'on',
    status: 'enabled',
  };
}

function formatFileSize(size) {
  const value = Number(size || 0);
  if (!value) {
    return '-';
  }
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
</script>

<style scoped>
.template-library-panel { display: flex; flex-direction: column; }
.template-library-panel > .support-table { flex: 1; }
.message-template-support { grid-template-rows: auto minmax(0, 1fr) auto; }
.template-categories { display: grid; gap: 4px; min-width: 0; }
.business-category-option { display: inline-flex; align-items: center; gap: 2px; flex: none; }
.support-toolbar.list-toolbar,
.message-template-library-toolbar.list-toolbar {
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
</style>
