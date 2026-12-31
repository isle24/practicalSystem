<script setup>
import PageSizeSelect from './PageSizeSelect.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import WorkflowHistory from './WorkflowHistory.vue';
import ExpenseExcelTools from './ExpenseExcelTools.vue';
import ExpenseLedgerTable from './ExpenseLedgerTable.vue';
import { isBaseWorkflow, workflowEntityLabels, workflowSnapshot } from '../workflowPresentation';
const props = defineProps({
  pageHeading: String, expenseFilters: Boolean, detailPage: Object,
  request: { type: Function, required: true },
  backendUrl: { type: Function, default: value => value },
  accountId: { type: [Number, String], required: true },
  notificationId: { type: Number, default: 0 },
  reviewEntry: { type: Number, default: 0 },
  entityType: { type: String, default: '' },
});
const emit = defineEmits(['open-expense', 'pending-count']);
const kind = ref('review');
const expenseEntity = ref('base_expense');
const filterType = computed(()=>props.expenseFilters ? expenseEntity.value : props.entityType);
const items = ref([]);
const selected = ref(null);
const historyPanel = ref(null);
const showList = computed(() => !selected.value || !!props.detailPage);
const busy = ref(false);
const message = ref('');
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
let generation = 0;
let disposed = false;
const label = entityType => workflowEntityLabels[entityType] || '审批申请';
const title = item => {
  const snapshot = workflowSnapshot(item);
  return snapshot.title || snapshot.course_name || snapshot.name || label(item.entity_type);
};
const nodeName = item => item.node_name || item.nodes_json?.[Number(item.position) - 1]?.name;
const nodeCount = item => item.node_count || item.nodes_json?.length;
const expenseColumns = [
  {key:'title',label:'申请内容',width:220,wide:true,value:title},
  {key:'node',label:'当前节点',width:155,value:r=>nodeName(r) || '—'},
  {key:'round',label:'审批轮次',width:95,value:r=>'第 '+r.round+' 轮'},
  {key:'actions',label:'操作',width:100,fixed:'right'},
];
async function load(updateSelection = true, notificationId = 0, openSingle = false) {
  const version = ++generation;
  const current = () => !disposed && version === generation;
  busy.value = true;
  message.value = '';
  try {
    const query = new URLSearchParams({ compact: 1, kind: kind.value, page: page.value, page_size: pageSize.value });
    if (filterType.value) query.set('entity_type', filterType.value);
    if (notificationId) query.set('outbox_id', notificationId);
    const data = await props.request(`/workflow/inbox?${query}`);
    if (!current()) return;
    if (notificationId) {
      const target = data.items?.[0];
      if (!target) {
        message.value = '当前角色无法查看该审批，请切换到接收待办的角色或检查审批权限。';
        return;
      }
      kind.value = target.kind;
      open(target);
      return;
    }
    items.value = data.items || [];
    pageSize.value = Number(data.pagination?.page_size || pageSize.value);
    total.value = Number(data.pagination?.total || 0);
    if (kind.value === 'review' && !filterType.value) emit('pending-count', total.value);
    if (openSingle && total.value === 1 && items.value.length === 1) open(items.value[0]);
    const lastPage = Math.max(1, Math.ceil(total.value / pageSize.value));
    if (page.value > lastPage) { page.value = lastPage; await load(updateSelection); return; }
    if (updateSelection && selected.value) {
      const updated = items.value.find(item => item.task_id === selected.value.task_id && item.instance_id === selected.value.instance_id);
      if (updated) selected.value = updated;
    }
  } catch (error) { if (current()) { items.value = []; total.value = 0; message.value = error.message; } }
  finally { if (current()) busy.value = false; }
}
function open(item) {
  if (item.entity_type === 'base_expense') { emit('open-expense', item); return; }
  selected.value = item;
}
async function closeDetail() {
  if (historyPanel.value && !(await historyPanel.value.canLeave())) return;
  selected.value = null;
  load();
}
function changeKind(value) { if (kind.value === value && !selected.value && !message.value) return; kind.value = value; page.value = 1; selected.value = null; items.value = []; load(); }
function refreshInbox() { if (!selected.value && !busy.value) load(false); }
watch(() => [props.accountId, filterType.value, props.notificationId, props.reviewEntry], () => {
  if (props.reviewEntry) kind.value = 'review';
  page.value = 1;
  selected.value = null;
  items.value = [];
  total.value = 0;
  load(true, props.notificationId, Boolean(props.reviewEntry));
}, { immediate: true });
onMounted(() => window.addEventListener('practical:workflow-inbox-changed', refreshInbox));
onBeforeUnmount(() => {
  window.removeEventListener('practical:workflow-inbox-changed', refreshInbox);
  disposed = true;
  generation++;
});
defineExpose({ load });
</script>

<template>
  <section class="workflow-inbox" :class="{ 'workflow-mobile': detailPage }" :aria-busy="busy">
    <component :is="pageHeading || 'header'" :title="pageHeading ? '我的审批' : undefined" :view-key="pageHeading ? 'inbox-' + kind : undefined"
      :description="pageHeading ? '查看待办审批与抄送记录。' : undefined" :hint="pageHeading ? '选择待我审批或抄送给我，打开记录核对办理进度。' : undefined">
      <strong v-if="!pageHeading">我的审批</strong>
      <nav class="workflow-kinds" aria-label="审批记录">
        <button v-for="[value, text] in [['review','待我审批'], ['cc','抄送给我']]" :key="value" type="button"
          :disabled="busy" :aria-pressed="kind === value" @click="changeKind(value)">{{ text }}</button>
      </nav>
      <button v-if="showList" type="button" :disabled="busy" @click="load()">刷新</button>
    </component>
    <nav v-if="expenseFilters && showList" class="expense-inbox-entities" aria-label="审批业务">
      <button v-for="type in ['base_expense','practice_expense_plan']" :key="type" type="button" :disabled="busy" :aria-pressed="expenseEntity===type" @click="expenseEntity=type">{{ label(type) }}</button>
    </nav>
    <ExpenseExcelTools v-if="expenseFilters && showList" kind="inbox" :request="request" :filters="{inbox_kind:kind,entity_type:expenseEntity}"
      :can-import="kind==='review'" :disabled="busy" :account-id="accountId" :backend-url="backendUrl" @imported="load()" />
    <p v-if="message" role="status">{{ message }}</p>
    <component :is="detailPage || 'div'" v-if="selected"
      v-bind="detailPage ? { page: true, modelValue: true, title: selected.kind === 'cc' ? '抄送详情' : '审批详情' } : {}"
      @update:model-value="!$event && closeDetail()">
      <button v-if="!detailPage" type="button" @click="closeDetail">返回列表</button>
      <strong v-if="!detailPage && isBaseWorkflow(selected.entity_type)" class="base-inbox-title">{{ label(selected.entity_type) }}{{ selected.kind === 'cc' ? ' · 抄送' : '' }}</strong>
      <article class="workflow-inbox-detail" :class="{ 'workflow-mobile-detail': detailPage }">
        <strong v-if="detailPage && isBaseWorkflow(selected.entity_type)">{{ label(selected.entity_type) }}</strong>
        <template v-if="!isBaseWorkflow(selected.entity_type)">
          <h3>{{ title(selected) }}</h3>
          <p>{{ label(selected.entity_type) }} · {{ selected.kind === 'cc' ? '抄送' : selected.task_status === 'pending' ? '待办' : '审批记录' }} · 第 {{ selected.round }} 轮</p>
        </template>
        <WorkflowHistory
          ref="historyPanel"
          :key="selected.task_id"
          :entity-type="selected.entity_type"
          :entity-id="selected.entity_id"
          :instance-id="selected.instance_id"
          :instance-revision="selected.revision"
          :task-id="selected.task_id"
          :review-allowed="selected.kind === 'review'"
          :account-id="accountId"
          :request="request"
          :backend-url="backendUrl"
          @updated="load()"
        />
      </article>
    </component>
    <template v-if="showList">
      <ExpenseLedgerTable v-if="expenseFilters" storage-key="expense-inbox" :rows="items" :columns="expenseColumns" row-key="task_id"
        :empty-text="busy ? '正在读取审批记录…' : kind==='review' ? '暂无待处理审批' : '暂无抄送记录'">
        <template #actions="{row}"><button type="button" @click="open(row)">查看办理</button></template>
      </ExpenseLedgerTable>
      <template v-else>
        <p v-if="busy" class="workflow-inbox-empty" role="status">正在读取审批记录…</p>
        <p v-else-if="!message && !items.length" class="workflow-inbox-empty">{{ kind === 'review' ? '暂无待处理审批' : '暂无抄送记录' }}</p>
        <div v-else class="workflow-inbox-list">
          <button v-for="item in items" :key="item.task_id" type="button" class="workflow-inbox-item" @click="open(item)">
            <span class="workflow-subject">
              <strong>{{ title(item) }}</strong>
              <small>{{ [label(item.entity_type), workflowSnapshot(item).organizer_dep_name || workflowSnapshot(item).dep_name,
                '第 ' + item.round + ' 轮', item.received_at?.slice(0, 16)].filter(Boolean).join(' · ') }}</small>
            </span>
            <span class="workflow-stage">
              {{ nodeName(item) || (kind === 'review' ? '待审批' : '抄送') }}
              <small v-if="nodeCount(item)">节点 {{ item.position }} / {{ nodeCount(item) }}</small>
            </span>
            <span class="workflow-open">{{ kind === 'review' ? '去审批' : '查看记录' }}</span>
          </button>
        </div>
      </template>
      <footer v-if="total"><span>共 {{ total }} 条</span><PageSizeSelect v-model="pageSize" :disabled="busy" @update:model-value="page = 1; load()" /><template v-if="total > pageSize"><button :disabled="busy || page <= 1" @click="page--; load()">上一页</button><span>{{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span><button :disabled="busy || page * pageSize >= total" @click="page++; load()">下一页</button></template></footer>
    </template>
  </section>
</template>

<style scoped>
.workflow-inbox { height: 100%; overflow: auto; box-sizing: border-box; padding: var(--app-page-gutter, 16px); container: inbox / inline-size; background: var(--surface, #fff); color: var(--text, #253248); }
.workflow-mobile { height: auto; border-radius: var(--app-radius-panel); background: var(--app-card-bg); box-shadow: var(--app-rim), var(--app-shadow-sm); }
.workflow-mobile > footer { margin-bottom: 0; }
.expense-inbox-entities { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px; }
.expense-inbox-entities [aria-pressed="true"] { border-color:var(--expense-blue); color:var(--expense-blue); }
.expense-excel { margin:8px 0; }
@container expense (max-width: 620px) { .workflow-inbox button { min-height:44px; } }
header,footer { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 16px; }
header strong { margin-right: auto; }
button { min-height: var(--app-touch-size, var(--control-height, 34px)); padding: 6px 12px; border: 1px solid var(--line, #dce2eb); border-radius: var(--control-radius, var(--app-radius-sm, 6px)); background: var(--surface, #fff); color: var(--text, #253248); font: inherit; cursor: pointer; }
button[aria-pressed="true"], button:hover:not(:disabled) { background: var(--primary-soft, #edf4ff); color: var(--primary-ink, #2359a8); }
button:disabled { opacity: .5; cursor: default; }
.workflow-kinds { display: flex; gap: 4px; }
.workflow-kinds button[aria-pressed=true] { border-color: var(--ui-primary-border); font-weight: 600; }
.workflow-inbox-list { border-block: 1px solid var(--line); }
.workflow-inbox-item { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto; align-items: center; gap: 16px; width: 100%; text-align: start; padding: 12px 8px; border: 0; border-radius: 0; font-size: 14px; line-height: 1.5; }
.workflow-inbox-item + .workflow-inbox-item { border-top: 1px solid var(--line); }
.workflow-inbox-item strong { font-weight: 600; }
.workflow-subject, .workflow-stage { display: grid; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
.workflow-inbox-item small, .workflow-inbox-empty { font-size: 13px; color: var(--muted); }
.workflow-open { color: var(--primary-ink, var(--primary)); font-weight: 550; }
@container inbox (max-width: 520px) {
  header { gap: 6px; }
  header > strong { flex-basis: 100%; }
  .workflow-kinds { margin-right: auto; }
  .workflow-kinds button, header > button, footer > button { padding-inline: 8px; }
  .workflow-inbox-item { grid-template-columns: minmax(0,1fr) auto; padding: 12px 8px; gap: 6px 12px; }
  .workflow-subject { grid-column: 1 / -1; }
  .workflow-stage { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; }
}
.workflow-inbox-detail { margin-top: 16px; }
.workflow-mobile-detail { display: grid; grid-template-columns: minmax(0,1fr); gap: 12px; margin: 0; padding: var(--app-page-gutter); overflow-wrap: anywhere; }
.workflow-mobile-detail > :is(h3,p) { margin: 0; }
.base-inbox-title { margin-inline-start: 12px; }
footer { margin-top: 16px; justify-content: flex-end; font-size: 13px; }
</style>
