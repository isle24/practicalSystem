<template>
  <section class="internship-dialog-component implementation-detail-component">
    <div class="implementation-tabs">
      <button v-for="item in tabs" :key="item.key" type="button" :class="{ active: activeTab === item.key }" @click="activeTab = item.key">
        <component :is="item.icon" :size="16" />
        <span>{{ item.label }}</span>
        <small>{{ item.count }}</small>
      </button>
    </div>

    <div class="internship-detail-scroll implementation-tab-body">
      <template v-if="activeTab === 'overview'">
        <div class="detail-summary-grid">
          <article><span>课程</span><strong>{{ task.course_name || task.title || '-' }}</strong></article>
          <article><span>任务编号</span><strong>{{ task.task_no || '-' }}</strong></article>
          <article><span>批次</span><strong>{{ task.batch_no || '-' }}</strong></article>
          <article><span>负责老师</span><strong>{{ task.teacher_name || '-' }}</strong></article>
          <article><span>届次</span><strong>{{ task.grade_name || '-' }}</strong></article>
          <article><span>学院</span><strong>{{ task.dep_name || '-' }}</strong></article>
          <article><span>专业</span><strong>{{ task.profession_name || '-' }}</strong></article>
          <article><span>实习基地</span><strong>{{ task.base_name || '-' }}</strong></article>
          <article><span>时间</span><strong>{{ dateRange(task.start_date, task.end_date) }}</strong></article>
          <article><span>地点</span><strong>{{ task.location || '-' }}</strong></article>
          <article><span>班级</span><strong>{{ classes.map(item => item.class_name).filter(Boolean).join('、') || '-' }}</strong></article>
          <article><span>学生</span><strong>{{ students.length }} 人</strong></article>
        </div>
        <section class="internship-edit-section">
          <header><div><strong>任务说明</strong><small>任务变更通过后会生成新的任务记录</small></div></header>
          <p class="detail-long-text">{{ task.description || '暂无任务说明' }}</p>
        </section>
      </template>

      <template v-else-if="activeTab === 'students'">
        <section v-if="canManage" class="implementation-add-student">
          <label class="implementation-student-field"><FormFieldLabel :required="true">绑定学生</FormFieldLabel><el-select-v2 v-model="newStudentId" :options="studentSelectOptions" :loading="rosterLoading" filterable clearable placeholder="选择任务班级内学生" /></label>
          <el-button type="primary" :icon="UserPlus" :disabled="!newStudentId || loading" :loading="loading" @click="addStudent">绑定学生</el-button>
        </section>
        <el-table width-storage-key="internship-implementation-detail:visibleStudents" v-bind="visibleStudentsOrder" :data="visibleStudents" height="100%" stripe size="small">
          <el-table-column type="index" label="序号" width="66" align="center" :index="index => (studentPage - 1) * detailPageSize + index + 1" />
          <el-table-column prop="student_name" label="学生" width="110" />
          <el-table-column prop="student_num" label="学号" width="130" />
          <el-table-column prop="class_name" label="班级" min-width="140" />
          <el-table-column prop="profession_name" label="专业" min-width="150" />
          <el-table-column prop="teacher_name" label="负责老师" width="120" />
          <el-table-column prop="final_score" label="成绩" width="80" />
          <el-table-column row-actions v-if="canManage" label="操作">
            <template #default="{ row }">
              <el-button link type="danger" :disabled="loading" @click="confirmRemoveStudent(row)">解除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <ListPagination v-model:current-page="studentPage" class="implementation-detail-pagination" layout="total, prev, pager, next" v-model:page-size="detailPageSize" :total="visibleStudentsRows.length" />
      </template>

      <template v-else-if="activeTab === 'changes'">
        <el-table width-storage-key="internship-implementation-detail:changes" local-pagination :data="changes" height="100%" stripe size="small">
          <el-table-column type="index" label="序号" width="66" align="center" />
          <el-table-column prop="reason" label="变更原因" min-width="220" />
          <el-table-column prop="submitter_name" label="提交人" width="110" />
          <el-table-column prop="submitted_at" label="提交时间" width="168" />
          <el-table-column prop="reviewer_name" label="审核人" width="110" />
          <el-table-column prop="review_opinion" label="审核意见" min-width="180" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }"><el-tag :type="statusTagType(row.status)">{{ statusText(row.status) }}</el-tag></template>
          </el-table-column>
        </el-table>
      </template>

      <template v-else>
        <p v-if="implementationSheet.status === 'wait'">实施表正在审批，可在审批记录中查看办理进度。</p>
        <p v-else-if="implementationSheet.status === 'accept'">实施表已通过审批，以下为已提交内容。</p>
        <div class="operation-form implementation-sheet-form">
          <label><FormFieldLabel v-if="canEditSheet" :required="false">申请人</FormFieldLabel><span v-else>申请人</span><input v-model="sheet.applicant_name" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">申请部门</FormFieldLabel><span v-else>申请部门</span><input v-model="sheet.applicant_department" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">审批编号</FormFieldLabel><span v-else>审批编号</span><input v-model="sheet.approval_no" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">届次</FormFieldLabel><span v-else>届次</span>
        <el-select v-model="sheet.grade_id" filterable :disabled="!canEditSheet" placeholder="请选择年级">
              <el-option v-for="item in options.grades || []" :key="item.grade_id" :label="item.grade_name" :value="item.grade_id" />
            </el-select>
          </label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">课程名称</FormFieldLabel><span v-else>课程名称</span><input v-model="sheet.course_name" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">课程性质</FormFieldLabel><span v-else>课程性质</span><input v-model="sheet.course_type" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">学分</FormFieldLabel><span v-else>学分</span><input v-model="sheet.credit" type="number" min="0" step="0.5" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">实习类型</FormFieldLabel><span v-else>实习类型</span><input v-model="sheet.practice_type" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">实习方式</FormFieldLabel><span v-else>实习方式</span><input v-model="sheet.internship_mode" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">组织方式</FormFieldLabel><span v-else>组织方式</span><input v-model="sheet.organize_mode" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">已签承诺人数</FormFieldLabel><span v-else>已签承诺人数</span><input v-model="sheet.signed_count" type="number" min="0" :disabled="!canEditSheet"></label>
          <label><FormFieldLabel v-if="canEditSheet" :required="false">未签承诺人数</FormFieldLabel><span v-else>未签承诺人数</span><input v-model="sheet.unsigned_count" type="number" min="0" :disabled="!canEditSheet"></label>
          <label class="switch-field"><FormFieldLabel v-if="canEditSheet" :required="false">保险已核验</FormFieldLabel><span v-else>保险已核验</span><el-switch v-model="sheet.insurance_verified" active-value="true" inactive-value="false" :disabled="!canEditSheet" /></label>
          <label class="span-2"><FormFieldLabel v-if="canEditSheet" :required="false">申请内容</FormFieldLabel><span v-else>申请内容</span><textarea v-model="sheet.detail_content" rows="5" :disabled="!canEditSheet" /></label>
          <label class="span-2"><FormFieldLabel v-if="canEditSheet" :required="false">备注</FormFieldLabel><span v-else>备注</span><textarea v-model="sheet.remark" rows="3" :disabled="!canEditSheet" /></label>
        </div>

        <section class="internship-edit-section">
          <header>
            <div><strong>组织安排</strong><small>按专业、届次和批次分别维护</small></div>
            <el-button v-if="canEditSheet" :icon="Plus" size="small" @click="addSchedule">新增</el-button>
          </header>
          <div v-if="schedules.length" class="dynamic-row-list">
            <div v-for="(item, index) in schedules" :key="`schedule-${index}`" class="dynamic-form-row schedule-row">
              <label><FormFieldLabel v-if="canEditSheet" :required="false">专业</FormFieldLabel><span v-else>专业</span>
                <el-select-v2 v-model="item.profession_id" :options="options.professions || []" :props="{ label: 'profession_name', value: 'profession_id' }" filterable clearable :disabled="!canEditSheet" placeholder="请选择专业" @change="syncProfession(item)" />
              </label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">届次</FormFieldLabel><span v-else>届次</span>
            <el-select v-model="item.grade_id" filterable clearable :disabled="!canEditSheet" placeholder="请选择年级" @change="syncGrade(item)">
                  <el-option v-for="option in options.grades || []" :key="option.grade_id" :label="option.grade_name" :value="option.grade_id" />
                </el-select>
              </label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">人数</FormFieldLabel><span v-else>人数</span><input v-model="item.people_count" type="number" min="0" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">周次</FormFieldLabel><span v-else>周次</span><input v-model="item.week_text" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">星期</FormFieldLabel><span v-else>星期</span><input v-model="item.weekday_text" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">地点</FormFieldLabel><span v-else>地点</span><input v-model="item.location" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">时间</FormFieldLabel><span v-else>时间</span><input v-model="item.time_text" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">带队教师</FormFieldLabel><span v-else>带队教师</span>
                <el-select-v2 v-model="item.teacher_id" :options="options.teachers || []" :props="{ label: 'teacher_name', value: 'teacher_id' }" filterable clearable :disabled="!canEditSheet" placeholder="请选择指导教师" @change="syncTeacher(item)" />
              </label>
              <el-button v-if="canEditSheet" text type="danger" :icon="Trash2" @click="schedules.splice(index, 1)">删除</el-button>
            </div>
          </div>
          <el-empty v-else description="暂无组织安排" :image-size="52" />
        </section>

        <section class="internship-edit-section">
          <header>
            <div><strong>费用明细</strong><small>合计 {{ totalAmount.toFixed(2) }} 元</small></div>
            <el-button v-if="canEditSheet" :icon="Plus" size="small" @click="addExpense">新增</el-button>
          </header>
          <div class="operation-form">
            <label><FormFieldLabel required>关联学年</FormFieldLabel><select v-model="sheet.academic_year" :disabled="!canEditSheet"><option v-for="y in academicYears" :key="y">{{y}}</option></select></label>
            <EducationCoursePicker purpose="budget" v-if="canEditSheet && !detail.budget?.course_key" v-model="sheet.education_course_key" label="关联教务课程" :selected="selectedBudgetCourse" :dep-id="detail.budget?.dep_id" :fetch-courses="fetchBudgetCourses" @select="selectedBudgetCourse=$event" />
          </div>
          <PracticeImplementationBudget v-model:budget-year="sheet.budget_year" :readonly="!canEditSheet" :request="request" :arrangement-id="task.id" :entity-id="sheet.id" :academic-year="sheet.academic_year" :course-key="canEditSheet && !detail.budget?.course_key ? sheet.education_course_key : ''" :amount="canEditSheet ? totalAmount : 0" @blocked="budgetBlock=$event" />
          <div v-if="expenses.length" class="dynamic-row-list">
            <div v-for="(item, index) in expenses" :key="`expense-${index}`" class="dynamic-form-row budget-row">
              <label><FormFieldLabel v-if="canEditSheet" :required="false" help="费用名称留空时，此行不保存">费用名称</FormFieldLabel><span v-else>费用名称</span><input v-model="item.item_name" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">内容</FormFieldLabel><span v-else>内容</span><input v-model="item.content" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">金额</FormFieldLabel><span v-else>金额</span><input v-model="item.amount" type="number" min="0" step="0.01" :disabled="!canEditSheet"></label>
              <label><FormFieldLabel v-if="canEditSheet" :required="false">备注</FormFieldLabel><span v-else>备注</span><input v-model="item.remark" :disabled="!canEditSheet"></label>
              <el-button v-if="canEditSheet" text type="danger" :icon="Trash2" @click="expenses.splice(index, 1)">删除</el-button>
            </div>
          </div>
          <el-empty v-else description="暂无费用明细" :image-size="52" />
        </section>
      </template>
    </div>

    <footer class="internship-component-footer">
      <div>
        <el-button v-if="canManage" :icon="Edit3" @click="emit('edit-task', task)">任务变更</el-button>
        <el-button v-if="implementationSheet.id" :icon="Download" :loading="loading" @click="emit('export', task)">导出 PDF</el-button>
      </div>
      <div>
        <el-button @click="emit('close')">关闭</el-button>
        <template v-if="canEditSheet && activeTab === 'sheet'">
          <el-button :loading="loading" :disabled="loading" @click="save('draft')">保存草稿</el-button>
          <el-button type="primary" :loading="loading" :disabled="loading || Boolean(budgetBlock)" @click="save('wait')">提交审核</el-button>
        </template>
      </div>
    </footer>
  </section>
</template>

<script setup>
import { orderedRows, useListOrder } from '../utils/tableOrder';
import EducationCoursePicker from '../../../shared/components/EducationCoursePicker.vue';
import PracticeImplementationBudget from '../../../shared/components/PracticeImplementationBudget.vue';
import { request } from '../api/client';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { ElMessage, ElMessageBox, ElSelectV2 } from 'element-plus';
import { fetchInternshipOptions } from '../api/system';
import { ClipboardList, Download, Edit3, History, Plus, Trash2, UserPlus, UsersRound } from '@lucide/vue';

const props = defineProps({
  canManage: { type: Boolean, default: false },
  detail: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  options: { type: Object, default: () => ({}) },
  statusTagType: { type: Function, required: true },
  statusText: { type: Function, required: true },
});

const emit = defineEmits(['add-student', 'close', 'edit-task', 'export', 'remove-student', 'save']);

function confirmRemoveStudent(row) {
  ElMessageBox.confirm('确认解除该学生与任务的绑定？', '解除绑定', {
    type: 'warning',
    confirmButtonText: '解除',
    cancelButtonText: '取消',
    callback: action => { if (action === 'confirm') emit('remove-student', row); },
  });
}
const activeTab = ref('overview');
const detailPageSize = ref(20);
const studentPage = ref(1);
const newStudentId = ref(null);
const sheet = reactive(emptySheet());
const schedules = reactive([]);
const expenses = reactive([]);
const task = computed(() => props.detail.task || props.detail.item || {});
const classes = computed(() => props.detail.classes || []);
const classIds = computed(() => classes.value.map(item => Number(item.class_id)).filter(Boolean).join(','));
const roster = shallowRef([]);
const rosterLoading = ref(false);
const students = computed(() => props.detail.students || []);
const visibleStudentsOrder = useListOrder(page => { studentPage.value = page; });
const visibleStudentsRows = computed(() => orderedRows(students.value, visibleStudentsOrder.listSort));
const visibleStudents = computed(() => visibleStudentsRows.value.slice((studentPage.value - 1) * detailPageSize.value, studentPage.value * detailPageSize.value));
const changes = computed(() => props.detail.changes || []);
const selectedBudgetCourse = ref(null), budgetBlock = ref('');
const academicYears = computed(() => {
  const base = Number(String(props.detail.budget?.academic_year || '').slice(0,4));
  return [...new Set([sheet.academic_year,...(base ? Array.from({length:9},(_,i)=>(base+2-i)+'-'+(base+3-i)):[])].filter(Boolean))];
});
const fetchBudgetCourses = filters => request('/social-practice/plan-courses?'+ new URLSearchParams(Object.entries({...filters,dep_id:props.detail.budget?.dep_id}).filter(([,v])=>v!==undefined && v!==null)));
watch(() => props.detail, () => { selectedBudgetCourse.value=null; });
const implementationSheet = computed(() => props.detail.implementation_sheet || {});
const canEditSheet = computed(() => props.canManage && !['wait', 'accept'].includes(implementationSheet.value.status));
const tabs = computed(() => [
  { key: 'overview', label: '任务概览', icon: ClipboardList, count: classes.value.length },
  { key: 'students', label: '学生绑定', icon: UsersRound, count: students.value.length },
  { key: 'changes', label: '任务变更', icon: History, count: changes.value.length },
  { key: 'sheet', label: '实施表', icon: ClipboardList, count: implementationSheet.value.id ? 1 : 0 },
]);
const availableStudents = computed(() => {
  const classIds = new Set(classes.value.map(item => Number(item.class_id || 0)).filter(Boolean));
  const boundIds = new Set(students.value.map(item => Number(item.student_id || 0)).filter(Boolean));
  return roster.value.filter(item => {
    const studentId = Number(item.student_id || 0);
    return studentId && !boundIds.has(studentId) && (!classIds.size || classIds.has(Number(item.class_id || 0)));
  });
});
const totalAmount = computed(() => expenses.reduce((sum, item) => item.item_name.trim() ? sum + (Number(item.amount) || 0) : sum, 0));
const studentSelectOptions = computed(() => availableStudents.value.map(item => ({ label: studentLabel(item), value: item.student_id })));

watch([activeTab, () => props.canManage, () => task.value.id, classIds], async ([tab, canManage, taskId, ids], _, onCleanup) => {
  newStudentId.value = null;
  roster.value = [];
  rosterLoading.value = tab === 'students' && canManage && Boolean(taskId);
  if (!rosterLoading.value) return;
  let current = true;
  onCleanup(() => { current = false; });
  try {
    const data = await fetchInternshipOptions({ student_options: 'roster', class_ids: ids });
    if (current) roster.value = data.students || [];
  } catch (error) {
    if (current) ElMessage.error(error.message || '学生名单读取失败');
  } finally {
    if (current) rosterLoading.value = false;
  }
});

watch(() => task.value.id, () => { studentPage.value = 1; });
watch(() => students.value.length, count => { studentPage.value = Math.min(studentPage.value, Math.max(1, Math.ceil(count / detailPageSize.value))); });

watch(
  () => props.detail,
  value => resetForm(value),
  { immediate: true, deep: true },
);

function resetForm(detail = {}) {
  Object.assign(sheet, emptySheet(detail));
  schedules.splice(0, schedules.length, ...(detail.schedules || []).map(normalizeSchedule));
  expenses.splice(0, expenses.length, ...(detail.expenses || []).map(normalizeExpense));
  newStudentId.value = null;
}

function emptySheet(detail = {}) {
  const item = detail.implementation_sheet || {};
  const currentTask = detail.task || detail.item || {};
  return {
    id: item.id || null,
    budget_year: item.budget_year || detail.budget?.budget_year || '',
    academic_year: item.budget_academic_year || detail.budget?.academic_year || '',
    education_course_key: detail.budget?.course_key || '',
    uuid: item.uuid || '',
    applicant_name: item.applicant_name || item.applicant_user_name || '',
    applicant_department: item.applicant_department || currentTask.dep_name || '',
    approval_no: item.approval_no || '',
    grade_id: item.grade_id || currentTask.grade_id || null,
    course_name: item.course_name || currentTask.course_name || '',
    course_type: item.course_type || '',
    detail_content: item.detail_content || '',
    credit: item.credit ?? currentTask.credit ?? '',
    practice_type: item.practice_type || currentTask.type || '',
    internship_mode: item.internship_mode || '',
    organize_mode: item.organize_mode || currentTask.organize_mode || '',
    attachment_ids: Array.isArray(item.attachment_ids) ? item.attachment_ids : [],
    remark: item.remark || '',
    signed_count: item.signed_count ?? 0,
    unsigned_count: item.unsigned_count ?? 0,
    insurance_verified: item.insurance_verified || 'false',
    status: item.status || 'draft',
  };
}

function normalizeSchedule(item = {}) {
  return {
    profession_id: item.profession_id || null,
    profession_name: item.profession_name || '',
    grade_id: item.grade_id || null,
    grade_name: item.grade_name || '',
    people_count: item.people_count ?? 0,
    week_text: item.week_text || '',
    weekday_text: item.weekday_text || '',
    location: item.location || '',
    time_text: item.time_text || '',
    teacher_id: item.teacher_id || null,
    teacher_name: item.teacher_name || '',
  };
}

function normalizeExpense(item = {}) {
  return {
    item_name: item.item_name || '',
    content: item.content || '',
    amount: item.amount ?? '',
    remark: item.remark || '',
  };
}

function addStudent() {
  if (!newStudentId.value) {
    return;
  }
  emit('add-student', { student_id: newStudentId.value, arrangement_id: task.value.id });
}

function addSchedule() {
  schedules.push(normalizeSchedule({
    profession_id: task.value.profession_id || null,
    profession_name: task.value.profession_name || '',
    grade_id: task.value.grade_id || null,
    grade_name: task.value.grade_name || '',
    location: task.value.location || '',
    teacher_id: task.value.teacher_id || null,
    teacher_name: task.value.teacher_name || '',
  }));
}

function addExpense() {
  expenses.push(normalizeExpense());
}

function syncProfession(item) {
  const option = (props.options.professions || []).find(row => Number(row.profession_id) === Number(item.profession_id));
  item.profession_name = option?.profession_name || '';
}

function syncGrade(item) {
  const option = (props.options.grades || []).find(row => Number(row.grade_id) === Number(item.grade_id));
  item.grade_name = option?.grade_name || '';
}

function syncTeacher(item) {
  const option = (props.options.teachers || []).find(row => Number(row.teacher_id) === Number(item.teacher_id));
  item.teacher_name = option?.teacher_name || '';
}

function save(status) {
  if (status === 'wait' && budgetBlock.value) { ElMessage.warning(budgetBlock.value); return; }
  emit('save', {
    ...JSON.parse(JSON.stringify(sheet)),
    arrangement_id: task.value.id,
    status,
    schedules: JSON.parse(JSON.stringify(schedules)),
    expenses: JSON.parse(JSON.stringify(expenses)),
  });
}

function studentLabel(item) {
  return [item.name || item.student_name, item.student_num, item.class_name].filter(Boolean).join(' / ');
}

function dateRange(start, end) {
  return start || end ? `${start || '-'} 至 ${end || '-'}` : '-';
}
</script>

<style scoped>
.implementation-student-field { display: grid; gap: 6px; min-width: 0; }
.implementation-detail-pagination { flex-shrink: 0; padding-top: 10px; }
</style>
