<script setup>
import { inject, onBeforeUnmount, watchEffect } from 'vue';

const props = defineProps({ title: String, description: String, guide: Object, hint: String, viewKey: String });
const page = inject('pcBusinessPage', null);
if (page) {
  watchEffect(() => {
    if (props.title || props.description || props.guide || props.hint || props.viewKey) page.heading.value = props;
  });
  onBeforeUnmount(() => {
    if (page.heading.value === props) page.heading.value = null;
  });
}
</script>

<template>
  <Teleport v-if="page && $slots.default && page.actions.value" :to="page.actions.value"><slot /></Teleport>
  <header v-else-if="!page">
    <h2 v-if="title">{{ title }}</h2><p v-if="description">{{ description }}</p><slot />
  </header>
</template>
