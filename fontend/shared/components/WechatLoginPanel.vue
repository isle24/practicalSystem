<template>
  <div class="wechat-panel" :class="{ compact }">
    <h2 v-if="compact && nativeSchool && !showOfficial && !showQuickCard" class="panel-qr-title">企业微信扫码</h2>
    <div class="panel-content" :class="{ 'with-panel': compact ? showOfficial : panelHref && !failed && !mobileSelected }">
      <iframe v-if="panelHref && !failed" :key="frameRevision" ref="frame" :src="panelHref" :title="desktopAvailable ? '企业微信账号快捷登录' : '企业微信登录'"
        :class="{ visible: showOfficial }" :aria-hidden="!showOfficial" :inert="!showOfficial"
        sandbox="allow-scripts allow-same-origin allow-top-navigation-to-custom-protocols"
        referrerpolicy="origin" allow="local-network-access 'src' https://login.work.weixin.qq.com"
        @error="panelUnavailable"></iframe>
      <div v-if="showQuickCard" class="windows-quick">
        <div class="quick-avatar" aria-hidden="true">
          <svg width="44" height="44" viewBox="0 0 48 48" fill="currentColor"><circle cx="24" cy="17" r="8"/><path d="M8 40a16 16 0 0 1 32 0z"/></svg>
          <span class="quick-badge"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.5 2 2 6 2 11c0 2.9 1.5 5.4 3.8 7.1-.2 1.1-.7 2.5-1.4 3.6-.2.3 0 .5.3.5 1.6-.4 3.3-1.1 4.5-1.7.9.2 1.8.3 2.8.3 5.5 0 10-4 10-9S17.5 2 12 2z"/></svg></span>
        </div>
        <strong>检测到本机企业微信</strong>
        <span class="quick-hint">{{ detection === 'offline' || failed ? '将在系统浏览器中确认账号' : '请在授权时确认当前账号' }}</span>
        <button type="button" class="quick-primary" :disabled="opening || checkingOnClick" @click="quickLogin">{{ checkingOnClick ? '正在检测企业微信…' : opening ? '正在打开…' : '使用企业微信登录' }}</button>
      </div>
      <div v-else-if="!showOfficial" class="panel-qr">
        <QRCode :value="scanUrl" :size="size" label="企业微信扫码二维码" />
        <span v-if="!compact">请使用手机企业微信扫码</span>
      </div>
    </div>
    <div v-if="(showWindowsBrowser && !showQuickCard) || (!compact && panelHref)" class="panel-actions">
      <button v-if="!compact && ready && !failed" type="button" @click="toggleView">{{ mobileSelected ? '返回企业微信登录' : '使用备用二维码' }}</button>
      <button v-if="showWindowsBrowser || (!compact && openBrowser)" type="button" :disabled="opening" @click="openInBrowser">{{ opening ? '正在打开…' : '在系统浏览器中登录' }}</button>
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
  preferQr: Boolean,
});
const frame = ref(null);
const windowsLogin = props.compact && nativeSchool && window.__PRACTICAL_DESKTOP__.platform === 'windows';
const ready = ref(false);
const detection = ref('pending');
const wecomRunning = ref(null);
const frameRevision = ref(0);
const desktopAvailable = computed(() => detection.value === 'available' && (!windowsLogin || wecomRunning.value !== false));
const checkingOnClick = ref(false);
let fallbackTimer;
let presenceTimer;
let presenceRead = 0;
const failed = ref(false);
const mobileSelected = ref(props.preferQr);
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
const canSwitch = computed(() => (ready.value && desktopAvailable.value && !failed.value) || (showWindowsBrowser.value && wecomRunning.value));
const showOfficial = computed(() => Boolean(panelHref.value && ready.value && !failed.value && !mobileSelected.value && (!props.compact || desktopAvailable.value)));
const showWindowsBrowser = computed(() => windowsLogin && Boolean(panelHref.value));
const showQuickCard = computed(() => showWindowsBrowser.value && wecomRunning.value && !mobileSelected.value && !showOfficial.value);

async function refreshPresence() {
  const href = panelHref.value;
  const desktop = window.__PRACTICAL_DESKTOP__;
  if (!windowsLogin || document.hidden || !href || !desktop?.checkWeComRunning) return;
  const read = ++presenceRead;
  const status = await desktop.checkWeComRunning(href).catch(() => null);
  if (read !== presenceRead || href !== panelHref.value || typeof status?.running !== 'boolean') return;
  if (wecomRunning.value === false && status.running) {
    detection.value = 'pending';
    ready.value = false;
    failed.value = false;
    frameRevision.value++;
  }
  wecomRunning.value = status.running;
}

function stopChecking() {
  clearTimeout(fallbackTimer);
  checkingOnClick.value = false;
}
function toggleView() {
  stopChecking();
  mobileSelected.value = !mobileSelected.value;
}
function quickLogin() {
  if (checkingOnClick.value || opening.value) return;
  if (detection.value !== 'pending' || failed.value) return openInBrowser();
  // 给已启动的官方检测留出本机请求的响应时间。
  checkingOnClick.value = true;
  fallbackTimer = setTimeout(() => { stopChecking(); void openInBrowser(); }, 2500);
}
function panelUnavailable() {
  failed.value = true;
  if (checkingOnClick.value) { stopChecking(); void openInBrowser(); }
}

function panelMessage(event) {
  if (!frame.value || event.source !== frame.value.contentWindow || event.origin !== props.publicOrigin) return;
  const result = /^practical-wecom-panel-(ready|desktop-available|desktop-offline|unavailable)$/.exec(event.data?.type);
  if (nativeSchool && result) {
    window.dispatchEvent(new CustomEvent('practical-diagnostics-event', { detail: { kind: 'wecom', state: result[1].replace('-', '_') } }));
  }
  if (event.data?.type === 'practical-wecom-panel-ready') ready.value = true;
  if (event.data?.type === 'practical-wecom-panel-desktop-available') {
    detection.value = 'available';
    stopChecking();
  }
  if (event.data?.type === 'practical-wecom-panel-desktop-offline') {
    detection.value = 'offline';
    if (props.compact && !windowsLogin) mobileSelected.value = false;
    if (checkingOnClick.value) { stopChecking(); void openInBrowser(); }
  }
  if (event.data?.type === 'practical-wecom-panel-unavailable') panelUnavailable();
}

async function openInBrowser() {
  const href = panelHref.value;
  if (!href || opening.value) return;
  opening.value = true;
  feedback.value = '';
  try {
    if (windowsLogin) await window.__PRACTICAL_DESKTOP__.openExternal(href, 'wechat-browser');
    else await props.openBrowser(href);
    if (href === panelHref.value) feedback.value = '请在系统浏览器中完成企业微信确认。';
  } catch (error) {
    if (href === panelHref.value) {
      feedback.value = error?.message || '无法打开系统浏览器，请使用手机扫码。';
    }
  } finally {
    if (href === panelHref.value) opening.value = false;
  }
}

watch(panelHref, () => {
  ready.value = false;
  detection.value = 'pending';
  stopChecking();
  wecomRunning.value = null;
  failed.value = false;
  mobileSelected.value = props.preferQr;
  opening.value = false;
  feedback.value = '';
  void refreshPresence();
}, { flush: 'sync' });
onMounted(() => {
  window.addEventListener('message', panelMessage);
  if (windowsLogin) {
    void refreshPresence();
    presenceTimer = setInterval(refreshPresence, 5000);
    window.addEventListener('focus', refreshPresence);
  }
});
onBeforeUnmount(() => {
  presenceRead++;
  clearInterval(presenceTimer);
  stopChecking();
  window.removeEventListener('focus', refreshPresence);
  window.removeEventListener('message', panelMessage);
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
.windows-quick { display: flex; flex-direction: column; align-items: center; width: 100%; padding: 12px 0 4px; }
.quick-avatar { position: relative; display: grid; place-items: center; width: 72px; height: 72px; margin-bottom: 14px; border: 2px solid #ffffffe6; border-radius: 20px; background: #e3edf6; color: #516e8c; box-shadow: 0 8px 20px #0000001f; }
.quick-badge { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 8px; color: #267efb; background: white; box-shadow: 0 2px 6px #0002; }
.windows-quick strong { font-size: 16px; font-weight: 600; }
.quick-hint { margin: 3px 0 22px; font-size: 13px; color: var(--login-secondary, #57575e); }
.windows-quick .quick-primary { width: 100%; min-height: 44px; padding: 8px 12px; border: 0; border-radius: 13px; background: #006bd6; color: #fff; font: inherit; font-size: 15px; font-weight: 500; cursor: pointer; box-shadow: 0 4px 12px #0071e347; }
.quick-primary:hover { filter: brightness(.94); }
.quick-primary:focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }
.quick-primary:disabled { opacity: .75; cursor: wait; }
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
