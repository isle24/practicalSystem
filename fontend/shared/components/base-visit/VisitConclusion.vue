<script setup>
import { computed, inject } from 'vue';
import { visitContext } from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';
import VisitRecordBody from '../VisitRecordBody.vue';
import VisitFiles from './VisitFiles.vue';
import SurveyFields from './SurveyFields.vue';

const { form, definition, editable } = inject(visitContext);
const survey = computed(() => form.value.survey);
</script>

<template>
  <section class="visit-block">
    <h3>走访情况与问题</h3>
    <template v-if="editable">
      <FormFieldLabel :required="false" :submit-required="Boolean(form.problems?.trim())" help="可多选。无问题时，类别和问题描述均留空。有问题时，提交后进入在册基地问题清单。">问题类别</FormFieldLabel>
      <div class="visit-options">
        <label v-for="category in definition.issues" :key="category">
          <input v-model="survey.issue_categories" type="checkbox" :value="category">{{ category }}
        </label>
      </div>
    </template>
    <div v-else class="visit-field"><small>问题类别</small><span>{{ survey.issue_categories.join('、') || '未选择' }}</span></div>
    <VisitRecordBody :record="form" :editable="editable" />
  </section>
  <SurveyFields :index="4" />
  <section class="visit-block">
    <h3>现场签字与照片</h3>
    <FormFieldLabel :submit-required="editable" :help="editable ? '请上传走访人及合作单位对接人现场签字的图片或 PDF，可合并上传。' : ''">现场签字</FormFieldLabel>
    <VisitFiles v-model="survey.signature_ids" kind="signature" label="签字材料" />
    <FormFieldLabel :submit-required="editable" :help="editable ? '至少 3 张不同的照片，覆盖挂牌、场地设备、访谈或查阅。每张须选择类别并填写唯一编号。' : ''">现场照片（第 34 项）</FormFieldLabel>
    <VisitFiles v-model="survey.photos" kind="photo" label="现场照片" />
    <small v-if="editable">协议与挂牌中的照片编号　{{ survey.plaque_photo || '未填写' }}</small>
    <FormFieldLabel :required="editable ? false : undefined">其他附件</FormFieldLabel>
    <VisitFiles v-model="form.attachment_ids" kind="attachment" label="附件" />
  </section>
</template>
