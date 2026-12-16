<template>
  <aside class="module-sidebar" :class="{ 'is-collapsed': collapsed }">
    <header class="module-sidebar-head">
      <ElDropdown v-if="editable && !collapsed" trigger="click" placement="bottom-start" :disabled="saving" @command="switchView">
        <button class="view-switch" type="button" aria-label="切换菜单视图">
          <component :is="roles[view].icon" :size="15" />
          {{ roles[view].name }}菜单
          <ChevronDown :size="13" />
        </button>
        <template #dropdown>
          <ElDropdownMenu>
            <li class="view-caption">切换菜单视图</li>
            <ElDropdownItem v-for="(role, key) in roles" :key="key" :command="key" :disabled="!layout.views[key]">
              <span class="view-option" :class="{ selected: key === view }">
                <component :is="role.icon" :size="16" />
                {{ role.name }}菜单
                <Check v-if="key === view" :size="15" />
                <small v-else-if="!layout.views[key]">未开放</small>
              </span>
            </ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <p v-else>{{ label }}</p>
      <button
        type="button"
        :title="collapsed ? '展开侧栏' : '收起侧栏'"
        :aria-label="collapsed ? '展开侧栏' : '收起侧栏'"
        @click="toggleCollapsed"
      >
        <PanelLeftOpen v-if="collapsed" :size="17" />
        <PanelLeftClose v-else :size="17" />
      </button>
    </header>
    <nav ref="nav" class="module-sidebar-nav" :aria-label="label + '导航'" :aria-busy="saving" @scroll="editing = null">
      <div
        v-for="(item, index) in rows" :key="item.key" class="sidebar-row"
        :class="{ moving: drag?.started && drag.from === index, adjustable: editable && !collapsed }"
        @contextmenu="rename($event, item)"
        @keydown.f2="rename($event, item)"
        @keydown.alt.up="move($event, index, index - 1)"
        @keydown.alt.down="move($event, index, index + 1)"
      >
        <a
          :href="previewing ? '#' : item.href || '#'"
          class="side-item"
          :class="{ active: selectedKey === item.key }"
          :data-tour-panel="item.key"
          :aria-current="selectedKey === item.key ? 'page' : undefined"
          :title="item.name"
          :aria-label="item.name"
          @click.prevent.stop="select(item.key)"
        >
          <AppIcon :menu-key="item.key" :icon="item.icon" class="side-item-icon" :size="20" />
          <span class="side-item-label">{{ item.name }}</span>
        </a>
        <button
          v-if="editable && !collapsed" type="button" class="menu-grip" :disabled="saving"
          :aria-label="'调整' + item.name" title="拖动排序，点击或右键改名"
          @pointerdown="startDrag($event, index, item)" @pointermove="dragMove" @pointerup="drop"
          @lostpointercapture="cancelDrag" @click.prevent.stop="!$event.detail && rename($event, item)"
        >
          <GripVertical :size="16" />
        </button>
      </div>
    </nav>
  </aside>

  <section v-if="previewing" class="sidebar-preview">
    <header>
      <Eye :size="16" />
      <strong>正在预览{{ roles[view].name }}菜单</strong>
      <span>仍以{{ roleType === 'super_admin' ? '超级管理员' : '学校管理员' }}身份操作</span>
      <button type="button" :disabled="saving" @click="switchView('admin')">退出预览</button>
    </header>
    <article>
      <h2>{{ selected.name }}</h2>
      <p v-if="view === 'teacher' && moduleKey === 'practice' && selected.key === 'syllabus'" class="role-note">该菜单仅对担任课程负责人的教师显示。</p>
      <p>{{ guide?.purpose || '此处仅预览菜单，不读取个人业务数据。' }}</p>
      <ol v-if="guide?.steps?.length">
        <li v-for="(step, index) in guide.steps" :key="index">
          {{ step.action }}
          <p>{{ step.expected }}</p>
        </li>
      </ol>
    </article>
  </section>

  <Teleport to="body">
    <form v-if="editing" ref="editor" class="sidebar-editor" :style="editing.style" @submit.prevent="submitName">
      <label>菜单名称 <small>必填</small>
        <input ref="nameInput" v-model="editing.name" required maxlength="32" autocomplete="off" :disabled="saving" />
      </label>
      <p v-if="!editing.name.trim()" class="invalid">请输入菜单名称。</p>
      <p v-else>限 32 个字符，仅修改{{ roles[view].name }}菜单，保存即生效。</p>
      <footer>
        <el-button :disabled="saving" @click="editing = null">取消</el-button>
        <el-button native-type="submit" type="primary" :loading="saving" :disabled="!editing.name.trim()">保存</el-button>
      </footer>
    </form>
    <template v-if="drag?.started">
      <div class="sidebar-ghost" :style="drag.style">
        <AppIcon :menu-key="drag.item.key" :icon="drag.item.icon" :size="20" />
        <span class="side-item-label">{{ drag.item.name }}</span>
        <GripVertical :size="16" />
      </div>
      <div v-if="drag.from !== drag.to" class="sidebar-marker" :style="drag.marker" />
    </template>
  </Teleport>
</template>

<script setup>
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElMessage } from 'element-plus';
import { Check, ChevronDown, Eye, GraduationCap, GripVertical, PanelLeftClose, PanelLeftOpen, ShieldCheck, UserRound } from '@lucide/vue';
import AppIcon from '../../../shared/components/AppIcon.vue';
import { findOperationGuide } from '../../../shared/operationGuideData';
import { fetchModuleSidebar, saveModuleSidebar } from '../api/system';
import { useRowDrag } from '../composables/useRowDrag';

const props = defineProps({
  items: { type: Array, default: () => [] },
  activeKey: { type: String, default: '' },
  storageKey: { type: String, default: '' },
  label: { type: String, default: '模块' },
  moduleKey: { type: String, required: true },
  roleType: { type: String, required: true },
  canEdit: Boolean,
});
const emit = defineEmits(['select', 'preview']);
const roles = {
  admin: { name: '管理员', icon: ShieldCheck },
  teacher: { name: '教师', icon: UserRound },
  student: { name: '学生', icon: GraduationCap },
};

const collapsed = ref(localStorage.getItem(props.storageKey) === '1');
const nav = ref(null);
const editor = ref(null);
const nameInput = ref(null);
const editing = ref(null);
const saving = ref(false);
const layout = shallowRef(null);
const editable = computed(() => props.canEdit && layout.value?.editable);
const preview = ref('');
const previewKey = ref('');
const previewing = computed(() => Boolean(editable.value && preview.value && layout.value.views[preview.value]));
const view = computed(() => previewing.value ? preview.value : ['teacher', 'student'].includes(props.roleType) ? props.roleType : 'admin');
const rows = computed(() => {
  const configured = layout.value?.views[view.value];
  if (!configured) return props.items;
  const items = new Map(props.items.map(item => [item.key, item]));
  if (previewing.value) return configured.map(item => ({ ...items.get(item.key), ...item }));
  const visible = [];
  for (const item of configured) {
    if (!items.has(item.key)) continue;
    visible.push({ ...items.get(item.key), name: item.name });
    items.delete(item.key);
  }
  return visible.concat([...items.values()]);
});
const selected = computed(() => rows.value.find(item => item.key === previewKey.value) || rows.value[0]);
const selectedKey = computed(() => previewing.value ? selected.value.key : props.activeKey);
const guide = computed(() => findOperationGuide(props.moduleKey, selected.value.key));
const { drag, startDrag, dragMove, drop, cancelDrag } = useRowDrag(move, rename);

let feedback;
let version = 0;
watch(previewing, value => emit('preview', value));

function toggleCollapsed() {
  collapsed.value = !collapsed.value;
  if (props.storageKey) localStorage.setItem(props.storageKey, collapsed.value ? '1' : '0');
}

function switchView(key) {
  feedback?.close();
  preview.value = key === 'admin' ? '' : key;
  previewKey.value = '';
  nav.value.scrollTop = 0;
}

function select(key) {
  if (previewing.value) previewKey.value = key;
  else emit('select', key);
}

async function refresh(event) {
  if (saving.value) return;
  if (event?.detail && event.detail.module !== props.moduleKey) return;
  const current = ++version;
  try {
    const data = event?.detail?.layout || await fetchModuleSidebar(props.moduleKey);
    if (current === version) layout.value = data;
  } catch (error) {
    if (current === version && props.canEdit && !layout.value) ElMessage.error(error.message);
  }
}

async function save(change, undo) {
  if (!editable.value || saving.value) return;
  const current = ++version;
  const module = props.moduleKey;
  const role = view.value;
  saving.value = true;
  feedback?.close();
  try {
    const data = await saveModuleSidebar({ module, view: role, ...change });
    if (current !== version) return;
    layout.value = data;
    editing.value = null;
    window.dispatchEvent(new CustomEvent('practical:module-sidebar-changed', { detail: { module, layout: data } }));
    if (change.target) {
      await nextTick();
      nav.value?.querySelector('[data-tour-panel="' + change.key + '"]')?.scrollIntoView({ block: 'nearest' });
    }
    const action = !undo ? '已还原' : change.name ? '名称已更新' : '顺序已更新';
    feedback = ElMessage.success({
      duration: 6000, showClose: true,
      message: h('span', [
        roles[role].name + '菜单' + action,
        undo && h(ElButton, { link: true, type: 'primary', style: { marginLeft: '10px' }, onClick: () => save(undo) }, () => '撤销'),
      ]),
    });
  } catch (error) {
    if (current === version) ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

function move(event, from, to) {
  if (!editable.value || saving.value || from === to || !rows.value[to]) return;
  event.preventDefault();
  const list = rows.value;
  const key = list[from].key;
  const original = list[from + (from < to ? 1 : -1)].key;
  save({ key, target: list[to].key }, { key, target: original });
}

async function rename(event, item) {
  if (!editable.value || saving.value) return;
  event.preventDefault();
  const rect = event.currentTarget.closest('.sidebar-row').getBoundingClientRect();
  const left = Math.min(rect.right + 10, window.innerWidth - 312);
  const top = Math.max(8, Math.min(rect.top - 8, window.innerHeight - 196));
  editing.value = { item, name: item.name, style: { left: Math.max(8, left) + 'px', top: top + 'px' } };
  await nextTick();
  nameInput.value?.select();
}

function submitName() {
  const { item, name } = editing.value;
  if (name.trim() === item.name) editing.value = null;
  else if (name.trim()) save({ key: item.key, name: name.trim() }, { key: item.key, name: item.name });
}

function dismiss(event) {
  if (event.type === 'keydown' && event.key !== 'Escape') return;
  if (event.type === 'pointerdown' && editor.value?.contains(event.target)) return;
  editing.value = null;
  cancelDrag();
}

onMounted(() => {
  refresh();
  window.addEventListener('practical:module-sidebar-changed', refresh);
  window.addEventListener('pointerdown', dismiss, true);
  window.addEventListener('keydown', dismiss);
  window.addEventListener('resize', dismiss);
  window.addEventListener('blur', dismiss);
});

onBeforeUnmount(() => {
  version++;
  if (previewing.value) emit('preview', false);
  feedback?.close();
  cancelDrag();
  window.removeEventListener('practical:module-sidebar-changed', refresh);
  window.removeEventListener('pointerdown', dismiss, true);
  window.removeEventListener('keydown', dismiss);
  window.removeEventListener('resize', dismiss);
  window.removeEventListener('blur', dismiss);
});
</script>

<style scoped>
.module-sidebar-head .view-switch, .view-option, .sidebar-ghost, .sidebar-preview header {
  display: flex;
  align-items: center;
  gap: 6px;
}
.module-sidebar-head .view-switch {
  width: auto;
  flex: auto;
  padding: 0 7px;
  font-size: 13px;
  font-weight: 600;
  color: var(--primary-ink, var(--primary));
  background: var(--primary-soft);
}
.view-caption { padding: 5px 16px; font-size: 12px; color: var(--muted); }
.view-option { min-width: 124px; height: 36px; font-size: 13px; }
.view-option.selected { color: var(--primary-ink, var(--primary)); font-weight: 600; }
.view-option :last-child:not(:first-child), .sidebar-ghost > :last-child { margin-left: auto; }
.sidebar-row { position: relative; }
.adjustable .side-item { padding-right: 24px; }
.menu-grip {
  position: absolute;
  inset: 2px 1px 2px auto;
  width: 23px;
  padding: 0;
  display: grid;
  place-content: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: grab;
  opacity: 0;
  touch-action: none;
}
.sidebar-row:hover .menu-grip, .sidebar-row:focus-within .menu-grip, .side-item.active + .menu-grip { opacity: .7; }
.sidebar-row .menu-grip:hover, .sidebar-row .menu-grip:focus-visible { color: var(--primary); opacity: 1; }
.sidebar-row.moving { opacity: .45; }
.menu-grip:active { cursor: grabbing; }
.sidebar-marker, .sidebar-ghost, .sidebar-editor {
  position: fixed;
  z-index: 3100;
  border-radius: 10px;
  border: 1px solid var(--line);
  color: var(--text);
  background: var(--surface);
  box-shadow: var(--shadow);
  font-size: 13px;
}
.sidebar-marker, .sidebar-ghost { pointer-events: none; user-select: none; }
.sidebar-marker { height: 2px; border: 0; background: var(--primary); box-shadow: none; }
.sidebar-marker::before {
  content: "";
  position: absolute;
  top: -2px;
  left: -2px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: inherit;
}
.sidebar-ghost { width: 158px; height: 34px; padding: 0 9px; color: var(--primary-ink, var(--primary)); border-color: var(--primary); }
.sidebar-ghost > :last-child { flex-shrink: 0; }
.sidebar-editor { width: min(304px, 100vw - 16px); padding: 15px; }
.sidebar-editor label { font-weight: 600; }
.sidebar-editor small, .sidebar-editor .invalid { color: var(--danger); }
.sidebar-editor input {
  display: block;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  margin: 9px 0;
  font-size: 14px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 6px;
}
.sidebar-editor input:focus { outline: 3px solid var(--primary-soft); border-color: var(--primary); }
.sidebar-editor p { font-size: 12px; color: var(--muted); margin: 0 0 14px; }
.sidebar-editor footer { display: flex; justify-content: end; }
.sidebar-preview { min-width: 0; min-height: 0; overflow: auto; color: var(--text); font-size: 13px; }
.sidebar-preview header { padding: 10px 16px; color: var(--primary-ink, var(--primary)); background: var(--primary-soft); flex-wrap: wrap; }
.sidebar-preview header span { font-size: 12px; color: var(--muted); }
.sidebar-preview header button { margin-left: auto; color: inherit; border: 0; background: none; }
.sidebar-preview article { padding: 18px 22px; line-height: 1.7; }
.sidebar-preview h2 { margin: 0; font-size: 18px; overflow-wrap: anywhere; }
.sidebar-preview p { margin: 4px 0 0; color: var(--muted); }
.sidebar-preview .role-note { color: var(--primary-ink, var(--primary)); }
.sidebar-preview ol { padding-left: 19px; margin-top: 22px; }
.sidebar-preview li { padding: 12px 0; border-top: 1px solid var(--line); }
.sidebar-preview li::marker { color: var(--primary); }
@media (hover: none) {
  .menu-grip { opacity: .7; }
}
</style>
