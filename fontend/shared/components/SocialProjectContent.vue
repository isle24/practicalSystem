<template>
  <div v-if="html" class="project-content-reading" v-html="sanitizeRichHtml(html)" />
  <div v-else class="project-content-reading">{{ text }}</div>
</template>

<script setup>
import { sanitizeRichHtml } from '../richHtml';

defineProps({ text: String, html: String });
</script>

<style scoped>
.project-content-reading { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
.project-content-reading > :deep(:first-child) { margin-top: 0; }
.project-content-reading > :deep(:last-child) { margin-bottom: 0; }
</style>
