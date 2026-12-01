<template>
  <section v-if="items.length" class="message-queue" aria-label="待发送消息">
    <header>
      <span>待发送 · {{ items.length }}</span>
      <button v-if="!busy" type="button" :disabled="disabled" @click="$emit('next')">发送下一条</button>
    </header>
    <ul>
      <li v-for="item in items" :key="item.id">
        <div class="queued-content">
          <span :title="item.prompt">{{ item.prompt }}</span>
          <small v-if="item.resource_ids?.length">{{ item.resource_ids.map(id => plugins.find(plugin => plugin.id === id)?.name || '已移除的资源').join('、') }}</small>
        </div>
        <small v-if="steering.some(entry => entry.id === item.id)" role="status">正在转向</small>
        <template v-else>
          <button v-if="busy" type="button" :disabled="disabled || !canSteer || !!item.resource_ids?.length"
            :title="item.resource_ids?.length ? '指定的技能或插件将在下一轮加载' : canSteer ? '在当前任务中处理这条消息' : '当前任务无法接收转向'"
            @click="$emit('steer', item)">立即转向</button>
          <button v-else type="button" :disabled="disabled || hasDraft" :title="hasDraft ? '请先处理输入框中的草稿' : '将消息放回输入框'" @click="$emit('restore', item)">取回</button>
          <button type="button" class="queue-remove" :disabled="disabled" title="移出队列" aria-label="移出队列" @click="$emit('remove', item)"><X :size="13" /></button>
        </template>
      </li>
    </ul>
  </section>
</template>
<script setup>
import { X } from '@lucide/vue';
defineProps({ items: Array, plugins: Array, steering: Array, busy: Boolean, canSteer: Boolean, disabled: Boolean, hasDraft: Boolean });
defineEmits(['next', 'steer', 'remove', 'restore']);
</script>
<style scoped>
.message-queue { margin: 0 2px 8px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); font-size: 12px; }
header, li { display: flex; align-items: center; gap: 8px; padding: 5px 10px; min-width: 0; }
header { justify-content: space-between; color: var(--muted); }
ul { max-height: 18vh; overflow: auto; margin: 0; padding: 0 0 4px; list-style: none; }
.queued-content { display: grid; gap: 2px; flex: 1; min-width: 0; }
.queued-content span, .queued-content small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
small { color: var(--muted); }
button { flex: none; min-height: 24px; border: 0; background: transparent; padding: 1px 5px; font-size: 12px; }
button:hover:enabled { background: var(--sidebar); }
.queue-remove { display: grid; place-items: center; }
</style>
