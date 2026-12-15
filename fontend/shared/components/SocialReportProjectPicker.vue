<script setup>
defineProps({ projects: { type: Array, required: true } });
defineEmits(['open']);
</script>

<template>
  <section class="report-projects">
    <strong>选择本人参加的项目</strong>
    <p>报告、实践照片和证明在同一份材料中填写并提交。</p>
    <p v-if="!projects.length">当前没有参与的实践项目，请先确认项目参与名单。</p>
    <button v-for="project in projects" :key="project.id" type="button"
      :disabled="project.practice_mode === 'historical_grade'"
      @click="$emit('open', { kind: 'report', project_id: project.id, project_title: project.title })">
      {{ project.title }} · {{ project.practice_mode === 'historical_grade' ? '历史成绩只读' : project.practice_mode === 'distributed' ? '分散项目' : '集中项目' }}
      {{ project.academic_year }}
    </button>
  </section>
</template>

<style scoped>
.report-projects { display: grid; gap: 12px; padding: 18px; overflow: auto; max-height: 65vh; }
.report-projects p { margin: 0; font-size: 14px; line-height: 1.6; }
.report-projects button { text-align: left; padding: 12px; background: transparent; color: inherit; border: 1px solid var(--el-border-color, #dae2ed); border-radius: 8px; cursor: pointer; }
.report-projects button:disabled { opacity: .55; cursor: default; }
.report-projects button:hover:enabled { border-color: var(--el-color-primary, #2463ba); }
</style>
