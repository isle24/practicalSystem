<template>
  <section class="wp-paper">
    <div class="wp-bar">
      <slot name="before" />
      <div class="wp-pages">
        <button title="上一页" :disabled="!page" @click="show(page-1)"><ChevronLeft :size="16" /></button>
        <span>{{ page+1 }} / {{ total }} 页</span>
        <button title="下一页" :disabled="page+1===total" @click="show(page+1)"><ChevronRight :size="16" /></button>
      </div>
      <slot name="actions" />
      <div class="wp-pages wp-zoom">
        <button title="缩小" :disabled="scale<=.25" @click="zoom=scale-.1"><Minus :size="15" /></button>
        <button title="实际大小" @click="zoom=1">{{ Math.round(scale*100) }}%</button>
        <button title="放大" :disabled="scale>=2" @click="zoom=scale+.1"><Plus :size="15" /></button>
        <button :class="{ chosen: !zoom }" @click="zoom=0"><Maximize :size="14" />整页</button>
      </div>
      <slot name="after" />
    </div>
    <slot name="tools" />
    <div ref="canvas" class="wp-canvas">
      <div :style="{ width: 794*scale+'px', height: 1123*scale+'px' }" class="wp-boundary">
        <div class="wp-sheet" :style="{ transform: 'scale('+scale+')' }" :class="[layout.kind, { marks: mark, editable, design, compact }]">
          <slot v-if="page < front.length" name="front" :page="page" :positions="positions" :jump="jump" />
          <div class="wp-frame" :style="{ ...frame, visibility: page < front.length ? 'hidden' : 'visible' }">
            <div ref="flow" class="wp-flow" :style="{ transform: 'translateX(' + offset + 'px)' }" @load.capture="measure">
              <slot name="start" />
              <div v-for="(block,i) in layout.blocks" :key="block.key || 'heading'+i" :data-block="i"
                :class="{ 'wp-break': i && block.break, 'wp-active': active===i, 'wp-choice': design || editable && block.key }"
                class="wp-block" :style="blockStyle(block)" @click="pick(i)" @focusin="emit('select',i)">
                <template v-if="!omitEmpty.includes(block.key) || editable || design || values[block.key]">
                  <div v-if="block.level && block.key!==heading?.key" :class="'wp-heading depth-'+block.level">{{ block.title }}</div>
                  <div v-if="!block.level && !block.key" class="wp-fixed">{{ block.title }}</div>
                  <template v-if="block.key">
                    <div v-if="block.key===heading?.key" class="wp-heading depth-1">
                      <input v-if="editable && !compact" :aria-label="heading.label" :maxlength="heading.max" :value="values[block.key]" :placeholder="'点击填写'+heading.label"
                        @input="emit('change',block.key,{text:$event.target.value})" />
                      <span v-else>{{ values[block.key] || (editable ? '点击填写'+heading.label : '') }}</span>
                    </div>
                    <div v-else class="wp-field" :class="{ 'wp-inline': !block.level }">
                      <span v-if="!block.level" class="wp-prefix">{{ block.title }}</span>
                      <WordText :value="values[block.key]" :paragraphs="values.rich?.[block.key]" :label="block.title" :hint="'点击填写' + (required.includes(block.key)?' · 提交时必填':' · 选填')"
                        :editable="editable && !compact" :required="required.includes(block.key)" @focus="emit('focus',$event)" @change="emit('change',block.key,$event)" />
                      <span v-if="compact && editable && !values[block.key]" class="wp-hint">点击填写 · {{ required.includes(block.key)?'提交时必填':'选填' }}</span>
                    </div>
                    <slot name="extra" :block="block" :index="i" />
                  </template>
                </template>
              </div>
              <slot name="end" />
            </div>
          </div>
          <div v-if="page>=front.length && numbered" class="wp-number" :style="{bottom: Math.min(60,layout.margins.bottom*1.6)+'px'}">{{ page-front.length+1 }}</div>
        </div>
      </div>
    </div>
    <footer class="wp-foot"><span>A4　210 × 297 mm　 {{ layout.name }}　v{{ layout.version }}</span><span>网页模拟排版，实际分页以 Microsoft Word 为准</span></footer>
  </section>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue';
import { ChevronLeft, ChevronRight, Minus, Plus, Maximize } from '@lucide/vue';
import WordText from './WordText.vue';

const props = defineProps({
  layout: Object, values: Object, required: { type:Array, default:()=>[] }, front: { type:Array, default:()=>[] },
  heading: Object, omitEmpty: {type:Array, default:()=>[]}, active: Number, editable: Boolean, compact: Boolean, design: Boolean, mark: Boolean, numbered: Boolean,
});
const emit = defineEmits(['select','change','focus','edit','page']);
const canvas = ref(null), flow = ref(null), page = ref(0), count = ref(1), positions = ref([]);
const zoom = ref(0), fit = ref(.7), scale = computed(() => Math.min(2, Math.max(.2, zoom.value || fit.value)));
const total = computed(() => count.value + props.front.length);
const mm = value => Math.round(value * 96 / 25.4);
const frame = computed(() => Object.fromEntries(Object.entries(props.layout.margins).map(([edge,v]) => [edge, mm(v)+'px'])));
const step = computed(() => 794-mm(props.layout.margins.left)-mm(props.layout.margins.right)+48);
const offset = computed(() => -Math.max(0, page.value - props.front.length)*step.value);
const blockStyle = b => ({ fontFamily: '"'+b.font+'","Songti SC", SimSun, serif', fontSize: b.size+'pt', lineHeight:b.line, '--indent':b.indent+'em' });
let resize, raf;
function show(n) {
  page.value = Math.max(0,Math.min(total.value-1,n));
  if (canvas.value) canvas.value.scrollTop = 0;
  const bodyPage = page.value - props.front.length;
  const first = positions.value.findIndex((p,i) => p===bodyPage && props.layout.blocks[i]?.key);
  emit('page', page.value, first, positions.value[props.active]===bodyPage);
}
function pick(i) {
  emit('select',i);
  if (props.compact && props.editable && props.layout.blocks[i].key) emit('edit',props.layout.blocks[i].key);
}
function measure() {
  const el = flow.value;
  if (!el?.clientWidth) return;
  count.value = Math.max(1,Math.ceil((el.scrollWidth+47)/step.value));
  const left = el.getBoundingClientRect().left;
  const pages = [...el.children].filter(node=>node.hasAttribute('data-block')).map(node => {
    const rect = node.getClientRects()[0];
    return rect ? Math.max(0, Math.floor(((rect.left-left)/scale.value+2)/step.value)) : 0;
  });
  if (pages.join() !== positions.value.join()) positions.value = pages;
  if (page.value>=total.value) show(total.value-1);
}
function reflow() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(measure);
}
function cursor() {
  const selection = window.getSelection();
  if (!flow.value?.contains(selection.focusNode) || !selection.isCollapsed || !selection.rangeCount || page.value<props.front.length) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.height) return;
  const delta = Math.floor(((rect.left-flow.value.getBoundingClientRect().left)/scale.value+2)/step.value);
  if (delta>=0 && delta+props.front.length!==page.value) {
    measure();
    show(delta+props.front.length);
  }
}
async function jump(index) {
  await nextTick();
  measure();
  show(props.front.length+(positions.value[index] || 0));
  await nextTick();
  const section = flow.value?.querySelector('[data-block="'+index+'"]');
  const input = section?.querySelector('[contenteditable],input');
  if (props.editable && input) input.focus({preventScroll:true});
  const rect = section?.getClientRects()[0];
  if (rect && zoom.value) canvas.value.scrollTop += rect.top-canvas.value.getBoundingClientRect().top-40;
}
watch(() => [props.layout,props.values,props.editable,props.compact],reflow,{deep:true,flush:'post'});
onMounted(() => {
  resize = new ResizeObserver(() => {
    const el = canvas.value;
    if (!el) return;
    const pad = props.compact ? 16 : 42;
    fit.value = Math.min((el.clientWidth-pad)/794,(el.clientHeight-pad)/1123,1.25);
    reflow();
  });
  resize.observe(canvas.value);
  document.addEventListener('selectionchange',cursor);
  measure();
  document.fonts?.ready.then(reflow);
});
onBeforeUnmount(() => {
  resize?.disconnect();
  cancelAnimationFrame(raf);
  document.removeEventListener('selectionchange',cursor);
});
defineExpose({ show, jump, measure, page, total });
</script>

<style scoped>
.wp-paper { display:flex; flex:1; flex-direction:column; min-width:0; min-height:0; background:#fff; }
.wp-bar,.wp-pages,.wp-foot { display:flex; align-items:center; gap:4px; }
.wp-bar { min-height:46px; padding:5px 12px; border-bottom:1px solid #dae2ed; flex-wrap:wrap; color:#415571; font-size:13px; }
.wp-pages { white-space:nowrap; font-variant-numeric:tabular-nums; }
.wp-bar :deep(button) { padding:6px; min-height:30px; }
.wp-zoom { margin-left:auto; }
.wp-canvas { background:#e8edf4; flex:1; overflow:auto; min-height:0; overscroll-behavior:contain; display:flex; padding:20px; }
.wp-boundary { flex:none; margin:auto; box-shadow:0 1px 5px #253d6322; }
.wp-sheet { background:white; width:794px; height:1123px; position:relative; transform-origin:top left; overflow:clip; color:#14181e; font:12pt/1.5 "宋体","Songti SC",SimSun,serif; }
.wp-frame { position:absolute; overflow:clip; }
.wp-flow { height:100%; width:100%; column-width:auto; column-count:1; column-fill:auto; column-gap:48px; }
.wp-block { --para-gap:8px; overflow-wrap:anywhere; }
.wp-break { break-before:column; }
.wp-choice { cursor:pointer; }
.wp-heading { font:14pt/1.5 "黑体","PingFang SC",sans-serif; break-after:avoid; padding:10px 0 28px; font-weight:600; }
.depth-1 { text-align:center; }
.depth-3 { font:12pt/1.5 "华文中宋","Songti SC",serif; padding-left:2em; }
.wp-field { position:relative; min-height:1.5em; }
.wp-inline { display:block; }
.wp-prefix { float:left; margin-left:var(--indent); }
.wp-inline :deep(.word-text div:first-child) { text-indent:0; }
.wp-fixed { text-indent:var(--indent); }
.compact.editable .wp-field { padding:6px 0; min-height:40px; }
.wp-hint { color:#7084a2; font:16px/1.5 sans-serif; }
.wp-heading input { width:100%; background:transparent; text-align:center; color:inherit; font:inherit; padding:0; border:0; outline:0; }
.marks .wp-field, .marks .wp-heading input, .design .wp-block:hover { background:#f3f7fe; outline:1px solid #d3e0f9; outline-offset:-1px; border-radius:4px; }
.wp-active .wp-field:focus-within, .wp-heading input:focus,.design .wp-active { outline:2px solid #4380ff; outline-offset:-2px; }
.wp-number { position:absolute; left:0; right:0; text-align:center; font:9pt "Times New Roman",serif; }
.wp-foot { padding:8px 14px; border-top:1px solid #dce4ee; justify-content:space-between; font-size:11px; color:#596c89; }
@media(max-width:760px) {
  .wp-canvas { padding:8px; }
  .wp-foot { font-size:10px; justify-content:center; }
  .wp-foot span:first-child { display:none; }
  .wp-bar { padding:4px 6px; min-height:40px; gap:0; font-size:12px; }
  .wp-bar :deep(button) { padding:5px; }
}
</style>
