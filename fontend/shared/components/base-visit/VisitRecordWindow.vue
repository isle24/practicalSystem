<script setup>
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch } from 'vue';
import { missingVisitFields, visitChecks, visitContext, visitForm, visitPayload, visitRecordVersion } from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';
import PublicRecordShare from '../PublicRecordShare.vue';
import VisitBasics from './VisitBasics.vue';
import SurveyFields from './SurveyFields.vue';
import VisitVerification from './VisitVerification.vue';
import VisitConclusion from './VisitConclusion.vue';
import VisitMediaPicker from './VisitMediaPicker.vue';
import './visit.css';

const props = defineProps({ dialog: Object, api: Object, sessionKey: String, mobile: Boolean });
const emit = defineEmits(['saved']);
const tabs = ['基本信息', '挂牌与建设', '走访核验', '问题与结论'];
const visible = ref(false), editable = ref(false), loading = ref(false), saving = ref(false), uploading = ref(false);
const form = ref(null), definition = shallowRef(null), active = ref(0), error = ref(''), message = ref('');
const incomplete = ref(-1), returning = ref(false), reason = ref(''), body = ref(null);
const mediaPicker = ref(null);
const busy = computed(() => saving.value || uploading.value || mediaPicker.value?.opened);
const title = computed(() => returning.value ? '退回走访记录' : !editable.value ? '走访记录详情' : form.value?.id ? '修改走访记录' : '新增走访记录');
const missing = computed(() => form.value && editable.value ? missingVisitFields(form.value, definition.value) : []);
const status = computed(() => {
  if (!form.value) return '';
  if (form.value.record_status === 'submitted') return '已提交并锁定 · ' + form.value.submitted_at + '。如需修改，请由校级管理员退回。';
  if (form.value.record_status === 'legacy') return '历史记录尚未汇总。转为草稿或提交后原分享链接将失效。';
  if (!form.value.base_id) return '请先选择实习基地，选择后可保存草稿。';
  const returned = form.value.returned_at ? '已退回草稿' + (form.value.return_reason ? ' · ' + form.value.return_reason : '') : '草稿';
  return returned + (editable.value ? '。可随时保存，提交后锁定并按条件汇总。' : '。补全并提交后按条件汇总。');
});
let controller, initial = '';
provide(visitContext, { api: props.api, mobile: props.mobile, form, definition, editable, uploading, error, mediaPicker });
function reset() {
  controller?.abort();
  visible.value = loading.value = uploading.value = saving.value = returning.value = editable.value = false;
  form.value = null;
  active.value = 0;
  incomplete.value = -1;
  reason.value = message.value = error.value = initial = '';
}
function canLeave() {
  if (busy.value) return false;
  return !editable.value || !form.value || JSON.stringify(visitPayload(form.value, 'draft')) === initial
    || window.confirm('走访记录尚未保存，确定放弃修改？');
}
function close() {
  if (mediaPicker.value?.opened) return mediaPicker.value.cancel();
  if (canLeave()) reset();
}
function scrollTop() {
  nextTick(() => {
    const container = props.mobile ? body.value?.closest('.app-sheet-content') : body.value;
    if (container) container.scrollTop = 0;
  });
}
function switchTab(index) {
  active.value = index;
  if (incomplete.value !== index) incomplete.value = -1;
  if (index === 2 && editable.value && !Object.keys(form.value.verification).length) {
    form.value.verification = visitChecks(definition.value);
  }
  scrollTop();
}
function display(data, edit, index, plan = null) {
  incomplete.value = -1;
  definition.value = data.definition;
  const allowed = plan ? data.permissions.can_record : !data.item?.id || data.item.can_edit;
  const unavailable = (plan || data.item?.id) && allowed && !data.defaults?.maintained;
  editable.value = edit && allowed && !unavailable;
  form.value = visitForm(data, editable.value, plan);
  initial = JSON.stringify(visitPayload(form.value, 'draft'));
  if (unavailable) {
    form.value.can_edit = false;
    error.value = '基地已停用或不在可选范围内，请先核对「基地列表」。';
  } else if (edit && !allowed) error.value = '该记录已锁定或无修改权限，当前仅可查看。';
  switchTab(index);
}
async function open(id, edit = false, index = 0) {
  reset();
  visible.value = loading.value = true;
  const { signal } = controller = new AbortController();
  try {
    const data = id ? await props.api.get('record-detail', { id }, signal) : await props.api.get('options', { kind: 'survey' }, signal);
    if (!signal.aborted) display(data, edit, index);
  } catch (e) { if (!signal.aborted) error.value = e.message; }
  finally { if (!signal.aborted) loading.value = false; }
}
function openPlan(data, edit = true, index = 0) {
  reset();
  visible.value = true;
  if (data.record) display({ ...data, item: data.record }, edit, index);
  else display(data, edit, index, data.item);
}
async function selectBase(row) {
  if (row && Number(row.id) === Number(form.value.base_id)) return;
  if (form.value.base_id && !window.confirm('更换基地会清空当前未保存的走访信息，确定继续？')) return;
  error.value = '';
  if (!row) { display({ definition: definition.value }, true, 0); return; }
  controller?.abort();
  const { signal } = controller = new AbortController();
  loading.value = true;
  try {
    const data = await props.api.get('options', { kind: 'survey', base_id: row.id }, signal);
    if (signal.aborted) return;
    display(data, true, 0);
    form.value.base_id = Number(row.id);
    initial = '';
  } catch (e) { if (!signal.aborted) error.value = e.message; }
  finally { if (!signal.aborted) loading.value = false; }
}
async function save(action) {
  if (!form.value || busy.value || loading.value) return;
  error.value = message.value = '';
  incomplete.value = -1;
  if (action === 'submit') {
    if (form.value.submit_blocker || form.value.missingBase.length) return;
    const index = missing.value.findIndex(fields => fields.length);
    if (index !== -1) {
      incomplete.value = index;
      switchTab(index);
      return;
    }
    if (!window.confirm('提交后记录将锁定并按处理意见汇总，只有校级管理员可以退回。确定提交？')) return;
  }
  const current = form.value;
  saving.value = true;
  try {
    const data = action === 'return'
      ? await props.api.post('record-return', { id: current.id, revision: current.revision, reason: reason.value })
      : await props.api.post('record-save', visitPayload(current, action));
    if (form.value !== current) return;
    returning.value = false;
    display(data, false, active.value);
    message.value = { draft: '草稿已保存', submit: '走访记录已提交', return: '已退回草稿并移出清单' }[action];
    visitRecordVersion.value++;
    emit('saved', data.item);
  } catch (e) {
    if (form.value === current) error.value = e.message;
  } finally { if (visible.value) saving.value = false; }
}
const share = payload => props.api.post('record-share', payload);
watch(() => props.sessionKey, reset, { flush: 'sync' });
onBeforeUnmount(reset);
defineExpose({ open, openPlan, canLeave });
</script>

<template>
  <component :is="dialog" v-if="visible" :title="title"
    v-bind="mobile ? { modelValue: true, closeOnOverlay: false } : { visible: true, busy, dialogClass: 'visit-sheet' }"
    @close="close" @update:model-value="!$event && close()">
    <div ref="body" class="visit-ui visit-body-scroll" :class="{ mobile }">
      <div v-if="loading && !form" role="status">正在读取走访信息…</div>
      <section v-if="returning" class="visit-block">
        <h3>{{ form.base_name }}</h3>
        <p class="visit-help">退回后可继续修改，记录立即移出两张清单，原分享链接失效。重新提交后按新内容汇总。</p>
        <label class="visit-field"><FormFieldLabel :required="false" help="最多 500 字">退回原因</FormFieldLabel>
          <textarea v-model="reason" rows="4" maxlength="500" class="visit-input" :disabled="saving" />
        </label>
      </section>
      <template v-else-if="form">
        <div class="visit-summary">
          <strong v-if="form.base_name && active !== 0">{{ form.base_name }}</strong>
          <span>{{ status }}</span>
          <span v-if="form.submit_blocker" class="danger">{{ form.submit_blocker }}</span>
          <details v-if="editable && form.missingBase.length" class="base-incomplete">
            <summary>基地资料缺 {{ form.missingBase.length }} 项，暂不能提交。可先保存草稿，到「基地列表」或「基地申报」补齐后重新打开。</summary>
            {{ form.missingBase.join('、') }}
          </details>
          <small v-if="form.id && !editable">最近修改　{{ form.updated_at }}</small>
          <PublicRecordShare v-if="!editable && form.can_share" :key="form.id" :record="form" :save="share" />
        </div>
        <nav class="visit-tabs" aria-label="走访记录栏目">
          <button v-for="(tab, i) in tabs" :key="tab" type="button" :aria-pressed="i === active"
            :disabled="busy || loading || (i !== 0 && !form.base_id)" @click="switchTab(i)">{{ tab }}
            <small v-if="editable && form.base_id">{{ missing[i].length ? '待填 ' + missing[i].length : '已填写' }}</small>
          </button>
        </nav>
        <VisitMediaPicker v-if="editable" ref="mediaPicker" />
        <div class="visit-fields" :inert="busy || loading">
          <template v-if="active === 0">
            <VisitBasics @select="selectBase" />
            <SurveyFields v-if="form.base_id" :index="1" />
          </template>
          <template v-else-if="active === 1"><SurveyFields :index="2" /><SurveyFields :index="3" /></template>
          <VisitVerification v-else-if="active === 2" />
          <VisitConclusion v-else />
          <div v-if="form.base_id" class="visit-actions">
            <button v-if="active > 0" class="visit-btn" type="button" @click="switchTab(active-1)">上一项</button>
            <button v-if="active < tabs.length - 1" class="visit-btn" type="button" @click="switchTab(active+1)">下一项 · {{ tabs[active+1] }}</button>
          </div>
        </div>
      </template>
    </div>
    <template #footer>
      <div class="visit-ui visit-footer" :class="{ mobile }">
        <div v-if="error" class="danger" role="alert">{{ error }}</div>
        <div v-else-if="incomplete >= 0 && missing[incomplete]?.length" class="danger" role="alert">「{{ tabs[incomplete] }}」待补充　{{ missing[incomplete].join('、') }}</div>
        <div v-else-if="uploading || saving || loading || message" class="visit-notice" role="status">{{ uploading ? '正在上传文件…' : saving ? '正在保存…' : loading ? '正在读取…' : message }}</div>
        <div class="visit-actions">
          <button v-if="returning" type="button" class="visit-btn" :disabled="busy" @click="returning = false; error = ''">取消</button>
          <button v-else type="button" class="visit-btn" :disabled="busy" @click="close">关闭</button>
          <button v-if="returning" type="button" class="visit-btn danger" :disabled="busy" @click="save('return')">确认退回</button>
          <template v-else-if="editable">
            <button type="button" class="visit-btn" :disabled="busy || loading || !form.base_id" @click="save('draft')">保存草稿</button>
            <button type="button" class="visit-btn primary" :disabled="busy || loading || !form.base_id || Boolean(form.submit_blocker) || form.missingBase.length > 0" @click="save('submit')">提交记录</button>
          </template>
          <button v-else-if="form?.can_return" type="button" class="visit-btn danger" :disabled="busy" @click="returning = true; error = message = ''; scrollTop()">退回草稿</button>
          <button v-else-if="form?.can_edit" type="button" class="visit-btn primary" :disabled="busy" @click="open(form.id, true, active)">{{ form.record_status === 'draft' ? '继续填写' : '修改记录' }}</button>
        </div>
      </div>
    </template>
  </component>
</template>

<style scoped>
.visit-body-scroll { overflow:auto; min-height:0; flex:1; padding:0 20px 18px; }
.visit-body-scroll.mobile { overflow:visible; padding:0 14px 16px; }
.visit-body-scroll > .visit-block,.visit-body-scroll > [role=status] { padding-top:16px; }
.visit-summary { display:grid; gap:5px; padding:14px 0 8px; overflow-wrap:anywhere; }
.visit-summary strong { font-size:16px; }
.visit-summary span { color:var(--visit-muted); font-size:13px; }
.base-incomplete { color:var(--visit-danger); font-size:13px; }
.base-incomplete summary { cursor:pointer; }
.visit-tabs { position:sticky; top:0; z-index:3; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); padding:4px; gap:3px; border:1px solid var(--visit-line); border-radius:var(--app-radius,12px); background:var(--visit-surface); }
.visit-tabs button { border:0; border-radius:var(--app-radius-sm,8px); background:none; padding:7px 0; color:inherit; font:inherit; cursor:pointer; }
.visit-tabs button[aria-pressed=true] { color:var(--visit-accent); background:color-mix(in srgb,var(--visit-accent) 10%,var(--visit-surface)); font-weight:600; }
.visit-tabs button[aria-pressed=true] small { color:inherit; }
.visit-tabs button:disabled { opacity:.5; cursor:default; }
.visit-tabs small { display:block; font-weight:400; line-height:1.45; }
.visit-fields { display:grid; gap:20px; margin-top:16px; grid-template-columns:minmax(0,1fr); }
.visit-fields .visit-block + .visit-block { padding-top:16px; border-top:1px solid var(--visit-line); }
.mobile .visit-tabs { font-size:13px; }
@media (max-width:355px) { .mobile .visit-tabs { font-size:12px; } }
</style>
