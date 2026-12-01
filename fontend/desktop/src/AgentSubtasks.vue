<template>
  <section v-if="tasks?.length" class="agent-subtasks" aria-label="子智能体任务">
    <details v-for="task in tasks" :key="task.id">
      <summary><span>子智能体 · {{ states[task.status] }}</span> {{ task.task }}</summary>
      <p v-if="task.result">{{ task.result }}</p>
      <p v-else>正在只读分析。</p>
    </details>
  </section>
</template>

<script setup>
defineProps({ tasks: Array });
const states = { running: '进行中', completed: '已完成', partial: '部分结果', failed: '失败', cancelled: '已停止' };
</script>

<style scoped>
.agent-subtasks { margin: 8px 0; }
details { border-left: 2px solid var(--border); padding: 4px 10px; overflow-wrap: anywhere; }
details + details { margin-top: 6px; }
summary { cursor: pointer; font-size: 13px; }
summary span { color: var(--muted); margin-right: 8px; }
p { margin: 6px 0 0; white-space: pre-wrap; }
</style>
