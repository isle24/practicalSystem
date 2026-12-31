<template>
  <tr :class="{ 'is-exempt': row.exempt }" :data-student="row.student_id">
    <td class="fixed-num">{{ sequence }}</td>
    <td class="fixed-id">{{ row.student_num }}</td>
    <th class="fixed-name" scope="row" :title="row.student_name">{{ row.student_name }}</th>
    <td class="student-class" :title="row.class_name">{{ row.class_name || '—' }}</td>
    <td v-if="!summary" class="exempt-option">
      <input v-if="editable" v-model="row.exempt" type="checkbox" :aria-label="row.student_name + ' 免听（选填）'"
        title="免听不计分，保存后无需参加新签到" @change="$emit('change')">
      <span v-else>{{ row.exempt ? '免听' : '' }}</span>
    </td>
    <td v-if="row.exempt" :colspan="summary ? 5 : 31" class="exempt-note">免听，不计入总分{{ editable ? '，取消免听可恢复上次保存的成绩' : '' }}</td>
    <template v-else-if="summary">
      <td>{{ row.attendance_total }}</td>
      <td>{{ row.project_total ?? '—' }}</td>
      <td>{{ row.report_score ?? '—' }}</td>
      <td>{{ row.performance ?? '—' }}</td>
      <td class="final-score">{{ row.total_score }}</td>
    </template>
    <template v-else>
      <template v-for="(value, index) in row.cells" :key="index">
        <td v-if="index === weeks" class="subtotal">{{ score.attendance_total ?? '—' }}</td>
        <td v-if="index === weeks + projects" class="subtotal">{{ score.project_total ?? '—' }}</td>
        <td :class="['score-cell', { 'has-mark': !!row.auto_marks[index], 'is-invalid': !!problem(index),
          'wide-value': String(value).length >= 5 || row.auto_marks[index]?.length >= 5 }]"
          :title="problem(index) || description(index)">
          <span v-if="row.auto_marks[index]" class="auto-mark">{{ row.auto_marks[index] }}</span>
          <input v-if="editable" v-model="row.cells[index]" type="text" autocomplete="off" spellcheck="false"
            :data-col="index" :aria-label="description(index)" :aria-invalid="!!problem(index)"
            :list="index < weeks ? listId : undefined" :inputmode="index < weeks ? 'text' : 'decimal'"
            @input="$emit('change')" @focus="focus($event, index)" @blur="normalize(index)">
          <span v-else>{{ row.auto_marks[index] && value !== '' && Number(value) >= 0 ? '+' : '' }}{{ value }}</span>
        </td>
      </template>
      <td class="subtotal" :class="{ 'is-invalid': Math.abs(score.performance) > 20 }">{{ score.performance ?? '' }}</td>
      <td class="final-score">{{ score.total_score ?? '—' }}</td>
    </template>
  </tr>
</template>

<script setup>
import { projects, weeks } from './gradebook';

const props = defineProps({
  row: { type: Object, required: true },
  score: { type: Object, required: true },
  sequence: { type: Number, required: true },
  summary: Boolean,
  editable: Boolean,
  submitted: Boolean,
  listId: String,
});
const emit = defineEmits(['change', 'activate']);
function description(index) {
  const title = index < weeks ? '第 ' + (index + 1) + ' 周'
    : index < weeks + projects ? '项目 ' + (index - weeks + 1) : '课程报告';
  const marks = props.row.auto_marks[index];
  return props.row.student_name + ' ' + title + (marks ? '，自动记录 ' + marks + '，可补充手工记录' : '');
}
function problem(index) {
  return props.score.errors?.[index] || (props.submitted && props.score.missing?.[index]) || '';
}
function focus(event, index) {
  event.target.select();
  emit('activate', props.row, index, description(index));
}
function normalize(index) {
  props.row.cells[index] = String(props.row.cells[index]).trim().toUpperCase();
}
</script>
