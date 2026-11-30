export function exportTaskName(task) {
  return task.download_name?.trim() || task.file_name?.trim() || task.type?.trim() || `导出任务 #${task.id}`;
}

export async function acknowledgeExportTask(request, task, receipt, signal) {
  const payload = { id: task.id, status: task.status };
  if (receipt) payload.receipt = receipt;
  const result = await request('/export/acknowledge', { method: 'POST', body: JSON.stringify(payload), signal });
  window.dispatchEvent(new CustomEvent('practical:export-task-changed', { detail: { id: task.id } }));
  return result;
}

export async function downloadExportTask(request, task, signal, ownTask = true) {
  const file = await request(`/export/download?id=${encodeURIComponent(task.id)}`, {
    signal, timeoutMs: 0, headers: { Accept: '*/*' },
    readAttachment: async response => {
      if (response.status !== 200) throw new Error('导出文件未完整返回，请重新下载');
      return { blob: await response.blob(), receipt: response.headers.get('X-Export-Receipt') };
    },
  });
  if (!(file?.blob instanceof Blob)) throw new Error('服务器未返回导出文件');
  if (signal?.aborted) return;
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
  if (!ownTask) return;
  if (!file.receipt) throw new Error('文件已交给浏览器保存，未收到领取凭证，可重新下载');
  try {
    return await acknowledgeExportTask(request, task, file.receipt, signal);
  } catch (error) {
    throw new Error(`文件已交给浏览器保存，领取状态未更新（${error.message}）`, { cause: error });
  }
}
