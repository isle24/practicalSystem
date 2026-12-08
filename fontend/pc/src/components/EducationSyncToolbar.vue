<template>
  <PageHeading :title="title" :description="description" :hint="hint" :view-key="viewKey">
    <dl v-if="gateway" class="education-sync-meta">
      <div>
        <dt>{{ gatewayLabel }}</dt>
        <dd class="education-sync-mono" :title="gateway">{{ gateway }}</dd>
      </div>
      <div>
        <dt>上次同步</dt>
        <dd :data-status="status">
          <span v-if="syncedAt" class="education-sync-mono">{{ syncedAt }}</span>
          <span>{{ statusLabel }}</span>
        </dd>
      </div>
    </dl>
    <slot />
  </PageHeading>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  description: String,
  hint: String,
  viewKey: String,
  gateway: String,
  gatewayLabel: { type: String, default: '网关' },
  syncedAt: String,
  status: String,
  statusLabel: String,
});
</script>

<style scoped>
@font-face {
  font-family: 'JetBrains Mono';
  src: url('../assets/fonts/jetbrains-mono-latin.woff2') format('woff2');
  font-style: normal;
  font-weight: 100 800;
  font-display: swap;
}

.education-sync-meta,
.education-sync-meta > div,
.education-sync-meta dd { display: flex; align-items: baseline; flex-wrap: wrap; }
.education-sync-meta { min-width: 0; max-width: 100%; gap: 2px 12px; margin: 0; color: var(--muted, #475569); font-size: 12px; text-align: start; }
.education-sync-meta > div, .education-sync-meta dd { min-width: 0; gap: 2px 6px; }
.education-sync-meta dt { white-space: nowrap; }
.education-sync-meta dd { margin: 0; overflow-wrap: anywhere; color: var(--text, #0f172a); }
.education-sync-meta dd[data-status='completed'] { color: var(--success, #047857); }
.education-sync-meta dd:is([data-status='failed'], [data-status='completed_with_errors']) { color: var(--warning, #b45309); }
.education-sync-mono { font-family: 'JetBrains Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }
</style>
