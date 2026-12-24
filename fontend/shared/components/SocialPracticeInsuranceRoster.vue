<script setup>
import PageSizeSelect from './PageSizeSelect.vue';
import { computed, getCurrentInstance, onBeforeUnmount, ref, watch } from 'vue';
import SearchableChoice from './SearchableChoice.vue';

const { ElTable: desktopTable, ElTableColumn: desktopColumn } = getCurrentInstance().appContext.components;
const order = ref({});
const props = defineProps({ projects: { type: Array, default: () => [] }, project: Object, request: { type: Function, required: true } });
const emit = defineEmits(['queued']);
const projects = computed(() => props.projects.filter(item => item.can_view_insurance_roster));
const projectId = ref(props.project?.id || (projects.value.length === 1 ? projects.value[0].id : ''));
const search = ref(''), page = ref(1), pageSize = ref(20), total = ref(0), items = ref([]);
const loading = ref(false), exporting = ref(false), error = ref(''), retry = ref(0);
const projectOptions = computed(() => projects.value.filter(row => row.title.includes(search.value.trim())).map(row => ({ value: row.id, label: row.title })));
const projectName = computed(() => props.project?.title || projects.value.find(row => row.id === projectId.value)?.title || '');
let active = true;
onBeforeUnmount(() => { active = false; });
watch(projectId, () => { page.value = 1; });
watch([projectId, page, retry, order, pageSize], async ([id, number], _, cleanup) => {
  let current = true;
  cleanup(() => { current = false; });
  items.value = [];
  total.value = 0;
  error.value = '';
  loading.value = Boolean(id);
  if (!id) return;
  try {
    const query = new URLSearchParams({ ...order.value, project_id: id, page: number, page_size: pageSize.value });
    const data = await props.request('/social-practice/insurance-roster?' + query);
    if (!current) return;
    items.value = data.items;
    total.value = Number(data.pagination.total);
    if (number > 1 && !data.items.length) page.value = Math.max(1, Math.ceil(total.value / pageSize.value));
  } catch (e) { if (current) error.value = e.message; }
  finally { if (current) loading.value = false; }
}, { immediate: true });

async function exportRoster() {
  if (exporting.value || !total.value) return;
  exporting.value = true;
  error.value = '';
  try {
    const { task } = await props.request('/social-practice/export-insurance-roster', { method: 'POST', body: JSON.stringify({ project_id: projectId.value }) });
    if (active) emit('queued', task);
  } catch (e) { if (active) error.value = e.message; }
  finally { if (active) exporting.value = false; }
}
</script>

<template>
  <section class="insurance-roster">
    <label v-if="!project && projects.length" class="insurance-project"><span>选择实践项目</span>
      <SearchableChoice v-model="projectId" label="实践项目" placeholder="按项目名称选择或搜索" :options="projectOptions" :selected-label="projectName"
        :disabled="exporting" @search="search = $event" />
    </label>
    <strong v-if="project">{{ project.title }}</strong>
    <p v-if="!project && !projects.length">当前没有获授权查看保险名单的项目。</p>
    <template v-if="projectId">
      <p>仅列出已确认参加统一购险的学生。打印表含完整身份证号码，请仅用于办理保险。</p>
      <div class="insurance-actions">
        <span role="status">{{ loading ? '正在读取名单' : '共 ' + total + ' 人' }}</span>
        <button type="button" :disabled="loading || exporting || !total" @click="exportRoster">{{ exporting ? '正在创建任务' : '导出可打印名单' }}</button>
      </div>
      <p v-if="error" role="alert">{{ error }} <button type="button" :disabled="loading || exporting" @click="retry++">刷新名单</button></p>
      <div v-if="items.length || order.list_filters" class="insurance-table">
        <component :is="desktopTable" v-if="desktopTable" :data="items" width-storage-key="social-insurance-roster"
          :list-sort="order" @list-sort="value => { order = { ...order, ...value }; page = 1; }">
          <component :is="desktopColumn" prop="student_num" label="学号" min-width="120" />
          <component :is="desktopColumn" prop="insured_name" label="投保姓名" min-width="120" />
          <component :is="desktopColumn" prop="identity_masked" column-key="identity_last_four" label="身份证（脱敏）" min-width="195" />
        </component>
        <table v-else>
          <thead><tr><th scope="col">学号</th><th scope="col">投保姓名</th><th scope="col">身份证（脱敏）</th></tr></thead>
          <tbody><tr v-for="row in items" :key="row.student_id"><td>{{ row.student_num }}</td><td>{{ row.insured_name }}</td><td>{{ row.identity_masked }}</td></tr></tbody>
        </table>
      </div>
      <p v-else-if="!loading && !error">该项目暂无已确认购买的学生。</p>
      <nav v-if="total" aria-label="保险名单分页">
        <PageSizeSelect v-model="pageSize" :disabled="loading || exporting" @update:model-value="page = 1" />
        <button type="button" :disabled="page <= 1 || loading || exporting" @click="page--">上一页</button>
        <span>第 {{ page }} / {{ Math.ceil(total / pageSize) }} 页</span>
        <button type="button" :disabled="page * pageSize >= total || loading || exporting" @click="page++">下一页</button>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.insurance-roster, .insurance-project { display: grid; min-width: 0; gap: 10px; color: var(--text, var(--app-text)); font-size: 14px; }
.insurance-project { gap: 4px; }
.insurance-roster p { margin: 0; color: var(--muted, var(--app-text-secondary)); }
.insurance-roster [role="alert"] { color: var(--danger, var(--app-danger)); }
.insurance-actions, .insurance-roster nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.insurance-roster button { cursor: pointer; padding: 6px 10px; min-height: 34px; border: 1px solid var(--line, var(--app-line)); border-radius: 5px; color: inherit; background: var(--surface, var(--app-surface)); font: inherit; }
.insurance-roster button:disabled { opacity: .55; cursor: default; }
.insurance-roster .insurance-actions button { color: var(--primary-ink, var(--app-primary)); }
.insurance-table { overflow-x: auto; }
.insurance-roster table { width: 100%; border-collapse: collapse; }
.insurance-roster :is(th, td) { text-align: start; padding: 7px 6px; border-block-end: 1px solid var(--line, var(--app-line)); }
.insurance-roster :is(td:first-child, td:last-child) { white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 600px) { .insurance-roster button { min-height: 42px; } }
</style>
