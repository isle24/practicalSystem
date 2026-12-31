<template>
  <section class="internship-dialog-component base-form-component">
    <div class="profile-top">
      <slot />
      <p v-if="direct">可修改本人负责的基地资料，保存后立即生效。更换负责人请到「我负责的基地」申请变更，依托学院不可修改。</p>
      <el-alert v-else-if="!readonly && submitted?.blocked" :title="submitted.blocked" type="warning" :closable="false" show-icon />
      <p v-else-if="!readonly && submitted">{{ submitted.status === 'wait' ? '正在申报，审批结束或撤销后可编辑。' : (submitted.exempt ? '管理员变更免审，保存后立即生效。' : '审批流程为提交人 → ' + submitted.steps + '。') }}变更负责人请进入「基地申报」。</p>
      <p v-else-if="!readonly && !application">{{ base.id ? "可继续补充基地资料。" : "基地名称必填，其他资料可后续补充。" }}保存后仅加入基地列表。需要申报时进入「基地申报」。</p>
      <p v-else-if="!readonly && application && ready">{{ missing.length ? '还需填写 ' + missing.length + ' 项，可先保存草稿。' : '资料已填齐，可提交审核。' }}申报资料单独保存，不会覆盖基地列表。</p>
      <el-alert v-if="message" :title="message" type="error" :closable="false" show-icon />
      <TextTabs v-if="ready && !readonly" class="base-detail-tabs" v-model="active" :items="tabs" />
    </div>
    <div v-if="readonly" class="internship-detail-scroll profile-detail">
      <slot name="review" />
      <section v-for="section in sections" :key="section.key" class="profile-section">
        <h3>{{ section.name }}
          <small v-if="section.key === 'budget' && total != null">七项预算合计 {{ total }} 元</small>
          <small v-if="section.key === 'reception'">按关联学年起始年统计，已通过的实施表合计优先于历史人数。</small>
        </h3>
        <dl class="profile-values">
          <div v-for="field in section.items" :key="field.label" :class="{ wide: field.wide }">
            <dt>{{ field.label }}</dt>
            <dd>{{ field.value }}</dd>
          </div>
        </dl>
      </section>
      <slot name="history" />
    </div>
    <div v-else-if="!ready" class="internship-detail-scroll">
      <el-empty :description="loading ? '正在读取基地资料' : '请从基地列表选择可用基地，系统将带入已维护的资料'" />
    </div>
    <div v-else :key="active" class="internship-detail-scroll">
      <section v-if="active === 'records'" class="profile-records">
        <strong>年度接纳人数（只读）</strong>
        <p>按实施表关联学年起始年统计。该年度有已通过的实施表时，使用审批合计。</p>
        <div class="profile-values">
          <article v-for="field in receptionFields(statistics)" :key="field.label">
            <span>{{ field.label }}</span><b>{{ field.value }}</b>
          </article>
        </div>
        <strong>系统记录（只读）</strong>
        <div class="profile-values">
          <article v-for="(label, key) in options.base_profile_sources" :key="key">
            <span>{{ label }}</span><b>{{ profileValue(source[key]) }}</b>
          </article>
        </div>
      </section>
      <section v-else class="internship-edit-section">
        <div v-if="active === 'budget'" class="profile-hint"><template v-if="total != null">七项预算合计 {{ total }} 元。</template>金额精确到分，未发生可填 0。未立项时立项时间可填“否”。</div>
        <p v-if="active === 'conditions'" class="profile-hint">近三年按当年及前两年填写。年度统计可供核对，实习条件中填写的人数不改动原统计。</p>
        <div class="operation-form base-main-form" :class="{ 'visit-profile': ['conditions', 'agreement'].includes(active) }">
          <label v-for="key in current" :key="key" :class="{ 'span-2': fields[key][1] === 'multiline', third: key.startsWith('received_') || key.startsWith('specifies_') }">
            <FormFieldLabel :required="submitted ? key === 'base_name' || !!submitted.required_fields?.includes(key) : (!base.id || direct) && !application && key === 'base_name'" :submit-required="application" :help="fields[key][3] || help[key] || ''"
              :error="attempted && missing.includes(key) && (application || key === 'base_name') ? '请补充此项' : ''">{{ label(key) }}</FormFieldLabel>
            <BaseVisitParticipants v-if="key === 'visit_participants'" v-model="model[key]" :request="request" :disabled="loading" />
            <input v-else-if="direct && key === 'dep_id'" :value="base.dep_name || '未登记'" readonly>
            <el-select-v2 v-else-if="key === 'dep_id'" v-model="model.dep_id" clearable filterable
              :disabled="!!submitted || (application && !!base.dep_id)" :options="options.departments" :props="{ label: 'dep_name', value: 'dep_id' }"
              placeholder="请选择依托学院" @change="clearProfessions" />
            <el-select v-else-if="fields[key][1] === 'choice'" v-model="model[key]" clearable placeholder="请选择">
              <el-option v-for="value in fields[key][4] || ['是', '否']" :key="value" :label="value" :value="value" />
            </el-select>
            <el-select v-else-if="choices[key]" v-model="model[key]" clearable filterable allow-create default-first-option placeholder="选择或填写">
              <el-option v-for="value in choices[key]" :key="value" :label="value" :value="value" />
            </el-select>
            <textarea v-else-if="fields[key][1] === 'multiline'" v-model="model[key]" rows="3" :maxlength="fields[key][2] || 10000" />
            <input v-else-if="fields[key][1] === 'date'" v-model="model[key]" type="date" :min="key === 'valid_to' ? model.valid_from : undefined" :max="key === 'valid_from' ? model.valid_to : undefined" />
            <input v-else-if="['year', 'count', 'money'].includes(fields[key][1])" v-model="model[key]" type="number"
              :min="fields[key][1] === 'year' ? 2000 : 0" :max="({ year: 2100, count: 4294967295, money: 9999999999.99 })[fields[key][1]]"
              :step="fields[key][1] === 'money' ? '0.01' : '1'" :placeholder="placeholders[fields[key][1]]" />
            <input v-else v-model="model[key]" :maxlength="fields[key][2]" :readonly="((submitted || direct) && key === 'manager_name') || (application && key === 'base_name' && !!base.name)" />
            <small v-if="key.startsWith('received_') && statistics[key.slice(-4)]?.student_count != null">
              {{ statistics[key.slice(-4)].source }}　{{ statistics[key.slice(-4)].student_count }} 人
              <button v-if="model[key] == null || model[key] === ''" type="button" class="take-count" @click="model[key] = statistics[key.slice(-4)].student_count">带入</button>
            </small>
          </label>
          <label v-if="direct && active === 'main'">
            <FormFieldLabel required help="非正常基地自动停用，恢复正常后可重新启用。">启用状态</FormFieldLabel>
            <el-switch v-model="status" active-value="enabled" inactive-value="disabled" active-text="启用" inactive-text="停用" :disabled="model.base_state === '非正常'" />
          </label>
        </div>
      </section>
    </div>
    <footer class="internship-component-footer">
      <el-button :disabled="loading" @click="emit('close')">{{ readonly ? '关闭' : '取消' }}</el-button>
      <slot v-if="readonly" name="actions" />
      <div v-if="!readonly">
        <template v-if="application">
          <el-button :disabled="!ready || loading" @click="emit('submit', 'draft')">保存草稿</el-button>
          <el-button type="primary" :disabled="!ready || loading" @click="submit">提交审核</el-button>
        </template>
        <el-button v-else type="primary" :disabled="submitted?.status === 'wait' || !!submitted?.blocked" :loading="loading" @click="saveBase">{{ direct ? '保存修改' : submitted ? (submitted.exempt ? '免审变更' : '提交变更申请') : '保存基地' }}</el-button>
      </div>
    </footer>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { ElSelectV2 } from 'element-plus';
import TextTabs from './TextTabs.vue';
import { request } from '../api/client';
import BaseVisitParticipants from '../../../shared/components/base-visit/BaseVisitParticipants.vue';
import FormFieldLabel from '../../../shared/components/FormFieldLabel.vue';
import { baseProfileSections, profileValue, receptionFields, visitProfileGroups } from '../../../shared/baseProfile';

const props = defineProps({
  options: { type: Object, required: true },
  base: { type: Object, default: () => ({}) },
  source: { type: [Object, Array], default: () => ({}) },
  statistics: { type: [Object, Array], default: () => ({}) },
  submitted: Object, direct: Boolean, application: Boolean, readonly: Boolean, loading: Boolean, ready: Boolean, message: String,
});
const model = defineModel({ type: Object, required: true });
const status = defineModel('status', { type: String });
watch(() => model.value?.base_state, value => { if (props.direct && value === '非正常') status.value = 'disabled'; });
const emit = defineEmits(['close', 'submit']);
const active = ref('main');
const attempted = ref(false);
const fields = computed(() => props.options.base_profile_fields || {});
const groups = {
  main: ['基地资料', ['dep_id', 'base_name', 'base_category', 'base_level', 'declaration_year', 'base_state', 'manager_name', 'manager_phone', 'visit_participants', 'district', 'address', 'has_signboard', 'has_agreement', 'remark']],
  company: ['合作单位', ['company_name', 'unit_type', 'enterprise_level', 'industry_cobuilt', 'company_contact_name', 'company_contact_position', 'company_contact_phone']],
  teaching: ['教学安排', ['service_profession_count', 'curriculum_in_plan', 'profession_text', 'service_courses', 'teacher_count', 'external_teacher_count', 'expected_student_visits', 'expected_student_days', 'planned_content']],
};
const help = {
  profession_text: '多个专业用分号分隔，未匹配的名称保留原文。',
  expected_student_days: '可填写天数或区间。',
  base_state: '非正常基地停用后，需先更正状态再启用。',
  declaration_year: '填写 2000 至 2100 年。',
};
const placeholders = { year: '四位年份', count: '非负整数', money: '金额（元），最多两位小数' };
const choices = computed(() => ({
  base_category: props.options.base_categories || [], base_level: props.options.base_levels || [],
  base_state: ['正常', '非正常'], unit_type: ['民营企业', '政府机构', '地方国企', '中央国企', '外资企业'],
  enterprise_level: ['世界500强企业', '中国100强企业', '企事业单位', '其他', '否'],
}));
const sections = computed(() => baseProfileSections(props.options, {
  item: props.base, profile: model.value, source: props.source, reception_stats: props.statistics,
}));
const missing = computed(() => Object.keys(fields.value).filter(key => !String(model.value[key] ?? '').trim()));
const total = computed(() => {
  const keys = Object.keys(fields.value).filter(key => key.startsWith('budget_') && !missing.value.includes(key));
  if (!keys.length) return null;
  return (keys.reduce((sum, key) => sum + Math.round(Number(model.value[key]) * 100), 0) / 100).toFixed(2);
});
const tabs = computed(() => {
  const sections = Object.entries(groups).map(([key, [label, keys]]) => [key, label, keys]);
  sections.push(...visitProfileGroups(fields.value), ['budget', '经费与立项', Object.keys(fields.value).filter(k => fields.value[k][1] === 'money' || k === 'project_time')]);
  const items = sections.map(([key, label, keys]) => {
    const names = keys.filter(id => fields.value[id] && !(props.direct && id === 'visit_participants'));
    const count = names.filter(k => missing.value.includes(k)).length;
    return { key, label, names, count: props.application && count ? '缺 ' + count : null };
  });
  if (props.base.id) items.push({ key: 'records', label: '统计与记录' });
  return items;
});
const current = computed(() => tabs.value.find(tab => tab.key === active.value)?.names || []);
const label = key => fields.value[key][0].replace('经费预算-', '');
function clearProfessions() {
  model.value.profession_text = null;
  model.value.service_profession_count = null;
}
function saveBase() {
  if ((!props.base.id || props.direct || props.submitted) && !String(model.value.base_name || '').trim()) {
    attempted.value = true;
    active.value = 'main';
    return;
  }
  emit('submit');
}
function submit() {
  attempted.value = true;
  const first = tabs.value.find(tab => tab.count);
  if (first) active.value = first.key;
  else emit('submit', 'wait');
}
watch(() => props.base.id, () => { attempted.value = false; active.value = 'main'; });
</script>

<style scoped>
.profile-top { min-width: 0; background: var(--surface); }
.profile-top p, .profile-hint, .profile-records p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.6; }
.profile-top p, .profile-hint { padding: 10px 16px 0; }
.profile-top :deep(.picker) { display: grid; grid-template-columns: auto minmax(220px, 1fr); align-items: center; gap: 12px; padding: 12px 16px 0; }
.profile-records { display: grid; gap: 12px; }
.take-count { padding: 0 4px; color: var(--primary); border: 0; background: transparent; cursor: pointer; }
.visit-profile { container-type: inline-size; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.visit-profile > label { align-content: start; min-width: 0; grid-column: span 3; }
.visit-profile > label.third { grid-column: span 2; }
.visit-profile > label.span-2 { grid-column: 1 / -1; }
@container (max-width: 560px) {
  .visit-profile > label.third { grid-column: 1 / -1; }
}
.profile-section { min-width: 0; border: 1px solid var(--line); background: var(--surface); border-radius: 8px; }
.profile-section h3 { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin: 0; padding: 12px 16px; font-size: 15px; border-bottom: 1px solid var(--line); }
.profile-section small { font-weight: 400; color: var(--muted); }
.profile-values { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(220px,100%),1fr)); gap: 16px 24px; margin: 0; padding: 16px; background: var(--surface); border-radius: 8px; }
.profile-values > * { display: grid; align-content: start; gap: 5px; white-space: pre-wrap; overflow-wrap: anywhere; }
.profile-values .wide { grid-column: 1 / -1; }
.profile-values span, .profile-values dt { color: var(--muted); font-size: 13px; }
.profile-values b, .profile-values dd { margin: 0; font-size: 14px; font-weight: 500; line-height: 1.6; font-variant-numeric: tabular-nums; }
.profile-top :deep(.submission-meta) { padding: 12px 16px; display: flex; gap: 16px; align-items: center; flex-wrap: wrap; font-size: 13px; border-bottom: 1px solid var(--line); }
.profile-detail :deep(.legacy-application) { background: var(--surface); padding: 16px; overflow-wrap: anywhere; }
.profile-detail :deep(.base-workflow) { padding: 12px 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; }
</style>
