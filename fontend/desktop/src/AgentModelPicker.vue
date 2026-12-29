<template>
  <div class="composer-menu model-picker" data-agent-menu="model" @keydown="navigate">
    <button id="agent-composer-model" ref="trigger" type="button" class="composer-control model-trigger"
      :title="title" :aria-label="'选择模型，' + title" :aria-expanded="open" aria-haspopup="menu"
      :aria-controls="open ? 'composer-model-options' : undefined" :disabled="disabled" @click="toggle">
      <small v-if="model" class="source" :class="{ school: source === 'school' }">{{ source === 'school' ? '学校' : '个人' }}</small>
      <span>{{ displayName(model) || '选择模型' }}</span>
      <small v-if="levels.length" class="intensity">{{ labels[effort] || '默认' }}</small>
      <ChevronDown :size="14" aria-hidden="true" />
    </button>
    <div v-if="open" ref="panel" class="model-panel" :popover="canPopover ? 'auto' : undefined"
      :class="{ compact }" @toggle="onToggle">
      <section v-show="!compact || !preview" class="picker-card models">
        <header>
          <template v-if="profiles.length">
            <Search :size="15" aria-hidden="true" />
            <input ref="search" v-model="query" type="search" placeholder="搜索或输入模型名称" aria-label="搜索或输入模型名称"
              maxlength="160" autocomplete="off" spellcheck="false" @input="manual = false; previewKey = ''" @focus="previewKey = ''">
            <button v-if="query.trim()" type="button" class="icon" :aria-pressed="manual"
              aria-label="手动指定个人模型" title="手动指定个人模型" @click="manual = !manual; previewKey = ''">
              <PenLine :size="14" aria-hidden="true" />
            </button>
            <button type="button" class="icon" aria-label="刷新个人模型列表" title="刷新个人模型列表"
              :disabled="loading" @click="discover(true)"><RefreshCw :size="14" aria-hidden="true" /></button>
          </template>
          <strong v-else>选择模型</strong>
          <button type="button" class="icon" aria-label="模型设置" title="模型设置" @click="$emit('settings')">
            <Settings2 :size="16" aria-hidden="true" />
          </button>
        </header>
        <div id="composer-model-options" ref="list" class="model-list" role="menu" aria-label="选择模型" @scroll="onListScroll">
          <div v-for="row in rows" :key="row.key" class="model-row" :class="{ previewed: previewKey === row.key }"
            @pointerenter="enter($event, row)" @pointerleave="clearHover"
            @click.capture="ignoreSwipeClick" @pointerdown="startSwipe($event, row)" @pointerup="endSwipe($event, row)" @pointercancel="swipe = null">
            <button type="button" class="model-choice" role="menuitemradio" :aria-checked="row.current" :title="row.title"
              :aria-label="row.title" tabindex="-1" @click="choose(row)" @keydown.right.prevent.stop="showLevels(row, true)">
              <Check class="tick" :size="15" aria-hidden="true" />
              <span class="model-name">
                <span>{{ row.manual ? '使用 ' + row.model : displayName(row.model) }}</span>
                <small v-if="row.provider">{{ row.provider }}</small>
              </span>
              <small class="source" :class="{ school: row.source === 'school' }">{{ row.source === 'school' ? '学校' : '个人' }}</small>
            </button>
            <button v-if="row.levels?.length" type="button" class="intensity-trigger" tabindex="-1" role="menuitem"
              :aria-label="row.model + ' 的思考强度'" title="思考强度" aria-haspopup="menu" :aria-expanded="previewKey === row.key"
              :aria-controls="previewKey === row.key ? 'model-efforts' : undefined" @click="showLevels(row, true)">
              <ChevronRight :size="15" aria-hidden="true" />
            </button>
            <span v-else class="no-effort" aria-hidden="true"></span>
          </div>
          <p v-if="!rows.length" class="empty">{{ query ? '没有匹配的模型，请检查名称和长度' : '暂无可用模型，请打开模型设置' }}</p>
        </div>
        <footer v-if="loading || failures.length" role="status">
          <span v-if="loading">正在获取个人模型…</span>
          <span v-else>{{ failures.join('、') }} 未返回列表，可输入模型名称。</span>
        </footer>
      </section>
      <section v-if="preview" id="model-efforts" ref="efforts" class="picker-card efforts" role="menu"
        :aria-label="preview.model + ' 的思考强度'" @pointerenter="clearHover">
        <header>
          <button v-if="compact" type="button" class="icon" aria-label="返回模型列表" @click="back"><ChevronLeft :size="16" /></button>
          <strong>思考强度</strong>
        </header>
        <div class="effort-name" :title="preview.title">{{ displayName(preview.model) }}</div>
        <button v-for="level in ['', ...preview.levels]" :key="level" type="button" class="effort-option"
          role="menuitemradio" :aria-checked="level === (preview.current ? effort : '')" tabindex="-1" @click="choose(preview, level)">
          <Check class="tick" :size="15" aria-hidden="true" />
          {{ level ? labels[level] : '模型默认' }}
        </button>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { Check, ChevronDown, ChevronLeft, ChevronRight, PenLine, RefreshCw, Search, Settings2 } from '@lucide/vue';

const props = defineProps({
  open: Boolean, disabled: Boolean, school: Object, profiles: Array, source: String, model: String,
  levels: Array, effort: String, labels: Object, request: Function
});
const emit = defineEmits(['choose', 'close', 'toggle', 'settings']);
const trigger = ref(null), panel = ref(null), list = ref(null), efforts = ref(null), search = ref(null);
const query = ref(''), previewKey = ref(''), compact = ref(false), manual = ref(false);
const canPopover = 'showPopover' in HTMLElement.prototype;
const catalogs = reactive(new Map());
const loading = computed(() => [...catalogs.values()].some(c => c.loading));
const failures = computed(() => props.profiles.filter(p => catalogs.get(p.id)?.failed).map(p => p.name || '个人提供方'));
const displayName = name => name?.replace(/^\/?mnt\/models\//i, '');
const title = computed(() => {
  if (!props.model) return '尚未选择';
  const source = props.source === 'school' ? '学校' : '个人 · ' + (props.profiles.find(p => p.id === props.source)?.name || '个人提供方');
  return [props.model, source, props.levels.length ? '思考强度 ' + (props.labels[props.effort] || '模型默认') : ''].filter(Boolean).join('，');
});

const rows = computed(() => {
  const filter = query.value.trim(), key = filter.toLowerCase(), result = [];
  function add(source, model, levels, provider = '', typed = false) {
    if (!model) return;
    const current = source === props.source && model === props.model;
    const title = model + '，' + (source === 'school' ? '学校' : '个人 · ' + provider);
    if (key && !title.toLowerCase().includes(key)) return;
    result.push({ source, model, provider, title, current, manual: typed, key: JSON.stringify([source, model]),
      levels: current ? props.levels : levels?.filter(level => Object.hasOwn(props.labels, level)) });
  }
  if (props.school.enabled) add('school', props.school.model, props.school.reasoning_levels);
  for (const profile of props.profiles) {
    const seen = new Set(), provider = profile.name || '个人提供方';
    function append(id, levels) {
      if (!id || seen.has(id)) return;
      seen.add(id);
      add(profile.id, id, levels, provider);
    }
    append(profile.model, profile.reasoning_levels);
    if (props.source === profile.id) append(props.model, props.levels);
    for (const item of catalogs.get(profile.id)?.items || []) append(item.id, item.reasoning_levels);
  }
  if (filter && (manual.value || !result.length)) {
    if (new TextEncoder().encode(filter).length > 160) return [];
    const known = result.splice(0);
    for (const profile of props.profiles) {
      const levels = known.find(row => row.source === profile.id && row.model === filter)?.levels;
      add(profile.id, filter, levels, profile.name || '个人提供方', true);
    }
  }
  return result;
});
const preview = computed(() => rows.value.find(row => row.key === previewKey.value && row.levels?.length));
const profileKey = computed(() => JSON.stringify(props.profiles.map(p => [p.id, p.revision])));
watch(profileKey, () => {
  for (const [id, catalog] of catalogs) {
    if (!props.profiles.some(p => p.id === id && p.revision === catalog.revision)) catalogs.delete(id);
  }
  previewKey.value = '';
  if (props.open) discover();
});
function discover(refresh = false) {
  for (const profile of props.profiles) {
    const old = catalogs.get(profile.id);
    if (old && (!refresh || old.loading)) continue;
    const catalog = reactive({ revision: profile.revision, items: old?.items || [], loading: true, failed: false });
    catalogs.set(profile.id, catalog);
    props.request('models', { profile_id: profile.id }, 'chat-models-' + profile.id).then(value => {
      if (!value) { catalog.failed = true; return; }
      if (value.models?.length) catalog.items = value.models;
      else catalog.failed = true;
    }).catch(() => { catalog.failed = true; }).finally(() => { catalog.loading = false; });
  }
}

let hoverTimer, swipe = null, swiped = false, focusOnOpen = '';
function clearHover() { clearTimeout(hoverTimer); }
function onListScroll() {
  clearHover();
  if (!efforts.value?.contains(document.activeElement)) previewKey.value = '';
}
function enter(event, row) {
  clearHover();
  if (compact.value || event.pointerType !== 'mouse') return;
  hoverTimer = setTimeout(() => showLevels(row), 130);
}
function startSwipe(event, row) {
  swiped = false;
  swipe = event.pointerType === 'touch' && row.levels?.length ? { x: event.clientX, y: event.clientY } : null;
}
function endSwipe(event, row) {
  if (!swipe) return;
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
  swipe = null;
  if (dx > 36 && dx > Math.abs(dy) * 1.5) {
    event.preventDefault();
    swiped = true;
    showLevels(row, true);
  }
}
function ignoreSwipeClick(event) {
  if (swiped && event.detail) event.stopPropagation();
  swiped = false;
}
function showLevels(row, focus = false) {
  clearHover();
  previewKey.value = row.levels?.length ? row.key : '';
  if (!previewKey.value) return;
  nextTick(() => {
    if (!efforts.value) return;
    if (!compact.value) {
      const choice = list.value.children[rows.value.indexOf(preview.value)];
      const gap = panel.value.getBoundingClientRect().bottom - choice.getBoundingClientRect().top;
      efforts.value.style.bottom = Math.max(0, gap - efforts.value.offsetHeight + 6) + 'px';
    }
    if (focus) efforts.value.querySelector('[aria-checked="true"]')?.focus();
  });
}
function choose(row, effort) {
  if (props.disabled || !row || (compact.value && preview.value && effort === undefined)) return;
  emit('choose', row, effort);
}
function back() {
  const index = rows.value.indexOf(preview.value);
  previewKey.value = '';
  nextTick(() => list.value?.querySelectorAll('.model-choice')[index]?.focus());
}
function position() {
  if (!panel.value) return;
  const rect = trigger.value.getBoundingClientRect();
  compact.value = window.innerWidth < 550;
  const width = Math.min(344, window.innerWidth - 24);
  const left = Math.min(rect.right - width, window.innerWidth - width - (compact.value ? 12 : 190));
  panel.value.style.setProperty('--picker-x', Math.max(12, left) + 'px');
  panel.value.style.setProperty('--picker-y', Math.max(12, window.innerHeight - rect.top + 8) + 'px');
  panel.value.style.setProperty('--picker-height', Math.max(128, rect.top - 22) + 'px');
}
function toggle(event) {
  focusOnOpen = event.detail === 0 ? 'first' : '';
  emit('toggle');
}
function onToggle(event) {
  if (event.newState === 'closed' && props.open) emit('close', document.activeElement === document.body);
}
watch(() => props.open, async open => {
  clearHover();
  manual.value = false;
  previewKey.value = query.value = '';
  if (!open) { window.removeEventListener('resize', position); return; }
  discover();
  await nextTick();
  if (!panel.value) return;
  if (canPopover) panel.value.showPopover({ source: trigger.value });
  position();
  window.addEventListener('resize', position);
  if (focusOnOpen) focusRow(focusOnOpen);
  else trigger.value.focus({ preventScroll: true });
  focusOnOpen = '';
});
onBeforeUnmount(() => { clearHover(); window.removeEventListener('resize', position); });
function focusRow(where) {
  const items = list.value?.querySelectorAll('.model-choice');
  if (items?.length) items[where === 'last' ? items.length - 1 : 0].focus();
  else search.value?.focus();
}
function navigate(event) {
  if (event.isComposing || event.keyCode === 229) return;
  const key = event.key;
  const sub = efforts.value?.contains(event.target);
  if (event.target === trigger.value && ['ArrowDown', 'ArrowUp'].includes(key)) {
    event.preventDefault();
    const where = key === 'ArrowDown' ? 'first' : 'last';
    if (props.open) focusRow(where);
    else { focusOnOpen = where; emit('toggle'); }
    return;
  }
  if (!props.open) return;
  if (key === 'Escape' || (key === 'ArrowLeft' && sub)) {
    event.preventDefault(); event.stopPropagation();
    if (sub || (compact.value && preview.value)) back();
    else emit('close', true);
    return;
  }
  if (event.target === search.value) {
    if (key === 'Enter') {
      event.preventDefault();
      if (rows.value.length === 1) choose(rows.value[0]);
      else focusRow('first');
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault(); focusRow(key === 'ArrowUp' ? 'last' : 'first');
    }
    return;
  }
  if (!sub && (key === '/' || ((event.ctrlKey || event.metaKey) && key === 'f')) && search.value) {
    event.preventDefault(); search.value.focus(); return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
  const items = [...(sub ? efforts.value : list.value).querySelectorAll('[role="menuitemradio"]')];
  if (!items.length) return;
  event.preventDefault();
  const index = items.indexOf(event.target);
  const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1 :
    (index + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
  items[next].focus();
  if (!sub) previewKey.value = '';
}
</script>

<style scoped>
.model-trigger { anchor-name: --agent-model; }
.model-trigger > span { max-width: 23ch; }
.source {
  flex: none;
  padding: 2px 5px;
  font-size: 11px;
  line-height: 1.4;
  border-radius: 5px;
  background: var(--sidebar);
  color: var(--muted);
}
.source.school {
  color: var(--focus);
  background: var(--soft);
  background: color-mix(in srgb, var(--focus) 10%, var(--surface));
}
.intensity { flex: none; color: var(--muted); font-size: 11px; }
.model-panel {
  --panel-width: min(344px, 100vw - 24px);
  --reserve: 190px;
  position: fixed;
  inset: auto;
  bottom: var(--picker-y);
  left: var(--picker-x);
  width: var(--panel-width);
  max-width: none;
  max-height: none;
  z-index: 9;
  overflow: visible;
  margin: 0;
  padding: 0;
  color: inherit;
  font-size: 13px;
  background: transparent;
  border: 0;
}
.model-panel.compact { --reserve: 12px; }
@supports (position-area: block-end) and (bottom: anchor(top)) {
  .model-panel {
    position-anchor: --agent-model;
    bottom: calc(anchor(top) + 8px);
    left: clamp(12px, anchor(right) - var(--panel-width), 100vw - var(--panel-width) - var(--reserve));
  }
}
.picker-card {
  padding: 6px;
  max-height: min(420px, var(--picker-height));
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: 0 8px 26px #12192320, 0 2px 5px #1219230b;
  overscroll-behavior: contain;
}
.models { display: flex; flex-direction: column; }
.picker-card header {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 1px 2px 6px 8px;
  margin-bottom: 4px;
  min-height: 36px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
}
.picker-card header > strong { font-weight: 550; flex: 1; color: var(--primary); }
.model-panel button {
  display: flex;
  align-items: center;
  border: 0;
  padding: 0;
  background: transparent;
  font-size: 13px;
  min-height: 32px;
  outline-offset: -2px;
}
.model-panel button.icon { justify-content: center; width: 30px; min-height: 30px; }
.model-panel button.icon[aria-pressed="true"] { color: var(--focus); background: var(--soft); }
.model-panel input {
  margin: 0;
  min-width: 0;
  flex: 1;
  padding: 4px;
  background: transparent;
  border: 0;
  color: var(--primary);
  font-size: inherit;
  border-radius: 5px;
  outline-offset: 0;
}
.model-panel input::placeholder { color: var(--muted); }
.model-list { overflow: auto; overscroll-behavior: contain; }
.model-row { display: flex; align-items: stretch; border-radius: 9px; touch-action: pan-y; }
.model-row.previewed, .model-row:hover, .model-row:focus-within { background: var(--sidebar); }
.model-panel .model-choice { flex: 1; min-width: 0; padding: 7px; gap: 8px; text-align: left; }
.model-name { display: flex; flex-direction: column; flex: 1; min-width: 0; gap: 2px; }
.model-name > *, .effort-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.model-name small, .effort-name { color: var(--muted); font-size: 11px; }
.tick { flex: none; visibility: hidden; color: var(--focus); }
[aria-checked="true"] .tick { visibility: visible; }
[aria-checked="true"] .model-name > span { font-weight: 550; }
.model-panel .intensity-trigger, .no-effort { width: 32px; justify-content: center; color: var(--muted); }
.model-panel .model-choice:hover:not(:disabled) { background: transparent; }
.model-panel button:is(.icon, .intensity-trigger, .effort-option):hover:not(:disabled) { background: var(--soft); }
.model-panel footer, .empty { font-size: 12px; padding: 8px; color: var(--muted); overflow-wrap: anywhere; }
.model-panel footer { margin-top: 4px; border-top: 1px solid var(--border); overflow: auto; max-height: 62px; }
.efforts { position: absolute; left: calc(100% + 6px); bottom: 0; width: 170px; overflow: auto; }
.compact .efforts { position: static; width: 100%; }
.effort-name { margin: 8px; }
.model-panel .effort-option { gap: 8px; width: 100%; padding: 5px 7px; }
@media (max-width: 720px) {
  .model-picker { max-width: 100%; }
  .model-trigger > span { max-width: 30vw; }
}
@media (pointer: coarse) {
  .model-panel .intensity-trigger, .no-effort { width: 44px; }
  .model-panel .model-choice, .model-panel .effort-option { min-height: 44px; }
}
</style>
