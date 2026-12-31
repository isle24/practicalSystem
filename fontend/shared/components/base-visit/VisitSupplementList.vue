<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { canEditPart, partSubmitted, partSummary, partVerb, visitParts, visitSlot } from '../../baseVisitRecords';

const props = defineProps({ api: Object, managedOnly: Boolean, busy: Boolean });
defineEmits(['select']);
const rows = shallowRef([]), keyword = ref(''), loading = ref(false), error = ref('');
const page = ref(1), total = ref(0), pageSize = 8;
let controller, query = '';
async function load(number) {
  controller?.abort();
  const { signal } = controller = new AbortController();
  loading.value = true;
  error.value = '';
  if (!number) { number = 1; query = keyword.value.trim(); }
  try {
    const data = await props.api.get('list', {
      record_eligible: 'ended', managed_only: props.managedOnly ? 1 : undefined,
      keyword: query, page: number, page_size: pageSize,
    }, signal);
    if (signal.aborted) return;
    rows.value = data.items;
    page.value = number;
    total.value = data.pagination.total;
  } catch (e) { if (!signal.aborted) error.value = e.message; }
  finally { if (!signal.aborted) loading.value = false; }
}
const writable = (row, part) => Boolean(row.base_available) && canEditPart(row, part);
function description(row, part) {
  if (partSubmitted(row, part)) return [partSummary(row, part), row.parts?.[part]?.submitted_at].filter(Boolean).join(' · ');
  if (!row.base_available) return '基地已停用或不可用';
  return row.part_permissions?.[part]?.reason || partSummary(row, part);
}
onMounted(() => load());
onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section class="visit-block supplements" :aria-busy="loading || busy">
    <p class="visit-help">这里列出已过走访时间、尚未交齐两项的场次。系统分别记录实际提交时间，原安排不变。</p>
    <form role="search" @submit.prevent="load()">
      <input v-model="keyword" type="search" class="visit-input" name="keyword" maxlength="180" aria-label="搜索基地、学院或走访教师" placeholder="搜索基地、学院或走访教师" :disabled="busy">
      <button type="submit" class="visit-btn" :disabled="busy">查询</button>
    </form>
    <p v-if="error" role="alert" class="danger">{{ error }}</p>
    <p v-else-if="loading" role="status">正在读取走访安排…</p>
    <p v-else-if="!rows.length" role="status">{{ query ? '未找到匹配的场次，请更换关键词。' : '暂无需要补填的走访安排。' }}</p>
    <template v-else>
      <ul>
        <li v-for="row in rows" :key="row.id">
          <h3>{{ row.base_name }}</h3>
          <small>原安排　{{ visitSlot(row) }} {{ row.base_department }}</small>
          <div v-for="(name, part) in visitParts" :key="part" class="part">
            <div><b>{{ name }}</b><small>{{ description(row, part) }}</small></div>
            <button v-if="writable(row, part) || row.record_status" type="button" class="visit-btn" :class="{ primary: writable(row, part) }"
              :disabled="busy" :aria-label="partVerb(row, part, writable(row, part)) + name + ' ' + row.base_name + ' ' + visitSlot(row)"
              @click="$emit('select', row, part)">{{ partVerb(row, part, writable(row, part)) }}</button>
          </div>
        </li>
      </ul>
      <div v-if="total > pageSize" class="visit-actions">
        <small role="status">第 {{ page }} / {{ Math.ceil(total / pageSize) }} 页</small>
        <button type="button" class="visit-btn" :disabled="busy || page === 1" @click="load(page - 1)">上一页</button>
        <button type="button" class="visit-btn" :disabled="busy || page * pageSize >= total" @click="load(page + 1)">下一页</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.supplements form, .part { display:flex; align-items:center; gap:12px; justify-content:space-between; }
.supplements ul, .supplements p { list-style:none; padding:0; margin:0; }
.supplements li { border-top:1px solid var(--visit-line); padding-block:14px; }
.part { margin-top:10px; }
.part small { display:block; }
.supplements .visit-btn { flex:none; min-width:68px; }
.visit-ui.mobile .supplements .visit-btn { min-width:68px; min-height:max(48px,var(--app-touch-size,44px)); }
</style>
