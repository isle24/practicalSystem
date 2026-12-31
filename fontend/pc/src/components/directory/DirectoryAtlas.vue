<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize, Minimize, Orbit, Pause, Play, Search, X } from '@lucide/vue';
import DirectoryOrbit from './DirectoryOrbit.vue';
import DirectoryMap from './DirectoryMap.vue';
import DirectoryRoster from './DirectoryRoster.vue';

const props = defineProps({
  kind: { type: String, required: true },
  academics: { type: Array, required: true },
  endpoint: { type: String, required: true },
  canViewTimetable: Boolean,
});
const emit = defineEmits(['close']);
const teacher = props.kind === 'teacher';
const person = teacher ? '教师' : '学生';
const labels = { grade: '年级', dep: '学院', profession: '专业', class: '行政班' };
const collator = new Intl.Collator('zh-CN', { numeric: true });
const dialog = ref(null);
const board = ref(null);
const stage = ref(null);
const path = shallowRef([]);
const returned = shallowRef(null);
const rosterMode = ref('orbit');
const zoom = ref(1);
const mapStart = teacher ? 0 : 1;
const page = ref(1);
const keyword = ref('');
const direction = ref('forward');
const fullscreen = ref(false);
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = ref(motion.matches);
const paused = ref(false);
const animate = computed(() => !reduced.value && !paused.value);
const idOf = (row, field) => Number(row[field + '_id']) > 0 ? String(row[field + '_id']) : 'unassigned';
const hierarchy = teacher ? ['dep', 'profession'] : ['grade', 'dep', 'profession', 'class'];
const tree = computed(() => groupRecords(props.academics, 0));
const groups = computed(() => path.value.at(-1)?.children || tree.value);
const levels = computed(() => teacher && !(path.value[0] ? path.value[0].children.length : tree.value.some(node => node.children.length))
  ? ['dep'] : hierarchy);
const level = computed(() => levels.value[path.value.length]);
const criteria = computed(() => Object.fromEntries(path.value.map(node => [node.field + '_id', node.id])));

function groupRecords(records, depth) {
  const field = hierarchy[depth];
  if (!field || (teacher && field === 'profession' && !records.some(row => Number(row.profession_id) > 0))) return [];
  const entries = new Map();
  for (const row of records) {
    const id = idOf(row, field);
    if (!entries.has(id)) {
      const name = row[field + '_name'];
      const label = name || (id === 'unassigned' ? '未关联' + labels[field] : '未匹配' + labels[field] + '（ID ' + id + '）');
      entries.set(id, { field, id, label, count: 0, code: field === 'class' ? row.class_num : '', missing: !name, records: [] });
    }
    const group = entries.get(id);
    group.count += Number(row.people_count);
    group.records.push(row);
  }
  const names = new Set();
  const duplicates = new Set();
  for (const node of entries.values()) {
    if (names.has(node.label)) duplicates.add(node.label);
    names.add(node.label);
  }
  const nodes = Array.from(entries.values(), ({ records, ...node }) => {
    if (duplicates.has(node.label)) node.label += ' · ' + (node.code || 'ID ' + node.id);
    return { ...node, children: groupRecords(records, depth + 1) };
  });
  return nodes.sort((a, b) => Number(a.missing) - Number(b.missing)
    || (field === 'grade' ? collator.compare(b.label, a.label) : field === 'class' ? 0 : b.count - a.count)
    || collator.compare(a.label, b.label));
}
const matches = computed(() => {
  const text = keyword.value.trim().toLowerCase();
  return text ? groups.value.filter(node => [node.label, node.code].some(value => value?.toLowerCase().includes(text))) : groups.value;
});
const total = computed(() => groups.value.reduce((sum, node) => sum + node.count, 0));
const groupUnit = computed(() => groups.value.some(node => node.missing) ? '组' : '个' + labels[level.value]);
const pages = computed(() => level.value === 'grade' ? Math.max(1, Math.ceil(matches.value.length / 6)) : 1);
const pageNodes = computed(() => {
  const split = index => Math.ceil(matches.value.length * index / pages.value);
  return matches.value.slice(split(page.value - 1), split(page.value));
});
const heading = computed(() => level.value ? '选择' + labels[level.value] : person + '名单');

function navigate(nodes) {
  const old = path.value;
  const depth = nodes.length;
  const previous = old[depth];
  direction.value = depth > old.length ? 'forward' : 'back';
  returned.value = previous || null;
  path.value = nodes.map((node, index) => {
    if (index < old.length && old[index].id === node.id && old[index].field === node.field) return old[index];
    return { ...node, page: index === old.length ? page.value : 1, keyword: index === old.length ? keyword.value : '' };
  });
  page.value = previous?.page || 1;
  keyword.value = previous?.keyword || '';
  nextTick(() => {
    const area = stage.value;
    if (!area) return;
    area.scrollTop = 0;
    const target = level.value === 'grade' && previous
      ? area.querySelector('[data-node="grade-' + previous.id + '"]')
      : level.value && area.querySelector('[role="treeitem"][aria-selected="true"]');
    (target || area).focus({ preventScroll: true });
  });
}

function back(depth) { navigate(path.value.slice(0, depth)); }
function visit(nodes) { navigate([...path.value.slice(0, mapStart), ...nodes]); }

function switchPage(next) {
  direction.value = next < page.value ? 'previous' : 'next';
  page.value = next;
  stage.value.scrollTop = 0;
}

function motionChanged() { reduced.value = motion.matches; }
function syncFullscreen() { fullscreen.value = document.fullscreenElement === board.value; }
const canFullscreen = ref(document.fullscreenEnabled);
async function toggleFullscreen() {
  if (fullscreen.value) return document.exitFullscreen();
  try {
    await board.value.requestFullscreen();
  } catch {
    canFullscreen.value = false;
  }
}
async function returnToList() {
  if (document.fullscreenElement === board.value) await document.exitFullscreen();
  dialog.value?.close();
}
onMounted(() => {
  dialog.value.showModal();
  motion.addEventListener('change', motionChanged);
  document.addEventListener('fullscreenchange', syncFullscreen);
});
onBeforeUnmount(() => {
  motion.removeEventListener('change', motionChanged);
  document.removeEventListener('fullscreenchange', syncFullscreen);
  dialog.value.close();
});
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="atlas-dialog" :aria-label="person + '图谱'" @cancel.prevent="returnToList" @close="emit('close')" @keydown.stop>
      <div ref="board" class="atlas" :class="{ 'in-motion': animate }">
        <header class="atlas-header">
          <h1><Orbit aria-hidden="true" />{{ person }}图谱</h1>
          <ol class="steps" aria-label="浏览层级">
            <li v-for="(key, index) in [...levels, 'people']" :key="key" :class="{ passed: index < path.length }"
              :aria-current="index === path.length ? 'step' : undefined">
              <span>0{{ index + 1 }}</span>{{ labels[key] || person }}
            </li>
          </ol>
          <div class="tools">
            <button v-if="!reduced" type="button" :aria-label="paused ? '开启动效' : '暂停动效'" :title="paused ? '开启动效' : '暂停动效'"
              @click="paused = !paused"><Play v-if="paused" /><Pause v-else /></button>
            <button v-if="canFullscreen" type="button" :aria-label="fullscreen ? '退出全屏' : '全屏'" :title="fullscreen ? '退出全屏' : '全屏'"
              @click="toggleFullscreen"><Minimize v-if="fullscreen" /><Maximize v-else /></button>
            <button type="button" class="close" @click="returnToList"><X />返回列表</button>
          </div>
        </header>

        <div class="context">
          <nav aria-label="浏览路径">
            <button v-if="path.length" type="button" class="back" @click="back(path.length - 1)"><ArrowLeft />上一级</button>
            <template v-for="(label, index) in ['全部' + person, ...path.map(node => node.label)]" :key="index">
              <ChevronRight v-if="index" class="divider" aria-hidden="true" />
              <button v-if="index < path.length" type="button" @click="back(index)">{{ label }}</button>
              <strong v-else aria-current="location">{{ label }}</strong>
            </template>
          </nav>
          <label v-if="level && groups.length" class="atlas-search">
            <Search aria-hidden="true" />
            <input v-model="keyword" type="search" :aria-label="'搜索' + labels[level]" :placeholder="level === 'class' ? '搜索行政班或班号' : '搜索' + labels[level]"
              maxlength="80" @input="page = 1">
          </label>
        </div>

        <section ref="stage" class="stage" tabindex="-1" :aria-label="heading" :data-direction="direction">
          <Transition name="travel">
            <DirectoryRoster v-if="!level" key="roster" v-model:mode="rosterMode" :kind="kind" :endpoint="endpoint" :criteria="criteria"
              :selected="path.at(-1)" :animate="animate" :can-view-timetable="canViewTimetable" @back="back(path.length - 1)" />
            <DirectoryMap v-else-if="level !== 'grade' && matches.length" key="map" v-model:zoom="zoom"
              :nodes="teacher ? tree : path[0].children" :route="path.slice(mapStart)" :returned="returned" :has-grade="!teacher"
              :matches="matches" :person="person" :labels="labels" :animate="animate" @navigate="visit" @back="back(0)" />
            <DirectoryOrbit v-else-if="pageNodes.length" :key="level + page" :nodes="pageNodes" :total="total" :person="person"
              :label="labels[level]" :subtitle="groups.length + ' ' + groupUnit" :animate="animate" @select="node => navigate([groups.find(item => item.id === node.id)])" />
            <div v-else key="empty" class="empty-state">
              <Orbit :size="44" aria-hidden="true" />
              <h2>{{ groups.length ? '没有匹配的' + labels[level] : '暂无可查看的' + person + '档案' }}</h2>
              <button v-if="groups.length" type="button" @click="keyword = ''">清空搜索</button>
            </div>
          </Transition>
        </section>

        <footer v-if="level && (level === 'grade' || !matches.length)" class="caption">
          <span>{{ pageNodes.length ? '点击' + labels[level] + '进入下一层' : '' }}</span>
          <nav v-if="pages > 1" class="pager" aria-label="分组翻页">
            <button type="button" aria-label="上一组" :disabled="page <= 1" @click="switchPage(page - 1)"><ChevronLeft /></button>
            <span aria-live="polite">{{ page }} / {{ pages }}</span>
            <button type="button" aria-label="下一组" :disabled="page >= pages" @click="switchPage(page + 1)"><ChevronRight /></button>
          </nav>
          <span role="status">{{ keyword.trim() ? '匹配 ' + matches.length + ' ' + groupUnit : teacher ? '仅统计启用的教师档案' : '按可见学生档案统计' }}</span>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped src="./atlas.css"></style>
