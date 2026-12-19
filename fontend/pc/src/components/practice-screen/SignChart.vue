<script setup>
import { computed, ref } from 'vue';
import { ChartSpline } from '@lucide/vue';

const props = defineProps({ days: Object, dayLabel: String });
const hover = ref(null);
const points = computed(() => {
  const entries = Object.entries(props.days);
  const peak = Math.max(1, ...Object.values(props.days));
  return entries.map(([date, count], i) => ({
    date, count, label: date.slice(5).replace('-', '/'), x: 20 + i * 258 / (entries.length - 1), y: 86 - count * 66 / peak,
  }));
});
const polyline = computed(() => points.value.map(p => p.x + ',' + p.y).join(' '));
const value = computed(() => points.value[hover.value ?? points.value.length - 1]);
</script>

<template>
  <section class="jc-chart">
    <h2><ChartSpline />实习打卡趋势<small>近 7 日</small></h2>
    <div v-if="value" class="jc-chart-data">
      <span>{{ hover === null ? dayLabel : value.label }}签到</span>
      <strong>{{ value.count.toLocaleString() }}</strong>人次
    </div>
    <svg class="jc-trend" viewBox="0 0 298 113" preserveAspectRatio="none" role="img" :aria-label="points.map(p => p.label+' 签到 '+p.count+' 人次').join('，')" @mouseleave="hover = null">
      <defs>
        <linearGradient id="jc-chart-fill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop stop-color="#2caaff" stop-opacity=".55" />
          <stop offset="100%" stop-color="#1371ee" stop-opacity=".03" />
        </linearGradient>
      </defs>
      <path d="M20 20h258M20 53h258M20 86h258" fill="none" stroke="#659ccc" stroke-opacity=".37" stroke-dasharray="3 4" />
      <polygon :points="'20,86 '+polyline+' 278,86'" fill="url(#jc-chart-fill)" />
      <polyline :points="polyline" stroke="#56ceff" stroke-linejoin="round" fill="none" stroke-width="2.4" />
      <g v-for="(p, i) in points" :key="p.date">
        <circle v-if="p === value" :cx="p.x" :cy="p.y" r="9" fill="#45d0ff" opacity=".27" />
        <circle :cx="p.x" :cy="p.y" :r="p === value ? 4.2 : 2.9" :fill="p === value ? '#fff' : '#175c9b'" stroke="#7de3ff" stroke-width="1.8" />
        <text :x="p.x" y="108" text-anchor="middle" fill="#a9c9e5" font-size="11">{{ p.label }}</text>
        <rect :x="p.x-20" y="0" width="41" height="112" fill="transparent" @pointerenter="hover = i" />
      </g>
    </svg>
  </section>
</template>
