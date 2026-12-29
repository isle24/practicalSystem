<script setup>
import { ref, useId, watch } from 'vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import OperationDialog from './OperationDialog.vue';
import { visits } from '../api/baseVisits';

const props = defineProps({ visible: Boolean });
defineEmits(['close']);
const id = useId();
const reminder = ref(null);
const saving = ref(false), message = ref(''), error = ref('');
const units = [{ label: '天', minutes: 1440 }, { label: '小时', minutes: 60 }, { label: '分钟', minutes: 1 }];

watch(() => props.visible, async (visible, _, onCleanup) => {
  if (!visible) return;
  reminder.value = null;
  message.value = error.value = '';
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    const data = await visits.get('reminder-settings', {}, controller.signal);
    if (controller.signal.aborted) return;
    const unit = units.find(item => data.minutes % item.minutes === 0).minutes;
    reminder.value = { amount: data.minutes / unit, unit };
  } catch (e) {
    if (!controller.signal.aborted) error.value = e.message;
  }
}, { immediate: true });

async function save() {
  if (saving.value) return;
  message.value = error.value = '';
  const minutes = reminder.value.amount * reminder.value.unit;
  saving.value = true;
  try {
    await visits.post('reminder-settings', { minutes });
    message.value = '提醒设置已保存。';
  } catch (e) {
    error.value = e.message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <OperationDialog :visible="visible" title="基地巡查提醒设置" dialog-class="visit-reminder-settings" :busy="saving" @close="$emit('close')">
    <form :id="id" method="post" action="/api/base-visit/reminder-settings" aria-label="基地巡查提醒时间"
      @submit.prevent="save" @input="message = error = ''">
      <p v-if="!reminder && !error" role="status">正在读取提醒设置…</p>
      <template v-if="reminder">
        <p>走访开始前，系统向走访人员、主管院长和联系人账号各提醒一次。同一账号只收一次。</p>
        <fieldset :disabled="saving">
          <legend>走访前提醒</legend>
          <p :id="id + '-hint'">默认提前 1 小时。可提前 1 分钟至 365 天，填写整数。</p>
          <div class="reminder-row">
            <label :for="id + '-amount'"><FormFieldLabel required>提前时间</FormFieldLabel></label>
            <input :id="id + '-amount'" v-model.number="reminder.amount" name="amount" type="number" inputmode="numeric"
              min="1" :max="525600 / reminder.unit" step="1" required :aria-describedby="id + '-hint'">
            <select v-model.number="reminder.unit" name="unit" aria-label="提前时间单位" required>
              <option v-for="unit in units" :key="unit.minutes" :value="unit.minutes">{{ unit.label }}</option>
            </select>
          </div>
        </fieldset>
        <p>保存后，本校尚未提醒的走访按新时间提醒。已过提醒时间的不补发，已提醒的场次不重复发送。新增安排、增减人员时仍会立即发出企业微信通知。</p>
      </template>
      <p v-if="error" :id="id + '-error'" role="alert">{{ error }}</p>
      <p v-if="message" role="status">{{ message }}</p>
    </form>
    <template #footer>
      <el-button :disabled="saving" @click="$emit('close')">关闭</el-button>
      <el-button v-if="reminder" type="primary" native-type="submit" :form="id" :loading="saving">保存提醒设置</el-button>
    </template>
  </OperationDialog>
</template>

<style scoped>
:global(.operation-dialog.visit-reminder-settings) { width: min(520px, calc(100vw - 48px)); }
form { display: grid; gap: 14px; min-height: 0; padding: 18px; overflow: auto; }
fieldset { display: grid; gap: 12px; min-width: 0; margin: 0; padding: 12px; border: 1px solid var(--line); border-radius: var(--control-radius); }
legend { font-size: 14px; font-weight: 600; }
p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.65; }
.reminder-row { display: grid; grid-template-columns: 134px minmax(0, 1fr) 92px; gap: 8px; align-items: center; font-size: 14px; }
input, select { min-width: 0; min-height: var(--control-height, 36px); padding: 0 10px; border: 1px solid var(--line); border-radius: var(--control-radius); font: inherit; background: var(--surface); color: var(--text); }
input:focus-visible, select:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
input:is(:user-invalid, [aria-invalid="true"]) { border-color: var(--danger); }
[role="alert"] { color: var(--danger); }
@media (max-width: 470px) {
  .reminder-row { grid-template-columns: minmax(0, 1fr) 92px; }
  label { grid-column: 1 / -1; }
}
@media (pointer: coarse) { input, select { min-height: 48px; font-size: 1rem; } }
</style>
