<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import AtlasCore from './AtlasCore.vue';
import DirectoryAvatar from './DirectoryAvatar.vue';

const props = defineProps({
  rows: Array,
  total: Number,
  person: String,
  animate: Boolean,
  canViewTimetable: Boolean,
});
const emit = defineEmits(['classes', 'back']);
const surface = ref(null);
const track = ref(null);
const selected = shallowRef(null);
const hover = shallowRef(null);
const focused = shallowRef(null);
const details = computed(() => hover.value || focused.value || selected.value);
const running = computed(() => props.animate && !details.value);
const name = row => row.student_name || row.teacher_name || '—';
const number = row => row.student_num || row.teacher_num;
const hasClasses = row => props.canViewTimetable && row.student_num;
const outer = props.rows.length <= 12 ? props.rows.length : Math.ceil(props.rows.length * .6);
const inner = props.rows.length - outer;
const shift = ref(0);
const start = ref(null);
let observer;

function choose(row) {
  if (hasClasses(row)) emit('classes', row);
  else selected.value = selected.value === row ? null : row;
}
function startPan(event) {
  if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
  start.value = event.clientX;
  surface.value.setPointerCapture(event.pointerId);
}
function finishPan(event) {
  if (start.value == null) return;
  start.value = null;
  if (event.type === 'pointerup' && shift.value > Math.min(160, surface.value.clientWidth * .2)) emit('back');
  shift.value = 0;
}
function play() {
  for (const item of track.value.children) {
    const animation = item.getAnimations()[0];
    if (!animation) continue;
    if (running.value && !document.hidden) animation.play();
    else animation.pause();
  }
}

// 只在布局变动时重建轨迹，暂停与恢复保留原来的角度。
function layout(width, height) {
  if (!width || !height) return;
  const diameter = Math.max(30, Math.min(78, height * (inner ? .099 : .13), width * .065));
  const rx = width / 2 - Math.max(width < 620 ? 35 : 49, diameter * 1.1);
  const ry = height / 2 - diameter / 2 - 23;
  surface.value.style.setProperty('--diameter', diameter + 'px');
  surface.value.style.setProperty('--rx', rx + 'px');
  surface.value.style.setProperty('--ry', ry + 'px');
  for (const [i, item] of Array.from(track.value.children).entries()) {
    const inside = i >= outer;
    const count = inside ? inner : outer;
    const initial = (inside ? i - outer + .5 : i) / count;
    const duration = inside ? 64000 : 89000;
    const previous = item.getAnimations()[0];
    const time = previous?.currentTime || 0;
    previous?.cancel();
    const frames = Array.from({ length: 97 }, (_, k) => {
      const angle = (initial + k / 96 * (inside ? -1 : 1)) * Math.PI * 2;
      const depth = Math.sin(angle);
      const x = rx * Math.cos(angle) * (inside ? .64 : 1);
      const y = ry * depth * (inside ? .56 : 1);
      const scale = (inside ? .92 : 1) + depth * .074;
      return { transform: 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + scale + ')' };
    });
    const orbit = item.animate(frames, { duration, iterations: Infinity });
    orbit.currentTime = time;
  }
  play();
}
onMounted(() => {
  observer = new ResizeObserver(([entry]) => layout(entry.contentRect.width, entry.contentRect.height));
  observer.observe(surface.value);
  document.addEventListener('visibilitychange', play);
});
watch(running, play);
onBeforeUnmount(() => {
  observer.disconnect();
  document.removeEventListener('visibilitychange', play);
});
</script>

<template>
  <div ref="surface" class="sky" :class="{ double: inner }" @pointerdown="startPan"
    @pointermove="start != null && (shift = Math.max(0, $event.clientX - start))" @pointerup="finishPan" @pointercancel="finishPan"
    @lostpointercapture="finishPan" :style="{ translate: shift * .42 + 'px 0' }" @click.self="selected = null">
    <div class="ring"></div>
    <div v-if="inner" class="ring inner"></div>
    <div class="center">
      <AtlasCore :total="total" :person="person" :animate="running">
        <template v-if="details" #default>
          <div class="details">
            <strong>{{ name(details) }}</strong>
            <span v-if="number(details)">{{ number(details) }}</span>
            <small v-if="details.title">{{ details.title }}</small>
            <small v-if="details.status === 'disabled'">档案停用</small>
          </div>
        </template>
      </AtlasCore>
    </div>
    <ul ref="track" role="list" :aria-label="person + '头像'">
      <li v-for="row in rows" :key="row.id">
        <button type="button" :class="{ active: details === row }" :aria-pressed="hasClasses(row) ? undefined : selected === row"
          :aria-label="(hasClasses(row) ? '查看教学班 ' : '') + name(row) + ' ' + (number(row) || '') + ' ' + (row.title || '')"
          @pointerenter="hover = row" @pointerleave="hover = null" @focus="focused = $event.target.matches(':focus-visible') ? row : null" @blur="focused = null"
          @click="choose(row)">
          <DirectoryAvatar :row="row" />
          <span class="label">{{ name(row) }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.sky {
  position: relative;
  isolation: isolate;
  height: 100%;
  min-height: 404px;
  -webkit-user-select: none;
  user-select: none;
  touch-action: pan-y;
  cursor: grab;
}
.sky:active { cursor: grabbing; }
.ring, .center, .sky li {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
}
.ring, .center { pointer-events: none; }
.ring {
  width: calc(var(--rx) * 2);
  height: calc(var(--ry) * 2);
  border-radius: 50%;
  border: 1px solid #48ceff82;
  box-shadow: 0 0 26px #167cda20, inset 0 0 25px #209bff1c;
}
.ring::before, .ring::after {
  content: '';
  position: absolute;
  inset: 8px;
  border-radius: 50%;
  border: 1px dashed #347dc38c;
}
.ring::after { inset: -6px; border: 1px solid #5fb2ff33; }
.inner { width: calc(var(--rx) * 1.28); height: calc(var(--ry) * 1.12); border-color: #57dcd28c; }
.center { width: min(calc(var(--rx) * 1.2), calc(var(--ry) * 2.1)); }
.double .center { width: min(calc(var(--rx) * .95), calc(var(--ry) * 1.32)); }
.details { display: grid; text-align: center; justify-items: center; gap: .26em; white-space: normal; overflow-wrap: anywhere; width: 67%; }
.details strong { font-weight: 600; font-size: clamp(16px, 6.8cqw, 36px); line-height: 1.2; color: white; }
.details span { font: 500 clamp(12px, 4.5cqw, 24px) var(--a-mono); }
.details small { color: #ffdea0; }
.sky ul { margin: 0; padding: 0; list-style: none; }
.sky li:focus-within, .sky li:hover { z-index: 2; }
.sky button { display: grid; place-items: center; gap: .38em; border-radius: 8px; }
.sky .portrait {
  box-shadow: 0 0 0 3px #061934, 0 0 0 4px hsl(var(--h) 80% 70% / .48), 0 0 22px hsl(var(--h) 90% 61% / .38);
}
.sky .active .portrait {
  box-shadow: 0 0 0 3px #082038, 0 0 0 5px #abffff, 0 0 35px hsl(var(--h) 100% 65% / .9);
}
.sky .label {
  font-weight: 550;
  max-width: 6em;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  line-height: 1.35;
  padding: 0 4px;
  background: #051832df;
  border-radius: 5px;
  text-shadow: 0 1px 6px #010e27;
}
.active .label { color: #aefcff; }
@media (max-width: 680px) {
  .sky { min-height: 455px; }
  .sky .label { max-width: 4em; font-size: 12px; }
  .double .center { width: min(calc(var(--rx) * 1.38), calc(var(--ry) * 1.08)); }
  .details { width: 57%; }
}
@media (prefers-reduced-motion: no-preference) {
  .in-motion .sky .portrait { transition: transform .18s ease; }
  .in-motion .sky .active .portrait { transform: translateY(-5%) scale(1.12); }
}
</style>
