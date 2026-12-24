<template>
  <section class="sso-clients">
    <PageHeading><el-button v-if="superAdmin && provider && !provider.paper_builtin" @click="edit(null, true)">接入论文管理</el-button><el-button type="primary" @click="edit()">注册应用</el-button></PageHeading>
    <header><el-input v-model="keyword" clearable placeholder="搜索应用名称" @keyup.enter="load(1)" /><el-button @click="load(1)">查询</el-button></header>
    <div v-if="provider" class="issuer">
      <span>实习学校编号 <b>{{ provider.school_id || '未配置' }}</b></span>
      <span>签发地址 <b>{{ provider.issuer }}</b></span>
      <span>签名密钥编号 <b>{{ provider.kid || (provider.paper_builtin ? '系统自动管理' : '未配置') }}</b></span>
      <el-button v-if="superAdmin" link type="primary" :loading="checkingStaff" @click="checkStaff">核对本校工号</el-button>
    </div>
    <p v-if="provider?.paper_builtin" class="staff-note">「论文系统」已内置。进入「收藏夹 → 应用授权」选择「论文系统」，教师可按本人已核验工号登录。</p>
    <div v-if="superAdmin && staffCounts" class="staff-counts" role="status">
      <header>
        <strong>启用的 {{ staffCounts.total }} 份教师档案中，{{ staffCounts.ready }} 份符合实习端教师角色的工号授权条件</strong>
        <el-button link @click="staffCounts = null">收起</el-button>
      </header>
      <div>未关联人员 {{ staffCounts.missing_owner }}　归属或工号冲突 {{ staffCounts.conflict }}　工号待核实 {{ staffCounts.unverified }}　无有效教师账号 {{ staffCounts.inactive }}</div>
      <p>可在「用户管理」或教务同步中核对资料。这里只核对本校档案，登录时还会校验接入应用和目标系统的账号。</p>
    </div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table width-storage-key="sso-client:list" v-bind="clientOrder" :data="items" v-loading="loading" height="100%">
      <el-table-column prop="client_name" label="应用名称" min-width="180" />
      <el-table-column prop="client_id" label="Client ID" min-width="220" />
      <el-table-column label="授权信息" width="155"><template #default="{ row }">{{ row.config?.allowed_scopes?.includes('staff_no') ? '已核验工号' : '基础身份' }}</template></el-table-column>
      <el-table-column column-key="status" label="状态" width="100"><template #default="{ row }">{{ row.status === 'enabled' ? '已启用' : '已停用' }}</template></el-table-column>
      <el-table-column row-actions label="操作"><template #default="{ row }"><span v-if="!superAdmin && row.config?.allowed_scopes?.includes('staff_no')">仅超级管理员可管理</span><template v-else><el-button link @click="edit(row)">编辑</el-button><el-button link @click="setStatus(row)">{{ row.status === 'enabled' ? '停用' : '启用' }}</el-button><el-button link @click="rotate(row)">轮换密钥</el-button></template></template></el-table-column>
    </el-table>
    <footer><span>共 {{ pagination.total }} 个应用</span><ListPagination layout="prev, pager, next" :current-page="pagination.page" v-model:page-size="pagination.page_size" :total="pagination.total" @current-change="load" /></footer>
    <el-dialog v-model="dialog" :title="paperPreset ? '接入论文管理' : form.uuid ? '编辑授权应用' : '注册授权应用'" width="min(680px, calc(100vw - 32px))" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <el-form :disabled="saving" label-position="top" :model="form" class="sso-form">
        <el-form-item label="应用名称"><template #label><FormFieldLabel :required="true">应用名称</FormFieldLabel></template><el-input v-model="form.client_name" maxlength="180" /></el-form-item>
        <template v-if="paperPreset">
          <el-form-item>
            <template #label><FormFieldLabel :required="true" help="填写当前学校的 HTTPS 根地址，不带登录路径">论文系统网址</FormFieldLabel></template>
            <el-input v-model.trim="paperOrigin" placeholder="https://paper.example.edu.cn" />
          </el-form-item>
          <el-form-item>
            <template #label><FormFieldLabel :required="true" help="对应论文系统当前库的 PC_DB_ID，正整数">论文系统数据库编号</FormFieldLabel></template>
            <el-input v-model.trim="paperDatabase" maxlength="12" inputmode="numeric" placeholder="请输入当前库的编号" />
          </el-form-item>
          <p class="staff-note">自动配置登录、回调和转接地址。论文系统将按工号匹配本校唯一有效的教师账号，无需首次绑定。保存后需在论文服务器配置应用密钥。</p>
        </template>
        <template v-else>
        <el-form-item label="回调地址（每行一个 HTTPS 固定路径）"><template #label><FormFieldLabel :required="true" help="填写 1 至 10 个回调地址，所有应用入口与回调须属于同一来源">回调地址（每行一个 HTTPS 固定路径）</FormFieldLabel></template><el-input v-model="redirectText" type="textarea" :rows="3" placeholder="https://example.com/oidc/callback" /></el-form-item>
        <el-form-item label="登录入口"><template #label><FormFieldLabel :required="true">登录入口</FormFieldLabel></template><el-input v-model="form.initiate_login_uri" placeholder="https://example.com/sso/login" /></el-form-item>
        <el-form-item>
          <template #label><FormFieldLabel :required="false" help="关闭时由应用发起标准 OpenID Connect 登录。开启后还可从收藏夹一键进入，应用须实现 launch-v1。">从收藏夹一键打开</FormFieldLabel></template>
          <el-switch aria-label="从收藏夹一键打开" :model-value="form.launch_profile === 'launch-v1'"
            @change="enabled => form.launch_profile = enabled ? 'launch-v1' : ''" />
        </el-form-item>
        <template v-if="form.launch_profile === 'launch-v1'">
          <el-form-item><template #label><FormFieldLabel required>转接准备入口</FormFieldLabel></template><el-input v-model="form.launch_prepare_uri" placeholder="https://example.com/sso/prepare" /></el-form-item>
          <el-form-item><template #label><FormFieldLabel required>转接页面入口</FormFieldLabel></template><el-input v-model="form.launch_entry_uri" placeholder="https://example.com/sso/launch" /></el-form-item>
        </template>
        <el-form-item><template #label><FormFieldLabel required help="1 至 80 位英文字母、数字、下划线、短横线或冒号，用于区分目标应用和学校">目标上下文标识</FormFieldLabel></template><el-input v-model.trim="form.target_context" maxlength="80" /></el-form-item>
        <el-form-item label="身份范围">
          <template #label><FormFieldLabel :required="true" help="openid 必选，其他信息按接入需要授权">身份范围</FormFieldLabel></template>
          <el-checkbox-group v-model="form.allowed_scopes" @change="updateScopes">
            <el-checkbox value="openid" label="openid" disabled />
            <el-checkbox value="profile" label="profile">姓名</el-checkbox>
            <el-checkbox v-if="superAdmin" value="staff_no" label="staff_no">已核验工号</el-checkbox>
          </el-checkbox-group>
          <p v-if="form.allowed_scopes?.includes('staff_no')" class="staff-note">仅对校内教职工开放，接入应用可通过 UserInfo 获取工号、学校编号和目标上下文。为已有应用首次开启时将自动轮换密钥。</p>
        </el-form-item>
        </template>
        <el-form-item label="允许角色">
          <template #label><FormFieldLabel :required="true" help="至少选择一种角色，工号授权要求有效的教师档案">允许角色</FormFieldLabel></template>
          <el-checkbox-group v-model="form.allowed_role_types">
            <el-checkbox v-for="role in roles" :key="role.value" :value="role.value" :label="role.value" :disabled="form.allowed_scopes?.includes('staff_no') && !isStaff(role.value)">{{ role.label }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer><el-button :disabled="saving" @click="dialog = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </el-dialog>
    <el-dialog v-model="secretDialog" title="应用密钥" width="min(560px, calc(100vw - 32px))" :close-on-click-modal="false" @closed="secret = ''">
      <div class="issuer">
        <span>{{ secretClient.client_name }}</span>
        <span>Client ID <b>{{ secretClient.client_id }}</b></span>
        <span>目标上下文 <b>{{ secretClient.config?.target_context }}</b></span>
      </div>
      <p>请将密钥安全保存到应用服务端。关闭后无法再次查看。</p>
      <el-input :model-value="secret" aria-label="应用密钥" type="password" readonly show-password autocomplete="off">
        <template #append><el-button @click="copySecret">复制</el-button></template>
      </el-input>
      <template #footer><el-button type="primary" @click="secretDialog = false">我已保存</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup>
import { useListOrder } from '../utils/tableOrder';
const clientOrder = useListOrder(page => load(page));
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { ref, onBeforeUnmount, onMounted } from 'vue';
import { ElDialog, ElForm, ElFormItem, ElMessage, ElMessageBox } from 'element-plus';
import { request } from '../api/client';
import { ssoMutation } from '../utils/ssoClient';
defineProps({ superAdmin: Boolean });
const paperPreset = ref(false), paperOrigin = ref(''), paperDatabase = ref('');
const isStaff = role => !['student', 'enterprise'].includes(role);
function updateScopes(scopes) {
  if (scopes.includes('staff_no')) form.value.allowed_role_types = form.value.allowed_role_types.filter(isStaff);
}
function configurePaper() {
  let url;
  try { url = new URL(paperOrigin.value); } catch { return false; }
  if (url.protocol !== 'https:' || ![url.origin, url.origin + '/'].includes(paperOrigin.value) || !/^[1-9]\d{0,11}$/.test(paperDatabase.value)) return false;
  const base = url.origin + '/passport/practical';
  Object.assign(form.value, {
    initiate_login_uri: base + 'Login', launch_prepare_uri: base + 'Prepare', launch_entry_uri: base + 'Launch',
    target_context: 'paper:' + paperDatabase.value
  });
  redirectText.value = base + 'Callback';
  return true;
}
const roles = [{ value: 'super_admin', label: '超级管理员' }, { value: 'school_admin', label: '学校管理员' }, { value: 'college_admin', label: '学院管理员' }, { value: 'profession_admin', label: '专业管理员' }, { value: 'teacher', label: '教师' }, { value: 'student', label: '学生' }, { value: 'enterprise', label: '企业' }];
const items = ref([]), pagination = ref({ page: 1, page_size: 20, total: 0 }), keyword = ref(''), loading = ref(false), saving = ref(false), error = ref('');
const dialog = ref(false), secretDialog = ref(false), secret = ref(''), redirectText = ref(''), form = ref({});
const provider = ref(null), secretClient = ref({});
const staffCounts = ref(null), checkingStaff = ref(false);
let alive = true, listRevision = 0, editRevision = 0;
async function checkStaff() {
  if (!alive || checkingStaff.value) return;
  checkingStaff.value = true;
  staffCounts.value = null;
  try {
    const counts = await request('/sso-client/staff-readiness');
    if (alive) staffCounts.value = counts;
  } catch (error) {
    if (alive) ElMessage.error(error.message || '无法核对本校工号');
  } finally {
    checkingStaff.value = false;
  }
}
async function load(page = 1) { if (!alive) return; const ticket = ++listRevision; loading.value = true; error.value = ''; try { const data = await request(`/sso-client/list?${new URLSearchParams({ ...clientOrder.listSort, keyword: keyword.value, page, page_size: pagination.value.page_size })}`); if (!alive || ticket !== listRevision) return; items.value = data.items; provider.value = data.provider; pagination.value = data.pagination; } catch (reason) { if (alive && ticket === listRevision) error.value = reason.message; } finally { if (alive && ticket === listRevision) loading.value = false; } }
async function edit(row, paper = false) {
  if (!alive || saving.value) return;
  const ticket = ++editRevision;
  paperPreset.value = paper;
  if (paper) {
    paperOrigin.value = paperDatabase.value = '';
    form.value = { client_name: '论文管理', allowed_scopes: ['openid', 'staff_no'], allowed_role_types: ['teacher'], launch_profile: 'launch-v1' };
    dialog.value = true;
    return;
  }
  if (!row) { form.value = { client_name: '', initiate_login_uri: '', launch_prepare_uri: '', launch_entry_uri: '', target_context: '', allowed_scopes: ['openid', 'profile'], allowed_role_types: ['teacher', 'student'], launch_profile: 'launch-v1' }; redirectText.value = ''; dialog.value = true; return; }
  try { const item = await request(`/sso-client/detail?uuid=${encodeURIComponent(row.uuid)}`); if (!alive || ticket !== editRevision) return; form.value = { ...item.config, uuid: item.uuid, revision: item.revision, client_name: item.client_name, allowed_scopes: item.config.allowed_scopes || ['openid'], allowed_role_types: item.config.allowed_role_types || [] }; redirectText.value = (item.config.redirect_uris || []).join('\n'); dialog.value = true; } catch (reason) { if (alive && ticket === editRevision) ElMessage.error(reason.message); }
}
function showSecret({ client_secret, item }) {
  if (!alive || !client_secret) return;
  secret.value = client_secret;
  secretClient.value = item;
  secretDialog.value = true;
}
async function save() {
  if (!alive || saving.value || !dialog.value) return;
  if (paperPreset.value && !configurePaper()) return ElMessage.warning('请填写论文系统的 HTTPS 根地址和有效的数据库编号');
  if (!form.value.allowed_role_types?.length) return ElMessage.warning('请至少选择一种允许角色');
  const payload = {
    ...form.value,
    redirect_uris: redirectText.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean),
    launch_profile: form.value.launch_profile ?? 'launch-v1',
  };
  if (!payload.launch_profile) {
    payload.launch_prepare_uri = '';
    payload.launch_entry_uri = '';
  }
  saving.value = true;
  try {
    const data = await ssoMutation('/sso-client/save', payload);
    if (!alive) return;
    dialog.value = false;
    showSecret(data);
    await load(pagination.value.page);
    if (alive) ElMessage.success('应用已保存');
  } catch (reason) {
    if (alive) ElMessage.error(reason.message);
  } finally {
    saving.value = false;
  }
}
async function setStatus(row) { if (!alive || saving.value) return; const target = { uuid: row.uuid, revision: row.revision, status: row.status === 'enabled' ? 'disabled' : 'enabled' }; try { await ElMessageBox.confirm(`确认${row.status === 'enabled' ? '停用' : '启用'}“${row.client_name}”？`, '确认状态变更'); if (!alive || saving.value) return; const data = await ssoMutation('/sso-client/set-status', target); if (!alive) return; await load(pagination.value.page); if (!alive) return; ElMessage.success(data.item.status === 'enabled' ? '已启用' : '已停用'); } catch (reason) { if (alive && reason !== 'cancel' && reason !== 'close') ElMessage.error(reason.message || '操作失败'); } }
async function rotate(row) { if (!alive || saving.value) return; const target = { uuid: row.uuid, revision: row.revision }; try { await ElMessageBox.confirm(`轮换“${row.client_name}”的密钥将使旧密钥立即失效，确认继续？`, '轮换应用密钥'); if (!alive || saving.value) return; const data = await ssoMutation('/sso-client/rotate-secret', target); if (!alive) return; showSecret(data); await load(pagination.value.page); } catch (reason) { if (alive && reason !== 'cancel' && reason !== 'close') ElMessage.error(reason.message || '操作失败'); } }
async function copySecret() { try { await navigator.clipboard.writeText(secret.value); ElMessage.success('已复制'); } catch { ElMessage.error('复制失败，请手动选择'); } }
onMounted(() => load());
onBeforeUnmount(() => { alive = false; listRevision++; editRevision++; secret.value = ''; });
</script>
<style scoped>
.issuer{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;font-size:13px;color:var(--el-text-color-secondary);overflow-wrap:anywhere}
.staff-counts{padding:12px 16px;border-radius:12px;background:var(--el-fill-color-light);line-height:1.7;font-size:13px}
.staff-counts header{justify-content:space-between}.staff-counts p{color:var(--el-text-color-secondary);margin:4px 0 0}
.issuer b{color:var(--el-text-color-primary);user-select:all;font-weight:500}
.staff-note{margin:0 0 14px;color:var(--el-text-color-secondary);font-size:13px;line-height:1.65}
.sso-clients{display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;padding:20px;box-sizing:border-box}.sso-clients header,.sso-clients footer{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.sso-clients header .el-input{max-width:300px}.sso-clients footer{justify-content:space-between}.sso-form{max-height:65vh;overflow:auto;padding-right:8px}
</style>
