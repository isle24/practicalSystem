<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { request } from '../api/client';

const props = defineProps({ student: { type: Object, required: true } });
const terms = ref([]);
const period = ref('');
const classes = shallowRef([]);
const classError = ref('');
const classLoading = ref(false);
let timetableRequest;

async function showClasses(value = '') {
  timetableRequest?.abort();
  const controller = timetableRequest = new AbortController();
  period.value = value;
  classLoading.value = true;
  classError.value = '';
  classes.value = [];
  const query = new URLSearchParams({ student_id: props.student.id });
  if (value) {
    const [xn, xq] = value.split('/');
    query.set('xn', xn);
    query.set('xq', xq);
  }
  try {
    const data = await request('/edu-data/student-classes?' + query, { signal: controller.signal });
    if (controller.signal.aborted) return;
    terms.value = data.terms;
    period.value = data.term ? data.term.xn + '/' + data.term.xq : '';
    classes.value = data.items;
  } catch (reason) {
    if (!controller.signal.aborted) classError.value = reason.message;
  } finally {
    if (!controller.signal.aborted) classLoading.value = false;
  }
}

onMounted(() => showClasses());
onBeforeUnmount(() => timetableRequest?.abort());
</script>

<template>
  <div class="student-classes">
    <div class="student-info">
      <strong>{{ student.student_name }} · {{ student.student_num }}</strong>
      <span>{{ [student.grade_name, student.dep_name, student.profession_name, student.class_name].filter(Boolean).join(' / ') }}</span>
    </div>
    <div class="term" aria-live="polite">
      <label v-if="terms.length">学年学期
        <select :value="period" @change="showClasses($event.target.value)">
          <option v-for="term in terms" :key="term.xn + '/' + term.xq" :value="term.xn + '/' + term.xq">
            {{ term.xn }} 学年 · 第 {{ term.xq }} 学期
          </option>
        </select>
      </label>
      <span v-if="classLoading">正在读取课表…</span>
      <span v-else-if="!classError && terms.length">共 {{ classes.length }} 个教学班</span>
    </div>
    <p v-if="classError" role="alert">{{ classError }} <el-button @click="showClasses(period)">重试</el-button></p>
    <template v-else-if="!classLoading">
      <p v-if="!terms.length">本校暂无已同步课表，请在「教务同步」查看学期和同步任务。</p>
      <p v-else-if="!classes.length">所选学期未查到该生的课表记录，请核对学号、学期或课表同步情况。</p>
      <div v-else class="class-table" role="region" tabindex="0" aria-label="课表教学班">
        <table>
          <caption>同一学期按课程号和教学班号合并上课记录，可能包含最近一次同步未返回的记录。实验实训记载表按最近一次完整同步的教学班名单录分。</caption>
          <thead><tr><th scope="col">课程名称 / 课程号</th><th scope="col">教学班 / 班号</th><th scope="col">任课教师</th><th scope="col">最近同步时间</th></tr></thead>
          <tbody>
            <tr v-for="item in classes" :key="JSON.stringify([item.course_code, item.class_number])">
              <th scope="row">{{ item.course_name || '—' }}<small>{{ item.course_code }}</small></th>
              <td>{{ item.class_name || '—' }}<small>{{ item.class_number }}</small></td>
              <td>{{ item.teachers.join('、') || '—' }}</td>
              <td>{{ item.synced_at }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.student-classes { min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 16px; font-size: 13px; overflow: auto; }
.student-info, .term { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
.student-info span, .term span, .student-classes p, .student-classes caption, .student-classes small { color: var(--muted); }
.term select { min-height: 32px; margin-left: 6px; padding-inline: 8px; background: var(--surface); border: 1px solid var(--line); border-radius: 5px; color: inherit; }
.student-classes p[role="alert"] { color: var(--el-color-danger); }
.class-table { overflow: auto; overscroll-behavior: contain; }
.class-table table { width: 100%; min-width: 650px; table-layout: fixed; border-spacing: 0; line-height: 1.6; overflow-wrap: anywhere; }
.class-table caption { text-align: start; padding-bottom: 8px; font-size: 12px; }
.class-table th, .class-table td { text-align: start; padding: 8px 12px; border-bottom: 1px solid var(--line); }
.class-table thead th { position: sticky; top: 0; background: var(--surface-2); }
.class-table th:nth-child(2) { width: 32%; }
.class-table small { display: block; font-size: 12px; font-weight: 400; }
</style>
