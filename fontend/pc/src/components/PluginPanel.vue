<template>
  <section class="plugin-panel">
    <EmbeddedExternalPage v-if="embeddedItem" :item="embeddedItem" @close="embeddedItem = null" />
    <template v-else>
    <header class="plugin-toolbar">
      <div class="plugin-search">
        <el-input v-model="keyword" clearable placeholder="搜索插件" @keyup.enter="search" @clear="search" />
        <el-button :icon="Search" :loading="loading" @click="search">查询</el-button>
        <el-button v-if="canManage" type="primary" :icon="Plus" @click="edit()">新增</el-button>
      </div>
    </header>
    <el-alert v-if="error" type="warning" :closable="false" show-icon :title="error" />
    <div class="plugin-grid" v-loading="loading">
      <BusinessCardList :resource="canManage ? 'plugin.item' : ''" :rows="items" @deleted="load()">
        <article v-for="item in items" :key="item.id" class="plugin-card">
          <AppIcon menu-key="pluginCenter" :icon-url="item.icon_url" :backend-url="backendUrl" :size="52" />
          <div class="plugin-card-body">
            <header><strong>{{ item.name }}</strong><small>v{{ item.version || '1.0.0' }}</small></header>
            <el-tag v-if="item.status === 'disabled'" type="info" size="small">已停用</el-tag>
            <p>{{ item.description || '暂无说明' }}</p>
            <small class="plugin-permission">{{ item.permission_description || '由学校管理员配置入口权限。' }}</small>
          </div>
          <footer class="plugin-card-actions">
            <BusinessRecordCheck :row="item" />
            <RowActionMenu :aria-label="`${item.name}的操作`">
              <el-button type="primary" :icon="ExternalLink" :disabled="item.status === 'disabled'" @click="open(item)">打开</el-button>
              <el-button v-if="canManage" link type="primary" @click="edit(item)">编辑</el-button>
              <el-button v-if="canManage" link type="danger" @click="remove(item)">删除</el-button>
            </RowActionMenu>
          </footer>
        </article>
      </BusinessCardList>
      <el-empty v-if="!loading && !items.length" description="暂无可用插件" />
    </div>
    <ListPagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="prev, pager, next" @current-change="load" />
    <OperationDialog :visible="dialog.visible" :title="dialog.form.id ? '编辑插件' : '新增插件'" :busy="saving" @close="dialog.visible = false">
      <div class="plugin-form">
        <label><FormFieldLabel v-if="!dialog.form.id" :required="true" help="2 至 80 位字母、数字、点、下划线、冒号或连字符">插件编码</FormFieldLabel><span v-else>插件编码</span><el-input v-model="dialog.form.code" :disabled="Boolean(dialog.form.id)" placeholder="如 cloud-storage" /></label>
        <label><FormFieldLabel :required="true" help="最多 120 个字符">名称</FormFieldLabel><el-input v-model="dialog.form.name" placeholder="请输入插件名称" /></label>
        <label><FormFieldLabel :required="false" help="留空使用 1.0.0">版本</FormFieldLabel><el-input v-model="dialog.form.version" placeholder="1.0.0" /></label>
        <label><FormFieldLabel :required="false">打开方式</FormFieldLabel><el-select v-model="dialog.form.open_mode" placeholder="请选择打开方式"><el-option label="当前页打开" value="current" /><el-option label="客户端窗口" value="client" /><el-option label="外部浏览器" value="browser" /></el-select></label>
        <label class="wide"><FormFieldLabel :required="true" help="使用 HTTPS 地址，不能携带账号密码">HTTPS 入口</FormFieldLabel><el-input v-model="dialog.form.entry_url" placeholder="https://example.com/oauth/start" /></label>
        <label class="wide"><FormFieldLabel :required="false" help="留空使用入口域名；填写时最多 20 个域名，且须包含入口域名">允许域名</FormFieldLabel><el-input v-model="dialog.form.allowed_domains_text" placeholder="多个域名用逗号分隔" /></label>
        <label class="wide"><FormFieldLabel :required="false" help="填写时使用 HTTPS 图片地址">图标地址</FormFieldLabel><el-input v-model="dialog.form.icon_url" placeholder="可选 HTTPS 图片地址" /></label>
        <label class="wide"><FormFieldLabel :required="false">说明</FormFieldLabel><el-input v-model="dialog.form.description" type="textarea" :rows="2" /></label>
        <label class="wide"><FormFieldLabel :required="false">权限说明</FormFieldLabel><el-input v-model="dialog.form.permission_description" type="textarea" :rows="2" /></label>
        <label><FormFieldLabel :required="false">排序</FormFieldLabel><el-input-number v-model="dialog.form.sort" :min="0" :max="99999" /></label>
        <label><FormFieldLabel :required="false">状态</FormFieldLabel><el-switch v-model="dialog.form.status" active-value="enabled" inactive-value="disabled" active-text="启用" inactive-text="停用" /></label>
      </div>
      <template #footer><el-button @click="dialog.visible = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存</el-button></template>
    </OperationDialog>
    </template>
  </section>
</template>

<script setup>
import BusinessCardList from '../../../shared/components/BusinessCardList.vue';
import BusinessRecordCheck from '../../../shared/components/BusinessRecordCheck.vue';
import AppIcon from '../../../shared/components/AppIcon.vue';
import RowActionMenu from '../../../shared/components/RowActionMenu.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { ExternalLink, Plus, Search } from '@lucide/vue';
import { backendUrl, request } from '../api/client';
import { openExternalLink } from '../utils/externalLinks';
import OperationDialog from './OperationDialog.vue';
import EmbeddedExternalPage from './EmbeddedExternalPage.vue';
const embeddedItem = ref(null);

const props = defineProps({ canManage: { type: Boolean, default: false } });
const canManage = ref(props.canManage);
const items = ref([]);
const keyword = ref('');
const page = ref(1);
const total = ref(0);
const pageSize = 20;
const loading = ref(false);
const error = ref('');
const saving = ref(false);
const dialog = ref({ visible: false, form: emptyForm() });

function emptyForm(item = {}) {
  return { id: item.id || null, code: item.code || '', name: item.name || '', version: item.version || '1.0.0', entry_url: item.entry_url || '', open_mode: item.open_mode || 'browser', allowed_domains_text: (item.allowed_domains || []).join(', '), icon_url: item.icon_url || '', description: item.description || '', permission_description: item.permission_description || '', sort: Number(item.sort || 100), status: item.status || 'enabled' };
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const data = await request(`/plugin/list?${new URLSearchParams({ keyword: keyword.value, page: page.value, page_size: pageSize })}`);
    items.value = data.items || [];
    total.value = Number(data.pagination?.total || 0);
    canManage.value = Boolean(data.can_manage);
  } catch (reason) {
    error.value = reason.message || '插件目录加载失败';
  } finally {
    loading.value = false;
  }
}

function search() {
  page.value = 1;
  return load();
}

function edit(item = {}) {
  dialog.value = { visible: true, form: emptyForm(item) };
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    const form = dialog.value.form;
    const domains = form.allowed_domains_text.split(',').map(value => value.trim()).filter(Boolean);
    if (!domains.length) domains.push(new URL(form.entry_url).hostname);
    await request('/plugin/save', { method: 'POST', body: JSON.stringify({ ...form, allowed_domains: domains }) });
    dialog.value.visible = false;
    await load();
  } catch (reason) { ElMessage.error(reason.message || '插件保存失败'); }
  finally { saving.value = false; }
}

async function remove(item) {
  if (!window.confirm(`确认删除插件“${item.name}”？`)) return;
  try { await request('/plugin/delete', { method: 'POST', body: JSON.stringify({ id: item.id }) }); await load(); }
  catch (reason) { ElMessage.error(reason.message || '插件删除失败'); }
}

async function open(item) {
  try {
    const url = new URL(item.entry_url);
    if (item.status === 'disabled' || url.protocol !== 'https:' || !(item.allowed_domains || []).includes(url.hostname.toLowerCase().replace(/\.$/, ''))) throw new Error('插件入口不在允许域名中或已停用');
    await openExternalLink({ url: item.entry_url, title: item.name, open_mode: item.open_mode || 'browser' }, undefined, current => { embeddedItem.value = current; });
  }
  catch (reason) { ElMessage.error(reason.message || '插件打开失败'); }
}

onMounted(load);
</script>

<style scoped>
.plugin-panel{display:flex;flex-direction:column;gap:18px;padding:22px;min-height:0;height:100%;overflow:auto}
.plugin-toolbar{display:flex;align-items:center;justify-content:space-between;gap:18px}
.plugin-toolbar h2{margin:0;font-size:20px}
.plugin-toolbar p{margin:5px 0 0;color:var(--muted);font-size:13px}
.plugin-search{display:flex;gap:8px;min-width:300px}
.plugin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  align-content: start;
  gap: 16px;
}
.plugin-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: space-between;
  gap: 12px;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.plugin-card-body { display: grid; gap: 8px; min-width: 0; }
.plugin-card-body header { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px; overflow-wrap: anywhere; }
.plugin-card-actions { grid-column: 1 / -1; display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.plugin-card-actions > .business-record-check { margin-inline-end: auto; }
.plugin-card-body header small,.plugin-permission{color:var(--muted);font-size:11px}
.plugin-card-body p{margin:0;color:var(--muted);font-size:13px;line-height:1.55}
.plugin-permission{line-height:1.45}
.plugin-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 20px;padding:20px;min-width:0}
.plugin-form label{display:grid;gap:6px;color:var(--muted);font-size:13px;min-width:0}
.plugin-form .wide{grid-column:1/-1}
@media(max-width:620px){.plugin-toolbar{display:grid}.plugin-search{min-width:0}}
@media(max-width:560px){.plugin-form{grid-template-columns:1fr}.plugin-form .wide{grid-column:auto}}
</style>
