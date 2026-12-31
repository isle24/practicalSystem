<template>
  <section class="base-visit-panel">
    <PageHeading title="基地巡查" :description="state.options.is_teacher && state.options.can_assign ? '可为本人负责或共同负责的基地新增走访安排' : managedOnly ? '查看所负责基地的走访安排' : state.options.is_teacher ? '查看本人参与的走访安排' : '安排走访人员，查看走访进度与记录'"
      :hint="calendar.mode === 'calendar' ? (state.options.can_assign ? '单击日期查看当天安排，双击日期新增安排。点击单条安排查看详情。' : '单击日期查看当天安排，点击单条安排查看详情。') : '点击基地名称查看走访详情，点击行内其他信息可定位到日历。'">
      <el-segmented :model-value="calendar.mode" :options="visitModes" aria-label="巡查视图" :disabled="busy" @change="switchMode">
        <template #default="{ item }"><span class="visit-mode"><component :is="item.icon" :size="15" />{{ item.label }}</span></template>
      </el-segmented>
      <el-button v-if="state.options.can_manage_reminders" :disabled="busy" @click="state.showReminders = true">提醒设置</el-button>
      <el-button :loading="state.loading || state.optionsLoading || calendar.loading" :disabled="busy" @click="refresh">刷新</el-button>
      <el-button v-if="state.options.can_write_record" :disabled="busy" @click="recordWindow.openSupplement()">走访补填</el-button>
      <el-button v-if="state.options.can_assign" type="primary" :icon="Plus" :disabled="busy || state.optionsLoading" @click="openCreate()">新增安排</el-button>
    </PageHeading>
    <el-alert v-if="state.message" :title="state.message" :type="state.error ? 'error' : 'success'" :closable="false" show-icon />
    <DataListPanel
      :class="{ 'is-calendar': calendar.mode === 'calendar' }"
      :columns="columns"
      :filters="listFilters"
      :filter-values="state.filters"
      :extra-filter-keys="calendar.mode === 'list' ? ['visit_date'] : []"
      :rows="state.rows" delete-resource="baseVisit.plan"
      v-model:pagination="state.pagination"
      :loading="calendar.mode === 'calendar' ? calendar.loading : state.loading"
      :storage-key="`practical:pc:columns:${sessionKey}:baseVisits`"
      @filter-change="setFilter"
      @search="loadList(1)"
      @reset="resetFilters"
      @page-change="loadList"
      @row-click="openInCalendar"
    >
      <template v-if="calendar.mode === 'calendar'" #alternate>
        <BaseVisitCalendar :calendar="calendar" :can-create="state.options.can_assign && !busy && !state.optionsLoading"
          @locate="locate" @create="openCreate" @action="openDialog" @refresh="refresh" />
      </template>
      <template #filters>
        <label v-if="calendar.mode === 'list'" class="base-visit-date-filter"><span>走访日期</span><input v-model="state.filters.visit_date" type="date" aria-label="走访日期" @change="loadList(1)"></label>
        <label v-else class="base-visit-date-filter"><span>定位日期</span><input type="date" aria-label="定位日期" min="2000-01-01" max="2999-12-31" :value="calendar.pending ? '' : calendar.date" @change="event => event.target.value && event.target.validity.valid && locate({ visit_date: event.target.value })"></label>
      </template>
      <template #cell-base_name="{ row }">
        <button type="button" class="visit-link" aria-haspopup="dialog" :aria-label="`查看${row.base_name}的走访详情`" @click.stop="openDialog('detail', row)">{{ row.base_name }}</button>
      </template>
      <template #cell-participant_names="{ row }">
        <span class="visit-people">{{ row.participant_names?.join('、') || '—' }}</span>
      </template>
      <template #cell-conflict_count="{ row }">
        <el-tag v-if="Number(row.conflict_count) > 0" type="warning">{{ row.conflict_count }} 项人员时间冲突</el-tag>
        <span v-else>—</span>
      </template>
      <template #actions="{ row }">
        <el-button :disabled="busy" @click="openDialog('detail', row)">查看详情</el-button>
        <el-button v-if="canAct('assign', row)" :disabled="busy" @click="openDialog('assign', row)">修改安排</el-button>
        <el-button v-else-if="canAct('schedule', row)" :disabled="busy" type="primary" @click="openDialog('schedule', row)">{{ row.visit_date ? '修改时间' : '填写时间' }}</el-button>
        <template v-if="row.can_record || row.record_status">
          <el-button v-for="(name, part) in visitParts" :key="part" :disabled="busy" :type="canEditPart(row, part) ? 'primary' : 'default'"
            @click="openDialog('record', row, part)">{{ partAction(row, part) }}</el-button>
        </template>
        <el-button v-if="canAct('cancel', row)" :disabled="busy" type="danger" plain @click="openDialog('cancel', row)">取消安排</el-button>
        <el-button v-if="canAct('delete', row)" :disabled="busy" type="danger" @click="openDialog('delete', row)">删除</el-button>
      </template>
    </DataListPanel>

    <BaseVisitReminderSettings v-if="state.options.can_manage_reminders" :visible="state.showReminders" @close="state.showReminders = false" />
    <VisitRecordWindow ref="recordWindow" :managed-only="managedOnly" :session-key="sessionKey" :api="visits" :dialog="OperationDialog" />
    <OperationDialog :visible="Boolean(state.dialogMode)" :title="dialogTitle" :busy="busy" dialog-class="base-visit-dialog" @close="closeDialog">
      <div class="base-visit-dialog-body" v-loading="state.detailLoading" :inert="busy">
        <el-alert v-if="state.dialogError" :title="state.dialogError" type="error" :closable="false" show-icon />
        <div v-if="state.detail?.item" class="base-visit-context">
          <strong>{{ state.detail.item.base_name || '基地巡查' }}</strong>
          <span>{{ state.detail.item.teacher_name || '—' }}</span>
          <el-tag :type="statusType(state.detail.item.status)">{{ statusText(state.detail.item.status) }}</el-tag>
        </div>

        <template v-if="!state.detailLoading && state.dialogMode === 'detail' && state.detail">
          <el-alert v-if="Number(state.detail.item.conflict_count) > 0" :title="conflictText(state.detail.item)" type="warning" :closable="false" show-icon />
          <dl class="base-visit-facts">
            <dt>基地名称</dt><dd>{{ state.detail.item.base_name || '—' }}</dd>
            <dt>面向专业</dt><dd>{{ state.detail.item.profession_text || '—' }}</dd>
            <dt>基地地址</dt><dd>{{ state.detail.item.base_address || '—' }}</dd>
            <dt>基地类型</dt><dd>{{ state.detail.item.base_category || '—' }}</dd>
            <dt>立项年份</dt><dd>{{ state.detail.item.project_year ?? '—' }}</dd>
            <dt>基地位置</dt><dd>{{ state.detail.item.base_location || '—' }}</dd>
            <dt>基地负责人</dt><dd>{{ state.detail.item.base_manager_name || '—' }}</dd>
            <dt>负责人电话</dt><dd>{{ state.detail.item.base_manager_phone || '—' }}</dd>
            <dt>所在部门</dt><dd>{{ state.detail.item.teacher_department || '—' }}</dd>
            <dt>主管院长</dt><dd>{{ visitPersonLabel(state.detail.item.supervisor_name, state.detail.item.supervisor_teacher_num) }}</dd>
            <dt>走访人员</dt><dd>{{ state.detail.item.participant_names?.join('、') || displayAccountNames(state.detail.item.participant_ids) }}</dd>
            <template v-for="(label, part) in visitParts" :key="part">
              <dt>{{ label }}填写人</dt><dd>{{ state.detail.item[part + '_assignee_name'] || '未指定' }}</dd>
            </template>
            <dt>联系人</dt><dd>{{ visitPersonLabel(state.detail.item.contact_person || state.detail.item.contact_account_name, state.detail.item.contact_teacher_num) }}</dd>
            <dt>联系人电话</dt><dd>{{ state.detail.item.contact_phone || '—' }}</dd>
            <dt>走访时间</dt><dd>{{ scheduleText(state.detail.item) }}</dd>
            <dt>排期更新时间</dt><dd>{{ state.detail.item.scheduled_at || '—' }}</dd>
            <dt>备注</dt><dd>{{ state.detail.item.remark || '—' }}</dd>
            <template v-if="state.detail.item.cancel_reason"><dt>取消原因</dt><dd>{{ state.detail.item.cancel_reason }}</dd></template>
          </dl>
          <section v-if="state.detail.record" class="base-visit-record-detail">
            <h3>走访记录 · {{ recordLabel(state.detail.record) }}</h3>
            <dl class="base-visit-facts">
              <template v-for="(label, part) in visitParts" :key="part">
                <dt>{{ label }}</dt><dd>{{ partSummary(state.detail.record, part) }}</dd>
              </template>
              <dt>实际走访时间</dt><dd>{{ state.detail.record.actual_at || '—' }}</dd>
              <dt>总体结论</dt><dd>{{ state.detail.record.verification?.conclusion || '待核验' }}</dd>
              <template v-if="state.detail.record.verification?.conclusion === '不达标'">
                <dt>不达标处理</dt><dd>{{ state.detail.record.survey?.decision || '未选择' }}</dd>
              </template>
            </dl>
          </section>
          <el-empty v-else description="尚未填写走访记录" :image-size="64" />
        </template>

        <form v-else-if="!state.detailLoading && ['assign', 'schedule'].includes(state.dialogMode)" class="base-visit-form" @submit.prevent="saveDialog()">
          <div class="base-visit-form base-visit-wide base-visit-time">
            <label><FormFieldLabel required>走访日期</FormFieldLabel><input v-model="state.form.visit_date" type="date" min="2000-01-01" max="2999-12-31" required></label>
            <label><FormFieldLabel required>开始时间</FormFieldLabel><input v-model="state.form.start_time" type="time" required></label>
            <label><FormFieldLabel required>结束时间</FormFieldLabel><input v-model="state.form.end_time" type="time" required></label>
            <small class="base-visit-wide">结束时间须晚于开始时间，同一走访人员的时间不能重叠。<template v-if="state.dialogMode === 'schedule'">更改时间后将通知全部走访人员。</template></small>
          </div>
          <template v-if="state.dialogMode === 'assign'">
            <label v-if="!state.detail?.record"><FormFieldLabel :required="true" :help="state.options.is_teacher ? '仅可为本人负责或共同负责的基地新增安排。' : '按所属学院筛选可选基地。'">依托学院</FormFieldLabel>
              <el-select v-model="state.form.dep_id" filterable placeholder="请先选择学院" @change="changeDepartment">
                <el-option v-for="dep in state.options.departments" :key="dep.dep_id" :label="dep.dep_name" :value="Number(dep.dep_id)" />
              </el-select>
            </label>
            <label v-if="!state.detail?.record"><FormFieldLabel :required="true" help="选择后自动显示基地资料。">实习基地</FormFieldLabel>
              <el-select v-model="state.form.base_id" filterable :disabled="!state.form.dep_id" :loading="state.baseLoading" :placeholder="state.form.dep_id ? '输入基地名称或类型搜索' : '请先选择学院'" @change="selectBase">
                <el-option v-for="base in baseOptions" :key="base.id" :label="[base.name, base.base_category, base.disabled_reason].filter(Boolean).join(' · ')" :disabled="Boolean(base.disabled_reason)" :value="Number(base.id)" />
              </el-select>
            </label>
            <div v-if="selectedBase" class="base-visit-wide">
              <dl class="base-visit-facts base-visit-readonly">
                <dt>基地名称</dt><dd>{{ selectedBase.name || '—' }}</dd>
                <dt>所属学院</dt><dd>{{ selectedBase.dep_name || '—' }}</dd>
                <dt>面向专业</dt><dd>{{ selectedBase.profession_text || '—' }}</dd>
                <dt>基地地址</dt><dd>{{ selectedBase.address || '—' }}</dd>
                <dt>基地类型</dt><dd>{{ selectedBase.base_category || selectedBase.category || '—' }}</dd>
                <dt>基地负责人</dt><dd>{{ selectedBase.manager_name || '—' }}</dd>
                <dt>负责人电话</dt><dd>{{ selectedBase.manager_phone || '—' }}</dd>
              </dl>
              <small>{{ state.detail?.record ? '已有走访记录，不能更换基地。' : '' }}如需修改基地资料，请到「基地列表」或「基地申报」。</small>
            </div>
            <label><FormFieldLabel :required="true" :help="state.detail ? '只改名单时，通知新增和移出的人员。更改时间时，通知全部走访人员，移出的人另收取消通知。' : '选择基地后带入参加人员，可按本场调整。保存后立即通过企业微信通知所选人员。'">走访人员</FormFieldLabel>
              <el-select v-model="state.form.participant_ids" :disabled="!state.form.base_id || loadingPeople" multiple filterable remote :reserve-keyword="false" :remote-method="searchParticipants" :loading="state.participantLoading" @change="searchParticipants('')" collapse-tags collapse-tags-tooltip placeholder="输入姓名、工号或单位搜索走访人员">
                <el-option v-for="person in participantOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="false" help="未关联账号的教师可登记，无法接收系统提醒。">主管院长</FormFieldLabel>
              <el-select v-model="state.form.supervisor_id" filterable remote clearable :remote-method="searchSupervisors" :loading="state.supervisorLoading" placeholder="输入姓名、工号或单位搜索主管院长">
                <el-option v-for="person in supervisorOptions" :key="supervisorKey(person)" :label="accountLabel(person)" :value="supervisorKey(person)" />
              </el-select>
            </label>
            <VisitAssignees v-model="state.form" :people="selectedPeople" :plan="state.detail?.item" />
            <label><FormFieldLabel :required="false" help="选中账号后自动带入姓名和手机号，请核对。">本次联系人</FormFieldLabel>
              <el-select v-model="state.form.contact_account_id" filterable remote clearable :remote-method="searchContacts" :loading="state.contactLoading" placeholder="输入姓名、工号或单位搜索系统联系人" @change="selectContact">
                <el-option v-for="person in contactOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="false">联系人姓名</FormFieldLabel><el-input v-model="state.form.contact_person" maxlength="180" placeholder="请输入本次走访联系人" /></label>
            <label><FormFieldLabel :required="false">联系电话</FormFieldLabel><el-input v-model="state.form.contact_phone" maxlength="40" placeholder="请输入本次走访联系电话" /></label>
            <label><FormFieldLabel :required="false">立项年份</FormFieldLabel><el-input v-model="state.form.project_year" maxlength="4" inputmode="numeric" placeholder="例如 2026，可留空" /></label>
            <label class="base-visit-wide"><FormFieldLabel :required="false">备注</FormFieldLabel><el-input v-model="state.form.remark" type="textarea" :rows="3" maxlength="10000" /></label>
          </template>
        </form>

        <form v-else-if="!state.detailLoading && state.dialogMode === 'cancel'" class="base-visit-form" @submit.prevent="saveDialog()">
          <label class="base-visit-wide"><FormFieldLabel :required="true" help="取消后立即通知走访人员，并停止本场提醒。">取消原因</FormFieldLabel><el-input v-model="state.form.reason" type="textarea" :rows="4" maxlength="1000" placeholder="请输入取消原因" /></label>
        </form>
        <el-alert v-else-if="!state.detailLoading && state.dialogMode === 'delete'" title="确认删除该巡查？" description="删除后释放走访时段并停止后续提醒。删除待填时间或已排期的安排时，系统会通知走访人员本场已取消。已发送的消息无法撤回，历史记录和附件将保留。" type="warning" :closable="false" show-icon />
      </div>
      <template #footer>
        <el-button :disabled="busy" @click="closeDialog">关闭</el-button>
        <template v-if="state.dialogMode === 'detail' && state.detail && !state.detailLoading">
          <el-button v-if="canAct('assign', state.detail.item, state.detail.permissions)" :disabled="busy" @click="openDialog('assign', state.detail.item)">修改安排</el-button>
          <el-button v-else-if="canAct('schedule', state.detail.item, state.detail.permissions)" :disabled="busy" type="primary" @click="openDialog('schedule', state.detail.item)">{{ state.detail.item.visit_date ? '修改时间' : '填写时间' }}</el-button>
          <template v-if="state.detail.permissions.can_record || state.detail.record">
            <el-button v-for="(name, part) in visitParts" :key="part" :disabled="busy" :type="canEditPart(state.detail.item, part) ? 'primary' : 'default'"
              @click="openDialog('record', state.detail.item, part)">{{ partAction(state.detail.item, part) }}</el-button>
          </template>
          <el-button v-if="canAct('cancel', state.detail.item, state.detail.permissions)" :disabled="busy" type="danger" plain @click="openDialog('cancel', state.detail.item)">取消安排</el-button>
          <el-button v-if="canAct('delete', state.detail.item, state.detail.permissions)" :disabled="busy" type="danger" @click="openDialog('delete', state.detail.item)">删除</el-button>
        </template>
        <el-button v-else-if="state.dialogMode !== 'detail'" :type="['cancel', 'delete'].includes(state.dialogMode) ? 'danger' : 'primary'" :loading="state.saving" :disabled="state.detailLoading" @click="saveDialog()">{{ saveButtonText }}</el-button>
      </template>
    </OperationDialog>
  </section>
</template>

<script setup>
import { visitAssignees, visitTimeFields, visitTimeError, supervisorChoices, supervisorFields, supervisorKey, visitPersonLabel } from '../../../shared/baseVisitSchedule';
import VisitAssignees from '../../../shared/components/base-visit/VisitAssignees.vue';
import VisitRecordWindow from '../../../shared/components/base-visit/VisitRecordWindow.vue';
import { canEditPart, partAction, partSummary, recordLabel, visitParts, visitRecordVersion } from '../../../shared/baseVisitRecords';
import { useBusinessRecords } from '../../../shared/businessRecords';
import BaseVisitCalendar from '../../../shared/components/BaseVisitCalendar.vue';
import { useBaseVisitCalendar, visitModes, visitStatuses as statusOptions } from '../../../shared/baseVisitCalendar';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Plus } from '@lucide/vue';
import BaseVisitReminderSettings from './BaseVisitReminderSettings.vue';
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import { visits, assignBaseVisit, cancelBaseVisit, deleteBaseVisit, fetchBaseVisitDetail, fetchBaseVisitOptions, fetchBaseVisits, scheduleBaseVisit } from '../api/baseVisits';

const { enabled: directListDelete } = useBusinessRecords('baseVisit.plan');
const props = defineProps({ sessionKey: { type: String, required: true }, managedOnly: Boolean, noticeId: Number });
const emit = defineEmits(['notice-opened']);
const emptyFilters = () => ({ keyword: '', status: '', dep_id: '', visit_date: '' });
const initialState = () => ({
  options: { can_assign: false, can_write_record: false, can_manage_reminders: false, is_teacher: false, bases: [], teachers: [], participants: [], supervisors: [], contacts: [], departments: [] },
  rows: [], pagination: { page: 1, page_size: 20, total: 0 }, filters: emptyFilters(),
  loading: false, optionsLoading: false, baseLoading: false, teacherLoading: false,
  saving: false, detailLoading: false, showReminders: false,
  message: '', error: false, dialogError: '', dialogMode: '', detail: null, form: {},
});
const state = reactive(initialState());
const selectedBase = ref(null);
const recordWindow = ref(null);
const loadingPeople = ref(false);
const busy = computed(() => state.saving);
const dialogTitle = computed(() => ({ detail: '走访详情', assign: state.detail ? '修改走访安排' : '新增走访安排', schedule: '填写走访时间', cancel: '取消走访安排', delete: '删除基地巡查' }[state.dialogMode] || '基地巡查'));
const saveButtonText = computed(() => ({ assign: '保存安排', schedule: '保存时间', cancel: '确认取消', delete: '确认删除' }[state.dialogMode] || '保存'));
const fetchPlans = (params, options) => fetchBaseVisits({ ...params, managed_only: props.managedOnly ? 1 : undefined }, options);
const { calendar, locate, switchMode, queryCalendar, resetCalendar } = useBaseVisitCalendar(fetchPlans, loadList, () => props.sessionKey);
const columns = [
  { prop: 'base_name', label: '基地名称', minWidth: 180, required: true },
  { prop: 'teacher_name', label: '负责教师', minWidth: 110 },
  { prop: 'teacher_department', label: '所在部门', minWidth: 130 },
  { key: 'visit_time', label: '走访时间', minWidth: 190, formatter: scheduleText },
  { prop: 'participant_names', label: '走访人员', minWidth: 220, tooltip: false },
  { prop: 'supervisor_name', label: '主管院长', minWidth: 160, formatter: row => visitPersonLabel(row.supervisor_name, row.supervisor_teacher_num) },
  { prop: 'contact_person', label: '联系人', minWidth: 160, formatter: row => visitPersonLabel(row.contact_person || row.contact_account_name, row.contact_teacher_num) },
  { prop: 'contact_phone', label: '联系人电话', minWidth: 140 },
  { prop: 'status', label: '状态', minWidth: 100, tag: true, tagType: row => statusType(row.status), formatter: row => statusText(row.status) },
  { prop: 'conflict_count', label: '时段提醒', minWidth: 125 },
  { prop: 'base_address', label: '基地地址', minWidth: 220, defaultVisible: false },
  { prop: 'base_category', label: '基地类型', minWidth: 120, defaultVisible: false },
  { prop: 'project_year', label: '立项年份', minWidth: 110, formatter: row => row.project_year ?? '—' },
  { prop: 'base_location', label: '基地位置', minWidth: 150, defaultVisible: false },
  { prop: 'scheduled_at', label: '排期更新时间', minWidth: 170, defaultVisible: false },
  { prop: 'remark', label: '备注', minWidth: 180, defaultVisible: false },
];
const listFilters = computed(() => [
  { key: 'keyword', label: '基地或教师', placeholder: '请输入基地名称或教师' },
  { key: 'status', label: '状态', type: 'select', options: statusOptions },
  ...(state.options.departments.length ? [{ key: 'dep_id', label: '学院', type: 'select', options: state.options.departments.map(item => ({ value: item.dep_id, label: item.dep_name })) }] : []),
]);
const baseOptions = computed(() => includeSelection(state.options.bases, selectedBase.value, 'id'));
const participantOptions = computed(() => state.options.participants || state.options.teachers || []);
const selectedPeople = computed(() => (state.form.participant_ids || []).map(id =>
  participantOptions.value.find(person => personId(person) === Number(id)) ||
  { account_id: Number(id), name: '原账号不可用，请移除 #' + id, unavailable: true }));
const supervisorOptions = computed(() => state.options.supervisors || participantOptions.value);
const contactOptions = computed(() => state.options.contacts || supervisorOptions.value);
const pending = new Map();
const searchTimers = {};
const optionVersions = {};
let sessionVersion = 0;
let dialogVersion = 0;

function includeSelection(items, selected, key) {
  return selected && !items.some(item => Number(item[key]) === Number(selected[key])) ? [selected, ...items] : items;
}

function mergeOptions(items, extra, key = personId) {
  const values = Array.isArray(extra) ? extra : [];
  const merged = [...items];
  for (const item of values) if (!merged.some(existing => key(existing) === key(item))) merged.unshift(item);
  return merged;
}

function statusText(status) {
  return statusOptions.find(item => item.value === status)?.label || status || '—';
}

function statusType(status) {
  return { pending_time: 'warning', scheduled: 'primary', completed: 'success', cancelled: 'info' }[status] || 'info';
}

function personId(item) {
  return Number(item?.id || item?.account_id || item?.user_id || 0);
}

function accountLabel(item) {
  return [item.name || item.account_name || item.real_name || item.nickname || '账号', item.teacher_num, item.dep_name || item.organization_name, item.supervisor_teacher_id ? '教师档案' : ''].filter(Boolean).join(' · ');
}

function displayAccountNames(ids, names = '') {
  if (Array.isArray(names) && names.length) return names.join('、');
  if (names) return names;
  const values = Array.isArray(ids) ? ids : (ids ? [ids] : []);
  return values.map(id => {
    const item = participantOptions.value.find(option => personId(option) === Number(id)) || supervisorOptions.value.find(option => personId(option) === Number(id));
    return item ? accountLabel(item) : `账号 #${id}`;
  }).join('、') || '—';
}

function scheduleText(item) {
  if (!item.visit_date) return item.status === 'cancelled' ? '未设置时间' : '待填时间';
  const time = [item.start_time?.slice(0, 5), item.end_time?.slice(0, 5)].filter(Boolean).join('—');
  return [item.visit_date, time].filter(Boolean).join(' ');
}

function conflictText(item) {
  return `${scheduleText(item)} 存在 ${item.conflict_count} 项时间冲突，请调整走访人员或时间。`;
}

function canAct(action, item, permissions = item) {
  if (!item || permissions?.[`can_${action}`] !== true) return false;
  if (action === 'delete') return true;
  if (action === 'record') return ['scheduled', 'completed'].includes(item.status);
  return ['pending_time', 'scheduled'].includes(item.status);
}

function stopRequest(key) {
  pending.get(key)?.controller.abort();
  pending.delete(key);
}

function beginRequest(key) {
  stopRequest(key);
  const ticket = { controller: new AbortController(), session: sessionVersion };
  pending.set(key, ticket);
  return ticket;
}

function isCurrent(key, ticket) {
  return ticket.session === sessionVersion && pending.get(key) === ticket;
}

async function loadOptions(kind = '', keyword = '') {
  const key = `options:${kind}`;
  const ticket = beginRequest(key);
  const versions = { ...optionVersions };
  const applies = field => (kind === field || !kind) && versions[field] === optionVersions[field];
  const loadingKey = kind && kind !== 'meta' ? kind + 'Loading' : 'optionsLoading';
  state[loadingKey] = true;
  try {
    const params = kind ? { kind, [kind + '_keyword']: keyword } : { kind: 'form' };
    if (kind === 'base' || !kind) params.dep_id = state.form.dep_id;
    const data = await fetchBaseVisitOptions({ ...params, managed_only: props.managedOnly ? 1 : undefined }, { signal: ticket.controller.signal });
    if (!isCurrent(key, ticket)) return;
    state.options.can_assign = data.can_assign === true;
    state.options.can_write_record = data.can_write_record === true;
    state.options.is_teacher = data.is_teacher === true;
    if (applies('base')) state.options.bases = state.form.dep_id ? data.bases || [] : [];
    if (kind === 'teacher') state.options.teachers = data.teachers || [];
    if (applies('participant')) {
      state.options.participants = mergeOptions(data.participants || [], state.options.participants.filter(item => (state.form.participant_ids || []).map(Number).includes(personId(item))));
    }
    if (applies('supervisor')) {
      state.options.supervisors = mergeOptions(supervisorChoices(data), state.options.supervisors.filter(item => state.form.supervisor_id === supervisorKey(item)), supervisorKey);
    }
    if (applies('contact')) {
      state.options.contacts = mergeOptions(data.contacts || [], state.options.contacts.filter(item => Number(state.form.contact_account_id) === personId(item)));
    }
    if (kind === 'meta') {
      state.options.departments = data.departments || [];
      state.options.operator = data.operator;
      state.options.can_manage_reminders = data.can_manage_reminders === true;
    }
  } catch (error) {
    if (!isCurrent(key, ticket)) return;
    if (state.dialogMode) state.dialogError = error.message;
    else { state.message = error.message; state.error = true; }
  } finally {
    if (isCurrent(key, ticket)) { state[loadingKey] = false; pending.delete(key); }
  }
}

function queueSearch(kind, keyword) {
  optionVersions[kind] = (optionVersions[kind] || 0) + 1;
  window.clearTimeout(searchTimers[kind]);
  stopRequest(`options:${kind}`);
  state[kind && kind !== 'meta' ? kind + 'Loading' : 'optionsLoading'] = true;
  searchTimers[kind] = window.setTimeout(() => loadOptions(kind, keyword), 250);
}

function changeDepartment() {
  optionVersions.base = (optionVersions.base || 0) + 1;
  state.form.base_id = null;
  state.options.bases = [];
  selectBase(null);
  loadOptions('base');
}
const searchParticipants = keyword => queueSearch('participant', keyword);
const searchSupervisors = keyword => queueSearch('supervisor', keyword);
const searchContacts = keyword => queueSearch('contact', keyword);

async function loadList(page = 1) {
  if (queryCalendar(state.filters, page)) return;
  const ticket = beginRequest('list');
  state.loading = true;
  try {
    const data = await fetchPlans({ ...state.filters, page, page_size: state.pagination.page_size }, { signal: ticket.controller.signal });
    if (!isCurrent('list', ticket)) return;
    state.rows = data.items || [];
    state.pagination = { page, page_size: state.pagination.page_size, total: 0, ...data.pagination };
    const lastPage = Math.max(1, Math.ceil(state.pagination.total / state.pagination.page_size));
    if (state.pagination.page > lastPage) await loadList(lastPage);
  } catch (error) {
    if (isCurrent('list', ticket)) { state.message = error.message; state.error = true; }
  } finally {
    if (isCurrent('list', ticket)) { state.loading = false; pending.delete('list'); }
  }
}

function openInCalendar(row, column, event) {
  if (column?.type === 'selection' || column?.label === '操作' || event?.target.closest('button,a,input,label')) return;
  if (column?.property === 'base_name' || (!row.visit_date && row.status !== 'pending_time')) return openDialog('detail', row);
  locate(row);
}

function setFilter({ key, value }) {
  state.filters[key] = value ?? '';
}

function resetFilters() {
  state.filters = emptyFilters();
  loadList(1);
}

function refresh() {
  state.message = '';
  state.error = false;
  loadOptions('meta');
  loadList(state.pagination.page);
}

async function selectBase(id) {
  selectedBase.value = baseOptions.value.find(item => Number(item.id) === Number(id)) || null;
  Object.assign(state.form, visitAssignees());
  state.form.participant_ids = [];
  stopRequest('base-people');
  loadingPeople.value = Boolean(id);
  if (!id) return;
  const ticket = beginRequest('base-people');
  state.dialogError = '';
  try {
    const data = await fetchBaseVisitOptions({ kind: 'base_people', base_id: id }, { signal: ticket.controller.signal });
    if (!isCurrent('base-people', ticket)) return;
    state.form.participant_ids = data.participants.map(personId);
    state.options.participants = mergeOptions(data.participants, state.options.participants);
  } catch (error) {
    if (isCurrent('base-people', ticket)) state.dialogError = error.message;
  } finally {
    if (isCurrent('base-people', ticket)) { loadingPeople.value = false; pending.delete('base-people'); }
  }
}

function selectContact(id) {
  const person = contactOptions.value.find(item => personId(item) === Number(id));
  state.form.contact_person = person?.name || person?.account_name || '';
  state.form.contact_phone = person?.mobile || person?.phone || '';
}

function cancelSearches() {
  stopRequest('base-people');
  loadingPeople.value = false;
  for (const kind of ['', 'base', 'teacher', 'participant', 'supervisor', 'contact']) {
    window.clearTimeout(searchTimers[kind]);
    stopRequest(`options:${kind}`);
    if (kind) state[kind + 'Loading'] = false;
  }
  state.baseLoading = false;
  state.teacherLoading = false;
  state.optionsLoading = false;
}

function closeDialog() {
  if (busy.value) return;
  dialogVersion += 1;
  stopRequest('detail');
  cancelSearches();
  state.dialogMode = '';
  state.dialogError = '';
  state.detailLoading = false;
  state.detail = null;
  state.form = {};
  selectedBase.value = null;
}

function openCreate(date = '') {
  if (busy.value || !state.options.can_assign) return;
  closeDialog();
  const operator = state.options.operator;
  state.options.bases = [];
  state.options.contacts = operator ? [operator] : [];
  state.form = { ...visitTimeFields(null, date), ...visitAssignees(), dep_id: null, base_id: null, participant_ids: [], supervisor_id: null, contact_account_id: operator ? personId(operator) : null, contact_person: operator?.name || '', contact_phone: operator?.mobile || '', project_year: '', remark: '' };
  state.dialogMode = 'assign';
  loadOptions();
}

async function openDialog(mode, item, part) {
  if (busy.value) return;
  if (mode === 'delete' && directListDelete.value) return saveDialog(mode, item);
  closeDialog();
  state.dialogMode = 'detail';
  state.detailLoading = true;
  const ticket = beginRequest('detail');
  try {
    const data = await fetchBaseVisitDetail(item.id, { signal: ticket.controller.signal });
    if (!isCurrent('detail', ticket)) return;
    state.detail = data;
    if (mode !== 'detail' && !(mode === 'record' && data.record) && !canAct(mode, data.item, data.permissions)) {
      state.dialogError = '当前安排已变更或没有此项操作权限，请查看最新详情。';
      return;
    }
    if (mode === 'record') {
      closeDialog();
      recordWindow.value.openPlan(data, part, canEditPart(data.item, part));
      return;
    }
    state.form = formFor(mode, data);
    state.dialogMode = mode;
    if (mode === 'assign') loadOptions();
  } catch (error) {
    if (isCurrent('detail', ticket)) state.dialogError = error.message;
  } finally {
    if (isCurrent('detail', ticket)) { state.detailLoading = false; pending.delete('detail'); }
  }
}

function formFor(mode, detail) {
  const item = detail.item;
  if (mode === 'assign') {
    selectedBase.value = { id: item.base_id, name: item.base_name, dep_name: item.base_department, profession_text: item.profession_text, address: item.base_address, base_category: item.base_category, location: item.base_location, manager_name: item.base_manager_name, manager_phone: item.base_manager_phone };
    state.options.participants = mergeOptions(state.options.participants, item.participant_rows);
    state.options.supervisors = mergeOptions(state.options.supervisors, supervisorKey(item) ? [{ account_id: item.supervisor_id, supervisor_teacher_id: item.supervisor_teacher_id, name: item.supervisor_name, teacher_num: item.supervisor_teacher_num, dep_name: item.supervisor_department }] : [], supervisorKey);
    state.options.contacts = mergeOptions(state.options.contacts, item.contact_account_id ? [{ account_id: item.contact_account_id, name: item.contact_account_name, teacher_num: item.contact_teacher_num, dep_name: item.contact_department }] : []);
    const participantIds = Array.isArray(item.participant_ids) ? item.participant_ids.map(Number) : (item.participant_ids ? String(item.participant_ids).split(',').map(Number).filter(Boolean) : []);
    return { ...visitTimeFields(item), ...visitAssignees(item), dep_id: Number(item.dep_id) || null, base_id: Number(item.base_id), participant_ids: participantIds, supervisor_id: supervisorKey(item) || null, contact_account_id: Number(item.contact_account_id || 0) || null, contact_person: item.contact_person || '', contact_phone: item.contact_phone || '', project_year: item.project_year ?? '', remark: item.remark || '' };
  }
  if (mode === 'schedule') return visitTimeFields(item);
  return mode === 'cancel' ? { reason: '' } : {};
}

function formError(mode, form) {
  if (mode === 'assign' && loadingPeople.value) return '正在读取基地走访人员，请稍候。';
  if (mode === 'assign' && (!form.dep_id || !form.base_id || !(form.participant_ids || []).length)) return '请选择学院、实习基地和至少一名走访人员。';
  if (mode === 'assign' && selectedPeople.value.some(person => person.unavailable)) return '请移除不可用的走访人员后再保存。';
  if (mode === 'assign' && form.project_year !== '' && !/^[1-9][0-9]{3}$/.test(String(form.project_year))) return '立项年份应为四位年份。';
  if (mode === 'assign' || mode === 'schedule') return visitTimeError(form);
  if (mode === 'cancel' && !form.reason?.trim()) return '请填写取消原因。';
  return '';
}

async function saveDialog(mode = state.dialogMode, item = state.detail?.item) {
  if (busy.value || state.detailLoading || !['assign', 'schedule', 'cancel', 'delete'].includes(mode)) return;
  if (item ? !canAct(mode, item, item === state.detail?.item ? state.detail.permissions : item) : mode !== 'assign' || !state.options.can_assign) return;
  state.dialogError = formError(mode, state.form);
  if (state.dialogError) return;
  const version = sessionVersion;
  const currentDialog = dialogVersion;
  const payload = { ...state.form, ...(item ? { id: item.id, revision: item.revision } : {}) };
  if (mode === 'assign') Object.assign(payload, supervisorFields(payload.supervisor_id));
  delete payload.title;
  delete payload.visit_period;
  state.saving = true;
  try {
    const save = { assign: assignBaseVisit, schedule: scheduleBaseVisit, cancel: cancelBaseVisit, delete: deleteBaseVisit }[mode];
    const data = await save(payload);
    if (version !== sessionVersion || currentDialog !== dialogVersion) return;
    if (mode === 'delete') {
      state.message = '基地巡查已删除';
      state.error = false;
      await loadList(state.pagination.page);
      if (version === sessionVersion && currentDialog === dialogVersion) {
        state.saving = false;
        closeDialog();
      }
      return;
    }
    state.detail = data;
    state.dialogMode = 'detail';
    state.form = {};
    state.message = { assign: '走访安排已保存', schedule: '走访时间已保存', cancel: '走访安排已取消' }[mode];
    state.error = false;
    if (calendar.mode === 'calendar') locate(data.item);
    await loadList(state.pagination.page);
  } catch (error) {
    if (version === sessionVersion && currentDialog === dialogVersion) {
      if (state.dialogMode) state.dialogError = error.status === 409 && mode !== 'delete' ? `${error.message} 请调整走访人员或时间后重试。` : error.message;
      else { state.error = true; state.message = error.message; }
    }
  } finally {
    if (version === sessionVersion && currentDialog === dialogVersion) state.saving = false;
  }
}

function invalidateSession() {
  sessionVersion += 1;
  dialogVersion += 1;
  for (const ticket of pending.values()) ticket.controller.abort();
  pending.clear();
  for (const timer of Object.values(searchTimers)) window.clearTimeout(timer);
}

watch(visitRecordVersion, () => refresh());
watch(() => props.sessionKey, () => {
  invalidateSession();
  resetCalendar();
  Object.assign(state, initialState());
  selectedBase.value = null;
  loadOptions('meta');
  loadList(1);
}, { immediate: true, flush: 'sync' });

watch(() => props.noticeId, id => {
  if (!id) return;
  openDialog('detail', { id });
  emit('notice-opened');
}, { immediate: true });

onBeforeUnmount(invalidateSession);
</script>

<style scoped>
.base-visit-panel { height: 100%; min-height: 0; min-width: 0; display: flex; flex-direction: column; gap: 10px; padding: 12px; box-sizing: border-box; }
.base-visit-date-filter, .base-visit-form small, .base-visit-files small { color: var(--muted); font-size: 12px; }
.base-visit-panel > .data-list-panel { flex: 1; min-height: 0; }
.base-visit-panel > .data-list-panel.is-calendar { grid-template-rows: auto minmax(0, 1fr); background: var(--surface); }
.is-calendar :deep(.data-list-toolbar) { display: flex; flex-wrap: wrap; gap: 8px; }
.is-calendar :deep(.data-list-query) { flex: 1; }
.is-calendar :deep(.data-list-query .data-list-filters) { flex: 0 1 700px; max-width: 100%; }
.visit-mode { display: inline-flex; align-items: center; gap: 5px; }
.base-visit-panel :deep(.el-table__row) { cursor: pointer; }
.visit-link { border: 0; padding: 0; background: none; color: var(--primary-ink, var(--primary)); cursor: pointer; text-align: left; font: inherit; }
.visit-link:hover { text-decoration: underline; }
.visit-people { white-space: normal; overflow-wrap: anywhere; }
.base-visit-panel .base-visit-date-filter { display: flex; flex: 0 0 213px; width: 213px; max-width: 100%; align-items: center; gap: 8px; }
.base-visit-date-filter > span { flex-shrink: 0; white-space: nowrap; }
.base-visit-date-filter input { flex: 1; min-width: 0; height: var(--toolbar-control-height, 38px); border: 1px solid var(--line); border-radius: var(--control-radius); padding: 0 8px; color: var(--text); background: var(--surface); }
:global(.operation-dialog.base-visit-dialog) { width: min(860px, calc(100vw - 48px)); }
.base-visit-dialog-body { min-height: 160px; display: flex; flex-direction: column; gap: 16px; padding: 18px; overflow: auto; }
.base-visit-context { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.base-visit-context > span { color: var(--muted); font-size: 13px; }
.base-visit-facts { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 10px 16px; margin: 0; font-size: 13px; line-height: 1.6; }
.base-visit-facts dt { color: var(--muted); }
.base-visit-facts dd { min-width: 0; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.base-visit-readonly { padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--control-radius); background: var(--surface-muted, var(--surface)); }
.base-visit-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
@media (min-width: 681px) { .base-visit-form.base-visit-time { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.base-visit-form > label { display: flex; flex-direction: column; gap: 8px; min-width: 0; font-size: 13px; }
.base-visit-wide { grid-column: 1 / -1; }
.base-visit-form input[type='date'], .base-visit-form input[type='time'], .base-visit-form input[type='datetime-local'] { width: 100%; min-width: 0; height: var(--control-height, 34px); padding: 0 10px; border: 1px solid var(--line); border-radius: var(--control-radius); color: var(--text); font: inherit; background: var(--surface); box-sizing: border-box; }
.base-visit-form .el-select { width: 100%; }
.base-visit-record-detail { display:flex; flex-direction:column; gap:12px; min-width:0; }
.base-visit-record-detail h3 { margin:0; font-size:15px; }
@media (max-width: 680px) { .base-visit-form { grid-template-columns: minmax(0, 1fr); } .base-visit-facts { grid-template-columns: 90px minmax(0, 1fr); } }
</style>
