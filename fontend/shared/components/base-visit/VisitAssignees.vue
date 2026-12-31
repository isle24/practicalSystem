<script setup>
import { computed, useId, watch } from 'vue';
import { visitParts, partSubmitted } from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';

const form = defineModel({ type: Object, required: true });
const props = defineProps({ people: { type: Array, required: true }, plan: Object, mobile: Boolean });
const id = useId();
const ids = computed(() => props.people.map(person => Number(person.account_id)));
watch(ids, selected => {
  for (const part of Object.keys(visitParts)) {
    const key = part + '_assignee_id';
    if (form.value[key] && !selected.includes(form.value[key])) form.value[key] = null;
  }
});
function progress(part) {
  const saved = props.plan?.parts?.[part];
  if (!saved) return '';
  if (partSubmitted(props.plan, part)) return '已提交，修改前须由校级管理员退回。';
  const name = saved.operator_name || '原填写人';
  const key = part + '_assignee_id';
  const assigned = form.value[key];
  if (!assigned) return '草稿由' + name + '保存，需他人接手时请指定填写人。';
  if (assigned === (saved.writer_id ?? saved.operator_id)) return '草稿由' + name + '继续填写。';
  return assigned === props.plan[key] ? '已改派，指定人可接手' + name + '的草稿。'
    : '保存安排后，新指定人将接手' + name + '的草稿。';
}
</script>

<template>
  <div class="visit-assignees" :class="{ mobile }">
    <div v-for="(label, part) in visitParts" :key="part" class="assignee-field">
      <label :for="id + part"><FormFieldLabel :required="false">{{ label }}填写人</FormFieldLabel></label>
      <select :id="id + part" v-model="form[part + '_assignee_id']" :name="part + '_assignee_id'"
        :disabled="!people.length" :aria-describedby="id + 'help'">
        <option :value="null">{{ people.length ? '未指定' : '请先选择走访人员' }}</option>
        <option v-for="person in people" :key="person.account_id" :value="Number(person.account_id)" :disabled="person.unavailable">
          {{ [person.name, person.teacher_num, person.dep_name].filter(Boolean).join(' · ') }}
        </option>
      </select>
      <small v-if="progress(part)" role="status">{{ progress(part) }}</small>
    </div>
    <small :id="id + 'help'">核验和记录可由同一人或不同人填写。未指定时，本场走访人或有代填权限的管理员均可先填。首次保存后，其他人只能查看该项，需换人时请改派。</small>
  </div>
</template>

<style scoped>
.visit-assignees { grid-column:1/-1; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 16px; }
.assignee-field { display:grid; align-content:start; min-width:0; gap:8px; font-size:13px; }
select { box-sizing:border-box; width:100%; min-width:0; min-height:var(--control-height,34px); padding:0 10px; border:1px solid var(--line,var(--app-line)); border-radius:var(--control-radius,var(--app-radius,6px)); background:var(--surface,var(--app-surface)); color:var(--text,var(--app-text)); font:inherit; }
select:focus-visible { outline:2px solid var(--primary,var(--app-primary,#1762ce)); outline-offset:2px; }
small { grid-column:1/-1; font-size:12px; line-height:1.6; color:var(--muted,var(--app-text-secondary)); }
.visit-assignees.mobile { --app-touch-size:48px; grid-template-columns:minmax(0,1fr); gap:12px; color:var(--app-text-secondary); }
.mobile select { min-height:var(--app-touch-size); font-size:1rem; }
@media(max-width:680px) { .visit-assignees { grid-template-columns:minmax(0,1fr); } }
</style>
