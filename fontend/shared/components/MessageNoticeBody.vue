<template>
  <article class="message-notice-body">
    <p v-if="item.error" role="alert">{{ item.error }}</p>
    <template v-else>
      <h2>{{ item.title }}</h2>
      <div>{{ item.sender_name || '系统' }} · {{ item.created_at }}</div>
      <p>{{ item.content }}</p>
      <div v-if="item.feedback" role="status">
        {{ item.feedback.message }}
        <a v-if="item.feedback.pcHref" :href="item.feedback.pcHref" target="_blank" rel="noopener noreferrer">在电脑端打开</a>
      </div>
    </template>
  </article>
</template>

<script setup>
defineProps({ item: { type: Object, required: true } });
</script>

<style scoped>
.message-notice-body { min-height: 0; overflow: auto; overflow-wrap: anywhere; line-height: 1.65; }
.operation-dialog > .message-notice-body { padding: 18px 24px; }
.app-dialog-content > .message-notice-body { color: var(--app-text); }
h2 { margin: 0 0 4px; font-size: 17px; line-height: 1.45; }
div { color: var(--app-text-secondary, var(--muted)); font-size: 13px; }
p { margin: 14px 0; white-space: pre-wrap; }
a { color: var(--app-primary, var(--primary)); }
</style>
