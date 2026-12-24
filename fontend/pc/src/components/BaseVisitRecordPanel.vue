<template>
  <section class="visit-record-panel">
    <PageHeading title="走访记录" description="选择基地保存草稿，完成核验后提交。已提交记录由校级管理员退回后修改。">
      <el-button :disabled="state.deleting" @click="reload">刷新</el-button>
      <el-button v-if="state.canWrite" type="primary" :disabled="state.deleting" @click="recordWindow.open(null, true)">新增记录</el-button>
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
        <el-button :disabled="state.deleting" @click="recordWindow.open(row.id)">查看详情</el-button>
        <el-button :disabled="state.deleting" @click="recordWindow.open(row.id, row.can_edit, 2)">走访核验</el-button>
        <el-button v-if="row.can_edit" :disabled="state.deleting" @click="recordWindow.open(row.id, true)">{{ row.record_status === 'draft' ? '继续填写' : '修改记录' }}</el-button>
        <el-button v-if="row.can_return" type="warning" :disabled="state.deleting" @click="recordWindow.open(row.id, false, 3)">查看并退回</el-button>
        <el-button v-if="row.can_delete" type="danger" :disabled="state.deleting" @click="deleteRecord(row)">删除记录</el-button>
      </template>
    </DataListPanel>
    <VisitRecordWindow ref="recordWindow" :api="visits" :dialog="OperationDialog" :session-key="sessionKey" />
  </section>
</template>

<script setup>
import DataListPanel from './DataListPanel.vue';
import OperationDialog from './OperationDialog.vue';
import VisitRecordWindow from '../../../shared/components/base-visit/VisitRecordWindow.vue';
import { recordLabel, statusOptions, visitContactLabel } from '../../../shared/baseVisitRecords';
import { useVisitRecords } from '../../../shared/useVisitRecords';
import { visits } from '../api/baseVisits';

const props = defineProps({ sessionKey: { type: String, default: '' } });
const { state, recordWindow, loadList, setFilter, resetFilters, deleteRecord } = useVisitRecords(visits, () => props.sessionKey);
const reload = () => loadList(state.pagination.page);
const columns = [
  { prop: 'base_name', label: '基地名称', minWidth: 170 },
  { prop: 'record_status', label: '记录状态', minWidth: 125, formatter: recordLabel, tag: true, tagType: row => ({ submitted: 'success', draft: 'warning', legacy: 'info' })[row.record_status] },
  { prop: 'actual_at', label: '实际走访时间', minWidth: 170 },
  { prop: 'base_department', label: '所属学院', minWidth: 140 },
  { prop: 'has_verification', label: '走访核验', minWidth: 95, formatter: row => Number(row.has_verification) ? '已填写' : '未填写' },
  { prop: 'decision', label: '处理意见', minWidth: 100 },
  { prop: 'participants', label: '参加人员', minWidth: 160 },
  { prop: 'contact_person', label: '合作单位对接人及职务', minWidth: 190, formatter: visitContactLabel },
  { prop: 'news_url', label: '新闻链接', minWidth: 190, defaultVisible: false },
  { prop: 'author_name', label: '填写人', minWidth: 110 },
  { prop: 'updated_at', label: '更新时间', minWidth: 170 },
];
const filters = [
  { key: 'keyword', label: '关键词', type: 'text', placeholder: '基地或人员' },
  { key: 'record_status', label: '记录状态', type: 'select', options: statusOptions, placeholder: '全部状态' },
  { key: 'has_verification', label: '走访核验', type: 'select', options: [{ value: '1', label: '已填写' }, { value: '0', label: '未填写' }] },
];
</script>

<style scoped>
.visit-record-panel { height:100%; min-height:0; display:flex; flex-direction:column; gap:10px; padding:12px; box-sizing:border-box; }
.visit-record-panel > .data-list-panel { flex:1; min-height:0; }
.date-filter { display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted); }
.date-filter input { color:var(--text); background:var(--surface); border:1px solid var(--line); border-radius:var(--control-radius); padding:8px; font:inherit; box-sizing:border-box; }
</style>
