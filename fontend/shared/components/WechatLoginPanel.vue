<template>
  <div class="wechat-panel" :class="{ compact }">
    <h2 v-if="compact && nativeSchool && !showOfficial" class="panel-qr-title">企业微信扫码</h2>
    <div class="panel-content" :class="{ 'with-panel': compact ? showOfficial : panelHref && !failed && !mobileSelected }">
      <iframe v-if="panelHref && !failed" :key="frameVersion" ref="frame" :src="panelHref" :title="desktopAvailable ? '企业微信账号快捷登录' : '企业微信登录'"
        :class="{ visible: showOfficial }" :aria-hidden="!showOfficial" :inert="!showOfficial"
        sandbox="allow-scripts allow-same-origin allow-top-navigation-to-custom-protocols"
        referrerpolicy="origin" allow="local-network-access 'src' https://login.work.weixin.qq.com"
        @error="failed = true"></iframe>
      <div v-if="!showOfficial" class="panel-qr">
        <QRCode :value="scanUrl" :size="size" label="企业微信扫码二维码" />
        <span v-if="!compact">请使用手机企业微信扫码</span>
      </div>
    </div>
    <div v-if="showWindowsLaunch || (!compact && panelHref)" class="panel-actions">
      <button v-if="showWindowsLaunch" type="button" :disabled="!!opening" @click="open('client')">{{ opening === 'client' ? '正在打开…' : '打开企业微信' }}</button>
      <button v-if="!compact && ready && !failed" type="button" @click="toggleView">{{ mobileSelected ? '返回企业微信登录' : '使用备用二维码' }}</button>
      <button v-if="launchAttempted || (!compact && openBrowser)" type="button" :disabled="!!opening" @click="open('browser')">{{ opening === 'browser' ? '正在打开…' : '在系统浏览器中登录' }}</button>
    </div>
    <p v-if="feedback" role="status">{{ feedback }}</p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import QRCode from './QRCode.vue';

const nativeSchool = window.__PRACTICAL_DESKTOP__?.windowLabel === 'school';
const props = defineProps({
  panelUrl: { type: String, default: '' },
  scanUrl: { type: String, required: true },
  publicOrigin: { type: String, required: true },
  size: { type: Number, default: 280 },
  openBrowser: Function,
  compact: Boolean,
});
const frame = ref(null);
const frameVersion = ref(0);
const windowsLogin = props.compact && nativeSchool && window.__PRACTICAL_DESKTOP__.platform === 'windows';
const launchAttempted = ref(false);
const ready = ref(false);
const desktopAvailable = ref(false);
const failed = ref(false);
const mobileSelected = ref(false);
const opening = ref('');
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
const canSwitch = computed(() => ready.value && desktopAvailable.value && !failed.value);
const showOfficial = computed(() => Boolean(panelHref.value && ready.value && !failed.value && !mobileSelected.value && (!props.compact || desktopAvailable.value)));
const showWindowsLaunch = computed(() => windowsLogin && panelHref.value && !showOfficial.value && !mobileSelected.value);

function toggleView() { mobileSelected.value = !mobileSelected.value; }

function panelMessage(event) {
  if (!frame.value || event.source !== frame.value.contentWindow || event.origin !== props.publicOrigin) return;
  const result = /^practical-wecom-panel-(ready|desktop-available|desktop-offline|unavailable)$/.exec(event.data?.type);
  if (nativeSchool && result) {
    window.dispatchEvent(new CustomEvent('practical-diagnostics-event', { detail: { kind: 'wecom', state: result[1].replace('-', '_') } }));
  }
  if (event.data?.type === 'practical-wecom-panel-ready') ready.value = true;
  if (event.data?.type === 'practical-wecom-panel-desktop-available') {
    desktopAvailable.value = true;
    if (launchAttempted.value) feedback.value = '';
  }
  if (event.data?.type === 'practical-wecom-panel-desktop-offline') {
    desktopAvailable.value = false;
    if (props.compact) mobileSelected.value = false;
  }
  if (event.data?.type === 'practical-wecom-panel-unavailable') failed.value = true;
}

function recheckDesktop() {
  if (!launchAttempted.value || showOfficial.value || mobileSelected.value) return;
  ready.value = false;
  desktopAvailable.value = false;
  failed.value = false;
  frameVersion.value++;
}

async function open(target) {
  const href = panelHref.value;
  if (!href || opening.value) return;
  const client = target === 'client';
  opening.value = target;
  if (client) {
    launchAttempted.value = true;
    window.addEventListener('focus', recheckDesktop, { once: true });
  }
  try {
    if (windowsLogin) await window.__PRACTICAL_DESKTOP__.openExternal(href, `wechat-${target}`);
    else await props.openBrowser(href);
    if (href !== panelHref.value) return;
    if (client) {
      if (!showOfficial.value) feedback.value = '登录本机企业微信后，返回此窗口确认。';
      recheckDesktop();
    } else feedback.value = '请在系统浏览器中完成企业微信确认。';
  } catch (error) {
    if (href === panelHref.value) {
      if (client) window.removeEventListener('focus', recheckDesktop);
      feedback.value = error?.message || (client ? '无法打开企业微信，请使用手机扫码。' : '无法打开系统浏览器，请使用手机扫码。');
    }
  } finally {
    if (href === panelHref.value) opening.value = '';
  }
}

watch(panelHref, () => {
  window.removeEventListener('focus', recheckDesktop);
  launchAttempted.value = false;
  ready.value = false;
  desktopAvailable.value = false;
  failed.value = false;
  mobileSelected.value = false;
  opening.value = '';
  feedback.value = '';
}, { flush: 'sync' });
onMounted(() => window.addEventListener('message', panelMessage));
onBeforeUnmount(() => {
  window.removeEventListener('message', panelMessage);
  window.removeEventListener('focus', recheckDesktop);
});
defineExpose({ canSwitch, mobileSelected, toggleView });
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
.wechat-panel.compact { gap: 0; }
.wechat-panel .panel-qr-title { margin: 0 0 10px; font-size: 16px; line-height: 1.4; font-weight: 600; }
.compact .panel-content {
  box-sizing: border-box; width: 100%; display: grid; place-items: center;
}
.compact .panel-content.with-panel { min-height: 382px; background: #fff; border-radius: 18px; }
.compact .panel-content iframe { left: 50%; width: 320px; margin-left: -160px; }
.compact .panel-qr { padding: 12px; border-radius: 12px; background: #fff; box-shadow: 0 3px 14px #0000000c; }
.compact .shared-qr-code :deep(img) { display: block; width: 180px; height: 180px; image-rendering: pixelated; }
@media (max-width: 375px) {
  .compact .panel-content.with-panel { min-height: calc(380px * .88 + 2px); }
  .compact .panel-content iframe { transform: scale(.88); transform-origin: top center; }
}
@media (max-width: 330px) {
  .compact .panel-content.with-panel { min-height: calc(380px * .78 + 2px); }
  .compact .panel-content iframe { transform: scale(.78); }
}
</style>
