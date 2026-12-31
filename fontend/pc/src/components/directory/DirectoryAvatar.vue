<script setup>
import { ref } from 'vue';
import { backendUrl } from '../../api/client';

defineProps({ row: Object });
const failed = ref('');
const hues = [189, 224, 171, 252, 201, 37];
</script>

<template>
  <span aria-hidden="true" class="portrait" :style="{ '--h': hues[row.id % hues.length] }">
    <img v-if="row.avatar && row.avatar !== failed" :src="backendUrl(row.avatar)" alt="" loading="lazy" decoding="async"
      draggable="false" referrerpolicy="no-referrer" @error="failed = row.avatar">
    <span v-else>{{ Array.from((row.student_name || row.teacher_name || '').trim())[0] || '—' }}</span>
  </span>
</template>

<style scoped>
.portrait {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--diameter, 36px);
  height: var(--diameter, 36px);
  font-size: calc(var(--diameter, 36px) * .44);
  font-weight: 550;
  line-height: 1;
  color: hsl(var(--h) 100% 94%);
  background: radial-gradient(ellipse at 40% 0%, hsl(var(--h) 72% 44%), hsl(var(--h) 76% 21%) 74%, hsl(var(--h) 90% 34%));
  border: 1px solid hsl(var(--h) 91% 74% / .83);
  border-radius: 50%;
}
.portrait img { position: absolute; width: 100%; height: 100%; border-radius: inherit; object-fit: cover; }
</style>
