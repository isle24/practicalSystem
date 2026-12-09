<script setup>
import { computed, ref, watchEffect } from 'vue';
import { CalendarDays } from '@lucide/vue';
import FormFieldLabel from './FormFieldLabel.vue';

const props = defineProps({ field: { type: Object, required: true }, native: Boolean, chineseDate: Boolean, rangeLabel: String });
const model = defineModel({ type: String, default: '' });
const dateInput = ref(null);
const date = computed(() => model.value.slice(0, 10));
const dateLabel = computed(() => date.value.replace(/^(\d+)-(\d+)-(\d+)$/, '$1年$2月$3日'));
const hour = computed(() => model.value.slice(11, 13));
const minute = computed(() => model.value.slice(14, 16));
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'));
const hours = minutes.slice(0, 24);
watchEffect(() => dateInput.value?.setCustomValidity(props.field.error || ''));

function openCalendar(event) {
  event.currentTarget.showPicker?.();
}

function isDateDisabled(day) {
  const { min, max } = props.field;
  return Boolean(
    (min && day < new Date(`${min.slice(0, 10)}T00:00:00`))
    || (max && day > new Date(`${max.slice(0, 10)}T23:59:59.999`))
  );
}

function outsideWindow(time) {
  const value = `${date.value}T${time}` + (props.field.defaultTime && time.length === 5 ? ':00' : '');
  const { min, max } = props.field;
  return value < min.slice(0, value.length) || Boolean(max && value > max.slice(0, value.length)) || value === props.field.exclusive;
}

function changeDate(day) {
  if (props.field.defaultTime) {
    model.value = day ? day + model.value.slice(10) : '';
  } else {
    changeTime(day, hour.value, minute.value);
  }
}

function changeTime(day, selectedHour, selectedMinute) {
  if (!day) {
    model.value = '';
    return;
  }
  if (props.field.defaultTime) {
    model.value = selectedHour ? `${day}T${selectedHour}:${selectedMinute || '00'}` : day;
    return;
  }
  const { min, max } = props.field;
  let value = `${day}T${selectedHour || '00'}:${selectedMinute || '00'}`;
  if (day === min.slice(0, 10) && value < min) value = min;
  if (day === max.slice(0, 10) && value > max) value = max;
  model.value = value;
}
</script>

<template>
  <fieldset class="plan-date-field" :aria-label="rangeLabel ? field.label : undefined" :aria-invalid="chineseDate && field.error ? 'true' : undefined">
    <legend v-if="!rangeLabel"><FormFieldLabel :required="field.defaultTime ? true : undefined" :submit-required="!field.defaultTime" :help="field.help" :error="field.error">{{ field.label }}</FormFieldLabel></legend>
    <div class="plan-date-controls" :class="{ 'plan-date-controls--chinese': chineseDate, 'plan-date-controls--range': rangeLabel }">
      <span v-if="rangeLabel" class="plan-date-range-label" aria-hidden="true">{{ rangeLabel }}</span>
      <component
        :is="'ElDatePicker'"
        v-if="chineseDate"
        class="plan-date-picker"
        :model-value="date"
        :name="field.key"
        :aria-label="`${field.label}日期`"
        :disabled-date="isDateDisabled"
        :editable="false"
        format="YYYY年MM月DD日"
        value-format="YYYY-MM-DD"
        placeholder="年月日"
        @update:model-value="changeDate"
        @keydown.delete.prevent="changeDate('')"
      />
      <span v-else class="plan-native-date" :class="{ 'is-empty': !date }">
        <span aria-hidden="true">{{ dateLabel || '选择日期' }}</span>
        <CalendarDays :size="16" aria-hidden="true" />
        <input ref="dateInput" type="date" :name="field.key" :aria-label="`${field.label}日期`" :aria-invalid="Boolean(field.error)" :required="Boolean(field.defaultTime)" :value="date" :min="field.min.slice(0, 10)" :max="field.max.slice(0, 10)"
          @click="openCalendar" @keydown.enter.prevent="openCalendar" @keydown.space.prevent="openCalendar" @input="changeDate($event.target.value)">
      </span>
      <select v-if="native" :aria-label="`${field.label}小时`" :value="hour" :disabled="!date" @change="changeTime(date, $event.target.value, minute)">
        <option value="">时</option>
        <option v-for="value in hours" :key="value" :disabled="outsideWindow(value)" :value="value">{{ value }}</option>
      </select>
      <component :is="'ElSelect'" v-else :model-value="hour" :disabled="!date" :clearable="Boolean(field.defaultTime)" :persistent="false" :aria-label="`${field.label}小时`" placeholder="时" @change="value => changeTime(date, value, minute)">
        <component :is="'ElOption'" v-for="value in hours" :key="value" :value="value" :label="value" :disabled="outsideWindow(value)" />
      </component>
      <span aria-hidden="true">:</span>
      <select v-if="native" :aria-label="`${field.label}分钟`" :value="minute" :disabled="!hour" @change="changeTime(date, hour, $event.target.value)">
        <option value="" disabled>分</option>
        <option v-for="value in minutes" :key="value" :value="value" :disabled="outsideWindow(`${hour}:${value}`)">{{ value }}</option>
      </select>
      <component :is="'ElSelect'" v-else :model-value="minute" :disabled="!hour" :persistent="false" :aria-label="`${field.label}分钟`" placeholder="分" @change="value => changeTime(date, hour, value)">
        <component :is="'ElOption'" v-for="value in minutes" :key="value" :value="value" :label="value" :disabled="outsideWindow(`${hour}:${value}`)" />
      </component>
    </div>
    <small v-if="rangeLabel && field.error" class="plan-date-range-error" role="alert">{{ field.error }}</small>
  </fieldset>
</template>

<style scoped>
.plan-date-field { min-width: 0; margin: 0; padding: 0; border: 0; container-type: inline-size; }
.plan-date-field legend { padding: 0 0 6px; }
.plan-date-controls { display: grid; grid-template-columns: minmax(0, 1fr) 62px auto 62px; align-items: center; gap: 4px; }
.plan-date-controls--chinese { grid-template-columns: minmax(0, 1fr) 56px auto 56px; }
.plan-date-controls :deep(.plan-date-picker) { --el-date-editor-width: 100%; --el-input-height: var(--control-height, 36px); min-width: 0; }
.plan-date-controls--chinese :deep(.el-input__wrapper), .plan-date-controls :deep(.el-select__wrapper) { padding-inline: 7px; }
.plan-native-date, .plan-date-controls select { min-width: 0; width: 100%; height: var(--control-height, 36px); box-sizing: border-box; padding: 0 8px; border: 1px solid var(--line, var(--app-line)); border-radius: var(--control-radius, 6px); background: var(--surface, var(--app-surface)); color: inherit; font: inherit; }
.plan-native-date { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 4px; white-space: nowrap; }
.plan-native-date.is-empty, .plan-native-date svg { color: var(--project-muted); }
.plan-native-date svg { flex: none; }
.plan-native-date input { position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box; margin: 0; opacity: 0; cursor: pointer; }
.plan-native-date input::-webkit-calendar-picker-indicator { position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box; margin: 0; cursor: pointer; }
.plan-native-date:focus-within { outline: 2px solid var(--project-accent); outline-offset: 1px; }
@container (max-width: 290px) {
  .plan-date-controls--chinese { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
  .plan-date-controls--chinese :deep(.plan-date-picker) { grid-column: 1 / -1; }
}
@container (max-width: 260px) {
  .plan-date-controls { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); }
  .plan-native-date { grid-column: 1 / -1; }
}
.plan-date-controls--range { grid-template-columns: auto minmax(0, 1fr) 54px auto 54px; }
.plan-date-controls--range .plan-native-date { grid-column: auto; }
.plan-date-range-label { padding-right: 2px; color: var(--project-muted); font-size: 12px; }
.plan-date-range-error { display: block; margin-top: 4px; color: var(--danger, var(--app-danger)); font-size: 12px; line-height: 1.5; }
@container (max-width: 300px) {
  .plan-date-controls--range { grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr); }
  .plan-date-controls--range .plan-native-date { grid-column: 2 / -1; }
  .plan-date-controls--range .plan-native-date + * { grid-column: 2; }
}
</style>
