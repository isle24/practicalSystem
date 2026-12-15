<template>
  <div class="material-rich">
    <RichTextEditor v-if="!readonly && !preview" :model-value="html ?? text" :plain-text="html == null" label="材料内容"
      placeholder="填写实践内容，在下方添加照片和证明" expandable @update:model-value="emit('update:html',$event)" />
    <button v-if="!readonly" type="button" @click="preview=!preview">{{ preview?'返回编辑':'预览图文材料' }}</button>
    <div v-if="preview || readonly" class="material-canvas">
      <article>
        <SocialProjectContent :text="text" :html="html" />
        <figure v-for="file in attachments" :key="file.file_id || file.id">
          <img v-if="isImage(file)" :src="attachmentImageUrl(file)" :alt="file.name">
          <figcaption>{{ file.download_name || file.name }} <FilePreviewButton :file="file" /></figcaption>
        </figure>
      </article>
    </div>
  </div>
</template>
<script setup>
import { ref } from 'vue';
import RichTextEditor from './RichTextEditor.vue';
import SocialProjectContent from './SocialProjectContent.vue';
import FilePreviewButton from './FilePreviewButton.vue';
import { attachmentImageUrl } from '../filePreview';

defineProps({ text:String, html:String, attachments:Array, readonly:Boolean });
const emit=defineEmits(['update:html']);
const preview=ref(false);
function isImage(file) {
  return attachmentImageUrl(file) && /^(image\/(jpeg|gif|webp|png))$/.test(file.blob?.mime_type || file.mime_type);
}
</script>
<style scoped>
.material-rich { min-width:0; }
.material-rich>button { margin:8px 0; border:0; background:transparent; color:var(--primary,#2364db); cursor:pointer; }
.material-canvas { padding:14px; background:#e8edf4; max-height:58vh; overflow:auto; }
.material-canvas article { background:white; padding:10% 12%; min-height:340px; width:min(100%,794px); margin:auto; box-sizing:border-box; color:#121d2e; font:16px/1.65 "宋体","Songti SC",serif; overflow-wrap:anywhere; }
.material-canvas figure { margin:18px 0; text-align:center; }
.material-canvas img { display:block; max-height:480px; max-width:100%; margin:auto; }
.material-canvas figcaption { font-size:14px; }
</style>
