<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { ChevronDown, Search } from '@lucide/vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({ choices: Array, lockedId: Number, lockedName: String, planLead: Boolean, disabled: Boolean, mobile: Boolean, help: String });
const selected = defineModel({ type: Array, required: true });
const fieldId = useId();
const trigger = ref(null), popup = ref(null), searchInput = ref(null), list = ref(null);
const open = ref(false), search = ref(''), draft = ref([]), invalid = ref(false);
const ids = computed(() => props.mobile && open.value ? draft.value : selected.value);
const lead = computed(() => props.lockedId || ids.value[0]);
const byId = computed(() => new Map(props.choices.map(row => [row.id, row])));
const rowFor = id => byId.value.get(id) || { id, label: (id === props.lockedId && props.lockedName) || `原组织单位（编号 ${id}）` };
const summary = computed(() => selected.value.map(id => rowFor(id).label + (id === (props.lockedId || selected.value[0]) ? '（牵头）' : '')).join('、'));
const matches = computed(() => {
  const term = search.value.trim().toLowerCase();
  const rows = [
    ...(props.lockedId ? [rowFor(props.lockedId)] : []),
    ...ids.value.filter(id => id !== props.lockedId && !byId.value.has(id)).map(rowFor),
    ...props.choices.filter(row => row.id !== props.lockedId),
  ];
  return term ? rows.filter(row => [row.label, row.shortLabel, row.code, row.id].some(value => String(value ?? '').toLowerCase().includes(term))) : rows;
});
const showError = computed(() => !props.disabled && invalid.value && !selected.value.length);

async function expand() {
  if (props.disabled || open.value) return;
  search.value = '';
  if (props.mobile) draft.value = [...selected.value];
  open.value = true;
  await nextTick();
  if (!popup.value) return;
  if (props.mobile) popup.value.showModal();
  else searchInput.value.focus();
}
function close(restore = true) {
  if (!open.value) return;
  if (props.mobile) popup.value?.close();
  open.value = false;
  if (restore) trigger.value?.focus({ preventScroll: true });
}
function complete() {
  if (props.mobile) selected.value = draft.value;
  close();
}
function choose(id, checked) {
  const next = checked ? [...ids.value, id] : ids.value.filter(current => current !== id);
  if (props.mobile) draft.value = next;
  else selected.value = next;
}
function navigate(event) {
  if (event.isComposing) { event.stopPropagation(); return; }
  const key = event.key;
  if (key === 'Escape') {
    event.stopPropagation();
    event.preventDefault();
    close();
    return;
  }
  const inSearch = event.target === searchInput.value;
  const inList = list.value.contains(event.target);
  if (!inList && !inSearch) return;
  if (key === 'Enter' && inList) {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(key) && !(inSearch && key === 'Enter') && !(inList && ['Home', 'End'].includes(key))) return;
  event.preventDefault();
  const options = [...list.value.querySelectorAll('input:enabled')];
  if (!options.length) return;
  const at = options.indexOf(event.target);
  let index = key === 'ArrowUp' || key === 'End' ? options.length - 1 : 0;
  if (at >= 0 && key.startsWith('Arrow')) index = (at + (key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
  options[index].focus();
}
let dragY = null;
function beginDrag(event) {
  event.currentTarget.setPointerCapture(event.pointerId);
  dragY = event.clientY;
}
function endDrag(event) {
  if (dragY !== null && event.clientY - dragY >= 48) close();
  dragY = null;
}
watch(open, (visible, _, onCleanup) => {
  if (!visible) return;
  if (!props.mobile) {
    const outside = event => {
      if (!popup.value?.contains(event.target) && !trigger.value?.contains(event.target)) close(false);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    onCleanup(() => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    });
    return;
  }
  const viewport = window.visualViewport;
  if (!viewport) return;
  const fitKeyboard = () => {
    popup.value.style.setProperty('--organizer-viewport-height', viewport.height + 'px');
    popup.value.style.setProperty('--organizer-viewport-top', viewport.offsetTop + 'px');
  };
  fitKeyboard();
  viewport.addEventListener('resize', fitKeyboard);
  viewport.addEventListener('scroll', fitKeyboard);
  onCleanup(() => {
    viewport.removeEventListener('resize', fitKeyboard);
    viewport.removeEventListener('scroll', fitKeyboard);
  });
}, { flush: 'post' });
watch([() => props.disabled, () => props.lockedId], () => { invalid.value = false; close(false); });
</script>

<template>
  <div class="organizer-select">
    <label :id="fieldId + '-label'" :for="fieldId"><FormFieldLabel required>组织单位</FormFieldLabel></label>
    <div class="organizer-control">
      <button :id="fieldId" ref="trigger" type="button" class="organizer-trigger" :class="{ 'is-empty': !summary }"
        :aria-labelledby="fieldId + '-label ' + fieldId + '-value'" :aria-describedby="fieldId + '-help'" aria-haspopup="dialog"
        :aria-expanded="open" :aria-controls="open ? fieldId + '-options' : undefined" :aria-invalid="showError || undefined"
        :disabled="disabled" :title="summary || undefined" @click="open ? close() : expand()"
        @keydown.down.prevent="open ? searchInput.focus() : expand()" @keydown.esc="open && navigate($event)">
        <span :id="fieldId + '-value'" class="organizer-value">{{ disabled ? '请先选择所属计划' : summary || '选择组织单位，可多选' }}</span>
        <span v-if="selected.length && !disabled" class="organizer-count" aria-hidden="true">{{ selected.length }}</span>
        <ChevronDown :size="16" aria-hidden="true" />
      </button>
      <input class="organizer-validity" type="text" tabindex="-1" aria-hidden="true" required :disabled="disabled"
        :value="selected.length || ''" @invalid="invalid = true" @focus="trigger.focus()">
      <component :is="mobile ? 'dialog' : 'div'" v-if="open" :id="fieldId + '-options'" ref="popup" class="organizer-popup"
        :class="{ 'as-sheet': mobile }" role="dialog" :aria-modal="mobile || undefined" aria-label="选择组织单位"
        @mousedown="!mobile && !$event.target.closest('button, input') && $event.preventDefault()"
        @keydown="navigate" @cancel.stop.prevent="close()" @click.self="mobile && close()">
        <div class="organizer-panel">
          <header v-if="mobile" class="organizer-sheet-head">
            <div class="organizer-grip" aria-hidden="true" @pointerdown="beginDrag" @pointerup="endDrag" @pointercancel="dragY = null"><i /></div>
            <div><strong tabindex="-1" autofocus>选择组织单位</strong><button type="button" @click="close()">取消</button></div>
          </header>
          <div class="organizer-search">
            <div>
              <Search :size="16" aria-hidden="true" />
              <input ref="searchInput" v-model="search" type="text" aria-label="按学院名称或编号查找" autocomplete="off" placeholder="按学院名称或编号查找">
              <button v-if="search" type="button" aria-label="清空搜索" @click="search = ''; searchInput.focus()">清空</button>
            </div>
          </div>
          <div ref="list" class="organizer-results" role="group" aria-label="组织单位选项">
            <label v-for="row in matches" :key="row.id" class="organizer-option" :class="{ 'is-locked': row.id === lockedId }">
              <input type="checkbox" :checked="ids.includes(row.id)" :disabled="row.id === lockedId" @change="choose(row.id, $event.target.checked)">
              <span class="organizer-number" :title="row.code ? '学院代码' : undefined">{{ row.code || '系统编号 ' + row.id }}</span>
              <span class="organizer-name">{{ row.label }}<small v-if="row.id === lockedId" class="organizer-lock">{{ planLead ? '计划指定牵头' : '项目牵头已固定' }} · 不可取消</small></span>
              <small v-if="lead && row.id !== lockedId" class="organizer-role">{{ row.id === lead ? '牵头' : '协办' }}</small>
            </label>
            <div v-if="!matches.length" class="organizer-empty" role="status">
              <strong>{{ search.trim() ? '未找到匹配的学院' : '当前没有可选的组织单位' }}</strong>
              <span v-if="search.trim()">换个学院名称或编号试试</span>
            </div>
          </div>
          <footer class="organizer-footer"><span aria-live="polite">已选 {{ ids.length }} 个单位</span><button type="button" @click="complete">完成</button></footer>
        </div>
      </component>
    </div>
    <small :id="fieldId + '-help'" class="organizer-help" :class="{ 'is-error': showError }" :role="showError ? 'alert' : undefined">{{ showError ? '请选择至少一个组织单位' : disabled ? '选择所属计划后可选择组织单位。' : help }}</small>
  </div>
</template>

<style scoped>
.organizer-select {
  --org-ink: var(--text, var(--app-text, #192431));
  --org-muted: var(--muted, var(--app-text-secondary, #526174));
  --org-surface: var(--surface, var(--app-surface, #fff));
  --org-subtle: var(--surface-2, var(--app-surface-muted, #f5f7fa));
  --org-line: var(--line, var(--app-line, #cbd4df));
  --org-accent: var(--social-project-accent, var(--primary, var(--app-primary, #165dff)));
  --org-selected: color-mix(in srgb, var(--org-accent) 8%, var(--org-surface));
  display: grid; align-content: start; gap: 4px; min-width: 0; font-size: 14px; line-height: 20px; color: var(--org-ink);
}
.organizer-control { position: relative; min-width: 0; }
.organizer-select button { font: inherit; cursor: pointer; }
.organizer-trigger {
  display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; height: var(--social-project-control-height, 36px);
  padding: 0 12px; border: 1px solid var(--org-line); border-radius: var(--control-radius, 8px); background: var(--org-surface); color: inherit; text-align: left;
}
.organizer-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.organizer-trigger svg, .organizer-trigger.is-empty { color: var(--org-muted); }
.organizer-trigger[aria-expanded=true] { border-color: var(--org-accent); }
.organizer-trigger[aria-expanded=true] svg { transform: rotate(180deg); }
.organizer-trigger:disabled { color: var(--org-muted); background: var(--org-subtle); cursor: not-allowed; }
.organizer-count, .organizer-lock { padding: 1px 6px; border-radius: 4px; color: var(--org-accent); background: var(--org-selected); font-size: 12px; font-weight: 600; }
.organizer-count, .organizer-number, .organizer-footer { font-variant-numeric: tabular-nums; }
.organizer-validity { position: absolute; inset: 50% auto auto 0; width: 1px; height: 1px; min-height: 0; padding: 0; border: 0; opacity: 0; pointer-events: none; }
.organizer-help { margin: 0; color: var(--org-muted); font-size: 12px; line-height: 1.5; }
.organizer-help.is-error { color: var(--danger, var(--app-danger, #b21b37)); }
.organizer-popup { position: absolute; inset: calc(100% + 4px) 0 auto; z-index: 5; }
.organizer-panel { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--org-line); border-radius: 10px; background: var(--org-surface); color: var(--org-ink); box-shadow: 0 8px 24px #12223620; }
.organizer-search, .organizer-footer { flex: none; padding: 8px 12px; background: var(--org-subtle); }
.organizer-search { border-bottom: 1px solid var(--org-line); }
.organizer-search > div { display: flex; align-items: center; gap: 8px; padding-inline: 8px 4px; border: 1px solid var(--org-line); border-radius: 6px; background: var(--org-surface); color: var(--org-muted); }
.organizer-search > div:focus-within { border-color: var(--org-accent); color: var(--org-accent); }
.organizer-search input { flex: 1; min-width: 0; height: 32px; margin: 0; padding: 0; border: 0; outline: 0; background: transparent; font: inherit; color: var(--org-ink); }
.organizer-select button:focus-visible, .organizer-option:has(input:focus-visible), .organizer-search > div:has(input:focus-visible) { outline: 2px solid var(--org-accent); outline-offset: 1px; }
.organizer-select .organizer-search input:focus-visible, .organizer-select .organizer-option input:focus-visible { outline: none; }
.organizer-search button, .organizer-sheet-head button { min-width: 40px; padding: 0 6px; border: 0; background: none; color: var(--org-accent); font-size: 13px; }
.organizer-results { max-height: 196px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.organizer-option { display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 36px; padding: 6px 12px; text-align: left; cursor: pointer; }
.organizer-option + .organizer-option { border-top: 1px solid var(--org-line); }
.organizer-option:has(input:focus-visible) { outline-offset: -2px; }
.organizer-option.is-locked { background: var(--org-selected); cursor: not-allowed; }
@media (hover:hover) { .organizer-option:not(.is-locked):hover { background: var(--org-subtle); } }
.organizer-option input { flex: none; width: 16px; height: 16px; min-height: 0; margin: 0; accent-color: var(--org-accent); }
.organizer-number, .organizer-role { flex: none; color: var(--org-muted); font-size: 12px; line-height: 1.5; }
.organizer-number { flex: 0 1 auto; max-width: 30%; overflow-wrap: anywhere; }
.organizer-name { flex: 1; min-width: 0; overflow-wrap: anywhere; line-height: 1.5; }
.organizer-lock { display: inline-block; max-width: 100%; margin-inline-start: 6px; font-weight: 500; }
.organizer-empty { display: grid; gap: 4px; padding: 24px 12px; text-align: center; }
.organizer-empty strong { font-size: 14px; font-weight: 500; }
.organizer-empty span { color: var(--org-muted); font-size: 12px; }
.organizer-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--org-line); font-size: 13px; }
.organizer-footer button { min-height: 32px; padding: 0 14px; border: 0; border-radius: 6px; background: var(--org-accent); color: var(--primary-contrast, #fff); font-weight: 600; }
.organizer-popup.as-sheet {
  position: fixed; inset: var(--organizer-viewport-top, 0) 0 auto; box-sizing: border-box; width: 100%; max-width: none;
  height: var(--organizer-viewport-height, 100dvh); max-height: none; margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
}
.organizer-popup.as-sheet[open] { display: flex; align-items: stretch; justify-content: flex-end; flex-direction: column; }
.organizer-popup.as-sheet::backdrop { background: rgb(15 23 42 / 45%); }
.as-sheet .organizer-panel { box-sizing: border-box; height: min(600px, 72dvh, 100%); border: 0; border-radius: 16px 16px 0 0; }
.organizer-sheet-head { flex: none; border-bottom: 1px solid var(--org-line); }
.organizer-grip { display: grid; place-items: center; height: 20px; touch-action: none; }
.organizer-grip i { width: 36px; height: 4px; border-radius: 4px; background: var(--org-line); }
.organizer-sheet-head > div:last-child { display: flex; align-items: center; justify-content: space-between; padding: 0 16px; }
.organizer-sheet-head strong { font-size: 16px; }
.organizer-sheet-head button, .as-sheet .organizer-search button { min-width: 44px; min-height: 44px; }
.as-sheet .organizer-search { padding: 8px 12px; }
.as-sheet .organizer-search input { height: 44px; font-size: 16px; }
.as-sheet .organizer-results { flex: 1; max-height: none; }
.as-sheet .organizer-option { min-height: 48px; padding: 8px 16px; }
.as-sheet .organizer-option input { width: 20px; height: 20px; }
.as-sheet .organizer-footer { padding: 12px 16px max(12px,env(safe-area-inset-bottom)); background: var(--org-surface); }
.as-sheet .organizer-footer button { min-height: 44px; padding: 0 24px; border-radius: 8px; }
</style>
