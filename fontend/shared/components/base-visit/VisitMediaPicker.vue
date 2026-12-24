<script setup>
import { computed, inject, onBeforeUnmount, ref, shallowRef } from 'vue';
import { Camera, Images, Mic, Square, Upload } from '@lucide/vue';
import { visitContext } from '../../baseVisitRecords';

const { mobile, definition, uploading, error } = inject(visitContext);
const sheet = ref(null), camera = ref(null), album = ref(null), audioInput = ref(null);
const opened = ref(false), target = shallowRef(null);
const stage = ref('choose'), elapsed = ref(0), audioUrl = ref(''), hint = ref('');
const recording = computed(() => definition.value.recording);
const acceptAudio = computed(() => 'audio/*,' + recording.value.extensions.map(ext => '.' + ext).join(','));
const audioHelp = computed(() => recording.value.extensions.join('、').toUpperCase() + '，每个不超过 ' + recording.value.max_bytes / 1048576 + ' MB');
const duration = computed(() => [Math.floor(elapsed.value / 60), elapsed.value % 60].map(n => String(n).padStart(2, '0')).join(':'));
const formats = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/wav'];
const mime = mobile && navigator.mediaDevices?.getUserMedia && formats.find(type => window.MediaRecorder?.isTypeSupported?.(type));
let session, timer, take;

function open(options) {
  target.value = options;
  error.value = hint.value = '';
  if (!mobile) {
    (options.audio ? audioInput : album).value.click();
    return;
  }
  opened.value = true;
  sheet.value.showModal();
}

function release() {
  clearInterval(timer);
  const current = session;
  session = null;
  if (current?.recorder?.state === 'recording') current.recorder.stop();
  current?.stream?.getTracks().forEach(track => track.stop());
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
  audioUrl.value = '';
  take = null;
  stage.value = 'choose';
  elapsed.value = 0;
}
function close() {
  release();
  sheet.value?.close();
  opened.value = false;
  target.value = null;
}
function cancel() {
  if (uploading.value) return;
  if (['recording', 'finishing', 'review'].includes(stage.value) && !window.confirm('确定放弃这段录音？')) return;
  error.value = '';
  close();
}
function selected(event) {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (!files.length) return;
  const { upload, audio } = target.value;
  close();
  if (audio) {
    if (files.some(file => !recording.value.extensions.includes(file.name.split('.').pop().toLowerCase()) || file.size > recording.value.max_bytes)) {
      error.value = '请选择录音文件。支持 ' + audioHelp.value;
      return;
    }
  } else if (files.some(file => !/\.(jpe?g|png|gif|webp)$/i.test(file.name) || file.size > 10485760)) {
    error.value = '请选择 JPG、PNG、GIF 或 WebP 图片，每张不超过 10 MB';
    return;
  }
  upload(files);
}

async function start() {
  const current = session = {};
  hint.value = '';
  stage.value = 'permission';
  try {
    current.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    if (current !== session) {
      current.stream.getTracks().forEach(track => track.stop());
      return;
    }
    const recorder = current.recorder = new MediaRecorder(current.stream, { mimeType: mime, audioBitsPerSecond: 64000 });
    const chunks = [];
    let size = 0;
    recorder.ondataavailable = ({ data }) => {
      if (session !== current || !data.size) return;
      size += data.size;
      chunks.push(data);
      if (size >= recording.value.max_bytes - 524288 && recorder.state === 'recording') {
        hint.value = '已接近文件大小上限，录音自动结束。';
        stop();
      }
    };
    recorder.onerror = () => {
      if (session !== current) return;
      release();
      hint.value = '录音中断，请重试或上传录音文件。';
    };
    recorder.onstop = () => {
      if (session !== current) return;
      clearInterval(timer);
      current.stream.getTracks().forEach(track => track.stop());
      session = null;
      if (!size || size > recording.value.max_bytes) {
        release();
        hint.value = size ? '录音超出大小限制，请分段录制。' : '没有录到声音，请重试。';
        return;
      }
      const type = (recorder.mimeType || mime).split(';')[0];
      const ext = type === 'audio/mp4' ? 'm4a' : type.split('/')[1];
      const stamp = new Date().toLocaleString('sv-SE').replace(/[^0-9]/g, '');
      take = new File(chunks, '会议录音-' + stamp + '.' + ext, { type });
      audioUrl.value = URL.createObjectURL(take);
      stage.value = 'review';
    };
    recorder.start(1000);
    const started = Date.now();
    timer = setInterval(() => { elapsed.value = Math.floor((Date.now() - started) / 1000); }, 500);
    stage.value = 'recording';
  } catch (e) {
    if (session !== current) return;
    release();
    hint.value = e.name === 'NotAllowedError' ? '请允许浏览器使用麦克风，或上传录音文件。' : '无法启动麦克风，请检查设备或上传录音文件。';
  }
}
function stop() {
  stage.value = 'finishing';
  session.recorder.stop();
}
async function useRecording() {
  if (await target.value.upload([take])) close();
}
onBeforeUnmount(release);
defineExpose({ open, opened, cancel });
</script>

<template>
  <input ref="album" type="file" hidden multiple accept="image/jpeg,image/png,image/gif,image/webp" aria-label="选择照片" @change="selected">
  <input ref="audioInput" type="file" hidden multiple :accept="acceptAudio" aria-label="选择录音文件" @change="selected">
  <input v-if="mobile" ref="camera" type="file" hidden accept="image/*" capture="environment" aria-label="拍摄照片" @change="selected">
  <dialog v-if="mobile" ref="sheet" class="media-picker" :aria-label="target?.label" @cancel.prevent="cancel"
    @keydown.esc.stop @click.self="cancel">
    <section v-if="opened">
      <strong>{{ target.label }}</strong>
      <span v-if="target.subject">{{ target.subject }}</span>
      <template v-if="!target.audio">
        <small>JPG、PNG、GIF 或 WebP，每张不超过 10 MB</small>
        <button type="button" class="visit-btn primary" @click="camera.click()"><Camera :size="19" />拍照</button>
        <button type="button" class="visit-btn" @click="album.click()"><Images :size="19" />从相册选择</button>
      </template>
      <template v-else-if="stage === 'choose'">
        <small>{{ audioHelp }}</small>
        <button type="button" class="visit-btn primary" :disabled="!mime" @click="start"><Mic :size="19" />开始录音</button>
        <small v-if="!mime">当前浏览器无法录音。请使用支持麦克风的 HTTPS 页面，或上传录音文件。</small>
        <button type="button" class="visit-btn" @click="audioInput.click()"><Upload :size="19" />上传录音文件</button>
      </template>
      <p v-else-if="stage === 'permission'" role="status">请允许使用麦克风</p>
      <template v-else-if="stage === 'review'">
        <small>录制时长 {{ duration }}，可试听后再保存</small>
        <audio controls :src="audioUrl" aria-label="试听会议录音" />
        <button type="button" class="visit-btn primary" :disabled="uploading" @click="useRecording">{{ uploading ? '正在上传…' : '使用录音' }}</button>
      </template>
      <template v-else>
        <div class="record-time"><Mic :size="20" />{{ duration }}</div>
        <button type="button" class="visit-btn" :disabled="stage === 'finishing'" @click="stop"><Square :size="16" fill="currentColor" />结束录音</button>
      </template>
      <small v-if="hint || error" class="danger" role="alert">{{ error || hint }}</small>
      <button type="button" class="visit-link" :disabled="uploading" @click="cancel">{{ ['review', 'recording'].includes(stage) ? '放弃录音' : '取消' }}</button>
    </section>
  </dialog>
</template>

<style scoped>
.media-picker {
  position:fixed; inset:auto 0 0; width:min(100%, var(--app-content-width)); max-width:none; max-height:90dvh;
  margin:0 auto; padding:0; border:0; border-radius:var(--app-radius-panel) var(--app-radius-panel) 0 0;
  background:var(--visit-surface); color:inherit; box-shadow:var(--app-shadow-sheet);
}
.media-picker::backdrop { background:rgba(10,24,45,.42); }
.media-picker section { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; padding:20px 18px calc(10px + env(safe-area-inset-bottom)); text-align:center; }
.media-picker strong { font-size:17px; }
.media-picker audio { width:100%; }
.media-picker .visit-btn { gap:8px; min-height:48px; font-size:16px; }
.record-time { display:flex; align-items:center; justify-content:center; gap:10px; padding:10px; color:var(--visit-danger); font-size:28px; font-variant-numeric:tabular-nums; }
</style>
