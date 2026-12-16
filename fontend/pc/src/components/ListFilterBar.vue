<template>
  <div ref="bar" class="list-filter-bar" :class="{ 'lf-compact': compact }">
    <div class="lf-main">
      <div v-if="searchable.length" class="lf-keyword">
        <label>
          <span>{{ searchLabel }}</span><ChevronDown :size="14" />
          <select v-model="target" aria-label="选择搜索范围">
            <option value="">全部字段</option>
            <option v-for="f in searchable" :key="f.field" :value="f.field">{{ f.label }}</option>
          </select>
        </label>
        <input v-model="text" type="search" maxlength="500" placeholder="输入关键词搜索" aria-label="搜索关键词" @keydown.enter.prevent="query()" />
      </div>
      <slot />
      <template v-for="f in pins" :key="f.field">
        <el-select-v2 v-if="f.native && f.type === 'dictionary'" class="lf-pin" :model-value="nativeValue(f)"
          :options="f.options" clearable filterable :placeholder="'请选择' + f.label" :aria-label="f.label"
          @update:model-value="v => setNative(f, v)" />
        <button v-else type="button" class="lf-pin" :class="{ active: byKey.has(f.field) }" @click="open($event.currentTarget, f.field)">
          <span>{{ f.label }}{{ byKey.has(f.field) ? ' ' + summary(byKey.get(f.field)) : '' }}</span><ChevronDown :size="14" />
        </button>
      </template>
      <div class="lf-actions">
        <el-button type="primary" :icon="Search" :loading="loading" @click="query()">查询</el-button>
        <el-button @click="reset">重置</el-button>
      </div>
    </div>
    <div v-if="fields.length > pins.length" ref="line" class="lf-line" :class="{ expanded }">
      <span class="lf-caption"><ListFilter :size="16" />附加条件</span>
      <span v-for="(r, index) in extras" :key="r.field" class="lf-chip" :class="{ tucked: !expanded && index >= limit }">
        <button type="button" :title="label(r) + ' ' + summary(r)" @click="open($event.currentTarget, r.field)">
          <span>{{ label(r) }}</span><strong>{{ summary(r) }}</strong>
        </button>
        <button type="button" :aria-label="'移除' + label(r)" @click="remove(r)"><X :size="14" /></button>
      </span>
      <button v-show="extras.length > limit" type="button" class="lf-more" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? '收起' : '另 ' + (extras.length - limit) + ' 项' }}<ChevronDown :size="14" />
      </button>
      <button type="button" class="lf-add" @click="open($event.currentTarget)">
        <Plus :size="16" />添加筛选
      </button>
      <button v-if="extras.length" class="lf-clear" title="清空附加条件" type="button" @click="clearExtras">清空</button>
    </div>
    <small v-if="loadFailed && !store.settings.value" role="alert">暂时无法读取学校筛选配置，正在使用自动识别的字段。</small>
    <FieldFilterPopover ref="popover" :fields="fields" :rules="rules" :rows="rows" :getters="getters" :pinned="pinKeys"
      @apply="apply" @remove="remove" />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ChevronDown, ListFilter, Plus, Search, X } from '@lucide/vue';
import { ElSelectV2 } from 'element-plus';
import { keywordRule, parseFilters, useTableFilters } from '../utils/tableFilters';
import FieldFilterPopover from './FieldFilterPopover.vue';

const props = defineProps({
  fields: Array, rows: Array, getters: Map, raw: String, values: { type: Object, default: () => ({}) },
  fixedCount: { type: Number, default: 0 }, extraSearch: { type: Array, default: () => [] }, compact: Boolean, loading: Boolean,
});
const emit = defineEmits(['apply', 'reset', 'native', 'prepare']);
const store = useTableFilters();
const loadFailed = ref(false);
const bar = ref(null);
const line = ref(null);
const popover = ref(null);
const width = ref(0);
const limit = ref(3);
const expanded = ref(false);
const text = ref('');
const target = ref('');
const parsed = computed(() => parseFilters(props.raw));
const search = computed(() => parsed.value.find(r => r.op === 'search'));
const searchable = computed(() => [...props.fields.filter(f => f.searchable), ...props.extraSearch]);
const searchLabel = computed(() => searchable.value.find(f => f.field === target.value)?.label || '全部字段');
const index = computed(() => new Map(props.fields.map(f => [f.field, f])));
const pins = computed(() => {
  const space = width.value - (props.compact ? 480 : 446) - props.fixedCount * 155;
  return props.fields.filter(f => f.placement === 'pin').slice(0, Math.max(0, Math.floor(space / 155)));
});
const pinKeys = computed(() => pins.value.map(f => f.field));
const rules = computed(() => {
  const list = parsed.value.filter(r => r.op !== 'search' && index.value.has(r.field));
  for (const f of props.fields) {
    if (!f.original || !nativeValue(f) || list.some(r => r.field === f.field)) continue;
    list.push({ field: f.field, op: f.type === 'dictionary' ? 'in' : 'contains', values: [nativeValue(f)], native: true });
  }
  return list;
});
const byKey = computed(() => new Map(rules.value.map(r => [r.field, r])));
const extras = computed(() => rules.value.filter(r => !pinKeys.value.includes(r.field)));
const label = r => index.value.get(r.field)?.label || r.field;

function nativeValue(f) {
  const value = props.values[f.field];
  return value == null || value === 'all' ? '' : String(value);
}
watch([search, () => props.values.keyword], ([rule, keyword]) => {
  text.value = rule?.values[0] ?? keyword ?? '';
  target.value = rule?.field || '';
}, { immediate: true });
watch(store.settings, current => {
  if (!current || !props.raw) return;
  const removed = parsed.value.some(r => r.op !== 'search' && !index.value.has(r.field));
  const changed = search.value && JSON.stringify(search.value) !== JSON.stringify(keywordRule(text.value, target.value, searchable.value));
  if (removed || changed) query();
}, { flush: 'post' });
function summary(r) {
  const [a, b] = r.values;
  if (r.op === 'number' || r.op === 'date') {
    const unit = /^reception_\d{4}$/.test(r.field) ? ' 人' : '';
    return (a && b ? a + ' 至 ' + b : a ? '≥ ' + a : '≤ ' + b) + unit;
  }
  if (r.op === 'in') {
    const first = index.value.get(r.field)?.options.find(item => item.value === a)?.label || a;
    return first + (r.values.length > 1 ? '等 ' + r.values.length + ' 项' : '');
  }
  const prefix = { contains: '包含', starts: '开头是', eq: '等于', ne: '不等于', excludes: '不包含', empty: '为空', filled: '不为空' };
  return [prefix[r.op], a].filter(Boolean).join(' ');
}
function open(anchor, key) {
  emit('prepare');
  popover.value.open(anchor, index.value.get(key));
}
function query(next = rules.value) {
  emit('prepare');
  if (target.value && !searchable.value.some(f => f.field === target.value)) text.value = target.value = '';
  const word = keywordRule(text.value, target.value, searchable.value);
  const result = next.filter(r => !r.native);
  if (word) result.push(word);
  emit('apply', result.length ? JSON.stringify(result) : '');
}
function reset() {
  text.value = target.value = '';
  popover.value.close();
  emit('reset');
}
function setNative(f, value) {
  emit('native', f.field, value ?? '');
  query(rules.value.filter(r => r.field !== f.field));
}
function apply(rule) {
  const f = index.value.get(rule.field);
  if (f.native) return setNative(f, rule.values[0]);
  if (f.original && nativeValue(f)) emit('native', f.field, '');
  const next = rules.value.filter(r => r.field !== rule.field);
  const i = rules.value.findIndex(r => r.field === rule.field);
  next.splice(i < 0 ? next.length : i, 0, rule);
  query(next);
}
function remove(r) {
  const f = index.value.get(r.field);
  if (f.original && nativeValue(f)) emit('native', f.field, '');
  query(rules.value.filter(item => item.field !== r.field));
}
function clearExtras() {
  for (const r of extras.value) if (r.native) emit('native', r.field, '');
  query(rules.value.filter(r => pinKeys.value.includes(r.field)));
}
function measure() {
  if (!bar.value?.clientWidth) return;
  width.value = bar.value.clientWidth;
  if (!line.value) return;
  const row = line.value;
  const space = row.clientWidth - [...row.querySelectorAll('.lf-caption,.lf-add,.lf-clear')].reduce((n, el) => n + (el.offsetWidth ? el.offsetWidth + 8 : 0), 0);
  const widths = [...row.querySelectorAll('.lf-chip')].map(el => el.offsetWidth + 8);
  const available = widths.reduce((a, b) => a + b, 0) > space || widths.length > 3 ? space - 85 : space;
  let count = 0, used = 0;
  while (count < Math.min(3, widths.length) && used + widths[count] <= available) used += widths[count++];
  limit.value = count;
  if (count === widths.length) expanded.value = false;
}
let observer;
onMounted(() => {
  store.load().catch(() => { loadFailed.value = true; });
  observer = new ResizeObserver(measure);
  observer.observe(bar.value);
  if (line.value) observer.observe(line.value);
  measure();
});
watch(extras, () => nextTick(measure), { flush: 'post' });
onBeforeUnmount(() => observer?.disconnect());
defineExpose({ open, reset });
</script>

<style scoped>
.list-filter-bar { container-type: inline-size; min-width: 0; width: 100%; font-size: 14px; color: var(--text); }
.lf-main,.lf-line,.lf-actions,.lf-keyword,.lf-keyword label,.lf-chip,.lf-line button,.lf-caption,.lf-main button.lf-pin { display: flex; align-items: center; gap: 8px; min-width: 0; }
.lf-main { flex-wrap: wrap; }
.lf-main :deep(.el-button + .el-button) { margin-left: 0; }
.lf-keyword,.lf-main button.lf-pin { height: var(--toolbar-control-height,34px); background: var(--surface,#fff); border: 1px solid var(--line,#ced7e5); border-radius: 6px; }
.lf-keyword { flex: 1 1 238px; max-width: 370px; min-width: min(215px,100%); gap: 0; }
.lf-keyword:focus-within { border-color: var(--primary); }
.lf-keyword label { position: relative; padding: 0 10px; font-size: 13px; border-right: 1px solid var(--line); flex: none; max-width: 58%; cursor: pointer; }
.lf-keyword label span,.lf-line .lf-chip :is(span,strong),.lf-main button.lf-pin span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lf-keyword label select { position: absolute; inset: 0; cursor: pointer; width: 100%; opacity: 0; }
.lf-keyword input[type=search] { background: transparent; border: none; outline: none; box-shadow: none; border-radius: 0; flex: 1; min-width: 0; height: 100%; padding: 0 10px; font: inherit; color: inherit; }
.lf-keyword input::placeholder { color: var(--muted,#617389); }
.lf-main .lf-pin { width: 148px; max-width: 100%; }
.lf-main button.lf-pin { color: var(--muted); padding: 0 10px; justify-content: space-between; font: inherit; cursor: pointer; }
.lf-main button.active,.lf-line .lf-more { color: var(--primary); }
.lf-line { position: relative; margin-top: 10px; font-size: 13px; min-height: 30px; overflow: clip; }
.lf-line.expanded { flex-wrap: wrap; }
.lf-line .tucked { position: absolute; visibility: hidden; pointer-events: none; }
.lf-line > * { flex-shrink: 0; }
.lf-line button { border: 0; background: transparent; padding: 0; cursor: pointer; font: inherit; color: inherit; white-space: nowrap; gap: 5px; height: 30px; }
.lf-line .lf-add { padding: 0 10px; color: var(--primary); border: 1px dashed color-mix(in srgb,var(--primary) 57%,var(--line)); border-radius: 6px; }
.lf-line .lf-add:hover { border-style: solid; background: color-mix(in srgb,var(--primary) 7%,transparent); }
.lf-chip { max-width: min(288px,100%); gap: 0; border-radius: 6px; padding-left: 10px; background: color-mix(in srgb,var(--primary) 6%,var(--surface,#fff)); border: 1px solid color-mix(in srgb,var(--primary) 16%,var(--line)); }
.lf-line .lf-chip button { height: 28px; gap: 7px; }
.lf-chip button:last-child { flex: none; padding: 0 7px; }
.lf-caption,.lf-line .lf-clear,.lf-chip button:last-child { color: var(--muted,#56677f); }
.lf-line button:hover,.lf-chip strong { color: var(--primary); }
.lf-chip strong { font-weight: 550; max-width: 150px; }
.lf-line .lf-clear { padding: 0 2px; }
.lf-compact { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding-block: 2px 8px; }
.lf-compact .lf-main { flex: 0 1 auto; }
.lf-compact .lf-line { flex: 1 1 236px; margin-top: 0; }
.lf-compact .lf-caption { display: none; }
.lf-compact .lf-line { container-type: inline-size; }
@container (max-width: 265px) { .lf-line > .lf-add { padding-inline: 5px; } }
@container (max-width: 640px) {
  .lf-caption { display: none; }
  .lf-main .lf-keyword { flex-basis: 100%; max-width: none; }
  .lf-line { gap: 5px; }
}
</style>
