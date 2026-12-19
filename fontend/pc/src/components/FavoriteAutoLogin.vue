<template>
  <OperationDialog visible title="设置账号密码" dialog-class="favorite-login-window" :resizable="false" :maximizable="false" :busy="saving" @close="close">
    <form class="favorite-login" autocomplete="off" @submit.prevent="save">
      <div v-if="loading" class="loading">正在核对收藏网址…</div>
      <template v-if="item">
        <header>
          <div class="site-icon"><LockKeyhole :size="23" /></div>
          <div><strong>{{ item.title }}</strong><span>{{ origin }}{{ path }}</span></div>
        </header>
        <el-alert v-if="!desktop" type="info" :closable="false" title="请使用桌面客户端或鸿蒙版保存账号密码。网页版可使用浏览器自带的密码管理器。" />
        <el-alert v-else-if="!desktop.supportsFavoriteLogin" type="info" :closable="false" title="当前客户端版本不支持网页表单登录，请更新客户端。" />
        <template v-else-if="ready">
          <p v-if="changed" class="warning">网址或表单规则已更改。原凭据已停用，请核对新地址后重新保存。</p>
          <p v-else-if="stored" class="saved">本机已启用自动登录。更换时请重新输入两项，保存后会清除此收藏原来的网页会话。</p>
          <label>
            <FormFieldLabel required help="填写目标网站使用的账号，最多 128 个字符">网站账号</FormFieldLabel>
            <el-input v-model="username" autocomplete="off" maxlength="128" :disabled="saving" placeholder="请输入网站账号" />
          </label>
          <label>
            <FormFieldLabel required help="仅保存在本机系统凭据库，最多 256 个字符">网站密码</FormFieldLabel>
            <el-input v-model="password" type="password" autocomplete="new-password" maxlength="256" show-password :disabled="saving" placeholder="请输入网站密码" @keyup.enter="save" />
          </label>
          <div class="explanation">
            <p>保存后使用客户端窗口打开。已有登录状态时直接进入，{{ item.request_config?.login_form?.auto_submit === false ? '需要登录时只填入账号密码。' : '识别到登录表单时自动填写并尝试登录一次。' }}遇到验证码请手动完成。</p>
            <p>请核对上方网址。账号密码仅保存在这台设备的系统凭据库中，不参与云同步。</p>
          </div>
        </template>
      </template>
      <el-alert v-if="error" type="error" :closable="false" :title="error" />
    </form>
    <template #footer>
      <el-button v-if="stored || changed" class="clear" type="danger" text :disabled="saving" @click="clear">清除本机账号</el-button>
      <el-button :disabled="saving" @click="close">{{ ready ? '取消' : '关闭' }}</el-button>
      <el-button v-if="ready" type="primary" :loading="saving" :disabled="!username.trim() || !password" @click="save">保存并启用</el-button>
    </template>
  </OperationDialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { LockKeyhole } from '@lucide/vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import OperationDialog from './OperationDialog.vue';
import { request } from '../api/client';
import { restrictedHost } from '../utils/externalLinks';

const props = defineProps({ id: { type: Number, required: true } });
const emit = defineEmits(['close', 'saved']);
const desktop = window.__PRACTICAL_DESKTOP__;
const item = ref(null), username = ref(''), password = ref(''), origin = ref(''), path = ref('');
const stored = ref(false), changed = ref(false), ready = ref(false), error = ref(''), loading = ref(true), saving = ref(false);
let active = true;
function reset() { username.value = ''; password.value = ''; }
function close() { if (!saving.value) { reset(); emit('close'); } }
onBeforeUnmount(() => { active = false; reset(); });
onMounted(async () => {
  try {
    const row = await request('/favorite/detail?id=' + props.id);
    if (!active) return;
    const url = new URL(row.url);
    if (row.can_open === false || row.auth_mode === 'oidc' || url.protocol !== 'https:' || url.username || url.password ||
      restrictedHost(url.hostname) || url.origin === window.location.origin || url.origin === desktop?.serverOrigin ||
      row.request_config?.method === 'POST' || row.request_config?.form?.length) throw new Error('此功能仅适用于可打开的站外 HTTPS 普通链接。');
    origin.value = url.origin;
    path.value = row.request_config?.login_form?.path || url.pathname;
    item.value = row;
    if (!desktop?.supportsFavoriteLogin) return;
    const status = await desktop.favoriteCredentials(props.id, 'login-status', { revision: row.revision, login_owner: row.login_owner });
    if (!active) return;
    stored.value = status.stored;
    changed.value = status.changed;
    ready.value = true;
  } catch (reason) { if (active) error.value = reason.message || '无法核对网址'; }
  finally { loading.value = false; }
});
async function save() {
  if (saving.value || !ready.value || !username.value.trim() || !password.value) return;
  saving.value = true;
  error.value = '';
  try {
    const result = await desktop.favoriteCredentials(props.id, 'login-save', {
      revision: item.value.revision, login_owner: item.value.login_owner,
      username: username.value.trim(), password: password.value,
    });
    if (!active) return;
    reset();
    emit('saved', props.id);
    if (result?.cleared === false) ElMessage.warning('账号已保存。旧网页缓存未能完全清除，后续登录将使用独立的新会话。');
    else ElMessage.success('已在本机启用自动登录');
    emit('close');
  } catch (reason) { password.value = ''; error.value = reason.message || '保存失败，请重试'; }
  finally { saving.value = false; }
}
async function clear() {
  if (saving.value) return;
  try { await ElMessageBox.confirm('清除本机保存的账号密码和此收藏的网页会话，并关闭登录窗口？', '清除本机账号', { type: 'warning', confirmButtonText: '清除', cancelButtonText: '取消' }); }
  catch { return; }
  if (!active || saving.value) return;
  saving.value = true;
  try {
    const result = await desktop.favoriteCredentials(props.id, 'login-clear', { revision: item.value.revision, login_owner: item.value.login_owner });
    if (!active) return;
    reset();
    if (result?.cleared === false) ElMessage.warning('已清除本机账号，部分旧网页缓存仍被系统占用。');
    else ElMessage.success('已清除本机账号');
    emit('close');
  } catch (reason) { error.value = reason.message || '清除失败，请重试'; }
  finally { saving.value = false; }
}
</script>

<style scoped>
:global(.operation-dialog.favorite-login-window){width:min(458px,calc(100vw - 32px));height:auto;max-height:calc(100dvh - 48px)}
.favorite-login{display:grid;gap:17px;overflow:auto;padding:20px 24px;color:var(--el-text-color-primary);min-height:0}
.favorite-login header{display:flex;gap:12px;align-items:center}
.site-icon{display:grid;place-items:center;flex:0 0 46px;height:46px;border-radius:15px;color:var(--el-color-primary);background:var(--el-color-primary-light-9)}
.favorite-login strong{font-size:16px;overflow-wrap:anywhere}.favorite-login header span{display:block;margin-top:4px;overflow-wrap:anywhere;font-size:13px;color:var(--el-text-color-regular)}
.favorite-login label{display:grid;gap:8px}.favorite-login :deep(.el-input__wrapper){min-height:38px}
.favorite-login p{font-size:13px;line-height:1.65;margin:0}.explanation{color:var(--el-text-color-secondary);display:grid;gap:7px}
.saved{color:var(--el-color-success)}.warning{color:var(--el-color-warning)}.clear{margin-right:auto}
</style>
