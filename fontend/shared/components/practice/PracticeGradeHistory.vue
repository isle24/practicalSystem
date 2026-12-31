<template>
  <button ref="trigger" type="button" :disabled="disabled" :aria-haspopup="modal ? 'dialog' : undefined"
    :aria-expanded="!modal ? open : undefined" @click="show">修改记录</button>
  <component :is="modal ? 'dialog' : 'section'" v-show="open" ref="panel" class="grade-history"
    :class="{ 'pcourse-modal': modal }" :aria-labelledby="titleId" @close="open = false" @keydown.esc.stop="close">
    <header class="pcourse-line">
      <h3 :id="titleId">{{ course }} · 成绩修改记录</h3>
      <button ref="closer" type="button" @click="close">关闭</button>
    </header>
    <div class="grade-history-list" :aria-busy="loading">
      <p v-if="issue" role="alert" class="pcourse-error">{{ issue }}</p>
      <p v-else-if="!loading && !items.length" class="pcourse-empty">还没有保存或提交记录。</p>
      <article v-for="item in items" :key="item.id">
        <div class="pcourse-line">
          <b>{{ item.operator_name || '账号 ' + item.operator_id }}</b>
          <span v-if="item.operator_name" class="pcourse-subtle">{{ item.role_name }} · 账号 {{ item.operator_id }}</span>
          <time>{{ item.created_at }}</time>
        </div>
        <div class="pcourse-line">
          <span>{{ item.opinion }}</span>
          <button v-if="item.change_count > 0" type="button" class="pcourse-link" :disabled="loading"
            :aria-expanded="current === item.id" @click="toggle(item)">
            {{ current === item.id ? '收起变动' : '查看 ' + item.change_count + ' 处变动' }}
          </button>
          <span v-else class="pcourse-subtle">{{ item.change_count == null ? '历史记录无明细' : '无分值或设置变动' }}</span>
        </div>
        <div v-if="current === item.id" class="history-changes" tabindex="0" role="region" aria-label="变动明细">
          <table>
            <caption class="visually-hidden">{{ item.created_at }} 修改明细</caption>
            <thead><tr><th scope="col">学生或表头</th><th scope="col">项目</th><th scope="col">修改前</th><th scope="col">修改后</th></tr></thead>
            <tbody>
              <tr v-for="(change, index) in changes" :key="index">
                <th scope="row">{{ change.target }}</th><td>{{ change.field }}</td>
                <td>{{ change.before ?? '—' }}</td><td>{{ change.after ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
      <p v-if="loading" role="status" class="pcourse-subtle">正在读取修改记录…</p>
      <button v-else-if="more" type="button" @click="read()">{{ items.length ? '加载更早记录' : '重新读取' }}</button>
    </div>
  </component>
</template>

<script setup>
import { nextTick, ref, useId } from 'vue';

const props = defineProps({
  api: { type: Function, required: true },
  offeringId: { type: Number, required: true },
  course: String,
  disabled: Boolean,
});
const modal = typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function';
const titleId = useId();
const trigger = ref(null);
const panel = ref(null);
const closer = ref(null);
const open = ref(false);
const items = ref([]);
const more = ref(false);
const loading = ref(false);
const issue = ref('');
const current = ref(null);
const changes = ref([]);

async function show() {
  if (open.value) return close();
  open.value = true;
  await nextTick();
  if (modal) panel.value.showModal();
  closer.value.focus();
  if (loading.value) return;
  items.value = [];
  current.value = null;
  more.value = true;
  await read();
}
function close() {
  if (modal) panel.value.close();
  open.value = false;
  trigger.value.focus();
}
function toggle(item) {
  if (current.value === item.id) current.value = null;
  else read(item.id);
}
async function read(recordingId) {
  loading.value = true;
  issue.value = '';
  try {
    const params = recordingId ? { recording_id: recordingId } : { before_id: items.value.at(-1)?.id || 0 };
    const data = await props.api('gradebook-history', { offering_id: props.offeringId, ...params });
    if (recordingId) {
      current.value = recordingId;
      changes.value = data.changes;
    } else {
      items.value.push(...data.items);
      more.value = data.more;
    }
  } catch (error) {
    issue.value = error.message;
  } finally {
    loading.value = false;
  }
}
</script>
