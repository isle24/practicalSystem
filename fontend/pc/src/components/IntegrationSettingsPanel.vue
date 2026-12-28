<script setup>
import { ElCollapse, ElCollapseItem, ElForm, ElFormItem } from 'element-plus';
import { computed, onMounted, reactive, ref } from 'vue';
import { RefreshCw, Save } from '@lucide/vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { request } from '../api/client';

const groups = [
  { name: '教务网关', fields: [
    { key: 'education_origins', label: '允许的教务网关来源', type: 'list', help: '每行一个 HTTPS 来源，可含端口，不含接口路径。临时 HTTP 必须使用私有 IPv4 地址和端口，并由服务器为对应学校单独授权。留空会停止所有教务网关取数。' },
  ] },
  { name: '企业微信代理', fields: [
    { key: 'wechat_proxy_hosts', label: '允许的代理主机', type: 'list', help: '每行一个主机名。实际代理地址在本校企业微信设置中填写，留空会停用所有代理。' },
  ] },
  { name: '手机号绑定短信（本校）', school: true, fields: [
    { key: 'tpi_sms_account', label: 'TPI 调用账号', required: true, help: '填写一网通办分配的调用账号，最多 500 字节，不能含空白、英文句点或控制字符。' },
    { key: 'tpi_sms_secret', label: 'TPI 签名密钥', type: 'password', help: '首次启用时必填。留空保留已有密钥，最多 2048 字节，不能含空格或控制字符。清除后恢复使用共用验证码网关。' },
  ] },
  { name: '验证码短信', fields: [
    { key: 'sms_url', label: '验证码网关地址', type: 'url', help: '共用网关用于企业评价和未单独配置的手机号绑定。填写 HTTPS 地址，最多 500 字节。留空停用。锦城学院一网通办请在「手机号绑定短信（本校）」中配置。' },
    { key: 'sms_token', label: '验证码网关凭据', type: 'password' },
  ] },
  { name: '客户端发布', fields: [
    { key: 'desktop_repository', label: 'GitHub 仓库', required: true, help: '填写所有者/仓库名，最多 160 字节。用于获取客户端版本清单和安装包。' },
    { key: 'desktop_token', label: 'GitHub 只读凭据', type: 'password' },
    { key: 'desktop_mirror_url', label: '公共仓库下载镜像', type: 'url', help: '填写公共 HTTPS 443 地址，可含路径，最多 500 字节。留空后各校均从 GitHub 下载。' },
  ] },
  { name: '单点登录', fields: [
    { key: 'sso_issuers', label: '启用签发的学校域名', type: 'domains', help: '从主库登记的学校域名中选择。移除域名将停止该域名的单点登录签发。' },
  ] },
];

const form = reactive({});
const schoolName = ref('');
const issuers = reactive({});
const domains = ref({});
const selectedDomains = ref([]);
const ready = ref(false);
const busy = ref('');
const failure = ref('');
const saved = ref('');
const progress = ref('');
const domainOptions = computed(() => {
  const hosts = new Set([...Object.keys(domains.value), ...selectedDomains.value]);
  return Array.from(hosts, host => {
    const info = domains.value[host];
    const reason = info ? (info.available ? '' : '学校、数据库或域名授权已停用') : '该域名已取消登记';
    return { host, label: (info?.school ? info.school + ' · ' : '') + host + (reason ? '（' + reason + '）' : ''), reason };
  });
});

function isRequired(field) {
  return field.required === true || (field.key === 'tpi_sms_secret' && !form.tpi_sms_secret_configured);
}

function fill(fields, data) {
  for (const field of fields) {
    const key = field.key;
    if (field.type === 'list') form[key] = data[key].join('\n');
    else if (field.type === 'domains') {
      domains.value = data.school_domains;
      selectedDomains.value = Object.keys(data[key]);
      Object.assign(issuers, data[key]);
    } else if (field.type === 'password') {
      form[key] = '';
      form[key + '_configured'] = data[key + '_configured'];
      form['clear_' + key] = false;
    } else form[key] = data[key];
  }
}

async function load() {
  busy.value = '读取';
  failure.value = '';
  try {
    const data = await request('/config/integrations');
    schoolName.value = data.tpi_sms_school;
    for (const group of groups) fill(group.fields, data);
    ready.value = true;
  } catch (error) { failure.value = error.message; }
  finally { busy.value = ''; }
}

function selectDomains(hosts) {
  selectedDomains.value = hosts;
  for (const host of hosts) issuers[host] ||= 'https://' + host;
}

async function save(group) {
  busy.value = group.name;
  progress.value = group.name;
  failure.value = '';
  saved.value = '';
  try {
    const payload = {};
    for (const { key, type } of group.fields) {
      if (type === 'list') payload[key] = form[key].split(/[\s,]+/).filter(Boolean);
      else if (type === 'domains') {
        payload[key] = selectedDomains.value.map(host => {
          const url = new URL(issuers[host]);
          if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== host || url.pathname !== '/' || url.username || url.password || url.search || url.hash) {
            throw new Error('签发地址必须使用所选学校域名的 HTTPS 来源，可含端口。');
          }
          return issuers[host];
        });
      } else payload[key] = form[key];
      if (type === 'password') payload['clear_' + key] = form['clear_' + key];
    }
    const { csrf_token } = await request('/config/integrations');
    const data = await request('/config/integrations', {
      method: 'POST', headers: { 'X-CSRF-Token': csrf_token }, body: JSON.stringify(payload),
    });
    fill(group.fields, data);
    saved.value = group.school
      ? (data.tpi_sms_secret_configured ? '本校手机号绑定短信设置已保存。请在个人设置中获取验证码。' : '已清除本校签名密钥，将使用共用验证码网关。')
      : group.name + '设置已保存';
  } catch (error) { failure.value = error.message; }
  finally { busy.value = ''; }
}

onMounted(load);
</script>

<template>
  <section class="integration-settings" aria-label="平台集成">
    <h3>平台集成</h3>
    <p>由超级管理员维护。标注「本校」的设置仅在当前学校生效，其余设置由同一主库的学校共用。</p>
    <p v-if="!ready && busy" role="status">正在读取平台设置</p>
    <el-collapse v-if="ready">
      <el-collapse-item v-for="group in groups" :key="group.name" :name="group.name" :title="group.name">
        <el-form class="integration-form" label-position="top" :disabled="Boolean(busy)" @submit.prevent="save(group)">
          <p v-if="group.school">{{ schoolName }} · 仅用于个人手机号绑定。通过锦城学院一网通办的互亿短信渠道发送 6 位验证码，有效期 5 分钟。企业评价和审批通知沿用原设置。</p>
          <template v-for="field in group.fields" :key="field.key">
            <el-form-item :for="field.key">
              <template #label>
                <FormFieldLabel :required="isRequired(field)" :help="field.help || '最多 2048 字节，不能含空格或控制字符。留空保留当前凭据。'">{{ field.label }}</FormFieldLabel>
              </template>
              <el-input v-if="field.type === 'list'" :id="field.key" v-model="form[field.key]" type="textarea" :rows="3" autocapitalize="off" :spellcheck="false" />
              <el-select v-else-if="field.type === 'domains'" :id="field.key" :model-value="selectedDomains" multiple filterable clearable
                placeholder="选择学校域名" @change="selectDomains">
                <el-option v-for="domain in domainOptions" :key="domain.host" :label="domain.label" :value="domain.host" :disabled="Boolean(domain.reason)" />
              </el-select>
              <el-input v-else :id="field.key" v-model="form[field.key]" :type="field.type || 'text'" :required="isRequired(field)"
                :disabled="field.type === 'password' && form['clear_' + field.key]" :autocomplete="field.type === 'password' ? 'new-password' : 'off'"
                :maxlength="field.type === 'password' ? 2048 : field.key === 'desktop_repository' ? 160 : 500"
                :placeholder="field.type === 'password' ? (form[field.key + '_configured'] ? '已配置' : '尚未配置') : ''" />
            </el-form-item>
            <el-checkbox v-if="field.type === 'password' && form[field.key + '_configured']" v-model="form['clear_' + field.key]">清除现有凭据</el-checkbox>
            <template v-if="field.type === 'domains'">
              <el-form-item v-for="host in selectedDomains" :key="host" :for="'issuer-' + host">
                <template #label>
                  <FormFieldLabel required help="可填写自定义 HTTPS 端口，签发地址须与所选学校域名一致。">{{ host }} 签发地址</FormFieldLabel>
                </template>
                <el-input :id="'issuer-' + host" v-model.trim="issuers[host]" type="url" required :readonly="!domains[host]?.available" autocomplete="off" />
                <el-button v-if="!domains[host]?.available" type="danger" plain @click="selectDomains(selectedDomains.filter(value => value !== host))">移除失效域名</el-button>
              </el-form-item>
            </template>
          </template>
          <div class="integration-actions">
            <el-button type="primary" native-type="submit" :icon="Save" :loading="busy === group.name">保存{{ group.name }}设置</el-button>
          </div>
          <el-alert v-if="failure && progress === group.name" :title="failure" type="error" :closable="false" />
          <el-alert v-if="saved && progress === group.name" :title="saved" type="success" :closable="false" />
        </el-form>
      </el-collapse-item>
    </el-collapse>
    <div v-else-if="failure">
      <el-alert :title="failure" type="error" :closable="false" />
      <el-button class="integration-retry" :icon="RefreshCw" @click="load">重新读取</el-button>
    </div>
  </section>
</template>

<style scoped>
.integration-settings { padding: 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
h3 { margin: 0; font-size: 15px; }
p { color: var(--muted); font-size: 13px; line-height: 1.6; }
.integration-settings :deep(.el-collapse) {
  --el-collapse-border-color: var(--line);
  --el-collapse-header-bg-color: var(--surface);
  --el-collapse-header-text-color: var(--text);
  --el-collapse-content-bg-color: var(--surface);
  --el-collapse-content-text-color: var(--text);
}
.integration-form { max-width: 640px; }
.integration-form :deep(.el-form-item__label) { height: auto; line-height: 1.5; white-space: normal; }
.integration-form :deep(.el-form-item__content) { gap: 8px; }
.integration-actions { display: flex; margin-top: 8px; }
.integration-form :deep(.el-alert), .integration-retry { margin-top: 12px; }
</style>
