import { previewFile } from './filePreview';
import formats from './previewFormats.json';

const supported = new Set(Object.values(formats).flat());

export function exportTaskName(task) {
  return task.download_name?.trim() || task.file_name?.trim() || task.type_name || `导出任务 #${task.id}`;
}

function exportExtension(task) {
  return (task.file_ext || exportTaskName(task).split('.').pop()).toLowerCase();
}

export function canPreviewExportTask(task) {
  return task.status === 'completed' && Boolean(task.preview_url || task.download_url || task.file_url)
    && supported.has(exportExtension(task));
}

export function previewExportTask(task, ownTask = true) {
  if (!canPreviewExportTask(task)) return;
  return previewFile({ exportTask: task, ownTask, name: exportTaskName(task), extension: exportExtension(task), size: task.file_size });
}

export async function acknowledgeExportTask(request, task, receipt, signal) {
  const payload = { id: task.id, status: task.status };
  if (receipt) payload.receipt = receipt;
  const result = await request('/export/acknowledge', { method: 'POST', body: JSON.stringify(payload), signal });
  window.dispatchEvent(new CustomEvent('practical:export-task-changed', { detail: { id: task.id } }));
  return result;
}

export async function downloadExportTask(request, task, signal, ownTask = true) {
  const size = Number(task.file_size) || 0;
  let handle;
  if (size >= 16 * 1024 * 1024 && window.showSaveFilePicker && window.TransformStream && navigator.userActivation?.isActive !== false) {
    try {
      handle = await window.showSaveFilePicker({ suggestedName: exportTaskName(task).replace(/[\\/:*?"<>|]/g, '_') });
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (error.name !== 'SecurityError' && error.name !== 'TypeError') throw error;
    }
  }
  if (signal?.aborted) return;
  const incomplete = '导出文件未完整返回，请重新下载';
  const file = await request('/export/download?id=' + encodeURIComponent(task.id), {
    signal, timeoutMs: 0, headers: { Accept: '*/*' },
    readAttachment: async response => {
      if (response.status !== 200) throw new Error(incomplete);
      const receipt = response.headers.get('X-Export-Receipt');
      if (handle && response.body) {
        let received = 0;
        const check = new TransformStream({
          transform(chunk, controller) {
            received += chunk.byteLength;
            if (received > size) throw new Error(incomplete);
            controller.enqueue(chunk);
          },
          flush() { if (received !== size) throw new Error(incomplete); },
        });
        await response.body.pipeThrough(check).pipeTo(await handle.createWritable(), { signal });
        return { receipt, saved: true };
      }
      const blob = await response.blob();
      if (size && blob.size !== size) throw new Error(incomplete);
      return { receipt, blob };
    },
  });
  if (signal?.aborted) return;
  if (!file?.saved) {
    if (!(file?.blob instanceof Blob)) throw new Error('服务器未返回导出文件');
    const link = document.createElement('a');
    const url = URL.createObjectURL(file.blob);
    link.href = url;
    link.download = exportTaskName(task);
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
  const delivery = file.saved ? '文件已保存' : '文件已交给浏览器保存';
  if (!ownTask) return { delivery };
  if (!file.receipt) throw new Error(delivery + '，未收到领取凭证，可重新下载');
  try {
    return { ...await acknowledgeExportTask(request, task, file.receipt, signal), delivery };
  } catch (error) {
    throw new Error(delivery + '，领取状态未更新（' + error.message + '）', { cause: error });
  }
}
