<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({ animate: Boolean, person: String, total: Number, subtitle: String, active: Object });
const canvas = ref(null);
const tau = Math.PI * 2;
const radius = 164;
const dots = [];
for (let row = 1; row < 80; row++) {
  const phi = Math.PI * row / 80;
  const y = Math.cos(phi);
  const ring = Math.sin(phi);
  const count = Math.round(ring * 146);
  for (let col = 0; col < count; col++) {
    const a = tau * (col + (row % 2) * .5) / count;
    const wave = Math.sin(a * 3 + phi * 4) + .55 * Math.cos(a * 5 - phi * 9) + .32 * Math.sin(a * 11 + phi * 15);
    if (wave < -.45 && col % 3) continue;
    dots.push({ x: ring * Math.cos(a), y, z: ring * Math.sin(a), bright: wave > .55 });
  }
}

let ctx, observer, frame;
let time = 0;
let last = 0;
let share = 0;
let tilt = 0;
const orbits = [[228, 60, -.32], [204, 79, .51], [187, 134, -.98]];

function arc(rx, ry, tilt, start, end, color, width = 1, y = 0) {
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, tilt, start, end);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function sparkle(x, y, size) {
  const haze = ctx.createRadialGradient(x, y, 0, x, y, size);
  haze.addColorStop(0, '#eeffff');
  haze.addColorStop(.16, '#64f7ff');
  haze.addColorStop(.45, '#08cfff70');
  haze.addColorStop(1, '#008bff00');
  ctx.fillStyle = haze;
  ctx.fillRect(x - size, y - size, size * 2, size * 2);
}

function draw() {
  const { active, total, animate } = props;
  const ease = animate ? .23 : 1;
  share += ((active ? active.count / total : 0) - share) * ease;
  tilt += ((active ? (active.x - 50) / 90 : 0) - tilt) * ease;
  const unit = canvas.value.width / 600;
  ctx.setTransform(unit, 0, 0, unit, 300 * unit, 300 * unit);
  ctx.clearRect(-300, -300, 600, 600);
  const halo = ctx.createRadialGradient(0, 0, 145, 0, 0, 263);
  halo.addColorStop(0, '#0bcaff94');
  halo.addColorStop(.3, '#068aff36');
  halo.addColorStop(1, '#097bff00');
  ctx.fillStyle = halo;
  ctx.fillRect(-264, -264, 528, 528);

  // 轨道背面与投影环
  for (const [rx, ry, tilt] of orbits) arc(rx, ry, tilt, Math.PI, tau, '#56d2ff68');
  for (const r of [76, 107, 118, 146, 194]) arc(r, r * .2, 0, 0, tau, '#54baff54', 1, 219);
  ctx.setLineDash([1, 5]);
  arc(127, 25, 0, 0, tau, '#66ccff99', 4, 219);
  arc(190, 190, 0, 0, tau, '#6ae8ff70', 1);
  ctx.setLineDash([]);
  arc(118, 23.6, 0, time * .7, time * .7 + 1.2, '#4bc8ff', 2, 219);
  arc(107, 21.4, 0, -time * .6 + 3, -time * .6 + 5, '#7dfbff', 2, 219);
  const atmosphere = ctx.createRadialGradient(0, 0, 10, 0, 0, radius);
  atmosphere.addColorStop(0, '#041a3b');
  atmosphere.addColorStop(.6, '#062656');
  atmosphere.addColorStop(.87, '#0b4b8a');
  atmosphere.addColorStop(.98, '#128cc5');
  atmosphere.addColorStop(1, '#81eeff');
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, tau);
  ctx.fillStyle = atmosphere;
  ctx.fill();

  // 绕倾斜轴旋转球面点阵
  const cos = Math.cos(time * .15), sin = Math.sin(time * .15);
  ctx.save();
  ctx.rotate(-.26 + tilt);
  ctx.fillStyle = '#a3fcff';
  for (const dot of dots) {
    const z = dot.z * cos + dot.x * sin;
    if (z < 0) continue;
    const x = (dot.x * cos - dot.z * sin) * radius;
    const y = dot.y * radius;
    const size = (dot.bright ? 2.6 : 1.55) * (.72 + z * .48);
    ctx.globalAlpha = (dot.bright ? .98 : .52) * (1 - .74 * z * z);
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }
  ctx.restore();
  arc(radius + 4, radius + 4, 0, 0, tau, '#67e7ff8c');
  for (let i = 0; i < 12; i++) {
    const start = i * tau / 12 + time * .04;
    arc(177, 177, 0, start, start + (i % 3 ? .07 : .42), '#74daff83', i % 3 ? 1 : 2);
  }
  if (share > .0001) {
    const start = -Math.PI / 2;
    const end = start + share * tau;
    arc(184, 184, 0, 0, tau, '#2b92ec70', 5);
    arc(184, 184, 0, start, end, '#a4ffff', 5);
    sparkle(Math.cos(end) * 184, Math.sin(end) * 184, 16);
  }
  orbits.forEach(([rx, ry, tilt], i) => {
    arc(rx, ry, tilt, 0, Math.PI, '#86faff8a', 1.2);
    const a = (time * (.33 + i * .06) + i * 2.3 + .8) % tau;
    if (a > Math.PI) return;
    arc(rx, ry, tilt, Math.max(0, a - .25), a, '#98faff', 1.8);
    const u = rx * Math.cos(a), v = ry * Math.sin(a);
    sparkle(u * Math.cos(tilt) - v * Math.sin(tilt), u * Math.sin(tilt) + v * Math.cos(tilt), 13);
  });
  for (let i = 0; i < 145; i++) {
    const a = i * 2.4 + time * .013;
    const r = 173 + i * 37 % 116;
    const s = 1 + i % 3 * .5;
    ctx.fillStyle = i % 4 === 0 ? '#83eeffad' : '#419de080';
    ctx.fillRect(r * Math.cos(a), r * Math.sin(a), s, s);
  }
  sparkle(-117, -115, 18);
  sparkle(132, 97, 15);
}

function tick(now) {
  if (now - last >= 32) {
    time += Math.min(64, now - last) / 1000;
    last = now;
    draw();
  }
  frame = requestAnimationFrame(tick);
}

function play() {
  cancelAnimationFrame(frame);
  if (ctx && props.animate && !document.hidden) frame = requestAnimationFrame(tick);
}
onMounted(() => {
  ctx = canvas.value.getContext('2d');
  if (!ctx) return;
  observer = new ResizeObserver(([entry]) => {
    const size = Math.min(1440, Math.ceil(entry.contentRect.width * window.devicePixelRatio));
    if (!size) return;
    canvas.value.width = canvas.value.height = size;
    draw();
  });
  observer.observe(canvas.value);
  document.addEventListener('visibilitychange', play);
  play();
});
watch(() => props.animate, play);
watch(() => props.active, () => { if (ctx && !props.animate) draw(); });
onBeforeUnmount(() => {
  observer?.disconnect();
  document.removeEventListener('visibilitychange', play);
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div class="nucleus">
    <canvas ref="canvas" aria-hidden="true" width="600" height="600" />
    <div class="readout">
      <slot>
        <span>{{ person }}人数</span>
        <strong>{{ total.toLocaleString('zh-CN') }}</strong>
        <small v-if="subtitle">{{ subtitle }}</small>
      </slot>
    </div>
  </div>
</template>

<style scoped>
.nucleus { display: grid; width: 100%; container-type: inline-size; place-items: center; }
.nucleus canvas, .readout { grid-area: 1 / 1; display: block; width: 100%; aspect-ratio: 1; }
.readout {
  position: relative;
  display: flex;
  gap: .35em;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #c7eeff;
  font-size: clamp(13px, .42rem + 2cqw, 32px);
  background: radial-gradient(circle closest-side, #031633 0%, #031730db 22%, transparent 49%);
  text-shadow: 0 2px 7px #06152a;
  white-space: nowrap;
}
.readout span { letter-spacing: .16em; padding-left: .16em; }
.readout strong { font: 650 clamp(25px, .6rem + 8cqw, 98px)/1.15 var(--a-mono); letter-spacing: -.06em; color: #fff; }
.readout small { font-size: .9em; color: #9defff; }
</style>
