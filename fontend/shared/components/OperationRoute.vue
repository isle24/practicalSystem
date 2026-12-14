<script setup>
import { computed, ref, watch } from 'vue';
import { findOperationGuide } from '../operationGuideData';

const props = defineProps({
  module: { type: String, default: '' },
  panel: { type: String, default: '' },
  parentPanel: { type: String, default: '' },
  pageTitle: { type: String, default: '' },
  nextAction: { type: Object, default: null },
  navigate: { type: Function, default: null },
  compact: { type: Boolean, default: false },
  embedded: Boolean,
  stepsOnly: Boolean,
  entry: Object,
  hint: String,
});
const guide = computed(() => props.entry || findOperationGuide(props.module, props.panel, props.parentPanel));
const hintText = computed(() => props.hint || (guide.value?.steps?.[0]?.action || guide.value?.next?.[0] || '').match(/^[^。！？]+[。！？]?/u)?.[0]);
const pageTitle = computed(() => props.pageTitle || guide.value?.title || '');
const canNavigate = computed(() => typeof props.navigate === 'function'
  && typeof props.nextAction?.module === 'string' && Boolean(props.nextAction.module.trim())
  && typeof props.nextAction?.label === 'string' && Boolean(props.nextAction.label.trim()));
const navigating = ref(false);
const navigationError = ref('');
watch(() => [props.module, props.panel, props.parentPanel], () => { navigationError.value = ''; });

async function openNext() {
  if (!canNavigate.value || navigating.value) return;
  navigating.value = true;
  navigationError.value = '';
  try {
    await props.navigate({ module: props.nextAction.module, panel: props.nextAction.panel || '' });
  } catch (error) {
    navigationError.value = error?.message || '暂时无法打开目标页面';
  } finally {
    navigating.value = false;
  }
}

function closeSteps(event) {
  const details = event.currentTarget;
  if ((!props.compact && !props.embedded) || !details.open) return;
  event.stopPropagation();
  details.open = false;
  details.querySelector('summary').focus();
}
</script>

<template>
  <section v-if="guide" class="operation-route" :class="{ 'operation-route-compact': compact, 'operation-route-embedded': embedded }" aria-label="页面操作参考">
    <div v-if="!embedded && !stepsOnly" class="operation-route-heading">
      <span>当前页面</span><strong :title="compact ? pageTitle : undefined">{{ pageTitle }}</strong><small>操作参考</small>
    </div>
    <p v-if="!embedded && !stepsOnly && guide.next?.length" class="operation-route-next" :title="compact ? guide.next[0] : undefined"><span>下一步</span>{{ guide.next[0] }}</p>
    <button v-if="canNavigate" class="operation-route-action" type="button" :disabled="navigating" @click="openNext">{{ nextAction.label }}</button>
    <p v-if="navigationError" class="operation-route-error" role="alert">{{ navigationError }}</p>
    <component :is="stepsOnly ? 'div' : 'details'" :key="guide.key" class="operation-route-details" @keydown.esc="closeSteps">
      <summary v-if="embedded" class="operation-route-pill" :title="hintText">
        <span aria-hidden="true">ⓘ</span><span class="operation-route-hint">操作参考：{{ hintText }}</span>
        <span class="operation-route-expand">展开步骤 ▾</span><span class="operation-route-collapse">收起步骤 ▴</span>
      </summary>
      <summary v-else-if="!stepsOnly">{{ compact ? '操作参考' : '操作步骤' }}</summary>
      <div class="operation-route-steps" :tabindex="embedded ? 0 : undefined">
        <p v-if="guide.purpose">{{ guide.purpose }}</p>
        <ul v-if="guide.prerequisites?.length" class="operation-route-prerequisites">
          <li v-for="(item, index) in guide.prerequisites" :key="index">{{ item }}</li>
        </ul>
        <ol>
          <li v-for="(step, index) in guide.steps" :key="index">
            <strong>{{ step.action }}</strong>
            <p v-if="step.expected">完成标志：{{ step.expected }}</p>
            <p v-if="step.next">下一步：{{ step.next }}</p>
          </li>
        </ol>
        <div v-if="guide.issues?.length" class="operation-route-issues">
          <strong>无法继续时</strong>
          <ul><li v-for="(item, index) in guide.issues" :key="index">{{ item }}</li></ul>
        </div>
        <div v-if="guide.next?.length" class="operation-route-follow-up">
          <strong>完成后</strong>
          <ul><li v-for="(item, index) in guide.next" :key="index">{{ item }}</li></ul>
        </div>
      </div>
    </component>
  </section>
</template>

<style scoped>
.operation-route { flex: 0 0 auto; min-width: 0; margin-bottom: 12px; padding: 10px 12px; color: var(--text, var(--app-text, #202b3a)); background: var(--surface-2, var(--app-surface-muted, #f5f7fa)); border-radius: var(--control-radius, 6px); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.operation-route-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.operation-route-heading > span, .operation-route-heading > small, .operation-route-next > span { color: var(--muted, var(--app-text-secondary, #627083)); font-size: inherit; }
.operation-route-heading > strong { font-size: 13px; }
.operation-route-heading > small { margin-left: auto; }
.operation-route-next { margin: 5px 0; }
.operation-route-next > span { margin-right: 10px; }
.operation-route-details > summary { width: fit-content; cursor: pointer; color: var(--primary, var(--app-primary, #2563eb)); }
.operation-route-details[open] { max-height: min(40dvh, 320px); overflow: auto; }
.operation-route-details[open] > summary { margin-bottom: 8px; }
.operation-route-details p { margin: 4px 0; }
.operation-route-details ol, .operation-route-details ul { margin: 6px 0; padding-left: 20px; }
.operation-route-details ol > li + li { margin-top: 10px; }
.operation-route-prerequisites, .operation-route-details li > p { color: var(--muted, var(--app-text-secondary, #627083)); }
.operation-route-follow-up { margin-top: 10px; }
.operation-route-action { padding: 4px 10px; margin: 4px 0 6px; border: 1px solid var(--line, var(--app-line, #dce2e9)); border-radius: var(--control-radius, 6px); color: var(--primary, var(--app-primary, #2563eb)); background: var(--surface, var(--app-surface, #fff)); font: inherit; cursor: pointer; }
.operation-route-action:disabled { opacity: .6; cursor: default; }
.operation-route-details > summary:focus-visible, .operation-route-action:focus-visible { outline: 2px solid var(--primary, var(--app-primary, #2563eb)); outline-offset: 2px; }
.operation-route-error { margin: 4px 0; color: var(--danger, var(--app-danger, #c9364f)); }
.operation-route-compact {
  position: relative; display: grid; align-items: center;
  grid-template-columns: minmax(0, max-content) minmax(0, 1fr) auto auto;
  gap: 0 8px; min-height: 36px; margin-bottom: 0; padding: 0 10px;
  border-bottom: 1px solid var(--ui-border); border-radius: 0;
  background: var(--ui-chrome);
}
.operation-route-compact :is(.operation-route-heading, .operation-route-next, .operation-route-action, .operation-route-details) { grid-row: 1; }
.operation-route-compact .operation-route-heading { grid-column: 1; display: block; min-width: 0; }
.operation-route-compact .operation-route-heading > :is(span, small) { display: none; }
.operation-route-compact .operation-route-heading > strong,
.operation-route-compact .operation-route-next {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.operation-route-compact .operation-route-heading > strong { max-width: min(24vw, 16rem); }
.operation-route-compact .operation-route-next { grid-column: 2; margin: 0; color: var(--muted, var(--ui-text-secondary)); }
.operation-route-compact .operation-route-next > span { margin-right: 4px; }
.operation-route-compact .operation-route-action { grid-column: 3; margin: 0; white-space: nowrap; }
.operation-route-compact .operation-route-details { grid-column: 4; max-height: none; overflow: visible; }
.operation-route-compact .operation-route-details > summary { margin: 0; color: var(--primary-ink, var(--ui-primary-ink)); white-space: nowrap; }
.operation-route-compact .operation-route-steps {
  position: absolute; z-index: 15; top: 100%; right: 8px;
  width: min(460px, calc(100% - 16px)); max-height: min(40dvh, 280px); overflow: auto;
  padding: 12px 14px; border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md); background: var(--surface, var(--ui-surface)); box-shadow: var(--ui-shadow-lg);
}
.operation-route-compact .operation-route-error { grid-column: 1 / -1; grid-row: 2; }
.operation-route-embedded { margin: 0; padding: 0; background: transparent; }
.operation-route-embedded .operation-route-details[open] { max-height: none; overflow: visible; }
.operation-route-embedded .operation-route-pill {
  display: flex; align-items: center; gap: 6px;
  width: fit-content; max-width: 100%; height: 27px; box-sizing: border-box;
  margin: 0; padding: 0 10px; border-radius: 999px; list-style: none;
  background: var(--page-guide-bg, #e8f3ff); color: var(--page-guide-ink, #165dff);
  font-family: inherit; font-size: 12px; line-height: 1.4; font-weight: 500; white-space: nowrap;
}
.operation-route-pill::-webkit-details-marker { display: none; }
.operation-route-pill:hover { background: var(--page-guide-hover, #d9eaff); }
.operation-route-hint { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.operation-route-expand, .operation-route-collapse { flex: none; }
.operation-route-collapse, [open] > .operation-route-pill .operation-route-expand { display: none; }
[open] > .operation-route-pill .operation-route-collapse { display: inline; }
.operation-route-embedded .operation-route-steps {
  display: grid; gap: 6px; max-height: min(28dvh, 220px); overflow: auto; overscroll-behavior: contain;
  padding: 10px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface-2);
}
.operation-route-embedded .operation-route-steps > ol {
  order: -1; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr));
  gap: 8px 18px; margin: 0; padding: 0; list-style-position: inside;
}
.operation-route-embedded .operation-route-steps ol > li { margin: 0; }
.operation-route-embedded .operation-route-steps:focus-visible { outline: 2px solid var(--page-guide-ink, #165dff); outline-offset: -2px; }
.operation-route-embedded li::marker { color: var(--page-guide-ink, #165dff); font-weight: 700; }
@media (prefers-reduced-motion: no-preference) {
  .operation-route-embedded [open] > .operation-route-steps { animation: guide-appear .16s ease-out; }
  @keyframes guide-appear { from { opacity: 0; transform: translateY(-4px); } }
  @supports (interpolate-size: allow-keywords) {
    .operation-route-embedded details { interpolate-size: allow-keywords; }
    .operation-route-embedded details::details-content {
      block-size: 0; overflow: clip; transition: block-size .16s ease, content-visibility .16s allow-discrete;
    }
    .operation-route-embedded details[open]::details-content { block-size: auto; }
  }
}
</style>
