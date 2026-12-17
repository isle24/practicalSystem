<template>
  <section
    ref="windowRef"
    class="desktop-window"
    :class="{
      active,
      maximized,
      dragging: interaction?.type === 'drag',
      resizing: interaction?.type === 'resize',
      'desktop-window-mac': appearance === 'mac',
    }"
    :style="windowStyle"
    @mousedown.capture="focusWindow"
  >
    <header class="window-title" @mousedown="startDrag" @dblclick="toggleMaximize">
      <div class="window-name">
        <AppIcon :menu-key="menuKey" :icon="icon" :color="color" :icon-name="iconName" :icon-url="iconUrl" :backend-url="backendUrl" :size="20" />
        <span>{{ title }}</span>
      </div>
      <div class="window-title-side">
        <div v-if="$slots.actions" class="window-title-actions" @mousedown.stop @dblclick.stop>
          <slot name="actions" />
        </div>
        <button v-if="tourEnabled" type="button" class="window-tour-help" title="查看操作指引" aria-label="查看操作指引" @mousedown.stop @dblclick.stop @click.stop="requestTour(true)">?</button>
      </div>
      <div class="window-controls" @dblclick.stop>
        <button class="window-control-minimize" title="最小化" aria-label="最小化" @mousedown.stop @click.stop="emit('minimize')"><Minus :size="14" /></button>
        <button class="window-control-maximize" :title="maximized ? '还原' : '最大化'" :aria-label="maximized ? '还原' : '最大化'" @mousedown.stop @click.stop="toggleMaximize"><Square :size="13" /></button>
        <button class="window-control-close" title="关闭" aria-label="关闭" @mousedown.stop @click.stop="emit('close')"><X :size="15" /></button>
      </div>
    </header>

    <slot name="cover" />
    <main v-show="!covered" class="window-content">
      <slot />
    </main>

    <span
      v-for="handle in handles"
      :key="handle"
      class="resize-handle"
      :class="handle"
      @mousedown="event => startResize(event, handle)"
    />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { Minus, Square, X } from '@lucide/vue';
import AppIcon from '../../../shared/components/AppIcon.vue';
import { useMaximizedWindow } from '../composables/useMaximizedWindows';

const props = defineProps({
  title: { type: String, required: true },
  menuKey: { type: String, default: '' },
  icon: { type: [Object, Function], default: null },
  color: { type: String, default: '' },
  iconName: { type: String, default: '' },
  iconUrl: { type: String, default: '' },
  backendUrl: { type: Function, required: true },
  zIndex: { type: Number, default: 1 },
  initialLeft: { type: Number, default: 184 },
  initialTop: { type: Number, default: 70 },
  initialWidth: { type: Number, default: 1120 },
  initialHeight: { type: Number, default: 680 },
  initiallyMaximized: Boolean,
  active: { type: Boolean, default: false },
  appearance: { type: String, default: 'windows' },
  tourEnabled: Boolean,
  covered: Boolean,
});

const emit = defineEmits(['close', 'focus', 'minimize', 'tour']);
const handles = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];
const windowRef = ref(null);
const frame = reactive({
  left: props.initialLeft,
  top: props.initialTop,
  width: props.initialWidth,
  height: props.initialHeight,
});
const interaction = ref(null);
const baseMinFrame = { width: 680, height: 500 };
const maximized = ref(false);
const registration = useMaximizedWindow();
watch(maximized, value => value ? registration.register() : registration.unregister(), { flush: 'sync' });
const restoreFrame = ref(null);
let workspaceObserver = null;
let opening = Promise.resolve();

const windowStyle = computed(() => ({
  left: `${frame.left}px`,
  top: `${frame.top}px`,
  width: `${frame.width}px`,
  height: `${frame.height}px`,
  zIndex: props.zIndex,
}));

function startDrag(event) {
  if (maximized.value || event.button !== 0 || event.target.closest('.window-controls')) {
    return;
  }
  emit('focus');
  startInteraction(event, 'drag');
}

function focusWindow() {
  if (!props.active) {
    emit('focus');
  }
}

async function requestTour(force = false) {
  if (!props.tourEnabled) return;
  if (force) focusWindow();
  const element = windowRef.value;
  await opening;
  if (element === windowRef.value && props.active && props.tourEnabled) emit('tour', element, force);
}

function startResize(event, direction) {
  if (maximized.value || event.button !== 0) {
    return;
  }
  emit('focus');
  startInteraction(event, 'resize', direction);
}

function startInteraction(event, type, direction = '') {
  event.preventDefault();
  const minFrame = effectiveMinFrame();

  interaction.value = {
    type,
    direction,
    startX: event.clientX,
    startY: event.clientY,
    ...frame,
    minWidth: minFrame.width,
    minHeight: minFrame.height,
  };

  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', stop);
}

function effectiveMinFrame() {
  const parent = windowRef.value?.parentElement;
  if (!parent) {
    return baseMinFrame;
  }

  return {
    width: Math.min(baseMinFrame.width, parent.clientWidth),
    height: Math.min(baseMinFrame.height, parent.clientHeight),
  };
}

function move(event) {
  if (!interaction.value || !windowRef.value?.parentElement) {
    return;
  }

  if (interaction.value.type === 'drag') {
    updateDrag(event);
  } else {
    updateResize(event);
  }
}

function updateDrag(event) {
  const parent = windowRef.value.parentElement;
  const dx = event.clientX - interaction.value.startX;
  const dy = event.clientY - interaction.value.startY;

  frame.left = clamp(interaction.value.left + dx, 0, Math.max(0, parent.clientWidth - frame.width));
  frame.top = clamp(interaction.value.top + dy, 0, Math.max(0, parent.clientHeight - frame.height));
}

function updateResize(event) {
  const parent = windowRef.value.parentElement;
  const direction = interaction.value.direction;
  const dx = event.clientX - interaction.value.startX;
  const dy = event.clientY - interaction.value.startY;

  let left = interaction.value.left;
  let top = interaction.value.top;
  let width = interaction.value.width;
  let height = interaction.value.height;

  if (direction.includes('e')) {
    width = clamp(interaction.value.width + dx, interaction.value.minWidth, parent.clientWidth - interaction.value.left);
  }

  if (direction.includes('s')) {
    height = clamp(interaction.value.height + dy, interaction.value.minHeight, parent.clientHeight - interaction.value.top);
  }

  if (direction.includes('w')) {
    const maxLeft = interaction.value.left + interaction.value.width - interaction.value.minWidth;
    left = clamp(interaction.value.left + dx, 0, maxLeft);
    width = interaction.value.width + interaction.value.left - left;
  }

  if (direction.includes('n')) {
    const maxTop = interaction.value.top + interaction.value.height - interaction.value.minHeight;
    top = clamp(interaction.value.top + dy, 0, maxTop);
    height = interaction.value.height + interaction.value.top - top;
  }

  Object.assign(frame, { left, top, width, height });
}

function stop() {
  interaction.value = null;
  window.removeEventListener('mousemove', move);
  window.removeEventListener('mouseup', stop);
}

function toggleMaximize() {
  const parent = windowRef.value?.parentElement;
  if (!parent) {
    return;
  }

  parent.scrollLeft = 0;
  parent.scrollTop = 0;
  emit('focus');
  if (!maximized.value) {
    restoreFrame.value = { ...frame };
    Object.assign(frame, {
      left: 0,
      top: 0,
      width: parent.clientWidth,
      height: parent.clientHeight,
    });
    maximized.value = true;
    return;
  }

  Object.assign(frame, restoreFrame.value || {
    left: props.initialLeft,
    top: props.initialTop,
    width: props.initialWidth,
    height: props.initialHeight,
  });
  maximized.value = false;
  fitToWorkspace();
}

function fitToWorkspace() {
  const parent = windowRef.value?.parentElement;
  if (!parent) {
    return;
  }
  parent.scrollLeft = 0;
  parent.scrollTop = 0;
  const minFrame = effectiveMinFrame();

  if (maximized.value) {
    Object.assign(frame, {
      left: 0,
      top: 0,
      width: parent.clientWidth,
      height: parent.clientHeight,
    });
    return;
  }

  const maxWidth = Math.max(minFrame.width, parent.clientWidth - frame.left);
  const maxHeight = Math.max(minFrame.height, parent.clientHeight - frame.top);

  frame.width = clamp(frame.width, minFrame.width, maxWidth);
  frame.height = clamp(frame.height, minFrame.height, maxHeight);
  frame.left = clamp(frame.left, 0, Math.max(0, parent.clientWidth - frame.width));
  frame.top = clamp(frame.top, 0, Math.max(0, parent.clientHeight - frame.height));
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

onMounted(() => {
  fitToWorkspace();
  if (props.initiallyMaximized) toggleMaximize();
  workspaceObserver = new ResizeObserver(fitToWorkspace);
  workspaceObserver.observe(windowRef.value.parentElement);
  opening = Promise.allSettled(windowRef.value.getAnimations()
    .filter(animation => 'animationName' in animation)
    .map(animation => animation.finished))
    .then(() => new Promise(resolve => requestAnimationFrame(resolve)));
  if (props.active) requestTour();
});

watch(() => props.active && props.tourEnabled, enabled => { if (enabled) requestTour(); }, { flush: 'post' });

onBeforeUnmount(() => {
  stop();
  workspaceObserver?.disconnect();
});
</script>

<style scoped>
.window-tour-help {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  margin-inline-end: 8px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: color-mix(in srgb, var(--surface) 72%, transparent);
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
  line-height: 1;
}

.window-tour-help:hover { background: var(--surface); }
.window-tour-help:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
</style>
