<template>
  <div v-if="entries.length" class="agent-activity">
    <template v-for="entry in rendered" :key="entry.id">
      <div v-if="entry.kind === 'text'" class="agent-markdown" v-html="entry.html"
        @click="$emit('open-link', $event)" @auxclick="$emit('open-link', $event)"></div>
      <details v-else-if="entry.kind === 'thinking'" class="agent-activity-step">
        <summary>
          <ChevronRight :size="14" class="agent-activity-chevron" aria-hidden="true" />
          <Brain :size="14" aria-hidden="true" />
          <span>{{ entry.summary ? '思考摘要' : '思考过程' }}</span>
        </summary>
        <p class="agent-activity-thinking">{{ entry.text }}</p>
      </details>
      <details v-else-if="entry.kind === 'tool'" class="agent-activity-step">
        <summary>
          <ChevronRight :size="14" class="agent-activity-chevron" aria-hidden="true" />
          <Wrench :size="14" aria-hidden="true" />
          <span class="agent-activity-label">{{ entry.label }}</span>
          <span class="agent-activity-state" :data-state="entry.status">{{ statuses[entry.status] || '等待结果' }}</span>
        </summary>
        <div class="agent-activity-detail">
          <span v-if="entry.duration_ms !== undefined">耗时 {{ displayDuration(entry.duration_ms) }}</span>
          <span v-if="entry.note">{{ entry.note }}</span>
          <button v-if="entry.operation_id" type="button" @click="$emit('receipt', entry.operation_id)">查看操作回执</button>
          <button v-if="confirmable && entry.status === 'waiting'" type="button" @click="$emit('confirm')">查看确认</button>
          <span v-if="!entry.note && entry.duration_ms === undefined && !entry.operation_id && entry.status !== 'waiting'">
            {{ statuses[entry.status] || '等待结果' }}
          </span>
        </div>
      </details>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { Brain, ChevronRight, Wrench } from '@lucide/vue';
import { renderAgentMarkdown } from '../../shared/agentMarkdown';

const props = defineProps({ entries: { type: Array, default: () => [] }, origin: String, confirmable: Boolean });
defineEmits(['open-link', 'receipt', 'confirm']);

const statuses = {
  preparing: '准备调用', running: '执行中', waiting: '等待确认', completed: '已完成', submitted: '已提交',
  failed: '失败', denied: '已拒绝', cancelled: '已停止', expired: '已过期', unknown: '结果待核对'
};
const rendered = computed(() => props.entries.map(entry => entry.kind === 'text'
  ? { ...entry, html: renderAgentMarkdown(entry.text, props.origin) } : entry));

function displayDuration(ms) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} 秒`;
}
</script>
