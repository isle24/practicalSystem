import { ref } from 'vue';

const maxBytes = 1024 * 1024;
const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/wav'];

export function useAgentDictation(request, insert) {
  const state = ref('idle');
  const error = ref('');
  let current;
  let sequence = 0;

  function release(job) {
    job.stream?.getTracks().forEach(track => track.stop());
    if (job.recorder?.state === 'recording') job.recorder.stop();
  }

  function cancel() {
    const job = current;
    current = undefined;
    state.value = 'idle';
    if (!job) return;
    release(job);
    if (job.processing) void request('cancel-transcription', { dictation_id: job.id }).catch(() => {});
  }

  async function transcribe(job) {
    release(job);
    if (job !== current) return;
    state.value = 'transcribing';
    const mime = job.recorder.mimeType.split(';')[0];
    try {
      if (!job.bytes) throw new Error('未录到声音，请重试。');
      const recording = new Blob(job.chunks, { type: mime });
      job.chunks.length = 0;
      const audio = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('无法读取录音。'));
        reader.readAsDataURL(recording);
      });
      if (job !== current) return;
      job.processing = true;
      const result = await request('transcribe', { ...job.model, dictation_id: job.id, mime, audio });
      if (job === current && result?.text) insert(result.text);
    } catch (reason) {
      if (job === current) error.value = reason.message || '转写失败，请重新录音。';
    } finally {
      if (job === current) { current = undefined; state.value = 'idle'; }
    }
  }

  async function start(model) {
    if (!model || current) return;
    error.value = '';
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      error.value = '当前客户端环境无法访问麦克风。';
      return;
    }
    const mimeType = formats.find(format => MediaRecorder.isTypeSupported(format));
    if (!mimeType) { error.value = '当前客户端没有可用的录音格式。'; return; }
    const job = { id: ++sequence, model, chunks: [], bytes: 0 };
    current = job;
    state.value = 'requesting';
    try {
      job.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (job !== current) { release(job); return; }
      job.recorder = new MediaRecorder(job.stream, { mimeType, audioBitsPerSecond: 48000 });
      job.recorder.ondataavailable = ({ data }) => {
        if (job !== current || !data.size) return;
        job.bytes += data.size;
        if (job.bytes > maxBytes) {
          cancel();
          error.value = '录音超过 1 MiB，请缩短后重试。';
          return;
        }
        job.chunks.push(data);
      };
      job.recorder.onstop = () => void transcribe(job);
      job.recorder.onerror = () => { if (job === current) { cancel(); error.value = '录音中断，请检查麦克风。'; } };
      job.recorder.start(250);
      state.value = 'recording';
    } catch (reason) {
      if (job !== current) return;
      cancel();
      error.value = reason.name === 'NotAllowedError' ? '请在系统隐私设置中允许麦克风访问。'
        : reason.name === 'NotFoundError' ? '没有找到可用的麦克风。' : '无法启动录音，请检查麦克风。';
    }
  }

  function stop() {
    if (current?.recorder?.state === 'recording') {
      state.value = 'transcribing';
      current.recorder.stop();
    }
  }

  return { state, error, start, stop, cancel };
}
