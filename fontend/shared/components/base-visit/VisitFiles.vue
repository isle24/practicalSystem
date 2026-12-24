<script setup>
import { computed, inject, ref } from 'vue';
import { Upload } from '@lucide/vue';
import FormFieldLabel from '../FormFieldLabel.vue';
import { visitContext, visitFileId } from '../../baseVisitRecords';
import FilePreviewButton from '../FilePreviewButton.vue';

const props = defineProps({ kind: String, label: String, modelValue: Array });
const emit = defineEmits(['update:modelValue']);
const { api, form, definition, editable, uploading, error } = inject(visitContext);
const input = ref(null), pending = ref(false);
const photo = computed(() => props.kind === 'photo');
const accept = computed(() => photo.value ? 'image/*' : props.kind === 'signature' ? 'image/*,.pdf' : 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt');
const files = computed(() => props.modelValue.map(entry => {
  const id = Number(photo.value ? entry.file_id : entry);
  const file = form.value.files.find(item => visitFileId(item) === id);
  return { id, file, entry, name: file?.download_name || file?.name || file?.file_name || '附件 #' + id };
}));

async function upload(event) {
  const selected = Array.from(event.target.files);
  event.target.value = '';
  if (!selected.length || uploading.value) return;
  if (selected.length + files.value.length > 20) { error.value = props.label + '最多上传 20 个文件'; return; }
  uploading.value = pending.value = true;
  error.value = '';
  const target = form.value;
  const entries = [...props.modelValue];
  try {
    for (const file of selected) {
      const result = await api.upload(file, { category: props.kind === 'attachment' ? 'base_visit' : 'base_visit_material', is_temporary: 'false' });
      if (target !== form.value) return;
      const id = visitFileId(result);
      if (files.value.some(row => row.id === id || (photo.value && row.file?.blob_id && row.file.blob_id === result.blob_id))) {
        error.value = file.name + ' 已上传，请勿重复选择';
        continue;
      }
      target.files.push(result);
      if (photo.value) {
        let n = entries.length + 1;
        while (entries.some(entry => entry.number === 'P' + String(n).padStart(2, '0'))) n++;
        entries.push({ file_id: id, number: 'P' + String(n).padStart(2, '0'), kind: '' });
      } else entries.push(id);
      emit('update:modelValue', [...entries]);
    }
  } catch (e) { if (target === form.value) error.value = e.message; }
  finally { if (target === form.value) uploading.value = pending.value = false; }
}

function syncPlaque() {
  const survey = form.value.survey;
  const plaques = survey.photos.filter(p => p.kind === '挂牌');
  if (plaques.length === 1 && !survey.plaque_photo) survey.plaque_photo = plaques[0].number;
}
</script>

<template>
  <div class="visit-files">
    <button v-if="editable" type="button" class="visit-btn" :disabled="uploading || files.length >= 20" @click="input.click()">
      <Upload :size="15" />{{ pending ? '正在上传' : '上传' + label }}（{{ files.length }}/20）
    </button>
    <input v-if="editable" ref="input" hidden type="file" multiple :accept="accept" :aria-label="label" @change="upload">
    <small v-if="!editable && !files.length">无{{ label }}</small>
    <article v-for="(row, i) in files" :key="row.id">
      <div class="visit-file-line">
        <span>{{ row.name }}</span>
        <FilePreviewButton v-if="row.file" :file="row.file" />
        <a v-if="row.file?.url && !editable" :href="api.backendUrl(row.file.url)" target="_blank" rel="noopener noreferrer">下载</a>
        <button v-if="editable" type="button" class="visit-link danger" :disabled="uploading" @click="emit('update:modelValue', modelValue.filter((_, index) => i !== index))">移除</button>
      </div>
      <div v-if="photo && editable" class="visit-photo">
        <label><FormFieldLabel submit-required>照片编号</FormFieldLabel><input v-model.trim="row.entry.number" class="visit-input" maxlength="80" placeholder="填写编号"></label>
        <label><FormFieldLabel submit-required>照片类别</FormFieldLabel><select v-model="row.entry.kind" class="visit-input" @change="syncPlaque">
          <option value="">请选择</option><option v-for="type in definition.photo_types" :key="type">{{ type }}</option>
        </select></label>
      </div>
      <small v-else-if="photo">{{ row.entry.number || '未编号' }} · {{ row.entry.kind || '未分类' }}</small>
    </article>
  </div>
</template>

<style scoped>
.visit-files { display:grid; grid-template-columns:minmax(0,1fr); gap:7px; min-width:0; }
.visit-files > button { justify-self:start; }
.visit-files article { border-bottom:1px solid var(--visit-line); padding-bottom:6px; }
.visit-file-line { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.visit-file-line span { flex:1; min-width:80px; overflow-wrap:anywhere; }
.visit-file-line a { color:var(--visit-accent); }
.visit-photo { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin:6px 0; }
.visit-photo label { display:grid; gap:3px; font-size:13px; min-width:0; }
</style>
