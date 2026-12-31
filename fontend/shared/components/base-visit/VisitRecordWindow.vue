<script setup>
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch } from 'vue';
import { ChevronDown } from '@lucide/vue';
import {
  canEditPart, hasVisitVerification, partAction, partSubmitted, partSummary, visitAssessment, visitChecks, visitContext,
  visitDecisions, visitForm, visitOverall, visitParts, visitPayload, visitRecordVersion, visitSlot,
} from '../../baseVisitRecords';
import FormFieldLabel from '../FormFieldLabel.vue';
import PublicRecordShare from '../PublicRecordShare.vue';
import PagedChoice from '../PagedChoice.vue';
import VisitVerification from './VisitVerification.vue';
import VisitConclusion from './VisitConclusion.vue';
import VisitMediaPicker from './VisitMediaPicker.vue';
import VisitSupplementList from './VisitSupplementList.vue';
import './visit.css';

const props = defineProps({ dialog: Object, api: Object, sessionKey: String, mobile: Boolean, managedOnly: Boolean });
const emit = defineEmits(['saved']);
const visible = ref(false), editable = ref(false), loading = ref(false), saving = ref(false), uploading = ref(false);
const form = ref(null), definition = shallowRef(null), error = ref(''), message = ref('');
const returning = ref(false), reason = ref(''), body = ref(null), mediaPicker = ref(null);
const part = ref('verification'), date = ref(''), choosing = ref(''), unlinked = shallowRef(null);
const mobileCheck = computed(() => props.mobile && part.value === 'verification');
const calendarName = props.mobile ? '基地走访' : '基地巡查';
const label = computed(() => visitParts[part.value]);
const other = computed(() => part.value === 'verification' ? 'situation' : 'verification');
const savedPart = computed(() => form.value?.parts?.[part.value]);
const submitted = computed(() => form.value && partSubmitted(form.value, part.value));
const readOnlyReason = computed(() => !submitted.value && !editable.value && form.value?.part_permissions?.[part.value]?.reason);
const updatedChecklist = shallowRef(null), decisionDialog = ref(null), pendingAction = ref('');
const assessment = computed(() => form.value && visitAssessment(form.value, definition.value.checklist, editable.value));
const confirmingNone = computed(() => pendingAction.value === 'no-matches');
const needsDecision = computed(() => !confirmingNone.value ||
  visitOverall(assessment.value.rows.map(row => row.conclusion), definition.value.checklist.fail_threshold) === '不达标');
const busy = computed(() => saving.value || uploading.value || mediaPicker.value?.opened || Boolean(pendingAction.value));
const title = computed(() => choosing.value === 'ended' ? '走访补填' : returning.value ? '退回' + label.value : choosing.value ? (unlinked.value ? '关联巡查安排' : '新增' + label.value)
  : editable.value && form.value ? partAction(form.value, part.value, true) : label.value + '详情');
const status = computed(() => {
  const row = form.value;
  if (!row) return '';
  if (row.record_status === 'submitted') return '两项已提交，走访已完成。需要修改时请由校级管理员退回对应部分。';
  if (row.submit_blocker) return row.submit_blocker;
  if (submitted.value) return label.value + '已锁定，等待提交' + visitParts[other.value] + '。';
  if (readOnlyReason.value) return readOnlyReason.value + '。';
  if (savedPart.value?.returned_at) return '已退回，请修改后重新提交。' + (savedPart.value.return_reason || '');
  if (partSubmitted(row, other.value)) return visitParts[other.value] + '已提交。提交本项后本次走访自动完成。';
  return '走访检查和走访记录分别保存、提交。两项都提交后，本次走访自动完成。';
});
let controller, initial = '';
provide(visitContext, { api: props.api, mobile: props.mobile, form, definition, editable, uploading, error, mediaPicker, assessment });
function reset() {
  controller?.abort();
  visible.value = loading.value = uploading.value = saving.value = returning.value = editable.value = false;
  choosing.value = '';
  form.value = unlinked.value = updatedChecklist.value = null;
  pendingAction.value = reason.value = message.value = error.value = date.value = initial = '';
}
function canLeave() {
  if (busy.value) return false;
  return !editable.value || !form.value || JSON.stringify(visitPayload(form.value, part.value, 'draft')) === initial
    || window.confirm(label.value + '尚未保存，确定放弃修改？');
}
function close() {
  if (pendingAction.value) return finishDecision();
  if (mediaPicker.value?.opened) return mediaPicker.value.cancel();
  if (props.mobile && returning.value) {
    if (saving.value || (reason.value.trim() && !window.confirm('放弃尚未提交的退回原因？'))) return;
    returning.value = false;
    reason.value = error.value = '';
    scrollTop();
    return;
  }
  if (canLeave()) reset();
}
function scrollTop() {
  nextTick(() => {
    const container = props.mobile ? body.value?.closest('.app-sheet-content') : body.value;
    if (container) container.scrollTop = 0;
    if (document.activeElement === document.body) body.value?.focus({ preventScroll: true });
  });
}
function promptDecision(action = 'choose') {
  pendingAction.value = action;
  nextTick(() => decisionDialog.value?.showModal());
}
function toggleNoMatches() {
  if (mobileCheck.value && !form.value.no_matches) return promptDecision('no-matches');
  form.value.no_matches = !form.value.no_matches;
  if (form.value.no_matches && assessment.value.overall === '不达标' && !form.value.survey.decision) promptDecision();
}
function finishDecision(choice) {
  const action = pendingAction.value;
  pendingAction.value = '';
  decisionDialog.value.close();
  if (!choice) return;
  if (action === 'no-matches') form.value.no_matches = true;
  form.value.survey.decision = choice === 'confirm' ? '' : choice;
  if (action === 'submit') save('submit');
}
watch(() => assessment.value?.overall, overall => {
  if (editable.value && form.value && overall !== '不达标') form.value.survey.decision = '';
});
function useUpdatedChecklist() {
  if (!window.confirm('加载新版会清除未保存的核验勾选、照片、支撑材料和不达标处理方式。确定继续？')) return;
  definition.value = { ...definition.value, checklist: updatedChecklist.value };
  form.value.check_version = updatedChecklist.value.version;
  form.value.no_matches = false;
  form.value.survey.decision = '';
  form.value.verification = visitChecks(definition.value);
  updatedChecklist.value = null;
  error.value = '';
  scrollTop();
}
function display(data, edit, plan = null) {
  choosing.value = '';
  updatedChecklist.value = null;
  definition.value = data.definition;
  const allowed = canEditPart(plan || data.item, part.value);
  editable.value = Boolean(edit && allowed && data.defaults?.base_id);
  form.value = visitForm(data, editable.value, plan);
  initial = JSON.stringify(visitPayload(form.value, part.value, 'draft'));
  if (edit && allowed && !data.defaults?.base_id) {
    form.value.can_edit = false;
    error.value = '基地已停用或不在可选范围内，请先核对「基地列表」。';
  } else if (edit && !allowed && !submitted.value && !readOnlyReason.value) error.value = form.value.submit_blocker || '当前仅可查看。';
  scrollTop();
}
function openSupplement() {
  reset();
  choosing.value = 'ended';
  visible.value = true;
}
async function open(id, key = 'verification', edit = false) {
  reset();
  part.value = key;
  visible.value = true;
  if (!id) { choosing.value = 'plan'; return; }
  const { signal } = controller = new AbortController();
  loading.value = true;
  try {
    const data = await props.api.get('record-detail', { id }, signal);
    if (signal.aborted) return;
    if (edit && canEditPart(data.item, key) && !data.item.visit_id) {
      unlinked.value = data;
      choosing.value = 'plan';
    } else display(data, edit);
  } catch (e) { if (!signal.aborted) error.value = e.message; }
  finally { if (!signal.aborted) loading.value = false; }
}
async function refreshProgress() {
  const { id, revision } = form.value;
  await open(id, part.value);
  if (form.value?.id === id && form.value.revision !== revision) {
    visitRecordVersion.value++;
    emit('saved', form.value);
  }
}
function openPlan(data, key, edit = true) {
  reset();
  part.value = key;
  visible.value = true;
  if (data.record) display({ ...data, item: data.record }, edit);
  else display(data, edit, data.item);
}
function loadPlans(params, signal) {
  return props.api.get('list', { ...params, record_eligible: 1, managed_only: props.managedOnly ? 1 : undefined,
    visit_date: date.value, base_id: unlinked.value?.item.base_id }, signal);
}
function planOption(row) {
  const reason = !row.base_available ? '基地已停用或不可用' : partSubmitted(row, part.value) ? label.value + '已提交'
    : !canEditPart(row, part.value) ? row.part_permissions?.[part.value]?.reason || '无填写权限或安排不可用' : '';
  return {
    value: row.id, label: row.base_name,
    detail: [visitSlot(row), row.base_department, row.teacher_name, !reason && row.record_status && partSummary(row, part.value)].filter(Boolean).join(' · '),
    disabled: Boolean(reason), reason,
  };
}
async function selectPlan(row, key = part.value) {
  if (!row) return;
  part.value = key;
  controller?.abort();
  const { signal } = controller = new AbortController();
  error.value = '';
  loading.value = true;
  try {
    const data = await props.api.get('detail', { id: row.id }, signal);
    if (signal.aborted) return;
    if (choosing.value === 'ended') {
      if (!data.item.visit_ended || data.item.revision !== Number(row.revision)) {
        error.value = '该场次已变更，请重新查询。';
        return;
      }
      if (data.record && (!row.base_available || !canEditPart(row, key) || !canEditPart(data.item, key))) return openPlan(data, key, false);
    }
    if (!canEditPart(data.item, part.value) || !data.defaults?.base_id || data.item.revision !== Number(row.revision)) {
      error.value = data.item.part_permissions?.[part.value]?.reason || '该场次已变更或不可填写，请重新选择。';
      return;
    }
    if (unlinked.value) {
      if (data.record || data.item.base_id !== unlinked.value.item.base_id) {
        error.value = '请选择同一基地尚未填写的巡查安排。';
        return;
      }
      const { id: visit_id, revision: visit_revision, visit_date, start_time, end_time, visit_ended } = data.item;
      const { part_permissions, verification_assignee_id, verification_assignee_name, situation_assignee_id, situation_assignee_name } = data.item;
      display({ ...unlinked.value, defaults: data.defaults, item: { ...unlinked.value.item, visit_id, visit_revision, visit_date, start_time, end_time, visit_ended,
        part_permissions, verification_assignee_id, verification_assignee_name, situation_assignee_id, situation_assignee_name } }, true);
      initial = '';
    } else openPlan(data, part.value);
  } catch (e) { if (!signal.aborted) error.value = e.message; }
  finally { if (!signal.aborted) loading.value = false; }
}
async function save(action) {
  if (!form.value || busy.value || loading.value || (action !== 'return' && !editable.value)) return;
  error.value = message.value = '';
  if (action === 'submit') {
    if (part.value === 'verification') {
      if (!hasVisitVerification(form.value)) {
        error.value = props.mobile ? '请勾选符合的要点。若均不符合，请在表末「总体结论」中确认。' : '请勾选符合的要点，或确认全部不符合。';
        return;
      }
      if (assessment.value.overall === '不达标' && !form.value.survey.decision) return promptDecision('submit');
    } else if (!form.value.content?.trim()) { error.value = '请填写走访内容。'; return; }
    if (!window.confirm('提交后将锁定' + label.value + '，校级管理员可单独退回。本次走访在两项都提交后自动完成。确定提交？')) return;
  }
  const current = form.value;
  saving.value = true;
  try {
    const data = action === 'return'
      ? await props.api.post('record-return', { id: current.id, revision: current.revision, part: part.value, reason: reason.value })
      : await props.api.post('record-save', visitPayload(current, part.value, action));
    if (form.value !== current) return;
    returning.value = false;
    display(data, action === 'draft');
    message.value = action === 'return' ? label.value + '已退回，另一项保持原状态。'
      : action === 'draft' ? label.value + '草稿已保存' : data.item.record_status === 'submitted' ? '两项已提交，走访已完成' : label.value + '已提交';
    visitRecordVersion.value++;
    emit('saved', data.item);
  } catch (e) {
    if (form.value === current) {
      error.value = e.message;
      updatedChecklist.value = e.payload?.data?.checklist;
    }
  } finally { if (visible.value) saving.value = false; }
}
const share = payload => props.api.post('record-share', payload);
watch(() => props.sessionKey, reset, { flush: 'sync' });
onBeforeUnmount(reset);
defineExpose({ open, openPlan, openSupplement, canLeave });
</script>

<template>
  <component :is="dialog" v-if="visible" :title="title"
    v-bind="mobile ? { modelValue: true, closeOnOverlay: false } : { visible: true, busy, dialogClass: choosing ? 'visit-picker' : 'visit-sheet' }"
    @close="close" @update:model-value="!$event && close()">
    <div ref="body" class="visit-ui visit-body-scroll" :class="{ mobile }" tabindex="-1">
      <VisitSupplementList v-if="choosing === 'ended'" :api="api" :managed-only="managedOnly" :busy="loading" @select="selectPlan" />
      <section v-else-if="choosing" class="visit-block">
        <strong v-if="unlinked">{{ unlinked.item.base_name }} · 原记录须先关联同一基地的巡查安排</strong>
        <p class="visit-help">走访结束后仍可选择原场次补填。检查和记录可分别填写，每项只需一人。未指定时，先保存的人继续填写，换人请联系管理员修改安排。</p>
        <label class="visit-field">
          <FormFieldLabel :required="false" help="留空可查询全部日期">安排日期</FormFieldLabel>
          <input v-model="date" class="visit-input" type="date" min="2000-01-01" max="2999-12-31" :disabled="loading">
        </label>
        <div class="visit-field">
          <FormFieldLabel required>巡查安排</FormFieldLabel>
          <PagedChoice :key="date" required label="巡查安排" :disabled="loading" :load-page="loadPlans" :to-option="planOption"
            placeholder="搜索基地、学院或走访教师" :empty-text="'没有可填写的场次，请核对日期或先到「' + calendarName + '」安排时间。'" @select="selectPlan" />
        </div>
      </section>
      <div v-else-if="loading && !form" role="status">正在读取走访信息…</div>
      <section v-else-if="returning" class="visit-block">
        <h3>{{ form.base_name }} · {{ visitSlot(form) }}</h3>
        <p class="visit-help">只退回{{ label }}，另一项保持原状态。已完成的走访将移出清单，原分享链接失效。重新提交后再汇总。</p>
        <label class="visit-field"><FormFieldLabel :required="false" help="最多 500 字">退回原因</FormFieldLabel>
          <textarea v-model="reason" rows="4" maxlength="500" class="visit-input" :disabled="saving" />
        </label>
      </section>
      <template v-else-if="form">
        <p v-if="form.visit_ended && editable" class="visit-help supplement-note">已过原定走访时间，可继续填写。系统会自动记录本项的实际提交时间。</p>
        <p v-if="mobileCheck && readOnlyReason" class="visit-help" role="status">{{ readOnlyReason }}。</p>
        <component :is="mobileCheck ? 'details' : 'div'" :key="form.visit_id" :class="{ 'visit-info': mobileCheck }">
          <summary v-if="mobileCheck">
            场次与核验说明<ChevronDown :size="17" aria-hidden="true" />
            <small v-if="form.submit_blocker" class="danger">提交受限</small>
            <small v-else-if="savedPart?.returned_at && !submitted" class="danger">已退回</small>
          </summary>
          <div class="visit-summary">
            <div class="visit-target">
              <strong>{{ form.base_name }}</strong>
              <button v-if="!editable && form.id && form.record_status === 'draft'" type="button" class="visit-link" :disabled="busy || loading" @click="refreshProgress">刷新进度</button>
              <button v-if="editable && !form.id" type="button" :class="mobileCheck ? 'visit-btn' : 'visit-link'" :disabled="busy || loading" @click="canLeave() && open(null, part)">更换场次</button>
            </div>
            <span>{{ [form.visit_date && '原安排 ' + visitSlot(form), form.base_department, form.base_address].filter(Boolean).join(' · ') }}</span>
            <span v-if="form.profession_text" class="visit-professions">面向专业　{{ form.profession_text }}</span>
            <div class="visit-progress">
              <span v-for="(name, key) in visitParts" :key="key" :class="{ done: partSubmitted(form, key) }">
                <b>{{ name }}</b>　{{ partSummary(form, key) }}
                <small v-if="form.parts?.[key]?.submitted_at">提交于 {{ form.parts[key].submitted_at }}</small>
                <small v-else-if="form.parts?.[key]?.updated_at">更新于 {{ form.parts[key].updated_at }}</small>
              </span>
            </div>
            <span v-if="form.actual_at">实际走访时间　{{ form.actual_at }}</span>
            <span v-if="!mobileCheck || !readOnlyReason" :class="{ danger: form.submit_blocker }">{{ status }}</span>
            <PublicRecordShare v-if="!editable && form.can_share" :key="form.id" :record="form" :save="share" />
          </div>
          <section v-if="part === 'verification'" class="visit-block check-intro" :inert="saving || uploading || loading">
            <div class="check-title">
              <h3>走访检查记录表</h3>
              <small v-if="assessment.rows.length">检查表 V{{ definition.checklist.version }} · {{ assessment.rows.length }} 个达标项</small>
            </div>
            <div v-if="assessment.rows.length" class="guidance">
              <p v-if="editable" class="visit-help">提交时须逐项核验，勾选符合的要点。照片选填，每个要点最多 20 张，每张不超过 10 MB。</p>
              <p v-if="editable && !mobile && (!assessment.overall || form.no_matches)" class="visit-help">
                {{ form.no_matches ? '已确认所有要点均不符合。' : '仅浏览不会保存核验结果。' }}
                <button type="button" class="visit-link" @click="toggleNoMatches">{{ form.no_matches ? '撤销确认' : '确认全部不符合' }}</button>
              </p>
              <p v-if="editable && mobile" class="visit-help">没有符合的要点时，请在表末「总体结论」中确认。仅浏览不会保存核验结果。</p>
              <p class="visit-help">加粗的关键要点有任一项未勾选，该项判为不达标。仅普通要点未勾全为待整改，全部勾选为已达标。</p>
            </div>
          </section>
        </component>
        <VisitMediaPicker v-if="editable" ref="mediaPicker" />
        <dialog v-if="editable && part === 'verification'" ref="decisionDialog" class="visit-decision" :aria-label="confirmingNone ? '确认全部不符合' : '选择不达标处理方式'"
          @cancel.prevent="finishDecision()" @keydown.esc.stop>
          <h3>{{ confirmingNone ? '确认全部要点都不符合？' : '本次走访不达标' }}</h3>
          <p>{{ form.base_name }}</p>
          <p v-if="confirmingNone">{{ needsDecision ? '选择处理方式后，将确认全部要点不符合，总体结论为不达标。' : '确认后，全部要点将记为不符合。' }}检查表仍需单独提交。</p>
          <p v-else>有 {{ assessment.failed }} 项不达标。请选择处理方式，走访完成后将列入对应清单。</p>
          <div v-if="needsDecision" class="decision-choices">
            <button v-for="choice in visitDecisions" :key="choice" class="visit-btn" type="button"
              :aria-pressed="form.survey.decision === choice" @click="finishDecision(choice)">{{ choice }}</button>
          </div>
          <button v-else type="button" class="visit-btn confirm-none" @click="finishDecision('confirm')">确认全部不符合</button>
          <button class="visit-link" type="button" :autofocus="confirmingNone" @click="finishDecision()">取消</button>
        </dialog>
        <div :key="part" class="visit-fields" :inert="saving || uploading || loading">
          <VisitVerification v-if="part === 'verification'" @choose="promptDecision()" @no-matches="toggleNoMatches" />
          <VisitConclusion v-else />
        </div>
      </template>
    </div>
    <template v-if="!mobile || error || uploading || saving || loading || message || returning || editable || form?.id" #footer>
      <div class="visit-ui visit-footer" :class="{ mobile }">
        <div v-if="error" class="danger" role="alert">{{ error }}</div>
        <div v-else-if="uploading || saving || loading || message" class="visit-notice" role="status">{{ uploading ? '正在上传文件…' : saving ? '正在保存…' : loading ? '正在读取…' : message }}</div>
        <div class="visit-actions">
          <button v-if="!mobile && returning" type="button" class="visit-btn" :disabled="busy" @click="returning = false; error = ''">取消</button>
          <button v-else-if="!mobile" type="button" class="visit-btn" :disabled="busy" @click="close">关闭</button>
          <button v-if="returning" type="button" class="visit-btn danger" :disabled="busy" @click="save('return')">确认退回</button>
          <button v-else-if="editable && updatedChecklist" type="button" class="visit-btn primary" :disabled="busy || loading"
            @click="useUpdatedChecklist">加载检查表 V{{ updatedChecklist.version }}</button>
          <template v-else-if="editable">
            <button type="button" class="visit-btn" :disabled="busy || loading" @click="save('draft')">保存草稿</button>
            <button type="button" class="visit-btn primary" :disabled="busy || loading" @click="save('submit')">提交{{ label }}</button>
          </template>
          <template v-else-if="form?.id">
            <button type="button" class="visit-btn" :disabled="busy" @click="open(form.id, other, canEditPart(form, other))">{{ partAction(form, other) }}</button>
            <button v-if="form.can_return && submitted" type="button" class="visit-btn danger" :disabled="busy"
              @click="returning = true; error = message = ''; scrollTop()">退回{{ label }}</button>
            <button v-else-if="canEditPart(form, part) && form.can_edit" type="button" class="visit-btn primary" :disabled="busy"
              @click="open(form.id, part, true)">{{ partAction(form, part) }}</button>
          </template>
        </div>
      </div>
    </template>
  </component>
</template>

<style scoped>
.visit-body-scroll { overflow:auto; min-height:0; flex:1; padding:0 20px 18px; }
.visit-body-scroll.mobile { overflow:visible; padding:0 14px 16px; }
.visit-ui .supplement-note { padding-top:12px; color:var(--visit-accent); }
.visit-body-scroll > .visit-block,.visit-body-scroll > [role=status] { padding-top:16px; }
.visit-info summary { display:flex; align-items:center; gap:4px; min-height:48px; list-style:none; font-weight:600; color:var(--visit-muted); cursor:pointer; }
.visit-info summary::-webkit-details-marker { display:none; }
.visit-info summary small { margin-left:auto; }
.visit-info[open] summary svg { transform:rotate(180deg); }
.visit-info .visit-summary { padding-top:0; }
.visit-info .visit-target { align-items:center; }
.visit-ui.mobile .visit-info .visit-target button { min-height:max(48px,var(--app-touch-size)); }
.check-intro { margin-top:16px; }
.visit-info .check-intro { margin:8px 0 14px; gap:6px; }
.visit-info ~ .visit-fields { margin-top:0; }
.check-title { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 12px; }
.guidance { display:grid; gap:4px; }
.visit-summary { display:grid; gap:5px; padding:14px 0 8px; overflow-wrap:anywhere; }
.visit-summary strong { font-size:16px; }
.visit-summary span { color:var(--visit-muted); font-size:13px; }
.visit-professions { white-space:pre-line; }
.visit-target { display:flex; align-items:baseline; justify-content:space-between; gap:12px; }
.visit-target button { flex:none; }
.visit-progress { display:flex; flex-wrap:wrap; gap:6px 24px; padding:10px 0; border-block:1px solid var(--visit-line); margin:5px 0; }
.visit-progress span { flex:1 1 240px; }
.visit-progress small { display:inline-block; margin-left:8px; }
.visit-progress .done { color:var(--success,var(--app-success,#138057)); }
.visit-fields { display:grid; gap:20px; margin-top:16px; grid-template-columns:minmax(0,1fr); }
.visit-decision { width:min(380px,calc(100vw - 36px)); padding:22px; border:1px solid var(--visit-line); border-radius:var(--app-radius,14px); color:inherit; background:var(--visit-surface); box-sizing:border-box; text-align:center; }
.visit-decision:modal { overscroll-behavior:contain; }
.visit-decision::backdrop { background:rgba(10,24,45,.42); overflow:hidden; overscroll-behavior:contain; }
.visit-decision .confirm-none { display:flex; margin:20px auto 8px; }
.visit-ui.mobile .visit-decision button { min-height:max(48px,var(--app-touch-size)); }
.visit-decision h3 { margin:0; font-size:18px; }
.visit-decision p { margin:8px 0 0; }
.visit-decision p + p { font-size:13px; color:var(--visit-muted); }
.decision-choices { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:20px 0 8px; }
.decision-choices .visit-btn { color:var(--visit-accent); min-height:44px; font-size:15px; font-weight:600; }
.decision-choices .visit-btn[aria-pressed=true] { border-color:var(--visit-accent); background:var(--visit-tint); }
</style>
