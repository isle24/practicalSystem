<template>
  <section class="visit-record-panel">
    <PageHeading title="走访记录" :description="managedOnly ? '未参与的走访，检查和走访情况都提交后可查看详情及附件。' : '走访结束后可从「走访补填」选择原场次。两项都提交后自动完成。'">
      <el-button :disabled="state.deleting" @click="reload">刷新</el-button>
      <el-button v-if="state.canManageChecks" :disabled="state.deleting" @click="settings = true">检查项目设置</el-button>
      <template v-if="state.canWrite">
        <el-button :disabled="state.deleting" @click="recordWindow.openSupplement()">走访补填</el-button>
        <el-button v-for="(label, part) in visitParts" :key="part" type="primary" :disabled="state.deleting" @click="recordWindow.open(null, part, true)">新增{{ label }}</el-button>
      </template>
    </PageHeading>
    <el-alert v-if="state.message" :title="state.message" type="error" :closable="false" />
    <DataListPanel :columns="columns" :filters="filters" :filter-values="state.filters" :extra-filter-keys="['actual_date']"
      :rows="state.rows" delete-resource="baseVisit.record" v-model:pagination="state.pagination" :loading="state.loading"
      :storage-key="'practical:pc:columns:' + sessionKey + ':baseVisitRecords'"
      @filter-change="setFilter" @search="loadList()" @reset="resetFilters" @page-change="loadList">
      <template #filters>
        <label class="date-filter">实际走访日期<input v-model="state.filters.actual_date" type="date" @change="loadList()"></label>
      </template>
      <template #actions="{ row }">
        <el-button v-for="(label, part) in visitParts" :key="part" :disabled="state.deleting"
          @click="recordWindow.open(row.id, part, canEditPart(row, part))">{{ partAction(row, part) }}</el-button>
        <el-button v-if="row.can_delete" type="danger" :disabled="state.deleting" @click="deleteRecord(row)">删除记录</el-button>
      </template>
    </DataListPanel>
    <VisitRecordWindow ref="recordWindow" :managed-only="managedOnly" :api="visits" :dialog="OperationDialog" :session-key="sessionKey" />
    <BaseVisitCheckSettings v-if="settings && state.canManageChecks" :key="sessionKey" @close="settings = false" />
  </section>
</template>

<script setup>
import { ref, watch } from 'vue';
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import BaseVisitCheckSettings from './BaseVisitCheckSettings.vue';
import VisitRecordWindow from '../../../shared/components/base-visit/VisitRecordWindow.vue';
import { canEditPart, partAction, partSummary, recordLabel, statusOptions, visitContactLabel, visitParts, visitSlot } from '../../../shared/baseVisitRecords';
import { useVisitRecords } from '../../../shared/useVisitRecords';
import { visits } from '../api/baseVisits';

const props = defineProps({ sessionKey: { type: String, default: '' }, managedOnly: Boolean });
const settings = ref(false);
watch(() => props.sessionKey, () => { settings.value = false; });
const { state, recordWindow, loadList, setFilter, resetFilters, deleteRecord } = useVisitRecords(visits, props);
const reload = () => loadList(state.pagination.page);
const columns = [
  { prop: 'base_name', label: '基地名称', minWidth: 170 },
  { prop: 'visit_date', label: '安排时间', minWidth: 185, formatter: row => visitSlot(row) || '—' },
  { prop: 'verification_operator', label: '检查操作人', minWidth: 155, formatter: row => partSummary(row, 'verification') },
  { prop: 'situation_operator', label: '记录操作人', minWidth: 155, formatter: row => partSummary(row, 'situation') },
  { prop: 'record_status', label: '记录状态', minWidth: 145, formatter: recordLabel, tag: true, tagType: row => ({ submitted: 'success', draft: 'warning', legacy: 'info' })[row.record_status] },
  { prop: 'actual_at', label: '实际走访时间', minWidth: 170 },
  { prop: 'base_department', label: '所属学院', minWidth: 140 },
  { prop: 'has_verification', label: visitParts.verification, minWidth: 95, formatter: row => Number(row.has_verification) ? '已填写' : '未填写' },
  { prop: 'check_version', label: '检查表版本', minWidth: 110, filterType: 'number', formatter: row => row.check_version ? 'V' + row.check_version : '—' },
  { prop: 'check_conclusion', label: '总体结论', minWidth: 100 },
  { prop: 'decision', label: '不达标处理', minWidth: 110, formatter: row => row.check_conclusion === '不达标' ? row.decision || '未选择' : '—' },
  { prop: 'participants', label: '参加人员', minWidth: 160 },
  { prop: 'contact_person', label: '合作单位对接人及职务', minWidth: 190, formatter: visitContactLabel },
  { prop: 'news_url', label: '新闻链接', minWidth: 190, defaultVisible: false },
  { prop: 'author_name', label: '记录创建人', minWidth: 120, defaultVisible: false },
  { prop: 'updated_at', label: '更新时间', minWidth: 170 },
];
const filters = [
  { key: 'keyword', label: '关键词', type: 'text', placeholder: '基地或人员' },
  { key: 'record_status', label: '记录状态', type: 'select', options: statusOptions, placeholder: '全部状态' },
  { key: 'has_verification', label: visitParts.verification, type: 'select', options: [{ value: '1', label: '已填写' }, { value: '0', label: '未填写' }] },
  { key: 'check_conclusion', label: '总体结论', type: 'select', options: ['已达标', '待整改', '不达标'].map(value => ({ value, label: value })) },
];
</script>

<style scoped>
.visit-record-panel { height:100%; min-height:0; display:flex; flex-direction:column; gap:10px; padding:12px; box-sizing:border-box; }
.visit-record-panel > .data-list-panel { flex:1; min-height:0; }
.date-filter { white-space:nowrap; display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted); }
.date-filter input { color:var(--text); background:var(--surface); border:1px solid var(--line); border-radius:var(--control-radius); padding:8px; font:inherit; box-sizing:border-box; }
</style>
