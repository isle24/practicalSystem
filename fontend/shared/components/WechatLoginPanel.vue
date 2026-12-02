<template>
  <div class="wechat-panel" :class="{ compact }">
    <div class="panel-content" :class="{ 'with-panel': compact ? showOfficial : panelHref && !failed && !mobileSelected }">
      <iframe v-if="panelHref && !failed" ref="frame" :src="panelHref" :title="desktopAvailable ? '企业微信账号快捷登录' : '企业微信登录'"
        :class="{ visible: showOfficial }" :aria-hidden="!showOfficial" :inert="!showOfficial"
        sandbox="allow-scripts allow-same-origin allow-top-navigation-to-custom-protocols"
        referrerpolicy="origin" allow="local-network-access 'src' https://login.work.weixin.qq.com"
        @error="failed = true"></iframe>
      <div v-if="!showOfficial" class="panel-qr">
        <QRCode :value="scanUrl" :size="size" label="企业微信扫码二维码" />
        <span>{{ compact ? '打开手机企业微信扫一扫登录' : '请使用手机企业微信扫码' }}</span>
      </div>
    </div>
    <div v-if="!compact && panelHref" class="panel-actions">
      <button v-if="ready && !failed" type="button" @click="mobileSelected = !mobileSelected">{{ mobileSelected ? '返回企业微信登录' : '使用备用二维码' }}</button>
      <button v-if="openBrowser" type="button" :disabled="opening" @click="open">{{ opening ? '正在打开…' : '在系统浏览器中登录' }}</button>
    </div>
    <p v-if="feedback" role="status">{{ feedback }}</p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import QRCode from './QRCode.vue';

const props = defineProps({
  panelUrl: { type: String, default: '' },
  scanUrl: { type: String, required: true },
  publicOrigin: { type: String, required: true },
  size: { type: Number, default: 280 },
  openBrowser: Function,
  compact: Boolean,
});
const frame = ref(null);
const ready = ref(false);
const desktopAvailable = ref(false);
const failed = ref(false);
const mobileSelected = ref(false);
const opening = ref(false);
const feedback = ref('');
const panelHref = computed(() => {
  if (!props.panelUrl) return '';
  try {
    const url = new URL(props.panelUrl);
    if (url.protocol === 'https:' && url.origin === props.publicOrigin && !url.username && !url.password &&
        url.pathname === '/api/auth/wechat-login/panel' && /^\?ticket=[a-f0-9]{64}$/.test(url.search) && !url.hash) return url.href;
  } catch {}
  return '';
});
const showOfficial = computed(() => Boolean(panelHref.value && ready.value && !failed.value && !mobileSelected.value && (!props.compact || desktopAvailable.value)));

function panelMessage(event) {
  if (!frame.value || event.source !== frame.value.contentWindow || event.origin !== props.publicOrigin) return;
  if (event.data?.type === 'practical-wecom-panel-ready') ready.value = true;
  if (event.data?.type === 'practical-wecom-panel-desktop-available') desktopAvailable.value = true;
  if (event.data?.type === 'practical-wecom-panel-unavailable') failed.value = true;
}

async function open() {
  const href = panelHref.value;
  if (!href || !props.openBrowser || opening.value) return;
  opening.value = true;
  try {
    await props.openBrowser(href);
    if (href === panelHref.value) feedback.value = '请在系统浏览器中完成企业微信确认。';
  } catch (error) {
    if (href === panelHref.value) feedback.value = error?.message || '无法打开系统浏览器，请使用手机扫码。';
  } finally {
    if (href === panelHref.value) opening.value = false;
  }
}

watch(panelHref, () => {
  ready.value = false;
  desktopAvailable.value = false;
  failed.value = false;
  mobileSelected.value = false;
  opening.value = false;
  feedback.value = '';
}, { flush: 'sync' });
onMounted(() => window.addEventListener('message', panelMessage));
onBeforeUnmount(() => window.removeEventListener('message', panelMessage));
</script>

<style scoped>
.wechat-panel { width: 100%; display: grid; justify-items: center; gap: 8px; }
.panel-content { position: relative; width: min(100%, 320px); }
.panel-content.with-panel { min-height: 380px; display: grid; place-items: center; }
.panel-content iframe { position: absolute; inset: 0; width: 100%; height: 380px; border: 0; visibility: hidden; }
.panel-content iframe.visible { visibility: visible; }
.panel-qr { display: grid; justify-items: center; gap: 6px; font-size: 13px; color: var(--muted, #64748b); }
.panel-actions { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
.panel-actions button { padding: 4px; border: 0; background: none; font: inherit; font-size: 13px; color: var(--theme-accent, #2563eb); cursor: pointer; }
.panel-actions button:disabled { opacity: .6; cursor: wait; }
.wechat-panel p { margin: 0; font-size: 13px; line-height: 1.5; }
.wechat-panel.compact { --panel-scale: .86; gap: 0; }
.compact .panel-qr { gap: 16px; color: var(--login-secondary, var(--muted)); }
.compact .shared-qr-code { box-sizing: border-box; display: grid; place-items: center; width: 184px; height: 184px; padding: 11px; border-radius: 18px; border: 1px solid rgba(255,255,255,.9); background: #fff; box-shadow: 0 8px 20px rgba(0,0,0,.06); }
.compact .shared-qr-code :deep(img) { display: block; width: 160px; height: 160px; }
.compact .panel-content.with-panel { width: min(100%, calc(320px * var(--panel-scale))); min-height: calc(380px * var(--panel-scale)); }
.compact .panel-content iframe { left: 50%; width: 320px; margin-left: -160px; border-radius: 16px; transform: scale(var(--panel-scale)); transform-origin: top center; }
:root:not([data-theme="dark"]) .compact .panel-content iframe { mix-blend-mode: multiply; }
@media (max-height: 640px), (max-width: 360px) { .wechat-panel.compact { --panel-scale: .82; } }
</style>
