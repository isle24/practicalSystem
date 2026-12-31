<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { visitRecordVersion } from '../../baseVisitRecords';
import VisitRecordWindow from './VisitRecordWindow.vue';
import VisitReportRows from './VisitReportRows.vue';
import './visit.css';

const props = defineProps({ kind: String, api: Object, sessionKey: String, mobile: Boolean, dialog: Object });
const empty = () => ({ keyword: '', year: '', dep_id: '', category: '' });
const query = ref(empty()), applied = ref(empty()), data = ref(null);
const loading = ref(false), exporting = ref(false), preview = ref(false), error = ref(''), message = ref('');
const recordWindow = ref(null), pageSize = ref(20);
const issues = computed(() => props.kind === 'issues');
const title = computed(() => issues.value ? '在册基地问题清单' : '拟立项、拟撤销、待整改三类清单');
const description = computed(() => (issues.value ? '每次走访一行，按检查表列出未达标的检查项目和未勾选的要点。' : '已提交的待整改记录直接列入。不达标记录按所选的拟立项或拟撤销归类，已达标不列入。') + '可按实际走访年度筛选。');
const changed = computed(() => Object.keys(query.value).some(key => query.value[key] !== applied.value[key]));
const disabled = computed(() => loading.value || exporting.value || changed.value || !data.value?.items.length);
const formats = [{ key: 'docx', label: '导出 Word' }, { key: 'xlsx', label: '导出 Excel' }];
let request, generation = 0;

async function load(page = 1, filters = query.value) {
  request?.abort();
  const { signal } = request = new AbortController();
  const selected = { ...filters };
  loading.value = true;
  error.value = message.value = '';
  try {
    const result = await props.api.get('reports', { ...selected, kind: props.kind, page, page_size: pageSize.value }, signal);
    if (signal.aborted) return;
    const last = Math.max(1, Math.ceil(result.pagination.total / result.pagination.page_size));
    if (page > last) return load(last, selected);
    if (selected.year && !result.years.includes(selected.year)) result.years = [...result.years, selected.year].sort((a, b) => b - a);
    applied.value = selected;
    data.value = result;
    if (!result.items.length) preview.value = false;
  } catch (e) {
    if (!signal.aborted) { error.value = e.message; data.value = null; preview.value = false; }
  } finally { if (!signal.aborted) loading.value = false; }
}
function go(page) { load(page, applied.value); }
function reset() { query.value = empty(); load(); }
async function download(format) {
  if (disabled.value || !data.value.can_export) return;
  const current = generation;
  exporting.value = true;
  message.value = error.value = '';
  try {
    await props.api.post('report-export', { kind: props.kind, format, ...applied.value });
    if (current === generation) message.value = '已创建全量导出任务，请到下载中心领取。';
  } catch (e) { if (current === generation) error.value = e.message; }
  finally { if (current === generation) exporting.value = false; }
}
watch(() => [props.sessionKey, props.kind], () => {
  generation++;
  data.value = null;
  exporting.value = preview.value = false;
  reset();
}, { immediate: true, flush: 'sync' });
function reload() { go(data.value?.pagination.page || 1); }
watch(visitRecordVersion, reload);
defineExpose({ reload, canLeave: () => recordWindow.value?.canLeave() ?? true });
onBeforeUnmount(() => { generation++; request?.abort(); });
</script>

<template>
  <section class="visit-ui visit-report" :class="{ 'mobile mobile-card': mobile }">
    <component :is="mobile ? 'header' : 'PageHeading'" v-bind="mobile ? {} : { title, description }">
      <div v-if="mobile">
        <h2>{{ title }}</h2>
        <p class="visit-help">{{ description }}</p>
      </div>
      <div class="visit-ui visit-actions" :class="{ mobile }">
        <button type="button" class="visit-btn" :disabled="disabled" @click="preview = true">预览</button>
        <template v-if="data?.can_export">
          <button v-for="format in formats" :key="format.key" type="button" class="visit-btn" :class="{ primary: format.key === 'xlsx' }"
            :disabled="disabled" @click="download(format.key)">{{ format.label }}</button>
        </template>
      </div>
    </component>
    <form class="report-filters" @submit.prevent="load()">
      <input v-model.trim="query.keyword" class="visit-input" type="search" aria-label="基地或学院名称" maxlength="180" placeholder="基地或学院名称">
      <select v-model="query.year" class="visit-input" aria-label="走访年度" @change="load()">
        <option value="">全部年度</option><option v-for="year in data?.years" :key="year" :value="year">{{ year }} 年</option>
      </select>
      <select v-model="query.dep_id" class="visit-input" aria-label="学院" @change="load()">
        <option value="">全部学院</option><option v-for="dep in data?.departments" :key="dep.dep_id" :value="dep.dep_id">{{ dep.dep_name }}</option>
      </select>
      <select v-model="query.category" class="visit-input" :aria-label="issues ? '问题类别' : '清单类型'" @change="load()">
        <option value="">{{ issues ? '全部问题类别' : '全部清单类型' }}</option>
        <option v-for="name in data?.categories" :key="name">{{ name }}</option>
      </select>
      <div class="visit-actions">
        <button type="submit" class="visit-btn primary" :disabled="loading">查询</button>
        <button type="button" class="visit-btn" :disabled="loading" @click="reset">重置</button>
      </div>
    </form>
    <div v-if="error" role="alert" class="danger">{{ error }}</div>
    <div v-else-if="message || loading || changed" role="status" class="visit-notice">{{ loading ? '查询中…' : changed ? '请先查询，再预览或导出。' : message }}</div>
    <VisitReportRows v-if="data" :data="data" :mobile="mobile" :loading="loading" @page="go" @size-change="pageSize = $event; go(1)" @open="recordWindow.open($event)" />
    <component :is="dialog" v-if="preview && data" title="清单预览"
      v-bind="mobile ? { modelValue: true } : { visible: true, dialogClass: 'visit-sheet' }"
      @close="preview = false" @update:model-value="preview = $event">
      <div class="visit-ui report-preview" :class="{ mobile }">
        <VisitReportRows :data="data" :loading="loading" :mobile="mobile" preview @page="go" @size-change="pageSize = $event; go(1)" />
      </div>
      <template v-if="!mobile || data.can_export || error || message" #footer>
        <div class="visit-ui visit-footer" :class="{ mobile }">
          <div v-if="error || message" :class="error ? 'danger' : 'visit-notice'" role="status">{{ error || message }}</div>
          <div class="visit-actions">
            <button v-if="!mobile" type="button" class="visit-btn" @click="preview = false">关闭</button>
            <template v-if="data.can_export">
              <button v-for="format in formats" :key="format.key" type="button" class="visit-btn" :disabled="disabled" @click="download(format.key)">{{ format.label }}</button>
            </template>
          </div>
        </div>
      </template>
    </component>
    <VisitRecordWindow ref="recordWindow" :api="api" :dialog="dialog" :mobile="mobile" :session-key="sessionKey" />
  </section>
</template>

<style scoped>
.visit-report { display:flex; flex-direction:column; height:100%; min-height:0; gap:12px; padding:12px; container-type:inline-size; }
.visit-report.mobile { height:auto; }
.visit-report header { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.visit-report h2 { margin:0 0 4px; font-size:17px; color:inherit; }
.report-filters { display:grid; grid-template-columns:minmax(135px,1.4fr) minmax(97px,.7fr) minmax(110px,1fr) minmax(131px,1fr) auto; gap:8px; }
.report-preview { min-height:0; display:flex; flex-direction:column; overflow:hidden; }
@container (max-width:660px) {
  .report-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .report-filters input { grid-column:1/-1; }
}
.mobile .visit-actions { gap:5px; }
.mobile .visit-btn { padding:7px 9px; font-size:13px; }
</style>
