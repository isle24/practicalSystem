<script setup>
import PageSizeSelect from '../PageSizeSelect.vue';
import { computed } from 'vue';
const props = defineProps({ data: Object, mobile: Boolean, preview: Boolean, loading: Boolean });
const emit = defineEmits(['open', 'page', 'size-change']);
const paging = computed(() => props.data.pagination);
const pages = computed(() => Math.max(1, Math.ceil(paging.value.total / paging.value.page_size)));
</script>

<template>
  <div class="report-results" :class="{ preview }">
    <div v-if="mobile && preview" class="preview-caption">
      <strong>{{ data.title }}</strong>
      <small>左右滑动表格可查看全部列</small>
    </div>
    <div class="report-scroll">
      <div v-if="mobile && !preview" class="report-cards">
        <article v-for="row in data.items" :key="row.id">
          <strong>{{ row.cells[0] }}. {{ row.cells[2] }}</strong>
          <small>{{ row.actual_at }}</small>
          <dl>
            <template v-for="i in [1,3,4,5]" :key="i">
              <dt>{{ data.headers[i] }}</dt><dd>{{ row.cells[i] || '—' }}</dd>
            </template>
          </dl>
          <button type="button" class="visit-link" @click="emit('open', row.id)">查看走访记录</button>
        </article>
      </div>
      <div v-else class="report-paper">
        <h3 v-if="preview && !mobile">{{ data.title }}</h3>
        <table>
          <thead><tr><th v-for="name in data.headers" :key="name">{{ name }}</th><th v-if="!preview">实际走访时间</th></tr></thead>
          <tbody>
            <tr v-for="row in data.items" :key="row.id">
              <td v-for="(value, i) in row.cells" :key="i">
                <button v-if="!preview && i === 2" type="button" class="visit-link" @click="emit('open', row.id)">{{ value }}</button>
                <template v-else>{{ value || '—' }}</template>
              </td>
              <td v-if="!preview">{{ row.actual_at }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="preview && data.notes.length && paging.page === pages" class="report-notes">{{ data.notes.join('\n') }}</p>
      </div>
      <p v-if="!data.items.length" class="empty">{{ loading ? '正在读取清单…' : '当前范围内没有符合条件的已提交走访记录' }}</p>
    </div>
    <footer v-if="paging.total">
      <small>共 {{ paging.total }} 条</small>
      <PageSizeSelect :model-value="paging.page_size" :disabled="loading" @update:model-value="emit('size-change', $event)" />
      <button class="visit-btn" type="button" :disabled="loading || paging.page < 2" @click="emit('page', paging.page - 1)">上一页</button>
      <span>{{ paging.page }} / {{ pages }}</span>
      <button class="visit-btn" type="button" :disabled="loading || paging.page >= pages" @click="emit('page', paging.page + 1)">下一页</button>
    </footer>
  </div>
</template>

<style scoped>
.report-results { min-width:0; min-height:0; display:flex; flex-direction:column; flex:1; gap:10px; }
.report-scroll { min-height:0; overflow:auto; flex:1; }
.report-paper { min-width:670px; }
.report-paper h3 { margin:0 0 22px; text-align:center; font:normal 21px/1.5 '仿宋_GB2312','FangSong',serif; }
.report-paper table { width:100%; border-collapse:separate; border-spacing:0; table-layout:fixed; font-size:13px; }
.report-paper th,.report-paper td { padding:10px 6px; border-right:1px solid var(--visit-line); border-bottom:1px solid var(--visit-line); text-align:left; overflow-wrap:anywhere; white-space:pre-wrap; }
.report-paper th { position:sticky; top:0; background:var(--visit-tint); border-top:1px solid var(--visit-line); }
.report-paper tr > :first-child { width:48px; text-align:center; border-left:1px solid var(--visit-line); }
.report-paper tr > :nth-child(3) { width:17%; }
.report-paper tr > :nth-child(5) { width:21%; }
.report-results:not(.preview) .report-paper tr > :last-child { width:100px; }
.report-results:not(.preview) .report-paper tr > :nth-child(6) { width:90px; }
.report-paper .visit-link { text-align:left; overflow-wrap:anywhere; }
.report-cards article { padding:12px 0; border-top:1px solid var(--visit-line); }
.report-cards small { display:block; }
.report-cards dl { display:grid; gap:5px 10px; grid-template-columns:88px minmax(0,1fr); margin:8px 0; }
.report-cards dt { color:var(--visit-muted); }
.report-cards dd { margin:0; white-space:pre-wrap; }
.report-results.preview { --visit-line:#333; background:#edf0f5; padding:12px; }
.preview .report-paper { background:white; color:#191919; width:100%; min-width:720px; max-width:860px; padding:40px 6%; margin:0 auto; box-sizing:border-box; }
.preview .report-paper table { font-family:'宋体',SimSun,serif; }
.preview .report-paper th { background:#e8e8e8; }
.preview .report-paper th,.preview .report-paper td { padding:10px 4px; }
.preview .report-paper th { text-align:center; }
.report-notes { white-space:pre-wrap; font:16px/1.8 '仿宋_GB2312','FangSong',serif; }
.empty { color:var(--visit-muted); text-align:center; margin:32px auto; }
.report-results footer { display:flex; align-items:center; gap:8px; justify-content:flex-end; flex-wrap:wrap; }
.report-results footer small { margin-right:auto; }
.mobile .preview .report-scroll { max-height:50dvh; }
.mobile .preview .report-paper { padding:14px; }
.preview-caption { display:grid; gap:5px; color:#191919; }
.preview-caption small { color:#536681; }
.mobile .report-results footer { font-size:13px; gap:5px; }
</style>
