<script setup>
import { computed, ref, watch } from 'vue';
import { ArrowLeft, Building2, ChevronRight, CircleCheck, Landmark, MapPin, MapPinned, Search, X } from '@lucide/vue';
import SignChart from './SignChart.vue';
import chengdu from './maps/chengdu.json';
import sichuan from './maps/sichuan.json';
import china from './maps/china.json';

const props = defineProps({ snapshot: Object, tab: String, dayLabel: String, baseId: Number, lessons: Array, compact: Boolean });
const emit = defineEmits(['open']);
const signing = computed(() => props.tab === 'signs');
const bases = computed(() => props.snapshot.bases || []);
const internship = computed(() => props.snapshot.internship);
const level = ref('chengdu');
const atlas = { chengdu, sichuan, china };
const regions = [['chengdu','成都'], ['sichuan','四川'], ['china','全国']];
const map = computed(() => atlas[level.value]);
const active = ref(null);
const chosen = ref(null);
const grid = ref('');
const filter = ref('all');
const search = ref('');
const hover = ref(null);
const leftList = ref(null);
const rightList = ref(null);
const district = computed(() => new Map(map.value.regions.map(r => [r.code, r])));
const context = document.createElement('canvas').getContext('2d');
const paths = computed(() => map.value.regions.filter(r => r.name).map(r => [r, new Path2D(r.d)]));
const campus = computed(() => project({ lng: 103.948, lat: 30.729 }));
function project({ lng, lat }) {
  const m = map.value;
  return { x: (lng - m.west) / (m.east - m.west) * 2000, y: (m.north - lat) / (m.north - m.south) * m.height };
}
function adminArea(region) {
  const code = Number(region.code);
  if (level.value === 'chengdu' && code === 510100 || level.value === 'sichuan' && code === 510000) {
    return { ...region, ...project(region), name: region.name + '（未细分）' };
  }
  const unit = ({ chengdu: 1, sichuan: 100, china: 10000 })[level.value];
  return district.value.get(Math.floor(code / unit) * unit);
}
const zones = computed(() => {
  const groups = new Map();
  function add(region, entry, value) {
    if (!region) return;
    if (!groups.has(region.code)) groups.set(region.code, { ...region, value: 0, rows: [] });
    const group = groups.get(region.code);
    group.value += value;
    group.rows.push(entry);
  }
  if (signing.value) {
    for (const cell of internship.value.cells) {
      const { x, y } = project(cell);
      if (x < 0 || x > 2000 || y < 0 || y > map.value.height) continue;
      const region = paths.value.find(([, path]) => context.isPointInPath(path, x, y, 'evenodd'))?.[0];
      add(region, { key: cell.lng + '/' + cell.lat, x, y, count: cell.count }, cell.count);
    }
    for (const group of groups.values()) group.rows.sort((a,b) => a.y - b.y || a.x - b.x);
  } else {
    for (const base of bases.value) if (base.region) add(adminArea(base.region), base, 1);
  }
  return Array.from(groups.values()).sort((a, b) => b.value - a.value);
});

const unit = computed(() => signing.value ? '人次' : '个');
const visibleTotal = computed(() => zones.value.reduce((total, r) => total + r.value, 0));
const signTotal = computed(() => internship.value?.days[props.snapshot.date] || 0);
const validSigns = computed(() => internship.value?.cells.reduce((n, item) => n + item.count, 0) || 0);
const totals = computed(() => signing.value
  ? [['签到人次',signTotal.value],['有坐标',validSigns.value],['无坐标',signTotal.value - validSigns.value]]
  : [['实践基地',bases.value.length],['已启用',bases.value.filter(b => b.enabled).length],['待定位',bases.value.filter(b => !b.region).length]]);
const region = computed(() => zones.value.find(item => item.code === active.value));
const regionMap = computed(() => new Map(zones.value.map(item => [item.code, item])));
const picked = computed(() => bases.value.find(row => row.id === chosen.value));
const siteLessons = computed(() => props.lessons.filter(row => row.base?.id === chosen.value));
const baseOptions = computed(() => [
  ['all','全部'], ['visited','已走访'], ['planned','有计划'], ...(internship.value ? [['signs','有签到']] : []), ['unmapped','待定位'],
]);
const results = computed(() => {
  const query = search.value.trim().toLowerCase();
  return (region.value?.rows || bases.value).filter(row => (!query || (row.name + (row.region?.name || '')).toLowerCase().includes(query))
    && (filter.value === 'all' || (filter.value === 'unmapped' ? !row.region : row[filter.value] > 0)))
    .sort((a,b) => b.visited - a.visited || b.planned - a.planned || b.signs - a.signs);
});
const groups = computed(() => region.value ? [region.value] : zones.value);
const point = computed(() => grid.value && groups.value.flatMap(group => group.rows).find(cell => cell.key === grid.value));
const visits = computed(() => {
  const rows = region.value?.rows || bases.value;
  return [['走访计划', rows.reduce((sum,b) => sum + b.planned, 0)], ['实际走访', rows.reduce((sum,b) => sum + b.visited, 0)],
    ['已访基地', rows.filter(b => b.visited).length]];
});

function short(name) {
  return name.replace('藏族羌族自治州','州').replace(/(彝族|藏族)自治州/,'州').replace(/(维吾尔|壮族|回族)?自治区|特别行政区/,'');
}
function fill(region) {
  if (selectedRegion.value === region.code || hover.value === region.code && regionMap.value.has(region.code)) return 'url(#jc-hot)';
  const count = regionMap.value.get(region.code)?.value;
  if (!count) return 'url(#jc-land)';
  const scale = Math.sqrt(count / zones.value[0].value);
  return signing.value ? 'hsl(186 66% ' + (22 + 20 * scale) + '%)' : 'hsl(209 78% ' + (25 + 23 * scale) + '%)';
}
const tags = computed(() => {
  const m = map.value;
  const used = [];
  const scale = props.compact ? 1.46 : 1;
  const anchors = zones.value.map(z => {
    if (signing.value) {
      const point = z.rows.reduce((p, row) => p.count > row.count ? p : row);
      return { ...z, x: point.x, y: point.y };
    }
    return z;
  });
  function add(anchor, text, w, h, offset = 0) {
    w *= scale;
    h *= scale;
    for (let i = 0; i < 156; i++) {
      const r = 30 * scale * Math.sqrt(i);
      const x = Math.max(-40 + w/2, Math.min(2040 - w/2, anchor.x + r * Math.cos(i * 2.4)));
      const y = Math.max(h/2 - 40, Math.min(m.height + 30 - h/2, anchor.y + offset + r * Math.sin(i * 2.4)));
      if (used.some(p => Math.abs(x - p.x) < (w + p.w)/2 + 16 && Math.abs(y - p.y) < (h + p.h)/2 + 16)) continue;
      if (anchors.some(p => Math.abs(x - p.x) < w/2 + 14 && Math.abs(y - p.y) < h/2 + 14)) continue;
      used.push({ x, y, w, h, text, anchor });
      return;
    }
  }
  if (level.value === 'chengdu') add({ ...campus.value, code: 'campus' },'锦城学院', 219, 65, -104);
  for (const entry of anchors) {
    const name = short(entry.name).replace('成都市（未细分）','市级未细分');
    const title = name + '  ' + entry.value.toLocaleString();
    add(entry, title, (name.length + .68 * String(entry.value).length) * 37 + 70, 67, -72 * scale);
  }
  if (props.compact) return used;
  for (const item of m.regions) {
    if (!item.name || regionMap.value.has(item.code)) continue;
    const text = short(item.name);
    const w = text.length * 32;
    if (!used.some(p => Math.abs(item.x - p.x) < (w + p.w)/2 + 14 && Math.abs(item.y - p.y) < (38 + p.h)/2 + 12))
      used.push({ x: item.x, y: item.y, w, h: 38, text });
  }
  return used;
});
function resetFilters() {
  grid.value = '';
  filter.value = 'all';
  search.value = '';
  chosen.value = null;
  if (rightList.value) rightList.value.scrollTop = 0;
}
function changeArea(code) {
  active.value = code === active.value ? null : code;
  resetFilters();
}
function selectTag(code) {
  if (code === 'campus') emit('open','overview');
  else changeArea(code);
}
function selectGrid(code, key) {
  active.value = code;
  grid.value = grid.value === key ? '' : key;
  if (props.compact) leftList.value?.closest('.jc-board')?.scrollTo({ top: 0 });
}
function changeLevel(key) {
  level.value = key;
  hover.value = null;
  changeArea(null);
  if (leftList.value) leftList.value.scrollTop = 0;
}
function selectBase(row) {
  if (!row) return;
  chosen.value = row.id;
  if (!row.region) return;
  const code = Number(row.region.code);
  level.value = Math.floor(code / 100) === 5101 ? 'chengdu' : Math.floor(code / 10000) === 51 ? 'sichuan' : 'china';
  if (active.value && active.value !== adminArea(row.region)?.code) active.value = null;
}
const selectedRegion = computed(() => picked.value?.region ? adminArea(picked.value.region)?.code : active.value);
watch(() => props.baseId, id => { if (id) selectBase(bases.value.find(b => b.id === id)); }, { immediate: true });
watch(zones, list => { if (!list.some(item => item.code === active.value)) active.value = null; });
</script>

<template>
  <div class="jc-stage jc-geo" :class="{ 'is-signs': signing }">
    <svg class="jc-atlas" :viewBox="'-80 -70 2160 '+ (map.height + 140)" :aria-label="(signing ? '实习签到' : '实践基地') + '区域分布图'">
      <defs>
        <linearGradient id="jc-land" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#21496e" /><stop offset="1" stop-color="#102b50" />
        </linearGradient>
        <linearGradient id="jc-hot" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#229fc6" /><stop offset="1" stop-color="#3569bd" />
        </linearGradient>
        <radialGradient id="jc-warm">
          <stop stop-color="#ffdc78" stop-opacity=".82" /><stop offset="1" stop-color="#feb54c" stop-opacity="0" />
        </radialGradient>
      </defs>
      <g transform="translate(0 21)" fill="#07203f" stroke="#46abed" stroke-width="3.4" fill-rule="evenodd" class="jc-map-bed">
        <path v-for="area in map.regions" :key="area.code" :d="area.d" />
      </g>
      <g fill-rule="evenodd" stroke="#54a5df" stroke-width="2.25">
        <path v-for="area in map.regions" :key="area.code" :d="area.d" :fill="fill(area)"
          :class="{ available: regionMap.has(area.code) }" @mouseenter="hover = area.code" @mouseleave="hover = null"
          @click="regionMap.has(area.code) && changeArea(area.code)">
          <title>{{ area.name }} {{ regionMap.get(area.code)?.value || 0 }} {{ unit }}</title>
        </path>
      </g>
      <path v-if="district.get(selectedRegion)" :d="district.get(selectedRegion).d" fill="#6effec1c" stroke="#a1fff6" stroke-width="5" pointer-events="none" />
      <g v-if="signing" pointer-events="none">
        <g v-for="zone in zones" :key="zone.code" :opacity="!active || active === zone.code ? 1 : .35">
          <g v-for="cell in zone.rows" :key="cell.key" :transform="'translate('+cell.x+' '+cell.y+')'">
            <circle :r="35 + Math.min(70, Math.sqrt(cell.count)*5)" fill="url(#jc-warm)" />
            <circle r="8" fill="#ffe7b6" />
          </g>
        </g>
      </g>
      <g v-for="tag in tags" :key="tag.anchor?.code || tag.text"
        :opacity="selectedRegion && tag.anchor && tag.anchor.code !== selectedRegion ? .52 : 1">
        <text v-if="!tag.anchor" :x="tag.x" :y="tag.y" font-size="32" text-anchor="middle" fill="#8fb5d5" pointer-events="none">{{ tag.text }}</text>
        <g v-else :class="['jc-site', { campus: tag.anchor.code === 'campus', active: selectedRegion === tag.anchor.code || hover === tag.anchor.code }]"
          role="button" tabindex="0" :aria-label="tag.anchor.code === 'campus' ? '返回校园全景' : tag.text+unit"
          @click="selectTag(tag.anchor.code)" @keydown.enter.prevent="selectTag(tag.anchor.code)" @keydown.space.prevent="selectTag(tag.anchor.code)"
          @mouseenter="hover = tag.anchor.code" @mouseleave="hover = null">
          <path :d="'M'+tag.anchor.x+' '+tag.anchor.y+'L'+tag.x+' '+tag.y" stroke="currentColor" stroke-width="2.6" />
          <circle :cx="tag.anchor.x" :cy="tag.anchor.y" r="20" stroke="currentColor" fill="none" stroke-width="2.7" />
          <circle :cx="tag.anchor.x" :cy="tag.anchor.y" r="10" fill="currentColor" />
          <rect :x="tag.x-tag.w/2" :y="tag.y-tag.h/2" :width="tag.w" :height="tag.h" rx="8" fill="#051a31ef" stroke="currentColor" stroke-width="2" />
          <text :x="tag.x" :y="tag.y + (compact ? 19 : 13)" :font-size="compact ? 54 : 37" font-weight="600" fill="currentColor" text-anchor="middle">{{ tag.text }}</text>
        </g>
      </g>
      <g v-if="point" pointer-events="none" :transform="'translate('+point.x+' '+point.y+')'" stroke="#fff8cd" stroke-width="5" fill="none">
        <circle r="34" /><circle r="56" stroke-dasharray="10 9" />
        <path d="M-85 0h44M41 0h44M0 -85v44M0 41v44" />
      </g>
    </svg>
    <div class="jc-scene-tools jc-map-tools">
      <button v-for="[key, name] in regions" :key="key" :aria-pressed="key === level" @click="changeLevel(key)">{{ name }}</button>
      <i></i><span>本图 {{ visibleTotal.toLocaleString() }} {{ unit }}</span>
    </div>
  </div>
  <aside class="jc-rail jc-left jc-regions">
    <section>
      <h2><MapPinned />{{ signing ? dayLabel+'实习签到' : '基地分布' }}<small>全部地区</small></h2>
      <div class="jc-counts">
        <div v-for="[title, n] in totals" :key="title"><span>{{ title }}</span><strong>{{ n.toLocaleString() }}</strong></div>
      </div>
    </section>
    <section class="jc-flex-list">
      <h2><Landmark />{{ regions.find(item => item[0] === level)[1] }}区域<small>{{ signing ? '签到人次' : '基地数量' }}</small></h2>
      <div ref="leftList" class="jc-scroll">
        <button v-for="(item,index) in zones" :key="item.code" class="jc-zone-row" :aria-pressed="item.code === selectedRegion"
          @click="changeArea(item.code)" @mouseenter="hover = item.code" @mouseleave="hover = null">
          <small>{{ String(index+1).padStart(2,'0') }}</small>
          <span>{{ item.name }}</span><strong>{{ item.value.toLocaleString() }}</strong><ChevronRight :size="14" />
          <div class="jc-meter"><i :style="{ width: item.value / zones[0].value * 100 + '%' }"></i></div>
        </button>
        <p v-if="!zones.length" class="jc-empty">本图暂无{{ signing ? '可定位的签到' : '已定位的基地' }}，可切换地区查看。</p>
      </div>
    </section>
    <button v-if="region || chosen" class="jc-back" @click="changeArea(null)"><ArrowLeft :size="15" />清除选择</button>
    <button v-else class="jc-back" @click="emit('open','overview')"><ArrowLeft :size="15" />返回实践总览</button>
  </aside>
  <aside v-if="signing" class="jc-rail jc-right jc-signs">
    <SignChart :days="internship.days" :day-label="dayLabel" />
    <section class="jc-flex-list">
      <h2><MapPin />签到网格<small>{{ region?.name || '图内全部区域' }}</small></h2>
      <div class="jc-scroll">
        <div v-for="zone in groups" :key="zone.code" class="jc-grid-row">
          <button @click="changeArea(zone.code)">{{ zone.name }}<small>{{ zone.rows.length }} 个网格</small></button>
          <button class="jc-grid-pick" v-for="(cell,i) in zone.rows" :key="cell.key" :aria-label="zone.name + '网格 ' + (i+1) + '，' + cell.count + ' 人次'"
            :aria-pressed="grid === cell.key" @click="selectGrid(zone.code,cell.key)">
            <MapPin :size="13" />网格 {{ i + 1 }}<strong>{{ cell.count.toLocaleString() }}</strong> 人次
          </button>
        </div>
        <p v-if="!groups.length" class="jc-empty">{{ dayLabel }}本图暂无签到网格</p>
      </div>
    </section>
    <p class="jc-map-note">统计已审核的实习签到，按约 5 公里网格合并。区域按网格中心归类，边界附近可能有偏差。</p>
  </aside>
  <aside v-else class="jc-rail jc-right jc-base-list">
    <section>
      <h2><CircleCheck />{{ dayLabel }}基地走访<small>{{ region?.name || '全部地区' }}</small></h2>
      <div class="jc-counts">
        <div v-for="[key, n] in visits" :key="key"><span>{{ key }}</span><strong>{{ n.toLocaleString() }}</strong></div>
      </div>
    </section>
    <section class="jc-flex-list">
      <h2><Building2 />基地明细<small>{{ results.length }} 个</small></h2>
      <div class="jc-filter">
        <label class="jc-query"><Search :size="15" /><input v-model="search" type="search" aria-label="查找基地或地区" placeholder="查找基地或地区" @input="chosen = null"></label>
        <div class="jc-choice">
          <button v-for="[key, title] in baseOptions" :key="key" :aria-pressed="filter === key"
            @click="filter = key; chosen = null; if (key === 'unmapped') active = null">{{ title }}</button>
        </div>
      </div>
      <article v-if="picked" class="jc-detail">
        <button title="收起基地详情" aria-label="收起基地详情" @click="chosen = null"><X :size="15" /></button>
        <small>{{ picked.region?.name || '区域待补充' }} · {{ picked.enabled ? '已启用' : '未启用' }}</small>
        <h3>{{ picked.name }}</h3>
        <p>计划 {{ picked.planned }} 次　实际走访 {{ picked.visited }} 次</p>
        <p v-if="picked.signs != null">关联实习签到 {{ picked.signs }} 人次</p>
        <p v-for="item in siteLessons" :key="item.id">{{ item.start }}–{{ item.end }} {{ item.course_name }}</p>
      </article>
      <div ref="rightList" class="jc-scroll">
        <button v-for="row in results" :key="row.id" class="jc-base-row" :aria-pressed="row.id === chosen" @click="selectBase(row)">
          <b>{{ row.name }}</b>
          <small>{{ row.region?.name || '待定位' }} · {{ row.visited ? '已访 '+row.visited+' 次' : row.planned ? '有走访计划' : '无走访记录' }}</small>
          <small v-if="row.signs != null">签到 {{ row.signs }}</small>
        </button>
        <p v-if="!results.length" class="jc-empty">没有符合条件的基地</p>
      </div>
    </section>
    <p class="jc-map-note">按档案所在行政区汇总。关联签到按实习安排统计，无法据此确认人员在场。</p>
  </aside>
</template>
