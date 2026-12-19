<script setup>
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { Box, Building2, Eye, Focus, Landmark, Layers3, Minus, Moon, Orbit, Plus, ScanLine, Sun, Waves } from '@lucide/vue';
import { buildings, lakes, localPoint, northGate, roomPosition, stateText } from './campusPlan';
import { createCampusScene } from './campusScene';

const props = defineProps({
  minute: String, showRooms: Boolean, building: Object, floor: Number, lessons: Array, selected: Object, compact: Boolean,
});
const emit = defineEmits(['building', 'floor', 'lesson']);
const canvas = ref(null);
const pins = shallowRef([]);
const tagSizes = ref({});
const tagObserver = new ResizeObserver(entries => {
  for (const { target } of entries) {
    tagSizes.value[target.dataset.building] = { w: target.offsetWidth, h: target.offsetHeight };
  }
});
const vBuildingSize = {
  mounted(el) { if (el.dataset.building) tagObserver.observe(el); },
  beforeUnmount(el) { tagObserver.unobserve(el); },
};
const unavailable = ref(false);
const rotating = ref(false);
const mode = ref('day');
const facade = ref(true);
const exterior = computed(() => Boolean(props.building && !props.floor && facade.value));
const swipe = ref(50);
const angle = ref('orbit');
const heading = ref(0);
const modes = [['day', '日景', Sun], ['night', '夜景', Moon], ['white', '白模', Box], ['compare', '对照', ScanLine]];
let scene;
let scan;
let animation;

const byBuilding = computed(() => buildings.map(b => {
  const list = props.lessons.filter(item => item.building === b.id);
  const now = list.filter(item => item.state === 'live');
  const rooms = [...new Set(now.filter(row => row.room).map(row => (row.wing?.endsWith('楼') ? row.wing : '') + row.room))];
  const roomText = rooms.slice(0, 3).join(' · ') + (rooms.length > 3 ? ' +' + (rooms.length - 3) : '');
  return { ...b, count: list.length, live: now.length, roomText };
}));
const inBuilding = computed(() => props.lessons.filter(item => item.building === props.building?.id));
const labels = computed(() => {
  if (!props.building) return byBuilding.value.map(b => ({
    id: b.id, label: b.name,
    detail: props.showRooms && b.roomText ? b.roomText : b.live ? b.live + ' 课次上课中' : b.count ? b.count + ' 课次' : '', live: b.live,
  }));
  if (!props.floor) return Array.from({ length: props.building.floors }, (_, i) => {
    const courses = inBuilding.value.filter(item => item.floor === i + 1);
    return { id: i + 1, label: (i + 1) + 'F', detail: courses.length ? courses.length + ' 课次' : '',
      live: courses.some(item => item.state === 'live') };
  });
  return inBuilding.value.filter(item => item.floor === props.floor && item.room).map(item => ({
    id: item.id, label: item.room, detail: item.id === props.selected?.id ? item.course_name : stateText[item.state],
    active: props.selected?.id === item.id, live: item.state === 'live',
  }));
});
const projected = computed(() => {
  const width = canvas.value?.clientWidth || 1;
  const height = canvas.value?.clientHeight || 1;
  const limit = (props.compact ? 0 : .215) * width;
  const narrow = width < 600;
  const minY = props.compact ? 40 : height * .105;
  const bottom = height - (props.compact ? 56 : height * .16);
  const pinsById = new Map(pins.value.map(pin => [pin.id, pin]));
  const candidates = [...labels.value];
  if (!props.building && pinsById.has('gate')) {
    candidates.push({ id: 'gate', label: '北门', detail: angle.value === 'gate' ? '广进门' : '' });
  }
  const visible = candidates.map(label => ({ ...label, p: pinsById.get(label.id) }))
    .filter(({ p }) => p?.visible && p.x >= limit && p.x <= width - limit && p.y > 0 && p.y < height);
  const list = [];
  if (!props.building) {
    const edge = limit + 6;
    const gap = narrow ? 4 : 8;
    const top = props.compact ? 42 : Math.max(64, height * .11);
    const base = props.compact ? height - 58 : Math.min(bottom, height - 95);
    const header = props.compact ? (props.showRooms ? 82 : 42) : top + (props.showRooms ? 84 : 46);
    visible.sort((a, b) => a.p.y - b.p.y);
    for (const label of visible) {
      const { w, h } = tagSizes.value[label.id] || { w: narrow ? 88 : 156, h: narrow ? 26 : 32 };
      const clamp = x => Math.min(width - edge - w / 2, Math.max(edge + w / 2, x));
      const x0 = clamp(label.p.x);
      const desired = label.p.y - h - gap;
      const slots = [x0];
      for (const other of list) {
        const shift = (w + other.w) / 2 + gap;
        if (Math.abs(desired - other.y) < h + gap) slots.push(clamp(other.x - shift), clamp(other.x + shift));
      }
      let best, score = Infinity;
      for (const x of slots) {
        if (Math.abs(x - x0) > w * .59) continue;
        const min = Math.abs(x - width / 2) < w / 2 + (narrow ? 95 : 165) ? header : top;
        const nearby = list.filter(other => Math.abs(x - other.x) < (w + other.w) / 2 + gap);
        const positions = [Math.max(min, Math.min(base - h, desired)), ...nearby.map(q => q.y + q.h + gap), ...nearby.map(q => q.y - h - gap)];
        for (const y of positions) {
          if (y < min || y + h > base || nearby.some(q => y < q.y + q.h + gap && y + h + gap > q.y)) continue;
          const cost = Math.abs(y - desired) + .51 * Math.abs(x - x0) + (y > label.p.y ? h : 0);
          if (cost < score) {
            score = cost;
            best = { ...label, x, y, w, h };
          }
        }
      }
      if (best) list.push(best);
    }
    return list;
  }
  if (props.building && !props.floor) {
    if (!visible.length) return list;
    visible.sort((a,b) => a.p.y - b.p.y);
    const spacing = narrow ? 25 : Math.max(25, Math.min(34, width * .0185));
    const span = (visible.length - 1) * spacing;
    const extra = Math.max(0, span - (visible.at(-1).p.y - visible[0].p.y));
    for (const [i, label] of visible.entries()) {
      const x = Math.max(limit + (narrow ? 24 : 56), Math.min(width - limit - 52, label.p.x - (narrow ? 21 : 43)));
      const y = Math.min(bottom - 12 - (visible.length - i - 1) * spacing,
        Math.max((list.at(-1)?.y ?? minY + 12 - spacing) + spacing, label.p.y - extra / 2));
      list.push({ ...label, x, y });
    }
    return list;
  }
  visible.sort((a,b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || Number(Boolean(b.live)) - Number(Boolean(a.live)));
  for (const label of visible) {
    const { p } = label;
    const w = props.compact ? (label.label.length > 4 ? 78 : 68) : Math.min(label.active ? 218 : label.detail ? 126 : 96, width * .45);
    const x = Math.min(width - limit - w / 2, Math.max(limit + w / 2, p.x));
    const h = props.compact ? 26 : !label.detail ? 29 : 45;
    const desired = Math.max(minY, p.y - h - (props.compact ? 12 : 15));
    const shifts = [0, 6, -7, 12, -15, -h - 5, -h - 20, -2 * h - 10];
    const y = shifts.map(d => desired + d).find(top => top >= minY && top < bottom - h
      && !list.some(q => Math.abs(x - q.x) < (q.w + w) / 2 && top < q.y + q.h + 3 && top + h + 3 > q.y));
    if (y == null) continue;
    list.push({ ...label, x, y, w, h, line: Math.max(0, p.y - y - h + 4), offset: p.x - x });
  }
  return list;
});

function select(id) {
  if (!props.building && id === 'gate') reset(angle.value === 'gate' ? 'entry' : 'gate');
  else if (!props.building) emit('building', id);
  else if (!props.floor) emit('floor', id);
  else emit('lesson', inBuilding.value.find(row => row.id === id));
}
function focus() {
  scene?.focus(props.building?.id, props.floor, props.lessons, props.selected?.id, exterior.value);
}
function stopScan() {
  if (animation) cancelAnimationFrame(animation);
  animation = null;
}
function changeMode(value) {
  stopScan();
  mode.value = value;
  if (value !== 'compare' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    swipe.value = 50;
    scene?.mode(value, .5);
    return;
  }
  scan = performance.now();
  function slide(now) {
    const t = Math.min(1, (now - scan) / 1250);
    swipe.value = 50 - Math.cos(Math.PI * 1.5 * t) * 43 * (1 - t);
    scene?.mode('compare', swipe.value / 100);
    if (t < 1) animation = requestAnimationFrame(slide);
  }
  animation = requestAnimationFrame(slide);
}
function reset(value = 'orbit') {
  rotating.value = false;
  angle.value = angle.value === value ? 'orbit' : value;
  scene?.reset(angle.value);
}
function toggleSpin() {
  if (['lake', 'gate', 'entry', 'top'].includes(angle.value)) reset();
  rotating.value = !rotating.value;
  scene?.rotate(rotating.value);
}
function flatPosition(item) {
  if (!props.building) {
    const b = buildings.find(b => b.id === item.id);
    const p = localPoint(b, 0, b.wingZ || 0);
    const offset = props.compact && b.id === 'C' ? -12 : 0;
    return { left: (p.x / 400 + .5) * 100 + '%', top: ((p.z + offset) / 480 + .5) * 100 + '%' };
  }
  if (!props.floor) return { left: '50%', top: (1 - item.id / (props.building.floors + 1)) * 100 + '%' };
  const p = roomPosition(props.building, inBuilding.value.find(lesson => lesson.id === item.id));
  return { left: (p.x / (props.building.width * 1.1) + .5) * 100 + '%', top: (p.z / 32 + .5) * 100 + '%' };
}
function fallback() {
  unavailable.value = true;
  scene?.dispose();
  scene = null;
}
onMounted(() => {
  if (!canvas.value.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })) return fallback();
  try {
    scene = createCampusScene(canvas.value, {
      labels: (value, yaw) => { pins.value = value; heading.value = yaw; }, select,
      manual: view => { rotating.value = false; angle.value = view; },
      unavailable: fallback,
    });
    scene.time(props.minute);
    focus();
  } catch (error) {
    console.warn('三维校园初始化失败', error);
    fallback();
  }
});
watch(() => props.minute, value => scene?.time(value));
watch(() => props.building, () => { facade.value = true; });
watch([() => props.building, () => props.floor, () => props.selected?.id, exterior], () => { rotating.value = false; angle.value = 'orbit'; });
watch([() => props.building, () => props.floor, () => props.lessons, () => props.selected?.id, exterior], focus);
onBeforeUnmount(() => { tagObserver.disconnect(); stopScan(); scene?.dispose(); });
</script>

<template>
  <div class="jc-stage" :class="{ 'is-white': mode === 'white', 'is-day': mode === 'day' }">
    <canvas v-if="!unavailable" ref="canvas" aria-label="锦城校园三维示意，可拖动旋转，滚轮缩放"></canvas>
    <div v-if="unavailable" class="jc-flat">
      <svg v-if="!building" viewBox="-200 -240 400 480" aria-hidden="true" preserveAspectRatio="none">
        <path fill="none" stroke="#456783" stroke-width="6" d="M-95 -250L240 73M42 -134L-58 -31V250M-58 -31L-119 31M-178 82H84V178M-58 120H140L200 55" />
        <polygon v-for="(lake, i) in lakes" :key="i" :points="lake.join(' ')" fill="#136487" />
        <g v-for="b in buildings" :key="b.id" :transform="'translate(' + b.x + ' ' + b.z + ') rotate(' + (-b.yaw * 180 / Math.PI) + ')'">
          <rect :x="-b.width/2" y="-10" :width="b.width" height="20" fill="#214469" stroke="#4685ac" />
          <rect v-for="side in [-1,1]" :key="side" :x="side * (b.width/2 - 7) - 7" :y="(b.wingZ || 0) - b.depth / 2" width="14" :height="b.depth" fill="#214469" stroke="#4685ac" />
        </g>
        <text :x="northGate.x" :y="northGate.z - 8" fill="#f8dfb5" text-anchor="middle" font-size="17">北门</text>
      </svg>
      <button v-for="label in labels" :key="label.id" :class="[building ? 'jc-pin' : 'jc-building-tag', { live: label.live, chosen: label.active }]"
        :aria-label="[label.label, label.detail].filter(Boolean).join(' ')" :style="flatPosition(label)" @click="select(label.id)">
        <span>{{ label.label }}</span><small v-if="label.detail">{{ label.detail }}</small>
      </button>
      <span>当前设备未启用 WebGL 2，显示平面示意</span>
    </div>
    <template v-else>
      <div v-if="mode === 'compare'" class="jc-swipe" :style="{ '--split': swipe + '%' }">
        <div></div><input v-model.number="swipe" type="range" min="0" max="100" step="0.5" aria-label="白模与夜景分界"
          @pointerdown="stopScan" @input="stopScan(); scene?.mode(mode, Number($event.target.value) / 100)">
      </div>
      <button v-if="!building" class="jc-compass" aria-label="正北俯视" title="正北俯视" @click="reset('top')">
        <svg viewBox="0 0 54 54" aria-hidden="true" :style="{ transform: 'rotate(' + heading + 'rad)' }">
          <circle cx="27" cy="27" r="25" fill="#071a31bf" stroke="#def6ff70" />
          <path fill="#ff917b" d="M27 15L33 29L27 26L21 29Z" />
          <path fill="#caecff" d="M27 43L33 29L27 32L21 29Z" />
          <path d="M24 12V6L30 12V6" stroke="white" stroke-width="1.5" fill="none" />
        </svg>
      </button>
      <div class="jc-pins" :class="{ 'is-level': building && !floor }">
        <svg v-if="building && !floor" class="jc-floor-guides" aria-hidden="true">
          <line v-for="pin in projected" :key="pin.id" :x1="pin.x" :y1="pin.y" :x2="pin.p.x" :y2="pin.p.y" :stroke="pin.live ? '#4ff5da' : '#cfecff'" />
        </svg>
        <button v-for="pin in projected" :key="pin.id" v-building-size type="button" :data-building="building ? null : pin.id"
          :title="!building && pin.id === 'gate' ? (angle === 'gate' ? '近看广进门' : '从北门看校园') : null"
          :aria-label="!building && pin.id === 'gate' ? (angle === 'gate' ? '近看广进门' : '从北门看校园') : [pin.label, pin.detail].filter(Boolean).join(' ')"
          :class="[building ? 'jc-pin' : pin.id === 'gate' ? 'jc-gate' : 'jc-building-tag', { live: pin.live, chosen: pin.active }]"
          :style="{ left: pin.x+'px', top: pin.y+'px', '--line': pin.line == null ? null : pin.line+'px', '--offset': pin.offset == null ? null : pin.offset+'px' }" @click="select(pin.id)">
          <Landmark v-if="!building && pin.id === 'gate'" :size="14" /><span>{{ pin.label }}</span><small v-if="pin.detail">{{ pin.detail }}</small><i v-if="building"></i>
        </button>
      </div>
      <button v-if="building && !floor" class="jc-facade-switch" @click="facade = !facade">
        <component :is="exterior ? Layers3 : Building2" :size="16" />{{ exterior ? '展开楼层' : '查看外观' }}
      </button>
      <div class="jc-scene-tools">
        <button v-for="[key, title, icon] in modes" :key="key" :aria-pressed="mode === key" @click="changeMode(key)">
          <component :is="icon" :size="15" />{{ title }}
        </button>
        <i></i>
        <button v-if="!building" aria-label="北门视角" title="北门视角" :aria-pressed="angle === 'gate' || angle === 'entry'" @click="reset('gate')"><Landmark :size="16" /><span>北门</span></button>
        <button v-if="!building" aria-label="湖畔视角" title="湖畔视角" :aria-pressed="angle === 'lake'" @click="reset('lake')"><Waves :size="16" /></button>
        <button aria-label="俯视校园" title="俯视" :aria-pressed="angle === 'top'" @click="reset('top')"><Eye :size="16" /></button>
        <button aria-label="自动旋转" title="自动旋转" :aria-pressed="rotating" @click="toggleSpin"><Orbit :size="16" /></button>
        <button aria-label="放大" title="放大" @click="scene?.zoom(.8)"><Plus :size="16" /></button>
        <button aria-label="缩小" title="缩小" @click="scene?.zoom(1.25)"><Minus :size="16" /></button>
        <button aria-label="恢复视角" title="恢复视角" @click="reset()"><Focus :size="16" /></button>
      </div>
    </template>
  </div>
</template>
