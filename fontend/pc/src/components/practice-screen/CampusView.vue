<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import {
  ArrowLeft, ArrowRight, Building2, CalendarClock, ChartNoAxesCombined, ChevronRight, ClipboardCheck,
  FlaskConical, GraduationCap, Layers3, MapPin, Network, Search, X,
} from '@lucide/vue';
import CampusStage from './CampusStage.vue';
import SignChart from './SignChart.vue';
import { buildings, stateText } from './campusPlan';

const props = defineProps({ snapshot: Object, minute: String, lessons: Array, tab: String, dayLabel: String, compact: Boolean });
const emit = defineEmits(['open','date']);
const overview = computed(() => props.tab === 'overview');
const building = ref(null);
const floor = ref(0);
const selectedId = ref(null);
const search = ref('');
const filter = ref('all');
const list = ref(null);
const practice = computed(() => props.snapshot.practice);
const social = computed(() => props.snapshot.social);
const bases = computed(() => props.snapshot.bases);
const internship = computed(() => props.snapshot.internship);
const projects = computed(() => practice.value && practice.value.lab + practice.value.training);
const socialCount = computed(() => social.value && social.value.centralized_projects + social.value.distributed_projects);
const totals = computed(() => [
  ['实践基地', bases.value?.length, '个', Building2], ['社会实践', socialCount.value, '项', Network],
  ['实习任务', internship.value?.tasks, '项', ClipboardCheck], ['实验实训', projects.value, '项', FlaskConical],
].filter(([, n]) => n != null));
const visit = computed(() => [
  ['计划走访', bases.value.reduce((n, b) => n + b.planned, 0)],
  ['实际走访', bases.value.reduce((n, b) => n + b.visited, 0)],
  ['走访基地', bases.value.filter(b => b.visited > 0).length],
]);

function progress(n, total) { return total ? (100 * n / total) : 0; }
function liveCount(rows) { return rows.filter(row => row.state === 'live').length; }
const selected = computed(() => props.lessons.find(row => row.id === selectedId.value));
const all = computed(() => props.lessons.filter(row => !building.value || row.building === building.value.id));
const scoped = computed(() => all.value.filter(row => !floor.value || row.floor === floor.value));
const options = computed(() => {
  const b = building.value;
  return (b ? Array.from({ length: b.floors }, (_, i) => b.floors - i) : buildings).map(item => {
    const rows = all.value.filter(row => b ? row.floor === item : row.building === item.id);
    return {
      id: b ? item : item.id, name: b ? item + ' 层' : item.name, code: b ? item + 'F' : item.code,
      count: rows.length, live: liveCount(rows),
    };
  });
});
const unlocated = computed(() => all.value.filter(row => (building.value ? !row.floor : !row.building)).length);
const courses = computed(() => {
  const query = search.value.trim().toLowerCase();
  const order = { live: 0, upcoming: 1, unknown: 2, finished: 3 };
  const rows = scoped.value.filter(row => (!query || (row.course_name + ' ' + row.label).toLowerCase().includes(query))
    && (filter.value === 'all' || filter.value === row.state || (filter.value === 'other' && !(building.value ? row.floor : row.building))))
    .sort((a, b) => order[a.state] - order[b.state] || (a.start || '').localeCompare(b.start || ''));
  return overview.value ? rows.slice(0,3) : rows;
});

function showBuilding(key) {
  building.value = buildings.find(item => item.id === key) || null;
  showFloor(0);
}
function showFloor(n) {
  floor.value = n;
  resetList();
  if (overview.value && practice.value && building.value) emit('open', 'lessons');
  if (props.compact) list.value?.closest('.jc-board')?.scrollTo({ top: 0 });
}
function resetList() {
  filter.value = 'all';
  search.value = '';
  selectedId.value = null;
  if (list.value) list.value.scrollTop = 0;
}
function choose(row) {
  if (!row) return;
  if (overview.value) emit('open', 'lessons');
  building.value = buildings.find(b => b.id === row.building) || null;
  floor.value = row.floor || 0;
  filter.value = 'all';
  search.value = '';
  selectedId.value = row.id;
  nextTick(() => {
    if (list.value) list.value.scrollTop = 0;
    if (props.compact) list.value?.closest('.jc-board')?.scrollTo({ top: 0 });
  });
}
function showOther() { showFloor(0); filter.value = 'other'; }
watch(overview, value => { if (value) showBuilding(null); });
watch(selected, (row, old) => {
  if (old && !row) selectedId.value = null;
  if (!old || !row || old.id !== row.id) return;
  if (row.building !== old.building || row.floor !== old.floor) choose(row);
  if (old.state === 'live' && row.state !== 'live' && row.room) {
    const current = scoped.value.find(item => item.state === 'live' && item.room === row.room && item.wing === row.wing);
    selectedId.value = current?.id ?? null;
  }
});
</script>

<template>
  <CampusStage :minute="minute" :show-rooms="!overview" :building="building" :floor="floor" :lessons="lessons" :selected="selected" :compact="compact"
    @building="showBuilding" @floor="showFloor" @lesson="choose" />
  <div v-if="building || !overview" class="jc-breadcrumb">
    <button v-if="building" @click="showBuilding(null)"><ArrowLeft :size="15" />校园全景</button>
    <span v-else>点击教学楼查看各层排课</span>
    <template v-if="building">
      <ChevronRight :size="14" /><button @click="showFloor(0)">{{ building.name }}</button>
      <template v-if="floor">
        <ChevronRight :size="14" />
        <button v-if="selected?.room" title="返回整层" @click="selectedId = null">{{ floor }} 层全景</button>
        <span v-else>{{ floor }} 层</span>
      </template>
    </template>
  </div>
  <aside v-if="overview" class="jc-rail jc-left jc-summary">
    <section>
      <h2><ChartNoAxesCombined />实践概况<small>累计数量</small></h2>
      <div class="jc-metrics">
        <div v-for="[name, n, unit, icon] in totals" :key="name">
          <div><component :is="icon" :size="16" />{{ name }}</div>
          <strong>{{ n.toLocaleString() }}</strong>{{ unit }}
        </div>
      </div>
      <p v-if="!totals.length" class="jc-empty">当前管理范围未授权数据模块</p>
    </section>
    <section v-if="practice" class="jc-practice">
      <h2><FlaskConical />实验实训<small>项目构成</small></h2>
      <div class="jc-split">
        <div class="jc-ring">
          <svg viewBox="0 0 124 124" aria-hidden="true">
            <circle cx="62" cy="62" r="59" stroke="#4c9cd3" stroke-width="3.5" stroke-dasharray="1.2 3" opacity=".55" />
            <circle cx="62" cy="62" r="48" stroke="#143a62" />
            <g v-if="projects" transform="rotate(-90 62 62)">
              <circle cx="62" cy="62" r="48" stroke="#5386ff" />
              <circle cx="62" cy="62" r="48" stroke="#56dfeb" pathLength="100"
                :stroke-dasharray="progress(practice.lab, projects)+' 100'" />
            </g>
          </svg>
          <div><strong>{{ projects.toLocaleString() }}</strong>项目总数</div>
        </div>
        <dl class="jc-legend">
          <div><dt>实验项目</dt><dd><strong>{{ practice.lab.toLocaleString() }}</strong> 项</dd></div>
          <div><dt>实训项目</dt><dd><strong>{{ practice.training.toLocaleString() }}</strong> 项</dd></div>
        </dl>
      </div>
    </section>
    <section v-if="social">
      <h2><Network />社会实践<small>项目类型</small></h2>
      <div class="jc-composition">
        <div v-for="[name, value] in [['集中项目', social.centralized_projects], ['分散项目', social.distributed_projects]]" :key="name">
          <div><span>{{ name }}</span><strong>{{ value.toLocaleString() }}</strong> 项</div>
          <div class="jc-meter"><i :style="{ width: progress(value,socialCount)+'%' }"></i></div>
        </div>
      </div>
    </section>
  </aside>
  <aside v-else class="jc-rail jc-left jc-buildings">
    <section>
      <h2><Layers3 />{{ building ? building.name : '教学楼分布' }}<small>{{ dayLabel }}排课</small></h2>
      <div class="jc-counts">
        <div><span>{{ building ? '楼内课次' : '全部课次' }}</span><strong>{{ all.length }}</strong></div>
        <div><span>正在上课</span><strong>{{ liveCount(all) }}</strong></div>
      </div>
    </section>
    <section class="jc-flex-list">
      <div class="jc-building-row jc-list-head">
        <span>{{ building ? '教学楼层' : '楼宇名称' }}</span><span>上课中</span><span>课次</span>
      </div>
      <div class="jc-scroll">
        <button class="jc-building-row" v-for="item in options" :key="item.id" :aria-pressed="floor === item.id"
          @click="building ? showFloor(floor === item.id ? 0 : item.id) : showBuilding(item.id)">
          <span><b>{{ item.name }}</b><small>{{ item.code }}</small></span>
          <strong :class="{ 'jc-live': item.live }">{{ item.live }}</strong><strong>{{ item.count }}</strong><ChevronRight :size="14" />
        </button>
        <button v-if="unlocated" class="jc-building-row" :aria-pressed="filter === 'other'" @click="showOther">
          <span>{{ building ? '楼层未识别' : '校外及待定位' }}</span><span></span><strong>{{ unlocated }}</strong><ChevronRight :size="14" />
        </button>
      </div>
    </section>
    <button class="jc-back" @click="building ? showBuilding(null) : emit('open','overview')">
      <ArrowLeft :size="15" />{{ building ? '返回校园全景' : '返回实践总览' }}
    </button>
  </aside>

  <aside class="jc-rail jc-right" :class="overview ? 'jc-activity' : 'jc-schedule'">
    <section v-if="practice" class="jc-flex-list jc-classes">
      <h2>
        <GraduationCap />{{ overview ? '课堂动态' : '实验实训排课' }}
        <button v-if="overview" @click="emit('open', 'lessons')">全部 {{ lessons.length }} 课次<ChevronRight :size="14" /></button>
        <small v-else>{{ dayLabel }} {{ scoped.length }} 课次</small>
      </h2>
      <div v-if="!overview" class="jc-filter">
        <label class="jc-query">
          <Search :size="15" /><input v-model="search" type="search" placeholder="查找课程或教室" aria-label="查找课程或教室" @input="selectedId = null">
        </label>
        <div class="jc-choice">
          <button v-for="[value,title] in [['all','全部'], ['live','上课中'], ['upcoming','待上课'], ['finished','已结束']]"
            :key="value" :aria-pressed="filter === value" @click="filter = value; selectedId = null">{{ title }}</button>
        </div>
      </div>
      <div v-if="overview" class="jc-live-summary"><i></i>上课中 <strong>{{ liveCount(lessons) }}</strong> 课次</div>
      <article v-else-if="selected" class="jc-detail">
        <button title="收起课程详情" aria-label="收起课程详情" @click="selectedId = null"><X :size="15" /></button>
        <div><small :class="'jc-'+selected.state">{{ stateText[selected.state] }}</small> {{ selected.module_type === 'lab' ? '实验' : '实训' }}</div>
        <h3>{{ selected.course_name }}</h3>
        <p><MapPin :size="15" />{{ selected.label }}</p>
        <p v-if="selected.raw && selected.raw !== selected.label" class="jc-location-source">排课地点 {{ selected.raw }}</p>
        <p><CalendarClock :size="15" />{{ selected.start || '--' }} – {{ selected.end || '--' }}<span v-if="selected.student_count">排课 {{ selected.student_count }} 人</span></p>
        <button v-if="selected.base" class="jc-inline" @click="emit('open','bases',selected.base.id)">查看基地位置<ArrowRight :size="14" /></button>
        <p v-else-if="!selected.building || !selected.floor || !selected.room">{{ selected.place_type === 'outside' ? '校外排课，暂无可查看的关联基地' : '现有排课地点无法定位到具体教室' }}</p>
      </article>
      <div v-else-if="filter === 'other'" class="jc-hint">{{ building ? '显示楼层未识别的课程' : '显示校外及待定位课程' }}</div>
      <div ref="list" class="jc-scroll">
        <button v-for="row in courses" :key="row.id" class="jc-course" :aria-pressed="row.id === selectedId" @click="choose(row)">
          <span><b :title="row.course_name">{{ row.course_name }}</b><small :class="'jc-'+row.state">{{ stateText[row.state] }}</small></span>
          <span><span :title="row.label">{{ row.label }}</span><time>{{ row.start || '--' }}–{{ row.end || '--' }}</time></span>
        </button>
        <div v-if="!courses.length" class="jc-empty">
          <p>{{ !scoped.length ? dayLabel + '暂无实验实训排课' : '没有符合条件的排课' }}</p>
          <button v-if="!lessons.length && practice.previous_date" class="jc-inline" @click="emit('date',practice.previous_date)">
            <ArrowLeft :size="14" />上次排课 {{ practice.previous_date }}
          </button>
          <button v-if="!lessons.length && practice.next_date" class="jc-inline" @click="emit('date',practice.next_date)">
            下次排课 {{ practice.next_date }}<ArrowRight :size="14" />
          </button>
        </div>
      </div>
    </section>
    <SignChart v-if="overview && internship" :days="internship.days" :day-label="dayLabel" />
    <section v-if="overview && bases" class="jc-visits">
      <h2><MapPin />{{ dayLabel }}基地走访<button @click="emit('open','bases')">查看分布<ChevronRight :size="14" /></button></h2>
      <div class="jc-counts">
        <div v-for="[name, n] in visit" :key="name"><span>{{ name }}</span><strong>{{ n }}</strong></div>
      </div>
    </section>
  </aside>
</template>
