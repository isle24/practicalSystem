<template>
  <section class="favorites">
    <EmbeddedExternalPage v-if="embeddedItem" page-heading :item="embeddedItem" @close="embeddedItem = null" />
    <template v-else>
    <PageHeading><el-button :icon="Plus" type="primary" @click="edit()">新增收藏</el-button></PageHeading>
    <header class="favorites-toolbar"><el-input v-model="keyword" clearable placeholder="搜索标题或网址" @keyup.enter="load(1)" /><el-select v-model="scope" placeholder="请选择收藏范围" @change="load(1)"><el-option label="全部收藏" value="" /><el-option label="我的收藏" value="personal" /><el-option label="学校共享" value="school" /><el-option label="学院共享" value="college" /><el-option label="指定人员" value="accounts" /></el-select><el-button :icon="Search" :loading="loading" @click="load(1)">查询</el-button></header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="favorites-grid" v-loading="loading">
      <BusinessCardList resource="favorite.item" :rows="items" @deleted="load(1)">
        <article v-for="row in items" :key="row.id" class="favorite-tile">
          <button class="favorite-open" :disabled="!!unavailable(row) || isExternalLinkOpening(row)"
            :title="unavailable(row)" :aria-busy="isExternalLinkOpening(row)" @click="open(row)">
            <AppIcon menu-key="website" :icon-url="row.icon_url" :size="44" :backend-url="backendUrl" />
            <span><strong>{{ row.title }}</strong><small>{{ isExternalLinkOpening(row) ? '正在打开…' : unavailable(row) || (row.sso_uses_staff_no ? '工号授权 · ' : '') + host(row.url) }}</small></span>
          </button>
          <div class="favorite-tile-footer">
            <BusinessRecordCheck :row="row" />
            <span class="favorite-scope" :class="{ shared: row.scope !== 'personal' }">{{ scopeLabels[row.scope] || '个人收藏' }}</span>
            <RowActionMenu :aria-label="`${row.title}的操作`">
              <button v-if="row.auth_mode !== 'oidc'" type="button" :disabled="!!unavailable(row)" @click="action(row, 'current')">当前页打开</button>
              <button type="button" :disabled="!!unavailable(row)" @click="action(row, 'client')">{{ desktop ? '客户端窗口打开' : '新标签页打开' }}</button>
              <button v-if="desktop" type="button" :disabled="!!unavailable(row)" @click="action(row, 'browser')">外部浏览器打开</button>
              <button v-if="canLogin(row)" type="button" @click="emit('open-login', row.id)">设置账号密码</button>
              <button v-if="desktop && row.auth_mode !== 'oidc' && !row.request_config?.login_form" type="button" @click="action(row, 'credentials')">高级认证配置</button>
              <button type="button" :disabled="row.auto_desktop" @click="action(row, 'desktop')">{{ row.auto_desktop ? '管理员共享到桌面' : isDesktop(row.id) ? '从桌面移除' : '添加到桌面' }}</button>
              <button v-if="row.can_edit" type="button" @click="action(row, 'edit')">编辑</button>
              <button v-if="row.can_edit" type="button" class="danger" @click="action(row, 'delete')">删除</button>
            </RowActionMenu>
          </div>
        </article>
      </BusinessCardList>
      <el-empty v-if="!loading && !items.length" description="暂无收藏" />
    </div>
    <footer class="favorites-pagination"><span>共 {{ pagination.total }} 个收藏</span><ListPagination layout="prev, pager, next" :current-page="pagination.page" v-model:page-size="pagination.page_size" :total="pagination.total" @current-change="load" /></footer>
    <OperationDialog :visible="dialog" :title="form.id ? '编辑收藏' : '新增收藏'" :busy="saving || uploading" @close="closeEdit">
      <div class="favorites-dialog-body">
      <div class="favorites-form" :inert="saving"><label><FormFieldLabel :required="true">标题</FormFieldLabel><el-input v-model="form.title" maxlength="180" placeholder="请输入收藏标题" /></label><label><FormFieldLabel :required="false">认证方式</FormFieldLabel><el-radio-group v-model="form.auth_mode"><el-radio-button value="none">普通链接</el-radio-button><el-radio-button value="oidc">应用授权</el-radio-button></el-radio-group></label><label v-if="form.auth_mode === 'oidc'"><FormFieldLabel :required="true">授权应用</FormFieldLabel><el-select v-model="form.sso_client_id" filterable remote @change="selectClient" :remote-method="searchClients" :loading="clientLoading" placeholder="请选择授权应用" @visible-change="visible => visible && searchClients('')"><el-option v-for="client in clientOptions" :key="client.id" :label="client.client_name" :value="client.id" /></el-select><small>选择应用后自动使用登录地址。</small></label><label v-else><FormFieldLabel :required="true" help="使用 HTTP 或 HTTPS 地址，不能在网址中携带账号密码">网址</FormFieldLabel><el-input v-model="form.url" maxlength="500" placeholder="https://example.com" /></label><label class="favorites-open-mode"><FormFieldLabel :required="false">默认打开方式</FormFieldLabel><el-radio-group v-model="form.open_mode" :disabled="form.auth_mode !== 'oidc' && !!form.request_config.login_form" class="favorites-open-mode-options"><el-radio-button v-if="form.auth_mode !== 'oidc'" value="current">当前页打开</el-radio-button><el-radio-button value="client">客户端窗口</el-radio-button><el-radio-button value="browser">外部浏览器</el-radio-button></el-radio-group></label><label><FormFieldLabel :required="false">共享范围</FormFieldLabel><el-select v-model="form.scope"><el-option v-for="value in formScopes" :key="value" :label="scopeLabels[value]" :value="value" :disabled="!shareScopes.includes(value)" /></el-select><small v-if="form.scope === 'school'" role="status">保存后自动显示在全校所有有效账号的桌面，包括教师和学生。</small><small v-else-if="form.scope === 'college' || form.scope === 'accounts'">符合共享范围的有效账号将自动显示桌面快捷方式。</small></label><label v-if="form.scope === 'college'" class="favorites-targets"><FormFieldLabel :required="true" help="至少选择一个可共享的学院">共享学院</FormFieldLabel><FavoriteTargetSelect v-model="form.college_ids" type="college" :disabled="saving" /></label><label v-if="form.scope === 'accounts'" class="favorites-targets"><FormFieldLabel :required="true" help="至少选择一名可共享的人员">共享人员</FormFieldLabel><FavoriteTargetSelect v-model="form.account_ids" type="accounts" :disabled="saving" /></label>
        <label v-if="form.scope !== 'school'" class="favorites-switch">
          <FormFieldLabel v-if="!formAutoDesktop" :required="false">添加到我的桌面</FormFieldLabel>
          <span v-else>管理员共享到我的桌面</span>
          <el-switch v-model="form.on_desktop" :disabled="formAutoDesktop" />
        </label>
        <label><FormFieldLabel :required="false">排序</FormFieldLabel><el-input-number v-model="form.sort" :min="0" :max="99999" /></label><label><FormFieldLabel :required="false">图标</FormFieldLabel><IconUpload menu-key="website" :icon-url="form.icon_url" label="收藏图标" :uploading="uploading" :backend-url="backendUrl" @select="upload" /></label></div>
      <FavoriteLoginRule v-if="canConfigureLogin && form.auth_mode !== 'oidc'" v-model="form.request_config.login_form"
        :inert="saving" :url="form.url" @enabled="enableLoginRule" />
      <div v-if="form.auth_mode !== 'oidc'" class="favorites-parameters" :inert="saving"><label><FormFieldLabel :required="false">请求方式</FormFieldLabel><el-radio-group v-model="form.request_config.method" :disabled="!!form.request_config.login_form"><el-radio-button value="GET">GET</el-radio-button><el-radio-button value="POST">POST</el-radio-button></el-radio-group></label><LinkParameterEditor v-model="form.request_config.query" title="Query 参数" /><LinkParameterEditor v-if="form.request_config.method === 'POST'" v-model="form.request_config.form" title="POST 参数" /><small>这里只保存公开参数。账号密码请在收藏或桌面快捷方式的「设置账号密码」中单独配置。</small></div>
      </div>
      <template #footer><el-button :disabled="saving || uploading" @click="closeEdit">取消</el-button><el-button type="primary" :loading="saving" :disabled="uploading" @click="save">保存</el-button></template>
    </OperationDialog>
    <FavoriteCredentials :item="credentialItem" @close="credentialItem = null" />
    </template>
  </section>
</template>

<script setup>
import { useBusinessRecords } from '../../../shared/businessRecords';
import BusinessCardList from '../../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../../shared/components/BusinessRecordCheck.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { Plus, Search } from '@lucide/vue';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import { ElMessageBox, ElMessage } from 'element-plus';
import { request, backendUrl } from '../api/client';
import { isExternalLinkOpening, openExternalLink } from '../utils/externalLinks';
import AppIcon from '../../../shared/components/AppIcon.vue';
import IconUpload from './IconUpload.vue';
import OperationDialog from './OperationDialog.vue';
import LinkParameterEditor from './LinkParameterEditor.vue';
import FavoriteCredentials from './FavoriteCredentials.vue';
import FavoriteLoginRule from './FavoriteLoginRule.vue';
import EmbeddedExternalPage from './EmbeddedExternalPage.vue';
import FavoriteTargetSelect from './FavoriteTargetSelect.vue';
const embeddedItem = ref(null);
const credentialItem = ref(null);
const { enabled: directListDelete } = useBusinessRecords('favorite.item');
const props = defineProps({
  editTarget: Object,
  sessionKey: { type: String, required: true },
  preferredOpenMode: Function,
  isDesktop: { type: Function, required: true },
  setDesktop: { type: Function, required: true },
});
const emit = defineEmits(['changed', 'edit-started', 'open-login']);
const canConfigureLogin = ref(false);
function unavailable(row) {
  if (row.can_open === false) return '当前账号不在共享范围内';
  return row.auth_mode === 'oidc' && row.sso_available === false ? row.sso_unavailable_reason || '授权应用不可用' : '';
}
function canLogin(row) {
  return row.can_open !== false && row.auth_mode !== 'oidc' && /^https:\/\//i.test(row.url)
    && row.request_config?.method !== 'POST' && !row.request_config?.form?.length;
}
function enableLoginRule() {
  form.value.open_mode = 'client';
  form.value.request_config.method = 'GET';
}
const items = ref([]), keyword = ref(''), scope = ref(''), error = ref('');
const scopeLabels = { personal: '个人收藏', school: '学校共享', college: '学院共享', accounts: '指定人员' };
const shareScopes = ref(['personal']);
const formScopes = computed(() => [...new Set([...shareScopes.value, form.value.scope || 'personal'])]);
const formAutoDesktop = computed(() => Boolean(form.value.auto_desktop) && form.value.scope === originalScope && targetSignature(form.value) === originalTargets);
const loading = ref(false), saving = ref(false), uploading = ref(false), dialog = ref(false), form = ref({});
const pagination = ref({ page: 1, page_size: 20, total: 0 });
const desktop = Boolean(window.__PRACTICAL_DESKTOP__);
const clientOptions = ref([]), clientLoading = ref(false);
let clientSequence = 0, sequence = 0, editSequence = 0, generation = 0, disposed = false;
let originalScope = 'personal', originalTargets = '';
const controllers = new Set();
const sourceContext = () => ({ key: props.sessionKey, generation });
const currentContext = context => !disposed && context.key === props.sessionKey && context.generation === generation;
const host = url => { try { return new URL(url).host; } catch { return url; } };
function invalidateContext() {
  generation += 1; sequence += 1; clientSequence += 1; editSequence += 1;
  controllers.forEach(controller => controller.abort());
  controllers.clear();
}
async function contextRequest(context, path, options = {}) {
  if (!currentContext(context)) return null;
  const controller = new AbortController(); controllers.add(controller);
  try {
    const data = await request(path, { ...options, signal: controller.signal, refreshOnUnauthorized: false, isCurrent: () => currentContext(context) });
    return currentContext(context) ? data : null;
  } finally { controllers.delete(controller); }
}
async function saveRequest(context, payload) {
  const headers = {};
  if (payload.auth_mode === 'oidc') {
    const security = await contextRequest(context, '/sso/security');
    if (!currentContext(context)) return null;
    if (!security?.csrf_token) throw new Error('授权操作校验不可用');
    headers['X-CSRF-Token'] = security.csrf_token;
    headers['X-Request-Token'] = crypto.randomUUID();
  }
  if (!currentContext(context)) return null;
  return contextRequest(context, '/favorite/save', { method: 'POST', headers, body: JSON.stringify(payload) });
}
function selectClient(id) {
  const client = clientOptions.value.find(item => item.id === id);
  if (client && !form.value.title.trim()) form.value.title = client.client_name;
}
async function searchClients(keyword = '') {
  const context = sourceContext(), ticket = ++clientSequence;
  if (!currentContext(context)) return;
  clientLoading.value = true;
  try {
    const data = await contextRequest(context, `/sso-client/options?${new URLSearchParams({ keyword, page_size: 10 })}`);
    if (!currentContext(context) || ticket !== clientSequence) return;
    const selected = clientOptions.value.find(item => item.id === form.value.sso_client_id);
    clientOptions.value = selected && !data.items.some(item => item.id === selected.id) ? [selected, ...data.items] : data.items;
  } catch (error) { if (currentContext(context) && ticket === clientSequence) ElMessage.error(error.message); }
  finally { if (currentContext(context) && ticket === clientSequence) clientLoading.value = false; }
}
async function load(page = 1, context = sourceContext()) {
  if (!currentContext(context)) return;
  const ticket = ++sequence; loading.value = true; error.value = '';
  try {
    const data = await contextRequest(context, `/favorite/list?${new URLSearchParams({ keyword: keyword.value, scope: scope.value, page, page_size: pagination.value.page_size })}`);
    if (!currentContext(context) || ticket !== sequence) return;
    items.value = data.items; pagination.value = data.pagination;
    canConfigureLogin.value = data.can_configure_login === true;
    shareScopes.value = data.share_scopes || (data.can_share ? ['personal', 'school'] : ['personal']);
  } catch (reason) { if (currentContext(context) && ticket === sequence) error.value = reason.message; }
  finally { if (currentContext(context) && ticket === sequence) loading.value = false; }
}
function closeEdit() {
  editSequence += 1;
  dialog.value = false;
}
async function editById(id) {
  const context = sourceContext(), ticket = ++editSequence;
  if (!currentContext(context) || saving.value || uploading.value) return false;
  const value = typeof id === 'number' || typeof id === 'string' ? String(id) : '';
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    ElMessage.error('收藏编号无效');
    return false;
  }
  try {
    const row = await contextRequest(context, `/favorite/detail?${new URLSearchParams({ id: value })}`);
    if (!currentContext(context) || ticket !== editSequence || saving.value || uploading.value) return false;
    if (!row || row.can_edit !== true) {
      ElMessage.error('没有编辑此收藏的权限');
      return false;
    }
    embeddedItem.value = null;
    return edit(row);
  } catch (reason) {
    if (currentContext(context) && ticket === editSequence) ElMessage.error(reason.message);
    return false;
  }
}
function edit(row = {}) {
  if (disposed || saving.value || uploading.value) return false;
  if (row.id && row.can_edit !== true) {
    ElMessage.error('没有编辑此收藏的权限');
    return false;
  }
  editSequence += 1;
  form.value = { id: row.id || null, title: row.title || '', url: row.url || '', scope: row.scope || 'personal', open_mode: row.open_mode || 'client', sort: Number(row.sort || 0), icon_file_id: row.icon_file_id || null, icon_url: row.icon_url || '', revision: row.revision || 0, on_desktop: row.auto_desktop || (row.id ? props.isDesktop(row.id) : true), auto_desktop: Boolean(row.auto_desktop), college_ids: [...(row.college_ids || [])], account_ids: [...(row.account_ids || [])], auth_mode: row.auth_mode || 'none', sso_client_id: row.sso_client_id || null, request_config: JSON.parse(JSON.stringify({ method:'GET', query:[], form:[], ...row.request_config })) };
  originalScope = form.value.scope; originalTargets = targetSignature(form.value);
  clientSequence += 1;
  clientLoading.value = false;
  clientOptions.value = row.sso_client_id ? [{ id: row.sso_client_id, client_name: row.sso_client_name || '已选择应用' }] : [];
  dialog.value = true;
  return true;
}
function targetSignature(row) { return JSON.stringify([row.college_ids || [], row.account_ids || []]); }
async function open(row, mode) {
  const context = sourceContext();
  if (!currentContext(context)) return;
  if (row.can_open === false) return;
  const openMode = mode || props.preferredOpenMode?.('favorite-link-' + row.id);
  try { await openExternalLink(row, openMode, item => { if (currentContext(context)) embeddedItem.value = item; }); }
  catch (reason) { if (currentContext(context)) ElMessage.error(reason.message); }
}
async function save() {
  const context = sourceContext();
  if (!currentContext(context) || saving.value || uploading.value) return;
  const draft = JSON.parse(JSON.stringify(form.value));
  saving.value = true;
  let serverSaved = false;
  try {
    if (draft.scope !== originalScope || (draft.scope !== 'personal' && (targetSignature(draft) !== originalTargets || !draft.id))) {
      const message = draft.scope === 'personal' ? '取消共享后其他用户将无法使用此快捷方式，确认继续？'
        : draft.scope === 'school' ? '保存后，所有有效账号的桌面都会显示此收藏，包括教师和学生。确认共享到全校？'
        : `此收藏将按“${scopeLabels[draft.scope]}”范围共享，范围外账号的快捷方式将失效，确认保存？`;
      try { await ElMessageBox.confirm(message, '确认共享范围'); }
      catch { return; }
      if (!currentContext(context)) return;
    }
    const payload = { ...draft, open_mode: draft.auth_mode === 'oidc' && draft.open_mode === 'current' ? 'client' : draft.open_mode, request_config: draft.auth_mode === 'oidc' ? { method: 'GET', query: [], form: [] } : { ...draft.request_config, form: draft.request_config.method === 'POST' ? draft.request_config.form : [] } };
    if (payload.request_config.login_form) {
      if (!/^https:\/\//i.test(payload.url)) throw new Error('表单登录只支持 HTTPS 网址');
      const rule = payload.request_config.login_form;
      if (!rule.path || !rule.user_field || !rule.password_field || !rule.submit_field) throw new Error('请填写登录路径、账号输入框、密码输入框与登录按钮');
    }
    if (payload.scope === 'college' && !payload.college_ids.length) throw new Error('请选择共享学院');
    if (payload.scope === 'accounts' && !payload.account_ids.length) throw new Error('请选择共享人员');
    if (payload.auth_mode === 'oidc' && !payload.sso_client_id) throw new Error('请选择授权应用');
    if (!currentContext(context)) return;
    const data = await saveRequest(context, payload);
    if (!currentContext(context)) return;
    const item = data.item; serverSaved = true;
    form.value = { ...draft, ...item }; originalScope = item.scope; originalTargets = targetSignature(item);
    if (!item.auto_desktop) {
      if (!currentContext(context)) return;
      await props.setDesktop(item, draft.on_desktop && item.can_open !== false);
      if (!currentContext(context)) return;
    }
    if (!currentContext(context)) return;
    dialog.value = false;
    await load(1, context);
    if (!currentContext(context)) return;
    ElMessage.success('已保存');
  } catch (reason) { if (currentContext(context)) ElMessage.error(reason.message); }
  finally {
    if (currentContext(context)) {
      saving.value = false;
      if (serverSaved) emit('changed');
    }
  }
}
async function upload(file) {
  const context = sourceContext(), draft = form.value;
  if (!currentContext(context) || uploading.value) return;
  uploading.value = true;
  try {
    const body = new FormData(); body.append('file', file);
    const data = await contextRequest(context, '/favorite/upload-icon', { method: 'POST', body });
    if (!currentContext(context) || form.value !== draft) return;
    form.value.icon_file_id = data.file_id; form.value.icon_url = data.url;
  } catch (reason) { if (currentContext(context)) ElMessage.error(reason.message); }
  finally { if (currentContext(context)) uploading.value = false; }
}
async function action(row, command) {
  const context = sourceContext();
  if (!currentContext(context)) return;
  if (command === 'credentials') { credentialItem.value = row; return; }
  if (command === 'edit') return edit(row);
  if (command === 'client' || command === 'browser' || command === 'current') return open(row, command);
  if (command === 'desktop' && row.auto_desktop) return;
  if (command === 'desktop') {
    try {
      if (!currentContext(context)) return;
      await props.setDesktop(row, !props.isDesktop(row.id));
      if (!currentContext(context)) return;
      emit('changed');
    } catch (reason) { if (currentContext(context)) ElMessage.error(reason.message); }
    return;
  }
  if (command === 'delete') {
    if (!directListDelete.value) {
      try { await ElMessageBox.confirm(`确认删除“${row.title}”？${row.scope !== 'personal' ? '共享范围内用户的该快捷方式将同步失效。' : ''}`, '删除收藏'); }
      catch { return; }
    }
    if (!currentContext(context)) return;
    try {
      await contextRequest(context, '/favorite/delete', { method: 'POST', body: JSON.stringify({ id: row.id, revision: row.revision }) });
      if (!currentContext(context)) return;
      await load(1, context);
      if (!currentContext(context)) return;
      emit('changed');
    } catch (reason) { if (currentContext(context)) ElMessage.error(reason.message); }
  }
}
watch(() => props.sessionKey, () => {
  invalidateContext();
  canConfigureLogin.value = false;
  items.value = []; clientOptions.value = []; dialog.value = false; embeddedItem.value = null; credentialItem.value = null;
  loading.value = false; saving.value = false; uploading.value = false; clientLoading.value = false;
  load(1);
}, { flush: 'sync' });
onBeforeUnmount(() => { disposed = true; invalidateContext(); });
onMounted(() => load(1));
watch(() => props.editTarget, target => {
  if (!target) return;
  emit('edit-started');
  editById(target.id);
}, { immediate: true });
</script>

<style scoped>
.favorites-toolbar > .el-button { margin: 0; }
.favorite-open:disabled { cursor: progress; opacity: .65; }
.favorites-dialog-body{flex:1;min-height:0;overflow:auto}.favorites-dialog-body .favorites-form{overflow:visible;flex:initial}.favorites-dialog-body .favorites-parameters{overflow:visible;max-height:none}
.favorites-parameters{padding:8px 24px 20px;display:flex;flex-direction:column;gap:16px;overflow:auto;flex-shrink:0;max-height:280px}.favorites-parameters>label{display:flex;align-items:center;gap:16px;font-size:13px}.favorites-parameters small{color:var(--muted);line-height:1.6}
.favorites{display:flex;flex-direction:column;gap:18px;padding:20px;min-height:0;height:100%;box-sizing:border-box}.favorites-toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.favorites-toolbar>.el-input{flex:0 1 280px;min-width:180px}.favorites-toolbar>.el-select{width:150px}.favorites-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;overflow:auto;align-content:start;flex:1;min-height:140px}.favorite-tile{background:var(--surface-2);border:1px solid var(--line);border-radius:8px;min-width:0;padding:16px}.favorite-open{border:0;background:transparent;display:flex;gap:14px;align-items:center;text-align:left;width:100%;cursor:pointer;color:var(--text);padding:8px 0}.favorite-open span{min-width:0;display:flex;flex-direction:column;gap:8px}.favorite-open strong{font-size:15px;overflow-wrap:anywhere}.favorite-open small{font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.favorite-tile-footer{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11px;color:var(--muted)}.favorite-tile-footer .shared{color:var(--green)}.favorites-pagination{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:12px}.favorites-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 24px;padding:20px 24px;min-width:0;min-height:0;overflow:auto;flex:1}.favorites-form>label:nth-child(-n+3){grid-column:1/-1}.favorites-form>label{display:flex;flex-direction:column;gap:9px;min-width:0;font-size:13px;color:var(--muted)}.favorites-form .favorites-targets{grid-column:1/-1}.favorites-form small{font-size:12px;line-height:1.6}.favorites-form .favorites-switch{flex-direction:row;justify-content:space-between;align-items:center}.favorites-actions{display:flex;justify-content:flex-end;gap:10px;padding:16px 24px 24px;border-top:1px solid var(--line)}
.favorites-form > .favorites-open-mode { grid-column: 1 / -1; }
.favorites-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); }
.favorite-tile { display: flex; flex-direction: column; }
.favorite-tile-footer { gap: 8px; padding-top: 8px; margin-top: auto; }
.favorite-scope { flex: 1; min-width: 0; }
.favorites-open-mode-options { display: flex; width: 100%; flex-wrap: nowrap; align-items: stretch; }
.favorites-open-mode-options :deep(.el-radio-button) { display: flex; flex: 1 1 0; min-width: 0; }
.favorites-open-mode-options :deep(.el-radio-button__inner) { display: flex; flex: 1; align-items: center; justify-content: center; width: 100%; min-height: 40px; padding: 10px 8px; white-space: normal; line-height: 1.4; }
@media(max-width:560px){.favorites-form{grid-template-columns:minmax(0,1fr);padding:18px;gap:16px}.favorites-form>label{grid-column:1}}
</style>
