<template>
  <Teleport to="body">
    <section ref="screen" class="desktop-lock-screen" role="dialog" aria-modal="true" :aria-label="mode === 'recovery' ? '找回密码' : undefined" :aria-labelledby="mode === 'recovery' ? undefined : 'desktop-lock-heading'" tabindex="-1" @keydown="trapFocus">
      <header class="desktop-lock-window-controls">
        <div class="desktop-lock-drag" @mousedown.left="windowAction('drag')"></div>
        <button type="button" aria-label="最小化" @click="windowAction('minimize')"><Minus :size="15" /></button>
        <button type="button" aria-label="最大化或还原" @click="windowAction('maximize')"><Square :size="13" /></button>
        <button type="button" aria-label="退出并返回登录页" :disabled="exiting" @click="exit"><X :size="16" /></button>
      </header>

      <div class="desktop-lock-body">
        <div v-if="mode === 'recovery'" ref="viewTitle" class="desktop-lock-recovery" tabindex="-1">
          <PasswordRecovery :request="lock.recoveryRequest" :public-origin="publicOrigin" @close="selectMode('options')" @done="recovered" />
        </div>
        <div v-else class="desktop-lock-panel">
          <div v-if="mode === 'password'" class="desktop-lock-mark" aria-hidden="true">
            <Monitor class="desktop-lock-monitor" :size="154" :stroke-width=".17" />
            <LockKeyhole class="desktop-lock-keyhole" :size="20" :stroke-width="1.25" />
          </div>
          <h1 id="desktop-lock-heading" ref="viewTitle" tabindex="-1">{{ title }}</h1>
          <button v-if="!lock.initialized" class="desktop-lock-retry" type="button" :disabled="lock.busy || refreshing" @click="refreshStatus">{{ refreshing ? '正在读取…' : '重新读取锁定状态' }}</button>
          <template v-else-if="lock.locked">
            <form v-if="mode === 'password'" class="desktop-lock-form" @submit.prevent="unlock">
              <div class="desktop-lock-password-types" role="group" aria-label="密码解锁方式">
                <button type="button" :aria-pressed="passwordType === 'account'" :disabled="lock.busy" @click="selectMode('password', 'account')">账号密码解锁</button>
                <button type="button" :aria-pressed="passwordType === 'local'" :disabled="lock.busy" @click="selectMode('password', 'local')">本机锁屏密码解锁</button>
              </div>
              <label for="desktop-unlock-password">请输入<span v-if="account">“{{ account }}”的</span>{{ passwordType === 'local' ? '本机锁屏密码' : '账号密码' }}</label>
              <div class="desktop-lock-field">
                <input id="desktop-unlock-password" ref="passwordInput" v-model="password" type="password" :autocomplete="passwordType === 'local' ? 'off' : 'current-password'" enterkeyhint="go" :disabled="lock.busy"
                  :aria-describedby="message || lock.error ? 'desktop-lock-error' : passwordType === 'local' ? 'desktop-lock-hint' : undefined"
                  required @input="onInput" @compositionstart="cancelAutoSubmit" @keyup="trackCaret" @click="trackCaret" @select="trackCaret">
                <span v-for="slot in 4" :key="slot" class="desktop-lock-slot" :class="{ current: slot === Math.min(activeSlot, passwordLength + 1) }" aria-hidden="true">{{ slot <= passwordLength ? '∗' : '' }}</span>
              </div>
              <div class="desktop-lock-submit">
                <template v-if="passwordType === 'local'">
                  <span id="desktop-lock-hint">{{ manual || passwordLength > 4 ? '输入完整密码后按回车' : '输入 4 位后自动验证' }}</span>
                  <button v-if="!lock.busy && passwordLength <= 4" type="button" @click="toggleManual">{{ manual ? '使用四位密码' : '使用长密码' }}</button>
                </template>
                <span v-if="passwordLength > 4">已输入 {{ passwordLength }} 个字符</span>
                <button v-if="password || lock.busy" type="submit" :disabled="lock.busy || !password">{{ lock.busy ? '正在验证…' : '解锁' }}</button>
              </div>
            </form>
            <div v-else-if="mode === 'options'" class="desktop-lock-options">
              <button type="button" :disabled="lock.busy" @click="selectMode('password', 'account')">使用账号密码解锁</button>
              <button type="button" :disabled="lock.busy" @click="selectMode('password', 'local')">使用本机锁屏密码解锁</button>
              <button type="button" :disabled="lock.busy" @click="selectMode('wechat')">使用企业微信解锁</button>
              <button type="button" :disabled="lock.busy" @click="selectMode('recovery')">找回账号密码</button>
              <button type="button" :disabled="exiting" @click="exit">退出原会话并重新登录</button>
            </div>
            <div v-else-if="mode === 'wechat'" class="desktop-lock-qr">
              <WechatLoginPanel v-if="waiting" :key="scan.session_id" prefer-qr :panel-url="scan.panel_url || ''" :scan-url="scan.scan_url" :public-origin="scan.origin" :open-browser="openInBrowser" />
              <p v-if="waiting" role="status">
                <template v-if="scan.state === 'scanned'">请在企业微信完成当前账号的验证。<br></template>授权剩余 {{ seconds }} 秒
              </p>
              <p v-else-if="lock.busy" role="status">{{ scan?.state === 'ready' ? '正在验证当前账号…' : '正在获取企业微信授权…' }}</p>
              <button type="button" :disabled="lock.busy" @click="createScan">{{ scan ? '刷新二维码' : '获取解锁二维码' }}</button>
            </div>
          </template>
          <p v-if="message || lock.error" id="desktop-lock-error" role="alert">{{ message || lock.error }}</p>
        </div>
      </div>
      <footer v-if="lock.locked && mode !== 'recovery'" class="desktop-lock-footer">
        <button v-if="!lock.initialized" type="button" :disabled="exiting" @click="exit">退出原会话并重新登录</button>
        <button v-else-if="mode === 'password'" type="button" :disabled="lock.busy" @click="selectMode('options')">忘记密码</button>
        <button v-else-if="mode === 'wechat'" type="button" :disabled="lock.busy" @click="selectMode('options')">{{ waiting ? '取消授权并返回' : '返回解锁方式' }}</button>
        <button v-else type="button" :disabled="lock.busy" @click="selectMode('password')">返回锁屏</button>
      </footer>
    </section>
  </Teleport>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { LockKeyhole, Minus, Monitor, Square, X } from '@lucide/vue';
import WechatLoginPanel from '../../../shared/components/WechatLoginPanel.vue';
import { asyncPanel } from '../../../shared/asyncPanel';
const PasswordRecovery = asyncPanel(() => import('../../../shared/components/PasswordRecovery.vue'));
const props = defineProps({ lock: { type: Object, required: true }, publicOrigin: { type: [String, Function], default: '' } });
const screen = ref(null);
const viewTitle = ref(null);
const passwordInput = ref(null);
const password = ref('');
const passwordLength = computed(() => [...password.value].length);
const activeSlot = ref(1);
const mode = ref('password');
const passwordType = ref('account');
const manual = ref(false);
const account = computed(() => props.lock.context?.user_name || props.lock.context?.login_name);
const title = computed(() => {
  if (!props.lock.initialized) return props.lock.error ? '无法读取锁定状态' : '正在读取锁定状态';
  if (!props.lock.locked) return '正在恢复工作状态';
  if (mode.value === 'options') return '选择解锁方式';
  if (mode.value === 'wechat') return '企业微信解锁';
  return '实践系统客户端已锁定';
});
const message = ref('');
const refreshing = ref(false);
const exiting = ref(false);
const scan = ref(null);
const waiting = computed(() => ['pending', 'scanned'].includes(scan.value?.state));
const now = ref(Date.now());
const seconds = computed(() => scan.value ? Math.max(0, Math.ceil((scan.value.expiresAt - now.value) / 1000)) : 0);
let generation = 0;
let disposed = false;
let pollTimer = null;
let autoTimer;
let countdown = null;
let previousFocus = null;
let blocked = [];

function trackCaret({ target }) {
  activeSlot.value = Math.min(4, [...target.value.slice(0, target.selectionStart)].length + 1);
}
function cancelAutoSubmit() { clearTimeout(autoTimer); }
function toggleManual() {
  cancelAutoSubmit();
  manual.value = !manual.value;
  passwordInput.value?.focus();
}
function onInput(event) {
  trackCaret(event);
  cancelAutoSubmit();
  if (passwordType.value !== 'local' || manual.value || event.isComposing || event.target.composing
    || event.inputType?.startsWith('delete') || [...event.target.value].length !== 4) return;
  // 旧凭据没有长度标记，给继续输入长密码留出时间。
  autoTimer = setTimeout(() => {
    if (mode.value === 'password' && passwordType.value === 'local' && passwordLength.value === 4) unlock();
  }, props.lock.localAutoSubmit === true ? 0 : 400);
}
async function windowAction(action) { try { await window.__PRACTICAL_DESKTOP__?.windowControls(action); } catch (error) { message.value = error.message; } }
function trapFocus(event) {
  if (event.key !== 'Tab') return;
  const items = [...screen.value.querySelectorAll('button:not(:disabled),input:not(:disabled),iframe,[tabindex="0"]')].filter(element => element.offsetParent !== null);
  if (!items.length) { event.preventDefault(); screen.value.focus(); return; }
  const first = items[0]; const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === screen.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
function ensureFocus(event) { if (screen.value && !screen.value.contains(event.target)) screen.value.focus(); }
async function refreshStatus() {
  if (disposed || refreshing.value || props.lock.busy) return;
  refreshing.value = true;
  try { await props.lock.refresh(); } catch {} finally { if (!disposed) refreshing.value = false; }
}
async function cancelScan(notifySchool = true) {
  generation++; clearTimeout(pollTimer); pollTimer = null;
  const previous = scan.value; scan.value = null;
  if (notifySchool && previous?.session_id && ['pending', 'scanned', 'ready'].includes(previous.state)) await props.lock.cancelWechat(previous.session_id).catch(() => {});
}
async function selectMode(value, type = passwordType.value) {
  if (disposed || props.lock.busy || !props.lock.initialized || (value === mode.value && type === passwordType.value)) return;
  cancelAutoSubmit();
  manual.value = type === 'local' && props.lock.localAutoSubmit === false;
  const cancellation = cancelScan(); const version = generation;
  password.value = ''; activeSlot.value = 1; message.value = ''; props.lock.clearError(); passwordType.value = type; mode.value = value;
  await nextTick();
  if (disposed || version !== generation) return;
  if (value === 'password') passwordInput.value?.focus();
  else viewTitle.value?.focus();
  await cancellation;
  if (disposed || version !== generation) return;
  if (value === 'wechat') await createScan();
}
async function unlock() {
  cancelAutoSubmit();
  if (disposed || exiting.value || props.lock.busy || !props.lock.initialized || !props.lock.locked || !password.value) return;
  message.value = '';
  const value = password.value; password.value = ''; activeSlot.value = 1;
  try { await (passwordType.value === 'local' ? props.lock.unlockLocalPassword(value) : props.lock.unlockPassword(value)); } catch (error) { message.value = error.message; passwordInput.value?.focus(); }
}
async function createScan() {
  if (props.lock.busy || disposed || !props.lock.initialized || mode.value !== 'wechat') return;
  const cancellation = cancelScan(); const version = generation; message.value = ''; props.lock.clearError();
  await cancellation;
  if (disposed || version !== generation || mode.value !== 'wechat') return;
  let created = '';
  try {
    const result = await props.lock.createWechat(); created = result.session_id;
    if (disposed || version !== generation) { if (created) await props.lock.cancelWechat(created).catch(() => {}); return; }
    const expected = typeof props.publicOrigin === 'function' ? props.publicOrigin() : props.publicOrigin;
    const origin = new URL(expected || window.__PRACTICAL_DESKTOP__.serverOrigin).origin;
    const url = new URL(result.scan_url);
    if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password || url.hash ||
      url.pathname !== '/api/auth/wechat-login/start' || !/^\?ticket=[a-f0-9]{64}$/.test(url.search)) throw new Error('学校返回的企业微信解锁地址无效');
    if (!/^[a-f0-9]{64}$/.test(result.session_id) || !['pending', 'scanned'].includes(result.state) || !Number.isFinite(Number(result.expires_in)) || Number(result.expires_in) <= 0) throw new Error('扫码解锁响应无效');
    scan.value = { ...result, origin, expiresAt: Date.now() + Number(result.expires_in) * 1000 };
    now.value = Date.now(); schedulePoll(version);
  } catch (error) {
    if (created) await props.lock.cancelWechat(created).catch(() => {});
    if (!disposed && version === generation) message.value = error.message;
  }
}
async function openInBrowser() {
  if (disposed || !waiting.value || !scan.value?.panel_url) throw new Error('本次授权已结束，请刷新二维码。');
  await props.lock.openWechatBrowser(scan.value.session_id);
}
function schedulePoll(version) { pollTimer = setTimeout(() => poll(version), 2000); }
function expireScan(current) {
  current.state = 'expired';
  message.value = '本次企业微信解锁已过期，请重新发起。';
  return props.lock.cancelWechat(current.session_id).catch(() => {});
}
async function poll(version) {
  if (disposed || version !== generation || !scan.value) return;
  const current = scan.value;
  if (Date.now() >= current.expiresAt) return expireScan(current);
  try {
    const result = await props.lock.pollWechat(current.session_id);
    if (disposed || version !== generation || scan.value !== current) return;
    message.value = result.message || '';
    current.state = result.state;
    if (result.state === 'ready') {
      if (Date.now() >= current.expiresAt) return expireScan(current);
      try { await props.lock.consumeWechat(current.session_id); }
      catch (error) { if (!disposed && version === generation) { message.value = error.message; current.state = 'failed'; } }
      return;
    }
    if (!['pending', 'scanned'].includes(result.state)) {
      if (!message.value) {
        const reasons = { expired: '本次授权已过期', cancelled: '本次授权已取消', consumed: '本次授权已使用', unbound: '当前企业微信未绑定锁定账号', failed: '企业微信验证未通过' };
        message.value = (reasons[result.state] || '本次授权状态无效') + '，请重新发起。';
      }
      return;
    }
  } catch (error) { if (!disposed && version === generation) message.value = error.message; }
  if (!disposed && version === generation) schedulePoll(version);
}
async function exit() {
  if (disposed || exiting.value) return;
  cancelAutoSubmit();
  exiting.value = true;
  cancelScan(false); const version = generation; password.value = '';
  try { await props.lock.exitSession(); } catch (error) { if (!disposed && version === generation) message.value = error.message; }
  finally { exiting.value = false; }
}
async function recovered() { mode.value = 'options'; message.value = '密码已重置，请退出原会话后重新登录。'; await exit(); }
watch([passwordInput, () => props.lock.busy], ([input, busy]) => { if (!busy) input?.focus(); }, { flush: 'post' });
onMounted(() => {
  previousFocus = document.activeElement;
  blocked = [...document.body.children].filter(element => !element.contains(screen.value) && element.tagName !== 'SCRIPT').map(element => ({ element, inert: element.inert }));
  for (const item of blocked) item.element.inert = true;
  document.addEventListener('focusin', ensureFocus);
  countdown = setInterval(() => { now.value = Date.now(); }, 1000);
});
onBeforeUnmount(() => {
  disposed = true; password.value = ''; cancelAutoSubmit(); cancelScan(); clearInterval(countdown);
  document.removeEventListener('focusin', ensureFocus);
  for (const item of blocked) item.element.inert = item.inert;
  if (previousFocus?.isConnected) previousFocus.focus();
});
</script>
<style scoped>
.desktop-lock-screen {
  --lock-sky: #edf8fd;
  --lock-middle: #e2e3e3;
  --lock-ground: #dfeaf0;
  --lock-slot: rgb(30 43 51 / 6%);
  --lock-focus: #687f8e;
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: auto;
  outline: none;
  color: var(--text, #202b3a);
  background: linear-gradient(174deg, var(--lock-sky) 10%, var(--lock-middle) 66%, var(--lock-ground));
}
:root[data-theme="dark"] .desktop-lock-screen {
  --lock-sky: #1a2936;
  --lock-middle: #22282f;
  --lock-ground: #1c2b34;
  --lock-slot: rgb(224 238 246 / 8%);
  --lock-focus: #91a9b8;
}
button { border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
button:disabled { cursor: default; opacity: .55; }
button:focus-visible { outline: 2px solid var(--lock-focus); outline-offset: 2px; }
.desktop-lock-window-controls { flex: 0 0 32px; display: flex; user-select: none; }
.desktop-lock-drag { flex: 1; }
.desktop-lock-window-controls button { display: grid; place-items: center; width: 34px; padding: 0; border-radius: 0; color: var(--muted, #627083); }
.desktop-lock-window-controls button:hover { background: var(--lock-slot); }
.desktop-lock-window-controls button:last-child:hover { background: #c7373d; color: #fff; }
.desktop-lock-body { flex: 1 0 auto; display: grid; place-items: center; padding: 24px 16px; }
.desktop-lock-panel { width: min(100%, 460px); min-width: 0; text-align: center; }
.desktop-lock-mark { position: relative; width: 154px; height: 116px; margin: 0 auto 44px; color: var(--text, #202b3a); }
.desktop-lock-monitor { position: absolute; inset: -19px 0 auto; }
.desktop-lock-mark::after { content: ''; position: absolute; inset: 73px 13px auto; border-top: 1px solid currentColor; }
.desktop-lock-keyhole { position: absolute; top: 31px; left: calc(50% - 10px); }
#desktop-lock-heading { margin: 0; outline: none; font-size: 24px; font-weight: 400; line-height: 1.45; }
.desktop-lock-form { display: grid; justify-items: center; }
.desktop-lock-password-types { display: inline-flex; gap: 2px; margin: 16px 0 4px; padding: 3px; border-radius: 8px; background: var(--lock-slot); }
.desktop-lock-password-types button { padding: 6px 12px; font-size: 13px; }
.desktop-lock-password-types button[aria-pressed="true"] { background: var(--surface, #fff); color: var(--text, #202b3a); font-weight: 600; }
.desktop-lock-form label { margin-top: 8px; color: var(--muted, #627083); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; cursor: text; }
.desktop-lock-field {
  --cell: clamp(44px, 11vw, 62px);
  --gap: clamp(10px, 3.8vw, 24px);
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, var(--cell));
  gap: var(--gap);
  height: clamp(56px, 13vw, 72px);
  margin-top: 18px;
}
.desktop-lock-slot { display: grid; place-items: center; border-radius: 12px; background: var(--lock-slot); font: 26px/1 system-ui, sans-serif; }
#desktop-unlock-password {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: text;
}
#desktop-unlock-password:focus ~ .current { outline: 1.5px solid var(--lock-focus); outline-offset: -2px; }
.desktop-lock-submit { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px; min-height: 46px; color: var(--muted, #627083); font-size: 13px; }
.desktop-lock-submit button, .desktop-lock-footer button { padding: 6px 14px; color: var(--muted, #627083); font-size: 13px; }
.desktop-lock-submit button:hover, .desktop-lock-footer button:hover { text-decoration: underline; }
.desktop-lock-footer { flex: 0 0 32px; display: grid; place-items: center; }
.desktop-lock-options, .desktop-lock-qr { display: grid; justify-items: center; gap: 10px; margin-top: 28px; }
.desktop-lock-options button, .desktop-lock-qr > button, .desktop-lock-retry { padding: 10px 18px; background: var(--lock-slot); font-size: 14px; }
.desktop-lock-options button { width: min(100%, 250px); }
.desktop-lock-options button:hover, .desktop-lock-qr > button:hover, .desktop-lock-retry:hover { background: color-mix(in srgb, var(--text) 12%, transparent); }
.desktop-lock-retry { margin-top: 20px; }
.desktop-lock-qr p { margin: 0; color: var(--muted, #627083); font-size: 13px; line-height: 1.65; }
#desktop-lock-error { margin: 8px 0 0; color: var(--danger, #b32e43); font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
.desktop-lock-recovery { width: min(100%, 500px); min-width: 0; box-sizing: border-box; padding: 24px; border-radius: 12px; outline: none; background: var(--surface, #fff); }
@media (max-height: 520px) {
  .desktop-lock-body { padding-block: 12px; }
  .desktop-lock-mark { margin-bottom: 20px; }
  .desktop-lock-field { margin-top: 22px; }
}
</style>
