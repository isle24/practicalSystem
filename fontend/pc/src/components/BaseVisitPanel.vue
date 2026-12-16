<template>
  <section class="base-visit-panel">
    <PageHeading title="基地巡查" :description="state.options.is_teacher ? '填写本人走访时间，查看参与记录' : '安排走访人员，查看走访进度与记录'"
      :hint="calendar.mode === 'calendar' ? (state.options.can_assign ? '单击日期查看当天安排，双击日期新增安排。点击单条安排查看详情。' : '单击日期查看当天安排，点击单条安排查看详情。') : ''">
      <el-segmented :model-value="calendar.mode" :options="visitModes" aria-label="巡查视图" :disabled="busy" @change="switchMode">
        <template #default="{ item }"><span class="visit-mode"><component :is="item.icon" :size="15" />{{ item.label }}</span></template>
      </el-segmented>
      <el-button :loading="state.loading || state.optionsLoading || calendar.loading" :disabled="busy" @click="refresh">刷新</el-button>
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
      :pagination="state.pagination"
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
        <button type="button" class="visit-link" :title="row.visit_date || row.status === 'pending_time' ? '在日历中查看' : '查看详情'" @click.stop="openInCalendar(row)">{{ row.base_name }}</button>
      </template>
      <template #cell-conflict_count="{ row }">
        <el-tag v-if="Number(row.conflict_count) > 0" type="warning">{{ row.conflict_count }} 项人员时间冲突</el-tag>
        <span v-else>—</span>
      </template>
      <template #actions="{ row }">
        <el-button :disabled="busy" @click="openDialog('detail', row)">查看详情</el-button>
        <el-button v-if="canAct('assign', row)" :disabled="busy" @click="openDialog('assign', row)">修改安排</el-button>
        <el-button v-if="canAct('schedule', row)" :disabled="busy" type="primary" @click="openDialog('schedule', row)">填写时间</el-button>
        <el-button v-if="canAct('record', row)" :disabled="busy" type="primary" @click="openDialog('record', row)">{{ row.status === 'completed' ? '修改走访记录' : '填写走访记录' }}</el-button>
        <el-button v-if="canAct('cancel', row)" :disabled="busy" type="danger" plain @click="openDialog('cancel', row)">取消安排</el-button>
        <el-button v-if="canAct('delete', row)" :disabled="busy" type="danger" @click="openDialog('delete', row)">删除</el-button>
      </template>
    </DataListPanel>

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
            <dt>基地地址</dt><dd>{{ state.detail.item.base_address || '—' }}</dd>
            <dt>基地类型</dt><dd>{{ state.detail.item.base_category || '—' }}</dd>
            <dt>立项年份</dt><dd>{{ state.detail.item.project_year ?? '—' }}</dd>
            <dt>基地位置</dt><dd>{{ state.detail.item.base_location || '—' }}</dd>
            <dt>基地负责人</dt><dd>{{ state.detail.item.base_manager_name || '—' }}</dd>
            <dt>负责人电话</dt><dd>{{ state.detail.item.base_manager_phone || '—' }}</dd>
            <dt>负责教师</dt><dd>{{ state.detail.item.teacher_name || '—' }}</dd>
            <dt>所在部门</dt><dd>{{ state.detail.item.teacher_department || '—' }}</dd>
            <dt>主管院长</dt><dd>{{ state.detail.item.supervisor_name ? accountLabel({ name: state.detail.item.supervisor_name, dep_name: state.detail.item.supervisor_department }) : displayAccountNames(state.detail.item.supervisor_id) }}</dd>
            <dt>走访人员</dt><dd>{{ state.detail.item.participant_names?.join('、') || displayAccountNames(state.detail.item.participant_ids) }}</dd>
            <dt>联系人</dt><dd>{{ state.detail.item.contact_person || state.detail.item.contact_account_name ? accountLabel({ name: state.detail.item.contact_person || state.detail.item.contact_account_name, dep_name: state.detail.item.contact_department }) : '—' }}</dd>
            <dt>联系电话</dt><dd>{{ state.detail.item.contact_phone || '—' }}</dd>
            <dt>走访时间</dt><dd>{{ scheduleText(state.detail.item) }}</dd>
            <dt>填写时间</dt><dd>{{ state.detail.item.scheduled_at || '—' }}</dd>
            <dt>备注</dt><dd>{{ state.detail.item.remark || '—' }}</dd>
            <template v-if="state.detail.item.cancel_reason"><dt>取消原因</dt><dd>{{ state.detail.item.cancel_reason }}</dd></template>
          </dl>
          <section v-if="state.detail.record" class="base-visit-record-detail">
            <h3>走访记录</h3>
            <dl class="base-visit-facts">
              <dt>实际走访时间</dt><dd>{{ state.detail.record.actual_at || '—' }}</dd>
              <dt>参加人员</dt><dd>{{ state.detail.record.participants || '—' }}</dd>
              <dt>接待人员</dt><dd>{{ state.detail.record.contact_person || '—' }}</dd>
            </dl>
            <PublicRecordShare v-if="state.detail.record.can_edit" :key="state.detail.record.id" :record="state.detail.record" :save="manageVisitShare" />
            <VisitRecordBody :record="state.detail.record" />
            <div v-if="state.detail.record.attachments?.length" class="base-visit-files">
              <strong>附件</strong>
              <article v-for="file in state.detail.record.attachments" :key="file.file_id || file.id">
                <a v-if="file.url" :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ fileName(file) }}</a><span v-else>{{ fileName(file) }}</span>
                <FilePreviewButton :file="file" />
              </article>
            </div>
          </section>
          <el-empty v-else description="尚未填写走访记录" :image-size="64" />
        </template>

        <form v-else-if="!state.detailLoading && ['assign', 'schedule'].includes(state.dialogMode)" class="base-visit-form" @submit.prevent="saveDialog()">
          <div v-if="'visit_date' in state.form" class="base-visit-form base-visit-wide base-visit-time">
            <label><FormFieldLabel :required="true">走访日期</FormFieldLabel><input v-model="state.form.visit_date" type="date" min="2000-01-01" max="2999-12-31" required></label>
            <label><FormFieldLabel :required="true">开始时间</FormFieldLabel><input v-model="state.form.start_time" type="time" required></label>
            <label><FormFieldLabel :required="true">结束时间</FormFieldLabel><input v-model="state.form.end_time" type="time" required></label>
            <small class="base-visit-wide">结束时间须晚于开始时间，走访人员的时间不能与其他安排重叠。</small>
          </div>
          <template v-if="state.dialogMode === 'assign'">
            <label><FormFieldLabel :required="true">依托学院</FormFieldLabel>
              <el-select v-model="state.form.dep_id" filterable placeholder="请先选择学院" @change="changeDepartment">
                <el-option v-for="dep in state.options.departments" :key="dep.dep_id" :label="dep.dep_name" :value="Number(dep.dep_id)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="true">实习基地</FormFieldLabel>
              <el-select v-model="state.form.base_id" filterable :disabled="!state.form.dep_id" :loading="state.baseLoading" :placeholder="state.form.dep_id ? '输入基地名称或类型搜索' : '请先选择学院'" @change="selectBase">
                <el-option v-for="base in baseOptions" :key="base.id" :label="[base.name, base.base_category, base.disabled_reason].filter(Boolean).join(' · ')" :disabled="Boolean(base.disabled_reason)" :value="Number(base.id)" />
              </el-select>
            </label>
            <label class="base-visit-wide"><span>基地资料</span>
              <dl v-if="selectedBase" class="base-visit-facts base-visit-readonly">
                <dt>基地名称</dt><dd>{{ selectedBase.name || '—' }}</dd>
                <dt>基地地址</dt><dd>{{ selectedBase.address || '—' }}</dd>
                <dt>基地类型</dt><dd>{{ selectedBase.base_category || selectedBase.category || '—' }}</dd>
                <dt>基地负责人</dt><dd>{{ selectedBase.manager_name || '—' }}</dd>
                <dt>负责人电话</dt><dd>{{ selectedBase.manager_phone || '—' }}</dd>
              </dl>
            </label>
            <label><FormFieldLabel :required="true">走访人员</FormFieldLabel>
              <el-select v-model="state.form.participant_ids" multiple filterable remote :remote-method="searchParticipants" :loading="state.optionsLoading" collapse-tags collapse-tags-tooltip placeholder="输入姓名或单位搜索走访人员">
                <el-option v-for="person in participantOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="false">主管院长</FormFieldLabel>
              <el-select v-model="state.form.supervisor_id" filterable remote clearable :remote-method="searchSupervisors" :loading="state.optionsLoading" placeholder="输入姓名或单位搜索主管院长">
                <el-option v-for="person in supervisorOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="false">本次联系人</FormFieldLabel>
              <el-select v-model="state.form.contact_account_id" filterable remote clearable :remote-method="searchContacts" :loading="state.optionsLoading" placeholder="输入姓名或单位搜索系统联系人" @change="selectContact">
                <el-option v-for="person in contactOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" />
              </el-select>
            </label>
            <label><FormFieldLabel :required="false">联系人姓名</FormFieldLabel><el-input v-model="state.form.contact_person" maxlength="180" placeholder="请输入本次走访联系人" /></label>
            <label><FormFieldLabel :required="false">联系电话</FormFieldLabel><el-input v-model="state.form.contact_phone" maxlength="40" placeholder="请输入本次走访联系电话" /></label>
            <label><FormFieldLabel :required="false">立项年份</FormFieldLabel><el-input v-model="state.form.project_year" maxlength="4" inputmode="numeric" placeholder="例如 2026，可留空" /></label>
            <label class="base-visit-wide"><FormFieldLabel :required="false">备注</FormFieldLabel><el-input v-model="state.form.remark" type="textarea" :rows="3" maxlength="10000" /></label>
          </template>
        </form>

        <form v-else-if="!state.detailLoading && state.dialogMode === 'record'" class="base-visit-form" @submit.prevent="saveDialog()">
          <label class="base-visit-wide"><FormFieldLabel :required="true">实际走访时间</FormFieldLabel><input v-model="state.form.actual_at" type="datetime-local" step="1" required></label>
          <label><FormFieldLabel :required="true">参加人员账号</FormFieldLabel><el-select v-model="state.form.participant_ids" multiple filterable remote :remote-method="searchParticipants" :loading="state.optionsLoading" placeholder="输入姓名或单位搜索"><el-option v-for="person in participantOptions" :key="personId(person)" :label="accountLabel(person)" :value="personId(person)" /></el-select></label>
          <label><FormFieldLabel :required="false">参加人员补充</FormFieldLabel><el-input v-model="state.form.participants" maxlength="500" /></label>
          <label><FormFieldLabel :required="false">接待人员</FormFieldLabel><el-input v-model="state.form.contact_person" maxlength="180" /></label>
          <VisitRecordBody class="base-visit-wide" :record="state.form" editable />
          <section class="base-visit-wide base-visit-files">
            <header><FormFieldLabel :required="false">附件（{{ state.form.attachments.length }}/20）</FormFieldLabel><el-button :icon="Upload" :loading="state.uploading" :disabled="state.form.attachments.length >= 20" @click="attachmentInput?.click()">上传附件</el-button></header>
            <input ref="attachmentInput" type="file" hidden multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt" @change="uploadAttachments">
            <article v-for="file in state.form.attachments" :key="file.file_id || file.id">
              <a v-if="file.url" :href="backendUrl(file.url)" target="_blank" rel="noopener noreferrer">{{ fileName(file) }}</a><span v-else>{{ fileName(file) }}</span>
              <FilePreviewButton :file="file" /><el-button link type="danger" @click="removeAttachment(file)">移除</el-button>
            </article>
            <small v-if="!state.form.attachments.length">暂无附件</small>
          </section>
        </form>

        <form v-else-if="!state.detailLoading && state.dialogMode === 'cancel'" class="base-visit-form" @submit.prevent="saveDialog()">
          <label class="base-visit-wide"><FormFieldLabel :required="true">取消原因</FormFieldLabel><el-input v-model="state.form.reason" type="textarea" :rows="4" maxlength="1000" placeholder="请输入取消原因" /></label>
        </form>
        <el-alert v-else-if="!state.detailLoading && state.dialogMode === 'delete'" title="确认删除该巡查？" description="删除后不再显示该巡查，也不再占用走访时间。不再安排后续提醒；已发送或正在处理的提醒无法撤回。历史走访记录和附件将保留。" type="warning" :closable="false" show-icon />
      </div>
      <template #footer>
        <el-button :disabled="busy" @click="closeDialog">关闭</el-button>
        <template v-if="state.dialogMode === 'detail' && state.detail && !state.detailLoading">
          <el-button v-if="canAct('assign', state.detail.item, state.detail.permissions)" :disabled="busy" @click="openDialog('assign', state.detail.item)">修改安排</el-button>
          <el-button v-if="canAct('schedule', state.detail.item, state.detail.permissions)" :disabled="busy" type="primary" @click="openDialog('schedule', state.detail.item)">填写时间</el-button>
          <el-button v-if="canAct('record', state.detail.item, state.detail.permissions)" :disabled="busy" type="primary" @click="openDialog('record', state.detail.item)">{{ state.detail.record ? '修改走访记录' : '填写走访记录' }}</el-button>
          <el-button v-if="canAct('cancel', state.detail.item, state.detail.permissions)" :disabled="busy" type="danger" plain @click="openDialog('cancel', state.detail.item)">取消安排</el-button>
          <el-button v-if="canAct('delete', state.detail.item, state.detail.permissions)" :disabled="busy" type="danger" @click="openDialog('delete', state.detail.item)">删除</el-button>
        </template>
        <el-button v-else-if="state.dialogMode !== 'detail'" :type="['cancel', 'delete'].includes(state.dialogMode) ? 'danger' : 'primary'" :loading="state.saving" :disabled="state.detailLoading || state.uploading" @click="saveDialog()">{{ saveButtonText }}</el-button>
      </template>
    </OperationDialog>
  </section>
</template>

<script setup>
import VisitRecordBody from '../../../shared/components/VisitRecordBody.vue';
import PublicRecordShare from '../../../shared/components/PublicRecordShare.vue';
import { useBusinessRecords } from '../../../shared/businessRecords';
import BaseVisitCalendar from '../../../shared/components/BaseVisitCalendar.vue';
import { useBaseVisitCalendar, visitModes, visitStatuses as statusOptions } from '../../../shared/baseVisitCalendar';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Plus, Upload } from '@lucide/vue';
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import FilePreviewButton from '../../../shared/components/FilePreviewButton.vue';
import { backendUrl } from '../api/client';
import { uploadFile } from '../api/system';
import { manageVisitShare, assignBaseVisit, cancelBaseVisit, deleteBaseVisit, fetchBaseVisitDetail, fetchBaseVisitOptions, fetchBaseVisits, saveBaseVisitRecord, scheduleBaseVisit } from '../api/baseVisits';

const { enabled: directListDelete } = useBusinessRecords('baseVisit.plan');
const props = defineProps({ sessionKey: { type: String, required: true } });
const emptyFilters = () => ({ keyword: '', status: '', dep_id: '', visit_date: '' });
const initialState = () => ({
  options: { can_assign: false, is_teacher: false, bases: [], teachers: [], participants: [], supervisors: [], contacts: [], departments: [] },
  rows: [], pagination: { page: 1, page_size: 20, total: 0 }, filters: emptyFilters(),
  loading: false, optionsLoading: false, baseLoading: false, teacherLoading: false,
  saving: false, uploading: false, detailLoading: false,
  message: '', error: false, dialogError: '', dialogMode: '', detail: null, form: {},
});
const state = reactive(initialState());
const selectedBase = ref(null);
const attachmentInput = ref(null);
const busy = computed(() => state.saving || state.uploading);
const dialogTitle = computed(() => ({ detail: '走访详情', assign: state.detail ? '修改走访安排' : '新增走访安排', schedule: '填写走访时间', record: state.detail?.record ? '修改走访记录' : '填写走访记录', cancel: '取消走访安排', delete: '删除基地巡查' }[state.dialogMode] || '基地巡查'));
const saveButtonText = computed(() => ({ assign: '保存安排', schedule: '保存时间', record: '保存记录', cancel: '确认取消', delete: '确认删除' }[state.dialogMode] || '保存'));
const { calendar, locate, switchMode, queryCalendar, resetCalendar } = useBaseVisitCalendar(fetchBaseVisits, loadList, () => props.sessionKey);
const columns = [
  { prop: 'base_name', label: '基地名称', minWidth: 180, required: true },
  { prop: 'teacher_name', label: '负责教师', minWidth: 110 },
  { prop: 'teacher_department', label: '所在部门', minWidth: 130 },
  { key: 'visit_time', label: '走访时间', minWidth: 230, formatter: scheduleText },
  { prop: 'contact_phone', label: '联系电话', minWidth: 140 },
  { prop: 'status', label: '状态', minWidth: 100, tag: true, tagType: row => statusType(row.status), formatter: row => statusText(row.status) },
  { prop: 'conflict_count', label: '时段提醒', minWidth: 200 },
  { prop: 'base_address', label: '基地地址', minWidth: 220, defaultVisible: false },
  { prop: 'base_category', label: '基地类型', minWidth: 120, defaultVisible: false },
  { prop: 'project_year', label: '立项年份', minWidth: 110, formatter: row => row.project_year ?? '—' },
  { prop: 'base_location', label: '基地位置', minWidth: 150, defaultVisible: false },
  { prop: 'scheduled_at', label: '填写时间', minWidth: 170, defaultVisible: false },
  { prop: 'remark', label: '备注', minWidth: 180, defaultVisible: false },
];
const listFilters = computed(() => [
  { key: 'keyword', label: '基地或教师', placeholder: '请输入基地名称或教师' },
  { key: 'status', label: '状态', type: 'select', options: statusOptions },
  ...(state.options.departments.length ? [{ key: 'dep_id', label: '学院', type: 'select', options: state.options.departments.map(item => ({ value: item.dep_id, label: item.dep_name })) }] : []),
]);
const baseOptions = computed(() => includeSelection(state.options.bases, selectedBase.value, 'id'));
const participantOptions = computed(() => state.options.participants || state.options.teachers || []);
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

function mergeOptions(items, extra) {
  const values = Array.isArray(extra) ? extra : [];
  const merged = [...items];
  for (const item of values) if (!merged.some(existing => personId(existing) === personId(item))) merged.unshift(item);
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
  return [item.name || item.account_name || item.real_name || item.nickname || '账号', item.dep_name || item.organization_name].filter(Boolean).join(' · ');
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
  const loadingKey = kind === 'base' ? 'baseLoading' : kind === 'teacher' ? 'teacherLoading' : 'optionsLoading';
  state[loadingKey] = true;
  try {
    const params = kind ? { kind, [kind + '_keyword']: keyword } : { kind: 'form' };
    if (kind === 'base' || !kind) params.dep_id = state.form.dep_id;
    const data = await fetchBaseVisitOptions(params, { signal: ticket.controller.signal });
    if (!isCurrent(key, ticket)) return;
    state.options.can_assign = data.can_assign === true;
    state.options.is_teacher = data.is_teacher === true;
    if (applies('base')) state.options.bases = state.form.dep_id ? data.bases || [] : [];
    if (kind === 'teacher') state.options.teachers = data.teachers || [];
    if (applies('participant')) {
      state.options.participants = mergeOptions(data.participants || [], state.options.participants.filter(item => (state.form.participant_ids || []).map(Number).includes(personId(item))));
    }
    if (applies('supervisor')) {
      state.options.supervisors = mergeOptions(data.supervisors || [], state.options.supervisors.filter(item => Number(state.form.supervisor_id) === personId(item)));
    }
    if (applies('contact')) {
      state.options.contacts = mergeOptions(data.contacts || [], state.options.contacts.filter(item => Number(state.form.contact_account_id) === personId(item)));
    }
    if (kind === 'meta') { state.options.departments = data.departments || []; state.options.operator = data.operator; }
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
  state[kind === 'base' ? 'baseLoading' : kind === 'teacher' ? 'teacherLoading' : 'optionsLoading'] = true;
  searchTimers[kind] = window.setTimeout(() => loadOptions(kind, keyword), 250);
}

function changeDepartment() {
  optionVersions.base = (optionVersions.base || 0) + 1;
  state.form.base_id = null;
  state.options.bases = [];
  selectedBase.value = null;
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
    const data = await fetchBaseVisits({ ...state.filters, page, page_size: state.pagination.page_size }, { signal: ticket.controller.signal });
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
  if (!row.visit_date && row.status !== 'pending_time') return openDialog('detail', row);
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

function selectBase(id) {
  selectedBase.value = baseOptions.value.find(item => Number(item.id) === Number(id)) || null;
  if (selectedBase.value) {
    state.form.base_category = selectedBase.value.base_category || selectedBase.value.category || '';
    state.form.base_location = selectedBase.value.base_location || selectedBase.value.location || '';
  }
}

function selectContact(id) {
  const person = contactOptions.value.find(item => personId(item) === Number(id));
  state.form.contact_person = person?.name || person?.account_name || '';
  state.form.contact_phone = person?.mobile || person?.phone || '';
}

function cancelSearches() {
  for (const kind of ['', 'base', 'teacher', 'participant', 'supervisor', 'contact']) {
    window.clearTimeout(searchTimers[kind]);
    stopRequest(`options:${kind}`);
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
  state.form = { dep_id: null, base_id: null, participant_ids: [], supervisor_id: null, contact_account_id: operator ? personId(operator) : null, contact_person: operator?.name || '', contact_phone: operator?.mobile || '', project_year: '', remark: '' };
  if (date) Object.assign(state.form, { visit_date: date, start_time: '', end_time: '' });
  state.dialogMode = 'assign';
  loadOptions();
}

async function openDialog(mode, item) {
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
    if (mode !== 'detail' && !canAct(mode, data.item, data.permissions)) {
      state.dialogError = '当前安排已变更或没有此项操作权限，请查看最新详情。';
      return;
    }
    state.form = formFor(mode, data);
    state.dialogMode = mode;
    if (mode === 'assign') loadOptions();
    if (mode === 'record') loadOptions('participant');
  } catch (error) {
    if (isCurrent('detail', ticket)) state.dialogError = error.message;
  } finally {
    if (isCurrent('detail', ticket)) { state.detailLoading = false; pending.delete('detail'); }
  }
}

function formFor(mode, detail) {
  const item = detail.item;
  if (mode === 'assign') {
    selectedBase.value = { id: item.base_id, name: item.base_name, dep_name: item.base_department, address: item.base_address, base_category: item.base_category, location: item.base_location, manager_name: item.base_manager_name, manager_phone: item.base_manager_phone };
    state.options.participants = mergeOptions(state.options.participants, item.participant_rows);
    state.options.supervisors = mergeOptions(state.options.supervisors, item.supervisor_id ? [{ account_id: item.supervisor_id, name: item.supervisor_name, dep_name: item.supervisor_department }] : []);
    state.options.contacts = mergeOptions(state.options.contacts, item.contact_account_id ? [{ account_id: item.contact_account_id, name: item.contact_account_name, dep_name: item.contact_department }] : []);
    const participantIds = Array.isArray(item.participant_ids) ? item.participant_ids.map(Number) : (item.participant_ids ? String(item.participant_ids).split(',').map(Number).filter(Boolean) : []);
    return { dep_id: Number(item.dep_id) || null, base_id: Number(item.base_id), participant_ids: participantIds, supervisor_id: Number(item.supervisor_id || 0) || null, contact_account_id: Number(item.contact_account_id || 0) || null, contact_person: item.contact_person || '', contact_phone: item.contact_phone || '', project_year: item.project_year ?? '', remark: item.remark || '' };
  }
  if (mode === 'schedule') return { visit_date: item.visit_date || '', start_time: item.start_time?.slice(0, 5) || '', end_time: item.end_time?.slice(0, 5) || '' };
  if (mode === 'record') {
    const record = detail.record || {};
    const ids = record.participant_ids || item.participant_ids || [];
    state.options.participants = mergeOptions(state.options.participants, record.participant_rows || item.participant_rows);
    state.options.participants = mergeOptions(state.options.participants, ids.filter(id => !state.options.participants.some(person => personId(person) === Number(id))).map(account_id => ({ account_id, name: '历史参加人员' })));
    return { rich: record.rich || {}, news_url: (record.id ? record.news_url : item.news_url) || '', record_revision: record.revision, participant_ids: record.participant_ids || item.participant_ids || [], actual_at: (record.actual_at || localDateTime()).replace(' ', 'T'), participants: record.participants_auto_generated ? '' : record.participants || '', contact_person: record.contact_person || '', content: record.content || '', problems: record.problems || '', follow_up: record.follow_up || '', attachments: [...(record.attachments || [])] };
  }
  return mode === 'cancel' ? { reason: '' } : {};
}

function localDateTime() {
  const value = new Date();
  const pad = number => String(number).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
}

function formError(mode, form) {
  if (mode === 'assign' && (!form.dep_id || !form.base_id || !(form.participant_ids || []).length)) return '请选择学院、实习基地和至少一名走访人员。';
  if (mode === 'assign' && form.project_year !== '' && !/^[1-9][0-9]{3}$/.test(String(form.project_year))) return '立项年份应为四位年份。';
  if ('visit_date' in form) {
    if (!form.visit_date || !form.start_time || !form.end_time) return '请填写走访日期、开始时间和结束时间。';
    if (form.end_time <= form.start_time) return '结束时间应晚于开始时间。';
  }
  if (mode === 'record' && (!form.actual_at || !form.content?.trim() || !form.participant_ids?.length)) return '请选择参加人员，并填写实际走访时间和走访内容。';
  if (mode === 'cancel' && !form.reason?.trim()) return '请填写取消原因。';
  return '';
}

async function saveDialog(mode = state.dialogMode, item = state.detail?.item) {
  if (busy.value || state.detailLoading || !['assign', 'schedule', 'record', 'cancel', 'delete'].includes(mode)) return;
  if (item ? !canAct(mode, item, item === state.detail?.item ? state.detail.permissions : item) : mode !== 'assign' || !state.options.can_assign) return;
  state.dialogError = formError(mode, state.form);
  if (state.dialogError) return;
  const version = sessionVersion;
  const currentDialog = dialogVersion;
  const payload = { ...state.form, ...(item ? { id: item.id, revision: item.revision } : {}) };
  delete payload.title;
  delete payload.visit_period;
  if (mode === 'record') {
    payload.participants_text_mode = payload.participants?.trim() ? 'custom' : 'auto';
    payload.actual_at = payload.actual_at.replace('T', ' ');
    if (payload.actual_at.length === 16) payload.actual_at += ':00';
    payload.attachment_ids = [...new Set(payload.attachments.map(file => Number(file.file_id || file.id)).filter(Boolean))];
    delete payload.attachments;
  }
  state.saving = true;
  try {
    const save = { assign: assignBaseVisit, schedule: scheduleBaseVisit, record: saveBaseVisitRecord, cancel: cancelBaseVisit, delete: deleteBaseVisit }[mode];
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
    state.message = { assign: '走访安排已保存', schedule: '走访时间已保存', record: '走访记录已保存', cancel: '走访安排已取消' }[mode];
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

function fileName(file) {
  return file.download_name || file.name || file.file_name || `附件 #${file.file_id || file.id}`;
}

async function uploadAttachments(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (!files.length || busy.value || state.dialogMode !== 'record') return;
  if (state.form.attachments.length + files.length > 20) {
    state.dialogError = '附件最多 20 个，请减少选择的文件。';
    return;
  }
  const version = sessionVersion;
  const currentDialog = dialogVersion;
  state.uploading = true;
  state.dialogError = '';
  try {
    for (const file of files) {
      const uploaded = await uploadFile(file, { category: 'base_visit', is_temporary: 'false' });
      if (version !== sessionVersion || currentDialog !== dialogVersion) return;
      if (!state.form.attachments.some(item => Number(item.file_id || item.id) === Number(uploaded.file_id))) {
        state.form.attachments.push({ id: uploaded.file_id, file_id: uploaded.file_id, name: uploaded.name || file.name, url: uploaded.url || '' });
      }
    }
  } catch (error) {
    if (version === sessionVersion && currentDialog === dialogVersion) state.dialogError = error.message;
  } finally {
    if (version === sessionVersion && currentDialog === dialogVersion) state.uploading = false;
    event.target.value = '';
  }
}

function removeAttachment(file) {
  const id = Number(file.file_id || file.id);
  state.form.attachments = state.form.attachments.filter(item => Number(item.file_id || item.id) !== id);
}

function invalidateSession() {
  sessionVersion += 1;
  dialogVersion += 1;
  for (const ticket of pending.values()) ticket.controller.abort();
  pending.clear();
  for (const timer of Object.values(searchTimers)) window.clearTimeout(timer);
}

watch(() => props.sessionKey, () => {
  invalidateSession();
  resetCalendar();
  Object.assign(state, initialState());
  selectedBase.value = null;
  loadOptions('meta');
  loadList(1);
}, { immediate: true, flush: 'sync' });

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
.base-visit-record-detail, .base-visit-record-text, .base-visit-files { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.base-visit-record-detail h3 { margin: 0; font-size: 15px; }
.base-visit-record-text > strong, .base-visit-files > strong, .base-visit-files header { font-size: 13px; }
.base-visit-record-text p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.8; }
.base-visit-files header, .base-visit-files article { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.base-visit-files header { justify-content: space-between; }
.base-visit-files article > a, .base-visit-files article > span { flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 13px; }
.base-visit-files article > a { color: var(--el-color-primary); }
@media (max-width: 680px) { .base-visit-form { grid-template-columns: minmax(0, 1fr); } .base-visit-facts { grid-template-columns: 90px minmax(0, 1fr); } }
</style>
