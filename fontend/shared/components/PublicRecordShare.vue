<template>
  <details class="record-share">
    <summary>分享走访记录<span v-if="expires"> · 有效至 {{ expires }}</span></summary>
    <p>任何持链接者都能查看最新的基地名称、走访时间、新闻链接和已填写的正文。人员字段、照片、录音及其他附件不公开，请先检查正文及新闻链接中的个人信息。</p>
    <div class="share-controls">
      <label>有效期（1 至 365 天）<input v-model.number="days" type="number" min="1" max="365" step="1" required aria-label="分享有效天数"></label>
      <button type="button" :disabled="busy || !Number.isInteger(days) || days < 1 || days > 365" @click="manage('create')">{{ expires ? '生成新链接并停用旧链接' : '生成只读链接' }}</button>
      <button v-if="expires" type="button" :disabled="busy" @click="manage('revoke')">撤销分享</button>
    </div>
    <div v-if="url" class="share-controls">
      <input readonly :value="url" aria-label="只读分享链接" @click="$event.target.select()">
      <button type="button" @click="copy">复制链接</button>
    </div>
    <p v-if="message" role="status">{{ message }}</p>
  </details>
</template>
<script setup>
import { ref } from 'vue';
const props = defineProps({ record: Object, save: Function });
const days = ref(7), url = ref(''), busy = ref(false), message = ref(''), expires = ref(props.record.share_expires_at);
async function manage(action) {
  busy.value = true;
  try {
    const result = await props.save({ id: props.record.id, action, days: days.value });
    expires.value = result.expires_at;
    const origin = window.__PRACTICAL_DESKTOP__?.serverOrigin || window.location.origin;
    url.value = result.token ? origin + '/h5/index.html#share=' + result.token : '';
    message.value = result.token ? '链接仅在本次生成后显示，请及时复制。' : '已撤销分享，原链接已失效。';
  } catch (error) { message.value = error.message; }
  finally { busy.value = false; }
}
async function copy() {
  try { await navigator.clipboard.writeText(url.value); message.value = '链接已复制'; }
  catch { message.value = '请点选链接后手动复制。'; }
}
</script>
<style scoped>
.record-share { margin:10px 0; padding:12px 14px; border:1px solid var(--line,var(--app-line,#d4dfed)); border-radius:8px; text-align:left; font-size:14px; }
.record-share summary { color:var(--primary,var(--app-primary,#1762ce)); font-weight:600; cursor:pointer; }
.record-share p { margin:10px 0 0; font-size:13px; line-height:1.6; }
.share-controls { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:10px; }
.share-controls label { display:flex; align-items:center; gap:6px; font-size:13px; }
.share-controls input,.share-controls button { box-sizing:border-box; border-radius:6px; border:1px solid var(--line,var(--app-line,#d4dfed)); padding:7px 9px; color:inherit; background:transparent; font:inherit; }
.share-controls input[type=number] { width:74px; }
.share-controls input[readonly] { min-width:140px; flex:1; }
.share-controls button { color:var(--primary,var(--app-primary,#1762ce)); cursor:pointer; }
.share-controls button:disabled { opacity:.45; }
</style>
