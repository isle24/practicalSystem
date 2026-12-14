<script setup>
import { computed, provide, shallowRef } from 'vue';
import OperationRoute from '../../../shared/components/OperationRoute.vue';

const props = defineProps({
  guide: { type: Object, required: true },
  pageKey: { type: String, required: true },
  inlineGuide: { type: Boolean, default: true },
  title: String,
  description: String,
});
const heading = shallowRef(null);
const actions = shallowRef(null);
provide('pcBusinessPage', { heading, actions });
const guide = computed(() => heading.value?.guide || props.guide);
const title = computed(() => heading.value?.title || props.title || guide.value.title);
const description = computed(() => heading.value?.description || props.description || guide.value.purpose);
</script>

<template>
  <section class="business-page">
    <header class="business-page-header">
      <div class="business-page-caption">
        <h2>{{ title }}</h2>
        <p :title="description">{{ description }}</p>
      </div>
      <div ref="actions" class="business-page-actions"><slot name="actions" /></div>
      <OperationRoute v-if="inlineGuide" :key="[pageKey, guide.key, heading?.viewKey].join('/')" embedded :entry="guide" :hint="heading?.hint" />
    </header>
    <slot />
  </section>
</template>
