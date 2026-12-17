<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ArrowRight, ChevronDown, FileText, RefreshCw, Search } from '@lucide/vue';
import { previewFile } from '../filePreview';

const props = defineProps({
  request: { type: Function, required: true },
  moduleKey: { type: String, required: true },
  moduleName: { type: String, required: true },
  mobile: Boolean,
});
const expanded = defineModel('expanded', { type: Boolean, default: true });
const emit = defineEmits(['available']);
const items = ref([]);
const error = ref('');
const search = ref('');
const matches = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return items.value;
  return items.value.filter(row => [row.title, row.issuer, row.file_name, row.dep_name]
    .some(value => value?.toLowerCase().includes(keyword)));
});
let version = 0;

async function load() {
  const current = ++version;
  try {
    const data = await props.request('/directive/list?' + new URLSearchParams({ module: props.moduleKey }));
    if (current !== version) return;
    items.value = data.items;
    error.value = '';
  } catch (e) {
    if (current !== version) return;
    items.value = [];
    error.value = e.message || '指示文件读取失败';
    if (current === 1) expanded.value = false;
  }
  emit('available', Boolean(items.value.length || error.value));
}

watch(expanded, value => {
  if (value) load();
  else search.value = '';
});
onMounted(() => {
  load();
  window.addEventListener('practical:directives-changed', load);
});
onBeforeUnmount(() => {
  version++;
  window.removeEventListener('practical:directives-changed', load);
});
defineExpose({ load });
</script>

<template>
  <section v-if="(mobile || expanded) && (items.length || error)" class="directive-reader" :class="{ mobile }">
    <button v-if="!expanded" type="button" class="reader-toggle" @click="expanded = true">
      <FileText :size="17" />指示文件{{ items.length ? ' · ' + items.length : '' }}<ChevronDown :size="16" />
    </button>
    <template v-else>
      <header>
        <div><h2>指示文件</h2><small>{{ moduleName }} · 共 {{ items.length }} 份</small></div>
        <button class="reader-continue" type="button" @click="expanded = false">继续办理<ArrowRight :size="16" /></button>
      </header>
      <p v-if="error" role="alert">{{ error }} <button type="button" @click="load"><RefreshCw :size="15" />重试</button></p>
      <label v-if="!error && (items.length > 4 || search)" class="reader-search">
        <Search :size="16" />
        <input v-model="search" type="search" aria-label="查找指示文件" placeholder="搜索标题、发文单位或学院">
      </label>
      <div v-if="!error" class="reader-list">
        <p v-if="!matches.length" role="status">没有匹配的文件，请换个关键词。</p>
        <button v-for="row in matches" :key="row.id" type="button" class="reader-row" @click="previewFile(row)">
          <FileText :size="21" />
          <span><strong>{{ row.title }}</strong>
            <small>{{ [row.issuer, row.dep_name, row.published_at.slice(0, 10), row.ext.toUpperCase()].filter(Boolean).join(' · ') }}</small>
          </span>
          <b>预览</b>
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.directive-reader {
  --ink: var(--text, var(--app-text)); --dim: var(--muted, var(--app-text-secondary));
  --rule: var(--line, var(--app-line)); --accent: var(--primary-ink, var(--primary));
  min-height: 0; background: var(--skin-card, var(--surface)); color: var(--ink);
  display: flex; flex-direction: column; padding: 0 26px; overflow: hidden;
}
.directive-reader header, .directive-reader button { display: flex; align-items: center; gap: 10px; }
.directive-reader header { padding: 22px 0 16px; justify-content: space-between; border-bottom: 1px solid var(--rule); }
.directive-reader h2 { color: var(--ink); font-family: var(--skin-heading-font, inherit); font-size: 19px; margin: 0; }
.directive-reader small { display: block; color: var(--dim); font-size: 12px; margin-top: 5px; line-height: 1.55; }
.directive-reader button { background: transparent; color: var(--accent); font: inherit; font-size: 14px; border: 0; cursor: pointer; }
.directive-reader .reader-continue {
  background: var(--primary); color: var(--primary-contrast); padding: 10px 15px;
  border-radius: var(--skin-primary-radius, var(--control-radius, 7px)); white-space: nowrap;
}
.reader-search { position: relative; margin-top: 12px; }
.reader-search svg { position: absolute; top: 50%; left: 10px; transform: translateY(-50%); color: var(--dim); }
.reader-search input {
  width: 100%; min-height: var(--app-touch-size, 36px); padding: 6px 10px 6px 33px;
  color: var(--ink); background: var(--surface); border: 1px solid var(--line-strong, var(--app-line-strong));
  border-radius: var(--control-radius, var(--app-radius-sm)); font-size: 14px;
}
.reader-search input::placeholder, .reader-list p { color: var(--dim); }
.mobile .reader-search input { font-size: 16px; }
.reader-list { min-height: 0; overflow: auto; }
.directive-reader .reader-row { width: 100%; text-align: left; padding: 12px 4px; border-bottom: 1px solid var(--rule); }
.reader-row:hover { background: var(--primary-soft); }
.reader-row span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.reader-row strong { font-size: 15px; font-weight: 600; line-height: 1.5; color: var(--ink); }
.reader-row:hover strong { color: var(--accent); }
.reader-row b { font-weight: 500; }
.directive-reader.mobile { padding: 0 15px; border-radius: var(--app-radius-panel); margin-bottom: 14px; }
.mobile header { padding: 14px 0; }
.mobile .reader-toggle { width: 100%; padding: 13px 0; }
.reader-toggle svg:last-child { margin-left: auto; }
.mobile .reader-row { padding: 13px 0; }
.mobile .reader-row:last-child { border: 0; }
.mobile .reader-list { max-height: 55vh; }
</style>
