<template>
  <template v-for="file in items" :key="file.id">
    <figure v-if="file.figure" class="social-figure" @click.stop="emit('open',file.id)">
      <img v-if="file.url" :src="file.url" :alt="file.name" :style="{ maxWidth:(file.figure.width || 100)+'%',maxHeight:580*(file.figure.width || 100)/100+'px' }">
      <span v-else>{{ file.name }}</span>
      <figcaption v-if="file.figure.caption || editable">{{ file.figure.caption || '点击编辑图片和图注' }}</figcaption>
    </figure>
    <button v-else-if="!file.image" type="button" class="social-attachment" @click.stop="emit('open',file.id)">{{ file.name }}</button>
  </template>
</template>
<script setup>
import { computed } from 'vue';
const props = defineProps({ section:String, attachments:Array, figures:Array, editable:Boolean });
const emit=defineEmits(['open']);
const items=computed(()=>props.attachments.filter(f=>f.section===props.section).sort((a,b)=>props.figures.indexOf(a.figure)-props.figures.indexOf(b.figure)));
</script>
<style scoped>
.social-figure { cursor:pointer; text-align:center; break-inside:avoid; padding:9px 0; }
.social-figure img { display:block; margin:auto; object-fit:contain; }
.social-figure figcaption { white-space:pre-line; font-size:12pt; }
.wp-workspace button.social-attachment { padding:0; color:inherit; font:inherit; margin-bottom:8px; white-space:normal; word-break:break-all; }
</style>
