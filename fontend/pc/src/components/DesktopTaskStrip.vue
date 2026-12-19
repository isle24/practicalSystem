<template>
  <section
    v-show="!suspended" ref="strip" class="desktop-task-strip" :class="{ 'is-idle': !current }"
    :aria-label="label" @mouseenter="hovered = true" @mouseleave="hovered = false"
    @focusin="focused = true" @focusout="leaveFocus"
  >
    <template v-if="current">
      <button type="button" class="strip-record" :title="current.title"
        :aria-label="`${current.previewable ? '预览' : '定位'}：${current.title}，${statusText}${hasProgress ? '，' + current.progress + '%' : ''}`"
        @click="current.previewable ? emit('preview', current) : emit('locate', current)">
        <span class="strip-viewport">
          <Transition :name="direction > 0 ? 'task-roll-next' : 'task-roll-prev'">
            <span :key="JSON.stringify([current.source, current.key])" class="strip-record-line">
              <span class="strip-status" :data-status="current.status">
                <component :is="states[current.status].icon" :size="17" aria-hidden="true" />
                <span>{{ statusText }}</span>
              </span>
              <strong class="strip-title">{{ current.displayTitle || current.title }}</strong>
              <span v-if="current.time" class="strip-time">{{ current.time }}</span>
              <span v-if="hasProgress" class="strip-progress">
                <span class="strip-track" aria-hidden="true"><i :style="{ width: current.progress + '%' }" /></span>
                <span>{{ current.progress }}%</span>
              </span>
            </span>
          </Transition>
        </span>
      </button>
      <div v-if="items.length > 1" class="strip-pager" role="group" aria-label="切换任务"
        @keydown.up.prevent="step(-1)" @keydown.down.prevent="step(1)">
        <span class="strip-count" :aria-label="`第 ${index + 1} 项，共 ${items.length} 项`">{{ index + 1 }} / {{ items.length }}</span>
        <span class="strip-steps">
          <button type="button" title="上一项" aria-label="上一项" @click="step(-1)"><ChevronUp :size="13" /></button>
          <button type="button" title="下一项" aria-label="下一项" @click="step(1)"><ChevronDown :size="13" /></button>
        </span>
        <button v-if="rotationInterval > 0 && !reduced" type="button" class="strip-cycle"
          :title="paused ? '继续轮播' : '暂停轮播'" :aria-label="paused ? '继续轮播' : '暂停轮播'" @click="paused = !paused">
          <component :is="paused ? Play : Pause" :size="13" />
        </button>
      </div>
      <button v-if="current.previewable" type="button" class="strip-action" @click="emit('preview', current)">
        <Eye :size="15" aria-hidden="true" /><span>预览</span>
      </button>
      <button v-if="current.action" type="button" class="strip-action" :disabled="current.busy" @click="emit('action', current)">
        <component :is="current.action.icon || ArrowRight" :size="15" aria-hidden="true" />
        <span>{{ current.busy ? '下载中…' : current.action.label }}</span>
      </button>
    </template>
    <button ref="entry" type="button" class="strip-entry" :title="entryLabel" :aria-label="entryLabel" @click="emit('open-entry')">
      <component :is="entryIcon || Inbox" :size="17" aria-hidden="true" /><span>{{ entryLabel }}</span>
    </button>
    <button v-if="dismissLabel" type="button" class="strip-dismiss" :title="dismissLabel" :aria-label="dismissLabel" @click="emit('dismiss')">
      <X :size="16" aria-hidden="true" />
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import { ArrowRight, ChevronDown, ChevronUp, CircleAlert, CircleCheck, Clock3, Eye, Inbox, LoaderCircle, Pause, Play, TimerOff, X } from '@lucide/vue';

type StripItem = {
  source: string;
  key: number | string;
  title: string;
  displayTitle?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'timeout';
  statusLabel?: string;
  time?: string;
  progress?: number | null;
  previewable?: boolean;
  busy?: boolean;
  action?: { key: string; label: string; icon?: Component };
};

const props = withDefaults(defineProps<{
  items: StripItem[];
  label?: string;
  entryLabel?: string;
  entryIcon?: Component;
  dismissLabel?: string;
  suspended?: boolean;
  rotationInterval?: number;
}>(), { label: '后台任务', entryLabel: '任务中心', suspended: false, rotationInterval: 5000 });

const emit = defineEmits<{ locate: [item: StripItem]; preview: [item: StripItem]; action: [item: StripItem]; 'open-entry': []; dismiss: [] }>();
const states = {
  pending: { label: '等待处理', icon: Clock3 },
  processing: { label: '处理中', icon: LoaderCircle },
  completed: { label: '已完成', icon: CircleCheck },
  failed: { label: '处理失败', icon: CircleAlert },
  timeout: { label: '已超时', icon: TimerOff },
};
const strip = ref<HTMLElement>();
const entry = ref<HTMLButtonElement>();
const selected = ref<Pick<StripItem, 'source' | 'key'>>();
const direction = ref(1);
const index = computed(() => Math.max(0, props.items.findIndex(item => item.source === selected.value?.source && item.key === selected.value?.key)));
const current = computed(() => props.items[index.value]);
const statusText = computed(() => current.value && (current.value.statusLabel || states[current.value.status].label));
const hasProgress = computed(() => {
  const value = current.value?.progress;
  return typeof value === 'number' && value >= 0 && value <= 100;
});

function reveal({ source, key }: Pick<StripItem, 'source' | 'key'>, movement = 1) {
  direction.value = movement;
  selected.value = { source, key };
}
defineExpose({ reveal });
function step(movement: number) {
  const next = props.items[(index.value + movement + props.items.length) % props.items.length];
  if (next) reveal(next, movement);
}

const hovered = ref(false);
const focused = ref(false);
const paused = ref(false);
const reduced = ref(false);
const pageVisible = ref(false);
const windowFocused = ref(false);
let motion: MediaQueryList;
function leaveFocus(event: FocusEvent) {
  focused.value = event.relatedTarget instanceof Node && Boolean(strip.value?.contains(event.relatedTarget));
}
function syncPreferences() {
  reduced.value = motion.matches;
  pageVisible.value = !document.hidden;
}
function updateWindowFocus(event: FocusEvent) {
  windowFocused.value = event.type === 'focus';
}
onMounted(() => {
  motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  syncPreferences();
  windowFocused.value = document.hasFocus();
  motion.addEventListener('change', syncPreferences);
  document.addEventListener('visibilitychange', syncPreferences);
  window.addEventListener('focus', updateWindowFocus);
  window.addEventListener('blur', updateWindowFocus);
});
onBeforeUnmount(() => {
  motion.removeEventListener('change', syncPreferences);
  document.removeEventListener('visibilitychange', syncPreferences);
  window.removeEventListener('focus', updateWindowFocus);
  window.removeEventListener('blur', updateWindowFocus);
});
const rotating = computed(() => props.rotationInterval > 0 && props.items.length > 1 && pageVisible.value && windowFocused.value
  && !props.suspended && !paused.value && !reduced.value && !hovered.value && !focused.value);
watch([rotating, () => current.value?.source, () => current.value?.key, () => props.rotationInterval], ([enabled], _, onCleanup) => {
  if (!enabled) return;
  const timer = window.setTimeout(() => step(1), props.rotationInterval);
  onCleanup(() => window.clearTimeout(timer));
});
watch(current, (item, previous) => {
  if (!item && previous && !props.suspended && strip.value?.contains(document.activeElement)) {
    nextTick(() => {
      if (document.activeElement === document.body) entry.value?.focus({ preventScroll: true });
    });
  }
});
</script>

<style scoped>
/* Mount beside the window workspace, inside the authenticated desktop's lock boundary. */
:global(.desktop-shell:has(> .desktop-task-strip) > .workspace) { isolation: isolate; }
.desktop-task-strip {
  position: fixed;
  z-index: 3100;
  inset: calc(var(--desktop-top-inset, 0px) + 20px) auto auto 50%;
  transform: translateX(-50%);
  width: min(720px, calc(100% - 32px));
  height: 44px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 6px 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: calc(var(--control-radius, 6px) + 6px);
  color: var(--text);
  background: var(--surface);
  box-shadow: 0 5px 18px rgb(24 33 43 / 15%), 0 1px 3px rgb(24 33 43 / 8%);
  white-space: nowrap;
  font: inherit;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.desktop-task-strip.is-idle { width: max-content; max-width: calc(100% - 32px); height: 36px; padding: 0 4px; }
.desktop-task-strip button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 7px;
  border: 0;
  border-radius: var(--control-radius, 6px);
  color: inherit;
  background: transparent;
  font: inherit;
  cursor: pointer;
}
.desktop-task-strip button:hover { background: var(--surface-2); }
.desktop-task-strip button:disabled { opacity: .6; cursor: wait; }
.desktop-task-strip button:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.desktop-task-strip svg { flex: none; }
.desktop-task-strip .strip-record { flex: 1; min-width: 0; padding: 0 4px; }
.strip-viewport { position: relative; display: block; width: 100%; height: 22px; overflow: hidden; }
.strip-record-line { position: absolute; inset: 0; display: flex; align-items: center; gap: 12px; min-width: 0; }
.strip-status, .strip-progress { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.strip-status { color: var(--muted); font-weight: 600; }
.strip-status[data-status="processing"], .strip-progress { color: var(--primary); }
.strip-status[data-status="completed"] { color: var(--green); }
.strip-status:is([data-status="failed"], [data-status="timeout"]) { color: var(--danger); }
.strip-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; font-weight: 600; }
.strip-time, .strip-count { color: var(--muted); font-size: 12px; }
.strip-progress { font-size: 12px; }
.strip-track { display: block; width: 45px; height: 4px; overflow: hidden; border-radius: 2px; background: var(--line); }
.strip-track i { display: block; height: 100%; border-radius: inherit; background: currentColor; }
.strip-pager { display: flex; flex: none; align-items: center; gap: 2px; padding-left: 7px; border-left: 1px solid var(--line); }
.strip-steps { display: grid; }
.strip-steps button { width: 24px; height: 20px; padding: 0; color: var(--muted); }
.desktop-task-strip .strip-cycle { width: 24px; padding: 0; color: var(--muted); }
.desktop-task-strip .strip-action { flex: none; color: var(--primary); font-weight: 600; }
.desktop-task-strip .strip-entry { flex: none; padding-inline: 7px; color: var(--muted); }
.desktop-task-strip .strip-dismiss { flex: none; width: 32px; color: var(--muted); }
.is-idle .strip-entry { color: var(--text); }
@media (prefers-reduced-motion: no-preference) {
  .task-roll-next-enter-active, .task-roll-next-leave-active,
  .task-roll-prev-enter-active, .task-roll-prev-leave-active { transition: transform .22s ease-in-out; }
  .task-roll-next-enter-from, .task-roll-prev-leave-to { transform: translateY(100%); }
  .task-roll-next-leave-to, .task-roll-prev-enter-from { transform: translateY(-100%); }
}
@media (max-width: 660px) {
  .strip-time, .strip-track { display: none; }
  .desktop-task-strip:not(.is-idle) .strip-entry span { display: none; }
  .strip-record-line { gap: 7px; }
}
@media (max-width: 500px) {
  .desktop-task-strip { width: calc(100% - 16px); padding-inline: 4px; gap: 1px; }
  .strip-status > span, .strip-action svg { display: none; }
  .strip-pager { padding-left: 3px; }
  .desktop-task-strip .strip-action, .desktop-task-strip .strip-entry { padding-inline: 5px; }
}
</style>
