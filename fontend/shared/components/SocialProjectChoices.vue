<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { ChevronDown, Search } from '@lucide/vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({
  choices: { type: [Array, Function], required: true }, label: String, help: String, searchHint: String, required: Boolean, disabled: Boolean, mobile: Boolean,
  disabledHint: { type: String, default: '请先选择所属计划' },
});
const selected = defineModel({ type: Array, default: () => [] });
const fieldId = useId(), control = ref(null), sheet = ref(null), results = ref(null);
const open = ref(false), draft = ref([]), query = ref(''), limit = ref(80), invalid = ref(false);
const activeIds = computed(() => open.value ? draft.value : selected.value);
const choices = computed(() => typeof props.choices === 'function' ? props.choices(activeIds.value) : props.choices);
const byId = computed(() => new Map(choices.value.map(item => [item.id, item])));
function nameFor(id) {
  const item = byId.value.get(Number(id));
  return item?.selectedLabel || item?.label || `档案 ${id}`;
}
const summary = computed(() => selected.value.map(nameFor).join('、'));
const options = computed(() => {
  const ids = new Set(activeIds.value);
  const old = selected.value.filter(id => !byId.value.has(id)).map(id => ({ id, label: nameFor(id), reason: '已不在当前可选范围' }));
  return [...old, ...choices.value].map(item => ({ value: item.id, name: item.label, label: [item.label, item.detail].filter(Boolean).join(' · '),
    detail: [item.reason, item.detail].filter(Boolean).join(' · '), reason: item.reason, disabled: Boolean(item.reason) && !ids.has(item.id) }))
    .sort((a, b) => Number(a.disabled) - Number(b.disabled));
});
const matches = computed(() => {
  const term = query.value.trim().toLowerCase();
  return term ? options.value.filter(row => row.label.toLowerCase().includes(term)) : options.value;
});
const showError = computed(() => props.required && invalid.value && !props.disabled && !selected.value.length);

async function show() {
  draft.value = [...selected.value];
  query.value = ''; limit.value = 80; open.value = true;
  await nextTick();
  sheet.value?.showModal();
}
function close(commit = false) {
  if (commit) selected.value = draft.value;
  sheet.value?.close();
  open.value = false;
}
function finishSearch(event) {
  if (event.isComposing) return;
  event.preventDefault();
  event.target.blur();
}
watch(query, () => { limit.value = 80; if (results.value) results.value.scrollTop = 0; });
watch(() => props.disabled, () => { invalid.value = false; if (open.value) close(); });
watch(open, (visible, _, onCleanup) => {
  const viewport = window.visualViewport;
  if (!visible || !viewport) return;
  const fit = () => {
    sheet.value.style.setProperty('--choice-height', `${viewport.height}px`);
    sheet.value.style.setProperty('--choice-top', `${viewport.offsetTop}px`);
  };
  fit();
  viewport.addEventListener('resize', fit);
  viewport.addEventListener('scroll', fit);
  onCleanup(() => { viewport.removeEventListener('resize', fit); viewport.removeEventListener('scroll', fit); });
}, { flush: 'post' });
</script>

<template>
  <div class="social-project-choice">
    <label :id="fieldId + '-label'" :for="fieldId"><FormFieldLabel :required="required">{{ label }}</FormFieldLabel></label>
    <component :is="'ElSelectV2'" v-if="!mobile" :id="fieldId" ref="control" v-model="selected" multiple filterable collapse-tags collapse-tags-tooltip :max-collapse-tags="2"
      :options="options" :disabled="disabled" :placeholder="disabled ? disabledHint : searchHint" :aria-label="label" :aria-describedby="fieldId + '-help'"
      :item-height="44" :height="220" :persistent="false" :reserve-keyword="false" no-match-text="未找到匹配项" no-data-text="暂无选项">
      <template #label="{ value }">{{ nameFor(value) }}</template>
      <template #default="{ item }"><span class="project-choice-option" :title="item.label + (item.reason ? ' · ' + item.reason : '')"><span>{{ item.name }}</span><small v-if="item.detail">{{ item.detail }}</small></span></template>
    </component>
    <template v-else>
      <button :id="fieldId" ref="control" type="button" class="project-choice-trigger" :class="{ 'is-empty': !selected.length }" :disabled="disabled"
        aria-haspopup="dialog" :aria-labelledby="fieldId + '-label ' + fieldId + '-value'" :aria-expanded="open" :aria-controls="fieldId + '-sheet'" :aria-describedby="fieldId + '-help'" :aria-invalid="showError || undefined" @click="show">
        <span :id="fieldId + '-value'">{{ disabled ? disabledHint : summary || searchHint }}</span><ChevronDown :size="16" aria-hidden="true" />
      </button>
      <dialog :id="fieldId + '-sheet'" ref="sheet" class="project-choice-sheet" :aria-label="'选择' + label" @cancel.stop.prevent="close()" @click.self="close()">
        <div v-if="open" class="project-choice-panel">
          <header><strong tabindex="-1" autofocus>选择{{ label }}</strong><button type="button" @click="close()">取消</button></header>
          <div class="project-choice-search"><Search :size="18" aria-hidden="true" /><input v-model="query" type="search" :aria-label="searchHint" :placeholder="searchHint" autocomplete="off" enterkeyhint="done" @keydown.enter="finishSearch"></div>
          <div ref="results" class="project-choice-results" role="group" :aria-label="label + '选项'">
            <label v-for="item in matches.slice(0, limit)" :key="item.value" class="project-choice-row">
              <input v-model="draft" type="checkbox" :value="item.value" :disabled="item.disabled">
              <span><span>{{ item.name }}</span><small v-if="item.detail">{{ item.detail }}</small></span>
            </label>
            <p v-if="!matches.length" role="status">{{ query.trim() ? '未找到匹配项' : '暂无选项' }}</p>
            <button v-if="matches.length > limit" type="button" class="project-choice-more" @click="limit += 80">显示更多选项</button>
          </div>
          <footer><span aria-live="polite">已选 {{ draft.length }} 项</span><button type="button" @click="close(true)">完成</button></footer>
        </div>
      </dialog>
    </template>
    <input v-if="required" class="project-choice-validity" type="text" tabindex="-1" aria-hidden="true" required :disabled="disabled" :value="selected.length || ''" @invalid.prevent="invalid = true; control.focus()">
    <small :id="fieldId + '-help'" class="project-choice-help" :class="{ 'is-error': showError }" :role="showError ? 'alert' : undefined">{{ showError ? '请至少选择一项。' : help }}</small>
  </div>
</template>

<style scoped>
.social-project-choice { display: grid; position: relative; align-content: start; min-width: 0; gap: 4px; font-size: 14px; line-height: 20px; }
.social-project-choice :deep(.el-select__wrapper) { min-height: var(--project-control); }
.social-project-choice :deep(.el-select__wrapper:not(.is-disabled) .el-tag) {
  --el-tag-text-color: var(--project-accent); --el-tag-bg-color: color-mix(in srgb, var(--project-accent) 8%, var(--project-surface)); --el-tag-border-color: transparent;
}
.social-project-choice :deep(.el-select__selection .el-select__input:focus-visible), .social-project-choice .project-choice-search > input:focus-visible { outline: none; }
.project-choice-search:has(input:focus-visible) { box-shadow: inset 0 0 0 1px var(--project-accent); }
.project-choice-option { display: flex; height: 100%; min-width: 0; flex-direction: column; justify-content: center; line-height: 18px; }
.project-choice-option > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.project-choice-option small { color: var(--el-text-color-secondary); font-size: 12px; }
.project-choice-help, .project-choice-row small { color: var(--project-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.project-choice-help.is-error { color: var(--danger, var(--app-danger)); }
.project-choice-validity { position: absolute; left: 0; top: 50%; width: 1px; height: 1px; min-height: 0; padding: 0; border: 0; opacity: 0; pointer-events: none; }
.project-choice-trigger, .project-choice-search { display: flex; gap: 8px; align-items: center; min-width: 0; min-height: 44px; padding: 0 10px; border: 1px solid var(--project-line); border-radius: var(--project-radius); background: var(--project-surface); color: var(--project-ink); font: inherit; text-align: start; }
.project-choice-trigger > span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.project-choice-trigger svg, .project-choice-trigger.is-empty, .project-choice-search svg { color: var(--project-muted); }
.project-choice-trigger:disabled { background: var(--app-surface-muted); }
.project-choice-trigger[aria-expanded=true], .project-choice-search:focus-within { border-color: var(--project-accent); }
.project-choice-sheet { position: fixed; inset: var(--choice-top, 0px) 0 auto; width: 100%; max-width: none; height: var(--choice-height, 100dvh); max-height: none; margin: 0; padding: 0; border: 0; background: transparent; color: var(--project-ink); }
.project-choice-sheet[open] { display: flex; flex-direction: column; justify-content: flex-end; }
.project-choice-sheet::backdrop { background: rgb(15 23 42 / 45%); }
.project-choice-panel { display: flex; flex-direction: column; min-height: 0; height: min(600px, 76dvh, 100%); overflow: hidden; border-radius: 16px 16px 0 0; background: var(--project-surface); }
.project-choice-panel header, .project-choice-panel footer { flex: none; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 16px; }
.project-choice-panel header strong { font-size: 16px; }
.project-choice-panel button { min-height: 44px; min-width: 44px; padding: 0 8px; border: 0; background: transparent; color: var(--project-accent); font: inherit; }
.project-choice-search { flex: none; margin: 0 16px 8px; }
.project-choice-search input { flex: 1; width: 0; height: 42px; min-width: 0; padding: 0; outline: 0; border: 0; background: transparent; color: var(--project-ink); font: inherit; font-size: 16px; }
.project-choice-results { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.project-choice-results p { margin: 16px; text-align: center; color: var(--project-muted); }
.project-choice-row { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 4px 16px; box-sizing: border-box; border-top: 1px solid var(--project-line); }
.project-choice-row > span { display: grid; min-width: 0; overflow-wrap: anywhere; }
.project-choice-row input { flex: none; width: 20px; height: 20px; min-height: 0; margin: 0; accent-color: var(--project-accent); }
.project-choice-row:has(input:disabled) { color: var(--project-muted); }
.project-choice-more { width: 100%; }
.project-choice-panel footer { padding: 8px 16px max(8px, env(safe-area-inset-bottom)); border-top: 1px solid var(--project-line); color: var(--project-muted); }
.project-choice-panel footer button { padding: 0 20px; border-radius: var(--project-radius); background: var(--project-accent); color: var(--primary-contrast, #fff); font-weight: 600; }
</style>
