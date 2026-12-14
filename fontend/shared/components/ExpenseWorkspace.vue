<script setup>
import '../expenseLedger.css';
defineProps({
  description: String, tabs: { type: Array, default: () => [] }, active: String,
  showRefresh: Boolean, refreshDisabled: Boolean,
});
defineEmits(['select', 'refresh']);
</script>

<template>
  <div class="expense-workspace">
    <slot name="page-heading" />
    <header v-if="!$slots['page-heading'] || tabs.length > 1 || showRefresh || $slots.actions" class="expense-workspace-head">
      <div v-if="!$slots['page-heading']" class="expense-workspace-title"><h2>经费管理</h2><p>{{ description }}</p></div>
      <nav v-if="tabs.length > 1" class="expense-workspace-tabs" :class="{ 'expense-page-tabs': $slots['page-heading'] }" aria-label="经费办理">
        <button v-for="[key,title] in tabs" :key="key" type="button" :data-tour-panel="key" :aria-pressed="active === key" @click="$emit('select',key)">{{ title }}</button>
      </nav>
      <div v-if="showRefresh || $slots.actions" class="expense-workspace-actions">
        <button v-if="showRefresh" type="button" :disabled="refreshDisabled" @click="$emit('refresh')">刷新</button>
        <slot name="actions" />
      </div>
    </header>
    <slot />
  </div>
</template>

<style scoped>
.expense-workspace {
  --expense-surface: var(--app-surface, var(--surface, #fff));
  --expense-subtle: var(--app-surface-muted, var(--surface-2, #f8fafc));
  --expense-line: var(--app-line, var(--line, #dbe3ed));
  --expense-text: var(--app-text, var(--text, #0f172a));
  --expense-muted: var(--app-text-secondary, var(--muted, #526277));
  --expense-blue: var(--primary-ink, var(--primary, var(--ui-primary)));
  --expense-blue-soft: color-mix(in srgb, var(--expense-blue) 8%, var(--expense-surface));
  min-width: 0; box-sizing: border-box; container: expense / inline-size; display: grid; align-content: start;
  gap: 12px; padding: 16px; border: 1px solid var(--expense-line); border-radius: 12px;
  background: var(--expense-surface); color: var(--expense-text); font-size: 14px; line-height: 1.5;
}
.expense-workspace-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--expense-line); }
.expense-workspace-title { flex: 1 1 230px; min-width: 0; }
.expense-workspace-title h2 { margin: 0; font-family: inherit; font-size: 17px; line-height: 1.35; font-weight: 650; color: var(--expense-text); }
.expense-workspace-title p { margin: 2px 0 0; color: var(--expense-muted); font-size: 12px; }
.expense-workspace-tabs,.expense-workspace-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.expense-workspace-actions:empty { display: none; }
.expense-workspace-head :is(button),.expense-workspace-actions :slotted(button) { min-height: 32px; padding: 4px 12px; box-sizing: border-box; border: 1px solid var(--expense-line); border-radius: 7px; background: var(--expense-surface); color: var(--expense-text); font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1.35; cursor: pointer; }
.expense-workspace-head button[aria-pressed="true"] { color: var(--expense-blue); background: var(--expense-blue-soft); border-color: color-mix(in srgb,var(--expense-blue) 40%,var(--expense-line)); font-weight: 600; }
.expense-workspace-actions :slotted(button.primary) { color: var(--ui-primary-contrast); background: var(--ui-primary); border-color: var(--ui-primary); }
.expense-workspace-head button:not(:disabled):hover { border-color: var(--expense-blue); }
.expense-workspace-head button:focus-visible { outline: 2px solid var(--expense-blue); outline-offset: 2px; }
.expense-workspace-head button:disabled { opacity: .5; cursor: default; }
.expense-page-tabs { border-bottom: 1px solid var(--expense-line); }
.expense-page-tabs button {
  margin-bottom: -1px; padding: 12px 16px; border: 0; border-bottom: 2px solid transparent;
  border-radius: 0; background: transparent; color: var(--expense-muted); font-size: 14px;
}
.expense-page-tabs button[aria-pressed="true"], .expense-page-tabs button:not(:disabled):hover {
  background: transparent; color: var(--expense-blue); border-color: var(--expense-blue);
}
.expense-page-tabs button:focus-visible { outline-offset: -3px; }
@container expense (max-width: 640px) {
  .expense-workspace-head { display: grid; grid-template-columns: minmax(0,1fr) auto; }
  .expense-workspace-tabs { grid-row: 2; grid-column: 1/-1; display: grid; grid-template-columns: repeat(auto-fit,minmax(62px,1fr)); gap: 4px; }
  .expense-workspace-tabs:has(> :nth-child(3)) { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .expense-workspace-tabs:has(> :nth-child(4)) { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .expense-workspace-tabs button { text-wrap: balance; }
  .expense-workspace-actions { grid-row: 1; grid-column: 2; }
  .expense-workspace-head button,.expense-workspace-actions :slotted(button) { min-height: 44px; padding-inline: 4px; }
}
@container expense (max-width: 340px) {
  .expense-workspace-title { grid-column: 1/-1; }
  .expense-workspace-actions { grid-row: 2; grid-column: 1/-1; }
  .expense-workspace-tabs { grid-row: 3; }
}
@media (max-width: 600px) { .expense-workspace { padding: 12px; border-radius: 10px; } }
</style>
