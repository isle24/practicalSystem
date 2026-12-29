<template>
  <div v-if="entries.length" class="agent-activity">
    <details v-if="steps.length" class="agent-activity-step agent-reasoning" :open="expanded" @toggle="expanded = $event.target.open">
      <summary>
        <ChevronRight :size="14" class="agent-activity-chevron" aria-hidden="true" />
        <Brain :size="14" aria-hidden="true" />
        <span>{{ thoughtLength ? '思考过程' : '执行过程' }}</span>
        <span v-if="thoughtLength" class="agent-activity-state" aria-live="off">· {{ thoughtLength.toLocaleString('zh-CN') }} 字</span>
        <span v-if="completedCount" class="agent-activity-state">· {{ completedCount }} 次工具调用</span>
      </summary>
      <div v-if="expanded" class="agent-activity-thinking" tabindex="0" aria-label="过程详情"
        @click="$emit('open-link', $event)" @auxclick="$emit('open-link', $event)">
        <div v-for="entry in steps" :key="entry.id" class="agent-activity-part">
          <div v-if="entry.kind === 'tool'" class="agent-activity-detail">
            <Wrench :size="13" aria-hidden="true" />
            <span>{{ entry.label }}</span><span>{{ statuses[entry.status] }}</span>
            <span v-if="entry.duration_ms !== undefined">{{ displayDuration(entry.duration_ms) }}</span>
            <span v-if="entry.note">{{ entry.note }}</span>
          </div>
          <template v-else>
            <strong v-if="entry.summary">思考摘要</strong>
            <div class="agent-markdown" v-html="renderAgentMarkdown(entry.text, origin)"></div>
          </template>
        </div>
      </div>
    </details>
    <template v-for="entry in visibleTools" :key="entry.id">
      <details class="agent-activity-step">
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
import { visibleReply } from '../agent/reply.mjs';
import { renderAgentMarkdown } from '../../shared/agentMarkdown';

const props = defineProps({ entries: { type: Array, default: () => [] }, origin: String, confirmable: Boolean });
defineEmits(['open-link', 'receipt', 'confirm']);

const statuses = {
  preparing: '准备调用', running: '执行中', waiting: '等待确认', completed: '已完成', submitted: '已提交',
  failed: '失败', denied: '已拒绝', cancelled: '已停止', expired: '已过期', unknown: '结果待核对'
};
const expanded = defineModel('expanded', { type: Boolean, default: false });
const visibleTool = entry => entry.kind === 'tool' && (entry.status !== 'completed' || entry.operation_id);
const visibleTools = computed(() => props.entries.filter(visibleTool));
const steps = computed(() => props.entries.filter(entry => !visibleTool(entry))
  .map(entry => entry.kind === 'tool' ? entry : { ...entry, text: visibleReply(entry.text || '', true) })
  .filter(entry => entry.kind === 'tool' || entry.text));
const completedCount = computed(() => steps.value.filter(entry => entry.kind === 'tool').length);
const thoughtLength = computed(() => steps.value.reduce((count, entry) =>
  count + (entry.kind === 'thinking' ? Array.from(entry.text || '').length : 0), 0));

function displayDuration(ms) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} 秒`;
}
</script>
