<template>
  <section class="roster-changes" aria-label="待核对的名单变动">
    <div class="pcourse-line">
      <strong>请核对名单变动</strong>
      <span>新增 {{ change.added.length }} 人，移出 {{ change.removed.length }} 人，当前 {{ change.count }} 人</span>
      <button v-if="canConfirm && change.count" class="pcourse-primary" type="button" :disabled="busy" @click="confirmChange">已核对，使用新名单</button>
    </div>
    <div class="roster-names">
      <p v-for="student in change.added" :key="'new' + student.student_id">
        <strong class="pcourse-info">新增</strong>　{{ student.student_num }}　{{ student.student_name }}　{{ student.class_name }}
      </p>
      <p v-for="student in change.removed" :key="'old' + student.student_id">
        <strong class="pcourse-error">移出</strong>　{{ student.student_num }}　{{ student.student_name }}　{{ student.class_name }}
      </p>
    </div>
    <p v-if="error" class="pcourse-error" role="alert">{{ error }}</p>
    <p v-else-if="!change.count">新名单为空，暂不能确认。请先核对本学期教务课表同步结果。</p>
    <p v-else class="pcourse-subtle">如有漏项请先核对教务课表。任课教师确认后，才可保存成绩、发起新签到或提交。已结束的考勤记录保留。</p>
  </section>
</template>
<script setup>
import { ref } from 'vue';
const props = defineProps({
  api: { type: Function, required: true },
  change: { type: Object, required: true },
  offeringId: { type: Number, required: true },
  canConfirm: Boolean,
});
const emit = defineEmits(['confirmed']);
const busy = ref(false);
const error = ref('');
async function confirmChange() {
  if (!window.confirm('确认已核对所有增减学生，按目前 ' + props.change.count + ' 人的名单继续？')) return;
  busy.value = true;
  error.value = '';
  try {
    await props.api('confirm-class-roster', { offering_id: props.offeringId, stamp: props.change.stamp }, true);
    emit('confirmed');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.roster-changes { display: grid; gap: 8px; padding: 10px; border: 1px solid var(--cs-warn); border-radius: 6px; }
.roster-names { max-height: 132px; overflow-y: auto; line-height: 1.8; }
</style>
