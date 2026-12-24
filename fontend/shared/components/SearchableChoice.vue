<script setup>
import { computed, nextTick, ref, shallowRef, useId, watch, watchEffect } from 'vue';
import { Check, ChevronDown } from '@lucide/vue';

const props = defineProps({
  id: String, label: { type: String, required: true }, modelValue: [String, Number], selectedLabel: String,
  options: { type: Array, default: () => [] }, placeholder: { type: String, default: '输入关键词搜索或选择' },
  disabled: Boolean, required: Boolean, loading: Boolean, error: String, validationErrorId: String, hasMore: Boolean, filterable: Boolean,
  emptyText: { type: String, default: '没有匹配的选项' }, moreText: { type: String, default: '加载更多' },
});
const emit = defineEmits(['update:modelValue', 'search', 'more', 'retry', 'close']);
const uid = useId(), listId = uid + '-options';
const input = ref(null), panel = ref(null), list = ref(null), portal = shallowRef('body');
const open = ref(false), query = ref(''), active = ref(null), append = ref(false), invalid = ref(false);
const hasValue = computed(() => props.modelValue != null && props.modelValue !== '');
const valueLabel = computed(() => hasValue.value ? props.selectedLabel || props.options.find(o => o.value === props.modelValue)?.label || String(props.modelValue) : '');
const rows = computed(() => {
  if (props.loading && !append.value) return [];
  const term = props.filterable ? query.value.trim().toLowerCase() : '';
  return term ? props.options.filter(row => [row.label, row.detail].some(text => String(text || '').toLowerCase().includes(term))) : props.options;
});
const activeIndex = computed(() => rows.value.findIndex(o => o.value === active.value && !o.disabled));
const nativePopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

function search(term) {
  query.value = term;
  active.value = null;
  append.value = false;
  if (list.value) list.value.scrollTop = 0;
  emit('search', term);
}
function show(term = '') {
  if (open.value || props.disabled) return;
  if (!nativePopover) portal.value = input.value.closest('dialog[open]') || 'body';
  open.value = true;
  search(term);
}
function close() {
  if (!open.value) return;
  open.value = false;
  emit('close');
}
const text = computed({
  get: () => open.value ? query.value : valueLabel.value,
  set: term => open.value ? search(term) : show(term),
});
function choose(option, event) {
  if (props.disabled || option?.disabled) return;
  input.value.focus({ preventScroll: true });
  emit('update:modelValue', option?.value ?? '');
  close();
  if (event.pointerType === 'touch') input.value.blur();
}
function requestPage() {
  if (props.loading) return;
  append.value = props.options.length > 0;
  input.value.focus({ preventScroll: true });
  emit(props.error ? 'retry' : 'more');
}
watch(() => props.options.length, (count, previous) => {
  if (!append.value || !list.value || count <= previous) return;
  const firstNew = list.value.children[previous];
  if (firstNew) list.value.scrollTop += firstNew.getBoundingClientRect().top - list.value.getBoundingClientRect().top;
  append.value = false;
}, { flush: 'post' });
function navigate(event) {
  if (event.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
  if (event.key === 'Escape' && open.value) {
    event.preventDefault(); event.stopPropagation();
    input.value.focus({ preventScroll: true }); close(); return;
  }
  if (event.target !== input.value) return;
  const key = event.key;
  if (key === 'Enter') {
    event.preventDefault();
    if (!open.value) show();
    else if (activeIndex.value >= 0) choose(rows.value[activeIndex.value], event);
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(key) && !(activeIndex.value >= 0 && ['Home', 'End'].includes(key))) return;
  event.preventDefault();
  if (!open.value) { show(); return; }
  const enabled = rows.value.filter(o => !o.disabled);
  if (!enabled.length) return;
  const at = enabled.findIndex(o => o.value === active.value);
  const next = key === 'Home' ? 0 : key === 'End' ? enabled.length - 1 : key === 'ArrowDown' ? (at + 1) % enabled.length : at <= 0 ? enabled.length - 1 : at - 1;
  active.value = enabled[next].value;
  nextTick(() => document.getElementById(listId + '-' + activeIndex.value)?.scrollIntoView({ block: 'nearest' }));
}
function place() {
  if (!panel.value || !input.value) return;
  const box = input.value.getBoundingClientRect(), viewport = window.visualViewport;
  const left = (viewport?.offsetLeft || 0) + 8, top = (viewport?.offsetTop || 0) + 8;
  const right = left + (viewport?.width || document.documentElement.clientWidth) - 16;
  const bottom = top + (viewport?.height || window.innerHeight) - 16;
  const below = bottom - box.bottom - 4, above = box.top - top - 4;
  const up = below < 220 && above > below;
  const width = Math.min(right - left, Math.max(box.width, 300));
  const style = {
    width: width + 'px', maxHeight: Math.max(0, Math.min(360, up ? above : below)) + 'px',
    left: Math.max(left, Math.min(box.left, right - width)) + 'px', top: (up ? box.top - 4 : box.bottom + 4) + 'px',
    transform: up ? 'translateY(-100%)' : 'none',
  };
  for (const [key, value] of Object.entries(style)) if (panel.value.style[key] !== value) panel.value.style[key] = value;
}

watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  if (nativePopover) panel.value.showPopover();
  place();
  let frame;
  const followAnchor = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; place(); });
  };
  const observer = new ResizeObserver(followAnchor);
  observer.observe(input.value);
  window.addEventListener('scroll', followAnchor, true);
  window.addEventListener('resize', followAnchor);
  window.visualViewport?.addEventListener('scroll', followAnchor);
  window.visualViewport?.addEventListener('resize', followAnchor);
  document.addEventListener('transitionend', followAnchor, true);
  const outside = event => { if (event.target !== input.value && !panel.value?.contains(event.target)) close(); };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside, true);
  cleanup(() => {
    observer.disconnect();
    window.removeEventListener('scroll', followAnchor, true);
    window.removeEventListener('resize', followAnchor);
    window.visualViewport?.removeEventListener('scroll', followAnchor);
    window.visualViewport?.removeEventListener('resize', followAnchor);
    document.removeEventListener('transitionend', followAnchor, true);
    cancelAnimationFrame(frame);
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('focusin', outside, true);
  });
}, { flush: 'post' });
watch(() => props.disabled, value => { if (value) close(); });
watchEffect(() => input.value?.setCustomValidity(props.required && !props.disabled && !hasValue.value ? '请选择' + props.label : ''));
defineExpose({ close });
</script>

<template>
  <div class="search-choice">
    <input :id="id || uid" ref="input" v-model="text" class="search-choice-input" type="text" role="combobox"
      aria-autocomplete="list" aria-haspopup="listbox" :aria-label="label" :aria-expanded="open" :aria-controls="open ? listId : undefined"
      :aria-activedescendant="open && activeIndex >= 0 ? listId + '-' + activeIndex : undefined"
      :aria-required="required" :aria-invalid="Boolean(validationErrorId) || (invalid && required && !hasValue && !disabled) || undefined"
      :aria-describedby="validationErrorId"
      :required="required && !hasValue" :disabled="disabled" :title="valueLabel || undefined"
      :placeholder="open && valueLabel ? valueLabel : placeholder" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
      @focus="show()" @click="show()" @beforeinput="!open && $event.target.select()" @keydown="navigate" @invalid="invalid = true">
    <ChevronDown :size="16" class="search-choice-chevron" aria-hidden="true" />
    <Teleport :to="portal" :disabled="nativePopover">
      <div v-if="open" ref="panel" class="search-choice-popup" :popover="nativePopover ? 'manual' : undefined" @keydown="navigate">
        <div :id="listId" ref="list" class="search-choice-options" role="listbox" :aria-label="label" :aria-busy="loading">
          <div v-for="(option, index) in rows" :id="listId + '-' + index" :key="option.value" role="option" class="search-choice-option"
            :class="{ 'is-active': activeIndex === index }" :aria-selected="option.value === modelValue" :aria-disabled="!!option.disabled"
            @mousedown.prevent @click="choose(option, $event)">
            <span><strong>{{ option.label }}</strong><small v-if="option.detail">{{ option.detail }}</small><small v-if="option.reason" class="search-choice-reason">{{ option.reason }}</small></span>
            <Check v-if="option.value === modelValue" :size="16" aria-hidden="true" />
          </div>
        </div>
        <p v-if="loading" class="search-choice-status" role="status">{{ append ? '正在加载更多…' : '正在查询…' }}</p>
        <p v-else-if="error" class="search-choice-status is-error" role="alert">{{ error }}</p>
        <p v-else-if="!rows.length" class="search-choice-status" role="status">{{ emptyText }}</p>
        <div v-if="hasValue || hasMore || error" class="search-choice-actions">
          <button v-if="hasMore || error" type="button" :disabled="loading" @mousedown.prevent @click="requestPage">{{ error ? '重新查询' : moreText }}</button>
          <button v-if="hasValue" type="button" @mousedown.prevent @click="choose(null, $event)">清除选择</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.search-choice, .search-choice-popup {
  --choice-line: var(--app-line, var(--line, #cbd4de));
  --choice-paper: var(--app-surface, var(--surface, #fff));
  --choice-ink: var(--app-text, var(--text, #202b3a));
  --choice-muted: var(--app-text-secondary, var(--muted, #627083));
  --choice-accent: var(--social-project-accent, var(--primary, #165dff));
  --choice-radius: var(--control-radius, var(--app-radius-sm, 8px));
}
.search-choice { position: relative; min-width: 0; }
.search-choice > .search-choice-input {
  display: block; box-sizing: border-box; width: 100%; min-width: 0; min-height: var(--social-project-control-height, 36px); margin: 0;
  padding: 6px 34px 6px 10px; border: 1px solid var(--choice-line); border-radius: var(--choice-radius);
  background: var(--choice-paper); color: var(--choice-ink); font: inherit; line-height: 1.4; text-overflow: ellipsis;
}
.search-choice-input::placeholder { color: var(--choice-muted); opacity: 1; }
.search-choice > .search-choice-input:focus { outline: 2px solid color-mix(in srgb, var(--choice-accent) 22%, transparent); outline-offset: 1px; border-color: var(--choice-accent); }
.search-choice > .search-choice-input[aria-invalid="true"] { border-color: var(--course-error, var(--danger, var(--app-danger, #ad3347))); }
.search-choice > .search-choice-input:disabled { color: var(--choice-muted); background: var(--app-surface-muted, var(--surface-2, var(--choice-paper))); cursor: not-allowed; opacity: 1; }
.search-choice-chevron { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: var(--choice-muted); pointer-events: none; }
.search-choice-input[aria-expanded=true] + .search-choice-chevron { transform: translateY(-50%) rotate(180deg); }
.search-choice-popup { position: fixed; inset: 0 auto auto 0; z-index: 12000; display: flex; flex-direction: column; overflow: auto;
  box-sizing: border-box; margin: 0; padding: 0; border: 1px solid var(--choice-line); border-radius: var(--choice-radius);
  background: var(--choice-paper); color: var(--choice-ink); box-shadow: 0 6px 20px rgb(15 23 42 / .16); font-size: 14px; line-height: 1.45; text-align: start; }
.search-choice-options { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; }
.search-choice-option { box-sizing: border-box; display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; padding: 7px 10px; cursor: pointer; }
.search-choice-option + .search-choice-option, .search-choice-actions { border-top: 1px solid var(--choice-line); }
.search-choice-option > span { display: grid; min-width: 0; overflow-wrap: anywhere; }
.search-choice-option strong { font-weight: 500; }
.search-choice-option small { color: var(--choice-muted); font-size: 12px; }
.search-choice-option svg { flex: none; color: var(--choice-accent); }
.search-choice-option[aria-selected=true] strong { color: var(--choice-accent); }
.search-choice-option.is-active, .search-choice-option[aria-disabled=false]:hover { background: color-mix(in srgb, var(--choice-accent) 9%, var(--choice-paper)); }
.search-choice-option[aria-disabled=true] { color: var(--choice-muted); cursor: not-allowed; }
.search-choice-option .search-choice-reason, .search-choice-status.is-error { color: var(--danger, var(--app-danger, #ad3347)); }
.search-choice-status { flex: none; margin: 0; padding: 10px; color: var(--choice-muted); font-size: 13px; overflow-wrap: anywhere; }
.search-choice-actions { flex: none; display: flex; flex-wrap: wrap; justify-content: space-between; padding: 0 5px; }
.search-choice-actions button { min-height: 34px; padding: 4px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--choice-accent); font: inherit; font-size: 13px; cursor: pointer; }
.search-choice-actions button:disabled { color: var(--choice-muted); cursor: wait; }
.search-choice-actions button:focus-visible { outline: 2px solid var(--choice-accent); outline-offset: -2px; }
@media (max-width: 640px), (pointer: coarse) {
  .search-choice > .search-choice-input, .search-choice-option, .search-choice-actions button { min-height: 44px; }
  .search-choice > .search-choice-input { font-size: 16px; }
}
</style>
