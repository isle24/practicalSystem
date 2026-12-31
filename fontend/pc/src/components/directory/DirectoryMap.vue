<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronDown, ChevronUp, ChevronRight, Focus, Minus, Move, Plus, UsersRound } from '@lucide/vue';
import AtlasCore from './AtlasCore.vue';
import AtlasEmblem from './AtlasEmblem.vue';

const props = defineProps({
  nodes: Array,
  route: Array,
  matches: Array,
  returned: Object,
  labels: Object,
  person: String,
  animate: Boolean,
  hasGrade: Boolean,
});
const emit = defineEmits(['navigate', 'back']);
const zoom = defineModel('zoom', { type: Number, default: 1 });
const viewport = ref(null);
const width = ref(1280);
const height = ref(600);
const depth = computed(() => props.route.length);
const camera = ref(depth.value);
const phases = ref([0, 0, 0]);
const moving = ref(false);
const hovered = ref(null);
const tau = 2 * Math.PI;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const wrap = (n, size) => ((n % size) + size) % size;
const difference = (n, size) => wrap(n + size / 2, size) - size / 2;
const sum = nodes => nodes.reduce((value, node) => value + node.count, 0);
const total = computed(() => sum(props.nodes));
const share = ratio => ratio < .001 ? '<0.1%' : (ratio * 100).toFixed(1) + '%';
let observer, frame, drag, nextFocus;
let didDrag = false;

const columns = computed(() => {
  const result = [];
  let nodes = props.nodes;
  while (nodes.length) {
    const column = result.length;
    const count = sum(nodes);
    if (column === depth.value) nodes = props.matches;
    const index = wrap(Math.round(phases.value[column]), nodes.length);
    const focus = nodes[index];
    result.push({ nodes, count, index, focus });
    nodes = focus.children;
  }
  return result;
});
const current = computed(() => columns.value[depth.value]);
const last = computed(() => columns.value.at(-1).focus);
const field = computed(() => props.labels[current.value.focus.field]);

// 画布以当前层为缩放中心，学院沿椭圆循环，其余层沿分支展开。
const scene = computed(() => {
  const w = width.value, h = height.value;
  const narrow = w < 930;
  const unit = clamp(w / 1440, .76, 1.36);
  const z = zoom.value;
  const step = Math.max(303 * unit, w * .231);
  const origin = w * (narrow ? .5 : .43);
  const project = column => origin + (column - camera.value) * step * z;
  const rx = .18 * w * Math.max(1, z);
  const ry = Math.min(.401 * h, .24 * w) * Math.max(1, z);
  const cx = project(0) - rx, cy = h / 2;
  const slots = Math.max(5, Math.floor(tau * Math.min(rx / (153 * unit * z), ry / (120 * unit * z))));
  const items = [], links = [];
  let from;
  for (const [col, { nodes, count, focus }] of columns.value.entries()) {
    const distance = col - camera.value;
    const focusScale = clamp(1.08 - Math.abs(distance) * .28, Math.min(.88, .67 / unit), 1.08);
    const card = unit * focusScale * z;
    const above = Math.max(0, Math.floor((h / (107 * card) - 1) / 2));
    const gap = Math.min(132 * card, h / (above * 2 + 1));
    const circle = !narrow && col === 0;
    const limit = Math.min(nodes.length, slots);
    let next;
    nodes.forEach((node, i) => {
      const offset = difference(i - phases.value[col], nodes.length);
      const chosen = node === focus;
      const far = Math.abs(offset);
      let alpha = chosen ? 1 : clamp(1 + distance * 1.35, 0, 1);
      let x = project(col), y = cy;
      let scale = unit * z * focusScale;
      let compact = false;
      if (circle) {
        if (nodes.length > limit) alpha *= clamp((limit / 2 - far) * 2, 0, 1);
        const a = tau * offset / limit;
        x = cx + Math.cos(a) * rx;
        y += Math.sin(a) * ry;
        compact = Math.cos(a) < .86;
        if (!chosen) scale *= compact ? .8 : .86;
      } else {
        y += offset * gap;
        x -= Math.min(1, Math.abs(y - cy) / cy) ** 2 * 32 * unit * z;
        if (!chosen) scale *= .9;
        if (!chosen) alpha *= clamp((above + .5 - far) * 2, 0, 1);
      }
      if (distance > 1.5) alpha *= clamp((w - x - 117 * scale) / (24 * unit), 0, 1);
      if (distance < -1.3) alpha *= clamp((x - 112 * scale) / (24 * unit), 0, 1);
      const key = node.field + '-' + node.id;
      const item = { col, key, i, node, x, y, scale, alpha, compact, chosen, ratio: node.count / count };
      if (chosen) next = item;
      if (alpha <= 0 || x < -150 * z || x > w + 150 * z || y < -50 * z || y > h + 50 * z) return;
      items.push(item);
      if (from?.alpha) links.push({ from, to: item });
    });
    from = next;
  }
  const portal = { x: project(columns.value.length), y: cy, key: 'people', chosen: true, alpha: 1 };
  if (columns.value.length - camera.value < 1.8) portal.x += .062 * w * z * clamp(1.8 - columns.value.length + camera.value, 0, 1);
  portal.visible = portal.x < w + 46 * unit * z;
  if (portal.visible) links.push({ from, to: portal });
  return { items, links, cx, cy, rx, ry, portal, step, slots, core: Math.min(rx * 1.6, ry * 1.54), unit };
});
const active = computed(() => scene.value.items.find(item => item.key === hovered.value && !item.col));
const position = ({ x, y, scale = 1 }) => ({
  transform: 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + scale + ')',
});
function curve({ from, to }) {
  const mid = (from.x + to.x) / 2;
  return 'M' + from.x + ' ' + from.y + ' C' + mid + ' ' + from.y + ' ' + mid + ' ' + to.y + ' ' + to.x + ' ' + to.y;
}

function travel(target, column, phase) {
  cancelAnimationFrame(frame);
  const start = performance.now();
  const from = camera.value;
  const offset = phases.value[column];
  function tick(time) {
    const t = props.animate ? 1 - (1 - Math.min(1, (time - start) / 390)) ** 3 : 1;
    camera.value = from + (target - from) * t;
    if (column != null) phases.value[column] = offset + (phase - offset) * t;
    if (t < 1) frame = requestAnimationFrame(tick);
  }
  tick(start);
}

function restore() {
  let nodes = props.nodes;
  for (const [i, selected] of props.route.entries()) {
    phases.value[i] = nodes.findIndex(node => node.id === selected.id);
    nodes = selected.children;
  }
  const index = props.matches.findIndex(node => node.id === (props.returned || nextFocus)?.id);
  nextFocus = null;
  phases.value[depth.value] = Math.max(0, index);
  phases.value.fill(0, depth.value + 1);
}
restore();
watch(() => props.matches, () => {
  restore();
  travel(depth.value);
});
function navigate(count) {
  nextFocus = columns.value[count]?.focus;
  emit('navigate', columns.value.slice(0, count).map(column => column.focus));
}
function open(item, event) {
  if (event.detail && didDrag) return;
  if (item.col < depth.value) return navigate(item.col);
  if (item.chosen) return navigate(item.col + 1);
  const path = columns.value.slice(0, item.col).map(column => column.focus);
  emit('navigate', [...path, item.node]);
}
function turn(delta, focus = false) {
  const col = depth.value;
  if (current.value.nodes.length < 2) return;
  const target = Math.round(phases.value[col]) + delta;
  phases.value.fill(0, col + 1);
  if (focus) {
    cancelAnimationFrame(frame);
    camera.value = col;
    phases.value[col] = target;
    nextTick(() => viewport.value?.querySelector('[tabindex="0"]')?.focus({ preventScroll: true }));
  } else travel(col, col, target);
}
function keydown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const key = event.key;
  if (key === 'ArrowLeft' && depth.value) navigate(depth.value - 1);
  else if (key === 'ArrowLeft' && props.hasGrade) emit('back');
  else if (key === 'ArrowRight') navigate(depth.value + 1);
  else if ((key === 'ArrowDown' || key === 'ArrowUp') && current.value.nodes.length > 1) turn(key === 'ArrowDown' ? 1 : -1, true);
  else return;
  event.preventDefault();
}
function magnify(value) {
  zoom.value = clamp(Math.round(value * 100) / 100, .65, 1.65);
}
function wheel(event) {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  magnify(zoom.value * Math.exp(-clamp(event.deltaY, -120, 120) * .0012));
}

function startDrag(event) {
  if (!event.isPrimary || event.button !== 0) return;
  didDrag = false;
  const key = event.target.closest('[data-node]')?.dataset.node;
  const item = scene.value.items.find(node => node.key === key);
  const col = item && item.col >= depth.value ? item.col : depth.value;
  const surface = viewport.value;
  const rect = surface.getBoundingClientRect();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, col, item,
    phase: phases.value[col], cx: rect.left + scene.value.cx, cy: rect.top + scene.value.cy };
  (event.target.closest('button') || surface).setPointerCapture(event.pointerId);
}

function pan(event) {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  if (!moving.value) {
    if (Math.hypot(dx, dy) < 6) return;
    cancelAnimationFrame(frame);
    didDrag = moving.value = true;
    viewport.value.setPointerCapture(event.pointerId);
    const radius = Math.hypot((drag.x - drag.cx) / scene.value.rx, (drag.y - drag.cy) / scene.value.ry);
    const around = drag.col === 0 && width.value >= 930 && radius > .62 && radius < 1.38 &&
      (Math.abs(drag.y - drag.cy) > scene.value.ry * .55 || Math.abs(dy) > Math.abs(dx));
    drag.rotate = around && columns.value[0].nodes.length > 1;
    if (drag.rotate) drag.angle = Math.atan2(drag.y - drag.cy, drag.x - drag.cx);
    else if (drag.item && !drag.item.chosen && Math.abs(dx) > Math.abs(dy)) {
      drag.phase = phases.value[drag.col] = drag.item.i;
      phases.value.fill(0, drag.col + 1);
    }
  }
  if (drag.rotate) {
    const angle = Math.atan2(event.clientY - drag.cy, event.clientX - drag.cx);
    phases.value[0] -= difference(angle - drag.angle, tau) / tau * Math.min(columns.value[0].nodes.length, scene.value.slots);
    drag.angle = angle;
    phases.value.fill(0, 1);
    return;
  }
  const gap = 122 * scene.value.unit * zoom.value * clamp(1.08 - (drag.col - depth.value) * .28, .66, 1.08);
  if (Math.abs(dy) > 8) {
    phases.value[drag.col] = drag.phase - dy / gap;
    phases.value.fill(0, drag.col + 1);
  }
  camera.value = clamp(depth.value - dx / (scene.value.step * zoom.value), 0, columns.value.length);
}

function finishDrag(event) {
  if (drag?.id !== event.pointerId) return;
  const { col } = drag;
  drag = null;
  if (!moving.value) return;
  moving.value = false;
  const target = event.type === 'pointerup' ? Math.round(camera.value) : depth.value;
  if (target !== depth.value) navigate(target);
  else travel(depth.value, col, Math.round(phases.value[col]));
}
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    width.value = entry.contentRect.width;
    height.value = entry.contentRect.height;
  });
  observer.observe(viewport.value);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  observer.disconnect();
});
</script>

<template>
  <div class="map">
    <div ref="viewport" class="viewport" :class="{ moving }" @wheel="wheel"
      @pointerdown="startDrag" @pointermove="pan" @pointerup="finishDrag" @pointercancel="finishDrag"
      @lostpointercapture.self="finishDrag" @dragstart.prevent>
      <svg class="paths" aria-hidden="true" width="100%" height="100%">
        <g v-if="width >= 930" class="ring" :opacity="Math.max(0, 1 - camera)">
          <ellipse :cx="scene.cx" :cy="scene.cy" :rx="scene.rx" :ry="scene.ry" />
          <ellipse :cx="scene.cx" :cy="scene.cy" :rx="scene.rx * .94" :ry="scene.ry * .94" stroke-dasharray="2 8" />
        </g>
        <g v-for="link in scene.links" :key="link.to.key" :opacity="link.to.alpha * link.from.alpha"
          :class="{ hot: hovered === link.to.key || link.to.chosen }">
          <path :d="curve(link)" /><path class="signal" :d="curve(link)" pathLength="100" />
        </g>
      </svg>
      <div v-if="width >= 930 && camera < .75" class="core"
        :style="{ opacity: Math.max(0, 1 - camera * 1.4), width: scene.core + 'px', ...position({ x: scene.cx, y: scene.cy }) }">
        <AtlasCore :animate="animate && !moving" :total="total" :person="person" :subtitle="nodes.length + ' 个学院分组'"
          :active="active && { count: active.node.count, x: active.x / width * 100 }" />
      </div>
      <div role="tree" aria-label="组织图谱，上下选择，向右进入，向左返回" @keydown="keydown">
        <button v-for="item in scene.items" :key="item.key" type="button" role="treeitem"
          :data-node="item.key" :aria-level="item.col + 1" :aria-posinset="item.i + 1" :aria-setsize="columns[item.col].nodes.length"
          :aria-expanded="item.node.children.length ? item.chosen : undefined"
          :aria-selected="item.chosen && item.col === depth" :tabindex="item.chosen && item.col === depth ? 0 : -1"
          :class="['place', item.node.field, { chosen: item.chosen, compact: item.compact, missing: item.node.missing }]"
          :style="{ ...position(item), opacity: item.alpha }" :title="item.node.label + (item.node.code ? ' · ' + item.node.code : '')"
          @pointerenter="hovered = item.key" @pointerleave="hovered = null" @click="open(item, $event)">
          <AtlasEmblem v-if="!item.compact" :field="item.node.field" :share="item.ratio" />
          <span class="copy">
            <small v-if="item.chosen && !item.compact">{{ labels[item.node.field] }}</small>
            <strong>{{ item.node.label }}</strong>
            <small v-if="item.node.code && item.chosen && !item.node.label.endsWith(item.node.code)">{{ item.node.code }}</small>
            <span class="amount"><b>{{ item.node.count.toLocaleString('zh-CN') }}</b> 人 <span>{{ share(item.ratio) }}</span></span>
          </span>
        </button>
      </div>
      <button v-if="scene.portal.visible" class="portal" type="button"
        :style="position({ ...scene.portal, scale: scene.unit * zoom })" :aria-label="'查看' + last.label + '的' + person + '名单'"
        @click="(!$event.detail || !didDrag) && navigate(columns.length)">
        <div v-if="columns.length - camera < 1.48" class="gate">
          <AtlasCore :animate="animate && !moving" :total="last.count" :person="person" />
        </div>
        <span v-else><UsersRound aria-hidden="true" /></span>
        <strong>{{ person }}名单 <ChevronRight aria-hidden="true" /></strong>
        <small v-if="columns.length - camera >= 1.48">{{ last.count.toLocaleString('zh-CN') }} 人</small>
      </button>
    </div>
    <footer class="map-tools">
      <span class="hint"><Move aria-hidden="true" />{{ depth || width < 930 ? '上下拖动选择' : '沿环拖动找学院' }}，向左拖入下一层</span>
      <div class="stepper">
        <button type="button" v-if="current.nodes.length > 1" :aria-label="'上一个' + field" @click="turn(-1)"><ChevronUp /></button>
        <span role="status" aria-atomic="true"><b>{{ current.focus.label }}</b>共 {{ current.nodes.length }} 个{{ field }}分组</span>
        <button type="button" v-if="current.nodes.length > 1" :aria-label="'下一个' + field" @click="turn(1)"><ChevronDown /></button>
      </div>
      <div class="scale" role="group" aria-label="画布缩放">
        <button type="button" aria-label="缩小" :disabled="zoom <= .65" @click="magnify(zoom - .1)"><Minus /></button>
        <span>{{ Math.round(zoom * 100) }}%</span>
        <button type="button" aria-label="放大" :disabled="zoom >= 1.65" @click="magnify(zoom + .1)"><Plus /></button>
        <button type="button" aria-label="重置缩放" title="重置缩放" @click="magnify(1)"><Focus /></button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.map { height: 100%; display: grid; grid-template-rows: minmax(330px, 1fr) auto; }
.viewport {
  overflow: clip;
  position: relative;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  isolation: isolate;
}
.viewport.moving, .viewport.moving button { cursor: grabbing; }
.viewport::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, #719acd36 .9px, transparent 1px) center / 24px 24px;
  mask-image: linear-gradient(transparent, #000b 36%, #000b 70%, transparent);
  pointer-events: none;
}
.paths, .core, .place, .portal { position: absolute; inset: 0 auto auto 0; }
.paths, .core { pointer-events: none; }
.paths { fill: none; stroke: #3384c49e; stroke-width: 1.15; }
.ring { stroke: #5ac9f987; }
.paths .hot { stroke: #5de4ff; stroke-width: 1.65; }
.paths .signal { stroke-dasharray: 3 97; stroke-width: 2; stroke: #85e2ff; stroke-linecap: round; }
.hot .signal { stroke: white; stroke-width: 3; }
.viewport .place {
  --crystal: #60dfff;
  display: flex;
  align-items: center;
  width: 250px;
  min-height: 84px;
  padding: 4px 12px 4px 3px;
  border: 1px solid #4084b870;
  border-radius: 13px;
  background: linear-gradient(110deg,#0b2e51,#081b35 79%);
  text-align: start;
  gap: 5px;
}
.place.profession { --crystal: #67f4da; }
.place.class { --crystal: #b2bbff; }
.place.missing { --crystal: #b6cbdf; }
.place.chosen { z-index: 1; border-color: var(--crystal); box-shadow: 0 0 22px #29a9f52a, inset 0 0 18px #0e88e929; }
.place[aria-selected="true"] { background: linear-gradient(110deg,#0c5280,#09264a 90%); box-shadow: 0 0 36px #16c0ff44, inset 0 0 24px #24caff28; }
.place[aria-selected="true"]::after {
  content: '';
  position: absolute;
  left: -3px;
  height: 32px;
  width: 4px;
  border-radius: 2px;
  background: var(--crystal);
  box-shadow: 0 0 9px var(--crystal);
}
.place svg { width: 75px; flex: none; overflow: visible; pointer-events: none; }
.viewport .compact { width: 155px; padding: 7px; text-align: center; justify-content: center; min-height: 65px; border-radius: 10px; }
.place .copy { display: grid; min-width: 0; gap: 2px; }
.place strong { font-size: 19px; line-height: 1.25; font-weight: 550; overflow-wrap: anywhere; text-wrap: balance; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.compact strong { font-size: 17px; }
.place small { font-size: 14px; color: var(--crystal); }
.place .amount { color: #c4dcef; font-size: 15px; white-space: nowrap; }
.place b { font: 600 19px var(--a-mono); color: white; }
.place .amount span { font: 15px var(--a-mono); color: var(--a-soft); margin-inline-start: 7px; }
.viewport .place:is(:hover, :focus-visible) { z-index: 2; border-color: #79ebff; background: #0b3f68; }
.portal { display: grid; gap: .35em; justify-items: center; min-width: 116px; }
.gate { width: min(380px, 38vw, 56vh); pointer-events: none; }
.portal:has(.gate) strong { margin-top: -1.15em; }
.portal > span {
  width: 86px;
  height: 86px;
  display: grid;
  place-content: center;
  border-radius: 50%;
  color: #b9fcff;
  border: 1px solid var(--a-blue);
  background: radial-gradient(circle at 56% 35%, #1082a2, #082844 65%);
  box-shadow: 0 0 0 5px #28d5ff16, 0 0 0 6px #67ebfc66, 0 0 36px #0acaff4f;
}
.portal > span svg { width: 42px; height: 42px; stroke-width: 1.45; }
.portal strong { font-size: 18px; margin-top: .6em; display: flex; align-items: center; }
.portal strong svg { width: 18px; }
.portal small { font: 16px var(--a-mono); color: var(--a-soft); }
.map-tools, .map-tools > *, .map-tools button { display: flex; align-items: center; gap: .75em; }
.map-tools {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  min-height: clamp(60px, 8vh, 86px);
  color: var(--a-soft);
  padding-inline: var(--edge);
}
.map-tools svg { width: 1.2em; height: 1.2em; }
.map-tools button { width: 36px; height: 36px; justify-content: center; color: var(--a-ink); border-radius: 6px; }
.map-tools button:enabled:hover { background: #8fd6ff12; }
.stepper button { border: 1px solid var(--a-line); border-radius: 50%; }
.stepper b { color: #e5f5ff; font-weight: 500; margin-right: .65em; overflow-wrap: anywhere; }
.map-tools .scale { justify-self: end; gap: 2px; font: .93em var(--a-mono); color: var(--a-ink); }
.scale span { min-width: 3em; text-align: center; }
@media (prefers-reduced-motion: no-preference) {
  .in-motion .viewport:not(.moving) .signal { animation: flow 3.2s linear infinite; }
}
@keyframes flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -100; } }
@media (max-width: 940px) {
  .map-tools { display: flex; justify-content: space-between; flex-wrap: wrap; }
  .map-tools .hint { display: none; }
}
@media (max-width: 540px) {
  .map-tools { justify-content: center; padding-block: 8px; gap: 6px; }
}
</style>
