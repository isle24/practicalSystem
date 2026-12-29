<template>
  <details class="agent-usage" :class="{ running }" @keydown.esc.stop="closeDetails" @focusout="closeWhenFocusLeaves">
    <summary title="展开 Token 用量详情">
      <Gauge :size="14" aria-hidden="true" />
      <span aria-live="off">{{ totalLabel }}</span>
      <span v-if="contextPercent" class="usage-context">· 上下文 {{ contextPercent }}</span>
      <ChevronUp :size="13" class="usage-chevron" aria-hidden="true" />
    </summary>
    <div v-if="turn || totals" class="usage-details">
      <p v-if="turn?.calls" class="usage-metrics">
        <span>{{ format(turn.calls) }} 次模型请求</span>
        <span v-if="Number.isSafeInteger(turn.tool_calls)">{{ format(turn.tool_calls) }} 次工具调用</span>
        <span v-if="outputRate !== null">{{ rate.format(outputRate) }} Token/s</span>
        <span v-if="cacheRate !== null">缓存命中 {{ rate.format(cacheRate) }}%</span>
        <span v-if="turn.segments > 1">已拼接 {{ turn.segments }} 段</span>
        <span v-if="turn.compacted">已精简上下文</span>
        <span v-if="turn.reasoning?.tokens">输出中含 {{ count(turn, 'reasoning') }} 个思考 Token</span>
      </p>
      <table>
        <thead><tr><th scope="col">统计范围</th><th scope="col">输入</th><th scope="col">输出</th><th scope="col">合计</th></tr></thead>
        <tbody>
          <tr v-if="turn">
            <th scope="row">本次运行</th>
            <td v-for="key in fields" :key="key">{{ count(turn, key) }}</td>
          </tr>
          <tr>
            <th scope="row">会话累计</th>
            <td v-for="key in fields" :key="key">{{ count(cumulative, key) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="turn">
        {{ turn.model }} ·
        <template v-if="turn.context_tokens == null">最近一次请求未报告 Token 用量。</template>
        <template v-else>最近一次请求占用 {{ context }}。{{ turn.context_input_only ? '仅计输入。' : '计入输入和输出。' }}</template>
        <template v-if="!turn.context_window">模型窗口上限未知。</template>
        <template v-if="turn.max_output_tokens">单次请求最多输出 {{ format(turn.max_output_tokens) }} Token，含思考。</template>
      </p>
    </div>
    <div v-else class="usage-details">模型返回后会显示本次用量和会话累计。</div>
  </details>
</template>
<script setup>
import { computed } from 'vue';
import { ChevronUp, Gauge } from '@lucide/vue';
const props = defineProps({ turn: Object, totals: Object, running: Boolean });
const fields = ['input', 'output', 'total'];
const number = new Intl.NumberFormat('zh-CN');
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
const format = value => Number.isSafeInteger(value) ? number.format(value) : '未报告';
const count = (data, key) => {
  const metric = data?.[key];
  if (!metric?.reports) return '未报告';
  return format(metric.tokens) + (metric.reports < data.calls ? '（部分）' : '');
};
const cumulative = computed(() => {
  if (!props.running || !props.turn) return props.totals;
  const values = { calls: (props.totals?.calls || 0) + props.turn.calls };
  for (const key of fields) values[key] = {
    tokens: (props.totals?.[key]?.tokens || 0) + props.turn[key].tokens,
    reports: (props.totals?.[key]?.reports || 0) + props.turn[key].reports,
  };
  return values;
});
const totalLabel = computed(() => {
  const data = props.turn || cumulative.value;
  const total = data?.total;
  if (!total?.reports) {
    if (props.running && !props.turn) return '等待 Token 用量';
    return data?.calls ? 'Token 用量未报告' : 'Token 用量';
  }
  const amount = total.tokens >= 10000 ? compact.format(total.tokens) : format(total.tokens);
  return `${props.turn ? '本轮' : '会话'} ${amount} Token${total.reports < data.calls ? '（部分）' : ''}`;
});
const outputRate = computed(() => Number.isFinite(props.turn?.output_rate) ? props.turn.output_rate : null);
const cacheRate = computed(() => Number.isFinite(props.turn?.cache_hit_percent) ? props.turn.cache_hit_percent : null);
const contextPercent = computed(() => {
  const used = props.turn?.context_tokens, limit = props.turn?.context_window;
  if (!Number.isSafeInteger(used) || !limit) return null;
  if (used > 0 && used < limit / 100) return '<1%';
  return Math.round(used / limit * 100) + '%';
});
const context = computed(() => {
  const used = props.turn?.context_tokens;
  if (!Number.isSafeInteger(used)) return '';
  const limit = props.turn.context_window;
  if (!limit) return `${format(used)} Token`;
  return `${format(used)} / ${format(limit)} Token（${contextPercent.value}）`;
});
function closeDetails(event) {
  if (!event.currentTarget.open) return;
  event.preventDefault();
  event.currentTarget.open = false;
  event.currentTarget.querySelector('summary')?.focus();
}
function closeWhenFocusLeaves(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
}
</script>
<style scoped>
.agent-usage { min-width: 0; margin-left: auto; position: relative; color: var(--muted); font-size: 11px; }
.agent-usage summary {
  display: flex;
  align-items: center;
  gap: 5px;
  color: inherit;
  cursor: pointer;
  list-style: none;
  min-height: 30px;
  font-variant-numeric: tabular-nums;
}
.agent-usage summary::-webkit-details-marker { display: none; }
.usage-metrics { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.agent-usage summary svg { flex: none; }
@media (max-width: 1120px) { .usage-context { display: none; } }
.agent-usage[open] .usage-chevron { transform: rotate(180deg); }
.usage-details {
  position: absolute;
  z-index: 4;
  right: 0;
  bottom: calc(100% + 8px);
  width: min(390px, calc(100vw - 40px));
  display: grid;
  gap: 7px;
  max-height: 180px;
  overflow: auto;
  padding: 11px 12px;
  color: inherit;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--surface);
  box-shadow: 0 9px 24px #12192324;
}
.agent-usage.running { position: static; }
.running .usage-details {
  right: var(--chat-pad);
  width: min(390px, calc(100% - 2 * var(--chat-pad)));
}
.agent-usage table { border-collapse: collapse; text-align: right; font-variant-numeric: tabular-nums; }
.agent-usage th, .agent-usage td { padding: 4px 5px; }
.agent-usage th:first-child { text-align: left; padding-left: 0; }
.agent-usage p { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
</style>
