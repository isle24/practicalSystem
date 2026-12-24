<script setup>
import { computed, inject } from 'vue';
import FormFieldLabel from '../FormFieldLabel.vue';
import { visitContext, visitYears, surveyRequired } from '../../baseVisitRecords';

const props = defineProps({ index: Number });
const { form, definition, editable } = inject(visitContext);
const group = computed(() => definition.value.groups[props.index]);
const survey = computed(() => form.value.survey);
const years = computed(() => visitYears(form.value.actual_at));
const plaques = computed(() => survey.value.photos.filter(p => p.kind === '挂牌' && p.number));
</script>

<template>
  <section class="visit-block">
    <h3>{{ group.title }}</h3>
    <p v-if="index === 2 && editable" class="visit-help">协议未明确实习专业、可容纳人数或指导安排时，请在「问题与结论」选择问题类别并说明缺项。</p>
    <div class="visit-grid">
      <label v-for="field in group.fields" :key="field.key" class="visit-field" :class="{ 'visit-wide': field.key === 'decision' }">
        <FormFieldLabel v-if="editable" :required="false" :submit-required="surveyRequired(field, survey)" :help="field.help">{{ field.label }}</FormFieldLabel>
        <template v-else><small>{{ field.label }}</small><span>{{ survey[field.key] === '' ? '—' : survey[field.key] }}</span></template>
        <template v-if="editable">
          <select v-if="field.options.length" v-model="survey[field.key]" :aria-label="field.label" class="visit-input">
            <option value="">请选择</option>
            <option v-for="choice in field.options" :key="choice">{{ choice }}</option>
          </select>
          <textarea v-else-if="field.type === 'textarea'" v-model="survey[field.key]" class="visit-input" :aria-label="field.label" :maxlength="field.max" rows="3" />
          <input v-else v-model="survey[field.key]" class="visit-input" :aria-label="field.label" :maxlength="field.max"
            :type="['date','tel'].includes(field.type) ? field.type : 'text'" :inputmode="field.type === 'count' ? 'numeric' : field.type === 'money' ? 'decimal' : undefined"
            :placeholder="field.key === 'plaque_photo' ? '可先在问题与结论中上传照片' : ''">
        </template>
        <span v-if="editable && field.key === 'plaque_photo' && plaques.length" class="visit-options">
          <button v-for="photo in plaques" :key="photo.file_id" type="button" class="visit-link" @click.prevent="survey.plaque_photo = photo.number">使用 {{ photo.number }}</button>
        </span>
      </label>
    </div>
    <template v-if="index === 1">
      <FormFieldLabel v-if="editable" submit-required help="按实际走访年份及前两年填写非负整数，未接收填 0。">近三年接收人数</FormFieldLabel>
      <strong v-else>近三年接收人数</strong>
      <div class="years">
        <label v-for="year in years" :key="year" class="visit-field">
          <small>{{ year }} 年</small>
          <input v-if="editable" v-model="survey.year_counts[year]" inputmode="numeric" class="visit-input" maxlength="10" :aria-label="year + ' 年接收人数'">
          <span v-else>{{ survey.year_counts[year] ?? '—' }}</span>
        </label>
      </div>
    </template>
    <template v-if="index === 3">
      <FormFieldLabel v-if="editable" submit-required help="逐项选择达成情况并填写佐证材料编号。">七大建设内容（第 24 项）</FormFieldLabel>
      <strong v-else>七大建设内容</strong>
      <div v-for="(name, i) in definition.construction" :key="name" class="construction">
        <span>{{ i + 1 }}. {{ name }}</span>
        <template v-if="editable">
          <select v-model="survey.construction[i].result" class="visit-input" :aria-label="name + '达成情况'">
            <option value="">请选择</option>
            <option v-for="result in definition.results" :key="result">{{ result }}</option>
          </select>
          <input v-model="survey.construction[i].number" class="visit-input" maxlength="180" placeholder="佐证编号" :aria-label="name + '佐证编号'">
        </template>
        <template v-else>
          <span>{{ survey.construction[i].result || '—' }}</span>
          <span>佐证编号　{{ survey.construction[i].number || '—' }}</span>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.years,.construction { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; align-items:center; }
.construction { grid-template-columns:minmax(180px,1fr) minmax(110px,.65fr) minmax(0,1.35fr); border-top:1px solid var(--visit-line); padding-top:10px; }
@media (max-width:670px) {
  .construction { grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr); }
  .construction > :first-child { grid-column:1/-1; }
}
</style>
