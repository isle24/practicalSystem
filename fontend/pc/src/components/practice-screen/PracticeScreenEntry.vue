<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { asyncPanel } from '../../../../shared/asyncPanel';
import { request } from '../../api/client';

const PracticeScreen = asyncPanel(() => import('./PracticeScreen.vue'));
const emit = defineEmits(['close']);
const dialog = ref(null);
onMounted(() => dialog.value.showModal());
onBeforeUnmount(() => dialog.value.close());
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="jc-dialog" aria-label="实践教学运行中心" @cancel.prevent="emit('close')">
      <PracticeScreen :request="request" @close="emit('close')" />
      <button type="button" @click="emit('close')">返回</button>
    </dialog>
  </Teleport>
</template>

<style scoped>
.jc-dialog {
  position: fixed;
  inset: 0;
  margin: 0;
  padding: 0;
  border: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  overflow: hidden;
  color-scheme: dark;
  color: #e6f5ff;
  background: #051325;
}
.jc-dialog::backdrop { background: #051325; }
.jc-dialog :deep(.module-load-state) { max-width: 32em; margin: 42vh auto 1.25em; text-align: center; color: #d3eaff; }
.jc-dialog > button { display: none; }
.jc-dialog :deep(.module-load-state) + button {
  display: block;
  margin: auto;
  padding: .5em 1.5em;
  color: inherit;
  background: #14375d;
  border: 1px solid #41729e;
  border-radius: 6px;
  cursor: pointer;
}
</style>
