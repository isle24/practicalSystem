<template>
  <div class="composer-menu" data-agent-menu="add">
    <button type="button" class="composer-control composer-add" :disabled="disabled"
      aria-label="添加附件、技能、插件或操作电脑" title="添加附件、技能、插件或操作电脑"
      :aria-expanded="open" aria-controls="composer-add-options" @click="$emit('toggle')">
      <Plus :size="19" aria-hidden="true" />
    </button>
    <div v-if="open" id="composer-add-options" class="composer-popover composer-choice-list resource-picker" :class="{ browsing: category }"
      role="group" :aria-label="categoryLabel || '添加到本条消息'" @keydown.esc="goBack">
      <template v-if="!category">
        <button type="button" :disabled="Boolean(attachmentReason)" :title="attachmentHelp" @click="$emit('attach')">
          <Paperclip :size="16" aria-hidden="true" />
          <span>添加附件<small v-if="attachmentReason">{{ attachmentReason }}</small></span>
        </button>
        <button type="button" :disabled="Boolean(computerReason)" @click="$emit('computer')">
          <Monitor :size="16" aria-hidden="true" />
          <span>{{ computerSelected ? '更换操作窗口' : '操作电脑' }}<small>{{ computerReason || '选择一个窗口，逐步确认' }}</small></span>
          <ChevronRight v-if="!computerReason" :size="14" aria-hidden="true" />
        </button>
        <button ref="skillButton" type="button" :disabled="computerSelected" @click="browse('skill')">
          <BookOpen :size="16" aria-hidden="true" /><span>选择技能</span><ChevronRight :size="14" aria-hidden="true" />
        </button>
        <button ref="pluginButton" type="button" :disabled="Boolean(pluginReason)" @click="browse('mcp')">
          <Puzzle :size="16" aria-hidden="true" />
          <span>选择插件<small v-if="pluginReason">{{ pluginReason }}</small></span>
          <ChevronRight v-if="!pluginReason" :size="14" aria-hidden="true" />
        </button>
        <button type="button" :disabled="computerSelected" @click="$emit('delegate')">
          <GitBranch :size="16" aria-hidden="true" /><span>委派子智能体</span>
        </button>
      </template>
      <template v-else>
        <button type="button" class="resource-back" :aria-label="'返回添加菜单，当前为' + categoryLabel" @click="browse('')">
          <ChevronLeft :size="14" aria-hidden="true" /><span>{{ categoryLabel }}</span>
        </button>
        <input ref="searchInput" v-model="search" type="search" :aria-label="'搜索' + categoryLabel"
          :placeholder="'搜索' + categoryLabel" @keydown.enter.prevent />
        <div class="resource-results">
          <button v-for="item in matches" :key="item.id" type="button" :disabled="!item.enabled"
            :aria-pressed="selection.includes(item.id)" :title="item.description || item.name" @click="toggleResource(item.id)">
            <span>{{ item.name }}<small v-if="!item.enabled">已停用</small></span>
            <Check v-if="selection.includes(item.id)" :size="15" aria-hidden="true" />
          </button>
          <p v-if="!matches.length" class="resource-note">{{ search.trim() ? '没有匹配的' + categoryLabel : '暂无' + categoryLabel }}</p>
          <button v-if="!search.trim() && !matches.some(item => item.enabled)" type="button" @click="$emit('manage')">
            前往插件设置
          </button>
          <p v-if="matches.some(item => item.enabled)" class="resource-note">选择后，本条消息仅使用所选资源及附件所需的技能。</p>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { BookOpen, Check, ChevronLeft, ChevronRight, GitBranch, Monitor, Paperclip, Plus, Puzzle } from '@lucide/vue';

const props = defineProps({
  plugins: { type: Array, required: true }, open: Boolean, disabled: Boolean,
  attachmentReason: String, attachmentHelp: String, pluginReason: String, computerReason: String, computerSelected: Boolean
});
defineEmits(['toggle', 'attach', 'manage', 'delegate', 'computer']);
const selection = defineModel({ type: Array, required: true });
const category = ref(''), search = ref('');
const skillButton = ref(null), pluginButton = ref(null), searchInput = ref(null);
const categoryLabel = computed(() => ({ skill: '技能', mcp: '插件' })[category.value]);
const matches = computed(() => {
  const term = search.value.trim().toLocaleLowerCase();
  return props.plugins.filter(item => item.type === category.value && item.name.toLocaleLowerCase().includes(term));
});
watch(() => props.open, open => {
  if (!open) {
    category.value = '';
    search.value = '';
  }
});
watch(() => props.pluginReason, reason => {
  if (reason && category.value === 'mcp') browse('');
});
function browse(value) {
  const trigger = category.value === 'mcp' && !props.pluginReason ? pluginButton : skillButton;
  category.value = value;
  search.value = '';
  nextTick(() => (value ? searchInput : trigger).value?.focus());
}
function goBack(event) {
  if (!category.value) return;
  event.preventDefault();
  event.stopPropagation();
  browse('');
}
function toggleResource(id) {
  selection.value = selection.value.includes(id) ? selection.value.filter(value => value !== id) : [...selection.value, id];
}
</script>

<style scoped>
.resource-picker { width: 248px; --focus: var(--muted); }
.resource-picker.browsing { grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; }
.resource-results { display: grid; gap: 4px; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.resource-results button:focus-visible, .resource-picker input:focus-visible { outline-offset: -2px; }
.resource-picker button > span { min-width: 0; overflow-wrap: anywhere; }
.resource-picker button:disabled { color: var(--muted); opacity: 1; }
.resource-picker button:disabled > svg { opacity: .65; }
.resource-picker .resource-back { align-items: center; font-weight: 600; }
.resource-picker input { width: 100%; margin-block: 2px; }
.resource-note { padding: 5px 7px; color: var(--muted); font-size: 12px; line-height: 1.5; }
</style>
