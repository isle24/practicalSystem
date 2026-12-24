<script setup>
import { computed, inject } from 'vue';
import { X } from '@lucide/vue';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitChoice from './VisitChoice.vue';
import { visitContext, surveyRequired } from '../../baseVisitRecords';

const { form, definition, editable } = inject(visitContext);
const emit = defineEmits(['select']);
const period = computed(() => form.value.actual_at ? Number(form.value.actual_at.slice(11, 13)) < 12 ? '上午' : '下午' : '');
const plan = computed(() => form.value.visit_id ? '#' + form.value.visit_id + ' · ' + (form.value.visit_date || '未安排日期') : '');
const baseFields = computed(() => definition.value.groups[0].fields.filter(field => field.from_base));
const contacts = computed(() => definition.value.groups[0].fields.filter(field => !field.from_base));
</script>

<template>
  <section class="visit-block">
    <h3>基地资料</h3>
    <div v-if="editable && !form.id && !form.visit_id" class="visit-field">
      <FormFieldLabel required>实习基地</FormFieldLabel>
      <VisitChoice kind="base" required label="实习基地" :value="form.base_id" :selected="form.base_name" @select="emit('select', $event)" />
    </div>
    <template v-if="form.base_id">
      <dl class="visit-facts">
        <div v-if="!editable || form.id || form.visit_id"><dt>基地名称</dt><dd>{{ form.base_name }}</dd></div>
        <div><dt>所属学院</dt><dd>{{ form.base_department || '未维护' }}</dd></div>
        <div><dt>基地地址</dt><dd>{{ form.base_address || '未维护' }}</dd></div>
        <div v-for="field in baseFields" :key="field.key">
          <dt>{{ field.label }}</dt><dd>{{ form.survey[field.key] || '未维护' }}</dd>
        </div>
      </dl>
      <p v-if="editable && !form.missingBase.length" class="visit-help">基地资料仅供查看，如需修改请到「基地列表」或「基地申报」。</p>
    </template>
  </section>
  <section v-if="form.base_id" class="visit-block">
    <h3>本次走访</h3>
    <dl v-if="!editable" class="visit-facts">
      <div><dt>关联走访安排</dt><dd>{{ plan || '独立记录' }}</dd></div>
      <div><dt>实际走访时间</dt><dd>{{ form.actual_at || '—' }} {{ period }}</dd></div>
      <div><dt>参加人员（走访人）</dt><dd>{{ form.people.map(p => p.name).join('、') || form.participants || '—' }}</dd></div>
      <div v-if="form.participants && !form.participants_auto_generated"><dt>参加人员补充</dt><dd>{{ form.participants }}</dd></div>
    </dl>
    <div v-else class="visit-field">
      <FormFieldLabel submit-required help="可选择多人，名单按所选人员自动生成。">参加人员（走访人）</FormFieldLabel>
      <VisitChoice kind="participant" label="参加人员" :people="form.people" @select="form.people.push($event)" />
      <div v-if="form.people.length" class="visit-options">
        <button v-for="(person, i) in form.people" :key="person.account_id" type="button" class="visit-btn" :aria-label="'移除' + person.name" @click="form.people.splice(i, 1)">
          {{ person.name }}<X :size="14" />
        </button>
      </div>
    </div>
    <p v-if="editable" class="visit-help">以下接待信息仅保存到本次走访记录。</p>
    <div class="visit-grid visit-contacts">
      <label class="visit-field">
        <template v-if="editable">
          <FormFieldLabel submit-required help="填写本次接待人员姓名">合作单位对接人</FormFieldLabel>
          <input v-model="form.contact_person" class="visit-input" maxlength="180" aria-label="合作单位对接人">
        </template>
        <template v-else><small>合作单位对接人</small><span>{{ form.contact_person || '—' }}</span></template>
      </label>
      <label v-for="field in contacts" :key="field.key" class="visit-field">
        <template v-if="editable">
          <FormFieldLabel :submit-required="surveyRequired(field, form.survey)" :help="field.help">{{ field.label }}</FormFieldLabel>
          <input v-model="form.survey[field.key]" class="visit-input" :type="field.type" :maxlength="field.max" :aria-label="field.label">
        </template>
        <template v-else><small>{{ field.label }}</small><span>{{ form.survey[field.key] || '—' }}</span></template>
      </label>
    </div>
  </section>
</template>
