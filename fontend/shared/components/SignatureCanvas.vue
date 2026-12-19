<template>
  <div class="signature-canvas" :class="{ square }">
    <div class="pad">
      <span v-if="square" aria-hidden="true">{{ guide }}</span>
      <canvas ref="canvas" :width="square ? 480 : 1200" height="480" :aria-label="prompt"
        @pointerdown="start" @pointermove="move" @pointerup="finish" @pointercancel="finish" @lostpointercapture="finish" />
    </div>
    <div class="signature-tools">
      <button type="button" :disabled="disabled || !ink" @click="undo"><Undo2 :size="17" />撤销一笔</button>
      <button type="button" :disabled="disabled || !ink" @click="clear"><Eraser :size="17" />清空重写</button>
    </div>
  </div>
</template>
<script setup>
import { ref } from 'vue';
import { Eraser, Undo2 } from '@lucide/vue';

const props = defineProps({ disabled: Boolean, square: Boolean, guide: String, prompt: { type: String, default: '请在框内书写本人姓名' } });
const emit = defineEmits(['change']);
const canvas = ref(null);
const ink = ref(false);
const strokes = [];
let active = null;

function paint(context, from, point) {
  context.beginPath();
  context.fillStyle = context.strokeStyle = '#111827';
  if (!from) {
    context.arc(point.x, point.y, 4, 0, Math.PI * 2);
    context.fill();
    return;
  }
  const speed = Math.hypot(point.x - from.x, point.y - from.y) / Math.max(1, point.time - from.time);
  context.lineWidth = Math.max(5, 9 - speed * 1.8);
  context.lineCap = 'round';
  context.moveTo(from.x, from.y);
  context.lineTo(point.x, point.y);
  context.stroke();
}
function add(event) {
  const pad = canvas.value;
  const bounds = pad.getBoundingClientRect();
  const point = {
    x: Math.min(pad.width - 5, Math.max(5, (event.clientX - bounds.left) * pad.width / bounds.width)),
    y: Math.min(pad.height - 5, Math.max(5, (event.clientY - bounds.top) * pad.height / bounds.height)),
    time: event.timeStamp,
  };
  const stroke = strokes[strokes.length - 1];
  paint(pad.getContext('2d'), stroke[stroke.length - 1], point);
  stroke.push(point);
}
function start(event) {
  if (props.disabled || active !== null || event.button !== 0) return;
  event.preventDefault();
  active = event.pointerId;
  canvas.value.setPointerCapture(active);
  strokes.push([]);
  add(event);
  ink.value = true;
  emit('change', true);
}
function move(event) {
  if (active !== event.pointerId || props.disabled) return;
  event.preventDefault();
  add(event);
}
function finish(event) {
  if (active === event.pointerId) active = null;
}
function redraw() {
  active = null;
  const ctx = canvas.value.getContext('2d');
  ctx.clearRect(0, 0, canvas.value.width, canvas.value.height);
  for (const stroke of strokes) stroke.forEach((point, index) => paint(ctx, stroke[index - 1], point));
  ink.value = Boolean(strokes.length);
  emit('change', ink.value);
}
function undo() { strokes.pop(); redraw(); }
function clear() { strokes.length = 0; redraw(); }

function crop() {
  if (!strokes.length) return null;
  let left = canvas.value.width, top = canvas.value.height, right = 0, bottom = 0;
  for (const stroke of strokes) {
    for (const { x, y } of stroke) {
      left = Math.min(left, Math.floor(x) - 5);
      top = Math.min(top, Math.floor(y) - 5);
      right = Math.max(right, Math.ceil(x) + 5);
      bottom = Math.max(bottom, Math.ceil(y) + 5);
    }
  }
  const output = document.createElement('canvas');
  output.width = right - left;
  output.height = bottom - top;
  output.getContext('2d').drawImage(canvas.value, -left, -top);
  return output;
}
defineExpose({ image: canvas, crop, clear });
</script>
<style scoped>
.pad { position: relative; overflow: hidden; border: 1px solid var(--app-line, #94a3b8); border-radius: 12px; background: #fff; }
canvas { display: block; position: relative; width: 100%; height: auto; aspect-ratio: 5 / 2; touch-action: none; user-select: none; cursor: crosshair; }
.square .pad { width: min(100%, 340px, 44dvh); margin-inline: auto; }
.square canvas { aspect-ratio: 1; }
.square .pad span { position: absolute; inset: 0; display: grid; place-items: center; font: 500 min(52vw, 210px, 28dvh)/1 "Kaiti SC", "KaiTi", serif; color: #edf0f4; pointer-events: none; user-select: none; }
.square .pad::after, .square .pad::before { content: ""; position: absolute; pointer-events: none; }
.square .pad::after { left: 50%; inset-block: 0; border-left: 1px dashed #8297ae48; }
.square .pad::before { top: 50%; inset-inline: 0; border-top: 1px dashed #8297ae48; }
.signature-tools { display: flex; justify-content: space-between; gap: 12px; }
button { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 5px; background: none; color: var(--app-text, #334155); border: 0; font: inherit; font-size: 14px; cursor: pointer; }
button:disabled { opacity: .48; cursor: default; }
</style>
