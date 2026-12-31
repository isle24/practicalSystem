<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { RefreshCw } from '@lucide/vue';
import { request } from '../api/client';
import { useListOrder } from '../utils/tableOrder';
import OperationDialog from './OperationDialog.vue';

const props = defineProps({
  resource: { type: String, required: true },
  refreshRequest: Number,
  canViewStudents: Boolean,
});
const emit = defineEmits(['open-sync', 'open-students']);
const administrative = props.resource === 'administrative_class';
const title = administrative ? '行政班' : '教学班';
const jobLabels = {
  queued: '等待执行', fetching: '拉取中', applying: '写入中', retry_wait: '等待重试',
  completed: '同步完成', completed_with_errors: '完成但有失败项', failed: '任务失败', cancelled: '已取消',
};
const labels = {
  flag: { on: '启用', off: '停用' },
  source_status: { active: '有效', disabled: '停用', missing: '本批次未出现', inactive: '已失效', deleted: '已删除' },
  mapping_status: { matched: '已匹配', pending: '待匹配', failed: '匹配失败' },
  semester: { 1: '第一学期', 2: '第二学期' },
  teacher_role: { main: '主讲', assistant: '辅讲' },
};
const dictionaries = Object.fromEntries(Object.entries(labels).map(([field, options]) =>
  [field, Object.entries(options).map(([value, label]) => ({ value, label }))]));
const columns = administrative ? [
  ['business_key', '行政班号', 142], ['class_name', '行政班名称', 192], ['class_grade', '年级', 104],
  ['college', '学院', 154], ['major', '专业', 158], ['student_count', '关联人数', 115],
  ['flag', '班级状态', 114], ['class_short_name', '班级简称', 134],
] : [
  ['teaching_class_name', '教学班名称', 230], ['business_key', '教学班 ID', 185],
  ['offering_year', '学年', 116], ['semester', '学期', 110], ['course_name', '课程名称', 176],
  ['course_code', '课程号', 124], ['open_dep_name', '开课学院', 164], ['teacher_names', '任课教师', 140],
  ['teacher_numbers', '教师工号', 130], ['source_status', '开课状态', 124], ['mapping_status', '学院匹配', 126],
];
columns.push(['synced_at', '最近同步时间', 176], ['last_job_id', '任务编号', 120]);
const rows = ref([]);
const pagination = ref({ page: 1, page_size: 20, total: 0 });
const order = useListOrder(load);
const loading = ref(false);
const error = ref('');
const job = ref(null);
const selected = ref(null);
const detail = ref(null);
const detailError = ref('');
let listRequest;
let detailRequest;

const emptyText = computed(() => {
  if (error.value || loading.value) return ' ';
  if (order.listSort.list_filters) return '没有符合条件的' + title + '，请调整筛选条件。';
  return '暂无成功同步的' + title + '，可前往教务同步查看任务记录。';
});

async function load(page = 1) {
  listRequest?.abort();
  const controller = listRequest = new AbortController();
  loading.value = true;
  error.value = '';
  const query = new URLSearchParams({ resource: props.resource, page, page_size: pagination.value.page_size, ...order.listSort });
  try {
    const data = await request('/education-sync/classes?' + query, { signal: controller.signal });
    if (controller.signal.aborted) return;
    rows.value = data.items;
    pagination.value = data.pagination;
    job.value = data.latest_job;
  } catch (err) {
    if (controller.signal.aborted) return;
    rows.value = [];
    job.value = null;
    pagination.value.total = 0;
    error.value = err.message;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

function closeDetail() {
  detailRequest?.abort();
  selected.value = null;
  detail.value = null;
  detailError.value = '';
}

async function compare(row) {
  closeDetail();
  selected.value = row;
  const controller = detailRequest = new AbortController();
  const query = new URLSearchParams({ resource: props.resource, id: row.id });
  try {
    const data = await request('/education-sync/class-detail?' + query, { signal: controller.signal });
    if (!controller.signal.aborted) detail.value = data;
  } catch (err) {
    if (!controller.signal.aborted) detailError.value = err.message;
  }
}

function display(value) {
  return value == null || value === '' ? '—' : String(value);
}

function cell(row, field) {
  return labels[field]?.[row[field]] ?? display(row[field]);
}

function linkIssue(row) {
  if (!row.local_id) return '未找到系统记录';
  if (row.business_key !== (administrative ? row.class_num : row.teaching_class_id)) return '编号不同';
  return '';
}

const comparisons = computed(() => {
  if (!detail.value) return [];
  const { source, current } = detail.value;
  const fields = administrative ? [
    ['行政班号', 'xzbh', current.class_num],
    ['行政班名称', 'xzbjmc', current.class_name],
    ['班级简称', 'bjjc', current.class_short_name],
    ['年级', 'sznj', [...new Set([current.class_grade, current.grade_code].filter(Boolean))].join(' · '), true],
    ['学院代码', 'jgdm', current.dep_code, true],
    ['学院名称', 'xymc', current.college],
    ['专业代码', 'zyh', current.profession_code],
    ['专业名称', 'zymc', current.major],
  ] : [
    ['教学班 ID', 'jxb_id', current.teaching_class_id],
    ['教学班名称', 'jxbmc', current.teaching_class_name],
    ['学年', 'xn', current.offering_year, true],
    ['学期', 'xq', cell(current, 'semester'), true],
    ['课程号', 'kch', current.course_code],
    ['课程名称', 'kcmc', current.course_name],
    ['开课学院代码', 'kkbm', current.open_dep_code],
    ['开课学院名称', 'kkbmc', current.open_dep_name],
    ['任课教师', 'jsxx', [current.teacher_names, current.teacher_numbers].filter(Boolean).join(' · '), true],
    ['授课类型', 'xsmc', current.teaching_type],
    ['起始周', 'qsz', current.start_week],
    ['结束周', 'zzz', current.end_week],
    ['上课时间', 'sksj', current.time_text],
    ['上课地点', 'jxdd', current.location],
    ['开课状态', 'kkzt', cell(current, 'source_status'), true],
  ];
  return fields.map(([label, key, value, mapped]) => ({
    label, source: display(source[key]), current: display(value),
    different: current.local_id && !mapped && display(source[key]).trim() !== display(value).trim(),
  }));
});

watch(() => props.refreshRequest, () => load(), { immediate: true });
onBeforeUnmount(() => {
  listRequest?.abort();
  detailRequest?.abort();
});
</script>

<template>
  <section class="admin-panel education-classes" :aria-label="title + '同步记录'">
    <PageHeading :title="title" description="列表显示系统当前值，点「核对」查看上次成功同步的教务原值。">
      <el-button :icon="RefreshCw" :loading="loading" @click="load(pagination.page)">刷新</el-button>
      <el-button @click="emit('open-sync', job)">{{ job ? '查看任务' : '前往教务同步' }}</el-button>
    </PageHeading>
    <div class="class-status">
      <span v-if="error" role="alert" class="attention">{{ error }}</span>
      <template v-else-if="job">
        <strong>最近任务 #{{ job.id }}</strong>
        <span :class="{ attention: ['failed', 'completed_with_errors'].includes(job.status) }">{{ jobLabels[job.status] || job.status }}</span>
        <span>接收 {{ job.received_count }}</span>
        <span>成功 {{ Number(job.created_count) + Number(job.updated_count) + Number(job.unchanged_count) }}</span>
        <span :class="{ attention: Number(job.failed_count) }">失败 {{ job.failed_count }}</span>
        <span>跳过 {{ job.skipped_count }}</span>
        <span v-if="Number(job.duplicate_count)">重复 {{ job.duplicate_count }}</span>
        <span>{{ job.finished_at }}</span>
      </template>
      <span v-else-if="!loading">暂无{{ title }}同步任务记录</span>
    </div>
    <div class="class-list" role="region" :aria-label="title + '列表'" :aria-busy="loading">
      <el-table v-bind="order" v-loading="loading" :data="rows" row-key="id" height="100%" stripe size="small"
        :width-storage-key="'education-sync:' + resource" :filter-dictionaries="dictionaries" :empty-text="emptyText">
        <el-table-column v-for="([field, label, width], index) in columns" :key="field" :prop="field"
          :label="label" :min-width="width" :fixed="index === 0 ? 'left' : false" show-overflow-tooltip>
          <template #default="{ row }">
            <template v-if="index === 0 && linkIssue(row)">
              <span class="attention link-issue">{{ linkIssue(row) }}</span>
              {{ cell(row, field) }}
            </template>
            <el-button v-else-if="field === 'student_count' && row.local_id && row.student_count > 0 && canViewStudents" link type="primary"
              :aria-label="'查看' + row.class_name + '的学生，共' + row.student_count + '人'" @click="emit('open-students', row.local_id)">
              {{ row.student_count }}
            </el-button>
            <template v-else>{{ cell(row, field) }}</template>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="84" fixed="right" align="center">
          <template #default="{ row }">
            <el-button type="primary" link :aria-label="'核对' + title + ' ' + row.business_key" @click="compare(row)">核对</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div class="class-footer">
      <span role="status">{{ loading || error ? '' : '共 ' + pagination.total + ' 个' + title }}</span>
      <ListPagination :current-page="pagination.page" v-model:page-size="pagination.page_size" :total="pagination.total"
        :disabled="loading" size="small" layout="prev, pager, next" @current-change="load" />
    </div>

    <OperationDialog :visible="!!selected" :title="title + '数据核对'" dialog-class="user-detail-dialog" @close="closeDetail">
      <div class="comparison" tabindex="0" role="region" :aria-label="title + '字段对照'">
        <div v-if="detailError" role="alert" class="attention">
          {{ detailError }} <el-button @click="compare(selected)">重试</el-button>
        </div>
        <template v-else-if="detail">
          <div class="class-status">
            <strong>同步任务 #{{ detail.current.last_job_id }}</strong>
            <span>{{ detail.current.synced_at }}</span>
            <template v-if="administrative && detail.current.local_id">
              <span>{{ cell(detail.current, 'flag') }}</span>
              <span>关联学生 {{ detail.current.student_count }} 人</span>
            </template>
            <span v-if="linkIssue(detail.current)" class="attention">{{ linkIssue(detail.current) }}</span>
          </div>
          <table>
            <caption>教务原值来自本班最近一次成功同步。{{ administrative ? '年级和学院代码按系统映射展示。' : '学年、学期、教师和开课状态按系统格式展示。' }}高亮表示可直接对照的字段文字不同。</caption>
            <thead><tr><th scope="col">字段</th><th scope="col">教务原值</th><th scope="col">系统当前值</th></tr></thead>
            <tbody>
              <tr v-for="item in comparisons" :key="item.label" :class="{ different: item.different }">
                <th scope="row">{{ item.label }}<small v-if="item.different">值不同</small></th>
                <td>{{ item.source }}</td>
                <td>{{ item.current }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="!detail.current.local_id">该班在系统中已无法找到，表中仅展示最近成功同步的教务原值。</p>
          <p v-else-if="administrative">关联人数按系统内已关联该行政班且未删除的学生档案统计。</p>
          <template v-else>
            <p v-if="detail.current.active_teachers?.length">
              当前有效的任课关系
              <span v-for="teacher in detail.current.active_teachers" :key="teacher.teacher_num" class="teacher">
                {{ cell(teacher, 'teacher_role') }} {{ teacher.name }}（{{ teacher.teacher_num }}）
              </span>
            </p>
            <p v-else>系统中没有有效的任课关系。</p>
            <p>开课学院{{ cell(detail.current, 'mapping_status') }}<template v-if="detail.current.college">，对应系统中的「{{ detail.current.college }}」</template>。</p>
            <p v-if="detail.current.class_composition">系统已记录的行政班组成包括 {{ detail.current.class_composition }}。</p>
            <p>教学班同步不提供学生选课名单。</p>
          </template>
        </template>
        <span v-else>正在读取教务原值…</span>
      </div>
    </OperationDialog>
  </section>
</template>

<style scoped>
.education-classes {
  min-width: 0;
  grid-template-rows: auto minmax(160px, 1fr) auto;
  overflow: auto;
}
.class-list { min-width: 0; min-height: 0; }
.class-status, .class-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 14px;
  color: var(--muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.class-status strong { color: var(--text); }
.class-footer { justify-content: space-between; padding-inline-end: 42px; }
.attention, .different small { color: var(--el-color-danger); }
.link-issue { display: block; }
.teacher { display: inline-block; margin-inline-start: 8px; color: var(--text); }
.comparison {
  min-height: 0;
  padding: 16px;
  overflow: auto;
  overscroll-behavior: contain;
  font-size: 13px;
  overflow-wrap: anywhere;
  line-height: 1.65;
}
.comparison table { width: 100%; table-layout: fixed; border-spacing: 0; }
.comparison caption, .comparison p { text-align: start; font-size: 12px; margin: 10px 0; color: var(--muted); }
.comparison th, .comparison td { text-align: start; padding: 8px 12px; border-bottom: 1px solid var(--line); white-space: pre-wrap; }
.comparison thead th { position: sticky; top: 0; background: var(--surface-2); }
.comparison th:first-child { width: 20%; }
.comparison .different { background: var(--el-color-warning-light-9); }
.different small { display: inline-block; margin-inline-start: 6px; }
</style>
