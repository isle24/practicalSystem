<script setup>
import { computed, inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import VisitFiles from './VisitFiles.vue';

const emit = defineEmits(['choose']);
const { form, definition, editable, assessment } = inject(visitContext);
const checklist = computed(() => definition.value.checklist);
const rows = computed(() => assessment.value.rows);
const overall = computed(() => assessment.value.overall);
function toggleNoMatches() {
  form.value.no_matches = !form.value.no_matches;
  if (form.value.no_matches && overall.value === '不达标' && !form.value.survey.decision) emit('choose');
}
const resultClass = result => ({ pass: result === '已达标', fail: result === '不达标' });
</script>

<template>
  <section class="visit-block">
    <div class="check-title">
      <h3>走访检查记录表</h3>
      <small v-if="rows.length">检查表 V{{ checklist.version }} · {{ rows.length }} 个达标项</small>
    </div>
    <p v-if="!rows.length" class="visit-help">本次走访尚未填写核验记录。</p>
    <div v-else class="checks">
      <div class="guidance">
        <p v-if="editable" class="visit-help">提交时须逐项核验，勾选符合的要点。照片选填，每个要点最多 20 张，每张不超过 10 MB。</p>
        <p v-if="editable && (!overall || form.no_matches)" class="visit-help">
          {{ form.no_matches ? '已确认所有要点均不符合。' : '仅浏览不会保存核验结果。' }}
          <button type="button" class="visit-link" @click="toggleNoMatches">{{ form.no_matches ? '撤销确认' : '确认全部不符合' }}</button>
        </p>
        <p class="visit-help">加粗的关键要点有任一项未勾选，该项判为不达标。仅普通要点未勾全为待整改，全部勾选为已达标。</p>
      </div>
      <section v-for="(row, index) in rows" :key="row.name" class="check-row" :aria-label="row.name">
        <div class="check-heading">
          <strong>{{ index + 1 }}. {{ row.name }}</strong>
          <small>{{ row.value.checked.length }} / {{ row.points.length }}</small>
          <span v-if="overall" class="result" aria-live="polite" :class="resultClass(row.conclusion)">{{ row.conclusion }}</span>
          <small v-else>待核验</small>
        </div>
        <div class="points">
          <div v-for="(point, i) in row.points" :key="point.text" class="point">
            <label>
              <input v-model="row.value.checked" type="checkbox" :value="i+1" :disabled="!editable" @change="form.no_matches = false">
              <strong v-if="point.critical"><span class="critical">关键</span>{{ point.text }}</strong>
              <span v-else>{{ point.text }}</span>
            </label>
            <VisitFiles v-model="row.value.point_photo_ids[i]" :subject="point.text" label="核验照片" />
          </div>
        </div>
        <div v-if="editable || row.value.evidence || row.value.file_ids.length" class="materials">
          <label v-if="editable || row.value.evidence">
            <span>支撑材料名称<small v-if="editable">（选填）</small></span>
            <textarea v-if="editable" v-model="row.value.evidence" :aria-label="row.name + '支撑材料名称'" class="visit-input"
              rows="4" maxlength="5000" placeholder="填写材料名称或说明" @input="row.value.rich = {}" />
            <span v-else class="evidence">{{ row.value.evidence }}</span>
            <small v-if="editable" class="counter">{{ row.value.evidence.length }} / 5000</small>
          </label>
          <VisitFiles v-if="row.value.file_ids.length" :model-value="row.value.file_ids" kind="archive" label="原佐证材料" />
        </div>
      </section>
      <section class="overall" aria-label="总体结论">
        <div class="check-heading" aria-live="polite">
          <strong>总体结论</strong>
          <template v-if="overall">
            <small>{{ assessment.failed }} 项不达标</small>
            <span class="result" :class="resultClass(overall)">{{ overall }}</span>
          </template>
          <small v-else>待核验</small>
        </div>
        <div v-if="overall === '不达标'" class="decision-line">
          <span>不达标处理{{ editable ? '（提交时必选）' : '' }}</span>
          <strong>{{ form.survey.decision || '未选择' }}</strong>
          <button v-if="editable" type="button" class="visit-link" @click="emit('choose')">{{ form.survey.decision ? '更改处理方式' : '选择处理方式' }}</button>
        </div>
        <p class="visit-help">有 {{ checklist.fail_threshold }} 项及以上不达标，基地判为不达标。全部达标为已达标，其他情况为待整改。总体结论即本次走访的最终结论。</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.checks { display:grid; gap:16px; grid-template-columns:minmax(0,1fr); container-type:inline-size; }
.check-title { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 12px; }
.guidance { display:grid; gap:4px; }
.overall { border:1px solid var(--visit-line); border-radius:var(--app-radius,12px); overflow:hidden; }
.decision-line { display:flex; align-items:center; flex-wrap:wrap; gap:6px 12px; padding:10px 14px 0; }
.decision-line button { margin-left:auto; }
.overall .visit-help { padding:10px 14px; }
.critical { display:inline-block; font-size:11px; font-weight:600; line-height:1.5; vertical-align:1px; margin-right:6px; padding:0 5px; border:1px solid currentColor; border-radius:4px; color:var(--visit-accent); }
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
.point label { display:flex; align-items:flex-start; gap:9px; padding-block:5px; cursor:pointer; min-width:0; }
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
