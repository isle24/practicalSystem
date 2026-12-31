<template>
  <section class="visit-calendar" :class="{ mobile }" :aria-busy="calendar.loading">
    <div class="workspace-grid">
      <section class="month-pane">
        <header class="calendar-tools">
          <div class="nav">
            <label class="month-label">
              {{ selected.getFullYear() }}年{{ selected.getMonth() + 1 }}月 <ChevronDown :size="15" />
              <input type="month" aria-label="选择月份" min="2000-01" max="2999-12" :value="month"
                @click="$event.target.showPicker?.()" @change="chooseMonth($event.target.value)">
            </label>
            <button type="button" aria-label="上个月" :disabled="month === '2000-01'" @click="shiftMonth(-1)"><ChevronLeft :size="16" /></button>
            <button type="button" aria-label="下个月" :disabled="month === '2999-12'" @click="shiftMonth(1)"><ChevronRight :size="16" /></button>
            <button type="button" @click="pick(localDate())">今天</button>
          </div>
          <button type="button" class="pending-toggle pending_time" :aria-pressed="calendar.pending"
            :disabled="!calendar.pending && !pending.length" @click="calendar.pending ? pick(calendar.date) : choose(pending[0])">
            <Clock3 :size="15" /> 待填时间 {{ pending.length }}
          </button>
        </header>
        <div class="legend">
          <span v-if="calendar.loading" role="status">正在读取走访安排…</span>
          <span v-else-if="calendar.error" role="alert">{{ calendar.error }} <button type="button" @click="emit('refresh')">重试</button></span>
          <template v-else>
            <span v-for="item in legend" :key="item.value" :class="item.value"><i />{{ item.label }} {{ item.count }}</span>
            <span v-if="hasConflict" class="warning"><TriangleAlert :size="14" />时间冲突</span>
            <span v-if="!legend.length">本月暂无匹配的走访安排</span>
          </template>
        </div>
        <div ref="grid" class="month-grid" :style="{ '--weeks': days.length / 7 }">
          <div v-for="w in weekdays" :key="w" class="weekday">{{ w }}</div>
          <div v-for="day in days" :key="day.date" class="day"
            :class="{ outside: !day.inMonth, chosen: !calendar.pending && day.date === calendar.date, today: day.date === today }">
            <button type="button" class="day-hit" :aria-label="day.date + '，' + day.items.length + ' 项走访'"
              :aria-pressed="!calendar.pending && day.date === calendar.date" :aria-current="day.date === today ? 'date' : undefined"
              :disabled="day.date < '2000-01-01' || day.date > '2999-12-31'"
              :title="canCreate ? '双击新增走访安排' : undefined"
              @click="$event.detail < 2 && pick(day.date)" @dblclick="canCreate && emit('create', calendar.date)" />
            <div class="day-heading">
              <span>{{ day.number }}</span><small v-if="day.date === today">今天</small>
              <TriangleAlert v-if="day.conflict" class="warning" :size="14" aria-label="人员时间冲突" />
            </div>
            <button v-for="row in day.shown" :key="row.id" type="button" class="event" :class="[row.status, { focused: activeId === row.id }]"
              :title="[timeText(row), row.base_name, row.teacher_name, statusLabel[row.status]].filter(Boolean).join(' · ')" @click="choose(row)">
              <time>{{ row.start_time?.slice(0, 5) }}</time><span>{{ row.base_name }}</span>
            </button>
            <button v-if="day.items.length > 2" type="button" class="more" @click="choose(day.items.find(row => !day.shown.includes(row)))">还有 {{ day.items.length - 2 }} 项</button>
            <span class="dots"><i v-for="row in day.items.slice(0, 3)" :key="row.id" :class="row.status" /></span>
          </div>
        </div>
      </section>
      <section class="agenda" aria-label="走访事项">
        <header class="agenda-head">
          <strong>{{ calendar.pending ? '待填时间' : dayLabel }}</strong>
          <span>共 {{ agenda.length }} 项</span>
          <div class="nav">
            <button v-if="calendar.pending" type="button" aria-label="返回当日安排" @click="pick(calendar.date)"><X :size="16" /></button>
            <template v-else>
              <button type="button" aria-label="上一天" :disabled="calendar.date === '2000-01-01'" @click="shiftDay(-1)"><ChevronLeft :size="16" /></button>
              <button type="button" aria-label="下一天" :disabled="calendar.date === '2999-12-31'" @click="shiftDay(1)"><ChevronRight :size="16" /></button>
            </template>
          </div>
        </header>
        <div ref="stream" class="agenda-stream">
          <p v-if="calendar.pending && pending.length" class="hint">
            {{ pending.some(row => row.can_schedule) ? '打开「查看详情」可补填走访日期和起止时间。' : '确定走访时间后，安排将显示在对应日期。' }}
          </p>
          <p v-if="!calendar.loading && !calendar.error && !agenda.length" class="hint">
            {{ calendar.pending ? '暂无待填时间的安排' : '当天暂无走访安排' }}
          </p>
          <article v-for="row in agenda" :key="row.id" :class="[row.status, { active: activeId === row.id }]">
            <button class="entry" type="button" aria-haspopup="dialog" @click="act('detail', row)">
              <span class="when"><Clock3 :size="15" /><time>{{ timeText(row) }}</time><span class="badge">{{ statusLabel[row.status] }}</span></span>
              <strong>{{ row.base_name }}</strong>
              <span class="fact"><UserRound :size="15" />{{ [row.teacher_name, row.teacher_department].filter(Boolean).join(' · ') || '未指定负责教师' }}</span>
              <span v-if="activeId === row.id" class="fact"><MapPin :size="15" />{{ row.base_address || '未填写基地地址' }}</span>
              <span v-if="activeId === row.id && row.participant_names?.length" class="fact"><UsersRound :size="15" />走访人员　{{ row.participant_names.join('、') }}</span>
              <span v-if="row.verification_assignee_name || row.situation_assignee_name" class="fact">
                检查　{{ row.verification_assignee_name || '未指定' }}　·　记录　{{ row.situation_assignee_name || '未指定' }}
              </span>
              <span v-if="row.visit_ended && row.can_record" class="fact">已过原定走访时间，未提交的项目可补填</span>
              <span v-if="row.conflict_count" class="fact warning"><TriangleAlert :size="15" />{{ row.conflict_count }} 项人员时间冲突，请调整时间</span>
            </button>
            <footer class="agenda-actions">
              <button type="button" @click="act('detail', row)">查看详情</button>
              <button v-if="canManage && row.can_assign" type="button" @click="act('assign', row)">修改安排</button>
              <template v-if="row.can_record || row.record_status">
                <button v-for="(name, part) in visitParts" :key="part" type="button" :title="partAction(row, part)"
                  :aria-label="partAction(row, part)" :class="{ emphasized: canEditPart(row, part) }" @click="act('record', row, part)">{{ name }}</button>
              </template>
              <button v-if="canManage && row.can_cancel" type="button" class="danger" @click="act('cancel', row)">取消安排</button>
            </footer>
          </article>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { ChevronDown, ChevronLeft, ChevronRight, Clock3, MapPin, TriangleAlert, UserRound, UsersRound, X } from '@lucide/vue';
import { canEditPart, partAction, visitParts } from '../baseVisitRecords';
import { localDate, visitStatuses } from '../baseVisitCalendar';

const props = defineProps({
  calendar: { type: Object, required: true },
  mobile: Boolean,
  canCreate: Boolean,
  canManage: { type: Boolean, default: true },
});
const emit = defineEmits(['locate', 'action', 'create', 'refresh']);
const grid = ref(null);
const stream = ref(null);
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const statusLabel = Object.fromEntries(visitStatuses.map(item => [item.value, item.label]));
const today = localDate();
const selected = computed(() => new Date(props.calendar.date + 'T12:00:00'));
const month = computed(() => props.calendar.date.slice(0, 7));
const dayLabel = computed(() => {
  const date = selected.value;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[(date.getDay() + 6) % 7]}`;
});
const pending = computed(() => props.calendar.items.filter(row => row.status === 'pending_time'));
const grouped = computed(() => {
  const map = new Map();
  for (const row of props.calendar.items) {
    if (!row.visit_date) continue;
    if (!map.has(row.visit_date)) map.set(row.visit_date, []);
    map.get(row.visit_date).push(row);
  }
  return map;
});
const legend = computed(() => visitStatuses.slice(1).map(item => ({
  ...item, count: props.calendar.items.filter(row => row.status === item.value).length,
})).filter(item => item.count));
const hasConflict = computed(() => props.calendar.items.some(row => row.conflict_count));
const agenda = computed(() => props.calendar.pending ? pending.value : grouped.value.get(props.calendar.date) || []);
const activeId = computed(() => agenda.value.find(row => row.id === props.calendar.id)?.id ?? agenda.value[0]?.id);
const days = computed(() => {
  const year = selected.value.getFullYear();
  const index = selected.value.getMonth();
  const offset = (new Date(year, index, 1).getDay() + 6) % 7;
  const length = Math.ceil((offset + new Date(year, index + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length }, (_, position) => {
    const d = new Date(year, index, 1 - offset + position);
    const date = localDate(d);
    const items = grouped.value.get(date) || [];
    const shown = items.slice(0, 2);
    const focused = items.find(row => row.id === activeId.value);
    if (focused && !shown.includes(focused)) shown[1] = focused;
    return { date, inMonth: index === d.getMonth(), number: d.getDate(), items, shown, conflict: items.some(row => row.conflict_count) };
  });
});

watch([grid, () => props.calendar.date, () => props.calendar.pending], ([element]) => {
  if (element && element.scrollHeight > element.clientHeight) element.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
}, { flush: 'post' });

watch(activeId, () => {
  if (props.mobile && !props.calendar.id) return;
  stream.value?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}, { flush: 'post' });

function timeText(row) {
  return [row.start_time, row.end_time].filter(Boolean).map(value => value.slice(0, 5)).join(' – ') || '未设时间';
}

function choose(row) {
  emit('locate', row);
}

function act(action, row, part) {
  choose(row);
  emit('action', action, row, part);
}

function pick(date) {
  emit('locate', { visit_date: date });
}

function shiftDay(step) {
  const date = new Date(selected.value);
  date.setDate(date.getDate() + step);
  pick(localDate(date));
}

function chooseMonth(value) {
  if (!value || value < '2000-01' || value > '2999-12') return;
  const date = new Date(value + '-01T12:00:00');
  date.setMonth(date.getMonth() + 1, 0);
  date.setDate(Math.min(date.getDate(), selected.value.getDate()));
  pick(localDate(date));
}

function shiftMonth(step) {
  const date = new Date(selected.value);
  date.setMonth(date.getMonth() + step, 1);
  chooseMonth(localDate(date).slice(0, 7));
}
</script>

<style scoped>
.visit-calendar {
  --vc-text: var(--text); --vc-muted: var(--muted); --vc-bg: var(--surface);
  --vc-raised: var(--surface-2); --vc-line: var(--line); --vc-primary: var(--primary);
  --vc-ink: var(--primary-ink, var(--primary)); --vc-positive: var(--green);
  --vc-alert: var(--amber); --vc-danger: var(--danger);
  container-type: size;
  min-width: 0;
  min-height: 0;
  color: var(--vc-text);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
  overflow: auto;
}
.visit-calendar.mobile {
  container-type: inline-size;
  --vc-text: var(--app-text); --vc-muted: var(--app-text-secondary); --vc-bg: var(--app-surface);
  --vc-raised: var(--app-surface-muted); --vc-line: var(--app-line); --vc-primary: var(--app-primary);
  --vc-ink: var(--app-primary); --vc-positive: var(--app-success);
  --vc-alert: var(--app-warning); --vc-danger: var(--app-danger);
  overflow: visible;
}
:root[data-theme="dark"] .visit-calendar { --vc-ink: var(--ui-primary-ink); }
.workspace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(314px, 28%, 380px);
  gap: 16px;
  height: 100%;
}
.month-pane, .agenda { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
button { padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
button:disabled { cursor: default; opacity: .55; }
button:focus-visible, .month-label:focus-within { outline: 2px solid var(--vc-primary); outline-offset: -2px; }
svg { flex: none; }
.calendar-tools, .nav, .month-label, .legend, .legend span, .agenda-head, .when, .fact, .agenda-actions, .day-heading, .dots {
  display: flex; align-items: center; gap: 6px;
}
.calendar-tools, .agenda-head { min-height: 36px; justify-content: space-between; flex-wrap: wrap; }
.month-label { position: relative; margin-right: 6px; font-weight: 650; font-size: 18px; }
.month-label input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.nav button, .pending-toggle {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 1px solid var(--vc-line); border-radius: 6px; min-width: 30px; min-height: 30px; padding: 0 7px;
}
.nav button:hover:not(:disabled), .day:hover { background: var(--vc-raised); }
.scheduled { --tone: var(--vc-ink); }
.completed { --tone: color-mix(in srgb, var(--vc-positive) 80%, var(--vc-text)); }
.cancelled { --tone: var(--vc-muted); }
.pending_time { --tone: var(--vc-alert); }
.pending-toggle, .badge, .event {
  color: var(--tone); background: color-mix(in srgb, var(--tone) 10%, var(--vc-bg));
}
.pending-toggle { border-color: color-mix(in srgb, var(--tone) 28%, var(--vc-bg)); }
.pending-toggle[aria-pressed=true], .pending-toggle:hover:not(:disabled) { border-color: var(--tone); }
.legend { flex-wrap: wrap; gap: 4px 16px; min-height: 32px; font-size: 12px; color: var(--vc-muted); }
.legend button { color: var(--vc-ink); }
i { width: 7px; height: 7px; border-radius: 50%; background: var(--tone); }
.month-grid {
  flex: 1; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: 32px repeat(var(--weeks), minmax(92px, 1fr));
  border: 1px solid var(--vc-line); border-radius: 9px; gap: 1px;
  background: var(--vc-line); overflow: clip; min-height: max-content;
}
.weekday { text-align: center; line-height: 32px; color: var(--vc-muted); background: var(--vc-raised); }
.day { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 4px; background: var(--vc-bg); }
.day:nth-child(7n), .day:nth-child(7n - 1) { background: color-mix(in srgb, var(--vc-raised) 55%, var(--vc-bg)); }
.day.outside { color: var(--vc-muted); background: var(--vc-raised); }
.day.chosen { background: color-mix(in srgb, var(--vc-primary) 6%, var(--vc-bg)); }
.chosen::after { content: ''; position: absolute; inset: 0; border: 2px solid var(--vc-primary); border-radius: 6px; pointer-events: none; }
.day-hit { position: absolute; inset: 0; width: 100%; height: 100%; }
.day-heading, .dots { pointer-events: none; }
.day-heading span { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; font-weight: 600; }
.day-heading small { font-size: 12px; color: var(--vc-ink); }
.today .day-heading span { color: var(--vc-ink); border: 1px solid var(--vc-primary); }
.chosen .day-heading span { color: var(--primary-contrast, #fff); background: var(--vc-primary); }
.day-heading svg { margin-left: auto; }
.event {
  position: relative; display: flex; gap: 4px; align-items: center; min-width: 0;
  border-left: 3px solid var(--tone); border-radius: 4px; font-size: 12px; padding: 0 4px; height: 20px;
}
.event span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.event time { font-weight: 550; }
.event:hover { outline: 1px solid var(--tone); }
.event.focused { color: var(--vc-bg); background: var(--tone); }
.event.cancelled, .cancelled .when time { text-decoration: line-through; }
.more { position: relative; color: var(--vc-ink); font-size: 12px; line-height: 16px; text-align: left; padding-left: 4px; }
.dots { display: none; }
.agenda { border-left: 1px solid var(--vc-line); padding-left: 16px; }
.agenda-head { color: var(--vc-muted); }
.agenda-head strong { font-size: 16px; color: var(--vc-text); }
.agenda-head .nav { margin-left: auto; }
.agenda-head button { border: none; }
.agenda-stream { min-height: 0; overflow: auto; padding: 10px 2px 2px 0; scrollbar-width: thin; }
.hint { margin: 4px 0 12px; color: var(--vc-muted); }
article { border: 1px solid var(--vc-line); border-radius: 9px; background: var(--vc-bg); }
article + article { margin-top: 10px; }
article.active, article:hover { border-color: color-mix(in srgb, var(--tone) 60%, var(--vc-line)); }
article.active { background: color-mix(in srgb, var(--tone) 6%, var(--vc-bg)); }
.entry { width: 100%; text-align: left; display: grid; gap: 6px; padding: 12px; overflow-wrap: anywhere; }
.entry strong { font-size: 15px; }
.when { color: var(--tone); font-weight: 600; font-size: 14px; }
.badge { margin-left: auto; border-radius: 4px; font-size: 12px; padding: 2px 7px; font-weight: 500; }
.fact { color: var(--vc-muted); align-items: flex-start; }
.fact svg { margin-top: 2px; }
.warning { color: var(--vc-alert); }
.agenda-actions { border-top: 1px solid var(--vc-line); gap: 12px; padding: 6px 0; margin: 0 12px; overflow-x: auto; }
.agenda-actions:has(> :nth-child(5)) { justify-content: space-between; gap: 4px; margin-inline: 7px; }
.agenda-actions button { flex: none; white-space: nowrap; font-size: 12px; min-height: 28px; border-radius: 4px; }
.agenda-actions button:hover { background: var(--vc-raised); text-decoration: underline; }
.emphasized { color: var(--vc-ink); font-weight: 600; }
.danger { color: var(--vc-danger); }
.danger:not(:nth-child(5)) { margin-left: auto; }
@container (min-width: 851px) {
  .month-grid { overflow: auto; min-height: 0; scrollbar-width: thin; }
  .weekday { position: sticky; top: 0; z-index: 1; }
  .day { scroll-margin-top: 36px; }
}
@container (min-width: 1190px) and (min-height: 665px) {
  .month-grid { grid-template-rows: 36px repeat(var(--weeks), minmax(110px, 1fr)); }
  .weekday { line-height: 36px; }
  .day { padding: 6px; gap: 3px; }
  .event { height: 23px; gap: 6px; font-size: 13px; }
  .agenda-actions button { font-size: 13px; }
}
@container (max-width: 980px) {
  .workspace-grid { grid-template-columns: minmax(0, 1fr) 306px; gap: 10px; }
  .agenda { padding-left: 10px; }
  .day { padding-inline: 3px; }
  .event { padding-inline: 2px; gap: 3px; border-left-width: 2px; }
  .agenda-actions { margin-inline: 9px; }
}
@container (min-width: 851px) and (max-height: 569px) {
  .month-grid { grid-template-rows: 28px repeat(var(--weeks), minmax(76px, 1fr)); }
  .weekday { line-height: 28px; }
  .day { padding-block: 2px; gap: 1px; }
  .day-heading span { height: 19px; width: 19px; font-size: 12px; }
  .event { height: 18px; font-size: 12px; }
  .more { line-height: 14px; }
  .legend { min-height: 26px; }
  .entry { padding: 9px 12px; gap: 4px; }
  .agenda-actions { padding-block: 4px; }
}
@container (max-width: 850px) {
  .workspace-grid { display: flex; flex-direction: column; height: auto; gap: 12px; }
  .agenda { border-left: 0; padding: 0; }
  .agenda-stream { overflow: visible; padding-top: 6px; }
  .month-grid { grid-template-rows: 28px repeat(var(--weeks), minmax(46px, 1fr)); }
  .weekday { line-height: 28px; font-size: 12px; }
  .day { align-items: center; justify-content: center; }
  .day-heading small, .event, .more { display: none; }
  .day-heading svg { position: absolute; right: 1px; top: 2px; width: 11px; }
  .dots { display: flex; gap: 3px; min-height: 6px; }
  .dots i { width: 5px; height: 5px; }
  .agenda-actions { gap: 10px; }
  .agenda-actions button { font-size: 13px; min-height: 32px; }
}
@container (max-width: 460px) {
  .month-label { font-size: 16px; gap: 2px; margin: 0; }
  .nav { gap: 3px; }
  .nav button, .pending-toggle { min-width: 26px; padding-inline: 4px; }
  .pending-toggle svg { display: none; }
  .agenda-head strong { font-size: 15px; }
  .legend { gap: 4px 8px; }
}
@container (max-width: 318px) {
  .agenda-actions button { font-size: 12px; }
  .agenda-actions { margin-inline: 7px; }
}
.mobile article { scroll-margin: var(--app-header-height, 50px) 0 calc(var(--app-tabbar-height, 60px) + 12px); }
</style>
