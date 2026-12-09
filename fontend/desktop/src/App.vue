<template>
  <main class="connection-page">
    <header class="connection-heading" :inert="captchaVisible">
      <span class="brand-mark" aria-hidden="true"><Building2 :size="22" /></span>
      <div class="brand-name"><DesktopDiagnostics :request="diagnosticsRequest"><strong>实践管理系统</strong></DesktopDiagnostics><span>{{ editingSchool ? '连接其他学校' : schoolName }}</span></div>
      <button v-if="!switching && !editingSchool" class="login-icon login-mode-switch" type="button" :disabled="busy || loading || captchaLoading" :aria-label="switchLabel" :data-tip="switchLabel" @click="switchLoginMode(loginMethod === 'password' ? 'wechat' : 'password')">
        <QrCode v-if="loginMethod === 'password'" :size="18" /><Monitor v-else :size="18" />
      </button>
    </header>
    <fieldset class="connection-background" :inert="captchaVisible" :aria-hidden="captchaVisible ? 'true' : undefined" :disabled="captchaVisible || busy || loading || captchaLoading">
    <DesktopUpdateStatus v-if="connectionVisible" :key="domain" inline />

    <section v-if="switching" class="recent-schools" aria-label="切换学校">
      <div class="history-heading"><h2>学校与账号</h2><button type="button" class="icon-button" aria-label="返回登录" @click="switching = false; resumeSchoolLogin()"><X :size="16" /></button></div>
      <button v-for="school in schoolChoices" :key="`${school.origin}:${school.username || ''}`" class="school-row" type="button" @click="selectSchool(school)">
        <span class="school-label"><strong>{{ school.name || '学校' }}</strong><small>{{ [school.remark, school.username].filter(Boolean).join(' · ') }}</small></span>
        <ChevronRight :size="18" />
      </button>
      <button class="add-school" type="button" @click="newSchool"><Plus :size="16" />连接其他学校</button>
    </section>

    <form v-else-if="editingSchool" class="connection-form" @submit.prevent="confirmAddress">
      <label for="school-domain"><FormFieldLabel :required="true">学校域名</FormFieldLabel></label>
      <div class="domain-field" :class="{ invalid: error }"><Globe2 :size="18" aria-hidden="true" />
        <input id="school-domain" v-model="domain" type="text" autocomplete="url" autocapitalize="off" spellcheck="false" placeholder="请输入学校服务器域名" :aria-invalid="!!error" autofocus>
      </div>
      <button class="connect-button" type="submit" :disabled="!domain.trim()">连接学校</button>
      <button class="history-entry switch-school" type="button" @click="selectSchool(defaultSchool)">返回默认学校</button>
    </form>

    <section v-else-if="subview" class="connection-details" @keydown.esc="closeSubview">
      <div class="history-heading"><h2>{{ subview === 'options' ? '账号选项' : '登录帮助' }}</h2><button type="button" class="icon-button" aria-label="返回登录" @click="closeSubview"><X :size="16" /></button></div>
      <template v-if="subview === 'options'">
        <label for="school-remark"><FormFieldLabel :required="false" help="最多 60 字，下次登录成功后保存">账号备注</FormFieldLabel></label>
        <input id="school-remark" v-model="remark" maxlength="60" placeholder="例如：工作账号">
        <div v-if="loginMethod === 'password'" class="connection-options">
          <label class="check-option"><input v-model="rememberPassword" type="checkbox" :disabled="!username.trim() || !hasPassword"><span>记住密码</span></label>
          <label class="check-option"><input v-model="autoLogin" type="checkbox" :disabled="!rememberPassword"><span>自动登录</span></label>
        </div>
        <button v-if="legacyPasswordAvailable && !password && !savedPasswordSource" type="button" class="switch-school" @click="selectLegacyPassword">从旧版钥匙串导入密码</button>
        <p v-if="savedPasswordSource === 'legacy' && !password">登录时将请求钥匙串授权。</p>
      </template>
      <template v-else>
        <p v-if="requireFreshLogin">客户端已锁定。请手动输入当前账号密码，或使用企业微信、统一身份认证重新登录。</p>
        <p>点右上角切换账号密码与企业微信。首次绑定企业微信，请先用学校账号登录，再到个人设置中绑定。</p>
        <small>客户端 v{{ version }}</small>
      </template>
    </section>

    <form v-else-if="loginMethod === 'password'" class="connection-form" @submit.prevent="connect()">
      <h1>账号密码登录</h1>
      <label for="school-username"><FormFieldLabel :required="true">账号</FormFieldLabel></label>
      <input id="school-username" v-model="username" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="请输入账号" required>
      <label for="school-password"><FormFieldLabel :required="true">密码</FormFieldLabel></label>
      <input id="school-password" ref="passwordInput" v-model="password" type="password" autocomplete="current-password" :required="!savedPasswordSource" :placeholder="passwordPlaceholder" @input="markFreshPassword">
      <button ref="loginButton" class="connect-button" type="submit" :disabled="retrySeconds > 0">
        <LoaderCircle v-if="busy" :size="17" class="spin" /><LogIn v-else :size="17" />
        {{ busy ? '正在登录' : retrySeconds > 0 ? `${retrySeconds} 秒后重试` : '登录' }}
      </button>
    </form>
    <div v-else class="connection-opening" role="status">
      <template v-if="busy || loading"><LoaderCircle :size="20" class="spin" /><span>正在连接学校</span></template>
      <button v-else class="login-icon" type="button" aria-label="重新连接学校" data-tip="重新连接学校" @click="connect()"><RefreshCw :size="19" /></button>
    </div>
    <p v-if="error && !captchaVisible" id="connection-error" class="error" role="alert"><CircleAlert :size="16" />{{ error }}</p>
    <nav v-if="!switching && !editingSchool" class="connection-links login-links" aria-label="其他登录选项">
      <button type="button" class="login-icon" aria-label="统一身份认证" data-tip="统一身份认证" @click="switchLoginMode('iam')"><ShieldCheck :size="17" /></button>
      <button type="button" class="login-icon" aria-label="忘记密码" data-tip="忘记密码" @click="recoverPassword"><LockKeyholeOpen :size="17" /></button>
      <button type="button" class="login-icon" aria-label="切换学校" data-tip="切换学校" @click="subview = ''; switching = true"><Building2 :size="17" /></button>
      <button type="button" class="login-icon" aria-label="账号选项" data-tip="账号选项" :aria-expanded="subview === 'options'" @click="toggleSubview('options')"><SlidersHorizontal :size="17" /></button>
      <button type="button" class="login-icon" aria-label="检查更新" :data-tip="`检查更新 · v${version}`" :disabled="!!updateRequest" @click="manualUpdate"><Download :size="17" /></button>
      <button type="button" class="login-icon help-entry" aria-label="登录帮助" data-tip="登录帮助" :aria-expanded="subview === 'help'" @click="toggleSubview('help')"><CircleHelp :size="17" /></button>
    </nav>
    </fieldset>

    <Teleport to="body">
      <div v-if="captchaVisible" class="captcha-overlay" @click.self="closeCaptcha">
        <form ref="captchaDialog" class="captcha-dialog" role="dialog" aria-modal="true" aria-labelledby="captcha-title" tabindex="-1" @submit.prevent="connect(true)" @keydown.esc.prevent="closeCaptcha" @keydown.tab.prevent="handleCaptchaTab">
          <div class="captcha-dialog-heading"><h2 id="captcha-title">验证后登录</h2><button type="button" class="icon-button" aria-label="关闭验证码" :disabled="busy || captchaLoading" @click="closeCaptcha"><X :size="16" /></button></div>
          <p class="connection-guidance">请完成验证码。账号和密码可关闭此窗口后修改。</p>
          <LoginCaptchaInput v-model="captchaCode" :captcha="captcha" :busy="busy || captchaLoading" @refresh="refreshCaptcha" />
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <button class="connect-button" type="submit" :disabled="busy || loading || captchaLoading || retrySeconds > 0 || !captcha || !captchaCode.trim()"><span>{{ busy ? '正在登录' : retrySeconds > 0 ? `${retrySeconds} 秒后重试` : '验证并登录' }}</span></button>
        </form>
      </div>
    </Teleport>
  </main>
</template>

<script setup>
import '../../shared/loginIcons.css';
import FormFieldLabel from '../../shared/components/FormFieldLabel.vue';
import DesktopUpdateStatus from '../../shared/components/DesktopUpdateStatus.vue';
import DesktopDiagnostics from '../../shared/components/DesktopDiagnostics.vue';
import { computed, ref, nextTick, onBeforeUnmount, onMounted, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { Building2, ChevronRight, CircleAlert, CircleHelp, Download, Globe2, LoaderCircle, LockKeyholeOpen, LogIn, Monitor, Plus, QrCode, RefreshCw, ShieldCheck, SlidersHorizontal, X } from '@lucide/vue';
import LoginCaptchaInput from '../../shared/components/LoginCaptchaInput.vue';
import { applyUiStyle } from '../../shared/uiStyles';
import { useWindowAppearance } from './useWindowAppearance';

const defaultSchool = { origin: 'https://sxxt.cdjcc.edu.cn', name: '成都锦城学院', login_method: 'wechat' };
const diagnosticsRequest = input => invoke('connection_diagnostics', { input });
const domain = ref(defaultSchool.origin);
const schoolName = ref(defaultSchool.name);
const remark = ref('');
const editingSchool = ref(false);
const switching = ref(false);
const loginMethod = ref('wechat');
const subview = ref('');
const switchLabel = computed(() => loginMethod.value === 'password' ? '企业微信扫码登录' : '账号密码登录');
const username = ref('');
const password = ref('');
const localSchoolPasswords = ref(false);
const savedPasswordSource = ref('');
const legacyPasswordAvailable = ref(false);
const hasPassword = computed(() => Boolean(password.value || savedPasswordSource.value));
const passwordPlaceholder = computed(() => {
  if (savedPasswordSource.value === 'local') return '已保存密码，输入新密码可替换';
  if (savedPasswordSource.value === 'legacy') return '登录时从旧版钥匙串读取';
  return '请输入密码';
});
const rememberPassword = ref(false);
const autoLogin = ref(false);
const profiles = ref([]);
const schoolChoices = computed(() => profiles.value.some(school => school.origin === defaultSchool.origin)
  ? profiles.value : [...profiles.value, defaultSchool]);
const connectionVisible = ref(!document.hidden);
const updateRequest = ref(null);
let appearanceRevision = 0;
let updateSchool = '';
let nextUpdateCheck = 0;
let lastUpdateFailed = false;
useWindowAppearance();
watch(domain, value => {
  if (updateSchool && updateSchool !== value.trim()) clearUpdateSchool();
  appearanceRevision++;
  applyUiStyle(profiles.value.find(school => school.origin === value.trim())?.default_ui_style);
}, { immediate: true, flush: 'sync' });
const error = ref('');
const loading = ref(true);
const busy = ref(false);
const version = ref('');
const requireFreshLogin = ref(false);
const freshPassword = ref(false);
const captchaRequired = ref(false);
const captcha = ref(null);
const captchaCode = ref('');
const captchaVisible = ref(false);
const captchaLoading = ref(false);
const captchaDialog = ref(null);
const passwordInput = ref(null);
const loginButton = ref(null);
const retrySeconds = ref(0);
let retryUntil = 0;
let retryTimer;
let loginScope = crypto.randomUUID();
let scopeVersion = 0;
let operationVersion = 0;
let disposed = false;
let restoreProfileOnShow = '';
let requestedConnectionEntry = '';

function clearUpdateSchool() {
  updateSchool = '';
  updateRequest.value = null;
  invoke('select_connection_update_school', { domain: null }).catch(() => {});
}

async function checkConnectionUpdate(interactive = false) {
  const address = domain.value.trim();
  if (!address || disposed || document.hidden) return;
  if (!interactive && loginMethod.value !== 'password' && !error.value) return;
  if (updateSchool === address) {
    if (updateRequest.value) return updateRequest.value;
    if (!interactive && Date.now() < nextUpdateCheck) return;
  }
  updateSchool = address;
  const request = invoke('select_connection_update_school', { domain: address }).then(origin => {
    if (updateRequest.value !== request || (!interactive && navigator.onLine === false)) return false;
    return invoke('check_connection_update', { origin, interactive });
  }).catch(reason => {
    if (interactive && updateRequest.value === request) error.value = String(reason);
    return false;
  });
  updateRequest.value = request;
  const checked = await request;
  if (updateRequest.value === request) {
    updateRequest.value = null;
    lastUpdateFailed = checked === false;
    nextUpdateCheck = Date.now() + (lastUpdateFailed ? 30_000 : 300_000);
  }
}

async function checkAfterReconnect() {
  await updateRequest.value;
  if (lastUpdateFailed) nextUpdateCheck = 0;
  if (updateSchool || !loading.value) return checkConnectionUpdate();
}

function manualUpdate() {
  if (!loading.value) checkConnectionUpdate(true);
}

async function refreshSchoolAppearance(reportError = false) {
  const address = domain.value.trim();
  const revision = ++appearanceRevision;
  if (!address || disposed || document.hidden) return;
  try {
    const school = await invoke('read_school_appearance', { domain: address });
    if (!disposed && revision === appearanceRevision) {
      applyUiStyle(school.default_ui_style);
      return school;
    }
  } catch (reason) {
    if (reportError) throw reason;
  }
}

function resetLoginScope() {
  const previousScope = loginScope;
  loginScope = crypto.randomUUID();
  scopeVersion++;
  captchaRequired.value = false;
  captcha.value = null;
  captchaCode.value = '';
  captchaVisible.value = false;
  retryUntil = 0;
  retrySeconds.value = 0;
  invoke('cancel_connection_login', { loginScope: previousScope }).catch(() => {});
}

function currentScope(version, scope) {
  return !disposed && scopeVersion === version && loginScope === scope;
}

function showLoginFailure(reason) {
  const value = reason && typeof reason === 'object' ? reason : {};
  error.value = typeof value.message === 'string' ? value.message : String(reason);
  if (value.captcha_required === true) captchaRequired.value = true;
  if (value.captcha) {
    captcha.value = value.captcha;
    captchaCode.value = '';
  }
  if (Number.isFinite(value.retry_after) && value.retry_after > 0) {
    retryUntil = Date.now() + Math.min(value.retry_after, 86400) * 1000;
    retrySeconds.value = Math.ceil((retryUntil - Date.now()) / 1000);
  }
  if (captchaRequired.value) captchaVisible.value = true;
}

function closeCaptcha() {
  if (busy.value || captchaLoading.value) return;
  captchaVisible.value = false;
  captchaCode.value = '';
}

function focusCaptchaDialog() {
  if (!captchaVisible.value || disposed || document.hidden) return;
  const dialog = captchaDialog.value;
  const target = dialog?.querySelector('.login-captcha input:not(:disabled)')
    || dialog?.querySelector('.login-captcha button:not(:disabled)') || dialog;
  target?.focus();
}

function handleCaptchaTab(event) {
  const dialog = captchaDialog.value;
  const controls = Array.from(dialog?.querySelectorAll('input:not(:disabled), button:not(:disabled)') || []);
  if (!controls.length) { dialog?.focus(); return; }
  const index = controls.indexOf(document.activeElement);
  if (index < 0) { controls[event.shiftKey ? controls.length - 1 : 0].focus(); return; }
  controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
}

watch(captchaVisible, async (visible, previous) => {
  await nextTick();
  if (disposed || document.hidden) return;
  if (visible && captchaVisible.value) focusCaptchaDialog();
  else if (previous && !captchaVisible.value) {
    const target = passwordInput.value && !passwordInput.value.disabled ? passwordInput.value : loginButton.value;
    if (target && !target.disabled) target.focus();
  }
});

watch([busy, captchaLoading], async ([connecting, refreshing], [wasConnecting, wasRefreshing]) => {
  if (!captchaVisible.value || connecting || refreshing || !(wasConnecting || wasRefreshing)) return;
  await nextTick();
  focusCaptchaDialog();
});

async function refreshCaptcha() {
  if (busy.value || loading.value || captchaLoading.value || retrySeconds.value > 0 || loginMethod.value !== 'password' || !domain.value.trim() || !username.value.trim()) return;
  const scope = loginScope;
  const version = scopeVersion;
  const operation = ++operationVersion;
  captchaLoading.value = true;
  error.value = '';
  captchaCode.value = '';
  try {
    const result = await invoke('create_connection_login_captcha', { domain: domain.value, username: username.value, loginScope: scope });
    if (!currentScope(version, scope)) return;
    captchaRequired.value = captchaRequired.value || result.captcha_required === true;
    captcha.value = result.captcha || null;
  } catch (reason) {
    if (currentScope(version, scope)) showLoginFailure(reason);
  } finally {
    if (!disposed && operation === operationVersion) captchaLoading.value = false;
  }
}

function markFreshPassword(event) {
  freshPassword.value = event.isTrusted && Boolean(password.value);
}

function clearPassword() {
  password.value = '';
  savedPasswordSource.value = '';
  legacyPasswordAvailable.value = false;
  freshPassword.value = false;
  rememberPassword.value = false;
  autoLogin.value = false;
}

function selectLegacyPassword() {
  savedPasswordSource.value = 'legacy';
  rememberPassword.value = true;
  autoLogin.value = Boolean(profiles.value.find(school => school.origin === domain.value && school.username === username.value)?.auto_login);
}

async function restoreSavedPassword(school, restoreAutoLogin = true) {
  if (!school?.username || loginMethod.value !== 'password' || requireFreshLogin.value) return;
  const scope = loginScope;
  const version = scopeVersion;
  try {
    const saved = await invoke('read_saved_connection_password', { origin: school.origin, username: school.username });
    if (!currentScope(version, scope) || document.hidden || password.value) return;
    password.value = saved?.password || '';
    savedPasswordSource.value = saved?.stored ? 'local' : '';
    legacyPasswordAvailable.value = saved?.legacy === true;
    rememberPassword.value = hasPassword.value;
    autoLogin.value = Boolean(rememberPassword.value && restoreAutoLogin && school.auto_login);
  } catch (reason) {
    if (currentScope(version, scope)) error.value = String(reason);
  }
}

watch([domain, username], () => {
  if (loading.value || busy.value) return;
  resetLoginScope();
  clearPassword();
}, { flush: 'sync' });
watch(rememberPassword, value => { if (!value) autoLogin.value = false; }, { flush: 'sync' });

// 加载本机保存的学校连接。
onMounted(async () => {
  let startupUpdate;
  window.addEventListener('online', checkAfterReconnect);
  try {
    const settings = await invoke('read_connection_settings');
    if (disposed) return;
    localSchoolPasswords.value = settings.local_school_passwords === true;
    requireFreshLogin.value = settings.require_fresh_login === true;
    profiles.value = settings.schools;
    const recent = lastSchool(settings);
    const tryAutoLogin = recent.auto_login && profileLoginMethod(recent) === 'password' && !requireFreshLogin.value;
    applySchool(recent);
    applyUiStyle(recent.default_ui_style);
    const appearance = await refreshSchoolAppearance();
    if (disposed) return;
    const preferred = (appearance || recent).default_login_method === 'password' ? 'password' : 'wechat';
    loginMethod.value = tryAutoLogin ? 'password' : preferred;
    await restoreSavedPassword(recent);
    if (tryAutoLogin && !autoLogin.value) {
      loginMethod.value = preferred;
      if (preferred !== 'password') clearPassword();
    }
    const appVersion = await getVersion();
    if (!disposed) version.value = appVersion;
  } catch (reason) {
    if (!disposed) error.value = String(reason);
  } finally {
    if (!disposed) {
      loading.value = false;
      startupUpdate = checkConnectionUpdate();
    }
  }
  if (disposed) return;
  window.addEventListener('focus', refreshProfiles);
  window.addEventListener('practical-client-check-update', manualUpdate);
  window.addEventListener('practical-client-password-login', requestConnectionEntry);
  window.addEventListener('practical-client-switch-school', requestConnectionEntry);
  window.addEventListener('practical-client-login-cancelled', resetCancelledConnection);
  document.addEventListener('visibilitychange', handleConnectionVisibility);
  retryTimer = window.setInterval(() => { retrySeconds.value = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000)); }, 1000);
  if (!document.hidden && autoLogin.value && hasPassword.value) {
    const scope = loginScope;
    await startupUpdate;
    if (scope === loginScope) await updateRequest.value;
    if (!disposed && !document.hidden && !switching.value && scope === loginScope && autoLogin.value && hasPassword.value) await connect();
  } else if (!document.hidden && !error.value && loginMethod.value === 'wechat') await connect();
});

onBeforeUnmount(() => {
  disposed = true;
  clearUpdateSchool();
  resetLoginScope();
  password.value = '';
  freshPassword.value = false;
  window.clearInterval(retryTimer);
  window.removeEventListener('focus', refreshProfiles);
  window.removeEventListener('online', checkAfterReconnect);
  window.removeEventListener('practical-client-check-update', manualUpdate);
  window.removeEventListener('practical-client-password-login', requestConnectionEntry);
  window.removeEventListener('practical-client-switch-school', requestConnectionEntry);
  window.removeEventListener('practical-client-login-cancelled', resetCancelledConnection);
  document.removeEventListener('visibilitychange', handleConnectionVisibility);
});

function handleConnectionVisibility() {
  connectionVisible.value = !document.hidden;
  if (!document.hidden) {
    refreshProfiles();
    return;
  }
  operationVersion++;
  busy.value = false;
  loading.value = false;
  captchaLoading.value = false;
  resetLoginScope();
  if (localSchoolPasswords.value) {
    clearPassword();
    restoreProfileOnShow ||= 'selection';
  } else {
    password.value = '';
    freshPassword.value = false;
  }
}

function resetCancelledConnection() {
  if (disposed) return;
  operationVersion++;
  busy.value = false;
  loading.value = false;
  captchaLoading.value = false;
  resetLoginScope();
}

function requestConnectionEntry(event) {
  requestedConnectionEntry = event.type === 'practical-client-switch-school' ? 'schools' : 'password';
  if (!document.hidden) refreshProfiles();
}

function profileLoginMethod(profile) {
  if (['password', 'wechat', 'iam'].includes(profile.login_method)) return profile.login_method;
  return !profile.login_method && !profile.username ? 'wechat' : 'password';
}

function lastSchool(settings) {
  const origin = settings.last_origin || defaultSchool.origin;
  return settings.schools.find(school => school.origin === origin && school.username === settings.last_username)
    || settings.schools.find(school => school.origin === origin)
    || { origin, name: origin === defaultSchool.origin ? defaultSchool.name : '已选择学校', login_method: 'wechat' };
}

function applySchool(school, method = school.default_login_method === 'password' ? 'password' : 'wechat') {
  domain.value = school.origin;
  schoolName.value = school.name;
  remark.value = school.remark || '';
  username.value = school.username || '';
  loginMethod.value = method;
  editingSchool.value = false;
  switching.value = false;
  subview.value = '';
}

async function refreshProfiles() {
  if (busy.value || loading.value) return;
  const scope = loginScope;
  const version = scopeVersion;
  try {
    const settings = await invoke('read_connection_settings');
    if (!currentScope(version, scope)) return;
    const required = settings.require_fresh_login === true;
    if (required && !requireFreshLogin.value) {
      resetLoginScope();
      clearPassword();
      restoreProfileOnShow = 'last-login';
    }
    requireFreshLogin.value = required;
    profiles.value = settings.schools;
    if ((requestedConnectionEntry || restoreProfileOnShow) && !document.hidden) {
      const entry = requestedConnectionEntry;
      requestedConnectionEntry = '';
      const recent = restoreProfileOnShow === 'last-login';
      restoreProfileOnShow = '';
      if (entry || recent) {
        const school = lastSchool(settings);
        if (required && entry !== 'schools') {
          clearPassword();
          error.value = '';
          applySchool(school, 'password');
          return;
        }
        await selectSchool(school, entry === 'password' || (!entry && !required) ? 'password' : undefined, entry !== 'schools');
        if (entry === 'schools') {
          if (profiles.value.length) switching.value = true;
          else newSchool();
        }
        return;
      }
      const school = profiles.value.find(item => item.origin === domain.value && item.username === username.value);
      await restoreSavedPassword(school);
    }
    refreshSchoolAppearance();
  } catch (reason) {
    if (currentScope(version, scope)) error.value = String(reason);
  }
  if (currentScope(version, scope)) checkConnectionUpdate();
}

async function selectLoginMethod(method) {
  if (busy.value || loading.value || captchaLoading.value || loginMethod.value === method) return;
  resetLoginScope();
  const scope = loginScope;
  const version = scopeVersion;
  loginMethod.value = method;
  clearPassword();
  error.value = '';
  if (method !== 'password' || !username.value.trim() || editingSchool.value || requireFreshLogin.value) return;
  loading.value = true;
  try {
    const school = profiles.value.find(item => item.origin === domain.value && item.username === username.value);
    await restoreSavedPassword(school, false);
  } finally {
    if (currentScope(version, scope)) loading.value = false;
  }
}

async function switchLoginMode(method) {
  if (busy.value || loading.value) return;
  subview.value = '';
  await selectLoginMethod(method);
  if (method !== 'password' && domain.value.trim()) await connect();
}

// 使用所填域名建立独立学校会话。
async function connect(fromCaptcha = false) {
  if (busy.value || loading.value || captchaLoading.value || retrySeconds.value > 0) return;
  const passwordLogin = loginMethod.value === 'password';
  if (passwordLogin && (!username.value.trim() || !hasPassword.value)) {
    error.value = '请输入账号和密码，或选择企业微信、统一认证登录';
    return;
  }
  if (passwordLogin && captchaRequired.value && (!fromCaptcha || !captcha.value?.id || !captchaCode.value.trim())) {
    captchaVisible.value = true;
    if (!captcha.value) await refreshCaptcha();
    return;
  }
  const scope = loginScope;
  const version = scopeVersion;
  const operation = ++operationVersion;
  const savedPassword = passwordLogin && !password.value ? savedPasswordSource.value || null : null;
  busy.value = true;
  error.value = '';
  window.dispatchEvent(new CustomEvent('practical-diagnostics-event', { detail: { kind: 'school_connection', result: 'started' } }));
  try {
    const settings = await invoke('connect_school', {
      domain: domain.value,
      loginMethod: loginMethod.value,
      username: passwordLogin ? username.value : '',
      password: passwordLogin ? password.value : '',
      savedPassword,
      rememberPassword: Boolean(passwordLogin && rememberPassword.value),
      autoLogin: Boolean(passwordLogin && autoLogin.value),
      remark: remark.value,
      freshPassword: freshPassword.value,
      loginScope: scope,
      captchaId: passwordLogin && captchaRequired.value ? captcha.value?.id : null,
      captchaCode: passwordLogin && captchaRequired.value ? captchaCode.value : null,
    });
    window.dispatchEvent(new CustomEvent('practical-diagnostics-event', { detail: { kind: 'school_connection', result: 'opened' } }));
    if (!disposed) restoreProfileOnShow = 'last-login';
    if (!currentScope(version, scope)) return;
    profiles.value = settings.schools;
    domain.value = settings.last_origin;
    const connected = settings.schools.find(item => item.origin === settings.last_origin && item.username === settings.last_username);
    if (connected) {
      schoolName.value = connected.name;
      editingSchool.value = false;
      if (passwordLogin) username.value = connected.username;
    }
    password.value = '';
    freshPassword.value = false;
    if (passwordLogin) requireFreshLogin.value = false;
    resetLoginScope();
  } catch (reason) {
    if (currentScope(version, scope)) {
      window.dispatchEvent(new CustomEvent('practical-diagnostics-event', { detail: { kind: 'school_connection', result: 'failed' } }));
      if (savedPassword === 'legacy' && !reason?.captcha_required) {
        savedPasswordSource.value = '';
        rememberPassword.value = false;
      }
      showLoginFailure(reason);
      if (!passwordLogin) checkConnectionUpdate();
    }
  } finally {
    if (!disposed && operation === operationVersion) busy.value = false;
  }
}

async function recoverPassword() {
  if (busy.value || loading.value || captchaLoading.value || !domain.value.trim()) return;
  resetLoginScope();
  const scope = loginScope;
  const version = scopeVersion;
  const operation = ++operationVersion;
  busy.value = true; error.value = ''; clearPassword();
  try {
    const settings = await invoke('connect_school', {
      domain: domain.value, loginMethod: 'wechat', username: '', password: '',
      rememberPassword: false, autoLogin: false, remark: remark.value, recovery: true, loginScope: scope,
    });
    if (!disposed) restoreProfileOnShow = 'last-login';
    if (!currentScope(version, scope)) return;
    profiles.value = settings.schools;
  } catch (reason) { if (currentScope(version, scope)) showLoginFailure(reason); }
  finally { if (!disposed && operation === operationVersion) busy.value = false; }
}

// 选择最近使用的学校。
async function selectSchool(school, method, showLogin = true) {
  if (busy.value || loading.value || captchaLoading.value) return;
  resetLoginScope();
  const scope = loginScope;
  const version = scopeVersion;
  loading.value = true;
  error.value = '';
  clearPassword();
  try {
    domain.value = school.origin;
    const appearance = await refreshSchoolAppearance(editingSchool.value);
    if (!currentScope(version, scope) || document.hidden) return;
    applySchool({ ...school, ...(appearance && { origin: appearance.origin, name: appearance.name, default_login_method: appearance.default_login_method }) }, method);
    checkConnectionUpdate();
    await restoreSavedPassword(school);
  } catch (reason) {
    if (currentScope(version, scope)) error.value = String(reason);
  } finally {
    if (currentScope(version, scope)) loading.value = false;
  }
  if (showLogin && !error.value && currentScope(version, scope) && !document.hidden) resumeSchoolLogin();
}

function confirmAddress() {
  return selectSchool({ origin: domain.value.trim() });
}

function resumeSchoolLogin() {
  if (loginMethod.value !== 'password' && !editingSchool.value && !switching.value) return connect();
}

function closeSubview() {
  subview.value = '';
  resumeSchoolLogin();
}

function toggleSubview(view) {
  if (subview.value === view) closeSubview();
  else subview.value = view;
}

// 切换到域名输入时不携带原学校的凭据。
function newSchool() {
  if (busy.value || loading.value || captchaLoading.value) return;
  resetLoginScope();
  domain.value = ''; username.value = ''; remark.value = '';
  clearPassword();
  schoolName.value = ''; editingSchool.value = true; switching.value = false; error.value = '';
}
</script>

<style scoped>
:global(#app) { min-height: 100vh; display: grid; align-content: center; }
.connection-page {
  --surface: var(--skin-solid, #fff); --line: var(--skin-edge, #d9dfe5);
  --login-secondary: var(--connection-muted); --login-rule: color-mix(in srgb, currentColor 14%, transparent);
  --login-button: color-mix(in srgb, currentColor 5%, transparent); --login-hover: color-mix(in srgb, currentColor 10%, transparent);
  width: calc(100% - 28px); max-width: 384px; margin: 14px auto; padding: 25px 26px 18px;
}
.connection-heading { display: flex; align-items: center; gap: 12px; margin: 0 0 22px; padding: 0; }
.brand-mark { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 11px; color: #fff; background: #203d61; flex: none; }
.brand-name { flex: 1; min-width: 0; display: grid; gap: 2px; }
.brand-name strong { font-size: 17px; line-height: 1.25; }
.brand-name span, .connection-details small { color: var(--login-secondary); font-size: 12px; }
.connection-form h1 { font-size: 21px; margin: 0 0 18px; line-height: 1.3; }
.connection-form label { margin-bottom: 6px; }
.connection-form > input, .connection-form .domain-field, .connection-details > input { height: 40px; margin-bottom: 12px; font-size: 14px; }
.connection-form .connect-button { height: 40px; margin-top: 2px; border-radius: 9px; }
.connection-links { display: flex; align-items: center; gap: 3px; border-top: 1px solid var(--login-rule); margin-top: 18px; padding-top: 10px; }
.help-entry { margin-left: auto; }
.help-entry[data-tip]::after { right: 0; left: auto; --tip-x: 0%; }
.connection-opening { min-height: 132px; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--login-secondary); font-size: 13px; }
.connection-details { font-size: 13px; }
.connection-details h2, .history-heading h2 { font-size: 16px; margin: 0; }
.connection-details p, .connection-guidance { margin: 8px 0 12px; color: var(--login-secondary); font-size: 13px; line-height: 1.55; }
.connection-details > input { display: block; width: 100%; margin-top: 7px; border: 1px solid var(--line); padding-inline: 12px; border-radius: 8px; color: inherit; background: var(--surface); }
.connection-details .check-option { margin: 0; }
.recent-schools { margin: 0; }
.history-entry { margin: 8px 0 0; }
@media (max-height: 520px) {
  .connection-heading { margin-bottom: 14px; }
  .connection-form h1 { margin-bottom: 12px; }
  .connection-links { margin-top: 12px; }
}
@media (prefers-color-scheme: dark) {
  .connection-page { --surface: var(--skin-solid, #18212f); --line: var(--skin-edge, #354359); }
}
</style>
