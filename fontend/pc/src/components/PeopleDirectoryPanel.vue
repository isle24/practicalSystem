<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { Orbit, RefreshCw } from '@lucide/vue';
import { filterAcademicClasses } from '../../../shared/academicCascade';
import { request } from '../api/client';
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import StudentClasses from './StudentClasses.vue';
import DirectoryAtlas from './directory/DirectoryAtlas.vue';

const props = defineProps({
  kind: { type: String, required: true },
  sessionKey: { type: String, required: true },
  classRequest: Object,
  canViewTimetable: Boolean,
  showAtlas: Boolean,
  blocked: Boolean,
});
const teachers = props.kind === 'teacher';
const title = teachers ? '教师列表' : '学生列表';
const endpoint = '/edu-data/' + props.kind + '-directory';
const academics = shallowRef(null);
const hasMajors = computed(() => !teachers || academics.value?.some(row => Number(row.profession_id) > 0));
const description = computed(() => teachers
  ? '按工号、姓名或所属组织查询已启用的教师档案。'
  : props.canViewTimetable ? '按学生档案查询，点击姓名查看各学期课表中的教学班。' : '按学号、姓名或所属年级、学院、专业和行政班查询。');
const statuses = { enabled: '启用', disabled: '停用' };
const collator = new Intl.Collator('zh-CN', { numeric: true });
const allColumns = teachers ? [
  { prop: 'teacher_name', label: '姓名', minWidth: 110, fixed: 'left' },
  { prop: 'teacher_num', label: '工号', minWidth: 126 },
  { prop: 'dep_name', label: '学院', minWidth: 160 },
  { prop: 'profession_name', label: '专业', minWidth: 160 },
  { prop: 'title', label: '职称', minWidth: 110, formatter: row => row.title || '—' },
] : [
  { prop: 'student_name', label: '姓名', minWidth: 94, fixed: 'left' },
  { prop: 'student_num', label: '学号', minWidth: 120 },
  { prop: 'grade_name', label: '年级', minWidth: 82 },
  { prop: 'dep_name', label: '学院', minWidth: 126 },
  { prop: 'profession_name', label: '专业', minWidth: 132 },
  { prop: 'class_name', label: '行政班', minWidth: 154 },
  { prop: 'class_num', label: '行政班号', minWidth: 130 },
  { prop: 'status', label: '档案状态', minWidth: 118, formatter: row => statuses[row.status] || row.status },
];
const columns = computed(() => hasMajors.value ? allColumns : allColumns.filter(column => column.prop !== 'profession_name'));
const filters = ref({});
const filterSession = ref(0);
const rows = shallowRef([]);
const pagination = ref({ page: 1, page_size: 20, total: 0 });
const loading = ref(false);
const error = ref('');
const student = ref(null);
const atlasOpen = ref(false);
let listRequest;

function choices(items, key, name, includeGrade = false) {
  const options = new Map();
  for (const item of items) {
    if (!(Number(item[key]) > 0)) continue;
    const label = item[name] || '未匹配（ID ' + item[key] + '）';
    const extra = key === 'class_id' ? item.class_num : includeGrade ? item.grade_name : '';
    const option = options.get(item[key]);
    if (!option) options.set(item[key], { value: item[key], label, extra });
    else if (option.extra !== extra) option.extra = '';
  }
  return [...options.values()].map(({ value, label, extra }) => ({ value, label: extra ? label + ' · ' + extra : label }))
    .sort((a, b) => collator.compare(a.label, b.label));
}

const fields = computed(() => {
  const all = academics.value || [];
  const { grade_id, dep_id } = filters.value;
  const byGrade = filterAcademicClasses({ classes: all }, { grade_id });
  const byCollege = filterAcademicClasses({ classes: byGrade }, { dep_id });
  const options = [{ key: 'dep_id', label: '学院', type: 'select', options: choices(byGrade, 'dep_id', 'dep_name') }];
  if (hasMajors.value) {
    options.push({ key: 'profession_id', label: '专业', type: 'select', options: choices(byCollege, 'profession_id', 'profession_name', !grade_id) });
  }
  if (!teachers) {
    options.unshift({ key: 'grade_id', label: '年级', type: 'select', options: choices(all, 'grade_id', 'grade_name').reverse() });
    options.push({ key: 'status', label: '档案状态', type: 'select', options: Object.entries(statuses).map(([value, label]) => ({ value, label })) });
  }
  return options;
});
const classOptions = computed(() => choices(filterAcademicClasses({ classes: academics.value || [] }, filters.value), 'class_id', 'class_name'));

function setFilter({ key, value }) {
  filters.value[key] = value ?? '';
  if (key === 'grade_id') filters.value.dep_id = '';
  if (['grade_id', 'dep_id'].includes(key)) filters.value.profession_id = '';
  if (['grade_id', 'dep_id', 'profession_id'].includes(key)) filters.value.class_id = '';
}

async function load(page = 1, refresh = false) {
  listRequest?.abort();
  const controller = listRequest = new AbortController();
  const query = new URLSearchParams({ ...filters.value, page, page_size: pagination.value.page_size });
  if (!academics.value || refresh) query.set('with_options', '1');
  loading.value = true;
  error.value = '';
  try {
    const data = await request(endpoint + '?' + query, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (data.academics) academics.value = data.academics;
    rows.value = data.items;
    pagination.value = data.pagination;
  } catch (reason) {
    if (controller.signal.aborted) return;
    error.value = reason.message;
    rows.value = [];
    pagination.value.total = 0;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

function resetList(classId) {
  filters.value = classId ? { class_id: classId } : {};
  load(1, Boolean(classId));
}

watch(() => props.classRequest, target => {
  atlasOpen.value = false;
  student.value = null;
  filterSession.value++;
  rows.value = [];
  pagination.value.total = 0;
  resetList(target?.sessionKey === props.sessionKey ? target.classId : null);
}, { immediate: true });
watch(() => props.canViewTimetable, allowed => { if (!allowed) student.value = null; });
watch(() => props.blocked, blocked => {
  if (blocked) {
    atlasOpen.value = false;
    student.value = null;
  }
});
onBeforeUnmount(() => listRequest?.abort());
</script>

<template>
  <section class="admin-panel user-admin-panel people-directory" :aria-label="title">
    <PageHeading :title="title" :description="description">
      <el-button v-if="showAtlas" type="primary" :icon="Orbit" :disabled="!academics || !!error || loading || blocked"
        aria-haspopup="dialog" title="从全部可见档案逐层浏览，保留当前列表筛选" @click="atlasOpen = true">3D 图谱</el-button>
      <el-button :icon="RefreshCw" :loading="loading" @click="load(pagination.page, true)">刷新</el-button>
    </PageHeading>
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <DataListPanel :key="filterSession" :columns="columns" :filters="fields" :filter-values="filters" :extra-filter-keys="teachers ? [] : ['class_id']"
      :rows="rows" :loading="loading" v-model:pagination="pagination" :storage-key="'practical:pc:columns:' + sessionKey + ':' + kind + 'Directory'"
      @filter-change="setFilter" @search="load()" @page-change="load" @reset="resetList()">
      <template v-if="!teachers" #filters>
        <el-select-v2 class="class-select" :model-value="filters.class_id || undefined" :options="classOptions"
          clearable filterable aria-label="行政班" placeholder="搜索行政班或班号"
          @update:model-value="value => setFilter({ key: 'class_id', value })" />
      </template>
      <template #cell-student_name="{ row }">
        <el-button v-if="canViewTimetable && row.student_num" link type="primary"
          :aria-label="'查看' + row.student_name + '的教学班'" @click="student = row">{{ row.student_name || row.student_num }}</el-button>
        <span v-else>{{ row.student_name || '—' }}</span>
      </template>
      <template v-for="field in (teachers ? ['dep', 'profession'] : ['grade', 'dep', 'profession', 'class'])" :key="field" #[`cell-${field}_name`]="{ row }">
        <span v-if="row[field + '_name']">{{ row[field + '_name'] }}</span>
        <span v-else class="unmatched">{{ row[field + '_id'] ? '未匹配（ID ' + row[field + '_id'] + '）' : '未关联' }}</span>
      </template>
    </DataListPanel>

    <DirectoryAtlas v-if="atlasOpen && showAtlas" :academics="academics" :kind="kind" :endpoint="endpoint"
      :can-view-timetable="!teachers && canViewTimetable" @close="atlasOpen = false" />
    <OperationDialog :visible="!!student" title="学生教学班" dialog-class="user-detail-dialog" @close="student = null">
      <StudentClasses v-if="student" :key="student.id" :student="student" />
    </OperationDialog>
  </section>
</template>

<style scoped>
.people-directory { min-width: 0; overflow: auto; }
.people-directory :deep(.data-list-panel) { min-height: 320px; }
@container (min-width: 610px) and (max-width: 849px) {
  .people-directory :deep(.data-list-panel .lf-toolbar) { grid-template-columns: minmax(0, 1fr) auto; }
  .people-directory :deep(.data-list-panel .lf-toolbar > .data-list-actions) { grid-column: 2; align-self: start; }
}
@container (min-width: 495px) and (max-width: 640px) {
  .people-directory :deep(.lf-main .lf-keyword) { flex-basis: 224px; }
  .people-directory :deep(.lf-main .lf-fixed) { width: 126px; }
}
.people-directory :deep(.data-list-pagination) { padding-inline-end: 42px; }
.people-directory .class-select { width: 186px; max-width: 100%; }
.unmatched { color: var(--el-color-warning-dark-2); }
</style>
