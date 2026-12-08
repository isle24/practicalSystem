<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({ form: { type: Object, required: true }, request: { type: Function, required: true }, standalone: Boolean });
const safetyTypes = ['safety_agreement', 'insurance', 'emergency_plan', 'parent_notice'];
const target = computed(() => {
  if (!safetyTypes.includes(props.form.material_type)) return '';
  if (props.form.project_id) return 'project_id=' + encodeURIComponent(props.form.project_id);
  return props.form.declaration_id ? 'declaration_id=' + encodeURIComponent(props.form.declaration_id) : '';
});
const details = ref(null), purchase = ref(null), name = ref(''), identity = ref('');
const loading = ref(false), error = ref(''), retry = ref(0), sending = ref(false), message = ref('');
let generation = 0;
onBeforeUnmount(() => { generation++; });
watch([target, () => props.form.material_type, () => props.form.id, retry], async ([query], _, cleanup) => {
  generation++;
  let current = true;
  cleanup(() => { current = false; });
  details.value = null;
  purchase.value = null;
  name.value = identity.value = error.value = message.value = '';
  sending.value = false;
  loading.value = Boolean(query);
  if (!query) return;
  try {
    const data = await props.request('/social-practice/insurance-choice?' + query);
    if (!current) return;
    details.value = data;
    purchase.value = data.purchase;
  } catch (e) {
    if (current) error.value = e.message;
  } finally {
    if (current) loading.value = false;
  }
}, { immediate: true, flush: 'sync' });
watch(purchase, value => {
  if (value !== true) name.value = identity.value = '';
}, { flush: 'sync' });

function submitFields() {
  if (loading.value) throw new Error('正在核对本人保险信息，请稍候');
  if (error.value) throw new Error('请先重新读取本人保险信息');
  if (!details.value?.enabled) return {};
  if (details.value.readonly_reason) {
    if (details.value.purchase == null) throw new Error(details.value.readonly_reason);
    return {};
  }
  if (purchase.value == null) throw new Error('提交安全材料前请选择本人是否参加统一购买保险');
  const fields = { insurance_purchase: purchase.value };
  if (!purchase.value) return fields;
  if (details.value.identity_unavailable_reason) throw new Error(details.value.identity_unavailable_reason);
  if (!details.value.insured_name) {
    if (!name.value.trim()) throw new Error('请补充本人姓名');
    fields.insured_name = name.value.trim();
  }
  if (!details.value.identity_masked) {
    if (!/^(?:\d{15}|\d{17}[\dXx])$/.test(identity.value.trim())) throw new Error('请填写本人 15 位或 18 位居民身份证号码');
    fields.identity_number = identity.value.trim().toUpperCase();
  }
  return fields;
}
defineExpose({ submitFields });

async function confirmChoice() {
  if (sending.value || !details.value?.can_confirm) return;
  const context = generation;
  message.value = '';
  sending.value = true;
  try {
    const fields = submitFields();
    await props.request('/social-practice/save-insurance-choice', { method: 'POST', body: JSON.stringify({ ...Object.fromEntries(new URLSearchParams(target.value)), ...fields }) });
    if (context === generation) { retry.value++; message.value = '本人保险意愿已保存'; }
  } catch (e) { if (context === generation) message.value = e.message; }
  finally { if (context === generation) sending.value = false; }
}
</script>

<template>
  <div v-if="error || (details?.enabled && (!standalone || details.can_confirm || details.readonly_reason)) || message" class="insurance-block">
  <p v-if="error" class="insurance-error" role="alert">{{ error }} <button type="button" @click="retry++">重新读取</button></p>
  <p v-else-if="details?.readonly_reason" role="status">{{ details.purchase == null ? '学生尚未登记购保意愿' : details.purchase ? '学生已选择参加统一购保' : '学生已选择不参加统一购保' }}。{{ details.readonly_reason }}</p>
  <fieldset v-else-if="details?.enabled && (!standalone || details.can_confirm)" class="insurance-choice" :disabled="sending">
    <legend>本人保险意愿</legend>
    <label>
      <FormFieldLabel :submit-required="!standalone" :required="standalone || undefined" :help="standalone ? '仅登记本人意愿，其他成员需各自确认。' : '仅登记本人意愿，正式提交安全材料时生效。'">是否参加项目统一购买保险</FormFieldLabel>
      <select v-model="purchase">
        <option :value="null" disabled>请选择本人意愿</option>
        <option :value="true">是，参加统一购买</option>
        <option :value="false">否，不参加</option>
      </select>
    </label>
    <template v-if="purchase === true">
      <label>
        <FormFieldLabel :submit-required="!details.insured_name" :help="details.insured_name ? '已从本人档案带入' : '按本人有效身份证填写，最多 80 字。'">投保姓名</FormFieldLabel>
        <output v-if="details.insured_name">{{ details.insured_name }}</output>
        <input v-else v-model.trim="name" maxlength="80" autocomplete="off" placeholder="填写本人姓名">
      </label>
      <label>
        <FormFieldLabel :submit-required="!details.identity_masked" :help="details.identity_masked ? '已核对本人证件，号码仅脱敏展示。' : '填写 15 位或 18 位居民身份证号码，末位可以为 X。'">身份证号码</FormFieldLabel>
        <output v-if="details.identity_masked">{{ details.identity_masked }}</output>
        <span v-else-if="details.identity_unavailable_reason" class="insurance-error" role="alert">{{ details.identity_unavailable_reason }}</span>
        <input v-else v-model.trim="identity" maxlength="18" autocomplete="off" spellcheck="false" placeholder="填写本人身份证号码">
      </label>
    </template>
    <button v-if="standalone" type="button" :disabled="purchase === true && Boolean(details.identity_unavailable_reason)" @click="confirmChoice">{{ sending ? '正在保存' : '保存本人保险意愿' }}</button>
  </fieldset>
  <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>

<style scoped>
.insurance-block { min-width: 0; }
.insurance-choice { min-width: 0; margin: 0; padding: 8px 12px 12px; border: 1px solid var(--line, var(--app-line)); border-radius: 6px; display: grid; gap: 10px; }
.insurance-choice legend { padding: 0 4px; font-weight: 600; }
.insurance-choice label { display: grid; gap: 4px; min-width: 0; }
.insurance-choice :is(select, input, output) { box-sizing: border-box; width: 100%; min-width: 0; padding: 7px 9px; color: inherit; font: inherit; }
.insurance-choice :is(select, input) { border: 1px solid var(--line, var(--app-line)); border-radius: 5px; background: var(--surface, var(--app-surface)); }
.insurance-choice output { background: var(--surface-2, var(--app-surface-muted)); }
.insurance-error { margin: 0; color: var(--danger, var(--app-danger)); }
.insurance-error button { color: inherit; }
.insurance-choice button { justify-self: start; min-height: 36px; padding: 6px 10px; border: 1px solid var(--line, var(--app-line)); border-radius: 5px; color: var(--primary-ink, var(--app-primary)); background: var(--surface, var(--app-surface)); font: inherit; cursor: pointer; }
</style>
