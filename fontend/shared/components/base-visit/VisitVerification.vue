<script setup>
import { computed, inject, shallowReactive } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import WordText from '../word/WordText.vue';
import WordTools from '../word/WordTools.vue';
import VisitFiles from './VisitFiles.vue';

const { form, definition, editable } = inject(visitContext);
const inputs = shallowReactive({});
const rows = computed(() => Object.entries(definition.value.checks).map(([key, [name, points]]) => {
  const value = form.value.verification[key];
  const n = value?.checked.length || 0;
  return { key, name, points, value, n, conclusion: !n ? '不达标' : n === points.length ? '已达标' : '待整改' };
}));
function evidence(row, value) {
  row.evidence = value.text;
  row.rich = { evidence: value.paragraphs };
}
</script>

<template>
  <section class="visit-block">
    <h3>走访核验记录表</h3>
    <p class="visit-help"><template v-if="editable">提交前请核验全部六项，逐项勾选符合的要点。</template>每行未勾选为不达标，部分勾选为待整改，全部勾选为已达标。</p>
    <p v-if="!rows[0].value">本次走访尚未填写核验记录。</p>
    <div v-else class="checks">
      <div class="check-head"><span class="serial">序号</span><span>达标项</span><span>核验要点</span><span>核验结论</span><span>佐证材料名称及编号{{ editable ? '（选填）' : '' }}</span></div>
      <section v-for="(row, index) in rows" :key="row.key" class="check-row" :aria-label="row.name">
        <span class="serial">{{ index + 1 }}</span>
        <strong><span class="mobile-serial">{{ index + 1 }}. </span>{{ row.name }}</strong>
        <div class="points">
          <label v-for="(point, i) in row.points" :key="point">
            <input v-model="row.value.checked" type="checkbox" :value="i+1" :disabled="!editable">
            <span>{{ point }}</span>
          </label>
        </div>
        <div class="result" aria-live="polite"><strong :class="{ pass: row.n === row.points.length, fail: !row.n }">{{ row.conclusion }}</strong><small>{{ row.n }} / {{ row.points.length }} 项</small></div>
        <div class="materials">
          <small class="evidence-title">佐证材料名称及编号{{ editable ? '（选填）' : '' }}</small>
          <div v-if="editable || row.value.evidence" :class="{ 'evidence-editor': editable }">
            <WordTools v-if="editable" :input="inputs[row.key]" />
            <WordText :label="row.name + '佐证材料名称及编号'" :value="row.value.evidence" :paragraphs="row.value.rich?.evidence"
              :editable="editable" hint="填写材料名称及编号" @focus="inputs[row.key] = $event" @change="evidence(row.value, $event)" />
          </div>
          <small v-if="editable" :class="{ danger: Array.from(row.value.evidence).length > 5000 }">{{ Array.from(row.value.evidence).length }} / 5000</small>
          <VisitFiles v-model="row.value.file_ids" label="佐证材料" />
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.checks { border:1px solid var(--visit-line); border-radius:8px; min-width:0; container-type:inline-size; }
.check-row,.check-head { display:grid; grid-template-columns:50px 114px minmax(0,1.06fr) 92px minmax(0,1fr); }
.check-head { background:var(--visit-tint); font-weight:600; }
.check-row { border-top:1px solid var(--visit-line); }
.check-row > *,.check-head > * { min-width:0; padding:12px; }
.check-row > :not(:first-child),.check-head > :not(:first-child) { border-left:1px solid var(--visit-line); }
.points,.materials { display:grid; align-content:start; gap:7px; }
.points label { display:flex; align-items:flex-start; gap:7px; padding:2px 0; }
.points input { margin:3px 0 0; width:16px; height:16px; flex:none; accent-color:var(--visit-accent); }
.result { text-align:center; display:flex; align-items:center; flex-direction:column; gap:5px; }
.result strong { color:var(--warning,#ab5a06); }
.result .pass { color:var(--success,#138057); }
.result .fail { color:var(--visit-danger); }
.materials { grid-template-columns:minmax(0,1fr); }
.evidence-editor { border:1px solid var(--visit-line); border-radius:6px; overflow:hidden; }
.evidence-editor:focus-within { border-color:var(--visit-accent); }
.evidence-editor :deep(.word-text) { min-height:80px; max-height:240px; overflow:auto; padding:9px; }
.evidence-editor :deep(.wp-tools) { background:#f4f7fb; flex-wrap:wrap; padding:4px; border-bottom:1px solid #dfe7ef; }
.evidence-editor :deep(.wp-tools select) { min-width:60px; font-size:13px; height:30px; }
.check-row > .serial,.check-head > .serial { padding-inline:2px; text-align:center; }
.evidence-title,.mobile-serial { display:none; }
@container (max-width:740px) {
  .check-head,.serial { display:none; }
  .mobile-serial { display:inline; }
  .check-row { grid-template-columns:minmax(0,1fr) auto; }
  .check-row:nth-child(2) { border-top:0; }
  .check-row > :not(:first-child) { border-left:0; }
  .check-row > strong,.result { background:var(--visit-tint); }
  .check-row > .result { grid-column:2; grid-row:1; flex-direction:row; gap:7px; }
  .points,.materials { grid-column:1/-1; }
  .points label { padding:5px 0; }
  .check-row > .materials { padding-top:0; }
  .evidence-title { display:block; }
}
</style>
