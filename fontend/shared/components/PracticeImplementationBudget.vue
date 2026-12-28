<script setup>
import { computed, ref, useId, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({ request: Function, projectId: [Number,String], arrangementId: [Number,String], entityId: [Number,String], academicYear: String, courseKey: String, amount: [Number,String], lineCount: Number, invalidAmount: Boolean, readonly: Boolean });
const budgetYear = defineModel('budgetYear', { type: String });
const yearHelp = useId();
const yearOptions = ref([]);
const years = computed(() => yearOptions.value.length ? yearOptions.value : (budgetYear.value ? [{ year:budgetYear.value }] : []));
const emit = defineEmits(['loaded','blocked']);
const retry = ref(0);
const balance = ref(null), error = ref(''), loading = ref(false);
const money = n => (Number(n || 0) / 100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const amountCents = computed(() => Math.round(Number(props.amount || 0) * 100));
const remaining = computed(() => balance.value?.configured && !props.invalidAmount ? balance.value.available_cents - amountCents.value : null);
const over = computed(() => remaining.value != null && remaining.value < 0);
const blockReason = computed(() => {
  if (props.invalidAmount) return '金额须为非负数，最多保留两位小数';
  if (!(Number(props.amount)>0)) return '';
  if (loading.value || !balance.value && !error.value) return '请等候经费余额核对完成';
  if (error.value) return '经费余额未能读取，请重新查询';
  if (!balance.value?.configured) return balance.value?.reason || '该年度尚未核定学院预算';
  return over.value ? '本次申请金额超过学院剩余可用预算，请调整后提交' : '';
});
watch(blockReason, reason => emit('blocked',reason),{immediate:true,flush:'sync'});
watch(() => [props.projectId, props.arrangementId], () => { yearOptions.value = []; });
watch(() => [retry.value,props.request,props.projectId,props.arrangementId,props.entityId,props.academicYear,props.courseKey,budgetYear.value], async (_,__,onCleanup) => {
  let current = true; onCleanup(() => { current=false; });
  balance.value=null; error.value=''; loading.value=false; emit('loaded', null);
  if ((!props.projectId && !props.arrangementId) || !props.academicYear || !props.request) return;
  const q = new URLSearchParams({academic_year:props.academicYear});
  if (budgetYear.value) q.set('budget_year',budgetYear.value);
  if (props.projectId) q.set('project_id',props.projectId);
  if (props.arrangementId) q.set('arrangement_id',props.arrangementId);
  if (props.entityId) q.set('id',props.entityId);
  if (props.courseKey) q.set('education_course_key',props.courseKey);
  loading.value=true;
  try {
    const r=await props.request(`/${props.projectId?'social-practice':'internship'}/implementation-budget?${q}`);
    if (!current) return;
    if (!budgetYear.value) budgetYear.value = r.budget_year;
    yearOptions.value = r.budget_years.map(year => ({ year, unallocated: !r.allocated_years.includes(year) }));
    balance.value=r; emit('loaded',r);
  } catch(e) { if(current) error.value=e.message || '经费余额未能加载'; }
  finally { if(current) loading.value=false; }
},{immediate:true});
</script>
<template>
  <div class="funds-year">
    <label>
      <FormFieldLabel :required="readonly ? undefined : true">预算年度</FormFieldLabel>
      <output v-if="readonly">{{ budgetYear ? budgetYear + ' 年' : '未记录' }}</output>
      <select v-else v-model="budgetYear" required :aria-describedby="yearHelp" :disabled="!yearOptions.length">
        <option v-for="option in years" :key="option.year" :value="option.year" :disabled="option.unallocated && option.year !== budgetYear">
          {{ option.year }} 年{{ option.unallocated ? '（未核定）' : '' }}
        </option>
      </select>
    </label>
    <small v-if="!readonly" :id="yearHelp">默认当前自然年。提交后占用所选年度的学院预算，学年仅用于关联项目。</small>
  </div>
  <div v-if="lineCount != null" class="practice-funds funds-preview" aria-live="polite" :aria-busy="loading">
    <dl class="funds-metrics">
      <div><dt>学院剩余可用预算</dt><dd>{{ balance?.configured ? money(balance.available_cents) : '—' }} <small v-if="balance?.configured">元</small></dd></div>
      <div><dt>明细合计（{{ lineCount }} 条）</dt><dd>{{ invalidAmount ? '—' : money(amountCents) }} <small v-if="!invalidAmount">元</small></dd></div>
      <div :class="{ 'is-negative': remaining < 0, 'is-funded': remaining != null && remaining >= 0 }"><dt>申请后学院剩余（预览）</dt><dd>{{ remaining == null ? '—' : money(remaining) }} <small v-if="remaining != null">元</small></dd></div>
    </dl>
    <div class="funds-feedback">
      <span v-if="loading">正在读取年度学院余额…</span>
      <span v-else-if="error" role="alert">{{ error }} <button type="button" @click="retry++">重新查询余额</button></span>
      <span v-else-if="invalidAmount" role="alert">{{ blockReason }}</span>
      <span v-else-if="!balance">选择项目和学年后显示可用经费</span>
      <span v-else-if="!balance.configured">{{ balance.reason || '该年度尚未核定学院预算' }}</span>
      <span v-else-if="remaining < 0" role="alert">超出学院剩余可用预算 {{ money(-remaining) }} 元，请调整明细后提交。</span>
      <span v-else>学院总预算 {{ money(balance.college_limit_cents) }} 元，实习和社会实践合计已占用 {{ money(balance.college_used_cents) }} 元（含待审批预扣）。草稿不占用经费。</span>
      <button v-if="balance" type="button" @click="retry++">刷新余额</button>
    </div>
  </div>
  <div v-else class="practice-funds" aria-live="polite">
    <span v-if="loading">正在读取年度学院余额…</span>
    <span v-else-if="error" role="alert">{{ error }} <button type="button" @click="retry++">重新查询余额</button></span>
    <template v-else-if="balance">
      <span>学院剩余可用预算 <strong>{{ balance.configured ? money(balance.available_cents) + ' 元' : '—' }}</strong> <button type="button" @click="retry++">刷新余额</button></span>
      <small v-if="balance.reason">{{ balance.reason }}</small><small v-else>实习和社会实践共用，提交审核时预扣。<template v-if="Number(amount)>0 && !over">申请后学院剩余 {{ money(remaining) }} 元。</template></small>
      <b v-if="over" role="alert">本次申请超出可用经费 {{ money(-remaining) }} 元</b>
    </template>
    <span v-else>选择项目和学年后显示可用经费</span>
  </div>
</template>
<style scoped>
.funds-year { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin-block: 6px 10px; }
.funds-year label { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.funds-year select { min-height: 36px; min-width: 112px; max-width: 100%; padding: 4px 8px; border: 1px solid var(--impl-control-line,var(--el-border-color,#a8b2c2)); border-radius: var(--impl-radius,4px); color: inherit; background: var(--impl-paper,var(--el-bg-color,#fff)); font: inherit; }
.funds-year small { color: var(--impl-muted,var(--el-text-color-secondary,#546575)); font-size: 12px; }
.practice-funds{display:grid;gap:4px;margin:8px 0 12px;padding:8px 12px;border-inline-start:3px solid var(--el-color-primary,#28629a);color:var(--el-text-color-primary,#243242);font-size:14px}.practice-funds strong,.practice-funds b{font-variant-numeric:tabular-nums}.practice-funds small{color:var(--el-text-color-secondary,#546575)}.practice-funds b,.practice-funds [role=alert]{color:var(--el-color-danger,#a33b32)}

.practice-funds button { background: none; border: 0; font: inherit; color: var(--impl-accent,var(--el-color-primary,#28629a)); cursor: pointer; }
.practice-funds.funds-preview { display: grid; gap: 8px; margin: 0; border: 0; padding: 0; color: var(--impl-ink); }
.funds-metrics { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 12px; padding: 12px; border: 1px solid color-mix(in srgb,var(--impl-accent) 25%,var(--impl-line)); border-radius: var(--impl-radius); margin: 0; background: color-mix(in srgb,var(--impl-accent) 4%,var(--impl-paper)); }
.funds-metrics > div { min-width: 0; padding-inline-start: 10px; border-inline-start: 3px solid var(--impl-control-line); }
.funds-metrics > div:first-child { border-color: var(--impl-accent); }
.funds-metrics dt,.funds-feedback,.funds-metrics small { font-size: 12px; color: var(--impl-muted); }
.funds-metrics dd { margin: 2px 0 0; font-size: 17px; font-variant-numeric: tabular-nums; font-weight: 600; overflow-wrap: anywhere; }
.funds-metrics .is-funded { border-color: var(--success, var(--app-success, #17805e)); }
.funds-metrics .is-negative, .funds-feedback [role=alert] { color: var(--impl-danger); }
.funds-metrics .is-negative { border-color: currentColor; }
@container implementation (max-width: 560px) {
  .funds-metrics { grid-template-columns: 1fr; gap: 8px; }
  .funds-metrics > div { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .funds-metrics dd { margin: 0; text-align: end; }
}
</style>
