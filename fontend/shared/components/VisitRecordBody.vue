<template>
  <div class="visit-body">
    <label v-if="editable" class="visit-news">
      <FormFieldLabel :required="false" help="仅限 http 或 https 链接，最多 500 字">新闻链接</FormFieldLabel>
      <input v-model.trim="record.news_url" type="url" maxlength="500" placeholder="https://">
    </label>
    <div v-else-if="news" class="visit-news"><strong>新闻链接</strong><a :href="news" rel="noopener noreferrer" target="_blank">{{ news }}</a></div>
    <slot name="before-content" />
    <section v-for="(field, i) in fields" :key="field.key" class="visit-section">
      <div class="visit-label">
        <FormFieldLabel v-if="editable" :required="false" :submit-required="required.includes(field.key)">{{ field.title }}</FormFieldLabel>
        <strong v-else>{{ field.title }}</strong>
        <small v-if="editable" :class="{ excess: length(field) > field.max }">{{ length(field) }} / {{ field.max }}</small>
        <button v-if="editable || !i" type="button" class="visit-expand" @click="expand(i)"><Maximize2 :size="15" />{{ editable ? '放大编辑' : 'A4 预览' }}</button>
      </div>
      <div :class="{ 'visit-editor': editable }">
        <WordTools v-if="editable" :input="inputs[i]" />
        <WordText v-if="editable || record[field.key]" :label="field.title" :value="record[field.key]" :paragraphs="record.rich?.[field.key]"
          :editable="editable" :required="required.includes(field.key)" :hint="'填写' + field.title" @focus="inputs[i] = $event" @change="change(field.key, $event)" />
        <span v-else>—</span>
      </div>
    </section>
    <Teleport to="body">
      <dialog ref="fullscreen" class="visit-paper" aria-label="走访记录 A4 排版" @close="opened = false" @keydown.esc.stop>
        <template v-if="opened">
          <header><strong>走访记录</strong>
            <button v-for="(field,i) in fields" :key="field.key" type="button" :aria-pressed="active === i" @click="paper.jump(i)">{{ field.title }}</button>
            <button type="button" class="visit-return" @click="fullscreen.close()">{{ editable ? '返回表单' : '关闭' }}</button>
          </header>
          <WordPaper ref="paper" :layout="layout" :values="record" :editable="editable" :active="active" :required="required"
            numbered @focus="input = $event" @select="active = $event" @change="change">
            <template v-if="editable" #tools><WordTools :input="input" /></template>
          </WordPaper>
        </template>
      </dialog>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, shallowReactive, shallowRef } from 'vue';
import { Maximize2 } from '@lucide/vue';
import FormFieldLabel from './FormFieldLabel.vue';
import WordText from './word/WordText.vue';
import WordPaper from './word/WordPaper.vue';
import WordTools from './word/WordTools.vue';

const props = defineProps({ record: { type: Object, required: true }, editable: Boolean });
const required = ['content'];
const fields = computed(() => [
  { key: 'content', title: '走访内容', max: 20000 },
  { key: 'problems', title: '问题描述', max: 10000 },
  { key: 'follow_up', title: '后续措施', max: 10000 },
].filter(field => field.key === 'content' || (!props.editable && props.record[field.key])));
const layout = computed(() => ({
  name: '走访记录', version: 1, kind: 'visit', margins: { top: 25, bottom: 25, left: 28, right: 28 },
  blocks: fields.value.map(field => ({ ...field, level: 2, font: '宋体', size: 12, line: 1.65, indent: 2 })),
}));
const news = computed(() => /^https?:\/\//i.test(props.record.news_url) ? props.record.news_url : '');
const inputs = shallowReactive([]), input = shallowRef(null);
const fullscreen = ref(null), paper = ref(null), opened = ref(false), active = ref(0);
function length(field) { return Array.from(props.record[field.key] || '').length; }
function change(key, value) {
  props.record[key] = value.text;
  props.record.rich = { ...props.record.rich, [key]: value.paragraphs };
}
async function expand(index) {
  active.value = index;
  opened.value = true;
  fullscreen.value.showModal();
  await nextTick();
  paper.value.jump(index);
}
</script>

<style scoped>
.visit-body, .visit-news, .visit-section { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:8px; text-align:left; }
.visit-body { gap:18px; overflow-wrap:anywhere; }
.visit-news input { box-sizing:border-box; width:100%; padding:8px 10px; border:1px solid var(--line,var(--app-line,#ced9e5)); border-radius:6px; background:transparent; font:inherit; color:inherit; }
.visit-news a,.visit-expand { color:var(--primary,var(--app-primary,#1762ce)); }
.visit-label,.visit-expand,.visit-paper header { display:flex; align-items:center; gap:8px; }
.visit-label small { color:#68788d; }
.visit-label .excess { color:#c72f32; }
.visit-label .visit-expand { margin-left:auto; flex:none; border:0; padding:4px 0; background:none; cursor:pointer; font-size:13px; }
.visit-editor { min-width:0; border:1px solid var(--line,var(--app-line,#ced9e5)); border-radius:6px; overflow:hidden; }
.visit-editor:focus-within { border-color:var(--primary,#2264cd); }
.visit-editor :deep(.word-text) { padding:12px; min-height:98px; max-height:290px; overflow:auto; line-height:1.65; }
.visit-section:first-of-type .visit-editor :deep(.word-text) { min-height:148px; }
.visit-body :deep(.wp-tools),.visit-paper :deep(.wp-tools) { flex:none; padding:4px 6px; background:#f4f7fb; border-bottom:1px solid #dfe7ef; }
.visit-body :deep(.wp-tools select),.visit-paper :deep(.wp-tools select) { min-width:60px; height:30px; font-size:13px; padding:2px; }
.visit-paper { position:fixed; inset:0; margin:0; width:100%; height:100%; max-width:none; max-height:none; padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom); box-sizing:border-box; color:#1d324a; background:#fff; border:0; color-scheme:light; }
.visit-paper[open] { display:flex; flex-direction:column; }
.visit-paper header { padding:8px 12px; border-bottom:1px solid #dfe7ef; font-size:14px; }
.visit-paper :deep(button) { display:inline-flex; align-items:center; justify-content:center; background:none; border:0; color:inherit; cursor:pointer; border-radius:5px; }
.visit-paper header button { padding:7px 10px; font:inherit; }
.visit-paper :deep(button:is(:hover,[aria-pressed=true])) { background:#e6efff; color:#185acc; }
.visit-paper :deep(button:disabled) { opacity:.45; }
.visit-paper header .visit-return { margin-left:auto; background:#185acc; color:white; }
@media(max-width:560px) { .visit-paper header { gap:2px; padding:6px; font-size:13px; } .visit-paper header strong { display:none; } .visit-paper header button { padding:10px 7px; } }
</style>
