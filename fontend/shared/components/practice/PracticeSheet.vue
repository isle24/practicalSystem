<template>
  <div v-if="sheet && personal" class="personal-grade">
    <div class="pcourse-line">
      <strong>{{ meta.course_name }}</strong>
      <button type="button" :disabled="!!busy" @click="refresh">刷新</button>
    </div>
    <p class="pcourse-subtle">{{ meta.course_number }}　{{ meta.teacher_name }}</p>
    <article v-for="row in sheet.rows" :key="row.student_id">
      <p>{{ row.student_num }}　{{ row.student_name }}　{{ row.class_name }}</p>
      <strong v-if="row.exempt">免听，不计入总分</strong>
      <template v-else>
        <strong>课程总分　{{ row.total_score }}</strong>
        <dl>
          <dt>考勤（{{ sheet.rules.attendance_weight }}%）</dt><dd>{{ row.attendance_total }}</dd>
          <dt>实操平均（{{ sheet.rules.operation_weight }}%）</dt><dd>{{ row.project_total ?? '—' }}</dd>
          <dt>课程报告（{{ sheet.rules.report_weight }}%）</dt><dd>{{ row.report_score ?? '—' }}</dd>
          <dt>课堂表现</dt><dd>{{ row.performance ?? '—' }}</dd>
        </dl>
      </template>
    </article>
    <p class="pcourse-subtle">确认提交于 {{ sheet.submitted_at }}<template v-if="sheet.updated_at !== sheet.submitted_at">，最近更正于 {{ sheet.updated_at }}</template></p>
    <p v-if="issue" role="alert" class="pcourse-error">{{ issue }}</p>
  </div>
  <div v-else-if="sheet" class="gradebook-space" :aria-busy="!!busy">
    <div class="pcourse-line book-actions">
      <strong role="status">{{ dirty ? '有未保存修改' : sheet.correction_id ? '更正草稿' : sheet.status === 'accept' ? '已提交' : sheet.revision ? '草稿' : '待录入' }}</strong>
      <span class="pcourse-subtle">{{ sheet.rows.length }} 人 · 免听 {{ exemptCount }} 人
        <template v-if="summary"> · 平均分 {{ average }}</template>
        <template v-else-if="editable"> · 待补 {{ incomplete }} 人</template>
      </span>
      <input v-model.trim="filter" class="row-search" type="search" placeholder="学号、姓名、班级" aria-label="筛选学生（选填）">
      <button type="button" :disabled="!!busy" @click="refresh">刷新</button>
      <button type="button" :aria-expanded="details" @click="details = !details">{{ details ? '收起表头' : summary ? '课程信息' : '表头与扣分' }}</button>
      <PracticeGradeHistory v-if="sheet.can_history" :api="api" :offering-id="offeringId" :disabled="!!busy" :course="meta.course_name" />
      <button v-if="sheet.can_export || sheet.export_reason" type="button" :disabled="!!busy || !sheet.can_export"
        :title="sheet.export_reason || '导出全班记载表到下载中心'" @click="exportBook">导出 Excel</button>
      <template v-if="editable">
        <button v-if="sheet.correction_id" type="button" class="pcourse-negative" :disabled="!!busy" @click="discardCorrection">放弃更正草稿</button>
        <button type="button" :disabled="!!busy || !!sheet.roster_change || (correcting && !dirty)" @click="save(false)">{{ busy === 'draft' ? '保存中…' : correcting ? '保存更正草稿' : '保存草稿' }}</button>
        <button type="button" class="pcourse-primary" :disabled="!!busy || !!blockers.length || !!sheet.roster_change || (correcting && !dirty && !sheet.correction_id)"
          @click="save(true)">{{ busy === 'confirm' ? '提交中…' : correcting ? '确认更正' : '确认提交' }}</button>
      </template>
    </div>
    <p v-if="correcting" class="pcourse-subtle">可直接修改成绩，沿用提交时的名单和自动考勤。保存更正草稿不影响课程汇总，确认更正后生效并留痕。</p>
    <p v-else-if="!summary && !editable" class="pcourse-subtle">{{ sheet.status === 'accept' ? '已提交的成绩仅学校管理员和超级管理员可更正。' : '当前身份只能查看，请由本班任课教师、学校管理员或超级管理员录入。' }}</p>
    <p v-if="sheet.export_reason" class="pcourse-subtle" role="status">{{ sheet.export_reason }}</p>
    <div v-if="details" class="sheet-info">
      <div class="sheet-meta">
        <span><b>学年学期</b>{{ meta.academic_year }} 学年第 {{ meta.semester }} 学期</span>
        <span><b>课号</b>{{ meta.course_number }}</span>
        <span><b>课程名称</b>{{ meta.course_name }}</span>
        <span><b>教师</b>{{ meta.teacher_name || '—' }}　{{ meta.teacher_unit }}</span>
        <span><b>上课时间</b>{{ meta.class_time || '—' }}</span>
        <span><b>上课地点</b>{{ meta.location || '—' }}</span>
      </div>
      <div v-if="!summary" class="pcourse-line deduction-settings">
        <span>每次扣分{{ editable ? '（必填）' : '' }}</span>
        <label v-for="(label, key) in scoreLabels" :key="key">{{ key }} {{ label }}
          <input v-if="editable" v-model="sheet.rules[key]" type="text" required inputmode="decimal" :disabled="!!busy" @input="changed">
          <b v-else>{{ sheet.rules[key] }}</b> 分
        </label>
        <span class="pcourse-subtle">0 至 100 分，最多两位小数</span>
      </div>
      <span v-else>考勤 {{ sheet.rules.attendance_weight }}%　实操 {{ sheet.rules.operation_weight }}%　报告 {{ sheet.rules.report_weight }}%　{{ sheet.submitted_at }} 提交</span>
    </div>
    <div v-if="editable" class="pcourse-line mark-tools" :class="{ 'has-active-week': activeWeek }">
      <span :class="{ 'pcourse-subtle': !active }">{{ active?.label || '选中周格后可点选' }}</span>
      <button v-for="(label, key) in scoreLabels" :key="key" type="button" :disabled="!activeWeek || !!busy" @click="setMark(key)">{{ key }} {{ label }}</button>
      <button type="button" :disabled="!activeWeek || !!busy" @click="setMark('')">清除手工考勤</button>
      <span class="pcourse-subtle mark-hint">每点一次记一次。蓝色为自动记录，数字另计课堂表现</span>
      <button type="button" class="pcourse-link" @click="$emit('attendance')">签到与请假</button>
    </div>
    <nav v-if="!summary" class="pcourse-line jump-columns" aria-label="快速定位记载表列">
      <button type="button" @click="jump('student')">学生信息</button>
      <button type="button" @click="jump('week')">16 周考勤</button>
      <button type="button" @click="jump('project')">10 项实操</button>
      <button type="button" @click="jump('report')">报告与总分</button>
      <span class="pcourse-subtle">权重 {{ sheet.rules.attendance_weight || 0 }}% / {{ sheet.rules.operation_weight || 0 }}% / {{ sheet.rules.report_weight || 0 }}%</span>
      <span v-if="editable && sheet.initial_weights && !dirty" class="pcourse-subtle">
        {{ sheet.initial_weights === 'plan' ? '已沿用课程成绩方案' : '未匹配到唯一有效方案，已使用默认比例' }}，可在表头调整
      </span>
    </nav>
    <p v-if="ruleProblem || issue || activeProblem" role="alert" class="pcourse-error">{{ ruleProblem || issue || activeProblem }}</p>
    <p v-else-if="tip" class="pcourse-info" role="status">{{ tip }}</p>
    <p v-if="editable && blockers.length" class="pcourse-warn">
      {{ blockers.join('，') }}。可先存草稿，考勤会自动更新。
      <button type="button" class="pcourse-link" @click="$emit('attendance')">去处理</button>
    </p>
    <PracticeRosterChange v-if="sheet.roster_change" :change="sheet.roster_change" :can-confirm="editable"
      :api="api" :offering-id="offeringId" @confirmed="load()" />
    <datalist :id="listId"><option v-for="(label, key) in scoreLabels" :key="key" :value="key">{{ label }}</option></datalist>
    <div ref="scroll" class="gradebook-scroll" role="region" tabindex="0" aria-label="可横向和纵向滚动的成绩表" :inert="!!busy"
      @keydown="navigate" @paste="paste" @scroll="rememberScroll">
      <table :class="['gradebook-table', { 'is-summary': summary }]">
        <caption class="visually-hidden">{{ meta.course_name }}{{ summary ? '课程汇总' : '课程考核及成绩记载表（实验实训）' }}</caption>
        <thead>
          <tr>
            <th class="fixed-num" :rowspan="summary ? 1 : 2" scope="col">序号</th>
            <th class="fixed-id" :rowspan="summary ? 1 : 2" scope="col">学号</th>
            <th class="fixed-name" :rowspan="summary ? 1 : 2" scope="col">姓名</th>
            <th class="student-class" :rowspan="summary ? 1 : 2" scope="col">行政班</th>
            <template v-if="summary">
              <th v-for="title in ['考勤小计', '实操平均', '课程报告', '课堂表现', '总分']" :key="title" scope="col">{{ title }}</th>
            </template>
            <template v-else>
              <th class="exempt-option" rowspan="2" scope="col">免听</th>
              <th v-for="(label, key) in weights" :key="key" :scope="key === 'report_weight' ? 'col' : 'colgroup'"
                :colspan="key === 'report_weight' ? 1 : key === 'attendance_weight' ? 17 : 11"
                :rowspan="key === 'report_weight' ? 2 : 1" :class="{ report: key === 'report_weight' }">
                <label>
                  {{ key === 'attendance_weight' ? '考勤与课堂表现记录' : key === 'operation_weight' ? '项目（实操）成绩' : '课程报告' }}
                  <input v-if="editable" v-model="sheet.rules[key]" type="text" required inputmode="decimal"
                    :aria-label="label + '占比，必填百分数'" @input="changed">
                  <span v-else>{{ sheet.rules[key] }}</span>%
                </label>
              </th>
              <th rowspan="2" class="small-total" scope="col">课堂<br>表现</th>
              <th rowspan="2" class="final-score" scope="col">总分</th>
            </template>
          </tr>
          <tr v-if="!summary">
            <th v-for="i in weeks" :key="'w' + i" scope="col" class="week-header" :aria-label="'第 ' + i + ' 周'">{{ i }}</th>
            <th scope="col" class="subtotal">小计</th>
            <th v-for="i in projects" :key="'p' + i" scope="col" class="project-header" :aria-label="'项目 ' + i">{{ i }}</th>
            <th scope="col" class="subtotal">平均</th>
          </tr>
        </thead>
        <tbody>
          <PracticeSheetRow v-for="row in visible" :key="row.student_id" :row="row" :score="row.result" :sequence="row.sequence"
            :summary="summary" :editable="editable" :submitted="submitted" :list-id="listId" @change="changed" @activate="activate" />
        </tbody>
      </table>
      <p v-if="!visible.length" class="pcourse-empty">没有符合条件的学生</p>
    </div>
    <details v-if="editable" class="sheet-help">
      <summary>填写说明　蓝色为自动考勤。周格、免听选填。提交时有占比的实操至少填 1 项，报告有占比时必填。</summary>
      <p>比例必填，合计 100%。项目与报告 0 至 100 分，最多两位小数。空白项目不计，0 分参与平均。加权后加课堂表现，总分限 0 至 100 分，四舍五入取整。</p>
      <p>周格每点一次 J/K/C 记一次，可另填数字。如 KK+3 表示两次旷课、课堂加 3 分。课堂表现合计 ±20 分以内。免听不计分，保存后无需参加新签到。草稿中取消免听可恢复上次保存的成绩，正式提交时免听行仅保留免听标记。</p>
      <p>按 Enter 向下换行，Tab 向右，Ctrl 或 Command 加 S 保存草稿。可粘贴连续输入列，或从新版 Excel 第 1 周、第 1 项复制至报告或总分列，系统自动跳过小计。</p>
    </details>
    <p v-else class="sheet-help">总分为考勤、已填项目平均分和报告加权后加课堂表现，限 0 至 100 分，四舍五入取整。免听不计分。</p>
  </div>
  <p v-else-if="issue" class="pcourse-error" role="alert">{{ issue }} <button type="button" @click="load()">重新读取</button></p>
  <p v-else class="pcourse-empty" role="status">正在读取教学班名单…</p>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue';
import PracticeSheetRow from './PracticeSheetRow.vue';
import PracticeRosterChange from './PracticeRosterChange.vue';
import PracticeGradeHistory from './PracticeGradeHistory.vue';
import { weeks, projects, weights, scoreLabels, calculate, prepareSheet, ruleError, weekText } from './gradebook';

const props = defineProps({
  api: { type: Function, required: true },
  offeringId: { type: Number, required: true },
  cache: { type: Object, required: true },
  summary: Boolean,
  personal: Boolean,
  mobile: Boolean,
  expanded: Boolean,
});
const emit = defineEmits(['attendance', 'confirmed']);
const sheet = ref(null);
const meta = computed(() => sheet.value?.meta || {});
const dirty = ref(false);
const busy = ref('');
const issue = ref('');
const tip = ref('');
const filter = ref('');
const details = ref(false);
const submitted = ref(false);
const scroll = ref(null);
let savedScroll = { left: 0, top: 0 };
function rememberScroll(event) {
  savedScroll = { left: event.target.scrollLeft, top: event.target.scrollTop };
}
watch(() => props.expanded, () => scroll.value?.scrollTo(savedScroll), { flush: 'post' });
const active = ref(null);
const listId = useId();
const editable = computed(() => !!sheet.value?.can_edit);
const correcting = computed(() => editable.value && sheet.value.status === 'accept');
const activeWeek = computed(() => active.value && active.value.index < weeks && !active.value.row.exempt);
const activeProblem = computed(() => active.value?.row.result.errors?.[active.value.index]);
const ruleProblem = computed(() => editable.value ? ruleError(sheet.value.rules) : '');
const visible = computed(() => {
  const term = filter.value.toLowerCase();
  return sheet.value?.rows.filter(row => !term || [row.student_num, row.student_name, row.class_name]
    .some(value => value?.toLowerCase().includes(term))) || [];
});
const exemptCount = computed(() => sheet.value.rows.filter(row => row.exempt).length);
const incomplete = computed(() => sheet.value.rows.filter(row => !row.exempt && row.result.total_score == null).length);
const blockers = computed(() => {
  const messages = [...sheet.value.blockers];
  const pending = (sheet.value.pending_leave || []).filter(id => sheet.value.rows.some(row => row.student_id === id && !row.exempt));
  if (pending.length) messages.push('还有 ' + pending.length + ' 条请假待审批');
  return messages;
});
const average = computed(() => {
  const scored = sheet.value.rows.filter(row => !row.exempt && row.total_score != null);
  return scored.length ? (scored.reduce((sum, row) => sum + Number(row.total_score), 0) / scored.length).toFixed(2) : '—';
});
const cacheKey = 'draft-' + props.offeringId;
let disposed = false;
let checkingMarks = false;
let marksTimer;

function apply(data, restore = false) {
  const local = props.cache[cacheKey];
  const book = reactive(prepareSheet(data));
  book.rows.forEach((row, index) => {
    row.sequence = index + 1;
    row.result = computed(() => book.can_edit ? calculate(row, book.rules) : {
      attendance_total: row.attendance_total, project_total: row.project_total,
      performance: row.performance, total_score: row.total_score,
    });
  });
  active.value = null;
  submitted.value = false;
  dirty.value = false;
  sheet.value = book;
  if (props.mobile && !props.summary && restore) nextTick(() => jump('week'));
  if (restore && local && book.can_edit && local.revision === book.revision && local.correction_id === book.correction_id) {
    book.rules = { ...local.rules };
    const previous = new Map(local.rows.map(row => [row.student_id, row]));
    for (const row of book.rows) {
      const saved = previous.get(row.student_id);
      if (saved) { row.cells = [...saved.cells]; row.exempt = saved.exempt; }
    }
    tip.value = '已恢复本次打开页面时尚未保存的内容。请及时保存草稿。';
    changed(true);
  } else if (!props.summary) {
    if (restore && local) tip.value = '已读取服务端最新版本，之前的未保存内容与当前版本不一致。';
    delete props.cache[cacheKey];
  }
}
async function load(restore = true, previous = null) {
  if (busy.value) return;
  issue.value = tip.value = '';
  busy.value = 'load';
  try {
    const data = await props.api('gradebook', { offering_id: props.offeringId, view: props.summary ? 'summary' : 'sheet' });
    if (disposed) return;
    if (dirty.value && previous && (previous.revision !== data.revision || previous.correction_id !== data.correction_id)) {
      issue.value = '记载表已有其他更新。请先保留本页未保存的内容，再刷新查看最新版本。';
      return;
    }
    apply(data, restore);
  } catch (error) {
    issue.value = error.message;
  } finally {
    busy.value = '';
  }
}
function refresh() {
  if (!dirty.value || window.confirm('重新读取将放弃当前未保存的修改，确定继续？')) load(false);
}
async function refreshMarks() {
  const book = sheet.value;
  if (!book?.can_edit || correcting.value || busy.value || checkingMarks || document.hidden) return;
  checkingMarks = true;
  try {
    const data = await props.api('class-attendance', { offering_id: props.offeringId, view: 'marks' });
    if (disposed || book !== sheet.value || busy.value) return;
    if (book.revision !== data.revision) {
      issue.value = '记载表已有更新。请先保留未保存的内容，再刷新查看最新版本。';
      return;
    }
    if (book.roster_job_id !== data.roster_job_id) {
      await load(true, book);
      return;
    }
    book.blockers = data.blockers;
    book.pending_leave = data.pending;
    if (data.stamp === book.attendance_stamp) return;
    for (const row of book.rows) {
      const marks = data.marks[row.student_id];
      row.auto_marks = Array.from({ length: weeks }, (_, i) => marks?.[i + 1] || null);
    }
    book.attendance_stamp = data.stamp;
    tip.value = '已更新签到和请假结果，保留手工记录。';
  } catch (error) {
    if (!disposed && book === sheet.value && !busy.value) issue.value = '刷新考勤失败，' + error.message;
  } finally {
    checkingMarks = false;
  }
}
function changed(keepMessage = false) {
  if (keepMessage !== true) issue.value = tip.value = '';
  dirty.value = true;
  if (props.cache[cacheKey] !== sheet.value) props.cache[cacheKey] = sheet.value;
}
function warnBeforeLeave(event) {
  event.preventDefault();
  event.returnValue = '';
}
watch(dirty, value => {
  if (value) window.addEventListener('beforeunload', warnBeforeLeave);
  else window.removeEventListener('beforeunload', warnBeforeLeave);
});
watch(filter, () => { active.value = null; });
onMounted(() => {
  load();
  if (props.summary) return;
  document.addEventListener('visibilitychange', refreshMarks);
  marksTimer = window.setInterval(() => {
    if (sheet.value?.can_edit && !correcting.value && blockers.value.length) refreshMarks();
  }, 15000);
});
onBeforeUnmount(() => {
  disposed = true;
  window.clearInterval(marksTimer);
  document.removeEventListener('visibilitychange', refreshMarks);
  window.removeEventListener('beforeunload', warnBeforeLeave);
});

function activate(row, index, label) {
  active.value = { row, index, label };
  nextTick(() => {
    const cell = document.activeElement;
    if (cell?.dataset.col != null && scroll.value?.contains(cell)) {
      cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
}
function jump(part) {
  const region = scroll.value;
  if (!region) return;
  if (part === 'report' || part === 'student') {
    region.scrollLeft = part === 'report' ? region.scrollWidth : 0;
  } else {
    const target = region.querySelector(part === 'week' ? '.week-header' : '.project-header');
    const pinned = region.querySelector('.fixed-name');
    region.scrollLeft = target.offsetLeft - pinned.offsetWidth - parseInt(getComputedStyle(pinned).left || '0', 10);
  }
}
function focus(row, index) {
  const target = scroll.value?.querySelector('tr[data-student="' + row.student_id + '"] input[data-col="' + index + '"]');
  if (!target) return;
  target.focus({ preventScroll: true });
  target.select();
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function setMark(mark) {
  if (!activeWeek.value) return;
  const { row, index } = active.value;
  const cell = String(row.cells[index]).trim().toUpperCase();
  const previous = cell.match(/^[JKC]*/)[0];
  const value = cell.slice(previous.length);
  if (mark && value && !Number.isFinite(Number(value))) return;
  row.cells[index] = mark ? weekText(previous + mark, value) : value;
  changed();
  nextTick(() => focus(row, index));
}
function navigate(event) {
  if (editable.value && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    save(false);
    return;
  }
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.target.dataset.col == null) return;
  const key = event.key;
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(key)) return;
  const col = Number(event.target.dataset.col);
  let index = visible.value.findIndex(item => item.student_id === Number(event.target.closest('tr').dataset.student));
  let next = col;
  let direction = 0;
  if (key === 'Enter') direction = event.shiftKey ? -1 : 1;
  else if (key === 'ArrowDown') direction = 1;
  else if (key === 'ArrowUp') direction = -1;
  else next += key === 'ArrowLeft' || (key === 'Tab' && event.shiftKey) ? -1 : 1;
  if (next > weeks + projects) { next = 0; direction = 1; }
  if (next < 0) { next = weeks + projects; direction = -1; }
  if (direction) {
    do { index += direction; } while (visible.value[index]?.exempt);
  }
  if (!visible.value[index]) return;
  event.preventDefault();
  focus(visible.value[index], next);
}
function paste(event) {
  if (!editable.value || busy.value || event.target.dataset.col == null || !event.clipboardData) return;
  const text = event.clipboardData.getData('text/plain');
  if (!/[\t\n\r]/.test(text)) return;
  event.preventDefault();
  const start = Number(event.target.dataset.col);
  const rowIndex = visible.value.findIndex(item => item.student_id === Number(event.target.closest('tr').dataset.student));
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t'));
  const edits = [];
  for (const [offset, line] of lines.entries()) {
    const row = visible.value[rowIndex + offset];
    const full = start === 0 && [29, 30, 31].includes(line.length);
    const projectRange = start === weeks && [12, 13, 14].includes(line.length);
    const fields = full ? [...line.slice(0, weeks), ...line.slice(17, 27), line[28]]
      : projectRange ? [...line.slice(0, projects), line[11]] : line;
    if (!row || start + fields.length > weeks + projects + 1) {
      issue.value = '粘贴范围超过可编辑区域。请复制输入列，或从第 1 周、第 1 项开始粘贴新版表格至报告或总分的整段。';
      return;
    }
    if (row.exempt) continue;
    fields.forEach((field, column) => {
      let text = field.trim().toUpperCase();
      const auto = row.auto_marks[column];
      if (full && auto && text.startsWith(auto)) text = text.slice(auto.length);
      edits.push([row, start + column, text]);
    });
  }
  for (const [row, col, text] of edits) row.cells[col] = text;
  changed();
  tip.value = '已粘贴 ' + edits.length + ' 格，免听行已跳过。请核对后保存。';
}

async function save(confirm) {
  if (busy.value || !editable.value || sheet.value.roster_change || (confirm && blockers.value.length)) return;
  const correction = correcting.value;
  if (correction && !dirty.value && !(confirm && sheet.value.correction_id)) return;
  issue.value = tip.value = '';
  submitted.value = confirm;
  if (ruleProblem.value) { details.value = true; return; }
  const book = sheet.value;
  const rows = [];
  for (const row of book.rows) {
    const result = row.result;
    const first = Object.entries({ ...(confirm ? result.missing : {}), ...result.errors })[0];
    if (first) {
      filter.value = '';
      issue.value = row.student_name + '（' + row.student_num + '）' + first[1];
      await nextTick();
      focus(row, Number(first[0]));
      return;
    }
    const { student_id, exempt, weeks, marks, projects, report_score } = result;
    rows.push({ student_id, exempt, weeks, marks, projects, report_score });
  }
  if (confirm) {
    const operation = correction ? '确认更正' : '确认提交';
    const effect = correction ? '更正将替换正式成绩、更新课程汇总，并记录操作人和变动内容。' : '成绩直接计入课程汇总，任课教师提交后只读。';
    if (!window.confirm(operation + '「' + meta.value.course_name + '」' + meta.value.course_number + ' 全班 ' +
      rows.length + ' 人的成绩（含免听 ' + exemptCount.value + ' 人）？' + effect)) return;
  }
  busy.value = confirm ? 'confirm' : 'draft';
  try {
    const data = await props.api('save-gradebook', {
      offering_id: props.offeringId, revision: book.revision, correction_id: book.correction_id, attendance_stamp: book.attendance_stamp,
      action: correction ? (confirm ? 'correct' : 'save_correction') : busy.value,
      rules: book.rules, rows,
    }, true);
    apply(data);
    if (confirm) emit('confirmed');
    tip.value = correction
      ? (confirm ? '更正已生效，课程汇总已更新。' : '更正草稿已保存，正式成绩未变。')
      : (confirm ? '已确认提交，成绩已计入课程汇总。' : '草稿已保存，已刷新自动考勤。');
  } catch (error) {
    if (error.status === 409 && !disposed) {
      busy.value = '';
      await load(true, book);
      if (!issue.value && !sheet.value.roster_change) issue.value = '已刷新记载表，请重新核对后再操作。';
    } else issue.value = error.message;
  } finally {
    busy.value = '';
  }
}
async function discardCorrection() {
  const book = sheet.value;
  if (busy.value || !correcting.value || !book.correction_id) return;
  if (!window.confirm('放弃本班已保存的更正草稿和当前未保存的修改？将恢复显示正式成绩，操作记录仍会保留。')) return;
  busy.value = 'discard';
  issue.value = tip.value = '';
  try {
    const data = await props.api('save-gradebook', {
      offering_id: props.offeringId, revision: book.revision, correction_id: book.correction_id, action: 'discard_correction',
    }, true);
    apply(data);
    tip.value = '已放弃更正草稿，当前显示正式成绩。';
  } catch (error) {
    issue.value = error.message;
  } finally {
    busy.value = '';
  }
}
async function exportBook() {
  if (busy.value || !sheet.value?.can_export) return;
  if (dirty.value) {
    const version = sheet.value.revision ? '上次保存的成绩' : '带名单的待录入记载表';
    if (!window.confirm('尚有未保存的修改。继续将导出' + version + '，不含本次修改。确定继续？')) return;
  }
  busy.value = 'export';
  issue.value = tip.value = '';
  try {
    await props.api('export-gradebook', {
      offering_id: props.offeringId, revision: sheet.value.revision, correction_id: sheet.value.correction_id,
    }, true);
    tip.value = '已创建整班 Excel 导出任务，请到下载中心领取。';
  } catch (error) {
    issue.value = error.message;
  } finally {
    busy.value = '';
  }
}
</script>
