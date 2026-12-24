<template>
  <section class="project-enrollment">
    <slot name="heading" :title="title" :busy="loading || saving" :refresh="() => load(page)" :clear-project="() => emit('clear-project')">
      <header class="enrollment-heading">
        <h3>{{ title }}</h3>
        <button v-if="project" type="button" @click="emit('clear-project')">查看全部记录</button>
        <button type="button" :disabled="loading || saving" @click="load(page)">刷新</button>
      </header>
    </slot>
    <div class="enrollment-records">
      <p v-if="notice" role="status">{{ notice }} <button v-if="view === 'available'" type="button" @click="emit('records')">查看我的报名记录</button></p>
      <p v-if="error" role="alert">{{ error }} <button type="button" @click="load(page)">重新加载</button></p>
      <BusinessCardList :resource="view === 'history' ? 'socialPractice.enrollment' : ''" :rows="rows" @deleted="load(1)">
        <article v-for="row in rows" :key="row.id">
          <header>
            <strong>{{ row.title }}</strong>
            <BusinessRecordCheck :row="row" />
            <RowActionMenu v-if="actions(row).length" :items="actions(row)" :aria-label="row.title + '的操作'" :disabled="saving" @select="action => select(row, action.key)" />
          </header>
          <p class="enrollment-meta">{{ [row.plan_title, row.academic_year && row.academic_year + ' 学年', row.activity_type].filter(Boolean).join(' · ') }}</p>
          <template v-if="view === 'available'">
            <p>指导教师 {{ row.guide_names || '待分配' }} · {{ row.capacity > 0 ? '剩余 ' + (row.capacity - row.occupied) + ' / ' + row.capacity + ' 个名额' : '名额不限' }}</p>
            <p v-if="row.start_at || row.end_at">{{ row.start_at || '待定' }} 至 {{ row.end_at || '待定' }}<span v-if="row.location"> · {{ row.location }}</span></p>
            <details v-if="row.content"><summary>实践内容</summary><SocialProjectContent :text="row.content" :html="row.content_html" /></details>
          </template>
          <template v-else>
            <p v-if="role !== 'student'">{{ row.student_name }}（{{ row.student_num }}）</p>
            <p class="enrollment-progress">
              <strong :class="row.status">{{ row.status === 'wait' && !row.has_guides ? '待分配指导教师' : statusText[row.status] }}</strong>
              <span v-if="row.status === 'wait'">{{ !row.has_guides ? '分配指导教师后才能审核' : role === 'teacher' ? '请在操作菜单中审核报名' : '等待指导教师处理' }}</span>
              <span v-else-if="row.teacher_name">{{ row.teacher_name }}</span>
              <time v-if="row.reviewed_at || row.created_at">{{ row.reviewed_at ? '审核' : '报名' }}于 {{ (row.reviewed_at || row.created_at).slice(0, 16) }}</time>
            </p>
            <p v-if="row.opinion">审核意见 · {{ row.opinion }}</p>
          </template>
          <form v-if="reviewId === row.id" @submit.prevent="submit(row, decision)">
            <label v-if="decision === 'reject'"><FormFieldLabel required help="最多 500 字">退回原因</FormFieldLabel><textarea v-model.trim="opinion" required maxlength="500" rows="2" /></label>
            <span v-else>{{ decision === 'enroll' ? row.guide_names ? '提交后等待项目指导教师审核。' : '报名后须等项目分配指导教师，再由教师审核。' : '通过后将为该学生分配名额。' }}</span>
            <button type="submit" :disabled="saving">{{ decision === 'enroll' ? '确认报名' : decision === 'accept' ? '确认通过' : '确认退回' }}</button>
            <button type="button" :disabled="saving" @click="reviewId = null">取消</button>
          </form>
        </article>
      </BusinessCardList>
      <p v-if="loading" role="status">正在加载…</p>
      <p v-else-if="!error && !rows.length">{{ view === 'available' ? '当前没有符合你报名条件且有余量的项目。' : '暂无报名记录。' }}</p>
    </div>
    <footer v-if="total"><PageSizeSelect v-model="pageSize" :disabled="loading" @update:model-value="load(1)" /><button type="button" :disabled="page <= 1 || loading" @click="load(page - 1)">上一页</button><span>{{ page }} / {{ Math.ceil(total / pageSize) }}</span><button type="button" :disabled="page * pageSize >= total || loading" @click="load(page + 1)">下一页</button></footer>
  </section>
</template>

<script setup>
import PageSizeSelect from './PageSizeSelect.vue';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import FormFieldLabel from './FormFieldLabel.vue';
import RowActionMenu from './RowActionMenu.vue';
import BusinessCardList from './BusinessCardList.vue';
import BusinessRecordCheck from './BusinessRecordCheck.vue';
import SocialProjectContent from './SocialProjectContent.vue';

const props = defineProps({ view: String, role: String, canEnroll: Boolean, project: Object, request: Function });
const emit = defineEmits(['records', 'clear-project']);
const title = computed(() => props.view === 'available' ? '可报名的集中项目'
  : props.project ? props.project.title + ' · 报名记录' : props.role === 'student' ? '我的集中项目报名记录' : '集中项目报名记录');
const rows = ref([]), page = ref(1), pageSize = ref(10), total = ref(0), loading = ref(false), saving = ref(false);
const error = ref(''), notice = ref(''), reviewId = ref(null), decision = ref(''), opinion = ref('');
const statusText = { wait: '待指导教师审核', accept: '已通过', reject: '已退回' };
let version = 0;
onBeforeUnmount(() => { version++; });
watch(() => [props.view, props.role, props.project?.id], () => { notice.value = ''; load(1); }, { immediate: true });

async function load(target) {
  const current = ++version;
  reviewId.value = null;
  rows.value = []; error.value = ''; total.value = 0; page.value = target; saving.value = false;
  loading.value = true;
  const path = props.view === 'available' ? 'enrollment-projects' : 'enrollments';
  try {
    const params = new URLSearchParams({ page_size: pageSize.value, page: target });
    if (props.view === 'history' && props.project?.id) params.set('project_id', props.project.id);
    const data = await props.request('/social-practice/' + path + '?' + params);
    if (current !== version) return;
    rows.value = data.items; total.value = data.pagination.total;
    if (target > 1 && !rows.value.length) return load(target - 1);
  } catch (e) { if (current === version) error.value = e.message; }
  finally { if (current === version) loading.value = false; }
}
function actions(row) {
  if (props.view === 'available') return props.canEnroll ? [{ key: 'enroll', label: '报名' }] : [];
  return props.role === 'teacher' && row.status === 'wait' ? [{ key: 'accept', label: '通过报名' }, { key: 'reject', label: '退回报名' }] : [];
}
function select(row, key) { notice.value = ''; reviewId.value = row.id; opinion.value = ''; decision.value = key; }
async function submit(row, key) {
  if (saving.value) return;
  const current = version;
  saving.value = true; error.value = '';
  try {
    const apply = key === 'enroll';
    await props.request('/social-practice/' + (apply ? 'enroll' : 'review-enrollment'), { method: 'POST', body: JSON.stringify(apply ? { project_id: row.id } : { id: row.id, status: key, opinion: opinion.value }) });
    if (current !== version) return;
    notice.value = apply ? '报名已提交，可在“实施申请”查看审核进度。' : '报名审核结果已保存。';
    await load(page.value);
  } catch (e) { if (current === version) error.value = e.message; }
  finally { if (current === version) saving.value = false; }
}
</script>

<style scoped>
.project-enrollment{min-width:0;color:inherit;overflow:auto}
.enrollment-records{display:contents}
.enrollment-heading{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.enrollment-heading h3{margin:0 auto 0 0}
.project-enrollment footer,.project-enrollment form{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.project-enrollment button {
  min-height: var(--app-touch-size, var(--control-height, 34px)); padding: 6px 12px; background: var(--surface);
  color: var(--text); border: 1px solid var(--line); border-radius: var(--control-radius, var(--app-radius-sm, 6px)); font: inherit; cursor: pointer;
}
.project-enrollment button:hover:not(:disabled) { border-color: var(--primary); }
.project-enrollment button:disabled { opacity: .5; cursor: default; }
.project-enrollment button[type=submit] { color: var(--primary-contrast, #fff); background: var(--primary); border-color: var(--primary); }
.project-enrollment textarea { box-sizing: border-box; width: 100%; padding: 8px; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: var(--control-radius, var(--app-radius-sm, 6px)); font: inherit; resize: vertical; }
.project-enrollment form { padding: 12px; background: var(--surface-2); border-radius: var(--ui-radius-sm); }
.enrollment-meta, .enrollment-progress time { color: var(--muted); overflow-wrap: anywhere; }
.enrollment-progress { display: flex; gap: 4px 10px; flex-wrap: wrap; align-items: baseline; }
.enrollment-progress time { font-size: 12px; }
.enrollment-progress .wait { color: var(--ui-warning); }
.enrollment-progress .accept { color: var(--ui-success); }
.enrollment-progress .reject, .project-enrollment [role=alert] { color: var(--ui-danger); }
.project-enrollment article{padding:12px 4px;border-bottom:1px solid var(--line)}
.project-enrollment article header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.project-enrollment article header strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.project-enrollment p{font-size:14px;line-height:1.5;margin:5px 0}
.project-enrollment details,.project-enrollment footer,.project-enrollment form{margin-top:8px}
.project-enrollment form label{display:grid;gap:4px;width:100%}
</style>
