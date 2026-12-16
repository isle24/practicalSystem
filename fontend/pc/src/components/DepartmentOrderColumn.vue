<template>
  <el-table-column label="序号" width="86" fixed="left" align="center" :resizable="false">
    <template #default="{ row, $index }">
      <div class="department-position">
        <button
          v-if="items.length > 1"
          type="button"
          class="department-grip"
          :class="{ dragging: drag?.started && drag.from === $index }"
          :data-department-id="row.dep_id"
          :aria-label="'调整' + row.dep_name + '的顺序'"
          :disabled="loading"
          title="拖动排序，Alt + 上下方向键微调，Alt + Home 或 End 移至首尾"
          @click.stop
          @pointerdown="begin($event, $index, row)"
          @pointermove="dragMove"
          @pointerup="drop"
          @lostpointercapture="cancelDrag"
          @keydown.alt.up.prevent="move($event, $index, $index - 1)"
          @keydown.alt.down.prevent="move($event, $index, $index + 1)"
          @keydown.alt.home.prevent="move($event, $index, 0)"
          @keydown.alt.end.prevent="move($event, $index, items.length - 1)"
        >
          <GripVertical :size="16" />
        </button>
        <span>{{ $index + 1 }}</span>
      </div>
    </template>
  </el-table-column>
  <Teleport to="body">
    <template v-if="drag?.started">
      <div class="department-ghost" :style="drag.style">
        <GripVertical :size="16" />
        <strong>{{ drag.item.dep_name }}</strong>
        <span>第 {{ drag.to + 1 }} 位</span>
      </div>
      <div v-if="drag.to !== drag.from" class="department-marker" :style="drag.marker" />
    </template>
  </Teleport>
</template>

<script setup>
import { h, onBeforeUnmount } from 'vue';
import { ElButton, ElMessage } from 'element-plus';
import { GripVertical } from '@lucide/vue';
import { useRowDrag } from '../composables/useRowDrag';

const props = defineProps({ items: { type: Array, required: true }, loading: Boolean });
const emit = defineEmits(['move']);
const { drag, startDrag, dragMove, drop, cancelDrag } = useRowDrag(move);
let feedback;

function begin(event, index, item) {
  const row = event.currentTarget.closest('tr');
  startDrag(event, index, item, row, row.closest('.el-scrollbar__wrap'));
}

function move(event, from, to) {
  if (props.loading || from === to || !props.items[to]) return;
  const body = event.currentTarget.closest('tbody');
  const { dep_id: id, dep_name: name } = props.items[from];
  const previous = props.items[from + Math.sign(to - from)].dep_id;
  const keyboard = event.type === 'keydown';

  function submit(target, undo = false) {
    feedback?.close();
    emit('move', { id, target, done() {
      if (!body.isConnected) return;
      const handle = body.querySelector('[data-department-id="' + id + '"]');
      handle?.closest('tr').scrollIntoView({ block: 'nearest' });
      if (keyboard) handle?.focus({ preventScroll: true });
      feedback = ElMessage.success({
        duration: 6000, showClose: true,
        message: h('span', [
          name + (undo ? '已还原' : '已移至第 ' + (to + 1) + ' 位'),
          !undo && h(ElButton, { link: true, type: 'primary', style: { marginLeft: '10px' }, onClick: () => submit(previous, true) }, () => '撤销'),
        ]),
      });
    } });
  }

  submit(props.items[to].dep_id);
}

onBeforeUnmount(() => feedback?.close());
</script>

<style scoped>
.department-position, .department-grip, .department-ghost {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.department-position span { min-width: 22px; font-variant-numeric: tabular-nums; }
.department-grip {
  width: 24px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  touch-action: none;
  cursor: grab;
}
.department-grip:is(:hover, :focus-visible, .dragging) { background: var(--primary-soft); color: var(--primary); }
.department-grip.dragging { cursor: grabbing; }
.department-grip:disabled { opacity: .45; cursor: wait; }
.department-ghost, .department-marker {
  position: fixed;
  z-index: 3100;
  pointer-events: none;
  user-select: none;
}
.department-ghost {
  z-index: 3101;
  width: 248px;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--surface);
  color: var(--primary-ink, var(--primary));
  border: 1px solid var(--primary);
  font-size: 13px;
  box-shadow: var(--shadow);
  white-space: nowrap;
}
.department-ghost strong { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.department-ghost span { color: var(--muted); font-size: 12px; }
.department-marker { height: 2px; background: var(--primary); }
</style>
