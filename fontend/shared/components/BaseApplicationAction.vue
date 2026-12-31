<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import PagedChoice from './PagedChoice.vue';
import BaseVisitParticipants from './base-visit/BaseVisitParticipants.vue';
import { baseProfileGroups } from '../baseProfile';
import { previewFile } from '../filePreview';

const props = defineProps({
  row: { type: Object, required: true },
  action: { type: String, required: true },
  request: { type: Function, required: true },
  departments: { type: Array, default: () => [] },
});
const emit = defineEmits(['cancel', 'saved', 'busy']);
const recall = props.action === 'recall';
const direct = props.action === 'base_direct_edit';
const transfer = props.action === 'base_transfer';
const targetId = ref('');
const target = computed(() => props.departments.find(item => Number(item.dep_id) === targetId.value));
const change = direct || props.action === 'base_change';
const label = change ? '变更' : '撤销';
const requestId = 'base-' + Date.now() + '-' + Math.random().toString(36).slice(2);
const flow = ref(null);
const status = ref(''), originalStatus = ref('');
const loading = ref(true);
const busy = ref(false);
const blocked = ref('');
const message = ref('');
const files = ref([]);
const reason = ref('');
const fields = ref({});
const profile = ref({});
const original = ref({});
const version = ref('');
const managers = ref([]);
const initialIds = ref([]);
const peoplePath = '/internship/base-manager-options?id=' + props.row.id;
const groups = computed(() => baseProfileGroups(fields.value).filter(([, , keys]) => keys).map(([key, name, keys]) => ({
  key, name, keys: keys.filter(k => fields.value[k] && !['dep_id', 'manager_name'].includes(k)),
})).filter(group => group.keys.length));
const help = { money: '金额（元），最多 10 位整数、2 位小数', count: '非负整数', year: '2000 至 2100 年' };
const submittedKeys = ref([]);
const required = key => key === 'base_name' || (direct ? submittedKeys.value.includes(key) : String(original.value[key] ?? '').trim() !== '');
const managerIds = computed(() => managers.value.map(person => Number(person.id)));
const changed = computed(() => status.value !== originalStatus.value || managerIds.value.join(',') !== initialIds.value.join(',')
  || Object.keys(fields.value).some(key => key === 'visit_participants'
    ? JSON.stringify(profile.value[key] ?? null) !== JSON.stringify(original.value[key] ?? null)
    : String(profile.value[key] ?? '').trim() !== String(original.value[key] ?? '').trim()));
const hint = computed(() => {
  if (recall) return '';
  if (transfer) return props.departments.some(item => Number(item.dep_id) !== Number(props.row.dep_id)) ? '' : '暂无其他可迁入的学院，请先核对学院设置。';
  if (!change) return flow.value?.exempt || files.value.length ? '' : '请上传撤销申请附件';
  if (direct) return changed.value ? '' : '请先修改基地资料';
  if (initialIds.value.length && !managers.value.length) return '请至少保留一名校内负责人';
  if (managerIds.value.join(',') !== initialIds.value.join(',') && managers.value.some(p => p.unavailable)) return '变更负责人前，请移除已失效的账号';
  if (managers.value.map(person => person.name).join('；').length > 80) return '负责人姓名合计最多 80 字';
  return changed.value ? '' : '请先修改资料或负责人';
});
let closed = false;
onBeforeUnmount(() => { closed = true; });
onMounted(async () => {
  try {
    if (recall || transfer) return;
    if (direct) {
      const detail = await props.request('/internship/base-detail?id=' + (props.row.base_id || props.row.id) + '&direct_edit=1');
      if (!detail.can_direct_edit) throw new Error('当前基地无法直接修改，请刷新后重试');
      fields.value = detail.teacher_fields;
      submittedKeys.value = detail.application?.required_fields || [];
      original.value = Object.fromEntries(Object.keys(fields.value).map(key => [key, detail.profile[key]]));
      profile.value = { ...original.value };
      status.value = originalStatus.value = detail.item.status;
      version.value = detail.application?.updated_at;
      return;
    }
    flow.value = await props.request('/workflow/preview?entity_type=' + props.action + '&entity_id=' + props.row.id);
    if (!change || closed) return;
    const data = await props.request(peoplePath);
    fields.value = data.fields;
    original.value = data.profile;
    profile.value = { ...data.profile };
    version.value = data.version;
    managers.value = data.items;
    initialIds.value = data.manager_ids;
  } catch (error) { blocked.value = error.message; }
  finally { loading.value = false; }
});
function managerOption(person) {
  const reason = managerIds.value.includes(Number(person.id)) ? '已选择'
    : managers.value.some(item => item.user_id === person.user_id) ? '同一人已选择' : '';
  return {
    value: person.id, label: person.name, disabled: Boolean(reason), reason,
    detail: [person.teacher_num || '无工号', person.dep_name || '未登记学院'].join(' · '),
  };
}
function searchManagers(params, signal) {
  return props.request(peoplePath + '&' + new URLSearchParams(params), { signal });
}
function revealField(event) {
  const group = event.target.closest('details');
  if (group) group.open = true;
}
function setBusy(value) {
  busy.value = value;
  if (!closed) emit('busy', value);
}
async function upload(event) {
  const selection = [...event.target.files];
  event.target.value = '';
  message.value = '';
  setBusy(true);
  try {
    for (const file of selection) {
      const ext = file.name.split('.').pop().toLowerCase();
      const limit = ['pdf', 'docx', 'xlsx'].includes(ext) ? 30 : 10;
      if (!['pdf', 'docx', 'xlsx', 'jpg', 'jpeg', 'gif', 'webp', 'png'].includes(ext) || !file.size || file.size > limit * 1024 * 1024) {
        throw new Error(file.name + ' 的格式或大小不符合要求');
      }
      const body = new FormData();
      body.append('id', props.row.id);
      body.append('file', file);
      files.value.push(await props.request('/internship/base-withdrawal-upload', { method: 'POST', body }));
      if (closed) return;
    }
  } catch (error) { message.value = error.message; }
  finally { setBusy(false); }
}
async function submit() {
  if (busy.value || blocked.value || loading.value || hint.value) return;
  if (transfer && !target.value) return;
  setBusy(true);
  message.value = '';
  try {
    const body = { id: props.row.id, request_id: requestId };
    if (direct) {
      Object.assign(body, { id: props.row.base_id || props.row.id, profile: profile.value, application_version: version.value,
        status: profile.value.base_state === '非正常' ? 'disabled' : status.value });
    } else body.action = props.action;
    if (transfer) Object.assign(body, { target_dep_id: targetId.value, from_dep_id: Number(props.row.dep_id), version: props.row.updated_at });
    else if (change && !direct) Object.assign(body, { profile: profile.value, version: version.value, manager_ids: managerIds.value });
    else if (!change && !recall) Object.assign(body, { file_ids: files.value.map(file => Number(file.file_id)), reason: reason.value });
    const result = await props.request('/internship/' + (direct ? 'save-base' : recall ? 'base-recall' : 'base-action'), { method: 'POST', body: JSON.stringify(body) });
    setBusy(false);
    if (!closed) emit('saved', transfer ? '基地档案和申报已迁移至' + target.value.dep_name
      : result.status === 'wait' ? label + '申请已提交，可在记录中查看进度' : change ? '基地资料已变更' : '本次申报已撤销，可重新申报');
  } catch (error) { message.value = error.message; setBusy(false); }
}
</script>

<template>
  <form class="base-action" @submit.prevent="submit" @invalid.capture="revealField">
    <main :class="{ 'transfer-details': transfer }">
      <strong>{{ transfer ? row.title || row.base_name : row.base_name || row.name || row.title }}</strong>
      <p v-if="!transfer">{{ [row.dep_name, row.title].filter(Boolean).join(' · ') }}</p>
      <p v-if="loading" role="status">{{ direct ? '正在读取基地资料…' : '正在核对申报状态和审批人…' }}</p>
      <p v-else-if="blocked" class="error" role="alert">{{ blocked }}</p>
      <fieldset v-else-if="transfer" :disabled="busy">
        <div class="progress transfer-preview" role="status" aria-atomic="true">
          <span>当前学院</span><span>{{ row.dep_name || '未登记' }}</span>
          <template v-if="target"><span>迁移后</span><strong class="transfer-target">{{ target.dep_name }}</strong></template>
        </div>
        <label>
          <FormFieldLabel required>目标学院</FormFieldLabel>
          <select v-model="targetId" name="target_dep_id" required @change="message = ''">
            <option disabled value="">请选择要迁入的学院</option>
            <option v-for="dep in departments" :key="dep.dep_id" :value="Number(dep.dep_id)" :disabled="Number(dep.dep_id) === Number(row.dep_id)">
              {{ dep.dep_name }}{{ Number(dep.dep_id) === Number(row.dep_id) ? '（当前学院）' : '' }}
            </option>
          </select>
        </label>
        <p>确认后免审生效，基地档案和本次申报的依托学院将同步更新。负责人、服务专业和历史记录保持不变。</p>
      </fieldset>
      <fieldset v-else :disabled="busy">
        <div class="progress">
          <strong v-if="recall">原提交人可直接撤销这次待审申报。</strong>
          <strong v-else-if="direct">保存后直接更新基地资料。依托学院和负责人不可在此更换，扩展资料可在电脑端维护。</strong>
          <strong v-else-if="flow.exempt">管理员免审，确认后立即{{ change ? '更新资料和负责人' : '撤销本次申报' }}。</strong>
          <template v-else>
            <strong>提交申请</strong>
            <span v-for="(node, index) in flow.nodes" :key="index"> → {{ node.name }}（{{ node.candidates.map(p => p.name).join('、') }}{{ node.signature_required ? '，需签名' : '' }}）</span>
            <p>终审通过后自动{{ change ? '更新资料和负责人' : '撤销本次申报' }}，审批期间原资料继续有效。</p>
          </template>
          <p v-if="!change">保留基地原状态、历次记录和附件。撤销后可重新申报。</p>
        </div>
        <template v-if="change">
          <template v-if="!direct">
            <FormFieldLabel :required="!!initialIds.length" help="可选多人，首位为主要负责人。变更生效后，所选教师可查看和办理本基地申报。">校内负责人</FormFieldLabel>
            <p>原负责人 {{ original.manager_name || '未登记' }}。保留原有校外姓名，联系电话可在「专业与课程」中修改。</p>
            <div v-for="(person, i) in managers" :key="person.id" class="line">
              <span v-if="person.unavailable" class="error">第 {{ i + 1 }} 位负责人已失效或缺少教师档案</span>
              <span v-else>{{ person.name }} · {{ person.teacher_num || "无工号" }} · {{ person.dep_name || "未登记学院" }}{{ i ? '' : '（主要）' }}</span>
              <button v-if="i && !person.unavailable" type="button" @click="managers.unshift(...managers.splice(i, 1))">设为主要</button>
              <button type="button" @click="managers.splice(i, 1)">移除</button>
            </div>
            <PagedChoice label="查找校内负责人" placeholder="输入教师姓名或工号" :disabled="busy"
              :load-page="searchManagers" :to-option="managerOption" empty-text="可选范围内没有匹配的在用教师账号"
              @select="managers.push($event)" />
          </template>
          <details v-for="group in groups" :key="group.key" :open="group.key === 'profile'">
            <summary>{{ group.name }}</summary>
            <div class="fields">
              <label v-if="direct && group.key === 'state'">
                <FormFieldLabel required help="非正常基地自动停用。">启用状态</FormFieldLabel>
                <select :value="profile.base_state === '非正常' ? 'disabled' : status" :disabled="profile.base_state === '非正常'" @change="status = $event.target.value">
                  <option value="enabled">启用</option><option value="disabled">停用</option>
                </select>
              </label>
              <label v-for="key in group.keys" :key="key" :class="{ wide: fields[key][1] === 'multiline' }">
                <FormFieldLabel :required="required(key)" :help="fields[key][3] || help[fields[key][1]] || ''">{{ fields[key][0] }}</FormFieldLabel>
                <BaseVisitParticipants v-if="key === 'visit_participants'" v-model="profile[key]" :request="request" :required="required(key)" :disabled="busy" />
                <select v-else-if="fields[key][1] === 'choice'" v-model="profile[key]" :required="required(key)"><option value="">请选择</option><option v-for="value in fields[key][4] || ['是', '否']" :key="value">{{ value }}</option></select>
                <textarea v-else-if="fields[key][1] === 'multiline'" v-model="profile[key]" rows="3" :maxlength="fields[key][2] || 10000" :required="required(key)" />
                <input v-else-if="fields[key][1] === 'date'" v-model="profile[key]" type="date" :required="required(key)"
                  :min="key === 'valid_to' ? profile.valid_from : undefined" :max="key === 'valid_from' ? profile.valid_to : undefined">
                <input v-else-if="['year', 'count', 'money'].includes(fields[key][1])" v-model="profile[key]" type="number" :required="required(key)"
                  :min="fields[key][1] === 'year' ? 2000 : 0" :max="({ year: 2100, count: 4294967295, money: 9999999999.99 })[fields[key][1]]" :step="fields[key][1] === 'money' ? '0.01' : '1'">
                <input v-else v-model="profile[key]" :maxlength="fields[key][2]" :required="required(key)">
                <small v-if="key.startsWith('received_') && row.reception_stats?.[key.slice(-4)]?.student_count != null">
                  {{ row.reception_stats[key.slice(-4)].source }}　{{ row.reception_stats[key.slice(-4)].student_count }} 人
                  <button v-if="profile[key] == null || profile[key] === ''" type="button" @click="profile[key] = row.reception_stats[key.slice(-4)].student_count">带入</button>
                </small>
              </label>
            </div>
          </details>
        </template>
        <template v-else-if="!recall">
          <label>
            <FormFieldLabel :required="!flow.exempt" help="支持多份附件。PDF、DOCX、XLSX 每份不超过 30 MB，JPG、PNG、GIF、WEBP 每张不超过 10 MB。">撤销申请附件</FormFieldLabel>
            <input type="file" multiple accept=".pdf,.docx,.xlsx,.jpeg,.jpg,.png,.gif,.webp" @change="upload">
          </label>
          <div v-for="(file, i) in files" :key="file.file_id" class="line">
            <span>{{ file.name }}</span><button type="button" @click="previewFile(file)">预览</button><button type="button" @click="files.splice(i, 1)">移除</button>
          </div>
          <label><FormFieldLabel :required="false" help="最多 2000 字">撤销说明</FormFieldLabel><textarea v-model="reason" rows="4" maxlength="2000" /></label>
        </template>
      </fieldset>
    </main>
    <p v-if="message || (!blocked && !loading && hint)" :class="{ error: message }" role="status">{{ message || hint }}</p>
    <footer>
      <button type="button" :disabled="busy" @click="emit('cancel')">{{ blocked ? '关闭' : '取消' }}</button>
      <button v-if="!blocked" type="submit" class="submit" :disabled="busy || loading || !!hint || (transfer && !target)">
        {{ busy ? '处理中…' : transfer ? '确认迁移' : direct ? '保存修改' : (recall || flow?.exempt ? '确认' + label : '提交' + label + '申请') }}
      </button>
    </footer>
  </form>
</template>

<style scoped>
.base-action { display: flex; flex-direction: column; min-height: 0; max-height: 75vh; font-size: 14px; line-height: 1.6; color: var(--text, inherit); overflow-wrap: anywhere; }
main { overflow: auto; padding: 0 3px 10px; min-height: 0; }
fieldset { margin: 0; padding: 0; min-width: 0; border: 0; }
.progress { margin: 12px 0; padding: 10px 14px; border-radius: var(--control-radius, 6px); background: var(--primary-soft, #edf4ff); }
.transfer-preview { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; }
.transfer-preview > :nth-child(odd) { color: var(--muted, #65748a); }
.transfer-target { color: var(--ui-danger, #be123c); }
@media (min-width: 600px) {
  .transfer-details { padding: 16px 18px 10px; }
  .transfer-details + p { margin-inline: 18px; }
}
p { color: var(--muted, #65748a); margin: 6px 0; }
details { border-top: 1px solid var(--line, #d4dce6); }
summary { font-weight: 600; padding: 12px 0; cursor: pointer; }
.fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 270px), 1fr)); gap: 12px; padding-bottom: 12px; }
.wide { grid-column: 1 / -1; }
label { display: grid; align-content: start; gap: 5px; min-width: 0; }
fieldset > label { margin: 12px 0; }
.line, footer { display: flex; gap: 8px; align-items: center; margin: 8px 0; }
.line span, .line input { flex: 1; }
input, select, textarea, button { border: 1px solid var(--line, #cfd9e6); border-radius: var(--control-radius, 6px); color: inherit; font: inherit; padding: 7px 10px; background: var(--input-bg, transparent); box-sizing: border-box; min-width: 0; max-width: 100%; }
button { cursor: pointer; color: var(--primary-ink, var(--primary, #235fbb)); }
button:disabled { opacity: .55; cursor: default; }
footer { justify-content: end; padding-top: 10px; margin-bottom: 0; border-top: 1px solid var(--line, #d4dce6); }
.submit, .submit:hover:enabled { color: var(--primary-contrast, #fff); border-color: transparent; background: var(--primary, #245fc3); }
.submit:hover:enabled { box-shadow: 0 2px 5px rgb(0 0 0 / .18); }
.error { color: var(--danger, #b52d43); }
</style>
