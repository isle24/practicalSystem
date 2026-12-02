<template>
  <template v-if="items.length || containsAction(slots.default?.())">
    <button
      ref="trigger"
      type="button"
      class="row-action-trigger"
      aria-haspopup="menu"
      :aria-label="menuLabel"
      :aria-expanded="open"
      :aria-controls="open ? menuId : undefined"
      :disabled="disabled"
      @click.stop="open ? close(true) : show()"
      @keydown.down.stop.prevent="show()"
      @keydown.up.stop.prevent="show(true)"
    >
      操作 <ChevronDown :size="14" aria-hidden="true" />
    </button>
    <Teleport :to="portal" :disabled="nativePopover">
      <div
        v-if="openedOnce"
        v-show="open"
        :id="menuId"
        ref="menu"
        class="row-action-menu"
        role="menu"
        :aria-label="menuLabel"
        :popover="nativePopover ? 'manual' : undefined"
        tabindex="-1"
        @keydown.stop="navigate"
        @click.capture="activate"
        @click.stop
        @change.capture="finishFileChoice"
        @cancel.capture="finishFileChoice"
      >
        <template v-if="items.length">
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            role="menuitem"
            tabindex="-1"
            :class="item.theme || item.type"
            :disabled="item.loading || (typeof item.disabled === 'function' ? item.disabled(row) : item.disabled)"
            :aria-busy="item.loading || undefined"
            @click="emit('select', item)"
          >{{ item.label }}</button>
        </template>
        <slot v-else />
      </div>
    </Teleport>
  </template>
  <slot v-else />
</template>

<script setup>
import { computed, nextTick, onUpdated, ref, shallowRef, useId, useSlots, watch } from 'vue';
import { ChevronDown } from '@lucide/vue';

const props = defineProps({
  items: { type: Array, default: () => [] },
  row: { type: Object, default: null },
  ariaLabel: { type: String, default: '' },
  disabled: Boolean,
});
const emit = defineEmits(['select']);
const slots = useSlots();
const menuId = useId();
const trigger = ref(null);
const menu = ref(null);
const open = ref(false);
const openedOnce = ref(false);
const portal = shallowRef('body');
const nativePopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
const controls = 'button, a[href], label, input[type="file"]';
const disabledControl = ':disabled, [aria-disabled="true"], [aria-busy="true"], .is-loading';
const menuLabel = computed(() => {
  if (props.ariaLabel) return props.ariaLabel;
  const row = props.row;
  if (!row) return '记录操作';
  const name = row.title || row.name || row.base_name || row.student_name || row.teacher_name
    || row.course_name || row.plan_title || row.project_title || row.login_name;
  return name ? `${name}的操作` : row.id ? `记录 ${row.id} 的操作` : '记录操作';
});

function containsAction(nodes = []) {
  return nodes.some(node => typeof node.type === 'object' || typeof node.type === 'function'
    || ['button', 'a', 'label', 'input'].includes(node.type)
    || (Array.isArray(node.children) && containsAction(node.children)));
}

function enabledItems() {
  const items = [...menu.value.querySelectorAll(controls)].filter(node => node.getClientRects().length);
  for (const node of items) {
    node.setAttribute('role', 'menuitem');
    node.tabIndex = -1;
  }
  return items.filter(node => !node.matches(disabledControl) && !node.control?.disabled);
}

function place() {
  const panel = menu.value;
  if (!open.value || !trigger.value || !panel?.getClientRects().length) return;
  const anchor = trigger.value.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft || 0) + 8;
  const right = left + (viewport?.width || document.documentElement.clientWidth) - 16;
  const inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--desktop-top-inset')) || 0;
  const top = Math.max(viewport?.offsetTop || 0, inset) + 8;
  const bottom = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight) - 8;
  const below = bottom - anchor.bottom - 4;
  const above = anchor.top - 4 - top;
  const upwards = panel.scrollHeight + 2 > below && above > below;
  panel.style.maxHeight = `${Math.max(0, upwards ? above : below)}px`;
  panel.style.maxWidth = `${Math.min(288, right - left)}px`;
  const box = panel.getBoundingClientRect();
  const x = Math.max(left, Math.min(anchor.right - box.width, right - box.width));
  const y = upwards ? anchor.top - box.height - 4 : anchor.bottom + 4;
  panel.style.left = `${x - box.left + (parseFloat(panel.style.left) || 0)}px`;
  panel.style.top = `${y - box.top + (parseFloat(panel.style.top) || 0)}px`;
}

async function show(last = false) {
  if (props.disabled) return;
  if (!nativePopover) portal.value = trigger.value.closest('.el-dialog, [role="dialog"]') || 'body';
  openedOnce.value = true;
  open.value = true;
  await nextTick();
  if (!open.value || !menu.value) return;
  if (nativePopover) menu.value.showPopover();
  place();
  (enabledItems().at(last ? -1 : 0) || menu.value).focus({ preventScroll: true });
}

function close(restore = false) {
  if (!open.value) return;
  open.value = false;
  if (nativePopover) menu.value?.hidePopover();
  if (restore) trigger.value?.focus({ preventScroll: true });
}

function activate(event) {
  const item = event.target.closest(controls);
  if (!item) return;
  if (item.matches(disabledControl) || item.control?.disabled) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (item.type !== 'file' && item.control?.type !== 'file') close(true);
}

function finishFileChoice(event) {
  if (event.target.type === 'file') close(true);
}

function navigate(event) {
  if (event.key === 'Tab') { close(true); return; }
  if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
  if (event.target.tagName === 'LABEL' && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = enabledItems();
  if (!items.length) return;
  const index = items.indexOf(document.activeElement);
  if (event.key === 'Home') items[0].focus();
  else if (event.key === 'End') items.at(-1).focus();
  else items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
}

watch(open, (visible, _, onCleanup) => {
  if (!visible) return;
  function outside(event) {
    if (!menu.value?.contains(event.target) && !trigger.value?.contains(event.target)) close();
  }
  function scroll(event) {
    if (!menu.value?.contains(event.target)) place();
  }
  const observer = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) close(); });
  observer.observe(trigger.value);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside, true);
  document.addEventListener('scroll', scroll, true);
  window.addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  onCleanup(() => {
    observer.disconnect();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('focusin', outside, true);
    document.removeEventListener('scroll', scroll, true);
    window.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('scroll', place);
  });
});

onUpdated(() => {
  if (!open.value) return;
  if (!trigger.value || props.disabled) close();
  else if (menu.value) { enabledItems(); place(); }
});
</script>

<style scoped>
.row-action-trigger {
  display: inline-flex;
  flex: none;
  justify-self: end;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: var(--app-touch-size, 28px);
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--control-radius, 6px);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
}
.row-action-trigger svg { flex: none; color: var(--muted); }
.row-action-trigger:disabled { opacity: .55; cursor: default; }
.row-action-trigger:not(:disabled):hover, .row-action-trigger[aria-expanded="true"] { border-color: var(--primary); color: var(--primary-ink, var(--primary)); }
.row-action-trigger:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.row-action-menu {
  position: fixed;
  inset: 0 auto auto 0;
  z-index: 12000;
  box-sizing: border-box;
  width: max-content;
  min-width: min(144px, calc(100vw - 16px));
  max-width: calc(100vw - 16px);
  margin: 0;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: var(--control-radius, 8px);
  background: var(--skin-solid, var(--surface));
  color: var(--text);
  box-shadow: 0 4px 16px rgb(20 30 40 / .14);
  transition-property: none;
  overflow: auto;
  overscroll-behavior: contain;
  text-align: start;
  font: inherit;
  font-size: 13px;
}
.row-action-menu :deep(:is(button, a[href], label)) {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--app-touch-size, 32px);
  height: auto;
  margin: 0;
  padding: 6px 10px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--row-action-color, var(--text));
  box-shadow: none;
  font: inherit;
  line-height: 1.5;
  text-align: start;
  text-decoration: none;
  white-space: normal;
  cursor: pointer;
}
.row-action-menu :deep(:is(.danger, .is-danger, .el-button--danger)) { --row-action-color: var(--danger); }
.row-action-menu :deep(:is(.warning, .el-button--warning)) { --row-action-color: var(--amber); }
.row-action-menu :deep(:is(.success, .el-button--success)) { --row-action-color: var(--green); }
.row-action-menu :deep(:is(.primary, .el-button--primary, .is-primary)) { --row-action-color: var(--primary-ink, var(--primary)); }
.row-action-menu :deep(:is(button, a, label):not(:disabled, [aria-disabled="true"], .is-loading):is(:hover, :focus-visible)) { background: var(--primary-soft); }
.row-action-menu :deep(:focus-visible) { outline: 2px solid var(--primary); outline-offset: -2px; }
.row-action-menu :deep(:is(:disabled, [aria-disabled="true"], .is-loading)) { opacity: .52; cursor: default; }
.row-action-menu :deep(small) { display: block; padding: 4px 10px; color: var(--muted); white-space: normal; }
</style>
