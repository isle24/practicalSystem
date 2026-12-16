<template>
  <Teleport to="body">
    <section v-if="anchor" ref="panel" class="list-picker" role="dialog" :aria-label="field?.label || '添加筛选'"
      :style="position" @keydown.esc.stop="close" @pointerdown.stop @click.stop>
      <template v-if="!field">
        <label class="lf-find">
          <Search :size="16" />
          <input ref="focusEl" v-model="query" type="search" placeholder="搜索筛选字段" aria-label="搜索筛选字段"
            @keydown.enter.prevent="choices[0] && select(choices[0])" />
        </label>
        <div class="lf-menu">
          <template v-for="group in groups" :key="group.title">
            <div class="lf-group">{{ group.title }}</div>
            <button v-for="item in group.items" :key="item.field" type="button" class="lf-item" @click="select(item)">
              <component :is="icons[item.type]" :size="16" />
              <span>{{ item.label }}</span>
              <small v-if="ruleFor(item)" class="lf-selected"><Check :size="14" /> 已添加</small>
              <small v-else>{{ item.native ? '原有筛选' : types[item.type] }}</small>
            </button>
          </template>
          <p v-if="!choices.length">没有匹配的字段</p>
        </div>
        <footer class="lf-help"><Info :size="14" />不同字段需同时满足，同一字段多选时匹配任一项</footer>
      </template>
      <template v-else>
        <header>
          <button v-if="fromPicker" type="button" aria-label="返回字段列表" @click="back"><ArrowLeft :size="17" /></button>
          <strong>{{ field.label }}</strong>
          <button aria-label="关闭" type="button" @click="close"><X :size="16" /></button>
        </header>
        <form @submit.prevent="apply">
          <div class="lf-body">
            <select v-if="!field.native" v-model="op" aria-label="筛选方式" @change="resetValues">
              <option v-for="key in operators" :key="key" :value="key">{{ labels[key] }}</option>
            </select>
            <template v-if="op === 'date' || op === 'number'">
              <div class="lf-range">
                <label v-for="i in [0, 1]" :key="i">{{ (op === 'date' ? ['开始日期', '结束日期'] : ['最小值', '最大值'])[i] }}
                  <span><input v-model="values[i]" :type="op" :min="people ? 0 : undefined" :step="people ? 1 : 'any'" placeholder="不限" />
                    <em v-if="people">人</em></span>
                </label>
              </div>
              <small>包含起止值，可只填写一端。</small>
            </template>
            <template v-else-if="op === 'in'">
              <div class="lf-row">
                <input v-model="search" type="search" :placeholder="dictionary ? '搜索选项' : '输入值，回车添加'" aria-label="搜索选项"
                  @keydown.enter.prevent="addValue" />
                <button v-if="!single" type="button" @click="values = options.slice(0,100).map(o => o.value)">全选</button>
                <button type="button" @click="values = []">清空</button>
              </div>
              <div class="lf-options">
                <label v-for="o in options.slice(0, 100)" :key="o.value" class="lf-item">
                  <input v-if="single" v-model="values[0]" type="radio" :value="o.value" />
                  <input v-else v-model="values" type="checkbox" :value="o.value" />
                  <span>{{ o.label }}</span>
                </label>
                <p v-if="!options.length">{{ dictionary ? '暂无匹配选项' : '可输入其他值后回车添加' }}</p>
                <small v-if="options.length > 100">显示前 100 项，请输入关键词缩小范围</small>
              </div>
              <small v-if="!single">已选 {{ values.length }} 项，最多 100 项</small>
            </template>
            <input v-else-if="!['empty', 'filled'].includes(op)" v-model="values[0]" ref="focusEl" placeholder="请输入筛选值" aria-label="筛选值" maxlength="500" />
            <div v-if="error" role="alert">{{ error }}</div>
          </div>
          <footer>
            <button v-if="ruleFor(field)" type="button" @click="emit('remove', field); close()">移除条件</button>
            <button class="lf-cancel" type="button" @click="close">取消</button>
            <button type="submit" class="lf-submit">应用筛选</button>
          </footer>
        </form>
      </template>
    </section>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, CalendarDays, Check, Hash, Info, ListChecks, Search, Type, X } from '@lucide/vue';
import { fieldValue, types } from '../utils/tableFilters';

const props = defineProps({ fields: Array, rules: Array, rows: Array, getters: Map, pinned: Array });
const emit = defineEmits(['apply', 'remove']);
const icons = { text: Type, number: Hash, date: CalendarDays, dictionary: ListChecks };
const labels = { contains: '包含', starts: '开头是', excludes: '不包含', eq: '等于', ne: '不等于', in: '按值多选', empty: '为空', filled: '不为空', date: '日期区间', number: '数值区间' };
const anchor = shallowRef(null);
const panel = ref(null);
const focusEl = ref(null);
const position = ref({});
const query = ref('');
const field = shallowRef(null);
const fromPicker = ref(false);
const op = ref('');
const values = ref([]);
const search = ref('');
const error = ref('');
const ruleFor = item => props.rules.find(rule => rule.field === item.field);
const groups = computed(() => {
  const byGroup = new Map(['常用字段', '年度接纳人数', '基本信息', '其他字段'].map(title => [title, []]));
  for (const item of props.fields) {
    if (props.pinned.includes(item.field)) continue;
    const title = item.placement === 'pin' ? '常用字段' : /^reception_\d{4}$/.test(item.field) ? '年度接纳人数'
      : item.native ? '其他字段' : '基本信息';
    if ((item.label + title + types[item.type]).toLowerCase().includes(query.value.trim().toLowerCase())) byGroup.get(title).push(item);
  }
  return [...byGroup].filter(([, items]) => items.length).map(([title, items]) => ({ title, items }));
});
const choices = computed(() => groups.value.flatMap(g => g.items));
const dictionary = computed(() => field.value?.type === 'dictionary');
const single = computed(() => field.value?.native);
const people = computed(() => op.value === 'number' && /^reception_\d{4}$/.test(field.value.field));
const operators = computed(() => {
  const defaults = { dictionary: ['in'], number: ['number', 'eq', 'ne', 'in'], date: ['date', 'eq', 'ne'], text: ['contains', 'starts', 'excludes', 'eq', 'ne', 'in'] };
  return [...new Set([...defaults[field.value.type], 'empty', 'filled', op.value])].filter(Boolean);
});
const options = computed(() => {
  const key = field.value.field;
  const list = dictionary.value ? field.value.options : [...new Set([...values.value, ...props.rows
    .map(row => props.getters?.get(key)?.(row) ?? fieldValue(row, key)).filter(v => v != null && v !== '').map(String)])]
    .map(value => ({ label: value, value }));
  const text = search.value.trim().toLowerCase();
  return list.filter(o => (o.label + ' ' + o.value).toLowerCase().includes(text));
});
function addValue() {
  const value = search.value.trim();
  if (!dictionary.value && value && !values.value.includes(value)) values.value.push(value);
  else if (options.value.length === 1) {
    const key = options.value[0].value;
    if (single.value) values.value = [key];
    else if (!values.value.includes(key)) values.value.push(key);
  }
  search.value = '';
}
function resetValues() {
  values.value = ['empty', 'filled', 'in'].includes(op.value) ? [] : ['number', 'date'].includes(op.value) ? ['', ''] : [''];
  search.value = error.value = '';
}
function select(item) {
  field.value = item;
  const old = ruleFor(item);
  op.value = old?.op || (item.type === 'dictionary' ? 'in' : item.type === 'text' || item.native ? 'contains' : item.type);
  resetValues();
  if (old) values.value = [...old.values];
  nextTick(() => focusEl.value?.focus());
}
function apply() {
  const inputs = values.value.map(v => String(v).trim());
  const range = ['number', 'date'].includes(op.value);
  if (!['empty', 'filled'].includes(op.value) && (!inputs.some(Boolean) || (!range && inputs.includes('')))) {
    error.value = '请填写筛选值'; return;
  }
  if (range && inputs.every(Boolean) && (op.value === 'date' ? inputs[0] > inputs[1] : +inputs[0] > +inputs[1])) {
    error.value = '筛选范围起点不能大于终点'; return;
  }
  if (inputs.length > 100 || inputs.some(v => v.length > 500)) { error.value = '最多 100 项，每项不超过 500 字'; return; }
  if (!ruleFor(field.value) && props.rules.filter(r => !r.native).length >= 32 && !single.value) { error.value = '最多添加 32 个条件'; return; }
  emit('apply', { field: field.value.field, op: op.value, values: inputs });
  close();
}
function locate() {
  if (!panel.value || !anchor.value) return;
  const { top, bottom, left } = anchor.value.getBoundingClientRect();
  const below = window.innerHeight - bottom - 18;
  const above = below < 320 && top > below;
  position.value = {
    left: Math.max(8, Math.min(left, window.innerWidth - panel.value.offsetWidth - 8)) + 'px',
    top: above ? 'auto' : bottom + 6 + 'px', bottom: above ? window.innerHeight - top + 6 + 'px' : 'auto',
    maxHeight: Math.max(170, above ? top - 18 : below) + 'px',
  };
}
function back() {
  field.value = null;
  nextTick(() => focusEl.value?.focus());
}
function open(el, item) {
  anchor.value = el;
  query.value = '';
  fromPicker.value = !item;
  if (item) select(item);
  else back();
  nextTick(locate);
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('resize', locate);
  window.addEventListener('scroll', locate, true);
}
function outside(event) {
  if (!panel.value?.contains(event.target) && !anchor.value?.contains(event.target)) close();
}
function close() {
  anchor.value = field.value = null;
  document.removeEventListener('pointerdown', outside, true);
  window.removeEventListener('resize', locate);
  window.removeEventListener('scroll', locate, true);
}
watch(() => props.fields, () => {
  if (!field.value) return;
  const updated = props.fields.find(item => item.field === field.value.field);
  if (updated) field.value = updated;
  else close();
});
onBeforeUnmount(close);
defineExpose({ open, close });
</script>

<style scoped>
.list-picker { position: fixed; z-index: 110000; display: flex; flex-direction: column; overflow: auto; overscroll-behavior: contain; width: min(364px, 100vw - 16px); color: var(--text,#253349); background: var(--surface,#fff); border: 1px solid var(--line,#dbe2eb); border-radius: 10px; box-shadow: 0 8px 28px #172b4c24,0 2px 6px #182f5312; font-size: 14px; text-align: left; }
.list-picker :is(input, select, button) { font: inherit; color: inherit; min-width: 0; box-sizing: border-box; }
.list-picker button { background: none; padding: 0; border: 0; cursor: pointer; white-space: nowrap; }
.list-picker button:hover { color: var(--primary); }
.list-picker :is(header,footer,.lf-row,.lf-item,.lf-find,.lf-selected) { display: flex; align-items: center; gap: 8px; }
.list-picker header { padding: 14px 16px 0; font-size: 15px; }
.list-picker header button:last-child, .lf-item small, .lf-cancel { margin-left: auto; }
.lf-item small,.lf-help,.lf-group,.lf-body small,.list-picker p { font-size: 12px; color: var(--muted,#627087); }
.lf-find, .list-picker :is(select,input:not([type=checkbox],[type=radio])) { border: 1px solid var(--line,#d6dfe9); border-radius: 6px; background: var(--surface,#fff); height: 35px; width: 100%; padding: 0 10px; }
.list-picker .lf-find { margin: 12px 12px 6px; width: auto; flex-shrink: 0; }
.list-picker .lf-find input[type=search] { border: 0; outline: none; background: none; padding: 0; height: 31px; }
.lf-find:focus-within { border-color: var(--primary); }
.lf-menu,.lf-options { overflow-y: auto; max-height: 365px; padding: 0 7px 8px; min-height: 64px; scrollbar-width: thin; }
.lf-group { padding: 9px 10px 5px; }
.lf-group:not(:first-child) { margin-top: 5px; border-top: 1px solid var(--line); }
.list-picker .lf-item { width: 100%; padding: 0 10px; min-height: 36px; cursor: pointer; border-radius: 5px; text-align: left; gap: 10px; white-space: normal; }
.lf-item svg { flex: none; color: var(--muted); }
.lf-item small { flex-shrink: 0; }
.lf-item span { overflow-wrap: anywhere; }
.lf-item:hover,.lf-item:focus-visible { background: color-mix(in srgb,var(--primary) 9%,transparent); }
.lf-item:hover svg,.lf-item .lf-selected,.lf-selected svg,.list-picker .lf-row button,.list-picker footer button:first-child:not(.lf-cancel) { color: var(--primary); }
.lf-body { display: grid; gap: 12px; padding: 16px; }
.lf-body [role=alert] { color: var(--el-color-danger); }
.lf-options { max-height: 215px; margin: -6px -8px; padding: 0; }
.lf-options :is(input[type=checkbox],input[type=radio]) { accent-color: var(--primary); margin: 0; width: 16px; height: 16px; flex: none; }
.lf-range { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
.lf-range label { font-size: 13px; }
.lf-range span { display: block; margin-top: 6px; position: relative; }
.lf-range em { position: absolute; top: 8px; right: 9px; font-style: normal; color: var(--muted); }
.list-picker .lf-range span:has(em) input[type=number] { padding-right: 26px; }
.list-picker footer { flex: none; padding: 11px 15px; border-top: 1px solid var(--line); font-size: 13px; }
.list-picker .lf-help { font-size: 12px; background: color-mix(in srgb,var(--primary) 3%,transparent); }
.list-picker footer :is(.lf-cancel,.lf-submit) { height: 32px; padding: 0 14px; border-radius: 6px; border: 1px solid var(--line); }
.list-picker footer .lf-submit { background: var(--primary,#0967ce); color: white; border-color: transparent; }
</style>
