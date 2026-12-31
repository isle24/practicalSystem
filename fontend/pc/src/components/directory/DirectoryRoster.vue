<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { CalendarDays, ChevronLeft, ChevronRight, List, Orbit, Search, X } from '@lucide/vue';
import { request } from '../../api/client';
import { keywordRule } from '../../utils/tableFilters';
import StudentClasses from '../StudentClasses.vue';
import DirectoryAvatar from './DirectoryAvatar.vue';
import RosterOrbit from './RosterOrbit.vue';

const props = defineProps({
  kind: String,
  endpoint: String,
  criteria: Object,
  selected: Object,
  animate: Boolean,
  canViewTimetable: Boolean,
});
const mode = defineModel('mode', { type: String, default: 'orbit' });
const emit = defineEmits(['back']);
const teacher = props.kind === 'teacher';
const person = teacher ? '教师' : '学生';
const number = teacher ? '工号' : '学号';
const nameKey = props.kind + '_name';
const numKey = props.kind + '_num';
const statuses = { enabled: '启用', disabled: '停用' };
const fields = [nameKey, numKey].map(field => ({ field, searchable: true }));
const keyword = ref('');
const page = ref(1);
const size = 20;
const total = ref(props.selected.count);
const pages = computed(() => Math.ceil(total.value / size));
const rows = shallowRef([]);
const loading = ref(true);
const error = ref('');
const list = ref(null);
const timetable = ref(null);
const student = ref(null);
let pending;
let timer;

async function load() {
  clearTimeout(timer);
  pending?.abort();
  const controller = pending = new AbortController();
  const query = new URLSearchParams({ ...props.criteria, with_avatar: '1', page: page.value, page_size: size });
  const search = keywordRule(keyword.value, '', fields);
  if (search) query.set('list_filters', JSON.stringify([search]));
  loading.value = true;
  error.value = '';
  try {
    const data = await request(props.endpoint + '?' + query, { signal: controller.signal });
    if (controller.signal.aborted) return;
    rows.value = data.items;
    total.value = data.pagination.total;
    if (list.value) list.value.scrollTop = 0;
  } catch (reason) {
    if (controller.signal.aborted) return;
    rows.value = [];
    error.value = reason.message;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}
function showClasses(row) {
  student.value = row;
  nextTick(() => timetable.value?.showModal());
}
function changePage(next) {
  page.value = next;
  load();
}
watch(keyword, () => {
  pending?.abort();
  clearTimeout(timer);
  page.value = 1;
  loading.value = true;
  timer = window.setTimeout(load, 250);
});
watch(() => props.canViewTimetable, allowed => { if (!allowed) timetable.value.close(); });
onBeforeUnmount(() => {
  pending?.abort();
  clearTimeout(timer);
  timetable.value.close();
});
load();
</script>

<template>
  <div class="roster">
    <section class="people">
      <header>
        <h2>{{ person }}名单<small v-if="selected.code">班号 {{ selected.code }}</small></h2>
        <div class="mode" role="group" aria-label="名单显示方式">
          <button type="button" :aria-pressed="mode === 'orbit'" @click="mode = 'orbit'"><Orbit aria-hidden="true" />头像环绕</button>
          <button type="button" :aria-pressed="mode === 'list'" @click="mode = 'list'"><List aria-hidden="true" />列表</button>
        </div>
        <label class="atlas-search">
          <Search aria-hidden="true" />
          <input v-model="keyword" type="search" :aria-label="'搜索姓名或' + number" :placeholder="'搜索姓名或' + number"
            maxlength="80" @keydown.enter.prevent="load">
        </label>
      </header>
      <div ref="list" class="results" :aria-busy="loading">
        <div v-if="loading" class="empty-state">正在读取名单…</div>
        <div v-else-if="error" class="empty-state" role="alert">{{ error }}<button type="button" @click="load">重试</button></div>
        <div v-else-if="!rows.length" class="empty-state">
          {{ keyword.trim() ? '没有匹配的' + person : '当前范围暂无' + person + '档案' }}
          <button v-if="keyword" type="button" @click="keyword = ''">清空搜索</button>
        </div>
        <RosterOrbit v-else-if="mode === 'orbit'" :rows="rows" :total="total" :person="person"
          :animate="animate && !student" :can-view-timetable="canViewTimetable"
          @classes="showClasses" @back="emit('back')" />
        <table v-else :aria-label="person + '名单'">
          <thead><tr><th>姓名</th><th>{{ number }}</th><th>{{ teacher ? '学院' : '行政班' }}</th><th>{{ teacher ? '职称' : '档案状态' }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <th scope="row">
                <button v-if="canViewTimetable && row.student_num" type="button" class="name" @click="showClasses(row)"
                  :aria-label="'查看' + row.student_name + '（' + row.student_num + '）的教学班'" title="查看教学班">
                  <DirectoryAvatar :row="row" />{{ row.student_name || row.student_num }}<CalendarDays aria-hidden="true" :size="15" />
                </button>
                <span v-else class="name"><DirectoryAvatar :row="row" />{{ row[nameKey] || '—' }}</span>
              </th>
              <td class="number">{{ row[numKey] || '—' }}</td>
              <td>{{ (teacher ? row.dep_name : row.class_name) || '—' }}</td>
              <td :class="{ disabled: row.status === 'disabled' }">{{ teacher ? row.title || '—' : statuses[row.status] || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer>
        <span role="status">{{ loading || error ? '' : (keyword.trim() ? '匹配 ' : '共 ') + total.toLocaleString('zh-CN') + ' 人' }}</span>
        <nav v-if="pages > 1" class="pager" aria-label="名单翻页">
          <button type="button" aria-label="上一页" :disabled="loading || page <= 1" @click="changePage(page - 1)"><ChevronLeft /></button>
          <span aria-live="polite">{{ page }} / {{ pages }}</span>
          <button type="button" aria-label="下一页" :disabled="loading || page >= pages" @click="changePage(page + 1)"><ChevronRight /></button>
        </nav>
        <span class="tip">{{ mode === 'orbit' ? (canViewTimetable ? '悬停查看学号，点击查看教学班' : '悬停查看' + number + '，点击固定') : canViewTimetable ? '点击姓名查看教学班' : '' }}</span>
      </footer>
    </section>
    <dialog ref="timetable" class="timetable" aria-label="学生教学班" @close="student = null">
      <header><h1>学生教学班</h1><button type="button" aria-label="关闭教学班" @click="timetable.close()"><X /></button></header>
      <StudentClasses v-if="student && canViewTimetable" :key="student.id" :student="student" />
    </dialog>
  </div>
</template>

<style scoped>
.roster { height: 100%; min-height: 330px; padding: 2.2vh var(--edge) 2vh; }
.roster :is(h1, h2) { margin: 0; padding: 0; }
.people { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 1em; }
.roster header, .roster footer { display: flex; align-items: center; gap: 10px 18px; flex-wrap: wrap; justify-content: space-between; }
.roster h2 { font-size: 1.32em; font-weight: 550; letter-spacing: .05em; margin-right: auto; }
.roster h2 small { margin-left: 1em; color: var(--a-soft); font: .7em var(--a-mono); letter-spacing: normal; }
.roster footer { display: grid; grid-template-columns: 1fr auto 1fr; color: var(--a-soft); min-height: 38px; }
.tip { grid-column: 3; justify-self: end; }
.mode { display: flex; padding: 3px; border: 1px solid var(--a-line); background: #03152b; border-radius: 9px; }
.people .mode button { display: flex; align-items: center; gap: .52em; padding: .4em 1em; border-radius: 6px; font-size: .95em; color: #b6cbe0; }
.people .mode button[aria-pressed="true"] { background: #13446b; box-shadow: inset 0 0 0 1px #5dccea54; color: #b8fcff; font-weight: 600; }
.mode svg { width: 1.16em; height: 1.16em; }
.results { position: relative; overflow: auto; min-width: 0; overscroll-behavior: contain; padding: 5px; margin: -5px; }
.results table { width: 100%; min-width: 615px; border-collapse: separate; border-spacing: 0; color: #d3e6f8; font: inherit; text-align: start; }
.results th, .results td { padding: .65em 1.5em; border-bottom: 1px solid var(--a-line); text-align: start; font-weight: 450; }
.results thead th { position: sticky; top: -5px; z-index: 1; background: #102d4b; color: #bddeff; }
.results tbody tr { background: #071d36c9; }
.results tr:is(:hover, :focus-within) { background: #0e3051; }
.results tbody .name { display: inline-flex; align-items: center; gap: .85em; color: var(--a-ink); font-size: 1.06em; font-weight: 550; }
.results .name svg { color: var(--a-blue); flex: none; }
.number { font-family: var(--a-mono); }
.results .disabled { color: #ffce8b; }
.timetable {
  --muted: #adc8de;
  --surface: #0b2341;
  --surface-2: #163456;
  --line: #234263;
  color: var(--a-ink);
  background: var(--surface);
  border: 1px solid #316797;
  padding: 0;
  border-radius: 10px;
  width: min(960px, 92vw);
  max-height: 82vh;
  overscroll-behavior: contain;
}
.timetable[open] { display: flex; flex-direction: column; }
.timetable::backdrop { background: #010c1cd9; overflow: hidden; overscroll-behavior: contain; }
.timetable header { padding: 12px 16px; border-bottom: 1px solid var(--line); }
.timetable h1 { font-size: 1.2em; }
.timetable header button { width: 32px; height: 32px; }
@media (max-width: 940px), (max-height: 600px) {
  .roster { padding-block: 10px; }
  .people { gap: .6em; }
  .roster footer { display: flex; }
  .tip, .roster h2 small { display: none; }
}
@media (max-width: 720px) {
  .people .mode button { padding-inline: .6em; }
  .people { grid-template-columns: minmax(0, 1fr); }
  .mode { margin-left: auto; }
}
</style>
