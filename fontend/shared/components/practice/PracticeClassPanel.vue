<template>
  <section class="pcourse" :class="{ 'is-mobile': mobile }" :aria-label="view === 'attendance' ? '教学班考勤' : '教学班成绩'">
    <form v-if="needsSelector" class="pcourse-line class-select" @submit.prevent="view !== 'sheet' && loadOptions()">
      <template v-if="view === 'sheet'">
        <div class="sheet-class-picker">
          <label :for="pickerId">教学班（必选）</label>
          <PagedChoice :id="pickerId" :key="moduleType + ':' + role" label="教学班" required :disabled="pending || !!notice"
            :model-value="offeringId || ''" :selected-label="selectedLabel" :load-page="searchClasses" :to-option="classOption"
            placeholder="输入课程、课号或教师搜索" empty-text="没有匹配的可选教学班" more-text="加载更多教学班" @select="choose" />
        </div>
        <span class="pcourse-subtle">{{ more ? '默认 10 条，' : '' }}可搜课程、课号或教师</span>
      </template>
      <template v-else>
        <label>
          <span>教学班</span>
          <select :value="offeringId || ''" :disabled="pending || !options.length" required aria-label="教学班，必选"
            @change="choose(options.find(item => item.id === Number($event.target.value)))">
            <option disabled value="">{{ pending ? '读取中…' : '请选择教学班（必选）' }}</option>
            <option v-for="item in options" :key="item.id" :value="item.id" :disabled="!!item.disabled_reason">
              {{ item.academic_year }}-{{ item.semester }}　{{ item.course_name }}　{{ item.course_number }}
              {{ item.teacher_name || '' }}{{ item.disabled_reason ? ' · ' + item.disabled_reason : item.status === 'accept' ? ' · 已提交' : '' }}
            </option>
          </select>
        </label>
        <input v-model.trim="search" type="search" placeholder="课程、课号或教师" aria-label="查找教学班（选填）">
        <button type="submit" :disabled="pending">查找</button>
        <button v-if="search || filtered" type="button" :disabled="pending" @click="search = ''; loadOptions()">重置</button>
      </template>
      <button v-if="canExpand && view !== 'attendance' && offeringId && role !== 'student'" type="button" aria-haspopup="dialog"
        :disabled="pending" @click="dialog.showModal(); expanded = true">展开表格</button>
      <span v-if="view !== 'sheet' && more" class="pcourse-subtle">仅显示前 100 个，请缩小查找范围</span>
    </form>
    <dialog ref="dialog" class="pcourse-modal" aria-label="教学班成绩表" @close="expanded = false">
      <form method="dialog" class="pcourse-line">
        <h1>{{ selected?.course_name }}　{{ selected?.course_number }}</h1>
        <button type="submit" autofocus>收起表格</button>
      </form>
      <div ref="large" class="pcourse is-expanded" :class="{ 'is-mobile': mobile }"></div>
    </dialog>
    <p v-if="notice" role="alert" class="pcourse-error">{{ notice }} <button type="button" @click="loadOptions()">重新读取</button></p>
    <p v-else-if="needsSelector && !offeringId" class="pcourse-empty" role="status">
      {{ pending ? '正在读取教学班…' : unavailable }}
    </p>
    <PracticeAttendance v-if="view === 'attendance' && (!needsSelector || offeringId)"
      :key="offeringId" :api="api" :offering-id="offeringId" :student="role === 'student'" :mobile="mobile" />
    <Teleport v-else-if="view !== 'attendance' && offeringId && large" :to="large" :disabled="!expanded">
      <PracticeSheet :key="view + ':' + offeringId" :api="api" :offering-id="offeringId" :summary="view === 'summary'"
        :personal="role === 'student'" :cache="cache" :mobile="mobile" :expanded="expanded" @confirmed="confirmed" @attendance="attendance" />
    </Teleport>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue';
import PagedChoice from '../PagedChoice.vue';
import { classApi } from './gradebook';
import PracticeSheet from './PracticeSheet.vue';
import PracticeAttendance from './PracticeAttendance.vue';

const props = defineProps({
  request: { type: Function, required: true },
  role: { type: String, required: true },
  view: { type: String, required: true },
  moduleType: { type: String, default: 'all' },
  mobile: Boolean,
  cache: { type: Object, required: true },
});
const emit = defineEmits(['attendance', 'confirmed']);
const canExpand = typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';
const dialog = ref(null);
const large = ref(null);
const expanded = ref(false);
const api = (...args) => classApi(props.request, props.moduleType)(...args);
const pickerId = useId();
const options = ref([]);
const selected = ref(null);
const offeringId = computed(() => selected.value?.id || 0);
const selectedLabel = computed(() => {
  if (!selected.value) return '';
  const { label, detail } = classOption(selected.value);
  return [label, detail].filter(Boolean).join(' · ');
});
const pending = ref(false);
const search = ref('');
const more = ref(false);
const filtered = ref(false);
const notice = ref('');
const needsSelector = computed(() => props.view !== 'attendance' || props.role !== 'student');
const unavailable = computed(() => {
  if (options.value.length) return options.value.find(item => item.disabled_reason)?.disabled_reason || '请选择教学班';
  if (filtered.value) return '没有匹配的教学班，请更换关键词。';
  if (props.view === 'summary') return '暂无已确认的教学班成绩。在记载表确认提交后，成绩会显示在这里。';
  return '暂无可用的实验实训教学班。请核对教务同步中的教学班、学期和任课教师工号。';
});
function classOption(item) {
  return {
    value: item.id,
    label: [item.course_name, item.course_number].filter(Boolean).join(' · '),
    detail: [item.academic_year + ' 第' + item.semester + '学期', item.teacher_name, item.status === 'accept' && '已提交'].filter(Boolean).join(' · '),
  };
}
let nextOffset = 0;
async function searchClasses({ keyword, page }, signal) {
  if (!keyword) {
    const items = selected.value
      ? [selected.value, ...options.value.filter(item => item.id !== offeringId.value)]
      : options.value;
    return { items: items.slice(0, 10), pagination: { has_more: false } };
  }
  const result = await api('gradebook-options', { view: 'sheet', keyword, offset: page === 1 ? 0 : nextOffset }, false, signal);
  if (!signal.aborted) nextOffset = result.next_offset;
  return { items: result.items.filter(item => !item.disabled_reason), pagination: { has_more: result.more && result.next_offset != null } };
}
function choose(item) {
  if (item?.disabled_reason) return;
  selected.value = item || null;
  if (!item) return;
  if (props.view === 'summary') props.cache.summaryOfferingId = item.id;
  else props.cache.offeringId = item.id;
}
function confirmed() {
  if (selected.value) selected.value.status = 'accept';
  const original = options.value.find(item => item.id === offeringId.value);
  if (original) original.status = 'accept';
  props.cache.summaryOfferingId = offeringId.value;
  emit('confirmed');
}
function attendance() {
  if (dialog.value.open) dialog.value.close();
  emit('attendance');
}
let generation = 0;
async function loadOptions() {
  const request = ++generation;
  if (!needsSelector.value) return;
  pending.value = true;
  notice.value = '';
  const keyword = search.value;
  const preferred = (props.view === 'summary' && props.cache.summaryOfferingId) || props.cache.offeringId || 0;
  try {
    const result = await api('gradebook-options', { view: props.view, keyword, preferred_id: preferred });
    if (request !== generation) return;
    const available = result.items.filter(item => !item.disabled_reason);
    options.value = props.view === 'sheet' ? available : result.items;
    filtered.value = !!keyword;
    more.value = result.more;
    choose(available.find(item => item.id === preferred) || available[0]);
  } catch (error) {
    if (request === generation) notice.value = error.message;
  } finally {
    if (request === generation) pending.value = false;
  }
}
watch(() => [props.view, props.moduleType, props.role], () => {
  options.value = [];
  selected.value = null;
  more.value = false;
  filtered.value = false;
  search.value = '';
  notice.value = '';
  loadOptions();
}, { immediate: true });
onBeforeUnmount(() => { generation++; });
</script>

<style src="./practice-class.css"></style>
