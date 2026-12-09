<template>
  <Teleport to="body" :disabled="inline">
    <Transition name="update-row" mode="out-in" :css="inline">
      <div v-if="inline && state?.phase === 'downloading'" class="inline-download">
        <span class="download-track" role="progressbar" :aria-label="labels.downloading"
          :aria-valuemax="state.total || undefined" :aria-valuenow="state.total ? Math.min(state.bytes, state.total) : undefined">
          <span class="download-fill" :style="state.total ? { width: `${state.bytes / state.total * 100}%` } : undefined" />
        </span>
        <small class="download-size">{{ (state.bytes / 1048576).toFixed(1) }}<template v-if="state.total"> / {{ (state.total / 1048576).toFixed(1) }}</template> MB</small>
      </div>
      <aside v-else-if="state" :class="inline ? 'inline-update-note' : 'desktop-update-status'" role="status">
        <Download v-if="!inline" :size="21" />
        <div>
          <strong>{{ labels[state.phase] }}</strong>
          <progress v-if="state.phase === 'downloading'" :value="state.total ? state.bytes : undefined" :max="state.total || undefined" />
          <small v-if="!inline && state.total">{{ (state.bytes / 1048576).toFixed(1) }} / {{ (state.total / 1048576).toFixed(1) }} MB</small>
        </div>
        <button v-if="['error', 'cancelled', 'ready'].includes(state.phase)" type="button" title="关闭" @click="state = null"><X :size="17" /></button>
      </aside>
    </Transition>
  </Teleport>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { Download, X } from '@lucide/vue';
defineProps({ inline: Boolean });
const state = ref(null);
const labels = { downloading: '正在下载客户端更新', ready: '校验完成，等待安装确认', installing: '正在安装，请稍候', cancelled: '已取消安装', error: '更新未完成，请重新检查' };
function receive(event) { if (labels[event.detail?.phase]) state.value = event.detail; }
onMounted(() => window.addEventListener('desktop-update-progress', receive));
onBeforeUnmount(() => window.removeEventListener('desktop-update-progress', receive));
</script>
<style scoped>
.desktop-update-status{position:fixed;z-index:80000;right:24px;bottom:160px;background:var(--surface);border:1px solid var(--line);box-shadow:0 8px 32px #26395026;border-radius:8px;display:flex;align-items:center;gap:16px;padding:20px;color:var(--muted);max-width:calc(100vw - 48px);box-sizing:border-box}.desktop-update-status div{display:flex;flex-direction:column;gap:10px;min-width:220px}.desktop-update-status strong{font-size:14px}.desktop-update-status small{font-size:12px;color:var(--muted)}.desktop-update-status progress{width:100%;accent-color:var(--primary)}.desktop-update-status button{border:0;background:transparent;color:var(--muted);cursor:pointer}
.inline-download, .inline-update-note {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  margin-bottom: 14px;
  overflow: hidden;
}
.inline-download { border-block: 1px solid var(--login-rule); }
.download-track {
  flex: 1;
  min-width: 0;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(0, 0, 0, .08);
}
.download-fill {
  display: block;
  height: 100%;
  max-width: 100%;
  border-radius: inherit;
  background: var(--primary, #1677ff);
  transition: width .2s linear;
}
.download-track:not([aria-valuenow]) .download-fill {
  width: 33.333%;
  animation: download-pending 1.2s ease-in-out infinite alternate;
}
@keyframes download-pending { to { transform: translateX(200%); } }
.download-size { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; color: #666; }
[data-theme="dark"] .download-track { background: rgba(255, 255, 255, .16); }
[data-theme="dark"] .download-size { color: var(--login-secondary); }
.inline-update-note { justify-content: space-between; font-size: 13px; color: var(--login-secondary); }
.inline-update-note button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; }
.inline-update-note button:hover { background: var(--login-hover); }
.update-row-enter-active, .update-row-leave-active { transition: height .2s ease, margin-bottom .2s ease, opacity .2s ease; }
.update-row-enter-from, .update-row-leave-to { height: 0; margin-bottom: 0; opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .update-row-enter-active, .update-row-leave-active, .download-fill { transition: none; }
  .download-track:not([aria-valuenow]) .download-fill { animation: none; }
}
</style>
