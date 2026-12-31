<template>
  <div class="class-attendance">
    <header class="pcourse-line attendance-bar">
      <strong>{{ student ? '我的签到与请假' : '课堂签到' }}</strong>
      <span v-if="student" class="pcourse-subtle">用手机扫描老师展示的二维码，登录本人账号后确认签到。</span>
      <span v-else-if="!page.can_manage && page.now" class="pcourse-subtle">当前为只读，已提交的教学班不能再发起签到。</span>
      <span v-if="page.now" class="pcourse-subtle">更新于 {{ page.now.slice(11) }}</span>
      <button type="button" :disabled="!!busy" @click="refresh()">刷新</button>
      <button v-if="page.can_manage" type="button" :aria-expanded="editSettings" @click="editSettings = !editSettings">考勤设置</button>
      <button v-if="page.can_manage" class="pcourse-primary" type="button" :disabled="!!busy || !page.settings?.scan_enabled || rosterBlocked"
        :title="page.settings?.scan_enabled ? '' : '请先开启并保存扫码签到'" @click="openSession">发起签到</button>
    </header>
    <p v-if="error" role="alert" class="pcourse-error">{{ error }}</p>
    <p v-else-if="message" role="status" class="pcourse-info">{{ message }}</p>
    <p v-if="page.roster_error" role="alert" class="pcourse-warn">{{ page.roster_error }}。核对后可发起新签到，已有场次仍可查看和审批。</p>
    <PracticeRosterChange v-if="page.roster_change" :api="api" :offering-id="offeringId" :change="page.roster_change"
      :can-confirm="page.can_manage" @confirmed="refresh()" />
    <form v-if="page.can_manage && editSettings" class="attendance-box" @submit.prevent="configure">
      <div class="pcourse-line">
        <label v-for="(label, key) in toggles" :key="key"><input v-model="settings[key]" type="checkbox">{{ label }}</label>
        <button type="submit" :disabled="!!busy || rosterBlocked">保存设置</button>
      </div>
      <p class="pcourse-subtle">各项均可选，设置用于本班新场次。需先开启扫码才能发起签到。请假可在场次创建后至截止前申请。</p>
    </form>
    <form v-if="creating && page.can_manage" class="attendance-box" @submit.prevent="createSession">
      <div class="pcourse-line">
        <label>教学周（必填）
          <select v-model.number="form.week_no" required>
            <option disabled value="">请选择</option>
            <option v-for="i in 16" :key="i" :value="i">第 {{ i }} 周</option>
          </select>
        </label>
        <label>开始（必填）<input v-model="form.starts_at" type="datetime-local" required></label>
        <label v-if="page.settings.late_enabled">迟到分界（必填）<input v-model="form.late_at" type="datetime-local" required></label>
        <label>截止（必填）<input v-model="form.ends_at" type="datetime-local" required></label>
      </div>
      <p class="pcourse-subtle">北京时间。{{ page.settings.late_enabled ? '从迟到分界起签到记 C。' : '截止前签到均为正常出勤。' }}
        截止时未到且未获准假记 K。{{ page.settings.leave_enabled ? '请假获批记 J。' : '本次不开放请假。' }}
        名单不含已保存的免听学生，同周多次课请分别发起。</p>
      <div class="pcourse-line">
        <button class="pcourse-primary" :disabled="!!busy || rosterBlocked" type="submit">创建场次并展示签到码</button>
        <button type="button" @click="creating = false">取消</button>
      </div>
    </form>
    <p v-if="!page.items.length && !error" class="pcourse-empty">{{ busy ? '正在读取签到…' : student ? '暂无签到场次。老师发起后，可在这里查看考勤和申请请假。' : '暂无签到场次。' }}</p>
    <div v-else-if="student" class="class-sessions-student">
      <article v-for="item in page.items" :key="item.id" class="attendance-box">
        <header class="pcourse-line"><strong>{{ item.course_name }} · 第 {{ item.week_no }} 周</strong>
          <span :class="statusClass(item)">{{ resultText(item) }}</span>
        </header>
        <p class="pcourse-subtle">{{ item.course_number }}　{{ item.location }}</p>
        <p>{{ timeRange(item) }}{{ item.late_at ? '　' + item.late_at.slice(11, 16) + ' 起记迟到' : '' }}</p>
        <p v-if="item.signed_at">签到时间 {{ item.signed_at }}</p>
        <p v-if="item.leave_status">请假{{ leaveNames[item.leave_status] }}　{{ item.leave_reason }}
          <span v-if="item.opinion">（审批意见　{{ item.opinion }}）</span>
        </p>
        <template v-if="item.state !== 'closed' && !item.result && !item.leave_status && item.leave_enabled">
          <form v-if="applying === item.id" @submit.prevent="applyLeave(item)">
            <label class="attendance-reason">请假原因（必填，1 至 500 字）
              <textarea v-model.trim="reason" maxlength="500" rows="3" required></textarea>
            </label>
            <div class="pcourse-line">
              <button class="pcourse-primary" type="submit" :disabled="!!busy || !reason">提交申请</button>
              <button type="button" @click="applying = 0">取消</button>
            </div>
          </form>
          <div v-else><button type="button" @click="applying = item.id; reason = ''">申请请假</button></div>
        </template>
        <small v-else-if="item.leave_status === 'wait'">待审批期间到课签到将撤回申请。截止未到先记 K，获批后自动改记 J。</small>
        <small v-else-if="item.state !== 'closed' && !item.result && !item.leave_enabled">本次未开放请假</small>
      </article>
    </div>
    <div v-else-if="page.items.length" class="attendance-columns">
      <nav class="session-picker" aria-label="签到场次">
        <button v-for="item in page.items" :key="item.id" type="button" :aria-pressed="item.id === selected" :disabled="!!busy" @click="selectSession(item.id)">
          <strong>第 {{ item.week_no }} 周 · {{ states[item.state] }}</strong>
          <span>{{ timeRange(item) }}</span>
          <span>已到 {{ item.counts.signed }}/{{ item.counts.total }}　请假 {{ item.counts.leave }}
            <b v-if="item.counts.waiting" class="pcourse-warn">　待审 {{ item.counts.waiting }}</b>
          </span>
        </button>
      </nav>
      <section v-if="current" class="session-content">
        <header class="pcourse-line">
          <strong>第 {{ current.week_no }} 周 · {{ states[current.state] }}</strong>
          <span>{{ timeRange(current) }}</span>
          <button v-if="page.can_manage && current.state !== 'closed'" type="button" class="pcourse-primary" :disabled="!!busy" @click="showCode">
            {{ scanUrl ? '更新签到码' : '展示签到码' }}
          </button>
          <button v-if="page.can_manage && current.state !== 'closed' && !current.counts.signed && !current.counts.leave && !current.counts.waiting"
            type="button" :disabled="!!busy" @click="cancelSession">取消场次</button>
        </header>
        <p class="pcourse-subtle">{{ current.late_at ? current.late_at + ' 起记迟到' : '不区分迟到' }}　{{ current.leave_enabled ? '允许请假' : '未开放请假' }}</p>
        <div v-if="scanUrl && current.state !== 'closed'" class="attendance-box attendance-qr">
          <QRCode :value="scanUrl" :size="280" label="本场签到二维码" />
          <strong>{{ current.course_name }} · 第 {{ current.week_no }} 周</strong>
          <span>{{ current.state === 'scheduled' ? '开始后可扫码签到' : '请用手机扫码签到' }} · {{ current.ends_at.slice(11, 16) }} 截止</span>
          <button type="button" @click="scanUrl = ''">收起二维码</button>
        </div>
        <div class="pcourse-line">
          <strong>应到 {{ current.counts.total }}</strong>
          <span>已到 {{ current.counts.signed }}（迟到 {{ current.counts.late }}）</span>
          <span>请假 {{ current.counts.leave }}</span>
          <span>{{ current.state === 'closed' ? '旷课' : '未到' }} {{ current.counts.total - current.counts.signed - current.counts.leave }}</span>
          <label><input v-model="pendingOnly" type="checkbox">只看待审 {{ current.counts.waiting }}</label>
        </div>
        <div class="attendance-records">
          <article v-for="row in visibleRecords" :key="row.student_id">
            <div class="pcourse-line">
              <strong>{{ row.student_name }}</strong><span class="pcourse-subtle">{{ row.student_num }}</span>
              <span :class="statusClass(row)">{{ resultText(row) }}</span>
              <span v-if="row.signed_at">{{ row.signed_at.slice(11) }}</span>
              <span v-if="row.leave_status">请假{{ leaveNames[row.leave_status] }}</span>
            </div>
            <p v-if="row.leave_reason">{{ row.applied_at }} 申请　{{ row.leave_reason }}</p>
            <p v-if="row.opinion">审批意见　{{ row.opinion }}</p>
            <div v-if="page.can_manage && row.leave_status === 'wait'" class="pcourse-line">
              <input v-model.trim="opinions[row.student_id]" type="text" placeholder="审批意见（选填，最多 300 字）" maxlength="300" :aria-label="row.student_name + ' 请假审批意见（选填）'">
              <button type="button" :disabled="!!busy" class="pcourse-primary" @click="review(row, 'accept')">通过</button>
              <button type="button" :disabled="!!busy" class="pcourse-negative" @click="review(row, 'refuse')">不通过</button>
            </div>
          </article>
          <p v-if="pendingOnly && !visibleRecords.length" class="pcourse-empty">暂无待审批请假</p>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import QRCode from '../QRCode.vue';
import PracticeRosterChange from './PracticeRosterChange.vue';

const props = defineProps({
  api: { type: Function, required: true },
  offeringId: Number,
  student: Boolean,
  mobile: Boolean,
});
const toggles = { scan_enabled: '扫码签到', late_enabled: '自动判迟到', leave_enabled: '允许请假' };
const states = { scheduled: '未开始', open: '签到中', closed: '已截止' };
const leaveNames = { wait: '待审批', accept: '已通过', refuse: '未通过', withdrawn: '已撤回' };
const page = ref({ items: [], details: [] });
const rosterBlocked = computed(() => !!(page.value.roster_change || page.value.roster_error));
const settings = ref({});
const editSettings = ref(false);
const creating = ref(false);
const busy = ref('');
const selected = ref(0);
const scanUrl = ref('');
const pendingOnly = ref(false);
const opinions = ref({});
const applying = ref(0);
const reason = ref('');
const message = ref('');
const error = ref('');
const form = reactive({ week_no: '', starts_at: '', late_at: '', ends_at: '' });
const current = computed(() => page.value.items.find(item => item.id === selected.value));
const visibleRecords = computed(() => page.value.details.filter(item => !pendingOnly.value || item.leave_status === 'wait'));
let generation = 0;
let timer;
let clockOffset = 0;

function resultText(item) {
  return { K: 'K 旷课', J: 'J 请假', C: 'C 迟到', present: '正常签到' }[item.result]
    || (item.state === 'scheduled' ? '未开始' : '未签到');
}
function statusClass(item) {
  return { K: 'pcourse-error', C: 'pcourse-warn', present: 'pcourse-info' }[item.result];
}
function timeRange(item) {
  return item.starts_at.slice(0, 16) + ' 至 ' + (item.ends_at.slice(0, 10) === item.starts_at.slice(0, 10)
    ? item.ends_at.slice(11, 16) : item.ends_at.slice(0, 16));
}
async function refresh(silent = false, id = selected.value) {
  if (busy.value && silent) return;
  const request = ++generation;
  if (!silent) { busy.value = 'load'; error.value = ''; }
  try {
    const data = await props.api('class-attendance', { offering_id: props.offeringId, session_id: id });
    if (request !== generation) return;
    const first = !page.value.now;
    page.value = data;
    clockOffset = Date.parse(data.now.replace(' ', 'T') + 'Z') - Date.now();
    if (data.session_id !== selected.value) {
      selected.value = data.session_id;
      opinions.value = {};
      pendingOnly.value = false;
      scanUrl.value = '';
    }
    if (current.value?.state === 'closed') scanUrl.value = '';
    if (first || !editSettings.value) settings.value = { ...data.settings };
    if (first && data.can_manage && !data.settings.scan_enabled) editSettings.value = true;
  } catch (e) {
    if (request === generation) error.value = e.message;
  } finally {
    if (request === generation && !silent) busy.value = '';
  }
}
function selectSession(id) {
  if (id !== selected.value) refresh(false, id);
}
function openSession() {
  const start = Date.now() + clockOffset;
  const time = min => new Date(start + min * 60000).toISOString().slice(0, 16);
  Object.assign(form, { week_no: '', starts_at: time(0), late_at: time(5), ends_at: time(15) });
  creating.value = true;
  editSettings.value = false;
  error.value = message.value = '';
}
async function run(action, args, success, after) {
  if (busy.value) return;
  generation++;
  busy.value = action;
  error.value = message.value = '';
  try {
    const path = props.student ? 'join-class-attendance' : 'manage-class-attendance';
    const data = await props.api(path, { offering_id: props.offeringId, action, ...args }, true);
    message.value = success;
    if (after) after(data);
    if (action !== 'code') await refresh(false, data.session_id || selected.value);
    return data;
  } catch (e) {
    if (e.status === 409) await refresh();
    error.value = e.message;
  } finally {
    busy.value = '';
  }
}
function configure() {
  run('settings', { settings: settings.value }, '本班考勤设置已保存。', () => {
    editSettings.value = false;
    creating.value = false;
  });
}
async function createSession() {
  const data = await run('create', { ...form }, '场次已创建。', () => { creating.value = false; });
  if (data && selected.value === data.session_id) showCode();
}
function showCode() {
  run('code', { session_id: selected.value }, '请展示此码。重新生成后原码会失效。', data => { scanUrl.value = data.scan_url; });
}
function cancelSession() {
  if (!window.confirm('确定取消这场签到？取消的场次不计入考勤。')) return;
  run('cancel', { session_id: selected.value }, '场次已取消。');
}
function applyLeave(item) {
  run('leave', { session_id: item.id, reason: reason.value }, '申请已提交，请等候任课教师审批。', () => {
    applying.value = 0;
    reason.value = '';
  });
}
function review(row, status) {
  const label = status === 'accept' ? '通过' : '不通过';
  if (!window.confirm('确定' + label + row.student_name + '第 ' + current.value.week_no + ' 周本次课的请假申请？')) return;
  run('review', { session_id: selected.value, student_id: row.student_id, status, opinion: opinions.value[row.student_id] || '' },
    row.student_name + '的请假申请已处理。', () => { delete opinions.value[row.student_id]; });
}
function refreshVisible() {
  if (!document.hidden) refresh(true);
}
onMounted(() => {
  refresh();
  document.addEventListener('visibilitychange', refreshVisible);
  timer = window.setInterval(() => {
    if (!document.hidden && !busy.value && page.value.items.some(item => item.state !== 'closed' || item.leave_status === 'wait' || item.counts?.waiting)) refresh(true);
  }, 15000);
});
onBeforeUnmount(() => {
  generation++;
  document.removeEventListener('visibilitychange', refreshVisible);
  clearInterval(timer);
});
</script>
