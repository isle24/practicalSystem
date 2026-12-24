<template>
  <figure>
    <figcaption>
      <bdi :title="frame.title">{{ frame.app }} · {{ frame.title }}</bdi>
      <button type="button" :aria-pressed="original" @click="original = !original">{{ original ? '适应窗口' : '查看原图' }}</button>
    </figcaption>
    <div class="image-scroll" :class="{ original }">
      <div class="image" :style="{ width: frame.width + 'px', '--ratio': frame.width / frame.height }">
        <img :src="frame.image" draggable="false" :alt="frame.sending ? '待发送的窗口截图' : '本次操作依据的窗口截图'" />
        <i v-for="([x, y], index) in frame.points" :key="index" aria-hidden="true"
          :style="{ left: ((x + 0.5) / frame.width * 100) + '%', top: ((y + 0.5) / frame.height * 100) + '%' }">
          {{ frame.points.length > 1 ? index + 1 : '' }}
        </i>
      </div>
    </div>
  </figure>
</template>

<script setup>
import { ref } from 'vue';

defineProps({ frame: { type: Object, required: true } });
const original = ref(false);
</script>

<style scoped>
figure { margin: 10px 0 0; }
figcaption { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--muted); font-size: 12px; margin-bottom: 8px; }
bdi { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
button { flex: none; min-height: 26px; padding: 2px 7px; font-size: 12px; }
.image-scroll { max-height: 40dvh; overflow: auto; border-radius: 6px; border: 1px solid var(--border); background: var(--soft); }
.image { position: relative; margin: auto; }
.image-scroll:not(.original) .image { max-width: min(100%, calc(39dvh * var(--ratio))); }
img { display: block; width: 100%; height: auto; }
i {
  position: absolute; transform: translate(-50%, -50%); display: grid; place-items: center;
  width: 18px; height: 18px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 2px #b12822, 0 1px 5px #0007;
  color: white; font: 600 12px/1 system-ui; background: #b12822; pointer-events: none;
}
i:empty { background: transparent; }
</style>
