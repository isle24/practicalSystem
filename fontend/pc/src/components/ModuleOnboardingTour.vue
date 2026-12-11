<template>
  <Teleport to="body">
    <div
      ref="overlay"
      class="module-tour"
      :class="{ 'module-tour-centered': !spotlight }"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`${dialogId}-title`"
      :aria-describedby="`${dialogId}-description`"
      @keydown.esc.stop.prevent="emit('dismiss')"
      @keydown.tab="keepFocus"
    >
      <div v-if="spotlight" class="module-tour-spotlight" :style="spotlight" aria-hidden="true" />
      <article ref="card" class="module-tour-card" :style="cardPosition">
        <header class="module-tour-header">
          <span class="module-tour-counter" :aria-label="`第 ${stepIndex + 1} 步，共 ${steps.length} 步`">{{ stepIndex + 1 }} / {{ steps.length }}</span>
          <button type="button" class="module-tour-skip" @click="emit('finish')">跳过</button>
        </header>
        <div aria-live="polite">
          <h2 :id="`${dialogId}-title`">{{ targetMissing ? '当前页面的可用操作' : step.title }}</h2>
          <p :id="`${dialogId}-description`">{{ description }}</p>
        </div>
        <footer class="module-tour-footer">
          <div class="module-tour-dots" aria-hidden="true">
            <span v-for="(_, index) in steps" :key="index" :class="{ current: index === stepIndex }" />
          </div>
          <div class="module-tour-actions">
            <button v-if="stepIndex > 0" type="button" class="module-tour-back" @click="goBack">上一步</button>
            <button ref="nextButton" type="button" class="module-tour-next" @click="goNext">{{ isLast ? '完成' : '下一步' }}</button>
          </div>
        </footer>
      </article>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';

const props = defineProps({
  steps: { type: Array, required: true },
  windowElement: { type: HTMLElement, required: true },
});
const emit = defineEmits(['finish', 'dismiss']);
const dialogId = useId();
const overlay = ref(null);
const card = ref(null);
const nextButton = ref(null);
const stepIndex = ref(0);
const step = computed(() => props.steps[stepIndex.value]);
const isLast = computed(() => stepIndex.value === props.steps.length - 1);
const spotlight = shallowRef(null);
const cardPosition = shallowRef(null);
const anchor = shallowRef(null);
const targetMissing = computed(() => Boolean(step.value.target) && !anchor.value);
const description = computed(() => targetMissing.value
  ? step.value.unavailable || '当前窗口未显示此入口。可从页面上已显示的菜单或按钮办理其他事项。'
  : step.value.description);
let observer;
let contentObserver;
let previousFocus;

function keepFocus(event) {
  const buttons = card.value.querySelectorAll('button');
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (document.activeElement !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

function goBack() {
  stepIndex.value--;
  if (stepIndex.value === 0) nextButton.value.focus();
}

function goNext() {
  if (isLast.value) emit('finish');
  else stepIndex.value++;
}

function positionTour() {
  const target = step.value.target ? props.windowElement.querySelector(step.value.target) : null;
  if (anchor.value !== target) {
    if (anchor.value) observer.unobserve(anchor.value);
    if (target) observer.observe(target);
    anchor.value = target;
  }

  const margin = 12;
  const gap = 12;
  const padding = 6;
  const viewportWidth = overlay.value.clientWidth;
  const viewportHeight = overlay.value.clientHeight;
  const { width, height } = card.value.getBoundingClientRect();
  const rect = target?.getBoundingClientRect();
  const frame = props.windowElement.getBoundingClientRect();
  let left = (viewportWidth - width) / 2;
  let top = (viewportHeight - height) / 2;
  let highlight = null;

  if (rect && getComputedStyle(target).visibility === 'visible') {
    let visibleLeft = Math.max(0, frame.left, rect.left);
    let visibleTop = Math.max(0, frame.top, rect.top);
    let visibleRight = Math.min(viewportWidth, frame.right, rect.right);
    let visibleBottom = Math.min(viewportHeight, frame.bottom, rect.bottom);

    for (let parent = target.parentElement; parent !== props.windowElement; parent = parent.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(parent);
      if (overflowX === 'visible' && overflowY === 'visible') continue;
      const bounds = parent.getBoundingClientRect();
      if (overflowX !== 'visible') {
        visibleLeft = Math.max(visibleLeft, bounds.left);
        visibleRight = Math.min(visibleRight, bounds.right);
      }
      if (overflowY !== 'visible') {
        visibleTop = Math.max(visibleTop, bounds.top);
        visibleBottom = Math.min(visibleBottom, bounds.bottom);
      }
    }

    if (visibleRight > visibleLeft && visibleBottom > visibleTop) {
      highlight = {
        left: `${visibleLeft - padding}px`,
        top: `${visibleTop - padding}px`,
        width: `${visibleRight - visibleLeft + padding * 2}px`,
        height: `${visibleBottom - visibleTop + padding * 2}px`,
      };
      left = visibleLeft;
      const below = visibleBottom + padding + gap;
      const above = visibleTop - padding - gap;
      const spaceBelow = viewportHeight - margin - below;
      const spaceAbove = above - margin;
      top = spaceBelow >= height || (spaceAbove < height && spaceBelow > spaceAbove) ? below : above - height;
    }
  }

  spotlight.value = highlight;
  cardPosition.value = {
    left: `${Math.max(margin, Math.min(left, viewportWidth - width - margin))}px`,
    top: `${Math.max(margin, Math.min(top, viewportHeight - height - margin))}px`,
  };
}

watch(stepIndex, positionTour, { flush: 'post' });

onMounted(() => {
  previousFocus = document.activeElement;
  observer = new ResizeObserver(positionTour);
  observer.observe(card.value);
  observer.observe(props.windowElement);
  contentObserver = new MutationObserver(positionTour);
  contentObserver.observe(props.windowElement, {
    childList: true, subtree: true, attributeFilter: ['data-tour', 'data-tour-panel', 'class', 'style', 'hidden'],
  });
  props.windowElement.addEventListener('scroll', positionTour, true);
  window.addEventListener('resize', positionTour);
  positionTour();
  nextButton.value.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  contentObserver.disconnect();
  observer.disconnect();
  props.windowElement.removeEventListener('scroll', positionTour, true);
  window.removeEventListener('resize', positionTour);
  if (overlay.value.contains(document.activeElement) && previousFocus?.isConnected) {
    previousFocus.focus({ preventScroll: true });
  }
});
</script>

<style scoped>
.module-tour {
  position: fixed;
  inset: 0;
  z-index: 24000;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: #1d1d1f;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.module-tour-centered { background: rgba(0, 0, 0, 0.38); }

.module-tour-spotlight {
  position: fixed;
  z-index: 0;
  border-radius: 10px;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.85), 0 0 0 9999px rgba(0, 0, 0, 0.38);
  pointer-events: none;
  transition: left 320ms, top 320ms, width 320ms, height 320ms;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
}

.module-tour-card {
  position: fixed;
  z-index: 1;
  box-sizing: border-box;
  width: min(320px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  padding: 16px;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid rgba(255, 255, 255, 0.7);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.85);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  backdrop-filter: blur(20px) saturate(180%);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.22);
}

.module-tour-header, .module-tour-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.module-tour-counter {
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(0, 113, 227, 0.1);
  color: #075db3;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.module-tour-card h2 { margin: 8px 0 6px; font-size: 16px; font-weight: 650; line-height: 1.4; }
.module-tour-card p { margin: 0 0 16px; color: #424245; font-size: 13px; line-height: 1.65; }
.module-tour-dots, .module-tour-actions { display: flex; align-items: center; gap: 6px; }
.module-tour-dots { flex-wrap: wrap; }
.module-tour-dots span { width: 6px; height: 6px; border-radius: 999px; background: #a8adb6; }
.module-tour-dots .current { width: 16px; background: #0071e3; }

.module-tour-card button {
  min-height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 8px;
  color: #25282d;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.module-tour-card .module-tour-skip { padding-inline: 8px; background: transparent; color: #4e5560; }
.module-tour-card .module-tour-skip:hover, .module-tour-card .module-tour-back:hover { background: rgba(0, 0, 0, 0.11); }
.module-tour-card .module-tour-back { background: rgba(0, 0, 0, 0.065); }
.module-tour-card .module-tour-next { background: #0071e3; color: #fff; }
.module-tour-card .module-tour-next:hover { background: #005ebc; }
.module-tour-card button:focus-visible { outline: 2px solid #005ebc; outline-offset: 2px; }

@media (prefers-reduced-motion: reduce) {
  .module-tour-spotlight { transition: none; }
}
</style>
