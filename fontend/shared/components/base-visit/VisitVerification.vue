<script setup>
import { computed, inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import VisitFiles from './VisitFiles.vue';

const { form, definition, editable } = inject(visitContext);
const rows = computed(() => Object.entries(definition.value.checks).map(([key, [name, points]]) => {
  const value = form.value.verification[key];
  const n = value?.checked.length || 0;
  return { key, name, points, value, n, conclusion: !n ? '不达标' : n === points.length ? '已达标' : '待整改' };
}));
</script>

<template>
  <section class="visit-block">
    <h3>走访核验记录表</h3>
    <p class="visit-help"><template v-if="editable">提交前请核验全部六项，勾选符合的要点。每个要点的照片选填，每张不超过 10 MB。</template>每项未勾选为不达标，部分勾选为待整改，全部勾选为已达标。</p>
    <p v-if="!rows[0].value">本次走访尚未填写核验记录。</p>
    <div v-else class="checks">
      <section v-for="(row, index) in rows" :key="row.key" class="check-row" :aria-label="row.name">
        <div class="check-heading">
          <strong>{{ index + 1 }}. {{ row.name }}</strong>
          <small>{{ row.n }} / {{ row.points.length }}</small>
          <span class="result" aria-live="polite" :class="{ pass: row.n === row.points.length, fail: !row.n }">{{ row.conclusion }}</span>
        </div>
        <div class="points">
          <div v-for="(point, i) in row.points" :key="point" class="point">
            <label>
              <input v-model="row.value.checked" type="checkbox" :value="i+1" :disabled="!editable">
              <span>{{ point }}</span>
            </label>
            <VisitFiles v-model="row.value.point_photo_ids[i]" :subject="point" label="核验照片" />
          </div>
        </div>
        <div v-if="editable || row.value.evidence || row.value.file_ids.length" class="materials">
          <label v-if="editable || row.value.evidence">
            <span>佐证材料名称<small v-if="editable">（选填）</small></span>
            <textarea v-if="editable" v-model="row.value.evidence" :aria-label="row.name + '佐证材料名称'" class="visit-input"
              rows="4" maxlength="5000" placeholder="填写材料名称或说明" @input="row.value.rich = {}" />
            <span v-else class="evidence">{{ row.value.evidence }}</span>
            <small v-if="editable" class="counter">{{ row.value.evidence.length }} / 5000</small>
          </label>
          <VisitFiles v-if="row.value.file_ids.length" :model-value="row.value.file_ids" kind="archive" label="原佐证材料" />
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.checks { display:grid; gap:16px; grid-template-columns:minmax(0,1fr); container-type:inline-size; }
.check-row { display:grid; grid-template-columns:minmax(0,1.65fr) minmax(230px,1fr); border:1px solid var(--visit-line); border-radius:var(--app-radius,12px); overflow:hidden; background:color-mix(in srgb,var(--visit-surface) 72%,transparent); }
.check-heading { grid-column:1/-1; display:flex; gap:10px; align-items:center; padding:10px 14px; background:var(--visit-tint); }
.check-heading small { margin-left:auto; font-variant-numeric:tabular-nums; white-space:nowrap; }
.result { flex:none; color:var(--warning,var(--app-warning,#ab5a06)); padding:3px 9px; font-size:12px; font-weight:600; border-radius:20px; background:color-mix(in srgb, currentColor 9%, var(--visit-surface)); }
.result.pass { color:var(--success,var(--app-success,#138057)); }
.result.fail { color:var(--visit-danger); }
.points { min-width:0; padding:2px 14px; }
.points:last-child { grid-column:1/-1; }
.point { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:8px 12px; padding:8px 0; }
.point + .point { border-top:1px solid var(--visit-line); }
.point label { display:flex; align-items:flex-start; gap:9px; padding-block:5px; cursor:pointer; }
.point input { flex:none; margin:3px 0 0; width:17px; height:17px; accent-color:var(--visit-accent); }
.materials { display:grid; gap:8px; padding:14px; align-content:start; border-left:1px solid var(--visit-line); min-width:0; }
.materials label { display:grid; gap:7px; }
.materials textarea { line-height:1.65; }
.materials label:focus-within > span { color:var(--visit-accent); }
.materials .counter { justify-self:end; font-variant-numeric:tabular-nums; }
.evidence { white-space:pre-wrap; }
@container (max-width:680px) {
  .check-row { grid-template-columns:minmax(0,1fr); }
  .check-heading { padding:10px 12px; gap:7px; }
  .points { padding-inline:12px; }
  .materials { padding:12px; border-left:0; border-top:1px solid var(--visit-line); }
  .point { padding-block:6px; gap:8px; }
  .point label { line-height:1.6; align-self:stretch; padding-block:10px; }
}
</style>
