<template>
  <section class="wechat-login" :class="{ compact }" :aria-label="loginTitle">
    <h2 v-if="scan?.state === 'ready'">企业微信身份已确认</h2>
    <h2 v-else-if="!compact">{{ loginTitle }}</h2>
    <WechatLoginPanel v-if="!direct && waiting" :key="scan.session_id" :panel-url="scan.panel_url"
      :scan-url="scan.scan_url" :public-origin="schoolOrigin()" :open-browser="openPanelInBrowser" :compact="compact" :size="compact ? 220 : 280">
      <template v-if="compact" #tools="{ open, opening, alternate }">
        <details class="login-help" @keydown.esc.prevent="closeHelp">
          <summary aria-label="企业微信登录帮助" title="登录帮助"><span aria-hidden="true">?</span></summary>
          <div class="help-content">
            <strong>登录帮助</strong>
            <p>可使用已登录的电脑企业微信确认，或用手机企业微信扫码。首次绑定请先用账号密码登录，在个人设置中绑定企业微信。</p>
            <p class="countdown">本次登录剩余 {{ seconds }} 秒</p>
            <div class="help-actions" @click="closeHelp">
              <button v-if="alternate" type="button" @click="alternate">使用备用二维码</button>
              <button v-if="open" type="button" :disabled="opening" @click="open">在系统浏览器中登录</button>
              <button type="button" :disabled="busy" @click="create">刷新二维码</button>
              <button type="button" :disabled="busy" @click="cancel">取消登录</button>
            </div>
          </div>
        </details>
      </template>
    </WechatLoginPanel>
    <p v-if="!direct && busy && !scan" role="status">正在获取企业微信登录二维码…</p>
    <p v-if="waiting && !direct && !compact" class="countdown">本次登录剩余 {{ seconds }} 秒</p>
    <p v-if="direct && busy && !scan" class="scan-guidance" role="status">正在前往企业微信授权…</p>
    <p v-if="!direct && scan?.state === 'scanned'" class="scan-guidance">请在企业微信中完成确认。</p>
    <p v-if="scan?.state === 'ready' && accounts.length === 1" class="scan-guidance" role="status">正在登录…</p>
    <fieldset v-if="scan?.state === 'ready' && accounts.length > 1">
      <legend><FormFieldLabel :required="true" help="选择当前学校中本人已绑定的账号">请选择登录账号</FormFieldLabel></legend>
      <label v-for="account in accounts" :key="account.id" class="account-option">
        <input v-model="selectedAccount" type="radio" :value="account.id" name="wechat-login-account" :disabled="busy">
        <span>{{ account.name }} · {{ account.login_name }}<small>{{ account.role_name }}{{ organizationLabel(account) }}</small></span>
      </label>
      <button type="button" :disabled="busy || !selectedAccount" @click="login">{{ busy ? '正在登录' : '确认登录' }}</button>
    </fieldset>
    <p v-if="message" class="message" role="status">{{ message }}</p>
    <p v-if="!compact" class="scan-binding-hint">首次绑定请使用账号密码登录，在个人设置中绑定企业微信。</p>
    <div v-if="!compact || (!waiting && !busy)" class="actions">
      <button v-if="scan?.state !== 'ready'" type="button" :disabled="busy" @click="create()">{{ direct ? '重新授权' : waiting ? '刷新二维码' : '重新获取' }}</button>
      <button v-if="waiting || scan?.state === 'ready'" type="button" :disabled="busy" @click="cancel">取消登录</button>
    </div>
  </section>
</template>

<script setup>
import FormFieldLabel from './FormFieldLabel.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import WechatLoginPanel from './WechatLoginPanel.vue';
import { readWechatH5Login, rememberWechatH5Login } from '../wechatH5Login';

const props = defineProps({ request: { type: Function, required: true }, publicOrigin: { type: [String, Function], default: '' }, client: { type: String, default: 'WEB' }, direct: Boolean, compact: Boolean });
const emit = defineEmits(['logged-in']);
const desktop = window.__PRACTICAL_DESKTOP__;
const openPanelInBrowser = typeof desktop?.openExternal === 'function' ? url => desktop.openExternal(url, 'browser') : undefined;
const loginTitle = computed(() => props.direct ? '企业微信免密登录' : props.client === 'WEB' ? '企业微信登录' : '企业微信扫码登录');
const scan = ref(null);
const waiting = computed(() => ['pending', 'scanned'].includes(scan.value?.state));
const accounts = ref([]);
const selectedAccount = ref(null);
const busy = ref(false);
const message = ref('');
const now = ref(Date.now());
const seconds = computed(() => scan.value ? Math.max(0, Math.ceil((scan.value.expiresAt - now.value) / 1000)) : 0);
let generation = 0;
let pollTimer = null;
let countdownTimer = null;
let disposed = false;
let leavingForAuthorization = false;
let pendingController = null;
let consumeController = null;

function closeHelp(event) {
  const details = event.currentTarget.closest('details');
  details.open = false;
  details.querySelector('summary').focus();
}

function schoolOrigin() {
  const value = typeof props.publicOrigin === 'function' ? props.publicOrigin() : props.publicOrigin;
  return new URL(value || window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin).origin;
}

function organizationLabel(account) {
  const names = (account.organization_scopes || []).map(scope => scope.organization_name || scope.name || scope.profession_name || scope.dep_name).filter(Boolean);
  return names.length ? ` · ${[...new Set(names)].join('、')}` : '';
}

function stop() {
  clearTimeout(pollTimer);
  pollTimer = null;
  pendingController?.abort();
  pendingController = null;
}

async function cancelSession(id, requester = props.request) {
  if (!id) return;
  await requester('/auth/wechat-login/cancel', { method: 'POST', body: JSON.stringify({ session_id: id }), keepalive: true, refreshOnUnauthorized: false, timeoutMs: 5000 }).catch(() => {});
}

async function cancel() {
  generation++;
  stop();
  consumeController?.abort();
  consumeController = null;
  const current = scan.value;
  scan.value = null;
  accounts.value = [];
  selectedAccount.value = null;
  busy.value = false;
  message.value = '已取消企业微信登录。';
  if (props.direct) rememberWechatH5Login();
  if (current && ['pending', 'scanned', 'ready'].includes(current.state)) await cancelSession(current.session_id, current.requester);
}

async function create() {
  if (busy.value || disposed) return;
  const version = ++generation;
  const requester = props.request;
  const previous = scan.value;
  stop();
  scan.value = null;
  accounts.value = [];
  selectedAccount.value = null;
  busy.value = true;
  message.value = '';
  let createdId = '';
  try {
    if (previous && ['pending', 'scanned', 'ready'].includes(previous.state)) await cancelSession(previous.session_id, previous.requester);
    if (disposed || version !== generation) return;
    const origin = schoolOrigin();
    if (new URL(origin).protocol !== 'https:') throw new Error('企业微信登录需要学校 HTTPS 地址，请检查学校连接。');
    const input = { client: props.client };
    if (!props.direct && props.client === 'WEB') input.web_panel = true;
    if (props.direct) {
      if (!rememberWechatH5Login()) throw new Error('请允许此页面保存本次授权状态，或使用账号密码登录。');
      input.h5_return = window.location.pathname + window.location.search + window.location.hash;
    }
    const result = await requester('/auth/wechat-login/create', { method: 'POST', body: JSON.stringify(input), refreshOnUnauthorized: false });
    createdId = result.session_id;
    if (disposed || version !== generation) { await cancelSession(createdId, requester); return; }
    const url = new URL(result.scan_url);
    if (url.origin !== origin || url.protocol !== 'https:' || url.pathname !== '/api/auth/wechat-login/start' || url.username || url.password) throw new Error('授权地址与当前学校不一致，请联系管理员。');
    if (!/^[a-f0-9]{64}$/.test(result.session_id) || !Number.isFinite(Number(result.expires_in)) || result.expires_in <= 0) throw new Error('企业微信登录响应无效，请重试。');
    scan.value = { ...result, requester, expiresAt: Date.now() + result.expires_in * 1000 };
    if (props.direct) {
      if (!rememberWechatH5Login(result.session_id, input.h5_return)) throw new Error('无法保存本次授权状态，请使用账号密码登录。');
      leavingForAuthorization = true;
      window.location.assign(url.href);
      return;
    }
    now.value = Date.now();
    schedulePoll(version);
  } catch (error) {
    leavingForAuthorization = false;
    if (createdId) await cancelSession(createdId, requester);
    if (!disposed && version === generation) message.value = error.message || '未能发起企业微信登录，请重试。';
  } finally {
    if (!disposed && version === generation) busy.value = false;
  }
}

function schedulePoll(version) {
  pollTimer = setTimeout(() => poll(version), 2000);
}

async function poll(version) {
  if (disposed || version !== generation || !scan.value || !['pending', 'scanned', 'ready'].includes(scan.value.state)) return;
  if (Date.now() >= scan.value.expiresAt) { expire(); return; }
  const current = scan.value;
  const controller = new AbortController();
  pendingController = controller;
  try {
    const result = await current.requester(`/auth/wechat-login/status?session_id=${encodeURIComponent(current.session_id)}`, { refreshOnUnauthorized: false, signal: controller.signal });
    if (disposed || version !== generation || scan.value !== current) return;
    const remaining = Number(result.expires_in);
    if (Number.isFinite(remaining)) current.expiresAt = Math.min(current.expiresAt, Date.now() + Math.max(0, remaining) * 1000);
    if (Date.now() >= current.expiresAt) { expire(); return; }
    current.state = result.state;
    message.value = result.message || '';
    if (result.state === 'ready') {
      accounts.value = Array.isArray(result.accounts) ? result.accounts : [];
      selectedAccount.value = accounts.value.length === 1 ? accounts.value[0].id : null;
      if (accounts.value.length === 1) await login();
      return;
    }
    if (props.direct && ['pending', 'scanned'].includes(result.state)) {
      message.value = '企业微信授权尚未完成，可重新授权或使用其他方式登录。';
      return;
    }
    if (['expired', 'cancelled', 'unbound', 'failed', 'consumed'].includes(result.state)) {
      if (props.direct) rememberWechatH5Login();
      if (!message.value) message.value = result.state === 'expired' ? '本次企业微信登录已过期，请重新发起。' : '本次企业微信登录已结束。';
      return;
    }
  } catch (error) {
    if (disposed || version !== generation || scan.value !== current) return;
    message.value = error.message || '读取企业微信授权状态失败，请重试。';
  } finally {
    if (pendingController === controller) pendingController = null;
  }
  if (!disposed && version === generation) schedulePoll(version);
}

function expire() {
  if (busy.value || !scan.value || !['pending', 'scanned', 'ready'].includes(scan.value.state)) return;
  const id = scan.value.session_id;
  const requester = scan.value.requester;
  scan.value.state = 'expired';
  accounts.value = [];
  selectedAccount.value = null;
  message.value = '本次企业微信登录已过期，请重新发起。';
  if (props.direct) rememberWechatH5Login();
  generation++;
  stop();
  cancelSession(id, requester);
}

async function login() {
  if (disposed || busy.value || !selectedAccount.value || scan.value?.state !== 'ready') return;
  if (Date.now() >= scan.value.expiresAt) { expire(); return; }
  const version = generation;
  const current = scan.value;
  const accountId = selectedAccount.value;
  if (!accounts.value.some(account => account.id === accountId)) return;
  const requester = current.requester;
  const controller = new AbortController();
  consumeController = controller;
  stop();
  busy.value = true;
  message.value = '';
  try {
    const result = await requester('/auth/wechat-login/consume', { method: 'POST', body: JSON.stringify({ session_id: current.session_id, account_id: accountId }), refreshOnUnauthorized: false, signal: controller.signal });
    if (disposed || version !== generation || scan.value !== current) return;
    current.state = 'consumed';
    if (props.direct) rememberWechatH5Login(null);
    stop();
    emit('logged-in', result);
  } catch (error) {
    if (!disposed && version === generation && scan.value === current) {
      current.state = 'failed';
      if (props.direct) rememberWechatH5Login();
      accounts.value = [];
      selectedAccount.value = null;
      message.value = error.message || '登录失败，请重新发起企业微信登录。';
      cancelSession(current.session_id, requester);
    }
  } finally {
    if (consumeController === controller) consumeController = null;
    if (!disposed && version === generation && scan.value === current) busy.value = false;
  }
}

function onPageHide() {
  if (props.direct) stop();
  else cancel();
}
function onPageShow(event) {
  if (event.persisted && props.direct && leavingForAuthorization) {
    leavingForAuthorization = false;
    poll(generation);
  }
}

watch(() => [schoolOrigin(), props.client], () => { cancel(); });
onMounted(() => {
  countdownTimer = setInterval(() => { now.value = Date.now(); if (scan.value && seconds.value === 0) expire(); }, 1000);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  const saved = props.direct && readWechatH5Login();
  if (saved && /^[a-f0-9]{64}$/.test(saved)) {
    scan.value = { session_id: saved, state: 'scanned', requester: props.request, expiresAt: Date.now() + 300000 };
    poll(generation);
  } else create();
});
onBeforeUnmount(() => {
  disposed = true;
  clearInterval(countdownTimer);
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('pageshow', onPageShow);
  if (!leavingForAuthorization && scan.value?.state !== 'consumed') cancel();
});
defineExpose({ cancel });
</script>

<style scoped>
.wechat-login { color: var(--theme-text, inherit); text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }
h2 { margin: 10px 0 22px; font-size: 20px; font-weight: 600; line-height: 1.6; }
.scan-binding-hint { color: var(--muted, #64748b); font-size: 12px; max-width: 320px; }
.wechat-login p { margin: 12px 0; line-height: 1.6; }
.countdown { font-size: 12px; color: var(--muted, #64748b); }
.scan-guidance { max-width: 320px; font-size: 13px; color: var(--muted, #64748b); }
.message { overflow-wrap: anywhere; }
fieldset { width: 100%; box-sizing: border-box; margin: 12px 0; padding: 12px; border: 1px solid var(--theme-border, #cbd5e1); border-radius: 8px; text-align: left; }
.wechat-login .account-option { display: flex; align-items: center; gap: 10px; padding: 10px 0; cursor: pointer; }
.wechat-login .account-option input { width: 16px; height: 16px; padding: 0; flex-shrink: 0; }
.account-option small { display: block; margin-top: 4px; opacity: .8; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
button { padding: 10px 16px; border: 1px solid var(--theme-border, #cbd5e1); border-radius: 8px; background: var(--theme-panel, #f8fafc); color: inherit; cursor: pointer; }
button:disabled { opacity: .6; cursor: wait; }
fieldset button { width: 100%; margin-top: 10px; background: var(--theme-accent, #2563eb); color: var(--primary-contrast, #fff); border-color: transparent; }
.wechat-login.compact { position: relative; gap: 5px; width: 100%; }
.compact h2 { margin: 0; font-size: 16px; }
.compact p { margin: 2px 0; font-size: 13px; }
.login-help > summary { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; color: var(--theme-text, #334155); cursor: pointer; list-style: none; }
.login-help > summary::-webkit-details-marker { display: none; }
.login-help > summary > span { display: grid; place-items: center; width: 16px; height: 16px; border: 1px solid currentColor; border-radius: 50%; font: 600 12px/1 system-ui, sans-serif; }
.login-help[open] > summary, .login-help > summary:hover { background: var(--theme-border, #dce5ed); }
.help-content { position: absolute; z-index: 2; inset-inline: 0; bottom: 34px; margin-inline: auto; width: min(100%, 282px); box-sizing: border-box; padding: 12px 14px; border: 1px solid var(--theme-border, #dce5ed); border-radius: 10px; background: var(--theme-panel, #fff); color: var(--theme-text, #253443); box-shadow: 0 4px 18px #0002; text-align: left; }
.help-content strong { font-size: 14px; }
.help-content p { margin: 6px 0; line-height: 1.5; }
.help-actions { display: flex; flex-wrap: wrap; gap: 2px 12px; }
.help-actions button { min-height: 28px; padding: 2px 0; border: 0; background: none; color: var(--theme-accent, #2563eb); font: inherit; font-size: 12px; }
</style>
