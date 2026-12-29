<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { ElForm, ElFormItem, ElMessageBox } from 'element-plus';
import { List, Plus, RefreshCw, X } from '@lucide/vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { workflowEntityLabels as labels } from '../../../shared/workflowPresentation';
import { request } from '../api/client';
import WorkflowAccountSelect from './RemoteAccountSelect.vue';
import WorkflowCanvas from './WorkflowCanvas.vue';
import { END, MAX_STEPS, START, arrangeWorkflowNodes, connectionIssue, inspectWorkflowGraph, loadWorkflowGraph, makeStep } from './workflowGraph';

const props = defineProps({ sessionKey: { type: [String, Number], default: '' } });
const loading = ref(false);
const ready = ref(false);
const message = ref('');
const messageType = ref('info');
const definitions = ref([]);
const selectedVersion = ref(null);
const selectedId = ref('');
const baseline = ref('');
const showVersions = ref(false);
const versionFilter = ref('');
const canvas = ref(null);
const inspector = ref(null);
const canvasRevision = ref(0);
const candidateIssue = ref(null);
const options = reactive({ entity_types: [], roles: [], departments: [], role_departments: null });
const form = reactive({ entity_type: '', dep_id: 0, name: '' });
const graph = ref(loadWorkflowGraph([{}]));
const accountCheck = reactive({ pending: false, error: '', accounts: {} });
const defaultNames = {
  internship_plan: '实习计划审批', lab_plan: '实验教学计划审批', training_plan: '实训教学计划审批',
  base_change: '基地资料变更审批', base_withdrawal: '基地申报撤销审批',
  base_application: '基地申报审批', base_expense: '基地建设费用审批', practice_expense_plan: '实践经费使用计划审批', social_practice_plan: '社会实践计划审批',
  social_practice_implementation: '社会实践实施审批',
};
const channels = [{ value: 'internal', label: '站内消息' }, { value: 'wechat', label: '企业微信' }, { value: 'sms', label: '短信' }];
const controllers = new Set();
let alive = true;
let epoch = 0;
let accountRevision = 0;

const current = value => alive && value === epoch;
const steps = computed(() => graph.value.nodes.filter(node => node.id !== START && node.id !== END));
const topology = computed(() => inspectWorkflowGraph(graph.value.nodes, graph.value.edges));
const selectedNode = computed(() => steps.value.find(node => node.id === selectedId.value));
const isBaseAction = computed(() => ['base_change', 'base_withdrawal'].includes(form.entity_type));
const roleChoices = computed(() => {
  const selector = selectedNode.value?.selector;
  if (selector?.type !== 'role') return [];
  return options.roles.map(role => {
    const id = Number(role.id);
    const issue = roleScopeIssue(id, selector);
    return { id, label: issue ? `${role.name}（${issue}）` : role.name, disabled: Boolean(issue) };
  });
});
const draftSignature = computed(() => JSON.stringify([form.entity_type, form.dep_id, form.name, graph.value]));
const dirty = computed(() => ready.value && draftSignature.value !== baseline.value);
const filteredDefinitions = computed(() => {
  const filter = versionFilter.value.trim().toLowerCase();
  return definitions.value.filter(item => `${item.name} ${labels[item.entity_type] || item.entity_type} ${departmentName(item.dep_id)}`.toLowerCase().includes(filter));
});
const accountIds = computed(() => [...new Set(steps.value.filter(node => node.selector.type === 'accounts').flatMap(node => node.selector.account_ids))].sort((a, b) => a - b));
const versionState = computed(() => {
  const version = selectedVersion.value;
  if (!version) return '待保存';
  if (dirty.value) return '版本 ' + version.version + ' · 未保存';
  return `版本 ${version.version} · ${version.published ? '已发布' : '待发布'}`;
});

function notificationChannels(node) {
  const selected = node.notification.channels;
  return node.kind === 'review' ? [...new Set(['internal', 'wechat', ...selected])] : selected;
}

function payload(orderedSteps) {
  return {
    entity_type: form.entity_type,
    dep_id: form.dep_id,
    name: form.name.trim(),
    nodes: orderedSteps.map(({ id, ...node }) => ({
      ...node,
      name: node.name.trim(),
      notification: { ...node.notification, channels: notificationChannels(node), template: node.notification.template.trim() },
    })),
    layout: { start: graph.value.nodes[0].position, end: graph.value.nodes.at(-1).position },
  };
}

function departmentName(id) {
  if (Number(id) === 0) return '学校默认';
  return options.departments.find(item => Number(item.dep_id) === Number(id))?.dep_name || '学院已不可用';
}

function availableDepartment(id) {
  return options.departments.some(item => Number(item.dep_id) === Number(id));
}

function availableRole(id) {
  return options.roles.some(item => Number(item.id) === Number(id));
}

function roleScopeIssue(roleId, selector) {
  if (!options.role_departments) return '';
  const available = options.role_departments[roleId] || [];
  if (selector.department === 'school') return available.length ? '' : '全校无有效人员';
  const depId = selector.department === 'fixed' ? selector.dep_id : form.dep_id;
  if (depId) return available.includes(depId) ? '' : `${departmentName(depId)}无有效人员`;
  if (selector.department === 'fixed') return '';
  if (isBaseAction.value) return available.length ? '' : '尚未配置学院审批人';
  if (!options.departments.length) return '没有有效学院';
  const missing = options.departments.find(department => !available.includes(Number(department.dep_id)));
  return missing ? `${missing.dep_name}无有效人员` : '';
}

function notify(text, type = 'warning') {
  message.value = text;
  messageType.value = type;
}

function replaceGraph(nodes, layout) {
  graph.value = loadWorkflowGraph(nodes, layout);
  selectedId.value = '';
  candidateIssue.value = null;
  canvasRevision.value++;
}

function resetDefinition() {
  const type = options.entity_types.includes('base_expense') ? 'base_expense' : options.entity_types[0] || '';
  Object.assign(form, { entity_type: type, dep_id: 0, name: defaultNames[type] || '' });
  replaceGraph([{}]);
  selectedVersion.value = null;
  baseline.value = draftSignature.value;
  message.value = '';
}

async function discardChanges() {
  if (!dirty.value) return true;
  try {
    await ElMessageBox.confirm('当前修改尚未保存为版本，继续将放弃这些修改。', '离开当前流程', {
      confirmButtonText: '放弃修改并继续', cancelButtonText: '继续编辑', type: 'warning',
    });
    return true;
  } catch { return false; }
}

async function newDefinition() {
  const expected = epoch;
  if (!loading.value && await discardChanges() && current(expected) && !loading.value) {
    resetDefinition();
    showVersions.value = false;
  }
}

async function useImplementationTemplate() {
  const expected = epoch;
  if (selectedVersion.value || dirty.value) {
    try {
      await ElMessageBox.confirm('载入后会替换编辑器内的节点。已经保存的版本保留。', '载入实施审批参考流程', {
        confirmButtonText: '载入', cancelButtonText: '取消',
      });
    } catch { return; }
  }
  if (!current(expected) || loading.value || form.entity_type !== 'social_practice_implementation') return;
  replaceGraph(['学院教务', '学院院长', '教务处审批', '教务处领导', '抄送'].map((name, index) => ({
    name, kind: index === 4 ? 'cc' : 'review', selector: { type: index < 2 ? 'role' : 'accounts', department: 'entity' },
  })));
  notify('请为参考流程各节点指定本校角色或人员。', 'info');
}

async function useBaseActionTemplate() {
  const expected = epoch;
  if (selectedVersion.value || steps.value.length !== 1 || steps.value[0].selector.account_ids.length || steps.value[0].selector.role_id) {
    try {
      await ElMessageBox.confirm('载入后会替换编辑器内的节点。已经保存的版本保留。', '载入基地审批流程', {
        confirmButtonText: '载入', cancelButtonText: '取消',
      });
    } catch { return; }
  }
  if (!current(expected) || loading.value || !isBaseAction.value) return;
  const role = options.roles.find(item => item.role_type === 'college_admin');
  replaceGraph([
    { name: '学院审批', selector: { type: 'role', role_id: role?.id, department: 'entity' }, notification: { enabled: true } },
    { name: '教务处终审', selector: { type: 'accounts' }, notification: { enabled: true } },
  ]);
  notify('请选择本业务的教务处终审人员。提交时将核对所属学院是否已配置学院管理员。', 'info');
}

function changeEntityType() {
  if (isBaseAction.value && !selectedVersion.value && steps.value.length === 1 && steps.value[0].name === '人工审批'
    && !steps.value[0].selector.account_ids.length && !steps.value[0].selector.role_id) useBaseActionTemplate();
  if (Object.values(defaultNames).includes(form.name) || !form.name.trim()) form.name = defaultNames[form.entity_type] || '';
}

async function scopedRequest(path, init = {}, expected = epoch) {
  const controller = new AbortController();
  controllers.add(controller);
  try { return await request(path, { ...init, signal: controller.signal, isCurrent: () => current(expected) }); }
  finally { controllers.delete(controller); }
}

async function run(action, orderedSteps = []) {
  if (loading.value) return;
  const expected = epoch;
  loading.value = true;
  message.value = '';
  try { await action(expected); }
  catch (error) {
    if (!current(expected)) return;
    const details = error.payload?.data;
    const node = orderedSteps[Number(details?.node_position) - 1];
    let text = error.message || '工作流操作失败，请重试';
    if (node) {
      if (details.department_id) text += `（${departmentName(details.department_id)}）`;
      candidateIssue.value = { id: node.id, text, scope: assignmentScope(node) };
      revealNode(node.id);
    }
    notify(text, 'error');
  } finally {
    if (current(expected)) loading.value = false;
  }
}

async function readOptions(expected) {
  const [metadata, listing] = await Promise.all([
    scopedRequest('/workflow/options?include_accounts=0&include_role_departments=1', {}, expected),
    scopedRequest('/workflow/definitions', {}, expected),
  ]);
  if (!current(expected)) return;
  Object.assign(options, {
    entity_types: metadata.entity_types || [], roles: metadata.roles || [], departments: metadata.departments || [],
    role_departments: metadata.role_departments || null,
  });
  definitions.value = listing.items || [];
}

async function initialize() {
  await run(async expected => {
    await readOptions(expected);
    if (!current(expected)) return;
    resetDefinition();
    ready.value = true;
  });
}

async function refresh() {
  if (!ready.value) return initialize();
  await run(async expected => {
    await readOptions(expected);
    if (!current(expected)) return;
    if (selectedVersion.value) {
      selectedVersion.value.published = definitions.value.some(item => Number(item.current_version_id) === Number(selectedVersion.value.id));
    }
    candidateIssue.value = null;
    await validateAccounts();
  });
}

async function refreshVersions(expected, fallback) {
  try {
    const data = await scopedRequest('/workflow/definitions', {}, expected);
    if (current(expected)) definitions.value = data.items || [];
  } catch {
    if (current(expected)) notify(fallback);
  }
}

async function loadVersion(definition, versionId) {
  const expected = epoch;
  if (loading.value || !await discardChanges() || !current(expected)) return;
  await run(async scope => {
    const data = await scopedRequest(`/workflow/definition?version_id=${Number(versionId)}`, {}, scope);
    if (!current(scope)) return;
    Object.assign(form, { entity_type: definition.entity_type, dep_id: Number(definition.dep_id), name: data.version.name });
    replaceGraph(data.nodes || [], data.layout);
    selectedVersion.value = { ...data.version, published: Number(definition.current_version_id) === Number(versionId) };
    baseline.value = draftSignature.value;
    showVersions.value = false;
  });
}

function nodeIssue(node) {
  if (!node.name.trim()) return '请填写节点名称';
  if (node.notification.enabled && (!notificationChannels(node).length || !/^[a-zA-Z0-9_.:-]{1,120}$/.test(node.notification.template.trim()))) {
    return '请配置通知渠道及有效模板代码';
  }
  if (node.selector.type === 'role') {
    if (node.selector.department === 'fixed' && !availableDepartment(node.selector.dep_id)) return '请指定有效学院';
    if (!availableRole(node.selector.role_id)) return '请选择有效角色';
    return roleScopeIssue(node.selector.role_id, node.selector);
  }
  if (!node.selector.account_ids.length) return node.kind === 'cc' ? '请至少选择一名有效抄送人' : '请至少选择一名有效审批人';
  if (accountCheck.pending) return '';
  if (accountCheck.error) return '账号校验失败，请刷新后重试';
  if (node.selector.account_ids.some(id => !accountCheck.accounts[id])) return '含已停用或不可用账号，请移除后重选';
  return '';
}

function assignmentScope(node) {
  return JSON.stringify([form.entity_type, form.dep_id, node.kind, node.selector]);
}

const nodeIssues = computed(() => {
  const issues = Object.fromEntries(topology.value.issues);
  const candidate = candidateIssue.value;
  for (const node of steps.value) {
    const issue = candidate?.id === node.id && candidate.scope === assignmentScope(node) ? candidate.text : nodeIssue(node);
    if (issue) issues[node.id] = issue;
  }
  return issues;
});

const issueIds = computed(() => Object.keys(nodeIssues.value));
const canPublish = computed(() => selectedVersion.value && !selectedVersion.value.published && !dirty.value && !accountCheck.pending);

async function revealNode(id) {
  selectedId.value = id;
  await nextTick();
  canvas.value?.focusNode(id, inspector.value?.offsetWidth || 0);
}

function validateDraft() {
  if (!options.entity_types.includes(form.entity_type)) { notify('请选择有效的适用业务'); return false; }
  if (form.dep_id && !availableDepartment(form.dep_id)) { notify('适用学院已不可用，请重新选择'); return false; }
  if (!form.name.trim()) { notify('请填写流程名称'); return false; }
  if (!steps.value.some(node => node.kind === 'review')) {
    notify('请从组件面板添加至少一个人工审批节点');
    revealNode(steps.value[0]?.id || START);
    return false;
  }
  const { issues, orderedSteps } = topology.value;
  if (issues.size) {
    const id = steps.value.find(node => issues.has(node.id))?.id || issues.keys().next().value;
    const name = graph.value.nodes.find(node => node.id === id).name;
    notify(`请将所有节点连成一条从开始到结束的路径。${name || '未命名节点'}：${issues.get(id)}`);
    revealNode(id);
    return false;
  }
  if (isBaseAction.value) {
    const reviews = orderedSteps.filter(node => node.kind === 'review');
    const first = reviews[0];
    const last = reviews.at(-1);
    if (first === last || first.selector.type !== 'role' || first.selector.department !== 'entity' ||
      !options.roles.some(role => Number(role.id) === Number(first.selector.role_id) && role.role_type === 'college_admin')) {
      notify('首个审批节点请选择申报所属学院的学院管理员，并保留教务处终审');
      revealNode(first.id);
      return false;
    }
    if (last.selector.type !== 'accounts') {
      notify('教务处终审须指定人员');
      revealNode(last.id);
      return false;
    }
  }
  for (const node of orderedSteps) {
    const issue = nodeIssue(node);
    if (issue) {
      notify(`${node.name || '未命名节点'}：${issue}`);
      revealNode(node.id);
      return false;
    }
  }
  if (accountCheck.pending) { notify('正在校验所选账号，请稍候'); return false; }
  return true;
}

async function save() {
  if (!validateDraft()) return;
  const orderedSteps = topology.value.orderedSteps;
  await run(async expected => {
    const data = await scopedRequest('/workflow/save', { method: 'POST', body: JSON.stringify(payload(orderedSteps)) }, expected);
    if (!current(expected)) return;
    graph.value = loadWorkflowGraph(data.nodes, data.layout, orderedSteps.map(node => node.id));
    candidateIssue.value = null;
    selectedVersion.value = { id: data.version_id, version: data.version, published: false };
    baseline.value = draftSignature.value;
    notify(`版本 ${data.version} 已保存，发布后用于新提交的申请。`, 'success');
    await refreshVersions(expected, `版本 ${data.version} 已保存，版本列表读取失败，请刷新。`);
  }, orderedSteps);
}

async function publish() {
  if (!validateDraft()) return;
  if (!selectedVersion.value || dirty.value) { notify('请先保存为新版本，再发布'); return; }
  await run(async expected => {
    await scopedRequest('/workflow/publish', { method: 'POST', body: JSON.stringify({ version_id: selectedVersion.value.id }) }, expected);
    if (!current(expected)) return;
    candidateIssue.value = null;
    selectedVersion.value.published = true;
    notify('版本已发布。新提交的申请使用此流程，进行中的申请继续按原版本办理。', 'success');
    await refreshVersions(expected, '版本已发布，版本列表读取失败，请刷新。');
  }, topology.value.orderedSteps);
}

function addNode({ kind, position }) {
  if (loading.value || steps.value.length >= MAX_STEPS) return;
  const node = makeStep({ kind, position });
  graph.value.nodes.splice(graph.value.nodes.length - 1, 0, node);
  selectedId.value = node.id;
}

function moveNode({ id, position }) {
  const node = graph.value.nodes.find(item => item.id === id);
  node.position = position;
}

function removeNode(id) {
  if (loading.value || id === START || id === END) return;
  graph.value.nodes = graph.value.nodes.filter(node => node.id !== id);
  graph.value.edges = graph.value.edges.filter(edge => edge.from !== id && edge.to !== id);
  if (selectedId.value === id) selectedId.value = '';
}

function connect(edge) {
  const issue = connectionIssue(graph.value.edges, edge.from, edge.to);
  if (issue) { notify(issue); return; }
  graph.value.edges.push(edge);
  message.value = '';
}

function removeEdge({ from, to }) {
  graph.value.edges = graph.value.edges.filter(edge => edge.from !== from || edge.to !== to);
}

function arrange() {
  const positions = arrangeWorkflowNodes(graph.value.nodes, graph.value.edges);
  for (const node of graph.value.nodes) node.position = positions.get(node.id);
}

function changeKind() {
  if (selectedNode.value.kind === 'cc') {
    selectedNode.value.signature_required = false;
    selectedNode.value.mode = 'any';
  }
}

function changeSelector() {
  const node = selectedNode.value;
  node.selector = { type: node.selector.type, account_ids: [], role_id: 0, department: 'entity', dep_id: 0 };
}

function changeDepartmentScope() {
  const selector = selectedNode.value.selector;
  if (selector.department !== 'fixed') selector.dep_id = 0;
  clearUnusableRole(selector);
}

function clearUnusableRole(selector) {
  if (selector.role_id && roleScopeIssue(selector.role_id, selector)) selector.role_id = 0;
}

function changeApplicableDepartment() {
  for (const { selector } of steps.value) {
    if (selector.type === 'role' && selector.department === 'entity') clearUnusableRole(selector);
  }
}

async function validateAccounts() {
  const expected = epoch;
  const revision = ++accountRevision;
  const ids = accountIds.value;
  accountCheck.pending = ids.length > 0;
  accountCheck.error = '';
  if (!ids.length) { accountCheck.accounts = {}; return; }
  const accounts = {};
  try {
    for (let index = 0; index < ids.length; index += 100) {
      const query = new URLSearchParams({ ids: ids.slice(index, index + 100).join(',') });
      const data = await scopedRequest(`/workflow/accounts?${query}`, {}, expected);
      if (!current(expected) || revision !== accountRevision) return;
      for (const account of data.items || []) accounts[account.id] = account;
    }
    accountCheck.accounts = accounts;
  } catch (error) {
    if (current(expected) && revision === accountRevision) accountCheck.error = error.message || '账号校验失败';
  } finally {
    if (current(expected) && revision === accountRevision) accountCheck.pending = false;
  }
}

watch(() => accountIds.value.join(','), validateAccounts, { flush: 'sync' });
watch(draftSignature, () => {
  if (!loading.value && ['warning', 'error'].includes(messageType.value)) message.value = '';
});

watch(() => props.sessionKey, () => {
  epoch++;
  accountRevision++;
  controllers.forEach(controller => controller.abort());
  controllers.clear();
  loading.value = false;
  ready.value = false;
  message.value = '';
  definitions.value = [];
  selectedVersion.value = null;
  selectedId.value = '';
  candidateIssue.value = null;
  baseline.value = '';
  showVersions.value = false;
  versionFilter.value = '';
  Object.assign(options, { entity_types: [], roles: [], departments: [], role_departments: null });
  Object.assign(form, { entity_type: '', dep_id: 0, name: '' });
  replaceGraph([{}]);
  Object.assign(accountCheck, { pending: false, error: '', accounts: {} });
  initialize();
}, { immediate: true, flush: 'sync' });

onBeforeUnmount(() => {
  alive = false;
  epoch++;
  controllers.forEach(controller => controller.abort());
  controllers.clear();
});
</script>

<template>
  <section class="workflow-settings" :aria-busy="loading">
    <header class="workflow-toolbar">
      <div class="workflow-nav">
        <h2>流程设计</h2>
        <button class="workflow-icon" :class="{ active: showVersions }" type="button" title="流程版本" aria-label="流程版本" :aria-expanded="showVersions" :disabled="!ready" @click="showVersions = !showVersions"><List :size="16" /></button>
        <button class="workflow-icon" type="button" title="新建流程" aria-label="新建流程" :disabled="loading || !ready" @click="newDefinition"><Plus :size="16" /></button>
        <button class="workflow-icon" type="button" title="刷新" aria-label="刷新" :disabled="loading" @click="refresh"><RefreshCw :size="15" /></button>
      </div>
      <el-form class="workflow-basics" label-position="top" size="small" :disabled="loading || !ready" @submit.prevent>
        <el-form-item>
          <template #label><FormFieldLabel :required="true">流程名称</FormFieldLabel></template>
          <el-input v-model="form.name" maxlength="180" placeholder="输入流程名称" />
        </el-form-item>
        <el-form-item>
          <template #label><FormFieldLabel :required="true">适用业务</FormFieldLabel></template>
          <el-select v-model="form.entity_type" popper-class="workflow-dark-popper" @change="changeEntityType">
            <el-option v-for="type in options.entity_types" :key="type" :value="type" :label="labels[type] || type" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <template #label><FormFieldLabel :required="false">适用学院</FormFieldLabel></template>
          <el-select v-model="form.dep_id" popper-class="workflow-dark-popper" filterable @change="changeApplicableDepartment">
            <el-option :value="0" label="学校默认" />
            <el-option v-if="form.dep_id && !availableDepartment(form.dep_id)" :value="form.dep_id" label="原学院已不可用，请重新选择" disabled />
            <el-option v-for="department in options.departments" :key="department.dep_id" :value="Number(department.dep_id)" :label="department.dep_name" />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="workflow-version-actions">
        <div class="workflow-version-state">
          <span class="workflow-version-tag" :class="{ published: selectedVersion?.published && !dirty }">{{ versionState }}</span>
          <small v-if="accountCheck.pending">正在核对办理人</small>
          <button v-else-if="ready && issueIds.length" type="button" class="workflow-issue-link" :disabled="loading"
            :title="nodeIssues[issueIds[0]]" @click="revealNode(issueIds[0])">{{ issueIds.length }} 处待处理 · 定位</button>
          <small v-else-if="dirty || !selectedVersion">保存后可发布</small>
        </div>
        <el-button size="small" :type="!selectedVersion || dirty ? 'primary' : 'default'" :disabled="loading || !ready || accountCheck.pending || (!!selectedVersion && !dirty)" @click="save">保存为新版本</el-button>
        <el-button size="small" :type="canPublish ? 'primary' : 'default'" :disabled="loading || !ready || !canPublish" @click="publish">发布版本</el-button>
      </div>
    </header>

    <div v-if="message" class="workflow-feedback" :class="`is-${messageType}`" role="status">
      <span>{{ message }}</span>
      <button class="workflow-icon" type="button" title="关闭提示" aria-label="关闭提示" @click="message = ''"><X :size="15" /></button>
    </div>

    <div v-loading="loading" class="workflow-workspace" element-loading-background="rgba(16, 23, 33, .62)">
      <WorkflowCanvas
        v-if="ready" :key="canvasRevision" ref="canvas"
        :nodes="graph.nodes" :edges="graph.edges" :selected-id="selectedId" :roles="options.roles" :issues="nodeIssues"
        :accounts="accountCheck.accounts" :disabled="loading" :add-disabled="loading || steps.length >= MAX_STEPS"
        @select="selectedId = $event" @add="addNode" @move="moveNode" @connect="connect" @remove-edge="removeEdge" @remove-node="removeNode" @arrange="arrange"
      >
        <template #palette-actions>
          <button v-if="isBaseAction" class="workflow-template" type="button" :disabled="loading" @click="useBaseActionTemplate">载入学院审批和教务处终审</button>
          <button v-if="form.entity_type === 'social_practice_implementation'" class="workflow-template" type="button" :disabled="loading" @click="useImplementationTemplate">载入实施审批参考流程</button>
        </template>
      </WorkflowCanvas>

      <Transition name="workflow-inspector">
        <aside v-if="selectedNode" ref="inspector" class="workflow-drawer workflow-properties" aria-label="节点属性">
          <header class="workflow-drawer-heading">
            <h3>节点属性</h3>
            <button class="workflow-icon" type="button" title="关闭节点属性" aria-label="关闭节点属性" @click="selectedId = ''"><X :size="16" /></button>
          </header>
          <div class="workflow-properties-scroll">
            <p v-if="nodeIssues[selectedNode.id]" class="workflow-property-warning" role="status">{{ nodeIssues[selectedNode.id] }}</p>
            <el-form :key="selectedNode.id" label-position="top" :disabled="loading" class="workflow-node-form" @submit.prevent>
              <el-form-item class="full-row">
                <template #label><FormFieldLabel :required="true">节点名称</FormFieldLabel></template>
                <el-input v-model="selectedNode.name" maxlength="120" />
              </el-form-item>
              <el-form-item>
                <template #label><FormFieldLabel :required="false">节点类型</FormFieldLabel></template>
                <el-select v-model="selectedNode.kind" popper-class="workflow-dark-popper" @change="changeKind">
                  <el-option value="review" label="人工审批" /><el-option value="cc" label="自动抄送" />
                </el-select>
              </el-form-item>
              <el-form-item v-if="selectedNode.kind === 'review'">
                <template #label><FormFieldLabel :required="false">通过规则</FormFieldLabel></template>
                <el-select v-model="selectedNode.mode" popper-class="workflow-dark-popper">
                  <el-option value="any" label="或签" /><el-option value="all" label="会签" />
                </el-select>
              </el-form-item>
              <el-form-item class="full-row">
                <template #label><FormFieldLabel :required="false">人员选择方式</FormFieldLabel></template>
                <el-select v-model="selectedNode.selector.type" popper-class="workflow-dark-popper" @change="changeSelector">
                  <el-option value="accounts" label="指定账号" /><el-option value="role" label="按角色" />
                </el-select>
              </el-form-item>
              <el-form-item v-if="selectedNode.selector.type === 'accounts'" class="full-row">
                <template #label><FormFieldLabel :required="true" help="可按姓名或登录账号搜索，失效账号须移除">{{ selectedNode.kind === 'cc' ? '抄送人' : '审批人' }}</FormFieldLabel></template>
                <WorkflowAccountSelect v-model="selectedNode.selector.account_ids" :disabled="loading" popper-class="workflow-dark-popper" />
              </el-form-item>
              <template v-else>
                <el-form-item class="full-row">
                  <template #label><FormFieldLabel :required="false">学院范围</FormFieldLabel></template>
                  <el-select v-model="selectedNode.selector.department" popper-class="workflow-dark-popper" @change="changeDepartmentScope">
                    <el-option value="entity" label="申请所属学院" /><el-option value="fixed" label="指定学院" /><el-option value="school" label="全校" />
                  </el-select>
                </el-form-item>
                <el-form-item v-if="selectedNode.selector.department === 'fixed'" class="full-row">
                  <template #label><FormFieldLabel :required="true">指定学院</FormFieldLabel></template>
                  <el-select v-model="selectedNode.selector.dep_id" :empty-values="[0, undefined, null]" placeholder="请选择学院" popper-class="workflow-dark-popper" filterable @change="clearUnusableRole(selectedNode.selector)">
                    <el-option v-if="selectedNode.selector.dep_id && !availableDepartment(selectedNode.selector.dep_id)" :value="selectedNode.selector.dep_id" label="原学院已不可用，请重新选择" disabled />
                    <el-option v-for="department in options.departments" :key="department.dep_id" :value="Number(department.dep_id)" :label="department.dep_name" />
                  </el-select>
                </el-form-item>
                <el-form-item class="full-row">
                  <template #label><FormFieldLabel :required="true" help="所选学院范围内须有该角色的有效账号">角色</FormFieldLabel></template>
                  <el-select
                    v-model="selectedNode.selector.role_id" :empty-values="[0, undefined, null]" placeholder="请选择角色" popper-class="workflow-dark-popper" filterable
                    :disabled="selectedNode.selector.department === 'fixed' && !availableDepartment(selectedNode.selector.dep_id)"
                  >
                    <el-option v-if="selectedNode.selector.role_id && !availableRole(selectedNode.selector.role_id)" :value="selectedNode.selector.role_id" label="原角色已不可用，请重新选择" disabled />
                    <el-option v-for="role in roleChoices" :key="role.id" :value="role.id" :label="role.label" :disabled="role.disabled" />
                  </el-select>
                </el-form-item>
              </template>
              <el-form-item v-if="selectedNode.kind === 'review'">
                <template #label><FormFieldLabel :required="false">电子签名</FormFieldLabel></template>
                <el-switch v-model="selectedNode.signature_required" aria-label="审批时必须签名" />
              </el-form-item>
              <el-form-item class="full-row">
                <template #label>
                  <FormFieldLabel v-if="selectedNode.kind === 'review'" :required="false" help="审批待办默认发送站内消息和企业微信，按学校及个人通知设置投递。开启后可指定模板或加发短信。">自定义待办通知</FormFieldLabel>
                  <FormFieldLabel v-else :required="false">阶段通知</FormFieldLabel>
                </template>
                <el-switch v-model="selectedNode.notification.enabled" :aria-label="selectedNode.kind === 'review' ? '自定义待办通知' : '到达节点时发送阶段通知'" />
              </el-form-item>
              <template v-if="selectedNode.notification.enabled">
                <el-form-item class="full-row">
                  <template #label><FormFieldLabel :required="true">消息渠道</FormFieldLabel></template>
                  <el-checkbox-group :model-value="notificationChannels(selectedNode)"
                    @update:model-value="selectedNode.notification.channels = $event">
                    <el-checkbox v-for="channel in channels" :key="channel.value" :value="channel.value" :disabled="selectedNode.kind === 'review' && channel.value !== 'sms'">{{ channel.label }}</el-checkbox>
                  </el-checkbox-group>
                </el-form-item>
                <el-form-item class="full-row">
                  <template #label><FormFieldLabel :required="true" help="最多 120 字符，可用字母、数字及 _ . : -">消息模板代码</FormFieldLabel></template>
                  <el-input v-model="selectedNode.notification.template" maxlength="120" />
                </el-form-item>
              </template>
            </el-form>
          </div>
        </aside>
      </Transition>

      <aside v-if="showVersions" class="workflow-drawer workflow-versions" aria-label="流程及版本">
        <header class="workflow-drawer-heading">
          <h3>流程版本</h3>
          <button class="workflow-icon" type="button" title="关闭流程版本" aria-label="关闭流程版本" @click="showVersions = false"><X :size="16" /></button>
        </header>
        <div class="workflow-version-search"><el-input v-model="versionFilter" placeholder="搜索流程或学院" clearable aria-label="搜索流程或学院" /></div>
        <div class="workflow-versions-scroll">
          <article v-for="definition in filteredDefinitions" :key="definition.id">
            <strong>{{ definition.name }}</strong>
            <small>{{ labels[definition.entity_type] || definition.entity_type }} · {{ departmentName(definition.dep_id) }}</small>
            <button
              v-for="version in definition.versions" :key="version.id" type="button" class="workflow-version-button"
              :aria-current="Number(selectedVersion?.id) === Number(version.id) ? 'true' : undefined" :disabled="loading"
              @click="loadVersion(definition, version.id)"
            >
              <span>版本 {{ version.version }}</span>
              <small>{{ Number(definition.current_version_id) === Number(version.id) ? '已发布' : '历史 / 草稿' }}</small>
            </button>
          </article>
          <p v-if="!filteredDefinitions.length" class="workflow-empty">{{ definitions.length ? '没有匹配的流程' : '尚无流程版本，可在画布配置后保存。' }}</p>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.workflow-settings, :global(.workflow-dark-popper) {
  --flow-ground: #101721;
  --flow-header: #17212e;
  --flow-card: #1d2a3a;
  --flow-glass: rgb(24 34 48 / .92);
  --flow-interactive: #243246;
  --flow-hover: #30415a;
  --flow-ink: #edf3fc;
  --flow-muted: #abb9cc;
  --flow-border: #3a4b61;
  --flow-accent: #90bfff;
  --flow-edge: #849ab5;
  --flow-warning: #ffda8a;
  --flow-warning-border: #9b7740;
  --flow-error: #ff9eaa;
  --flow-success: #93dfc3;
  --text: var(--flow-ink);
  --muted: var(--flow-muted);
  --danger: var(--flow-error);
  --el-bg-color: var(--flow-header);
  --el-bg-color-overlay: var(--flow-card);
  --el-fill-color-blank: var(--flow-card);
  --el-fill-color: var(--flow-interactive);
  --el-fill-color-light: var(--flow-interactive);
  --el-fill-color-dark: var(--flow-hover);
  --el-text-color-primary: var(--flow-ink);
  --el-text-color-regular: var(--flow-ink);
  --el-text-color-secondary: var(--flow-muted);
  --el-text-color-placeholder: var(--flow-muted);
  --el-text-color-disabled: var(--flow-muted);
  --el-border-color: var(--flow-border);
  --el-border-color-light: var(--flow-border);
  --el-border-color-lighter: var(--flow-border);
  --el-border-color-hover: var(--flow-edge);
  --el-color-primary: #76aaff;
  --el-color-primary-dark-2: #96c1ff;
  --el-color-primary-light-3: #6998dd;
  --el-color-primary-light-5: #45658f;
  --el-color-primary-light-7: #324864;
  --el-color-primary-light-8: #2a3c56;
  --el-color-primary-light-9: var(--flow-interactive);
  --el-disabled-bg-color: var(--flow-header);
  color-scheme: dark;
}
.workflow-settings {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  background: var(--flow-ground);
  color: var(--flow-ink);
  container: workflow-editor / inline-size;
}
.workflow-toolbar { display: flex; flex-wrap: wrap; align-items: end; gap: 10px 16px; padding: 10px 14px 11px; border-bottom: 1px solid var(--flow-border); background: var(--flow-header); }
.workflow-nav, .workflow-version-actions { display: flex; align-items: center; gap: 5px; min-height: 30px; }
.workflow-nav h2 { font-size: 15px; font-weight: 640; white-space: nowrap; margin: 0 5px 0 0; }
.workflow-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--flow-muted);
  cursor: pointer;
}
.workflow-icon:is(:hover, .active) { background: var(--flow-hover); color: var(--flow-ink); }
.workflow-icon:disabled { opacity: .48; cursor: default; }
.workflow-icon:focus-visible, .workflow-version-button:focus-visible, .workflow-template:focus-visible { outline: 2px solid var(--flow-accent); outline-offset: -2px; }
.workflow-basics { flex: 1 1 407px; display: grid; grid-template-columns: minmax(130px, 1.25fr) minmax(110px, 1fr) minmax(105px, .9fr); gap: 10px; min-width: min(100%, 365px); }
.workflow-basics :deep(.el-form-item) { margin: 0; min-width: 0; }
.workflow-settings :deep(.el-select) { width: 100%; }
.workflow-basics :deep(.el-form-item__label), .workflow-node-form :deep(.el-form-item__label) { margin: 0 0 5px; height: auto; line-height: 1.5; }
.workflow-basics :deep(.el-input__wrapper), .workflow-basics :deep(.el-select__wrapper) { min-height: 30px; }
.workflow-basics :deep(.form-field-requirement), .workflow-node-form :deep(.form-field-requirement) { color: var(--flow-muted); font-size: 11px; }
.workflow-basics :deep(.form-field-requirement.is-required), .workflow-node-form :deep(.form-field-requirement.is-required) { color: var(--flow-warning); }
.workflow-version-actions { gap: 7px; flex: 0 0 auto; margin-left: auto; }
.workflow-version-actions :deep(.el-button) { height: 30px; margin-left: 0; }
.workflow-version-actions :deep(.el-button--primary) {
  --el-button-bg-color: #2b66c4;
  --el-button-border-color: #487dd0;
  --el-button-hover-bg-color: #3272d3;
  --el-button-hover-border-color: #6296e5;
}
.workflow-version-state { display: grid; justify-items: end; gap: 3px; padding-inline: 3px; }
.workflow-version-state small, .workflow-issue-link { color: var(--flow-warning); font-size: 11px; white-space: nowrap; }
.workflow-issue-link { padding: 2px 0; border: 0; background: transparent; line-height: 1.4; cursor: pointer; }
.workflow-issue-link:is(:hover, :focus-visible) { text-decoration: underline; text-underline-offset: 2px; }
.workflow-version-tag {
  display: inline-flex;
  width: max-content;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--flow-interactive);
  color: var(--flow-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
}
.workflow-version-tag.published { color: var(--flow-success); background: #1e3936; }
.workflow-version-tag::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.workflow-feedback {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 12px 2px 15px;
  background: var(--flow-interactive);
  border-bottom: 1px solid var(--flow-border);
  color: var(--flow-ink);
  font-size: 12px;
  line-height: 1.5;
}
.workflow-feedback.is-warning { color: var(--flow-warning); }
.workflow-feedback.is-error { color: var(--flow-error); }
.workflow-feedback.is-success { color: var(--flow-success); }
.workflow-workspace { display: flex; min-height: 0; flex: 1; position: relative; }
.workflow-drawer {
  position: absolute;
  top: 14px;
  z-index: 5;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid var(--flow-border);
  border-radius: 12px;
  background: var(--flow-glass);
  backdrop-filter: blur(18px);
  box-shadow: 0 10px 30px #080e19a0;
}
.workflow-drawer-heading { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px 7px 14px; border-bottom: 1px solid var(--flow-border); }
.workflow-drawer-heading h3 { margin: 0; font-size: 14px; font-weight: 650; }
.workflow-properties { bottom: 62px; right: 14px; width: min(316px, calc(100% - 28px)); }
.workflow-properties-scroll, .workflow-versions-scroll { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 12px 14px; }
.workflow-property-warning { margin: 0 0 12px; padding: 7px 9px; border-radius: 6px; background: #483a2c; color: var(--flow-warning); font-size: 12px; line-height: 1.5; }
.workflow-node-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 12px; }
.workflow-node-form :deep(.el-form-item) { margin-bottom: 13px; min-width: 0; }
.workflow-node-form :deep(.el-form-item__label) { font-size: 12px; }
.workflow-node-form :deep(.el-checkbox) { margin-right: 8px; }
.workflow-node-form .full-row { grid-column: 1 / -1; }
.workflow-inspector-enter-active, .workflow-inspector-leave-active { transition: transform .19s ease, opacity .19s ease; }
.workflow-inspector-enter-from, .workflow-inspector-leave-to { transform: translateX(16px); opacity: 0; }
.workflow-versions { left: 14px; bottom: 62px; width: min(286px, calc(100% - 28px)); }
.workflow-version-search { padding: 10px 14px 0; }
.workflow-versions-scroll article { display: grid; gap: 5px; padding: 10px 0; border-bottom: 1px solid var(--flow-border); }
.workflow-versions-scroll article:first-child { padding-top: 0; }
.workflow-versions-scroll strong { font-weight: 620; font-size: 13px; overflow-wrap: anywhere; }
.workflow-versions-scroll small, .workflow-empty { color: var(--flow-muted); font-size: 12px; }
.workflow-version-button, .workflow-template {
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--flow-ink);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.workflow-version-button { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 8px; text-align: left; }
.workflow-template { text-align: left; padding: 6px 3px 2px; color: var(--flow-accent); font-size: 11px; }
.workflow-version-button:is(:hover, [aria-current]), .workflow-template:hover { background: var(--flow-hover); }
.workflow-version-button:disabled, .workflow-template:disabled { opacity: .52; cursor: default; }
.workflow-empty { margin: 0; line-height: 1.55; }

@container workflow-editor (max-width: 950px) {
  .workflow-nav { order: -2; }
  .workflow-version-actions { order: -1; }
  .workflow-basics { flex-basis: 100%; }
}
@container workflow-editor (max-width: 450px) {
  .workflow-toolbar { gap: 8px; padding: 8px 10px; }
  .workflow-version-actions { margin-left: 0; }
  .workflow-basics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .workflow-basics > .el-form-item:first-child { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) {
  .workflow-inspector-enter-active, .workflow-inspector-leave-active { transition: none; }
}
</style>
