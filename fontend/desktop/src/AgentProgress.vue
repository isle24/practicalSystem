<template>
  <div class="generation">
    <i aria-hidden="true"></i>
    <span role="status" aria-atomic="true">{{ phase }}</span>
    <span v-if="info?.compacted" class="compacted" title="只精简发给模型的内容，本机会话保留原文">上下文已精简</span>
    <span v-if="silence >= 10" class="waiting" aria-live="off">
      {{ connected ? '中转在线，' : '' }}{{ silence }} 秒未收到新内容
    </span>
    <span class="elapsed" aria-live="off">
      <template v-if="speed && silence < 10">{{ speed }} Token/s · </template>{{ elapsed }}
    </span>
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref } from 'vue';

const props = defineProps({ info: Object, status: String, school: Boolean, tokens: Number });
const timestamp = () => Math.floor(Date.now() / 1000);
const start = timestamp();
const now = ref(start);
const tick = setInterval(() => { now.value = timestamp(); }, 1000);
onUnmounted(() => clearInterval(tick));

const inModel = computed(() => ['等待模型响应', '等待完整回复', '正在思考', '正在生成回复'].includes(props.status));
const phase = computed(() => {
  if (inModel.value && props.info?.segment > 1) return `正在续写第 ${props.info.segment} 段`;
  return props.status || '正在准备';
});
const silence = computed(() => inModel.value
  ? now.value - (props.info?.model_updated_at || props.info?.model_started_at || start)
  : 0);
const connected = computed(() => props.school && props.info?.relay_at && now.value - props.info.relay_at < 18);
const elapsed = computed(() => {
  const seconds = Math.max(0, now.value - (props.info?.started_at || start));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
});
const speed = computed(() => {
  const seconds = now.value - props.info?.model_started_at;
  return props.tokens > 0 && seconds >= 2 && inModel.value ? (props.tokens / seconds).toFixed(1) : '';
});
</script>

<style scoped>
.generation {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 8px;
  margin: 0 8px 7px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.55;
}
.generation i {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid var(--border);
  border-top-color: var(--focus);
  border-right-color: var(--focus);
}
@media (prefers-reduced-motion: no-preference) {
  .generation i { animation: generating 1s linear infinite; }
}
@keyframes generating { to { transform: rotate(1turn); } }
.compacted, .elapsed, .waiting { color: var(--muted); font-size: 11px; }
.waiting { color: var(--caution); }
.elapsed { margin-left: auto; white-space: nowrap; }
</style>
