<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { Building2, CalendarDays, Clock3, GraduationCap, LayoutDashboard, MapPin, Maximize, Minimize, RefreshCw, X } from '@lucide/vue';
import logo from '../../../../shared/assets/social-school-logo.png';
import CampusView from './CampusView.vue';
import { locateLessons, lessonState } from './campusPlan';
import './screen.css';

const AreaView = defineAsyncComponent(() => import('./AreaView.vue'));
const props = defineProps({ request: Function, sample: Object });
const emit = defineEmits(['close']);
const board = ref(null);
const fullscreen = ref(false);
const compact = ref(false);
const snapshot = shallowRef(props.sample || null);
const busy = ref(false);
const error = ref('');
const date = ref('');
const tab = ref('overview');
const baseId = ref(null);
const simulated = ref('10:18');
const current = ref(Date.now());
let offset = 0;
let clockTimer, refreshTimer, pending, observer;
const now = computed(() => new Date(current.value + 28800000).toISOString());
const today = computed(() => props.sample ? props.sample.date : now.value.slice(0, 10));
const time = computed(() => props.sample ? simulated.value + ':00' : now.value.slice(11, 19));
const day = computed(() => snapshot.value?.date || date.value || today.value);
const currentDay = computed(() => day.value === today.value);
const label = computed(() => currentDay.value ? '今日' : day.value.slice(5).replace('-', '/'));
const stamp = computed(() => snapshot.value?.as_of?.slice(11, 19) || '');
const locations = computed(() => locateLessons(snapshot.value?.practice?.lessons, snapshot.value?.bases));
const minute = computed(() => time.value.slice(0, 5));
const lessons = computed(() => {
  const dayOffset = day.value.localeCompare(today.value);
  return locations.value.map(row => ({ ...row, state: lessonState(row, minute.value, dayOffset) }));
});
const campus = computed(() => ['overview', 'lessons'].includes(tab.value));
const tabs = computed(() => [
  ['overview', '实践总览', LayoutDashboard, true],
  ['lessons', '上课位置', GraduationCap, snapshot.value?.practice],
  ['bases', '基地分布', Building2, snapshot.value?.bases],
  ['signs', '实习打卡', MapPin, snapshot.value?.internship],
].filter(([, , , allowed]) => allowed));

async function refresh() {
  if (props.sample || document.hidden) return;
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  busy.value = true;
  try {
    const query = date.value ? '?date=' + encodeURIComponent(date.value) : '';
    const data = await props.request('/practice-screen/overview' + query, { signal: controller.signal, timeoutMs: 20000 });
    if (pending !== controller) return;
    offset = Date.parse(data.as_of) - Date.now();
    current.value = Date.now() + offset;
    snapshot.value = data;
    if (!tabs.value.some(([key]) => tab.value === key)) open('overview');
    error.value = '';
  } catch (e) {
    if (controller.signal.aborted || pending !== controller) return;
    if ([401, 403].includes(e.status)) snapshot.value = null;
    error.value = e.message || '暂时无法读取实践数据';
  } finally {
    if (pending === controller) {
      busy.value = false;
      pending = null;
    }
  }
}
function changeDate(value) {
  date.value = value === today.value ? '' : value;
  snapshot.value = null;
  error.value = '';
  baseId.value = null;
  refresh();
}
function open(key, id = null) {
  tab.value = key;
  baseId.value = id;
}
function tick() {
  current.value = Date.now() + offset;
  if (!date.value && snapshot.value && !currentDay.value && !busy.value && !error.value) refresh();
}
function resume() {
  if (document.hidden) pending?.abort();
  else {
    tick();
    if (!busy.value || pending?.signal.aborted) refresh();
  }
}
function keydown(e) {
  if (e.key !== 'Escape' || document.fullscreenElement || props.sample) return;
  e.preventDefault();
  emit('close');
}
function fullscreenChanged() { fullscreen.value = document.fullscreenElement === board.value; }
async function toggleFullscreen() {
  if (fullscreen.value) await document.exitFullscreen();
  else await board.value.requestFullscreen();
}
const canFullscreen = Boolean(document.fullscreenEnabled);
onMounted(() => {
  if (!props.sample) {
    refresh();
    refreshTimer = setInterval(() => {
      if (!document.hidden && !busy.value && (!date.value || error.value)) refresh();
    }, 30000);
    clockTimer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', resume);
  }
  observer = new ResizeObserver(() => { compact.value = board.value.clientWidth <= 1020; });
  observer.observe(board.value);
  document.addEventListener('fullscreenchange', fullscreenChanged);
});
onBeforeUnmount(() => {
  pending?.abort();
  clearInterval(refreshTimer);
  clearInterval(clockTimer);
  observer?.disconnect();
  document.removeEventListener('visibilitychange', resume);
  document.removeEventListener('fullscreenchange', fullscreenChanged);
});
</script>

<template>
  <main ref="board" class="jc-board" aria-label="实践教学运行中心" :class="{ 'jc-compact': compact }" @keydown.stop="keydown" @mousedown.stop @click.stop>
    <header class="jc-head">
      <div class="jc-brand" aria-label="成都锦城学院">
        <div class="jc-seal"><img :src="logo" alt=""></div>
        <div class="jc-wordmark"><img :src="logo" alt="成都锦城学院"></div>
      </div>
      <svg class="jc-head-rail" viewBox="0 0 1600 84" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 56 H497 L538 80 H1062 L1103 56 H1600 M0 61 H494 L534 84 H1066 L1106 61 H1600" />
        <path d="M90 56H265 M421 56H497L538 80H603 M997 80H1062L1103 56H1179 M1335 56H1510" />
        <path d="M462 46l15 10m-4-10l15 10m-4-10l15 10m639-10l-15 10m4-10l-15 10m4-10l-15 10" />
      </svg>
      <div class="jc-title">
        <h1>实践教学运行中心</h1>
        <span>{{ compact ? '成都锦城学院' : 'JINCHENG · PRACTICE EDUCATION' }}</span>
      </div>
      <div class="jc-time">
        <span v-if="sample" class="jc-sample">演示数据</span>
        <div class="jc-clock">
          <strong>{{ time }}</strong>
          <span>{{ today.replaceAll('-', '.') }}</span>
        </div>
        <button v-if="!sample" :disabled="busy" title="立即刷新" aria-label="立即刷新" @click="refresh"><RefreshCw :class="{ spinning: busy }" :size="17" /></button>
        <button v-if="canFullscreen" :aria-label="fullscreen ? '退出全屏' : '全屏显示'" :title="fullscreen ? '退出全屏' : '全屏显示'" @click="toggleFullscreen">
          <Minimize v-if="fullscreen" :size="18" /><Maximize v-else :size="18" />
        </button>
        <button v-if="!sample" aria-label="关闭实践大屏" title="关闭实践大屏" @click="emit('close')"><X :size="19" /></button>
      </div>
    </header>
    <template v-if="snapshot">
      <div class="jc-context">
        <span><i></i>{{ snapshot.scope }}</span>
        <label v-if="sample">
          <Clock3 :size="14" />模拟时间
          <input v-model="simulated" type="time" aria-label="模拟时间" required @change="simulated ||= '10:18'">
        </label>
        <template v-else>
          <label><CalendarDays :size="14" /><input type="date" aria-label="查看日期" :value="day" @change="changeDate($event.target.value)"></label>
          <button v-if="date" @click="changeDate('')">回到今日</button>
          <span v-else-if="!error">更新于 {{ stamp }}</span>
        </template>
      </div>
      <CampusView v-if="campus" :key="day" :minute="minute" :snapshot="snapshot" :lessons="lessons" :tab="tab" :day-label="label" :compact="compact" @open="open" @date="changeDate" />
      <AreaView v-else :key="day + tab" :snapshot="snapshot" :lessons="lessons" :tab="tab" :day-label="label" :base-id="baseId" :compact="compact" @open="open" />
      <p v-if="error" class="jc-stale" role="alert">刷新失败，保留 {{ stamp }} 数据<button @click="refresh">重试</button></p>
      <footer class="jc-foot">
        <span>{{ campus ? '教学区及室内位置为示意' : '区域汇总 · 非个人实时位置' }}</span>
        <nav aria-label="大屏场景">
          <button v-for="[key, title, icon] in tabs" :key="key" :aria-pressed="key === tab" @click="open(key)">
            <component :is="icon" :size="19" />{{ title }}
          </button>
        </nav>
        <span>{{ sample ? '仅供演示 · 未连接学校数据' : date ? '指定日数据' : '每 30 秒自动刷新' }}</span>
      </footer>
    </template>
    <section v-else class="jc-loading" role="status">
      <RefreshCw v-if="busy" class="spinning" :size="23" />
      <span>{{ error || '正在读取授权范围内的实践数据' }}</span>
      <button v-if="error" @click="refresh">重新读取</button>
      <button v-if="error && date" @click="changeDate('')">回到今日</button>
    </section>
  </main>
</template>
