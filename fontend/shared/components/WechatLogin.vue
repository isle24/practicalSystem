<template>
  <section class="wechat-login" :class="{ compact }" :aria-label="loginTitle">
    <h2 v-if="scan?.state === 'ready'">企业微信身份已确认</h2>
    <h2 v-else-if="scan?.state === 'binding_required'">绑定本校账号</h2>
    <h2 v-else-if="!compact">{{ loginTitle }}</h2>
    <WechatLoginPanel v-if="!direct && waiting && !registering" ref="panel" :key="scan.session_id" :panel-url="scan.panel_url"
      :scan-url="scan.scan_url" :public-origin="schoolOrigin()" :open-browser="openPanelInBrowser" :compact="compact" :size="compact ? 320 : 280" />
    <p v-if="!direct && busy && !scan" role="status">正在获取企业微信登录二维码…</p>
    <p v-if="waiting && !direct && !compact" class="countdown">本次登录剩余 {{ seconds }} 秒</p>
    <p v-if="direct && busy && !scan" class="scan-guidance" role="status">正在前往企业微信授权…</p>
    <p v-if="!direct && scan?.state === 'scanned' && !registering" class="scan-guidance">请在企业微信中完成确认。</p>
    <p v-if="scan?.state === 'ready' && accounts.length === 1" class="scan-guidance" role="status">正在登录…</p>
    <form v-if="scan?.state === 'binding_required'" class="binding-form" @submit.prevent="bindAccount">
      <p>{{ scan.bindingHint || '已确认企业微信身份。请确认是本人扫码，再验证一次本校教师或学生账号。绑定后直接登录。' }}</p>
      <label>
        <FormFieldLabel required>本校账号</FormFieldLabel>
        <input v-model.trim="bindName" required maxlength="80" autocomplete="username" placeholder="请输入本人系统账号" :disabled="busy || captcha.state.loading">
      </label>
      <label>
        <FormFieldLabel required>密码</FormFieldLabel>
        <input v-model="bindPassword" type="password" required autocomplete="current-password" placeholder="请输入账号密码" :disabled="busy || captcha.state.loading">
      </label>
      <LoginCaptchaInput v-if="captcha.state.required" v-model="captcha.state.code" :captcha="captcha.state.captcha" :busy="busy || captcha.state.loading" @refresh="captcha.refresh" />
      <small v-if="captcha.state.error" role="alert">{{ captcha.state.error }}</small>
      <button type="submit" :disabled="busy || captcha.state.loading">{{ busy ? '正在验证…' : '绑定并登录' }}</button>
      <small>本次授权剩余 {{ seconds }} 秒</small>
    </form>
    <fieldset v-if="scan?.state === 'ready' && accounts.length > 1">
      <legend><FormFieldLabel :required="true" help="选择当前学校中本人已绑定的账号">请选择登录账号</FormFieldLabel></legend>
      <label v-for="account in accounts" :key="account.id" class="account-option">
        <input v-model="selectedAccount" type="radio" :value="account.id" name="wechat-login-account" :disabled="busy">
        <span>{{ account.name }} · {{ account.login_name }}<small>{{ account.role_name }}{{ organizationLabel(account) }}</small></span>
      </label>
      <button type="button" :disabled="busy || !selectedAccount" @click="login">{{ busy ? '正在登录' : '确认登录' }}</button>
    </fieldset>
    <p v-if="message" class="message" role="status">{{ message }}</p>
    <p v-if="!compact && waiting && !direct && !registering" class="scan-binding-hint">首次使用时，如需绑定，请在扫码后按提示验证本人账号。</p>
    <div v-if="!compact || registering || (!waiting && !busy)" class="actions">
      <button v-if="scan?.state !== 'ready' && !registering" type="button" :disabled="busy" @click="create()">{{ direct ? '重新授权' : waiting || scan?.state === 'binding_required' ? '刷新二维码' : '重新获取' }}</button>
      <button v-if="waiting || scan?.state === 'ready' || scan?.state === 'binding_required'" type="button" :disabled="busy" @click="cancel">取消登录</button>
    </div>
  </section>
</template>

<script setup>
import FormFieldLabel from './FormFieldLabel.vue';
import LoginCaptchaInput from './LoginCaptchaInput.vue';
import { useLoginCaptcha } from '../composables/useLoginCaptcha';
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import WechatLoginPanel from './WechatLoginPanel.vue';
import { readWechatH5Login, rememberWechatH5Login } from '../wechatH5Login';

const props = defineProps({ request: { type: Function, required: true }, publicOrigin: { type: [String, Function], default: '' }, client: { type: String, default: 'WEB' }, direct: Boolean, compact: Boolean });
const emit = defineEmits(['logged-in']);
const desktop = window.__PRACTICAL_DESKTOP__;
const listenWindowsReturn = inject('listenWindowsWechatReturn', null);
let unlistenReturn;
const openPanelInBrowser = typeof desktop?.openExternal === 'function' ? url => desktop.openExternal(url, 'browser') : undefined;
const loginTitle = computed(() => props.direct ? '企业微信免密登录' : props.client === 'WEB' ? '企业微信登录' : '企业微信扫码登录');
const scan = ref(null);
const bindName = ref('');
const bindPassword = ref('');
const captcha = useLoginCaptcha({ loginName: () => bindName.value, request: props.request });
const activeStates = ['pending', 'scanned', 'binding_required', 'ready'];
watch(() => scan.value?.state, state => {
  if (state === 'binding_required') return;
  bindName.value = bindPassword.value = '';
  captcha.clear();
});
const panel = ref(null);
const waiting = computed(() => ['pending', 'scanned'].includes(scan.value?.state));
const registering = computed(() => scan.value?.state === 'scanned' && scan.value.phase === 'register');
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
  if (current && activeStates.includes(current.state)) await cancelSession(current.session_id, current.requester);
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
    if (previous && activeStates.includes(previous.state)) await cancelSession(previous.session_id, previous.requester);
    if (disposed || version !== generation) return;
    const origin = schoolOrigin();
    if (new URL(origin).protocol !== 'https:') throw new Error('企业微信登录需要学校 HTTPS 地址，请检查学校连接。');
    const input = { client: props.client };
    if (!props.direct && props.client === 'WEB') input.web_panel = true;
    if (listenWindowsReturn && props.compact && input.web_panel) input.windows_return = true;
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
    if (controller.signal.aborted || disposed || version !== generation || scan.value !== current) return;
    const remaining = Number(result.expires_in);
    if (Number.isFinite(remaining)) current.expiresAt = Math.min(current.expiresAt, Date.now() + Math.max(0, remaining) * 1000);
    if (Date.now() >= current.expiresAt) { expire(); return; }
    current.state = result.state;
    current.phase = result.phase;
    message.value = result.message || '';
    if (result.state === 'binding_required') {
      current.bindingHint = message.value;
      message.value = '';
      current.returnCode = result.return_code;
      return;
    }
    if (result.state === 'ready') {
      accounts.value = Array.isArray(result.accounts) ? result.accounts : [];
      selectedAccount.value = accounts.value.length === 1 ? accounts.value[0].id : null;
      current.returnCode = result.return_code;
      if (accounts.value.length === 1) await login();
      return;
    }
    if (props.direct && waiting.value && !registering.value) {
      message.value = '企业微信授权尚未完成，可重新授权或使用其他方式登录。';
      return;
    }
    if (['expired', 'cancelled', 'unbound', 'failed', 'consumed'].includes(result.state)) {
      if (props.direct) rememberWechatH5Login();
      if (!message.value) message.value = result.state === 'expired' ? '本次企业微信登录已过期，请重新发起。' : '本次企业微信登录已结束。';
      return;
    }
  } catch (error) {
    if (controller.signal.aborted || disposed || version !== generation || scan.value !== current) return;
    message.value = error.message || '读取企业微信授权状态失败，请重试。';
  } finally {
    if (pendingController === controller) pendingController = null;
  }
  if (!disposed && version === generation) schedulePoll(version);
}

function expire() {
  if (busy.value || !scan.value || !activeStates.includes(scan.value.state)) return;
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

async function bindAccount() {
  const current = scan.value;
  if (disposed || busy.value || current?.state !== 'binding_required' || !(await captcha.ready())) return;
  if (disposed || current !== scan.value || current.state !== 'binding_required' || busy.value) return;
  if (Date.now() >= current.expiresAt) { expire(); return; }
  const controller = new AbortController();
  consumeController = controller;
  busy.value = true;
  message.value = '';
  try {
    const result = await current.requester('/auth/wechat-login/bind', {
      method: 'POST', refreshOnUnauthorized: false, signal: controller.signal,
      body: JSON.stringify({ session_id: current.session_id, return_code: current.returnCode,
        login_name: bindName.value, password: bindPassword.value, ...captcha.payload() }),
    });
    if (disposed || scan.value !== current) return;
    accounts.value = [{ id: result.account_id }];
    selectedAccount.value = result.account_id;
    current.state = 'ready';
  } catch (error) {
    if (!disposed && scan.value === current) {
      captcha.accept(error);
      message.value = error.message || '绑定失败，请重试。';
    }
    return;
  } finally {
    if (consumeController === controller) consumeController = null;
    if (scan.value === current) {
      busy.value = false;
      bindPassword.value = '';
    }
  }
  await login();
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
    const result = await requester('/auth/wechat-login/consume', { method: 'POST', body: JSON.stringify({ session_id: current.session_id, account_id: accountId, return_code: current.returnCode }), refreshOnUnauthorized: false, signal: controller.signal });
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

function onWindowsReturn(payload) {
  const state = scan.value?.windows_state;
  if (!state || state !== payload?.state || !waiting.value || pendingController) return;
  clearTimeout(pollTimer);
  void poll(generation);
}
function onPageShow(event) {
  if (event.persisted && props.direct && waiting.value) {
    leavingForAuthorization = false;
    stop();
    poll(generation);
  }
}

watch(() => [schoolOrigin(), props.client], () => { cancel(); });
onMounted(() => {
  if (listenWindowsReturn && props.compact && !props.direct) {
    listenWindowsReturn(onWindowsReturn).then(off => { if (disposed) void off(); else unlistenReturn = off; })
      .catch(() => { /* 已确认的会话仍可在原窗口领取。 */ });
  }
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
  unlistenReturn?.();
  clearInterval(countdownTimer);
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('pageshow', onPageShow);
  if (!leavingForAuthorization && scan.value?.state !== 'consumed') cancel();
});
defineExpose({ create, cancel, busy, waiting, registering, seconds, panel });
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
.wechat-login.compact { min-height: 230px; justify-content: center; gap: 5px; width: 100%; }
.compact h2 { margin: 0; font-size: 16px; }
.compact p { margin: 2px 0; font-size: 13px; }
.binding-form { display: grid; gap: 12px; width: 100%; max-width: 360px; text-align: left; }
.binding-form label { display: grid; gap: 5px; margin: 0; font-size: 14px; }
.binding-form p, .binding-form small { margin: 0; color: var(--muted, var(--app-text-secondary, #64748b)); line-height: 1.6; font-size: 13px; }
.binding-form small { text-align: center; font-size: 12px; }
.binding-form input { box-sizing: border-box; width: 100%; min-width: 0; padding: 10px 12px; font: inherit; color: inherit; border: 1px solid var(--line, var(--app-line, #cbd5e1)); background: var(--surface, var(--app-surface, transparent)); border-radius: 8px; }
.binding-form button[type=submit] { color: white; background: var(--primary, var(--app-primary, #2563eb)); border-color: transparent; font-weight: 600; }
</style>
