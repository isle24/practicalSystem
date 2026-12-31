<script setup>
import { computed, ref } from 'vue';
import AtlasCore from './AtlasCore.vue';
import AtlasEmblem from './AtlasEmblem.vue';

const props = defineProps({
  nodes: Array,
  total: Number,
  subtitle: String,
  person: String,
  label: String,
  animate: Boolean,
});
const emit = defineEmits(['select']);
const highlight = ref(null);
const center = computed(() => props.nodes.length === 1 ? 35 : 50);
const layout = computed(() => props.nodes.map((node, i) => {
  const left = i % 2 === 0 && props.nodes.length > 1;
  const rows = left ? Math.ceil(props.nodes.length / 2) : Math.max(1, Math.floor(props.nodes.length / 2));
  const y = (Math.floor(i / 2) + .5) * 100 / rows;
  const offset = 25 + Math.abs(y - 50) * .16;
  const x = left ? offset : 100 - offset;
  const mid = (center.value + x) * .5;
  return { ...node, x, y, left, link: 'M' + center.value + ' 50 C' + mid + ' 50 ' + mid + ' ' + y + ' ' + x + ' ' + y };
}));
const active = computed(() => layout.value.find(node => node.id === highlight.value));
const share = count => count / props.total < .001 ? '<0.1%' : (count / props.total * 100).toFixed(1) + '%';

function select(event, node) {
  const area = event.currentTarget.closest('.orbit');
  const { x, y, width, height } = event.currentTarget.querySelector('.emblem').getBoundingClientRect();
  const bounds = area.getBoundingClientRect();
  area.style.transformOrigin = (x + width / 2 - bounds.x) + 'px ' + (y + height / 2 - bounds.y) + 'px';
  emit('select', { id: node.id, field: node.field, label: node.label, code: node.code, count: node.count });
}
</script>

<template>
  <div class="orbit" :class="{ moving: animate }">
    <svg class="connections" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <g v-for="(node, i) in layout" :key="node.id" :class="{ lit: highlight === node.id }" :style="{ '--i': i }">
        <path :d="node.link" />
        <path class="stream" :d="node.link" pathLength="100" />
      </g>
    </svg>
    <div class="hub" :style="{ '--center': center + '%' }">
      <AtlasCore :animate="animate" :total="total" :person="person" :subtitle="subtitle" :active="active" />
    </div>
    <ul role="list" :aria-label="'按' + label + '浏览'">
      <li v-for="(node, i) in layout" :key="node.id" :class="{ left: node.left, missing: node.missing }"
        :style="{ '--i': i, '--y': node.y + '%', '--x': (node.left ? node.x : 100 - node.x) + '%' }">
        <button type="button" :data-node="node.field + '-' + node.id" @click="select($event, node)"
          @pointerenter="highlight = node.id" @pointerleave="highlight = null" @focus="highlight = node.id" @blur="highlight = null">
          <AtlasEmblem :field="node.field" :share="node.count / total" />
          <span class="node-copy">
            <strong>{{ node.label }}</strong>
            <small v-if="node.code && !node.label.endsWith(node.code)">{{ node.code }}</small>
            <span class="amount"><b>{{ node.count.toLocaleString('zh-CN') }}</b>人<span>{{ share(node.count) }}</span></span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.orbit {
  --emblem: min(11cqw, 26cqh);
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 356px;
  container-type: size;
  isolation: isolate;
}
.connections { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.connections path { fill: none; stroke: #2b82c6; stroke-width: .12; opacity: .75; }
.connections .lit path { opacity: 1; stroke: #7deaff; stroke-width: .18; }
.connections .stream { stroke: #8eeeff; stroke-dasharray: 2 98; stroke-dashoffset: -65; stroke-width: .24; stroke-linecap: round; }
.hub {
  position: absolute;
  top: 50%;
  left: var(--center);
  width: min(38cqw, 99cqh);
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.orbit ul { margin: 0; padding: 0; list-style: none; }
.orbit li {
  position: absolute;
  top: var(--y);
  right: 2%;
  width: calc(var(--x) - 2% + var(--emblem) * .5);
  transform: translateY(-50%);
  color: #e1f7ff;
  --crystal: #52daff;
}
.orbit li.left { left: 2%; right: auto; }
.orbit li.missing { --crystal: #a1b6d6; color: #d0dfed; }
.orbit button {
  display: flex;
  align-items: center;
  gap: .85em;
  width: 100%;
  padding: 5px 0;
  text-align: start;
  border-radius: 12px;
}
.orbit .left button { flex-direction: row-reverse; text-align: end; }
.orbit button svg { width: var(--emblem); flex: none; overflow: visible; }
.node-copy { display: grid; min-width: 0; gap: .26em; color: inherit; overflow-wrap: anywhere; }
.node-copy strong { font-size: clamp(16px, .7rem + min(.8cqw, 2.2cqh), 32px); font-weight: 550; line-height: 1.35; }
.node-copy small { font: .88em var(--a-mono); color: var(--a-soft); }
.amount { display: flex; flex-wrap: wrap; align-items: baseline; gap: .32em; color: var(--a-soft); white-space: nowrap; font-size: .92em; }
.left .amount { justify-content: flex-end; }
.amount b { font: 600 clamp(20px, .72rem + 1cqw, 38px)/1.3 var(--a-mono); color: var(--a-ink); letter-spacing: -.05em; }
.amount span { font: .95em var(--a-mono); margin-inline-start: .36em; }
.orbit button:is(:hover, :focus-visible) { --crystal: #91faff; }
.orbit button:is(:hover, :focus-visible) strong { text-decoration: underline 1px; text-underline-offset: .23em; }
@media (prefers-reduced-motion: no-preference) {
  .moving .stream { animation: signal 3.3s linear infinite; animation-delay: calc(var(--i) * -.48s); }
  .moving li { animation: appear .55s cubic-bezier(.2,.75,.18,1) calc(var(--i) * .04s) backwards; }
  .moving button, .moving button svg { transition: transform .42s cubic-bezier(.2,.8,.24,1); }
  .moving button:is(:hover, :focus-visible) svg { transform: perspective(550px) translateY(-5%) translateZ(56px) rotateY(-10deg); }
  .moving .left button:is(:hover, :focus-visible) svg { transform: perspective(550px) translateY(-5%) translateZ(56px) rotateY(10deg); }
  .moving button:active { transform: scale(.97); }
}
@keyframes appear { from { opacity: 0; transform: translateY(-30%) perspective(600px) translateZ(-160px); } }
@keyframes signal { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -100; } }
@media (max-width: 900px), (max-height: 550px) {
  .orbit { container-type: inline-size; height: auto; padding-block: 4px 20px; --emblem: clamp(56px, 11cqw, 95px); }
  .connections { display: none; }
  .orbit .hub { position: relative; left: auto; top: auto; width: min(50vw, 40vh); min-width: 188px; margin: auto; transform: none; }
  .orbit ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 292px), 1fr)); max-width: 1100px; margin-inline: auto; padding-inline: var(--edge); gap: 10px; }
  .orbit ul li { position: static; width: auto; transform: none; border-top: 1px solid var(--a-line); }
  .orbit ul li button, .orbit .left button { flex-direction: row; text-align: start; min-height: 100%; }
  .orbit li .amount { justify-content: flex-start; }
  .node-copy strong { font-size: 1.16em; }
}
</style>
