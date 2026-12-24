<script setup>
import { computed, inject } from 'vue';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitFiles from './VisitFiles.vue';
import { visitContext, surveyRequired } from '../../baseVisitRecords';

const props = defineProps({ index: Number });
const { form, definition, editable } = inject(visitContext);
const group = computed(() => definition.value.groups[props.index]);
const survey = computed(() => form.value.survey);
const baseFields = computed(() => group.value.fields.filter(field => field.from_base));
const fields = computed(() => group.value.fields.filter(field => !field.from_base
  && (!field.historical || (!editable.value && survey.value[field.key] !== ''))));
</script>

<template>
  <section v-if="baseFields.length || fields.length" class="visit-block">
    <h3>{{ group.title }}</h3>
    <dl v-if="baseFields.length" class="visit-facts">
      <div v-for="field in baseFields" :key="field.key">
        <dt>{{ field.label }}</dt>
        <dd>{{ survey[field.key] === '' ? '未维护' : survey[field.key] }}</dd>
      </div>
      <div v-if="index === 1" class="visit-wide">
        <dt>近三年接收人数</dt>
        <dd class="years">
          <span v-for="year in form.years" :key="year">{{ year }} 年　{{ survey.year_counts[year] == null ? '未维护' : survey.year_counts[year] + ' 人' }}</span>
        </dd>
      </div>
    </dl>
    <p v-if="index === 2 && editable" class="visit-help">如需修改协议与挂牌资料，请到「基地列表」或「基地申报」。发现缺项时，请在「问题与结论」选择问题类别。</p>
    <div v-if="fields.length" class="visit-grid">
      <label v-for="field in fields" :key="field.key" class="visit-field" :class="{ 'visit-wide': field.key === 'decision' }">
        <FormFieldLabel v-if="editable" :required="false" :submit-required="surveyRequired(field, survey)" :help="field.help">{{ field.label }}</FormFieldLabel>
        <template v-else><small>{{ field.label }}</small><span>{{ survey[field.key] === '' ? '—' : survey[field.key] }}</span></template>
        <template v-if="editable">
          <select v-if="field.options.length" v-model="survey[field.key]" :aria-label="field.label" class="visit-input">
            <option value="">请选择</option>
            <option v-for="choice in field.options" :key="choice">{{ choice }}</option>
          </select>
          <textarea v-else-if="field.type === 'textarea'" v-model="survey[field.key]" class="visit-input" :aria-label="field.label" :maxlength="field.max" rows="3" />
          <input v-else v-model="survey[field.key]" class="visit-input" :aria-label="field.label" :maxlength="field.max" :type="field.type">
        </template>
      </label>
    </div>
    <template v-if="index === 2 && (editable || survey.plaque_photo_ids.length)">
      <FormFieldLabel :submit-required="editable" :help="editable ? '至少 1 张，拍清完整牌匾和基地名称。每张不超过 10 MB。' : ''">挂牌照片</FormFieldLabel>
      <VisitFiles v-model="survey.plaque_photo_ids" label="挂牌照片" />
    </template>
  </section>
  <section v-if="index === 3" class="visit-block">
    <FormFieldLabel v-if="editable" submit-required help="逐项选择达成情况。每项佐证照片选填，每张不超过 10 MB。">
      <strong>七大建设内容（第 24 项）</strong>
    </FormFieldLabel>
    <h3 v-else>七大建设内容</h3>
    <div class="construction-list">
      <div v-for="(name, i) in definition.construction" :key="name" class="construction">
        <span class="construction-name"><span>{{ i+1 }}</span>{{ name }}</span>
        <select v-if="editable" v-model="survey.construction[i].result" class="visit-input" :aria-label="name + '达成情况'">
          <option value="">选择达成情况</option>
          <option v-for="result in definition.results" :key="result">{{ result }}</option>
        </select>
        <span v-else>{{ survey.construction[i].result || '—' }}</span>
        <VisitFiles v-model="survey.construction[i].photo_ids" :subject="name" label="建设佐证照片" />
        <small v-if="!editable && survey.construction[i].number" class="visit-wide">原佐证编号　{{ survey.construction[i].number }}</small>
      </div>
    </div>
  </section>
</template>

<style scoped>
.years { display:flex; flex-wrap:wrap; gap:4px 24px; }
.construction-list { container-type:inline-size; }
.construction { display:grid; gap:9px 14px; align-items:center; grid-template-columns:minmax(0,1fr) minmax(160px,.6fr) auto; border-top:1px solid var(--visit-line); padding:11px 0; }
.construction-name { display:flex; align-items:center; gap:9px; font-weight:550; }
.construction-name span { display:grid; place-items:center; width:24px; height:24px; border-radius:7px; background:var(--visit-tint); color:var(--visit-accent); font-size:13px; }
@container (max-width:520px) {
  .construction { grid-template-columns:minmax(0,1fr) auto; }
  .construction-name { grid-column:1/-1; }
}
</style>
