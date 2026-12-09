<template>
  <div class="signature-canvas" :class="{ 'signature-canvas-square': square }">
    <canvas ref="canvas" :width="square ? 480 : 1200" height="480" :aria-label="prompt"
      @pointerdown="start" @pointermove="move" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish" />
    <div class="signature-tools">
      <span>{{ prompt }}</span>
      <slot name="clear" :clear="clear"><button type="button" :disabled="disabled" @click="clear">清空重写</button></slot>
    </div>
  </div>
</template>
<script setup>
import { ref } from 'vue';
const props = defineProps({ disabled: Boolean, square: Boolean, prompt: { type: String, default: '请在框内书写本人姓名' } });
const emit = defineEmits(['change']);
const canvas = ref(null);
let active = null;
let hasInk = false;
const drawingContext = () => canvas.value.getContext('2d', { willReadFrequently: props.square });
function point(event) {
  const bounds = canvas.value.getBoundingClientRect();
  return [(event.clientX - bounds.left) * canvas.value.width / bounds.width, (event.clientY - bounds.top) * canvas.value.height / bounds.height];
}
function start(event) {
  if (props.disabled || active !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  active = event.pointerId;
  canvas.value.setPointerCapture(active);
  const context = drawingContext();
  const [x, y] = point(event);
  context.strokeStyle = '#111827'; context.lineWidth = 5; context.lineCap = 'round'; context.lineJoin = 'round';
  context.fillStyle = context.strokeStyle;
  context.beginPath(); context.arc(x, y, context.lineWidth / 2, 0, 2 * Math.PI); context.fill();
  context.beginPath(); context.moveTo(x, y);
  if (!hasInk) {
    hasInk = true;
    emit('change', true);
  }
}
function move(event) {
  if (active !== event.pointerId || props.disabled) return;
  event.preventDefault();
  const context = drawingContext();
  context.lineTo(...point(event)); context.stroke();
}
function finish(event) {
  if (active !== event.pointerId) return;
  active = null;
}
function clear() {
  if (props.disabled) return;
  active = null; hasInk = false;
  drawingContext().clearRect(0, 0, canvas.value.width, canvas.value.height);
  emit('change', false);
}
function crop() {
  const source = canvas.value;
  const { width, height } = source;
  const { data } = drawingContext().getImageData(0, 0, width, height);
  let left = width, top = height, right = 0, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const output = document.createElement('canvas');
  output.width = right - left + 1;
  output.height = bottom - top + 1;
  output.getContext('2d').drawImage(source, left, top, output.width, output.height, 0, 0, output.width, output.height);
  return output;
}
defineExpose({ image: canvas, crop, clear });
</script>
<style scoped>
canvas { display: block; width: 100%; height: auto; aspect-ratio: 5 / 2; border: 1px solid var(--app-line, #94a3b8); border-radius: 8px; background: #fff; touch-action: none; }
.signature-canvas-square { width: min(100%, 280px); margin-inline: auto; }
.signature-canvas-square canvas { aspect-ratio: 1; }
.signature-tools { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 12px; font-size: 14px; color: var(--muted, #64748b); }
button { border: 1px solid var(--line, #cbd5e1); background: var(--surface, #fff); border-radius: 6px; padding: 8px 12px; color: var(--text, #334155); cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
</style>
