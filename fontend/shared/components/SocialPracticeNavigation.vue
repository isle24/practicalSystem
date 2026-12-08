<template>
  <section class="practice-navigation">
    <template v-if="area === 'projects'">
      <div v-if="student && !mode" class="mode-choice">
        <slot name="choice-heading"><h2>选择社会实践方式</h2></slot>
        <section class="choice-card central" aria-label="集中项目">
          <header><h3>集中项目</h3><small>统一立项</small></header>
          <p>查看学校或学院发布的项目，报名并跟进审核结果。</p>
          <div class="choice-actions">
            <button type="button" class="primary" @click="emit('mode', 'centralized')">可报名项目</button>
            <button type="button" @click="emit('mode', 'centralized', 'projects')">已参加项目</button>
            <button type="button" @click="emit('records')">查看我的报名记录</button>
          </div>
        </section>
        <section class="choice-card" aria-label="分散项目">
          <header><h3>分散项目</h3><small>自主申报</small></header>
          <p>填写本人的实践项目，查看实施申请进度。</p>
          <div class="choice-actions">
            <button type="button" class="outlined" :disabled="!canDeclare" @click="emit('mode', 'distributed', 'create')">填报本人项目</button>
            <button type="button" @click="emit('mode', 'distributed')">查看实施进度</button>
          </div>
          <p v-if="!canDeclare" class="choice-reason">当前账号没有项目填报权限。</p>
        </section>
        <div v-if="canViewArchive" class="my-archive"><span>查看主指导教师已核对归档的个人材料。</span>
          <button type="button" @click="emit('archives')">我的归档材料</button>
        </div>
      </div>
      <template v-else>
        <nav aria-label="项目实践方式">
          <button v-for="item in modes" :key="item.key" type="button" :aria-pressed="mode === item.key" @click="emit('mode', item.key)">{{ item.label }}</button>
        </nav>
        <nav v-if="student && mode === 'centralized'" aria-label="项目列表">
          <button type="button" :aria-pressed="section === 'available'" @click="emit('section', 'available')">可报名项目</button>
          <button type="button" :aria-pressed="section === 'projects'" @click="emit('section', 'projects')">已参加项目</button>
          <button type="button" @click="emit('records')">查看我的报名记录</button>
        </nav>
      </template>
    </template>
    <nav v-else aria-label="实施申请">
      <button type="button" :aria-pressed="section === 'applications'" @click="emit('section', 'applications')">实施申请</button>
      <button type="button" :aria-pressed="section === 'history'" @click="emit('section', 'history')">{{ student ? '我的报名记录' : '报名记录' }}</button>
    </nav>
  </section>
</template>

<script setup>
defineProps({ area: String, mode: String, section: String, student: Boolean, canDeclare: Boolean, canViewArchive: Boolean });
const emit = defineEmits(['mode', 'section', 'records', 'archives']);
const modes = [{ key: 'centralized', label: '集中项目' }, { key: 'distributed', label: '分散项目' }];
</script>

<style scoped>
.practice-navigation {
  --nav-accent: var(--primary,var(--app-primary,#165dff));
  --nav-surface: var(--surface,var(--app-surface,#fff));
  --nav-line: var(--line,var(--app-line,#cbd4df));
  --nav-muted: var(--muted,var(--app-text-secondary,#526174));
  min-width: 0; color: inherit;
}
.practice-navigation nav { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; border-bottom: 1px solid var(--nav-line); }
.practice-navigation button { color: inherit; font: inherit; cursor: pointer; }
.practice-navigation button:focus-visible { outline: 2px solid var(--nav-accent); outline-offset: 2px; }
.practice-navigation nav button { min-height: 36px; padding: 6px 12px; border: 0; border-bottom: 2px solid transparent; background: none; }
.practice-navigation nav button[aria-pressed=true] { border-color: currentColor; color: var(--nav-accent); font-weight: 600; }
.mode-choice { display: grid; gap: 12px; width: min(100%, 720px); padding: 8px 0; }
.mode-choice h2 { margin: 0 0 4px; font-size: 18px; line-height: 1.4; }
.my-archive { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; padding: 4px 0; font-size: 13px; color: var(--nav-muted); }
.my-archive button { min-height: 38px; padding: 5px 8px; border: 0; background: transparent; color: var(--nav-accent); font: inherit; }
.choice-card { min-width: 0; padding: 16px; border: 1px solid var(--nav-line); border-radius: 12px; background: var(--surface-2,var(--app-surface-muted,#f5f7fa)); }
.choice-card.central { border-color: color-mix(in srgb,var(--nav-accent) 32%,var(--nav-line)); background: color-mix(in srgb,var(--nav-accent) 3%,var(--nav-surface)); }
.choice-card header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.choice-card h3 { margin: 0; font-size: 16px; line-height: 24px; }
.choice-card header small { padding: 1px 6px; border-radius: 4px; background: var(--nav-line); color: var(--nav-muted); font-size: 12px; }
.choice-card.central header small { background: color-mix(in srgb,var(--nav-accent) 9%,var(--nav-surface)); color: var(--nav-accent); }
.choice-card p { margin: 4px 0 12px; color: var(--nav-muted); font-size: 13px; line-height: 1.5; }
.choice-actions { display: grid; grid-auto-columns: minmax(0,1fr); grid-auto-flow: column; gap: 8px; }
.choice-actions button { min-height: 44px; padding: 4px 8px; border: 1px solid var(--nav-line); border-radius: 8px; background: var(--nav-surface); font-size: 13px; line-height: 1.4; }
.choice-actions button:hover, .choice-actions button.outlined { border-color: var(--nav-accent); color: var(--nav-accent); }
.choice-actions button.primary { border-color: var(--nav-accent); background: var(--nav-accent); color: var(--primary-contrast,#fff); font-weight: 600; }
.choice-actions button:disabled { border-color: var(--nav-line); color: var(--nav-muted); opacity: .65; cursor: not-allowed; }
.choice-card p.choice-reason { margin: 8px 0 0; }
@media(max-width:600px) {
  .mode-choice { padding: 4px 0; }
  .choice-card { padding: 12px; }
  .choice-card.central .choice-actions { grid-template-columns: minmax(0,1fr) minmax(0,1fr) minmax(0,1.35fr); }
  .choice-actions button { padding-inline: 4px; text-wrap: balance; }
  .practice-navigation nav button { min-height: 44px; }
}
</style>
