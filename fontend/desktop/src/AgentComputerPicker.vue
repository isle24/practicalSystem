<template>
  <dialog ref="picker" class="editor-dialog computer-picker" aria-labelledby="computer-heading" @close="clear" @cancel="clear">
    <header class="dialog-heading">
      <h2 id="computer-heading">操作电脑</h2>
      <button type="button" class="icon-button" aria-label="关闭窗口选择" @click="picker.close()"><X :size="17" /></button>
    </header>
    <div class="computer-body">
      <p>仅为本轮对话选择一个窗口。每次发图和操作都需你确认，请避开登录页和敏感资料。模型需支持识图和工具调用。</p>
      <div class="computer-search">
        <input v-model="search" type="search" autofocus placeholder="按应用或标题搜索窗口" aria-label="搜索窗口" />
        <button type="button" :disabled="loading" @click="load(false)"><RefreshCw :size="14" />刷新</button>
      </div>
      <p v-if="error" class="computer-error" role="alert">{{ error }}</p>
      <p v-else-if="loading" role="status">正在读取可用窗口…</p>
      <div v-else-if="!permissions.screen || !permissions.input" class="computer-permission">
        <strong>请先允许{{ !permissions.screen ? '屏幕录制' : '辅助功能' }}</strong>
        <p>在系统设置的「隐私与安全性」中允许实践系统录制屏幕和使用辅助功能。按系统提示重启客户端，或返回这里刷新。</p>
        <button type="button" @click="load(true)">请求系统权限</button>
      </div>
      <ul v-else-if="visible.length" aria-label="选择目标窗口（必选）">
        <li v-for="item in visible" :key="item.target.pid + '-' + item.target.id">
          <button type="button" :disabled="disabled" @click="select(item)">
            <AppWindow :size="19" aria-hidden="true" />
            <span><bdi>{{ item.title }}</bdi><small>{{ item.app }} · {{ item.width }} × {{ item.height }}</small></span>
            <ChevronRight :size="16" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <p v-else role="status">{{ search.trim() ? '没有匹配的窗口。' : '没有可用窗口，请先打开其他应用并取消最小化，再刷新。' }}</p>
    </div>
    <footer>窗口列表只在本机显示。截图不会存入会话历史。</footer>
  </dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { AppWindow, ChevronRight, RefreshCw, X } from '@lucide/vue';

const props = defineProps({ request: { type: Function, required: true }, disabled: Boolean });
const emit = defineEmits(['select']);
const picker = ref(null), search = ref(''), loading = ref(false), error = ref('');
const permissions = ref({}), windows = ref([]);
let generation = 0;
const visible = computed(() => {
  const term = search.value.trim().toLocaleLowerCase();
  return windows.value.filter(item => (item.app + ' ' + item.title).toLocaleLowerCase().includes(term));
});
function clear() {
  generation++;
  windows.value = [];
  permissions.value = {};
  search.value = error.value = '';
  loading.value = false;
}
async function load(request) {
  const version = ++generation;
  loading.value = true;
  error.value = '';
  windows.value = [];
  try {
    const data = await props.request(request ? 'computer-permissions' : 'computer-windows', {}, 'computer-windows');
    if (!data || version !== generation || !picker.value?.open) return;
    permissions.value = { screen: data.screen, input: data.input };
    windows.value = data.windows || [];
  } catch (reason) {
    if (version === generation) error.value = reason.message;
  } finally {
    if (version === generation) loading.value = false;
  }
}
function select(item) {
  if (props.disabled || loading.value) return;
  picker.value.close();
  emit('select', item);
}
function open() {
  if (props.disabled) return;
  picker.value.showModal();
  load(false);
}
watch(() => props.disabled, disabled => { if (disabled) picker.value?.close(); });
defineExpose({ open, close: () => picker.value?.close() });
</script>

<style scoped>
.computer-picker[open] { display: flex; flex-direction: column; width: 520px; }
.computer-body { display: flex; flex-direction: column; min-height: 0; padding: 16px 20px 10px; gap: 14px; overflow: auto; }
.computer-body p, footer { color: var(--muted); font-size: 13px; line-height: 1.65; margin: 0; }
.computer-search, .computer-body button { display: flex; align-items: center; gap: 8px; }
.computer-search input { flex: 1; }
.computer-body ul { margin: 0; padding: 2px; list-style: none; overflow-y: auto; max-height: 43dvh; min-height: 84px; }
.computer-body li + li { border-top: 1px solid var(--border); }
.computer-body li button { width: 100%; padding: 11px 8px; border: 0; gap: 12px; text-align: left; font-size: 14px; }
.computer-body li span { flex: 1; min-width: 0; }
.computer-body bdi, .computer-body small { display: block; text-overflow: ellipsis; overflow: hidden; }
.computer-body small, .computer-body svg { color: var(--muted); }
.computer-body small { margin-top: 4px; font-size: 12px; }
.computer-body li button:focus-visible { outline-offset: -2px; }
.computer-permission { display: grid; justify-items: start; gap: 8px; padding: 12px; border-radius: 8px; background: var(--soft); }
.computer-body .computer-error { color: var(--error); }
footer { padding: 12px 20px; border-top: 1px solid var(--border); font-size: 12px; }
</style>
