<template>
  <section class="project-enrollment">
    <nav aria-label="集中项目列表">
      <button v-for="tab in tabs" :key="tab.key" type="button" :aria-pressed="modelValue === tab.key" @click="emit('update:modelValue', tab.key)">{{ tab.label }}</button>
    </nav>
    <template v-if="modelValue !== 'projects'">
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }} <button type="button" @click="load(page)">重新加载</button></p>
      <BusinessCardList :resource="modelValue === 'history' ? 'socialPractice.enrollment' : ''" :rows="rows" @deleted="load(1)">
        <article v-for="row in rows" :key="row.id">
          <header>
            <strong>{{ row.title }}</strong>
            <BusinessRecordCheck :row="row" />
            <RowActionMenu v-if="actions(row).length" :items="actions(row)" :aria-label="row.title + '的操作'" :disabled="saving" @select="action => select(row, action.key)" />
          </header>
          <p>{{ row.plan_title }}<span v-if="row.activity_type"> · {{ row.activity_type }}</span></p>
          <template v-if="modelValue === 'available'">
            <p>指导教师 {{ row.guide_names }} · {{ row.capacity > 0 ? '剩余 ' + (row.capacity - row.occupied) + ' / ' + row.capacity + ' 个名额' : '名额不限' }}</p>
            <p v-if="row.start_at || row.end_at">{{ row.start_at || '待定' }} 至 {{ row.end_at || '待定' }}<span v-if="row.location"> · {{ row.location }}</span></p>
            <details v-if="row.content"><summary>实践内容</summary><p class="content">{{ row.content }}</p></details>
          </template>
          <template v-else>
            <p>{{ role === 'student' ? '' : row.student_name + '（' + row.student_num + '） · ' }}{{ statusText[row.status] }}<span v-if="row.teacher_name"> · {{ row.teacher_name }}</span></p>
            <p v-if="row.opinion">审核意见 · {{ row.opinion }}</p>
          </template>
          <form v-if="reviewId === row.id" @submit.prevent="submit(row, decision)">
            <label v-if="decision === 'reject'">退回原因（必填，最多 500 字）<textarea v-model.trim="opinion" required maxlength="500" rows="2" /></label>
            <span v-else>{{ decision === 'enroll' ? '提交后等待项目指导教师审核。' : '通过后将为该学生分配名额。' }}</span>
            <button type="submit" :disabled="saving">{{ decision === 'enroll' ? '确认报名' : decision === 'accept' ? '确认通过' : '确认退回' }}</button>
            <button type="button" :disabled="saving" @click="reviewId = null">取消</button>
          </form>
        </article>
      </BusinessCardList>
      <p v-if="loading" role="status">正在加载…</p>
      <p v-else-if="!error && !rows.length">{{ modelValue === 'available' ? '当前没有符合你报名条件且有余量的项目。' : '暂无报名记录。' }}</p>
      <footer v-if="total > 10"><button type="button" :disabled="page <= 1 || loading" @click="load(page - 1)">上一页</button><span>{{ page }} / {{ Math.ceil(total / 10) }}</span><button type="button" :disabled="page * 10 >= total || loading" @click="load(page + 1)">下一页</button></footer>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import RowActionMenu from './RowActionMenu.vue';
import BusinessCardList from './BusinessCardList.vue';
import BusinessRecordCheck from './BusinessRecordCheck.vue';

const props = defineProps({ modelValue: String, role: String, canEnroll: Boolean, request: Function });
const emit = defineEmits(['update:modelValue', 'changed']);
const rows = ref([]), page = ref(1), total = ref(0), loading = ref(false), saving = ref(false);
const error = ref(''), notice = ref(''), reviewId = ref(null), decision = ref(''), opinion = ref('');
const statusText = { wait: '待指导教师审核', accept: '已通过', reject: '已退回' };
const tabs = computed(() => [
  { key: 'projects', label: props.role === 'student' ? '已参加项目' : '项目列表' },
  ...(props.role === 'student' && props.canEnroll ? [{ key: 'available', label: '可报名项目' }] : []),
  { key: 'history', label: props.role === 'student' ? '我的报名' : props.role === 'teacher' ? '报名审核' : '报名记录' },
]);
let version = 0;
onBeforeUnmount(() => { version++; });
watch(() => [props.modelValue, props.role], () => { notice.value = ''; load(1); }, { immediate: true });

async function load(target) {
  const current = ++version;
  reviewId.value = null;
  rows.value = []; error.value = ''; total.value = 0; page.value = target; saving.value = false;
  if (props.modelValue === 'projects') return;
  loading.value = true;
  const path = props.modelValue === 'available' ? 'enrollment-projects' : 'enrollments';
  try {
    const data = await props.request('/social-practice/' + path + '?page_size=10&page=' + target);
    if (current !== version) return;
    rows.value = data.items; total.value = data.pagination.total;
    if (target > 1 && !rows.value.length) return load(target - 1);
  } catch (e) { if (current === version) error.value = e.message; }
  finally { if (current === version) loading.value = false; }
}
function actions(row) {
  if (props.modelValue === 'available') return [{ key: 'enroll', label: '报名' }];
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
    notice.value = apply ? '报名已提交，可在“我的报名”查看结果。' : '报名审核结果已保存。';
    emit('changed'); await load(page.value);
  } catch (e) { if (current === version) error.value = e.message; }
  finally { if (current === version) saving.value = false; }
}
</script>

<style scoped>
.project-enrollment{min-width:0;color:inherit;overflow:auto}
.project-enrollment nav,.project-enrollment footer,.project-enrollment form{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.project-enrollment nav{border-bottom:1px solid var(--el-border-color,#d8dfe6);margin-bottom:10px}
.project-enrollment button{font:inherit;color:inherit;cursor:pointer}
.project-enrollment nav button{border:0;background:transparent;padding:9px 10px;border-bottom:2px solid transparent}
.project-enrollment nav button[aria-pressed=true]{color:var(--el-color-primary,#265fa8);border-color:currentColor;font-weight:600}
.project-enrollment article{padding:12px 4px;border-bottom:1px solid var(--el-border-color,#d8dfe6)}
.project-enrollment article header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.project-enrollment article header strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.project-enrollment p{font-size:14px;line-height:1.5;margin:5px 0}
.project-enrollment details,.project-enrollment footer,.project-enrollment form{margin-top:8px}
.project-enrollment .content{white-space:pre-wrap}
.project-enrollment form label{display:grid;gap:4px;width:100%}
</style>
