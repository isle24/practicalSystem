<script setup>
const props = defineProps({ requirements: { type: Array, required: true }, readonly: Boolean });
const modes = { centralized: '集中项目', distributed: '个人分散项目' };
const items = { practice_photo: '实践照片', practice_proof: '实践证明' };

function requirement(mode, type) {
  const rows = props.requirements.filter(item => item.requirement_type === type);
  return rows.find(item => item.practice_mode === mode) || rows.find(item => item.practice_mode === 'all');
}

function selection(mode, type) {
  const row = requirement(mode, type);
  if (row?.submit_scope === 'team') return '团队合交';
  if (row?.submit_scope === 'project') return '项目合交';
  return String(row?.required_flag ?? false);
}

function change(mode, type, value) {
  const row = requirement(mode, type);
  const required_flag = value === 'true';
  if (row?.practice_mode === mode) row.required_flag = required_flag;
  else props.requirements.push({ ...row, practice_mode: mode, requirement_type: type, submit_scope: 'student', required_flag });
}
</script>

<template>
  <section class="report-requirements span-2">
    <strong>个人成果材料 · 附件 3 学生课程报告</strong>
    <p>报告正文提交时必填。每名学生提交一份材料，教师整份通过或退回。安全材料、团队和项目合交材料单独办理。</p>
    <div v-for="(name, mode) in modes" :key="mode" class="report-mode">
      <b>{{ name }}</b>
      <label v-for="(label, type) in items" :key="type">
        <span>{{ label }}</span>
        <select v-if="!readonly && ['true','false'].includes(selection(mode, type))"
          :aria-label="name + label + '提交要求'" :value="selection(mode, type)" @change="change(mode, type, $event.target.value)">
          <option value="true">提交时必填</option>
          <option value="false">选填</option>
        </select>
        <span v-else>{{ ({ true: '提交时必填', false: '选填' })[selection(mode, type)] || selection(mode, type) }}</span>
      </label>
    </div>
    <p>实践照片须在报告中插入。证明支持图片和 PDF，证明图片不计作实践照片。</p>
  </section>
</template>

<style scoped>
.report-requirements { grid-column: 1/-1; display: grid; gap: 12px; padding: 16px; border: 1px solid var(--el-border-color, #dae2ed); border-radius: 12px; min-width: 0; }
.report-requirements p { margin: 0; font-size: 13px; line-height: 1.6; opacity: .8; }
.report-mode { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.report-mode b { flex: 1 0 100px; font-size: 14px; }
.report-mode label { display: flex; flex: 2 1 180px; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; }
.report-mode select { width: auto; min-height: 36px; padding: 4px 8px; border: 1px solid var(--el-border-color, #dae2ed); border-radius: 6px; color: inherit; background: transparent; }
</style>
