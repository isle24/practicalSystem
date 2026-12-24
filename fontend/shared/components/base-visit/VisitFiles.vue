<script setup>
import { computed, inject, ref } from 'vue';
import { Camera, Check, FileAudio, ImagePlus, Mic, Upload, X } from '@lucide/vue';
import { visitContext, visitFileId } from '../../baseVisitRecords';
import { previewFile } from '../../filePreview';
import FilePreviewButton from '../FilePreviewButton.vue';

const props = defineProps({
  kind: { type: String, default: 'image' }, label: { type: String, required: true },
  modelValue: { type: Array, required: true }, subject: String,
});
const emit = defineEmits(['update:modelValue']);
const { api, form, mobile, editable, uploading, error, mediaPicker } = inject(visitContext);
const pending = ref(false);
const audio = computed(() => props.kind === 'audio');
const site = computed(() => props.kind === 'site');
const title = computed(() => props.subject ? props.subject + ' · ' + props.label : props.label);
const canAdd = computed(() => editable.value && props.kind !== 'archive');
const buttonText = computed(() => {
  if (pending.value) return '上传中…';
  if (audio.value) return mobile ? '录音或上传' : '上传录音';
  if (props.subject && mobile) return '照片';
  return mobile ? '拍照或上传' : '上传照片';
});
const unit = computed(() => audio.value ? '段' : '张');
const files = computed(() => props.modelValue.map(entry => {
  const id = Number(site.value ? entry.file_id : entry);
  const file = form.value.files.find(item => visitFileId(item) === id);
  const name = file?.download_name || file?.name || file?.file_name || props.label + ' #' + id;
  const url = file?.url ? api.backendUrl(file.url) : '';
  const src = audio.value ? url : window.__PRACTICAL_DESKTOP__?.previewFileUrl?.(id) || url;
  return { id, file, entry, name, url, src };
}));

function choose() {
  mediaPicker.value.open({ label: props.label, subject: props.subject, audio: audio.value, upload });
}
async function upload(selected) {
  if (!selected.length || uploading.value) return false;
  if (selected.length + files.value.length > 20) {
    error.value = props.label + '最多上传 20 个文件';
    return false;
  }
  uploading.value = pending.value = true;
  error.value = '';
  const target = form.value;
  const entries = [...props.modelValue];
  const blobs = new Set(files.value.map(row => row.file?.blob_id).filter(Boolean));
  try {
    for (const file of selected) {
      const result = await api.upload(file, { category: 'base_visit_material', is_temporary: 'false' });
      if (target !== form.value) return false;
      const id = visitFileId(result);
      if (blobs.has(result.blob_id)) {
        error.value = file.name + ' 已上传，请勿重复选择';
        continue;
      }
      blobs.add(result.blob_id);
      target.files.push(result);
      entries.push(site.value ? { file_id: id } : id);
      emit('update:modelValue', [...entries]);
    }
    return !error.value;
  } catch (e) {
    if (target === form.value) error.value = e.message;
    return false;
  } finally {
    if (target === form.value) uploading.value = pending.value = false;
  }
}
function remove(index) {
  error.value = '';
  emit('update:modelValue', props.modelValue.filter((_, i) => index !== i));
}
</script>

<template>
  <div v-if="canAdd || files.length" class="visit-files" :class="{ compact: subject, touch: mobile }">
    <div v-if="canAdd" class="media-actions">
      <button type="button" class="visit-btn media-add" :disabled="uploading || files.length >= 20"
        :aria-label="title + '，' + (subject && mobile ? '拍照或上传' : buttonText) + '，已添加 ' + files.length + ' ' + unit" :title="title" @click="choose">
        <component :is="audio ? (mobile ? Mic : Upload) : (mobile ? Camera : ImagePlus)" :size="17" aria-hidden="true" />
        {{ buttonText }}<span v-if="files.length && !site" class="media-count">{{ files.length }}</span>
      </button>
      <small v-if="site" class="site-count" :class="{ complete: files.length >= 3 }" role="status">
        <Check v-if="files.length >= 3" :size="16" aria-hidden="true" />
        已添加 {{ files.length }} 张<template v-if="files.length < 3">，还需 {{ 3 - files.length }} 张</template>
      </small>
    </div>
    <template v-if="audio || kind === 'archive'">
      <article v-for="(row, i) in files" :key="row.id" class="visit-file">
        <div class="visit-file-line">
          <FileAudio v-if="audio" :size="17" aria-hidden="true" />
          <span>{{ row.name }}</span>
          <FilePreviewButton v-if="!audio && row.file" :file="row.file" />
          <a v-if="row.url" :href="row.url" :download="row.name" target="_blank" rel="noopener noreferrer">下载</a>
          <button v-if="canAdd" type="button" class="visit-link danger" :aria-label="'移除' + row.name" @click="remove(i)">移除</button>
        </div>
        <audio v-if="audio && row.src" :src="row.src" controls preload="none" :aria-label="row.name" />
      </article>
    </template>
    <div v-else-if="files.length" class="photo-grid">
      <figure v-for="(row, i) in files" :key="row.id">
        <button class="thumbnail" type="button" :disabled="!row.file" :aria-label="'预览' + title + '第' + (i+1) + '张'" :title="row.name" @click="previewFile(row.file)">
          <img v-if="row.src" :src="row.src" :alt="title + ' ' + (i+1)" loading="lazy">
          <span v-else>不可用</span>
        </button>
        <button v-if="canAdd" type="button" class="remove" :aria-label="'移除' + title + '第' + (i+1) + '张'" @click="remove(i)"><X :size="24" /></button>
        <figcaption v-if="!editable && site && (row.entry.kind || row.entry.number)">{{ [row.entry.kind, row.entry.number].filter(Boolean).join(' · ') }}</figcaption>
      </figure>
    </div>
  </div>
</template>

<style scoped>
.visit-files { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; min-width:0; }
.visit-files.compact { display:contents; }
.media-actions, .site-count { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.compact .media-actions { justify-self:end; }
.site-count { gap:4px; font-variant-numeric:tabular-nums; }
.site-count.complete { color:var(--success,var(--app-success,#138057)); }
.visit-files .media-add {
  min-height:36px; padding:7px 13px; gap:7px; color:var(--visit-accent); font-weight:600; white-space:nowrap;
  border-color:color-mix(in srgb, var(--visit-accent) 24%, transparent); background:var(--visit-tint);
  transition:background .15s, border-color .15s;
}
.visit-files.compact .media-add { padding-inline:10px; font-size:13px; }
.visit-files .media-add:not(:disabled):is(:hover,:active) { background:color-mix(in srgb, var(--visit-accent) 12%, var(--visit-surface)); }
.media-count { min-width:20px; padding:0 5px; border-radius:20px; font-size:12px; line-height:20px; font-variant-numeric:tabular-nums; background:color-mix(in srgb,var(--visit-accent) 12%,transparent); }
.photo-grid { grid-column:1/-1; display:flex; flex-wrap:wrap; gap:12px; padding-block:3px; }
.photo-grid figure { margin:0; width:84px; position:relative; }
.compact .photo-grid figure { width:72px; }
.thumbnail, .remove { display:grid; place-items:center; padding:0; border:0; cursor:pointer; }
.thumbnail { width:100%; aspect-ratio:1; overflow:hidden; background:var(--visit-tint); border-radius:9px; border:1px solid var(--visit-line); }
.thumbnail img { width:100%; height:100%; object-fit:cover; min-height:0; }
.photo-grid figcaption { font-size:12px; margin-top:4px; color:var(--visit-muted); }
.remove { position:absolute; top:-6px; right:-6px; background:none; color:white; }
.touch .remove { top:-10px; right:-10px; padding:4px; place-items:start end; }
.remove svg { box-sizing:border-box; padding:3px; border:2px solid var(--visit-surface); border-radius:50%; background:#28374ce6; }
.remove:hover svg { background:var(--visit-danger); }
.visit-file { display:grid; grid-template-columns:minmax(0,1fr); gap:6px; padding:10px 12px; border:1px solid var(--visit-line); border-radius:10px; min-width:0; background:var(--visit-tint); }
.visit-file-line { display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
.visit-file-line span { flex:1; min-width:80px; overflow-wrap:anywhere; word-break:break-all; }
.visit-file-line a,.visit-file-line svg { color:var(--visit-accent); }
.visit-file audio { width:100%; max-width:520px; height:40px; }
</style>
