<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue';
import { CircleStop, Mail, Minus, Play, Plus, RotateCcw, Rows3, ShieldCheck, Trash2, TriangleAlert } from '@lucide/vue';
import { END, START, nodeSize } from './workflowGraph';

const props = defineProps({
  nodes: { type: Array, required: true },
  edges: { type: Array, required: true },
  selectedId: { type: String, default: '' },
  roles: { type: Array, required: true },
  accounts: { type: Object, required: true },
  issues: { type: Object, required: true },
  addDisabled: Boolean,
  disabled: Boolean,
});
const emit = defineEmits(['add', 'move', 'select', 'connect', 'remove-node', 'remove-edge', 'arrange']);

const types = {
  start: { label: '开始', icon: Play, description: '提交申请' },
  review: { label: '人工审批', icon: ShieldCheck },
  cc: { label: '自动抄送', icon: Mail },
  end: { label: '结束', icon: CircleStop, description: '完成流程' },
};
const paletteTypes = ['review', 'cc'];
const dragType = 'application/x-practical-workflow-node';
const markerId = useId();
const viewport = ref(null);
const camera = reactive({ x: 0, y: 0, zoom: 1 });
const gestureMode = ref('');
const movingId = ref('');
const linkSource = ref('');
const linkPoint = ref(null);
const linkTarget = ref('');
let gesture = null;
let observer = null;

const byId = computed(() => new Map(props.nodes.map(node => [node.id, node])));
const rolesById = computed(() => new Map(props.roles.map(role => [Number(role.id), role.name])));
const lines = computed(() => props.edges.map(edge => ({
  ...edge,
  id: `${edge.from}:${edge.to}`,
  label: `${byId.value.get(edge.from).name} → ${byId.value.get(edge.to).name}`,
  path: curve(portPoint(byId.value.get(edge.from), true), portPoint(byId.value.get(edge.to), false)),
})));
const draftPath = computed(() => linkSource.value && linkPoint.value
  ? curve(portPoint(byId.value.get(linkSource.value), true), linkPoint.value)
  : '');

function peopleSummary(node) {
  if (node.selector.type === 'role') return rolesById.value.get(node.selector.role_id) || '待选择角色';
  const ids = node.selector.account_ids;
  if (!ids.length) return '待选择人员';
  const names = ids.slice(0, 2).map(id => props.accounts[id]?.name).filter(Boolean);
  if (!names.length) return `已选 ${ids.length} 个账号`;
  return `${names.join('、')}${ids.length > names.length ? `等 ${ids.length} 人` : ''}`;
}

function ruleSummary(node) {
  const rule = node.kind === 'review' ? (node.mode === 'all' ? '会签' : '或签') : '到达时抄送';
  const signature = node.kind === 'review' && node.signature_required ? ' · 需签名' : '';
  return `${rule}${signature}${node.notification.enabled ? ' · 阶段通知' : ''}`;
}

function cardStyle(node) {
  const { width, height } = nodeSize(node);
  return { left: `${node.position.x}px`, top: `${node.position.y}px`, width: `${width}px`, height: `${height}px` };
}

function portPoint(node, output) {
  const { width, height } = nodeSize(node);
  return { x: node.position.x + (output ? width : 0), y: node.position.y + height / 2 };
}

function curve(from, to) {
  const offset = Math.max(42, Math.abs(to.x - from.x) * 0.48);
  return `M ${from.x} ${from.y} C ${from.x + offset} ${from.y}, ${to.x - offset} ${to.y}, ${to.x} ${to.y}`;
}

function viewportPoint(event) {
  const rect = viewport.value.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function worldPoint(point) {
  return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
}

function setZoom(value, pivot = { x: viewport.value.clientWidth / 2, y: viewport.value.clientHeight / 2 }) {
  const center = worldPoint(pivot);
  camera.zoom = Math.min(1.5, Math.max(0.5, Math.round(value * 100) / 100));
  camera.x = pivot.x - center.x * camera.zoom;
  camera.y = pivot.y - center.y * camera.zoom;
}

function zoomOnWheel(event) {
  const delta = event.deltaY || event.deltaX;
  if (delta && !gesture) setZoom(camera.zoom + (delta < 0 ? 0.05 : -0.05), viewportPoint(event));
}

function resetView() {
  const { clientWidth: width, clientHeight: height } = viewport.value;
  const left = Math.min(...props.nodes.map(node => node.position.x));
  const top = Math.min(...props.nodes.map(node => node.position.y));
  const right = Math.max(...props.nodes.map(node => node.position.x + nodeSize(node).width));
  const bottom = Math.max(...props.nodes.map(node => node.position.y + nodeSize(node).height));
  const availableWidth = width - 48;
  const availableHeight = height - 132;
  const zoom = Math.max(0.5, Math.floor(Math.min(1, availableWidth / (right - left), availableHeight / (bottom - top)) * 100) / 100);
  const start = byId.value.get(START);
  camera.zoom = zoom;
  camera.x = (right - left) * zoom > availableWidth ? 24 - start.position.x * zoom : (width - (right - left) * zoom) / 2 - left * zoom;
  camera.y = (bottom - top) * zoom > availableHeight ? height / 2 - portPoint(start, false).y * zoom : (height + 12 - (bottom - top) * zoom) / 2 - top * zoom;
}

function focusNode(id, inspectorWidth = 0) {
  const node = byId.value.get(id);
  if (!node) return;
  const { width, height } = nodeSize(node);
  const available = viewport.value.clientWidth - inspectorWidth;
  const centerX = Math.max(available / 2, 24 + width * camera.zoom / 2);
  camera.x = centerX - (node.position.x + width / 2) * camera.zoom;
  camera.y = viewport.value.clientHeight / 2 - (node.position.y + height / 2) * camera.zoom;
}

function clearLink() {
  linkSource.value = '';
  linkPoint.value = null;
  linkTarget.value = '';
}

function startGesture(event, type, node) {
  if (event.button !== 0 || gesture || props.disabled) return;
  const point = viewportPoint(event);
  const offset = type === 'node' ? node.position : camera;
  const origin = type === 'node' ? worldPoint(point) : point;
  gesture = {
    pointerId: event.pointerId,
    type,
    id: node?.id,
    start: point,
    offset: { x: origin.x - offset.x, y: origin.y - offset.y },
    moved: false,
  };
  gestureMode.value = type;
  clearLink();
  if (type === 'link') {
    linkSource.value = node.id;
    linkPoint.value = worldPoint(point);
  }
  if (type === 'node') {
    movingId.value = node.id;
    event.currentTarget.focus({ preventScroll: true });
  }
  if (type === 'pan') viewport.value.focus({ preventScroll: true });
  viewport.value.setPointerCapture(event.pointerId);
}

function targetPort(event) {
  return document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-flow-input]');
}

function moveGesture(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  const point = viewportPoint(event);
  if (!gesture.moved) gesture.moved = Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= 3;
  if (!gesture.moved) return;
  const { type, id, offset } = gesture;
  if (type === 'pan') {
    camera.x = point.x - offset.x;
    camera.y = point.y - offset.y;
  } else if (type === 'node') {
    const world = worldPoint(point);
    emit('move', { id, position: { x: Math.round(world.x - offset.x), y: Math.round(world.y - offset.y) } });
  } else {
    const port = targetPort(event);
    const target = port && viewport.value.contains(port) ? port.dataset.flowInput : '';
    linkTarget.value = target;
    linkPoint.value = target ? portPoint(byId.value.get(target), false) : worldPoint(point);
  }
}

function endGesture(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  const { type, id, moved } = gesture;
  const port = type === 'link' ? targetPort(event) : null;
  cancelGesture();
  if (type === 'link' && port && viewport.value.contains(port)) {
    emit('connect', { from: id, to: port.dataset.flowInput });
    viewport.value.focus({ preventScroll: true });
  }
  if (type === 'node' && !moved) emit('select', id);
  if (type === 'pan' && !moved) emit('select', '');
}

function cancelGesture() {
  const id = gesture?.pointerId;
  gesture = null;
  gestureMode.value = '';
  movingId.value = '';
  clearLink();
  if (id !== undefined && viewport.value.hasPointerCapture(id)) viewport.value.releasePointerCapture(id);
}

function activatePort(event, node, output) {
  if (event.detail || props.disabled) return;
  if (output) {
    linkSource.value = linkSource.value === node.id ? '' : node.id;
  } else if (linkSource.value) {
    emit('connect', { from: linkSource.value, to: node.id });
    clearLink();
  }
}

function startPaletteDrag(event, kind) {
  if (props.addDisabled) return;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(dragType, kind);
}

function allowDrop(event) {
  if (props.addDisabled || !Array.from(event.dataTransfer.types).includes(dragType)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
}

function addAt(kind, point) {
  if (props.addDisabled) return;
  const { width, height } = nodeSize({ kind });
  const world = worldPoint(point);
  emit('add', { kind, position: { x: Math.round(world.x - width / 2), y: Math.round(world.y - height / 2) } });
}

function drop(event) {
  const kind = event.dataTransfer.getData(dragType);
  if (!paletteTypes.includes(kind)) return;
  event.preventDefault();
  addAt(kind, viewportPoint(event));
}

function removeNode(id) {
  cancelGesture();
  emit('remove-node', id);
  viewport.value.focus({ preventScroll: true });
}

function removeEdge(edge) {
  if (props.disabled) return;
  emit('remove-edge', edge);
  viewport.value.focus({ preventScroll: true });
}

function keyboard(event) {
  if (event.key === 'Escape') {
    cancelGesture();
    emit('select', '');
    return;
  }
  if (props.disabled || !['Delete', 'Backspace'].includes(event.key)) return;
  const edge = lines.value.find(line => line.id === event.target.dataset.flowEdge);
  const article = event.target.closest('[data-flow-node]');
  const id = article?.dataset.flowNode || (event.target === viewport.value ? props.selectedId : '');
  if (edge) removeEdge(edge);
  else if (id && id !== START && id !== END) removeNode(id);
  else return;
  event.preventDefault();
}

function arrange() {
  emit('arrange');
  resetView();
}

onMounted(() => {
  observer = new ResizeObserver(() => {
    if (!viewport.value.clientWidth || !viewport.value.clientHeight) return;
    resetView();
    observer.disconnect();
  });
  observer.observe(viewport.value);
});
watch(() => props.disabled, disabled => { if (disabled) cancelGesture(); });
onBeforeUnmount(() => observer?.disconnect());
defineExpose({ focusNode });
</script>

<template>
  <section class="flow-canvas" aria-label="流程画布">
    <div
      ref="viewport"
      class="flow-viewport"
      :class="{ panning: gestureMode === 'pan', connecting: linkSource }"
      :style="{ backgroundSize: `${24 * camera.zoom}px ${24 * camera.zoom}px`, backgroundPosition: `${camera.x}px ${camera.y}px` }"
      tabindex="0"
      aria-label="流程画布，拖动空白平移，滚轮缩放"
      @pointerdown.self="startGesture($event, 'pan')"
      @pointermove="moveGesture"
      @pointerup="endGesture"
      @pointercancel="cancelGesture"
      @lostpointercapture="gesture && cancelGesture()"
      @wheel.prevent="zoomOnWheel"
      @dragover="allowDrop"
      @drop="drop"
      @keydown="keyboard"
    >
      <div class="flow-stage" :style="{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }">
        <svg class="flow-lines" width="1" height="1">
          <defs>
            <marker :id="markerId" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto-start-reverse">
              <path class="flow-arrow" d="M 0 0 L 5 3 L 0 6 z" />
            </marker>
          </defs>
          <g v-for="line in lines" :key="line.id" class="flow-edge">
            <path class="flow-edge-path" :d="line.path" :marker-end="`url(#${markerId})`" vector-effect="non-scaling-stroke" />
            <path
              class="flow-edge-hit" :d="line.path" :data-flow-edge="line.id" vector-effect="non-scaling-stroke"
              tabindex="0" role="button" :aria-label="`删除连线，${line.label}`"
              @pointerdown.stop
              @click.stop="removeEdge(line)"
              @keydown.enter.stop.prevent="removeEdge(line)"
              @keydown.space.stop.prevent="removeEdge(line)"
            ><title>点击删除连线</title></path>
          </g>
          <path v-if="draftPath" class="flow-edge-preview" :d="draftPath" vector-effect="non-scaling-stroke" />
        </svg>
        <article
          v-for="node in nodes" :key="node.id"
          class="flow-node" :class="[`kind-${node.kind}`, { 'is-selected': node.id === selectedId, 'is-moving': node.id === movingId, 'has-issue': issues[node.id] }]"
          :data-flow-node="node.id" :style="cardStyle(node)" :aria-label="node.name || '未命名节点'" tabindex="0"
          @pointerdown.stop="startGesture($event, 'node', node)"
          @keydown.enter.self.prevent="emit('select', node.id)"
          @keydown.space.self.prevent="emit('select', node.id)"
        >
          <button
            v-if="node.id !== START" type="button" class="flow-port flow-port-in"
            :class="{ 'is-target': linkTarget === node.id }" :data-flow-input="node.id"
            :aria-label="`${node.name}的输入端口`" :disabled="disabled" title="输入端口"
            @pointerdown.stop @click.stop="activatePort($event, node, false)"
          ></button>
          <button
            v-if="node.id !== END" type="button" class="flow-port flow-port-out"
            :aria-pressed="linkSource === node.id" :aria-label="`${node.name}的输出端口`" :disabled="disabled" title="拖动输出端口连线"
            @pointerdown.stop="startGesture($event, 'link', node)" @click.stop="activatePort($event, node, true)"
          ></button>
          <template v-if="node.id === START || node.id === END">
            <component :is="types[node.kind].icon" :size="17" class="flow-terminal-icon" aria-hidden="true" />
            <div class="flow-terminal-text">
              <strong>{{ node.name }}</strong>
              <small :class="{ 'flow-warning': issues[node.id] }" :title="issues[node.id]">
                {{ issues[node.id] || types[node.kind].description }}
              </small>
            </div>
          </template>
          <template v-else>
            <header class="flow-node-header">
              <span class="flow-kind"><component :is="types[node.kind].icon" :size="14" aria-hidden="true" />{{ types[node.kind].label }}</span>
              <button type="button" class="flow-icon flow-delete" title="删除节点" :aria-label="`删除${node.name || '节点'}`" :disabled="disabled" @pointerdown.stop @click.stop="removeNode(node.id)">
                <Trash2 :size="14" aria-hidden="true" />
              </button>
            </header>
            <strong class="flow-node-name" :title="node.name">{{ node.name || '未命名节点' }}</strong>
            <small class="flow-summary" :title="peopleSummary(node)">{{ peopleSummary(node) }}</small>
            <small class="flow-summary">{{ ruleSummary(node) }}</small>
            <small v-if="issues[node.id]" class="flow-warning flow-node-warning" :title="issues[node.id]">
              <TriangleAlert :size="13" aria-hidden="true" /><span>{{ issues[node.id] }}</span>
            </small>
          </template>
        </article>
      </div>
    </div>

    <aside class="flow-palette" aria-label="节点组件">
      <h3>节点组件</h3>
      <button
        v-for="kind in paletteTypes" :key="kind" type="button" class="flow-module" :class="`kind-${kind}`"
        :draggable="!addDisabled" :disabled="addDisabled"
        @dragstart="startPaletteDrag($event, kind)"
        @click="addAt(kind, { x: viewport.clientWidth * 0.45, y: viewport.clientHeight * 0.73 })"
      >
        <component :is="types[kind].icon" :size="16" aria-hidden="true" />{{ types[kind].label }}
      </button>
      <p>拖入节点，从右侧端口连线</p>
      <slot name="palette-actions" />
    </aside>

    <div class="flow-controls" role="group" aria-label="画布视角">
      <button class="flow-icon" type="button" title="缩小" aria-label="缩小" :disabled="camera.zoom <= 0.5" @click="setZoom(camera.zoom - 0.1)"><Minus :size="16" /></button>
      <output aria-label="缩放比例">{{ Math.round(camera.zoom * 100) }}%</output>
      <button class="flow-icon" type="button" title="放大" aria-label="放大" :disabled="camera.zoom >= 1.5" @click="setZoom(camera.zoom + 0.1)"><Plus :size="16" /></button>
      <span class="flow-control-divider"></span>
      <button class="flow-icon" type="button" title="重置视角" aria-label="重置视角" @click="resetView"><RotateCcw :size="15" /></button>
      <button class="flow-icon" type="button" title="自动整理排版" aria-label="自动整理排版" :disabled="disabled" @click="arrange"><Rows3 :size="16" /></button>
    </div>
  </section>
</template>

<style scoped>
.flow-canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  isolation: isolate;
  overflow: hidden;
  background: var(--flow-ground);
}
.flow-viewport {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background-image: radial-gradient(circle, #9fb6d34a 1px, transparent 1.15px);
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.flow-viewport.panning { cursor: grabbing; }
.flow-viewport.connecting { cursor: crosshair; }
.flow-stage, .flow-lines { position: absolute; top: 0; left: 0; pointer-events: none; }
.flow-stage { transform-origin: 0 0; }
.flow-lines { overflow: visible; }
.flow-edge-path, .flow-edge-preview { fill: none; stroke: var(--flow-edge); stroke-width: 1.7px; }
.flow-arrow { fill: var(--flow-edge); }
.flow-edge-hit { fill: none; stroke: transparent; stroke-width: 16px; pointer-events: stroke; cursor: pointer; outline: none; }
.flow-edge:has(.flow-edge-hit:hover, .flow-edge-hit:focus-visible) .flow-edge-path { stroke: var(--flow-error); stroke-width: 2.5px; }
.flow-edge-preview { stroke: var(--flow-accent); stroke-dasharray: 5 4; }

.flow-node {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 13px;
  border: 1px solid var(--flow-border);
  border-radius: 12px;
  background: var(--flow-card);
  cursor: grab;
  pointer-events: auto;
}
.flow-node.has-issue { border-color: var(--flow-warning-border); }
.flow-node.is-selected, .flow-node.is-moving { border-color: var(--flow-accent); z-index: 1; }
.flow-node.is-moving { cursor: grabbing; }
.flow-node:focus-visible, .flow-module:focus-visible, .flow-icon:focus-visible, .flow-viewport:focus-visible {
  outline: 2px solid var(--flow-accent);
  outline-offset: -2px;
}
.kind-start { --kind-ink: #80dfbe; }
.kind-end { --kind-ink: #bfcbda; }
.kind-review { --kind-ink: #a6cbff; }
.kind-cc { --kind-ink: #9ad9e2; }
.flow-node:is(.kind-start, .kind-end) { flex-direction: row; align-items: center; gap: 9px; padding-block: 7px; }
.flow-terminal-icon { flex: none; color: var(--kind-ink); }
.flow-terminal-text { display: grid; gap: 1px; min-width: 0; }
.flow-terminal-text strong { font-size: 13px; font-weight: 650; }
.flow-terminal-text small { color: var(--flow-muted); font-size: 11px; }
.flow-node-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; }
.flow-kind { display: inline-flex; align-items: center; gap: 5px; padding: 2px 6px; border-radius: 5px; background: var(--flow-interactive); color: var(--kind-ink); font-size: 11px; font-weight: 650; }
.flow-node-name { font-size: 15px; font-weight: 650; line-height: 22px; }
.flow-summary { color: var(--flow-muted); font-size: 12px; line-height: 17px; }
.flow-node-name, .flow-summary, .flow-terminal-text small, .flow-node-warning span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.flow-node .flow-warning { color: var(--flow-warning); }
.flow-node-warning {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  line-height: 17px;
  margin-top: 2px;
}
.flow-node-warning svg { flex: none; }

.flow-port {
  display: grid;
  place-items: center;
  position: absolute;
  z-index: 2;
  top: 50%;
  width: 24px;
  height: 28px;
  padding: 0;
  transform: translateY(-50%);
  border: 0;
  background: transparent;
  cursor: crosshair;
}
.flow-port-in { left: -13px; }
.flow-port-out { right: -13px; }
.flow-port::after {
  content: '';
  box-sizing: border-box;
  width: 11px;
  height: 11px;
  border: 2px solid var(--flow-edge);
  border-radius: 50%;
  background: var(--flow-card);
}
.flow-port:is(:hover, :focus-visible, .is-target, [aria-pressed='true'])::after { background: var(--flow-accent); border-color: var(--flow-accent); }
.flow-port:focus-visible { outline: 1px solid var(--flow-accent); border-radius: 8px; }

.flow-palette, .flow-controls {
  position: absolute;
  z-index: 3;
  border: 1px solid var(--flow-border);
  background: var(--flow-glass);
  backdrop-filter: blur(16px);
}
.flow-palette { top: 14px; left: 14px; width: 166px; padding: 11px; border-radius: 12px; display: grid; gap: 6px; box-sizing: border-box; }
.flow-palette h3 { margin: 0 0 3px; padding-inline: 3px; font-size: 12px; line-height: 18px; font-weight: 650; }
.flow-module, .flow-icon {
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.flow-module {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  white-space: nowrap;
  border-radius: 7px;
  background: var(--flow-interactive);
  font-size: 12px;
  cursor: grab;
}
.flow-module svg { color: var(--kind-ink); }
.flow-module:hover, .flow-icon:hover { background: var(--flow-hover); color: var(--flow-ink); }
.flow-module:disabled, .flow-icon:disabled { opacity: .48; cursor: default; }
.flow-palette p { margin: 2px 2px 0; color: var(--flow-muted); font-size: 11px; line-height: 1.55; }
.flow-controls { display: flex; align-items: center; gap: 2px; left: 50%; bottom: 14px; transform: translateX(-50%); padding: 4px 6px; border-radius: 12px; }
.flow-icon { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; color: var(--flow-muted); background: transparent; border-radius: 6px; }
.flow-delete { width: 25px; height: 24px; }
.flow-delete:hover { color: var(--flow-error); }
.flow-controls output { min-width: 45px; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; }
.flow-control-divider { width: 1px; height: 16px; margin-inline: 4px; background: var(--flow-border); }

@container workflow-editor (max-width: 650px) {
  .flow-palette { width: auto; grid-auto-flow: column; align-items: center; gap: 4px; padding: 5px; }
  .flow-palette h3, .flow-palette p { display: none; }
}
</style>
